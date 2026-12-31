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

test('read from right to left, a sign stays with its number and a phone number keeps its order', () => {
  const k = window.KiwiSkyWords.keep, whole = (t) => `\u2066${t}\u2069`;
  for (const [t, want] of [['+28% ', whole('+28%') + ' '], ['ارتفاع +5,4\u00a0%', 'ارتفاع ' + whole('+5,4\u00a0%')], ['−6\u00a0557\u00a0درهم', whole('−6\u00a0557') + '\u00a0درهم'], ['+\u00a07\u00a0865 درهم', whole('+\u00a07\u00a0865') + ' درهم'], ['+ 7\u00a0865 درهم', whole('+\u00a07\u00a0865') + ' درهم'],
    ['+212 6 22 14 28 36، آخر حركة 29/12/2026', whole('+212 6 22 14 28 36') + '، آخر حركة 29/12/2026'], ['06 22 14 28 36', whole('06 22 14 28 36')]]) { assert.equal(k(t), want); assert.equal(k(k(t)), want, 'once is enough: ' + t); }
  for (const t of ['2026-12-30', '10-12', 'T-shirt', '14 460 MAD', 'Coca-Cola 33cl', '−', '12 : 30', '3 + 2']) assert.equal(k(t), t, t);
});

test('Arabic counts two, a few and many each in its own way', () => {
  const g = window.KiwiSkyWords.agree;
  for (const [t, want] of [['8 طلبات', '8 طلبات'], ['Casablanca، منذ 3 ي', 'Casablanca، منذ 3 أيام'], ['منذ 1 ي', 'منذ يوم'], ['منذ 2 ي', 'منذ يومين'], ['منذ 15 ي', 'منذ 15 يومًا'], ['منذ 400 ي', 'منذ 400 يوم'], ['منذ 3 يونيو', 'منذ 3 يونيو'], ['25 طلبات', '25 طلبًا'], ['11 طلبات', '11 طلبًا'], ['103 طلبات', '103 طلبات'], ['100 طلبات', '100 طلب'], ['2 طلبات', 'طلبين'], ['1\u00a0225 مبيعات', '1\u00a0225 مبيعة'], ['45 أيام', '45 يومًا'], ['14 حجوزات أخرى', '14 حجزًا آخر']]) { assert.equal(g(t), want); assert.equal(g(g(t)), want, 'once is enough: ' + t); }
  for (const t of ['12,5 أيام', 'الطلبات', '25 طلباتي', '25 درهم', '2026-12-25 أيام']) assert.equal(g(t), t, t);
});

test('a missing amount wears a minus, not a hyphen, and a date or a name keeps its own', () => {
  const { plain } = window.KiwiSkyDrawing; root.lang = 'fr';
  assert.equal(plain('-6 003'), '−6\u00a0003'); assert.equal(plain('-2 %'), '−2\u00a0%'); assert.equal(plain('−285 MAD'), '−285\u00a0MAD');
  root.lang = 'ar'; assert.equal(plain((-6003).toLocaleString('ar-MA-u-nu-latn')), '\u200e−6\u00a0003', 'the Arabic browser puts a mark before the sign'); root.lang = 'fr';
  for (const t of ['2026-12-30', '10-12', 'T-shirt', '-', 'demi-journée']) assert.equal(plain(t), t);
  assert.equal(plain('Vendredi 1 janvier'), 'Vendredi 1er janvier'); assert.equal(plain('1 plat'), '1 plat');
});

test('a trade word is said plainly, whole label only', () => {
  const { plain } = window.KiwiSkyDrawing; root.lang = 'fr';
  assert.equal(plain('CA HT'), 'Ventes hors TVA'); assert.equal(plain('Prime cost'), 'Matière et personnel');
  assert.equal(plain('Tajine CA HT'), 'Tajine CA HT', 'a name that contains the word is left alone');
  ['Kiwi Wallet', 'QR / Wallet', 'Portefeuille'].forEach((t) => assert.equal(plain(t), 'Virement', 'the till calls it a transfer')); assert.equal(window.KiwiSkyDrawing.comma('Portefeuille'), 'Virement'); assert.equal(window.KiwiSkyDrawing.comma(12), 12);
  root.lang = 'en'; assert.equal(plain('Prime cost'), 'Food and staff'); assert.equal(plain('CA HT'), 'CA HT');
  root.lang = 'ar'; assert.equal(plain('517.293'), '517\u00a0293', 'one way to write a thousand'); assert.equal(plain('31,2'), '31,2'); assert.equal(plain('12.5'), '12.5'); root.lang = 'fr';
});
