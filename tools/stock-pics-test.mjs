#!/usr/bin/env node
/* tools/stock-pics-test.mjs · Stock en photos (15 déc. 2026).
 *
 *   · every picture key in assets/stock-pics.js has its file in
 *     assets/stock-photos/, and every file there has a key (no orphan photos);
 *   · the names an owner really types find the right picture (Amira Café's
 *     stock, plus the pack/penne traps that once matched the wrong one);
 *   · the WhatsApp order text carries the lines and the store, and never an
 *     em dash;
 *   · the till module is behind features.stockPictures, the loader keeps the
 *     Stock router after inventory.js loads, and God mode lists the switch;
 *   · the bell builds stock-price / stock-orders-todo / stock-orders from the
 *     procurement doc, and both order lines open Stock › Commandes;
 *   · an order made at the till rings the owner's phone once (19 déc. 2026);
 *   · the price confirmed at delivery reaches the cost the margins read.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
let passed = 0;
const ok = (name, fn) => { fn(); passed++; };

const sandbox = { window: {}, console, navigator: {}, document: {} };
vm.createContext(sandbox);
vm.runInContext(read('assets/stock-pics.js'), sandbox);
const K = sandbox.window.KiwiStockPics;
assert.ok(K, 'KiwiStockPics is defined');

ok('every key has a photo and every photo a key', () => {
  const files = new Set(fs.readdirSync(path.join(ROOT, 'assets/stock-photos')).filter((f) => f.endsWith('.webp')).map((f) => f.slice(0, -5)));
  const keys = new Set(K.keys());
  assert.ok(keys.size >= 200, 'at least 200 pictures');
  for (const k of keys) assert.ok(files.has(k), 'missing photo for ' + k);
  for (const f of files) assert.ok(keys.has(f), 'photo without a key: ' + f);
});

ok('real names find the right picture', () => {
  const cases = {
    'Poulet fermier entier': 'poulet_entier', 'Viande hachée': 'boeuf_hache', 'Oranges à jus': 'orange',
    "Jus d'orange": 'jus_orange', 'Pâtes penne': 'penne', 'Lait demi-écrémé pack x6': 'lait_pack', 'Lait entier': 'lait',
    'Eau minérale pack 6': 'eau_pack', 'Tomates': 'tomate', 'Oignons rouges': 'oignon_rouge',
  };
  for (const [name, key] of Object.entries(cases)) assert.equal(K.match(name), key, name);
  assert.equal(K.photoKey({ name: 'Tomates', photoKey: 'none' }), '', 'photoKey none disables the picture');
  assert.equal(K.photoKey({ name: 'Tomates', photoKey: 'citron' }), 'citron', 'an owner choice wins');
  assert.match(K.src('tomate'), /^\/assets\/stock-photos\/tomate\.webp\?v=\d+$/);
});

ok('the WhatsApp order text', () => {
  const text = K.orderText({ number: 'BC-00007', lines: [{ name: 'Lait', qty: 2, packText: 'pack (6 L)' }], expectedDate: '2026-12-16' },
    { name: 'Crémerie' }, { name: 'Amira Café', address: '12 rue X', city: 'Tanger', phone: '0600000000' });
  assert.match(text, /BC-00007/); assert.match(text, /Lait : 2 pack \(6 L\)/); assert.match(text, /Amira Café/);
  assert.ok(!/—/.test(text), 'no em dash in supplier copy');
});

await (async () => {
  const html = read('kiwi-caisse.html');
  assert.match(html, /data-caisse-lazy="stock-pictures"/);
  assert.match(html, /data-caisse-lazy="stock-pics"/);
  /* The real loader in a small page: the switch comes with the kiwi-config event, and
     the Stock router survives inventory.js, which declares its own openStock. */
  const opened = [], listeners = {}, saved = new Map(), scripts = [];
  const win = {};
  const page = { window: win, Promise, Error, Object,
    localStorage: { getItem: (k) => (saved.has(k) ? saved.get(k) : null), setItem: (k, v) => saved.set(k, v), removeItem: (k) => saved.delete(k) },
    document: { addEventListener: (t, fn) => { listeners[t] = fn; }, querySelectorAll: () => [], write() {}, createElement: () => ({}),
      querySelector: (sel) => ({ getAttribute: () => sel.match(/"([^"]+)"/)[1] }),
      head: { appendChild: (el) => { scripts.push(el.src);
        if (el.src === 'inventory') win.openStock = () => { opened.push('classic'); };
        if (el.src === 'stock-pictures') win.openStockPictures = () => { opened.push('pictures'); };
        el.onload(); } } } };
  vm.runInNewContext(read('assets/caisse/workflows-loader.js'), page);
  const set = (features) => listeners['kiwi-config']({ detail: { features } });
  const router = win.openStock;
  await win.openStock();
  set({ stockPictures: 'true' }); await win.openStock();
  set({ stockPictures: true }); await win.openStock();
  assert.equal(saved.get('kiwiStockPictures'), '1', 'kept on the device for an offline start');
  set({}); await win.openStock();
  assert.deepEqual(opened, ['classic', 'classic', 'pictures', 'classic'], 'pictures only when the switch is strictly on');
  assert.equal(win.openStock, router, 'inventory.js does not replace the router');
  assert.deepEqual(scripts, ['inventory', 'stock-pictures'], 'each screen loads once');
  const mod = read('assets/caisse/stock-pictures.js');
  assert.ok(!/font-style:\s*italic/.test(mod) && !/—/.test(mod), 'no italics, no em dash');
  assert.match(mod, /position:fixed;inset:0;z-index:39;/, 'same layer as the classic Stock screen, under the till lock'); assert.ok(!/location\.href\s*=/.test(mod + read('assets/stock-pics.js')), 'never navigates the till away');
  assert.match(read('assets/admin/console-kit.js'), /key:'stockPictures'[^}]*off:true/);
  passed++;
})();

const { notificationsFor } = await import(path.join(ROOT, 'functions/api/notifications.js'));
const now = Date.UTC(2026, 11, 15, 12);
const doc = {
  orders: [{ id: 'po-1', origin: 'caisse', status: 'draft', createdAt: now - 3600e3 }, { id: 'po-2', origin: 'caisse', status: 'sent', createdAt: now - 3 * 86400e3 },
    { id: 'po-3', origin: 'caisse', status: 'sent', createdAt: now - 3 * 86400e3, sentAt: now - 7200e3 }, { id: 'po-4', origin: 'caisse', status: 'cancelled', createdAt: now - 60e3 },
    { id: 'po-5', status: 'draft', createdAt: now - 60e3 }],
  receipts: [{ id: 'grn-1', receivedAt: now - 2 * 86400e3, priceAlerts: [{ itemId: 'a', prev: 10, price: 14, pct: 40 }, { itemId: 'b', prev: 5, price: 7, pct: 40 }] },
    { id: 'grn-2', receivedAt: now - 9 * 86400e3, priceAlerts: [{ itemId: 'c', prev: 1, price: 2, pct: 100 }] }],
};
const db = { prepare: (sql) => ({ bind: (...args) => ({
  first: async () => (/feature = 'procurement'/.test(sql) ? { data: JSON.stringify(doc) } : null),
  all: async () => ({ results: [] }),
}) }) };
const out = await notificationsFor(db, 'amira-cafe', now);
const items = Array.isArray(out) ? out : (out.items || []);
ok('the bell shows price jumps and till orders', () => {
  const price = items.find((i) => i.kind === 'stock-price');
  assert.ok(price, 'stock-price present'); assert.equal(price.n, 2); assert.equal(price.severity, 'action'); assert.equal(price.nav.action, 'nav-stock');
  const orders = items.find((i) => i.kind === 'stock-orders');
  assert.ok(orders, 'stock-orders present'); assert.equal(orders.n, 1, 'only the one sent in the last 24 h'); assert.equal(orders.severity, 'info');
  const todo = items.find((i) => i.kind === 'stock-orders-todo');
  assert.ok(todo, 'an order left to the owner waits in the bell'); assert.equal(todo.n, 1); assert.equal(todo.severity, 'action');
  for (const it of [orders, todo]) assert.deepEqual(it.nav, { action: 'nav-stock', arg: 'orders' }, 'Voir opens the orders tab');
  assert.match(read('assets/stock.js'), /H\['nav-stock'\] = \(_el, tab\) => \{ if \(tab === 'orders'\) stCurrentTab = 'orders'; showPage\(\); \}/);
});

const { stockOrderEvents, stockOrderMessage } = await import(path.join(ROOT, 'functions/api/push/_stock-orders.js'));
ok('an order made at the till rings the phone once', () => {
  const line = { itemId: 'a', qty: 1 };
  const draft = { id: 'o1', origin: 'caisse', status: 'draft', supplierId: 's1', lines: [line, line], toOwnerAt: now, toOwnerBy: 'Sara' };
  const after = { suppliers: [{ id: 's1', name: 'Primeurs Atlas' }], orders: [draft] };
  const ev = stockOrderEvents({ orders: [] }, after, now);
  assert.equal(ev.length, 1); assert.equal(ev[0].type, 'todo');
  assert.deepEqual(stockOrderEvents(after, after, now), [], 'the next save of the same order is silent');
  assert.deepEqual(stockOrderEvents({ orders: [] }, after, now + 2 * 3600e3), [], 'an old copy coming back is silent');
  assert.deepEqual(stockOrderEvents({}, { orders: [{ ...draft, origin: 'dashboard' }] }, now), [], 'the owner is not told of their own order');
  assert.equal(stockOrderEvents(after, { orders: [{ ...draft, status: 'sent', sentAt: now, sentFrom: 'caisse' }] }, now)[0].type, 'sent');
  assert.deepEqual(stockOrderEvents(after, { orders: [{ ...draft, status: 'sent', sentAt: now, sentVia: 'manuel' }] }, now), [], 'sent by the owner from the dashboard: silent');
  for (const lang of ['fr', 'en', 'ar']) {
    const m = stockOrderMessage(ev[0], lang);
    assert.ok(m.title && /Primeurs Atlas/.test(m.body) && /Sara/.test(m.body) && !/\u2014/.test(m.title + m.body), lang);
    assert.equal(m.data.kiwi.nav, 'stock-orders');
  }
  const store = read('functions/api/store.js').replace(/\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '');
  assert.match(store, /stockOrderPushes\(/, 'store.js really calls it (not inside a comment)');
});

ok('a received price goes to the cost (behaviour in caisse-stock-sync-test.mjs)', () => {
  const mod = read('assets/caisse/stock-pictures.js');
  assert.match(mod, /S\.setReceivedCost\(/, 'the price reaches the cost, not only the supplier card');
});

console.log(`stock-pics: ${passed} checks passed`);
