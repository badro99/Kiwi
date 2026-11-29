#!/usr/bin/env node
/* Caisse maison, peau 2027 · les pages qui ne sont pas la vente
 * (passe de finition du 29 nov. 2026). Vraie démo, vraie tablette.
 *   · Déclarer casse : la grille plafonnée écrasait ses rangées, le nom des
 *     articles tombait à 0 px et le prix était coupé. Chaque nom se lit en
 *     entier, rien ne déborde du pavé, et la déclaration (article, motif,
 *     coût, bouton) se tient dans une colonne à droite de la grille ;
 *   · Mouvements de stock : la recherche et les trois filtres sur une ligne ;
 *   · Acomptes sans note : une page vide qui explique, pas une recherche
 *     devant une boîte vide ;
 *   · Livraisons en démo : la carte au centre de la page ;
 *   · sur un téléphone, la page casse ne déborde pas.
 *   node tools/till-pages-2027-browser-test.mjs */
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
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

const mime = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.json': 'application/json', '.png': 'image/png', '.webp': 'image/webp', '.ico': 'image/x-icon', '.webmanifest': 'application/manifest+json' };
const server = http.createServer((rq, res) => {
  const pathname = decodeURIComponent(new URL(rq.url, 'http://local').pathname);
  const p = path.resolve(root, '.' + pathname);
  if (!p.startsWith(root + path.sep)) { res.writeHead(403); res.end(); return; }
  fs.readFile(p, (err, data) => { res.writeHead(err ? 404 : 200, { 'Content-Type': mime[path.extname(p)] || 'application/octet-stream' }); res.end(err ? '' : data); });
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${server.address().port}`;
const browser = await puppeteer.launch({ executablePath: bin, headless: true, args: ['--no-sandbox', '--lang=fr-FR', '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1'] });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const S = suite('till-pages-2027', { browser });
const assert = (yes, msg) => { if (!yes) throw new Error(msg); console.log('  ✓ ' + msg); };

/* Les sous-pages de l'Inventaire n'ont pas d'entrée dans le rail 2027 : on
   ouvre le panneau par son bouton de vue, comme le fait le bouton de l'Inventaire. */
async function view(page, name) {
  await page.evaluate((n) => document.querySelector(`[data-mz-view="${n}"]`).click(), name);
  await page.waitForSelector(`[data-mz-panel="${name}"].is-on`, { timeout: 6000 });
  await sleep(500);
}

await S.run('maison · pages hors vente', async (t) => {
  const ctx = await browser.createBrowserContext();
  t.defer(() => ctx.close());
  const page = t.watch(await ctx.newPage());
  await pinTradingHour(page);
  await page.setViewport({ width: 1280, height: 820 });
  await page.setBypassServiceWorker(true);
  await page.setRequestInterception(true);
  page.on('request', (r) => {
    const u = r.url();
    if (u.startsWith(base + '/api/')) return r.respond({ status: 503, contentType: 'application/json', body: '{"error":"offline"}' });
    return u.startsWith(base) || u.startsWith('data:') ? r.continue() : r.abort();
  });
  await page.evaluateOnNewDocument(() => {
    try { Object.defineProperty(navigator.serviceWorker, 'register', { value: () => new Promise(() => {}), configurable: true }); } catch (_) {}
    try { localStorage.setItem('kiwiSkin2027:till', '1'); } catch (_) {}
  });

  t.step('open the Maison till');
  // coverage: surface=caisse-maison locale=fr viewport=desktop
  await page.goto(base + '/kiwi-caisse.html', { waitUntil: 'load' });
  await page.waitForFunction(() => window.KiwiPosDispatch, { timeout: 20000 });
  await page.evaluate(() => window.KiwiPosDispatch.unlockById('maison'));
  await page.waitForSelector('[data-mz-view="casse"]', { timeout: 20000 });
  await sleep(800);

  t.step('Déclarer casse');
  await view(page, 'casse');
  await page.waitForSelector('#mz-casse-grid .mz-card', { visible: true, timeout: 6000 });
  const tiles = await page.$$eval('#mz-casse-grid .mz-card', (cards) => cards.map((c) => {
    const box = c.getBoundingClientRect();
    const name = c.querySelector('.mz-card-name').getBoundingClientRect();
    const price = c.querySelector('.mz-card-price').getBoundingClientRect();
    return { name: Math.round(name.height), priceIn: price.bottom <= box.bottom + 0.5, spill: c.scrollHeight - c.clientHeight };
  }));
  assert(tiles.length >= 6 && tiles.every((x) => x.name >= 16),
    `every breakage tile shows its product name (heights ${tiles.map((x) => x.name).join(',')})`);
  assert(tiles.every((x) => x.priceIn && x.spill <= 1), 'no price or line spills out of its tile');
  const first = await page.$('#mz-casse-grid .mz-card');
  const fb = await first.boundingBox();
  await page.mouse.click(fb.x + fb.width / 2, fb.y + fb.height / 2);
  await sleep(300);
  const form = await page.evaluate(() => {
    const grid = document.querySelector('#mz-casse-grid').getBoundingClientRect();
    const pick = document.querySelector('.mz-casse-pick').getBoundingClientRect();
    const f = document.querySelector('.mz-casse-form').getBoundingClientRect();
    const btn = document.querySelector('#mz-casse-submit');
    return { beside: f.left >= grid.right, topAligned: Math.abs(f.top - pick.top) <= 2, enabled: !btn.disabled,
      picked: !!document.querySelector('#mz-casse-grid .mz-card.is-picked'),
      oneLine: btn.scrollWidth <= btn.clientWidth + 1 };
  });
  assert(form.picked && form.enabled, 'a touched tile is picked and the breakage can be recorded');
  assert(form.beside && form.topAligned, `the declaration sits in a column beside the grid (${JSON.stringify(form)})`);
  assert(form.oneLine, 'the record button text stays inside the button');

  t.step('Mouvements de stock');
  await view(page, 'mouvements');
  const row = await page.evaluate(() => {
    const tools = document.querySelector('.mzm-tools');
    const kids = [...tools.children].filter((k) => k.offsetParent && k.getBoundingClientRect().width > 4);
    return kids.map((k) => Math.round(k.getBoundingClientRect().top));
  });
  assert(row.length === 4 && Math.max(...row) - Math.min(...row) <= 2, `search and the three filters share one row (tops ${row.join(',')})`);

  t.step('Acomptes, sans note');
  await view(page, 'acomptes');
  await page.waitForSelector('.krb-none', { visible: true, timeout: 6000 });
  const empty = await page.evaluate(() => ({
    text: document.querySelector('.krb-none').textContent,
    icon: !!document.querySelector('.krb-none-mark svg'),
    search: getComputedStyle(document.querySelector('.kiwi-retail-balances > .krb-search')).display,
  }));
  assert(/Aucune note ouverte/.test(empty.text) && /reste à payer/.test(empty.text) && empty.icon,
    'with no open tab the page says so and explains when one appears');
  assert(empty.search === 'none', 'the search steps aside when there is nothing to search');

  t.step('Livraisons, en démo');
  await view(page, 'livraisons');
  const card = await page.evaluate(() => {
    const panel = document.querySelector('[data-mz-panel="livraisons"]').getBoundingClientRect();
    const c = document.querySelector('[data-mz-panel="livraisons"] .bqd-empty').getBoundingClientRect();
    return { off: Math.round(Math.abs((c.left + c.right) / 2 - (panel.left + panel.right) / 2)), w: Math.round(c.width) };
  });
  assert(card.off <= 4 && card.w >= 400, `the demo delivery card sits centred on the page (${JSON.stringify(card)})`);

  t.step('phone');
  await page.setViewport({ width: 390, height: 844 });
  await view(page, 'casse');
  const phone = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth,
    names: [...document.querySelectorAll('#mz-casse-grid .mz-card-name')].every((n) => n.getBoundingClientRect().height >= 16) }));
  assert(phone.sw <= 390 && phone.names, `on a phone the breakage page fits and every name reads (${JSON.stringify(phone)})`);
});
await S.finish();
server.close();
