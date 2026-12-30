import test from 'node:test';
import assert from 'node:assert/strict';
import { sky } from './sky-model-vm.mjs';

function flow() {
  const b = sky('flow', { reduce: false }), api = b.w.KiwiSkyFlow;
  const row = i => ({ k: String(i), n: '10', t: 'Item ' + i, u: 'MAD', v: 10, s: '5%', kids: [], links: [], notes: [] });
  const el = api.put({ replaceWith: n => b.host.append(n) }, { src: [row(0)], rows: [{ ...row(1), kids: Array.from({ length: 60 }, (_, i) => row(i)) }, row(2)],
    left: row(0), q: 'Balance', say: '', own: [], todo: [], note: [] });
  b.observers.find(o => o.n?.matches('.fl-st')).fn([{ isIntersecting: true }]);
  assert.ok(api.state.seen);
  return Object.assign(b, { el, api });
}
test('18 · branch expansion uses at most one width measurement', () => {
  const b = flow(), before = b.reads; b.api.enter('1');
  assert.equal(b.el.querySelectorAll('.fl-r').filter(e => !e.gone).length, 60);
  assert.ok(b.reads - before <= 1, (b.reads - before) + ' row measurements');
});
test('20 · hover is silent and committed flow selection is announced', () => {
  const b = flow(); b.api.point('1');
  assert.equal(b.get('.fl-q').textContent, 'Item 1');
  assert.ok(!b.get('.fl-q').closest('[aria-live=polite]'));
  const status = b.get('[role=status]'); assert.ok(status && !status.textContent);
  b.api.enter('1'); assert.match(status.textContent, /Item 1.*10 MAD/);
  const last = status.textContent; b.api.point('3'); assert.equal(status.textContent, last);
  b.api.enter(null); assert.match(status.textContent, /Balance/);
});
test('20 · daily hours have value labels, a tab stop and direction-aware keys', () => {
  const { w, host, get, root, document } = sky('report'), page = w.KiwiSkyPages.rapport;
  w.KiwiDayReport = { today: () => 'today', shiftDay: () => 'yesterday' };
  w.Kiwi.handlers['nav-rapport'] = () => w.Kiwi.appPage('', { subtitle: 'Today', body: '<div class="kpg-card"><div class="kdr-hrs">' +
    ['8 · 10 MAD · 1', '9 · 12 MAD · 2'].map(t => '<div class="kdr-hr" title="' + t + '"><i class="kdr-hr-b"></i></div>').join('') + '</div><p class="kdr-idl">Summary</p></div>' });
  page.mount(host); page.enter(); const [first, second] = host.querySelectorAll('[data-tip]');
  assert.equal(first.tabIndex, 0); assert.equal(first.getAttribute('aria-label'), '8, 10 MAD, 1');
  first.focus(); assert.equal(get('.rp-hours .ns-h p').textContent, first.dataset.tip);
  first.fire('keydown', { key: 'ArrowRight' }); assert.ok(document.activeElement === second);
  root.dir = 'rtl'; second.fire('keydown', { key: 'ArrowRight' }); assert.ok(document.activeElement === first);
  first.fire('focusout'); assert.equal(get('.rp-hours .ns-h p').textContent, 'Summary');
});
test('18 · navigating away stops flow animation and observations', () => {
  const b = flow(); b.api.enter('1'); b.document.fire('kw:trip');
  assert.equal(b.frames.size, 0); assert.ok(!b.observers.some(o => o.n));
});
