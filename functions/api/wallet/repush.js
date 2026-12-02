// POST /api/wallet/repush, called only by the relay Worker (workers/wallet-push/,
// hourly cron), with its shared secret (WALLET_PUSH_SECRET, header
// X-Kiwi-Wallet-Secret, compared in constant time). No secret on the server: 503.
//
// Every live Apple card installed on a device and left unsent (last_balance ''),
// because its push failed or no relay existed yet, is told again through
// notifyClientChanged: that records the balance and pushes. This is how the cards
// frozen before 2 Dec 2026 (pushes signed with the app key, refused by Apple)
// catch up once the relay is live. Google cards are not swept: a card the
// customer never saved has no object to patch, and would fail every hour.
// Bounded per call; the answer carries counts, never a token or a name.
import { notifyClientChanged } from './_notify.js';

const BATCH = 50;
const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });

async function sameSecret(expected, given) {
  const enc = new TextEncoder();
  const [a, b] = await Promise.all([expected, given].map((v) => crypto.subtle.digest('SHA-256', enc.encode(String(v)))));
  const x = new Uint8Array(a), y = new Uint8Array(b);
  let diff = 0;
  for (let i = 0; i < x.length; i++) diff |= x[i] ^ y[i];
  return diff === 0;
}

export async function onRequestPost({ request, env }) {
  const secret = String((env && env.WALLET_PUSH_SECRET) || '');
  if (!secret || !env.DB) return json({ error: 'not-configured' }, 503);
  if (!(await sameSecret(secret, request.headers.get('x-kiwi-wallet-secret') || ''))) return json({ error: 'unauthorized' }, 401);
  const r = await env.DB.prepare(
    "SELECT DISTINCT c.merchant, c.client_id FROM wallet_cards c WHERE c.platform = 'apple' AND c.revoked = 0 AND c.last_balance = '' " +
    'AND EXISTS (SELECT 1 FROM wallet_devices d WHERE d.serial = c.serial) LIMIT ?'
  ).bind(BATCH).all();
  const rows = r.results || [];
  const out = { clients: 0, apple: 0 };
  for (const row of rows) {
    const told = await notifyClientChanged(env, row.merchant, row.client_id).catch(() => null);
    if (!told) continue;
    out.clients++;
    out.apple += told.apple || 0;
  }
  out.more = rows.length === BATCH;
  return json(out);
}
