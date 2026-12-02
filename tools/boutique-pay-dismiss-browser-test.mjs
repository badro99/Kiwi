#!/usr/bin/env node
/* Caisse boutique · « Encaisser » répond toujours, quelle que soit la façon
 * dont la fenêtre d'encaissement s'est fermée.
 *   node tools/boutique-pay-dismiss-browser-test.mjs
 *
 * Relevé chez Santos Store le 7 novembre 2026 : quatre fois dans la journée,
 * après avoir mis des articles au ticket, « Encaisser » ne faisait plus rien ;
 * il fallait recharger la caisse et refaire le ticket. Cause : la caisse
 * (caisse-app.js) ferme toute fenêtre ouverte quand on touche à côté ou qu'on
 * appuie sur Échap. Pour la fenêtre d'encaissement de la boutique elle ne
 * trouvait pas de bouton de fermeture connu et retirait seulement la classe
 * is-open : la boutique n'apprenait jamais que le paiement était abandonné,
 * state.checkoutBusy restait vrai et checkout() rendait la main en silence à
 * chaque appui suivant.
 *
 * Vraie démo, vrais clics de souris et vraie touche Échap, sur une tablette. */
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { suite } from './browser-trace.mjs';
import { tkAct, encaisserSel } from './surface-matrix-credit-lib.mjs';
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

const S = suite('boutique-pay-dismiss', { browser });
const TABLET = { width: 1024, height: 768 };

async function till(t) {
  const ctx = await browser.createBrowserContext();
  t.defer(() => ctx.close());
  const page = t.watch(await ctx.newPage());
  await pinTradingHour(page);
  await page.setViewport(TABLET);
  await page.setBypassServiceWorker(true);
  await page.setRequestInterception(true);
  page.on('request', (r) => {
    const u = r.url();
    if (u.startsWith(base + '/api/')) return r.respond({ status: 503, contentType: 'application/json', body: '{"error":"offline"}' });
    return u.startsWith(base) || u.startsWith('data:') ? r.continue() : r.abort();
  });
  await page.evaluateOnNewDocument(() => { try { Object.defineProperty(navigator.serviceWorker, 'register', { value: () => new Promise(() => {}), configurable: true }); } catch (_) {} });
  t.step('open the demo boutique till');
  // coverage: surface=caisse-boutique locale=fr viewport=tablet
  await page.goto(base + '/kiwi-caisse.html', { waitUntil: 'load' });
  await page.waitForFunction(() => window.KiwiPosDispatch && window.KiwiBoutiqueCatalog, { timeout: 20000 });
  await page.evaluate(() => window.KiwiPosDispatch.unlockById('boutique'));
  await page.waitForFunction(() => document.querySelector('.bq-card'), { timeout: 20000 });
  await sleep(700);
  return page;
}
async function click(page, sel) {
  await page.waitForSelector(sel, { visible: true, timeout: 5000 });
  const box = await (await page.$(sel)).boundingBox();
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
}
const payOpen = (page) => page.$eval('#bq-pay-veil', (v) => v.classList.contains('is-open'));
/* Un article de plus au ticket, par la fiche, comme la vendeuse. */
async function addArticle(page, nth = 0) {
  const cards = await page.$$('.bq-card');
  const box = await cards[nth % cards.length].boundingBox();
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await page.waitForSelector('#bq-sheet-add', { visible: true, timeout: 5000 });
  await sleep(250);
  await click(page, '#bq-sheet-add');
  await sleep(400);
  if (await page.$eval('#bq-sheet-veil', (v) => v.classList.contains('is-open'))) {
    await page.mouse.click(6, 6);
    await sleep(300);
  }
  await page.waitForFunction(() => { const b = document.querySelector('#bq-validate'); return b && !b.disabled; }, { timeout: 5000 });
}
async function encaisser(page) {
  await tkAct(page, 'pay', '#bq-validate:not([disabled])');   // the kit's Encaisser on the 2027 till
  await sleep(400);
  return payOpen(page);
}
const assert = (yes, msg) => { if (!yes) throw new Error(msg); console.log('  ✓ ' + msg); };

await S.run('un toucher à côté de la fenêtre d’encaissement ne bloque pas la caisse', async (t) => {
  const page = await till(t);
  await addArticle(page);
  t.step('Encaisser opens the payment window');
  assert(await encaisser(page), 'Encaisser opens the payment window');
  t.step('touch the dimmed area beside the window');
  await page.mouse.click(6, 6);
  await sleep(400);
  assert(await payOpen(page), 'a touch beside the window leaves the payment open (it closes only by its own buttons)');
  await click(page, '#bq-paym [data-bq-close]');
  await sleep(400);
  assert(!(await payOpen(page)), 'its own × closes it');
  t.step('add another article, then Encaisser again');
  await addArticle(page, 1);
  assert(await encaisser(page), 'Encaisser opens the payment window again, without reloading');
});

await S.run('Échap ferme l’encaissement par son propre bouton', async (t) => {
  const page = await till(t);
  await addArticle(page);
  assert(await encaisser(page), 'Encaisser opens the payment window');
  t.step('press Escape');
  await page.keyboard.press('Escape');
  await sleep(400);
  assert(!(await payOpen(page)), 'Escape closes the payment window when nothing is paid');
  t.step('Encaisser again');
  assert(await encaisser(page), 'Encaisser opens the payment window again, without reloading');
});

/* Filet : n'importe quel autre chemin qui fermerait la fenêtre sans ses boutons
   (le contrôle de stock au choix du mode de paiement en est un) ne doit plus
   laisser Encaisser muet. */
await S.run('une fenêtre fermée par un autre chemin ne laisse pas Encaisser muet', async (t) => {
  const page = await till(t);
  await addArticle(page);
  assert(await encaisser(page), 'Encaisser opens the payment window');
  t.step('something else hides the payment window');
  await page.evaluate(() => document.querySelector('#bq-pay-veil').classList.remove('is-open'));
  await sleep(200);
  assert(await encaisser(page), 'Encaisser opens the payment window again, without reloading');
});

/* Un paiement en cours d'écriture (contrôle fidélité, avoir au registre) ne se
   ferme pas, et le filet ne relance pas un deuxième encaissement du même ticket
   pendant ce temps : ce serait deux ventes pour un seul paiement. */
await S.run('un paiement en cours d’écriture ne s’encaisse pas deux fois', async (t) => {
  const page = await till(t);
  await addArticle(page);
  assert(await encaisser(page), 'Encaisser opens the payment window');
  t.step('the commit waits on its loyalty check');
  await page.evaluate(() => {
    window.KiwiLoyaltyReserve.create = () => ({ confirm: () => new Promise((r) => { window.__releasePay = () => r(true); }) });
    const b = [...document.querySelectorAll('#bq-paym button')].find((x) => /^Espèces/.test(x.innerText.trim()));
    b.setAttribute('data-t-cash', '1');
  });
  await click(page, '[data-t-cash]');
  await click(page, '#bq-cash-ok');
  await sleep(300);
  assert(await page.evaluate(() => typeof window.__releasePay === 'function'), 'the payment is being committed');
  t.step('Escape and × while it commits');
  await page.keyboard.press('Escape');
  await sleep(300);
  assert(await payOpen(page), 'Escape does not close a payment being committed');
  if (await page.$('#bq-paym [data-bq-close]')) { await click(page, '#bq-paym [data-bq-close]'); await sleep(300); }
  assert(await payOpen(page), 'its × does not close it either');
  t.step('something else hides it, then Encaisser');
  await page.evaluate(() => document.querySelector('#bq-pay-veil').classList.remove('is-open'));
  await click(page, await encaisserSel(page)).catch(() => {});
  await sleep(400);
  assert(!(await payOpen(page)), 'Encaisser does not start a second payment of the same ticket while the first commits');
  t.step('the commit finishes');
  await page.evaluate(() => window.__releasePay());
  await sleep(800);
  await page.evaluate(() => document.querySelector('#bq-pay-veil').classList.remove('is-open'));
  await addArticle(page, 1);
  assert(await encaisser(page), 'afterwards Encaisser works normally');
});

await S.finish();
server.close();
