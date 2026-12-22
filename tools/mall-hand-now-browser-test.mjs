#!/usr/bin/env node
/* mall-hand-now-browser-test · a section « Remis au comptoir », in a real
 * Chromium, French, demo data only (no /api: nothing reaches a merchant).
 *   node tools/mall-hand-now-browser-test.mjs
 * The dashboard switch in « modifier la section », then the 2027 till with real
 * taps: a drink alone has no bipeur and no kitchen, a dish with a drink has both.
 * The rule and the server: tools/mall-hand-now-test.mjs.
 *   KIWI_HAND_SHOTS=<dir> writes screenshots. */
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
const S = suite('mall-hand-now', { browser });
const check = (yes, msg, detail) => { assert.ok(yes, msg + (detail ? ' · ' + detail : '')); console.log('  ✓ ' + msg); };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
/* The demo till has no merchant: point its store at a test one, so the
   owner's documents (counter flow, named discounts) have somewhere to live.
   (Pairing for real would swap the demo menu for a server one.) */
const MERCHANT = 'test-mall';

async function open(tr, url) {
  const ctx = await browser.createBrowserContext();
  tr.defer(() => ctx.close());
  const page = tr.watch(await ctx.newPage());
  await page.setViewport({ width: 1366, height: 900 });
  page.on('dialog', (d) => d.dismiss().catch(() => {}));
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e && e.message || e)));
  tr.step('open ' + url);
  // coverage: surface=caisse-entry locale=fr viewport=desktop
  // coverage: surface=dashboard locale=fr viewport=desktop
  await page.goto(base + url, { waitUntil: 'load', timeout: 60000 });
  return { page, errors };
}

/* The settings page repaints once more after it opens; a tap that lands on
   the outgoing copy does nothing. Tap again, as a person would. */
async function tapUntil(page, sel, until) {
  for (let i = 0; i < 10; i++) {
    await page.$eval(sel, (e) => e.scrollIntoView({ block: 'center' })).catch(() => {});
    await page.click(sel).catch(() => {});
    if (await page.waitForSelector(until, { visible: true, timeout: 1500 }).then(() => true, () => false)) return;
  }
  throw new Error('never opened: ' + until);
}
const SHOTS = process.env.KIWI_HAND_SHOTS || '';
const shoot = async (page, name) => { if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); await wait(350); await page.screenshot({ path: path.join(SHOTS, name + '.png') }); } };
const mall = (page) => page.evaluate(() => { window.KiwiConfig = window.KiwiConfig || {}; window.KiwiConfig.features = { ...(window.KiwiConfig.features || {}), mallRestaurant: true }; });

try {
  await S.run('dashboard · a section is « Remis au comptoir », in a mall only', async (tr) => {
    const { page, errors } = await open(tr, '/dashboard.html');
    await page.waitForSelector('[data-explore]', { visible: true, timeout: 30000 });
    await page.click('[data-explore]');
    await page.waitForSelector('[data-kiwi-skip]', { visible: true });
    await page.click('[data-kiwi-skip]');
    await page.waitForFunction(() => !!(window.KiwiMenuStore && window.Kiwi?.handlers && window.KiwiRestaurantMenuWorkspace), { timeout: 30000 });
    await page.evaluate(() => { if (!KiwiMenuStore.items().length) KiwiMenuStore.loadExample(); });
    await page.click('.sidebar [data-nav="menu"]');
    await page.waitForFunction(() => !!window.Kiwi.handlers['rmw-cat-edit'] && !!document.querySelector('[data-menu-root] .rmw-shell'), { timeout: 20000 });
    const id = await page.evaluate(() => KiwiMenuStore.data().cats.at(-1).id);
    const edit = async () => { await page.evaluate((c) => window.Kiwi.handlers['rmw-cat-edit'](null, c), id); await page.waitForSelector('[data-save]', { visible: true }); await wait(400); };
    const read = () => page.evaluate((c) => KiwiMenuStore.data().cats.find((x) => x.id === c).handNow ?? null, id);
    tr.step('outside a mall');
    await edit();
    check(!(await page.$('[data-hand-now]')), 'any other restaurant never sees the switch');
    await page.keyboard.press('Escape'); await wait(500);
    tr.step('a mall restaurant');
    await mall(page);
    await edit();
    check(/Remis au comptoir/.test(await page.$eval('.rmw-it-tg', (e) => e.textContent)) && !(await page.$eval('[data-hand-now]', (e) => e.checked)), 'the switch is offered, off');
    const box = await page.$eval('.rmw-it-sw', (e) => { const r = e.getBoundingClientRect(); return [r.width, r.height, getComputedStyle(e).borderRadius]; });
    check(box[0] >= 30 && box[1] >= 18, 'it is drawn as a switch', box.join(' '));
    await page.click('.rmw-it-sw');
    await shoot(page, '01-switch');
    await page.click('[data-save]'); await wait(500);
    check(await read() === true, 'saving turns it on');
    await edit();
    check(await page.$eval('[data-hand-now]', (e) => e.checked), 'and it is still on when the section is opened again');
    await page.click('.rmw-it-sw'); await page.click('[data-save]'); await wait(500);
    check(await read() === false, 'turning it off is saved too');
    check(errors.length === 0, 'no script error', errors.join(' | '));
  });

  await S.run('2027 till · a drink alone is handed over, a dish with a drink goes to the kitchen', async (tr) => {
    const { page, errors } = await open(tr, '/kiwi-caisse.html?demo=restaurant&skin=2027');
    await page.waitForSelector('#clockin-btn', { visible: true });
    await openServiceFloat(page, 300);
    await page.waitForSelector('.cat-pill[data-cat="boissons"]', { visible: true, timeout: 20000 });
    await page.evaluate(async (m) => { window.KiwiStore.currentVenue = () => m; await window.KiwiCounterFlow.save({ direct: true, payToKitchen: true, typeAtPay: true }); }, MERCHANT);
    await mall(page);
    const pick = await page.evaluate(() => {
      menuItems.forEach((m) => { if (m.cat === 'boissons') m.handNow = true; });
      window.__kitchen = []; const real = printKitchenTickets; printKitchenTickets = function (o) { window.__kitchen.push(o.num); return real.apply(this, arguments); };
      window.__toasts = []; const t = toast; toast = function (m) { window.__toasts.push(String(m)); return t.apply(this, arguments); };
      const simple = (m) => !m.formula && !(m.opts || []).length && m.price > 0 && m.avail !== false;
      const drink = menuItems.find((m) => m.cat === 'boissons' && simple(m)), dish = menuItems.find((m) => m.cat !== 'boissons' && simple(m));
      return { drink: { id: drink.id, cat: drink.cat, name: drink.name }, dish: { id: dish.id, cat: dish.cat, name: dish.name } };
    });
    await page.evaluate(() => { const b = document.querySelector('[data-mode="vrap"]'); if (mode !== 'vrap' && b) b.click(); });
    await page.waitForFunction(() => mode === 'vrap', { timeout: 8000 });
    const add = async (it) => {
      await page.click(`.cat-pill[data-cat="${it.cat}"]`);
      await page.waitForSelector(`k-menu-grid >>> [data-item="${it.id}"]`, { visible: true, timeout: 8000 });
      await page.click(`k-menu-grid >>> [data-item="${it.id}"]`);
    };
    const pay = async () => {
      const before = await page.evaluate(() => { window.__toasts.length = 0; window.__kitchen.length = 0; return { k: kdsOrders.length, j: journal.length }; });
      await page.waitForSelector('k-bill >>> [data-w="pay"]', { visible: true });
      await page.click('k-bill >>> [data-w="pay"]');
      await page.waitForSelector('k-pay >>> [data-method="cash"]', { visible: true, timeout: 10000 });
      await page.click('k-pay >>> [data-method="cash"]');
      await page.waitForSelector('k-pay >>> [data-chip]', { visible: true });
      await page.click('k-pay >>> [data-chip]');
      await page.click('k-pay >>> [data-w="confirm"]');
      await page.waitForSelector('[data-cf-type] [data-cf-pick="emporter"]', { visible: true, timeout: 10000 });
      await page.click('[data-cf-type] [data-cf-pick="emporter"]');
      await page.waitForFunction((b) => kdsOrders.length > b.k && journal.length > b.j, { timeout: 10000 }, before);
      return page.evaluate(() => { const o = kdsOrders[kdsOrders.length - 1]; return { hand: !!o.handNow, pager: o.pager || 0, status: o.status, picked: !!o.pickedUp, paid: !!o.paid, kds: kdsMatches(o, 'all') }; });
    };
    tr.step('one ' + pick.drink.name + ', cash');
    await add(pick.drink);
    const a = await pay();
    await shoot(page, '02-drink-paid');
    await page.waitForFunction(() => window.__toasts.some((x) => /remettre tout de suite/.test(x)), { timeout: 10000 });
    await shoot(page, '03-hand-over');
    check(a.hand && a.pager === 0 && a.paid && a.picked && !a.kds, 'no bipeur, paid and handed over, never on the kitchen screen', JSON.stringify(a));
    await wait(1500);
    check((await page.evaluate(() => window.__kitchen.length)) === 0, 'no kitchen ticket');
    tr.step('the same drink with ' + pick.dish.name);
    await page.evaluate(() => { const b = [...document.querySelectorAll('button')].find((x) => x.offsetParent && /Nouvelle commande/.test(x.textContent)); if (b) b.click(); });
    await add(pick.dish); await add(pick.drink);
    const b = await pay();
    check(!b.hand && b.pager === 1 && !b.picked && b.kds, 'the first bipeur, and the kitchen sees the whole order', JSON.stringify(b));
    await page.waitForFunction(() => window.__kitchen.length > 0, { timeout: 15000 });
    check(true, 'its kitchen ticket is sent');
    check(!(await page.evaluate(() => window.__toasts.some((x) => /remettre tout de suite/.test(x)))), 'nobody is told to hand it over');
    check(errors.length === 0, 'no script error on the till', errors.join(' | '));
  });
} finally { await browser.close(); server.close(); }
process.exit(await S.finish({ exit: false }));
