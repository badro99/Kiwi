#!/usr/bin/env node
/* La caisse au téléphone (Design 2027), au toucher sur un iPhone 390 x 844.
 *   node tools/caisse-phone-browser-test.mjs
 *
 * Audit du 30 nov. 2026 (« absolument pas fonctionnel » en démo client) :
 * quatre rangées de catégories avant le premier plat, deux plats par écran,
 * le paiement à 82 % de hauteur avec le pavé sous « Valider », rien pour dire
 * qu'une vente est passée, aucun moyen de changer de caissier, et une salle de
 * 640 px à faire glisser dans un écran de 390. assets/caisse-phone.{css,js}
 * et la tête de Plus (assets/caisse/till-frame.js) y répondent ; ce test les
 * tient. Une tablette garde le plan : vérifié à la fin. */
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { suite } from './browser-trace.mjs';

const root = process.env.KIWI_ROOT || path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let puppeteer;
try { puppeteer = createRequire(path.join(root, 'app/package.json'))('puppeteer-core'); }
catch { console.log('○ skip: puppeteer-core unavailable'); process.exit(process.env.CI ? 1 : 0); }
const bin = process.env.KIWI_CHROMIUM_BIN || ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/chromium', '/usr/bin/google-chrome'].find(fs.existsSync);
if (!bin) { console.log('○ skip: Chromium unavailable'); process.exit(process.env.CI ? 1 : 0); }

const mime = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.json': 'application/json', '.woff2': 'font/woff2', '.png': 'image/png', '.webp': 'image/webp', '.jpg': 'image/jpeg' };
const server = http.createServer((rq, res) => {
  const p = path.resolve(root, '.' + decodeURIComponent(new URL(rq.url, 'http://local').pathname));
  if (!p.startsWith(root + path.sep)) { res.writeHead(403); res.end(); return; }
  fs.readFile(p, (err, data) => { res.writeHead(err ? 404 : 200, { 'Content-Type': mime[path.extname(p)] || 'application/octet-stream' }); res.end(err ? '' : data); });
});
server.keepAliveTimeout = 30000;
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${server.address().port}`;
const browser = await puppeteer.launch({ executablePath: bin, headless: true, args: ['--no-sandbox', '--lang=fr-FR', '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1'] });
const S = suite('caisse-phone', { browser });
const IPHONE = { width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 2 };
const UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1';
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

/* A tap on the last visible element (light or shadow DOM) whose text matches. */
async function tapText(page, re, scope = 'button,[role=button],[data-action],k-button,[data-id]') {
  const h = await page.evaluateHandle((s, r) => {
    const rx = new RegExp(r), out = [];
    const walk = (node) => node.querySelectorAll('*').forEach((e) => {
      if (e.matches(s) && rx.test((e.textContent || '').trim() + ' ' + (e.getAttribute('aria-label') || ''))) {
        const b = e.getBoundingClientRect();
        if (b.width && b.height && b.bottom > 0 && b.top < innerHeight) out.push(e);
      }
      if (e.shadowRoot) walk(e.shadowRoot);
    });
    walk(document);
    return out[out.length - 1] || null;
  }, scope, re);
  const el = h.asElement();
  assert.ok(el, `nothing to tap for /${re}/`);
  await el.tap();
  await wait(600);
}

async function openTill(t, viewport) {
  const ctx = await browser.createBrowserContext();
  t.defer(() => ctx.close());
  const page = t.watch(await ctx.newPage());
  await page.emulate({ viewport, userAgent: UA });
  await page.goto(base + '/kiwi-caisse.html?skin=2027', { waitUntil: 'networkidle2' });
  await page.waitForFunction(() => window.KiwiTillFrame && customElements.get('k-bill'));
  await tapText(page, 'Ouvrir la caisse');
  await page.keyboard.type('500');
  await tapText(page, 'Ouvrir la caisse');
  await wait(1200);
  return page;
}

await S.run('a takeaway sale on an iPhone, start to paid', async (t) => {
  const page = await openTill(t, IPHONE);

  t.step('the categories are one line and the dishes start high');
  const cats = await page.$eval('#cat-pills', (e) => ({ h: e.getBoundingClientRect().height, wrap: getComputedStyle(e).flexWrap, sw: e.scrollWidth, cw: e.clientWidth }));
  assert.equal(cats.wrap, 'nowrap', 'the category chips do not wrap');
  assert.ok(cats.h < 70, `one row of chips (${cats.h}px)`);
  assert.ok(cats.sw > cats.cw, 'the rest of the chips scroll sideways');
  const tiles = await page.evaluate(() => {
    const g = document.querySelector('k-menu-grid');
    return [...g.shadowRoot.querySelectorAll('.tile')].filter((e) => { const b = e.getBoundingClientRect(); return b.top >= 0 && b.bottom <= innerHeight; }).length;
  });
  assert.ok(tiles >= 6, `at least six dishes on the first screen (${tiles})`);
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390, 'no sideways page scroll');

  t.step('typing a Montant libre note: the bars step aside for the keyboard');
  await tapText(page, 'Montant libre', '#mlibre-toggle');
  await page.tap('#mlibre-note');
  await wait(300);
  const typing = await page.evaluate(() => ['#kit-tabbar', '.rightpanel'].map((s) => getComputedStyle(document.querySelector(s)).visibility));
  assert.deepEqual(typing, ['hidden', 'hidden'], 'the tab capsule and the Addition bar leave while typing');
  await page.evaluate(() => document.activeElement.blur());
  await tapText(page, 'Montant libre', '#mlibre-toggle');
  assert.equal(await page.evaluate(() => getComputedStyle(document.querySelector('#kit-tabbar')).visibility), 'visible', 'they come back after');

  t.step('two dishes, the bill, cash: the payment fills the screen');
  await tapText(page, 'Salade marocaine');
  await tapText(page, 'Harira');
  await tapText(page, 'Addition|MAD', '#rp-peek');
  await tapText(page, 'Encaisser');
  await tapText(page, 'Espèces');
  const rp = await page.$eval('.rightpanel', (e) => e.getBoundingClientRect().height);
  assert.ok(rp >= 840, `the paying sheet takes the screen (${rp}px)`);

  t.step('Valider: the paid moment shows the amount, the sheet folds back');
  await page.evaluate(() => { window.__paid = 0; new MutationObserver(() => { const b = document.querySelector('.kiwi-paid.is-in'); if (b) window.__paid = b.textContent; }).observe(document.body, { subtree: true, attributes: true, childList: true }); });
  await tapText(page, 'Valider');
  await page.waitForFunction(() => window.__paid, { timeout: 5000 });
  assert.match(await page.evaluate(() => window.__paid), /80,00\s*MAD.*Encaissé/);
  await wait(800);
  assert.equal(await page.evaluate(() => document.body.classList.contains('ticket-open')), false, 'the empty bill does not stay open');

  t.step('a toast shows at the top, one at a time');
  const toasts = await page.$$eval('#toast-stack > .toast', (els) => els.filter((e) => getComputedStyle(e).display !== 'none').map((e) => e.getBoundingClientRect().top));
  assert.ok(toasts.length <= 1, `at most one toast (${toasts.length})`);
  if (toasts.length) assert.ok(toasts[0] < 120, `the toast sits at the top (${toasts[0]})`);
});

await S.run('Plus on a phone: the cashier, then the tables as cards', async (t) => {
  const page = await openTill(t, IPHONE);

  t.step('Plus starts with the cashier: change cashier, language and sign out');
  await tapText(page, 'Plus|More', '[data-id]');
  await page.waitForFunction(() => document.querySelector('k-sheet[open]'));
  const rows = await page.evaluate(() => [...document.querySelectorAll('k-sheet[open] k-list')].map((l) => (l.rows || []).map((r) => r.id)).flat());
  assert.deepEqual(rows.slice(0, 2), ['me.switch', 'me'], `the cashier rows come first (${rows.slice(0, 4).join(', ')})`);
  await tapText(page, '^Langue');
  await page.waitForFunction(() => document.querySelector('k-popover[open]'));
  const pop = await page.evaluate(() => document.querySelector('k-popover[open]').textContent + [...document.querySelectorAll('k-popover[open] *')].map((e) => e.shadowRoot ? e.shadowRoot.textContent : '').join(' '));
  assert.match(pop, /Changer de caissier/);
  assert.match(pop, /Se déconnecter/);
  await page.keyboard.press('Escape');
  await wait(500);

  t.step('Salle: every table is a card, grouped by room, the plan steps aside');
  await tapText(page, 'Salle', '[data-id]');
  await page.waitForSelector('.kq-table');
  const salle = await page.evaluate(() => ({
    cards: document.querySelectorAll('.kq-table').length,
    tables: new Set([...document.querySelectorAll('.view-salle [data-table]:not(.kq-table)')].map((e) => e.dataset.table)).size,
    heads: [...document.querySelectorAll('.kq-tables-h')].map((h) => h.textContent),
    plan: [...document.querySelectorAll('.view-salle > .plan-canvas')].some((c) => c.getBoundingClientRect().height > 0),
    sw: document.documentElement.scrollWidth,
  }));
  assert.equal(salle.cards, salle.tables, 'one card per table of the plan');
  assert.ok(salle.heads.length >= 2 && salle.heads.every((h) => /\S/.test(h) && !/^[a-z]/.test(h)), `rooms named from the plan (${salle.heads.join(' | ')})`);
  assert.equal(salle.plan, false, 'the drawn room is not shown on a phone');
  assert.equal(salle.sw, 390, 'no sideways scroll in Salle');

  t.step('a card opens its table exactly like the plan');
  const free = await page.$eval('.kq-table.is-free', (e) => e.getAttribute('data-for'));
  await page.tap(`.kq-table[data-for="${free}"]`);
  await wait(800);
  assert.match(await page.evaluate(() => document.body.innerText), new RegExp('Ouvrir la table ' + free));
});

await S.run('a tablet keeps the drawn room', async (t) => {
  const page = await openTill(t, { width: 1024, height: 768, isMobile: true, hasTouch: true, deviceScaleFactor: 1 });
  await tapText(page, 'Salle', '[data-id]');
  await wait(800);
  const tab = await page.evaluate(() => ({
    cards: [...document.querySelectorAll('.kq-tables')].some((e) => e.getBoundingClientRect().height > 0),
    plan: [...document.querySelectorAll('.view-salle > .plan-canvas')].some((c) => c.getBoundingClientRect().height > 0),
  }));
  assert.equal(tab.cards, false, 'no table cards on a tablet');
  assert.equal(tab.plan, true, 'the plan is drawn on a tablet');
});

await S.finish();
await browser.close();
server.close();
