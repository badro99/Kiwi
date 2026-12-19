#!/usr/bin/env node
/* Le tiroir « Marge réelle » (assets/margin-steps-view.js) dit le calcul,
 * étape par étape, avec les chiffres du calcul (tools/margin-steps-test.mjs) :
 * ventes TTC, TVA, ventes HT, marchandises, emballages, commissions, marge.
 * Rendu tel quel dans un bac à sable, avec le VRAI moteur et le VRAI registre :
 *   - chaque étape porte son montant, et la marge son pourcentage ;
 *   - une marge estimée dit sur quelle part des ventes ;
 *   - sous la moitié des ventes chiffrées : pas de marge, une phrase ;
 *   - par canal et par produit ; un coût inconnu reste « coût inconnu » ;
 *   - un nom de produit venu de la caisse est échappé ;
 *   - le tiroir suit la langue de l'écran (arabe compris). */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const { loadCost } = require('./kiwi-cost-harness.js');

let lang = 'fr';
const ctx = vm.createContext({ console, Date, Math, JSON, Number, String, Array, Object, Map, Set });
ctx.window = ctx; ctx.globalThis = ctx;
ctx.document = { getElementById: () => null, createElement: () => ({}), head: { appendChild() {} } };
ctx.Kiwi = { handlers: {}, drawer: () => ({}) };
ctx.KiwiI18n = { getLang: () => lang };
vm.runInContext(fs.readFileSync(path.join(ROOT, 'assets', 'charges-engine.js'), 'utf8'), ctx, { filename: 'charges-engine.js' });
vm.runInContext(fs.readFileSync(path.join(ROOT, 'assets', 'margin-steps-view.js'), 'utf8'), ctx, { filename: 'margin-steps-view.js' });
const E = ctx.KiwiChargesEngine, V = ctx.KiwiMarginSteps;
const C = loadCost(ctx, { vat: { mode: 'rate', rate: 10, included: true } });

const line = (id, name, q, t, k) => ({ itemId: id, name, qty: q, total: t, ...(k != null ? { unitCost: k } : {}) });
const SALES = [
  { id: 's1', ts: 10, amount: 110, method: 'card', channel: 'dining', lines: [line('pizza', 'Pizza', 1, 88, 30), line('cola', 'Cola', 1, 22, 5)] },
  { id: 's2', ts: 11, amount: 110, method: 'cash', channel: 'takeaway', lines: [line('pizza', 'Pizza', 1, 88, 30), line('cola', 'Cola', 1, 22, 5)] },
  { id: 's3', ts: 12, amount: 220, method: 'platform', channel: 'glovo', lines: [line('pizza', 'Pizza', 2, 176, 30), line('salade', 'Salade <b>maison</b>', 1, 44)] },
  { id: 's4', ts: 13, amount: 55, method: 'cash', channel: 'delivery', lines: [line('cola', 'Cola', 2, 44, 5), { name: 'Livraison zone A', qty: 1, total: 11, kind: 'fee' }] },
  { id: 'r1', ts: 14, amount: -22, method: 'cash', kind: 'refund' },
];
const DOC = E.normalize({
  commissions: { methods: { card: 2 }, channels: { glovo: 25 }, fees: { glovo: 5 } },
  packaging: { channels: { takeaway: 2, glovo: 3, delivery: 3 }, items: { pizza: 4, cola: 0.5 } },
});
const steps = (sales) => E.steps(DOC, { L: C.ledger(sales, {}), netOf: (x) => C.netOf(x) });
const text = (html) => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');

let n = 0;
const ok = (label, fn) => { fn(); n++; console.log('  ✓ ' + label); };
console.log('■ Tiroir « Marge réelle » (tools/margin-steps-view-test.mjs)');

ok('each step carries its amount, the margin its share of sales excl. VAT', () => {
  const s = text(V.body(steps(SALES)));
  for (const re of [/Ventes TTC 473 MAD/, /− TVA 43 MAD/, /= Ventes HT 430 MAD/, /dont remboursements − 20 MAD/, /− Marchandises 147 MAD/,
    /− Emballages 22 MAD/, /Par commande 8 MAD · par article qui sort 14 MAD/, /− Commissions 62 MAD/, /Paiements 2 MAD · plateformes 60 MAD/, /= Marge 199 MAD · 46,3 %/]) assert.match(s, re);
  assert.match(s, /Mesurées sur 91 % des ventes/, 'an estimate says on what share');
});

ok('by channel and by product, with the names the merchant reads', () => {
  const html = V.body(steps(SALES)), s = text(html);
  assert.match(s, /Par canal/); assert.match(s, /Sur place/); assert.match(s, /À emporter/); assert.match(s, /Glovo/); assert.match(s, /Livraison/);
  assert.match(s, /Par produit/); assert.match(s, /Pizza/); assert.match(s, /coût inconnu/);
  assert.ok(html.includes('Salade &lt;b&gt;maison&lt;/b&gt;') && !html.includes('<b>maison'), 'a till product name is escaped');
  assert.ok(!/Livraison zone A/.test(s), 'a delivery fee is not a product');
});

ok('under half the sales costed: no margin, the reason, and what is still known', () => {
  const s = text(V.body(steps(SALES.map((x) => ({ ...x, lines: (x.lines || []).map((l) => ({ ...l, unitCost: undefined })) })))));
  assert.match(s, /Aucune donnée : aucun produit vendu n’a de coût/); assert.match(s, /− Marchandises Aucune donnée/); assert.match(s, /= Marge Aucune donnée/);
  assert.ok(!/= Résultat/.test(s), 'no result is made up');
  const part = text(V.body(steps(SALES.map((x) => ({ ...x, lines: (x.lines || []).map((l) => ({ ...l, unitCost: l.itemId === 'cola' ? l.unitCost : undefined })) })))));
  assert.match(part, /n’est connu que sur \d+ % des ventes/, 'a part is costed: the share is said');
  assert.match(s, /− Commissions 62 MAD/, 'commissions are still said');
});

ok('no sales: one sentence, no table of zeros', () => {
  assert.match(text(V.body(steps([]))), /^ ?Aucune vente sur la période\. ?$/);
  assert.match(text(V.body(null)), /Aucune vente/);
});

ok('the drawer follows the screen language', () => {
  lang = 'ar';
  try {
    const s = text(V.body(steps(SALES)));
    assert.match(s, /الهامش/); assert.match(s, /التغليف/); assert.match(s, /العمولات/); assert.ok(!/Ventes HT/.test(s));
  } finally { lang = 'fr'; }
  lang = 'en';
  try { assert.match(text(V.body(steps(SALES))), /= Margin 199 MAD/); } finally { lang = 'fr'; }
});

ok('other costs, then the result; what was bought is compared, never taken off (19 Dec 2026)', () => {
  const charges = { list: [{ cat: 'staff', cents: 5000 }, { cat: 'rent', cents: 2000 }], total: 7000, goods: 30000, staff: 5000, fixed: 2000 };
  const s = text(V.body(Object.assign(steps(SALES), { charges })));
  assert.match(s, /− Autres coûts 70 MAD/); assert.match(s, /= Résultat 129 MAD/);
  assert.match(s, /Marchandise achetée 300 MAD/); assert.match(s, /Marchandise vendue 147 MAD/); assert.match(s, /Écart acheté en plus 153 MAD/);
  assert.ok(!/Aucun salaire/.test(s), 'salaries are in');
  const less = text(V.body(Object.assign(steps(SALES), { charges: { ...charges, goods: 10000, staff: 0 } })));
  assert.match(less, /Écart vendu en plus 47 MAD/); assert.match(less, /Aucun salaire dans Équipe/);
  const none = SALES.map((x) => ({ ...x, lines: (x.lines || []).map((l) => ({ ...l, unitCost: undefined })) }));
  const nd = text(V.body(Object.assign(steps(none), { charges })));
  assert.match(nd, /Vous avez payé 300 MAD de marchandise/); assert.ok(!/Écart/.test(nd), 'no gap without dish costs');
  assert.ok(!/Marchandise achetée/.test(text(V.body(Object.assign(steps(SALES), { charges: { ...charges, goods: 0 } })))));
});

ok('it answers the dashboard « Marges » action', () => {
  assert.equal(typeof ctx.Kiwi.handlers['margin-steps'], 'function');
});

console.log(`✓ margin-steps-view · ${n} checks`);
