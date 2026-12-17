/* IIM Kozhikode Roadmap Studio - fixed rules: feature gate, placement, quality checks (no AI) */
(function () {
  const RS = (globalThis.RS = globalThis.RS || {});
  const { num, norm } = RS;

  const score = (f) => { const d = num(f.d), ff = num(f.f), v = num(f.v); return d && ff && v ? d + ff + v : null; };
  const kanoRank = (k) => ({ Basic: 0, Performance: 1, Excitement: 2 }[k] ?? 1);
  const BNAME = { now: 'Now', next: 'Next', later: 'Later', out: 'Not on roadmap' };

  function gate(f) {
    const conf = num(f.confidence);
    if (conf !== null && conf >= 60) return { pass: true, why: `confidence ${conf}% ≥ 60%` };
    if (f.inBuild) return { pass: true, why: 'already in build' };
    if (f.infra) return { pass: true, why: 'validated infrastructure need' };
    if (f.mandate) return { pass: true, why: 'stakeholder or regulatory mandate' };
    return { pass: false, why: `confidence ${conf === null ? 'not set' : conf + '%'} < 60%, not in build, not infrastructure, no mandate` };
  }

  function caps(ws) {
    const c = ws.inputs.context;
    return { now: num(c.nowCapacity), next: num(c.nextCapacity), unit: c.capacityUnit || 'units' };
  }

  // Suggest a bucket for every feature. Returns [{id, code, from, to, themeOnly, reason}]
  function place(ws) {
    const F = ws.rm.features;
    const cap = caps(ws);
    const res = {};
    const used = { now: 0, next: 0 };
    const cands = [];
    for (const f of F) {
      const s = score(f);
      if (!f.themeId) { res[f.id] = { to: 'out', themeOnly: false, reason: 'Serves no theme, so it links to no objective or persona. Keep it off the roadmap (log the decision).' }; continue; }
      const g = gate(f);
      if (!g.pass) { res[f.id] = { to: 'later', themeOnly: true, reason: `Fails the feature gate (${g.why}). Stays at theme level until a test raises confidence.` }; continue; }
      cands.push({ f, s: s ?? 0, tier: f.mandate && !['Next', 'Later'].includes(f.notBefore) ? 1 : f.infra ? 2 : f.inBuild ? 3 : 4, g });
    }
    cands.sort((a, b) => a.tier - b.tier || b.s - a.s || kanoRank(a.f.kano) - kanoRank(b.f.kano) || (b.f.critical ? 1 : 0) - (a.f.critical ? 1 : 0) || (num(b.f.confidence) || 0) - (num(a.f.confidence) || 0));
    const fits = (b, e) => cap[b] === null || used[b] + e <= cap[b];
    const rest = [];
    for (const c of cands) {
      const e = num(c.f.effort) || 0;
      const nb = c.f.notBefore;
      const eligibleNow = nb !== 'Next' && nb !== 'Later' && (c.tier < 4 || c.s >= 7);
      if (eligibleNow && fits('now', e)) {
        used.now += e;
        const why = c.tier === 1 ? 'mandate' : c.tier === 2 ? 'infrastructure that other work needs' : c.tier === 3 ? 'already in build: finish work in flight' : c.s === 9 ? 'DFV score 9' : `DFV score ${c.s}, fits Now capacity`;
        res[c.f.id] = { to: 'now', themeOnly: false, reason: `Now: ${why} (${used.now}${cap.now !== null ? ' of ' + cap.now : ''} ${cap.unit} used).` };
      } else rest.push(c);
    }
    for (const c of rest) {
      const e = num(c.f.effort) || 0;
      const nb = c.f.notBefore;
      if (nb !== 'Later' && (c.tier < 4 || c.s >= 5) && fits('next', e)) {
        used.next += e;
        let why = nb === 'Next' ? 'cannot start before Next' : c.tier < 4 ? (c.tier === 1 ? 'mandate' : c.tier === 2 ? 'infrastructure' : 'in build') + ', no room in Now' : c.s >= 7 ? `DFV score ${c.s}, no room in Now` : `DFV score ${c.s}`;
        res[c.f.id] = { to: 'next', themeOnly: false, reason: `Next: ${why} (${used.next}${cap.next !== null ? ' of ' + cap.next : ''} ${cap.unit} used).` };
      } else {
        const why = nb === 'Later' ? 'cannot start before Later' : c.s < 5 ? `DFV score ${c.s} is below 5` : 'no room in Next';
        res[c.f.id] = { to: 'later', themeOnly: false, reason: `Later: ${why}.` };
      }
    }
    // dependencies must not come after the feature that needs them
    const order = { now: 0, next: 1, later: 2, out: 3 };
    const byCode = {};
    F.forEach((f) => { byCode[norm(f.code)] = f; });
    for (let pass = 0; pass < 10; pass++) {
      let changed = false;
      for (const f of F) {
        const r = res[f.id];
        if (!r || r.to === 'out') continue;
        for (const dc of String(f.deps || '').split(/[,;\s]+/).filter(Boolean)) {
          const d = byCode[norm(dc)];
          if (!d || !res[d.id]) continue;
          const rd = res[d.id];
          if (order[rd.to] > order[r.to]) {
            if (rd.to !== 'out' && !rd.themeOnly && gate(d).pass) {
              res[d.id] = { to: r.to, themeOnly: false, reason: `${BNAME[r.to]}: pulled forward because ${f.code} depends on it (check capacity).` };
            } else {
              res[f.id] = { to: rd.to, themeOnly: rd.themeOnly, reason: `${BNAME[rd.to]}: moved back because it depends on ${d.code}, which is in ${BNAME[rd.to]}.` };
            }
            changed = true;
          }
        }
      }
      if (!changed) break;
    }
    return F.map((f) => ({ id: f.id, code: f.code, name: f.name, from: f.bucket || '', to: res[f.id] ? res[f.id].to : f.bucket, themeOnly: res[f.id] ? res[f.id].themeOnly : !!f.themeOnly, reason: res[f.id] ? res[f.id].reason : '' }));
  }

  function load(ws) {
    const out = { now: 0, next: 0, later: 0 };
    ws.rm.features.forEach((f) => { if (out[f.bucket] !== undefined && !f.themeOnly) out[f.bucket] += num(f.effort) || 0; });
    return out;
  }

  // Quality checks. Each: {sev: 'critical'|'warn'|'note', area, msg}
  function checks(ws) {
    const rm = ws.rm, I = ws.inputs, out = [];
    const add = (sev, area, msg) => out.push({ sev, area, msg });
    const onMap = rm.features.filter((f) => ['now', 'next', 'later'].includes(f.bucket));
    if (!String(rm.vision || '').trim()) add('critical', 'Vision', 'There is no product vision yet.');
    if (!rm.objectives.length) add('critical', 'Objectives', 'There are no objectives yet.');
    rm.objectives.forEach((o) => { if (!String(o.metric || '').trim() || !String(o.baseline || '').trim() || !String(o.target || '').trim()) add('warn', 'Objectives', `${o.code || o.title}: needs a metric, a baseline and a target.`); });
    if (!rm.themes.length) add('critical', 'Themes', 'There are no themes yet.');
    rm.themes.forEach((t) => {
      if (!(t.objectiveIds || []).length) add('warn', 'Themes', `"${t.name}" is not linked to any objective.`);
      if (!(t.personas || []).length) add('warn', 'Themes', `"${t.name}" names no persona.`);
      if (!(t.evidenceIds || []).length) add('note', 'Themes', `"${t.name}" cites no evidence.`);
      if (!rm.features.some((f) => f.themeId === t.id && ['now', 'next', 'later'].includes(f.bucket))) add('note', 'Themes', `"${t.name}" has no feature on the roadmap yet (fine for a theme-level item).`);
    });
    rm.objectives.forEach((o) => { if (!rm.themes.some((t) => (t.objectiveIds || []).includes(o.id))) add('warn', 'Objectives', `${o.code || o.title}: no theme moves this objective.`); });
    onMap.forEach((f) => {
      if (!f.themeId) add('warn', 'Features', `${f.code} is on the roadmap but serves no theme.`);
      if (!(f.personas || []).length) add('warn', 'Features', `${f.code} names no target customer.`);
      const g = gate(f);
      if (!g.pass && !f.themeOnly && f.bucket !== 'later') add('critical', 'Feature gate', `${f.code} is in ${BNAME[f.bucket]} but fails the gate (${g.why}).`);
      if (f.bucket === 'now' && f.stage === 'Discovery') add('warn', 'Stage', `${f.code} is in Now but still in Discovery.`);
      const s = score(f);
      if (s !== null && !f.override) {
        const okNow = s >= 7 || f.mandate || f.infra;
        if (f.bucket === 'now' && !okNow) add('warn', 'Scoring', `${f.code} scores ${s} but is in Now. Record the reason (mandate, dependency or judgment).`);
        if (f.bucket === 'later' && s === 9 && !f.themeOnly) add('note', 'Scoring', `${f.code} scores 9 but sits in Later.`);
      }
    });
    const cap = caps(ws), ld = load(ws);
    ['now', 'next'].forEach((b) => { if (cap[b] !== null && ld[b] > cap[b]) add('critical', 'Capacity', `${BNAME[b]} needs ${ld[b]} ${cap.unit} but capacity is ${cap[b]}.`); else if (cap[b] !== null && ld[b] === cap[b]) add('note', 'Capacity', `${BNAME[b]} is planned at exactly 100% of capacity: no room for surprises.`); });
    ['now', 'next', 'later'].forEach((b) => {
      const ex = onMap.filter((f) => f.bucket === b && f.kano === 'Excitement' && !f.themeOnly);
      if (ex.length > 1) add('warn', 'Kano', `${ex.length} excitement features in ${BNAME[b]} (${ex.map((f) => f.code).join(', ')}). Guideline: at most one per quarter.`);
    });
    const order = { now: 0, next: 1, later: 2 };
    const byCode = {}; rm.features.forEach((f) => { byCode[norm(f.code)] = f; });
    onMap.forEach((f) => String(f.deps || '').split(/[,;\s]+/).filter(Boolean).forEach((dc) => {
      const d = byCode[norm(dc)];
      if (d && order[d.bucket] !== undefined && order[d.bucket] > order[f.bucket]) add('critical', 'Dependencies', `${f.code} (${BNAME[f.bucket]}) depends on ${d.code}, which is later (${BNAME[d.bucket]}).`);
    }));
    I.personas.forEach((p) => { if (p.name && !onMap.some((f) => (f.personas || []).some((x) => norm(x) === norm(p.name)))) add('note', 'Customers', `No roadmap feature serves the persona "${p.name}".`); });
    const aha = I.journey.find((j) => j.aha);
    if (I.journey.length && !aha) add('note', 'Journey', 'The journey map has no aha moment marked.');
    if (!String(rm.disclaimer || '').trim()) add('warn', 'Disclaimer', 'There is no disclaimer yet.');
    const A = rm.additional;
    if (!A.external.length) add('note', 'Additional information', 'No external drivers listed.');
    if (!A.financial.length) add('note', 'Additional information', 'No financial context listed (executives will ask).');
    if (I.stakeholders.length && !I.stakeholders.some((s) => s.email)) add('note', 'Sharing', 'No stakeholder has an email address, so the share email cannot be pre-filled.');
    return out;
  }

  Object.assign(RS, { score, gate, place, load, checks, caps, BNAME });
})();
