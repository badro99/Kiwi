import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const load = (name, env) => vm.runInNewContext(readFileSync(new URL('../assets/sky/' + name + '.js', import.meta.url), 'utf8'), env, { filename: name });
const today = '2026-12-30', day = 86400000;
function shop(real, rows = [{ ts: Date.parse(today), amount: 1234.50, table: 7, staff: 'Nadia', lines: [{ name: 'Thé', qty: 1 }] }], book = null, store = null) {
  const window = {
    KiwiVenue: { getVenue: () => 'cafe' }, KiwiSales: { list: (v) => v === 'cafe' ? rows : [] },
    KiwiDayReport: { today: () => today, shiftDay: (d, n) => new Date(Date.parse(d) + n * day).toISOString().slice(0, 10),
      dayBounds: (d) => ({ from: Date.parse(d), to: Date.parse(d) + day }) },
    KiwiHomeChannels: { demo: () => !real, read: () => ({ list: [] }), rows: () => rows }
  };
  if (store) window.KiwiClients = { list: () => store };
  /* the Clients page answers with its own rows; without it, nobody does */
  load('find-data', { window, performance, CustomEvent: class { constructor(type, o) { this.type = type; this.detail = o.detail; } }, document: { documentElement: { lang: 'fr' }, dispatchEvent: (e) => { if (book && e.type === 'kiwi-clients-ask') e.detail.take(book); } } });
  const d = window.KiwiSkyFindData;
  d.open(); while (d.more(5)) {}
  return d;
}
const matches = (d, q) => d.ask(q).groups.find((x) => x.g === 'sale')?.total || 0;
test('5 offline venue tickets and their products and staff are indexed', () => {
  const d = shop(true);
  assert.equal(matches(d, 'the'), 1);
  assert.equal(d.ask('the').best.g, 'prod');
  assert.equal(d.ask('nadia').best.g, 'who');
  assert.equal(d.facts(d.ask('the').best), null);
});
const people = (d, q) => JSON.parse(JSON.stringify((d.ask(q).groups.find((x) => x.g === 'client') || { list: [] }).list.map((e) => [e.id, e.t, e.n, e.rec ? e.rec.id : null]))).sort();
const bought = (...who) => who.map((customer, i) => ({ ts: Date.parse(today) + i, amount: 50, known: true, customer }));
test('6 somebody who has tickets and a card is found once, with both', () => {
  const d = shop(false, bought('Salma Fassi', 'Salma Fassi', 'Salma Tazi'), [{ id: 7, name: 'Salma Fassi', phone: '0600 00 00 07' }]);
  assert.deepEqual(people(d, 'salma'), [['Salma Fassi', 'Salma Fassi', 2, 7], ['Salma Tazi', 'Salma Tazi', 1, null]]);
  assert.equal(d.facts(d.ask('salma fassi').best).month.v, 100, 'and their tickets are still added up');
});
test('6 two people with one name keep their own cards', () => {
  const d = shop(false, bought('Karim Idrissi'), [{ id: 1, name: 'Karim Idrissi', phone: '0600 00 00 01' }, { id: 2, name: 'Karim Idrissi', phone: '0600 00 00 02' }]);
  assert.deepEqual(people(d, 'karim').map((x) => x[3]), [null, 1, 2]);
});
test('6 the book itself is read while the Clients page is not there yet', () => {
  assert.deepEqual(people(shop(true, [], null, [{ id: 3, name: 'Hind Alaoui' }]), 'hind'), [['c3', 'Hind Alaoui', null, 3]]);
});
test('5 the start of a busy day remains searchable', () => {
  const rows = Array.from({ length: 40000 }, (_, i) => ({ ts: Date.parse(today) + i, amount: i ? 1 : 45.11 }));
  assert.equal(matches(shop(true, rows), '45,11'), 1);
});
test('14 grouped amounts, decimal precision and table numbers', () => {
  const d = shop(false);
  for (const q of ['1 234,50', '1 234,50', '1 234,50', '1,234.50', '١٢٣٤٫٥٠', '١٬٢٣٤٫٥٠', '۱٬۲۳۴٫۵۰', 'Nadia 1,234.5 today', 'table ٧'])
    assert.equal(matches(d, q), 1, q);
});
test('14 one cent off is a miss', () => assert.equal(matches(shop(false), '1234.51'), 0));
test('14 Arabic dates and relative periods', () => {
  const d = shop(false);
  for (const q of ['٣٠/١٢/٢٠٢٦', '۳۰ دجنبر ۲۰۲۶']) assert.equal(d.time(q)?.from, today);
  assert.equal(d.time('٧ أيام')?.key, 'week');
  assert.equal(d.time('٣١/٠٢'), null);
});
function ui() {
  const events = {}, calls = [], pill = { matches: () => true, querySelector: () => null, getClientRects: () => [{}] };
  const window = { KiwiSkyPop: { door() {}, esc: String, open: (o) => calls.push(o) }, KiwiSkyFindData: {}, KiwiSkyHome: { up: true } };
  const document = { documentElement: { hasAttribute: () => true, lang: 'fr', classList: { contains: () => false } },
    createElement: () => ({}), querySelector: (s) => s.includes('lock') ? lock : pill };
  const lock = { getClientRects: () => [] };
  const env = { window, document, MutationObserver: class { observe() {} }, matchMedia: () => ({}), innerWidth: 1000, innerHeight: 700, addEventListener: (k, f) => { events[k] = f; } };
  return { env, window, events, calls, lock, pill };
}
test('6 keyboard search respects a visible lock without checkVisibility', () => {
  const { env, events, calls, lock, pill } = ui(); load('find', env);
  const slash = () => events.keydown({ key: '/', preventDefault() {}, stopImmediatePropagation() {} });
  slash(); assert.equal(calls[0].from, pill);
  lock.getClientRects = () => [{}]; slash(); assert.equal(calls.length, 1);
  lock.checkVisibility = () => false; slash(); assert.equal(calls.length, 2);
});
test('6 form reader measures boxes only when native visibility is absent', () => {
  const { env, window } = ui(); load('form', env);
  const span = (text, visible) => ({ matches: () => false, nodeType: 1, localName: 'span', getClientRects: () => visible ? [{}] : [], childNodes: [{ nodeType: 3, data: text }] });
  assert.equal(window.KiwiSkyForm.tx({ childNodes: [span('Tea', true), span('Milk', false), { ...span('Mint', true), checkVisibility: () => false }] }), 'Tea');
});
test('20 the preview is outside live regions while the combobox keeps its list', () => {
  const { env, window, calls, pill } = ui(); load('find', env);
  window.KiwiSkyFind.open({ ...pill, checkVisibility: () => true });
  const { html } = calls[0];
  assert.match(html, /role="combobox"[^>]+aria-controls="fd-l"/);
  assert.match(html, /<section class="fd-p"/);
  assert.doesNotMatch(html.match(/<section class="fd-p"[^>]*>/)[0], /aria-live|role="status"/);
});
test('14 a small decimal amount stays distinct from a calendar date', () => {
  const d = shop(false, [{ ts: Date.parse(today), amount: 12.05 }]);
  assert.equal(matches(d, '12.06'), 0); assert.equal(matches(d, '12.05'), 1);
  assert.equal(d.time('12.05.2026')?.from, '2026-05-12');
});
test('14 an Arabic date alone can find a local ticket offline', () => assert.equal(matches(shop(true), '٣٠/١٢/٢٠٢٦'), 1));
test('6 a measured form launcher can open a registered dialog', () => {
  const { env, window, pill, calls } = ui();
  const src = { childNodes: [], dataset: {}, classList: { contains: (c) => c === 'in', add() {}, remove() {} }, matches: () => true, querySelector: () => null, isConnected: true, style: { setProperty() {}, removeProperty() {} },
    getAttribute: () => '', setAttribute() {}, removeAttribute() {} };
  Object.assign(env, { MutationObserver: class { observe() {} disconnect() {} }, setTimeout() {}, requestAnimationFrame: (f) => f() });
  pill.isConnected = true; window.KiwiSkyPop.refuse = () => {};
  load('form', env); window.KiwiSkyForm.add('dialog');
  assert.equal(window.KiwiSkyForm.take(src, pill), true); assert.equal(calls[0].from, pill);
  assert.equal(src.dataset.skIn, '1', 'a dialog that was open already is known to be open');
});
