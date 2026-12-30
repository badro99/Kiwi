#!/usr/bin/env node
// One « Rapports » in the menu (assets/sky/report-tabs.js, side.js, live.js; partner, 29 Dec 2026): the day's report is
// its first button. The row is the same row on both halves: it does not move, what is pressed is lit at once, the old
// half is gone before the new one is read. The menu itself is in four groups, in the order the screen shows.
import assert from 'node:assert/strict';
import { harness, sleep } from './surface-matrix-lib.mjs';
import { openStore } from './page-template-lib.mjs';

const h = await harness('sky-report-tabs'), up = (page) => page.waitForFunction(() => document.documentElement.classList.contains('sk-ready') && window.KiwiSkyHome.data, { timeout: 25000 });
const shop = async (t, store, size, lang) => { const { ctx, page } = await openStore(h, store, { size, lang, locale: lang, data: { storage: { kiwiSky: '1', kiwiLang: lang } } }); t.defer(() => ctx.close()); t.watch(page); await page.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'no-preference' }]); await up(page); return page; };
/* what leaves is a copy nobody can press: the row is looked for on the page that is there */
const live = (s) => (s.startsWith('.rs-nav') ? '.sk-own.is[data-own] ' + s : s), press = (page, s) => page.evaluate((s) => document.querySelector(s).click(), live(s)), until = (page, f, ...a) => page.waitForFunction(f, { timeout: 15000 }, ...a);
/* the menu as it is read: from top to bottom, names and headings, whatever the order in the page */
const menu = (page) => page.evaluate(() => [...document.querySelectorAll('.sidebar nav a, .sidebar nav .sk-gr, .sidebar nav .sect')].filter((e) => e.checkVisibility()).sort((a, b) => a.getBoundingClientRect().top - b.getBoundingClientRect().top).map((e) => (e.localName === 'a' ? '' : '# ') + [...e.querySelectorAll('span')].concat(e.localName === 'a' ? [] : [e]).filter((s) => s.checkVisibility() && !s.matches('.count,.tag')).map((s) => s.textContent.trim()).join(' | ')));
/* what is seen, picture by picture, after a press */
const film = (page, s, ms = 900) => page.evaluate((s, ms) => new Promise((done) => {
  const F = [], t0 = performance.now(); document.querySelector(s).click(); (function look() {
    const see = (e) => e.checkVisibility({ opacityProperty: true, visibilityProperty: true }) && e.getBoundingClientRect().height > 40, g = document.querySelector('.ghost'), own = document.querySelector('.sk-own.is[data-own]'), head = own.querySelector('.rs-head'), r = head.getBoundingClientRect(), big = own.querySelector('.rs-say,.rp-date'), on = head.querySelector('.on');
    F.push({ at: Math.round(performance.now() - t0), y: Math.round(r.top), seen: see(head), on: on && on.dataset.kind, own: own.dataset.own, h1: document.querySelector('#sk-h1').textContent, old: g ? +getComputedStyle(g).opacity : 0, now: big ? +getComputedStyle(big).opacity : 0, rows: [...document.querySelectorAll('.rs-head')].filter(see).length });
    const t = performance.now() - t0; /* a busy machine takes fewer pictures: it is given longer */ if (t < ms || F.length < 14 && t < 6000) requestAnimationFrame(look); else done(F); })();
}), live(s), ms);

try {
  await Promise.all([
    h.S.run('one entry, one row', async (t) => {
      const page = await shop(t, 'cafe', 'wide', 'fr');
      t.step('the menu, as it is read'); assert.deepEqual(await menu(page), ['Accueil', 'Commandes', 'Réservations', '# Restauration', 'Plan de salle', 'Menu', 'Stock', '# Équipe et clients', 'Équipe', 'Planning', 'Clients', '# Croissance', 'Rapports', 'Marge réelle', 'Analyse du menu', 'Dépenses et chèques']);
      t.step('it opens on the day'); await press(page, '.sidebar [data-nav=reports]'); await until(page, () => window.KiwiSkyTrip.page === 'rapport' && document.querySelectorAll('.rs-nav button').length > 9 && document.documentElement.dataset.sky === 'page'); await sleep(900);
      const first = await page.evaluate(() => ({ day: window.KiwiSkyPages.rapport.state.day, on: document.querySelector('.sk-own.is[data-own] .rs-nav .on').textContent, one: document.querySelector('.rs-nav button').dataset.kind, lit: document.querySelector('.sidebar nav a.active').dataset.nav, h1: document.querySelector('#sk-h1').textContent })); assert.deepEqual([first.on, first.one, first.lit, first.h1], ['Journée', 'day', 'reports', 'Rapports']);
      await page.evaluate(() => document.querySelectorAll('.rp-days button')[5].click()); await until(page, (d) => window.KiwiSkyPages.rapport.state.day !== d, first.day); const picked = await page.evaluate(() => window.KiwiSkyPages.rapport.state.day); await sleep(700);
      for (const [k, own] of [['summary', 'reports'], ['day', 'rapport'], ['payments', 'reports'], ['margin', 'reports'], ['day', 'rapport']]) {
        t.step('to ' + k); const F = await film(page, `.rs-nav [data-kind=${k}]`), Z = F[F.length - 1]; assert.ok(F.length > 8, 'it was filmed'); assert.ok(F.every((f) => f.seen && f.rows === 1 && Math.abs(f.y - F[0].y) <= 1), 'the row stays where it is: ' + JSON.stringify(F.find((f) => !f.seen || f.rows !== 1 || Math.abs(f.y - F[0].y) > 1)));
        assert.ok(F.every((f) => f.on === k), 'lit at once: ' + JSON.stringify(F.find((f) => f.on !== k))); assert.ok(F.every((f) => f.h1 === 'Rapports')); assert.equal(Z.own, own); assert.ok(F.every((f) => !(f.old > .35 && f.own === own && f.now > .35)), 'the old half and the new one are never read together: ' + JSON.stringify(F.find((f) => f.old > .35 && f.now > .35))); await sleep(500);
      }
      assert.equal(await page.evaluate(() => window.KiwiSkyPages.rapport.state.day), picked, 'the day that was being read is still there');
      t.step('from the keyboard: the focus stays on what was pressed'); await page.evaluate(() => document.querySelector('.sk-own.is[data-own] .rs-nav [data-kind=summary]').focus()); await page.keyboard.press('Enter'); await until(page, () => window.KiwiSkyTrip.page === 'reports' && document.querySelector('.rs-sec')); await until(page, () => document.activeElement.dataset.kind === 'summary');
      t.step('nothing says it twice'); assert.equal(await page.evaluate(() => document.querySelectorAll('.rs-more [data-to=rapport]').length), 0); assert.ok(await page.evaluate(() => document.querySelectorAll('.rs-more button').length) > 0);
      t.step('by name, on a chosen day; its entry again: back to the first button'); await page.evaluate((d) => window.Kiwi.handlers['nav-rapport'](null, d), first.day); await until(page, (d) => window.KiwiSkyTrip.page === 'rapport' && window.KiwiSkyPages.rapport.state.day === d, first.day); await press(page, '.rs-nav [data-kind=vat]'); await until(page, () => window.KiwiSkyPages.reports.state && window.KiwiSkyPages.reports.state.report === 'vat' && window.KiwiSkyTrip.page === 'reports'); await sleep(600); await press(page, '.sidebar [data-nav=reports]'); await until(page, () => window.KiwiSkyTrip.page === 'rapport' && document.querySelector('.sk-own.is[data-own] .rs-nav .on').dataset.kind === 'day');
      t.step('searched by the names they had'); await press(page, '.rs-nav [data-kind=vat]'); await until(page, () => window.KiwiSkyTrip.page === 'reports'); await sleep(600); await page.keyboard.press('/'); await page.waitForSelector('.fd-q'); const find = async (q, id) => { await page.evaluate(() => document.querySelector('.fd-q').select()); await page.keyboard.type(q); await until(page, (id) => { const e = window.KiwiSkyFind.state.L[0]; return e && e.g === 'page' && e.id === id; }, id); };
      await find('approvisionnement', 'stock'); await find('effets', 'expenses'); await find('journalier', 'reports'); await page.keyboard.press('Enter'); await until(page, () => !document.querySelector('.fd') && window.KiwiSkyTrip.page === 'rapport' && document.querySelector('.sk-own.is[data-own] .rs-nav .on').dataset.kind === 'day');
      t.step('the names follow the language'); await page.evaluate(() => window.KiwiI18n.setLang('en')); await until(page, () => document.querySelector('.rs-nav').textContent.startsWith('DaySummaryMargin')); const en = await menu(page); assert.deepEqual([en.length, en[3], en[7], en[11], en[12]], [16, '# Restaurant', '# Team and customers', '# Growth', 'Reports']);
    }),
    h.S.run('a shop that has only one of the two', async (t) => {
      const page = await shop(t, 'pressing', 'wide', 'fr'); assert.ok((await menu(page)).includes('Stock'), 'a trade’s own entry says its short name, and only that'); await page.evaluate(() => { document.querySelector('.sidebar [data-nav=reports]').hidden = true; }); await until(page, () => !document.querySelector('.sidebar [data-nav=rapport]').classList.contains('sk-half')); assert.ok((await menu(page)).includes('Rapport journalier'), 'it keeps its own name');
      await press(page, '.sidebar [data-nav=rapport]'); await until(page, () => window.KiwiSkyTrip.page === 'rapport' && window.KiwiSkyPages.rapport.state.D); await sleep(900); assert.deepEqual(await page.evaluate(() => [document.querySelector('#sk-h1').textContent, document.querySelectorAll('.sk-own.is .rs-nav button').length]), ['Rapport journalier', 0]);
    }),
    h.S.run('other trades, on a phone', async (t) => {
      const page = await shop(t, 'hotel', 'phone', 'ar'); await press(page, '.kw-hamburger'); await sleep(900); const L = await menu(page), H = L.filter((x) => x[0] === '#'); assert.equal(H.length, 3, L.join(' | ')); assert.ok(L.length > 20 && new Set(L).size === L.length, 'every page of the trade is there, once: ' + L.join(' | ')); assert.ok(L.every((x, i) => x[0] !== '#' || L[i + 1] && L[i + 1][0] !== '#'), 'no heading over nothing');
      await press(page, '.sidebar [data-nav=reports]'); await until(page, () => window.KiwiSkyTrip.page === 'rapport' && document.querySelectorAll('.rs-nav button').length > 9); await until(page, () => document.querySelector('.rs-nav + .rw-b')); await page.evaluate(() => document.querySelector('.rs-nav + .rw-b').click()); await page.waitForSelector('.pp.mn'); await sleep(500); await page.evaluate(() => document.querySelectorAll('.pp.mn button')[1].click()); await until(page, () => window.KiwiSkyTrip.page === 'reports' && document.querySelector('.rs-nav + .rw-b span').textContent === document.querySelectorAll('.rs-nav button')[1].textContent);
    })
  ]);
} finally { await h.S.finish(); }
