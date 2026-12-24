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
 *   · a shop with no staff code opens straight away;
 *   · a browser that never opened the dashboard asks the account which shop it
 *     is: one, its code pad; several, the question; no answer, covered; an
 *     account with no shop yet starts as before.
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
  const prepare = async (where = ctx) => {
    const page = t.watch(await where.newPage());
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
  let refuse = true, drop = false, paired_ = false;
  /* A device that refuses a set-aside copy for as long as the flag is up. */
  await page.evaluateOnNewDocument(() => {
    const set = Storage.prototype.setItem;
    Storage.prototype.setItem = function (k, v) {
      if (/^kiwiQuarantine/.test(k) && sessionStorage.getItem('kiwiTestRefuse')) throw new DOMException('full', 'QuotaExceededError');
      return set.call(this, k, v);
    };
  });
  await page.setRequestInterception(true);
  page.on('request', (rq) => {
    if (refuse && /\/api\/pair\/create/.test(rq.url())) return rq.respond({ status: 401, contentType: 'application/json', body: '{"error":"unauthorized"}' });
    if (/\/api\/pair\/create/.test(rq.url())) paired_ = true;
    if (drop && paired_ && /\/api\/config/.test(rq.url())) return rq.abort('internetdisconnected');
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
  const openWith = async (svc, { paired, preset = {}, wait = true, at = 'kiwi-caisse-shift', fill = 0, refuse = false }) => {
    await page.goto(stack.base + '/mentions-legales.html', { waitUntil: 'domcontentloaded' });
    await page.evaluate((sl, blob, keep, extra, where, slack) => {
      Object.keys(localStorage).filter((k) => /^(kiwi-caisse-shift|kiwiQuarantine)/.test(k)).forEach((k) => localStorage.removeItem(k));
      if (!keep) {
        ['kiwiPaired', 'kiwiPairedVenue'].forEach((k) => localStorage.removeItem(k));
        localStorage.setItem('kiwiPairHandoff', JSON.stringify({ merchant: sl, type: 'restaurant', name: 'TEST KIWI Direct', ts: Date.now() }));
      }
      localStorage.setItem(where, JSON.stringify(blob));
      Object.entries(extra).forEach(([k, v]) => localStorage.setItem(k, v));
      if (!slack) return;
      localStorage.setItem('zz-fill-slack', 'z'.repeat(slack));
      for (let n = 0, size = 1 << 20; size > 0; n++) {
        try { localStorage.setItem('zz-fill-' + n, 'z'.repeat(size)); } catch (_) { size >>= 1; }
      }
      localStorage.removeItem('zz-fill-slack');
    }, slug, svc, paired, preset, at, fill);
    if (refuse) await page.evaluate(() => sessionStorage.setItem('kiwiTestRefuse', '1'));
    await page.goto(stack.base + '/kiwi-caisse.html' + (paired ? '' : '?pair=1'), { waitUntil: 'domcontentloaded' });
    if (!wait) return null;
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

  /* ── the security review's six holes (24 Dec) ────────────────────────── */
  const forget = async () => {
    await page.goto(stack.base + '/mentions-legales.html', { waitUntil: 'domcontentloaded' });
    await page.evaluate(() => Object.keys(localStorage).filter((k) => /^(kiwi-caisse-shift|kiwiQuarantine|kiwiPaired|kiwiPairHandoff|kiwiTillGateKnown|kiwi:caisse:offline)/.test(k)).forEach((k) => localStorage.removeItem(k)));
  };
  const open = () => page.evaluate(() => {
    const up = (id) => { const e = document.getElementById(id); return !!(e && e.isConnected && getComputedStyle(e).display !== 'none'); };
    return !up('tt-own') && !up('cp-pin-screen') && (document.body.classList.contains('is-unlocked') || !up('pin-screen'));
  });

  t.step('?op=1 alone proves nothing: same pairing, same code');
  await forget();
  refuse = true;
  await page.goto(stack.base + '/kiwi-caisse.html?op=1', { waitUntil: 'domcontentloaded' });
  await sleep(6000);
  assert.equal(await open(), false, '?op=1: a refused pairing leaves the till covered');
  refuse = false;
  await page.goto(stack.base + '/kiwi-caisse.html?op=1', { waitUntil: 'domcontentloaded' });
  await waitCodePad(page, 45000);
  assert.equal((await state(page)).paired, slug, '?op=1: paired like any direct open');

  t.step('the network drops right after pairing, on a fresh device');
  await forget();
  drop = true;
  await page.goto(stack.base + '/kiwi-caisse.html', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => !!document.querySelector('#tt-own [data-tt-own]') || document.body.classList.contains('is-unlocked'), { timeout: 40000 });
  await sleep(4000);
  assert.equal(await open(), false, 'no roster: the till stays closed');
  assert.ok((await state(page)).retry, 'retry offered');
  await page.reload({ waitUntil: 'domcontentloaded' });
  await sleep(8000);
  assert.equal(await open(), false, 'and a reload with the network still down keeps it closed');
  drop = false;
  await page.reload({ waitUntil: 'domcontentloaded' });
  await waitCodePad(page, 45000);

  t.step('the dashboard is locked: the address does what « Ouvrir la caisse » does on that screen');
  const day2 = await browser.createBrowserContext();
  t.defer(() => day2.close());
  const locked = await prepare(day2);
  await locked.goto(stack.base + '/mentions-legales.html', { waitUntil: 'domcontentloaded' });
  assert.equal((await api(locked, 'POST', '/auth/login', owner)).status, 200, 'signed in, dashboard code not typed');
  await locked.goto(stack.base + '/dashboard.html', { waitUntil: 'domcontentloaded' });
  await locked.waitForFunction((sl) => (localStorage.getItem('kiwiCustomVenues') || '').includes(sl), { timeout: 30000 }, slug);
  const refused = await api(locked, 'POST', '/api/pair/create', { merchant: slug });
  assert.deepEqual([refused.status, refused.body && refused.body.error], [403, 'tier'], 'the server refuses to pair while the dashboard waits for its code');
  await locked.goto(stack.base + '/kiwi-caisse.html', { waitUntil: 'domcontentloaded' });
  const lockedPad = await waitCodePad(locked, 45000);
  s = await state(locked);
  assert.deepEqual([s.covered, s.paired, s.unlocked], [false, slug, false], 'the right shop, its code pad, nothing open');
  await sleep(1200);
  await typeCode(locked, lockedPad, raw);
  await locked.waitForFunction(() => !document.querySelector('#cp-pin-screen')?.offsetWidth && /TEST KIWI Direct/.test(document.body.innerText), { timeout: 30000 });
  await locked.close();

  t.step('a browser that never opened the dashboard: covered while the account does not answer');
  const day3 = await browser.createBrowserContext();
  t.defer(() => day3.close());
  const fresh = await prepare(day3);
  let mute = true;
  await fresh.setRequestInterception(true);
  fresh.on('request', (rq) => (mute && /\/api\/me(\?|$)/.test(rq.url()) ? rq.abort('internetdisconnected') : rq.continue()));
  await fresh.goto(stack.base + '/mentions-legales.html', { waitUntil: 'domcontentloaded' });
  assert.equal((await api(fresh, 'POST', '/auth/login', owner)).status, 200, 'signed in, dashboard never opened');
  await fresh.goto(stack.base + '/kiwi-caisse.html', { waitUntil: 'domcontentloaded' });
  await fresh.waitForFunction(() => !!document.querySelector('#tt-own [data-tt-own]'), { timeout: 30000 });
  s = await state(fresh);
  assert.deepEqual([s.covered, s.retry, s.paired, s.unlocked], [true, true, '', false], 'no answer: covered, retry offered, nothing open');
  assert.ok(!(await fresh.evaluate(() => localStorage.getItem('kiwiCustomVenues'))), 'this browser knew no shop');

  t.step('the account answers: its only shop, its code pad');
  mute = false;
  await fresh.click('#tt-own [data-tt-own]');
  const freshPad = await waitCodePad(fresh, 45000);
  s = await state(fresh);
  assert.deepEqual([s.covered, s.paired, s.unlocked], [false, slug, false], 'the right shop, its code pad, nothing open');
  await sleep(1200);
  await typeCode(fresh, freshPad, raw);
  await fresh.waitForFunction(() => !document.querySelector('#cp-pin-screen')?.offsetWidth && /TEST KIWI Direct/.test(document.body.innerText), { timeout: 30000 });

  t.step('the account has two shops: the till asks which one, then its code pad');
  const second = slug + '-deux';
  const cols = stack.db.prepare('PRAGMA table_info(merchant_config)').all().map((c) => c.name);
  stack.db.prepare(`INSERT INTO merchant_config (${cols.join(', ')}) SELECT ${cols.map((c) => (c === 'merchant' || c === 'name' ? '?' : c)).join(', ')} FROM merchant_config WHERE merchant = ?`)
    .run(...cols.filter((c) => c === 'merchant' || c === 'name').map((c) => (c === 'merchant' ? second : 'TEST KIWI Deux')), slug);
  await fresh.evaluate(() => {
    localStorage.clear(); sessionStorage.clear(); localStorage.setItem('kiwiDemos', '0');
    localStorage.setItem('kiwiTillStore', JSON.stringify({ slug: 'autre-compte', name: 'Autre', at: 1 })); localStorage.setItem('kiwiLiveMerchant', 'autre-compte');   // left by another account
  });
  await fresh.goto(stack.base + '/kiwi-caisse.html', { waitUntil: 'domcontentloaded' });
  const asked = () => fresh.waitForFunction(() => document.querySelectorAll('#tt-lock:not([hidden]) [data-tt-store]').length === 2, { timeout: 30000 });
  await asked();
  await sleep(2200);
  await asked();
  assert.notEqual(await fresh.evaluate(() => localStorage.getItem('kiwiLiveMerchant')), 'autre-compte', 'the other account\'s shop is forgotten');
  s = await state(fresh);
  assert.deepEqual([s.covered, s.paired, s.unlocked], [false, '', false], 'the question alone on screen, nothing open behind it');
  await fresh.click('#tt-lock [data-tt-store="' + slug + '"]');
  await waitCodePad(fresh, 45000);
  assert.equal((await state(fresh)).paired, slug, 'the shop that was picked');
  stack.db.prepare('DELETE FROM merchant_config WHERE merchant = ?').run(second);
  await fresh.close();

  t.step('an account with no shop yet: the till starts as before');
  const day4 = await browser.createBrowserContext();
  t.defer(() => day4.close());
  const bare = await prepare(day4);
  await bare.goto(stack.base + '/mentions-legales.html', { waitUntil: 'domcontentloaded' });
  assert.equal((await api(bare, 'POST', '/auth/signup', { email: 'bare-till@example.test', password: 'local-' + crypto.randomBytes(9).toString('base64url'), name: 'Test nu', business: 'TEST KIWI Nu', phone: '06 12 34 56 79' })).status, 200, 'signup, no shop made');
  await bare.goto(stack.base + '/kiwi-caisse.html', { waitUntil: 'domcontentloaded' });
  await bare.waitForFunction(() => !document.getElementById('till-boot-gate') && !document.getElementById('tt-own'), { timeout: 30000 });
  s = await state(bare);
  assert.deepEqual([s.covered, s.paired], [false, ''], 'nothing to choose: no cover, no pairing');
  assert.equal(await bare.evaluate(() => [...document.body.children].filter((el) => el.inert && !el.hidden && el.offsetWidth).length), 0, 'and nothing is left untouchable');
  await bare.close();

  t.step("a shop's own saved service is never overwritten by the unnamed one");
  const own = JSON.stringify(Object.assign(service(''), { merchant: slug, openedAt: new Date(Date.now() - 3600000).toISOString(),
    journal: [{ id: 'sale-own-1', time: new Date().toISOString(), label: 'TEST propre', amount: 70, method: 'cash', ref: 'T-2' }] }));
  const sales = (p) => p.evaluate(() => Object.keys(localStorage).filter((k) => /^(kiwi-caisse-shift|kiwiQuarantine)/.test(k)).map((k) => {
    let d = null; try { d = JSON.parse(localStorage.getItem(k)); } catch (_) {}
    return { key: k, merchant: (d && d.merchant) || '', demo: !!(d && d.demo), ids: ((d && d.journal) || []).map((e) => e.id) };
  }));
  const holding = (rows, id) => rows.filter((r) => r.ids.includes(id));
  for (const [where, paired] of [['kiwi-caisse-shift:' + slug, false], ['kiwi-caisse-shift:' + slug, true], ['kiwiQuarantine:shift:' + slug, false], ['kiwiQuarantine:shift:' + slug, true]]) {
    const how = (where.startsWith('kiwiQ') ? 'set aside' : 'saved') + (paired ? ', reload' : ', hand-off');
    await openWith(service(''), { paired, preset: { [where]: own } });
    const rows = await sales(page);
    assert.ok(holding(rows, 'sale-own-1').length, how + ": the shop's own sale is still there: " + JSON.stringify(rows));
    assert.ok(holding(rows, 'sale-direct-1').length, how + ': the unnamed sale is still there: ' + JSON.stringify(rows));
    assert.ok(!rows.some((r) => r.ids.includes('sale-own-1') && r.ids.includes('sale-direct-1')), how + ': never mixed');
  }

  t.step('a copy already set aside for the other merchant is kept');
  const theirs = JSON.stringify(Object.assign(service(''), { merchant: 'autre-shop', openedAt: new Date(Date.now() - 7200000).toISOString(),
    journal: [{ id: 'sale-theirs-1', time: new Date().toISOString(), label: 'TEST autre', amount: 90, method: 'cash', ref: 'T-3' }] }));
  await openWith(service('autre-shop'), { paired: false, preset: { 'kiwiQuarantine:shift:autre-shop': theirs } });
  let rows = await sales(page);
  assert.ok(holding(rows, 'sale-theirs-1').length && holding(rows, 'sale-direct-1').length, 'both copies exist: ' + JSON.stringify(rows));
  const taken = await page.evaluate(() => {
    const T = window.KiwiTillTenant, out = [];
    for (let i = 0; i < 3; i++) { const raw = T.take('autre-shop'); if (raw) out.push(JSON.parse(raw).journal[0].id); }
    return out;
  });
  assert.deepEqual(taken.sort(), ['sale-direct-1', 'sale-theirs-1'], 'and both come back to their shop');

  /* localStorage filled to the brim (`slack` characters left), then the load. */
  const wide = (merchant) => { const d = service(merchant); d.journal[0].label = 'TEST ' + 'x'.repeat(6000); return d; };
  const brim = async (key, svc, slack) => {
    await page.goto(stack.base + '/mentions-legales.html', { waitUntil: 'domcontentloaded' });
    await page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('zz-fill')).forEach((k) => localStorage.removeItem(k)));
    await openWith(svc, { paired: true, wait: false, at: key, fill: slack });
    await sleep(8000);
  };
  const freeUp = () => page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('zz-fill')).forEach((k) => localStorage.removeItem(k)));
  const at = (rows, key) => rows.find((r) => r.key === key && r.ids.includes('sale-direct-1'));
  const cover = () => page.evaluate(() => !!document.querySelector('#tt-own'));
  const ownKey = 'kiwi-caisse-shift:' + slug;

  t.step('full storage: a move does not need twice the space');
  await brim(ownKey, wide('autre-shop'), 400);
  rows = await sales(page);
  assert.ok(at(rows, 'kiwiQuarantine:shift:autre-shop') && !at(rows, ownKey), 'moved aside: ' + JSON.stringify(rows));
  assert.equal(await cover(), false, 'and the till is not held');
  await freeUp();

  const long = 'autre-' + 'y'.repeat(900);
  t.step('full storage: the old key stays where it is and the till opens');
  await brim('kiwi-caisse-shift', wide(long), 100);
  rows = await sales(page);
  assert.ok(at(rows, 'kiwi-caisse-shift') && !rows.some((r) => r.key !== 'kiwi-caisse-shift' && r.ids.includes('sale-direct-1')), 'left there: ' + JSON.stringify(rows.map((r) => r.key.slice(0, 40))));
  assert.equal(await cover(), false, 'no hold for the old key');
  await freeUp();
  await page.reload({ waitUntil: 'domcontentloaded' });
  await sleep(8000);
  rows = await sales(page);
  assert.ok(at(rows, 'kiwiQuarantine:shift:' + long) && !at(rows, 'kiwi-caisse-shift'), 'moved at the next load');

  t.step("full storage: the shop's own key cannot be freed, the till waits");
  await brim(ownKey, wide(long), 100);
  rows = await sales(page);
  assert.ok(at(rows, ownKey), "the service is still under the shop's key: " + JSON.stringify(rows.map((r) => r.key.slice(0, 40))));
  assert.equal(await cover(), true, 'held: the autosave would overwrite it');
  await freeUp();
  await page.reload({ waitUntil: 'domcontentloaded' });
  await sleep(8000);
  assert.ok(at(await sales(page), 'kiwiQuarantine:shift:' + long), 'moved once there is room');
  assert.equal(await cover(), false);

  for (const [kind, svc] of [['marked', () => Object.assign(service(''), { demo: true })],
    ['older, with a seed row', () => { const d = service(''); d.journal.push({ id: 'seed-1', time: new Date().toISOString(), label: 'demo', amount: 5, method: 'cash', ref: 'S' }); return d; }]]) {
    for (const paired of [false, true]) {
      t.step('a demo service is never claimed by a real shop: ' + kind + (paired ? ', reload' : ', hand-off'));
      await openWith(svc(), { paired });
      rows = await sales(page);
      if (paired) assert.ok(rows.some((r) => r.key.startsWith('kiwiQuarantine:kept:') && r.ids.includes('sale-direct-1')), kind + ': it has a sale that is not a seed, a copy is kept: ' + JSON.stringify(rows.map((r) => r.key)));
      assert.ok(!rows.some((r) => r.key === 'kiwi-caisse-shift:' + slug && r.ids.includes('sale-direct-1')), kind + ": not in the shop's books: " + JSON.stringify(rows));
    }
  }

  t.step('a demo service with nothing but seed lines leaves nothing');
  const seeds = () => Object.assign(service(''), { demo: true, journal: [{ id: 'seed-1', time: new Date().toISOString(), label: 'demo', amount: 5, method: 'cash', ref: 'S' }] });
  for (const paired of [true, false]) {
    await openWith(seeds(), { paired });
    rows = await sales(page);
    assert.ok(!rows.some((r) => r.ids.includes('seed-1')), 'gone: ' + JSON.stringify(rows.map((r) => r.key)));
  }

  t.step('a kept copy is dropped after 30 days, or when it cannot be read');
  const aged = (days) => JSON.stringify(Object.assign(service(''), { savedAt: Date.now() - days * 86400000 }));
  await openWith(service(''), { paired: true, preset: { 'kiwiQuarantine:kept:day29': aged(29), 'kiwiQuarantine:kept:day31': aged(31), 'kiwiQuarantine:kept:junk': '{"no":' } });
  assert.deepEqual(await page.evaluate(() => ['day29', 'day31', 'junk'].map((k) => localStorage.getItem('kiwiQuarantine:kept:' + k) != null)), [true, false, false]);

  t.step('storage refuses the move of a service that is in memory: no reload, it waits there, retry saves it');
  await page.evaluate(() => sessionStorage.removeItem('kiwiTestRefuse'));
  await openWith(service('autre-shop'), { paired: false, refuse: true, wait: false });
  await page.waitForFunction(() => !!document.querySelector('#tt-own [data-tt-own]'), { timeout: 30000 });
  await page.evaluate(() => { window.__same = true; });
  await sleep(7000);
  const inMemory = () => page.evaluate(() => { let blob = ''; window.persistShift((v) => { blob = v; }); return blob && JSON.parse(blob).journal.map((e) => e.id); });
  assert.deepEqual(await inMemory(), ['sale-direct-1'], 'the service is still in memory');
  const held = await page.evaluate(async () => {
    const send = (url, init) => fetch(url, init).then(() => 'sent', (e) => e.message);
    window.persistShift();
    return {
      publish: await send('/api/store', { method: 'POST', body: '{}' }),
      sales: await send('/api/sales', { method: 'POST', body: '{}' }),
      pair: await send('/api/pair/status'),
      mismatch: window.KiwiTillTenant.mismatch(),
      written: Object.keys(localStorage).filter((k) => k.startsWith('kiwi-caisse-shift:')),
      otherLock: !!document.querySelector('#tt-lock'),
    };
  });
  await sleep(1500);   // check() runs on a timer: it must not lay the pairing lock over the waiting screen
  assert.deepEqual(held, { publish: 'tenant-mismatch', sales: 'tenant-mismatch', pair: 'sent', mismatch: true, written: [], otherLock: false });
  await page.click('#tt-own [data-tt-own]');
  await sleep(1500);
  assert.equal(await page.evaluate(() => window.__same === true && !!document.querySelector('#tt-own')), true, 'still refused: no reload, still waiting');
  await page.evaluate(() => sessionStorage.removeItem('kiwiTestRefuse'));
  await Promise.all([page.waitForNavigation({ waitUntil: 'domcontentloaded' }), page.click('#tt-own [data-tt-own]')]);
  await sleep(5000);
  rows = await sales(page);
  assert.ok(rows.some((r) => r.key === 'kiwiQuarantine:shift:autre-shop' && r.ids.includes('sale-direct-1')), 'saved on retry: ' + JSON.stringify(rows.map((r) => r.key)));

  t.step('a service born in a demo is marked as one');
  const demoContext = await browser.createBrowserContext();
  t.defer(() => demoContext.close());
  const demo = await demoContext.newPage();
  await demo.setBypassServiceWorker(true);
  await demo.setCookie(...await page.cookies());   // the till page itself is behind the account gate
  await demo.goto(stack.base + '/mentions-legales.html', { waitUntil: 'domcontentloaded' });
  await demo.evaluate(() => localStorage.setItem('kiwiDemos', '1'));
  await demo.goto(stack.base + '/kiwi-caisse.html', { waitUntil: 'domcontentloaded' });
  await sleep(4000);
  const born = await demo.evaluate(async () => {
    if (!window.__kiwiCaisseBootedAsDemo) return 'not a demo';
    document.querySelector('#ci-float-chips [data-float]:not([data-float="custom"])')?.click();
    document.getElementById('clockin-btn').click();
    await new Promise((r) => setTimeout(r, 6500));   // the autosave runs every 5 s
    const key = Object.keys(localStorage).find((k) => k.startsWith('kiwi-caisse-shift'));
    return key ? JSON.parse(localStorage.getItem(key)).demo : 'nothing saved ' + JSON.stringify(Object.keys(localStorage));
  });
  assert.equal(born, true);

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
