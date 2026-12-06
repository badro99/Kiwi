#!/usr/bin/env node
/* Deux caisses sur une table (r22, décision du propriétaire du 6 décembre 2026).
 *
 * Two tills serve the same table. Till A sends a round to the kitchen and
 * takes a share of the bill; till B holds dishes of its own on that table.
 *  · Till B refused A's cashier ticket: canRecoverCaisseTable gave up on any
 *    cashier ticket while the bill held a local line (product and price could
 *    not tell our own echo from a real ticket), so B's bill missed A's dishes.
 *    Line uids settle it: a ticket whose every uid is foreign joins the bill,
 *    our own (by its relay record or by a uid we hold, promotion suffix
 *    included) never does, anything ambiguous keeps the refusal.
 *  · Till B did not know the share paid on A and offered the whole bill again.
 *    The queue poll now gives tills the visit's `creditCents` (it went to
 *    waiter phones only), and the till subtracts what it did not take itself,
 *    on the amount due (currentTotal) and on the 2027 bill (one row).
 * Real GET /api/order/queue on node:sqlite with the real schema, and the
 * till's real functions lifted from the live files. Red on the old code. */
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import caisseTestSource from './caisse-test-source.cjs';
import { declaration } from './js-declarations.cjs';
import { employeeToken, EMPLOYEE_COOKIE, tillToken, TILL_COOKIE } from '../functions/auth/_lib.js';
import * as queue from '../functions/api/order/queue.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const AUTH_SECRET = 'test-secret-for-this-process-only';
const MERCHANT = 'resto-two-tills';
const STAFF_ID = 'mem-sara';
let checks = 0, failures = 0;
function ok(label, condition, detail) {
  checks++;
  if (condition) { console.log(`  ✓ ${label}`); return; }
  failures++;
  console.log(`  ✗ ${label}${detail !== undefined ? '\n      ' + JSON.stringify(detail) : ''}`);
}
console.log('■ Deux caisses sur une table : le bon de l’autre caisse se joint, sa part payée quitte l’addition (tools/two-tills-table-test.mjs)');

/* ── 1 · the server tells a till what the visit already collected ───────── */
const db = new DatabaseSync(':memory:');
db.exec(fs.readFileSync(path.join(ROOT, 'schema.sql'), 'utf8'));
const env = { AUTH_SECRET, DB: {
  prepare(sql) {
    let args = [];
    const st = {
      bind(...a) { args = a.map((v) => (v === undefined ? null : v)); return st; },
      first() { const r = db.prepare(sql).get(...args); return r === undefined ? null : r; },
      all() { return { results: db.prepare(sql).all(...args) }; },
      run() { const r = db.prepare(sql).run(...args); return { success: true, meta: { changes: r.changes } }; },
      _exec() { return st.run(); },
    };
    return st;
  },
  batch(list) { return list.map((s) => s._exec()); },
} };
const exec = (sql, ...a) => db.prepare(sql).run(...a);
const doc = (feature, data) => exec('INSERT OR REPLACE INTO store_docs (merchant, feature, data, rev, updated_ts) VALUES (?, ?, ?, 1, ?)', MERCHANT, feature, JSON.stringify(data), Date.now());
exec('INSERT INTO merchant_config (merchant, features, updated_ts) VALUES (?, ?, ?)', MERCHANT, JSON.stringify({ orderpro: true }), Date.now());
exec('INSERT INTO menus (merchant, data, updated_ts) VALUES (?, ?, ?)', MERCHANT, JSON.stringify({
  stations: [{ id: 'kitchen' }], kitchenId: 'kitchen', cats: [{ id: 'c1', station: 'kitchen' }],
  items: [{ id: 'i1', name: 'Tagine', price: 90, catId: 'c1', avail: true }],
}), Date.now());
const member = { id: STAFF_ID, firstName: 'Sara', lastName: 'K', email: 's@k.c', function: 'Serveur', venueSlug: MERCHANT };
doc('employee-access', { members: [member] });
doc('team', { members: [member] });
doc('attendance', { entries: [{ memberId: STAFF_ID, inTs: Date.now() - 3600000 }] });
doc('floorplan', { tables: [{ num: '5' }], staff: [] });
const till = `${TILL_COOKIE}=${await tillToken(AUTH_SECRET, MERCHANT)}`;
const waiter = `${EMPLOYEE_COOKIE}=${await employeeToken(AUTH_SECRET, { merchant: MERCHANT, staffId: STAFF_ID })}`;
const call = async (method, query, body, cookie) => {
  const request = new Request('https://kiwi.test/api/order/queue' + query, { method, headers: { 'Content-Type': 'application/json', Cookie: cookie }, ...(body ? { body: JSON.stringify(body) } : {}) });
  const r = await (method === 'POST' ? queue.onRequestPost : queue.onRequestGet)({ request, env });
  return { status: r.status, body: await r.json().catch(() => null) };
};
const sent = await call('POST', '', { merchant: MERCHANT, create: { id: 'ord-till-a', mode: 'table', table: '5', server: 'Caisse A',
  lines: [{ uid: 'ua1', name: 'Tagine', qty: 2, unitPrice: 90 }, { uid: 'ua2', name: 'Thé', qty: 2, unitPrice: 15 }] } }, till);
ok('till A sends its round to the queue', sent.status === 200 && sent.body && sent.body.ok, sent.body);
const session = String((db.prepare("SELECT session_id FROM orders WHERE id = 'ord-till-a'").get() || {}).session_id || '');
ok('the round joins the visit of table 5', !!session);
/* Till A takes one share, 120 MAD (the tip is apart), on that visit. */
exec("INSERT INTO sales (id, merchant, amount, amount_cents, method, label, ref, ts, session_id, split_flow_id, tip_cents) VALUES ('sale-a-part', ?, 120, 12000, 'cash', 'Table 5', 'T5', ?, ?, 'flow-a', 500)", MERCHANT, Date.now(), session);
const tillPoll = await call('GET', `?merchant=${MERCHANT}&since=0`, null, till);
const seenByTill = ((tillPoll.body && tillPoll.body.sessions) || []).find((s) => String(s.id) === session);
ok('a till poll carries what the visit already collected', !!seenByTill && seenByTill.creditCents === 12000, seenByTill);
const phonePoll = await call('GET', `?merchant=${MERCHANT}&since=0&role=service`, null, waiter);
const seenByPhone = ((phonePoll.body && phonePoll.body.sessions) || []).find((s) => String(s.id) === session);
ok('the waiter phone keeps getting it', !!seenByPhone && seenByPhone.creditCents === 12000, seenByPhone);
const kitchenPoll = await call('GET', `?merchant=${MERCHANT}&since=0&role=kitchen`, null, till);
ok('the kitchen screen does not pay for the lookup', !((kitchenPoll.body && kitchenPoll.body.sessions) || []).some((s) => s.creditCents != null));

/* ── 2 · till B: the real decision and money functions ──────────────────── */
const live = caisseTestSource.FILES.map((f) => fs.readFileSync(path.join(ROOT, f), 'utf8')).join('\n');
const lift = (name) => { try { return declaration(live, name); } catch (_) { return ''; } };
const world = vm.createContext({ console, Math, Number, String, Array, Set, Map, Object, JSON });
vm.runInContext(`
  var phoneSeats = new Map(), tables = {}, orders = {}, tableOrders = {}, opTickets = new Map(), kdsOrders = [], journal = [];
  var mode = 'tables', selectedId = null, cashAmountOverride = null, vrapEditingNum = null, cart = [];
  var tableKey = (id) => 'T' + id, caisseTableId = (t) => String(t || '');
  var money = (n) => Math.round(((Number(n) || 0) + Number.EPSILON) * 100) / 100;
  var kkt = (k) => '[' + k + ']';
  var openSplit = false;
  function tableHasOpenSplit() { return openSplit; }
  function generateOrder(id) { return (tableOrders[id] || []).map((l) => ({ total: l.price * l.qty })); }
  function discountAmountFor() { return 0; }
  function vrapDiscountAmount() { return 0; }
  ${lift('canRecoverCaisseTable')}
  ${lift('foreignCaisseTicket')}
  ${lift('visitCollectedHere')}
  ${lift('visitPaidElsewhere')}
  var tableClosedAt = {}, phonePending = new Map(), serverClock = { skew: 0 }, released = [];
  var document = { dispatchEvent: (e) => released.push(e.detail) };
  function CustomEvent(type, init) { this.type = type; this.detail = init && init.detail; }
  ${lift('releasePhoneTable')}
  ${lift('tillKitPaidElsewhere')}
  ${lift('currentTotal')}
`, world);
const run = (src) => vm.runInContext(src, world);
run(`phoneSeats.set('T5', { session: ${JSON.stringify(session)}, creditCents: 0 }); tables['5'] = { status: 'occupied' };
  tableOrders['5'] = [
    { uid: 'ub1', name: 'Couscous', price: 110, qty: 1, sent: true },
    { uid: 'ub2', name: 'Jus', price: 20, qty: 2, sent: true },
  ];`);
const ticket = (id, lines, extra = {}) => ({ id, channel: 'caisse', mode: 'table', table: '5', session, status: 'accepted', paid: false,
  lines, total: lines.reduce((s, l) => s + l.unitPrice * l.qty, 0), ...extra });
world.T = ticket;
const decide = (o) => { world.o = o; return run('canRecoverCaisseTable(o)'); };
const fromA = ticket('ord-till-a', [{ uid: 'ua1', name: 'Tagine', qty: 2, unitPrice: 90 }, { uid: 'ua2', name: 'Thé', qty: 2, unitPrice: 15 }]);
ok('till B takes till A’s ticket while it holds dishes of its own', decide(fromA) === true);
ok('its own ticket coming back never joins twice (uids it holds)', decide(ticket('ord-till-b', [{ uid: 'ub1', name: 'Couscous', qty: 1, unitPrice: 110 }, { uid: 'ub2', name: 'Jus', qty: 2, unitPrice: 20 }])) === false);
ok('nor with a promotion stamped on the server copy (uid~promo)', decide(ticket('ord-till-b', [{ uid: 'ub1~happy', name: 'Couscous', qty: 1, unitPrice: 99 }])) === false);
run(`opTickets.set('ord-till-b2', { opId: 'ord-till-b2', relayLines: [{ uid: 'ub9' }] });`);
ok('nor once it left our bill, when its relay record is still here', decide(ticket('ord-till-b2', [{ uid: 'ub9', name: 'Pastilla', qty: 1, unitPrice: 70 }])) === false);
ok('a ticket mixing one of our uids and a foreign one stays out', decide(ticket('ord-mixed', [{ uid: 'ua7', name: 'Tagine', qty: 1, unitPrice: 90 }, { uid: 'ub2', name: 'Jus', qty: 1, unitPrice: 20 }])) === false);
ok('a ticket with a line without uid stays out', decide(ticket('ord-old', [{ uid: 'ua8', name: 'Tagine', qty: 1, unitPrice: 90 }, { name: 'Thé', qty: 1, unitPrice: 15 }])) === false);
ok('another visit’s ticket stays out', decide({ ...fromA, session: 'tsx-other' }) === false);
ok('a paid ticket stays out', decide({ ...fromA, paid: true }) === false);
ok('a ticket whose lines do not add up to its total stays out', decide({ ...fromA, total: 999 }) === false);
/* Once attached (attachOrderProTable marks each line `orderId:uid` and keeps
   the server uid as canonicalUid), the next poll still recognises it. */
run(`tableOrders['5'].push(
  { uid: 'local-x1', canonicalUid: 'ua1', orderProLine: 'ord-till-a:ua1', name: 'Tagine', price: 90, qty: 2, sent: true },
  { uid: 'local-x2', canonicalUid: 'ua2', orderProLine: 'ord-till-a:ua2', name: 'Thé', price: 15, qty: 2, sent: true });`);
ok('the attached ticket is re-read on the next poll (idempotent by marker)', decide(fromA) === true);
ok('a copy of till A’s lines under another ticket id is refused (they are on the bill now)', decide(ticket('ord-copy', fromA.lines)) === false);

/* Money. The bill is 110 + 40 + 180 + 30 = 360 MAD; till A took 120. */
run(`mode = 'tables'; selectedId = '5';`);
ok('before the poll says anything, B asks the whole bill', run('currentTotal()') === 360, run('currentTotal()'));
run(`phoneSeats.get('T5').creditCents = 12000;`);
ok('B asks only what is left: 360 less the 120 paid on A', run('currentTotal()') === 240, run('currentTotal()'));
const bill = run(`tillKitPaidElsewhere({ total: 360, lines: [] }, '5')`);
ok('the 2027 bill shows one row « paid on another device » and the rest', bill && bill.split && bill.split.label === '[bill.paid_elsewhere]' && bill.split.amount === -120 && bill.total === 240, bill);
run(`journal.push({ id: 'b-own', session: ${JSON.stringify(session)}, amount: 50, tip: 5 }, { id: 'b-void', session: ${JSON.stringify(session)}, amount: 80, voided: true }, { id: 'other-visit', session: 'tsx-other', amount: 60 });
  phoneSeats.get('T5').creditCents = 17000;`);
ok('what B took itself on the visit is not counted twice (tip apart, voided and other visits ignored)', run('visitPaidElsewhere("5")') === 12000, run('visitPaidElsewhere("5")'));
run(`journal.push({ id: 'b-disc', session: ${JSON.stringify(session)}, amount: 45, grossAmountCents: 5000 }); phoneSeats.get('T5').creditCents = 22000;`);
ok('a discounted sale of B counts at its gross, as the server counts it', run('visitPaidElsewhere("5")') === 12000, run('visitPaidElsewhere("5")'));
run(`openSplit = true;`);
ok('while B runs a split of its own, the split decides what is due', run('visitPaidElsewhere("5")') === 0 && run(`tillKitPaidElsewhere({ total: 90, split: { label: 's', amount: -10 } }, '5').total`) === 90);
/* Its close says what B collected (50 + 50 gross): the server settles only the orders that covers, even when the
   close overtakes B's last share (chaos night 6, tools/close-declared-paid-test.mjs). */
run(`released.length = 0; releasePhoneTable('5', 'settle', true);`);
ok('B’s close of the visit carries what B collected on it (10 000 c: tip apart, voided and other visits ignored)', run('released.length === 1 && released[0].paidCents === 10000 && released[0].why === "settle"'), run('released'));
run(`phoneSeats.set('T5', { session: ${JSON.stringify(session)}, creditCents: 22000 }); released.length = 0; releasePhoneTable('5', 'caisse', true);`);
ok('a reset of the table (not a payment) carries no amount', run('released.length === 1 && released[0].paidCents === undefined'), run('released'));
run(`phoneSeats.set('T5', { session: ${JSON.stringify(session)}, creditCents: 22000 });`);
ok('the queue outbox sends it with the close', /if \(Number\(detail\.paidCents\) > 0\) body\.paidCents = /.test(fs.readFileSync(path.join(ROOT, 'assets/orderpro-inbox.js'), 'utf8')));
run(`openSplit = false; cashAmountOverride = 60;`);
ok('a share being charged keeps its own amount', run('currentTotal()') === 60);
run(`cashAmountOverride = null; phoneSeats.get('T5').creditCents = 99999999;`);
ok('the amount due never goes below zero', run('currentTotal()') === 0);

/* ── 3 · wiring ─────────────────────────────────────────────────────────── */
const html = fs.readFileSync(path.join(ROOT, 'kiwi-caisse.html'), 'utf8');
const sw = fs.readFileSync(path.join(ROOT, 'kiwi-sw.js'), 'utf8');
const stamp = (html.match(/assets\/caisse\/two-tills\.js\?v=(\d+)/) || [])[1];
ok('the till loads caisse/two-tills.js before its core, and works offline with it', !!stamp && sw.includes(`'/assets/caisse/two-tills.js?v=${stamp}'`)
  && html.indexOf('assets/caisse/two-tills.js') < html.indexOf('assets/caisse-app.js'));
ok('the seat keeps the poll’s creditCents', /seats\.set\(k, \{[^}]*creditCents: Math\.max\(0, Number\(s\.creditCents\) \|\| 0\)/.test(fs.readFileSync(path.join(ROOT, 'assets/caisse-app.js'), 'utf8')));
ok('the 2027 bill of a table calls it', /tillKitPaidElsewhere\(bill, selectedId\)/.test(fs.readFileSync(path.join(ROOT, 'assets/caisse/till-frame.js'), 'utf8')));
for (const lang of ['fr', 'en', 'ar']) {
  const strings = fs.readFileSync(path.join(ROOT, `assets/kit/strings/till.${lang}.js`), 'utf8');
  ok(`« bill.paid_elsewhere » is written in ${lang}`, /"bill\.paid_elsewhere": "[^"]+"/.test(strings));
}

if (failures) { console.log(`✗ two-tills-table · ${failures} of ${checks} checks failed`); process.exit(1); }
console.log(`✓ two-tills-table · ${checks} checks`);
