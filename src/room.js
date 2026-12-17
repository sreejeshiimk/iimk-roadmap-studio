// IIM Kozhikode Roadmap Studio - one Durable Object per shared roadmap.
// Developed by Prof. Sreejesh S, IIM Kozhikode.
//
// A Durable Object runs one request at a time for its roadmap, so comments, suggestions,
// sign-offs and saves from many people (and their AI assistants) never overwrite each other.
// Everything is stored in the object's own SQLite-backed storage.

import { DurableObject } from 'cloudflare:workers';
import { RS, now, clean, token, sha256, ROLE_LABEL } from './shared.js';
import { handleMcp } from './mcp.js';

const MAX_DOC_CHARS = 4_500_000;
const CHUNK = 1_000_000; // characters per stored value (the storage limit is 2 MB per value)
const MAX_ACTIVITY = 400;
const MAX_COMMENTS = 1500;
const MAX_SUGGESTIONS = 800;
const MAX_MEMBERS = 80;
const MAX_DRAFTS = 40;
const SEEN_EVERY_MS = 5 * 60 * 1000;

export class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}
const deny = (status, message) => { throw new HttpError(status, message); };

export class RoadmapRoom extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.rec = null; // cached record
  }

  // ------------------------------------------------------------------ storage
  async getBig(prefix) {
    const n = await this.ctx.storage.get(prefix + '.n');
    if (!n) return null;
    const keys = Array.from({ length: n }, (_, i) => prefix + '.' + i);
    const parts = await this.ctx.storage.get(keys);
    return JSON.parse(keys.map((k) => parts.get(k) || '').join(''));
  }
  async putBig(prefix, value) {
    const s = JSON.stringify(value);
    const n = Math.max(1, Math.ceil(s.length / CHUNK));
    const old = (await this.ctx.storage.get(prefix + '.n')) || 0;
    const entries = { [prefix + '.n']: n };
    for (let i = 0; i < n; i++) entries[prefix + '.' + i] = s.slice(i * CHUNK, (i + 1) * CHUNK);
    await this.ctx.storage.put(entries);
    if (old > n) await this.ctx.storage.delete(Array.from({ length: old - n }, (_, i) => prefix + '.' + (n + i)));
  }

  async load() {
    if (this.rec) return this.rec;
    const meta = await this.ctx.storage.get('meta');
    if (!meta) return null;
    const lists = await this.ctx.storage.get(['comments', 'suggestions', 'signoffs', 'activity', 'members', 'drafts']);
    this.rec = {
      meta,
      doc: await this.getBig('doc'),
      comments: lists.get('comments') || [],
      suggestions: lists.get('suggestions') || [],
      signoffs: lists.get('signoffs') || [],
      activity: lists.get('activity') || [],
      members: lists.get('members') || [],
      drafts: lists.get('drafts') || [],
    };
    return this.rec;
  }

  async persist(parts) {
    const r = this.rec;
    const plain = {};
    for (const p of parts) {
      if (p === 'doc') {
        const size = JSON.stringify(r.doc).length;
        if (size > MAX_DOC_CHARS) deny(413, 'This roadmap is too large to store (over 4.5 MB). Remove large documents and try again.');
        await this.putBig('doc', r.doc);
      } else plain[p] = r[p];
    }
    if (Object.keys(plain).length) await this.ctx.storage.put(plain);
  }

  activity(who, what, via) {
    const r = this.rec;
    r.activity.unshift({ at: now(), who: clean(who || 'Someone', 120), what: clean(what, 400) + (via === 'mcp' ? ' (via AI assistant)' : '') });
    if (r.activity.length > MAX_ACTIVITY) r.activity.length = MAX_ACTIVITY;
  }

  // ------------------------------------------------------------------ access
  // Returns { role, member } or null. Shared links carry a role only; personal keys also carry a name.
  async auth(key, via) {
    const r = await this.load();
    if (!r) deny(404, 'This roadmap link does not exist or was deleted.');
    if (!key) deny(403, 'This link key is not valid for this roadmap.');
    const h = await sha256(key);
    const k = r.meta.keys;
    if (h === k.owner) return { role: 'owner', member: null, shared: 'owner' };
    if (h === k.team) return { role: 'team', member: null, shared: 'team' };
    if (h === k.view) return { role: 'viewer', member: null, shared: 'view' };
    const m = r.members.find((x) => x.keyHash === h && !x.revoked);
    if (!m) deny(403, 'This link key is not valid for this roadmap. It may have been replaced: ask the roadmap owner for a new link.');
    const t = Date.now();
    if (!m.lastSeen || t - Date.parse(m.lastSeen) > SEEN_EVERY_MS || m.lastVia !== via) {
      m.lastSeen = now(); m.lastVia = via || 'web';
      if (via === 'mcp' && !m.aiConnectedAt) { m.aiConnectedAt = m.lastSeen; this.activity(m.name, 'Connected an AI assistant to the roadmap'); await this.persist(['members', 'activity']); }
      else await this.persist(['members']);
    }
    return { role: m.role, member: m, shared: null };
  }

  // The name written on a comment, suggestion or sign-off. Personal keys always use the person's own name.
  who(a, given) {
    if (a.member) return a.member.name;
    const g = clean(given, 120).trim();
    if (g) return g;
    return a.role === 'owner' ? (this.rec.doc.inputs?.context?.owner || 'Owner') : 'Team member';
  }

  publicMember(m) {
    return { id: m.id, name: m.name, email: m.email || '', team: m.team || '', role: m.role, createdAt: m.createdAt, createdBy: m.createdBy || '', lastSeen: m.lastSeen || null, lastVia: m.lastVia || null, aiConnectedAt: m.aiConnectedAt || null, revoked: !!m.revoked };
  }

  view(a) {
    const r = this.rec;
    const me = { name: a.member ? a.member.name : null, role: a.role, personal: !!a.member, memberId: a.member ? a.member.id : null };
    const base = { ok: true, role: a.role, me, id: r.meta.id, rev: r.meta.rev, updatedAt: r.meta.updatedAt, versions: r.meta.versions || [] };
    if (a.role === 'viewer') return { ...base, doc: RS.audienceView(RS.normalize(structuredClone(r.doc)), r.doc.viewerAudience || 'exec') };
    const out = { ...base, doc: r.doc, comments: r.comments, suggestions: r.suggestions, signoffs: r.signoffs, activity: r.activity.slice(0, 150) };
    if (a.role === 'owner') {
      out.members = r.members.filter((m) => !m.revoked).map((m) => this.publicMember(m));
      out.drafts = r.drafts.filter((d) => d.status === 'new');
    }
    return out;
  }

  // ------------------------------------------------------------------ OAuth helpers (see oauth.js)
  // A random secret kept in one dedicated object, used to sign short-lived authorization codes
  async oauthSecret() {
    let s = await this.ctx.storage.get('oauthSecret');
    if (!s) { s = token(48); await this.ctx.storage.put('oauthSecret', s); }
    return s;
  }

  // For the "Connect your AI assistant?" page: which roadmap and which role a key opens. Changes nothing.
  async describeKey(key) {
    const r = await this.load();
    if (!r) return { ok: false, error: 'This roadmap does not exist or was deleted.' };
    const h = await sha256(key || '');
    const k = r.meta.keys;
    const c = (r.doc.inputs && r.doc.inputs.context) || {};
    const title = [c.company, c.product].filter(Boolean).join(' · ') || 'Untitled roadmap';
    if (h === k.owner) return { ok: true, title, role: 'Owner', name: c.owner || '' };
    if (h === k.team) return { ok: true, title, role: 'Team member', name: '' };
    if (h === k.view) return { ok: true, title, role: 'Viewer', name: '' };
    const m = r.members.find((x) => x.keyHash === h && !x.revoked);
    if (!m) return { ok: false, error: 'This connector key is not valid for this roadmap. It may have been replaced.' };
    return { ok: true, title, role: ROLE_LABEL[m.role], name: m.name };
  }

  // ------------------------------------------------------------------ RPC entry points (called by the Worker)
  async create(id, doc, by) {
    try { return { status: 200, body: await this.createRoom(id, doc, by) }; }
    catch (e) { return { status: e instanceof HttpError ? e.status : 500, body: { ok: false, error: e.message || String(e) } }; }
  }

  async createRoom(id, doc, by) {
    if (await this.ctx.storage.get('meta')) deny(409, 'This roadmap id is already taken. Try again.');
    if (!doc || typeof doc !== 'object') deny(400, 'Missing roadmap');
    const keys = { owner: token(), team: token(), view: token() };
    this.rec = {
      meta: { id, rev: 1, createdAt: now(), updatedAt: now(), keys: { owner: await sha256(keys.owner), team: await sha256(keys.team), view: await sha256(keys.view) }, versions: [] },
      doc: { ...doc, id },
      comments: [], suggestions: [], signoffs: [], activity: [], members: [], drafts: [],
    };
    this.activity(by, 'Created the shared roadmap');
    try {
      await this.persist(['doc', 'comments', 'suggestions', 'signoffs', 'activity', 'members', 'drafts']);
      await this.ctx.storage.put('meta', this.rec.meta);
    } catch (e) { this.rec = null; await this.ctx.storage.deleteAll(); throw e; }
    return { ok: true, id, keys, rev: 1 };
  }

  // One call per web request: op names match the routes in worker.js
  async call(op, key, args) {
    try {
      return { status: 200, body: await this.run(op, key, args || {}) };
    } catch (e) {
      this.rec = null; // drop anything changed in memory before the error; the next request reloads from storage
      if (e instanceof HttpError) return { status: e.status, body: { ok: false, error: e.message } };
      return { status: 500, body: { ok: false, error: 'Server error: ' + (e && e.message ? e.message : String(e)) } };
    }
  }

  async mcp(key, message, origin) {
    let a;
    try { a = await this.auth(key, 'mcp'); }
    catch (e) { return { authError: e.message, status: e.status || 403 }; }
    try { return { reply: await handleMcp(this, a, message, origin) }; }
    finally { if (this.mcpDirty) { this.rec = null; this.mcpDirty = false; } }
  }

  async run(op, key, b) {
    const a = await this.auth(key, 'web');
    const r = this.rec;
    const isOwner = a.role === 'owner';
    const canTalk = a.role === 'owner' || a.role === 'team';
    const by = this.who(a, b.author || b.by);

    if (op === 'load') return this.view(a);

    if (op === 'save') {
      if (!isOwner) deny(403, 'Only the roadmap owner can change the roadmap. Use comments or suggestions instead.');
      if (!b.doc || typeof b.doc !== 'object') deny(400, 'Missing roadmap');
      if (b.baseRev && b.baseRev !== r.meta.rev) deny(409, 'The roadmap was changed elsewhere. Reload to get the latest version.');
      await this.saveDoc({ ...b.doc, id: r.meta.id }, b.note ? [by, b.note] : null);
      return { ok: true, rev: r.meta.rev, updatedAt: r.meta.updatedAt };
    }

    if (op === 'comment') { if (!canTalk) deny(403, 'Viewers cannot comment. Ask the owner for a team link.'); return { ok: true, comment: await this.addComment(by, b.target, b.text, b.parentId, 'web') }; }
    if (op === 'resolve') { if (!isOwner) deny(403, 'Only the owner can resolve comments.'); await this.resolveComment(by, b.cid, !!b.reopen, 'web'); return { ok: true }; }
    if (op === 'suggest') {
      if (!canTalk) deny(403, 'Viewers cannot suggest changes.');
      return { ok: true, suggestion: await this.addSuggestion(by, b.target, b.field, b.current, b.proposed, b.reason, 'web') };
    }
    if (op === 'decide') {
      if (!isOwner) deny(403, 'Only the owner can accept or reject suggestions.');
      // In the browser the owner applies an accepted change to the roadmap and saves it first; here we only record the decision.
      await this.decide(by, b.sid, b.decision === 'accepted' ? 'accepted' : 'rejected', b.note, false, 'web');
      return { ok: true };
    }
    if (op === 'signoff') {
      if (!canTalk) deny(403, 'Viewers cannot sign off.');
      await this.signoff(by, b.stance, b.note, b.role, a, 'web');
      return { ok: true };
    }
    if (op === 'version') {
      if (!isOwner) deny(403, 'Only the owner can save versions.');
      r.meta.versions = r.meta.versions || [];
      const n = r.meta.versions.length + 1;
      await this.putBig('snap.' + n, { at: now(), doc: r.doc });
      r.meta.versions.push({ n, label: clean(b.label || 'Version ' + n, 120), note: clean(b.note, 1000), at: now(), by, rev: r.meta.rev, baseline: !!b.baseline });
      this.activity(by, 'Saved version ' + n + (b.baseline ? ' as the baseline' : '') + ': ' + clean(b.label, 120));
      await this.persist(['activity']);
      await this.ctx.storage.put('meta', r.meta);
      return { ok: true, n, versions: r.meta.versions };
    }
    if (op === 'getVersion') {
      const snap = await this.getBig('snap.' + Number(b.n));
      if (!snap) deny(404, 'Version not found');
      const doc = a.role === 'viewer' ? RS.audienceView(RS.normalize(structuredClone(snap.doc)), r.doc.viewerAudience || 'exec') : snap.doc;
      return { ok: true, at: snap.at, doc };
    }
    if (op === 'rotate') {
      if (!isOwner) deny(403, 'Only the owner can change links.');
      const which = b.which === 'view' ? 'view' : 'team';
      const fresh = token();
      r.meta.keys[which] = await sha256(fresh);
      this.activity(by, 'Replaced the ' + (which === 'view' ? 'viewer' : 'team') + ' link');
      await this.ctx.storage.put('meta', r.meta);
      await this.persist(['activity']);
      return { ok: true, which, key: fresh };
    }

    // ---- personal access for named people (web link + AI assistant connection)
    if (op === 'memberCreate' || op === 'memberRekey' || op === 'memberRevoke') {
      if (!isOwner) deny(403, 'Only the owner can give or remove access.');
      if (op === 'memberCreate') {
        const name = clean(b.name, 120).trim();
        if (!name) deny(400, 'Give the person\'s name.');
        const role = ['owner', 'team', 'viewer'].includes(b.role) ? b.role : 'team';
        const live = r.members.filter((m) => !m.revoked);
        if (live.length >= MAX_MEMBERS) deny(400, 'This roadmap already has ' + MAX_MEMBERS + ' people with personal access. Remove someone first.');
        if (live.some((m) => RS.norm(m.name) === RS.norm(name))) deny(409, name + ' already has personal access. Use "Replace key" to send a new link.');
        const k = 'p' + token(31);
        const m = { id: token(8), name, email: clean(b.email, 200).trim(), team: clean(b.team, 120).trim(), role, keyHash: await sha256(k), createdAt: now(), createdBy: by };
        r.members.push(m);
        this.activity(by, `Gave ${name} personal access as ${ROLE_LABEL[role].toLowerCase()}`);
        await this.persist(['members', 'activity']);
        return { ok: true, member: this.publicMember(m), key: k };
      }
      const m = r.members.find((x) => x.id === b.mid && !x.revoked);
      if (!m) deny(404, 'That person no longer has access.');
      if (op === 'memberRekey') {
        const k = 'p' + token(31);
        m.keyHash = await sha256(k);
        if (['owner', 'team', 'viewer'].includes(b.role)) m.role = b.role;
        this.activity(by, `Sent ${m.name} a new personal link`);
        await this.persist(['members', 'activity']);
        return { ok: true, member: this.publicMember(m), key: k };
      }
      m.revoked = true; m.revokedAt = now();
      this.activity(by, `Removed ${m.name}'s personal access`);
      await this.persist(['members', 'activity']);
      return { ok: true };
    }

    // ---- drafts sent by AI assistants over MCP, waiting for the owner
    if (op === 'draftDone') {
      if (!isOwner) deny(403, 'Only the owner can handle AI drafts.');
      const d = r.drafts.find((x) => x.id === b.did);
      if (!d) deny(404, 'Draft not found');
      d.status = b.status === 'loaded' ? 'loaded' : 'dismissed';
      d.doneAt = now();
      await this.persist(['drafts']);
      return { ok: true };
    }

    deny(404, 'Not found');
  }

  // ------------------------------------------------------------------ shared actions (web and MCP)
  async saveDoc(doc, note) {
    const r = this.rec;
    if (JSON.stringify(doc).length > MAX_DOC_CHARS) deny(413, 'This roadmap is too large to store (over 4.5 MB). Remove large documents and try again.');
    r.doc = doc;
    r.meta.rev += 1;
    r.meta.updatedAt = now();
    if (note) this.activity(note[0], note[1], note[2]);
    await this.persist(['doc', 'activity']);
    await this.ctx.storage.put('meta', r.meta);
  }

  async addComment(by, target, text, parentId, via) {
    const r = this.rec;
    const t = clean(text).trim();
    if (!t) deny(400, 'Write a comment first.');
    if (r.comments.length >= MAX_COMMENTS) deny(400, 'This roadmap has reached the limit of ' + MAX_COMMENTS + ' comments.');
    if (parentId && !r.comments.some((x) => x.id === parentId)) deny(404, 'The comment you are replying to was not found.');
    const tg = target && typeof target === 'object' ? { type: clean(target.type, 30), id: clean(target.id, 60), label: clean(target.label, 200) } : null;
    const c = { id: token(8), at: now(), author: by, target: tg, text: t, parentId: parentId || null, status: 'open', via: via || 'web' };
    r.comments.push(c);
    this.activity(by, (parentId ? 'Replied to a comment on ' : 'Commented on ') + clean(tg && tg.label, 160), via);
    await this.persist(['comments', 'activity']);
    return c;
  }

  async resolveComment(by, cid, reopen, via) {
    const c = this.rec.comments.find((x) => x.id === cid);
    if (!c) deny(404, 'Comment not found');
    c.status = reopen ? 'open' : 'resolved';
    c.resolvedBy = by; c.resolvedAt = now();
    this.activity(by, (reopen ? 'Reopened' : 'Resolved') + ' a comment from ' + c.author, via);
    await this.persist(['comments', 'activity']);
  }

  async addSuggestion(by, target, field, current, proposed, reason, via) {
    const r = this.rec;
    if (r.suggestions.length >= MAX_SUGGESTIONS) deny(400, 'This roadmap has reached the limit of ' + MAX_SUGGESTIONS + ' suggestions.');
    const tg = target && typeof target === 'object' ? { type: clean(target.type, 30), id: clean(target.id, 60), label: clean(target.label, 200) } : null;
    const s = { id: token(8), at: now(), author: by, target: tg, field: clean(field, 60), current: clean(current, 4000), proposed: clean(proposed, 4000), reason: clean(reason, 2000), status: 'pending', via: via || 'web' };
    if (!s.proposed.trim() || !s.reason.trim()) deny(400, 'A suggestion needs the proposed change and a reason.');
    r.suggestions.push(s);
    this.activity(by, 'Suggested a change to ' + clean(tg && tg.label, 160), via);
    await this.persist(['suggestions', 'activity']);
    return s;
  }

  // apply = true when the owner's AI assistant accepts: the server changes the roadmap itself
  async decide(by, sid, decision, note, apply, via) {
    const r = this.rec;
    const s = r.suggestions.find((x) => x.id === sid);
    if (!s) deny(404, 'Suggestion not found');
    if (s.status !== 'pending') deny(409, 'This suggestion was already ' + s.status + '.');
    if (decision === 'rejected' && !clean(note).trim()) deny(400, 'Give the person a reason when you reject a suggestion.');
    if (apply && decision === 'accepted') {
      const ws = RS.normalize(structuredClone(r.doc));
      try { RS.applySuggestion(ws, s, by); } catch (e) { deny(400, e.message); }
      r.doc = JSON.parse(JSON.stringify(ws, (k, v) => (k.startsWith('__') ? undefined : v)));
      r.meta.rev += 1; r.meta.updatedAt = now();
    }
    s.status = decision; s.decidedBy = by; s.decidedAt = now(); s.note = clean(note, 1000);
    this.activity(by, (decision === 'accepted' ? 'Accepted' : 'Rejected') + ' a suggestion from ' + s.author, via);
    await this.persist(apply && decision === 'accepted' ? ['doc', 'suggestions', 'activity'] : ['suggestions', 'activity']);
    if (apply && decision === 'accepted') await this.ctx.storage.put('meta', r.meta);
    return s;
  }

  async signoff(by, stance, note, role, a, via) {
    const r = this.rec;
    const st = ['agree', 'agree-with-comments', 'disagree'].includes(stance) ? stance : null;
    if (!st) deny(400, 'Choose agree, agree with comments, or disagree.');
    const p = (r.doc.inputs?.stakeholders || []).find((x) => RS.norm(x.name) === RS.norm(by));
    const team = clean(role, 120) || (p && p.team) || (a.member && a.member.team) || '';
    r.signoffs = r.signoffs.filter((x) => RS.norm(x.name) !== RS.norm(by));
    r.signoffs.push({ name: by, role: team, stance: st, note: clean(note, 1500), at: now(), rev: r.meta.rev, via: via || 'web', personal: !!a.member });
    this.activity(by, 'Signed off: ' + st.replace(/-/g, ' '), via);
    await this.persist(['signoffs', 'activity']);
  }

  async addDraft(by, proposal, extra) {
    const r = this.rec;
    const d = Object.assign({ id: token(8), at: now(), by, status: 'new', step: proposal.step, proposal }, extra || {});
    // a newer draft for the same step from the same person replaces the older one
    r.drafts = r.drafts.filter((x) => !(x.status === 'new' && x.step === d.step && x.by === by && (x.docId || '') === (d.docId || '')));
    r.drafts.unshift(d);
    if (r.drafts.length > MAX_DRAFTS) r.drafts.length = MAX_DRAFTS;
    this.activity(by, 'Sent a draft for step "' + d.step + '" for the owner to approve', 'mcp');
    await this.persist(['drafts', 'activity']);
    return d;
  }
}
