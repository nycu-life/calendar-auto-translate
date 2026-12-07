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
      mapRow_(event, mirror, cfg, dryRun ? '將刪除' : '已刪除', getPriv_(mirror, 'mtSum'));
      return 'delete';
    }
    return 'skip';
  }

  // 人工覆寫（對照分頁第 4、5 欄）：填了就用、不被機器翻譯蓋掉。
  var override = getOverride_(event.id);

  var textHash = md5_([event.summary || '', event.description || '',
                       cfg.translator, cfg.targetLang].join('\u0001'));
  var fullHash = md5_([textHash, override.summary, override.description,
                       stamp_(event.start), stamp_(event.end),
                       event.location || ''].join('\u0001'));

  if (mirror && getPriv_(mirror, 'fullHash') === fullHash) {
    mapRow_(event, mirror, cfg, override.summary ? '無變動（已覆寫）' : '無變動',
            getPriv_(mirror, 'mtSum'));
    return 'skip';
  }

  // 機器翻譯：來源文字沒變就沿用上次快取（存在鏡像 metadata），否則重翻。
  var hasDesc = (event.description || '') !== '';
  var canReuse = mirror && getPriv_(mirror, 'textHash') === textHash &&
                 getPriv_(mirror, 'mtSum') !== null &&
                 (!hasDesc || getPriv_(mirror, 'mtDesc') !== null);
  var mt = canReuse
    ? { summary: getPriv_(mirror, 'mtSum') || '', description: getPriv_(mirror, 'mtDesc') || '' }
    : translateEvent_(event.summary || '', event.description || '', cfg);

  // 實際寫到 B 的內容：有覆寫用覆寫，否則用機器翻譯。
  var effSummary = override.summary || mt.summary;
  var effDescription = override.description || mt.description;

  var priv = {
    sourceId: event.id, sourceCalId: cfg.sourceCal,
    textHash: textHash, fullHash: fullHash,
    mtSum: (mt.summary || '').substring(0, 1024)
  };
  if ((mt.description || '').length <= 1000) priv.mtDesc = mt.description || '';

  var resource = {
    summary: effSummary,
    description: effDescription,
    start: event.start,
    end: event.end,
    location: event.location || undefined,
    extendedProperties: { private: priv }
  };

  var statusTag = override.summary || override.description ? '（已覆寫）' : '';

  if (mirror) {
    if (!dryRun) Calendar.Events.patch(resource, cfg.targetCal, mirror.id);
    mapRow_(event, mirror, cfg, (dryRun ? '將更新' : '已更新') + statusTag, mt.summary);
    return 'update';
  } else {
    var created = dryRun ? { id: '(dry-run)', htmlLink: '' }
                         : Calendar.Events.insert(resource, cfg.targetCal);
    mapRow_(event, created, cfg, (dryRun ? '將新建' : '已新建') + statusTag, mt.summary);
    return 'create';
  }
}

/* --- Calendar 共用小工具（與 code 版相同）--------------------------------- */

function findMirror_(targetCal, sourceId) {
  var resp = Calendar.Events.list(targetCal, {
    privateExtendedProperty: 'sourceId=' + sourceId, showDeleted: false, maxResults: 1
  });
  return (resp.items && resp.items.length) ? resp.items[0] : null;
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
