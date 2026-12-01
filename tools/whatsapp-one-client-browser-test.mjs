#!/usr/bin/env node
/* Caisse · un message WhatsApp à UN client, depuis sa fiche (propriétaire,
 * 1er déc. 2026 : « send a message for one client, in the client card, the
 * same workflow as the WhatsApp panel », boutique, maison et restaurant).
 * Vraie caisse de démo, vrais clics, tablette, peau 2027.
 *   · boutique : Clients › la fiche › « WhatsApp » ouvre l'écran WhatsApp sur
 *     ce seul client ; on choisit le message, la remise, la langue ; « Ouvrir
 *     WhatsApp » ouvre un wa.me à SON numéro, puis sa fiche revient ; l'envoi
 *     entre au journal et l'onglet WhatsApp redevient la liste des relances ;
 *   · maison : même chose depuis la fiche cliente de la maison ;
 *   · restaurant : le carnet seul, sans module boutique pour répondre
 *     (relances.js importé par l'onglet, sans avoirs) ;
 *   · « Retour » rouvre la fiche sans rien envoyer.
 *   node tools/whatsapp-one-client-browser-test.mjs   (KIWI_SHOTS=dossier pour les captures) */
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
const SHOTS = process.env.KIWI_SHOTS || '';

/* Le restaurant : le carnet et son onglet WhatsApp, sans caisse boutique. */
const RESTO = `<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<link rel="stylesheet" href="/assets/tokens.css"><style>html,body{margin:0;background:var(--paper,#f7f5f0)}</style>
<script>window.KiwiEnv={isReal:()=>true,demosAllowed:false};localStorage.setItem('kiwiLiveMerchant','pasta-corner');localStorage.setItem('kiwiPairedVenue',JSON.stringify({merchant:'pasta-corner',name:'Pasta Corner'}));</script>
<script src="/assets/material-icons.js"></script><script src="/assets/venue-store.js"></script><script src="/assets/clients-store.js"></script><script src="/assets/clients-book.js"></script><script src="/assets/clients-book/whatsapp-tab.js"></script>
</head><body><div id="toast-stack"></div></body></html>`;
const mime = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.json': 'application/json', '.png': 'image/png', '.webp': 'image/webp', '.ico': 'image/x-icon', '.webmanifest': 'application/manifest+json' };
const server = http.createServer((rq, res) => {
  const pathname = decodeURIComponent(new URL(rq.url, 'http://local').pathname);
  if (pathname === '/resto.html') { res.writeHead(200, { 'Content-Type': mime['.html'] }); res.end(RESTO); return; }
  const p = path.resolve(root, '.' + pathname);
  if (!p.startsWith(root + path.sep)) { res.writeHead(403); res.end(); return; }
  fs.readFile(p, (err, data) => { res.writeHead(err ? 404 : 200, { 'Content-Type': mime[path.extname(p)] || 'application/octet-stream' }); res.end(err ? '' : data); });
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${server.address().port}`;
const browser = await puppeteer.launch({ executablePath: bin, headless: true, args: ['--no-sandbox', '--lang=fr-FR', '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1'] });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const S = suite('whatsapp-one-client', { browser });
const assert = (yes, msg) => { if (!yes) throw new Error(msg); console.log('  ✓ ' + msg); };

async function click(page, sel) {
  await page.waitForSelector(sel, { visible: true, timeout: 8000 });
  const box = await (await page.$(sel)).boundingBox();
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
}
async function tap(page, handle) {
  const box = await handle.boundingBox();
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
}
async function fresh(t) {
  const ctx = await browser.createBrowserContext();
  t.defer(() => ctx.close());
  const page = t.watch(await ctx.newPage());
  await pinTradingHour(page);
  await page.setViewport({ width: 1024, height: 768 });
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
    window.__opened = [];
    window.open = (u) => { window.__opened.push(String(u)); return {}; };
    /* Le calendrier natif ne s'affiche pas sans écran : on note qu'il est demandé. */
    window.__picker = 0;
    HTMLInputElement.prototype.showPicker = function () { window.__picker++; };
  });
  return page;
}
async function shot(page, name) { if (SHOTS) await page.screenshot({ path: path.join(SHOTS, name + '.png') }); }

/* « Valable jusqu'au » : toucher la pastille ouvre le calendrier, et le jour
   choisi s'affiche dans la pastille et dans le message. */
async function pickDate(page, label) {
  const before = await page.evaluate(() => window.__picker);
  await click(page, '[data-wr-date]');
  assert(await page.evaluate(() => window.__picker) === before + 1, `${label}: touching « Valable jusqu’au » opens the calendar`);
  const day = new Date(Date.now() + 20 * 864e5);
  const iso = day.getFullYear() + '-' + String(day.getMonth() + 1).padStart(2, '0') + '-' + String(day.getDate()).padStart(2, '0');
  await page.$eval('[data-wr-until]', (input, v) => { input.value = v; input.dispatchEvent(new Event('input', { bubbles: true })); input.dispatchEvent(new Event('change', { bubbles: true })); }, iso);
  await sleep(200);
  const shown = await page.evaluate(() => ({ pill: document.querySelector('[data-wr-date]').textContent.trim(), text: (document.querySelector('[data-wr-text]') || document.querySelector('.wr-bubble') || {}).value || (document.querySelector('.wr-bubble') || {}).textContent || '' }));
  const want = String(day.getDate());
  assert(shown.pill.startsWith(want + " ") && shown.text.includes(want + ' '), `${label}: the chosen day shows in the pill and in the message (« ${shown.pill} » · ${shown.text.slice(0, 160)})`);
}

/* L'écran d'un seul client : le message, l'envoi, et le retour à la fiche. */
async function sendOne(page, label, reopened) {
  await page.waitForSelector('[data-wr-one]', { visible: true, timeout: 8000 });
  const screen = await page.$eval('[data-wr-one]', (w) => ({
    name: (w.querySelector('.wr-person b') || {}).textContent || '',
    kinds: [...w.querySelectorAll('[data-wr-kind]')].map((b) => b.dataset.wrKind),
    on: (w.querySelector('[data-wr-kind].on') || {}).dataset?.wrKind || '',
    text: (w.querySelector('[data-wr-text]') || {}).value || '',
    list: !!document.querySelector('[data-wr-pick]'),
  }));
  assert(screen.name && screen.kinds[0] === 'note' && screen.on && !screen.list, `${label}: WhatsApp opens on ${screen.name} alone, a free message first, « ${screen.on} » suggested (${screen.kinds.join(', ')})`);
  const parts = screen.name.trim().split(/\s+/);
  const first = /^(lalla|si|sidi|moulay|mme|mr|m\.|dr\.?|pr\.?)$/i.test(parts[0]) ? parts[0] + ' ' + parts[1] : parts[0];
  assert(screen.text.includes(first), `${label}: the message is written to the first name, « ${first} » (« ${screen.text.slice(0, 70)} »)`);
  const offerKind = screen.kinds.find((k) => !['note', 'avoir'].includes(k));
  if (offerKind) {
    await click(page, `[data-wr-kind="${offerKind}"]`);
    await click(page, '[data-wr-pct="20"]');
    const text = await page.$eval('[data-wr-text]', (e) => e.value);
    assert(/20\s?%/.test(text), `${label}: an offer takes the discount chosen here (« ${text.slice(0, 80)} »)`);
    await pickDate(page, label);
  }
  await click(page, '[data-wr-kind="note"]');
  await click(page, '[data-wr-lang="ar"]');
  const ar = await page.$eval('[data-wr-text]', (e) => ({ v: e.value, dir: e.getAttribute('dir') }));
  assert(ar.dir === 'rtl' && /معاك/.test(ar.v), `${label}: the Darija message reads right to left`);
  await page.$eval('[data-wr-text]', (e) => { e.value += ' Votre commande est arrivée.'; });
  await shot(page, `wa-one-${label}`);
  await click(page, '[data-wr-send]');
  await sleep(500);
  const opened = await page.evaluate(() => window.__opened.slice());
  assert(opened.length === 1 && /^https:\/\/wa\.me\/\d{8,15}\?text=/.test(opened[0]) && decodeURIComponent(opened[0]).includes('Votre commande est arrivée.'), `${label}: WhatsApp opens on her number with the edited text`);
  await page.waitForFunction(reopened, { timeout: 8000 });
  assert(true, `${label}: her card comes back after the send`);
}

async function boutique(t) {
  const page = await fresh(t);
  t.step('boutique · Clients › card › WhatsApp');
  // coverage: surface=caisse-boutique locale=fr viewport=tablet
  await page.goto(base + '/kiwi-caisse.html', { waitUntil: 'load' });
  await page.waitForFunction(() => window.KiwiPosDispatch, { timeout: 20000 });
  await page.evaluate(() => window.KiwiPosDispatch.unlockById('boutique'));
  await page.waitForSelector('.bq-card', { timeout: 20000 });
  await sleep(800);
  const mb = await page.waitForSelector('::-p-aria([name="Clients"][role="button"])', { visible: true, timeout: 8000 });
  await tap(page, mb);
  await page.waitForSelector('.kcb-row', { visible: true, timeout: 8000 });
  const id = await page.evaluate(() => { const c = KiwiClients.list().find((x) => x.phone); return c && c.id; });
  await click(page, `.kcb-row[data-id="${id}"]`);
  await page.waitForSelector('#kcb-sheet [data-kcb-wa-one]', { visible: true, timeout: 8000 });
  const name = await page.$eval('#kcb-sheet h3', (h) => h.textContent);
  assert(true, `boutique: ${name}'s card has a « WhatsApp » button`);
  await click(page, '#kcb-sheet [data-kcb-wa-one]');
  await page.waitForFunction(() => document.getElementById('kcb-root').getAttribute('data-kcb-tab') === 'whatsapp', { timeout: 6000 });
  assert(true, 'boutique: the WhatsApp tab of Clients is on');
  await sendOne(page, 'boutique', () => { const s = document.getElementById('kcb-sheet'); return s && s.style.display !== 'none' && !!s.querySelector('[data-kcb-wa-one]') && document.getElementById('kcb-root').getAttribute('data-kcb-tab') === 'clients'; });

  t.step('boutique · back to the list of relances');
  await click(page, '#kcb-d-close');
  const wa = await page.waitForSelector('::-p-aria([name="WhatsApp"][role="radio"])', { visible: true, timeout: 6000 });
  await tap(page, wa);
  await page.waitForSelector('[data-wr-pick]', { visible: true, timeout: 6000 });
  const log = await page.$$eval('.wr-log li', (li) => li.map((x) => x.textContent));
  assert(!(await page.$('[data-wr-one]')) && log.some((l) => /Message libre/.test(l)), `boutique: the WhatsApp tab is the relances list again and « Envoyés récemment » lists the message (${log[0] || ''})`);

  t.step('boutique · the date of the store offer');
  await click(page, '[data-wr-pick="vip"]');
  await pickDate(page, 'boutique relances');

  t.step('boutique · Retour sends nothing');
  await click(page, '::-p-aria([name="Clients"][role="radio"])');
  await click(page, `.kcb-row[data-id="${id}"]`);
  await click(page, '#kcb-sheet [data-kcb-wa-one]');
  await click(page, '[data-wr-one] [data-wr-close]');
  await page.waitForFunction(() => { const s = document.getElementById('kcb-sheet'); return s && s.style.display !== 'none' && s.querySelector('[data-kcb-wa-one]'); }, { timeout: 6000 });
  const sent = await page.evaluate(() => window.__opened.length);
  assert(sent === 1, 'boutique: « Retour » reopens her card and nothing more is sent');

  t.step('boutique · phone');
  await page.setViewport({ width: 390, height: 844 });
  await click(page, '#kcb-sheet [data-kcb-wa-one]');
  await page.waitForSelector('[data-wr-one]', { visible: true });
  await sleep(300);
  const phone = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, cols: getComputedStyle(document.querySelector('[data-wr-one] .wr-q-cols')).gridTemplateColumns.split(' ').length }));
  await shot(page, 'wa-one-boutique-phone');
  assert(phone.sw <= 390 && phone.cols === 1, `boutique: on a phone the screen stacks and nothing overflows (${JSON.stringify(phone)})`);
}

async function maison(t) {
  const page = await fresh(t);
  t.step('maison · Clientes › fiche › WhatsApp');
  // coverage: surface=caisse-maison locale=fr viewport=tablet
  await page.goto(base + '/kiwi-caisse.html', { waitUntil: 'load' });
  await page.waitForFunction(() => window.KiwiPosDispatch, { timeout: 20000 });
  await page.evaluate(() => window.KiwiPosDispatch.unlockById('maison'));
  await page.waitForSelector('.mz-card, [data-mz-view]', { timeout: 20000 });
  await sleep(800);
  await page.evaluate(() => { const b = document.querySelector('[data-mz-view="clientes"]'); if (b) b.click(); });
  await page.waitForSelector('[data-mz-fiche]', { visible: true, timeout: 8000 });
  await click(page, '[data-mz-fiche]');
  await page.waitForSelector('#mz-fiche-wa', { visible: true, timeout: 8000 });
  const name = await page.$eval('#mz-fichem', (e) => (e.querySelector('h3, .nm, b') || {}).textContent || '');
  assert(true, `maison: ${name.trim()}'s fiche has a « WhatsApp » button`);
  await click(page, '#mz-fiche-wa');
  await sendOne(page, 'maison', () => !!document.querySelector('#mz-fiche-veil.is-open #mz-fiche-wa'));
}

async function restaurant(t) {
  const page = await fresh(t);
  t.step('restaurant · Clients › card › WhatsApp');
  // coverage: surface=caisse-restaurant locale=fr viewport=tablet
  await page.goto(base + '/resto.html', { waitUntil: 'load' });
  await page.waitForFunction(() => window.KiwiClients && window.KiwiClientsBook && KiwiClients.bookId());
  const id = await page.evaluate(() => {
    const now = Date.now();
    const c = KiwiClients.upsert({ name: 'Youssef Tazi', phone: '0661223344', consent: true });
    const key = 'kiwi:clients:v1:' + KiwiClients.bookId(), book = JSON.parse(localStorage.getItem(key));
    Object.assign(book.list.find((x) => x.id === c.id), { visits: 4, spend: 900, firstSeen: now - 200 * 864e5, lastSeen: now - 70 * 864e5 });
    localStorage.setItem(key, JSON.stringify(book));
    KiwiClientsBook.open();
    return c.id;
  });
  await click(page, `.kcb-row[data-id="${id}"]`);
  await click(page, '#kcb-sheet [data-kcb-wa-one]');
  await page.waitForSelector('[data-wr-one]', { visible: true, timeout: 8000 });
  const kinds = await page.$$eval('[data-wr-kind]', (bs) => bs.map((b) => b.dataset.wrKind));
  const on = await page.$eval('[data-wr-kind].on', (b) => b.dataset.wrKind);
  assert(!kinds.includes('avoir') && on === 'winback', `restaurant: no credit notes, « Vous nous manquez » suggested after 70 days (${kinds.join(', ')})`);
  const text = await page.$eval('[data-wr-text]', (e) => e.value);
  assert(/Pasta Corner/.test(text) && /Youssef/.test(text), `restaurant: the message names the restaurant (« ${text.slice(0, 80)} »)`);
  await shot(page, 'wa-one-restaurant');
  await click(page, '[data-wr-send]');
  await sleep(400);
  const opened = await page.evaluate(() => window.__opened.slice());
  assert(opened.length === 1 && opened[0].startsWith('https://wa.me/212661223344?text='), 'restaurant: WhatsApp opens on +212 661 22 33 44');
  await page.waitForFunction(() => { const s = document.getElementById('kcb-sheet'); return s && s.style.display !== 'none'; }, { timeout: 6000 });
  assert(true, 'restaurant: his card comes back after the send');
}

await S.run('boutique · WhatsApp à un client', boutique);
await S.run('maison · WhatsApp à une cliente', maison);
await S.run('restaurant · WhatsApp à un client', restaurant);
await S.finish();
server.close();
