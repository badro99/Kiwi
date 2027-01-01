#!/usr/bin/env node
// Online, the sky is for the shops named in dashboard.html, and for them only. One owner, two shops, on a page that
// is not on this computer: the shop that is not named keeps today's look and never downloads a file of the sky; the
// named one opens on it; going from one to the other changes the look; ?sky=0 turns it off on the device; and if one
// script of the sky does not arrive, the owner works in today's look instead of a half-drawn page.
import assert from 'node:assert/strict';
import { openShop, sleep } from './shop-world.mjs';

const w = await openShop({ type: 'restaurant', name: 'sky-shops', host: 'kiwi.example' }), NAMED = 'amira-cafe';
const copy = (table, change) => { for (const r of w.db.prepare(`SELECT * FROM ${table} WHERE merchant = ?`).all(w.merchant)) { const row = { ...r, ...change(r) }, cols = Object.keys(row); w.db.prepare(`INSERT INTO ${table} (${cols.join(',')}) VALUES (${cols.map(() => '?').join(',')})`).run(...cols.map((c) => row[c])); } };
copy('merchant_config', () => ({ merchant: NAMED, name: 'TEST KIWI AMIRA' })); copy('staff_pins', (r) => ({ merchant: NAMED, id: r.id + '_a' })); copy('store_docs', () => ({ merchant: NAMED })); copy('menus', () => ({ merchant: NAMED }));

const look = (page) => page.evaluate(() => ({ sky: document.documentElement.dataset.sky || '', home: !!document.querySelector('.sk-ch'), shop: localStorage.getItem('kiwiLiveMerchant') }));
try {
  await w.S.run('two shops of one owner, online', async (t) => {
    const d = await w.dashboard(t, 'desktop', { storage: { kiwiSky: '1' } }), page = d.page; let asked = [], loads = 0;
    page.on('request', (r) => { if (/\/assets\/sky\//.test(r.url())) asked.push(r.url().split('/').pop()); }); page.on('framenavigated', (f) => { if (f === page.mainFrame()) loads++; });
    const url = page.url().split('?')[0], clear = () => { asked = []; loads = 0; };
    const settled = (sky) => page.waitForFunction((s) => window.KiwiLive && window.Kiwi && (s ? document.documentElement.dataset.sky === 'home' && window.KiwiSkyHome && window.KiwiSkyHome.up : !document.documentElement.hasAttribute('data-sky')), { timeout: 25000 }, sky);
    const pick = async (named) => { await page.evaluate(() => document.querySelector('[data-action="venue-toggle"]').click()); await page.waitForFunction(() => document.querySelectorAll('[data-action="venue-pick"][data-venue]').length === 2, { timeout: 15000 }); await sleep(300); await page.evaluate((n) => { const b = [...document.querySelectorAll('[data-action="venue-pick"][data-venue]')].find((e) => /AMIRA/.test(e.innerText) === n); b.click(); }, named); };

    t.step('a shop that is not named, even with the setting or the link'); clear(); await page.goto(url + '?sky=1', { waitUntil: 'load' }); await settled(false); await sleep(2500);
    assert.deepEqual([(await look(page)).sky, asked, loads], ['', [], 1], 'today’s look, nothing of the sky asked for, no reload');
    t.step('every shop of Amira’s account is named, no other');
    assert.deepEqual(await page.evaluate((L) => L.map((m) => !!window.KiwiSkyFor(m)), ['amira-cafe', 'amira-boutique', 'pressing-amira', 'art-de-table-by-amira', 'hotel-amira', 'supermarket-amira-try', 'jon-s-burgers-blue-tacos', 'amira', '']), [true, true, true, true, true, true, false, false, false]);
    t.step('the named one: the page comes back in its look'); clear(); await d.open(''); await pick(true); await page.waitForFunction(() => document.documentElement.hasAttribute('data-sky'), { timeout: 20000 }); await settled(true); assert.equal((await look(page)).shop, NAMED); assert.equal(loads, 2, 'opened once, reloaded once'); assert.ok(asked.length > 40);
    /* the bookings page is the real one from the first instant a page can be pressed, never the « add a booking » list kept for a page not built yet */
    await page.evaluateOnNewDocument(() => { const n = window.__book = { right: 0, wrong: 0 }, look = () => { const H = window.Kiwi && window.Kiwi.handlers; if (H && Object.keys(H).some((k) => H[k] && H[k].__kiwiStarter)) n[(H['nav-reservations'] || {}).__kiwiReservations ? 'right' : 'wrong']++; if (performance.now() < 9000) setTimeout(look, 15); }; look(); });
    t.step('from then on it opens on it at once'); clear(); await d.open(''); await settled(true); await sleep(1500); const book = await page.evaluate(() => window.__book); assert.ok(book.right > 5 && !book.wrong, JSON.stringify(book)); assert.equal(loads, 1); assert.equal((await look(page)).home, true);
    t.step('?sky=0 turns it off here, ?sky=1 back on'); clear(); await page.goto(url + '?sky=0', { waitUntil: 'load' }); await settled(false); await sleep(1500); assert.deepEqual([asked, loads], [[], 1]); await page.goto(url, { waitUntil: 'load' }); await settled(false); await sleep(800); assert.deepEqual(asked, [], 'it stays off'); await page.goto(url + '?sky=1', { waitUntil: 'load' }); await settled(true);
    t.step('back to the other shop, back to today’s look'); await d.open(''); await settled(true); clear(); await pick(false); await page.waitForFunction(() => !document.documentElement.hasAttribute('data-sky'), { timeout: 20000 }); await settled(false); await sleep(1500); assert.deepEqual([asked, loads], [[], 1]); assert.equal((await look(page)).shop, w.merchant);
    t.step('a script of the sky that does not arrive: today’s look, for this visit'); await d.open(''); await pick(true); await page.waitForFunction(() => document.documentElement.hasAttribute('data-sky'), { timeout: 20000 }); await settled(true);
    await page.setRequestInterception(true); const cut = (r) => (/\/assets\/sky\/sheet\.js/.test(r.url()) ? r.abort() : r.continue()); page.on('request', cut); clear(); await page.goto(url, { waitUntil: 'load' }); await settled(false); await sleep(1500); assert.equal((await look(page)).sky, ''); assert.equal(loads, 2);
  });
} finally { await w.stop(); await w.S.finish(); }
