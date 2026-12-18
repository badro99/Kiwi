#!/usr/bin/env node
/* Plan des chambres · les compteurs (Total, Prêtes, Occupées, Arrivées, À nettoyer,
 * Hors-service) se replient en une ligne de pastilles par défaut (Hôtel Yassine,
 * 30 nov. 2026 : « réduits par défaut, ouverts seulement par le + »). Les pastilles
 * filtrent comme les cartes ; le + rend les cartes, le − les replie ; le choix
 * reste sur l'appareil.
 *
 * Vrai Chromium, vrais clics, sur le vrai plan avec assets/hotel/kpi-fold.js
 * chargé comme sur le tableau de bord. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { suite } from './browser-trace.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let puppeteer;
try { puppeteer = createRequire(path.join(ROOT, 'app/package.json'))('puppeteer-core'); }
catch { console.log('○ skip: puppeteer-core unavailable — browser assertions not executed'); process.exit(process.env.CI ? 1 : 0); }
const bin = process.env.KIWI_CHROMIUM_BIN || process.env.CHROME_BIN || ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/chromium', '/usr/bin/google-chrome'].find(fs.existsSync);
if (!bin) { console.log('○ skip: Chromium unavailable — browser assertions not executed'); process.exit(process.env.CI ? 1 : 0); }

const floors = [['f1', '1er étage', [101, 110]], ['f2', '2e étage', [201, 210]], ['f3', '3e étage', [301, 306]]];
const rooms = floors.flatMap(([floorId, floor, [a, b]], order) => Array.from({ length: b - a + 1 }, (_, i) => {
  const n = a + i;
  return { id: `room:${n}`, n, typeId: 'type:room', typeName: 'Chambre', floorId, floor, rate: 600,
    status: n === 104 ? 'sale' : n === 306 ? 'hs' : 'libre', hk: 'clean', guest: null, meta: 'Libre · propre',
    updatedAt: 1000 + n, view: null, characteristics: [] };
}));
const doc = {
  v: 4, rooms,
  roomTypes: [{ id: 'type:room', name: 'Chambre', rate: 600, maxGuests: 2, beds: '1 grand lit', public: true, updatedAt: 1000 }],
  floors: floors.map(([id, name], order) => ({ id, name, order, updatedAt: 1000 + order })),
  views: [], customCharacteristics: [], folios: [], roomAudits: [], updatedAt: 1001,
};

const bootstrap = `<script>
  const fixture = ${JSON.stringify(doc)};
  localStorage.setItem('kiwi:hotel-rooms:v2:rack-hotel', JSON.stringify(fixture));
  window.KiwiEnv = { isReal: () => false };
  window.KiwiVenue = {
    isCustom: () => true, getVenue: () => 'rack-hotel', getVenueType: () => 'hotel',
    getCurrentVenueData: () => ({ slug: 'rack-hotel', name: 'Rack Hotel', profileInfo: { rooms: 26 } }),
    subscribe: () => () => {},
  };
  window.KiwiStore = { slugFor: () => 'rack-hotel' };
  window.KiwiCloudDoc = {
    currentSlug: () => 'rack-hotel', slugFor: () => 'rack-hotel',
    attach: (options) => ({ bind: async () => false, pull: async () => false, push: () => false,
      save: async (data) => ({ ok: true, status: 200, rev: 3, data }), pushNow: async () => ({ ok: true, status: 200, rev: 2, data: fixture }), options }),
  };
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Casablanca', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
  const day = (k) => new Date(Date.parse(today + 'T00:00:00Z') + k * 86400000).toISOString().slice(0, 10);
  window.KiwiReservations = { get: () => ({ bookings: [
    { id: 'stay-101', resourceId: 'room:101', status: 'checked_in', updatedAt: 2000, customer: { name: 'Amina Test' }, hotel: { checkIn: day(-1), checkOut: day(2) } },
    { id: 'arr-102', resourceId: 'room:102', status: 'confirmed', updatedAt: 2001, customer: { name: 'Omar Test' }, hotel: { checkIn: today, checkOut: day(1) } },
    { id: 'dep-201', resourceId: 'room:201', status: 'checked_in', updatedAt: 2002, customer: { name: 'Leila Test' }, hotel: { checkIn: day(-2), checkOut: today } },
  ] }) };
  window.Kiwi = { handlers: {}, toast: () => {} };
</script>`;
const CSS = ['tokens', 'platform-ops', 'theme', 'polish', 'simple', 'ux', 'pages-pro', 'polish-dashboard', 'hotel', 'genpage'].map((f) => `<link rel="stylesheet" href="/assets/${f}.css">`).join('');
const JS = ['interactive/helpers', 'interactive/handlers', 'interactive', 'ux', 'hotel-language', 'hotel-rates', 'hotel-housekeeping', 'hotel-folio', 'hotel-channels',
  'hotel/model', 'hotel/arrivals', 'hotel/room-board', 'hotel/folio-actions', 'hotel/rate-actions', 'hotel/views', 'hotel/groups', 'hotel/editors', 'hotel/page-actions', 'hotel/demo-cards', 'hotel/head-actions', 'hotel/rack-toolbar', 'hotel/rack-sheet', 'hotel']
  .map((f) => `<script src="/assets/${f}.js"></script>`).join('');
const page = (lang) => `<!doctype html><html lang="${lang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">${CSS}</head>
<body><button data-action="nav-chambres" type="button">Open room plan</button><main class="container"></main>${bootstrap}${JS}</body></html>`;

const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://x');
  if (url.pathname === '/') { res.writeHead(200, { 'content-type': 'text/html' }); res.end(page(url.searchParams.get('lang') || 'fr')); return; }
  const rel = url.pathname.slice(1);
  if (rel.startsWith('assets/') && !rel.includes('..') && fs.existsSync(path.join(ROOT, rel))) {
    res.writeHead(200, { 'content-type': rel.endsWith('.css') ? 'text/css' : 'text/javascript' }); res.end(fs.readFileSync(path.join(ROOT, rel))); return;
  }
  res.writeHead(404); res.end();
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const port = server.address().port;
const browser = await puppeteer.launch({ executablePath: bin, headless: true, args: ['--no-sandbox'] });
const T = suite('hotel-kpi-fold', { browser });

async function open(t, { width = 1440, height = 900, stored = null } = {}) {
  const ctx = await browser.createBrowserContext();
  t.defer(() => ctx.close());
  const p = t.watch(await ctx.newPage());
  p.errors = [];
  p.on('pageerror', (e) => p.errors.push(e.message));
  await p.setViewport({ width, height });
  if (stored != null) await p.evaluateOnNewDocument((v) => localStorage.setItem('kiwiHotelKpis', v), stored);
  await p.goto(`http://127.0.0.1:${port}/`, { waitUntil: 'networkidle0' });
  await p.click('[data-action="nav-chambres"]');
  await p.waitForSelector('[data-hx-kpis-more]');
  return p;
}
/* Gabarit de page : replié, les compteurs sont la lentille d'états (une ligne de pastilles avec leur nombre) ; le + (icône) est à côté, hors piste, et ouvre une bande de six compteurs. */
const state = (p) => p.evaluate(() => {
  const t = document.querySelector('[data-hx-kpis-more]'), strip = document.querySelector('.hx-room-kpi-strip'), lens = document.querySelector('.hx-room-statuses');
  const r = (e) => e ? Math.round(e.getBoundingClientRect().height) : 0;
  return {
    open: !!strip, h: strip ? r(strip) : r(lens),
    expanded: t.getAttribute('aria-expanded'), icon: t.querySelector('[data-icon]').getAttribute('data-icon'),
    outsideLens: !t.closest('[data-kpg-lens]'),
    notes: strip ? [...strip.querySelectorAll('.d')].filter((s) => s.getClientRects().length).length : 0,
    pills: [...document.querySelectorAll('.hx-room-statuses button[data-action="hx-room-status"]')].map((b) => b.innerText.replace(/\s+/g, ' ').trim()),
  };
});

await T.run('default · les compteurs tiennent sur une ligne de pastilles, le + en bout', async (t) => {
  const p = await open(t);
  const s = await state(p);
  assert.equal(s.open, false);
  assert.ok(s.h <= 56, 'one compact row (template pill height): ' + s.h);
  assert.equal(s.notes, 0, 'no card strip while folded');
  assert.equal(s.icon, 'add'); assert.equal(s.expanded, 'false'); assert.ok(s.outsideLens, 'the + sits outside the lens track');
  assert.ok(s.pills.includes('Total 26'), s.pills.join(' | '));
  assert.ok(s.pills.some((x) => /^Prêtes \d+$/.test(x)), s.pills.join(' | '));
  await p.click('.hx-room-statuses button[data-arg="libre"]');
  await p.waitForSelector('.hx-room-statuses button[data-arg="libre"].on');
  assert.equal((await state(p)).open, false, 'a pill still filters and the row stays folded');
  assert.deepEqual(p.errors, []);
});

await T.run('open · le + rend les cartes, le − les replie, le choix est gardé', async (t) => {
  const p = await open(t);
  await p.click('[data-hx-kpis-more]');
  await p.waitForSelector('.hx-room-kpi-strip');
  let s = await state(p);
  assert.ok(s.h > 70, 'cards are back: ' + s.h);
  assert.ok(s.notes >= 4);
  assert.equal(s.icon, 'remove'); assert.equal(s.expanded, 'true');
  await p.click('.hx-room-kpi-strip button[data-arg="libre"]');
  await p.waitForSelector('.hx-room-kpi-strip button[data-arg="libre"].on');
  assert.equal((await state(p)).open, true, 'a counter still filters and the strip stays open');
  await p.click('.hx-room-kpi-strip button[data-arg="all"]');
  assert.equal(await p.evaluate(() => localStorage.getItem('kiwiHotelKpis')), 'open');
  await p.click('[data-hx-kpis-more]');
  await p.waitForFunction(() => !document.querySelector('.hx-room-kpi-strip'));
  assert.equal(await p.evaluate(() => localStorage.getItem('kiwiHotelKpis')), 'closed');
  assert.deepEqual(p.errors, []);
});

await T.run('remember · un appareil qui a ouvert les cartes les retrouve ouvertes', async (t) => {
  const p = await open(t, { stored: 'open' });
  assert.equal((await state(p)).open, true);
});

await T.run('phone · la ligne repliée ne déborde pas à 390 px', async (t) => {
  const p = await open(t, { width: 390, height: 844 });
  const over = await p.$eval('.hx-room-toolbar', (el) => el.scrollWidth - el.clientWidth);
  assert.ok(over <= 1, 'no sideways scroll: ' + over);
  assert.equal(await p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), true);
});

await browser.close();
server.close();
T.finish();
