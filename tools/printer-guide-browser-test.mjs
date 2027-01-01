#!/usr/bin/env node
/* printer-guide-browser-test · someone alone at the till gets a printer going, by real clicks.
 *
 *   node tools/printer-guide-browser-test.mjs        (KIWI_SHOTS=<folder> keeps a picture of every screen)
 *
 * assets/printer/setup-guide.js, in front of the printer window, on a paired till
 * whose computer is played by a stand-in for « Kiwi Imprimante » (127.0.0.1:9110):
 *   A. Windows, nothing installed: one question, the download, the screen moves on
 *      by itself once the app answers, the till printer comes first, PDF and fax do
 *      not show, no paper is said as such, and the first printer is kept as soon
 *      as its test is out, even if the window is closed before « Oui ».
 *   B. « Non » gives advice and saves nothing; the old settings are all still there.
 *   C. The 1.4.0 bridge shops have today keeps printing, and offers the new app.
 *   D. An iPad is told the counter computer prints for it. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { suite } from './browser-trace.mjs';
import { openFloat } from './surface-matrix-credit-lib.mjs';

const root = process.env.KIWI_ROOT || path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let puppeteer;
try { puppeteer = createRequire(path.join(root, 'app/package.json'))('puppeteer-core'); }
catch { console.log('○ skip: puppeteer-core unavailable — browser assertions not executed'); process.exit(process.env.CI ? 1 : 0); }
const bin = process.env.KIWI_CHROMIUM_BIN || ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/chromium', '/usr/bin/google-chrome'].find(fs.existsSync);
if (!bin) { console.log('○ skip: Chromium unavailable — browser assertions not executed'); process.exit(process.env.CI ? 1 : 0); }

const mime = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.json': 'application/json', '.png': 'image/png', '.webp': 'image/webp' };
const server = http.createServer((req, res) => {
  const p = path.resolve(root, '.' + decodeURIComponent(new URL(req.url, 'http://local').pathname));
  if (!p.startsWith(root + path.sep)) { res.writeHead(403); res.end(); return; }
  fs.readFile(p, (err, data) => { res.writeHead(err ? 404 : 200, { 'Content-Type': mime[path.extname(p)] || 'application/octet-stream', 'Cache-Control': 'no-cache' }); res.end(err ? '' : data); });
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${server.address().port}`;
const browser = await puppeteer.launch({ executablePath: bin, headless: true, args: ['--no-sandbox'] });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let checks = 0;
const check = (yes, msg) => { assert.ok(yes, msg); checks++; console.log('  ✓ ' + msg); };
const S = suite('printer-guide', { browser });
const shop = { merchant: 'guide-boutique', type: 'boutique', name: 'Guide Boutique', location: 'Tanger' };
const SHOTS = process.env.KIWI_SHOTS || '', LANG = process.env.KIWI_GUIDE_LANG || 'fr', THEME = process.env.KIWI_GUIDE_THEME || 'light';
const [W, H] = (process.env.KIWI_GUIDE_SIZE || '1180x820').split('x').map(Number);
/* KIWI_GUIDE_OS=win7: the last Chrome Windows 7 can have, with the name it really
 * gives itself there: « Windows NT 10.0 » (seen at the first client, 1 Jan 2027). */
const WIN7 = process.env.KIWI_GUIDE_OS === 'win7';
const UA = {
  win: WIN7 ? 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/109.0.0.0 Safari/537.36' : 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Safari/537.36',
  ipad: 'Mozilla/5.0 (iPad; CPU OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1',
};
const CAP = 'kbc_' + 'a'.repeat(64);
const DETAILS = [
  { name: 'Fax', port: 'SHRFAX:', driver: 'Microsoft Shared Fax Driver', offline: false, virtual: true, receipt: false },
  { name: 'HP LaserJet M110w', port: 'WSD-1', driver: 'HP', offline: false, virtual: false, receipt: false },
  { name: 'Microsoft Print to PDF', port: 'PORTPROMPT:', driver: 'Microsoft Print To PDF', offline: false, virtual: true, receipt: false },
  { name: 'XP-80C', port: 'USB001', driver: 'XP-80C', offline: false, virtual: false, receipt: true },
];

let tills = 0;
/* One till, and the computer's printing app as `pc` describes it (pc.app null: not installed). */
async function till(t, ua, pc) {
  const name = (ua === UA.ipad ? 'ipad' : 'win') + (++tills);
  const ctx = await (browser.createBrowserContext ? browser.createBrowserContext() : browser.createIncognitoBrowserContext()); t.defer(() => ctx.close());
  const page = t.watch(await ctx.newPage());
  /* The driver of Chrome 109 knows no locator: wait for it, then a real click. */
  page.locator ||= (sel) => { let ms = 15000; const l = { setTimeout: (x) => { ms = x; return l; }, wait: () => page.waitForSelector(sel, { visible: true, timeout: ms }), click: async () => (await l.wait()).click() }; return l; };
  await page.setUserAgent(ua);
  await page.setViewport({ width: W, height: H });
  await page.setBypassServiceWorker?.(true); // the driver of Chrome 109 has no such call; none registers here anyway
  await page.setRequestInterception(true);
  page.on('request', (r) => {
    const url = new URL(r.url());
    if (/^91\d\d$/.test(url.port)) {
      const headers = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*', 'Access-Control-Allow-Methods': '*', 'Access-Control-Allow-Private-Network': 'true' };
      const json = (b) => r.respond({ status: 200, contentType: 'application/json', headers, body: JSON.stringify(b) });
      if (!pc.app || url.port !== '9110') return r.abort('connectionrefused');
      if (r.method() === 'OPTIONS') return r.respond({ status: 204, headers });
      const body = JSON.parse(r.postData() || '{}');
      if (url.pathname === '/kiwi/ping') return json(pc.app);
      if (url.pathname === '/kiwi/printers') return json({ ok: true, printers: DETAILS.map((d) => d.name), default: 'Microsoft Print to PDF', ...(pc.app.desktop ? { details: DETAILS } : {}) });
      if (url.pathname === '/kiwi/targets') { pc.saved.push(body.target); return json({ ok: true }); }
      if (url.pathname === '/kiwi/print') { pc.printed.push({ to: body.printerName, bytes: Buffer.from(body.dataB64, 'base64') }); return json({ ok: true, bytes: 1, via: 'os', state: pc.state }); }
      return json({ ok: false });
    }
    if (!r.url().startsWith(base)) return r.url().startsWith('data:') ? r.continue() : r.abort();
    if (url.pathname.startsWith('/downloads/')) return r.respond({ status: 200, contentType: 'application/octet-stream', body: 'x' });
    if (url.pathname.startsWith('/api/')) return r.respond({ status: 503, contentType: 'application/json', body: '{"error":"offline"}' });
    return r.continue();
  });
  await page.evaluateOnNewDocument(() => { try { Object.defineProperty(navigator.serviceWorker, 'register', { value: () => new Promise(() => {}), configurable: true }); } catch (_) {} });
  /* Chrome plays the iPad here; Safari has neither of these. */
  if (ua === UA.ipad) await page.evaluateOnNewDocument(() => { for (const k of ['usb', 'bluetooth']) Object.defineProperty(Navigator.prototype, k, { value: undefined, configurable: true }); });
  await page.goto(base + '/kiwi-caisse.html?__blank', { waitUntil: 'domcontentloaded' });
  await page.evaluate((v, lang, theme) => { localStorage.clear(); localStorage.setItem('kiwiPaired', '1'); localStorage.setItem('kiwiLiveMerchant', v.merchant);
    localStorage.setItem('kiwiPairedVenue', JSON.stringify(v)); localStorage.setItem('kiwiCaisseLang', lang); localStorage.setItem('kiwiCaisseTheme', theme); }, shop, LANG, THEME);
  await page.goto(base + '/kiwi-caisse.html', { waitUntil: 'load' });
  await page.waitForFunction(() => window.KiwiPosDispatch && window.KiwiPrinter && window.KiwiCaisseLang, { timeout: 30000 });
  await page.evaluate(() => window.KiwiPosDispatch.unlockById('boutique'));
  await openFloat(page, 500);
  await sleep(800);
  await page.evaluate((th) => { if (th === 'dark') document.documentElement.setAttribute('data-caisse-theme', 'dark'); }, THEME);
  let n = 0;
  const tr = (s) => page.evaluate((x) => ((window.KiwiPrinter.__core.guideWords()[x] || {})[{ en: 0, ar: 1 }[window.KiwiCaisseLang.get()]] || window.KiwiCaisseLang.tr(x)).replace(/[\u200e\u200f\u2066-\u2069]/g, ''), s);
  const api = {
    page,
    open: async () => { await page.evaluate(() => window.KiwiPrinter.openSetup()); await page.waitForSelector('#kpr-card.kpg .kpg-v', { visible: true }); },
    close: () => page.click('#kpr-close'),
    /* Waits for a phrase of the guide, in the till's language. */
    sees: async (s, ms = 12000) => { const x = await tr(s); await page.waitForFunction((y) => document.querySelector('.kpg-v')?.innerText.replace(/\u00a0/g, ' ').replace(/[\u200e\u200f\u2066-\u2069]/g, '').includes(y), { timeout: ms, polling: 100 }, x); },
    text: () => page.evaluate(() => document.querySelector('.kpg-v').innerText.replace(/\s+/g, ' ')),
    /* A real click, on what a finger would hit. */
    tap: async (s) => {
      const x = await tr(s);
      const el = await page.waitForFunction((y) => [...document.querySelectorAll('.kpg-v button, .kpg-v a')].find((b) => !b.disabled && b.innerText.replace(/\u00a0/g, ' ').replace(/[\u200e\u200f\u2066-\u2069]/g, '').includes(y)), { timeout: 12000, polling: 100 }, x);
      await el.evaluate((b) => b.scrollIntoView({ block: 'center' }));
      await el.click();
    },
    shot: async (name) => { if (!SHOTS) return; await sleep(250); fs.mkdirSync(SHOTS, { recursive: true }); await page.screenshot({ path: path.join(SHOTS, `${name}-${String(++n).padStart(2, '0')}-${name}.png`) }); },
    config: () => page.evaluate(() => window.KiwiPrinter.getConfig()),
    fits: () => page.evaluate(() => { const c = document.getElementById('kpr-card'); return c.scrollWidth <= c.clientWidth + 1 && [...c.querySelectorAll('.kpg-v button, .kpg-v a')].every((b) => b.getBoundingClientRect().height >= 43.5 || !b.offsetParent) && [...c.querySelectorAll('.kpg-b')].every((b) => b.getBoundingClientRect().height < 90); }),
  };
  return api;
}
const app = (over) => ({ ok: true, name: 'kiwi-printer-bridge', version: '1.6.0', desktop: true, platform: 'win32', capability: CAP, capabilityRequired: true, relay: { paired: false }, ...over });

try {
  await S.run('A · Windows, nothing installed', async (t) => {
    const pc = { app: null, state: 'paper-out', saved: [], printed: [] };
    const k = await till(t, UA.win, pc);
    await k.open();
    await k.sees('Comment l’imprimante est-elle branchée ?');
    await k.shot('question');
    check((await k.page.$$('.kpg-v button.kpg-c')).length >= 2 && await k.fits(), 'the window asks one question, with big choices');
    check(!(await k.page.$eval('.kpg-adv', (d) => d.open)), 'the old settings are folded away');
    await k.tap('Câble USB');
    await k.sees('Télécharger Kiwi Imprimante');
    await k.shot('install');
    check((await k.page.$eval('.kpg-v a.kpg-go', (a) => a.getAttribute('href') + a.hasAttribute('download'))) === (WIN7 ? '/downloads/Kiwi-Imprimante-Windows-7.exetrue' : '/downloads/Kiwi-Imprimante.exetrue'), 'it offers the Windows file');
    check(await k.fits(), 'the steps fit the window');
    pc.app = app();
    await k.sees('Laquelle imprime les tickets ?');
    check(true, 'once the app is installed, the screen moves on by itself');
    check(await k.fits(), 'every button has a finger\'s size, none is swollen');
    await k.shot('printers');
    const rows = await k.page.$$eval('.kpg-list [role=radio]', (b) => b.map((x) => x.innerText.replace(/\s+/g, ' ') + (x.getAttribute('aria-checked') === 'true' ? ' *' : '')));
    check(rows.length === 2 && /^XP-80C/.test(rows[0]) && /\*$/.test(rows[0]) && !/PDF|Fax/.test(rows.join()), `the USB ticket printer comes first, PDF and fax are left out (${rows.join(' / ')})`);
    await k.tap('Imprimer un ticket test');
    await k.sees('L’imprimante n’a plus de papier.');
    await k.shot('no-paper');
    check(!(await k.config()).osPrinter, 'no paper is said as such, and nothing is saved');
    pc.state = 'printed';
    await k.tap('Réessayer');
    await k.tap('Imprimer un ticket test');
    await k.sees('Le ticket est-il sorti ?');
    await k.shot('did-it-print');
    check((await k.config()).osPrinter === 'XP-80C', 'the ticket is out: the printer is already kept');
    await k.close(); await k.open();
    await k.sees('Changer d’imprimante');
    check((await k.config()).osPrinter === 'XP-80C', 'closing the window without answering loses nothing');
    await k.tap('Imprimer un ticket test');
    await k.sees('Le ticket est-il sorti ?');
    await k.tap('Oui');
    await k.sees('XP-80C'); await k.sees('Prête');
    await k.shot('ready');
    const cfg = await k.config();
    check(cfg.osPrinter === 'XP-80C' && cfg.ip === '' && cfg.paper === '80', '« Oui » saves the printer');
    check(pc.printed.length === 3 && pc.printed.every((p) => p.to === 'XP-80C' && p.bytes.includes('Kiwi') && p.bytes.includes('XP-80C')), 'three test tickets went to it, with its name on them');
    await k.tap('Ouvrir le tiroir-caisse');
    await sleep(500);
    check(pc.printed.length === 4 && pc.printed[3].bytes.includes(Buffer.from([0x1b, 0x70])), 'the drawer button opens the drawer');
    await k.close(); await k.open();
    await k.sees('Changer d’imprimante');
    check(!/branchée \?/.test(await k.text()), 'next time the window opens on the printer, not on the question');
  });
  await S.run('B · « Non », and the old settings', async (t) => {
    const pc = { app: app(), state: 'printed', saved: [], printed: [] };
    const k = await till(t, UA.win, pc);
    await k.open();
    await k.tap('Câble USB');
    await k.tap('Papier étroit (58 mm)');
    await k.tap('Imprimer un ticket test');
    await k.sees('Le ticket est-il sorti ?');
    await k.tap('Non');
    await k.sees('Réessayer');
    await k.shot('advice');
    const c = await k.config();
    check(!c.osPrinter && c.paper === '80', '« Non » takes the printer back');
    await k.page.click('.kpg-adv > summary');
    await k.page.waitForSelector('#kpr-stations-box', { visible: true });
    await k.shot('advanced');
    const ids = await k.page.$$eval('.kpg-adv [id]', (e) => e.map((x) => x.id));
    check(['kpr-stations-box', 'kpr-relay', 'kpr-ip', 'kpr-scan', 'kpr-diagnostics', 'kpr-os-sel', 'kpr-save'].every((i) => ids.includes(i)), 'every old setting is still there, folded');
  });
  await S.run('C · the 1.4.0 bridge shops have today', async (t) => {
    const pc = { app: { ok: true, name: 'kiwi-printer-bridge', version: '1.4.0' }, saved: [], printed: [] };
    const k = await till(t, UA.win, pc);
    await k.page.evaluate(() => window.KiwiPrinter.setConfig({ osPrinter: 'XP-80C' }));
    await k.open();
    await k.sees('Nouvelle version disponible');
    await k.shot('old-bridge');
    await k.tap('Imprimer un ticket test');
    await k.sees('Le ticket est-il sorti ?');
    check(pc.printed.length === 1, 'it still prints');
    await k.tap('Oui');
    await k.tap('Installer');
    await k.sees('Télécharger Kiwi Imprimante');
    await sleep(2500);
    check(/Kiwi Imprimante/.test(await k.text()), 'the download waits for the new app, not the old one');
    pc.app = app();
    await k.sees('Changer d’imprimante');
    check((await k.config()).osPrinter === 'XP-80C', 'and the printer is kept');
  });
  await S.run('D · an iPad', async (t) => {
    const k = await till(t, UA.ipad, { app: null, saved: [], printed: [] });
    await k.open();
    await k.tap('Câble USB');
    await k.sees('L’ordinateur du comptoir imprime pour la tablette');
    await k.shot('tablet');
    check(await k.fits(), 'the tablet is sent to the counter computer');
  });
} finally { await S.finish(); await browser.close(); server.close(); }
console.log(`✓ printer-guide-browser · ${checks} checks`);
