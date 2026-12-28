#!/usr/bin/env node
/* Le Z d'un restaurant qui livre se lit seul (Browse, 28 décembre 2026).
 *
 * « Espèces 5 000 dont 380 Glovo, ça ne veut rien dire. » Le ticket dit d'abord
 * d'où vient le chiffre (restaurant, chaque plateforme, en ligne ou en espèces),
 * puis comment il est payé : TOUTES les espèces ensemble, la carte, et ce que la
 * plateforme garde jusqu'au versement. Les deux blocs font le même total, au
 * centime, et celui du tableau de bord.
 *
 * Tenu ici : les chiffres de Browse du 27 décembre, le papier 58 et 80 mm, une
 * livraison maison, un remboursement, une créance, un tiroir qui n'est pas toute
 * la journée, le registre à la date de la vente, et la journée sans livraison. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { escposText } from './service-night/devices.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
const heard = {};
const document = { documentElement: { lang: 'fr' }, addEventListener: (n, fn) => { (heard[n] = heard[n] || []).push(fn); }, dispatchEvent: (e) => { (heard[e.type] || []).forEach((fn) => fn(e)); }, readyState: 'complete', getElementById: () => ({}) };
const window = { document, addEventListener() {}, dispatchEvent() {} };
window.KiwiStore = { define(_, spec) { let d = spec.blank(); return { get: () => d, set(n) { d = n; }, subscribe() {} }; } };
const ctx = vm.createContext({ window, document, localStorage: { getItem: () => null, setItem() {} }, CustomEvent: class { constructor(type, o) { this.type = type; this.detail = o && o.detail; } }, Event: class { constructor(type) { this.type = type; } }, setTimeout: () => 0, TextEncoder, Uint8Array, Intl, console, module: undefined });
window.window = window;
for (const f of ['assets/delivery.js', 'assets/escpos.js']) vm.runInContext(read(f), ctx, { filename: f });
const D = window.KiwiDelivery, Z = window.KiwiDeliveryZ, cents = (n) => Math.round(n * 100);
const set = D.doc();
set.platforms = { glovo: { on: true, cash: true, at: 1, payH: [{ at: 1, days: [1, 15] }] } }; set.house = { on: true, fee: 15, at: 1 };
D.store.set(set);

const T = Date.UTC(2026, 11, 27, 20);
let n = 0;
const sale = (amount, method, channel, x = {}) => ({ id: 's' + (++n), ts: T, amount, method, channel, lines: [], ...x });
/* Ce que day-report.js range dans un rapport, sur ces mêmes lignes. */
function report(rows, { refunds = [], receivable = 0, cash = null } = {}) {
  const methods = {}, add = (k, v) => { methods[k] = Math.round(((methods[k] || 0) + v) * 100) / 100; };
  rows.forEach((s) => add(s.method === 'platform' ? s.channel : s.method, s.amount)); refunds.forEach((x) => add(x.method, -x.amount));
  const back = refunds.reduce((t, x) => t + x.amount, 0), gross = rows.reduce((t, s) => t + s.amount, 0);
  return { day: '2026-12-27', txns: rows.length, gross, net: gross - back, methods, receivable, refunds: { count: refunds.length, amount: back }, deliveries: Z.of(rows),
    cash: cash || { opening: 500, sales: methods.cash || 0, expected: 500 + (methods.cash || 0), counted: null }, categories: [] };
}
const flat = (v) => v.sections.map((s) => s.lines.map((x) => (x.sub ? '  ' : '') + x.l + (x.v == null ? '' : ' = ' + x.v)).concat([s.total.l + ' = ' + s.total.v], s.after.map((x) => '  ' + x.l + ' = ' + x.v)));
const agree = (v) => assert.equal(cents(v.sections[0].total.v), cents(v.sections[1].total.v), 'ventes et paiements font le même total');

/* 1 · Browse, 27 décembre. */
const browse = [sale(5025, 'platform', 'glovo'), sale(189, 'platform', 'glovo'), sale(1726, 'cash', 'glovo'), sale(822, 'card', 'takeaway'), sale(1788, 'cash', 'takeaway')];
const r = report(browse), v = Z.view(r, 'fr');
assert.deepEqual(JSON.parse(JSON.stringify(flat(v))), [
  ['Au restaurant (2) = 2610', 'Glovo (3) = 6940', '  en ligne (carte) = 5214', '  espèces = 1726', 'Total des ventes = 9550'],
  ['Espèces = 3514', '  Au restaurant = 1788', '  Glovo = 1726', 'Carte = 822', 'En ligne · Glovo = 5214', '  versement le 01/01', 'Total des paiements = 9550'],
]);
assert.deepEqual(JSON.parse(JSON.stringify(v.drawer(3514).map((x) => [x.l, x.v]))), [['Au restaurant', 1788], ['Glovo', 1726]]);
assert.equal(v.drawer(2000).length, 0, 'un tiroir qui n’a pas toutes les espèces du jour ne se partage pas');
for (const lg of ['en', 'ar']) { const x = Z.view(r, lg); agree(x); assert.ok(!/\{[a-z]\}|undefined/.test(JSON.stringify(x)), lg); }
console.log('  ✓ Browse, 27 décembre : 9 550 de ventes, 9 550 de paiements, 3 514 d’espèces en une ligne');

/* 2 · Le papier. */
for (const paper of ['58', '80']) {
  const text = escposText(Buffer.from(window.KiwiEscPos.dayReport({ report: r, paper, title: 'RAPPORT Z', methodLabels: { cash: 'Espèces', card: 'Carte' }, fmt: (x) => Number(x).toFixed(2).replace('.', ',') })));
  if (process.argv.includes('--show')) console.log(text);
  const has = (l, amount) => assert.ok(text.split('\n').some((x) => x.trim().startsWith(l) && x.includes(amount)), `${paper} mm : « ${l} … ${amount} »\n${text}`);
  has('TOTAL DES VENTES', '9550,00'); has('Au restaurant (2)', '2610,00'); assert.match(text, /\n  espèces +1726,00/, 'le détail est en retrait'); has('Espèces', '3514,00'); has('en ligne (carte)', '5214,00'); has('En ligne · Glovo', '5214,00'); has('TOTAL DES PAIEMENTS', '9550,00'); has('Espèces encaissées', '3514,00'); has('ATTENDU EN CAISSE', '4014,00');
  assert.ok(!/dont livraisons|TOTAL ENCAISS|TOTAL LIVRAISONS/.test(text), 'plus de « dont livraisons espèces »');
}
console.log('  ✓ le ticket 58 et 80 mm dit la même chose, sans ligne coupée');

/* 3 · Livraison maison, remboursement, créance. */
const mixed = report([sale(100, 'cash', 'dining'), sale(60, 'cash', 'livraison', { lines: [{ name: 'Frais de livraison', total: 15 }] }), sale(40, 'card', 'livraison'), sale(80, 'platform', 'glovo')], { refunds: [{ method: 'cash', amount: 30 }] });
const m = Z.view(mixed, 'fr'); agree(m);
assert.ok(flat(m)[0].includes('Remboursements (1) = -30') && flat(m)[0].includes('  dont frais de livraison = 15'), flat(m)[0].join(' | '));
assert.ok(flat(m)[1].includes('Espèces = 130') && flat(m)[1].includes('  Au restaurant = 70'));
const owed = Z.view(report([sale(200, 'credit', 'dining'), sale(80, 'platform', 'glovo')], { receivable: 200 }), 'fr');
assert.deepEqual(JSON.parse(JSON.stringify(owed.sections[1].after)), [{ l: 'dont à recevoir', v: -200, sub: true }]);
/* Deux services du même jour s'additionnent sans perdre un centime. */
const a = report([sale(10.05, 'cash', 'dining'), sale(20.1, 'platform', 'glovo')]), b = report([sale(30.35, 'cash', 'glovo')]);
const both = { ...a, txns: 3, gross: 60.5, methods: { cash: 40.4, glovo: 20.1 }, deliveries: Z.merge(a.deliveries, b.deliveries) };
agree(Z.view(both, 'fr'));
/* Au hasard : toujours le même total, et jamais une part négative. */
let seed = 7; const rnd = (k) => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed % k; };
for (let i = 0; i < 400; i++) {
  const rows = Array.from({ length: 1 + rnd(12) }, () => { const ch = ['dining', 'takeaway', 'glovo', 'livraison'][rnd(4)]; return sale((1 + rnd(50000)) / 100, ch === 'glovo' ? ['platform', 'cash'][rnd(2)] : ['cash', 'card'][rnd(2)], ch); });
  const x = report(rows), z = Z.view(x, 'fr');
  if (!z) { assert.ok(!rows.some((s) => Z.isChannel(s.channel))); continue; }
  agree(z); assert.equal(cents(z.sections[0].total.v), cents(x.gross));
  z.sections.forEach((s) => assert.equal(s.lines.filter((l) => l.b).reduce((t, l) => t + cents(l.v), 0), cents(s.total.v), 'les lignes en gras font le total'));
  z.sections.forEach((s) => s.lines.forEach((l) => assert.ok(l.v == null || l.v > 0, l.l)));
}
console.log('  ✓ livraison maison, remboursement, créance, deux services, 400 journées au hasard : les deux blocs tombent juste');

/* 4 · Sans livraison, le Z reste celui d'avant ; et la vente compte le jour où elle est faite. */
assert.equal(Z.view(report([sale(10, 'cash', 'dining')]), 'fr'), null);
const ask = { op: 'revenue', list: browse }; document.dispatchEvent({ type: 'kiwi-delivery-z', detail: ask });
assert.equal(ask.out, undefined, 'plus personne ne déplace une vente au jour de son versement');
assert.ok(!/revenueTs|op: 'revenue'/.test(read('assets/delivery.js') + read('assets/dateRange.js')));
assert.equal(Array.from(window.KiwiDeliveryPay.pending(browse, T)).map((x) => x.id + x.cents).join(), 'glovo521400', 'le versement attendu reste connu');
console.log('✓ delivery-z-test : ventes, paiements, tiroir');
