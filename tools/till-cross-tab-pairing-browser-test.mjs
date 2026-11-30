#!/usr/bin/env node
/* Une caisse ouverte dans un onglet, ré-appairée à un AUTRE commerce depuis un
 * autre onglet du même navigateur (30 nov. 2026).
 *
 * Vu en production le 28 oct. 2026 : un navigateur appairé à Amira Boutique
 * tenait la caisse boutique ouverte ; un autre onglet l'a ré-appairé à Amira
 * Cafe (11:53 boutique, 12:10 café). L'onglet ouvert ne l'a pas su : il gardait
 * en mémoire le catalogue de la boutique, mais lisait le commerce dans le
 * stockage partagé à chaque vente, et le cookie de caisse, partagé aussi, était
 * celui du café. Deux ventes « Hoodie Blue M » et « Normal Shirt S » ont été
 * rangées chez le café. pos-dispatch.js rechargeait déjà au changement de
 * commerce fait dans SON onglet ; il le fait maintenant aussi quand le
 * changement vient d'un autre onglet (événement `storage`).
 *
 * Tenu ici : l'onglet ouvert se recharge, redémarre sous le nouveau commerce,
 * et ne montre plus la caisse de l'ancien ; un changement qui garde le même
 * commerce ne recharge rien. */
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
const check = (yes, msg) => { assert.ok(yes, msg); checks++; console.log('  ✓ ' + msg); };
const S = suite('till-cross-tab-pairing', { browser });
const boutique = { merchant: 'xtab-boutique', type: 'boutique', subtype: 'boutique', name: 'Xtab Boutique', location: 'Rabat' };
const cafe = { merchant: 'xtab-cafe', type: 'restaurant', subtype: '', name: 'Xtab Cafe', location: 'Rabat' };

async function tab(ctx) {
  const page = await ctx.newPage();
  await page.setViewport({ width: 1180, height: 820 });
  await page.setBypassServiceWorker(true);
  await page.setRequestInterception(true);
  page.on('request', (r) => {
    const u = r.url();
    if (!u.startsWith(base)) return u.startsWith('data:') ? r.continue() : r.abort();
    if (new URL(u).pathname.startsWith('/api/')) return r.respond({ status: 503, contentType: 'application/json', body: '{"error":"offline"}' });
    return r.continue();
  });
  await page.evaluateOnNewDocument(() => { try { Object.defineProperty(navigator.serviceWorker, 'register', { value: () => new Promise(() => {}), configurable: true }); } catch (_) {} });
  return page;
}
const pair = (page, v) => page.evaluate((venue) => {
  localStorage.setItem('kiwiLiveMerchant', venue.merchant); localStorage.setItem('kiwiLive', '1');
  localStorage.setItem('kiwiPairedVenue', JSON.stringify(venue)); localStorage.setItem('kiwiPaired', '1');
}, v);

try {
  await S.run('a till open in one tab follows a re-pairing made in another tab', async (t) => {
    const ctx = await browser.createBrowserContext(); t.defer(() => ctx.close());
    const till = t.watch(await tab(ctx));
    const other = await tab(ctx);

    t.step('tab 1: the boutique till of xtab-boutique is open');
    await till.goto(base + '/kiwi-caisse.html?__blank', { waitUntil: 'domcontentloaded' });
    await till.evaluate(() => localStorage.clear());
    await pair(till, boutique);
    await till.goto(base + '/kiwi-caisse.html', { waitUntil: 'load' });
    await till.waitForFunction(() => window.KiwiPosDispatch, { timeout: 30000 });
    await till.evaluate(() => window.KiwiPosDispatch.unlockById('boutique'));
    await till.waitForFunction(() => window.KiwiPosDispatch.current() === 'boutique', { timeout: 20000 });
    await till.evaluate(() => { window.__sameDocument = true; });
    check(await till.evaluate(() => window.KiwiPosDispatch.current() === 'boutique'), 'the boutique till is open for xtab-boutique');

    t.step('tab 2: same browser, re-paired to the same store (a repair) changes nothing');
    await other.goto(base + '/kiwi-caisse.html?__blank', { waitUntil: 'domcontentloaded' });
    await pair(other, Object.assign({}, boutique, { location: 'Rabat centre' }));
    await till.bringToFront(); await sleep(1500);
    check(await till.evaluate(() => window.__sameDocument === true && window.KiwiPosDispatch.current() === 'boutique'),
      'a pairing rewritten for the SAME store does not restart the open till');

    t.step('tab 2: re-paired to another store, xtab-cafe');
    await pair(other, cafe);
    await till.bringToFront();
    await till.waitForFunction(() => window.__sameDocument !== true, { timeout: 10000, polling: 200 }).catch(() => {});
    const after = await till.evaluate(() => ({
      same: window.__sameDocument === true,
      merchant: (JSON.parse(localStorage.getItem('kiwiPairedVenue') || 'null') || {}).merchant,
    }));
    check(!after.same, 'the open till restarts instead of selling under the new store with the old store in memory');
    await till.waitForFunction(() => window.KiwiPosDispatch, { timeout: 30000, polling: 200 });
    await sleep(1500);
    const now = await till.evaluate(() => ({ vertical: window.KiwiPosDispatch.current(), merchant: (JSON.parse(localStorage.getItem('kiwiPairedVenue') || 'null') || {}).merchant }));
    check(now.merchant === 'xtab-cafe' && now.vertical !== 'boutique',
      `after the restart it is xtab-cafe's till, not the boutique screen of the old store (${JSON.stringify(now)})`);
  });
} finally { await S.finish(); await browser.close(); server.close(); }
console.log(`✓ till-cross-tab-pairing-browser · ${checks} checks`);
