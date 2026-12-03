#!/usr/bin/env node
/* epicerie-2027-test · the grocery till on the 2027 kit (Fable, 2 Dec 2026, scorecard 401).
 *
 * The épicerie was the last trade till still painted in its pre-2027 skin (a
 * 210 px dark rail, mono capitals, bordered cards). It now follows the
 * boutique's path: assets/pos-epicerie-2027.css is PAINT ONLY on the kit's
 * --k-* tokens, and assets/pos-epicerie/kit-2027.js puts a <k-rail> in front
 * of the shipped rail, each tap clicking the SHIPPED button. Scan, weighing,
 * the payment sheet and its « reste à l'ardoise », the carnet and the stock
 * keep their code.
 *
 * Part 1 reads the files (no hard-coded colour, one link, stamps agree, every
 * rail icon in the till sprite). Part 2 drives kiwi-caisse.html in Chromium:
 * real taps on the kit rail switch the shipped views, badges match, « Plus »
 * opens the shipped rail as a drawer, the cashier locks, a sale reaches the
 * shipped payment sheet; at 380 px the kit rail gives way to the burger and
 * the scan field clears it. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const root = process.env.KIWI_ROOT || path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (f) => fs.readFileSync(path.join(root, f), 'utf8');
let checks = 0;
const check = (yes, msg) => { assert.ok(yes, msg); checks++; console.log('  ✓ ' + msg); };
console.log('epicerie-2027-test');

/* ── 1 · the files ── */
const css = read('assets/pos-epicerie-2027.css');
const js = read('assets/pos-epicerie/kit-2027.js');
const html = read('kiwi-caisse.html');
const sw = read('kiwi-sw.js');
const bare = css.replace(/\/\*[\s\S]*?\*\//g, '').replace(/var\(--[a-z0-9-]+,\s*rgba?\([^)]*\)\)/g, '');
check(!/#[0-9a-fA-F]{3,8}\b|rgba?\(/.test(bare), 'the sheet writes no colour of its own: every paint is a --k-* token, so dark mode follows');
check(css.split('\n').every((l) => !/^[^/*]*\{/.test(l) || /^\s*(html\[data-skin-2027="till"\]|@media|\})/.test(l)), 'every rule sits under html[data-skin-2027="till"]');
check(!/font-style:\s*italic/.test(css) && !/—/.test(css.replace(/\/\*[\s\S]*?\*\//g, '')), 'no italic, no em dash');
const inHtml = html.match(/assets\/pos-epicerie-2027\.css\?v=(\d+)/), inSw = sw.match(/\/assets\/pos-epicerie-2027\.css\?v=(\d+)/);
check((html.match(/pos-epicerie-2027\.css/g) || []).length === 1 && inHtml && inSw && inHtml[1] === inSw[1], 'the sheet is linked once by the till shell, and the service worker precaches the same stamp');
const reg = read('assets/pos-dispatch.js').match(/\{ file: 'pos-epicerie\/kit-2027', rev: '(\d+)' \}/), swJs = sw.match(/\/assets\/pos-epicerie\/kit-2027\.js\?v=(\d+)/);
check(reg && swJs && reg[1] === swJs[1], 'the rail module loads as a dependency of the épicerie, stamped alike in the registry and the precache');
const sprite = read('assets/icons/material/sprite.till.svg');
const icons = [...(js.match(/var MAIN = (.*);/) || ['', ''])[1].matchAll(/'([a-z_0-9]+)'\]/g)].map((m) => m[1]).concat(['more_horiz', 'close', 'wifi_off', 'sync_alt']);
check(icons.every((i) => sprite.includes(`id="${i}"`)), 'every rail icon is in the till sprite (' + icons.join(', ') + ')');

/* ── 2 · the till, real taps ── */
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
const browser = await puppeteer.launch({ executablePath: bin, headless: true, args: ['--no-sandbox', '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1'] });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function open(w, h, mobile) {
  const ctx = await browser.createBrowserContext();
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.setViewport({ width: w, height: h, isMobile: mobile, hasTouch: mobile });
  await page.setBypassServiceWorker(true);
  await page.setRequestInterception(true);
  page.on('request', (r) => {
    const u = r.url();
    if (u.startsWith(base + '/api/')) return r.respond({ status: 503, contentType: 'application/json', body: '{"error":"offline"}' });
    return u.startsWith(base) || u.startsWith('data:') ? r.continue() : r.abort();
  });
  await page.evaluateOnNewDocument(() => { try { Object.defineProperty(navigator.serviceWorker, 'register', { value: () => new Promise(() => {}), configurable: true }); } catch (_) {} });
  // coverage: surface=caisse-epicerie locale=fr viewport=desktop
  await page.goto(base + '/kiwi-caisse.html', { waitUntil: 'load' });
  await page.waitForFunction(() => !!window.KiwiPosDispatch, { timeout: 30000 });
  await page.evaluate(() => window.KiwiPosDispatch.unlockById('epicerie'));
  await page.waitForFunction(() => !!document.querySelector('#pos-epicerie .ep-nav'), { timeout: 20000 });
  await sleep(700);
  return { ctx, page, errors };
}
const railTap = async (page, id) => {
  const el = await page.evaluateHandle((id) => document.querySelector('#ep-kit-rail k-rail').shadowRoot.querySelector(`[data-id="${id}"]`), id);
  await el.asElement().click(); await sleep(250);
};
const cashierTap = async (page) => {
  const el = await page.evaluateHandle(() => document.querySelector('#ep-kit-rail k-rail').shadowRoot.querySelector('[data-r="cashier"]'));
  await el.asElement().click(); await sleep(300);
};

try {
  {
    const { ctx, page, errors } = await open(1194, 834, false);
    const s = await page.evaluate(() => {
      const r = document.querySelector('#pos-epicerie');
      return { kit: !!r.querySelector(':scope > #ep-kit-rail > k-rail'), shipped: getComputedStyle(r.querySelector(':scope > .ep-rail')).display, bg: getComputedStyle(r).backgroundColor, kbg: getComputedStyle(document.documentElement).getPropertyValue('--k-bg').trim() };
    });
    check(s.kit && s.shipped === 'none', 'the 2027 till puts the kit rail in front; the shipped dark rail stays in the DOM, unpainted');
    const items = await page.evaluate(() => document.querySelector('#ep-kit-rail k-rail').items.map((i) => i.id + ':' + (i.badge || 0)).join(','));
    const badges = await page.evaluate(() => ['carnet', 'stock'].map((v) => +document.querySelector('#ep-badge-' + v).textContent || 0));
    check(items === `caisse:0,carnet:${badges[0]},stock:${badges[1]},journee:0,more:0`, 'the rail lists Caisse, Carnet, Stock, Journée and Plus, with the shipped badge counts (' + items + ')');
    await railTap(page, 'carnet');
    check(await page.evaluate(() => document.querySelector('[data-ep-panel="carnet"]').classList.contains('is-on') && document.querySelector('#ep-kit-rail k-rail').getAttribute('value') === 'carnet'), 'a real tap on Carnet opens the shipped credit book, and the rail follows');
    await railTap(page, 'journee');
    check(await page.evaluate(() => document.querySelector('[data-ep-panel="journee"]').classList.contains('is-on')), 'Journée opens the shipped day view');
    await railTap(page, 'caisse');
    await railTap(page, 'more');
    const drawer = await page.evaluate(() => { const r = document.querySelector('#pos-epicerie .ep-rail'); const c = getComputedStyle(r); return c.display + ' ' + c.position + ' ' + !!r.querySelector('#ep-lock'); });
    check(drawer === 'flex fixed true', '« Plus » opens the shipped rail as a drawer, every shipped control in it');
    await page.mouse.click(1100, 400); await sleep(250);
    check(await page.evaluate(() => getComputedStyle(document.querySelector('#pos-epicerie .ep-rail')).display === 'none'), 'a tap outside closes the drawer');
    await page.click('[data-ep-item]'); await sleep(300);
    const line = await page.evaluate(() => document.querySelectorAll('.ep-line').length);
    check(line === 1, 'a tile still adds a line to the shipped ticket');
    await page.click('#ep-pay'); await sleep(400);
    check(await page.evaluate(() => document.querySelector('#ep-pay-veil').classList.contains('is-open')), '« Encaisser » opens the shipped payment sheet (cash, card, ardoise split unchanged)');
    const opts = await page.evaluate(() => [...document.querySelectorAll('#ep-pay-veil .ep-pay-opt')].map((o) => { const c = getComputedStyle(o); return o.getBoundingClientRect().height >= 56 && c.borderTopWidth === '0px' && c.fontFamily.indexOf('Mono') < 0; }));
    check(opts.length >= 3 && opts.every(Boolean), 'the payment rows are kit rows: 56 px or more, no frame, no mono (' + opts.length + ')');
    await page.keyboard.press('Escape'); await sleep(300);
    const fits = await page.evaluate(() => [...document.querySelectorAll('#pos-epicerie .ep-pay, #pos-epicerie .ep-credit-btn, #pos-epicerie .ep-cat, #pos-epicerie .ep-line-qty button')].filter((e) => e.offsetParent).every((e) => e.getBoundingClientRect().height >= 36));
    check(fits, 'every tap target in the sale view is at least 36 px tall (the shipped ± were 21 px)');
    await railTap(page, 'stock');
    const stk = await page.evaluate(() => [...document.querySelectorAll('.ep-stk')].filter((e) => e.offsetParent).map((e) => e.querySelector('.ep-stk-name').getBoundingClientRect().right <= e.querySelector('.ep-stk-add').getBoundingClientRect().left && e.querySelector('.ep-stk-add').getBoundingClientRect().height >= 44));
    check(stk.length && stk.every(Boolean), 'stock rapide: every name stops before its 44 px « + » (' + stk.length + ' cards)');
    await railTap(page, 'journee');
    const hero = await page.evaluate(() => { const h = document.querySelector('.ep-jr-stat.hero'); const lum = (c) => { const m = c.match(/[\d.]+/g).map(Number); return (0.2126 * m[0] + 0.7152 * m[1] + 0.0722 * m[2]) / 255; }; return Math.abs(lum(getComputedStyle(h).backgroundColor) - lum(getComputedStyle(h.querySelector('.ep-jr-stat-lbl')).color)); });
    check(hero > 0.35, 'Journée: the hero card\'s label reads against its ground (luminance gap ' + hero.toFixed(2) + ')');
    await railTap(page, 'caisse');
    await cashierTap(page);
    check(await page.evaluate(() => !document.body.classList.contains('is-pos-epicerie')), 'the cashier button locks the till, as the shipped Verrouiller does');
    check(!errors.length, 'no page error (' + errors.join(' | ') + ')');
    await ctx.close();
  }
  {
    // coverage: surface=caisse-epicerie locale=fr viewport=phone
    const { ctx, page, errors } = await open(380, 800, true);
    const s = await page.evaluate(() => {
      const r = document.querySelector('#pos-epicerie');
      const b = r.querySelector('.vx-burger'), f = r.querySelector('.ep-scan-field');
      return { kit: getComputedStyle(r.querySelector('#ep-kit-rail')).display, burger: !!b, clear: b && f ? f.getBoundingClientRect().left >= b.getBoundingClientRect().right : false, wide: document.documentElement.scrollWidth <= innerWidth };
    });
    check(s.kit === 'none' && s.burger, 'at 380 px the kit rail gives way to the phone burger');
    check(s.clear, 'the scan field starts after the burger instead of under it');
    check(s.wide, 'nothing overflows a 380 px phone');
    check(!errors.length, 'no page error on the phone (' + errors.join(' | ') + ')');
    await ctx.close();
  }
} finally { await browser.close(); server.close(); }
console.log(`✓ epicerie-2027-test · ${checks} checks`);
