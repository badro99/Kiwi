/* La vraie page OrderPro.html derrière les vraies routes, pour les bancs Chromium.
 *
 * Une base SQLite en mémoire construite depuis schema.sql, un restaurant
 * OrderPro et sa carte publiée, un serveur HTTP qui sert les fichiers du dépôt
 * et rend /api/* par les handlers livrés (carte, session de table, commande,
 * statut). Le commerçant lit et décide par la vraie file (GET/POST
 * /api/order/queue) avec une vraie session propriétaire. Rien ne sort de la
 * machine : /api/media/* rend une image du dépôt, toute autre route répond 503. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { DatabaseSync } from 'node:sqlite';
import { makeSession, sessionCookie } from '../functions/auth/_lib.js';
import { onRequestGet as menuGet } from '../functions/api/menu.js';
import { onRequestPost as sessionPost, onRequestGet as sessionGet } from '../functions/api/order/session.js';
import { onRequestPost as orderPost, onRequestGet as orderGet } from '../functions/api/order/index.js';
import { onRequestGet as queueGet, onRequestPost as queuePost } from '../functions/api/order/queue.js';

const mime = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.json': 'application/json', '.png': 'image/png', '.webp': 'image/webp' };

export async function orderProRoutes({ root, merchant, carte }) {
  const db = new DatabaseSync(':memory:');
  db.exec(fs.readFileSync(path.join(root, 'schema.sql'), 'utf8'));
  const DB = { prepare(sql) {
    let args = [];
    return {
      bind(...values) { args = values; return this; },
      async first() { return db.prepare(sql).get(...args) || null; },
      async all() { return { results: db.prepare(sql).all(...args) }; },
      async run() { return { meta: { changes: Number(db.prepare(sql).run(...args).changes) } }; },
    };
  }, async batch(statements) {
    db.exec('BEGIN IMMEDIATE');
    try { const out = []; for (const s of statements) out.push(await s.run()); db.exec('COMMIT'); return out; }
    catch (error) { db.exec('ROLLBACK'); throw error; }
  } };
  const env = { DB, AUTH_SECRET: merchant + '-test-only' }, now = Date.now();
  db.prepare('INSERT INTO accounts(id,email,name,business,salt,hash,created_ts) VALUES(?,?,?,?,?,?,?)')
    .run(merchant + '-owner', merchant + '@test.invalid', 'Test', 'Test', 's', 'h', now);
  db.prepare('INSERT INTO merchant_config(merchant,features,type,account_id,updated_ts) VALUES(?,?,?,?,?)')
    .run(merchant, '{"orderpro":true}', 'restaurant', merchant + '-owner', now);
  db.prepare('INSERT INTO order_desk(merchant,seen_ts) VALUES(?,?)').run(merchant, now);
  db.prepare('INSERT INTO menus(merchant,name,type,data,updated_ts) VALUES(?,?,?,?,?)')
    .run(merchant, 'Test carte', 'restaurant', JSON.stringify(carte), now);
  const ownerCookie = sessionCookie(await makeSession(merchant + '-owner', env.AUTH_SECRET)).split(';')[0];

  const ROUTES = {
    'GET /api/menu': menuGet,
    'POST /api/order/session': sessionPost, 'GET /api/order/session': sessionGet,
    'POST /api/order': orderPost, 'GET /api/order': orderGet,
  };
  const PHOTO = fs.readFileSync(path.join(root, 'assets/icons/kiwi-app-180.png'));
  const photosServed = [], orders = [];
  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://x');
    if (url.pathname.startsWith('/api/media/')) {
      photosServed.push(url.pathname);
      res.writeHead(200, { 'Content-Type': 'image/png' });
      return res.end(PHOTO);
    }
    if (url.pathname.startsWith('/api/')) {
      const route = ROUTES[req.method + ' ' + url.pathname];
      if (!route) { res.writeHead(503, { 'Content-Type': 'application/json' }); return res.end('{}'); }
      const chunks = []; for await (const c of req) chunks.push(c);
      const body = Buffer.concat(chunks);
      if (req.method === 'POST' && url.pathname === '/api/order') orders.push(JSON.parse(body.toString('utf8') || '{}'));
      const request = new Request('https://kiwi.test' + req.url, { method: req.method, headers: req.headers, body: req.method === 'POST' ? body : undefined });
      const response = await route({ env, request, waitUntil() {} });
      res.writeHead(response.status, Object.fromEntries(response.headers));
      return res.end(Buffer.from(await response.arrayBuffer()));
    }
    const file = path.join(root, decodeURIComponent(url.pathname));
    if (!file.startsWith(root)) { res.writeHead(403); return res.end(); }
    fs.readFile(file, (err, data) => {
      if (err) { res.writeHead(404); return res.end(); }
      res.writeHead(200, { 'Content-Type': mime[path.extname(file)] || 'application/octet-stream' });
      res.end(data);
    });
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));

  /* Ce que le commerçant voit et décide, par la vraie file. */
  async function queue() {
    const response = await queueGet({ env, request: new Request(`https://kiwi.test/api/order/queue?merchant=${merchant}&since=0`, { headers: { Cookie: ownerCookie } }), waitUntil() {} });
    assert.equal(response.status, 200, 'the owner reads the order queue');
    return response.json();
  }
  async function decide(id, status) {
    const response = await queuePost({ env, waitUntil() {}, request: new Request('https://kiwi.test/api/order/queue', {
      method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: ownerCookie }, body: JSON.stringify({ merchant, id, status }),
    }) });
    return { http: response.status, ...await response.json() };
  }
  return {
    base: `http://127.0.0.1:${server.address().port}`, env, db, orders, photosServed, queue, decide,
    close: () => new Promise((r) => server.close(r)),
  };
}

/* Un téléphone de client à une table, en français, Design 2027, sans service worker. */
export async function openGuest({ browser, tr, base, merchant, table, ready }) {
  const ctx = await browser.createBrowserContext(); tr.defer(() => ctx.close());
  const page = tr.watch(await ctx.newPage());
  page.errors = [];
  page.on('pageerror', (e) => page.errors.push(String(e.message).slice(0, 200)));
  await page.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true });
  await page.evaluateOnNewDocument(() => {
    try { localStorage.setItem('kiwiSkin2027:ordering', '1'); localStorage.setItem('orderProLang', 'fr'); } catch (_) {}
    try { Object.defineProperty(navigator.serviceWorker, 'register', { value: () => new Promise(() => {}), configurable: true }); } catch (_) {}
  });
  tr.step(`open the guest page at table ${table}`);
  await page.goto(`${base}/OrderPro.html?s=${merchant}&t=${table}`, { waitUntil: 'load' });
  await page.waitForSelector(`#screen-menu.is-active ${ready}`, { timeout: 15000 });
  await new Promise((r) => setTimeout(r, 2600)); /* the welcome screen fades out first */
  return page;
}

export const tap = (page, sel) => page.evaluate((s) => document.querySelector(s).scrollIntoView({ block: 'center', behavior: 'instant' }), sel).then(() => page.tap(sel));
/* A sheet slides: act once it has stopped moving. */
export const settled = (page, sel) => page.waitForFunction((s) => {
  const p = document.querySelector(s); if (!p) return false;
  const y = Math.round(p.getBoundingClientRect().top); const same = window.__y === y; window.__y = y; return same;
}, { polling: 120, timeout: 5000 }, sel);

/* Panier ouvert, « Envoyer en cuisine », et la feuille refermée. */
export async function sendCart(page) {
  await new Promise((r) => setTimeout(r, 400)); /* an options sheet slides away first */
  await tap(page, '#cart-pill');
  await page.waitForSelector('#cart-sheet.is-open #send-btn:not([disabled])', { visible: true, timeout: 5000 });
  await settled(page, '.cart-sheet-panel');
  await tap(page, '#send-btn');
  await page.waitForFunction(() => !document.querySelector('#cart-sheet.is-open'), { timeout: 10000 }).catch(() => {});
  await new Promise((r) => setTimeout(r, 600));
}
