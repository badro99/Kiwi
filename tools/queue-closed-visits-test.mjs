#!/usr/bin/env node
/* tools/queue-closed-visits-test.mjs · la file dit quelles visites viennent de se fermer, les plus récentes d'abord.
 *
 *   node tools/queue-closed-visits-test.mjs
 *
 * /api/order/queue renvoie `closedSessions` à chaque sondage : la caisse y lit
 * qu'une table a été réglée ailleurs (boucle de fermeture de caisse-app.js), le
 * téléphone du serveur y lit qu'une commande de la tablée d'avant ne fait plus
 * partie de l'addition. La liste couvre douze heures et s'arrête à 200 lignes.
 * Elle était triée de la plus ANCIENNE à la plus récente : passé deux cents
 * visites fermées dans la journée, les fermetures de la dernière minute, les
 * seules qui comptent, tombaient de la liste. On exécute le vrai pollQueue sur
 * une base construite depuis schema.sql. */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { pollQueue } from '../functions/api/order/_queue-poll.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let failures = 0, checks = 0;
const check = (label, cond, detail) => { checks++; if (cond) console.log('  ✓ ' + label); else { failures++; console.log('  ✗ ' + label + (detail ? '\n      ' + detail : '')); } };

const db = new DatabaseSync(':memory:');
db.exec(fs.readFileSync(path.join(ROOT, 'schema.sql'), 'utf8'));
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
const M = 'resto-closed';
const now = Date.now();
const close = db.prepare("INSERT INTO table_sessions (id, merchant, mode, table_no, status, opened_ts, seen_ts, closed_ts, closed_by) VALUES (?, ?, 'table', ?, 'closed', ?, ?, ?, 'service-payment')");
/* Une grosse journée : 260 tablées réglées depuis ce matin, puis la table 4 il y a dix secondes. */
for (let i = 0; i < 260; i++) { const ts = now - 11 * 3600e3 + i * 120e3; close.run('old-' + i, M, String(1 + (i % 12)), ts - 900e3, ts, ts); }
close.run('just-paid', M, '4', now - 1200e3, now - 10e3, now - 10e3);

const res = await pollQueue({ env: { DB }, url: new URL('https://kiwi.test/api/order/queue?merchant=' + M + '&since=0'), merchant: M, role: 'caisse', service: null });
const body = await res.json();
const ids = (body.closedSessions || []).map((s) => s.id);
check('la visite réglée il y a dix secondes est dans la liste des fermetures', ids.includes('just-paid'), `${ids.length} fermetures, dernière: ${ids[ids.length - 1]}`);
check('la liste garde sa borne de deux cents lignes', ids.length === 200, String(ids.length));
const ts = (body.closedSessions || []).map((s) => s.closed_ts);
check('elle reste rangée de la plus ancienne à la plus récente, comme ses lecteurs l\'attendent', ts.every((t, i) => !i || ts[i - 1] <= t));

if (failures) { console.log(`\nqueue-closed-visits : ${failures} échec(s) sur ${checks}`); process.exit(1); }
console.log(`✓ queue-closed-visits : ${checks} contrôles`);
