#!/usr/bin/env node
/* boutique-wholesale-browser-test · « Vente en gros » (Mabs Outfitters, 28 Nov
 * 2026: « add selling with big quantities here, vendre en gros »).
 *
 *   node tools/boutique-wholesale-browser-test.mjs
 *
 * Mouvements de stock › Sortie › « Vente en gros » on a paired boutique till:
 * one tap adds every size, quantities are typed and capped at the stock, −30 %
 * sets every price, a line takes its own price (never above retail), the
 * footer adds it up, and « Mettre sur le ticket » puts the lines on the till
 * ticket at those prices (line.agreed), so the payment, receipt and Z report
 * are those of any sale. A ticket already holding lines is not mixed with it.
 */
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
catch { console.log('○ skip: puppeteer-core unavailable — browser assertions not executed'); process.exit(process.env.CI ? 1 : 0); }
const bin = process.env.KIWI_CHROMIUM_BIN || ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/chromium', '/usr/bin/google-chrome'].find(fs.existsSync);
if (!bin) { console.log('○ skip: Chromium unavailable — browser assertions not executed'); process.exit(process.env.CI ? 1 : 0); }

const mime = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.json': 'application/json', '.png': 'image/png', '.webp': 'image/webp' };
const server = http.createServer((req, res) => {
  const p = path.resolve(root, '.' + decodeURIComponent(new URL(req.url, 'http://local').pathname));
  if (!p.startsWith(root + path.sep)) { res.writeHead(403); res.end(); return; }
  fs.readFile(p, (err, data) => { res.writeHead(err ? 404 : 200, { 'Content-Type': mime[path.extname(p)] || 'application/octet-stream', 'Cache-Control': 'no-cache' }); res.end(err ? '' : data); });
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${server.address().port}`;
const browser = await puppeteer.launch({ executablePath: bin, headless: true, args: ['--no-sandbox'] });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let checks = 0;
const check = (yes, msg, why) => { assert.ok(yes, why ? msg + ' · ' + why : msg); checks++; console.log('  ✓ ' + msg); };
const S = suite('boutique-wholesale', { browser });
const shop = { merchant: 'gros-casa', type: 'boutique', name: 'Gros Casa', location: 'Casablanca' };
const sister = { merchant: 'gros-rabat', name: 'Gros Rabat' };
const NAME = 'TEST KIWI Jean gros';
const clickable = (page, sel) => page.waitForFunction((q) => { const b = document.querySelector(q); if (!b) return false; b.scrollIntoView({ block: 'center' }); const r = b.getBoundingClientRect();
  const at = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2); return !!at && b.contains(at); }, { timeout: 15000, polling: 200 }, sel);
const click = async (page, sel) => { await clickable(page, sel); await page.click(sel); await sleep(250); };
const text = (page, sel) => page.$eval(sel, (e) => e.innerText.replace(/\s+/g, ' '));
const stock = (page) => page.evaluate((nm) => { const cat = window.KiwiBoutiqueCatalog; const p = cat.listProducts({ q: nm }).find((x) => x.name === nm);
  return cat.listVariants(p.id).map((v) => v.size + ':' + v.stock).join(' '); }, NAME);

try {
  await S.run('vente en gros: from Sortie to the till ticket at wholesale prices', async (t) => {
    const ctx = await browser.createBrowserContext(); t.defer(() => ctx.close());
    const page = t.watch(await ctx.newPage());
    await page.setViewport({ width: 1180, height: 860 });
    await page.setBypassServiceWorker(true);
    await page.setRequestInterception(true);
    page.on('request', (r) => {
      const u = r.url();
      if (!u.startsWith(base)) return u.startsWith('data:') ? r.continue() : r.abort();
      const p = new URL(u).pathname;
      if (p === '/api/stock-transfers' && r.method() === 'GET') return r.respond({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, self: { merchant: shop.merchant, name: shop.name }, shops: [], incoming: [], outgoing: [] }) });
      if (p.startsWith('/api/')) return r.respond({ status: 503, contentType: 'application/json', body: '{"error":"offline"}' });
      return r.continue();
    });
    await page.evaluateOnNewDocument(() => { try { Object.defineProperty(navigator.serviceWorker, 'register', { value: () => new Promise(() => {}), configurable: true }); } catch (_) {} });

    t.step('a paired boutique till, shift opened, a jean in S 5, M 5, L 1 at 300 MAD');
    await page.goto(base + '/kiwi-caisse.html?__blank', { waitUntil: 'domcontentloaded' });
    await page.evaluate((v) => { localStorage.clear(); localStorage.setItem('kiwiPaired', '1'); localStorage.setItem('kiwiLiveMerchant', v.merchant);
      localStorage.setItem('kiwiPairedVenue', JSON.stringify(v)); }, shop);
    // coverage: surface=caisse-boutique locale=fr viewport=desktop
    await page.goto(base + '/kiwi-caisse.html', { waitUntil: 'load' });
    await page.waitForFunction(() => window.KiwiPosDispatch, { timeout: 30000 });
    await page.evaluate(() => window.KiwiPosDispatch.unlockById('boutique'));
    await page.waitForSelector('#bqci-chips .ci-float-chip[data-float="500"]', { visible: true, timeout: 15000 });
    await page.click('#bqci-chips .ci-float-chip[data-float="500"]');
    await page.waitForFunction(() => !document.getElementById('bqci-btn').disabled, { timeout: 5000 });
    await page.click('#bqci-btn');
    await sleep(800);
    const pid = await page.evaluate(async (nm) => {
      const cat = window.KiwiBoutiqueCatalog;
      const p = cat.addProduct({ name: nm, priceMAD: 300 });
      cat.addVariant({ productId: p.id, size: 'S', colorId: 'bleu', colorLabel: 'Bleu', stock: 5 });
      cat.addVariant({ productId: p.id, size: 'M', colorId: 'bleu', colorLabel: 'Bleu', stock: 5 });
      cat.addVariant({ productId: p.id, size: 'L', colorId: 'bleu', colorLabel: 'Bleu', stock: 1 });
      const u = performance.getEntriesByType('resource').map((e) => e.name).find((x) => /\/assets\/pos-boutique\.js\?/.test(x));
      window.KiwiConfig = window.KiwiConfig || {};
      window.KiwiConfig.features = { ...(window.KiwiConfig.features || {}), caisseInventoryAdmin: true };
      const m = await import(u); window.__bq = m; m.rebuildCatalog(); m.switchView('inventaire');
      return p.id;
    }, NAME);
    check(await page.evaluate(() => window.__bq.state.ticket.lines.length) === 0, 'setup · the ticket is empty');
    await page.waitForSelector('#bqi-moves', { visible: true, timeout: 10000 });

    const openGros = async () => {
      await click(page, '#bqi-moves');
      await page.waitForSelector('[data-bsm-new]', { visible: true, timeout: 8000 });
      await click(page, '[data-bsm-new]');
      await click(page, '[data-bsm-kind="out"]');
      await click(page, '[data-bsm-type="gros"]');
      await page.waitForSelector('[data-bsm-form] #bsm-q', { visible: true, timeout: 8000 });
    };
    t.step('Sortie › Vente en gros');
    await openGros();
    check(await page.$eval('[data-bsm-type="gros"]', (b) => b.getAttribute('aria-pressed')) === 'true', 'Sortie offers « Vente en gros », and it is chosen');
    check(!(await page.$('#bsm-ref')) && await text(page, '#bsm-save') === 'Mettre sur le ticket', 'no reference field; the button puts the sale on the ticket');
    check(/paiement, reçu et rapport Z/.test(await text(page, '.bsm-foot small')), 'the footer says it goes through the till like a sale');
    await page.type('#bsm-q', 'Jean gros');
    await page.waitForSelector(`[data-bsm-all="${pid}"]`, { visible: true, timeout: 5000 });
    await click(page, `[data-bsm-all="${pid}"]`);
    check(await page.$$eval('.bsm-line.is-gros', (r) => r.length) === 3, '« Toutes les tailles » adds S, M and L in one tap');
    const setQty = (i, v) => page.evaluate((i, v) => { const inp = document.querySelectorAll('.bsm-line.is-gros .bsm-step input')[i]; inp.value = String(v); inp.dispatchEvent(new Event('change', { bubbles: true })); }, i, v);
    const setUnit = (i, v) => page.evaluate((i, v) => { const inp = document.querySelectorAll('.bsm-line.is-gros [data-bsm-unit]')[i]; inp.value = String(v); inp.dispatchEvent(new Event('change', { bubbles: true })); }, i, v);
    const units = () => page.$$eval('.bsm-line.is-gros [data-bsm-unit]', (all) => all.map((i) => i.value));
    await setQty(0, 3); await setQty(1, 4); await setQty(2, 9);
    check(JSON.stringify(await page.$$eval('.bsm-line.is-gros .bsm-step input', (a) => a.map((i) => +i.value))) === '[3,4,1]', 'quantities typed: 3, 4, and L capped at its 1 in stock');
    await click(page, '[data-bsm-cut="30"]');
    check(JSON.stringify(await units()) === '["210","210","210"]', '−30 % sets every piece to 210', JSON.stringify(await units()));
    await setUnit(2, '400');
    check((await units())[2] === '300', 'a price above the retail price comes back to 300');
    await setUnit(2, '250,5');
    check((await units())[2] === '250,5', 'a price per line, with a comma', JSON.stringify(await units()));
    const sum = await text(page, '#bsm-sum');
    check(/3 article\(s\) · 8 pièce\(s\) · 1\s?720,5 MAD/.test(sum), 'the footer adds it up: 8 pieces, 1 720,5 MAD', sum);

    t.step('Mettre sur le ticket');
    await click(page, '#bsm-save');
    await sleep(500);
    check(!(await page.evaluate(() => document.getElementById('bq-inv-veil').classList.contains('is-open'))), 'the movement window closes', await page.evaluate(() => [...document.querySelectorAll('.bq-toast, [class*=toast]')].map((x) => x.textContent).join(' | ')));
    const lines = await page.evaluate(() => window.__bq.state.ticket.lines.map((l) => l.size + ':' + l.qty + '@' + (l.agreed || 'public')).join(' '));
    check(lines === 'S:3@210 M:4@210 L:1@250.5', 'the ticket holds the lines at wholesale prices (prix convenu)', lines);
    check(await page.evaluate(() => window.__bq.state.view === 'vente' && !!document.querySelector('.bq-view.is-on[data-bq-panel="vente"]')), 'the till is back on the Vente screen, ready to charge');
    const left = await page.evaluate((pid) => { const t = window.__bq.state.ticket; const c = t.lines[0].color; return ['S', 'M', 'L'].map((s) => window.__bq.availableStock(pid, s, c, t)).join(','); }, pid);
    check(left === '2,1,0', 'what is left to sell counts the ticket like any sale: 2, 1, 0', left);
    check(await page.evaluate(() => { const r = window.__bq.ticketTotals(window.__bq.state.ticket); return Math.round((r.total ?? r.ttc ?? r.net) * 100) / 100; }) === 1720.5, 'the ticket total is 1 720,5 MAD');

    t.step('a second wholesale sale while the ticket holds one is refused');
    await page.evaluate(() => window.__bq.switchView('inventaire'));
    await page.waitForSelector('#bqi-moves', { visible: true, timeout: 10000 });
    await openGros();
    await page.type('#bsm-q', 'Jean gros');
    await page.waitForSelector('[data-bsm-add]', { visible: true, timeout: 5000 });
    await click(page, '[data-bsm-add]');
    await click(page, '#bsm-save');
    check(await page.evaluate(() => document.getElementById('bq-inv-veil').classList.contains('is-open')) && /pas vide/.test(await page.evaluate(() => document.body.innerText)), 'the window stays open and says the ticket is not empty');
    check(await page.evaluate(() => window.__bq.state.ticket.lines.length) === 3, 'and the ticket is untouched');
  });
} finally { await S.finish(); await browser.close(); server.close(); }
console.log(`✓ boutique-wholesale-browser · ${checks} checks`);
