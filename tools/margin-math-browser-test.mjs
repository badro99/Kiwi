#!/usr/bin/env node
/* Marges · les chiffres justes, dans le vrai dashboard.html (audit du 1er
 * déc. 2026). Session réelle (KiwiEnv.isReal) sur un restaurant de banc :
 * on pilote le chemin de rendu, pas les fonctions de calcul.
 *
 *   D1  un remboursement tenu par KiwiRefunds réduit la marge du tiroir et
 *       des tuiles (« dont remboursements ») ;
 *   D6  la marge se lit à la DATE DE VENTE : une commande Glovo passée il y a
 *       8 jours et versée hier entre au chiffre d'affaires de la semaine
 *       (jour du versement) mais pas dans sa marge ;
 *   KPI « Seuil du mois » sur l'accueil d'un restaurant : la part des ventes
 *       nécessaires déjà faite, absente tant que les charges ne sont pas saisies ;
 *   D8  « Aujourd'hui » ne porte que la part écoulée de la journée de caisse.
 * Le calcul est tenu au centime par tools/margin-math-test.mjs. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { suite } from './browser-trace.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let puppeteer;
try { puppeteer = createRequire(path.join(ROOT, 'app/package.json'))('puppeteer-core'); }
catch { console.log('○ skip: puppeteer-core unavailable — browser assertions not executed'); process.exit(process.env.CI ? 1 : 0); }
const bin = process.env.KIWI_CHROMIUM_BIN || process.env.CHROME_BIN || ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/chromium', '/usr/bin/google-chrome'].find(fs.existsSync);
if (!bin) { console.log('○ skip: Chromium unavailable — browser assertions not executed'); process.exit(process.env.CI ? 1 : 0); }

const mime = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.json': 'application/json', '.png': 'image/png', '.webp': 'image/webp' };
const server = http.createServer((req, res) => {
  const p = path.resolve(ROOT, '.' + decodeURIComponent(new URL(req.url, 'http://local').pathname));
  if (!p.startsWith(ROOT + path.sep)) { res.writeHead(403); res.end(); return; }
  fs.readFile(p, (err, data) => { res.writeHead(err ? 404 : 200, { 'Content-Type': mime[path.extname(p)] || 'application/octet-stream' }); res.end(err ? '' : data); });
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${server.address().port}`;
const browser = await puppeteer.launch({ executablePath: bin, headless: true, args: ['--no-sandbox'] });
const S = suite('margin-math', { browser });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const RENT = { id: 'rent', label: 'Loyer', cat: 'rent', freq: 'month', versions: [{ from: '2025-01', amount: 3100 }], until: null };

async function open(t, { charges = null } = {}) {
  const ctx = await browser.createBrowserContext();
  t.defer(() => ctx.close());
  const page = t.watch(await ctx.newPage());
  const problems = [];
  page.on('pageerror', (e) => problems.push(e.message));
  await page.setViewport({ width: 1366, height: 900 });
  await page.setBypassServiceWorker(true);
  await page.setRequestInterception(true);
  page.on('request', (r) => {
    const u = r.url();
    if (u.startsWith(base + '/api/')) return r.respond({ status: 503, contentType: 'application/json', body: '{"error":"offline"}' });
    if (u.startsWith(base) || u.startsWith('data:')) return r.continue();
    return r.abort();
  });
  await page.evaluateOnNewDocument(() => {
    try { if (navigator.serviceWorker) Object.defineProperty(navigator.serviceWorker, 'register', { value: () => new Promise(() => {}), configurable: true }); } catch (_) {}
    try { localStorage.setItem('kiwiLang', 'fr'); } catch (_) {}
  });
  // coverage: surface=dashboard locale=fr viewport=desktop
  await page.goto(base + '/dashboard.html', { waitUntil: 'load' });
  await page.waitForFunction(() => document.readyState === 'complete' && window.KiwiCharges && window.KiwiCost && window.KiwiCost.steps && window.Kiwi && window.Kiwi.handlers['margin-steps'], { timeout: 20000 });
  await sleep(1200);
  const explore = await page.$('.kob-root [data-explore]');
  if (explore) { await explore.click(); await sleep(700); }
  const skip = await page.$('[data-kiwi-skip]');
  if (skip) { await skip.click(); await sleep(500); }
  /* Un restaurant en session réelle. Deux pizzas sur place cette semaine
   * (100 MAD, coût 30), une commande Glovo de 200 (coût 60) passée il y a
   * 8 jours et VERSÉE hier (delivery.js › kiwi-delivery-z, op « revenue »),
   * un remboursement de 50 tenu par KiwiRefunds. */
  await page.evaluate((charges) => {
    const now = Date.now();
    const sale = (id, ts, amount, channel, cost) => ({ id, ts, amount, method: 'cash', channel,
      lines: [{ itemId: 'pz', name: 'Pizza', qty: 1, unitPrice: amount, total: amount, unitCost: cost }] });
    const glovoTs = now - 8 * 864e5;
    const sales = [sale('d1', now - 3 * 3600e3, 100, 'dining', 30), sale('d2', now - 4 * 3600e3, 100, 'dining', 30), sale('g1', glovoTs, 200, 'glovo', 60)];
    window.KiwiSales.list = () => sales;
    window.KiwiRefunds = window.KiwiRefunds || {};
    window.KiwiRefunds.list = () => [{ id: 'rf1', saleId: 'd1', ts: now - 2 * 3600e3, amount: 50 }];
    document.addEventListener('kiwi-delivery-z', (e) => {
      const d = e.detail;
      if (d && d.op === 'revenue') d.out = (d.list || []).map((x) => (x && x.channel === 'glovo' ? Object.assign({}, x, { ts: now - 864e5 }) : x));
    });
    const V = window.KiwiVenue, cur = V.getCurrentVenueData.bind(V);
    V.getCurrentVenueData = () => Object.assign({}, cur(), { type: 'restaurant' });
    V.getVenueType = () => 'restaurant';
    const W = window.KiwiRestaurantMenuWorkspace; if (W) W.isRestaurant = () => false;
    window.KiwiEnv.isReal = () => true;
    window.KiwiCharges.store.set(Object.assign({ v: 1, lines: [], social: { rate: null }, commissions: { methods: {}, channels: {} }, packaging: { channels: {}, items: {} } }, charges || {}, { updatedAt: Date.now() }));
    window.KiwiDateRange.setDateRange('aujourdhui');
    window.KiwiDateRange.setDateRange('septJours');
  }, charges);
  await sleep(500);
  return { page, problems };
}
const tileText = (page, key) => page.evaluate((k) => { const e = document.querySelector(`[data-kpi-band] [data-kpi="${k}"]`); return e ? e.textContent.replace(/\s+/g, ' ').trim() : null; }, key);

await S.run('D1 · D6 · the margin reads refunds and the sale date, the takings read the payout day', async (t) => {
  const { page, problems } = await open(t);
  const st = await page.evaluate(() => window.KiwiDateRange.marginSteps());
  /* Semaine : 200 vendus sur place − 50 rendus = 150 ; marchandises 60 − 15
   * rendus (50 × 0,3) = 45 ; marge 105. Avant : le remboursement n'existait
   * pas pour la marge et la commande Glovo y entrait le jour du versement
   * (ventes 400, marge 280). */
  assert.ok(st, 'a real session has margin steps');
  assert.equal(st.salesTTC, 150, 'sales at the sale date, refund taken off: ' + JSON.stringify(st));
  assert.equal(st.refundsTTC, 50);
  assert.equal(st.goods.returned, 15);
  assert.equal(st.margin, 105);
  assert.ok(!st.byChannel.some((c) => c.channel === 'glovo'), 'the Glovo order sold 8 days ago is not in this week’s margin');
  /* La tuile compte jusqu'à sa valeur : lue en chemin sur une machine chargée, elle disait 185,19. On attend deux lectures égales. */
  let rev = await tileText(page, 'revenue');
  for (let i = 0; i < 25; i++) { await sleep(200); const next = await tileText(page, 'revenue'); if (next && next === rev) break; rev = next; }
  /* 100 + 100 + 200 − 50 = 350, moins ce que delivery.js retient sur la plateforme : bien au-dessus des 150 de la marge. */
  const revN = +String(rev || '').replace(/[^\d,]/g, '').replace(',', '.');
  assert.ok(revN > 300 && revN <= 350, 'the takings tile still counts the Glovo payout of this week: ' + rev);
  /* La tuile compte jusqu'à sa valeur : on lit le chiffre une fois posé. */
  await page.waitForFunction(() => /70[,.]0\s?%/.test((document.querySelector('[data-kpi-band] [data-kpi="marge"]') || {}).textContent || ''), { timeout: 5000 }).catch(() => {});
  const marge = await tileText(page, 'marge');
  assert.match(marge || '', /70[,.]0\s?%/, 'Marge brute = 105 ÷ 150: ' + marge);
  await page.evaluate(() => window.Kiwi.handlers['view-margins']());
  await page.waitForSelector('.ms-wrap', { visible: true, timeout: 5000 });
  const text = await page.$eval('.ms-wrap', (e) => e.textContent.replace(/\s+/g, ' '));
  assert.match(text, /dont remboursements/, 'the drawer says the refund: ' + text.slice(0, 300));
  assert.ok(text.replace(/ | /g, ' ').includes('105 MAD'), 'the drawer says the 105 MAD margin: ' + text.slice(0, 400));
  assert.deepEqual(problems, []);
});

await S.run('KPI · « Seuil du mois » on a restaurant home, only once the charges are set', async (t) => {
  const { page, problems } = await open(t, { charges: { lines: [RENT] } });
  const p = await page.evaluate(() => window.KiwiCost.progress());
  assert.ok(p && p.salesNeeded > 0 && p.pct != null, 'progress is computed: ' + JSON.stringify(p));
  const tile = await tileText(page, 'seuil');
  assert.ok(tile, 'the band shows the break-even tile');
  const pct = (Math.round(p.pct * 10) / 10).toFixed(1).replace('.', ',');
  assert.ok(tile.includes('Seuil du mois') && tile.replace(/ | /g, ' ').includes(pct), `the tile says ${pct} %: ${tile}`);
  assert.match(tile.replace(/ | /g, ' '), /\d[\d ]* \/ \d[\d ]* MAD/, 'with sold / needed: ' + tile);
  assert.deepEqual(problems, []);

  const blank = await open(t);
  assert.equal(await blank.page.evaluate(() => window.KiwiCost.progress()), null, 'no charges, no progress');
  assert.equal(await tileText(blank.page, 'seuil'), null, 'no charges, no break-even tile');
  await blank.page.evaluate(() => { window.KiwiEnv.isReal = () => false; });
  assert.deepEqual(blank.problems, []);
});

await S.run('D8 · « Aujourd’hui » carries the elapsed share of the business day only', async (t) => {
  const { page, problems } = await open(t, { charges: { lines: [RENT] } });
  const r = await page.evaluate(() => {
    const K = window.KiwiCharges, E = window.KiwiChargesEngine, d = K.today();
    const from = window.KiwiDayReport.dayBounds(d).from;
    const res = K.result({ range: 'aujourdhui', now: from + 6 * 3600e3 });
    return { share: res.todayShare, fixed: res.fixed.total, perDay: 3100 / E.days.daysInMonth(E.days.monthOf(d)) };
  });
  assert.equal(r.share, 0.25, 'six hours into the 05:00 business day');
  assert.ok(Math.abs(r.fixed - Math.round(r.perDay * 0.25 * 100) / 100) <= 0.01, `a quarter of the day’s rent (${r.perDay / 4}), not all of it: ${r.fixed}`);
  assert.deepEqual(problems, []);
});

await browser.close();
server.close();
await S.finish();
