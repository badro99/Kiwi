#!/usr/bin/env node
/* Kiwi · page-stays-left-browser-test — a dashboard page you have left never
 * takes the screen back (live check, 24 Dec 2026: Reports and Expenses jumped
 * back over the page you had gone to once their data arrived).
 *
 *   node tools/page-stays-left-browser-test.mjs
 *
 * The real dashboard on the local stack. Every /api read is slowed; each page
 * is opened, left for Équipe 70 ms later, and watched past its answer. Then:
 * the subscriptions that repaint a page (a sale, a pressing-orders change) do
 * not reopen it once it is left, and a page that stays on screen still paints
 * what arrived. Synthetic data only. */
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
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kiwi-page-left-'));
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
const S = suite('page-stays-left', { browser });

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

await S.run('a restaurant: pages left while loading stay left', async (t) => {
  const { page, slow } = await open(t, 'restaurant', 'left-resto');
  for (const [name, key] of [['nav-reports', 'reports'], ['nav-expenses', 'expenses'], ['nav-returns', 'returns'], ['nav-credit', 'credit'],
    ['nav-cheques', 'cheques'], ['nav-pricelists', 'pricelists'],
    ['customer-retention', 'retention'], ['help', 'account-help'], ['nav-sold', 'sold'], ['settings', 'settings']]) {
    t.step('leave ' + key + ' while it loads, the first time');
    await leaveWhileLoading(t, page, slow, name, key);
    t.step('leave ' + key + ' while it loads, once its module is there');
    await leaveWhileLoading(t, page, slow, name, key);
  }

  t.step('a sale arrives after Vendus was left');
  await go(page, 'nav-sold');
  await sleep(800);
  await go(page, 'nav-equipe');
  await page.evaluate(() => window.KiwiSales.add(window.KiwiVenue.getVenue(), { amount: 12, method: 'cash', ts: Date.now() }));
  await sleep(1200);
  assert.equal(await where(page), 'equipe', 'sold: a new sale does not reopen it');

  t.step('pages that stay on screen still paint what arrives');
  for (const [name, ready] of [['nav-reports', '.rp-page .rp-tabs'], ['nav-expenses', '.dash-genpage .xp'], ['nav-credit', '.dash-genpage [data-action="credit-term-save"]'],
    ['nav-cheques', '.dash-genpage .cq-wrap, .dash-genpage [data-action="nav-cheques"]'], ['nav-pricelists', '.dash-genpage [data-action="pl-new"], .dash-genpage .kx-empty h3']]) {
    await go(page, 'nav-accueil');
    slow.ms = 900;
    await go(page, name);
    await page.waitForFunction((sel) => !!document.querySelector(sel) && !document.querySelector('.dash-genpage .rp-skel, .dash-genpage [aria-busy="true"]'), { timeout: 30000 }, ready);
    slow.ms = 0;
  }
});

await S.run('a pressing: an orders change does not reopen a page that was left', async (t) => {
  const { page } = await open(t, 'pressing', 'left-pressing');
  await page.waitForSelector('[data-nav="pressing-orders"]', { timeout: 30000 });
  await go(page, 'pressing-orders');
  await page.waitForFunction(() => window.Kiwi.activePage === 'pressing-orders');
  await go(page, 'nav-equipe');
  await page.evaluate(() => window.dispatchEvent(new StorageEvent('storage', { key: 'kiwi:pressing-ops:v1:test' })));
  await sleep(800);
  assert.equal(await where(page), 'equipe');
});

await S.run('two shops: Reports, its CSV and its print follow the shop switched to', async (t) => {
  const { page, slow, slug, code } = await open(t, 'restaurant', 'two-shops');
  const second = slug + '-deux';
  t.step('the account gets a second shop');
  assert.ok(stack.db.prepare("INSERT INTO merchant_config (merchant, name, type, status, account_id, features, plan, updated_ts) SELECT ?, 'TEST KIWI Deux', type, 'active', account_id, features, plan, updated_ts FROM merchant_config WHERE merchant = ?").run(second, slug).changes);
  await page.evaluate(() => { localStorage.removeItem('kiwiCustomVenues'); localStorage.removeItem('kiwiVenue'); });
  // coverage: surface=dashboard locale=fr viewport=desktop
  await page.goto(stack.base + '/dashboard.html', { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('[data-kiwi-pin-input]', { timeout: 30000 });
  await sleep(1000);
  await page.evaluate(() => document.querySelector('[data-kiwi-pin-input]').focus());
  for (const d of code) { await page.keyboard.press(d); await sleep(120); }
  await page.waitForFunction((b) => (localStorage.getItem('kiwiCustomVenues') || '').includes(b), { timeout: 30000 }, second);
  await sleep(2500);
  const switchTo = (sl) => page.evaluate((x) => {
    const v = JSON.parse(localStorage.getItem('kiwiCustomVenues')).find((s) => s.slug === x);
    window.KiwiVenue.setVenue(v.id);
  }, sl);
  const reportsShow = async (sl, what) => {
    for (let i = 0; i < 60 && slow.reads.at(-1)?.get('site') !== sl; i++) await sleep(200);
    const last = slow.reads.at(-1);
    assert.equal(last && last.get('site'), sl, what + ': the report read is for that shop (' + slow.reads.length + ' reads, ' + (await page.evaluate(() => window.Kiwi.activePage + ' ' + (document.querySelector('.genpage-head') || {}).textContent)) + ')');
    assert.equal(last.get('merchant'), sl, what);
  };
  const csv = async (sl, what) => {
    await page.waitForFunction(() => !document.querySelector('[data-action="rp-csv"]').disabled);
    const n = slow.reads.length;
    await page.click('[data-action="rp-csv"]');
    await sleep(1200);
    const read = slow.reads.slice(n).find((r) => r.get('format') === 'csv');
    assert.equal(read && read.get('site'), sl, what + ': the CSV is for that shop');
  };

  await switchTo(slug);
  await sleep(1000);
  await go(page, 'nav-reports');
  await reportsShow(slug, 'first shop');

  t.step('switch shop (the dashboard goes home), then reopen Reports');
  await switchTo(second);
  await sleep(1500);
  assert.equal(await where(page), 'accueil', 'a shop switch returns home');
  await go(page, 'nav-reports');
  await reportsShow(second, 'after the switch');
  await csv(second, 'after the switch');

  t.step('a location picked inside Reports stays until the shop is switched');
  await page.select('[data-rp-site]', 'all');
  await sleep(800);
  await go(page, 'nav-accueil');
  await go(page, 'nav-reports');
  await sleep(1200);
  assert.equal(slow.reads.at(-1).get('site'), 'all', 'the pick is kept');

  t.step('switch shop from another page, then reopen Reports');
  await go(page, 'nav-accueil');
  await switchTo(slug);
  await sleep(1500);
  await go(page, 'nav-reports');
  await reportsShow(slug, 'reopened');
  await csv(slug, 'reopened');
});

stack.stop();
await S.finish();
