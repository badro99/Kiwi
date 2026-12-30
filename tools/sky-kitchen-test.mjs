/* « En ce moment » (assets/sky/kitchen.js): what may be said of the orders in hand, and above all what may not. */
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';

const MIN = 6e4, now = +new Date('2026-12-30T13:20:00');
function open(lang = 'fr') {
  const root = { lang, dataset: { sky: 'home' }, hasAttribute: () => true, classList: { contains: () => false } }, window = {};
  vm.runInNewContext(readFileSync(new URL('../assets/sky/kitchen.js', import.meta.url), 'utf8'), { window, document: { documentElement: root, body: { dataset: {} }, addEventListener() {}, querySelector: () => null }, matchMedia: () => ({ matches: true }), setInterval() {}, addEventListener() {}, AbortController, Intl, Map, Set }, { filename: 'kitchen.js' });
  return window.KiwiSkyKitchen;
}
const K = open(), one = (id, status, age, o = {}) => ({ id, status, mode: 'table', table: '4', channel: 'kiwi', created_ts: now - age * MIN, updated_ts: now - age * MIN, lines: [{ name: 'Harira', qty: 1 }], ...o });
const board = (...orders) => K.board({ ok: true, now, orders }), said = (...orders) => board(...orders).map((x) => x.id + ':' + x.k + (x.late ? '!' : '')).join(' '), clean = (t) => t.replace(/\u00a0/g, ' ');

test('a kitchen that never says « ready » has orders in progress: none is being prepared, none is late', () => {
  assert.equal(said(one('a', 'accepted', 90), one('b', 'accepted', 5)), 'a:open b:open'); assert.equal(clean(K.sentence(board(one('a', 'accepted', 90), one('b', 'accepted', 5)))), '2 commandes en cours');
});
test('where « ready » is said, what is not ready is on the fire, and late after twenty minutes', () => {
  const served = one('z', 'served', 60, { kitchen_done_ts: now - 50 * MIN });
  assert.equal(said(one('a', 'accepted', 19), one('b', 'accepted', 20), served), 'b:cook! a:cook'); assert.equal(said(one('a', 'accepted', 8, { lines: [{ name: 'Harira', qty: 1, stationReady: true }, { name: 'Thé', qty: 1 }] })), 'a:cook');
  assert.equal(clean(K.sentence(board(one('a', 'accepted', 8), one('b', 'accepted', 24), one('c', 'ready', 9), one('d', 'pending', 1)))), '2 commandes en préparation, 1 prête, 1 à accepter à la caisse. La plus longue attend depuis 24 min.');
});
test('a ticket keeps its place: the oldest first, whatever becomes of it', () => {
  assert.equal(said(one('new', 'accepted', 2), one('old', 'accepted', 12), one('ask', 'pending', 1), one('slow', 'accepted', 31), one('ok', 'ready', 6)), 'slow:cook! old:cook ok:done new:cook ask:ask'); assert.equal(said(one('a', 'pending', 3)), 'a:ask'); assert.equal(said(one('a', 'pending', 4)), 'a:ask!');
});
test('a dish that was served and never ticked is not « ready » for ever, a forgotten ticket is not on the fire', () => {
  assert.equal(said(one('a', 'ready', 60, { updated_ts: now - 21 * MIN }), one('b', 'ready', 60, { updated_ts: now - 19 * MIN })), 'b:done'); assert.equal(said(one('a', 'accepted', 181), one('b', 'ready', 1)), 'b:done');
});
test('what is over, refused or empty is not there, and a dish taken off the ticket neither', () => {
  assert.equal(said(one('a', 'served', 5), one('b', 'archived', 5), one('c', 'rejected', 5), one('d', 'accepted', 5, { lines: [] }), one('e', 'accepted', 5, { lines: [{ name: 'Tajine', qty: 0 }] })), '');
  assert.deepEqual(JSON.parse(JSON.stringify(board(one('a', 'accepted', 5, { lines: [{ name: 'Tajine', qty: 0 }, { name: 'Harira', qty: 2, note: 'sans sel' }] }))[0].lines)), [{ n: 2, t: 'Harira', s: 'sans sel' }]); assert.equal(K.board(null).length, 0); assert.equal(K.board({ ok: true }).length, 0);
});
test('one order, several orders, and the three languages', () => {
  const L = (l, ...o) => { const q = open(l); return clean(q.sentence(q.board({ now, orders: o }))); };
  assert.equal(L('fr', one('a', 'accepted', 5)), '1 commande en cours'); assert.equal(L('en', one('a', 'accepted', 5), one('b', 'ready', 2)), '1 order being prepared, 1 ready'); assert.equal(L('ar', one('a', 'pending', 1), one('b', 'pending', 2)), 'طلبات تنتظر القبول في الصندوق: 2');
});
