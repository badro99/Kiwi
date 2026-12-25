#!/usr/bin/env node
/* Rating 22, loyalty#A0 et loyalty#A2 : enregistrer un programme « par produit »
 * depuis le tableau de bord (assets/features.js + assets/loyalty-product-links.js)
 * quand un catalogue n'est pas encore chargé (page paresseuse) : refusé et dit
 * (« Catalogue indisponible »), rien n'est écrit ; une fois le catalogue là, il
 * s'enregistre avec les produits liés. Le module des liens absent refuse aussi.
 * LINKS_SRC remplace loyalty-product-links.js, FEATURES_SRC features.js (preuve rouge avant). */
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
  console.log('○ skip: puppeteer-core unavailable (client-history browser assertions not run)');
  process.exit(process.env.CI ? 1 : 0);
}
const executablePath = process.env.KIWI_CHROMIUM_BIN || [
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium',
].find((file) => fs.existsSync(file));
if (!executablePath) {
  console.log('○ skip: Chromium unavailable (client-history browser assertions not run)');
  process.exit(process.env.CI ? 1 : 0);
}

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2' };
const server = http.createServer((req, res) => {
  const pathname = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
  if (pathname === '/kiwi-sw.js') { res.writeHead(404); res.end('disabled in browser regression'); return; }
  if (pathname.startsWith('/api/')) {
    res.writeHead(pathname === '/api/me' ? 200 : 404, { 'Content-Type': 'application/json' });
    res.end(pathname === '/api/me' ? '{"authenticated":false}' : '{"error":"not-found"}');
    return;
  }
  if (pathname === '/assets/loyalty-product-links.js' && process.env.LINKS_SRC) { res.writeHead(200, { 'Content-Type': TYPES['.js'] }); res.end(fs.readFileSync(process.env.LINKS_SRC)); return; }
  if (pathname === '/assets/features.js' && process.env.FEATURES_SRC) { res.writeHead(200, { 'Content-Type': TYPES['.js'] }); res.end(fs.readFileSync(process.env.FEATURES_SRC)); return; }
  const rel = pathname === '/' ? 'dashboard.html' : pathname.replace(/^\/+/, '');
  const file = path.resolve(ROOT, rel);
  if (!file.startsWith(ROOT + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) { res.writeHead(404); res.end('not found'); return; }
  res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
  fs.createReadStream(file).pipe(res);
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));

const browser = await puppeteer.launch({ executablePath, headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage'] });
let checks = 0;
const ok = (value, label) => { assert.ok(value, label); checks++; console.log('  ✓ ' + label); };
try {
  const page = await browser.newPage();
  await page.setViewport({ width: 1440, height: 1000 });
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.evaluateOnNewDocument(() => {
    const venue = { id: 'v-loyalty-proof', name: 'Boutique Preuve', fullDisplay: 'Boutique Preuve', slug: 'boutique-preuve', type: 'boutique', subtype: 'maison', custom: true, status: 'En service' };
    localStorage.setItem('kiwiCustomVenues', JSON.stringify([venue]));
    localStorage.setItem('kiwiVenue', venue.id);
    localStorage.setItem('kiwiLiveMerchant', venue.slug);
    localStorage.setItem('kiwiLive', '1');
    localStorage.setItem('kiwiOnboarded', '1');
  });
  // coverage: surface=dashboard locale=fr viewport=desktop
  await page.goto(`http://127.0.0.1:${server.address().port}/dashboard.html`, { waitUntil: 'load', timeout: 30000 });
  await page.waitForFunction(() => window.Kiwi?.handlers?.loyalty && window.KiwiClients && window.KiwiLoyaltyLinks && window.KiwiBoutiqueCatalog, { timeout: 20000 });   // le catalogue arrive après « load » : effacé trop tôt, il revenait
  /* Un carnet relié (espion) : on regarde ce que la sauvegarde écrirait. */
  await page.evaluate(() => {
    if (window.__kiwiLock?.hide) window.__kiwiLock.hide();
    window.__saved = [];
    window.KiwiClients.hasBook = () => true;
    window.KiwiClients.setConfig = (c) => { window.__saved.push(JSON.parse(JSON.stringify(c))); return c; };
    window.__realCatalog = window.KiwiBoutiqueCatalog;
    delete window.KiwiBoutiqueCatalog;   // la page n'a pas encore chargé le catalogue boutique
  });
  const attempt = async () => {
    await page.evaluate(() => { document.querySelectorAll('.k-toast, .toast, [data-toast]').forEach((n) => n.remove()); window.Kiwi.handlers.loyalty(); });
    await page.waitForSelector('input[name="m"][value="product"]', { timeout: 8000 });
    await page.evaluate(() => {
      const last = (sel) => [...document.querySelectorAll(sel)].at(-1);   // la fenêtre qui vient de s'ouvrir
      const r = last('input[name="m"][value="product"]'); r.click();
      const w = last('[data-loy="product.item"]'); if (w) { w.value = 'Café'; w.dispatchEvent(new Event('input', { bubbles: true })); }
      last('[data-activate]').click();
    });
    await new Promise((r) => setTimeout(r, 400));
    return page.evaluate(() => ({ saved: window.__saved.length, last: window.__saved.at(-1) || null, text: document.body.innerText, open: !!document.querySelector('[data-activate]') }));
  };
  let r = await attempt();
  ok(r.saved === 0, 'a shop whose boutique catalogue is not loaded yet: the per-product programme is not written');
  ok(/Catalogue indisponible, programme non enregistré/.test(r.text), 'and the owner is told « Catalogue indisponible, programme non enregistré »');
  await page.evaluate(() => { document.querySelectorAll('[data-close]').forEach((b) => b.click()); });
  await page.evaluate(() => { window.KiwiBoutiqueCatalog = { listProducts: () => [{ id: 'b-1', name: 'Café en grains' }, { id: 'b-2', name: 'Théière' }] }; });
  r = await attempt();
  ok(r.saved === 1 && r.last && r.last.model === 'product' && JSON.stringify(r.last.product.ids) === '["b-1"]', 'with the catalogue loaded the programme saves with its linked product (' + JSON.stringify({ n: r.saved, m: r.last && r.last.model, ids: r.last && r.last.product && r.last.product.ids }) + ')');
  await page.evaluate(() => { document.querySelectorAll('[data-close]').forEach((b) => b.click()); window.__links = window.KiwiLoyaltyLinks; delete window.KiwiLoyaltyLinks; });
  r = await attempt();
  ok(r.saved === 1, 'with the product-links module itself not loaded, nothing more is written');
  ok(/Catalogue indisponible/.test(r.text), 'and the refusal is said again');
  ok(!errors.length, 'no page errors: ' + errors.join(' | '));
} finally {
  await browser.close();
  server.close();
}
console.log(`✓ loyalty-catalogue-save-browser-test · ${checks} checks`);
