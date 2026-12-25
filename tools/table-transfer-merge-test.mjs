#!/usr/bin/env node
/* ═══════════════════════════════════════════════════════════════════════════
 * Kiwi · BEHAVIOURAL TEST: Table Transfer & Merge Protocol with Audit Trail
 * ═══════════════════════════════════════════════════════════════════════════ */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';

import { employeeToken, EMPLOYEE_COOKIE } from '../functions/auth/_lib.js';
import * as queue from '../functions/api/order/queue.js';
import * as guestSession from '../functions/api/order/session.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const AUTH_SECRET = 'test-secret-table-transfer-merge';
const MERCHANT = 'resto-transfer-test';
const STAFF_ID = 'mem-yassine';

let failures = 0;
function check(label, condition, detail) {
  if (condition) { console.log(`  ✓ ${label}`); return; }
  failures++;
  console.log(`  ✗ ${label}${detail ? `\n      ${detail}` : ''}`);
}

function makeDB() {
  const db = new DatabaseSync(':memory:');
  const raw = fs.readFileSync(path.join(ROOT, 'schema.sql'), 'utf8');
  db.exec(raw);
  const facade = { _db: db };
  const prepare = (query) => {
    let args = [];
    const st = {
      bind(...a) { args = a.map((v) => (v === undefined ? null : v)); return st; },
      first() { const r = db.prepare(query).get(...args); return r === undefined ? null : r; },
      all() { return { results: db.prepare(query).all(...args) }; },
      run() {
        const r = db.prepare(query).run(...args);
        return { success: true, meta: { changes: r.changes } };
      },
    };
    return st;
  };
  facade.prepare = prepare;
  /* D1's batch is the production atomicity contract. This adapter deliberately
     runs the same prepared statements under SQLite BEGIN IMMEDIATE so a pair
     of requests with one frozen revision cannot leave half a transfer behind. */
  facade.batch = async (statements) => {
    db.exec('BEGIN IMMEDIATE');
    try {
      const out = [];
      for (const statement of statements) out.push(await statement.run());
      db.exec('COMMIT');
      return out;
    } catch (error) {
      try { db.exec('ROLLBACK'); } catch (_) {}
      throw error;
    }
  };
  return facade;
}

const db = makeDB();
const env = { DB: db, AUTH_SECRET };
const exec = (sql, ...args) => db._db.prepare(sql).run(...args);

function doc(feature, data) {
  exec('INSERT OR REPLACE INTO store_docs (merchant, feature, data, rev, updated_ts) VALUES (?, ?, ?, 1, ?)',
    MERCHANT, feature, JSON.stringify(data), Date.now());
}

async function setupFloorAndStaff() {
  exec('INSERT INTO merchant_config (merchant, features, updated_ts) VALUES (?, ?, ?)',
    MERCHANT, JSON.stringify({ orderpro: true }), Date.now());
  const member = {
    id: STAFF_ID, firstName: 'Yassine', lastName: 'Chef', email: 'yassine@example.com',
    pinCode: '1234', function: 'Serveur', department: 'Salle', venueSlug: MERCHANT,
  };
  doc('employee-access', { members: [member] });
  doc('attendance', {
    entries: [{
      id: 'att-1', memberId: STAFF_ID, staffId: STAFF_ID, name: 'Yassine Chef',
      inTs: Date.now() - 3600000, outTs: null, pauseTs: null,
    }],
  });
  doc('floorplan', {
    staff: [{ id: STAFF_ID, name: 'Yassine Chef' }],
    tables: [
      { id: 'T1', num: '1', covers: 4, servers: [STAFF_ID] },
      { id: 'T2', num: '2', covers: 2, servers: [STAFF_ID] },
      { id: 'T3', num: '3', covers: 6, servers: [STAFF_ID] },
    ],
  });
}

async function postQueue(body, cookieHeader) {
  const req = new Request('https://kiwi-os.com/api/order/queue', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(cookieHeader ? { Cookie: cookieHeader } : {}),
    },
    body: JSON.stringify(body),
  });
  const res = await queue.onRequestPost({ request: req, env });
  const data = await res.json().catch(() => ({}));
  return { status: res.status, data };
}

console.log('\n■ Table Transfer & Merge Behavioural Tests (tools/table-transfer-merge-test.mjs)');

// Client merchant payloads and visible counts execute in field-table-transfer-test.mjs.

await setupFloorAndStaff();

const validToken = await employeeToken(
  AUTH_SECRET,
  { memberId: STAFF_ID, staffId: STAFF_ID, merchant: MERCHANT, inTs: Date.now() - 3600000 }
);
const employeeCookie = `${EMPLOYEE_COOKIE}=${validToken}`;

// Mobility is now limited to orders not yet submitted to kitchen. These
// positive protocol fixtures deliberately remain pending; sent-order refusal
// and the submission race are covered by orderpro-shared-table-test.mjs.
const now = Date.now();
exec(`INSERT INTO table_sessions (id, merchant, table_no, mode, status, opened_ts, seen_ts)
      VALUES ('ses-t1', ?, '1', 'table', 'open', ?, ?)`, MERCHANT, now - 1000, now - 1000);
exec(`INSERT INTO orders (id, merchant, number, mode, table_no, total, lines, status, session_id, created_ts, updated_ts)
      VALUES ('ord-1', ?, 101, 'table', '1', 120, '[]', 'pending', 'ses-t1', ?, ?)`, MERCHANT, now - 1000, now - 1000);

// 1. Employee Transfer Table T1 -> T2
const transferRes = await postQueue({
  merchant: MERCHANT,
  transferTable: { from: '1', to: '2', covers: 4, server: 'Yassine' },
}, employeeCookie);

check('transferTable succeeds with 200 for waiter employee', transferRes.status === 200 && transferRes.data.ok === true);

const updatedOrder = db._db.prepare('SELECT table_no, session_id FROM orders WHERE id = ?').get('ord-1');
check('orders.table_no updated to target table', updatedOrder && updatedOrder.table_no === '2');

const transferredSession = db._db.prepare('SELECT table_no, status FROM table_sessions WHERE id = ?').get('ses-t1');
check('session table_no updated to target table and remains open', transferredSession && transferredSession.table_no === '2' && transferredSession.status === 'open');

const auditTransfer = db._db.prepare('SELECT from_table, to_table, is_merge FROM table_transfers WHERE merchant = ? ORDER BY created_ts DESC LIMIT 1').get(MERCHANT);
check('audit row inserted in table_transfers', auditTransfer && auditTransfer.from_table === '1' && auditTransfer.to_table === '2' && auditTransfer.is_merge === 0);

// 2. Transfer to unknown table outside floorplan -> 403
const invalidTransferRes = await postQueue({
  merchant: MERCHANT,
  transferTable: { from: '2', to: '99', covers: 4 },
}, employeeCookie);
check('transferTable to unknown table returns 403', invalidTransferRes.status === 403 && invalidTransferRes.data.error === 'floor-table-required');

// 3. Merge Tables T2 into T3
exec(`INSERT INTO table_sessions (id, merchant, table_no, mode, status, opened_ts, seen_ts)
      VALUES ('ses-t3', ?, '3', 'table', 'open', ?, ?)`, MERCHANT, now, now);
exec(`INSERT INTO orders (id, merchant, number, mode, table_no, total, lines, status, session_id, created_ts, updated_ts)
      VALUES ('ord-2', ?, 102, 'table', '3', 80, '[]', 'pending', 'ses-t3', ?, ?)`, MERCHANT, now, now);

const mergeRes = await postQueue({
  merchant: MERCHANT,
  mergeTables: { source: '2', target: '3', server: 'Yassine' },
}, employeeCookie);

check('mergeTables succeeds with 200 for waiter employee', mergeRes.status === 200 && mergeRes.data.ok === true);

const mergedOrd1 = db._db.prepare('SELECT table_no, session_id FROM orders WHERE id = ?').get('ord-1');
const mergedOrd2 = db._db.prepare('SELECT table_no, session_id FROM orders WHERE id = ?').get('ord-2');
check('both orders now attached to table 3 under target session', mergedOrd1.table_no === '3' && mergedOrd2.table_no === '3' && mergedOrd1.session_id === mergedOrd2.session_id);

const auditMerge = db._db.prepare('SELECT from_table, to_table, is_merge FROM table_transfers WHERE is_merge = 1 LIMIT 1').get();
check('audit row inserted in table_transfers with is_merge = 1', auditMerge && auditMerge.from_table === '2' && auditMerge.to_table === '3');

// ── Production-faithful cases: rows whose session is not the open visit ──
// Extend the floor plan with fresh tables so each case starts isolated.
doc('floorplan', {
  staff: [{ id: STAFF_ID, name: 'Yassine Chef' }],
  tables: [
    { id: 'T1', num: '1', covers: 4, servers: [STAFF_ID] },
    { id: 'T2', num: '2', covers: 2, servers: [STAFF_ID] },
    { id: 'T3', num: '3', covers: 6, servers: [STAFF_ID] },
    { id: 'T4', num: '4', covers: 2, servers: [STAFF_ID] },
    { id: 'T5', num: '5', covers: 2, servers: [STAFF_ID] },
    { id: 'T6', num: '6', covers: 2, servers: [STAFF_ID] },
    { id: 'T7', num: '7', covers: 2, servers: [STAFF_ID] },
      { id: 'T8', num: '8', covers: 2, servers: [STAFF_ID] },
      { id: 'T9', num: '9', covers: 2, servers: [STAFF_ID] },
      { id: 'T10', num: '10', covers: 2, servers: [STAFF_ID] },
      { id: 'T11', num: '11', covers: 2, servers: [STAFF_ID] },
      { id: 'T12', num: '12', covers: 2, servers: [STAFF_ID] },
  ],
});

// B. Caisse ticket (NULL session) beside an open phone visit: it must move.
exec(`INSERT INTO table_sessions (id, merchant, table_no, mode, status, opened_ts, seen_ts)
      VALUES ('ses-b', ?, '4', 'table', 'open', ?, ?)`, MERCHANT, now, now);
exec(`INSERT INTO orders (id, merchant, number, mode, table_no, total, lines, status, session_id, created_ts, updated_ts)
      VALUES ('ord-b', ?, 104, 'table', '4', 60, '[]', 'pending', NULL, ?, ?)`, MERCHANT, now, now);
const transferNull = await postQueue({
  merchant: MERCHANT,
  transferTable: { from: '4', to: '5', covers: 2 },
}, employeeCookie);
check('transfer moves NULL-session lines when a visit is open', transferNull.status === 200 && transferNull.data.ok === true && transferNull.data.ordersMoved === 1);
const movedNull = db._db.prepare('SELECT table_no, session_id FROM orders WHERE id = ?').get('ord-b');
check('moved line is re-stamped to the moved visit', movedNull && movedNull.table_no === '5' && movedNull.session_id === 'ses-b');

// C. Stale session beside a newer open one (unique index absent, as in prod
//    without the migration): the stale line must move, not stay silent.
db._db.exec('DROP INDEX IF EXISTS table_sessions_live');
exec(`INSERT INTO table_sessions (id, merchant, table_no, mode, status, opened_ts, seen_ts)
      VALUES ('ses-old', ?, '6', 'table', 'open', ?, ?)`, MERCHANT, now - 9000, now - 9000);
exec(`INSERT INTO table_sessions (id, merchant, table_no, mode, status, opened_ts, seen_ts)
      VALUES ('ses-new', ?, '6', 'table', 'open', ?, ?)`, MERCHANT, now - 1000, now - 1000);
exec(`INSERT INTO orders (id, merchant, number, mode, table_no, total, lines, status, session_id, created_ts, updated_ts)
      VALUES ('ord-c', ?, 105, 'table', '6', 90, '[]', 'pending', 'ses-old', ?, ?)`, MERCHANT, now - 1000, now - 1000);
const transferStale = await postQueue({
  merchant: MERCHANT,
  transferTable: { from: '6', to: '7', covers: 2 },
}, employeeCookie);
check('transfer moves stale-session lines instead of reporting a silent 0', transferStale.status === 200 && transferStale.data.ok === true && transferStale.data.ordersMoved === 1);
const movedStale = db._db.prepare('SELECT table_no, session_id FROM orders WHERE id = ?').get('ord-c');
check('stale line is re-stamped to the moved visit', movedStale && movedStale.table_no === '7' && movedStale.session_id === 'ses-new');

// D. Paid lines of the current visit stay — and are reported, not hidden.
exec(`INSERT INTO table_sessions (id, merchant, table_no, mode, status, opened_ts, seen_ts)
      VALUES ('ses-d', ?, '8', 'table', 'open', ?, ?)`, MERCHANT, now - 1000, now - 1000);
exec(`INSERT INTO orders (id, merchant, number, mode, table_no, total, lines, status, session_id, created_ts, updated_ts)
      VALUES ('ord-d1', ?, 106, 'table', '8', 120, '[]', 'pending', 'ses-d', ?, ?)`, MERCHANT, now - 1000, now - 1000);
exec(`INSERT INTO orders (id, merchant, number, mode, table_no, total, lines, status, session_id, paid_ts, created_ts, updated_ts)
      VALUES ('ord-d2', ?, 107, 'table', '8', 200, '[]', 'pending', 'ses-d', ?, ?, ?)`, MERCHANT, now - 1000, now - 1000, now - 1000);
const transferPaid = await postQueue({
  merchant: MERCHANT,
  transferTable: { from: '8', to: '9', covers: 2 },
}, employeeCookie);
check('transfer moves only the unpaid line', transferPaid.status === 200 && transferPaid.data.ok === true && transferPaid.data.ordersMoved === 1);
check('paid line stays on the origin table', db._db.prepare('SELECT table_no FROM orders WHERE id = ?').get('ord-d2').table_no === '8');
check('response reports the paid line left behind', transferPaid.data.paidLeftBehind === 1);
check('response carries the moved visit id', transferPaid.data.movedSession === 'ses-d');

// E. Merge with a stale session on source: same widening, same re-stamp.
exec(`INSERT INTO table_sessions (id, merchant, table_no, mode, status, opened_ts, seen_ts)
      VALUES ('ses-e-old', ?, '4', 'table', 'open', ?, ?)`, MERCHANT, now - 9000, now - 9000);
exec(`INSERT INTO orders (id, merchant, number, mode, table_no, total, lines, status, session_id, created_ts, updated_ts)
      VALUES ('ord-e', ?, 108, 'table', '4', 45, '[]', 'pending', 'ses-e-old', ?, ?)`, MERCHANT, now - 1000, now - 1000);
exec(`INSERT INTO orders (id, merchant, number, mode, table_no, total, lines, status, session_id, paid_ts, created_ts, updated_ts)
      VALUES ('ord-ep', ?, 109, 'table', '4', 300, '[]', 'pending', 'ses-e-old', ?, ?, ?)`, MERCHANT, now - 1000, now - 1000, now - 1000);
const mergeStale = await postQueue({
  merchant: MERCHANT,
  mergeTables: { source: '4', target: '5', server: 'Yassine' },
}, employeeCookie);
check('merge moves the stale unpaid line into the target visit', mergeStale.status === 200 && mergeStale.data.ok === true && mergeStale.data.ordersMerged === 1);
const mergedStale = db._db.prepare('SELECT table_no, session_id FROM orders WHERE id = ?').get('ord-e');
check('merged line carries the target visit', mergedStale && mergedStale.table_no === '5' && mergedStale.session_id === 'ses-b');
check('merged paid line stays and is reported', db._db.prepare('SELECT table_no FROM orders WHERE id = ?').get('ord-ep').table_no === '4' && mergeStale.data.paidLeftBehind === 1);

// F. Two transfers observe the same frozen visit revision. The first immutable
// claim wins; the loser must not move lines or create an audit row of its own.
const raceTs = Date.now();
exec(`INSERT INTO table_sessions (id, merchant, table_no, mode, status, opened_ts, seen_ts)
      VALUES ('ses-race', ?, '10', 'table', 'open', ?, ?)`, MERCHANT, raceTs, raceTs);
exec(`INSERT INTO orders (id, merchant, number, mode, table_no, total, lines, status, session_id, created_ts, updated_ts)
      VALUES ('ord-race', ?, 110, 'table', '10', 35, '[]', 'pending', 'ses-race', ?, ?)`, MERCHANT, raceTs, raceTs);
const raceExpected = raceTs;
const [raceA, raceB] = await Promise.all([
  postQueue({ merchant: MERCHANT, transferTable: {
    from: '10', to: '11', covers: 2, operationId: 'same-clock-a',
    expectedSession: 'ses-race', expectedRevision: raceExpected,
  } }, employeeCookie),
  postQueue({ merchant: MERCHANT, transferTable: {
    from: '10', to: '12', covers: 2, operationId: 'same-clock-b',
    expectedSession: 'ses-race', expectedRevision: raceExpected,
  } }, employeeCookie),
]);
const raceStatuses = [raceA.status, raceB.status].sort((a, b) => a - b);
check('same-revision concurrent transfers authorize exactly one winner', raceStatuses[0] === 200 && raceStatuses[1] === 409,
  JSON.stringify([raceA.data, raceB.data]));
const raceSession = db._db.prepare('SELECT table_no, seen_ts FROM table_sessions WHERE id = ?').get('ses-race');
const raceAudit = db._db.prepare('SELECT COUNT(*) AS n FROM table_transfers WHERE merchant = ? AND from_table = ?').get(MERCHANT, '10');
const raceOrder = db._db.prepare('SELECT table_no, session_id FROM orders WHERE id = ?').get('ord-race');
const raceWinner = [raceA, raceB].find((result) => result.status === 200);
check('concurrent loser leaves no second transfer side effect', Number(raceAudit.n) === 1 && ['11', '12'].includes(raceSession.table_no)
  && raceWinner && raceOrder.table_no === raceWinner.data.toTable && raceOrder.session_id === 'ses-race',
  JSON.stringify({ raceSession, raceAudit, raceOrder }));

// G. The guest's phone says « still here » while the menu is open, and that sign
// of life is written on the visit. It is not a change to the table: whatever the
// till read a moment earlier stays true (6 moves out of 8 were refused, 24 déc. 2026).
db._db.exec('DELETE FROM table_sessions');
const seated = Date.now() - 5 * 60 * 1000;
const seat = (id, table) => exec(`INSERT INTO table_sessions (id, merchant, table_no, mode, status, opened_ts, seen_ts)
      VALUES (?, ?, ?, 'table', 'open', ?, ?)`, id, MERCHANT, table, seated, seated);
const seenOf = (id) => db._db.prepare('SELECT seen_ts FROM table_sessions WHERE id = ?').get(id).seen_ts;
const visitOf = (id) => db._db.prepare('SELECT table_no, status, closed_by FROM table_sessions WHERE id = ?').get(id);
const phoneStillHere = (id) => guestSession.onRequestGet({ env,
  request: new Request(`https://kiwi-os.com/api/order/session?merchant=${MERCHANT}&session=${id}`) });
seat('tsx-1111111111111111111111', '1');
seat('tsx-2222222222222222222222', '3');
await phoneStillHere('tsx-1111111111111111111111');
check('the phone does write its sign of life on the visit', seenOf('tsx-1111111111111111111111') > seated);
const read = { expectedSession: 'tsx-1111111111111111111111', expectedRevision: seated };
const moved = await postQueue({ merchant: MERCHANT, transferTable: { from: '1', to: '2', covers: 2, ...read } }, employeeCookie);
check('a table moves while its guest has the menu open', moved.status === 200 && visitOf('tsx-1111111111111111111111').table_no === '2', JSON.stringify(moved.data));
const merged = await postQueue({ merchant: MERCHANT, mergeTables: { source: '2', target: '3', ...read } }, employeeCookie);
check('a table merges while its guest has the menu open', merged.status === 200 && visitOf('tsx-1111111111111111111111').closed_by === 'merged-into-3', JSON.stringify(merged.data));
await phoneStillHere('tsx-2222222222222222222222');
const freed = await postQueue({ merchant: MERCHANT, closeTable: '3', closedBy: 'service', expectedSession: 'tsx-2222222222222222222222', expectedRevision: seated }, employeeCookie);
check('a table is freed while its guest has the menu open', freed.status === 200 && visitOf('tsx-2222222222222222222222').status === 'closed', JSON.stringify(freed.data));
const before = seenOf('tsx-2222222222222222222222');
seat('tsx-3333333333333333333333', '1');
await phoneStillHere('tsx-3333333333333333333333');
const fresh = seenOf('tsx-3333333333333333333333');
await phoneStillHere('tsx-3333333333333333333333');
check('and it is written once a minute, not at every beat', seenOf('tsx-3333333333333333333333') === fresh && seenOf('tsx-2222222222222222222222') === before);
// The guests who sat down since are another visit: that one is still refused.
for (const [name, body] of [
  ['moved', { transferTable: { from: '1', to: '2', covers: 2, ...read } }],
  ['merged', { mergeTables: { source: '1', target: '3', ...read } }],
  ['freed', { closeTable: '1', closedBy: 'service', ...read }],
]) {
  const other = await postQueue({ merchant: MERCHANT, ...body }, employeeCookie);
  check(`another visit is never ${name} in place of the one on screen`, other.status === 409 && visitOf('tsx-3333333333333333333333').status === 'open' && visitOf('tsx-3333333333333333333333').table_no === '1',
    JSON.stringify([other.status, other.data]));
}


console.log(failures ? `\n✗ ${failures} failure(s)\n` : `\n✓ All table transfer & merge behavioural checks green.\n`);
process.exitCode = failures ? 1 : 0;
