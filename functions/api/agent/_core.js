import { json, activeAccountSession, namedOperatorId } from '../../auth/_lib.js';
import { sessionTierAtLeast } from '../../auth/_session-tier.js';

export const SCOPES = ['overview:read', 'sales:read', 'catalog:read', 'hotel:read', 'clients:read', 'clients:create',
  'orders:read', 'tables:read', 'payments:read', 'cash:read', 'operations:read', 'operations:write'];
export const response = (body, status = 200) => json(body, status);
const str = (v, n) => String(v == null ? '' : v).trim().slice(0, n);
export const text = str;
export async function hash(s) {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
  return [...new Uint8Array(bytes)].map(x => x.toString(16).padStart(2, '0')).join('');
}
export function secret() {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
export async function body(request) {
  if (!/^application\/json(?:\s*;|$)/i.test(request.headers.get('content-type') || '')) return null;
  const n = Number(request.headers.get('content-length') || 0);
  if (n > 8192) return null;
  try {
    if (!request.body) return null;
    const reader = request.body.getReader();
    const chunks = [];
    let size = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > 8192) { await reader.cancel(); return null; }
      chunks.push(value);
    }
    const bytes = new Uint8Array(size);
    let offset = 0;
    for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
    const parsed = JSON.parse(new TextDecoder().decode(bytes));
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : null;
  } catch (_) { return null; }
}
export async function ensureTables(env) {
  // Schema owned by migrations 0001–0010.
}
export async function owner(request, env, merchant) {
  if (!env?.DB || !env?.AUTH_SECRET || !merchant) return null;
  const session = await activeAccountSession(request, env);
  if (!session?.aid) return null;
  /* Le compte du patron reste ouvert au comptoir : un gérant ou une réception
   * qui l'a déverrouillé avec SON code n'émet ni n'approuve de clé d'agent
   * (CodeRabbit, 9 déc. 2026). Seul le palier propriétaire, verrou levé. */
  if (!(await sessionTierAtLeast(request, env, 'owner'))) return null;
  try {
    const row = await env.DB.prepare(`SELECT m.account_id, m.status, a.session_epoch
      FROM merchant_config m JOIN accounts a ON a.id = m.account_id WHERE m.merchant = ?`)
      .bind(merchant).first();
    if (!row || row.account_id !== session.aid || row.status === 'suspended') return null;
    return { id: session.aid, epoch: Number(row.session_epoch) || 0, merchant };
  } catch (_) { return null; }
}

/* Who may issue keys for a store: its owner, or a NAMED God Mode operator.
 * An operator key is held by the operator (account_id = operator id), not by
 * the merchant's account: it works on a store with no owner account, it dies
 * the moment that operator row is deleted, and it is capped at OPERATOR_DAYS.
 * The owner still sees and can revoke it on agent-access.html. */
export const OPERATOR_DAYS = 7;
export async function issuer(request, env, merchant) {
  const own = await owner(request, env, merchant);
  if (own) return { kind: 'owner', ...own };
  if (!env?.DB || !env?.AUTH_SECRET || !merchant) return null;
  const op = await namedOperatorId(request, env);
  if (!op) return null;
  try {
    const store = await env.DB.prepare('SELECT merchant FROM merchant_config WHERE merchant = ?').bind(merchant).first();
    if (!store) return null;
  } catch (_) { return null; }
  return { kind: 'operator', id: op, epoch: 0, merchant };
}
export function sameOrigin(request) {
  const origin = request.headers.get('Origin');
  return !origin || origin === new URL(request.url).origin;
}
function equalHash(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}
/* The key itself, before any scope: active, unexpired, still held by the
 * owner (or named operator) who issued it, hash-verified. `authorize` adds the
 * per-tool scope on top; the remote MCP endpoint uses this alone to answer
 * initialize and tools/list for exactly the scopes the key carries. */
export async function keyGrant(request, env) {
  if (!env?.DB || !env?.AUTH_SECRET) return null;
  const match = /^Bearer (kwa\.[0-9a-f-]{36}\.[A-Za-z0-9_-]{43})$/i.exec(request.headers.get('Authorization') || '');
  if (!match) return null;
  const parts = match[1].split('.');
  let row;
  try {
    row = await env.DB.prepare(`SELECT k.*, m.account_id AS current_owner, m.status AS merchant_status,
      a.status AS account_status, a.session_epoch AS current_epoch, o.id AS operator_id
      FROM agent_keys k JOIN merchant_config m ON m.merchant = k.merchant
      LEFT JOIN accounts a ON a.id = k.account_id
      LEFT JOIN operators o ON o.id = k.account_id WHERE k.id = ?`).bind(parts[1]).first();
  } catch (_) { return null; }
  if (!row || row.status !== 'active' || row.merchant_status === 'suspended' ||
      Number(row.expires_ts) <= Date.now()) return null;
  if (row.issuer === 'operator') {
    // Deleting the operator in God Mode kills every key it issued.
    if (!row.operator_id || row.operator_id !== row.account_id) return null;
  } else if (row.account_status == null || row.account_status === 'suspended' ||
      row.current_owner !== row.account_id ||
      Number(row.account_epoch) !== Number(row.current_epoch)) return null;
  if (!equalHash(await hash(match[1]), row.token_hash)) return null;
  let scopes;
  try { scopes = JSON.parse(row.scopes); } catch (_) { return null; }
  if (!Array.isArray(scopes)) return null;
  return { id: row.id, merchant: row.merchant, scopes, merchantStatus: row.merchant_status, expires: Number(row.expires_ts) };
}
export async function authorize(request, env, scope) {
  const grant = await keyGrant(request, env);
  if (!grant || !grant.scopes.includes(scope)) return null;
  if ((scope.endsWith(':create') || scope.endsWith(':write')) && grant.merchantStatus !== 'active') return null;
  return { id: grant.id, merchant: grant.merchant, scopes: grant.scopes };
}
