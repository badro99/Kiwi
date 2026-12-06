#!/usr/bin/env node
/* OrderPro · une formule dont un choix montre sa photo, jusqu'à la commande
 * acceptée (r22, orderpro#B2).
 *
 * Avant, orderpro-formula-choice-images-test lisait le code : six regex sur la
 * source (l'opt-in, la classe de la grille, l'image paresseuse, le CSS). Ici, la
 * vraie page OrderPro.html dans Chromium, téléphone, français, Design 2027, et
 * derrière elle les VRAIES routes sur SQLite : GET /api/menu (la carte publiée,
 * passée par sanitizeMenu et publicMenu), POST /api/order/session, POST
 * /api/order, puis la file du commerçant (GET /api/order/queue, session
 * propriétaire) pour lire ce qui a été accepté.
 *  1 · l'étape « Pâtes » s'affiche en cartes photo : le rigatoni (photo +
 *      opt-in) porte SA photo, paresseuse et décodée à part, chargée ; la penne
 *      (photo, opt-in refusé) n'en montre aucune, seulement son initiale ;
 *  2 · l'étape « Sauce » (photo sans opt-in, carte publiée avant l'option)
 *      reste en texte ;
 *  3 · deux colonnes sur un téléphone, une seule sous 350 px ;
 *  4 · le client choisit rigatoni et pesto, le prix suit (60 + 8), la formule
 *      part en cuisine ;
 *  5 · la commande acceptée par le serveur porte la formule et, sous elle, les
 *      deux composants choisis à leur créneau, au prix recalculé côté serveur.
 * Rouge si une photo sort sans opt-in, si les choix ne partent pas avec la
 * commande, ou si le serveur ne les retient pas. */
// coverage: surface=orderpro locale=fr viewport=phone
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { suite } from './browser-trace.mjs';
import { makeSession, sessionCookie } from '../functions/auth/_lib.js';
import { onRequestGet as menuGet } from '../functions/api/menu.js';
import { onRequestPost as sessionPost, onRequestGet as sessionGet } from '../functions/api/order/session.js';
import { onRequestPost as orderPost, onRequestGet as orderGet } from '../functions/api/order/index.js';
import { onRequestGet as queueGet } from '../functions/api/order/queue.js';

const root = process.env.KIWI_ROOT || path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let puppeteer;
try { puppeteer = createRequire(path.join(root, 'app/package.json'))('puppeteer-core'); }
catch { console.log('○ skip: puppeteer-core unavailable, browser assertions not executed'); process.exit(process.env.CI ? 1 : 0); }
const bin = process.env.KIWI_CHROMIUM_BIN || ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/chromium', '/usr/bin/google-chrome'].find(fs.existsSync);
if (!bin) { console.log('○ skip: Chromium unavailable, browser assertions not executed'); process.exit(process.env.CI ? 1 : 0); }

/* ── La base : le schéma livré, un restaurant OrderPro, sa carte publiée. ── */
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
const MERCHANT = 'formula-photo-test', env = { DB, AUTH_SECRET: 'formula-photo-test-only' }, now = Date.now();
const carte = {
  cats: [{ id: 'pates', name: 'Pâtes' }],
  items: [
    { id: 'formule', catId: 'pates', name: 'Prépare tes pâtes', price: 60, avail: true,
      formula: { slots: [
        { id: 'pasta', label: 'Pâtes', min: 1, max: 1, choices: [{ itemId: 'rigatoni' }, { itemId: 'penne' }] },
        { id: 'sauce', label: 'Sauce', min: 0, max: 1, choices: [{ itemId: 'pesto', extra: 8 }, { itemId: 'arrabbiata', extra: 6 }] },
      ] } },
    { id: 'rigatoni', catId: 'pates', name: 'Rigatoni', price: 30, avail: true, formulaOnly: true, photo: '/api/media/rigatoni.png', showPhotoInFormulas: true },
    { id: 'penne', catId: 'pates', name: 'Penne', price: 30, avail: true, formulaOnly: true, photo: '/api/media/penne.png', showPhotoInFormulas: false },
    { id: 'pesto', catId: 'pates', name: 'Pesto', price: 8, avail: true, formulaOnly: true, photo: '/api/media/pesto.png' },
    { id: 'arrabbiata', catId: 'pates', name: 'Arrabbiata', price: 6, avail: true, formulaOnly: true },
  ],
};
db.prepare('INSERT INTO accounts(id,email,name,business,salt,hash,created_ts) VALUES(?,?,?,?,?,?,?)')
  .run('formula-owner', 'formula@test.invalid', 'Test', 'Test', 's', 'h', now);
db.prepare('INSERT INTO merchant_config(merchant,features,type,account_id,updated_ts) VALUES(?,?,?,?,?)')
  .run(MERCHANT, '{"orderpro":true}', 'restaurant', 'formula-owner', now);
db.prepare('INSERT INTO order_desk(merchant,seen_ts) VALUES(?,?)').run(MERCHANT, now);
db.prepare('INSERT INTO menus(merchant,name,type,data,updated_ts) VALUES(?,?,?,?,?)')
  .run(MERCHANT, 'Pasta test', 'restaurant', JSON.stringify(carte), now);
const ownerCookie = sessionCookie(await makeSession('formula-owner', env.AUTH_SECRET)).split(';')[0];

/* ── Le serveur : fichiers statiques, et /api/* rendu par les vraies routes. ── */
const ROUTES = {
  'GET /api/menu': menuGet,
  'POST /api/order/session': sessionPost, 'GET /api/order/session': sessionGet,
  'POST /api/order': orderPost, 'GET /api/order': orderGet,
};
const PHOTO = fs.readFileSync(path.join(root, 'assets/icons/kiwi-app-180.png'));
const photosServed = [];
const orders = [];
const mime = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.json': 'application/json', '.png': 'image/png', '.webp': 'image/webp' };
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
    const response = await route({ env, request });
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
const base = `http://127.0.0.1:${server.address().port}`;
const browser = await puppeteer.launch({ executablePath: bin, headless: true, args: ['--no-sandbox', '--disable-gpu'] });
const S = suite('orderpro-formula-choice', { browser });
let checks = 0;
const check = (yes, msg, detail) => { assert.ok(yes, msg + (detail === undefined ? '' : ' · ' + JSON.stringify(detail))); checks++; console.log('  ✓ ' + msg); };
const tap = (page, sel) => page.evaluate((s) => document.querySelector(s).scrollIntoView({ block: 'center', behavior: 'instant' }), sel).then(() => page.tap(sel));
const settled = (page, sel) => page.waitForFunction((s) => {
  const p = document.querySelector(s); if (!p) return false;
  const y = Math.round(p.getBoundingClientRect().top); const same = window.__y === y; window.__y = y; return same;
}, { polling: 120, timeout: 5000 }, sel);

async function queue() {
  const response = await queueGet({ env, request: new Request(`https://kiwi.test/api/order/queue?merchant=${MERCHANT}&since=0`, { headers: { Cookie: ownerCookie } }) });
  assert.equal(response.status, 200, 'the owner reads the order queue');
  return response.json();
}

try {
  await S.run('phone FR · photo choices in a formula, chosen, sent, accepted', async (tr) => {
    const ctx = await browser.createBrowserContext(); tr.defer(() => ctx.close());
    const page = tr.watch(await ctx.newPage());
    const errors = [];
    page.on('pageerror', (e) => errors.push(String(e.message).slice(0, 200)));
    await page.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true });
    await page.evaluateOnNewDocument(() => {
      try { localStorage.setItem('kiwiSkin2027:ordering', '1'); localStorage.setItem('orderProLang', 'fr'); } catch (_) {}
      try { Object.defineProperty(navigator.serviceWorker, 'register', { value: () => new Promise(() => {}), configurable: true }); } catch (_) {}
    });
    tr.step('open the guest page at table 12');
    await page.goto(`${base}/OrderPro.html?s=${MERCHANT}&t=12`, { waitUntil: 'load' });
    await page.waitForSelector('#screen-menu.is-active [data-card="formule"]', { timeout: 15000 });
    await new Promise((r) => setTimeout(r, 2600)); /* the welcome screen fades out first */
    check(!(await page.$('[data-card="rigatoni"]')), 'formula-only pieces stay off the carte, only the formula is listed');

    tr.step('open the formula');
    await tap(page, '[data-add="formule"]');
    await page.waitForSelector('#custom-sheet.is-open .option-group', { visible: true, timeout: 5000 });
    await settled(page, '#custom-sheet .custom-scroll');
    const groups = await page.$$eval('#custom-options .option-group', (els) => els.map((g) => ({
      key: g.dataset.opt, visual: g.classList.contains('has-choice-images'),
      chips: [...g.querySelectorAll('.option-chip')].map((c) => {
        const img = c.querySelector('.option-choice-media img');
        return { id: c.dataset.choice, img: img ? { src: new URL(img.src).pathname, loading: img.loading, decoding: img.decoding } : null,
          fallback: (c.querySelector('.option-choice-fallback') || {}).textContent || '' };
      }),
    })));
    const pasta = groups.find((g) => /pasta$/.test(g.key)), sauce = groups.find((g) => /sauce$/.test(g.key));
    check(pasta && pasta.visual, 'the « Pâtes » stage, which holds an opted-in photo, is laid out as photo cards', groups);
    const rig = pasta.chips.find((c) => c.id === 'rigatoni'), pen = pasta.chips.find((c) => c.id === 'penne');
    check(rig.img && rig.img.src === '/api/media/rigatoni.png' && rig.img.loading === 'lazy' && rig.img.decoding === 'async',
      'the rigatoni card shows its own photo, lazy and decoded off the main thread', rig);
    check(!pen.img && pen.fallback === 'P', 'the penne, whose owner kept its photo out of formulas, shows its initial and no photo', pen);
    check(sauce && !sauce.visual && sauce.chips.every((c) => !c.img && !c.fallback), 'the « Sauce » stage, published before the option existed, stays text only', sauce);
    await page.waitForFunction(() => { const i = document.querySelector('.option-choice-media img'); i && i.scrollIntoView({ block: 'center' }); return i && i.complete && i.naturalWidth > 0; }, { timeout: 5000 });
    check(photosServed.includes('/api/media/rigatoni.png') && !photosServed.some((p) => /penne|pesto/.test(p)),
      'only the opted-in photo is ever fetched', photosServed);
    const columns = () => page.$eval('#custom-options .option-group.has-choice-images .option-chips', (e) => getComputedStyle(e).gridTemplateColumns.split(' ').length);
    check(await columns() === 2, 'photo choices sit two by two on a phone');
    await page.setViewport({ width: 340, height: 844, isMobile: true, hasTouch: true });
    await page.waitForFunction(() => getComputedStyle(document.querySelector('.option-group.has-choice-images .option-chips')).gridTemplateColumns.split(' ').length === 1, { timeout: 3000 }).catch(() => {});
    check(await columns() === 1, 'and one per row on a very narrow phone');
    await page.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true });

    tr.step('choose rigatoni and pesto, add the formula');
    await tap(page, `.option-group[data-opt="${pasta.key}"] .option-chip[data-choice="rigatoni"]`);
    await tap(page, `.option-group[data-opt="${sauce.key}"] .option-chip[data-choice="pesto"]`);
    const chosen = await page.$$eval('#custom-options .option-chip.is-active', (els) => els.map((e) => e.dataset.choice).sort());
    check(JSON.stringify(chosen) === '["pesto","rigatoni"]', 'both taps are held, one choice per stage', chosen);
    check(/68 MAD/.test(await page.$eval('#custom-price-value', (e) => e.textContent)), 'the price follows the paid sauce: 60 + 8 = 68 MAD');
    await tap(page, '#custom-add-btn');
    await page.waitForFunction(() => !document.querySelector('#custom-sheet.is-open'), { timeout: 5000 });

    tr.step('send the order');
    await new Promise((r) => setTimeout(r, 400)); /* the options sheet slides away first */
    await tap(page, '#cart-pill');
    await page.waitForSelector('#cart-sheet.is-open #send-btn:not([disabled])', { visible: true, timeout: 5000 });
    await settled(page, '.cart-sheet-panel');
    await tap(page, '#send-btn');
    await page.waitForFunction(() => !document.querySelector('#cart-sheet.is-open'), { timeout: 10000 }).catch(() => {});
    await new Promise((r) => setTimeout(r, 600));

    const sent = orders[orders.length - 1] || { lines: [] };
    const parent = sent.lines.find((l) => l.id === 'formule');
    const parts = sent.lines.filter((l) => l.kind === 'formula-part').map((l) => ({ id: l.id, slot: l.formulaSlotId, uid: l.formulaUid === (parent && parent.formulaUid) }));
    check(orders.length === 1 && parent && parent.kind === 'formula', 'one order goes to the real route, the formula as its own line', sent.lines);
    check(JSON.stringify(parts) === JSON.stringify([{ id: 'rigatoni', slot: 'pasta', uid: true }, { id: 'pesto', slot: 'sauce', uid: true }]),
      'under it, the two chosen pieces at their stage, bound to that formula', parts);

    const { orders: accepted = [] } = await queue();
    const order = accepted[0] || {};
    const lines = (order.lines || order.items || []).map((l) => ({ id: l.id, kind: l.kind || '', slot: l.formulaSlotId || '', price: Number(l.price) }));
    check(accepted.length === 1, 'the merchant’s queue holds the order: the server accepted it', accepted.map((o) => o.status));
    check(lines.some((l) => l.id === 'formule' && l.kind === 'formula')
      && lines.some((l) => l.id === 'rigatoni' && l.kind === 'formula-part' && l.slot === 'pasta')
      && lines.some((l) => l.id === 'pesto' && l.kind === 'formula-part' && l.slot === 'sauce')
      && !lines.some((l) => l.id === 'penne'), 'the accepted order keeps the formula and exactly the rigatoni and pesto chosen', lines);
    check(Number(order.total) === 68, 'priced by the server from the published carte: 68 MAD', order.total);
    check(errors.length === 0, 'no page error', errors);
  });
} finally {
  await browser.close().catch(() => {});
  server.close();
}
console.log(`✓ orderpro-formula-choice · ${checks} checks`);
process.exit(await S.finish({ exit: false }));
