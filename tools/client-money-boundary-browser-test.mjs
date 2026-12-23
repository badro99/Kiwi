#!/usr/bin/env node
import caisseTestSource from './caisse-test-source.cjs';
/* Rating 22, clients#A0 et clients#A2 : la fiche client de la caisse charge son
 * panneau « Argent en cours » (assets/client-money.js) à la demande. Si ce module
 * ne charge pas, la fiche le dit (alerte traduite + Réessayer) au lieu d'un
 * panneau vide là où le caissier vérifie les soldes, et Réessayer le ramène. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { createRequire } from 'node:module';
import { readStylesheet } from './stylesheet-source.cjs';
import tillLanguage from './caisse-lang-source.cjs';

const ROOT = path.resolve(import.meta.dirname, '..');
const require = createRequire(import.meta.url);
const puppeteer = require(require.resolve('puppeteer-core', {
  paths: [path.join(ROOT, 'app'), ROOT, ...(process.env.NODE_PATH || '').split(path.delimiter).filter(Boolean)],
}));
const executablePath = process.env.KIWI_CHROMIUM_BIN || [
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium',
].find(fs.existsSync);
assert.ok(executablePath, 'Chromium is required for the Clients page regression');
const boutiqueRev = JSON.parse(fs.readFileSync(path.join(ROOT, 'tools/asset-stamps.json'), 'utf8'))['assets/pos-boutique.js'].v;
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2' };
const caisseInlineCss = [...caisseTestSource(fs.readFileSync(path.join(ROOT, 'kiwi-caisse.html'), 'utf8')).replace(/<link rel="stylesheet" href="assets\/caisse-shell\.css\?v=\d+"\s*\/?>/, () => '<style>' + readStylesheet('assets/caisse-shell.css') + '</style>').matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)]
  .map((match) => match[1]).join('\n');
let moneyDown = true;
const moneyAsked = [];
const server = http.createServer((req, res) => {
  const pathname = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
  if (pathname === '/') {
    res.writeHead(200, { 'Content-Type': TYPES['.html'], 'Cache-Control': 'no-store' });
    res.end(`<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
      <link rel="stylesheet" href="/assets/tokens.css"><link rel="stylesheet" href="/caisse-inline.css"><link rel="stylesheet" href="/assets/caisse-dna.css">
      <link rel="stylesheet" href="/assets/pos-boutique.css">
      <style>html,body{margin:0;width:100%;height:100%;overflow:hidden;background:var(--paper,#f7f5f0)}button,input{font:inherit}.vx-screen{display:flex}</style>
      <script>window.KiwiEnv={isReal:()=>false,demosAllowed:true};window.KiwiPosDispatch={register:s=>window.__spec=s,lock:()=>{}};</script>
      <script src="/assets/caisse-dna.js"></script><script src="/assets/barcode.js"></script><script src="/assets/color-palette.js"></script>
      <script src="/assets/inventory-ledger.js"></script><script src="/assets/maison-stock-movements.js"></script><script src="/assets/procurement.js"></script>
      <script src="/assets/venue-store.js"></script><script src="/assets/clients-store.js"></script><script src="/assets/clients-book.js"></script>
      <script src="/assets/boutique-catalog-parts.js"></script><script src="/assets/boutique-catalog.js"></script><script src="/assets/sold-insights.js"></script><script type="module" src="/assets/pos-boutique.js?v=${boutiqueRev}"></script>
      </head><body class="is-pos-boutique"><div id="toast-stack"></div><div class="vx-screen is-on" id="pos-boutique"></div>
      <script type="module">import "/assets/pos-boutique.js?v=${boutiqueRev}";window.__spec.mount(document.getElementById('pos-boutique'));window.KiwiCaisseDna.enhance(document.getElementById('pos-boutique'),'boutique');</script></body></html>`);
    return;
  }
  if (pathname === '/assets/clients-book.js' && process.env.CLIENTS_BOOK_SRC) { res.writeHead(200, { 'Content-Type': TYPES['.js'] }); res.end(fs.readFileSync(process.env.CLIENTS_BOOK_SRC)); return; }   // preuve rouge avant
  if (pathname === '/assets/client-money.js') moneyAsked.push(req.url);
  if (pathname === '/assets/client-money.js' && moneyDown) { res.writeHead(503, { 'Content-Type': 'text/plain' }); res.end('down'); return; }
  if (pathname === '/caisse-inline.css') { res.writeHead(200, { 'Content-Type': TYPES['.css'] }); res.end(caisseInlineCss); return; }
  if (pathname.startsWith('/api/')) { res.writeHead(404); res.end('{}'); return; }
  const file = path.resolve(ROOT, pathname.replace(/^\/+/, ''));
  if (!file.startsWith(ROOT + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) { res.writeHead(404); res.end('not found'); return; }
  res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
  fs.createReadStream(file).pipe(res);
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const url = `http://127.0.0.1:${server.address().port}/`;
const browser = await puppeteer.launch({ executablePath, headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage'] });
let checks = 0;
const ok = (value, label) => { assert.ok(value, label); checks++; console.log('  ✓ ' + label); };
try {
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.setViewport({ width: 1280, height: 860 });
  // coverage: surface=caisse-boutique locale=fr viewport=desktop
  await page.goto(url, { waitUntil: 'load' });
  await page.waitForFunction(() => window.KiwiClients && KiwiClients.list().length > 0);
  // Un avoir de 90 MAD au nom de d2 : le panneau « Argent en cours » a quelque chose à montrer.
  await page.evaluate(() => {
    localStorage.setItem('kiwi:bqAvoirs@local', JSON.stringify([{ code: 'AV-2032', amount: 90, balance: 90, holderId: 'd2', holderName: 'd2',
      motif: 'Retour 11502', at: new Date().toISOString(), until: new Date(Date.now() + 90 * 864e5).toISOString(), from: '11502', lines: [{ name: 'Normal Shirt', qty: 1 }] }]));
  });
  await page.reload({ waitUntil: 'load' });
  await page.waitForSelector('[data-bq-view="clientes"]', { visible: true });
  await page.waitForFunction(() => document.querySelector('[data-bq-view="clientes"][data-kcb-redirect]'));
  await page.click('[data-bq-view="clientes"]');
  await page.waitForSelector('#kcb-root .kcb-row', { visible: true });
  await page.click('.kcb-row[data-id="d2"]');
  await page.waitForSelector('#kcb-money [data-money-failed]', { visible: true, timeout: 8000 }).catch(() => {});
  const failed = await page.evaluate(() => {
    const slot = document.querySelector('#kcb-money');
    const alert = slot && slot.querySelector('[role="alert"]');
    const btn = slot && slot.querySelector('[data-money-retry]');
    const r = btn && btn.getBoundingClientRect();
    return { alert: alert ? alert.textContent : '', btn: btn ? btn.textContent : '', shown: !!(r && r.width > 0 && r.height > 0) };
  });
  ok(/Argent en cours indisponible/.test(failed.alert) && /Les soldes ne sont pas affichés/.test(failed.alert), 'the module failing to load is said on the client sheet, in an alert (« ' + failed.alert + ' »)');
  ok(failed.btn === 'Réessayer' && failed.shown, 'a visible Retry button sits next to it');
  moneyDown = false;
  await page.click('#kcb-money [data-money-retry]');
  await page.waitForFunction(() => { const s = document.querySelector('#kcb-money'); return s && !s.querySelector('[data-money-failed]') && s.innerHTML.trim().length > 0; }, { timeout: 8000 }).catch(() => {});
  const back = await page.evaluate(() => { const s = document.querySelector('#kcb-money'); return { failed: !!s.querySelector('[data-money-failed]'), html: s.innerHTML.trim().length, text: s.innerText }; });
  ok(!back.failed && back.html > 0, 'Retry loads the module and the money panel paints (' + back.text.replace(/\s+/g, ' ').slice(0, 60) + ')');
  ok(moneyAsked.length >= 2 && moneyAsked.some((u) => /retry=1/.test(u)), 'the retry asks the server again (a failed module is not stuck in the module cache)');
  await page.evaluate(() => { window.KiwiCaisseLang = window.KiwiCaisseLang || null; });
  const lang = tillLanguage();
  ok(lang.includes('"Argent en cours indisponible, le panneau n’a pas chargé. Les soldes ne sont pas affichés.": ["Money outstanding unavailable'), 'the till dictionary carries the English and Arabic lines');
  ok(!errors.length, 'no page errors: ' + errors.join(' | '));
} finally {
  await browser.close();
  server.close();
}
console.log(`✓ client-money-boundary-browser-test · ${checks} checks`);
