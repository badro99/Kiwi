#!/usr/bin/env node
/* boutique-gift-card-browser-test · « Carte cadeau » on a paired boutique till, by real clicks.
 *
 * A gift card is paid today and spent later (functions/api/_gift-cards.js). On the
 * till (assets/pos-boutique/gift-card.js), with the store-credit register
 * answering and every other API offline:
 *   · Plus › Carte cadeau opens the sheet; 300 MAD in cash sells the card
 *     after a manager approves it (action « gift » reaches the register once,
 *     with the amount in cents and the approval bound to this card);
 *   · the code shows; the money is one line of the day, « Carte cadeau CC-… »,
 *     paid in cash, without any article, and leaves for the server;
 *   · the drawer gets no cash movement of its own (it would count twice): the
 *     closing sheet expects float + 300 and names « Cartes cadeaux vendues »;
 *   · in night mode every line of the sheet reads at WCAG AA. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { suite } from './browser-trace.mjs';
import { openFloat, moreAct, closeDetail } from './surface-matrix-credit-lib.mjs';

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
const S = suite('boutique-gift-card', { browser });
const shop = { merchant: 'giftcard-boutique', type: 'boutique', name: 'Giftcard Boutique', location: 'Tanger' };
/* The button is clickable once nothing covers it (the opening screen fades out). */
const clickable = (page, sel) => page.waitForFunction((q) => { const b = document.querySelector(q); if (!b) return false; b.scrollIntoView({ block: 'center' }); const r = b.getBoundingClientRect();
  const at = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2); return !!at && b.contains(at); }, { timeout: 15000, polling: 200 }, sel);
const shift = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('kiwi:bqShift') || 'null'));


const LIN = (c) => { c /= 255; return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); };
try {
  await S.run('a gift card sold in cash is one line of the day, and the closing counts it once', async (t) => {
    const ctx = await browser.createBrowserContext(); t.defer(() => ctx.close());
    const page = t.watch(await ctx.newPage());
    await page.setViewport({ width: 1180, height: 820 });
    await page.setBypassServiceWorker(true);
    await page.setRequestInterception(true);
    const gifts = [], sent = [];
    page.on('request', (r) => {
      const u = r.url();
      if (!u.startsWith(base)) return u.startsWith('data:') ? r.continue() : r.abort();
      const p = new URL(u).pathname;
      if (p === '/api/store-credits' && r.method() === 'POST') {
        const b = JSON.parse(r.postData() || '{}');
        if (b.action === 'gift') {
          gifts.push(b);
          return r.respond({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, credit: { id: b.id, code: 'CC-7K2M9QXR4TBW', amountCents: b.amountCents, balanceCents: b.amountCents, status: 'active', reason: 'Carte cadeau', customerName: b.customerName || 'Porteur du bon', expiresAt: Date.now() + 365 * 86400000, createdAt: Date.now() } }) });
        }
      }
      if (p === '/api/sale' && r.method() === 'POST') sent.push(r.postData() || '');
      if (p.startsWith('/api/')) return r.respond({ status: 503, contentType: 'application/json', body: '{"error":"offline"}' });
      return r.continue();
    });
    await page.evaluateOnNewDocument(() => { try { Object.defineProperty(navigator.serviceWorker, 'register', { value: () => new Promise(() => {}), configurable: true }); } catch (_) {} });

    t.step('a paired boutique till in night mode, shift opened');
    await page.goto(base + '/kiwi-caisse.html?__blank', { waitUntil: 'domcontentloaded' });
    await page.evaluate((v) => { localStorage.clear(); localStorage.setItem('kiwiPaired', '1'); localStorage.setItem('kiwiLiveMerchant', v.merchant);
      localStorage.setItem('kiwiPairedVenue', JSON.stringify(v)); localStorage.setItem('kiwiCaisseTheme', 'dark'); }, shop);
    await page.goto(base + '/kiwi-caisse.html', { waitUntil: 'load' });
    await page.waitForFunction(() => window.KiwiPosDispatch, { timeout: 30000 });
    await page.evaluate(() => window.KiwiPosDispatch.unlockById('boutique'));
    await openFloat(page, 500);   // the till counts its drawer on the 2027 kit
    const float = (await shift(page)).float;
    check(float > 0, `the shift is open with a float of ${float} MAD`);

    t.step('Plus › Carte cadeau, 300 MAD in cash');
    await page.evaluate(() => { window.__approved = []; window.requireManager = (label, go, action) => { window.__approved.push({ label, action }); go({ id: 'mgr-1', name: 'Responsable', approval: 'signed-proof' }); }; });
    await moreAct(page, '#bq-gift-card');
    await page.waitForSelector('#bq-gift-card-sheet.is-open [data-gc-sell]', { visible: true, timeout: 10000 });
    const contrast = await page.evaluate((LINsrc) => {
      const lin = eval(LINsrc);
      const parse = (s) => { const m = (s || '').match(/-?[\d.]+/g) || []; return [+m[0] || 0, +m[1] || 0, +m[2] || 0, m[3] == null ? 1 : +m[3]]; };
      const L = (c) => 0.2126 * lin(c[0]) + 0.7152 * lin(c[1]) + 0.0722 * lin(c[2]);
      const over = (a, b) => [a[0] * a[3] + b[0] * (1 - a[3]), a[1] * a[3] + b[1] * (1 - a[3]), a[2] * a[3] + b[2] * (1 - a[3]), 1];
      const bad = [];
      for (const el of document.querySelectorAll('#bq-gift-card-sheet .modal *')) {
        if (![...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())) continue;
        if (el.closest('[disabled]')) continue;
        const layers = []; for (let n = el; n; n = n.parentElement) { const c = parse(getComputedStyle(n).backgroundColor); if (c[3] > 0) { layers.push(c); if (c[3] >= 1) break; } }
        let bg = [0, 0, 0, 1]; for (let i = layers.length - 1; i >= 0; i--) bg = over(layers[i], bg);
        const fg = over(parse(getComputedStyle(el).color), bg);
        const x = L(fg), y = L(bg), k = (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
        const big = parseFloat(getComputedStyle(el).fontSize) >= 24;
        if (k < (big ? 3 : 4.5)) bad.push(el.textContent.trim().slice(0, 30) + ' ' + k.toFixed(2));
      }
      return { theme: document.documentElement.getAttribute('data-caisse-theme'), bad };
    }, LIN.toString());
    check(contrast.theme === 'dark', 'the till is in night mode');
    check(contrast.bad.length === 0, `every line of the sheet reads at AA in night mode (${contrast.bad.join(' | ')})`);
    if (process.env.KIWI_SHOT) await page.screenshot({ path: process.env.KIWI_SHOT + '-form.png' });
    await page.click('#bq-gift-card-sheet [data-gc-preset="300"]');
    await page.type('#gc-holder', 'TEST KIWI');
    await page.click('#bq-gift-card-sheet [data-gc-sell]');
    await page.waitForSelector('#bq-gift-card-sheet [data-gc-code]', { visible: true, timeout: 10000 });
    check(gifts.length === 1 && gifts[0].amountCents === 30000 && gifts[0].method === 'cash' && gifts[0].customerName === 'TEST KIWI', `the register receives one gift card of 30 000 cents in cash (${JSON.stringify(gifts)})`);
    const asked = await page.evaluate(() => window.__approved);
    check(asked.length === 1 && asked[0].action.amountCents === 30000 && asked[0].action.originalSaleId === 'gift:' + gifts[0].id && gifts[0].approval === 'signed-proof', 'a manager approves this card and amount, and the approval travels with it');
    check((await page.$eval('[data-gc-code]', (e) => e.textContent)) === 'CC-7K2M9QXR4TBW', 'the card code shows');
    if (process.env.KIWI_SHOT) await page.screenshot({ path: process.env.KIWI_SHOT + '-sold.png' });
    const s = await shift(page);
    check(!(s.moves || []).length, `no cash movement: the drawer would count the card twice (${JSON.stringify(s.moves)})`);
    const kept = await page.evaluate(() => (JSON.parse(localStorage.getItem('kiwi:bqDay') || '{}').s || []).filter((x) => x && x.kind === 'carte-cadeau'));
    check(kept.length === 1 && kept[0].id === 'CC-4TBW' && kept[0].total === 300 && kept[0].methods === 'espèces' && !(kept[0].lines || []).length, `one line of the day, 300 MAD in cash, no article (${JSON.stringify(kept)})`);
    for (let n = 0; n < 50 && !sent.length; n++) await sleep(200);
    check(sent.length > 0 && /"label":"Carte cadeau CC-4TBW"/.test(sent[0]) && !/CC-7K2M9QXR4TBW/.test(sent.join('')), `it leaves for the server under its short number: the full code is worth money and does not travel (${sent.length} sent)`);
    await page.click('#bq-gift-card-sheet [data-gc-cancel]');

    t.step('the closing expects float + 300');
    await moreAct(page, '#bq-close-day');
    await closeDetail(page);
    const clo = await page.$eval('#bq-cloture', (e) => e.innerText.replace(/\s+/g, ' '));
    check(new RegExp('Attendu en caisse ' + (float + 300) + ' MAD').test(clo), `the closing sheet expects float + 300 (« ${clo.slice(clo.indexOf('Fond'), clo.indexOf('Espèces comptées'))} »)`);
    check(/Cartes cadeaux vendues 300 MAD/.test(clo), 'and says how much of it is gift cards sold');
  });
} finally { await S.finish(); await browser.close(); server.close(); }
console.log(`✓ boutique-gift-card-browser · ${checks} checks`);
