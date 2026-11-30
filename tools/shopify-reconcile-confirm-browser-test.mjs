#!/usr/bin/env node
/* Shopify › « Réconcilier maintenant » (assets/channel-link.js). Vrai Chromium,
 * vrai fichier, vrais clics.
 *
 * Le geste écrase les quantités Shopify liées par celles de Kiwi ; il était
 * confirmé par un window.confirm du navigateur, hors des feuilles Kiwi, sans
 * dire combien d'articles changent (note Fable du 30 nov. 2026). Tenu ici :
 *   - le bouton ouvre une feuille Kiwi qui dit combien de variantes liées
 *     prendront la quantité Kiwi, dont combien ont été modifiées dans Shopify ;
 *   - « Annuler » n'envoie rien ; « Remplacer » envoie une seule réconciliation ;
 *   - window.confirm n'est jamais appelé. */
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

const page = `<!doctype html><html lang="fr"><head><meta charset="utf-8"></head><body>
<script>
  window.posts = []; window.confirms = 0; window.toasts = [];
  window.confirm = () => { window.confirms++; return true; };
  window.Kiwi = {
    handlers: {},
    toast: (m, o) => window.toasts.push({ m, type: o && o.type }),
    modal: ({ title, body, foot }) => {
      const el = document.createElement('div'); el.className = 'kiwi-modal';
      el.innerHTML = '<h2>' + (title || '') + '</h2><div class="kiwi-modal-body">' + (body || '') + '</div><div class="kiwi-modal-foot">' + (foot || '') + '</div>';
      document.body.appendChild(el);
      return { el, close() { el.remove(); } };
    },
  };
  const status = { connection: { shop: 'test-kiwi.myshopify.com', status: 'active', location: { id: 'loc1', name: 'Boutique' }, lastSyncTs: 0 },
    locations: [{ id: 'loc1', name: 'Boutique' }], mapping: { active: 3, drift: 2, missing: 0 }, queue: { pending: 0, failed: 0 }, orderIssues: [] };
  window.fetch = async (url, init = {}) => {
    if (init.method === 'POST') { window.posts.push(JSON.parse(init.body)); return new Response('{"ok":true}', { status: 200, headers: { 'content-type': 'application/json' } }); }
    return new Response(JSON.stringify(status), { status: 200, headers: { 'content-type': 'application/json' } });
  };
</script>
<script src="/assets/channel-link.js"></script>
</body></html>`;

const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://x');
  if (url.pathname === '/') { res.writeHead(200, { 'content-type': 'text/html' }); res.end(page); return; }
  const rel = url.pathname.slice(1);
  if (rel.startsWith('assets/') && !rel.includes('..') && fs.existsSync(path.join(ROOT, rel))) { res.writeHead(200, { 'content-type': 'text/javascript' }); res.end(fs.readFileSync(path.join(ROOT, rel))); return; }
  res.writeHead(404); res.end();
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const port = server.address().port;
const browser = await puppeteer.launch({ executablePath: bin, headless: true, args: ['--no-sandbox'] });
const T = suite('shopify-reconcile-confirm', { browser });

const clickReconcile = (p) => p.evaluate(() => {
  const b = [...document.querySelectorAll('.shp-actions .shp-btn')].find((x) => /Réconcilier/.test(x.textContent));
  b.click();
});

await T.run('réconcilier · une feuille Kiwi dit ce qui change, Annuler n’envoie rien', async (t) => {
  const ctx = await browser.createBrowserContext();
  t.defer(() => ctx.close());
  const p = t.watch(await ctx.newPage());
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  await p.goto(`http://127.0.0.1:${port}/`, { waitUntil: 'networkidle0' });
  await p.evaluate(() => window.KiwiChannels.shopifyStatus());
  await p.waitForSelector('.shp-actions .shp-btn');
  await clickReconcile(p);
  await p.waitForSelector('[data-rc-ok]');
  const text = await p.$eval('[data-rc-ok]', (b) => b.closest('.kiwi-modal').innerText);
  assert.match(text, /5 variantes liées/, 'says how many linked variants take the Kiwi quantity');
  assert.match(text, /2 .*modifiées dans Shopify/, 'says how many were edited in Shopify');
  await p.click('[data-rc-no]');
  await p.waitForFunction(() => !document.querySelector('[data-rc-ok]'));
  assert.deepEqual(await p.evaluate(() => window.posts), [], 'cancel sends nothing');
  await clickReconcile(p);
  await p.waitForSelector('[data-rc-ok]');
  await p.click('[data-rc-ok]');
  await p.waitForFunction(() => window.posts.length > 0);
  assert.deepEqual((await p.evaluate(() => window.posts)).map((x) => x.action), ['reconcile'], 'one reconcile is sent');
  assert.equal(await p.evaluate(() => window.confirms), 0, 'the browser confirm is never used');
  assert.deepEqual(errors, []);
});

await browser.close();
server.close();
await T.finish();
