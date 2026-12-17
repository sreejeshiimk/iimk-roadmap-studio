// IIM Kozhikode Roadmap Studio - Cloudflare Worker
// Developed by Prof. Sreejesh S, IIM Kozhikode.
//
// Serves the web app (static files in public/), the team-space API under /api/ and the
// MCP connector under /mcp, through which AI assistants of the owner and stakeholders work
// with a shared roadmap.
//
// API routes (the key goes in the X-RS-Key header):
//   GET  /api/health                          -> { ok, storage, mcp }
//   POST /api/ai                              -> relays one AI request to an allow-listed provider
//   POST /api/rm                              -> create a shared roadmap; returns id + owner/team/viewer keys
//   GET  /api/rm/:id                          -> load (content depends on role)
//   PUT  /api/rm/:id                          -> owner saves the roadmap (optimistic concurrency on rev)
//   POST /api/rm/:id/comment                  -> owner or team adds a comment
//   POST /api/rm/:id/comment/:cid/resolve     -> owner resolves / reopens a comment
//   POST /api/rm/:id/suggest                  -> owner or team proposes a change
//   POST /api/rm/:id/suggest/:sid/decide      -> owner accepts or rejects a suggestion
//   POST /api/rm/:id/signoff                  -> owner or team records a sign-off stance
//   POST /api/rm/:id/version                  -> owner saves a named version (snapshot)
//   GET  /api/rm/:id/version/:n               -> anyone with a key reads a snapshot
//   POST /api/rm/:id/rotate                   -> owner replaces the team or viewer link
//   POST /api/rm/:id/member                   -> owner gives a named person personal access
//   POST /api/rm/:id/member/:mid/rekey        -> owner replaces that person's key
//   POST /api/rm/:id/member/:mid/revoke       -> owner removes that person's access
//   POST /api/rm/:id/draft/:did               -> owner marks an AI draft as loaded or dismissed
// MCP (Streamable HTTP, JSON responses):
//   POST /mcp/:id/:key   (personal connector address)
//   POST /mcp            with a token from the OAuth flow (the person pasted their connector address on /authorize)
//                        or with Authorization: Bearer <id>.<key>
// OAuth front door for MCP clients that require it (see oauth.js):
//   /.well-known/oauth-protected-resource[/...], /.well-known/oauth-authorization-server, /register, /authorize, /token

import { token } from './shared.js';
import { handleOAuth, isOAuthPath, tokenTarget } from './oauth.js';
export { RoadmapRoom } from './room.js';

const AI_HOSTS = new Set(['api.openai.com', 'api.anthropic.com', 'generativelanguage.googleapis.com', 'openrouter.ai']);
const MAX_BODY = 6_000_000;

const json = (status, data, extra) => new Response(JSON.stringify(data), {
  status,
  headers: Object.assign({ 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' }, extra || {}),
});
const fail = (status, error) => json(status, { ok: false, error });
const roomId = (s) => String(s || '').replace(/[^A-Za-z0-9]/g, '').slice(0, 20);

async function readJson(req) {
  const len = Number(req.headers.get('content-length') || 0);
  if (len > MAX_BODY) return { tooBig: true };
  const text = await req.text();
  if (text.length > MAX_BODY) return { tooBig: true };
  if (!text) return {};
  try { return JSON.parse(text); } catch { return { bad: true }; }
}

async function relayAI(req) {
  const body = await readJson(req);
  if (body.bad || body.tooBig) return fail(400, 'Bad request body');
  let url;
  try { url = new URL(body.url); } catch { return fail(400, 'Bad URL'); }
  if (url.protocol !== 'https:' || !AI_HOSTS.has(url.hostname)) return fail(400, 'This host is not an allowed AI provider');
  const headers = {};
  for (const [k, v] of Object.entries(body.headers || {})) {
    if (/^(authorization|x-api-key|x-goog-api-key|anthropic-version|anthropic-beta|content-type|http-referer|x-title)$/i.test(k)) headers[k] = String(v);
  }
  const method = body.method === 'GET' ? 'GET' : 'POST';
  const r = await fetch(url.toString(), { method, headers, body: method === 'POST' ? JSON.stringify(body.body ?? {}) : undefined });
  return json(200, { ok: true, status: r.status, text: await r.text() });
}

async function api(req, env, url) {
  const route = url.pathname.replace(/^\/+|\/+$/g, '').split('/').slice(1); // after 'api'
  const m = req.method;
  if (route[0] === 'health') return json(200, { ok: true, storage: !!env.ROOMS, mcp: !!env.ROOMS, app: 'iimk-roadmap-studio', version: 3, platform: 'cloudflare' });
  if (route[0] === 'ai' && m === 'POST') return relayAI(req);
  if (route[0] !== 'rm') return fail(404, 'Not found');
  if (!env.ROOMS) return fail(503, 'The team space is not configured on this deployment.');

  const body = m === 'GET' ? {} : await readJson(req);
  if (body.tooBig) return fail(413, 'This request is too large (over 6 MB).');
  if (body.bad) return fail(400, 'Bad request body');

  if (route.length === 1 && m === 'POST') {
    const id = token(10);
    const stub = env.ROOMS.get(env.ROOMS.idFromName(id));
    const r = await stub.create(id, body.doc, String(body.by || 'Owner').slice(0, 120));
    return json(r.status, r.body);
  }

  const id = roomId(route[1]);
  if (!id) return fail(400, 'Missing id');
  const key = req.headers.get('x-rs-key') || '';
  let op = null;
  const args = body;
  if (route.length === 2 && m === 'GET') op = 'load';
  else if (route.length === 2 && m === 'PUT') op = 'save';
  else if (route[2] === 'comment' && route.length === 3 && m === 'POST') op = 'comment';
  else if (route[2] === 'comment' && route[4] === 'resolve' && m === 'POST') { op = 'resolve'; args.cid = route[3]; }
  else if (route[2] === 'suggest' && route.length === 3 && m === 'POST') op = 'suggest';
  else if (route[2] === 'suggest' && route[4] === 'decide' && m === 'POST') { op = 'decide'; args.sid = route[3]; }
  else if (route[2] === 'signoff' && m === 'POST') op = 'signoff';
  else if (route[2] === 'version' && route.length === 3 && m === 'POST') op = 'version';
  else if (route[2] === 'version' && route[3] && m === 'GET') { op = 'getVersion'; args.n = route[3]; }
  else if (route[2] === 'rotate' && m === 'POST') op = 'rotate';
  else if (route[2] === 'member' && route.length === 3 && m === 'POST') op = 'memberCreate';
  else if (route[2] === 'member' && route[4] === 'rekey' && m === 'POST') { op = 'memberRekey'; args.mid = route[3]; }
  else if (route[2] === 'member' && route[4] === 'revoke' && m === 'POST') { op = 'memberRevoke'; args.mid = route[3]; }
  else if (route[2] === 'draft' && route[3] && m === 'POST') { op = 'draftDone'; args.did = route[3]; }
  if (!op) return fail(404, 'Not found');

  const stub = env.ROOMS.get(env.ROOMS.idFromName(id));
  const r = await stub.call(op, key, args);
  return json(r.status, r.body);
}

// ---------------------------------------------------------------- MCP over HTTP
const MCP_CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-methods': 'POST, OPTIONS',
  'access-control-allow-headers': 'content-type, authorization, accept, mcp-protocol-version, mcp-session-id, last-event-id',
  'access-control-expose-headers': 'mcp-session-id, mcp-protocol-version',
  'access-control-max-age': '86400',
};
const rpcError = (id, code, message) => ({ jsonrpc: '2.0', id: id ?? null, error: { code, message } });

async function mcp(req, env, url) {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: MCP_CORS });
  const parts = url.pathname.replace(/^\/+|\/+$/g, '').split('/'); // ['mcp', id?, key?]
  let id = roomId(parts[1]), key = parts[2] || '';
  const auth = req.headers.get('authorization') || '';
  if (!id || !key) {
    const raw = auth.replace(/^Bearer\s+/i, '').trim();
    const fromToken = await tokenTarget(env, raw); // signed in through /authorize with the short address
    const plain = raw.match(/^([A-Za-z0-9]+)\.([A-Za-z0-9]+)$/); // Authorization: Bearer <roadmap-id>.<key>
    if (fromToken) { id = roomId(fromToken.id); key = fromToken.key; }
    else if (plain) { id = roomId(plain[1]); key = plain[2]; }
  }

  if (req.method !== 'POST') {
    return json(405, { ok: false, error: 'This is the MCP connector of IIM Kozhikode Roadmap Studio. Add this address as a remote MCP server (custom connector) in your AI assistant; it is not a web page.' }, Object.assign({ allow: 'POST, OPTIONS' }, MCP_CORS));
  }
  if (!env.ROOMS) return json(503, rpcError(null, -32000, 'The team space is not configured on this deployment.'), MCP_CORS);
  const body = await readJson(req);
  if (body.tooBig) return json(413, rpcError(null, -32600, 'Request too large'), MCP_CORS);
  if (body.bad) return json(400, rpcError(null, -32700, 'Parse error: the body is not JSON'), MCP_CORS);
  if (!id || !key) {
    const one = Array.isArray(body) ? body[0] : body;
    return json(401, rpcError(one && one.id, -32001, 'No roadmap connection key. Use the personal connector URL from the roadmap owner (Review and share → People and AI connections), or send "Authorization: Bearer <roadmap-id>.<key>".'),
      Object.assign({ 'www-authenticate': `Bearer resource_metadata="${url.origin}/.well-known/oauth-protected-resource"` }, MCP_CORS));
  }

  const stub = env.ROOMS.get(env.ROOMS.idFromName(id));
  const messages = Array.isArray(body) ? body : [body];
  const replies = [];
  for (const msg of messages) {
    if (!msg || msg.jsonrpc !== '2.0' || typeof msg.method !== 'string') {
      if (msg && msg.jsonrpc === '2.0' && ('result' in msg || 'error' in msg)) continue; // a client response: nothing to do
      replies.push(rpcError(msg && msg.id, -32600, 'Invalid JSON-RPC request'));
      continue;
    }
    const r = await stub.mcp(key, msg, url.origin);
    if (r.authError) return json(r.status === 404 ? 404 : 403, rpcError(msg.id, -32001, r.authError), MCP_CORS);
    if (r.reply) replies.push(r.reply);
  }
  const headers = Object.assign({}, MCP_CORS);
  const init = messages.find((x) => x && x.method === 'initialize');
  if (init && replies[0] && replies[0].result) headers['mcp-protocol-version'] = replies[0].result.protocolVersion;
  if (!replies.length) return new Response(null, { status: 202, headers });
  return json(200, Array.isArray(body) ? replies : replies[0], headers);
}

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    try {
      if (url.pathname.startsWith('/api/')) return await api(req, env, url);
      if (url.pathname === '/mcp' || url.pathname.startsWith('/mcp/')) return await mcp(req, env, url);
      if (isOAuthPath(url.pathname)) { const r = await handleOAuth(req, env, url); if (r) return r; }
    } catch (e) {
      return fail(500, 'Server error: ' + (e && e.message ? e.message : String(e)));
    }
    return env.ASSETS.fetch(req);
  },
};
