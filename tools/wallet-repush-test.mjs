#!/usr/bin/env node
// POST /api/wallet/repush (functions/api/wallet/repush.js): the relay Worker's
// hourly call. Every live Apple card on a device and left unsent (its push
// failed, or no relay existed yet) is told again. This is also how the cards frozen before the relay existed catch up.
// Guarded by the relay's shared secret; fetch is stubbed, nothing leaves.
import assert from 'node:assert/strict';
import { walletDb } from './wallet-d1-shim.mjs';
import { onRequestPost } from '../functions/api/wallet/repush.js';
import { walletOpen } from '../functions/_wallet-public.js';
import { issueCard, registerDevice, touchCards } from '../functions/api/wallet/_store.js';

let n = 0; const ok = (c, m) => { n++; assert.ok(c, m); };
const RELAY_URL = 'https://wallet-push.kiwi.test/push';
const SECRET = 'relay-secret-0123456789abcdef';
const RELAY = { WALLET_PUSH_URL: RELAY_URL, WALLET_PUSH_SECRET: SECRET };
let pushes = [];
globalThis.fetch = async (url, init = {}) => {
  if (String(url) === RELAY_URL) { pushes.push(JSON.parse(init.body).token); return new Response(JSON.stringify({ status: 200 })); }
  return new Response('{}');
};

const { sql, DB } = walletDb();
sql.prepare("INSERT INTO store_docs (merchant, feature, data, rev, updated_ts) VALUES ('pasta-corner','fidelity',?,1,1), ('pasta-corner','wallet',?,1,1)")
  .run(JSON.stringify({ model: 'visit', visit: { target: 10, reward: '1 offert' } }), JSON.stringify({ on: true, name: 'Pasta Corner' }));
for (const [id, s] of [['frozen', 3], ['fresh', 4], ['gone', 5], ['nodevice', 6]])
  sql.prepare("INSERT INTO clients (merchant, id, name, phone, stamps, updated_ts, srv_ts) VALUES ('pasta-corner',?,?,'0600000000',?,1,1)").run(id, id, s);
const card = async (clientId, balance, token) => {
  const c = await issueCard(DB, { merchant: 'pasta-corner', clientId, platform: 'apple' });
  if (balance != null) await touchCards(DB, 'pasta-corner', clientId, balance);
  if (token) await registerDevice(DB, { deviceId: 'd-' + clientId, serial: c.serial, pushToken: token });
  return c;
};
const frozen = await card('frozen', null, 'aa'.repeat(32));            // never told: last_balance ''
await card('fresh', 'visit:4/10:0', 'bb'.repeat(32));                    // already told
const gone = await card('gone', null, 'cc'.repeat(32));
sql.prepare('UPDATE wallet_cards SET revoked = 1 WHERE serial = ?').run(gone.serial);   // revoked
await card('nodevice', null, null);                                       // installed nowhere
const lastOf = (serial) => sql.prepare('SELECT last_balance FROM wallet_cards WHERE serial = ?').get(serial).last_balance;

const call = (env, secret) => onRequestPost({ request: new Request('https://kiwi-os.com/api/wallet/repush', { method: 'POST', headers: secret ? { 'x-kiwi-wallet-secret': secret } : {} }), env: { DB, ...env } });

let r = await call({}, SECRET);
ok(r.status === 503, 'no relay secret on the server: closed');
r = await call(RELAY, 'wrong');
ok(r.status === 401, 'wrong secret');
r = await call(RELAY, null);
ok(r.status === 401, 'no secret');
ok(pushes.length === 0, 'nothing sent before the secret matches');

r = await call(RELAY, SECRET);
const body = await r.json();
ok(r.status === 200, 'answered ' + JSON.stringify(body));
assert.deepEqual(pushes, ['aa'.repeat(32)]); n++;
ok(body.clients === 1 && body.apple === 1, 'one client, one iPhone told: ' + JSON.stringify(body));
ok(lastOf(frozen.serial) === 'visit:3/10:0', 'the frozen card now carries its balance');

pushes = [];
r = await call(RELAY, SECRET);
ok((await r.json()).clients === 0 && pushes.length === 0, 'a second run finds nothing left');
ok(!JSON.stringify(body).includes('aa'.repeat(8)), 'no push token in the answer');

ok(walletOpen('POST', '/api/wallet/repush') === true, 'the gate lets the Worker in (POST only)');
ok(walletOpen('GET', '/api/wallet/repush') === false, 'GET stays behind the gate');
console.log('✓ wallet-repush: ' + n + ' checks');
