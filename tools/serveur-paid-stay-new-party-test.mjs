#!/usr/bin/env node
/* Une table « Réglée » qui reçoit une nouvelle tablée (rework serveur, étape 11).
 *
 *   node tools/serveur-paid-stay-new-party-test.mjs
 *
 * Trouvé par la nuit simulée (tools/service-night.mjs --calm, 6 déc.) : la
 * table 2 est payée sur le téléphone et reste « Réglée » (tableStaysPaid). La
 * caisse installe aussitôt la tablée suivante et lance sa commande. Le
 * téléphone, lui, gardait l'instantané « réglée » de la visite PRÉCÉDENTE :
 *   · la table restait « Réglée · 0 mn » sur le plan ;
 *   · à chaque relecture des événements, l'instantané « réglée » vidait
 *     l'addition que la file venait de reconstruire (0 MAD) ;
 *   · « Encaisser » refusait (rien à payer) alors que la nouvelle tablée
 *     devait 90 MAD : la caisse a dû encaisser à la place du serveur.
 * L'instantané et l'ouverture de la visite sont datés par le même serveur :
 * un instantané qui ferme la table, plus ancien que la visite ouverte, parle
 * de la tablée d'avant. On exécute les vraies fonctions de sync.js. */
import assert from 'node:assert/strict';
import vm from 'node:vm';
import serveurSource from './serveur-source.cjs';

let checks = 0;
const ok = (cond, msg) => { assert.ok(cond, msg); checks++; console.log('  ✓ ' + msg); };

const src = serveurSource.functions(['ingestServiceOrders', 'ingestServiceEvents', 'reconcileCanonicalServiceBill', 'svShedReadLines', 'serviceTableId', 'serviceNorm']);
const T1 = Date.now() - 10 * 60_000;   // la tablée d'avant, réglée il y a dix minutes (heure du serveur ; plus de 12 h, l'instantané expire)

function phone(tables) {
  const c = vm.createContext({
    Object, Array, String, Number, Set, Map, Date, JSON, Math, Promise,
    window: {}, SV_DEMO: false, SERVICE_BILL_SYNC_VERSION: 2,
    tables, tableOrders: {}, shiftStart: null, catchUpDone: true,
    serviceCanonicalReady: false, serviceMineTables: new Set(), servicePausedTables: new Set(),
    serviceTableSessions: new Map(), serviceTableSessionRevisions: new Map(), serviceVisitCredit: new Map(),
    serviceReopenedBills: new Map(), serviceReopenedBillsAvailable: true,
    serviceOrderStatus: new Map(), serviceCanonicalOrders: new Map(), serviceStateVersion: new Map(),
    serviceBillAwaiting: new Map(), serviceEventSeen: new Set(), serviceEventSince: 0, serviceOrderSince: 0, serviceTableLocks: {},
    svRecoverAfterIngest() {}, svCourseAsk() {}, serviceOrderRef: (o) => '#' + o.id, isEmployeePaused: () => false,
    serviceNotify() {}, svWhenIdle() {}, renderAll() {}, svSlug: () => 'resto', svBrowseMode: () => false,
    toast() {}, pollServiceSync() {}, setTab() {}, openTableDetail() {},
  });
  vm.runInContext(src + '\n;globalThis.__imp = (u) => Promise.reject(new Error(u));', c);
  return c;
}
/* import() dynamique de ingestServiceOrders (open-table-follow) : sans objet ici. */
const run = (c, code) => vm.runInContext(code.replace(/import\(/g, '__imp('), c);
const total = (c, id) => (c.tableOrders[id] || []).reduce((s, l) => s + l.price * l.qty, 0);
const paidState = { '2': { table: '2', status: 'khlass', covers: 4, ts: T1, source: 'employee', syncVersion: 2 } };
const queue = (openedTs) => ({
  ok: true,
  sessions: [{ mode: 'table', table: '2', id: 'visit-new', opened_ts: openedTs, seen_ts: 7 }],
  orders: [{ id: 'o-90', mode: 'table', table: '2', status: 'pending', lines: [{ id: 'tajine', name: 'Tajine', unitPrice: 90, qty: 1 }] }],
});

/* 1. La caisse installe la tablée suivante après le paiement : la nouvelle visite gagne. */
{
  const c = phone({ '2': { status: 'khlass', covers: 4, seats: 4, elapsed: 0, paidAt: T1 } });
  c.__events = { ok: true, now: T1 + 1, states: paidState, events: [] };
  c.__queue = queue(T1 + 60_000);
  run(c, 'ingestServiceEvents(__events); ingestServiceOrders(__queue); ingestServiceEvents(__events); ingestServiceOrders(__queue); ingestServiceEvents(__events);');
  ok(c.tables['2'].status !== 'khlass', 'la table installée après le paiement ne reste pas « Réglée » (' + c.tables['2'].status + ')');
  ok(c.tables['2'].status === 'ka-yaklo', 'elle est « en cours », comme toute visite ouverte');
  ok(total(c, '2') === 90, 'l\'addition de la nouvelle tablée survit à la relecture des événements (' + total(c, '2') + ' MAD)');
  ok(c.serviceCanonicalOrders.has('o-90'), 'la commande de la file reste connue du téléphone');
}

/* 2. L'instantané « réglée » est PLUS RÉCENT que la visite : il la ferme, comme avant. */
{
  const c = phone({ '2': { status: 'ka-yaklo', covers: 4, seats: 4, elapsed: 3 } });
  c.__events = { ok: true, now: T1 + 1, states: paidState, events: [] };
  c.__queue = queue(T1 - 60_000);
  run(c, 'ingestServiceOrders(__queue); ingestServiceEvents(__events);');
  ok(c.tables['2'].status === 'khlass', 'une visite réglée après son ouverture reste « Réglée »');
  ok(total(c, '2') === 0, 'et son addition est soldée sur le téléphone');
}

/* 3. Une table libérée, puis rouverte par la caisse : la visite ouverte après gagne aussi. */
{
  const c = phone({ '2': { status: 'khawya', covers: 0, seats: 4, elapsed: 0 } });
  c.__events = { ok: true, now: T1 + 1, states: { '2': { ...paidState['2'], status: 'khawya', covers: 0 } }, events: [] };
  c.__queue = queue(T1 + 60_000);
  run(c, 'ingestServiceEvents(__events); ingestServiceOrders(__queue); ingestServiceEvents(__events);');
  ok(c.tables['2'].status === 'ka-yaklo' && total(c, '2') === 90, 'une table libérée puis rouverte affiche la nouvelle tablée et ses 90 MAD');
}

/* 4. Nuit simulée 6 (6 déc.) : la caisse règle la table 1 et installe la tablée suivante en cinq secondes.
      Le téléphone n'a jamais lu l'état « Réglée » ; la file d'un serveur ne renvoie que les commandes de la
      visite OUVERTE, jamais la commande payée de la visite close. La commande d'avant restait donc sur
      l'addition, et le téléphone a encaissé 427 MAD (245,50 déjà payés + 181,50). La file dit pourtant, à
      chaque sondage, quelles visites sont fermées (`closedSessions`). */
{
  const c = phone({ '2': { status: 'ka-yaklo', covers: 4, seats: 4, elapsed: 3 } });
  c.__q1 = { ok: true, now: T1, sessions: [{ mode: 'table', table: '2', id: 'visit-old', opened_ts: T1 - 60_000, seen_ts: 7 }],
    orders: [{ id: 'o-73', mode: 'table', table: '2', session: 'visit-old', status: 'accepted', lines: [{ id: 'pastilla', name: 'Pastilla', unitPrice: 245.5, qty: 1 }] }] };
  c.__q2 = { ok: true, now: T1 + 30_000, sessions: [{ mode: 'table', table: '2', id: 'visit-new', opened_ts: T1 + 20_000, seen_ts: 7 }],
    closedSessions: [{ id: 'visit-old', mode: 'table', table: '2', closed_ts: T1 + 15_000, closed_by: 'service-payment' }],
    orders: [{ id: 'o-82', mode: 'table', table: '2', session: 'visit-new', status: 'accepted', lines: [{ id: 'tajine', name: 'Tajine', unitPrice: 181.5, qty: 1 }] }] };
  run(c, 'ingestServiceOrders(__q1); ingestServiceOrders(__q2);');
  ok(total(c, '2') === 181.5, 'réglée à la caisse puis réinstallée aussitôt : la nouvelle tablée ne paie que sa commande (' + total(c, '2') + ' MAD)');
  ok(!c.serviceCanonicalOrders.has('o-73'), 'la commande de la visite close quitte le téléphone');
}

console.log(`✓ serveur-paid-stay-new-party-test : ${checks} contrôles`);
