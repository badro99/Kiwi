#!/usr/bin/env node
/* A dish's own comment (owner, 29 Nov 2026): the till had one comment for the
 * whole order, printed at the top of the kitchen ticket, so the cooks could not
 * tell which request went with which dish. Now each dish line takes its own
 * comment (l.note): it prints under that dish, and on a line of several it
 * takes one unit, like « Offrir ». The real code runs in vm:
 * assets/caisse/counter-flow.js (counterLineNoteSet) and assets/escpos.js
 * (kitchenTicket). Run: node tools/dish-note-test.mjs */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import tillLanguage from './caisse-lang-source.cjs';

let n = 0;
const ok = (name, fn) => { fn(); n++; console.log('  ✓ ' + name); };
const read = (f) => fs.readFileSync(f, 'utf8');
const plain = (x) => JSON.parse(JSON.stringify(x));

function till(lines, mode = 'order') {
  let seq = 0;
  const ctx = { console, JSON, Math, String, Number, Object, Array,
    mode, selectedId: mode === 'vrap' ? '' : 't1', tables: { t1: { status: 'occupee' } },
    cart: mode === 'vrap' ? lines : [], tableOrders: { t1: mode === 'vrap' ? [] : lines },
    newLineUid: () => 'n' + (++seq), persistShift: () => { ctx.saved = (ctx.saved || 0) + 1; },
    currentOrder: () => ({
      patchLine: (l, p) => Object.assign(l, p),
      append: (list, ...more) => list.push(...more),
    }) };
  vm.createContext(ctx);
  vm.runInContext(read('assets/caisse/counter-flow.js'), ctx);
  return ctx;
}

console.log('dish-note-test');
ok('a comment on a line of two takes one unit, the other stays plain', () => {
  const lines = [{ uid: 'a', id: 'tajine', name: 'Tajine', qty: 2, price: 90, note: '' }];
  const c = till(lines);
  c.counterLineNoteSet('a', '  sans   oignon ');
  assert.deepEqual(plain(lines).map((l) => [l.qty, l.note]), [[1, ''], [1, 'sans oignon']]);
  assert.equal(c.saved, 1);
});
ok('a single dish takes the comment itself; editing or clearing rewrites it', () => {
  const lines = [{ uid: 'a', id: 'burger', name: 'Burger', qty: 1, price: 70, note: '' }];
  const c = till(lines, 'vrap');
  c.counterLineNoteSet('a', 'bien cuit');
  assert.equal(lines.length, 1); assert.equal(lines[0].note, 'bien cuit');
  lines[0].qty = 3; c.counterLineNoteSet('a', 'saignant');
  assert.equal(lines.length, 1, 'a line already commented is edited whole'); assert.equal(lines[0].note, 'saignant');
  c.counterLineNoteSet('a', ''); assert.equal(lines[0].note, '');
});
ok('a line already in the kitchen keeps its comment', () => {
  const lines = [{ uid: 'a', id: 'tajine', name: 'Tajine', qty: 1, note: 'x', sent: true }];
  till(lines).counterLineNoteSet('a', 'autre');
  assert.equal(lines[0].note, 'x');
});
ok('the kitchen ticket prints each comment under its own dish', () => {
  const ctx = { console, Uint8Array, TextEncoder, window: {}, btoa: (s) => Buffer.from(s, 'binary').toString('base64') };
  ctx.self = ctx.window; vm.createContext(ctx);
  vm.runInContext(read('assets/escpos.js'), ctx);
  const E = ctx.window.KiwiEscPos || ctx.KiwiEscPos;
  const bytes = E.kitchenTicket({ title: 'CUISINE', table: 'TABLE 4', items: [
    { qty: 1, name: 'Tajine', note: 'sans oignon' }, { qty: 1, name: 'Tajine', note: '' }, { qty: 1, name: 'Burger', note: 'bien cuit' }] });
  const text = Buffer.from(bytes).toString('latin1').replace(/[\x00-\x09\x0b-\x1f]/g, ' ');
  const at = (s) => text.indexOf(s);
  assert.ok(at('sans oignon') > at('Tajine') && at('sans oignon') < at('Burger'), 'sans oignon sits under the first tajine');
  assert.ok(at('bien cuit') > at('Burger'), 'bien cuit sits under the burger');
});
ok('the paper ticket puts the free comment in quotes, options stay bare', () => {
  const src = read('assets/caisse-kitchen/kitchen-paper.js'), start = src.indexOf('function kitchenPaperItems(');
  let depth = 0, end = src.indexOf('{', start);
  for (; end < src.length; end++) { if (src[end] === '{') depth++; if (src[end] === '}' && --depth === 0) break; }
  const paper = new Function('return (' + src.slice(start, end + 1) + ');')();
  const out = paper([
    { q: 1, n: 'Harira', note: 'sans coriandre', paperNote: 'sans coriandre', cmt: 'sans coriandre' },
    { q: 1, n: 'Burger', note: 'sans sel', paperNote: 'Bien cuit · sans sel', visuals: [{ name: 'Bien cuit' }], cmt: 'sans sel' },
    { q: 1, n: 'Café', note: 'Lait végétal', visuals: [], cmt: '' },
    { q: 1, n: 'Thé', note: 'Menthe · bien chaud', cmt: 'bien chaud' }], 'k', 'k');
  assert.deepEqual(out.map((i) => i.note), ['"sans coriandre"', 'Bien cuit · "sans sel"', 'Lait végétal', 'Menthe · "bien chaud"']);
  for (const f of ['send-from-floor', 'orderpro-ingest']) assert.match(read('assets/caisse-kitchen/' + f + '.js'), /cmt: /, f + ' carries the free comment');
});
ok('the 2027 bill offers « Commentaire du plat » on a dish not yet sent', () => {
  const frame = read('assets/caisse/till-frame.js'), kit = read('assets/kit/till.js');
  assert.match(frame, /comment: sent \|\| l\.kind === 'formula-part' \? null : \{ label:/);
  assert.match(frame, /case 'line-note': if \(line && !line\.sent\) counterCommentEdit\(line\.uid\)/);
  assert.match(kit, /data-w="line-note"/);
  const lang = tillLanguage();
  for (const s of ['Commentaire du plat', 'Commentaire pour ce plat', 'Commentaire pour toute la commande'])
    assert.equal(lang.split("'" + s + "'").length - 1, 2, s + ' in EN and AR');
});
ok('the comment box keeps dark ink on its light sheet when the tablet is in dark mode', () => {
  /* Jon's Burgers, 3 Dec: the textarea set a white background and no colour, so on a
     dark-mode iPad it took the dark scheme's white field text: white on white. */
  const src = read('assets/caisse/counter-flow.js');
  const rule = (src.match(/\.cf-text\{[^}]*\}/) || [''])[0];
  assert.match(rule, /background:#fff/);
  assert.match(rule, /(^|[;{])color:#0A0F0D/, 'textarea ink is set, not inherited from the scheme');
  assert.match(rule, /-webkit-text-fill-color:#0A0F0D/, 'Safari fill colour too');
  assert.match(src, /\.cf-veil\{color-scheme:light/, 'the sheet is a light surface for the UA');
});
console.log(`dish-note-test: ${n} checks passed`);
