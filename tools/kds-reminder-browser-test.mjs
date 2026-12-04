#!/usr/bin/env node
/* kds-reminder-browser-test · the kitchen board rings again for a bon nobody
 * took, and says when the browser holds the sound.
 *
 *   node tools/kds-reminder-browser-test.mjs
 *
 * The shipped board against the REAL functions/api/order/queue.js on a
 * SQLite base built from schema.sql; the tablet is set "paired" to a store
 * that exists only in this suite's base. Every oscillator start is
 * counted, and Date.now is moved forward instead of waiting 30 s. The
 * autoplay lock is held by hand until the first touch (CDP navigation counts
 * as a gesture, so a driven Chromium never shows it on its own).
 *
 * What it holds:
 *   · the bell sits right after the speaker, pressed, with its label;
 *   · KiwiKdsState lists the new bon and not the one already started;
 *   · before any touch the « Touchez l'écran pour activer le son » banner
 *     shows; the first touch removes it;
 *   · 30 s untouched: one short 698 Hz note; nothing again inside 30 s; again
 *     after 30 s more;
 *   · bell off: silent, the choice stays in kiwiCuisineRemind; speaker muted:
 *     silent too, and the bell is greyed;
 *   · the 2027 view (kiwiSkin2027:kds) keeps its KiwiKdsBoard and the
 *     reminder reads the same state there;
 *   · no page error. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { suite } from './browser-trace.mjs';

import { tillToken, TILL_COOKIE } from '../functions/auth/_lib.js';
import * as queue from '../functions/api/order/queue.js';

const root = process.env.KIWI_ROOT || path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let puppeteer;
try { puppeteer = createRequire(path.join(root, 'app/package.json'))('puppeteer-core'); }
catch { console.log('○ skip: puppeteer-core unavailable — browser assertions not executed'); process.exit(process.env.CI ? 1 : 0); }
const bin = process.env.KIWI_CHROMIUM_BIN || ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/chromium', '/usr/bin/google-chrome'].find(fs.existsSync);
if (!bin) { console.log('○ skip: Chromium unavailable — browser assertions not executed'); process.exit(process.env.CI ? 1 : 0); }

/* ── The base and the real queue handler ─────────────────────────────────── */
const MERCHANT = 'kds-reminder-browser-bistro';
const AUTH_SECRET = 'kds-reminder-browser-secret';
const sql = new DatabaseSync(':memory:');
sql.exec(fs.readFileSync(path.join(root, 'schema.sql'), 'utf8'));
const DB = {
  prepare(query) {
    let args = [];
    const st = {
      bind(...a) { args = a.map((v) => (v === undefined ? null : v)); return st; },
      first() { const r = sql.prepare(query).get(...args); return r === undefined ? null : r; },
      all() { return { results: sql.prepare(query).all(...args) }; },
      run() { const r = sql.prepare(query).run(...args); return { success: true, meta: { changes: r.changes } }; },
    };
    return st;
  },
  async batch(statements) {
    sql.exec('BEGIN IMMEDIATE');
    try { const out = []; for (const s of statements) out.push(await s.run()); sql.exec('COMMIT'); return out; }
    catch (e) { try { sql.exec('ROLLBACK'); } catch (_) {} throw e; }
  },
};
const env = { DB, AUTH_SECRET };
sql.prepare('INSERT INTO merchant_config (merchant, features, name, updated_ts) VALUES (?, ?, ?, ?)')
  .run(MERCHANT, JSON.stringify({ orderpro: true }), 'Reminder Browser Bistro', Date.now());
const cookie = `${TILL_COOKIE}=${await tillToken(AUTH_SECRET, MERCHANT)}`;

let seq = 100;
function addOrder({ id, mode = 'table', table = null, ageMs, lines, status = 'accepted' }) {
  const created = Date.now() - ageMs;
  sql.prepare(`INSERT INTO orders (id, merchant, number, mode, table_no, total, lines, status, created_ts, updated_ts, channel)
               VALUES (?, ?, ?, ?, ?, 100, ?, ?, ?, ?, 'caisse')`)
    .run(id, MERCHANT, ++seq, mode, table, JSON.stringify(lines), status, created, created);
  return seq;
}
const row = (id) => sql.prepare('SELECT status, lines FROM orders WHERE id = ?').get(id);
const clearOrders = () => sql.exec(`DELETE FROM orders WHERE merchant = '${MERCHANT}'`);
const line = (name, extra = {}) => ({ id: 'it-' + name.toLowerCase().replace(/\W+/g, '-'), name, qty: 1, unitPrice: 50, station: '', ...extra });
const posts = [];
const answers = [];

/* ── Static server, /api routed to the real handler ──────────────────────── */
const mime = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.json': 'application/json', '.png': 'image/png', '.webp': 'image/webp' };
const server = http.createServer((req, res) => {
  const p = path.resolve(root, '.' + decodeURIComponent(new URL(req.url, 'http://local').pathname));
  if (!p.startsWith(root + path.sep)) { res.writeHead(403); res.end(); return; }
  fs.readFile(p, (err, data) => { res.writeHead(err ? 404 : 200, { 'Content-Type': mime[path.extname(p)] || 'application/octet-stream', 'Cache-Control': 'no-cache' }); res.end(err ? '' : data); });
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${server.address().port}`;
const browser = await puppeteer.launch({ executablePath: bin, headless: true, args: ['--no-sandbox', '--autoplay-policy=user-gesture-required', '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1'] });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const S = suite('kds-reminder', { browser });
let checks = 0;
const check = (yes, msg) => { assert.ok(yes, msg); checks++; console.log('  ✓ ' + msg); };

async function route(r, kitFetched) {
  const u = r.url();
  if (!u.startsWith(base)) return u.startsWith('data:') ? r.continue() : r.abort();
  const url = new URL(u);
  if (/^\/assets\/kit\//.test(url.pathname)) kitFetched.push(url.pathname);
  if (url.pathname === '/kiwi-sw.js') return r.respond({ status: 404, contentType: 'text/javascript', body: '' });
  if (!url.pathname.startsWith('/api/')) return r.continue();
  if (url.pathname !== '/api/order/queue') return r.respond({ status: 404, contentType: 'application/json', body: '{"error":"not-found"}' });
  const method = r.method();
  const body = method === 'POST' ? r.postData() : undefined;
  if (body) { try { posts.push(JSON.parse(body)); } catch (_) {} }
  const request = new Request(url.toString(), { method, headers: { 'Content-Type': 'application/json', Cookie: cookie }, body });
  const handler = method === 'POST' ? queue.onRequestPost : queue.onRequestGet;
  try {
    const res = await handler({ request, env, waitUntil() {} });
    const text = await res.text();
    if (method === 'POST') answers.push(res.status + ' ' + text.slice(0, 160));
    r.respond({ status: res.status, contentType: 'application/json', body: text });
  } catch (e) {
    r.respond({ status: 500, contentType: 'application/json', body: JSON.stringify({ error: String(e && e.message) }) });
  }
}

async function open(tr, ctx, { flag = false, lang = 'fr', kitDown = false } = {}) {
  const page = tr.watch(await ctx.newPage());
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const kitFetched = [];
  await page.setViewport({ width: 1280, height: 800, deviceScaleFactor: 1 });
  await page.setBypassServiceWorker(true);
  await page.setRequestInterception(true);
  /* kitDown: the kit's files cannot load, so the shipped board is the fail-soft path (owner, 1 Dec 2026: the kit is the board, always). */
  page.on('request', (r) => { if (kitDown && /\/assets\/kit\//.test(r.url())) return r.abort(); route(r, kitFetched); });
  await page.evaluateOnNewDocument((m, flag, lang) => {
    localStorage.setItem('kiwiLiveMerchant', m);
    localStorage.setItem('kiwiPaired', '1');
    localStorage.setItem('kiwiCuisineLang', lang);
    if (flag) localStorage.setItem('kiwiSkin2027:kds', '1');
    window.__shift = 0;
    const now = Date.now.bind(Date);
    Date.now = () => now() + window.__shift;
    window.__tones = [];
    /* Chromium driven by CDP counts the navigation as a gesture, so the
       autoplay lock never shows here: hold it by hand until the first touch,
       the way a wall tablet starts. */
    window.__unlocked = false;
    Object.defineProperty(Navigator.prototype, 'userActivation', { configurable: true, get: () => ({ hasBeenActive: window.__unlocked, isActive: false }) });
    const C = window.AudioContext;
    if (C) {
      const resume = C.prototype.resume;
      Object.defineProperty(C.prototype, 'state', { configurable: true, get() { return window.__unlocked ? 'running' : 'suspended'; } });
      C.prototype.resume = function () { if (window.__gesture) window.__unlocked = true; return resume.call(this); };
      addEventListener('pointerdown', () => { window.__gesture = true; }, true);
      const make = C.prototype.createOscillator;
      C.prototype.createOscillator = function () {
        const o = make.call(this), start = o.start.bind(o);
        o.start = (...a) => { window.__tones.push(Math.round(o.frequency.value)); return start(...a); };
        return o;
      };
    }
  }, MERCHANT, flag, lang);
  // coverage: surface=kitchen locale=fr viewport=desktop
  await page.goto(base + '/kiwi-cuisine.html', { waitUntil: 'load' });
  page.errors = errors;
  return page;
}

addOrder({ id: 'r1', table: '5', ageMs: 60000, lines: [line('Tajine kefta'), line('Salade marocaine')] });
addOrder({ id: 'r2', table: '9', ageMs: 5 * 60000, lines: [line('Couscous royal', { stationAccepted: true })] });

const reminders = (page) => page.evaluate(() => window.__tones.filter((f) => f === 698).length);
const shiftAndTick = async (page, ms) => { await page.evaluate((ms) => { window.__shift = ms; }, ms); await sleep(5600); };

try {
  await S.run('shipped board (fail-soft: the kit cannot load)', async (tr) => {
    const ctx = await browser.createBrowserContext(); tr.defer(() => ctx.close());
    const page = await open(tr, ctx, { kitDown: true });
    await page.waitForSelector('.tk', { timeout: 20000 });
    await page.waitForSelector('#remind', { timeout: 5000 });
    await sleep(600);
    const bell = await page.evaluate(() => { const b = document.getElementById('remind'); return { after: b.previousElementSibling && b.previousElementSibling.id, pressed: b.getAttribute('aria-pressed'), label: b.getAttribute('aria-label') }; });
    check(bell.after === 'sound' && bell.pressed === 'true' && /Rappel/.test(bell.label), 'the bell sits after the speaker, pressed, labelled « ' + bell.label + ' »');
    const ids = await page.evaluate(() => window.KiwiKdsState.untouched().map((t) => t.id).join());
    check(ids === 'r1', 'KiwiKdsState lists the new bon only (got ' + ids + ')');
    const hint = await page.evaluate(() => { const h = document.getElementById('kds-unlock'); return h && !h.hidden ? h.textContent : ''; });
    check(/Touchez l.écran pour activer le son/.test(hint), 'before any touch, the unlock banner shows');
    tr.step('first touch on the clock');
    await page.click('#clock');
    await sleep(600);
    check(await page.evaluate(() => { const h = document.getElementById('kds-unlock'); return !h || h.hidden; }), 'the first touch removes the banner');
    await sleep(5600); /* one tick: the module has now seen the bon */
    check(await reminders(page) === 0, 'under 30 s: no reminder');
    tr.step('31 s later');
    await shiftAndTick(page, 31000);
    check(await reminders(page) === 1, 'after 30 s untouched: one reminder note');
    await shiftAndTick(page, 45000);
    check(await reminders(page) === 1, 'not again inside 30 s');
    await shiftAndTick(page, 62000);
    check(await reminders(page) === 2, '30 s later, again');
    tr.step('bell off');
    await page.click('#remind');
    check(await page.evaluate(() => document.getElementById('remind').getAttribute('aria-pressed') === 'false' && localStorage.getItem('kiwiCuisineRemind') === '0'), 'bell off: unpressed, remembered');
    await shiftAndTick(page, 100000);
    check(await reminders(page) === 2, 'bell off: silent');
    await page.click('#remind');
    tr.step('speaker muted');
    await page.click('#sound');
    await sleep(200);
    check(await page.evaluate(() => document.getElementById('remind').disabled), 'speaker muted: the bell is greyed');
    await shiftAndTick(page, 140000);
    check(await reminders(page) === 2, 'speaker muted: silent');
    check(page.errors.length === 0, 'no page error' + (page.errors.length ? ' · ' + page.errors.slice(0, 3).join(' | ') : ''));
  });
  await S.run('2027 view', async (tr) => {
    const ctx = await browser.createBrowserContext(); tr.defer(() => ctx.close());
    const page = await open(tr, ctx, { flag: true });
    await page.waitForSelector('k-lane', { timeout: 20000 });
    await page.waitForSelector('#remind', { timeout: 5000 });
    await sleep(800);
    const st = await page.evaluate(() => ({ board: !!(window.KiwiKdsBoard && typeof window.KiwiKdsBoard.mount === 'function'), ids: window.KiwiKdsState.untouched().map((t) => t.id).join() }));
    check(st.board && st.ids === 'r1', '2027 view: KiwiKdsBoard intact, the reminder reads the same untaken bon');
    check(page.errors.length === 0, '2027 view: no page error' + (page.errors.length ? ' · ' + page.errors.slice(0, 3).join(' | ') : ''));
  });
} finally {
  await browser.close().catch(() => {});
  server.closeAllConnections();
  await new Promise((r) => server.close(r));
}
console.log(`✓ kds-reminder-browser-test · ${checks} checks`);
await S.finish();
