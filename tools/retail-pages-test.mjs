#!/usr/bin/env node
/* Caisses de commerce · les longues listes par pages (assets/retail-pages.js).
 * Tenu ici : rien ne manque, rien n'est répété, l'ordre et les têtes de rayon
 * restent ; une petite boutique reçoit exactement ce qu'elle recevait ; une
 * repeinture garde ce qui était déjà descendu et lit les chiffres du moment. */
import assert from 'node:assert/strict';
import { PAGE, cut, shelf, shelfHtml, shown, follow } from '../assets/retail-pages.js';
let n = 0; const eq = (a, b, m) => { assert.deepEqual(a, b, m); n++; };
const ray = (id, k) => ({ id, items: Array.from({ length: k }, (_, i) => id + i) });
const head = (r) => `<h>${r.id}</h>`, tile = (p, i) => `<b i="${i}">${p}</b>`;

/* Toute coupe, pour toute forme de rayonnage (rayons vides compris), redonne le rayonnage entier. */
for (const shape of [[3, 5, 2], [0, 3, 0, 0, 4, 0], [10], [0], [], [1, 1, 1, 1]]) {
  const R = shape.map((k, i) => ray('r' + i + '_', k)), total = shape.reduce((a, b) => a + b, 0), whole = shelf(R, 0, total, head, tile).sig;
  eq((whole.match(/<h>/g) || []).length, shape.length, 'every rayon has its head once, empty ones too');
  eq((whole.match(/<b /g) || []).length, total, 'every article once');
  for (let step = 1; step <= total + 1; step++) {
    let s = shelf(R, 0, step, head, tile).sig;
    for (let at = step; at < total; at += step) s += shelf(R, at, Math.min(total, at + step), head, tile).sig;
    eq(s, whole, `shape ${shape} by ${step} gives the same shelf`);
  }
}
/* Une petite boutique : le même balisage qu'avant les pages. */
const small = [ray('a', 2), ray('b', 1)];
eq(shelfHtml(shelf(small, 0, PAGE, head, tile).parts, 'g'), '<h>a</h><div class="g"><b i="0">a0</b><b i="1">a1</b></div><h>b</h><div class="g"><b i="2">b0</b></div>', 'same markup below one page');
eq(cut(small, 2, 3).map((c) => [c.head, c.i]), [[true, 2]], 'a page starting on a new rayon writes its head');

/* Le suivi du bas. */
let seen = []; class IO { constructor(cb) { this.cb = cb; seen.push(this); } observe() {} disconnect() { this.off = true; } hit() { if (!this.off) this.cb([{ isIntersecting: true }]); } }
const list = () => { const l = { kids: [], appendChild(k) { k.parentNode = l; l.kids.push(k); }, ownerDocument: { createElement: () => ({ style: {}, setAttribute() {}, remove() { if (this.parentNode) { this.parentNode.kids = this.parentNode.kids.filter((x) => x !== this); this.parentNode = null; } } }) } }; return l; };
const host = {}; let l = list(), got = [];
const add = (tag) => (a, b) => got.push([tag, a, b]);
follow(host, l, 'tous', PAGE, 600, add('v1'), IO);
eq([l.kids.length, shown(host, 'tous'), shown(host, 'robes')], [1, PAGE, PAGE], 'one mark at the bottom');
follow(host, l, 'tous', PAGE, 590, add('v2'), IO);
eq(seen.length, 1, 'an identical repaint does not rebuild the mark');
seen.at(-1).hit();
eq(got, [['v2', 240, 480]], 'the next page reads the latest figures, not those of the first paint');
eq([shown(host, 'tous'), shown(host, 'robes')], [480, PAGE], 'a repaint keeps what was reached; another rayon starts again');
const before = seen.at(-1); l = list(); follow(host, l, 'tous', 480, 590, add('v3'), IO);
eq([before.off, l.kids.length], [true, 1], 'a replaced list is followed afresh, the old one no longer');
seen.at(-1).hit();
eq([got.at(-1), l.kids.length, shown(host, 'tous')], [['v3', 480, 590], 0, 590], 'the last page ends the list and removes the mark');
got = []; follow({}, list(), 'x', PAGE, 1000, add('all'), null);
eq(got, [['all', 240, 1000]], 'without an observer everything is painted at once');
got = []; l = list(); follow({}, l, 'x', PAGE, 12, add('none'), IO);
eq([got, l.kids.length], [[], 0], 'a short list has no mark');
console.log(`✓ retail-pages · ${n} checks`);
