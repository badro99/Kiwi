#!/usr/bin/env node
/* close-hours-browser-test · « Fermer quand même ? » during the opening hours.
 *
 *   node tools/close-hours-browser-test.mjs
 *
 * Owner, 28 Nov 2026: closing the till during the business hours set in the
 * dashboard (KiwiHours) asks « Fermer quand même ? ». Yes closes at once; no
 * is only a reminder and the service goes on. Outside the hours, or with no
 * hours set, the close goes straight through: a reminder, never a lock.
 *
 * Boutique and Maison, paired (real) tills, APIs offline, real clicks:
 *   1. hours open now · Fermer la caisse → the question, with the closing time;
 *      « Continuer le service » → nothing closed, the shift is still open;
 *   2. again · « Fermer quand même » → the till closes (Z sheet);
 *   3. hours closed now · Fermer la caisse → closes without asking.
 * The restaurant till (caisse-app.js) loads the same module; its wiring and the
 * module stamp in every caller are checked statically below. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { suite } from './browser-trace.mjs';
import { openFloat, moreAct } from './surface-matrix-credit-lib.mjs';
import retailSource from './pos-retail-test-source.cjs';   /* the till's register day lives in pos-<till>/register.js: read it back in place */

const root = process.env.KIWI_ROOT || path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (f) => retailSource.inlineRegister(fs.readFileSync(path.join(root, f), 'utf8'));
let checks = 0;
const check = (yes, msg, why) => { assert.ok(yes, why ? msg + ' · ' + why : msg); checks++; console.log('  ✓ ' + msg); };

/* — static: every caller loads the module at the stamp the service worker precaches — */
const sw = read('kiwi-sw.js').match(/\/assets\/close-hours\.js\?v=(\d+)/);
check(!!sw, 'kiwi-sw.js precaches close-hours.js');
for (const f of ['assets/pos-boutique.js', 'assets/pos-maison.js', 'assets/caisse-app.js']) {
  const m = read(f).match(/import\('\.\/close-hours\.js\?v=(\d+)'\)/);
  check(m && m[1] === sw[1], `${f} imports close-hours.js at the precached stamp`, m && m[1]);
}
const app = read('assets/caisse-app.js');
check(/closeInHours\(\{ go, stay: \(\) => \$\('#cloture-modal'\)\.classList\.remove\('is-open'\) \}\), go\)/.test(app) && /const go = \(\) => requireTillOperator\('Fermeture de caisse', closeRegister\)/.test(app),
  'restaurant: the question comes before the operator code, and a failed import still closes');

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
const S = suite('close-hours', { browser });
const TILLS = [{ id: 'boutique', p: 'bq' }, { id: 'maison', p: 'mz' }];
const clickable = (page, sel) => page.waitForFunction((q) => { const b = document.querySelector(q); if (!b) return false; b.scrollIntoView({ block: 'center' }); const r = b.getBoundingClientRect();
  const at = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2); return !!at && b.contains(at); }, { timeout: 15000, polling: 200 }, sel);
const click = async (page, sel) => { await clickable(page, sel); await page.click(sel); await sleep(300); };

try {
  for (const T of TILLS) await S.run(T.id + ' · during opening hours the close asks first; outside it closes', async (t) => {
    const shop = { merchant: 'close-hours-' + T.id, type: T.id, name: 'Close Hours', location: 'Rabat' };
    const ctx = await browser.createBrowserContext(); t.defer(() => ctx.close());
    const page = t.watch(await ctx.newPage());
    await page.setViewport({ width: 1180, height: 860 });
    await page.setBypassServiceWorker(true);
    await page.setRequestInterception(true);
    page.on('request', (r) => {
      const u = r.url();
      if (!u.startsWith(base)) return u.startsWith('data:') ? r.continue() : r.abort();
      if (new URL(u).pathname.startsWith('/api/')) return r.respond({ status: 503, contentType: 'application/json', body: '{"error":"offline"}' });
      return r.continue();
    });
    await page.evaluateOnNewDocument(() => { try { Object.defineProperty(navigator.serviceWorker, 'register', { value: () => new Promise(() => {}), configurable: true }); } catch (_) {} window.print = () => {}; });
    const openShift = async () => {
      await page.waitForFunction(() => window.KiwiPosDispatch && window.KiwiHours, { timeout: 30000 });
      await page.evaluate((id) => window.KiwiPosDispatch.unlockById(id), T.id);
      await openFloat(page, 500);   // the till counts its drawer on the 2027 kit
      await sleep(900);
    };
    /* Every day open from `a` to `b` minutes around now (the same window each day). */
    const setHours = (a, b) => page.evaluate((a, b) => {
      /* the hours are the shop's wall clock (Casablanca), not this machine's:
         KiwiHours.wall() shifts an instant so its local getters read that clock */
      const hm = (ms) => { const d = new Date(window.KiwiHours.wall(ms)); return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0'); };
      const now = Date.now(), from = hm(now + a * 60000), to = hm(now + b * 60000);
      const week = {}; ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'].forEach((d) => { week[d] = { open: true, periods: [{ from, to }] }; });
      window.KiwiHours.set({ v: 1, week, exceptions: [], overrides: [] });
      const st = window.KiwiHours.statusAt(now);
      return { open: st.open, to };
    }, a, b);
    const toClose = async () => {
      await moreAct(page, `#${T.p}-close-day`); await sleep(300);   // Fin de service lives in the 2027 drawer
      await page.waitForSelector(`#${T.p}-cloture.is-open #bqclo-count`, { timeout: 15000 });
      await page.$eval('#bqclo-count', (e) => { e.value = '500'; e.dispatchEvent(new Event('input', { bubbles: true })); });
      await page.click('#bqclo-close');
      await sleep(700);
    };
    const shift = () => page.evaluate(() => localStorage.getItem('kiwi:bqShift'));

    t.step('a paired till, shift opened, hours: open from an hour ago to an hour from now');
    await page.goto(base + '/kiwi-caisse.html?__blank', { waitUntil: 'domcontentloaded' });
    await page.evaluate((v) => { localStorage.clear(); localStorage.setItem('kiwiPaired', '1'); localStorage.setItem('kiwiLiveMerchant', v.merchant);
      localStorage.setItem('kiwiPairedVenue', JSON.stringify(v)); }, shop);
    // coverage: surface=caisse-boutique locale=fr viewport=desktop
    await page.goto(base + '/kiwi-caisse.html', { waitUntil: 'load' });
    await openShift();
    const before = await shift();
    check(!!before, 'the shift is open');
    const h = await setHours(-60, 60);
    check(h.open, `the shop is open now by its hours (until ${h.to})`);

    t.step('Fermer la caisse during the hours');
    await toClose();
    check(!!(await page.$('#kiwi-close-hours.is-open')), 'the till asks before closing');
    const q = (await page.$eval('#kiwi-close-hours', (e) => e.innerText.replace(/\s+/g, ' '))).replace(/[  ]/g, ' ');
    check(/Fermer quand même \?/.test(q) && q.includes("ouvert jusqu'à " + h.to) && /Continuer le service/.test(q), 'it says « Fermer quand même ? » with the closing time from the hours', q);
    await click(page, '[data-close-hours="stay"]');
    check(!(await page.$('#kiwi-close-hours')) && !(await page.$(`#${T.p}-cloture.is-open`)), '« Continuer le service » is only a reminder: the question and the closing sheet are gone');
    check((await shift()) === before && !(await page.$(`#${T.p}-zsheet.is-open`)), 'nothing was closed: same shift, no Z');

    t.step('again, « Fermer quand même »');
    await toClose();
    await click(page, '[data-close-hours="go"]');
    await page.waitForSelector(`#${T.p}-zsheet.is-open`, { timeout: 15000 });
    check(!(await shift()), '« Fermer quand même » closes the till at once');
    await click(page, '#bqzs-skip');
    await page.waitForNavigation({ waitUntil: 'load', timeout: 20000 });

    t.step('outside the hours, the close does not ask');
    await openShift();
    const h2 = await setHours(120, 180);
    check(!h2.open, 'the shop is closed now by its hours');
    await toClose();
    check(!(await page.$('#kiwi-close-hours')), 'no question outside the opening hours');
    await page.waitForSelector(`#${T.p}-zsheet.is-open`, { timeout: 15000 });
    check(!(await shift()), 'the till closes straight away');
  });
} finally { await S.finish(); await browser.close(); server.close(); }
console.log(`✓ close-hours-browser · ${checks} checks`);
