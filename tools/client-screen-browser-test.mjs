#!/usr/bin/env node
/* L'écran client (kiwi-ecran-client.html), 21 déc. 2026. Deux vraies fenêtres
 * du même navigateur : la caisse, et l'écran tourné vers le client.
 *   · il s'ouvre par le menu du caissier ;
 *   · il montre les articles et le total de la caisse, puis merci et la monnaie ;
 *   · il ne dit jamais l'addition d'une table qu'on ne fait que consulter, ni
 *     le nom du client ou du caissier ;
 *   · il ne parle qu'à la caisse du même ordinateur : aucune requête /api ;
 *   · en arabe, il se lit de droite à gauche, sans mot français.
 *   KIWI_CLIENT_SHOTS=<dossier> enregistre les écrans.
 *   node tools/client-screen-browser-test.mjs */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { suite } from './browser-trace.mjs';
import { openServiceFloat, tkAct } from './surface-matrix-credit-lib.mjs';
import { pinTradingHour } from './demo-clock.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let puppeteer;
try { puppeteer = createRequire(path.join(root, 'app/package.json'))('puppeteer-core'); }
catch { console.log('○ skip: puppeteer-core unavailable'); process.exit(process.env.CI ? 1 : 0); }
const bin = process.env.KIWI_CHROMIUM_BIN || ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/chromium', '/usr/bin/google-chrome'].find(fs.existsSync);
if (!bin) { console.log('○ skip: Chromium unavailable'); process.exit(process.env.CI ? 1 : 0); }
const SHOTS = process.env.KIWI_CLIENT_SHOTS || '';
const mime = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.json': 'application/json', '.png': 'image/png', '.webp': 'image/webp' };
const server = http.createServer((q, a) => {
  const pathname = decodeURIComponent(new URL(q.url, 'http://local').pathname);
  if (pathname.startsWith('/api/') || pathname === '/kiwi-sw.js') { a.writeHead(404); a.end(); return; }
  const p = path.resolve(root, '.' + pathname);
  if (!p.startsWith(root + path.sep)) { a.writeHead(403); a.end(); return; }
  fs.readFile(p, (err, data) => { a.writeHead(err ? 404 : 200, { 'Content-Type': mime[path.extname(p)] || 'application/octet-stream' }); a.end(err ? '' : data); });
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${server.address().port}`;
const browser = await puppeteer.launch({ executablePath: bin, headless: true, args: ['--no-sandbox', '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1'] });
const S = suite('client-screen', { browser });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const ok = (yes, msg) => { assert.ok(yes, msg); console.log('  ✓ ' + msg); };

async function openTill(t, url, wait) {
  const ctx = await browser.createBrowserContext(); t.defer(() => ctx.close());
  const page = t.watch(await ctx.newPage());
  await pinTradingHour(page);
  await page.setViewport({ width: 1366, height: 900 });
  page.on('dialog', (d) => d.dismiss().catch(() => {}));
  await page.goto(base + url, { waitUntil: 'load', timeout: 200000 });
  await wait(page);
  return { ctx, page };
}
/* La fenêtre du client, comme le menu du caissier l'ouvre. */
async function screen(t, ctx, page, press) {
  const next = new Promise((r) => page.once('popup', r));
  await press();
  const win = t.watch(await Promise.race([next, sleep(8000).then(() => { throw new Error('la fenêtre client ne s’est pas ouverte'); })]));
  const api = []; win.on('request', (q) => { if (/\/api\//.test(q.url())) api.push(q.url()); });
  await win.setViewport({ width: 1280, height: 720 });
  await page.bringToFront();   // l'écran client s'ouvre devant : le caissier reprend sa caisse
  await page.waitForFunction(() => !document.querySelector('k-popover[data-shown]'), { timeout: 20000 });   // son menu se ferme en 160 ms et garde les appuis jusque-là
  await win.waitForFunction(() => document.body.dataset.view && document.body.dataset.view !== 'wait', { timeout: 20000 });
  return { win, api, text: () => win.$eval('#screen', (e) => e.innerText.replace(/[\s\u00a0\u202f]+/g, ' ').trim()), view: (v) => win.waitForFunction((x) => document.body.dataset.view === x, { timeout: 20000 }, v),
    shoot: async (name) => { if (!SHOTS) return; fs.mkdirSync(SHOTS, { recursive: true }); await sleep(1300); for (const [w, h, k] of [[1280, 720, ''], [768, 1024, '-portrait']]) { await win.setViewport({ width: w, height: h }); await sleep(200); await win.screenshot({ path: path.join(SHOTS, name + k + '.png') }); } await win.setViewport({ width: 1280, height: 720 }); },
    fits: () => win.evaluate(() => { const e = document.documentElement; const over = [...document.querySelectorAll('#screen .total,#screen h1,#screen li,#screen aside')].filter((n) => { const r = n.getBoundingClientRect(); return r.left < -1 || r.right > innerWidth + 1; }).length; return e.scrollWidth <= innerWidth + 1 && !over; }) };
}
/* Un volet qui se ferme garde les appuis un instant : on appuie de nouveau, comme un caissier. */
async function pressUntil(press, done) {
  for (const end = Date.now() + 20000; ;) {
    await press(); if (await done().then(() => true, () => false)) return;
    if (Date.now() > end) throw new Error('la caisse n’a pas répondu aux appuis');
  }
}
const meMenu = (page) => async () => {
  await page.evaluate(() => document.querySelector('k-rail').shadowRoot.querySelector('[data-r="cashier"]').click());
  await page.waitForFunction(() => [...document.querySelectorAll('k-popover[open] k-list')].some((l) => l.shadowRoot.querySelector('[data-id="client-screen"]')), { timeout: 20000 });
  await page.click('k-popover[open] k-list >>> [data-id="client-screen"]');
};

/* Les couleurs de l'écran client sont celles de la palette, mot pour mot. */
{
  const palette = fs.readFileSync(new URL('../assets/color-palette.js', import.meta.url), 'utf8'), till = fs.readFileSync(new URL('../assets/client-screen/till.js', import.meta.url), 'utf8');
  const start = palette.indexOf('FAMILIES = ['), rows = [...palette.slice(start, palette.indexOf('];', start)).matchAll(/label: '([^']+)',\s*en: '([^']+)',\s*ar: '([^']+)'/g)].map((m) => m.slice(1).join(','));
  ok(rows.length > 10 && till.includes("'" + rows.join('|') + "'"), `les ${rows.length} couleurs sont celles de color-palette.js`);
}

try {
  await S.run('restaurant · comptoir, paiement, monnaie, et jamais la table qu’on consulte', async (t) => {
    // coverage: surface=caisse-entry locale=fr viewport=desktop
    const { ctx, page } = await openTill(t, '/kiwi-caisse.html?demo=restaurant&skin=2027', async (p) => {
      await p.waitForSelector('#clockin-btn', { visible: true }); await openServiceFloat(p, 300);
      await p.waitForSelector('.cat-pill[data-cat="desserts"]', { visible: true, timeout: 20000 });
    });
    t.step('le menu du caissier ouvre l’écran');
    const c = await screen(t, ctx, page, meMenu(page));
    await c.view('idle'); ok(/Bienvenue/.test(await c.text()), 'au repos, il accueille'); await c.shoot('1-accueil');
    t.step('deux articles au comptoir');
    const ids = await page.evaluate(() => { const live = menuItems.filter((m) => m.cat === 'boissons' && !m.formula && m.price > 0 && !(m.options || m.opts || []).length); return live.slice(0, 2).map((m) => ({ id: m.id, name: m.name })); });
    await page.click('.cat-pill[data-cat="boissons"]');
    for (const i of ids) { await page.waitForSelector(`k-menu-grid >>> [data-item="${i.id}"]`, { visible: true, timeout: 20000 }); const had = await page.evaluate(() => cart.length); await page.click(`k-menu-grid >>> [data-item="${i.id}"]`); await page.waitForFunction((n) => cart.length > n, { timeout: 20000 }, had); await sleep(250); }
    await c.view('cart');
    const total = await page.evaluate(() => window.KiwiKit.money(currentTotal(), 2).replace(/[\s\u00a0\u202f]+/g, ' '));
    await c.win.waitForFunction((n) => document.querySelectorAll('#screen li').length === n, { timeout: 20000 }, await page.evaluate(() => cart.length));
    const seen = await c.text();
    for (const i of ids) ok(seen.includes(i.name), `« ${i.name} » est à l’écran`);
    ok(seen.includes(total), `le total est celui de la caisse (${total})`); ok(await c.fits(), 'rien ne déborde'); await c.shoot('2-ticket');
    t.step('payé en espèces, avec de la monnaie');
    await page.click('k-bill >>> [data-w="pay"]');
    await page.waitForFunction(() => window.KiwiTillFrame.paying(), { timeout: 20000 });
    await c.win.waitForFunction(() => /À payer/.test(document.querySelector('#screen').innerText), { timeout: 20000 });
    await page.waitForSelector('k-pay >>> [data-method="cash"]', { visible: true, timeout: 20000 }); await sleep(300);
    await page.click('k-pay >>> [data-method="cash"]');
    await page.waitForSelector('k-pay >>> [data-chip]', { visible: true, timeout: 20000 });
    await page.evaluate(() => { const c = [...document.querySelector('k-pay').shadowRoot.querySelectorAll('[data-chip]')]; c[c.length - 1].click(); }); await sleep(200);
    await page.click('k-pay >>> [data-w="confirm"]');
    await c.view('paid'); await sleep(600);
    const paid = await c.text(); ok(/Merci/.test(paid) && paid.includes(total), 'il remercie et rappelle le montant payé'); ok(/Votre monnaie/.test(paid), 'il dit la monnaie'); await c.shoot('3-merci');
    t.step('une table occupée, seulement consultée');
    await pressUntil(() => page.click('k-rail >>> [data-id="floor"]'), () => page.waitForFunction(() => mode === 'salle', { timeout: 2000 })); await sleep(300);
    const table = await page.evaluate(() => { const e = [...document.querySelectorAll('.cplan-tbl')].find((x) => x.offsetParent && tables[x.dataset.table] && tables[x.dataset.table].status !== 'khawya' && generateOrder(x.dataset.table, tables[x.dataset.table]).some((l) => l.total > 0)); return e && e.dataset.table; });
    ok(!!table, `une table occupée sur le plan (${table})`);
    await page.click(`.cplan-tbl[data-table="${table}"]`); await page.waitForFunction((x) => String(selectedId) === x && !document.querySelector('#rp-active').hidden, { timeout: 20000 }, table);
    const bill = await page.evaluate(() => tillKitBill().total); assert.ok(bill > 0);
    await sleep(500); ok(!/À payer|Total/.test(await c.text()), 'l’addition de cette table n’est pas montrée');
    ok(c.api.length === 0, 'aucune requête vers le serveur');
    t.step('la caisse se ferme'); await page.goto('about:blank'); await c.view('wait'); ok(true, 'l’écran attend la caisse');
  });

  await S.run('boutique · les tailles, la monnaie, puis l’arabe', async (t) => {
    // coverage: surface=caisse-boutique locale=fr viewport=desktop
    const { ctx, page } = await openTill(t, '/kiwi-caisse.html', async (p) => {
      await p.waitForFunction(() => window.KiwiPosDispatch && window.KiwiBoutiqueCatalog, { timeout: 20000 });
      await p.evaluate(() => window.KiwiPosDispatch.unlockById('boutique')); await p.waitForFunction(() => document.querySelector('.bq-card'), { timeout: 20000 }); await sleep(700);
    });
    const c = await screen(t, ctx, page, meMenu(page));
    t.step('un article');
    await pressUntil(() => page.click('.bq-card'), () => page.waitForSelector('#bq-sheet-add', { visible: true, timeout: 2000 })); await sleep(250); await page.click('#bq-sheet-add'); await sleep(400);
    if (await page.$eval('#bq-sheet-veil', (v) => v.classList.contains('is-open'))) { await page.mouse.click(6, 6); await sleep(300); }
    await c.view('cart');
    const name = await page.$eval('.bq-line-name', (e) => e.textContent), num = (s) => s.replace(/[^\d,]/g, '').replace(/,00$/, '');
    const shown = await c.text(); ok(shown.includes(name), `« ${name} » est à l’écran`);
    const [a, b] = [num(await page.$eval('.bq-tk-total .val', (e) => e.textContent)), num(await c.win.$eval('.total', (e) => e.textContent))]; ok(a === b, `même total des deux côtés (${b})`);
    t.step('la caisse passe en arabe');
    await page.evaluate(() => window.KiwiCaisseLang.set('ar')); await c.win.waitForFunction(() => document.documentElement.dir === 'rtl', { timeout: 20000 });
    const ar = await c.text(); ok(/المجموع/.test(ar) && !/Total|Votre/.test(ar), 'l’écran suit, sans mot français'); ok(await c.fits(), 'rien ne déborde en arabe');
    const unit = await c.win.$eval('.total', (e) => { const [b, i] = [e.querySelector('b'), e.querySelector('i')]; return i && { word: i.textContent, small: parseFloat(getComputedStyle(i).fontSize) < parseFloat(getComputedStyle(b).fontSize) / 2, left: i.getBoundingClientRect().right <= b.getBoundingClientRect().left }; });
    ok(unit && unit.word === 'درهم' && unit.small && unit.left, 'درهم reste petit, à gauche du nombre');
    const subs = await c.win.$$eval('.sub', (l) => l.map((e) => e.textContent).join(' ')); ok(subs && !/Vert|Beige|Noir|Blanc|Bleu|Rouge/.test(subs) && /[\u0600-\u06ff]/.test(subs), `la couleur se lit en arabe (${subs})`); await c.shoot('4-arabe');
    await page.evaluate(() => window.KiwiCaisseLang.set('fr'));
    t.step('payé en espèces');
    await tkAct(page, 'pay', '#bq-validate:not([disabled])'); await sleep(400);
    await page.evaluate(() => { [...document.querySelectorAll('#bq-paym button')].find((x) => /^Espèces/.test(x.innerText.trim())).setAttribute('data-t-cash', '1'); });
    await page.click('[data-t-cash]'); await page.waitForSelector('#bq-cash-ok', { visible: true, timeout: 20000 }); await page.click('#bq-cash-ok');
    await c.view('paid'); ok(/Merci/.test(await c.text()), 'merci'); await c.view('idle').catch(() => {}); ok(await c.win.evaluate(() => document.body.dataset.view !== 'cart'), 'le ticket payé ne revient pas');
  });

  for (const trade of ['epicerie', 'maison']) await S.run(trade + ' · le ticket et le merci', async (t) => {
    const { ctx, page } = await openTill(t, '/kiwi-caisse.html', async (p) => {
      await p.waitForFunction(() => window.KiwiPosDispatch, { timeout: 20000 }); await p.evaluate((x) => window.KiwiPosDispatch.unlockById(x), trade);
      await p.waitForFunction((x) => document.querySelector(x === 'maison' ? '#mz-ticket' : '#ep-ticket'), { timeout: 20000 }, trade); await sleep(700);
    });
    const c = await screen(t, ctx, page, trade === 'maison' ? meMenu(page) : async () => { await page.evaluate(() => [...document.querySelectorAll('k-rail')].find((r) => r.getClientRects().length).shadowRoot.querySelector('[data-id="more"]').click()); await page.waitForSelector('#ep-client-screen', { visible: true, timeout: 20000 }); await page.click('#ep-client-screen'); });
    t.step('le module relaie ce que cette caisse annonce');
    const line = await page.evaluate((x) => new Promise((done) => {
      window.addEventListener('kiwi:cart', (e) => { if (e.detail.lines.length) done(e.detail); });
      const tile = document.querySelector(x === "maison" ? ".mz-card" : ".ep-card:not(.is-out)"); tile.click();
      setTimeout(() => { const add = document.querySelector('#mz-sheet-add'); if (add && add.offsetParent) add.click(); }, 700);
      setTimeout(() => done(null), 5000);
    }), trade);
    ok(line && line.lines[0].name && line.total > 0, `la caisse annonce « ${line && line.lines[0].name} »`);
    await c.view('cart'); ok((await c.text()).includes(line.lines[0].name), 'il est à l’écran');
    await page.evaluate((n) => window.dispatchEvent(new CustomEvent('kiwi:client-paid', { detail: { total: n, change: 5 } })), line.total);
    await c.view('paid'); ok(/Votre monnaie/.test(await c.text()), 'merci, et la monnaie');
  });
} finally { await browser.close(); server.close(); }
await S.finish();
