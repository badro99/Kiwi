import test from 'node:test';
import assert from 'node:assert/strict';
import { sky } from './sky-model-vm.mjs';

const day = 864e5, start = Date.UTC(2025, 0, 1, 5);
const sale = (id, amount = 100, ts = start + 1200) => ({ saleId: id, amount, ts, method: 'cash', label: 'Tea', lines: [] });
function orders({ rows = [sale('older'), sale('newer', 100, start + 2100)], days = 1, ...opts } = {}) {
  const b = sky('orders', opts), { w, document, host } = b, page = w.KiwiSkyPages.transactions;
  let sums = 0;
  w.KiwiDateRange.bounds = () => [start, start + days * day];
  w.KiwiDayReport = { businessDay: t => Math.floor((t - start) / day), dayBounds: d => ({ from: start + d * day }), shiftDay: d => d + 1 };
  w.Kiwi.saleSheet = { words: () => ({}), cancellable: () => true, tell: () => '', facts: s => ({ total: Math.round(Math.abs(s.amount) * 100), items: [], parts: [], status: 'paid' }) };
  const amountOf = (s, p) => p.length && s.split ? s.split[p[0]] : s.amount;
  function refresh(next = rows) {
    const { detail } = document.fire('kiwi-orders-ask', { detail: {} });
    detail.take({ rows: next, whole: true, events: [], zone: 'UTC', refundedOf: new Map(), labels: {}, clientOf: () => '', keysOf: s => [s.method],
      methods: ['cash', 'card'].map(id => ({ id, label: id })), hit: (s, p) => !!s.split || p.includes(s.method), amountOf,
      sums(L, p) { sums++; const total = L.reduce((n, s) => n + Math.round(amountOf(s, p) * 100), 0) / 100; return { total, collected: total, count: L.length }; } });
  }
  w.Kiwi.handlers['nav-transactions'] = refresh; page.mount(host); page.enter();
  return Object.assign(b, { page, refresh, sums: () => sums });
}

test('1 · identifier wins over a minute collision, unknown identifiers never fall back', () => {
  const b = orders({ rows: [{ ...sale('older'), cursor: 'first' }, sale('newer', -100, start + 2200), sale('delivery', 0)] });
  const ask = x => { b.page.ask(x); b.tick(); return b.page.state.sel?.s.saleId; };
  assert.equal(ask({ id: 'first', at: '05:00|100' }), 'older');
  assert.equal(ask({ id: 'missing', at: '05:00|100' }), 'older');
  assert.equal(ask({ id: 'delivery', at: '05:00|30' }), 'delivery');
  assert.equal(ask({ id: 'older' }), 'older');
  assert.equal(ask({ at: '05:00|100' }), 'newer');
});
test('2 · identical seven-day refresh keeps the day index for search', () => {
  const b = orders({ days: 7 }); b.refresh(); b.page.ask({ q: 'tea' });
  assert.equal(b.page.state.M.days.length, 7);
});
test('6 · paints bars without roundRect', () => {
  const b = orders({ rounded: false }); b.frame(); assert.ok(b.bars);
});
test('7 · leaving and reentering invalidates a delayed choice', () => {
  const b = orders({ width: 390, reduce: false }); b.page.ask({ ts: start + 1200, v: 100 }); b.page.leave(); b.page.enter(); b.tick();
  assert.ok(!b.page.state.sel && !b.root.classList.contains('sk-lift'));
});
for (const days of [1, 7]) test('11 · split cash agrees across figures, group and ribbon over ' + days + ' day(s)', () => {
  const b = orders({ days, rows: [{ ...sale('split'), split: { cash: 40, card: 60 } }, sale('return', -2.31, start + 430000)] });
  b.page.ask({ pay: 'cash' });
  assert.equal(b.get('.op-figs b').textContent, '37.69');
  assert.equal(b.page.state.T[0].v, 37.69);
  b.get('canvas').fire('pointermove', { pointerType: 'mouse', clientX: 0 });
  assert.match(b.get('.op-tip').innerHTML, days === 1 ? /40 MAD/ : /37\.69 MAD/);
  assert.equal(b.page.state.L.at(-1).v, 100);
});
test('13 · confirmation survives two updates and reconciles the latest on Keep', () => {
  const b = orders(); b.get('[data-do=cancel]').fire('click');
  const keep = b.get('[data-do=keep]'); assert.ok(keep && b.document.activeElement === keep);
  b.refresh([sale('newer'), sale('third')]); b.refresh([sale('newer', 80), sale('fourth'), sale('fifth')]);
  assert.ok(keep.isConnected && b.document.activeElement === keep); keep.fire('click');
  assert.equal(b.page.state.sel.v, 80); assert.equal(b.page.state.L.length, 3);
  assert.ok(!b.get('.op-paper').classList.contains('asks'));
});
test('16 · reduced motion has no spring or stagger', () => {
  const b = orders(); assert.equal(b.frames.size, 0); assert.equal(b.paints, 1);
});
test('16 · dense ribbon work is bounded by pixels and exact scrubbing still picks adjacent receipts', () => {
  const rows = Array.from({ length: 40000 }, (_, i) => sale(i + 1, 1, start + i * 1000));
  const b = orders({ rows, reduce: false }), c = b.get('canvas'), before = b.bars; b.frame();
  assert.ok(b.bars - before <= 320);
  c.fire('pointerdown', { clientX: 320 * 9 / 68400 }); c.fire('pointerup');
  assert.equal(b.page.state.sel.s.saleId, 10);
});
test('16 · exit stops observers, pending search and frames', () => {
  const b = orders({ reduce: false }); b.get('input').fire('input'); b.page.leave();
  const paints = b.paints; b.observers.filter(o => o.n).forEach(o => o.fn()); b.frame(); b.tick();
  assert.equal(b.paints, paints); assert.ok(!b.observers.some(o => o.n));
});
test('16 · repeated filters reuse totals and groups', () => {
  const b = orders(); b.page.ask({ q: 'tea' }); const sums = b.sums(), group = b.page.state.T[0];
  b.page.ask({ q: 'tea' }); assert.equal(b.sums(), sums); assert.ok(b.page.state.T[0] === group);
});
test('19 · Tab wraps both ways and closing restores the tree', () => {
  const b = orders({ width: 390 }), list = b.get('.op-list'); list.focus(); b.page.ask({ ts: start + 1200, v: 100 }); b.tick(); b.tick();
  const close = b.get('.op-x'), end = b.get('[data-do=cancel]'); assert.ok(b.document.activeElement === close);
  close.fire('keydown', { key: 'Tab', shiftKey: true }); assert.ok(b.document.activeElement === end);
  end.fire('keydown', { key: 'Tab' }); assert.ok(b.document.activeElement === close);
  list.focus(); assert.ok(b.get('.op-t').contains(b.document.activeElement));
  b.page.back(); assert.ok(b.document.activeElement === list);
});
for (const exit of ['desktop', 'leave']) test('19 · cleanup on ' + exit, () => {
  const b = orders({ width: 390 }); b.page.ask({ ts: start + 1200, v: 100 }); b.tick();
  assert.equal(b.get('.op-t').getAttribute('aria-modal'), 'true');
  if (exit === 'desktop') { b.w.innerWidth = 1280; b.observers.filter(o => o.n === b.sc).forEach(o => o.fn()); } else b.page.leave();
  b.tick(); assert.ok(!b.get('.op-t').hasAttribute('aria-modal')); assert.ok(!b.root.classList.contains('sk-lift'));
});
test('13 · mobile Keep reconciles by sale ID even after a cursor change', () => {
  const b = orders({ width: 390, rows: [{ ...sale('older'), cursor: 'first' }] });
  const input = b.get('input'); input.focus(); b.page.ask({ id: 'first' }); b.tick();
  b.get('[data-do=cancel]').fire('click');
  b.refresh([{ ...sale('older', 45), cursor: 'later' }]); b.get('[data-do=keep]').fire('click');
  assert.equal(b.page.state.sel.v, 45); assert.ok(b.document.activeElement === b.get('[data-do=cancel]'));
  b.page.back(); assert.ok(b.document.activeElement === input);
});
test('11 · the same receipt total with a different split invalidates the view', () => {
  const split = cash => ({ ...sale('split'), split: { cash, card: 100 - cash } });
  const b = orders({ rows: [split(40)] }); b.page.ask({ pay: 'cash' });
  b.refresh([split(19.99)]); assert.equal(b.page.state.T[0].v, 19.99);
});
test('16 · a new query supersedes unfinished indexing, exit cancels the rest', () => {
  const rows = Array.from({ length: 3000 }, (_, i) => ({ ...sale(i + 1), label: i ? 'Tea' : 'Café' }));
  const b = orders({ rows }); b.page.ask({ q: 'tea' }); b.page.ask({ q: 'cafe' });
  for (let i = 0; i < 80 && b.frames.size; i++) b.frame();
  assert.equal(b.page.state.V.length, 1); assert.equal(b.page.state.V[0].s.label, 'Café');
  b.refresh([...rows, sale('extra')]); b.page.leave(); assert.equal(b.frames.size, 0);
});
