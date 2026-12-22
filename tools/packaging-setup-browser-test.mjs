#!/usr/bin/env node
/* Emballages au stock, dans le vrai dashboard.html : le patron règle ce qui
 * part avec une commande qui sort, et la marge le prend au prix d'achat.
 *
 *   · « Charges et commissions › Emballages » mène au réglage (un vrai clic) ;
 *   · un sac par commande à emporter, une boîte pour la catégorie Pizzas, le
 *     thé en exception sans emballage ; l'aperçu dit le coût par commande ;
 *   · enregistré, le document des coûts (lu par la caisse) porte la liste par
 *     plat et le prix figé de chaque article ; les montants en MAD se cachent ;
 *   · la marge pas à pas déduit exactement ces emballages ;
 *   · en arabe, sur un téléphone, le réglage se lit et ne déborde pas.
 * Le calcul est tenu par tools/packaging-stock-test.mjs ; ici, ce que le
 * patron fait et voit. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { suite } from './browser-trace.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let puppeteer;
try { puppeteer = createRequire(path.join(ROOT, 'app/package.json'))('puppeteer-core'); }
catch { console.log('○ skip: puppeteer-core unavailable — browser assertions not executed'); process.exit(process.env.CI ? 1 : 0); }
const bin = process.env.KIWI_CHROMIUM_BIN || process.env.CHROME_BIN || ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/chromium', '/usr/bin/google-chrome'].find(fs.existsSync);
if (!bin) { console.log('○ skip: Chromium unavailable — browser assertions not executed'); process.exit(process.env.CI ? 1 : 0); }

const mime = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.json': 'application/json', '.png': 'image/png', '.webp': 'image/webp' };
const server = http.createServer((req, res) => {
  const p = path.resolve(ROOT, '.' + decodeURIComponent(new URL(req.url, 'http://local').pathname));
  if (!p.startsWith(ROOT + path.sep)) { res.writeHead(403); res.end(); return; }
  fs.readFile(p, (err, data) => { res.writeHead(err ? 404 : 200, { 'Content-Type': mime[path.extname(p)] || 'application/octet-stream' }); res.end(err ? '' : data); });
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${server.address().port}`;
const browser = await puppeteer.launch({ executablePath: bin, headless: true, args: ['--no-sandbox'] });
const S = suite('packaging-setup', { browser });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const settled = (page, sel) => page.waitForFunction((sel) => { const d = document.querySelector(sel)?.closest('.kiwi-drawer'); if (!d) return false; const r = d.getBoundingClientRect(); const ok = r.right <= innerWidth + 1 && r.left >= -1 && window.__pkLast === r.left; /* hors champ, il est immobile aussi */ window.__pkLast = r.left; return ok; }, { polling: 150, timeout: 5000 }, sel);

async function open(t, { lang = 'fr', width = 1366, height = 900, mobile = false } = {}) {
  const ctx = await browser.createBrowserContext();
  t.defer(() => ctx.close());
  const page = t.watch(await ctx.newPage());
  const problems = [];
  page.on('pageerror', (e) => problems.push(e.message));
  await page.setViewport({ width, height, isMobile: mobile, hasTouch: mobile });
  await page.setBypassServiceWorker(true);
  await page.setRequestInterception(true);
  page.on('request', (r) => {
    const u = r.url();
    if (u.startsWith(base + '/api/')) return r.respond({ status: 503, contentType: 'application/json', body: '{"error":"offline"}' });
    if (u.startsWith(base) || u.startsWith('data:')) return r.continue();
    return r.abort();
  });
  await page.evaluateOnNewDocument((lang) => {
    try { if (navigator.serviceWorker) Object.defineProperty(navigator.serviceWorker, 'register', { value: () => new Promise(() => {}), configurable: true }); } catch (_) {}
    try { localStorage.setItem('kiwiLang', lang); } catch (_) {}
  }, lang);
  // coverage: surface=dashboard locale=fr viewport=desktop
  // coverage: surface=dashboard locale=ar viewport=phone
  await page.goto(base + '/dashboard.html', { waitUntil: 'load' });
  await page.waitForFunction(() => document.readyState === 'complete' && window.KiwiCharges && window.KiwiCost && window.KiwiCost.packaging && window.Kiwi && window.Kiwi.handlers['packaging-setup'], { timeout: 20000 });
  await sleep(1200);
  const explore = await page.$('.kob-root [data-explore]');
  if (explore) { await explore.click(); await sleep(700); }
  const skip = await page.$('[data-kiwi-skip]');
  if (skip) { await skip.click(); await sleep(500); }
  /* Banc : 40 ventes sur 5 jours, pizza et thé en alternance, un quart à
   * emporter, un quart en livraison ; deux catégories ; quatre articles. */
  await page.evaluate(() => {
    const items = [{ id: 'pz', name: 'Pizza margherita', price: 80, cost: 24 }, { id: 'th', name: 'Thé à la menthe', price: 20, cost: 3 }];
    const now = Date.now(), sales = [];
    for (let i = 0; i < 40; i++) {
      const it = items[i % 2], ch = ['dining', 'takeaway', 'delivery', 'dining'][i % 4];
      sales.push({ id: 'pk-' + i, ts: now - (i * 3 + 1) * 3600e3, amount: it.price, method: 'cash', channel: ch,
        lines: [{ itemId: it.id, name: it.name, qty: 1, unitPrice: it.price, total: it.price, unitCost: it.cost }] });
    }
    window.KiwiSales.list = () => sales;
    window.KiwiMenuStore.items = () => [{ id: 'pz', name: 'Pizza margherita', cat: 'c_pz' }, { id: 'th', name: 'Thé à la menthe', cat: 'c_bo' }];
    window.KiwiMenuStore.categories = () => [{ id: 'c_pz', name: 'Pizzas' }, { id: 'c_bo', name: 'Boissons' }];
    window.KiwiRestaurantStock = { rows: () => [
      { id: 'farine', name: 'Farine', unit: 'kg', category: 'epicerie', costPerUnit: 9 },
      { id: 'sac', name: 'Sac kraft', unit: 'pièce', category: 'emballages', costPerUnit: 0.8 },
      { id: 'boite', name: 'Boîte pizza 33', unit: 'pièce', category: 'emballages', costPerUnit: 1.1 },
      { id: 'gob', name: 'Gobelet', unit: 'pièce', category: 'emballages', costPerUnit: 0.5 },
    ] };
    const W = window.KiwiRestaurantMenuWorkspace; if (W) W.isRestaurant = () => false;
    window.KiwiEnv.isReal = () => true;
    window.KiwiDateRange.setDateRange('septJours');
  });
  await sleep(400);
  return { page, problems };
}

await S.run('the owner sets packaging in stock; the till’s document and the margin take it at purchase price', async (t) => {
  const { page, problems } = await open(t);
  await page.evaluate(() => window.KiwiCharges.open());
  await page.waitForSelector('[data-charges-editor]', { visible: true, timeout: 5000 });
  await settled(page, '[data-charges-editor]');
  const go = await page.$('[data-charges-editor] [data-action="packaging-setup"]');
  assert.ok(go, 'the Emballages section leads to the stock setting');
  await go.evaluate((e) => e.scrollIntoView({ block: 'center' }));
  await go.click();
  await page.waitForSelector('[data-pack-editor]', { visible: true, timeout: 5000 });
  await settled(page, '[data-pack-editor]');
  const firstArt = await page.$$eval('[data-pack-editor] [data-pk="add"]', (els) => els.length);
  assert.ok(firstArt >= 4, 'takeaway, delivery, and both categories can each get packaging: ' + firstArt);
  await page.click('[data-pk-on]');
  await page.click('[data-pk="add"][data-sec="channels"][data-key="takeaway"]');
  await page.select('.pk-row[data-sec="channels"][data-key="takeaway"] select[data-f="a"]', 'sac');
  await page.click('[data-pk="add"][data-sec="cats"][data-key="c_pz"]');
  await page.select('.pk-row[data-sec="cats"][data-key="c_pz"] select[data-f="a"]', 'boite');
  /* le thé : une catégorie avec un gobelet, mais une exception sans emballage */
  await page.click('[data-pk="add"][data-sec="cats"][data-key="c_bo"]');
  await page.select('.pk-row[data-sec="cats"][data-key="c_bo"] select[data-f="a"]', 'gob');
  await page.select('[data-pk-dish]', 'th');
  await page.waitForSelector('[data-grp="items:th"]');
  const sorted = await page.$$eval('.pk-row[data-sec="cats"][data-key="c_pz"] select[data-f="a"] option', (o) => o.map((x) => x.value).filter(Boolean));
  assert.equal(sorted[sorted.length - 1], 'farine', 'packaging items are listed before the food: ' + sorted);
  const prev = await page.$eval('[data-pk-prev]', (e) => e.textContent.replace(/\s+/g, ' '));
  assert.match(prev, /À emporter/);
  assert.match(prev, /0,80 MAD · 10 commandes/, 'takeaway: one bag per order: ' + prev);
  assert.match(prev, /1,10 MAD · 10 commandes/, 'delivery pizzas: one box each: ' + prev);
  await page.click('[data-pk="save"]');
  await page.waitForFunction(() => !document.querySelector('[data-pack-editor]'), { timeout: 5000 });

  const pk = await page.evaluate(() => window.KiwiCost.doc().packaging);
  assert.equal(pk.on, true);
  assert.deepEqual(pk.byItem, { pz: [{ a: 'boite', q: 1 }] }, 'the dish list the till reads: pizza takes its box, tea nothing');
  assert.deepEqual(pk.items.th, [], 'the exception is kept');
  assert.equal(pk.art.sac.c, 0.8);
  assert.equal(pk.art.boite.c, 1.1);
  assert.ok(pk.at > 0);

  const s = await page.evaluate(() => window.KiwiDateRange.marginSteps());
  assert.ok(Math.abs(s.packaging.total - (10 * 0.8 + 10 * 1.1)) < 0.001, 'the margin deducts 10 bags and 10 boxes: ' + JSON.stringify(s.packaging));

  await page.evaluate(() => window.KiwiCharges.open());
  await page.waitForSelector('[data-charges-editor]', { visible: true, timeout: 5000 });
  const sec = await page.$eval('[data-pack-sec]', (e) => ({ text: e.textContent.replace(/\s+/g, ' '), money: [...e.querySelectorAll('[data-pack]')].some((i) => i.offsetParent) }));
  assert.match(sec.text, /Comptés au stock · 3 emballages/);
  assert.equal(sec.money, false, 'the MAD amounts are hidden: the stock is the rule');
  assert.deepEqual(problems, []);
});

await S.run('in Arabic on a phone · the setting reads right to left and nothing overflows', async (t) => {
  const { page, problems } = await open(t, { lang: 'ar', width: 375, height: 812, mobile: true });
  await page.evaluate(() => window.Kiwi.handlers['packaging-setup']());
  await page.waitForSelector('[data-pack-editor]', { visible: true, timeout: 5000 });
  await settled(page, '[data-pack-editor]');
  await page.click('[data-pk="add"][data-sec="channels"][data-key="takeaway"]');
  await page.click('[data-pk-smart]');
  const r = await page.evaluate(() => {
    const w = document.querySelector('[data-pack-editor]');
    return { text: w.textContent, dir: getComputedStyle(w).direction, over: Math.max(0, ...[...w.querySelectorAll('*')].map((e) => e.getBoundingClientRect().right - innerWidth)) };
  });
  assert.ok(/التغليف|كيس/.test(r.text) && /لكل طلب/.test(r.text), 'Arabic labels');
  assert.equal(r.dir, 'rtl');
  assert.ok(r.over <= 1, 'nothing past the phone edge (' + r.over + ' px)');
  assert.deepEqual(problems, []);
});

await browser.close();
server.close();
await S.finish();
