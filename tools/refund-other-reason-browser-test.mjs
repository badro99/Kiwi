#!/usr/bin/env node
/* Remboursement · le motif « Autre » ouvre un champ et exige un texte
 * (assets/caisse/returns.js). Vraie caisse locale de démo, vrais clics dans la
 * fenêtre « Rembourser ».
 *
 * 1er déc. 2026, sur l'écran d'un restaurant : toucher « Autre » ne demandait
 * rien, le remboursement partait avec le seul mot « Autre » et le patron ne
 * savait pas ce qui s'était passé. Tenu ici : le champ est caché tant qu'un
 * autre motif est choisi ; « Autre » l'ouvre et lui donne le focus ; sans
 * texte, rien n'est remboursé ; avec texte, le motif enregistré est
 * « Autre · <texte> » ; revenir à un motif de la liste referme le champ. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { createRequire } from 'node:module';
import { suite } from './browser-trace.mjs';

const root = path.resolve(import.meta.dirname, '..');
let puppeteer;
try { puppeteer = createRequire(path.join(root, 'app/package.json'))('puppeteer-core'); }
catch { console.log('○ skip: puppeteer-core unavailable — browser assertions not executed'); process.exit(process.env.CI ? 1 : 0); }
const bin = process.env.KIWI_CHROMIUM_BIN || process.env.CHROME_BIN || ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/chromium', '/usr/bin/google-chrome'].find(fs.existsSync);
if (!bin) { console.log('○ skip: Chromium unavailable — browser assertions not executed'); process.exit(process.env.CI ? 1 : 0); }

const mime = { '.js': 'text/javascript', '.mjs': 'text/javascript', '.html': 'text/html', '.css': 'text/css', '.svg': 'image/svg+xml' };
const server = http.createServer((req, res) => {
  const file = path.resolve(root, '.' + new URL(req.url, 'http://local').pathname);
  if (!file.startsWith(root + path.sep)) { res.writeHead(403); res.end(); return; }
  fs.readFile(file, (error, body) => { res.writeHead(error ? 404 : 200, { 'Content-Type': mime[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-store' }); res.end(error ? '' : body); });
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const base = `http://127.0.0.1:${server.address().port}`;
const browser = await puppeteer.launch({ executablePath: bin, headless: true, args: ['--no-sandbox'] });
const S = suite('refund-other-reason', { browser });

const visible = (page, sel) => page.evaluate((s) => { const el = document.querySelector(s); return !!el && !el.hidden && el.offsetWidth > 0; }, sel);
const refunds = (page) => page.evaluate(() => journal.filter((j) => j && j.kind === 'refund').map((j) => j.reason));

try {
  await S.run('fr-autre-demande-un-texte', async (t) => {
    const context = await browser.createBrowserContext(); t.defer(() => context.close());
    const page = t.watch(await context.newPage());
    page.errors = [];
    page.on('pageerror', (e) => page.errors.push(e.message));
    await page.setViewport({ width: 1280, height: 900 });
    await page.setBypassServiceWorker(true);
    await page.setRequestInterception(true);
    page.on('request', (r) => {
      if (r.url().startsWith(base + '/api/')) return r.respond({ status: 503, contentType: 'application/json', body: '{"error":"offline"}' });
      return r.url().startsWith(base) || r.url().startsWith('data:') ? r.continue() : r.abort();
    });
    await page.evaluateOnNewDocument(() => {
      localStorage.setItem('kiwiLang', 'fr');
      try { Object.defineProperty(navigator.serviceWorker, 'register', { value: () => new Promise(() => {}) }); } catch (_) {}
    });
    // coverage: surface=caisse-restaurant locale=fr viewport=desktop
    await page.goto(base + '/kiwi-caisse.html', { waitUntil: 'load' });
    await page.waitForFunction(() => typeof doOpenService === 'function' && typeof openRefund === 'function');
    await page.evaluate(() => { doOpenService(); });
    await page.waitForFunction(() => document.body.classList.contains('is-unlocked'));

    t.step('une vente à 55 MAD, le code manager accordé');
    await page.evaluate(() => {
      recordSale(55, 'cash', 'À emporter #18');
      /* L'autorisation du manager a sa propre suite ; ici seul le motif compte. */
      window.requireManager = (_label, onApprove) => onApprove();
    });

    t.step('ouvrir « Rembourser » sur cette vente');
    await page.evaluate(() => openRefund());
    await page.waitForSelector('[data-rf-id]', { visible: true });
    await page.click('[data-rf-id]');
    await page.waitForSelector('#rf-amount', { visible: true });
    assert.equal(await visible(page, '#rf-reason-other'), false, 'no text field while « Erreur de saisie » is picked');

    t.step('« Autre » ouvre le champ');
    await page.click('[data-rf-reason="Autre"]');
    await page.waitForFunction(() => document.activeElement && document.activeElement.id === 'rf-reason-other');
    assert.equal(await visible(page, '#rf-reason-other'), true);
    assert.equal(await page.$eval('#rf-reason-other', (f) => f.placeholder), 'Précisez le motif');

    t.step('sans texte, rien n’est remboursé');
    await page.click('#rf-confirm');
    await page.waitForFunction(() => /Précisez le motif du remboursement/.test(document.getElementById('toast-stack')?.innerText || document.body.innerText));
    assert.deepEqual(await refunds(page), []);
    assert.equal(await page.evaluate(() => document.activeElement && document.activeElement.id), 'rf-reason-other');

    t.step('un autre motif referme le champ, « Autre » le rouvre vide de surprise');
    await page.click('[data-rf-reason="Plat retourné"]');
    assert.equal(await visible(page, '#rf-reason-other'), false);
    await page.click('[data-rf-reason="Autre"]');
    assert.equal(await visible(page, '#rf-reason-other'), true);

    t.step('avec le texte, le motif enregistré le porte');
    await page.type('#rf-reason-other', '  Client parti   sans manger ');
    if (process.env.KIWI_REFUND_SHOT) await page.screenshot({ path: process.env.KIWI_REFUND_SHOT });
    await page.click('#rf-confirm');
    await page.waitForFunction(() => journal.some((j) => j && j.kind === 'refund'));
    assert.deepEqual(await refunds(page), ['Autre · Client parti sans manger']);
    assert.deepEqual(page.errors, []);
  });
} finally {
  await browser.close();
  server.close();
}
await S.finish();
