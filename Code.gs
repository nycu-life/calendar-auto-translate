/**
 * Google Calendar 翻譯鏡像 — 單向 A → B
 * ---------------------------------------------------------------------------
 * 把來源日曆 (A) 的 event 翻譯 (中 → 英) 後同步到目標日曆 (B)。
 * A 新增 / 修改 / 刪除時，B 會自動跟著更新。
 *
 * 兩邊的 event 在 metadata (extendedProperties.private) 互相綁定：
 *   B 的 event   記 sourceId / sourceCalId  → 指回 A
 *   A 的 event   記 mirrorId / mirrorCalId  → 指向 B
 * 這樣就能明確對照「這兩個 event 是同一件事」。
 *
 * 設定全部放在 Script Properties（專案設定 → 指令碼屬性），不要寫死在程式裡：
 *   SOURCE_CALENDAR_ID  來源日曆 A 的 ID（必填）
 *   TARGET_CALENDAR_ID  目標日曆 B 的 ID（必填）
 *   TRANSLATOR          "google"（內建免費）或 "openai"（GPT）。預設 "google"
 *   TARGET_LANG         目標語言，預設 "en"（給 Google）/ "English"（給 OpenAI 用）
 *   SOURCE_LANG         來源語言，預設 "zh-TW"。設 "auto" 可自動偵測
 *   OPENAI_API_KEY      只有 TRANSLATOR=openai 時需要
 *   OPENAI_MODEL        預設 "gpt-4o-mini"
 *   PAST_DAYS           第一次 / 重置後的全量同步要往回抓幾天，預設 "1"
 * ---------------------------------------------------------------------------
 */

var PROP = PropertiesService.getScriptProperties();
var SYNC_TOKEN_KEY = 'SYNC_TOKEN';

/** 讀設定，缺必填就丟錯。 */
function getConfig_() {
  var p = PROP.getProperties();
  if (!p.SOURCE_CALENDAR_ID) throw new Error('缺少 Script Property: SOURCE_CALENDAR_ID');
  if (!p.TARGET_CALENDAR_ID) throw new Error('缺少 Script Property: TARGET_CALENDAR_ID');
  var translator = (p.TRANSLATOR || 'google').toLowerCase();
  if (translator === 'openai' && !p.OPENAI_API_KEY) {
    throw new Error('TRANSLATOR=openai 需要設定 OPENAI_API_KEY');
  }
  return {
    sourceCal: p.SOURCE_CALENDAR_ID,
    targetCal: p.TARGET_CALENDAR_ID,
    translator: translator,
    targetLang: p.TARGET_LANG || (translator === 'openai' ? 'English' : 'en'),
    sourceLang: p.SOURCE_LANG || 'zh-TW',
    openaiKey: p.OPENAI_API_KEY || '',
    openaiModel: p.OPENAI_MODEL || 'gpt-4o-mini',
    pastDays: parseInt(p.PAST_DAYS || '1', 10)
  };
}

/**
 * 主進入點：建議用 10 分鐘的時間觸發器來跑。
 * 第一次執行會要求授權（Calendar + 對外請求）。
 */
function syncCalendars() {
  var cfg = getConfig_();
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(30000)) {
    Logger.log('另一個同步還在跑，這次跳過。');
    return;
  }
  try {
    var pageToken = null;
    var syncToken = PROP.getProperty(SYNC_TOKEN_KEY);
    var processed = 0;

    do {
      var params = {
        singleEvents: true,     // 展開重複事件成單一 instance，比較好一對一鏡像
        maxResults: 250,
        showDeleted: true,      // 要看到被刪 / 取消的事件才能連帶刪 B
        pageToken: pageToken || undefined
      };
      if (syncToken) {
        params.syncToken = syncToken;
      } else {
        // 全量同步：往回抓 pastDays 天，之後靠 sync token 做增量
        var min = new Date();
        min.setDate(min.getDate() - cfg.pastDays);
        params.timeMin = min.toISOString();
      }

      var resp;
      try {
        resp = Calendar.Events.list(cfg.sourceCal, params);
      } catch (e) {
        // sync token 失效 (410 Gone) → 清掉重做全量
        if (String(e).indexOf('Sync token') !== -1 || String(e).indexOf('410') !== -1) {
          Logger.log('Sync token 失效，改做全量同步。');
          PROP.deleteProperty(SYNC_TOKEN_KEY);
          syncToken = null;
          pageToken = null;
          continue;
        }
        throw e;
      }

      var items = resp.items || [];
      for (var i = 0; i < items.length; i++) {
        try {
          handleEvent_(items[i], cfg);
          processed++;
        } catch (ev) {
          Logger.log('處理事件失敗 ' + (items[i] && items[i].id) + ': ' + ev);
        }
      }

      pageToken = resp.nextPageToken || null;
      if (resp.nextSyncToken) {
        PROP.setProperty(SYNC_TOKEN_KEY, resp.nextSyncToken);
      }
    } while (pageToken);

    Logger.log('同步完成，處理 ' + processed + ' 個事件。');
  } finally {
    lock.releaseLock();
  }
}

/** 處理單一來源事件：建立 / 更新 / 刪除對應的鏡像。 */
function handleEvent_(event, cfg) {
  var mirror = findMirror_(cfg.targetCal, event.id);

  // 來源被刪或取消 → 刪掉鏡像
  if (event.status === 'cancelled') {
    if (mirror) {
      Calendar.Events.remove(cfg.targetCal, mirror.id);
      Logger.log('已刪除鏡像 ' + mirror.id + '（來源已取消）');
    }
    return;
  }

  var textHash = md5_([event.summary || '', event.description || '',
                       cfg.translator, cfg.targetLang].join('\u0001'));
  var fullHash = md5_([textHash,
                       stamp_(event.start), stamp_(event.end),
                       event.location || ''].join('\u0001'));

  if (mirror && getPriv_(mirror, 'fullHash') === fullHash) {
    return; // 完全沒變，省略
  }

  // 決定譯文：文字沒變就沿用舊譯文，不重打翻譯
  var translated;
  if (mirror && getPriv_(mirror, 'textHash') === textHash) {
    translated = { summary: mirror.summary, description: mirror.description || '' };
  } else {
    translated = translateEvent_(event.summary || '', event.description || '', cfg);
  }

  var resource = {
    summary: translated.summary,
    description: translated.description,
    start: event.start,
    end: event.end,
    location: event.location || undefined,
    extendedProperties: {
      private: {
        sourceId: event.id,
        sourceCalId: cfg.sourceCal,
        textHash: textHash,
        fullHash: fullHash
      }
    }
  };

  if (mirror) {
    Calendar.Events.patch(resource, cfg.targetCal, mirror.id);
    Logger.log('更新鏡像 ' + mirror.id);
  } else {
    var created = Calendar.Events.insert(resource, cfg.targetCal);
    Logger.log('建立鏡像 ' + created.id);
    linkBackToSource_(event, created.id, cfg); // A 回記 B 的 id
  }
}

/** 在目標日曆用 sourceId 找對應鏡像。 */
function findMirror_(targetCal, sourceId) {
  var resp = Calendar.Events.list(targetCal, {
    privateExtendedProperty: 'sourceId=' + sourceId,
    showDeleted: false,
    maxResults: 1
  });
  return (resp.items && resp.items.length) ? resp.items[0] : null;
}

/** 在來源事件 A 上寫入指向鏡像 B 的 metadata（合併既有 private 屬性，不覆蓋）。 */
function linkBackToSource_(event, mirrorId, cfg) {
  var priv = (event.extendedProperties && event.extendedProperties.private) || {};
  if (priv.mirrorId === mirrorId) return;
  priv.mirrorId = mirrorId;
  priv.mirrorCalId = cfg.targetCal;
  try {
    Calendar.Events.patch({ extendedProperties: { private: priv } },
                          cfg.sourceCal, event.id);
  } catch (e) {
    Logger.log('回寫來源 metadata 失敗（不影響鏡像）: ' + e);
  }
}

// --- 小工具 -----------------------------------------------------------------

function getPriv_(ev, key) {
  return ev && ev.extendedProperties && ev.extendedProperties.private
    ? ev.extendedProperties.private[key] : null;
}

function stamp_(t) {
  if (!t) return '';
  return (t.dateTime || t.date || '') + '|' + (t.timeZone || '');
}

function md5_(s) {
  var bytes = Utilities.computeDigest(Utilities.DigestAlgorithm.MD5, s, Utilities.Charset.UTF_8);
  var out = '';
  for (var i = 0; i < bytes.length; i++) {
    var b = (bytes[i] < 0 ? bytes[i] + 256 : bytes[i]).toString(16);
    out += (b.length === 1 ? '0' : '') + b;
  }
  return out;
}

// --- 一次性設定輔助 ---------------------------------------------------------

/** 跑一次來建立每 10 分鐘的自動同步觸發器。 */
function installTrigger() {
  removeTriggers();
  ScriptApp.newTrigger('syncCalendars').timeBased().everyMinutes(10).create();
  Logger.log('已建立 10 分鐘同步觸發器。');
}

/** 移除本專案所有觸發器。 */
function removeTriggers() {
  ScriptApp.getProjectTriggers().forEach(function (t) {
    ScriptApp.deleteTrigger(t);
  });
}

/** 清掉 sync token，下次會做一次全量同步（改設定後可呼叫）。 */
function resetSync() {
  PROP.deleteProperty(SYNC_TOKEN_KEY);
  Logger.log('已重置 sync token，下次執行會做全量同步。');
}
