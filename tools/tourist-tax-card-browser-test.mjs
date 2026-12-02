#!/usr/bin/env node
/* Réception d'hôtel › « Taxe de séjour » (assets/hotel/tourist-tax-card.js).
 * Vrai Chromium, vraie page posée par tourist-tax-mount.js, vrais clics, le
 * serveur joué en mémoire.
 *
 * Tenu ici :
 *   - sur un vrai hôtel, la carte se pose après le contrôle réception ;
 *   - le propriétaire voit le taux et le relevé du mois dernier, change le
 *     taux de l'hôtel et celui d'une catégorie : le serveur reçoit des
 *     centimes, une catégorie laissée vide prend le taux de l'hôtel ;
 *   - un montant illisible n'envoie rien ;
 *   - un autre mois : le total se relit ; le lien CSV suit le mois ;
 *   - une réceptionniste (relevé refusé) ne voit pas de carte ; la démo non plus. */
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

const page = (real, owner) => `<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<link rel="stylesheet" href="/assets/tokens.css"><link rel="stylesheet" href="/assets/hotel.css"><style>body{margin:0;padding:16px;background:var(--paper,#F7F5F0)}</style></head>
<body><main id="app"></main>
<script>
  window.KiwiEnv = { isReal: () => ${real} };
  window.KiwiCloudDoc = { currentSlug: () => 'riad-test' };
  window.toasts = []; window.Kiwi = { toast: (m) => window.toasts.push(m) };
  window.server = { rates: { defaultCents: 2500, byType: { 'type-ste': 4000 } }, posts: [], reads: [] };
  const months = { '2026-11': { personNights: 142, cents: 355000 }, '2026-10': { personNights: 98, cents: 245000 } };
  window.fetch = async (url, opts) => {
    const u = new URL(url, location.origin);
    if (opts && opts.method === 'POST') { const b = JSON.parse(opts.body); window.server.posts.push(b); window.server.rates = { defaultCents: b.defaultCents, byType: b.byType }; return new Response(JSON.stringify({ ok: true, rates: window.server.rates }), { status: 200 }); }
    const m = u.searchParams.get('month'); window.server.reads.push(m || 'rates');
    if (m) return ${owner} ? new Response(JSON.stringify({ ok: true, statement: months[m] || { personNights: 0, cents: 0 } }), { status: 200 }) : new Response('{"error":"unauthorized"}', { status: 401 });
    return new Response(JSON.stringify({ ok: true, rates: window.server.rates, types: [{ id: 'type-dbl', name: 'Double' }, { id: 'type-ste', name: 'Suite Atlas' }] }), { status: 200 });
  };
  Date.now = ((n) => () => n)(new Date(2026, 11, 2, 10).getTime());
</script>
<script src="/assets/hotel/tourist-tax-mount.js"></script>
<script>setTimeout(() => { document.getElementById('app').innerHTML = '<div class="hx-page"><div class="hx-strip">strip</div><div class="block hx-audit">audit</div><div class="block hx-after">after</div></div>'; }, 50);</script></body></html>`;

const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://x');
  if (url.pathname === '/owner') { res.writeHead(200, { 'content-type': 'text/html' }); res.end(page(true, true)); return; }
  if (url.pathname === '/reception') { res.writeHead(200, { 'content-type': 'text/html' }); res.end(page(true, false)); return; }
  if (url.pathname === '/demo') { res.writeHead(200, { 'content-type': 'text/html' }); res.end(page(false, true)); return; }
  const rel = url.pathname.slice(1);
  if (rel.startsWith('assets/') && !rel.includes('..') && fs.existsSync(path.join(ROOT, rel))) { res.writeHead(200, { 'content-type': rel.endsWith('.css') ? 'text/css' : 'text/javascript' }); res.end(fs.readFileSync(path.join(ROOT, rel))); return; }
  res.writeHead(404); res.end();
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const port = server.address().port;
const browser = await puppeteer.launch({ executablePath: bin, headless: true, args: ['--no-sandbox'] });
const T = suite('tourist-tax-card', { browser });
const text = (p) => p.$eval('[data-hx-tax]', (e) => e.innerText.replace(/\s+/g, ' '));
/* Real keys: select what is there, delete it, type the new value (an emptied field fires its input event). */
const setValue = async (p, sel, v) => { await p.click(sel, { clickCount: 3 }); await p.keyboard.press('Backspace'); if (v) await p.type(sel, v); };

await T.run('the owner reads and sets the rate, and opens a month', async (t) => {
  const ctx = await browser.createBrowserContext(); t.defer(() => ctx.close());
  const p = t.watch(await ctx.newPage()); const errors = []; p.on('pageerror', (e) => errors.push(e.message));
  await p.goto('http://127.0.0.1:' + port + '/owner', { waitUntil: 'networkidle0' });
  await p.waitForSelector('[data-hx-tax] [data-hxt]');
  assert.equal(await p.$eval('.hx-page', (e) => [...e.children].map((c) => c.className || c.getAttribute('data-hx-tax') !== null && 'tax').join('|')), 'hx-strip|block hx-audit|tax|block hx-after', 'the card sits right after the reception control');
  let s = await text(p);
  assert.match(s, /25,00 MAD par personne et par nuit/); assert.match(s, /142 nuitées taxées · 3\s?550,00 MAD/);
  assert.equal(await p.$eval('[data-hxt-month]', (e) => e.value), '2026-11', 'last month by default');
  assert.equal(await p.$eval('[data-hxt-type="type-ste"]', (e) => e.value), '40'); assert.equal(await p.$eval('[data-hxt-type="type-dbl"]', (e) => e.value), '');
  if (process.env.KIWI_SHOT) for (const w of [1280, 768, 390]) { await p.setViewport({ width: w, height: 900 }); await p.screenshot({ path: process.env.KIWI_SHOT + '-' + w + '.png', fullPage: true }); }

  t.step('a rate that does not read');
  await setValue(p, '[data-hxt-default]', '2x');
  await p.click('[data-hxt-save]');
  assert.equal((await p.evaluate(() => window.server.posts)).length, 0, 'nothing sent');
  assert.ok((await p.evaluate(() => window.toasts)).some((m) => /non enregistré/.test(m)));

  t.step('the hotel rate and one category');
  await setValue(p, '[data-hxt-default]', '27,5');
  await setValue(p, '[data-hxt-type="type-ste"]', '');
  await setValue(p, '[data-hxt-type="type-dbl"]', '30');
  await p.click('[data-hxt-save]');
  await p.waitForFunction(() => window.server.posts.length === 1);
  assert.deepEqual(await p.evaluate(() => window.server.posts[0]), { action: 'rates', merchant: 'riad-test', defaultCents: 2750, byType: { 'type-dbl': 3000 } }, 'centimes; the emptied category follows the hotel rate');
  await p.waitForFunction(() => /27,50 MAD par personne/.test(document.querySelector('[data-hxt-title]').textContent));
  assert.ok((await p.evaluate(() => window.toasts)).includes('Taux enregistré'));

  t.step('another month');
  await p.$eval('[data-hxt-month]', (e) => { e.value = '2026-10'; e.dispatchEvent(new Event('change', { bubbles: true })); });
  await p.waitForFunction(() => /98 nuitées taxées/.test(document.querySelector('[data-hxt-sum]').textContent));
  assert.match(await p.$eval('[data-hxt-csv]', (e) => e.getAttribute('href')), /merchant=riad-test&month=2026-10&format=csv$/);
  assert.deepEqual(errors, []);
});

await T.run('a receptionist and the demo see no card', async (t) => {
  const ctx = await browser.createBrowserContext(); t.defer(() => ctx.close());
  for (const route of ['/reception', '/demo']) {
    const p = t.watch(await ctx.newPage());
    await p.goto('http://127.0.0.1:' + port + route, { waitUntil: 'networkidle0' });
    await p.waitForSelector('.hx-audit');
    await new Promise((r) => setTimeout(r, 300));
    assert.equal(await p.$('[data-hx-tax]'), null, route + ': no card');
    if (route === '/reception') {
      await p.evaluate(() => { document.getElementById('app').innerHTML = '<div class="hx-page"><div class="block hx-audit">again</div></div>'; });
      await new Promise((r) => setTimeout(r, 300));
      assert.deepEqual(await p.evaluate(() => window.server.reads), ['2026-11'], 'refused once, not asked again on the redraw');
    } else assert.deepEqual(await p.evaluate(() => window.server.reads), [], 'the demo asks nothing');
  }
});

await browser.close(); server.close();
await T.finish();
