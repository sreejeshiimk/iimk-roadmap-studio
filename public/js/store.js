/* IIM Kozhikode Roadmap Studio - saving: this browser (local) and the shared team space (Cloudflare) */
(function () {
  const RS = (globalThis.RS = globalThis.RS || {});
  RS.server = { ok: false, storage: false, checked: false };
  RS.cur = null; // { ws, mode: 'local'|'cloud', role: 'owner'|'team'|'viewer', cloudId, key, rev, shared }

  const IDX = 'rs2.index';
  const ser = (ws) => JSON.stringify(ws, (k, v) => (k.startsWith('__') ? undefined : v));

  async function checkServer() {
    if (location.protocol === 'file:') { RS.server = { ok: false, storage: false, checked: true }; return RS.server; }
    try {
      const ctl = new AbortController();
      const t = setTimeout(() => ctl.abort(), 5000);
      const r = await fetch('/api/health', { signal: ctl.signal, cache: 'no-store' });
      clearTimeout(t);
      const j = r.ok ? await r.json() : null;
      RS.server = { ok: !!(j && j.ok), storage: !!(j && j.storage), mcp: !!(j && j.mcp), checked: true };
    } catch { RS.server = { ok: false, storage: false, mcp: false, checked: true }; }
    return RS.server;
  }

  function index() { try { return JSON.parse(localStorage.getItem(IDX) || '[]'); } catch { return []; } }
  function setIndex(list) { localStorage.setItem(IDX, JSON.stringify(list)); }
  function upsertIndex(entry) {
    const list = index().filter((x) => !(x.id === entry.id));
    list.unshift(Object.assign({ updatedAt: new Date().toISOString() }, entry));
    setIndex(list.slice(0, 60));
  }
  function forget(id) {
    setIndex(index().filter((x) => x.id !== id));
    try { localStorage.removeItem('rs2.ws.' + id); } catch {}
  }

  function saveLocal(ws) {
    try { localStorage.setItem('rs2.ws.' + ws.id, ser(ws)); return true; }
    catch (e) { RS.toast('This browser is out of storage space for roadmaps. Download a backup (Review → Export) and remove large documents.', 'err'); return false; }
  }
  function loadLocal(id) {
    const s = localStorage.getItem('rs2.ws.' + id);
    if (!s) return null;
    return RS.normalize(JSON.parse(s));
  }

  const titleOf = (ws) => {
    const c = ws.inputs.context;
    return [c.company, c.product].filter(Boolean).join(' · ') || 'Untitled roadmap';
  };

  async function api(method, path, body, key) {
    const r = await fetch('/api/' + path, { method, headers: Object.assign({ 'content-type': 'application/json' }, key ? { 'x-rs-key': key } : {}), body: body ? JSON.stringify(body) : undefined, cache: 'no-store' });
    let j = null;
    try { j = await r.json(); } catch { j = { ok: false, error: 'The server sent an unexpected answer (' + r.status + ').' }; }
    if (!r.ok || !j.ok) { const e = new Error(j.error || 'Request failed (' + r.status + ')'); e.status = r.status; throw e; }
    return j;
  }

  function open(ws, mode, extra) {
    RS.cur = Object.assign({ ws: RS.normalize(ws), mode, role: 'owner', me: null, shared: sharedOf({}) }, extra || {});
    RS.cur.ws.__rev = 1;
    if (mode === 'local') upsertIndex({ id: ws.id, title: titleOf(ws), mode: 'local', role: 'owner' });
  }

  let saveTimer = null, saving = false, again = false;
  function setStatus(txt, cls) { const el = document.getElementById('savestate'); if (el) { el.textContent = txt; el.className = 'savestate ' + (cls || ''); } }

  async function pushCloud() {
    const c = RS.cur;
    if (!c || c.mode !== 'cloud' || c.role !== 'owner') return;
    if (saving) { again = true; return; }
    saving = true;
    setStatus('Saving to team space…', 'busy');
    try {
      const r = await api('PUT', 'rm/' + c.cloudId, { doc: JSON.parse(ser(c.ws)), baseRev: c.rev, by: RS.settings.me.name || c.ws.inputs.context.owner || 'Owner' }, c.key);
      c.rev = r.rev;
      setStatus('Saved to team space', 'ok');
    } catch (e) {
      if (e.status === 409) {
        setStatus('Changed elsewhere', 'err');
        RS.toast('This roadmap was changed in another window or by a co-owner. Reloading the latest version; your last edit may need redoing.', 'err');
        await reloadCloud();
      } else { setStatus('Not saved', 'err'); RS.toast('Could not save to the team space: ' + e.message + '. Your work is kept in this browser and will save when you edit again.', 'err'); }
    } finally {
      saving = false;
      if (again) { again = false; pushCloud(); }
    }
  }

  function save(note) {
    const c = RS.cur;
    if (!c) return;
    c.ws.__rev = (c.ws.__rev || 0) + 1;
    if (c.mode === 'local') {
      if (saveLocal(c.ws)) { setStatus('Saved in this browser', 'ok'); upsertIndex({ id: c.ws.id, title: titleOf(c.ws), mode: 'local', role: 'owner' }); }
      return;
    }
    if (c.role !== 'owner') return;
    try { localStorage.setItem('rs2.cache.' + c.cloudId, ser(c.ws)); } catch {}
    setStatus('Unsaved changes…', 'busy');
    clearTimeout(saveTimer);
    saveTimer = setTimeout(pushCloud, note === 'now' ? 10 : 900);
  }

  async function createCloud(by) {
    const c = RS.cur;
    const r = await api('POST', 'rm', { doc: JSON.parse(ser(c.ws)), by });
    const localId = c.ws.id;
    c.mode = 'cloud'; c.cloudId = r.id; c.key = r.keys.owner; c.rev = r.rev; c.role = 'owner'; c.keys = r.keys;
    c.ws.id = r.id;
    upsertIndex({ id: r.id, title: titleOf(c.ws), mode: 'cloud', role: 'owner', key: r.keys.owner, teamKey: r.keys.team, viewKey: r.keys.view });
    forget(localId);
    return r;
  }

  async function openCloud(id, key) {
    const r = await api('GET', 'rm/' + id, null, key);
    const ws = RS.normalize(r.doc);
    RS.cur = { ws, mode: 'cloud', role: r.role, me: r.me || null, cloudId: id, key, rev: r.rev, shared: sharedOf(r) };
    ws.__rev = 1;
    const prev = index().find((x) => x.id === id) || {};
    upsertIndex(Object.assign({}, prev, { id, title: titleOf(ws), mode: 'cloud', role: r.role, key }));
    return RS.cur;
  }

  async function reloadCloud() {
    const c = RS.cur;
    if (!c || c.mode !== 'cloud') return;
    const r = await api('GET', 'rm/' + c.cloudId, null, c.key);
    c.ws = RS.normalize(r.doc); c.ws.__rev = 1; c.rev = r.rev;
    c.shared = sharedOf(r); c.me = r.me || c.me;
    if (RS.render) RS.render();
  }

  async function refreshShared() {
    const c = RS.cur;
    if (!c || c.mode !== 'cloud') return false;
    const r = await api('GET', 'rm/' + c.cloudId, null, c.key);
    const sig = (x) => JSON.stringify([x.comments.map((v) => v.id + v.status), x.suggestions.map((v) => v.id + v.status), x.signoffs.map((v) => v.name + v.stance + v.at), x.versions.length, x.drafts.map((v) => v.id), x.members.map((v) => v.id + v.role + (v.lastSeen || '') + (v.aiConnectedAt || ''))]);
    const before = sig(c.shared);
    c.shared = sharedOf(r); c.me = r.me || c.me;
    if (c.role !== 'owner' && r.rev !== c.rev) { c.ws = RS.normalize(r.doc); c.ws.__rev = 1; c.rev = r.rev; return true; }
    if (c.role === 'owner' && r.rev !== c.rev && !saving) { c.ws = RS.normalize(r.doc); c.ws.__rev = 1; c.rev = r.rev; return true; }
    return before !== sig(c.shared);
  }

  const cloud = {
    comment: (target, text, parentId) => api('POST', `rm/${RS.cur.cloudId}/comment`, { target, text, parentId, author: RS.me() }, RS.cur.key),
    resolve: (cid, reopen) => api('POST', `rm/${RS.cur.cloudId}/comment/${cid}/resolve`, { reopen, author: RS.me() }, RS.cur.key),
    suggest: (target, field, current, proposed, reason) => api('POST', `rm/${RS.cur.cloudId}/suggest`, { target, field, current, proposed, reason, author: RS.me() }, RS.cur.key),
    decide: (sid, decision, note) => api('POST', `rm/${RS.cur.cloudId}/suggest/${sid}/decide`, { decision, note, author: RS.me() }, RS.cur.key),
    signoff: (stance, note, role) => api('POST', `rm/${RS.cur.cloudId}/signoff`, { stance, note, role, author: RS.me() }, RS.cur.key),
    version: (label, note, baseline) => api('POST', `rm/${RS.cur.cloudId}/version`, { label, note, baseline, author: RS.me() }, RS.cur.key),
    getVersion: (n) => api('GET', `rm/${RS.cur.cloudId}/version/${n}`, null, RS.cur.key),
    rotate: (which) => api('POST', `rm/${RS.cur.cloudId}/rotate`, { which, author: RS.me() }, RS.cur.key),
    memberCreate: (name, email, team, role) => api('POST', `rm/${RS.cur.cloudId}/member`, { name, email, team, role, author: RS.me() }, RS.cur.key),
    memberRekey: (mid, role) => api('POST', `rm/${RS.cur.cloudId}/member/${mid}/rekey`, { role, author: RS.me() }, RS.cur.key),
    memberRevoke: (mid) => api('POST', `rm/${RS.cur.cloudId}/member/${mid}/revoke`, { author: RS.me() }, RS.cur.key),
    draftDone: (did, status) => api('POST', `rm/${RS.cur.cloudId}/draft/${did}`, { status, author: RS.me() }, RS.cur.key),
  };

  function sharedOf(r) {
    return { comments: r.comments || [], suggestions: r.suggestions || [], signoffs: r.signoffs || [], versions: r.versions || [], activity: r.activity || [], members: r.members || [], drafts: r.drafts || [] };
  }

  // A personal link always speaks with the person's own name; otherwise the name set in Settings.
  RS.me = () => (RS.cur && RS.cur.me && RS.cur.me.personal && RS.cur.me.name) || (RS.settings.me && RS.settings.me.name) || (RS.cur && RS.cur.role === 'owner' ? RS.cur.ws.inputs.context.owner : '') || 'Team member';

  // Links built from a roadmap id and a key
  RS.webLink = (key) => (key ? `${location.origin}/?r=${RS.cur.cloudId}#k=${key}` : '');
  RS.mcpLink = (key) => (key ? `${location.origin}/mcp/${RS.cur.cloudId}/${key}` : '');

  function exportJSON() { const ws = RS.cur.ws; RS.download(RS.slug(titleOf(ws)) + '-roadmap.json', ser(ws), 'application/json'); }

  Object.assign(RS, { checkServer, index, upsertIndex, forget, saveLocal, loadLocal, titleOf, open, save, createCloud, openCloud, reloadCloud, refreshShared, cloud, exportJSON, ser, api, setStatus });
})();
