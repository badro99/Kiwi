#!/usr/bin/env node
/* tools/marge-reelle-test.mjs · la page « Marge réelle » (assets/marge-reelle.js)
 *
 * Le module est chargé tel quel, avec un moteur FACTICE à la place de
 * KiwiChargesEngine / KiwiCost / KiwiCharges : ce qui est testé ici, c'est la
 * façon dont la page range les chiffres du moteur, pas le moteur lui-même
 * (tools/charges-test.js et tools/margin-steps-test.mjs le tiennent).
 *
 *   1. la cascade s'additionne : chaque total = le total d'avant moins ce qui
 *      les sépare ; contribution = marge du moteur − pertes ; net = contribution
 *      − personnel − charges fixes ; chaque ligne en % du CA HT ;
 *   2. les canaux : salle, terrasse, sur place → « Sur place », etc. ;
 *   3. sous le seuil de chiffrage du moteur, « trop peu chiffré », jamais un
 *      chiffre ;
 *   4. une démonstration (KiwiEnv.isReal() faux) ne lit rien et n'affiche
 *      aucun montant ; un gérant n'ouvre pas la page ;
 *   5. l'inscription : le chargeur, la barre latérale du restaurant et de ses
 *      sous-métiers seulement, les clés EN + AR. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
const SRC = read('assets/marge-reelle.js');
let passed = 0;
const ok = (cond, label) => { assert.ok(cond, label); passed++; };
const near = (a, b, label) => { assert.ok(Math.abs(a - b) < 0.011, `${label}: ${a} ≠ ${b}`); passed++; };

/* ── le modèle, chargé seul (aucun DOM, aucun Kiwi) ─────────────────────── */
const pure = { console };
pure.globalThis = pure;
vm.createContext(pure);
vm.runInContext(SRC, pure, { filename: 'marge-reelle.js' });
const M = pure.KiwiMarge && pure.KiwiMarge.model;
ok(M && typeof M.waterfall === 'function', 'le modèle se charge sans DOM');

/* Un résultat de KiwiChargesEngine.steps, écrit à la main, cohérent :
 * marge = HT − marchandises − emballages − commissions. */
function fakeSteps(over) {
  const s = Object.assign({
    salesTTC: 12000, salesHT: 10000, refundsTTC: 120, refundsHT: 100, feesHT: 0,
    goods: { measured: 2800, estimated: 400, returned: 30, total: 3170, ratio: 0.32 },
    costedPct: 88, estimated: true, tooFew: false,
    packaging: { order: 60, items: 90, total: 150 },
    commissions: { methods: 80, channels: 420, total: 500 },
    byChannel: [
      { channel: 'dining', n: 40, salesTTC: 6000, salesHT: 5000, goods: 1500, measured: 1400, packaging: 0, commissions: 40, margin: 3460, pct: 69.2 },
      { channel: 'terrace', n: 10, salesTTC: 1200, salesHT: 1000, goods: 300, measured: 300, packaging: 0, commissions: 10, margin: 690, pct: 69 },
      { channel: 'takeaway', n: 12, salesTTC: 1440, salesHT: 1200, goods: 380, measured: 380, packaging: 36, commissions: 10, margin: 774, pct: 64.5 },
      { channel: 'glovo', n: 20, salesTTC: 2400, salesHT: 2000, goods: 640, measured: 500, packaging: 84, commissions: 400, margin: 876, pct: 43.8 },
      { channel: 'livraison', n: 5, salesTTC: 600, salesHT: 500, goods: 160, measured: 160, packaging: 20, commissions: 20, margin: 300, pct: 60 },
      { channel: 'pfjahez', n: 2, salesTTC: 240, salesHT: 200, goods: 70, measured: 70, packaging: 10, commissions: 20, margin: 100, pct: 50 },
      { channel: '', n: 3, salesTTC: 240, salesHT: 200, goods: 60, measured: 60, packaging: 0, commissions: 0, margin: 140, pct: 70 },
    ],
  }, over || {});
  s.margin = s.tooFew ? null : Math.round((s.salesHT - s.goods.total - s.packaging.total - s.commissions.total) * 100) / 100;
  s.pct = s.margin == null ? null : (s.margin / s.salesHT) * 100;
  return s;
}

/* ── 1 · la cascade s'additionne ───────────────────────────────────────── */
{
  const steps = fakeSteps();
  const losses = M.lossesFrom({ ratios: { wasteCents: 21550, declaredWasteCents: 9000, giftCostCents: 3000, lostDeliveryCents: 0, countShrinkCents: 11550, countOverCents: 2000 }, variance: { countsFound: true } }, '');
  ok(losses.status === 'measured' && losses.amount === 215.5, 'pertes mesurées : réel − théorique, en MAD');
  near(losses.parts.counts, 95.5, 'écart d’inventaire signé (manquant − surplus)');
  const staff = { total: 2100.4, base: 1800, variable: 100, social: 200.4, socialSet: true };
  const fixed = { total: 1250.75, lines: [] };
  const w = M.waterfall({ steps, losses, staff, fixed });
  const v = (k) => w.rows.find((r) => r.key === k).value;
  ok(w.rows.map((r) => r.key).join(',') === 'ttc,vat,ht,goods,losses,com,pack,contribution,labour,fixed,net', 'les onze lignes, dans l’ordre');
  near(v('ttc') - v('vat'), v('ht'), 'CA TTC − TVA = CA HT');
  near(v('ht') - v('goods') - v('losses') - v('com') - v('pack'), v('contribution'), 'CA HT − matière − pertes − commissions − emballages = contribution');
  near(v('contribution') - v('labour') - v('fixed'), v('net'), 'contribution − personnel − charges fixes = résultat net');
  near(v('contribution'), steps.margin - losses.amount, 'contribution = marge du moteur − pertes');
  /* Chaque total de la cascade est le total précédent moins les déductions qui le suivent. */
  let running = null;
  for (const r of w.rows) {
    if (r.kind === 'start') { running = r.value; continue; }
    if (r.kind === 'minus') { running -= r.value || 0; continue; }
    near(running, r.value, `le total « ${r.key} » prolonge la cascade`);
    running = r.value;
  }
  for (const r of w.rows) if (r.value != null) near(r.pct, (r.value / steps.salesHT) * 100, `${r.key} en % du CA HT`);
  ok(w.rows.find((r) => r.key === 'goods').state === 'estimated', 'une part estimée est dite estimée');

  const k = M.kpis({ steps, wf: w, breakEven: { salesNeeded: 40000, soldSoFar: 10000, month: '2026-12', reason: '' } });
  near(k.foodTheo, 31.7, 'coût matière théorique % = matière / CA HT');
  near(k.foodReal, 33.855, 'coût matière réel % = (matière + pertes) / CA HT');
  near(k.prime, (3170 + 215.5 + 2100.4) / 100, 'prime cost % = (matière réelle + personnel) / CA HT');
  ok(k.primeBasis === 'real', 'prime cost sur le coût réel quand les pertes sont mesurées');
  ok(k.tickets === 92, 'tickets = somme des ventes par canal');
  near(k.basket, 12120 / 92, 'panier moyen = CA TTC avant remboursements / tickets');
  ok(k.breakEven.progress === 25 && k.breakEven.need === 40000, 'seuil : vendu / nécessaire du mois');

  /* Sans inventaire compté : l'écart n'est pas mesuré, la cascade continue sans lui. */
  const none = M.lossesFrom({ ratios: { wasteCents: 0 }, variance: { countsFound: false } }, '');
  ok(none.status === 'unmeasured' && none.amount == null, 'aucun inventaire et aucune perte → « non mesuré »');
  const declared = M.lossesFrom({ ratios: { wasteCents: 4500, declaredWasteCents: 4500 }, variance: { countsFound: false } }, '');
  ok(declared.status === 'declared' && declared.amount === 45, 'pertes déclarées sans inventaire : comptées et dites partielles');
  ok(M.lossesFrom(null, 'loading').status === 'loading' && M.lossesFrom(null, '').status === 'unavailable', 'lecture en cours, ou stock illisible');
  const w2 = M.waterfall({ steps, losses: none, staff, fixed });
  near(w2.rows.find((r) => r.key === 'contribution').value, steps.margin, 'pertes non mesurées : contribution = marge du moteur');
  const k2 = M.kpis({ steps, wf: w2 });
  ok(k2.foodReal == null && k2.foodRealState === 'unmeasured', 'coût réel non mesuré, pas égal au théorique');
  ok(k2.primeBasis === 'theo', 'prime cost dit qu’il est sur le coût théorique');
  /* Sans salaire dans Équipe : personnel « non renseigné », le net le dit. */
  const w3 = M.waterfall({ steps, losses, staff: null, fixed });
  ok(w3.rows.find((r) => r.key === 'labour').value == null && w3.rows.find((r) => r.key === 'labour').state === 'missing', 'personnel non renseigné');
  ok(w3.rows.find((r) => r.key === 'net').state === 'partial', 'le résultat net dit qu’il est sans le personnel');
  ok(M.kpis({ steps, wf: w3 }).prime == null, 'pas de prime cost sans personnel');
}

/* ── 2 · les canaux ────────────────────────────────────────────────────── */
{
  const cases = { dining: 'surplace', terrace: 'surplace', terrasse: 'surplace', surplace: 'surplace', salle: 'surplace', '': 'surplace', counter: 'surplace',
    takeaway: 'emporter', emporter: 'emporter', livraison: 'livraison', delivery: 'livraison',
    glovo: 'p:glovo', kooul: 'p:kooul', yassir: 'p:yassir', pfjahez: 'p:pfjahez', whatsapp: 'autres', shopify: 'autres', Glovo: 'p:glovo' };
  for (const [ch, want] of Object.entries(cases)) ok(M.groupKey(ch) === want, `canal « ${ch} » → ${want}`);
  const g = M.channels(fakeSteps().byChannel);
  ok(g.map((x) => x.key).join(',') === 'surplace,emporter,livraison,p:glovo,p:pfjahez', 'ordre : sur place, à emporter, livraison maison, puis chaque plateforme');
  const sp = g[0];
  ok(sp.channels.sort().join(',') === ',dining,terrace', 'salle + terrasse + sans canal = sur place');
  near(sp.salesHT, 6200, 'CA HT sur place'); near(sp.goods, 1860, 'coût matière sur place');
  near(sp.contribution, 4290, 'contribution sur place'); near(sp.pct, (4290 / 6200) * 100, 'contribution % sur place');
  ok(g[0].n === 53, 'tickets sur place');
  const sum = (f) => g.reduce((a, x) => a + x[f], 0);
  near(sum('salesHT'), 10100, 'les canaux somment le CA HT du moteur (avant remboursements)');
  near(sum('contribution'), fakeSteps().byChannel.reduce((a, c) => a + c.margin, 0), 'les canaux somment les marges du moteur');
  const few = M.channels(fakeSteps().byChannel.map((c) => Object.assign({}, c, { goods: null, margin: null, pct: null })));
  ok(few.every((x) => x.goods == null && x.contribution == null && x.pct == null), 'trop peu chiffré : aucun canal n’invente sa marge');
  ok(few.every((x) => x.salesHT > 0), 'le CA par canal reste connu');
}

/* ── 3 · le seuil de chiffrage ─────────────────────────────────────────── */
{
  const steps = fakeSteps({ tooFew: true, costedPct: 31.5, estimated: false });
  const w = M.waterfall({ steps, losses: { status: 'measured', amount: 50 }, staff: { total: 900, socialSet: true }, fixed: { total: 300 } });
  for (const k of ['goods', 'contribution', 'net']) {
    const r = w.rows.find((x) => x.key === k);
    ok(r.value == null && r.pct == null && r.state === 'toofew', `${k} : « trop peu chiffré », aucun chiffre`);
  }
  ok(w.rows.find((x) => x.key === 'ht').value === 10000, 'le CA HT, lui, est connu');
  ok(w.tooFew === true && w.costedPct === 31.5, 'la couverture est rendue telle quelle');
  const k = M.kpis({ steps, wf: w });
  ok(k.foodTheo == null && k.foodReal == null && k.prime == null, 'aucun ratio de coût sous le seuil');
}

/* ── 3 bis · les autres dépenses (19 déc. 2026) ────────────────────────── */
{
  const base = { steps: fakeSteps(), losses: { status: 'unmeasured', amount: null }, staff: { total: 2000, socialSet: true }, fixed: { total: 1000 } };
  const row = (w, k) => w.rows.find((r) => r.key === k);
  const none = M.waterfall(base), some = M.waterfall({ ...base, extras: { state: 'ok', total: 500.5, list: [] } });
  ok(!row(none, 'other') && none.net != null, 'sans lecture possible (démo), pas de ligne et le résultat d’avant');
  ok(row(some, 'other').value === 500.5 && Math.abs(none.net - some.net - 500.5) < 0.001, 'les autres dépenses sortent du résultat net');
  const wait = M.waterfall({ ...base, extras: { state: 'loading', total: 0, list: [] } });
  ok(wait.net == null && row(wait, 'net').state === 'loading', 'pas encore lues : le résultat attend, il n’est jamais trop beau');
  const down = M.waterfall({ ...base, extras: { state: 'unavailable', total: 0, list: [] } });
  ok(down.net === none.net && row(down, 'other').value == null && row(down, 'net').state === 'partial', 'illisibles : le résultat est dit partiel');
}

/* ── 4 · les journées, les tranches ────────────────────────────────────── */
{
  const add = (d, n) => new Date(Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10) + n)).toISOString().slice(0, 10);
  const daysFor = (r) => ['std:' + r];
  ok(M.periodDays({ range: 'septJours', daysFor })[0] === 'std:septJours', 'les quatre périodes de Résultat net passent par KiwiCharges.daysFor');
  const t0 = Date.UTC(2026, 11, 1, 5);
  const last = M.periodDays({ range: 'moisDernier', daysFor, today: '2026-12-01', addDays: add, t0, from: Date.UTC(2026, 10, 1, 5), to: Date.UTC(2026, 11, 1, 5), now: t0 + 3600e3 });
  ok(last.length === 30 && last[0] === '2026-11-01' && last[29] === '2026-11-30', 'mois dernier : ses 30 journées de caisse');
  const q = M.periodDays({ range: 'trimestre', daysFor, today: '2026-12-01', addDays: add, t0, from: Date.UTC(2026, 9, 1, 5), to: Infinity, now: t0 + 3600e3 });
  ok(q[0] === '2026-10-01' && q[q.length - 1] === '2026-12-01' && q.length === 62, 'période ouverte : jusqu’à aujourd’hui compris');

  const L = { basis: { mode: 'none' }, gross: 300, refunds: 50,
    sales: [{ id: 'a', ts: 1, amount: 100, l0: 0, ln: 2 }, { id: 'b', ts: 2, amount: 150, l0: 2, ln: 1 }, { id: 'c', ts: 3, amount: 50, l0: 3, ln: 1 }],
    lines: [{ n: 'a1' }, { n: 'a2' }, { n: 'b1' }, { n: 'c1' }] };
  const sub = M.subLedger(L, [L.sales[1], L.sales[2]]);
  ok(sub.sales[0].l0 === 0 && sub.sales[1].l0 === 1 && sub.lines.map((x) => x.n).join() === 'b1,c1', 'une tranche renumérote ses lignes');
  ok(sub.gross === 200 && sub.refunds === 0, 'une tranche ne porte pas de remboursement');
  const seen = [];
  const rows = M.slices(L, (s) => (s.id === 'a' ? 'Karim' : 'Salma'), (x) => { seen.push(x); return { salesHT: x.gross, margin: x.gross / 2, tooFew: false }; });
  ok(seen.length === 2 && rows.find((r) => r.key === 'Salma').n === 2 && rows.find((r) => r.key === 'Salma').pct === 50, 'le moteur tourne une fois par tranche');
  const few = M.slices(L, () => 'x', () => ({ salesHT: 300, margin: null, tooFew: true }));
  ok(few[0].contribution == null && few[0].pct == null && few[0].tooFew, 'une tranche trop peu chiffrée reste sans chiffre');
  ok(M.access({ role: 'manager', real: true }) === 'owner-only' && M.access({ real: false }) === 'demo' && M.access({ real: true }) === 'real', 'qui voit quoi');
}

/* ── 5 · la page dans un navigateur factice ────────────────────────────── */
function browser(o) {
  const calls = { ledger: 0, steps: 0, fetch: [], pages: [], toasts: [], result: 0 };
  const el = { addEventListener() {} };
  const win = {
    console, Intl, Math, Date,
    __kiwiRole: o.role || 'owner',
    Kiwi: { handlers: {}, appPage(key, opts) { calls.pages.push({ key, opts }); return { el }; }, toast(m) { calls.toasts.push(m); } },
    KiwiEnv: { isReal: () => !!o.real },
    KiwiI18n: { getLang: () => o.lang || 'fr' },
    KiwiVenue: { getVenue: () => 'v-amira', getCurrentVenueData: () => ({ slug: 'amira-cafe' }), subscribe() {} },
    KiwiDateRange: {
      getDateRange: () => 'septJours',
      bounds: (r) => (r === 'aujourdhui' ? [Date.UTC(2026, 11, 1, 5), Infinity] : [Date.UTC(2026, 10, 25, 5), Infinity]),
    },
    KiwiSales: { list: () => o.sales || [], subscribe() {} },
    KiwiRefunds: { list: () => [] },
    KiwiCost: {
      ledger(list, opts) { calls.ledger++; return { basis: { mode: 'rate', rate: 20, included: true }, from: opts.from, to: opts.to, gross: 12120, refunds: 120, sales: o.ledgerSales || [], lines: [] }; },
      summarize: () => ({ missing: [{ name: o.dish || 'Tajine kefta', revenue: 900, units: 10 }] }),
      netOf: (x) => x / 1.2, basis: () => ({ mode: 'rate', rate: 20, included: true }), subscribe() {},
    },
    KiwiCharges: {
      doc: () => ({}), daysFor: () => ['2026-11-25', '2026-11-26', '2026-11-27', '2026-11-28', '2026-11-29', '2026-11-30', '2026-12-01'], today: () => '2026-12-01',
      result: () => { calls.result++; return { staff: { total: 2100.4, base: 1800, variable: 100, social: 200.4, socialSet: true }, fixed: { total: 1250.75, lines: [] } }; },
      breakEven: () => ({ salesNeeded: 40000, soldSoFar: 10000, month: '2026-12' }), channelLabel: (c) => (c === 'glovo' ? 'Glovo' : c), subscribe() {},
    },
    /* Le registre de la période porte `from` ; une tranche (subLedger) non. */
    KiwiChargesEngine: { steps: (doc, a) => { calls.steps++; return a.L.from != null ? (o.steps || fakeSteps()) : { salesHT: a.L.gross / 1.2, margin: a.L.gross / 1.2 / 2, tooFew: false }; }, days: { addDays: (d) => d } },
    KiwiSalesMath: { atSale: () => false },
    addEventListener() {},
  };
  const doc = {
    body: { classList: { contains: () => true } },
    head: { appendChild() {} },
    getElementById: () => null,
    querySelector: (sel) => (/data-mr-root/.test(sel) ? {} : null),
    createElement: () => ({}),
  };
  win.window = win;
  const ctx = vm.createContext(Object.assign(win, {
    document: doc, setTimeout, clearTimeout,
    fetch: (url) => { calls.fetch.push(url); return Promise.resolve({ ok: true, json: () => Promise.resolve(o.cv || { sites: [] }) }); },
  }));
  vm.runInContext(SRC, ctx, { filename: 'marge-reelle.js' });
  return { win, calls };
}
const text = (h) => h.replace(/<style[\s\S]*?<\/style>/g, '').replace(/<[^>]+>/g, ' ').replace(/&#39;/g, "'").replace(/\s+/g, ' ');

/* Démonstration : rien n'est lu, aucun montant n'est écrit. */
{
  const { win, calls } = browser({ real: false });
  ok(typeof win.Kiwi.handlers['nav-marge'] === 'function', 'la page remplace le relais du chargeur');
  win.Kiwi.handlers['nav-marge']();
  ok(calls.pages.length === 1 && calls.pages[0].key === 'marge', 'la page s’ouvre en pleine page « marge »');
  const body = calls.pages[0].opts.body;
  ok(calls.ledger === 0 && calls.steps === 0 && calls.result === 0 && calls.fetch.length === 0, 'démonstration : ni registre, ni moteur, ni stock lus');
  ok(!/\d/.test(text(body)) && !/MAD/.test(body), 'démonstration : aucun chiffre, aucun montant');
  ok(/vraies ventes/.test(text(body)), 'démonstration : un état vide qui dit pourquoi');
}
/* Un gérant : la page porte les salaires, elle ne s'ouvre pas. */
{
  const { win, calls } = browser({ real: true, role: 'manager' });
  win.Kiwi.handlers['nav-marge']();
  ok(calls.pages.length === 0 && calls.toasts.length === 1 && calls.ledger === 0, 'gérant : refus, rien n’est lu');
}
/* Une vraie session : la cascade affichée est celle du moteur. */
{
  const cv = { sites: [{ merchant: 'amira-cafe', ratios: { wasteCents: 21550, declaredWasteCents: 9000, giftCostCents: 3000, lostDeliveryCents: 0, countShrinkCents: 11550, countOverCents: 2000 }, variance: { countsFound: true } }] };
  const at = (h) => new Date(2026, 10, 30, h, 15).getTime();
  const sales = [{ saleId: 's1', server: 'Karim', amount: 120 }, { saleId: 's2', seller: 'Salma', amount: 240 }, { cursor: 7, amount: 60 }];
  const ledgerSales = [{ id: 's1', ts: at(12), amount: 120, l0: 0, ln: 0 }, { id: 's2', ts: at(20), amount: 240, l0: 0, ln: 0 }, { id: 'c7', ts: at(12), amount: 60, l0: 0, ln: 0 }];
  const { win, calls } = browser({ real: true, cv, sales, ledgerSales });
  win.Kiwi.handlers['nav-marge']();
  ok(calls.fetch.length === 1 && /merchant=amira-cafe&from=2026-11-25&to=2026-12-01$/.test(calls.fetch[0]), 'le stock est lu sur les journées de la période');
  let h = text(calls.pages[0].opts.body);
  ok(/Pertes et écarts d’inventaire lecture…/.test(h), 'les pertes disent « lecture » tant que le stock n’a pas répondu');
  await new Promise((r) => setTimeout(r, 10));
  h = text(calls.pages[calls.pages.length - 1].opts.body);
  const nb = (s) => s.replace(/ /g, ' ');
  for (const want of ['CA TTC 12 000 MAD', 'CA HT 10 000 MAD', 'Coût matière théorique', '− 3 170 MAD', '− 215,50 MAD', '− 500 MAD', '− 150 MAD',
    '= Marge de contribution 5 964,50 MAD', '− 2 100,40 MAD', '− 1 250,75 MAD', '= Résultat net 2 613,35 MAD']) {
    ok(h.includes(want) || h.includes(nb(want)), `affiché : « ${want} »`);
  }
  ok(/Sur place/.test(h) && /À emporter/.test(h) && /Livraison maison/.test(h) && /Glovo/.test(h), 'une colonne par canal');
  ok(/ne sont pas répartis par canal/.test(h), 'le personnel et les charges fixes ne sont pas répartis, et c’est dit');
  ok(/1 produit\(s\) vendu\(s\) sans coût, à commencer par Tajine kefta/.test(h) && /data-action="nav-menu"/.test(calls.pages[calls.pages.length - 1].opts.body), 'ce qui manque, et où le corriger');
  { const body = calls.pages[calls.pages.length - 1].opts.body;
    const fixOf = (k) => { const m = body.match(new RegExp('data-mr-why="' + k + '"[^>]*>([\\s\\S]*?)</div>')); return m && (m[1].match(/data-action="([^"]+)"/) || [])[1]; };
    const want = { goods: 'nav-menu', losses: 'nav-stock', com: 'charges-open', pack: 'margin-charges', labour: 'nav-payroll', fixed: 'nav-expenses' };
    ok(Object.keys(want).every((k) => fixOf(k) === want[k]), 'chaque montant chiffré garde un lien vers l’endroit où il se règle'); }
  { const x = browser({ real: true, steps: fakeSteps(), dish: '<img src=x onerror=alert(1)>' });
    await x.win.Kiwi.handlers['nav-marge']();
    const body = x.calls.pages[x.calls.pages.length - 1].opts.body;
    ok(!/<img/.test(body) && /<bdi>&lt;img src=x onerror=alert\(1\)&gt;<\/bdi>/.test(body), 'un nom de plat saisi reste du texte, isolé dans <bdi>');
    ok(/<div class="d"><bdi>[^<]*MAD<\/bdi> sur <bdi>[^<]*MAD<\/bdi> ce mois-ci</.test(body), 'seuil : chaque montant isolé dans la phrase'); }
  ok(/25,0 %/.test(h) && /10 000 MAD sur 40 000 MAD ce mois-ci/.test(h.replace(/ /g, ' ')), 'seuil de rentabilité du mois');
  ok(!/bénéfice/i.test(h), 'jamais « bénéfice »');
  ok(/12 h 2 tickets 150 MAD 75 MAD 50,0 %/.test(h.replace(/\u202f/g, ' ')) && /20 h 1 ticket 200 MAD 100 MAD/.test(h.replace(/\u202f/g, ' ')), 'par heure : une tranche par heure de vente');
  ok(/Salma 1 ticket 200 MAD 100 MAD/.test(h) && /Karim 1 ticket 100 MAD 50 MAD/.test(h) && /Non attribué 1 ticket 50 MAD/.test(h) && !/meilleure/.test(h), 'par serveur : serveur de la table, sinon qui a encaissé, sinon « non attribué »');
}
/* Une vraie session sous le seuil : « trop peu chiffré » partout où il faudrait inventer. */
{
  const { win, calls } = browser({ real: true, steps: fakeSteps({ tooFew: true, costedPct: 31.5, estimated: false, byChannel: fakeSteps().byChannel.map((c) => Object.assign({}, c, { goods: null, margin: null, pct: null })) }) });
  win.Kiwi.handlers['nav-marge']();
  const h = text(calls.pages[0].opts.body);
  ok(/Trop peu chiffré : le coût n’est connu que sur 31,5 % des ventes/.test(h.replace(/ /g, ' ')), 'la couverture est dite');
  ok(/Coût matière théorique trop peu chiffré/.test(h) && /= Marge de contribution trop peu chiffré/.test(h) && /= Résultat net trop peu chiffré/.test(h), 'aucun chiffre sous le seuil');
}
/* Aucun plat chiffré : « aucune donnée », et où la saisir (le patron, 19 déc. 2026). */
{
  const { win, calls } = browser({ real: true, steps: fakeSteps({ tooFew: true, costedPct: 0, estimated: false }) });
  win.Kiwi.handlers['nav-marge']();
  const h = text(calls.pages[0].opts.body);
  ok(/Coût matière théorique aucune donnée/.test(h) && /= Résultat net aucune donnée/.test(h) && /Aucune donnée : aucun plat vendu n’a de coût/.test(h) && !/trop peu/i.test(h), 'rien de chiffré : aucune donnée, pas une estimation');
}
/* En arabe : les montants restent isolés de gauche à droite. */
{
  const { win, calls } = browser({ real: true, lang: 'ar' });
  win.Kiwi.handlers['nav-marge']();
  const body = calls.pages[0].opts.body;
  ok(/<bdi dir="ltr">12[\s  ]000 MAD<\/bdi>/.test(body), 'arabe : montants isolés (bdi ltr)');
  ok(/الهامش الحقيقي/.test(calls.pages[0].opts.title), 'arabe : titre traduit');
}

/* ── 6 · les mots, et la langue ────────────────────────────────────────── */
{
  const S = pure.KiwiMarge.STR;
  const keys = (o, p = '') => Object.entries(o).flatMap(([k, v]) => (v && typeof v === 'object' && !Array.isArray(v) ? keys(v, p + k + '.') : [p + k]));
  const fr = keys(S.fr).sort().join();
  ok(keys(S.en).sort().join() === fr && keys(S.ar).sort().join() === fr, 'FR, EN et AR ont les mêmes clés');
  const copy = JSON.stringify(S);
  ok(!copy.includes('—'), 'aucun tiret cadratin dans le texte');
  ok(!/bénéfice|profit\b/i.test(copy), 'jamais « bénéfice » pour une marge');
  ok(!/font-style\s*:\s*italic/.test(SRC), 'aucune italique');
  ok(SRC.includes('.mr-why[hidden]{display:none}'), 'une explication fermée reste cachée (display:grid ne bat pas [hidden])');
  ok(/data-kpg-lens/.test(SRC) && /data-kpg-item data-mr-period/.test(SRC) && !/\.mr-(?:seg|card|kpi|tbl)/.test(SRC), 'la période, les chiffres, les cartes et les tableaux sont les pièces partagées du gabarit, sans copie privée');
  ok(!/background\s*:\s*var\(--ink\)/.test(SRC) && !/#fff\b/i.test(SRC), 'ni fond --ink, ni blanc pur');
}

/* ── 7 · l'inscription ─────────────────────────────────────────────────── */
{
  const loader = read('assets/pages/dashboard-loader.js');
  ok(/marge: \{ dependencies: \[\], scripts: \['assets\/marge-reelle\.js\?v=\d+'\] \}/.test(loader), 'le chargeur connaît la page (premier clic, pas au démarrage)');
  ok(/if \(!H\['nav-marge'\]\)/.test(loader) && /load\('marge'\)/.test(loader), 'un relais nav-marge charge la page au premier clic');
  /* Ni balise de plus dans dashboard.html ni place dans la liste de démarrage : dashboard-first-use-test en tient le compte exact. */
    const data = read('assets/venues/data.js');
  const block = (name) => { const i = data.indexOf(`    ${name}: {`); const j = data.indexOf('\n    },', i); return data.slice(i, j > i ? j : i + 4000); };
  const vs = data.slice(data.indexOf('const VERTICAL_SECTIONS'), data.indexOf('    boutique: {', data.indexOf('const VERTICAL_SECTIONS')));
  ok(/nav: 'marge'.*i18n: 'sidebar\.restaurant\.marge'/.test(vs), 'la section Restauration porte « Marge réelle »');
  const subs = [...data.matchAll(/\n    (\w+): \{ base: 'restaurant',\n      header:[\s\S]*?\n      \],/g)];
  ok(subs.length === 6, 'six sous-métiers de la restauration ont leur propre liste');
  for (const m of subs) ok(/nav: 'marge'/.test(m[0]), `sous-métier ${m[1]} : « Marge réelle »`);
  const others = [...data.matchAll(/\n    (\w+): \{ base: '(?:boutique|spa|hotel)',[\s\S]*?\n    \] ?\}?,?/g)].map((m) => m[0]).join('\n');
  ok(!/nav: 'marge'/.test(others) && !/nav: 'marge'/.test(block('boutique')), 'ni boutique, ni bien-être, ni hôtel');
  const i18n = read('assets/i18n.js');
  ok((i18n.match(/'sidebar\.restaurant\.marge': '[^']+'/g) || []).length === 2, 'la clé de la barre latérale existe en EN et en AR');
}

console.log(`✓ marge-reelle-test : ${passed} vérifications`);
