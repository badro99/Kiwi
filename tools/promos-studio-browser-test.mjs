#!/usr/bin/env node
/* Promotions studio · the dashboard's Menu › Promotions tab, in a real Chromium,
 * on the demo restaurant, French. Real clicks and typing.
 *   node tools/promos-studio-browser-test.mjs
 *   KIWI_STUDIO_SHOTS=<dir> also writes screenshots at 1440, 768 and 390 px.
 *
 * What a restaurant owner does, and what the gallery then shows:
 *   · « 2 pour 1 » on the Msemen miel: the card reads « 2 pour 1 », the phone
 *     preview says two cost one;
 *   · a combo (tajine kefta + orange pressée + msemen miel) at 99 MAD: the
 *     preview strikes the 117 MAD the three would cost;
 *   · a reduction keeps its own editor (tools/menu-promos-browser-test.mjs);
 *   · pause and resume, with the status saved on the menu;
 *   · on a real book, each card says what it did over 30 days (tickets, what
 *     it gave away, the tickets' sales), from /api/reports?report=promotions.
 * No /api behind the static server: nothing reaches a merchant.
 * Spec: docs/superpowers/specs/2026-12-02-restaurant-promotions-design.md */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { suite } from './browser-trace.mjs';

const root = process.env.KIWI_ROOT || path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let puppeteer;
try { puppeteer = createRequire(path.join(root, 'app/package.json'))('puppeteer-core'); }
catch { console.log('○ skip: puppeteer-core unavailable, browser assertions not executed'); process.exit(process.env.CI ? 1 : 0); }
const bin = process.env.KIWI_CHROMIUM_BIN || ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/chromium', '/usr/bin/google-chrome'].find(fs.existsSync);
if (!bin) { console.log('○ skip: Chromium unavailable, browser assertions not executed'); process.exit(process.env.CI ? 1 : 0); }
const SHOTS = process.env.KIWI_STUDIO_SHOTS || '';
let stats = null; const seen = [];

const mime = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.json': 'application/json', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
const server = http.createServer((req, res) => {
  const pathname = decodeURIComponent(new URL(req.url, 'http://local').pathname);
  /* The one read the studio makes on a real book: what each promotion did. */
  if (pathname === '/api/reports' && stats) { seen.push(req.url); res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(stats)); return; }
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
const S = suite('promos-studio', { browser });
const check = (yes, msg) => { assert.ok(yes, msg); console.log('  ✓ ' + msg); };
const text = (page, sel) => page.$eval(sel, (e) => e.textContent.replace(/\s+/g, ' ').trim());
/* The tab head can sit under the sticky top bar once the page has scrolled. */
const newPromo = async (page) => {
  await page.evaluate(() => document.querySelector('[data-mp-act="new"]').scrollIntoView({ block: 'center', behavior: 'instant' }));
  await page.click('[data-mp-act="new"]');
};

async function shoot(page, name) {
  if (!SHOTS) return;
  fs.mkdirSync(SHOTS, { recursive: true });
  for (const width of [1440, 768, 390]) {
    await page.setViewport({ width, height: 900 });
    await new Promise((r) => setTimeout(r, 250));
    await page.screenshot({ path: path.join(SHOTS, `${name}-${width}.png`) });
  }
  await page.setViewport({ width: 1366, height: 900 });
}

try {
  await S.run('dashboard · a 2 pour 1, a combo, pause and resume, drawn as the guest sees them', async (tr) => {
    const ctx = await browser.createBrowserContext();
    tr.defer(() => ctx.close());
    const page = tr.watch(await ctx.newPage());
    await page.setViewport({ width: 1366, height: 900 });
    const errors = [];
    page.on('pageerror', (e) => errors.push(String(e && e.message || e)));
    tr.step('open the demo dashboard');
    // coverage: surface=dashboard locale=fr viewport=desktop
    await page.goto(base + '/dashboard.html', { waitUntil: 'load', timeout: 60000 });
    await page.waitForSelector('[data-explore]', { visible: true, timeout: 30000 });
    await page.click('[data-explore]');
    await page.waitForSelector('[data-kiwi-skip]', { visible: true });
    await page.click('[data-kiwi-skip]');
    await page.waitForFunction(() => window.KiwiVenue?.getVenueType?.() === 'restaurant' && !!window.KiwiMenuStore?.saveDeal && !!window.KiwiMenuPromosPanel, { timeout: 30000 });
    await page.evaluate(() => window.KiwiMenuStore.loadExample());
    await page.evaluate(() => window.KiwiVenue.showMenu());
    await page.waitForSelector('[data-action="rmw-tab"][data-tab="promos"]', { visible: true, timeout: 20000 });
    await page.click('[data-action="rmw-tab"][data-tab="promos"]');
    await page.waitForSelector('[data-ps-root]', { visible: true });
    await shoot(page, '01-empty');
    await newPromo(page);
    await page.waitForSelector('.ps-modal [data-promo-kind]', { visible: true });
    check(await page.$$eval('.ps-modal [data-promo-kind]', (b) => b.map((x) => x.dataset.promoKind).join()) === 'reduction,deal,combo', 'the empty tab leads to the three kinds');
    await page.click('.kiwi-modal-close');
    await page.waitForFunction(() => !document.querySelector('.ps-modal'));

    tr.step('2 pour 1 on the Msemen miel');
    await newPromo(page);
    await page.waitForSelector('.ps-modal [data-promo-kind="deal"]', { visible: true });
    await page.click('.ps-modal [data-promo-kind="deal"]');
    await page.waitForSelector('[data-promo-save]', { visible: true });
    await page.click('[data-promo-save]');
    check(/au moins un plat/.test(await text(page, '[data-ps-err]')), 'saving with no dish says what is missing');
    const msemen = await page.evaluate(() => window.KiwiMenuStore.data().items.find((i) => i.name === 'Msemen miel').id);
    await page.click(`[data-ps-dishes] [data-ps-item="${msemen}"]`);
    await page.waitForFunction(() => /2 pour 1/.test(document.querySelector('[data-promo-preview]')?.textContent || ''));
    const pv = await text(page, '[data-promo-preview]');
    check(/Msemen miel/.test(pv) && /28 MAD/.test(pv) && /14 MAD/.test(pv) && /économisez 14 MAD/.test(pv), `the phone preview shows two for the price of one (${pv})`);
    await shoot(page, '02-deal-sheet');
    await page.click('[data-promo-save]');
    await page.waitForSelector('[data-promo-card][data-promo-of="deal"]', { visible: true });
    const deal = await page.evaluate(() => window.KiwiMenuStore.data().deals);
    check(deal.length === 1 && deal[0].buy === 1 && deal[0].get === 1 && deal[0].off === 100 && deal[0].items.join() === msemen && /2 pour 1/.test(deal[0].name), `the offer is saved on the menu (${JSON.stringify(deal[0])})`);
    const dc = await text(page, '[data-promo-card][data-promo-of="deal"]');
    check(/2 pour 1/.test(dc) && /En cours/.test(dc), `the gallery card reads its badge and status (${dc})`);

    tr.step('a combo at 99 MAD');
    await page.waitForFunction(() => !document.querySelector('[data-promo-save]'));
    await newPromo(page);
    await page.waitForSelector('.ps-modal [data-promo-kind="combo"]', { visible: true });
    await page.click('.ps-modal [data-promo-kind="combo"]');
    await page.waitForSelector('[data-ps-steps]', { visible: true });
    const ids = await page.evaluate(() => Object.fromEntries(window.KiwiMenuStore.data().items.map((i) => [i.name, i.id])));
    await page.click(`[data-ps-stepitem="0"][data-ps-item="${ids['Tajine kefta œuf']}"]`);
    await page.click(`[data-ps-stepitem="1"][data-ps-item="${ids['Orange pressée']}"]`);
    await page.click(`[data-ps-stepitem="2"][data-ps-item="${ids['Msemen miel']}"]`);
    await page.click('[data-promo-save]');
    check(/nom/.test(await text(page, '[data-ps-err]')), 'a combo without a name is refused, in words');
    await page.type('[data-ps-field="name"]', 'Menu du midi', { delay: 10 });
    await page.type('[data-ps-field="price"]', '99', { delay: 10 });
    await page.waitForFunction(() => /117 MAD/.test(document.querySelector('[data-promo-preview]')?.textContent || ''));
    const cp = await text(page, '[data-promo-preview]');
    check(/99 MAD/.test(cp) && /117 MAD/.test(cp) && /Combo/.test(cp), `the preview shows 99 MAD with 117 MAD struck (${cp})`);
    check(/économise 18 MAD/.test(await text(page, '[data-ps-saving]')), 'the sheet says what the guest saves');
    await shoot(page, '03-combo-sheet');
    await page.click('[data-promo-save]');
    await page.waitForSelector('[data-promo-card][data-promo-of="combo"]', { visible: true });
    const combo = await page.evaluate(() => window.KiwiMenuStore.data().items.find((i) => i.combo));
    check(combo && combo.name === 'Menu du midi' && combo.price === 99 && combo.formula.slots.length === 3, 'the combo is a menu item with three steps');
    const cat = await page.evaluate((id) => window.KiwiMenuStore.data().cats.find((c) => c.id === id)?.name, combo.catId);
    check(cat === 'Combos', 'it lands in a « Combos » category');
    const cc = await text(page, '[data-promo-card][data-promo-of="combo"]');
    check(/99 MAD/.test(cc) && /117 MAD/.test(cc), `the gallery card strikes the separate price (${cc})`);
    await shoot(page, '04-gallery');

    check(combo.comboPeople === 1 && combo.formula.slots.every((s) => s.min === 1 && s.max === 1), 'for one person: one dish per step');

    tr.step('the same combo, now for five with one dessert to share');
    const open = async () => { await page.click('[data-promo-card][data-promo-of="combo"] [data-ps-act="edit"]'); await page.waitForSelector('[data-ps-people]', { visible: true }); await new Promise((r) => setTimeout(r, 500)); };
    const counts = () => page.evaluate(() => ['people', 0, 1, 2].map((k) => +document.querySelector(`[data-ps-count-n="${k}"]`).textContent));
    await open();
    check(/Pour combien de personnes/.test(await text(page, '[data-ps-form] .ps-sec')), 'the sheet first asks for how many people');
    await page.click('[data-ps-people="2"]');
    check((await counts()).join() === '2,2,2,2', 'Duo: every step follows');
    await page.waitForFunction(() => /234 MAD/.test(document.querySelector('[data-promo-preview]')?.textContent || ''));
    check(true, 'the struck price counts two of each');
    await page.click('[data-ps-count="2"][data-by="-1"]');
    await page.click('[data-ps-people="4"]');
    await page.click('[data-ps-count="people"][data-by="1"]');
    check((await counts()).join() === '5,5,5,1', 'Family of five: dishes and drinks follow, the dessert the owner set stays at one');
    check(await page.evaluate(() => document.querySelector('[data-ps-people="4"]').classList.contains('on')), '« Famille » stays lit for five');
    await shoot(page, '03b-combo-people');
    await page.click('[data-promo-save]');
    await page.waitForFunction(() => !document.querySelector('[data-promo-save]'));
    const five = await page.evaluate(() => window.KiwiMenuStore.data().items.find((i) => i.combo));
    check(five.comboPeople === 5 && five.formula.slots.map((s) => s.min + '-' + s.max).join() === '5-5,5-5,1-1' && five.id === combo.id && five.formula.slots.map((s) => s.id).join() === combo.formula.slots.map((s) => s.id).join(), 'saved: 5 dishes, 5 drinks, 1 dessert, same combo');
    check(/Pour 5 personnes/.test(await text(page, '[data-promo-card][data-promo-of="combo"]')), 'the card says for how many');
    await open();
    check((await counts()).join() === '5,5,5,1', 'opened again, the numbers are there');
    await page.click('[data-promo-save]');
    await page.waitForFunction(() => !document.querySelector('[data-promo-save]'));
    check(await page.evaluate(() => window.KiwiMenuStore.data().items.find((i) => i.combo).comboPeople) === 5, 'saving it untouched keeps them');

    tr.step('pause and resume the offer');
    await page.click('[data-promo-card][data-promo-of="deal"] [data-ps-act="pause"]');
    await page.waitForFunction(() => document.querySelector('[data-promo-card][data-promo-of="deal"] [data-promo-status]')?.dataset.promoStatus === 'paused');
    check(await page.evaluate(() => window.KiwiMenuStore.data().deals[0].paused === true), 'pausing is saved');
    await page.click('[data-promo-card][data-promo-of="deal"] [data-ps-act="pause"]');
    await page.waitForFunction(() => document.querySelector('[data-promo-card][data-promo-of="deal"] [data-promo-status]')?.dataset.promoStatus === 'active');
    check(await page.evaluate(() => window.KiwiMenuStore.data().deals[0].paused === false), 'resuming is saved');

    tr.step('the reduction kind opens its own editor');
    await newPromo(page);
    await page.waitForSelector('.ps-modal [data-promo-kind="reduction"]', { visible: true });
    await page.click('.ps-modal [data-promo-kind="reduction"]');
    await page.waitForFunction(() => document.activeElement && document.activeElement.id === 'mp-name');
    check(true, 'the reduction editor opens with its name field focused');
    await page.click('[data-mp-cancel]');

    tr.step('on a real book: what each promotion did over 30 days');
    const dealId = await page.evaluate(() => window.KiwiMenuStore.data().deals[0].id);
    stats = { rows: [{ id: dealId, name: '2 pour 1', uses: 34, units: 34, given: 47600, lineSales: 0, ticketSales: 153000, prevUses: 20, prevGiven: 28000 }], totals: { uses: 34, given: 47600, ticketSales: 153000 } };
    /* A real book is what opens the read; the store itself stays on the demo
       bucket, so the gallery keeps its cards. The answer repaints them. */
    await page.evaluate(() => {
      const env = window.KiwiEnv;
      window.KiwiCloudDoc = Object.assign({}, window.KiwiCloudDoc, { currentSlug: () => 'atlas-casa' });
      window.KiwiEnv = Object.assign({}, env, { isReal: () => true });
      try { window.KiwiMenuPromosPanel.mount(document.querySelector('[data-rmw-promos]')); } finally { window.KiwiEnv = env; }
    });
    await page.waitForSelector(`[data-ps-res="${dealId}"]`, { visible: true, timeout: 8000 });
    const res = await text(page, `[data-ps-res="${dealId}"]`);
    check(/30 jours/.test(res) && /34 tickets/.test(res) && /476 MAD offerts/.test(res) && /1\s?530 MAD de tickets/.test(res), `the offer card says what it did (${res})`);
    const comboRes = await text(page, `[data-promo-of="combo"] [data-ps-res]`);
    check(/Pas encore utilisée/.test(comboRes), `the combo, never sold, says so (${comboRes})`);
    check(/476 MAD sur 34 tickets/.test(await text(page, '[data-ps-res-head]')), 'the head sums the 30 days');
    check(seen.some((u) => /report=promotions/.test(u) && /merchant=atlas-casa/.test(u) && /preset=trenteJours/.test(u)), `one read of /api/reports, for this shop, 30 days (${seen.join(' ')})`);
    await shoot(page, '05-results');

    check(errors.length === 0, 'no script error on the dashboard' + (errors.length ? ': ' + errors.join(' | ') : ''));
  });
} finally {
  server.close();
  await S.finish();
}
