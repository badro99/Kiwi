#!/usr/bin/env node
// No text is ever cut under the living sky (assets/sky/rows.js and the sheets of the pages): not the tail of a
// « g » in a title, not a name at the end of a row, not an hour in its box, not a hint in a search field. Every
// page is read at four widths, in French and in Arabic, whose letters are taller. A row that does not fit is one
// button that says what is chosen and opens the whole list, and the true buttons are the ones that are pressed.
import assert from 'node:assert/strict';
import { harness, sleep } from './surface-matrix-lib.mjs';
import { openStore } from './page-template-lib.mjs';
import { cutText, covered } from './sky-cut-lib.mjs';

const h = await harness('sky-cut'), PAGES = ['transactions', 'payroll', 'reports', 'stock', 'equipe', 'clients-directory', 'menu', 'finance', 'rapport'];
const shop = async (t, store, size, lang, width, demo) => {
  const { ctx, page } = await openStore(h, store, { size, lang, data: { storage: { kiwiSky: '1', kiwiLang: lang, ...(demo ? { kiwiDemos: '1' } : {}) } } }); t.defer(() => ctx.close()); t.watch(page);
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
    ...['phone', 'portrait', 'wide'].map((size) => h.S.run('no button lies under another piece, in a recipe, ' + size, async (t) => {
      const page = await shop(t, 'cafe', size, 'fr', 0, true), top = (f, x) => page.evaluate(f, x);
      t.step('a dish, its recipe, each of its steps'); await go(page, 'finance'); await page.waitForFunction(() => [...document.querySelectorAll('.sk-own.is button')].some((b) => /Msemen/.test(b.textContent)), { timeout: 15000 }); await sleep(500);
      await top(() => [...document.querySelectorAll('.sk-own.is button')].find((b) => /Msemen/.test(b.textContent)).click()); await page.waitForFunction(() => [...document.querySelectorAll('.pp:not([inert]) button')].some((b) => /recette/i.test(b.textContent)), { timeout: 8000 }); await sleep(700);
      await top(() => [...document.querySelectorAll('.pp:not([inert]) button')].filter((b) => /recette/i.test(b.textContent)).pop().click()); await page.waitForFunction(() => document.querySelector('.pp:not([inert]) .fm-cook'), { timeout: 8000 }); await sleep(1200);
      t.step('the measure itself sees what lies on a button'); await top(() => { const c = document.querySelector('.pp:not([inert]) .fm-cook'); c.scrollIntoView({ block: 'center' }); const i = document.createElement('i'); i.id = 'zz'; i.style.cssText = 'position:absolute;inset:0;z-index:9'; c.querySelector('.bt').append(i); });
      await sleep(300); const seen = await top(covered); assert.ok(seen.some((x) => /by i\./.test(x)), 'nothing seen: ' + JSON.stringify(seen)); await top(() => document.getElementById('zz').remove());
      const n = await top(() => document.querySelectorAll('.pp:not([inert]) .fm-card').length); assert.ok(n > 2, 'cards: ' + n);
      for (let i = 0; i < n; i++) { await top((k) => document.querySelectorAll('.pp:not([inert]) .fm-card')[k].scrollIntoView({ block: 'center' }), i); await sleep(450); assert.deepEqual(await top(covered), [], `card ${i + 1} of ${n}`); }
      t.step('the order window keeps its × above its own head'); await top(() => { while (window.KiwiSkyPop.up) window.KiwiSkyPop.close(null, true); }); await sleep(500); await go(page, 'stock'); await page.waitForFunction(() => document.querySelector('.sk-own.is .sk-n .k, .sk-own.is .rp-hero .k'), { timeout: 15000 }); await sleep(500);
      await top(() => document.querySelector('.sk-own.is .sk-n .k, .sk-own.is .rp-hero .k').click()); await page.waitForSelector('.pp.od .pp-x', { timeout: 8000 }); await sleep(900); assert.deepEqual((await top(covered)).filter((x) => /pp-x/.test(x)), []); await page.click('.pp.od .pp-x'); await page.waitForFunction(() => !document.querySelector('.pp.od'), { timeout: 4000 });
    })),
    h.S.run('on a tablet a title keeps its line, a shift its cell, neighbours their height, and seven people are seven', async (t) => {
      const page = await shop(t, 'cafe', 'tablet', 'fr', 0, true), top = (f) => page.evaluate(f), lines = (re) => page.evaluate((s) => { const e = [...document.querySelectorAll('.sk-own.is h3')].find((x) => new RegExp(s).test(x.textContent)), g = document.createRange(); g.selectNodeContents(e); return new Set([...g.getClientRects()].filter((r) => r.width > 2).map((r) => Math.round(r.top / 8))).size; }, re);
      await go(page, 'expenses'); await page.waitForFunction(() => [...document.querySelectorAll('.sk-own.is h3')].some((x) => /Toutes les dépenses/.test(x.textContent)), { timeout: 12000 }); await sleep(500); assert.equal(await lines('Toutes les dépenses'), 1);
      await go(page, 'payroll'); await page.waitForSelector('.sk-own.is .pg-week .r .c', { timeout: 12000 }); await sleep(600);
      const W = await top(() => { const c = [...document.querySelectorAll('.sk-own.is .pg-week .r .c')].filter((e) => /\+1/.test(e.textContent)), w = (e) => { const g = document.createRange(); g.selectNodeContents(e.querySelector('small')); return g.getBoundingClientRect().width; }; return { room: Math.min(...c.map((e) => e.offsetWidth - w(e))), n: c.length, high: [...document.querySelectorAll('.sk-own.is .lv-tools .lv-acts .ns-l, .sk-own.is .lv-tools .rs-d>.ns-l')].map((e) => e.offsetHeight), notes: [...document.querySelectorAll('.sk-own.is .rs-note')].map((e) => e.textContent.trim()), alerts: +([...document.querySelectorAll('.sk-own.is .rp-figs>div')].find((e) => /^Alertes/.test(e.textContent)) || document.body).querySelector('b[data-roll]').dataset.roll }; });
      assert.ok(W.n > 4 && W.room >= 8, `a cell leaves ${W.room} px around its hours`); assert.ok(W.high.length > 1 && new Set(W.high).size === 1, 'heights ' + W.high);
      const fest = W.notes.find((x) => /Vérifiez la compensation/.test(x)); if (fest) { assert.match(fest, /^\d+ personnes travaillent le [a-zé]+ (1er|\d+) [a-zéû]+, /); assert.ok(!W.notes.some((x) => /^\+\s?\d+\s\S+$/.test(x)), 'nothing is left over: ' + W.notes.join(' | ')); assert.equal(parseInt(fest, 10), W.alerts, 'the foot says what the head counts'); }
      assert.ok(W.notes.some((x) => /^Un service marqué \+1/.test(x)), 'the sentence begins with its words: ' + W.notes.join(' | '));
    }),
    h.S.run('the team page has the date of the day of the shop, not of the calendar', async (t) => {
      const page = await shop(t, 'cafe', 'wide', 'fr'), day = await page.evaluate(() => { const R = window.KiwiDayReport, k = R.shiftDay(R.today(), -1); R.today = () => k; return new Date(k + 'T12:00').toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' }); });
      await go(page, 'equipe'); await page.waitForFunction((d) => document.querySelector('.sk-own.is[data-own]').innerText.replace(/\s+/g, ' ').includes('Service du ' + d), { timeout: 8000 }, day);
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
    }),
    h.S.run('what an order holds stops after a whole dish and says how many are left', async (t) => {
      const page = await shop(t, 'cafe', 'phone', 'fr', 0, true), all = ['Thé à la menthe', 'Café noir', 'Tajine kefta œuf', 'Couscous végétarien', 'Crème brûlée', 'Msemen beurre et miel'].join(', ');
      const cut = () => page.evaluate(() => [...document.querySelectorAll('.ns .ns-m>b,.ns .ns-m>small,.sk-own.is .ns-m>b,.sk-own.is .ns-m>small')].filter((e) => e.clientWidth && e.checkVisibility() && (e.scrollWidth > e.clientWidth + 1 || e.scrollHeight > e.clientHeight + 2)).map((e) => e.textContent));
      t.step('home'); await page.waitForFunction(() => document.querySelectorAll('.ns .ns-m>small').length > 3); assert.deepEqual(await cut(), []);
      t.step('orders'); await go(page, 'transactions'); await page.evaluate(() => document.querySelector('.sk-own.is [role=tree]').scrollIntoView()); /* a phone keeps the hours closed: the first one is opened */ await page.waitForSelector('.sk-own.is .op-hd'); await sleep(500); await page.evaluate(() => { const o = document.querySelector('.sk-own.is .op-hd'); if (o.getAttribute('aria-expanded') !== 'true') o.click(); }); await page.waitForFunction(() => document.querySelectorAll('.sk-own.is .op-row .ns-m>small').length > 3); await sleep(500); assert.deepEqual(await cut(), []);
      t.step('a long one'); const r = await page.evaluate((all) => { const e = [...document.querySelectorAll('.sk-own.is .op-row .ns-m>small')].find((x) => x.clientWidth && x.checkVisibility()), row = e.closest('.op-row'); e._all = e._cut = ''; e.textContent = all; window.KiwiSkyWords.fit(row); const small = e.textContent, fits = e.scrollWidth <= e.clientWidth + 1 && e.scrollHeight <= e.clientHeight + 2; e.style.cssText = 'display:block;position:absolute;width:1200px;white-space:nowrap'; window.KiwiSkyWords.fit(row); return { small, fits, wide: e.textContent }; }, all);
      const m = /^(.+),\u00a0\+(\d)$/.exec(r.small); assert.ok(m, r.small); assert.ok(r.fits); assert.ok(all.startsWith(m[1] + ', '), r.small); assert.equal(m[1].split(', ').length + +m[2], 6, r.small); assert.equal(r.wide, all, 'with the room back, every dish is said');
    }),
    h.S.run('a comma has its room, a head keeps to its page, a list stands on its field', async (t) => {
      const page = await shop(t, 'cafe', 'portrait', 'en', 0, true);
      t.step('the sentence under an English figure is clear of its comma'); await page.waitForFunction(() => document.querySelector('.sk-wk.on') && /,/.test(document.querySelector('.sk-big').textContent)); await sleep(600);
      const c = await page.evaluate(() => { const b = document.querySelector('.sk-big'), f = parseFloat(getComputedStyle(b).fontSize); /* the tail of the comma hangs .125 em under the box of the figure */ return document.querySelector('.sk-wk span').getBoundingClientRect().top - (b.getBoundingClientRect().bottom + f * .125); }); assert.ok(c > 2, 'the comma lies on the sentence, ' + c);
      for (const id of ['expenses', 'reservations']) { t.step(id); await go(page, id); assert.deepEqual(await page.evaluate(() => [...document.querySelectorAll('.sk-own.is .ns-h>*')].filter((e) => e.getBoundingClientRect().width && e.getBoundingClientRect().right > innerWidth).map((e) => e.className)), [], id); }
      t.step('a list of choices comes out of its whole field, in the language on screen'); await go(page, 'finance'); await page.evaluate(() => [...document.querySelectorAll('.sk-own.is button')].find((b) => /Chicken skewers/.test(b.textContent)).click()); await page.waitForFunction(() => [...document.querySelectorAll('.pp button')].some((b) => /Its recipe/.test(b.textContent))); await sleep(600); await page.evaluate(() => [...document.querySelectorAll('.pp button')].find((b) => /Its recipe/.test(b.textContent)).click());
      await page.waitForFunction(() => [...document.querySelectorAll('.pp .fm-s')].some((f) => /^Unit/.test(f.textContent))); await sleep(900); const at = await page.evaluate(() => { const f = [...document.querySelectorAll('.pp .fm-s')].find((x) => /^Unit/.test(x.textContent)); f.querySelector('button').click(); return f.getBoundingClientRect().top; }); await page.waitForSelector('.pp.mn'); await sleep(700);
      const l = await page.evaluate(() => { const p = document.querySelector('.pp.mn'), r = p.getBoundingClientRect(); return { top: r.top, bottom: innerHeight - r.bottom, says: [...p.querySelectorAll('.fm-l button')].map((b) => b.textContent.trim()) }; }); assert.ok(Math.abs(l.top - at) < 1.5 && l.bottom > 0, JSON.stringify([at, l.top, l.bottom])); assert.ok(l.says.includes('Unit') && l.says.includes('Bag') && !l.says.some((x) => /^(Unité|Sac|Choose…)$/.test(x)), l.says.join());
      t.step('longer than its place, it fades where it goes on, and nowhere else'); const fade = (y) => page.evaluate(async (y) => { const b = document.querySelector('.pp.mn .pp-in'); if (y != null) { b.scrollTop = y; await new Promise((r) => setTimeout(r, 120)); } const q = document.querySelector('.pp.mn .fm-q input'), s = document.querySelector('.pp.mn [data-v] span'); return { more: b.scrollHeight - b.clientHeight > 1, mask: getComputedStyle(b).maskImage !== 'none', foot: parseFloat(b.style.getPropertyValue('--eb')) || 0, inset: q ? Math.abs(q.getBoundingClientRect().left + parseFloat(getComputedStyle(q).paddingLeft) - s.getBoundingClientRect().left) : 0 }; }, y);
      const top = await fade(), end = await fade(1e5); assert.ok(top.more, 'the list goes on'); assert.ok(top.mask && top.foot > 20, JSON.stringify(top)); assert.equal(end.foot, 0, 'at its end the last word is whole'); assert.ok(top.inset < 1, 'what is looked for starts where the names start: ' + top.inset);
    })
  ]);
} finally { await h.close(); }
await h.S.finish();
