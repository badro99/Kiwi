#!/usr/bin/env node
/* Kiwi · economat-request-unknowns-test.mjs · r22, economat#B0 + economat#B1.
 *
 * Two things the economat request controller (assets/hotel-economat-requests.js)
 * used to turn into a confident answer:
 *  B0 · a failed read of the device's outbox became `outbox = []`: requests kept
 *       offline vanished from the screen as if none were waiting. Now an alert
 *       says they could not be read, with « Réessayer »; rows already read stay;
 *       a working read clears it.
 *  B1 · a substitute unit with an absent, zero or non-numeric conversion became
 *       `basePerUnit: 1`: the screen built and sent a one-to-one conversion it
 *       did not know. The server rebuilds the conversion from its own catalogue
 *       and refuses an unknown one (422 bad-substitute), so the economat got a
 *       bare « Action refusée » with nothing to act on. Now the review stops on
 *       the screen with its own message, nothing is sent or reserved; the base
 *       unit itself still converts one to one, and a real factor goes through
 *       (control: 24 bottles reserved).
 * The REAL controller (vm, minimal DOM) over the REAL transport and outbox and
 * the real internal-requests route on SQLite.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { createHotelRequestHarness, MERCHANT } from './fixtures/hotel-request-db.mjs';
import { onRequestGet } from '../functions/api/inventory/internal-requests.js';

const store = new Map();
globalThis.addEventListener = () => {};
globalThis.localStorage = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };
Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { onLine: true } });
const realTransport = await import('../assets/hotel-economat-api.js');
const h = await createHotelRequestHarness();
let checks = 0;
const ok = (c, m, d) => { assert.ok(c, m + (d !== undefined ? ' · ' + JSON.stringify(d) : '')); checks++; console.log('  ✓ ' + m); };
console.log('■ Économat · ce que la demande ne sait pas, elle le dit');

let offline = false;
const sent = [];
globalThis.fetch = async (url, options = {}) => {
  const u = new URL(url, 'https://kiwi.test');
  if (offline) throw new TypeError('Failed to fetch');
  if (options.method === 'POST') { const data = JSON.parse(options.body); sent.push(data); return h.post(data); }
  if (u.pathname === '/api/inventory/internal-requests') return onRequestGet({ request: new Request('https://kiwi.test' + u.pathname + u.search, { headers: { cookie: h.ownerCookie } }), env: h.env });
  if (u.pathname === '/api/store') {
    const feature = u.searchParams.get('feature');
    const row = h.one('SELECT data FROM store_docs WHERE merchant = ? AND feature = ?', MERCHANT, feature);
    return Response.json({ ok: true, data: row ? JSON.parse(row.data) : null });
  }
  return new Response('{}', { status: 404 });
};

/* What the review sheet holds for line 0. */
let review = null;
function fakeEl() {
  const el = {
    isConnected: true, innerHTML: '', value: '', classList: { add() {}, contains: () => true }, addEventListener() {},
    getAttribute: () => null, setAttribute() {}, removeAttribute() {}, querySelectorAll: () => [],
    querySelector(sel) {
      if (/^\.hx-req-review\[data-line="0"\]$/.test(sel)) return { querySelector: (s) => ({ value: s === '[data-rv-res]' ? review.res : s === '[data-rv-qty]' ? review.qty : s === '[data-rv-item]' ? review.item : s === '[data-rv-unit]' ? review.unit : review.reason }) };
      return { ...el, querySelector: el.querySelector };
    },
  };
  return el;
}
function boot(transport = realTransport) {
  const toasts = [];
  const host = { isConnected: true, innerHTML: '' };
  const document = { querySelector: (s) => (/data-eco-requests-host/.test(s) ? host : null) };
  const handlers = {};
  const sheetEl = fakeEl();
  const Kiwi = { handlers, toast: (m, o) => toasts.push({ m, type: o && o.type }), modal: () => ({ el: sheetEl, close() {} }) };
  const window = { Kiwi, KiwiInventory: { merchant: () => MERCHANT, sync: async () => {} }, KiwiI18n: { getLang: () => 'fr' } };
  window.window = window;
  let src = fs.readFileSync(new URL('../assets/hotel-economat-requests.js', import.meta.url), 'utf8');
  const tail = /\}\(function \(\) \{ return import\('\.\/hotel-economat-api\.js\?v=\d+'\); \}\)\);/;
  assert.ok(tail.test(src), 'transport import hook found');
  src = src.replace(tail, '}(function () { return Promise.resolve(__economatTransport); }));');
  vm.runInNewContext(src, { __economatTransport: transport, window, document, Kiwi, console, Intl, Promise, setTimeout, clearTimeout, Math, Date, Number, String, Object, Array, JSON, Error });
  const api = window.KiwiEconomatRequests;
  const act = async (id) => { handlers['eco-req-open']({ getAttribute: () => id }); await Promise.resolve(handlers['eco-req-act']()); await new Promise((r) => setTimeout(r, 5)); };
  return { api, handlers, toasts, host, act };
}
const settle = () => new Promise((r) => setTimeout(r, 20));

/* ── B0 · the outbox could not be read ─────────────────────────────────── */
{
  /* One request kept offline on this device. */
  offline = true;
  await realTransport.enqueueRequest({ action: 'create', merchant: MERCHANT, id: 'kept-1', idempotencyKey: 'ui:kept-1:create', data: { unitId: 'rooftop', lines: [{ itemId: 'cola', unit: 'bouteille', qty: 1 }] } }, MERCHANT);
  await settle();
  offline = false;
  let failing = true;
  const transport = { ...realTransport, snapshot: async (m) => { if (failing) throw new Error('storage-read-failed'); return realTransport.snapshot(m); }, replay: async () => ({}) };
  const c = boot(transport);
  await c.api.reload(); await settle();
  ok(/data-eco-outbox-unreadable/.test(c.host.innerHTML) && /Les demandes gardées sur cet appareil n’ont pas pu être lues/.test(c.host.innerHTML),
    'a failed read of the device outbox says so, it is not shown as an empty queue');
  ok(/data-eco-outbox-unreadable[^]*data-action="eco-req-refresh"[^>]*>Réessayer</.test(c.host.innerHTML), 'with « Réessayer » right there');
  failing = false;
  await c.handlers['eco-req-refresh'](); await settle();
  ok(!/data-eco-outbox-unreadable/.test(c.host.innerHTML), 'once the read works, the alert goes away');
  const rows = await realTransport.snapshot(MERCHANT);
  ok(rows.length === 1 && /role="status"><p>/.test(c.host.innerHTML), 'the request kept offline is listed again', rows.length);
  {
    failing = true;
    await c.handlers['eco-req-refresh'](); await settle();
    ok(/data-eco-outbox-unreadable/.test(c.host.innerHTML) && /role="status"><p>/.test(c.host.innerHTML), 'a later failed read keeps the rows already read on screen, under the alert');
  }
}

/* ── B1 · a substitute unit without a known conversion ─────────────────── */
const central = JSON.parse(h.one('SELECT data FROM store_docs WHERE merchant = ? AND feature = ?', MERCHANT, 'economat-catalogue').data);
/* The one catalogue both the screen and the server read (store_docs). */
const setCatalogue = (doc) => h.raw.prepare('UPDATE store_docs SET data = ? WHERE merchant = ? AND feature = ?').run(JSON.stringify(doc), MERCHANT, 'economat-catalogue');
const withCola = (patch) => ({ ...central, items: central.items.map((it) => (it.itemId === 'cola' ? { ...it, ...patch } : it)) });
const reserved = (id) => h.rows('SELECT item_id, qty_milli FROM inventory_request_reservations WHERE merchant = ? AND request_id = ? ORDER BY line_no', MERCHANT, id).map((r) => [r.item_id, Number(r.qty_milli)]);
const reviewsSent = (id) => sent.filter((b) => b.action === 'review' && b.id === id);

for (const [label, patch] of [['absent', { purchaseToBase: undefined }], ['zero', { purchaseToBase: 0 }], ['not a number', { purchaseToBase: 'douze' }]]) {
  const id = 'sub-' + label.replace(/\W+/g, '-');
  await h.createSubmitted(id, 'whisky', 2);
  setCatalogue(withCola(patch));
  const c = boot(); await c.api.reload();
  review = { res: 'substituted', qty: '1', item: 'cola', unit: 'caisse', reason: 'Rupture de whisky' };
  await c.act(id);
  const toast = c.toasts[c.toasts.length - 1] || {};
  ok(reviewsSent(id).length === 0 && reserved(id).length === 0 && toast.type === 'warning' && /Conversion inconnue pour cette unité/.test(toast.m),
    `conversion ${label}: « 1 caisse » is refused on the screen, nothing is sent or reserved`, { sent: reviewsSent(id).length, reserved: reserved(id), toast });
}

{
  /* The base unit itself converts one to one even when its own factor is missing. */
  const id = 'sub-base-unit';
  await h.createSubmitted(id, 'whisky', 2);
  setCatalogue(withCola({ issueToBase: undefined }));
  const c = boot(); await c.api.reload();
  review = { res: 'substituted', qty: '3', item: 'cola', unit: 'bouteille', reason: 'Rupture de whisky' };
  await c.act(id);
  const snap = (reviewsSent(id)[0] || { data: { lines: [{}] } }).data.lines[0].substituteConversionSnapshot;
  ok(snap && snap.basePerUnit === 1 && JSON.stringify(reserved(id)) === JSON.stringify([['cola', 3000]]), 'the base unit (bouteille) still converts one to one: 3 bottles reserved', { snap, reserved: reserved(id) });
}

{
  /* Control: the real catalogue factor is sent as is, and the server reserves 24 bottles. */
  const id = 'sub-control';
  h.addMovement({ id: 'restock-cola', itemId: 'cola', qty: 24, reason: 'opening' });   /* a fresh case on the shelf */
  await h.createSubmitted(id, 'whisky', 2);
  setCatalogue(central);
  const c = boot(); await c.api.reload();
  review = { res: 'substituted', qty: '1', item: 'cola', unit: 'caisse', reason: 'Rupture de whisky' };
  await c.act(id);
  const snap = (reviewsSent(id)[0] || { data: { lines: [{}] } }).data.lines[0].substituteConversionSnapshot;
  ok(snap && snap.basePerUnit === 24 && JSON.stringify(reserved(id)) === JSON.stringify([['cola', 24000]]), 'control: a known factor (1 caisse = 24) reserves 24 bottles', { snap, reserved: reserved(id) });
}

console.log(`✓ economat-request-unknowns · ${checks} checks`);
process.exit(0);
