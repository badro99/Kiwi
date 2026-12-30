#!/usr/bin/env node
// A shop with a very large book, on the new dashboard: 1 000 articles in stock and 5 000 customers.
// On a device that had never seen the shop, each article wrote its opening balance alone and redrew the page to write the
// next one: 200 articles held the home page for 8 s, 1 000 never opened. The customers page wrote 5 000 lines (7 s).
// Nothing here is timed (a busy machine would lie): what is counted is how often the stock ledger is read and written,
// and how many lines a page writes. What is looked for, sorted and counted still covers the whole book.
import assert from 'node:assert/strict';
import { openShop, sleep } from './shop-world.mjs';

const ITEMS = 1000, PEOPLE = 5000, shop = await openShop({ type: 'restaurant', name: 'sky-large' });
const stock = shop.docOf('stock'), base = stock.items; stock.items = Array.from({ length: ITEMS }, (_, i) => ({ ...base[i % base.length], id: 'big' + i, name: `${base[i % base.length].name} ${i}`, currentStock: 1 + i % 9 }));
shop.db.prepare("UPDATE store_docs SET data = ?, rev = rev + 1, updated_ts = ? WHERE merchant = ? AND feature = 'stock'").run(JSON.stringify(stock), Date.now(), shop.merchant);
/* sales typed as an amount: the ticket names no dish */
const sale = shop.db.prepare('INSERT INTO sales (id, merchant, amount, amount_cents, method, label, ref, ts, channel, received_ts) VALUES (?,?,?,?,?,?,?,?,?,?)'); for (let i = 0; i < 12; i++) { const ts = Date.now() - 864e5 - i * 6e5; sale.run('bare' + i, shop.merchant, 60, 6000, 'cash', 'Table 1', 'B' + i, ts, 'dinein', ts); }

await shop.S.run('1 000 articles, 5 000 customers', async (t) => {
  const { page, errors } = await shop.dashboard(t, 'desktop', { lang: 'fr', storage: { kiwiSky: '1' } });
  await page.waitForFunction(() => document.documentElement.classList.contains('sk-ready') && window.KiwiRestaurantStock && window.KiwiInventory, { timeout: 25000 });
  const go = (id) => page.evaluate((x) => document.querySelector(`.sidebar nav :is([data-nav="${x}"],[data-action="${x}"])`).click(), id), on = (id) => page.waitForFunction((x) => window.KiwiSkyTrip.page === x && document.querySelector(`.sk-own.is[data-own="${x}"]`), { timeout: 20000 }, id);
  /* a page on its way in has no words yet: they are waited for */
  const text = async (id) => (await page.waitForFunction((x) => { const e = document.querySelector(`.sk-own.is[data-own="${x}"]`); return e && e.innerText.length > 80 && e.innerText.replace(/[\s\u00a0\u202f]+/g, ' '); }, { timeout: 15000 }, id)).jsonValue();

  t.step('every opening balance is there, written together');
  await page.waitForFunction((n) => window.KiwiRestaurantStock.rows().length === n && window.KiwiInventory.synced() && Object.keys(window.KiwiInventory.snapshot()).length === n, { timeout: 20000 }, ITEMS);
  await page.evaluate(() => { const g = Storage.prototype.getItem, s = Storage.prototype.setItem; window.__n = { get: 0, set: 0 }; const L = (k) => String(k).startsWith('kiwi:inventoryLedger:v1:'); Storage.prototype.getItem = function (k) { if (L(k)) window.__n.get++; return g.call(this, k); }; Storage.prototype.setItem = function (k, v) { if (L(k)) window.__n.set++; return s.call(this, k, v); }; });

  t.step('Stock opens without reading the ledger once per article'); await go('stock'); await on('stock'); await page.waitForFunction(() => /articles/.test(document.querySelector('.sk-own.is[data-own="stock"]').innerText), { timeout: 15000 }); await sleep(900);
  const n = await page.evaluate(() => window.__n); assert.ok(n.get < ITEMS / 2, `the ledger was read ${n.get} times`); assert.ok(n.set < 5, `the ledger was written ${n.set} times`); assert.match(await text('stock'), /1 ?000 articles/);

  t.step('the page looks again by itself without asking the whole alert rule once per article, and writes a dozen lines first');
  const again = await page.evaluate(() => { const D = window.KiwiStockOperatingDay, was = D.overviewAlerts; let n = 0; D.overviewAlerts = (x) => { n++; return was(x); }; window.KiwiSkyLive.refresh(); D.overviewAlerts = was; return n; }); assert.ok(again < 3, `the rule was asked ${again} times`);
  const todo = () => page.evaluate(() => document.querySelectorAll('.sk-own.is[data-own="stock"] .sk-todo .ds-r').length), few = await todo(); assert.ok(few > 0 && few <= 34, few + ' lines'); await page.evaluate(() => document.querySelector('.sk-own.is[data-own="stock"] [data-sk="still"]').click()); await page.waitForFunction((x) => document.querySelectorAll('.sk-own.is[data-own="stock"] .sk-todo .ds-r').length === x + 60, { timeout: 8000 }, few);

  t.step('the bell looks at the stock every minute, and opens the ledger once'); const bell = await page.evaluate(() => { window.__n.get = 0; const L = window.KiwiStockBriefing.items(); return [L.length, window.__n.get]; }); assert.equal(bell[0], ITEMS); assert.ok(bell[1] < 10, `the ledger was read ${bell[1]} times`);

  t.step('what a supplier has raised is said, with what it was; a price that did not move is not');
  await page.evaluate(() => { const day = 864e5, now = Date.now(), got = (itemId, cost, ago, who) => ({ id: `rc-${itemId}-${ago}`, itemId, qty: 5, reason: 'receipt', unitCost: cost, occurredTs: now - ago * day, meta: { supplierName: who } }); window.KiwiInventory.addMany([got('big1', 10, 40, 'Fournisseur Un'), got('big1', 12.5, 2, 'Fournisseur Un'), got('big2', 20, 40, 'Fournisseur Un'), got('big2', 20, 2, 'Fournisseur Un'), got('big3', 9, 40, 'Fournisseur Un'), got('big3', 8, 2, 'Fournisseur Un')]); });
  await page.waitForFunction(() => { const e = document.querySelector('.sk-own.is[data-own="stock"] .sk-up'); return e && e.querySelectorAll('.ds-r').length === 1; }, { timeout: 15000 }); const rose = (await page.evaluate(() => document.querySelector('.sk-own.is[data-own="stock"] .sk-up').innerText)).replace(/[\s\u00a0\u2066-\u2069]+/g, ' ');
  assert.match(rose, /Ce prix a monté/); assert.match(rose, /Fournisseur Un/); assert.match(rose, /12,50 MAD/); assert.match(rose, /contre 10 MAD/); assert.match(rose, /\+25 %/);

  t.step('5 000 customers: the page writes the first lines and says how many wait');
  await page.evaluate((N) => { const L = Array.from({ length: N }, (_, i) => ({ id: 'x' + i, name: `Cliente ${String(i).padStart(4, '0')}`, phone: '06' + String(10000000 + i), email: '', city: 'Casablanca', visits: 1 + i % 40, spend: 40 + i, points: 0, stamps: 0, lastSeen: Date.now() - (i % 200) * 864e5, firstSeen: Date.now() - 3e10, history: [] })); Object.assign(window.KiwiClients, { list: () => L, count: () => N, hasBook: () => true, get: (id) => L.find((c) => c.id === id) }); }, PEOPLE);
  await go('clients-directory'); await on('clients-directory'); const lines = () => page.evaluate(() => [document.querySelectorAll('.cd-rows tbody tr').length, document.querySelectorAll('.sk-own.is[data-own="clients-directory"] .lv-tr0').length]);
  await page.waitForFunction(() => document.querySelectorAll('.sk-own.is[data-own="clients-directory"] .lv-tr0').length > 20, { timeout: 15000 }); let [kept, seen] = await lines(); assert.ok(kept <= 260, kept + ' lines written'); const said = await text('clients-directory'); assert.match(said, /5 ?000/); assert.match(said, new RegExp(`Afficher la suite \\(${String(PEOPLE - seen).replace(/(\d)(\d{3})$/, '$1 $2')}\\)`));

  t.step('more, as far as one wants'); for (let i = 0; i < 3; i++) { const was = seen; await page.evaluate(() => document.querySelector('.sk-own.is[data-own="clients-directory"] [data-more]').click()); await page.waitForFunction((x) => document.querySelectorAll('.sk-own.is[data-own="clients-directory"] .lv-tr0').length > x, { timeout: 8000 }, was); [kept, seen] = await lines(); } assert.ok(seen > 260 && kept >= seen, `${seen} drawn, ${kept} written`);

  t.step('the last of the book is found'); const field = await page.evaluateHandle(() => [...document.querySelectorAll('.sk-own.is[data-own="clients-directory"] input')].find((e) => e.checkVisibility())); await field.click(); await page.keyboard.type('Cliente 0003'); await page.waitForFunction(() => { const L = [...document.querySelectorAll('.sk-own.is[data-own="clients-directory"] .lv-tr0')]; return L.length === 1 && /Cliente 0003/.test(L[0].innerText); }, { timeout: 8000 });

  t.step('asked for from the search, someone far down the book opens'); await go('stock'); await on('stock'); await page.evaluate(() => window.KiwiSkyTrip.open('clients-directory', { id: 'x7', q: 'Cliente 0007' })); await page.waitForFunction(() => { const p = document.querySelector('.pp'); return p && /Cliente 0007/.test(p.innerText); }, { timeout: 15000 });
  t.step('sales whose tickets name no dish are never called « nothing sold »'); await go('finance'); await on('finance'); const menu = await text('finance'); assert.match(menu, /Vos tickets ne disent pas quels plats/); assert.doesNotMatch(menu, /Rien de vendu/);
  await page.evaluate(() => { const B = window.KiwiSkyBooks; B.tickets = () => []; window.KiwiSkyLive.now(); }); await page.waitForFunction(() => /Rien de vendu/.test(document.querySelector('.sk-own.is[data-own="finance"]').innerText), { timeout: 8000 });
  assert.deepEqual(errors, []);
});
await shop.S.finish();
