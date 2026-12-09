#!/usr/bin/env node
/* tools/d1-query-plan-test.mjs — les lectures chaudes gardent leur index.
 *
 * d1-migrations-test prouve que la FORME de la base suit schema.sql. Il ne voit
 * pas qu'une requête de route lit une table entière : la page répond, les
 * chiffres sont justes, et D1 facture chaque ligne parcourue. En décembre 2026,
 * EXPLAIN QUERY PLAN sur schema.sql montrait encore, à chaque enregistrement
 * d'un document, la garde anti-copie (functions/api/_tenant-guard.js) lire
 * tous les documents de tous les magasins, parce que la clé de store_docs
 * commence par merchant et que la garde filtre par feature.
 *
 * Ce test, en mémoire (node:sqlite) :
 *   1. lit le SQL TEL QU'IL EST dans la route (pas une copie) et vérifie, avec
 *      EXPLAIN QUERY PLAN sur schema.sql, qu'aucune table n'est parcourue en
 *      entier et que l'index attendu sert ;
 *   2. refuse un index qui n'est que le début d'un autre index de la même
 *      table : chaque écriture le paie pour rien. Les exceptions disent pourquoi.
 *
 * `node tools/d1-query-plan-test.mjs [schema.sql]`
 */

import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const schemaPath = process.argv[2] ? resolve(process.argv[2]) : join(ROOT, 'schema.sql');

let failures = 0;
function check(label, ok, detail) {
  if (ok) console.log(`  ✓ ${label}`);
  else { failures += 1; console.log(`  ✗ ${label}${detail ? `\n      ${detail}` : ''}`); }
}

const db = new DatabaseSync(':memory:');
db.exec(readFileSync(schemaPath, 'utf8'));

/* Le littéral SQL qui commence par `needle`, avec ses suites concaténées par
 * `+`. Le guillemet qui le précède dit où il finit. Rend chaque occurrence. */
function literalsAt(src, needle) {
  const out = [];
  for (let at = src.indexOf(needle); at >= 0; at = src.indexOf(needle, at + 1)) {
    let pos = at - 1;
    let text = '';
    for (;;) {
      const quote = src[pos];
      if (!["'", '"', '`'].includes(quote)) break;
      let end = pos + 1;
      while (end < src.length && !(src[end] === quote && src[end - 1] !== '\\')) end += 1;
      text += src.slice(pos + 1, end);
      const next = /^\s*\+\s*(['"`])/.exec(src.slice(end + 1));
      if (!next) break;
      pos = end + 1 + next[0].length - 1;
    }
    if (text) out.push(text.replace(/\$\{[^}]*\}/g, '?, ?'));
  }
  return out;
}

/* Un parcours complet d'une vraie table. Une sous-requête matérialisée, une
 * ligne constante ou json_each ne coûtent rien de plus. */
function fullScans(plan) {
  return plan.map((row) => row.detail)
    .filter((d) => /^SCAN /.test(d) && !/USING (COVERING )?INDEX|^SCAN CONSTANT|^SCAN \(subquery|VIRTUAL TABLE/.test(d));
}

const HOT = [
  { file: 'functions/api/_tenant-guard.js', needle: 'SELECT merchant FROM store_docs WHERE feature = ? AND merchant <> ? AND instr',
    index: 'idx_store_docs_feature', why: 'garde anti-copie, à chaque enregistrement d\'un document' },
  { file: 'functions/api/_tenant-guard.js', needle: 'SELECT merchant FROM store_docs WHERE feature = ? AND merchant <> ? AND data',
    index: 'idx_store_docs_feature', why: 'garde anti-copie, premier enregistrement' },
  { file: 'functions/auth/_lib.js', needle: 'SELECT merchant, feature, data, updated_ts FROM store_docs WHERE feature IN',
    index: 'idx_store_docs_feature', why: 'connexion employé (e-mail + code)' },
  { file: 'functions/api/order/_queue-courses.js', needle: 'UPDATE order_following SET cleared_ts',
    index: 'idx_order_following_open', why: 'commande à plats d\'une table' },
  { file: 'functions/api/order/_queue-create.js', needle: 'UPDATE order_following SET cleared_ts',
    index: 'idx_order_following_open', why: 'création d\'une commande de table' },
  { file: 'functions/api/support/articles.js', needle: 'SELECT id FROM support_searches WHERE',
    index: 'idx_support_searches_phrase', why: 'chaque recherche d\'aide' },
  { file: 'functions/api/error.js', needle: 'DELETE FROM client_errors WHERE last_seen_ts',
    index: 'idx_client_errors_last_seen', why: 'purge à chaque rapport d\'erreur' },
  // Déjà indexées : on garde le plan, il porte le quotidien des caisses.
  { file: 'functions/api/order/_queue-courses.js', needle: 'SELECT items FROM order_following WHERE order_id',
    why: 'lecture d\'une annonce' },
  { file: 'functions/api/_tenant-guard.js', needle: 'SELECT data, rev, updated_ts FROM store_docs WHERE merchant = ? AND feature = ?',
    why: 'lecture d\'un document' },
];

console.log('\n■ Les lectures chaudes des routes utilisent un index');
for (const q of HOT) {
  const src = readFileSync(join(ROOT, q.file), 'utf8');
  const sqls = literalsAt(src, q.needle);
  check(`${q.file} : la requête « ${q.needle.slice(0, 48)}… » est trouvée`, sqls.length > 0,
    'la route a changé : mets à jour HOT dans ce test avec le nouveau SQL');
  for (const sql of sqls) {
    let plan;
    try { plan = db.prepare('EXPLAIN QUERY PLAN ' + sql).all(); } catch (error) {
      check(`${q.file} : le SQL se prépare sur schema.sql`, false, `${error.message}\n      ${sql}`);
      continue;
    }
    const scans = fullScans(plan);
    check(`${q.why} : aucune table parcourue en entier`, !scans.length, `${scans.join(' | ')}\n      ${sql.replace(/\s+/g, ' ')}`);
    if (q.index) {
      check(`${q.why} : ${q.index} sert`, plan.some((row) => row.detail.includes(q.index)),
        plan.map((row) => row.detail).join(' | '));
    }
  }
}

console.log('\n■ Aucun index en double');
/* Un index dont les colonnes sont le début d'un autre index de la même table
 * ne sert à rien que l'autre ne fasse, et chaque écriture le met à jour. Les
 * exceptions ont une raison que l'ordre des colonnes ne montre pas. */
const KEEP = new Map([
  ['idx_sales_merchant', 'sert `WHERE merchant = ? ORDER BY rowid` (le flux des 500 dernières ventes) : (merchant, ts) range par heure, pas par rowid'],
  ['idx_payslip_period', 'recréé à l\'exécution par functions/api/operations.js ; le retirer de la base ne tiendrait pas'],
]);
const flagged = new Set();
const tables = db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'").all().map((r) => r.name);
for (const table of tables) {
  const indexes = db.prepare(`PRAGMA index_list("${table}")`).all()
    .map((i) => ({ ...i, cols: db.prepare(`PRAGMA index_info("${i.name}")`).all().map((c) => c.name) }));
  for (const a of indexes) {
    if (a.unique || a.partial) continue;
    const cover = indexes.find((b) => b !== a && !b.partial
      && b.cols.length >= a.cols.length && a.cols.every((c, k) => c === b.cols[k])
      && !(b.cols.length === a.cols.length && !b.unique && b.name < a.name));
    if (!cover) continue;
    flagged.add(a.name);
    if (KEEP.has(a.name)) continue;
    check(`${table}.${a.name} (${a.cols}) n'est pas le début de ${cover.name} (${cover.cols})`, false,
      'retire-le par une migration (DROP INDEX IF EXISTS), ou dis dans KEEP pourquoi il reste');
  }
}
check(`${tables.length} tables examinées, aucun index en double hors exceptions`, true);
for (const [name, why] of KEEP) {
  check(`exception ${name} toujours d'actualité (${why.slice(0, 40)}…)`, flagged.has(name),
    'cet index n\'est plus en double : retire-le de KEEP');
}

console.log(failures ? `\nd1-query-plan-test: ${failures} échec(s)` : '\nd1-query-plan-test: tout est vert');
process.exit(failures ? 1 : 0);
