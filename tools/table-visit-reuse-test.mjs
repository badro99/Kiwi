#!/usr/bin/env node
import caisseTestSource from './caisse-test-source.cjs';
import { deadlineVmSource, deadlineVmContext } from './deadline-vm-source.mjs';
/* tools/table-visit-reuse-test.mjs — une nouvelle tablée ne doit jamais
 * hériter de la visite réglée de la précédente.
 *
 * Pasta Corner, table 6, bon #86 : le bon est parti en cuisine, puis la table
 * a disparu de la caisse et le bon n'apparaissait plus nulle part comme dû.
 * La fermeture de la tablée précédente n'avait pas encore atteint le serveur ;
 * le premier bon de la tablée suivante rejoignait donc CETTE visite, et le
 * règlement rejoué de l'ancienne tablée le soldait puis vidait la table.
 *
 * Banc : les VRAIES fonctions (functions/api/order/queue.js) sur SQLite avec un
 * vrai cookie de caisse, le VRAI assets/kitchen-relay.js, et les fonctions
 * livrées de kiwi-caisse.html dans une VM. Données synthétiques uniquement.
 *
 *   node tools/table-visit-reuse-test.mjs
 */
import assert from 'node:assert/strict';
import vm from 'node:vm';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { tillToken, TILL_COOKIE } from '../functions/auth/_lib.js';
import * as queue from '../functions/api/order/queue.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const source = caisseTestSource(fs.readFileSync(path.join(ROOT, 'kiwi-caisse.html'), 'utf8'))
  + '\n' + fs.readFileSync(path.join(ROOT, 'assets/caisse/paid-stay.js'), 'utf8');   // sans lui, dropClosedVisitLines ne tournait pas ici et le banc restait vert
const relaySource = fs.readFileSync(path.join(ROOT, 'assets/kitchen-relay.js'), 'utf8');
function fn(name, indent = 4) {
  const start = source.search(new RegExp(`^ {${indent}}(?:async )?function ${name}\\(`, 'm'));
  assert.ok(start >= 0, `function ${name} exists`);
  const rest = source.slice(start);
  const end = rest.search(new RegExp(`^ {${indent}}}`, 'm'));
  return rest.slice(0, end + indent + 1);
}
const bridgeStart = source.indexOf('    window.KiwiCaisseKitchen = {');
assert.ok(bridgeStart > 0, 'KiwiCaisseKitchen bridge exists');
const bridgeSource = source.slice(bridgeStart, source.indexOf('\n    };', bridgeStart) + 7);
const noop = () => {};
const MERCHANT = 'visit-reuse-fixture', SECRET = 'synthetic-visit-reuse-only';

let failures = 0, passes = 0;
function check(label, condition, detail) {
  if (condition) { passes++; console.log(`  ✓ ${label}`); return; }
  failures++; console.log(`  ✗ ${label}${detail ? '\n      ' + JSON.stringify(detail) : ''}`);
}

async function setup() {
  const db = new DatabaseSync(':memory:');
  db.exec(fs.readFileSync(path.join(ROOT, 'schema.sql'), 'utf8'));
  const now = Date.now();
  db.prepare('INSERT INTO store_docs (merchant, feature, data, rev, updated_ts) VALUES (?, ?, ?, 1, ?)')
    .run(MERCHANT, 'floorplan', JSON.stringify({ tables: ['5', '6', '7'].map(num => ({ id: 'T' + num, num })) }), now);
  db.prepare('INSERT INTO merchant_config (merchant, features, updated_ts) VALUES (?, ?, ?)').run(MERCHANT, '{"orderpro":true}', now);
  const DB = {
    prepare(sql) { let args = []; return {
      bind(...v) { args = v.map(x => x === undefined ? null : x); return this; },
      first() { return db.prepare(sql).get(...args) || null; },
      all() { return { results: db.prepare(sql).all(...args) }; },
      run() { return { success: true, meta: { changes: db.prepare(sql).run(...args).changes } }; } }; },
    async batch(st) { db.exec('BEGIN IMMEDIATE'); try { const r = []; for (const s of st) r.push(await s.run()); db.exec('COMMIT'); return r; } catch (e) { db.exec('ROLLBACK'); throw e; } },
  };
  const env = { DB, AUTH_SECRET: SECRET };
  const cookie = `${TILL_COOKIE}=${await tillToken(SECRET, MERCHANT)}`;
  const api = (url, init = {}) => {
    const request = new Request('https://k.invalid' + url, { ...init, headers: { ...(init.headers || {}), Cookie: cookie } });
    return (init.method === 'POST' ? queue.onRequestPost : queue.onRequestGet)({ env, request, waitUntil: noop });
  };
  const post = async body => (await api('/api/order/queue', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })).json();
  const get = async () => (await api(`/api/order/queue?merchant=${MERCHANT}&since=0`)).json();

  const store = new Map([['kiwiLiveMerchant', MERCHANT], ['kiwiPaired', '1']]);
  const events = [];
  const node = () => ({ style: {}, dataset: {}, classList: { add: noop, remove: noop, contains: () => false, toggle: noop }, querySelector: () => null, setAttribute: noop });
  const c = {
    console, Date, Map, Set, Promise, Object, Number, String, Array, JSON, Math, Uint8Array, crypto, setInterval, clearInterval,
    IS_DEMO: false, tables: {}, tableOrders: {}, orders: {}, servers: {},
    phoneSeats: new Map(), phoneMovedVisits: new Map(), phonePending: new Map(), tableClosedAt: {}, tableSplits: new Map(), journal: [],
    opTickets: new Map(), opUnmatchedTables: new Set(), kdsOrders: [], kdsOrderSeq: 85, recoveredPaidVisits: new Set(),
    expiredOrders: [], dismissedExpiredIds: new Set(), vrapEditingNum: null, mode: 'salle', selectedId: null, cart: [], vrapView: 'board',
    document: { body: node(), dispatchEvent: e => events.push(e), getElementById: node, querySelector: () => null },
    CustomEvent: class { constructor(type, init) { this.type = type; this.detail = init.detail; } },
    localStorage: { getItem: k => store.has(k) ? store.get(k) : null, setItem: (k, v) => store.set(k, String(v)), removeItem: k => store.delete(k) },
    fetch: (url, init) => api(url, init),
    navigator: {}, $: node, $$: () => [], lucide: { createIcons: noop }, kdsEl: node(),
    toast: m => { c.said = m; }, currentMerchantSlug: () => MERCHANT,
    refreshTableNode: noop, renderRightPanel: noop, renderOrderPanel: noop, renderVrapBoard: noop, renderRealGrid: noop,
    renderSalle: noop, persistShift: noop, publishServiceFloor: noop, updateKdsCount: noop, printKitchenTickets: noop,
    closeRightPanel: () => { c.selectedId = null; }, renderMenu: noop,
    backToSalle: keep => { c.mode = 'salle'; c.selectedId = keep || null; },
    storeIsReal: () => true, menuLineFind: () => null, optVisuals: () => [], kitchenNote: l => (l.note || ''), courseMenuOn: () => false,
    kdsStations: () => [], kdsStationFor: () => 'kitchen', kdsStationForName: () => 'kitchen', reconcileReceiptOrderNumber: noop,
    serverNameFor: () => '', kdsPaint: noop, retireRejectedKitchenTicket: noop, rememberArchivedTakeaway: noop,
    archivedTakeawaySet: () => new Set(), newLineUid: () => 'uid-' + Math.random().toString(36).slice(2),
    lineLabel: l => l.name, discountAmountFor: () => 0, tooLongForKitchen: noop,
  };
  Object.assign(c, { cashAmountOverride: null, ctrfFromId: null, ctrfSelectedToId: null, menu: [], menuItems: [], vrapDiscount: null });
  c.window = c; c.addEventListener = noop; c.setTimeout = setTimeout;
  c.KiwiOrderInbox = { orders: () => ({}) };
  deadlineVmContext(c);
  vm.createContext(c);
  vm.runInContext(caisseTestSource.withSettlement(relaySource), c);
  const names = ['tableKey', 'caisseTableId', 'phoneSessionOf', 'locallySettledVisit', 'settledVisitsFor', 'billBelongsToOtherVisit',
    'locallySettledOrder', 'paidReceiptForCurrentTable', 'tableSaleLabel', 'releasePhoneTable', 'resetTableTimer',
    'startTableTimer', 'tableSentCount', 'attachOrderProTable', 'opRepairFormulaParents', 'opIngest',
    'canRecoverCaisseTable', 'sameMap', 'staleQueuedServerTicket', 'ticketNo', 'orderServerInitials',
    'dropClosedVisitLines', 'healStrippedBill', 'currentTotal', 'generateOrder', 'applyCaisseMovedVisit', 'caisseMobilityIntent', 'confirmCaisseTransfer',
    'kitchenItemsFromLines', 'relayLinesFromCaisse', 'relayToKitchen', 'lineHeld', 'sendTableToKitchen'];
  vm.runInContext(deadlineVmSource(caisseTestSource.withSettlement(names.map(n => fn(n)).join('\n') + '\n' + caisseTestSource.declarations('opTell', 'sayUntold', 'opUntell', 'tellUntold') + '\n' + bridgeSource)), c);

  /* Same mapping as assets/orderpro-inbox.js pull() + bridge(). */
  const inbox = { orders: {} };
  const poll = async snapshot => {
    const j = snapshot || await get();
    (j.orders || []).forEach(o => { inbox.orders[o.id] = o; });
    c.KiwiCaisseKitchen.ingest(j.orders || [], Object.values(inbox.orders), j.sessions || [], j.closedSessions || [], j.expired || []);
  };
  /* The inbox's close request, replayed as orderpro-inbox.js sends it. */
  const replayReleases = async () => {
    for (const e of events.splice(0)) {
      if (e.type === 'kiwi-table-released' && e.detail.session) {
        await post({ merchant: MERCHANT, closeSession: e.detail.session, closedBy: e.detail.why || 'settle' });
      }
    }
  };
  const partyA = async ({ closeReachesServer }) => {
    c.tables['6'] = { status: 'ka-yaklo', covers: 2 };
    c.tableOrders['6'] = [{ id: 'coke', name: 'Coca-Cola', qty: 1, price: 15 }];
    await c.sendTableToKitchen('6').canonicalNumberPromise;
    await poll();
    const visit = c.phoneSessionOf('6');
    assert.ok(visit, 'party A has a server visit');
    // markPaid(): durable local receipt, table freed, close request sent.
    c.journal.push({ id: 'sale-a', table: '6', session: visit, ref: 'Table 6 #1', amount: 15, visitClosed: true });
    c.tables['6'] = { status: 'khawya', covers: 0 };
    delete c.tableOrders['6'];
    c.releasePhoneTable('6', 'settle', true);
    if (closeReachesServer) await replayReleases(); else events.length = 0;
    return visit;
  };
  const partyB = () => {
    c.mode = 'order'; c.selectedId = '6';
    c.tables['6'] = { status: 'ka-yaklo', covers: 2 };
    c.tableOrders['6'] = [
      { id: 'pap', name: 'Pappardelle aux champignons', qty: 1, price: 79 },
      { id: 'agn', name: 'Agnollotti del Pin', qty: 1, price: 89 },
      { id: 'coke', name: 'Coca-Cola', qty: 2, price: 15 },
    ];
    c.backToSalle('6');            // validateOrder() leaves the order screen first
    return c.sendTableToKitchen('6');
  };
  const bill = () => ({ status: c.tables['6']?.status, lines: (c.tableOrders['6'] || []).length });
  const orderB = id => db.prepare('SELECT number, session_id, paid_ts IS NOT NULL AS paid FROM orders WHERE id = ?').get(id);
  return { c, db, poll, get, replayReleases, partyA, partyB, bill, orderB };
}

console.log('■ table 6 · the previous visit never reached the server (Pasta Corner #86)');
{
  const h = await setup();
  const visitA = await h.partyA({ closeReachesServer: false });
  h.c.tableClosedAt['6'] = Date.now() - 5 * 60000;
  const b = h.partyB(); await b.canonicalNumberPromise;
  const created = h.orderB(b.opId);
  check('the new party gets its own visit, not the unsettled previous one',
    created && created.session_id && created.session_id !== visitA, { created, visitA });
  await h.poll(); await h.replayReleases(); await h.poll(); await h.poll();
  check('the bill survives the previous party\'s replayed settlement', h.bill().lines === 3 && h.bill().status === 'ka-yaklo', h.bill());
  check('the new ticket stays payable (not settled with the previous party\'s money)', h.orderB(b.opId)?.paid === 0, h.orderB(b.opId));
  const oldOrders = h.db.prepare("SELECT COUNT(*) AS n FROM orders WHERE session_id = ? AND paid_ts IS NULL").get(visitA).n;
  check('the previous party\'s own ticket is left for its own sale to settle', oldOrders === 1, { oldOrders });
}

console.log('■ table 6 · new party sent within a minute of the previous one leaving');
{
  const h = await setup();
  await h.partyA({ closeReachesServer: true });
  h.c.tableClosedAt['6'] = Date.now() - 20000;     // left 20 s ago, inside the one-minute window
  await new Promise(r => setTimeout(r, 5));
  const b = h.partyB(); await b.canonicalNumberPromise;
  await h.poll(); const first = h.bill(); await h.poll();
  check('the previous visit\'s closure does not clear the new bill', first.lines === 3 && h.bill().lines === 3, { first, second: h.bill() });
}

console.log('■ table 6 · a poll read before "Envoyer en cuisine" lands after it');
{
  const h = await setup();
  await h.partyA({ closeReachesServer: true });
  h.c.tableClosedAt['6'] = Date.now() - 5 * 60000;
  const stale = await h.get();
  const b = h.partyB();
  await h.poll(stale); const crossed = h.bill();
  await b.canonicalNumberPromise; await h.poll();
  check('the in-flight poll does not clear the bill being sent', crossed.lines === 3 && h.bill().lines === 3, { crossed, after: h.bill() });
}

console.log('■ table 9 · the first relay of the new party stalls past two minutes (Pasta Corner #0163)');
{
  const h = await setup();
  await h.partyA({ closeReachesServer: true });
  h.c.tableClosedAt['6'] = Date.now() - 5 * 60000;
  const realFetch = h.c.fetch;
  h.c.fetch = (url, init = {}) => (init.method === 'POST' && String(init.body || '').includes('"create"'))
    ? Promise.reject(new TypeError('network stalled')) : realFetch(url, init);
  const b = h.partyB();
  const relayed = await b.canonicalNumberPromise;
  check('the stalled send joins the retry queue instead of vanishing',
    relayed && relayed.queued === true && String(h.c.localStorage.getItem('kiwiKitchenQueue') || '').includes(b.opId), relayed);
  b.sentAt = new Date(Date.now() - 3 * 60000);   // the old guard expired after two minutes
  h.c.fetch = realFetch;
  await h.poll(); await h.poll();
  check('the earlier visit\'s closure does not erase a bill the server has not seen yet',
    h.bill().lines === 3 && h.bill().status === 'ka-yaklo', h.bill());
}

console.log('■ controls');
{
  const h = await setup();
  await h.partyA({ closeReachesServer: true });
  h.c.tableClosedAt['6'] = Date.now() - 5 * 60000;
  const b = h.partyB(); await b.canonicalNumberPromise;
  await h.poll(); await h.poll();
  check('an ordinary second party keeps its bill and payable ticket', h.bill().lines === 3 && h.orderB(b.opId)?.paid === 0, h.bill());
  // The new party's own visit, closed as settled, still frees the table.
  const visitB = h.c.phoneSessionOf('6');
  h.c.journal.push({ id: 'sale-b', table: '6', session: visitB, ref: 'Table 6 #2', amount: 198, visitClosed: true });
  h.c.releasePhoneTable('6', 'settle', true); await h.replayReleases();
  h.c.tables['6'] = { status: 'ka-yaklo', covers: 2, timerSession: visitB };
  h.c.tableClosedAt['6'] = Date.now() - 5 * 60000;
  await h.poll();
  check('closing the bill\'s own visit still clears the table', h.bill().status === 'khawya' && h.bill().lines === 0, h.bill());
  check('and settles the ticket of that visit', h.orderB(b.opId)?.paid === 1, h.orderB(b.opId));
}

/* ── Browse, table 6, 18 déc. 2026 ─────────────────────────────────────────
 * L'iPad s'était rechargé : les numéros de ligne repartaient de ln1. L'addition
 * de 156 MAD portait ceux de deux notes payées le matin sur la même table, et
 * le sondage les en retirait. Restait « Sans Boisson » à 0 MAD, qui bloquait la
 * réparation ; la ressaisie disparaissait de même. */
const L = (n, name, price, extra) => ({ uid: 'ln' + n, id: name.toLowerCase().replace(/\W/g, '-'), name, qty: 1, price, ...extra });
async function paidParty(h, table, lines, saleId) {
  h.c.tables[table] = { status: 'ka-yaklo', covers: 2 };
  h.c.tableOrders[table] = lines;
  await h.c.sendTableToKitchen(table).canonicalNumberPromise;
  await h.poll();
  const visit = h.c.phoneSessionOf(table);
  h.c.journal.push({ id: saleId, table, session: visit, ref: 'Table ' + table + ' ' + saleId, amount: 100, visitClosed: true });
  h.c.kdsOrders.forEach(o => { if (String(o.session || '') === visit) o.paid = true; });
  h.c.tables[table] = { status: 'khawya', covers: 0 };
  delete h.c.tableOrders[table];
  h.c.releasePhoneTable(table, 'settle', true);
  await h.replayReleases(); await h.poll();
  h.c.tableClosedAt[table] = Date.now() - 60000 * 5;
  return visit;
}
const due = (h, table) => { h.c.mode = 'salle'; h.c.selectedId = table; return h.c.currentTotal(); };
const second = () => [L(4, 'Healthy', 78), L(5, 'Jus', 0), L(6, 'Pain', 0), L(7, 'Healthy', 78), L(8, 'Pain', 0), L(9, 'Sans Boisson', 0)];

console.log('■ table 6 · repeated line numbers after a reload (Browse, 18 Dec 2026)');
{
  const h = await setup();
  await paidParty(h, '6', [1, 2, 3, 4, 5, 6, 7].map(n => L(n, 'Petit dej ' + n, 20)), 'sale-226');
  await paidParty(h, '6', [L(8, 'Cafe', 20)], 'sale-227');
  h.c.tables['6'] = { status: 'ka-yaklo', covers: 2 };
  h.c.tableOrders['6'] = second();
  const b = h.c.sendTableToKitchen('6'); await b.canonicalNumberPromise;
  await h.poll(); await h.poll(); await h.poll();
  check('the 156 MAD bill stays whole', due(h, '6') === 156 && h.c.tableOrders['6'].length === 6, { due: due(h, '6'), lines: (h.c.tableOrders['6'] || []).map(l => l.uid + ' ' + l.name) });
  h.c.tableOrders['6'].push(L(1, 'Veggie', 89), L(2, 'Veggie', 89));
  await h.c.sendTableToKitchen('6').canonicalNumberPromise;
  await h.poll(); await h.poll();
  check('and what is added afterwards stays too', due(h, '6') === 334, { due: due(h, '6') });
}

console.log('■ a bill already stripped by the old version comes back by itself, once');
{
  const h = await setup();
  await paidParty(h, '6', [L(1, 'Cafe', 20)], 'sale-226');
  h.c.tables['6'] = { status: 'ka-yaklo', covers: 2 };
  h.c.tableOrders['6'] = second();
  await h.c.sendTableToKitchen('6').canonicalNumberPromise;
  await h.poll();
  h.c.tableOrders['6'] = h.c.tableOrders['6'].filter(l => l.uid === 'ln9');   // ce que l'ancienne version laissait
  check('the broken state is the one Browse saw: nothing to pay', due(h, '6') === 0);
  await h.poll(); await h.poll(); await h.poll();
  check('the till rebuilds the 156 MAD from the kitchen ticket, not twice', due(h, '6') === 156, { due: due(h, '6') });
}
{
  const h = await setup();
  h.c.tables['5'] = { status: 'ka-yaklo', covers: 1 };
  h.c.tableOrders['5'] = [L(1, 'Repas Staff', 0)];
  await h.c.sendTableToKitchen('5').canonicalNumberPromise;
  await h.poll(); await h.poll();
  check('a real 0 MAD meal is left alone', h.c.tableOrders['5'].length === 1 && !h.c.tableOrders['5'][0].orderProLine, h.c.tableOrders['5']);
}

console.log('■ items, then a move to a table already paid today, then payment');
for (const repeated of [false, true]) {
  const h = await setup();
  await paidParty(h, '6', [L(1, 'Cafe', 20), L(2, 'The', 15)], 'sale-x');
  await paidParty(h, '7', [L(3, 'Jus', 20)], 'sale-y');
  const base = repeated ? 1 : 500;
  h.c.tables['6'] = { status: 'ka-yaklo', covers: 2 };
  h.c.tableOrders['6'] = [L(base + 2, 'Tajine', 80), L(base + 3, 'Pizza', 60)];
  await h.c.sendTableToKitchen('6').canonicalNumberPromise;
  await h.poll();
  h.c.ctrfFromId = '6'; h.c.ctrfSelectedToId = '7'; h.c.selectedId = '6';
  h.c.openTable = id => { h.c.selectedId = id; };
  await h.c.confirmCaisseTransfer();
  await h.poll(); await h.poll();
  const tag = repeated ? ' (line numbers repeated)' : '';
  check('the moved bill is due on the new table' + tag, due(h, '7') === 140, { due: due(h, '7'), said: h.c.said });
  if (!h.c.tableOrders['7']) continue;
  h.c.tableOrders['7'].push(L(base + 600, 'Dessert', 30));
  await h.c.sendTableToKitchen('7').canonicalNumberPromise;
  await h.poll(); await h.poll();
  check('items added after the move join it' + tag, due(h, '7') === 170, { due: due(h, '7') });
  let error = '';
  try { vm.runInContext("tableSettlement().bill('7',{totalCents:17000,lines:[],payments:[]});tableSettlement().addPayment('7',{id:'sale-z',amountCents:17000});tableSettlement().settle('7')", h.c); } catch (e) { error = e.message; }
  check('and it can be paid' + tag, !error && h.c.tables['7'].status === 'khlass', { error });
}

console.log('■ an installed app that still reuses line numbers is protected by the server');
{
  const h = await setup();
  const visitA = await paidParty(h, '6', [L(4, 'Petit dej', 20), L(5, 'Cafe', 20)], 'sale-226');
  h.db.prepare('UPDATE table_sessions SET closed_ts = closed_ts - 5400000, opened_ts = opened_ts - 7200000 WHERE id = ?').run(visitA);
  h.c.tables['6'] = { status: 'ka-yaklo', covers: 2 };
  h.c.tableOrders['6'] = second();
  await h.c.sendTableToKitchen('6').canonicalNumberPromise;
  const told = (await h.get()).closedSessions.find(s => s.id === visitA);
  check('the old visit stays listed, but no longer clears lines', told && told.closed_by === 'empty', told);
  await h.poll(); await h.poll(); await h.poll();
  check('and the bill is whole on that till', due(h, '6') === 156, { due: due(h, '6') });
  const g = await setup();
  const recent = await paidParty(g, '6', [L(4, 'Petit dej', 20)], 'sale-9');
  g.c.tables['6'] = { status: 'ka-yaklo', covers: 2 };
  g.c.tableOrders['6'] = second();
  await g.c.sendTableToKitchen('6').canonicalNumberPromise;
  const fresh = (await g.get()).closedSessions.find(s => s.id === recent);
  check('a visit paid a moment ago keeps its real reason (the next party must not inherit it)', fresh && fresh.closed_by !== 'empty', fresh);
}

console.log('■ line numbers never restart');
{
  for (const f of ['assets/caisse-app.js', 'assets/serveur-app.js']) {
    const seed = /let lineSeq = ([^;]+);/.exec(fs.readFileSync(path.join(ROOT, f), 'utf8'))[1];
    const at = ms => vm.runInNewContext(seed, { Date: { now: () => ms }, Math });
    const a = at(1797589472000), b = at(1797589473000);
    check(f + ': a reload one second later starts past everything already given', Number.isSafeInteger(a) && b - a > 90000, { a, b });
  }
}

console.log(`\n${failures ? '✗' : '✓'} table visit reuse · ${passes} passed, ${failures} failed`);
process.exit(failures ? 1 : 0);
