#!/usr/bin/env node
// « En ce moment » (assets/sky/kitchen.js) in a true restaurant: orders written in its queue, read back by the very route the
// kitchen screen reads. The home page says which customer is waiting, Commandes shows what is on the fire, and what changes
// in the kitchen changes there. It belongs to today, leaves the place to a search, and says when it could not read again.
import assert from 'node:assert/strict';
import { sleep } from './surface-matrix-lib.mjs';
import { openShop } from './shop-world.mjs';

const shop = await openShop({ type: 'restaurant', name: 'sky-kitchen' }), MIN = 6e4;
const put = (id, status, age, o = {}) => { const at = Date.now() - age * MIN; shop.db.prepare('INSERT OR REPLACE INTO orders (id, merchant, number, mode, table_no, total, lines, status, created_ts, updated_ts, channel) VALUES (?,?,?,?,?,?,?,?,?,?,?)').run(id, shop.merchant, o.number || 1, o.mode || 'table', o.table || '', 60, JSON.stringify(o.lines || [{ id: 'h', name: 'Harira', qty: 2, unitPrice: 30 }]), status, at, o.now ? Date.now() : at, 'kiwi'); };
const cards = (page) => page.$$eval('.sk-own.is[data-own="transactions"] .nw>li', (L) => L.map((n) => [n.querySelector('header b').textContent.replace(/\u00a0/g, ' '), n.classList.contains('slow'), (n.querySelector(':scope>p') || {}).textContent || '', [...n.querySelectorAll('ul li')].map((l) => l.textContent).join(' + ')]));
const shown = (page) => page.evaluate(() => { const n = document.querySelector('.sk-own.is[data-own="transactions"] .op-now'); return !!n && n.checkVisibility() && n.getBoundingClientRect().height > 40; });
const words = (page) => page.$eval('.sk-own.is[data-own="transactions"] .op-now .ns-h p', (e) => e.textContent.replace(/\u00a0/g, ' '));
try {
  await shop.S.run('what is on the fire, from the home page to Commandes', async (t) => {
    put('k-slow', 'accepted', 26, { table: '7', lines: [{ id: 't', name: 'Tajine <b>kefta</b>', qty: 1, unitPrice: 60, note: 'sans œuf' }, { id: 'x', name: 'Annulé', qty: 0, unitPrice: 9 }] }); put('k-ok', 'ready', 6, { table: '3', number: 2 });
    /* a shop that has never sold shows its first steps, not what waits */ const at = Date.now() - 2 * MIN; shop.db.prepare('INSERT INTO sales (id, merchant, amount, amount_cents, method, label, ref, ts, lines, channel, received_ts) VALUES (?,?,?,?,?,?,?,?,?,?,?)').run('k-sale', shop.merchant, 60, 6000, 'cash', 'Harira', 'KW-1', at, '[]', 'dining', at);
    const { page } = await shop.dashboard(t, 'desktop', { storage: { kiwiSky: '1' } }); await page.waitForFunction(() => window.KiwiSkyKitchen && window.KiwiSkyHome && window.KiwiSkyHome.up, { timeout: 25000 });
    t.step('the home page says which table is waiting, and leads to it'); const line = '.ns-d button[data-ask="fire"]'; await page.waitForSelector(line, { timeout: 20000 }); assert.match(await page.$eval(line, (e) => e.textContent.replace(/\u00a0/g, ' ')), /Une commande tarde en cuisine.*Table 7, depuis 2\d min/);
    await sleep(900); await page.$eval(line, (e) => { e.scrollIntoView({ block: 'center' }); }); await sleep(400); await page.click(line); await page.waitForFunction(() => window.KiwiSkyTrip.page === 'transactions' && document.querySelector('.sk-own.is[data-own="transactions"] .nw>li'), { timeout: 12000 }); await sleep(900);
    assert.deepEqual(await cards(page), [['Table 7', true, '', '1Tajine <b>kefta</b>sans œuf'], ['Table 3', false, 'Prête', '2Harira']]); assert.match(await words(page), /^1 commande en préparation, 1 prête\. La plus longue attend depuis 2\d min\.$/); assert.equal(await page.$('.nw b b'), null, 'a dish name is text');
    t.step('the kitchen says « ready », another order comes in: the page follows by itself'); put('k-slow', 'ready', 26, { table: '7', now: true }); put('k-new', 'pending', 0, { mode: 'takeout', number: 12 });
    await page.waitForFunction(() => document.querySelectorAll('.op-now .nw>li').length === 3 && !document.querySelector('.op-now .slow'), { timeout: 24000 }); await sleep(700); assert.deepEqual((await cards(page)).map((c) => [c[0], c[2]]), [['Table 7', 'Prête'], ['Table 3', 'Prête'], ['À emportern° 12', 'À accepter']]); assert.equal(await words(page), '2 commandes prêtes, 1 à accepter à la caisse');
    t.step('it leaves the place to what is looked for, and belongs to today'); await page.type('.op-find input', 'zzz'); await page.waitForFunction(() => document.querySelector('.op-now').classList.contains('no'), { timeout: 4000 }); assert.equal(await shown(page), false); await page.$eval('.op-find input', (i) => { i.value = ''; i.dispatchEvent(new Event('input', { bubbles: true })); }); await page.waitForFunction(() => !document.querySelector('.op-now').classList.contains('no'), { timeout: 4000 }); assert.equal(await shown(page), true);
    await page.click('.op-per [data-r="hier"]'); await page.waitForFunction(() => document.querySelector('.op-now').classList.contains('no'), { timeout: 6000 }); assert.equal(await shown(page), false); await page.click('.op-per [data-r="aujourdhui"]'); await page.waitForFunction(() => !document.querySelector('.op-now').classList.contains('no'), { timeout: 6000 }); assert.equal(await shown(page), true);
    t.step('the next reading fails: what is shown says when it was read'); await page.evaluate(() => { const f = window.fetch; window.fetch = function (u) { return /\/api\/order\/queue\?role=kitchen/.test(String(u && u.url || u)) ? Promise.resolve(new Response('{}', { status: 500 })) : f.apply(this, arguments); }; }); await page.waitForFunction(() => /^Lu à \d\d:\d\d\. La lecture suivante n’a pas abouti/.test((document.querySelector('.op-now .ns-h p') || {}).textContent || ''), { timeout: 24000 }); assert.equal((await cards(page)).length, 3);
  });
} finally { await shop.stop(); }
await shop.S.finish();
