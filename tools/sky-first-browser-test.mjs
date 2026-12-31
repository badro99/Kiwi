#!/usr/bin/env node
// The first days of a shop on the home page under the living sky (assets/sky/first.js), in true
// shops: a real till, the real server code, a real database.
//   · a shop that has never sold sees its first steps and where its first sale will rise, and not
//     one zero in their place; what is done is what the server counted in the shop's own books;
//   · a step opens the drawn page it is done on, and Accueil comes back to the list;
//   · the first sale rung up on the till turns the page over by itself: its amount, its figures,
//     one more step done, and the promise is gone from the sky;
//   · sixty days later the list is gone, and a shop that sells never saw it.
import assert from 'node:assert/strict';
import { harness, sleep } from './surface-matrix-lib.mjs';
import { openStore } from './page-template-lib.mjs';
import { openShop } from './shop-world.mjs';

const soon = async (check, ms = 20000) => { const end = Date.now() + ms; for (;;) { try { return await check(); } catch (e) { if (Date.now() > end || e.code !== 'ERR_ASSERTION') throw e; await sleep(300); } } };
const ready = (page) => page.waitForFunction(() => document.documentElement.classList.contains('sk-ready') && window.KiwiSkyHome.data, { timeout: 40000 });
const see = (page) => page.evaluate(() => {
  const on = (e) => !!e && !e.hidden && e.getClientRects().length > 0, sky = document.querySelector('.nf-sky'), S = window.KiwiSkyHome.data, tip = S && S.now >= 0 ? window.KiwiSkyHome.bars.tip(S.now) : null, spot = on(sky) ? sky.querySelector('i').getBoundingClientRect() : null, said = window.KiwiMerchantHealth.state.data;
  return { server: said && said.activation ? said.activation.steps.map((x) => [x.id, x.done]) : null,
    steps: [...document.querySelectorAll('.ns-first .nf-l > li')].filter(on).map((e) => ({ t: e.querySelector('.nf-c > span').textContent.trim(), done: !!e.querySelector('.nf-c > i svg'), press: !!e.querySelector('button') })),
    count: on(document.querySelector('.ns-first')) ? document.querySelector('.nf-n').textContent.replace(/\D+/g, ' ').trim() : '',
    parts: [...document.querySelectorAll('.ns > *')].filter(on).map((e) => e.dataset.ns), promise: on(sky) ? sky.querySelector('b').textContent : '', off: spot && tip ? Math.round(Math.abs(spot.x + spot.width / 2 - tip[0])) : null,
    inside: !on(sky) || [...sky.children].every((e) => { const r = e.getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth; }), big: document.querySelector('.sk-num').getAttribute('aria-label'), sky: document.documentElement.dataset.sky, page: (document.querySelector('.sk-own.is[data-own]') || { dataset: {} }).dataset.own || '', wide: document.documentElement.scrollWidth > innerWidth };
});
const first = (r, n, why) => {
  assert.ok(r.server, why + ': the server has steps for a new shop'); assert.equal(r.steps.length, r.server.length, why + ': every step is drawn, and no other'); assert.deepEqual(r.steps.map((x) => x.done), r.server.map((x) => x[1]), why + ': done is what the books say');
  assert.equal(r.count, `${n} ${r.server.length}`, why + ': and so is the count'); assert.ok(r.promise, why + ': the sky says where the first sale will rise'); assert.ok(r.off !== null && r.off <= 2, why + `: over the hour it is (${r.off}px away)`); assert.ok(r.inside, why + ': the words stay on the page'); assert.equal(r.parts[0], 'first', why + ': the steps come first'); assert.ok(!r.parts.includes('figs') && !r.parts.includes('live'), why + ': and no row of zeros'); assert.ok(!r.wide, why + ': nothing is wider than the page');
};
const open = async (page, i, home) => {
  const to = await page.evaluate((k) => { const b = document.querySelectorAll('.ns-first .nf-l > li')[k].querySelector('button'); b.click(); return b.dataset.to; }, i); await page.waitForFunction(() => document.documentElement.dataset.sky === 'page' && document.querySelector('.sk-own.is[data-own]'), { timeout: 25000 }); await sleep(1500);
  const r = await see(page); await page.evaluate(home); await page.waitForFunction(() => document.documentElement.dataset.sky === 'home', { timeout: 25000 }); await sleep(900); return { to, page: r.page };
};
const back = () => document.querySelector('.sidebar [data-nav="accueil"]').click();

const shop = await openShop({ type: 'boutique', name: 'premier-jour' });
try {
  await shop.S.run('a boutique on its first day', async (t) => {
    const o = await shop.dashboard(t, 'desktop', { lang: 'fr', storage: { kiwiSky: '1' } }), page = o.page; await ready(page);
    t.step('its steps, and the hour its first sale will stand on'); let r = await soon(async () => { const r = await see(page); first(r, 2, 'day one'); assert.equal(r.big, '0'); return r; });
    t.step('a step opens its page, and Accueil comes back to the list'); const s = await open(page, 0, back); assert.ok(s.to && s.page === s.to, `the page of the step (${s.to}) is the one drawn (${s.page})`); await soon(async () => first(await see(page), 2, 'back home'));
    t.step('the first sale, rung up on the till, turns the page over'); const d = await shop.till(null, 'tablet', { printer: true }); t.defer(() => d.ctx.close().catch(() => {}));
    await d.hit('^Ouvrir la caisse$'); await d.keys('300'); await d.hit('.', { sel: '[data-w=commit]' }); await d.until(() => !document.querySelector('k-cash-count')); await sleep(700); await d.hit('.', { sel: '[data-bq-item=p_foulard]' }); await sleep(400); if (await d.see('#bq-sheet-add')) await d.hit('.', { sel: '#bq-sheet-add' }); await sleep(400);
    await d.hit('^Encaisser'); await d.hit('.', { sel: '[data-bq-m=especes]' }); await d.hit('.', { sel: '#bq-cash-ok' });
    await soon(async () => { r = await see(page); const paid = parseFloat(r.big.replace(/[^\d,]/g, '').replace(',', '.')); assert.ok(paid > 0, 'its amount is the day'); assert.equal(r.promise, '', 'what was promised is there, the promise is gone'); assert.ok(r.parts.includes('figs') && r.parts.includes('live'), 'the figures and the orders take their place'); assert.equal(r.steps.filter((x) => x.done).length, 3, 'one more step is done'); assert.equal(r.count, '3 5'); }, 60000);
    const books = shop.sql("SELECT COUNT(*) AS n FROM sales")[0]; assert.equal(books.n, 1, 'and it is one sale in the books');
    t.step('sixty days after it, the list is gone'); shop.sql('UPDATE sales SET ts = ts - 61 * 86400000'); await soon(async () => { await page.evaluate(() => window.KiwiMerchantHealth.reload()); await sleep(1500); r = await see(page); assert.equal(r.server, null); assert.ok(!r.parts.includes('first'), 'nothing left to learn, nothing shown'); assert.equal(r.promise, ''); });
    assert.deepEqual(o.errors, []);
  });
} finally { await shop.stop(); }

const clean = await openShop({ type: 'pressing', name: 'premier-jour-pressing' });
try {
  await clean.S.run('a dry cleaner on a phone, in Arabic', async (t) => {
    const o = await clean.dashboard(t, 'phone', { lang: 'ar', storage: { kiwiSky: '1' } }), page = o.page; await ready(page);
    t.step('its own steps, right to left'); const r = await soon(async () => { const r = await see(page); first(r, 1, 'day one'); return r; }); assert.ok(r.steps.every((x) => /[؀-ۿ]/.test(x.t)), 'every step is in Arabic');
    t.step('its price list has its page too'); const i = r.server.findIndex((x) => x[0] === 'pressing-prices'); assert.equal(r.steps[i].done, false); const s = await open(page, i, back); assert.equal(s.page, 'pressing-services');
    t.step('a price written down is ticked off by the time the owner is back');
    clean.sql("INSERT OR REPLACE INTO store_docs (merchant, feature, data, rev, updated_ts) VALUES ((SELECT merchant FROM merchant_config LIMIT 1), 'pressing-catalog', ?, 1, ?)", JSON.stringify({ services: [{ id: 'sv_test', name: 'Lavage', price: 20 }], items: [] }), Date.now());
    await open(page, r.server.findIndex((x) => x[0] === 'identity'), back); await soon(async () => { const n = await see(page); first(n, 2, 'back with a price'); assert.equal(n.steps[i].done, true); }); assert.deepEqual(o.errors, []);
  });
} finally { await clean.stop(); }

const h = await harness('sky-first');
await Promise.all([['restaurant', 'fr', 'Commandes', 'Aucune vente'], ['boutique', 'fr', 'Ventes', 'Aucune vente'], ['restaurant', 'ar', 'الطلبات', 'لا مبيعات']].map(([type, lang, tx, none]) => h.S.run(`no sale yet, ${type} ${lang}: the average of nothing is not zero`, async (t) => {
  const v = { id: 'day-one', name: 'Table du Port', fullDisplay: 'Table du Port', slug: 'day-one', type, custom: true, location: 'Casablanca', siblings: '', status: '', txCount: 0, staffCount: 0, hours: '', methods: '', goal: 0 };
  const { ctx, page } = await openStore(h, 'cafe', { size: 'phone', lang, locale: lang, data: { storage: { kiwiSky: '1', kiwiLang: lang, kiwiCustomVenues: JSON.stringify([v]), kiwiVenue: v.id } } }); t.defer(() => ctx.close()); t.watch(page);
  await page.waitForFunction(() => window.KiwiSkyHome && window.KiwiSkyHome.up && /\S/.test((document.querySelector('.ns-f[data-fig="panier"] .v') || {}).textContent || ''), { timeout: 25000 });
  const f = await page.evaluate(() => { const g = (k) => { const e = document.querySelector(`.ns-f[data-fig="${k}"]`), n = e.querySelector('.v'), r = n.getBoundingClientRect(); return { l: e.querySelector('.l').textContent.trim(), v: n.textContent.trim(), at: r.top + r.height / 2, px: parseFloat(getComputedStyle(n).fontSize) }; }; return { tx: g('tx'), avg: g('panier') }; });
  assert.equal(f.tx.l, tx); assert.equal(f.tx.v, '0'); assert.equal(f.avg.v, none); assert.ok(Math.abs(f.tx.at - f.avg.at) < 1.5, 'on one level: ' + JSON.stringify(f)); assert.ok(f.tx.px > 33, 'the words do not make the figures small: ' + f.tx.px);
})));
await h.S.run('its sales have been read and say what they said before: the row is written all the same', async (t) => {
  const v = { id: 'read-one', name: 'Table du Port', fullDisplay: 'Table du Port', slug: 'read-one', type: 'restaurant', custom: true, location: 'Casablanca', siblings: '', status: '', txCount: 0, staffCount: 0, hours: '', methods: '', goal: 0 };
  const { ctx, page } = await openStore(h, 'cafe', { size: 'wide', data: { storage: { kiwiSky: '1', kiwiCustomVenues: JSON.stringify([v]), kiwiVenue: v.id }, before: () => { /* its sales are on their way until the test says they came */ let B; window.__read = false; Object.defineProperty(window, 'KiwiSkyBooks', { configurable: true, get: () => B, set: (o) => { const way = o.way; o.way = Object.assign((k) => (k === 'sales' ? window.__read ? '' : 'read' : way(k)), { say: way.say }); B = o; } }); } } }); t.defer(() => ctx.close()); t.watch(page);
  await page.waitForFunction(() => window.KiwiSkyHome && window.KiwiSkyHome.up && document.querySelector('.ns-f[data-fig="tx"]'), { timeout: 25000 });
  const row = () => page.evaluate(() => Object.fromEntries([...document.querySelectorAll('.ns-f')].map((e) => [e.dataset.fig, (e.querySelector('.v') || { textContent: '' }).textContent.replace(/\u00a0/g, ' ').trim()])));
  t.step('on their way: names, and no figure'); await soon(async () => assert.equal((await row()).tx, ''));
  t.step('read: the figures, though none of them moved'); await page.evaluate(() => { window.__read = true; document.dispatchEvent(new CustomEvent('kiwi:arrived', { bubbles: true, detail: { what: 'sales' } })); }); await soon(async () => { const r = await row(); assert.equal(r.tx, '0', JSON.stringify(r)); assert.equal(r.panier, 'Aucune vente'); });
});
await h.S.run('a shop that sells', async (t) => { const { ctx, page } = await openStore(h, 'cafe', { size: 'wide', data: { storage: { kiwiSky: '1' } } }); t.defer(() => ctx.close()); t.watch(page); await ready(page); await sleep(1500); const r = await see(page); assert.equal(r.promise, ''); assert.ok(!r.parts.includes('first') && r.parts.includes('figs'), 'its figures, and no list for beginners'); });
const ends = [await shop.S.finish({ exit: false }), await clean.S.finish({ exit: false }), await h.S.finish({ exit: false })]; await h.close(); process.exit(ends.includes(1) ? 1 : Math.max(...ends)); // a failure in any of the three is a failure
