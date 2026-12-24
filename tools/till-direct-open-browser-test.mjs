#!/usr/bin/env node
/* Kiwi · till-direct-open-browser-test — the till typed or bookmarked, with the
 * owner signed in, in a browser that was never paired (live check, 24 Dec 2026).
 *
 *   node tools/till-direct-open-browser-test.mjs
 *
 * The real product on the local stack (every Pages Function, D1 over sqlite, a
 * fresh database), one synthetic restaurant made through signup and the setup
 * studio. What this holds:
 *   · a refused pairing (401, the same path as offline or 423) never leaves the
 *     till unlocked: a covering card with « Réessayer », nothing written;
 *   · « Réessayer » then pairs from the account exactly as « Ouvrir la caisse »
 *     does: the staff code, then the shop's dishes and floor plan;
 *   · a service opened while the till had no shop is saved again under the shop
 *     it is paired to (live hand-off and plain reload);
 *   · a service that carries another shop's sale is set aside, never reopened;
 *   · a shop with no staff code opens straight away.
 * Synthetic data only; the staff code is random per run and never printed. */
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
import { waitCodePad, typeCode, codePadShowing } from './till-code-pad.mjs';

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
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kiwi-direct-till-'));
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
const S = suite('till-direct-open', { browser });
const raw = String(1000 + crypto.randomInt(9000));
const owner = { email: 'direct-till@example.test', password: 'local-' + crypto.randomBytes(9).toString('base64url') };

const api = (page, method, url, body) => page.evaluate(async (m, u, b) => {
  const r = await fetch(u, { method: m, credentials: 'same-origin', headers: b ? { 'content-type': 'application/json' } : {}, body: b ? JSON.stringify(b) : undefined });
  let j = null; try { j = await r.json(); } catch (_) {}
  return { status: r.status, body: j };
}, method, url, body || null);

/* What the counter can see: covered or open, paired to whom, which pad. */
const state = (page) => page.evaluate(() => {
  const own = document.getElementById('tt-own');
  const paired = JSON.parse(localStorage.getItem('kiwiPairedVenue') || 'null');
  return {
    covered: !!(own && own.isConnected && getComputedStyle(own).display !== 'none'),
    retry: !!(own && own.querySelector('[data-tt-own]')),
    unlocked: document.body.classList.contains('is-unlocked'),
    paired: (paired && paired.merchant) || '',
  };
});

await S.run('direct open, refusal, retry, service, no code', async (t) => {
  const ctx = await browser.createBrowserContext();
  t.defer(() => ctx.close());
  const prepare = async () => {
    const page = t.watch(await ctx.newPage());
    await page.setViewport({ width: 1180, height: 820 });
    await page.setBypassServiceWorker(true);
    await page.emulateTimezone('Africa/Casablanca');
    page.on('dialog', (d) => d.dismiss().catch(() => {}));
    await page.evaluateOnNewDocument(() => {
      try { localStorage.setItem('kiwiDemos', '0'); localStorage.setItem('kiwiLang', 'fr'); } catch (_) {}
      try { Object.defineProperty(navigator.serviceWorker, 'register', { value: () => new Promise(() => {}), configurable: true }); } catch (_) {}
    });
    page.setDefaultTimeout(20000);
    page.setDefaultNavigationTimeout(60000);
    return page;
  };

  t.step('a real restaurant, made through signup and the setup studio');
  const dash = await prepare();
  // coverage: surface=onboarding locale=fr viewport=desktop
  await dash.goto(stack.base + '/mentions-legales.html', { waitUntil: 'domcontentloaded' });
  const up = await api(dash, 'POST', '/auth/signup', { ...owner, name: 'Test direct', business: 'TEST KIWI Direct', phone: '06 12 34 56 78' });
  assert.equal(up.status, 200, 'signup');
  await dash.goto(stack.base + '/dashboard.html', { waitUntil: 'domcontentloaded' });
  await walkSetupStudio(dash, { business: 'TEST KIWI Direct', type: 'restaurant', code: raw });
  await dash.waitForFunction(() => !!localStorage.getItem('kiwiLiveMerchant') && localStorage.getItem('kiwiOnboarded') === '1', { timeout: 30000 });
  const slug = await dash.evaluate(() => localStorage.getItem('kiwiLiveMerchant'));
  assert.ok(stack.db.prepare("UPDATE merchant_config SET status = 'active', plan = 'pro' WHERE merchant = ?").run(slug).changes, 'store activated');
  await sleep(1500);
  const menu = await api(dash, 'POST', '/api/menu', { merchant: slug, name: 'TEST KIWI Direct', type: 'restaurant',
    data: { cats: [{ id: 'c1', name: 'Plats' }], items: [{ id: 'd1', name: 'TEST Tajine direct', price: 55, catId: 'c1' }], opts: [] } });
  assert.equal(menu.status, 200, 'menu published');
  const plan = { zones: [{ id: 'z1', name: 'Salle' }], tables: [{ id: 'tb47', num: '47', zone: 'z1', shape: 'round', covers: 2, x: 20, y: 20, w: 10, h: 10 }], staff: [] };
  stack.db.prepare("INSERT OR REPLACE INTO store_docs (merchant, feature, data, rev, updated_ts) VALUES (?, 'floorplan', ?, 1, ?)").run(slug, JSON.stringify(plan), Date.now());
  assert.ok((await dash.evaluate(() => localStorage.getItem('kiwiCustomVenues'))).includes(slug), 'the dashboard left the store list in this browser');
  assert.ok(!(await dash.evaluate(() => localStorage.getItem('kiwiPaired'))), 'this browser was never paired');

  t.step('the till address typed directly while the server refuses to pair');
  const page = await prepare();
  let refuse = true;
  await page.setRequestInterception(true);
  page.on('request', (rq) => {
    if (refuse && /\/api\/pair\/create/.test(rq.url())) return rq.respond({ status: 401, contentType: 'application/json', body: '{"error":"unauthorized"}' });
    rq.continue();
  });
  // coverage: surface=caisse-entry locale=fr viewport=desktop
  await page.goto(stack.base + '/kiwi-caisse.html', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => !!document.querySelector('#tt-own [data-tt-own]'), { timeout: 30000 });
  let s = await state(page);
  assert.deepEqual([s.covered, s.retry, s.paired], [true, true, ''], 'refused: covered, retry offered, nothing paired');
  assert.equal(await page.evaluate(() => document.elementFromPoint(innerWidth / 2, innerHeight / 2).closest('#tt-own') !== null), true, 'nothing of the till can be touched');

  t.step('retry: paired from the account, then the staff code');
  refuse = false;
  await page.click('#tt-own [data-tt-own]');
  const kind = await waitCodePad(page, 45000);
  s = await state(page);
  assert.equal(s.paired, slug, 'paired to the shop');
  assert.equal(s.unlocked, false, 'locked until a code is typed');
  await sleep(1200);
  await typeCode(page, kind, raw);
  /* The code is accepted: the till greets and asks to open the service. */
  await page.waitForFunction(() => !document.querySelector('#cp-pin-screen')?.offsetWidth, { timeout: 30000 });
  await page.waitForFunction(() => /TEST KIWI Direct/.test(document.body.innerText), { timeout: 30000 });
  await page.waitForFunction(() => { const t = JSON.stringify(Object.entries(localStorage)); return t.includes('TEST Tajine direct'); }, { timeout: 30000 });
  await page.waitForFunction(() => [...document.querySelectorAll('[data-table], .table-node, [data-id]')].some((n) => /(^|\D)47(\D|$)/.test(n.textContent || n.dataset.table || '')), { timeout: 30000 });

  const service = (merchantOnSale) => ({ v: 1, savedAt: Date.now(), openedAt: new Date().toISOString(), openedBy: 'Test', openingFloat: 300, merchant: '',
    journal: [Object.assign({ id: 'sale-direct-1', time: new Date().toISOString(), label: 'TEST vente', amount: 55, method: 'cash', ref: 'T-1' }, merchantOnSale ? { merchant: merchantOnSale } : {})],
    cashMovements: [], tables: {}, tableOrders: {}, orders: {}, cart: [] });
  const stored = (p) => p.evaluate((sl) => {
    const read = (k) => JSON.parse(localStorage.getItem(k) || 'null');
    return { mine: read('kiwi-caisse-shift:' + sl), legacy: read('kiwi-caisse-shift'), aside: read('kiwiQuarantine:shift:autre-shop') };
  }, slug);
  const openWith = async (svc, { paired }) => {
    await page.goto(stack.base + '/mentions-legales.html', { waitUntil: 'domcontentloaded' });
    await page.evaluate((sl, blob, keep) => {
      Object.keys(localStorage).filter((k) => /^(kiwi-caisse-shift|kiwiQuarantine)/.test(k)).forEach((k) => localStorage.removeItem(k));
      if (!keep) {
        ['kiwiPaired', 'kiwiPairedVenue'].forEach((k) => localStorage.removeItem(k));
        localStorage.setItem('kiwiPairHandoff', JSON.stringify({ merchant: sl, type: 'restaurant', name: 'TEST KIWI Direct', ts: Date.now() }));
      }
      localStorage.setItem('kiwi-caisse-shift', JSON.stringify(blob));
    }, slug, svc, paired);
    await page.goto(stack.base + '/kiwi-caisse.html' + (paired ? '' : '?pair=1'), { waitUntil: 'domcontentloaded' });
    await page.waitForFunction((sl) => JSON.parse(localStorage.getItem('kiwiPairedVenue') || 'null')?.merchant === sl, { timeout: 30000 }, slug);
    await sleep(7000);   // one autosave beat (5 s)
    return stored(page);
  };

  for (const paired of [false, true]) {
    const how = paired ? 'reload of a paired till' : 'hand-off, paired after the page mounted';
    t.step('a service with no shop is saved again: ' + how);
    const got = await openWith(service(''), { paired });
    assert.equal(got.mine && got.mine.merchant, slug, how + ': saved under the shop');
    assert.deepEqual(got.mine.journal.map((e) => e.id), ['sale-direct-1'], how + ': its sale is kept');
    assert.equal(got.legacy, null, how + ': no unnamed copy left');

    t.step('a service carrying another shop is set aside: ' + how);
    const other = await openWith(service('autre-shop'), { paired });
    assert.ok(!other.mine || !other.mine.journal.some((e) => e.id === 'sale-direct-1'), how + ': never reopened under this shop');
    assert.equal(other.legacy, null, how + ': no unnamed copy left');
    assert.equal(other.aside && other.aside.merchant, 'autre-shop', how + ': set aside for its own shop');
  }

  t.step('a shop with no staff code opens straight away');
  stack.db.prepare('DELETE FROM staff_pins WHERE merchant = ?').run(slug);
  stack.db.prepare("DELETE FROM store_docs WHERE merchant = ? AND feature = 'employee-access'").run(slug);
  await page.goto(stack.base + '/mentions-legales.html', { waitUntil: 'domcontentloaded' });
  await page.evaluate(() => Object.keys(localStorage).filter((k) => /^(kiwi-caisse-shift|kiwiPaired|kiwiTillGateKnown|kiwi:caisse:offline)/.test(k)).forEach((k) => localStorage.removeItem(k)));
  await page.goto(stack.base + '/kiwi-caisse.html', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction((sl) => JSON.parse(localStorage.getItem('kiwiPairedVenue') || 'null')?.merchant === sl && !document.querySelector('#tt-own'), { timeout: 45000 }, slug);
  await sleep(4000);
  assert.equal(await codePadShowing(page), '', 'no code asked');
});

stack.stop();
await S.finish();
