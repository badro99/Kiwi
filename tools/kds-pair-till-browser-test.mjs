#!/usr/bin/env node
/* kds-pair-till-browser-test · « Relier une tablette » sur l'Écran cuisine de la caisse.
 *
 * Jon's Burgers, 4 déc. 2026 : la tablette de cuisine demandait « le code à six
 * chiffres du tableau de bord », que personne en cuisine ne trouvait. La caisse
 * appairée le crée maintenant elle-même (assets/caisse/kds-pair.js), pour son
 * propre magasin et pour le rôle cuisine seulement (functions/api/pair/create.js,
 * tenu côté serveur par tools/kitchen-proof-test.mjs).
 *
 * Dans un vrai Chromium, sur le till démo :
 *   · une caisse non appairée n'affiche aucun bouton (pas de magasin à relier) ;
 *   · une caisse appairée l'affiche dans l'en-tête de l'Écran cuisine, ouvert par
 *     un vrai clic, sous le till classique et sous le till 2027 ;
 *   · le clic demande un code CUISINE pour le magasin appairé et montre la feuille
 *     avec le code et son QR.
 * /api/pair/create est intercepté : aucun code réel n'est créé ni affiché. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { suite } from './browser-trace.mjs';

const root = process.env.KIWI_ROOT || path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let puppeteer;
try { puppeteer = createRequire(path.join(root, 'app/package.json'))('puppeteer-core'); }
catch { console.log('○ skip: puppeteer-core unavailable — browser assertions not executed'); process.exit(process.env.CI ? 1 : 0); }
const bin = process.env.KIWI_CHROMIUM_BIN || ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/chromium', '/usr/bin/google-chrome'].find(fs.existsSync);
if (!bin) { console.log('○ skip: Chromium unavailable — browser assertions not executed'); process.exit(process.env.CI ? 1 : 0); }

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.json': 'application/json', '.png': 'image/png', '.woff2': 'font/woff2' };
const server = http.createServer((req, res) => {
  const p = path.resolve(root, '.' + decodeURIComponent(new URL(req.url, 'http://local').pathname));
  if (!p.startsWith(root) || !fs.existsSync(p) || fs.statSync(p).isDirectory()) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'Content-Type': TYPES[path.extname(p)] || 'application/octet-stream' });
  fs.createReadStream(p).pipe(res);
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${server.address().port}`;
const browser = await puppeteer.launch({ executablePath: bin, headless: true, args: ['--no-sandbox', '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1'] });
const S = suite('kds-pair-till', { browser });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const STORE = { merchant: 'kds-pair-test', name: 'TEST KIWI', type: 'restaurant' };
const FAKE = '904317';   /* not a real pairing code: the route is intercepted */
let passed = 0;
const check = (ok, label) => { assert.ok(ok, label); passed++; console.log('✓ ' + label); };

async function till(tr, { paired, skin2027 }) {
  const ctx = await browser.createBrowserContext(); tr.defer(() => ctx.close());
  const page = tr.watch(await ctx.newPage());
  const errors = [], asked = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.setViewport({ width: 1366, height: 900 });
  await page.setBypassServiceWorker(true);
  await page.setRequestInterception(true);
  page.on('request', (r) => {
    const u = r.url();
    if (u === base + '/api/pair/create' && r.method() === 'POST') {
      asked.push(JSON.parse(r.postData() || '{}'));
      return r.respond({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, code: FAKE, expires_ts: Date.now() + 15 * 60000 }) });
    }
    if (u.startsWith(base + '/api/')) return r.respond({ status: 503, contentType: 'application/json', body: '{"error":"offline"}' });
    return u.startsWith(base) || u.startsWith('data:') ? r.continue() : r.abort();
  });
  await page.evaluateOnNewDocument((store, skin) => {
    localStorage.setItem('kiwiCaisseLang', 'fr');
    if (store) localStorage.setItem('kiwiPairedVenue', JSON.stringify(store));
    if (skin) localStorage.setItem('kiwiSkin2027:till', '1');
    try { Object.defineProperty(navigator.serviceWorker, 'register', { value: () => new Promise(() => {}), configurable: true }); } catch (_) {}
  }, paired ? STORE : null, !!skin2027);
  // coverage: surface=caisse-entry locale=fr viewport=desktop
  await page.goto(base + '/kiwi-caisse.html', { waitUntil: 'load' });
  await page.waitForFunction(() => typeof doOpenService === 'function', { timeout: 30000 });
  await page.evaluate(() => doOpenService());
  await page.waitForFunction(() => document.body.classList.contains('is-unlocked'), { timeout: 20000 });
  await sleep(400);
  return { page, errors, asked };
}

/* The door a cashier really taps: the shipped rail, or the kit rail's Cuisine
   item under the 2027 till. */
async function openKitchen(page) {
  const shipped = await page.$('#open-kds');
  if (shipped && await shipped.boundingBox()) await shipped.click();
  else {
    const item = await page.evaluateHandle(() => { const r = document.querySelector('k-rail'); return r && r.shadowRoot.querySelector('[data-id="kitchen"]'); });
    assert.ok(item.asElement(), 'a Cuisine door exists on this till');
    await item.asElement().click();
  }
  await page.waitForFunction(() => { const s = document.getElementById('kds-screen'); return s && getComputedStyle(s).display !== 'none' && s.getBoundingClientRect().height > 0; }, { timeout: 8000 });
  await sleep(300);
}

await S.run('an unpaired till shows no « Relier une tablette »', async (tr) => {
  const { page, errors } = await till(tr, { paired: false });
  await openKitchen(page);
  check(!(await page.$('#kds-screen [data-kds-pair]')), 'no button on an unpaired till: it has no store to link');
  check(errors.length === 0, 'no page error (' + errors.join(' | ') + ')');
});

for (const skin2027 of [false, true]) {
  await S.run(`a paired till links a kitchen tablet from its Kitchen screen (${skin2027 ? '2027' : 'classic'})`, async (tr) => {
    const { page, errors, asked } = await till(tr, { paired: true, skin2027 });
    await openKitchen(page);
    const btn = await page.$('#kds-screen .kds-head [data-kds-pair]');
    check(!!btn, 'the button sits in the Kitchen screen header');
    const look = await page.evaluate(() => {
      const b = document.querySelector('#kds-screen [data-kds-pair]'), r = b.getBoundingClientRect();
      return { text: b.textContent.trim(), w: r.width, h: r.height, vis: getComputedStyle(b).visibility, before: b.nextElementSibling && b.nextElementSibling.classList.contains('kds-close') };
    });
    check(look.text === 'Relier une tablette' && look.w > 0 && look.h >= 36 && look.vis === 'visible', `it reads « Relier une tablette » and can be tapped (${JSON.stringify(look)})`);
    check(look.before, 'it stands just before Fermer');
    await btn.click();
    await page.waitForFunction((code) => { const c = document.getElementById('kda-code'); return c && c.textContent === code; }, { timeout: 10000 }, FAKE);
    check(asked.length === 1 && asked[0].role === 'cuisine' && asked[0].merchant === STORE.merchant, `one request, a KITCHEN code for the paired store (${JSON.stringify(asked)})`);
    check(await page.evaluate(() => !!document.querySelector('.kda #kda-qr svg')), 'the sheet shows the code and its QR');
    check(errors.length === 0, 'no page error (' + errors.join(' | ') + ')');
  });
}

server.close();
console.log(`kds-pair-till-browser-test: ${passed} checks`);
await S.finish();
