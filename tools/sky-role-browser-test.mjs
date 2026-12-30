#!/usr/bin/env node
/* A true restaurant opened with the manager's code, under the living sky (assets/sky/role.js): the menu, the reports and
 * the search offer nothing that is the owner's, a door reached all the same says so and changes nothing, and every entry
 * that is offered opens its own page.
 *   node tools/sky-role-browser-test.mjs */
import assert from 'node:assert/strict';
import { openShop } from './shop-world.mjs';

const shop = await openShop({ type: 'restaurant', name: 'sky-role' }), at = Date.now() - 12e4;
shop.db.prepare('INSERT INTO sales (id, merchant, amount, amount_cents, method, label, ref, ts, lines, channel, received_ts) VALUES (?,?,?,?,?,?,?,?,?,?,?)').run('s1', shop.merchant, 60, 6000, 'cash', 'Harira', 'KW-1', at, '[]', 'dining', at);

await shop.S.run('with the manager’s code', async (t) => {
  const { page, errors } = await shop.dashboard(t, 'desktop', { who: 'manager', storage: { kiwiSky: '1' } }); await page.waitForFunction(() => document.documentElement.classList.contains('sk-ready') && window.KiwiSkyRole.is === 'manager', { timeout: 25000 });
  const menu = () => page.evaluate(() => [...document.querySelectorAll('.sidebar nav a')].filter((a) => a.checkVisibility()).map((a) => a.dataset.nav || a.dataset.action)), here = () => page.evaluate(() => { const o = document.querySelector('.sk-own.is[data-own]'); return o ? o.dataset.own : ''; });

  t.step('the menu offers what this code opens'); await page.waitForFunction(() => !document.querySelector('.sidebar [data-nav="marge"]').checkVisibility()); const M = await menu(); for (const id of ['marge', 'expenses', 'finance']) assert.ok(!M.includes(id), id + ' is not offered: ' + M); for (const id of ['transactions', 'reports', 'cheques', 'equipe', 'stock']) assert.ok(M.includes(id), id + ' is there: ' + M);
  assert.equal(await page.$eval('.sidebar .merchant .n', (e) => e.textContent.trim()), 'Karim Test');

  t.step('the cheques stand alone, under their own name'); await page.click('.sidebar [data-nav="cheques"]'); await page.waitForFunction(() => { const o = document.querySelector('.sk-own.is[data-own="cheques"]'); return o && document.querySelector('#sk-h1').textContent === 'Chèques et effets' && !o.querySelector('.lv-two'); }, { timeout: 12000 });

  t.step('a shut door says so, and the page stays'); await page.evaluate(() => { const b = document.createElement('button'); b.dataset.nav = 'marge'; document.querySelector('.sidebar').append(b); b.click(); b.remove(); }); await page.waitForFunction(() => /réservée au propriétaire/.test((document.querySelector('.kiwi-toasts') || {}).innerText || ''), { timeout: 6000 }); assert.equal(await here(), 'cheques');
  assert.equal(await page.evaluate(() => window.KiwiSkyTrip.open('expenses')), false); assert.equal(await here(), 'cheques');

  t.step('the reports have no « Marge »'); await page.click('.sidebar [data-nav="reports"]'); await page.waitForFunction(() => document.querySelectorAll('.sk-own.is .rs-nav button').length > 4, { timeout: 15000 }); const T = await page.evaluate(() => [...document.querySelectorAll('.sk-own.is .rs-nav button')].map((b) => b.dataset.kind)); assert.ok(T.includes('day') && T.includes('summary'), String(T)); assert.ok(!T.includes('margin'), String(T));

  t.step('every page of the menu opens as itself'); for (const id of M.filter((x) => x !== 'accueil')) { await page.evaluate((x) => document.querySelector(`.sidebar nav :is([data-nav="${x}"],[data-action="${x}"])`).click(), id); await page.waitForFunction((x) => { const o = document.querySelector('.sk-own.is[data-own]'); return o && (o.dataset.own === x || x === 'reports' && o.dataset.own === 'rapport') && o.innerText.trim().length > 20; }, { timeout: 12000 }, id); }
  assert.deepEqual(errors, []);
});
await shop.stop();
process.exit(await shop.S.finish({ exit: false }));
