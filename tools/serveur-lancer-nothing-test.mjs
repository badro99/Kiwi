#!/usr/bin/env node
/* « Lancer » affiché alors que tout est déjà en cuisine (rework serveur, nuit simulée 13).
 *
 *   node tools/serveur-lancer-nothing-test.mjs
 *
 * Nuit simulée 13 (7 déc.) : la réponse d'un « Lancer » se perd, le lot reste
 * en attente sur le téléphone ; au retour du réseau, svDrainPendingBatches le
 * rejoue et la cuisine le reçoit. Mais le drapeau « non envoyée » de la table
 * restait levé : la fiche montrait toujours « Lancer la commande », et chaque
 * appui répondait « rien de nouveau à envoyer » sans jamais faire tomber le
 * bouton. Le rejeu fait maintenant tomber le drapeau quand plus rien n'attend,
 * et « Lancer » aussi quand il n'a rien trouvé à envoyer. On exécute la vraie
 * fonction de sync.js et la vraie svLinesSent d'orders.js. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import serveurSource from './serveur-source.cjs';

let checks = 0;
const ok = (cond, msg) => { assert.ok(cond, msg); checks++; console.log('  ✓ ' + msg); };
const src = serveurSource.functions(['svDrainPendingBatches', 'svLinesSent']);

function phone(lines, { active = '8' } = {}) {
  const store = new Map([['kiwi:service-pending-v1:resto:w_yassine:8', '{}']]);
  const c = vm.createContext({
    Object, Array, String, Number, Set, Map, Date, JSON, Math, Promise,
    SV_DEMO: false, SV_DRAFT_TTL: 6 * 3600e3, svDrainAt: 0, svDrainTimer: 0, currentUser: '',
    liveEmployeeState: { merchant: 'resto', staffId: 'w_yassine' }, svSlug: () => 'resto', svBrowseMode: () => false,
    localStorage: { get length() { return store.size; }, key: (i) => [...store.keys()][i] },
    svSendFlights: new Map(), svReadPending: () => ({ ref: 'sv-1', createdAt: Date.now() }),
    svSendOrder: (id) => { c.sent.push(id); lines.forEach((l) => { l.sentQty = l.qty; }); return Promise.resolve({ ok: true }); },
    tableOrders: { '8': lines }, dirtyOrders: new Set(['8']), activeTableId: active,
    renderTableDetail: () => { c.rendered++; }, toast: (m) => c.toasts.push(m), setTimeout: () => 1,
  });
  c.sent = []; c.toasts = []; c.rendered = 0;
  vm.runInContext(src, c);
  return c;
}
const settle = () => new Promise((r) => setTimeout(r, 0));

console.log('Un lot en attente rejoué au retour du réseau');
{
  const c = phone([{ uid: 'a', id: 'tajine', qty: 2, sentQty: 0 }]);
  vm.runInContext('svDrainPendingBatches();', c);
  await settle();
  ok(c.sent.join() === '8', 'the pending batch for table 8 is sent again');
  ok(!c.dirtyOrders.has('8'), 'once it is in the kitchen, the table is no longer marked unsent (no « Lancer » left)');
  ok(c.rendered === 1, 'the open table sheet is drawn again');
  ok(c.toasts.length === 1, 'the waiter is told it went');
}
{
  const lines = [{ uid: 'a', id: 'tajine', qty: 2, sentQty: 0 }];
  const c = phone(lines, { active: null });
  c.svSendOrder = (id) => { c.sent.push(id); lines[0].sentQty = 2; lines.push({ uid: 'b', id: 'the', qty: 1, sentQty: 0 }); return Promise.resolve({ ok: true }); };
  vm.runInContext('svDrainPendingBatches();', c);
  await settle();
  ok(c.dirtyOrders.has('8'), 'a line added while it travelled keeps the table marked unsent');
  ok(c.rendered === 0, 'a sheet that is not open is not redrawn');
}
{
  const c = phone([{ uid: 'a', id: 'tajine', qty: 1, sentQty: 1 }]);
  c.svSendOrder = (id) => { c.sent.push(id); return Promise.resolve({ ok: true, nothing: true, awaiting: 0 }); };
  vm.runInContext('svDrainPendingBatches();', c);
  await settle();
  ok(c.toasts.length === 0, 'a replay that sent nothing announces nothing');
}

console.log('« Lancer » qui ne trouve rien à envoyer');
{
  const app = fs.readFileSync(new URL('../assets/serveur-app.js', import.meta.url), 'utf8');
  const branch = /if \(res\.ok && res\.nothing\) \{([\s\S]*?)return;\s*\}/.exec(app);
  ok(!!branch, 'the « nothing to send » branch of « Lancer » exists');
  ok(/if \(!res\.awaiting\) svLinesSent\(sentId\);[\s\S]*renderTableDetail\(\)/.test(branch[1]),
    'when nothing awaits, it drops the unsent flag before drawing the sheet again');
}

console.log(`\n${checks} checks passed`);
