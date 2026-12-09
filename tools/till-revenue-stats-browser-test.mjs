#!/usr/bin/env node
/* Caisse › stats du service dans la barre latérale (kiwi-caisse.html,
 * assets/staff-perms-till.js). Vrai Chromium, vraie feuille de la caisse,
 * vrai balisage de la barre latérale.
 *
 * Le « Ticket moyen » restait visible pour une personne en poste qui n'a pas
 * le droit de voir le chiffre d'affaires (note Fable du 30 nov. 2026). Tenu ici :
 *   - droits activés, la personne en poste sans « Voir le chiffre d'affaires » :
 *     la carte du ticket moyen disparaît, « Tables réglées » prend la ligne ;
 *   - la personne change (évènement kiwi-staff) et a le droit : la carte revient ;
 *   - droits jamais activés par le patron : rien ne change. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { suite } from './browser-trace.mjs';
const { partsOf } = createRequire(import.meta.url)('./stylesheet-source.cjs');   // a split stylesheet links all its parts

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let puppeteer;
try { puppeteer = createRequire(path.join(ROOT, 'app/package.json'))('puppeteer-core'); }
catch { console.log('○ skip: puppeteer-core unavailable — browser assertions not executed'); process.exit(process.env.CI ? 1 : 0); }
const bin = process.env.KIWI_CHROMIUM_BIN || process.env.CHROME_BIN || ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/chromium', '/usr/bin/google-chrome'].find(fs.existsSync);
if (!bin) { console.log('○ skip: Chromium unavailable — browser assertions not executed'); process.exit(process.env.CI ? 1 : 0); }

const shell = fs.readFileSync(path.join(ROOT, 'kiwi-caisse.html'), 'utf8');
const start = shell.indexOf('<div class="stats-section"');
const end = shell.indexOf('<div class="rail-links"', start);
assert.ok(start > 0 && end > start, 'the sidebar stats are found in kiwi-caisse.html');
const stats = shell.slice(start, end);

const page = (configured) => `<!doctype html><html lang="fr"><head><meta charset="utf-8">
${partsOf('assets/caisse-shell.css').map((f) => `<link rel="stylesheet" href="/${f}">`).join('')}</head>
<body><aside style="width:260px;display:grid;gap:6px">${stats}</aside>
<script>
  localStorage.clear();
  localStorage.setItem('kiwiPairedVenue', JSON.stringify({ merchant: 'droits-ca-fixture', name: 'TEST KIWI', type: 'restaurant' }));
  localStorage.setItem('kiwiPerms:v1:droits-ca-fixture', JSON.stringify({ configured: ${configured}, freeDiscountPct: 0, ts: Date.now(), staff: [
    { k: 'lina', n: 'Lina', perms: ['money.cash'] },
    { k: 'sara', n: 'Sara', perms: ['money.cash', 'reports.revenue'] },
  ] }));
  window.fetch = () => Promise.reject(new TypeError('offline'));
  window.KiwiStaff = { name: 'Lina' };
</script>
<script src="/assets/staff-perms-till.js"></script>
</body></html>`;

const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://x');
  if (url.pathname === '/' || url.pathname === '/off') { res.writeHead(200, { 'content-type': 'text/html' }); res.end(page(url.pathname === '/')); return; }
  const rel = url.pathname.slice(1);
  if (rel.startsWith('assets/') && !rel.includes('..') && fs.existsSync(path.join(ROOT, rel))) { res.writeHead(200, { 'content-type': rel.endsWith('.css') ? 'text/css' : rel.endsWith('.svg') ? 'image/svg+xml' : 'text/javascript' }); res.end(fs.readFileSync(path.join(ROOT, rel))); return; }
  res.writeHead(404); res.end();
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const port = server.address().port;
const browser = await puppeteer.launch({ executablePath: bin, headless: true, args: ['--no-sandbox'] });
const T = suite('till-revenue-stats', { browser });

const look = (p) => p.evaluate(() => {
  const avg = document.getElementById('stat-avg').closest('.stat-card');
  const tables = document.getElementById('stat-tables').closest('.stat-card');
  const row = tables.parentElement.getBoundingClientRect().width;
  return { avgShown: avg.getClientRects().length > 0, tablesFull: Math.abs(tables.getBoundingClientRect().width - row) < 1, txnsShown: document.getElementById('stat-txns').getClientRects().length > 0 };
});

await T.run('droits activés · sans le droit, pas de ticket moyen ; avec, il revient', async (t) => {
  const ctx = await browser.createBrowserContext();
  t.defer(() => ctx.close());
  const p = t.watch(await ctx.newPage());
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  await p.goto(`http://127.0.0.1:${port}/`, { waitUntil: 'networkidle0' });
  let v = await look(p);
  assert.equal(v.avgShown, false, 'Lina has no revenue right: the average ticket is hidden');
  assert.equal(v.tablesFull, true, 'the paid-tables card takes the whole row');
  assert.equal(v.txnsShown, true, 'the transaction count stays (no amount in it)');
  await p.evaluate(() => { window.KiwiStaff = { name: 'Sara' }; document.dispatchEvent(new CustomEvent('kiwi-staff')); });
  v = await look(p);
  assert.equal(v.avgShown, true, 'Sara has the right: the average ticket is back');
  assert.equal(v.tablesFull, false, 'the two cards share the row again');
  assert.deepEqual(errors, []);
});

await T.run('droits jamais activés · la barre latérale ne change pas', async (t) => {
  const ctx = await browser.createBrowserContext();
  t.defer(() => ctx.close());
  const p = t.watch(await ctx.newPage());
  await p.goto(`http://127.0.0.1:${port}/off`, { waitUntil: 'networkidle0' });
  const v = await look(p);
  assert.equal(v.avgShown, true);
  assert.equal(v.tablesFull, false);
});

await browser.close();
server.close();
await T.finish();
