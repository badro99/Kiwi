#!/usr/bin/env node
/* Un téléphone qui ouvre une table pendant qu'une relecture est en route (rework serveur, nuit simulée 10).
 *
 *   node tools/serveur-open-race-test.mjs
 *
 * Nuit simulée 10 (7 déc.) : Yassine installe la table 1 juste après que la
 * tablée d'avant a payé, et choisit trois plats. La relecture de six secondes
 * était partie AVANT l'ouverture ; sa réponse arrivait APRÈS, avec
 * l'instantané « Libre » de la tablée d'avant, sans la visite neuve. La table
 * repassait « Libre » sous le panier, le pied de fiche n'avait plus de
 * « Lancer », et 300 ms plus tard le téléphone publiait lui-même « libre » au
 * serveur avec trois plats dedans. Une lecture partie avant l'ouverture ne
 * touche plus cette table ; une lecture partie après reste juge (la caisse a
 * pu libérer la table depuis). On exécute les vraies fonctions de sync.js et
 * orders.js. */
import assert from 'node:assert/strict';
import vm from 'node:vm';
import serveurSource from './serveur-source.cjs';

let checks = 0;
const ok = (cond, msg) => { assert.ok(cond, msg); checks++; console.log('  ✓ ' + msg); };
const src = serveurSource.functions(['ingestServiceOrders', 'ingestServiceEvents', 'reconcileCanonicalServiceBill', 'serviceTableId', 'serviceNorm', 'svStartTableVisit', 'svDropTableVisit', 'svSetTable', 'markDirty']);
const OLD = Date.now() - 60_000;   // the previous party left a minute ago (server time)

function phone() {
  const published = [], timers = [];
  const c = vm.createContext({
    Object, Array, String, Number, Set, Map, Date, JSON, Math, Promise, Infinity,
    window: {}, SV_DEMO: false, SERVICE_BILL_SYNC_VERSION: 2,
    tables: { '1': { status: 'khawya', covers: 0, seats: 4, elapsed: 0 } }, tableOrders: {}, shiftStart: null, catchUpDone: true,
    serviceCanonicalReady: false, serviceMineTables: new Set(), servicePausedTables: new Set(),
    serviceTableSessions: new Map(), serviceTableSessionRevisions: new Map(), serviceVisitCredit: new Map(),
    serviceReopenedBills: new Map(), serviceReopenedBillsAvailable: true, dirtyOrders: new Set(), tableSplits: new Map(), serviceDraftTimers: new Map(),
    serviceOrderStatus: new Map(), serviceCanonicalOrders: new Map(), serviceStateVersion: new Map(),
    serviceBillAwaiting: new Map(), serviceEventSeen: new Set(), serviceEventSince: 0, serviceOrderSince: 0, serviceTableLocks: {},
    svRecoverAfterIngest() {}, svCourseAsk() {}, serviceOrderRef: (o) => '#' + o.id, isEmployeePaused: () => false,
    serviceNotify() {}, svWhenIdle() {}, renderAll() {}, svSlug: () => 'resto', svBrowseMode: () => false,
    toast() {}, pollServiceSync() {}, setTab() {}, openTableDetail() {},
    clearTimeout() {}, setTimeout: (fn) => { timers.push(fn); return timers.length; },
    publishServiceTableState: (id, status) => { published.push({ id, status }); return Promise.resolve({ ok: true }); },
  });
  vm.runInContext(src + '\n;globalThis.__imp = (u) => Promise.reject(new Error(u));', c);
  c.published = published; c.timers = timers;
  return c;
}
const run = (c, code) => vm.runInContext(code.replace(/import\(/g, '__imp('), c);
const freeState = (ts) => ({ ok: true, now: ts + 1, states: { '1': { table: '1', status: 'khawya', covers: 0, ts, source: 'caisse', syncVersion: 2 } }, events: [] });

console.log('Une relecture partie avant l\'ouverture');
{
  const c = phone();
  const asked = Date.now() - 5;                 // the six-second read leaves
  c.tables['1'].status = 'ka-yaklo'; c.tables['1'].covers = 4;   // « Installer » (confirmNewTable → svSetTable)
  run(c, `svStartTableVisit('1', 'visit-new', 3, ${Date.now()});`);
  c.tableOrders['1'] = [{ uid: 'a', id: 'kefta', name: 'Kefta', qty: 1, price: 68, sentQty: 0 }];
  c.__events = freeState(OLD); c.__asked = asked;
  run(c, 'ingestServiceEvents(__events, __asked);');
  ok(c.tables['1'].status === 'ka-yaklo', 'its « Libre » of the previous party does not free the table');
  ok(c.tableOrders['1'].length === 1, 'and does not empty the basket');
  c.__queue = { ok: true, sessions: [], orders: [] };
  run(c, 'ingestServiceOrders(__queue, __asked);');
  ok(c.serviceTableSessions.get('1') === 'visit-new', 'its order queue, which predates the visit, does not drop it');
  ok(c.serviceTableSessionRevisions.get('1') === 3, 'nor its revision («  Lancer » needs both)');
  run(c, `markDirty('1');`); c.timers.forEach((fn) => fn());
  ok(c.published.at(-1) && c.published.at(-1).status === 'ka-yaklo', 'the basket publishes the table as occupied: ' + JSON.stringify(c.published.at(-1)));
}

console.log('\nUne relecture partie après');
{
  const c = phone();
  c.tables['1'].status = 'ka-yaklo';
  run(c, `svStartTableVisit('1', 'visit-new', 3, ${Date.now() - 1000});`);
  const asked = Date.now() + 5;                 // left after the open
  c.__events = freeState(Date.now()); c.__asked = asked;   // the till freed it since (server time after the open)
  run(c, 'ingestServiceEvents(__events, __asked);');
  ok(c.tables['1'].status === 'khawya', 'the till freeing the table since is still obeyed');
  c.__queue = { ok: true, sessions: [], orders: [] };
  run(c, 'ingestServiceOrders(__queue, __asked);');
  ok(!c.serviceTableSessions.has('1'), 'and a closed visit leaves the phone');
}

console.log('\nSans heure de départ (les autres appelants)');
{
  const c = phone();
  c.tables['1'].status = 'ka-yaklo';
  run(c, `svStartTableVisit('1', 'visit-new', 3, 0);`);
  c.__events = freeState(Date.now() + 1000);
  run(c, 'ingestServiceEvents(__events);');
  ok(c.tables['1'].status === 'khawya', 'a read with no start time is judged as before');
}

console.log('\nUne table libre qu\'on remplit');
{
  const c = phone();
  c.tableOrders['1'] = [{ uid: 'b', id: 'the', name: 'Thé', qty: 1, price: 14, sentQty: 0 }];
  run(c, `markDirty('1');`); c.timers.forEach((fn) => fn());
  ok(c.tables['1'].status === 'ka-yaklo' && c.published.at(-1).status === 'ka-yaklo', 'a basket on a « Libre » table makes it occupied, never published as free');
  const empty = phone();
  run(empty, `markDirty('1');`); empty.timers.forEach((fn) => fn());
  ok(empty.published.at(-1).status === 'khawya', 'an empty free table stays free');
}

console.log('\nNuit 15 : la tablée d\'avant réglée pendant que le serveur tape la suivante');
{
  const c = phone();
  c.tables['1'].status = 'ka-yaklo'; c.tables['1'].covers = 4;
  c.tableOrders['1'] = [{ uid: 'old', id: 'kefta', name: 'Kefta', qty: 1, price: 68, sentQty: 1 },
    { uid: 'new', id: 'tajine', name: 'Tajine', qty: 1, price: 73, sentQty: 0 }];
  c.__events = { ok: true, now: Date.now() + 1, states: { '1': { table: '1', status: 'khlass', covers: 4, ts: Date.now(), source: 'caisse', syncVersion: 2 } }, events: [] };
  run(c, 'ingestServiceEvents(__events, Date.now() + 10);');
  ok(c.tableOrders['1'].length === 1 && c.tableOrders['1'][0].uid === 'new', 'the dishes typed and never sent stay, the paid party\'s go');
  ok(c.tables['1'].status === 'ka-yaklo' && c.dirtyOrders.has('1'), 'and the table stays occupied with « Lancer » (not « Table réglée »)');
}
{
  const c = phone();
  c.tables['1'].status = 'ka-yaklo';
  c.tableOrders['1'] = [{ uid: 'old', id: 'kefta', name: 'Kefta', qty: 1, price: 68, sentQty: 1 }];
  c.__events = { ok: true, now: Date.now() + 1, states: { '1': { table: '1', status: 'khlass', covers: 4, ts: Date.now(), source: 'caisse', syncVersion: 2 } }, events: [] };
  run(c, 'ingestServiceEvents(__events, Date.now() + 10);');
  ok(c.tables['1'].status === 'khlass' && c.tableOrders['1'].length === 0, 'with nothing typed, the paid table is « Réglée » and empty, as before');
}
{
  const c = phone();
  c.tables['1'].status = 'khlass'; c.tables['1'].paidAt = Date.now() - 2000;
  c.tableOrders['1'] = [{ uid: 'new', id: 'eau', name: 'Eau', qty: 1, price: 10, sentQty: 0 }];
  run(c, `markDirty('1');`); c.timers.forEach((fn) => fn());
  ok(c.tables['1'].status === 'ka-yaklo' && c.published.at(-1).status === 'ka-yaklo', 'dishes typed on a « Réglée » table make it occupied, never published as paid');
}
console.log(`✓ serveur-open-race : ${checks} contrôles`);
