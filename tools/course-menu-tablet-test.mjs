#!/usr/bin/env node
/* Service par plats sur l'écran cuisine distant (God mode › courseMenu,
 * « Course menu », éteint par défaut). assets/cuisine-courses.js, branché
 * dans kiwi-cuisine.html :
 *   · une annonce `following` qui porte `crs` devient un bloc grisé par
 *     service en attente, avec « Lancer les plats » (même au passe) ;
 *   · un service déjà demandé (`fire`, ou le geste de cet écran) montre
 *     « Demandé », bouton désactivé ;
 *   · un bon plus récent de la table qui réclame ou annonce ce service
 *     l'éteint sur l'ancien bon ;
 *   · « Lancer » poste { fireCourse: { id, crs } } sur /api/order/queue et
 *     revient en arrière sur un échec ;
 *   · une réclame porte la puce « Réclame · Plats » ;
 *   · sans `crs`, l'annonce « À suivre » d'avant ne change pas.
 * Le module réel tourne dans vm ; l'état S de la page est un petit bouchon.
 * Run: node tools/course-menu-tablet-test.mjs */
import cuisineSource from './cuisine-test-source.cjs';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

let n = 0;
const ok = async (name, fn) => { await fn(); n++; console.log('  ✓ ' + name); };
const read = (f) => fs.readFileSync(new URL('../' + f, import.meta.url), 'utf8');
const page = cuisineSource();
const mod = read('assets/cuisine-courses.js');
const plain = (v) => JSON.parse(JSON.stringify(v));   /* vm arrays are another realm's */
const esc = (s) => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

function harness(orders, fetchImpl, lang = 'fr') {
  const ctx = { window: {}, fetch: fetchImpl, notices: [], painted: 0 };
  vm.createContext(ctx);
  vm.runInContext(mod, ctx);
  const S = { orders };
  ctx.S = S;
  ctx.api = ctx.window.KiwiCuisineCourses({
    S, lang: () => lang, paint: () => { ctx.painted++; },
    notice: (m) => { ctx.notices.push(m); }, merchant: () => 'amira-cafe',
  });
  return ctx;
}
const entrees = {
  id: 'ord-a1b2c3d4', mode: 'table', table: '7', session: 's1', created_ts: 100,
  lines: [{ name: 'Harira', qty: 2, crs: 1 }],
  following: [{ name: 'Tajine', qty: 2, crs: 2 }, { name: 'Couscous', qty: 1, crs: 2 }, { name: 'Tarte', qty: 2, crs: 3 }],
};

await ok('the tablet loads the module and binds it to its own state', () => {
  assert.match(page, /<script src="assets\/cuisine-courses\.js\?v=\d+" defer><\/script>/);
  assert.match(page, /window\.KiwiCuisineCourses\(\{ S: S, lang: lang,/);
});

await ok('one block per waiting course, in order, items joined', () => {
  const w = harness({ [entrees.id]: entrees }).api.waiting(entrees);
  assert.deepEqual(plain(w.map((x) => x.crs)), [2, 3]);
  assert.equal(w[0].items, '2× Tajine, 1× Couscous');
  assert.equal(w[0].label, 'En attente · Plats');
  assert.equal(w[0].fire, 'Lancer les plats');
  assert.equal(w[1].fire, 'Lancer les desserts');
  assert.equal(w[0].requested, false);
});

await ok('a fire stamp from another screen reads as requested', () => {
  const o = { ...entrees, following: entrees.following.map((f) => (f.crs === 2 ? { ...f, fire: 123 } : f)) };
  const w = harness({ [o.id]: o }).api.waiting(o);
  assert.equal(w[0].requested, true);
  assert.equal(w[0].fire, 'Demandé');
  assert.equal(w[1].requested, false);
});

await ok('a later réclame of the plats hides them on the old ticket, its own announcement owns the desserts', () => {
  const suite = { id: 'ord-e5f6g7h8', mode: 'table', table: '7', session: 's1', created_ts: 200,
    lines: [{ name: 'Tajine', qty: 2, crs: 2, course: 'suite' }], following: [{ name: 'Tarte', qty: 2, crs: 3 }] };
  const { api } = harness({ [entrees.id]: entrees, [suite.id]: suite });
  assert.deepEqual(plain(api.waiting(entrees)), []);
  assert.deepEqual(plain(api.waiting(suite).map((x) => x.crs)), [3]);
  assert.equal(api.recallChip(suite), 'Réclame · Plats');
  assert.equal(api.recallChip({ lines: [{ name: 'X', course: 'suite' }] }), '');
});

await ok('without crs nothing changes: no course blocks, the old À suivre stays', () => {
  const legacy = { ...entrees, following: [{ name: 'Tajine', qty: 2 }] };
  const { api } = harness({ [legacy.id]: legacy });
  assert.equal(api.has(legacy), false);
  assert.deepEqual(plain(api.waiting(legacy)), []);
  assert.match(page, /else if \(following\.length && kind !== 'pass' && o\.mode === 'table'\) \{/);
  /* the page's real guard, run: the old « À suivre » strip steps aside only for course blocks */
  const guard = page.match(/if \(!following\.length \|\| kind === 'pass' \|\| o\.mode !== 'table' \|\| courseHas\(o\)\) return '';/)[0];
  const strip = new Function('following', 'kind', 'o', 'courseHas', guard + " return 'a-suivre';");
  const courseHas = (o) => api.has(o);
  assert.equal(strip(legacy.following, 'cook', legacy, courseHas), 'a-suivre');
  assert.equal(strip(entrees.following, 'cook', entrees, courseHas), '');
});

await ok('Lancer posts fireCourse and marks it requested at once', async () => {
  let body = null;
  const h = harness({ [entrees.id]: entrees }, (url, opts) => {
    assert.equal(url, '/api/order/queue');
    body = JSON.parse(opts.body);
    return Promise.resolve({ ok: true, json: () => Promise.resolve({ ok: true }) });
  });
  h.api.fire(entrees.id, '2');
  assert.deepEqual(body, { merchant: 'amira-cafe', fireCourse: { id: entrees.id, crs: 2 } });
  assert.equal(h.api.waiting(entrees)[0].requested, true);
  await new Promise((r) => setTimeout(r, 0));
  assert.equal(h.notices.length, 0);
  assert.equal(h.api.waiting(entrees)[0].requested, true);
});

await ok('a refused Lancer reverts and says so', async () => {
  const h = harness({ [entrees.id]: entrees }, () => Promise.resolve({ ok: false, json: () => Promise.resolve(null) }));
  h.api.fire(entrees.id, 2);
  await new Promise((r) => setTimeout(r, 0));
  assert.equal(h.api.waiting(entrees)[0].requested, false);
  assert.deepEqual(plain(h.notices), ['Le lancement n’est pas parti. Réessayez.']);
});

await ok('card() blocks: one per course, wired button, disabled once requested', () => {
  const o = { ...entrees, following: entrees.following.map((f) => (f.crs === 3 ? { ...f, fire: 9 } : f)) };
  const html = harness({ [o.id]: o }).api.html(o, esc);
  assert.equal((html.match(/class="tk-course"/g) || []).length, 2);
  assert.match(html, /data-fire-id="ord-a1b2c3d4" data-fire-course="2">Lancer les plats<\/button>/);
  assert.match(html, /data-fire-course="3" disabled>Demandé<\/button>/);
  assert.match(page, /if \(typeof courseHas === 'function' && courseHas\(o\)\) followingHtml = CC\(\)\.html\(o, esc\);/);
  assert.match(page, /var fireBtn = e\.target\.closest\('\[data-fire-course\]'\);/);
});

await ok('the 2027 kit ticket carries waiting blocks and the fire action', () => {
  assert.match(page, /waiting: CC\(\) \? CC\(\)\.waiting\(o\) : \[\],/);
  assert.match(page, /if \(action === 'fire'\) \{ if \(CC\(\)\) CC\(\)\.fire\(id, value && value\.item\); return; \}/);
  assert.match(page, /chips\.push\(\(CC\(\) && CC\(\)\.recallChip\(o\)\) \|\| kt\('kds\.suite'\)\)/);
});

await ok('the three languages name the three courses', () => {
  const en = harness({ [entrees.id]: entrees }, undefined, 'en').api.waiting(entrees);
  assert.equal(en[0].label, 'Waiting · Mains');
  assert.equal(en[0].fire, 'Fire mains');
  const ar = harness({ [entrees.id]: entrees }, undefined, 'ar').api.waiting(entrees);
  assert.equal(ar[0].label, 'بانتظار · الأطباق الرئيسية');
  assert.equal(ar[0].fire, 'أطلق الأطباق الرئيسية');
  const fired = { ...entrees, following: entrees.following.map((f) => (f.crs === 2 ? { ...f, fire: 123 } : f)) };
  assert.deepEqual(['en', 'ar'].map((l) => harness({ [fired.id]: fired }, undefined, l).api.waiting(fired)[0].fire), ['Requested', 'تم الطلب']);
  const recall = { id: 'ord-r', mode: 'table', table: '7', lines: [{ name: 'Tajine', qty: 2, crs: 2, course: 'suite' }] };
  assert.deepEqual(['en', 'ar'].map((l) => harness({ [recall.id]: recall }, undefined, l).api.recallChip(recall)), ['Recall · Mains', 'استدعاء · الأطباق الرئيسية']);
  const css = page.slice(page.indexOf('.tk-course {'), page.indexOf('.tk-course-fire:disabled'));
  assert.ok(!/italic|font-weight:\s*(700|800|900)|—/.test(css + mod), 'no italics, heavy weights or em dashes');
});

console.log(`course-menu tablet: ${n} checks passed`);
