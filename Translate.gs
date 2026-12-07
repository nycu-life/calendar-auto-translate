/**
 * 翻譯引擎 — 可切換 google（內建免費）或 openai（GPT）。
 * 由 Script Property TRANSLATOR 決定，getConfig_() 讀入 cfg.translator。
 */

/** 翻譯一個事件的標題與內文，回傳 { summary, description }。 */
function translateEvent_(summary, description, cfg) {
  if (cfg.translator === 'openai') {
    return translateWithOpenAI_(summary, description, cfg);
  }
  return translateWithGoogle_(summary, description, cfg);
}

/* --- Google 內建翻譯 (LanguageApp) --- 免費、免 key ------------------------ */

function translateWithGoogle_(summary, description, cfg) {
  var src = cfg.sourceLang === 'auto' ? '' : cfg.sourceLang; // '' = 自動偵測
  return {
    summary: gTranslate_(summary, src, cfg.targetLang),
    description: gTranslate_(description, src, cfg.targetLang)
  };
}

function gTranslate_(text, src, target) {
  if (!text) return '';
  try {
    return LanguageApp.translate(text, src, target);
  } catch (e) {
    Logger.log('LanguageApp 翻譯失敗，保留原文: ' + e);
    return text;
  }
}

/* --- OpenAI GPT --- 標題+內文一次翻完，省 request ------------------------- */

function translateWithOpenAI_(summary, description, cfg) {
  if (!summary && !description) return { summary: '', description: '' };

  var sys = 'You are a professional translator. Translate the calendar event ' +
            'fields into ' + cfg.targetLang + '. Preserve meaning, tone, names, ' +
            'dates, numbers, URLs and line breaks. Do not add commentary. ' +
            'Return ONLY a JSON object with keys "summary" and "description".';

  var payload = {
    model: cfg.openaiModel,
    temperature: 0,
    response_format: { type: 'json_object' },
    messages: [
      { role: 'system', content: sys },
      { role: 'user', content: JSON.stringify({ summary: summary, description: description }) }
    ]
  };

  var resp = UrlFetchApp.fetch('https://api.openai.com/v1/chat/completions', {
    method: 'post',
    contentType: 'application/json',
    headers: { Authorization: 'Bearer ' + cfg.openaiKey },
    payload: JSON.stringify(payload),
    muteHttpExceptions: true
  });

  var code = resp.getResponseCode();
  if (code !== 200) {
    Logger.log('OpenAI 回傳 ' + code + '：' + resp.getContentText() + ' → 退回 Google 翻譯');
    return translateWithGoogle_(summary, description, cfg);
  }

  try {
    var content = JSON.parse(resp.getContentText()).choices[0].message.content;
    var out = JSON.parse(content);
    return {
      summary: out.summary != null ? String(out.summary) : summary,
      description: out.description != null ? String(out.description) : description
    };
  } catch (e) {
    Logger.log('解析 OpenAI 回應失敗，退回 Google 翻譯: ' + e);
    return translateWithGoogle_(summary, description, cfg);
  }
}
