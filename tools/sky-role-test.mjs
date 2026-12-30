#!/usr/bin/env node
/* What is the owner's alone, under the living sky (assets/sky/role.js), run with a menu made by hand.
 *   node tools/sky-role-test.mjs */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const SRC = readFileSync(new URL('../assets/sky/role.js', import.meta.url), 'utf8');
const node = (x = {}) => { const A = {}; return { dataset: {}, hidden: false, textContent: '', ...x, setAttribute: (k, v) => { A[k] = String(v); }, getAttribute: (k) => (k in A ? A[k] : null), hasAttribute: (k) => k in A, removeAttribute: (k) => { delete A[k]; } }; };
function shop(role, entries) {
  const L = entries.map(([id, hidden]) => node({ dataset: { nav: id }, hidden: !!hidden })), R = node({ textContent: 'Propriétaire' }), N = node({ textContent: 'Nadia' }), said = [], on = {}; R.setAttribute('data-i18n', 'dash.sidebar.ownerAdmin');
  const root = { hasAttribute: (k) => k === 'data-sky', lang: 'fr', dataset: {} }, card = { querySelector: (s) => (s === '.r' ? R : N) };
  const document = { documentElement: root, body: {}, addEventListener() {}, querySelector: () => null, querySelectorAll: (s) => (s.includes('merchant') ? [card] : L) };
  const window = { __kiwiRole: role, __kiwiStaffName: role === 'owner' ? '' : 'Karim', Kiwi: { toast: (t) => said.push(t) } };
  vm.runInNewContext(SRC, { window, document, MutationObserver: class { observe() {} }, addEventListener: (k, f) => { on[k] = f; }, requestAnimationFrame: (f) => { f(); return 1; }, cancelAnimationFrame() {} });
  return { K: window.KiwiSkyRole, seen: () => L.filter((a) => !a.hidden).map((a) => a.dataset.nav), R, N, said, root, as: (r, who) => { window.__kiwiRole = r; window.__kiwiStaffName = who || ''; on['kiwi:code-unlocked'](); } };
}
const ALL = [['transactions'], ['reports'], ['expenses'], ['cheques'], ['equipe'], ['payroll'], ['marge'], ['stock']];

test('1 the owner is refused nothing, and the menu is untouched', () => {
  const s = shop('owner', ALL); assert.deepEqual(s.seen(), ALL.map((x) => x[0])); assert.equal(s.K.no('marge'), false); assert.equal(s.R.textContent, 'Propriétaire');
});
test('2 a manager keeps the reports, the team and the cheques, without costs, margins and expenses', () => {
  const s = shop('manager', ALL); assert.deepEqual(s.seen(), ['transactions', 'reports', 'cheques', 'equipe', 'payroll', 'stock']); for (const id of ['marge', 'nav-marge', 'finance', 'expenses', 'nav-expenses']) assert.equal(s.K.no(id), true, id); for (const id of ['cheques', 'reports', 'stock', '', undefined]) assert.equal(s.K.no(id), false, String(id));
});
test('3 a team member keeps what serves the room: no reports, no team, no pay', () => {
  assert.deepEqual(shop('staff', ALL).seen(), ['transactions', 'stock']);
});
test('4 the card says who typed the code, and is given back to the owner', () => {
  const s = shop('manager', ALL); assert.equal(s.N.textContent, 'Karim'); assert.equal(s.R.textContent, 'Gérance'); assert.equal(s.R.getAttribute('data-i18n'), null, 'the translator does not write « Propriétaire » over it');
  s.as('owner'); assert.equal(s.N.textContent, 'Nadia'); assert.equal(s.R.textContent, 'Propriétaire'); assert.equal(s.R.getAttribute('data-i18n'), 'dash.sidebar.ownerAdmin'); assert.deepEqual(s.seen(), ALL.map((x) => x[0]));
});
test('5 an entry the shop itself does not have stays away when the owner is back', () => {
  const s = shop('manager', [['transactions'], ['marge', true], ['expenses']]); assert.deepEqual(s.seen(), ['transactions']); s.as('owner'); assert.deepEqual(s.seen(), ['transactions', 'expenses']);
});
test('6 a press on a shut door says so and goes nowhere; any other press is left alone', () => {
  const s = shop('manager', ALL), E = () => { const e = { stops: 0, preventDefault() { e.stops++; }, stopImmediatePropagation() { e.stops++; } }; return e; }, e = E(); assert.equal(s.K.stop({ dataset: { nav: 'marge' } }, e), true); assert.equal(e.stops, 2); assert.equal(s.said.length, 1); assert.match(s.said[0], /propriétaire/);
  const f = E(); assert.equal(s.K.stop({ dataset: { nav: 'stock' } }, f), false); assert.equal(s.K.stop({ dataset: {} }, f), false); assert.equal(f.stops, 0); assert.equal(s.said.length, 1);
});
