#!/usr/bin/env node
/* Échap ferme la couche du dessus, et ne ramène pas à l'accueil.
 *
 *   node tools/escape-after-unlock-browser-test.mjs
 *
 * La porte ouverte par un vrai code, l'écouteur du verrou restait posé et lisait encore le premier
 * Échap comme « passer l'intro » : en démo (localhost), une fenêtre fermée sur Menu refermait aussi
 * la page (29 déc. 2026). La porte doit être levée EN TAPANT un code : __kiwiLock.reveal() marque
 * l'intro finie et cache le défaut. overlay-stack-test.mjs tient les couches entre elles, sans page. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { suite } from './browser-trace.mjs';

const here = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const root = process.env.KIWI_ROOT || here;
let puppeteer;
try { puppeteer = createRequire(path.join(here, 'app/package.json'))('puppeteer-core'); }
catch { console.log('○ skip: puppeteer-core unavailable — browser assertions not executed'); process.exit(process.env.CI ? 1 : 0); }
const bin = process.env.KIWI_CHROMIUM_BIN || ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/chromium', '/usr/bin/google-chrome'].find(fs.existsSync);
if (!bin) { console.log('○ skip: Chromium unavailable — browser assertions not executed'); process.exit(process.env.CI ? 1 : 0); }

const mime = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.json': 'application/json' };
const server = http.createServer((req, res) => {
  const { pathname } = new URL(req.url, 'http://local'), p = path.resolve(root, '.' + decodeURIComponent(pathname));
  if (/^\/(?:api|auth)\//.test(pathname) || pathname === '/kiwi-sw.js') { res.writeHead(503, { 'Content-Type': 'application/json' }); res.end('{}'); return; }
  if (!p.startsWith(root + path.sep)) { res.writeHead(403); res.end(); return; }
  fs.readFile(p, (err, data) => { res.writeHead(err ? 404 : 200, { 'Content-Type': mime[path.extname(p)] || 'application/octet-stream' }); res.end(err ? '' : data); });
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${server.address().port}`;
const browser = await puppeteer.launch({ executablePath: bin, headless: true, args: ['--no-sandbox', '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1'] });
const S = suite('escape-after-unlock', { browser });

async function visit(tr) {
  const ctx = await browser.createBrowserContext(); tr.defer(() => ctx.close());
  const page = tr.watch(await ctx.newPage());
  await page.setViewport({ width: 1366, height: 850 });
  await page.evaluateOnNewDocument(() => { try { localStorage.setItem('kiwiSkipOnboard', '1'); localStorage.setItem('kiwiLang', 'fr'); } catch (_) {} });
  // coverage: surface=dashboard locale=fr viewport=desktop
  await page.goto(`${base}/dashboard.html`, { waitUntil: 'load', timeout: 60000 });
  await page.waitForFunction(() => window.__kiwiLock && window.Kiwi?.handlers?.['nav-tables'] && !document.documentElement.hasAttribute('data-kiwi-later'), { timeout: 30000 });
  return page;
}
const gone = (page, sel) => page.waitForFunction((s) => !document.querySelector(s), { timeout: 20000 }, sel);
const at = (page) => page.evaluate(() => [...document.body.classList].filter((c) => c.startsWith('page-')).join());
const count = (page, sel) => page.evaluate((s) => document.querySelectorAll(s).length, sel);
const MODAL = '.kiwi-backdrop', DRAWER = '.kiwi-drawer-backdrop';

/* Chaque cas a sa propre visite : seul le PREMIER Échap après le code était volé. */
for (const [name, nav, layers] of [
  ['rien d’ouvert sur Menu', 'nav-menu', []],
  ['une fenêtre sur Menu', 'nav-menu', ['modal']],
  ['un tiroir sur Menu', 'nav-menu', ['drawer']],
  ['une fenêtre sur un tiroir', 'nav-menu', ['drawer', 'modal']],
  ['une fenêtre sur le plan de salle', 'nav-tables', ['modal']],
]) {
  await S.run(name, async (tr) => {
    const page = await visit(tr);
    tr.step('open the door with a code');
    await page.focus('[data-kiwi-pin-input]');
    await page.keyboard.type('4321');                         // démo : quatre chiffres quelconques
    await gone(page, '[data-kiwi-lock], [data-kiwi-greet]');
    await page.evaluate((n) => { window.Kiwi.handlers[n](); }, nav);
    await page.waitForFunction(() => /(?:^| )page-/.test(document.body.className), { timeout: 20000 });   // le plan charge son module
    const before = await at(page);
    for (const l of layers) await page.evaluate((k) => { window.Kiwi[k]({ title: 'Essai', body: '<p>Essai</p>' }); }, l);
    assert.equal(await count(page, `${MODAL}, ${DRAWER}`), layers.length);
    for (const l of layers.length ? [...layers].reverse() : [null]) {
      tr.step(`Escape on ${l || 'the page'}`);
      const left = await count(page, DRAWER);
      await page.keyboard.press('Escape');
      if (l) await gone(page, l === 'modal' ? MODAL : DRAWER);
      if (l === 'modal') assert.equal(await count(page, DRAWER), left, 'le tiroir dessous reste');
      assert.equal(await at(page), before, 'la page derrière reste ouverte');
    }
  });
}

await S.run('sur l’écran de code, Échap passe toujours l’intro de la démo', async (tr) => {
  const page = await visit(tr);
  await page.keyboard.press('Escape');
  await gone(page, '[data-kiwi-lock], [data-kiwi-greet]');
  assert.equal(await page.$eval('.app', (n) => n.classList.contains('kw-app-hidden')), false, 'le tableau de bord est là');
});

server.close();
await S.finish();
