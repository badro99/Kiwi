#!/usr/bin/env node
/* tools/shared-team-test.mjs · one team, two shops, one card each.
 *
 * Browse and Sweet Browse (25 Dec 2026): the same people work both tills. God
 * mode's `features.sharedTeam` on ONE shop lets its till recognise the staff of
 * the other shops of the SAME account (functions/auth/_shared-team.js). Off,
 * missing or unreadable, nothing changes for anybody. This suite drives the real
 * routes (/api/pin/verify, /api/config) and holds the ways in that must stay shut.
 */
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { DatabaseSync } from 'node:sqlite';
import { onRequestPost as verifyPost } from '../functions/api/pin/verify.js';
import { onRequestGet as configGet } from '../functions/api/config.js';
import { watchConfig } from '../functions/api/_config-moved.js';
import { hostsOf } from '../functions/auth/_shared-team.js';
import { tillDeviceToken } from '../functions/auth/_lib.js';

const require = createRequire(import.meta.url);
const { migrated } = require('./fixtures/migrated-tables.cjs');

const failures = [];
function check(desc, cond) {
  console.log((cond ? '  ✓ ' : '  ✗ ') + desc);
  if (!cond) failures.push(desc);
}

const AUTH_SECRET = 'shared-team-secret-32-chars-long!';
const sqlite = migrated(new DatabaseSync(':memory:'));
const now = Date.now();
sqlite.prepare(`INSERT INTO merchant_config (merchant, features, account_id, name, type, updated_ts) VALUES
  ('main-cafe', '{}', 'acc-1', 'Main Café', 'restaurant', ?),
  ('sweet-cafe', '{}', 'acc-1', 'Sweet Café', 'restaurant', ?),
  ('third-cafe', '{}', 'acc-1', 'Third Café', 'restaurant', ?),
  ('rival', '{"sharedTeam":true}', 'acc-2', 'Rival', 'restaurant', ?),
  ('orphan', '{"sharedTeam":true}', NULL, 'Orphan', 'restaurant', ?),
  ('orphan-two', '{}', NULL, 'Orphan Two', 'restaurant', ?)`).run(now, now, now, now, now, now);
const pin = sqlite.prepare('INSERT INTO staff_pins (id, merchant, pin, name, role, created_ts) VALUES (?, ?, ?, ?, ?, ?)');
pin.run('pin-own', 'main-cafe', '1111', 'Omar O.', 'proprietaire', now);
pin.run('pin-mgr', 'main-cafe', '2222', 'Hana M.', 'Manager', now + 1);
pin.run('pin-cash', 'main-cafe', '3333', 'Sara C.', 'Caissier', now + 2);
pin.run('pin-left', 'main-cafe', '4444', 'Left L.', 'Caissier', now + 3);
pin.run('pin-cook', 'main-cafe', '5555', 'Cook K.', 'Cuisinier', now + 4);
pin.run('pin-orphan', 'orphan-two', '7777', 'Lost P.', 'Caissier', now + 5);

const DB = {
  prepare(query) {
    const stmt = sqlite.prepare(query);
    const bound = (params) => ({
      async first() { return stmt.get(...params) || null; },
      async all() { return { results: stmt.all(...params) }; },
      async run() { const r = stmt.run(...params); return { meta: { changes: r.changes }, success: true }; },
    });
    return Object.assign(bound([]), { bind: (...params) => bound(params) });
  },
  async batch(list) { const out = []; for (const s of list) out.push(await s.run()); return out; },
};
const env = { AUTH_SECRET, DB };

let n = 0;
const cookie = async (merchant) => `kiwi_till=${await tillDeviceToken(AUTH_SECRET, merchant, 0, 'term_' + merchant.replace(/-/g, '_') + '_' + (++n))}`;
async function verify(merchant, code, extra = {}, from = merchant) {
  const res = await verifyPost({ env, request: new Request('https://kiwi.test/api/pin/verify', {
    method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: await cookie(from), 'CF-Connecting-IP': '10.8.0.' + n },
    body: JSON.stringify({ merchant, pin: code, ...extra }) }) });
  sqlite.exec("DELETE FROM pair_attempts");   // the limiter has its own suites
  return { status: res.status, body: await res.json().catch(() => ({})) };
}
async function roster(merchant, from = merchant) {
  const res = await configGet({ env, request: new Request('https://kiwi.test/api/config?merchant=' + merchant, { headers: from ? { Cookie: await cookie(from) } : {} }) });
  return (await res.json()).pins;
}
const share = (merchant, features) => sqlite.prepare('UPDATE merchant_config SET features = ? WHERE merchant = ?').run(features, merchant);
const names = (list) => list.map((p) => p.name).join(', ');

console.log('\n1 · Off, nothing changes');
check('a cashier of the other shop is refused', (await verify('sweet-cafe', '3333')).status === 401);
check('a manager of the other shop still opens it, as before', (await verify('sweet-cafe', '2222')).status === 200);
check('the list stays empty', (await roster('sweet-cafe')).length === 0);
for (const bad of ['{"sharedTeam":false}', '{"sharedTeam":"true"}', '{"sharedTeam":1}', 'not json', '']) {
  share('sweet-cafe', bad);
  check(`${JSON.stringify(bad)} counts as off`, (await verify('sweet-cafe', '3333')).status === 401 && (await roster('sweet-cafe')).length === 0);
}

console.log('\n2 · On, the same people with the same codes');
share('sweet-cafe', '{"sharedTeam":true}');
const sara = await verify('sweet-cafe', '3333');
check('the cashier opens the till under their own name', sara.status === 200 && sara.body.staff.name === 'Sara C.' && sara.body.staff.role === 'Caissier');
check('with the proofs a handover and a sale need', !!sara.body.actorProof && !!sara.body.sellerProof);
check('no code comes back', !JSON.stringify(sara.body).includes('3333'));
check('a wrong code stays refused', (await verify('sweet-cafe', '9876')).status === 401);
check('a cook still does not open a till', (await verify('sweet-cafe', '5555')).status === 401);
const list = await roster('sweet-cafe');
check('the handover list shows the team, without the cook: ' + names(list), names(list) === 'Omar O., Hana M., Sara C., Left L.');
check('id, name and role only', list.every((p) => Object.keys(p).sort().join() === 'id,name,role'));
check('the name on the list is the name the code answers', list.some((p) => p.name === sara.body.staff.name));

console.log('\n3 · A cashier stays a cashier');
for (const kind of ['discount', 'cancel', 'drawer']) {
  const act = await verify('sweet-cafe', '3333', { action: { kind } });
  check(`no approval for « ${kind} »`, !(act.body.permission && act.body.permission.granted) && !act.body.approval && !act.body.actProof);
}
check('no manager shift proof', !sara.body.shiftProof);

console.log('\n4 · One way, one account');
check('the shop that lends its team gets nothing new', names(await roster('main-cafe')) === 'Omar O., Hana M., Sara C., Left L.');
check('a third shop of the account, not switched on, is untouched', (await verify('third-cafe', '3333')).status === 401 && (await roster('third-cafe')).length === 0);
check('a rival with the switch on sees nobody and opens to nobody', (await verify('rival', '3333')).status === 401 && (await verify('rival', '2222')).status === 401 && (await roster('rival')).length === 0);
check('a shop without an account shares with no one', (await verify('orphan', '7777')).status === 401 && (await roster('orphan')).length === 0);
check('a rival till cannot read the shared list', (await roster('sweet-cafe', 'rival')).length === 0);
check('nor can a stranger', (await roster('sweet-cafe', '')).length === 0);
check('a rival till cannot try codes here', (await verify('sweet-cafe', '3333', {}, 'rival')).status === 403);

console.log('\n5 · Changes in the home shop follow');
sqlite.exec("UPDATE staff_pins SET pin = '3434' WHERE id = 'pin-cash'");
check('a new code works, the old one stops', (await verify('sweet-cafe', '3434')).status === 200 && (await verify('sweet-cafe', '3333')).status === 401);
sqlite.exec("DELETE FROM staff_pins WHERE id = 'pin-left'");
check('someone removed is out, of the list too', (await verify('sweet-cafe', '4444')).status === 401 && !names(await roster('sweet-cafe')).includes('Left'));
sqlite.prepare("INSERT INTO store_docs (merchant, feature, data, rev, updated_ts) VALUES ('main-cafe', 'team', ?, 1, ?)").run(JSON.stringify({
  members: [{ id: 'mem-sara', firstName: 'Sara', lastName: 'C.', pinCode: '3434', function: 'Caissier', endDate: '2020-01-01', accessEnds: now - 86400000, lastDay: '2020-01-01' }],
  removed: [{ id: 'mem-sara', at: now - 86400000 }], accessEnds: 1 }), now);
check('someone whose last day is past is out as well', (await verify('sweet-cafe', '3434')).status === 401 && !names(await roster('sweet-cafe')).includes('Sara'));
sqlite.exec("DELETE FROM store_docs WHERE feature = 'team'");

console.log('\n6 · Same digits, same names');
pin.run('pin-third', 'third-cafe', '3434', 'Other Person', 'Caissier', now + 6);
check('two different people with one code: nobody is guessed', (await verify('sweet-cafe', '3434')).status === 401);
sqlite.exec("UPDATE staff_pins SET name = 'SARA C.' WHERE id = 'pin-third'");
check('the same person filed in two shops gets in, listed once', (await verify('sweet-cafe', '3434')).status === 200 && (await roster('sweet-cafe')).filter((p) => /sara/i.test(p.name)).length === 1);
pin.run('pin-here', 'sweet-cafe', '3434', 'Local Person', 'Caissier', now + 7);
check("this shop's own code comes first", (await verify('sweet-cafe', '3434')).body.staff.name === 'Local Person');
check('its own people head the list', (await roster('sweet-cafe'))[0].name === 'Local Person');

console.log('\n7 · The other till hears about it');
check('only shops switched on are told', (await hostsOf(env, 'main-cafe')).join() === 'sweet-cafe' && (await hostsOf(env, 'rival')).length === 0 && (await hostsOf(env, 'orphan')).length === 0);
const moved = await watchConfig(env, 'main-cafe', { pins: [] });
await moved();
check('announcing never throws without a live line', true);

console.log('\n8 · A silent database lets nobody extra in');
const quiet = { AUTH_SECRET, DB: { ...DB, prepare(q) { if (/SELECT features FROM merchant_config/.test(q)) throw new Error('down'); return DB.prepare(q); } } };
sqlite.exec("DELETE FROM staff_pins WHERE id IN ('pin-here', 'pin-third')");
const res = await verifyPost({ env: quiet, request: new Request('https://kiwi.test/api/pin/verify', { method: 'POST',
  headers: { 'Content-Type': 'application/json', Cookie: await cookie('sweet-cafe') }, body: JSON.stringify({ merchant: 'sweet-cafe', pin: '3434' }) }) });
check('the cashier is refused, not let in', res.status === 401);

console.log('\n9 · The switch is in God mode, off by default');
const kit = fs.readFileSync(new URL('../assets/admin/console-kit.js', import.meta.url), 'utf8');
check('declared off', /key:'sharedTeam'[^\n]*off:true/.test(kit));

if (failures.length) { console.log(`\n✗ ${failures.length} failure(s)`); process.exit(1); }
console.log('\n✓ shared team');
