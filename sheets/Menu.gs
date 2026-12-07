/**
 * 自訂選單與一鍵操作 — 行政人員只用這個選單，不需進程式編輯器。
 */

var TRIGGER_FN = 'syncScheduled';

/** 開啟試算表時自動建立選單，並確保三個分頁存在（讓複製來的副本開箱即用）。 */
function onOpen() {
  SpreadsheetApp.getUi()
    .createMenu('日曆翻譯')
    .addItem('立即同步', 'menuSyncNow')
    .addItem('乾跑預覽（不寫入日曆）', 'menuDryRun')
    .addSeparator()
    .addItem('開啟自動同步（每 10 分鐘）', 'menuInstallTrigger')
    .addItem('停止自動同步', 'menuRemoveTrigger')
    .addItem('自動同步狀態', 'menuTriggerStatus')
    .addSeparator()
    .addItem('重置同步（下次做全量）', 'menuResetSync')
    .addItem('初始化分頁', 'menuSetup')
    .addToUi();
  // 只用 SpreadsheetApp（同檔案操作），simple trigger 免授權即可執行。
  try { ensureSheets_(); } catch (e) { /* 首次可能受限，改由選單手動初始化 */ }
}

/** 建立/補齊「設定／對照／紀錄」三個分頁（不需日曆授權）。 */
function ensureSheets_() {
  var ss = SpreadsheetApp.getActive();

  var cfg = ss.getSheetByName(SHEET_CONFIG);
  if (!cfg) {
    cfg = ss.insertSheet(SHEET_CONFIG, 0);
    cfg.getRange(1, 1, 1, 3).setValues([['設定項', '值', '說明']])
      .setFontWeight('bold').setBackground('#1a73e8').setFontColor('#ffffff');
    cfg.getRange(2, 1, CONFIG_ROWS.length, 3).setValues(CONFIG_ROWS);
    cfg.setColumnWidth(1, 180); cfg.setColumnWidth(2, 320); cfg.setColumnWidth(3, 420);
    cfg.setFrozenRows(1);
  } else {
    var existing = {};
    var last = cfg.getLastRow();
    if (last >= 2) cfg.getRange(2, 1, last - 1, 1).getValues()
      .forEach(function (r) { existing[String(r[0]).trim()] = true; });
    CONFIG_ROWS.forEach(function (row) { if (!existing[row[0]]) cfg.appendRow(row); });
  }

  var map = ss.getSheetByName(SHEET_MAP);
  if (!map) initMapSheet_(ss.insertSheet(SHEET_MAP));
  else if (!mapHeaderMatches_(map)) initMapSheet_(map); // 欄位改版 → 重建表頭

  logSheet_();

  // 移除複製新檔時殘留的空白預設分頁（Sheet1 / 工作表1）。
  ss.getSheets().forEach(function (s) {
    var n = s.getName();
    if ((n === 'Sheet1' || n === '工作表1') && s.getLastRow() === 0 &&
        ss.getSheets().length > 1) {
      ss.deleteSheet(s);
    }
  });
}

function toast_(msg, title) {
  SpreadsheetApp.getActive().toast(msg, title || '日曆翻譯', 8);
}
function alert_(msg) { SpreadsheetApp.getUi().alert(msg); }

function menuSyncNow() {
  try {
    toast_('開始同步…');
    var r = runSync_(false);
    toast_(r.msg || '完成', '同步完成');
  } catch (e) { alert_('同步失敗：\n' + e.message); }
}

function menuDryRun() {
  try {
    toast_('乾跑中（不會寫入日曆）…');
    var r = runSync_(true);
    alert_('乾跑完成（未變更日曆）：\n\n' + r.msg +
           '\n\n請看「對照」分頁預覽，確認無誤後再執行「立即同步」。');
  } catch (e) { alert_('乾跑失敗：\n' + e.message); }
}

/** 給時間觸發器呼叫（與選單分開，方便辨識）。 */
function syncScheduled() { runSync_(false); }

function menuInstallTrigger() {
  removeSyncTriggers_();
  ScriptApp.newTrigger(TRIGGER_FN).timeBased().everyMinutes(10).create();
  log_('已開啟自動同步（每 10 分鐘）');
  alert_('已開啟自動同步：每 10 分鐘自動執行一次。');
}

function menuRemoveTrigger() {
  var n = removeSyncTriggers_();
  log_('已停止自動同步（移除 ' + n + ' 個觸發器）');
  alert_(n > 0 ? '已停止自動同步。' : '目前沒有自動同步觸發器。');
}

function menuTriggerStatus() {
  var on = ScriptApp.getProjectTriggers().some(function (t) {
    return t.getHandlerFunction() === TRIGGER_FN;
  });
  alert_(on ? '自動同步：開啟中（每 10 分鐘）' : '自動同步：未開啟');
}

function removeSyncTriggers_() {
  var n = 0;
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() === TRIGGER_FN) { ScriptApp.deleteTrigger(t); n++; }
  });
  return n;
}

function menuResetSync() {
  PROP.deleteProperty(SYNC_TOKEN_KEY);
  log_('已重置 sync token，下次同步做全量');
  alert_('已重置。下次同步會重新掃描所有事件（依新設定重翻）。');
}

/** 建立/補齊「設定」「對照」「紀錄」三個分頁。 */
function menuSetup() {
  ensureSheets_();
  SpreadsheetApp.flush();
  alert_('分頁已就緒：\n• 設定 — 填入日曆 ID 等設定\n• 對照 — 同步後自動列出兩邊事件；' +
         '「覆寫標題／覆寫內文」兩欄填了就以你填的為準\n• 紀錄 — 執行紀錄\n\n' +
         '請到「設定」分頁填 SOURCE_CALENDAR_ID 與 TARGET_CALENDAR_ID，再執行「乾跑預覽」。');
}
