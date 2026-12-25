#!/usr/bin/env node
/* Kiwi · un code d'appareil n'ouvre que son écran (30 nov. 2026).
 *
 * Une tablette de cuisine ou le téléphone d'un serveur devait recevoir les
 * identifiants du patron, ou un code de CAISSE : la cuisine gardait alors une
 * preuve de caisse qui ouvrait l'encaissement, les remboursements, le carnet
 * clients. Le tableau de bord crée maintenant des codes « Écran cuisine » et
 * « App serveur » (pairings.role). Tenu ici, sur les vraies routes et schema.sql :
 *   · le code cuisine pose `kiwi_kds`, jamais `kiwi_till` (et efface celui-ci) ;
 *   · la preuve cuisine ouvre kiwi-cuisine, GET /api/config, la file en mode
 *     cuisine et le ticket de la ligne directe de SON commerce (24 déc. 2026) ;
 *     ni la caisse, ni le tableau de bord, ni une API de caisse ;
 *   · sur la file, elle n'envoie que les gestes du passe ;
 *   · un autre commerce, un appareil retiré, un dépairage général la coupent ;
 *   · chaque écran refuse le code d'un autre, sans le consommer ;
 *   · le code serveur ne pose aucune preuve, sert à plusieurs serveurs, et ne
 *     remet jamais le compteur d'essais à zéro ;
 *   · une base pas encore migrée (sans `role`) garde les codes de caisse. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const imp = (p) => import(pathToFileURL(path.join(ROOT, p)).href);
let n = 0;
const check = (ok, label, detail) => { assert.ok(ok, label + (detail ? ' · ' + detail : '')); n++; console.log('  ✓ ' + label); };

function makeEnv(schema = fs.readFileSync(path.join(ROOT, 'schema.sql'), 'utf8')) {
  const db = new DatabaseSync(':memory:');
  db.exec(schema);
  const stmt = (q, p = []) => {
    const st = db.prepare(q);
    return {
      bind(...b) { return stmt(q, b.map((x) => (x === undefined ? null : x))); },
      async first(col) { const r = st.get(...p); return r === undefined ? null : (col ? r[col] : r); },
      async all() { return { results: st.all(...p), meta: {} }; },
      async run() { const r = st.run(...p); return { success: true, meta: { changes: Number(r.changes), last_row_id: Number(r.lastInsertRowid) } }; },
    };
  };
  return { env: { AUTH_SECRET: 'kitchen-proof-fixture-0123456789abcdef', DB: { prepare: (q) => stmt(q) } }, db };
}

const lib = await imp('functions/auth/_lib.js');
const kds = await imp('functions/auth/_kitchen-proof.js');
const { onRequest: middleware } = await imp('functions/_middleware.js');
const create = await imp('functions/api/pair/create.js');
const redeem = await imp('functions/api/pair/redeem.js');
const queue = await imp('functions/api/order/queue.js');
const ticket = await imp('functions/api/live/ticket.js');

const { env, db } = makeEnv();
const now = Date.now();
db.prepare("INSERT INTO accounts (id, email, business, salt, hash, created_ts, status) VALUES ('acc-own', 'owner@cafe.invalid', 'Cafe Test', 'x', 'y', ?, 'active')").run(now);
for (const [m, acc] of [['cafe-test', 'acc-own'], ['other-shop', null]]) {
  db.prepare("INSERT INTO merchant_config (merchant, features, status, account_id, updated_ts) VALUES (?, '{}', 'active', ?, ?)").run(m, acc, now);
}
const owner = { [lib.SESS_COOKIE]: await lib.makeSession('acc-own', env.AUTH_SECRET) };

let ip = 10;
function req(url, { method = 'GET', body, cookies = {}, doc = false, from } = {}) {
  const h = new Headers({ 'CF-Connecting-IP': from || '198.51.100.' + (ip++ % 250), Origin: 'https://kiwi-os.com' });
  const c = Object.entries(cookies).filter(([, v]) => v).map(([k, v]) => `${k}=${v}`).join('; ');
  if (c) h.set('Cookie', c);
  h.set('Accept', doc ? 'text/html' : 'application/json');
  if (doc) h.set('Sec-Fetch-Dest', 'document');
  if (body !== undefined) h.set('Content-Type', 'application/json');
  return new Request('https://kiwi-os.com' + url, { method, headers: h, body: body === undefined ? undefined : JSON.stringify(body) });
}
const run = (handler, request, e = env) => handler({ request, env: e, waitUntil() {}, next: async () => new Response('next') });
const setCookies = (res) => (res.headers.getSetCookie ? res.headers.getSetCookie() : [res.headers.get('Set-Cookie') || '']);
const cookieValue = (res, name) => {
  const line = setCookies(res).find((c) => c.startsWith(name + '='));
  return line ? line.slice(name.length + 1).split(';')[0] : null;
};
async function makeCode(role, e = env, cookies = owner) {
  const res = await run(create.onRequestPost, req('/api/pair/create', { method: 'POST', body: { merchant: 'cafe-test', name: 'Cafe Test', role }, cookies }), e);
  return { res, body: await res.json() };
}
async function use(code, extra = {}, e = env, from) {
  const res = await run(redeem.onRequestPost, req('/api/pair/redeem', { method: 'POST', body: { code, ...extra }, from }), e);
  return { res, body: await res.json() };
}
const live = (code) => !!db.prepare('SELECT 1 FROM pairings WHERE code = ? AND used_ts IS NULL').get(code);

console.log('Codes d\'appareil · création');
const till = await makeCode(undefined);
check(till.body.ok && !till.body.role, 'a caisse code keeps its old shape');
const kitchen = await makeCode('cuisine');
check(kitchen.body.ok && kitchen.body.role === 'cuisine', 'the owner creates a kitchen code');
check(live(till.body.code), 'a kitchen code does not cancel the caisse code being typed');
const kitchen2 = await makeCode('cuisine');
check(!live(kitchen.body.code) && live(kitchen2.body.code), 'a new kitchen code replaces the previous kitchen code');
const stranger = await run(create.onRequestPost, req('/api/pair/create', { method: 'POST', body: { merchant: 'cafe-test', role: 'cuisine' } }));
check(stranger.status === 401, 'nobody but the owner or an operator creates one', String(stranger.status));

console.log('Chaque écran refuse le code d\'un autre, sans le consommer');
let r = await use(till.body.code, { want: 'cuisine' });
check(r.res.status === 422 && r.body.error === 'code-for-caisse' && live(till.body.code), 'the kitchen pad refuses a caisse code and leaves it usable');
r = await use(till.body.code, { want: 'staff' });
check(r.body.error === 'code-for-caisse' && live(till.body.code), 'so does the app\'s code entry');
r = await use(kitchen2.body.code);
check(r.res.status === 422 && r.body.error === 'code-for-cuisine' && live(kitchen2.body.code), 'the caisse refuses a kitchen code');

console.log('Le code cuisine pose la preuve cuisine, jamais celle de la caisse');
r = await use(kitchen2.body.code, { want: 'staff', terminalId: 'term_kitchen0000000001' });
check(r.res.ok && r.body.role === 'cuisine' && r.body.merchant === 'cafe-test', 'the app redeems it as a kitchen');
const kdsProof = cookieValue(r.res, kds.KDS_COOKIE);
check(!!kdsProof, 'it sets kiwi_kds');
check(cookieValue(r.res, lib.TILL_COOKIE) === '', 'and clears any till proof the device held');
check(!live(kitchen2.body.code), 'the kitchen code is single use');
const device = db.prepare("SELECT label FROM till_devices WHERE merchant = 'cafe-test' AND device_id = 'term_kitchen0000000001'").get();
check(device && device.label === 'Écran cuisine', 'the screen is listed under the store\'s devices, by name');

const kc = { [kds.KDS_COOKIE]: kdsProof, [lib.TILL_STORE_COOKIE]: 'cafe-test' };
async function gate(p, opts = {}) {
  let passed = false;
  const res = await middleware({ request: req(p, { cookies: kc, ...opts }), env, waitUntil() {}, next: async () => { passed = true; return new Response('app'); } });
  return { passed, status: res.status };
}
console.log('La preuve cuisine ouvre la cuisine, et rien d\'autre');
check((await gate('/kiwi-cuisine', { doc: true })).passed, 'it opens /kiwi-cuisine');
check((await gate('/api/config?merchant=cafe-test')).passed, 'and GET /api/config');
check((await gate('/api/order/queue?merchant=cafe-test&role=kitchen')).passed, 'and the order queue');
check((await gate('/api/live/ticket?merchant=cafe-test&role=cuisine')).passed, 'and the pass to its live line');
check(!(await gate('/api/live/ticket?merchant=cafe-test&role=cuisine', { method: 'POST', body: {} })).passed, 'read only');
{
  const pass = async (merchant, role) => { const r = await run(ticket.onRequestGet, req('/api/live/ticket?merchant=' + merchant + '&role=' + role, { cookies: kc })); return [r.status, (await r.json()).merchant || '']; };
  assert.deepEqual(await pass('cafe-test', 'cuisine'), [200, 'cafe-test']); check(true, 'the pass names its own store');
  assert.equal((await pass('other-shop', 'cuisine'))[0], 403); check(true, 'never another store');
  for (const role of ['caisse', 'service', 'dashboard']) assert.equal((await pass('cafe-test', role))[0], 403, role); check(true, 'and never as a caisse, a waiter or the owner');
}
check(!(await gate('/kiwi-caisse', { doc: true })).passed, 'never the caisse page');
check(!(await gate('/dashboard.html', { doc: true })).passed, 'never the dashboard');
for (const p of ['/api/me', '/api/store?merchant=cafe-test&feature=team', '/api/clients?merchant=cafe-test', '/api/cash-sessions?merchant=cafe-test', '/api/pin/verify']) {
  check(!(await gate(p)).passed, 'never ' + p.split('?')[0]);
}
check(!(await gate('/api/config?merchant=cafe-test', { method: 'POST', body: {} })).passed, 'never a write to /api/config');
const fakeReq = (p) => req(p, { cookies: kc });
check(!(await lib.isTillFor(fakeReq('/api/sale'), env, 'cafe-test')), 'no till check accepts it (sales, refunds, cancels)');
check((await lib.entitledMerchant(fakeReq('/x'), env, 'cafe-test', { allowTill: true })) === '', 'entitledMerchant with allowTill refuses it');
check(await kds.isKitchenFor(fakeReq('/x'), env, 'cafe-test'), 'the kitchen check accepts it for its own store');
check(!(await kds.isKitchenFor(fakeReq('/x'), env, 'other-shop')), 'and refuses it for another store');

console.log('Sur la file, seulement les gestes du passe');
const g = kds.kitchenGesture;
check(g({ merchant: 'm', id: 'o1', status: 'ready', station: 'grill' }) && g({ merchant: 'm', id: 'o1', status: 'cooking' })
  && g({ merchant: 'm', id: 'o1', status: 'recall' }) && g({ merchant: 'm', id: 'o1', status: 'served' }), 'take, ready, recall and served pass');
check(g({ merchant: 'm', fireCourse: { id: 'o1', crs: 2 } }) && g({ merchant: 'm', ackVoid: { orderId: 'o1', action: 'accept' } }), 'firing a course and acknowledging a void pass');
for (const [body, label] of [
  [{ merchant: 'm', id: 'o1', status: 'accepted' }, 'accepting an order'],
  [{ merchant: 'm', id: 'o1', status: 'rejected' }, 'rejecting an order'],
  [{ merchant: 'm', id: 'o1', status: 'archived' }, 'archiving a takeaway'],
  [{ merchant: 'm', create: { id: 'x' } }, 'creating a priced ticket'],
  [{ merchant: 'm', voidLine: { orderId: 'o1' } }, 'voiding a line'],
  [{ merchant: 'm', closeSession: 's1' }, 'settling a table'],
  [{ merchant: 'm', id: 'o1', status: 'ready', closeTable: '4' }, 'a gesture with a settlement riding along'],
  [{ merchant: 'm', away: true }, 'marking the till away'],
]) check(!g(body), 'refused: ' + label);
const qPost = async (body) => run(queue.onRequestPost, req('/api/order/queue', { method: 'POST', body: { merchant: 'cafe-test', ...body }, cookies: kc }));
let q = await qPost({ create: { id: 'tk-1', lines: [] } });
check(q.status === 403 && (await q.json()).error === 'kitchen-gesture-only', 'the queue refuses a till ticket from the kitchen');
q = await qPost({ id: 'ord-missing-0001', status: 'ready' });
check(q.status !== 403, 'and lets a kitchen bump reach its handler', String(q.status));
q = await run(queue.onRequestGet, req('/api/order/queue?merchant=cafe-test', { cookies: kc }));
check(q.status === 200, 'the kitchen reads the queue', String(q.status));
q = await run(queue.onRequestGet, req('/api/order/queue?merchant=other-shop', { cookies: kc }));
check(q.status === 403, 'but not another store\'s queue', String(q.status));

console.log('Retirer l\'écran, ou tout dépairer, le coupe');
db.prepare("UPDATE till_devices SET revoked_ts = ? WHERE merchant = 'cafe-test' AND device_id = 'term_kitchen0000000001'").run(now);
lib.forgetTillDevice('cafe-test', 'term_kitchen0000000001');
check(!(await kds.isKitchenFor(fakeReq('/x'), env, 'cafe-test')), 'a removed kitchen screen is out');
db.prepare("UPDATE till_devices SET revoked_ts = NULL WHERE merchant = 'cafe-test'").run();
lib.forgetTillDevice('cafe-test', 'term_kitchen0000000001');
check(await kds.isKitchenFor(fakeReq('/x'), env, 'cafe-test'), 'and back once the owner lets it in again');
db.prepare("UPDATE merchant_config SET till_epoch = 1 WHERE merchant = 'cafe-test'").run();
lib.forgetTillEpoch && lib.forgetTillEpoch('cafe-test');
check(!(await kds.isKitchenFor(fakeReq('/x'), env, 'cafe-test')), '« unpair everything » cuts the kitchen too');

console.log('Le code serveur n\'ouvre rien par lui-même');
const waiter = await makeCode('serveur');
check(waiter.body.ok && waiter.body.role === 'serveur', 'the owner creates a waiter code');
r = await use(waiter.body.code, { want: 'cuisine' });
check(r.body.error === 'code-for-serveur', 'the kitchen pad refuses it');
const from = '192.0.2.77';
r = await use(waiter.body.code, { want: 'staff' }, env, from);
check(r.res.ok && r.body.role === 'serveur' && r.body.merchant === 'cafe-test', 'the app opens the waiter app with it');
check(!cookieValue(r.res, kds.KDS_COOKIE) && !cookieValue(r.res, lib.TILL_COOKIE), 'no device proof comes with it');
check(live(waiter.body.code), 'it stays usable for the next waiter');
for (let i = 0; i < 12; i++) await use(waiter.body.code, { want: 'staff' }, env, from);
r = await use(waiter.body.code, { want: 'staff' }, env, from);
check(r.res.ok, 'a whole team behind one Wi-Fi scans it without being locked out');
for (let i = 0; i < 4; i++) await use('000000', { want: 'staff' }, env, '192.0.2.88');
await use(waiter.body.code, { want: 'staff' }, env, '192.0.2.88');
const fails = db.prepare("SELECT fails FROM pair_attempts WHERE ip = '192.0.2.88'").get();
check(fails && fails.fails >= 4, 'and a valid scan never wipes the wrong guesses before it', JSON.stringify(fails));

/* Jon's Burgers, 4 déc. 2026 : la tablette de cuisine attendait un code que seul
   le patron, connecté au tableau de bord, pouvait créer, et qui meurt en quinze
   minutes. La caisse appairée du même magasin en crée un sur place : un code
   cuisine seulement, pour son propre magasin, jamais un code de caisse ni de salle. */
console.log('La caisse appairée crée un code cuisine, et rien d\'autre');
const tillCode = await makeCode(undefined);
r = await use(tillCode.body.code, { terminalId: 'term_counter00000000001' });
const tillProof = cookieValue(r.res, lib.TILL_COOKIE);
assert.ok(r.res.ok && tillProof, 'fixture: a paired till');
const fromTill = { [lib.TILL_COOKIE]: tillProof, [lib.TILL_STORE_COOKIE]: 'cafe-test' };
const tillMade = await makeCode('cuisine', env, fromTill);
check(tillMade.body.ok && tillMade.body.role === 'cuisine', 'a paired till creates a kitchen code for its store', JSON.stringify(tillMade.body));
r = await use(tillMade.body.code, { want: 'cuisine', terminalId: 'term_kitchen0000000002' });
check(r.res.ok && r.body.merchant === 'cafe-test' && !!cookieValue(r.res, kds.KDS_COOKIE), 'and the kitchen tablet pairs with it, to the same store');
const tillCaisse = await makeCode(undefined, env, fromTill);
check(tillCaisse.res.status === 401 && !tillCaisse.body.code, 'a till never creates a caisse code (it would clone itself)', String(tillCaisse.res.status));
const tillWaiter = await makeCode('serveur', env, fromTill);
check(tillWaiter.res.status === 401 && !tillWaiter.body.code, 'nor a waiter code', String(tillWaiter.res.status));
const elsewhere = await run(create.onRequestPost, req('/api/pair/create', { method: 'POST', body: { merchant: 'other-shop', name: 'Other', role: 'cuisine' }, cookies: { [lib.TILL_COOKIE]: tillProof, [lib.TILL_STORE_COOKIE]: 'other-shop' } }));
check(elsewhere.status === 401, 'nor a kitchen code for another store', String(elsewhere.status));

console.log('Base pas encore migrée : les codes de caisse marchent comme avant');
const oldSchema = fs.readFileSync(path.join(ROOT, 'schema.sql'), 'utf8').replace(/,\s*--[^\n]*\n\s*role\s+TEXT\n\);/, '\n);');
assert.ok(!/pairings[^;]*role\s+TEXT/.test(oldSchema), 'fixture: the old schema has no role column');
const old = makeEnv(oldSchema);
old.db.prepare("INSERT INTO accounts (id, email, business, salt, hash, created_ts, status) VALUES ('acc-own', 'owner@cafe.invalid', 'Cafe Test', 'x', 'y', ?, 'active')").run(now);
old.db.prepare("INSERT INTO merchant_config (merchant, features, status, account_id, updated_ts) VALUES ('cafe-test', '{}', 'active', 'acc-own', ?)").run(now);
const oldTill = await makeCode(undefined, old.env);
check(oldTill.body.ok, 'a caisse code is still created');
const oldKitchen = await makeCode('cuisine', old.env);
check(oldKitchen.res.status === 503 && oldKitchen.body.error === 'pairing-role-unavailable', 'a kitchen code waits for the migration instead of becoming a caisse code');
r = await use(oldTill.body.code, {}, old.env);
check(r.res.ok && !!cookieValue(r.res, lib.TILL_COOKIE), 'and the caisse code still pairs a till');

console.log(`\n${n} checks · un code d'appareil n'ouvre que son écran`);
