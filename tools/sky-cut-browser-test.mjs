#!/usr/bin/env node
// No text is ever cut under the living sky (assets/sky/rows.js and the sheets of the pages): not the tail of a
// « g » in a title, not a name at the end of a row, not an hour in its box, not a hint in a search field. Every
// page is read at four widths, in French and in Arabic, whose letters are taller. A row that does not fit is one
// button that says what is chosen and opens the whole list, and the true buttons are the ones that are pressed.
import assert from 'node:assert/strict';
import { harness, sleep } from './surface-matrix-lib.mjs';
import { openStore } from './page-template-lib.mjs';
import { cutText } from './sky-cut-lib.mjs';

const h = await harness('sky-cut'), PAGES = ['transactions', 'payroll', 'reports', 'stock', 'equipe', 'clients-directory', 'menu', 'finance', 'rapport'];
const shop = async (t, store, size, lang, width) => {
  const { ctx, page } = await openStore(h, store, { size, lang, data: { storage: { kiwiSky: '1', kiwiLang: lang } } }); t.defer(() => ctx.close()); t.watch(page);
  if (width) await page.setViewport({ width, height: 820, deviceScaleFactor: 1 }); await page.waitForFunction(() => window.KiwiSkyRows && window.KiwiSkyLive && window.KiwiSkyHome && window.KiwiSkyHome.up, { timeout: 25000 }); await sleep(900); return page;
};
const go = async (page, id) => { await page.evaluate((i) => document.querySelector(`.sidebar nav :is([data-nav="${i}"],[data-action="${i}"])`).click(), id); await page.waitForFunction((i) => window.KiwiSkyTrip.page === i || window.KiwiSkyLive.main(window.KiwiSkyTrip.page) === window.KiwiSkyLive.main(i), { timeout: 15000 }, id); await sleep(900); };
const whole = async (page, where) => assert.deepEqual(await page.evaluate(cutText), [], where);
const row = (page) => page.evaluate(() => { const n = document.querySelector('.rs-nav'), f = n.nextElementSibling; return { one: n.hasAttribute('data-kw-fold'), seen: [...n.querySelectorAll('button')].filter((b) => b.offsetWidth).length, says: f && f.matches('.rw-b') ? f.querySelector('span').textContent : '' }; });

try {
  await Promise.all([
    ...[['cafe', 'wide', 'fr'], ['cafe', 'wide', 'fr', 1120], ['cafe', 'phone', 'fr'], ['cafe', 'portrait', 'ar']].map(([store, size, lang, width]) => h.S.run([store, size, lang, width].filter(Boolean).join(' '), async (t) => {
      const page = await shop(t, store, size, lang, width); t.step('home'); await whole(page, 'home');
      for (const id of PAGES) {
        t.step(id); await go(page, id); await whole(page, id);
        const tabs = await page.evaluate(() => document.querySelectorAll('.sk-own.is .rs-nav button,.sk-own.is .lv-tabs .op-per button').length);
        for (let i = 1; i < Math.min(tabs, id === 'reports' ? 12 : 4); i += id === 'reports' ? 4 : 1) { const name = await page.evaluate((k) => { const b = document.querySelectorAll('.sk-own.is .rs-nav button,.sk-own.is .lv-tabs .op-per button')[k]; b.click(); return b.textContent; }, i); await sleep(500); await whole(page, id + ', ' + name); }
      }
    })),
    h.S.run('the measure itself sees a cut', async (t) => {
      const page = await shop(t, 'cafe', 'wide', 'fr'); await go(page, 'payroll'); await page.addStyleTag({ content: '.sk-in h1{overflow:hidden}' }); assert.ok((await page.evaluate(cutText)).some((x) => /^LOW .*Planning/.test(x)), 'the tail of the « g » is missed');
      await page.addStyleTag({ content: '.sk-in h1{overflow:visible}.sk-own .op-top .ns-l span{display:block;width:20px;overflow:hidden;text-overflow:ellipsis}' }); assert.ok((await page.evaluate(cutText)).some((x) => /^SHORT/.test(x)), 'a shortened name is missed');
    }),
    h.S.run('a row that does not fit is one button', async (t) => {
      const page = await shop(t, 'cafe', 'phone', 'fr'); await go(page, 'reports'); await page.waitForFunction(() => document.querySelectorAll('.rs-nav button').length > 9); await sleep(300); assert.deepEqual(await row(page), { one: true, seen: 0, says: 'Journée' });
      t.step('it opens the whole list, every name entire'); await page.click('.rs-nav + .rw-b'); await page.waitForSelector('.pp.mn'); await sleep(700); const L = await page.evaluate(() => [...document.querySelectorAll('.pp.mn button')].map((b) => { const r = b.getBoundingClientRect(); return { t: b.querySelector('span').textContent, in: r.top >= 0 && r.bottom <= innerHeight && r.left >= 0 && r.right <= innerWidth, on: b.classList.contains('on') }; }));
      assert.deepEqual(L.map((x) => x.t), await page.evaluate(() => [...document.querySelectorAll('.rs-nav button')].map((b) => b.textContent))); assert.ok(L.length > 9 && L.every((x) => x.in), JSON.stringify(L)); assert.deepEqual(L.filter((x) => x.on).map((x) => x.t), ['Journée']); await whole(page, 'the list');
      t.step('a choice there is a choice of the page'); await page.evaluate(() => [...document.querySelectorAll('.pp.mn button')].find((b) => /Cuisine/.test(b.textContent)).click()); await page.waitForFunction(() => !document.querySelector('.pp') && document.querySelector('.rs-nav .on').textContent === 'Cuisine'); await sleep(500); assert.equal((await row(page)).says, 'Cuisine');
      t.step('with the room back, it is a row again'); /* the same kind of device: another one would load the page again */ await page.setViewport({ width: 1440, height: 900, deviceScaleFactor: 1, isMobile: true, hasTouch: true }); await page.waitForFunction(() => !document.querySelector('.rs-nav').hasAttribute('data-kw-fold')); const r = await row(page); assert.ok(r.seen > 9 && !r.says, JSON.stringify(r)); await whole(page, 'the row');
    }),
    h.S.run('a long name takes another line, a long hint says less', async (t) => {
      const page = await shop(t, 'cafe', 'phone', 'fr'), name = 'Brochettes de poulet marinées au citron confit et aux olives'; await page.waitForSelector('.ns-prod .ns-b'); await page.evaluate(() => document.querySelector('.ns-prod .ns-b').click()); await page.waitForSelector('.sk-own.is .pr-r .n b', { timeout: 9000 }); await sleep(700);
      const r = await page.evaluate((n) => { const e = document.querySelector('.pr-r .n b'), R = e.closest('.pr-r'); e.textContent = n; e.parentElement.classList.toggle('xl', n.length > 32); const a = e.getBoundingClientRect(), g = document.createRange(); g.selectNodeContents(e); return { lines: new Set([...g.getClientRects()].map((q) => Math.round(q.top))).size > 1, all: e.scrollHeight <= e.clientHeight + 1, in: a.top >= R.getBoundingClientRect().top && a.bottom <= R.getBoundingClientRect().bottom }; }, name); assert.deepEqual(r, { lines: true, all: true, in: true });
      const hint = await page.evaluate(() => { const q = document.querySelector('.sk-own.is .op-find input'); q.placeholder = 'Rechercher un plat, une boisson, une formule du midi, un dessert'; window.KiwiSkyRows.fit(); return q.placeholder; }); assert.match(hint, /^Rechercher un plat(, une boisson)?(, une formule du midi)?…$/);
    })
  ]);
} finally { await h.close(); }
await h.S.finish();
