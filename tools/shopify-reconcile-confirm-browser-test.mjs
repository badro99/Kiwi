#!/usr/bin/env node
/* Shopify › « Réconcilier maintenant », « Rattraper les commandes en ligne »,
 * « Déconnecter Shopify » (assets/channel-link.js). Vrai Chromium, vrai
 * fichier, vrais clics.
 *
 * Le geste écrase les quantités Shopify liées par celles de Kiwi ; il était
 * confirmé par un window.confirm du navigateur, hors des feuilles Kiwi, sans
 * dire combien d'articles changent (note Fable du 30 nov. 2026). Tenu ici :
 *   - le bouton ouvre une feuille Kiwi qui dit combien de variantes liées
 *     prendront la quantité Kiwi, dont combien ont été modifiées dans Shopify ;
 *   - « Annuler » n'envoie rien ; « Remplacer » envoie une seule réconciliation ;
 *   - « Rattraper » montre l'aperçu chiffre par chiffre dans une feuille, puis
 *     le résultat ; « rien à rattraper » se dit aussi dans une feuille ;
 *   - « Déconnecter » demande dans une feuille qui nomme la boutique ;
 *   - window.confirm et window.alert ne sont jamais appelés. */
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
  window.alert = () => { window.confirms++; };
  window.replayPreview = { orders: 3, pieces: 4, lines: 2, counted: 1, unmatched: 0, short: 1, more: false };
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
    if (init.method === 'POST') {
      const b = JSON.parse(init.body); window.posts.push(b);
      const out = b.action === 'replay-orders' ? { ok: true, result: b.dryRun ? window.replayPreview : Object.assign({}, window.replayPreview, { more: false }) } : { ok: true };
      return new Response(JSON.stringify(out), { status: 200, headers: { 'content-type': 'application/json' } });
    }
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

const clickBtn = (p, re) => p.evaluate((src) => {
  const b = [...document.querySelectorAll('.shp-btn')].find((x) => new RegExp(src).test(x.textContent));
  b.click();
}, re.source);
const clickReconcile = (p) => clickBtn(p, /Réconcilier/);
async function openPanel(t) {
  const ctx = await browser.createBrowserContext();
  t.defer(() => ctx.close());
  const p = t.watch(await ctx.newPage());
  p.errors = [];
  p.on('pageerror', (e) => p.errors.push(e.message));
  await p.goto(`http://127.0.0.1:${port}/`, { waitUntil: 'networkidle0' });
  await p.evaluate(() => window.KiwiChannels.shopifyStatus());
  await p.waitForSelector('.shp-actions .shp-btn');
  return p;
}
const sheetText = (p) => p.$eval('[data-sheet-ok]', (b) => b.closest('.kiwi-modal').innerText);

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
  await p.waitForSelector('[data-sheet-ok]');
  const text = await p.$eval('[data-sheet-ok]', (b) => b.closest('.kiwi-modal').innerText);
  assert.match(text, /5 variantes liées/, 'says how many linked variants take the Kiwi quantity');
  assert.match(text, /2 .*modifiées dans Shopify/, 'says how many were edited in Shopify');
  await p.click('[data-sheet-no]');
  await p.waitForFunction(() => !document.querySelector('[data-sheet-ok]'));
  assert.deepEqual(await p.evaluate(() => window.posts), [], 'cancel sends nothing');
  await clickReconcile(p);
  await p.waitForSelector('[data-sheet-ok]');
  await p.click('[data-sheet-ok]');
  await p.waitForFunction(() => window.posts.length > 0);
  assert.deepEqual((await p.evaluate(() => window.posts)).map((x) => x.action), ['reconcile'], 'one reconcile is sent');
  assert.equal(await p.evaluate(() => window.confirms), 0, 'the browser confirm is never used');
  assert.deepEqual(errors, []);
});

await T.run('rattraper · l’aperçu chiffre par chiffre, puis le résultat, sans alert', async (t) => {
  const p = await openPanel(t);
  await clickBtn(p, /Rattraper/);
  await p.waitForSelector('[data-sheet-ok]');
  const rows = await p.$$eval('.kiwi-modal [data-sheet-rows] > div', (r) => r.map((x) => x.innerText.replace(/\s+/g, ' ').trim()));
  assert.ok(rows.some((r) => /Commandes en ligne.*3/.test(r)), 'orders since connection');
  assert.ok(rows.some((r) => /Pièces à retirer.*4/.test(r)), 'pieces to remove');
  assert.ok(rows.some((r) => /Déficit.*1/.test(r)), 'deficit');
  assert.deepEqual((await p.evaluate(() => window.posts)).map((x) => [x.action, !!x.dryRun]), [['replay-orders', true]], 'only the preview so far');
  await p.click('[data-sheet-ok]');
  await p.waitForFunction(() => window.posts.length === 2);
  await p.waitForFunction(() => { const b = document.querySelector('[data-sheet-ok]'); return b && /retirée/.test(b.closest('.kiwi-modal').innerText); });
  assert.match(await sheetText(p), /4 pièce\(s\) retirée\(s\)/);
  await p.click('[data-sheet-ok]');
  await p.waitForFunction(() => !document.querySelector('[data-sheet-ok]'));
  assert.equal(await p.evaluate(() => window.confirms), 0, 'no browser confirm or alert');
  assert.deepEqual(p.errors, []);
});

await T.run('rattraper · rien à rattraper se dit dans une feuille', async (t) => {
  const p = await openPanel(t);
  await p.evaluate(() => { window.replayPreview = { lines: 0, more: false }; });
  await clickBtn(p, /Rattraper/);
  await p.waitForSelector('[data-sheet-ok]');
  assert.match(await sheetText(p), /Aucune commande en ligne/);
  assert.equal(await p.$('[data-sheet-no]'), null, 'an information sheet has one button');
  assert.equal(await p.evaluate(() => window.confirms), 0);
});

await T.run('déconnecter · la feuille nomme la boutique, Annuler ne déconnecte rien', async (t) => {
  const p = await openPanel(t);
  await clickBtn(p, /Déconnecter Shopify/);
  await p.waitForSelector('[data-sheet-ok]');
  assert.match(await sheetText(p), /test-kiwi\.myshopify\.com/);
  await p.click('[data-sheet-no]');
  await p.waitForFunction(() => !document.querySelector('[data-sheet-ok]'));
  assert.deepEqual(await p.evaluate(() => window.posts), []);
  assert.equal(await p.evaluate(() => window.confirms), 0);
});

await browser.close();
server.close();
await T.finish();
