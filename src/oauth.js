// IIM Kozhikode Roadmap Studio - OAuth front door for MCP clients
// Developed by Prof. Sreejesh S, IIM Kozhikode.
//
// Some MCP clients (Claude's custom connectors among them) always run the OAuth 2.1 flow of the
// MCP authorization spec before they connect. The real credential here is the personal key inside
// the connector address (/mcp/<roadmap-id>/<key>), so this flow only has to let the client finish:
//   1. /.well-known/oauth-protected-resource[/<path>]  -> names this site as the authorization server
//   2. /.well-known/oauth-authorization-server         -> endpoints below
//   3. POST /register                                   -> dynamic client registration (public client)
//   4. GET  /authorize                                  -> a page showing which roadmap and role you are connecting; "Allow" returns a code
//   5. POST /token                                      -> exchanges the code (PKCE checked) for a token
// Access to a roadmap is still decided by the person's key, on every request. With the short address
// (/mcp) the person pastes their connector address on the authorize page, and the token carries it.

import { token } from './shared.js';

const CODE_TTL_MS = 10 * 60 * 1000;
const json = (status, data, extra) => new Response(JSON.stringify(data), {
  status,
  headers: Object.assign({ 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'access-control-allow-origin': '*', 'access-control-allow-headers': 'content-type, authorization, mcp-protocol-version' }, extra || {}),
});
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const b64url = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

// HMAC key for short-lived authorization codes. Codes are only a step in the handshake: they grant nothing by themselves.
async function hmacKey(env) {
  const stub = env.ROOMS.get(env.ROOMS.idFromName('__oauth_secret__'));
  const secret = await stub.oauthSecret();
  return crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);
}
async function sign(env, payload) {
  const body = b64url(new TextEncoder().encode(JSON.stringify(payload)));
  const sig = b64url(await crypto.subtle.sign('HMAC', await hmacKey(env), new TextEncoder().encode(body)));
  return body + '.' + sig;
}
async function unsign(env, code) {
  const [body, sig] = String(code || '').split('.');
  if (!body || !sig) return null;
  const expect = b64url(await crypto.subtle.sign('HMAC', await hmacKey(env), new TextEncoder().encode(body)));
  if (expect !== sig) return null;
  try { return JSON.parse(decodeURIComponent(escape(atob(body.replace(/-/g, '+').replace(/_/g, '/'))))); } catch { return null; }
}

function metadata(origin) {
  return {
    issuer: origin,
    authorization_endpoint: origin + '/authorize',
    token_endpoint: origin + '/token',
    registration_endpoint: origin + '/register',
    response_types_supported: ['code'],
    grant_types_supported: ['authorization_code', 'refresh_token'],
    code_challenge_methods_supported: ['S256'],
    token_endpoint_auth_methods_supported: ['none'],
    scopes_supported: ['roadmap'],
    service_documentation: origin + '/#help',
  };
}

// Which roadmap and key an MCP address points at
function parseMcp(resource, origin) {
  try {
    const u = new URL(resource);
    if (u.origin !== origin) return null;
    const m = u.pathname.match(/^\/mcp\/([A-Za-z0-9]+)\/([A-Za-z0-9]+)\/?$/);
    return m ? { id: m[1], key: m[2] } : null;
  } catch { return null; }
}

function page(title, body) {
  return new Response(`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)}</title>
<style>body{font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;background:#f4f6f9;color:#1b2430;margin:0;display:grid;place-items:center;min-height:100vh}
.card{background:#fff;border:1px solid #dfe4ea;border-radius:12px;max-width:460px;padding:28px;box-shadow:0 4px 18px rgba(0,0,0,.06)}
h1{font-size:20px;margin:0 0 4px}.brand{color:#0b4ea2;font-weight:700;font-size:14px;margin-bottom:14px}p{line-height:1.5;margin:10px 0}
.box{background:#f2f6fb;border-radius:8px;padding:10px 12px;margin:12px 0;font-size:14px}.row{display:flex;gap:10px;justify-content:flex-end;margin-top:18px}
button,a.btn{font:inherit;border-radius:8px;padding:9px 16px;border:1px solid #c9d1db;background:#fff;cursor:pointer;text-decoration:none;color:inherit}
button.primary{background:#0b4ea2;color:#fff;border-color:#0b4ea2}.small{font-size:13px;color:#5b6675}.err{color:#a32020}</style></head>
<body><div class="card"><div class="brand">IIM Kozhikode Roadmap Studio</div>${body}</div></body></html>`, { status: 200, headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'x-frame-options': 'DENY' } });
}


const FIELDS = ['response_type', 'client_id', 'redirect_uri', 'state', 'code_challenge', 'code_challenge_method', 'resource', 'scope'];
const hiddenFields = (q) => FIELDS.map((k) => `<input type="hidden" name="${k}" value="${esc(q.get(k) || '')}">`).join('');

// The short connector address (/mcp) does not say which roadmap: ask for the person's connector address
function addressForm(q, target, problem) {
  return page('Connect your AI assistant', `<h1>Which roadmap?</h1>
    <p>An AI app (<b>${esc(target.host)}</b>) wants to connect to IIM Kozhikode Roadmap Studio. Paste <b>your connector address</b>: it says which roadmap to open and with what access.</p>
    <p class="small">Find it in the Studio under <i>Review and share → Your AI assistant</i>, or in the invitation from the roadmap owner. It looks like <code>…/mcp/AbC123/xYz…</code>.</p>
    ${problem ? `<p class="err">${esc(problem)}</p>` : ''}
    <form method="post" action="/authorize">${hiddenFields(q)}
      <input name="address" required autocomplete="off" spellcheck="false" placeholder="https://…/mcp/…/…" style="width:100%;box-sizing:border-box;font:inherit;padding:9px 10px;border:1px solid #c9d1db;border-radius:8px">
      <div class="row"><button name="decision" value="deny" formnovalidate>Cancel</button><button class="primary" name="decision" value="check">Continue</button></div></form>`);
}

export async function handleOAuth(req, env, url) {
  const origin = url.origin;
  const p = url.pathname;
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: { 'access-control-allow-origin': '*', 'access-control-allow-methods': 'GET, POST, OPTIONS', 'access-control-allow-headers': 'content-type, authorization, mcp-protocol-version' } });

  if (p.startsWith('/.well-known/oauth-protected-resource')) {
    // RFC 9728: the resource is the URL this metadata was requested for. At the site root that is the site itself,
    // which every connector address on this site starts with.
    const rest = p.slice('/.well-known/oauth-protected-resource'.length);
    return json(200, { resource: rest && rest !== '/' ? origin + rest : origin, authorization_servers: [origin], scopes_supported: ['roadmap'], bearer_methods_supported: ['header'], resource_name: 'IIM Kozhikode Roadmap Studio' });
  }
  if (p === '/.well-known/oauth-authorization-server' || p.startsWith('/.well-known/oauth-authorization-server/') || p === '/.well-known/openid-configuration' || p.startsWith('/.well-known/openid-configuration/')) {
    return json(200, metadata(origin));
  }

  if (p === '/register' && req.method === 'POST') {
    let b = {};
    try { b = await req.json(); } catch { /* empty body is fine */ }
    const uris = Array.isArray(b.redirect_uris) ? b.redirect_uris.filter((u) => /^https?:\/\//i.test(u) || /^[a-z][a-z0-9+.-]*:/i.test(u)) : [];
    if (!uris.length) return json(400, { error: 'invalid_redirect_uri', error_description: 'Give at least one redirect URI.' });
    return json(201, {
      client_id: 'rs_' + token(20),
      client_id_issued_at: Math.floor(Date.now() / 1000),
      client_name: String(b.client_name || 'MCP client').slice(0, 120),
      redirect_uris: uris,
      grant_types: ['authorization_code', 'refresh_token'],
      response_types: ['code'],
      token_endpoint_auth_method: 'none',
    });
  }

  if (p === '/authorize') {
    const q = req.method === 'POST' ? new URLSearchParams(await req.text()) : url.searchParams;
    const redirect = q.get('redirect_uri') || '';
    const state = q.get('state') || '';
    const challenge = q.get('code_challenge') || '';
    const method = q.get('code_challenge_method') || 'S256';
    const resource = q.get('resource') || '';
    const client = q.get('client_id') || '';
    let target;
    try { target = new URL(redirect); } catch { return page('Cannot connect', '<h1>Cannot connect</h1><p class="err">The AI app did not send a valid return address.</p>'); }
    if (!challenge || method !== 'S256') return page('Cannot connect', '<h1>Cannot connect</h1><p class="err">The AI app must use PKCE (S256).</p>');

    // What is being connected. A personal connector address (/mcp/<roadmap>/<key>) says it all;
    // with the short address (/mcp) the person pastes their connector address on this page.
    const fromResource = resource ? parseMcp(resource, origin) : null;
    const pasted = q.get('address') ? parseMcp(q.get('address').trim(), origin) : null;
    const mcp = fromResource || pasted;
    let who = null, problem = '';
    if (q.get('address') && !pasted) problem = 'That is not a connector address from this site. It looks like ' + origin + '/mcp/… and is shown in the Studio under Review and share → Your AI assistant.';
    if (mcp) {
      const stub = env.ROOMS.get(env.ROOMS.idFromName(mcp.id));
      who = await stub.describeKey(mcp.key);
      if (!who.ok) {
        if (fromResource) return page('Cannot connect', `<h1>This connector address does not work</h1><p class="err">${esc(who.error)}</p><p class="small">Copy the address again from the Studio (Review and share → Your AI assistant), or ask the roadmap owner for a new link.</p>`);
        problem = who.error; who = null;
      }
    }

    if (req.method === 'POST' && q.get('decision') && q.get('decision') !== 'check') {
      if (q.get('decision') !== 'allow') {
        target.searchParams.set('error', 'access_denied');
        if (state) target.searchParams.set('state', state);
        return Response.redirect(target.toString(), 302);
      }
      if (!who) return addressForm(q, target, problem || 'Paste your connector address to continue.');
      const code = await sign(env, { c: challenge, r: redirect, cl: client, res: resource, id: mcp.id, k: mcp.key, exp: Date.now() + CODE_TTL_MS, n: token(8) });
      target.searchParams.set('code', code);
      if (state) target.searchParams.set('state', state);
      return Response.redirect(target.toString(), 302);
    }

    if (!who) return addressForm(q, target, problem);
    const hidden = hiddenFields(q) + (pasted ? `<input type="hidden" name="address" value="${esc(q.get('address'))}">` : '');
    const detail = who
      ? `<div class="box"><b>${esc(who.title)}</b><br>As: ${esc(who.name || 'the shared ' + who.role.toLowerCase() + ' link')} · ${esc(who.role)}</div>`
      : '<div class="box">Your connector address (with its key) decides which roadmap and what access the assistant gets.</div>';
    return page('Connect your AI assistant', `<h1>Connect your AI assistant?</h1>
      <p>An AI app (<b>${esc(target.host)}</b>) wants to use this roadmap with your access.</p>${detail}
      <p class="small">It can read the roadmap${who && who.role === 'Viewer' ? ' (read only)' : ' and, with your approval in the chat, post comments, suggestions, sign-offs or drafts in your name'}. You can stop it at any time by asking the owner for a new link.</p>
      <form method="post" action="/authorize">${hidden}<div class="row"><button name="decision" value="deny">Cancel</button><button class="primary" name="decision" value="allow">Allow</button></div></form>`);
  }

  if (p === '/token' && req.method === 'POST') {
    const ct = req.headers.get('content-type') || '';
    let q;
    if (ct.includes('application/json')) { const b = await req.json().catch(() => ({})); q = new URLSearchParams(Object.entries(b).map(([k, v]) => [k, String(v)])); }
    else q = new URLSearchParams(await req.text());
    const grant = q.get('grant_type');
    const issue = async (id, k) => json(200, {
      access_token: 'rsat.' + (await sign(env, { t: 'a', id, k, exp: Date.now() + 30 * 86400000 })),
      token_type: 'Bearer', expires_in: 60 * 60 * 24 * 30,
      refresh_token: 'rsrt.' + (await sign(env, { t: 'r', id, k })), scope: 'roadmap',
    });
    if (grant === 'refresh_token') {
      const r = await unsign(env, String(q.get('refresh_token') || '').replace(/^rsrt\./, ''));
      return r && r.t === 'r' ? issue(r.id, r.k) : json(400, { error: 'invalid_grant', error_description: 'Connect again.' });
    }
    if (grant !== 'authorization_code') return json(400, { error: 'unsupported_grant_type' });
    const c = await unsign(env, q.get('code'));
    if (!c || c.exp < Date.now()) return json(400, { error: 'invalid_grant', error_description: 'The code is invalid or expired. Try connecting again.' });
    if (q.get('redirect_uri') && q.get('redirect_uri') !== c.r) return json(400, { error: 'invalid_grant', error_description: 'redirect_uri does not match.' });
    const verifier = q.get('code_verifier') || '';
    const digest = b64url(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier)));
    if (!verifier || digest !== c.c) return json(400, { error: 'invalid_grant', error_description: 'PKCE check failed.' });
    return issue(c.id, c.k);
  }

  return null;
}

// The roadmap and key carried by an access token from /token, or null
export async function tokenTarget(env, bearer) {
  const t = String(bearer || '');
  if (!t.startsWith('rsat.')) return null;
  const v = await unsign(env, t.slice(5));
  if (!v || v.t !== 'a' || !v.id || !v.k || (v.exp && v.exp < Date.now())) return null;
  return { id: v.id, key: v.k };
}

export const isOAuthPath = (p) => p.startsWith('/.well-known/oauth-') || p.startsWith('/.well-known/openid-configuration') || p === '/register' || p === '/authorize' || p === '/token';
