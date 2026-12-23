#!/usr/bin/env node
/* La langue de la caisse restaurant, choisie au comptoir, au vrai clic.
 *   node tools/caisse-restaurant-lang-browser-test.mjs
 *
 * La caissière change la langue de la caisse restaurant elle-même, au
 * comptoir. Depuis le retrait de la caisse classique (2026-12-01), le
 * sélecteur FR / EN / ع vit dans le menu de la pastille du caissier, au pied
 * du rail Design 2027 (till-frame.js, tillKitMePaint).
 *
 * La caisse est posée « appairée » sur un commerce de test qui n'existe que
 * dans la base en mémoire de ce test ; /api/menu est le VRAI gestionnaire
 * (functions/api/menu.js) sur une base SQLite bâtie depuis schema.sql. On
 * ouvre le service par le comptage du fond au pavé, puis :
 *   · la pastille du caissier ouvre un menu qui porte FR, EN et ع ;
 *   · EN au toucher : le rail, la carte et la langue de la page passent en
 *     anglais, et le choix est enregistré ;
 *   · ع au toucher : la page passe de droite à gauche, le rail passe à
 *     droite, et le choix survit à un rechargement ;
 *   · FR au toucher : tout revient en français.
 * Les mots anglais et arabes (assets/caisse-lang-words.js, 130 Ko) ne voyagent
 * que pour qui les lit : jamais pour une caisse en français, une seule fois au
 * premier changement de langue, avec la page ensuite. Et s'ils n'arrivent pas,
 * la caisse vend quand même, et le choix suivant les redemande.
 * Aucun code saisi. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';

import { tillToken, TILL_COOKIE } from '../functions/auth/_lib.js';
import * as menuApi from '../functions/api/menu.js';
import { suite } from './browser-trace.mjs';
import { openServiceFloat } from './surface-matrix-credit-lib.mjs';

const root = process.env.KIWI_ROOT || path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let puppeteer;
try { puppeteer = createRequire(path.join(root, 'app/package.json'))('puppeteer-core'); }
catch { console.log('○ skip: puppeteer-core unavailable'); process.exit(process.env.CI ? 1 : 0); }
const bin = process.env.KIWI_CHROMIUM_BIN || ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/chromium', '/usr/bin/google-chrome'].find(fs.existsSync);
if (!bin) { console.log('○ skip: Chromium unavailable'); process.exit(process.env.CI ? 1 : 0); }

const MERCHANT = 'lang-browser-bistro';
const AUTH_SECRET = 'lang-browser-secret';
const sql = new DatabaseSync(':memory:');
sql.exec(fs.readFileSync(path.join(root, 'schema.sql'), 'utf8'));
const DB = {
  prepare(query) {
    let args = [];
    const st = {
      bind(...a) { args = a.map((v) => (v === undefined ? null : v)); return st; },
      first() { const r = sql.prepare(query).get(...args); return r === undefined ? null : r; },
      all() { return { results: sql.prepare(query).all(...args) }; },
      run() { const r = sql.prepare(query).run(...args); return { success: true, meta: { changes: r.changes } }; },
    };
    return st;
  },
  async batch(statements) { const out = []; for (const s of statements) out.push(await s.run()); return out; },
};
const env = { DB, AUTH_SECRET };
const now = Date.now();
sql.prepare('INSERT INTO merchant_config (merchant, features, name, updated_ts) VALUES (?, ?, ?, ?)')
  .run(MERCHANT, '{}', 'Lang Browser Bistro', now);
const MENU = {
  cats: [{ id: 'cat_b', name: 'Boissons' }, { id: 'cat_p', name: 'Petit déjeuner' }],
  items: [
    { id: 'it_the', name: 'Thé à la menthe', price: 12, catId: 'cat_b', avail: true },
    { id: 'it_cafe', name: 'Café noir', price: 12, catId: 'cat_b', avail: true },
    { id: 'it_msemen', name: 'Msemen miel', price: 1450, catId: 'cat_p', avail: true },
  ],
};
sql.prepare('INSERT INTO menus (merchant, name, type, data, updated_ts) VALUES (?, ?, ?, ?, ?)')
  .run(MERCHANT, 'Lang Browser Bistro', 'restaurant', JSON.stringify(MENU), now);
const cookie = `${TILL_COOKIE}=${await tillToken(AUTH_SECRET, MERCHANT)}`;

const mime = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.json': 'application/json', '.png': 'image/png', '.webp': 'image/webp' };
const server = http.createServer((req, res) => {
  const p = path.resolve(root, '.' + decodeURIComponent(new URL(req.url, 'http://local').pathname));
  if (!p.startsWith(root + path.sep)) { res.writeHead(403); res.end(); return; }
  fs.readFile(p, (err, data) => { res.writeHead(err ? 404 : 200, { 'Content-Type': mime[path.extname(p)] || 'application/octet-stream' }); res.end(err ? '' : data); });
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${server.address().port}`;
const browser = await puppeteer.launch({ executablePath: bin, headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage'] });
const S = suite('caisse-restaurant-lang', { browser });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let checks = 0;
const check = (yes, msg) => { assert.ok(yes, msg); checks++; console.log('  ✓ ' + msg); };

let words = 0, wordsFail = false;   // demandes des mots de la caisse, et la panne qu'on leur fait
async function route(r) {
  const u = r.url();
  if (u.includes('/assets/caisse-lang-words.js')) { words++; if (wordsFail) return r.abort(); }
  if (!u.startsWith(base + '/api/')) return u.startsWith(base) || u.startsWith('data:') ? r.continue() : r.abort();
  const url = new URL(u);
  if (url.pathname !== '/api/menu' || r.method() !== 'GET') return r.respond({ status: 404, contentType: 'application/json', body: '{"error":"not-found"}' });
  const request = new Request(url.toString().replace(base, 'https://kiwi-os.com'), { headers: { Cookie: cookie } });
  try {
    const res = await menuApi.onRequestGet({ request, env, waitUntil() {} });
    r.respond({ status: res.status, contentType: 'application/json', body: await res.text() });
  } catch (e) { r.respond({ status: 500, contentType: 'application/json', body: JSON.stringify({ error: String(e && e.message) }) }); }
}

/* L'ouverture du service : le fond compté au pavé, puis la vente à emporter. */
const TILE = (id) => `k-menu-grid >>> [data-item="${id}"]`;
async function openService(page) {
  await page.waitForFunction(() => window.__kiwiCaisseBootedAsDemo === false, { timeout: 20000 });
  /* Un rechargement en plein service retrouve la caisse ouverte : pas
     de comptage à refaire cette fois. */
  await openServiceFloat(page, 300);
  await sleep(600);
  if (await page.evaluate(() => mode !== 'vrap')) {
    await page.click('k-rail >>> [data-id="takeaway"]');
    await page.waitForFunction(() => mode === 'vrap', { timeout: 5000 });
  }
  await page.waitForSelector(TILE('it_msemen'), { visible: true, timeout: 15000 });
}

/* Ce que la caissière lit, relevé en un passage. */
const read = (page) => page.evaluate(() => {
  const rail = document.querySelector('k-rail');
  const lab = (id) => { const n = rail && rail.shadowRoot && rail.shadowRoot.querySelector(`[data-id="${id}"]`); return n ? n.textContent.replace(/\s+/g, ' ').trim() : null; };
  const grid = document.querySelector('k-menu-grid');
  const tile = grid && grid.shadowRoot && grid.shadowRoot.querySelector('[data-item="it_cafe"]');
  const bill = document.querySelector('k-bill');
  const price = bill && bill.shadowRoot && bill.shadowRoot.querySelector('.ln .pr');
  return {
    lang: document.documentElement.getAttribute('lang'),
    dir: document.documentElement.getAttribute('dir'),
    rtl: document.body.classList.contains('kiwi-rtl'),
    saved: localStorage.getItem('kiwiCaisseLang'),
    floor: lab('floor'),
    takeaway: lab('takeaway'),
    tile: tile ? tile.textContent.replace(/\s+/g, ' ').trim() : null,
    cafeName: menuName(menuItems.find((m) => m.id === 'it_cafe')),
    cartPrice: price ? price.textContent : '',
    railLeft: rail ? rail.getBoundingClientRect().left : null,
    billLeft: bill ? bill.getBoundingClientRect().left : null,
  };
});

/* La pastille du caissier ouvre son menu ; le sélecteur de langue y est. */
async function openMe(page) {
  await page.click('k-rail >>> [data-r="cashier"]');
  await page.waitForSelector('k-popover[open] k-segmented[data-me="lang"] >>> .sg[data-v="fr"]', { visible: true, timeout: 5000 });
  await sleep(400);
}
const pressed = (page) => page.evaluate(() => {
  const seg = document.querySelector('k-popover[open] k-segmented[data-me="lang"]');
  return seg && seg.shadowRoot ? [...seg.shadowRoot.querySelectorAll('.sg')].filter((b) => b.getAttribute('aria-checked') === 'true').map((b) => b.dataset.v) : [];
});
const closeMe = async (page) => { await page.keyboard.press('Escape'); await sleep(500); };

/* Un toucher au point, comme un doigt : le bouton doit être celui qui est touché. */
async function tapLang(page, id) {
  await openMe(page);
  const pt = await page.evaluate((x) => {
    const seg = document.querySelector('k-popover[open] k-segmented[data-me="lang"]');
    const b = seg.shadowRoot.querySelector(`.sg[data-v="${x}"]`);
    const r = b.getBoundingClientRect();
    return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
  }, id);
  await page.mouse.click(pt.x, pt.y);
  await page.waitForFunction((x) => window.KiwiCaisseLang.get() === x, { timeout: 5000 }, id);
  await sleep(1200); // le balayage passe, et le rail se repeint
  const on = await pressed(page);
  await closeMe(page);
  return on;
}

try {
  await S.run('restaurant till · the language picker under the cashier pill, by real taps', async (tr) => {
    const ctx = await browser.createBrowserContext();
    tr.defer(() => ctx.close());
    const page = tr.watch(await ctx.newPage());
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.setViewport({ width: 1366, height: 900 });
    await page.setBypassServiceWorker(true);
    await page.setRequestInterception(true);
    page.on('request', (r) => { route(r); });
    await page.evaluateOnNewDocument((m) => {
      localStorage.setItem('kiwiPaired', '1');
      localStorage.setItem('kiwiLiveMerchant', m);
      localStorage.setItem('kiwiPairedVenue', JSON.stringify({ merchant: m, type: 'restaurant', name: 'Lang Browser Bistro', location: 'Casablanca' }));
      if (!sessionStorage.getItem('langTestBooted')) { localStorage.removeItem('kiwiCaisseLang'); sessionStorage.setItem('langTestBooted', '1'); }
    }, MERCHANT);

    tr.step('open a paired restaurant till');
    // coverage: surface=caisse-entry locale=fr viewport=desktop
    await page.goto(base + '/kiwi-caisse.html', { waitUntil: 'load' });
    await openService(page);
    check(true, 'a real paired restaurant till opens after the drawer is counted on the keypad');
    await page.click(TILE('it_msemen'));
    await page.waitForFunction(() => { const b = document.querySelector('k-bill'); return !!(b && b.shadowRoot && b.shadowRoot.querySelector('.ln .pr')); }, { timeout: 5000 });

    tr.step('the picker is under the cashier pill');
    await openMe(page);
    const picker = await page.evaluate(() => {
      const seg = document.querySelector('k-popover[open] k-segmented[data-me="lang"]');
      const btns = [...seg.shadowRoot.querySelectorAll('.sg')];
      return {
        count: document.querySelectorAll('k-segmented[data-me="lang"]').length,
        ids: btns.map((b) => b.dataset.v),
        reachable: btns.every((b) => { const q = b.getBoundingClientRect(); const hit = seg.shadowRoot.elementFromPoint(q.x + q.width / 2, q.y + q.height / 2); return hit === b || b.contains(hit); }),
        tall: btns.every((b) => b.getBoundingClientRect().height >= 32),
      };
    });
    check(picker.count === 1, 'exactly one language picker on the page');
    check(picker.ids.join() === 'fr,en,ar', 'it offers FR, EN and ع');
    check(picker.reachable && picker.tall, 'nothing covers its buttons and they are finger-sized');
    check((await pressed(page)).join() === 'fr', 'FR is pressed');
    await closeMe(page);
    let s = await read(page);
    check(s.lang === 'fr' && s.dir === 'ltr', 'the till starts in French');
    check(s.floor === 'Salle' && s.takeaway === 'À emporter', `the rail reads in French (« ${s.floor} », « ${s.takeaway} »)`);
    const frTile = s.tile;
    check(words === 0, 'a French till never downloads the English and Arabic words');

    tr.step('the words do not arrive: the till keeps selling, the choice is kept');
    wordsFail = true;
    let on = await tapLang(page, 'en');
    s = await read(page);
    check(words === 1 && s.saved === 'en' && on.join() === 'en', 'EN tapped with the words out of reach: the choice is saved and shown');
    check(s.tile && s.railLeft < s.billLeft && errors.length === 0, 'the menu, the rail and the bill are still there, no page error');
    wordsFail = false;
    await tapLang(page, 'fr');
    check(words === 1, 'coming back to French asks for nothing');

    tr.step('tap EN');
    on = await tapLang(page, 'en');
    s = await read(page);
    check(words === 2, 'the next choice asks for the words again');
    check(s.lang === 'en' && s.dir === 'ltr' && !s.rtl && on.join() === 'en', 'EN tapped: lang=en, left to right, EN pressed');
    check(s.saved === 'en', 'the choice is saved as the till preference (kiwiCaisseLang)');
    check(s.floor === 'Floor' && s.takeaway === 'Takeaway', `the rail is in English (« ${s.floor} », « ${s.takeaway} »)`);
    check(s.tile && s.tile.includes(s.cafeName) && (s.cafeName !== 'Café noir' ? s.tile !== frTile : true), `menu tiles use the names the menu gives in English (« ${s.cafeName} »)`);

    tr.step('tap ع');
    on = await tapLang(page, 'ar');
    s = await read(page);
    check(s.lang === 'ar' && s.dir === 'rtl' && s.rtl && on.join() === 'ar', 'ع tapped: lang=ar, right to left');
    check(s.floor === 'الصالة' && s.takeaway === 'للأخذ', 'the rail reads in Arabic');
    check(/1[\s  .,]?450/.test(s.cartPrice), `an amount on the bill keeps its digits in reading order (« ${s.cartPrice} »)`);
    check(s.railLeft > s.billLeft, 'the rail moves to the right side, the way Arabic reads');

    check(words === 2, 'one download serves both languages');

    tr.step('reload: the choice holds');
    await page.evaluateOnNewDocument(() => document.addEventListener('DOMContentLoaded', () => { window.__wordsWithPage = !!window.KiwiCaisseLang.dict(); }));
    await page.reload({ waitUntil: 'load' });
    check(words === 3 && await page.evaluate(() => window.__wordsWithPage), 'an Arabic till has its words before the page is ready');
    await openService(page);
    await sleep(800);
    s = await read(page);
    check(s.lang === 'ar' && s.dir === 'rtl' && s.floor === 'الصالة', 'after a reload the till comes back in Arabic');

    tr.step('tap FR');
    on = await tapLang(page, 'fr');
    s = await read(page);
    check(s.lang === 'fr' && s.dir === 'ltr' && !s.rtl && on.join() === 'fr' && s.saved === 'fr', 'FR tapped: back to French, left to right');
    check(s.floor === 'Salle' && s.takeaway === 'À emporter', 'the rail returns to its French labels');

    check(errors.length === 0, 'no page error' + (errors.length ? ': ' + errors.join(' | ') : ''));
    console.log(`\ncaisse-restaurant-lang-browser-test: ${checks} checks passed`);
  });
} finally {
  server.close();
  await S.finish();
}
