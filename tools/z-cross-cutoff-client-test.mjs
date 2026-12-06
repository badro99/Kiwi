#!/usr/bin/env node
/* tools/z-cross-cutoff-client-test.mjs · the till's Z of a service opened before
 * the cutoff lists every receipt of that service and says from when.
 *
 *   node tools/z-cross-cutoff-client-test.mjs
 *
 * Chaos night, 6 Dec 2026: a service opened at 04:56 and closed after 05:00.
 * Its Z counts the whole drawer (day-report.js · from), but the receipt list
 * sent to /api/z-reconciliation kept only those after 05:00: the 45 earlier
 * ones read as « non transmises » on both tills. The real assets/z-reconciliation.js
 * runs here in a vm; functions/api/z-reconciliation.js compares the same window
 * (tools/z-reconciliation-test.mjs). */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const source = fs.readFileSync(new URL('../assets/z-reconciliation.js', import.meta.url), 'utf8');
let checks = 0;
const ok = (cond, msg) => { assert.ok(cond, msg); checks++; console.log('  ✓ ' + msg); };

function till() {
  const rows = new Map(), sent = [];
  const O = {
    available: () => true,
    enqueue(_c, _t, payload, opts) { rows.set(opts.id, { id: opts.id, payload, state: 'pending' }); return Promise.resolve(); },
    claim() { const row = [...rows.values()].find((r) => r.state === 'pending'); if (row) { row.state = 'sending'; row.leaseToken = 'lease'; } return Promise.resolve(row || null); },
    acknowledge(id) { rows.delete(id); return Promise.resolve(true); },
    reject(id) { rows.get(id).state = 'pending'; return Promise.resolve(true); },
  };
  const Live = { merchant: () => 'resto', saleIdFor: (e) => e.id, canonicalSaleId: (_s, id) => id, flush: () => Promise.resolve() };
  const window = { KiwiOffline: O, KiwiLive: Live, addEventListener() {},
    KiwiDayReport: { dayBounds: () => ({ from: 10_000, to: 90_000 }), normSale: (e) => e, settlementKey: () => '' } };
  const ctx = vm.createContext({ window, KiwiLive: Live, navigator: { onLine: true },
    localStorage: { getItem: () => null, setItem() {} },
    document: { readyState: 'complete', getElementById: () => null, querySelector: () => null, addEventListener() {} },
    location: { pathname: '/kiwi-caisse.html' }, setInterval() {}, Promise, Date, Set, console,
    fetch: async (_u, o) => { sent.push(JSON.parse(o.body)); return { ok: true, json: async () => ({ ok: true, missing: [] }) }; } });
  vm.runInContext(source, ctx);
  return { Z: window.KiwiZReconciliation, rows, sent };
}
const sale = (id, time, amount) => ({ id, time: new Date(time), amount, method: 'cash' });
const journal = [sale('before-open', 4_000, 10), sale('before-five', 8_000, 30), sale('after-five', 20_000, 20)];
const settle = async (t) => { for (let i = 0; i < 100 && !t.sent.length; i++) { await new Promise((r) => setTimeout(r, 10)); await t.Z.flush(); } };

{
  const t = till();
  const r = await t.Z.queueClose({ day: '2026-12-07', terminalId: 'till-a', store: { slug: 'resto' }, from: 6_000, txns: 2, gross: 50 }, journal);
  ok(r.ok && r.unqueuedCount === 0, 'a service opened before the cutoff: every receipt of the Z is listed (' + JSON.stringify(r) + ')');
  await settle(t);
  const body = t.sent[0] || {};
  ok(JSON.stringify((body.sales || []).map((s) => s.id)) === '["before-five","after-five"]', 'the receipts from the opening on, none from before it (' + JSON.stringify(t.sent).slice(0, 300) + ')');
  ok(body.from === 6_000, 'the Z tells the server from when it counts');
}
{
  const t = till();
  const r = await t.Z.queueClose({ day: '2026-12-07', terminalId: 'till-b', store: { slug: 'resto' }, txns: 1, gross: 20 }, journal);
  await settle(t);
  const body = t.sent[0] || {};
  ok(r.ok && JSON.stringify((body.sales || []).map((s) => s.id)) === '["after-five"]' && !('from' in body), 'a service opened after the cutoff: the business day, as before');
}
console.log(`✓ z-cross-cutoff-client : ${checks} contrôles`);
