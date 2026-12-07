/**
 * 「對照」與「紀錄」分頁的讀寫。
 */

var MAP_HEADERS = ['狀態', 'A 標題（原文）', 'B 標題（翻譯）', '開始時間',
                   '最後同步', 'A 事件連結', 'B 事件連結', 'sourceId', 'mirrorId'];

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
}

function loadMapIndex_() {
  if (_mapCache) return _mapCache;
  var sh = mapSheet_();
  var last = sh.getLastRow();
  var index = {};
  if (last >= 2) {
    var ids = sh.getRange(2, 8, last - 1, 1).getValues(); // col H = sourceId
    for (var i = 0; i < ids.length; i++) {
      var id = String(ids[i][0]).trim();
      if (id) index[id] = i + 2;
    }
  }
  _mapCache = { sheet: sh, index: index, nextRow: last + 1 };
  return _mapCache;
}

/** 新增/更新「對照」分頁一列。event=來源A，mirror=鏡像B（或其預覽）。 */
function mapRow_(event, mirror, cfg, status) {
  var c = loadMapIndex_();
  var sourceId = event.id;
  var row = c.index[sourceId];
  if (!row) { row = c.nextRow++; c.index[sourceId] = row; }

  var aLink = event.htmlLink
    ? '=HYPERLINK("' + event.htmlLink + '","在 Google 日曆開啟")' : '';
  var bLink = (mirror && mirror.htmlLink)
    ? '=HYPERLINK("' + mirror.htmlLink + '","在 Google 日曆開啟")' : '';

  var values = [[
    status,
    event.summary || '(無標題)',
    (mirror && mirror.summary) || '',
    humanTime_(event.start),
    Utilities.formatDate(new Date(), SpreadsheetApp.getActive().getSpreadsheetTimeZone(), 'yyyy-MM-dd HH:mm'),
    aLink,
    bLink,
    sourceId,
    (mirror && mirror.id) || ''
  ]];
  c.sheet.getRange(row, 1, 1, MAP_HEADERS.length).setValues(values);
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

/** 寫一行紀錄到「紀錄」分頁（最新在上），同時寫進 Logger。 */
function log_(msg) {
  Logger.log(msg);
  try {
    var sh = logSheet_();
    sh.insertRowAfter(1);
    sh.getRange(2, 1, 1, 2).setValues([[
      Utilities.formatDate(new Date(), SpreadsheetApp.getActive().getSpreadsheetTimeZone(), 'yyyy-MM-dd HH:mm:ss'),
      String(msg)
    ]]);
    // 控制紀錄長度：超過 500 列就砍尾端
    var last = sh.getLastRow();
    if (last > 501) sh.deleteRows(502, last - 501);
  } catch (e) { Logger.log('寫紀錄失敗: ' + e); }
}
