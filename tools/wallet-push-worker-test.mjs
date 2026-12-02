#!/usr/bin/env node
// The Wallet push relay (workers/wallet-push/): Apple takes a pass-update push
// only over TLS with the pass's own certificate ("the same certificate and
// private key that the creator of the pass used to sign the original", Apple,
// Adding a Web Service to Update Passes). The Worker holds it as an mTLS binding
// (PASS_CERT) and does one thing: POST {} for one push token on the pass topic.
// Its hourly cron asks Pages to re-tell the cards left unsent. Stubbed; nothing
// leaves the machine.
import assert from 'node:assert/strict';
import worker from '../workers/wallet-push/index.js';

let n = 0; const ok = (c, m) => { n++; assert.ok(c, m); };
const SECRET = 'relay-secret-0123456789abcdef';
const TOKEN = 'ab'.repeat(32);
let sent = [], apnsReply = () => new Response(null, { status: 200 });
const PASS_CERT = { fetch: async (url, init) => { sent.push({ url: String(url), init }); return apnsReply(); } };
const env = { PASS_CERT, PASS_TYPE_ID: 'pass.com.kiwios.loyalty', WALLET_PUSH_SECRET: SECRET };
const post = (body, secret = SECRET, e = env) => worker.fetch(new Request('https://kiwi-wallet-push.workers.dev/push', { method: 'POST', headers: { 'content-type': 'application/json', ...(secret ? { 'x-kiwi-wallet-secret': secret } : {}) }, body: JSON.stringify(body) }), e);

let r = await post({ token: TOKEN }, 'wrong');
ok(r.status === 401 && sent.length === 0, 'wrong secret: nothing sent');
r = await post({ token: TOKEN }, null);
ok(r.status === 401 && sent.length === 0, 'no secret');
r = await post({ token: TOKEN }, SECRET, { ...env, WALLET_PUSH_SECRET: '' });
ok(r.status === 503, 'no secret configured: closed');
for (const bad of ['', 'xyz', 'ab'.repeat(10), 'ab'.repeat(32) + '/../x', '../3/device/' + TOKEN])
  ok((await post({ token: bad })).status === 400, 'a token that is not hex is refused: ' + bad);
ok(sent.length === 0, 'the relay is not an open proxy');
r = await post({ token: TOKEN }, SECRET, { ...env, PASS_CERT: undefined });
ok(r.status === 503, 'no certificate bound: 503');

r = await post({ token: TOKEN, type: 'background' });
let body = await r.json();
ok(r.status === 200 && body.status === 200, 'APNs 200 comes back as status 200');
ok(sent.length === 1, 'one push');
ok(sent[0].url === 'https://api.push.apple.com/3/device/' + TOKEN, 'production APNs, the device token: ' + sent[0].url);
ok(sent[0].init.method === 'POST' && sent[0].init.body === '{}', 'an empty JSON dictionary');
ok(sent[0].init.headers['apns-topic'] === 'pass.com.kiwios.loyalty', 'the topic is the Worker\'s pass type id, never the caller\'s');
ok(sent[0].init.headers['apns-push-type'] === 'background' && sent[0].init.headers['apns-priority'] === '5', 'background, priority 5');
ok(!('authorization' in sent[0].init.headers), 'no JWT: the certificate authenticates');

sent = []; await post({ token: TOKEN, type: 'alert', topic: 'pass.evil' });
ok(sent[0].init.headers['apns-push-type'] === 'alert' && sent[0].init.headers['apns-priority'] === '10' && sent[0].init.headers['apns-topic'] === 'pass.com.kiwios.loyalty', 'alert allowed, topic fixed');
sent = []; await post({ token: TOKEN, type: 'voip' });
ok(sent[0].init.headers['apns-push-type'] === 'background', 'unknown type falls back to background');

apnsReply = () => new Response(JSON.stringify({ reason: 'Unregistered' }), { status: 410 });
body = await (await post({ token: TOKEN })).json();
ok(body.status === 410 && body.reason === 'Unregistered', 'APNs refusal is passed back: ' + JSON.stringify(body));
apnsReply = () => { throw new Error('tls'); };
r = await post({ token: TOKEN });
ok(r.status === 502, 'APNs unreachable: 502, Pages keeps the card unsent');

r = await worker.fetch(new Request('https://kiwi-wallet-push.workers.dev/health'), env);
body = await r.json();
ok(r.status === 200 && body.ok === true && body.cert === true && !JSON.stringify(body).includes('pass.com'), 'health says what is bound, no value: ' + JSON.stringify(body));
ok((await worker.fetch(new Request('https://kiwi-wallet-push.workers.dev/push'), env)).status === 405, 'GET /push refused');

/* the hourly cron asks Pages to re-tell unsent cards */
const outbound = []; const realFetch = globalThis.fetch;
globalThis.fetch = async (url, init) => { outbound.push({ url: String(url), init }); return new Response('{"clients":2,"apple":2}'); };
const waits = [];
await worker.scheduled({}, env, { waitUntil: (p) => waits.push(p) });
await Promise.all(waits);
globalThis.fetch = realFetch;
ok(outbound.length === 1 && outbound[0].url === 'https://kiwi-os.com/api/wallet/repush', 'cron calls the repush route');
ok(outbound[0].init.method === 'POST' && outbound[0].init.headers['x-kiwi-wallet-secret'] === SECRET, 'with the shared secret');
console.log('✓ wallet-push-worker: ' + n + ' checks');
