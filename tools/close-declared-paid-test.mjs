#!/usr/bin/env node
/* tools/close-declared-paid-test.mjs · la fermeture d'une table réglée dit ce que la caisse a encaissé.
 *
 *   node tools/close-declared-paid-test.mjs
 *
 * Nuit simulée 6 (6 déc.) : table 8, deux commandes sur la visite, 183,50 MAD
 * (le téléphone) puis 101,50 (l'autre caisse). La caisse 2 ne voyait que la
 * première et l'a encaissée en deux parts. Sa fermeture (closeSession, settle)
 * est arrivée au serveur avant la deuxième part : 91,75 enregistrés sur 285, un
 * montant qui ne tombe sur aucune commande, donc « tout est soldé comme
 * avant » (settleCoveredOrders), et les 101,50 de l'autre caisse sont partis
 * payés sans que personne les encaisse.
 * La caisse envoie maintenant, avec la fermeture, ce qu'elle a encaissé sur la
 * visite (`paidCents`). Le serveur s'en sert pour ne solder que les commandes
 * couvertes ; un montant qui ne tombe toujours sur aucune commande garde la
 * règle d'avant. On exécute le vrai closeVisit sur une base construite depuis
 * schema.sql. */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { closeVisit } from '../functions/api/order/_queue-payments.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let failures = 0, checks = 0;
const check = (label, cond, detail) => { checks++; if (cond) console.log('  ✓ ' + label); else { failures++; console.log('  ✗ ' + label + (detail ? '\n      ' + detail : '')); } };
const SCHEMA = fs.readFileSync(path.join(ROOT, 'schema.sql'), 'utf8');
const M = 'resto-close', S = 'tsx-' + 'a'.repeat(22);

async function night({ paidCents, sales }) {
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
  };
  const now = Date.now();
  db.prepare("INSERT INTO table_sessions (id, merchant, mode, table_no, status, opened_ts, seen_ts) VALUES (?, ?, 'table', '8', 'open', ?, ?)").run(S, M, now - 120e3, now - 120e3);
  const order = db.prepare("INSERT INTO orders (id, merchant, mode, table_no, session_id, status, total, created_ts, updated_ts, number, channel, lines) VALUES (?, ?, 'table', '8', ?, 'accepted', ?, ?, ?, ?, ?, '[]')");
  order.run('ord-phone-188', M, S, 183.5, now - 60e3, now - 60e3, 188, 'serveur');
  order.run('ord-till-a-196', M, S, 101.5, now - 30e3, now - 30e3, 196, 'caisse');
  const sale = db.prepare("INSERT INTO sales (id, merchant, amount, amount_cents, method, label, ts, session_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?)");
  sales.forEach((c, i) => sale.run('s' + i, M, c / 100, c, 'cash', 'Table 8 · part ' + (i + 1), now - 5e3 + i, S));
  const b = { merchant: M, closeSession: S, closedBy: 'settle', ...(paidCents != null ? { paidCents } : {}) };
  const res = await closeVisit({ context: null, env: { DB }, b, merchant: M, now, employee: null, pinActor: null });
  const body = await res.json();
  const paid = Object.fromEntries(db.prepare('SELECT id, paid_ts FROM orders').all().map((r) => [r.id, !!r.paid_ts]));
  return { body, paid };
}

/* 1. La fermeture double la deuxième part : la caisse dit 183,50 encaissés. */
{
  const n = await night({ paidCents: 18350, sales: [9175] });
  check('la visite se ferme', n.body.ok === true && n.body.closed === 1, JSON.stringify(n.body));
  check('la commande que la caisse a encaissée passe payée', n.paid['ord-phone-188'] === true);
  check('celle de l\'autre caisse, jamais encaissée, reste due', n.paid['ord-till-a-196'] === false, JSON.stringify(n.paid));
  check('et la réponse chiffre le reste à la caisse (101,50 MAD)', n.body.owedCents === 10150, JSON.stringify(n.body));
}
/* 2. Les deux parts sont déjà là : rien ne change (la règle existait). */
{
  const n = await night({ paidCents: 18350, sales: [9175, 9175] });
  check('les deux parts arrivées avant : même résultat', n.paid['ord-phone-188'] && !n.paid['ord-till-a-196'] && n.body.owedCents === 10150, JSON.stringify(n));
}
/* 3. La caisse a tout encaissé : tout est soldé. */
{
  const n = await night({ paidCents: 28500, sales: [9175] });
  check('la caisse dit avoir tout encaissé : toute la visite passe payée', n.paid['ord-phone-188'] && n.paid['ord-till-a-196'] && !n.body.owedCents, JSON.stringify(n));
}
/* 4. Une ancienne caisse, sans montant : la règle d'avant, inchangée. */
{
  const n = await night({ paidCents: null, sales: [9175] });
  check('sans montant déclaré (ancienne caisse) : tout est soldé comme avant', n.paid['ord-phone-188'] && n.paid['ord-till-a-196'], JSON.stringify(n));
}
/* 5. Un montant déclaré absurde ne solde jamais plus que la règle d'avant. */
{
  const n = await night({ paidCents: 'beaucoup', sales: [9175] });
  check('un montant illisible est ignoré', n.paid['ord-phone-188'] && n.paid['ord-till-a-196'] && n.body.ok, JSON.stringify(n));
}

if (failures) { console.log(`\nclose-declared-paid : ${failures} échec(s) sur ${checks}`); process.exit(1); }
console.log(`✓ close-declared-paid : ${checks} contrôles`);
