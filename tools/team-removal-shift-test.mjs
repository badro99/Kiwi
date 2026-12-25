#!/usr/bin/env node
import vm from 'node:vm';
import teamTestSource from './team-test-source.cjs';
import { dashboard } from './payroll-harness.mjs';
import Catalog from '../assets/permissions-catalog.js';
/* Équipe · retirer quelqu'un en plein service clôt son pointage.
 *
 * 2026-10-12. Un salarié retiré pendant son service gardait son pointage
 * OUVERT : son app employé est déconnectée, la caisse ne l'affiche plus, donc
 * personne ne pouvait plus le clore, et /api/team/live comptait ses heures
 * jusqu'à « maintenant » à chaque lecture. Le tableau de bord les refusionnait
 * ensuite toutes les secondes dans son stockage local.
 *
 * Exécute les vrais functions/api/store.js et functions/api/team/live.js sur une
 * base SQLite en mémoire, puis contrôle le côté tableau de bord.
 */
import { DatabaseSync } from 'node:sqlite';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = process.env.KIWI_ROOT || path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const { onRequestPost: storePost } = await import(pathToFileURL(path.join(ROOT, 'functions/api/store.js')).href);
const { onRequestGet: teamLiveGet } = await import(pathToFileURL(path.join(ROOT, 'functions/api/team/live.js')).href);
const { makeSession, sessionCookie, DEMO_MERCHANTS } = await import(pathToFileURL(path.join(ROOT, 'functions/auth/_lib.js')).href);

let checks = 0;
const check = (yes, msg) => { assert.ok(yes, msg); checks++; console.log('  ✓ ' + msg); };

const AUTH_SECRET = 'team-removal-shift-secret-0123456';
const SHOP = 'cafe-pointage-banc';
const now = Date.now();
const H = 3600000, M = 60000;

const db = new DatabaseSync(':memory:');
db.exec(`
CREATE TABLE accounts (id TEXT PRIMARY KEY, email TEXT, business TEXT, salt TEXT, hash TEXT, created_ts INTEGER, status TEXT, session_epoch INTEGER NOT NULL DEFAULT 0);
CREATE TABLE merchant_config (merchant TEXT PRIMARY KEY, features TEXT, plan TEXT, type TEXT, account_id TEXT, name TEXT, status TEXT, till_epoch INTEGER NOT NULL DEFAULT 0, updated_ts INTEGER);
CREATE TABLE store_docs (merchant TEXT, feature TEXT, data TEXT, rev INTEGER, updated_ts INTEGER, PRIMARY KEY (merchant, feature));
CREATE TABLE session_locks (sid TEXT PRIMARY KEY, account_id TEXT NOT NULL, locked_ts INTEGER NOT NULL);
CREATE TABLE session_tiers (sid TEXT PRIMARY KEY, account_id TEXT NOT NULL, tier TEXT NOT NULL, staff_id TEXT, updated_ts INTEGER NOT NULL);
CREATE TABLE staff_pins (id TEXT PRIMARY KEY, merchant TEXT, pin TEXT, name TEXT, role TEXT, created_ts INTEGER);
CREATE TABLE employee_auth_versions (merchant TEXT NOT NULL, member_id TEXT NOT NULL, auth_version INTEGER NOT NULL DEFAULT 0, pin_digest TEXT NOT NULL, updated_ts INTEGER NOT NULL, PRIMARY KEY (merchant, member_id));
CREATE TABLE pair_attempts (ip TEXT PRIMARY KEY, fails INTEGER, first_ts INTEGER, blocked_until INTEGER);
`);
db.prepare(`INSERT INTO accounts VALUES ('acc-1','o@banc.test','Café Banc','s','h',?,'active',0)`).run(now);
db.prepare(`INSERT INTO merchant_config VALUES (?, '{}','pro','restaurant','acc-1','Café Banc','active',0,?)`).run(SHOP, now);

const member = (id, firstName) => ({ id, firstName, lastName: 'T.', email: `${id}@banc.test`, function: 'Serveur', department: 'Salle', pinCode: '', password: '' });
const TEAM = { members: [member('m1', 'Samira'), member('m2', 'Rachid'), member('m3', 'Nadia')], hours: {}, shifts: {} };
const ATT = { entries: [
  { id: 'a1', memberId: 'm1', name: 'Samira', inTs: now - 3 * H },
  { id: 'a2', memberId: 'm2', name: 'Rachid', inTs: now - 2 * H, pauseTs: now - 20 * M, breaks: [] },
  { id: 'a3', memberId: 'm3', name: 'Nadia', inTs: now - 26 * H, outTs: now - 20 * H },
] };
db.prepare(`INSERT INTO store_docs VALUES (?,'team',?,1,?)`).run(SHOP, JSON.stringify(TEAM), now);
db.prepare(`INSERT INTO store_docs VALUES (?,'attendance',?,1,?)`).run(SHOP, JSON.stringify(ATT), now);

const env = { AUTH_SECRET, DB: {
  prepare(q) {
    const st = db.prepare(q);
    return { bind(...p) { return {
      async first() { const row = st.get(...p); return row === undefined ? null : row; },
      async all() { return { results: st.all(...p) }; },
      async run() { const r = st.run(...p); return { meta: { changes: r.changes }, success: true }; },
    }; } };
  },
  async batch(stmts) {
    db.exec('BEGIN');
    try { const out = []; for (const s of stmts) out.push(await s.run()); db.exec('COMMIT'); return out; }
    catch (e) { try { db.exec('ROLLBACK'); } catch (_) {} throw e; }
  },
} };
const owner = sessionCookie(await makeSession('acc-1', AUTH_SECRET));
const doc = (feature) => { const r = db.prepare('SELECT data, rev FROM store_docs WHERE merchant = ? AND feature = ?').get(SHOP, feature); return { data: JSON.parse(r.data), rev: r.rev }; };
const entry = (id) => doc('attendance').data.entries.find((e) => e.id === id);
const writeTeam = (data) => storePost({ request: new Request('https://k/api/store', { method: 'POST',
  headers: { 'Content-Type': 'application/json', Cookie: owner },
  body: JSON.stringify({ feature: 'team', merchant: SHOP, data, baseRev: doc('team').rev }) }), env });
const liveHours = async () => {
  const res = await teamLiveGet({ request: new Request(`https://k/api/team/live?merchant=${SHOP}`, { headers: { Cookie: owner, 'CF-Connecting-IP': '10.0.0.2' } }), env });
  const body = await res.json();
  const total = (id) => Object.values(body.pointedHours[id] || {}).reduce((a, b) => a + Number(b || 0), 0);
  return { status: res.status, total, members: body.members };
};

check(!DEMO_MERCHANTS[SHOP], 'the bench store is not a demo slug (a demo slug lets anyone in)');

/* 1 · Samira est retirée en plein service, il y a 30 minutes */
const gone1 = now - 30 * M;
{
  const res = await writeTeam({ members: [member('m2', 'Rachid'), member('m3', 'Nadia')], hours: {}, shifts: {}, removed: [{ id: 'm1', ts: gone1 }] });
  check(res.status === 200, 'the owner removes a member who is on duty');
  const a1 = entry('a1');
  check(a1.outTs === gone1 && a1.closedBy === 'removal', 'their open shift is closed at the removal time, and says so');
  check(!entry('a2').outTs && entry('a3').outTs === now - 20 * H, 'the other shifts are untouched (one open, one long closed)');
  const live = await liveHours();
  check(live.status === 200 && Math.abs(live.total('m1') - 2.5) < 0.02, 'pointed hours stop at the removal: 2.5 h, not 3 h and counting');
}

/* 2 · Rachid est retiré pendant sa pause */
const gone2 = now - 5 * M;
{
  const res = await writeTeam({ members: [member('m3', 'Nadia')], hours: {}, shifts: {}, removed: [{ id: 'm1', ts: gone1 }, { id: 'm2', ts: gone2 }] });
  const a2 = entry('a2');
  const last = (a2.breaks || []).slice(-1)[0] || {};
  check(res.status === 200 && a2.outTs === gone2 && !a2.pauseTs && last.inTs === now - 20 * M && last.outTs === gone2, 'a member removed on a break: the break closes with the shift, at the same instant');
  const live = await liveHours();
  check(Math.abs(live.total('m2') - (115 - 15) / 60) < 0.02, 'and their hours are the shift minus the break (1 h 40)');
}

/* 3 · Une seconde écriture ne touche à rien */
{
  const before = doc('attendance').rev;
  const res = await writeTeam({ members: [member('m3', 'Nadia')], hours: {}, shifts: {}, removed: [{ id: 'm1', ts: gone1 }, { id: 'm2', ts: gone2 }] });
  check(res.status === 200 && doc('attendance').rev === before, 'idempotent: rewriting the team does not rewrite attendance');
}

/* 4 · Un pointage resté ouvert, écrit avant le correctif : la lecture s'arrête au retrait */
{
  const att = doc('attendance');
  att.data.entries.push({ id: 'a9', memberId: 'm9', name: 'Ancien', inTs: now - 5 * H });
  db.prepare(`UPDATE store_docs SET data = ? WHERE merchant = ? AND feature = 'attendance'`).run(JSON.stringify(att.data), SHOP);
  const team = doc('team');
  team.data.removed = [...(team.data.removed || []), { id: 'm9', ts: now - 4 * H }];
  db.prepare(`UPDATE store_docs SET data = ? WHERE merchant = ? AND feature = 'team'`).run(JSON.stringify(team.data), SHOP);
  const live = await liveHours();
  check(Math.abs(live.total('m9') - 1) < 0.02, 'an old open shift of a removed member counts up to the removal (1 h), not to now (5 h)');
  check(!live.members.some((x) => x.id === 'm9' || x.id === 'm1'), 'removed members are not on the live roster');
}

/* 5 · Le tableau de bord prévient, et ne refusionne pas les heures d'un retiré */
for (const lang of ['fr', 'en', 'ar']) {
  const { core, key, state, context } = dashboard(lang, '2026-10-07T12:00:00Z');
  state.byVenue[key] = [{ id: 'on', firstName: 'Nadia' }, { id: 'off', firstName: 'Omar' }];
  /* La fenêtre, en papier : ses éléments gardent ce que team/leaving.js y pose. */
  const box = (nodes) => ({ close() {}, el: { querySelector: (s) => (s in nodes ? nodes[s] : (nodes[s] = { value: '2026-10-07', style: {}, listeners: {}, addEventListener(t, f) { this.listeners[t] = f; }, setAttribute() {}, removeAttribute() {} })) } });
  let body = '', nodes;
  const live = [{ id: 'on', status: 'on-duty', since: Date.parse('2026-10-07T08:30:00Z') }, { id: 'off', status: 'off-duty', since: Date.parse('2026-10-07T08:30:00Z') }];
  context.KiwiTeamParts.leaving.create({ ...core, memberState: context.Kiwi.__teamMemberState, rolePreview: () => '', live: () => ({ members: live }), done() {},
    modal: (o) => { body = o.body; nodes = {}; if (!/data-kt-del-onduty/.test(body)) nodes['[data-kt-del-onduty]'] = null; return box(nodes); } });
  const at = new Date(live[0].since), hm = String(at.getHours()).padStart(2, '0') + ':' + String(at.getMinutes()).padStart(2, '0');
  core.handlers['kt-delete-member'](null, 'on');
  const said = /<p[^>]*data-kt-del-onduty>([^<]*)<\/p>/.exec(body);
  check(said && said[1].includes(hm), `[${lang}] the remove dialog says they are on duty since ${hm}`);
  nodes['[data-kt-last]'].value = '2026-10-31'; nodes['[data-kt-last]'].listeners.input();
  check(nodes['[data-kt-del-onduty]'].hidden === true, `[${lang}] a later last day closes no shift today, the warning goes`);
  core.handlers['kt-delete-member'](null, 'off');
  check(!/data-kt-del-onduty/.test(body), `[${lang}] nothing about a shift for somebody who is not on duty`);
  /* Le code d'un propriétaire ne s'arrête pas avec sa fiche (functions/auth/_staff-codes.js › staffRowsOf) : la fenêtre ne le promet pas, et dit où l'enlever. */
  const promises = { fr: /code (s’arrête|marche)/, en: /code (stops|works)/, ar: /الرمز/ }[lang];
  const says = (title, day) => {
    state.byVenue[key][1].function = title; core.handlers['kt-delete-member'](null, 'off');
    nodes['[data-kt-last]'].value = day; nodes['[data-kt-last]'].listeners.input();
    return [promises.test(nodes['[data-kt-last-said]'].textContent), /<p[^>]*data-kt-last-owner>[^<]+<\/p>/.test(body)];
  };
  for (const day of ['2026-10-07', '2026-10-31']) {
    check(['Propriétaire ', ...Catalog.OWNER_TITLE_LIST].every((title) => String(says(title, day)) === 'false,true'), `[${lang}] an owner’s code goes on after ${day}, and the dialog says so`);
    check(['Vendeur', 'Directeur', 'Manager', ''].every((title) => String(says(title, day)) === 'true,false'), `[${lang}] everybody else’s stops (${day})`);
  }
}
{
  const source = teamTestSource(), start = source.indexOf('  function pollLiveTeam('), hours = { hoursByVenue: { v: {} }, removedByVenue: { v: [{ id: 'erased', ts: 1 }, { id: 'left', ts: 1 }] }, formerByVenue: { v: [{ id: 'left', lastDay: '2026-10-06' }] } };
  let depth = 0, end = source.indexOf('{', start); do { if (source[end] === '{') depth++; else if (source[end] === '}') depth--; end++; } while (depth);
  const page = vm.createContext({ document: { hidden: false }, liveTeamBusy: false, isCustomVenue: () => true, teamSlug: () => 'shop', teamVenueKey: () => 'v', liveTeamSignature: '', liveTeamRoster: '', liveTeamHoursOnly: false, liveTeamDelay: 1000, LIVE_TEAM_FAST_MS: 1000,
    fetchDeadline: async () => ({ ok: true, json: async () => ({ ok: true, merchant: 'shop', members: [], pointedHours: { erased: { '2026-10-06': 8 }, left: { '2026-10-06': 7 } } }) }),
    memberState: { resetReadFailure() {}, current: () => hours }, window: { __kiwiTeamV2: hours }, noteProfileState() {}, persistTeams() {}, applyLiveTeam() {}, teamReadTimedOut() {} });
  vm.runInContext(source.slice(start, end), page);
  await page.pollLiveTeam();
  check(!hours.hoursByVenue.v.erased, 'the live poller no longer merges the hours of somebody erased back');
  check(hours.hoursByVenue.v.left['2026-10-06'] === 7, 'and still brings the ones of somebody who left: they are owed');
}

console.log(`\nteam-removal-shift: ${checks} passed, 0 failed`);
