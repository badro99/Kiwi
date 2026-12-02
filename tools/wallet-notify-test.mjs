#!/usr/bin/env node
// When a client's balance moves, their Wallet cards are told
// (functions/api/wallet/_notify.js): Apple by an empty APNs push on the Pass
// Type ID topic, Google by a PATCH of the loyalty object. fetch is stubbed;
// nothing leaves the machine.
//
// Apple only takes a Wallet push signed by the pass's own certificate (TLS
// client auth), never the app's .p8 key: from 25 Nov to 2 Dec 2026 every iPhone
// card stayed frozen because the push went out with the app's JWT. Pages cannot
// hold a client certificate, so the push goes through the relay Worker
// (workers/wallet-push/, an mTLS binding of the pass certificate), and the app's
// APNs key alone sends nothing.
import fs from 'node:fs';
import assert from 'node:assert/strict';
import { walletDb } from './wallet-d1-shim.mjs';
import { notifyClientChanged } from '../functions/api/wallet/_notify.js';
import { voidSaleLoyalty, applyPurchase } from '../functions/api/clients.js';
import { issueCard, registerDevice, devicesForSerial, touchCards } from '../functions/api/wallet/_store.js';
import { _resetGoogleToken } from '../functions/api/wallet/_google.js';

let pass = 0;
const ok = async (name, fn) => { await fn(); pass++; console.log('  ✓', name); };
const pem = (label, buf) => `-----BEGIN ${label}-----\n${Buffer.from(buf).toString('base64').match(/.{1,64}/g).join('\n')}\n-----END ${label}-----\n`;
const ec = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign']);
const rsa = await crypto.subtle.generateKey({ name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify']);
const APP_APNS = { APNS_KEY_ID: 'KEY1234567', APNS_TEAM_ID: 'TEAM123456', APNS_PRIVATE_KEY: pem('PRIVATE KEY', await crypto.subtle.exportKey('pkcs8', ec.privateKey)), WALLET_APPLE_PASS_TYPE_ID: 'pass.com.kiwios.test' };
const RELAY_URL = 'https://wallet-push.kiwi.test/push';
const APNS = { ...APP_APNS, WALLET_PUSH_URL: RELAY_URL, WALLET_PUSH_SECRET: 'relay-secret-0123456789abcdef' };
const GOOGLE = { WALLET_GOOGLE_ISSUER_ID: '3388000000012345678', WALLET_GOOGLE_SA_EMAIL: 'wallet@kiwi.iam.gserviceaccount.com', WALLET_GOOGLE_SA_KEY: pem('PRIVATE KEY', await crypto.subtle.exportKey('pkcs8', rsa.privateKey)).replace(/\n/g, '\\n') };
const FID = { model: 'visit', visit: { target: 10, reward: '1 offert' } };
const TOKEN = 'ab'.repeat(32);

let calls = [], reply = () => new Response('{}', { status: 200 });
globalThis.fetch = async (url, init = {}) => { calls.push({ url: String(url), init }); return reply(String(url), init); };
const isPush = (c) => c.url === RELAY_URL || c.url.includes('api.push.apple.com');
/* the relay answers 200 with what APNs said: { status, reason } */
const apns = (status, reason = '') => (url) => url === RELAY_URL ? new Response(JSON.stringify({ status, reason })) : new Response('{}', { status: 200 });
const fine = apns(200);

async function world(env = {}) {
  const { DB, sql } = walletDb();
  sql.prepare("INSERT INTO store_docs (merchant, feature, data, rev, updated_ts) VALUES ('pasta-corner','fidelity',?,1,1), ('pasta-corner','wallet',?,1,1)")
    .run(JSON.stringify(FID), JSON.stringify({ on: true, name: 'Pasta Corner', color: '#B3261E', bg: '#FFF8F0' }));
  sql.prepare("INSERT INTO clients (merchant, id, name, phone, stamps, updated_ts, srv_ts) VALUES ('pasta-corner','c1','Salma','0612345678',2,1,1)").run();
  const e = { DB, ...env };
  const apple = await issueCard(DB, { merchant: 'pasta-corner', clientId: 'c1', platform: 'apple' });
  const google = await issueCard(DB, { merchant: 'pasta-corner', clientId: 'c1', platform: 'google' });
  await touchCards(DB, 'pasta-corner', 'c1', 'visit:2/10:0');
  await registerDevice(DB, { deviceId: 'dev1', serial: apple.serial, pushToken: TOKEN });
  return { sql, env: e, apple, google };
}
const stamps = (w, n) => w.sql.prepare("UPDATE clients SET stamps = ? WHERE id = 'c1'").run(n);
const lastBalance = (w) => w.sql.prepare('SELECT last_balance FROM wallet_cards WHERE serial = ?').get(w.apple.serial).last_balance;

await ok('a new stamp sends one push through the pass-certificate relay, never with the app key', async () => {
  calls = []; reply = fine;
  const w = await world(APNS);
  stamps(w, 3);
  const r = await notifyClientChanged(w.env, 'pasta-corner', 'c1');
  assert.equal(r.apple, 1);
  const pushes = calls.filter(isPush);
  assert.equal(pushes.length, 1);
  assert.equal(pushes[0].url, RELAY_URL, 'not api.push.apple.com from Pages: no client certificate there');
  assert.equal(pushes[0].init.method, 'POST');
  assert.equal(pushes[0].init.headers['x-kiwi-wallet-secret'], APNS.WALLET_PUSH_SECRET);
  assert.ok(!('authorization' in pushes[0].init.headers), 'no APNs JWT: Apple refuses it on a pass topic');
  assert.deepEqual(JSON.parse(pushes[0].init.body), { token: TOKEN, type: 'background' });
  assert.equal(lastBalance(w), 'visit:3/10:0', 'told, so recorded');
});

await ok('the app APNs key alone sends nothing to Apple, and the card waits as unsent', async () => {
  calls = []; reply = fine;
  const w = await world(APP_APNS);
  stamps(w, 3);
  const r = await notifyClientChanged(w.env, 'pasta-corner', 'c1');
  assert.equal(r.apple, 0);
  assert.equal(calls.filter(isPush).length, 0, 'a JWT push on the pass topic is refused by Apple, so none is tried');
  assert.equal(lastBalance(w), '', 'the relay switched on later tells this card');
});

await ok('the same balance again sends nothing', async () => {
  reply = fine;
  const w = await world(APNS);
  stamps(w, 3);
  await notifyClientChanged(w.env, 'pasta-corner', 'c1');
  calls = [];
  const r = await notifyClientChanged(w.env, 'pasta-corner', 'c1');
  assert.equal(r.cards, 0); assert.equal(calls.length, 0);
});

await ok('a device Apple says is gone (410) is forgotten', async () => {
  const w = await world(APNS);
  reply = apns(410, 'Unregistered');
  stamps(w, 4);
  await notifyClientChanged(w.env, 'pasta-corner', 'c1');
  assert.equal((await devicesForSerial(w.env.DB, w.apple.serial)).length, 0);
  reply = fine;
});

await ok('a 400 that is not about the device (bad topic) keeps the device; BadDeviceToken drops it', async () => {
  const w = await world(APNS);
  reply = apns(400, 'BadTopic');
  stamps(w, 4);
  await notifyClientChanged(w.env, 'pasta-corner', 'c1');
  assert.equal((await devicesForSerial(w.env.DB, w.apple.serial)).length, 1, 'a setup mistake must not disconnect every iPhone');
  assert.equal(lastBalance(w), '');
  reply = apns(400, 'BadDeviceToken');
  stamps(w, 5);
  await notifyClientChanged(w.env, 'pasta-corner', 'c1');
  assert.equal((await devicesForSerial(w.env.DB, w.apple.serial)).length, 0);
  reply = fine;
});

await ok('a push that failed (APNs 500, relay down, relay refusing) is sent again on the next call', async () => {
  for (const bad of [apns(500, 'InternalServerError'), (url) => new Response('nope', { status: url === RELAY_URL ? 502 : 200 }), (url) => { if (url === RELAY_URL) throw new Error('offline'); return new Response('{}'); }]) {
    const w = await world(APNS);
    reply = bad;
    stamps(w, 6);
    const first = await notifyClientChanged(w.env, 'pasta-corner', 'c1');
    assert.equal(first.apple, 0);
    assert.equal(lastBalance(w), '');
    reply = fine;
    calls = [];
    const again = await notifyClientChanged(w.env, 'pasta-corner', 'c1');
    assert.equal(again.apple, 1, 'the failed card was left marked as unsent');
  }
});

await ok('a relay held as a service binding is used the same way', async () => {
  const seen = [];
  const binding = { fetch: async (url, init) => { seen.push({ url: String(url), init }); return new Response(JSON.stringify({ status: 200 })); } };
  calls = []; reply = fine;
  const w = await world({ ...APP_APNS, WALLET_PUSH: binding, WALLET_PUSH_SECRET: 'relay-secret-0123456789abcdef' });
  stamps(w, 7);
  const r = await notifyClientChanged(w.env, 'pasta-corner', 'c1');
  assert.equal(r.apple, 1);
  assert.equal(seen.length, 1); assert.equal(calls.filter(isPush).length, 0);
  assert.deepEqual(JSON.parse(seen[0].init.body), { token: TOKEN, type: 'background' });
});

await ok('a Google card is patched with the new balance, and told when the reward is ready', async () => {
  calls = []; _resetGoogleToken();
  reply = (url) => url.includes('oauth2') ? new Response(JSON.stringify({ access_token: 'ya29.test', expires_in: 3600 })) : new Response('{}', { status: 200 });
  const w = await world(GOOGLE);
  stamps(w, 10);
  const r = await notifyClientChanged(w.env, 'pasta-corner', 'c1');
  assert.equal(r.google, 1);
  const patch = calls.find((c) => c.init.method === 'PATCH');
  assert.equal(patch.url, 'https://walletobjects.googleapis.com/walletobjects/v1/loyaltyObject/' + encodeURIComponent('3388000000012345678.' + w.google.serial));
  assert.equal(patch.init.headers.Authorization, 'Bearer ya29.test');
  const body = JSON.parse(patch.init.body);
  assert.equal(body.loyaltyPoints.balance.string, '10 / 10');
  assert.match(body.heroImage.sourceUri.uri, /\/api\/wallet\/strip\/c10-10-7df2b0-031a13-k@3\.png$/);
  assert.equal(body.messages[0].messageType, 'TEXT_AND_NOTIFY');
  assert.equal(body.notifyPreference, 'NOTIFY_ON_UPDATE', 'a new balance is announced, not just stored');
  const tokenCall = calls.find((c) => c.url.includes('oauth2'));
  const assertion = new URLSearchParams(tokenCall.init.body).get('assertion');
  const claims = JSON.parse(Buffer.from(assertion.split('.')[1], 'base64url'));
  assert.equal(claims.iss, GOOGLE.WALLET_GOOGLE_SA_EMAIL);
  assert.equal(claims.scope, 'https://www.googleapis.com/auth/wallet_object.issuer');
  const ok = await crypto.subtle.verify('RSASSA-PKCS1-v1_5', rsa.publicKey, Buffer.from(assertion.split('.')[2], 'base64url'), new TextEncoder().encode(assertion.split('.').slice(0, 2).join('.')));
  assert.equal(ok, true);
  reply = () => new Response('{}', { status: 200 });
});

await ok('a voided sale takes its stamp back on the card too (the till and the phone agree)', async () => {
  calls = []; reply = fine;
  const w = await world(APNS);
  w.sql.prepare("INSERT INTO sales (id, merchant, amount, amount_cents, method, ref, ts) VALUES ('sale-v1','pasta-corner',50,5000,'cash','T1',?)").run(Date.now());
  const bought = await applyPurchase(w.env, 'pasta-corner', { clientId: 'c1', ref: 'sale-v1', saleRef: 'T1', amount: 50, method: 'cash', items: [] });
  assert.ok(bought.ok, 'purchase recorded');
  await notifyClientChanged(w.env, 'pasta-corner', 'c1');
  const before = w.sql.prepare("SELECT stamps FROM clients WHERE id = 'c1'").get().stamps;
  calls = [];
  const jobs = [];
  await voidSaleLoyalty(w.env, 'pasta-corner', { id: 'sale-v1', ref: 'T1' }, (p) => jobs.push(p));
  await Promise.all(jobs);
  assert.equal(w.sql.prepare("SELECT stamps FROM clients WHERE id = 'c1'").get().stamps, before - 1);
  assert.equal(jobs.length, 1, 'one card job, after the answer');
  assert.ok(calls.some(isPush), 'the iPhone is told');
});

await ok('a merge moves the Wallet card to the kept client, and the kept client is told', () => {
  const merge = fs.readFileSync(new URL('../functions/api/_client-merge.js', import.meta.url), 'utf8');
  assert.match(merge, /'wallet_cards','wallet_claims'\]/);
  const src = fs.readFileSync(new URL('../functions/api/clients.js', import.meta.url), 'utf8');
  assert.match(src, /merged\.ok && context\.waitUntil\) context\.waitUntil\(notifyClientChanged\(env, merchant, String\(merge\.to\)/);
  /* the routes reach the cards through the wrapped exports: the main cancel route
     tells them after its answer, the reopen path inline (voidSaleLoyalty above). */
  assert.match(fs.readFileSync(new URL('../functions/api/sale/cancel.js', import.meta.url), 'utf8'), /\{ id, ref: sale\.ref \|\| '' \}, waitUntil\);/);
});

await ok('deleting a client switches their Google card off and wipes the first name from it', async () => {
  calls = []; _resetGoogleToken();
  reply = (url) => url.includes('oauth2') ? new Response(JSON.stringify({ access_token: 'ya29.test', expires_in: 3600 })) : new Response('{}', { status: 200 });
  const w = await world(GOOGLE);
  const { retireGoogleCards } = await import('../functions/api/wallet/_retire.js');
  assert.equal(await retireGoogleCards(w.env, 'pasta-corner', 'c1'), 1);
  const patch = JSON.parse(calls.find((c) => c.init.method === 'PATCH').init.body);
  assert.equal(patch.state, 'INACTIVE'); assert.equal(patch.accountName, 'Client');
  assert.ok(!JSON.stringify(patch).includes('Salma'));
  assert.match(fs.readFileSync(new URL('../functions/api/clients.js', import.meta.url), 'utf8'), /waitUntil\(retireGoogleCards\(env, merchant, id\)/);
  reply = () => new Response('{}', { status: 200 });
});

await ok('nothing configured: the balance is recorded and nothing is sent', async () => {
  calls = [];
  const w = await world({});
  stamps(w, 5);
  const r = await notifyClientChanged(w.env, 'pasta-corner', 'c1');
  assert.equal(r.cards, 2); assert.equal(calls.length, 0);
});

await ok('/api/clients tells the cards after a purchase, a refund and a reward, and retires them on delete', () => {
  const src = fs.readFileSync(new URL('../functions/api/clients.js', import.meta.url), 'utf8');
  for (const k of ['applyPurchase', 'applyRefund', 'applyRedemption']) assert.match(src, new RegExp(`told\\(await ${k}\\(`));
  assert.match(src, /revokeClientCards\(env\.DB, merchant, id\)/);
});

console.log(`wallet-notify: ${pass} passed`);
