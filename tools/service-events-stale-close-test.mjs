#!/usr/bin/env node
/* tools/service-events-stale-close-test.mjs · le « Réglée » d'un paiement au téléphone ne ferme plus la tablée suivante.
 *
 *   node tools/service-events-stale-close-test.mjs
 *
 * Nuit simulée 11 (7 déc.) : Salma encaisse la table 10 sur son téléphone ;
 * le « Réglée » de la table repart en arrière-plan (payments.js, quand le
 * serveur répond settlementPending). Elle installe aussitôt la tablée suivante
 * à la même table et prend sa commande. Le « Réglée » arrivait après
 * l'ouverture de la nouvelle visite : il ne nomme aucune visite, le serveur
 * l'appliquait à la nouvelle tablée, le téléphone affichait « Table réglée »
 * sous la commande et n'avait plus de « Lancer ». Un téléphone ferme toujours
 * la visite avant de publier libre ou réglée ; une table dont une visite est
 * ouverte n'est donc pas la sienne à fermer. On exécute la vraie route POST
 * /api/service/events sur une base construite depuis schema.sql. */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { employeeToken, EMPLOYEE_COOKIE } from '../functions/auth/_lib.js';
import * as events from '../functions/api/service/events.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const AUTH_SECRET = 'stale-close-fixture-only';
const M = 'resto-stale-close';
const STAFF = 'mem-salma';
let failures = 0, checks = 0;
const check = (label, cond, detail) => { checks++; if (cond) console.log('  ✓ ' + label); else { failures++; console.log('  ✗ ' + label + (detail ? '\n      ' + detail : '')); } };

const db = new DatabaseSync(':memory:');
db.exec(fs.readFileSync(path.join(ROOT, 'schema.sql'), 'utf8'));
const DB = { prepare(q) { let a = []; const st = {
  bind(...v) { a = v.map((x) => (x === undefined ? null : x)); return st; },
  first() { const r = db.prepare(q).get(...a); return r === undefined ? null : r; },
  all() { return { results: db.prepare(q).all(...a) }; },
  run() { const r = db.prepare(q).run(...a); return { success: true, meta: { changes: Number(r.changes) } }; },
}; return st; } };
const env = { DB, AUTH_SECRET };
const doc = (feature, data) => db.prepare('INSERT OR REPLACE INTO store_docs (merchant, feature, data, rev, updated_ts) VALUES (?, ?, ?, 1, ?)').run(M, feature, JSON.stringify(data), Date.now());
db.prepare('INSERT INTO merchant_config (merchant, features, updated_ts) VALUES (?, ?, ?)').run(M, JSON.stringify({ orderpro: true }), Date.now());
doc('employee-access', { members: [{ id: STAFF, firstName: 'Salma', lastName: 'Test', email: 'salma@example.invalid', function: 'Serveur', department: 'Salle', venueSlug: M }] });
doc('attendance', { entries: [{ id: 'att-1', memberId: STAFF, staffId: STAFF, name: 'Salma Test', inTs: Date.now() - 3600000, outTs: null, pauseTs: null }] });
doc('floorplan', { staff: [{ id: STAFF, name: 'Salma Test' }], tables: [{ id: 'T10', num: '10', covers: 2, servers: [STAFF] }, { id: 'T11', num: '11', covers: 2, servers: [STAFF] }] });
doc('service-events', { events: [], states: { '10': { table: '10', status: 'ka-yaklo', covers: 2, ts: Date.now() - 1000, source: 'employee', syncVersion: 2 } } });
const cookie = `${EMPLOYEE_COOKIE}=${await employeeToken(AUTH_SECRET, { memberId: STAFF, staffId: STAFF, merchant: M })}`;
const post = async (state) => {
  const res = await events.onRequestPost({ request: new Request('https://k.invalid/api/service/events', {
    method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: cookie }, body: JSON.stringify({ merchant: M, state }) }), env });
  return { status: res.status, data: await res.json().catch(() => ({})) };
};
const stateOf = (t) => JSON.parse(db.prepare("SELECT data FROM store_docs WHERE merchant = ? AND feature = 'service-events'").get(M).data).states[t];

/* The next party is seated at table 10: its visit is open. */
db.prepare("INSERT INTO table_sessions (id, merchant, mode, table_no, status, opened_ts, seen_ts) VALUES ('tsx-next', ?, 'table', '10', 'open', ?, ?)").run(M, Date.now(), Date.now());
for (const status of ['khlass', 'khawya']) {
  const r = await post({ table: '10', status, covers: 2, syncVersion: 2 });
  check(`a late « ${status} » from the phone is answered without an error`, r.status === 200 && r.data.ok === true, JSON.stringify(r));
  check(`and leaves the new party « en cours »`, stateOf('10').status === 'ka-yaklo', JSON.stringify(stateOf('10')));
}
const busy = await post({ table: '10', status: 'bgha-ykhlass', covers: 2, syncVersion: 2 });
check('the phone can still ask for the bill on the open visit', busy.status === 200 && stateOf('10').status === 'bgha-ykhlass', JSON.stringify(stateOf('10')));

/* No open visit: freeing and « Réglée » work as before. */
db.prepare("UPDATE table_sessions SET status = 'closed', closed_ts = ? WHERE id = 'tsx-next'").run(Date.now());
const paid = await post({ table: '10', status: 'khlass', covers: 2, syncVersion: 2 });
check('once the visit is closed, « Réglée » is written', paid.status === 200 && stateOf('10').status === 'khlass', JSON.stringify(stateOf('10')));
const free = await post({ table: '11', status: 'khawya', covers: 0, syncVersion: 2 });
check('a table with no visit is freed as before', free.status === 200 && free.data.ok === true, JSON.stringify(free));
db.prepare("INSERT INTO table_sessions (id, merchant, mode, table_no, status, opened_ts, seen_ts) VALUES ('tsx-t11', ?, 'table', 'T11', 'open', ?, ?)").run(M, Date.now(), Date.now());
const viaAlias = await post({ table: '11', status: 'khawya', covers: 0, syncVersion: 2 });
check('a visit filed under « T11 » protects table 11 too', viaAlias.data.superseded === true, JSON.stringify(viaAlias));

if (failures) { console.log(`\nservice-events-stale-close : ${failures} échec(s) sur ${checks}`); process.exit(1); }
console.log(`✓ service-events-stale-close : ${checks} contrôles`);
