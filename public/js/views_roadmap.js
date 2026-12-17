/* IIM Kozhikode Roadmap Studio - the roadmap (sections A, B, C), editing, comments, suggestions, print */
(function () {
  const RS = (globalThis.RS = globalThis.RS || {});
  const { esc, $, $$, toast, modal, norm } = RS;
  RS.ui = RS.ui || { audience: 'full', edit: false };

  const AUD = RS.AUD;

  const counts = (type, id) => {
    const c = RS.cur;
    if (!c || c.mode !== 'cloud' || c.role === 'viewer') return 0;
    return c.shared.comments.filter((x) => x.target && x.target.type === type && x.target.id === id && x.status === 'open').length + c.shared.suggestions.filter((x) => x.target && x.target.type === type && x.target.id === id && x.status === 'pending').length;
  };
  const talk = () => RS.cur.mode === 'cloud' && (RS.cur.role === 'owner' || RS.cur.role === 'team');
  const ed = () => RS.cur.role === 'owner' && RS.ui.edit;
  const ce = (path, html, tag, cls) => `<${tag || 'div'} class="${cls || ''}" ${ed() ? `contenteditable="true" data-path="${path}" spellcheck="true"` : ''}>${html}</${tag || 'div'}>`;
  const cbtn = (type, id, label) => (talk() ? `<button class="btn ghost sm" data-act="talk" data-type="${type}" data-id="${esc(id)}" data-label="${esc(label)}" title="Comment or suggest a change">💬${counts(type, id) ? ' ' + counts(type, id) : ''}</button>` : '');

  function bucketInfo(ws) {
    const c = ws.inputs.context;
    return [
      { k: 'now', label: 'Now', period: c.nowPeriod, conf: c.nowConf },
      { k: 'next', label: 'Next', period: c.nextPeriod, conf: c.nextConf },
      { k: 'later', label: 'Later', period: c.laterPeriod, conf: c.laterConf },
    ];
  }

  function featCard(f, A, ws) {
    const n = counts('feature', f.id);
    return `<div class="fc ${f.bucket} ${f.themeOnly ? 'themeonly' : ''}" data-act="feat" data-id="${f.id}" tabindex="0" role="button" aria-label="${esc(f.name)}">
      ${n ? `<span class="cmt">${n}</span>` : ''}
      <div class="nm">${A.codes ? `<span class="small muted">${esc(f.code)}</span> ` : ''}${esc(f.name)}</div>
      <div class="meta">${f.themeOnly ? '<span class="chip">Theme level</span>' : ''}${A.stage && f.stage ? `<span class="chip ${esc(f.stage)}">${esc(f.stage)}</span>` : ''}${A.conf && f.confidence !== '' && f.confidence !== undefined ? `<span class="chip">${esc(f.confidence)}%</span>` : ''}${A.effort && f.effort !== '' ? `<span class="chip">${esc(f.effort)} ${esc(ws.inputs.context.capacityUnit || '')}</span>` : ''}${A.codes && f.kano ? `<span class="chip">${esc(f.kano)}</span>` : ''}</div>
    </div>`;
  }

  RS.viewRoadmap = function () {
    const ws = RS.cur.ws, rm = ws.rm, c = ws.inputs.context;
    const role = RS.cur.role;
    if (role === 'viewer') RS.ui.audience = ws.viewerAudience || 'exec';
    const aud = RS.ui.audience;
    const A = AUD[aud];
    const B = bucketInfo(ws);
    let feats = rm.features.filter((f) => ['now', 'next', 'later'].includes(f.bucket));
    if (A.onlyShipped) feats = feats.filter((f) => ['Beta', 'Live'].includes(f.stage) && !f.themeOnly);
    const out = rm.features.filter((f) => f.bucket === 'out');
    const unplaced = rm.features.filter((f) => !f.bucket);
    const ld = RS.load(ws), cap = RS.caps(ws);
    const empty = !rm.vision && !rm.objectives.length && !rm.themes.length && !rm.features.length;
    if (empty) return `<h1>3 · Roadmap</h1><div class="card empty"><p>The roadmap is empty. Build it step by step from your inputs.</p>${role === 'owner' ? '<button class="btn primary" data-go="build">Go to Build with AI</button>' : ''}</div>`;
    return `
    <div class="rm-head">
      <div><h1 style="margin:0">3 · Roadmap</h1><div class="muted">${esc(c.company || '')}${c.product ? ' · ' + esc(c.product) : ''}${c.horizon ? ' · ' + esc(c.horizon) : ''}${c.asOf ? ' · as of ' + esc(RS.fmtDate(c.asOf)) : ''}${c.lifecycle ? ' · lifecycle: ' + esc(c.lifecycle) : ''}
        ${ws.meta.baselineVersion ? ` · <span class="badge green">Baseline v${esc(ws.meta.baselineVersion)}</span>` : ' · <span class="badge grey">Draft</span>'}</div></div>
      <div class="row">
        ${role === 'viewer' ? `<span class="badge">${esc(RS.AUDIENCES.find((a) => a.k === aud).label)} view</span>` : `<label class="small" for="audSel"><b>View as</b></label><select id="audSel" style="width:auto">${RS.AUDIENCES.map((a) => `<option value="${a.k}" ${a.k === aud ? 'selected' : ''}>${esc(a.label)}</option>`).join('')}</select>`}
        ${role === 'owner' ? `<button class="btn ${RS.ui.edit ? 'accent' : ''}" data-act="edit">${RS.ui.edit ? 'Done editing' : 'Edit roadmap'}</button>` : ''}
        <button class="btn" data-act="onepager">One-pager</button><button class="btn" data-act="print">Print / PDF</button>
        ${RS.cur.mode === 'cloud' ? '<button class="btn" data-act="aiConnect" title="Use this roadmap from Claude, ChatGPT or another MCP app">Connect your AI assistant</button>' : ''}
      </div>
    </div>
    ${RS.ui.edit && role === 'owner' ? `<div class="editbar">Editing: click any dashed text to change it; click a feature card to edit its details. Changes save automatically.${ws.meta.baselineVersion ? ' The roadmap is baselined: timeframe changes ask for a change-log reason.' : ''}</div>` : ''}
    ${role === 'team' ? '<div class="note">You can read the full roadmap, comment on any part (💬), suggest changes, and record your sign-off under Review and share. Only the owner edits it directly.</div>' : ''}
    ${aud === 'ext' ? '<div class="note warn">Customer view: only items in Beta or Live are shown, without dates, confidence or internal codes, to avoid an Osborne effect.</div>' : ''}

    <section class="sec A">
      <div class="sh"><span class="L">A</span><div><h2>Main components</h2><div class="muted">Vision · objectives · timeframes · themes · disclaimer</div></div></div>
      <div class="row between"><h3 style="margin:0">Product vision</h3>${cbtn('vision', 'vision', 'Product vision')}</div>
      ${ce('vision', esc(rm.vision || (ed() ? '' : 'No vision yet.')), 'div', 'vision')}
      ${aud !== 'ext' ? `<div class="row between" style="margin-top:14px"><h3 style="margin:0">Objectives</h3>${ed() ? '<button class="btn sm" data-act="addobj">+ Objective</button>' : ''}</div>
      <div class="objs">${rm.objectives.map((o, i) => `<div class="obj"><div class="row between"><span class="c">${esc(o.code)}</span><span>${cbtn('objective', o.id, o.code + ' ' + o.title)}${ed() ? `<button class="btn ghost sm danger" data-act="delobj" data-id="${o.id}" title="Delete objective">×</button>` : ''}</span></div>
        ${ce(`objectives.${i}.title`, esc(o.title), 'div', 'ti')}<div class="m">${ce(`objectives.${i}.metric`, esc(o.metric || ''), 'span')}: ${ce(`objectives.${i}.baseline`, esc(o.baseline || '–'), 'b')} → ${ce(`objectives.${i}.target`, esc(o.target || '–'), 'b')}${o.due ? ' by ' + ce(`objectives.${i}.due`, esc(o.due), 'span') : ''}</div></div>`).join('') || '<p class="muted">No objectives yet.</p>'}</div>` : ''}
      <h3 style="margin-top:16px">Themes and timeframes</h3>
      <div class="grid-rm">
        <div class="corner"></div>
        ${B.map((b) => `<div class="bh ${b.k}"><b>${b.label}</b><span>${A.periods && b.period ? esc(b.period) : ''}${A.conf && b.conf !== '' && b.conf !== undefined ? (A.periods && b.period ? ' · ' : '') + esc(b.conf) + '% confidence' : ''}${A.effort && cap[b.k] !== undefined && cap[b.k] !== null ? `<br>${ld[b.k]} of ${cap[b.k]} ${esc(cap.unit)}` : A.effort && b.k === 'later' ? '<br>' + ld.later + ' ' + esc(cap.unit) : ''}</span></div>`).join('')}
        ${rm.themes.map((t, i) => {
          const tf = feats.filter((f) => f.themeId === t.id);
          if (aud === 'ext' && !tf.length) return '';
          return `<div class="th"><div class="row between" style="flex-wrap:nowrap"><b>${ce(`themes.${i}.name`, esc(t.name), 'span')}</b>${cbtn('theme', t.id, 'Theme: ' + t.name)}</div>${ce(`themes.${i}.outcome`, esc(t.outcome || ''), 'span')}
            ${A.codes && t.objectiveIds.length ? `<div class="tiny muted" style="margin-top:4px">${t.objectiveIds.map((id) => esc((rm.objectives.find((o) => o.id === id) || {}).code)).join(' · ')}</div>` : ''}${ed() ? `<div class="row" style="margin-top:4px"><button class="btn ghost sm" data-act="themeedit" data-id="${t.id}">Links…</button><button class="btn ghost sm danger" data-act="deltheme" data-id="${t.id}">Delete</button></div>` : ''}</div>
            ${B.map((b) => `<div class="cell">${tf.filter((f) => f.bucket === b.k).map((f) => featCard(f, A, ws)).join('')}</div>`).join('')}`;
        }).join('')}
      </div>
      ${ed() ? '<div class="row" style="margin-top:8px"><button class="btn sm" data-act="addtheme">+ Theme</button><button class="btn sm" data-act="addfeat">+ Feature</button></div>' : ''}
      ${A.out && (out.length || unplaced.length) ? `<details style="margin-top:12px"><summary class="small"><b>Not on the roadmap (${out.length})${unplaced.length ? ' · not placed yet (' + unplaced.length + ')' : ''}</b></summary><div class="row" style="margin-top:8px">${[...out, ...unplaced].map((f) => `<span class="fc" data-act="feat" data-id="${f.id}" style="border-left-color:#999">${A.codes ? esc(f.code) + ' ' : ''}${esc(f.name)}${f.why ? ` <span class="tiny muted">— ${esc(f.why)}</span>` : ''}</span>`).join('')}</div></details>` : ''}
      <div class="disc"><div class="row between"><b>Disclaimer</b>${cbtn('disclaimer', 'disclaimer', 'Disclaimer')}</div>${ce('disclaimer', esc(rm.disclaimer || (ed() ? '' : 'No disclaimer yet.')))}</div>
    </section>

    ${A.b ? `<section class="sec B">
      <div class="sh"><span class="L">B</span><div><h2>Supporting components</h2><div class="muted">Features · target customers · stage of development · confidence</div></div></div>
      <div class="kpi" style="margin-bottom:12px">${RS.OPT.stage.filter(Boolean).map((s) => `<div><b>${feats.filter((f) => f.stage === s && !f.themeOnly).length}</b>${esc(s)}</div>`).join('')}<div><b>${feats.filter((f) => f.themeOnly).length}</b>Theme level</div></div>
      <div class="tblwrap"><table class="t read"><thead><tr>${A.codes ? '<th>Code</th>' : ''}<th>Feature</th><th>Theme</th><th>Timeframe</th><th>Stage</th>${A.conf ? '<th>Confidence</th>' : ''}${A.personas ? '<th>Target customers</th>' : ''}${A.effort ? '<th>Effort</th>' : ''}${A.deps ? '<th>Depends on</th>' : ''}</tr></thead><tbody>
      ${['now', 'next', 'later'].flatMap((b) => feats.filter((f) => f.bucket === b)).map((f) => `<tr data-act="feat" data-id="${f.id}" style="cursor:pointer">${A.codes ? `<td>${esc(f.code)}</td>` : ''}<td>${esc(f.name)}${f.themeOnly ? ' <span class="chip">Theme level</span>' : ''}</td><td>${esc((rm.themes.find((t) => t.id === f.themeId) || {}).name || '')}</td><td>${esc(RS.BNAME[f.bucket])}</td><td><span class="chip ${esc(f.stage)}">${esc(f.stage)}</span></td>${A.conf ? `<td>${esc(f.confidence)}${f.confidence !== '' ? '%' : ''}</td>` : ''}${A.personas ? `<td>${esc((f.personas || []).join(', '))}</td>` : ''}${A.effort ? `<td>${esc(f.effort)}</td>` : ''}${A.deps ? `<td>${esc(f.deps)}</td>` : ''}</tr>`).join('')}</tbody></table></div>
      ${A.personas ? `<h3 style="margin-top:14px">Target customers</h3><div class="kpi">${ws.inputs.personas.filter((p) => p.name).map((p) => `<div><b>${feats.filter((f) => (f.personas || []).some((x) => norm(x) === norm(p.name))).length}</b>${esc(p.name)}</div>`).join('')}</div>` : ''}
    </section>` : ''}

    ${A.project || A.platform || A.external || A.financial ? `<section class="sec C">
      <div class="sh"><span class="L">C</span><div><h2>Additional information</h2><div class="muted">Shown to the audiences that need it</div></div></div>
      <div class="addl">${[['project', 'Project information', 'Development team, executives'], ['platform', 'Platform considerations', 'Developers, IT'], ['external', 'External drivers', 'Marketing, sales, partners, legal'], ['financial', 'Financial information', 'Executives, investors']].filter(([k]) => A[k]).map(([k, t, who]) => `<div class="box"><div class="row between"><h4 style="margin:0">${t}</h4>${ed() ? `<button class="btn ghost sm" data-act="addadd" data-sec="${k}">+ Add</button>` : ''}</div><div class="tiny muted" style="margin-bottom:6px">For: ${who}</div>
        <ul>${rm.additional[k].map((x, i) => `<li>${ce(`additional.${k}.${i}.text`, esc(x.text), 'span')}${x.date ? ` <span class="small muted">(${esc(x.date)})</span>` : ''}${x.link ? ` <a href="${esc(x.link)}" target="_blank" rel="noopener">source</a>` : x.source ? ` <span class="small muted">— ${esc(x.source)}</span>` : ''}${ed() ? ` <button class="btn ghost sm danger" data-act="deladd" data-sec="${k}" data-i="${i}" title="Delete">×</button>` : ''}</li>`).join('') || '<li class="muted">None yet</li>'}</ul></div>`).join('')}</div>
    </section>` : ''}
    <p class="small muted" style="text-align:center">IIM Kozhikode Roadmap Studio · Developed by Prof. Sreejesh S</p>`;
  };

  // ------------------------------------------------------------------ drawer (feature details)
  function drawer(html) {
    const d = $('#drawer');
    d.innerHTML = html;
    d.classList.add('open');
    d.setAttribute('aria-hidden', 'false');
  }
  RS.closeDrawer = () => { const d = $('#drawer'); d.classList.remove('open'); d.setAttribute('aria-hidden', 'true'); };

  function talkPanel(type, id, label) {
    if (!talk()) return RS.cur.mode === 'local' ? '<div class="note small">Comments and suggestions work once the roadmap is in the team space (Review and share).</div>' : '';
    const C = RS.cur.shared.comments.filter((x) => x.target && x.target.type === type && x.target.id === id);
    const S = RS.cur.shared.suggestions.filter((x) => x.target && x.target.type === type && x.target.id === id);
    return `<h3 style="margin-top:16px">Comments</h3>
      ${C.filter((x) => !x.parentId).map((x) => RS.commentHtml(x, C)).join('') || '<p class="muted small">No comments yet.</p>'}
      <label class="f"><span>Add a comment as ${esc(RS.me())}</span><textarea id="cmText" rows="2" placeholder="Your comment"></textarea></label>
      <div class="row end"><button class="btn primary sm" data-act="cmAdd" data-type="${type}" data-id="${esc(id)}" data-label="${esc(label)}">Post comment</button></div>
      ${S.length ? `<h3 style="margin-top:14px">Suggested changes</h3>${S.map((s) => RS.suggestionHtml(s)).join('')}` : ''}`;
  }

  const FIELDS = RS.FIELDS;
  const currentValue = (type, id, field) => RS.currentValue(RS.cur.ws, type, id, field);

  function suggestForm(type, id, label) {
    if (!talk()) return '';
    return `<details style="margin-top:12px"><summary><b>Suggest a change</b></summary>
      <label class="f"><span>What to change</span><select id="sgField">${FIELDS[type].map(([k, l]) => `<option value="${k}">${esc(l)}</option>`).join('')}</select></label>
      <label class="f"><span>Proposed value</span><textarea id="sgVal" rows="2"></textarea></label>
      <label class="f"><span>Reason (evidence, objective, risk)</span><textarea id="sgWhy" rows="2"></textarea></label>
      <div class="row end"><button class="btn primary sm" data-act="sgAdd" data-type="${type}" data-id="${esc(id)}" data-label="${esc(label)}">Send suggestion</button></div></details>`;
  }

  function featureDrawer(f) {
    const ws = RS.cur.ws, rm = ws.rm;
    const own = RS.cur.role === 'owner';
    const A = AUD[RS.ui.audience] || AUD.full;
    const th = rm.themes.find((t) => t.id === f.themeId);
    const g = RS.gate(f), s = RS.score(f);
    const sel = (k, opts, v) => `<select data-ff="${k}">${opts.map((o) => `<option value="${esc(o[0])}" ${String(v) === String(o[0]) ? 'selected' : ''}>${esc(o[1])}</option>`).join('')}</select>`;
    const editForm = own ? `<h3>Edit</h3><div class="grid2">
      <label class="f" style="grid-column:1/-1"><span>Name</span><input data-ff="name" value="${esc(f.name)}"></label>
      <label class="f" style="grid-column:1/-1"><span>What the customer gets</span><textarea data-ff="description" rows="2">${esc(f.description)}</textarea></label>
      <label class="f"><span>Theme</span>${sel('themeId', [['', '— none —'], ...rm.themes.map((t) => [t.id, t.name])], f.themeId)}</label>
      <label class="f"><span>Timeframe</span>${sel('bucket', [['', 'Not placed'], ['now', 'Now'], ['next', 'Next'], ['later', 'Later'], ['out', 'Not on roadmap']], f.bucket)}</label>
      <label class="f"><span>Stage</span>${sel('stage', RS.OPT.stage.map((x) => [x, x || '–']), f.stage)}</label>
      <label class="f"><span>Confidence %</span><input type="number" data-ff="confidence" value="${esc(f.confidence)}"></label>
      <label class="f"><span>D / F / V</span><div class="row" style="flex-wrap:nowrap">${['d', 'f', 'v'].map((k) => sel(k, RS.OPT.score.map((x) => [x, x || '–']), f[k])).join('')}</div></label>
      <label class="f"><span>Kano</span>${sel('kano', RS.OPT.kano.map((x) => [x, x || '–']), f.kano)}</label>
      <label class="f"><span>Effort (${esc(ws.inputs.context.capacityUnit || 'units')})</span><input type="number" data-ff="effort" value="${esc(f.effort)}"></label>
      <label class="f"><span>Depends on (codes)</span><input data-ff="deps" value="${esc(f.deps)}"></label>
      <label class="f" style="grid-column:1/-1"><span>Target customers (persona names, comma separated)</span><input data-ff="personas" value="${esc((f.personas || []).join(', '))}"></label>
      <label class="f"><span><input type="checkbox" data-ff="themeOnly" ${f.themeOnly ? 'checked' : ''}> Theme level only</span></label>
      <label class="f"><span><input type="checkbox" data-ff="mandate" ${f.mandate ? 'checked' : ''}> Mandate</span></label>
      <label class="f"><span><input type="checkbox" data-ff="infra" ${f.infra ? 'checked' : ''}> Infrastructure</span></label>
      <label class="f"><span><input type="checkbox" data-ff="critical" ${f.critical ? 'checked' : ''}> On the critical path</span></label>
      <label class="f" style="grid-column:1/-1"><span>Reason for placement (shown in the change log and to the team)</span><textarea data-ff="why" rows="2">${esc(f.why || '')}</textarea></label>
      </div><div class="row between"><button class="btn danger sm" data-act="delfeat" data-id="${f.id}">Delete feature</button><span class="small muted">Saved automatically</span></div>` : '';
    drawer(`<div class="dh"><div><div class="small muted">${A.codes ? esc(f.code) + ' · ' : ''}${esc(RS.BNAME[f.bucket] || 'Not placed')}${f.themeOnly ? ' · theme level' : ''}</div><h2 style="margin:0">${esc(f.name)}</h2></div><button class="btn ghost" data-act="closeDrawer" aria-label="Close">×</button></div>
      <div class="db" data-fid="${f.id}">
        <p>${esc(f.description || '')}</p>
        <div class="kv"><b>Theme</b><span>${esc(th ? th.name : '—')}</span>
          <b>Stage</b><span>${esc(f.stage || '—')}</span>
          ${A.conf ? `<b>Confidence</b><span>${esc(f.confidence)}${f.confidence !== '' ? '%' : ''}</span>` : ''}
          ${A.personas ? `<b>Target customers</b><span>${esc((f.personas || []).join(', ') || '—')}</span>` : ''}
          ${A.codes ? `<b>DFV</b><span>${esc(f.d || '–')} / ${esc(f.f || '–')} / ${esc(f.v || '–')} = <b>${s ?? '–'}</b> · Kano ${esc(f.kano || '–')}</span>
          <b>Feature gate</b><span>${g.pass ? '✓ passes: ' : '✗ fails: '}${esc(g.why)}</span>` : ''}
          ${A.effort ? `<b>Effort</b><span>${esc(f.effort)} ${esc(ws.inputs.context.capacityUnit || '')}</span>` : ''}
          ${A.deps ? `<b>Depends on</b><span>${esc(f.deps || '—')}</span>` : ''}
          ${A.codes ? `<b>Came from</b><span>${esc([f.source, f.requestedBy].filter(Boolean).join(' · ') || '—')}</span>` : ''}
          ${A.codes && f.why ? `<b>Why here</b><span>${esc(f.why)}</span>` : ''}
          ${A.codes && f.refs && f.refs.length ? `<b>Evidence</b><span>${f.refs.map((r) => `<code>${esc(r)}</code>`).join(' ')}</span>` : ''}
        </div>
        ${editForm}
        ${talkPanel('feature', f.id, f.code + ' ' + f.name)}
        ${RS.cur.role === 'team' ? suggestForm('feature', f.id, f.code + ' ' + f.name) : ''}
      </div>`);
  }

  function itemDrawer(type, id, label) {
    drawer(`<div class="dh"><div><div class="small muted">${esc(type)}</div><h2 style="margin:0">${esc(label)}</h2></div><button class="btn ghost" data-act="closeDrawer" aria-label="Close">×</button></div>
      <div class="db"><p>${esc(String(currentValue(type, id, FIELDS[type][0][0])))}</p>${talkPanel(type, id, label)}${RS.cur.role === 'team' ? suggestForm(type, id, label) : ''}</div>`);
  }

  function themeDrawer(t) {
    const ws = RS.cur.ws, rm = ws.rm;
    drawer(`<div class="dh"><div><div class="small muted">Theme</div><h2 style="margin:0">${esc(t.name)}</h2></div><button class="btn ghost" data-act="closeDrawer" aria-label="Close">×</button></div>
      <div class="db" data-tid="${t.id}">
        <label class="f"><span>Theme name</span><input data-tf="name" value="${esc(t.name)}"></label>
        <label class="f"><span>Outcome customers will notice</span><textarea data-tf="outcome" rows="2">${esc(t.outcome || '')}</textarea></label>
        <h3>Objectives this theme moves</h3>${rm.objectives.map((o) => `<label class="f" style="margin-bottom:4px"><span style="font-weight:400;color:var(--ink)"><input type="checkbox" data-tobj="${o.id}" ${(t.objectiveIds || []).includes(o.id) ? 'checked' : ''}> <b>${esc(o.code)}</b> ${esc(o.title)}</span></label>`).join('') || '<p class="muted small">No objectives yet.</p>'}
        <h3>Personas it serves</h3>${ws.inputs.personas.filter((p) => p.name).map((p) => `<label class="f" style="margin-bottom:4px"><span style="font-weight:400;color:var(--ink)"><input type="checkbox" data-tper="${esc(p.name)}" ${(t.personas || []).some((x) => norm(x) === norm(p.name)) ? 'checked' : ''}> ${esc(p.name)}</span></label>`).join('') || '<p class="muted small">No personas in your inputs.</p>'}
        <label class="f" style="margin-top:8px"><span>Evidence ids (comma separated)</span><input data-tf="evidenceIds" value="${esc((t.evidenceIds || []).join(', '))}"></label>
        <p class="small muted">Saved automatically.</p>
      </div>`);
  }

  // ------------------------------------------------------------------ one-pager and print
  function onePager(ws, aud) {
    const rm = ws.rm, c = ws.inputs.context, A = AUD[aud];
    const B = bucketInfo(ws);
    let feats = rm.features.filter((f) => ['now', 'next', 'later'].includes(f.bucket));
    if (A.onlyShipped) feats = feats.filter((f) => ['Beta', 'Live'].includes(f.stage) && !f.themeOnly);
    const L = [];
    L.push(`# ${c.company || ''} — ${c.product || ''} roadmap ${c.horizon || ''}`.trim());
    L.push(`As of ${c.asOf || RS.today()} · Owner: ${c.owner || ''} · ${ws.meta.baselineVersion ? 'Baseline v' + ws.meta.baselineVersion : 'Draft'}`);
    L.push('', '## Why: vision', rm.vision || '');
    if (aud !== 'ext') { L.push('', '## Objectives'); rm.objectives.forEach((o) => L.push(`- ${o.code} ${o.title}: ${o.metric} ${o.baseline} → ${o.target}${o.due ? ' by ' + o.due : ''}`)); }
    const done = rm.features.filter((f) => f.stage === 'Live');
    if (done.length && aud !== 'ext') { L.push('', '## Recent progress'); done.forEach((f) => L.push(`- ${f.name} is live`)); }
    L.push('', '## How: themes and timeframes');
    B.forEach((b) => {
      L.push('', `### ${b.label}${A.periods && b.period ? ' — ' + b.period : ''}${A.conf && b.conf ? ' (' + b.conf + '% confidence)' : ''}`);
      rm.themes.forEach((t) => {
        const tf = feats.filter((f) => f.themeId === t.id && f.bucket === b.k);
        if (tf.length) L.push(`- ${t.name}: ${tf.map((f) => f.name + (f.themeOnly ? ' (theme level)' : '') + (A.stage ? ' [' + f.stage + ']' : '')).join('; ')}`);
      });
    });
    const add = [['external', 'External drivers'], ['financial', 'Financial context'], ['project', 'Project'], ['platform', 'Platform']].filter(([k]) => A[k] && rm.additional[k].length);
    add.forEach(([k, t]) => { L.push('', '## ' + t); rm.additional[k].forEach((x) => L.push('- ' + x.text + (x.date ? ' (' + x.date + ')' : ''))); });
    L.push('', '## Disclaimer', rm.disclaimer || '', '', '— IIM Kozhikode Roadmap Studio · Developed by Prof. Sreejesh S');
    return L.join('\n');
  }
  RS.onePager = onePager;

  function printRoadmap(ws, aud) {
    const rm = ws.rm, c = ws.inputs.context, A = AUD[aud], B = bucketInfo(ws);
    let feats = rm.features.filter((f) => ['now', 'next', 'later'].includes(f.bucket));
    if (A.onlyShipped) feats = feats.filter((f) => ['Beta', 'Live'].includes(f.stage) && !f.themeOnly);
    const p = $('#print');
    p.innerHTML = `<h1>${esc(c.company)} — ${esc(c.product)} roadmap ${esc(c.horizon || '')}</h1>
      <p>As of ${esc(c.asOf || RS.today())} · Owner: ${esc(c.owner || '')} · ${ws.meta.baselineVersion ? 'Baseline v' + esc(ws.meta.baselineVersion) : 'Draft'} · View: ${esc(RS.AUDIENCES.find((a) => a.k === aud).label)}</p>
      <h2>A. Main components</h2><p><b>Vision:</b> ${esc(rm.vision)}</p>
      ${aud !== 'ext' ? `<p><b>Objectives</b></p><ul>${rm.objectives.map((o) => `<li>${esc(o.code)} ${esc(o.title)}: ${esc(o.metric)} ${esc(o.baseline)} → ${esc(o.target)}</li>`).join('')}</ul>` : ''}
      <table><thead><tr><th>Theme</th>${B.map((b) => `<th>${b.label}${A.periods && b.period ? '<br>' + esc(b.period) : ''}${A.conf && b.conf ? ' · ' + esc(b.conf) + '%' : ''}</th>`).join('')}</tr></thead><tbody>
      ${rm.themes.map((t) => { const tf = feats.filter((f) => f.themeId === t.id); if (aud === 'ext' && !tf.length) return ''; return `<tr><td><b>${esc(t.name)}</b><br>${esc(t.outcome || '')}</td>${B.map((b) => `<td>${tf.filter((f) => f.bucket === b.k).map((f) => `${A.codes ? esc(f.code) + ' ' : ''}${esc(f.name)}${f.themeOnly ? ' (theme level)' : ''}${A.stage ? ' [' + esc(f.stage) + ']' : ''}`).join('<br>')}</td>`).join('')}</tr>`; }).join('')}</tbody></table>
      <p><b>Disclaimer:</b> ${esc(rm.disclaimer)}</p>
      ${A.b ? `<h2>B. Supporting components</h2><table><thead><tr>${A.codes ? '<th>Code</th>' : ''}<th>Feature</th><th>Timeframe</th><th>Stage</th>${A.conf ? '<th>Confidence</th>' : ''}${A.personas ? '<th>Target customers</th>' : ''}</tr></thead><tbody>${feats.map((f) => `<tr>${A.codes ? `<td>${esc(f.code)}</td>` : ''}<td>${esc(f.name)}</td><td>${esc(RS.BNAME[f.bucket])}</td><td>${esc(f.stage)}</td>${A.conf ? `<td>${esc(f.confidence)}%</td>` : ''}${A.personas ? `<td>${esc((f.personas || []).join(', '))}</td>` : ''}</tr>`).join('')}</tbody></table>` : ''}
      ${['project', 'platform', 'external', 'financial'].some((k) => A[k]) ? `<h2>C. Additional information</h2>${[['project', 'Project'], ['platform', 'Platform'], ['external', 'External drivers'], ['financial', 'Financial']].filter(([k]) => A[k] && rm.additional[k].length).map(([k, t]) => `<p><b>${t}</b></p><ul>${rm.additional[k].map((x) => `<li>${esc(x.text)}${x.date ? ' (' + esc(x.date) + ')' : ''}</li>`).join('')}</ul>`).join('')}` : ''}
      <div class="pf">IIM Kozhikode Roadmap Studio · Developed by Prof. Sreejesh S · Indian Institute of Management Kozhikode</div>`;
    setTimeout(() => window.print(), 50);
  }

  // ------------------------------------------------------------------ binding
  RS.bindRoadmap = function (root) {
    const ws = RS.cur.ws;
    const sel = $('#audSel', root);
    if (sel) sel.addEventListener('change', () => { RS.ui.audience = sel.value; RS.render(); });
    root.addEventListener('focusout', (e) => {
      const el = e.target.closest('[data-path]');
      if (!el || !ed()) return;
      const path = el.dataset.path.split('.');
      const val = el.innerText.trim();
      let o = ws.rm;
      for (let i = 0; i < path.length - 1; i++) o = o[isNaN(path[i]) ? path[i] : Number(path[i])];
      const k = path[path.length - 1];
      if (o && String(o[k] ?? '') !== val && !(val === '–' && !o[k])) { o[k] = val; RS.save(); }
    });
    root.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.closest('[data-path]') && !e.shiftKey) { e.preventDefault(); e.target.blur(); } if (e.key === 'Enter' && e.target.closest('.fc')) e.target.click(); });
    root.addEventListener('click', async (e) => {
      const b = e.target.closest('[data-act]');
      if (!b) return;
      const a = b.dataset.act;
      if (a === 'edit') { RS.ui.edit = !RS.ui.edit; RS.render(); }
      if (a === 'feat') { const f = ws.rm.features.find((x) => x.id === b.dataset.id); if (f) featureDrawer(f); }
      if (a === 'talk') { e.stopPropagation(); itemDrawer(b.dataset.type, b.dataset.id, b.dataset.label); }
      if (a === 'themeedit') { const t = ws.rm.themes.find((x) => x.id === b.dataset.id); if (t) themeDrawer(t); }
      if (a === 'print') printRoadmap(ws, RS.ui.audience);
      if (a === 'aiConnect') return RS.openAiSetup();
      if (a === 'onepager') {
        const txt = onePager(ws, RS.ui.audience);
        const r = await modal('One-pager (' + RS.AUDIENCES.find((x) => x.k === RS.ui.audience).label + ')', `<pre class="raw" style="max-height:60vh">${esc(txt)}</pre>`, [{ label: 'Copy', value: 'copy' }, { label: 'Download .md', value: 'dl' }, { label: 'Close', kind: 'primary', value: 'ok' }], { wide: true });
        if (r.value === 'copy') RS.copyText(txt);
        if (r.value === 'dl') RS.download(RS.slug(RS.titleOf(ws)) + '-one-pager.md', txt, 'text/markdown');
      }
      if (a === 'addobj') { ws.rm.objectives.push({ id: RS.uid('o'), code: 'O' + (ws.rm.objectives.length + 1), title: 'New objective', metric: '', baseline: '', target: '', due: '' }); RS.save(); RS.render(); }
      if (a === 'delobj') { ws.rm.objectives = ws.rm.objectives.filter((o) => o.id !== b.dataset.id); ws.rm.themes.forEach((t) => { t.objectiveIds = t.objectiveIds.filter((x) => x !== b.dataset.id); }); RS.save(); RS.render(); }
      if (a === 'addtheme') { ws.rm.themes.push({ id: RS.uid('t'), name: 'New theme', outcome: 'What customers will notice', objectiveIds: [], personas: [], evidenceIds: [] }); RS.save(); RS.render(); }
      if (a === 'deltheme') {
        const r = await modal('Delete theme?', '<p>Its features stay but lose their theme (and will be kept off the roadmap when you next place by rules).</p>', [{ label: 'Cancel', value: 'cancel' }, { label: 'Delete', kind: 'primary', value: 'ok' }]);
        if (r.value === 'ok') { ws.rm.themes = ws.rm.themes.filter((t) => t.id !== b.dataset.id); ws.rm.features.forEach((f) => { if (f.themeId === b.dataset.id) f.themeId = ''; }); RS.save(); RS.render(); }
      }
      if (a === 'addfeat') {
        const r = await modal('Add a feature', `<label class="f"><span>Name</span><input name="name" required></label><label class="f"><span>Theme</span><select name="theme">${ws.rm.themes.map((t) => `<option value="${t.id}">${esc(t.name)}</option>`).join('')}</select></label>
          <label class="f"><span>Timeframe</span><select name="bucket"><option value="now">Now</option><option value="next" selected>Next</option><option value="later">Later</option></select></label><p class="small muted">Tip: add it to the ideas backlog in Inputs too, so it has a source and a code.</p>`, [{ label: 'Cancel', value: 'cancel' }, { label: 'Add', kind: 'primary', value: 'ok' }]);
        if (r.value === 'ok') { const n = ws.rm.features.length + 1; ws.rm.features.push({ id: RS.uid('f'), code: 'N' + String(n).padStart(2, '0'), name: r.form.name, description: '', themeId: r.form.theme, personas: [], bucket: r.form.bucket, stage: 'Discovery', confidence: '', effort: '', d: '', f: '', v: '', kano: '', deps: '', why: 'Added by the owner' }); RS.save(); RS.render(); }
      }
      if (a === 'addadd') { ws.rm.additional[b.dataset.sec].push({ id: RS.uid('a'), text: 'New item', date: '', source: '', link: '' }); RS.save(); RS.render(); }
      if (a === 'deladd') { ws.rm.additional[b.dataset.sec].splice(Number(b.dataset.i), 1); RS.save(); RS.render(); }
    });
  };

  // drawer events (bound once in app.js)
  RS.bindDrawer = function () {
    const d = $('#drawer');
    d.addEventListener('click', async (e) => {
      const b = e.target.closest('[data-act]');
      if (!b) return;
      const a = b.dataset.act;
      if (a === 'closeDrawer') RS.closeDrawer();
      if (a === 'delfeat') {
        const r = await modal('Delete feature?', '<p>This removes it from the roadmap. The idea stays in your inputs backlog.</p>', [{ label: 'Cancel', value: 'cancel' }, { label: 'Delete', kind: 'primary', value: 'ok' }]);
        if (r.value === 'ok') { RS.cur.ws.rm.features = RS.cur.ws.rm.features.filter((f) => f.id !== b.dataset.id); RS.save(); RS.closeDrawer(); RS.render(); }
      }
      if (a === 'cmAdd') {
        const t = $('#cmText', d).value.trim();
        if (!t) return toast('Write a comment first.', 'err');
        RS.btnBusy(b, true, 'Posting…');
        try { const r = await RS.cloud.comment({ type: b.dataset.type, id: b.dataset.id, label: b.dataset.label }, t); RS.cur.shared.comments.push(r.comment); toast('Comment posted', 'ok'); RS.render(); reopen(b.dataset.type, b.dataset.id, b.dataset.label); }
        catch (err) { RS.btnBusy(b, false); toast(err.message, 'err'); }
      }
      if (a === 'sgAdd') {
        const field = $('#sgField', d).value, val = $('#sgVal', d).value.trim(), why = $('#sgWhy', d).value.trim();
        if (!val || !why) return toast('Give the proposed value and a reason.', 'err');
        RS.btnBusy(b, true, 'Sending…');
        try { const r = await RS.cloud.suggest({ type: b.dataset.type, id: b.dataset.id, label: b.dataset.label }, field, String(currentValue(b.dataset.type, b.dataset.id, field)), val, why); RS.cur.shared.suggestions.push(r.suggestion); toast('Suggestion sent to the owner', 'ok'); RS.render(); reopen(b.dataset.type, b.dataset.id, b.dataset.label); }
        catch (err) { RS.btnBusy(b, false); toast(err.message, 'err'); }
      }
      if (a === 'reply' || a === 'resolve' || a === 'reopen' || a === 'accept' || a === 'reject') { await RS.talkAction(b); const db = $('.db', d); if (db) { const fid = db.dataset.fid; if (fid) { const f = RS.cur.ws.rm.features.find((x) => x.id === fid); if (f) featureDrawer(f); } } }
    });
    const onTheme = (e) => {
      const el = e.target; const box = el.closest('[data-tid]');
      if (!box) return false;
      const t = RS.cur.ws.rm.themes.find((x) => x.id === box.dataset.tid);
      if (!t) return true;
      if (el.dataset.tf === 'evidenceIds') t.evidenceIds = el.value.split(/[,;\s]+/).filter(Boolean);
      else if (el.dataset.tf) t[el.dataset.tf] = el.value;
      if (el.dataset.tobj) { t.objectiveIds = (t.objectiveIds || []).filter((x) => x !== el.dataset.tobj); if (el.checked) t.objectiveIds.push(el.dataset.tobj); }
      if (el.dataset.tper) { t.personas = (t.personas || []).filter((x) => norm(x) !== norm(el.dataset.tper)); if (el.checked) t.personas.push(el.dataset.tper); }
      RS.save(); RS.render();
      return true;
    };
    const onEdit = async (e) => {
      const el = e.target;
      if (onTheme(e)) return;
      if (!el.dataset.ff) return;
      const fid = el.closest('[data-fid]').dataset.fid;
      const ws = RS.cur.ws;
      const f = ws.rm.features.find((x) => x.id === fid);
      if (!f) return;
      const k = el.dataset.ff;
      let v = el.type === 'checkbox' ? el.checked : el.value;
      if (k === 'personas') v = String(v).split(/[,;]+/).map((x) => x.trim()).filter(Boolean);
      if (k === 'bucket' && ws.meta.baselineVersion && f.bucket && v !== f.bucket) {
        const r = await modal('Log this change', `<p>The roadmap is baselined. Moving <b>${esc(f.name)}</b> from ${esc(RS.BNAME[f.bucket])} to ${esc(RS.BNAME[v] || 'not placed')} needs a change-log entry.</p>
          <label class="f"><span>Category</span><select name="category"><option>Schedule slippage</option><option>Special request</option><option>External pressure</option><option>New evidence</option><option>Scope change</option></select></label>
          <label class="f"><span>Why (required)</span><textarea name="why" required rows="2"></textarea></label>
          <label class="f"><span>Quality-triangle lever</span><select name="lever"><option value="">—</option><option>Schedule</option><option>Scope</option><option>Budget / resources</option></select></label>
          <label class="f"><span>How it was or will be communicated</span><input name="comm" placeholder="e.g. Engineering and marketing briefed on 12 Nov"></label>`, [{ label: 'Cancel', value: 'cancel' }, { label: 'Move and log', kind: 'primary', value: 'ok' }]);
        if (r.value !== 'ok') { el.value = f.bucket; return; }
        ws.changelog.unshift({ at: new Date().toISOString(), by: RS.me(), category: r.form.category, what: `${f.code} ${f.name}: ${RS.BNAME[f.bucket]} → ${RS.BNAME[v]}`, why: r.form.why, lever: r.form.lever, communicated: r.form.comm });
        f.why = r.form.why;
      }
      if (['effort', 'confidence'].includes(k)) v = v === '' ? '' : Number(v);
      f[k] = v;
      if (k === 'bucket') f.override = true;
      RS.save();
      if (el.tagName === 'SELECT' || el.type === 'checkbox') RS.render();
    };
    d.addEventListener('change', onEdit);
    d.addEventListener('input', RS.debounce((e) => { if (e.target.tagName !== 'SELECT' && e.target.type !== 'checkbox') onEdit(e); }, 500));
  };
  function reopen(type, id, label) {
    if (type === 'feature') { const f = RS.cur.ws.rm.features.find((x) => x.id === id); if (f) return featureDrawer(f); }
    itemDrawer(type, id, label);
  }
})();
