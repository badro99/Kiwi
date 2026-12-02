#!/usr/bin/env node
/* boutique-close-reopen-browser-test · closing the boutique till is absolute.
 *
 *   node tools/boutique-close-reopen-browser-test.mjs
 *
 * Mabs Outfitters, 28 Nov 2026: « Fin de service », « Fermer la caisse », print
 * the Z, open the till again the same day, and the takings were still there.
 * The till counted the whole business day (05:00 to 05:00), so a second opening
 * on the same day restarted with every sale the closed Z already held, and the
 * second Z counted them again.
 *
 * On a paired (real) boutique till, APIs offline, by real clicks:
 *   1. open with 500, sell one piece in cash, close (« Continuer sans imprimer »);
 *   2. reopen: the header, the closing sheet and the drawer start from zero;
 *   3. sell again, close and print the Z (the user's second path);
 *   4. reopen: zero again, and the day report keeps BOTH services
 *      (two closes, the day's total is the two sales, nothing counted twice). */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { suite } from './browser-trace.mjs';
import { openFloat, moreAct, encaisserSel } from './surface-matrix-credit-lib.mjs';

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
const S = suite('boutique-close-reopen', { browser });
const TILLS = [
  { id: 'boutique', p: 'bq', mod: /\/assets\/pos-boutique\.js\?/, nav: '.bq-nav-it[data-bq-view="vente"]' },
  { id: 'maison', p: 'mz', mod: /\/assets\/pos-maison\.js\?/, nav: '[data-mz-view="vente"]' },
];
const NAME = 'TEST KIWI Veste clôture';
const clickable = (page, sel) => page.waitForFunction((q) => { const b = document.querySelector(q); if (!b) return false; b.scrollIntoView({ block: 'center' }); const r = b.getBoundingClientRect();
  const at = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2); return !!at && b.contains(at); }, { timeout: 15000, polling: 200 }, sel);
const click = async (page, sel) => { await clickable(page, sel); await page.click(sel); await sleep(250); };
const text = (page, sel) => page.$eval(sel, (e) => e.innerText.replace(/\s+/g, ' '));
const nbsp = (s) => s.replace(/[  ]/g, ' ');

try {
  for (const T of TILLS) await S.run(T.id + ' · close, reopen: a new service from zero; the day keeps both Z', async (t) => {
    const shop = { merchant: 'close-reopen-' + T.id, type: T.id, name: 'Close Reopen', location: 'Casablanca' };
    const ctx = await browser.createBrowserContext(); t.defer(() => ctx.close());
    const page = t.watch(await ctx.newPage());
    await page.setViewport({ width: 1180, height: 860 });
    await page.setBypassServiceWorker(true);
    await page.setRequestInterception(true);
    page.on('request', (r) => {
      const u = r.url();
      if (!u.startsWith(base)) return u.startsWith('data:') ? r.continue() : r.abort();
      if (new URL(u).pathname === '/api/ticket-sequence' && r.method() === 'POST') return r.respond({ status: 200, contentType: 'application/json', body: JSON.stringify({ start: 1001, end: 1500, period: JSON.parse(r.postData() || '{}').period }) });
      if (new URL(u).pathname.startsWith('/api/')) return r.respond({ status: 503, contentType: 'application/json', body: '{"error":"offline"}' });
      return r.continue();
    });
    await page.evaluateOnNewDocument(() => { try { Object.defineProperty(navigator.serviceWorker, 'register', { value: () => new Promise(() => {}), configurable: true }); } catch (_) {}
      window.print = () => {}; });

    const openShift = async () => {
      await page.waitForFunction(() => window.KiwiPosDispatch, { timeout: 30000 });
      await page.evaluate((id) => window.KiwiPosDispatch.unlockById(id), T.id);
      await openFloat(page, 500);   // the till counts its drawer on the 2027 kit
      await sleep(900);
    };
    const sellOne = async () => {
      await page.evaluate(async (nm, re) => {
        const u = performance.getEntriesByType('resource').map((e) => e.name).find((x) => new RegExp(re).test(x));
        const m = await import(u); window.__bq = m;
        const cat = window.KiwiBoutiqueCatalog;
        if (!cat.listProducts({ q: nm }).some((x) => x.name === nm)) {
          const p = cat.addProduct({ name: nm, priceMAD: 300 });
          cat.addVariant({ productId: p.id, size: 'M', colorId: 'noir', colorLabel: 'Noir', stock: 20 });
        }
        m.rebuildCatalog();
      }, NAME, T.mod.source);
      await page.evaluate((q) => document.querySelector(q).click(), T.nav); await sleep(250);   // the 2027 rail presses this same shipped tab
      await page.waitForFunction((nm, p) => [...document.querySelectorAll('.' + p + '-card')].some((c) => c.innerText.includes(nm.replace('TEST KIWI ', ''))), { timeout: 10000 }, NAME, T.p);
      await page.evaluate((nm, p) => { const c = [...document.querySelectorAll('.' + p + '-card')].find((x) => x.innerText.includes(nm.replace('TEST KIWI ', ''))); c.setAttribute('data-t-card', '1'); }, NAME, T.p);
      await click(page, '[data-t-card]');
      await page.waitForSelector(`#${T.p}-sheet-add`, { visible: true, timeout: 5000 });
      await sleep(250);
      await click(page, `#${T.p}-sheet-add`);
      await sleep(400);
      if (await page.$eval(`#${T.p}-sheet-veil`, (v) => v.classList.contains('is-open'))) { await page.mouse.click(6, 6); await sleep(300); }
      await page.waitForFunction((p) => { const b = document.querySelector('#' + p + '-validate'); return b && !b.disabled; }, { timeout: 5000 }, T.p);
      await click(page, await encaisserSel(page, T.id));   // the kit's Encaisser on the 2027 till
      await sleep(500);
      /* The same basket a few seconds after the first sale: the till's double-charge guard asks; a new customer, so charge again. */
      if (await page.evaluate(() => { const b = [...document.querySelectorAll('button')].find((x) => x.offsetParent && /^Encaisser à nouveau$/.test(x.innerText.trim())); if (b) b.setAttribute('data-t-again', '1'); return !!b; })) await click(page, '[data-t-again]');
      await page.waitForFunction((p) => document.querySelector('#' + p + '-pay-veil')?.classList.contains('is-open'), { timeout: 8000 }, T.p);
      await page.evaluate((p) => { const b = [...document.querySelectorAll('#' + p + '-paym button')].find((x) => /^Espèces/.test(x.innerText.trim())); b.setAttribute('data-t-cash', '1'); }, T.p);
      await click(page, '[data-t-cash]');
      await click(page, `#${T.p}-cash-ok`);
      await page.waitForFunction((p) => !document.querySelector('#' + p + '-pay-veil')?.classList.contains('is-open'), { timeout: 10000 }, T.p);
      await sleep(900);
      await page.evaluate((p) => { const r = document.querySelector('#' + p + '-receipt-veil.is-open, .' + p + '-receipt-veil.is-open'); if (r) r.classList.remove('is-open'); }, T.p);
    };
    const head = () => text(page, `#${T.p}-today`).then(nbsp);
    const openClose = async () => {
      await moreAct(page, `#${T.p}-close-day`); await sleep(300);   // Fin de service lives in the 2027 drawer
      await page.waitForSelector(`#${T.p}-cloture.is-open #bqclo-count`, { timeout: 15000 });
      return nbsp(await text(page, `#${T.p}-cloture`));
    };
    const closeTill = async (how) => {
      const clo = await openClose();
      await page.click('#bqclo-close');
      await page.waitForSelector(`#${T.p}-zsheet.is-open`, { timeout: 15000 });
      await click(page, how === 'print' ? '#bqzs-print' : '#bqzs-skip');
      if (how === 'print') { await sleep(1500); await click(page, '#bqzs-skip'); }
      await page.waitForNavigation({ waitUntil: 'load', timeout: 20000 });
      return clo;
    };
    const dayReport = () => page.evaluate((slug) => { const DR = window.KiwiDayReport; const r = DR.load(DR.businessDay(Date.now()), slug);
      return r && { closed: r.closed, closedCount: r.closedCount, txns: r.txns, gross: r.gross, net: r.net, revisions: (r.revisions || []).map((x) => x.txns + '@' + x.gross) }; }, shop.merchant);

    t.step('a paired boutique till, opened with 500, one piece sold 300 in cash');
    await page.evaluateOnNewDocument(() => performance.setResourceTimingBufferSize(4000));   // the 2027 till loads past the default 250 entries
    await page.goto(base + '/kiwi-caisse.html?__blank', { waitUntil: 'domcontentloaded' });
    await page.evaluate((v) => { localStorage.clear(); localStorage.setItem('kiwiPaired', '1'); localStorage.setItem('kiwiLiveMerchant', v.merchant);
      localStorage.setItem('kiwiPairedVenue', JSON.stringify(v)); }, shop);
    // coverage: surface=caisse-boutique locale=fr viewport=desktop
    await page.goto(base + '/kiwi-caisse.html', { waitUntil: 'load' });
    await openShift();
    await sellOne();
    check(/1 vente · 300 MAD/.test(await head()), 'the header counts the sale', await head());

    t.step('Fin de service › Fermer la caisse › Continuer sans imprimer');
    let clo = await closeTill('skip');
    check(/Espèces encaissées \+ 300 MAD/.test(clo) && /Attendu en caisse 800 MAD/.test(clo), 'the first closing sheet holds the sale: 500 + 300', clo.slice(0, 400));

    t.step('reopen the same day');
    await openShift();
    check(/0 vente · 0 MAD/.test(await head()), 'after reopening, the header starts from zero', await head());
    clo = await openClose();
    check(/Aucune vente sur ce service/.test(clo) && /Espèces encaissées \+ 0 MAD/.test(clo) && /Attendu en caisse 500 MAD/.test(clo),
      'the new closing sheet holds no sale: only the new float', clo.slice(0, 400));
    await click(page, '#bqclo-continue');

    t.step('sell again, close and print the Z');
    await sellOne();
    check(/1 vente · 300 MAD/.test(await head()), 'the second service counts only its own sale', await head());
    clo = await closeTill('print');
    check(/Espèces encaissées \+ 300 MAD/.test(clo) && /Attendu en caisse 800 MAD/.test(clo), 'the second Z holds only the second sale');

    t.step('reopen again: zero, and the day keeps both services');
    await openShift();
    check(/0 vente · 0 MAD/.test(await head()), 'after the printed Z, reopening starts from zero again', await head());
    const r = await dayReport();
    check(r && r.closedCount === 2 && r.txns === 2 && Math.round(r.gross) === 600,
      'the day report holds both closes and both sales, nothing counted twice', JSON.stringify(r));
    check(JSON.stringify(r.revisions) === '["1@300","2@600"]', 'each close is in the history: the first Z, then the day with the second service', JSON.stringify(r.revisions));
  });
} finally { await S.finish(); await browser.close(); server.close(); }
console.log(`✓ boutique-close-reopen-browser · ${checks} checks`);
