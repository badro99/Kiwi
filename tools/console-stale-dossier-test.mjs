#!/usr/bin/env node
/* Console opérateur · un rafraîchissement qui échoue garde le dernier dossier confirmé (r22, console#B0).
 * assets/admin-workspace.js:load vidait state.data à la moindre erreur : un hoquet réseau pendant le
 * rafraîchissement de 30 s effaçait un dossier utile (tickets, relais, erreurs) et ne laissait que
 * « Lecture opérationnelle indisponible ». Vraies assets/admin-workspace-copy.js et admin-workspace.js
 * (load, notice, render) dans une fausse page ; l'API opérateur répond puis échoue.
 *  1. lecture réussie, puis échec 503 : le dossier reste à l’écran (le relais d’impression se lit
 *     toujours), avec « Actualisation impossible · … » et l'heure de la dernière lecture ;
 *  2. une lecture qui réussit ensuite efface l'avertissement ;
 *  3. un échec sur un AUTRE établissement ne montre jamais le dossier du précédent ;
 *  4. l'avertissement se lit en anglais et en arabe.
 * ADMIN_WORKSPACE_SRC remplace assets/admin-workspace.js (preuve rouge avant). */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const workspace = fs.readFileSync(new URL('../assets/admin/console-board.js', import.meta.url), 'utf8') + ';' + fs.readFileSync(process.env.ADMIN_WORKSPACE_SRC || new URL('../assets/admin-workspace.js', import.meta.url), 'utf8');
const source = fs.readFileSync(new URL('../assets/admin-workspace-copy.js', import.meta.url), 'utf8') + ';' + workspace;
const policy = require('../assets/admin-policy.js');

function boot(api, lang = 'fr') {
  const elements = new Map();
  const element = () => ({ innerHTML: '', textContent: '', hidden: false, dataset: {}, classList: { toggle() {}, add() {}, remove() {}, contains: () => false }, style: {}, contains: () => false, querySelector: () => null, querySelectorAll: () => [], setAttribute() {}, removeAttribute() {}, hasAttribute: () => false, addEventListener() {}, focus() {}, getClientRects: () => [], closest: () => null });
  const document = {
    documentElement: { lang, dir: lang === 'ar' ? 'rtl' : 'ltr' }, body: { dataset: {}, classList: { toggle() {}, add() {}, remove() {} }, appendChild() {} }, activeElement: null, hidden: false,
    getElementById(id) { if (!elements.has(id)) elements.set(id, element()); return elements.get(id); },
    querySelector: () => null, querySelectorAll: () => [],
    createElement() { return { innerHTML: '', setAttribute() {}, querySelector: () => null, querySelectorAll: () => [], addEventListener() {}, showModal() {} }; },
  };
  const window = { dispatchEvent() {}, KiwiAdminPolicy: policy, KiwiOperator: { close() {}, snapshot: () => ({}), api }, KiwiAdminI18n: { lang } };
  const context = vm.createContext({ window, CustomEvent: class { constructor(type, o) { this.type = type; this.detail = o && o.detail; } }, document, Intl, Date, URLSearchParams, CSS: { escape: String }, crypto: { randomUUID: () => 'x' }, location: { search: '', hash: '' }, localStorage: { getItem: () => null } });
  vm.runInContext(source.slice(0, source.indexOf("  document.addEventListener('click'")) + ';window.test={state,notice,load,render};})();', context);
  const t = window.test;
  t.screen = () => [...elements.values()].filter((e) => !e.hidden).map((e) => e.innerHTML).join('\n');
  return t;
}
const READ_AT = Date.parse('2026-12-05T21:40:00Z');
const dossier = (merchant = '') => ({
  now: READ_AT, merchant,
  sources: { bridges: { available: true, rows: [{ id: 'b1', merchant: 'essai-console', name: 'Relais comptoir Agdal', platform: 'android', version: '1.4.2', last_seen_ts: READ_AT - 3600000 }], truncated: false } },
});
/* The operator API: a queue of answers, a thrown status for a failure. */
function api(answers) {
  return async (path) => { const next = answers.shift(); if (typeof next === 'number') throw Object.assign(new Error('x'), { status: next }); return next(path); };
}

{
  const t = boot(api([() => dossier(), 503, () => dossier()]));
  t.state.live = true; t.state.route = 'fleet';
  await t.load();
  const first = t.state.data;
  assert.ok(first && /Relais comptoir Agdal/.test(t.screen()), 'the dossier is on screen');

  await t.load();
  assert.equal(t.state.data, first, 'a failed refresh keeps the last confirmed dossier (old code set it to null)');
  const n = t.notice();
  assert.match(n, /Actualisation impossible/, 'the failure is said');
  assert.match(n, /Le dernier dossier lu reste affiché, lu le /, 'and that what is shown is the last read');
  assert.match(n, /ses chiffres peuvent être périmés/);
  assert.match(n, /Service ou base indisponible/, 'with what to do about a 503');
  assert.doesNotMatch(n, /Lecture opérationnelle indisponible/, 'not the empty-console message');
  assert.match(t.screen(), /Relais comptoir Agdal/, 'the print relay is still listed');

  await t.load();
  assert.equal(t.state.loadError, null);
  assert.doesNotMatch(t.notice(), /Actualisation impossible/, 'a good read clears the warning');
}

{
  const t = boot(api([() => dossier(), 503]));
  t.state.live = true; t.state.route = 'fleet';
  await t.load();
  t.state.route = 'merchant'; t.state.merchant = 'autre-boutique';
  await t.load();
  assert.equal(t.state.data, null, 'another establishment never shows the previous one’s dossier');
  assert.match(t.notice(), /Lecture opérationnelle indisponible/);
  assert.doesNotMatch(t.screen(), /Relais comptoir Agdal/);
}

for (const [lang, re] of [['en', /Refresh failed[\s\S]*The last dossier read stays on screen, read on[\s\S]*its figures may be out of date/], ['ar', /تعذّر التحديث[\s\S]*يبقى آخر ملف تمت قراءته معروضًا[\s\S]*قد تكون أرقامه قديمة/]]) {
  const t = boot(api([() => dossier(), 503]), lang);
  t.state.live = true; t.state.route = 'fleet';
  await t.load(); await t.load();
  assert.match(t.notice(), re, lang + ' stale notice');
}
console.log('✓ console-stale-dossier-test · a failed refresh keeps the last dossier, said stale (fr/en/ar); another establishment never inherits it');
