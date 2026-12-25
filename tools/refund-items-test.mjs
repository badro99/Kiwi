#!/usr/bin/env node
/* Rembourser des articles, pas tout le ticket, et la remise sans code (Jon's
 * Burgers, 18 déc. 2026). Le vrai code de la caisse et du serveur :
 *   · assets/caisse/returns.js : le montant des articles choisis, au prorata de
 *     la remise, le reste déjà rendu, les lignes du reçu au centime ;
 *   · functions/api/sale/refund.js › refundedLines : jamais plus que le vendu ;
 *   · functions/api/_recipe-refunds.js : les rapports lisent ces articles-là, avec
 *     leur prix et leur famille (« Harira · 0 plat · 25 MAD », 24 déc. 2026) ;
 *   · counter-flow.js › cashierDiscountOn et applyRemise : éteint par défaut. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { declaration } from './js-declarations.cjs';
import { refundedLines } from '../functions/api/sale/refund.js';
import { enrichRecipeRefunds } from '../functions/api/_recipe-refunds.js';

const read = (f) => fs.readFileSync(new URL('../' + f, import.meta.url), 'utf8');
let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; };
const money = (x) => Math.round((Number(x) || 0) * 100) / 100;

/* ── la caisse ─────────────────────────────────────────────────────────── */
const RET = read('assets/caisse/returns.js');
const t = vm.createContext({ money, journal: [], refundState: { items: {} }, refundHasCashException: (e) => e.cashHandedOut === true });
for (const f of ['refundTicketItems', 'refundPicks', 'refundPickedAmount', 'refundBasket']) vm.runInContext(declaration(RET, f), t);
t.refundableLeft = (o) => money(o.amount + t.journal.filter((e) => e.kind === 'refund' && e.refundSyncStatus !== 'rejected').reduce((s, e) => s + e.amount, 0));
const pick = (orig, items) => { t.refundState.items = items; const amount = t.refundPickedAmount(orig); return { amount, ...t.refundBasket(orig, amount) }; };
const sum = (lines) => money(lines.reduce((s, l) => s + l.total, 0));

const sale = { id: 's1', amount: 24, lines: [{ name: 'Coca', itemId: 'c', qty: 2, total: 20 }, { name: 'Sprite', itemId: 's', qty: 1, total: 10 }] };
let r = pick(sale, { 0: 1 });
ok(r.amount === 8 && r.lines.length === 1 && r.lines[0].qty === 1 && r.lines[0].total === 8, 'one can of a discounted ticket gives back what was paid for it, not the full price');
ok(JSON.stringify(r.items) === '[{"line":0,"qty":1,"i":"c","n":"Coca","q":1}]', 'the refund remembers which line came back');
r = pick(sale, {});
ok(r.items === null && t.refundBasket(sale, 24).lines === sale.lines && t.refundBasket(sale, 5).lines === null, 'nothing picked: the whole ticket, or a bare amount, as before');
t.journal.push({ kind: 'refund', refundOfId: 's1', amount: -8, refundItems: [{ line: 0, qty: 1 }] });
ok(t.refundTicketItems(sale).map((x) => x.left).join() === '1,1', 'an item already refunded cannot be refunded again');
r = pick(sale, { 0: 1, 1: 1 });
ok(r.amount === 16 && sum(r.lines) === 16, 'picking all that is left gives back exactly what is left');
t.journal[0].refundSyncStatus = 'rejected';
ok(t.refundTicketItems(sale)[0].left === 2, 'a refund the server refused frees its items');
t.journal[0].cashHandedOut = true;
ok(t.refundTicketItems(sale)[0].left === 1, 'unless the cash already left the drawer');
t.journal.length = 0;
const odd = { id: 's2', amount: 10, lines: [1, 2, 3].map((i) => ({ name: 'P' + i, itemId: 'p' + i, qty: 1, total: 5 })) };
r = pick(odd, { 0: 1, 1: 1, 2: 1 });
ok(r.amount === 10 && sum(r.lines) === 10, 'thirds round without losing a centime');
r = pick({ id: 's3', amount: 50, lines: [{ name: 'Menu', itemId: 'm', kind: 'formula', qty: 2, total: 100, formulaChoices: [{ name: 'Taco', qty: 2, total: 20 }] }] }, { 0: 1 });
ok(r.amount === 25 && r.lines[0].formulaChoices[0].qty === 1 && r.lines[0].formulaChoices[0].total === 5, 'a formula comes back with its own share of choices');
ok(t.refundTicketItems({ id: 's4', amount: 5, lines: [{ name: 'Cadeau', qty: 1, total: 0 }, { name: 'Eau', qty: 1, total: 5 }] }).length === 1, 'an item given for free has nothing to refund');
ok(t.refundTicketItems({ id: 's5', amount: 5 }).length === 0, 'a ticket without lines keeps the amount field only');
ok(/entry\.refundItems = basket\.items/.test(RET) && /entry\.refundItems = e\.refundItems/.test(read('assets/caisse/offline.js')), 'the picked items survive a till reload');
ok(/items: entry\.refundItems/.test(read('assets/live-link/parts/outbox.js')), 'and travel with the refund');

/* ── le serveur ────────────────────────────────────────────────────────── */
const sold = JSON.stringify([{ i: 'c', n: 'Coca', q: 2, t: 20 }, { i: 's', n: 'Sprite', q: 1, t: 10 }]);
const audit = (lines) => ({ impact: JSON.stringify({ refundedLines: lines }) });
ok(refundedLines([{ i: 'c', n: 'Coca', q: 1 }], sold, [])?.[0].q === 1, 'an item on the ticket is kept');
ok(refundedLines([{ i: 'c', n: 'Coca', q: 3 }], sold, []) === null, 'never more than was sold');
ok(refundedLines([{ i: 'c', n: 'Coca', q: 2 }], sold, [audit([{ i: 'c', n: 'Coca', q: 1 }])]) === null, 'earlier refunds count');
ok(refundedLines([{ i: 'x', n: 'Autre', q: 1 }], sold, []) === null && refundedLines(undefined, sold, []) === null && refundedLines([{ i: 'c', q: 0 }], sold, []) === null, 'a foreign item, no item or a zero quantity is ignored');
ok(refundedLines([{ i: 'c', n: 'Coca', q: 1 }], 'not json', []) === null, 'a ticket without readable lines falls back to the share of the ticket');
const impact = { originalSaleId: 's', originalAmountCents: 2400, allocations: [{ amountCents: 800 }], lines: [{ n: 'Coca', q: 2, t: 20 }, { n: 'Sprite', q: 1, t: 10 }] };
const enrich = async (extra) => {
  const env = { DB: { prepare: () => ({ bind: () => ({ all: async () => ({ results: [{ refund_id: 'r', impact: JSON.stringify({ ...impact, ...extra }), lines: sold }] }) }) }) } };
  const rows = [{ id: 'r', amountCents: -800 }]; await enrichRecipeRefunds(env, 'm', rows); return rows[0].lines;
};
const exact = await enrich({ refundedLines: [{ i: 'c', n: 'Coca', q: 1 }] }), share = await enrich({});
ok(exact.length === 1 && exact[0].itemId === 'c' && exact[0].qty === 1, 'reports see the one can that came back');
ok(share.length === 2, 'an older refund keeps its share of every line');
ok(exact[0].total === 10 && share.every((l) => l.share === true) && Math.abs(share[0].qty - 2 / 3) < 1e-9, 'a returned item carries its price; a bare amount says no dish came back');

/* ── le rapport journalier : la caisse et le patron, la même journée ─────── */
const day = vm.createContext({ window: { addEventListener() {} }, localStorage: { getItem: () => null, setItem() {}, removeItem() {}, length: 0, key: () => null }, Date, Intl, Math, JSON, Number, String, Array, Object, RegExp, console });
day.window.window = day.window; vm.runInContext(read('assets/day-report.js'), day);
const DR = day.window.KiwiDayReport, noon = DR.dayBounds('2026-12-20', 'm').from + 6 * 3600e3;
const ticket = { id: 't', amount: 24, lines: [{ name: 'Coca', itemId: 'c', cat: 'Boissons', qty: 2, total: 20 }, { name: 'Sprite', itemId: 's', cat: 'Boissons', qty: 1, total: 10 }] };
const listed = (refundLines, amount) => DR.build({ day: '2026-12-20', store: { slug: 'm', type: 'restaurant' }, sales: [{ ...ticket, ts: noon, method: 'cash' }, { id: 'r', kind: 'refund', ts: noon + 6e4, amount: -amount, method: 'cash', lines: refundLines }] })
  .categories.flatMap((c) => c.products.map((p) => `${p.name} ${p.qty} ${p.total}`)).join(' | ');
const back = async (extra, cents) => {
  const env = { DB: { prepare: () => ({ bind: () => ({ all: async () => ({ results: [{ refund_id: 'r', impact: JSON.stringify({ ...impact, ...extra }),
    original_lines: JSON.stringify([{ i: 'c', n: 'Coca', q: 2, t: 20, c: 'Boissons' }, { i: 's', n: 'Sprite', q: 1, t: 10, c: 'Boissons' }]) }] }) }) }) } };
  const rows = [{ id: 'r', amountCents: -cents }]; await enrichRecipeRefunds(env, 'm', rows); return rows[0].lines;
};
const till = pick(ticket, { 1: 1 });
ok(till.amount === 8 && till.lines[0].total === 8 && listed(till.lines, 8) === 'Coca 2 20', 'the till: a dish sold and given back leaves the list with its money, discount or not');
ok(listed(await back({ refundedLines: [{ i: 's', n: 'Sprite', q: 1 }] }, 800), 8) === 'Coca 2 20', 'the owner reads the same list');
ok(listed(await back({ refundedLines: [{ i: 'c', n: 'Coca', q: 1 }] }, 800), 8) === 'Coca 1 10 | Sprite 1 10', 'one can of two');
ok(listed(await back({}, 800), 8) === 'Coca 2 20 | Sprite 1 10', 'a bare amount takes no dish off the list');
ok(listed(await back({ allocations: [{ amountCents: 2400 }] }, 2400), 24) === '', 'a whole ticket given back leaves nothing');

/* ── remise sans code ──────────────────────────────────────────────────── */
const DISC = read('assets/caisse/discounts.js');
const remise = (features, denied) => {
  const asked = []; let saved = null;
  const c = vm.createContext({ money, fmtMAD: String, $: () => null, remiseCutPreview: () => 20, toast() {}, closeRemiseModal() {}, renderCart() {}, tables: {}, globalThis: {}, cart: [{ price: 50, qty: 2 }],
    remiseState: { target: 'vrap', kind: 'pct', value: 20, reason: 'Geste commercial', gross: 100 }, currentCashier: { id: 'cashier-1' },
    window: { KiwiConfig: { features }, KiwiCaissePairing: { permits: () => (denied ? false : null), lastManager: () => ({ id: 'manager-9' }) } },
    currentOrder: () => ({ setDiscount: (d) => { saved = d; } }), requireManager: (label, go) => { asked.push(label); go(); } });
  vm.runInContext(declaration(read('assets/caisse/counter-flow.js'), 'cashierDiscountOn'), c);
  vm.runInContext(declaration(DISC, 'applyRemise'), c); c.applyRemise();
  return { asked: asked.length, amount: saved?.amount, by: saved?.actorId };
};
const off = remise({}), on = remise({ cashierDiscount: true }), no = remise({ cashierDiscount: true }, true);
ok(off.asked === 1 && off.amount === 20 && off.by === 'manager-9', 'switched off, a discount still asks a manager');
ok(on.asked === 0 && on.amount === 20 && on.by === 'cashier-1', 'switched on, the cashier discounts under their own name, not the last manager');
ok(/P\.permits = can;/.test(read('assets/staff-perms-till.js')), 'the staff rights reach the till through the pairing object');
ok(no.asked === 1, 'a person whose discount right was removed still needs the code');
ok(/key:'cashierDiscount'[^\n]*off:true/.test(read('assets/admin/console-kit.js')), 'the God mode switch starts off');
console.log(`refund-items: ${n} checks green`);
