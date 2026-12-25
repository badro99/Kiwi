#!/usr/bin/env node
/* Somebody leaves, seen from several devices at once.
 *
 * The real browser files (assets/cloud-doc.js, field-merge.js, team/*.js) against
 * the real /api/store route. `old` devices run the team files of 24 December
 * 2026 (tools/fixtures/team-old-app): the iPhone app carries its own copy of the
 * dashboard and will do so for months.
 *
 * What must hold: whoever left stays left on every device, with their pay; and
 * the document comes to rest. A field that one side does not know used to make
 * two open dashboards send each other the team again and again (Santos,
 * 8 November 2026). */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { gunzipSync } from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { fixture } from './server-money-fixture.mjs';
import { makeSession, SESS_COOKIE } from '../functions/auth/_lib.js';
import { onRequestGet as storeGet, onRequestPost as storePost } from '../functions/api/store.js';

const ROOT = process.env.KIWI_ROOT || path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let passed = 0, failed = 0;
const ok = async (label, fn) => {
  try { await fn(); passed++; console.log('  ✓ ' + label); } catch (e) { failed++; console.log(`  ✗ ${label}\n      ${String(e && e.message).split('\n').slice(0, 10).join('\n      ')}`); }
};
console.log('■ Quitter l\'équipe, sur plusieurs appareils (tools/team-former-sync-test.mjs)');

let NOW = Date.parse('2026-12-20T12:00:00Z');
const RealDate = Date.now; Date.now = () => NOW;
const at = (text) => { NOW = Date.parse(text + ':00Z'); };
const f = await fixture(ROOT), M = f.merchant;
f.sql.prepare("UPDATE merchant_config SET timezone = 'UTC', business_cutoff = 5 WHERE merchant = ?").run(M);
const cookie = `${SESS_COOKIE}=${await makeSession('money-owner', f.env.AUTH_SECRET)}`;
const row = () => f.sql.prepare("SELECT data, rev FROM store_docs WHERE feature = 'team'").get() || { data: '{}', rev: 0 };
const server = () => JSON.parse(row().data);
const ids = (list) => Array.from(list || [], (m) => m.id).sort();   // l'ordre ne compte pas (la fusion range par identifiant) ; Array.from : le contexte vm

const read = (file) => fs.readFileSync(path.join(ROOT, file), 'utf8');
const before = (file) => gunzipSync(fs.readFileSync(path.join(ROOT, 'tools/fixtures/team-old-app', file + '.gz'))).toString();
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const open = [];
let inflight = 0;   // a request of the previous shop, still on its way, must not write in the next one
async function request(url, opts = {}) {
  const u = new URL(url, 'https://kiwi.test'), method = (opts.method || 'GET').toUpperCase();
  const res = await (method === 'GET' ? storeGet : storePost)({ env: f.env, request: new Request(u, { method, headers: { 'content-type': 'application/json', Cookie: cookie, 'CF-Connecting-IP': '10.4.0.1' }, ...(method === 'POST' ? { body: opts.body } : {}) }) });
  return { ok: res.status < 300, status: res.status, json: () => res.clone().json() };
}
/* One device: its own window and disk, the page's real files. */
function device({ old = false, disk = new Map() } = {}) {
  const heard = {}, timers = new Set(); let closed = false, posts = 0, locked = false;
  const listen = (t, fn) => { (heard[t] ||= []).push(fn); };
  const localStorage = { getItem: (k) => (disk.has(k) ? disk.get(k) : null), setItem: (k, v) => { disk.set(k, String(v)); }, removeItem: (k) => { disk.delete(k); }, key: (i) => [...disk.keys()][i] || null, get length() { return disk.size; } };
  const document = { visibilityState: 'visible', addEventListener: listen, dispatchEvent() {}, querySelector: () => null, documentElement: { hasAttribute: () => locked } };
  const later = (fn, ms) => { const id = setTimeout(() => { timers.delete(id); if (!closed) fn(); }, ms); timers.add(id); return id; };
  const CustomEvent = class { constructor(type, o) { this.type = type; this.detail = o && o.detail; } };
  const window = { document, localStorage, KiwiEnv: { isReal: () => true }, addEventListener: listen, dispatchEvent: (e) => { (heard[e.type] || []).slice().forEach((fn) => fn(e)); },
    KiwiVenue: { getCurrentVenueData: () => ({ id: 'v1', custom: true, slug: M, type: 'boutique', name: 'Shop' }), getVenueData: () => ({ id: 'v1', custom: true, slug: M }) },
    KiwiConfig: { syncPins() {}, timezone: 'UTC', businessCutoff: 5 }, KiwiTeamParts: {}, Kiwi: {} };
  window.window = window;
  const fetch = (url, opts) => { if (opts && opts.method === 'POST') posts++; inflight++; return request(url, opts).finally(() => { inflight--; }); };
  const box = { window, document, localStorage, console, fetch, setTimeout: later, clearTimeout: (id) => { timers.delete(id); clearTimeout(id); }, CustomEvent, Event: CustomEvent, Date, Math, JSON, Object, Array, Number, String, Promise, Set, Map, WeakMap, Error, Intl, URL, BigInt, encodeURIComponent, isFinite, parseInt, parseFloat, globalThis: undefined };
  box.globalThis = window; vm.createContext(box);
  const run = (file, source) => vm.runInContext(`(function(globalThis,module){${source}\n})(window)`, box, { filename: file });
  ['assets/kit/business-day.js', 'assets/planning-core.js', 'assets/cloud-doc.js', 'assets/field-merge.js', ...(old ? [] : ['assets/team/pay-rule.js', 'assets/team/former.js'])].forEach((file) => run(file, read(file)));
  ['merge.js', 'venue-scope.js', 'member-state.js'].forEach((file) => run(file, old ? before(file) : read('assets/team/' + file)));
  if (!old) run('access-rules.js', read('assets/team/access-rules.js'));
  const parts = window.KiwiTeamParts; let ms;
  const scope = parts.venueScope.create({ cleanRemoved: (...a) => ms.cleanRemoved(...a), mergeByDay: (...a) => ms.mergeByDay(...a), cleanLocks: (...a) => ms.cleanLocks(...a) });
  ms = parts.memberState.create({ ...scope, fetchDeadline: fetch, memberFullName: (m) => m.firstName || '', restorePeriodLock() {}, buildPeriod: () => ({ days: [] }), render() {}, trLang: () => 'fr', toast() {}, seedFor: () => [], seedHours: () => ({}) });
  ms.loadCustomTeams();
  const root = window.__kiwiTeamV2, doc = () => ms.teamCloudInit();
  const d = {
    ms, window, disk, root, posts: () => posts, lock: (v) => { locked = v; if (!v) window.dispatchEvent({ type: 'kiwi:writes-open' }); },
    members: () => root.byVenue.v1 || [], former: () => (root.formerByVenue || {}).v1 || [], hours: () => root.hoursByVenue.v1 || {},
    async open() { await ms.teamCloudBind(); ms.ensureVenueData(window.KiwiVenue.getCurrentVenueData()); await d.idle(); },
    /* Until nothing is on its way any more, however slow the computer: giving up early hid a save that rewrote November. */
    async idle() { for (const until = performance.now() + 60000; ;) { await wait(2); const s = doc().status(); if (!s.busy && !timers.size) return; if (performance.now() > until) throw new Error('the device never comes to rest'); if (!s.busy && s.dirty) await doc().pushNow(); } },
    async pull() { await doc().pull(false); await d.idle(); },
    async save() { ms.saveCustomTeams(); await doc().pushNow(); await d.idle(); },
    close() { closed = true; timers.forEach(clearTimeout); },
  };
  open.push(d);
  return d;
}
/* Every write wakes the other devices. Returns the revisions written before the document comes to rest. */
async function rest(devices, max = 10) {
  const from = row().rev;
  for (let i = 0; i < max; i++) { const rev = row().rev; for (const d of devices) await d.pull(); if (row().rev === rev) return rev - from; }
  return Infinity;
}
const person = (id, firstName, more = {}) => ({ id, firstName, lastName: 'Test', function: 'Caissier', department: 'Caisse', contract: 'CDI', startDate: '2026-01-01', phone: '0600', venueSlug: M, baseSalary: 4000, hourlyRate: 20, contractHours: 44, createdAt: 5, ...more });
async function shop(more = {}) {
  open.splice(0).forEach((d) => d.close()); while (inflight) await wait(1);
  f.sql.exec("DELETE FROM store_docs"); at('2026-12-20T12:00');
  const d = device({ old: true }); await d.open();
  d.root.byVenue.v1 = [person('amal', 'Amal'), person('karim', 'Karim', more), person('hind', 'Hind')];
  d.root.hoursByVenue.v1 = { amal: { '2026-11-03': 8 }, karim: { '2026-11-03': 8, '2026-12-19': 6 } };
  await d.save();
  assert.deepEqual(ids(server().members), ['amal', 'hind', 'karim']);
  return d;
}
/* « Supprimer » as the 24 December dashboard does it. */
async function oldRemove(d, id) {
  const root = d.root; root.byVenue.v1 = root.byVenue.v1.filter((m) => m.id !== id); delete root.hoursByVenue.v1[id];
  root.removedByVenue.v1 = d.ms.mergeRemoved(root.removedByVenue.v1, [{ id, ts: NOW }]); await d.save();
}

console.log('· deux anciennes apps');
await ok('somebody removed on one: the other follows, and the document comes to rest', async () => {
  const a = await shop(), b = device({ old: true }); await b.open();
  assert.ok(await rest([a, b]) <= 2, 'at rest before');
  await oldRemove(a, 'karim');
  assert.deepEqual(ids(server().former), ['karim']);
  const written = await rest([a, b]);
  assert.ok(written <= 2, `${written} revisions written by themselves`);
  assert.deepEqual([ids(a.members()), ids(b.members())], [['amal', 'hind'], ['amal', 'hind']]);
  assert.deepEqual([ids(server().former), server().hours.karim], [['karim'], { '2026-11-03': 8, '2026-12-19': 6 }]);
});
await ok('a planned last day brought forward, then cancelled: at rest too', async () => {
  const a = await shop({ lastDay: '2026-12-30' }), b = device({ old: true }), c = device({ old: true }); await b.open(); await c.open();
  assert.ok(await rest([a, b, c]) <= 2);
  for (const day of ['2026-12-28', '']) {
    a.members().find((m) => m.id === 'karim').lastDay = day; await a.save();
    const written = await rest([b, c, a]);
    assert.ok(written <= 2, `${day || 'cancelled'}: ${written} revisions written by themselves`);
    assert.equal(server().members.find((m) => m.id === 'karim').lastDay, day);
  }
});
await ok('hours credited by the server (the employee app) do not keep two dashboards busy', async () => {
  const a = await shop(), b = device({ old: true }); await b.open(); await rest([a, b]);
  f.sql.prepare("UPDATE store_docs SET data = json_set(data, '$.hoursCredited', json(?)), rev = rev + 1 WHERE feature = 'team'").run(JSON.stringify({ 'shift-1': NOW }));
  const written = await rest([a, b]);
  assert.ok(written <= 2, `${written} revisions written by themselves`);
});


console.log('· le tableau de bord d\'aujourd\'hui');
const Pay = (d) => d.window.KiwiPayRule;
const one = (list, id) => list.find((m) => m.id === id);
/* A record as the form saves it, with the page's own rules (team/access-rules.js). */
const form = (d, id, changes, payFrom, rateFrom = Pay(d).rate.since(one(d.members(), id))) => {
  const rules = d.window.KiwiTeamParts.accessRules, prev = one(d.members(), id), text = (m) => Object.fromEntries(Object.entries(m).filter(([, v]) => typeof v !== 'object').map(([k, v]) => [k, String(v)]));
  const st = { memberId: id, editing: true, languages: [], origCreatedAt: prev.createdAt, opened: { data: { ...text(prev), payFrom: Pay(d).since(prev), rateFrom: Pay(d).rate.since(prev) }, languages: [] } };
  const deps = { makeCode: () => '', memberCode: d.ms.memberCode, credentialRules: { canonicalCode: d.ms.memberCode }, teamSlug: () => M, AVATAR_TONES: ['a'], Date, Math }, data = { ...st.opened.data, ...text(changes), payFrom, rateFrom };
  const member = rules.keepPast(rules.keepUntouched(rules.buildMember(data, st, '', prev, d.members(), 'v1', deps), data, st, prev, d.members(), 'v1', deps), data, st, prev, Pay(d));
  d.members()[d.members().indexOf(prev)] = member;
  return d.save();
};
const raise = (d, id, next, from) => form(d, id, next, from);
const paid = (doc, id, month) => { const m = Pay(open[open.length - 1]).payAt(one(doc.members, id) || one(doc.former || [], id), month); return [m.baseSalary, m.hourlyRate]; };
/* Two of today's dashboards on a shop first saved by an old one. */
async function pair(more) {
  const old = await shop(more), a = device(), b = device(); await a.open(); await b.open();
  await rest([a, b, old]);
  return { a, b, old };
}

await ok('a raise on one and a phone number on the other: both stay, on both devices', async () => {
  const { a, b } = await pair();
  await raise(a, 'karim', { baseSalary: 5000, hourlyRate: 20, contractHours: 44 }, '2026-12');
  await form(b, 'karim', { phone: '0699' }, '2026-12');
  assert.ok(await rest([a, b]) <= 2);
  for (const doc of [server(), { members: a.members() }, { members: b.members() }]) {
    assert.equal(one(doc.members, 'karim').phone, '0699');
    assert.deepEqual([paid(doc, 'karim', '2026-11'), paid(doc, 'karim', '2026-12')], [[4000, 20], [5000, 20]]);
  }
});
await ok('somebody leaves on one: gone from the team everywhere, pay and hours kept everywhere, at rest with an old app open', async () => {
  const { a, b, old } = await pair();
  a.ms.leave('v1', 'karim', '2026-12-19'); await a.save();
  assert.ok(await rest([a, b, old]) <= 2);
  for (const d of [a, b]) assert.deepEqual([ids(d.ms.getMembers('v1')), ids(d.ms.getFormer('v1')), d.hours().karim['2026-12-19'], d.ms.getFormer('v1')[0].lastDay], [['amal', 'hind'], ['karim'], 6, '2026-12-19']);
  assert.deepEqual([ids(old.members()), 'karim' in old.hours()], [['amal', 'hind'], false]);
  assert.deepEqual([ids(server().members), ids(server().former), server().hours.karim], [['amal', 'hind'], ['karim'], { '2026-11-03': 8, '2026-12-19': 6 }]);
  assert.equal(/pinCode|password|phone/.test(JSON.stringify(b.ms.getFormer('v1'))), false);
});
await ok('a copy of the team from before the departure, opened a week later, brings nobody back', async () => {
  const { a, b } = await pair();
  const disk = new Map(b.disk); b.close();
  a.ms.leave('v1', 'karim', '2026-12-20'); await a.save(); at('2026-12-27T12:00');
  for (const kind of [{ old: false }, { old: true }]) {
    const late = device({ ...kind, disk: new Map(disk) }); await late.open();
    one(late.members(), 'amal').phone = '06' + (kind.old ? 1 : 2); await late.save();
    assert.ok(await rest([a, late]) <= 2);
    assert.deepEqual([ids(late.members()), ids(server().members), ids(server().former)], [['amal', 'hind'], ['amal', 'hind'], ['karim']]);
  }
});
await ok('removed on an old app: today\'s dashboard finds their pay and hours', async () => {
  const { a, old } = await pair();
  await oldRemove(old, 'karim');
  assert.ok(await rest([a, old]) <= 2);
  assert.deepEqual([ids(a.members()), ids(a.former())], [['amal', 'hind'], ['karim']]);
  assert.deepEqual({ ...a.hours().karim }, { '2026-11-03': 8, '2026-12-19': 6 });
});
await ok('« Ajouté par erreur »: erased on every device, and an old copy does not bring them back', async () => {
  const { a, b, old } = await pair();
  a.ms.leave('v1', 'karim', '', true); await a.save();
  assert.ok(await rest([b, old, a]) <= 2);
  one(old.members(), 'amal').phone = '0611'; await old.save(); await rest([a, b, old]);
  for (const d of [a, b]) assert.deepEqual([ids(d.members()), ids(d.former()), 'karim' in d.hours()], [['amal', 'hind'], [], false]);
  assert.deepEqual([ids(server().members), ids(server().former), 'karim' in server().hours], [['amal', 'hind'], [], false]);
  one(a.members(), 'amal').phone = '0612'; await a.save();
  assert.equal(await rest([old, b, a]), 0, 'the old app has nothing to send back');
});
await ok('a wrong last day corrected afterwards, or erased, reaches the others', async () => {
  const { a, b } = await pair();
  a.ms.leave('v1', 'karim', '2026-12-20'); await a.save(); await rest([a, b]);
  b.ms.leave('v1', 'karim', '2026-12-10'); await b.save(); await rest([a, b]);
  assert.deepEqual([a.former()[0].lastDay, server().former[0].lastDay], ['2026-12-10', '2026-12-10']);
  a.ms.leave('v1', 'karim', '', true); await a.save(); await rest([a, b]);
  assert.deepEqual([ids(a.former()), ids(b.former()), ids(server().former)], [[], [], []]);
});
await ok('a browser that has just taken this version learns who left, though the document did not move', async () => {
  const { a, old } = await pair();
  a.ms.leave('v1', 'karim', '2026-12-19'); await a.save(); await rest([a, old]);
  const rev = row().rev, updated = device({ disk: old.disk }); old.close(); await updated.open();
  assert.deepEqual([ids(updated.members()), ids(updated.former())], [['amal', 'hind'], ['karim']]);
  assert.deepEqual({ ...updated.hours().karim }, { '2026-11-03': 8, '2026-12-19': 6 });
  assert.deepEqual([row().rev, updated.posts()], [rev, 0], 'reading writes nothing');
});

console.log('· un taux de commission');
const rates = (doc, id) => ['2026-10', '2026-11', '2026-12'].map((mo) => Pay(open[open.length - 1]).rate.at(one(doc.members, id) || one(doc.former || [], id), mo).commissionRate);
await ok('a new rate on one, a raise on the other: both stay, each with its months, at rest with an old app open', async () => {
  const { a, b, old } = await pair({ commissionRate: 5 });
  await form(a, 'karim', { commissionRate: 8 }, '', '2026-12');
  await raise(b, 'karim', { baseSalary: 5000, hourlyRate: 20, contractHours: 44 }, '2026-11');
  assert.ok(await rest([a, b, old]) <= 2);
  for (const doc of [server(), { members: a.members() }, { members: b.members() }]) assert.deepEqual([rates(doc, 'karim'), paid(doc, 'karim', '2026-10'), paid(doc, 'karim', '2026-11')], [[5, 5, 8], [4000, 20], [5000, 20]]);
});
await ok('a rate changed on an old app counts from this month on every device, and the document comes to rest', async () => {
  const { a, b, old } = await pair({ commissionRate: 5 });
  one(old.members(), 'karim').commissionRate = 9; await old.save();
  assert.ok(await rest([a, b, old]) <= 2);
  for (const doc of [server(), { members: a.members() }, { members: b.members() }]) assert.deepEqual(rates(doc, 'karim'), [5, 5, 9]);
  one(old.members(), 'karim').phone = '0641'; await old.save();
  assert.ok(await rest([a, b, old]) <= 2);
  assert.deepEqual([rates(server(), 'karim'), one(server().members, 'karim').phone], [[5, 5, 9], '0641']);
});
await ok('a correction « Depuis le début » reaches the old app\'s next save unchanged', async () => {
  const { a, b, old } = await pair({ commissionRate: 5 });
  await form(a, 'karim', { commissionRate: 8 }, '', '2026-12'); await rest([a, b, old]);
  await form(b, 'karim', { commissionRate: 7 }, '', ''); await rest([a, b, old]);
  one(old.members(), 'amal').phone = '0642'; await old.save(); await rest([a, b, old]);
  for (const doc of [server(), { members: a.members() }, { members: b.members() }]) assert.deepEqual(rates(doc, 'karim'), [7, 7, 7]);
});
await ok('somebody who left: the server keeps their old rate, no screen is sent it, and nobody writes the team again', async () => {
  const { a, b, old } = await pair({ commissionRate: 5 });
  await form(a, 'karim', { commissionRate: 8 }, '', '2026-12'); await rest([a, b, old]);
  a.ms.leave('v1', 'karim', '2026-12-19'); await a.save();
  assert.ok(await rest([a, b, old]) <= 2);
  assert.deepEqual([rates(server(), 'karim'), /rateHistory/.test(JSON.stringify([a.former(), b.former()]))], [[5, 5, 8], false]);
  one(b.members(), 'amal').phone = '0643'; await b.save(); assert.ok(await rest([a, b, old]) <= 2);
  assert.deepEqual(rates(server(), 'karim'), [5, 5, 8]);
});

console.log('· un dernier jour à venir');
await ok('the day after, they leave the screen on their own: nothing is written, on this device or on the server', async () => {
  const { a, b } = await pair();
  a.ms.leave('v1', 'karim', '2026-12-24'); await a.save(); await rest([a, b]);
  assert.deepEqual([ids(b.ms.getMembers('v1')), ids(b.ms.getFormer('v1'))], [['amal', 'hind', 'karim'], []]);
  at('2026-12-25T04:30'); assert.deepEqual(ids(b.ms.getMembers('v1')), ['amal', 'hind', 'karim'], 'the shop closes after midnight');
  const rev = row().rev, disk = JSON.stringify([...b.disk]);
  at('2026-12-25T06:00');
  assert.deepEqual([ids(b.ms.getMembers('v1')), ids(b.ms.getFormer('v1'))], [['amal', 'hind'], ['karim']]);
  b.ms.ensureVenueData(b.window.KiwiVenue.getCurrentVenueData()); await rest([a, b]);
  assert.deepEqual([row().rev, JSON.stringify([...b.disk])], [rev, disk]);
});
await ok('the next save moves them out for good, and every device settles on it', async () => {
  const { a, b, old } = await pair();
  a.ms.leave('v1', 'karim', '2026-12-24'); await a.save(); await rest([a, b, old]);
  at('2026-12-25T12:00');
  one(b.members(), 'amal').phone = '0622'; await b.save();
  assert.deepEqual([ids(server().members), ids(server().former)], [['amal', 'hind'], ['karim']]);
  assert.ok(await rest([a, b, old]) <= 2);
  for (const d of [a, b]) assert.deepEqual([ids(d.ms.getMembers('v1')), ids(d.ms.getFormer('v1')), d.hours().karim['2026-12-19']], [['amal', 'hind'], ['karim'], 6]);
});
await ok('a last day put off on the phone wins over a laptop asleep since the day before', async () => {
  const { a, b } = await pair();
  a.ms.leave('v1', 'karim', '2026-12-24'); await a.save(); await rest([a, b]);
  at('2026-12-24T18:00'); b.ms.leave('v1', 'karim', '2026-12-31'); await b.save();
  at('2026-12-25T09:00');
  a.ms.ensureVenueData(a.window.KiwiVenue.getCurrentVenueData()); assert.deepEqual(ids(a.ms.getMembers('v1')), ['amal', 'hind'], 'what the laptop knows so far');
  one(a.members(), 'amal').phone = '0633'; await a.save(); await rest([a, b]);
  assert.deepEqual([ids(a.ms.getMembers('v1')), ids(b.ms.getMembers('v1')), ids(server().members), ids(server().former)], [['amal', 'hind', 'karim'], ['amal', 'hind', 'karim'], ['amal', 'hind', 'karim'], []]);
  assert.equal(one(server().members, 'amal').phone, '0633');
});
await ok('a departure can be cancelled before the day', async () => {
  const { a, b } = await pair();
  a.ms.leave('v1', 'karim', '2026-12-24'); await a.save(); await rest([a, b]);
  b.ms.leave('v1', 'karim', ''); await b.save(); await rest([a, b]);
  at('2026-12-26T12:00');
  assert.deepEqual([ids(a.ms.getMembers('v1')), one(a.members(), 'karim').lastDay], [['amal', 'hind', 'karim'], '']);
});

console.log('· les pièges');
await ok('a raise given on an old app to somebody who already had one: both months stay, on every device', async () => {
  const { a, b, old } = await pair();
  await raise(a, 'karim', { baseSalary: 4500, hourlyRate: 20, contractHours: 44 }, '2026-10'); await rest([a, b, old]);
  /* The old form rebuilds the record from its own fields: no history in it. */
  const { payHistory, ...form } = one(old.members(), 'karim'); old.root.byVenue.v1 = old.members().map((m) => (m.id === 'karim' ? { ...form, baseSalary: 5000 } : m)); await old.save();
  assert.ok(await rest([a, b, old]) <= 2);
  for (const doc of [server(), { members: a.members() }, { members: b.members() }]) assert.deepEqual(['2026-09', '2026-11', '2026-12'].map((mo) => paid(doc, 'karim', mo)[0]), [4000, 4500, 5000]);
});
await ok('a first raise given on an old app: both months, and nobody writes the team again for it', async () => {
  const { a, b, old } = await pair();
  one(old.members(), 'karim').baseSalary = 5000; await old.save();
  one(b.members(), 'hind').phone = '0655'; await b.save();   // `b` n'avait rien relu non plus
  assert.equal(await rest([a, b, old]), 0);
  for (const doc of [server(), { members: a.members() }, { members: b.members() }]) assert.deepEqual(['2026-11', '2026-12'].map((mo) => paid(doc, 'karim', mo)[0]), [4000, 5000]);
});
await ok('the same raise, given while others were saving: the old app sends back our history, and it still counts from this month', async () => {
  const { a, b, old } = await pair();
  await raise(a, 'karim', { baseSalary: 4500, hourlyRate: 20, contractHours: 44 }, '2026-10'); await rest([a, b, old]);
  const { payHistory, ...form } = one(old.members(), 'karim'); old.root.byVenue.v1 = old.members().map((m) => (m.id === 'karim' ? { ...form, baseSalary: 5000 } : m));
  one(a.members(), 'amal').phone = '0644'; await a.save(); await old.save();
  one(b.members(), 'hind').phone = '0655'; await b.save();   // `b` n'avait rien relu : sa copie se fond avec celle du serveur
  assert.deepEqual(['2026-09', '2026-11', '2026-12'].map((mo) => paid({ members: b.members() }, 'karim', mo)[0]), [4000, 4500, 5000]);
  await rest([old, a, b]);
  for (const doc of [server(), { members: a.members() }, { members: b.members() }]) assert.deepEqual([one(doc.members, 'amal').phone, ...['2026-09', '2026-11', '2026-12'].map((mo) => paid(doc, 'karim', mo)[0])], ['0644', 4000, 4500, 5000]);
});
await ok('the phone saves twice in a row, without reading the team again: the second save does not undo what the server knew', async () => {
  const { a, b, old } = await pair();
  await raise(a, 'karim', { baseSalary: 4500, hourlyRate: 20, contractHours: 44 }, '2026-10'); await rest([a, b, old]);
  one(a.members(), 'amal').phone = '0644'; await a.save();   // so the phone's own save has to blend with the server's copy, history included
  one(old.members(), 'karim').baseSalary = 5000; await old.save();
  for (const phone of ['0651', '0652']) {
    one(old.members(), 'hind').phone = phone; await old.save();
    assert.deepEqual([one(server().members, 'hind').phone, ...['2026-09', '2026-11', '2026-12'].map((mo) => paid(server(), 'karim', mo)[0])], [phone, 4000, 4500, 5000]);
  }
  one(old.members(), 'karim').baseSalary = 5200; await old.save();
  await rest([old, a, b]);
  for (const doc of [server(), { members: a.members() }, { members: b.members() }]) assert.deepEqual(['2026-09', '2026-11', '2026-12'].map((mo) => paid(doc, 'karim', mo)[0]), [4000, 4500, 5200]);
});
await ok('a locked dashboard sends nothing, and learns the departure once open', async () => {
  const { a, b } = await pair();
  a.ms.leave('v1', 'karim', '2026-12-19'); await a.save();
  const rev = row().rev, sent = b.posts(); b.lock(true); await b.pull(); await b.idle();
  assert.deepEqual([row().rev, b.posts()], [rev, sent]);
  b.lock(false); await b.idle(); await rest([a, b]);
  assert.deepEqual([ids(b.members()), ids(b.former())], [['amal', 'hind'], ['karim']]);
});
await ok('the last employee leaves: the device that saved it can still save the team after a reload', async () => {
  const { a } = await pair();
  for (const id of ['amal', 'hind']) { a.ms.leave('v1', id, '2026-12-20'); await a.save(); }
  a.ms.leave('v1', 'karim', '2026-12-24'); one(a.members(), 'karim').pinCode = one(a.members(), 'karim').password = String(1000 + Math.floor(Math.random() * 9000)); await a.save();
  at('2026-12-25T12:00'); a.ms.saveCustomTeams(); await a.save();
  assert.deepEqual([ids(server().members), ids(server().former)], [[], ['amal', 'hind', 'karim']]);
  const again = device({ disk: a.disk }); a.close(); await again.open();
  assert.deepEqual([ids(again.members()), ids(again.former())], [[], ['amal', 'hind', 'karim']]);
  again.members().push(person('nora', 'Nora')); await again.save();
  assert.deepEqual(ids(server().members), ['nora']);
});

open.splice(0).forEach((d) => d.close());
f.close();
Date.now = RealDate;
console.log(failed ? `\n✗ ${failed} échec(s), ${passed} réussite(s)` : `\n✓ ${passed} contrôles`);
process.exit(failed ? 1 : 0);
