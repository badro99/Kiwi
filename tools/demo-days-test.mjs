#!/usr/bin/env node
// The sample shops (assets/demoClock.js), run and not read: fourteen past days of each. A ticket is the
// sum of its lines, a day is never the same as the day before (« vs hier » is never a flat 0 %), a past
// day keeps its figures, every line has its family and its VAT rate, and a real shop gets nothing.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const code = fs.readFileSync(new URL('../assets/demoClock.js', import.meta.url), 'utf8');
const day = (i) => new Date(Date.UTC(2026, 10, 1 + i)).toISOString().slice(0, 10);
function clock(shop, { lang = 'fr', real = false } = {}) {
  const at = (d) => Date.parse(d + 'T04:00:00Z');
  const window = { KiwiEnv: { isReal: () => real }, KiwiVenue: { getVenue: () => shop, isCustom: () => false }, KiwiI18n: { getLang: () => lang }, KiwiDayReport: { today: () => day(20), dayBounds: (d) => ({ from: at(d), to: at(d) + 864e5 }) } };
  vm.runInNewContext(code, { window, document: { readyState: 'loading', addEventListener() {}, documentElement: { lang } }, localStorage: { getItem: () => null }, setTimeout() {}, setInterval() {}, requestAnimationFrame() {}, console });
  return window.KiwiDemoClock;
}
const days = (c) => Array.from({ length: 14 }, (_, i) => c.getDaySales(day(i))), sum = (L) => L.reduce((n, r) => n + r.amount, 0);
for (const [shop, rate] of [['cafeAtlas', 10], ['maisonMansour', 20], ['spaBahia', 20]]) {
  const D = days(clock(shop)), T = D.map(sum);
  D.flat().forEach((r) => { assert.equal(r.amount, r.lines.reduce((n, l) => n + l.total, 0), 'a ticket is the sum of its lines'); r.lines.forEach((l) => { assert.equal(l.total, l.price * l.qty); assert.equal(l.taxRate, rate); assert.ok(l.cat && l.cat !== 'demo', 'every article has its family'); }); });
  T.forEach((v, i) => assert.ok(v > 0 && v !== T[i - 1], shop + ': two days running are never the same'));
  assert.deepEqual(days(clock(shop)).map(sum), T, shop + ': a past day keeps its figures');
  for (const lang of ['en', 'ar']) assert.deepEqual(days(clock(shop, { lang })).map(sum), T, shop + ': the language never changes an amount');
  assert.equal(clock(shop, { real: true }).getDaySales(day(3)).length, 0, 'a real shop never sees a sample sale');
}
console.log('✓ demo-days · three shops, fourteen days, three languages');
