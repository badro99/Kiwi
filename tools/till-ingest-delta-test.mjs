// Ce que le serveur ajoute ou retire d'un bon déjà connu de la caisse (audit du 26 nov. 2026).
//
//  W2 · « + » du serveur sur un plat déjà envoyé : la quantité (ou une ligne
//       ajoutée) était facturée, mais le bon papier et le KDS de la caisse
//       restaient à l'ancienne quantité. Le plat n'était jamais cuisiné.
//  W3 · le dernier plat d'une commande annulé : la commande garde `lines: []`
//       et la caisse sortait avant de retirer ses lignes de l'addition.
// Rejoué sur le vrai code de assets/caisse-kitchen/orderpro-ingest.js et de
// assets/kitchen-table-void.js (le ticket déjà parti suit la file, 24 déc.).
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const src = ['assets/caisse/paid-stay.js', 'assets/caisse/discounts.js', 'assets/kitchen-table-void.js', 'assets/caisse-takeaway-more.js', 'assets/caisse-kitchen/orderpro-ingest.js']
  .map((f) => fs.readFileSync(path.join(ROOT, f), 'utf8')).join('\n');
let checks = 0;
const ok = (value, message, detail) => { assert.ok(value, message + (detail ? ' · ' + detail : '')); checks += 1; };

function harness() {
  const prints = [];
  const stubs = {
    tables: { 7: { status: 'khawya' } }, tableOrders: {}, orders: {}, servers: {}, selectedId: null, mode: 'salle', menuItems: [], menu: [],
    tableClosedAt: {}, phoneSeats: new Map([['7', { session: 'tsx-1', since: 1 }]]), phoneMovedVisits: new Map(),
    opTickets: new Map(), kdsOrders: [], kdsOrderSeq: 0, vrapEditingNum: null,
    tableKey: (v) => String(v).replace(/^T/, ''), caisseTableId: (v) => String(v),
    locallySettledVisit: () => false, locallySettledOrder: () => false, ticketNo: (o) => String(o.opNum),
    kitchenLines: (lines) => lines || [], menuLineFind: () => null, newLineUid: (() => { let n = 0; return () => 'loc-' + (++n); })(),
    tableSettlement: () => ({ project: (t, patch) => Object.assign(t, patch) }),
    archivedTakeawaySet: () => new Set(), kdsStations: () => [{ id: 'cuisine' }], kdsKitchenId: () => 'cuisine', kdsStationFor: () => 'cuisine',
    serverNameFor: () => '', kdsNowHM: () => '12:00', vrapHandoverTimestamp: () => null, vrapHandoverTime: () => null,
    printKitchenTickets: (t, items, opts = {}) => prints.push((opts.voided ? 'ANNULÉ ' : opts.head || '') + items.map((i) => `${i.q}x ${i.n}`).join(', ')),
    currentOrder: () => ({ replaceTable(id, arr) { stubs.tableOrders[id] = arr; return arr; }, patchLine(l, p, drop = []) { Object.assign(l, p); drop.forEach((k) => delete l[k]); }, append(lines, l) { lines.push(l); }, setEditing() {} }),
    tableSplits: new Map(), money: (x) => Math.round((Number(x) || 0) * 100) / 100, requireManager: (label, run) => run(), currentCashier: { id: 'mgr' }, phoneSessionOf: () => 'tsx-1', window: {}, globalThis: {},
    console, Map, Set, Date, Math, JSON, Object, Array, String, Number, Boolean,
  };
  const scope = new Proxy(stubs, { has: () => true, get: (t, k) => (k === Symbol.unscopables ? undefined : (k in t ? t[k] : () => undefined)), set: (t, k, v) => { t[k] = v; return true; } });
  const api = new Function('scope', `with (scope) {\n${src}\nreturn { opIngest, attachOrderProTable, toggleLineOffer }; }`)(scope);
  return { ...api, stubs, prints };
}
const now = Date.now();
const order = (lines, extra = {}) => ({ id: 'ord-abc123', number: 12, mode: 'table', table: '7', status: 'accepted', channel: 'kiwi', staff: true,
  session: 'tsx-1', server: 'Sara B', created_ts: now, updated_ts: now, total: lines.reduce((s, l) => s + l.qty * l.unitPrice, 0), lines, ...extra });
const tajine = (qty, uid = 'u1') => ({ uid, id: 'taj', name: 'Tajine', qty, unitPrice: 80 });
const kds = (h) => h.stubs.kdsOrders[0].items.filter((i) => i.q > 0).map((i) => `${i.q}x ${i.n}`).join(', ');

/* W2 · le « + » après acceptation ajoute une ligne (nouvel uid) */
{
  const h = harness();
  h.opIngest(order([tajine(1)]));
  ok(h.prints.length === 1 && h.prints[0] === '1x Tajine', 'the first ticket prints once', JSON.stringify(h.prints));
  h.opIngest(order([tajine(1)]));
  ok(h.prints.length === 1, 'the same poll again prints nothing', JSON.stringify(h.prints));
  h.opIngest(order([tajine(1), tajine(1, 'ln-9')]));
  ok(h.prints.length === 2 && h.prints[1] === 'EN PLUS · 1x Tajine', 'the added Tajine reaches the kitchen paper', JSON.stringify(h.prints));
  ok(kds(h) === '1x Tajine, 1x Tajine', 'and the till KDS card', kds(h));
  h.opIngest(order([tajine(1), tajine(1, 'ln-9')]));
  ok(h.prints.length === 2, 'a later poll does not print it twice', JSON.stringify(h.prints));
}
/* W2 · une quantité changée sur place n'imprime que l'écart */
{
  const h = harness();
  h.opIngest(order([tajine(1)]));
  h.opIngest(order([tajine(3)]));
  ok(h.prints.length === 2 && h.prints[1] === 'EN PLUS · 2x Tajine', 'going from 1 to 3 prints the two added', JSON.stringify(h.prints));
  ok(kds(h) === '3x Tajine', 'the KDS card shows 3', kds(h));
}
/* W2 · une ligne annulée quitte le KDS, et la cuisine au papier le lit (24 déc.) */
{
  const h = harness();
  h.opIngest(order([tajine(1), tajine(1, 'ln-9')]));
  h.opIngest(order([tajine(1)]));
  ok(h.prints.length === 2 && h.prints[1] === 'ANNULÉ 1x Tajine', 'a void prints ANNULÉ, for the voided dish only', JSON.stringify(h.prints));
  h.opIngest(order([tajine(1)]));
  ok(h.prints.length === 2, 'and only once', JSON.stringify(h.prints));
  ok(kds(h) === '1x Tajine', 'and the voided dish leaves the KDS card', kds(h));
}
/* W2 · un bon encore en attente n'est pas imprimé par ce chemin */
{
  const h = harness();
  h.opIngest(order([tajine(1)], { mode: 'takeout', table: null, status: 'pending' }));
  h.opIngest(order([tajine(2)], { mode: 'takeout', table: null, status: 'pending' }));
  ok(h.prints.length === 0, 'a held takeaway prints nothing before it is accepted', JSON.stringify(h.prints));
}
/* W3 · le dernier plat annulé quitte l'addition de la table */
{
  const h = harness();
  ok(h.attachOrderProTable(order([tajine(1)])) === true, 'the order joins the table bill');
  const other = order([{ uid: 'c1', id: 'cafe', name: 'Café', qty: 1, unitPrice: 12 }], { id: 'ord-other' });
  h.attachOrderProTable(other);
  ok((h.stubs.tableOrders['7'] || []).length === 2, 'two orders on the bill');
  ok(h.attachOrderProTable(order([])) === true, 'voiding its only line changes the bill');
  const left = (h.stubs.tableOrders['7'] || []).map((l) => l.name);
  ok(left.length === 1 && left[0] === 'Café', 'only the other order stays billed', JSON.stringify(left));
  ok(h.attachOrderProTable(order([])) === false, 'an empty order already gone changes nothing');
}
/* « Offrir » survit au sondage (Browse, 20 déc. 2026). Le serveur garde le prix
   d'origine : la caisse le remettait, article par article sur une commande du
   serveur, d'un coup quand TOUTE l'addition tapée à la caisse était offerte. */
const bill = (h) => h.stubs.tableOrders['7'] || [];
const due = (h) => bill(h).reduce((s, l) => s + l.price * l.qty, 0);
const offer = (h, uid) => { h.stubs.mode = 'salle'; h.stubs.selectedId = '7'; h.toggleLineOffer(uid); };
/* Une commande tapée à la caisse : ses lignes locales, déjà envoyées, et son bon au serveur. */
const typedAtTill = (lines) => {
  const h = harness();
  h.stubs.tableOrders['7'] = lines.map((l) => ({ uid: l.uid, id: l.id, name: l.name, qty: l.qty, price: l.unitPrice, note: '', sent: true }));
  const o = order(lines, { id: 'ord-till1', channel: 'caisse', staff: false, server: '' });
  h.stubs.opTickets.set(o.id, { num: 1, opId: o.id, type: 'dineIn', items: [], relayLines: lines.map((l) => ({ ...l })) });
  h.stubs.kdsOrders.push(h.stubs.opTickets.get(o.id));
  h.opIngest(o);
  return { h, o, poll: (next) => h.opIngest({ ...o, ...(next || {}) }) };
};
{
  const { h, poll } = typedAtTill([tajine(1), { uid: 'c1', id: 'cafe', name: 'Café', qty: 1, unitPrice: 12 }]);
  offer(h, 'u1'); offer(h, 'c1'); poll(); poll();
  ok(due(h) === 0 && bill(h).length === 2 && bill(h).every((l) => l.offered > 0), 'a whole bill offered on the till stays at 0 after the next polls', JSON.stringify(bill(h)));
}
{
  const { h, poll } = typedAtTill([tajine(1), { uid: 'f0', id: 'sans', name: 'Sans Boisson', qty: 1, unitPrice: 0 }]);
  h.stubs.tableOrders['7'] = bill(h).filter((l) => l.uid === 'f0');   // l'addition vidée du 18 déc.
  poll();
  ok(due(h) === 80, 'a bill that lost its lines is still repaired from the server', JSON.stringify(bill(h)));
}
{
  const { h, o, poll } = typedAtTill([tajine(2)]);
  offer(h, 'u1'); poll(); poll();
  ok(due(h) === 80 && bill(h).reduce((n, l) => n + l.qty, 0) === 2, 'one of two offered on the till: one is paid, still two dishes', JSON.stringify(bill(h)));
  poll({ lines: [tajine(1)], total: 80 }); poll({ lines: [tajine(1)], total: 80 });
  ok(due(h) === 0 && bill(h).length === 1 && bill(h)[0].offered === 80, 'the paid one voided: only the offered one is left', JSON.stringify(bill(h)));
  void o;
}
{
  const { h, poll } = typedAtTill([tajine(1)]);
  offer(h, 'u1'); poll({ lines: [tajine(2)], total: 160 }); poll({ lines: [tajine(2)], total: 160 });
  ok(due(h) === 80 && bill(h).reduce((n, l) => n + l.qty, 0) === 2, 'a unit added after the gift is paid', JSON.stringify(bill(h)));
}
{
  const h = harness(), o = order([tajine(2), { uid: 'c1', id: 'cafe', name: 'Café', qty: 1, unitPrice: 12 }]);
  h.attachOrderProTable(o);
  const uid = (name) => bill(h).find((l) => l.name === name && !l.splitOf).uid;
  offer(h, uid('Café')); h.attachOrderProTable(o); h.attachOrderProTable(o);
  ok(due(h) === 160, 'an item offered on a waiter order stays offered', JSON.stringify(bill(h)));
  offer(h, uid('Tajine')); h.attachOrderProTable(o); h.attachOrderProTable(o);
  ok(due(h) === 80 && bill(h).reduce((n, l) => n + l.qty, 0) === 3, 'one of two offered on a waiter order', JSON.stringify(bill(h)));
  offer(h, uid('Café')); h.attachOrderProTable(o);
  ok(due(h) === 92 && !bill(h).some((l) => l.name === 'Café' && l.offered), '« Remettre au prix » puts the price back', JSON.stringify(bill(h)));
  h.attachOrderProTable(order([tajine(2), { uid: 'c1', id: 'cafe', name: 'Café', qty: 1, unitPrice: 15 }]));
  ok(due(h) === 95, 'a line that is not offered still follows the server price', JSON.stringify(bill(h)));
}
console.log(`✓ till-ingest-delta-test : ${checks} contrôles (« + » du serveur imprimé une fois, annulation retirée du KDS et de l'addition, « Offrir » tenu d'un sondage à l'autre)`);
