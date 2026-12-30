#!/usr/bin/env node
// Rapports under the living sky (assets/sky/reports.js). Each of the thirteen reports is handed over as
// the shipped page would have written it, and set in new type: so every piece of text the shipped page
// writes (titles, figures, cells, notes, buttons) is on the new page, in the sample shops and in a true
// one. A bar is as long as its share, the days of a period add up to its net sales, and the period
// chosen here is the home page's.
import assert from 'node:assert/strict';
import { harness, sleep } from './surface-matrix-lib.mjs';
import { openStore } from './page-template-lib.mjs';
import { openShop } from './shop-world.mjs';

const h = await harness('sky-reports');
const soon = async (check, ms = 20000) => { const end = Date.now() + ms; for (;;) { try { return await check(); } catch (e) { if (Date.now() > end || e.code !== 'ERR_ASSERTION') throw e; await sleep(300); } } };
/* every text of the shipped page that is not on the new one; the drawn charts say theirs in their own way:
   where the sales stop is where their colour stops; a word the new look renames (assets/sky/words.js) is looked for under its new name */
const missing = (page) => page.evaluate(() => {
  const M = window.KiwiSkyPages.reports.state, flat = (t) => t.replace(/Orderpro/g, 'OrderPro').replace(/ · /g, ', ').replace(/\s+/g, ''), box = document.createElement('div'), out = []; box.innerHTML = M.html; const seen = flat(document.querySelector('.sk-own.is').textContent + (window.INSIDE || ''));
  const w = document.createTreeWalker(box, NodeFilter.SHOW_TEXT); let n; while ((n = w.nextNode())) { const t = window.KiwiSkyWords(n.data.trim()); if (!t || n.parentElement.closest('svg,style,.mn-cap,.rp-ax,.rp-peak,.rp-legend,.kt-axis,.call,.rp-heat')) continue; if (!seen.includes(flat(t)) && !flat(t).split(',').every((x) => seen.includes(x))) out.push(t.slice(0, 60)); }
  return { report: M.report, n: box.textContent.length, out: [...new Set(out)], over: document.querySelector('.sk-in').scrollWidth - document.querySelector('.sk-in').clientWidth, waits: M.loading };
});
/* the flow of the money is drawn when it is reached, and each branch says the rest once it is entered */
const inside = (page) => page.evaluate(async () => {
  window.INSIDE = ''; const fl = document.querySelector('.fl'), wait = (t) => new Promise((r) => setTimeout(r, t)); if (!fl) return 0; const b = fl.closest('.sk-in'); b.scrollTop += fl.getBoundingClientRect().top - 120; for (let i = 0; i < 40 && !window.KiwiSkyFlow.state.seen; i++) await wait(50);
  const K = [...fl.querySelectorAll('.fl-rows>button')].map((e) => e.dataset.k); for (const k of K) { fl.querySelector(`.fl-rows>button[data-k="${k}"]`).click(); await wait(60); window.INSIDE += fl.textContent; fl.querySelector('.sk-back').click(); await wait(260); } return K.length;
});
const each = async (page) => { const kinds = await page.evaluate(() => [...document.querySelectorAll('.rs-nav button')].map((b) => b.dataset.kind)); for (const k of kinds) { await page.evaluate((k) => document.querySelector(`.rs-nav [data-kind="${k}"]`).click(), k); await soon(async () => { const r = await missing(page); assert.equal(r.report, k); assert.equal(r.waits, false); if (k === 'summary' && r.out.length) { await inside(page); r.out = (await missing(page)).out; } assert.ok(r.n > 5, k + ' was read'); assert.deepEqual(r.out, [], k + ': nothing is missing'); assert.ok(r.over <= 0, k + ': nothing is wider than the screen'); }); } return kinds; };
const open = async (page) => { await page.evaluate(() => document.querySelector('.sidebar [data-nav="reports"]').click()); await page.waitForFunction(() => document.documentElement.dataset.sky === 'page' && window.KiwiSkyPages.reports.state && window.KiwiSkyPages.reports.state.html, { timeout: 25000 }); await sleep(900); };
try {
  await Promise.all([['cafe', 'wide', 'light'], ['boutique', 'phone', 'dark'], ['cafe', 'phone', 'light']].map(([store, size, theme]) => h.S.run([store, size, theme].join(' '), async (t) => {
    const { ctx, page } = await openStore(h, store, { size, theme, data: { storage: { kiwiSky: '1' } } }); t.defer(() => ctx.close()); t.watch(page);
    await page.waitForFunction(() => document.documentElement.classList.contains('sk-ready') && window.KiwiSkyHome.data, { timeout: 25000 }); await open(page);
    t.step('every report, word for word'); const kinds = await each(page); assert.ok(kinds.length >= 10, kinds.join());
    t.step('the same net as the home page, today and over seven days; the bars add up to it'); await page.evaluate(() => document.querySelector('.rs-nav [data-kind=summary]').click());
    for (const per of ['septJours', 'aujourdhui']) { await page.evaluate((r) => document.querySelector(`.rs-per [data-per="${r}"]`).click(), per); await soon(async () => { const r = await page.evaluate(() => { const d = window.KiwiSkyPages.reports.state.d; return { per: window.KiwiDateRange.getDateRange(), net: d.totals.cur.net, home: Math.round(window.KiwiDateRange.home().hero.amount * 100), sum: (d.hourly || d.series).reduce((n, x) => n + x.net, 0), report: d.report, p: d.period.preset }; }); assert.deepEqual([r.report, r.per, r.p], ['summary', per, per]); assert.equal(r.sum, r.net); assert.equal(r.net, r.home); }); }
    t.step('and the same margin as the home page'); assert.equal(await page.evaluate(() => { const c = window.KiwiSkyPages.reports.state.d.totals.cur, n = document.querySelector('.ns-figs').textContent.replace(/\s/g, ''); return n.includes(String(c.marginPct).replace('.', ',') + '%') || [0, 1, -1].some((x) => n.includes((Math.round(c.margin / 100) + x) + 'MAD')) ? 'same' : c.marginPct + ' ' + c.margin + ' / ' + n; }), 'same');
    t.step('in English too, a bar is as long as its share'); await page.evaluate(() => { window.KiwiI18n.setLang('en'); document.querySelector('.rs-nav [data-kind=products]').click(); });
    await soon(async () => { const r = await page.evaluate(() => { const M = window.KiwiSkyPages.reports.state; return { lang: document.querySelector('[data-x=print] span').textContent, report: M.report, bars: [...document.querySelectorAll('.rs-r:not(.total,.sub)>i')].map((e) => Math.round(+e.style.getPropertyValue('--p') * 1000)), share: M.d.rows.map((x) => Math.round(Math.max(1, Math.min(100, x.share)) * 10)) }; }); assert.deepEqual([r.lang, r.report], ['Print', 'products']); assert.deepEqual(r.bars, r.share); });
    t.step('the set menus, step by step: every choice is there, as long as its share'); await page.evaluate(() => {
      const c = (L) => L.map(([name, units, share, extras]) => ({ id: name, name, units, share, extras: extras || 0, prevUnits: units })), S = [{ label: 'Plat', skipped: 0, choices: c([['Tajine', 74, 40], ['Brochettes', 63, 34], ['Couscous', 47, 26, 4000]]) }, { label: 'Dessert', skipped: 22, skippedShare: 12, choices: c([['Flan', 70, 38], ['Fruits', 92, 50]]) }], F = { key: 'a', name: 'Formule du midi', site: '', units: 190, seen: 184, prevUnits: 165, sales: 1472000, prevSales: 1300000, extras: 42000, avg: 8000, slots: S, other: c([['Ancien plat', 3, 2]]), topCombo: { names: ['Tajine', 'Flan'], units: 38, share: 21 } }, M = window.KiwiSkyPages.reports.state, d = { rows: [F, { ...F, key: 'b', name: 'Petit déjeuner', topCombo: null }], steps: [S[0]], totals: { units: 380, prevUnits: 330, sales: 2944000, prevSales: 2600000, extras: 84000, share: 14.2 } }, e = new CustomEvent('kiwi-reports-ask', { detail: {} });
      document.dispatchEvent(e); e.detail.take({ ...M, report: 'formulas', html: window.KiwiReportViews.formulas(d, '') }); }); const fx = await missing(page); assert.equal(fx.report, 'formulas'); assert.deepEqual(fx.out, []); assert.ok(fx.over <= 0); assert.deepEqual(await page.evaluate(() => [...document.querySelectorAll('.rs-fx')[1].querySelectorAll('section:first-child div>i')].map((e) => Math.round(+e.style.getPropertyValue('--p') * 100))), [100, 85, 65]);
    t.step('opened by name, and back'); await page.keyboard.press('Escape'); await page.waitForFunction(() => document.documentElement.dataset.sky === 'home', { timeout: 25000 }); await page.evaluate(() => window.Kiwi.handlers['nav-reports']()); await page.waitForFunction(() => document.documentElement.dataset.sky === 'page' && document.querySelector('.sk-own[data-own=reports].is .rs-sec'), { timeout: 25000 }); assert.equal(await page.evaluate(() => /page-/.test(document.body.className)), false);
  })));
} finally { await h.close(); }

const shop = await openShop({ type: 'boutique', name: 'ciel-rapports' });
try {
  await h.S.run('a true shop: two sales, every report', async (t) => {
    const d = await shop.till(null, 'tablet', { printer: true }); await d.hit('^Ouvrir la caisse$'); await d.keys('500'); await d.hit('.', { sel: '[data-w=commit]' }); await d.until(() => !document.querySelector('k-cash-count')); await sleep(900);
    for (const id of ['p_foulard', 'p_ceinture']) { await d.hit('.', { sel: `[data-bq-item=${id}]` }); await sleep(400); if (await d.see('#bq-sheet-add')) await d.hit('.', { sel: '#bq-sheet-add' }); await sleep(400); await d.hit('^Encaisser'); await d.hit('.', { sel: '[data-bq-m=especes]' }); await d.hit('.', { sel: '#bq-cash-ok' }); await sleep(2000); }
    const o = await shop.dashboard(t, 'desktop', { storage: { kiwiSky: '1' } }), page = o.page; await page.waitForFunction(() => document.documentElement.classList.contains('sk-ready') && window.KiwiSkyHome.data, { timeout: 25000 }); await sleep(1500); await open(page); await page.evaluate(() => document.querySelector('.rs-per [data-per=aujourdhui]').click());
    await soon(async () => assert.equal(await page.evaluate(() => { const m = window.KiwiSkyPages.reports.state; return m.d && m.d.report === 'summary' && m.d.period.preset === 'aujourdhui' ? m.d.totals.cur.net : 0; }), 26950, 'the net is what the till took')); if (process.env.PIC) await page.screenshot({ path: process.env.PIC });
    await each(page);
    t.step('the owner’s money: put in, seen in the list, taken out again'); await page.evaluate(() => { window.INSIDE = ''; document.querySelector('.rs-nav [data-kind=summary]').click(); }); await page.waitForFunction(() => document.querySelector('.sk-own.is [data-rp-capital]'), { timeout: 25000 }); await page.evaluate(() => document.querySelector('.sk-own.is [data-rp-capital]').click()); await page.waitForFunction(() => document.querySelector('.pp.fm [data-i]'), { timeout: 25000 }); await sleep(700);
    const win = () => page.evaluate(() => ({ stats: [...document.querySelectorAll('.pp .fm-ss dd')].map((e) => window.KiwiSkyHome.val(e.textContent)), lines: [...document.querySelectorAll('.pp .fm-tk b')].map((e) => e.textContent.replace(/\s/g, ' ')) }));
    await page.evaluate(() => { const i = document.querySelector('.pp.fm [data-i]'); i.focus(); }); await page.keyboard.type('21700'); await page.evaluate(() => [...document.querySelectorAll('.pp.fm button')].find((b) => b.textContent.trim() === 'Enregistrer').click()); await soon(async () => { const x = await win(); assert.deepEqual(x.stats, [21700, 0, 0]); assert.deepEqual(x.lines, ['Apport, +21 700 MAD']); });
    await page.evaluate(() => document.querySelector('.pp .fm-tk [aria-label="Supprimer"]').click()); await soon(async () => assert.equal(await page.evaluate(() => document.querySelector('.pp .fm-tk button').textContent), 'Supprimer ?')); await page.evaluate(() => document.querySelector('.pp .fm-tk button').click()); await soon(async () => assert.deepEqual((await win()).lines, []));
    assert.deepEqual(o.errors.filter((e) => !/WebSocket/.test(e)), []);
  });
} finally { await shop.stop(); }
const ends = [await h.S.finish({ exit: false }), await shop.S.finish({ exit: false })]; await h.close(); process.exit(ends.includes(1) ? 1 : Math.max(...ends)); // a failure in either world is a failure
