/**
 * 翻譯引擎 — google（內建免費）或 openai（GPT），由設定分頁的 TRANSLATOR 決定。
 * 與 code 版相同。
 */

function translateEvent_(summary, description, cfg) {
  if (cfg.translator === 'openai') return translateWithOpenAI_(summary, description, cfg);
  return translateWithGoogle_(summary, description, cfg);
}

function translateWithGoogle_(summary, description, cfg) {
  var src = cfg.sourceLang === 'auto' ? '' : cfg.sourceLang;
  return { summary: gTranslate_(summary, src, cfg.targetLang),
           description: gTranslate_(description, src, cfg.targetLang) };
}

function gTranslate_(text, src, target) {
  if (!text) return '';
  try { return LanguageApp.translate(text, src, target); }
  catch (e) { log_('LanguageApp 翻譯失敗，保留原文: ' + e); return text; }
}

function translateWithOpenAI_(summary, description, cfg) {
  if (!summary && !description) return { summary: '', description: '' };
  var sys = 'You are a professional translator. Translate the calendar event ' +
            'fields into ' + cfg.targetLang + '. Preserve meaning, tone, names, ' +
            'dates, numbers, URLs and line breaks. Do not add commentary. ' +
            'Return ONLY a JSON object with keys "summary" and "description".';
  var payload = {
    model: cfg.openaiModel, temperature: 0,
    response_format: { type: 'json_object' },
    messages: [
      { role: 'system', content: sys },
      { role: 'user', content: JSON.stringify({ summary: summary, description: description }) }
    ]
  };
  var resp = UrlFetchApp.fetch('https://api.openai.com/v1/chat/completions', {
    method: 'post', contentType: 'application/json',
    headers: { Authorization: 'Bearer ' + cfg.openaiKey },
    payload: JSON.stringify(payload), muteHttpExceptions: true
  });
  if (resp.getResponseCode() !== 200) {
    log_('OpenAI 回傳 ' + resp.getResponseCode() + '，退回 Google 翻譯');
    return translateWithGoogle_(summary, description, cfg);
  }
  try {
    var content = JSON.parse(resp.getContentText()).choices[0].message.content;
    var out = JSON.parse(content);
    return { summary: out.summary != null ? String(out.summary) : summary,
             description: out.description != null ? String(out.description) : description };
  } catch (e) {
    log_('解析 OpenAI 回應失敗，退回 Google 翻譯: ' + e);
    return translateWithGoogle_(summary, description, cfg);
  }
}
