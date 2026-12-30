#!/usr/bin/env node
/* « Menu » and « Recettes » under the living sky (assets/sky/page-menu.js, sample-recipes.js).
 * The sample café's recipes cost what its tickets already say; the Menu, Recettes and Analyse du menu give the same figures; a
 * recipe opens on what goes into one portion and its lines add up to its cost; what the menu brings in is the owner's alone; and
 * a round button is round from the first drawing. */
import assert from 'node:assert/strict';
import * as L from './page-template-lib.mjs';
import { harness } from './surface-matrix-lib.mjs';
const h = await harness('sky-recipes');
const zz = (t) => new Promise((r) => setTimeout(r, t)), num = (t) => parseFloat(String(t).replace(/[^\d,.−-]/g, '').replace(/\s/g, '').replace(',', '.').replace('−', '-'));
const open = async (t, extra = {}) => { const { ctx, page } = await L.openStore(h, 'cafe', { size: 'wide', lang: 'fr', locale: 'fr', data: { storage: { kiwiSky: '1', kiwiLang: 'fr' } }, ...extra }); t.defer(() => ctx.close()); t.watch(page); await page.waitForFunction(() => document.documentElement.classList.contains('sk-ready')); await zz(1200); return page; };
const go = async (page, tab) => { await page.evaluate(() => { if (window.KiwiSkyTrip.page !== 'menu') document.querySelector('.sidebar [data-nav="menu"]').click(); }); await zz(900); if (tab) { await page.evaluate((x) => window.Kiwi.handlers['rmw-tab']({ dataset: { tab: x } }), tab); await zz(700); } };

await h.S.run('the menu, its recipes and its analysis say the same thing', async (t) => {
  const page = await open(t);
  t.step('a sample recipe costs what the tickets already said');
  const R = await page.evaluate(() => { const B = window.KiwiRestaurantRecipes, C = window.KiwiDemoClock.card('cafeAtlas'); return window.KiwiMenuStore.items().map((i) => { const r = B.get(i.id, i.name), m = r && B.metrics(i, r), c = C.find((x) => x.all.includes(i.name)); return { n: i.name, ok: !!m && m.costComplete, c: m && m.theoreticalCost, was: c && c.cost, k: window.KiwiCost.of({ kind: 'menu', id: i.id, name: i.name }).mad }; }); });
  assert.equal(R.length, 15); R.forEach((x) => { assert.ok(x.ok, x.n + ' has a complete recipe'); assert.ok(Math.abs(x.c - x.was) < .006, `${x.n}: ${x.c} for ${x.was}`); assert.ok(Math.abs(x.k - x.was) < .006, `${x.n}: the shared cost is ${x.k}`); });

  t.step('the first drawing already has its icons');
  await page.evaluate(() => { window.__words = 0; new MutationObserver(() => { const a = document.querySelector('.sk-own[data-own="menu"] .lv-main .lv-acts'); if (a && /Actions des sections/.test(a.textContent)) window.__words += 1; }).observe(document.body, { childList: true, subtree: true, characterData: true }); });
  await go(page); assert.equal(await page.evaluate(() => window.__words), 0, 'a round button is never a word first');
  const F = await page.evaluate(() => Object.fromEntries([...document.querySelectorAll('.mn-f>*')].map((e) => [e.dataset.key, { v: e.querySelector('b').textContent, s: e.querySelector(':scope>span').textContent }]))), A = await page.evaluate(() => { const d = window.KiwiRestaurantMenuWorkspace.analysis.dishes(30), M = d.items.filter((x) => x.quadrant).sort((a, b) => b.profit - a.profit); return { best: M[0].profit, name: M[0].name, avg: d.left / d.net * 100, cold: d.items.filter((x) => !x.qty && !x.item.archived && x.item.avail !== false).map((x) => x.name), cost: d.cost, part: d.cost / d.costed * 100 }; });
  assert.equal(num(F.best.v), Math.round(A.best)); assert.ok(F.best.s.startsWith(A.name)); assert.equal(num(F.avg.v), Math.round(A.avg)); assert.equal(num(F.cold.v), A.cold.length); A.cold.forEach((n) => assert.ok(F.cold.s.includes(n), n));
  assert.deepEqual(await page.evaluate(() => [...document.querySelectorAll('.pg-dishes .tp.warn')].map((e) => e.closest('article').querySelector('h4').textContent)), A.cold, 'the dishes nobody buys say it on their card');

  t.step('Recettes: the same share, the dearest first, a portion that adds up'); await go(page, 'recipes');
  assert.equal(num(await page.evaluate(() => document.querySelector('.sk-own[data-own="menu"] .rp-big b').textContent)), Math.round(A.part));
  const C = await page.evaluate(() => [...document.querySelectorAll('.rc strong:not(.o)')].map((e) => e.textContent)); assert.equal(C.length, 15); C.map(num).forEach((v, i, S) => assert.ok(!i || S[i - 1] >= v, 'the dearest first'));
  await page.evaluate(() => [...document.querySelectorAll('.rc>.f')].slice(0, 2).forEach((b) => b.click())); await zz(700);
  const P = await page.evaluate(() => [...document.querySelectorAll('.rc.on')].map((r) => ({ c: r.querySelector('.f>strong').textContent, L: [...r.querySelectorAll('.rc-i strong')].map((e) => e.textContent) }))); assert.equal(P.length, 2, 'two lines stay open'); P.forEach((p) => assert.ok(Math.abs(p.L.reduce((n, x) => n + num(x), 0) - num(p.c)) < .03, `${p.L.join(' + ')} for ${p.c}`));
  await page.evaluate(() => document.querySelector('[data-mn="every"]').click()); await zz(400); const G = await page.evaluate(() => [...document.querySelectorAll('.ds-s .lv-n b')].map((e) => e.textContent)); assert.ok(Math.abs(G.reduce((n, x) => n + num(x), 0) - A.cost) <= G.length, 'the goods add up to what the analysis counts');
  await page.evaluate(() => { const i = document.querySelector('.sk-own[data-own="menu"] .lv-find input'); i.value = 'crème'; i.dispatchEvent(new Event('input', { bubbles: true })); }); await zz(700); assert.deepEqual(await page.evaluate(() => [...document.querySelectorAll('.rc .n b')].map((e) => e.textContent)), ['Crème brûlée']);

  t.step('a dish without its recipe is asked for'); await page.evaluate(() => { const i = document.querySelector('.sk-own[data-own="menu"] .lv-find input'); i.value = ''; i.dispatchEvent(new Event('input', { bubbles: true })); window.KiwiRestaurantRecipes.remove(window.KiwiMenuStore.items()[0].id); }); await zz(900);
  assert.deepEqual(await page.evaluate(() => [...document.querySelectorAll('.rc')].filter((r) => /Coût saisi/.test(r.textContent)).map((r) => r.querySelector('.n b').textContent)), [R[0].n], 'its typed cost is still there, and said to be typed');
  await page.evaluate(() => window.KiwiCost.setItemCost(window.KiwiMenuStore.items()[0].id, 0)); await zz(900);
  assert.deepEqual(await page.evaluate(() => [...document.querySelectorAll('.rc-t b')].map((e) => e.textContent)), [R[0].n]); assert.equal(await page.evaluate(() => document.querySelectorAll('.rc').length), 14);

  t.step('each figure leads to what it speaks of'); await go(page, 'menu'); await page.evaluate(() => document.querySelector('.mn-f [data-half="finance"]').click()); await zz(1200); assert.equal(await page.evaluate(() => window.KiwiSkyTrip.page), 'finance');
  await go(page, 'menu'); await page.evaluate(() => document.querySelector('.mn-f [data-mn="cold"]').click()); await zz(1200); assert.equal(await page.evaluate(() => window.KiwiSkyTrip.page), 'products');
});

await h.S.run('what the menu brings in is the owner’s alone', async (t) => {
  const page = await open(t); await page.evaluate(() => { window.__kiwiRole = 'manager'; }); await go(page);
  assert.ok(await page.evaluate(() => document.querySelectorAll('.pg-dishes article').length) >= 10, 'the manager has the menu'); assert.equal(await page.evaluate(() => document.querySelectorAll('.mn-f,.pg-dishes .tp').length), 0);
  await go(page, 'recipes'); assert.equal(await page.evaluate(() => document.querySelectorAll('.rc,.sk-own[data-own="menu"] .rp-big').length), 0); assert.ok(await page.evaluate(() => /Tajine/.test(document.querySelector('.sk-own[data-own="menu"]').textContent)), 'and today’s list of the recipes');
});
await h.S.finish();
