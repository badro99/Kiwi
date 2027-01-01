#!/usr/bin/env node
// Dépenses under the living sky (assets/sky/spend.js): what is pressed answers where it was pressed.
// A family opens in its own block with its true figures (against the expenses the page holds, read through
// the shop's own page), a day of the chart and a supplier open a small window of their purchases, and
// nothing of what is shown is far from the finger. The sums are checked line by line, not by their looks.
import assert from 'node:assert/strict';
import { harness, sleep } from './surface-matrix-lib.mjs';
import { openStore } from './page-template-lib.mjs';

const h = await harness('sky-spend');
const soon = async (check, ms = 8000) => { const end = Date.now() + ms; for (;;) { try { return await check(); } catch (e) { if (Date.now() > end || e.code !== 'ERR_ASSERTION') throw e; await sleep(150); } } };
const near = (a, b, why) => assert.ok(Math.abs(a - b) <= 1, `${why}: ${a} / ${b}`);
/* the month as the shop's page holds it, and the month before up to the same date */
const books = (page) => page.evaluate(async () => { const d = {}; dispatchEvent(new CustomEvent('kiwi:expense-month', { detail: d })); const rows = d.rows(), last = d.month === d.today.slice(0, 7) ? +d.today.slice(8) : 31, before = await new Promise((ok) => d.before((R) => ok((R || []).filter((r) => +r.date.slice(8) <= last).map((r) => ({ cat: r.category, cents: r.amountCents })))));
  return { rows, before, cats: [...document.querySelectorAll('.dash-genpage .xp-cat')].map((b) => [b.dataset.xpFilter, b.querySelector('.xp-cat-name').textContent.trim()]) }; });
/* the open block: what it says, and where it stands */
const open = (page) => page.evaluate(() => {
  const n = (e) => window.KiwiSkyHome.val(e.textContent), i = document.querySelector('.sk-own.is .pg-share .in:not(.bye)'); if (!i) return null; const c = i.parentElement.getBoundingClientRect(), b = i.closest('.sk-in').getBoundingClientRect();
  return { all: document.querySelectorAll('.pg-share .in:not(.bye)').length, cat: document.querySelector('.pg-share .hd[aria-expanded="true"]').dataset.cut, said: i.querySelector('header p').textContent, under: i.querySelector('header small').textContent, who: [...i.querySelectorAll('.who strong')].map(n), lines: [...i.querySelectorAll('[data-paper]')].map((x) => [x.dataset.paper, n(x.querySelector('strong'))]), more: (i.querySelector('.all') || {}).textContent || '', seen: c.top >= b.top - 2 && c.top < innerHeight - 200, rest: i.scrollWidth - i.clientWidth, moving: document.querySelector('.pg-share').getAnimations({ subtree: true }).filter((a) => a.playState === 'running').length };
});
const press = (page, sel, at = 0) => page.evaluate((s, i) => { const e = document.querySelectorAll(s)[i]; e.scrollIntoView({ block: 'center' }); e.click(); }, sel, at);

try {
  await Promise.all([['wide', 'fr'], ['phone', 'ar']].map(([size, lang]) => h.S.run(['café', size, lang].join(' '), async (t) => {
    const { ctx, page } = await openStore(h, 'cafe', { size, lang, locale: lang, data: { storage: { kiwiSky: '1' } } }); t.defer(() => ctx.close()); t.watch(page); await page.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'no-preference' }]);
    await page.waitForFunction(() => document.documentElement.classList.contains('sk-ready') && window.KiwiSkyHome.data, { timeout: 25000 });
    /* on the phone one stays a moment on the home: the page's file has come by itself, and the press writes the page at once; on the computer one is quicker than it */
    if (size === 'phone') { t.step('its file comes while nobody touches anything'); await page.waitForFunction(() => document.querySelector('script[src*="expenses/index.js"]') && !/load\(/.test(String(window.Kiwi.handlers['nav-expenses'])), { timeout: 15000 }); assert.equal(await page.evaluate(() => document.documentElement.dataset.sky), 'home'); }
    await page.evaluate(() => document.querySelector('.sidebar [data-nav="expenses"], .sidebar [data-action="nav-expenses"]').click()); if (size === 'phone') assert.equal(await page.evaluate(() => window.Kiwi.activePage), 'expenses', 'written with the press'); await page.waitForFunction(() => document.querySelector('.sk-own.is .pg-share .hd'), { timeout: 15000 }); await sleep(900);
    const M = await books(page), key = (name) => M.cats.find((c) => c[1] === name)[0], of = (k) => M.rows.filter((r) => r.cat === k), total = (R) => R.reduce((a, r) => a + r.cents, 0) / 100, names = await page.evaluate(() => [...document.querySelectorAll('.pg-share .hd')].map((b) => b.dataset.cut)); assert.equal(names.length, M.cats.length);

    for (const [i, name] of names.entries()) {
      t.step(`family ${i + 1}: its suppliers, its latest purchases, the month before`); await press(page, '.pg-share .hd', i); await soon(async () => { const o = await open(page); assert.ok(o); assert.equal(o.cat, name); assert.equal(o.all, 1); assert.equal(o.moving, 0); assert.ok(o.under.trim()); });
      const o = await open(page), R = of(key(name)), by = {}; R.filter((r) => !r.raw).forEach((r) => { by[r.title] = (by[r.title] || 0) + r.cents / 100; }); const P = Object.values(by).sort((a, b) => b - a).slice(0, 4);
      assert.ok(o.seen, 'the block stands on the screen'); assert.ok(o.rest <= 1, 'nothing sticks out of it'); assert.deepEqual(o.lines.map((l) => l[0]), R.slice(0, 4).map((r) => r.id)); o.lines.forEach((l, k) => near(l[1], R[k].cents / 100, 'a purchase')); if (P.length > 1) o.who.forEach((v, k) => near(v, P[k], 'a supplier')); else assert.equal(o.who.length, 0); if (R.length > 4) assert.ok(o.more.includes(String(R.length)), o.more);
      const was = M.before.filter((r) => r.cat === key(name)).reduce((a, r) => a + r.cents, 0) / 100; if (was) { assert.ok(o.under.replace(/[\s\u00a0\u202f.,]/g, '').includes(String(Math.round(was))), `${o.under} / ${was}`); const p = Math.abs(Math.round((total(R) / was - 1) * 100)); if (p >= 2) assert.ok(o.said.includes(String(p)), `${o.said} / ${p}`); }
    }
    t.step('Escape, or the same block again, closes it; the page stays'); await page.keyboard.press('Escape'); await soon(async () => assert.equal(await open(page), null)); assert.equal(await page.evaluate(() => !!document.querySelector('.sk-own.is[data-own="expenses"]')), true); await press(page, '.pg-share .hd', 0); await soon(async () => assert.ok(await open(page))); await press(page, '.pg-share .hd', 0); await soon(async () => assert.equal(await open(page), null)); await soon(async () => assert.equal(await page.evaluate(() => document.querySelectorAll('.pg-share .bye, .pg-share .was, .pg-share .roll').length), 0));

    t.step('three presses in a row: only the last one stays'); await page.evaluate(async () => { for (const i of [0, 2, 1]) { document.querySelectorAll('.pg-share .hd')[i].click(); await new Promise((r) => setTimeout(r, 90)); } }); await soon(async () => { const o = await open(page); assert.equal(o.all, 1); assert.equal(o.cat, names[1]); assert.equal(o.moving, 0); assert.equal(await page.evaluate(() => document.querySelectorAll('.pg-share .bye, .pg-share .was, .pg-share .roll').length), 0); });
    t.step('one of its lines opens that very purchase'); await press(page, '.pg-share .in:not(.bye) [data-paper]', Math.min(1, (await open(page)).lines.length - 1)); /* on the 1st of a month a family has a single purchase */ await soon(async () => assert.ok(await page.evaluate(() => !!(window.KiwiSkyPop && window.KiwiSkyPop.up)))); await page.keyboard.press('Escape'); await soon(async () => assert.equal(await page.evaluate(() => !!window.KiwiSkyPop.up), false));

    t.step('a day of the chart: its purchases, in a window from that day'); const day = Object.entries(M.rows.reduce((o, r) => { (o[r.date] = o[r.date] || []).push(r); return o; }, {})).sort((a, b) => b[1].length - a[1].length)[0]; await page.evaluate((d) => { const e = document.querySelector(`.sk-own.is .pg-days [data-key="d${d}"]`) || [...document.querySelectorAll('.sk-own.is .pg-days button')].find((b) => +b.dataset.key.slice(1) === d); e.scrollIntoView({ block: 'center' }); e.click(); }, +day[0].slice(8));
    const shown = () => page.evaluate(() => { const e = document.querySelector('.sp-see'); return e && { ids: [...e.querySelectorAll('[data-paper]')].map((x) => x.dataset.paper), sum: window.KiwiSkyHome.val(e.querySelector('.v b').textContent) }; }); await soon(async () => { const s = await shown(); assert.ok(s); assert.deepEqual(s.ids, day[1].map((r) => r.id)); near(s.sum, total(day[1]), 'the day'); }); await page.keyboard.press('Escape'); await soon(async () => assert.equal(await shown(), null));
    t.step('someone who is paid: every purchase of theirs'); await press(page, '.sk-own.is .pg-who [data-seek]', 0); const who = await page.evaluate(() => document.querySelector('.sk-own.is .pg-who [data-seek]').dataset.seek), W = M.rows.filter((r) => !r.raw && r.title === who); await soon(async () => { const s = await shown(); assert.ok(s); assert.deepEqual(s.ids, W.slice(0, 60).map((r) => r.id)); near(s.sum, total(W), 'the supplier'); });
  })));
} finally { await h.close(); }
await h.S.finish();
