#!/usr/bin/env node
/* Caisse boutique et maison · « WhatsApp » : relancer les clients depuis la
 * tablette (assets/pos-boutique/relances.js). Vraie démo, vrais clics,
 * tablette, peau 2027.
 *   · l'onglet se trouve dans le tiroir « Plus » des deux caisses ;
 *   · l'avoir qui expire se prépare sans remise, les offres attendent qu'une
 *     remise soit choisie mais comptent déjà leurs clients ;
 *   · « Ouvrir WhatsApp » ouvre un wa.me au bon numéro avec le texte, au nom
 *     du magasin, et passe au suivant ;
 *   · le darija s'écrit de droite à gauche ;
 *   · après un rechargement, la remise est gardée et l'avoir relancé ne revient pas.
 *   node tools/whatsapp-relances-browser-test.mjs */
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
const S = suite('whatsapp-relances', { browser });
const assert = (yes, msg) => { if (!yes) throw new Error(msg); console.log('  ✓ ' + msg); };

async function click(page, sel) {
  await page.waitForSelector(sel, { visible: true, timeout: 6000 });
  const box = await (await page.$(sel)).boundingBox();
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
}
async function openTill(page, vertical) {
  await page.goto(base + '/kiwi-caisse.html', { waitUntil: 'load' });
  await page.waitForFunction(() => window.KiwiPosDispatch, { timeout: 20000 });
  await page.evaluate((v) => window.KiwiPosDispatch.unlockById(v), vertical);
  await page.waitForFunction((p) => document.querySelector(p === 'bq' ? '.bq-card' : '.mz-card, [data-mz-view]'), { timeout: 20000 }, vertical === 'boutique' ? 'bq' : 'mz');
  await sleep(800);
  /* Comme la vendeuse. Boutique : « Clients » sur le rail, puis l'onglet
     « WhatsApp » de l'écran (propriétaire, 29 nov. : un seul écran ;
     clients-book/whatsapp-tab.js). Maison : le tiroir « Plus », puis
     « WhatsApp ». Le rail 2027 vit dans une racine fantôme : on le trouve
     par son nom accessible, comme un lecteur d'écran. */
  const entry = vertical === 'boutique' ? 'Clients' : 'Plus';
  const mb = await page.waitForSelector(`::-p-aria([name="${entry}"][role="button"])`, { visible: true, timeout: 8000 }).catch(() => null);
  assert(!!mb, `${vertical}: the side menu has « ${entry} »`);
  let box = await mb.boundingBox();
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  const el = await page.waitForSelector(vertical === 'boutique' ? '::-p-aria([name="WhatsApp"][role="radio"])' : '::-p-aria(WhatsApp)', { visible: true, timeout: 6000 }).catch(() => null);
  assert(!!el, vertical === 'boutique' ? 'boutique: Clients has a « WhatsApp » tab' : `${vertical}: « WhatsApp » is in the till's menu`);
  box = await el.boundingBox();
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await page.waitForSelector('[data-wr-pick]', { visible: true, timeout: 6000 });
}
const counts = (page) => page.$$eval('[data-wr-pick]', (rs) => Object.fromEntries(rs.map((r) => [r.dataset.wrPick, { n: Number(r.querySelector('.wr-n').textContent), go: r.dataset.wrReady === '1' }])));

async function scenario(t, vertical, shop) {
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
  });

  t.step(vertical + ' · open the WhatsApp tab');
  // coverage: surface=caisse-boutique locale=fr viewport=tablet
  await openTill(page, vertical);
  let c = await counts(page);
  assert(c.avoir.n >= 1 && c.avoir.go, `${vertical}: the expiring credit is ready without a discount (${c.avoir.n})`);
  assert(['birthday', 'winback', 'vip', 'fresh'].every((k) => !c[k].go) && ['winback', 'vip', 'fresh'].some((k) => c[k].n > 0), `${vertical}: offers already count their customers but wait for a discount`);

  /* L'écran respire (propriétaire, 29 nov. : « feel very stuffed ») et le
     bouton vert porte un texte clair (il héritait de l'encre). */
  const room = await page.$eval('.wr', (w) => { const r = w.getBoundingClientRect(); const rail = document.querySelector('.bq-side, .mz-side, k-rail, [class*="rail"]'); const page = w.closest('.kcb-page'); return { pad: parseFloat(getComputedStyle(w).paddingLeft) + (page ? parseFloat(getComputedStyle(page).paddingLeft) : 0), gap: parseFloat(getComputedStyle(w).rowGap) }; });
  assert(room.pad >= 24 && room.gap >= 20, `${vertical}: the screen keeps room from the rail and between blocks (${room.pad}px, ${room.gap}px)`);
  const ink = await page.$eval('[data-wr-preview] .wr-cta', (b) => getComputedStyle(b).color);
  assert(ink === 'rgb(247, 245, 240)', `${vertical}: the green button's text is light (${ink})`);

  t.step(vertical + ' · choose 15 %');
  await click(page, '[data-wr-pct="15"]');
  c = await counts(page);
  assert(['winback', 'vip', 'fresh'].some((k) => c[k].go), `${vertical}: with 15 % the offers can be prepared`);

  t.step(vertical + ' · send the credit reminder');
  /* Un moment qui attend sa remise montre déjà le message, la remise en blanc. */
  await click(page, '[data-wr-pick="vip"]');
  const waiting = await page.$eval('[data-wr-preview]', (e) => !!e.querySelector('.wr-bubble') && !!e.querySelector('[data-wr-start="vip"]'));
  assert(waiting, `${vertical}: picking « Clients fidèles » previews the message and offers to prepare it`);
  await click(page, '[data-wr-pick="avoir"]');
  await click(page, '[data-wr-start="avoir"]');
  await page.waitForSelector('[data-wr-text]', { visible: true });
  const fr = await page.$eval('[data-wr-text]', (e) => e.value);
  assert(fr.includes(shop) && /expire le/.test(fr) && /MAD/.test(fr), `${vertical}: the French reminder names ${shop}, the amount and the date (« ${fr.slice(0, 90)} »)`);
  await click(page, '[data-wr-lang="ar"]');
  const ar = await page.$eval('[data-wr-text]', (e) => ({ v: e.value, dir: e.getAttribute('dir') }));
  assert(ar.dir === 'rtl' && /درهم/.test(ar.v) && /يسالي/.test(ar.v), `${vertical}: the Darija reminder reads right to left`);
  const queued = c.avoir.n;
  await click(page, '[data-wr-send]');
  await sleep(300);
  const opened = await page.evaluate(() => window.__opened.slice());
  assert(opened.length === 1 && /^https:\/\/wa\.me\/2126\d{8}\?text=/.test(opened[0]) && decodeURIComponent(opened[0]).includes('يسالي'), `${vertical}: WhatsApp opens on a Moroccan number with the Darija text (${opened[0].slice(0, 40)}…)`);
  if (queued === 1) assert(await page.$('.wr-done') !== null, `${vertical}: the queue ends on « Tout est envoyé »`);

  t.step(vertical + ' · reload');
  await openTill(page, vertical);
  const after = await counts(page);
  assert(after.avoir.n === queued - 1, `${vertical}: the reminded credit does not come back (${queued} → ${after.avoir.n})`);
  const pressed = await page.$eval('[data-wr-pct="15"]', (b) => b.getAttribute('aria-pressed'));
  assert(pressed === 'true', `${vertical}: the 15 % offer is remembered`);

  t.step(vertical + ' · phone');
  await page.setViewport({ width: 390, height: 844 });
  await sleep(500);
  const phone = await page.evaluate(() => { const i = document.querySelector('.wr-intro'); const sp = document.querySelector('.wr-split'); return { sw: document.documentElement.scrollWidth, clipped: i.scrollHeight > i.offsetHeight + 1, cols: getComputedStyle(sp).gridTemplateColumns.split(' ').length, preview: document.querySelector('[data-wr-preview]').offsetHeight }; });
  assert(phone.sw <= 390 && !phone.clipped && phone.cols === 1 && phone.preview > 100, `${vertical}: on a phone nothing overflows, the header is whole and the preview stacks under the list (${JSON.stringify(phone)})`);
  await page.setViewport({ width: 1024, height: 768 });
  await sleep(300);
  const log = await page.$$eval('.wr-log li', (li) => li.map((x) => x.textContent));
  assert(log.length === 1 && /Avoirs qui expirent/.test(log[0]), `${vertical}: « Envoyés récemment » lists the reminder (${log[0] || ''})`);
}

await S.run('boutique · relances WhatsApp', (t) => scenario(t, 'boutique', 'Maison Mansour'));
await S.run('maison · relances WhatsApp', (t) => scenario(t, 'maison', 'Vogue Home'));
await S.finish();
server.close();
