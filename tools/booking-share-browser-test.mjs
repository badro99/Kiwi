#!/usr/bin/env node
/* Réservations › « Lien de réservation » (assets/booking-share.js, lancé par
 * assets/reservations.js). Vrai Chromium, vrai encodeur QR, vrais clics.
 *
 * La feuille ne savait que copier le lien (note Fable du 30 nov. 2026). Tenu
 * ici : le QR encode exactement le lien, le SVG se télécharge, WhatsApp
 * s'ouvre par wa.me avec le nom du commerce et le lien, le bouton de site
 * pointe sur le même lien, et sans booking-share.js reservations.js garde sa
 * feuille d'origine (l'évènement n'est pas annulé). */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { suite } from './browser-trace.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let puppeteer;
try { puppeteer = createRequire(path.join(ROOT, 'app/package.json'))('puppeteer-core'); }
catch { console.log('○ skip: puppeteer-core unavailable — browser assertions not executed'); process.exit(process.env.CI ? 1 : 0); }
const bin = process.env.KIWI_CHROMIUM_BIN || process.env.CHROME_BIN || ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/chromium', '/usr/bin/google-chrome'].find(fs.existsSync);
if (!bin) { console.log('○ skip: Chromium unavailable — browser assertions not executed'); process.exit(process.env.CI ? 1 : 0); }

const LINK = 'https://kiwi-os.com/booking?merchant=amira-test';
const page = (withShare) => `<!doctype html><html lang="fr"><head><meta charset="utf-8"></head><body>
<script>
  window.toasts = []; window.saved = []; window.clip = '';
  window.KiwiVenue = { getCurrentVenueData: () => ({ name: 'TEST KIWI' }) };
  window.Kiwi = {
    toast: (m, o) => window.toasts.push({ m, type: o && o.type }),
    modal: ({ title, body }) => {
      const el = document.createElement('div'); el.className = 'kiwi-modal';
      el.innerHTML = '<h2>' + title + '</h2>' + body;
      document.body.appendChild(el);
      return { el, close() { el.remove(); } };
    },
  };
  Object.defineProperty(navigator, 'clipboard', { value: { writeText: async (t) => { window.clip = t; } } });
  const click = HTMLAnchorElement.prototype.click;
  HTMLAnchorElement.prototype.click = function () { if (this.download) { window.saved.push({ name: this.download, href: this.href }); return; } return click.call(this); };
  window.share = (link) => document.dispatchEvent(new CustomEvent('kiwi-booking-share', { cancelable: true, detail: { link } }));
</script>
<script src="/assets/qrcode.js"></script>
${withShare ? '<script src="/assets/booking-share.js"></script>' : ''}
</body></html>`;

const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://x');
  if (url.pathname === '/' || url.pathname === '/bare') { res.writeHead(200, { 'content-type': 'text/html' }); res.end(page(url.pathname === '/')); return; }
  const rel = url.pathname.slice(1);
  if (rel.startsWith('assets/') && !rel.includes('..') && fs.existsSync(path.join(ROOT, rel))) { res.writeHead(200, { 'content-type': 'text/javascript' }); res.end(fs.readFileSync(path.join(ROOT, rel))); return; }
  res.writeHead(404); res.end();
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const port = server.address().port;
const browser = await puppeteer.launch({ executablePath: bin, headless: true, args: ['--no-sandbox'] });
const T = suite('booking-share', { browser });

await T.run('partage · QR du lien, WhatsApp, bouton de site, copie', async (t) => {
  const ctx = await browser.createBrowserContext();
  t.defer(() => ctx.close());
  const p = t.watch(await ctx.newPage());
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  await p.goto(`http://127.0.0.1:${port}/`, { waitUntil: 'networkidle0' });
  const cancelled = await p.evaluate((l) => !window.share(l), LINK);
  assert.equal(cancelled, true, 'the sheet takes the event, so the old one stays closed');
  await p.waitForSelector('[data-bshare] [data-bs-qr] svg');
  /* The QR on screen is the encoder's own drawing of the link, nothing else. */
  const same = await p.evaluate((l) => {
    const want = (window.KiwiQR.svg(l, { size: 196, margin: 2, ecl: 'M', dark: '#0A0F0D', light: '#F7F5F0' }).match(/ d="([^"]+)"/) || [])[1];
    const got = document.querySelector('[data-bs-qr] svg path').getAttribute('d');
    return !!want && got === want;
  }, LINK);
  assert.equal(same, true, 'the QR encodes exactly the booking link');
  const wa = await p.$eval('[data-bs-wa]', (a) => a.href);
  assert.ok(wa.startsWith('https://wa.me/?text='), 'WhatsApp through wa.me');
  assert.equal(decodeURIComponent(wa.split('text=')[1]), `Réservez chez TEST KIWI en ligne : ${LINK}`);
  const snippet = await p.$eval('[data-bs-snippet]', (x) => x.value);
  assert.match(snippet, new RegExp(`^<a href="${LINK.replace(/[?.]/g, '\\$&')}" target="_blank" rel="noopener"`));
  assert.match(snippet, /Réserver · TEST KIWI<\/a>$/);
  /* The light brand tokens, read from tokens.css itself (audit GPT, 30 Nov 2026). */
  const tok = (n) => (fs.readFileSync(new URL('../assets/tokens.css', import.meta.url), 'utf8').match(new RegExp('--' + n + ':\\s*(#[0-9A-Fa-f]{6})')) || [])[1];
  assert.ok(snippet.includes(`background:${tok('atlas')};color:${tok('paper')};`), 'the site button wears --atlas on --paper');
  const qrBox = await p.$eval('[data-bs-qr]', (x) => x.outerHTML);
  assert.ok(qrBox.includes(tok('ink')) && qrBox.includes(tok('paper')) && !/#fff(fff)?\b/i.test(qrBox), 'the QR is --ink on --paper, never pure white');
  await p.click('[data-bs-copy]');
  await p.waitForFunction(() => window.toasts.length === 1);
  assert.equal(await p.evaluate(() => window.clip), LINK);
  await p.click('[data-bs-sitecopy]');
  await p.waitForFunction(() => window.toasts.length === 2);
  assert.equal(await p.evaluate(() => window.clip), snippet);
  await p.click('[data-bs-qrsave]');
  const saved = await p.evaluate(() => window.saved);
  assert.equal(saved.length, 1);
  assert.equal(saved[0].name, 'qr-reservation.svg');
  assert.deepEqual(errors, []);
});

await T.run('repli · sans booking-share.js, la feuille d’origine reste', async (t) => {
  const ctx = await browser.createBrowserContext();
  t.defer(() => ctx.close());
  const p = t.watch(await ctx.newPage());
  await p.goto(`http://127.0.0.1:${port}/bare`, { waitUntil: 'networkidle0' });
  assert.equal(await p.evaluate((l) => window.share(l), LINK), true, 'nobody cancels: reservations.js opens its own sheet');
  const src = fs.readFileSync(path.join(ROOT, 'assets/reservations.js'), 'utf8');
  assert.match(src, /if\(!document\.dispatchEvent\(new CustomEvent\('kiwi-booking-share',\{cancelable:true,detail:\{link:link\}\}\)\)\)return;var m=window\.Kiwi\.modal/);
});

await browser.close();
server.close();
await T.finish();
