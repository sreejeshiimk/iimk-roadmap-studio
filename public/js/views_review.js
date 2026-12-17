/* IIM Kozhikode Roadmap Studio - Review and share, Settings, Help */
(function () {
  const RS = (globalThis.RS = globalThis.RS || {});
  const { esc, $, $$, toast, modal, norm } = RS;

  const STANCE = { agree: ['Agree', 'green'], 'agree-with-comments': ['Agree with comments', 'amber'], disagree: ['Disagree', 'red'] };

  RS.commentHtml = function (c, all) {
    const own = RS.cur.role === 'owner';
    const replies = (all || []).filter((x) => x.parentId === c.id);
    return `<div class="cm ${c.status === 'resolved' ? 'resolved' : ''}"><div class="h"><span><b>${esc(c.author)}</b> · ${esc(RS.fmtTime(c.at))}</span><span>${c.status === 'resolved' ? '<span class="badge green">Resolved</span>' : ''}</span></div>
      ${c.target ? `<div class="tg">On: ${esc(c.target.label || c.target.type)}</div>` : ''}<div class="tx">${esc(c.text)}</div>
      <div class="row">${RS.cur.role !== 'viewer' ? `<button class="btn ghost sm" data-act="reply" data-cid="${c.id}" data-type="${esc(c.target && c.target.type || '')}" data-id="${esc(c.target && c.target.id || '')}" data-label="${esc(c.target && c.target.label || '')}">Reply</button>` : ''}
      ${own ? (c.status === 'resolved' ? `<button class="btn ghost sm" data-act="reopen" data-cid="${c.id}">Reopen</button>` : `<button class="btn ghost sm" data-act="resolve" data-cid="${c.id}">Resolve</button>`) : ''}</div>
      ${replies.map((r) => `<div class="cm reply"><div class="h"><span><b>${esc(r.author)}</b> · ${esc(RS.fmtTime(r.at))}</span></div><div class="tx">${esc(r.text)}</div></div>`).join('')}</div>`;
  };

  RS.suggestionHtml = function (s) {
    const own = RS.cur.role === 'owner';
    const fl = (RS.FIELDS[s.target && s.target.type] || []).find((x) => x[0] === s.field);
    return `<div class="cm"><div class="h"><span><b>${esc(s.author)}</b> suggests a change · ${esc(RS.fmtTime(s.at))}</span><span class="badge ${s.status === 'accepted' ? 'green' : s.status === 'rejected' ? 'red' : 'amber'}">${esc(s.status)}</span></div>
      <div class="tg">On: ${esc(s.target ? s.target.label : '')} — ${esc(fl ? fl[1] : s.field)}</div>
      <div class="diff"><div class="a"><span class="tiny"><b>Now</b></span><br>${esc(s.current || '—')}</div><div class="b"><span class="tiny"><b>Proposed</b></span><br>${esc(s.proposed)}</div></div>
      <div class="small"><b>Reason:</b> ${esc(s.reason)}</div>
      ${s.note ? `<div class="small muted">Owner's note: ${esc(s.note)}</div>` : ''}
      ${own && s.status === 'pending' ? `<div class="row end" style="margin-top:6px"><button class="btn sm" data-act="reject" data-sid="${s.id}">Reject…</button><button class="btn primary sm" data-act="accept" data-sid="${s.id}">Accept and apply</button></div>` : ''}</div>`;
  };

  const applySuggestion = (s) => RS.applySuggestion(RS.cur.ws, s, RS.me());

  RS.talkAction = async function (b) {
    const a = b.dataset.act;
    try {
      if (a === 'reply') {
        const r = await modal('Reply', '<label class="f"><span>Your reply as ' + esc(RS.me()) + '</span><textarea name="t" rows="3" required></textarea></label>', [{ label: 'Cancel', value: 'cancel' }, { label: 'Post reply', kind: 'primary', value: 'ok' }]);
        if (r.value !== 'ok') return;
        const res = await RS.cloud.comment({ type: b.dataset.type, id: b.dataset.id, label: b.dataset.label }, r.form.t, b.dataset.cid);
        RS.cur.shared.comments.push(res.comment);
      }
      if (a === 'resolve' || a === 'reopen') {
        await RS.cloud.resolve(b.dataset.cid, a === 'reopen');
        const c = RS.cur.shared.comments.find((x) => x.id === b.dataset.cid); if (c) c.status = a === 'reopen' ? 'open' : 'resolved';
      }
      if (a === 'accept') {
        const s = RS.cur.shared.suggestions.find((x) => x.id === b.dataset.sid);
        applySuggestion(s);
        RS.save('now');
        await RS.cloud.decide(s.id, 'accepted', '');
        s.status = 'accepted';
        toast('Suggestion applied to the roadmap', 'ok');
      }
      if (a === 'reject') {
        const r = await modal('Reject suggestion', '<label class="f"><span>Tell the person why (they will see this)</span><textarea name="n" rows="3" required></textarea></label>', [{ label: 'Cancel', value: 'cancel' }, { label: 'Reject', kind: 'primary', value: 'ok' }]);
        if (r.value !== 'ok') return;
        await RS.cloud.decide(b.dataset.sid, 'rejected', r.form.n);
        const s = RS.cur.shared.suggestions.find((x) => x.id === b.dataset.sid); s.status = 'rejected'; s.note = r.form.n;
      }
      RS.render();
    } catch (err) { toast(err.message, 'err'); }
  };

  function link(kind) {
    const c = RS.cur;
    const e = RS.index().find((x) => x.id === c.cloudId) || {};
    const key = kind === 'owner' ? c.key : kind === 'team' ? (c.keys && c.keys.team) || e.teamKey : (c.keys && c.keys.view) || e.viewKey;
    return key ? `${location.origin}${location.pathname}?r=${c.cloudId}#k=${key}` : '';
  }


  // ------------------------------------------------------------------ people and AI connections
  const ACCESS = { owner: 'Co-owner (can edit)', team: 'Team member', viewer: 'Viewer (read only)' };
  const idxEntry = () => RS.index().find((x) => x.id === RS.cur.cloudId) || { id: RS.cur.cloudId };
  const memberKey = (mid) => (idxEntry().memberKeys || {})[mid] || '';
  function keepMemberKey(mid, key) {
    const e = idxEntry();
    const mk = Object.assign({}, e.memberKeys || {});
    if (key) mk[mid] = key; else delete mk[mid];
    RS.upsertIndex(Object.assign({}, e, { memberKeys: mk }));
  }
  const defaultAccess = (s) => ({ owner: 'owner', team: 'team', viewer: 'viewer' }[RS.norm(s && s.appRole)] || 'team');
  const ago = (iso) => {
    if (!iso) return '';
    const m = Math.round((Date.now() - Date.parse(iso)) / 60000);
    if (m < 2) return 'just now';
    if (m < 60) return m + ' min ago';
    if (m < 48 * 60) return Math.round(m / 60) + ' h ago';
    return RS.fmtDate(iso);
  };

  // How to connect an AI assistant: the same steps everywhere in the app
  RS.aiSetupHtml = function (url, role, opts) {
    opts = opts || {};
    const tries = {
      owner: ['What is waiting for me on this roadmap?', 'Draft the themes step from the evidence and send it to the studio for my approval.', 'Who has not signed off yet? Plan my one-on-ones.'],
      team: ['Summarise this roadmap for my team and tell me what affects us.', 'Check the Now features against the evidence. What is weak?', 'Help me write a comment on the feature I disagree with, then post it after I approve.'],
      viewer: ['Summarise this roadmap in five bullet points.', 'What will customers get in Now and Next?'],
    }[role] || [];
    return `${opts.intro === false ? '' : `<p class="small">Connect your AI assistant (Claude, ChatGPT or any app that supports MCP connectors) to this roadmap. It reads the roadmap with <b>your access</b>${role === 'viewer' ? ' (the read-only audience view)' : role === 'owner' ? ', can send drafts that wait for your approval in Build with AI, and can answer comments and suggestions when you tell it to' : ', and can post comments, suggestions and your sign-off in your name, after you approve each one'}.</p>`}
      <label class="f"><span>Your connector address. Keep it private: anyone with it has your access.</span><div class="linkbox"><input readonly value="${esc(url)}" onclick="this.select()"><button class="btn sm" type="button" data-copy="${esc(url)}">Copy</button></div></label>
      ${opts.shared && role !== 'owner' ? '<div class="note small">This is a shared link, so it is not tied to your name: your assistant will ask for your name when it posts. Ask the roadmap owner for a personal link.</div>' : ''}
      <details class="small" ${opts.open ? 'open' : ''}><summary><b>How to add it</b></summary><ul style="margin:6px 0 0;padding-left:18px">
        <li><b>Claude</b> (web, desktop or mobile): open <i>Customize</i> (or <i>Settings</i>) → <i>Connectors</i> → <i>Add custom connector</i>. Name it "IIMK Roadmap", paste the address, leave the OAuth fields empty and press Add, then <i>Connect</i>. A page "Connect your AI assistant?" opens: check the roadmap and your role, and press <i>Allow</i>. In a chat, switch the connector on from the tools menu.</li>
        <li><b>ChatGPT</b>: turn on <i>Developer mode</i> in the apps (connectors) settings, then create an app for a custom MCP server with this address and <i>No authentication</i>. Add it to a chat from the + menu. Plans and menu names vary; see OpenAI's help on developer mode.</li>
        <li><b>Claude Code</b>: <code>claude mcp add --transport http iimk-roadmap ${esc(url)}</code></li>
        <li><b>Cursor, VS Code and other MCP apps</b>: add a remote MCP server (Streamable HTTP) with this URL. No headers are needed; if the app asks you to sign in, press <i>Allow</i> on the page that opens.</li>
        <li class="small muted">Shorter address: <code>${esc(location.origin)}/mcp</code> also works. When you connect, the page that opens asks you to paste the address above, once.</li></ul></details>
      ${tries.length ? `<p class="small" style="margin:8px 0 0"><b>Then try:</b> ${tries.map((t) => `“${esc(t)}”`).join(' · ')}</p>` : ''}`;
  };

  RS.openAiSetup = function () {
    const c = RS.cur;
    if (!c || c.mode !== 'cloud') return toast('AI assistants connect to roadmaps in the team space. Move this roadmap to the team space first (Review and share).', 'err');
    return modal('Connect your AI assistant', RS.aiSetupHtml(RS.mcpLink(c.key), c.role, { shared: !(c.me && c.me.personal), open: true }), [{ label: 'Close', kind: 'primary', value: 'ok' }], { wide: true });
  };

  function inviteText(m, web, mcp) {
    const ws = RS.cur.ws, t = RS.titleOf(ws);
    const first = String(m.name).split(/\s+/)[0];
    const view = m.role === 'viewer';
    return `Hello ${first},\n\n${view ? `Here is the product roadmap "${t}" for your information.` : `I am preparing the product roadmap "${t}" and would like your review${m.team ? ' from the ' + m.team + ' side' : ''}.`}\n\n1. Open the roadmap with your personal link (please do not forward it):\n${web}\n\n${view ? '2. It opens a read-only view prepared for you.' : `2. Read it, comment on anything unclear, suggest specific changes with a reason, and record your sign-off (agree, agree with comments, or disagree) under "Review and share".`}\n\n3. Optional: connect your AI assistant. In any AI app that supports MCP connectors (for example in Claude: Connectors → Add custom connector), add this address:\n${mcp}\n${view ? 'Your assistant can then read and summarise the roadmap for you.' : 'Your assistant can then summarise the roadmap, check it against the evidence and help you prepare comments. It posts only in your name, and only what you approve.'}\n\n${view ? '' : 'I will follow up with you one-on-one before we approve the baseline.\n\n'}Thanks,\n${RS.me()}`;
  }

  async function showMemberLinks(m, key) {
    const web = RS.webLink(key), mcp = RS.mcpLink(key);
    const s = RS.cur.ws.inputs.stakeholders.find((x) => RS.norm(x.name) === RS.norm(m.name)) || {};
    const email = m.email || s.email || '';
    const self = RS.norm(m.name) === RS.norm(RS.me());
    const r = await modal(self ? 'Your personal links' : 'Personal links for ' + m.name, `
      <p class="small">${esc(ACCESS[m.role])}. ${self ? 'Use the connector address in your own AI assistant.' : 'Send these to ' + esc(m.name) + ' only. Their comments, suggestions and sign-off will carry their name.'}</p>
      <label class="f"><span>Web link</span><div class="linkbox"><input readonly value="${esc(web)}" onclick="this.select()"><button class="btn sm" type="button" data-copy="${esc(web)}">Copy</button></div></label>
      <label class="f"><span>AI assistant connector (MCP)</span><div class="linkbox"><input readonly value="${esc(mcp)}" onclick="this.select()"><button class="btn sm" type="button" data-copy="${esc(mcp)}">Copy</button></div></label>
      ${self ? RS.aiSetupHtml(mcp, m.role, { intro: false }) : `<label class="f"><span>Invitation (edit before sending)</span><textarea name="body" rows="12">${esc(inviteText(m, web, mcp))}</textarea></label><input type="hidden" name="to" value="${esc(email)}">`}`,
      self ? [{ label: 'Close', kind: 'primary', value: 'ok' }] : [{ label: 'Copy invitation', value: 'copy' }, { label: email ? 'Email ' + email : 'Open in email app', kind: 'primary', value: 'mail' }], { wide: true });
    if (r.value === 'copy') return RS.copyText(r.form.body);
    if (r.value === 'mail') location.href = `mailto:${encodeURIComponent(r.form.to || '')}?subject=${encodeURIComponent('Please review: ' + RS.titleOf(RS.cur.ws) + ' roadmap')}&body=${encodeURIComponent(r.form.body)}`;
  }
  document.addEventListener('click', (e) => { const b = e.target.closest('[data-copy]'); if (b) { e.preventDefault(); e.stopPropagation(); RS.copyText(b.dataset.copy); } }, true);

  function peopleCard() {
    const c = RS.cur, ws = c.ws, S = c.shared;
    const members = S.members || [];
    const stake = ws.inputs.stakeholders.filter((s) => String(s.name || '').trim());
    const rows = stake.map((s) => ({ s, m: members.find((m) => RS.norm(m.name) === RS.norm(s.name)) }));
    members.filter((m) => !stake.some((s) => RS.norm(s.name) === RS.norm(m.name))).forEach((m) => rows.push({ s: null, m }));
    const so = (name) => S.signoffs.find((x) => RS.norm(x.name) === RS.norm(name));
    const STAN = { agree: ['Agree', 'green'], 'agree-with-comments': ['Agree with comments', 'amber'], disagree: ['Disagree', 'red'] };
    const row = ({ s, m }) => {
      const name = m ? m.name : s.name;
      const self = RS.norm(name) === RS.norm(RS.me()) || (s && RS.norm(s.name) === RS.norm(ws.inputs.context.owner));
      const st = so(name);
      const status = !m ? '<span class="muted small">No personal link yet</span>'
        : `${m.lastSeen ? `<span class="small">Active ${esc(ago(m.lastSeen))} ${m.lastVia === 'mcp' ? 'via AI assistant' : 'in the web app'}</span>` : '<span class="small muted">Link not opened yet</span>'}${m.aiConnectedAt ? ' <span class="badge teal" title="Connected an AI assistant">AI assistant</span>' : ''}`;
      const acts = !m
        ? `<select data-pplrole="${esc(name)}" style="width:auto">${Object.entries(ACCESS).map(([k, l]) => `<option value="${k}" ${k === (self ? 'owner' : defaultAccess(s)) ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select><button class="btn sm primary" data-act="pplGive" data-name="${esc(name)}">${self ? 'Create my links' : 'Give access'}</button>`
        : `${memberKey(m.id) ? `<button class="btn sm" data-act="pplLinks" data-mid="${m.id}">Links${self ? '' : ' and invitation'}</button>` : ''}<button class="btn ghost sm" data-act="pplRekey" data-mid="${m.id}" title="The old link stops working">New link</button><button class="btn ghost sm danger" data-act="pplRevoke" data-mid="${m.id}">Remove</button>`;
      return `<tr><td><b>${esc(name)}</b>${self ? ' <span class="badge">You</span>' : ''}${s && s.role ? `<div class="tiny muted">${esc(s.role)}</div>` : ''}</td><td class="small">${esc((s && s.team) || (m && m.team) || '')}</td>
        <td class="small">${m ? esc(ACCESS[m.role]) : ''}</td><td>${status}</td><td>${st ? `<span class="badge ${STAN[st.stance][1]}">${STAN[st.stance][0]}</span>` : `<span class="muted small">${self ? 'Roadmap owner' : (m ? m.role === 'viewer' : defaultAccess(s) === 'viewer') ? 'Not needed (viewer)' : 'Not yet'}</span>`}</td><td><div class="row" style="flex-wrap:nowrap">${acts}</div></td></tr>`;
    };
    const missing = rows.filter((x) => !x.m && !(x.s && RS.norm(x.s.name) === RS.norm(ws.inputs.context.owner)) && !(x.s && RS.norm(x.s.name) === RS.norm(RS.me()))).length;
    return `<div class="card"><h2>People and AI connections</h2>
      <p class="small muted">Give each stakeholder a personal link. Their comments, suggestions and sign-off carry their own name, you see when they were last active, and they can connect their own AI assistant (Claude, ChatGPT or any app that supports MCP connectors) with the same access. A personal link replaces the shared team link for that person.</p>
      ${rows.length ? `<div class="tblwrap"><table class="t read"><thead><tr><th>Person</th><th>Team</th><th>Access</th><th>Activity</th><th>Sign-off</th><th></th></tr></thead><tbody>${rows.map(row).join('')}</tbody></table></div>` : '<p class="muted">Add stakeholders under Inputs → Stakeholders and team, or add a person here.</p>'}
      <div class="row" style="margin-top:10px">${missing ? `<button class="btn sm" data-act="pplAll">Give links to the ${missing} stakeholder(s) without one</button>` : ''}<button class="btn ghost sm" data-act="pplAdd">+ Someone not in the list</button></div>
      <p class="tiny muted" style="margin:8px 0 0">Links are shown in full only in this browser. In another browser, use "New link" to make a fresh one (the old one stops working).</p></div>`;
  }

  async function giveAccess(name, role, quiet) {
    const s = RS.cur.ws.inputs.stakeholders.find((x) => RS.norm(x.name) === RS.norm(name)) || {};
    const r = await RS.cloud.memberCreate(name, s.email || '', s.team || '', role);
    keepMemberKey(r.member.id, r.key);
    RS.cur.shared.members = (RS.cur.shared.members || []).concat(r.member);
    if (!quiet) { RS.render(); await showMemberLinks(r.member, r.key); }
    return r;
  }

  async function peopleAction(a, b) {
    const c = RS.cur;
    const find = (mid) => (c.shared.members || []).find((m) => m.id === mid);
    if (a === 'pplGive') {
      const sel = document.querySelector(`[data-pplrole="${CSS.escape(b.dataset.name)}"]`);
      RS.btnBusy(b, true, 'Creating…');
      try { await giveAccess(b.dataset.name, sel ? sel.value : 'team'); } finally { RS.btnBusy(b, false); }
      return;
    }
    if (a === 'pplAdd') {
      const r = await modal('Give someone personal access', `<div class="grid2"><label class="f"><span>Name</span><input name="name" required></label><label class="f"><span>Email</span><input name="email" type="email"></label><label class="f"><span>Team</span><input name="team"></label><label class="f"><span>Access</span><select name="role">${Object.entries(ACCESS).map(([k, l]) => `<option value="${k}" ${k === 'team' ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select></label></div><p class="small muted">Tip: add key people to Inputs → Stakeholders and team as well, so the sign-off table and the AI know what they need.</p>`, [{ label: 'Cancel', value: 'cancel' }, { label: 'Create links', kind: 'primary', value: 'ok' }]);
      if (r.value !== 'ok') return;
      const res = await RS.cloud.memberCreate(r.form.name.trim(), r.form.email.trim(), r.form.team.trim(), r.form.role);
      keepMemberKey(res.member.id, res.key);
      c.shared.members = (c.shared.members || []).concat(res.member);
      RS.render(); return showMemberLinks(res.member, res.key);
    }
    if (a === 'pplAll') {
      const ws = c.ws;
      const todo = ws.inputs.stakeholders.filter((s) => String(s.name || '').trim() && !(c.shared.members || []).some((m) => RS.norm(m.name) === RS.norm(s.name)) && RS.norm(s.name) !== RS.norm(ws.inputs.context.owner) && RS.norm(s.name) !== RS.norm(RS.me()));
      const ok = await modal('Give personal links', `<p>Create personal links for ${todo.length} stakeholder(s), with the access in their row (from the Access column of your stakeholder list):</p><ul class="small">${todo.map((s) => `<li>${esc(s.name)}: ${esc(ACCESS[defaultAccess(s)])}</li>`).join('')}</ul><p class="small muted">Nothing is sent. You then send each invitation yourself.</p>`, [{ label: 'Cancel', value: 'cancel' }, { label: 'Create links', kind: 'primary', value: 'ok' }]);
      if (ok.value !== 'ok') return;
      RS.busy(true, 'Creating personal links…');
      const made = [];
      try { for (const s of todo) made.push(await giveAccess(s.name, defaultAccess(s), true)); }
      finally { RS.busy(false); }
      RS.render();
      return modal('Personal links ready', `<p>Send each person their invitation. Each opens with their personal links and your message.</p>${made.map((x) => `<div class="row between" style="border-bottom:1px solid #eef1f5;padding:6px 0"><span><b>${esc(x.member.name)}</b> · ${esc(ACCESS[x.member.role])}</span><button class="btn sm primary" data-act="pplLinksGo" data-mid="${x.member.id}">Invitation</button></div>`).join('')}`, [{ label: 'Done', kind: 'primary', value: 'ok' }], { wide: true });
    }
    if (a === 'pplLinks' || a === 'pplLinksGo') {
      const m = find(b.dataset.mid);
      if (a === 'pplLinksGo') { const w = b.closest('.modal-wrap'); const x = w && w.querySelector('[data-v="__close"]'); if (x) x.click(); }
      return showMemberLinks(m, memberKey(m.id));
    }
    if (a === 'pplRekey') {
      const m = find(b.dataset.mid);
      const r = await modal('Make a new link for ' + m.name + '?', `<p>The old web link and the old AI connector address stop working at once. Send the new ones to ${esc(m.name)}.</p><label class="f"><span>Access</span><select name="role">${Object.entries(ACCESS).map(([k, l]) => `<option value="${k}" ${k === m.role ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select></label>`, [{ label: 'Cancel', value: 'cancel' }, { label: 'Make new link', kind: 'primary', value: 'ok' }]);
      if (r.value !== 'ok') return;
      const res = await RS.cloud.memberRekey(m.id, r.form.role);
      keepMemberKey(m.id, res.key);
      Object.assign(m, res.member);
      RS.render(); return showMemberLinks(m, res.key);
    }
    if (a === 'pplRevoke') {
      const m = find(b.dataset.mid);
      const r = await modal('Remove ' + m.name + '\'s access?', `<p>Their personal web link and their AI assistant connection stop working at once. Their comments, suggestions and sign-off stay on the record.</p>`, [{ label: 'Cancel', value: 'cancel' }, { label: 'Remove access', kind: 'primary', value: 'ok' }]);
      if (r.value !== 'ok') return;
      await RS.cloud.memberRevoke(m.id);
      keepMemberKey(m.id, '');
      c.shared.members = c.shared.members.filter((x) => x.id !== m.id);
      toast('Access removed', 'ok'); return RS.render();
    }
  }
  document.addEventListener('click', (e) => { const b = e.target.closest('[data-act="pplLinksGo"]'); if (b && RS.cur) peopleAction('pplLinksGo', b).catch((err) => toast(err.message, 'err')); });

  RS.viewReview = function () {
    const c = RS.cur, ws = c.ws, own = c.role === 'owner';
    const cloud = c.mode === 'cloud';
    const S = c.shared;
    const status = ws.meta.status || 'draft';
    const order = ['draft', 'review', 'baselined', 'published'];
    const labels = { draft: 'Draft', review: 'Shared for review', baselined: 'Baseline approved', published: 'Published to audiences' };
    const openC = S.comments.filter((x) => x.status === 'open' && !x.parentId);
    const pend = S.suggestions.filter((x) => x.status === 'pending');
    const versions = cloud ? S.versions : (ws.localVersions || []);
    const stakeholders = ws.inputs.stakeholders.filter((s) => s.name);
    const checks = RS.checks(ws);
    const crit = checks.filter((x) => x.sev === 'critical');
    const teamLink = cloud ? link('team') : '', viewLink = cloud ? link('view') : '';
    return `
    <div class="row between" style="margin-bottom:14px"><div><h1>4 · Review and share</h1><p class="muted" style="margin:0">How it works in real life: the owner drafts, the core team comments and suggests changes, the owner meets people one-on-one, revises, records sign-off, baselines version 1, then publishes a view for each audience. After that, every change is logged with its reason.</p></div></div>
    <div class="card">
      <h2>Where this roadmap is</h2>
      <div class="pipe">${order.map((k, i) => `<span class="${k === status ? 'on' : order.indexOf(status) > i ? 'done' : ''}">${i + 1}. ${labels[k]}</span>`).join('')}</div>
      ${own ? `<div class="row">
        ${status === 'draft' ? `<button class="btn primary" data-act="toReview">Share with the team for review</button>` : ''}
        ${status !== 'draft' ? `<button class="btn primary" data-act="baseline">${ws.meta.baselineVersion ? 'Approve a new baseline' : 'Approve baseline (version 1)'}</button>` : ''}
        ${ws.meta.baselineVersion ? `<button class="btn" data-act="publish">Publish to audiences</button>` : ''}
        <button class="btn" data-act="saveVersion">Save a version</button></div>
      ${crit.length ? `<div class="note warn" style="margin-top:10px"><b>${crit.length} critical issue(s)</b> from the rule checks (Build → Quality review). Fix them before you baseline.</div>` : ''}` : `<p class="small muted">The owner moves the roadmap through these stages. ${c.role === 'team' ? 'Your part: comment, suggest changes and record your sign-off below.' : ''}</p>`}
    </div>

    <div class="card">
      <h2>Team sharing</h2>
      ${!cloud ? (RS.server.storage
        ? `<p>This roadmap is saved in this browser only. Put it in the team space so your team can open it with a link, comment, suggest changes and sign off. You stay the only person who can edit it.</p>${own ? '<button class="btn primary" data-act="toCloud">Move to the team space</button>' : ''}`
        : `<div class="note warn"><b>Team sharing needs the site's server</b> (the Cloudflare Worker with its Durable Object storage), which is not available on this copy (for example, when the app is opened from a file). Deploy it as described in the README. Meanwhile, download the roadmap file and send it; the receiver opens it from the Home page.</div><button class="btn" data-act="exportJson">Download roadmap file (.json)</button>`)
      : `${own ? `<div class="grid2">
          <div><label class="f"><span>Team link — can read everything, comment, suggest changes and sign off</span><div class="linkbox"><input readonly value="${esc(teamLink)}" onclick="this.select()"><button class="btn sm" data-act="copy" data-v="${esc(teamLink)}">Copy</button></div></label>
            <div class="row"><button class="btn sm primary" data-act="emailTeam">Email the team</button><button class="btn ghost sm" data-act="rotate" data-w="team">Replace team link</button></div></div>
          <div><label class="f"><span>Viewer link — read-only roadmap, as <b>${esc(RS.AUDIENCES.find((a) => a.k === ws.viewerAudience).label)}</b></span><div class="linkbox"><input readonly value="${esc(viewLink)}" onclick="this.select()"><button class="btn sm" data-act="copy" data-v="${esc(viewLink)}">Copy</button></div></label>
            <div class="row"><select id="viewAud" style="width:auto">${RS.AUDIENCES.filter((a) => a.k !== 'full').map((a) => `<option value="${a.k}" ${a.k === ws.viewerAudience ? 'selected' : ''}>${esc(a.label)}</option>`).join('')}</select><button class="btn ghost sm" data-act="rotate" data-w="view">Replace viewer link</button></div></div></div>
          <details class="small" style="margin-top:8px"><summary>Your owner link (keep it private: it can edit the roadmap)</summary><div class="linkbox" style="margin-top:6px"><input readonly value="${esc(link('owner'))}" onclick="this.select()"><button class="btn sm" data-act="copy" data-v="${esc(link('owner'))}">Copy</button></div></details>`
        : `<p>You opened this roadmap as a <b>${c.role === 'team' ? 'team member' : 'viewer'}</b>.</p>`}
        <p class="small muted" style="margin-bottom:0">Updates from others appear automatically every 20 seconds. <button class="btn ghost sm" data-act="refresh">Refresh now</button></p>`}
    </div>

    ${cloud && own ? peopleCard() : ''}
    ${cloud ? `<div class="card"><h2>Your AI assistant</h2>${RS.aiSetupHtml(RS.mcpLink(c.key), c.role, { shared: !(c.me && c.me.personal) })}</div>` : ''}

    ${cloud && c.role !== 'viewer' ? `
    <div class="grid2">
      <div class="card"><h2>Comments <span class="badge">${openC.length} open</span></h2>
        ${S.comments.filter((x) => !x.parentId).slice().reverse().map((x) => RS.commentHtml(x, S.comments)).join('') || '<p class="muted">No comments yet. Team members comment from the roadmap (💬 buttons and feature cards).</p>'}
        <label class="f"><span>General comment as ${esc(RS.me())}</span><textarea id="gcText" rows="2"></textarea></label><div class="row end"><button class="btn sm primary" data-act="gcAdd">Post</button></div></div>
      <div class="card"><h2>Suggested changes <span class="badge amber">${pend.length} waiting</span></h2>
        ${S.suggestions.slice().reverse().map((s) => RS.suggestionHtml(s)).join('') || '<p class="muted">No suggestions yet. Team members suggest changes from a feature card or a 💬 button.</p>'}</div>
    </div>
    <div class="card"><h2>Sign-off</h2>
      <p class="small muted">Each stakeholder records where they stand on the current version. Disagreement is useful: talk to them one-on-one (GROW) before you baseline.</p>
      <table class="t read"><thead><tr><th>Stakeholder</th><th>Team</th><th>Stance</th><th>Note</th><th>When</th></tr></thead><tbody>
      ${stakeholders.map((p) => { const so = S.signoffs.find((x) => norm(x.name) === norm(p.name)); const mem = (S.members || []).find((x) => norm(x.name) === norm(p.name)); const isOwn = norm(p.name) === norm(ws.inputs.context.owner); const isView = mem ? mem.role === 'viewer' : norm(p.appRole) === 'viewer'; return `<tr><td>${esc(p.name)}</td><td>${esc(p.team || '')}</td><td>${so ? `<span class="badge ${STANCE[so.stance][1]}">${STANCE[so.stance][0]}</span>` : `<span class="muted small">${isOwn ? 'Roadmap owner' : isView ? 'Not needed (viewer)' : 'Not yet'}</span>`}</td><td class="small">${esc(so ? so.note : '')}</td><td class="small muted">${so ? esc(RS.fmtTime(so.at)) : ''}</td></tr>`; }).join('')}
      ${S.signoffs.filter((so) => !stakeholders.some((p) => norm(p.name) === norm(so.name))).map((so) => `<tr><td>${esc(so.name)}</td><td>${esc(so.role || '')}</td><td><span class="badge ${STANCE[so.stance][1]}">${STANCE[so.stance][0]}</span></td><td class="small">${esc(so.note)}</td><td class="small muted">${esc(RS.fmtTime(so.at))}</td></tr>`).join('')}</tbody></table>
      <div class="row" style="margin-top:10px"><span class="small">Record your stance as <b>${esc(RS.me())}</b>${(c.me && c.me.personal) || RS.settings.me.name ? '' : ' (set your name in Settings)'}:</span>
        <select id="soStance" style="width:auto"><option value="agree">Agree</option><option value="agree-with-comments">Agree with comments</option><option value="disagree">Disagree</option></select>
        <input id="soNote" placeholder="Short note (optional)" style="max-width:320px"><button class="btn sm primary" data-act="signoff">Record</button></div>
    </div>` : ''}

    <div class="grid2">
      <div class="card"><h2>Versions</h2>
        ${versions.length ? `<table class="t read"><thead><tr><th>#</th><th>Label</th><th>When</th><th>By</th><th></th></tr></thead><tbody>${versions.slice().reverse().map((v) => `<tr><td>${v.n}${v.baseline ? ' <span class="badge green">Baseline</span>' : ''}</td><td>${esc(v.label)}${v.note ? `<div class="tiny muted">${esc(v.note)}</div>` : ''}</td><td class="small">${esc(RS.fmtTime(v.at))}</td><td class="small">${esc(v.by || '')}</td><td><button class="btn ghost sm" data-act="viewVersion" data-n="${v.n}">View</button></td></tr>`).join('')}</tbody></table>` : '<p class="muted">No saved versions yet.</p>'}</div>
      <div class="card"><h2>Change log</h2>
        <p class="small muted">After the baseline, every timeframe change is logged with why, what and how it was communicated.</p>
        ${ws.changelog.length ? `<div class="tblwrap" style="max-height:300px"><table class="t read"><thead><tr><th>When</th><th>Category</th><th>What changed</th><th>Why</th><th>Lever</th><th>Communicated</th></tr></thead><tbody>${ws.changelog.map((x) => `<tr><td class="small">${esc(RS.fmtDate(x.at))}</td><td>${esc(x.category)}</td><td>${esc(x.what)}</td><td class="small">${esc(x.why)}</td><td class="small">${esc(x.lever || '')}</td><td class="small">${esc(x.communicated || '')}</td></tr>`).join('')}</tbody></table></div>` : '<p class="muted">No changes logged yet.</p>'}
        ${own ? '<button class="btn sm" data-act="addLog">+ Log a change by hand</button>' : ''}</div>
    </div>

    <div class="grid2">
      <div class="card"><h2>Export</h2><div class="row">
        <button class="btn" data-act="exportJson">Roadmap file (.json)</button><button class="btn" data-act="exportCsv">Feature list (.csv)</button>
        <button class="btn" data-act="exportOne">One-pager (.md)</button><button class="btn" data-act="goPrint">Print / PDF</button></div>
        <p class="small muted" style="margin-bottom:0">The .json file is a full backup (inputs and roadmap). Open it from the Home page to restore it.</p></div>
      ${cloud && c.role !== 'viewer' ? `<div class="card"><h2>Activity</h2><div style="max-height:260px;overflow:auto">${S.activity.map((x) => `<div class="small" style="padding:4px 0;border-bottom:1px solid #eef1f5"><b>${esc(x.who)}</b> ${esc(x.what)} <span class="muted">· ${esc(RS.fmtTime(x.at))}</span></div>`).join('') || '<p class="muted">No activity yet.</p>'}</div></div>` : ''}
    </div>`;
  };

  RS.bindReview = function (root) {
    const c = RS.cur, ws = c.ws;
    const va = $('#viewAud', root);
    if (va) va.addEventListener('change', () => { ws.viewerAudience = va.value; RS.save('now'); RS.render(); toast('Viewers will now see the ' + RS.AUDIENCES.find((a) => a.k === va.value).label + ' view', 'ok'); });
    root.addEventListener('click', async (e) => {
      const b = e.target.closest('[data-act]');
      if (!b) return;
      const a = b.dataset.act;
      try {
        if (['reply', 'resolve', 'reopen', 'accept', 'reject'].includes(a)) return RS.talkAction(b);
        if (['pplGive', 'pplAdd', 'pplAll', 'pplLinks', 'pplRekey', 'pplRevoke'].includes(a)) return await peopleAction(a, b);
        if (a === 'copy') return RS.copyText(b.dataset.v);
        if (a === 'refresh') { await RS.refreshShared(); RS.render(); return toast('Up to date', 'ok'); }
        if (a === 'toCloud' || (a === 'toReview' && c.mode === 'local' && RS.server.storage)) {
          RS.btnBusy(b, true, 'Moving…');
          await RS.createCloud(RS.me());
          if (a === 'toReview') { ws.meta.status = 'review'; }
          RS.save('now');
          setTimeout(() => RS.refreshShared().then(() => RS.render()).catch(() => {}), 1500);
          history.replaceState(null, '', location.pathname + '?r=' + c.cloudId + '#review');
          toast('The roadmap is in the team space. Share the team link.', 'ok');
          return RS.render();
        }
        if (a === 'toReview') {
          if (c.mode === 'local') {
            const r = await modal('Team space not available', '<p>Team sharing needs the site\'s server, which this copy of the app does not have. You can still mark the roadmap as in review and send the roadmap file to your team.</p>', [{ label: 'Cancel', value: 'cancel' }, { label: 'Mark as in review', kind: 'primary', value: 'ok' }]);
            if (r.value !== 'ok') return;
          }
          ws.meta.status = 'review'; RS.save('now'); return RS.render();
        }
        if (a === 'baseline' || a === 'saveVersion') {
          const isB = a === 'baseline';
          const openN = c.shared.comments.filter((x) => x.status === 'open').length, pendN = c.shared.suggestions.filter((x) => x.status === 'pending').length, dis = c.shared.signoffs.filter((x) => x.stance === 'disagree').length;
          const crit = RS.checks(ws).filter((x) => x.sev === 'critical').length;
          const warn = isB && (openN || pendN || dis || crit) ? `<div class="note warn">Before you baseline: ${[openN && openN + ' open comment(s)', pendN && pendN + ' pending suggestion(s)', dis && dis + ' stakeholder(s) disagree', crit && crit + ' critical rule issue(s)'].filter(Boolean).join(', ')}.</div>` : '';
          const n = (c.mode === 'cloud' ? c.shared.versions.length : (ws.localVersions || []).length) + 1;
          const r = await modal(isB ? 'Approve the baseline' : 'Save a version', `${warn}<label class="f"><span>Label</span><input name="label" required value="${isB ? 'Baseline v' + n : 'Version ' + n}"></label><label class="f"><span>Note (who approved, what changed)</span><textarea name="note" rows="2">${isB ? 'Approved by ' : ''}</textarea></label>`, [{ label: 'Cancel', value: 'cancel' }, { label: isB ? 'Approve baseline' : 'Save version', kind: 'primary', value: 'ok' }]);
          if (r.value !== 'ok') return;
          if (isB) { ws.meta.baselineVersion = n; ws.meta.status = 'baselined'; }
          if (c.mode === 'cloud') { RS.save('now'); await new Promise((res) => setTimeout(res, 400)); const v = await RS.cloud.version(r.form.label, r.form.note, isB); c.shared.versions = v.versions; }
          else { ws.localVersions = ws.localVersions || []; ws.localVersions.push({ n, label: r.form.label, note: r.form.note, at: new Date().toISOString(), by: RS.me(), baseline: isB, rm: JSON.parse(JSON.stringify(ws.rm)) }); RS.save(); }
          toast(isB ? 'Baseline approved. From now on, timeframe changes are logged.' : 'Version saved', 'ok');
          return RS.render();
        }
        if (a === 'publish') {
          ws.meta.status = 'published'; RS.save('now');
          const r = await modal('Published', `<p>Status set to <b>Published to audiences</b>. ${c.mode === 'cloud' ? 'Share the viewer link with each audience (choose the view first), and use the one-pager for email or slides.' : 'Use Print / PDF or the one-pager for each audience (choose the view on the Roadmap page first).'}</p><p class="small muted">Do not show feature names or dates to customers before Beta.</p>`, [{ label: 'OK', kind: 'primary', value: 'ok' }]);
          return RS.render();
        }
        if (a === 'rotate') {
          const r = await modal('Replace the link?', '<p>The old link stops working at once. Send the new link to the people who should still have access.</p>', [{ label: 'Cancel', value: 'cancel' }, { label: 'Replace', kind: 'primary', value: 'ok' }]);
          if (r.value !== 'ok') return;
          const res = await RS.cloud.rotate(b.dataset.w);
          c.keys = c.keys || {}; c.keys[b.dataset.w] = res.key;
          const e2 = RS.index().find((x) => x.id === c.cloudId) || {};
          RS.upsertIndex(Object.assign({}, e2, b.dataset.w === 'team' ? { teamKey: res.key } : { viewKey: res.key }));
          toast('New link ready', 'ok'); return RS.render();
        }
        if (a === 'emailTeam') {
          const to = ws.inputs.stakeholders.filter((s) => s.email && !/owner/i.test(s.appRole || '')).map((s) => s.email).join(',');
          const t = RS.titleOf(ws);
          const body = `Hello,\n\nPlease review the draft product roadmap "${t}".\n\nOpen it here: ${link('team')}\n\nWhat I need from you by ____:\n1. Read the roadmap (sections A, B and C).\n2. Comment on anything unclear (💬 buttons and feature cards).\n3. Suggest specific changes with a reason, where you disagree.\n4. Record your sign-off under "Review and share" (agree, agree with comments, or disagree).\n\nI will follow up with each of you one-on-one before we approve the baseline.\n\nThanks,\n${RS.me()}`;
          const r = await modal('Email the team', `<label class="f"><span>To</span><input name="to" value="${esc(to)}"></label><label class="f"><span>Subject</span><input name="sub" value="${esc('Please review: ' + t + ' roadmap')}"></label><label class="f"><span>Message</span><textarea name="body" rows="12">${esc(body)}</textarea></label><p class="small muted">Opens your email app with this message. Nothing is sent until you press Send there.</p>`, [{ label: 'Copy message', value: 'copy' }, { label: 'Open in email app', kind: 'primary', value: 'ok' }], { wide: true });
          if (r.value === 'copy') return RS.copyText(r.form.body);
          if (r.value === 'ok') location.href = `mailto:${encodeURIComponent(r.form.to).replace(/%2C/g, ',')}?subject=${encodeURIComponent(r.form.sub)}&body=${encodeURIComponent(r.form.body)}`;
          return;
        }
        if (a === 'gcAdd') { const t = $('#gcText', root).value.trim(); if (!t) return toast('Write a comment first.', 'err'); const res = await RS.cloud.comment({ type: 'roadmap', id: 'roadmap', label: 'Whole roadmap' }, t); c.shared.comments.push(res.comment); toast('Comment posted', 'ok'); return RS.render(); }
        if (a === 'signoff') {
          if (!(c.me && c.me.personal) && !RS.settings.me.name) { toast('Set your name in Settings first, so the owner knows who signed off.', 'err'); return RS.go('settings'); }
          const p = ws.inputs.stakeholders.find((s) => norm(s.name) === norm(RS.me()));
          await RS.cloud.signoff($('#soStance', root).value, $('#soNote', root).value, p ? p.team : '');
          await RS.refreshShared(); toast('Sign-off recorded', 'ok'); return RS.render();
        }
        if (a === 'viewVersion') {
          const n = Number(b.dataset.n);
          let rmv;
          if (c.mode === 'cloud') { const v = await RS.cloud.getVersion(n); rmv = v.doc.rm; } else rmv = (ws.localVersions.find((x) => x.n === n) || {}).rm;
          if (!rmv) return toast('Version not found', 'err');
          const rows = (rmv.features || []).filter((f) => ['now', 'next', 'later'].includes(f.bucket));
          const cur = ws.rm.features;
          const diff = rows.map((f) => { const now = cur.find((x) => x.code === f.code); return now && now.bucket !== f.bucket ? `<li>${esc(f.code)} ${esc(f.name)}: ${esc(RS.BNAME[f.bucket])} then → ${esc(RS.BNAME[now.bucket] || 'removed')} now</li>` : ''; }).join('');
          return modal('Version ' + n, `<p><b>Vision:</b> ${esc(rmv.vision)}</p><p><b>${rows.length}</b> features on that version: ${['now', 'next', 'later'].map((k) => RS.BNAME[k] + ' ' + rows.filter((f) => f.bucket === k).length).join(' · ')}</p>${diff ? `<h4>Moved since then</h4><ul>${diff}</ul>` : '<p class="muted">No feature has changed timeframe since this version.</p>'}`, [{ label: 'Close', kind: 'primary', value: 'ok' }], { wide: true });
        }
        if (a === 'addLog') {
          const r = await modal('Log a change', `<label class="f"><span>Category</span><select name="category"><option>Schedule slippage</option><option>Special request</option><option>External pressure</option><option>New evidence</option><option>Scope change</option></select></label><label class="f"><span>What changed</span><input name="what" required></label><label class="f"><span>Why</span><textarea name="why" required rows="2"></textarea></label><label class="f"><span>Quality-triangle lever</span><select name="lever"><option value="">—</option><option>Schedule</option><option>Scope</option><option>Budget / resources</option></select></label><label class="f"><span>How communicated</span><input name="comm"></label>`, [{ label: 'Cancel', value: 'cancel' }, { label: 'Add', kind: 'primary', value: 'ok' }]);
          if (r.value !== 'ok') return;
          ws.changelog.unshift({ at: new Date().toISOString(), by: RS.me(), category: r.form.category, what: r.form.what, why: r.form.why, lever: r.form.lever, communicated: r.form.comm });
          RS.save(); return RS.render();
        }
        if (a === 'exportJson') return RS.exportJSON();
        if (a === 'exportCsv') {
          const cols = [{ k: 'code', label: 'Code' }, { k: 'name', label: 'Feature' }, { label: 'Theme', get: (f) => (ws.rm.themes.find((t) => t.id === f.themeId) || {}).name || '' }, { label: 'Timeframe', get: (f) => RS.BNAME[f.bucket] || '' }, { label: 'Theme level', get: (f) => (f.themeOnly ? 'yes' : '') }, { k: 'stage', label: 'Stage' }, { k: 'confidence', label: 'Confidence' }, { k: 'd', label: 'D' }, { k: 'f', label: 'F' }, { k: 'v', label: 'V' }, { label: 'Score', get: (f) => RS.score(f) ?? '' }, { k: 'kano', label: 'Kano' }, { k: 'effort', label: 'Effort' }, { k: 'deps', label: 'Depends on' }, { label: 'Target customers', get: (f) => (f.personas || []).join('; ') }, { k: 'why', label: 'Reason' }];
          return RS.download(RS.slug(RS.titleOf(ws)) + '-features.csv', RS.toCSV(ws.rm.features, cols), 'text/csv');
        }
        if (a === 'exportOne') return RS.download(RS.slug(RS.titleOf(ws)) + '-one-pager.md', RS.onePager(ws, RS.ui.audience || 'full'), 'text/markdown');
        if (a === 'goPrint') { RS.go('roadmap'); setTimeout(() => { const p = document.querySelector('[data-act="print"]'); if (p) p.click(); }, 120); }
      } catch (err) { RS.btnBusy(b, false); toast(err.message, 'err'); }
    });
  };

  // ------------------------------------------------------------------ Settings
  RS.viewSettings = function () {
    const s = RS.settings;
    return `<h1>Settings</h1>
    <div class="card"><h2>You</h2><p class="small muted">Your name appears on comments, suggestions and sign-offs. Stored in this browser only.</p>
      <div class="grid2"><label class="f"><span>Your name</span><input id="meName" value="${esc(s.me.name || '')}"></label><label class="f"><span>Your email</span><input id="meEmail" type="email" value="${esc(s.me.email || '')}"></label></div></div>
    <div class="card"><h2>AI connection</h2>
      <p class="small muted">Your key is stored only in this browser and is never saved in a roadmap or in the team space. Each AI request goes from this browser to the provider${RS.server.ok ? ' (or, if your browser blocks that, through this site\'s relay function, which does not store anything)' : ''}. You pay the provider for paid models.</p>
      <div class="cards">${Object.entries(RS.PROVIDERS).map(([k, p]) => `<label class="tile" style="cursor:pointer;${s.provider === k ? 'border-color:var(--blue);box-shadow:0 0 0 2px #9cc0ea' : ''}"><div class="row"><input type="radio" name="prov" value="${k}" ${s.provider === k ? 'checked' : ''}><b>${esc(p.label)}</b></div><p class="small">${esc(p.hint)}</p><a class="small" href="${p.keyUrl}" target="_blank" rel="noopener">Get a key</a><span class="badge ${s.keys[k] ? 'green' : 'grey'}">${s.keys[k] ? 'Key saved' : 'No key'}</span></label>`).join('')}</div>
      <div class="grid2" style="margin-top:14px">
        <label class="f"><span>API key for ${esc(RS.PROVIDERS[s.provider].label)}</span><div class="row" style="flex-wrap:nowrap"><input id="aiKey" type="password" autocomplete="off" value="${esc(s.keys[s.provider] || '')}" placeholder="Paste your key"><button class="btn sm" data-act="showKey">Show</button></div></label>
        <label class="f"><span>Model</span><div class="row" style="flex-wrap:nowrap"><input id="aiModel" list="modelList" value="${esc(RS.modelOf(s.provider))}"><datalist id="modelList"></datalist><button class="btn sm" data-act="loadModels">Load models</button></div></label>
      </div>
      <div class="row"><button class="btn primary" data-act="saveAi">Save</button><button class="btn" data-act="testAi">Test connection</button><button class="btn ghost danger" data-act="clearKey">Remove this key</button><span id="aiMsg" class="small"></span></div>
      ${RS.server.ok ? `<label class="f" style="margin-top:12px;max-width:520px"><span>Route AI calls through this site</span><select id="aiRelay"><option value="auto" ${s.relay === 'auto' ? 'selected' : ''}>Automatic: direct, and through the site only if the browser blocks it</option><option value="always" ${s.relay === 'always' ? 'selected' : ''}>Always through this site</option><option value="never" ${s.relay === 'never' ? 'selected' : ''}>Never (direct only)</option></select></label>` : ''}
      <details class="small" style="margin-top:10px"><summary>Which model should I use?</summary><p>For free use, choose OpenRouter with the model <code>openrouter/free</code> (it picks an available free model; free use is limited per day) or Google Gemini with a free-tier model such as <code>gemini-2.5-flash</code>. For the best quality, use a current large model from OpenAI, Anthropic or Google. Press "Load models" to see what your key can use today. Larger models follow the JSON format more reliably.</p></details>
    </div>
    <div class="card"><h2>About</h2><p class="small">IIM Kozhikode Roadmap Studio · Developed by Prof. Sreejesh S, Indian Institute of Management Kozhikode. Version 3 (Cloudflare edition, with MCP connector). Team space: ${RS.server.storage ? '<b>available</b>' : '<b>not available</b> on this copy'}.</p></div>`;
  };

  RS.bindSettings = function (root) {
    const s = RS.settings;
    const msg = (t, cls) => { const el = $('#aiMsg', root); el.textContent = t; el.style.color = cls === 'err' ? 'var(--red)' : cls === 'ok' ? 'var(--green)' : 'var(--muted)'; };
    const keep = () => {
      s.keys[s.provider] = $('#aiKey', root).value.trim();
      const m = $('#aiModel', root).value.trim();
      if (m) s.models[s.provider] = m;
      const rl = $('#aiRelay', root); if (rl) s.relay = rl.value;
      RS.saveSettings(s);
    };
    $('#meName', root).addEventListener('change', (e) => { s.me.name = e.target.value.trim(); RS.saveSettings(s); RS.renderTop(); toast('Saved', 'ok'); });
    $('#meEmail', root).addEventListener('change', (e) => { s.me.email = e.target.value.trim(); RS.saveSettings(s); toast('Saved', 'ok'); });
    $$('input[name=prov]', root).forEach((r) => r.addEventListener('change', () => { keep(); s.provider = r.value; RS.saveSettings(s); RS.render(); }));
    root.addEventListener('click', async (e) => {
      const b = e.target.closest('[data-act]');
      if (!b) return;
      const a = b.dataset.act;
      if (a === 'showKey') { const k = $('#aiKey', root); k.type = k.type === 'password' ? 'text' : 'password'; b.textContent = k.type === 'password' ? 'Show' : 'Hide'; }
      if (a === 'saveAi') { keep(); toast('AI settings saved', 'ok'); RS.render(); }
      if (a === 'clearKey') { delete s.keys[s.provider]; RS.saveSettings(s); toast('Key removed from this browser', 'ok'); RS.render(); }
      if (a === 'loadModels') {
        keep(); RS.btnBusy(b, true, 'Loading…');
        try { const list = await RS.listModels(s.provider); $('#modelList', root).innerHTML = list.map((m) => `<option value="${esc(m)}">`).join(''); msg(list.length + ' models available. Click the model box to choose.', 'ok'); }
        catch (err) { msg(err.message, 'err'); } finally { RS.btnBusy(b, false); }
      }
      if (a === 'testAi') {
        keep(); RS.btnBusy(b, true, 'Testing…'); msg('');
        try { const r = await RS.aiTest(); msg('Connected: ' + r.provider + ' / ' + r.model + ' answered correctly.', 'ok'); }
        catch (err) { msg(err.message, 'err'); } finally { RS.btnBusy(b, false); }
      }
    });
  };

  // ------------------------------------------------------------------ Help
  RS.viewHelp = function () {
    return `<h1>How to use IIM Kozhikode Roadmap Studio</h1>
    <div class="grid2">
    <div class="card"><h2>The sequence</h2><ol>
      <li><b>Inputs.</b> Upload an input pack (.zip or .xlsx from the template) and documents, or type into the checklist. Aim for every item to be green. Use <i>Extract inputs with AI</i> on interview notes and reports.</li>
      <li><b>Build with AI.</b> Go step by step: vision, objectives, themes, features, scores, placement, additional information, disclaimer, quality review. In each step press <i>Suggest with AI</i> (or draft from inputs without AI), edit the suggestions, tick what is right and approve.</li>
      <li><b>Roadmap.</b> Check sections A (main), B (supporting) and C (additional). Use <i>Edit roadmap</i> to change any text, and click a feature to change its details. Switch <i>View as</i> to see what each audience sees.</li>
      <li><b>Review and share.</b> Move the roadmap to the team space, give each stakeholder a personal link (or email the shared team link), collect comments, suggestions and sign-offs, then approve the baseline and publish audience views.</li>
      <li><b>Keep it fresh.</b> After the baseline, every timeframe change asks for a reason and goes into the change log. Save a version at every quarterly review.</li></ol></div>
    <div class="card"><h2>How the AI is kept honest</h2><ul>
      <li>It sees only your inputs and documents, and must cite them (E-, G-, idea and D- references).</li>
      <li>References that do not exist are removed. Numbers that do not appear in your inputs are flagged and unticked.</li>
      <li>It cannot add features that are not in your ideas backlog; quotes it extracts from documents are checked word for word.</li>
      <li>Placement is done by fixed rules (feature gate, mandates, infrastructure, scores, capacity, dependencies), not by the AI. The AI can only review it.</li>
      <li>Nothing reaches the roadmap until you tick and approve it.</li></ul></div>
    <div class="card"><h2>How it works in a real company</h2><ul>
      <li><b>The product manager owns the roadmap</b> and is the only editor. Others influence it through evidence, comments and suggestions.</li>
      <li><b>Pre-read, then one-on-ones.</b> Send the team link as a pre-read. Meet each stakeholder alone (GROW: goals, reality, options, way forward) before any group meeting.</li>
      <li><b>Sign-off is recorded, not assumed.</b> "Agree with comments" and "disagree" are useful signals.</li>
      <li><b>Baseline, then change with reasons.</b> After approval, every change has a category, a reason, a quality-triangle lever and a note on how it was communicated.</li>
      <li><b>Different views for different audiences.</b> Executives see outcomes and context; engineering sees stages, effort and dependencies; customers see only Beta and Live items.</li></ul></div>
    <div class="card"><h2>AI assistants (MCP connector)</h2>
      <p>Every roadmap in the team space has an MCP connector, so people can work on it from their own AI assistant (Claude, ChatGPT, Claude Code, Cursor and other apps that support MCP).</p><ul>
      <li><b>The owner's assistant</b> reads the inputs and the roadmap, drafts any build step with the studio's own instructions and sends it to <i>Build with AI</i>, where it waits for your approval. It can run the rule checks, answer comments and suggestions when you tell it to, and plan one-on-ones from the sign-off table.</li>
      <li><b>A stakeholder's assistant</b> (personal link) summarises the roadmap, checks it against the evidence, and posts comments, suggested changes and the sign-off in that person's name, after they approve each one.</li>
      <li><b>A viewer's assistant</b> reads only the audience view the owner chose.</li>
      <li>The same grounding checks apply: unknown ids are removed, numbers not in your inputs are flagged, ideas not in the backlog are rejected, and placement stays with the rules.</li></ul>
      <p class="small">Find your connector address under <i>Review and share → Your AI assistant</i>, or with the <i>Connect your AI assistant</i> button on the Roadmap page. Owners give stakeholders personal links (web and AI) under <i>People and AI connections</i>.</p></div>
    <div class="card"><h2>Questions</h2>
      <p><b>Is there a free AI option?</b> Yes: OpenRouter with <code>openrouter/free</code>, or Google Gemini's free tier. Free tiers have daily limits.</p>
      <p><b>Where is my data?</b> In this browser, or, once you move it to the team space, in the storage of the site you deployed (Cloudflare Durable Objects in your own Cloudflare account). AI keys stay in your browser; AI assistants connected over MCP use the access of the person whose link they hold.</p>
      <p><b>Can several people edit?</b> One owner edits; anyone with the owner link, or a personal link with co-owner access, can too, so give that only to a co-owner. Team members comment and suggest.</p>
      <p><b>How do I back up?</b> Review and share → Export → Roadmap file (.json).</p></div>
    </div>
    <p class="small muted" style="text-align:center">IIM Kozhikode Roadmap Studio · Developed by Prof. Sreejesh S · Indian Institute of Management Kozhikode</p>`;
  };
})();
