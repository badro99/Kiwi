/* Tableau de bord › tuile KPI ouverte par un vrai commerce (assets/kpi-drill.js) :
 * le détail sur SES ventes, plus une explication générique.
 *   · buckets() : heure par heure sur une journée, jour par jour jusqu'à deux
 *     mois, mois par mois au-delà, sur la journée commerciale (coupure 5 h) ;
 *   · series() lit la même fonction que la tuile, donc les barres
 *     s'additionnent au chiffre affiché ; le panier d'un jour sans ticket est
 *     vide, pas zéro ;
 *   · contributors() : articles (MAD, ou quantité pour les tickets),
 *     encaisseurs, moyens de paiement ; remboursements et hors-période exclus ;
 *   · kpi-drill ne répond que pour une vraie session et une tuile couverte ;
 *   · handlers.js › kpi-detail le demande après les tiroirs rédigés de la démo ;
 *   · le module se charge par le dashboard-loader, pas par une balise du shell. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const { buckets, series, contributors, METRIC, T } = require('../assets/kpi-drill.js');
const src = fs.readFileSync(path.join(root, 'assets/kpi-drill.js'), 'utf8');
let n = 0;
const ok = (c, m) => { assert.ok(c, m); n++; console.log('  ✓ ' + m); };

const H = 3600000, D = 86400000;
/* business days start at 05:00 UTC in this fixture */
const day0 = Date.UTC(2026, 10, 1, 5);
const iso = (t) => new Date(t - 5 * H).toISOString().slice(0, 10);
const h = {
  businessDay: (t) => iso(t),
  dayBounds: (day) => { const f = Date.parse(day + 'T05:00:00Z'); return { from: f, to: f + D }; },
  shiftDay: (day, k) => new Date(Date.parse(day + 'T00:00:00Z') + k * D).toISOString().slice(0, 10),
};
const one = buckets(day0, day0 + D, h);
ok(one.unit === 'hour' && one.list.length === 24 && one.list[0].from === day0 && one.list[23].to === day0 + D, 'one business day: 24 hourly buckets from the 5 h cutoff');
const week = buckets(day0, day0 + 7 * D, h);
ok(week.unit === 'day' && week.list.length === 7 && week.list.map((b) => b.day).join() === '2026-11-01,2026-11-02,2026-11-03,2026-11-04,2026-11-05,2026-11-06,2026-11-07', 'seven days: one bucket per business day, named by its day');
const partial = buckets(day0 + 3 * H, day0 + 2 * D + 2 * H, h);
ok(partial.list[0].from === day0 + 3 * H && partial.list[partial.list.length - 1].to === day0 + 2 * D + 2 * H, 'a window cut mid-day keeps its own edges, nothing outside it is counted');
const year = buckets(Date.UTC(2026, 0, 1, 5), Date.UTC(2026, 11, 1, 5), h);
ok(year.unit === 'month' && year.list.length === 11 && year.list[0].month === '2026-01' && year.list[10].month === '2026-11', 'beyond two months: month by month');
ok(year.list[1].from === Date.UTC(2026, 1, 1, 5) && year.list[0].to === year.list[1].from, 'months join without a gap or overlap');
ok(buckets(10, 10, h).list.length === 0, 'an empty window draws nothing');

const sales = [
  { ts: day0 + 1 * H, amount: 130, method: 'cash', cashier: 'Salma', lines: [{ name: 'Tajine poulet', qty: 2, total: 130 }] },
  { ts: day0 + 2 * H, amount: 36, method: 'card', cashier: 'Youssef', lines: [{ n: 'Jus', q: 2, t: 36 }] },
  { ts: day0 + 2 * H + 5, amount: 65, method: 'card', cashier: 'Salma', lines: [{ name: 'Tajine poulet', qty: 1, total: 65 }] },
  { ts: day0 + 3 * H, amount: -40, kind: 'refund', cashier: 'Salma', lines: [{ name: 'Tajine poulet', qty: 1, total: 40 }] },
  { ts: day0 + 2 * D, amount: 999, method: 'cash', cashier: 'Imane', lines: [{ name: 'Hors période', qty: 1, total: 999 }] },
];
const stats = (a, b) => { let count = 0, revenue = 0; sales.forEach((s) => { if (s.ts >= a && s.ts < b && s.kind !== 'refund') { count++; revenue += s.amount; } }); return { count, revenue, collected: revenue }; };
const rev = series(one.list, 'revenue', stats);
ok(rev.reduce((t, r) => t + r.value, 0) === stats(day0, day0 + D).revenue && rev[1].value === 130 && rev[2].value === 101, 'bars come from the tile stats and add up to the tile figure (231 MAD)');
const basket = series(one.list, 'basket', stats);
ok(basket[2].value === 50.5 && basket[0].value === null, 'average basket per bucket; an hour without a ticket is empty, not 0');
ok(series(one.list, 'count', stats)[2].value === 2, 'tickets per bucket');

const c = contributors(sales, day0, day0 + D, 'revenue', (s) => s.method);
ok(c.tickets === 3 && c.items[0].name === 'Tajine poulet' && c.items[0].total === 195 && c.items[0].qty === 3 && c.items[1].name === 'Jus', 'items ranked by MAD, both line shapes read; the refund and the sale outside the period are left out');
ok(c.staff[0].name === 'Salma' && c.staff[0].total === 195 && c.staff[0].count === 2 && c.staff[1].name === 'Youssef', 'cashiers ranked by takings, with their ticket count');
ok(c.pay[0].key === 'cash' && Math.abs(c.pay[0].share - 130 / 231) < 1e-9 && Math.abs(c.pay.reduce((t, p) => t + p.share, 0) - 1) < 1e-9, 'payment shares add up to 100 %');
const cq = contributors([...sales, { ts: day0 + 4 * H, amount: 10, method: 'cash', lines: [{ name: 'Café', qty: 5, total: 10 }] }], day0, day0 + D, 'count', null);
ok(cq.items[0].name === 'Café' && cq.items[0].qty === 5, 'for tickets the items are ranked by quantity sold');

ok(Object.keys(METRIC).sort().join() === 'collected,panier,revPerDay,revenue,tx', 'covered tiles: net sales, revenue per day, collected, tickets, average basket');
ok(['fr', 'en', 'ar'].every((l) => Object.keys(T[l]).join() === Object.keys(T.fr).join()) && !JSON.stringify(T).includes('—') && !src.includes('—'), 'FR, EN and AR carry the same keys; no em dash');
ok(!/fetch\(|XMLHttpRequest|localStorage\.setItem/.test(src), 'reads only: no network call, nothing written');

function handlerFor(isReal) {
  const handlers = {};
  const ctx = { window: { Kiwi: { handlers }, KiwiEnv: { isReal: () => isReal } }, console };
  ctx.window.window = ctx.window; ctx.globalThis = ctx.window;
  vm.runInNewContext(src.replace(/typeof module !== 'undefined' && module\.exports/, 'false'), ctx);
  return handlers['kpi-drill'];
}
ok(handlerFor(false)({}, 'revenue') === null, 'demo session: kpi-drill answers null, the authored drawers keep their place');
ok(handlerFor(true)({}, 'marge') === null && handlerFor(true)({}, 'revenue') === null, 'real session: an uncovered tile, or a page without the date-range state, falls back to the generic drawer');

const hs = fs.readFileSync(path.join(root, 'assets/interactive/handlers.js'), 'utf8');
const at = hs.indexOf("'kpi-detail': (el, arg) => {");
const body = hs.slice(at, at + 2600);
ok(at > 0 && body.indexOf('if (authored)') < body.indexOf("handlers['kpi-drill']") && body.indexOf("handlers['kpi-drill']") < body.indexOf('Generic detail view') && /if \(real\) \{ const live = handlers\['kpi-drill'\] && handlers\['kpi-drill'\]\(el, arg\); if \(live\) return live; \}/.test(body), 'kpi-detail asks kpi-drill on real sessions, after the demo drawers and before the generic one');
const loader = fs.readFileSync(path.join(root, 'assets/pages/dashboard-loader.js'), 'utf8');
const shell = fs.readFileSync(path.join(root, 'dashboard.html'), 'utf8');
ok(/kpiDrill: \{ dependencies: \[\], scripts: \['assets\/kpi-drill\.js\?v=\d+'\] \}/.test(loader) && /load\('kpiDrill'\)/.test(loader) && !shell.includes('assets/kpi-drill.js'), 'loaded after page load by the dashboard loader, not a shell script tag');
console.log(`kpi-drill: ${n} passed`);
