#!/usr/bin/env node
import retailSource from './pos-retail-test-source.cjs';
/* Tickets #0166, #0167, #0168 · the till's customer page and the end of a sale.
 *
 * #0166: a paid boutique sale left the phone ticket sheet open on « The sale is
 *        empty ». The register now announces `vx-ticket-done` and the sheet folds.
 * #0167: on the customer page, the amount field pushed « Confirm » past the
 *        card and the reward button sat half-width under it.
 * #0168: the customer page lives in every till, but only the boutique fed its
 *        purchase history. The restaurant now credits items, ticket and method;
 *        the KiwiPosSale tills can attach a client to the next paid sale.
 *
 * The #0168 customer link runs the real client book (clients-store.js), the
 * real till sale module (pos-sale.js), the card's attach target from
 * clients-book.js and the restaurant's creditSaleToClient against the real
 * /api/clients on SQLite, and reads what was persisted.
 *
 *   node tools/caisse-client-sale-test.mjs
 */
import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import { server } from './customer-balance-harness.mjs';
import { declarations, named } from './invoice-vat-harness.mjs';
import { deadlineVmSource, deadlineVmContext } from './deadline-vm-source.mjs';
import tillLanguage from './caisse-lang-source.cjs';

const read = (p) => retailSource(fs.readFileSync(new URL('../' + p, import.meta.url), 'utf8'));
let passed = 0, failed = 0;
async function ok(label, fn) {
  try { await fn(); passed++; console.log(`  ✓ ${label}`); }
  catch (e) { failed++; console.log(`  ✗ ${label}\n      ${String(e.message).split("\n").slice(0,6).join(" | ")}`); }
}

const pm = read('assets/pos-mobile.js');
const bq = read('assets/pos-boutique.js');
const cb = read('assets/clients-book.js');
const lang = tillLanguage();

await ok('#0166 the boutique announces the end of a paid sale', () => {
  assert.match(bq, /freshTicket\(\);[\s\S]{0,260}dispatchEvent\(new CustomEvent\('vx-ticket-done', \{ bubbles: true \}\)\)/);
});
await ok('#0166 the phone ticket sheet folds on vx-ticket-done', () => {
  assert.match(pm, /addEventListener\('vx-ticket-done', function \(\) \{\s*screen\.classList\.remove\('vx-ticket-open'\)/);
});
await ok('#0167 the amount field can shrink, the confirm button cannot', () => {
  assert.match(cb, /\.kcb-recrow input\{flex:1;min-width:0;/);
  assert.match(cb, /\.kcb-big\{flex:none;/);
});
await ok('#0167 the reward button spans the card', () => {
  assert.match(cb, /id="kcb-redeem" style="display:block;width:100%;/);
});
await ok('#0168 new till copy is translated in EN and AR', () => {
  for (const k of ['Attacher à la vente en cours', 'Détacher de la vente', 'Client de la vente', 'Client attaché']) {
    assert.equal(lang.split(`'${k}'`).length - 1, 2, k);
  }
});

/* ── KiwiPosSale: an attached client receives exactly the next paid sale ── */
function loadPosSale(recorded) {
  const rows = new Map([['kiwiPairedVenue', JSON.stringify({ merchant: 'amira-snack' })], ['kiwi:posDevice', 'A7']]);
  const localStorage = {
    getItem: (k) => rows.has(k) ? rows.get(k) : null, setItem: (k, v) => rows.set(k, String(v)),
    removeItem: (k) => rows.delete(k), key: (i) => [...rows.keys()][i] || null, get length() { return rows.size; },
  };
  const events = [];
  const document = { hidden: false, addEventListener() {}, dispatchEvent() { return true; } };
  const window = {
    localStorage, document,
    KiwiEnv: { isReal: () => true },
    KiwiDayReport: { businessDay: () => '2026-10-08', today: () => '2026-10-08', dayBounds: () => ({ from: 0, to: Date.now() + 1e8 }) },
    KiwiClients: { recordPurchase: (id, opts) => { recorded.push({ id, opts }); return { client: { id }, rewardReady: false }; } },
    addEventListener() {},
    dispatchEvent(e) { events.push(e); return true; },
  };
  window.window = window;
  const context = {
    console, window, document, localStorage, Date, Map, Set, Uint8Array,
    CustomEvent: class { constructor(type, init) { this.type = type; this.detail = init?.detail; } },
    crypto: { getRandomValues(a) { a[0] = 1; a[1] = 2; return a; } },
    setTimeout: () => 1, clearTimeout() {},
    fetch: async () => ({ ok: true, json: async () => ({ sales: [] }) }),
  };
  vm.createContext(context);
  vm.runInContext(read('assets/pos-sale.js'), context, { filename: 'pos-sale.js' });
  return { api: window.KiwiPosSale, events };
}

await ok('#0168 an attached client is credited with amount, items, ticket and method', () => {
  const recorded = [];
  const { api, events } = loadPosSale(recorded);
  api.attachClient({ id: 'c-1', name: 'TEST KIWI' });
  assert.equal(api.attachedClient().id, 'c-1');
  assert.ok(events.some(e => e.type === 'kiwi:pos-sale-client' && e.detail && e.detail.id === 'c-1'), 'the pill hears the attach');
  const entry = api.record('fastfood', { total: 45, method: 'especes', label: 'Comptoir', ref: 'T-1', lines: [{ name: 'Tacos', qty: 1, total: 45 }] });
  assert.equal(recorded.length, 1);
  assert.equal(recorded[0].id, 'c-1');
  assert.equal(recorded[0].opts.amount, 45);
  assert.equal(recorded[0].opts.saleRef, entry.ref);
  assert.deepEqual(JSON.parse(JSON.stringify(recorded[0].opts.items)), [{ name: 'Tacos', qty: 1, total: 45 }]);
  assert.equal(recorded[0].opts.method, 'especes');
});
await ok('#0168 one sale is one visit: the client lets go after the sale', () => {
  const recorded = [];
  const { api } = loadPosSale(recorded);
  api.attachClient({ id: 'c-1', name: 'TEST KIWI' });
  api.record('fastfood', { total: 45, method: 'carte', label: 'A', ref: 'T-1', lines: [] });
  api.record('fastfood', { total: 30, method: 'carte', label: 'B', ref: 'T-2', lines: [] });
  assert.equal(recorded.length, 1);
  assert.equal(api.attachedClient(), null);
});
await ok('#0168 a sale with no attached client credits nobody', () => {
  const recorded = [];
  const { api } = loadPosSale(recorded);
  api.record('fastfood', { total: 45, method: 'carte', label: 'A', ref: 'T-1', lines: [] });
  assert.equal(recorded.length, 0);
});
await ok('#0168 detaching before the sale credits nobody', () => {
  const recorded = [];
  const { api } = loadPosSale(recorded);
  api.attachClient({ id: 'c-1', name: 'TEST KIWI' });
  api.attachClient(null);
  api.record('fastfood', { total: 45, method: 'carte', label: 'A', ref: 'T-1', lines: [] });
  assert.equal(recorded.length, 0);
});

/* ── the customer link, end to end: real book, real till, real /api/clients ──
 * The client a card attaches (clients-book saleTarget) or a restaurant note
 * carries (caisse-accounting creditSaleToClient) must end up on the client's
 * persisted record: the device's book, the D1 purchase ledger, and a second
 * device that pulls the book afterwards. */
const f = await server();
await f.reset({ model: 'visit', visit: { target: 10 } });
const bookText = fs.readFileSync(new URL('../assets/clients-book.js', import.meta.url), 'utf8');
const settle = async () => { for (let i = 0; i < 12; i++) await new Promise((r) => setTimeout(r, 4)); };
function device(bodyClass) {
  const values = new Map([['kiwiPaired', '1'], ['kiwiPairedVenue', JSON.stringify({ merchant: f.merchant })], ['kiwi:posDevice', 'A7'], ['kiwiLive', '1'], ['kiwiLiveMerchant', f.merchant]]);
  const localStorage = { getItem: (k) => (values.has(k) ? values.get(k) : null), setItem: (k, v) => values.set(k, String(v)), removeItem: (k) => values.delete(k), key: (i) => [...values.keys()][i] || null, get length() { return values.size; } };
  const stores = {};
  const define = (name, opts) => { const s = { data: {}, get(k) { return s.data[k] || (opts && opts.blank ? opts.blank() : null); }, set(v, k) { s.data[k] = JSON.parse(JSON.stringify(v)); }, subscribe() { return () => {}; } }; stores[name] = s; return s; };
  const events = [];
  const document = { hidden: false, body: { className: bodyClass, appendChild() {} }, addEventListener() {}, dispatchEvent() { return true; }, getElementById: () => null, querySelectorAll: () => [] };
  const window = {
    localStorage, document, KiwiStore: { define, currentVenue: () => f.merchant }, KiwiEnv: { isReal: () => true },
    KiwiDayReport: { businessDay: () => '2026-12-06', today: () => '2026-12-06', dayBounds: () => ({ from: 0, to: Date.now() + 1e8 }) },
    addEventListener() {}, dispatchEvent(e) { events.push(e); return true; },
  };
  window.window = window;
  const fetch = async (url, opts = {}) => {
    const u = new URL(String(url), 'https://kiwi.test');
    if (u.pathname === '/api/clients') return opts.method === 'POST' ? f.request(JSON.parse(opts.body)) : f.request({}, true);
    return Response.json({ ok: true, sales: [] });
  };
  const ctx = vm.createContext({
    console, window, document, localStorage, KiwiStore: window.KiwiStore, KiwiEnv: window.KiwiEnv, Date, Map, Set, Math, JSON, Uint8Array, Intl,
    CustomEvent: class { constructor(type, init) { this.type = type; this.detail = init && init.detail; } },
    crypto: globalThis.crypto, setTimeout, clearTimeout, setInterval: () => 1, clearInterval() {}, fetch, tr: (s) => s,
  });
  vm.runInContext(deadlineVmSource(read('assets/clients-store.js')), deadlineVmContext(ctx));
  vm.runInContext(read('assets/pos-sale.js'), ctx, { filename: 'pos-sale.js' });
  ctx.KiwiClients = window.KiwiClients; ctx.KiwiPosSale = window.KiwiPosSale;
  /* The card's « attach to the sale » target, as clients-book.js builds it. */
  vm.runInContext(['POS_ATTACH', 'posAttachOn', 'saleTarget'].map((n) => named(bookText, n)).join('\n'), ctx);
  const KC = window.KiwiClients;
  return { ctx, KC, events, pull: () => new Promise((r) => KC.pull(f.merchant, r)), client: () => KC.get('client-fixture', f.merchant) };
}
const ledger = () => f.sql.prepare('SELECT ref, client_id, amount, method, items, sale_ref, visits FROM client_purchase_events WHERE merchant = ? ORDER BY created_ts').all(f.merchant);

await ok('#0168 on a KiwiPosSale till the client card attaches to the sale, and the paid sale lands on the persisted client', async () => {
  const d = device('is-unlocked is-pos-fastfood');
  await d.pull();
  const target = vm.runInContext('saleTarget()', d.ctx);
  assert.ok(target && target.pos === true, 'the card offers « Attacher à la vente en cours »');
  target.attach(d.client());
  assert.equal(target.current(), 'client-fixture');
  assert.ok(d.events.some((e) => e.type === 'kiwi:pos-sale-client' && e.detail && e.detail.id === 'client-fixture'), 'the pill hears the attach');
  const entry = d.KC && d.ctx.KiwiPosSale.record('fastfood', { total: 45, method: 'especes', label: 'Comptoir', ref: 'T-1', lines: [{ name: 'Tacos', qty: 1, total: 45 }] });
  await settle();
  const local = d.client();
  assert.equal(local.visits, 1);
  assert.equal(local.history[0].ref, entry.ref);
  assert.deepEqual(JSON.parse(JSON.stringify(local.history[0].items)), [{ name: 'Tacos', qty: 1, total: 45 }]);
  const rows = ledger();
  assert.equal(rows.length, 1, 'one purchase in the D1 ledger');
  assert.equal(rows[0].client_id, 'client-fixture');
  assert.equal(rows[0].sale_ref, entry.ref);
  assert.equal(rows[0].method, 'especes');
  assert.deepEqual(JSON.parse(rows[0].items).map((i) => [i.name, i.qty]), [['Tacos', 1]]);
  assert.equal(target.current(), null, 'one sale is one visit: the card lets go');
  /* A second device pulls the book: the purchase is on the client there too. */
  const other = device('is-unlocked is-pos-fastfood');
  await other.pull();
  const there = other.client();
  assert.ok(there && there.history && there.history.some((h) => h.ref === entry.ref), 'another till sees the ticket on the client');
});

for (const trade of ['boutique', 'maison', 'hotel']) {
  await ok(`#0168 the ${trade} till attaches from its own ticket: the card offers no KiwiPosSale attach`, async () => {
    const d = device('is-unlocked is-pos-' + trade);
    assert.equal(vm.runInContext('saleTarget()', d.ctx), null);
  });
}

await ok('#0168 the restaurant credits the note\'s client with items, ticket and method, on the persisted client', async () => {
  await f.reset({ model: 'visit', visit: { target: 10 } });
  const d = device('is-unlocked');
  await d.pull();
  const order = { client: { id: 'client-fixture', name: 'Client' }, paid: false };
  const toasts = [], printed = [];
  const c = declarations('assets/caisse-accounting.js', ['creditSaleToClient'], {
    attachReceipt: (entry, won) => printed.push([entry.clientId, won]),
    saleClient: { id: 'client-fixture', name: 'Client', phone: '', ctx: 'table-4' },
    clientsOn: () => true, renderSaleClient() {}, toast: (m) => toasts.push(m), console, saleContextKey: () => 'table-4',
    KiwiCaisseSaleClient: { kept: () => order.client || null, pin: (rec) => { if (rec) order.client = rec; else delete order.client; } }, KiwiClients: d.KC,
  });
  c.creditSaleToClient({ id: 'sale-r-1', ref: 'R-12', amount: 120, method: 'carte', time: new Date('2026-12-06T12:00:00Z'), lines: [{ name: 'Tajine', qty: 2, total: 100, itemId: 'tajine' }, { name: 'Thé', qty: 1, total: 20 }] });
  await settle();
  assert.equal(c.saleClient, null, 'a note is one visit: the client lets go');
  assert.ok(!('client' in order), 'the paid order no longer carries the client');
  const h = d.client().history[0];
  assert.equal(h.ref, 'R-12');
  assert.equal(h.method, 'carte');
  assert.deepEqual(JSON.parse(JSON.stringify(h.items)), [{ name: 'Tajine', qty: 2, total: 100, id: 'tajine' }, { name: 'Thé', qty: 1, total: 20 }]);
  const rows = ledger();
  assert.equal(rows.length, 1);
  assert.equal(rows[0].sale_ref, 'R-12');
  assert.equal(rows[0].method, 'carte');
  assert.deepEqual(JSON.parse(rows[0].items).map((i) => i.name), ['Tajine', 'Thé']);
  assert.ok(toasts.some((m) => /passage enregistré|récompense/.test(m)), 'the cashier hears it');
  assert.deepEqual(printed, [['client-fixture', 0]], 'the receipt learns whose visit it is, and what this sale earned');
  /* The reward given on this very note empties the card: « récompense atteinte » was still announced (25 Dec 2026). */
  d.KC.setConfig({ ...d.KC.config(), auto: false, model: 'visit', visit: { target: 2, reward: '1 offert' } });
  for (const [nth, settled, word] of [[2, undefined, 'récompense atteinte'], [3, false, 'passage enregistré'], [4, true, 'récompense atteinte']]) {
    toasts.length = 0;
    c.saleClient = { id: 'client-fixture', name: 'Client', phone: '', ctx: 'table-4' };
    c.KiwiSaleReward = { settle: () => settled };   // nothing on this note · the last one given · another one waits
    c.creditSaleToClient({ id: 'sale-r-' + nth, ref: 'R-1' + nth, amount: 40, method: 'cash', time: new Date(), lines: [] });
    assert.deepEqual(toasts, ['Client · ' + word], 'sale ' + nth);
  }
});
f.close && f.close();

console.log(`\ncaisse-client-sale: ${passed} passed, ${failed} failed`);
if (failed) process.exit(1);
