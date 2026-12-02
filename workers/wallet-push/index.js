// Kiwi Wallet push relay. Apple takes a pass-update push only over TLS with the
// pass's own certificate ("the same certificate and private key that the
// creator of the pass used to sign the original", Apple, Adding a Web Service
// to Update Passes), never with the app's .p8 key. Pages Functions cannot
// present a client certificate; this Worker can, through an mTLS binding
// (PASS_CERT, see wrangler.toml and README.md).
//
// POST /push   {token, type}   header X-Kiwi-Wallet-Secret
//   → POST https://api.push.apple.com/3/device/<token>, body {}, topic PASS_TYPE_ID
//   ← 200 {status, reason}: what APNs said (Pages decides: sent, removed, failed)
//   The token must be hex, the topic is the Worker's own: not an open proxy.
// GET /health  → which bindings are present, never a value.
// cron hourly  → POST https://kiwi-os.com/api/wallet/repush, so cards whose push
//   failed (or that were frozen before this relay existed) are told again.
// Tokens are never logged.

const APNS = 'https://api.push.apple.com/3/device/';
const DEFAULT_REPUSH_URL = 'https://kiwi-os.com/api/wallet/repush';
const SECRET_HEADER = 'x-kiwi-wallet-secret';
const TYPES = new Set(['background', 'alert']);

const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });

async function sameSecret(expected, given) {
  const enc = new TextEncoder();
  const [a, b] = await Promise.all([expected, given].map((v) => crypto.subtle.digest('SHA-256', enc.encode(String(v)))));
  const x = new Uint8Array(a), y = new Uint8Array(b);
  let diff = 0;
  for (let i = 0; i < x.length; i++) diff |= x[i] ^ y[i];
  return diff === 0;
}

async function push(request, env) {
  const secret = String((env && env.WALLET_PUSH_SECRET) || '');
  if (!secret) return json({ error: 'not-configured' }, 503);
  if (!(await sameSecret(secret, request.headers.get(SECRET_HEADER) || ''))) return json({ error: 'unauthorized' }, 401);
  let body = {};
  try { body = (await request.json()) || {}; } catch (_) { return json({ error: 'bad-json' }, 400); }
  const token = String(body.token || '');
  if (!/^[0-9a-f]{64,200}$/i.test(token)) return json({ error: 'bad-token' }, 400);
  if (!env.PASS_CERT || typeof env.PASS_CERT.fetch !== 'function' || !env.PASS_TYPE_ID) return json({ error: 'no-certificate' }, 503);
  const type = TYPES.has(body.type) ? body.type : 'background';
  let res;
  try {
    res = await env.PASS_CERT.fetch(APNS + token, {
      method: 'POST',
      headers: { 'apns-topic': String(env.PASS_TYPE_ID), 'apns-push-type': type, 'apns-priority': type === 'background' ? '5' : '10', 'content-type': 'application/json' },
      body: '{}',
    });
  } catch (_) {
    return json({ error: 'apns-unreachable' }, 502);
  }
  let reason = '';
  if (!res.ok) { try { reason = String((await res.json()).reason || ''); } catch (_) {} }
  if (res.status !== 200) console.log(JSON.stringify({ event: 'wallet-push', status: res.status, reason }));
  return json({ status: res.status, reason });
}

export async function repush(env) {
  const secret = String((env && env.WALLET_PUSH_SECRET) || '');
  if (!secret) return { skipped: 'not-configured' };
  const res = await fetch(String(env.REPUSH_URL || DEFAULT_REPUSH_URL), {
    method: 'POST',
    headers: { [SECRET_HEADER]: secret, 'user-agent': 'kiwi-wallet-push/1' },
  });
  return res.ok ? res.json() : { error: res.status };
}

export default {
  async fetch(request, env) {
    const path = new URL(request.url).pathname;
    if (path === '/health') return json({ ok: true, cert: !!(env && env.PASS_CERT), topic: !!(env && env.PASS_TYPE_ID), secret: !!(env && env.WALLET_PUSH_SECRET) });
    if (path !== '/push') return json({ error: 'not-found' }, 404);
    if (request.method !== 'POST') return json({ error: 'method' }, 405);
    return push(request, env);
  },

  async scheduled(_controller, env, ctx) {
    ctx.waitUntil(repush(env).then((r) => {
      if (r && (r.clients || r.error)) console.log(JSON.stringify({ event: 'wallet-repush', ...r }));
    }).catch(() => {}));
  },
};
