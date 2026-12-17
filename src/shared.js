// The same method code the browser runs (rules, prompts, grounding checks, audience views),
// loaded on the server so the app, the API and the MCP connector always agree.
import '../public/js/util.js';
import '../public/js/schema.js';
import '../public/js/rules.js';
import '../public/js/method.js';

export const RS = globalThis.RS;

export const now = () => new Date().toISOString();
export const clean = (s, max = 4000) => String(s ?? '').slice(0, max);

const ABC = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';
export function token(len = 24) {
  // rejection sampling keeps every character equally likely
  const out = [];
  while (out.length < len) {
    for (const b of crypto.getRandomValues(new Uint8Array(len * 2))) {
      if (b < 228 && out.length < len) out.push(ABC[b % ABC.length]); // 228 = 4 * 57
    }
  }
  return out.join('');
}

export async function sha256(text) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('iimk-rs:' + text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export const ROLE_LABEL = { owner: 'Owner', team: 'Team member', viewer: 'Viewer' };
