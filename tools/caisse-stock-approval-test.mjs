#!/usr/bin/env node
/* Kiwi · une perte saisie à la caisse ne reste plus sur la tablette sans un mot
 * (tools/caisse-stock-approval-test.mjs)
 *
 * 1er décembre 2026. Une perte, une réception ou un ajustement saisi à la caisse
 * sans code responsable est refusé par le serveur : le stock central ne le
 * compte pas. assets/caisse/inventory.js ouvre maintenant le pavé du
 * responsable (requireManager, { kind:'inventory', movementIds }) et envoie la
 * capacité signée avec KiwiInventory.approveRefused ; pavé refermé ou refus,
 * un écran le dit et dit quoi faire (« À faire depuis le tableau de bord »).
 * Aucun code n'est lu ni comparé dans la caisse.
 *
 * Et une réception enregistrée hors de la page Stock (économat, KiwiProcurement)
 * avec « mettre à jour le coût » annonce le prix pour l'ARTICLE
 * (kiwi-article-cost), que la page Stock écrit comme sur ses propres réceptions.
 */
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
console.log('■ Caisse : mouvement de stock refusé, code responsable (tools/caisse-stock-approval-test.mjs)');
let pass = 0, fail = 0;
function ok(cond, name, detail) {
  if (cond) { pass++; console.log('  ✓ ' + name); }
  else { fail++; console.log('  ✗ ' + name + (detail ? ' · ' + detail : '')); }
}

const inv = read('assets/caisse/inventory.js');
const block = inv.slice(inv.indexOf('    const SKQ = {'), inv.indexOf('    /* ---- open / close + delegation ---- */'));
ok(block.length > 200, 'le bloc d\'autorisation est dans assets/caisse/inventory.js');
const code = block.replace(/\/\*[\s\S]*?\*\//g, '');
ok(!/pinCode|password|\/api\/pin|===\s*pin/i.test(code), 'aucun code n\'est lu ni comparé à la caisse');

function world(opts = {}) {
  const asked = [], toasts = [], listeners = {};
  let modal = '', refused = (opts.refused || []).slice();
  const box = { onclick: null };
  const env = {
    window: {
      addEventListener: (type, fn) => { (listeners[type] = listeners[type] || []).push(fn); },
      KiwiCaisseLang: { get: () => opts.lang || 'fr' },
      KiwiInventory: {
        refused: () => refused.slice(),
        approveRefused: async (proof, ids) => {
          env.sent = { proof, ids };
          if (proof !== 'signed') return { ok: false, reason: opts.netDown ? 'reseau' : 'reason-forbidden' };
          refused = refused.filter((r) => !ids.includes(r.id));
          return { ok: true, accepted: ids.length };
        },
      },
    },
    requireManager: (label, onApprove, ctx, o) => { asked.push({ label, ctx, o }); env.pad = { onApprove, o }; },
    stockItems: [{ id: 'tomate', name: 'Tomate', unit: 'kg' }],
    kdsEsc: (s) => String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])),
    openSkModal: (html) => { modal = html; },
    closeSkModal: () => { modal = ''; },
    $: () => box,
    toast: (m) => toasts.push(m),
    syncSharedStock: () => {}, renderStock: () => {},
    Map, Promise, String, Number,
  };
  if (opts.noPad) delete env.requireManager;
  vm.runInNewContext(block + '\n;this.api = { bindStockApproval, askStockApproval, skAwaitingApproval };', env);
  return { env, api: env.api, asked, toasts, listeners, box, modal: () => modal };
}
const loss = { id: 'loss-1', itemId: 'tomate', qty: -2, reason: 'loss', why: 'reason-forbidden', ts: 1 };
const conflict = { id: 'dup-1', itemId: 'tomate', qty: 1, reason: 'manual', why: 'id-conflict', ts: 2 };
const flush = () => new Promise((r) => setTimeout(r, 0));

/* 1 · le refus annoncé par le registre ouvre le pavé, la capacité part avec les ids */
{
  const w = world({ refused: [loss, conflict] });
  w.api.bindStockApproval(); w.api.bindStockApproval();
  ok((w.listeners['kiwi-inventory-refused'] || []).length === 1, 'un seul écouteur, même ouvert deux fois');
  w.listeners['kiwi-inventory-refused'][0]({ detail: { ids: ['loss-1'], why: 'reason-forbidden' } });
  ok(w.asked.length === 1 && w.asked[0].label === 'Valider un mouvement de stock', 'le pavé du responsable s\'ouvre', JSON.stringify(w.asked));
  ok(w.asked[0].ctx.kind === 'inventory' && w.asked[0].ctx.movementIds.join() === 'loss-1', 'la vérification serveur porte sur CES mouvements (le conflit d\'id n\'y est pas)');
  ok(w.asked[0].o.needsServer === true && typeof w.asked[0].o.onCancel === 'function', 'hors ligne, aucun code n\'est accepté ; la fermeture est entendue');
  w.listeners['kiwi-inventory-refused'][0]({ detail: { ids: ['loss-1'], why: 'reason-forbidden' } });
  ok(w.asked.length === 1, 'un deuxième refus pendant que le pavé est ouvert n\'en ouvre pas un autre');
  w.env.pad.onApprove({ id: 'm1', name: 'Salma', approval: 'signed' });
  await flush();
  ok(w.env.sent && w.env.sent.proof === 'signed' && w.env.sent.ids.join() === 'loss-1', 'la capacité signée part avec les ids', JSON.stringify(w.env.sent));
  ok(w.toasts.includes('Mouvement de stock validé') && w.modal() === '', 'validé : un mot, pas d\'écran bloquant');
}

/* 2 · pavé refermé : un écran clair, avec le geste pour recommencer */
{
  const w = world({ refused: [loss] });
  w.api.askStockApproval();
  w.env.pad.o.onCancel();
  const html = w.modal();
  ok(html.includes('Mouvement de stock non enregistré') && html.includes('À faire depuis le tableau de bord') && html.includes('Tomate') && html.includes('Perte'), 'pavé refermé : l\'écran dit ce qui n\'est pas compté et quoi faire', html.slice(0, 300));
  ok(!/—/.test(html) && !/italic/.test(html), 'ni tiret cadratin ni italique');
  ok(typeof w.box.onclick === 'function', 'un bouton rouvre le pavé');
  w.box.onclick();
  ok(w.asked.length === 2, 'le pavé se rouvre');
}

/* 3 · responsable en poste sans capacité de stock : le pavé, une fois ; refus serveur : l'écran */
{
  const w = world({ refused: [loss] });
  w.api.askStockApproval();
  w.env.pad.onApprove({ id: 'm1', name: 'Salma' });
  ok(w.asked.length === 2 && w.asked[1].o.noShift === true, 'sans capacité, le pavé s\'ouvre pour de bon (noShift)');
  w.env.pad.onApprove({ id: 'm1', name: 'Salma', approval: 'other' });
  await flush();
  ok(/Mouvement de stock non enregistré/.test(w.modal()) && w.asked.length === 2, 'capacité refusée par le serveur : l\'écran, pas de boucle');
  const down = world({ refused: [loss], netDown: true });
  down.api.askStockApproval(); down.env.pad.onApprove({ approval: 'x' }); await flush();
  ok(/Réseau indisponible/.test(down.modal()), 'réseau coupé : l\'écran le dit');
}

/* 4 · sans pavé (caisse non chargée) : jamais de silence ; en arabe : en arabe */
{
  const w = world({ refused: [loss], noPad: true });
  w.api.askStockApproval();
  ok(/Mouvement de stock non enregistré/.test(w.modal()), 'pas de pavé : l\'écran bloquant tout de suite');
  const ar = world({ refused: [loss], lang: 'ar' });
  ar.api.askStockApproval();
  ok(ar.asked[0].label === 'اعتماد حركة مخزون', 'le libellé suit la langue de la caisse');
  ok(/bindStockApproval\(\);\n\s+bindSharedStock\(\)/.test(inv) && /const waiting = skAwaitingApproval\(\); if \(waiting\.length\) showStockApprovalBlocked\(waiting\)/.test(inv), 'ouvrir le Stock branche l\'écoute et redit un refus resté en attente');
}

/* 5 · réception KiwiProcurement « mettre à jour le coût » : l'article suit */
{
  const events = [];
  class CustomEvent { constructor(type, init) { this.type = type; this.detail = init && init.detail; } }
  const mem = new Map();
  const window = {
    KiwiStore: { define: (f, o) => ({ get: () => mem.get(f) || o.blank(), update: (fn) => { const d = mem.get(f) || o.blank(); const n = fn(d); mem.set(f, n || d); return n || d; } }) },
    KiwiCost: { setItemCost: () => {} }, KiwiInventory: { add: () => ({}), locationId: () => 'principal' },
    dispatchEvent: (e) => events.push(e),
  };
  window.window = window;
  vm.runInNewContext(read('assets/procurement.js'), { window, CustomEvent, Date, Math, JSON, Map, Set, String, Number, Array, Object });
  const P = window.KiwiProcurement;
  P.receiveDirect({ supplierId: 'sup-1', lines: [{ itemId: 'farine', qty: 10, unitCost: 7.5 }, { itemId: 'sel', qty: 1, unitCost: 0 }] });
  const ev = events.find((e) => e.type === 'kiwi-article-cost');
  ok(ev && ev.detail.lines.length === 1 && ev.detail.lines[0].itemId === 'farine' && ev.detail.lines[0].cost === 7.5, 'la réception annonce le prix reçu pour l\'article', JSON.stringify(ev && ev.detail));
  events.length = 0;
  P.receiveDirect({ supplierId: 'sup-1', updateCosts: { farine: false }, lines: [{ itemId: 'farine', qty: 1, unitCost: 9 }] });
  ok(!events.some((e) => e.type === 'kiwi-article-cost'), 'case « mettre à jour le coût » décochée : rien');
  P.receiveDirect({ supplierId: 'sup-1', skipCosts: true, lines: [{ itemId: 'farine', qty: 1, unitCost: 9 }] });
  ok(!events.some((e) => e.type === 'kiwi-article-cost'), 'la page Stock applique ses propres coûts (skipCosts) : pas de double écriture');
  const stock = read('assets/stock.js');
  ok(/addEventListener\('kiwi-article-cost', \(e\) => \{ try \{ stEnsureOverlay\(\); stockState\.applyReceiptCosts\(stockScope,/.test(stock), 'la page Stock écrit l\'article avec la même règle que ses réceptions');
  ok(/applyReceiptCosts, stLegacyPostAll/.test(read('assets/stock/state.js')), 'state.js expose cette règle');
}

console.log(`\n${fail ? '✗' : '✓'} ${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
