/* IIM Kozhikode Roadmap Studio - router and start-up
   Developed by Prof. Sreejesh S, IIM Kozhikode */
(function () {
  const RS = (globalThis.RS = globalThis.RS || {});
  const { esc, $, toast } = RS;

  RS.route = { page: 'home', sub: '' };
  RS.go = (r) => { if (location.hash === '#' + r) RS.render(); else location.hash = r; };
  RS.saveQuiet = RS.debounce(() => RS.save(), 600);

  RS.busy = function (on, text) {
    let el = $('#busy');
    if (on) {
      if (!el) { el = document.createElement('div'); el.id = 'busy'; el.className = 'modal-wrap'; document.body.appendChild(el); }
      el.innerHTML = `<div class="modal" style="width:auto;padding:22px 26px;flex-direction:row;align-items:center;gap:12px"><span class="spin" style="border-color:#c9d3e0;border-top-color:var(--blue)"></span><b>${esc(text || 'Working…')}</b></div>`;
    } else if (el) el.remove();
  };
  RS.btnBusy = function (b, on, text) {
    if (!b) return;
    if (on) { b.dataset.html = b.innerHTML; b.disabled = true; b.innerHTML = `<span class="spin"></span> ${esc(text || 'Working…')}`; }
    else if (b.dataset.html) { b.innerHTML = b.dataset.html; b.disabled = false; }
  };

  function navHtml() {
    const c = RS.cur;
    const pages = c ? (c.role === 'viewer' ? [['roadmap', 'Roadmap']] : [['inputs', 'Inputs', 1], ['build', 'Build with AI', 2], ['roadmap', 'Roadmap', 3], ['review', 'Review and share', 4]]) : [];
    const p = RS.route.page;
    return `${pages.map(([k, l, n]) => `<button class="${p === k ? 'on' : ''}" data-go="${k}">${n ? `<span class="n">${n}</span>` : ''}${l}</button>`).join('')}
      ${pages.length ? '<span class="sep"></span>' : ''}
      <button class="${p === 'home' ? 'on' : ''}" data-go="home" title="All roadmaps">Home</button>
      <button class="${p === 'settings' ? 'on' : ''}" data-go="settings">Settings</button>
      <button class="${p === 'help' ? 'on' : ''}" data-go="help">Help</button>`;
  }

  RS.renderTop = function () {
    const c = RS.cur;
    const roleLbl = c ? { owner: 'Owner', team: 'Team member', viewer: 'Viewer' }[c.role] : '';
    $('#top').innerHTML = `<div class="top-in">
      <a class="brand" data-go="home" href="#home" aria-label="Home"><span class="logo">IIMK</span><span><b>IIM Kozhikode Roadmap Studio</b><small>Developed by Prof. Sreejesh S</small></span></a>
      <div class="doc-title">${c ? `<span class="t" title="${esc(RS.titleOf(c.ws))}">${esc(RS.titleOf(c.ws))}</span>
        <span class="badge ${c.mode === 'cloud' ? 'teal' : 'grey'}">${c.mode === 'cloud' ? 'Team space' : 'This browser'}</span><span class="badge ${c.role === 'owner' ? '' : 'orange'}">${roleLbl}</span>
        ${c.mode === 'cloud' && c.role !== 'viewer' ? (() => { const n = c.shared.comments.filter((x) => x.status === 'open').length + c.shared.suggestions.filter((x) => x.status === 'pending').length; const dr = c.role === 'owner' ? (c.shared.drafts || []).filter((x) => x.status === 'new').length : 0; return (n ? `<a class="badge orange" href="#review" title="Open comments and suggestions">${n} to review</a>` : '') + (dr ? `<a class="badge orange" href="#build" title="Drafts sent by AI assistants">${dr} AI draft${dr === 1 ? '' : 's'}</a>` : ''); })() : ''}
        <span id="savestate" class="savestate"></span>` : ''}</div>
      <nav class="nav" aria-label="Main">${navHtml()}</nav></div>`;
  };

  RS.render = function () {
    const main = $('#main');
    let p = RS.route.page;
    const c = RS.cur;
    if (!c && ['inputs', 'build', 'roadmap', 'review'].includes(p)) p = 'home';
    if (c && c.role === 'viewer' && ['inputs', 'build', 'review'].includes(p)) p = 'roadmap';
    RS.route.page = p;
    RS.renderTop();
    const scroll = window.scrollY;
    const fresh = main.cloneNode(false);
    main.replaceWith(fresh);
    let html = '';
    try {
      if (p === 'home') html = RS.viewHome();
      else if (p === 'inputs') html = RS.viewInputs(RS.route.sub || 'context');
      else if (p === 'build') html = RS.viewBuild(RS.route.sub);
      else if (p === 'roadmap') html = RS.viewRoadmap();
      else if (p === 'review') html = RS.viewReview();
      else if (p === 'settings') html = RS.viewSettings();
      else if (p === 'help') html = RS.viewHelp();
      else html = RS.viewHome();
    } catch (e) {
      console.error(e);
      html = `<div class="card"><h2>Something went wrong showing this page</h2><p>${esc(e.message)}</p><p class="small muted">Your data is safe. Try another page, or download a backup from Review and share.</p></div>`;
    }
    fresh.innerHTML = html;
    if (p === 'home') RS.bindHome(fresh);
    if (p === 'inputs') RS.bindInputs(fresh);
    if (p === 'build') RS.bindBuild(fresh);
    if (p === 'roadmap') RS.bindRoadmap(fresh);
    if (p === 'review') RS.bindReview(fresh);
    if (p === 'settings') RS.bindSettings(fresh);
    if (RS._lastPage === p && RS._lastSub === RS.route.sub) window.scrollTo(0, scroll); else window.scrollTo(0, 0);
    RS._lastPage = p; RS._lastSub = RS.route.sub;
    if (c && c.mode === 'local') RS.setStatus('Saved in this browser', 'ok');
  };

  function onHash() {
    const h = location.hash.replace(/^#/, '');
    if (h.startsWith('k=')) return; // key fragment handled at start-up
    const [page, sub] = h.split('/');
    RS.route = { page: page || (RS.cur ? 'roadmap' : 'home'), sub: sub || '' };
    RS.closeDrawer && RS.closeDrawer();
    RS.render();
  }

  RS.openFromIndex = async function (id) {
    const e = RS.index().find((x) => x.id === id);
    if (!e) return;
    if (e.mode === 'local') {
      const ws = RS.loadLocal(id);
      if (!ws) { toast('This roadmap is no longer in this browser.', 'err'); RS.forget(id); return RS.render(); }
      RS.open(ws, 'local');
      history.replaceState(null, '', location.pathname + '#roadmap');
      return onHash();
    }
    return RS.openShared(id, e.key);
  };

  RS.openShared = async function (id, key) {
    if (!RS.server.ok) { await RS.checkServer(); }
    if (!RS.server.ok) { toast('Shared links need this site\'s team space, which is not available here. Open the link on the deployed site.', 'err'); return; }
    RS.busy(true, 'Opening the shared roadmap…');
    try {
      await RS.openCloud(id, key);
      history.replaceState(null, '', location.pathname + '?r=' + id + '#roadmap');
      onHash();
      if (!RS.settings.me.name && RS.cur.role !== 'viewer' && !(RS.cur.me && RS.cur.me.personal)) {
        const r = await RS.modal('Who are you?', '<p>Your name is shown on your comments, suggestions and sign-off.</p><label class="f"><span>Your name</span><input name="n" required></label><label class="f"><span>Email (optional)</span><input name="e" type="email"></label>', [{ label: 'Skip', value: 'cancel' }, { label: 'Save', kind: 'primary', value: 'ok' }]);
        if (r.value === 'ok') { RS.settings.me = { name: r.form.n.trim(), email: r.form.e.trim() }; RS.saveSettings(RS.settings); RS.renderTop(); }
      }
    } catch (e) { toast(e.message, 'err'); RS.go('home'); }
    finally { RS.busy(false); }
  };

  async function start() {
    document.body.addEventListener('click', (e) => {
      const g = e.target.closest('[data-go]');
      if (g && !e.target.closest('[data-act]')) { e.preventDefault(); RS.go(g.dataset.go); }
    });
    RS.bindDrawer();
    window.addEventListener('hashchange', onHash);
    await RS.checkServer();
    const q = new URLSearchParams(location.search);
    const id = q.get('r');
    const key = new URLSearchParams(location.hash.slice(1)).get('k');
    if (id && key) { await RS.openShared(id, key); }
    else if (id) {
      const e = RS.index().find((x) => x.id === id);
      if (e && e.key) await RS.openShared(id, e.key);
      else { history.replaceState(null, '', location.pathname + '#home'); onHash(); }
    } else onHash();
    // keep shared roadmaps fresh
    setInterval(async () => {
      if (!RS.cur || RS.cur.mode !== 'cloud' || document.hidden) return;
      if (document.querySelector('.modal-wrap') || document.activeElement && /INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName) || document.activeElement && document.activeElement.isContentEditable) return;
      try { const changed = await RS.refreshShared(); if (changed && !document.querySelector('#drawer.open')) RS.render(); else RS.renderTop(); } catch { /* offline: try again later */ }
    }, 20000);
  }

  window.addEventListener('error', (e) => { if (e.message && !/ResizeObserver/.test(e.message)) console.error('RS error', e.message); });
  document.addEventListener('DOMContentLoaded', start);
})();
