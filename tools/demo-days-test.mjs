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
  /* who only adds them up reads the same tickets, where they are */
  const c = clock(shop); for (let i = 0; i < 14; i++) assert.equal(JSON.stringify(c.peek(day(i))), JSON.stringify(c.getDaySales(day(i))), shop + ': the same tickets, read or copied');
  assert.equal(c.peek(day(3)), c.peek(day(3))); assert.notEqual(c.getDaySales(day(3))[0], c.getDaySales(day(3))[0]); assert.equal(clock(shop, { real: true }).peek(day(3)).length, 0);
}
/* The café is one team: whoever takes a sale is on the planning at that hour, and each seller of the planning sells. */
{
  const c = clock('cafeAtlas'), rota = c.rota('cafeAtlas'), sold = new Set(), T = days(c).flat();
  assert.equal(rota.length, 5); assert.equal(clock('spaBahia').rota('spaBahia').length, 0);
  T.forEach((r) => { const h = (new Date(r.ts).getUTCHours() + (new Date(r.ts).getUTCHours() < 5 ? 24 : 0)) % 48, who = rota.find((x) => x[0] === r.staff); assert.ok(who, r.staff + ' is on the planning'); if (h < 24) assert.ok(h + 1 >= who[1] && h <= who[2], `${r.staff} sells at ${h}`); sold.add(r.staff); });
  assert.equal(sold.size, 5); assert.deepEqual([...new Set(T.map((r) => r.channel))].sort(), [...c.ways('cafeAtlas')].sort(), 'a sale comes by a way the home names');
  /* two whole days asked by their moments are those two days, no more */
  const at = (i) => Date.parse(day(i) + 'T05:00:00Z'), two = c.between(at(3), at(5)); assert.ok(two.length > 100); assert.equal(two.length, new Set(two.map((r) => r.id)).size); assert.ok(two.every((r) => r.ts >= at(3) && r.ts < at(5)));
  const some = c.between(at(3) + 9 * 36e5, at(5) + 3 * 36e5); assert.equal(some.map((r) => r.id).sort().join(), T.filter((r) => r.ts >= at(3) + 9 * 36e5 && r.ts < at(5) + 3 * 36e5).map((r) => r.id).sort().join(), 'from one hour to another, days apart');
}
console.log('✓ demo-days · three shops, fourteen days, three languages');
