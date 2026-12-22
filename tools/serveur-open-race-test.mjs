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
const src = serveurSource.functions(['ingestServiceOrders', 'ingestServiceEvents', 'reconcileCanonicalServiceBill', 'svShedReadLines', 'serviceTableId', 'serviceNorm', 'svStartTableVisit', 'svDropTableVisit', 'svSetTable', 'markDirty', 'svAddLine']);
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
/* The till cashed the previous party 5 s ago (server time); `skew` is how far the server clock runs ahead of the phone's. */
const paidAt = (c, skew = 0) => {
  c.__events = { ok: true, now: Date.now() + skew - 2000, states: { '1': { table: '1', status: 'khlass', covers: 4, ts: Date.now() + skew - 5000, source: 'caisse', syncVersion: 2 } }, events: [] };
  run(c, 'ingestServiceEvents(__events, Date.now() + 10);');
};
const seated = (lines) => { const c = phone(); c.tables['1'].status = 'ka-yaklo'; c.tables['1'].covers = 4; c.tableOrders['1'] = lines; return c; };
const ago = (ms) => Date.now() - ms;
for (const [skew, label] of [[0, ''], [180_000, ' (phone clock three minutes behind)']]) {
  const c = seated([{ uid: 'old', id: 'kefta', qty: 1, price: 68, sentQty: 1, typedAt: ago(60_000) },
    { uid: 'new', id: 'tajine', qty: 1, price: 73, sentQty: 0, typedAt: ago(1000) }]);
  paidAt(c, skew);
  ok(c.tableOrders['1'].length === 1 && c.tableOrders['1'][0].uid === 'new', 'the dishes typed after the payment stay, the paid party\'s go' + label);
  ok(c.tables['1'].status === 'ka-yaklo' && c.dirtyOrders.has('1'), 'and the table stays occupied with « Lancer » (not « Table réglée »)' + label);
}
for (const [skew, label] of [[0, ''], [-180_000, ' (phone clock three minutes ahead)']]) {
  const c = seated([{ uid: 'old', id: 'kefta', qty: 1, price: 68, sentQty: 1, typedAt: ago(60_000) },
    { uid: 'cafe', id: 'cafe', qty: 1, price: 14, sentQty: 0, typedAt: ago(20_000) }]);
  paidAt(c, skew);
  ok(c.tableOrders['1'].length === 0 && c.tables['1'].status === 'khlass', 'an abandoned line of the paid party does not reopen the table' + label);
}
{
  const c = seated([{ uid: 'cafe', id: 'cafe', qty: 1, price: 14, sentQty: 0, typedAt: ago(20_000) },
    { uid: 'new', id: 'tajine', qty: 1, price: 73, sentQty: 0, typedAt: ago(1000) }]);
  paidAt(c);
  ok(c.tableOrders['1'].map((l) => l.uid).join() === 'new', 'with both, only the next party\'s dish stays');
}
{
  const c = seated([{ uid: 'draft', id: 'cafe', qty: 1, price: 14, sentQty: 0 }]);
  paidAt(c);
  ok(c.tableOrders['1'].length === 0 && c.tables['1'].status === 'khlass', 'a line with no typing time (an old draft) goes with the paid party');
}
{
  const c = seated([{ uid: 'old', id: 'kefta', qty: 1, price: 68, sentQty: 1, typedAt: ago(60_000) }]);
  paidAt(c);
  ok(c.tables['1'].status === 'khlass' && c.tableOrders['1'].length === 0, 'with nothing typed, the paid table is « Réglée » and empty, as before');
}
{
  const c = phone();
  c.tables['1'].status = 'khlass'; c.tables['1'].paidAt = Date.now() - 2000;
  run(c, `svAddLine('1', { uid: 'new', id: 'eau', qty: 1, price: 10, sentQty: 0 });`);
  ok(Math.abs(c.tableOrders['1'][0].typedAt - Date.now()) < 1000, 'a dish added on the phone carries the time it was typed');
  run(c, `markDirty('1');`); c.timers.forEach((fn) => fn());
  ok(c.tables['1'].status === 'ka-yaklo' && c.published.at(-1).status === 'ka-yaklo', 'dishes typed on a « Réglée » table make it occupied, never published as paid');
}
console.log('\nNuit 18 : la caisse installe la tablée suivante, son « Réglée » de la tablée d\'avant arrive après');
{
  /* Table 7 : la caisse encaisse la tablée d'avant, installe la suivante et tape sa commande. Son instantané
     de salle, publié pour toute la salle, porte encore « Réglée » pour la table 7 une seconde après l'ouverture.
     Le téléphone, qui tenait déjà la commande de la nouvelle visite, la jetait : la file des commandes se lit
     depuis un curseur et ne la renvoie plus. « Encaisser » trouvait 0 MAD sur une table « Réglée ». */
  const c = phone();
  const opened = Date.now() - 5000;
  c.tables['1'].status = 'ka-yaklo';
  c.__queue = { ok: true, now: Date.now(), sessions: [{ id: 'visit-p4', mode: 'table', table: '1', opened_ts: opened, seen_ts: 1 }],
    orders: [{ id: 'o-p4', mode: 'table', table: '1', session: 'visit-p4', status: 'pending', total: 85, lines: [{ id: 'kefta', name: 'Kefta', qty: 1, price: 85 }] }] };
  run(c, 'ingestServiceOrders(__queue, Date.now());');
  ok(c.serviceCanonicalOrders.has('o-p4'), 'the phone holds the new party\'s order');
  c.__events = { ok: true, now: Date.now(), states: { '1': { table: '1', status: 'khlass', covers: 2, ts: opened + 1000, source: 'caisse', syncVersion: 2 } }, events: [] };
  run(c, 'ingestServiceEvents(__events, Date.now());');
  ok(c.serviceCanonicalOrders.has('o-p4'), 'a « Réglée » that lands after the open does not throw away the order of the visit still open');
  ok(c.tables['1'].status !== 'khlass', 'nor shows the new party as paid: ' + c.tables['1'].status);
  /* La caisse encaisse vraiment cette visite : la file la rend payée et la visite part ; le « Réglée » suivant compte. */
  c.__queue = { ok: true, now: Date.now(), sessions: [], orders: [{ ...c.__queue.orders[0], paid: true }] };
  run(c, 'ingestServiceOrders(__queue, Date.now());');
  c.__events = { ok: true, now: Date.now(), states: { '1': { table: '1', status: 'khlass', covers: 2, ts: Date.now(), source: 'caisse', syncVersion: 2 } }, events: [] };
  run(c, 'ingestServiceEvents(__events, Date.now());');
  ok(c.tables['1'].status === 'khlass' && !c.serviceCanonicalOrders.has('o-p4'), 'once the queue shows the visit paid and gone, « Réglée » applies');
}
console.log('\nRevue de fe9f49ad1 : un vrai « Réglée » de la visite en cours');
{
  const opened = Date.now() - 60000;
  const visit = { id: 'visit-p5', mode: 'table', table: '1', opened_ts: opened, seen_ts: 1 };
  const order = { id: 'o-p5', mode: 'table', table: '1', session: 'visit-p5', status: 'ready', total: 85, lines: [{ id: 'kefta', name: 'Kefta', qty: 1, price: 85 }] };
  const paidState = () => ({ ok: true, now: Date.now(), states: { '1': { table: '1', status: 'khlass', covers: 2, ts: Date.now(), source: 'employee', syncVersion: 4 } }, events: [] });
  /* Le flux marque la commande payée alors que sa visite figure encore dans la même lecture. */
  const c = phone();
  c.tables['1'].status = 'ka-yaklo';
  c.__queue = { ok: true, now: Date.now(), sessions: [visit], orders: [order] };
  run(c, 'ingestServiceOrders(__queue, Date.now());');
  c.__queue = { ok: true, now: Date.now(), sessions: [visit], orders: [{ ...order, paid: true }] };
  run(c, 'ingestServiceOrders(__queue, Date.now());');
  c.__events = paidState();
  run(c, 'ingestServiceEvents(__events, Date.now());');
  ok(c.tables['1'].status === 'khlass', 'a real « Réglée » of the current visit, with its order already paid in the feed, still shows « Réglée »');
  /* Une commande payée ou refusée restée dans la carte par un autre chemin ne retient pas la table non plus. */
  for (const left of [{ ...order, paid: true }, { ...order, status: 'rejected' }]) {
    const d = phone();
    d.tables['1'].status = 'ka-yaklo';
    d.__queue = { ok: true, now: Date.now(), sessions: [visit], orders: [] };
    run(d, 'ingestServiceOrders(__queue, Date.now());');
    d.serviceCanonicalOrders.set('o-p5', { ...left, table: '1' });
    d.__events = paidState();
    run(d, 'ingestServiceEvents(__events, Date.now());');
    ok(d.tables['1'].status === 'khlass', 'and a ' + (left.paid ? 'paid' : 'refused') + ' order still in the map does not hold the table open');
  }
}
console.log(`✓ serveur-open-race : ${checks} contrôles`);
