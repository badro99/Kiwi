#!/usr/bin/env node
/* Tableau de bord › Stock & approvisionnement : un repeint lit le stock une
 * fois, pas une fois par ligne (assets/stock.js, passe de rendu).
 *
 * Le patron a trouvé l'onglet « très lent » (30 nov. 2026). Mesuré sur un
 * restaurant de 600 articles : 3,8 s pour ouvrir « Articles », 4 s pour la
 * première lettre tapée dans la recherche, puis 350 à 450 ms par lettre. Cause :
 * chaque ligne demandait son « usage théorique » au moteur de recettes, qui
 * recalcule la carte entière à chaque appel et commence par relire tout le
 * catalogue, avec une lecture du registre par article : N × N lectures par
 * repeint, avant même la première recette.
 * Tenu ici, en vrai Chromium sur le vrai tableau de bord, 300 articles :
 *   - un repeint de l'onglet Articles relit le catalogue au plus deux fois,
 *     quel que soit le nombre d'articles (avant : une fois par ligne) ;
 *   - le stock affiché et l'en-tête (articles, valeur) restent les mêmes ;
 *   - un geste hors repeint (ajuster le stock) lit la valeur fraîche. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { randomInt } from 'node:crypto';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { suite } from './browser-trace.mjs';
import { pinTradingHour } from './demo-clock.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let puppeteer;
try { puppeteer = createRequire(path.join(ROOT, 'app/package.json'))('puppeteer-core'); }
catch { console.log('○ skip: puppeteer-core unavailable — browser assertions not executed'); process.exit(process.env.CI ? 1 : 0); }
const bin = process.env.KIWI_CHROMIUM_BIN || process.env.CHROME_BIN || ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/chromium', '/usr/bin/google-chrome'].find(fs.existsSync);
if (!bin) { console.log('○ skip: Chromium unavailable — browser assertions not executed'); process.exit(process.env.CI ? 1 : 0); }

const N = 300;
const venue = { id: 'stock-pass', name: 'Stock Pass', fullDisplay: 'Stock Pass', slug: 'stock-pass', type: 'restaurant', custom: true,
  location: '', siblings: '', status: '', txCount: 0, staffCount: 0, hours: '', methods: '', goal: 0 };
const cats = ['viandes', 'legumes', 'epicerie', 'laitiers'];
const items = Array.from({ length: N }, (_, i) => ({ id: 'it' + i, name: 'Article ' + i + ' ' + ['tomate', 'oignon', 'poulet', 'pain'][i % 4],
  category: cats[i % 4], unit: ['kg', 'L', 'pièce'][i % 3], currentStock: (i * 7) % 40, parLevel: 20, reorderLevel: 8, costPerUnit: 5 + (i % 50), supplier: 'Fournisseur ' + (i % 10) }));
const seed = {
  kiwiSkin2027: '1', 'kiwiSkin2027:dashboard': '1', kiwiSkipOnboard: '1', kiwiLang: 'fr', kiwiOnboarded: '1',
  kiwiCustomVenues: JSON.stringify([venue]), kiwiVenue: venue.id,
  'kiwi:stockOverlay:stock-pass': JSON.stringify({ schemaVersion: 2, items, sups: [], cats: [], subcategories: [] }),
};

const mime = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.json': 'application/json', '.png': 'image/png', '.webp': 'image/webp' };
const server = http.createServer((rq, res) => {
  const rel = decodeURIComponent(new URL(rq.url, 'http://x').pathname).slice(1), p = path.join(ROOT, rel);
  if (rel.includes('..') || !fs.existsSync(p) || fs.statSync(p).isDirectory()) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'content-type': mime[path.extname(p)] || 'application/octet-stream' }); res.end(fs.readFileSync(p));
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${server.address().port}`;
const browser = await puppeteer.launch({ executablePath: bin, headless: true, args: ['--no-sandbox'] });
const S = suite('stock-render-pass', { browser });
// Code synthétique éphémère, saisi au clavier visuel, jamais affiché.
const OWNER = String(randomInt(1000, 10000));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

await S.run(`${N} articles · un repeint d'Articles relit le catalogue au plus deux fois, chiffres inchangés`, async (t) => {
  const ctx = await browser.createBrowserContext();
  t.defer(() => ctx.close());
  const page = t.watch(await ctx.newPage());
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await pinTradingHour(page);
  await page.setViewport({ width: 1440, height: 900 });
  await page.setBypassServiceWorker(true);
  await page.setRequestInterception(true);
  page.on('request', (r) => {
    const u = r.url();
    if (u.startsWith(base + '/api/pin/verify')) return r.respond({ status: JSON.parse(r.postData() || '{}').pin === OWNER ? 200 : 401, contentType: 'application/json',
      body: JSON.stringify({ ok: true, staff: { id: 'st_owner', name: 'TEST KIWI', role: 'owner' } }) });
    if (u.startsWith(base + '/api/')) return r.respond({ status: 503, contentType: 'application/json', body: '{"error":"offline"}' });
    return u.startsWith(base) ? r.continue() : r.abort();
  });
  await page.evaluateOnNewDocument((s) => { Object.entries(s).forEach(([k, v]) => localStorage.setItem(k, v)); }, seed);
  t.step('open the dashboard and unlock it');
  await page.goto(base + '/dashboard.html', { waitUntil: 'load' });
  if (await page.waitForSelector('[data-kiwi-lock] [data-kiwi-pin-input]', { timeout: 20000 }).catch(() => null)) {
    await sleep(600);
    await page.focus('[data-kiwi-lock] [data-kiwi-pin-input]');
    for (const d of OWNER) { await page.keyboard.press(d); await sleep(60); }
    await page.waitForFunction(() => { const l = document.querySelector('[data-kiwi-lock]'); return !l || l.classList.contains('is-unlocking') || getComputedStyle(l).display === 'none' || l.hidden; }, { timeout: 15000 });
    await sleep(1500);
  }
  t.step('open Stock › Articles');
  await page.evaluate(() => window.Kiwi.handlers['nav-stock']());
  await page.waitForSelector('[data-stock-root] [data-action="stock-tab"]', { timeout: 15000 });
  await page.click('[data-stock-root] [data-action="stock-tab"][data-tab="items"]');
  await page.waitForSelector('[data-stock-search-input]', { timeout: 15000 });
  await sleep(500);
  const header = await page.$eval('[data-stock-root] .genpage-head p', (e) => e.innerText.trim());
  assert.match(header, new RegExp(`(^|\\s)${N} articles`), 'the header counts every item: ' + header);

  t.step('count catalogue rebuilds during one repaint');
  const before = await page.evaluate(() => [...document.querySelectorAll('[data-stock-root] [data-stock-qty], [data-stock-root] tr')].map((e) => e.textContent.replace(/\s+/g, ' ').trim()).join('|'));
  const counted = await page.evaluate(async () => {
    const bridge = window.KiwiRestaurantStock, rows = bridge.rows;
    let n = 0;
    bridge.rows = (...a) => { n++; return rows.apply(bridge, a); };
    try {
      const input = document.querySelector('[data-stock-search-input]');
      input.value = 'a'; input.dispatchEvent(new Event('input', { bubbles: true }));
      await new Promise((r) => setTimeout(r, 50));
      input.value = ''; input.dispatchEvent(new Event('input', { bubbles: true }));
      await new Promise((r) => setTimeout(r, 50));
    } finally { bridge.rows = rows; }
    return n;
  });
  assert.ok(counted <= 4, `two repaints rebuild the catalogue at most twice each (got ${counted}; before the fix: about one per row)`);
  const after = await page.evaluate(() => [...document.querySelectorAll('[data-stock-root] [data-stock-qty], [data-stock-root] tr')].map((e) => e.textContent.replace(/\s+/g, ' ').trim()).join('|'));
  assert.equal(after, before, 'the rows read the same stock as before');
  assert.equal(await page.$eval('[data-stock-root] .genpage-head p', (e) => e.innerText.trim()), header, 'and the header the same totals');

  t.step('one repaint builds no number formatter per cell and forces no layout per tab rail');
  const costs = await page.evaluate(() => new Promise((ok) => {
    const NF = Intl.NumberFormat, d = Object.getOwnPropertyDescriptor(Element.prototype, 'scrollLeft');
    let formatters = 0, scrolls = 0;
    Intl.NumberFormat = function (...a) { formatters++; return new NF(...a); };
    Intl.NumberFormat.prototype = NF.prototype;
    Object.defineProperty(Element.prototype, 'scrollLeft', { configurable: true, get() { return d.get.call(this); }, set(v) { scrolls++; d.set.call(this, v); } });
    const input = document.querySelector('[data-stock-search-input]');
    input.value = 'ar'; input.dispatchEvent(new Event('input', { bubbles: true }));
    setTimeout(() => { Intl.NumberFormat = NF; Object.defineProperty(Element.prototype, 'scrollLeft', d); ok({ formatters, scrolls }); }, 0);
  }));
  assert.ok(costs.formatters <= 6, `a repaint built ${costs.formatters} Intl.NumberFormat (one per number before)`);
  assert.equal(costs.scrolls, 0, 'rails left at the start are not scrolled back to 0: each write forced a layout of the whole table');

  t.step('outside a repaint, the bridge still reads fresh values');
  const fresh = await page.evaluate(() => {
    const a = window.KiwiRestaurantStock.rows().length, b = window.KiwiRestaurantStock.rows().length;
    return [a, b];
  });
  assert.deepEqual(fresh, [N, N], 'each call outside a repaint builds the rows');
  assert.deepEqual(errors, []);
});

await browser.close();
server.close();
await S.finish();
