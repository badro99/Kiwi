#!/usr/bin/env node
/* ═══════════════════════════════════════════════════════════════════════════
 * orderpro-deals-browser-test · what a guest sees of the restaurant's
 * promotions on OrderPro (assets/orderpro-deals.js), on a phone, French,
 * Design 2027, real taps.
 *   · a reduced dish: the new price, the old one struck, its pastille;
 *   · « 2 pour 1 »: the pastille on the card; one Tiramisù in the cart asks
 *     for the second, one tap adds it, the free unit is named under its dish,
 *     « Vous économisez 45 MAD », and the total is what the server will ask;
 *   · removing the second unit takes the free line and the saving away;
 *   · a combo: « Combo », its separate price struck;
 *   · the « Promotions » strip leads with the combo;
 *   · a carte with nothing running loads none of it.
 *   KIWI_DEALS_SHOTS=<dir> writes screenshots at 390 and 768 px.
 * Static files, /api/* answered from fixtures sanitized by the real rules.
 * Spec: docs/superpowers/specs/2026-12-02-restaurant-promotions-design.md
 * ═══════════════════════════════════════════════════════════════════════════ */
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { suite } from './browser-trace.mjs';
import '../assets/promo-rules.js';
import '../assets/menu-promos.js';

const root = process.env.KIWI_ROOT || path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let puppeteer;
try { puppeteer = createRequire(path.join(root, 'app/package.json'))('puppeteer-core'); }
catch { console.log('○ skip: puppeteer-core unavailable, browser assertions not executed'); process.exit(process.env.CI ? 1 : 0); }
const bin = process.env.KIWI_CHROMIUM_BIN || ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/chromium', '/usr/bin/google-chrome'].find(fs.existsSync);
if (!bin) { console.log('○ skip: Chromium unavailable, browser assertions not executed'); process.exit(process.env.CI ? 1 : 0); }
const SHOTS = process.env.KIWI_DEALS_SHOTS || '';
const P = globalThis.KiwiMenuPromos;

const carte = {
  cats: [{ id: 'plats', name: 'Plats' }, { id: 'desserts', name: 'Desserts' }, { id: 'boissons', name: 'Boissons' }, { id: 'combos', name: 'Combos' }],
  opts: [],
  items: [
    { id: 'tajine', catId: 'plats', name: 'Tajine kefta', desc: '', price: 70, opts: [], avail: true },
    { id: 'harira', catId: 'plats', name: 'Harira', desc: '', price: 25, opts: [], avail: true },
    { id: 'tiramisu', catId: 'desserts', name: 'Tiramisù', desc: '', price: 45, opts: [], avail: true },
    { id: 'the', catId: 'boissons', name: 'Thé à la menthe', desc: '', price: 20, opts: [], avail: true },
    { id: 'midi', catId: 'combos', name: 'Menu du midi', desc: '', price: 99, opts: [], avail: true, combo: true,
      formula: { slots: [
        { id: 'p', label: 'Plat', min: 1, max: 1, choices: [{ itemId: 'tajine' }] },
        { id: 'b', label: 'Boisson', min: 1, max: 1, choices: [{ itemId: 'the' }] },
        { id: 'd', label: 'Dessert', min: 1, max: 1, choices: [{ itemId: 'tiramisu' }] },
      ] } },
  ],
};
carte.promos = P.sanitize([{ id: 'bo', name: 'Boissons', kind: 'percent', value: 20, cats: ['boissons'] }], carte);
carte.deals = P.sanitizeDeals([{ id: 'tira', name: '2 pour 1 Tiramisù', buy: 1, get: 1, off: 100, items: ['tiramisu'], createdAt: 1 }], carte);
const plain = { cats: carte.cats.slice(0, 2), opts: [], items: carte.items.slice(0, 3) };
const store = (menu) => ({ name: 'Amira Cafe', type: 'restaurant', orderpro: true, menuLangs: false, menuNutrition: false, zone: '', shop: null, menu });
const SESSION = { ok: true, session: 'ses-deals', mode: 'table', table: '12', status: 'open' };

const mime = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.json': 'application/json', '.png': 'image/png', '.webp': 'image/webp' };
const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://x');
  if (url.pathname.startsWith('/api/')) {
    const body = url.pathname === '/api/menu' ? store(url.searchParams.get('merchant') === 'plain' ? plain : carte)
      : url.pathname === '/api/order/session' ? SESSION : null;
    res.writeHead(body ? 200 : 503, { 'Content-Type': 'application/json' });
    return res.end(JSON.stringify(body || {}));
  }
  const file = path.join(root, decodeURIComponent(url.pathname));
  if (!file.startsWith(root)) { res.writeHead(403); return res.end(); }
  fs.readFile(file, (err, data) => {
    if (err) { res.writeHead(404); return res.end(); }
    res.writeHead(200, { 'Content-Type': mime[path.extname(file)] || 'application/octet-stream' });
    res.end(data);
  });
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${server.address().port}`;
const browser = await puppeteer.launch({ executablePath: bin, headless: true, args: ['--no-sandbox', '--disable-gpu'] });
const S = suite('orderpro-deals', { browser });
const check = (ok, msg) => { if (!ok) throw new Error(msg); console.log('  ✓ ' + msg); };
const text = (page, sel) => page.$eval(sel, (e) => e.textContent.replace(/\s+/g, ' ').trim());

async function open(tr, ctx, slug) {
  const page = tr.watch(await ctx.newPage());
  page.errors = [];
  page.seen = [];
  page.on('pageerror', (e) => page.errors.push(String(e.message).slice(0, 200)));
  page.on('request', (r) => page.seen.push(new URL(r.url()).pathname));
  await page.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true });
  await page.evaluateOnNewDocument(() => {
    try { localStorage.setItem('kiwiSkin2027:ordering', '1'); localStorage.setItem('orderProLang', 'fr'); } catch (_) {}
    try { Object.defineProperty(navigator.serviceWorker, 'register', { value: () => new Promise(() => {}), configurable: true }); } catch (_) {}
  });
  await page.goto(`${base}/OrderPro.html?s=${slug}&t=12`, { waitUntil: 'load' });
  await page.waitForSelector('#screen-menu.is-active [data-card="tiramisu"]', { timeout: 15000 });
  await new Promise((r) => setTimeout(r, 2600)); /* the welcome screen fades out first */
  return page;
}
/* The cart sheet slides up: tap once it has stopped moving. */
const settled = (page) => page.waitForFunction(() => {
  const p = document.querySelector('.cart-sheet-panel'); if (!p) return true;
  const y = Math.round(p.getBoundingClientRect().top); const same = window.__sheetY === y; window.__sheetY = y; return same;
}, { polling: 120, timeout: 5000 });
const tap = (page, sel) => page.evaluate((s) => { const e = document.querySelector(s); e.scrollIntoView({ block: 'center', behavior: 'instant' }); }, sel).then(() => page.tap(sel));
async function shoot(page, name) {
  if (!SHOTS) return;
  fs.mkdirSync(SHOTS, { recursive: true });
  for (const width of [390, 768]) {
    await page.setViewport({ width, height: 844, isMobile: true, hasTouch: true }); // flipping isMobile reloads the page
    await new Promise((r) => setTimeout(r, 300));
    await page.screenshot({ path: path.join(SHOTS, `${name}-${width}.png`) });
  }
  await page.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true });
}

try {
  await S.run('phone FR · cards, strip, a 2 pour 1 completed in the cart, a combo', async (tr) => {
    const ctx = await browser.createBrowserContext(); tr.defer(() => ctx.close());
    // coverage: surface=orderpro locale=fr viewport=phone
    const page = await open(tr, ctx, 'amira-cafe');
    await page.waitForSelector('[data-card="the"].has-deal', { timeout: 10000 });
    const the = await text(page, '[data-card="the"] .dish-price');
    check(/16 MAD/.test(the) && /20 MAD/.test(the) && await page.$eval('[data-card="the"] .dish-was', (e) => e.textContent.trim() === '20 MAD' && getComputedStyle(e).textDecorationLine === 'line-through'),
      `a reduced drink shows 16 MAD with 20 MAD struck (${the})`);
    check(/20/.test(await text(page, '[data-card="the"] .dish-deal-badge')), 'its pastille names the reduction');
    check(await text(page, '[data-card="tiramisu"] .dish-deal-badge') === '2 pour 1', 'the Tiramisù card reads « 2 pour 1 »');
    check(!(await page.$('[data-card="tiramisu"] .dish-was')), 'and strikes nothing: one Tiramisù still costs 45 MAD');
    const midi = await text(page, '[data-card="midi"] .dish-price');
    check(await text(page, '[data-card="midi"] .dish-deal-badge') === 'Combo' && /99 MAD/.test(midi) && /135 MAD/.test(midi),
      `the combo reads « Combo », 99 MAD with the 135 MAD of its three dishes struck (${midi})`);
    const strip = await page.$$eval('[data-deals-strip] [data-deal-open]', (b) => b.map((x) => x.dataset.dealOpen));
    check(strip[0] === 'midi' && strip.includes('tiramisu') && strip.includes('the'), `the « Promotions » strip leads with the combo (${strip.join(', ')})`);
    await shoot(page, '01-menu');

    await tap(page, '[data-add="tiramisu"]');
    await tap(page, '#cart-pill');
    await page.waitForSelector('.cart-nudge', { visible: true, timeout: 5000 });
    await settled(page);
    check(/Ajoutez un 2e Tiramisù, il est offert/.test(await text(page, '.cart-nudge')), 'one Tiramisù in the cart asks for the second, free');
    await shoot(page, '02-nudge');
    await tap(page, '.cart-nudge [data-deal-add]');
    await page.waitForSelector('.cart-deal-row', { visible: true, timeout: 5000 });
    check(await page.$eval('#cart-items .cart-row .qty span', (e) => e.textContent.trim()) === '2', 'one tap made it two');
    const free = await text(page, '.cart-deal-row');
    check(/Offert · 2 pour 1/.test(free) && /−45 MAD/.test(free), `the free unit is named under its dish (${free})`);
    check(/Vous économisez 45 MAD/.test(await text(page, '[data-cart-savings]')), 'the cart says what the order saves');
    check(await text(page, '#cart-grand') === '45 MAD', 'the total is the price of one');
    check(!(await page.$('.cart-nudge')), 'the nudge has done its job and leaves');
    await shoot(page, '03-free');

    await tap(page, '#cart-items [data-dec]');
    await page.waitForFunction(() => !document.querySelector('.cart-deal-row') && !document.querySelector('[data-cart-savings]'), { timeout: 5000 });
    check(await text(page, '#cart-grand') === '45 MAD', 'back to one: the free line and the saving go, 45 MAD');

    await page.evaluate(() => document.querySelector('[data-close-cart]').click());
    await tap(page, '[data-add="the"]');
    await tap(page, '#cart-pill');
    await settled(page);
    await page.waitForFunction(() => /61 MAD/.test(document.getElementById('cart-grand').textContent), { timeout: 5000 });
    const row = await page.$$eval('#cart-items .cart-row .row-price', (els) => els.map((e) => e.textContent.replace(/\s+/g, ' ').trim()));
    check(row.some((r) => /20 MAD/.test(r) && /16 MAD/.test(r)), `the reduced tea strikes its price in the cart (${row.join(' | ')})`);
    check(/Vous économisez 4 MAD/.test(await text(page, '[data-cart-savings]')), 'and the saving follows (4 MAD)');
    check(page.errors.length === 0, 'no page error' + (page.errors.length ? ': ' + page.errors.join(' | ') : ''));
  });

  await S.run('phone FR · a carte with nothing running loads none of it', async (tr) => {
    const ctx = await browser.createBrowserContext(); tr.defer(() => ctx.close());
    // coverage: surface=orderpro locale=fr viewport=phone
    const page = await open(tr, ctx, 'plain');
    await new Promise((r) => setTimeout(r, 1200));
    check(!page.seen.some((p) => /orderpro-deals|menu-promos|promo-rules/.test(p)), 'no promotion file is fetched');
    check(!(await page.$('[data-deals-strip], .dish-deal-badge, .dish-was')), 'no strip, no pastille, nothing struck');
    check(page.errors.length === 0, 'no page error' + (page.errors.length ? ': ' + page.errors.join(' | ') : ''));
  });
} finally {
  server.close();
  await S.finish();
}
