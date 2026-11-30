#!/usr/bin/env node
/* Caisse restaurant › Attente › Réservations (assets/caisse-reservations.js).
 *
 * Le patron, 30 nov. 2026 : les réservations prises sur le lien Kiwi doivent
 * apparaître à la caisse. Il a choisi : la liste, « Arrivé » / « Absent », et la
 * table réservée marquée sur le plan autour de l'heure. Tenu ici, en vrai
 * Chromium, sur le vrai fichier, avec le carnet tel que la caisse le reçoit et
 * une route /api/reservations/arrival simulée :
 *   - les réservations du jour s'affichent dans Attente, par heure, avec le nom,
 *     les couverts, la table et la note ; jamais le téléphone ni le courriel ;
 *   - les annulées, les séjours d'hôtel et les autres jours n'y sont pas ; les
 *     jours suivants sont comptés à part ;
 *   - « Arrivé » envoie un seul geste (magasin, réservation, statut) et la carte
 *     le montre, avec un retour arrière ; « Absent » n'existe qu'après l'heure ;
 *   - un refus du serveur le dit, la carte ne change pas ;
 *   - la pastille Attente compte les réservations encore attendues ;
 *   - la table libre réservée dans l'heure porte « Réservée · 19:30 » ; une
 *     table occupée, ou une réservation lointaine, ne la marque pas ;
 *   - sans aucune réservation configurée, rien ne s'affiche ;
 *   - en arabe sur téléphone, les libellés sont arabes et rien ne déborde. */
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

/* Mardi 1er décembre 2026, 18 h 45, heure de la caisse. Node et Chromium n'ont pas la même table des fuseaux (le Maroc à +01 d'un côté, +00 de l'autre) : les deux comptent en UTC, la page par emulateTimezone. */
const NOW = Date.UTC(2026, 11, 1, 18, 45);
const at = (h, m, dayOffset = 0) => Date.UTC(2026, 11, 1 + dayOffset, h, m);
const B = (id, over) => ({ id, code: 'K-' + id, customer: { name: 'Client ' + id }, serviceId: 'svc', resourceId: 'tpl-floor-t4', startAt: at(19, 30), endAt: at(21, 0),
  partySize: 4, status: 'confirmed', source: 'public', note: '', manageToken: '', publicRef: '', hotel: null, createdAt: NOW - 864e5, updatedAt: NOW - 864e5, ...over });
const DOC = {
  v: 1, settings: { published: true }, services: [{ id: 'svc', name: 'Table' }],
  resources: [{ id: 'tpl-floor-t4', name: 'Table 4', kind: 'table', capacity: 4 }, { id: 'res-terrasse', name: 'Terrasse 9', kind: 'table', capacity: 6 }, { id: 'res-x', name: 'Salon', kind: 'table', capacity: 8 }],
  blocked: [],
  bookings: [
    B('benali', { customer: { name: 'Benali', phone: '0661000000', email: 'b@mail.test' }, note: 'Anniversaire, gâteau à 21 h' }),
    B('early', { customer: { name: 'Alaoui' }, startAt: at(18, 15), endAt: at(19, 45), partySize: 2, resourceId: 'res-terrasse' }),
    B('late', { customer: { name: 'Tazi' }, startAt: at(22, 0), endAt: at(23, 30), partySize: 6, resourceId: 'res-x', status: 'requested' }),
    B('gone', { customer: { name: 'Annulé Client' }, status: 'cancelled' }),
    B('stay', { customer: { name: 'Hôtel Client' }, hotel: { roomTypeName: 'Double' } }),
    B('tomorrow', { customer: { name: 'Demain Client' }, startAt: at(20, 0, 1), endAt: at(21, 0, 1) }),
    B('yesterday', { customer: { name: 'Hier Client' }, startAt: at(20, 0, -1), endAt: at(21, 0, -1) }),
  ],
};
const PLAN = { tables: [{ id: 't4', num: '4', x: 0, y: 0 }, { id: 't9', num: '9', x: 0, y: 0 }] };

const page = (lang) => `<!doctype html><html lang="${lang}" dir="${lang === 'ar' ? 'rtl' : 'ltr'}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<style>:root{--paper:#F7F5F0;--paper-mute:#EFEDE6;--ink:#0A0F0D;--ink-3:#555;--line:#ddd;--r-lg:12px;--forest:#0B6E4F;--mint-tint:#e6fbf1;--mint-edge:#9fe;--gradient:#0B6E4F}body{margin:0;background:var(--paper);font-family:system-ui}</style></head>
<body>
<div class="mode-selector"><button class="mode-pill" data-mode="salle"><span>Salle</span></button><button class="mode-pill" data-mode="waitlist"><span>Attente</span></button></div>
<main class="main">
  <div class="cplan">
    <div class="cplan-tbl" data-table="4" data-status="khawya" aria-label="Table 4, Libre, 4 couverts"><div class="cplan-face"><span class="cplan-num">4</span></div></div>
    <div class="cplan-tbl" data-table="9" data-status="ka-yaklo" aria-label="Table 9, En cours, 2 couverts"><div class="cplan-face"><span class="cplan-num">9</span></div></div>
  </div>
  <section class="view view-waitlist" data-mode-section="waitlist"><div id="waitlist-list" class="wl-list"></div></section>
</main>
<script>
  Date.now = () => ${NOW};
  window.__toasts = [];
  window.KiwiCaisseToast = (msg, ms, kind) => window.__toasts.push([String(msg), kind || '']);
  window.KiwiCaisseLang = { get: () => ${JSON.stringify(lang)}, subscribe: () => () => {} };
  window.KiwiFloorPlan = ${JSON.stringify(PLAN)};
  window.lucide = { createIcons() {} };
  window.KiwiCloudDoc = { currentSlug: () => 'resa-shop', attach(opts) { window.__attach = opts; return { bind() {}, enabled: () => true, pull: () => Promise.resolve(true) }; } };
</script>
<script src="/assets/caisse-reservations.js"></script>
</body></html>`;

let reply = { status: 200, body: null };
const posts = [];
const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://x');
  if (url.pathname === '/api/reservations/arrival') {
    let raw = ''; req.on('data', (c) => { raw += c; }); req.on('end', () => {
      const b = JSON.parse(raw || '{}'); posts.push(b);
      res.writeHead(reply.status, { 'content-type': 'application/json' });
      res.end(JSON.stringify(reply.body || { ok: true, id: b.id, status: b.status, updatedAt: NOW + 1 }));
    });
    return;
  }
  if (url.pathname === '/fr' || url.pathname === '/ar') { res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); res.end(page(url.pathname.slice(1))); return; }
  const rel = url.pathname.slice(1), file = path.join(ROOT, rel);
  if (rel.startsWith('assets/') && !rel.includes('..') && fs.existsSync(file)) { res.writeHead(200, { 'content-type': 'text/javascript' }); res.end(fs.readFileSync(file)); return; }
  res.writeHead(404); res.end();
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${server.address().port}`;
const browser = await puppeteer.launch({ executablePath: bin, headless: true, args: ['--no-sandbox'] });
const S = suite('till-reservations', { browser });

async function open(t, lang, doc = DOC, viewport = { width: 1280, height: 900 }) {
  const ctx = await browser.createBrowserContext();
  t.defer(() => ctx.close());
  const p = t.watch(await ctx.newPage());
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  await p.setViewport(viewport);
  await p.emulateTimezone('UTC');
  await p.goto(base + '/' + lang, { waitUntil: 'load' });
  await p.waitForFunction(() => !!window.__attach);
  await p.evaluate((d) => window.__attach.write(d), doc);
  return { p, errors };
}
const cards = (p) => p.$$eval('#resa-list .wl-card', (els) => els.map((e) => e.innerText.replace(/\s+/g, ' ').trim()));

await S.run('today\'s bookings in Attente, by time, nothing private; arrived and undo send one gesture', async (t) => {
  const { p, errors } = await open(t, 'fr');
  assert.equal(await p.evaluate(() => window.__attach.feature), 'reservations');
  const c = await cards(p);
  assert.equal(c.length, 3, 'three bookings today: ' + JSON.stringify(c));
  assert.match(c[0], /18:15.*Alaoui/); assert.match(c[1], /19:30.*Benali/); assert.match(c[2], /22:00.*Tazi/);
  assert.match(c[1], /4 personnes/); assert.match(c[1], /Table 4/); assert.match(c[1], /Anniversaire/);
  assert.match(c[0], /Terrasse 9/, 'a resource without a floor link shows its own name');
  const all = await p.$eval('#resa-list', (e) => e.innerText);
  assert.ok(!/0661000000|b@mail\.test|Annulé Client|Hôtel Client|Hier Client/.test(all), 'no phone, e-mail, cancelled, hotel stay or past day');
  assert.match(all, /Demain : 1 réservation/, 'later days are counted, not listed');
  assert.equal(await p.$eval('[data-mode="waitlist"] [data-resa-count]', (e) => e.textContent.trim()), '3', 'the Attente pill counts the bookings still expected');

  assert.equal(await p.$$eval('#resa-list [data-resa-id="benali"] [data-resa-status="no_show"]', (e) => e.length), 0, 'no « Absent » before the booked time');
  assert.equal(await p.$$eval('#resa-list [data-resa-id="early"] [data-resa-status="no_show"]', (e) => e.length), 1, '« Absent » once the time has passed');

  await p.click('#resa-list [data-resa-id="benali"] [data-resa-status="checked_in"]');
  await p.waitForFunction(() => document.querySelector('#resa-list [data-resa-id="benali"] [data-resa-status="confirmed"]'));
  assert.match(await p.$eval('#resa-list [data-resa-id="benali"] .resa-state', (e) => e.textContent), /^Arrivé$/);
  assert.deepEqual(posts.at(-1), { merchant: 'resa-shop', id: 'benali', status: 'checked_in' }, 'one gesture: store, booking, status');
  assert.equal(await p.$eval('[data-mode="waitlist"] [data-resa-count]', (e) => e.textContent.trim()), '2');
  await p.click('#resa-list [data-resa-id="benali"] [data-resa-status="confirmed"]');
  await p.waitForFunction(() => document.querySelector('#resa-list [data-resa-id="benali"] [data-resa-status="checked_in"]'));
  assert.deepEqual(posts.at(-1), { merchant: 'resa-shop', id: 'benali', status: 'confirmed' }, 'undo goes back to confirmed');
  assert.deepEqual(errors, []);
});

await S.run('a refusal from the server is said, the card does not change', async (t) => {
  const { p, errors } = await open(t, 'fr');
  reply = { status: 409, body: { error: 'transition' } };
  try {
    await p.click('#resa-list [data-resa-id="early"] [data-resa-status="checked_in"]');
    await p.waitForFunction(() => window.__toasts.length > 0);
    assert.match((await p.evaluate(() => window.__toasts.at(-1)))[0], /réservation|Réessayez|modifiée/i);
    assert.equal(await p.$$eval('#resa-list [data-resa-id="early"] [data-resa-status="checked_in"]', (e) => e.length), 1, 'still waiting');
  } finally { reply = { status: 200, body: null }; }
  assert.deepEqual(errors, []);
});

await S.run('the booked free table carries « Réservée · 19:30 » within the hour; an occupied one does not', async (t) => {
  const { p, errors } = await open(t, 'fr');
  await p.waitForSelector('.cplan-tbl[data-table="4"] .cplan-resa');
  assert.match(await p.$eval('.cplan-tbl[data-table="4"] .cplan-resa', (e) => e.textContent.trim()), /^Réservée · 19:30$/);
  assert.match(await p.$eval('.cplan-tbl[data-table="4"]', (e) => e.getAttribute('aria-label')), /réservée 19:30, Benali/);
  assert.equal(await p.$$eval('.cplan-tbl[data-table="9"] .cplan-resa', (e) => e.length), 0, 'an occupied table keeps its state');
  /* Le plan se redessine : la marque revient, une seule fois. */
  await p.evaluate(() => { const f = document.querySelector('.cplan-tbl[data-table="4"] .cplan-face'); f.innerHTML = '<span class="cplan-num">4</span>'; });
  await p.waitForSelector('.cplan-tbl[data-table="4"] .cplan-resa');
  await new Promise((r) => setTimeout(r, 100));
  assert.equal(await p.$$eval('.cplan-tbl[data-table="4"] .cplan-resa', (e) => e.length), 1);
  /* Arrivé : la table n'attend plus personne. */
  await p.click('#resa-list [data-resa-id="benali"] [data-resa-status="checked_in"]');
  await p.waitForFunction(() => !document.querySelector('.cplan-tbl[data-table="4"] .cplan-resa'));
  assert.deepEqual(errors, []);
});

await S.run('no booking set up: nothing shows, no count on the pill', async (t) => {
  const { p, errors } = await open(t, 'fr', { v: 1, settings: { published: false }, services: [], resources: [], blocked: [], bookings: [] });
  assert.equal(await p.$$eval('#resa-list .wl-card', (e) => e.length), 0);
  assert.ok(await p.evaluate(() => { const l = document.getElementById('resa-list'); return !l || l.hidden; }), 'the block stays hidden');
  assert.ok(await p.evaluate(() => { const c = document.querySelector('[data-resa-count]'); return !c || c.hidden; }));
  assert.deepEqual(errors, []);
});

await S.run('in Arabic on a phone · Arabic labels, nothing overflows', async (t) => {
  const { p, errors } = await open(t, 'ar', DOC, { width: 375, height: 812, isMobile: true, hasTouch: true });
  const text = await p.$eval('#resa-list', (e) => e.innerText);
  assert.ok(/حجوزات/.test(text) && /وصل/.test(text), 'title and arrived button in Arabic: ' + text.slice(0, 120));
  const over = await p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  assert.ok(over <= 0, 'nothing pushes the phone page sideways (' + over + ' px)');
  const btn = await p.$eval('#resa-list [data-resa-status="checked_in"]', (b) => { const r = b.getBoundingClientRect(); return { h: r.height, l: r.left, r: r.right }; });
  assert.ok(btn.h >= 36 && btn.l >= 0 && btn.r <= 375, 'the button fits and is big enough to touch');
  assert.deepEqual(errors, []);
});

await browser.close();
server.close();
await S.finish();
