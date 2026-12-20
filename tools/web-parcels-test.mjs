#!/usr/bin/env node
/* Boutique en ligne › « Suivi des colis » (assets/pages-pro/boutique-web-parcels.js).
 *
 * Les mêmes chiffres que la page Livraisons de la caisse (assets/pos-boutique/
 * ozon.js › ozonBoard), lus au tableau de bord : ce test tient les deux ensemble
 * et vérifie qu'un colis ne compte jamais deux fois, que les colis d'une
 * boutique ne restent pas à l'écran d'une autre, et qu'une panne se dit. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const read = (f) => fs.readFileSync(new URL('../' + f, import.meta.url), 'utf8');
const source = read('assets/pages-pro/boutique-web-parcels.js');
const page = read('assets/pages-pro/boutique-web-orders.js');
const DAY = 86400000, NOW = Date.now();
let n = 0;
const ok = async (name, fn) => { await fn(); n++; console.log('  ✓ ' + name); };

const parcel = (tracking, status, cents, extra = {}) => ({ tracking, saleId: 's-' + tracking, receiver: 'Houda Mansouri', phone: '0612345678', city: 'Agadir',
  priceCents: cents, fees: { deliveredCents: 3500 }, status, statusTs: NOW - DAY, paidTs: status === 'paid' ? NOW - DAY : 0, createdTs: NOW - 2 * DAY, ...extra });

function boot(lang = 'fr') {
  const calls = [], answers = {};
  const window = { KiwiI18n: { getLang: () => lang } };
  const document = { getElementById: () => null, createElement: () => ({}), head: { appendChild() {} }, querySelectorAll: () => [], activeElement: null };
  const fetch = async (url) => {
    calls.push(url);
    const a = answers[decodeURIComponent(/merchant=([^&]+)/.exec(url)[1])];
    if (a === 'down') throw new Error('network');
    if (typeof a === 'number') return { ok: false, status: a, json: async () => ({}) };
    return { ok: true, status: 200, json: async () => a };
  };
  vm.runInNewContext(source, { window, document, fetch, Date, Intl, Set, Map, WeakMap, Promise, setTimeout, clearTimeout, encodeURIComponent });
  return { W: window.KiwiWebParcels, calls, answers };
}

const LIST = [
  parcel('OZ1', 'pending', 20000, { createdTs: NOW - DAY }), parcel('OZ2', 'in_transit', 45500), parcel('OZ3', 'in_transit', 30000, { createdTs: NOW }),
  parcel('OZ4', 'delivered', 100000), parcel('OZ5', 'delivered', 2000), parcel('OZ6', 'paid', 50000),
  parcel('OZ7', 'paid', 70000, { paidTs: NOW - 45 * DAY }), parcel('OZ8', 'returned', 10000), parcel('OZ9', 'refused', 10000, { statusTs: NOW - 60 * DAY }),
  parcel('pending:s-1', 'pending', 99900), parcel('OZ2', 'in_transit', 45500),
];

await ok('four stages, each parcel once, reservations ignored', () => {
  const s = boot().W.summary(LIST, NOW);
  assert.deepEqual([s.pending.n, s.transit.n, s.delivered.n, s.paid.n], [1, 2, 2, 1]);
  assert.equal(s.transit.cents, 75500, 'the parcel read twice counts once');
  assert.equal(s.paid.cents, 50000, 'only the last 30 days');
  assert.equal(s.back, 1, 'returns and refusals leave the note after 30 days');
  assert.deepEqual([...s.moving].map((p) => p.tracking), ['OZ3', 'OZ1', 'OZ2'], 'newest first');
});
await ok('what Ozon owes: delivered, not paid yet, fees out, never below zero', () => {
  const s = boot().W.summary(LIST, NOW);
  assert.equal(s.owedCents, 96500);
  assert.equal(s.owedCents + s.feeCents, s.delivered.cents);
});
await ok('the till reads the same stages and the same fees', () => {
  const till = read('assets/pos-boutique/ozon.js');
  assert.match(till, /const REACHED = \{ pending: 1, in_transit: 2, delivered: 3, paid: 4, returned: 2, refused: 2, cancelled: 1 \}/);
  assert.match(source, /const REACHED = \{ pending: 1, in_transit: 2, delivered: 3, paid: 4, returned: 2, refused: 2, cancelled: 1 \}/);
  assert.match(till, /Math\.max\(0, \(p\.priceCents \|\| 0\) - \(\(p\.fees && p\.fees\.deliveredCents\) \|\| 0\)\)/);
});
await ok('WhatsApp: Moroccan numbers only, while the parcel is moving', () => {
  const { W } = boot();
  const u = W.waLink(LIST[1]);
  assert.ok(u.startsWith('https://wa.me/212612345678?text='));
  assert.match(decodeURIComponent(u), /Bonjour Houda, .*OZ2/);
  assert.equal(W.waLink({ ...LIST[1], phone: '12' }), '');
  assert.equal(W.waLink(LIST[5]), '', 'nothing to announce once paid');
  assert.match(decodeURIComponent(W.waLink({ ...LIST[1], receiver: '$& $1' })), /Bonjour \$&,/);
});
await ok('stored parcels first, then Ozon; several shops read together', async () => {
  const { W, calls, answers } = boot();
  answers.rabat = { connected: true, parcels: [LIST[1]] }; answers.casa = { connected: true, parcels: [LIST[3], LIST[1]] };
  await W.load(['rabat', 'casa', 'rabat']);
  assert.equal(calls.length, 2, 'a shop is asked once');
  assert.ok(calls.every((c) => !/refresh|force/.test(c)));
  assert.equal(W.summary(W.state.parcels, NOW).count, 2);
  await W.load(['rabat', 'casa'], 'refresh');
  assert.ok(calls.slice(2).every((c) => c.endsWith('&refresh=1')));
  assert.match(W.slot(), /Suivi des colis/);
  assert.match(W.lineSlot({ saleId: 's-OZ2' }), /OZ2/);
  answers.casa = 'down';
  await W.load(['rabat', 'casa']);
  assert.match(W.slot(), /Une de vos boutiques ne répond pas/);
});
await ok('another shop never shows the parcels of the one before', async () => {
  const { W, answers } = boot();
  answers.a = { connected: true, parcels: [LIST[1]] }; answers.b = 'down';
  await W.load(['a']); W.scope(['b']);
  assert.equal(W.slot(), '<div data-wp-slot></div>');
  await W.load(['b']);
  assert.ok(!W.slot().includes('OZ2')); assert.match(W.slot(), /ne se chargent pas/);
});
await ok('a late answer from the shop before is dropped', async () => {
  const { W, answers } = boot();
  answers.a = { connected: true, parcels: [LIST[1]] };
  const slow = W.load(['a']); W.scope(['b']); await slow;
  assert.equal(W.state.parcels.length, 0);
});
await ok('a failed read keeps the known parcels and says so', async () => {
  const { W, answers } = boot();
  answers.a = { connected: true, parcels: [LIST[1]] }; await W.load(['a']);
  answers.a = 500; await W.load(['a'], 'refresh');
  assert.match(W.slot(), /OZ2/); assert.match(W.slot(), /derniers colis connus/);
});
await ok('silent without Ozon, in a demo, and without access', async () => {
  const { W, answers } = boot();
  answers.a = { connected: false, parcels: [] }; await W.load(['a']);
  assert.equal(W.slot(), '<div data-wp-slot></div>');
  for (const code of [401, 403, 404]) { answers['x' + code] = code; await W.load(['x' + code]); assert.equal(W.slot(), '<div data-wp-slot></div>'); }
  answers.c = { connected: true, parcels: [] }; await W.load(['c']);
  assert.match(W.slot(), /Aucun colis pour l’instant/);
});
await ok('names are escaped, and the three languages speak', async () => {
  for (const [lang, title] of [['fr', 'Suivi des colis'], ['en', 'Parcel tracking'], ['ar', 'تتبع الطرود']]) {
    const { W, answers } = boot(lang);
    answers.a = { connected: true, parcels: [{ ...LIST[1], receiver: '<img src=x>' }, ...LIST] }; await W.load(['a']);
    const html = W.slot();
    assert.ok(html.includes(title)); assert.ok(!html.includes('<img')); assert.ok(!html.includes('\u2014'));
    if (lang !== 'fr') assert.ok(!/colis|livré|retourné|Envoyer/i.test(html), lang + ' carries no French');
  }
});
await ok('the page places the card, keeps its gestures and repaints it alone', () => {
  assert.match(page, /deliveriesBlock\(\) \+ \(TRK\(\) \? TRK\(\)\.slot\(\) : ''\) \+ ov\.content/);
  assert.match(page, /TRK\(\)\.lineSlot\(o\)/);
  for (const h of ['wo-trk-copy', 'wo-trk-all']) { assert.ok(page.includes(`handlers['${h}']`)); assert.ok(source.includes(`data-action="${h}"`)); }
  assert.match(page, /async function trackParcels\(how\) \{ await readParcels\(how\); TRK\(\)\?\.paint\(\); \}/);
});
console.log(`web-parcels-test: ${n} checks passed`);
