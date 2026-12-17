/* IIM Kozhikode Roadmap Studio - the roadmap method shared by the browser and the server (MCP):
   prompts, grounding checks, rule-based drafts, applying approved items, audience views, suggestions.
   Developed by Prof. Sreejesh S, IIM Kozhikode */
(function () {
  const RS = (globalThis.RS = globalThis.RS || {});
  const { norm, num } = RS;

  // ---------------------------------------------------------------- JSON
  function parseJSON(text) {
    let t = String(text || '').replace(/<think(?:ing)?>[\s\S]*?<\/think(?:ing)?>/gi, '').trim();
    const fence = t.match(/```(?:json)?\s*([\s\S]*?)```/i);
    if (fence && fence[1].trim().startsWith('{')) t = fence[1].trim();
    t = t.replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/i, '').trim();
    const tryParse = (s) => { try { return JSON.parse(s); } catch { return undefined; } };
    let j = tryParse(t);
    if (j !== undefined) return j;
    const a = t.indexOf('{'), b = t.lastIndexOf('}');
    if (a >= 0 && b > a) {
      const mid = t.slice(a, b + 1);
      j = tryParse(mid);
      if (j !== undefined) return j;
      j = tryParse(mid.replace(/,\s*([}\]])/g, '$1').replace(/[“”]/g, '"'));
      if (j !== undefined) return j;
    }
    return null;
  }

  // ---------------------------------------------------------------- context
  function rows(list, drop) {
    return list.map((r) => {
      const o = {};
      for (const [k, v] of Object.entries(r)) if (k !== '_id' && !(drop || []).includes(k) && v !== '' && v !== false && v !== null && v !== undefined) o[k] = v;
      return o;
    });
  }
  function inputsJSON(ws, keys) {
    const I = ws.inputs, o = {};
    for (const k of keys) {
      if (k === 'context' || k === 'bmc') { const f = {}; for (const [a, b] of Object.entries(I[k])) if (String(b).trim()) f[a] = b; o[k] = f; }
      else o[k] = rows(I[k]);
    }
    return JSON.stringify(o, null, 1);
  }
  function docsText(ws, budget) {
    const docs = ws.inputs.docs;
    if (!docs.length) return '(no documents)';
    const per = Math.max(2000, Math.floor(budget / docs.length));
    return docs.map((d) => `[${d.ref}] ${d.name}\n${d.text.length > per ? d.text.slice(0, per) + '\n…(truncated)' : d.text}`).join('\n\n---\n\n');
  }
  function approvedJSON(ws) {
    const rm = ws.rm;
    return JSON.stringify({
      vision: rm.vision,
      objectives: rm.objectives.map((o) => ({ code: o.code, title: o.title, metric: o.metric, baseline: o.baseline, target: o.target })),
      themes: rm.themes.map((t) => ({ name: t.name, outcome: t.outcome, objectiveCodes: t.objectiveIds.map((id) => (rm.objectives.find((o) => o.id === id) || {}).code).filter(Boolean), personas: t.personas })),
      features: rm.features.map((f) => ({ code: f.code, name: f.name, theme: (rm.themes.find((t) => t.id === f.themeId) || {}).name || '', bucket: f.bucket, themeOnly: !!f.themeOnly, personas: f.personas, d: f.d, f: f.f, v: f.v, kano: f.kano, confidence: f.confidence, stage: f.stage, effort: f.effort, deps: f.deps, mandate: f.mandate, infra: f.infra, notBefore: f.notBefore, placementReason: f.why })),
      additional: rm.additional,
      disclaimer: rm.disclaimer,
    }, null, 1);
  }

  const SYSTEM = `You are a senior product manager and roadmap coach using the IIM Kozhikode roadmap method (developed by Prof. Sreejesh S).
Method: a roadmap has main components (vision, objectives, timeframes Now/Next/Later with confidence, themes as customer outcomes, disclaimer), supporting components (features, target customers, stage of development, confidence) and additional information (project, platform, external drivers, financial).
Rules you must follow:
1. Use ONLY the facts in INPUTS and DOCUMENTS. Never invent customers, numbers, dates, competitors, regulations, sources or features.
2. Every item must cite the input ids it rests on in "refs": evidence ids (e.g. E04), goal codes (G2), idea codes (exactly as written in the ideas backlog), document refs (D3).
3. If the inputs do not support something, leave it out and explain what is missing in "gaps".
4. Write plainly for business readers: short sentences, no jargon, no hype, no marketing language.
5. Return ONE JSON object exactly in the requested shape. No markdown fences, no commentary outside the JSON.`;

  const PROMPTS = {
    vision: (ws) => `TASK: Draft the product vision for ${ws.inputs.context.product || 'the product'}.
Give 3 alternative options. Each is ONE sentence of at most 30 words, says how customers benefit (not which features), and should stay valid for 2–3 years. Reflect the company strategy, the leadership brief, the vision notes and the strongest customer evidence.
SHAPE: {"options":[{"vision":"...","why":"one sentence on which inputs it reflects","refs":["E01","D2"]}],"gaps":["..."]}

INPUTS:
${inputsJSON(ws, ['context', 'goals', 'personas', 'evidence', 'bmc'])}

DOCUMENTS:
${docsText(ws, 30000)}`,

    objectives: (ws) => `TASK: Turn the business goals into 3–6 roadmap objectives for the planning horizon ${ws.inputs.context.horizon || ''}.
Each objective is an outcome with a metric, a baseline and a target. Copy baselines and targets exactly from the inputs; never invent a number. If a baseline or target is missing, leave the field empty and add a gap. Number them O1, O2…
SHAPE: {"objectives":[{"code":"O1","title":"short outcome","metric":"...","baseline":"...","target":"...","due":"...","goalCode":"G1","why":"...","refs":["G1","E03"]}],"gaps":["..."]}

APPROVED VISION: ${ws.rm.vision || '(none yet)'}

INPUTS:
${inputsJSON(ws, ['context', 'goals', 'evidence'])}`,

    themes: (ws) => `TASK: Group the evidence into 4–8 roadmap themes.
A theme is an outcome a customer or the business would notice (not a feature, not a project). Give it a short name (2–5 words) and a one-sentence outcome. Link each theme to objective codes from APPROVED OBJECTIVES, to persona names exactly as written in PERSONAS, and to the evidence ids that support it. Include an enabling (platform) theme only if the inputs show a platform need. Use the theme hints in the inputs where they fit.
SHAPE: {"themes":[{"name":"...","outcome":"...","objectiveCodes":["O1"],"personas":["..."],"evidenceIds":["E01"],"why":"...","refs":["E01"]}],"gaps":["..."]}

APPROVED VISION: ${ws.rm.vision || '(none yet)'}
APPROVED OBJECTIVES: ${JSON.stringify(ws.rm.objectives.map((o) => ({ code: o.code, title: o.title, metric: o.metric })))}

INPUTS:
${inputsJSON(ws, ['context', 'personas', 'evidence', 'journey', 'ideas'])}

DOCUMENTS:
${docsText(ws, 24000)}`,

    features: (ws) => `TASK: Map EVERY idea in the ideas backlog to one approved theme, or to no theme if it serves none.
For each idea: use its code exactly; keep its name (you may tighten the wording); write one sentence on what the customer gets; set themeName to an approved theme name exactly, or "" if it serves no theme; name the personas it serves (exact persona names); set onCriticalPath to true only if the customer needs it to reach the aha moment in the journey map. Do NOT add ideas that are not in the backlog.
SHAPE: {"features":[{"ideaCode":"...","name":"...","description":"...","themeName":"...","personas":["..."],"onCriticalPath":false,"why":"...","refs":["..."]}],"gaps":["..."]}

APPROVED THEMES: ${JSON.stringify(ws.rm.themes.map((t) => ({ name: t.name, outcome: t.outcome })))}

INPUTS:
${inputsJSON(ws, ['personas', 'ideas', 'journey', 'evidence'])}`,

    scores: (ws) => `TASK: Score every feature below.
D = desirability (customer evidence), F = feasibility (effort, dependencies, platform notes), V = viability (objectives, business model) — each 1, 2 or 3. Kano type: Basic, Performance or Excitement. Confidence 0–100 that it is the right solution (consider stage and any test results).
Where the inputs already give a value, keep it unless the inputs clearly contradict it, and say so in "why".
SHAPE: {"scores":[{"code":"...","d":3,"f":2,"v":3,"kano":"Performance","confidence":70,"why":"...","refs":["..."]}],"gaps":["..."]}

FEATURES: ${JSON.stringify(ws.rm.features.map((f) => ({ code: f.code, name: f.name, description: f.description, theme: (ws.rm.themes.find((t) => t.id === f.themeId) || {}).name || '', d: f.d, f: f.f, v: f.v, kano: f.kano, confidence: f.confidence, stage: f.stage, effort: f.effort, deps: f.deps })))}
APPROVED OBJECTIVES: ${JSON.stringify(ws.rm.objectives.map((o) => ({ code: o.code, title: o.title })))}

INPUTS:
${inputsJSON(ws, ['evidence', 'platform', 'bmc'])}`,

    placementReview: (ws) => `TASK: Review the Now / Next / Later placement below, which was produced by fixed rules (feature gate, mandates, infrastructure, DFV score, capacity, dependencies).
Point out at most 8 placements a demanding head of product would question, using the evidence, objectives, journey (aha moment), external drivers and capacity. Do not restate the rules; argue from the inputs.
SHAPE: {"issues":[{"severity":"high|medium|low","area":"Placement","issue":"...","suggestion":"...","refs":["..."]}]}

ROADMAP: ${approvedJSON(ws)}

INPUTS:
${inputsJSON(ws, ['context', 'journey', 'drivers', 'risks'])}`,

    additional: (ws) => `TASK: Draft the additional information shown alongside the roadmap, using only the inputs:
project (dependencies between features, risks, resourcing), platform (scalability, infrastructure), external drivers (regulation, competition, partner and market events, with dates) and financial context (market and business figures). Keep source names and links exactly as given.
SHAPE: {"project":[{"text":"...","refs":["..."]}],"platform":[{"text":"...","refs":["..."]}],"external":[{"text":"...","date":"...","source":"...","link":"...","refs":["..."]}],"financial":[{"text":"...","source":"...","link":"...","refs":["..."]}],"gaps":["..."]}

ROADMAP: ${approvedJSON(ws)}

INPUTS:
${inputsJSON(ws, ['drivers', 'financial', 'platform', 'risks', 'bmc'])}`,

    disclaimer: (ws) => `TASK: Write the roadmap disclaimer in 2–3 sentences: a statement of strategic intent as of ${ws.inputs.context.asOf || 'today'}; what may change it (customer feedback, regulation, technical feasibility, and anything specific in the inputs); timeframes are directional, not commitments.
SHAPE: {"disclaimer":"...","refs":["..."]}

INPUTS:
${inputsJSON(ws, ['context', 'drivers'])}`,

    review: (ws) => `TASK: Review this roadmap like a demanding head of product before it goes to stakeholders.
Look for: themes that are disguised features; objectives without measurable targets; features that serve no persona; placement that ignores evidence, dependencies, capacity or external dates; stakeholder needs not addressed; too many excitement features at once; anything that would create an Osborne effect if shown to customers. At most 10 issues, most important first.
SHAPE: {"issues":[{"severity":"high|medium|low","area":"...","issue":"...","suggestion":"...","refs":["..."]}]}

ROADMAP: ${approvedJSON(ws)}

INPUTS:
${inputsJSON(ws, ['context', 'goals', 'personas', 'stakeholders', 'evidence', 'journey', 'drivers', 'risks'])}`,

    extract: (ws, doc) => `TASK: Read the document [${doc.ref}] "${doc.name}" and extract inputs for a product roadmap.
Extract only what the document actually says. For every item include "quote": a short verbatim quote (max 25 words) copied exactly from the document that supports it.
- evidence: facts about customers, usage, market or operations (with counts and the base, e.g. 29 of 42, where given)
- ideas: proposed solutions or feature requests (with who asked, if stated)
- goals: business goals with metric, baseline, target if stated
- personas: customer types described
- drivers: external events, regulation or deadlines with dates
- stakeholders: named people with their team and what they need
SHAPE: {"evidence":[{"summary":"...","count":"","base":"","sourceType":"Interview|Survey|Support data|Analytics|Experiment|Public data|Stakeholder|Sales request|Competitor|Document|Other","theme":"","quote":"..."}],"ideas":[{"name":"...","description":"...","source":"...","requestedBy":"","quote":"..."}],"goals":[{"goal":"...","metric":"","baseline":"","target":"","quote":"..."}],"personas":[{"name":"...","profile":"","job":"","frustration":"","quote":"..."}],"drivers":[{"driver":"...","date":"","effect":"","quote":"..."}],"stakeholders":[{"name":"...","team":"","needs":"","quote":"..."}]}

DOCUMENT [${doc.ref}] ${doc.name}:
${doc.text.slice(0, 60000)}`,
  };

  // ---------------------------------------------------------------- grounding
  function corpus(ws) {
    if (ws.__corpusRev === ws.__rev && ws.__corpus) return ws.__corpus;
    const parts = [];
    for (const c of RS.CATS) {
      const v = ws.inputs[c.key];
      if (c.type === 'docs') v.forEach((d) => parts.push(d.text));
      else parts.push(JSON.stringify(v));
    }
    const s = parts.join('\n').toLowerCase();
    ws.__corpus = s; ws.__corpusRev = ws.__rev;
    return s;
  }
  function numbersOf(s) { return (String(s || '').match(/\d+(?:[.,]\d+)?/g) || []).map((x) => x.replace(',', '.')); }
  function numbersGrounded(ws, text) {
    const c = corpus(ws).replace(/,(\d{3})/g, '$1');
    return numbersOf(text).filter((n) => !c.includes(n.replace(/\.0+$/, '')));
  }
  const squash = (s) => String(s || '').toLowerCase().replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/[–—]/g, '-').replace(/\s+/g, ' ').trim();
  function knownRefs(ws) {
    const set = new Set();
    ws.inputs.evidence.forEach((e) => set.add(norm(e.id)));
    ws.inputs.goals.forEach((g) => set.add(norm(g.code)));
    ws.inputs.ideas.forEach((i) => set.add(norm(i.code)));
    ws.inputs.docs.forEach((d) => set.add(norm(d.ref)));
    ws.rm.objectives.forEach((o) => set.add(norm(o.code)));
    return set;
  }
  function cleanRefs(ws, refs) {
    const k = knownRefs(ws);
    const arr = Array.isArray(refs) ? refs : refs ? [refs] : [];
    return { ok: arr.filter((r) => k.has(norm(r))), bad: arr.filter((r) => !k.has(norm(r))) };
  }
  const personaNames = (ws) => ws.inputs.personas.map((p) => p.name).filter(Boolean);
  function matchPersonas(ws, list) {
    const names = personaNames(ws);
    const out = [], bad = [];
    (Array.isArray(list) ? list : String(list || '').split(/[,;]+/)).map((x) => String(x).trim()).filter(Boolean).forEach((x) => {
      const hit = names.find((n) => norm(n) === norm(x)) || names.find((n) => norm(n).includes(norm(x)) || norm(x).includes(norm(n)));
      if (hit) { if (!out.includes(hit)) out.push(hit); } else bad.push(x);
    });
    return { ok: out, bad };
  }

  function item(data, extra) {
    return Object.assign({ id: RS.uid('p'), data, refs: [], flags: [], checked: true, why: '' }, extra || {});
  }

  // Turn a model answer into checked/unchecked proposal items with flags
  function toItems(step, ws, j) {
    const items = [];
    const gaps = Array.isArray(j.gaps) ? j.gaps.filter(Boolean).map(String) : [];
    const refsOf = (o, it) => { const r = cleanRefs(ws, o.refs); it.refs = r.ok; if (r.bad.length) it.flags.push('Cited ids not found in your inputs were removed: ' + r.bad.join(', ')); return r; };
    if (step === 'vision') {
      (j.options || []).slice(0, 5).forEach((o, i) => {
        const it = item({ vision: String(o.vision || '').trim(), why: String(o.why || '') }, { checked: i === 0, why: o.why });
        refsOf(o, it);
        if (!it.data.vision) return;
        const bad = numbersGrounded(ws, it.data.vision); if (bad.length) { it.flags.push('Number(s) not found in your inputs: ' + bad.join(', ')); it.checked = false; }
        items.push(it);
      });
    }
    if (step === 'objectives') {
      (j.objectives || []).forEach((o, i) => {
        const it = item({ code: o.code || 'O' + (i + 1), title: String(o.title || '').trim(), metric: o.metric || '', baseline: String(o.baseline ?? ''), target: String(o.target ?? ''), due: o.due || '', goalCode: o.goalCode || '' }, { why: o.why });
        const r = refsOf(o, it);
        const bad = numbersGrounded(ws, it.data.baseline + ' ' + it.data.target);
        if (bad.length) { it.flags.push('Baseline/target number(s) not found in your inputs: ' + bad.join(', ') + '. Check before approving.'); it.checked = false; }
        if (!it.data.baseline || !it.data.target) it.flags.push('Missing baseline or target.');
        if (!r.ok.length) { it.flags.push('No input cited.'); it.checked = false; }
        if (it.data.title) items.push(it);
      });
    }
    if (step === 'themes') {
      (j.themes || []).forEach((o) => {
        const p = matchPersonas(ws, o.personas);
        const ev = cleanRefs(ws, o.evidenceIds);
        const codes = (o.objectiveCodes || []).filter((c) => ws.rm.objectives.some((ob) => norm(ob.code) === norm(c)));
        const it = item({ name: String(o.name || '').trim(), outcome: String(o.outcome || '').trim(), objectiveCodes: codes, personas: p.ok, evidenceIds: ev.ok }, { why: o.why });
        refsOf(o, it);
        if (p.bad.length) it.flags.push('Persona(s) not in your inputs removed: ' + p.bad.join(', '));
        if (ev.bad.length) it.flags.push('Evidence ids not found removed: ' + ev.bad.join(', '));
        if (!ev.ok.length) { it.flags.push('No evidence cited.'); it.checked = false; }
        if (!codes.length) it.flags.push('Not linked to an approved objective.');
        if (it.data.name) items.push(it);
      });
    }
    if (step === 'features') {
      const ideas = ws.inputs.ideas;
      const seen = new Set();
      (j.features || []).forEach((o) => {
        const idea = ideas.find((x) => norm(x.code) === norm(o.ideaCode));
        const p = matchPersonas(ws, o.personas);
        const theme = ws.rm.themes.find((t) => norm(t.name) === norm(o.themeName));
        const it = item({ ideaCode: idea ? idea.code : String(o.ideaCode || ''), name: String(o.name || (idea && idea.name) || '').trim(), description: String(o.description || '').trim(), themeName: theme ? theme.name : '', personas: p.ok, critical: !!o.onCriticalPath }, { why: o.why });
        refsOf(o, it);
        if (!idea) { it.flags.push('Not in your ideas backlog. The AI may not add features; add it to the backlog first if you want it.'); it.checked = false; }
        else if (seen.has(norm(idea.code))) return; else seen.add(norm(idea.code));
        if (o.themeName && !theme) it.flags.push('Theme "' + o.themeName + '" is not an approved theme; left unassigned.');
        if (!theme) it.flags.push('Serves no theme: it will be kept off the roadmap.');
        if (p.bad.length) it.flags.push('Persona(s) not in your inputs removed: ' + p.bad.join(', '));
        items.push(it);
      });
      ideas.filter((x) => !seen.has(norm(x.code))).forEach((x) => {
        const it = item({ ideaCode: x.code, name: x.name, description: x.description || '', themeName: (ws.rm.themes.find((t) => norm(t.name) === norm(x.theme)) || {}).name || '', personas: matchPersonas(ws, x.personas).ok, critical: false }, { why: 'The AI did not return this idea; filled from your backlog.' });
        it.flags.push('Missing from the AI answer; taken from your backlog unchanged.');
        items.push(it);
      });
    }
    if (step === 'scores') {
      (j.scores || []).forEach((o) => {
        const f = ws.rm.features.find((x) => norm(x.code) === norm(o.code));
        if (!f) return;
        const cl = (v) => { const n = Math.round(num(v) || 0); return n >= 1 && n <= 3 ? String(n) : ''; };
        const data = { code: f.code, d: cl(o.d), f: cl(o.f), v: cl(o.v), kano: ['Basic', 'Performance', 'Excitement'].find((k) => norm(k) === norm(o.kano)) || '', confidence: num(o.confidence) === null ? '' : Math.max(0, Math.min(100, Math.round(num(o.confidence)))) };
        const it = item(data, { why: o.why });
        refsOf(o, it);
        const changes = [];
        ['d', 'f', 'v', 'kano', 'confidence'].forEach((k) => { if (String(f[k] ?? '') !== '' && String(f[k]) !== String(data[k])) changes.push(`${k.toUpperCase()} ${f[k]} → ${data[k]}`); });
        if (changes.length) it.flags.push('Changes a value from your inputs: ' + changes.join(', '));
        items.push(it);
      });
    }
    if (step === 'additional') {
      ['project', 'platform', 'external', 'financial'].forEach((sec) => (j[sec] || []).forEach((o) => {
        const it = item({ section: sec, text: String(o.text || '').trim(), date: o.date || '', source: o.source || '', link: o.link || '' });
        const r = refsOf(o, it);
        const bad = numbersGrounded(ws, it.data.text + ' ' + it.data.date);
        if (bad.length) { it.flags.push('Number(s) not found in your inputs: ' + bad.join(', ')); it.checked = false; }
        if (!r.ok.length) { it.flags.push('No input cited.'); it.checked = false; }
        if (it.data.link && !corpus(ws).includes(String(it.data.link).toLowerCase())) { it.flags.push('Link not found in your inputs; removed.'); it.data.link = ''; }
        if (it.data.text) items.push(it);
      }));
    }
    if (step === 'disclaimer') {
      const it = item({ text: String(j.disclaimer || '').trim() });
      refsOf(j, it);
      if (it.data.text) items.push(it);
    }
    if (step === 'review' || step === 'placementReview') {
      (j.issues || []).slice(0, 12).forEach((o) => {
        const it = item({ severity: ['high', 'medium', 'low'].includes(o.severity) ? o.severity : 'medium', area: o.area || 'General', issue: String(o.issue || ''), suggestion: String(o.suggestion || '') });
        refsOf(o, it);
        if (it.data.issue) items.push(it);
      });
    }
    if (step === 'extract') {
      const doc = j.__doc;
      const text = squash(doc.text);
      const cats = { evidence: 'evidence', ideas: 'ideas', goals: 'goals', personas: 'personas', drivers: 'drivers', stakeholders: 'stakeholders' };
      for (const [k, cat] of Object.entries(cats)) (j[k] || []).forEach((o) => {
        const q = squash(o.quote);
        const data = Object.assign({}, o); delete data.quote;
        const it = item({ cat, row: data, quote: o.quote || '' });
        if (!q || !text.includes(q.replace(/^"|"$/g, '').slice(0, 200))) { it.flags.push('Quote not found word-for-word in the document. Check it before adding.'); it.checked = false; }
        if (cat === 'evidence') { data.source = data.source || doc.name; data.provenance = 'AI draft'; data.sourceType = RS.OPT.sourceType.includes(data.sourceType) ? data.sourceType : 'Document'; }
        items.push(it);
      });
    }
    return { items, gaps };
  }

  // ---------------------------------------------------------------- rule-based drafts (no AI)
  function draft(step, ws) {
    const I = ws.inputs, items = [], gaps = [];
    if (step === 'vision') {
      // one option per line; drop list markers and a short leading label such as "Draft 1:" or "Meera's draft from her notes:"
      const notes = String(I.context.visionNotes || '').split(/\n+/).map((s) => s.replace(/^[-•*\d.)\s]+/, '').replace(/^[^:.!?]{2,45}:\s+(?=\S)/, '').trim()).filter((s) => s.length > 15);
      notes.slice(0, 3).forEach((v, i) => items.push(item({ vision: v, why: 'Taken from your vision notes.' }, { checked: i === 0, why: 'From the vision notes in Company and product context.' })));
      if (!notes.length) gaps.push('No vision notes in your inputs. Write the vision yourself, or use AI.');
    }
    if (step === 'objectives') {
      I.goals.forEach((g, i) => {
        const it = item({ code: 'O' + (i + 1), title: g.goal || '', metric: g.metric || '', baseline: String(g.baseline ?? ''), target: String(g.target ?? ''), due: g.due || '', goalCode: g.code }, { why: 'From goal ' + g.code + '.' });
        it.refs = [g.code];
        if (!g.metric || !String(g.baseline ?? '').trim() || !String(g.target ?? '').trim()) it.flags.push('Missing metric, baseline or target.');
        if (it.data.title) items.push(it);
      });
    }
    if (step === 'themes') {
      const names = [];
      [...I.evidence.map((e) => e.theme), ...I.ideas.map((x) => x.theme)].forEach((t) => { t = String(t || '').trim(); if (t && !names.some((n) => norm(n) === norm(t))) names.push(t); });
      names.forEach((n) => {
        const ev = I.evidence.filter((e) => norm(e.theme) === norm(n)).map((e) => e.id);
        const per = new Set();
        I.ideas.filter((x) => norm(x.theme) === norm(n)).forEach((x) => matchPersonas(ws, x.personas).ok.forEach((p) => per.add(p)));
        const it = item({ name: n, outcome: '', objectiveCodes: [], personas: [...per], evidenceIds: ev }, { why: 'Grouped from the theme hints in your evidence and ideas.' });
        it.refs = ev;
        it.flags.push('Write the outcome and link objectives after approving.');
        items.push(it);
      });
      if (!names.length) gaps.push('Your evidence and ideas have no theme hints. Use AI, add your own themes below, or add theme hints in Inputs.');
    }
    if (step === 'features') {
      const aha = I.journey.findIndex((j) => j.aha);
      const pathText = aha >= 0 ? I.journey.slice(0, aha + 1).map((j) => j.opportunity + ' ' + j.step).join(' ') : '';
      I.ideas.forEach((x) => {
        const theme = ws.rm.themes.find((t) => norm(t.name) === norm(x.theme));
        const crit = !!pathText && new RegExp('\\b' + String(x.code).replace(/[^A-Za-z0-9]/g, '') + '\\b', 'i').test(pathText);
        const it = item({ ideaCode: x.code, name: x.name, description: x.description || '', themeName: theme ? theme.name : '', personas: matchPersonas(ws, x.personas).ok, critical: crit }, { why: 'From your ideas backlog.' });
        it.refs = [x.code];
        if (!theme) it.flags.push(x.theme ? 'Theme hint "' + x.theme + '" is not an approved theme.' : 'No theme: it will be kept off the roadmap.');
        items.push(it);
      });
    }
    if (step === 'scores') {
      ws.rm.features.forEach((f) => {
        const idea = I.ideas.find((x) => norm(x.code) === norm(f.code)) || {};
        const data = { code: f.code, d: String(idea.d || f.d || ''), f: String(idea.f || f.f || ''), v: String(idea.v || f.v || ''), kano: idea.kano || f.kano || '', confidence: idea.confidence ?? f.confidence ?? '' };
        const it = item(data, { why: 'From your ideas backlog.' });
        it.refs = [f.code];
        if (!data.d || !data.f || !data.v) it.flags.push('Score missing in your inputs: fill it in or use AI.');
        items.push(it);
      });
    }
    if (step === 'placement') {
      RS.place(ws).forEach((p) => {
        const it = item(p, { why: p.reason, checked: true });
        if (p.from && p.from !== p.to) it.flags.push('Moves from ' + RS.BNAME[p.from] + ' to ' + RS.BNAME[p.to] + '.');
        items.push(it);
      });
    }
    if (step === 'additional') {
      I.risks.forEach((r) => items.push(item({ section: 'project', text: [r.item, r.detail].filter(Boolean).join(': ') + (r.owner ? ' (owner: ' + r.owner + ')' : ''), source: '', link: '' })));
      ws.rm.features.filter((f) => f.deps && ['now', 'next', 'later'].includes(f.bucket)).forEach((f) => items.push(item({ section: 'project', text: `${f.code} ${f.name} depends on ${f.deps}.`, source: 'Ideas backlog', link: '' })));
      I.platform.forEach((r) => items.push(item({ section: 'platform', text: [r.item, r.detail].filter(Boolean).join(': '), source: r.source || '', link: '' })));
      I.drivers.forEach((r) => items.push(item({ section: 'external', text: r.driver + (r.effect ? ' — ' + r.effect : ''), date: r.date || '', source: r.source || '', link: r.link || '' })));
      I.financial.forEach((r) => items.push(item({ section: 'financial', text: r.item + (r.value ? ': ' + r.value : ''), source: r.source || '', link: r.link || '' })));
    }
    if (step === 'disclaimer') {
      const c = I.context;
      const extra = String(c.disclaimerNotes || '').trim();
      items.push(item({ text: `This roadmap states our strategic intent as of ${c.asOf || RS.today()}. It will change as we learn from customers, stakeholders, regulation and technical work. Timeframes are directional, not commitments.${extra ? ' ' + extra : ''}` }, { why: 'Standard wording plus your disclaimer notes.' }));
    }
    if (step === 'review') {
      RS.checks(ws).forEach((c) => items.push(item({ severity: c.sev === 'critical' ? 'high' : c.sev === 'warn' ? 'medium' : 'low', area: c.area, issue: c.msg, suggestion: '' })));
    }
    return { items, gaps };
  }

  // ---------------------------------------------------------------- apply approved items
  function apply(step, ws, items, by) {
    const rm = ws.rm;
    const sel = items.filter((i) => i.checked);
    const stamp = { by: by || 'owner', at: new Date().toISOString() };
    const MAIN = { vision: 'vision', objectives: 'title', themes: 'name', additional: 'text', disclaimer: 'text' };
    if (MAIN[step] && sel.some((i) => !String(i.data[MAIN[step]] ?? '').trim())) throw new Error('A ticked item is empty. Fill it in or untick it, then approve.');
    if (step === 'vision') {
      const v = sel[0];
      if (!v) throw new Error('Tick one vision option to approve.');
      rm.vision = v.data.vision; rm.visionWhy = v.data.why || '';
    }
    if (step === 'objectives') {
      rm.objectives = sel.map((i, k) => {
        const old = rm.objectives.find((o) => norm(o.code) === norm(i.data.code));
        return Object.assign({ id: old ? old.id : RS.uid('o') }, i.data, { code: i.data.code || 'O' + (k + 1), refs: i.refs, aiDraft: i.source === 'ai' });
      });
      rm.themes.forEach((t) => { t.objectiveIds = (t.objectiveIds || []).filter((id) => rm.objectives.some((o) => o.id === id)); });
    }
    if (step === 'themes') {
      rm.themes = sel.map((i) => {
        const old = rm.themes.find((t) => norm(t.name) === norm(i.data.name));
        const objIds = (i.data.objectiveCodes || []).map((c) => (rm.objectives.find((o) => norm(o.code) === norm(c)) || {}).id).filter(Boolean);
        return { id: old ? old.id : RS.uid('t'), name: i.data.name, outcome: i.data.outcome, objectiveIds: objIds, personas: i.data.personas || [], evidenceIds: i.data.evidenceIds || [], refs: i.refs, aiDraft: i.source === 'ai' };
      });
      rm.features.forEach((f) => { if (f.themeId && !rm.themes.some((t) => t.id === f.themeId)) f.themeId = ''; });
    }
    if (step === 'features') {
      rm.features = sel.map((i) => {
        const idea = ws.inputs.ideas.find((x) => norm(x.code) === norm(i.data.ideaCode)) || {};
        const old = rm.features.find((f) => norm(f.code) === norm(i.data.ideaCode));
        const theme = rm.themes.find((t) => norm(t.name) === norm(i.data.themeName));
        return {
          id: old ? old.id : RS.uid('f'), code: idea.code || i.data.ideaCode, name: i.data.name || idea.name, description: i.data.description || idea.description || '',
          themeId: theme ? theme.id : '', personas: (i.data.personas && i.data.personas.length) ? i.data.personas : (theme && theme.personas ? theme.personas.slice() : []), critical: !!i.data.critical,
          effort: idea.effort ?? '', deps: idea.deps || '', confidence: old && old.confidence !== undefined && old.confidence !== '' ? old.confidence : idea.confidence ?? '',
          d: old && old.d ? old.d : idea.d || '', f: old && old.f ? old.f : idea.f || '', v: old && old.v ? old.v : idea.v || '', kano: old && old.kano ? old.kano : idea.kano || '',
          stage: idea.stage || 'Discovery', mandate: !!idea.mandate, infra: !!idea.infra, inBuild: !!idea.inBuild, notBefore: idea.notBefore || '',
          source: idea.source || '', requestedBy: idea.requestedBy || '', bucket: old ? old.bucket : '', themeOnly: old ? old.themeOnly : false, why: old ? old.why : '', owner: old ? old.owner : '',
          refs: i.refs, aiDraft: i.source === 'ai',
        };
      });
    }
    if (step === 'scores') {
      sel.forEach((i) => { const f = rm.features.find((x) => norm(x.code) === norm(i.data.code)); if (f) Object.assign(f, { d: i.data.d, f: i.data.f, v: i.data.v, kano: i.data.kano, confidence: i.data.confidence }); });
    }
    if (step === 'placement') {
      sel.forEach((i) => {
        const f = rm.features.find((x) => x.id === i.data.id);
        if (!f) return;
        if (ws.meta.baselineVersion && f.bucket && f.bucket !== i.data.to) ws.changelog.unshift({ at: stamp.at, by: stamp.by, category: 'Re-placement', what: `${f.code} ${f.name}: ${RS.BNAME[f.bucket]} → ${RS.BNAME[i.data.to]}`, why: i.data.reason, lever: '', communicated: '' });
        f.bucket = i.data.to; f.themeOnly = !!i.data.themeOnly; f.why = i.data.reason; f.override = false;
      });
    }
    if (step === 'additional') {
      const A = { project: [], platform: [], external: [], financial: [] };
      sel.forEach((i) => A[i.data.section] && A[i.data.section].push({ id: RS.uid('a'), text: i.data.text, date: i.data.date || '', source: i.data.source || '', link: i.data.link || '', refs: i.refs }));
      rm.additional = A;
    }
    if (step === 'disclaimer') {
      if (!sel[0]) throw new Error('Tick the disclaimer to approve it.');
      rm.disclaimer = sel[0].data.text;
    }
    if (step === 'review') rm.review = { at: stamp.at, by: stamp.by, issues: sel.map((i) => Object.assign({}, i.data, { refs: i.refs })) };
    if (step === 'extract') {
      let n = 0;
      sel.forEach((i) => {
        const row = Object.assign({}, i.data.row, { _id: RS.uid('r') });
        if (i.data.cat === 'ideas' && !row.code) row.code = 'I' + String(ws.inputs.ideas.length + 1).padStart(2, '0');
        ws.inputs[i.data.cat].push(row); n++;
      });
      RS.normalize(ws);
      return n;
    }
    ws.steps[step] = { status: 'approved', at: stamp.at, by: stamp.by, n: sel.length };
    ws.aiLog.unshift({ at: stamp.at, by: stamp.by, step, approved: sel.length, rejected: items.length - sel.length });
    if (ws.aiLog.length > 200) ws.aiLog.length = 200;
    return sel.length;
  }


  // ---------------------------------------------------------------- audience views
  // What each audience may see. The browser uses it to draw the roadmap; the server uses it to
  // strip what a viewer link or a viewer's AI assistant must not receive.
  const AUD = {
    full: { codes: 1, conf: 1, periods: 1, effort: 1, deps: 1, stage: 1, personas: 1, project: 1, platform: 1, external: 1, financial: 1, out: 1, b: 1 },
    exec: { codes: 0, conf: 1, periods: 1, effort: 0, deps: 0, stage: 1, personas: 1, project: 0, platform: 0, external: 1, financial: 1, out: 0, b: 1 },
    eng: { codes: 1, conf: 1, periods: 1, effort: 1, deps: 1, stage: 1, personas: 1, project: 1, platform: 1, external: 0, financial: 0, out: 1, b: 1 },
    gtm: { codes: 0, conf: 1, periods: 1, effort: 0, deps: 0, stage: 1, personas: 1, project: 0, platform: 0, external: 1, financial: 0, out: 0, b: 1 },
    ext: { codes: 0, conf: 0, periods: 0, effort: 0, deps: 0, stage: 1, personas: 0, project: 0, platform: 0, external: 0, financial: 0, out: 0, b: 0, onlyShipped: 1 },
  };

  // A copy of the workspace that holds only what the given audience may see.
  function audienceView(ws, aud) {
    const A = AUD[aud] || AUD.exec;
    const c = ws.inputs.context || {};
    const ctx = { company: c.company || '', product: c.product || '', team: c.team || '', owner: c.owner || '', horizon: c.horizon || '', asOf: c.asOf || '', lifecycle: c.lifecycle || '' };
    if (A.periods) Object.assign(ctx, { nowPeriod: c.nowPeriod || '', nextPeriod: c.nextPeriod || '', laterPeriod: c.laterPeriod || '' });
    if (A.conf) Object.assign(ctx, { nowConf: c.nowConf ?? '', nextConf: c.nextConf ?? '', laterConf: c.laterConf ?? '' });
    if (A.effort) Object.assign(ctx, { nowCapacity: c.nowCapacity ?? '', nextCapacity: c.nextCapacity ?? '', capacityUnit: c.capacityUnit || '' });
    const rm = ws.rm || {};
    let feats = (rm.features || []).filter((f) => ['now', 'next', 'later'].includes(f.bucket) || (A.out && f.bucket === 'out'));
    if (A.onlyShipped) feats = feats.filter((f) => ['Beta', 'Live'].includes(f.stage) && !f.themeOnly);
    const features = feats.map((f) => {
      const o = { id: f.id, code: f.code, name: f.name, description: f.description || '', themeId: f.themeId || '', bucket: f.bucket, themeOnly: !!f.themeOnly, stage: f.stage || '' };
      if (A.conf) o.confidence = f.confidence ?? '';
      if (A.personas) o.personas = f.personas || [];
      if (A.effort) o.effort = f.effort ?? '';
      if (A.deps) o.deps = f.deps || '';
      if (A.codes) Object.assign(o, { d: f.d || '', f: f.f || '', v: f.v || '', kano: f.kano || '', mandate: !!f.mandate, infra: !!f.infra, inBuild: !!f.inBuild, critical: !!f.critical });
      if (!A.onlyShipped) o.why = f.why || '';
      return o;
    });
    const usedThemes = new Set(features.map((f) => f.themeId));
    const themes = (rm.themes || []).filter((t) => !A.onlyShipped || usedThemes.has(t.id)).map((t) => ({ id: t.id, name: t.name, outcome: t.outcome || '', objectiveIds: A.onlyShipped ? [] : t.objectiveIds || [], personas: A.personas ? t.personas || [] : [] }));
    const A2 = rm.additional || {};
    const additional = { project: A.project ? A2.project || [] : [], platform: A.platform ? A2.platform || [] : [], external: A.external ? A2.external || [] : [], financial: A.financial ? A2.financial || [] : [] };
    const objectives = A.onlyShipped ? [] : (rm.objectives || []).map((o) => ({ id: o.id, code: o.code, title: o.title, metric: o.metric || '', baseline: o.baseline || '', target: o.target || '', due: o.due || '' }));
    const personas = A.personas ? (ws.inputs.personas || []).filter((p) => p.name).map((p) => ({ name: p.name, kind: p.kind || '', profile: p.profile || '' })) : [];
    return {
      id: ws.id, schema: ws.schema, meta: { title: (ws.meta || {}).title || '', status: (ws.meta || {}).status || 'draft', baselineVersion: (ws.meta || {}).baselineVersion || null },
      viewerAudience: aud,
      inputs: { context: ctx, personas },
      rm: { vision: rm.vision || '', objectives, themes, features, additional, disclaimer: rm.disclaimer || '' },
    };
  }

  // ---------------------------------------------------------------- comments and suggestions
  // Fields a team member may propose a change to, per kind of roadmap item.
  const FIELDS = {
    feature: [['bucket', 'Timeframe'], ['name', 'Name'], ['description', 'Description'], ['themeId', 'Theme'], ['stage', 'Stage'], ['confidence', 'Confidence %'], ['personas', 'Target customers']],
    theme: [['name', 'Theme name'], ['outcome', 'Outcome']],
    objective: [['title', 'Objective'], ['metric', 'Metric'], ['baseline', 'Baseline'], ['target', 'Target']],
    vision: [['vision', 'Vision']],
    disclaimer: [['disclaimer', 'Disclaimer']],
  };

  function currentValue(ws, type, id, field) {
    const rm = ws.rm;
    if (type === 'vision') return rm.vision || '';
    if (type === 'disclaimer') return rm.disclaimer || '';
    const list = { feature: rm.features, theme: rm.themes, objective: rm.objectives }[type];
    const o = list && list.find((x) => x.id === id);
    if (!o) return '';
    if (field === 'bucket') return RS.BNAME[o.bucket] || '';
    if (field === 'themeId') return (rm.themes.find((t) => t.id === o.themeId) || {}).name || '';
    if (field === 'personas') return (o.personas || []).join(', ');
    return o[field] ?? '';
  }

  // Find a roadmap item from what a person (or an AI assistant) calls it:
  // a feature or objective code, a theme name, or the words vision, disclaimer, roadmap.
  function resolveTarget(ws, type, ref) {
    const rm = ws.rm, r = norm(ref);
    if (type === 'roadmap') return { type: 'roadmap', id: 'roadmap', label: 'Whole roadmap' };
    if (type === 'vision') return { type: 'vision', id: 'vision', label: 'Vision' };
    if (type === 'disclaimer') return { type: 'disclaimer', id: 'disclaimer', label: 'Disclaimer' };
    if (type === 'feature') { const f = rm.features.find((x) => x.id === ref || norm(x.code) === r) || rm.features.find((x) => norm(x.name) === r); return f ? { type, id: f.id, label: f.code + ' ' + f.name } : null; }
    if (type === 'objective') { const o = rm.objectives.find((x) => x.id === ref || norm(x.code) === r) || rm.objectives.find((x) => norm(x.title) === r); return o ? { type, id: o.id, label: o.code + ' ' + o.title } : null; }
    if (type === 'theme') { const t = rm.themes.find((x) => x.id === ref || norm(x.name) === r); return t ? { type, id: t.id, label: t.name } : null; }
    return null;
  }

  // Apply an accepted suggestion to the roadmap. Throws if it cannot be applied.
  function applySuggestion(ws, s, by) {
    const rm = ws.rm, t = s.target || {};
    const v = String(s.proposed || '').trim();
    if (t.type === 'vision') { rm.vision = v; return true; }
    if (t.type === 'disclaimer') { rm.disclaimer = v; return true; }
    const list = { feature: rm.features, theme: rm.themes, objective: rm.objectives }[t.type];
    const o = list && list.find((x) => x.id === t.id);
    if (!o) throw new Error('The item this suggestion refers to no longer exists.');
    if (s.field === 'bucket') {
      const k = { now: 'now', next: 'next', later: 'later', 'not on roadmap': 'out', out: 'out' }[norm(v)];
      if (!k) throw new Error('The proposed timeframe must be Now, Next, Later or Not on roadmap. Edit the feature yourself instead.');
      if (ws.meta.baselineVersion && o.bucket !== k) ws.changelog.unshift({ at: new Date().toISOString(), by: by || 'Owner', category: 'Suggestion accepted', what: `${o.code} ${o.name}: ${RS.BNAME[o.bucket] || 'Not placed'} → ${RS.BNAME[k]}`, why: s.reason + ' (suggested by ' + s.author + ')', lever: '', communicated: 'Accepted in the studio; visible to the team' });
      o.bucket = k; o.override = true; o.why = s.reason + ' (suggested by ' + s.author + ')';
      return true;
    }
    if (s.field === 'themeId') { const th = rm.themes.find((x) => norm(x.name) === norm(v)); if (!th) throw new Error('No theme called "' + v + '". Edit the feature yourself instead.'); o.themeId = th.id; return true; }
    if (s.field === 'personas') { o.personas = v.split(/[,;]+/).map((x) => x.trim()).filter(Boolean); return true; }
    if (s.field === 'confidence') { const n = num(v); if (n === null) throw new Error('Confidence must be a number.'); o.confidence = n; return true; }
    if (s.field === 'stage' && !RS.OPT.stage.includes(v)) throw new Error('Stage must be one of: ' + RS.OPT.stage.filter(Boolean).join(', ') + '.');
    o[s.field] = v;
    return true;
  }

  // Steps an AI assistant may draft for the owner to approve (placement is done by the rules).
  const DRAFT_STEPS = ['vision', 'objectives', 'themes', 'features', 'scores', 'additional', 'disclaimer', 'review', 'placementReview', 'extract'];

  Object.assign(RS, { AUD, audienceView, FIELDS, currentValue, resolveTarget, applySuggestion, DRAFT_STEPS, parseJSON, inputsJSON, docsText, approvedJSON, SYSTEM, PROMPTS, corpus, numbersGrounded, knownRefs, cleanRefs, matchPersonas, toItems, draftRules: draft, applyProposal: apply });
})();
