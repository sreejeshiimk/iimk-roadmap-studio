/* IIM Kozhikode Roadmap Studio - Home and Inputs screens */
(function () {
  const RS = (globalThis.RS = globalThis.RS || {});
  const { esc, $, $$, toast, modal } = RS;

  const SAMPLES = [
    { k: 'airbnb', file: 'samples/Airbnb_Roadmap_Input_Pack.zip', title: 'Airbnb teaching case', body: 'All inputs of the Airbnb case (Meera Iyer, Guest Trip Platform, 2027): context, goals, personas, 21 evidence items, 22 ideas, journey, canvas, drivers and 5 source documents.', cls: 'orange' },
    { k: 'freshnest', file: 'samples/FreshNest_Roadmap_Input_Pack.zip', title: 'Student activity: FreshNest', body: 'A fictional grocery-subscription company in Kerala. Raw inputs only, no answers: students build the roadmap themselves.', cls: 'teal' },
  ];

  // ------------------------------------------------------------------ HOME
  RS.viewHome = function () {
    const idx = RS.index();
    const srv = RS.server;
    return `
    <section class="hero">
      <div class="kick">IIM Kozhikode Roadmap Studio · Developed by Prof. Sreejesh S</div>
      <h1>Build a product roadmap from your inputs, with AI that suggests and you approve</h1>
      <p>Upload or type your inputs. The studio checks what is missing, drafts each part of the roadmap with the AI you connect, and waits for your approval at every step. Then share it with your team to comment, suggest changes and sign off.</p>
      <div class="steps-strip">
        <div><b>1 · Inputs</b>Upload a pack or fill the checklist</div>
        <div><b>2 · Build with AI</b>Vision → objectives → themes → features → scores → placement</div>
        <div><b>3 · Approve</b>Tick, edit or reject every AI suggestion</div>
        <div><b>4 · Roadmap</b>Main, supporting and additional components</div>
        <div><b>5 · Review and share</b>Comments, suggestions, sign-off, versions</div>
      </div>
    </section>
    <div class="cards" style="margin-bottom:18px">
      <div class="tile"><h3>Start a new roadmap</h3><p>Begin from a blank roadmap and enter or upload your own inputs.</p><button class="btn primary" data-act="new">New roadmap</button></div>
      <div class="tile"><h3>Upload an input pack</h3><p>A .zip with a workbook and documents, or a single .xlsx, .csv, .docx, .pdf, .txt or a saved roadmap (.json).</p>
        <label class="btn primary" style="justify-content:center">Choose files<input type="file" id="homeUp" multiple accept=".zip,.xlsx,.xls,.csv,.docx,.pdf,.txt,.md,.json" hidden></label></div>
      ${SAMPLES.map((s) => `<div class="tile ${s.cls}"><h3>${esc(s.title)}</h3><p>${esc(s.body)}</p><div class="row"><button class="btn ${s.cls === 'orange' ? 'accent' : ''}" data-act="sample" data-k="${s.k}">Load these inputs</button><a class="btn ghost sm" href="${s.file}" download>Download pack</a></div></div>`).join('')}
    </div>
    <div class="grid2">
      <div class="card">
        <h2>My roadmaps</h2>
        ${idx.length ? `<table class="t read"><thead><tr><th>Roadmap</th><th>Where</th><th>Your access</th><th>Updated</th><th></th></tr></thead><tbody>
          ${idx.map((x) => `<tr><td><a href="#" data-act="openidx" data-id="${esc(x.id)}">${esc(x.title)}</a></td><td>${x.mode === 'cloud' ? '<span class="badge teal">Team space</span>' : '<span class="badge grey">This browser</span>'}</td>
          <td>${esc({ owner: 'Owner', team: 'Team member', viewer: 'Viewer' }[x.role] || x.role)}</td><td class="small muted">${esc(RS.fmtDate(x.updatedAt))}</td>
          <td><button class="btn ghost sm danger" data-act="forget" data-id="${esc(x.id)}" title="Remove from this list">Remove</button></td></tr>`).join('')}</tbody></table>`
          : '<p class="muted">No roadmaps yet in this browser.</p>'}
        <div class="row" style="margin-top:10px"><button class="btn sm" data-act="openlink">Open a shared link</button></div>
      </div>
      <div class="card">
        <h2>Templates and guides</h2>
        <p class="muted small">Use these to collect inputs from your team before you build.</p>
        <div class="row"><a class="btn" href="samples/Roadmap_Input_Template.xlsx" download>Blank input template (.xlsx)</a>
        <a class="btn" href="samples/Roadmap_Input_Checklist.docx" download>Input checklist (.docx)</a></div>
        <div class="note ${srv.storage ? 'ok' : 'warn'}" style="margin-top:12px">${srv.storage
          ? '<b>Team sharing is available on this site.</b> Owners give each stakeholder a personal link to comment, suggest changes and sign off, and everyone can connect their own AI assistant through the MCP connector.'
          : '<b>Team sharing is not available here.</b> Roadmaps are saved in this browser only. To share with a team, open the app on its deployed site (see the README). You can still download and send the roadmap file.'}</div>
        <p class="small muted" style="margin:0">AI: ${RS.aiReady() ? 'connected to ' + esc(RS.PROVIDERS[RS.settings.provider].label) + ' (' + esc(RS.modelOf(RS.settings.provider)) + ')' : 'not connected yet — add a key in <a href="#settings">Settings</a>. Everything except AI drafting works without it.'}</p>
      </div>
    </div>`;
  };

  async function newRoadmapDialog(prefill) {
    const r = await modal('New roadmap', `
      <div class="grid2">
        <label class="f"><span>Company <i class="req">*</i></span><input name="company" required value="${esc(prefill && prefill.company || '')}"></label>
        <label class="f"><span>Product or product area <i class="req">*</i></span><input name="product" required value="${esc(prefill && prefill.product || '')}"></label>
        <label class="f"><span>Your name (roadmap owner) <i class="req">*</i></span><input name="owner" required value="${esc(RS.settings.me.name || '')}"></label>
        <label class="f"><span>Your email</span><input name="ownerEmail" type="email" value="${esc(RS.settings.me.email || '')}"></label>
        <label class="f"><span>Planning horizon</span><input name="horizon" placeholder="e.g. 2027"></label>
        <label class="f"><span>Team</span><input name="team"></label>
      </div>`, [{ label: 'Cancel', value: 'cancel' }, { label: 'Create roadmap', kind: 'primary', value: 'ok' }]);
    if (r.value !== 'ok') return null;
    const f = r.form;
    if (!RS.settings.me.name) { RS.settings.me = { name: f.owner, email: f.ownerEmail }; RS.saveSettings(RS.settings); }
    const ws = RS.blankWorkspace({ company: f.company, product: f.product, owner: f.owner, ownerEmail: f.ownerEmail, horizon: f.horizon, team: f.team, asOf: RS.today(), nowConf: 75, nextConf: 50, laterConf: 25, capacityUnit: 'sprint-weeks' });
    RS.open(ws, 'local');
    RS.save();
    return ws;
  }

  async function fromFiles(files) {
    const ws = RS.blankWorkspace({ asOf: RS.today(), nowConf: 75, nextConf: 50, laterConf: 25 });
    RS.busy(true, 'Reading your files…');
    try {
      const rep = await RS.importFiles(ws, files);
      if (rep.workspace) { RS.open(RS.normalize(rep.workspace), 'local'); RS.cur.ws.id = RS.uid('w'); RS.save(); toast('Roadmap file opened', 'ok'); RS.go('roadmap'); return; }
      if (!ws.inputs.context.owner && RS.settings.me.name) ws.inputs.context.owner = RS.settings.me.name;
      RS.open(ws, 'local');
      RS.save();
      showReport(rep);
      RS.go('inputs');
    } finally { RS.busy(false); }
  }

  async function fromSample(k) {
    const s = SAMPLES.find((x) => x.k === k);
    const ws = RS.blankWorkspace({ asOf: RS.today() });
    RS.busy(true, 'Loading ' + s.title + ' inputs…');
    try {
      const rep = await RS.importUrl(ws, s.file, s.file.split('/').pop());
      RS.open(ws, 'local');
      RS.save();
      showReport(rep);
      RS.go('inputs');
    } catch (e) { toast(e.message, 'err'); } finally { RS.busy(false); }
  }

  function showReport(rep) {
    const warn = rep.warnings.length ? `<details style="margin-top:8px"><summary>${rep.warnings.length} note(s)</summary><ul class="small">${rep.warnings.map((w) => `<li>${esc(w)}</li>`).join('')}</ul></details>` : '';
    modal('Inputs imported', `<p>${esc(RS.reportText(rep))}</p><p class="small muted">Check the checklist on the left: green is complete, amber is partial, grey is missing.</p>${warn}`, [{ label: 'Review inputs', kind: 'primary', value: 'ok' }]);
  }

  RS.bindHome = function (root) {
    root.addEventListener('click', async (e) => {
      const b = e.target.closest('[data-act]');
      if (!b) return;
      const a = b.dataset.act;
      if (a === 'new') { e.preventDefault(); const ws = await newRoadmapDialog(); if (ws) RS.go('inputs/context'); }
      if (a === 'sample') fromSample(b.dataset.k);
      if (a === 'openidx') { e.preventDefault(); RS.openFromIndex(b.dataset.id); }
      if (a === 'forget') {
        const r = await modal('Remove from this list?', '<p>This removes the roadmap from this browser\'s list. A roadmap in the team space stays there; you can open it again with its link.</p>', [{ label: 'Cancel', value: 'cancel' }, { label: 'Remove', kind: 'primary', value: 'ok' }]);
        if (r.value === 'ok') { RS.forget(b.dataset.id); RS.render(); }
      }
      if (a === 'openlink') {
        const r = await modal('Open a shared roadmap', '<label class="f"><span>Paste the link you received</span><input name="link" required placeholder="https://…/?r=…#k=…"></label>', [{ label: 'Cancel', value: 'cancel' }, { label: 'Open', kind: 'primary', value: 'ok' }]);
        if (r.value === 'ok') {
          try { const u = new URL(r.form.link.trim()); const id = u.searchParams.get('r'); const key = new URLSearchParams(u.hash.slice(1)).get('k'); if (!id || !key) throw new Error('This link has no roadmap id or key.'); await RS.openShared(id, key); }
          catch (err) { toast(err.message, 'err'); }
        }
      }
    });
    const up = $('#homeUp', root);
    if (up) up.addEventListener('change', () => { if (up.files.length) fromFiles([...up.files]); });
  };
  RS.newRoadmapDialog = newRoadmapDialog;

  // ------------------------------------------------------------------ INPUTS
  function fieldHtml(cat, f, val, ro) {
    const id = `in_${cat}_${f.k}`;
    const common = `id="${id}" data-form="${cat}" data-k="${f.k}" ${ro ? 'disabled' : ''}`;
    let ctl;
    if (f.type === 'long') ctl = `<textarea ${common} rows="3" placeholder="${esc(f.ph || '')}">${esc(val)}</textarea>`;
    else if (f.type === 'sel') ctl = `<select ${common}>${f.opts.map((o) => `<option ${String(val) === o ? 'selected' : ''}>${esc(o)}</option>`).join('')}</select>`;
    else ctl = `<input ${common} ${f.type === 'num' ? 'type="number"' : ''} value="${esc(val)}" placeholder="${esc(f.ph || '')}">`;
    return `<label class="f" for="${id}"><span>${esc(f.label)} ${f.req ? '<i class="req">*</i>' : ''}</span>${ctl}</label>`;
  }

  function tableHtml(c, list, ro) {
    if (!list.length && ro) return '<p class="muted">Nothing here yet.</p>';
    const cell = (r, col) => {
      const v = r[col.k] ?? '';
      const a = `data-cat="${c.key}" data-row="${r._id}" data-k="${col.k}" ${ro ? 'disabled' : ''} aria-label="${esc(col.label)}"`;
      if (col.type === 'bool') return `<input type="checkbox" ${a} ${v ? 'checked' : ''}>`;
      if (col.type === 'sel') return `<select ${a}>${col.opts.map((o) => `<option ${String(v) === o ? 'selected' : ''}>${esc(o)}</option>`).join('')}${v && !col.opts.includes(String(v)) ? `<option selected>${esc(v)}</option>` : ''}</select>`;
      if (['summary', 'description', 'detail', 'effect', 'profile', 'job', 'frustration', 'notes', 'pain', 'opportunity', 'gives', 'needs', 'quote', 'goal'].includes(col.k)) return `<textarea ${a}>${esc(v)}</textarea>`;
      return `<input ${col.type === 'num' ? 'type="number"' : ''} ${a} value="${esc(v)}">`;
    };
    return `<div class="tblwrap" style="max-height:62vh"><table class="t"><thead><tr>${c.cols.map((col) => `<th style="min-width:${col.w || 120}px">${esc(col.label)}</th>`).join('')}${ro ? '' : '<th></th>'}</tr></thead>
      <tbody>${list.map((r) => `<tr>${c.cols.map((col) => `<td>${cell(r, col)}</td>`).join('')}${ro ? '' : `<td><button class="btn ghost sm danger" data-act="delrow" data-cat="${c.key}" data-row="${r._id}" title="Delete row" aria-label="Delete row">×</button></td>`}</tr>`).join('')}</tbody></table></div>
      ${ro ? '' : `<div class="row" style="margin-top:8px"><button class="btn sm" data-act="addrow" data-cat="${c.key}">+ Add row</button><span class="small muted">${list.length} row(s). Changes save automatically.</span></div>`}`;
  }

  function docsHtml(ws, ro) {
    const d = ws.inputs.docs;
    const pr = ws.proposals;
    return `${ro ? '' : `<div class="drop" id="drop2">Drop documents here (.docx, .pdf, .txt, .md) or <label style="color:var(--blue);cursor:pointer;text-decoration:underline">browse<input type="file" id="docUp" multiple accept=".docx,.pdf,.txt,.md,.zip,.xlsx,.csv" hidden></label></div>`}
      <div style="margin-top:12px">${d.length ? d.map((x) => `<div class="card flat" style="margin-bottom:10px;padding:12px 14px">
        <div class="row between"><div><b>[${esc(x.ref)}] ${esc(x.name)}</b> <span class="small muted">${x.chars.toLocaleString()} characters · ${esc(x.type)}</span></div>
        <div class="row"><button class="btn sm" data-act="viewdoc" data-id="${x.id}">Read</button>${ro ? '' : `<button class="btn sm primary" data-act="extract" data-id="${x.id}">Extract inputs with AI</button><button class="btn ghost sm danger" data-act="deldoc" data-id="${x.id}">Remove</button>`}</div></div>
        ${pr['extract:' + x.id] ? RS.proposalHtml('extract', pr['extract:' + x.id], 'extract:' + x.id) : ''}</div>`).join('') : '<p class="muted">No documents yet. Interview notes, research summaries and meeting notes help the AI ground its suggestions.</p>'}</div>`;
  }

  RS.viewInputs = function (sub) {
    const ws = RS.cur.ws;
    const ro = RS.cur.role !== 'owner';
    const comp = RS.completeness(ws);
    const cat = RS.CATS.find((c) => c.key === sub) || RS.CATS[0];
    const v = ws.inputs[cat.key];
    let body = '';
    if (cat.type === 'form') body = `<div class="${cat.key === 'context' ? 'grid3' : 'grid2'}">${cat.fields.map((f) => `<div style="${f.type === 'long' ? 'grid-column:1/-1' : ''}">${fieldHtml(cat.key, f, v[f.k] ?? '', ro)}</div>`).join('')}</div>`;
    else if (cat.type === 'docs') body = docsHtml(ws, ro);
    else body = tableHtml(cat, v, ro);
    const idx = RS.CATS.indexOf(cat);
    const nextCat = RS.CATS[idx + 1];
    return `
    <div class="row between" style="margin-bottom:14px">
      <div><h1>1 · Inputs</h1><p class="muted" style="margin:0">Everything the roadmap rests on. Fill what you can; the AI will tell you what is missing.</p></div>
      <div style="min-width:260px"><div class="row between small"><b>Input completeness</b><b>${comp._pct}%</b></div><div class="progress"><div style="width:${comp._pct}%"></div></div></div>
    </div>
    ${ro ? '<div class="note">You are viewing the inputs. Only the roadmap owner can change them; use comments on the roadmap to suggest changes.</div>' : `
    <div class="drop" id="drop1" style="margin-bottom:14px"><b>Upload inputs</b> — drop an input pack (.zip), a workbook (.xlsx), CSVs or documents here, or <label style="color:var(--blue);cursor:pointer;text-decoration:underline">browse<input type="file" id="inUp" multiple accept=".zip,.xlsx,.xls,.csv,.docx,.pdf,.txt,.md,.json" hidden></label>.
      <span class="small">Sheets are matched by name (Context, Goals, Personas, Stakeholders, Evidence, Ideas, Journey, BMC, Drivers, Financial, Platform, Risks).</span>
      <div class="row" style="justify-content:center;margin-top:8px"><a class="btn sm" href="samples/Roadmap_Input_Template.xlsx" download>Blank template</a><a class="btn sm" href="samples/Roadmap_Input_Checklist.docx" download>Checklist</a></div></div>`}
    <div class="split">
      <nav class="side" aria-label="Input checklist">${RS.CATS.map((c) => `<button class="${c.key === cat.key ? 'on' : ''}" data-go="inputs/${c.key}"><span class="dot ${comp[c.key].st}"></span><span><span class="lbl">${esc(c.label)}${c.required ? ' *' : ''}</span><span class="nt">${esc(comp[c.key].note)}</span></span></button>`).join('')}
        <div class="small muted" style="padding:8px 10px">* needed for a complete roadmap</div></nav>
      <section class="card" style="margin:0">
        <div class="row between"><h2 style="margin:0">${esc(cat.label)}</h2><span class="badge ${comp[cat.key].st === 'done' ? 'green' : comp[cat.key].st === 'partial' ? 'amber' : 'grey'}">${esc(comp[cat.key].note)}</span></div>
        <p class="muted small" style="margin:.3em 0 .2em">${esc(cat.why)}</p>
        <p class="small" style="margin:0 0 12px"><b>Feeds:</b> ${esc(cat.feeds)}</p>
        ${body}
        <div class="row between" style="margin-top:16px">
          <span></span>
          ${nextCat ? `<button class="btn" data-go="inputs/${nextCat.key}">Next: ${esc(nextCat.label)} →</button>` : `<button class="btn primary" data-go="build">Continue to Build with AI →</button>`}
        </div>
      </section>
    </div>`;
  };

  RS.bindInputs = function (root) {
    const ws = RS.cur.ws;
    const saveSoon = RS.debounce(() => RS.save(), 500);
    const refreshSide = RS.debounce(() => {
      const comp = RS.completeness(ws);
      $$('.side button[data-go^="inputs/"]', root).forEach((b) => { const k = b.dataset.go.split('/')[1]; const c = comp[k]; if (!c) return; $('.dot', b).className = 'dot ' + c.st; $('.nt', b).textContent = c.note; });
    }, 300);
    root.addEventListener('input', (e) => {
      const el = e.target;
      if (el.dataset.form) { const f = RS.CATS.find((c) => c.key === el.dataset.form).fields.find((x) => x.k === el.dataset.k); ws.inputs[el.dataset.form][el.dataset.k] = f && f.type === 'num' ? (el.value === '' ? '' : Number(el.value)) : el.value; saveSoon(); refreshSide(); }
      if (el.dataset.cat && el.dataset.row) {
        const row = ws.inputs[el.dataset.cat].find((r) => r._id === el.dataset.row);
        if (!row) return;
        const col = RS.CATS.find((c) => c.key === el.dataset.cat).cols.find((x) => x.k === el.dataset.k);
        row[el.dataset.k] = el.type === 'checkbox' ? el.checked : col && col.type === 'num' ? (el.value === '' ? '' : Number(el.value)) : el.value;
        saveSoon(); refreshSide();
      }
    });
    root.addEventListener('change', (e) => { if (e.target.type === 'checkbox' || e.target.tagName === 'SELECT') e.target.dispatchEvent(new Event('input', { bubbles: true })); });
    root.addEventListener('click', async (e) => {
      const b = e.target.closest('[data-act]');
      if (!b) return;
      const a = b.dataset.act;
      if (a === 'addrow') { ws.inputs[b.dataset.cat].push({ _id: RS.uid('r') }); RS.normalize(ws); RS.save(); RS.render(); setTimeout(() => { const ins = $$('tbody tr:last-child input, tbody tr:last-child textarea', root); if (ins[0]) ins[0].focus(); }, 30); }
      if (a === 'delrow') { const list = ws.inputs[b.dataset.cat]; const i = list.findIndex((r) => r._id === b.dataset.row); if (i >= 0) { list.splice(i, 1); RS.save(); RS.render(); } }
      if (a === 'viewdoc') { const d = ws.inputs.docs.find((x) => x.id === b.dataset.id); modal(`[${d.ref}] ${d.name}`, `<pre class="raw" style="max-height:65vh">${esc(d.text)}</pre>`, [{ label: 'Close', kind: 'primary', value: 'ok' }], { wide: true }); }
      if (a === 'deldoc') { const r = await modal('Remove document?', '<p>The text is removed from this roadmap\'s inputs. Inputs already extracted from it stay.</p>', [{ label: 'Cancel', value: 'cancel' }, { label: 'Remove', kind: 'primary', value: 'ok' }]); if (r.value === 'ok') { ws.inputs.docs = ws.inputs.docs.filter((x) => x.id !== b.dataset.id); delete ws.proposals['extract:' + b.dataset.id]; RS.normalize(ws); RS.save(); RS.render(); } }
      if (a === 'extract') {
        if (!RS.aiReady()) { toast('Add an AI key in Settings first.', 'err'); RS.go('settings'); return; }
        const d = ws.inputs.docs.find((x) => x.id === b.dataset.id);
        RS.btnBusy(b, true, 'Reading…');
        try { ws.proposals['extract:' + d.id] = await RS.generate('extract', ws, 'ai', d); RS.save(); RS.render(); toast('Suggestions ready: tick what is right, then add.', 'ok'); }
        catch (err) { RS.btnBusy(b, false); RS.aiError(err); }
      }
    });
    const handleUp = async (files) => {
      if (!files.length) return;
      RS.busy(true, 'Reading your files…');
      try {
        const rep = await RS.importFiles(ws, files);
        if (rep.workspace) { toast('That is a saved roadmap file. Open it from the Home page instead.', 'err'); return; }
        RS.save(); RS.render(); showReport(rep);
      } finally { RS.busy(false); }
    };
    ['inUp', 'docUp'].forEach((id) => { const el = $('#' + id, root); if (el) el.addEventListener('change', () => handleUp([...el.files])); });
    ['drop1', 'drop2'].forEach((id) => {
      const z = $('#' + id, root);
      if (!z) return;
      z.addEventListener('dragover', (e) => { e.preventDefault(); z.classList.add('over'); });
      z.addEventListener('dragleave', () => z.classList.remove('over'));
      z.addEventListener('drop', (e) => { e.preventDefault(); z.classList.remove('over'); handleUp([...e.dataTransfer.files]); });
    });
    RS.bindProposals(root);
  };
})();
