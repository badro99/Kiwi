#!/usr/bin/env node
/* outside-tap-browser-test · a stray tap beside a window never throws work away.
 *
 *   node tools/outside-tap-browser-test.mjs
 *
 * Browse, 29 Dec 2026: a finger brushed the screen beside the closing, the
 * window left, and the drawer had to be counted again from zero. By real taps:
 *   1. the count sheet of the close keeps its notes; its X still closes it;
 *   2. the closing report stays, with the counted cash; « Continuer le service »
 *      still closes it;
 *   3. a cash movement half typed stays; its « Annuler » still closes it;
 *   4. the same window, untouched, still closes on the tap, also just after it
 *      was closed with something typed. */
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
const S = suite('outside-tap', { browser });

try {
  await S.run('a stray tap beside a window keeps the work', async (t) => {
    const ctx = await browser.createBrowserContext(); t.defer(() => ctx.close());
    const page = t.watch(await ctx.newPage());
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.setViewport({ width: 1180, height: 820 });
    await page.setBypassServiceWorker(true);
    await page.setRequestInterception(true);
    page.on('request', (r) => {
      const u = r.url();
      if (u.startsWith(base + '/api/')) return r.respond({ status: 503, contentType: 'application/json', body: '{"error":"offline"}' });
      return u.startsWith(base) || u.startsWith('data:') ? r.continue() : r.abort();
    });
    await page.evaluateOnNewDocument(() => { try { Object.defineProperty(navigator.serviceWorker, 'register', { value: () => new Promise(() => {}), configurable: true }); } catch (_) {} });
    page.setDefaultNavigationTimeout(60000);
    // coverage: surface=caisse-entry locale=fr viewport=desktop
    await page.goto(base + '/kiwi-caisse.html', { waitUntil: 'load' });
    await page.waitForFunction(() => typeof doOpenService === 'function', { timeout: 30000 });
    /* « Fermer la caisse » asks for a till operator first. The approval pad
       is not under test here (till-pin-browser-test owns it): the stand-in
       approves as the till's own pad would, so no code is typed. */
    await page.evaluate(() => {
      window.__approvals = [];
      window.KiwiTillPin = { approve: (o) => { window.__approvals.push(o.label); o.onApprove({ id: 'close-test', name: 'Test', role: 'manager' }); } };
      doOpenService();
    });
    await page.waitForFunction(() => document.body.classList.contains('is-unlocked') && mode === 'vrap', { timeout: 20000 });
    await sleep(400);

    const beside = async () => { await page.mouse.click(6, 6); await sleep(450); };
    const open = (sel) => page.evaluate((q) => { const v = document.querySelector(q); return !!v && v.classList.contains('is-open'); }, sel);
    const count = 'k-sheet[open] k-cash-count >>> ';

    t.step('the count sheet of the close');
    await page.evaluate(() => openCloture());
    await page.waitForSelector(count + '[data-denom="200"]', { visible: true, timeout: 10000 });
    await sleep(500);
    await page.click(count + '[data-denom="200"]');
    await page.keyboard.type('7'); await sleep(200);
    const notes = () => page.evaluate(() => { const c = document.querySelector('k-sheet[open] k-cash-count'); return c ? c.counted() : null; });
    check(await notes() === 1400, 'seven 200 MAD notes counted: 1400');
    await beside();
    check(await notes() === 1400, 'a tap beside the count keeps the sheet and the notes');
    await page.click('k-sheet[open] >>> [data-x]'); await sleep(450);
    check(await notes() === null, 'its X still closes it');

    t.step('the closing report');
    await page.evaluate(() => openCloture());
    await page.waitForSelector(count + '[data-w="day"]', { visible: true, timeout: 10000 });
    await sleep(500);
    await page.click(count + '[data-w="day"]'); await sleep(400);
    check(await open('#cloture-modal'), 'the closing report is open');
    await beside();
    check(await open('#cloture-modal'), 'untouched, a tap beside it keeps it');
    await page.evaluate(() => document.querySelector('#clo-count').scrollIntoView({ block: 'center' }));
    await page.type('#clo-count', '850');
    await beside();
    check(await open('#cloture-modal') && await page.$eval('#clo-count', (i) => i.value) === '850', 'a tap beside it keeps the counted cash');
    await page.evaluate(() => document.querySelector('#clo-continue').scrollIntoView({ block: 'center' }));
    await page.click('#clo-continue'); await sleep(400);
    check(!await open('#cloture-modal'), '« Continuer le service » still closes it');

    t.step('a cash movement');
    const move = async () => { await page.evaluate(() => openCashMove()); await sleep(450); check(await open('#cash-move-modal'), 'the cash movement is open'); };
    await move();
    await beside();
    check(!await open('#cash-move-modal'), 'untouched, a tap beside it closes it');
    await move();
    await page.click('#cm-amount', { clickCount: 3 }); await page.keyboard.type('120');
    await beside();
    check(await open('#cash-move-modal') && await page.$eval('#cm-amount', (i) => i.value) === '120', 'half typed, a tap beside it keeps it');
    await page.click('#cm-cancel'); await sleep(400);
    check(!await open('#cash-move-modal'), '« Annuler » still closes it');
    await move();
    await beside();
    check(!await open('#cash-move-modal'), 'opened again untouched, the tap closes it');
    t.step('dish options on the till');
    const dish = () => page.evaluate(() => { openOptSheet({ id: 'ot', name: 'Latte', price: 20 }, [{ id: 'milk', name: 'Lait', min: 0, max: 1, choices: [{ id: 'oat', name: 'Avoine', price: 5 }, { id: 'soy', name: 'Soja', price: 5 }] }], () => {}); return !!document.querySelector('.opt-veil.is-open'); });
    check(await dish(), 'a dish with options is open'); await sleep(400);
    await beside();
    check(!await open('.opt-veil'), 'nothing chosen, a tap beside it closes it');
    await dish(); await sleep(400);
    await page.click('.opt-veil.is-open .opt-groups button'); await sleep(200);
    await beside();
    check(await open('.opt-veil'), 'an option chosen, a tap beside it keeps it');
    await page.click('.opt-veil [data-opt-cancel]'); await sleep(400);
    check(!await open('.opt-veil'), '« Annuler » still closes it');
    check(errors.length === 0, 'no page error' + (errors.length ? ' · ' + errors[0] : ''));
  });
  await S.run('the waiter app keeps a dish half chosen', async (t) => {
    const ctx = await browser.createBrowserContext(); t.defer(() => ctx.close());
    const page = t.watch(await ctx.newPage());
    await page.setViewport({ width: 390, height: 844 });
    await page.setBypassServiceWorker(true);
    await page.setRequestInterception(true);
    page.on('request', (r) => { const u = r.url(); (u.startsWith(base) && !u.startsWith(base + '/api/')) || u.startsWith('data:') ? r.continue() : r.abort(); });
    await page.evaluateOnNewDocument(() => { try { Object.defineProperty(navigator.serviceWorker, 'register', { value: () => new Promise(() => {}), configurable: true }); } catch (_) {} });
    await page.goto(base + '/kiwi-serveur.html?demo=1', { waitUntil: 'load' });
    await page.waitForFunction(() => typeof openOptionsSheet === 'function' && menuItems.some((m) => itemHasOptions(m.id)), { timeout: 20000 });
    /* No code is typed: the sheet is opened over the sign-in screen, and the finger lands on its grey edge. */
    const show = async () => { await page.evaluate(() => { const v = document.getElementById('opt-modal'); document.body.appendChild(v); openOptionsSheet(menuItems.find((m) => itemHasOptions(m.id)).id); }); await sleep(450); };
    const isOpen = () => page.$eval('#opt-modal', (v) => v.classList.contains('is-open'));
    const beside = async () => {
      const onVeil = await page.evaluate(() => document.elementFromPoint(6, 6) === document.getElementById('opt-modal'));
      check(onVeil, 'the finger lands beside the sheet');
      await page.mouse.click(6, 6); await sleep(350);
    };
    await show(); await beside();
    check(!await isOpen(), 'nothing chosen, it closes');
    await show();
    await page.click('#opt-modal .opt-pill'); await sleep(200);
    await beside();
    check(await isOpen(), 'an option chosen, it stays');
    await page.click('#opt-cancel'); await sleep(350);
    check(!await isOpen(), '« Annuler » still closes it');
  });
} finally {
  await browser.close().catch(() => {});
  server.closeAllConnections();
  await new Promise((r) => server.close(r));
}
console.log(`✓ outside-tap-browser-test · ${checks} checks`);
await S.finish();
