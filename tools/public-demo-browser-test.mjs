#!/usr/bin/env node
/* La caisse d'essai du site : /demo et /demo/till (21 déc. 2026).
 *
 * Deux promesses à la fois. Au visiteur : une vraie caisse, sur son métier,
 * ouverte, sans compte. Au commerçant dont la caisse tourne à la même adresse :
 * la démo ne lit ni n'écrit rien chez lui, et n'envoie rien au serveur. La
 * seconde est tenue par le navigateur (bac à sable sans origine), et ce test
 * pose une vraie caisse appairée à côté pour le prouver.
 *   node tools/public-demo-browser-test.mjs */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { suite } from './browser-trace.mjs';
import { DEMO_CSP, glyphs, onRequestGet as till } from '../functions/demo/till.js';
import { DEMO_TRADES, onRequestGet as shell } from '../functions/demo/index.js';
import { isPublicUtilityPath } from '../functions/_public-pages.js';
import { TRADES } from '../content/site/manifest.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.png': 'image/png', '.woff2': 'font/woff2', '.json': 'application/json' };

/* ── Sans navigateur ─────────────────────────────────────────────────── */
assert.ok(/(^|;)\s*sandbox /.test(DEMO_CSP) && !/allow-same-origin|allow-top-navigation/.test(DEMO_CSP), 'le bac à sable garde une origine à part');
assert.match(DEMO_CSP, /connect-src data: blob:/, 'aucune requête ne part');
for (const p of ['/demo', '/demo/', '/demo/till']) assert.ok(isPublicUtilityPath(p), `${p} s'ouvre sans compte`);
assert.ok(!isPublicUtilityPath('/kiwi-caisse'), 'la vraie caisse reste derrière la porte');
assert.deepEqual(Object.keys(DEMO_TRADES).sort(), TRADES.map((t) => t.id).sort(), 'un essai par métier du site');
for (const t of TRADES) assert.equal(DEMO_TRADES[t.id], t.plan === 'any' ? 'basic' : t.plan, `${t.id} : le plan de sa page`);
const sprite = fs.readFileSync(path.join(ROOT, 'assets/icons/material/sprite.till.svg'), 'utf8');
assert.equal(Object.keys(glyphs(sprite)).length, sprite.match(/<symbol /g).length, 'chaque icône de la caisse suit la page');
assert.match(fs.readFileSync(path.join(ROOT, '_headers'), 'utf8'), /\/assets\/\*[\s\S]{0,400}Access-Control-Allow-Origin: \*/, 'les modules se chargent sans origine');

/* KiwiEnv : le drapeau seul n'ouvre jamais la démo sur le vrai domaine. */
const env = (origin, flag) => {
  const w = { __kiwiPublicDemo: flag, origin, addEventListener() {}, localStorage: { getItem: () => null } };
  const ctx = { window: w, location: { hostname: 'kiwi-os.com', protocol: 'https:', search: '?demo', origin: 'https://kiwi-os.com' }, document: { cookie: '', addEventListener() {}, documentElement: { dataset: {}, setAttribute() {}, classList: { add() {} } } }, navigator: {}, console, URL, URLSearchParams, setTimeout, clearTimeout };
  ctx.localStorage = w.localStorage;
  try { vm.runInNewContext(fs.readFileSync(path.join(ROOT, 'assets/kiwi-env.js'), 'utf8'), ctx); } catch (_) {}
  return w.KiwiEnv.demosAllowed;
};
assert.equal(env('https://kiwi-os.com', true), false, 'domaine normal, drapeau posé : pas de démo');
assert.equal(env('null', false), false, 'sans drapeau : pas de démo');
assert.equal(env('null', true), true, 'caisse d’essai : démo');
console.log('  ✓ porte, bac à sable, plans et KiwiEnv');

/* ── Avec navigateur ─────────────────────────────────────────────────── */
let puppeteer;
try { puppeteer = createRequire(path.join(ROOT, 'app/package.json'))('puppeteer-core'); puppeteer = puppeteer.default || puppeteer; }
catch { console.log('○ skip: puppeteer-core unavailable'); process.exit(process.env.CI ? 1 : 0); }
const bin = process.env.KIWI_CHROMIUM_BIN || ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/chromium', '/usr/bin/google-chrome'].find(fs.existsSync);
if (!bin) { console.log('○ skip: Chromium unavailable'); process.exit(process.env.CI ? 1 : 0); }
const fileFor = (p) => [p, p + '.html'].map((x) => path.join(ROOT, x)).find((f) => fs.existsSync(f) && fs.statSync(f).isFile());
const ASSETS = { fetch: async (q) => { const f = fileFor(new URL(q.url).pathname); return f ? new Response(fs.readFileSync(f)) : new Response('', { status: 404 }); } };
const asked = [];
const server = http.createServer(async (rq, res) => {
  const p = decodeURIComponent(rq.url.split('?')[0]);
  const fn = { '/demo': shell, '/demo/till': till }[p];
  if (fn) {
    const r = await fn({ request: new Request('http://127.0.0.1' + rq.url), env: { ASSETS } });
    res.writeHead(r.status, Object.fromEntries(r.headers)); res.end(await r.text()); return;
  }
  if (p === '/marchand') { res.writeHead(200, { 'content-type': 'text/html' }); res.end('<title>x</title>'); return; }
  const f = p.startsWith('/api') || p.startsWith('/auth') ? null : fileFor(p);
  if (!f) { asked.push(p); res.writeHead(404); res.end(''); return; }
  res.writeHead(200, { 'content-type': MIME[path.extname(f)] || 'application/octet-stream', ...(p.startsWith('/assets/') ? { 'access-control-allow-origin': '*' } : {}) });
  fs.createReadStream(f).pipe(res);
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${server.address().port}`;
const browser = await puppeteer.launch({ executablePath: bin, headless: true, args: ['--no-sandbox'] });
const main = await browser.newPage(), page = main;
const S = suite('public-demo', { browser });
const errors = [];
page.on('pageerror', (e) => errors.push(String(e.message).slice(0, 200)));

const opened = async (query, page = main) => {
  await page.goto(`${base}/demo${query}`, { waitUntil: 'load', timeout: 60000 });
  const f = await (await page.waitForSelector('iframe')).contentFrame();
  await f.waitForFunction(() => document.body && document.body.classList.contains('is-unlocked'), { timeout: 30000 });
  return f;
};

await S.run('la caisse d’essai ne touche pas la caisse du commerçant', async (t) => {
  t.watch(page);
  await page.goto(`${base}/marchand`);
  await page.evaluate(() => { localStorage.setItem('kiwiPaired', '1'); localStorage.setItem('kiwiPairedVenue', '{"slug":"vrai-commerce"}'); document.cookie = 'kiwi_vrai=1; path=/'; });
  const f = await opened('?trade=boutique&lang=fr');
  const seen = await f.evaluate(() => ({ origin: self.origin, paired: localStorage.getItem('kiwiPaired'), cookie: document.cookie, sw: 'serviceWorker' in navigator, real: KiwiEnv.isReal() }));
  assert.deepEqual(seen, { origin: 'null', paired: null, cookie: '', sw: false, real: false });
  await f.evaluate(() => localStorage.setItem('kiwiPaired', 'ecrase'));
  const sent = await f.evaluate(() => fetch('/api/config?merchant=x').then(() => 'parti', () => 'bloqué'));
  assert.equal(sent, 'bloqué');
  await page.goto(`${base}/marchand`);
  assert.deepEqual(await page.evaluate(() => [localStorage.getItem('kiwiPaired'), localStorage.length, document.cookie]), ['1', 2, 'kiwi_vrai=1']);
  assert.deepEqual(asked.filter((p) => /^\/(api|auth)/.test(p)), [], 'aucune requête vers le serveur');
});

await Promise.all([['restaurant', 'epicerie', 'maison'], ['hotel', 'pressing']].map(async (lane) => { for (const trade of lane) {
  const id = trade === 'restaurant' ? null : trade;
  await S.run(`${trade} : ouverte, en design 2027, sans code`, async (t) => {
    const own = await browser.newPage();
    own.on('pageerror', (e) => errors.push(String(e.message).slice(0, 200)));
    t.watch(own); t.defer(() => own.close());
    const f = await opened(`?trade=${trade}`, own);
    await f.waitForFunction((want) => window.KiwiPosDispatch.current() === want, { timeout: 20000 }, id);
    /* Un seul écran d'attente, puis la caisse : ni noir, ni pavé à code, ni salut entre les deux. */
    const cover = () => own.evaluate(() => ({ hidden: document.querySelector('iframe').className === 'opening', wait: !document.querySelector('.wait').hidden }));
    for (let i = 0; i < 200; i++) { const now = await cover(); if (!now.hidden) break; assert.equal(now.wait, true, 'l’attente reste dite tant que la caisse n’est pas là'); await new Promise((r) => setTimeout(r, 60)); }
    assert.equal((await cover()).hidden, false, 'la caisse finit par apparaître');
    assert.deepEqual(await f.evaluate(() => [document.body.classList.contains('is-unlocked'), !!document.querySelector('.kiwi-greet.is-visible')]), [true, false], 'elle apparaît ouverte, salut passé');
    // tillKitOn() ne parle que de la salle ; la peinture 2027 est sur <html> pour tous les métiers.
    assert.equal(await f.evaluate(() => document.documentElement.getAttribute('data-skin-2027')), 'till');
  });
} }));

await S.run('une vente d’essai va jusqu’au paiement', async (t) => {
  t.watch(page);
  const f = await opened('?trade=boutique');
  await f.waitForFunction(() => /Encaisser\s*·/.test(document.body.innerText), { timeout: 20000 });
  await f.evaluate(() => [...document.querySelectorAll('button')].find((b) => b.offsetParent && /Encaisser\s*·/.test(b.innerText)).click());
  await f.waitForFunction(() => { const all = (r) => [...r.querySelectorAll('*')].flatMap((e) => [e, ...(e.shadowRoot ? all(e.shadowRoot) : [])]); return all(document).some((e) => !e.children.length && /^Espèces/.test(e.textContent.trim()) && e.getBoundingClientRect().width); }, { timeout: 10000 });
});

for (const [w, h, lang] of [[1280, 800, 'fr'], [768, 1024, 'en'], [390, 844, 'ar']]) {
  await S.run(`la barre tient à ${w} px (${lang})`, async (t) => {
  t.watch(page);
    await page.setViewport({ width: w, height: h });
    await page.goto(`${base}/demo?trade=epicerie&lang=${lang}`, { waitUntil: 'domcontentloaded' });
    const box = await page.evaluate(() => {
      const r = (s) => document.querySelector(s).getBoundingClientRect();
      return { wide: document.documentElement.scrollWidth <= innerWidth, dir: document.documentElement.dir, frame: r('iframe').height, header: r('header').height, small: [...document.querySelectorAll('header a, header select')].filter((e) => e.getBoundingClientRect().height < 44).length, trade: document.querySelector('[name=trade]').value };
    });
    assert.ok(box.wide, 'pas de défilement de côté');
    assert.equal(box.dir, lang === 'ar' ? 'rtl' : 'ltr');
    assert.ok(box.frame > h * 0.8, `la caisse garde la place (${box.frame} px)`);
    assert.equal(box.small, 0, 'chaque cible fait 44 px');
    assert.equal(box.trade, 'epicerie');
  });
}

await S.run('aucune erreur de page', async () => assert.deepEqual([...new Set(errors)], []));
server.close();
await S.finish();
