#!/usr/bin/env node
/* Tableau de bord · « G » puis une lettre (assets/shortcuts-goto.js), dans le
 * vrai dashboard.html de démo, avec de vraies touches :
 *   · G T ouvre Transactions, G A revient à l'Accueil (le lien du menu reçoit
 *     la classe active) ;
 *   · la seconde touche appartient au G : G E ne lance pas l'export (E seul) ;
 *   · une touche tapée dans un champ ne navigue pas ;
 *   · la recherche ⌘K dit « ? Raccourcis » dans son pied ;
 *   · l'aide « ? » liste « Aller à » avec seulement ce qui répond ici, en FR et AR.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const root = process.env.KIWI_ROOT || path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(path.join(root, 'app/package.json'));
const puppeteer = require('puppeteer-core');
const bin = process.env.KIWI_CHROMIUM_BIN || ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/chromium', '/usr/bin/google-chrome'].find(fs.existsSync);
assert.ok(bin, 'Chromium required');

const mime = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.json': 'application/json', '.png': 'image/png' };
const server = http.createServer((req, res) => {
  const p = path.resolve(root, '.' + decodeURIComponent(new URL(req.url, 'http://local').pathname));
  if (!p.startsWith(root + path.sep)) { res.writeHead(403); res.end(); return; }
  fs.readFile(p, (err, data) => { res.writeHead(err ? 404 : 200, { 'Content-Type': mime[path.extname(p)] || 'application/octet-stream' }); res.end(err ? '' : data); });
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${server.address().port}`;
const browser = await puppeteer.launch({ executablePath: bin, headless: true, args: ['--no-sandbox'] });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let checks = 0;
const check = (yes, msg) => { assert.ok(yes, msg); checks++; console.log('  ✓ ' + msg); };

async function open(lang) {
  const ctx = await browser.createBrowserContext();
  const page = await ctx.newPage();
  const problems = [];
  page.on('pageerror', (e) => problems.push(e.message));
  page.on('dialog', async (d) => { problems.push('dialog: ' + d.message()); await d.dismiss(); });
  await page.setViewport({ width: 1366, height: 900 });
  await page.setBypassServiceWorker(true);
  await page.setRequestInterception(true);
  page.on('request', (r) => { const u = r.url(); return (u.startsWith(base) || u.startsWith('data:')) ? r.continue() : r.abort(); });
  await page.evaluateOnNewDocument((lang) => {
    try { if (navigator.serviceWorker) Object.defineProperty(navigator.serviceWorker, 'register', { value: () => new Promise(() => {}), configurable: true }); } catch (_) {}
    try { localStorage.setItem('kiwiLang', lang); } catch (_) {}
  }, lang);
  // coverage: surface=dashboard locale=fr viewport=desktop
  // coverage: surface=dashboard locale=ar viewport=desktop
  await page.goto(base + '/dashboard.html', { waitUntil: 'load' });
  await page.waitForFunction(() => document.readyState === 'complete', { timeout: 15000 });
  const explore = await page.waitForSelector('.kob-root [data-explore]', { visible: true, timeout: 15000 }).catch(() => null);
  if (explore) { await explore.click(); await sleep(900); }
  const skip = await page.waitForSelector('[data-kiwi-skip]', { visible: true, timeout: 15000 }).catch(() => null);
  if (skip) await skip.click();
  await page.waitForFunction(() => !!window.KiwiGoto, { timeout: 15000 });
  await sleep(800);
  return { ctx, page, problems };
}
const active = (page) => page.evaluate(() => { const a = [...document.querySelectorAll('.sidebar [data-nav].active')].find((x) => x.offsetParent !== null); return a ? a.getAttribute('data-nav') : ''; });
async function closeAll(page) { for (let i = 0; i < 3; i++) { await page.keyboard.press('Escape'); await sleep(250); } await page.mouse.click(700, 5); await sleep(300); }

try {
  const { ctx, page, problems } = await open('fr');
  const live = await page.evaluate(() => window.KiwiGoto.live());
  check(live.some(([k]) => k === 't') && live.some(([k]) => k === 'a'), 'Accueil and Transactions answer on the demo dashboard: ' + live.map((x) => x[0]).join(''));

  await page.keyboard.press('g'); await page.keyboard.press('t'); await sleep(1200);
  check(await active(page) === 'transactions', 'G then T opens Transactions with a real key press');
  await closeAll(page);
  await page.keyboard.press('g'); await page.keyboard.press('a'); await sleep(1200);
  check(await active(page) === 'accueil', 'G then A comes back to Accueil');

  /* G E : la seconde touche est mangée par le G, l'export (E seul) ne part pas */
  await page.evaluate(() => { window.__exp = 0; const h = window.Kiwi.handlers; const o = h.export; h.export = function () { window.__exp++; return o && o.apply(this, arguments); }; });
  await page.keyboard.press('g'); await page.keyboard.press('e'); await sleep(900);
  check(await page.evaluate(() => window.__exp) === 0, 'G then E never also fires the E export shortcut');
  await closeAll(page);

  /* une saisie dans un champ ne navigue pas */
  const before = await active(page);
  await page.evaluate(() => { const i = document.createElement('input'); i.id = 'gt-probe'; i.style.cssText = 'position:fixed;top:0;left:0;z-index:99999'; document.body.appendChild(i); });
  await page.click('#gt-probe'); await page.keyboard.type('gt'); await sleep(900);
  check(await active(page) === before && await page.$eval('#gt-probe', (i) => i.value) === 'gt', 'typing g then t in a field types, it does not navigate');
  await page.evaluate(() => document.getElementById('gt-probe').remove());

  /* ⌘K : le pied dit qu'une aide existe */
  await page.keyboard.down('Control'); await page.keyboard.press('k'); await page.keyboard.up('Control'); await sleep(600);
  const foot = await page.$eval('.kp-foot', (f) => f.innerText.replace(/\s+/g, ' ')).catch(() => '');
  check(/\?\s*Raccourcis/.test(foot), 'the search footer says « ? Raccourcis »: ' + foot);
  await closeAll(page);

  /* ? : la section « Aller à » */
  await page.keyboard.press('?'); await sleep(700);
  const sheet = await page.$eval('.kb-overlay', (o) => o.innerText.replace(/\s+/g, ' ')).catch(() => '');
  check(/Aller à/i.test(sheet) && /Transactions\s*G puis T/.test(sheet), 'the « ? » sheet lists « Aller à » with G puis T');
  check(!/Stock\s*G puis S/.test(sheet) || live.some(([k]) => k === 's'), 'the sheet lists only destinations that answer here');
  check(!problems.length, 'no page error: ' + problems.join(' | '));
  await ctx.close();

  const ar = await open('ar');
  await ar.page.keyboard.press('?'); await sleep(700);
  const arSheet = await ar.page.$eval('.kb-overlay', (o) => o.innerText.replace(/\s+/g, ' ')).catch(() => '');
  check(/انتقل إلى/.test(arSheet) && /ثم/.test(arSheet), 'Arabic: the sheet says انتقل إلى … ثم');
  await ar.ctx.close();
  console.log(`shortcuts-goto: ${checks} passed`);
} finally {
  await browser.close();
  server.close();
}
