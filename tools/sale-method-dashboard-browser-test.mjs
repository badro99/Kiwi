#!/usr/bin/env node
/* « Corriger le paiement » au tableau de bord, à l'écran · Ventes & activité.
 *   node tools/sale-method-dashboard-browser-test.mjs
 *
 * Le vrai tableau de bord, une vraie session simulée (KiwiEnv.isReal), cinq
 * ventes du jour : le bouton n'est que sur les deux que la route accepterait.
 * Le propriétaire ouvre la carte, choisit espèces, confirme : la route reçoit
 * { merchant, id, method:'cash', source:'dashboard' }, la vente locale passe en
 * espèces et la liste le dit. Un refus (accord du propriétaire requis) laisse
 * une phrase et ferme le bouton. En arabe, la fenêtre est en arabe et à droite.
 * Hors vraie session, aucun bouton.
 */
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { suite } from './browser-trace.mjs';
import { pinTradingHour } from './demo-clock.mjs';

const root = process.env.KIWI_ROOT || path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let puppeteer;
try { puppeteer = createRequire(path.join(root, 'app/package.json'))('puppeteer-core'); }
catch { console.log('○ skip: puppeteer-core unavailable'); process.exit(process.env.CI ? 1 : 0); }
const bin = process.env.KIWI_CHROMIUM_BIN || ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/chromium', '/usr/bin/google-chrome'].find(fs.existsSync);
if (!bin) { console.log('○ skip: Chromium unavailable'); process.exit(process.env.CI ? 1 : 0); }

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2' };
const posts = [];
let reply = { status: 200, body: {} };
const server = http.createServer((req, res) => {
  const pathname = decodeURIComponent(new URL(req.url, 'http://local').pathname);
  if (pathname === '/kiwi-sw.js') { res.writeHead(404); res.end(); return; }
  if (pathname === '/api/sale/method') {
    let raw = '';
    req.on('data', (c) => { raw += c; });
    req.on('end', () => {
      let body = {}; try { body = JSON.parse(raw); } catch (_) {}
      posts.push(body);
      const out = typeof reply.body === 'function' ? reply.body(body) : reply.body;
      res.writeHead(reply.status, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(out));
    });
    return;
  }
  if (pathname.startsWith('/api/')) {
    res.writeHead(pathname === '/api/me' ? 200 : 404, { 'Content-Type': 'application/json' });
    res.end(pathname === '/api/me' ? '{"authenticated":false}' : '{"error":"not-found"}');
    return;
  }
  const file = path.resolve(root, pathname === '/' ? 'dashboard.html' : pathname.replace(/^\/+/, ''));
  if (!file.startsWith(root + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
  fs.createReadStream(file).pipe(res);
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${server.address().port}`;
const browser = await puppeteer.launch({ executablePath: bin, headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage', '--lang=fr-FR'] });
const S = suite('sale-method-dashboard', { browser });
const VENUE = 'v-method-fix';

async function openDashboard(t, lang) {
  const ctx = await browser.createBrowserContext();
  t.defer(() => ctx.close());
  const page = t.watch(await ctx.newPage());
  await page.setViewport({ width: 1440, height: 900 });
  await pinTradingHour(page);   // à 5 h 30, les ventes de la dernière heure sont celles d'hier
  await page.evaluateOnNewDocument((venueId, lang) => {
    const venue = { id: venueId, name: 'Boutique banc', slug: 'method-fix', type: 'boutique', custom: true, status: 'En service', txCount: 0, staffCount: 0 };
    localStorage.setItem('kiwiCustomVenues', JSON.stringify([venue]));
    localStorage.setItem('kiwiVenue', venueId);
    localStorage.setItem('kiwiOnboarded', '1');
    localStorage.setItem('kiwiLang', lang);
  }, VENUE, lang);
  // coverage: surface=dashboard locale=fr viewport=desktop
  await page.goto(base + '/dashboard.html', { waitUntil: 'load', timeout: 30000 });
  await page.waitForFunction(() => window.KiwiVenue?.getCurrentVenueData?.()?.id && window.Kiwi?.saleMethod);
  await page.waitForSelector('.kiwi-lock-skip', { visible: true });
  await page.click('.kiwi-lock-skip');
  await page.waitForFunction(() => !document.querySelector('.app')?.classList.contains('kw-app-hidden'));
  await page.waitForFunction(() => window.Kiwi?.handlers?.['nav-transactions']?.__kiwiStarter === true);
  return page;
}

/* Cinq ventes de la dernière heure : deux corrigeables, trois non. */
async function seed(page, { real }) {
  await page.evaluate((venueId, real) => {
    window.KiwiEnv.isReal = () => real;
    window.KiwiLive = Object.assign(window.KiwiLive || {}, { merchant: () => 'boutique-banc', snapshotStatus: () => null });
    const now = Date.now();
    window.KiwiSales.addMany(venueId, [
      { amount: 120, amountCents: 12000, method: 'card', cursor: 901, ts: now - 50 * 60e3, label: 'Robe lin', ref: 'T-0901', saleId: 'sale-901' },
      { amount: 80, amountCents: 8000, method: 'cash', cursor: 902, ts: now - 40 * 60e3, label: 'Foulard', ref: 'T-0902', saleId: 'sale-902' },
      { amount: 200, amountCents: 20000, method: 'card', cursor: 903, ts: now - 30 * 60e3, label: 'Partagé', ref: 'T-0903', saleId: 'sale-903',
        paymentParts: [{ method: 'card', amountCents: 10000 }, { method: 'cash', amountCents: 10000 }] },
      { amount: 60, amountCents: 6000, method: 'cheque', cursor: 904, ts: now - 20 * 60e3, label: 'Chèque', ref: 'T-0904', saleId: 'sale-904' },
      { amount: 90, amountCents: 9000, method: 'card', cursor: 905, ts: now - 10 * 60e3, label: 'Rendu', ref: 'T-0905', saleId: 'sale-905' },
    ]);
    window.KiwiRefunds.add(venueId, { amount: 90, method: 'card', cursor: 906, ts: now - 5 * 60e3, label: 'Remboursement', saleId: 'sale-905' });
  }, VENUE, real);
  await page.click('.sidebar nav a[data-nav="transactions"]');
  await page.waitForFunction(() => window.Kiwi?.activePage === 'transactions' && document.querySelector('[data-real-tx]')?.textContent.includes('T-0901'));
}
const buttons = (page) => page.$$eval('[data-real-tx] [data-sale-method-fix]', (els) => els.map((e) => e.getAttribute('data-sale-method-fix')).sort());
/* La liste se redessine quand le rapport du jour, les annulations ou la langue arrivent : un bouton remplacé sous le clic se retouche. */
const openFix = async (page, id) => {
  for (let i = 0; ; i++) { try { await page.click(`[data-sale-method-fix="${id}"]`); return; } catch (e) { if (i >= 4) throw e; await new Promise((r) => setTimeout(r, 200)); } }
};
const methodOf = (page, cursor) => page.evaluate((v, c) => window.KiwiSales.list(v).find((s) => s.cursor === c)?.method, VENUE, cursor);

await S.run('le propriétaire corrige une vente carte en espèces', async (t) => {
  const page = await openDashboard(t, 'fr');
  await seed(page, { real: true });

  t.step('only the sales the route accepts carry the button');
  assert.deepEqual(await buttons(page), ['901', '902'], 'card and cash single payments only: not the split, the cheque, nor the refunded sale');

  t.step('open the sheet');
  await openFix(page, 901);
  await page.waitForSelector('[data-sale-method-sheet]', { visible: true });
  const sheet = await page.$eval('.kiwi-modal', (m) => ({
    title: m.querySelector('h3').textContent, desc: m.querySelector('.kiwi-modal-head p').textContent,
    opts: [...m.querySelectorAll('[data-smf-m]')].map((o) => [o.getAttribute('data-smf-m'), o.disabled, o.textContent.trim()]),
    go: m.querySelector('[data-smf-go]').disabled, fontStyle: getComputedStyle(m.querySelector('[data-smf-m]')).fontStyle,
  }));
  assert.equal(sheet.title, 'Corriger le paiement');
  assert.match(sheet.desc, /T-0901 · 120,00 MAD · encaissé en carte/);
  assert.deepEqual(sheet.opts.map((o) => o[0]), ['cash', 'card', 'transfer']);
  assert.equal(sheet.opts[1][1], true, 'the current method is shown, not pickable');
  assert.match(sheet.opts[1][2], /actuel/);
  assert.equal(sheet.go, true, 'nothing is sent before a method is picked');
  assert.equal(sheet.fontStyle, 'normal', 'type is roman');

  t.step('pick cash and confirm');
  reply = { status: 200, body: (b) => ({ ok: true, id: b.id, ref: 'T-0901', from: 'card', method: b.method, amountCents: 12000, actor: 'propriétaire', ts: Date.now() }) };
  await page.click('[data-smf-m="cash"]');
  assert.equal(await page.$eval('[data-smf-go]', (b) => b.textContent), 'Corriger en espèces');
  if (process.env.KIWI_TEST_SCREENSHOT) { await new Promise((r) => setTimeout(r, 600)); await page.screenshot({ path: process.env.KIWI_TEST_SCREENSHOT.replace(/\.png$/, '-sheet.png') }); }
  await page.click('[data-smf-go]');
  await page.waitForFunction(() => !document.querySelector('[data-sale-method-sheet]'));
  assert.deepEqual(posts.at(-1), { merchant: 'boutique-banc', id: 'sale-901', method: 'cash', source: 'dashboard' }, 'the route gets the dashboard body, no code');
  assert.equal(await methodOf(page, 901), 'cash', 'the local sale is now cash, so KPIs and the day report follow');
  await page.waitForFunction(() => /Paiement corrigé · T-0901 · Espèces/.test(document.body.innerText));
  await page.waitForFunction(() => { const row = [...document.querySelectorAll('[data-real-tx] .rtx-row')].find((r) => r.textContent.includes('T-0901')); return row && /Espèces/.test(row.querySelector('.rtx-m')?.textContent || ''); });
  if (process.env.KIWI_TEST_SCREENSHOT) await page.screenshot({ path: process.env.KIWI_TEST_SCREENSHOT, fullPage: false });

  t.step('a refusal leaves a sentence and closes the button');
  reply = { status: 403, body: { error: 'owner-approval-required' } };
  await openFix(page, 902);
  await page.waitForSelector('[data-sale-method-sheet]', { visible: true });
  await page.click('[data-smf-m="card"]');
  await page.click('[data-smf-go]');
  await page.waitForFunction(() => document.querySelector('[data-smf-err]')?.textContent.length > 0);
  assert.equal(await page.$eval('[data-smf-err]', (e) => e.textContent), 'Le propriétaire doit faire cette correction lui-même, depuis son tableau de bord.');
  assert.equal(await page.$eval('[data-smf-go]', (b) => b.disabled), true);
  assert.equal(await methodOf(page, 902), 'cash', 'a refused correction changes nothing locally');
});

await S.run('en arabe, la fenêtre est en arabe et de droite à gauche', async (t) => {
  const page = await openDashboard(t, 'ar');
  await seed(page, { real: true });
  await openFix(page, 901);
  await page.waitForSelector('[data-sale-method-sheet]', { visible: true });
  const ar = await page.$eval('.kiwi-modal', (m) => ({ title: m.querySelector('h3').textContent, dir: getComputedStyle(m).direction, opt: m.querySelector('[data-smf-m="cash"]').textContent }));
  assert.equal(ar.title, 'تصحيح طريقة الأداء');
  assert.equal(ar.dir, 'rtl');
  assert.equal(ar.opt, 'نقدًا');
});

await S.run('hors vraie session, aucun bouton', async (t) => {
  const page = await openDashboard(t, 'fr');
  await seed(page, { real: false });
  assert.deepEqual(await buttons(page), [], 'the demo stays the demo');
});

try { await S.finish(); } finally { server.close(); }
