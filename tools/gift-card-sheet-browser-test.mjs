#!/usr/bin/env node
/* Caisse boutique › Plus › « Carte cadeau » (assets/pos-boutique/gift-card.js).
 * Vrai Chromium, vrai module, vrais clics.
 *
 * Tenu ici :
 *   - vendue en espèces : le registre reçoit action « gift », le montant en
 *     centimes, le moyen et le nom ; la somme entre au tiroir par un mouvement
 *     « Carte cadeau CC-… » (catégorie gift-card), annoncé au rapprochement ;
 *   - le code s'affiche, et la carte s'imprime sur le bon d'avoir titré carte cadeau ;
 *   - payée par carte : le tiroir ne bouge pas ;
 *   - espèces sans caisse ouverte : refusé, rien ne part au registre ;
 *   - une réponse perdue se rejoue sous le même identifiant (pas deux cartes),
 *     un autre montant prend un nouvel identifiant ;
 *   - le responsable donne son accord, lié à cette carte et à ce montant ;
 *     annulé, rien ne part ;
 *   - hors bornes (5 MAD) : refusé avant le registre. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { suite } from './browser-trace.mjs';
const { partsOf } = createRequire(import.meta.url)('./stylesheet-source.cjs');   // a split stylesheet links all its parts

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let puppeteer;
try { puppeteer = createRequire(path.join(ROOT, 'app/package.json'))('puppeteer-core'); }
catch { console.log('○ skip: puppeteer-core unavailable — browser assertions not executed'); process.exit(process.env.CI ? 1 : 0); }
const bin = process.env.KIWI_CHROMIUM_BIN || process.env.CHROME_BIN || ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/chromium', '/usr/bin/google-chrome'].find(fs.existsSync);
if (!bin) { console.log('○ skip: Chromium unavailable — browser assertions not executed'); process.exit(process.env.CI ? 1 : 0); }

const page = `<!doctype html><html lang="fr"><head><meta charset="utf-8"><link rel="stylesheet" href="/assets/tokens.css">${partsOf('assets/caisse-shell.css').map((f) => `<link rel="stylesheet" href="/${f}">`).join('')}
<style>.modal-veil{display:none}.modal-veil.is-open{display:flex}</style></head>
<body>
<script type="module">
  import { bqGiftCardFor } from '/assets/pos-boutique/gift-card.js';
  const q = new URLSearchParams(location.search);
  window.calls = []; window.toasts = []; window.events = []; window.prints = []; window.fail = q.get('fail') === '1';
  window.shift = q.get('noshift') === '1' ? null : { openedAt: 1, float: 200, moves: [] };
  window.saved = 0;
  window.approvals = []; window.cancelApproval = q.get('cancel') === '1';
  window.requireManager = (label, go, action, opts) => { window.approvals.push({ label, action }); if (window.cancelApproval) { window.cancelApproval = false; opts.onCancel(); return; } go({ name: 'Responsable', approval: 'proof-' + action.refundId + '-' + action.amountCents }); };
  window.KiwiReceipt = { printVoucher: (v) => { window.prints.push(v); return Promise.resolve({ ok: true }); } };
  let n = 0;
  window.open = () => bqGiftCardFor({
    shift: () => window.shift, save: () => { window.saved++; }, real: () => true,
    emit: (kind, extra) => window.events.push({ kind, ...extra }), name: () => 'Nadia',
    fmt: (v) => Math.round(v) + ' MAD', toast: (m) => window.toasts.push(m),
    intent: (p) => p + ':req-' + (++n), refresh: () => {},
    request: async (body) => {
      window.calls.push(body);
      if (window.fail) { window.fail = false; const e = new Error('http-503'); e.code = 'http-503'; throw e; }
      return { ok: true, credit: { id: body.id, code: 'CC-ABCDEFGH2345', amountCents: body.amountCents, balanceCents: body.amountCents,
        customerName: body.customerName || 'Porteur du bon', expiresAt: Date.now() + 365 * 86400000, createdAt: Date.now() } };
    },
  });
  window.ready = true;
</script>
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
const T = suite('gift-card-sheet', { browser });

async function open(t, query = '') {
  const ctx = await browser.createBrowserContext(); t.defer(() => ctx.close());
  const p = t.watch(await ctx.newPage()); const errors = []; p.on('pageerror', (e) => errors.push(e.message));
  await p.goto('http://127.0.0.1:' + port + '/?' + query, { waitUntil: 'networkidle0' });
  await p.waitForFunction(() => window.ready);
  await p.evaluate(() => window.open());
  await p.waitForSelector('#bq-gift-card-sheet.is-open [data-gc-sell]', { visible: true });
  return { p, errors };
}
const state = (p) => p.evaluate(() => ({ approvals: window.approvals, calls: window.calls, toasts: window.toasts, events: window.events, prints: window.prints,
  moves: window.shift ? window.shift.moves : null, saved: window.saved, code: (document.querySelector('[data-gc-code]') || {}).textContent || '' }));

await T.run('espèces : une dette au registre, la somme entre au tiroir, le code s’affiche et s’imprime', async (t) => {
  const { p, errors } = await open(t);
  await p.click('[data-gc-preset="300"]');
  await p.type('#gc-holder', 'Pour Salma');
  await p.click('[data-gc-sell]');
  await p.waitForSelector('[data-gc-code]');
  let s = await state(p);
  assert.equal(s.calls.length, 1);
  assert.deepEqual([s.calls[0].action, s.calls[0].amountCents, s.calls[0].method, s.calls[0].customerName], ['gift', 30000, 'cash', 'Pour Salma']);
  assert.equal(s.code, 'CC-ABCDEFGH2345');
  assert.equal(s.approvals.length, 1, 'the manager approves once');
  assert.deepEqual([s.approvals[0].action.kind, s.approvals[0].action.originalSaleId, s.approvals[0].action.amountCents, s.approvals[0].action.refundMethod], ['refund', 'gift:' + s.calls[0].id, 30000, 'avoir']);
  assert.equal(s.calls[0].approval, 'proof-' + s.calls[0].id + '-30000', 'the approval travels with the sale');
  assert.equal(s.moves.length, 1, 'one cash-in move');
  assert.deepEqual([s.moves[0].type, s.moves[0].amount, s.moves[0].category, s.moves[0].by], ['in', 300, 'gift-card', 'Nadia']);
  assert.match(s.moves[0].reason, /Carte cadeau CC-ABCDEFGH2345/);
  assert.equal(s.saved, 1, 'the shift is saved');
  assert.deepEqual([s.events[0].kind, s.events[0].movementKind, s.events[0].movementAmountCents, s.events[0].movementCategory], ['movement', 'in', 30000, 'gift-card']);
  await p.click('[data-gc-print]');
  await p.waitForFunction(() => window.prints.length === 1);
  s = await state(p);
  assert.deepEqual([s.prints[0].gift, s.prints[0].code, s.prints[0].amount, s.prints[0].holderName], [true, 'CC-ABCDEFGH2345', 300, 'Pour Salma']);
  assert.deepEqual(errors, []);
});

await T.run('par carte : le tiroir ne bouge pas', async (t) => {
  const { p } = await open(t);
  await p.click('[data-gc-method="card"]');
  await p.click('[data-gc-sell]');
  await p.waitForSelector('[data-gc-code]');
  const s = await state(p);
  assert.deepEqual([s.calls[0].method, s.calls[0].amountCents], ['card', 20000]);
  assert.deepEqual([s.moves.length, s.events.length], [0, 0]);
});

await T.run('espèces sans caisse ouverte : refusé, rien ne part au registre', async (t) => {
  const { p } = await open(t, 'noshift=1');
  await p.click('[data-gc-sell]');
  const s = await state(p);
  assert.equal(s.calls.length, 0);
  assert.match(s.toasts.join(' | '), /Ouvrez la caisse/);
});

await T.run('réponse perdue : rejouée sous le même identifiant ; un autre montant en prend un nouveau', async (t) => {
  const { p } = await open(t, 'fail=1');
  await p.click('[data-gc-sell]');
  await p.waitForFunction(() => window.toasts.length > 0);
  await p.click('[data-gc-sell]');
  await p.waitForSelector('[data-gc-code]');
  let s = await state(p);
  assert.equal(s.calls.length, 2);
  assert.equal(s.calls[1].id, s.calls[0].id, 'the retry reuses the request id');
  assert.equal(s.moves.length, 1, 'the drawer counts the card once');
  assert.equal(s.approvals.length, 1, 'a retry does not ask the manager again');
  const second = await open(t, 'fail=1');
  await second.p.click('[data-gc-sell]');
  await second.p.waitForFunction(() => window.toasts.length > 0);
  await second.p.click('[data-gc-preset="500"]');
  await second.p.click('[data-gc-sell]');
  await second.p.waitForSelector('[data-gc-code]');
  s = await state(second.p);
  assert.notEqual(s.calls[1].id, s.calls[0].id, 'another amount is another request');
});

await T.run('le responsable annule : rien ne part, le code se redemande ensuite', async (t) => {
  const { p } = await open(t, 'cancel=1');
  await p.click('[data-gc-sell]');
  await p.waitForFunction(() => window.toasts.length > 0);
  let s = await state(p);
  assert.equal(s.calls.length, 0);
  assert.match(s.toasts.join(' | '), /annulé/);
  await p.click('[data-gc-sell]');
  await p.waitForSelector('[data-gc-code]');
  s = await state(p);
  assert.deepEqual([s.approvals.length, s.calls.length], [2, 1]);
});

await T.run('hors bornes : refusé avant le registre', async (t) => {
  const { p } = await open(t);
  await p.$eval('#gc-amount', (el) => { el.value = ''; });
  await p.type('#gc-amount', '5');
  await p.click('[data-gc-sell]');
  const s = await state(p);
  assert.equal(s.calls.length, 0);
  assert.match(s.toasts.join(' | '), /entre 10 et 20 000/);
});

await browser.close();
server.close();
await T.finish();
