#!/usr/bin/env node
/* Les retouches de la caisse 2027 du 2 déc. 2026 (audit de lancement + passe QA),
 * au toucher, sur iPhone 390 x 844 et iPad, et sous la couche de l'app iOS.
 *   node tools/till-qa-1202-browser-test.mjs
 *
 *   1 · un double toucher sur « Valider » d'un paiement ne passe plus à
 *       l'écran suivant : 700 ms de bouclier après la confirmation, un plat
 *       touché dans ce délai n'ouvre pas une nouvelle commande (1ffaa07a5) ;
 *   2 · « Appliquer » de la remise reste à l'écran sur un iPad couché, une
 *       fois un pourcentage choisi (1ffaa07a5) ;
 *   3 · la flèche retour du paiement reste en haut quand Espèces fait défiler
 *       le pavé (97b0861a6) ;
 *   4 · dans l'app, au téléphone : la barre de l'app ne double pas la capsule,
 *       le menu prend toute la largeur, la note est posée sur la barre, et
 *       « Scanner une carte » est sur la note (9c61af12a) ;
 *   5 · dans l'app, iPad debout : « Commandes à emporter » et « Montant
 *       libre » gardent leur nom (97b0861a6). */
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { suite } from './browser-trace.mjs';

const root = process.env.KIWI_ROOT || path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let puppeteer;
try { puppeteer = createRequire(path.join(root, 'app/package.json'))('puppeteer-core'); }
catch { console.log('○ skip: puppeteer-core unavailable'); process.exit(process.env.CI ? 1 : 0); }
const bin = process.env.KIWI_CHROMIUM_BIN || ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/chromium', '/usr/bin/google-chrome'].find(fs.existsSync);
if (!bin) { console.log('○ skip: Chromium unavailable'); process.exit(process.env.CI ? 1 : 0); }

const mime = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.json': 'application/json', '.woff2': 'font/woff2', '.png': 'image/png', '.webp': 'image/webp', '.jpg': 'image/jpeg' };
const server = http.createServer((rq, res) => {
  const p = path.resolve(root, '.' + decodeURIComponent(new URL(rq.url, 'http://local').pathname));
  if (!p.startsWith(root + path.sep)) { res.writeHead(403); res.end(); return; }
  fs.readFile(p, (err, data) => { res.writeHead(err ? 404 : 200, { 'Content-Type': mime[path.extname(p)] || 'application/octet-stream' }); res.end(err ? '' : data); });
});
server.keepAliveTimeout = 30000;
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${server.address().port}`;
const browser = await puppeteer.launch({ executablePath: bin, headless: true, args: ['--no-sandbox', '--lang=fr-FR', '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1'] });
const S = suite('till-qa-1202', { browser });
const IPHONE = { width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 2 };
const UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1';
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

/* A tap on the last visible element (light or shadow DOM) whose text matches. */
async function tapText(page, re, scope = 'button,[role=button],[data-action],k-button,[data-id]') {
  const h = await page.evaluateHandle((s, r) => {
    const rx = new RegExp(r), out = [];
    const walk = (node) => node.querySelectorAll('*').forEach((e) => {
      if (e.matches(s) && rx.test((e.textContent || '').trim() + ' ' + (e.getAttribute('aria-label') || ''))) {
        const b = e.getBoundingClientRect();
        if (b.width && b.height && b.bottom > 0 && b.top < innerHeight) out.push(e);
      }
      if (e.shadowRoot) walk(e.shadowRoot);
    });
    walk(document);
    return out[out.length - 1] || null;
  }, scope, re);
  const el = h.asElement();
  assert.ok(el, `nothing to tap for /${re}/`);
  await el.tap();
  await wait(600);
}

async function openTill(t, viewport) {
  const ctx = await browser.createBrowserContext();
  t.defer(() => ctx.close());
  const page = t.watch(await ctx.newPage());
  await page.emulate({ viewport, userAgent: UA });
  await page.goto(base + '/kiwi-caisse.html?skin=2027', { waitUntil: 'networkidle2' });
  await page.waitForFunction(() => window.KiwiTillFrame && customElements.get('k-bill'));
  await tapText(page, 'Ouvrir la caisse');
  await page.keyboard.type('500');
  await tapText(page, 'Ouvrir la caisse');
  await wait(1200);
  return page;
}


/* The app shell adds these on a real device (app/src/native-runtime.js, native-workspace.js). */
const inTheApp = (page) => page.evaluate(() => new Promise((ok) => {
  document.documentElement.classList.add('kiwi-native');
  document.body.classList.add('kiwi-native-till');
  const nav = document.createElement('nav'); nav.className = 'kiwi-native-tabbar'; nav.textContent = 'Caisse';
  document.body.appendChild(nav);
  const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = '/app/src/native-runtime.css';
  l.onload = () => setTimeout(ok, 300); l.onerror = () => ok();
  document.head.appendChild(l);
}));
const tileCentre = (page, name) => page.evaluate((name) => {
  const e = [...document.querySelector('k-menu-grid').shadowRoot.querySelectorAll('.tile')].find((x) => x.querySelector('.nm')?.textContent.trim() === name);
  const b = e.getBoundingClientRect();
  return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
}, name);
const order = (page) => page.evaluate(() => ({
  bar: getComputedStyle(document.querySelector('.rightpanel')).display,
  lines: document.querySelector('k-bill').shadowRoot.querySelectorAll('.ln').length,
  board: !!document.querySelector('#vrap-board')?.offsetParent,
  open: [...document.querySelectorAll('.modal-veil.is-open, k-sheet[open], [role=dialog]')].filter((e) => e.offsetParent || e.getClientRects().length).map((e) => e.id || e.tagName),
}));
/* Every element matching, light and shadow DOM. */
const deep = (page, sel) => page.evaluate((sel) => {
  const out = [];
  const walk = (n) => n.querySelectorAll('*').forEach((e) => { if (e.matches(sel)) out.push(e); if (e.shadowRoot) walk(e.shadowRoot); });
  walk(document);
  return out.filter((e) => { const b = e.getBoundingClientRect(); return b.width > 1 && b.height > 1; }).map((e) => ({ t: [(e.textContent || '').trim(), e.getAttribute('aria-label') || '', e.getAttribute('title') || ''].join(' '), ...e.getBoundingClientRect().toJSON() }));
}, sel);

await S.run('iPhone · a double tap on « Valider en espèces » stays on the paid screen', async (t) => {
  const page = await openTill(t, IPHONE);
  const harira = await tileCentre(page, 'Harira');
  await tapText(page, 'Harira');
  await tapText(page, 'Addition|MAD', '#rp-peek');
  await tapText(page, 'Encaisser');
  await tapText(page, 'Espèces');
  await wait(700);

  t.step('the back arrow stays at the top once Espèces scrolled the keypad in');
  const head = await page.evaluate(() => {
    const pay = document.querySelector('k-pay:not([hidden])'), sr = pay.shadowRoot, hd = sr.querySelector('.hd');
    pay.scrollTop = pay.scrollHeight;
    const b = hd.querySelector('button').getBoundingClientRect();
    const hit = sr.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2);
    return { top: b.top, bottom: b.bottom, scrolled: pay.scrollTop > 0, hit: !!(hit && hit.closest('.hd')) };
  });
  assert.ok(head.top >= 0 && head.bottom <= 120, `the back arrow is at the top (${Math.round(head.top)}-${Math.round(head.bottom)})`);
  assert.ok(head.hit, 'and it is the thing under the finger, not a key scrolled over it');

  t.step('confirm, and two more taps within 150 ms: none reaches the screen behind');
  const ok = await page.evaluate(() => { const b = document.querySelector('k-pay:not([hidden])').shadowRoot.querySelector('[data-w="confirm"]').getBoundingClientRect(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; });
  await page.evaluate(() => { window.__reached = []; document.addEventListener('click', (e) => { const n = e.composedPath()[0]; if (n && n.closest && n.closest('#vrap-board, #kit-tabbar, k-menu-grid')) window.__reached.push(n.className || n.tagName); }, true); });
  await page.touchscreen.tap(ok.x, ok.y);
  await wait(150);
  await page.touchscreen.tap(harira.x, harira.y);
  await page.touchscreen.tap(ok.x, ok.y);
  await wait(1200);
  const paid = await order(page);
  assert.deepEqual(paid, { bar: 'none', lines: 0, board: true, open: [] }, `the payment ends on the takeaway board, nothing open (${JSON.stringify(paid)})`);
  assert.deepEqual(await page.evaluate(() => window.__reached), [], 'the taps right after the confirm reach nothing behind it');
  assert.ok(await page.evaluate((p) => !!document.elementFromPoint(p.x, p.y)?.closest('.vrap-order'), harira), 'an order card sits where the second tap landed (or this test proves nothing)');

  t.step('a deliberate tap, once the shield is down, is heard');
  await page.touchscreen.tap(harira.x, harira.y);
  await wait(500);
  assert.equal((await page.evaluate(() => window.__reached)).length, 1, 'the same spot answers a moment later');
});

await S.run('iPad held sideways · Remise keeps « Appliquer » on screen once a percentage is picked', async (t) => {
  const page = await openTill(t, { width: 1180, height: 820, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
  await tapText(page, 'Harira');
  await tapText(page, 'Tajine|Couscous|Pastilla');
  await tapText(page, '^Remise');
  await tapText(page, '^10\\s*%', 'button,[role=button],.k-chip');
  await wait(400);
  const ap = await page.evaluate(() => {
    const sr = document.querySelector('k-discount:not([hidden])').shadowRoot, b = sr.querySelector('#ap').getBoundingClientRect();
    const hit = sr.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2);
    return { top: b.top, bottom: b.bottom, hit: !!(hit && hit.closest('#ap')) };
  });
  assert.ok(ap.top > 0 && ap.bottom <= 820, `Appliquer is on screen (${Math.round(ap.top)}-${Math.round(ap.bottom)})`);
  assert.ok(ap.hit, 'and nothing covers it');
});

await S.run('in the app, on an iPhone · one bar, a full-width menu, the note on the bar', async (t) => {
  const page = await openTill(t, IPHONE);
  await inTheApp(page);
  await tapText(page, 'Harira');
  await wait(500);
  const l = await page.evaluate(() => {
    const r = (s) => document.querySelector(s).getBoundingClientRect();
    return { app: getComputedStyle(document.querySelector('.kiwi-native-tabbar')).display, grid: r('k-menu-grid').width, rp: r('.rightpanel').top, tab: r('#kit-tabbar').top, w: innerWidth, h: innerHeight };
  });
  assert.equal(l.app, 'none', 'the app’s own tab bar gives way to the till’s capsule');
  assert.ok(l.grid >= l.w - 48, `the menu runs the screen’s width (${Math.round(l.grid)} of ${l.w})`);
  assert.ok(l.rp < l.tab && l.rp > l.h / 2, `the note rests on the capsule, not mid-screen (note ${Math.round(l.rp)}, bar ${Math.round(l.tab)})`);

  /* « Scanner une carte » on the note: tools/till-card-scan-browser-test.mjs. */
});

await S.run('in the app, on an upright iPad · the takeaway and free-amount buttons keep their names', async (t) => {
  const page = await openTill(t, { width: 820, height: 1180, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
  await inTheApp(page);
  await wait(300);
  const names = await page.evaluate(() => ['.vrap-back-btn span', '.mlibre-toggle span'].map((s) => {
    const e = document.querySelector(s), b = e.getBoundingClientRect();
    return { t: e.textContent.trim(), w: b.width, whole: e.scrollWidth <= e.clientWidth + 1 };
  }));
  assert.equal(names[0].t, 'Commandes à emporter');
  assert.equal(names[1].t, 'Montant libre');
  names.forEach((n) => assert.ok(n.w > 40 && n.whole, `« ${n.t} » is written out (${Math.round(n.w)}px)`));
});

await S.finish();
await browser.close();
server.close();
