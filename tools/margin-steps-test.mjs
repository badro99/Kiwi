#!/usr/bin/env node
/* La marge réelle, pas à pas : ventes HT − marchandises − emballages −
 * commissions (le patron, 30 nov. 2026).
 *
 * « La marge doit dire la vérité dans les KPI et dans les Rapports, avec la
 * façon dont elle est calculée. » Et l'emballage doit être déduit tout seul,
 * surtout en livraison. Ce banc charge le VRAI assets/cost.js (le registre
 * des ventes) et le VRAI assets/charges-engine.js (commissions, emballages,
 * étapes) et vérifie chaque étape sur des chiffres faits à la main, TVA 10 %
 * comprise :
 *
 *   s1 sur place, carte 110 : pizza (88, coût 30) + cola (22, coût 5)
 *   s2 à emporter, espèces 110 : pizza + cola
 *   s3 Glovo 220 : 2 pizzas (176) + salade (44, coût inconnu)
 *   s4 livraison 55 : 2 colas (44) + frais de livraison 11
 *   un remboursement de 22
 *   carte 2 % ; Glovo 25 % + 5 MAD par commande
 *   emballage par commande : à emporter 2, Glovo 3, livraison 3
 *   emballage par article qui sort : pizza 4 (la boîte), cola 0,50
 *
 *   ventes HT 430 · marchandises 147 (140 mesurées, 14 estimées, 7 rendues)
 *   · emballages 21,50 · commissions 62,20 · marge 199,30 (46,3 %). */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
/* Named costHarness, not load…: the assertion-mix classifier takes load* for a file reader. */
const { loadCost: costHarness } = require('./kiwi-cost-harness.js');

const ctx = vm.createContext({ console, Date, Math, JSON, Number, String, Array, Object, Map, Set });
ctx.window = ctx; ctx.globalThis = ctx;
vm.runInContext(fs.readFileSync(path.join(ROOT, 'assets', 'charges-engine.js'), 'utf8'), ctx, { filename: 'charges-engine.js' });
const E = ctx.KiwiChargesEngine;
const C = costHarness(ctx, { vat: { mode: 'rate', rate: 10, included: true } });

const near = (a, b, label) => assert.ok(a != null && Math.abs(a - b) < 0.011, `${label}: ${a} ≠ ${b}`);
const line = (id, name, q, t, k) => ({ itemId: id, name, qty: q, total: t, ...(k != null ? { unitCost: k } : {}) });
const SALES = [
  { id: 's1', ts: 10, amount: 110, method: 'card', channel: 'dining', lines: [line('pizza', 'Pizza', 1, 88, 30), line('cola', 'Cola', 1, 22, 5)] },
  { id: 's2', ts: 11, amount: 110, method: 'cash', channel: 'takeaway', lines: [line('pizza', 'Pizza', 1, 88, 30), line('cola', 'Cola', 1, 22, 5)] },
  { id: 's3', ts: 12, amount: 220, method: 'platform', channel: 'glovo', lines: [line('pizza', 'Pizza', 2, 176, 30), line('salade', 'Salade', 1, 44)] },
  { id: 's4', ts: 13, amount: 55, method: 'cash', channel: 'delivery', lines: [line('cola', 'Cola', 2, 44, 5), { name: 'Livraison zone A', qty: 1, total: 11, kind: 'fee' }] },
  { id: 'r1', ts: 14, amount: -22, method: 'cash', kind: 'refund' },
];
const DOC = E.normalize({
  commissions: { methods: { card: 2 }, channels: { glovo: 25 }, fees: { glovo: 5 } },
  packaging: { channels: { takeaway: 2, glovo: 3, delivery: 3, dining: 0 }, items: { pizza: 4, cola: 0.5 } },
});
const steps = () => E.steps(DOC, { L: C.ledger(SALES, {}), netOf: (x) => C.netOf(x) });

let n = 0;
const ok = (label, fn) => { fn(); n++; console.log('  ✓ ' + label); };
console.log('■ Marge réelle pas à pas (tools/margin-steps-test.mjs)');

ok('the ledger tells which lines and which delivery fee belong to each sale', () => {
  const L = C.ledger(SALES, {});
  const s3 = L.sales.find((s) => s.id === 's3'), s4 = L.sales.find((s) => s.id === 's4');
  assert.deepEqual(Array.from(L.lines.slice(s3.l0, s3.l0 + s3.ln), (r) => r.itemId), ['pizza', 'salade']);
  assert.equal(s4.ln, 1, 'the fee is not a goods line');
  near(s4.fee, 11, 'fee of s4');
});

ok('packaging is kept, bounded, merged with the rest of the charges', () => {
  assert.deepEqual(JSON.parse(JSON.stringify(DOC.packaging)), { channels: { takeaway: 2, glovo: 3, delivery: 3, dining: 0 }, items: { pizza: 4, cola: 0.5 } });
  const bad = E.normalize({ packaging: { channels: { glovo: -1, x: 'abc', y: 5000 }, items: { a: 2 } } });
  assert.deepEqual(JSON.parse(JSON.stringify(bad.packaging)), { channels: {}, items: { a: 2 } }, 'out of bounds is dropped, never « corrected »');
  assert.deepEqual(JSON.parse(JSON.stringify(E.blank().packaging)), { channels: {}, items: {} });
  const older = Object.assign(E.normalize({ packaging: { channels: { glovo: 1 } } }), { updatedAt: 1 });
  const newer = Object.assign(E.normalize({ packaging: { channels: { glovo: 4 } } }), { updatedAt: 2 });
  assert.equal(E.merge(older, newer).packaging.channels.glovo, 4);
  assert.equal(E.merge(newer, older).packaging.channels.glovo, 4);
});

ok('packaging of one sale: per order on its channel, per item only when it leaves the shop', () => {
  const L = C.ledger(SALES, {});
  const of = (id) => { const s = L.sales.find((x) => x.id === id); return E.packagingOf(DOC, s, L.lines.slice(s.l0, s.l0 + s.ln)); };
  assert.deepEqual(JSON.parse(JSON.stringify(of('s1'))), { order: 0, items: 0 }, 'dine-in: no box');
  assert.deepEqual(JSON.parse(JSON.stringify(of('s2'))), { order: 2, items: 4.5 });
  assert.deepEqual(JSON.parse(JSON.stringify(of('s3'))), { order: 3, items: 8 });
  assert.deepEqual(JSON.parse(JSON.stringify(of('s4'))), { order: 3, items: 1 });
  assert.equal(E.leavesShop('surplace'), false); assert.equal(E.leavesShop(''), false); assert.equal(E.leavesShop('yassir'), true);
});

ok('the steps of the period: sales ex-VAT, goods, packaging, commissions, margin', () => {
  const s = steps();
  near(s.salesTTC, 473, 'sales TTC'); near(s.salesHT, 430, 'sales HT'); near(s.refundsHT, 20, 'refunds HT');
  near(s.goods.measured, 140, 'goods measured'); near(s.goods.estimated, 14, 'goods estimated'); near(s.goods.returned, 7, 'goods back with refunds');
  near(s.goods.total, 147, 'goods'); near(s.costedPct, 90.9, 'costed share'); assert.equal(s.estimated, true);
  near(s.packaging.order, 8, 'packaging per order'); near(s.packaging.items, 13.5, 'packaging per item'); near(s.packaging.total, 21.5, 'packaging');
  near(s.commissions.total, 62.2, 'commissions'); near(s.commissions.methods, 2.2, 'card'); near(s.commissions.channels, 60, 'glovo');
  near(s.margin, 199.3, 'margin'); near(s.pct, 46.35, 'margin %');
});

ok('by channel: each one carries its own goods, packaging and commission', () => {
  const s = steps(), by = Object.fromEntries(s.byChannel.map((c) => [c.channel, c]));
  near(by.dining.salesHT, 100, 'dining HT'); near(by.dining.margin, 62.8, 'dining');
  near(by.takeaway.packaging, 6.5, 'takeaway packaging'); near(by.takeaway.margin, 58.5, 'takeaway');
  near(by.glovo.goods, 74, 'glovo goods (salade estimated)'); near(by.glovo.commissions, 60, 'glovo commission'); near(by.glovo.margin, 55, 'glovo');
  near(by.delivery.goods, 10, 'the delivery fee has no goods'); near(by.delivery.margin, 36, 'delivery');
  assert.equal(s.byChannel[0].channel, 'glovo', 'sorted by sales');
  near(s.byChannel.reduce((a, c) => a + c.margin, 0) - (s.refundsHT - s.goods.returned), s.margin, 'channels add up to the margin');
});

ok('by product: goods and item packaging; unknown cost stays unknown', () => {
  const s = steps(), by = Object.fromEntries(s.byProduct.map((p) => [p.key, p]));
  near(by.pizza.qty, 4, 'pizzas'); near(by.pizza.salesHT, 320, 'pizza HT'); near(by.pizza.goods, 120, 'pizza goods');
  near(by.pizza.packaging, 12, 'three boxes left the shop'); near(by.pizza.margin, 188, 'pizza margin'); near(by.pizza.pct, 58.75, 'pizza %');
  near(by.cola.packaging, 1.5, 'cola'); near(by.cola.margin, 58.5, 'cola margin');
  assert.equal(by.salade.goods, null); assert.equal(by.salade.margin, null, 'no invented margin');
  assert.ok(!s.byProduct.some((p) => /Livraison/.test(p.name)), 'a delivery fee is not a product');
});

ok('under half the sales costed: no margin, but packaging and commissions are still known', () => {
  const L = C.ledger(SALES.map((x) => ({ ...x, lines: (x.lines || []).map((l) => ({ ...l, unitCost: undefined })) })), {});
  const s = E.steps(DOC, { L, netOf: (x) => C.netOf(x) });
  assert.equal(s.margin, null); assert.equal(s.pct, null); assert.equal(s.tooFew, true);
  near(s.packaging.total, 21.5, 'packaging still counted'); near(s.commissions.total, 62.2, 'commissions still counted');
});

ok('nothing configured: packaging and commissions are zero, the margin is the goods margin', () => {
  const s = E.steps(E.blank(), { L: C.ledger(SALES, {}), netOf: (x) => C.netOf(x) });
  assert.equal(s.packaging.total, 0); assert.equal(s.commissions.total, 0);
  near(s.margin, 430 - 147, 'goods margin only');
});

ok("pre-summed sales (the server reports) give the same steps as the sales one by one", () => {
  /* Rapports (functions/api/_reports-margin.js) somme les ventes par canal dans
   * D1 et passe orders = le nombre de ventes : l emballage par commande et le
   * forfait Glovo comptent par commande, pas par groupe. */
  const two = [
    { id: "g1", ts: 1, amount: 110, method: "card", channel: "glovo", lines: [line("pizza", "Pizza", 1, 88, 30), line("cola", "Cola", 1, 22, 5)] },
    { id: "g2", ts: 2, amount: 55, method: "cash", channel: "glovo", lines: [line("cola", "Cola", 1, 22, 5), line("salade", "Salade", 1, 33)] },
  ];
  const one = E.steps(DOC, { L: C.ledger(two, {}), netOf: (x) => C.netOf(x) });
  const L = { gross: 165, refunds: 0, lines: [
    { itemId: "pizza", name: "Pizza", qty: 1, collected: 88, cost: 30 },
    { itemId: "cola", name: "Cola", qty: 2, collected: 44, cost: 10 },
    { itemId: "salade", name: "Salade", qty: 1, collected: 33, cost: null },
  ], sales: [{ channel: "glovo", amount: 165, orders: 2, fee: 0, l0: 0, ln: 3,
    parts: [{ method: "card", amountCents: 11000 }, { method: "cash", amountCents: 5500 }] }] };
  const sum = E.steps(DOC, { L, netOf: (x) => C.netOf(x) });
  for (const k of ["salesHT", "margin", "pct", "costedPct"]) near(sum[k], one[k], k);
  near(sum.packaging.order, 6, "3 MAD per Glovo order, two orders"); near(sum.packaging.order, one.packaging.order, "per order");
  near(sum.commissions.channels, one.commissions.channels, "Glovo 25 % + 5 MAD per order");
  near(sum.commissions.methods, one.commissions.methods, "card 2 %");
  assert.equal(sum.byChannel[0].n, 2, "two orders");
  near(sum.baseTTC, 165, "base of the costed share"); near(sum.costedTTC, 132, "costed sales");
});

/* Dépenses reads six months one month at a time (assets/expenses/index.js): glued back, it is the same ledger, each sale with its lines. */
ok("months read one by one and glued back are one ledger", () => {
  const code = fs.readFileSync(path.join(ROOT, "assets", "expenses", "index.js"), "utf8"), joined = new Function(code.slice(code.indexOf("function joined("), code.indexOf("function ledgers(")) + "; return joined;")();
  const all = SALES.concat(SALES.map((x) => ({ ...x, id: x.id + "b", ts: x.ts + 20 })), [{ id: "void", ts: 33, amount: 90, voided: true, lines: [] }]), one = C.ledger(all, { from: 0, to: 60 });
  for (const cuts of [[0, 12, 60], [0, 11, 14, 31, 60], [0, 5, 60], [0, 40, 60]]) {
    const glued = cuts.slice(1).reduce((had, to, i) => joined(had, C.ledger(all, { from: cuts[i], to })), null);
    for (const k of Object.keys(one)) if (typeof one[k] === "number") near(glued[k], one[k], k + " cut at " + cuts); else if (Array.isArray(one[k])) assert.equal(glued[k].length, one[k].length, k);
    glued.sales.forEach((x) => assert.ok(glued.lines.slice(x.l0, x.l0 + x.ln).every((r) => r.saleId === x.id), "a sale keeps its own lines"));
    const a = E.steps(DOC, { L: one, netOf: (x) => C.netOf(x) }), b = E.steps(DOC, { L: glued, netOf: (x) => C.netOf(x) }); for (const k of ["salesHT", "margin", "pct", "costedPct"]) near(b[k], a[k], k);
  }
});

console.log(`✓ margin-steps · ${n} checks`);
