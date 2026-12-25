#!/usr/bin/env node
/* L'iPad revient après plus de vingt minutes : l'app recharge la caisse pour redemander Face ID ou le code. La
 * commande en cours doit être encore là (25 déc. 2026 : la boutique, la maison et « autre activité » la perdaient, le restaurant non).
 *
 *   node tools/till-order-after-lock-browser-test.mjs [--shots <dir>]
 *
 * Vraie caisse 2027, vrais clics, un magasin inventé et appairé. Le verrou est celui de l'app : handleNativeAppState est
 * lu dans app/src/native-lifecycle.js et tourne dans la page. Ce qui est tenu, boutique et maison :
 *   · articles, quantité, remise, cliente et total reviennent, une seule fois, et se paient une seule fois ;
 *   · une vente payée ou un ticket vidé ne revient pas ;
 *   · un second onglet de la même caisse n'en ouvre pas une copie.
 * Autre activité : les lignes reviennent, payées elles ne reviennent pas. Restaurant : le panier revient, comme avant.
 * Les règles seules de la boutique et de la maison : open-ticket-draft-test. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { suite } from './browser-trace.mjs';
import { pinTradingHour } from './demo-clock.mjs';
import { openFloat } from './surface-matrix-credit-lib.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let puppeteer;
try { puppeteer = createRequire(path.join(root, 'app/package.json'))('puppeteer-core'); }
catch { console.log('○ skip: puppeteer-core unavailable'); process.exit(process.env.CI ? 1 : 0); }
const bin = process.env.KIWI_CHROMIUM_BIN || ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/chromium', '/usr/bin/google-chrome'].find(fs.existsSync);
if (!bin) { console.log('○ skip: Chromium unavailable'); process.exit(process.env.CI ? 1 : 0); }
const shots = process.argv.includes('--shots') ? process.argv[process.argv.indexOf('--shots') + 1] : '';

const life = fs.readFileSync(path.join(root, 'app/src/native-lifecycle.js'), 'utf8');
const LOCK = life.slice(life.indexOf('  var NATIVE_IDLE_TIMEOUT_MS'), life.indexOf('  /* Partagé avec les morceaux suivants'));
assert.ok(LOCK.includes('location.reload()'), 'the app’s own lock is in the test');

const mime = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.json': 'application/json', '.png': 'image/png', '.webp': 'image/webp' };
const server = http.createServer((rq, res) => {
  const p = path.resolve(root, '.' + decodeURIComponent(new URL(rq.url, 'http://local').pathname));
  if (!p.startsWith(root + path.sep)) { res.writeHead(403); res.end(); return; }
  fs.readFile(p, (err, data) => { res.writeHead(err ? 404 : 200, { 'Content-Type': mime[path.extname(p)] || 'application/octet-stream' }); res.end(err ? '' : data); });
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${server.address().port}`;
const browser = await puppeteer.launch({ executablePath: bin, headless: true, args: ['--no-sandbox', '--lang=fr-FR', '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1'] });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const S = suite('till-order-after-lock', { browser });
const same = (got, want, msg) => { assert.deepEqual(got, want, msg); console.log('  ✓ ' + msg); };

const SHOPS = {
  boutique: { card: '.bq-card', add: '#bq-sheet-veil.is-open #bq-sheet-add:not([disabled])', pay: '#bq-validate', reset: '#bq-tk-reset', cash: '#bq-paym', ok: '#bq-cash-ok' },
  maison: { card: '[data-mz-item]', add: '#mz-sheet-veil.is-open #mz-sheet-add:not([disabled])', pay: '#mz-validate', reset: '#mz-tk-reset', cash: '#mz-paym', ok: '#mz-cash-ok' },
};
async function prepare(t, ctx) {
  const page = t.watch(await ctx.newPage());
  await pinTradingHour(page);
  await page.setViewport({ width: 1180, height: 820 });
  await page.setBypassServiceWorker(true);
  await page.setRequestInterception(true);
  let next = 1200;
  page.on('request', (r) => {
    const u = r.url();
    if (u.includes('/api/ticket-sequence')) { const q = JSON.parse(r.postData() || '{}'), start = next; next += 500; return r.respond({ status: 200, contentType: 'application/json', body: JSON.stringify({ start, end: start + 499, period: q.period }) }); }
    if (u.startsWith(base + '/api/')) return r.respond({ status: 503, contentType: 'application/json', body: '{"error":"offline"}' });
    return u.startsWith(base) || u.startsWith('data:') ? r.continue() : r.abort();
  });
  await page.evaluateOnNewDocument(() => { try { Object.defineProperty(navigator.serviceWorker, 'register', { value: () => new Promise(() => {}), configurable: true }); } catch (_) {} performance.setResourceTimingBufferSize(3000); });
  return page;
}
async function click(page, sel) {
  await page.waitForSelector(sel, { visible: true, timeout: 8000 });
  await page.$eval(sel, (e) => e.scrollIntoView({ block: 'center' }));
  const b = await (await page.$(sel)).boundingBox();
  await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2); await sleep(350);
}
async function core(page, id) {
  await page.waitForFunction(() => window.KiwiPosDispatch && window.KiwiBoutiqueCatalog, { timeout: 30000 });
  await page.evaluate((v) => window.KiwiPosDispatch.unlockById(v), id);
  await page.waitForFunction((v) => { const p = document.querySelector('#pos-' + v); return p && p.childElementCount > 0; }, { timeout: 20000 }, id);
  await page.evaluate(async (v) => { const u = performance.getEntriesByType('resource').map((e) => e.name).find((x) => new RegExp('/assets/pos-' + v + '\\.js\\?').test(x)); window.__till = await import(u); }, id);
  await sleep(600);
}
async function shop(t, id) {
  const ctx = await browser.createBrowserContext(); t.defer(() => ctx.close());
  const page = await prepare(t, ctx);
  await page.goto(base + '/kiwi-caisse.html?__blank', { waitUntil: 'domcontentloaded' });
  await page.evaluate((id) => { localStorage.clear(); localStorage.setItem('kiwiPaired', '1'); localStorage.setItem('kiwiLiveMerchant', 'test-' + id);
    localStorage.setItem('kiwiPairedVenue', JSON.stringify({ merchant: 'test-' + id, type: id, name: 'TEST KIWI', location: 'Tanger' })); }, id);
  // coverage: surface=caisse-boutique locale=fr viewport=desktop
  await page.goto(base + '/kiwi-caisse.html', { waitUntil: 'load' });
  await core(page, id);
  await openFloat(page, 500);
  await page.waitForFunction(() => !document.querySelector('.clockin-screen.is-visible'), { timeout: 10000 });   // l'écran d'ouverture finit de s'effacer
  await page.evaluate(() => {
    const cat = window.KiwiBoutiqueCatalog, p = cat.addProduct({ name: 'TEST KIWI Châle', priceMAD: 300 });
    cat.addVariant({ productId: p.id, size: 'TU', colorId: 'bleu', colorLabel: 'Bleu', stock: 9 });
    window.__till.rebuildCatalog(); window.__till.switchView('vente');
  });
  await page.waitForSelector(SHOPS[id].card, { visible: true, timeout: 10000 }); await sleep(400);
  return { page, ctx };
}
const add = async (page, id) => { await click(page, SHOPS[id].card); if (await page.$(SHOPS[id].add)) await click(page, SHOPS[id].add); };
/* Vingt et une minutes loin de l'app, puis retour : le verrou de l'app recharge la page. */
async function lock(page) {
  const gone = page.waitForNavigation({ waitUntil: 'load', timeout: 30000 });
  await page.evaluate((code) => {
    const h = new Function('savePairing', code + '\nreturn handleNativeAppState;')(() => {});
    h({ isActive: false });
    localStorage.setItem('kiwi:native:last-active', String(Date.now() - 21 * 60000));
    setTimeout(() => h({ isActive: true }), 0);
  }, LOCK);
  await gone;
}
const back = async (page, id) => { await lock(page); await core(page, id); };
const ticket = (page) => page.evaluate(() => { const t = window.__till.state.ticket; return { lines: t.lines.map((l) => [l.qty, l.remise || 0]), client: t.client || null, total: (document.querySelector('.is-on .bq-tk-total .val, .is-on .mz-tk-total .val') || {}).textContent?.replace(/\s/g, ' ') }; });
const free = (page) => page.evaluate(() => { const p = Object.values(window.__till.P).find((x) => /Châle/.test(x.name)); return p.sizes.TU; });
const EMPTY = { lines: [], client: null, total: '0 MAD' };

for (const id of ['boutique', 'maison']) {
  await S.run(id + ' · la commande en cours revient après le verrou, et se paie une fois', async (t) => {
    const { page } = await shop(t, id);
    await add(page, id); await add(page, id);
    await page.evaluate(() => { const s = window.__till.state.ticket; s.client = 'passage'; s.lines[0].remise = 10; window.__till.renderAll(); });
    const before = await ticket(page), stock = await free(page);
    same([before.lines, before.total, stock], [[[2, 10]], '540 MAD', 7], id + ' · two shawls at −10 %: 540 MAD, 7 left to sell');
    await back(page, id);
    if (shots) await page.screenshot({ path: path.join(shots, id + '-back.png') });
    same([await ticket(page), await free(page)], [before, stock], id + ' · after the lock: the same ticket, the same total, the same stock');
    await back(page, id);
    same([await ticket(page), await free(page)], [before, stock], id + ' · a second lock changes nothing');

    t.step('paid once');
    await page.waitForFunction((q) => { const b = document.querySelector(q); return b && !b.disabled; }, { timeout: 8000 }, SHOPS[id].pay);
    await page.evaluate(() => window.__till.checkout()); await sleep(500);
    await page.evaluate((q) => { const b = [...document.querySelectorAll(q + ' button')].find((x) => /^Espèces/.test(x.innerText.trim())); b.setAttribute('data-t-cash', '1'); }, SHOPS[id].cash);
    await click(page, '[data-t-cash]'); await click(page, SHOPS[id].ok); await sleep(1200);
    same(await page.evaluate(() => window.__till.SALES.map((s) => s.total)), [540], id + ' · one sale of 540 MAD');
    await back(page, id);
    same([await ticket(page), await page.evaluate(() => window.__till.SALES.length)], [EMPTY, 1], id + ' · a paid ticket does not come back');

    t.step('emptied');
    await add(page, id);
    await page.evaluate((q) => document.querySelector(q).click(), SHOPS[id].reset); await sleep(300);
    await back(page, id);
    same(await ticket(page), EMPTY, id + ' · an emptied ticket does not come back');
  });

  await S.run(id + ' · un second onglet ne prend pas la commande du premier', async (t) => {
    const { page, ctx } = await shop(t, id);
    await add(page, id);
    const two = await prepare(t, ctx);
    await two.goto(base + '/kiwi-caisse.html', { waitUntil: 'load' }); await core(two, id);
    same((await ticket(two)).lines, [], id + ' · the other tab starts empty');
    await two.close(); await page.bringToFront();
    await back(page, id);
    same((await ticket(page)).lines, [[1, 0]], id + ' · and the first tab still finds its ticket');
  });
}

await S.run('maison · une pièce détachée d’un service n’est prise qu’une fois', async (t) => {
  const { page } = await shop(t, 'maison');
  await page.evaluate(() => {
    const cat = window.KiwiBoutiqueCatalog, p = cat.addProduct({ name: 'TEST KIWI Assiettes', priceMAD: 600, format: 'service', servicePieces: 6, piecePriceMAD: 120 });
    cat.addVariant({ productId: p.id, size: 'TU', colorId: 'blanc', colorLabel: 'Blanc', stock: 3 });
    window.__till.rebuildCatalog(); window.__till.switchView('vente'); window.__set = p.id;
  });
  const id = await page.evaluate(() => window.__set);
  await click(page, `[data-mz-item="${id}"]`); await click(page, '#mz-sheet-veil.is-open [data-mz-format="piece"]'); await click(page, SHOPS.maison.add);
  const read = () => page.evaluate((pid) => ({ sets: window.__till.P[pid].sizes.TU, loose: Object.entries(localStorage).filter(([k]) => /loose/i.test(k)).map(([, v]) => v), lines: window.__till.state.ticket.lines.map((l) => [l.qty, l.isPiece, l.units]) }), id);
  const before = await read();
  same([before.sets, before.lines], [2, [[1, true, 1]]], 'maison · one plate of a set of six: one set opened, two whole ones left');
  await back(page, 'maison');
  same(await read(), before, 'maison · after the lock: still one set opened, still five loose plates');
});

await S.run('boutique · le prix de gros accordé tient après le verrou, sans redemander le code', async (t) => {
  const { page } = await shop(t, 'boutique');
  await page.evaluate(() => {
    const c = window.KiwiClients.upsert({ name: 'TEST KIWI Grossiste', phone: '0600000000' }), p = Object.values(window.__till.P).find((x) => /Châle/.test(x.name));
    localStorage.setItem('kiwiPriceLists:test-boutique', JSON.stringify({ at: Date.now(), lists: [{ id: 'main', name: '', isMain: true }, { id: 'gros', name: 'Gros' }], prices: { gros: { [p.id]: 20000 } }, free: {}, clients: { [c.id]: 'gros' } }));
  });
  await page.reload({ waitUntil: 'load' }); await core(page, 'boutique');
  await page.evaluate(() => { window.requireManager = (title, yes) => yes(); });
  await add(page, 'boutique');
  await page.evaluate(() => { window.__till.state.ticket.client = window.KiwiClients.list()[0].id; window.__till.renderAll(); }); await sleep(500);
  const read = async () => [(await ticket(page)).total, await page.evaluate(() => [window.KiwiTillPriceList.current().id, window.KiwiTillPriceList.current().why, !!window.__till.state.ticket.client])];
  const before = await read();
  same(before, ['200 MAD', ['gros', 'client', true]], 'boutique · the wholesaler pays 200 MAD instead of 300');
  await page.evaluateOnNewDocument(() => { window.__asked = 0; Object.defineProperty(window, 'requireManager', { get: () => () => { window.__asked += 1; }, set() {}, configurable: true }); });
  await back(page, 'boutique'); await sleep(500);
  same([await read(), await page.evaluate(() => window.__asked)], [before, 0], 'boutique · after the lock: still 200 MAD, no code asked again');
});

await S.run('autre activité · les articles saisis reviennent, payés ils ne reviennent pas', async (t) => {
  const ctx = await browser.createBrowserContext(); t.defer(() => ctx.close());
  const page = await prepare(t, ctx);
  await page.goto(base + '/kiwi-caisse.html?__blank', { waitUntil: 'domcontentloaded' });
  await page.evaluate(() => { localStorage.clear(); localStorage.setItem('kiwiPaired', '1'); localStorage.setItem('kiwiLiveMerchant', 'test-autre');
    localStorage.setItem('kiwiPairedVenue', JSON.stringify({ merchant: 'test-autre', type: 'autre', name: 'TEST KIWI', location: 'Tanger' })); });
  await page.goto(base + '/kiwi-caisse.html', { waitUntil: 'load' });
  const open = async () => {
    await page.waitForFunction(() => window.KiwiPosDispatch && document.documentElement.hasAttribute('data-k-till'), { timeout: 30000 });
    await page.evaluate(() => window.KiwiPosDispatch.unlockById('autre'));
    await page.waitForSelector('.ot-k k-menu-grid', { timeout: 20000 });
    /* l'écran se repose une fois à l'ouverture : attendre une seconde et demie sans nouveau cadre */
    await page.evaluate(async () => { let el = null, since = 0; while (Date.now() - since < 1500 || !el) { const now = document.querySelector('.ot-k'); if (now !== el) { el = now; since = Date.now(); } await new Promise((r) => setTimeout(r, 50)); } });
  };
  const press = async (host, sel) => { await page.waitForFunction((h, x) => { const e = document.querySelector('#pos-autre ' + h); const b = e && e.shadowRoot && e.shadowRoot.querySelector(x); return b && !b.disabled && b.getClientRects().length; }, { timeout: 8000 }, host, sel); await page.evaluate((h, x) => { const el = document.querySelector('#pos-autre ' + h).shadowRoot.querySelector(x); for (const e of ['pointerdown', 'pointerup']) el.dispatchEvent(new PointerEvent(e, { bubbles: true, composed: true })); el.click(); }, host, sel); await sleep(350); };
  const bill = () => page.evaluate(() => { const b = document.querySelector('.ot-k k-bill').bill; return [b.lines.map((l) => l.name), b.total]; });
  await open();
  for (const [amount, label] of [['137', 'Retouche robe'], ['12,5', 'Bouton']]) {
    await press('k-menu-grid', '[data-item="__libre"]'); await page.type('[data-ot-amount]', amount); await page.type('[data-ot-desc]', label); await page.click('[data-ot-confirm]'); await sleep(300);
  }
  const before = await bill(); assert.deepEqual(before, [['Retouche robe', 'Bouton'], 149.5]);
  await lock(page); await open();
  if (shots) await page.screenshot({ path: path.join(shots, 'autre-back.png') });
  same(await bill(), before, 'autre · the same lines and the same total after the lock');
  await press('k-bill', '[data-w="pay"]'); await press('k-pay', '[data-method="card"]'); await press('k-pay', '[data-w="confirm"]'); await sleep(1500);
  await lock(page); await open();
  same(await bill(), [[], 0], 'autre · once paid it does not come back');

  t.step('another shop, and an old basket');
  await press('k-menu-grid', '[data-item="__libre"]'); await page.type('[data-ot-amount]', '50'); await page.click('[data-ot-confirm]'); await sleep(300);
  await page.evaluate(() => { const k = Object.keys(localStorage).find((x) => /posAutre:cart:test-autre/.test(x)), v = JSON.parse(localStorage.getItem(k)); v.at -= 13 * 3600e3; localStorage.setItem(k, JSON.stringify(v)); });
  await page.reload({ waitUntil: 'load' }); await open();
  same(await bill(), [[], 0], 'autre · a basket older than twelve hours does not come back');
});

await S.run('restaurant · le panier revient après le verrou', async (t) => {
  const ctx = await browser.createBrowserContext(); t.defer(() => ctx.close());
  const page = await prepare(t, ctx);
  await page.evaluateOnNewDocument(() => { const on = () => document.documentElement && document.documentElement.classList.add('kiwi-native'); on(); document.addEventListener('DOMContentLoaded', on); });
  await page.goto(base + '/kiwi-caisse.html?demo&skin=2027', { waitUntil: 'load' });
  await page.waitForFunction(() => typeof enterShellDirectly === 'function' && menuItems.length > 0, { timeout: 30000 });
  await page.evaluate(() => { if (!shiftOpenedAt) { shiftOpenedAt = new Date(); } enterShellDirectly(); });
  await sleep(800);
  await page.evaluate(() => { const b = document.querySelector('#vrap-new-order'); if (b) b.click(); }); await sleep(400);
  await page.waitForFunction(() => document.querySelector('k-menu-grid')?.shadowRoot?.querySelector('[data-item]:not([data-opts])'), { timeout: 15000 });
  const at = await page.evaluate(() => { const b = document.querySelector('k-menu-grid').shadowRoot.querySelector('[data-item]:not([data-opts])').getBoundingClientRect(); return [b.x + b.width / 2, b.y + b.height / 2]; });
  await page.mouse.click(...at); await sleep(300); await page.mouse.click(...at); await sleep(300);
  const read = () => page.evaluate(() => cart.map((l) => [l.name, l.qty]));
  const before = await read();
  assert.ok(before.length, 'the restaurant order has a dish');
  await lock(page); await page.waitForFunction(() => typeof cart !== 'undefined' && menuItems.length > 0, { timeout: 30000 }); await sleep(500);
  same(await read(), before, 'restaurant · the same dishes, right after the lock');
});

await S.finish();
server.close();
