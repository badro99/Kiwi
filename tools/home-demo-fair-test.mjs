#!/usr/bin/env node
// The sample shop's comparisons are fair (31 Dec 2026). A period that is still going on stops at this
// instant, so the period before it stops at the same instant of its own last day: seven days that end at
// 14:05 were weighed against seven whole days (« 7 % de moins », every afternoon), and on 1 January the
// quarter and the year against a whole first day (« 57 % de moins »). The home page
// (assets/daterange/ledger.js) and Rapports (assets/pages-pro/reports-demo-tickets.js) are run here on
// the same tickets, against a count of our own, and give the same « before ».
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const file = (f) => fs.readFileSync(new URL('../assets/' + f, import.meta.url), 'utf8');
const D = 864e5, add = (d, n) => new Date(Date.parse(d + 'T00:00:00Z') + n * D).toISOString().slice(0, 10), from = (d) => Date.parse(d + 'T05:00:00Z');
function world(shop, now, today) {
  const window = { Kiwi: { toast() {}, handlers: {} }, KiwiEnv: { isReal: () => false }, KiwiVenue: { getVenue: () => shop, isCustom: () => false }, KiwiI18n: { getLang: () => 'fr' },
    KiwiDayReport: { today: () => today, shiftDay: add, dayBounds: (d) => ({ from: from(d), to: from(d) + D }), hourOf: (t) => new Date(t).getUTCHours() } };
  class Now extends Date { constructor(...a) { if (a.length) super(...a); else super(now); } static now() { return now; } }
  const box = vm.createContext({ window, CustomEvent: class { constructor(type, o) { Object.assign(this, { type }, o); } }, document: { readyState: 'loading', addEventListener() {}, createElement: () => ({ style: {} }), head: { append() {}, appendChild() {} }, documentElement: { lang: 'fr' } }, localStorage: { getItem: () => null }, setTimeout() {}, setInterval() {}, requestAnimationFrame() {}, console, Date: Now, Intl, URLSearchParams });
  window.addEventListener = () => {}; window.dispatchEvent = () => true;
  for (const f of ['demoClock.js', 'charges-engine.js', 'pages-pro/reports-views.js', 'pages-pro/reports-kitchen.js', 'pages-pro/reports-demo-tickets.js', 'pages-pro/reports-demo.js']) vm.runInContext(file(f), box, { filename: f });
  /* the home page's own sums, taken from the shipped file */
  const s = file('daterange/ledger.js'), a = s.indexOf('const soldOn ='), z = s.indexOf('function demoPreviousAt('); assert.ok(a > 0 && z > a, 'the sums of the sample are where they were');
  const T = { heroDataByVenue: {}, goalByVenue: {}, kpiByVenue: {}, revChartByVenue: {}, mixByVenue: {} };
  box.__state = { ...T, RANGE_DAYS: {}, REAL_MIX: [], getLang: () => 'fr', frInt: (n) => String(Math.round(n)), dateToIso: (d) => d, tenderAmounts: () => [], ledgerSum: (L) => L.reduce((n, r) => n + Math.round(r.amount * 100), 0) / 100 };
  const project = vm.runInContext(`(() => { ${s.slice(a, z)}\n return demoLedgerProjection; })()`, box);
  window.KiwiDemoClock.getSimState = () => ({});
  return { w: window, chart: (range) => project(T.revChartByVenue, range, { legendPrimary: 'a', legendCompare: 'b' }), figures: (range) => project(T.kpiByVenue, range, { tx: {}, panier: {} }) };
}
let checks = 0;
for (const [shop, at, today] of [['cafeAtlas', '2027-01-01T14:05:00Z', '2027-01-01'], ['cafeAtlas', '2026-12-31T00:20:00Z', '2026-12-30'], ['maisonMansour', '2027-01-01T14:05:00Z', '2027-01-01'], ['spaBahia', '2027-04-01T11:00:00Z', '2027-04-01']]) {
  const now = Date.parse(at), W = world(shop, now, today), C = W.w.KiwiDemoClock, gone = now - from(today), why = [shop, at].join(' ');
  /* our own count: the days of a period, its last one up to the hour it is */
  const count = (first, days, cut) => { let c = 0, n = 0; for (let i = 0; i < days; i++) { const d = add(first, i); for (const r of C.ledger(d, shop)) if (i < days - 1 || !cut || r.ts <= from(d) + gone) { c += Math.round(r.amount * 100); n++; } } return { c, n }; };
  const report = (preset) => W.w.KiwiReportDemo.build({ report: 'summary', preset, site: shop, anchor: shop, offset: 0, csv: true }, now);
  for (const [range, days] of [['septJours', 7], ['trenteJours', 30]]) {
    const is = count(add(today, 1 - days), days, true), was = count(add(today, 1 - 2 * days), days, true), whole = count(add(today, 1 - 2 * days), days, false), g = W.chart(range), R = report(range), f = W.figures(range);
    assert.ok(was.c < whole.c, why + ': there is something to cut'); assert.equal(Math.round(g.total * 100), is.c, `${why} ${range}: the period`);
    assert.equal(g.revPrev.reduce((n, v) => n + Math.round(v * 100), 0), was.c, `${why} ${range}: the home page, before, up to the same hour`); assert.equal(R.totals.prev.net, was.c, `${why} ${range}: Rapports says the same`);
    assert.equal(R.totals.prev.tickets, was.n); assert.equal(f.tx.delta, Math.round((is.n - was.n) / was.n * 1000) / 10, `${why} ${range}: the orders are compared the same way`); checks += 6;
  }
  for (const [preset, first, before] of [['trimestre', today.slice(0, 5) + { '12': '10', '01': '01', '04': '04' }[today.slice(5, 7)] + '-01', { '2026-12-30': '2026-07-01', '2027-01-01': '2026-10-01', '2027-04-01': '2027-01-01' }[today]], ['annee', today.slice(0, 4) + '-01-01', +today.slice(0, 4) - 1 + '-01-01']]) {
    const days = Math.round((Date.parse(today) - Date.parse(first)) / D) + 1; assert.equal(report(preset).totals.prev.net, count(before, days, true).c, `${why} ${preset}: the same days before, up to the same hour`); checks++;
  }
  /* what is over is compared whole */
  assert.equal(report('hier').totals.prev.net, count(add(today, -2), 1, false).c, why + ': yesterday against a whole day'); checks++;
}
/* a period astride two years names both */
{
  const say = world('cafeAtlas', Date.parse('2027-01-01T14:05:00Z'), '2027-01-01').w.KiwiReportViews.rangeTxt, plain = (t) => t.replace(/\s/g, ' ');
  assert.equal(plain(say({ fromDay: '2026-12-26', toDay: '2027-01-01', days: 7 })), '26 déc. 2026 – 1er janv. 2027'); assert.equal(plain(say({ fromDay: '2026-12-19', toDay: '2026-12-25', days: 7 })), '19 déc. – 25 déc. 2026'); checks += 2;
}
assert.equal(checks, 62);
console.log(`✓ home-demo-fair · ${checks} checks`);
