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
  /* On a phone, Plus is the tablet's side menu (k-sidebar, icons and short labels) in a sheet. */
  const rows = await page.evaluate(() => [...document.querySelectorAll('k-sheet[open] k-sidebar')].map((n) => (n.sections || []).map((sec) => sec.items.map((it) => it.id))).flat(2).filter((id) => id !== 'sync'));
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
  assert.match(await page.$eval('.kq-table-meta', (e) => e.textContent), /^\d+ couverts?\b/, 'covers in words, not « 2p »');
  assert.equal(await page.evaluate(() => getComputedStyle(document.querySelector('.rightpanel')).display), 'none', 'no bill bar over the room');

  t.step('a card opens its table exactly like the plan');
  const free = await page.$eval('.kq-table.is-free', (e) => e.getAttribute('data-for'));
  await page.tap(`.kq-table[data-for="${free}"]`);
  await wait(800);
  assert.match(await page.evaluate(() => document.body.innerText), new RegExp('Ouvrir la table ' + free));

  t.step('a table sent to the kitchen opens its bill again from its card');
  await tapText(page, '^Ouvrir la table');
  await wait(800);
  await tapText(page, 'Harira');
  await tapText(page, 'Addition|MAD', '#rp-peek');
  await tapText(page, 'Envoyer en cuisine');
  await wait(1500);
  if (await page.evaluate(() => document.body.dataset.mode !== 'salle')) await tapText(page, 'Salle', '[data-id]');
  await page.evaluate(() => document.body.classList.remove('ticket-open'));
  await wait(300);
  await page.tap(`.kq-table[data-for="${free}"]`);
  await wait(800);
  const back = await page.evaluate(() => ({ open: document.body.classList.contains('ticket-open'), title: document.querySelector('k-bill').shadowRoot.querySelector('.ti')?.textContent || '' }));
  assert.ok(back.open && back.title.includes(free), `the bill of ${free} is on screen (${JSON.stringify(back)})`);
});

await S.run('the audit of 1 December: room for dishes, a bill as tall as it holds, cash in one screen', async (t) => {
  const page = await openTill(t, IPHONE);
  const panel = () => page.evaluate(() => getComputedStyle(document.querySelector('.rightpanel')).display);

  t.step('nothing rung up: no « Addition 0,00 MAD » bar, the dishes start high');
  assert.equal(await panel(), 'none', 'no bill bar while no order is on screen');
  const first = await page.evaluate(() => document.querySelector('k-menu-grid').shadowRoot.querySelector('.tile').getBoundingClientRect().top);
  assert.ok(first < 200, `the first dish starts high (${Math.round(first)}px)`);

  t.step('a dish twice: the count sits on the photo, the price stays whole');
  await tapText(page, 'Salade marocaine');
  await tapText(page, 'Harira');
  await tapText(page, 'Harira');
  assert.equal(await panel(), 'grid', 'the bar comes back with the first dish');
  const tiles = await page.evaluate(() => [...document.querySelector('k-menu-grid').shadowRoot.querySelectorAll('.tile')].filter((e) => e.querySelector('.q')).map((e) => {
    const q = e.querySelector('.q').getBoundingClientRect(), pr = e.querySelector('.pr'), r = pr.getBoundingClientRect();
    return { name: e.querySelector('.nm').textContent, full: pr.scrollWidth <= pr.clientWidth, clear: q.bottom <= r.top || q.top >= r.bottom || q.right <= r.left || q.left >= r.right };
  }));
  assert.equal(tiles.length, 2, 'two tiles carry a count');
  tiles.forEach((x) => { assert.ok(x.full && x.clear, `${x.name}: price whole and clear of the count`); });

  t.step('the bill: no second total over its title, no empty band above Total');
  await tapText(page, 'Addition|MAD', '#rp-peek');
  await wait(500);
  const bill = await page.evaluate(() => {
    const sr = document.querySelector('k-bill').shadowRoot, peek = document.getElementById('rp-peek-total').getBoundingClientRect();
    const items = [...sr.querySelectorAll('.bd > *')].map((e) => e.getBoundingClientRect().bottom);
    return { peekW: peek.width, gap: sr.querySelector('.ft').getBoundingClientRect().top - Math.max(...items), top: document.querySelector('.rightpanel').getBoundingClientRect().top };
  });
  assert.ok(bill.peekW <= 1, 'the bar’s total is not drawn over the open sheet');
  assert.ok(bill.gap < 60, `the sheet ends near its last line (${Math.round(bill.gap)}px before the foot)`);
  assert.ok(bill.top > 200, `two lines make a shorter sheet than the old 82dvh, top 152 (top ${Math.round(bill.top)})`);

  t.step('Remise: the whole sheet, Appliquer on screen');
  await tapText(page, '^Remise');
  await wait(600);
  const ap = await page.evaluate(() => { const b = document.querySelector('k-discount:not([hidden])').shadowRoot.querySelector('#ap').getBoundingClientRect(); return { top: b.top, bottom: b.bottom }; });
  assert.ok(ap.bottom <= 844 && ap.top > 0, `Appliquer is on screen (${Math.round(ap.top)}-${Math.round(ap.bottom)})`);
  await page.evaluate(() => document.querySelector('k-discount:not([hidden])').shadowRoot.querySelector('.hd button').click());
  await wait(500);

  t.step('cash: every key above Valider');
  await tapText(page, 'Encaisser');
  await tapText(page, 'Espèces');
  await wait(700);
  const cash = await page.evaluate(() => {
    const sr = document.querySelector('k-pay:not([hidden])').shadowRoot, keys = [...sr.querySelectorAll('.k-kp__k')];
    return { last: Math.max(...keys.map((k) => k.getBoundingClientRect().bottom)), pri: sr.querySelector('.pri').getBoundingClientRect().top, keyH: keys[0].getBoundingClientRect().height };
  });
  assert.ok(cash.last <= cash.pri, `the last key row ends above Valider (${Math.round(cash.last)} ≤ ${Math.round(cash.pri)})`);
  assert.ok(cash.keyH >= 44, `keys stay a full touch target (${cash.keyH}px)`);

  t.step('Autre is not confirmed as cash');
  await tapText(page, 'Autre \\(virement');
  await wait(400);
  const other = await page.evaluate(() => document.querySelector('k-pay:not([hidden])').shadowRoot.textContent);
  assert.doesNotMatch(other, /Valider en espèces|sur votre terminal\. Quand/, 'Autre has its own words');
  assert.match(other, /virement ou portefeuille\. Quand le paiement est reçu/);
});

await S.run('the second round of 1 December: a desk keyboard types the float, the kitchen strip, the bill steppers', async (t) => {
  const ctx = await browser.createBrowserContext();
  t.defer(() => ctx.close());
  const page = t.watch(await ctx.newPage());
  await page.emulate({ viewport: IPHONE, userAgent: UA });
  await page.goto(base + '/kiwi-caisse.html?skin=2027', { waitUntil: 'networkidle2' });
  await page.waitForFunction(() => window.KiwiTillFrame && customElements.get('k-bill'));

  t.step('the opening float takes a keyboard, not only taps');
  await tapText(page, 'Ouvrir la caisse');
  await page.keyboard.type('500', { delay: 40 });
  await page.keyboard.press('Backspace');
  await page.keyboard.type('0');
  await wait(300);
  const fig = await page.evaluate(() => { let s = ''; const walk = (n) => n.querySelectorAll('*').forEach((e) => { if (e.matches('[data-key-figure], .fig .k-display') && e.getBoundingClientRect().width) s = e.textContent; if (e.shadowRoot) walk(e.shadowRoot); }); walk(document); return s.replace(/\s/g, ''); });
  assert.match(fig, /^500,00/, `typed 500 shows 500,00 (${fig})`);
  await tapText(page, 'Ouvrir la caisse');
  await wait(1200);
  assert.equal(await page.evaluate(() => document.getElementById('ho-ecart-val').textContent), 'À saisir', 'the handover gap says what is missing, not a lone dot');

  t.step('the kitchen: the station strip gets the row, history keeps its icon and count');
  await tapText(page, '', '[data-id="kitchen"]');
  const kds = await page.evaluate(() => { const bar = document.getElementById('kit-bar').getBoundingClientRect(), h = document.getElementById('kit-history-toggle'); return { bar: bar.width, hw: h.getBoundingClientRect().width, name: h.textContent.replace(/\d/g, '').trim() }; });
  assert.ok(kds.bar > 260, `the stations have room (${Math.round(kds.bar)}px)`);
  assert.ok(kds.hw < 100, `history is an icon and its count (${Math.round(kds.hw)}px)`);
  assert.ok(/Historique/.test(kds.name), 'its word stays for screen readers');
  await tapText(page, '', '[data-id="takeaway"]');

  t.step('the bill’s − and + are 40px');
  await tapText(page, 'Harira');
  await tapText(page, 'Harira');
  await tapText(page, 'Addition|MAD', '#rp-peek');
  await wait(500);
  const qb = await page.evaluate(() => [...document.querySelector('k-bill').shadowRoot.querySelectorAll('.qb')].map((b) => Math.round(b.getBoundingClientRect().width)));
  assert.ok(qb.length && qb.every((w) => w >= 40), `steppers ${qb.join(', ')}`);

  t.step('a dish comment opens at the top, above where the iOS keyboard rises');
  if (!(await page.evaluate(() => /Commentaire du plat/.test(document.querySelector('k-bill').shadowRoot.textContent)))) {
    await page.evaluate(() => { const sr = document.querySelector('k-bill').shadowRoot; (sr.querySelector('.ln .r') || sr.querySelector('.bd > *')).click(); });
    await wait(400);
  }
  await tapText(page, 'Commentaire du plat');
  await wait(400);
  const cf = await page.evaluate(() => document.querySelector('.cf-sheet').getBoundingClientRect().bottom);
  assert.ok(cf < 460, `Enregistrer above the keyboard line (sheet ends at ${Math.round(cf)})`);
  await tapText(page, '^Annuler', '.cf-sheet button');

  t.step('switching to English redraws the menu prices too, not only the bill');
  await page.evaluate(() => window.KiwiCaisseLang.set('en'));
  await wait(800);
  const prices = await page.evaluate(() => [...document.querySelector('k-menu-grid').shadowRoot.querySelectorAll('.pr')].slice(0, 3).map((e) => e.textContent));
  assert.ok(prices.length && prices.every((s) => /\d\.\d\d/.test(s)), `English prices on the tiles (${prices.join(' | ')})`);
  await page.evaluate(() => window.KiwiCaisseLang.set('fr'));
});

await S.run('a 360-wide phone: the split sheet keeps both margins', async (t) => {
  const page = await openTill(t, { width: 360, height: 780, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
  await tapText(page, 'Harira');
  await tapText(page, 'Zaalouk');
  await tapText(page, 'Addition|MAD', '#rp-peek');
  await tapText(page, '^Diviser');
  await wait(600);
  const sp = await page.evaluate(() => { const s = document.querySelector('k-split:not([hidden])'); const b = s.shadowRoot.querySelector('.sp').getBoundingClientRect(); return { host: s.getBoundingClientRect().width, left: b.left, right: innerWidth - b.right }; });
  assert.ok(sp.host <= 360, `the sheet is no wider than the screen (${Math.round(sp.host)})`);
  assert.ok(Math.abs(sp.left - sp.right) <= 4, `same margin both sides (${Math.round(sp.left)} / ${Math.round(sp.right)})`);
});

await S.run('a phone held sideways: the till opens, the bill is a column', async (t) => {
  const page = await openTill(t, { width: 844, height: 390, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });

  t.step('the opening float could be confirmed (keypad keys fit a 390 screen)');
  assert.equal(await page.evaluate(() => !document.querySelector('k-cash-count')?.isConnected || !document.querySelector('k-sheet[open]')), true, 'the opening sheet closed');

  t.step('dishes show under one row of controls');
  const tiles = await page.evaluate(() => [...document.querySelector('k-menu-grid').shadowRoot.querySelectorAll('.tile')].filter((e) => { const b = e.getBoundingClientRect(); return b.width && b.top >= 0 && b.bottom <= innerHeight; }).length);
  assert.ok(tiles >= 4, `at least four dishes in view (${tiles})`);

  t.step('the bill bar sits beside the capsule, the bill opens as a column at the end');
  await tapText(page, 'Harira');   /* the bar shows once an order is on screen (2026-12-01) */
  const closed = await page.evaluate(() => ({ tab: document.querySelector('#kit-tabbar').getBoundingClientRect().toJSON(), rp: document.querySelector('.rightpanel').getBoundingClientRect().toJSON() }));
  assert.ok(closed.tab.right <= closed.rp.left, 'capsule and bill bar share the bottom row');
  await tapText(page, 'Addition|MAD', '#rp-peek');
  const open = await page.evaluate(() => {
    const rp = document.querySelector('.rightpanel').getBoundingClientRect();
    const pri = document.querySelector('k-bill').shadowRoot.querySelector('#pri');
    return { left: rp.left, width: rp.width, top: rp.top, pay: pri ? pri.getBoundingClientRect().width : 0, padEnd: parseFloat(getComputedStyle(document.querySelector('.main')).paddingInlineEnd) };
  });
  assert.ok(open.width <= 400 && open.left > 400 && open.top < 2, `the bill is an upright-phone column at the end (${Math.round(open.left)} + ${Math.round(open.width)})`);
  assert.ok(open.pay > 250, `Encaisser keeps its width (${Math.round(open.pay)})`);
  assert.ok(open.padEnd >= open.width - 1, 'the menu steps aside for the open bill');

  t.step('cash payment sideways keeps « Reçu » in view (audit 5: it scrolled off the top)');
  await (await page.evaluateHandle(() => document.querySelector('k-bill').shadowRoot.querySelector('#pri'))).asElement().tap();
  await wait(900);
  const cash = await page.waitForFunction(() => { const k = [...document.querySelectorAll('k-pay')].find((x) => x.getBoundingClientRect().width); return k && k.shadowRoot.querySelector('.mt[data-method="cash"]'); }, { timeout: 5000 });
  await cash.asElement().tap();
  await wait(1200);
  const rc = await page.evaluate(() => { const k = [...document.querySelectorAll('k-pay')].find((x) => x.getBoundingClientRect().width); const d = k.shadowRoot.querySelector('.cash .disp'); return { disp: d.getBoundingClientRect().top, pay: k.getBoundingClientRect().top }; });
  assert.ok(rc.disp >= rc.pay - 1, `« Reçu » stays at or below the payment's top edge (${Math.round(rc.disp)} vs ${Math.round(rc.pay)})`);
});

await S.run('the boutique sideways: the picker’s Add in reach, the ticket a column', async (t) => {
  const ctx = await browser.createBrowserContext();
  t.defer(() => ctx.close());
  const page = t.watch(await ctx.newPage());
  await page.emulate({ viewport: { width: 844, height: 390, isMobile: true, hasTouch: true, deviceScaleFactor: 2 }, userAgent: UA });
  await page.goto(base + '/kiwi-caisse.html?skin=2027', { waitUntil: 'networkidle2' });
  await page.waitForFunction(() => window.KiwiPosDispatch && window.KiwiBoutiqueCatalog, { timeout: 20000 });
  await page.evaluate(() => window.KiwiPosDispatch.unlockById('boutique'));
  await page.waitForFunction(() => document.querySelector('.bq-card'), { timeout: 20000 });
  await wait(800);

  t.step('the size picker keeps « Ajouter au ticket » on screen');
  await page.tap('.bq-card');
  await page.waitForSelector('#bq-sheet-add', { visible: true });
  await wait(500);
  const add = await page.$eval('#bq-sheet-add', (e) => e.getBoundingClientRect().bottom);
  assert.ok(add <= 390, `Add sits inside the screen (${Math.round(add)})`);
  await page.tap('#bq-sheet-add');
  await wait(800);

  t.step('the ticket opens as a column at the end, its lines readable, Encaisser in view');
  await page.evaluate(() => document.querySelector('.vx-root:not(.vx-ticket-open) .vx-peek')?.click());
  await wait(800);
  const tk = await page.evaluate(() => {
    const box = document.querySelector('#bq-ticket').getBoundingClientRect();
    const lines = document.querySelector('#bq-tk-lines').getBoundingClientRect();
    const pay = [...document.querySelectorAll('#bq-ticket k-button')].pop().getBoundingClientRect();
    return { left: box.left, lines: lines.height, pay: pay.bottom, mask: getComputedStyle(document.querySelector('#bq-tk-lines')).maskImage || getComputedStyle(document.querySelector('#bq-tk-lines')).webkitMaskImage };
  });
  assert.ok(tk.left > 400, `the ticket sits at the end (${Math.round(tk.left)})`);
  assert.ok(tk.lines >= 90, `at least one line shows (${Math.round(tk.lines)} px)`);
  assert.ok(tk.pay <= 390, `Encaisser is on screen (${Math.round(tk.pay)})`);
  assert.match(tk.mask, /gradient/, 'the lines fade under the foot instead of being cut');

  t.step('Vider sits in the ticket bar; the article grid starts high (audit 2026-12-01)');
  const bar = await page.evaluate(() => ({ vider: document.querySelector('#bq-tk-reset').getBoundingClientRect().bottom, peek: document.querySelector('#bq-ticket .vx-peek').getBoundingClientRect().bottom, lines: document.querySelector('#bq-tk-lines').getBoundingClientRect().top, card: document.querySelector('.bq-card').getBoundingClientRect().top }));
  assert.ok(bar.vider <= bar.peek && bar.lines <= bar.peek + 1, `no row of its own for Vider (bar ${Math.round(bar.peek)}, lines ${Math.round(bar.lines)})`);
  assert.ok(bar.card < 200, `the first article starts high (${Math.round(bar.card)})`);

  t.step('paying sideways: every method on one screen');
  await page.evaluate(() => [...document.querySelectorAll('#bq-ticket button, #bq-ticket k-button')].find((b) => /^Encaisser/.test(b.textContent.trim()) && b.getBoundingClientRect().width).click());
  await page.waitForSelector('#bq-pay-veil.is-open .bq-pay-opt', { visible: true });
  await wait(500);
  const pay = await page.evaluate(() => { const m = document.querySelector('#bq-pay-veil .modal'); const last = [...m.querySelectorAll('.bq-pay-opt')].pop().getBoundingClientRect(); return { sh: m.scrollHeight, ch: m.clientHeight, last: last.bottom }; });
  assert.ok(pay.last <= 390, `the last method is on screen (${Math.round(pay.last)})`);
});

await S.run('native feel: press, pull a sheet down, flick the bill', async (t) => {
  const page = await openTill(t, IPHONE);

  t.step('a control answers the touch-down, and no :hover stays behind');
  const feel = await page.evaluate(async () => {
    const b = document.querySelector('#mlibre-toggle'), r = b.getBoundingClientRect();
    b.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerType: 'touch', clientX: r.left + 4, clientY: r.top + 4 }));
    await new Promise((res) => setTimeout(res, 150));
    for (let i = 0; i < 40 && getComputedStyle(b).scale !== '0.97'; i++) await new Promise((res) => setTimeout(res, 50));   // un appareil chargé finit la pression plus tard
    const scale = getComputedStyle(b).scale;
    b.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, pointerType: 'touch' }));
    return { scale, overscroll: getComputedStyle(document.documentElement).overscrollBehaviorY };
  });
  assert.equal(feel.scale, '0.97', 'pressed controls scale down');
  assert.equal(feel.overscroll, 'none', 'no pull-to-refresh over the till');

  t.step('the bill bar flicked up opens the bill, flicked down closes it');
  await tapText(page, 'Harira');
  const flick = async (dy) => {
    const b = await page.$eval('#rp-peek', (e) => { const r = e.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
    await page.touchscreen.touchStart(b.x, b.y);
    for (let i = 1; i <= 6; i++) { await page.touchscreen.touchMove(b.x, b.y + (dy * i) / 6); await wait(16); }
    await page.touchscreen.touchEnd();
    await wait(600);
    return page.evaluate(() => document.body.classList.contains('ticket-open'));
  };
  assert.equal(await flick(-120), true, 'flick up opens');
  assert.equal(await flick(160), false, 'flick down closes');

  t.step('a dialog pulled down by its top closes; a nudge springs back');
  await tapText(page, 'Plus|More', '[data-id]');
  await page.waitForFunction(() => document.querySelector('k-sheet[open]'));
  await tapText(page, '^Mouvement caisse');
  await wait(600);
  const veil = await page.evaluate(() => !!document.querySelector('.modal-veil.is-open .modal'));
  assert.ok(veil, 'a dialog is open');
  const pull = async (dist) => {
    const b = await page.evaluate(() => { const r = document.querySelector('.modal-veil.is-open .modal').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + 24 }; });
    await page.touchscreen.touchStart(b.x, b.y);
    for (let i = 1; i <= 8; i++) { await page.touchscreen.touchMove(b.x, b.y + (dist * i) / 8); await wait(30); }
    await page.touchscreen.touchEnd();
    await wait(700);
    return page.evaluate(() => !!document.querySelector('.modal-veil.is-open'));
  };
  assert.equal(await pull(30), true, 'a short pull springs back');
  assert.equal(await pull(320), false, 'a long pull closes');
});

/* r22 (owner, 6 Dec 2026, « fix »): a store's own drawn plan (.plan-real) had
   no cards on a phone, its 880-wide room shrunk into the screen. The real
   floor code paints it here from a designer plan (setupRealSalle), as on a
   paired store. */
await S.run('a store’s own drawn plan: its tables are cards too', async (t) => {
  const page = await openTill(t, IPHONE);
  await tapText(page, 'Salle', '[data-id]');
  await page.evaluate(() => {
    window.storeIsReal = () => true;
    window.KiwiFloorPlan = {
      zones: [{ id: 'z1', name: 'Grande salle', room: { w: 880, h: 540 } }, { id: 'z2', name: 'Terrasse', room: { w: 880, h: 540 } }],
      tables: [
        { num: '11', zone: 'z1', x: 120, y: 120, w: 90, h: 90, shape: 'rect', seats: 4 },
        { num: '12', zone: 'z1', x: 320, y: 120, w: 90, h: 90, shape: 'round', seats: 2 },
        { num: '21', zone: 'z2', x: 120, y: 300, w: 90, h: 90, shape: 'rect', seats: 6 },
      ], elements: [], staff: [],
    };
    setupRealSalle();
  });
  await page.waitForFunction(() => document.querySelectorAll('.kq-table').length === 3);
  const real = await page.evaluate(() => ({
    cards: [...document.querySelectorAll('.kq-table')].map((c) => c.getAttribute('data-for')),
    heads: [...document.querySelectorAll('.kq-tables-h')].map((h) => h.textContent),
    room: [...document.querySelectorAll('.view-salle > .plan-real')].some((c) => c.getBoundingClientRect().height > 0),
    demo: [...document.querySelectorAll('.kq-table')].some((c) => !/^(11|12|21)$/.test(c.getAttribute('data-for'))),
    sw: document.documentElement.scrollWidth,
  }));
  assert.deepEqual(real.cards, ['11', '12', '21'], 'one card per table of the drawn plan, in its order');
  assert.deepEqual(real.heads, ['Grande salle', 'Terrasse'], 'grouped under the plan’s own zone names');
  assert.equal(real.demo, false, 'no card from the hidden demo room');
  assert.equal(real.room, false, 'the drawn room steps aside on a phone');
  assert.equal(real.sw, 390, 'no sideways scroll');
  /* A press held on table 12 while table 11 changes on the plan (a status, the
     minutes of a seated table): the cards repaint under the finger. They used to
     be rebuilt, the press began on one node and ended on another, and the tap
     was lost; they now repaint in place (serveur rework, 6 Dec 2026). */
  const c12 = await page.$eval('.kq-table[data-for="12"]', (c) => { window.__card12 = c; const r = c.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
  await page.mouse.move(c12.x, c12.y);
  await page.mouse.down();
  await page.evaluate(() => { const t = document.querySelector('.view-salle .plan-real [data-table="11"]') || document.querySelector('.view-salle [data-table="11"]:not(.kq-table)'); t.setAttribute('aria-label', 'Table 11 · occupée depuis 12 min'); });
  await page.waitForFunction(() => /12 min/.test(document.querySelector('.kq-table[data-for="11"]').getAttribute('aria-label') || ''), { timeout: 3000 });
  assert.ok(await page.evaluate(() => document.querySelector('.kq-table[data-for="12"]') === window.__card12), 'the pressed card keeps its node while table 11 repaints');
  await page.mouse.up();
  await wait(800);
  assert.ok(await page.evaluate(() => !!document.querySelector('.modal-veil.is-open') || document.querySelector('.cplan-tbl[data-table="12"]')?.matches('.is-selected')),
    'a card opens its table like a tap on the plan, even with the cards repainting under the finger');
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
