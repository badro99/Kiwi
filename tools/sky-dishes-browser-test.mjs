#!/usr/bin/env node
/* tools/sky-dishes-browser-test.mjs · « Analyse du menu » under the living sky (assets/sky/page-dishes.js).
 * What is held here: the page says KiwiRestaurantMenuWorkspace.analysis.dishes and nothing else, and Marge réelle counts the same
 * ingredients; dish by dish and section by section, the parts add up to what the menu leaves; another price is counted, saved and
 * taken back; a dish put first goes back to its place; no name leaves its family on the map; nothing is counted twice while the
 * page is only being read; and the owner's figures are drawn for the owner only. */
import * as L from './page-template-lib.mjs';
import { harness } from './surface-matrix-lib.mjs';
import assert from 'node:assert/strict';

const h = await harness('sky-dishes'), zz = (t) => new Promise((r) => setTimeout(r, t));
const open = async (t, size, lang) => {
  const { ctx, page } = await L.openStore(h, 'cafe', { size, lang, locale: lang, data: { storage: { kiwiSky: '1', kiwiLang: lang } } }); t.defer(() => ctx.close()); t.watch(page);
  await page.waitForFunction(() => document.documentElement.classList.contains('sk-ready')); await page.waitForSelector('.sidebar [data-nav="finance"]'); await page.evaluate(() => document.querySelector('.sidebar [data-nav="finance"]').click()); await page.waitForSelector('.sk-own.is[data-own="finance"] .ds-l .ds-r'); await zz(700);
  return page;
};
const num = (t) => +String(t || '').replace(/[−-]/, '-').replace(/[^\d-]/g, ''), cents = (t) => +String(t || '').replace(/[−-]/, '-').replace(/[^\d,.-]/g, '').replace(',', '.').replace(/\.$/, '');
const tap = async (page, q) => { await page.evaluate((q) => document.querySelector(q).click(), q); await zz(350); };
const texts = (page, q) => page.evaluate((q) => [...document.querySelectorAll(q)].map((e) => e.dataset.roll || e.textContent), q);
const books = (page, d) => page.evaluate((d) => { const r = window.KiwiRestaurantMenuWorkspace.analysis.dishes(d); return { left: r.left, cost: r.cost, sold: r.sold, items: r.items.map((x) => ({ id: String(x.item.id), name: x.name, price: +x.item.price, qty: x.qty, priced: x.pricedQty, unit: x.unitCost, profit: x.profit, q: x.quadrant })) }; }, d);
const sum = (a) => a.reduce((x, y) => x + y, 0);
/* a name that leaves its family, or lies on another one */
const strays = () => {
  const m = document.querySelector('.sk-own.is .pg-map'), Z = [...m.querySelectorAll('.z')].map((z) => z.getBoundingClientRect()), N = [...m.querySelectorAll('.d')].map((d) => ({ d: d.getBoundingClientRect(), s: d.querySelector('span') })).filter(({ s }) => getComputedStyle(s).visibility !== 'hidden').map(({ d, s }) => ({ t: s.textContent, d, r: s.getBoundingClientRect() })), O = [];
  N.forEach((n, i) => { const x = n.d.left + n.d.width / 2, y = n.d.top + n.d.height / 2, z = Z.find((r) => x >= r.left && x <= r.right && y >= r.top && y <= r.bottom); if (!z || n.r.left < z.left || n.r.right > z.right || n.r.top < z.top || n.r.bottom > z.bottom) O.push('out: ' + n.t); N.slice(i + 1).forEach((k) => { if (n.r.left < k.r.right - 1 && n.r.right > k.r.left + 1 && n.r.top < k.r.bottom - 1 && n.r.bottom > k.r.top + 1) O.push(`${n.t} on ${k.t}`); }); });
  return { n: N.length, O };
};

const wide = h.S.run('café wide fr', async (t) => {
  const page = await open(t, 'wide', 'fr'), hero = async () => num((await texts(page, '.sk-own.is .rp-big [data-roll]'))[0]); t.step('one calculation, and every part adds up');
  const B = await books(page, 30); assert.equal(await hero(), Math.round(B.left));
  await tap(page, '[data-ds="rest"]'); const R = (await texts(page, '.ds-r>.f>strong:not(.o)')).map(num); assert.equal(R.length, B.items.length, 'every dish is in the list'); assert.ok(Math.abs(sum(R) - B.left) <= R.length, 'dish by dish'); assert.deepEqual(R.slice(0, 13), [...R.slice(0, 13)].sort((a, b) => b - a), 'what leaves the most comes first');
  const X = (await texts(page, '.ds-s .lv-n')).map(num); assert.ok(X.length >= 3 && Math.abs(sum(X) - B.left) <= X.length, 'section by section');
  const M = await page.evaluate(strays); assert.deepEqual(M.O, [], 'each name stays in its family'); assert.ok(M.n >= 11, `${M.n} dishes are named`);

  t.step('a line opens, another price is tried, saved and taken back'); const tea = B.items.find((x) => x.name === 'Thé à la menthe'), row = `.ds-r[data-key="${tea.id}"]`; await tap(page, row + '>.f'); const parts = (await texts(page, row + ' dl dd')).map(cents); assert.ok(Math.abs(sum(parts) - tea.price) < .02, 'its price, taken apart');
  await tap(page, row + ' [data-ds="plus"]'); const gain = (await page.evaluate((p) => window.KiwiCost.netOf(p + 1) - window.KiwiCost.netOf(p), tea.price)) * tea.priced; assert.equal(num((await texts(page, row + ' [data-tj]'))[0].split('MAD')[0]), Math.round(gain), 'what one dirham more brings');
  const now = () => page.evaluate((id) => window.KiwiMenuStore.items().find((i) => String(i.id) === id).price, tea.id); await tap(page, row + ' [data-ds="save"]'); assert.equal(await now(), tea.price + 1); await tap(page, row + ' [data-ds="back"]'); assert.equal(await now(), tea.price, 'and back');
  await tap(page, '.ds-r:nth-child(2)>.f'); assert.equal(await page.evaluate(() => document.querySelectorAll('.ds-r.on').length), 2, 'two dishes can be compared');

  t.step('put first, and back in its place'); const shelf = () => page.evaluate(() => { const I = window.KiwiMenuStore.items(), id = document.querySelector('.ds-do [data-ds="first"],.ds-do [data-ds="undo"]').dataset.id, c = I.find((i) => String(i.id) === id).catId; return { id, L: I.filter((i) => i.catId === c).map((i) => String(i.id)) }; });
  const was = await shelf(); assert.notEqual(was.L[0], was.id); await tap(page, '[data-ds="first"]'); assert.equal((await shelf()).L[0], was.id); await tap(page, '[data-ds="undo"]'); assert.deepEqual(await shelf(), was);

  t.step('counted once while it is being read, and again when a price changes');
  const calls = await page.evaluate(async (id) => { const A = window.KiwiRestaurantMenuWorkspace.analysis, f = A.dishes; let n = 0; A.dishes = (d) => { n += 1; return f.call(A, d); }; for (let i = 0; i < 4; i++) window.KiwiSkyLive.now(); const still = n, S = window.KiwiMenuStore, p = S.items().find((i) => String(i.id) === id).price; S.updateItem(id, { price: p + 2 }); window.KiwiSkyLive.now(); const after = n; S.updateItem(id, { price: p }); A.dishes = f; return { still, after }; }, tea.id); assert.equal(calls.still, 0); assert.ok(calls.after >= 1);

  t.step('a count belongs to its shop'); const other = await page.evaluate(() => { const A = window.KiwiRestaurantMenuWorkspace.analysis, B = window.KiwiSkyBooks, f = A.dishes, g = B.shop; let n = 0; A.dishes = (d) => { n += 1; return f.call(A, d); }; B.shop = () => 'another|shop'; window.KiwiSkyLive.now(); const id = document.querySelector('.ds-r').dataset.key, p = window.KiwiMenuStore.items().find((i) => String(i.id) === id).price, first = n; B.shop = g; document.querySelector('.ds-do [data-ds="first"]').click(); const L = window.KiwiMenuStore.items().map((i) => i.id).join(); A.dishes = f; return { first, p, L }; }); assert.ok(other.first >= 1, 'another shop never sees the count of this one'); assert.equal(other.L, (await page.evaluate(() => window.KiwiMenuStore.items().map((i) => i.id).join())), 'and nothing is written from it');

  t.step('seven days, then what is left once the rent is paid, on the same days'); await tap(page, '[data-span="7"]'); await zz(900); assert.equal(await hero(), Math.round((await books(page, 7)).left)); await tap(page, '[data-span="30"]'); await zz(600);
  await tap(page, '[data-ds="kept"]'); await page.waitForFunction(() => { const e = document.querySelector('.sk-own.is'); return e && e.dataset.own === 'marge' && e.querySelector('.mg-bar') && document.querySelector('[data-mr-period="trenteJours"]').classList.contains('on'); }, { timeout: 15000 });
  const goods = await page.evaluate(() => window.KiwiMarge.collect('trenteJours').wf.rows.find((x) => x.key === 'goods').value); assert.ok(Math.abs(Math.abs(goods) - B.cost) <= Math.max(2, B.cost * .002), `the same ingredients on both pages: ${Math.round(goods)} and ${Math.round(B.cost)}`);
});

const phone = h.S.run('café phone ar', async (t) => {
  const page = await open(t, 'phone', 'ar'); t.step('nothing is cut, and nothing is drawn for another person'); await tap(page, '.ds-r:nth-child(2)>.f'); await zz(500);
  assert.deepEqual(await page.evaluate(() => [...document.querySelectorAll('.sk-own.is *')].filter((e) => { const r = e.getBoundingClientRect(); return r.width && (r.left < -1 || r.right > innerWidth + 1); }).map((e) => e.className)), [], 'nothing is wider than the phone'); assert.deepEqual((await page.evaluate(strays)).O, []);
  await tap(page, '.pg-map .d'); await page.waitForSelector('.ds-pop .ds-try'); await page.keyboard.press('Escape'); await zz(900); assert.ok(await page.evaluate(() => !!document.querySelector('.sk-own.is .ds-l')), 'closing the dish leaves the page open');
  await page.evaluate(() => { window.__kiwiRole = 'manager'; window.KiwiSkyLive.now(); }); await zz(300); assert.ok(!(await page.evaluate(() => !!document.querySelector('.sk-own.is :is(.ds-l,.ds-do,.ds-s)'))), 'the owner’s figures are the owner’s');
});
await Promise.all([wide, phone]); await h.close(); await h.S.finish();
