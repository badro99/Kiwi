#!/usr/bin/env node
// What does not sell, and what to do about it, under the living sky (assets/sky/unsold.js): the list is checked
// against the tickets of thirty days, every amount against the shop's own prices, costs and VAT, and each of the
// three ideas is carried through by real presses to what the menu holds afterwards.
import assert from 'node:assert/strict';
import { harness, sleep } from './surface-matrix-lib.mjs';
import { openStore } from './page-template-lib.mjs';

const h = await harness('sky-unsold');
const soon = async (check, ms = 9000) => { const end = Date.now() + ms; for (;;) { try { return await check(); } catch (e) { if (Date.now() > end || e.code !== 'ERR_ASSERTION') throw e; await sleep(150); } } };
const near = (a, b, why, by = 1) => assert.ok(Math.abs(a - b) <= by, `${why}: ${a} / ${b}`);
/* what the page shows */
const seen = (page) => page.evaluate(() => {
  const n = (t) => (String(t).match(/\d[\d\s\u00a0\u202f,]*/g) || []).map((x) => +x.replace(/[^\d]/g, '')), P = [...document.querySelectorAll('.un-p:not(.bye)')], own = document.querySelector('.sk-own.is'), wide = document.querySelector('.sk-in');
  return { page: own && own.dataset.own, say: own ? own.querySelector('.rs-say').textContent : '', cards: [...document.querySelectorAll('.un:not([hidden]) .un-c')].map((e) => ({ n: e.querySelector('b').textContent, open: e.getAttribute('aria-expanded') === 'true', off: e.classList.contains('off') })), panels: P.length, spill: wide ? wide.scrollWidth - wide.clientWidth : 0,
    ideas: P[0] ? [...P[0].querySelectorAll('article')].map((a) => { const b = a.querySelector('footer b'), s = b && b.querySelector('small'), k = a.querySelector('[data-un-do]'); return { t: a.querySelector('h4').textContent, says: n(a.querySelector('p').textContent), v: b ? n(b.firstChild.textContent)[0] : null, was: s ? n(s.textContent)[0] : null, k: k && k.dataset.unDo, best: a.classList.contains('k'), done: a.classList.contains('ok') }; }) : [] };
});
/* what the shop knows: thirty days of tickets, the menu, what each dish costs */
const books = (page) => page.evaluate(() => {
  const T = window.KiwiSkyBooks.tickets(...window.KiwiDateRange.bounds('trenteJours')), sold = new Map(); T.forEach((t) => t.lines.forEach((l) => sold.set(l.name, (sold.get(l.name) || 0) + l.qty)));
  return { sold: Object.fromEntries(sold), menu: window.KiwiMenuStore.items().map((x) => ({ id: x.id, n: x.name, p: x.price, archived: !!x.archived, combo: !!x.combo, items: x.formula ? x.formula.slots.flatMap((s) => s.choices.map((c) => c.itemId)) : [], net: window.KiwiCost.netOf(x.price), cost: (window.KiwiCost.of({ id: x.id, name: x.name }) || {}).mad })), promos: window.KiwiMenuStore.promos(), net100: window.KiwiCost.netOf(100) / 100 };
});
const act = (page, k) => page.evaluate((k) => document.querySelector(`.un-p:not(.bye) [data-un-do="${k}"]`).click(), k);
const save = (page) => page.evaluate(() => { const B = [...document.querySelectorAll('.pp button')].filter((b) => /Enregistrer|حفظ/.test(b.textContent)); B.at(-1).click(); });
const card = (page, i) => page.evaluate((i) => document.querySelectorAll('.un-c')[i].click(), i);

try {
  await Promise.all([['wide', 'fr'], ['phone', 'ar']].map(([size, lang]) => h.S.run(['café', size, lang].join(' '), async (t) => {
    const { ctx, page } = await openStore(h, 'cafe', { size, lang, locale: lang, data: { storage: { kiwiSky: '1' } } }); t.defer(() => ctx.close()); t.watch(page); await page.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'no-preference' }]);
    await page.waitForFunction(() => document.documentElement.classList.contains('sk-ready') && window.KiwiSkyHome.data, { timeout: 25000 }); await page.waitForSelector('.ns-prod .ns-still', { timeout: 15000 });

    t.step('the home page says how many, and leads to them'); const B = await books(page), never = B.menu.filter((x) => !x.archived && !x.combo && !B.sold[x.n]); assert.ok(never.length > 0 && never.length < 6, `${never.length}`); assert.ok(Object.keys(B.sold).length > 8, 'the rest did sell');
    await page.evaluate(() => document.querySelector('.ns-prod .ns-still').click()); const s = await soon(async () => { const s = await seen(page); assert.equal(s.page, 'products'); assert.equal(s.panels, 1); assert.ok(s.ideas.length > 1); return s; });
    assert.deepEqual(s.cards.map((c) => c.n).sort(), never.map((x) => x.n).sort(), 'exactly the dishes without one ticket'); assert.deepEqual(s.cards.map((c) => c.open), s.cards.map((_, i) => !i), 'the first one is open'); assert.ok(s.spill <= 1); assert.ok(lang === 'ar' || s.say.startsWith(String(never.length)), s.say); assert.equal(s.ideas.filter((x) => x.best).length, 1, 'one of them is advised');

    t.step('every amount comes from the prices, the costs and the VAT of the shop');
    for (let i = 0; i < s.cards.length; i++) {
      if (i) { await card(page, i); await soon(async () => { const q = await seen(page); assert.equal(q.panels, 1); assert.equal(q.cards[i].open, true); assert.equal(q.cards.filter((c) => c.open).length, 1); }); } const q = await seen(page), x = B.menu.find((y) => y.n === q.cards[i].n), pack = q.ideas.find((y) => y.k === 'pack'), less = q.ideas.find((y) => y.k === 'less');
      const mate = B.menu.find((y) => pack.t.includes(y.n)); assert.ok(mate && B.sold[mate.n] > 0, 'served with a dish that sells'); assert.equal(pack.was, x.p + mate.p); assert.ok(pack.v < pack.was && pack.v > mate.p); const more = pack.v * B.net100 - mate.net - x.cost; assert.ok(more > 0 && pack.says.some((v) => Math.abs(v - more) <= 1), `${more} / ${pack.says}`); assert.ok(pack.says.some((v) => Math.abs(v - Math.round(more) * 30) <= 1));
      assert.equal(less.was, x.p); near(less.v, x.p * .8, 'a fifth off', .5); near(less.says[0], less.v * B.net100 - x.cost, 'what is left of it');
    }

    t.step('the combo opens already written; once saved, the menu holds it and the page says so'); await card(page, 0); await soon(async () => assert.equal((await seen(page)).cards[0].open, true)); const x = B.menu.find((y) => y.n === s.cards[0].n), idea = (await seen(page)).ideas.find((y) => y.k === 'pack'); await act(page, 'pack'); await page.waitForSelector('.pp #ps-name, .pp input', { timeout: 9000 }); await sleep(900);
    assert.equal((await books(page)).menu.filter((y) => y.combo).length, B.menu.filter((y) => y.combo).length, 'nothing is created before it is saved'); await save(page); const made = await soon(async () => { const L = (await books(page)).menu.filter((y) => y.combo && y.items.includes(x.id)); assert.equal(L.length, 1); return L[0]; }); assert.equal(made.p, idea.v); assert.ok(made.n.includes(x.n)); await soon(async () => { const q = await seen(page); assert.ok(q.ideas[0].done && !q.ideas[0].k); assert.equal(q.ideas[0].v, idea.v); });

    t.step('the promotion says which dish, and touches that one only'); await page.waitForFunction(() => !document.querySelector('.pp'), { timeout: 9000 }); await act(page, 'less'); await page.waitForSelector('.pp .fm-pm', { timeout: 9000 }); await sleep(900); assert.ok(await page.evaluate((n) => document.querySelector('.pp .fm-pm').textContent.includes(n), x.n), 'the dish is named and chosen'); await save(page);
    await soon(async () => { const P = (await books(page)).promos.filter((p) => (p.items || []).includes(x.id)); assert.equal(P.length, 1); assert.deepEqual([P[0].kind, +P[0].value, !!P[0].all, P[0].items.length, (P[0].cats || []).length], ['percent', 20, false, 1, 0]); }); await soon(async () => assert.ok((await seen(page)).ideas.filter((y) => y.done).length === 2)); await page.waitForFunction(() => !document.querySelector('.pp'), { timeout: 9000 });

    t.step('taken off the menu, then put back'); await act(page, 'out'); await soon(async () => { assert.equal((await books(page)).menu.find((y) => y.id === x.id).archived, true); const q = await seen(page); assert.equal(q.cards[0].off, true); assert.equal(q.ideas.length, 1); assert.equal(q.panels, 1); });
    await act(page, 'out'); await soon(async () => { assert.equal((await books(page)).menu.find((y) => y.id === x.id).archived, false); const q = await seen(page); assert.equal(q.cards[0].off, false); assert.equal(q.ideas.length, 3); });

    t.step('presses in a row leave one panel; Escape closes it, then goes home'); await page.evaluate(async () => { for (const i of [1, 0, 1, 1, 0]) { document.querySelectorAll('.un-c')[i].click(); await new Promise((r) => setTimeout(r, 60)); } }); await soon(async () => { const q = await seen(page); assert.equal(q.panels, 1); assert.equal(await page.evaluate(() => document.querySelectorAll('.un-p').length), 1); assert.equal(q.cards[0].open, true); });
    await page.keyboard.press('Escape'); await soon(async () => { const q = await seen(page); assert.equal(q.panels, 0); assert.equal(q.page, 'products'); }); await page.keyboard.press('Escape'); await soon(async () => assert.equal(await page.evaluate(() => document.documentElement.dataset.sky), 'home'));

    t.step('someone who may not change the menu reads it and changes nothing'); await page.evaluate(() => { window.__kiwiRole = 'staff'; window.KiwiDateRange.setDateRange(window.KiwiDateRange.getDateRange()); }); await sleep(1500); const line = await page.$('.ns-prod .ns-still'); if (line) { await page.evaluate(() => document.querySelector('.ns-prod .ns-still').click()); await soon(async () => assert.equal((await seen(page)).page, 'products')); await sleep(1500); assert.equal(await page.evaluate(() => document.querySelectorAll('[data-un-do]').length), 0); }
  })));
} finally { await h.close(); }
await h.S.finish();
