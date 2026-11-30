#!/usr/bin/env node
/* Hôtel · « Imprimer la version enregistrée » du dossier imprime la proforma A4
 * (assets/hotel/hotel-paper.js). Vrai Chromium, vrais clics : le module prend le
 * clic avant l'ancienne impression, relit le dossier sur le serveur (stays puis
 * billing-draft, même marchand), nomme la chambre comme le dossier l'affiche,
 * et rend la main à l'ancienne impression si le serveur ne répond pas. */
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

const draft = {
  lines: ['2026-11-23', '2026-11-24'].map((date) => ({ id: 'stay:s1:' + date, stayId: 's1', date, roomId: 'r-7f3a', label: 'Chambre double', board: 'bb', quantity: 1, amountCents: 67320, kind: 'lodging' })),
  payers: [{ id: 'account:a1', name: 'Société Test', kind: 'company', address: 'Tanger', ice: '001556854000086', amountCents: 134640 }],
  totalCents: 134640, paidCents: 0, note: '',
};
const billing = { ok: true, saved: { draft, updatedAt: 1 }, source: { rooms: [{ id: 's1', code: 'H-0042', roomId: 'r-7f3a', name: 'Luis Test', checkIn: '2026-11-23', checkOut: '2026-11-25' }], accountPayments: [] } };

const page = `<!doctype html><html lang="fr"><head><meta charset="utf-8"></head><body>
<div class="kiwi-modal"><div data-hx-dossier-body>
  <div class="hx-dossier-rooms"><article><b>Chambre double</b><span>Ch. 135 · H-0042 · Arrivé</span><button type="button" data-hx-open-stay="s1">Modifier</button></article></div>
  <form><button type="button" data-hx-print-draft>Imprimer la version enregistrée</button><button type="button" data-hx-print-draft disabled id="off">off</button></form>
</div></div>
<script>
  window.calls = []; window.oldPrints = 0; window.fail = false;
  window.KiwiVenue = { getVenue: () => 'v1', getCurrentVenueData: () => ({ slug: 'chellah-test' }) };
  window.KiwiStore = { slugFor: () => 'chellah-test' };
  window.KiwiInvoice = { getSellerBusiness: () => ({ name: 'Hotel Test', ice: '001515415000044' }), amountWords: { amountInWordsFr: () => 'mille trois cent quarante-six dirhams et quarante centimes' } };
  window.fetch = async (url) => {
    window.calls.push(String(url));
    const ok = (b) => new Response(JSON.stringify(b), { status: 200, headers: { 'content-type': 'application/json' } });
    if (String(url).startsWith('/api/hotel/stays?')) return ok({ stays: [{ id: 's1', hotel: { dossierId: 'D1' } }] });
    if (String(url).startsWith('/api/hotel/billing-draft?')) return window.fail ? new Response('{}', { status: 500 }) : ok(${JSON.stringify(billing)});
    return new Response('{}', { status: 404 });
  };
  document.querySelectorAll('[data-hx-print-draft]').forEach((b) => { b.onclick = () => { window.oldPrints++; }; });
</script>
<script src="/assets/hotel/hotel-paper.js"></script></body></html>`;

const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://x');
  if (url.pathname === '/') { res.writeHead(200, { 'content-type': 'text/html' }); res.end(page); return; }
  const rel = url.pathname.slice(1);
  if (rel.startsWith('assets/') && !rel.includes('..') && fs.existsSync(path.join(ROOT, rel))) { res.writeHead(200, { 'content-type': 'text/javascript' }); res.end(fs.readFileSync(path.join(ROOT, rel))); return; }
  res.writeHead(404); res.end();
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const port = server.address().port;
const browser = await puppeteer.launch({ executablePath: bin, headless: true, args: ['--no-sandbox'] });
const T = suite('hotel-paper-print', { browser });

async function open(t) {
  const ctx = await browser.createBrowserContext();
  t.defer(() => ctx.close());
  const p = t.watch(await ctx.newPage());
  p.errors = [];
  p.on('pageerror', (e) => p.errors.push(e.message));
  await p.goto(`http://127.0.0.1:${port}/`, { waitUntil: 'networkidle0' });
  return p;
}

await T.run('print · le dossier enregistré part en proforma, chambre nommée comme à l’écran', async (t) => {
  const p = await open(t);
  await p.click('[data-hx-print-draft]:not([disabled])');
  await p.waitForSelector('iframe[title="Facture proforma"]');
  const doc = await p.$eval('iframe[title="Facture proforma"]', (f) => f.srcdoc);
  assert.match(doc, /Facture <b>Proforma<\/b>/);
  assert.match(doc, /Bed &amp; Breakfast Ch\. 135/);
  assert.match(doc, /Résa n°<\/span> : H-0042/);
  assert.match(doc, /ICE 001556854000086/);
  const calls = await p.evaluate(() => window.calls);
  assert.deepEqual(calls.map((u) => u.split('?')[0]), ['/api/hotel/stays', '/api/hotel/billing-draft']);
  assert.match(calls[0], /merchant=chellah-test/); assert.match(calls[0], /id=s1/);
  assert.match(calls[1], /merchant=chellah-test/); assert.match(calls[1], /dossierId=D1/);
  assert.equal(await p.evaluate(() => window.oldPrints), 0, 'the old sheet is not printed too');
  assert.deepEqual(p.errors, []);
});

await T.run('fallback · sans réponse du serveur, l’ancienne impression part comme avant', async (t) => {
  const p = await open(t);
  await p.evaluate(() => { window.fail = true; });
  await p.click('[data-hx-print-draft]:not([disabled])');
  await p.waitForFunction(() => window.oldPrints === 1);
  assert.equal(await p.$('iframe[title="Facture proforma"]'), null);
  assert.deepEqual(p.errors, []);
});

await T.run('disabled · un bouton éteint (saisie en cours) ne lit rien', async (t) => {
  const p = await open(t);
  await p.$eval('#off', (b) => b.click());
  await new Promise((r) => setTimeout(r, 150));
  assert.deepEqual(await p.evaluate(() => window.calls), []);
});

await browser.close();
server.close();
await T.finish();
