#!/usr/bin/env node
/* combos-browser-test · a Duo with a dish to compose, on the restaurant till
 * (Design 2027 kit, demo restaurant, French). Real taps.
 *   · the Duo asks two dishes, and each « Prépare ton Plat » asks its own
 *     pasta and sauce under its name (Pasta Corner, 29 Dec 2026);
 *   · the button stays off until every count is right;
 *   · a third dish cannot be taken, « − » takes one away;
 *   · one line on the bill, the choices under it, supplements added;
 *   · « Modifier » gives every answer back;
 *   · the waiter app asks the same questions and shows the same price.
 *   KIWI_COMBOS_SHOTS=<dir> writes screenshots at 1366, 768 and 390 px.
 * No backend: every /api call fails fast. Demo data only. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { suite } from './browser-trace.mjs';
import { openServiceFloat } from './surface-matrix-credit-lib.mjs';

const root = process.env.KIWI_ROOT || path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let puppeteer;
try { puppeteer = createRequire(path.join(root, 'app/package.json'))('puppeteer-core'); }
catch { console.log('○ skip: puppeteer-core unavailable, browser assertions not executed'); process.exit(process.env.CI ? 1 : 0); }
const bin = process.env.KIWI_CHROMIUM_BIN || ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/chromium', '/usr/bin/google-chrome'].find(fs.existsSync);
if (!bin) { console.log('○ skip: Chromium unavailable, browser assertions not executed'); process.exit(process.env.CI ? 1 : 0); }
const SHOTS = process.env.KIWI_COMBOS_SHOTS || '';
const mime = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.json': 'application/json', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
const server = http.createServer((req, res) => {
  const pathname = decodeURIComponent(new URL(req.url, 'http://local').pathname);
  if (pathname.startsWith('/api/') || pathname === '/kiwi-sw.js') { res.writeHead(404); res.end(); return; }
  const p = path.resolve(root, '.' + pathname);
  if (!p.startsWith(root + path.sep)) { res.writeHead(403); res.end(); return; }
  fs.readFile(p, (err, data) => {
    res.writeHead(err ? 404 : 200, { 'Content-Type': mime[path.extname(p)] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
    res.end(err ? '' : data);
  });
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${server.address().port}`;
const browser = await puppeteer.launch({ executablePath: bin, headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage', '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1'] });
const S = suite('combos', { browser });
const check = (yes, msg) => { assert.ok(yes, msg); console.log('  ✓ ' + msg); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function shoot(page, name) {
  if (!SHOTS) return;
  fs.mkdirSync(SHOTS, { recursive: true });
  for (const width of [1366, 768, 390]) {
    await page.setViewport({ width, height: 900 });
    await sleep(400);
    await page.screenshot({ path: path.join(SHOTS, `${name}-${width}.png`) });
  }
  await page.setViewport({ width: 1366, height: 900 });
  await sleep(300);
}

try {
  await S.run('till 2027 · a Duo with a dish to compose', async (tr) => {
    const ctx = await browser.createBrowserContext();
    tr.defer(() => ctx.close());
    const page = tr.watch(await ctx.newPage());
    await page.setViewport({ width: 1366, height: 900 });
    page.on('dialog', (d) => d.dismiss().catch(() => {}));
    const errors = [];
    page.on('pageerror', (e) => errors.push(String(e && e.message || e)));
    tr.step('open the demo restaurant till');
    // coverage: surface=caisse-entry locale=fr viewport=desktop
    await page.goto(base + '/kiwi-caisse.html?demo=restaurant&skin=2027', { waitUntil: 'load', timeout: 60000 });
    await page.waitForSelector('#clockin-btn', { visible: true });
    await openServiceFloat(page, 300);
    await page.waitForSelector('.cat-pill[data-cat="desserts"]', { visible: true, timeout: 20000 });

    tr.step('a carte with « Prépare ton Plat » and a Duo');
    await page.evaluate(() => {
      const slot = (id, label, min, max, ids) => ({ id, label, min, max, choices: ids.map(([itemId, extra]) => ({ itemId, extra: extra || 0 })) });
      const part = (id, name) => ({ id, name, price: 0, cat: 'desserts', formulaOnly: true });
      const parts = [part('penne', 'Penne'), part('spag', 'Spaghetti'), part('arra', 'Arrabbiata'), part('pesto', 'Pesto'), part('poulet', 'Poulet')];
      const dishes = [
        { id: 'own', name: 'Prépare ton Plat', price: 49, cat: 'desserts', opts: ['og'], formula: { slots: [slot('sl_1', 'Choose your Pasta', 1, 1, [['penne'], ['spag']]), slot('sl_2', 'Choose your Sauce', 1, 2, [['arra'], ['pesto', 15]]), slot('sl_3', 'Extras', 0, 1, [['poulet', 17]])] } },
        { id: 'las', name: 'Lasagne', price: 65, cat: 'desserts' }, { id: 'coca', name: 'Coca', price: 15, cat: 'desserts' }, { id: 'eau', name: 'Eau', price: 10, cat: 'desserts' }, { id: 'tira', name: 'Tiramisù', price: 35, cat: 'desserts' },
        { id: 'duo', name: 'Duo', price: 179, cat: 'desserts', combo: true, comboPeople: 2, formula: { slots: [slot('s1', 'Plat', 2, 2, [['own'], ['las']]), slot('s2', 'Boisson', 2, 2, [['coca'], ['eau']]), slot('s3', 'Dessert', 2, 2, [['tira']])] } },
      ];
      carteState.opts = (carteState.opts || []).concat([{ id: 'og', name: 'Supplément', kind: 'one', required: false, choices: [{ id: 'parm', name: 'Extra Parmigiano', price: 13 }] }]);
      menuItems.push(...dishes);
      carteState.formulaItems = (carteState.formulaItems || []).concat(dishes, parts);
      renderMenu();
    });
    /* This till is Pasta Corner's: its extras stay paid on top of a combo. */
    await page.evaluate(() => { currentMerchantSlug = () => 'pasta-corner'; });
    await page.click('.cat-pill[data-cat="desserts"]');
    await page.waitForFunction(() => !!document.querySelector('k-menu-grid')?.shadowRoot?.querySelector('[data-item="duo"]'), { timeout: 8000 });
    await page.click('k-menu-grid >>> [data-item="duo"]');
    await page.waitForSelector('.opt-veil.is-open .opt-combo', { visible: true });

    const tap = (key, id) => page.click(`.opt-combo [data-cb="${key}"][data-cc="${id}"]`);
    const less = (key, id) => page.click(`.opt-combo [data-lb="${key}"][data-cc="${id}"]`);
    const off = () => page.$eval('[data-combo-ok]', (b) => b.disabled);
    const words = () => page.$eval('.opt-veil', (e) => e.textContent.replace(/\s+/g, ' '));
    const has = (sel) => page.$(`.opt-combo ${sel}`).then(Boolean);
    check(await off() && /Duo/.test(await words()) && /2 personnes/.test(await words()), 'the sheet opens for two people, and cannot be validated yet');
    check(!(await has('[data-cb="s1.1.sl_1"]')), 'no pasta is asked before a dish is chosen');
    await tap('s1', 'own');
    check(await has('[data-cb="s1.1.sl_1"][data-cc="penne"]') && await has('[data-cb="s1.1.sl_2"][data-cc="pesto"]'), '« Prépare ton Plat » asks its pasta and its sauce');
    await tap('s1', 'own');
    check(await has('[data-cb="s1.2.sl_1"]'), 'the second one asks its own');
    check(await page.$eval('[data-cb="s1"][data-cc="las"]', (b) => b.disabled), 'a third dish cannot be taken');
    await shoot(page, '01-two-dishes');
    for (const [k, id] of [['s1.1.sl_1', 'penne'], ['s1.1.sl_2', 'pesto'], ['s1.2.sl_1', 'spag'], ['s1.2.sl_2', 'arra'], ['s2', 'coca']]) await tap(k, id);
    check(await off() && /Boisson/.test(await page.$eval('[data-combo-ok]', (b) => b.closest('.opt-veil').textContent)), 'one drink short: still off');
    await tap('s2', 'coca');
    check(!(await off()), 'two of each and every dish composed: ready');
    await less('s2', 'coca');
    check(await off(), '« − » takes a drink away and the button goes off');
    await tap('s2', 'eau');
    await tap('s1.1.o:og', 'parm');
    await shoot(page, '02-complete');
    const plus = () => page.$$eval('.opt-combo .opt-c b.mono', (all) => all.map((b) => b.closest('.opt-c').dataset.cc));
    check(/192/.test(await page.$eval('[data-combo-ok]', (b) => b.textContent)), 'the button says 192 MAD: 179 and the parmesan, the dearer sauce is in the price');
    check((await plus()).join() === 'poulet,parm,poulet,parm', 'only the extras show a price');
    await page.click('[data-combo-ok]');
    await page.waitForFunction(() => cart.length > 0 && !document.querySelector('.opt-veil.is-open'), { timeout: 5000 });
    const lines = await page.evaluate(() => cart.map((l) => ({ kind: l.kind, name: l.name, price: l.price, slot: l.slotLabel || '', uid: l.formulaUid })));
    check(lines[0].kind === 'formula' && lines[0].price === 192 && lines.length === 11 && new Set(lines.map((l) => l.uid)).size === 1, `one Duo and its ten choices (${lines.map((l) => l.name).join(', ')})`);
    check(await page.evaluate(() => currentTotal()) === 192, 'the bill totals 192 MAD');
    const bill = await page.evaluate(() => document.querySelector('k-bill').shadowRoot.textContent.replace(/\s+/g, ' '));
    check(/Penne/.test(bill) && /Spaghetti/.test(bill) && /Pesto/.test(bill) && /Arrabbiata/.test(bill), 'the bill shows the pasta and the sauce of each dish');
    await shoot(page, '03-bill');

    tr.step('open it again');
    await page.evaluate(() => { const l = cart.find((x) => x.kind === 'formula'); editFormulaLine(l.uid); });
    await page.waitForSelector('.opt-veil.is-open .opt-combo', { visible: true });
    check(!(await off()) && await page.$eval('[data-cb="s1.1.sl_1"][data-cc="penne"]', (b) => b.classList.contains('on')) && await page.$eval('[data-cb="s1.2.sl_1"][data-cc="spag"]', (b) => b.classList.contains('on')), 'every answer comes back');
    await page.click('[data-combo-ok]');
    await page.waitForFunction(() => !document.querySelector('.opt-veil.is-open'));
    check(await page.evaluate(() => cart.length === 11 && currentTotal() === 192), 'saving it again changes nothing');
    check(errors.length === 0, 'no script error on the till' + (errors.length ? ': ' + errors.join(' | ') : ''));
  });
  await S.run('waiter app · the same Duo at a table', async (tr) => {
    const ctx = await browser.createBrowserContext();
    tr.defer(() => ctx.close());
    const page = tr.watch(await ctx.newPage());
    await page.setViewport({ width: 390, height: 844 });
    page.on('dialog', (d) => d.dismiss().catch(() => {}));
    const errors = [];
    page.on('pageerror', (e) => errors.push(String(e && e.message || e)));
    // coverage: surface=team-entry locale=fr viewport=phone
    await page.goto(base + '/kiwi-serveur.html?demo=1', { waitUntil: 'load', timeout: 60000 });
    await page.waitForFunction(() => typeof openFormulaSheet === 'function' && typeof svComboOpens === 'function' && menuItems.length > 0, { timeout: 20000 });
    await page.evaluate(() => {
      const slot = (id, label, min, max, ids) => ({ id, label, min, max, choices: ids.map(([itemId, extra]) => ({ itemId, extra: extra || 0 })) });
      const it = (id, name, price, more) => Object.assign({ id, name, price, cat: 'desserts', opts: [] }, more);
      const all = [
        it('own', 'Prépare ton Plat', 49, { formula: { slots: [slot('sl_1', 'Choose your Pasta', 1, 1, [['penne'], ['spag']]), slot('sl_2', 'Choose your Sauce', 1, 2, [['arra'], ['pesto', 15]])] } }),
        it('las', 'Lasagne', 65), it('coca', 'Coca', 15), it('eau', 'Eau', 10), it('penne', 'Penne', 0), it('spag', 'Spaghetti', 0), it('arra', 'Arrabbiata', 0), it('pesto', 'Pesto', 0),
        it('duo', 'Duo', 179, { combo: true, comboPeople: 2, formula: { slots: [slot('s1', 'Plat', 2, 2, [['own'], ['las']]), slot('s2', 'Boisson', 2, 2, [['coca'], ['eau']])] } }),
      ];
      menuItems.push(...all); svFormulaItems = menuItems.slice();
      tableOrders.T3 = [];
      menuContextId = 'T3';
      openFormulaSheet('duo');
    });
    await page.waitForSelector('#cmb-confirm', { visible: true, timeout: 8000 });
    await sleep(400);
    const tap = (k, id) => page.click(`[data-cmb="${k}"][data-cmb-id="${id}"]`);
    const off = () => page.$eval('#cmb-confirm', (b) => b.disabled);
    check(await off(), 'the waiter cannot add an empty Duo');
    await tap('s1', 'own'); await tap('s1', 'las');
    check(!!(await page.$('[data-cmb="s1.1.sl_1"][data-cmb-id="penne"]')), 'the dish to compose asks its pasta');
    await shoot(page, '04-waiter');
    await page.setViewport({ width: 390, height: 844 });
    for (const [k, id] of [['s1.1.sl_1', 'penne'], ['s1.1.sl_2', 'pesto'], ['s2', 'coca'], ['s2', 'coca']]) await tap(k, id);
    check(!(await off()) && /179/.test(await page.$eval('#cmb-confirm', (b) => b.textContent)) && !(await page.$('#formula-modal .fml-extra')), 'complete: 179 MAD, the price of the combo, whatever the sauce');
    await page.click('#cmb-confirm');
    await page.waitForFunction(() => (tableOrders.T3 || []).length > 0, { timeout: 5000 });
    const l = await page.evaluate(() => tableOrders.T3.map((x) => [x.name, x.price]));
    check(JSON.stringify(l) === JSON.stringify([['Duo', 179], ['Prépare ton Plat', 0], ['Penne', 0], ['Pesto', 0], ['Lasagne', 0], ['Coca', 0], ['Coca', 0]]), `on the table: the Duo and what was chosen (${JSON.stringify(l)})`);
    check(errors.length === 0, 'no script error in the waiter app' + (errors.length ? ': ' + errors.join(' | ') : ''));
  });
} finally {
  server.close();
  await S.finish();
}
