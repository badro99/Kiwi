import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';

const day = 86400000, start = Date.UTC(2026, 0, 1);
const edges = Array.from({ length: 31 }, (_, i) => start + i * day);
function shop(sales, refunds = [], extra = {}) {
  const events = {}, document = { documentElement: { lang: 'fr', getAttribute: () => 'MA' },
    addEventListener(k, f) { events[k] = f; }, dispatchEvent(e) { events[e.type]?.(); } };
  const window = {
    KiwiVenue: { getVenue: () => 'shop', getVenueType: () => 'boutique' }, KiwiEnv: { isReal: () => true },
    KiwiTrades: { channels: () => ['counter', 'cheque', 'delivery'].map((id) => ({ id, label: id })), base: (s) => s },
    KiwiSales: { list: () => sales }, KiwiRefunds: { list: () => refunds },
    KiwiDateRange: { bounds: () => [start, edges.at(-1)] }, ...extra
  };
  const env = { window, document, CustomEvent, Event, performance };
  for (const file of ['channel-sales', 'sky/channels']) vm.runInNewContext(readFileSync(new URL('../assets/' + file + '.js', import.meta.url), 'utf8'), env, { filename: file });
  return { c: window.KiwiHomeChannels, window, ready: () => document.dispatchEvent(new Event('kiwi:history-ready')) };
}
const amount = (c, id = 'counter') => c.read().list.find((x) => x.id === id)?.amount;
test('12 partial history retries, then readiness also invalidates a completed result', () => {
  let n = 0;
  const { c, ready } = shop([], [], { KiwiSalesHistory: { channels() { return ++n === 1 ? { partial: true } : { amounts: { counter: n } }; } } });
  assert.equal(c.read().known, false);
  assert.equal(amount(c), 2); assert.equal(amount(c), 2);
  ready(); assert.equal(amount(c), 3);
});
test('12 raw historical receipts and refunds back both the chips and the bars', async () => {
  const { c } = shop([], [], { KiwiSalesReconcile: { coverage: () => edges.at(-1) },
    KiwiSalesWindow: { fetchRaw: async () => [{ ts: start, amountCents: 1020, channel: 'counter' }, { ts: start + day, amountCents: -150, channel: 'counter' }] } });
  assert.equal(c.read().known, false); await new Promise(setImmediate);
  assert.equal(amount(c), 8.70); assert.deepEqual([...c.slice('counter', edges)].slice(0, 2), [10.20, -1.50]);
});
test('9 refunds debit the original channel in their own interval even across periods', () => {
  const { c } = shop([{ ts: start - 1, amount: 40, channel: 'counter', id: 'coffee' }], [{ ts: start, amount: 20.25, saleId: 'coffee' }]);
  assert.equal(c.slice('counter', edges)[0], -20.25);
  assert.equal(amount(c), -20.25);
});
test('17 chips, channels, rolling comparisons and repaints share one index per ledger', () => {
  let reads = 0;
  const sales = Object.freeze(Array.from({ length: 40000 }, (_, i) => ({ get ts() { reads++; return start + i; }, amount: .01, channel: 'counter' })));
  const refunds = Object.freeze([{ get ts() { reads++; return start + 500; }, amount: 1, channel: 'counter' }]);
  const { c, window } = shop(sales, refunds);
  const old = edges.map((x) => x - 30 * day);
  function paint(i) { c.read(); c.slice('counter', edges); c.slice('delivery', old); c.slice('counter', [old[0], old[1] + i]); }
  paint(0); const count = reads;
  assert.ok(count <= 2 * sales.length + 10, 'bounded visits for 30 days');
  paint(1); paint(2); assert.equal(reads, count);
  assert.equal(amount(c), 399);
  window.KiwiRefunds.list = () => [];
  assert.equal(c.slice('counter', edges)[0], 400);
  const next = Object.freeze([{ ts: start, amount: 4, channel: 'counter' }]);
  window.KiwiSales.list = () => next; assert.equal(amount(c), 4);
});
test('17 split tenders, delivery receipts, half-open edges and unknown channels', () => {
  const { c } = shop([
    { ts: start, amount: 10, channel: 'counter', paymentParts: [{ method: 'cheque', amountCents: 130 }] },
    { ts: start + day, amount: 0, paymentParts: [{ method: 'delivery', amountCents: 500 }] },
    { ts: start + day, amount: 5, channel: 'delivery', label: 'Livraison reçue · Café' },
    { ts: start + day, amount: 3 }, { ts: edges.at(-1), channel: 'counter', amount: 12 }
  ]);
  assert.equal(amount(c), 8.7); assert.equal(amount(c, 'cheque'), 1.3);
  assert.deepEqual([...c.slice('delivery', edges)].slice(0, 2), [0, 5]); assert.equal(c.read().total, 18);
});
test('17 Home can build the ledger over multiple frames without publishing a prefix', () => {
  let visits = 0;
  const sales = Object.freeze(Array.from({ length: 40000 }, () => ({ get ts() { visits++; return start; }, amount: .01, channel: 'counter' })));
  const { c } = shop(sales);
  let split = c.read(0);
  assert.ok(split.busy && !split.known && !split.list.length);
  assert.ok(visits > 0 && visits < sales.length);
  for (let i = 0; i < 1000 && split.busy; i++) split = c.read(1);
  assert.equal(split.total, 400); assert.equal(visits, sales.length);
});
test('17 a refund update leaves the sales index intact', () => {
  let visits = 0;
  const { c, window } = shop([{ get ts() { visits++; return start; }, saleId: 'tea', amount: 25, channel: 'counter' }]);
  assert.equal(amount(c), 25); const count = visits;
  const back = [{ ts: start + 1, saleId: 'tea', amount: 8 }];
  window.KiwiRefunds.list = () => back;
  assert.equal(amount(c), 17); assert.equal(visits, count);
});
test('9 and 12 a local refund follows a historical sale across the coverage boundary', async () => {
  const { c } = shop([], [{ ts: start + day, amount: 3.11, saleId: 'tea' }], {
    KiwiSalesReconcile: { coverage: () => start + day },
    KiwiSalesWindow: { fetchRaw: async () => [{ id: 'tea', ts: start, amountCents: 500, channel: 'counter' }] }
  });
  assert.equal(c.read().known, false); await new Promise(setImmediate);
  assert.equal(amount(c), 1.89);
  assert.deepEqual([...c.slice('counter', edges)].slice(0, 2), [5, -3.11]);
});
test('12 a failed history window is retried when another reader signals readiness', async () => {
  let n = 0;
  const { c, ready } = shop([], [], { KiwiSalesReconcile: { coverage: () => edges.at(-1) },
    KiwiSalesWindow: { fetchRaw: async () => ++n === 1 ? null : [{ ts: start, amountCents: 105, channel: 'counter' }] } });
  assert.equal(c.read().known, false); await new Promise(setImmediate);
  ready(); c.read(); await new Promise(setImmediate);
  assert.equal(amount(c), 1.05);
});
