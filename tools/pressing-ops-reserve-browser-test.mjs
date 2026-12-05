#!/usr/bin/env node
/* Pressing · l'instantané du propriétaire refusé par la mémoire survit à un rechargement (r22, pressing#B0).
 * assets/pressing-ops.js:replace gardait l'instantané en mémoire seulement quand le stockage le
 * refusait : l'avertissement était juste, mais un rechargement perdait les vêtements mis à jour
 * jusqu'à ce qu'une autre copie arrive. Vrai Chromium, vrai IndexedDB, vrai rechargement de page,
 * le vrai assets/pressing-ops.js ; le stockage local refuse les écritures de l'instantané.
 * PRESSING_OPS_SRC remplace assets/pressing-ops.js (preuve rouge avant). */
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

const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://x');
  if (url.pathname === '/') {
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
    res.end(`<!doctype html><html lang="fr"><head><meta charset="utf-8"></head><body>
<script>
  window.KiwiVenue = { getCurrentVenueData: () => ({ slug: 'essai-reserve-ops' }) };
  /* The device refuses the snapshot while the tab's flag says so (it survives the reload). */
  const setItem = Storage.prototype.setItem;
  Storage.prototype.setItem = function (k, v) {
    if (this === localStorage && sessionStorage.getItem('full') === '1' && String(k).startsWith('kiwi:pressing-ops:v1:')) throw new DOMException('quota', 'QuotaExceededError');
    return setItem.call(this, k, v);
  };
</script>
<script src="/assets/pressing-ops.js"></script></body></html>`);
    return;
  }
  if (url.pathname.startsWith('/api/')) { res.writeHead(503, { 'content-type': 'application/json' }); res.end('{"error":"offline"}'); return; }
  const rel = url.pathname.slice(1);
  if (rel === 'assets/pressing-ops.js' && process.env.PRESSING_OPS_SRC) { res.writeHead(200, { 'content-type': 'text/javascript' }); res.end(fs.readFileSync(process.env.PRESSING_OPS_SRC)); return; }
  const file = path.join(ROOT, rel);
  if (rel.startsWith('assets/') && !rel.includes('..') && fs.existsSync(file)) { res.writeHead(200, { 'content-type': 'text/javascript' }); res.end(fs.readFileSync(file)); return; }
  res.writeHead(404); res.end();
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${server.address().port}/`;
const browser = await puppeteer.launch({ executablePath: bin, headless: true, args: ['--no-sandbox'] });
const T = suite('pressing-ops-reserve', { browser });

const order = (status) => ({ id: '0042', readyAt: new Date(Date.now() + 3600000).toISOString(), droppedAt: new Date().toISOString(),
  pieces: [{ pid: '0042-1', label: 'Chemise', status }, { pid: '0042-2', label: 'Pantalon', status }], pay: { paid: 0 }, total: 60 });
const replace = (page, status) => page.evaluate((o) => window.KiwiPressingOps.replace([o], { customer: () => ({ name: 'Client Réserve' }), total: (x) => x.total }), order(status));
const statuses = (page) => page.evaluate(() => window.KiwiPressingOps.summary().orders.map((o) => o.id + ':' + o.pieces.map((p) => p.status).join(',')));
const reserveCount = (page) => page.evaluate(() => new Promise((resolve) => {
  const r = indexedDB.open('kiwi-pressing-spill', 1);
  r.onupgradeneeded = () => r.result.createObjectStore('docs');
  r.onsuccess = () => { const c = r.result.transaction('docs').objectStore('docs').count(); c.onsuccess = () => { r.result.close(); resolve(c.result); }; };
  r.onerror = () => resolve(-1);
}));

await T.run('a refused snapshot is kept in the reserve, survives a reload, and leaves it once storage accepts', async (t) => {
  const ctx = await browser.createBrowserContext();
  t.defer(() => ctx.close());
  const page = t.watch(await ctx.newPage());
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(base, { waitUntil: 'load' });
  await page.waitForFunction(() => window.KiwiPressingOps);

  t.step('stored normally: garments received');
  assert.equal(await replace(page, 'recu'), true);

  t.step('storage refuses: the garments are now ready');
  await page.evaluate(() => sessionStorage.setItem('full', '1'));
  assert.equal(await replace(page, 'pret'), false, 'replace still says the device did not store it');
  assert.deepEqual(await statuses(page), ['0042:pret,pret'], 'this page sees the update');
  await new Promise((r) => setTimeout(r, 500));   // the reserve write commits

  t.step('reload (storage still full): the ready garments come back');
  await page.reload({ waitUntil: 'load' });
  await page.waitForFunction(() => window.KiwiPressingOps);
  await page.evaluate(() => window.KiwiPressingOps.reserveBack && window.KiwiPressingOps.reserveBack());
  assert.deepEqual(await statuses(page), ['0042:pret,pret'], 'after a reload the update is still there (old code fell back to the older stored copy)');
  let count = await reserveCount(page);
  assert.equal(count, 1, 'it came from the IndexedDB reserve');

  t.step('storage accepts again: stored, reserve emptied');
  await page.evaluate(() => sessionStorage.removeItem('full'));
  assert.equal(await replace(page, 'pret'), true);
  for (let i = 0; i < 20 && count > 0; i++) { count = await reserveCount(page); if (count > 0) await new Promise((r) => setTimeout(r, 100)); }
  assert.equal(count, 0, 'the reserve copy is gone once storage accepted it');
  await page.reload({ waitUntil: 'load' });
  await page.waitForFunction(() => window.KiwiPressingOps);
  assert.deepEqual(await statuses(page), ['0042:pret,pret'], 'and the stored copy is the new one');
  assert.deepEqual(errors, []);
});

server.closeAllConnections();
await new Promise((resolve) => server.close(resolve));
await browser.close();
await T.finish();
