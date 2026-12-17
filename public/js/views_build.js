/* IIM Kozhikode Roadmap Studio - Build with AI (suggest → edit → approve) */
(function () {
  const RS = (globalThis.RS = globalThis.RS || {});
  const { esc, $, $$, toast, modal } = RS;

  const LISTF = ['objectiveCodes', 'personas', 'evidenceIds'];
  // Steps where you can write your own items next to the AI or rule suggestions
  const ADDABLE = { vision: 'Write my own vision', objectives: 'Add an objective', themes: 'Add a theme', additional: 'Add an item', disclaimer: 'Write my own disclaimer' };
  function blank(step, p) {
    const n = p.items.length;
    const d = {
      vision: { vision: '', why: '' },
      objectives: { code: 'O' + (n + 1), title: '', metric: '', baseline: '', target: '', due: '', goalCode: '' },
      themes: { name: '', outcome: '', objectiveCodes: [], personas: [], evidenceIds: [] },
      additional: { section: 'project', text: '', date: '', source: '', link: '' },
      disclaimer: { text: '' },
    }[step];
    return { id: RS.uid('p'), data: d, refs: [], flags: [], checked: true, why: 'Written by you.', source: 'manual' };
  }
  const sevBadge = (s) => `<span class="badge ${s === 'high' ? 'red' : s === 'medium' ? 'amber' : 'grey'}">${esc(s)}</span>`;

  function inp(pkey, it, f, val, opts) {
    opts = opts || {};
    const a = `data-pkey="${esc(pkey)}" data-iid="${it.id}" data-f="${f}"`;
    const v = Array.isArray(val) ? val.join(', ') : val ?? '';
    if (opts.sel) return `<select ${a}>${opts.sel.map((o) => `<option value="${esc(o[0])}" ${String(v) === String(o[0]) ? 'selected' : ''}>${esc(o[1])}</option>`).join('')}</select>`;
    if (opts.long) return `<textarea ${a} rows="${opts.rows || 2}">${esc(v)}</textarea>`;
    if (opts.cb) return `<input type="checkbox" ${a} ${val ? 'checked' : ''}>`;
    return `<input ${a} ${opts.num ? 'type="number"' : ''} value="${esc(v)}" ${opts.ro ? 'disabled' : ''}>`;
  }
  const L = (label, html, span) => `<label class="f" style="${span ? 'grid-column:1/-1' : ''}"><span>${esc(label)}</span>${html}</label>`;

  function itemBody(step, pkey, it, ws) {
    const d = it.data;
    if (step === 'vision') return L('Vision option', inp(pkey, it, 'vision', d.vision, { long: true, rows: 2 }), 1) + (d.why ? `<div class="why">${esc(d.why)}</div>` : '');
    if (step === 'objectives') return `<div class="grid3">${L('Code', inp(pkey, it, 'code', d.code))}${L('Objective', inp(pkey, it, 'title', d.title))}${L('Metric', inp(pkey, it, 'metric', d.metric))}${L('Baseline', inp(pkey, it, 'baseline', d.baseline))}${L('Target', inp(pkey, it, 'target', d.target))}${L('Due', inp(pkey, it, 'due', d.due))}</div>`;
    if (step === 'themes') return `<div class="grid2">${L('Theme name', inp(pkey, it, 'name', d.name))}${L('Objectives (codes)', inp(pkey, it, 'objectiveCodes', d.objectiveCodes))}${L('Outcome customers will notice', inp(pkey, it, 'outcome', d.outcome, { long: true }), 1)}${L('Personas', inp(pkey, it, 'personas', d.personas))}${L('Evidence ids', inp(pkey, it, 'evidenceIds', d.evidenceIds))}</div>`;
    if (step === 'features') {
      const themes = [['', '— no theme (keep off the roadmap) —'], ...ws.rm.themes.map((t) => [t.name, t.name])];
      return `<div class="grid2">${L('Idea', `<input value="${esc(d.ideaCode)}" disabled>`)}${L('Name', inp(pkey, it, 'name', d.name))}${L('What the customer gets', inp(pkey, it, 'description', d.description, { long: true }), 1)}${L('Theme', inp(pkey, it, 'themeName', d.themeName, { sel: themes }))}${L('Personas (blank = the theme\'s personas)', inp(pkey, it, 'personas', d.personas))}${L('On the critical path to the aha moment', inp(pkey, it, 'critical', d.critical, { cb: 1 }))}</div>`;
    }
    if (step === 'scores') {
      const f = ws.rm.features.find((x) => x.code === d.code) || {};
      const s3 = [['', '–'], ['1', '1'], ['2', '2'], ['3', '3']];
      const tot = (Number(d.d) || 0) + (Number(d.f) || 0) + (Number(d.v) || 0);
      return `<div class="row" style="align-items:flex-end"><div style="min-width:230px"><b>${esc(d.code)}</b> ${esc(f.name || '')}<div class="small muted">Total ${tot || '–'} / 9 · stage ${esc(f.stage || '–')} · effort ${esc(f.effort ?? '–')}</div></div>
        <div style="width:70px">${L('D', inp(pkey, it, 'd', d.d, { sel: s3 }))}</div><div style="width:70px">${L('F', inp(pkey, it, 'f', d.f, { sel: s3 }))}</div><div style="width:70px">${L('V', inp(pkey, it, 'v', d.v, { sel: s3 }))}</div>
        <div style="width:150px">${L('Kano', inp(pkey, it, 'kano', d.kano, { sel: RS.OPT.kano.map((k) => [k, k || '–']) }))}</div><div style="width:110px">${L('Confidence %', inp(pkey, it, 'confidence', d.confidence, { num: 1 }))}</div></div>`;
    }
    if (step === 'placement') {
      const b = [['now', 'Now'], ['next', 'Next'], ['later', 'Later'], ['out', 'Not on roadmap']];
      return `<div class="row" style="align-items:flex-end"><div style="min-width:260px"><b>${esc(d.code)}</b> ${esc(d.name)}<div class="small muted">Now in: ${esc(RS.BNAME[d.from] || 'not placed')}</div></div>
        <div style="width:170px">${L('Place in', inp(pkey, it, 'to', d.to, { sel: b }))}</div><div>${L('Theme level only', inp(pkey, it, 'themeOnly', d.themeOnly, { cb: 1 }))}</div></div>${L('Reason', inp(pkey, it, 'reason', d.reason, { long: true, rows: 2 }), 1)}`;
    }
    if (step === 'additional') {
      const secs = [['project', 'Project'], ['platform', 'Platform'], ['external', 'External driver'], ['financial', 'Financial']];
      return `<div class="grid2">${L('Section', inp(pkey, it, 'section', d.section, { sel: secs }))}${L('Date', inp(pkey, it, 'date', d.date))}${L('Text', inp(pkey, it, 'text', d.text, { long: true }), 1)}${L('Source', inp(pkey, it, 'source', d.source))}${L('Link', inp(pkey, it, 'link', d.link))}</div>`;
    }
    if (step === 'disclaimer') return L('Disclaimer', inp(pkey, it, 'text', d.text, { long: true, rows: 3 }), 1);
    if (step === 'review' || step === 'placementReview') return `<div>${sevBadge(d.severity)} <b>${esc(d.area)}</b></div><div style="margin:4px 0">${esc(d.issue)}</div>${d.suggestion ? `<div class="small"><b>Suggestion:</b> ${esc(d.suggestion)}</div>` : ''}`;
    if (step === 'extract') {
      const r = d.row;
      const main = r.summary !== undefined ? 'summary' : r.name !== undefined ? 'name' : r.goal !== undefined ? 'goal' : r.driver !== undefined ? 'driver' : Object.keys(r)[0];
      const cat = RS.CATS.find((c) => c.key === d.cat);
      const extra = Object.entries(r).filter(([k, v]) => k !== main && v !== '' && v !== undefined).map(([k, v]) => `${esc(k)}: ${esc(v)}`).join(' · ');
      return `<div class="small"><span class="badge">${esc(cat ? cat.label : d.cat)}</span></div>${L('', `<textarea data-pkey="${esc(pkey)}" data-iid="${it.id}" data-f="row.${main}" rows="2">${esc(r[main] || '')}</textarea>`, 1)}${extra ? `<div class="small muted">${extra}</div>` : ''}${d.quote ? `<div class="why">“${esc(d.quote)}”</div>` : ''}`;
    }
    return '';
  }

  RS.proposalHtml = function (step, prop, pkey) {
    const ws = RS.cur.ws;
    const ro = RS.cur.role !== 'owner';
    const n = prop.items.length, k = prop.items.filter((i) => i.checked).length;
    const info = step === 'review' || step === 'placementReview';
    return `<div class="card flat" style="background:#fbfcfe">
      <div class="row between"><div><span class="src" style="color:${prop.source === 'rules' ? 'var(--teal)' : 'var(--orange)'}">${prop.source === 'ai' ? 'AI suggestion' : prop.source === 'mcp' ? 'Draft from ' + esc(prop.by || 'an') + '\'s AI assistant (MCP)' : 'Drafted from your inputs (no AI)'}</span>
        <span class="small muted"> · ${esc(RS.fmtTime(prop.at))}${prop.model && prop.source === 'ai' ? ' · ' + esc(prop.provider) + ' / ' + esc(prop.model) : ''} · ${n} item(s)</span></div>
        ${ro || info || step === 'vision' || step === 'disclaimer' ? '' : `<div class="row"><button class="btn ghost sm" data-act="pall" data-pkey="${esc(pkey)}">Tick all</button><button class="btn ghost sm" data-act="pnone" data-pkey="${esc(pkey)}">Untick all</button></div>`}</div>
      ${prop.gaps && prop.gaps.length ? `<div class="gaps"><b>What the inputs do not cover:</b><ul style="margin:4px 0 0;padding-left:18px">${prop.gaps.map((g) => `<li>${esc(g)}</li>`).join('')}</ul></div>` : ''}
      ${n ? '' : `<p class="muted">No suggestions yet.${ADDABLE[step] ? ' Add your own with the button below, add more inputs, or try again.' : ' Add more inputs or try again.'}</p>`}
      ${prop.items.map((it) => `<div class="prop ${it.checked ? '' : 'off'}">
        ${info ? '<span></span>' : `<input type="checkbox" class="ck" data-act="ptick" data-pkey="${esc(pkey)}" data-iid="${it.id}" ${it.checked ? 'checked' : ''} ${ro ? 'disabled' : ''} aria-label="Approve this item">`}
        <div>${itemBody(step, pkey, it, ws)}${it.why && step !== 'vision' ? `<div class="why">${esc(it.why)}</div>` : ''}${it.refs && it.refs.length ? `<div class="refs">Based on: ${it.refs.map((r) => `<code>${esc(r)}</code>`).join('')}</div>` : ''}</div>
        ${it.flags.length ? `<div class="flags">${it.flags.map((f) => `<div class="flag">⚠ ${esc(f)}</div>`).join('')}</div>` : ''}</div>`).join('')}
      ${ro || !ADDABLE[step] ? '' : `<div style="margin-top:8px"><button class="btn ghost sm" data-act="padd" data-pkey="${esc(pkey)}">+ ${ADDABLE[step]}</button></div>`}
      ${ro ? '' : `<div class="row end" style="margin-top:8px"><button class="btn ghost" data-act="pdiscard" data-pkey="${esc(pkey)}">Discard</button>
        ${info ? (step === 'review' ? `<button class="btn primary" data-act="papply" data-pkey="${esc(pkey)}">Keep as review notes</button>` : '') : `<button class="btn primary" data-act="papply" data-pkey="${esc(pkey)}">${step === 'extract' ? 'Add ticked items to inputs' : 'Approve ticked (' + k + ')'}</button>`}</div>`}
    </div>`;
  };

  RS.bindProposals = function (root) {
    const ws = () => RS.cur.ws;
    const find = (el) => { const p = ws().proposals[el.dataset.pkey]; return p ? { p, it: p.items.find((i) => i.id === el.dataset.iid) } : {}; };
    root.addEventListener('input', (e) => {
      const el = e.target;
      if (!el.dataset.pkey || !el.dataset.f) return;
      const { it } = find(el);
      if (!it) return;
      let v = el.type === 'checkbox' ? el.checked : el.value;
      const f = el.dataset.f;
      if (LISTF.includes(f)) v = String(v).split(/[,;]+/).map((s) => s.trim()).filter(Boolean);
      if (f.startsWith('row.')) it.data.row[f.slice(4)] = v; else it.data[f] = v;
      RS.saveQuiet();
    });
    root.addEventListener('change', (e) => { if (e.target.dataset.pkey && (e.target.tagName === 'SELECT' || e.target.type === 'checkbox') && e.target.dataset.f) e.target.dispatchEvent(new Event('input', { bubbles: true })); });
    root.addEventListener('click', async (e) => {
      const b = e.target.closest('[data-act]');
      if (!b || !b.dataset.pkey) return;
      const a = b.dataset.act, pkey = b.dataset.pkey, W = ws(), p = W.proposals[pkey];
      if (!p) return;
      const step = pkey.split(':')[0];
      if (a === 'ptick') {
        const it = p.items.find((i) => i.id === b.dataset.iid);
        if (step === 'vision' || step === 'disclaimer') p.items.forEach((i) => { i.checked = false; });
        it.checked = b.checked;
        RS.saveQuiet(); RS.render(); return;
      }
      if (a === 'padd') {
        if (step === 'vision' || step === 'disclaimer') p.items.forEach((i) => { i.checked = false; });
        p.items.push(blank(step, p));
        RS.saveQuiet(); RS.render();
        setTimeout(() => { const all = $$('.prop'); const last = all[all.length - 1]; if (last) { last.scrollIntoView({ block: 'center' }); const f = last.querySelector('input:not([type=checkbox]):not([disabled]),textarea'); if (f) f.focus(); } }, 30);
        return;
      }
      if (a === 'pall' || a === 'pnone') { p.items.forEach((i) => { i.checked = a === 'pall'; }); RS.saveQuiet(); RS.render(); return; }
      if (a === 'pdiscard') { delete W.proposals[pkey]; RS.save(); RS.render(); return; }
      if (a === 'papply') {
        const replaces = { objectives: W.rm.objectives.length, themes: W.rm.themes.length, features: W.rm.features.length, additional: Object.values(W.rm.additional).flat().length };
        if (replaces[step]) {
          const r = await modal('Replace the current ' + step + '?', `<p>Approving replaces the ${replaces[step]} ${step} already on the roadmap with the ${p.items.filter((i) => i.checked).length} ticked item(s). Edits you made to the old ones will be lost.</p>`, [{ label: 'Cancel', value: 'cancel' }, { label: 'Replace', kind: 'primary', value: 'ok' }]);
          if (r.value !== 'ok') return;
        }
        if (step === 'placement' && W.meta.baselineVersion) {
          const moves = p.items.filter((i) => i.checked && i.data.from && i.data.from !== i.data.to);
          if (moves.length) {
            const r = await modal('The roadmap is baselined', `<p>${moves.length} feature(s) will change timeframe. Each move is written to the change log with its reason. Remember to tell the affected stakeholders.</p>`, [{ label: 'Cancel', value: 'cancel' }, { label: 'Apply and log', kind: 'primary', value: 'ok' }]);
            if (r.value !== 'ok') return;
          }
        }
        try {
          const n = RS.applyProposal(step, W, p.items, RS.me());
          delete W.proposals[pkey];
          RS.save();
          toast(step === 'extract' ? n + ' item(s) added to your inputs' : 'Approved ' + n + ' item(s)', 'ok');
          RS.render();
        } catch (err) { toast(err.message, 'err'); }
      }
    });
  };

  // ------------------------------------------------------------------ drafts sent by AI assistants (MCP)
  const STEP_NAME = (k) => (k === 'extract' ? 'Extract inputs from a document' : k === 'placementReview' ? 'Review of the placement' : (RS.STEPS.find((s) => s.k === k) || {}).label || k);
  RS.draftsInboxHtml = function () {
    const c = RS.cur;
    if (!c || c.mode !== 'cloud' || c.role !== 'owner') return '';
    const list = (c.shared.drafts || []).filter((d) => d.status === 'new');
    if (!list.length) return '';
    return `<div class="card" style="border-color:var(--orange)"><h2>Drafts from AI assistants <span class="badge orange">${list.length}</span></h2>
      <p class="small muted">Sent over the MCP connector. A draft changes nothing until you load it into its step, edit it and approve it. The studio has already run its grounding checks: flagged items start unticked.</p>
      ${list.map((d) => `<div class="row between" style="border-top:1px solid #eef1f5;padding:8px 0"><span><b>${esc(STEP_NAME(d.step))}</b>${d.docRef ? ' · ' + esc(d.docRef) : ''} · from ${esc(d.by)}'s AI assistant · ${esc(RS.fmtTime(d.at))} · ${d.proposal.items.length} item(s)${d.proposal.items.some((i) => i.flags.length) ? ' · <span class="small" style="color:var(--orange)">' + d.proposal.items.filter((i) => i.flags.length).length + ' flagged</span>' : ''}</span>
        <span class="row"><button class="btn ghost sm" data-act="draftDismiss" data-did="${d.id}">Dismiss</button><button class="btn primary sm" data-act="draftLoad" data-did="${d.id}">Load into the step</button></span></div>`).join('')}</div>`;
  };
  RS.draftAction = async function (b) {
    const c = RS.cur, ws = c.ws;
    const d = (c.shared.drafts || []).find((x) => x.id === b.dataset.did);
    if (!d) return;
    if (b.dataset.act === 'draftDismiss') {
      await RS.cloud.draftDone(d.id, 'dismissed');
      c.shared.drafts = c.shared.drafts.filter((x) => x.id !== d.id);
      toast('Draft dismissed', 'ok'); return RS.render();
    }
    const pkey = d.step === 'extract' ? 'extract:' + d.docId : d.step;
    if (d.step === 'extract' && !ws.inputs.docs.some((x) => x.id === d.docId)) return toast('The document this draft was made from has been removed.', 'err');
    if (ws.proposals[pkey]) {
      const r = await modal('Replace the waiting suggestion?', `<p>This step already has a suggestion waiting for your approval. Loading the draft from ${esc(d.by)}'s AI assistant replaces it.</p>`, [{ label: 'Cancel', value: 'cancel' }, { label: 'Replace', kind: 'primary', value: 'ok' }]);
      if (r.value !== 'ok') return;
    }
    ws.proposals[pkey] = JSON.parse(JSON.stringify(d.proposal));
    RS.save('now');
    await RS.cloud.draftDone(d.id, 'loaded');
    c.shared.drafts = c.shared.drafts.filter((x) => x.id !== d.id);
    toast('Draft loaded. Edit, tick and approve it.', 'ok');
    RS.go(d.step === 'extract' ? 'inputs/docs' : 'build/' + (d.step === 'placementReview' ? 'placement' : d.step));
  };
  document.addEventListener('click', (e) => {
    const b = e.target.closest('[data-act="draftLoad"],[data-act="draftDismiss"]');
    if (b && RS.cur) { e.preventDefault(); RS.draftAction(b).catch((err) => toast(err.message, 'err')); }
  });

  // ------------------------------------------------------------------ build view
  function prereq(step, ws) {
    const I = ws.inputs, rm = ws.rm, c = RS.completeness(ws);
    const out = [];
    if (step === 'vision' && c.context.st !== 'done') out.push('Company and product context is incomplete.');
    if (step === 'objectives' && !I.goals.length) out.push('Add business goals in Inputs first.');
    if (step === 'themes') { if (!rm.objectives.length) out.push('Approve objectives first so themes can link to them.'); if (I.evidence.length < 5) out.push('Fewer than 5 evidence items: themes will be thin.'); }
    if (step === 'features') { if (!rm.themes.length) out.push('Approve themes first.'); if (!I.ideas.length) out.push('Add ideas to the backlog in Inputs first.'); }
    if (step === 'scores' && !rm.features.length) out.push('Approve features first.');
    if (step === 'placement') { if (!rm.features.length) out.push('Approve features first.'); if (RS.num(I.context.nowCapacity) === null) out.push('Set Now capacity in Company and product context (otherwise capacity is ignored).'); if (rm.features.some((f) => !RS.score(f))) out.push('Some features have no D/F/V scores yet.'); }
    if (step === 'review' && !rm.features.some((f) => f.bucket)) out.push('Place features first.');
    return out;
  }

  function current(step, ws) {
    const rm = ws.rm;
    const none = '<p class="muted small">Nothing approved yet.</p>';
    if (step === 'vision') return rm.vision ? `<div class="vision">${esc(rm.vision)}</div>` : none;
    if (step === 'objectives') return rm.objectives.length ? `<ul>${rm.objectives.map((o) => `<li><b>${esc(o.code)}</b> ${esc(o.title)} — ${esc(o.metric)} ${esc(o.baseline)} → ${esc(o.target)}</li>`).join('')}</ul>` : none;
    if (step === 'themes') return rm.themes.length ? `<ul>${rm.themes.map((t) => `<li><b>${esc(t.name)}</b>: ${esc(t.outcome || '(no outcome yet)')} <span class="small muted">· ${t.objectiveIds.map((id) => esc((rm.objectives.find((o) => o.id === id) || {}).code)).join(', ') || 'no objective'} · ${esc((t.personas || []).join(', ') || 'no persona')}</span></li>`).join('')}</ul>` : none;
    if (step === 'features' || step === 'scores' || step === 'placement') {
      if (!rm.features.length) return none;
      return `<div class="tblwrap" style="max-height:340px"><table class="t read"><thead><tr><th>Code</th><th>Feature</th><th>Theme</th><th>D</th><th>F</th><th>V</th><th>Score</th><th>Kano</th><th>Conf.</th><th>Effort</th><th>Placed</th></tr></thead><tbody>
        ${rm.features.map((f) => `<tr><td>${esc(f.code)}</td><td>${esc(f.name)}</td><td>${esc((rm.themes.find((t) => t.id === f.themeId) || {}).name || '—')}</td><td>${esc(f.d)}</td><td>${esc(f.f)}</td><td>${esc(f.v)}</td><td><b>${RS.score(f) ?? '–'}</b></td><td>${esc(f.kano)}</td><td>${esc(f.confidence)}</td><td>${esc(f.effort)}</td><td>${f.bucket ? esc(RS.BNAME[f.bucket]) + (f.themeOnly ? ' (theme level)' : '') : '–'}</td></tr>`).join('')}</tbody></table></div>`;
    }
    if (step === 'additional') { const A = rm.additional; const n = Object.values(A).flat().length; return n ? `<p class="small">${A.project.length} project · ${A.platform.length} platform · ${A.external.length} external · ${A.financial.length} financial items. See the Roadmap, section C.</p>` : none; }
    if (step === 'disclaimer') return rm.disclaimer ? `<p>${esc(rm.disclaimer)}</p>` : none;
    if (step === 'review') return rm.review ? `<p class="small muted">Review notes kept ${esc(RS.fmtTime(rm.review.at))}: ${rm.review.issues.length} issue(s).</p>${rm.review.issues.map((i) => `<div class="issue ${esc(i.severity)}"><b>${esc(i.area)}</b>: ${esc(i.issue)}${i.suggestion ? ' <i>' + esc(i.suggestion) + '</i>' : ''}</div>`).join('')}` : none;
    return none;
  }

  RS.viewBuild = function (sub) {
    const ws = RS.cur.ws;
    const ro = RS.cur.role !== 'owner';
    const step = RS.STEPS.find((s) => s.k === sub) || RS.STEPS.find((s) => !ws.steps[s.k]) || RS.STEPS[0];
    const i = RS.STEPS.indexOf(step);
    const prop = ws.proposals[step.k];
    const pre = prereq(step.k, ws);
    const ai = RS.aiReady();
    const st = (k) => (ws.steps[k] ? 'approved' : ws.proposals[k] ? 'proposed' : 'missing');
    const done = RS.STEPS.filter((s) => ws.steps[s.k]).length;
    const noAiLabel = { placement: 'Place by rules', review: 'Run rule checks' }[step.k] || 'Draft from inputs (no AI)';
    const live = step.k === 'review' ? RS.checks(ws) : null;
    return `
    <div class="row between" style="margin-bottom:14px">
      <div><h1>2 · Build with AI</h1><p class="muted" style="margin:0">Each step: the AI (or the rules) suggests, you edit and tick, then approve. Nothing reaches the roadmap without your approval.</p></div>
      <div class="row"><span class="badge ${ai ? 'green' : 'amber'}">${ai ? 'AI: ' + esc(RS.PROVIDERS[RS.settings.provider].label.split(' (')[0]) + ' · ' + esc(RS.modelOf(RS.settings.provider)) : 'AI not connected'}</span><a class="btn sm" href="#settings">AI settings</a></div>
    </div>
    ${RS.draftsInboxHtml()}
    <div class="split">
      <nav class="side" aria-label="Build steps">
        <div class="small" style="padding:6px 10px"><b>${done} of ${RS.STEPS.length} steps approved</b><div class="progress" style="margin-top:6px"><div style="width:${Math.round((done / RS.STEPS.length) * 100)}%"></div></div></div>
        ${RS.STEPS.map((s, k) => `<button class="${s.k === step.k ? 'on' : ''}" data-go="build/${s.k}"><span class="dot ${st(s.k)}"></span><span><span class="lbl">${k + 1}. ${esc(s.label)}</span><span class="nt">${ws.steps[s.k] ? 'Approved ' + esc(RS.fmtDate(ws.steps[s.k].at)) : ws.proposals[s.k] ? 'Suggestion waiting for you' : 'Not started'}</span></span></button>`).join('')}
      </nav>
      <section class="card" style="margin:0">
        <div class="row between"><h2 style="margin:0">Step ${i + 1}. ${esc(step.label)}</h2>${ws.steps[step.k] ? '<span class="badge green">Approved</span>' : ''}</div>
        <p class="muted" style="margin:.3em 0 12px">${esc(step.what)}</p>
        ${pre.length ? `<div class="note warn">${pre.map((p) => '• ' + esc(p)).join('<br>')}</div>` : ''}
        ${ro ? '' : `<div class="row" style="margin-bottom:14px">
          ${step.k === 'placement' ? `<button class="btn primary" data-act="gen" data-mode="rules" data-step="placement">Place by rules</button><button class="btn accent" data-act="gen" data-mode="ai" data-step="placementReview" ${ai ? '' : 'disabled title="Add an AI key in Settings"'}>Ask AI to review the placement</button>`
          : `<button class="btn accent" data-act="gen" data-mode="ai" data-step="${step.k}" ${ai ? '' : 'disabled title="Add an AI key in Settings"'}>${step.k === 'review' ? 'AI critique' : 'Suggest with AI'}</button>
             <button class="btn" data-act="gen" data-mode="rules" data-step="${step.k}">${noAiLabel}</button>`}
          ${!ai ? '<a class="small" href="#settings">Connect AI</a>' : ''}
          ${RS.cur.mode === 'cloud' ? '<button class="btn ghost sm" data-act="aiConnect" title="Draft this step from Claude, ChatGPT or another MCP app">Use your own AI assistant</button>' : ''}</div>`}
        ${step.k === 'placement' ? `<details class="small" style="margin-bottom:12px"><summary><b>The placement rules</b></summary><ol style="margin:6px 0 0;padding-left:18px">
          <li>No theme → kept off the roadmap (log the decision).</li><li>Feature gate: it passes only with confidence ≥ 60%, already in build, infrastructure, or a mandate. Otherwise it stays at theme level in Later.</li>
          <li>Now is filled in this order until capacity runs out: mandates, then infrastructure, then work already in build, then DFV 9, then 7–8 (Basic before Performance before Excitement; the critical path breaks ties).</li>
          <li>Next takes the rest scoring 5 or more, up to its capacity; "Not before Next" items wait for Next.</li><li>Below 5, or no room → Later.</li><li>A feature never sits before something it depends on: the dependency is pulled forward or the feature moves back.</li></ol></details>` : ''}
        ${live ? `<h3>Rule checks (live, no AI)</h3>${live.length ? live.map((c) => `<div class="issue ${c.sev}"><b>${esc(c.area)}</b>: ${esc(c.msg)}</div>`).join('') : '<div class="note ok">No problems found by the rule checks.</div>'}<h3 style="margin-top:14px">AI critique</h3>` : ''}
        ${prop ? RS.proposalHtml(step.k, prop, step.k) : ''}
        ${step.k === 'placement' && ws.proposals.placementReview ? `<h3>AI review of the placement</h3>${RS.proposalHtml('placementReview', ws.proposals.placementReview, 'placementReview')}` : ''}
        <h3 style="margin-top:16px">On the roadmap now</h3>
        ${current(step.k, ws)}
        <div class="row between" style="margin-top:16px">
          ${i > 0 ? `<button class="btn" data-go="build/${RS.STEPS[i - 1].k}">← ${esc(RS.STEPS[i - 1].label)}</button>` : '<span></span>'}
          ${i < RS.STEPS.length - 1 ? `<button class="btn ${ws.steps[step.k] ? 'primary' : ''}" data-go="build/${RS.STEPS[i + 1].k}">Next: ${esc(RS.STEPS[i + 1].label)} →</button>` : `<button class="btn primary" data-go="roadmap">See the roadmap →</button>`}
        </div>
      </section>
    </div>`;
  };

  RS.bindBuild = function (root) {
    root.addEventListener('click', (e) => { if (e.target.closest('[data-act="aiConnect"]')) RS.openAiSetup(); });
    root.addEventListener('click', async (e) => {
      const b = e.target.closest('[data-act="gen"]');
      if (!b) return;
      const ws = RS.cur.ws, step = b.dataset.step, mode = b.dataset.mode;
      RS.btnBusy(b, true, mode === 'ai' ? 'AI is thinking…' : 'Working…');
      try {
        const prop = await RS.generate(step, ws, mode);
        ws.proposals[step] = prop;
        RS.save();
        RS.render();
        toast(prop.items.length ? 'Suggestions ready. Edit, tick and approve.' : 'Nothing to suggest from the current inputs.', prop.items.length ? 'ok' : '');
      } catch (err) { RS.btnBusy(b, false); RS.aiError(err); }
    });
    RS.bindProposals(root);
  };

  RS.aiError = function (err) {
    if (err && err.raw) modal('The AI answer could not be used', `<p>${esc(err.message)}</p><pre class="raw">${esc(String(err.raw).slice(0, 4000))}</pre>`, [{ label: 'Close', kind: 'primary', value: 'ok' }], { wide: true });
    else toast(err && err.message ? err.message : String(err), 'err');
  };
})();
