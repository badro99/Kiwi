#!/usr/bin/env node
/* Rating 22, booking#A0 (tableau de bord) : les réglages des réservations
 * (assets/reservations.js) refusent d'enregistrer plus de 120 services ou
 * 120 ressources, le disent, et laissent la fenêtre ouverte ; rien n'est
 * coupé en silence (le normalize ne tronque plus). Un document déjà au-delà
 * qui ne grandit pas s'enregistre. RES_SRC remplace reservations.js (preuve rouge avant). */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { createRequire } from 'node:module';

const ROOT = path.resolve(import.meta.dirname, '..');
const require = createRequire(import.meta.url);
let puppeteer;
try {
  puppeteer = require(require.resolve('puppeteer-core', {
    paths: [path.join(ROOT, 'app'), ROOT, ...(process.env.NODE_PATH || '').split(path.delimiter)],
  }));
} catch {
  console.log('○ skip: puppeteer-core unavailable (booking-settings-limit browser assertions not run)');
  process.exit(process.env.CI ? 1 : 0);
}
const executablePath = process.env.KIWI_CHROMIUM_BIN || [
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium',
].find((file) => fs.existsSync(file));
if (!executablePath) {
  console.log('○ skip: Chromium unavailable (booking-settings-limit browser assertions not run)');
  process.exit(process.env.CI ? 1 : 0);
}

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2' };
const server = http.createServer((req, res) => {
  const pathname = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
  if (pathname === '/kiwi-sw.js') { res.writeHead(404); res.end('disabled in browser regression'); return; }
  if (pathname.startsWith('/api/')) {
    res.writeHead(pathname === '/api/me' ? 200 : 404, { 'Content-Type': 'application/json' });
    res.end(pathname === '/api/me' ? '{"authenticated":false}' : '{"error":"not-found"}');
    return;
  }
  if (pathname === '/assets/reservations.js' && process.env.RES_SRC) { res.writeHead(200, { 'Content-Type': TYPES['.js'] }); res.end(fs.readFileSync(process.env.RES_SRC)); return; }
  const rel = pathname === '/' ? 'dashboard.html' : pathname.replace(/^\/+/, '');
  const file = path.resolve(ROOT, rel);
  if (!file.startsWith(ROOT + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) { res.writeHead(404); res.end('not found'); return; }
  res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
  fs.createReadStream(file).pipe(res);
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));

const browser = await puppeteer.launch({ executablePath, headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage'] });
let checks = 0;
const ok = (value, label) => { assert.ok(value, label); checks++; console.log('  ✓ ' + label); };
try {
  const page = await browser.newPage();
  await page.setViewport({ width: 1440, height: 1000 });
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.evaluateOnNewDocument(() => {
    const venue = { id: 'v-booking-limit', name: 'Salon Preuve', fullDisplay: 'Salon Preuve', slug: 'salon-preuve', type: 'spa', custom: true, status: 'En service' };
    localStorage.setItem('kiwiCustomVenues', JSON.stringify([venue]));
    localStorage.setItem('kiwiVenue', venue.id);
    localStorage.setItem('kiwiOnboarded', '1');
    localStorage.setItem('kiwiLang', 'fr');
  });
  // coverage: surface=dashboard locale=fr viewport=desktop
  await page.goto(`http://127.0.0.1:${server.address().port}/dashboard.html`, { waitUntil: 'load', timeout: 30000 });
  /* Les fichiers de la seconde vague (assets/pages/dashboard-startup.js) redessinent la page en arrivant : on touche une fois qu'ils y sont tous. */
  await page.waitForFunction(() => window.KiwiReservations && window.Kiwi?.modal && window.Kiwi?.appPage && window.KiwiStore
    && !document.documentElement.hasAttribute('data-kiwi-later'), { timeout: 30000 });
  const seed = (n) => page.evaluate((n) => {
    if (window.__kiwiLock?.hide) window.__kiwiLock.hide();
    window.__toasts = [];
    if (!window.__realToast) { window.__realToast = window.Kiwi.toast; window.Kiwi.toast = (msg, o) => { window.__toasts.push({ msg: String(msg), type: o && o.type }); }; }
    const R = window.KiwiReservations, d = R.blank();
    d.services = Array.from({ length: n }, (_, i) => ({ id: 'svc-' + i, name: 'Soin ' + i, duration: 30, price: 0, deposit: 0, capacity: 1, resourceIds: [], active: true, updatedAt: 1 }));
    d.resources = [{ id: 'res-a', name: 'Amal', kind: 'person', capacity: 1, active: true, updatedAt: 1 }];
    R.set(d);
    return R.get().services.length;
  }, n);
  const openSettings = () => page.evaluate(() => {
    document.querySelectorAll('[data-kr-settings]').forEach((f) => f.closest('.k-modal, .modal, [role=dialog]')?.remove());
    window.KiwiReservations.render();
    const b = [...document.querySelectorAll('[data-kr-setup]')].at(-1); b.click();
    return !!document.querySelector('[data-kr-settings]');
  });
  const submit = async (addOne) => {
    const r = await page.evaluate((addOne) => {
      const form = [...document.querySelectorAll('[data-kr-settings]')].at(-1);
      window.__toasts = [];
      if (addOne) {
        [...document.querySelectorAll('[data-kr-add-service]')].at(-1).click();
        const row = [...form.querySelectorAll('[data-service-row]')].at(-1); row.querySelector('[name=name]').value = 'Soin de trop';
      }
      form.requestSubmit();
      return { rows: form.querySelectorAll('[data-service-row]').length };
    }, addOne);
    await new Promise((res) => setTimeout(res, 300));
    return { ...r, ...(await page.evaluate(() => ({ stored: window.KiwiReservations.get().services.length, open: !!document.querySelector('[data-kr-settings]') && document.querySelector('[data-kr-settings]').isConnected, toasts: window.__toasts }))) };
  };

  ok(await seed(120) === 120, 'a venue with 120 services');
  ok(await openSettings(), 'the reservations settings open');
  let r = await submit(true);
  ok(r.rows === 121 && r.stored === 120, 'a 121st service is not written (stored ' + r.stored + ')');
  ok(r.toasts.some((x) => x.type === 'error' && /Au plus 120 services et 120 ressources/.test(x.msg)), 'and the owner is told why: « Au plus 120 services et 120 ressources » (' + JSON.stringify(r.toasts) + ')');
  ok(r.open, 'the settings stay open so nothing typed is lost');

  ok(await seed(125) === 125, 'a legacy document already at 125 services is read whole, never trimmed to 120');
  ok(await openSettings(), 'its settings open');
  r = await submit(false);
  ok(r.stored === 125 && !r.toasts.some((x) => x.type === 'error'), 'saving it unchanged is allowed: it does not grow');
  ok(!errors.length, 'no page errors: ' + errors.join(' | '));
} finally {
  await browser.close();
  server.close();
}
console.log(`✓ booking-settings-limit-browser-test · ${checks} checks`);
