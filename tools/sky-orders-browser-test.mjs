#!/usr/bin/env node
// Commandes under the living sky (assets/sky/orders.js). In the sample shop: every figure, filter,
// search and period is the sum of the very tickets it shows, each hour is one closed line until it is
// pressed, only the lines on screen exist, and an
// order pressed on the home page is the one that opens. In a true shop (a real till, the real
// server code, a real database): the page equals the books, a cancellation takes two presses and
// leaves them, the journal says so, and a page not drawn yet is today's shipped page.
import assert from 'node:assert/strict';
import { harness, sleep } from './surface-matrix-lib.mjs';
import { openStore } from './page-template-lib.mjs';
import { openShop } from './shop-world.mjs';

const h = await harness('sky-orders');
/* a loaded machine is slower, never wrong: a check is asked again until it holds, or fifteen seconds have passed */
const soon = async (check, ms = 15000) => { const end = Date.now() + ms; for (;;) { try { return await check(); } catch (e) { if (Date.now() > end || e.code !== 'ERR_ASSERTION') throw e; await sleep(300); } } };
const see = (page) => page.evaluate(() => { const s = window.KiwiSkyPages.transactions.state, n = (e) => parseFloat(e.getAttribute('aria-label').replace(/[^\d,.-]/g, '').replace(',', '.')), f = [...document.querySelectorAll('.op-figs b')].map(n), sum = s.V.reduce((q, o) => q + o.v, 0), t = document.querySelector('.op-paper');
  return { all: s.L.length, seen: s.V.length, sum: Math.round(sum * 100) / 100, money: f[0], count: f[1], avg: f[2], lines: document.querySelectorAll('.op-row').length, sky: document.documentElement.dataset.sky, ticket: t ? t.innerText.replace(/\s+/g, ' ') : '', picked: s.sel && s.sel.id }; });
const go = async (page) => { await page.evaluate(() => document.querySelector('.sidebar [data-nav="transactions"]').click()); await page.waitForFunction(() => document.documentElement.dataset.sky === 'page' && window.KiwiSkyPages.transactions.state.M && document.querySelector('.op-figs b'), { timeout: 25000 }); await sleep(900); };
const same = (r, why) => { assert.equal(r.money, r.sum, why + ': the total is the sum of what is listed'); assert.equal(r.count, r.seen, why + ': so is the count'); if (r.count) assert.equal(r.avg, Math.round(r.sum / r.seen), why + ': and the basket'); assert.ok(r.lines <= 26, 'only the lines on screen exist (' + r.lines + ' of ' + r.seen + ')'); };
try {
  await Promise.all([['cafe', 'wide', 'light'], ['boutique', 'phone', 'dark']].map(([store, size, theme]) => h.S.run([store, size, theme].join(' '), async (t) => {
    const { ctx, page } = await openStore(h, store, { size, theme, data: { storage: { kiwiSky: '1' } } }); t.defer(() => ctx.close()); t.watch(page);
    await page.waitForFunction(() => document.documentElement.classList.contains('sk-ready') && window.KiwiSkyHome.data, { timeout: 20000 });
    await go(page);
    t.step('the day: the same figure as the home page, and as its own tickets'); let r = await soon(async () => { const r = await see(page), day = await page.evaluate(() => window.KiwiDateRange.home().hero.amount); same(r, 'today'); assert.equal(r.money, Math.round(day * 100) / 100); assert.ok(r.all > 0); return r; });
    t.step('each hour is one line; its orders are shown when it is pressed, and put away again');
    const hours = () => page.evaluate(() => { const s = window.KiwiSkyPages.transactions.state; return { n: s.T.reduce((q, x) => q + x.n, 0), v: Math.round(s.T.reduce((q, x) => q + x.v, 0) * 100) / 100, first: s.T[0].n, open: s.T.filter((x) => x.open).length, rows: document.querySelectorAll('.op-row').length, heads: document.querySelectorAll('.op-hd').length, said: document.querySelector('.op-hd').getAttribute('aria-expanded') }; });
    const press = async () => { await page.evaluate(() => document.querySelector('.op-hd').click()); await sleep(900); }; let H = await hours(); assert.equal(H.rows, 0, 'nothing is unfolded on its own'); assert.ok(H.heads > 1); assert.equal(H.said, 'false'); assert.equal(H.n, r.count); assert.equal(H.v, r.money);
    await press(); H = await hours(); assert.equal(H.open, 1); assert.equal(H.said, 'true'); assert.ok(H.rows > 0 && H.rows <= H.first, 'its own orders, and no others'); await press(); H = await hours(); assert.deepEqual([H.open, H.rows, H.said], [0, 0, 'false']);
    t.step('a payment filter and a search keep only what they say');
    for (const i of [1, 2]) { await page.evaluate((k) => document.querySelectorAll('.op-chips button')[k].click(), i); await sleep(500); await soon(async () => { const f = await see(page); same(f, 'filter ' + i); assert.ok(f.seen < f.all); }); } await page.evaluate(() => document.querySelector('.op-chips button').click()); await sleep(300);
    const word = await page.evaluate(() => window.KiwiSkyPages.transactions.state.L.find((o) => o.s.lines.length).s.lines[0].name); await page.type('.op-find input', word); await sleep(500); await soon(async () => { const q = await see(page); same(q, 'search'); assert.ok(q.lines > 0, 'what is searched for is shown without a press'); assert.equal(await page.evaluate((w) => { const s = window.KiwiSkyPages.transactions.state; return s.V.every((o) => o.s.lines.some((l) => l.name === w)) && s.V.length === s.L.filter((o) => o.s.lines.some((l) => l.name === w)).length; }, word), true, 'every order with that article, and no other'); }); await page.evaluate(() => { const i = document.querySelector('.op-find input'); i.value = ''; i.dispatchEvent(new Event('input', { bubbles: true })); }); await sleep(300);
    t.step('thirty days: the period is shared with the home page'); await page.evaluate(() => document.querySelector('.op-per [data-r=trenteJours]').click()); await sleep(1200); await soon(async () => { const m = await see(page); same(m, '30 days'); assert.ok(m.all > 900); assert.equal(m.money, await page.evaluate(() => Math.round(window.KiwiDateRange.home().hero.amount * 100) / 100)); });
    await page.evaluate(() => document.querySelector('.op-per [data-r=aujourdhui]').click()); await sleep(1000);
    t.step('the ticket adds up'); await press(); await page.evaluate(() => { document.querySelectorAll('.op-row')[1].click(); }); await sleep(900); const paper = await page.evaluate(() => { const v = (e) => parseFloat(e.textContent.replace(/[^\d,]/g, '').replace(',', '.')); return { total: v(document.querySelector('.op-am bdi')), lines: [...document.querySelectorAll('.op-paper li b')].map(v) }; }); assert.equal(paper.lines.reduce((a, b) => a + b, 0), paper.total);
    if (size === 'phone') { assert.equal(await page.evaluate(() => { const b = document.querySelector('.op-paper nav button').getBoundingClientRect(); return !!document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2).closest('.op-paper'); }), true, 'nothing lies over the ticket'); await page.keyboard.press('Escape'); await sleep(700); assert.equal((await see(page)).sky, 'page', 'Escape closes the ticket first'); }
    t.step('Escape goes home; an order pressed there is the one that opens'); await page.keyboard.press('Escape'); await page.waitForFunction(() => document.documentElement.dataset.sky === 'home', { timeout: 25000 }); await sleep(500);
    const at = await page.evaluate(() => { const e = document.querySelectorAll('.ns-row')[2]; e.scrollIntoView({ block: 'center' }); const a = e.dataset.at; e.click(); return a; }); await page.waitForFunction(() => document.documentElement.dataset.sky === 'page', { timeout: 25000 }); await sleep(1500);
    assert.equal(await page.evaluate(() => { const s = window.KiwiSkyPages.transactions.state.sel; return s.t + '|' + s.v; }), at); assert.equal(await page.evaluate(() => { const s = window.KiwiSkyPages.transactions.state, x = s.T.find((q) => q.L.includes(s.sel)); return x.open && document.querySelectorAll('.op-row').length > 0; }), true, 'and its hour is open');
  })));
} finally { await h.close(); }

const shop = await openShop({ type: 'boutique', name: 'ciel' }), books = () => ({ ...shop.sql('SELECT count(*) n, COALESCE(sum(amount_cents),0) c FROM sales WHERE void_ts IS NULL')[0] });
try {
  await h.S.run('a true shop: the page is the books', async (t) => {
    const d = await shop.till(null, 'tablet', { printer: true }), add = async (id) => { await d.hit('.', { sel: `[data-bq-item=${id}]` }); await sleep(400); if (await d.see('#bq-sheet-add')) await d.hit('.', { sel: '#bq-sheet-add' }); await sleep(400); await d.hit('^Encaisser'); await d.hit('.', { sel: '[data-bq-m=especes]' }); await d.hit('.', { sel: '#bq-cash-ok' }); await sleep(1800); };
    await d.hit('^Ouvrir la caisse$'); await d.keys('300'); await d.hit('.', { sel: '[data-w=commit]' }); await d.until(() => !document.querySelector('k-cash-count')); await sleep(700); await add('p_foulard'); await add('p_ceinture');
    const o = await shop.dashboard(t, 'desktop', { storage: { kiwiSky: '1' } }), page = o.page; await page.waitForFunction(() => document.documentElement.classList.contains('sk-ready') && window.KiwiSkyHome.data, { timeout: 20000 }); await sleep(1500);
    t.step('a sale pressed on the home page opens by its number, even beside another one of the same minute and amount'); await page.waitForFunction(() => document.querySelectorAll('.ns-row[data-sale]:not([data-sale=""])').length === 2, { timeout: 15000 });
    for (const i of [1, 0]) {
      const key = await page.evaluate((n) => { const L = [...document.querySelectorAll('.ns-row')]; L.forEach((e) => { e.dataset.at = L[0].dataset.at; }); L[n].scrollIntoView({ block: 'center' }); L[n].click(); return L[n].dataset.sale; }, i);
      await page.waitForFunction((k) => { const s = document.documentElement.dataset.sky === 'page' && window.KiwiSkyPages.transactions.state.sel; return s && s.id === k; }, { timeout: 15000 }, key); await page.keyboard.press('Escape'); await page.waitForFunction(() => document.documentElement.dataset.sky === 'home', { timeout: 15000 }); await sleep(900);
    }
    await go(page); await sleep(900); let r = await see(page); same(r, 'two sales'); assert.deepEqual({ n: r.count, c: Math.round(r.money * 100) }, books());
    t.step('one press asks, and says what to do with the money; nothing has moved'); await page.evaluate(() => document.querySelector('.op-hd').click()); await sleep(900); await page.evaluate(() => [...document.querySelectorAll('.op-row')].find((x) => /Foulard/.test(x.textContent)).click()); await sleep(900); await page.evaluate(() => document.querySelector('[data-do=cancel]').click()); await sleep(400); r = await see(page); assert.match(r.ticket, /Annuler cette vente \?.*Rendez la somme en espèces/); assert.equal(books().n, 2);
    t.step('the second press cancels: it leaves the books and the page, and the journal keeps it'); await page.evaluate(() => document.querySelector('[data-do=yes]').click()); await sleep(3000); assert.deepEqual(books(), { n: 1, c: 12000 }); r = await see(page); assert.equal(r.money, 120); assert.equal(r.count, 1); assert.match(await page.evaluate(() => document.querySelector('.op-chips').innerText), /Annulations\s*1/); assert.match(await page.evaluate(() => document.querySelector('.op-list').innerText), /Vente annulée/);
    t.step('another page is drawn from the shop itself, never a 404, and every way home leads home');
    const at = (sky, id) => page.waitForFunction((k, i) => document.documentElement.dataset.sky === k && window.KiwiSkyTrip.page === i, { timeout: 25000 }, sky, id), nav = (id) => page.evaluate((i) => document.querySelector(`.sidebar [data-nav="${i}"]`).click(), id), away = () => page.evaluate(() => [...document.body.classList].some((c) => c.startsWith('page-')));
    for (const way of ['menu', 'Escape', 'back', 'through another page']) {
      await nav('equipe'); await at('page', 'equipe'); await sleep(700); assert.deepEqual(await page.evaluate(() => [!!document.querySelector('.sk-404')?.offsetWidth, document.querySelector('.sk-own.is').textContent.trim().length > 20]), [false, true], way);
      if (way === 'Escape') await page.keyboard.press('Escape'); else if (way === 'back') await page.evaluate(() => history.back()); else { if (way !== 'menu') { await nav('transactions'); await at('page', 'transactions'); await sleep(1500); /* long enough for the first page to be closed for good underneath: home must not open it again */ } await nav('accueil'); }
      await at('home', '').catch(async () => assert.fail(way + ': ' + JSON.stringify(await page.evaluate(() => [document.documentElement.dataset.sky, window.KiwiSkyTrip.page, document.body.className, location.hash])))); await sleep(300); assert.equal(await away(), false, way + ': the page underneath is closed too');
    }
    t.step('the page is loaded again while another page is open: it opens there, and one press leads home');
    await nav('equipe'); await at('page', 'equipe'); await sleep(1200); await page.reload({ waitUntil: 'load' }); await at('page', 'equipe'); await sleep(1200); await nav('accueil'); await at('home', ''); await sleep(1200); assert.deepEqual([await away(), await page.evaluate(() => window.KiwiSkyTrip.page)], [false, ''], 'home, and it stays home');
    assert.deepEqual(o.errors.filter((e) => !/WebSocket/.test(e)), []);
  });
} finally { await shop.stop(); }
const ends = [await h.S.finish({ exit: false }), await shop.S.finish({ exit: false })]; await h.close(); process.exit(ends.includes(1) ? 1 : Math.max(...ends)); // a failure in either world is a failure
