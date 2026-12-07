/**
 * 同步引擎（試算表版）— 單向 A → B，中 → 英。
 * 與 code 版相同的核心：增量同步 (sync token)、建立/更新/刪除鏡像、
 * extendedProperties 綁定；額外把每個事件寫進「對照」分頁供行政人員檢視。
 */

/** 主進入點（給觸發器與選單呼叫）。dryRun=true 時不寫入日曆，只更新對照表預覽。 */
function runSync_(dryRun) {
  var cfg = getConfig_();
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(30000)) {
    log_('另一個同步還在跑，這次跳過。');
    return { skipped: true };
  }
  try {
    var counts = { create: 0, update: 0, skip: 0, 'delete': 0 };
    var pageToken = null;
    var syncToken = dryRun ? null : PROP.getProperty(SYNC_TOKEN_KEY);

    do {
      var params = {
        singleEvents: true,
        maxResults: 250,
        showDeleted: true,
        pageToken: pageToken || undefined
      };
      if (syncToken) {
        params.syncToken = syncToken;
      } else {
        var min = new Date();
        min.setDate(min.getDate() - cfg.pastDays);
        params.timeMin = min.toISOString();
        if (dryRun) params.maxResults = 50; // 乾跑只看一批就好
      }

      var resp;
      try {
        resp = Calendar.Events.list(cfg.sourceCal, params);
      } catch (e) {
        if (String(e).indexOf('Sync token') !== -1 || String(e).indexOf('410') !== -1) {
          log_('Sync token 失效，改做全量同步。');
          PROP.deleteProperty(SYNC_TOKEN_KEY);
          syncToken = null; pageToken = null;
          continue;
        }
        throw e;
      }

      (resp.items || []).forEach(function (event) {
        try {
          var action = handleEvent_(event, cfg, dryRun);
          if (counts[action] !== undefined) counts[action]++;
        } catch (ev) {
          log_('處理事件失敗 ' + (event && event.id) + ': ' + ev);
        }
      });

      pageToken = resp.nextPageToken || null;
      if (resp.nextSyncToken && !dryRun) PROP.setProperty(SYNC_TOKEN_KEY, resp.nextSyncToken);
      if (dryRun) break; // 乾跑不翻頁
    } while (pageToken);

    var msg = (dryRun ? '乾跑' : '同步') + '完成 — 新建 ' + counts.create +
              '、更新 ' + counts.update + '、略過 ' + counts.skip + '、刪除 ' + counts['delete'];
    log_(msg);
    return { counts: counts, msg: msg, dryRun: !!dryRun };
  } finally {
    lock.releaseLock();
  }
}

/** 處理單一事件；回傳動作字串 create/update/skip/delete。 */
function handleEvent_(event, cfg, dryRun) {
  var mirror = findMirror_(cfg.targetCal, event.id);

  if (event.status === 'cancelled') {
    if (mirror) {
      if (!dryRun) Calendar.Events.remove(cfg.targetCal, mirror.id);
      mapRow_(event, mirror, cfg, dryRun ? '🗑 將刪除' : '🗑 已刪除');
      return 'delete';
    }
    return 'skip';
  }

  var textHash = md5_([event.summary || '', event.description || '',
                       cfg.translator, cfg.targetLang].join('\u0001'));
  var fullHash = md5_([textHash, stamp_(event.start), stamp_(event.end),
                       event.location || ''].join('\u0001'));

  if (mirror && getPriv_(mirror, 'fullHash') === fullHash) {
    mapRow_(event, mirror, cfg, '⏭ 無變動');
    return 'skip';
  }

  var reused = mirror && getPriv_(mirror, 'textHash') === textHash;
  var translated = reused
    ? { summary: mirror.summary, description: mirror.description || '' }
    : translateEvent_(event.summary || '', event.description || '', cfg);

  var resource = {
    summary: translated.summary,
    description: translated.description,
    start: event.start,
    end: event.end,
    location: event.location || undefined,
    extendedProperties: {
      private: { sourceId: event.id, sourceCalId: cfg.sourceCal, textHash: textHash, fullHash: fullHash }
    }
  };

  if (mirror) {
    if (!dryRun) Calendar.Events.patch(resource, cfg.targetCal, mirror.id);
    mapRow_(event, mergeForRow_(mirror, translated), cfg, dryRun ? '✏ 將更新' : '✏ 已更新');
    return 'update';
  } else {
    var created = resource;
    if (!dryRun) {
      created = Calendar.Events.insert(resource, cfg.targetCal);
      linkBackToSource_(event, created.id, cfg);
    }
    mapRow_(event, mergeForRow_(created, translated), cfg, dryRun ? '➕ 將新建' : '➕ 已新建');
    return 'create';
  }
}

function mergeForRow_(mirrorLike, translated) {
  return {
    id: mirrorLike.id || '(dry-run)',
    htmlLink: mirrorLike.htmlLink || '',
    summary: translated.summary,
    description: translated.description
  };
}

/* --- Calendar 共用小工具（與 code 版相同）--------------------------------- */

function findMirror_(targetCal, sourceId) {
  var resp = Calendar.Events.list(targetCal, {
    privateExtendedProperty: 'sourceId=' + sourceId, showDeleted: false, maxResults: 1
  });
  return (resp.items && resp.items.length) ? resp.items[0] : null;
}

function linkBackToSource_(event, mirrorId, cfg) {
  var priv = (event.extendedProperties && event.extendedProperties.private) || {};
  if (priv.mirrorId === mirrorId) return;
  priv.mirrorId = mirrorId; priv.mirrorCalId = cfg.targetCal;
  try {
    Calendar.Events.patch({ extendedProperties: { private: priv } }, cfg.sourceCal, event.id);
  } catch (e) { log_('回寫來源 metadata 失敗（不影響鏡像）: ' + e); }
}

function getPriv_(ev, key) {
  return ev && ev.extendedProperties && ev.extendedProperties.private
    ? ev.extendedProperties.private[key] : null;
}
function stamp_(t) { return t ? ((t.dateTime || t.date || '') + '|' + (t.timeZone || '')) : ''; }
function md5_(s) {
  var b = Utilities.computeDigest(Utilities.DigestAlgorithm.MD5, s, Utilities.Charset.UTF_8), o = '';
  for (var i = 0; i < b.length; i++) { var h = (b[i] < 0 ? b[i] + 256 : b[i]).toString(16); o += (h.length === 1 ? '0' : '') + h; }
  return o;
}
