#!/usr/bin/env node
/* menu deals · « X achetés, Y offerts » and combos (assets/menu-promos.js),
 * without a browser. Same file on the till, the waiter app, the guest page and
 * the server, so what it decides here is what a customer pays everywhere.
 *   node tools/menu-deals-test.mjs
 * Spec: docs/superpowers/specs/2026-12-02-restaurant-promotions-design.md */
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = process.env.KIWI_ROOT || path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const law = await import(pathToFileURL(path.join(root, 'functions/api/_zone-law.js')).href);
globalThis.KiwiZoneLaw = { ZONE_LAWS: law.ZONE_LAWS, effectiveZone: law.effectiveZone, DateTimeFormat: law.DateTimeFormat };
await import(pathToFileURL(path.join(root, 'assets/promo-rules.js')).href);
await import(pathToFileURL(path.join(root, 'assets/menu-promos.js')).href);
const P = globalThis.KiwiMenuPromos;

let passed = 0, failed = 0;
const ok = (label, fn) => { try { fn(); passed++; console.log('  ✓ ' + label); } catch (e) { failed++; console.log('  ✗ ' + label + '\n      ' + String(e.message).split('\n')[0]); } };

/* Casablanca is UTC+0 since 20 Sept 2026: Wednesday 2 December 2026. */
const at = (h, mi) => Date.UTC(2026, 11, 2, h, mi);
const NOW = at(18, 30);
const MENU = {
  cats: [{ id: 'des' }, { id: 'pizza' }, { id: 'boissons' }, { id: 'plats' }, { id: 'combos' }],
  items: [
    { id: 'tira', catId: 'des', price: 45 }, { id: 'p90', catId: 'pizza', price: 90 }, { id: 'p80', catId: 'pizza', price: 80 },
    { id: 'p70', catId: 'pizza', price: 70 }, { id: 'pl', catId: 'plats', price: 60 }, { id: 'cola', catId: 'boissons', price: 15 },
    { id: 'jus', catId: 'boissons', price: 20 }, { id: 'burger', catId: 'plats', price: 50 }, { id: 'burger2', catId: 'plats', price: 60 },
    { id: 'frites', catId: 'plats', price: 25 },
    { id: 'menu79', catId: 'combos', price: 79, combo: true, formula: { slots: [
      { id: 's1', label: 'Burger', min: 1, max: 1, choices: [{ itemId: 'burger', extra: 0 }, { itemId: 'burger2', extra: 10 }] },
      { id: 's2', label: 'Frites', min: 1, max: 1, choices: [{ itemId: 'frites', extra: 0 }] },
      { id: 's3', label: 'Boisson', min: 1, max: 1, choices: [{ itemId: 'cola', extra: 0 }, { itemId: 'jus', extra: 0 }] },
      { id: 's4', label: 'Sauce', min: 0, max: 2, choices: [{ itemId: 'frites', extra: 0 }] },
    ] } },
  ],
};
const deal = (extra) => P.sanitizeDeals([{ id: 'd1', name: 'Tiramisù 2 pour 1', buy: 1, get: 1, off: 100, items: ['tira'], createdAt: 1, ...extra }], MENU)[0];
const total = (lines) => Math.round(lines.reduce((s, l) => s + Math.round(l.unitPrice * 100) * l.qty, 0)) / 100;
const dealLines = (lines) => lines.filter((l) => l.promo && l.promo.deal);

console.log('■ menu deals · sanitize');
ok('sanitizeDeals keeps a well-formed deal, typed', () => {
  assert.deepEqual(deal(), { id: 'd1', name: 'Tiramisù 2 pour 1', buy: 1, get: 1, off: 100, all: false, cats: [], items: ['tira'], from: '', to: '', days: [], start: '', end: '', paused: false, createdAt: 1 });
});
ok('sanitizeDeals drops an empty target, clamps buy, get and off, caps at 20', () => {
  assert.equal(P.sanitizeDeals([{ id: 'x', name: 'x', buy: 1, get: 1, off: 100, items: ['ghost'] }], MENU).length, 0);
  const d = P.sanitizeDeals([{ id: 'x', name: 'x', buy: 40, get: 0, off: 400, all: true }], MENU)[0];
  assert.deepEqual([d.buy, d.get, d.off], [9, 1, 100]);
  const many = Array.from({ length: 30 }, (_, i) => ({ id: 'd' + i, name: 'd' + i, buy: 1, get: 1, off: 100, all: true }));
  assert.equal(P.sanitizeDeals(many, MENU).length, 20);
});
ok('a deal never comes out of sanitize() as a discount (the promos list stays apart)', () => {
  assert.equal(P.sanitize([{ id: 'd1', name: 'x', kind: 'bogo', buy: 1, get: 1, off: 100, items: ['tira'] }], MENU).length, 0);
});
ok('dealBadge speaks the deal', () => {
  assert.equal(P.dealBadge(deal(), 'fr'), '2 pour 1');
  assert.equal(P.dealBadge(deal({ buy: 2 }), 'fr'), '3 pour 2');
  assert.equal(P.dealBadge(deal({ off: 50 }), 'fr'), '2e à −50 %');
  assert.equal(P.dealBadge(deal(), 'en'), '2 for 1');
  assert.equal(P.dealBadge(deal({ buy: 3, get: 2, off: 30 }), 'fr'), '5 achetés, 2 à −30 %');
});

console.log('■ menu deals · pricing a cart');
ok('2 pour 1: two tiramisù cost one', () => {
  const r = P.applyDeals([{ lineId: 'L1', itemId: 'tira', catId: 'des', qty: 2, unitPrice: 45, name: 'Tiramisù' }], [deal()], NOW, 'fr');
  assert.equal(total(r.lines), 45);
  assert.equal(r.lines.length, 2);
  const free = dealLines(r.lines)[0];
  assert.deepEqual([free.qty, free.unitPrice, free.promo.badge, free.promo.before, free.promo.id, free.dealOf, free.name], [1, 0, '2 pour 1', 45, 'd1', 'L1', 'Tiramisù']);
  assert.equal(r.saved, 45);
});
ok('3 pour 2 gives the cheapest pizza', () => {
  const lines = [['p90', 90], ['p80', 80], ['p70', 70]].map(([id, p]) => ({ lineId: id, itemId: id, catId: 'pizza', qty: 1, unitPrice: p }));
  const r = P.applyDeals(lines, [deal({ buy: 2, items: [], cats: ['pizza'] })], NOW, 'fr');
  assert.equal(total(r.lines), 170);
  assert.equal(dealLines(r.lines)[0].itemId, 'p70');
});
ok('2e à −50 %: three plates are one pair and one full', () => {
  const r = P.applyDeals([{ lineId: 'L', itemId: 'pl', catId: 'plats', qty: 3, unitPrice: 60 }], [deal({ off: 50, items: ['pl'] })], NOW, 'fr');
  assert.equal(total(r.lines), 150);
  assert.equal(r.saved, 30);
});
ok('an odd unit stays at full price, nothing saved', () => {
  const r = P.applyDeals([{ lineId: 'L', itemId: 'tira', catId: 'des', qty: 1, unitPrice: 45 }], [deal()], NOW, 'fr');
  assert.equal(total(r.lines), 45); assert.equal(r.saved, 0); assert.equal(dealLines(r.lines).length, 0);
});
ok('best of deal or promo: the cheaper cart wins, never both', () => {
  const promo = { id: 'p1', name: 'Fin de service', badge: '−60 %', before: 100 };
  const lines = [{ lineId: 'L', itemId: 'tira', catId: 'des', qty: 2, unitPrice: 40, promo }];
  const r = P.applyDeals(lines, [deal()], NOW, 'fr');
  assert.equal(total(r.lines), 80, 'the −60 % promo (80) beats 2 pour 1 at full price (100)');
  assert.equal(dealLines(r.lines).length, 0);
  const small = [{ lineId: 'L', itemId: 'tira', catId: 'des', qty: 2, unitPrice: 90, promo: { ...promo, badge: '−10 %' } }];
  const r2 = P.applyDeals(small, [deal({ items: ['tira'] })], NOW, 'fr');
  assert.equal(total(r2.lines), 100, 'here 2 pour 1 at full price (100) beats −10 % (180)');
  assert.ok(r2.lines.every((l) => !l.promo || l.promo.deal), 'the paid unit loses its −10 %: one promotion per unit');
});
ok('deal recomputes from scratch: a qty cut takes the free unit back', () => {
  const r = P.applyDeals([{ lineId: 'L1', itemId: 'tira', catId: 'des', qty: 2, unitPrice: 45 }], [deal()], NOW, 'fr');
  const edited = r.lines.filter((l) => !(l.promo && l.promo.deal)).map((l) => ({ ...l, qty: 1 }));
  const again = P.applyDeals(r.lines.map((l) => l.promo && l.promo.deal ? l : { ...l, qty: 0 }).filter((l) => l.qty > 0), [deal()], NOW, 'fr');
  assert.equal(total(again.lines), 45, 'a lone deal line merges back to its source at full price');
  assert.equal(dealLines(again.lines).length, 0);
  const re = P.applyDeals(edited, [deal()], NOW, 'fr');
  assert.equal(total(re.lines), 45);
  const twice = P.applyDeals(r.lines, [deal()], NOW, 'fr');
  assert.equal(total(twice.lines), 45, 'applying twice changes nothing');
  assert.equal(twice.lines.length, 2);
});
ok('applyDeals never mutates its input', () => {
  const input = [{ lineId: 'L1', itemId: 'tira', catId: 'des', qty: 2, unitPrice: 45 }];
  const copy = JSON.stringify(input);
  P.applyDeals(input, [deal()], NOW, 'fr');
  assert.equal(JSON.stringify(input), copy);
});
ok('a formula never enters a deal', () => {
  const r = P.applyDeals([{ lineId: 'F', itemId: 'tira', catId: 'des', qty: 2, unitPrice: 79, kind: 'formula' }], [deal()], NOW, 'fr');
  assert.equal(total(r.lines), 158);
});
ok('the window: 17:00 to 19:00 applies at 18:30, not at 19:30', () => {
  const d = deal({ start: '17:00', end: '19:00' });
  const lines = [{ lineId: 'L', itemId: 'tira', catId: 'des', qty: 2, unitPrice: 45 }];
  assert.equal(total(P.applyDeals(lines, [d], at(18, 30), 'fr').lines), 45);
  assert.equal(total(P.applyDeals(lines, [d], at(19, 30), 'fr').lines), 90);
  assert.equal(P.dealStatus(d, at(19, 30)), 'waiting');
  assert.equal(P.dealStatus({ ...d, paused: true }, at(18, 30)), 'paused');
});
ok('a deal with a code never applies on its own', () => {
  const coded = P.sanitizeDeals([{ id: 'c', name: 'c', buy: 1, get: 1, off: 100, items: ['tira'], code: 'mardi' }], MENU)[0];
  assert.equal(coded.code, 'MARDI');
  assert.equal(total(P.applyDeals([{ lineId: 'L', itemId: 'tira', catId: 'des', qty: 2, unitPrice: 45 }], [coded], NOW, 'fr').lines), 90);
});
ok('two deals on one dish: the older one takes the units first', () => {
  const a = deal({ id: 'a', createdAt: 1 }), b = deal({ id: 'b', off: 50, createdAt: 2 });
  const r = P.applyDeals([{ lineId: 'L', itemId: 'tira', catId: 'des', qty: 2, unitPrice: 45 }], [b, a], NOW, 'fr');
  assert.equal(dealLines(r.lines)[0].promo.id, 'a');
});

console.log('■ menu deals · combos and cards');
ok('compareAt: the cheapest choice of each required step', () => {
  assert.equal(P.comboCompareAt(MENU.items.find((i) => i.id === 'menu79'), MENU), 90);
});
ok('compareAt hides when not a saving', () => {
  assert.equal(P.comboCompareAt({ ...MENU.items.find((i) => i.id === 'menu79'), price: 95 }, MENU), 0);
  assert.equal(P.comboCompareAt({ id: 'x', price: 10 }, MENU), 0, 'no formula, no compare');
});
ok('comboLive follows the combo window', () => {
  const lunch = { ...MENU.items.find((i) => i.id === 'menu79'), comboStart: '12:00', comboEnd: '15:00' };
  assert.equal(P.comboLive(lunch, at(13, 0)), true);
  assert.equal(P.comboLive(lunch, at(18, 0)), false);
  assert.equal(P.comboLive(MENU.items.find((i) => i.id === 'menu79'), at(3, 0)), true, 'no window: always');
});
ok('cardDeal: promo dish, deal dish, combo, plain dish', () => {
  const promos = P.sanitize([{ id: 'hh', name: 'Happy hour', kind: 'percent', value: 20, cats: ['boissons'], createdAt: 1 }], MENU);
  const ctx = { promos, deals: [deal()], menu: MENU, now: NOW, locale: 'fr' };
  const cola = P.cardDeal(MENU.items.find((i) => i.id === 'jus'), ctx);
  assert.deepEqual([cola.kind, cola.price, cola.before, cola.badge], ['promo', 16, 20, '−20 %']);
  const tira = P.cardDeal(MENU.items.find((i) => i.id === 'tira'), ctx);
  assert.deepEqual([tira.kind, tira.price, tira.before, tira.badge], ['deal', 45, 45, '2 pour 1']);
  const combo = P.cardDeal(MENU.items.find((i) => i.id === 'menu79'), ctx);
  assert.deepEqual([combo.kind, combo.price, combo.before, combo.badge], ['combo', 79, 90, 'Combo']);
  assert.equal(P.cardDeal(MENU.items.find((i) => i.id === 'p90'), ctx), null);
});
ok('savings(lines) sums every promotion stamp, deals and discounts', () => {
  assert.equal(P.savings([{ qty: 2, unitPrice: 16, promo: { before: 20 } }, { qty: 1, unitPrice: 0, promo: { before: 45, deal: true } }, { qty: 1, unitPrice: 10 }]), 53);
});

/* Rounds at a table: a line already sent to the kitchen is frozen, it never
   changes, but its units still count toward the next round's offer. */
const tl = (lineId, itemId, qty, extra) => ({ lineId, itemId, catId: MENU.items.find((i) => i.id === itemId).catId, qty, unitPrice: MENU.items.find((i) => i.id === itemId).price, ...extra });
ok('rounds · one tiramisù sent, one more now: the new one is free', () => {
  const r = P.applyDeals([tl('a', 'tira', 1, { frozen: true }), tl('b', 'tira', 1)], [deal()], NOW, 'fr');
  const open = r.lines.filter((l) => !l.frozen);
  assert.deepEqual(open.map((l) => [l.qty, l.unitPrice, !!(l.promo && l.promo.deal)]), [[1, 0, true]]);
  assert.equal(r.saved, 45);
});
ok('rounds · order does not matter: the frozen line listed after the new one stays paid', () => {
  const r = P.applyDeals([tl('b', 'tira', 1), tl('a', 'tira', 1, { frozen: true })], [deal()], NOW, 'fr');
  assert.deepEqual(r.lines.map((l) => [l.lineId.split('~')[0], !!l.frozen, l.qty, l.unitPrice]), [['b', false, 1, 0], ['a', true, 1, 45]]);
});
ok('rounds · the cheapest of the pair is still the free one: a 70 sent, a 90 now, the 90 costs 20', () => {
  const d = deal({ items: ['p90', 'p70'], name: 'Pizza 2 pour 1' });
  const r = P.applyDeals([tl('a', 'p70', 1, { frozen: true }), tl('b', 'p90', 1)], [d], NOW, 'fr');
  const open = r.lines.filter((l) => !l.frozen);
  assert.deepEqual(open.map((l) => [l.qty, l.unitPrice, l.promo && l.promo.before]), [[1, 20, 90]]);
  assert.equal(r.saved, 70);
  assert.deepEqual(r.lines.filter((l) => l.frozen).map((l) => [l.qty, l.unitPrice]), [[1, 70]]);
});
ok('rounds · the frozen line comes back untouched', () => {
  const r = P.applyDeals([tl('a', 'tira', 1, { frozen: true }), tl('b', 'tira', 1)], [deal()], NOW, 'fr');
  const f = r.lines.filter((l) => l.frozen);
  assert.deepEqual(f.map((l) => [l.lineId, l.qty, l.unitPrice, l.promo || null]), [['a', 1, 45, null]]);
});
ok('rounds · a pair already completed earlier gives nothing more to one new unit', () => {
  const frozenFree = tl('a~d1', 'tira', 1, { frozen: true, unitPrice: 0, promo: { id: 'd1', deal: true, before: 45 }, dealOf: 'a' });
  const r = P.applyDeals([tl('a', 'tira', 1, { frozen: true }), frozenFree, tl('b', 'tira', 1)], [deal()], NOW, 'fr');
  assert.deepEqual(r.lines.filter((l) => !l.frozen).map((l) => [l.qty, l.unitPrice]), [[1, 45]]);
  assert.equal(r.saved, 0);
});
ok('rounds · three sent (one free), then one more: the waiting unit finds its partner', () => {
  const frozenFree = tl('a~d1', 'tira', 1, { frozen: true, unitPrice: 0, promo: { id: 'd1', deal: true, before: 45 }, dealOf: 'a' });
  const r = P.applyDeals([tl('a', 'tira', 2, { frozen: true }), frozenFree, tl('b', 'tira', 1)], [deal()], NOW, 'fr');
  assert.deepEqual(r.lines.filter((l) => !l.frozen).map((l) => [l.qty, l.unitPrice]), [[1, 0]]);
});
ok('rounds · « 2 achetés, 1 offert »: two sent, two more now, one of them free', () => {
  const d = deal({ buy: 2, get: 1, name: '3 pour 2' });
  const r = P.applyDeals([tl('a', 'tira', 2, { frozen: true }), tl('b', 'tira', 2)], [d], NOW, 'fr');
  const open = r.lines.filter((l) => !l.frozen);
  assert.equal(open.reduce((s, l) => s + l.qty, 0), 2);
  assert.equal(total(open), 45);
});
ok('rounds · frozen units of another dish never count', () => {
  const r = P.applyDeals([tl('a', 'p90', 1, { frozen: true }), tl('b', 'tira', 1)], [deal()], NOW, 'fr');
  assert.equal(r.saved, 0);
});
ok('rounds · without frozen lines the result is the same as before', () => {
  const a = P.applyDeals([tl('b', 'tira', 2)], [deal()], NOW, 'fr');
  assert.deepEqual(a.lines.map((l) => [l.qty, l.unitPrice]), [[1, 45], [1, 0]]);
});

console.log(`menu-deals: ${passed} passed, ${failed} failed`);
if (failed) process.exit(1);
