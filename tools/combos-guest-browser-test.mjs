#!/usr/bin/env node
/* combos-guest-browser-test · a Duo ordered by the guest on OrderPro, on a
 * phone, through the real routes: two dishes, one to compose, a drink taken
 * twice then changed, priced again by the server and accepted.
 *   KIWI_COMBOS_SHOTS=<dir> writes screenshots. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { suite } from './browser-trace.mjs';
import { orderProRoutes, openGuest, tap, settled, sendCart } from './orderpro-routes-lib.mjs';

const root = process.env.KIWI_ROOT || path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let puppeteer;
try { puppeteer = createRequire(path.join(root, 'app/package.json'))('puppeteer-core'); }
catch { console.log('○ skip: puppeteer-core unavailable, browser assertions not executed'); process.exit(process.env.CI ? 1 : 0); }
const bin = process.env.KIWI_CHROMIUM_BIN || ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/chromium', '/usr/bin/google-chrome'].find(fs.existsSync);
if (!bin) { console.log('○ skip: Chromium unavailable, browser assertions not executed'); process.exit(process.env.CI ? 1 : 0); }

const SHOTS = process.env.KIWI_COMBOS_SHOTS || '';
const MERCHANT = 'pasta-corner';
const slot = (id, label, min, max, ids) => ({ id, label, min, max, choices: ids.map(([itemId, extra]) => ({ itemId, extra: extra || 0 })) });
const it = (id, name, price, more) => Object.assign({ id, catId: 'plats', name, price, avail: true }, more);
const carte = {
  cats: [{ id: 'plats', name: 'Plats' }, { id: 'combos', name: 'Combos' }],
  opts: [{ id: 'og', name: 'Supplément', kind: 'one', required: false, choices: [{ id: 'parm', name: 'Extra Parmigiano', price: 13 }] }],
  items: [
    it('own', 'Prépare ton Plat', 49, { opts: ['og'], formula: { slots: [slot('sl_1', 'Choose your Pasta', 1, 1, [['penne'], ['spag']]), slot('sl_2', 'Choose your Sauce', 1, 2, [['arra'], ['pesto', 15]])] } }),
    it('las', 'Lasagne', 65), it('coca', 'Coca', 15), it('eau', 'Eau', 10), it('tira', 'Tiramisù', 35),
    ...[['penne', 'Penne'], ['spag', 'Spaghetti'], ['arra', 'Arrabbiata'], ['pesto', 'Pesto']].map(([id, name]) => it(id, name, 0, { formulaOnly: true })),
    it('duo', 'Duo', 179, { catId: 'combos', combo: true, comboPeople: 2, formula: { slots: [slot('s1', 'Plat', 2, 2, [['own'], ['las']]), slot('s2', 'Boisson', 2, 2, [['coca'], ['eau']]), slot('s3', 'Dessert', 2, 2, [['tira']])] } }),
  ],
};
const api = await orderProRoutes({ root, merchant: MERCHANT, carte });
const { base, orders } = api;
const browser = await puppeteer.launch({ executablePath: bin, headless: true, args: ['--no-sandbox', '--disable-gpu'] });
const S = suite('combos-guest', { browser });
const check = (yes, msg, detail) => { assert.ok(yes, msg + (detail === undefined ? '' : ' · ' + JSON.stringify(detail))); console.log('  ✓ ' + msg); };
try {
  await S.run('phone FR · a Duo with a dish to compose, chosen, sent, accepted', async (tr) => {
    // coverage: surface=orderpro locale=fr viewport=phone
    const page = await openGuest({ browser, tr, base, merchant: MERCHANT, table: 12, ready: '[data-card="duo"]' });
    await tap(page, '[data-add="duo"]');
    await page.waitForSelector('#custom-sheet.is-open [data-combo]', { visible: true, timeout: 5000 });
    await settled(page, '#custom-sheet .custom-scroll');
    const at = (sign, k, id) => `[data-combo] [data-choice='${JSON.stringify([sign, k, id])}']`;
    const add = (k, id) => tap(page, at('+', k, id));
    const price = () => page.$eval('#custom-price-value', (e) => e.textContent);
    const open = () => page.$eval('#custom-sheet', (e) => e.classList.contains('is-open'));
    await add('s1', 'own'); await add('s1', 'las');
    check(!!(await page.$(at('+', 's1.1.sl_1', 'penne'))), 'the dish to compose asks its pasta');
    if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); await page.screenshot({ path: path.join(SHOTS, '05-guest.png') }); }
    await add('s1.1.sl_1', 'penne'); await add('s1.1.sl_2', 'pesto'); await add('s1.1.o:og', 'parm'); await add('s2', 'coca'); await add('s2', 'coca'); await add('s3', 'tira');
    await tap(page, '#custom-add-btn');
    await new Promise((r) => setTimeout(r, 500));
    check(await open() && orders.length === 0, 'one dessert short: the Duo does not go in the basket');
    await add('s3', 'tira');
    await tap(page, at('-', 's2', 'coca')); await add('s2', 'eau');
    if (SHOTS) await page.screenshot({ path: path.join(SHOTS, '06-guest-full.png') });
    check(/192 MAD/.test(await price()), 'the price: 179 + 13, the extra; the sauce is in the combo', await price());
    await tap(page, '#custom-add-btn');
    await page.waitForFunction(() => !document.querySelector('#custom-sheet.is-open'), { timeout: 5000 });
    await sendCart(page);
    const { orders: accepted = [] } = await api.queue();
    const order = accepted[0] || {};
    const names = (order.lines || order.items || []).map((l) => l.id);
    check(accepted.length === 1 && Number(order.total) === 192, 'the server accepts it at 192 MAD', order.total);
    check(names.join() === 'duo,own,penne,pesto,las,coca,eau,tira,tira', 'the kitchen gets each dish followed by its choices', names);
    check(page.errors.length === 0, 'no page error', page.errors);
  });
} finally {
  await browser.close().catch(() => {});
  await api.close();
}
process.exit(await S.finish({ exit: false }));
