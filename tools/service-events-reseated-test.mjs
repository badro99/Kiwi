#!/usr/bin/env node
/* tools/service-events-reseated-test.mjs · l'état « Réglée » d'un téléphone ne
 * survit pas à la tablée suivante (rework serveur, suite de l'étape 11).
 *
 *   node tools/service-events-reseated-test.mjs
 *
 * /api/service/events ignore un instantané de la caisse qui DIFFÈRE d'un état
 * écrit par un téléphone tant que la caisse n'a pas renvoyé ce même état
 * (operationalAwaitingAck) : sans cette règle, la photo « encore occupée » de
 * la caisse effaçait une addition demandée avant que la caisse l'ait lue.
 * Mais une table payée au téléphone reste « Réglée », et la caisse qui installe
 * aussitôt la tablée suivante ne renvoie jamais « Réglée » : l'état du
 * téléphone survivait à sa visite, chaque photo de la caisse était ignorée, et
 * tout écran qui lit l'état partagé voyait « Réglée » sur une table occupée.
 * Une visite ouverte APRÈS l'état du téléphone (deux heures de ce serveur)
 * tranche : la caisse a raison sur la nouvelle tablée.
 * On exécute le vrai syncTableSnapshot sur une base construite depuis schema.sql. */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { syncTableSnapshot } from '../functions/api/service/events.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let failures = 0, checks = 0;
const check = (label, cond, detail) => { checks++; if (cond) console.log('  ✓ ' + label); else { failures++; console.log('  ✗ ' + label + (detail ? '\n      ' + detail : '')); } };

const SCHEMA = fs.readFileSync(path.join(ROOT, 'schema.sql'), 'utf8');
function makeEnv() {
  const db = new DatabaseSync(':memory:');
  db.exec(SCHEMA);
  const DB = {
    prepare(query) {
      let args = [];
      const st = {
        bind(...a) { args = a.map((v) => (v === undefined ? null : v)); return st; },
        first() { const r = db.prepare(query).get(...args); return r === undefined ? null : r; },
        all() { return { results: db.prepare(query).all(...args) }; },
        run() { const r = db.prepare(query).run(...args); return { meta: { changes: Number(r.changes) } }; },
      };
      return st;
    },
    batch: async (list) => Promise.all(list.map((s) => s.run())),
  };
  return { db, env: { DB } };
}
const M = 'resto';
function night(phoneState, visitOpenedAt) {
  const { db, env } = makeEnv();
  const put = (feature, data) => db.prepare('INSERT INTO store_docs (merchant, feature, data, rev, updated_ts) VALUES (?, ?, ?, 1, ?)')
    .run(M, feature, JSON.stringify(data), Date.now());
  put('floorplan', { tables: [{ id: 't2', num: 2, seats: 4 }, { id: 't3', num: 3, seats: 4 }] });
  put('service-events', { events: [], states: { '2': { table: '2', covers: 4, syncVersion: 2, ...phoneState } } });
  if (visitOpenedAt) db.prepare("INSERT INTO table_sessions (id, merchant, mode, table_no, status, opened_ts, seen_ts) VALUES (?, ?, 'table', '2', 'open', ?, ?)")
    .run('tsx-new', M, visitOpenedAt, visitOpenedAt);
  const state = () => JSON.parse(db.prepare("SELECT data FROM store_docs WHERE merchant = ? AND feature = 'service-events'").get(M).data).states['2'];
  return { env, state };
}
const caisse = (env, status, covers = 2) => syncTableSnapshot(env, M, [{ table: '2', status, covers, syncVersion: 2 }], 'caisse', null);
const now = Date.now();

/* 1. Payée au téléphone il y a une minute, la caisse installe la tablée suivante ensuite. */
{
  const n = night({ status: 'khlass', ts: now - 60_000, source: 'employee' }, now - 30_000);
  const r = await caisse(n.env, 'ka-yaklo');
  check('la caisse installe la tablée suivante : la table est « en cours » pour tout le monde', r.ok && n.state().status === 'ka-yaklo', JSON.stringify(n.state()));
  check('ses couverts sont ceux de la nouvelle tablée', n.state().covers === 2);
  check('l\'état vient désormais de la caisse', n.state().source === 'caisse');
}

/* 1b. Nuit 13 : une photo « Libre » ou « Réglée » de la caisse en retard sur la visite neuve ne libère pas la table. */
for (const lag of ['khawya', 'khlass']) {
  const n = night({ status: 'ka-yaklo', ts: now - 60_000, source: 'employee' }, now - 30_000);
  await caisse(n.env, lag, 0);
  check(`une visite ouverte après l'état du téléphone : la photo « ${lag} » de la caisse ne la libère pas`, n.state().status === 'ka-yaklo' && n.state().source === 'employee', JSON.stringify(n.state()));
}

/* 2. La règle d'origine tient : sans nouvelle visite, l'état du téléphone attend l'écho de la caisse. */
{
  const n = night({ status: 'bgha-ykhlass', ts: now - 5_000, source: 'employee' }, now - 20 * 60_000);
  await caisse(n.env, 'ka-yaklo');
  check('« Addition demandée » au téléphone : la photo « occupée » de la caisse ne l\'efface pas', n.state().status === 'bgha-ykhlass' && n.state().source === 'employee', JSON.stringify(n.state()));
}
{
  const n = night({ status: 'khlass', ts: now - 60_000, source: 'employee' }, 0);
  await caisse(n.env, 'ka-yaklo');
  check('« Réglée » au téléphone, aucune visite ouverte : la caisse en retard ne la rouvre pas', n.state().status === 'khlass', JSON.stringify(n.state()));
}
{
  const n = night({ status: 'khlass', ts: now - 60_000, source: 'employee' }, now - 5 * 60_000);
  await caisse(n.env, 'ka-yaklo');
  check('une visite ouverte AVANT le paiement (la tablée réglée elle-même) ne lève pas l\'attente', n.state().status === 'khlass', JSON.stringify(n.state()));
}

/* 3. L'écho attendu passe toujours. */
{
  const n = night({ status: 'khlass', ts: now - 60_000, source: 'employee' }, 0);
  await caisse(n.env, 'khlass', 4);
  check('la caisse qui renvoie « Réglée » acquitte l\'état du téléphone', n.state().status === 'khlass' && n.state().source === 'caisse', JSON.stringify(n.state()));
}

if (failures) { console.log(`\nservice-events-reseated : ${failures} échec(s) sur ${checks}`); process.exit(1); }
console.log(`✓ service-events-reseated : ${checks} contrôles`);
