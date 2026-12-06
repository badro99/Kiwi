#!/usr/bin/env node
/* Service par plats sur le téléphone du serveur (God mode › courseMenu,
 * « Course menu », éteint par défaut). The real assets/serveur-courses.js runs
 * in vm against a small stub of the waiter core's state. What this holds:
 *   · switch off: nothing is held, the core sends exactly as before;
 *   · switch on: « Lancer » sends the first course only, the later ones wait,
 *     are announced (`following` with crs) and become committed; a second
 *     starter still goes; « Réclamer les plats » sends the mains as a suite
 *     and announces the desserts; a dessert ordered after the mains, with
 *     nothing else waiting, goes at once; the category's own course beats the
 *     name guess; a formula travels whole at its first course;
 *   · the chef's « Lancer » (following[].fire) makes the phone that holds the
 *     lines call the course, once;
 *   · the core carries the hooks line for line (typeof-guarded), the page
 *     loads the file on demand, and every new word has EN and AR.
 * Run: node tools/course-menu-serveur-test.mjs */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import serveurSource from './serveur-source.cjs';

let n = 0;
const ok = async (name, fn) => { await fn(); n++; console.log('  ✓ ' + name); };
const read = (f) => fs.readFileSync(f, 'utf8');
const SRC = read('assets/serveur-courses.js');

function world() {
  const sent = [];
  const ctx = {
    console, Map, Set, Math, Number, String, Array, Promise, JSON, Object,
    setTimeout: (fn) => { fn(); return 0; }, setInterval: () => 0,
    localStorage: { getItem: () => null, setItem() {} },
    fetch: () => Promise.reject(new Error('no network in test')),
    document: { listeners: {}, addEventListener(type, fn) { (this.listeners[type] = this.listeners[type] || []).push(fn); }, querySelector: () => null },
    SV_DEMO: false, svSlug: () => '',
    activeTableId: null, tables: { T1: { status: 'ka-yaklo', covers: 2 } },
    tableOrders: { T1: [] }, dirtyOrders: new Set(),
    svCats: [
      { id: 'entrees', name: 'Entrées' }, { id: 'plats', name: 'Plats du jour' },
      { id: 'desserts', name: 'Desserts' }, { id: 'boissons', name: 'Boissons' },
      { id: 'salades', name: 'Salades', course: 2 }, { id: 'tajines', name: 'Tajines', course: 0 },
    ],
    menuItems: [
      { id: 'soupe', cat: 'entrees' }, { id: 'tajine', cat: 'plats' }, { id: 'tarte', cat: 'desserts' },
      { id: 'the', cat: 'boissons' }, { id: 'cesar', cat: 'salades' }, { id: 'tj', cat: 'tajines' },
      { id: 'menu', cat: 'plats' },
    ],
    svFormulaItems: [],
    toast() {}, employeeTranslation: (s) => s, esc: (s) => String(s),
    renderTableDetail() {}, svTouchDrafts() {}, publishServiceTableState() {},
  };
  ctx.svSendOrder = (tableId) => {
    const all = ctx.tableOrders[tableId];
    const going = all.filter((l) => Math.max(0, l.qty - (l.sentQty || 0)) > 0 && !ctx.svCourseSkip(tableId, l, all));
    const extra = ctx.svCoursePending(tableId);
    sent.push({ lines: going.map((l) => ({ id: l.id, crs: (() => { const p = {}; ctx.svCourseLine(p, l, all); return p.crs; })() })), ...extra });
    going.forEach((l) => { l.sentQty = l.qty; });
    return Promise.resolve({ ok: true });
  };
  vm.createContext(ctx);
  vm.runInContext(SRC, ctx, { filename: 'assets/serveur-courses.js' });
  const on = (v) => vm.runInContext('svCourseFlag = ' + JSON.stringify(v), ctx);
  return { ctx, sent, on };
}
const line = (id, qty = 1, extra = {}) => ({ uid: id + '-' + Math.random().toString(36).slice(2, 6), id, name: id, qty, sentQty: 0, sourceLocal: true, ...extra });

console.log('course-menu-serveur-test');

await ok('courseGuess reads the usual category names', () => {
  const { ctx } = world();
  assert.equal(ctx.svCourseGuess('Entrées froides'), 1);
  assert.equal(ctx.svCourseGuess('Nos plats'), 2);
  assert.equal(ctx.svCourseGuess('Tajines'), 2);
  assert.equal(ctx.svCourseGuess('Desserts maison'), 3);
  assert.equal(ctx.svCourseGuess('Boissons chaudes'), 0);
});

await ok('switch off: nothing is held', () => {
  const { ctx, on } = world();
  on(false);
  const all = ctx.tableOrders.T1 = [line('soupe'), line('tajine'), line('tarte')];
  assert.ok(all.every((l) => !ctx.svCourseHeld('T1', l, all)));
  assert.deepEqual({ ...ctx.svCoursePending('T1') }, {});
});

await ok('first « Lancer » sends starters and drinks, announces and commits the rest', async () => {
  const { ctx, sent, on } = world();
  on(true);
  ctx.tableOrders.T1 = [line('soupe', 2), line('tajine', 2), line('tarte'), line('the', 2)];
  await ctx.svSendOrder('T1');
  assert.deepEqual(sent[0].lines.map((l) => [l.id, l.crs]), [['soupe', 1], ['the', undefined]]);
  assert.equal(sent[0].course, undefined, 'a first send is not a suite');
  assert.deepEqual(sent[0].following.map((f) => [f.name, f.qty, f.crs]), [['tajine', 2, 2], ['tarte', 1, 3]]);
  assert.ok(ctx.tableOrders.T1.filter((l) => l.id === 'tajine' || l.id === 'tarte').every((l) => l.committed));
});

await ok('a second starter still goes, the mains keep waiting', async () => {
  const { ctx, sent, on } = world();
  on(true);
  ctx.tableOrders.T1 = [line('soupe'), line('tajine'), line('tarte')];
  await ctx.svSendOrder('T1');
  ctx.tableOrders.T1.push(line('soupe'));
  await ctx.svSendOrder('T1');
  assert.deepEqual(sent[1].lines.map((l) => l.id), ['soupe']);
  assert.ok(ctx.svCourseNothingFresh('T1', ctx.tableOrders.T1), 'only waiting courses are left: no « Lancer »');
});

await ok('« Réclamer les plats » sends the mains as a suite and announces the desserts', async () => {
  const { ctx, sent, on } = world();
  on(true);
  ctx.tableOrders.T1 = [line('soupe'), line('tajine'), line('tarte')];
  await ctx.svSendOrder('T1');
  const res = await ctx.svCourseFire('T1', 2);
  assert.ok(res.ok);
  const suite = sent[1];
  assert.equal(suite.course, 'suite');
  assert.deepEqual(suite.lines.map((l) => [l.id, l.crs]), [['tajine', 2]]);
  assert.deepEqual(suite.following.map((f) => [f.name, f.crs]), [['tarte', 3]]);
  const all = ctx.tableOrders.T1;
  assert.ok(ctx.svCourseHeld('T1', all.find((l) => l.id === 'tarte'), all), 'desserts wait after the mains');
});

await ok('a dessert ordered after the mains, nothing else waiting, goes at once', async () => {
  const { ctx, sent, on } = world();
  on(true);
  ctx.tableOrders.T1 = [line('soupe'), line('tajine')];
  await ctx.svSendOrder('T1');
  await ctx.svCourseFire('T1', 2);
  ctx.tableOrders.T1.push(line('tarte'));
  await ctx.svSendOrder('T1');
  assert.deepEqual(sent[2].lines.map((l) => [l.id, l.crs]), [['tarte', 3]]);
  assert.equal(sent[2].following, undefined);
});

await ok('the category course beats the guess, and the waiter can move a dish', async () => {
  const { ctx, sent, on } = world();
  on(true);
  ctx.tableOrders.T1 = [line('soupe'), line('cesar'), line('tj'), line('tajine', 1, { crs: 1 })];
  await ctx.svSendOrder('T1');
  assert.deepEqual(sent[0].lines.map((l) => [l.id, l.crs]), [['soupe', 1], ['tj', undefined], ['tajine', 1]]);
  assert.deepEqual(sent[0].following.map((f) => f.name), ['cesar']);
});

await ok('a formula travels whole at its first course', async () => {
  const { ctx, sent, on } = world();
  on(true);
  ctx.tableOrders.T1 = [
    line('menu', 1, { kind: 'formula', formulaUid: 'f1' }),
    line('soupe', 1, { kind: 'formula-part', formulaUid: 'f1' }),
    line('tajine', 1, { kind: 'formula-part', formulaUid: 'f1' }),
    line('tarte'),
  ];
  await ctx.svSendOrder('T1');
  assert.deepEqual(sent[0].lines.map((l) => [l.id, l.crs]), [['menu', 1], ['soupe', 1], ['tajine', 1]]);
  assert.deepEqual(sent[0].following.map((f) => f.name), ['tarte']);
});

await ok('Encaisser first calls what is still waiting', async () => {
  const { ctx, sent, on } = world();
  on(true);
  ctx.tableOrders.T1 = [line('soupe'), line('tajine'), line('tarte')];
  await ctx.svSendOrder('T1');
  assert.equal(ctx.svCourseFireAll('T1', 'pay'), true);
  await new Promise((r) => setImmediate(r));
  assert.equal(sent[1].course, 'suite');
  assert.deepEqual(sent[1].lines.map((l) => l.id), ['tajine', 'tarte']);
  assert.equal(ctx.svCourseFireAll('T1', 'pay'), false, 'nothing left to call');
});

await ok('the chef’s « Lancer » is honoured once, by the phone that holds the lines', async () => {
  const { ctx, sent, on } = world();
  on(true);
  ctx.tableOrders.T1 = [line('soupe'), line('tajine'), line('tarte')];
  await ctx.svSendOrder('T1');
  const ticket = { id: 'ord-abc123', following: [{ name: 'tajine', qty: 1, crs: 2, fire: 1700000000000 }, { name: 'tarte', qty: 1, crs: 3 }] };
  ctx.svCourseFireRequest(ticket, 'T1');
  ctx.svCourseFireRequest(ticket, 'T1');
  await new Promise((r) => setImmediate(r));
  assert.equal(sent.length, 2, 'one réclame for one request');
  assert.deepEqual(sent[1].lines.map((l) => l.id), ['tajine']);
  ctx.svCourseFireRequest({ id: 'ord-other1', following: [{ name: 'x', crs: 2, fire: 1 }] }, 'T2');
  await new Promise((r) => setImmediate(r));
  assert.equal(sent.length, 2, 'a table this phone does not hold is left to the till');
});

await ok('the core asks through one synchronous event, and reads no name from the file', () => {
  /* Toute l'app, remise dans l'ordre d'origine : le noyau et ses parties. */
  const core = serveurSource();
  assert.match(core, /const svCourseAsk = \(op, d\) => \{ const ev = new CustomEvent\('kiwi-serveur-course', \{ detail: \{ op, \.\.\.d \} \}\); try \{ document\.dispatchEvent\(ev\); \} catch \(_\) \{\} return ev\.detail\.out; \};/);
  for (const op of ['held', 'line', 'pending', 'fire-all']) assert.ok(core.includes(`svCourseAsk('${op}'`), op);
  assert.match(core, /\.\.\.\(pending\.course \? \{ course: pending\.course \} : \{\}\), \.\.\.\(pending\.following \? \{ following: pending\.following \} : \{\}\)/);
  const runtime = core;
  for (const op of ['fire-request', 'decorate', 'nothing-fresh']) assert.ok(runtime.includes(`svCourseAsk('${op}'`), op);
  assert.ok(runtime.includes("...(line.crs ? { crs: line.crs } : {})"), 'canonical lines keep their course');
  for (const text of [core]) assert.ok(!/\bsvCourse(Held|Skip|Line|Pending|FireAll|FireRequest|Decorate|NothingFresh)\b/.test(text), 'no direct reference to the lazy file');
  assert.ok(serveurSource.bundlesMatch(), 'each loaded bundle is exactly its files');
});

await ok('the event bridge answers held, pending and nothing-fresh', () => {
  const { ctx, on } = world();
  on(true);
  const all = ctx.tableOrders.T1 = [line('soupe'), line('tajine')];
  const ask = (op, d) => { const detail = { op, ...d }; ctx.document.listeners['kiwi-serveur-course'].forEach((fn) => fn({ detail })); return detail.out; };
  assert.equal(ask('held', { tableId: 'T1', l: all[1], all }), true);
  assert.equal(ask('held', { tableId: 'T1', l: all[0], all }), false);
  const payload = {}; ask('line', { payload, l: all[0], all }); assert.equal(payload.crs, 1);
  assert.equal(ask('nothing-fresh', { tableId: 'T1', all }), false);
  assert.deepEqual(ask('pending', { tableId: 'T1' }).following.map((f) => f.name), ['tajine']);
  on(false);
  assert.equal(ask('held', { tableId: 'T1', l: all[1], all }), false, 'off: the core sends as before');
});

await ok('the page loads the file on demand and every word is translated', () => {
  const html = read('kiwi-serveur.html');
  assert.match(html, /s\.src = 'assets\/serveur-courses\.js\?v=\d+'/);
  assert.ok(!/<script[^>]*src="assets\/serveur-courses\.js/.test(html), 'no new script tag: the page is at its cap');
  const lang = read('assets/serveur-lang.js');
  const g = { window: {} };
  vm.createContext(g); vm.runInContext(lang, g);
  const T = g.window.KiwiServeurLang.translations;
  const words = ['Entrées', 'Plats', 'Desserts', 'Sans service', 'Entrée', 'Plat', 'Dessert', 'Direct', 'En attente', 'À envoyer', 'Envoyé', 'Service',
    'Réclamer les entrées', 'Réclamer les plats', 'Réclamer les desserts'];
  for (const w of words) { assert.ok(T.en[w], 'en · ' + w); assert.ok(T.ar[w], 'ar · ' + w); }
  const P = g.window.KiwiServeurLang.patterns;
  for (const s of ['Table 7 · Entrées réclamées', 'Table 7 · Plats réclamés', 'Table 7 · Desserts lancés par la cuisine']) {
    assert.ok(P.some(([re]) => re.test(s)), 'pattern · ' + s);
  }
  assert.ok(!/—/.test(SRC) && !/font-style:\s*italic/.test(html.slice(html.indexOf('.td-course-head'))), 'no em dash, no italics');
});

console.log(`✓ course-menu-serveur-test : ${n} checks`);
