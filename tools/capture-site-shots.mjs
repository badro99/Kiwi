#!/usr/bin/env node
/* Captures des pages métier de kiwi-os.com (tools/build-site.mjs), prises sur
 * les caisses de DÉMO en Design 2027.
 *
 *   node tools/capture-site-shots.mjs                    (toutes les scènes, FR EN AR)
 *   node tools/capture-site-shots.mjs boutique-vente     (une scène)
 *   node tools/capture-site-shots.mjs --locale fr        (une langue)
 *   node tools/capture-site-shots.mjs dashboard --day 2026-12-19   (la démo change d'un jour à l'autre)
 *
 * Outil manuel, pas un test : il réécrit assets/site/shots/*.webp. Comme
 * tools/capture-feature-shots.mjs, chaque image vient de la démo livrée
 * (kiwi-caisse.html?demo&skin=2027), jamais d'un compte marchand : /api répond
 * 503, aucune requête ne sort de la machine, l'horloge est figée à 15 h
 * (tools/demo-clock.mjs) et le mode sombre est imposé, celui que la caisse
 * prend sur un appareil réglé en sombre. Les médias de plats repris d'autres
 * créateurs (assets/media/) sont refusés.
 *
 * Une scène = un écran de caisse en 1280 × 800, pris en 2x puis réduit en
 * WebP sous 140 Ko par cwebp. Il faut puppeteer-core (npm --prefix app ci),
 * Chrome et cwebp. */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { pinTradingHour, tradingHourMs } from './demo-clock.mjs';
import { syntheticStore } from './site-shot-stores.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'assets', 'site', 'shots');
const MAX_BYTES = 140 * 1024;
const args = process.argv.slice(2);
const localeArg = args.includes('--locale') ? args[args.indexOf('--locale') + 1] : '';
const LOCALES = localeArg ? [localeArg] : ['fr', 'en', 'ar'];
const DAY = args.includes('--day') ? args[args.indexOf('--day') + 1] : null;
if (DAY !== null && !/^\d{4}-\d{2}-\d{2}$/.test(DAY || '')) throw new Error('--day attend une date AAAA-MM-JJ');
const only = args.filter((a, i) => !a.startsWith('--') && !['--locale', '--day'].includes(args[i - 1]));
const req = createRequire(path.join(ROOT, 'app/package.json'));
const puppeteer = req('puppeteer-core');
const bin = process.env.KIWI_CHROMIUM_BIN || ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/chromium', '/usr/bin/google-chrome'].find(fs.existsSync);
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'kiwi-site-shots-'));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const mime = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.json': 'application/json', '.png': 'image/png', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.webmanifest': 'application/manifest+json' };
const server = http.createServer((rq, res) => {
  const pathname = decodeURIComponent(new URL(rq.url, 'http://local').pathname);
  let file = path.resolve(ROOT, '.' + pathname);
  if (pathname.endsWith('/')) file = path.join(file, 'index.html');
  if (!file.startsWith(ROOT + path.sep)) { res.writeHead(403); res.end(); return; }
  fs.readFile(file, (err, data) => { res.writeHead(err ? 404 : 200, { 'Content-Type': mime[path.extname(file)] || 'application/octet-stream' }); res.end(err ? '' : data); });
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${server.address().port}`;
const browser = await puppeteer.launch({ executablePath: bin, headless: true, args: ['--no-sandbox', '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1'] });

async function open(locale, url = '/kiwi-caisse.html?demo&skin=2027', view = { width: 1280, height: 800 }, keys = {}, routes = null) {
  const ctx = await browser.createBrowserContext();
  const page = await ctx.newPage();
  page.ctx = ctx;
  await pinTradingHour(page, 15, DAY);
  await page.setViewport({ deviceScaleFactor: 2, ...view });
  page.view = view;
  await page.setBypassServiceWorker(true);
  await page.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }, { name: 'prefers-color-scheme', value: 'dark' }]);
  await page.setRequestInterception(true);
  page.on('request', (r) => {
    const u = r.url();
    if (u.startsWith(base + '/assets/media/')) return r.abort();
    if (routes && u.startsWith(base + '/api/')) {
      const at = new URL(u), route = routes[r.method() + ' ' + at.pathname];
      let body = {}; try { body = JSON.parse(r.postData() || '{}'); } catch (_) {}
      const answer = typeof route === 'function' ? route(body, at.searchParams) : route;
      if (answer) return r.respond({ status: 200, contentType: 'application/json', body: JSON.stringify(answer) });
    }
    if (u.startsWith(base + '/api/')) return r.respond({ status: 503, contentType: 'application/json', body: '{"error":"offline"}' });
    return u.startsWith(base) || u.startsWith('data:') || u.startsWith('blob:') ? r.continue() : r.abort();
  });
  page.on('pageerror', (e) => console.log('    page error:', String(e.message).slice(0, 140)));
  await page.evaluateOnNewDocument((lang, extra) => {
    for (const [k, v] of Object.entries({ kiwiLang: lang, kiwiCaisseLang: lang, orderProLang: lang, 'kiwiSkin2027:till': '1', kiwiSkin2027: '1', ...extra })) localStorage.setItem(k, v);
    try { Object.defineProperty(navigator.serviceWorker, 'register', { value: () => new Promise(() => {}), configurable: true }); } catch (_) {}
  }, locale, keys);
  await page.goto(base + url, { waitUntil: 'load', timeout: 60000 });
  return page;
}

/* La caisse démo, service ouvert, sur le métier demandé (rien = restaurant). */
async function till(locale, vertical, view, { open: opened = true } = {}) {
  const page = await open(locale, undefined, view);
  await page.waitForFunction(() => !!window.KiwiPosDispatch && typeof doOpenService === 'function', { timeout: 30000 });
  await sleep(500);
  if (!opened) return page;
  await page.evaluate(() => doOpenService());
  await page.waitForFunction(() => document.body.classList.contains('is-unlocked'), { timeout: 20000 });
  await sleep(800);
  if (vertical) {
    await page.evaluate((v) => window.KiwiPosDispatch.unlockById(v), vertical);
    await sleep(3200);
  }
  return page;
}

/* Le rail du kit vit dans un shadow root : on y cherche l'entrée par son id. */
const rail = (page, id) => page.evaluate((target) => {
  const hosts = [...document.querySelectorAll('*')].filter((e) => e.shadowRoot && e.getBoundingClientRect().width);
  for (const host of hosts) {
    const hit = host.shadowRoot.querySelector(`[data-id="${target}"]`);
    if (hit && hit.getBoundingClientRect().width) { hit.click(); return true; }
  }
  return false;
}, id);

/* Un bouton ou une tuile par son texte, dans la page ou dans un shadow root. */
const press = (page, texts) => page.evaluate((list) => {
  const roots = [document, ...[...document.querySelectorAll('*')].filter((e) => e.shadowRoot).map((e) => e.shadowRoot)];
  for (const t of list) {
    for (const root of roots) {
      const leaf = [...root.querySelectorAll('*')].find((e) => e.children.length === 0 && e.textContent.trim() === t && e.getBoundingClientRect().width);
      if (leaf) { (leaf.closest('button, a, [role="button"], [data-id], [data-item], [data-pid], k-button') || leaf).click(); return t; }
    }
  }
  return null;
}, texts);

function toWebp(png, name, width = 1280) {
  const target = path.join(OUT, name + '.webp');
  for (const scale of [1, 0.75]) {
    for (const q of [80, 74, 68, 62, 56]) {
      const resize = scale === 1 ? [] : ['-resize', String(Math.round(2 * width * scale)), '0'];
      const r = spawnSync('cwebp', ['-quiet', '-q', String(q), '-m', '6', '-sharp_yuv', ...resize, png, '-o', target]);
      if (r.status !== 0) throw new Error('cwebp failed for ' + name + ': ' + r.stderr);
      const size = fs.statSync(target).size;
      if (size <= MAX_BYTES) { console.log(`  ✓ ${name}.webp ${Math.round(size / 1024)} Ko (q${q}${scale === 1 ? '' : ', 1,5x'})`); return; }
    }
  }
  throw new Error(name + '.webp reste au-dessus de 140 Ko');
}
/* Sans cwebp sur la machine, Chrome encode lui-même la capture : mêmes paliers. */
const HAS_CWEBP = !spawnSync('cwebp', ['-version']).error;
async function chromeWebp(page, name) {
  for (const factor of [2, 1.5]) {
    if (factor !== 2) { await page.setViewport({ ...page.view, deviceScaleFactor: (page.view.deviceScaleFactor || 2) * factor / 2 }); await sleep(900); }
    for (const quality of [80, 74, 68, 62, 56]) {
      const data = await page.screenshot({ type: 'webp', quality });
      if (data.length > MAX_BYTES) continue;
      fs.writeFileSync(path.join(OUT, name + '.webp'), data);
      console.log(`  ✓ ${name}.webp ${Math.round(data.length / 1024)} Ko (Chrome, q${quality}${factor === 2 ? '' : ', 1,5x'})`);
      return;
    }
  }
  throw new Error(name + '.webp reste au-dessus de 140 Ko');
}
async function shoot(page, name) {
  await page.evaluate(async () => {
    await document.fonts.ready;
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  });
  await sleep(600);
  if (HAS_CWEBP) {
    const png = path.join(TMP, name + '.png');
    await page.screenshot({ path: png });
    toWebp(png, name, page.view.width);
  } else await chromeWebp(page, name);
  await page.ctx.close();
}

/* Trois plats à emporter sur le ticket du restaurant. */
async function restaurantTicket(page) {
  await tap(page, 'button.tile[data-item]', [0, 2, 2, 7]);
}
/* Le kit dessine ses tuiles dans des shadow roots : on les relit à chaque ajout. */
async function tap(page, selector, indices) {
  await page.evaluate(async (sel, list) => {
    const tiles = () => [document, ...[...document.querySelectorAll('*')].filter((e) => e.shadowRoot).map((e) => e.shadowRoot)]
      .flatMap((r) => [...r.querySelectorAll(sel)]).filter((t) => t.getBoundingClientRect().width);
    for (const i of list) { const t = tiles()[i]; if (t) { t.click(); await new Promise((r) => setTimeout(r, 450)); } }
  }, selector, indices);
  await sleep(700);
}

/* Le tableau de bord démo, en Design 2027, la visite d'accueil fermée. */
async function dash(locale, view, venue) {
  const page = await open(locale, '/dashboard.html', view, { 'kiwiSkin2027:dashboard': '1', kiwiSkipOnboard: '1', kiwiDashTheme: 'dark', ...(venue ? { kiwiVenue: venue } : {}) });
  await page.evaluate(() => { const b = [...document.querySelectorAll('button,a')].find((x) => /Explorer la d|Explore the d|استكشف/.test(x.textContent)); if (b) b.click(); });
  await sleep(800);
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => !!document.querySelector('[data-kpi-band] .kpi-m'), { timeout: 30000 });
  await sleep(1200);
  return page;
}

/* Le tableau de bord d'un métier sans démo : un commerce inventé
 * (tools/site-shot-stores.mjs), ouvert comme un vrai, code patron compris. Le
 * code est tiré au hasard à chaque prise et n'existe que dans ce script. */
async function dashOf(trade, locale) {
  const shop = syntheticStore(trade, locale, tradingHourMs(15, DAY ? new Date(DAY + 'T12:00:00') : new Date()));
  const page = await open(locale, '/dashboard.html', LAPTOP, { 'kiwiSkin2027:dashboard': '1', kiwiSkipOnboard: '1', kiwiDashTheme: 'dark', ...shop.storage }, shop.routes);
  await page.waitForSelector('[data-kiwi-lock] [data-kiwi-pin-input]', { timeout: 30000 });
  await sleep(600);
  await page.focus('[data-kiwi-lock] [data-kiwi-pin-input]');
  for (const d of shop.code) { await page.keyboard.press(d); await sleep(60); }
  await page.waitForFunction(() => !!document.querySelector('[data-kpi-band] .kpi-m') && (window.KiwiSales?.list?.() || []).length > 0, { timeout: 30000 }).catch(() => {});
  /* Le carnet de clients arrive par sa propre synchronisation, après les ventes. */
  await page.waitForFunction(() => /\d/.test(document.querySelector('[data-vexel-client-pct]')?.textContent || ''), { timeout: 25000 }).catch(() => { throw new Error('la carte « Clients réguliers » est restée vide'); });
  await sleep(2500);
  return page;
}

/* La journée de l'accueil passe d'un appareil à l'autre : chaque écran est pris
 * à la taille de l'appareil qui le montre (téléphone, vieux PC en 4/3, tablette). */
const PHONE = { width: 390, height: 844 };
// Le tableau de bord d'un portable 1440 × 900 : les cinq indicateurs y ont leur nom entier. Même largeur d'image que les caisses.
const LAPTOP = { width: 1440, height: 900, deviceScaleFactor: 16 / 9 };
const OLD_PC = { width: 1024, height: 768 };
// Les écrans des photos d'appareils de l'accueil : le terminal Android est plus large que 16:10.
const TERMINAL = { width: 1366, height: 724 };
const RUGGED = { width: 1280, height: 757 };

const SCENES = {
  'epicerie-ouverture': async (l) => { const p = await till(l, null, undefined, { open: false }); await sleep(1200); await press(p, ['Ouvrir la caisse', 'Open till', 'افتح الصندوق']); await sleep(1500); await shoot(p, `epicerie-ouverture-${l}`); },
  'epicerie-stock-phone': async (l) => { const p = await till(l, 'epicerie', PHONE); await tap(p, 'button.ep-card[data-ep-item]', [1, 1, 3]); await shoot(p, `epicerie-stock-phone-${l}`); },
  'epicerie-carnet-pc': async (l) => { const p = await till(l, 'epicerie', OLD_PC); await rail(p, 'carnet'); await sleep(1500); await shoot(p, `epicerie-carnet-pc-${l}`); },
  'epicerie-horsligne': async (l) => { const p = await till(l, 'epicerie', RUGGED); await tap(p, 'button.ep-card[data-ep-item]', [2, 3, 3]); await p.setOfflineMode(true); await p.evaluate(() => window.dispatchEvent(new Event('offline'))); await sleep(2500); await shoot(p, `epicerie-horsligne-${l}`); },
  // La pastille « Commandes » recopie le compteur du menu une fois, parfois avant qu'il soit juste : on reprend jusqu'à ce qu'elles disent pareil.
  'dashboard-phone': async (l) => {
    for (let take = 1; take <= 12; take++) {
      const p = await dash(l, PHONE);
      const [badge, orders] = await p.evaluate(() => ['[data-kw-badge]', '.sidebar a[data-nav="transactions"] .count'].map((q) => (document.querySelector(q)?.textContent || '').trim()));
      if (badge && badge === orders) { await shoot(p, `dashboard-phone-${l}`); return; }
      await p.ctx.close();
    }
    throw new Error('la pastille « Commandes » ne suit pas le menu');
  },
  // Kiwi Commerce : le tableau de bord de la boutique démo (Maison Mansour), pas celui du café.
  'dashboard-boutique': async (l) => { const p = await dash(l, LAPTOP, 'maisonMansour'); await shoot(p, `dashboard-boutique-${l}`); },
  // L'accueil : le tableau de bord du métier choisi, derrière sa caisse.
  dashboard: async (l) => { const p = await dash(l, LAPTOP); await shoot(p, `dashboard-${l}`); },
  ...Object.fromEntries(['epicerie', 'maison', 'hotel', 'pressing'].map((t) => [`dashboard-${t}`, async (l) => { const p = await dashOf(t, l); await shoot(p, `dashboard-${t}-${l}`); }])),
  'resto-salle': async (l) => { const p = await till(l); await p.mouse.click(22, 32); await sleep(1500); await shoot(p, `resto-salle-${l}`); },
  'resto-ticket': async (l) => { const p = await till(l); await restaurantTicket(p); await shoot(p, `resto-ticket-${l}`); },
  // L'écran cuisine de la démo : les bons nouveaux, en préparation, en retard.
  'resto-cuisine': async (l) => { const p = await till(l); await rail(p, 'kitchen'); await sleep(1800); await shoot(p, `resto-cuisine-${l}`); },
  // La fiche d'un modèle : taille avec le stock de chacune, couleur.
  'boutique-vente': async (l) => { const p = await till(l, 'boutique'); await shoot(p, `boutique-vente-${l}`); },
  'boutique-echanges': async (l) => { const p = await till(l, 'boutique'); await rail(p, 'echanges'); await sleep(1500); await shoot(p, `boutique-echanges-${l}`); },
  'boutique-inventaire': async (l) => { const p = await till(l, 'boutique'); await rail(p, 'inventaire'); await sleep(1500); await shoot(p, `boutique-inventaire-${l}`); },
  'epicerie-caisse': async (l) => { const p = await till(l, 'epicerie'); await tap(p, 'button.ep-card[data-ep-item]', [0, 1, 1, 5, 6]); await shoot(p, `epicerie-caisse-${l}`); },
  'epicerie-terminal': async (l) => { const p = await till(l, 'epicerie', TERMINAL); await tap(p, 'button.ep-card[data-ep-item]', [0, 1, 1, 5, 6]); await shoot(p, `epicerie-terminal-${l}`); },
  'epicerie-carnet': async (l) => { const p = await till(l, 'epicerie'); await rail(p, 'carnet'); await sleep(1500); await shoot(p, `epicerie-carnet-${l}`); },
  'epicerie-stock': async (l) => { const p = await till(l, 'epicerie'); await rail(p, 'stock'); await sleep(1500); await shoot(p, `epicerie-stock-${l}`); },
  'maison-vente': async (l) => { const p = await till(l, 'maison'); await shoot(p, `maison-vente-${l}`); },
  'maison-clients': async (l) => { const p = await till(l, 'maison'); await rail(p, 'clientes'); await sleep(1500); await shoot(p, `maison-clients-${l}`); },
  'maison-echanges': async (l) => { const p = await till(l, 'maison'); await rail(p, 'echanges'); await sleep(1500); await shoot(p, `maison-echanges-${l}`); },
  'hotel-reception': async (l) => { const p = await till(l, 'hotel'); await shoot(p, `hotel-reception-${l}`); },
  'hotel-chambres': async (l) => { const p = await till(l, 'hotel'); await press(p, ['Chambres', 'Rooms', 'الغرف']); await sleep(1500); await shoot(p, `hotel-chambres-${l}`); },
  'hotel-folios': async (l) => { const p = await till(l, 'hotel'); await press(p, ['Folios', 'Folio', 'حسابات الإقامة', 'الفواتير']); await sleep(1500); await shoot(p, `hotel-folios-${l}`); },
  'pressing-depot': async (l) => { const p = await till(l, 'pressing'); await shoot(p, `pressing-depot-${l}`); },
  'pressing-commandes': async (l) => { const p = await till(l, 'pressing'); await press(p, ['Commandes', 'Orders', 'الطلبات']); await sleep(1500); await shoot(p, `pressing-commandes-${l}`); },
  'pressing-retrait': async (l) => { const p = await till(l, 'pressing'); await press(p, ['Retrait', 'Pickup', 'الاستلام']); await sleep(1500); await shoot(p, `pressing-retrait-${l}`); },
};

fs.mkdirSync(OUT, { recursive: true });
for (const [name, scene] of Object.entries(SCENES)) {
  if (only.length && !only.includes(name)) continue;
  for (const locale of LOCALES) {
    try { await scene(locale); } catch (error) { console.log(`  ✗ ${name}-${locale}: ${error.message.split('\n')[0]}`); }
  }
}
await browser.close();
server.close();
fs.rmSync(TMP, { recursive: true, force: true });
