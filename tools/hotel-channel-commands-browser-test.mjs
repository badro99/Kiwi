#!/usr/bin/env node
/* Hôtel · commandes de canal (r22, hotel#A0 et hotel#A2). Connecter, mettre en pause
 * ou retirer un calendrier OTA appelait /api/hotel/channels sans échéance ; un refus
 * du serveur (non 2xx) ou une réponse qui ne vient jamais laissait la réception sans
 * rien. Vrai Chromium, vrai bundle hôtel (assets/hotel.js et ses parties), les
 * vraies poignées Kiwi.handlers['hx-channel-*'] ; l'API répond 500 ou se tait.
 * HOTEL_SRC remplace assets/hotel.js (preuve rouge avant). */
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
  window.Kiwi = { handlers: {}, toast: (msg, o) => { (window.__toasts = window.__toasts || []).push({ msg: String(msg), type: o && o.type }); } };
  /* The channel deadline (15 s) is shortened here so the suite stays fast. */
  const realSet = window.setTimeout; window.setTimeout = (fn, ms, ...a) => realSet(fn, ms === 15000 ? 60 : ms, ...a);
  window.confirm = () => true;
</script>`;
const CSS = ['tokens', 'platform-ops', 'theme', 'polish', 'simple', 'ux', 'pages-pro', 'polish-dashboard', 'hotel', 'genpage'].map((f) => `<link rel="stylesheet" href="/assets/${f}.css">`).join('');
const JS = ['interactive/helpers', 'interactive/handlers', 'interactive', 'hotel-language', 'hotel-rates', 'hotel-housekeeping', 'hotel-folio', 'hotel-channels',
  'hotel/model', 'hotel/arrivals', 'hotel/room-board', 'hotel/folio-actions', 'hotel/rate-actions', 'hotel/views', 'hotel/groups', 'hotel/editors', 'hotel/page-actions', 'hotel/demo-cards', 'hotel/head-actions', 'hotel/rack-toolbar', 'hotel/journal-list', 'hotel']
  .map((f) => `<script src="/assets/${f}.js"></script>`).join('');
const page = () => `<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">${CSS}</head>
<body><button data-action="nav-reception" type="button">Open reception</button><main class="container"></main>${bootstrap}${JS}</body></html>`;

let mode = 'ok';
const hits = [];
const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://x');
  if (url.pathname === '/') { res.writeHead(200, { 'content-type': 'text/html' }); res.end(page()); return; }
  if (url.pathname === '/api/hotel/channels') {
    hits.push(req.method + ' ' + mode);
    if (mode === 'hang') return;   // never answers
    if (mode === 'refuse') { res.writeHead(500, { 'content-type': 'application/json' }); res.end(JSON.stringify({ error: 'store-busy' })); return; }
    res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify({ ok: true, channels: [{ id: 'ch1', label: 'Booking', roomId: 'room:101', status: 'paused' }] })); return;
  }
  const rel = url.pathname.slice(1);
  if (rel === 'assets/hotel.js' && process.env.HOTEL_SRC) { res.writeHead(200, { 'content-type': 'text/javascript' }); res.end(fs.readFileSync(process.env.HOTEL_SRC)); return; }
  if (rel.startsWith('assets/') && !rel.includes('..') && fs.existsSync(path.join(ROOT, rel))) {
    res.writeHead(200, { 'content-type': rel.endsWith('.css') ? 'text/css' : 'text/javascript' }); res.end(fs.readFileSync(path.join(ROOT, rel))); return;
  }
  res.writeHead(404); res.end();
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const port = server.address().port;
const browser = await puppeteer.launch({ executablePath: bin, headless: true, args: ['--no-sandbox'] });
const T = suite('hotel-channel-commands', { browser });

async function open(t) {
  const ctx = await browser.createBrowserContext();
  t.defer(() => ctx.close());
  const p = t.watch(await ctx.newPage());
  p.errors = [];
  p.on('pageerror', (e) => p.errors.push(e.message));
  await p.setViewport({ width: 1280, height: 900 });
  await p.goto(`http://127.0.0.1:${port}/`, { waitUntil: 'networkidle0' });
  await p.waitForFunction(() => window.Kiwi.handlers['hx-channel-status'] && window.Kiwi.handlers['hx-channel-delete'] && window.Kiwi.handlers['hx-channel-save']);
  return p;
}
/* Press a real button carrying the command, as interactive.js would, and wait until it is usable again. */
async function press(p, action, arg) {
  return p.evaluate(async (action, arg) => {
    window.__toasts = [];
    const b = document.createElement('button'); b.dataset.action = action; document.body.appendChild(b);
    const run = window.Kiwi.handlers[action](b, arg);
    const disabledDuring = b.disabled;
    const settled = await Promise.race([Promise.resolve(run).then(() => 'settled', () => 'threw'), new Promise((r) => setTimeout(() => r('stuck'), 2500))]);
    await new Promise((r) => setTimeout(r, 120));
    /* The real toast of interactive.js, as the reception sees it. */
    const toasts = [...document.querySelectorAll('.kiwi-toast')].map((n) => ({ msg: n.textContent.replace(/\s+/g, ' ').trim(), type: /error|danger/.test(n.className) ? 'error' : n.className }));
    document.querySelectorAll('.kiwi-toast').forEach((n) => n.remove());
    return { disabledDuring, settled, enabledAfter: !b.disabled, toasts };
  }, action, arg);
}

await T.run('status · un refus du serveur (500) est dit, le bouton revient', async (t) => {
  const p = await open(t); mode = 'refuse';
  const r = await press(p, 'hx-channel-status', 'ch1:paused');
  assert.equal(r.disabledDuring, true);
  assert.equal(r.settled, 'settled', 'the command ends');
  assert.ok(r.toasts.some((x) => x.type === 'error' && /Changement refusé : store-busy/.test(x.msg)), 'the refusal is said: ' + JSON.stringify(r.toasts));
  assert.equal(r.enabledAfter, true);
  assert.deepEqual(p.errors, []);
});
await T.run('delete · un serveur muet rend la main à l’échéance et le dit', async (t) => {
  const p = await open(t); mode = 'hang';
  const r = await press(p, 'hx-channel-delete', 'ch1');
  assert.equal(r.settled, 'settled', 'the command does not wait forever (' + r.settled + ')');
  assert.ok(r.toasts.some((x) => x.type === 'error' && /Pas de réponse du serveur\. Rien n’est confirmé/.test(x.msg)), 'the silence is said: ' + JSON.stringify(r.toasts));
  assert.equal(r.enabledAfter, true, 'the button is usable again');
});
await T.run('save · un serveur muet : la fenêtre le dit, le bouton revient', async (t) => {
  const p = await open(t); mode = 'hang';
  const r = await p.evaluate(async () => {
    const m = document.createElement('div'); m.className = 'kiwi-modal';
    m.innerHTML = '<input data-hx-channel-label value="Booking"><select data-hx-channel-room><option value="room:101" selected>101</option></select><input data-hx-channel-url value="https://ical.booking.com/v1/export?t=abc"><p data-hx-channel-status></p><button>Connecter</button>';
    document.body.appendChild(m);
    const b = m.querySelector('button');
    const settled = await Promise.race([Promise.resolve(window.Kiwi.handlers['hx-channel-save'](b, 'booking')).then(() => 'settled'), new Promise((res) => setTimeout(() => res('stuck'), 2500))]);
    return { settled, text: m.querySelector('[data-hx-channel-status]').textContent, enabled: !b.disabled };
  });
  assert.equal(r.settled, 'settled');
  assert.match(r.text, /Pas de réponse du serveur/, 'the modal says the server did not answer: ' + r.text);
  assert.equal(r.enabled, true);
});
await T.run('status · réussite : la liste se met à jour, aucune erreur', async (t) => {
  const p = await open(t); mode = 'ok';
  const r = await press(p, 'hx-channel-status', 'ch1:paused');
  assert.equal(r.settled, 'settled');
  assert.ok(!r.toasts.some((x) => x.type === 'error'), JSON.stringify(r.toasts));
  assert.deepEqual(p.errors, []);
});
for (const [lang, refused, silent] of [['en', 'Change refused: store-busy', 'No answer from the server. Nothing is confirmed'], ['ar', 'store-busy', 'لا جواب من الخادم']]) {
  await T.run(lang + ' · le refus et le silence sont dits dans la langue de la réception', async (t) => {
    const p = await open(t);
    await p.evaluate((lang) => { window.KiwiI18n = Object.assign(window.KiwiI18n || {}, { getLang: () => lang }); }, lang);
    mode = 'refuse';
    let r = await press(p, 'hx-channel-status', 'ch1:paused');
    assert.ok(r.toasts.some((x) => x.type === 'error' && x.msg.includes(refused) && !/Changement refusé/.test(x.msg)), lang + ' refusal: ' + JSON.stringify(r.toasts));
    mode = 'hang';
    r = await press(p, 'hx-channel-delete', 'ch1');
    assert.ok(r.toasts.some((x) => x.type === 'error' && x.msg.includes(silent)), lang + ' silence: ' + JSON.stringify(r.toasts));
  });
}
server.closeAllConnections();
await new Promise((resolve) => server.close(resolve));
await browser.close();
await T.finish();
