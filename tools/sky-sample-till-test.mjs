/* The sample café closes its till every night (assets/sky/sample-week.js): what was counted is what the drawer
   should hold, give or take a few dirhams; today is still open; a real shop is lent nothing. */
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';

const read = (f) => readFileSync(new URL('../assets/' + f, import.meta.url), 'utf8'), day = (i) => new Date(Date.UTC(2026, 10, 1 + i)).toISOString().slice(0, 10), TODAY = 20;
function shop({ venue = 'cafeAtlas', real = false } = {}) {
  const heard = [], root = { lang: 'fr', dataset: {}, classList: { contains: () => true }, hasAttribute: () => true }, from = (d) => Date.parse(d + 'T05:00:00Z');
  const spent = [3, 4, 5].map((i) => ({ id: 'smp-' + i, date: day(i), amountCents: 210000, method: 'cash', supplier: 'Marché', createdAt: from(day(i)) + 36e5 }));
  const window = { KiwiEnv: { isReal: () => real }, KiwiVenue: { getVenue: () => venue, isCustom: () => false, subscribe() {} }, KiwiI18n: { getLang: () => 'fr' }, KiwiDayReport: { today: () => day(TODAY), dayBounds: (d) => ({ from: from(d), to: from(d) + 864e5 }) }, KiwiStore: { get: (k) => (k === 'expenses' ? { list: [...spent, { id: 'mine', date: day(3), amountCents: 100, method: 'cash' }] } : null), set() {}, subscribe() {} } };
  const at = from(day(TODAY)) + 9 * 36e5, env = { window, document: { readyState: 'loading', addEventListener() {}, documentElement: root }, localStorage: { getItem: () => null, setItem() {} }, addEventListener: (k, f) => { if (k === 'kiwi:sample') heard.push(f); }, setTimeout() {}, setInterval() {}, requestAnimationFrame() {}, console, Intl, Date: class extends Date { constructor(...a) { super(...(a.length ? a : [at])); } static now() { return at; } } };
  window.addEventListener = env.addEventListener; for (const f of ['demoClock.js', 'sky/sample-week.js']) vm.runInNewContext(read(f), env, { filename: f });
  return { clock: window.KiwiDemoClock, till: (d) => { let got = null; heard.forEach((f) => f({ detail: { page: 'day', day: d, take: (v) => { got = v; } } })); return got; } };
}
test('a past day is closed, counted, and adds up', () => {
  const s = shop(), gaps = new Set();
  for (let i = 1; i < TODAY; i++) {
    const t = s.till(day(i)), sold = s.clock.getDaySales(day(i)), cash = sold.filter((r) => r.method === 'cash').reduce((n, r) => n + r.amount, 0), out = t.cashMovements.reduce((n, m) => n + m.amount, 0), gap = t.countedCash - (t.openingFloat + cash - out);
    assert.ok(Math.abs(gap) <= 20, `${day(i)}: ${gap}`); gaps.add(gap); assert.ok(t.openedAt < sold[0].ts && t.closedAt > sold[sold.length - 1].ts, 'open before the first sale, closed after the last'); assert.ok(t.openedBy && t.closedBy);
    assert.equal(t.terminalCardTotal, sold.filter((r) => r.method === 'card').reduce((n, r) => n + r.amount, 0)); assert.equal(out, [3, 4, 5].includes(i) ? 2100 : 0, 'the cash purchases of that day, and only the sample ones');
  }
  assert.ok(gaps.has(0) && gaps.size > 1, 'right most nights, a few dirhams out on some');
});
test('today is open: a float, no count', () => { const t = shop().till(day(TODAY)); assert.equal(t.openingFloat, 1000); assert.equal(t.closedAt, undefined); assert.equal(t.countedCash, undefined); });
test('a real shop and the other samples are lent nothing', () => { assert.equal(shop({ real: true }).till(day(3)), null); assert.equal(shop({ venue: 'spaBahia' }).till(day(3)), null); });
