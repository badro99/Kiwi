#!/usr/bin/env node
/* Une table, deux appareils : la caisse et le téléphone du serveur travaillent
 * sur la même addition, contre les VRAIES routes du serveur.
 *
 *   node tools/shared-table-two-devices-browser-test.mjs
 *
 * Jusqu'ici, la tenue d'une addition partagée n'était prouvée que côté serveur
 * (serveur-money-properties) : aucun test ne branchait les deux pages ensemble.
 * Or functions/api/service/events.js raconte sept pannes en cinq jours sous des
 * noms différents (additions dupliquées, tables fantômes, lignes qui reviennent
 * après le paiement). Ici deux pages réelles, une caisse restaurant appairée
 * (kiwi-caisse.html, jeton de caisse signé) et l'app des serveurs
 * (kiwi-serveur.html, cookie d'employé signé), parlent à une base SQLite en
 * mémoire bâtie depuis schema.sql, par les gestionnaires de production
 * (/api/order/queue, /api/sale, /api/service/events, /api/menu, /api/store,
 * /api/employee). Aucun mock de route, aucun code saisi.
 *
 * Parcours A · le serveur ouvre la table 4 et envoie 2 msemen (28,00) ; la
 * caisse la voit, ajoute un thé (12,00) ; le serveur voit les deux et ajoute un
 * café (12,00) ; la caisse encaisse 52,00. Exigé : une ligne de vente, 52,00 au
 * centime, une visite close, trois tickets une seule fois chacun ; le téléphone
 * (qui n'a pas encore relu) ne peut PAS encaisser une seconde fois ; puis les
 * deux écrans voient la table libre, sans addition ni table fantôme.
 * Parcours B · même table, nouvelle visite : le serveur envoie, la caisse ajoute,
 * le serveur encaisse 26,00 ; la caisse voit la table libre et reste libre, sans
 * ligne qui revienne après le paiement. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

import { fixture } from './server-money-fixture.mjs';
import { suite } from './browser-trace.mjs';
import { tillToken, TILL_COOKIE, employeeToken, employeeCookie } from '../functions/auth/_lib.js';
import * as employeeApi from '../functions/api/employee.js';
import * as menuApi from '../functions/api/menu.js';
import * as pairsApi from '../functions/api/pairs.js';
import * as queueApi from '../functions/api/order/queue.js';
import * as eventsApi from '../functions/api/service/events.js';
import * as saleApi from '../functions/api/sale.js';
import * as storeApi from '../functions/api/store.js';
import { openServiceFloat } from './surface-matrix-credit-lib.mjs';

const root = process.env.KIWI_ROOT || path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let puppeteer;
try { puppeteer = createRequire(path.join(root, 'app/package.json'))('puppeteer-core'); }
catch { console.log('○ skip: puppeteer-core unavailable, browser assertions not executed'); process.exit(process.env.CI ? 1 : 0); }
const bin = process.env.KIWI_CHROMIUM_BIN || ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/chromium', '/usr/bin/google-chrome'].find(fs.existsSync);
if (!bin) { console.log('○ skip: Chromium unavailable, browser assertions not executed'); process.exit(process.env.CI ? 1 : 0); }

/* ── Le commerce de test : un restaurant inventé, base en mémoire ───────── */
const f = await fixture(root);
const { sql, env, merchant } = f;
/* Comme D1 : les lectures répondent par une promesse (la fixture rend les valeurs brutes). */
const prepare = f.DB.prepare.bind(f.DB);
f.DB.prepare = (query) => {
  const statement = prepare(query);
  for (const method of ['first', 'all']) { const run = statement[method].bind(statement); statement[method] = async (...args) => run(...args); }
  return statement;
};
const now = Date.now();
sql.prepare("UPDATE merchant_config SET type='restaurant', features=? WHERE merchant=?").run('{"orderpro":true}', merchant);
sql.prepare('INSERT INTO order_desk(merchant, seen_ts) VALUES(?, ?)').run(merchant, now);
const MENU = {
  cats: [{ id: 'cat_b', name: 'Boissons' }, { id: 'cat_p', name: 'Petit déjeuner' }],
  items: [
    { id: 'it_the', name: 'Thé à la menthe', price: 12, catId: 'cat_b', avail: true },
    { id: 'it_cafe', name: 'Café noir', price: 12, catId: 'cat_b', avail: true },
    { id: 'it_msemen', name: 'Msemen miel', price: 14, catId: 'cat_p', avail: true },
  ],
};
sql.prepare('INSERT INTO menus (merchant, name, type, data, updated_ts) VALUES (?, ?, ?, ?, ?)')
  .run(merchant, 'Bistro deux appareils', 'restaurant', JSON.stringify(MENU), now);
const doc = (feature, data) => sql.prepare('INSERT OR REPLACE INTO store_docs (merchant, feature, data, rev, updated_ts) VALUES (?, ?, ?, 1, ?)')
  .run(merchant, feature, JSON.stringify(data), now);
const PLAN = { zones: [{ id: 'z1', name: 'Salle' }], tables: [{ id: 't4', num: '4', zone: 'z1', seats: 4, shape: 'round', x: 40, y: 40, w: 90, h: 90, status: 'free', server: 'w1', servers: ['w1'] }], staff: [] };
doc('team', { members: [{ id: 'w1', firstName: 'Salma', lastName: 'Test', function: 'serveur', department: 'salle' }] });
doc('floorplan', PLAN);
doc('attendance', { entries: [{ id: 'att-1', staffId: 'w1', memberId: 'w1', name: 'Salma Test', role: 'serveur', inTs: now - 3600e3, outTs: 0 }] });
const waiterCookie = employeeCookie(await employeeToken(env.AUTH_SECRET, { merchant, staffId: 'w1', authVersion: 0 })).split(';')[0];
const tillCookie = `${TILL_COOKIE}=${await tillToken(env.AUTH_SECRET, merchant)}`;

/* ── Serveur HTTP : fichiers statiques ; les routes passent par la page ─── */
const mime = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.json': 'application/json', '.png': 'image/png', '.webp': 'image/webp' };
const server = http.createServer((req, res) => {
  const p = path.resolve(root, '.' + decodeURIComponent(new URL(req.url, 'http://local').pathname));
  if (!p.startsWith(root + path.sep)) { res.writeHead(403); res.end(); return; }
  fs.readFile(p, (err, data) => { res.writeHead(err ? 404 : 200, { 'Content-Type': mime[path.extname(p)] || 'application/octet-stream', 'Cache-Control': 'no-store' }); res.end(err ? '' : data); });
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${server.address().port}`;
const browser = await puppeteer.launch({ executablePath: bin, headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage'] });
const S = suite('shared-table-two-devices', { browser });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let checks = 0;
const check = (yes, msg) => { assert.ok(yes, msg); checks++; console.log('  ✓ ' + msg); };

const HANDLERS = {
  'GET /api/employee': employeeApi.onRequestGet, 'GET /api/menu': menuApi.onRequestGet, 'GET /api/pairs': pairsApi.onRequestGet,
  'GET /api/order/queue': queueApi.onRequestGet, 'POST /api/order/queue': queueApi.onRequestPost,
  'GET /api/service/events': eventsApi.onRequestGet, 'POST /api/service/events': eventsApi.onRequestPost,
  'POST /api/sale': saleApi.onRequestPost,
  'GET /api/store': storeApi.onRequestGet, 'POST /api/store': storeApi.onRequestPost,
};
const calls = [];   // [{ who, method, path, status }] : ce que chaque appareil a vraiment envoyé
function wire(page, who, cookie) {
  page.on('request', (r) => {
    const u = r.url();
    if (!u.startsWith(base + '/api/')) return void (u.startsWith(base) || u.startsWith('data:') ? r.continue() : r.abort());
    const url = new URL(u);
    const handler = HANDLERS[r.method() + ' ' + url.pathname];
    if (!handler) return void r.respond({ status: 404, contentType: 'application/json', body: '{"error":"not-found"}' });
    const post = r.method() === 'POST';
    const request = new Request(url.toString().replace(base, 'https://kiwi-os.com'), {
      method: r.method(), body: post ? r.postData() : undefined,
      headers: Object.assign({ Cookie: cookie, Origin: 'https://kiwi-os.com' }, post ? { 'Content-Type': 'application/json' } : {}),
    });
    const pending = [];
    Promise.resolve(handler({ request, env, waitUntil: (p) => pending.push(p) })).then(async (res) => {
      const body = await res.text();
      await Promise.allSettled(pending);
      calls.push({ who, method: r.method(), path: url.pathname, status: res.status, body: post && url.pathname === '/api/sale' ? body.slice(0, 160) : undefined });
      r.respond({ status: res.status, contentType: 'application/json', body }).catch(() => {});
    }).catch((e) => r.respond({ status: 500, contentType: 'application/json', body: JSON.stringify({ error: String(e && e.message) }) }).catch(() => {}));
  });
}

/* ── La vérité du serveur ───────────────────────────────────────────────── */
const T = '4';
const server_ = {
  tickets: () => sql.prepare("SELECT id, session_id, status, total, paid_ts, lines FROM orders WHERE merchant=? AND table_no=? AND status<>'rejected' ORDER BY rowid").all(merchant, T),
  billCents: () => server_.tickets().filter((o) => !o.paid_ts).reduce((s, o) => s + Math.round(Number(o.total) * 100), 0),
  qty: () => server_.tickets().reduce((s, o) => s + JSON.parse(o.lines).reduce((n, l) => n + (Number(l.qty ?? l.q) || 0), 0), 0),
  sales: () => sql.prepare('SELECT id, amount_cents, method, session_id, void_ts FROM sales WHERE merchant=? AND void_ts IS NULL ORDER BY rowid').all(merchant),
  openSessions: () => sql.prepare("SELECT id FROM table_sessions WHERE merchant=? AND status='open'").all(merchant),
  /* Ce que les clients lisent : l'état d'occupation du document partagé. */
  occupied: async () => {
    const request = new Request(`https://kiwi-os.com/api/service/events?merchant=${merchant}&since=0`, { headers: { Cookie: waiterCookie } });
    const res = await eventsApi.onRequestGet({ request, env, waitUntil() {} });
    const body = await res.json();
    const st = body && body.states && (body.states[T] || body.states[T.toLowerCase()]);
    return st ? st.status : null;
  },
};
const mad = (cents) => (cents / 100).toFixed(2).replace('.', ',');
const explain = () => JSON.stringify({ tickets: server_.tickets().map((o) => ({ s: o.session_id && o.session_id.slice(-4), st: o.status, t: o.total, paid: !!o.paid_ts })), sales: server_.sales().map((s) => s.amount_cents), open: server_.openSessions().length });

/* ── Les deux appareils ─────────────────────────────────────────────────── */
async function openWaiter(t) {
  const ctx = await browser.createBrowserContext(); t.defer(() => ctx.close());
  const page = t.watch(await ctx.newPage());
  page.errors = [];
  page.on('pageerror', (e) => page.errors.push('serveur: ' + e.message));
  await page.setViewport({ width: 390, height: 844 });
  await page.setBypassServiceWorker(true);
  await page.setRequestInterception(true);
  wire(page, 'serveur', waiterCookie);
  await page.evaluateOnNewDocument((m) => {
    localStorage.setItem('kiwiEmployeeMerchant', m);
    localStorage.setItem('kiwi-employee-language:' + m, 'fr');
    try { Object.defineProperty(navigator.serviceWorker, 'register', { value: () => new Promise(() => {}), configurable: true }); } catch (_) {}
  }, merchant);
  // coverage: surface=employee locale=fr viewport=phone
  await page.goto(base + '/kiwi-serveur.html', { waitUntil: 'load' });
  await page.waitForFunction(() => document.getElementById('screen-main')?.classList.contains('is-active'), { timeout: 30000 });
  await page.waitForSelector(`.table-card[data-table="${T}"]`, { visible: true, timeout: 20000 });
  return page;
}

const PHONE = { width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 2 };
async function openTill(t, viewport) {
  const ctx = await browser.createBrowserContext(); t.defer(() => ctx.close());
  const page = t.watch(await ctx.newPage());
  page.errors = [];
  page.on('pageerror', (e) => page.errors.push('caisse: ' + e.message));
  await page.setViewport(viewport || { width: 1366, height: 900 });
  await page.setBypassServiceWorker(true);
  await page.setRequestInterception(true);
  wire(page, 'caisse', tillCookie);
  await page.evaluateOnNewDocument((m, plan) => {
    localStorage.setItem('kiwiPaired', '1');
    localStorage.setItem('kiwiLiveMerchant', m);
    localStorage.setItem('kiwiCaisseLang', 'fr');
    localStorage.setItem('kiwiPairedVenue', JSON.stringify({ merchant: m, type: 'restaurant', name: 'Bistro deux appareils', location: 'Casablanca' }));
    localStorage.setItem('kiwiPlanDeSalle:slug:' + m, JSON.stringify(plan));
    try { Object.defineProperty(navigator.serviceWorker, 'register', { value: () => new Promise(() => {}), configurable: true }); } catch (_) {}
  }, merchant, PLAN);
  /* Une ouverture par appareil : la sonde de couverture compte la cellule sur la ligne qui ouvre la caisse. */
  if (viewport === PHONE) {
    // coverage: surface=caisse-restaurant locale=fr viewport=phone
    await page.goto(base + '/kiwi-caisse.html', { waitUntil: 'load' });
  } else {
    // coverage: surface=caisse-restaurant locale=fr viewport=desktop
    await page.goto(base + '/kiwi-caisse.html', { waitUntil: 'load' });
  }
  await page.waitForFunction(() => window.__kiwiCaisseBootedAsDemo === false, { timeout: 30000 });
  await openServiceFloat(page, 300);   // the 2027 till counts its drawer on the kit
  await page.waitForFunction((id) => typeof tables !== 'undefined' && !!tables[id], { timeout: 20000 }, T);
  await sleep(600);
  if (await page.evaluate(() => mode !== 'salle')) {   // la caisse s'ouvre sur « À emporter » : la salle d'un geste
    await page.click(viewport === PHONE ? 'k-tabbar >>> .it[data-id="floor"]' : 'k-rail >>> [data-id="floor"]');   // the floor, by the 2027 rail or the phone's tab bar
    await page.waitForFunction(() => mode === 'salle', { timeout: 8000 });
  }
  return page;
}

/* Un tour de synchronisation de l'appareil, puis la condition, jusqu'au délai. */
async function sees(page, tick, pred, arg, who, label) {
  const end = Date.now() + 30000;
  for (;;) {
    await page.evaluate(tick).catch(() => {});
    if (await page.evaluate(pred, arg).catch(() => false)) return;
    if (Date.now() > end) throw new Error(`${who} ne voit jamais « ${label} » ; serveur ${explain()}`);
    await sleep(1500);
  }
}
const syncWaiter = () => { try { pollServiceSync(); } catch (_) {} };
const syncTill = () => { try { KiwiOrderInbox.refresh(); } catch (_) {} };
const waiterSees = (page, pred, arg, label) => sees(page, syncWaiter, pred, arg, 'le téléphone', label);
const tillSees = (page, pred, arg, label) => sees(page, syncTill, pred, arg, 'la caisse', label);
const until = async (fn, label, ms = 20000) => { const end = Date.now() + ms; for (;;) { const v = await fn(); if (v) return v; if (Date.now() > end) throw new Error(`jamais : ${label} ; serveur ${explain()}`); await sleep(250); } };

/* Le serveur ouvre la table au vrai clic, puis prend les plats. */
async function waiterSeats(page, covers = 4) {
  await page.click(`.table-card[data-table="${T}"]`);
  await page.waitForSelector('#nt-confirm', { visible: true, timeout: 8000 });
  await sleep(400);   // la feuille monte
  await page.click('#nt-confirm');
  await page.waitForFunction(() => { const b = document.querySelector('[data-action="take-order"]'); return b && b.offsetParent; }, { timeout: 15000 }).catch(() => {});
  for (let attempt = 0; attempt < 5 && await page.evaluate(() => !!document.querySelector('[data-action="take-order"]')?.offsetParent); attempt++) {   // the poll can repaint it under the finger
    try { await page.click('[data-action="take-order"]'); break; } catch (e) { if (!/detached|not clickable|not visible/i.test(e.message)) throw e; await sleep(400); }
  }
  await page.waitForSelector('.menu-item[data-menu-id="it_msemen"]', { visible: true, timeout: 15000 });
}
/* La carte se redessine à chaque tour de synchro : un doigt qui arrive pendant le repeint retombe sur le plat suivant. */
const waiterTap = async (page, id) => {
  for (let attempt = 0; ; attempt++) {
    try { await page.click(`.menu-item[data-menu-id="${id}"]`); break; }
    catch (e) { if (attempt >= 4 || !/detached|not clickable|not visible/i.test(e.message)) throw e; await sleep(400); }
  }
  await sleep(150);
};
/* « Lancer » : svSendOrder est l'appel du bouton, et le bouton, une fois la réponse ok, lève le drapeau « non envoyée » de la table. */
const waiterSends = async (page) => {
  const res = await page.evaluate(async () => {
    const id = activeTableId || menuContextId || '4';
    const out = await svSendOrder(id);
    if (out && out.ok && !out.nothing) dirtyOrders.delete(id);
    return out;
  });
  assert.ok(res && res.ok && !res.nothing, 'le téléphone envoie la commande en cuisine : ' + JSON.stringify(res));
};

/* La caisse ajoute au vrai clic : « Ajouter des articles », un plat, « Envoyer en cuisine ». */
async function tillAdds(page, itemId) {
  await page.evaluate((id) => openTable(id), T);
  await page.waitForSelector('k-bill >>> [data-w="add-items"]', { visible: true, timeout: 10000 });   // the 2027 bill
  await page.click('k-bill >>> [data-w="add-items"]');
  await page.waitForFunction(() => mode === 'order', { timeout: 10000 });
  await page.waitForSelector(`k-menu-grid >>> [data-item="${itemId}"]`, { visible: true, timeout: 10000 });
  await page.click(`k-menu-grid >>> [data-item="${itemId}"]`);
  await sleep(200);
  await page.click('k-bill >>> [data-w="send"]');
  await page.waitForFunction(() => mode === 'salle', { timeout: 10000 });
}
/* ── La caisse sur un téléphone (r22, tables#A2) ──────────────────────────
   L'addition y est une feuille sous la barre « Addition » ; le pouce touche
   la carte de la table (sur un téléphone le plan devient des cartes,
   assets/caisse-phone.js, 6 déc. 2026), puis le bouton de l'addition. */
async function phoneTable(page) {
  if (await page.evaluate(() => mode !== 'salle')) { await page.click('k-tabbar >>> .it[data-id="floor"]'); await page.waitForFunction(() => mode === 'salle', { timeout: 8000 }); }
  const cell = `.kq-tables .kq-table[data-for="${T}"]`;
  await page.waitForSelector(cell, { visible: true, timeout: 10000 });
  await page.$eval(cell, (c) => c.scrollIntoView({ block: 'center' }));
  await page.click(cell);
  await sleep(400);
}
async function billTap(page, w) {
  const sel = `k-bill >>> [data-w="${w}"]`;
  const reachable = () => page.$eval(sel, (b) => { const r = b.getBoundingClientRect(); return r.width > 0 && r.bottom > 0 && r.top < innerHeight; }).catch(() => false);
  if (!(await reachable())) {
    await page.waitForSelector('#rp-peek', { visible: true, timeout: 8000 });
    await page.click('#rp-peek');
    await sleep(400);   // la feuille monte
  }
  await page.waitForFunction((s) => { const [host, inner] = s.split(' >>> '); const b = document.querySelector(host)?.shadowRoot?.querySelector(inner); const r = b && b.getBoundingClientRect(); return !!r && r.width > 0 && r.top < innerHeight && r.bottom > 0; }, { timeout: 8000 }, sel);
  await page.click(sel);
}
const phoneBill = (page) => page.evaluate(() => document.querySelector('k-bill').shadowRoot.textContent.replace(/\s+/g, ' '));
const phoneParts = (page) => page.evaluate(() => { const k = document.querySelector('k-split'); return k.locked() ? k.parts.map((p) => [Math.round(p.amount * 100), !!p.paid]) : k.shares().map((c) => [c, false]); });
async function phonePays(page, method) {
  await page.waitForSelector('k-split >>> [data-w="pay"]', { visible: true, timeout: 10000 });
  await page.click('k-split >>> [data-w="pay"]');
  await page.waitForSelector(`k-pay >>> [data-method="${method}"]`, { visible: true, timeout: 10000 });
  await page.click(`k-pay >>> [data-method="${method}"]`);
  if (method === 'cash') { await page.waitForSelector('k-pay >>> [data-chip]', { visible: true, timeout: 10000 }); await page.click('k-pay >>> [data-chip]'); }
  await page.waitForSelector('k-pay >>> [data-w="confirm"]', { visible: true, timeout: 10000 });
  await page.click('k-pay >>> [data-w="confirm"]');
}
const tillTotalCents = (page) => page.evaluate((id) => { openTable(id); return Math.round(currentTotal() * 100); }, T);
const tillStatus = (page) => page.evaluate((id) => (tables[id] || {}).status || 'absente', T);

try {
  await S.run('A · une addition à deux mains, encaissée à la caisse', async (t) => {
    const waiter = await openWaiter(t);
    const till = await openTill(t);

    t.step('le serveur ouvre la table 4 et envoie 2 msemen');
    await waiterSeats(waiter);
    await waiterTap(waiter, 'it_msemen'); await waiterTap(waiter, 'it_msemen');
    await waiterSends(waiter);
    await until(() => server_.tickets().length === 1, 'le premier ticket arrive au serveur');
    check(server_.billCents() === 2800, `le serveur tient 28,00 après l'envoi du téléphone (${mad(server_.billCents())})`);
    const visit = server_.tickets()[0].session_id;
    check(!!visit && server_.openSessions().length === 1, 'une seule visite ouverte sur la table');

    t.step('la caisse voit la table du serveur');
    await tillSees(till, (id) => !!tables[id] && tables[id].status !== 'khawya', T, 'la table 4 occupée');
    await until(async () => (await tillTotalCents(till)) === 2800, 'la caisse affiche 28,00');
    check(await tillTotalCents(till) === 2800, "la caisse affiche l'addition du téléphone : 28,00");

    t.step('la caisse ajoute un thé');
    await tillAdds(till, 'it_the');
    await until(() => server_.tickets().length === 2, 'le ticket de la caisse arrive au serveur');
    check(server_.tickets().every((o) => o.session_id === visit), 'le ticket de la caisse rejoint la MÊME visite');
    check(server_.billCents() === 4000, `le serveur tient 40,00 (${mad(server_.billCents())})`);

    t.step('le téléphone voit le thé, ajoute un café');
    await waiterSees(waiter, (a) => Math.round(getTableTotal('4') * 100) === a, 4000, "l'addition à 40,00");
    check(await waiter.evaluate(() => Math.round(getTableTotal('4') * 100)) === 4000, "le téléphone affiche l'addition de la caisse : 40,00");
    await waiter.evaluate(() => { menuContextId = '4'; activeTableId = '4'; });
    await waiterTap(waiter, 'it_cafe');
    await waiterSends(waiter);
    await until(() => server_.tickets().length === 3, 'le troisième ticket arrive au serveur');
    check(server_.billCents() === 5200 && server_.qty() === 4, `trois tickets, quatre plats, 52,00, chacun une seule fois (${mad(server_.billCents())}, ${server_.qty()} plats)`);
    check(server_.openSessions().length === 1, 'toujours une seule visite ouverte');

    t.step('les deux écrans s’accordent sur 52,00');
        await until(async () => (await tillTotalCents(till)) === 5200, 'la caisse affiche 52,00');
    await waiterSees(waiter, (a) => Math.round(getTableTotal('4') * 100) === a, 5200, "l'addition à 52,00");
    check(true, 'caisse et téléphone affichent la même addition : 52,00');

    /* The phone's picture of the table, kept as it is now: the 2027 payment takes longer
       than the classic one did, and the phone's next poll used to land before its stale
       try, so it never asked the server at all (2 Dec 2026). */
    await waiter.evaluate((id) => { window.__heldView = { t: JSON.parse(JSON.stringify(tables[id])), o: JSON.parse(JSON.stringify(tableOrders[id] || [])), s: serviceTableSessions.get(id) }; }, '4');
    t.step('la caisse encaisse en espèces');
    await till.evaluate((id) => openTable(id), T);
    /* Design 2027: the bill's Encaisser, then Espèces, the exact amount, Confirmer (k-pay). */
    await till.waitForSelector('k-bill >>> [data-w="pay"]', { visible: true, timeout: 10000 });
    await till.click('k-bill >>> [data-w="pay"]');
    await till.waitForSelector('k-pay >>> [data-method="cash"]', { visible: true, timeout: 10000 });
    await till.click('k-pay >>> [data-method="cash"]');
    await till.waitForSelector('k-pay >>> [data-chip]', { visible: true, timeout: 10000 });
    await till.click('k-pay >>> [data-chip]');
    await till.click('k-pay >>> [data-w="confirm"]');
    await until(() => server_.sales().length === 1, "la vente arrive au serveur");
    const sale = server_.sales()[0];
    check(sale.amount_cents === 5200 && sale.method === 'cash', `une vente de 52,00 au centime (${mad(sale.amount_cents)})`);
    /* Un encaissement de caisse peut ne pas nommer la visite (le serveur la retrouve par la table) : ce qui compte, c'est qu'il ne la contredise pas. */
    check(!sale.session_id || sale.session_id === visit, 'elle ne contredit pas la visite des trois tickets');
    await until(() => server_.openSessions().length === 0, 'la visite se ferme');
    check(server_.tickets().every((o) => !!o.paid_ts), 'les trois tickets sont soldés, aucun ne reste dû');

    t.step('le téléphone, qui n’avait pas relu, tente d’encaisser la même table');
    /* Le téléphone reste sur son ancienne image (il a tenu l'addition à 52,00 sans savoir que la caisse l'a soldée) : on le tente avant son prochain tour. */
    const salesBeforeStale = server_.sales().length;
    const stale = await waiter.evaluate((id) => { const v = window.__heldView; tables[id] = v.t; tableOrders[id] = v.o; if (v.s) serviceTableSessions.set(id, v.s); return markTablePaid(id, 'cash'); }, '4');
    await sleep(500);
    const extra = server_.sales().length - salesBeforeStale;
    /* Ancien défaut connu : /api/sale laissait le téléphone solder une visite que la caisse venait de clore, tickets payés, avec son propre identifiant de vente : l'addition comptée deux fois. Le serveur refuse maintenant (409 visit-already-settled, functions/api/_visit-cover.js) et le téléphone le dit. */
    check(extra === 0 && stale !== true, `le téléphone ne peut pas encaisser une seconde fois la table déjà payée (${server_.sales().map((x) => mad(x.amount_cents)).join(' + ')})`);
    check(calls.some((c) => c.who === 'serveur' && c.path === '/api/sale' && c.status === 409 && /visit-already-settled/.test(c.body || '')), `le serveur le refuse : visite déjà réglée (409) [phone said ${JSON.stringify(stale)}; its /api/sale calls: ${JSON.stringify(calls.filter((c) => c.who === 'serveur' && c.path === '/api/sale').map((c) => c.status))}]`);
    check(await waiter.evaluate(() => [...document.querySelectorAll('#toast-stack .toast')].some((x) => /déjà réglée, rien à encaisser/.test(x.textContent))), 'le téléphone dit « déjà réglée », pas « réessayez »');
    check(server_.sales()[0].amount_cents === 5200, 'la vente de la caisse reste de 52,00 au centime');
    check(server_.openSessions().length === 0 && server_.tickets().every((o) => !!o.paid_ts), 'et la table reste soldée, aucun ticket ne redevient dû');
    t.step('les deux écrans voient la table libre');
    await waiterSees(waiter, (id) => !!tables[id] && tables[id].status === 'khawya' && !(tableOrders[id] || []).length, T, 'la table 4 libre');
    check(await waiter.evaluate(() => Math.round(getTableTotal('4') * 100)) === 0, 'le téléphone ne garde aucune addition');
    await tillSees(till, (id) => !!tables[id] && tables[id].status === 'khawya', T, 'la table 4 libre');
    check(await tillTotalCents(till) === 0, 'la caisse ne garde aucune addition');
    check(await server_.occupied() === null || await server_.occupied() === 'khawya', `aucune table fantôme dans le document partagé (${await server_.occupied()})`);
    check(server_.openSessions().length === 0, 'aucune visite ouverte au serveur');
    check([...waiter.errors, ...till.errors].length === 0, 'aucune erreur de script' + ([...waiter.errors, ...till.errors].length ? ' : ' + [...waiter.errors, ...till.errors].join(' | ') : ''));
  });

  await S.run('B · la même table, une nouvelle visite, encaissée par le téléphone', async (t) => {
    const waiter = await openWaiter(t);
    const till = await openTill(t);
    const salesBefore = server_.sales().length;

    t.step('le serveur ouvre la table 4 et envoie un msemen');
    await waiterSeats(waiter);
    await waiterTap(waiter, 'it_msemen');
    await waiterSends(waiter);
    await until(() => server_.openSessions().length === 1 && server_.billCents() === 1400, 'la nouvelle visite arrive au serveur');
    const visit = server_.openSessions()[0].id;
    check(server_.tickets().filter((o) => !o.paid_ts).every((o) => o.session_id === visit), 'le nouveau ticket est sur la nouvelle visite, pas sur la précédente');

    t.step('la caisse la voit et ajoute un thé');
    await tillSees(till, (id) => !!tables[id] && tables[id].status !== 'khawya', T, 'la table 4 occupée');
    await until(async () => (await tillTotalCents(till)) === 1400, "la caisse n'affiche QUE la nouvelle visite : 14,00");
    check(true, "la caisse n'affiche que la nouvelle visite, sans reliquat de la précédente");
    await tillAdds(till, 'it_the');
    await until(() => server_.billCents() === 2600, 'le thé arrive au serveur');

    t.step('le téléphone voit 26,00 et encaisse');
    await waiterSees(waiter, (a) => Math.round(getTableTotal('4') * 100) === a, 2600, "l'addition à 26,00");
    const paid = await waiter.evaluate(() => markTablePaid('4', 'cash'));
    check(paid === true, 'le téléphone encaisse la table' + (paid === true ? '' : ' ; appels /api/sale : ' + JSON.stringify(calls.filter((c) => c.path === '/api/sale').slice(-3)) + ' ; ' + explain()));
    await until(() => server_.sales().length === salesBefore + 1, 'la vente arrive au serveur');
    const sale = server_.sales().at(-1);
    check(sale.amount_cents === 2600 && (!sale.session_id || sale.session_id === visit), `une vente de 26,00 sur la bonne visite (${mad(sale.amount_cents)})`);
    check(server_.sales().length === salesBefore + 1, 'exactement une vente de plus : aucune addition dupliquée');
    await until(() => server_.openSessions().length === 0, 'la visite se ferme');

    t.step('la caisse voit la table libre, et elle le reste');
    await tillSees(till, (id) => !!tables[id] && tables[id].status === 'khawya', T, 'la table 4 libre');
    check(await tillTotalCents(till) === 0, 'la caisse ne garde aucune ligne après le paiement');
    await sleep(8000);   // plus d'un tour de sondage de chaque appareil
    await tillSees(till, () => true, null, 'un tour de plus');
    await waiterSees(waiter, () => true, null, 'un tour de plus');
    check(await tillStatus(till) === 'khawya' && await tillTotalCents(till) === 0, 'après deux tours de plus, la table reste libre à la caisse : aucune ligne ne revient');
    check(await waiter.evaluate(() => tables['4'].status) === 'khawya' && await waiter.evaluate(() => Math.round(getTableTotal('4') * 100)) === 0, 'et au téléphone');
    check(await server_.occupied() === null || await server_.occupied() === 'khawya', `aucune table fantôme dans le document partagé (${await server_.occupied()})`);
    check(server_.billCents() === 0 && server_.openSessions().length === 0, 'au serveur : rien de dû, aucune visite ouverte');
    check([...waiter.errors, ...till.errors].length === 0, 'aucune erreur de script' + ([...waiter.errors, ...till.errors].length ? ' : ' + [...waiter.errors, ...till.errors].join(' | ') : ''));
  });

  /* r22 · tables#A2 : la caisse sur un téléphone partage l'addition par montant,
     une part est réglée, puis le serveur ajoute un plat depuis son propre
     téléphone. La caisse rouvre le même partage, le plat ajouté en part à
     lui, et tout se solde au centime. */
  await S.run('C · la caisse sur un téléphone : partage par montant, une part réglée, un plat ajouté par le serveur, repris et soldé', async (t) => {
    const salesBefore = server_.sales().length;
    const phone = await openTill(t, PHONE);
    const waiter = await openWaiter(t);

    t.step('le téléphone de caisse ouvre la table 4 et envoie trois plats');
    await phoneTable(phone);
    await phone.waitForSelector('#new-table-modal.is-open', { timeout: 10000 });
    await phone.click('#nt-covers-chips button');
    await phone.click('#nt-confirm');
    await phone.waitForFunction(() => mode === 'order', { timeout: 10000 });
    for (const id of ['it_msemen', 'it_the', 'it_cafe']) {
      await phone.waitForSelector(`k-menu-grid >>> [data-item="${id}"]`, { visible: true, timeout: 10000 });
      await phone.click(`k-menu-grid >>> [data-item="${id}"]`);
      await sleep(150);
    }
    await billTap(phone, 'send');
    await phone.waitForFunction(() => mode === 'salle', { timeout: 10000 });
    await until(() => server_.billCents() === 3800, 'le serveur tient 38,00');
    const visit = server_.openSessions()[0] && server_.openSessions()[0].id;

    t.step('la table touchée sur le plan ouvre son addition ; partage par montant : 20,00 puis le reste');
    await phoneTable(phone);
    check(await phone.evaluate(() => document.body.classList.contains('ticket-open')), 'au téléphone, toucher une table servie ouvre son addition');
    await billTap(phone, 'split');
    await phone.click('k-split >>> k-segmented >>> [data-v="amount"]');
    await sleep(250);
    for (const k of ['2', '0']) { await phone.click(`k-split >>> [data-kp-key="${k}"]`); await sleep(120); }
    check(JSON.stringify(await phoneParts(phone)) === JSON.stringify([[2000, false], [1800, false]]), 'deux parts : 20,00 tapé, 18,00 le reste');
    await phonePays(phone, 'cash');
    await until(() => server_.sales().length === salesBefore + 1, 'la première part arrive au serveur');
    check(server_.sales().at(-1).amount_cents === 2000, 'la première vente fait 20,00');
    await phone.waitForFunction(() => { const s = document.querySelector('k-split'); return s && !s.hidden && document.querySelector('k-pay').hidden; }, { timeout: 10000 });
    check(JSON.stringify(await phoneParts(phone)) === JSON.stringify([[2000, true], [1800, false]]), 'le partage revient, la part 1 cochée');
    await phone.click('k-split >>> [data-w="leave"]');
    await sleep(300);
    check(/Déjà réglé · 1 sur 2 parts/.test(await phoneBill(phone)) && /Encaisser 18,00/.test(await phoneBill(phone)), "l'addition dit « Déjà réglé · 1 sur 2 parts » et demande 18,00");

    t.step('le serveur, sur son téléphone, ajoute un café à la table 4');
    await waiterSees(waiter, (a) => Math.round(getTableTotal('4') * 100) >= a, 1800, "l'addition de la caisse");
    for (let n = 0; ; n++) {   // the floor redraws on every sync, like the menu above
      try { await waiter.click(`.table-card[data-table="${T}"]`); break; } catch (e) { if (n >= 4 || !/detached|not clickable|not visible/i.test(e.message)) throw e; await sleep(400); }
    }
    await sleep(500);
    await waiter.evaluate(() => { menuContextId = '4'; activeTableId = '4'; });
    await waiter.evaluate(() => { const b = document.querySelector('[data-action="take-order"]'); if (b && b.offsetParent) b.click(); });
    await waiter.waitForSelector('.menu-item[data-menu-id="it_cafe"]', { visible: true, timeout: 15000 });
    await waiterTap(waiter, 'it_cafe');
    await waiterSends(waiter);
    await until(() => server_.billCents() === 5000, 'le café arrive au serveur : 50,00 commandés');
    check(server_.openSessions().length === 1 && server_.tickets().filter((o) => !o.paid_ts).every((o) => o.session_id === visit), 'le café rejoint la même visite');

    t.step('le téléphone de caisse voit le café sans être rechargé');
    await tillSees(phone, () => /Encaisser 30,00/.test(document.querySelector('k-bill').shadowRoot.textContent.replace(/\s+/g, ' ')), null, 'Encaisser 30,00');
    check(/Encaisser 30,00/.test(await phoneBill(phone)), "l'addition demande 18,00 + 12,00 = 30,00");

    t.step('rechargé, Encaisser rouvre le même partage, le café en part à lui');
    await phone.reload({ waitUntil: 'load' });
    await phone.waitForFunction(() => window.__kiwiCaisseBootedAsDemo === false, { timeout: 30000 });
    await phone.waitForFunction((id) => typeof tables !== 'undefined' && !!tables[id], { timeout: 20000 }, T);
    await sleep(600);
    await tillSees(phone, (id) => (tableOrders[id] || []).length >= 4, T, 'les quatre plats après rechargement');
    await phoneTable(phone);
    await billTap(phone, 'pay');
    await phone.waitForFunction(() => { const k = document.querySelector('k-split'); return k && !k.hidden; }, { timeout: 10000 });
    check(JSON.stringify(await phoneParts(phone)) === JSON.stringify([[2000, true], [1800, false], [1200, false]]), 'trois parts : 20,00 réglée, 18,00, et le café 12,00');
    check(!(await phone.$('k-split >>> [data-w="cancel"]')), 'un partage entamé ne s’annule pas');

    t.step('les deux parts restantes : carte, puis espèces');
    await phonePays(phone, 'card');
    await until(() => server_.sales().length === salesBefore + 2, 'la deuxième part arrive au serveur');
    await phone.waitForFunction(() => { const s = document.querySelector('k-split'); return s && !s.hidden && document.querySelector('k-pay').hidden; }, { timeout: 10000 });
    await phonePays(phone, 'cash');
    await until(() => server_.sales().length === salesBefore + 3, 'la troisième part arrive au serveur');

    t.step('relire le serveur');
    const sales = server_.sales().slice(salesBefore);
    check(JSON.stringify(sales.map((x) => x.amount_cents)) === JSON.stringify([2000, 1800, 1200]), `trois ventes : ${sales.map((x) => mad(x.amount_cents)).join(' + ')}`);
    check(sales.reduce((n, x) => n + x.amount_cents, 0) === 5000, "elles font l'addition des deux appareils au centime : 50,00");
    check(JSON.stringify(sales.map((x) => x.method)) === JSON.stringify(['cash', 'card', 'cash']), 'espèces, carte, espèces, comme touché');
    check(sales.every((x) => !x.session_id || x.session_id === visit), 'sur la visite de la table');
    await until(() => server_.openSessions().length === 0, 'la visite se ferme');
    check(server_.tickets().every((o) => !!o.paid_ts), 'tous les tickets sont soldés, celui du serveur compris');
    await tillSees(phone, (id) => ['khawya', 'khlass'].includes(tables[id] && tables[id].status), T, 'la table 4 libérée');
    check([...waiter.errors, ...phone.errors].length === 0, 'aucune erreur de script' + ([...waiter.errors, ...phone.errors].length ? ' : ' + [...waiter.errors, ...phone.errors].join(' | ') : ''));
  });
} finally {
  console.log(`\nshared-table-two-devices-browser-test: ${checks} checks passed`);
  server.close();
  await S.finish();
}
