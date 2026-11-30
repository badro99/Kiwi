#!/usr/bin/env node
/* Tableau de bord › carte « Installer Kiwi » (assets/dashboard-pwa.js). Vrai
 * Chromium, vrai fichier, vrais clics.
 *
 * Sur iPhone et iPad, Safari n'a pas d'invite d'installation : le bouton
 * ouvrait un window.alert qui disait « Ouvrez le menu du navigateur puis
 * choisissez Installer Kiwi », une entrée que Safari n'a pas (note Fable du
 * 30 nov. 2026). Tenu ici :
 *   - iPhone : une feuille Kiwi donne le vrai chemin, Partager puis « Sur
 *     l'écran d'accueil » puis « Ajouter », dans la langue du tableau de bord ;
 *   - un navigateur sans invite (hors iOS) : la consigne passe par une feuille
 *     Kiwi, jamais par window.alert ;
 *   - les icônes du bouton sont des Material Symbols (viewBox 0 -960 960 960) ;
 *   - dans Kiwi Pro ou l'app déjà installée, la carte ne prend plus de place :
 *     elle ne disait que « Kiwi est installée » sur un bouton grisé. */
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

const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1';
const page = (lang) => `<!doctype html><html lang="${lang}"><head><meta charset="utf-8"></head><body>
<div data-upsell></div>
<script>
  window.alerts = []; window.alert = (m) => window.alerts.push(String(m));
  window.KiwiI18n = { getLang: () => '${lang}' };
  window.KiwiVenue = { subscribe() {} };
  window.Kiwi = {
    modal: ({ title, body, foot }) => {
      const el = document.createElement('div'); el.className = 'kiwi-modal';
      el.innerHTML = '<h2>' + (title || '') + '</h2><div class="kiwi-modal-body">' + (body || '') + '</div><div>' + (foot || '') + '</div>';
      document.body.appendChild(el);
      return { el, close() { el.remove(); } };
    },
  };
</script>
<script src="/assets/dashboard-pwa.js"></script>
</body></html>`;

const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://x');
  const m = url.pathname.match(/^\/(fr|en|ar)$/);
  if (m) { res.writeHead(200, { 'content-type': 'text/html' }); res.end(page(m[1])); return; }
  const rel = url.pathname.slice(1);
  if (rel.startsWith('assets/') && !rel.includes('..') && fs.existsSync(path.join(ROOT, rel))) { res.writeHead(200, { 'content-type': rel.endsWith('.svg') ? 'image/svg+xml' : 'text/javascript' }); res.end(fs.readFileSync(path.join(ROOT, rel))); return; }
  res.writeHead(404); res.end();
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const port = server.address().port;
const browser = await puppeteer.launch({ executablePath: bin, headless: true, args: ['--no-sandbox'] });
const T = suite('dashboard-install-ios', { browser });

async function open(t, lang, ua, setup) {
  const ctx = await browser.createBrowserContext();
  t.defer(() => ctx.close());
  const p = t.watch(await ctx.newPage());
  if (ua) await p.setUserAgent(ua);
  if (setup) await p.evaluateOnNewDocument(setup);
  p.errors = [];
  p.on('pageerror', (e) => p.errors.push(e.message));
  await p.goto(`http://127.0.0.1:${port}/${lang}`, { waitUntil: 'networkidle0' });
  if (!setup) await p.waitForSelector('[data-pwa-install]');
  return p;
}

await T.run('iPhone · le bouton montre le vrai chemin de Safari, sans alert', async (t) => {
  const p = await open(t, 'fr', IPHONE);
  assert.equal(await p.$eval('[data-pwa-install] svg', (s) => s.getAttribute('viewBox')), '0 -960 960 960', 'the button icon is a Material Symbol');
  await p.click('[data-pwa-install]');
  await p.waitForSelector('.kiwi-modal [data-pwa-steps]');
  const text = await p.$eval('.kiwi-modal', (m) => m.innerText);
  assert.match(text, /Partager/);
  assert.match(text, /Sur l’écran d’accueil/);
  assert.match(text, /Ajouter/);
  assert.equal(await p.$$eval('.kiwi-modal [data-pwa-steps] li', (l) => l.length), 3, 'three steps');
  assert.deepEqual(await p.evaluate(() => window.alerts), [], 'no browser alert');
  assert.deepEqual(p.errors, []);
});

await T.run('iPhone en arabe · les libellés de Safari en arabe', async (t) => {
  const p = await open(t, 'ar', IPHONE);
  await p.click('[data-pwa-install]');
  await p.waitForSelector('.kiwi-modal [data-pwa-steps]');
  const text = await p.$eval('.kiwi-modal', (m) => m.innerText);
  assert.match(text, /مشاركة/);
  assert.match(text, /إضافة إلى الشاشة الرئيسية/);
});

await T.run('navigateur sans invite · la consigne passe par une feuille Kiwi', async (t) => {
  const p = await open(t, 'en');
  await p.click('[data-pwa-install]');
  await p.waitForSelector('.kiwi-modal');
  assert.match(await p.$eval('.kiwi-modal', (m) => m.innerText), /browser menu/);
  assert.deepEqual(await p.evaluate(() => window.alerts), []);
});

for (const [name, setup] of [
  ['Kiwi Pro', () => { new MutationObserver((_, o) => { if (document.documentElement) { document.documentElement.classList.add('kiwi-native'); o.disconnect(); } }).observe(document, { childList: true }); }],
  ['app installée', () => { const mm = window.matchMedia.bind(window); window.matchMedia = (q) => (/display-mode: standalone/.test(q) ? { matches: true, addEventListener() {}, removeEventListener() {} } : mm(q)); }],
]) {
  await T.run(`${name} · la carte « Installer Kiwi » ne s’affiche pas`, async (t) => {
    const p = await open(t, 'fr', null, setup);
    const v = await p.$eval('[data-upsell]', (w) => ({ shown: w.getClientRects().length > 0 && w.offsetHeight > 0, button: !!w.querySelector('[data-pwa-install]') }));
    assert.deepEqual(v, { shown: false, button: false });
    assert.deepEqual(p.errors, []);
  });
}

await browser.close();
server.close();
await T.finish();
