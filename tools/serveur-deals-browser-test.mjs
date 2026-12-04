#!/usr/bin/env node
/* serveur-deals-browser-test · the waiter app (kiwi-serveur.html, demo,
 * French) with a « 2 pour 1 » published from the dashboard
 * (assets/caisse/deals.js, settle(..., {local: true})).
 *   · the menu tile wears the pastille and its price;
 *   · two taps on the dish: one paid line, one free line at 0 stamped with
 *     the offer, both still the waiter's own draft (sourceLocal);
 *   · a third tap: two paid, one free (the fold gives the units back first);
 *   · a line already sent to the kitchen (sentQty) is never split again, but
 *     its units count: the next round's unit completes the pair;
 *   · a row back from the till (no sourceLocal) is canonical, left alone.
 * No backend: every /api call fails fast. Demo data only.
 * Spec: docs/superpowers/specs/2026-12-02-restaurant-promotions-design.md */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { suite } from './browser-trace.mjs';

const root = process.env.KIWI_ROOT || path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let puppeteer;
try { puppeteer = createRequire(path.join(root, 'app/package.json'))('puppeteer-core'); }
catch { console.log('○ skip: puppeteer-core unavailable, browser assertions not executed'); process.exit(process.env.CI ? 1 : 0); }
const bin = process.env.KIWI_CHROMIUM_BIN || ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/chromium', '/usr/bin/google-chrome'].find(fs.existsSync);
if (!bin) { console.log('○ skip: Chromium unavailable, browser assertions not executed'); process.exit(process.env.CI ? 1 : 0); }

const mime = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.json': 'application/json', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
const server = http.createServer((req, res) => {
  const pathname = decodeURIComponent(new URL(req.url, 'http://local').pathname);
  if (pathname.startsWith('/api/') || pathname === '/kiwi-sw.js') { res.writeHead(404); res.end(); return; }
  const p = path.resolve(root, '.' + pathname);
  if (!p.startsWith(root + path.sep)) { res.writeHead(403); res.end(); return; }
  fs.readFile(p, (err, data) => {
    res.writeHead(err ? 404 : 200, { 'Content-Type': mime[path.extname(p)] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
    res.end(err ? '' : data);
  });
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${server.address().port}`;
const browser = await puppeteer.launch({ executablePath: bin, headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage', '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1'] });
const S = suite('serveur-deals', { browser });
const check = (yes, msg) => { assert.ok(yes, msg); console.log('  ✓ ' + msg); };

try {
  await S.run('waiter app · a « 2 pour 1 » on the table draft', async (tr) => {
    const ctx = await browser.createBrowserContext();
    tr.defer(() => ctx.close());
    const page = tr.watch(await ctx.newPage());
    await page.setViewport({ width: 1366, height: 900 });
    page.on('dialog', (d) => d.dismiss().catch(() => {}));
    const errors = [];
    page.on('pageerror', (e) => errors.push(String(e && e.message || e)));
    tr.step('open the demo waiter app');
    // coverage: surface=team-entry locale=fr viewport=desktop
    await page.goto(base + '/kiwi-serveur.html?demo=1', { waitUntil: 'load', timeout: 60000 });
    await page.waitForFunction(() => !!window.KiwiCaisseDeals && !!window.KiwiMenuPromos && typeof addToTableOrder === 'function', { timeout: 20000 });

    tr.step('the dashboard published a « 2 pour 1 » on a dish without a reduction');
    const dish = await page.evaluate(() => {
      const P = window.KiwiMenuPromos;
      const d = menuItems.find((m) => m.cat !== 'boissons' && !m.formula && m.price > 0 && !P.resolve(svPromos, { itemId: m.id, catId: m.cat }, m.price, Date.now()));
      window.KiwiCaisseDeals.use({
        cats: [...new Set(menuItems.map((m) => m.cat))].map((id) => ({ id })),
        items: menuItems.map((m) => ({ id: m.id, name: m.name, price: m.price, catId: m.cat })),
        promos: svPromos,
        deals: [{ id: 'deux', name: '2 pour 1', buy: 1, get: 1, off: 100, items: [d.id], createdAt: 1 }],
      });
      const wrap = document.createElement('div');
      wrap.innerHTML = window.KiwiCaisseDeals.tileHTML(d.id);
      return { id: d.id, price: d.price, tile: wrap.textContent };
    });
    check(dish.tile.startsWith('2 pour 1') && dish.tile.includes(String(dish.price)), `the tile price carries the pastille (${dish.tile})`);

    const lines = () => page.evaluate(() => tableOrders.T3.map((l) => ({ uid: l.uid, id: l.id, qty: l.qty, price: l.price, local: l.sourceLocal === true, deal: !!(l.promo && l.promo.deal), before: l.promo ? l.promo.before : null })));
    tr.step('two taps');
    await page.evaluate((id) => { tableOrders.T3 = []; addToTableOrder('T3', id); addToTableOrder('T3', id); }, dish.id);
    let l = await lines();
    const paid = l.filter((x) => !x.deal), free = l.filter((x) => x.deal);
    check(l.length === 2 && paid.length === 1 && paid[0].qty === 1 && paid[0].price === dish.price, 'one unit at its price');
    check(free.length === 1 && free[0].qty === 1 && free[0].price === 0 && free[0].before === dish.price, 'the second, a line at 0 stamped with the offer');
    check(l.every((x) => x.local && x.id === dish.id), 'both stay the waiter\'s own draft of the same dish');

    tr.step('a third tap');
    await page.evaluate((id) => addToTableOrder('T3', id), dish.id);
    l = await lines();
    check(l.length === 2 && l.find((x) => !x.deal).qty === 2 && l.find((x) => x.deal).qty === 1, 'three ordered: two paid, one free');

    tr.step('sent to the kitchen, then one more in the next round');
    await page.evaluate((id) => { tableOrders.T3.forEach((x) => { x.sentQty = x.qty; }); addToTableOrder('T3', id); }, dish.id);
    l = await page.evaluate(() => tableOrders.T3.map((x) => ({ qty: x.qty, price: x.price, sentQty: x.sentQty || 0, deal: !!(x.promo && x.promo.deal) })));
    const sentRows = l.filter((x) => x.sentQty > 0), freshRows = l.filter((x) => !x.sentQty);
    check(sentRows.length === 2 && sentRows.reduce((t, x) => t + x.qty, 0) === 3 && sentRows.every((x) => x.qty === x.sentQty), 'what the kitchen has stays as sent');
    check(freshRows.length === 1 && freshRows[0].qty === 1 && freshRows[0].price === 0 && freshRows[0].deal, `the fourth, ordered in a new round, completes the second pair: free (${JSON.stringify(l)})`);

    tr.step('a new round of a dish with no offer still adds to its line');
    const other = await page.evaluate(() => menuItems.find((m) => !window.KiwiCaisseDeals.covers(m.id) && !m.formula && m.price > 0).id);
    const grew = await page.evaluate((id) => { tableOrders.T4 = []; addToTableOrder('T4', id); tableOrders.T4[0].sentQty = 1; addToTableOrder('T4', id); return tableOrders.T4.map((x) => [x.qty, x.sentQty]); }, other);
    check(JSON.stringify(grew) === '[[2,1]]', `unchanged for a dish without an offer (${JSON.stringify(grew)})`);

    tr.step('a row back from the till is canonical');
    const canon = await page.evaluate((id, price) => {
      tableOrders.T5 = [{ uid: 'srv-1', id, name: 'x', price, basePrice: price, qty: 2, sentQty: 0, note: '' }];
      window.KiwiCaisseDeals.settle(null, { T5: tableOrders.T5 }, { local: true });
      return tableOrders.T5.map((x) => ({ qty: x.qty, price: x.price, promo: !!x.promo }));
    }, dish.id, dish.price);
    check(canon.length === 1 && canon[0].qty === 2 && canon[0].price === dish.price && !canon[0].promo, 'the till\'s row is left whole: the till priced it');
    check(errors.length === 0, 'no script error in the waiter app' + (errors.length ? ': ' + errors.join(' | ') : ''));
  });
} finally {
  server.close();
  await S.finish();
}
