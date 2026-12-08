#!/usr/bin/env node
/* Feuille « Sortie de caisse » · « Personnel et avances » et « Fournisseurs »
 * ouvrent la liste des personnes (assets/till-categories.js). Vrai Chromium,
 * vrais clics. Amira Cafe, 30 nov. 2026 : toucher Personnel donne la liste des
 * employés, le choix part avec la sortie pour être déduit à la paie ; même
 * chose pour un fournisseur, sur son relevé.
 *
 * Tenu ici : la liste arrive de /api/till-payees du magasin de la caisse ; le
 * choix écrit le motif lisible et l'identifiant à part ; « déjà ce mois » et
 * « avec celle-ci » suivent le montant tapé ; changer de catégorie efface le
 * choix ; la recherche filtre ; sans réseau ni copie, la feuille reste
 * utilisable (la catégorie seule part). */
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

const many = Array.from({ length: 9 }, (_, i) => ({ id: 'mem-x' + i, name: 'Extra ' + String.fromCharCode(65 + i), role: 'Plonge', monthCents: 0 }));
const payees = {
  ok: true, merchant: 'amira-test',
  staff: [{ id: 'mem-aya', name: 'Aya Idrissi', role: 'Cuisine', monthCents: 0 }, { id: 'mem-saad', name: 'Saad Bennani', role: 'Serveur', monthCents: 40000 }, ...many],
  suppliers: [{ id: 'sup-boucher', name: 'Boucherie Atlas' }, { id: 'sup-legumes', name: 'Primeur Souk' }],
};

const page = `<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<link rel="stylesheet" href="/assets/tokens.css">
<style>body{margin:0;padding:24px;background:var(--paper,#f7f5f0);font-family:var(--sans,system-ui)} .sheet{max-width:560px;margin:auto;background:var(--surface,#fbfaf7);border:1px solid #e4e1da;border-radius:20px;padding:20px}
.cm-reasons{display:flex;flex-wrap:wrap;gap:8px} label.amt{display:flex;flex-direction:column;gap:6px;font-size:12px;font-weight:600;margin-bottom:14px}
input{height:40px;border-radius:10px;border:1px solid #e4e1da;padding:0 12px;font:inherit}</style></head><body>
<div class="sheet"><label class="amt">Montant (MAD)<input id="cm-amount" inputmode="decimal"></label><div class="cm-reasons" id="cm-reasons"></div></div>
<script src="/assets/material-icons.js"></script>
<script>
  window.calls = []; window.fail = false;
  window.KiwiCashSessions = { status: () => ({ merchant: 'amira-test' }) };
  window.fetch = async (url) => {
    window.calls.push(String(url));
    await new Promise((r) => setTimeout(r, 60));
    if (window.fail) throw new TypeError('offline');
    if (String(url).startsWith('/api/till-payees?')) return new Response(JSON.stringify(${JSON.stringify(payees)}), { status: 200, headers: { 'content-type': 'application/json' } });
    return new Response('{}', { status: 404 });
  };
</script>
<script type="module">
  import { mountPicker } from '/assets/till-categories.js';
  window.mountIt = () => { window.picker = mountPicker(document.getElementById('cm-reasons'), { idPrefix: 'cm', amountInput: document.getElementById('cm-amount') }); };
  window.ready = true;
</script></body></html>`;

const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://x');
  if (url.pathname === '/') { res.writeHead(200, { 'content-type': 'text/html' }); res.end(page); return; }
  const rel = url.pathname.slice(1);
  if (rel.startsWith('assets/') && !rel.includes('..') && fs.existsSync(path.join(ROOT, rel))) {
    res.writeHead(200, { 'content-type': rel.endsWith('.css') ? 'text/css' : 'text/javascript' }); res.end(fs.readFileSync(path.join(ROOT, rel))); return;
  }
  res.writeHead(404); res.end();
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const port = server.address().port;
const browser = await puppeteer.launch({ executablePath: bin, headless: true, args: ['--no-sandbox'] });
const T = suite('till-payee-picker', { browser });

async function open(t, { fail = false } = {}) {
  const ctx = await browser.createBrowserContext();
  t.defer(() => ctx.close());
  const p = t.watch(await ctx.newPage());
  await p.setViewport({ width: 640, height: 900 });
  p.errors = [];
  p.on('pageerror', (e) => p.errors.push(e.message));
  await p.goto(`http://127.0.0.1:${port}/`, { waitUntil: 'networkidle0' });
  await p.waitForFunction(() => window.ready);
  await p.evaluate((f) => { window.fail = f; try { localStorage.clear(); } catch (_) {} window.mountIt(); }, fail);
  return p;
}
const read = (p) => p.evaluate(() => { const r = window.picker.read(); return { ok: r.ok, reason: r.reason, category: r.category, counterpartyActorId: r.counterpartyActorId || null }; });

await T.run('personnel · la liste de l’équipe, le choix part avec la sortie', async (t) => {
  const p = await open(t);
  await p.click('[data-till-cat="staff"]');
  await p.waitForSelector('[data-till-payee="mem-saad"]');
  assert.deepEqual(await p.evaluate(() => window.calls.map((u) => u.split('?')[0])), ['/api/till-payees']);
  assert.match(await p.evaluate(() => window.calls[0]), /merchant=amira-test/);
  assert.match(await p.$eval('[data-till-payee="mem-saad"]', (b) => b.innerText), /Saad Bennani\s+Déjà 400 MAD ce mois/);
  assert.match(await p.$eval('[data-till-payee="mem-aya"] .tc-av', (b) => b.innerText), /^AI$/);
  await p.click('[data-till-payee="mem-saad"]');
  await p.type('#cm-amount', '300');
  const sum = await p.$eval('[data-till-payee-sum]', (b) => b.innerText.replace(/\s+/g, ' '));
  assert.match(sum, /Avance · Saad Bennani/);
  assert.match(sum, /Déjà 400 MAD ce mois · 700 MAD avec celle-ci/);
  assert.deepEqual(await read(p), { ok: true, reason: 'Avance · Saad Bennani', category: 'staff', counterpartyActorId: 'staff:mem-saad' });
  await p.type('#cm-detail', 'transport');
  assert.equal((await read(p)).reason, 'Avance · Saad Bennani · transport');
  assert.equal(await p.$eval('[data-till-payee-panel]', (el) => el.classList.contains('tc-new')), false, 'a repaint does not replay the entrance');
  assert.equal(await p.$eval('[data-till-payee-panel]', (el) => getComputedStyle(el).opacity), '1');
  if (process.env.KIWI_PAYEE_SHOT) await p.screenshot({ path: process.env.KIWI_PAYEE_SHOT, fullPage: true });
  assert.deepEqual(p.errors, []);
});

await T.run('recherche · plus de huit noms, le champ filtre sans perdre le focus', async (t) => {
  const p = await open(t);
  await p.click('[data-till-cat="staff"]');
  await p.waitForSelector('[data-till-payee-find]');
  await p.type('[data-till-payee-find]', 'saa');
  assert.deepEqual(await p.$$eval('[data-till-payee]', (bs) => bs.map((b) => b.dataset.tillPayee)), ['mem-saad']);
  assert.equal(await p.evaluate(() => document.activeElement.matches('[data-till-payee-find]')), true);
});

await T.run('fournisseurs · la liste change, le choix précédent est effacé', async (t) => {
  const p = await open(t);
  await p.click('[data-till-cat="staff"]');
  await p.waitForSelector('[data-till-payee="mem-saad"]');
  await p.click('[data-till-payee="mem-saad"]');
  await p.click('[data-till-cat="supplier"]');
  await p.waitForSelector('[data-till-payee="sup-boucher"]');
  assert.equal(await p.$('[data-till-payee-sum]'), null, 'switching category clears the person');
  await p.click('[data-till-payee="sup-boucher"]');
  assert.match(await p.$eval('[data-till-payee-sum]', (b) => b.innerText), /Fournisseur · Boucherie Atlas/);
  assert.deepEqual(await read(p), { ok: true, reason: 'Fournisseur · Boucherie Atlas', category: 'supplier', counterpartyActorId: 'supplier:sup-boucher' });
  await p.click('[data-till-payee="sup-boucher"]');
  assert.deepEqual(await read(p), { ok: true, reason: 'Fournisseurs', category: 'supplier', counterpartyActorId: null }, 'a second tap lets go');
  await p.click('[data-till-cat="meat"]');
  assert.equal(await p.$('[data-till-payee-panel]'), null, 'other categories ask no one');
});

await T.run('pas dans la liste · le nom tapé part avec la sortie, réservé « _new »', async (t) => {
  const p = await open(t);
  await p.click('[data-till-cat="supplier"]');
  /* Attendre la liste, pas seulement le bouton : il est déjà là pendant le
     chargement, et le panneau chargé le remplace (poignée détachée sous charge). */
  await p.waitForSelector('[data-till-payee="sup-boucher"]');
  await p.click('[data-till-payee-new]');
  assert.equal(await p.evaluate(() => document.activeElement.matches('[data-till-payee-name]')), true, 'the name field takes the focus');
  const empty = await p.evaluate(() => { const r = window.picker.read(); return [r.ok, r.error]; });
  assert.deepEqual(empty, [false, 'needName'], 'no name, no sortie');
  await p.type('[data-till-payee-name]', 'Épicerie du Souk');
  assert.equal(await p.evaluate(() => document.activeElement.matches('[data-till-payee-name]')), true, 'typing keeps the focus');
  assert.match(await p.$eval('[data-till-payee-sum]', (b) => b.innerText), /Fournisseur · Épicerie du Souk[\s\S]*le patron pourra l’ajouter aux fournisseurs/);
  assert.deepEqual(await read(p), { ok: true, reason: 'Fournisseur · Épicerie du Souk', category: 'supplier', counterpartyActorId: 'supplier:_new' });
  if (process.env.KIWI_PAYEE_SHOT_NEW) await p.screenshot({ path: process.env.KIWI_PAYEE_SHOT_NEW, fullPage: true });
});

await T.run('feuille courte · « À qui ? » remonte sous les yeux au toucher', async (t) => {
  /* 1er déc. 2026 : sur l'écran de la caisse, la liste tombait sous le bas de
     la feuille, cachée ; le caissier ne voyait pas les noms. */
  const p = await open(t);
  await p.evaluate(() => { const s = document.querySelector('.sheet'); s.style.maxHeight = '420px'; s.style.overflow = 'auto'; s.scrollTop = 0; });
  await p.click('[data-till-cat="staff"]');
  await p.waitForSelector('[data-till-payee="mem-saad"]');
  await p.waitForFunction(() => {
    const s = document.querySelector('.sheet').getBoundingClientRect();
    const h = document.querySelector('[data-till-payee-panel] .tc-payee-head').getBoundingClientRect();
    return h.top >= s.top && h.bottom <= s.bottom;
  }, { timeout: 3000 });
  assert.ok(await p.$eval('.sheet', (s) => s.scrollTop > 0), 'the sheet scrolled to the names');
  assert.deepEqual(p.errors, []);
});

await T.run('hors ligne · sans liste, la feuille marche avec la catégorie seule', async (t) => {
  const p = await open(t, { fail: true });
  await p.click('[data-till-cat="staff"]');
  await p.waitForFunction(() => /indisponible/.test(document.querySelector('[data-till-payee-panel]')?.innerText || ''));
  assert.deepEqual(await read(p), { ok: true, reason: 'Personnel et avances', category: 'staff', counterpartyActorId: null });
  await p.click('[data-till-payee-new]');
  await p.type('[data-till-payee-name]', 'Karim');
  assert.deepEqual(await read(p), { ok: true, reason: 'Avance · Karim', category: 'staff', counterpartyActorId: 'staff:_new' }, 'offline, a typed name still goes');
  assert.deepEqual(p.errors, []);
});

await browser.close();
server.close();
await T.finish();
