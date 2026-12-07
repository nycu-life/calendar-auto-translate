/**
 * 乾跑 (dry-run) — 只讀取、只印報告，完全不寫入 A 或 B。
 *
 * 用來在開定時觸發器前，先驗證：翻譯結果對不對、每個事件會被
 * 建立 / 更新 / 略過 / 刪除、以及兩邊 metadata 綁定狀況。
 *
 * 在編輯器選 `dryRun` 執行（預設看最近 5 個事件），看「執行紀錄」。
 * 想看更多就改下面的 DRY_RUN_LIMIT，或直接呼叫 dryRunN(20)。
 */

var DRY_RUN_LIMIT = 5;

function dryRun() {
  dryRunN(DRY_RUN_LIMIT);
}

function dryRunN(limit) {
  var cfg = getConfig_();
  limit = limit || DRY_RUN_LIMIT;

  var min = new Date();
  min.setDate(min.getDate() - cfg.pastDays);

  var resp = Calendar.Events.list(cfg.sourceCal, {
    singleEvents: true,
    showDeleted: true,
    orderBy: 'startTime',
    timeMin: min.toISOString(),
    maxResults: limit
  });

  var items = resp.items || [];
  var lines = [];
  lines.push('===== DRY RUN（不會寫入任何日曆）=====');
  lines.push('翻譯引擎: ' + cfg.translator + ' | ' + cfg.sourceLang + ' → ' + cfg.targetLang);
  lines.push('來源 A: ' + cfg.sourceCal);
  lines.push('目標 B: ' + cfg.targetCal);
  lines.push('檢視事件數: ' + items.length + '（上限 ' + limit + '）');
  lines.push('');

  var counts = { create: 0, update: 0, skip: 0, 'delete': 0 };

  for (var i = 0; i < items.length; i++) {
    var event = items[i];
    var mirror = findMirror_(cfg.targetCal, event.id);
    lines.push('── 事件 ' + (i + 1) + ' ──────────────────────────────');
    lines.push('A.summary : ' + (event.summary || '(無標題)'));
    lines.push('A.id      : ' + event.id + '  | start: ' + stamp_(event.start));

    if (event.status === 'cancelled') {
      if (mirror) {
        counts['delete']++;
        lines.push('動作      : 🗑 DELETE 鏡像 ' + mirror.id + '（來源已取消/刪除）');
      } else {
        counts.skip++;
        lines.push('動作      : SKIP（來源已取消，且本來就沒有鏡像）');
      }
      lines.push('');
      continue;
    }

    var textHash = md5_([event.summary || '', event.description || '',
                         cfg.translator, cfg.targetLang].join('\u0001'));
    var fullHash = md5_([textHash, stamp_(event.start), stamp_(event.end),
                         event.location || ''].join('\u0001'));

    if (mirror && getPriv_(mirror, 'fullHash') === fullHash) {
      counts.skip++;
      lines.push('動作      : ⏭ SKIP（內容完全沒變）');
      lines.push('綁定      : B.id=' + mirror.id + '  ← sourceId=' + getPriv_(mirror, 'sourceId'));
      lines.push('');
      continue;
    }

    var reused = mirror && getPriv_(mirror, 'textHash') === textHash;
    var translated = reused
      ? { summary: mirror.summary, description: mirror.description || '' }
      : translateEvent_(event.summary || '', event.description || '', cfg);

    if (mirror) {
      counts.update++;
      lines.push('動作      : ✏ UPDATE 鏡像 ' + mirror.id + (reused ? '（沿用舊譯文）' : '（重新翻譯）'));
      lines.push('綁定      : A.mirrorId=' + (getPriv_(event, 'mirrorId') || '(尚未回寫)') +
                 '  ↔  B.sourceId=' + getPriv_(mirror, 'sourceId'));
    } else {
      counts.create++;
      lines.push('動作      : ➕ CREATE 新鏡像（並回寫 A.mirrorId）');
    }
    lines.push('B.summary : ' + translated.summary);
    if (event.description) {
      lines.push('A.desc    : ' + trunc_(event.description));
      lines.push('B.desc    : ' + trunc_(translated.description));
    }
    lines.push('');
  }

  lines.push('===== 總結 =====');
  lines.push('CREATE=' + counts.create + '  UPDATE=' + counts.update +
             '  SKIP=' + counts.skip + '  DELETE=' + counts['delete']);
  lines.push('（以上皆為預覽，未對日曆做任何變更。要真的執行請跑 syncCalendars）');

  Logger.log(lines.join('\n'));
  return lines.join('\n');
}

function trunc_(s) {
  s = String(s || '').replace(/\n/g, ' ⏎ ');
  return s.length > 120 ? s.substring(0, 120) + '…' : s;
}
