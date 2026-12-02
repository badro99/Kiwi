#!/usr/bin/env node
/* Wallet rollout self-check (scorecard 785, 2 Dec 2026).
 * GET /api/wallet/stats carries `health`: the web card, Apple Wallet and Google
 * Wallet, each { ok, reason }, read from the shop and the server's own
 * configuration, no network call. The owner sees why a channel is not ready
 * instead of an operator having to look. */
import assert from 'node:assert/strict';
import { walletHealth } from '../functions/api/wallet/_health.js';
import { onRequestGet } from '../functions/api/wallet/stats.js';
import { walletDb } from './wallet-d1-shim.mjs';
import { createHmac } from 'node:crypto';

let n = 0; const eq = (a, b, m) => { n++; assert.deepEqual(a, b, m); };
const FID = { model: 'visit', visit: { target: 8, reward: 'Café' } };
const shop = (o = {}) => ({ on: true, planHeld: false, fidelity: FID, ...o });
const APPLE = { WALLET_APPLE_PASS_TYPE_ID: 'pass.x', WALLET_APPLE_CERT_PEM: 'c', WALLET_APPLE_KEY_PEM: 'k', APNS_TEAM_ID: 't' };
const APNS = { APNS_KEY_ID: 'kid', APNS_PRIVATE_KEY: 'pk' };
const RELAY = { WALLET_PUSH_URL: 'https://wallet-push.kiwi.test/push', WALLET_PUSH_SECRET: 's' };
const GOOGLE = { WALLET_GOOGLE_ISSUER_ID: 'i', WALLET_GOOGLE_SA_EMAIL: 'e', WALLET_GOOGLE_SA_KEY: 'k' };

eq(walletHealth({ ...APPLE, ...APNS, ...RELAY, ...GOOGLE }, shop()), { web: { ok: true, reason: null }, apple: { ok: true, reason: null }, google: { ok: true, reason: null } }, 'everything ready');
eq(walletHealth({}, shop()).web, { ok: true, reason: null }, 'the web card needs no secret');
eq(walletHealth({}, shop()).apple, { ok: false, reason: 'apple-not-configured' }, 'no Apple certificate: the web card takes over');
eq(walletHealth({}, shop()).google, { ok: false, reason: 'google-not-configured' }, 'no Google account');
eq(walletHealth({ ...APPLE }, shop()).apple, { ok: true, reason: 'apple-no-push' }, 'passes install, updates do not reach the phone');
/* the app's APNs key cannot sign a Wallet push (Apple wants the pass certificate): it is not a push channel for cards */
eq(walletHealth({ ...APPLE, ...APNS }, shop()).apple, { ok: true, reason: 'apple-no-push' }, 'the app key alone does not update cards');
eq(walletHealth({ ...APPLE, ...RELAY }, shop()).apple, { ok: true, reason: null }, 'the pass-certificate relay does');
for (const [o, reason] of [[{ on: false }, 'off'], [{ on: false, planHeld: true }, 'plan'], [{ fidelity: null }, 'no-program']]) {
  const h = walletHealth({ ...APPLE, ...APNS, ...GOOGLE }, shop(o));
  eq([h.web.reason, h.apple.reason, h.google.reason, h.web.ok || h.apple.ok || h.google.ok], [reason, reason, reason, false], 'shop-level reason ' + reason + ' stops every channel');
}
eq(walletHealth({}, null).web, { ok: false, reason: 'off' }, 'unknown shop');

/* Through the route, with the owner's paired-till cookie */
const { sql, DB } = walletDb();
sql.prepare('INSERT INTO store_docs (merchant, feature, data, rev, updated_ts) VALUES (?,?,?,1,1), (?,?,?,1,1)').run('shop-a', 'wallet', JSON.stringify({ on: true }), 'shop-a', 'fidelity', JSON.stringify(FID));
sql.prepare("INSERT INTO merchant_config (merchant, features, plan, status, updated_ts, till_epoch) VALUES ('shop-a', '{}', 'plus', 'active', 1, 0)").run();
const AUTH_SECRET = 'wallet-health-test-secret-0123456789';
const till = createHmac('sha256', AUTH_SECRET).update('kiwi-till-v1:shop-a').digest('hex');
const res = await onRequestGet({ request: new Request('https://kiwi-os.com/api/wallet/stats?merchant=shop-a', { headers: { cookie: 'kiwi_till=' + till } }), env: { DB, AUTH_SECRET, ...APPLE } });
const body = await res.json();
n++; assert.equal(res.status, 200, JSON.stringify(body));
eq(body.health, { web: { ok: true, reason: null }, apple: { ok: true, reason: 'apple-no-push' }, google: { ok: false, reason: 'google-not-configured' } }, 'the stats route says it');
n++; assert.ok(!JSON.stringify(body).includes('pass.x'), 'no configuration value leaks, only states');
console.log('✓ wallet-health: ' + n + ' checks');
