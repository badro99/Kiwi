import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { sky } from './sky-model-vm.mjs';

const item = (name, net) => ({ name, net, qty: 1, prevNet: 0 });
async function products({ count = 0, total = 1, lines = 1200 } = {}) {
  const b = sky('products'), { w, host } = b, page = w.KiwiSkyPages.products, requests = [];
  const cards = Array.from({ length: count }, (_, i) => ({ name: 'Café ' + i, catId: i % 2 }));
  w.KiwiMenuStore = { data: () => ({ cats: [{ id: 0, name: 'Hot' }, { id: 1, name: 'Cold' }], items: cards }) };
  let denominator = lines;
  w.fetch = async url => {
    const q = new URL(url, 'https://example.test').searchParams, start = +q.get('offset');
    requests.push(q.get('preset'));
    const rows = Array.from({ length: Math.min(total - start, 200) }, (_, i) => start + i ? item('Juice ' + (start + i), 100) : item(q.get('preset'), 1200));
    return { ok: true, json: async () => ({ page: { total }, totals: { lines: denominator }, rows }) };
  };
  const settle = async () => { for (let i = 0; i < 20000; i++) { await new Promise(resolve => setImmediate(resolve)); if (!b.timers.size && !b.frames.size) return; b.tick(); b.frame(); } assert.fail('ranking never settled'); };
  page.mount(host); page.enter(); await settle();
  return Object.assign(b, { page, requests, settle, denominator: n => { denominator = n; } });
}

test('3 · an open page hears the next period immediately', async () => {
  const b = await products(); b.w.KiwiDateRange.setDateRange('aujourdhui'); await b.settle();
  assert.equal(b.page.state.V[0].n, 'aujourdhui');
});
test('4 · a million ranked products keep the visible pool small', async () => {
  const b = await products({ count: 1000000 });
  const list = b.get('.pr-l'), limit = 16000000;
  Object.defineProperty(list, 'offsetHeight', { get: () => Math.min(parseFloat(list.style.height), limit) });
  b.get('[data-lens=low]').fire('click'); await b.settle();
  assert.equal(b.page.state.V.length, 1000001);
  assert.ok(b.host.querySelectorAll('.pr-r').length < 20 && b.get('.pr-r'));
  list.getBoundingClientRect = () => ({ top: b.sc.clientHeight - limit }); b.sc.fire('scroll'); b.frame();
  assert.ok(b.host.querySelectorAll('.pr-r').some(n => n.getAttribute('aria-rowindex') === '1000001'));
});
test('10 · full line total, denominator-only changes and zero net', async () => {
  const b = await products({ total: 5000, lines: 600000 });
  assert.equal(b.requests.length, 10); assert.equal(b.page.state.V[0].share, .2);
  for (const [total, expected] of [[300000, .4], [-300000, -.4], [0, 0]]) {
    b.denominator(total); b.w.KiwiDateRange.setDateRange('hier'); await b.settle();
    assert.equal(b.page.state.V[0].share, expected);
  }
});
test('15 · search reuses normalization, category elements and sorted indexes', async () => {
  const b = await products({ count: 5000 }); b.get('[data-lens=low]').fire('click'); await b.settle();
  const button = b.get('[data-cat=Cold]'); button.focus();
  vm.runInContext(`let normalized = 0, sorted = 0;
    const normalize = String.prototype.normalize, sort = Array.prototype.sort;
    String.prototype.normalize = function (...a) { normalized++; return normalize.apply(this, a); };
    Array.prototype.sort = function (...a) { sorted++; return sort.apply(this, a); };`, b.w);
  b.page.ask({ q: 'cafe' }); await b.settle(); b.get('[data-cat=Cold]').fire('click'); await b.settle();
  assert.equal(b.page.state.V.length, 2500); assert.ok(button.isConnected && button === b.document.activeElement);
  assert.ok(vm.runInContext('normalized < 10 && sorted === 0', b.w));
  assert.equal(button.getAttribute('aria-pressed'), 'true');
});
test('15 · leaving cancels pending input, scroll and catalogue work', async () => {
  const b = await products({ count: 12000 });
  b.get('[data-lens=low]').fire('click'); b.get('input').fire('input'); b.sc.fire('scroll');
  b.page.leave(); assert.equal(b.frames.size + b.timers.size, 0); assert.ok(!b.observers.some(o => o.n));
});
