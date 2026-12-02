#!/usr/bin/env node
/* menu deals · the server side (functions/api/menu.js, order/_guest-pricing.js).
 * Deals and combos survive publishing, the public carte carries them (a deal
 * with a code stays secret), priceOrder applies « X achetés, Y offerts » with
 * the server's clock, and only the owner's dashboard can publish them.
 *   node tools/menu-deals-server-test.mjs
 * Spec: docs/superpowers/specs/2026-12-02-restaurant-promotions-design.md */
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { priceOrder } from '../functions/api/order/_lib.js';
import { sanitizeMenu, publicMenu, onRequestPost as publish } from '../functions/api/menu.js';
import { walletDb } from './wallet-d1-shim.mjs';

let passed = 0, failed = 0;
const ok = async (label, fn) => { try { await fn(); passed++; console.log('  ✓ ' + label); } catch (e) { failed++; console.log('  ✗ ' + label + '\n      ' + String(e.message).split('\n')[0]); } };
const at = (h, mi = 0) => Date.UTC(2026, 11, 2, h, mi);     /* Wednesday 2 Dec 2026, Casablanca = UTC */

const RAW = {
  cats: [{ id: 'des', name: 'Desserts' }, { id: 'plats', name: 'Plats' }, { id: 'boissons', name: 'Boissons' }, { id: 'combos', name: 'Combos' }],
  items: [
    { id: 'tira', name: 'Tiramisù', price: 45, catId: 'des' },
    { id: 'burger', name: 'Burger', price: 50, catId: 'plats' },
    { id: 'frites', name: 'Frites', price: 25, catId: 'plats' },
    { id: 'cola', name: 'Cola', price: 15, catId: 'boissons' },
    { id: 'menu79', name: 'Menu Burger', price: 79, catId: 'combos', combo: true, comboBadge: 'Combo midi', comboStart: '12:00', comboEnd: '15:00', comboDays: [1, 2, 3, 4, 5],
      formula: { slots: [
        { id: 's1', label: 'Burger', min: 1, max: 1, choices: [{ itemId: 'burger', extra: 0 }] },
        { id: 's2', label: 'Frites', min: 1, max: 1, choices: [{ itemId: 'frites', extra: 0 }] },
        { id: 's3', label: 'Boisson', min: 1, max: 1, choices: [{ itemId: 'cola', extra: 0 }] },
      ] } },
  ],
  deals: [
    { id: 'd1', name: 'Tiramisù 2 pour 1', buy: 1, get: 1, off: 100, items: ['tira'], start: '17:00', end: '19:00', createdAt: 1 },
    { id: 'secret', name: 'Mardi', buy: 1, get: 1, off: 100, items: ['cola'], code: 'mardi', createdAt: 2 },
  ],
};
const published = sanitizeMenu(RAW);
const envFor = (menu) => { const data = JSON.stringify(menu); return { DB: { prepare: () => ({ bind: () => ({ first: async () => ({ data, updated_ts: 1 }) }) }) } }; };
const env = envFor(published);
const total = (r) => r.lines.reduce((s, l) => s + Math.round(l.unitPrice * 100) * l.qty, 0) / 100;

console.log('■ menu deals · publish');
await ok('deals never land in promos', () => {
  assert.equal(published.deals.length, 2);
  assert.equal('promos' in published, false);
  assert.deepEqual([published.deals[0].buy, published.deals[0].get, published.deals[0].off, published.deals[1].code], [1, 1, 100, 'MARDI']);
});
await ok('combo fields survive publish, typed', () => {
  const m = published.items.find((i) => i.id === 'menu79');
  assert.deepEqual([m.combo, m.comboBadge, m.comboStart, m.comboEnd, m.comboDays], [true, 'Combo midi', '12:00', '15:00', [1, 2, 3, 4, 5]]);
  assert.equal('combo' in published.items.find((i) => i.id === 'tira'), false, 'a plain dish keeps its old shape');
  const bad = sanitizeMenu({ ...RAW, items: [{ id: 'x', name: 'x', price: 5, combo: 'yes', comboStart: '25:00', comboBadge: 'x'.repeat(40) }] }).items[0];
  assert.equal('combo' in bad, false, 'combo must be exactly true');
});
await ok('a menu without deals has no deals key: its shape is unchanged', () => {
  assert.equal('deals' in sanitizeMenu({ cats: RAW.cats, items: RAW.items.slice(0, 3) }), false);
});
await ok('re-saving the published menu keeps deals and combos', () => {
  const again = sanitizeMenu(JSON.parse(JSON.stringify(published)));
  assert.deepEqual(again.deals, published.deals);
  assert.equal(again.items.find((i) => i.id === 'menu79').combo, true);
});

console.log('■ menu deals · public carte');
await ok('the public carte carries deals without the secret one, and the combo compareAt', () => {
  const pub = publicMenu(published, true);
  assert.deepEqual(pub.deals.map((d) => d.id), ['d1']);
  assert.equal(pub.items.find((i) => i.id === 'menu79').compareAt, 90);
  assert.equal('compareAt' in pub.items.find((i) => i.id === 'tira'), false);
});

console.log('■ menu deals · priceOrder');
await ok('2 pour 1 inside the window: two tiramisù cost one, with a stamped free line', async () => {
  const r = await priceOrder(env, 'm', [{ id: 'tira', qty: 2, uid: 'u1' }], { now: at(18, 0) });
  assert.equal(r.total, 45);
  assert.equal(total(r), 45);
  const free = r.lines.find((l) => l.promo && l.promo.deal);
  assert.deepEqual([free.qty, free.unitPrice, free.promo.badge, free.promo.before, free.id, free.name], [1, 0, '2 pour 1', 45, 'tira', 'Tiramisù']);
  assert.notEqual(free.uid, 'u1', 'the free line has its own uid');
  assert.equal('itemId' in free, false, 'the canonical line keeps its own shape');
  assert.equal('catId' in free, false);
});
await ok('window closed at the server: 19:01 pays both', async () => {
  const r = await priceOrder(env, 'm', [{ id: 'tira', qty: 2 }], { now: at(19, 1) });
  assert.equal(r.total, 90);
  assert.equal(r.lines.some((l) => l.promo && l.promo.deal), false);
});
await ok('a device cannot send its own free line: the server prices from scratch', async () => {
  const r = await priceOrder(env, 'm', [{ id: 'tira', qty: 1, unitPrice: 0, promo: { deal: true, before: 45, id: 'd1' } }, { id: 'cola', qty: 2 }], { now: at(18, 0) });
  assert.equal(r.total, 45 + 30, 'one tiramisù at full price and two colas (the coded deal waits for its code)');
});
await ok('a combo is priced at its own price, never discounted by a deal', async () => {
  const uid = 'f1';
  const r = await priceOrder(env, 'm', [
    { id: 'menu79', qty: 1, kind: 'formula', formulaUid: uid },
    { id: 'burger', qty: 1, kind: 'formula-part', formulaUid: uid, formulaSlotId: 's1' },
    { id: 'frites', qty: 1, kind: 'formula-part', formulaUid: uid, formulaSlotId: 's2' },
    { id: 'cola', qty: 1, kind: 'formula-part', formulaUid: uid, formulaSlotId: 's3' },
  ], { now: at(13, 0) });
  assert.equal(r.total, 79);
});

console.log('■ menu deals · only the dashboard publishes');
await ok('a paired till cannot publish a menu (deals or not)', async () => {
  const { DB } = walletDb();
  const AUTH_SECRET = 'menu-deals-test-secret-0123456789';
  const till = createHmac('sha256', AUTH_SECRET).update('kiwi-till-v1:pasta-corner').digest('hex');
  const res = await publish({ request: new Request('https://kiwi-os.com/api/menu', { method: 'POST', headers: { cookie: 'kiwi_till=' + till, 'content-type': 'application/json' }, body: JSON.stringify({ merchant: 'pasta-corner', data: RAW }) }), env: { DB, AUTH_SECRET } });
  assert.equal(res.status, 401);
  assert.equal(await DB.prepare('SELECT COUNT(*) AS n FROM menus').first().then((r) => r.n), 0);
});

console.log(`menu-deals-server: ${passed} passed, ${failed} failed`);
if (failed) process.exit(1);
