#!/usr/bin/env node
/* « Même client » in the real dashboard client directory, on a synthetic book:
 * the same person saved at the till, then again through the QR loyalty card.
 * The owner ticks both rows, compares them side by side, keeps the till profile
 * with the QR phone, and the merge is posted once, only after the confirmation.
 * The network is stubbed: no production record is touched. */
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

const posts = [];
const SHOTS = process.env.KIWI_SHOTS || '';
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2' };
const server = http.createServer((req, res) => {
  const pathname = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
  if (pathname === '/kiwi-sw.js') { res.writeHead(404); res.end('disabled in browser regression'); return; }
  if (pathname === '/api/clients' && req.method === 'POST') {
    let raw = ''; req.on('data', (c) => { raw += c; });
    req.on('end', () => { posts.push(JSON.parse(raw)); res.writeHead(200, { 'Content-Type': 'application/json' }); res.end('{"ok":true,"mergedInto":"till-zak"}'); });
    return;
  }
  if (pathname.startsWith('/api/')) {
    res.writeHead(pathname === '/api/me' ? 200 : 404, { 'Content-Type': 'application/json' });
    res.end(pathname === '/api/me' ? '{"authenticated":false}' : '{"error":"not-found"}');
    return;
  }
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
  for (const [label, viewport] of [['desktop', { width: 1440, height: 1000 }], ['phone', { width: 390, height: 844, isMobile: true, hasTouch: true }]]) {
    posts.length = 0;
    const page = await browser.newPage();
    await page.setViewport(viewport);
    /* A finger scrolls a row up before tapping it; puppeteer does not when a
       single pixel of the row already shows (a phone card can sit right on the
       fold), so the tap scrolls it in first, at once: the page scrolls smoothly and a
       tap during the glide lands on whatever slid under it. */
    const tapRow = async (id) => { await page.$eval(`[data-cd-id="${id}"]`, (r) => r.scrollIntoView({ block: 'center', behavior: 'instant' })); await page.click(`[data-cd-id="${id}"]`); };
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
    // coverage: surface=dashboard locale=fr viewport=phone
    await page.goto(`http://127.0.0.1:${server.address().port}/dashboard.html`, { waitUntil: 'load', timeout: 30000 });
    await page.waitForFunction(() => window.Kiwi?.handlers?.['clients-directory'] && window.KiwiClients?.count?.() === 3);
    await page.evaluate(() => { if (window.__kiwiLock?.hide) window.__kiwiLock.hide(); document.querySelector('.app')?.classList.remove('kw-app-hidden'); window.Kiwi.handlers['clients-directory'](); }); // the page a user sees once the lock clears: it scrolls
    await page.waitForSelector('#cd-same');
    /* « Prochain anniversaire » (Fable, 30 Nov 2026): the one whose birthday is in three days comes first. */
    const order = () => page.$$eval('[data-cd-id]', (r) => Array.from(r).map((x) => x.getAttribute('data-cd-id')));
    ok((await order())[0] === 'till-zak', `${label}: top spend first by default`);
    await page.select('#cd-sort', 'birthday');
    ok((await order())[0] === 'other-client', `${label}: « Prochain anniversaire » puts the nearest birthday first`);
    await page.select('#cd-sort', 'spend');
    if (label === 'phone') {
      /* Phone: one card per client, inside the screen, name and spend side by side (Fable, 30 Nov 2026). */
      const card = await page.$eval('[data-cd-id="till-zak"]', (r) => { const b = r.getBoundingClientRect(), n = r.children[0].getBoundingClientRect(), s = r.children[4].getBoundingClientRect(); return { right: b.right, vw: innerWidth, sameLine: Math.abs((n.top + n.height / 2) - (s.top + s.height / 2)) < 6 && s.left > n.left, email: getComputedStyle(r.children[2]).display, head: getComputedStyle(r.closest('table').tHead).display }; });
      ok(card.right <= card.vw && card.head === 'none', `${label}: the client list is cards inside the screen, no sideways scroll`);
      ok(card.sameLine && card.email === 'none', `${label}: a card shows the name and the spend on one line, the e-mail stays on the fiche`);
    }
    await page.click('#cd-same');
    await page.waitForSelector('.cd-pickbar');
    ok(await page.$eval('[data-cd-pick-go]', (b) => b.disabled), `${label}: « Comparer » waits for two profiles`);
    await tapRow('till-zak');
    await tapRow('qr-zak');
    ok(!(await page.$('.cd-history-row')) && !(await page.$('.kiwi-modal')), `${label}: ticking a row selects it instead of opening the fiche`);
    ok(await page.$eval('.cd-pickbar b', (b) => b.textContent === '2/2'), `${label}: the bar counts 2/2`);
    ok((await page.$$('tr.cd-picked')).length === 2, `${label}: both rows show as ticked`);
    if (SHOTS) { await page.evaluate(() => document.querySelector('.app')?.classList.remove('kw-app-hidden')); await new Promise((r) => setTimeout(r, 900)); await page.screenshot({ path: path.join(SHOTS, `same-${label}-pick.png`) }); }
    await page.click('[data-cd-pick-go]');
    await page.waitForSelector('.sm-card');
    await new Promise((r) => setTimeout(r, 350));
    const sheet = await page.evaluate(() => ({
      cards: [...document.querySelectorAll('.sm-card')].map((c) => ({ id: c.getAttribute('data-sm-card'), on: c.classList.contains('on'), text: c.innerText })),
      fields: [...document.querySelectorAll('[data-sm-field]')].map((b) => b.getAttribute('data-sm-field')),
      after: document.querySelector('.sm-after')?.innerText || '',
      overflow: document.documentElement.scrollWidth > window.innerWidth,
    }));
    ok(sheet.cards.length === 2 && sheet.cards.some((c) => c.text.includes('Carte fidélité QR')), `${label}: both profiles side by side, the QR sign-up labelled`);
    ok(sheet.cards.find((c) => c.on)?.id === 'till-zak', `${label}: the till profile is kept by default`);
    ok(sheet.fields.includes('phone') && !sheet.fields.includes('email') && !sheet.fields.includes('name'), `${label}: only the differing phone asks which to keep`);
    ok(/7 visites/.test(sheet.after), `${label}: the result previews the summed visits`);
    ok(!sheet.overflow, `${label}: the sheet fits the screen`);
    await page.click('[data-sm-field="phone"][data-sm-from="qr-zak"]');
    ok(await page.$eval('.sm-after', (n) => n.innerText.includes('06 77 08 00 09')), `${label}: choosing the QR number shows it in the result`);
    if (SHOTS) await page.screenshot({ path: path.join(SHOTS, `same-${label}-compare.png`) });
    await page.click('[data-sm-go]');
    await new Promise((r) => setTimeout(r, 300));
    ok(posts.length === 0 && await page.$eval('[data-sm-go]', (b) => b.textContent.includes('Confirmer')), `${label}: nothing is sent before the confirmation`);
    await page.click('[data-sm-go]');
    await page.waitForFunction(() => !document.querySelector('.sm-card'), { timeout: 10000 });
    ok(posts.length === 1 && posts[0].merchant === 'same-client-proof', `${label}: one merge request for this store`);
    assert.deepEqual(posts[0].merge, { from: 'qr-zak', to: 'till-zak', prefer: ['phone'] }); checks++;
    console.log(`✓ ${label}: the QR profile merges into the till one, keeping the QR phone`);
    ok(await page.$eval('#cd-pickbar', (n) => n.innerHTML === ''), `${label}: the selection closes after the merge`);
    ok(errors.length === 0, `${label}: no page error (${errors.join(' | ')})`);
    await page.close();
  }
} finally {
  await browser.close();
  await new Promise((resolve) => server.close(resolve));
}
console.log(`\n✓ ${checks} client-same browser checks passed`);
