/* IIM Kozhikode Roadmap Studio - AI providers, prompts, grounding checks, rule-based drafts
   Developed by Prof. Sreejesh S, IIM Kozhikode */
(function () {
  const RS = (globalThis.RS = globalThis.RS || {});

  // ---------------------------------------------------------------- settings
  const PROVIDERS = {
    openrouter: { label: 'OpenRouter (free models available)', model: 'openrouter/free', keyUrl: 'https://openrouter.ai/keys', hint: 'Create a free key at openrouter.ai/keys. Model "openrouter/free" picks a free model automatically (free use is rate-limited).' },
    gemini: { label: 'Google Gemini', model: 'gemini-2.5-flash', keyUrl: 'https://aistudio.google.com/apikey', hint: 'Create a key in Google AI Studio. Gemini has a free tier with daily limits.' },
    openai: { label: 'OpenAI', model: 'gpt-5.4-mini', keyUrl: 'https://platform.openai.com/api-keys', hint: 'Create a key at platform.openai.com. Usage is billed to your OpenAI account.' },
    anthropic: { label: 'Anthropic Claude', model: 'claude-sonnet-5-5', keyUrl: 'https://console.anthropic.com/settings/keys', hint: 'Create a key in the Claude Console. Usage is billed to your Anthropic account.' },
  };
  const SKEY = 'rs2.settings';
  function loadSettings() {
    let s = {};
    try { s = JSON.parse(localStorage.getItem(SKEY) || '{}'); } catch { s = {}; }
    s.provider = s.provider || 'openrouter';
    s.keys = s.keys || {};
    s.models = s.models || {};
    s.relay = s.relay || 'auto';
    s.me = s.me || { name: '', email: '' };
    return s;
  }
  function saveSettings(s) { try { localStorage.setItem(SKEY, JSON.stringify(s)); } catch (e) { RS.toast('Could not save settings in this browser: ' + e.message, 'err'); } }
  RS.settings = loadSettings();
  const modelOf = (p) => RS.settings.models[p] || PROVIDERS[p].model;
  const aiReady = () => !!RS.settings.keys[RS.settings.provider];

  // ---------------------------------------------------------------- transport
  function buildRequest(provider, key, model, system, user, maxTokens) {
    if (provider === 'openai') {
      return { url: 'https://api.openai.com/v1/chat/completions', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + key },
        body: { model, messages: [{ role: 'system', content: system }, { role: 'user', content: user }], response_format: { type: 'json_object' }, max_completion_tokens: Math.max(maxTokens, 16000) } };
    }
    if (provider === 'openrouter') {
      return { url: 'https://openrouter.ai/api/v1/chat/completions', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + key, 'http-referer': location.origin, 'x-title': 'IIM Kozhikode Roadmap Studio' },
        body: { model, messages: [{ role: 'system', content: system }, { role: 'user', content: user }], max_tokens: Math.max(maxTokens, 4000), response_format: { type: 'json_object' } } };
    }
    if (provider === 'anthropic') {
      return { url: 'https://api.anthropic.com/v1/messages', headers: { 'content-type': 'application/json', 'x-api-key': key, 'anthropic-version': '2023-06-01', 'anthropic-dangerous-direct-browser-access': 'true' },
        body: { model, max_tokens: maxTokens, system, messages: [{ role: 'user', content: user }] } };
    }
    if (provider === 'gemini') {
      const m = String(model).replace(/^models\//, '');
      return { url: 'https://generativelanguage.googleapis.com/v1beta/models/' + encodeURIComponent(m) + ':generateContent', headers: { 'content-type': 'application/json', 'x-goog-api-key': key },
        body: { systemInstruction: { parts: [{ text: system }] }, contents: [{ role: 'user', parts: [{ text: user }] }], generationConfig: { responseMimeType: 'application/json', maxOutputTokens: Math.max(maxTokens, 16384) } } };
    }
    throw new Error('Unknown AI provider');
  }

  function readReply(provider, data) {
    if (provider === 'openai' || provider === 'openrouter') {
      const ch = data.choices && data.choices[0];
      const c = ch && ch.message && ch.message.content;
      if (Array.isArray(c)) return c.map((p) => p.text || '').join('');
      if (!c && ch && ch.finish_reason === 'length') throw new Error('The model ran out of output tokens before answering. Try again or choose a larger model.');
      return c || '';
    }
    if (provider === 'anthropic') return (data.content || []).filter((p) => p.type === 'text').map((p) => p.text).join('');
    if (provider === 'gemini') {
      const cand = data.candidates && data.candidates[0];
      if (!cand) throw new Error(data.promptFeedback && data.promptFeedback.blockReason ? 'Gemini blocked the request: ' + data.promptFeedback.blockReason : 'Gemini returned no answer.');
      return ((cand.content && cand.content.parts) || []).filter((p) => !p.thought).map((p) => p.text || '').join('');
    }
    return '';
  }

  function friendly(status, text) {
    let msg = '';
    try { const j = JSON.parse(text); msg = (j.error && (j.error.message || j.error)) || j.message || ''; } catch { msg = String(text || '').slice(0, 300); }
    if (typeof msg !== 'string') msg = JSON.stringify(msg);
    if (status === 401 || status === 403) return 'The AI provider rejected the key (' + status + '). Check the key in Settings. ' + msg;
    if (status === 429) return 'Rate limit or free quota reached (429). Wait a minute, or switch model/provider in Settings. ' + msg;
    if (status === 404) return 'Model not found (404). Pick another model in Settings (use "Load models"). ' + msg;
    if (status === 402) return 'The provider says there is no credit on this account (402). ' + msg;
    return 'AI request failed (' + status + '). ' + msg;
  }

  async function send(r, method) {
    const useRelay = RS.settings.relay === 'always' && RS.server.ok;
    const direct = async () => {
      const ctl = new AbortController();
      const t = setTimeout(() => ctl.abort(), 180000);
      try {
        const res = await fetch(r.url, { method: method || 'POST', headers: r.headers, body: method === 'GET' ? undefined : JSON.stringify(r.body), signal: ctl.signal });
        return { status: res.status, text: await res.text() };
      } finally { clearTimeout(t); }
    };
    const relay = async () => {
      const res = await fetch('/api/ai', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ url: r.url, method: method || 'POST', headers: r.headers, body: r.body }) });
      const j = await res.json();
      if (!j.ok) throw new Error(j.error || 'Relay failed');
      return { status: j.status, text: j.text };
    };
    if (useRelay) return relay();
    try { return await direct(); }
    catch (e) {
      if (e.name === 'AbortError') throw new Error('The AI provider took longer than 3 minutes. Try again, or choose a faster model.');
      if (RS.server.ok && RS.settings.relay !== 'never') return relay();
      throw new Error('Could not reach the AI provider from this browser (' + e.message + '). Check your internet connection. If you are on the deployed site, set "Route AI calls through this site" in Settings.');
    }
  }

  async function call(system, user, opts) {
    const s = RS.settings;
    const p = s.provider, key = s.keys[p];
    if (!key) throw new Error('No AI key yet. Open Settings and add a key for ' + PROVIDERS[p].label + '.');
    const r = buildRequest(p, key, modelOf(p), system, user, (opts && opts.maxTokens) || 8000);
    const res = await send(r);
    if (res.status < 200 || res.status >= 300) throw new Error(friendly(res.status, res.text));
    let data;
    try { data = JSON.parse(res.text); } catch { throw new Error('The provider sent an answer that is not JSON.'); }
    const text = readReply(p, data);
    if (!text.trim()) throw new Error('The model returned an empty answer. Try again or choose another model.');
    return { text, model: modelOf(p), provider: p };
  }

  async function listModels(p) {
    const key = RS.settings.keys[p];
    let r;
    if (p === 'openrouter') r = { url: 'https://openrouter.ai/api/v1/models', headers: {} };
    if (p === 'openai') r = { url: 'https://api.openai.com/v1/models', headers: { authorization: 'Bearer ' + key } };
    if (p === 'anthropic') r = { url: 'https://api.anthropic.com/v1/models?limit=100', headers: { 'x-api-key': key, 'anthropic-version': '2023-06-01', 'anthropic-dangerous-direct-browser-access': 'true' } };
    if (p === 'gemini') r = { url: 'https://generativelanguage.googleapis.com/v1beta/models?pageSize=200', headers: { 'x-goog-api-key': key } };
    if (p !== 'openrouter' && !key) throw new Error('Add the key first.');
    const res = await send(r, 'GET');
    if (res.status !== 200) throw new Error(friendly(res.status, res.text));
    const j = JSON.parse(res.text);
    if (p === 'openrouter') {
      const free = (j.data || []).filter((m) => m.pricing && Number(m.pricing.prompt) === 0 && Number(m.pricing.completion) === 0).map((m) => m.id);
      return ['openrouter/free', ...free.filter((x) => x !== 'openrouter/free').sort()];
    }
    if (p === 'openai') return (j.data || []).map((m) => m.id).filter((id) => /^(gpt|o\d|chatgpt)/.test(id) && !/(audio|realtime|transcribe|tts|image|embedding|search|moderation|instruct)/.test(id)).sort();
    if (p === 'anthropic') return (j.data || []).map((m) => m.id);
    if (p === 'gemini') return (j.models || []).filter((m) => (m.supportedGenerationMethods || []).includes('generateContent')).map((m) => m.name.replace(/^models\//, '')).filter((n) => !/(tts|image|embedding|aqa|live|audio)/.test(n));
    return [];
  }

  async function test() {
    const r = await call('Return JSON only.', 'Reply with {"ok": true, "note": "connected"} and nothing else.', { maxTokens: 400 });
    const j = RS.parseJSON(r.text);
    if (!j || j.ok !== true) throw new Error('Connected, but the model did not follow the JSON instruction. Choose a stronger model.');
    return r;
  }

  // ---------------------------------------------------------------- run a step
  async function generate(step, ws, mode, doc) {
    if (mode === 'rules') { const d = RS.draftRules(step, ws); return { step, source: 'rules', at: new Date().toISOString(), items: d.items.map((x) => Object.assign(x, { source: 'rules' })), gaps: d.gaps }; }
    const pkey = step === 'extract' ? 'extract' : step;
    const prompt = RS.PROMPTS[pkey](ws, doc);
    const r = await call(RS.SYSTEM, prompt, { maxTokens: 8000 });
    const j = RS.parseJSON(r.text);
    if (!j || typeof j !== 'object') {
      const e = new Error('The model did not return valid JSON. Try again, or choose a stronger model in Settings.');
      e.raw = r.text; throw e;
    }
    if (step === 'extract') j.__doc = doc;
    const { items, gaps } = RS.toItems(step, ws, j);
    return { step, source: 'ai', model: r.model, provider: r.provider, at: new Date().toISOString(), items: items.map((x) => Object.assign(x, { source: 'ai' })), gaps };
  }

  Object.assign(RS, { PROVIDERS, loadSettings, saveSettings, modelOf, aiReady, aiCall: call, listModels, aiTest: test, generate, buildRequest, readReply });
})();
