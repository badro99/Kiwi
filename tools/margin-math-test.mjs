#!/usr/bin/env node
/* Marges · les chiffres justes (audit du 1er déc. 2026, D1 à D10).
 *
 * Chaque règle est tenue sur un scénario fait à la main, avec les VRAIS
 * fichiers : assets/charges-engine.js, assets/cost.js (registre),
 * assets/charges.js et assets/finance.js (la page Marges rendue), et côté
 * serveur functions/api/_reports-margin.js (requêtes SQL sur SQLite) et
 * functions/api/_cost-variance.js.
 *
 *   D1  un remboursement de KiwiRefunds réduit la marge pas à pas
 *   D2  l'offert (ligne `of`, ticket complimentary) coûte sa marchandise
 *   D3  les emballages entrent dans le résultat net et dans le seuil
 *   D4  les lignes de la page Marges s'additionnent au résultat net affiché
 *   D5  l'écart de coût rapporte coût et pertes aux ventes HT
 *   D7  Rapports : la ligne offerte a son groupe, un coût figé 0 est inconnu
 *   D8  la journée en cours ne porte que sa part écoulée des charges fixes
 *   D9  le seuil des 50 % chiffrés se lit hors frais de livraison
 *   D10 salle, terrasse, à emporter : aucun canal du commerce ne paie de commission
 *
 *   node tools/margin-math-test.mjs */
import fs from 'node:fs';
import catalogKit from './catalog-kit.cjs';
import path from 'node:path';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { MQ, ledgerOf } from '../functions/api/_reports-margin.js';
import { keyRatios, htShareOf, targetCheck } from '../functions/api/_cost-variance.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const { loadCost } = require('./kiwi-cost-harness.js');

let fails = 0, n = 0;
function ok(label, cond, detail) {
  n++;
  if (cond) { console.log(`  \x1b[32m✓\x1b[0m ${label}`); return; }
  fails++;
  console.log(`  \x1b[31m✗\x1b[0m ${label}${detail !== undefined ? `\n      ${typeof detail === 'string' ? detail : JSON.stringify(detail)}` : ''}`);
}
const near = (a, b, eps = 0.011) => a != null && b != null && Math.abs(a - b) <= eps;
const src = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
const base = () => { const c = vm.createContext({ console, Date, Math, JSON, Number, String, Array, Object, Map, Set, Intl }); c.window = c; c.globalThis = c; return c; };
const engineIn = (c) => { vm.runInContext(src('assets/charges-engine.js'), c, { filename: 'charges-engine.js' }); return c.KiwiChargesEngine; };

console.log('\n\x1b[1mMarges · les chiffres justes (tools/margin-math-test.mjs)\x1b[0m');

/* ── La page Marges d'un vrai restaurant (D2, D3, D4) ─────────────────────
 * finance.js, charges.js, cost.js et le moteur, les vrais, sans TVA :
 *   s1 burger 100 (carte, sur place)                    coût 30
 *   s2 burger 100 + tiramisu 40 (Glovo)                 coût 42
 *   s3 tiramisu 40 payé + burger OFFERT (of 100)        coût 12 + 30 offert
 *   s4 ticket complimentary : tiramisu (40 à la carte)  12 offert
 * Emballages : Glovo 3 par commande, burger 2 quand il sort ; commissions :
 * carte 2 %, Glovo 20 %. Ni charges fixes ni personnel : le résultat net est
 * exactement la marge du tiroir.
 *   ventes 280 · marchandises vendues 84 · offert 42 · marge 154
 *   emballages 3 + 2 = 5 · commissions 2 + 28 = 30 · net 119
 * Avant : l'offert ne coûtait rien (marge 196) et la page ignorait les
 * emballages (net 166), la tuile disait 161 : trois chiffres pour un seul. */
function renderMarges(o) {
  const noop = () => {};
  const root = { innerHTML: '' };
  const el = () => ({ classList: { add: noop, remove: noop, contains: () => false }, setAttribute: noop,
    removeAttribute: noop, appendChild: noop, addEventListener: noop, querySelector: () => null,
    querySelectorAll: () => [], innerHTML: '', textContent: '', style: {}, dataset: {} });
  const pad = (x) => String(x).padStart(2, '0');
  const t = new Date(Date.now() - 5 * 3600e3);
  const iso = `${t.getFullYear()}-${pad(t.getMonth() + 1)}-${pad(t.getDate())}`;
  const document = { readyState: 'complete', body: el(), documentElement: el(), head: el(),
    addEventListener: noop, createElement: el, getElementById: () => null,
    querySelector: (q) => (q === '[data-finance-root]' ? root : null), querySelectorAll: () => [] };
  const fctx = vm.createContext({ document, console, setTimeout, clearTimeout, Date, Math, JSON, Number, String, Array, Object, Map, Set, Intl,
    localStorage: { getItem: () => null, setItem: noop } });
  const win = fctx;
  win.window = win;
  Object.assign(win, {
    Kiwi: { handlers: {}, toast: noop, setActivePage: noop, pageShell: noop, modal: noop, drawer: noop },
    KiwiVenue: { getVenue: () => 'v-test', getVenueData: () => ({ name: 'Le Comptoir' }), isCustom: () => true, subscribe: noop },
    KiwiEnv: { isReal: () => true, demosAllowed: false },
    KiwiI18n: { getLang: () => 'fr' },
    KiwiMenuStore: { items: () => o.menu },
    KiwiSales: { list: () => o.sales },
    KiwiDateRange: {
      bounds: (p) => [Date.now() - (p === 'trenteJours' ? 30 : p === 'septJours' ? 7 : 1) * 864e5, Date.now() + 1],
      selectedBusinessDay: () => iso,
      refunds: () => o.refunds || [],
    },
    KiwiDayReport: { dayBounds: (d) => ({ from: new Date(`${d}T05:00:00`).getTime(), to: new Date(`${d}T05:00:00`).getTime() + 864e5 }) },
    KiwiTeam: { labour: o.labour || (() => null) },
    addEventListener: noop, scrollTo: noop,
  });
  vm.runInContext(src('assets/charges-engine.js'), fctx, { filename: 'charges-engine.js' });
  loadCost(fctx, { costs: o.costs });
  if (o.charges) win.KiwiStore.define('charges', { blank: () => ({}) }).set(o.charges);
  vm.runInContext(src('assets/charges.js'), fctx, { filename: 'charges.js' });
  catalogKit.page(fctx.window);
  vm.runInContext(src('assets/finance.js'), fctx, { filename: 'finance.js' });
  win.KiwiFinance.render();
  return { html: root.innerHTML, win, iso };
}
/* « 1 234,50 MAD », « −12 MAD » → nombre */
const money = (s) => {
  const m = /(-|−)?\s*([\d\s  .]+(?:,\d+)?)\s*MAD/.exec(String(s).replace(/<[^>]+>/g, ''));
  if (!m) return null;
  const v = +m[2].replace(/[\s  .]/g, '').replace(',', '.');
  return m[1] ? -v : v;
};
/* Les lignes du compte de résultat, dans l'ordre : [libellé, montant]. */
const pnlRows = (html) => {
  const out = [];
  const re = /<tr class="fin-line[^"]*"><td>([\s\S]*?)<\/td><td class="n s">[^<]*<\/td><td class="n k"[^>]*>([\s\S]*?)<\/td>/g;
  let m;
  while ((m = re.exec(html))) out.push([m[1].replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim(), money(m[2]), m[2]]);
  return out;
};

const now = Date.now();
const menu = [{ id: 'bg', name: 'Burger', price: 100 }, { id: 'tm', name: 'Tiramisu', price: 40 }];
const costs = { items: { bg: { cost: 30, at: 1 }, tm: { cost: 12, at: 1 } }, ingredients: [], recipes: {}, charges: [], targets: {} };
const L1 = (id, qty, total, extra) => Object.assign({ itemId: id, name: id === 'bg' ? 'Burger' : 'Tiramisu', qty, unitPrice: total / (qty || 1), total }, extra || {});
const sales = [
  { id: 's1', ts: now - 2 * 3600e3, amount: 100, method: 'card', channel: 'dining', lines: [L1('bg', 1, 100)] },
  { id: 's2', ts: now - 2 * 3600e3 - 1, amount: 140, method: 'cash', channel: 'glovo', lines: [L1('bg', 1, 100), L1('tm', 1, 40)] },
  { id: 's3', ts: now - 2 * 3600e3 - 2, amount: 40, method: 'cash', channel: 'dining', lines: [L1('tm', 1, 40), { itemId: 'bg', name: 'Burger', qty: 1, unitPrice: 0, total: 0, offered: 100 }] },
  { id: 's4', ts: now - 2 * 3600e3 - 3, amount: 0, method: 'complimentary', channel: 'dining', lines: [L1('tm', 1, 40)] },
];
const charges = { v: 1, lines: [], social: { rate: null },
  commissions: { methods: { card: 2 }, channels: { glovo: 20 } },
  packaging: { channels: { glovo: 3 }, items: { bg: 2 } } };

{
  const r = renderMarges({ menu, sales, costs, charges });
  const C = r.win.KiwiCost;
  const L = C.ledger(sales, {});
  const cov = C.summarize(L);
  ok('D2 · le registre marque la ligne `of` et le ticket complimentary comme offerts, sans vente',
    L.lines.filter((x) => x.offered).length === 2 && L.lines.filter((x) => x.offered).every((x) => x.collected === 0) && near(L.gross, 280), L.lines.map((x) => [x.itemId, x.collected, x.offered, x.cost]));
  ok('D2 · summarize : 42 MAD de coût offert, à part du coût des ventes (84) et de la part chiffrée (100 %)',
    near(cov.offeredCost, 42) && cov.offeredQty === 2 && near(cov.cost, 84) && near(cov.revenueCosted, 280) && cov.pctCosted === 100, cov);
  const st = C.steps(sales);
  ok('D2 · la marge pas à pas compte l’offert en marchandises : 84 + 42 = 126, marge 280 − 126 − 5 − 30 = 119 (avant : 161)',
    st && near(st.goods.offered, 42) && near(st.goods.total, 126) && near(st.offered.measured, 42) && near(st.margin, 119) && st.costedPct === 100, st && { goods: st.goods, margin: st.margin });
  const burger = st.byProduct.find((p) => p.key === 'bg');
  ok('D2 · par produit : le burger porte son offert (30) dans ses marchandises', burger && near(burger.offered, 30) && near(burger.goods, 90), burger);
  ok('D3 · emballages de la marge : Glovo 3 par commande + burger sorti 2 = 5', near(st.packaging.total, 5) && near(st.packaging.order, 3) && near(st.packaging.items, 2), st.packaging);

  const days = r.win.KiwiChargesEngine.days.lastDays(r.iso, 7);
  const res = r.win.KiwiChargesEngine.result(charges, { L, days, labour: null });
  ok('D3 · result() : net = marge 154 − emballages 5 − commissions 30 = 119 (avant : 166, emballages oubliés)',
    near(res.margin, 154) && near(res.packaging.total, 5) && near(res.commissions.total, 30) && near(res.net, 119), res);
  ok('D3 · …le net du résultat est la marge du tiroir quand il n’y a ni personnel ni charges fixes', near(res.net, st.margin));
  ok('D4 · result().parts : ventes chiffrées 196, offert −42, la somme est la marge au centime',
    res.parts && near(res.parts.measured, 196) && near(res.parts.offered, -42) && res.parts.estimated === 0 && res.parts.fees === 0 && res.parts.refunds === 0
      && Math.round((res.parts.measured + res.parts.estimated + res.parts.fees + res.parts.refunds + res.parts.offered) * 100) === Math.round(res.margin * 100), res.parts);

  const rows = pnlRows(r.html);
  const shownNet = +((/data-net="(-?[\d.]+)"/.exec(r.html) || [])[1]);
  ok('D4 · la page Marges affiche le résultat net de 119 MAD', near(shownNet, 119), { shownNet, rows });
  const at = rows.findIndex((x) => /^= Marge\b/.test(x[0]) && !/toutes|all/i.test(x[0]));
  let sum = at >= 0 ? rows[at][1] : NaN, marginAll = null;
  const used = [];
  rows.slice(at + 1).forEach(([label, v]) => {
    if (/^·/.test(label)) return;                                     // le détail d'une ligne (une plateforme), pas une ligne de plus
    if (/^= Résultat net/.test(label)) return;
    if (/^=/.test(label)) { marginAll = v; return; }
    if (/^\+/.test(label)) { sum += v; used.push(label); }
    else if (/^−/.test(label)) { sum -= v; used.push(label); }
  });
  ok('D4 · chaque ligne de la page s’additionne au net affiché : 196 − 42 − 5 − 30 = 119',
    near(sum, shownNet) && near(marginAll, 154) && used.some((l) => /Offerts/.test(l)) && used.some((l) => /Emballages/.test(l)), { sum, shownNet, marginAll, rows });
  ok('D4 · …et dit les lignes « − Offerts, coût matière » et « − Emballages »', /− Offerts, coût matière/.test(r.html) && /− Emballages/.test(r.html));

  const blank = renderMarges({ menu, sales, costs });
  ok('D2 · sans charges saisies, la page dit le coût offert au lieu de l’ignorer', /42 MAD de coût matière offert sur la période/.test(blank.html), blank.html.slice(0, 300));

  /* D1 · un remboursement tenu par KiwiRefunds (pas dans KiwiSales). Ratio
     mesuré 84 / 280 = 0,3 : 50 rendus retirent 50 de ventes et 15 de
     marchandises, la marge perd 35. Avant : le tiroir et la tuile l'ignoraient. */
  const refunds = [{ id: 'rf1', saleId: 's1', ts: now - 3600e3, amount: -50 }];
  const st2 = C.steps(sales, undefined, undefined, refunds);
  ok('D1 · KiwiCost.steps(…, refunds) : ventes 230, marchandises rendues 15, marge 119 − 35 = 84',
    st2 && near(st2.refundsTTC, 50) && near(st2.salesTTC, 230) && near(st2.goods.returned, 15) && near(st2.margin, 84), st2 && { refundsTTC: st2.refundsTTC, goods: st2.goods, margin: st2.margin });
  ok('D1 · …la forme { refunds } est acceptée aussi, et sans remboursement rien ne change', near(C.steps(sales, undefined, undefined, { refunds }).margin, 84) && near(C.steps(sales, undefined, undefined, []).margin, 119));
  const rr = renderMarges({ menu, sales, costs, charges, refunds });
  const rNet = +((/data-net="(-?[\d.]+)"/.exec(rr.html) || [])[1]);
  ok('D1 · la page Marges lit les remboursements de KiwiRefunds : « − Remboursements, marge rendue 35 MAD », net 84',
    near(rNet, 84) && /− Remboursements, marge rendue/.test(rr.html) && pnlRows(rr.html).some(([l, v]) => /Remboursements/.test(l) && near(v, 35)), { rNet, rows: pnlRows(rr.html) });
}

/* ── D3 · le seuil de rentabilité retire aussi les emballages ─────────────
 * 30 derniers jours : ventes 300, marge 210, commissions 40, emballages 5,
 * loyer 3 000. Contribution (210 − 40 − 5) ÷ 300 = 0,55 : il faut vendre
 * 5 454,55 MAD (avant : (210 − 40) ÷ 300 → 5 294,12, trop optimiste). */
{
  const E = engineIn(base());
  const doc = { lines: [{ id: 'rent', label: 'Loyer', cat: 'rent', freq: 'month', versions: [{ from: '2026-01', amount: 3000 }], until: null }],
    commissions: { methods: {}, channels: { glovo: 20 } }, packaging: { channels: { glovo: 5 }, items: {} } };
  const L = { gross: 300, refunds: 0, lines: [
    { itemId: 'a', name: 'A', qty: 1, collected: 200, cost: 60 }, { itemId: 'b', name: 'B', qty: 1, collected: 100, cost: 30 }],
  sales: [{ channel: 'glovo', amount: 200, method: 'cash', l0: 0, ln: 1, fee: 0 }, { channel: 'dining', amount: 100, method: 'cash', l0: 1, ln: 1, fee: 0 }] };
  const recent = E.result(doc, { L, days: [] });
  ok('D3 · result() du mois : marge 210, commissions 40, emballages 5', near(recent.margin, 210) && near(recent.commissions.total, 40) && near(recent.packaging.total, 5), recent);
  const be = E.breakEven(doc, { recent, month: '2026-11', mtdSales: 1000, elapsed: 10 });
  ok('D3 · seuil : contribution 0,55, ventes nécessaires 5 454,55 MAD (avant : 5 294,12)', near(be.contribution, 0.55, 1e-9) && near(be.salesNeeded, 5454.55), be);
  const noPack = E.breakEven(Object.assign({}, doc, { packaging: {} }), { recent: E.result(Object.assign({}, doc, { packaging: {} }), { L, days: [] }), month: '2026-11' });
  ok('D3 · …sans emballage saisi, le seuil reste celui d’avant (5 294,12) : rien ne bouge pour qui n’en a pas', near(noPack.salesNeeded, 5294.12), noPack);
  ok('D3 · des emballages saisis suffisent à dire « configuré »', E.result({ packaging: { channels: { glovo: 2 } } }, { L, days: [] }).configured === true && E.result({}, { L, days: [] }).configured === false);
}

/* ── D8 · la journée en cours ne porte que sa part écoulée ────────────────
 * Loyer 3 000 en novembre (30 jours) : 100 par jour. Hier entier + un quart
 * d'aujourd'hui = 125 (avant : 200, tout le loyer du jour dès 05:00). */
{
  const E = engineIn(base());
  const doc = { lines: [{ id: 'rent', label: 'Loyer', cat: 'rent', freq: 'month', versions: [{ from: '2026-01', amount: 3000 }], until: null }] };
  ok('D8 · fixedFor(…, { aujourd’hui: 0,25 }) = 100 + 25 = 125', near(E.fixedFor(doc, ['2026-11-29', '2026-11-30'], { '2026-11-30': 0.25 }).total, 125));
  ok('D8 · sans poids, inchangé : 200', E.fixedFor(doc, ['2026-11-29', '2026-11-30']).total === 200);
  ok('D8 · un jour porte au plus le mois entier (un seul jour d’ouverture), jamais moins que zéro', near(E.fixedFor(doc, ['2026-11-30'], { '2026-11-30': 90 }).total, 3100) && near(E.fixedFor(doc, ['2026-11-30'], { '2026-11-30': 30 / 24 }).total, 125) && E.fixedFor(doc, ['2026-11-30'], { '2026-11-30': -1 }).total === 0);
  const r = renderMarges({ menu, sales, costs, charges: Object.assign({}, charges, { lines: doc.lines }) });
  const K = r.win.KiwiCharges;
  const from = new Date(`${r.iso}T05:00:00`).getTime();
  ok('D8 · elapsedShare : 05:00 → 0, 11:00 → 0,25, le lendemain 05:00 → 1',
    near(K.elapsedShare(r.iso, from), 0, 1e-9) && near(K.elapsedShare(r.iso, from + 6 * 3600e3), 0.25, 1e-9) && near(K.elapsedShare(r.iso, from + 864e5), 1, 1e-9));
}

/* ── D9 · le seuil des 50 % se lit hors frais de livraison ────────────────
 * 100 de plats dont 50 chiffrés, plus 40 de frais de livraison : 50 % des
 * plats sont chiffrés, la marge se calcule (avant : 50 ÷ 140 = 35,7 %, « trop
 * peu de coûts », alors que le tiroir, lui, donnait une marge). Les frais
 * entrent en marge sans être estimés au taux des plats. */
{
  const E = engineIn(base());
  const cov = { revenue: 140, refunds: 0, fees: 40, revenueCosted: 50, netCosted: 50, cost: 20, profit: 30, pctCosted: 35.71, offeredCost: 0 };
  const r = E.result({}, { cov, sales: [], days: [] });
  ok('D9 · couverture lue sur 100 (hors frais) : 50 % chiffrés, la marge existe', r.tooFew === false && r.costedPct === 50, r);
  ok('D9 · marge = 30 mesurés + 50 × 0,6 estimés + 40 de frais = 100 (avant : null, « trop peu »)',
    near(r.margin, 100) && near(r.parts.estimated, 30) && near(r.parts.fees, 40), r.parts);
  const L = { gross: 140, refunds: 0, lines: [{ itemId: 'a', name: 'A', qty: 1, collected: 50, cost: 20 }, { itemId: 'b', name: 'B', qty: 1, collected: 50, cost: null }],
    sales: [{ channel: 'livraison', amount: 140, method: 'cash', l0: 0, ln: 2, fee: 40 }] };
  const viaL = E.result({}, { L, days: [] });
  ok('D9 · le même registre passé au moteur donne la même marge, au centime', near(viaL.margin, 100) && viaL.costedPct === 50, viaL);
}

/* ── D10 · les canaux du commerce ne paient pas de plateforme ─────────── */
{
  const E = engineIn(base());
  const doc = { commissions: { methods: {}, channels: { dining: 25, terrace: 25, takeaway: 25, kiwi: 25, serveur: 25, orderpro: 25, glovo: 20 } } };
  const each = ['dining', 'terrace', 'terrasse', 'takeaway', 'kiwi', 'serveur', 'orderpro'].map((ch) => E.commissionOf(doc, { amount: 100, method: 'cash', channel: ch }).channel);
  ok('D10 · salle, terrasse, à emporter, serveur, OrderPro : 0 de commission même mal réglés (avant : 25 sur chacun)', each.every((x) => x === 0), each);
  ok('D10 · Glovo paie toujours ses 20 %', E.commissionOf(doc, { amount: 100, method: 'cash', channel: 'glovo' }).channel === 20);
  ok('D10 · aucune plateforme de delivery.js n’est prise pour un canal du commerce',
    ['glovo', 'yassir', 'kooul', 'livraison', 'pf1'].every((k) => !E.OWN_CHANNELS[k]));
  ok('D10 · la terrasse est servie sur place : pas d’emballage', E.leavesShop('terrace') === false && E.leavesShop('terrasse') === false && E.leavesShop('takeaway') === true);
}

/* ── D5 · l'écart de coût rapporte coût et pertes aux ventes HT ──────────
 * TVA 20 % incluse : 120 TTC de ventes nettes = 100 HT. Coût des ventes 30.
 * Coût matière 30 % (avant : 25 %, coût HT sur ventes TTC) ; marge 70 (avant
 * 90, dont 20 de TVA). */
{
  const share = htShareOf({ vat: { mode: 'rate', rate: 20, included: true } });
  ok('D5 · htShareOf : 20 % incluse → 1/1,2 ; hors taxe, sans TVA ou illisible → 1',
    near(share, 1 / 1.2, 1e-12) && htShareOf({ vat: { mode: 'rate', rate: 20, included: false } }) === 1 && htShareOf(null) === 1 && htShareOf('{bad') === 1
      && near(htShareOf(JSON.stringify({ vat: { mode: 'rate', rate: 10, included: true } })), 1 / 1.1, 1e-12));
  const k = keyRatios({ salesCents: 13000, refundCents: 1000, cogsCents: 3000, declaredWasteCents: 600, giftCostCents: 400, htShare: share });
  ok('D5 · ventes nettes 120 TTC → 100 HT, TVA 20 (nouveaux champs netSalesHtCents, vatCents)', k.netSalesCents === 12000 && k.netSalesHtCents === 10000 && k.vatCents === 2000, k);
  ok('D5 · coût matière 30 % du HT (avant : 25 % du TTC), marge 70 (avant : 90)', k.costPct === 30 && k.marginCents === 7000, { costPct: k.costPct, marginCents: k.marginCents });
  ok('D5 · pertes 10 sur 100 HT = 10 %, dont 6 hors offerts au ticket (lossesExclTicketGiftsCents)', k.wasteCents === 1000 && k.wastePct === 10 && k.lossesExclTicketGiftsCents === 600, k);
  const noVat = keyRatios({ salesCents: 13000, refundCents: 1000, cogsCents: 3000 });
  ok('D5 · sans TVA connue, rien ne bouge : coût 25 %, marge 90', noVat.costPct === 25 && noVat.marginCents === 9000 && noVat.netSalesHtCents === 12000 && noVat.vatCents === 0, noVat);
  const tc = targetCheck(k, 75);
  ok('D5 · l’objectif de marge (75 %) se juge sur le HT : seuil 75 sur 100 HT (avant : 90 sur 120 TTC), marge après pertes 60 % (avant : 66,7 %)',
    tc && tc.thresholdCents === 7500 && tc.realMarginPct === 60 && tc.breached === true && tc.shortfallCents === 1500, tc);
}

/* ── D7 · Rapports : le serveur range l'offert à part ─────────────────────
 * Burger payé 100 (coût figé 30) et burger offert (of 100, coût 30) ; un
 * article d'épicerie à coût figé 0 (inconnu, pas gratuit). Avant : l'offert
 * entrait dans le groupe chiffré du burger (60 de coût pour 100 vendus, ratio
 * 0,6 au lieu de 0,3) et le coût 0 faisait une ligne « chiffrée » à 0. */
{
  const db = new DatabaseSync(':memory:');
  db.exec(`CREATE TABLE t (pd TEXT, site INTEGER, id TEXT, c INTEGER, channel TEXT, lines TEXT, rf INTEGER, method TEXT, payment_parts TEXT)`);
  const ins = db.prepare('INSERT INTO t VALUES (?,?,?,?,?,?,?,?,?)');
  ins.run('c', 0, 'a', 10000, 'dining', JSON.stringify([{ i: 'bg', n: 'Burger', q: 1, t: 100, k: 30 }]), 0, 'cash', '[]');
  ins.run('c', 0, 'b', 5000, 'dining', JSON.stringify([{ i: 'tm', n: 'Tiramisu', q: 1, t: 50, k: 0 }, { i: 'bg', n: 'Burger', q: 1, t: 0, of: 100, k: 30 }]), 0, 'cash', '[]');
  ins.run('c', 0, 'g', 0, 'dining', JSON.stringify([{ i: 'tm', n: 'Tiramisu', q: 1, t: 50, k: 12 }]), 0, 'complimentary', '[]');
  // Aucun coût catalogue ici : cci/ccn vides, comme un tenant sans prix d'achat (UC_JOIN les lit).
  const W = "WITH s AS (SELECT * FROM t), cci AS (SELECT 0 AS site, '' AS pid, 0 AS cost WHERE 0), ccn AS (SELECT 0 AS site, '' AS nm, 0 AS cost, 0 AS bare WHERE 0) ";
  const rows = [db.prepare(W + MQ.sales()).all(), db.prepare(W + MQ.parts()).all(), db.prepare(W + MQ.lines()).all()];
  const lines = rows[2];
  const off = lines.filter((l) => l.off === 1);
  ok('D7 · deux groupes offerts (burger of, tiramisu du ticket complimentary), sans vente',
    off.length === 2 && off.every((l) => !l.net) && near(off.find((l) => l.k === 'bg').cost, 3000) && near(off.find((l) => l.k === 'bg').ofv, 10000) && near(off.find((l) => l.k === 'tm').ofv, 5000), lines);
  const paidBurger = lines.find((l) => l.k === 'bg' && l.off === 0);
  ok('D7 · le burger payé garde son seul coût : 30 pour 100 (avant : 60, l’offert mêlé)', paidBurger && near(paidBurger.cost, 3000) && near(paidBurger.net, 10000), paidBurger);
  const tm0 = lines.find((l) => l.k === 'tm' && l.off === 0);
  ok('D7 · un coût figé 0 est inconnu (costed 0, pas de coût), comme dans le navigateur', tm0 && tm0.costed === 0 && tm0.cost == null, tm0);
  const E = engineIn(base());
  const L = ledgerOf(rows, 'c', 0);
  const st = E.steps(E.blank(), { L });
  ok('D7 · registre serveur → moteur : offert 30 + 12 = 42 en marchandises, ratio 0,3 sur le chiffré',
    st && near(st.goods.offered, 42) && near(st.goods.measured, 30) && near(st.goods.ratio, 0.3, 1e-9) && near(st.costedPct, 66.67), st && { goods: st.goods, costedPct: st.costedPct });
  ok('D7 · marge = 150 − (30 + 50 × 0,3 estimés + 42 offerts) = 63', near(st.margin, 63), st && st.margin);
}

console.log(`\n${fails ? '\x1b[31m✗' : '\x1b[32m✓'} margin-math : ${n - fails}/${n}\x1b[0m`);
process.exit(fails ? 1 : 0);
