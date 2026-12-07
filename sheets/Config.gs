/**
 * 設定 — 從「設定」分頁的儲存格讀取，行政人員直接在試算表上填即可。
 *
 * 例外：OPENAI_API_KEY 與 sync token 存在 Script Properties，不放試算表，
 * 以免分享試算表時外洩金鑰。API key 請在「專案設定 → 指令碼屬性」設定。
 */

var PROP = PropertiesService.getScriptProperties();

var SHEET_CONFIG = '設定';
var SHEET_MAP = '對照';
var SHEET_LOG = '紀錄';
var SYNC_TOKEN_KEY = 'SYNC_TOKEN';

/** 設定分頁的預設列：key, 預設值, 說明。 */
var CONFIG_ROWS = [
  ['SOURCE_CALENDAR_ID', '', '來源日曆 A 的 ID（必填）'],
  ['TARGET_CALENDAR_ID', '', '目標日曆 B 的 ID（必填，建議另開新日曆）'],
  ['TRANSLATOR', 'google', '翻譯引擎：google（免費）或 openai（GPT）'],
  ['TARGET_LANG', 'en', '目標語言。Google 用 en；OpenAI 用 English'],
  ['SOURCE_LANG', 'zh-TW', '來源語言，填 auto 可自動偵測'],
  ['OPENAI_MODEL', 'gpt-4o-mini', 'OpenAI 模型（API key 請設在指令碼屬性 OPENAI_API_KEY）'],
  ['PAST_DAYS', '1', '第一次/重置後往回抓幾天']
];

/** 讀取設定分頁 → 設定物件，缺必填就丟錯。 */
function getConfig_() {
  var sh = SpreadsheetApp.getActive().getSheetByName(SHEET_CONFIG);
  if (!sh) throw new Error('找不到「設定」分頁，請先從選單執行「初始化分頁」。');

  var values = sh.getRange(2, 1, Math.max(sh.getLastRow() - 1, 1), 2).getValues();
  var m = {};
  values.forEach(function (r) {
    var k = String(r[0]).trim();
    if (k) m[k] = (r[1] === null || r[1] === undefined) ? '' : String(r[1]).trim();
  });

  if (!m.SOURCE_CALENDAR_ID) throw new Error('「設定」分頁缺少 SOURCE_CALENDAR_ID');
  if (!m.TARGET_CALENDAR_ID) throw new Error('「設定」分頁缺少 TARGET_CALENDAR_ID');
  var translator = (m.TRANSLATOR || 'google').toLowerCase();
  var openaiKey = PROP.getProperty('OPENAI_API_KEY') || '';
  if (translator === 'openai' && !openaiKey) {
    throw new Error('TRANSLATOR=openai 需要在「專案設定 → 指令碼屬性」設定 OPENAI_API_KEY');
  }

  return {
    sourceCal: m.SOURCE_CALENDAR_ID,
    targetCal: m.TARGET_CALENDAR_ID,
    translator: translator,
    targetLang: m.TARGET_LANG || (translator === 'openai' ? 'English' : 'en'),
    sourceLang: m.SOURCE_LANG || 'zh-TW',
    openaiKey: openaiKey,
    openaiModel: m.OPENAI_MODEL || 'gpt-4o-mini',
    pastDays: parseInt(m.PAST_DAYS || '1', 10) || 1
  };
}
