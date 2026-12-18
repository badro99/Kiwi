#!/usr/bin/env node
/* Le planning saisi au tableau de bord arrive chez le serveur, donc dans l'app
 * employé (Jon's Burgers, 4 déc. 2026 : « le client a mis à jour son planning,
 * rien ne s'affiche »). Le document `team` de prod portait `shifts: {}` : aucun
 * service saisi n'était jamais parti.
 *
 *   node tools/team-planning-sync-browser-test.mjs
 *
 * Vrai dashboard, vrai Chromium, magasin réel fabriqué pour la suite (aucun
 * compte ni aucune boutique réelle). Le « serveur » intercepte /api/store et
 * applique les règles du vrai : lecture du patron avec les codes, écriture par
 * comparaison de révision (409 stale + sa copie), et des écritures serveur
 * entre deux (crédit d'heures au pointage), comme en prod. Les codes sont des
 * valeurs fabriquées.
 *
 *   1 · un service ajouté sur Planning par de vrais clics arrive chez le serveur ;
 *   2 · même chose quand le serveur réécrit l'équipe entre-temps.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { suite } from './browser-trace.mjs';

const root = process.env.KIWI_ROOT || path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let puppeteer;
try { puppeteer = createRequire(path.join(root, 'app/package.json'))('puppeteer-core'); }
catch { console.log('○ skip: puppeteer-core unavailable — browser assertions not executed'); process.exit(process.env.CI ? 1 : 0); }
const bin = process.env.KIWI_CHROMIUM_BIN || ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/chromium', '/usr/bin/google-chrome'].find(fs.existsSync);
if (!bin) { console.log('○ skip: Chromium unavailable — browser assertions not executed'); process.exit(process.env.CI ? 1 : 0); }

const SLUG = 'team-planning-sync-test';
const VENUE_ID = 'v-team-planning-sync-test';
const CODES = { m1: '4821', m2: '7390', m3: '1357' };

const mime = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.json': 'application/json', '.png': 'image/png', '.webp': 'image/webp' };
const server = http.createServer((req, res) => {
  const p = path.resolve(root, '.' + decodeURIComponent(new URL(req.url, 'http://local').pathname));
  if (!p.startsWith(root + path.sep)) { res.writeHead(403); res.end(); return; }
  fs.readFile(p, (err, data) => {
    res.writeHead(err ? 404 : 200, { 'Content-Type': mime[path.extname(p)] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
    res.end(err ? '' : data);
  });
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${server.address().port}`;
const browser = await puppeteer.launch({ executablePath: bin, headless: true, args: ['--no-sandbox', '--lang=fr-FR', '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1'] });
const S = suite('team-planning-sync', { browser });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let checks = 0;
const check = (yes, msg) => { assert.ok(yes, msg); checks++; console.log('  ✓ ' + msg); };
const json = (status, body) => ({ status, contentType: 'application/json', body: JSON.stringify(body) });

const member = (id, first, fn) => ({ id, firstName: first, lastName: 'Test', function: fn, department: 'Salle', venueSlug: SLUG, pinCode: CODES[id], password: CODES[id] });
const srv = { rev: 40, doc: null, posts: [], log: [], gets: 0, failGets: [] };
function resetServer() {
  srv.rev = 40; srv.posts = []; srv.log = []; srv.gets = 0; srv.failGets = [];
  srv.doc = {
    members: [member('m1', 'Sara', 'Manager'), member('m2', 'Omar', 'Serveur'), member('m3', 'Lina', 'Cuisinier')],
    removed: [], hours: { m1: { '2026-11-24': 6 } }, shifts: {}, locks: {},
    planning: { schema: 2, publishingEnabled: false, availability: {}, requests: [], templates: [], coverageRules: [], openShifts: [], swapRequests: [], notices: [], noticeArchive: [], publishedShifts: {}, publications: {}, settings: { minRestHours: 10, maxDailyHours: 12, maxWeeklyHours: 48 } },
    hoursCredited: {},
  };
}
/* Une écriture du serveur lui-même (crédit d'heures d'un pointage) : la révision bouge. */
function serverWrite() {
  const day = '2026-12-01';
  srv.doc.hours.m2 = { ...(srv.doc.hours.m2 || {}), [day]: (Number((srv.doc.hours.m2 || {})[day]) || 0) + 0.5 };
  srv.rev += 1;
}

async function open(tr, ctx) {
  const page = tr.watch(await ctx.newPage());
  page.errors = [];
  page.on('pageerror', (e) => page.errors.push(e.message));
  await page.setViewport({ width: 1280, height: 900 });
  await page.setBypassServiceWorker(true);
  await page.setRequestInterception(true);
  page.on('request', (req) => {
    const u = new URL(req.url());
    if (u.origin !== base) return u.protocol === 'data:' ? req.continue() : req.abort();
    if (u.pathname === '/kiwi-sw.js') return req.respond(json(404, {}));
    if (u.pathname === '/api/store') {
      if (req.method() === 'POST') {
        let body = {};
        try { body = JSON.parse(req.postData() || '{}'); } catch (_) {}
        if (body.feature !== 'team') return req.respond(json(200, { ok: true, rev: 1 }));
        srv.posts.push(body);
        if (Number(body.baseRev) !== srv.rev) { srv.log.push('409 base ' + body.baseRev + ' vs ' + srv.rev); return req.respond(json(409, { error: 'stale', feature: 'team', rev: srv.rev, data: srv.doc })); }
        const hoursCredited = srv.doc.hoursCredited;
        srv.doc = { ...body.data, hoursCredited };
        srv.rev += 1;
        srv.log.push('200 rev ' + srv.rev);
        return req.respond(json(200, { ok: true, rev: srv.rev }));
      }
      if (u.searchParams.get('feature') === 'team') {
        srv.gets += 1;
        if (srv.failGets.includes(srv.gets)) { srv.log.push('GET ' + srv.gets + ' 503'); return req.respond(json(503, { error: 'unavailable' })); }
        return req.respond(json(200, { feature: 'team', merchant: SLUG, rev: srv.rev, data: srv.doc }));
      }
      return req.respond(json(200, { data: null, rev: 0 }));
    }
    if (u.pathname === '/api/config') return req.respond(json(200, req.method() === 'POST' ? { ok: true } : { pins: [] }));
    if (u.pathname.startsWith('/api/') || u.pathname.startsWith('/auth/')) return req.respond(json(404, {}));
    return req.continue();
  });
  page.on('dialog', async (d) => { await d.dismiss(); });
  await page.evaluateOnNewDocument((venue) => {
    try {
      localStorage.setItem('kiwiDemos', '0');
      localStorage.setItem('kiwiOnboarded', '1');
      localStorage.setItem('kiwiSkipOnboard', '1');
      localStorage.setItem('kiwiLang', 'fr');
      localStorage.setItem('kiwiCustomVenues', JSON.stringify([venue]));
      localStorage.setItem('kiwiVenue', venue.id);
    } catch (_) {}
    try { Object.defineProperty(navigator.serviceWorker, 'register', { value: () => new Promise(() => {}), configurable: true }); } catch (_) {}
  }, {
    id: VENUE_ID, name: 'planning sync test', fullDisplay: 'planning sync test', slug: SLUG, location: '', type: 'restaurant',
    custom: true, siblings: '', status: 'En service', ice: '·', txCount: 0, staffCount: 0, hours: '', methods: '', goal: 0,
  });
  page.setDefaultNavigationTimeout(60000);
  // coverage: surface=dashboard locale=fr viewport=desktop
  await page.goto(`${base}/dashboard.html`, { waitUntil: 'load' });
  await page.waitForFunction(() => !!window.__kiwiTeamV2 && !!window.KiwiCloudDoc && !!document.querySelector('.sidebar nav a[data-nav="payroll"]'), { timeout: 30000 });
  await page.waitForFunction((id) => (window.__kiwiTeamV2.byVenue[id] || []).length === 3, { timeout: 20000 }, VENUE_ID);
  await sleep(1500);
  await page.evaluate(() => window.__kiwiLock && window.__kiwiLock.hide());
  await page.keyboard.press('Escape');
  tr.step('go to Planning');
  await page.evaluate(() => document.querySelector('.sidebar nav a[data-nav="payroll"]').click());
  await page.waitForFunction(() => !!document.querySelector('.dash-genpage .dash-equipe .kt-plan-table tbody [data-kt-cell]'), { timeout: 30000 });
  await sleep(600);
  return page;
}

async function place(handle) {
  await handle.evaluate((el) => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
  let last = null;
  for (let i = 0; i < 40; i++) {
    await sleep(60);
    const b = await handle.boundingBox();
    if (b && last && Math.abs(b.y - last.y) < 0.5) return b;
    last = b;
  }
  return last;
}
async function clickEl(page, handle) { const b = await place(handle); await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2); }
async function typeTime(page, sel, hhmm) {
  const el = await page.$(sel);
  const b = await place(el);
  await page.mouse.click(b.x + 12, b.y + b.height / 2);
  const h12 = await page.evaluate(() => /h1[12]/.test(new Intl.DateTimeFormat(navigator.language, { hour: 'numeric' }).resolvedOptions().hourCycle || ''));
  const [h, m] = hhmm.split(':').map(Number);
  const pad = (n) => String(n).padStart(2, '0');
  const keys = (twelve) => twelve ? pad(h % 12 || 12) + pad(m) + (h < 12 ? 'A' : 'P') : pad(h) + pad(m);
  await page.keyboard.type(keys(h12));
  await sleep(80);
  /* The field follows the system's region (en_US with a German region shows 24 h), which Intl does not report. */
  if (await el.evaluate((i) => i.value) !== hhmm) { await page.mouse.click(b.x + 12, b.y + b.height / 2); await page.keyboard.type(keys(!h12)); await sleep(80); }
  assert.equal(await el.evaluate((i) => i.value), hhmm);
}
async function addShift(page, start, end) {
  const k = await page.$eval('.kt-plan-table tbody [data-kt-cell]', (td) => td.getAttribute('data-kt-cell'));
  await clickEl(page, await page.$(`.kt-plan-table [data-kt-cell="${k}"] .kt-sh`));
  await page.waitForSelector('.kt-shpop [data-sh-start]', { timeout: 5000 });
  await typeTime(page, '.kt-shpop [data-sh-start]', start);
  await typeTime(page, '.kt-shpop [data-sh-end]', end);
  await clickEl(page, await page.$('.kt-shpop [data-sh-save]'));
  const [mid, day] = k.split('|');
  return { mid, day };
}
const serverShift = ({ mid, day }) => ((srv.doc.shifts || {})[mid] || {})[day];
async function waitServer(cell, ms = 12000) {
  const end = Date.now() + ms;
  while (Date.now() < end) { if (serverShift(cell)) return true; await sleep(250); }
  return false;
}

try {
  await S.run('1 · un service ajouté sur Planning arrive chez le serveur', async (tr) => {
    resetServer();
    const ctx = await browser.createBrowserContext();
    tr.defer(() => ctx.close());
    const page = await open(tr, ctx);
    const cell = await addShift(page, '10:00', '18:00');
    const local = await page.evaluate((id, c) => ((window.__kiwiTeamV2.shiftsByVenue[id] || {})[c.mid] || {})[c.day], VENUE_ID, cell);
    check(local && local.start === '10:00', 'la page garde le service saisi');
    const arrived = await waitServer(cell);
    check(arrived, `le service est chez le serveur (${JSON.stringify(serverShift(cell) || null)}; envois: ${srv.log.join(', ') || 'aucun'})`);
    check(page.errors.length === 0, 'aucune erreur de page');
  });

  await S.run('2 · le serveur réécrit l\'équipe entre-temps : le service arrive quand même', async (tr) => {
    resetServer();
    const ctx = await browser.createBrowserContext();
    tr.defer(() => ctx.close());
    const page = await open(tr, ctx);
    serverWrite();
    const cell = await addShift(page, '09:00', '17:00');
    serverWrite();
    const arrived = await waitServer(cell, 20000);
    check(arrived, `le service est chez le serveur malgré les écritures du serveur (envois: ${srv.log.join(', ') || 'aucun'})`);
    check(Number(((srv.doc.hours || {}).m2 || {})['2026-12-01']) > 0, 'les heures écrites par le serveur sont toujours là');
  });

  await S.run('3 · appareil qui revient, lecture des codes ratée à l\'ouverture : le service arrive quand même', async (tr) => {
    resetServer();
    const ctx = await browser.createBrowserContext();
    tr.defer(() => ctx.close());
    const first = await open(tr, ctx);
    await sleep(2500);                                   // le disque garde l'équipe sans ses codes
    await first.close();
    /* Deuxième ouverture : la relecture de bind() voit la même révision et ne
       fusionne rien ; la lecture des codes (hydrateCodes) tombe en panne. */
    srv.failGets = [srv.gets + 2];
    srv.log = [];
    const page = await open(tr, ctx);
    const cell = await addShift(page, '11:00', '19:00');
    await page.evaluate(() => { document.dispatchEvent(new Event('visibilitychange')); window.dispatchEvent(new Event('online')); });
    const arrived = await waitServer(cell, 25000);
    check(arrived, `le service est chez le serveur après une lecture ratée (journal: ${srv.log.join(', ') || 'aucun'})`);
  });
} finally {
  server.close();
  await S.finish();
}
console.log(`✓ team-planning-sync-browser-test · ${checks} checks`);
