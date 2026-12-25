#!/usr/bin/env node
/* A restaurant's order numbers start again every morning, a customer's card does not.
 *
 * 25 Dec 2026, played on a real till: a regular served as « 10 » two days running
 * lost the second visit, while the till said « passage enregistré ». The book took
 * the ticket number for the sale. The receipt QR did the same on the server: once
 * anyone had been credited for a « 10 », every later receipt 10 answered « already
 * used ». And a cancelled « 10 » was measured together with the other day's.
 *
 * A sale is named by its own id; the number only helps within the same day.
 * The shipped client book in a vm, the real routes on schema.sql (node:sqlite). */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { deadlineVmSource, deadlineVmContext } from './deadline-vm-source.mjs';
import { walletDb } from './wallet-d1-shim.mjs';
import { applyPurchase, voidSaleLoyalty, restoreSaleLoyalty } from '../functions/api/clients.js';
import * as enroll from '../functions/api/wallet/enroll.js';

let n = 0; const ok = async (name, fn) => { await fn(); n++; console.log('  ✓ ' + name); };
const DAY = 86400000, CARD = { model: 'visit', visit: { target: 10, reward: '1 offert' } };

/* ── the till's client book ── */
function book() {
  const storage = new Map([['kiwiLive', '1'], ['kiwiLiveMerchant', 'resto']]), stores = {};
  const values = { fidelity: CARD, clients: { seq: 1, list: [{ id: 'c1', name: 'Test', phone: '0600000000', points: 0, stamps: 0, visits: 0, spend: 0, history: [] }] } };
  const window = { addEventListener() {}, dispatchEvent() {}, KiwiEnv: { isReal: () => true }, KiwiLive: { merchant: () => 'resto', isOn: () => false },
    KiwiStore: { currentVenue: () => 'resto', define: (name, o) => stores[name] || (stores[name] = {
      get: () => (name in values ? values[name] : (o.blank ? o.blank() : null)), set: (v) => { values[name] = v; }, subscribe: () => () => {} }) } };
  const context = vm.createContext({ window, KiwiStore: window.KiwiStore, console, navigator: { onLine: false },
    document: { documentElement: { lang: 'fr' }, addEventListener() {}, querySelectorAll: () => [] },
    localStorage: { getItem: (k) => storage.get(k) ?? null, setItem: (k, v) => storage.set(k, String(v)), removeItem: (k) => storage.delete(k) },
    setInterval: () => 1, clearInterval() {}, setTimeout: () => 1, clearTimeout() {}, fetch: async () => { throw new Error('offline'); }, CustomEvent: class {} });
  context.globalThis = context;
  vm.runInContext(deadlineVmSource(readFileSync(new URL('../assets/clients-store.js', import.meta.url), 'utf8')), deadlineVmContext(context));
  const K = window.KiwiClients;
  return { K, me: () => K.get('c1', 'resto'), sent: () => { for (const k of storage.keys()) if (/clients-purchases/.test(k)) storage.delete(k); },
    buy: (id, at, extra) => K.recordPurchase('c1', { amount: 32.5, method: 'cash', saleRef: '10', saleId: id, eventRef: id, createdAt: at, items: [], ...extra }, 'resto') };
}

await ok('order 10 yesterday and order 10 today are two visits, two stamps, two lines', async () => {
  const b = book(), now = Date.now();
  b.buy('sale-a', now - DAY);
  assert.equal(b.buy('sale-b', now).replayed, undefined);
  const c = b.me();
  assert.deepEqual([c.visits, c.stamps, c.spend, c.history.length], [2, 2, 65, 2]);
});

await ok('the same sale told twice counts once, even after the server took it', async () => {
  const b = book(), now = Date.now();
  b.buy('sale-a', now);
  assert.equal(b.buy('sale-a', now).replayed, true);
  b.sent();
  assert.equal(b.buy('sale-a', now).replayed, true, 'the queue is empty, the history still knows it');
  assert.equal(b.buy('', now, { eventRef: "", saleId: "" }).replayed, true, 'an old till that only knows the number');
  assert.equal(b.me().visits, 1);
});

/* ── the server ── */
const M = 'resto', uuid = (i) => `856f-e05a-4a18-ae36-d2d316c277${String(i).padStart(2, '0')}`;
globalThis.fetch = async () => new Response('{}');
function world() {
  const { DB, sql } = walletDb(), env = { DB, AUTH_SECRET: 'test-secret' };
  const doc = (feature, data) => sql.prepare('INSERT INTO store_docs (merchant, feature, data, rev, updated_ts) VALUES (?,?,?,1,1)').run(M, feature, JSON.stringify(data));
  doc('fidelity', CARD); doc('wallet', { on: true, name: 'Resto', color: '#0B6E4F', bg: '#F7F5F0' });
  const client = (id) => sql.prepare("INSERT INTO clients (merchant, id, name, phone, updated_ts, srv_ts) VALUES (?, ?, 'Test', '', 1, 1)").run(M, id);
  /* The till's « sale-3f… » is kept as « sale-ref-<shop>-<its last 32 characters> ». */
  const sale = (i, ago, amount = 40) => { const id = 'sale-ref-0a1b2c3d-' + uuid(i);
    sql.prepare('INSERT INTO sales (id, merchant, amount, amount_cents, method, ref, ts) VALUES (?,?,?,?,?,?,?)').run(id, M, amount, amount * 100, 'cash', '10', Date.now() - ago); return id; };
  const buy = (c, i, amount = 40) => applyPurchase(env, M, { clientId: c, ref: `purchase:${c}:sale-3f2a${uuid(i)}`, saleRef: '10', amount, method: 'cash', items: [] });
  const claim = async (id, phone) => { const r = await enroll.onRequestPost({ env, params: {}, waitUntil() {}, request: new Request('https://kiwi.test/api/wallet/enroll', { method: 'POST',
    headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': '10.0.0.1' }, body: JSON.stringify({ merchant: M, name: 'Y', phone, consent: true, r: id }) }) }); return r.json(); };
  const card = (id) => { const c = sql.prepare('SELECT stamps, visits, spend FROM clients WHERE merchant = ? AND id = ?').get(M, id); return [c.stamps, c.visits, c.spend]; };
  return { sql, env, client, sale, buy, claim, card };
}

await ok('a receipt QR is judged by its own sale: a « 10 » credited yesterday to someone else does not use up today’s', async () => {
  const w = world(); w.client('c1');
  w.sale(1, DAY); await w.buy('c1', 1);
  const today = w.sale(2, 3600000);
  assert.equal((await w.claim(today, '0622222222')).credited, true);
  assert.equal((await w.claim(today, '0633333333')).already, true, 'and only once');
});

await ok('a sale the till already credited stays used, whatever its number', async () => {
  const w = world(); w.client('c1');
  const id = w.sale(3, 3600000); await w.buy('c1', 3);
  assert.equal((await w.claim(id, '0622222222')).already, true);
});

await ok('one customer claiming two receipts « 10 », two days running, gets both stamps', async () => {
  const w = world();
  await w.claim(w.sale(4, DAY + 3600000), '0622222222');
  assert.equal((await w.claim(w.sale(5, 3600000), '0622222222')).credited, true);
  assert.deepEqual(w.card(w.sql.prepare('SELECT id FROM clients WHERE merchant = ?').get(M).id), [2, 2, 80]);
});

await ok('cancelling one « 10 » takes back that visit alone, and restoring it gives the same back', async () => {
  const w = world(); w.client('c1');
  const first = w.sale(6, DAY, 30), second = w.sale(7, 3600000, 50);
  await w.buy('c1', 6, 30); await w.buy('c1', 7, 50);
  assert.deepEqual(w.card('c1'), [2, 2, 80]);
  await voidSaleLoyalty(w.env, M, { id: second, ref: '10' });
  assert.deepEqual(w.card('c1'), [1, 2, 30]);
  await voidSaleLoyalty(w.env, M, { id: second, ref: '10' });
  assert.deepEqual(w.card('c1'), [1, 2, 30], 'told twice, taken once');
  await voidSaleLoyalty(w.env, M, { id: first, ref: '10' });
  assert.deepEqual(w.card('c1'), [0, 2, 0]);
  await restoreSaleLoyalty(w.env, M, { id: first, ref: '10' });
  assert.deepEqual(w.card('c1'), [1, 2, 30]);
});

console.log(`daily-order-number-loyalty: ${n} cases`);
