#!/usr/bin/env node
/* « 2 pour 1 » après une annulation, sur le vrai modèle de commande de la caisse (assets/caisse/catalogue.js,
 * qui rend ses lignes en LECTURE SEULE) et la vraie règle (assets/menu-promos.js, assets/caisse/deals.js).
 *   node tools/caisse-deals-cancel-test.mjs
 *
 * Défauts du 25 décembre 2026 : le thé payé annulé, le thé offert restait seul sur la note, à 0 ; et le
 * premier correctif, qui écrivait sur les lignes rendues par la caisse, était refusé sans un mot. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url), { declaration } = require('./js-declarations.cjs');
const root = process.env.KIWI_ROOT || path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (f) => fs.readFileSync(path.join(root, f), 'utf8');
const warned = [];
const win = { localStorage: { getItem: () => null }, console: { ...console, warn: (...a) => warned.push(a.map(String).join(' ')) }, document: { addEventListener() {} }, addEventListener() {} };
win.window = win; win.globalThis = win;
const ctx = vm.createContext(win);
vm.runInContext(read('assets/promo-rules.js'), ctx);
vm.runInContext(read('assets/menu-promos.js'), ctx);
vm.runInContext(read('assets/caisse/deals.js'), ctx);
vm.runInContext(declaration(read('assets/caisse/catalogue.js'), 'createCurrentOrder') + '\n' + declaration(read('assets/caisse/discounts.js'), 'giftAwareLine'), ctx);
const D = win.KiwiCaisseDeals;
const carte = (deals) => ({ cats: [{ id: 'b', name: 'Boissons' }], deals,
  items: [{ id: 'the', name: 'Thé', price: 15, catId: 'b' }, { id: 'jus', name: 'Jus', price: 22.5, catId: 'b' }, { id: 'cafe', name: 'Café', price: 14, catId: 'b' }, { id: 'eau', name: 'Eau', price: 10, catId: 'b' }] });
const THE = { id: 'd1', name: 'Thé 2 pour 1', buy: 1, get: 1, off: 100, items: ['the'], createdAt: 1 };
const FROID = { id: 'd2', name: 'Jus ou café', buy: 1, get: 1, off: 100, items: ['jus', 'cafe'], createdAt: 2 };
const TROIS = { id: 'd3', name: 'Eau 2 + 1', buy: 2, get: 1, off: 100, items: ['eau'], createdAt: 3 };
D.use(carte([THE, FROID, TROIS]));

/* Une table telle que la caisse la tient : des tours envoyés l'un après l'autre. */
let k = 0;
function table(...rounds) {
  const order = vm.runInContext('createCurrentOrder({}, () => {})', ctx);
  for (const ids of rounds) {
    order.replaceTable('1', (order.tables['1'] || []).concat(ids.map((id) => { const it = carte().items.find((i) => i.id === id); return { uid: 'l' + (++k), id, name: it.name, price: it.price, qty: 1, opts: [], note: '', optSig: '' }; })));
    order.tables['1'].filter((l) => !l.sent).forEach((l) => order.patchLine(l, { sent: true }));
  }
  return order;
}
const bill = (order) => order.tables['1'].map((l) => l.name + ' ' + l.price).join(' + ');
const total = (order) => order.tables['1'].reduce((s, l) => s + l.price * l.qty, 0);
/* Le geste de la caisse (caisse-floor/cancellations.js) : l'unité choisie part, la note est relue. */
function minus(order, line) {
  const out = D.instead(order.tables['1'], line);
  order.replaceTable('1', D.cancelled(order.tables['1'].filter((l) => l !== out)));
}
let n = 0;
const ok = (label, fn) => { warned.length = 0; fn(); assert.deepEqual(warned, [], 'aucun geste refusé en silence'); n++; console.log('  ✓ ' + label); };

ok('les lignes de la caisse sont bien en lecture seule (sinon ce test ne prouve rien)', () => {
  const o = table(['the']); assert.throws(() => vm.runInContext('(l) => { "use strict"; l.price = 0; }', ctx)(o.tables['1'][0]));
});
ok('1, 2, 3, 4 thés : 15, 15, 30, 30 ; et en les retirant un à un, le même chemin à l’envers', () => {
  const o = table(['the'], ['the'], ['the'], ['the']);
  assert.equal(bill(o), 'Thé 15 + Thé 0 + Thé 15 + Thé 0');
  const seen = [];
  while (o.tables['1'].length) { minus(o, o.tables['1'][0]); seen.push(total(o)); }
  assert.deepEqual(seen, [30, 15, 15, 0]);
});
ok('quelle que soit la ligne touchée, la note reste juste', () => {
  for (const at of [0, 1, 2]) { const o = table(['the'], ['the'], ['the']); minus(o, o.tables['1'][at]); assert.equal(total(o), 15, 'ligne ' + at + ' : ' + bill(o)); }
  for (const at of [0, 1]) { const o = table(['the'], ['the']); minus(o, o.tables['1'][at]); assert.equal(bill(o), 'Thé 15', 'ligne ' + at); }
});
ok('deux plats différents : le jus payé annulé, le café offert revient à son prix, sans sa marque', () => {
  const o = table(['jus', 'cafe']); assert.equal(bill(o), 'Jus 22.5 + Café 0');
  minus(o, o.tables['1'][0]); const [cafe] = o.tables['1'];
  assert.equal(bill(o), 'Café 14'); assert.equal('promo' in cafe, false);
  /* la file dit encore 0 : la relecture ne remet pas le café à 0 ; un vrai nouveau prix, si */
  const poll = (unitPrice) => vm.runInContext('giftAwareLine', ctx)([cafe], cafe, { qty: 1, unitPrice }).price;
  assert.deepEqual([poll(0), poll(12)], [14, 12]);
});
ok('le café offert annulé, le jus reste payé', () => {
  const o = table(['jus', 'cafe']); minus(o, o.tables['1'][1]); assert.equal(bill(o), 'Jus 22.5');
});
ok('« 2 + 1 » : trois eaux 20 ; une de moins, 20 ; encore une, 10', () => {
  const o = table(['eau'], ['eau'], ['eau']); assert.equal(total(o), 20);
  minus(o, o.tables['1'][0]); assert.equal(total(o), 20, bill(o)); minus(o, o.tables['1'][0]); assert.equal(total(o), 10, bill(o));
});
ok('deux touches rapides : la seconde revient sur la même unité, pas sur l’autre', () => {
  const o = table(['the'], ['the']); const out = D.instead(o.tables['1'], o.tables['1'][0]);
  o.patchLine(out, { voidBusy: true });
  assert.equal(D.instead(o.tables['1'], o.tables['1'].find((l) => l.uid !== out.uid)).uid, out.uid);
});
ok('une commande du téléphone d’un client, pas encore envoyée : « − » suit la même règle', () => {
  const o = vm.runInContext('createCurrentOrder({}, () => {})', ctx), row = (uid, id, price, promo) => ({ uid, canonicalUid: uid, id, name: id, price, qty: 1, opts: [], note: '', ...(promo ? { promo } : {}) });
  const step = (lines, line) => lines.filter((l) => l !== line), don = (id, before) => ({ id, name: id, badge: '2 pour 1', before, deal: true });
  for (const at of [0, 1]) { o.replaceCart([row('a', 'the', 15), row('a~d1', 'the', 0, don('d1', 15))]); o.replaceCart(D.less(o.cart, o.cart[at], step)); assert.deepEqual(o.cart.map((l) => l.price), [15], 'thé ' + at); }
  o.replaceCart([row('j', 'jus', 22.5), row('j~d2', 'cafe', 0, don('d2', 14))]); o.replaceCart(D.less(o.cart, o.cart[0], step)); assert.deepEqual(o.cart.map((l) => [l.id, l.price]), [['cafe', 14]]);
  o.replaceCart([{ uid: 'x', id: 'the', name: 'the', price: 15, qty: 1, opts: [], note: '' }]); o.replaceCart(D.less(o.cart, o.cart[0], step)); assert.equal(o.cart.length, 0, 'un panier neuf se vide comme avant');
});
ok('un geste du patron (offert) et une note sans offre ne bougent pas', () => {
  const o = table(['the']); o.patchLine(o.tables['1'][0], { offered: 15, price: 0 });
  assert.equal(D.cancelled(o.tables['1'])[0].price, 0); assert.equal(D.instead(o.tables['1'], o.tables['1'][0]).uid, o.tables['1'][0].uid);
  D.use(carte([])); const p = table(['the'], ['the']); minus(p, p.tables['1'][0]); assert.equal(bill(p), 'Thé 15'); D.use(carte([THE, FROID, TROIS]));
});
console.log(`caisse-deals-cancel: ${n} passed`);
