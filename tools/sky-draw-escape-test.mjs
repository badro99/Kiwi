/* What a merchant typed is drawn as words, never as markup: the choices of a page (categories, tabs) under the sky. */
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';

const root = { lang: 'fr', dir: 'ltr', dataset: {}, hasAttribute: () => true, getAttribute: () => null, classList: { contains: () => false } };
const document = { documentElement: root, addEventListener() {}, querySelector: () => null, querySelectorAll: () => [], createElement: () => ({ style: {}, setAttribute() {}, append() {} }) };
const window = { addEventListener() {}, matchMedia: () => ({ matches: true, addEventListener() {} }) };
const env = { window, document, matchMedia: window.matchMedia, addEventListener() {}, requestAnimationFrame() {}, setTimeout() {}, MutationObserver: class { observe() {} }, ResizeObserver: class { observe() {} }, CustomEvent, Event, performance, console, Intl };
vm.runInNewContext(readFileSync(new URL('../assets/sky/words.js', import.meta.url), 'utf8'), env, { filename: 'words.js' });
vm.runInNewContext(readFileSync(new URL('../assets/sky/live-draw.js', import.meta.url), 'utf8'), env, { filename: 'live-draw.js' });
const draw = window.KiwiSkyDrawing.D.track, typed = '"><img src=x onerror=alert(1)>';
const row = (n) => ({ L: Array.from({ length: n }, (_, i) => ({ t: i ? 'Boissons ' + i : typed, i, on: !i })) });
/* the names of the elements a browser would build, attributes in quotes left aside */
const tags = (html) => [...html.replace(/"[^"]*"/g, '""').matchAll(/<([a-z][\w-]*)/gi)].map((m) => m[1].toLowerCase());

for (const [n, name] of [[8, 'a long row of chips'], [3, 'a short row of tabs']]) test(name + ' keeps a typed label as words', () => {
  const html = draw(row(n)), seen = tags(html);
  assert.equal(seen.filter((x) => x === 'button').length, n);
  assert.equal(seen.includes('img'), false, html.slice(0, 260));
  assert.equal(html.includes('onerror=alert(1)>'), false);
});

test('a trade word is said plainly, whole label only', () => {
  const { plain } = window.KiwiSkyDrawing; root.lang = 'fr';
  assert.equal(plain('CA HT'), 'Ventes hors TVA'); assert.equal(plain('Prime cost'), 'Matière et personnel');
  assert.equal(plain('Tajine CA HT'), 'Tajine CA HT', 'a name that contains the word is left alone');
  ['Kiwi Wallet', 'QR / Wallet', 'Portefeuille'].forEach((t) => assert.equal(plain(t), 'Virement', 'the till calls it a transfer')); assert.equal(window.KiwiSkyDrawing.comma('Portefeuille'), 'Virement'); assert.equal(window.KiwiSkyDrawing.comma(12), 12);
  root.lang = 'en'; assert.equal(plain('Prime cost'), 'Food and staff'); assert.equal(plain('CA HT'), 'CA HT');
  root.lang = 'ar'; assert.equal(plain('517.293'), '517\u00a0293', 'one way to write a thousand'); assert.equal(plain('31,2'), '31,2'); assert.equal(plain('12.5'), '12.5'); root.lang = 'fr';
});
