#!/usr/bin/env node
/* Clients › fiche › « Derniers événements », dans le vrai tableau de bord
 * (assets/clients-directory.js monte assets/clients-audit.js). Réseau simulé :
 * la route du journal répond deux événements ; aucune donnée réelle n'est lue.
 * Tenu ici : un compte réel voit la section sur la fiche, dans l'ordre du
 * serveur, sans erreur de page ; le module pur est tenu par client-recent-audit-test. */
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
  console.log('○ skip: puppeteer-core unavailable (client-same browser assertions not run)');
  process.exit(process.env.CI ? 1 : 0);
}
const executablePath = process.env.KIWI_CHROMIUM_BIN || [
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium',
].find((file) => fs.existsSync(file));
if (!executablePath) {
  console.log('○ skip: Chromium unavailable (client-same browser assertions not run)');
  process.exit(process.env.CI ? 1 : 0);
}

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2' };
const T0 = Date.now() - 3600000;
const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://localhost'), pathname = decodeURIComponent(url.pathname);
  if (pathname === '/kiwi-sw.js') { res.writeHead(404); res.end('disabled'); return; }
  if (pathname === '/api/clients' && url.searchParams.get('auditClient') === 'other-client') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ ok: true, next: null, events: [
      { created_ts: T0, kind: 'reward', ref: 'R-9', amount: 0, method: '', items: '{}', error: '', points_delta: 30, stamps_delta: 0 },
      { created_ts: T0 - 86400000, kind: 'purchase', ref: 'T-77', amount: 300, method: 'cash', items: '[]', error: '', points_delta: 0, stamps_delta: 0 },
    ] }));
    return;
  }
  if (pathname.startsWith('/api/')) { res.writeHead(pathname === '/api/me' ? 200 : 404, { 'Content-Type': 'application/json' }); res.end(pathname === '/api/me' ? '{"authenticated":false}' : '{"error":"not-found"}'); return; }
  const rel = pathname === '/' ? 'dashboard.html' : pathname.replace(/^\/+/, '');
  const file = path.resolve(ROOT, rel);
  if (!file.startsWith(ROOT + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) { res.writeHead(404); res.end('not found'); return; }
  res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
  fs.createReadStream(file).pipe(res);
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const browser = await puppeteer.launch({ executablePath, headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage'] });
let checks = 0;
const ok = (value, label) => { assert.ok(value, label); checks++; console.log('✓ ' + label); };
try {
    const page = await browser.newPage();
    await page.setViewport({ width: 1440, height: 1000 });
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.evaluateOnNewDocument(() => {
      const venue = { id: 'v-same-client-proof', name: 'Same Client Proof', fullDisplay: 'Same Client Proof', slug: 'same-client-proof', type: 'boutique', subtype: 'maison', custom: true, status: 'En service' };
      const day = 86400000, now = Date.now();
      const till = { id: 'till-zak', name: 'Zakariae', phone: '0612343355', email: '', city: 'Tanger', visits: 6, spend: 1840, points: 184, consent: true, consentEmail: false, source: 'caisse', firstSeen: now - 200 * day, lastSeen: now - 9 * day, updated: now, history: [] };
      const qr = { id: 'qr-zak', name: 'Zakariae', phone: '06 77 08 00 09', email: 'zak@example.test', city: '', visits: 1, spend: 120, points: 12, consent: true, consentEmail: true, source: 'wallet', firstSeen: now - 2 * day, lastSeen: now - 2 * day, updated: now, history: [] };
      const soon = new Date(now + 3 * day), bday = '1991-' + String(soon.getMonth() + 1).padStart(2, '0') + '-' + String(soon.getDate()).padStart(2, '0');
      const other = { id: 'other-client', name: 'Imane', birthday: bday, phone: '0655771144', email: '', city: '', visits: 2, spend: 300, points: 30, consent: false, consentEmail: false, source: 'caisse', firstSeen: now - 30 * day, lastSeen: now - 3 * day, updated: now, history: [] };
      localStorage.setItem('kiwiCustomVenues', JSON.stringify([venue]));
      localStorage.setItem('kiwiVenue', venue.id);
      localStorage.setItem('kiwiLiveMerchant', venue.slug);
      localStorage.setItem('kiwiLive', '1');
      localStorage.setItem('kiwiOnboarded', '1');
      localStorage.setItem('kiwi:clients:v1:' + venue.slug, JSON.stringify({ list: [till, qr, other], seq: 3 }));
    });
    // coverage: surface=dashboard locale=fr viewport=desktop
    await page.goto(`http://127.0.0.1:${server.address().port}/dashboard.html`, { waitUntil: 'load', timeout: 30000 });
    await page.waitForFunction(() => window.Kiwi?.handlers?.['clients-directory'] && window.KiwiClients?.count?.() === 3);
    await page.evaluate(() => { if (window.__kiwiLock?.hide) window.__kiwiLock.hide(); document.querySelector('.app')?.classList.remove('kw-app-hidden'); window.Kiwi.handlers['clients-directory'](); });
    await page.waitForSelector('[data-cd-id="other-client"]');
    /* The owner is signed in: the fiche reads the journal (a demo book never does). */
    await page.evaluate(() => { window.KiwiMe = { merchant: 'same-client-proof' }; });
    await page.$eval('[data-cd-id="other-client"]', (r) => r.scrollIntoView({ block: 'center' }));
    await page.click('[data-cd-id="other-client"]');
    await page.waitForSelector('[data-client-recent] [data-recent-row]', { timeout: 10000 });
    const rows = await page.$$eval('[data-client-recent] [data-recent-row]', (r) => Array.from(r).map((x) => x.innerText.replace(/\s+/g, ' ')));
    ok(rows.length === 2, 'the fiche shows the two events of the journal');
    ok(/Fidélité/.test(rows[0]) && /\+30 points/.test(rows[0]), 'newest first: the loyalty event, signed');
    ok(/Achat/.test(rows[1]) && /300 MAD/.test(rows[1]) && /T-77/.test(rows[1]), 'then the purchase, with amount and reference');
    ok(await page.$eval('[data-client-recent] .cd-history-title', (n) => n.textContent === 'Derniers événements'), 'under its title');
    ok(errors.length === 0, 'no page error (' + errors.join(' | ') + ')');
    await page.close();
} finally {
  await browser.close();
  await new Promise((resolve) => server.close(resolve));
}
console.log(`\n✓ ${checks} client-recent-audit browser checks passed`);
