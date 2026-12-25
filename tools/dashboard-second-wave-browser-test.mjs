#!/usr/bin/env node
/* Le tableau de bord en deux vagues (assets/pages/dashboard-startup.js). L'écran de code et l'accueil
 * s'exécutent d'abord ; les pages, les tiroirs et l'assistant ensuite, page déjà ouverte. Ce qui est
 * tenu ici, dans la vraie page, fichiers de la seconde vague retenus par le serveur :
 *   · l'accueil s'ouvre et montre ses chiffres sans eux ;
 *   · un doigt posé trop tôt attend, le dit, puis ouvre la bonne page, une seule fois ; le dernier compte ;
 *   · un fichier perdu en route est redemandé, dans l'ordre ;
 *   · à la fin, `load` a été livré une fois, à tout le monde, et les pages gardées le sont ;
 *   · rien ne s'exécute pendant que la porte s'ouvre.
 * Codes fabriqués, démo locale.   node tools/dashboard-second-wave-browser-test.mjs */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { suite } from './browser-trace.mjs';
import dashboardDependencies from './dashboard-dependencies.cjs';

const here = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const root = process.env.KIWI_ROOT || here;
let puppeteer;
try { puppeteer = createRequire(path.join(here, 'app/package.json'))('puppeteer-core'); }
catch { console.log('○ skip: puppeteer-core unavailable — browser assertions not executed'); process.exit(process.env.CI ? 1 : 0); }
const bin = process.env.KIWI_CHROMIUM_BIN || ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/chromium', '/usr/bin/google-chrome'].find(fs.existsSync);
if (!bin) { console.log('○ skip: Chromium unavailable — browser assertions not executed'); process.exit(process.env.CI ? 1 : 0); }

const LATE = dashboardDependencies.later(fs.readFileSync(path.join(root, 'dashboard.html'), 'utf8')).map(({ url }) => '/' + url.split('?')[0]);
assert.ok(LATE.length > 100, 'la seconde vague porte les pages');
const mime = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.json': 'application/json' };
let held = [], holding = null, lose = null, asked = {};
const free = () => { holding = null; const q = held; held = []; q.forEach((go) => go()); };
const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://local'), p = path.resolve(root, '.' + decodeURIComponent(url.pathname));
  if (url.pathname === '/api/pin/verify') { req.resume(); res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify({ ok: true, unlocked: true, staff: { id: 'o1', name: 'TEST KIWI', role: 'owner' } })); return; }
  if (url.pathname.startsWith('/api/') || url.pathname.startsWith('/auth/') || url.pathname === '/kiwi-sw.js') { res.writeHead(404, { 'Content-Type': 'application/json' }); res.end('{}'); return; }
  if (!p.startsWith(root + path.sep)) { res.writeHead(403); res.end(); return; }
  asked[url.pathname] = (asked[url.pathname] || 0) + 1;
  if (lose && lose.file === url.pathname && lose.left-- > 0) { req.socket.destroy(); return; }
  const go = () => fs.readFile(p, (err, data) => { res.writeHead(err ? 404 : 200, { 'Content-Type': mime[path.extname(p)] || 'application/octet-stream', 'Cache-Control': 'max-age=600' }); res.end(err ? '' : data); });
  if (holding && holding(url.pathname)) held.push(go); else go();
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${server.address().port}`;
const browser = await puppeteer.launch({ executablePath: bin, headless: true, args: ['--no-sandbox', '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1'] });
const S = suite('dashboard-second-wave', { browser });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function visit(tr, { hold = null, lost = null, phone = true, real = false } = {}) {
  held = []; asked = {}; holding = hold; lose = lost;
  const ctx = await browser.createBrowserContext(); tr.defer(() => { free(); return ctx.close(); });
  const page = tr.watch(await ctx.newPage(), lost ? { allow: [new RegExp(lost.file)] } : undefined);
  await page.setViewport(phone ? { width: 390, height: 844, isMobile: true, hasTouch: true } : { width: 1280, height: 860 });
  await page.evaluateOnNewDocument((account) => {
    try { localStorage.setItem('kiwiLang', 'fr'); localStorage.setItem('kiwiSkipOnboard', '1'); if (account) { localStorage.setItem('kiwiDemos', '0'); localStorage.setItem('kiwiOnboarded', '1'); } } catch (_) {}
    /* L'après-midi, toujours : avant la première vente du jour, la démo n'a pas de panier moyen et sa carte montre « · ». */
    const Real = Date, now = new Real(), ahead = new Real(now.getFullYear(), now.getMonth(), now.getDate(), 15).getTime() - now.getTime();
    window.Date = class extends Real { constructor(...a) { if (a.length) super(...a); else super(Real.now() + ahead); } static now() { return Real.now() + ahead; } };
    const seen = window.__seen = { pages: [], ran: [], loads: 0, opening: null };
    window.addEventListener('load', () => { seen.nativeLoad = performance.now(); });
    document.addEventListener('DOMContentLoaded', () => {
      document.addEventListener('kiwi:page', (e) => seen.pages.push(e.detail.key));
      new MutationObserver((list) => list.forEach((m) => m.addedNodes.forEach((n) => { if (n.tagName === 'SCRIPT' && n.src) seen.ran.push([performance.now(), new URL(n.src).pathname]); }))).observe(document.head, { childList: true });
    });
    window.addEventListener('kiwi:server-unlocked', () => { seen.from = performance.now(); });
    window.addEventListener('kiwi:dashboard-unlocked', () => { seen.to = performance.now(); });
  }, real);
  // coverage: surface=dashboard locale=fr viewport=phone
  await page.goto(`${base}/dashboard.html`, { waitUntil: 'domcontentloaded', timeout: 60000 });
  return page;
}
const enter = async (page) => {
  await page.waitForFunction(() => window.__kiwiLock && document.querySelector('[data-kiwi-pin-input]'), { timeout: 20000 });
  await page.keyboard.type('2468', { delay: 20 });
  await page.waitForFunction(() => !document.querySelector('[data-kiwi-lock]') && !document.querySelector('[data-kiwi-greet]') && !document.querySelector('.app').classList.contains('kw-app-hidden'), { timeout: 20000 });
};
const running = (page) => page.evaluate(() => document.documentElement.hasAttribute('data-kiwi-later'));
const settled = (page) => page.waitForFunction(() => !document.documentElement.hasAttribute('data-kiwi-later'), { timeout: 30000 });
const pages = (page) => page.evaluate(() => window.__seen.pages.splice(0));
const on = (page, key) => page.waitForFunction((k) => window.Kiwi.activePage === k, { timeout: 10000 }, key);
const lit = (page) => page.$$eval('.kw-tab.on', (all) => all.map((n) => n.dataset.kwTab));
const late = (file) => LATE.includes(file);

try {
  await S.run('l’accueil s’ouvre et se remplit sans la seconde vague ; un doigt posé trop tôt attend, le dit, puis ouvre une seule fois', async (tr) => {
    const page = await visit(tr, { hold: late });
    await enter(page);
    assert.equal(await running(page), true, 'la seconde vague est bien retenue');
    const cards = await page.$$eval('.kpi-m [data-kpi-val]', (all) => all.map((n) => n.textContent.replace(/\s+/g, '').trim()));
    assert.ok(cards.length >= 4 && cards.every((text) => /\d/.test(text)), 'les cartes du jour se lisent déjà : ' + cards.join(' · '));
    await pages(page);
    await page.tap('[data-kw-tab="commandes"]');
    await page.waitForFunction(() => document.querySelector('[data-kw-tab="commandes"][aria-busy="true"]'), { timeout: 5000 });
    assert.match(await page.evaluate(() => document.body.innerText), /Encore une seconde, la page arrive/);
    assert.deepEqual(await pages(page), [], 'ni la page, ni une ancienne version');
    free();
    await settled(page); await on(page, 'transactions'); await sleep(1300);
    const early = await pages(page);
    assert.equal(await page.$('[aria-busy="true"][data-kw-tab]'), null, 'le bouton ne tourne plus');
    assert.deepEqual(await lit(page), ['commandes'], 'la barre du bas dit où l’on est');
    await page.tap('[data-kw-tab="accueil"]'); await on(page, 'accueil'); await sleep(300); await pages(page);
    assert.deepEqual(await lit(page), ['accueil']);
    await page.tap('[data-kw-tab="commandes"]'); await on(page, 'transactions'); await sleep(1300);
    assert.deepEqual(early, await pages(page), 'ouverte comme par un doigt posé à temps, une seule fois');
  });
  await S.run('sur un téléphone, le menu attend aussi : jamais le tiroir d’avant', async (tr) => {
    const page = await visit(tr, { hold: late });
    await enter(page); await pages(page);
    await page.tap('.kw-hamburger');
    await page.waitForFunction(() => { const a = document.querySelector('.sidebar [data-nav="stock"]'), r = a?.getBoundingClientRect(); return r && r.left >= 0 && r.width > 40; }, { timeout: 5000 });
    await sleep(400); await page.tap('.sidebar [data-nav="stock"]'); await sleep(700);
    assert.deepEqual(await pages(page), [], 'rien ne s’ouvre avant ses fichiers');
    assert.equal(await page.$('.kiwi-drawer'), null, 'pas de tiroir « Stock ingrédients »');
    free();
    await settled(page); await on(page, 'stock'); await sleep(900);
    assert.equal(await page.$('.kiwi-drawer'), null);
    assert.ok(await page.$('.dash-stock'), 'la vraie page');
  });
  await S.run('deux doigts trop tôt : le dernier compte', async (tr) => {
    const page = await visit(tr, { hold: late, phone: false });
    await enter(page);
    await pages(page);
    await page.click('.sidebar [data-nav="stock"]');
    await page.click('.sidebar [data-nav="equipe"]');
    free();
    await settled(page); await on(page, 'equipe'); await sleep(700);
    assert.deepEqual([...new Set(await pages(page))], ['equipe'], 'Stock ne s’est jamais ouvert');
  });
  await S.run('ce que l’accueil fait seul répond tout de suite ; la recherche, elle, attend ses pages', async (tr) => {
    const page = await visit(tr, { hold: late, phone: false });
    await enter(page);
    await page.click('.dr-pill[data-range="hier"]');
    await page.waitForFunction(() => document.querySelector('.dr-pill[data-range="hier"]').matches('.active, .on, [aria-pressed="true"], [aria-selected="true"]'), { timeout: 4000 });
    assert.equal(await running(page), true, 'sans attendre la seconde vague');
    await page.keyboard.press('/'); await sleep(200);
    assert.equal(await page.$('.kp'), null, 'pas de recherche dont les réponses ne s’ouvriraient pas');
    free(); await settled(page);
    await page.waitForSelector('.kp', { timeout: 5000 });
  });
  await S.run('un fichier perdu deux fois en route est redemandé, et tout arrive', async (tr) => {
    const file = '/assets/finance.js';
    assert.ok(late(file));
    const page = await visit(tr, { lost: { file, left: 2 } });
    await enter(page); await settled(page);
    assert.ok(asked[file] >= 3, 'demandé ' + asked[file] + ' fois');
    const state = await page.evaluate(() => ({ finance: typeof Kiwi.handlers['nav-finance'], ready: document.readyState, own: Object.prototype.hasOwnProperty.call(window, 'addEventListener') || Object.prototype.hasOwnProperty.call(document, 'addEventListener') || Object.prototype.hasOwnProperty.call(document, 'readyState'), }));
    assert.equal(state.finance, 'function');
    assert.equal(state.ready, 'complete');
    assert.equal(state.own, false, 'la page retrouve les vraies fonctions du navigateur');
    const ran = await page.evaluate(() => window.__seen.ran.map((x) => x[1]));
    const order = ran.filter((f, i) => ran.indexOf(f) === i && late(f) && f !== file);
    assert.deepEqual(order, LATE.filter((f) => f !== file), 'dans l’ordre de la page');
  });
  await S.run('les pages arrivées après l’accueil sont gardées aussi', async (tr) => {
    const page = await visit(tr, { phone: false });
    await enter(page); await settled(page);
    const open = (key, role) => page.evaluate(async (k, r) => {
      window.__kiwiRole = r; window.__seen.pages.length = 0; Kiwi.handlers[k]();
      await new Promise((f) => setTimeout(f, 900)); const got = [...new Set(window.__seen.pages)]; Kiwi.handlers['nav-accueil'](); return got;
    }, key, role);
    for (const key of ['nav-payroll', 'nav-depenses', 'nav-expenses', 'nav-promos']) assert.deepEqual(await open(key, 'staff'), [], key + ' reste fermé à un employé');
    assert.deepEqual(await open('nav-expenses', 'owner'), ['expenses'], 'le patron, lui, ouvre ses dépenses');
  });
  await S.run('rien ne s’exécute pendant que la porte s’ouvre', async (tr) => {
    const page = await visit(tr, { real: true });
    await enter(page); await settled(page);
    const seen = await page.evaluate(() => window.__seen);
    assert.ok(seen.from > 0 && seen.to > seen.from, 'la porte s’est ouverte');
    const during = seen.ran.filter(([t, f]) => late(f) && t > seen.from + 60 && t < seen.to);
    assert.deepEqual(during.map((x) => x[1]), [], 'fichiers lancés pendant l’ouverture');
  });
  await S.run('`load` : une fois, à tout le monde, quand tout est là', async (tr) => {
    const page = await visit(tr, { hold: late });
    await page.waitForFunction(() => window.__seen.nativeLoad, { timeout: 20000 });
    await page.evaluate(() => { window.__late = []; window.addEventListener('load', () => window.__late.push('fonction')); window.addEventListener('load', { handleEvent() { window.__late.push('objet'); } }); window.addEventListener('load', () => { throw new Error('TEST KIWI'); }); window.addEventListener('load', () => window.__late.push('après une erreur')); });
    assert.equal(await page.evaluate(() => document.readyState), 'interactive', 'la page n’est pas finie tant que ses pages manquent');
    assert.deepEqual(await page.evaluate(() => window.__late), []);
    free(); await settled(page);
    assert.deepEqual(await page.evaluate(() => window.__late), ['fonction', 'objet', 'après une erreur']);
  });
} finally { server.close(); await S.finish(); }
