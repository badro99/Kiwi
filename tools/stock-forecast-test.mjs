/* Stock forecast (assets/stock/forecast.js): the 7-day forecast a real store
 * sees is computed from its own movement journal, weekday by weekday, with an
 * honest empty state when there is nothing to compute from. */
import catalogKit from './catalog-kit.cjs';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const src = fs.readFileSync('assets/stock/forecast.js', 'utf8');
const DAY = 86400000;
const keyOf = (ts) => new Date(ts - 5 * 3600000).toISOString().slice(0, 10); // 5 h business day
function load(over = {}) {
  let factory;
  const window = { KiwiStockInternal: { install: (_, f) => { factory = f; } } };
  // The module reads the clock through Date.now(); share this realm's Date so the
  // pinned clock below reaches it (a fresh vm context has its own Date, and the
  // test then forecast from the real date: red from 3 Dec on).
  vm.runInNewContext(src, { window, Date });
  const S = {
    esc: (s) => String(s), fmtMad: (n) => Math.round(n) + ' MAD', fmtUnit: (q, u) => `${q} ${u}`,
    getInv: () => [], getSup: () => [], currentStockFor: (it) => it.currentStock, itemHistory: () => [],
    stockBusinessDate: keyOf, svg: () => '', theoreticalUsageFor: () => 0, lang: () => 'fr', kit: () => catalogKit(), ...over,
  };
  return factory(S);
}
let pass = 0;
const ok = (name, fn) => { fn(); pass += 1; console.log('  ✓ ' + name); };

// Wednesday 2 Dec 2026, 14:00 UTC.
const now = Date.UTC(2026, 11, 2, 14);
const sale = (daysAgo, qty, reason = 'sale') => ({ reason, qty: -qty, occurredTs: now - daysAgo * DAY });
// 28 days of history: Saturdays sell 10, other days 2.
const weekly = [];
for (let d = 1; d <= 28; d += 1) {
  const wd = new Date(keyOf(now - d * DAY) + 'T12:00:00Z').getUTCDay();
  weekly.push(sale(d, wd === 6 ? 10 : 2));
}

ok('weekday method follows the busy day', () => {
  const F = load();
  const fc = F.forecastUse(weekly, now);
  assert.equal(fc.method, 'weekday');
  assert.equal(fc.daily.length, 7);
  const sat = fc.daily.find((d) => new Date(d.k + 'T12:00:00Z').getUTCDay() === 6);
  const wed = fc.daily[0];
  assert.ok(Math.abs(sat.use - 10) < 1e-9, 'Saturday forecast is the Saturday average: ' + sat.use);
  assert.ok(Math.abs(wed.use - 2) < 1e-9, 'Wednesday forecast is the Wednesday average: ' + wed.use);
});

ok('a few days of journal fall back to the plain average', () => {
  const F = load();
  const fc = F.forecastUse([sale(1, 3), sale(2, 5), sale(3, 4), { reason: 'receipt', qty: 40, occurredTs: now - 3 * DAY }], now);
  assert.equal(fc.method, 'avg');
  assert.equal(fc.observed, 3);
  assert.ok(Math.abs(fc.daily[0].use - 4) < 1e-9);
});

ok('sale reversals and returns give stock back; receipts and transfers are not use', () => {
  const F = load();
  const { byDay } = F.dailyUse([sale(1, 6), { reason: 'sale-reversal', qty: 2, occurredTs: now - DAY }, { reason: 'transfer-out', qty: -50, occurredTs: now - DAY }, { reason: 'receipt', qty: 30, occurredTs: now - DAY }]);
  assert.equal([...byDay.values()][0], 4);
});

ok('no journal uses recipe usage, nothing at all gives no forecast', () => {
  const F = load();
  assert.equal(F.forecastUse([], now, { recipeWeek: 14 }).method, 'recipe');
  assert.equal(F.forecastUse([], now, { recipeWeek: 14 }).daily[0].use, 2);
  assert.equal(F.forecastUse([], now), null);
});

ok('shortfall day, order-by day and quantity to par', () => {
  const F = load();
  const fc = F.forecastUse(weekly, now); // Wed 2, Thu 2, Fri 2, Sat 10 ...
  const plan = F.planItem({ id: 'm', name: 'Menthe', unit: 'botte', currentStock: 15, reorderLevel: 3, parLevel: 30, costPerUnit: 3 }, fc, 2);
  assert.equal(plan.hit, 3, 'falls to the reorder level on Saturday (15-2-2-2-10 = -1)');
  assert.equal(plan.orderBy, 1, 'two lead days earlier');
  // A week is 6 × 2 + 10 = 22, so 22/7 a day; par 30 + two lead days of use − 15 in stock = 21.3, rounded up.
  assert.equal(plan.qty, 22);
  assert.equal(plan.cost, plan.qty * 3);
  const safe = F.planItem({ id: 's', name: 'Sel', unit: 'kg', currentStock: 500, reorderLevel: 3 }, fc, 2);
  assert.equal(safe.hit, -1); assert.equal(safe.qty, 0);
});

ok('weight units order in half steps, counted units in whole ones', () => {
  const F = load();
  const fc = { method: 'avg', observed: 5, daily: Array.from({ length: 7 }, (_, i) => ({ k: 'd' + i, wd: i, use: 1.13 })) };
  const kg = F.planItem({ id: 'a', unit: 'kg', currentStock: 2, reorderLevel: 1 }, fc, 0);
  assert.equal(kg.qty * 2, Math.round(kg.qty * 2));
  const u = F.planItem({ id: 'b', unit: 'unité', currentStock: 2, reorderLevel: 1 }, fc, 0);
  assert.equal(u.qty, Math.round(u.qty));
});

ok('Moroccan numbers become wa.me numbers', () => {
  const F = load();
  assert.equal(F.waPhone('06 12 34 56 78'), '212612345678');
  assert.equal(F.waPhone('+212 6 12 34 56 78'), '212612345678');
  assert.equal(F.waPhone('0033 6 12 34 56 78'), '33612345678');
  assert.equal(F.waPhone(''), '');
});

ok('the real tab shows shortfalls and a per-supplier WhatsApp order', () => {
  const inv = [
    { id: 'm', name: 'Menthe', unit: 'botte', currentStock: 15, reorderLevel: 3, parLevel: 30, costPerUnit: 3, supplier: 'Marché Inezgane' },
    { id: 's', name: 'Sel', unit: 'kg', currentStock: 500, reorderLevel: 3 },
    { id: 'x', name: 'Jamais vendu', unit: 'kg', currentStock: 4 },
  ];
  const F = load({
    getInv: () => inv,
    getSup: () => [{ id: 'sup1', name: 'Marché Inezgane', contact: '0612345678', deliverySchedule: '2 j' }],
    itemHistory: (it) => (it.id === 'x' ? [] : weekly),
  });
  const realNow = Date.now;
  Date.now = () => now;
  try {
    const html = F.renderReal();
    assert.match(html, /Menthe · rupture prévue samedi/);
    assert.match(html, /1 article tient la semaine/);
    assert.ok(!html.includes('Jamais vendu'), 'an item with no journal and no recipe gets no invented forecast');
    assert.match(html, /https:\/\/wa\.me\/212612345678\?text=/);
    assert.ok(decodeURIComponent(html.match(/text=([^"]+)/)[1]).includes('- Menthe :'));
  } finally { Date.now = realNow; }
});

ok('no history anywhere gives the honest empty state in three languages', () => {
  for (const [l, re] of [['fr', /Pas encore assez/], ['en', /Not enough history/], ['ar', /لا يوجد سجل/]]) {
    const F = load({ getInv: () => [{ id: 'x', name: 'X', unit: 'kg', currentStock: 1 }], lang: () => l });
    assert.match(F.renderReal(), re);
  }
});

console.log(`stock-forecast: ${pass} passed`);
