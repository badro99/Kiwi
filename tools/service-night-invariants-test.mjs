#!/usr/bin/env node
/* Service night · the judge is judged.
 *
 * tools/service-night.mjs (npm run sim:saturday) plays a whole restaurant
 * night and ends on tools/service-night/invariants.mjs. That run takes
 * minutes and a browser, so it is not in the gate; its judge is. A judge that
 * quietly stopped seeing a double sale or a lost kitchen ticket would make
 * every later night « green » for nothing. This suite feeds the judge a tiny
 * hand-built night (sqlite in memory, the columns it reads) with one defect of
 * each kind, and checks each is named, then the same night without defects
 * passes. It also checks the ESC/POS decoder the fake print bridges use. */
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { escposText } from './service-night/devices.mjs';
import { checkNight, parseKitchenTicket } from './service-night/invariants.mjs';
import { PRINTERS } from './service-night/stack.mjs';

let n = 0;
const ok = (name, fn) => { fn(); n++; console.log('  ✓ ' + name); };

/* ESC/POS: an init, a code page, bold on/off, a cut; text kept, commands gone. */
ok('escposText keeps the words and drops the printer commands', () => {
  const bytes = Buffer.concat([
    Buffer.from([0x1b, 0x40, 0x1b, 0x74, 19, 0x1b, 0x45, 1]), Buffer.from('CUISINE\n', 'latin1'),
    Buffer.from([0x1b, 0x45, 0]), Buffer.from('Table 3 · #12\n', 'latin1'), Buffer.from('2× Tajine poulet\n', 'latin1'),
    Buffer.from([0x1d, 0x56, 0x42, 0]),
  ]);
  assert.equal(escposText(bytes), 'CUISINE\nTable 3 · #12\n2× Tajine poulet');
});

ok('parseKitchenTicket reads station, number, table and lines', () => {
  const t = parseKitchenTicket({ target: { ip: PRINTERS.bar }, text: 'BAR\nTable 3 · #12\n2× Thé menthe\n1× Eau minérale' });
  assert.deepEqual({ station: t.station, number: t.number, table: t.table }, { station: 'bar', number: 12, table: '3' });
  assert.deepEqual(t.items, [{ qty: 2, name: 'Thé menthe' }, { qty: 1, name: 'Eau minérale' }]);
});

function night() {
  const db = new DatabaseSync(':memory:');
  db.exec(`CREATE TABLE orders (id TEXT, merchant TEXT, number INTEGER, mode TEXT, table_no TEXT, session_id TEXT, status TEXT,
             total REAL, lines TEXT, paid_ts INTEGER, cancel_ts INTEGER, created_ts INTEGER);
           CREATE TABLE sales (id TEXT, merchant TEXT, amount_cents INTEGER, method TEXT, label TEXT, ts INTEGER, void_ts INTEGER, session_id TEXT);
           CREATE TABLE table_sessions (id TEXT, merchant TEXT, status TEXT, closed_by TEXT);`);
  const m = 'test-nuit';
  db.prepare("INSERT INTO table_sessions VALUES ('v1', ?, 'closed', 'till'), ('v2', ?, 'open', NULL)").run(m, m);
  const lines = JSON.stringify([{ name: 'Tajine poulet', qty: 1 }, { name: 'Thé menthe', qty: 2 }]);
  db.prepare("INSERT INTO orders VALUES ('o1', ?, 1, 'table', '3', 'v1', 'accepted', 102.5, ?, 1, NULL, 1)").run(m, lines);
  db.prepare("INSERT INTO sales VALUES ('s1', ?, 10250, 'card', 'Table 3 #1', 2, NULL, 'v1')").run(m);
  db.prepare("INSERT INTO sales VALUES ('s2', ?, 7800, 'cash', 'À emporter #2', 3, NULL, NULL)").run(m);
  const printed = [
    { kind: 'kitchen', target: { ip: PRINTERS.cuisine }, text: 'CUISINE\nTable 3 · #1\n1× Tajine poulet' },
    { kind: 'kitchen', target: { ip: PRINTERS.bar }, text: 'BAR\nTable 3 · #1\n2× Thé menthe' },
  ];
  const parties = [{ id: 1, kind: 'table', table: '3', sessionId: 'v1', paid: true, tenders: 1 }, { id: 2, kind: 'takeaway', paid: true, cents: 7800 }];
  return { db, merchant: m, printed, parties };
}
const verdict = (res, id) => res.find((r) => r.id === id);

ok('a clean night passes every invariant it was given', () => {
  const res = checkNight({ ...night(), dashboard: { cents: 18050, count: 2, refundCents: 0 }, tillReports: [{ who: 'caisse', net: 18050, want: 18050 }],
    floorAfterJump: { server: { 3: 'khawya' }, devices: {} }, zReports: [{ who: 'caisse', ok: true, detail: 'matched' }] });
  for (const r of res) assert.ok(r.ok, r.id + ' · ' + r.detail.join(' / '));
});

ok('I1 names a table paid twice', () => {
  const x = night();
  x.db.prepare("INSERT INTO sales VALUES ('s3', ?, 10250, 'card', 'Table 3 #1', 4, NULL, 'v1')").run(x.merchant);
  const r = verdict(checkNight(x), 'I1');
  assert.equal(r.ok, false);
  assert.match(r.detail.join('\n'), /2 sales for 1 intended tender/);
});

ok('I1 ignores a voided duplicate', () => {
  const x = night();
  x.db.prepare("INSERT INTO sales VALUES ('s3', ?, 10250, 'card', 'Table 3 #1', 4, 5, 'v1')").run(x.merchant);
  assert.equal(verdict(checkNight(x), 'I1').ok, true);
});

ok('I2 names a ticket printed twice and one never printed', () => {
  const x = night();
  x.printed.push({ ...x.printed[0] });
  x.printed.splice(1, 1);
  const r = verdict(checkNight(x), 'I2');
  assert.equal(r.ok, false);
  assert.match(r.detail.join('\n'), /#1 at cuisine printed 2 times/);
  assert.match(r.detail.join('\n'), /no bar ticket ever printed/);
});

ok('I2 accepts a ticket printed offline as « #L<n> », and names a bare local number', () => {
  const x = night();
  x.printed[0] = { kind: 'kitchen', target: { ip: PRINTERS.cuisine }, text: 'CUISINE\nTable 3 · #L7\n1× Tajine poulet' };
  assert.equal(verdict(checkNight(x), 'I2').ok, true, 'the provisional ticket counts for order #1');
  x.printed[0] = { kind: 'kitchen', target: { ip: PRINTERS.cuisine }, text: 'CUISINE\nTable 3 · #7\n1× Tajine poulet' };
  assert.match(verdict(checkNight(x), 'I2').detail.join('\n'), /order #1 \(table 3\): no cuisine ticket ever printed/);
});

ok('I2 names a dish printed at the wrong station', () => {
  const x = night();
  x.printed[1] = { kind: 'kitchen', target: { ip: PRINTERS.cuisine }, text: 'CUISINE\nTable 3 · #1\n2× Thé menthe' };
  assert.match(verdict(checkNight(x), 'I2').detail.join('\n'), /belongs to bar/);
});

ok('I3 names a visit closed with an unpaid order', () => {
  const x = night();
  x.db.prepare("INSERT INTO orders VALUES ('o2', ?, 2, 'table', '3', 'v1', 'accepted', 22.5, '[]', NULL, NULL, 5)").run(x.merchant);
  assert.match(verdict(checkNight(x), 'I3').detail.join('\n'), /visit closed \(till\) with order #2 unpaid/);
});

ok('I4 names a dashboard or till total off by one centime', () => {
  const res = checkNight({ ...night(), dashboard: { cents: 18049, count: 2 }, tillReports: [{ who: 'caisse', net: 18051, want: 18050 }] });
  const d = verdict(res, 'I4').detail.join('\n');
  assert.match(d, /dashboard/);
  assert.match(d, /caisse « Rapport du jour »: 180,51 MAD, server says 180,50/);
});

ok('I5 and I6 report what the closing saw', () => {
  const res = checkNight({ ...night(), zReports: [{ who: 'caisse 2', ok: false, detail: 'Z mismatch' }], floorAfterJump: { server: { 4: 'khlass' }, devices: { caisse: { 5: 'khlass' } } } });
  assert.equal(verdict(res, 'I5').ok, false);
  assert.equal(verdict(res, 'I6').detail.length, 2);
});

console.log(`service-night invariants: ${n} checks passed`);
