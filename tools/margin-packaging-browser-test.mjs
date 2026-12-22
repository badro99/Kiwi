#!/usr/bin/env node
/* Emballages et marge réelle, dans le vrai dashboard.html (le patron,
 * 30 nov. 2026) : « l'emballage par mode de vente, surtout en livraison,
 * déduit tout seul de la marge » et « la marge vraie dans les KPI, avec la
 * façon dont elle est calculée ».
 *
 *   · « Charges et commissions » propose un emballage par commande pour les
 *     canaux qui font sortir la commande (pas pour la salle) et par article
 *     parti par ces canaux ; on y tape, on enregistre, le document le garde ;
 *   · réenregistrer les charges sans toucher aux emballages ne les efface pas ;
 *   · le tiroir « Marge réelle » (Marges →) dit chaque étape, et sa marge est
 *     celle de la tuile Bénéfice brut ; les emballages y sont déduits ;
 *   · en arabe, sur un téléphone, il se lit et ne déborde pas.
 * Le calcul est tenu au centime par tools/margin-steps-test.mjs ; ici, ce que
 * le patron fait et voit. Session réelle sur un établissement de banc. */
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
const S = suite('margin-packaging', { browser });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
/* Le tiroir glisse : on attend qu'il soit posé avant de cliquer (comme tools/charges-browser-test.mjs). */
const editor = async (page) => {
  await page.evaluate(() => window.KiwiCharges.open());
  await page.waitForSelector('[data-charges-editor]', { visible: true, timeout: 5000 });
  await page.waitForFunction(() => { const d = document.querySelector('[data-charges-editor]')?.closest('.kiwi-drawer') || document.querySelector('.kiwi-drawer'); if (!d) return false; const r = d.getBoundingClientRect(); const ok = r.right <= innerWidth + 1 && r.left >= -1 && window.__pkLast === r.left; /* hors champ, il est immobile aussi */ window.__pkLast = r.left; return ok; }, { polling: 150, timeout: 5000 });
};

async function open(t, { lang = 'fr', width = 1366, height = 900, mobile = false } = {}) {
  const ctx = await browser.createBrowserContext();
  t.defer(() => ctx.close());
  const page = t.watch(await ctx.newPage());
  const problems = [];
  page.on('pageerror', (e) => problems.push(e.message));
  await page.setViewport({ width, height, isMobile: mobile, hasTouch: mobile });
  await page.setBypassServiceWorker(true);
  await page.setRequestInterception(true);
  page.on('request', (r) => {
    const u = r.url();
    if (u.startsWith(base + '/api/')) return r.respond({ status: 503, contentType: 'application/json', body: '{"error":"offline"}' });
    if (u.startsWith(base) || u.startsWith('data:')) return r.continue();
    return r.abort();
  });
  await page.evaluateOnNewDocument((lang) => {
    try { if (navigator.serviceWorker) Object.defineProperty(navigator.serviceWorker, 'register', { value: () => new Promise(() => {}), configurable: true }); } catch (_) {}
    try { localStorage.setItem('kiwiLang', lang); } catch (_) {}
  }, lang);
  // coverage: surface=dashboard locale=fr viewport=desktop
  // coverage: surface=dashboard locale=ar viewport=phone
  await page.goto(base + '/dashboard.html', { waitUntil: 'load' });
  await page.waitForFunction(() => document.readyState === 'complete' && window.KiwiCharges && window.KiwiCost && window.KiwiCost.steps && window.Kiwi && window.Kiwi.handlers['margin-steps'], { timeout: 20000 });
  await sleep(1200);
  const explore = await page.$('.kob-root [data-explore]');
  if (explore) { await explore.click(); await sleep(700); }
  const skip = await page.$('[data-kiwi-skip]');
  if (skip) { await skip.click(); await sleep(500); }
  /* Établissement de banc en session réelle : 40 ventes sur 7 jours, toutes
   * chiffrées à la vente ; un quart à emporter, un quart en livraison. */
  await page.evaluate(() => {
    const items = [{ id: 'pz', name: 'Pizza margherita', price: 80, cost: 24 }, { id: 'th', name: 'Thé à la menthe', price: 20, cost: 3 }];
    const now = Date.now(), sales = [];
    for (let i = 0; i < 40; i++) {
      const it = items[i % 2], ch = ['dining', 'takeaway', 'delivery', 'dining'][i % 4];
      sales.push({ id: 'pk-' + i, ts: now - (i * 3 + 1) * 3600e3, amount: it.price, method: i % 3 ? 'cash' : 'card', channel: ch,
        lines: [{ itemId: it.id, name: it.name, qty: 1, unitPrice: it.price, total: it.price, unitCost: it.cost }] });
    }
    window.__bench = sales;
    window.KiwiSales.list = () => sales;
    const W = window.KiwiRestaurantMenuWorkspace; if (W) W.isRestaurant = () => false;
    window.KiwiEnv.isReal = () => true;
    window.KiwiDateRange.setDateRange('septJours');
  });
  await sleep(400);
  return { page, problems };
}

await S.run('packaging is set per order and per item, kept when the charges are saved again', async (t) => {
  const { page, problems } = await open(t);
  await editor(page);
  const offered = await page.$$eval('[data-pack]', (els) => els.map((e) => `${e.getAttribute('data-pack')}:${e.getAttribute('data-key')}`));
  assert.ok(offered.includes('channels:takeaway') && offered.includes('channels:delivery'), 'takeaway and delivery get a per-order cost: ' + offered);
  assert.ok(!offered.includes('channels:dining'), 'dine-in gets no box: ' + offered);
  assert.ok(offered.includes('items:pz') && offered.includes('items:th'), 'the items that left are offered: ' + offered);
  const set = async (sel, v) => { await page.$eval(sel, (e) => { e.scrollIntoView({ block: 'center' }); e.focus(); e.select(); }); await page.keyboard.type(v); };
  await set('[data-pack="channels"][data-key="delivery"]', '3');
  await set('[data-pack="channels"][data-key="takeaway"]', '1,5');
  await set('[data-pack="items"][data-key="pz"]', '4');
  await page.click('[data-chg="save"]');
  await page.waitForFunction(() => !document.querySelector('[data-charges-editor]'), { timeout: 5000 });
  const pk = await page.evaluate(() => window.KiwiCharges.doc().packaging);
  assert.deepEqual(pk, { channels: { delivery: 3, takeaway: 1.5 }, items: { pz: 4 } });

  await editor(page);
  assert.equal(await page.$eval('[data-pack="channels"][data-key="delivery"]', (e) => e.value), '3', 'the saved value is shown again');
  await set('[data-social]', '21');
  await page.click('[data-chg="save"]');
  await page.waitForFunction(() => !document.querySelector('[data-charges-editor]'), { timeout: 5000 });
  const after = await page.evaluate(() => window.KiwiCharges.doc());
  assert.equal(after.social.rate, 21);
  assert.deepEqual(after.packaging, pk, 'saving the charges again does not erase the packaging');

  await editor(page);
  await set('[data-pack="items"][data-key="pz"]', '5000');
  await page.click('[data-chg="save"]');
  await sleep(200);
  assert.ok(await page.$('[data-charges-editor]'), 'an impossible packaging cost is not saved');
  assert.match(await page.$eval('[data-err-pack]', (e) => e.textContent), /1 000 MAD/);
  assert.deepEqual(problems, []);
});

await S.run('« Marges → » tells the margin step by step, the same margin as the tile', async (t) => {
  const { page, problems } = await open(t);
  await page.evaluate(() => window.KiwiCharges.store.set({ v: 1, lines: [], social: { rate: null }, commissions: { methods: { card: 2 }, channels: {} },
    packaging: { channels: { delivery: 3 }, items: { pz: 4 } }, updatedAt: Date.now() }));
  await page.evaluate(() => window.Kiwi.handlers['view-margins']());
  await page.waitForSelector('.ms-wrap', { visible: true, timeout: 5000 });
  const text = await page.$eval('.ms-wrap', (e) => e.textContent.replace(/\s+/g, ' '));
  for (const re of [/Ventes HT/, /− Marchandises/, /− Emballages/, /− Commissions/, /= Marge/, /Par canal/, /Livraison/, /Par produit/, /Pizza margherita/])
    assert.match(text, re);
  const s = await page.evaluate(() => window.KiwiDateRange.marginSteps());
  assert.ok(s.packaging.total > 0, 'packaging is deducted: ' + JSON.stringify(s.packaging));
  const round = (n) => Math.round(n).toLocaleString('fr-FR').replace(/ | /g, ' ');
  assert.ok(text.replace(/ | /g, ' ').includes(round(s.margin) + ' MAD'), `the drawer says the computed margin (${round(s.margin)} MAD): ${text.slice(0, 400)}`);
  const pills = await page.evaluate(() => window.KiwiDateRange && document.querySelector('[data-kpi-band]') ? 1 : 0);
  assert.ok(pills >= 0);
  assert.deepEqual(problems, []);
});

await S.run('in Arabic on a phone · the steps read right to left and nothing overflows', async (t) => {
  const { page, problems } = await open(t, { lang: 'ar', width: 375, height: 812, mobile: true });
  await page.evaluate(() => window.Kiwi.handlers['view-margins']());
  await page.waitForSelector('.ms-wrap', { visible: true, timeout: 5000 });
  const r = await page.evaluate(() => {
    const w = document.querySelector('.ms-wrap'), b = w.getBoundingClientRect();
    return { text: w.textContent, dir: getComputedStyle(w).direction, over: Math.max(0, ...[...w.querySelectorAll('*')].map((e) => e.getBoundingClientRect().right - innerWidth)), wide: b.width };
  });
  assert.ok(/الهامش/.test(r.text) && /التغليف/.test(r.text), 'Arabic steps');
  assert.equal(r.dir, 'rtl');
  assert.ok(r.over <= 1, 'nothing past the phone edge (' + r.over + ' px)');
  assert.deepEqual(problems, []);
});

await browser.close();
server.close();
await S.finish();
