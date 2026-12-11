#!/usr/bin/env node
/* tools/management-discount-test.mjs · a cashier of the Management department
 * makes a discount without a manager's code, and nothing else.
 *
 * Blue Tacos, 11 Dec 2026: « Cashier dep management to apply reductions needs
 * manager's code, the code shouldn't be asked if the dep is management. Only for
 * reductions. » The team sheet holds the department; staff_pins holds the job
 * ("Caissier"). functions/auth/_dashboard-door.js › discountByDepartment reads
 * the sheet, functions/api/pin/verify.js and functions/auth/_till-shift.js apply
 * it to the discount act only. This suite holds the server side of that rule.
 */
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { onRequestPost as verifyPost } from '../functions/api/pin/verify.js';
import { tillDeviceToken } from '../functions/auth/_lib.js';
import { verifyStaffCredential } from '../functions/auth/_till-shift.js';
import { discountByDepartment } from '../functions/auth/_dashboard-door.js';
import { sealMerchantStaff } from '../functions/auth/_staff-codes.js';

const require = createRequire(import.meta.url);
void path; void fileURLToPath;
const { migrated } = require('./fixtures/migrated-tables.cjs');

const failures = [];
function check(desc, cond) {
  console.log((cond ? '  ✓ ' : '  ✗ ') + desc);
  if (!cond) failures.push(desc);
}

const AUTH_SECRET = 'mgmt-discount-secret-32-chars-long!';
const sqlite = migrated(new DatabaseSync(':memory:'));
const now = Date.now();
const M = 'tacos-test';
sqlite.prepare(`INSERT INTO merchant_config (merchant, features, account_id, name, updated_ts) VALUES (?, '{}', 'acc-1', 'Tacos Test', ?)`).run(M, now);
sqlite.prepare(`INSERT INTO staff_pins (id, merchant, pin, name, role, created_ts) VALUES
  ('pin-mc', ?, '2468', 'Sara Mgmt', 'Caissier', ?),
  ('pin-kc', ?, '1357', 'Omar Floor', 'Caissier', ?),
  ('pin-nd', ?, '8642', 'Hind Blank', 'Caissier', ?),
  ('pin-mg', ?, '9753', 'Karim Boss', 'Manager', ?),
  ('pin-twin', ?, '1111', 'Sara Mgmt', 'Caissier', ?),
  ('pin-far', 'elsewhere', '2468', 'Sara Mgmt', 'Caissier', ?)`).run(M, now, M, now, M, now, M, now, M, now, now);
const team = { members: [
  { id: 'm1', name: 'Sara Mgmt', function: 'Caissier', department: 'Management', pinCode: '2468' },
  { id: 'm2', name: 'Omar Floor', function: 'Caissier', department: 'Salle', pinCode: '1357' },
  { id: 'm3', name: 'Hind Blank', function: 'Caissier', department: '', pinCode: '8642' },
  { id: 'm4', name: 'Karim Boss', function: 'Manager', department: 'Management', pinCode: '9753' },
] };
const setTeam = (doc) => sqlite.prepare(`INSERT OR REPLACE INTO store_docs (merchant, feature, data, rev, updated_ts) VALUES (?, 'team', ?, 1, ?)`).run(M, JSON.stringify(doc), now);
setTeam(team);

const env = {
  AUTH_SECRET,
  DB: {
    prepare(query) {
      const stmt = sqlite.prepare(query);
      const bound = (params) => ({
        async first() { return stmt.get(...params); },
        async all() { return { results: stmt.all(...params) }; },
        async run() { const r = stmt.run(...params); return { meta: { changes: r.changes, last_row_id: r.lastInsertRowid }, changes: r.changes, success: true }; },
      });
      return Object.assign(bound([]), { bind: (...params) => bound(params) });
    },
    async batch(statements) {
      sqlite.exec('BEGIN');
      try { const out = []; for (const s of statements) out.push(await s.run()); sqlite.exec('COMMIT'); return out; }
      catch (e) { try { sqlite.exec('ROLLBACK'); } catch (_) {} throw e; }
    },
  },
};
const DEVICE = 'term_tacos_front';
const cookie = async () => `kiwi_till=${await tillDeviceToken(AUTH_SECRET, M, 0, DEVICE)}`;
let ip = 0;
async function verify(body) {
  const res = await verifyPost({ request: new Request('https://kiwi.test/api/pin/verify', {
    method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: await cookie(), 'CF-Connecting-IP': '10.7.0.' + (++ip) },
    body: JSON.stringify(body) }), env });
  return { status: res.status, body: await res.json().catch(() => ({})) };
}
const DISCOUNT = { kind: 'discount', pct: 15 };

console.log('\n1 · The rule reads the team sheet, linked by the code, never by the name');
check('a Caissier of the Management department counts', await discountByDepartment(env, M, { id: 'pin-mc' }));
check('a Caissier of the floor does not', !(await discountByDepartment(env, M, { id: 'pin-kc' })));
check('an empty department does not count', !(await discountByDepartment(env, M, { id: 'pin-nd' })));
check('a till row named like a Management member, whose code is on no sheet line, does not count', !(await discountByDepartment(env, M, { id: 'pin-twin', name: 'Sara Mgmt' })));
check('the same code in another store does not count here', !(await discountByDepartment(env, M, { id: 'pin-far' })));
check('an unknown row does not count', !(await discountByDepartment(env, M, { id: 'pin-none' })));

console.log('\n2 · Her own code approves a discount, and only a discount');
const typed = await verify({ merchant: M, pin: '2468', action: DISCOUNT });
check('the discount is granted by the server', typed.status === 200 && typed.body.permission && typed.body.permission.id === 'sales.discount' && typed.body.permission.granted === true);
check('and signed like a manager\'s approval', !!typed.body.actProof);
const floor = await verify({ merchant: M, pin: '1357', action: DISCOUNT });
check('a floor cashier\'s code still does not approve a discount', floor.status === 200 && floor.body.permission && floor.body.permission.granted === false && !floor.body.actProof);
const cash = await verify({ merchant: M, pin: '2468', action: { kind: 'cash', amountCents: 5000, move: 'out' } });
check('her code does not approve a cash withdrawal', cash.status === 200 && cash.body.permission && cash.body.permission.granted === false && !cash.body.actProof);
const drawer = await verify({ merchant: M, pin: '2468', action: { kind: 'drawer' } });
check('nor opening the drawer', drawer.status === 200 && drawer.body.permission && drawer.body.permission.granted === false);
const refund = await verify({ merchant: M, pin: '2468', action: { kind: 'refund', refundId: 'r-1', originalSaleId: 's-1', amountCents: 100, refundMethod: 'cash' } });
check('nor a refund', refund.status === 200 && !refund.body.approval);

console.log('\n3 · Her unlock gives a shift proof that covers the discount alone');
const open = await verify({ merchant: M, pin: '2468' });
const shift = open.body.shiftProof;
check('opening the till hands her a shift proof', open.status === 200 && /^ks1\./.test(shift || ''));
const viaShift = await verify({ merchant: M, pin: shift, action: DISCOUNT });
check('the discount goes through on the proof, no pad', viaShift.status === 200 && viaShift.body.permission && viaShift.body.permission.granted === true && !!viaShift.body.actProof);
const shiftCash = await verify({ merchant: M, pin: shift, action: { kind: 'cash', amountCents: 5000, move: 'out' } });
check('the proof is refused for cash: the pad opens as before', shiftCash.status === 403 && shiftCash.body.error === 'manager-required');
const shiftGeneric = await verify({ merchant: M, pin: shift, action: { kind: 'manager-op' } });
check('and for a generic manager act', shiftGeneric.status === 403);
const req = new Request('https://kiwi.test/x', { headers: { Cookie: await cookie() } });
check('verifyStaffCredential without an act kind refuses it', !(await verifyStaffCredential(req, env, M, shift)).ok);
const twin = await verify({ merchant: M, pin: '1111', action: DISCOUNT });
check('the homonym\'s own code does not approve a discount', twin.status === 200 && twin.body.permission && twin.body.permission.granted === false);
const ended = await verify({ merchant: M, pin: shift, action: { kind: 'end-shift' } });
check('her till locking ends her proof on the server', ended.status === 200 && ended.body.ended === true);
const after = await verify({ merchant: M, pin: shift, action: DISCOUNT });
check('and the ended proof covers nothing any more', after.status === 401);
const floorOpen = await verify({ merchant: M, pin: '1357' });
check('a floor cashier\'s unlock gets no shift proof', floorOpen.status === 200 && !floorOpen.body.shiftProof);

console.log('\n4 · The sheet is read again at every use');
const again = await verify({ merchant: M, pin: '2468' });
setTeam({ members: team.members.map((m) => m.id === 'm1' ? { ...m, department: 'Salle' } : m) });
const moved = await verify({ merchant: M, pin: again.body.shiftProof, action: DISCOUNT });
check('moved out of Management, her proof no longer covers a discount', moved.status === 403);
const movedCode = await verify({ merchant: M, pin: '2468', action: DISCOUNT });
check('and neither does her code', movedCode.status === 200 && movedCode.body.permission && movedCode.body.permission.granted === false);
setTeam(team);

console.log('\n4b · Sealed codes, as in production');
await sealMerchantStaff(env, M);
check('the till rows are sealed', !sqlite.prepare("SELECT 1 FROM staff_pins WHERE merchant = ? AND pin IN ('2468','1357')").get(M));
check('the link by code still finds her sheet line', await discountByDepartment(env, M, { id: 'pin-mc' }));
check('and still refuses the floor cashier', !(await discountByDepartment(env, M, { id: 'pin-kc' })));
const sealed = await verify({ merchant: M, pin: '2468', action: DISCOUNT });
check('her code approves the discount on sealed rows', sealed.status === 200 && sealed.body.permission && sealed.body.permission.granted === true);

console.log('\n5 · A real manager keeps the old rule');
const boss = await verify({ merchant: M, pin: '9753', action: { kind: 'cash', amountCents: 5000, move: 'out' } });
check('the manager still approves cash', boss.status === 200 && boss.body.permission && boss.body.permission.granted === true);

if (failures.length) { console.log(`\n✗ ${failures.length} failure(s)`); process.exit(1); }
console.log('\n✓ management discount: department rule holds');
