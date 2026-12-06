#!/usr/bin/env node
/* Kiwi · le reçu automatique ne se croit pas imprimé quand le thermique a raté
 *
 * Pasta Corner, 6 déc. 2026 : le tiroir s'ouvre, « Réimprimer » et les bons
 * cuisine sortent, mais le reçu après encaissement ne sort pas. La file
 * durable (kitchen-print-queue.js) appelait KiwiReceipt.print(doc) ; quand
 * l'envoi au pont échouait, receipt.js se rabattait sur la boîte d'impression
 * du navigateur et rendait { ok:true, thermalFailed:true }. La file lisait
 * ok:true, rangeait le ticket comme imprimé et ne réessayait jamais.
 *
 * Désormais la file demande { thermalOnly:true } : un échec reste un échec
 * (la file réessaie, puis le range dans « Tickets non imprimés »), un envoi
 * incertain reste incertain, et aucune boîte système ne s'ouvre sur la caisse.
 * Un appel direct (sans thermalOnly) garde le repli navigateur d'avant. */
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const receiptSrc = fs.readFileSync(path.join(ROOT, 'assets/receipt.js'), 'utf8');
const escposSrc = fs.readFileSync(path.join(ROOT, 'assets/escpos.js'), 'utf8');
const queueSrc = fs.readFileSync(path.join(ROOT, 'assets/kitchen-print-queue.js'), 'utf8');
let pass = 0; const fail = [];
const ok = (label, cond, detail = '') => { if (cond) pass += 1; else fail.push(label + (detail ? ' · ' + detail : '')); };

function boot(printBytes, connected = true) {
  const state = { browser: 0, bytes: 0, events: [] };
  const KiwiPrinter = {
    isConnected: () => connected,
    printBytes(bytes) { state.bytes += 1; return printBytes(bytes); },
    browserPrintHTML() { state.browser += 1; return { ok: true, via: 'browser' }; },
  };
  const ctx = vm.createContext({
    window: { dispatchEvent: (e) => state.events.push(e.detail), KiwiPrinter },
    document: { getElementById: () => null, createElement: () => ({ style: {}, setAttribute() {}, appendChild() {} }), body: { appendChild() {} }, head: { appendChild() {} } },
    CustomEvent: class { constructor(t, o) { this.detail = o.detail; } },
    localStorage: { getItem: () => null, setItem() {}, removeItem() {} },
    console, Promise, setTimeout, clearTimeout, Math, Date, Number, String, Object, Array, JSON, RegExp, isFinite, parseFloat, parseInt, Intl, Error,
  });
  ctx.window.window = ctx.window;
  try { vm.runInContext(escposSrc, ctx); } catch (_) { /* KiwiEscPos is set before any DOM use */ }
  try { vm.runInContext(receiptSrc, ctx); } catch (_) { /* the IIFE may touch DOM late; KiwiReceipt is set first */ }
  const K = ctx.window.KiwiReceipt;
  /* A real receipt document, built by receipt.js itself (logo-free sample). */
  K.doc = K.sample();
  if (!K.escpos(K.doc, {})) throw new Error('ESC/POS encoder unavailable in the sandbox');
  return { K, state };
}

{
  const { K, state } = boot(() => Promise.resolve({ ok: false, reason: 'relay-offline' }));
  ok('receipt.js se charge dans le bac à sable', !!(K && K.print));
  const r = await K.print(K.doc, { thermalOnly: true });
  ok('thermalOnly · un envoi raté rend ok:false', r && r.ok === false, JSON.stringify(r));
  ok('thermalOnly · la raison du pont reste lisible', r && r.reason === 'relay-offline');
  ok('thermalOnly · aucune boîte d\'impression système ne s\'ouvre', state.browser === 0);
  ok('thermalOnly · l\'échec est annoncé (« Tickets non imprimés »)', state.events.length === 1 && state.events[0].ok === false);
}
{
  const { K, state } = boot(() => Promise.reject(new Error('bridge-offline')));
  const r = await K.print(K.doc, { thermalOnly: true });
  ok('thermalOnly · une exception du transport rend ok:false', r && r.ok === false && r.reason === 'bridge-offline', JSON.stringify(r));
  ok('thermalOnly · pas de repli navigateur sur exception', state.browser === 0);
}
{
  const { K, state } = boot(() => Promise.resolve({ ok: false, uncertain: true, reason: 'output-unknown-ack-timeout' }));
  const r = await K.print(K.doc, { thermalOnly: true });
  ok('thermalOnly · un envoi incertain reste incertain (pas de doublon automatique)', r && r.ok === false && r.uncertain === true, JSON.stringify(r));
  ok('thermalOnly · incertain sans boîte système', state.browser === 0);
}
{
  const { K, state } = boot(() => Promise.resolve({ ok: true, via: 'relay' }));
  const r = await K.print(K.doc, { thermalOnly: true });
  ok('thermalOnly · un envoi réussi reste réussi', r && r.ok === true && state.bytes === 1 && state.browser === 0);
}
{
  /* Appel direct d'un humain (duplicata) : le repli A4 d'avant reste. */
  const { K, state } = boot(() => Promise.resolve({ ok: false, reason: 'relay-offline' }));
  const r = await K.print(K.doc);
  ok('sans thermalOnly · le repli navigateur sort toujours', state.browser === 1);
  ok('sans thermalOnly · et dit que le thermique a raté', r && r.thermalFailed === true);
}
{
  /* Aucune imprimante thermique configurée : rien ne change. */
  const { K, state } = boot(() => Promise.resolve({ ok: true }), false);
  await K.print(K.doc, { thermalOnly: true });
  ok('sans imprimante thermique · le comportement d\'avant ne bouge pas', state.bytes === 0 && state.browser === 1);
}

ok('la file durable demande le thermique seul pour les reçus',
  /KiwiReceipt\.print\(job\.payload, \{ thermalOnly: true \}\)/.test(queueSrc));

if (fail.length) {
  console.error('✗ receipt-thermal-only · ' + fail.length + ' échec(s)');
  fail.forEach((f) => console.error('  ✗ ' + f));
  process.exit(1);
}
console.log('✓ receipt-thermal-only · ' + pass + ' vérifications');
