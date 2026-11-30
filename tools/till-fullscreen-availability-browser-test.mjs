#!/usr/bin/env node
/* Caisse › « Plein écran » (kiwi-caisse.html #fs-toggle, assets/pos-boutique.js
 * #bq-fs). Vrai Chromium, le vrai code des deux fichiers, le vrai balisage.
 *
 * Le bouton restait affiché là où il ne fait rien (note Fable du 30 nov. 2026,
 * caisse 7/10, boutique 5/10) : dans Kiwi Pro, déjà plein écran ; dans l'app
 * installée, que le manifeste ouvre en plein écran ; et sur iPhone, dont
 * Safari n'a pas d'API plein écran. Tenu ici, pour les deux caisses :
 *   - un navigateur ordinaire montre le bouton ;
 *   - Kiwi Pro (html.kiwi-native), l'app installée (display-mode fullscreen ou
 *     standalone) et un navigateur sans API plein écran le cachent, par
 *     l'attribut hidden, ce qui le retire aussi du panneau « Plus » ;
 *   - les icônes de la caisse sont des Material Symbols, comme la boutique. */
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

const cut = (text, a, b, what) => {
  const i = text.indexOf(a), j = text.indexOf(b, i + a.length);
  assert.ok(i >= 0 && j > i, what + ' is found');
  return text.slice(i, j);
};
const shell = fs.readFileSync(path.join(ROOT, 'kiwi-caisse.html'), 'utf8');
const tillInit = cut(shell, '      function initFs() {', '      // Le bouton vit', 'the till fullscreen init');
const tillBtn = cut(shell, '<button id="fs-toggle"', '</button>', 'the till button') + '</button>';
const bq = fs.readFileSync(path.join(ROOT, 'assets/pos-boutique.js'), 'utf8');
const bqCode = cut(bq, '  function fsIsOn()', '\n  function mount(', 'the boutique fullscreen code');
const bqBtn = cut(bq, '<button class="bq-lock" id="bq-fs"', '</button>', 'the boutique button') + '</button>';

const page = `<!doctype html><html lang="fr"><head><meta charset="utf-8"></head><body>
<div id="till">${tillBtn}</div><div id="bq">${bqBtn}</div>
<script>
${tillInit}
initFs();
(function () { const $ = (s, r) => (r || document).querySelector(s); let root = document.getElementById('bq');
${bqCode}
setupFullscreenBtn(); })();
</script></body></html>`;

const server = http.createServer((req, res) => { res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); res.end(page); });
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const browser = await puppeteer.launch({ executablePath: bin, headless: true, args: ['--no-sandbox'] });
const T = suite('till-fullscreen-availability', { browser });

async function look(t, setup) {
  const ctx = await browser.createBrowserContext();
  t.defer(() => ctx.close());
  const p = t.watch(await ctx.newPage());
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  if (setup) await p.evaluateOnNewDocument(setup);
  await p.goto(`http://127.0.0.1:${server.address().port}/`, { waitUntil: 'load' });
  const v = await p.evaluate(() => {
    const st = (id) => { const b = document.getElementById(id); return { shown: b.getClientRects().length > 0, hiddenAttr: b.hasAttribute('hidden') }; };
    return { till: st('fs-toggle'), bq: st('bq-fs'), tillIcons: [...document.querySelectorAll('#fs-toggle svg')].map((s) => s.getAttribute('viewBox')) };
  });
  v.errors = errors;
  return v;
}

await T.run('navigateur ordinaire · les deux caisses montrent le bouton, en Material Symbols', async (t) => {
  const v = await look(t);
  assert.equal(v.till.shown, true, 'till button shown');
  assert.equal(v.bq.shown, true, 'boutique button shown');
  assert.deepEqual(v.tillIcons, ['0 -960 960 960', '0 -960 960 960'], 'the till icons are Material Symbols');
  assert.deepEqual(v.errors, []);
});

const HIDDEN = [
  ['Kiwi Pro (html.kiwi-native)', () => { new MutationObserver((_, o) => { if (document.documentElement) { document.documentElement.classList.add('kiwi-native'); o.disconnect(); } }).observe(document, { childList: true }); }],
  ['app installée (display-mode: fullscreen)', () => { const mm = window.matchMedia.bind(window); window.matchMedia = (q) => (/display-mode: fullscreen/.test(q) ? { matches: true, addEventListener() {}, removeEventListener() {} } : mm(q)); }],
  ['app installée (display-mode: standalone)', () => { const mm = window.matchMedia.bind(window); window.matchMedia = (q) => (/display-mode: standalone/.test(q) ? { matches: true, addEventListener() {}, removeEventListener() {} } : mm(q)); }],
  ['iPhone Safari (pas d’API plein écran)', () => {
    Object.defineProperty(Document.prototype, 'fullscreenEnabled', { get: () => false, configurable: true });
    delete Element.prototype.requestFullscreen; delete Element.prototype.webkitRequestFullscreen;
  }],
];
for (const [name, setup] of HIDDEN) {
  await T.run(`${name} · le bouton disparaît des deux caisses`, async (t) => {
    const v = await look(t, setup);
    assert.equal(v.till.shown, false, 'till button hidden');
    assert.equal(v.till.hiddenAttr, true, 'the till button carries hidden, so « Plus » drops the row');
    assert.equal(v.bq.shown, false, 'boutique button hidden');
    assert.equal(v.bq.hiddenAttr, true, 'the boutique button carries hidden');
    assert.deepEqual(v.errors, []);
  });
}

await browser.close();
server.close();
await T.finish();
