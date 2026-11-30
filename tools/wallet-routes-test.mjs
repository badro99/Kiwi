#!/usr/bin/env node
// The public Wallet routes (functions/api/wallet/): the enrollment page's POST,
// the receipt claim, the till QR, Apple's pass web service, the strip image and
// the web card. Run in process against schema.sql on node:sqlite.
// Spec: docs/superpowers/specs/2026-11-27-wallet-loyalty-card-design.md.
import assert from 'node:assert/strict';
import { walletDb } from './wallet-d1-shim.mjs';
import * as enroll from '../functions/api/wallet/enroll.js';
import * as service from '../functions/api/wallet/v1/[[path]].js';
import * as strip from '../functions/api/wallet/strip/[[path]].js';
import * as cardRoute from '../functions/api/wallet/card.js';
import { mintTillToken, cardsForClient } from '../functions/api/wallet/_store.js';

let pass = 0;
const ok = async (name, fn) => { await fn(); pass++; console.log('  ✓', name); };
const FID = { model: 'visit', visit: { target: 10, reward: '1 offert' }, amount: { perMad: 1, threshold: 100, reward: '−10 %' }, product: { item: 'Café', target: 10, reward: '1 offert' } };

function world({ walletOn = true, apple = false } = {}) {
  const { DB, sql } = walletDb();
  const put = (merchant, feature, data) => sql.prepare('INSERT INTO store_docs (merchant, feature, data, rev, updated_ts) VALUES (?,?,?,1,1)').run(merchant, feature, JSON.stringify(data));
  put('pasta-corner', 'fidelity', FID);
  put('pasta-corner', 'wallet', { on: walletOn, name: 'Pasta Corner', color: '#B3261E', bg: '#FFF8F0' });
  put('no-wallet', 'fidelity', FID);
  const env = { DB, AUTH_SECRET: 'test-secret' };
  if (apple) Object.assign(env, { WALLET_APPLE_PASS_TYPE_ID: 'pass.com.kiwios.test', WALLET_APPLE_CERT_PEM: 'x', WALLET_APPLE_KEY_PEM: 'x', APNS_TEAM_ID: 'TEAM' });
  return { DB, sql, env };
}
const ctx = (env, method, url, body, headers = {}) => ({
  env, params: {}, waitUntil() {},
  request: new Request('https://kiwi-os.com' + url, { method, headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': headers.ip || '10.0.0.1', ...headers }, ...(body ? { body: JSON.stringify(body) } : {}) }),
});
const post = async (w, body, headers) => { const r = await enroll.onRequestPost(ctx(w.env, 'POST', '/api/wallet/enroll', body, headers)); return { status: r.status, body: await r.json() }; };
const clientRows = (w) => w.sql.prepare("SELECT id, name, phone, stamps, source FROM clients WHERE merchant = 'pasta-corner' AND deleted = 0").all();

await ok('a new phone gets a client record and a web card', async () => {
  const w = world();
  const r = await post(w, { merchant: 'pasta-corner', name: 'Salma Idrissi', phone: '06 12 34 56 78', consent: true });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.match(r.body.offers.web, /^https:\/\/kiwi-os\.com\/carte\/pasta-corner\/[a-z0-9]+\?t=[a-z0-9]{32}$/);
  assert.equal(r.body.offers.apple, undefined); assert.equal(r.body.offers.google, undefined);
  const rows = clientRows(w);
  assert.equal(rows.length, 1); assert.equal(rows[0].name, 'Salma Idrissi'); assert.equal(rows[0].source, 'wallet');
});

await ok('the first name is optional: a number alone gets a card and a record without a name', async () => {
  const w = world();
  for (const name of [undefined, '', '   ']) {
    const phone = '06' + String(10000000 + Math.floor(Math.random() * 89999999));
    const r = await post(w, { merchant: 'pasta-corner', ...(name === undefined ? {} : { name }), phone, consent: true });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.ok(r.body.offers && r.body.offers.web, JSON.stringify(r.body));
  }
  const rows = clientRows(w);
  assert.equal(rows.length, 3);
  assert.ok(rows.every((row) => row.name === ''), JSON.stringify(rows));   // not « Client », which the card would print as a first name
});

await ok('a receipt sign-up without a name stores no stand-in name either', async () => {
  const w = world();
  addSale(w, 'sale-ref-0a1b2c3d-856f-e05a-4a18-ae36-d2d316c27700');
  const r = await post(w, { merchant: 'pasta-corner', phone: '0655500011', consent: true, r: 'sale-ref-0a1b2c3d-856f-e05a-4a18-ae36-d2d316c27700' });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(clientRows(w)[0].name, '');
});

await ok('a phone already in the book reveals nothing and gets no card', async () => {
  const w = world();
  await post(w, { merchant: 'pasta-corner', name: 'Salma Idrissi', phone: '0612345678', consent: true });
  w.sql.prepare("UPDATE clients SET stamps = 7 WHERE merchant = 'pasta-corner'").run();
  const r = await post(w, { merchant: 'pasta-corner', name: 'Someone', phone: '+212 6 12 34 56 78', consent: true });
  assert.equal(r.status, 200); assert.equal(r.body.exists, true);
  assert.equal(r.body.offers, undefined);
  const text = JSON.stringify(r.body);
  assert.ok(!/Salma|7/.test(text), text);
  assert.equal(clientRows(w).length, 1);
});

await ok('a shop without the Wallet card switched on refuses', async () => {
  const w = world({ walletOn: false });
  assert.equal((await post(w, { merchant: 'pasta-corner', name: 'A', phone: '0611111111', consent: true })).status, 404);
  assert.equal((await post(w, { merchant: 'no-wallet', name: 'A', phone: '0611111111', consent: true })).status, 404);
});

await ok('a bad phone is a 400', async () => {
  const w = world();
  assert.equal((await post(w, { merchant: 'pasta-corner', name: 'A', phone: 'abc', consent: true })).status, 400);
});

function addSale(w, id, { ts = Date.now() - 3600_000, voided = false, ref = '43015' } = {}) {
  w.sql.prepare('INSERT INTO sales (id, merchant, amount, amount_cents, method, ref, ts, void_ts) VALUES (?,?,?,?,?,?,?,?)')
    .run(id, 'pasta-corner', 120, 12000, 'cash', ref, ts, voided ? Date.now() : null);
}

await ok('a receipt QR credits its visit to a new card, once', async () => {
  const w = world();
  addSale(w, 'sale-ref-0a1b2c3d-856f-e05a-4a18-ae36-d2d316c27700');
  const r = await post(w, { merchant: 'pasta-corner', name: 'Yassine', phone: '0622222222', consent: true, r: 'sale-ref-0a1b2c3d-856f-e05a-4a18-ae36-d2d316c27700' });
  assert.equal(r.status, 200, JSON.stringify(r.body)); assert.equal(r.body.credited, true); assert.ok(r.body.offers.web);
  assert.equal(clientRows(w)[0].stamps, 1);
  const again = await post(w, { merchant: 'pasta-corner', name: 'Other', phone: '0633333333', consent: true, r: 'sale-ref-0a1b2c3d-856f-e05a-4a18-ae36-d2d316c27700' });
  assert.equal(again.body.already, true);
  assert.equal(clientRows(w).length, 1);
});

await ok('a receipt whose sale already had a client is not credited again', async () => {
  const w = world();
  addSale(w, 'sale-ref-1b2c3d4e-856f-e05a-4a18-ae36-d2d316c27701', { ref: '43016' });
  w.sql.prepare("INSERT INTO client_purchase_events (merchant, ref, client_id, created_ts, sale_ref) VALUES ('pasta-corner', 'sale-ref-1b2c3d4e-856f-e05a-4a18-ae36-d2d316c27701', 'c-old', 1, '43016')").run();
  const r = await post(w, { merchant: 'pasta-corner', name: 'Y', phone: '0644444444', consent: true, r: 'sale-ref-1b2c3d4e-856f-e05a-4a18-ae36-d2d316c27701' });
  assert.equal(r.body.already, true);
});

await ok('a sale id without its random part (computable from a ticket number) is refused', async () => {
  const w = world();
  addSale(w, 'sale-ref-62bbb5f0-43021', { ref: '43021' });
  const r = await post(w, { merchant: 'pasta-corner', name: 'Y', phone: '0657575757', consent: true, r: 'sale-ref-62bbb5f0-43021' });
  assert.equal(r.status, 410); assert.equal(r.body.error, 'receipt-unusable');
});

await ok('a receipt whose shop hash is short (live-link does not zero-pad it) still credits', async () => {
  const w = world();
  const id = 'sale-ref-a1b2c3d-856f-e05a-4a18-ae36-d2d316c27799';   /* 7 hex digits: 1 sale in 16 */
  addSale(w, id, { ref: '43099' });
  const r = await post(w, { merchant: 'pasta-corner', name: 'Y', phone: '0659595959', consent: true, r: id });
  assert.equal(r.status, 200); assert.equal(r.body.credited, true);
});

await ok('a voided, foreign or week-old receipt is refused', async () => {
  const w = world();
  addSale(w, 'sale-ref-2c3d4e5f-856f-e05a-4a18-ae36-d2d316c27702', { voided: true });
  addSale(w, 'sale-ref-3d4e5f60-856f-e05a-4a18-ae36-d2d316c27703', { ts: Date.now() - 8 * 86400_000 });
  for (const id of ['sale-ref-2c3d4e5f-856f-e05a-4a18-ae36-d2d316c27702', 'sale-ref-3d4e5f60-856f-e05a-4a18-ae36-d2d316c27703', 'sale-ref-60718293-856f-e05a-4a18-ae36-d2d316c27706']) {
    const r = await post(w, { merchant: 'pasta-corner', name: 'Y', phone: '0655555555', consent: true, r: id });
    assert.equal(r.status, 410, id); assert.equal(r.body.error, 'receipt-unusable');
  }
});

await ok('a receipt scanned by a known phone credits the stamp but hands no card', async () => {
  const w = world();
  await post(w, { merchant: 'pasta-corner', name: 'Salma', phone: '0612345678', consent: true });
  addSale(w, 'sale-ref-4e5f6071-856f-e05a-4a18-ae36-d2d316c27704', { ref: '43017' });
  const r = await post(w, { merchant: 'pasta-corner', name: 'x', phone: '0612345678', consent: true, r: 'sale-ref-4e5f6071-856f-e05a-4a18-ae36-d2d316c27704' });
  assert.equal(r.body.credited, true); assert.equal(r.body.exists, true); assert.equal(r.body.offers, undefined);
  assert.equal(clientRows(w)[0].stamps, 1);
});

await ok('the till QR hands the attached client their own card, once', async () => {
  const w = world();
  await post(w, { merchant: 'pasta-corner', name: 'Salma', phone: '0612345678', consent: true });
  const id = clientRows(w)[0].id;
  const t = await mintTillToken(w.DB, 'pasta-corner', id);
  const r = await post(w, { merchant: 'pasta-corner', t });
  assert.equal(r.status, 200, JSON.stringify(r.body)); assert.ok(r.body.offers.web);
  assert.equal((await post(w, { merchant: 'pasta-corner', t })).status, 410);
  const other = await mintTillToken(w.DB, 'pasta-corner', id);
  assert.equal((await post(w, { merchant: 'no-wallet', t: other })).status, 404);
});

await ok('with the Apple certificate configured, the offer includes the .pkpass link', async () => {
  const w = world({ apple: true });
  const r = await post(w, { merchant: 'pasta-corner', name: 'Nora', phone: '0666666666', consent: true });
  assert.match(r.body.offers.apple, /^https:\/\/kiwi-os\.com\/api\/wallet\/v1\/download\/[a-z0-9]+\.pkpass\?t=[a-z0-9]{32}$/);
});

await ok('thirty sign-ups an hour per address and shop, known number or not, then 429', async () => {
  const w = world();
  await post(w, { merchant: 'pasta-corner', name: 'Salma', phone: '0612345678', consent: true }, { ip: '10.1.1.1' });
  for (let i = 0; i < 29; i++) assert.equal((await post(w, { merchant: 'pasta-corner', name: 'N', phone: '06' + String(10000000 + i), consent: true }, { ip: '10.9.9.9' })).status, 200);
  assert.equal((await post(w, { merchant: 'pasta-corner', name: 'x', phone: '0612345678', consent: true }, { ip: '10.9.9.9' })).body.exists, true);
  const known = await post(w, { merchant: 'pasta-corner', name: 'x', phone: '0612345678', consent: true }, { ip: '10.9.9.9' });
  const fresh = await post(w, { merchant: 'pasta-corner', name: 'x', phone: '0698989898', consent: true }, { ip: '10.9.9.9' });
  assert.equal(known.status, 429); assert.equal(fresh.status, 429, 'a new number is stopped at the same point');
  assert.deepEqual(known.body, fresh.body);
});

await ok('consent is checked by the server, before the number is looked up', async () => {
  const w = world();
  await post(w, { merchant: 'pasta-corner', name: 'Salma', phone: '0612345678', consent: true });
  const known = await post(w, { merchant: 'pasta-corner', name: 'x', phone: '0612345678' }, { ip: '10.6.6.6' });
  const fresh = await post(w, { merchant: 'pasta-corner', name: 'x', phone: '0698989898', consent: false }, { ip: '10.6.6.6' });
  assert.equal(fresh.status, 400); assert.equal(fresh.body.error, 'consent-required');
  assert.deepEqual(known.body, fresh.body);
  assert.equal(clientRows(w).length, 1, 'no record without consent');
});

await ok('the answer carries the card as the customer will see it (a points shop credits points, not "1")', async () => {
  const w = world();
  w.sql.prepare("UPDATE store_docs SET data = ? WHERE merchant = 'pasta-corner' AND feature = 'fidelity'").run(JSON.stringify({ ...FID, model: 'amount', amount: { perMad: 1, threshold: 300, reward: '−10 %' } }));
  addSale(w, 'sale-ref-5f607182-856f-e05a-4a18-ae36-d2d316c27710', { ref: '43110' });
  const r = await post(w, { merchant: 'pasta-corner', name: 'Hind', phone: '0671717171', consent: true, r: 'sale-ref-5f607182-856f-e05a-4a18-ae36-d2d316c27710' });
  assert.equal(r.body.credited, true);
  assert.equal(r.body.card.model, 'amount'); assert.equal(r.body.card.balance, 120); assert.equal(r.body.card.target, 300);
  assert.equal(r.body.card.firstName, 'Hind');
});

await ok('a purchase that cannot be recorded gives the receipt back and still hands the card', async () => {
  const w = world();
  addSale(w, 'sale-ref-60718293-856f-e05a-4a18-ae36-d2d316c27711', { ref: '43111' });
  w.sql.exec("CREATE TRIGGER boom BEFORE INSERT ON client_purchase_events BEGIN SELECT RAISE(ABORT, 'boom'); END;");
  const r = await post(w, { merchant: 'pasta-corner', name: 'Ali', phone: '0672727272', consent: true, r: 'sale-ref-60718293-856f-e05a-4a18-ae36-d2d316c27711' });
  assert.equal(r.status, 200, JSON.stringify(r.body)); assert.ok(r.body.offers.web, 'the new client still gets a card');
  assert.notEqual(r.body.credited, true);
  assert.equal(w.sql.prepare('SELECT COUNT(*) AS n FROM wallet_claims').get().n, 0, 'the receipt is free to claim again');
  w.sql.exec('DROP TRIGGER boom');
  const again = await post(w, { merchant: 'pasta-corner', name: 'Ali', phone: '0672727272', consent: true, r: 'sale-ref-60718293-856f-e05a-4a18-ae36-d2d316c27711' });
  assert.equal(again.body.credited, true);
});

await ok('a receipt is good for 48 hours, and one number claims at most two a day', async () => {
  const w = world();
  addSale(w, 'sale-ref-71829304-856f-e05a-4a18-ae36-d2d316c27712', { ref: '43112', ts: Date.now() - 3 * 86400_000 });
  assert.equal((await post(w, { merchant: 'pasta-corner', name: 'Y', phone: '0673737373', consent: true, r: 'sale-ref-71829304-856f-e05a-4a18-ae36-d2d316c27712' })).body.error, 'receipt-unusable');
  for (const [i, id] of ['sale-ref-8293a4b5-856f-e05a-4a18-ae36-d2d316c27713', 'sale-ref-93a4b5c6-856f-e05a-4a18-ae36-d2d316c27714', 'sale-ref-a4b5c6d7-856f-e05a-4a18-ae36-d2d316c27715'].entries()) {
    addSale(w, id, { ref: '4312' + i });
    const r = await post(w, { merchant: 'pasta-corner', name: 'Y', phone: '0674747474', consent: true, r: id });
    if (i < 2) assert.equal(r.body.credited, true, id);
    else { assert.equal(r.status, 429); assert.equal(r.body.error, 'claim-limit'); }
  }
});

await ok('the limits count the shop by its canonical name, and the claim cap holds under simultaneous scans', async () => {
  const w = world();
  for (let i = 0; i < 30; i++) await post(w, { merchant: i % 2 ? 'Pasta-Corner ' : 'pasta-corner', name: 'N', phone: '06' + String(20000000 + i), consent: true }, { ip: '10.7.7.7' });
  assert.equal((await post(w, { merchant: 'PASTA-CORNER', name: 'N', phone: '0629999999', consent: true }, { ip: '10.7.7.7' })).status, 429, 'case and spaces do not open a second budget');
  const ids = ['sale-ref-b5c6d7e8-856f-e05a-4a18-ae36-d2d316c27720', 'sale-ref-c6d7e8f9-856f-e05a-4a18-ae36-d2d316c27721', 'sale-ref-d7e8f90a-856f-e05a-4a18-ae36-d2d316c27722', 'sale-ref-e8f90a1b-856f-e05a-4a18-ae36-d2d316c27723'];
  ids.forEach((id, i) => addSale(w, id, { ref: '4320' + i }));
  await post(w, { merchant: 'pasta-corner', name: 'Z', phone: '0675757575', consent: true }, { ip: '10.8.8.1' });
  const all = await Promise.all(ids.map((id, i) => post(w, { merchant: 'pasta-corner', name: 'Z', phone: '0675757575', consent: true, r: id }, { ip: '10.8.8.' + (i + 2) })));
  assert.equal(all.filter((r) => r.body.credited).length, 2, JSON.stringify(all.map((r) => r.body)));
  assert.equal(all.filter((r) => r.body.error === 'claim-limit').length, 2);
});

await ok('a nameless sign-up is refused before the number is looked up', async () => {
  const w = world();
  await post(w, { merchant: 'pasta-corner', name: 'Salma', phone: '0612345678', consent: true });
  const known = await post(w, { merchant: 'pasta-corner', name: '', phone: '0612345678' }, { ip: '10.4.4.4' });
  const fresh = await post(w, { merchant: 'pasta-corner', name: '', phone: '0698989898' }, { ip: '10.4.4.4' });
  assert.equal(known.status, 400); assert.deepEqual(known.body, fresh.body);
});

await ok('no tables yet (migration not applied): the error surfaces, no silent schema fallback (tools/schema-minimum-test.mjs)', async () => {
  const { DB } = walletDb({ schema: false });
  await assert.rejects(() => enroll.onRequestPost(ctx({ DB, AUTH_SECRET: 's' }, 'POST', '/api/wallet/enroll', { merchant: 'pasta-corner', name: 'A', phone: '0611111111' })), /no such table/);
});

const svc = (env, method, path, auth, body, extra = {}) => service.onRequest({
  env, waitUntil() {}, params: { path: path.split('?')[0].split('/') },
  request: new Request('https://kiwi-os.com/api/wallet/v1/' + path, { method, headers: { ...(auth ? { Authorization: 'ApplePass ' + auth } : {}), 'Content-Type': 'application/json', ...extra }, ...(body ? { body: JSON.stringify(body) } : {}) }),
});

await ok('Apple web service: registration needs the card token', async () => {
  const w = world({ apple: true });
  await post(w, { merchant: 'pasta-corner', name: 'Nora', phone: '0666666666', consent: true });
  const card = (await cardsForClient(w.DB, 'pasta-corner', clientRows(w)[0].id)).find((c) => c.platform === 'apple');
  const reg = `devices/dev1/registrations/pass.com.kiwios.test/${card.serial}`;
  assert.equal((await svc(w.env, 'POST', reg, 'wrong-token-wrong-token-wrong-tok', { pushToken: 'ab'.repeat(32) })).status, 401);
  assert.equal((await svc(w.env, 'POST', reg, card.auth_token, { pushToken: 'ab'.repeat(32) })).status, 201);
  assert.equal((await svc(w.env, 'POST', reg, card.auth_token, { pushToken: 'ab'.repeat(32) })).status, 200);
  assert.equal((await svc(w.env, 'POST', `devices/dev1/registrations/pass.com.other/${card.serial}`, card.auth_token, { pushToken: 'ab' })).status, 404);
  const list = await svc(w.env, 'GET', 'devices/dev1/registrations/pass.com.kiwios.test?passesUpdatedSince=0');
  assert.equal(list.status, 200);
  assert.deepEqual((await list.json()).serialNumbers, [card.serial]);
  const later = await svc(w.env, 'GET', `devices/dev1/registrations/pass.com.kiwios.test?passesUpdatedSince=${card.updated_ts}`);
  assert.equal(later.status, 204);
  assert.equal((await svc(w.env, 'GET', 'devices/nobody/registrations/pass.com.kiwios.test')).status, 204);
  assert.equal((await svc(w.env, 'GET', `passes/pass.com.kiwios.test/${card.serial}`)).status, 401);
  const unchanged = await svc(w.env, 'GET', `passes/pass.com.kiwios.test/${card.serial}`, card.auth_token, null, { 'If-Modified-Since': new Date(card.updated_ts + 1000).toUTCString() });
  assert.equal(unchanged.status, 304);
  assert.equal((await svc(w.env, 'DELETE', reg, card.auth_token)).status, 200);
  assert.equal((await svc(w.env, 'POST', 'log', null, { logs: ['x'] })).status, 200);
});

await ok("the shop's mark is served only for a shop with the card on: its logo in paper white on clear, decoded once", async () => {
  const w = world();
  const zlib = await import('node:zlib');
  const { encodePng } = await import('../functions/api/wallet/_png.js');
  const px = new Uint8Array(40 * 20 * 4).fill(255); for (let i = 1; i < 40 * 20; i += 3) px.set([0, 0, 0, 255], i * 4);
  const logo = 'data:image/png;base64,' + Buffer.from(await encodePng(40, 20, px)).toString('base64');
  w.sql.prepare("INSERT INTO store_docs (merchant, feature, data, rev, updated_ts) VALUES ('pasta-corner','receipt',?,1,1), ('no-wallet','receipt',?,1,1)").run(JSON.stringify({ look: { logo } }), JSON.stringify({ look: { logo } }));
  const get = (slug) => strip.onRequestGet({ request: new Request(`https://kiwi-os.com/api/wallet/strip/logo-${slug}.png`), params: { path: [`logo-${slug}.png`] }, env: w.env, waitUntil() {} });
  assert.equal((await get('no-wallet')).status, 404);
  const { _logoDecodes } = await import('../functions/api/wallet/_images.js');
  const before = _logoDecodes();
  const a = await get('pasta-corner'), b = await get('pasta-corner');
  assert.equal(a.status, 200); assert.equal(b.status, 200);
  assert.equal(_logoDecodes() - before, 1, 'two requests, one decode');
  const { decodePng } = await import('../functions/api/wallet/_png-read.js');
  const tile = await decodePng(new Uint8Array(await (await get('pasta-corner')).arrayBuffer()));
  assert.ok(tile.w <= 480 && tile.h <= 160 && tile.w > tile.h, 'a wide box for a wide logo: ' + tile.w + 'x' + tile.h);
  let ink = 0, clear = 0;
  for (let q = 0; q < tile.rgba.length; q += 4) {
    if (tile.rgba[q + 3] > 200) { ink++; assert.deepEqual([...tile.rgba.slice(q, q + 3)], [247, 245, 240], 'ink is paper white, like the Kiwi wordmark'); }
    else if (tile.rgba[q + 3] === 0) clear++;
  }
  assert.ok(ink > 0 && clear > 0, 'paper ink on a clear ground: ' + ink + '/' + clear);
  /* no receipt logo, but one in the business profile: that one is used */
  w.sql.prepare("INSERT INTO store_docs (merchant, feature, data, rev, updated_ts) VALUES ('biz-only','wallet',?,1,1), ('biz-only','business',?,1,1)").run(JSON.stringify({ on: true, name: 'Biz Only' }), JSON.stringify({ name: 'Biz Only', logo }));
  assert.equal((await get('biz-only')).status, 200, 'the business profile logo stands in for a missing receipt logo');
  void zlib;
});

await ok('strip images are stateless, bounded and cached forever', async () => {
  const r = await strip.onRequestGet({ request: new Request('https://kiwi-os.com/api/wallet/strip/7-10-b3261e-fff8f0@2.png'), params: { path: ['7-10-b3261e-fff8f0@2.png'] }, env: {}, waitUntil() {} });
  assert.equal(r.status, 200); assert.equal(r.headers.get('Content-Type'), 'image/png');
  assert.match(r.headers.get('Cache-Control'), /immutable/);
  const bytes = new Uint8Array(await r.arrayBuffer());
  assert.equal(bytes[1], 0x50);
  for (const bad of ['7-99-b3261e-fff8f0@2.png', '7-10-b3261e-fff8f0@9.png', 'x.png']) {
    const b = await strip.onRequestGet({ request: new Request('https://kiwi-os.com/api/wallet/strip/' + bad), params: { path: [bad] }, env: {}, waitUntil() {} });
    assert.equal(b.status, 404, bad);
  }
});

await ok('the web card shows the live balance to its token holder only', async () => {
  const w = world();
  const e = await post(w, { merchant: 'pasta-corner', name: 'Salma Idrissi', phone: '0612345678', consent: true });
  w.sql.prepare("UPDATE clients SET stamps = 4 WHERE merchant = 'pasta-corner'").run();
  const u = new URL(e.body.offers.web), serial = u.pathname.split('/').pop(), t = u.searchParams.get('t');
  const get = (q) => cardRoute.onRequestGet(ctx(w.env, 'GET', '/api/wallet/card?' + q));
  const r = await get(`s=${serial}&t=${t}`);
  assert.equal(r.status, 200);
  const b = await r.json();
  assert.equal(b.card.text, '4 / 10'); assert.equal(b.card.firstName, 'Salma'); assert.equal(b.merchant.name, 'Pasta Corner');
  assert.match(b.card.strip, /^\/api\/wallet\/strip\/c4-10-7df2b0-031a13-k@2\.png$/);
  const first = w.sql.prepare("SELECT MIN(created_ts) AS t FROM wallet_cards WHERE merchant = 'pasta-corner'").get().t;
  assert.equal(b.card.since, first, 'member since: the first card this client got here');
  assert.equal(e.body.card.since, first, 'the sign-up answer carries it too');
  assert.equal((await get(`s=${serial}&t=${'x'.repeat(32)}`)).status, 401);
});

await ok('GET enroll paints the shop card before the form: colours, program, receipt still good', async () => {
  const w = world();
  addSale(w, 'sale-ref-5f607182-856f-e05a-4a18-ae36-d2d316c27705', { ref: '43020' });
  const get = async (q) => { const r = await enroll.onRequestGet(ctx(w.env, 'GET', '/api/wallet/enroll?' + q)); return { status: r.status, body: await r.json() }; };
  const r = await get('merchant=pasta-corner&r=sale-ref-5f607182-856f-e05a-4a18-ae36-d2d316c27705');
  assert.equal(r.status, 200);
  assert.deepEqual(r.body.merchant, { slug: 'pasta-corner', name: 'Pasta Corner', color: '#B3261E', bg: '#FFF8F0', logo: '' });
  assert.equal(r.body.program.target, 10); assert.equal(r.body.program.rewardLabel, '1 offert'); assert.equal(r.body.program.model, 'visit');
  assert.match(r.body.program.strip, /^\/api\/wallet\/strip\/c0-10-7df2b0-031a13-k@2\.png$/);
  assert.equal(r.body.receipt, 'ok');
  assert.ok(!/12000|120|cash/.test(JSON.stringify(r.body)), 'no amount or method leaks');
  assert.equal((await get('merchant=pasta-corner&r=nope')).body.receipt, 'unusable');
  assert.equal((await get('merchant=no-wallet')).status, 404);
});

console.log(`wallet-routes: ${pass} passed`);
