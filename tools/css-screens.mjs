/* Kiwi · css-screens.mjs · the screens a stylesheet change must leave alone.
 *
 * Shared by tools/css-snapshot-browser-test.mjs (pixel baselines) and
 * tools/css-equivalence.mjs (computed-style comparison of two checkouts). One
 * list of screens, opened the same way every time:
 *
 *   · a static server over a checkout (no /api: every call answers offline,
 *     so the demo data is the only data on screen);
 *   · the demo clock held at 15:00 on a fixed day (tools/demo-clock.mjs) and
 *     crawling at a thousandth of real speed: « today », « vs hier », the
 *     daily tip and every figure drawn from the time of day are the same on
 *     every run (at real speed the stock page's weekly cost and the lists of
 *     the day moved between two loads);
 *   · reduced motion, and every finite animation finished, every endless one
 *     held on its first frame, the text caret hidden: the picture is the
 *     resting state, not a frame caught mid-way;
 *   · light or dark (the surface's own theme key plus prefers-color-scheme),
 *     a phone (390) or a desktop (1440) viewport.
 *
 * The dashboard and the floor plan are covered on purpose: their look must
 * not move (owner, 13 Oct and 2 Dec 2026), so a refactor of their styles has
 * to prove it changed nothing on screen. */
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { tradingHourMs } from './demo-clock.mjs';
import { openServiceFloat } from './surface-matrix-credit-lib.mjs';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const DAY = '2026-12-02';   // a Wednesday: the demo's daily content is fixed with it
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export const VIEWPORTS = {
  desktop: { width: 1440, height: 900, deviceScaleFactor: 1, isMobile: false, hasTouch: false },
  phone: { width: 390, height: 844, deviceScaleFactor: 1, isMobile: true, hasTouch: true },
};
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.cjs': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.woff': 'font/woff', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.avif': 'image/avif', '.ico': 'image/x-icon', '.webmanifest': 'application/manifest+json', '.txt': 'text/plain' };

export function chromium() {
  let puppeteer;
  try { puppeteer = createRequire(path.join(ROOT, 'app/package.json'))('puppeteer-core'); } catch { return null; }
  const bin = process.env.KIWI_CHROMIUM_BIN || process.env.CHROME_BIN || ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/Applications/Chromium.app/Contents/MacOS/Chromium', '/usr/bin/chromium', '/usr/bin/google-chrome'].find((p) => fs.existsSync(p));
  return bin ? { puppeteer, bin } : null;
}

/* A static server over `root` (a checkout). Directories serve index.html. */
export async function serve(root) {
  const server = http.createServer((rq, res) => {
    const u = new URL(rq.url, 'http://local');
    if (u.pathname.startsWith('/api/') || u.pathname.startsWith('/auth/')) {
      res.writeHead(503, { 'Content-Type': 'application/json' }); res.end('{"error":"offline"}'); return;
    }
    let p = path.resolve(root, '.' + decodeURIComponent(u.pathname));
    if (p !== root && !p.startsWith(root + path.sep)) { res.writeHead(403); res.end(); return; }
    try { if (fs.statSync(p).isDirectory()) p = path.join(p, 'index.html'); } catch (_) {}
    fs.readFile(p, (err, data) => {
      res.writeHead(err ? 404 : 200, { 'Content-Type': MIME[path.extname(p)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
      res.end(err ? '' : data);
    });
  });
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); });
  return { base: `http://127.0.0.1:${server.address().port}`, close: () => server.close() };
}

export async function launch() {
  const c = chromium();
  if (!c) return null;
  return c.puppeteer.launch({ executablePath: c.bin, headless: true, args: ['--no-sandbox', '--disable-gpu', '--font-render-hinting=none', '--hide-scrollbars', '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1'] });
}

/* ── The screens ─────────────────────────────────────────────────────────
 * `path` is opened on the server; `storage` is written before any script
 * runs; `ready(page)` drives the page to the screen; `dark` names how the
 * surface stores its theme. `viewports` defaults to both. */
const dashDark = { kiwiTheme: 'dark', kiwiDashTheme: 'dark' };
const tillDark = { kiwiCaisseTheme: 'dark', kiwiTheme: 'dark' };

async function dashboardHome(page) {
  await page.waitForFunction(() => document.readyState === 'complete', { timeout: 30000 });
  await sleep(1200);
  await page.evaluate(() => {
    const b = [...document.querySelectorAll('button,a')].find((x) => /Explorer la d|Explore the d|استكشف/.test(x.textContent));
    if (b) b.click();
  });
  await page.keyboard.press('Escape');
  await page.waitForSelector('[data-nav="transactions"]', { timeout: 30000 });
  await sleep(1200);
}
const dashboardAt = (nav) => async (page) => {
  await dashboardHome(page);
  await page.evaluate((id) => {
    const a = document.querySelector('[data-nav="' + id + '"]');
    if (!a) throw new Error('missing sidebar destination ' + id);
    a.click();
  }, nav);
  await page.waitForFunction((id) => window.Kiwi && window.Kiwi.activePage === id, { timeout: 15000 }, nav);
  await sleep(1200);
  /* mobile-nav.js tags the phone transactions table (so it draws as cards)
     only when a child of <body> mounts, such as a toast. Mount one empty node
     so the screen does not depend on whether a toast happened to fire. */
  await page.evaluate(() => new Promise((r) => {
    const n = document.createElement('div'); n.setAttribute('data-css-screens', ''); document.body.append(n);
    requestAnimationFrame(() => { n.remove(); requestAnimationFrame(() => requestAnimationFrame(r)); });
  }));
};

const tillTrade = (id) => async (page) => {
  await page.waitForFunction(() => window.KiwiPosDispatch, { timeout: 30000 });
  await sleep(500);
  await page.evaluate((v) => window.KiwiPosDispatch.unlockById(v), id);
  await page.waitForSelector(`#pos-${id}.is-on`, { visible: true, timeout: 20000 });
  await page.waitForFunction(() => !document.querySelector('.kiwi-greet.is-visible'), { timeout: 8000 }).catch(() => {});
  await sleep(1200);
};

/* The demo floor accepts any code: a random one per run, typed on the keys
   like a waiter would. It is no credential, and no code is ever stored here. */
async function serveurFloor(page) {
  await page.waitForSelector('#screen-pin.is-active #pin-keypad', { visible: true, timeout: 15000 });
  for (let i = 0; i < 4; i++) { await page.click('#pin-keypad [data-key="' + (1 + Math.floor(Math.random() * 9)) + '"]'); await sleep(60); }
  await page.waitForSelector('#screen-clockin.is-active #attendance-code', { visible: true, timeout: 8000 });
  await page.type('#attendance-code', String(100000 + Math.floor(Math.random() * 899999)));
  await page.waitForFunction(() => !document.querySelector('#ci-button').disabled, { timeout: 5000 });
  await page.click('#ci-button');
  await page.waitForSelector('#screen-main.is-active:not(.is-pre-hidden)', { visible: true, timeout: 10000 });
  await page.waitForFunction(() => !document.querySelector('.greeting-flash, .sv-greeting'), { timeout: 8000 }).catch(() => {});
  await sleep(4500);
}

async function tillRestaurant(page) {
  await openServiceFloat(page, 300);
  await page.waitForSelector('.view.is-active', { visible: true, timeout: 20000 });
  await sleep(1500);
}

async function siteReady(page) {
  await page.evaluate(() => Promise.race([document.fonts.ready, new Promise((r) => setTimeout(r, 3000))]));
  await sleep(800);
}

export const SCREENS = [
  { id: 'dash-home', path: '/dashboard.html', dark: dashDark, ready: dashboardHome },
  { id: 'dash-transactions', path: '/dashboard.html', dark: dashDark, ready: dashboardAt('transactions') },
  { id: 'dash-stock', path: '/dashboard.html', dark: dashDark, ready: dashboardAt('stock') },
  { id: 'dash-tables', path: '/dashboard.html', dark: dashDark, ready: dashboardAt('tables'), viewports: ['desktop'] },
  { id: 'dash-reservations', path: '/dashboard.html', dark: dashDark, ready: dashboardAt('reservations') },
  { id: 'dash-payroll', path: '/dashboard.html', dark: dashDark, ready: dashboardAt('payroll') },
  { id: 'dash-rapport', path: '/dashboard.html', dark: dashDark, ready: dashboardAt('rapport') },
  { id: 'till-picker', path: '/kiwi-caisse.html?demo', dark: tillDark, ready: async () => { await sleep(2500); } },
  { id: 'till-boutique', path: '/kiwi-caisse.html?demo', dark: tillDark, kitDown: true, ready: tillTrade('boutique') },
  { id: 'till-maison', path: '/kiwi-caisse.html?demo', dark: tillDark, kitDown: true, ready: tillTrade('maison') },
  { id: 'till-boutique-2027', path: '/kiwi-caisse.html?demo&skin=2027', storage: { 'kiwiSkin2027:till': '1' }, dark: tillDark, ready: tillTrade('boutique') },
  { id: 'till-maison-2027', path: '/kiwi-caisse.html?demo&skin=2027', storage: { 'kiwiSkin2027:till': '1' }, dark: tillDark, ready: tillTrade('maison') },
  { id: 'till-epicerie-2027', path: '/kiwi-caisse.html?demo&skin=2027', storage: { 'kiwiSkin2027:till': '1' }, dark: tillDark, ready: tillTrade('epicerie') },
  { id: 'till-restaurant', path: '/kiwi-caisse.html?demo', dark: tillDark, ready: tillRestaurant },
  { id: 'serveur-floor', path: '/kiwi-serveur.html?demo=1', dark: { kiwiTheme: 'dark' }, ready: serveurFloor },
  { id: 'serveur-pin', path: '/kiwi-serveur.html?demo=1', dark: { kiwiTheme: 'dark' }, ready: async (page) => { await page.waitForSelector('#screen-pin.is-active', { visible: true, timeout: 15000 }); await sleep(800); } },
  { id: 'site-home', path: '/fr/', dark: null, ready: siteReady },
  { id: 'site-home-ar', path: '/ar/', dark: null, ready: siteReady },
  { id: 'site-restaurant', path: '/fr/caisse-restaurant/', dark: null, ready: siteReady },
  { id: 'site-features', path: '/fr/fonctionnalites/', dark: null, ready: siteReady },
  { id: 'orderpro', path: '/OrderPro.html?s=demo', dark: null, ready: async (page) => { await page.waitForSelector('#screen-mode.is-active', { visible: true, timeout: 15000 }); await sleep(3500); } },   // the « Bonjour » splash leaves first
];

/* Every (screen, theme, viewport) cell, in a stable order. */
export function cells(filter = null) {
  const out = [];
  for (const s of SCREENS) for (const theme of s.dark ? ['light', 'dark'] : ['light']) for (const vp of s.viewports || ['desktop', 'phone']) {
    const key = `${s.id}-${theme}-${vp}`;
    if (!filter || filter.test(key)) out.push({ screen: s, theme, viewport: vp, key });
  }
  return out;
}

/* 15:00 on DAY, from the page's first script; then a thousandth of real time
   passes (a timer loop that waits on Date still ends, a count-up does not
   wander). */
async function freezeClock(page) {
  const t0 = tradingHourMs(15, new Date(DAY + 'T12:00:00'));
  await page.evaluateOnNewDocument((start) => {
    const RealDate = Date, perf = performance;
    const now = () => start + Math.floor(perf.now() / 1000);
    function FakeDate(...args) {
      if (!new.target) return new RealDate(now()).toString();
      return args.length ? new RealDate(...args) : new RealDate(now());
    }
    FakeDate.prototype = RealDate.prototype;
    FakeDate.now = now;
    FakeDate.UTC = RealDate.UTC;
    FakeDate.parse = RealDate.parse;
    Object.defineProperty(FakeDate, 'name', { value: 'Date' });
    globalThis.Date = FakeDate;
  }, t0);
}

/* The dashboard, the tills and OrderPro ask Google for their fonts, and nothing
   leaves the machine here: the text then took whatever « Inter Tight » that Mac
   had installed, so the same commit painted differently on two Macs. The request
   is answered with the files the site serves itself (assets/fonts/). JetBrains
   Mono is not among them: Menlo, on every Mac, stands in. */
function webFonts(base) {
  const faces = (fs.readFileSync(path.join(ROOT, 'assets/site/site.css'), 'utf8').match(/@font-face\s*\{[^}]+\}/g) || []).filter((f) => /\/fonts\//.test(f));
  if (!faces.some((f) => /Inter Tight/.test(f))) throw new Error('css-screens: no Inter Tight face in assets/site/site.css');
  return faces.join('\n').replace(/url\((["']?)\.\.\/fonts\//g, `url($1${base}/assets/fonts/`)
    + "\n@font-face { font-family: 'JetBrains Mono'; src: local('Menlo'), local('Menlo-Regular'); font-weight: 100 900; }";
}

/* Opens one cell in a fresh browser context on `base`. */
export async function openCell(browser, base, { screen, theme, viewport }) {
  const ctx = await browser.createBrowserContext();
  const page = await ctx.newPage();
  page.__errors = [];
  page.on('pageerror', (e) => page.__errors.push(String(e && e.message || e)));
  await freezeClock(page);
  await page.setViewport(VIEWPORTS[viewport]);
  await page.setBypassServiceWorker(true);
  await page.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }, { name: 'prefers-color-scheme', value: theme }]);
  await page.setRequestInterception(true);
  page.on('request', (r) => {
    const u = r.url();
    if (screen.kitDown && u.startsWith(base + '/assets/kit/')) return r.abort();
    if (u.startsWith('https://fonts.googleapis.com/css')) return r.respond({ status: 200, contentType: 'text/css; charset=utf-8', headers: { 'access-control-allow-origin': '*' }, body: webFonts(base) });
    return u.startsWith(base + '/') || u.startsWith('data:') || u.startsWith('blob:') ? r.continue() : r.abort();
  });
  const storage = { kiwiLang: 'fr', kiwiCaisseLang: 'fr', kiwiSkipOnboard: '1', 'kiwiSkin2027:dashboard': '1', ...(screen.storage || {}), ...(theme === 'dark' ? screen.dark || {} : {}) };
  await page.evaluateOnNewDocument((extra) => {
    /* Same seed every run: a screen drawn from Math.random() stays put. */
    let s = 0x2f6b9d1;
    Math.random = () => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return ((s >>> 0) % 1e9) / 1e9; };
    for (const [k, v] of Object.entries(extra)) localStorage.setItem(k, v);
    try { Object.defineProperty(navigator.serviceWorker, 'register', { value: () => new Promise(() => {}), configurable: true }); } catch (_) {}
  }, storage);
  await page.goto(base + screen.path, { waitUntil: 'load', timeout: 60000 });
  await screen.ready(page);
  await rest(page);
  return { ctx, page };
}

/* The resting frame: animations finished or held, caret hidden, scrolled home. */
export async function rest(page) {
  await page.evaluate(() => Promise.race([document.fonts.ready, new Promise((r) => setTimeout(r, 3000))]));
  await page.evaluate(() => {
    const st = document.createElement('style');
    st.setAttribute('data-css-screens', '');
    st.textContent = '*,*::before,*::after{caret-color:transparent}';
    document.head.appendChild(st);
    if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
    window.scrollTo(0, 0);
  });
  for (let i = 0; i < 3; i++) {
    await page.evaluate(() => {
      for (const a of document.getAnimations({ subtree: true })) {
        try {
          const t = a.effect && a.effect.getComputedTiming && a.effect.getComputedTiming();
          if (t && t.endTime === Infinity) { a.pause(); a.currentTime = 0; } else a.finish();
        } catch (_) {}
      }
    });
    await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
    await sleep(250);
  }
}
