#!/usr/bin/env node
/* Réception · journal en liste : d'abord une vue d'ensemble, une ligne par
 * dossier (chambre, client, dossier et compte, séjour, statut), comme les
 * « Dossiers de réservation » que la réception de Chellah lit toute la journée
 * (30 nov. 2026) ; « Détail » rend les cartes actuelles avec tous leurs gestes.
 * Le choix reste sur l'appareil. Vrai Chromium, vrais clics, vrai plan hôtel
 * (assets/hotel.js et ses parties) avec assets/hotel/journal-list.js chargé. */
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

const rooms = [101, 102, 103, 104, 201, 202].map((n) => ({ id: `room:${n}`, n, typeId: 'type:room', typeName: 'Chambre', floorId: n < 200 ? 'f1' : 'f2',
  floor: n < 200 ? '1er étage' : '2e étage', rate: 600, status: 'libre', hk: 'clean', guest: null, meta: 'Libre · propre', updatedAt: 1000 + n, view: null, characteristics: [] }));
const doc = {
  v: 4, rooms,
  roomTypes: [{ id: 'type:room', name: 'Chambre', rate: 600, maxGuests: 2, beds: '1 grand lit', public: true, updatedAt: 1000 }],
  floors: [{ id: 'f1', name: '1er étage', order: 0, updatedAt: 1000 }, { id: 'f2', name: '2e étage', order: 1, updatedAt: 1001 }],
  views: [], customCharacteristics: [], folios: [], roomAudits: [], updatedAt: 1001,
};
const bootstrap = `<script>
  const fixture = ${JSON.stringify(doc)};
  localStorage.setItem('kiwi:hotel-rooms:v2:journal-hotel', JSON.stringify(fixture));
  window.KiwiEnv = { isReal: () => false };
  window.KiwiVenue = { isCustom: () => true, getVenue: () => 'journal-hotel', getVenueType: () => 'hotel',
    getCurrentVenueData: () => ({ slug: 'journal-hotel', name: 'Journal Hotel', profileInfo: { rooms: 6 } }), subscribe: () => () => {} };
  window.KiwiStore = { slugFor: () => 'journal-hotel' };
  window.KiwiCloudDoc = { currentSlug: () => 'journal-hotel', slugFor: () => 'journal-hotel',
    attach: (options) => ({ bind: async () => false, pull: async () => false, push: () => false,
      save: async (data) => ({ ok: true, status: 200, rev: 3, data }), pushNow: async () => ({ ok: true, status: 200, rev: 2, data: fixture }), options }) };
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Casablanca', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
  const day = (k) => new Date(Date.parse(today + 'T00:00:00Z') + k * 86400000).toISOString().slice(0, 10);
  const stay = (id, room, name, code, channel, ref, nights) => ({ id, code, resourceId: 'room:' + room, status: 'confirmed', updatedAt: 2000, partySize: 2,
    customer: { name }, hotel: { checkIn: today, checkOut: day(nights), channel, externalRef: ref, roomTypeName: 'Chambre' } });
  window.KiwiReservations = { get: () => ({ bookings: [
    stay('b-1', 101, 'Omar Test', 'H-0001', 'booking', '4219-8840', 4),
    stay('b-2', 102, 'Leila Test', 'H-0002', 'expedia', '', 2),
    stay('b-3', 201, 'Atelier de Voyage', 'H-0003', 'direct', '', 1),
  ] }) };
  window.Kiwi = { handlers: {}, toast: () => {} };
</script>`;
const CSS = ['tokens', 'platform-ops', 'theme', 'polish', 'simple', 'ux', 'pages-pro', 'polish-dashboard', 'hotel', 'genpage'].map((f) => `<link rel="stylesheet" href="/assets/${f}.css">`).join('');
const JS = ['interactive/helpers', 'interactive/handlers', 'interactive', 'ux', 'hotel-language', 'hotel-rates', 'hotel-housekeeping', 'hotel-folio', 'hotel-channels',
  'hotel/model', 'hotel/arrivals', 'hotel/room-board', 'hotel/folio-actions', 'hotel/rate-actions', 'hotel/views', 'hotel/groups', 'hotel/editors', 'hotel/page-actions', 'hotel/demo-cards', 'hotel/head-actions', 'hotel/rack-toolbar', 'hotel/journal-list', 'hotel']
  .map((f) => `<script src="/assets/${f}.js"></script>`).join('');
const page = () => `<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">${CSS}</head>
<body><button data-action="nav-reception" type="button">Open reception</button><main class="container"></main>${bootstrap}${JS}</body></html>`;

const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://x');
  if (url.pathname === '/') { res.writeHead(200, { 'content-type': 'text/html' }); res.end(page()); return; }
  const rel = url.pathname.slice(1);
  if (rel.startsWith('assets/') && !rel.includes('..') && fs.existsSync(path.join(ROOT, rel))) {
    res.writeHead(200, { 'content-type': rel.endsWith('.css') ? 'text/css' : 'text/javascript' }); res.end(fs.readFileSync(path.join(ROOT, rel))); return;
  }
  res.writeHead(404); res.end();
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const port = server.address().port;
const browser = await puppeteer.launch({ executablePath: bin, headless: true, args: ['--no-sandbox'] });
const T = suite('hotel-journal-list', { browser });

async function open(t, { width = 1440, height = 1000, stored = null } = {}) {
  const ctx = await browser.createBrowserContext();
  t.defer(() => ctx.close());
  const p = t.watch(await ctx.newPage());
  p.errors = [];
  p.on('pageerror', (e) => p.errors.push(e.message));
  await p.setViewport({ width, height });
  if (stored != null) await p.evaluateOnNewDocument((v) => localStorage.setItem('kiwiHotelJournal', v), stored);
  await p.goto(`http://127.0.0.1:${port}/`, { waitUntil: 'networkidle0' });
  await p.click('[data-action="nav-reception"]');
  await p.waitForFunction(() => document.querySelectorAll('.hx-daily .hx-daily-row').length === 3);
  return p;
}
const shown = (p, sel) => p.$$eval(sel, (els) => els.filter((el) => el.getClientRects().length > 0).length);

await T.run('default · la liste d’abord : une ligne par dossier, en colonnes, les gestes secondaires rangés', async (t) => {
  const p = await open(t);
  await p.waitForSelector('.hx-daily[data-hx-list]');
  const seg = await p.$$eval('[data-hx-journal-mode] button', (bs) => bs.map((b) => ({ t: b.textContent.trim(), on: b.classList.contains('on'), lens: b.hasAttribute('data-kpg-item') })));
  assert.deepEqual(seg.map((x) => x.t), ['Liste', 'Détail']);
  assert.equal(seg[0].on, true); assert.equal(seg[1].on, false);
  assert.ok(seg.every((x) => x.lens), 'the toggle rides the liquid lens');
  assert.equal(await p.$eval('[data-hx-journal-mode]', (el) => el.hasAttribute('data-kpg-lens')), true);
  assert.deepEqual(await p.$$eval('[data-hx-list-head] > span', (s) => s.map((x) => x.textContent.trim())), ['Ch.', 'Client', 'Dossier · compte', 'Séjour', 'Statut', '']);
  const h = await p.$$eval('.hx-daily-row', (r) => r.map((x) => x.getBoundingClientRect().height));
  assert.ok(h.every((x) => x <= 52), 'one line per dossier: ' + h.join(','));
  const name = await p.$eval('.hx-daily-row .hx-daily-guest b', (b) => ({ top: b.getBoundingClientRect().top }));
  const room = await p.$eval('.hx-daily-row .hx-daily-room', (b) => ({ top: b.getBoundingClientRect().top }));
  assert.ok(Math.abs(name.top - room.top) < 12, 'name sits on the room line');
  assert.equal(await shown(p, '.hx-daily-row [data-action="hx-stay-noshow"]'), 0, 'secondary gestures live in Détail');
  assert.equal(await shown(p, '.hx-daily-row [data-action="hx-stay-checkin"]'), 3, 'the due check-in stays one tap away');
  assert.ok(!/—/.test(await p.$eval('.hx-daily', (el) => el.textContent)), 'no em dash');
  assert.deepEqual(p.errors, []);
});

await T.run('open · toucher une ligne ouvre le dossier, le bouton garde son propre geste', async (t) => {
  const p = await open(t);
  await p.waitForSelector('.hx-daily[data-hx-list]');
  await p.evaluate(() => { window.__edits = []; const h = window.Kiwi.handlers['hx-stay-edit']; window.Kiwi.handlers['hx-stay-edit'] = (el, arg) => { window.__edits.push(arg); }; window.__orig = h; });
  const rows = await p.$$('.hx-daily-row');
  await (await rows[0].$('.hx-daily-guest b')).click();
  assert.equal((await p.evaluate(() => window.__edits)).length, 1, 'a tap on the line opens its dossier');
  await p.evaluate(() => { window.__checkins = []; window.Kiwi.handlers['hx-stay-checkin'] = (el, arg) => { window.__checkins.push(arg); }; });
  await (await rows[1].$('[data-action="hx-stay-checkin"]')).click();
  assert.equal((await p.evaluate(() => window.__edits)).length, 1, 'the check-in button does not also open the dossier');
  assert.equal((await p.evaluate(() => window.__checkins)).length, 1);
});

await T.run('toggle · Détail rend les cartes et tous les gestes, le choix reste sur l’appareil', async (t) => {
  const p = await open(t);
  await p.waitForSelector('[data-hx-journal-mode]');
  await p.click('[data-hx-journal-mode] button[data-mode="cards"]');
  await p.waitForFunction(() => !document.querySelector('.hx-daily[data-hx-list]'));
  assert.equal(await p.evaluate(() => localStorage.getItem('kiwiHotelJournal')), 'cards');
  assert.equal(await p.$('[data-hx-list-head]'), null);
  assert.equal(await shown(p, '.hx-daily-row [data-action="hx-stay-noshow"]'), 3, 'every gesture is back');
  assert.equal(await p.$eval('[data-hx-journal-mode] button[data-mode="cards"]', (b) => b.classList.contains('on')), true);
  await p.click('[data-hx-journal-mode] button[data-mode="list"]');
  await p.waitForSelector('.hx-daily[data-hx-list]');
  assert.equal(await p.evaluate(() => localStorage.getItem('kiwiHotelJournal')), 'list');
});

await T.run('remember · un appareil réglé sur Détail le garde au chargement', async (t) => {
  const p = await open(t, { stored: 'cards' });
  await p.waitForSelector('[data-hx-journal-mode]');
  assert.equal(await p.$('.hx-daily[data-hx-list]'), null);
});

await T.run('phone · 390 px, aucune ligne ne déborde de côté', async (t) => {
  const p = await open(t, { width: 390, height: 844 });
  await p.waitForSelector('.hx-daily[data-hx-list]');
  const m = await p.evaluate(() => ({ sw: document.scrollingElement.scrollWidth, w: innerWidth }));
  assert.ok(m.sw <= m.w, `no sideways scroll (${m.sw} > ${m.w})`);
  assert.equal(await shown(p, '.hx-daily-row [data-action="hx-stay-checkin"]'), 3);
});

server.close();
await T.finish();
