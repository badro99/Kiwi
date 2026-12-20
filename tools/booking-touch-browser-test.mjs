/* Booking · les commandes de réservation se touchent du doigt (r21, r22 booking#A2).
 * Le stepper de personnes était à 36 px, les légendes de dates et de champs à 10 px.
 * r22 : la mesure ne porte plus sur un fragment HTML écrit à la main mais sur la VRAIE
 * page booking.html, rendue par ses modules (booking.js et ses parts), parcourue comme
 * une cliente sur un téléphone de 390 px : choix du service, date et heure, coordonnées,
 * et pour un hôtel la liste des chambres avec leurs vignettes. L'API est simulée ; le
 * serveur réel est couvert par tools/booking-properties-test.mjs. Une commande ou une
 * légende qui change de balisage ou de classe est donc mesurée telle qu'elle se peint. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { suite } from './browser-trace.mjs';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(path.join(root, 'app/package.json'));
const puppeteer = require('puppeteer-core');
const bin = process.env.KIWI_CHROMIUM_BIN || ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/chromium', '/usr/bin/google-chrome'].find(fs.existsSync);
if (!bin) { console.error('Chromium unavailable'); process.exit(3); }

const DAY = 864e5;
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkqPtfDwAEtAIJ2lVPbgAAAABJRU5ErkJggg==', 'base64');
const photo = (n) => ({ url: '/api/media/riad-test/hotel-room/photo-' + n + 'abc.png', alt: 'Photo ' + n });
const mime = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.json': 'application/json' };
const server = http.createServer((rq, rs) => {
  const u = new URL(rq.url, 'http://local');
  const send = (code, body) => { rs.writeHead(code, { 'Content-Type': 'application/json' }); rs.end(JSON.stringify(body)); };
  if (u.pathname === '/api/booking') {
    const hotel = u.searchParams.get('merchant') === 'riad-test';
    if (hotel) {
      return send(200, { kind: 'hotel', name: 'Riad Test', tz: 'Africa/Casablanca', hoursSet: true, hotel: { categories: [{ id: 'dbl', name: 'Chambre double', capacity: 2, available: 3, nightly: 600, total: 1200, nights: 2,
        photos: [photo(1), photo(2), photo(3)] }] } });
    }
    const config = { name: 'Table Test', tz: 'Africa/Casablanca', hoursSet: true, services: [{ id: 'diner', name: 'Dîner', duration: 90, price: 0, maxParty: 8 }, { id: 'brunch', name: 'Brunch', duration: 60, price: 0, maxParty: 4 }] };
    if (!u.searchParams.get('service')) return send(200, config);
    const day = Date.parse(u.searchParams.get('date') + 'T00:00:00Z');
    return send(200, { ...config, slots: [12, 13, 19, 20].map((h) => ({ startAt: day + h * 36e5, endAt: day + h * 36e5 + 90 * 6e4 })) });
  }
  if (u.pathname.startsWith('/api/media/')) { rs.writeHead(200, { 'Content-Type': 'image/png' }); rs.end(PNG); return; }
  if (u.pathname.startsWith('/api/')) return send(404, { error: 'none' });
  const p = path.resolve(root, '.' + decodeURIComponent(u.pathname));
  if (!p.startsWith(root + path.sep)) { rs.writeHead(403); rs.end(); return; }
  fs.readFile(p, (err, data) => { rs.writeHead(err ? 404 : 200, { 'Content-Type': mime[path.extname(p)] || 'application/octet-stream' }); rs.end(err ? '' : data); });
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const base = `http://127.0.0.1:${server.address().port}`;
const browser = await puppeteer.launch({ executablePath: bin, headless: true, args: ['--no-sandbox', '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1'] });
const S = suite('booking-touch', { browser });

async function open(t, merchant) {
  const ctx = await browser.createBrowserContext();
  t.defer(() => ctx.close());
  const page = t.watch(await ctx.newPage());
  await page.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true });
  await page.setBypassServiceWorker(true);
  await page.evaluateOnNewDocument(() => { localStorage.setItem('kiwiBookingLang', 'fr'); });
  // coverage: surface=booking locale=fr viewport=phone
  await page.goto(base + '/booking.html?merchant=' + merchant, { waitUntil: 'load' });
  return page;
}
/* Every visible match, painted size: a control below 44 px or a caption below 12 px fails by name. */
const boxes = (page, sel) => page.$$eval(sel, (els) => els.filter((e) => e.getClientRects().length).map((e) => { const r = e.getBoundingClientRect(); return { w: Math.round(r.width * 10) / 10, h: Math.round(r.height * 10) / 10, text: (e.textContent || e.getAttribute('aria-label') || '').trim().slice(0, 24) }; }));
const fonts = (page, sel) => page.$$eval(sel, (els) => els.filter((e) => e.getClientRects().length && e.textContent.trim()).map((e) => ({ px: parseFloat(getComputedStyle(e).fontSize), text: e.textContent.trim().slice(0, 24) })));
async function touch(page, sel, min = 1) {
  const all = await boxes(page, sel);
  assert.ok(all.length >= min, `${sel}: ${all.length} rendered (expected ≥ ${min})`);
  for (const b of all) assert.ok(b.w >= 44 && b.h >= 44, `${sel} « ${b.text} » is ${b.w}x${b.h}`);
}
async function captions(page, sel, min = 1) {
  const all = await fonts(page, sel);
  assert.ok(all.length >= min, `${sel}: ${all.length} rendered (expected ≥ ${min})`);
  for (const f of all) assert.ok(f.px >= 12, `${sel} « ${f.text} » is ${f.px}px`);
}

await S.run('phone 390px: the real service flow, every control ≥ 44px and every caption ≥ 12px', async (t) => {
  const page = await open(t, 'table-test');
  await page.waitForSelector('[data-service]');
  // Step 1: services and the party stepper, as rendered by booking-service.js.
  await touch(page, '[data-service]', 2);
  await touch(page, '[data-party-dec], [data-party-inc]', 2);
  await captions(page, '.bk-party span, .bk-head span', 2);
  await page.click('[data-party-inc]');
  await page.$eval('[data-service="diner"]', (b) => b.scrollIntoView({ block: 'center' }));
  await page.click('[data-service="diner"]');
  // Step 2: dates and times.
  // In the evening today has no slot left: the page moves to tomorrow and redraws, so measure once the times are in.
  await page.waitForSelector('[data-slot]');
  await touch(page, '.bk-date', 5);
  await captions(page, '.bk-date span, .bk-date small', 10);
  await touch(page, '[data-party-dec], [data-party-inc]', 2);
  await touch(page, '[data-slot]', 4);
  // A guest scrolls the slot clear of the sticky « Retour » bar before tapping it.
  await page.$eval('[data-slot]', (b) => b.scrollIntoView({ block: 'center' }));
  await page.click('[data-slot]');
  // Step 3: the details form and the summary.
  await page.waitForSelector('.bk-form input[name=name]');
  await captions(page, '.bk-field span', 3);
  await touch(page, '.bk-form input, .bk-form button[type=submit]', 3);
  await captions(page, '.bk-summary-head, .bk-head span', 1);
  await touch(page, '.bk-lang button', 3);
});

await S.run('phone 390px: the real hotel room list, photo thumbnails ≥ 44px', async (t) => {
  const page = await open(t, 'riad-test');
  await page.waitForSelector('[data-hotel-search]');
  await page.$eval('[data-hotel-search]', (f) => f.requestSubmit ? f.requestSubmit() : f.submit());
  await page.waitForSelector('.bk-room-thumbs button');
  await touch(page, '.bk-room-thumbs button', 3);
  await captions(page, '.bk-head span', 1);
});

server.closeAllConnections();
await new Promise((resolve) => server.close(resolve));
await browser.close();
await S.finish();
