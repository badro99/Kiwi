#!/usr/bin/env node
/* Tableau de bord · « Ajouter Karim ? » (assets/till-newcomers.js). Vrai
 * Chromium, vrais clics. Amira Cafe, 30 nov. 2026 : un employé ou un
 * fournisseur payé à la caisse sans être dans la liste ; le patron, en ouvrant
 * son tableau de bord, se voit proposer de l'ajouter.
 *
 * Tenu ici : une carte à la fois ; « Ajouter » un fournisseur crée la fiche
 * (POST adopt-supplier, même magasin) puis passe au suivant ; « Ajouter » un
 * employé ouvre « Nouveau membre » avec son nom ; « Non » tient au
 * rechargement ; rien hors d'une vraie session ; rien sur un refus.
 * Cette page est un décor : le formulaire lui-même se joue sur le vrai tableau
 * de bord dans tools/owner-team-browser-test.mjs. Un faux « add-member » d'ici
 * a caché pendant trois semaines que le bouton n'ouvrait rien (24 déc. 2026). */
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

const newcomers = [
  { kind: 'supplier', name: 'Épicerie du Souk', key: 'epicerie du souk', cents: 12000, count: 1, lastAt: 2 },
  { kind: 'staff', name: 'Karim Alaoui', key: 'karim alaoui', cents: 25000, count: 2, lastAt: 1 },
];
const page = `<!doctype html><html lang="fr"><head><meta charset="utf-8"><link rel="stylesheet" href="/assets/tokens.css"></head>
<body style="margin:0;min-height:100vh;background:var(--paper,#f7f5f0)">
<script>
  window.calls = []; window.toasts = []; window.real = true; window.httpStatus = 200;
  window.KiwiEnv = { isReal: () => window.real };
  window.KiwiVenue = { getVenue: () => 'v1' };
  window.KiwiStore = { slugFor: () => 'amira-test' };
  window.Kiwi = { toast: (m) => window.toasts.push(m), handlers: { 'kt-add-member': (_el, who) => { window.opened = who; } } };
  window.fetch = async (url, opts = {}) => {
    window.calls.push({ url: String(url), method: opts.method || 'GET', body: opts.body || null });
    const ok = (b, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { 'content-type': 'application/json' } });
    if (window.httpStatus !== 200) return ok({ error: "owner-required" }, window.httpStatus);
    if ((opts.method || 'GET') === 'POST') return ok({ ok: true, supplier: { id: 'sup-1', name: 'Épicerie du Souk' }, posted: 1 });
    return ok({ ok: true, newcomers: ${JSON.stringify(newcomers)} });
  };
</script>
<script src="/assets/material-icons.js"></script>
</body></html>`;

const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://x');
  if (url.pathname === '/') { res.writeHead(200, { 'content-type': 'text/html' }); res.end(page); return; }
  const rel = url.pathname.slice(1);
  if (rel.startsWith('assets/') && !rel.includes('..') && fs.existsSync(path.join(ROOT, rel))) { res.writeHead(200, { 'content-type': rel.endsWith('.css') ? 'text/css' : 'text/javascript' }); res.end(fs.readFileSync(path.join(ROOT, rel))); return; }
  res.writeHead(404); res.end();
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const port = server.address().port;
const browser = await puppeteer.launch({ executablePath: bin, headless: true, args: ['--no-sandbox'] });
const T = suite('till-newcomers', { browser });
const src = fs.readFileSync(path.join(ROOT, 'assets/till-newcomers.js'), 'utf8');

async function open(t, ctx, setup) {
  const p = t.watch(await ctx.newPage());
  await p.setViewport({ width: 1100, height: 760 });
  p.errors = [];
  p.on('pageerror', (e) => p.errors.push(e.message));
  await p.goto(`http://127.0.0.1:${port}/`, { waitUntil: 'networkidle0' });
  await p.evaluate(() => { window.__kiwiNewcomerDelay = 0; });
  if (setup) await p.evaluate(setup);
  await p.addScriptTag({ content: src });
  return p;
}

await T.run('ajouter · le fournisseur est créé, puis l’employé ouvre « Nouveau membre » avec son nom', async (t) => {
  const ctx = await browser.createBrowserContext();
  t.defer(() => ctx.close());
  const p = await open(t, ctx);
  await p.waitForSelector('[data-kw-newcomer="supplier:epicerie du souk"]');
  assert.match(await p.$eval('.kw-newcomer', (e) => e.innerText), /Épicerie du Souk a été payé 120 MAD à la caisse[\s\S]*L’ajouter à vos fournisseurs/);
  assert.equal(await p.$$eval('.kw-newcomer', (l) => l.length), 1, 'one card at a time');
  const calls = await p.evaluate(() => window.calls);
  assert.match(calls[0].url, /\/api\/till-payees\?merchant=amira-test&newcomers=1/);
  if (process.env.KIWI_NEWCOMER_SHOT) await p.screenshot({ path: process.env.KIWI_NEWCOMER_SHOT });
  await p.click('.kw-newcomer [data-nc="add"]');
  await p.waitForSelector('[data-kw-newcomer="staff:karim alaoui"]');
  const post = (await p.evaluate(() => window.calls)).find((c) => c.method === 'POST');
  assert.deepEqual(JSON.parse(post.body), { merchant: 'amira-test', action: 'adopt-supplier', name: 'Épicerie du Souk' });
  assert.match((await p.evaluate(() => window.toasts))[0], /Épicerie du Souk ajouté aux fournisseurs · 1 paiement/);
  assert.match(await p.$eval('.kw-newcomer', (e) => e.innerText), /Karim Alaoui a reçu 250 MAD à la caisse[\s\S]*2 fois/);
  await p.click('.kw-newcomer [data-nc="add"]');
  await p.waitForFunction(() => !!window.opened);
  assert.deepEqual(await p.evaluate(() => window.opened), { name: 'Karim Alaoui' }, 'the team form is opened with that name');
  assert.equal(await p.$('.kw-newcomer'), null);
  assert.deepEqual(p.errors, []);
});

await T.run('non · le refus tient au rechargement, sur cet appareil', async (t) => {
  const ctx = await browser.createBrowserContext();
  t.defer(() => ctx.close());
  const p = await open(t, ctx);
  await p.waitForSelector('.kw-newcomer');
  await p.click('.kw-newcomer [data-nc="no"]');
  await p.waitForSelector('[data-kw-newcomer="staff:karim alaoui"]');
  await p.click('.kw-newcomer [data-nc="later"]');
  const again = await open(t, ctx);
  await again.waitForFunction(() => window.calls.length === 1);
  await new Promise((r) => setTimeout(r, 200));
  assert.equal(await again.$('[data-kw-newcomer="supplier:epicerie du souk"]'), null, '« Non » holds');
});

await T.run('silence · ni hors d’une vraie session, ni sur un refus du serveur', async (t) => {
  const ctx = await browser.createBrowserContext();
  t.defer(() => ctx.close());
  const demo = await open(t, ctx, () => { window.real = false; });
  await new Promise((r) => setTimeout(r, 200));
  assert.deepEqual(await demo.evaluate(() => window.calls), [], 'the demo asks nothing');
  const refused = await open(t, ctx, () => { window.httpStatus = 403; });
  await refused.waitForFunction(() => window.calls.length === 1);
  await new Promise((r) => setTimeout(r, 200));
  assert.equal(await refused.$('.kw-newcomer'), null);
  assert.deepEqual(refused.errors, []);
});

await browser.close();
server.close();
await T.finish();
