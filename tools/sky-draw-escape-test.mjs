/* What a merchant typed is drawn as words, never as markup: the choices of a page (categories, tabs) under the sky. */
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';

const root = { lang: 'fr', dir: 'ltr', dataset: {}, hasAttribute: () => true, getAttribute: () => null, classList: { contains: () => false } };
const document = { documentElement: root, addEventListener() {}, querySelector: () => null, querySelectorAll: () => [], createElement: () => ({ style: {}, setAttribute() {}, append() {} }) };
const window = { addEventListener() {}, matchMedia: () => ({ matches: true, addEventListener() {} }) };
const env = { window, document, matchMedia: window.matchMedia, addEventListener() {}, requestAnimationFrame() {}, setTimeout() {}, MutationObserver: class { observe() {} }, ResizeObserver: class { observe() {} }, CustomEvent, Event, performance, console, Intl };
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
