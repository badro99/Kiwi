#!/usr/bin/env node
/* Tableau de bord › « Voir plus d'analyses » (dashboard.html, le pli sous les
 * cartes du jour). Vrai Chromium, le vrai script et le vrai bouton du fichier.
 *
 * Le pli se refermait à chaque visite : le patron qui le lit tous les matins
 * devait le rouvrir à chaque fois (note Fable du 30 nov. 2026, 7/10). Tenu ici :
 *   - première visite : fermé, contenu inerte ;
 *   - ouvert une fois, il est ouvert à la visite suivante (aria-expanded,
 *     inert retiré), sur cet appareil seulement (localStorage) ;
 *   - refermé, il reste fermé ensuite ;
 *   - stockage bloqué (navigation privée) : le pli marche, il ne retient rien. */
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

const shell = fs.readFileSync(path.join(ROOT, 'dashboard.html'), 'utf8');
const s0 = shell.indexOf("  const btn  = document.querySelector('[data-dash-more-toggle]');");
const iife = shell.lastIndexOf('(function () {', s0), end = shell.indexOf('})();', s0) + 5;
assert.ok(s0 > 0 && iife > 0 && end > s0, 'the fold script is found in dashboard.html');
const script = shell.slice(iife, end);
const b0 = shell.indexOf('<button class="dash-more-toggle"');
const button = shell.slice(b0, shell.indexOf('</button>', b0) + 9);

const page = `<!doctype html><html lang="fr"><head><meta charset="utf-8"></head><body>
<div class="dash-more-wrap">${button}</div>
<div class="dash-more-clip" data-dash-more-clip><div class="dash-more" id="dash-more" data-dash-more inert>
  <div class="block">Santé</div><div class="block">Produits</div>
</div></div>
<script>${script}</script></body></html>`;
const server = http.createServer((req, res) => { res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); res.end(page); });
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const url = `http://127.0.0.1:${server.address().port}/`;
const browser = await puppeteer.launch({ executablePath: bin, headless: true, args: ['--no-sandbox'] });
const T = suite('dashboard-more-fold-memory', { browser });

const state = (p) => p.evaluate(() => ({
  open: document.querySelector('[data-dash-more-clip]').classList.contains('open'),
  expanded: document.querySelector('[data-dash-more-toggle]').getAttribute('aria-expanded'),
  inert: document.querySelector('[data-dash-more]').hasAttribute('inert'),
}));

await T.run('ouvert une fois, ouvert à la visite suivante ; refermé, il reste fermé', async (t) => {
  const ctx = await browser.createBrowserContext();
  t.defer(() => ctx.close());
  const p = t.watch(await ctx.newPage());
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  await p.goto(url, { waitUntil: 'load' });
  assert.deepEqual(await state(p), { open: false, expanded: 'false', inert: true }, 'first visit: closed');
  await p.click('[data-dash-more-toggle]');
  assert.deepEqual(await state(p), { open: true, expanded: 'true', inert: false }, 'a click opens it');
  await p.reload({ waitUntil: 'load' });
  assert.deepEqual(await state(p), { open: true, expanded: 'true', inert: false }, 'the next visit opens it');
  await p.click('[data-dash-more-toggle]');
  await p.reload({ waitUntil: 'load' });
  assert.deepEqual(await state(p), { open: false, expanded: 'false', inert: true }, 'closed again, it stays closed');
  assert.deepEqual(errors, []);
});

await T.run('stockage bloqué · le pli s’ouvre quand même, sans erreur', async (t) => {
  const ctx = await browser.createBrowserContext();
  t.defer(() => ctx.close());
  const p = t.watch(await ctx.newPage());
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  await p.evaluateOnNewDocument(() => { Object.defineProperty(window, 'localStorage', { get() { throw new Error('blocked'); } }); });
  await p.goto(url, { waitUntil: 'load' });
  await p.click('[data-dash-more-toggle]');
  assert.equal((await state(p)).open, true);
  assert.deepEqual(errors, []);
});

await browser.close();
server.close();
await T.finish();
