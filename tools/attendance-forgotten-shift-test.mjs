#!/usr/bin/env node
// Départ oublié (Jon's Burgers, 3 déc. 2026) : trois services ouverts depuis le
// 24 et le 25 novembre. La file du téléphone envoie toujours capturedAgoMs (quelques
// ms), chaque départ passait pour différé et le serveur le refusait
// (attendance-shift-too-long, 409) : l'app disait « Code check unavailable »,
// sans fin. Real Pages handlers, local SQLite only; no credential is printed.
import assert from 'node:assert/strict';
import path from 'node:path';
import { fixture } from './server-money-fixture.mjs';
import { employeeToken, employeeCookie } from '../functions/auth/_lib.js';
import { onRequestPost as post } from '../functions/api/employee.js';

const ROOT = path.resolve(import.meta.dirname, '..');
const H = 3600000, D = 24 * H;
const f = await fixture(ROOT), { sql, merchant } = f;
const prepare = f.DB.prepare.bind(f.DB);
f.DB.prepare = (query) => { const st = prepare(query); for (const m of ['first', 'all']) { const ex = st[m].bind(st); st[m] = async (...a) => ex(...a); } return st; };
let cookie, code, passed = 0;
const put = (feature, data) => sql.prepare('INSERT OR REPLACE INTO store_docs(merchant,feature,data,rev,updated_ts) VALUES(?,?,?,1,?)').run(merchant, feature, JSON.stringify(data), Date.now());
const doc = (feature) => JSON.parse(sql.prepare('SELECT data FROM store_docs WHERE merchant=? AND feature=?').get(merchant, feature)?.data || '{}');
const pin = () => String(crypto.getRandomValues(new Uint32Array(1))[0] % 10000).padStart(4, '0');
async function reset(openSince, pauseAgo) {
  sql.exec('DELETE FROM store_docs; DELETE FROM employee_auth_versions; DELETE FROM pair_attempts; DELETE FROM staff_pins');
  sql.prepare("UPDATE merchant_config SET status='active'").run();
  code = String(crypto.getRandomValues(new Uint32Array(1))[0] % 1000000).padStart(6, '0');
  const a = { id: 'a', firstName: 'Jihad', function: 'cuisine', pinCode: pin(), authVersion: 0 };
  put('team', { members: [a], hours: {}, shifts: {}, planning: { settings: { maxDailyHours: 12 } } });
  put('employee-access', { members: [a] });
  put('attendance-code', { code, createdTs: Date.now() - 10 * 60000, expiresTs: Date.now() + H });
  const now = Date.now();
  put('attendance', { entries: openSince ? [{ id: 'old', staffId: 'a', memberId: 'a', name: 'Jihad', inTs: now - openSince, outTs: 0, receivedTs: now - openSince,
    breaks: [{ inTs: now - openSince + 3 * H, outTs: now - openSince + 3.5 * H }, { inTs: now - 2 * D, outTs: now - 2 * D + H }],
    ...(pauseAgo ? { pauseTs: now - pauseAgo } : {}) }] : [] });
  cookie = employeeCookie(await employeeToken(f.env.AUTH_SECRET, { merchant, staffId: 'a', authVersion: 0 }));
}
async function call(body) {
  const r = await post({ env: f.env, request: new Request('https://kiwi.test/api/employee', { method: 'POST', headers: { Cookie: cookie, 'Content-Type': 'application/json' }, body: JSON.stringify(body) }) });
  return { status: r.status, body: await r.json() };
}
async function check(label, fn) { await fn(); passed++; console.log('✓ ' + label); }

await check('a live clock-out (queue sends capturedAgoMs of a few ms) closes a 9-day forgotten shift instead of refusing it', async () => {
  await reset(9 * D, 20 * H);
  const r = await call({ action: 'clock-out', attendanceCode: code, opId: 'out-1', capturedAgoMs: 27 });
  assert.equal(r.status, 200, 'refused: ' + JSON.stringify(r.body));
  const e = doc('attendance').entries.find((x) => x.id === 'old');
  assert.equal(e.outTs - e.inTs, 12 * H, 'closed at the planning daily maximum, not now');
  assert.equal(e.autoClosed, 'max-hours');
  assert.equal(e.pauseTs, 0);
  assert.ok(e.breaks.every((b) => b.outTs <= e.outTs), 'no break past the cap');
  assert.equal(e.breaks.length, 1, 'the break days later is dropped');
  const hours = Object.values(doc('team').hours.a || {}).reduce((s, v) => s + v, 0);
  assert.ok(hours > 11 && hours <= 12, 'credits at most the cap minus the break, got ' + hours);
});

await check('a retried live clock-out of that shift is a replay: no second credit', async () => {
  await reset(9 * D, 0);
  assert.equal((await call({ action: 'clock-out', attendanceCode: code, opId: 'out-2', capturedAgoMs: 5 })).status, 200);
  const before = JSON.stringify(doc('team').hours);
  const again = await call({ action: 'clock-out', attendanceCode: code, opId: 'out-2', capturedAgoMs: 5 });
  assert.equal(again.status, 200);
  assert.equal(JSON.stringify(doc('team').hours), before);
  assert.equal(doc('attendance').entries.length, 1);
});

await check('a live clock-in over a forgotten shift closes it and opens today\'s shift', async () => {
  await reset(3 * D, 0);
  const r = await call({ action: 'clock-in', attendanceCode: code, opId: 'in-1', capturedAgoMs: 12 });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  const es = doc('attendance').entries;
  assert.equal(es.length, 2);
  assert.equal(es.filter((e) => !e.outTs).length, 1, 'one open shift: today');
  assert.ok(Date.now() - r.body.entry.inTs < 5000, 'today\'s shift starts now');
  assert.equal(es.find((e) => e.id === 'old').autoClosed, 'max-hours');
  assert.ok(Object.values(doc('team').hours.a || {}).reduce((s, v) => s + v, 0) > 0, 'the closed shift is credited');
});

await check('a shift under the maximum closes at the real time, untouched by the cap', async () => {
  await reset(8 * H, 0);
  const r = await call({ action: 'clock-out', attendanceCode: code, opId: 'out-3', capturedAgoMs: 30 });
  assert.equal(r.status, 200);
  const e = doc('attendance').entries[0];
  assert.ok(Math.abs(e.outTs - Date.now()) < 5000);
  assert.equal(e.autoClosed, undefined);
});

await check('a clock-out really kept offline (2 min) on a too-long shift keeps its rule: refused, nothing written', async () => {
  await reset(9 * D, 0);
  const before = JSON.stringify(doc('attendance'));
  const r = await call({ action: 'clock-out', attendanceCode: code, opId: 'out-4', capturedAgoMs: 2 * 60000 });
  assert.equal(r.status, 409);
  assert.equal(r.body.error, 'attendance-shift-too-long');
  assert.equal(JSON.stringify(doc('attendance')), before);
});

console.log(`attendance-forgotten-shift: ${passed} passed`);
