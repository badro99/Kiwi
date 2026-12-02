#!/usr/bin/env node
/* caisse-deals-browser-test · the restaurant till (Design 2027 kit, demo
 * restaurant, French) with promotions published from the dashboard
 * (assets/caisse/deals.js). Real taps.
 *   · the tiles: the « 2 pour 1 » pastille, the reduced dessert's old price struck;
 *   · two taps on the dish: one paid line, one « Offert » at 0 with the old
 *     price struck, « Promotions −X » above the total, the total of one;
 *   · one less: the free line and the row go;
 *   · paid in cash: the recorded sale keeps the free line at 0 with its
 *     promotion and its full price, and the receipt names the promotions;
 *   · the till never creates an offer: it applies what the carte says;
 *   · at a table, a unit sent in an earlier round still counts: one sent, one
 *     more in the next round, the new one is free and the sent one untouched.
 *   KIWI_DEALS_SHOTS=<dir> writes screenshots at 1366, 768 and 390 px.
 * No backend: every /api call fails fast. Demo data only.
 * Spec: docs/superpowers/specs/2026-12-02-restaurant-promotions-design.md */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { suite } from './browser-trace.mjs';
import { openServiceFloat } from './surface-matrix-credit-lib.mjs';

const root = process.env.KIWI_ROOT || path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let puppeteer;
try { puppeteer = createRequire(path.join(root, 'app/package.json'))('puppeteer-core'); }
catch { console.log('○ skip: puppeteer-core unavailable, browser assertions not executed'); process.exit(process.env.CI ? 1 : 0); }
const bin = process.env.KIWI_CHROMIUM_BIN || ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/chromium', '/usr/bin/google-chrome'].find(fs.existsSync);
if (!bin) { console.log('○ skip: Chromium unavailable, browser assertions not executed'); process.exit(process.env.CI ? 1 : 0); }
const SHOTS = process.env.KIWI_DEALS_SHOTS || '';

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
const S = suite('caisse-deals', { browser });
const check = (yes, msg) => { assert.ok(yes, msg); console.log('  ✓ ' + msg); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const shadow = (page, host, sel) => page.evaluate((h, s) => { const e = document.querySelector(h)?.shadowRoot?.querySelector(s); return e ? e.textContent.replace(/\s+/g, ' ').trim() : null; }, host, sel);
const shadowAll = (page, host, sel) => page.evaluate((h, s) => [...(document.querySelector(h)?.shadowRoot?.querySelectorAll(s) || [])].map((e) => e.textContent.replace(/\s+/g, ' ').trim()), host, sel);
const shown = (page, host, sel) => page.waitForFunction((h, s) => !!document.querySelector(h)?.shadowRoot?.querySelector(s), { timeout: 10000 }, host, sel);

async function shoot(page, name) {
  if (!SHOTS) return;
  fs.mkdirSync(SHOTS, { recursive: true });
  for (const width of [1366, 768, 390]) {
    await page.setViewport({ width, height: 900 });
    await sleep(400);
    await page.screenshot({ path: path.join(SHOTS, `${name}-${width}.png`) });
  }
  await page.setViewport({ width: 1366, height: 900 });
  await sleep(400);
}

try {
  await S.run('till 2027 · a « 2 pour 1 » dish, paid, recorded and printed', async (tr) => {
    const ctx = await browser.createBrowserContext();
    tr.defer(() => ctx.close());
    const page = tr.watch(await ctx.newPage());
    await page.setViewport({ width: 1366, height: 900 });
    page.on('dialog', (d) => d.dismiss().catch(() => {}));
    const errors = [];
    page.on('pageerror', (e) => errors.push(String(e && e.message || e)));
    tr.step('open the demo restaurant till');
    // coverage: surface=caisse-entry locale=fr viewport=desktop
    await page.goto(base + '/kiwi-caisse.html?demo=restaurant&skin=2027', { waitUntil: 'load', timeout: 60000 });
    await page.waitForSelector('#clockin-btn', { visible: true });
    await openServiceFloat(page, 300);
    await page.waitForSelector('.cat-pill[data-cat="desserts"]', { visible: true, timeout: 20000 });

    tr.step('the dashboard published a « 2 pour 1 » on a dish without a reduction');
    const dish = await page.evaluate(() => {
      const P = window.KiwiMenuPromos;
      const d = menuItems.find((m) => m.cat !== 'boissons' && !m.formula && m.price > 0 && !P.resolve(carteState.promos, { itemId: m.id, catId: m.cat }, m.price, Date.now()));
      window.KiwiCaisseDeals.use({
        cats: [...new Set(menuItems.map((m) => m.cat))].map((id) => ({ id })),
        items: menuItems.map((m) => ({ id: m.id, name: m.name, price: m.price, catId: m.cat })),
        promos: carteState.promos,
        deals: [{ id: 'deux', name: '2 pour 1', buy: 1, get: 1, off: 100, items: [d.id], createdAt: 1 }],
      });
      return { id: d.id, price: d.price, name: d.name, cat: d.cat };
    });
    await page.click('.cat-pill[data-cat="desserts"]');
    await shown(page, 'k-menu-grid', '[data-item="m-031"] .was');
    const reduced = await shadow(page, 'k-menu-grid', '[data-item="m-031"] .pr');
    check(/50/.test(await shadow(page, 'k-menu-grid', '[data-item="m-031"] .was')) && /42,50/.test(reduced), `the dessert at −15 % strikes its 50 MAD (${reduced})`);
    await page.click(`.cat-pill[data-cat="${dish.cat}"]`);
    await shown(page, 'k-menu-grid', `[data-item="${dish.id}"] .dl`);
    check(await shadow(page, 'k-menu-grid', `[data-item="${dish.id}"] .dl`) === '2 pour 1', `the ${dish.name} tile wears « 2 pour 1 »`);
    await shoot(page, '01-tiles');

    tr.step('two taps on the dish');
    await page.click(`k-menu-grid >>> [data-item="${dish.id}"]`);
    await page.click(`k-menu-grid >>> [data-item="${dish.id}"]`);
    await page.waitForFunction(() => cart.length === 2, { timeout: 5000 });
    const lines = await page.evaluate(() => cart.map((l) => ({ uid: l.uid, qty: l.qty, price: l.price, promo: l.promo ? { id: l.promo.id, deal: l.promo.deal, before: l.promo.before } : null })));
    const paid = lines.find((l) => !l.promo), free = lines.find((l) => l.promo);
    check(paid && paid.qty === 1 && paid.price === dish.price, 'one unit at its price');
    check(free && free.qty === 1 && free.price === 0 && free.promo.deal && free.promo.before === dish.price, 'the second, a line at 0 stamped with the offer');
    await shown(page, 'k-bill', '.pr.dp');
    const freeRow = await shadow(page, 'k-bill', '.pr.dp');
    check(/Offert/.test(freeRow) && freeRow.includes(String(dish.price)), `the bill shows it « Offert », the old price struck (${freeRow})`);
    check((await shadowAll(page, 'k-bill', '.md')).includes('2 pour 1'), 'the offer is named under the dish');
    const parts = await shadowAll(page, 'k-bill', '.pt');
    check(parts.some((p) => /Promotions/.test(p) && p.includes(String(dish.price))), `« Promotions » above the total (${parts.join(' | ')})`);
    check(await page.evaluate(() => currentTotal()) === dish.price, 'the total is the price of one');
    await shoot(page, '02-bill');

    tr.step('one less');
    await page.click(`k-bill >>> [data-st="${paid.uid}"] [data-st-dir="-1"]`);
    await page.waitForFunction(() => cart.length === 1 && !cart[0].promo, { timeout: 5000 });
    check(await page.evaluate(() => currentTotal()) === dish.price && !(await shadowAll(page, 'k-bill', '.pt')).some((p) => /Promotions/.test(p)), 'back to one: no free line, no promotion row');

    tr.step('again two, paid in cash');
    const before = await page.evaluate(() => journal.length);
    await page.click(`k-menu-grid >>> [data-item="${dish.id}"]`);
    await page.waitForFunction(() => cart.length === 2, { timeout: 5000 });
    for (let i = 0; i < 4; i++) {
      if (!(await page.evaluate(() => window.KiwiTillFrame.paying()))) {
        await page.click('k-bill >>> [data-w="pay"]');
        await page.waitForFunction(() => window.KiwiTillFrame.paying(), { timeout: 2500 }).catch(() => {});
      }
      try {
        await page.waitForSelector('k-pay >>> [data-method="cash"]', { visible: true, timeout: 3000 });
        await page.click('k-pay >>> [data-method="cash"]');
        await page.waitForSelector('k-pay >>> [data-chip]', { visible: true, timeout: 3000 });
        await page.click('k-pay >>> [data-chip]');
        await page.click('k-pay >>> [data-w="confirm"]');
        break;
      } catch (e) { if (i === 3) throw e; await sleep(400); }
    }
    await page.waitForFunction((n) => journal.length === n + 1, { timeout: 8000 }, before);
    const sale = await page.evaluate(() => {
      const e = journal.slice().sort((a, b) => new Date(b.time) - new Date(a.time))[0];
      return { amount: e.amount, rc: JSON.stringify(e.rc || null), lines: e.lines.map((l) => ({ total: l.total, promo: l.promo ? { id: l.promo.id, full: l.promo.full } : null })) };
    });
    check(sale.amount === dish.price, `the sale is recorded at ${sale.amount} MAD`);
    const rec = sale.lines.find((l) => l.promo);
    check(rec && rec.total === 0 && rec.promo.id === 'deux' && rec.promo.full === dish.price, `the free line is recorded at 0 with its offer and its full price (${JSON.stringify(rec)})`);
    check(sale.rc.includes('Promotions'), 'the receipt names the promotions');
    check(errors.length === 0, 'no script error on the till' + (errors.length ? ': ' + errors.join(' | ') : ''));
  });

  await S.run('till 2027 · a table: one sent to the kitchen, one more in the next round, the second is free', async (tr) => {
    const ctx = await browser.createBrowserContext();
    tr.defer(() => ctx.close());
    const page = tr.watch(await ctx.newPage());
    await page.setViewport({ width: 1366, height: 900 });
    page.on('dialog', (d) => d.dismiss().catch(() => {}));
    const errors = [];
    page.on('pageerror', (e) => errors.push(String(e && e.message || e)));
    tr.step('open the demo restaurant till, a free table');
    // coverage: surface=caisse-entry locale=fr viewport=desktop
    await page.goto(base + '/kiwi-caisse.html?demo=restaurant&skin=2027', { waitUntil: 'load', timeout: 60000 });
    await page.waitForSelector('#clockin-btn', { visible: true });
    await openServiceFloat(page, 300);
    await page.click('k-rail >>> [data-id="floor"]');
    await page.waitForFunction(() => mode === 'salle', { timeout: 5000 });
    await sleep(300);
    const table = await page.evaluate(() => [...document.querySelectorAll('.cplan-tbl')]
      .filter((c) => c.offsetParent && tables[c.dataset.table] && tables[c.dataset.table].status === 'khawya' && !(tableOrders[c.dataset.table] || []).length)
      .map((c) => c.dataset.table)[0] || null);
    check(!!table, `a free table on the demo plan (${table})`);
    const at = await page.evaluate((id) => {
      const c = document.querySelector(`.cplan-tbl[data-table="${id}"]`); const r = c.getBoundingClientRect();
      for (const fy of [0.5, 0.25, 0.75, 0.1, 0.9]) for (const fx of [0.5, 0.25, 0.75]) {
        const x = r.x + r.width * fx, y = r.y + r.height * fy, hit = document.elementFromPoint(x, y);
        if (hit && hit.closest('.cplan-tbl') === c) return { x, y };
      }
      return null;
    }, table);
    await page.mouse.click(at.x, at.y);
    await page.waitForSelector('#new-table-modal.is-open', { timeout: 10000 });
    await page.click('#new-table-modal.is-open button:not(#nt-cancel):not(#nt-confirm)');
    await page.click('#nt-confirm');
    await page.waitForFunction(() => mode === 'order', { timeout: 10000 });
    await sleep(300);

    tr.step('the dashboard published a « 2 pour 1 » on a dish');
    const dish = await page.evaluate(() => {
      const P = window.KiwiMenuPromos;
      const d = menuItems.find((m) => m.cat !== 'boissons' && !m.formula && m.price > 0 && !P.resolve(carteState.promos, { itemId: m.id, catId: m.cat }, m.price, Date.now()));
      window.KiwiCaisseDeals.use({
        cats: [...new Set(menuItems.map((m) => m.cat))].map((id) => ({ id })),
        items: menuItems.map((m) => ({ id: m.id, name: m.name, price: m.price, catId: m.cat })),
        promos: carteState.promos,
        deals: [{ id: 'deux', name: '2 pour 1', buy: 1, get: 1, off: 100, items: [d.id], createdAt: 1 }],
      });
      return { id: d.id, price: d.price, cat: d.cat };
    });
    await page.click(`.cat-pill[data-cat="${dish.cat}"]`);
    await page.waitForSelector(`k-menu-grid >>> [data-item="${dish.id}"]`, { visible: true });

    tr.step('first round: one, sent to the kitchen');
    await page.click(`k-menu-grid >>> [data-item="${dish.id}"]`);
    await page.waitForFunction((t) => (tableOrders[t] || []).length === 1, { timeout: 5000 }, table);
    await page.click('k-bill >>> [data-w="send"]');
    await page.waitForFunction((t) => (tableOrders[t] || []).every((l) => l.sent), { timeout: 8000 }, table);
    await sleep(400);

    tr.step('second round: the table again, « Ajouter des articles », one more');
    await page.evaluate((id) => openTable(id), table);
    await page.waitForSelector('k-bill >>> [data-w="add-items"]', { visible: true, timeout: 10000 });
    await page.click('k-bill >>> [data-w="add-items"]');
    await page.waitForFunction(() => mode === 'order', { timeout: 10000 });
    await page.click(`.cat-pill[data-cat="${dish.cat}"]`);
    await page.waitForSelector(`k-menu-grid >>> [data-item="${dish.id}"]`, { visible: true });
    await page.click(`k-menu-grid >>> [data-item="${dish.id}"]`);
    await page.waitForFunction((t) => (tableOrders[t] || []).length === 2, { timeout: 5000 }, table);
    const lines = await page.evaluate((t) => tableOrders[t].map((l) => ({ qty: l.qty, price: l.price, sent: !!l.sent, deal: !!(l.promo && l.promo.deal), before: l.promo ? l.promo.before : null })), table);
    const sent = lines.find((l) => l.sent), fresh = lines.find((l) => !l.sent);
    check(sent && sent.qty === 1 && sent.price === dish.price && !sent.deal, 'the round the kitchen has is untouched, at its price');
    check(fresh && fresh.qty === 1 && fresh.price === 0 && fresh.deal && fresh.before === dish.price, `the new round's unit is the free one (${JSON.stringify(lines)})`);
    const parts = await shadowAll(page, 'k-bill', '.pt');
    check(parts.some((p) => /Promotions/.test(p) && p.includes(String(dish.price))), `« Promotions » above the total (${parts.join(' | ')})`);
    check(errors.length === 0, 'no script error on the till' + (errors.length ? ': ' + errors.join(' | ') : ''));
  });
} finally {
  server.close();
  await S.finish();
}
