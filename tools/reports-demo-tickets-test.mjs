#!/usr/bin/env node
// The sample shop's reports (assets/pages-pro/reports-demo-tickets.js) are sums of the same tickets as
// the home page (assets/demoClock.js). Run here, not read: in seven periods, three shops and three
// languages, the products, the families, the team, the payments, the channels, the hours, the VAT and
// the days of a period each add up to its net sales, and that net is the sum of the tickets. Today
// stops at this instant and is compared with yesterday at this same instant. A real shop gets nothing.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const file = (f) => fs.readFileSync(new URL('../assets/' + f, import.meta.url), 'utf8');
const NOW = Date.parse('2026-12-29T14:30:00Z'), today = '2026-12-29', add = (d, n) => new Date(Date.parse(d + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10);
function world(shop, { lang = 'fr', real = false } = {}) {
  const from = (d) => Date.parse(d + 'T05:00:00Z');
  const window = { Kiwi: { toast() {}, handlers: {} }, KiwiEnv: { isReal: () => real }, KiwiVenue: { getVenue: () => shop, isCustom: () => false }, KiwiI18n: { getLang: () => lang },
    KiwiDayReport: { today: () => today, dayBounds: (d) => ({ from: from(d), to: from(d) + 864e5 }), hourOf: (t) => new Date(t).getUTCHours() } };
  class Now extends Date { static now() { return NOW; } }
  const box = vm.createContext({ window, document: { readyState: 'loading', addEventListener() {}, createElement: () => ({ style: {} }), head: { append() {}, appendChild() {} }, getElementById: () => null, documentElement: { lang } }, localStorage: { getItem: () => null }, setTimeout() {}, setInterval() {}, requestAnimationFrame() {}, performance, console, Date: Now, Intl });
  for (const f of ['demoClock.js', 'charges-engine.js', 'pages-pro/reports-views.js', 'pages-pro/reports-kitchen.js', 'pages-pro/reports-demo-tickets.js', 'pages-pro/reports-demo.js']) vm.runInContext(file(f), box, { filename: f });
  return window;
}
const sum = (L, k) => L.reduce((n, r) => n + r[k], 0), same = (a, b, why) => assert.equal(a, b, why);
let checks = 0;
for (const shop of ['cafeAtlas', 'maisonMansour', 'spaBahia']) for (const lang of ['fr', 'en', 'ar']) {
  const w = world(shop, { lang }), build = (report, preset) => w.KiwiReportDemo.build({ report, preset, site: shop, anchor: shop, offset: 0, csv: true }, NOW);
  for (const preset of ['aujourdhui', 'hier', 'septJours', 'trenteJours', 'moisDernier', 'trimestre', ...(lang === 'fr' ? ['annee'] : [])]) {
    const at = [shop, lang, preset].join(' '), S = build('summary', preset), net = S.totals.cur.net;
    let books = 0; for (let d = S.period.fromDay; d <= S.period.toDay; d = add(d, 1)) books += w.KiwiDemoClock.ledger(d, shop).filter((r) => r.ts <= NOW).reduce((n, r) => n + Math.round(r.amount * 100), 0);
    same(net, books, at + ': the net is the sum of the tickets'); same(sum(S.series, 'net'), net, at + ': the days'); if (S.hourly) same(sum(S.hourly, 'net'), net, at + ': the hours');
    same(sum(build('products', preset).rows, 'net'), net, at + ': the products'); same(sum(build('categories', preset).rows, 'net'), net, at + ': the families'); same(sum(build('staff', preset).rows, 'sales'), net, at + ': the team');
    for (const k of ['payments', 'channels']) { const R = build(k, preset).rows; same(sum(R, 'cents'), net, at + ': ' + k); same(sum(R, 'count'), S.totals.cur.tickets, at + ': ' + k + ', the count'); }
    const H = build('heatmap', preset); same(H.grid.flat().reduce((a, b) => a + b, 0), net, at + ': the week'); const v = build('vat', preset).totals; same(v.ttc, net, at + ': the VAT'); same(v.ht + v.vat, v.ttc);
    const sites = build('sites', preset); same(sites.rows.find((r) => r.merchant === shop).cur.net, net, at + ': side by side'); same(sum(sites.rows.map((r) => r.cur), 'net'), sites.totals.cur.net);
    assert.ok(S.totals.cur.marginPct > 40 && S.totals.cur.marginPct < 95 && S.headline[lang], at); checks += 14;
  }
  const S = build('summary', 'aujourdhui'), y = w.KiwiDemoClock.ledger(add(today, -1), shop).filter((r) => r.ts <= NOW - 864e5).reduce((n, r) => n + Math.round(r.amount * 100), 0); same(S.totals.prev.net, y, shop + ': yesterday at this same instant');
  for (const k of ['margin', 'customers', 'kitchen']) assert.ok(build(k, 'septJours').headline, shop + ' ' + k); checks += 4;
}
assert.equal(world('cafeAtlas', { real: true }).KiwiDemoClock.ledger(today, 'cafeAtlas').length, 0, 'a real shop never sees a sample ticket');
console.log(`✓ reports-demo-tickets · ${checks} checks`);
