#!/usr/bin/env node
/* Somebody leaves: what the server keeps, and the doors that close.
 *
 * Removing a person used to erase them, and their pay with them, from every
 * month they had worked. The `team` document now keeps them in `former`
 * (assets/team/former.js). The server holds that promise whatever sends the
 * document (functions/api/_team-former.js): today's dashboard, an iPhone app
 * that still carries last month's code, or a till.
 *
 * And a last day in the future closes by itself: the code works until the end
 * of that business day, then nowhere, even if nobody opens a dashboard.
 *
 * Real routes, real schema. The codes are made up for the run, never printed. */
import assert from 'node:assert/strict';
import path from 'node:path';
import { randomInt } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { fixture } from './server-money-fixture.mjs';
import { makeSession, SESS_COOKIE, TILL_COOKIE, tillToken, tillDeviceToken, verifyStaffPin, teamRemovedIds, findEmployeeCredential, activeEmployee, employeeToken, EMPLOYEE_COOKIE } from '../functions/auth/_lib.js';
import { hashStaffCode, staffRowsOf } from '../functions/auth/_staff-codes.js';
import { discountByDepartment } from '../functions/auth/_dashboard-door.js';
import { onRequestGet as storeGet, onRequestPost as storePost } from '../functions/api/store.js';
import { onRequestGet as configGet } from '../functions/api/config.js';
import { onRequestGet as liveGet } from '../functions/api/team/live.js';
import { onRequestGet as employeeGet, onRequestPost as employeePost } from '../functions/api/employee.js';
import { readTeamMembers } from '../functions/api/_seller.js';
import { commissionsReport } from '../functions/api/_commissions.js';
import { foldToTeam } from '../functions/api/_till-payee.js';
import { onRequest as gate } from '../functions/_middleware.js';
import { onRequestPost as pinVerify } from '../functions/api/pin/verify.js';
import { onRequestPost as faceUnlock } from '../functions/api/pin/face.js';
import { onRequestPost as configPost } from '../functions/api/config.js';
import { sessionTier } from '../functions/auth/_session-tier.js';
import { verifyStaffCredential } from '../functions/auth/_till-shift.js';

const ROOT = process.env.KIWI_ROOT || path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let passed = 0, failed = 0;
const ok = async (label, fn) => {
  try { await fn(); passed++; console.log('  ✓ ' + label); } catch (e) { failed++; console.log(`  ✗ ${label}\n      ${String(e && e.message).split('\n').slice(0, 8).join('\n      ')}`); }
};
console.log('■ Quitter l\'équipe (tools/team-former-test.mjs)');

let NOW = Date.parse('2026-12-20T12:00:00Z');
const RealDate = Date.now; Date.now = () => NOW;
const at = (text) => { NOW = Date.parse(text + ':00Z'); };
const f = await fixture(ROOT), M = f.merchant, S = f.env.AUTH_SECRET;
/* The real database answers with promises; the shared bench answers at once. */
const prepare = f.env.DB.prepare; f.env.DB.prepare = (q) => { const s = prepare(q), { first, all } = s; return Object.assign(s, { first: async () => first(), all: async () => all() }); };
f.sql.prepare("UPDATE merchant_config SET timezone = 'UTC', business_cutoff = 5 WHERE merchant = ?").run(M);
const cookies = {
  owner: `${SESS_COOKIE}=${await makeSession('money-owner', S)}`,
  till: `${TILL_COOKIE}=${await tillToken(S, M)}`,
};
const used = new Set();
const newCode = () => { let c; do c = String(randomInt(1000, 10000)); while (used.has(c) || /^(\d)\1{3}$/.test(c)); used.add(c); return c; };
const CODE = { boss: newCode(), amal: newCode(), karim: newCode(), hind: newCode(), sami: newCode() };

const read = async (who = 'owner') => {
  const r = await storeGet({ env: f.env, request: new Request(`https://kiwi.test/api/store?merchant=${M}&feature=team&former=1`, { headers: { Cookie: cookies[who], 'CF-Connecting-IP': '10.1.0.1' } }) });
  return r.json();
};
const post = async (data, who = 'owner') => {
  const { rev } = await read(who);
  const r = await storePost({ env: f.env, request: new Request('https://kiwi.test/api/store', { method: 'POST', headers: { Cookie: cookies[who], 'Content-Type': 'application/json', 'CF-Connecting-IP': '10.1.0.1' }, body: JSON.stringify({ merchant: M, feature: 'team', baseRev: rev || 0, data }) }) });
  const body = await r.json();
  assert.equal(r.status, 200, JSON.stringify(body).slice(0, 160));
  return (await read()).data;
};
const person = (id, firstName, fn, more = {}) => ({ id, firstName, lastName: 'Test', email: id + '@example.test', phone: '0600000000', address: 'rue', cin: 'X1', function: fn, department: 'Salle', contract: 'CDI', startDate: '2026-01-01',
  venueSlug: M, pinCode: CODE[id], password: CODE[id], baseSalary: 4000, hourlyRate: 20, contractHours: 44, authVersion: 0, ...more });
const TEAM = () => [person('boss', 'Badia', 'Propriétaire'), person('amal', 'Amal', 'Caissier', { department: 'Management' }), person('karim', 'Karim', 'Manager', { department: 'Management' }), person('hind', 'Hind', 'Serveur')];
const HOURS = () => ({ amal: { '2026-11-03': 8 }, karim: { '2026-11-03': 8, '2026-12-19': 6 }, hind: { '2026-12-01': 5 } });
async function start(members = TEAM(), more = {}) {
  f.sql.exec("DELETE FROM store_docs; DELETE FROM staff_pins; DELETE FROM employee_auth_versions; DELETE FROM pair_attempts;");
  const doc = await post({ members, hours: HOURS(), removed: [], shifts: {}, planning: {}, locks: {}, ...more });
  for (const m of members) f.sql.prepare('INSERT INTO staff_pins (id, merchant, pin, name, role, created_ts) VALUES (?, ?, ?, ?, ?, ?)').run('st-' + m.id, M, await hashStaffCode(f.env, M, CODE[m.id]), m.firstName + ' Test', m.function, NOW);
  return doc;
}
const without = (doc, id) => doc.members.filter((m) => m.id !== id);
/* What an app from before 25 December sends back: it knows neither `former` nor the hours of people it does not list. */
const oldApp = (doc) => { const { former, ...rest } = JSON.parse(JSON.stringify(doc)); const ids = new Set(rest.members.map((m) => m.id)); rest.hours = Object.fromEntries(Object.entries(rest.hours || {}).filter(([id]) => ids.has(id))); return rest; };
const ids = (list) => (list || []).map((m) => m.id);
const leaving = (doc, id, lastDay) => ({ ...doc, members: doc.members.map((m) => (m.id === id ? { ...m, lastDay } : m)) });
const stored = () => JSON.parse(f.sql.prepare("SELECT data FROM store_docs WHERE feature = 'team'").get().data);

console.log('· ce que le serveur garde');
await ok('removed today: they leave the team, their pay and their hours stay, no code nor phone number with them', async () => {
  const doc = await start();
  const former = [{ ...doc.members[2], lastDay: '2026-12-20', at: NOW }].map(({ pinCode, password, email, phone, address, cin, ...m }) => m);
  const saved = await post({ ...doc, members: without(doc, 'karim'), former, removed: [{ id: 'karim', ts: NOW }] });
  assert.deepEqual(ids(saved.members), ['boss', 'amal', 'hind']);
  assert.deepEqual(saved.former.map((m) => [m.id, m.baseSalary, m.lastDay]), [['karim', 4000, '2026-12-20']]);
  assert.deepEqual(saved.hours.karim, { '2026-11-03': 8, '2026-12-19': 6 });
});
await ok('removed from an old app, which knows nothing of all this: the pay and the hours stay too', async () => {
  const doc = await start(), sent = oldApp({ ...doc, members: without(doc, 'karim'), removed: [{ id: 'karim', ts: NOW }] });
  assert.equal(sent.hours.karim, undefined);
  const saved = await post(sent), k = saved.former[0];
  assert.deepEqual([k.id, k.firstName, k.baseSalary, k.hourlyRate, k.contract, k.lastDay, k.at], ['karim', 'Karim', 4000, 20, 'CDI', '2026-12-20', NOW]);
  assert.deepEqual(saved.hours.karim, { '2026-11-03': 8, '2026-12-19': 6 });
  const kept = JSON.stringify(stored().former);
  for (const secret of ['pinCode', 'password', 'phone', 'address', 'cin', 'email', 'e1$', CODE.karim]) assert.ok(!kept.includes(secret), 'nothing private is kept');
  /* The same old app saves something else later. */
  const later = await post(oldApp({ ...saved, members: saved.members.map((m) => (m.id === 'amal' ? { ...m, phone: '0611' } : m)) }));
  assert.deepEqual(ids(later.former), ['karim']);
  assert.deepEqual(later.hours.karim, { '2026-11-03': 8, '2026-12-19': 6 });
});
await ok('a removal at 2 am belongs to the evening before', async () => {
  const doc = await start(); at('2026-12-21T02:00');
  const saved = await post(oldApp({ ...doc, members: without(doc, 'karim'), removed: [{ id: 'karim', ts: NOW }] }));
  assert.equal(saved.former[0].lastDay, '2026-12-20');
  at('2026-12-20T12:00');
});
await ok('removed from an old app after a last day already set: that day stays; a clock that runs ahead does not give a day to come', async () => {
  const doc = await post(leaving(await start(), 'karim', '2026-12-24')); at('2026-12-27T12:00');
  const saved = await post(oldApp({ ...doc, members: without(doc, 'karim'), removed: [{ id: 'karim', ts: NOW }] }));
  assert.equal(saved.former[0].lastDay, '2026-12-24');
  const more = await post(oldApp({ ...saved, members: without(saved, 'hind'), removed: [...saved.removed, { id: 'hind', ts: NOW + 5 * 864e5 }] })), hind = more.former.find((m) => m.id === 'hind');
  assert.deepEqual([hind.lastDay, hind.at], ['2026-12-27', NOW]);
  at('2026-12-20T12:00');
});
await ok('« Ajouté par erreur »: nothing is kept, and an old copy does not bring them back', async () => {
  const doc = await start();
  const saved = await post({ ...doc, members: without(doc, 'karim'), former: [], removed: [{ id: 'karim', ts: NOW, erased: true }], hours: { ...doc.hours, karim: undefined } });
  assert.deepEqual(saved.former, []);
  const again = await post({ ...oldApp(doc), former: [{ id: 'karim', firstName: 'Karim', lastDay: '2026-12-20', at: NOW + 5, baseSalary: 4000 }] });
  assert.deepEqual([ids(again.members), ids(again.former), again.hours.karim], [['boss', 'amal', 'hind'], [], undefined]);
  assert.equal(again.removed.find((r) => r.id === 'karim').erased, true);
});
await ok('somebody who already left can be erased, and a wrong last day corrected', async () => {
  const doc = await start(), gone = await post(oldApp({ ...doc, members: without(doc, 'karim'), removed: [{ id: 'karim', ts: NOW }] }));
  at('2026-12-20T13:00');
  const fixed = await post({ ...gone, former: [{ ...gone.former[0], lastDay: '2026-12-10', at: NOW }] });
  assert.equal(fixed.former[0].lastDay, '2026-12-10');
  const stale = await post({ ...fixed, former: gone.former });
  assert.equal(stale.former[0].lastDay, '2026-12-10', 'an older copy does not undo it');
  const erased = await post({ ...fixed, former: [], removed: [{ id: 'karim', ts: NOW, erased: true }] });
  assert.deepEqual([erased.former, erased.hours.karim], [[], undefined]);
  at('2026-12-20T12:00');
});
await ok('people removed before this change are not invented back', async () => {
  const doc = await start(TEAM().slice(0, 2), { removed: [{ id: 'old', ts: NOW - 9e9 }], hours: {} });
  assert.deepEqual([doc.former || [], doc.removed], [[], [{ id: 'old', ts: NOW - 9e9 }]]);
});
await ok('a till sees neither the people who left, nor a pay history, nor a last day', async () => {
  const doc = await start();
  await post({ ...doc, members: doc.members.map((m) => (m.id === 'amal' ? { ...m, payHistory: [{ before: '2026-11', baseSalary: 3000 }], commissionRate: 8, rateHistory: [{ before: '2026-11', commissionRate: 5 }, { commissionRate: 8 }], lastDay: '2026-12-31' } : m)), former: [{ id: 'x', firstName: 'Xavier', baseSalary: 1, lastDay: '2026-10-01', at: 1 }] });
  const text = JSON.stringify((await read('till')).data);
  assert.ok(stored().accessEnds.amal);
  for (const word of ['former', 'Xavier', 'payHistory', 'rateHistory', 'lastDay', 'accessEnds', 'baseSalary']) assert.ok(!text.includes(word), word);
  assert.ok(text.includes('Amal'));
});

await ok('an app that does not ask for the people who left is not sent them, nor what the server keeps for itself', async () => {
  const doc = await start(), body = JSON.stringify({ merchant: M, feature: 'team', baseRev: 999, data: { members: [] } });
  await post({ ...leaving(doc, 'amal', '2026-12-31'), hours: { ...doc.hours, x: { '2026-09-01': 8 } }, former: [{ id: 'x', firstName: 'Xavier', baseSalary: 1, lastDay: '2026-10-01', at: 1 }] });
  const headers = { Cookie: cookies.owner, 'Content-Type': 'application/json', 'CF-Connecting-IP': '10.1.0.1' };
  const plain = await (await storeGet({ env: f.env, request: new Request(`https://kiwi.test/api/store?merchant=${M}&feature=team`, { headers }) })).json();
  const conflict = await (await storePost({ env: f.env, request: new Request('https://kiwi.test/api/store', { method: 'POST', headers, body }) })).json();
  for (const answer of [plain, conflict]) assert.deepEqual([answer.data.members.length, 'former' in answer.data, 'accessEnds' in answer.data, 'x' in answer.data.hours], [4, false, false, false]);
  const asked = await (await storePost({ env: f.env, request: new Request('https://kiwi.test/api/store', { method: 'POST', headers, body: JSON.stringify({ merchant: M, feature: 'team', baseRev: 999, data: { members: [], former: [] } }) }) })).json();
  assert.deepEqual([ids(asked.data.former), asked.data.hours.x], [['x'], { '2026-09-01': 8 }], 'a dashboard that knows them merges them after a conflict');
});

console.log('· un salaire changé depuis une ancienne app');
const amalOf = (doc) => doc.members.find((m) => m.id === 'amal');
await ok('a raise from an old app counts from this month: the months before keep the old pay', async () => {
  const doc = await start(), raise = (d, baseSalary) => ({ ...oldApp(d), members: d.members.map((m) => { const { payHistory, ...rest } = m; return m.id === 'amal' ? { ...rest, baseSalary } : m; }) });
  const once = await post(raise(doc, 5000));
  assert.deepEqual(amalOf(once).payHistory, [{ before: '2026-12', baseSalary: 4000, hourlyRate: 20, contractHours: 44 }]);
  const twice = await post(raise(once, 5500));
  assert.deepEqual(amalOf(twice).payHistory, [{ before: '2026-12', baseSalary: 4000, hourlyRate: 20, contractHours: 44 }], 'the same month twice is one change');
});
await ok('a first salary counts for every month, and today\'s dashboard decides by itself', async () => {
  const doc = await start(TEAM().map((m) => (m.id === 'amal' ? { ...m, baseSalary: 0, hourlyRate: 0 } : m)));
  const first = await post({ ...oldApp(doc), members: doc.members.map((m) => (m.id === 'amal' ? { ...m, baseSalary: 4000 } : m)) });
  assert.deepEqual(amalOf(first).payHistory || [], []);
  const fixed = await post({ ...first, members: first.members.map((m) => (m.id === 'amal' ? { ...m, baseSalary: 4500, payHistory: [] } : m)) });
  assert.deepEqual(amalOf(fixed).payHistory, [], '« Depuis le début » stays what it is');
});
await ok('an old app that edits a phone number keeps the history and the last day', async () => {
  const doc = await start(), steps = [{ before: '2026-11', baseSalary: 3000, hourlyRate: 0, contractHours: 0 }];
  const set = await post({ former: [], ...doc, members: doc.members.map((m) => (m.id === 'amal' ? { ...m, payHistory: steps, lastDay: '2026-12-31' } : m)) });   // today's dashboard always sends `former`
  const saved = await post({ ...oldApp(set), members: set.members.map((m) => { const { payHistory, lastDay, ...rest } = m; return { ...rest, phone: '0622' }; }) });
  assert.deepEqual([amalOf(saved).payHistory, amalOf(saved).lastDay, amalOf(saved).phone], [steps, '2026-12-31', '0622']);
});
await ok('an old app sends back a history it once received: the server keeps its own, and dates it so that every dashboard takes it', async () => {
  const amalPast = (b4, baseSalary) => ({ before: b4, baseSalary, hourlyRate: 20, contractHours: 44 }), key = JSON.stringify(['members', { id: 'amal' }, 'payHistory']);
  const field = (doc) => doc.fieldEdits.fields.find((r) => r[0] === key), others = [['hours', 1, '1:a', [], false], ['shifts', 1, '1:b', [], false]];
  const first = [amalPast('2026-10', 3000)], was = { fields: [others[0], [key, 40, '40:x', ['30:w'], false], others[1]], conflicts: [] };
  const doc = await post({ former: [], ...await start(), members: TEAM().map((m) => (m.id === 'amal' ? { ...m, payHistory: first } : m)), fieldEdits: was });
  const phone = (d, more) => ({ ...oldApp(d), fieldEdits: structuredClone(was), members: d.members.map((m) => (m.id === 'amal' ? { ...m, payHistory: first, ...more } : m)) });
  let last = field(doc)[1], id = field(doc)[2];
  for (const [more, want] of [[{ baseSalary: 5000 }, 5000], [{ baseSalary: 5000, phone: '0633' }, 5000], [{ baseSalary: 5200 }, 5200]]) {
    const saved = await post(phone(doc, more));   // the phone never reads again: always the history and the dates it started from
    assert.deepEqual([amalOf(saved).baseSalary, amalOf(saved).payHistory], [want, [amalPast('2026-10', 3000), amalPast('2026-12', 4000)]]);
    assert.ok(field(saved)[1] > last && field(saved)[2] !== id && field(saved)[4] === false && field(saved)[3].includes('40:x'), 'a new date each time: ' + JSON.stringify([last, field(saved)]));
    [, last, id] = field(saved);
  }
  /* The very first step has no line in the register yet: it gets one, at its place in the order. */
  const bare = await post({ ...await start(), fieldEdits: { fields: others, conflicts: [] } });
  const raised = await post({ ...oldApp(bare), members: bare.members.map((m) => (m.id === 'amal' ? { ...m, baseSalary: 5000 } : m)) });
  assert.deepEqual(raised.fieldEdits.fields.map((r) => r[0]), ['hours', key, 'shifts'].sort());
  assert.ok(field(raised)[1] >= NOW);
});

console.log('· les portes, le jour venu');
const door = (who) => verifyStaffPin(new Request('https://kiwi.test/api/pin/verify', { headers: { Cookie: cookies.till, 'CF-Connecting-IP': '10.2.0.' + (++door.n % 250) } }), f.env, M, CODE[who]);
door.n = 0;
const opens = async (who) => { const r = await door(who); return !!(r && r.staff && !r.error); };
const names = async () => ((await (await configGet({ env: f.env, request: new Request(`https://kiwi.test/api/config?merchant=${M}`, { headers: { Cookie: cookies.till } }) })).json()).pins || []).map((p) => p.name.split(' ')[0]).sort();
const employeeRequest = async (who) => new Request('https://kiwi.test/api/employee', { headers: { Cookie: `${EMPLOYEE_COOKIE}=${await employeeToken(S, { merchant: M, staffId: who, authVersion: 0 })}`, 'CF-Connecting-IP': '10.3.0.1' } });

await ok('a last day in the future: nothing closes before the end of that business day', async () => {
  const doc = await post(leaving(await start(), 'karim', '2026-12-24'));
  assert.deepEqual(stored().accessEnds, { karim: Date.parse('2026-12-25T05:00:00Z') }, 'closing after midnight is still the last day');
  assert.equal(doc.accessEnds, undefined, 'the server keeps this one for itself');
  assert.deepEqual(doc.former || [], []);
  assert.ok(await opens('karim'), 'five days before');
  at('2026-12-25T04:59');
  assert.ok(await opens('karim'), 'at 4:59 the next morning');
  assert.ok((await names()).includes('Karim'));
  assert.ok(await findEmployeeCredential(f.env, 'karim@example.test', CODE.karim));
  assert.ok(await activeEmployee(await employeeRequest('karim'), f.env, M), 'and on a phone already signed in');
  assert.equal((await employeeGet({ env: f.env, request: await employeeRequest('karim') })).status, 200);
});
await ok('then every door closes, though nobody opened a dashboard', async () => {
  at('2026-12-25T05:00');
  assert.equal(await opens('karim'), false, 'the till');
  assert.deepEqual(await names(), ['Amal', 'Badia'], 'the till\'s list of people');
  assert.equal(await findEmployeeCredential(f.env, 'karim@example.test', CODE.karim), null, 'the employee app');
  assert.equal(await activeEmployee(await employeeRequest('karim'), f.env, M), null, 'a phone already signed in');
  assert.equal(await discountByDepartment(f.env, M, { id: 'st-karim' }), false, 'a discount without a code');
  const app = await employeePost({ env: f.env, request: new Request(await employeeRequest('karim'), { method: 'POST', body: JSON.stringify({ action: 'clock-in' }) }) });
  assert.equal(app.status, 401, 'and its actions');
  assert.equal((await employeeGet({ env: f.env, request: await employeeRequest('karim') })).status, 401);
  assert.ok(await opens('amal') && await opens('boss'), 'the others still open');
  assert.deepEqual((await readTeamMembers(f.env, M)).map((m) => m.id), ['boss', 'amal', 'hind'], 'the list of sellers');
  const hind = await (await employeeGet({ env: f.env, request: await employeeRequest('hind') })).json();
  assert.deepEqual(ids(hind.colleagues), ['boss', 'amal', 'hind'], 'the colleagues in the employee app');
});
await ok('left clocked in on the last day: the hours stop with that day', async () => {
  f.sql.prepare("INSERT OR REPLACE INTO store_docs (merchant, feature, data, rev, updated_ts) VALUES (?, 'attendance', ?, 1, ?)")
    .run(M, JSON.stringify({ entries: [{ id: 'e1', memberId: 'karim', inTs: Date.parse('2026-12-24T18:00:00Z') }] }), NOW);
  at('2026-12-26T12:00');
  const live = await (await liveGet({ env: f.env, request: new Request(`https://kiwi.test/api/team/live?merchant=${M}`, { headers: { Cookie: cookies.owner } }) })).json();
  assert.deepEqual(ids(live.members), ['boss', 'amal', 'hind']);
  assert.deepEqual(live.pointedHours.karim, { '2026-12-24': 11 });
});
await ok('the next save, whatever it is about, moves them out of the team', async () => {
  const doc = (await read()).data, saved = await post(oldApp({ ...doc, members: doc.members.map((m) => (m.id === 'amal' ? { ...m, phone: '0633' } : m)) }));
  assert.deepEqual(ids(saved.members), ['boss', 'amal', 'hind']);
  const end = Date.parse('2026-12-25T05:00:00Z');
  assert.deepEqual([saved.former[0].id, saved.former[0].lastDay, saved.former[0].at], ['karim', '2026-12-24', end]);
  assert.deepEqual(saved.removed, [{ id: 'karim', ts: end }]);
  assert.deepEqual(saved.hours.karim, { '2026-11-03': 8, '2026-12-19': 6 });
  const entry = JSON.parse(f.sql.prepare("SELECT data FROM store_docs WHERE feature = 'attendance'").get().data).entries[0];
  assert.equal(entry.outTs, end, 'the clock-in is closed at the end of the last day');
});
await ok('a departure can be cancelled before the day', async () => {
  at('2026-12-20T12:00');
  const doc = await post(leaving(await start(), 'karim', '2026-12-24')), back = await post(leaving(doc, 'karim', ''));
  assert.deepEqual([stored().accessEnds, back.members.find((m) => m.id === 'karim').lastDay], [undefined, '']);
  await post({ ...back, accessEnds: { karim: NOW - 1 } }); assert.equal(stored().accessEnds, undefined, 'nobody else writes this one');
  at('2026-12-28T12:00');
  assert.ok(await opens('karim'));
});
await ok('the owner\'s own code never stops by a date', async () => {
  at('2026-12-20T12:00');
  await post(leaving(await start(), 'boss', '2026-12-21')); assert.equal(stored().accessEnds, undefined);
  at('2026-12-28T12:00');
  assert.ok(await opens('boss'));
});
await ok('a shop with nobody leaving pays nothing for this check', async () => {
  await start(); f.trace.length = 0;
  assert.ok(await opens('amal'));
  assert.deepEqual([...teamRemovedIds((await read()).data)], []);
});

console.log('· et elles ne se rouvrent pas');
/* The list of codes a dashboard publishes to the till (member-state.js › publishPins). */
const listOf = (members) => members.map((m) => ({ memberId: m.id, code: m.pinCode || CODE[m.id], name: m.firstName + ' Test', firstName: m.firstName, lastName: 'Test', email: m.email, role: m.function, department: m.department, venueSlug: M }));
const publish = async (members, status = 200) => {
  const r = await configPost({ env: f.env, request: new Request('https://kiwi.test/api/config', { method: 'POST', headers: { Cookie: cookies.owner, 'Content-Type': 'application/json', 'CF-Connecting-IP': '10.4.0.1' }, body: JSON.stringify({ merchant: M, pins: listOf(members) }) }) });
  assert.equal(r.status, status, JSON.stringify(await r.clone().json()).slice(0, 160));
};
/* A dashboard opened with somebody's own code, on their own phone. */
let phones = 0;
async function dashboard(who) {
  const headers = { Cookie: `${SESS_COOKIE}=${await makeSession('money-owner', S)}`, 'Content-Type': 'application/json', 'CF-Connecting-IP': '10.5.0.' + (++phones), 'X-Kiwi-Surface': 'dashboard' };
  const send = (route, path, body) => route({ env: f.env, request: new Request('https://kiwi.test' + path, { method: 'POST', headers, body: JSON.stringify(body) }) });
  const unlock = async (code = CODE[who]) => (await send(pinVerify, '/api/pin/verify', { pin: code })).json();
  const opened = await unlock();
  assert.equal(opened.ok, true, who + ' opens a dashboard with their code');
  return {
    headers, unlock, mark: opened.faceMark,
    face: async () => (await send(faceUnlock, '/api/pin/face', { access: 'manager', mark: opened.faceMark })).status,
    lock: () => f.sql.prepare("INSERT INTO session_locks (sid, account_id, locked_ts) SELECT sid, account_id, ? FROM session_tiers WHERE staff_id = ? ON CONFLICT(sid) DO NOTHING").run(NOW, 'st-' + who),
    tier: async () => (await sessionTier(new Request('https://kiwi.test/api/me', { headers }), f.env)).tier,
    get: async (path) => (await gate({ env: f.env, request: new Request('https://kiwi.test' + path, { headers }), next: async () => new Response('{}', { status: 200 }), waitUntil() {} })).status,
    saveTeam: async (data) => (await storePost({ env: f.env, request: new Request('https://kiwi.test/api/store', { method: 'POST', headers, body: JSON.stringify({ merchant: M, feature: 'team', baseRev: (await read()).rev, data }) }) })).status,
  };
}
const LAST = '2026-12-24', AFTER = '2026-12-25T05:00';
const plan = async (id = 'karim', members) => { at('2026-12-20T12:00'); return post(leaving(await start(members), id, LAST)); };
const rowsFor = () => f.sql.prepare('SELECT name FROM staff_pins ORDER BY created_ts').all().map((r) => r.name.split(' ')[0]);

await ok('once a save has moved them out of the team, their code stays dead', async () => {
  const doc = await plan(); at(AFTER);
  await post(oldApp({ ...doc, members: doc.members.map((m) => (m.id === 'amal' ? { ...m, phone: '0644' } : m)) }));
  assert.equal(stored().accessEnds, undefined, 'nothing says their last day any more');
  assert.equal(await opens('karim'), false);
  assert.deepEqual(await names(), ['Amal', 'Badia']);
  assert.ok(await opens('amal') && await opens('boss'));
});
await ok('removed by an app that sends the team but not the codes: the code stops with that save', async () => {
  at('2026-12-20T12:00');
  const doc = await start();
  await post(oldApp({ ...doc, members: without(doc, 'karim'), removed: [{ id: 'karim', ts: NOW }] }));
  assert.equal(await opens('karim'), false);
  assert.deepEqual(rowsFor(), ['Badia', 'Amal', 'Hind']);
});
await ok('a device that still lists them publishes the codes: theirs does not come back', async () => {
  at('2026-12-20T12:00');
  const doc = await start();
  await post(oldApp({ ...doc, members: without(doc, 'karim'), removed: [{ id: 'karim', ts: NOW }] }));
  await publish(TEAM());
  assert.equal(await opens('karim'), false, 'removed');
  assert.ok(await opens('amal') && await opens('boss'));
  await plan(); at(AFTER); await publish(TEAM());
  assert.equal(await opens('karim'), false, 'last day over');
  assert.deepEqual(rowsFor(), ['Badia', 'Amal']);
  at('2026-12-20T12:00'); await start(); await publish(TEAM());
  assert.ok(await opens('karim'), 'and somebody who stays is published as before');
});
await ok('somebody whose code happened to be the owner\'s leaves: the owner\'s code still opens', async () => {
  const mine = CODE.karim;
  CODE.karim = CODE.boss;
  try {
    const doc = await plan(); at(AFTER);
    assert.ok(await opens('boss'), 'the day after');
    await post(oldApp({ ...doc, members: doc.members.map((m) => (m.id === 'amal' ? { ...m, phone: '0655' } : m)) }));
    assert.ok(await opens('boss'), 'and once they are out of the team');
  } finally { CODE.karim = mine; }
});
await ok('the database does not answer about the team: nobody is let in on a guess, and the till keeps its list', async () => {
  await plan(); at(AFTER);
  const prepared = f.env.DB.prepare;
  f.env.DB.prepare = (q) => (/accessEnds/.test(q) ? { bind: () => ({ first: async () => { throw new Error('D1 down'); } }) } : prepared(q));
  try {
    const r = await door('karim');
    assert.deepEqual([r.ok, r.error, r.status], [false, 'staff-unavailable', 503]);
    assert.ok((await names()).includes('Amal'), 'an empty list would tell the till that no code is needed');
  } finally { f.env.DB.prepare = prepared; }
});
await ok('a till they left open: their hand on it ends with their last day', async () => {
  await plan(); at('2026-12-24T20:00');
  const till = { Cookie: `${TILL_COOKIE}=${await tillDeviceToken(S, M, 0, f.devices.a)}`, 'Content-Type': 'application/json', 'CF-Connecting-IP': '10.6.0.1' };
  const opened = await (await pinVerify({ env: f.env, request: new Request('https://kiwi.test/api/pin/verify', { method: 'POST', headers: till, body: JSON.stringify({ merchant: M, pin: CODE.karim }) }) })).json();
  assert.ok(opened.shiftProof, 'a manager on shift');
  const holds = async () => (await verifyStaffCredential(new Request('https://kiwi.test/api/pin/verify', { headers: till }), f.env, M, opened.shiftProof, { actKind: 'refund' })).ok;
  assert.equal(await holds(), true);
  at('2026-12-25T04:59'); assert.equal(await holds(), true, 'closing after midnight');
  at(AFTER); assert.equal(await holds(), false);
});
await ok('a dashboard they left open closes too, and cannot move their last day', async () => {
  const doc = await plan(), karim = await dashboard('karim'), owner = await dashboard('boss');
  assert.equal(await karim.tier(), 'manager');
  assert.equal(await karim.get('/api/sales-summary'), 200);
  assert.equal(await karim.saveTeam({ ...leaving(doc, 'karim', '2027-06-30'), former: [] }), 403, 'nor before it');
  at('2026-12-25T04:59'); assert.equal(await karim.tier(), 'manager');
  at(AFTER);
  for (const path of ['/api/sales-summary', '/api/cashbook', '/api/day-reports']) assert.equal(await karim.get(path), 423, path + ': the page reloads on the code screen');
  assert.equal(await karim.get('/api/feed'), 200, 'a till open on the same device goes on selling');
  assert.equal(await karim.saveTeam({ ...leaving(doc, 'karim', ''), former: [] }), 403);
  assert.equal((await karim.unlock()).ok, undefined, 'and their code does not open it again');
  assert.deepEqual([await owner.tier(), await owner.get('/api/sales-summary')], ['owner', 200]);
});
await ok('even if their dashboard slept through it all: the code is gone, the dashboard stays closed, the others go on', async () => {
  const team = [...TEAM(), person('sami', 'Sami', 'Manager', { department: 'Management' })];
  const save = (doc, more) => post(oldApp({ ...doc, members: doc.members.map((m) => (m.id === 'amal' ? { ...m, phone: '0666' } : m)), ...more }));
  const orders = {
    'a save moves them out': async (doc) => { at(AFTER); await save(doc); },
    'a device that still lists them publishes the codes': async () => { at(AFTER); await publish(team); },
    'today\'s dashboard publishes the codes without them': async (doc) => { at(AFTER); await publish(without(doc, 'karim')); },
    'removed today: the codes first, the team a moment later': async (doc) => { await publish(without(doc, 'karim')); await save(doc, { members: without(doc, 'karim'), removed: [{ id: 'karim', ts: NOW }] }); },
  };
  for (const [order, act] of Object.entries(orders)) {
    const doc = await plan('karim', team);
    const [karim, owner, sami] = [await dashboard('karim'), await dashboard('boss'), await dashboard('sami')];
    /* Sami's code changes while his dashboard is open: nobody left, nothing closes. */
    f.sql.prepare("UPDATE staff_pins SET id = 'st-other' WHERE id = 'st-sami'").run();
    await publish(doc.members);
    assert.deepEqual([await karim.tier(), await sami.tier()], ['manager', 'manager'], order + ': before');
    f.sql.prepare("UPDATE staff_pins SET id = 'st-sami' WHERE id = 'st-other'").run();
    await act(doc);
    assert.equal(await karim.tier(), 'locked', order);
    assert.deepEqual([await owner.tier(), await sami.tier()], ['owner', 'manager'], order + ': the others keep working');
  }
});
await ok('removed by mistake and added back with the same code, or their code given to a colleague: it opens', async () => {
  at('2026-12-20T12:00');
  let doc = await start();
  const back = person('karim2', 'Karim', 'Manager', { department: 'Management', pinCode: CODE.karim, password: CODE.karim });
  await publish(without(doc, 'karim')); await publish([...without(doc, 'karim'), back]);
  await post({ ...doc, members: [...without(doc, 'karim'), back], removed: [{ id: 'karim', ts: NOW }], former: [] });
  assert.ok(await opens('karim'), 'added back');
  doc = await start();
  const taken = without(doc, 'karim').map((m) => (m.id === 'amal' ? { ...m, pinCode: CODE.karim, password: CODE.karim } : m));
  await publish(taken); await post({ ...doc, members: taken, removed: [{ id: 'karim', ts: NOW }], former: [] });
  assert.equal((await door('karim')).staff.name, 'Amal Test', 'given to Amal');
});
await ok('two people with the same name: only the code of the one who left stops', async () => {
  const twin = person('twin', 'Karim', 'Caissier', { pinCode: (CODE.twin = newCode()), password: CODE.twin });
  await plan('karim', [...TEAM(), twin]); at(AFTER);
  assert.deepEqual([await opens('karim'), await opens('twin')], [false, true]);
});
await ok('a code the server can no longer read: the person is known by their name, never a colleague of the same name', async () => {
  const unread = (id) => { const doc = stored(); doc.members.find((m) => m.id === id).pinCode = doc.members.find((m) => m.id === id).password = 'e1$AAAAAAAAAAAAAAAA$AAAA'; f.sql.prepare("UPDATE store_docs SET data = ? WHERE feature = 'team'").run(JSON.stringify(doc)); };
  await plan(); unread('karim'); at(AFTER);
  assert.deepEqual([await opens('karim'), await opens('amal'), await opens('boss')], [false, true, true]);
  await plan('karim', [...TEAM(), person('twin', 'Karim', 'Caissier', { pinCode: CODE.twin, password: CODE.twin })]); unread('karim'); at(AFTER);
  assert.deepEqual([await opens('karim'), await opens('twin')], [false, true]);
  await plan('karim', [...TEAM(), person('twin', 'Karim', 'Caissier', { pinCode: CODE.twin, password: CODE.twin })]); unread('karim'); unread('twin'); at(AFTER);
  assert.equal(await opens('twin'), true, 'neither can be told apart: nobody who stays is shut out');
});
/* What the support console can do to a code row without the team page: change its code when it cannot tell whose it is
 * (admin/_pin-change.js), so the card keeps the old one, or type a new row (admin/pins.js). */
const recode = async (id, code = newCode()) => { CODE['new-' + id] = code; f.sql.prepare('UPDATE staff_pins SET pin = ? WHERE id = ?').run(await hashStaffCode(f.env, M, code), 'st-' + id); };
const typed = async (id, name, code) => f.sql.prepare('INSERT INTO staff_pins (id, merchant, pin, name, role, created_ts) VALUES (?, ?, ?, ?, ?, ?)').run('st-' + id, M, await hashStaffCode(f.env, M, code), name, 'Caissier', NOW);
await ok('a code changed from the support console, which their card does not know: it stops all the same', async () => {
  await plan(); await recode('karim');
  assert.ok(await opens('new-karim'), 'before the last day');
  at(AFTER);
  assert.deepEqual([await opens('new-karim'), await opens('amal'), await opens('boss')], [false, true, true], 'once it is over');
  assert.deepEqual(await names(), ['Amal', 'Badia']);

  at('2026-12-20T12:00'); let doc = await start(); await recode('karim');
  await post(oldApp({ ...doc, members: without(doc, 'karim'), removed: [{ id: 'karim', ts: NOW }] }));
  assert.equal(await opens('new-karim'), false, 'removed today');

  const twin = () => person('twin', 'Karim', 'Caissier', { pinCode: CODE.twin, password: CODE.twin });
  await plan('karim', [...TEAM(), twin()]); await recode('karim'); at(AFTER);
  assert.deepEqual([await opens('new-karim'), await opens('twin')], [false, true], 'a colleague of the same name keeps their own');
  await plan('karim', [...TEAM(), twin()]); await recode('karim'); await recode('twin'); at(AFTER);
  assert.ok(await opens('new-twin'), 'neither can be told apart: nobody who stays is shut out');

  at('2026-12-20T12:00'); doc = await start(); await recode('karim'); await recode('amal', CODE.karim);
  await post({ ...doc, members: without(doc, 'karim').map((m) => (m.id === 'amal' ? { ...m, pinCode: CODE.karim, password: CODE.karim } : m)), removed: [{ id: 'karim', ts: NOW }], former: [] });
  assert.deepEqual([(await door('karim')).staff.name, await opens('new-karim')], ['Amal Test', false], 'the code on their card is a colleague\'s now: that one stays, their real one goes');
});
await ok('the code on their card stops too, whoever has it now, but never a colleague\'s only one', async () => {
  const holder = async () => (await door('karim'))?.staff?.name;
  await plan(); await recode('karim'); await typed('nadia', 'Nadia Test', CODE.karim); at(AFTER);
  assert.deepEqual([await holder(), await opens('new-karim')], [undefined, false], 'given in the console to somebody the team page does not know');
  await plan(); f.sql.prepare("DELETE FROM staff_pins WHERE id = 'st-karim'").run(); await typed('hind2', 'Hind Test', CODE.karim); at(AFTER);
  assert.deepEqual([await holder(), await opens('hind')], [undefined, true], 'given to a colleague as a second code: they keep the first');
  await plan(); await recode('karim'); await recode('amal', CODE.karim); at(AFTER);
  assert.deepEqual([await holder(), await opens('new-karim')], ['Amal Test', false], 'given to a colleague whose card is behind too: it is the only one they have');
});
await ok('every small team there can be: each code of who leaves stops, nobody who stays is left without one', async () => {
  /* One leaves, up to two stay, up to three code rows; nobody on the team is called Zed. The rule, one row at a time:
   * their name or the code on their card is enough to stop it, except for a colleague of the name on the row, if it is their code,
   * or if their own row cannot be found (it may be this one) and the row does not have both the name and the code of who leaves. */
  const theirs = (row, gone, stay, all) => {
    const name = row.name === gone.name, code = row.pin === gone.code, twins = stay.filter((p) => p.name === row.name);
    return (name || code) && !twins.some((p) => p.code === row.pin) && ((name && code) || twins.every((p) => all.some((r) => r.name === p.name && r.pin === p.code)));
  };
  let rows; const bench = { AUTH_SECRET: 'bench', DB: { prepare: () => ({ bind: () => ({ all: async () => ({ results: rows }) }) }) } };
  const codes = [newCode(), newCode(), newCode()], people = ['Karim', 'Nadia'].flatMap((name) => [...codes, ''].map((code) => ({ name, code })));
  const card = (p, i) => ({ id: 'p' + i, firstName: p.name, lastName: 'Test', pinCode: p.code, password: p.code });
  const tables = codes.reduce((sets, pin) => sets.flatMap((set) => [set, ...['Karim', 'Nadia', 'Zed'].map((name) => [...set, { name, pin }])]), [[]]);
  const staying = [[], ...people.map((p) => [p]), ...people.flatMap((p, i) => people.slice(i).filter((q) => !p.code || p.code !== q.code).map((q) => [p, q]))];
  let worlds = 0;
  for (const gone of people.slice(0, 4)) for (const stay of staying) for (const all of tables) {
    rows = all.map((r, i) => ({ id: 'r' + i, pin: r.pin, name: r.name + ' Test', role: 'Caissier' })); worlds++;
    const closed = await staffRowsOf(bench, M, [card(gone, 'x')], stay.map(card)), want = all.flatMap((r, i) => (theirs(r, gone, stay, all) ? ['r' + i] : []));
    const say = (p) => p.name + '/' + (codes.indexOf(p.code ?? p.pin) + 1 || 'none');
    assert.deepEqual(closed.sort(), want, `${say(gone)} leaves, ${stay.map(say).join(' + ') || 'nobody'} stay, rows ${all.map(say).join(' ')}`);
  }
  assert.ok(worlds > 9000, 'worlds: ' + worlds);
});
await ok('their name corrected since the code was published, or a second code typed under their name: all of it stops', async () => {
  await plan(); f.sql.prepare("UPDATE staff_pins SET name = 'Karym Test' WHERE id = 'st-karim'").run(); at(AFTER);
  assert.equal(await opens('karim'), false, 'known by their code');
  await plan(); f.sql.prepare("UPDATE staff_pins SET name = 'Hind Test' WHERE id = 'st-karim'").run(); at(AFTER);
  assert.deepEqual([await opens('karim'), await opens('hind')], [false, true], 'even when their old name is the name of a colleague');
  await plan(); f.sql.prepare("UPDATE staff_pins SET name = 'Karym Test' WHERE id = 'st-karim'").run(); await typed('second', 'Karim Test', (CODE.second = newCode())); at(AFTER);
  assert.deepEqual([await opens('karim'), await opens('second')], [false, false], 'and a second one under the new name');
  await plan(); await typed('second', 'Karim Test', (CODE.second = newCode())); at(AFTER);
  assert.deepEqual([await opens('karim'), await opens('second'), await opens('amal')], [false, false, true], 'known by their name');
});
await ok('an employee phone signed in long ago, when a session still named the code row, closes too', async () => {
  const phone = async () => (await employeeGet({ env: f.env, request: await employeeRequest('st-karim') })).status;
  await plan();
  assert.equal(await phone(), 200, 'before');
  at(AFTER);
  assert.equal(await phone(), 401);
  at('2026-12-20T12:00'); const doc = await start();
  await post(oldApp({ ...doc, members: without(doc, 'karim'), removed: [{ id: 'karim', ts: NOW }] }));
  assert.equal(await phone(), 401, 'removed today');
});
await ok('a team document nobody can read shuts nobody out, and a silent database refuses a list instead of guessing', async () => {
  await plan(); at(AFTER);
  f.sql.prepare("UPDATE store_docs SET data = '{\"accessEnds\" broken' WHERE feature = 'team'").run();
  assert.ok(await opens('amal') && await opens('boss'));
  await plan(); at(AFTER);
  const prepared = f.env.DB.prepare, before = rowsFor();
  f.env.DB.prepare = (q) => (/^SELECT data FROM store_docs WHERE merchant = \? AND feature = 'team'$/.test(q) ? { bind: () => ({ first: async () => { throw new Error('D1 down'); } }) } : prepared(q));
  try { await publish(TEAM(), 503); } finally { f.env.DB.prepare = prepared; }
  assert.deepEqual(rowsFor(), before);
});
await ok('Face ID does not open it again either', async () => {
  await plan();
  const karim = await dashboard('karim');
  assert.ok(karim.mark);
  karim.lock(); assert.equal(await karim.face(), 200, 'before');
  at(AFTER); karim.lock();
  assert.notEqual(await karim.face(), 200);
  assert.equal(await karim.tier(), 'locked');
});

console.log('· leur nom dans les mois passés');
await ok('commissions: their sales keep their name and rate; they do not appear in a month without a sale', async () => {
  at('2026-12-20T12:00');
  const doc = await start(TEAM().map((m) => ({ ...m, commissionRate: 5 })));
  await post(oldApp({ ...doc, members: without(doc, 'karim'), removed: [{ id: 'karim', ts: NOW }] }));
  const members = await readTeamMembers(f.env, M, { left: true });
  const report = commissionsReport({ sales: [{ seller_id: 'karim', seller_name: '', n: 2, cents: 100000 }], members });
  const row = report.sellers.find((r) => r.memberId === 'karim');
  assert.deepEqual([row.name, row.commissionCents], ['Karim Test', 5000]);
  assert.equal(commissionsReport({ sales: [], members }).sellers.some((r) => r.memberId === 'karim'), false);
});
await ok('an advance typed at the till under their name still finds them, but the team comes first', () => {
  const adv = () => ({ 'name:karim': { cents: 20000, count: 1, lines: [] } }), left = [{ id: 'old', firstName: 'Karim', lastName: 'Test', lastDay: '2026-10-01' }];
  assert.deepEqual(Object.keys(foldToTeam(adv(), [{ id: 'amal', firstName: 'Amal' }], left)), ['old']);
  assert.deepEqual(Object.keys(foldToTeam(adv(), [{ id: 'new', firstName: 'Karim', lastName: 'Autre' }], left)), ['new']);
});
f.close();
Date.now = RealDate;
console.log(failed ? `\n✗ ${failed} échec(s), ${passed} réussite(s)` : `\n✓ ${passed} contrôles`);
process.exit(failed ? 1 : 0);
