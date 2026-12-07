/**
 * 「對照」與「紀錄」分頁的讀寫。
 *
 * 「對照」分頁欄位（第 4、5 欄是給人編輯的「覆寫」欄，程式不會蓋掉）：
 *   1 狀態  2 A標題(原文)  3 B標題(機器翻譯)  4 覆寫標題  5 覆寫內文
 *   6 開始時間  7 最後同步  8 A連結  9 B連結  10 sourceId  11 mirrorId
 */

var MAP_HEADERS = ['狀態', 'A 標題（原文）', 'B 標題（機器翻譯）',
                   '覆寫標題（填了就用這個）', '覆寫內文（填了就用這個）',
                   '開始時間', '最後同步', 'A 事件連結', 'B 事件連結',
                   'sourceId', 'mirrorId'];
var COL_OVERRIDE_TITLE = 4;
var COL_OVERRIDE_DESC = 5;
var COL_SOURCE_ID = 10;

var _mapCache = null; // { sheet, index: {sourceId: rowNumber}, nextRow }

function mapSheet_() {
  var ss = SpreadsheetApp.getActive();
  var sh = ss.getSheetByName(SHEET_MAP);
  if (!sh) { sh = ss.insertSheet(SHEET_MAP); initMapSheet_(sh); }
  return sh;
}

function initMapSheet_(sh) {
  sh.clear();
  sh.getRange(1, 1, 1, MAP_HEADERS.length).setValues([MAP_HEADERS])
    .setFontWeight('bold').setBackground('#1a73e8').setFontColor('#ffffff');
  sh.setFrozenRows(1);
  sh.setColumnWidths(1, MAP_HEADERS.length, 160);
  // 覆寫欄用淡黃底色提示「這兩欄可以自己改」
  sh.getRange(1, COL_OVERRIDE_TITLE, sh.getMaxRows(), 2).setBackground('#fff8e1');
  sh.getRange(1, COL_OVERRIDE_TITLE, 1, 2).setBackground('#f9a825').setFontColor('#ffffff');
  _mapCache = null;
}

/** 回傳「對照」分頁目前的標題列是否與最新欄位定義相符。 */
function mapHeaderMatches_(sh) {
  if (sh.getLastColumn() < MAP_HEADERS.length) return false;
  var row = sh.getRange(1, 1, 1, MAP_HEADERS.length).getValues()[0];
  for (var i = 0; i < MAP_HEADERS.length; i++) {
    if (String(row[i]) !== MAP_HEADERS[i]) return false;
  }
  return true;
}

function loadMapIndex_() {
  if (_mapCache) return _mapCache;
  var sh = mapSheet_();
  var last = sh.getLastRow();
  var index = {};
  if (last >= 2) {
    var ids = sh.getRange(2, COL_SOURCE_ID, last - 1, 1).getValues();
    for (var i = 0; i < ids.length; i++) {
      var id = String(ids[i][0]).trim();
      if (id) index[id] = i + 2;
    }
  }
  _mapCache = { sheet: sh, index: index, nextRow: last + 1 };
  return _mapCache;
}

/** 讀取某來源事件的人工覆寫；沒有則回傳空字串。 */
function getOverride_(sourceId) {
  var c = loadMapIndex_();
  var row = c.index[sourceId];
  if (!row) return { summary: '', description: '' };
  var vals = c.sheet.getRange(row, COL_OVERRIDE_TITLE, 1, 2).getValues()[0];
  return {
    summary: vals[0] == null ? '' : String(vals[0]).trim(),
    description: vals[1] == null ? '' : String(vals[1]).trim()
  };
}

/**
 * 新增/更新「對照」分頁一列。只寫非覆寫欄（1-3、6-11），
 * 第 4、5 欄（覆寫標題/內文）保留使用者輸入，不覆蓋。
 * mtSummary = 機器翻譯標題（放第 3 欄供對照參考）。
 */
function mapRow_(event, mirror, cfg, status, mtSummary) {
  var c = loadMapIndex_();
  var sourceId = event.id;
  var row = c.index[sourceId];
  if (!row) { row = c.nextRow++; c.index[sourceId] = row; }

  var aLink = event.htmlLink
    ? '=HYPERLINK("' + event.htmlLink + '","在 Google 日曆開啟")' : '';
  var bLink = (mirror && mirror.htmlLink)
    ? '=HYPERLINK("' + mirror.htmlLink + '","在 Google 日曆開啟")' : '';
  var now = Utilities.formatDate(new Date(),
    SpreadsheetApp.getActive().getSpreadsheetTimeZone(), 'yyyy-MM-dd HH:mm');

  // 第 1-3 欄
  c.sheet.getRange(row, 1, 1, 3).setValues([[
    status, event.summary || '(無標題)', mtSummary || ''
  ]]);
  // 第 6-11 欄（跳過第 4、5 覆寫欄）
  c.sheet.getRange(row, 6, 1, 6).setValues([[
    humanTime_(event.start), now, aLink, bLink,
    sourceId, (mirror && mirror.id) || ''
  ]]);
}

function humanTime_(t) {
  if (!t) return '';
  if (t.date) return t.date + '（整天）';
  if (t.dateTime) {
    try {
      return Utilities.formatDate(new Date(t.dateTime),
        t.timeZone || SpreadsheetApp.getActive().getSpreadsheetTimeZone(),
        'yyyy-MM-dd HH:mm');
    } catch (e) { return t.dateTime; }
  }
  return '';
}

/* --- 紀錄分頁 --------------------------------------------------------------- */

function logSheet_() {
  var ss = SpreadsheetApp.getActive();
  var sh = ss.getSheetByName(SHEET_LOG);
  if (!sh) {
    sh = ss.insertSheet(SHEET_LOG);
    sh.getRange(1, 1, 1, 2).setValues([['時間', '訊息']])
      .setFontWeight('bold').setBackground('#1a73e8').setFontColor('#ffffff');
    sh.setFrozenRows(1);
    sh.setColumnWidth(1, 150); sh.setColumnWidth(2, 600);
  }
  return sh;
}

function log_(msg) {
  Logger.log(msg);
  try {
    var sh = logSheet_();
    sh.insertRowAfter(1);
    sh.getRange(2, 1, 1, 2).setValues([[
      Utilities.formatDate(new Date(), SpreadsheetApp.getActive().getSpreadsheetTimeZone(), 'yyyy-MM-dd HH:mm:ss'),
      String(msg)
    ]]);
    var last = sh.getLastRow();
    if (last > 501) sh.deleteRows(502, last - 501);
  } catch (e) { Logger.log('寫紀錄失敗: ' + e); }
}
