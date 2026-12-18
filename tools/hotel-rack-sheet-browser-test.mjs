#!/usr/bin/env node
/* Plan des chambres · « Rack » : la vue d'ensemble que la réception d'un hôtel
 * garde ouverte toute la journée (Hôtel Yassine, 30 nov. 2026 : leur ancien
 * logiciel montre toutes les chambres d'un coup, une colonne par étage, une
 * ligne par chambre avec le client). Kiwi l'ajoute comme premier bouton à côté
 * de « Tous les étages », allumé par défaut, et garde le choix sur l'appareil.
 *
 * Vrai Chromium, vrais clics, sur le vrai plan (assets/hotel.js et ses parties)
 * avec assets/hotel/rack-sheet.js chargé comme sur le tableau de bord. */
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
const T = suite('hotel-rack-sheet', { browser });

async function open(t, { width = 1440, height = 1000, lang = 'fr', stored = null } = {}) {
  const ctx = await browser.createBrowserContext();
  t.defer(() => ctx.close());
  const p = t.watch(await ctx.newPage());
  p.errors = [];
  p.on('pageerror', (e) => p.errors.push(e.message));
  await p.setViewport({ width, height });
  if (stored != null) await p.evaluateOnNewDocument((v) => localStorage.setItem('kiwiHotelRack', v), stored);
  await p.goto(`http://127.0.0.1:${port}/?lang=${lang}`, { waitUntil: 'networkidle0' });
  await p.click('[data-action="nav-chambres"]');
  await p.waitForSelector('.hx-room-workspace');
  return p;
}
const visible = (p, sel) => p.$$eval(sel, (els) => els.filter((el) => el.getClientRects().length > 0).length);
const row = (p, n) => p.$eval(`[data-hx-rack-row="${n}"]`, (el) => ({ cls: el.className, letter: el.querySelector('[data-hx-rack-letter]')?.textContent.trim() || '', guest: el.querySelector('[data-hx-rack-guest]')?.textContent.trim() || '', action: el.dataset.action, arg: el.dataset.arg }));

await T.run('default · Rack est le premier bouton, allumé, toutes les chambres sur un écran', async (t) => {
  const p = await open(t);
  await p.waitForSelector('[data-hx-rack-sheet]');
  const tabs = await p.$$eval('.hx-floor-tabs button', (bs) => bs.map((b) => ({ text: b.textContent.replace(/\s+/g, ' ').trim(), on: b.classList.contains('on') })));
  assert.equal(tabs[0].text, 'Rack 26', 'Rack comes first with the room count');
  assert.equal(tabs[0].on, true, 'Rack is the default');
  assert.equal(tabs.filter((x) => x.on).length, 1, 'only one pill lit');
  assert.equal(await visible(p, '[data-hx-room-card]'), 0, 'cards are put away while the rack shows');
  assert.deepEqual(await p.$$eval('[data-hx-rack-col] [data-hx-rack-floor]', (h) => h.map((x) => x.textContent.trim())), ['1er étage', '2e étage', '3e étage'], 'one column per floor, in order');
  assert.equal(await visible(p, '[data-hx-rack-row]'), 26, 'every room has its line');
  assert.deepEqual(p.errors, []);
});

await T.run('lines · séjour, arrivée, départ, ménage et hors-service se lisent d’un coup d’œil', async (t) => {
  const p = await open(t);
  await p.waitForSelector('[data-hx-rack-sheet]');
  const r101 = await row(p, 101), r102 = await row(p, 102), r201 = await row(p, 201), r104 = await row(p, 104), r306 = await row(p, 306), r105 = await row(p, 105);
  assert.match(r101.cls, /\bst-occ\b/); assert.equal(r101.letter, 'S'); assert.equal(r101.guest, 'Amina Test');
  assert.match(r102.cls, /\bst-arrivee\b/); assert.equal(r102.letter, 'A'); assert.equal(r102.guest, 'Omar Test');
  assert.match(r201.cls, /\bst-occ\b/); assert.equal(r201.letter, 'D', 'departure today is D, not S'); assert.equal(r201.guest, 'Leila Test');
  assert.match(r104.cls, /\bst-sale\b/); assert.equal(r104.guest, '', 'a room to clean carries no placeholder text');
  assert.match(r306.cls, /\bst-hs\b/);
  assert.match(r105.cls, /\bst-libre\b/); assert.equal(r105.letter, ''); assert.equal(r105.guest, '');
  assert.equal(r101.action, 'hx-room'); assert.equal(r101.arg, '101');
  const legend = await p.$eval('[data-hx-rack-legend]', (el) => el.textContent.replace(/\s+/g, ' '));
  for (const word of ['Arrivée', 'Séjour', 'Départ', 'À nettoyer', 'Hors-service']) assert.ok(legend.includes(word), 'legend names ' + word);
  assert.ok(!/—/.test(await p.$eval('[data-hx-rack-sheet]', (el) => el.textContent)), 'no em dash');
});

await T.run('open · toucher une ligne ouvre la chambre comme sa carte', async (t) => {
  const p = await open(t);
  await p.waitForSelector('[data-hx-rack-row="101"]');
  await p.click('[data-hx-rack-row="101"]');
  await p.waitForSelector('.kiwi-backdrop', { timeout: 5000 });
  assert.match(await p.$eval('.kiwi-backdrop', (el) => el.textContent), /101/);
  assert.deepEqual(p.errors, []);
});

await T.run('toggle · un étage rend les cartes, Rack revient, le choix reste sur l’appareil', async (t) => {
  const p = await open(t);
  await p.waitForSelector('[data-hx-rack-sheet]');
  await p.click('.hx-floor-tabs button[data-arg="2e étage"]');
  await p.waitForFunction(() => !document.querySelector('[data-hx-rack-sheet]'));
  assert.equal(await visible(p, '[data-hx-room-card]'), 10, 'the floor shows its cards');
  assert.equal(await p.evaluate(() => localStorage.getItem('kiwiHotelRack')), '0');
  assert.equal(await p.$eval('[data-hx-rack-pill]', (b) => b.classList.contains('on')), false);
  await p.click('[data-hx-rack-pill]');
  await p.waitForSelector('[data-hx-rack-sheet]');
  assert.equal(await visible(p, '[data-hx-rack-row]'), 26, 'Rack shows every floor again, not only the one picked before');
  assert.equal(await p.evaluate(() => localStorage.getItem('kiwiHotelRack')), '1');
  await p.click('.hx-floor-tabs button[data-arg="all"]');
  await p.waitForFunction(() => !document.querySelector('[data-hx-rack-sheet]'));
  assert.equal(await visible(p, '[data-hx-room-card]'), 26, '« Tous les étages » keeps its card view');
  assert.deepEqual(p.errors, []);
});

await T.run('remember · un appareil qui a choisi les cartes les garde au prochain chargement', async (t) => {
  const p = await open(t, { stored: '0' });
  await p.waitForSelector('[data-hx-rack-pill]');
  assert.equal(await p.$('[data-hx-rack-sheet]'), null);
  assert.equal(await visible(p, '[data-hx-room-card]'), 26);
});

await T.run('filters · les tuiles du haut filtrent aussi le rack', async (t) => {
  const p = await open(t);
  await p.waitForSelector('[data-hx-rack-sheet]');
  await p.click('[data-action="hx-room-status"][data-arg="occ"]');
  await p.waitForFunction(() => document.querySelectorAll('[data-hx-rack-row]').length === 2);
  assert.deepEqual(await p.$$eval('[data-hx-rack-row]', (r) => r.map((x) => x.dataset.hxRackRow)), ['101', '201']);
});

await T.run('phone · 390 px, pas de défilement de côté, les lignes restent lisibles', async (t) => {
  const p = await open(t, { width: 390, height: 844 });
  await p.waitForSelector('[data-hx-rack-sheet]');
  const m = await p.evaluate(() => ({ sw: document.scrollingElement.scrollWidth, w: innerWidth, h: document.querySelector('[data-hx-rack-row="101"]').getBoundingClientRect().height }));
  assert.ok(m.sw <= m.w, `no sideways scroll (${m.sw} > ${m.w})`);
  assert.ok(m.h >= 32, 'a line is tall enough to touch');
});

await T.run('arabic · les mots du rack sont en arabe', async (t) => {
  const p = await open(t, { lang: 'ar' });
  await p.waitForSelector('[data-hx-rack-legend]');
  assert.match(await p.$eval('[data-hx-rack-legend]', (el) => el.textContent), /وصول/);
  assert.doesNotMatch(await p.$eval('[data-hx-rack-legend]', (el) => el.textContent), /Arrivée/);
});

server.close();
await T.finish();
