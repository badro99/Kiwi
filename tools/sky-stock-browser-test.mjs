#!/usr/bin/env node
/* « Stock » under the living sky (assets/sky/page-stock.js, order.js, sample-week.js).
 * What is short is said once, with the same quantities on the page, on the home and in the order window; one order is written per
 * supplier, and what is ordered is no longer asked for; the sample café owes money to its own suppliers for deliveries it did
 * receive; an empty stock says what to do first; no price is made up on an item's card; a boutique keeps its own page. */
import assert from 'node:assert/strict';
import * as L from './page-template-lib.mjs';
import { harness } from './surface-matrix-lib.mjs';
const h = await harness('sky-stock');
const zz = (t) => new Promise((r) => setTimeout(r, t)), num = (t) => parseFloat(String(t).replace(/[^\d,.−-]/g, '').replace(',', '.').replace('−', '-')), PAGE = '.sk-own.is[data-own="stock"] ';
/* read until it is what is expected: a busy machine draws later, not differently */
const until = async (page, f, want, ms = 15000) => { const end = Date.now() + ms, w = JSON.stringify(want); let v; do { v = await page.evaluate(f); if (JSON.stringify(v) === w) return v; await zz(150); } while (Date.now() < end); return v; };
const open = async (t, store = 'cafe', storage = {}) => { const { ctx, page } = await L.openStore(h, store, { size: 'wide', lang: 'fr', locale: 'fr', data: { storage: { kiwiSky: '1', kiwiLang: 'fr', ...storage } } }); t.defer(() => ctx.close()); t.watch(page); await page.waitForFunction(() => document.documentElement.classList.contains('sk-ready')); return page; };
const go = async (page, sel) => { await page.evaluate(() => document.querySelector('.sidebar [data-nav="stock"]').click()); await page.waitForSelector(PAGE + sel); await zz(600); };
const press = async (page, sel) => { await page.waitForSelector(sel); await page.evaluate((q) => { const e = document.querySelector(q); e.scrollIntoView({ block: 'center' }); e.click(); }, sel); };
const shop = (items) => { const v = { id: 'stock-day-one', name: 'Table du Port', fullDisplay: 'Table du Port', slug: 'stock-day-one', type: 'restaurant', custom: true, location: 'Casablanca', siblings: '', status: '', txCount: 0, staffCount: 0, hours: '', methods: '', goal: 0 }; return { kiwiCustomVenues: JSON.stringify([v]), kiwiVenue: v.id, 'kiwi:stockOverlay:stock-day-one': JSON.stringify({ schemaVersion: 2, items, sups: [], cats: [], subcategories: [] }) }; };

await h.S.run('what is short, how much of it, and one order per supplier', async (t) => {
  const page = await open(t); await go(page, '.sk-todo .ds-r');
  t.step('the page, the stock’s own rule and the home say the same quantities');
  const W = await page.evaluate(() => { const D = window.KiwiStockOperatingDay, A = D.overviewAlerts(D.catalogue()).alerts; let home = null; window.dispatchEvent(new CustomEvent('kiwi:sample', { detail: { page: 'need', take: (x) => { home = x; } } })); return { L: A.map((i) => { const b = D.buy(i); return { id: String(i.id), n: i.name, q: b.want * b.factor, w: b.want, s: b.supplier, v: b.want * b.price }; }), home: home.tot }; });
  assert.ok(W.L.length >= 2 && W.L.every((x) => x.q > 0), 'the sample has something to order'); const all = W.L.reduce((n, x) => n + x.v, 0);
  assert.equal(num(await page.evaluate((s) => document.querySelector(s + '.sk-h .rp-big b').getAttribute('data-roll'), PAGE)), W.L.length);
  const R = await page.evaluate((s) => [...document.querySelectorAll(s + '.sk-todo .ds-r')].map((r) => ({ n: r.querySelector('.n b').textContent, q: r.querySelector('strong').textContent })), PAGE);
  assert.deepEqual(R.map((x) => x.n).sort(), W.L.map((x) => x.n).sort()); R.forEach((x) => assert.equal(num(x.q), W.L.find((y) => y.n === x.n).q, x.n)); assert.equal(num(W.home), Math.round(all), 'the home’s reminder gives the same total');
  t.step('the prices that went up are those of the suppliers’ cards, and what they cost in a week adds up');
  const U = await page.evaluate((s) => ({ said: document.querySelector(s + '.sk-up .ns-h p').innerText, L: [...document.querySelectorAll(s + '.sk-up .ds-r')].map((r) => ({ n: r.querySelector('.n b').textContent, now: r.querySelector('.l b').textContent, was: r.querySelector('.l small').textContent, pct: r.querySelector('strong').textContent.replace(/[\u2066\u2069]/g, ''), week: r.querySelector('strong.o').textContent.replace(/[\u2066\u2069]/g, '') })), up: window.KiwiVenue.getSuppliers().filter((x) => x.priceChangeLast30d > 5).map((x) => x.priceChangeLast30d) }), PAGE), n1 = (t) => num(t.replace('+', ''));
  assert.ok(U.L.length >= 2); U.L.forEach((x) => { assert.ok(num(x.now) > n1(x.was.replace(/^\D+/, '')), x.n); assert.ok(U.up.includes(n1(x.pct)), x.n + ' ' + x.pct); }); assert.ok(Math.abs(U.L.reduce((q, x) => q + n1(x.week), 0) - num(U.said.replace(/^.*environ/, ''))) <= U.L.length, U.said);
  t.step('two lines stay open, each with what it needs');
  await page.evaluate((s) => [...document.querySelectorAll(s + '.sk-todo .ds-r > .f')].slice(0, 2).forEach((b) => b.click()), PAGE); assert.equal(await until(page, () => document.querySelectorAll('.sk-todo .ds-r.on .sk-f').length, 2), 2);
  t.step('opening one more line does not count the stock again for every line that is open');
  const asked = await page.evaluate((q) => { const B = window.KiwiRestaurantStock, k = B.rows ? 'rows' : 'items', was = B[k], shut = () => [...document.querySelectorAll(q + '.sk-all .ds-r:not(.on) > button.f')]; let n = 0; B[k] = (...a) => { n += 1; return was(...a); }; const per = []; for (let i = 0; i < 4; i++) { n = 0; shut()[0].click(); per.push(n); } B[k] = was; for (let i = 0; i < 4; i++) document.querySelector(q + '.sk-all .ds-r.on > button.f').click(); return per; }, PAGE); assert.ok(asked.length === 4 && asked.every((n) => n <= 1), 'one reading for the whole page, not one per open line: ' + asked);
  t.step('an item’s card holds no price nobody recorded'); await press(page, PAGE + '.sk-todo .ds-r.on [data-sk="card"]'); await page.waitForSelector('.pp.fm .fm-ss');
  const card = await page.evaluate(() => document.querySelector('.pp.fm').textContent); assert.ok(!/Janv|Févr|★/.test(card), card); await page.keyboard.press('Escape'); await page.waitForFunction(() => !document.querySelector('.pp'));

  t.step('the order: everything short, by supplier, and a quantity one changes'); await press(page, PAGE + '[data-sk="make"]'); await page.waitForSelector('.pp.od .od-i'); await zz(700);
  assert.equal(await page.evaluate(() => document.querySelectorAll('.od .od-i').length), W.L.length); assert.equal(num((await page.evaluate(() => document.querySelector('.od-s').textContent)).split('environ')[1]), Math.round(all));
  assert.ok(await page.evaluate(() => [...document.querySelectorAll('.od-d button')].every((b) => !/invalid/i.test(b.textContent))), 'days are days'); const G = new Set(await page.evaluate(() => [...document.querySelectorAll('.od section h3')].map((e) => e.textContent)));
  const first = await page.evaluate(() => { const i = document.querySelector('.od [data-od-q]'), v = i.value; i.closest('.st').querySelector('[data-od="more"]').click(); return { id: i.dataset.odQ, v }; }); await press(page, '.od [data-od="day"]:nth-child(3)'); await press(page, '.od [data-od="go"]'); await page.waitForFunction(() => !document.querySelector('.pp.od'));
  const O = await page.evaluate(() => window.KiwiProcurement.doc().orders.map((o) => ({ s: o.supplierName || '', st: o.status, d: o.expectedDate, L: o.lines.map((l) => ({ id: String(l.itemId), q: l.qty })) }))); assert.equal(O.length, G.size, 'one order per supplier');
  O.forEach((o) => { assert.equal(o.st, 'draft'); assert.match(o.d, /^\d{4}-\d\d-\d\d$/); }); const Q = O.flatMap((o) => o.L); assert.equal(Q.length, W.L.length); Q.forEach((l) => assert.equal(l.q, W.L.find((x) => x.id === l.id).w + (l.id === first.id ? 1 : 0), l.id));
  t.step('what is ordered is no longer asked for'); assert.equal(await until(page, () => { const b = document.querySelector('.sk-own[data-own="stock"] [data-k="orders"]'); return b && b.getAttribute('aria-pressed'); }, 'true'), 'true');
  await press(page, PAGE + '[data-sk="tab"][data-k="overview"]'); assert.equal(await until(page, () => document.querySelectorAll('.sk-own[data-own="stock"] [data-sk="make"]').length + document.querySelectorAll('.sk-own[data-own="stock"] .sk-todo .ds-r').length * 100, W.L.length * 100), W.L.length * 100);
  assert.ok(await page.evaluate((n) => new RegExp(`^${n} commandes? à envoyer`).test(document.querySelector('.sk-own[data-own="stock"] .sk-h .rp-big').textContent), O.length));

  t.step('the café owes its own suppliers, for what they brought'); await press(page, PAGE + '[data-sk="tab"][data-k="suppliers"]'); await page.waitForFunction(() => /Boucherie Errazi/.test(document.querySelector('.sk-own[data-own="stock"]').textContent));
  const D = await page.evaluate(() => { const N = window.KiwiVenue.getSuppliers('cafeAtlas').map((s) => s.name.split(' · ')[0]), E = (window.KiwiStore ? window.KiwiStore.get('expenses', 'cafeAtlas') : null) || {}; let o = null; window.dispatchEvent(new CustomEvent('kiwi:sample', { detail: { page: 'owed', take: (x) => { o = x; } } })); const s = o.make({ sup: (id, name) => ({ id, name }), l: (sid, ago, dir, cents) => ({ sid, dir, cents }) }); return { N, S: s.suppliers.map((x) => x.name), due: s.lines.reduce((n, x) => n + (x.dir === 'in' ? 1 : -1) * x.cents, 0) / 100, bills: ((E.list || []).filter((x) => x.supplier)).map((x) => x.amountCents), in: s.lines.filter((x) => x.dir === 'in').map((x) => x.cents) }; });
  D.S.forEach((n) => assert.ok(D.N.some((x) => x.replace(/\W/g, '').startsWith(n.replace(/\W/g, '')) || n.startsWith(x)), n + ' is a supplier of the café')); assert.ok(D.due > 0); const due = String(Math.round(D.due)); assert.equal(await until(page, () => document.querySelector('.sk-own[data-own="stock"] .rp-big b').textContent.replace(/\D/g, ''), due), due); if (D.bills.length) D.in.forEach((c) => assert.ok(D.bills.includes(c), `${c} is in the expenses`));
});

await h.S.run('an empty stock, and one without minimums', async (t) => {
  let page = await open(t, 'cafe', shop([])); await go(page, '[data-sk="new"]'); assert.equal(await page.evaluate((s) => document.querySelectorAll(s + '.rp-figs, ' + s + '.sk-h').length, PAGE), 0, 'no zero is shown as a figure');
  await press(page, PAGE + '[data-sk="new"]'); await page.waitForSelector('.pp.fm');
  page = await open(t, 'cafe', shop([{ id: 'a', name: 'Tomates', category: 'legumes', unit: 'kg', currentStock: 0, parLevel: 0, reorderLevel: 0, costPerUnit: 8, supplier: 'Fournisseur A' }, { id: 'b', name: 'Oignons', category: 'legumes', unit: 'kg', currentStock: 12, parLevel: 0, reorderLevel: 0, costPerUnit: 5, supplier: 'Fournisseur A' }]));
  await go(page, '.sk-todo .ds-r'); assert.deepEqual(await page.evaluate((s) => [...document.querySelectorAll(s + '.sk-todo .ds-r strong')].map((e) => e.textContent), PAGE), ['', ''], 'no quantity is invented'); assert.ok(await page.evaluate((s) => /minimum/.test(document.querySelector(s + '.sk-h .rp-vs').textContent), PAGE));
});

await h.S.run('a boutique keeps its own page', async (t) => { const page = await open(t, 'boutique'); await go(page, '*'); await zz(1200); assert.equal(await page.evaluate((s) => document.querySelectorAll(s + '[data-sk]').length, PAGE), 0); });
await h.S.finish();
