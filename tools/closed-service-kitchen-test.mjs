// Une clôture est absolue, cuisine comprise (Amira, 19 déc. 2026) : la caisse A
// clôture, la caisse B ouvre, et aucun bon du service clos ne revient « à
// préparer · En retard ». La vraie file (GET /api/order/queue sur node:sqlite)
// alimente la vraie prise des bons de la caisse (orderpro-ingest.js).
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { onRequestGet } from '../functions/api/order/queue.js';
import { fixture, merchant, now } from './queue-poll-fixture.mjs';

const MIN = 60000, realNow = Date.now;
Date.now = () => now;
let checks = 0;
const ok = (value, message, detail) => { assert.ok(value, message + (detail ? ' · ' + detail : '')); checks += 1; };
const src = ['caisse-kitchen/orderpro-ingest.js', 'caisse/two-tills.js'].map((f) => fs.readFileSync(new URL('../assets/' + f, import.meta.url), 'utf8')).join('\n');

/* Une caisse : sa prise des bons, et ce que son écran cuisine montre. */
function till() {
  const archived = new Set(), opTickets = new Map(), kdsOrders = [], prints = [];
  const stubs = {
    tables: {}, tableOrders: {}, orders: {}, servers: {}, menuItems: [], menu: [], kitchenLines: (lines) => lines || [], tableClosedAt: {},
    phoneSeats: new Map(), phoneMovedVisits: new Map(), opTickets, kdsOrders, kdsOrderSeq: 0, vrapEditingNum: null,
    caisseTableId: () => null, ticketNo: (o) => String(o.opNum), kdsStations: () => [{ id: 'cuisine' }], kdsStationFor: () => 'cuisine', kitchenLines: (lines) => lines || [], kdsKitchenId: () => 'cuisine',
    archivedTakeawaySet: () => archived, rememberArchivedTakeaway: (id) => archived.add(String(id)),
    retireRejectedKitchenTicket: (t) => { const i = kdsOrders.indexOf(t); if (i >= 0) kdsOrders.splice(i, 1); opTickets.delete(t.opId); return true; },
    printKitchenTickets: (t) => prints.push(t.opNum), vrapHandoverTimestamp: (v) => Number(v) || null, vrapHandoverTime: (v) => (v ? 'hm' : ''), kdsNowHM: () => 'hm',
    currentOrder: () => ({ replaceTable() {}, patchLine() {}, append() {}, setEditing() {} }),
    console, Map, Set, Date, Math, JSON, Object, Array, String, Number, Boolean,
  };
  const scope = new Proxy(stubs, { has: () => true, get: (t, k) => (k === Symbol.unscopables ? undefined : (k in t ? t[k] : () => undefined)), set: (t, k, v) => { t[k] = v; return true; } });
  const { opIngest } = new Function('scope', `with (scope) {\n${src}\nreturn { opIngest }; }`)(scope);
  return { kdsOrders, prints, ingest: (orders) => orders.forEach((o) => opIngest(o)), toCook: () => kdsOrders.filter((o) => o.status !== 'ready').map((o) => o.opNum).sort().join(',') };
}
const line = [{ uid: 'u1', name: 'Tajine', qty: 1, unitPrice: 60, note: '', station: 'cuisine', options: [] }];
const CLOSE = now - 13 * MIN;

async function store({ close = CLOSE, otherTill = false } = {}) {
  const f = await fixture();
  let n = 0;
  const add = (o) => {
    const id = 'ord-' + (++n), at = o.at ?? now - 90 * MIN, paid = o.paid === undefined ? at : o.paid;
    f.db.prepare(`INSERT INTO orders (id,merchant,number,mode,table_no,total,lines,status,created_ts,updated_ts,paid_ts,channel)
      VALUES (?,?,?,?,?,60,?,?,?,?,?,'caisse')`).run(id, merchant, o.n, o.mode || 'takeout', o.mode === 'table' ? '4' : '', JSON.stringify(line), o.status || 'served', at, o.ready || at, paid);
    f.db.prepare('INSERT INTO order_course (merchant,order_id,sent_ts,ready_ts,served_ts,created_ts,updated_ts) VALUES (?,?,?,?,?,?,?)')
      .run(merchant, id, at, o.ready || null, o.served === undefined ? ((o.status || 'served') === 'served' ? paid : null) : o.served, at, at);
    return id;
  };
  const event = (terminal, session, type, ts) => f.db.prepare(`INSERT INTO cash_session_events
    (id,merchant,session_id,terminal_id,event_type,expected_cents,counted_cents,gap_cents,actor_id,opened_ts,occurred_ts) VALUES (?,?,?,?,?,0,0,0,'a',?,?)`)
    .run(`${terminal}-${session}-${type}`, merchant, session, terminal, type, ts, ts);
  event('till-a', 's1', 'open', now - 400 * MIN);
  if (close) event('till-a', 's1', 'close', close);
  if (otherTill) event('till-c', 's9', 'open', now - 300 * MIN);
  event('till-b', 's2', 'open', now - 5 * MIN);
  const read = async (since = 0, role = '') => (await (await onRequestGet({ env: f.env, request: new Request(
    `https://kiwi.test/api/order/queue?merchant=${merchant}&since=${since}${role ? '&role=' + role : ''}`, { headers: { cookie: f.till } }) })).json()).orders;
  return { ...f, add, event, read };
}

/* 1 · Le soir d'Amira : A a clôturé, B ouvre. */
{
  const s = await store();
  s.add({ n: 21 }); s.add({ n: 26, ready: now - 80 * MIN });
  s.add({ n: 30, mode: 'table', status: 'ready', ready: now - 80 * MIN });
  s.add({ n: 31, mode: 'table', status: 'accepted' });
  s.add({ n: 32, at: now - 15 * MIN });
  const b = till(); b.ingest(await s.read());
  ok(b.kdsOrders.length === 0, 'the new till shows no order from the closed service', b.kdsOrders.map((o) => o.opNum + ':' + o.status).join(' '));
  ok(b.prints.length === 0, 'and prints none of them');
  ok((await s.read(0, 'kitchen')).every((o) => o.status === 'archived'), 'the kitchen tablet drops them too');
  ok(s.db.prepare("SELECT COUNT(*) n FROM orders WHERE status = 'archived'").get().n === 0, 'nothing is rewritten in the database');
  s.add({ n: 40, at: now - 2 * MIN, status: 'accepted', paid: null });
  s.add({ n: 41, at: now - 2 * MIN });
  b.ingest(await s.read());
  ok(b.toCook() === '40,41', 'the new service still reaches the kitchen', b.toCook());
}
/* 2 · Ce qu'une clôture ne doit jamais retirer. */
{
  const s = await store();
  s.add({ n: 50, status: 'accepted', paid: null });
  s.add({ n: 51, status: 'ready', ready: now - 80 * MIN });
  s.add({ n: 52, status: 'served', served: now - 80 * MIN, paid: CLOSE + 5 * MIN });
  const kept = (await s.read()).filter((o) => o.status !== 'archived').map((o) => o.number).join(',');
  ok(kept === '50,51,52' || kept.split(',').sort().join(',') === '50,51,52', 'unpaid, not collected, or paid after the close: they stay', kept);
}
/* 3 · Deux caisses : l'une clôture, l'autre continue de servir. */
{
  const s = await store({ otherTill: true });
  s.add({ n: 60, at: now - 20 * MIN });
  s.add({ n: 61, at: now - 70 * MIN });
  const c = till(); c.ingest(await s.read());
  ok(c.toCook() === '60', 'a dish sent 20 min ago is still cooking, the old one is gone', c.toCook());
  s.event('till-c', 's9', 'close', now - 20 * MIN);
  const d = till(); d.ingest(await s.read());
  ok(d.toCook() === '', 'once every till is closed, nothing is left', d.toCook());
}
/* 4 · Une caisse déjà ouverte pendant la clôture se vide sans rechargement. */
{
  const s = await store({ close: null });
  s.add({ n: 70 }); s.add({ n: 71, mode: 'table', status: 'accepted' });
  const c = till(); c.ingest(await s.read());
  ok(c.toCook() === '70,71', 'before the close they are there', c.toCook());
  s.event('till-a', 's1', 'close', now - 5000);
  c.ingest(await s.read(now - 10000));
  ok(c.kdsOrders.length === 0, 'the close empties the other screen at its next refresh', c.toCook());
}
/* 5 · Sans clôture : `served` veut dire payé, pas « à cuire ». */
{
  const s = await store({ close: null });
  s.add({ n: 80, ready: now - 80 * MIN });
  s.add({ n: 81, served: now - 70 * MIN });
  s.add({ n: 82 });
  s.add({ n: 83, mode: 'table', status: 'served' });
  const late = s.add({ n: 84 });
  const b = till(); b.ingest(await s.read());
  ok(b.toCook() === '82,84', 'a second till only lists what the kitchen has not finished', b.toCook());
  s.db.prepare('UPDATE order_course SET ready_ts = ? WHERE order_id = ?').run(now, late);
  s.db.prepare('UPDATE orders SET updated_ts = ? WHERE id = ?').run(now, late);
  b.ingest(await s.read(now - 1000));
  ok(b.toCook() === '82', '« Prêt » on the tablet after the payment reaches the till', b.toCook());
}
/* 6 · Une base sans la table des clôtures garde sa file. */
{
  const s = await store(); s.add({ n: 90 });
  s.db.exec('DROP TABLE cash_session_events');
  ok((await s.read()).length === 1, 'the queue still answers without the close register');
}
Date.now = realNow;
console.log(`✓ closed service: ${checks} checks`);
