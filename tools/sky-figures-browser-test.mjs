#!/usr/bin/env node
// The figures of the home page under the living sky (assets/sky/figures.js): « Il vous reste », the time in the
// kitchen, and what each figure is made of, opened under its own row. Every number is checked against the page it
// comes from (Marge réelle, the reports, the shop's own tickets), and every other link of the home leads to a page.
import assert from 'node:assert/strict';
import { harness, sleep } from './surface-matrix-lib.mjs';
import { openStore } from './page-template-lib.mjs';

const h = await harness('sky-figures');
const soon = async (check, ms = 9000) => { const end = Date.now() + ms; for (;;) { try { return await check(); } catch (e) { if (Date.now() > end || e.code !== 'ERR_ASSERTION') throw e; await sleep(150); } } };
const near = (a, b, why, by = 1) => assert.ok(Math.abs(a - b) <= by, `${why}: ${a} / ${b}`);
const row = (page) => page.evaluate(() => Object.fromEntries([...document.querySelectorAll('.ns-f')].map((e) => [e.dataset.fig, { v: window.KiwiSkyHome.val((e.querySelector('.v').firstChild || {}).textContent || ''), text: e.innerText, open: e.getAttribute('aria-expanded') === 'true', button: e.localName === 'button' }])));
const pane = (page) => page.evaluate(() => { const L = document.querySelectorAll('.nf:not(.bye)'), p = L[0]; if (!p) return null; const n = (e) => { const t = e.textContent; return (/[−-]\s*\d/.test(t) ? -1 : 1) * Math.abs(window.KiwiSkyHome.val(t.replace(/[−-]/g, ''))); }, on = document.querySelector('.ns-f.is'), a = on.getBoundingClientRect(), b = p.getBoundingClientRect();
  return { all: L.length, key: on.dataset.fig, say: p.querySelector('.s').textContent, sub: (p.querySelector('.t') || {}).textContent || '', rows: [...p.querySelectorAll('li')].map((e) => [e.className, e.querySelector('span').firstChild.textContent, n(e.querySelector('b:last-child'))]), gap: b.top - a.bottom, wide: p.scrollWidth - p.clientWidth, head: b.top, left: document.querySelectorAll('.nf.bye').length, go: (p.querySelector('.ns-l') || { dataset: {} }).dataset.to || '' }; });
const press = (page, k) => page.evaluate((k) => document.querySelector(`.ns-f[data-fig="${k}"]`).click(), k);

try {
  await Promise.all([['wide', 'fr'], ['phone', 'ar']].map(([size, lang]) => h.S.run(['café', size, lang].join(' '), async (t) => {
    const { ctx, page } = await openStore(h, 'cafe', { size, lang, locale: lang, data: { storage: { kiwiSky: '1' } } }); t.defer(() => ctx.close()); t.watch(page); await page.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'no-preference' }]);
    await page.waitForFunction(() => document.documentElement.classList.contains('sk-ready') && window.KiwiSkyHome.data, { timeout: 25000 });

    t.step('« Il vous reste » is the last line of Marge réelle; the time in the kitchen is the kitchen report');
    await soon(async () => { const r = await row(page); assert.ok(r.kept && r.kept.v > 0 && r.kitchen && r.kitchen.v > 0, JSON.stringify(Object.keys(r))); });
    const M = await page.evaluate(() => { const c = window.KiwiMarge.collect('aujourdhui'), V = Object.fromEntries(c.wf.rows.map((r) => [r.key, r.value])), T = window.KiwiSkyBooks.tickets(...window.KiwiDateRange.bounds('aujourdhui')); return { V, orders: T.length, max: Math.max(...T.map((r) => r.amount)), sold: T.reduce((n, r) => n + r.amount, 0), kitchen: window.KiwiSkyBooks.peek('kitchen').totals.cur.avg, goal: window.KiwiDateRange.home().goal.goal }; });
    const R = await row(page); near(R.kept.v, M.V.net, 'what is left'); near(R.kitchen.v, M.kitchen / 60, 'the kitchen', .5); near(R.tx.v, M.orders, 'orders', 0); assert.equal(R.ratio, undefined, 'the payments are drawn whole lower down');

    t.step('it opens right under its row, and its lines add up to it'); await press(page, 'kept'); await soon(async () => { const p = await pane(page); assert.ok(p); assert.equal(p.key, 'kept'); assert.equal(p.left, 0); });
    let p = await pane(page); assert.ok(p.gap >= 0 && p.gap < 60, `${p.gap}`); assert.ok(p.wide <= 1); near(p.rows[0][2], M.sold, 'sold'); assert.match(p.rows.at(-1)[0], /end/); assert.equal(p.rows.slice(0, -1).reduce((n, r) => n + r[2], 0), p.rows.at(-1)[2]); near(p.rows.at(-1)[2], M.V.net, 'left'); [M.V.goods, M.V.labour, M.V.fixed].forEach((v) => assert.ok(p.rows.some((r) => Math.abs(-r[2] - v) <= 1), `${v}`)); assert.equal(p.go, 'marge');

    t.step('another figure takes its place; every one says something true'); await press(page, 'tx'); await soon(async () => { const q = await pane(page); assert.equal(q.key, 'tx'); assert.equal(q.all, 1); assert.equal(q.left, 0); }); p = await pane(page); assert.equal(p.rows.reduce((n, r) => n + r[2], 0), M.orders);
    await press(page, 'panier'); await soon(async () => assert.equal((await pane(page)).key, 'panier')); p = await pane(page); near(Math.max(...(p.say.match(/\d[\d\s\u00a0\u202f.,]*/g) || ['0']).map((x) => +x.replace(/[^\d]/g, ''))), M.max, 'the largest one'); assert.equal(p.go, 'transactions');
    await press(page, 'marge'); await soon(async () => { const q = await pane(page); assert.equal(q.key, 'marge'); assert.equal(q.rows.length, 5); assert.ok(q.rows.every((r, i) => r[2] > 0 && (!i || r[2] <= q.rows[i - 1][2]))); });
    await press(page, 'kitchen'); await soon(async () => { const q = await pane(page); assert.equal(q.key, 'kitchen'); assert.ok(q.rows.length > 1 && !q.rows.some((r) => /object/.test(r[1]))); assert.ok(q.head > 0, 'its top is on the screen'); });

    t.step('three presses in a row: only the last one stays; the same one again, or Escape, closes it'); await page.evaluate(async () => { for (const k of ['kept', 'tx', 'goal']) { document.querySelector(`.ns-f[data-fig="${k}"]`).click(); await new Promise((r) => setTimeout(r, 80)); } }); await soon(async () => { const q = await pane(page); assert.equal(q.all, 1); assert.equal(q.key, 'goal'); assert.equal(q.left, 0); });
    await press(page, 'goal'); await soon(async () => assert.equal(await pane(page), null)); await press(page, 'goal'); await soon(async () => assert.ok(await pane(page))); await page.keyboard.press('Escape'); await soon(async () => assert.equal(await pane(page), null)); assert.equal(await page.evaluate(() => document.documentElement.dataset.sky), 'home');

    t.step('the goal is changed where it is read'); await press(page, 'goal'); await soon(async () => assert.ok(await page.evaluate(() => !!document.querySelector('.nf [data-fig-edit]')))); await page.evaluate(() => document.querySelector('.nf [data-fig-edit]').click()); await page.waitForSelector('.nf form input'); await page.evaluate(() => { const i = document.querySelector('.nf form input'); i.value = '20 000'; i.form.requestSubmit(); });
    await soon(async () => { assert.equal(await page.evaluate(() => window.KiwiDateRange.home().goal.goal), 20000); near((await row(page)).goal.v, M.sold / 200, 'its share', 1); assert.equal(await page.evaluate(() => !!document.querySelector('.nf form')), false); });

    t.step('someone who is not the owner never reads what is left, by no figure and by no door'); await press(page, 'kept'); await soon(async () => assert.equal((await pane(page)).key, 'kept'));
    await page.evaluate(() => { window.__kiwiRole = 'manager'; const D = window.KiwiSkyHome.data; window.KiwiDateRange.setDateRange(window.KiwiDateRange.getDateRange()); return !!D; }); await soon(async () => { const r = await row(page); assert.equal(r.kept, undefined); assert.equal(await pane(page), null); assert.ok(r.tx.button); });
    assert.deepEqual(await page.evaluate(() => { const b = document.querySelector('.ns-f[data-fig="tx"]'), was = b.dataset.fig, out = []; for (const k of ['kept', 'seuil']) { b.dataset.fig = k; b.click(); out.push(document.querySelectorAll('.nf:not(.bye)').length); } b.dataset.fig = was; return out; }), [0, 0]);
    await press(page, 'goal'); await soon(async () => assert.equal((await pane(page)).key, 'goal')); assert.equal(await page.evaluate(() => !!document.querySelector('.nf [data-fig-edit]')), false); await press(page, 'goal');
    await page.evaluate(() => { window.__kiwiRole = 'owner'; window.KiwiDateRange.setDateRange(window.KiwiDateRange.getDateRange()); }); await soon(async () => assert.ok((await row(page)).kept));

    t.step('every other link of the home opens a page this shop has'); const lost = await page.evaluate(() => [...document.querySelectorAll('.ns [data-to], .vexel-report-btn')].filter((b) => !(b.dataset.to || '').split(',').some((k) => window.KiwiSkyPages[k] || window.KiwiSkyLive.add(k))).map((b) => b.textContent)); assert.deepEqual(lost, []);
    await page.evaluate(() => document.querySelector('[data-ns="stock"] [data-go="sup"]').click()); await soon(async () => assert.equal(await page.evaluate(() => (document.querySelector('.sk-own.is') || { dataset: {} }).dataset.own), 'stock'));
  })));
} finally { await h.close(); }
await h.S.finish();
