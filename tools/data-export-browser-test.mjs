#!/usr/bin/env node
/* Réglages › « Exporter mes données » (assets/data-export.js). Vrai Chromium,
 * vrais clics, vrais téléchargements de blob.
 *
 * La ligne n'ouvrait qu'un toast « Export CSV généré · 22 lignes » : aucun
 * fichier (note Fable du 30 nov. 2026, 2/10). Tenu ici :
 *   - « Tout télécharger » demande les cinq CSV du serveur (/api/reports,
 *     format=csv, la boutique ouverte, douze mois au plus) ;
 *   - un fichier refusé est nommé, jamais compté comme téléchargé ;
 *   - la démo n'appelle rien et le dit ;
 *   - la page Réglages ne montre plus la bascule « Résumé WhatsApp » ni les
 *     fausses connexions Glovo / Yassir / Comptabilité. */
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

const page = `<!doctype html><html lang="fr"><head><meta charset="utf-8"></head><body>
<script>
  window.calls = []; window.toasts = []; window.saved = []; window.refuse = '';
  const real = new URLSearchParams(location.search).get('real') === '1';
  window.KiwiEnv = { isReal: () => real };
  window.KiwiCloudDoc = { currentSlug: () => 'amira-test' };
  window.Kiwi = {
    handlers: {},
    toast: (m, o) => window.toasts.push({ m, type: o && o.type, desc: o && o.desc }),
    modal: ({ body, foot }) => {
      const el = document.createElement('div'); el.className = 'kiwi-modal';
      el.innerHTML = '<div>' + body + '</div><div>' + (foot || '') + '</div>';
      document.body.appendChild(el);
      return { el, close() { el.remove(); } };
    },
  };
  const click = HTMLAnchorElement.prototype.click;
  HTMLAnchorElement.prototype.click = function () { if (this.download) { window.saved.push(this.download); return; } return click.call(this); };
  window.fetch = async (url) => {
    window.calls.push(String(url));
    const report = new URL(url, location.href).searchParams.get('report');
    if (report === window.refuse) return new Response('{"error":"forbidden"}', { status: 403 });
    return new Response('\\ufeff"a";"b"\\r\\n', { status: 200, headers: { 'content-type': 'text/csv', 'content-disposition': 'attachment; filename="kiwi-' + report + '.csv"' } });
  };
</script>
<script src="/assets/data-export.js"></script>
</body></html>`;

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
const T = suite('data-export', { browser });

async function open(t, ctx, real) {
  const p = t.watch(await ctx.newPage());
  p.errors = [];
  p.on('pageerror', (e) => p.errors.push(e.message));
  await p.goto(`http://127.0.0.1:${port}/?real=${real ? 1 : 0}`, { waitUntil: 'networkidle0' });
  await p.evaluate(() => window.Kiwi.handlers['export-my-data']());
  return p;
}

await T.run('compte réel · « Tout télécharger » sort les cinq CSV du serveur', async (t) => {
  const ctx = await browser.createBrowserContext();
  t.defer(() => ctx.close());
  const p = await open(t, ctx, true);
  await p.waitForSelector('.kiwi-modal [data-x-all]');
  await p.click('[data-x-all]');
  await p.waitForFunction(() => window.toasts.length > 0);
  const calls = await p.evaluate(() => window.calls);
  assert.equal(calls.length, 5);
  const params = calls.map((u) => new URL(u, 'http://x').searchParams);
  assert.deepEqual(params.map((q) => q.get('report')), ['summary', 'products', 'customers', 'payments', 'vat']);
  for (const q of params) {
    assert.equal(q.get('merchant'), 'amira-test');
    assert.equal(q.get('format'), 'csv');
    const days = (Date.parse(q.get('to')) - Date.parse(q.get('from'))) / 864e5;
    assert.ok(days >= 360 && days <= 366, 'twelve months, inside the server limit');
  }
  assert.deepEqual(await p.evaluate(() => window.saved), ['kiwi-summary.csv', 'kiwi-products.csv', 'kiwi-customers.csv', 'kiwi-payments.csv', 'kiwi-vat.csv']);
  const toast = (await p.evaluate(() => window.toasts))[0];
  assert.equal(toast.type, 'success');
  assert.match(toast.m, /5 fichiers téléchargés/);
  assert.deepEqual(p.errors, []);
});

await T.run('compte réel · un fichier refusé est nommé, jamais compté', async (t) => {
  const ctx = await browser.createBrowserContext();
  t.defer(() => ctx.close());
  const p = await open(t, ctx, true);
  await p.evaluate(() => { window.refuse = 'customers'; });
  await p.waitForSelector('[data-x-one="customers"]');
  await p.click('[data-x-one="customers"]');
  await p.waitForFunction(() => window.toasts.length > 0);
  const toast = (await p.evaluate(() => window.toasts))[0];
  assert.equal(toast.type, 'warning');
  assert.match(toast.desc, /Clients/);
  assert.equal(await p.$eval('[data-x-state="customers"]', (e) => e.textContent), 'Échec');
  assert.deepEqual(await p.evaluate(() => window.saved), []);
});

await T.run('démo · rien n’est demandé au serveur, et la page le dit', async (t) => {
  const ctx = await browser.createBrowserContext();
  t.defer(() => ctx.close());
  const p = await open(t, ctx, false);
  assert.deepEqual(await p.evaluate(() => window.calls), []);
  assert.equal(await p.$('.kiwi-modal'), null);
  assert.match((await p.evaluate(() => window.toasts))[0].m, /Démo : rien à exporter/);
});

await T.run('réglages · plus de bascule WhatsApp ni de fausses connexions', async () => {
  const src = fs.readFileSync(path.join(ROOT, 'assets/interactive/handlers.js'), 'utf8');
  assert.doesNotMatch(src, /Résumé quotidien 19h/);
  assert.doesNotMatch(src, /Connecté · 24 commandes|Connecté · Commandes en direct|Export automatique quotidien/);
  assert.match(src, /action: 'export-my-data'/);
});

await browser.close();
server.close();
await T.finish();
