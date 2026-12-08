#!/usr/bin/env node
/* tools/close-pending-order-test.mjs · une fermeture « réglée » ne solde pas une commande qu'aucune caisse n'a acceptée.
 *
 *   node tools/close-pending-order-test.mjs
 *
 * sync-ledger, « deux commandes QR sur une visite, encaissées une à une »
 * (rouge une fois sur trois sur main, 8 déc.) : table 11, un café à 12,25 puis
 * une pastilla à 85, envoyés du téléphone du client. La caisse encaisse le café ;
 * son relevé n'a pas encore vu la pastilla, la table lui paraît réglée et elle
 * envoie closeSession + closedBy settle, sans paidCents (la vente du QR part en
 * « À emporter », sans visite). Le serveur ne voyait aucun argent sur la visite,
 * donc « tout est soldé comme avant » : la pastilla, encore « pending », est
 * partie payée et la visite fermée. Personne ne l'avait mise sur une addition :
 * une commande en attente d'acceptation n'est sur aucun ticket de caisse.
 * Maintenant une fermeture réglée laisse dues les commandes en attente et garde
 * la visite ouverte tant qu'il y en a ; les commandes acceptées gardent la règle
 * d'avant. On exécute le vrai closeVisit sur une base construite depuis schema.sql. */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { closeVisit } from '../functions/api/order/_queue-payments.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let failures = 0;
const check = (label, cond, detail) => { if (cond) console.log('  ✓ ' + label); else { failures++; console.log('  ✗ ' + label + (detail ? '\n      ' + detail : '')); } };
const SCHEMA = fs.readFileSync(path.join(ROOT, 'schema.sql'), 'utf8');
const M = 'resto-qr', S = 'tsx-' + 'b'.repeat(22);

/* orders: [id, total, status, paid?] ; sales: centimes on the visit ; paidCents: what the till declares. */
async function close({ orders, sales = [], paidCents }) {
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
  db.prepare("INSERT INTO table_sessions (id, merchant, mode, table_no, status, opened_ts, seen_ts) VALUES (?, ?, 'table', '11', 'open', ?, ?)").run(S, M, now - 120e3, now - 120e3);
  const ins = db.prepare("INSERT INTO orders (id, merchant, mode, table_no, session_id, status, total, created_ts, updated_ts, number, channel, lines, paid_ts) VALUES (?, ?, 'table', '11', ?, ?, ?, ?, ?, ?, 'qr', '[]', ?)");
  orders.forEach(([id, total, status, paid], i) => ins.run(id, M, S, status, total, now - 60e3 + i * 1000, now - 60e3 + i * 1000, 5 + i, paid ? now - 2e3 : null));
  const sale = db.prepare("INSERT INTO sales (id, merchant, amount, amount_cents, method, label, ts, session_id) VALUES (?, ?, ?, ?, 'cash', 'Table 11', ?, ?)");
  sales.forEach((c, i) => sale.run('s' + i, M, c / 100, c, now - 1e3 + i, S));
  const b = { merchant: M, closeSession: S, closedBy: 'settle', ...(paidCents != null ? { paidCents } : {}) };
  const res = await closeVisit({ context: null, env: { DB }, b, merchant: M, now, employee: null, pinActor: null });
  const body = await res.json();
  const paid = Object.fromEntries(db.prepare('SELECT id, paid_ts FROM orders').all().map((r) => [r.id, !!r.paid_ts]));
  const visit = db.prepare('SELECT status FROM table_sessions WHERE id = ?').get(S).status;
  return { status: res.status, body, paid, visit };
}

/* 1. La course capturée le 8 déc. : café payé à la caisse, pastilla encore en attente, aucun argent sur la visite. */
{
  const r = await close({ orders: [['ord-cafe', 12.25, 'served', true], ['ord-pastilla', 85, 'pending', false]] });
  check('une commande en attente n\'est pas soldée par la fermeture', r.paid['ord-pastilla'] === false, JSON.stringify(r.paid));
  check('la visite reste ouverte tant qu\'une commande attend', r.visit === 'open', r.visit);
  check('la réponse dit qu\'une commande attend encore', r.status === 200 && r.body.ok === true && r.body.pendingOrders === 1, JSON.stringify(r.body));
  check('le café déjà payé le reste', r.paid['ord-cafe'] === true, JSON.stringify(r.paid));
}

/* 2. Même chose, la caisse dit avoir encaissé 12,25 : même issue. */
{
  const r = await close({ orders: [['ord-cafe', 12.25, 'accepted', false], ['ord-pastilla', 85, 'pending', false]], sales: [1225], paidCents: 1225 });
  check('avec 12,25 déclarés, le café passe payé', r.paid['ord-cafe'] === true, JSON.stringify(r.paid));
  check('avec 12,25 déclarés, la pastilla en attente reste due', r.paid['ord-pastilla'] === false, JSON.stringify(r.paid));
  check('avec 12,25 déclarés, la visite reste ouverte', r.visit === 'open', r.visit);
}

/* 3. Contrôle : la pastilla acceptée (elle était sur le ticket), aucun argent lu : la règle d'avant, tout est soldé. */
{
  const r = await close({ orders: [['ord-cafe', 12.25, 'served', true], ['ord-pastilla', 85, 'accepted', false]] });
  check('une commande acceptée est soldée comme avant', r.paid['ord-pastilla'] === true, JSON.stringify(r.paid));
  check('la visite se ferme comme avant', r.visit === 'closed', r.visit);
  check('aucune commande annoncée en attente', !r.body.pendingOrders, JSON.stringify(r.body));
}

/* 4. Une commande refusée ne retient pas la visite. */
{
  const r = await close({ orders: [['ord-cafe', 12.25, 'served', true], ['ord-refus', 85, 'rejected', false]] });
  check('une commande refusée ne garde pas la visite ouverte', r.visit === 'closed', r.visit);
  check('une commande refusée n\'est pas soldée', r.paid['ord-refus'] === false, JSON.stringify(r.paid));
}

console.log(failures ? `\n✗ close-pending-order: ${failures} échec(s)` : '\n✓ close-pending-order');
process.exit(failures ? 1 : 0);
