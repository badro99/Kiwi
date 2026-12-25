#!/usr/bin/env node
/* Kiwi · stock-shop-browser-test — a clothes shop's Stock page (live check,
 * 24 Dec 2026): a restaurant button (« Mark 86 »), the raw word _uncat, and
 * « 0 to reorder » where Inventaire counted three.
 *
 *   node tools/stock-shop-browser-test.mjs
 *
 * The real dashboard on the local stack. Synthetic products only. */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import net from 'node:net';
import crypto from 'node:crypto';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { suite, InfraError } from './browser-trace.mjs';
import { walkSetupStudio } from './setup-studio-steps.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let puppeteer;
try { puppeteer = createRequire(path.join(ROOT, 'app/package.json'))('puppeteer-core'); }
catch { console.log('○ skip: puppeteer-core unavailable — browser assertions not executed'); process.exit(process.env.CI ? 1 : 0); }
const bin = process.env.KIWI_CHROMIUM_BIN || ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/chromium', '/usr/bin/google-chrome'].find(fs.existsSync);
if (!bin) { console.log('○ skip: Chromium unavailable — browser assertions not executed'); process.exit(process.env.CI ? 1 : 0); }

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function freePort() {
  return new Promise((resolve, reject) => {
    const s = net.createServer();
    s.once('error', reject);
    s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => resolve(p)); });
  });
}
async function startStack() {
  const port = await freePort();
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kiwi-stock-shop-'));
  const dbFile = path.join(dir, 'd1.sqlite');
  const child = spawn(process.execPath, ['--no-warnings', path.join(ROOT, 'tools/kiwi-local-stack.mjs'), '--reset'], {
    cwd: ROOT, env: { ...process.env, KIWI_STACK_PORT: String(port), KIWI_STACK_DB: dbFile }, stdio: ['ignore', 'pipe', 'pipe'],
  });
  const errors = [];
  child.stderr.on('data', (d) => errors.push(String(d)));
  await new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new InfraError('local stack did not start in 30 s')), 30000);
    child.stdout.on('data', (d) => { if (/Kiwi local stack/.test(String(d))) { clearTimeout(t); resolve(); } });
    child.on('exit', (code) => { clearTimeout(t); reject(new InfraError('local stack exited ' + code + ': ' + errors.join('').slice(-400))); });
  });
  const db = new DatabaseSync(dbFile, { timeout: 10000 });
  return {
    base: `http://localhost:${port}`, db,
    stop() { try { db.close(); } catch (_) {} child.kill('SIGTERM'); try { fs.rmSync(dir, { recursive: true, force: true }); } catch (_) {} },
  };
}

const stack = await startStack();
const browser = await puppeteer.launch({ executablePath: bin, headless: true, args: ['--no-first-run', '--disable-dev-shm-usage'] });
const S = suite('stock-shop', { browser });

/* A signed-up store of one trade, its dashboard open, every /api read slowable. */
async function open(t, type, label) {
  const ctx = await browser.createBrowserContext();
  t.defer(() => ctx.close());
  const page = t.watch(await ctx.newPage());
  await page.setViewport({ width: 1280, height: 850 });
  const code = String(1000 + crypto.randomInt(9000));
  await page.setBypassServiceWorker(true);
  await page.emulateTimezone('Africa/Casablanca');
  page.on('dialog', (d) => d.dismiss().catch(() => {}));
  await page.evaluateOnNewDocument(() => {
    try { localStorage.setItem('kiwiDemos', '0'); localStorage.setItem('kiwiLang', 'fr'); } catch (_) {}
    try { Object.defineProperty(navigator.serviceWorker, 'register', { value: () => new Promise(() => {}), configurable: true }); } catch (_) {}
  });
  page.setDefaultTimeout(20000);
  page.setDefaultNavigationTimeout(60000);
  // coverage: surface=onboarding locale=fr viewport=desktop
  await page.goto(stack.base + '/mentions-legales.html', { waitUntil: 'domcontentloaded' });
  const status = await page.evaluate(async (b) => (await fetch('/auth/signup', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(b) })).status,
    { email: label + '@example.test', password: 'local-' + crypto.randomBytes(9).toString('base64url'), name: 'Test ' + label, business: 'TEST KIWI ' + label, phone: '06 12 34 56 78' });
  assert.equal(status, 200, 'signup');
  // coverage: surface=dashboard locale=fr viewport=desktop
  await page.goto(stack.base + '/dashboard.html', { waitUntil: 'domcontentloaded' });
  await walkSetupStudio(page, { business: 'TEST KIWI ' + label, type, code });
  await page.waitForFunction(() => !!localStorage.getItem('kiwiLiveMerchant') && localStorage.getItem('kiwiOnboarded') === '1', { timeout: 30000 });
  const slug = await page.evaluate(() => localStorage.getItem('kiwiLiveMerchant'));
  assert.ok(stack.db.prepare("UPDATE merchant_config SET status = 'active', plan = 'pro' WHERE merchant = ?").run(slug).changes, 'store activated');
  await sleep(3000);
  const slow = { ms: 0, reads: [] };
  await page.setRequestInterception(true);
  page.on('request', async (rq) => {
    if (/\/api\/reports\?/.test(rq.url())) slow.reads.push(new URL(rq.url()).searchParams);
    if (slow.ms && /\/api\//.test(rq.url())) await sleep(slow.ms);
    rq.continue().catch(() => {});
  });
  return { page, slow, slug, code };
}
const go = (page, name) => page.evaluate((n) => {
  if (n === 'help') window.KiwiHelp.open();
  else if (n.startsWith('pressing-')) document.querySelector(`[data-nav="${n}"]`).click();
  else window.Kiwi.handlers[n]();
}, name);
const where = (page) => page.evaluate(() => window.Kiwi.activePage);

async function leaveWhileLoading(t, page, slow, name, key) {
  await go(page, 'nav-accueil');
  await sleep(700);
  slow.ms = 1800;
  await go(page, name);
  await sleep(70);
  await go(page, 'nav-equipe');
  await sleep(4500);
  slow.ms = 0;
  assert.equal(await where(page), 'equipe', key + ': left for Équipe, the screen stays there');
}

await S.run('a clothes shop: Stock and Inventaire agree, no restaurant words', async (t) => {
  const { page } = await open(t, 'boutique', 'stock-shop');
  await go(page, 'nav-inventory');
  await page.waitForFunction(() => window.Kiwi.activePage === 'inventory' && !!window.KiwiBoutiqueCatalog);
  await sleep(1500);
  await page.evaluate(() => {
    const C = window.KiwiBoutiqueCatalog;
    /* name, pieces, own alert level (0 = none, the shop default of 5 applies) */
    [['Out A', 0, 0], ['Out B', 0, 0], ['Low default', 5, 0], ['Fine default', 6, 0], ['Low own', 8, 10], ['At own', 3, 3], ['Fine own', 4, 2]]
      .forEach(([name, stock, reorderLevel]) => {
        const p = C.addProduct({ name, priceMAD: 100, reorderLevel });
        C.addVariant({ productId: p.id, color: 'noir', size: 'M', stock });
      });
  });
  const numbers = (el) => (el.textContent.match(/\d+/g) || []).map(Number);
  t.step('Inventaire');
  await go(page, 'nav-accueil');
  await go(page, 'nav-inventory');
  await page.waitForSelector('[data-action="bqx-low"]');
  await sleep(800);
  const inventory = await page.$eval('[data-action="bqx-low"] .v', (e) => Number(e.textContent.trim()));
  assert.equal(inventory, 5, 'two out, three at or under their alert level');
  await page.click('[data-action="bqx-low"]');
  await sleep(800);
  const listed = await page.evaluate(() => [...document.querySelectorAll('.bqx-stag.low, .bqx-stag.out')].length);
  assert.equal(listed, inventory, 'the filtered list shows the same articles, each marked');

  t.step('Stock');
  await go(page, 'nav-stock');
  await page.waitForFunction(() => window.Kiwi.activePage === 'stock');
  await sleep(1500);
  const overview = await page.evaluate(() => document.body.innerText);
  assert.ok(overview.includes('2 en rupture · 3 à recommander'), 'Stock counts what Inventaire counts: ' + (overview.match(/.*rupture.*/g) || [overview.slice(-600)]).join(' | '));
  const words = async (what) => {
    const seen = await page.evaluate(() => document.body.innerText);
    assert.doesNotMatch(seen, /_uncat/, what + ': no raw word');
    assert.equal(await page.evaluate(() => document.querySelectorAll('[data-action="stock-mark-86"], [data-stock-mark-86]').length), 0, what + ': no restaurant button');
  };
  await words('overview');
  await page.click('[data-action="stock-tab"][data-tab="items"]');
  await sleep(1000);
  assert.match(await page.evaluate(() => document.body.innerText), /Sans catégorie/);
  await words('articles');
  await page.click('[data-action="stock-item-detail"]');
  await sleep(1000);
  await words('one article');
});

stack.stop();
await S.finish();
