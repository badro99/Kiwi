#!/usr/bin/env node
/* Ventes · le panneau des copies bloquées se recharge quand son module échoue (r22, sync#B0).
 * assets/live-link.js importait assets/queue-recovery.js une seule fois et avalait l'échec :
 * un réseau qui hoquette au démarrage, et les copies de ventes à vérifier restaient sans panneau,
 * sans un mot au commerçant, au moment précis où de l'argent bloqué attend. Vrai Chromium, vrais
 * assets/live-link.js (module, avec sa file) et assets/queue-recovery.js ; le serveur refuse le
 * module de récupération selon le cas :
 *  1. deux refus puis le module : il se charge au troisième essai (nouvelle adresse à chaque fois,
 *     un import raté reste en cache pour son adresse) et le panneau montre la copie ;
 *  2. refus durable avec une copie en attente : le commerçant est prévenu (fr, puis ar), et le
 *     retour du réseau recharge le panneau ;
 *  3. refus durable sans copie : aucun message inutile.
 * LIVE_LINK_SRC remplace assets/live-link.js (preuve rouge avant). */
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

/* How the server answers the recovery module: 'ok', or the number of refusals left ('down' = always). */
let recovery = 'ok';
const asked = [];
const page = (lang) => `<!doctype html><html lang="${lang}"><head><meta charset="utf-8"></head><body>
<script>
  window.KiwiEnv = { isReal: function () { return true; } };
  localStorage.setItem('kiwiLive', '1');
  localStorage.setItem('kiwiPairedVenue', JSON.stringify({ merchant: 'essai-recuperation' }));
  /* Time runs twenty times faster for long waits: the retry back-off is seconds, not the subject. */
  var wait = window.setTimeout;
  window.setTimeout = function (fn, ms) { return wait(fn, ms >= 1000 ? ms / 20 : ms); };
  window.fetch = function () { return Promise.resolve(new Response(JSON.stringify({ sales: [], voided: [] }), { status: 200 })); };
</script>
<script src="/assets/vendor/dexie.min.js"></script>
<script src="/assets/offline-db.js"></script>
<script type="module" src="/assets/live-link.js"></script></body></html>`;

const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://x');
  if (url.pathname === '/') { res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); res.end(page(url.searchParams.get('lang') || 'fr')); return; }
  const rel = url.pathname.slice(1);
  if (rel === 'assets/queue-recovery.js') {
    asked.push(url.search);
    if (recovery === 'down' || recovery > 0) { if (recovery !== 'down') recovery--; res.writeHead(503); res.end(); return; }
  }
  if (rel === 'assets/live-link.js' && process.env.LIVE_LINK_SRC) { res.writeHead(200, { 'content-type': 'text/javascript' }); res.end(fs.readFileSync(process.env.LIVE_LINK_SRC)); return; }
  const file = path.join(ROOT, rel);
  if (rel.startsWith('assets/') && !rel.includes('..') && fs.existsSync(file)) { res.writeHead(200, { 'content-type': 'text/javascript' }); res.end(fs.readFileSync(file)); return; }
  res.writeHead(404); res.end();
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${server.address().port}/`;
const browser = await puppeteer.launch({ executablePath: bin, headless: true, args: ['--no-sandbox'] });
const T = suite('queue-recovery-load', { browser });

/* A fresh device; with `copy`, a sale copy set aside earlier waits for review. */
async function open(t, { copy, lang = 'fr' }) {
  asked.length = 0;
  const ctx = await browser.createBrowserContext();
  t.defer(() => ctx.close());
  const p = t.watch(await ctx.newPage());
  p.errors = [];
  p.on('pageerror', (e) => p.errors.push(e.message));
  if (copy) await p.evaluateOnNewDocument(() => { if (!localStorage.getItem('kiwiSaleQueue:quarantine:1764950400000')) localStorage.setItem('kiwiSaleQueue:quarantine:1764950400000', '{"id":"sale-1","total":120'); });
  await p.goto(base + '?lang=' + lang, { waitUntil: 'load' });
  await p.waitForFunction(() => window.KiwiLive);
  return p;
}
const panel = (p) => p.evaluate(() => [...document.querySelectorAll('details')].map((d) => d.innerText).join(' | '));
const notice = (p) => p.evaluate(() => [...document.querySelectorAll('p.px-note')].map((n) => n.textContent).join(' | '));

await T.run('deux refus puis le module : il se charge au troisième essai et montre la copie', async (t) => {
  recovery = 2;
  const p = await open(t, { copy: true });
  await p.waitForFunction(() => /Copies de ventes à vérifier/.test([...document.querySelectorAll('details')].map((d) => d.innerText).join(' ')), { timeout: 8000 })
    .catch(() => {});
  assert.match(await panel(p), /Copies de ventes à vérifier · 1/, 'the recovery panel shows the waiting copy (old code imported once and gave up): asked ' + JSON.stringify(asked));
  assert.equal(asked.length, 3, 'three requests: two refused, one served');
  assert.equal(new Set(asked).size, 3, 'each retry uses a fresh address: ' + JSON.stringify(asked));
  assert.equal(await notice(p), '', 'it loaded: no notice needed');
  assert.deepEqual(p.errors, []);
});

await T.run('refus durable avec une copie : le commerçant est prévenu, le retour du réseau recharge le panneau', async (t) => {
  recovery = 'down';
  const p = await open(t, { copy: true });
  await p.waitForFunction(() => document.querySelector('p.px-note'), { timeout: 8000 }).catch(() => {});
  assert.match(await notice(p), /Des copies de ventes attendent d’être vérifiées, mais leur panneau n’a pas pu se charger/, 'the merchant is told (old code said nothing)');
  assert.equal(await p.evaluate(() => document.querySelector('p.px-note').getAttribute('role')), 'status');
  assert.equal(await panel(p), '', 'the panel really is missing');
  const before = asked.length;
  assert.equal(before, 4, 'one load and three retries, then it waits for the network: ' + JSON.stringify(asked));
  recovery = 'ok';
  await p.evaluate(() => window.dispatchEvent(new Event('online')));
  await p.waitForFunction(() => document.querySelector('details'), { timeout: 8000 });
  assert.match(await panel(p), /Copies de ventes à vérifier · 1/, 'the network came back: the panel loads');
  assert.equal(asked.length, before + 1);
  assert.deepEqual(p.errors, []);
});

await T.run('refus durable, page en arabe : le message est en arabe', async (t) => {
  recovery = 'down';
  const p = await open(t, { copy: true, lang: 'ar' });
  await p.waitForFunction(() => document.querySelector('p.px-note'), { timeout: 8000 }).catch(() => {});
  assert.match(await notice(p), /نسخ من المبيعات تنتظر المراجعة/, 'Arabic notice: ' + await notice(p));
});

await T.run('refus durable sans copie en attente : aucun message', async (t) => {
  recovery = 'down';
  const p = await open(t, { copy: false });
  await p.waitForFunction((n) => n >= 4, { timeout: 8000 }, 0).catch(() => {});
  for (let i = 0; i < 40 && asked.length < 4; i++) await new Promise((r) => setTimeout(r, 50));
  await new Promise((r) => setTimeout(r, 300));
  assert.equal(asked.length, 4, 'it still retried: ' + JSON.stringify(asked));
  assert.equal(await notice(p), '', 'nothing waits: nothing said');
  assert.deepEqual(p.errors, []);
});

server.closeAllConnections();
await new Promise((resolve) => server.close(resolve));
await browser.close();
await T.finish();
