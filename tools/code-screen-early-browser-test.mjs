#!/usr/bin/env node
/* L'écran de code compte dès qu'il se voit. Sur une ligne lente, il s'affiche deux secondes avant
 * son script : les chiffres tapés tombaient dans un champ caché, sans un point à l'écran, et
 * retaper ne faisait rien (le champ était plein). Et tant que KiwiEnv n'était pas arrivé, la page
 * se prenait pour une démo : quatre chiffres quelconques levaient la porte (23 déc. 2026).
 * La logique est tenue par tools/pin-lockout-truth-test.mjs ; ici, la vraie page, scripts retenus.
 * Codes fabriqués.   node tools/code-screen-early-browser-test.mjs */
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
const RIGHT = '7391', WRONG = '7390';
let held = [], holding = null, asked = [];
const free = () => { holding = null; const q = held; held = []; q.forEach((go) => go()); };
const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://local'), p = path.resolve(root, '.' + decodeURIComponent(url.pathname));
  const json = (status, body) => { res.writeHead(status, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(body)); };
  if (url.pathname === '/api/pin/verify') {
    let raw = ''; req.on('data', (d) => { raw += d; }); req.on('end', () => {
      const body = JSON.parse(raw || '{}'); asked.push(body);
      if (body.pin === RIGHT) json(200, { ok: true, unlocked: true, staff: { id: 'o1', name: 'Salma', role: 'owner' } });
      else json(401, { error: 'bad-pin', configured: true });
    });
    return;
  }
  if (url.pathname.startsWith('/api/') || url.pathname.startsWith('/auth/') || url.pathname === '/kiwi-sw.js') return json(404, {});
  if (!p.startsWith(root + path.sep)) { res.writeHead(403); res.end(); return; }
  const go = () => fs.readFile(p, (err, data) => { res.writeHead(err ? 404 : 200, { 'Content-Type': mime[path.extname(p)] || 'application/octet-stream', 'Cache-Control': 'no-store' }); res.end(err ? '' : data); });
  if (holding && holding.test(url.pathname)) held.push(go); else go();
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${server.address().port}`;
const browser = await puppeteer.launch({ executablePath: bin, headless: true, args: ['--no-sandbox', '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1'] });
const S = suite('code-screen-early', { browser });

async function visit(tr, hold) {
  held = []; asked = []; holding = hold;
  const ctx = await browser.createBrowserContext(); tr.defer(() => ctx.close());
  const page = tr.watch(await ctx.newPage());
  await page.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true });
  await page.evaluateOnNewDocument(() => { try { localStorage.setItem('kiwiDemos', '0'); localStorage.setItem('kiwiLang', 'fr'); localStorage.setItem('kiwiOnboarded', '1'); } catch (_) {} });
  // coverage: surface=dashboard locale=fr viewport=phone
  await page.goto(`${base}/dashboard.html`, { waitUntil: [], timeout: 60000 }).catch(() => {});
  await page.waitForFunction(() => { const l = document.querySelector('[data-kiwi-lock]'); return l && l.offsetHeight > 0; }, { timeout: 20000 });
  return page;
}
const dots = (page) => page.$$eval('.kiwi-pin-cell.is-filled', (n) => n.length);
const look = (page) => page.evaluate(() => ({ door: !!document.querySelector('[data-kiwi-lock]'), ctl: !!window.__kiwiLock, env: !!window.KiwiEnv,
  help: document.querySelector('.kiwi-lock-help')?.textContent.trim() || '', shown: !document.querySelector('.app').classList.contains('kw-app-hidden') }));

try {
  await S.run('avant son script : chaque chiffre se voit, puis le code est jugé une seule fois', async (tr) => {
    const page = await visit(tr, /dashboard-startup\.js$/);          // la file s'arrête juste avant le script de la porte
    assert.equal((await page.evaluate(() => !!window.__kiwiLock)), false, 'le scénario part bien d’un écran sans son script');
    await page.evaluate(() => document.activeElement && document.activeElement.blur());
    await page.tap('.kiwi-lock-title');                              // iOS n'ouvre le clavier que sur un geste
    await page.keyboard.type(WRONG.slice(0, 2)); assert.equal(await dots(page), 2, 'deux chiffres tapés, deux points');
    await page.keyboard.type(WRONG.slice(2)); assert.equal(await dots(page), 4);
    assert.equal(asked.length, 0);
    free();
    await page.waitForFunction(() => document.querySelector('.kiwi-lock-help.is-error'), { timeout: 20000 });
    assert.deepEqual(asked, [{ pin: WRONG }], 'le code part seul, une fois');
    assert.equal(await dots(page), 0); assert.equal(await page.$eval('[data-kiwi-pin-input]', (n) => n.value), '');
    assert.equal((await look(page)).door, true, 'un mauvais code n’ouvre pas');
    await page.keyboard.type(RIGHT);
    await page.waitForFunction(() => !document.querySelector('[data-kiwi-lock]'), { timeout: 20000 });
    assert.equal(asked.length, 2);
  });
  await S.run('KiwiEnv en retard : quatre chiffres quelconques ne passent pas pour une démo, le bon code répond tout de suite', async (tr) => {
    const page = await visit(tr, /\/kiwi-env\.js$/);
    await page.waitForFunction(() => window.__kiwiLock, { timeout: 20000 });
    assert.equal((await look(page)).env, false, 'KiwiEnv n’est pas encore là');
    await page.keyboard.type(WRONG);
    await page.waitForFunction(() => document.querySelector('.kiwi-lock-help.is-error'), { timeout: 20000 });
    let now = await look(page);
    assert.equal(now.door, true); assert.equal(now.shown, false); assert.match(now.help, /Code incorrect/);
    await page.keyboard.type(RIGHT);
    await page.waitForFunction(() => document.querySelector('[data-kiwi-greet].is-visible'), { timeout: 20000 });
    await new Promise((r) => setTimeout(r, 1500));
    now = await look(page);
    assert.equal(now.env, false); assert.equal(now.shown, false, 'la page ne se montre pas avant d’être construite');
    free();
    await page.waitForFunction(() => window.KiwiDashboardBoot.isUnlocked() && !document.querySelector('.app').classList.contains('kw-app-hidden') && !document.querySelector('[data-kiwi-greet]'), { timeout: 20000 });
    assert.deepEqual(asked, [{ pin: WRONG }, { pin: RIGHT }]);
  });
} finally { server.close(); await S.finish(); }
