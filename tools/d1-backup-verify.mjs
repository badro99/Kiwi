#!/usr/bin/env node
/* La sauvegarde se restaure-t-elle ? (.github/workflows/db-backup.yml)
 *
 *   node tools/d1-backup-verify.mjs <export.sql> [--min-accounts N]
 *
 * Recharge l'export dans une base neuve, en mémoire, puis vérifie : la base est
 * saine, chaque table de schema.sql est revenue avec toutes ses colonnes, et
 * les tables dont l'absence ruinerait un commerce ne sont pas vides. N'écrit que
 * des noms de tables et des comptes : jamais une ligne d'un commerçant dans un
 * journal. Sort en 1 au premier défaut. tools/d1-backup-test.mjs */
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const MUST_HAVE_ROWS = ['accounts', 'merchant_config', 'store_docs', 'sales'];

export function verifyBackup(sql, { schema = fs.readFileSync(path.join(ROOT, 'schema.sql'), 'utf8'), minAccounts = 1 } = {}) {
  const problems = [];
  const db = new DatabaseSync(':memory:');
  const want = new DatabaseSync(':memory:');
  try {
    db.exec('PRAGMA foreign_keys = OFF');
    // Le message de SQLite peut citer une ligne : on n'en garde que la nature.
    try { db.exec(sql); } catch (e) { return { problems: [`l'export ne se recharge pas (${e.code || 'erreur SQL'}, ${e.errstr || 'illisible'})`], tables: 0, rows: 0 }; }
    want.exec(schema);
    const tables = (d) => d.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%'").all().map((r) => r.name);
    const columns = (d, t) => d.prepare(`PRAGMA table_info("${t}")`).all().map((c) => c.name);
    if (db.prepare('PRAGMA integrity_check').get().integrity_check !== 'ok') problems.push('integrity_check en échec');
    const have = new Set(tables(db));
    for (const t of tables(want)) {
      if (!have.has(t)) { problems.push(`table absente : ${t}`); continue; }
      const cols = new Set(columns(db, t));
      const lost = columns(want, t).filter((c) => !cols.has(c));
      if (lost.length) problems.push(`colonnes absentes : ${t} (${lost.join(', ')})`);
    }
    const count = (t) => (have.has(t) ? Number(db.prepare(`SELECT COUNT(*) AS n FROM "${t}"`).get().n) : 0);
    for (const t of MUST_HAVE_ROWS) if (count(t) < (t === 'accounts' ? minAccounts : 1)) problems.push(`table vide ou trop courte : ${t}`);
    return { problems, tables: have.size, rows: [...have].reduce((sum, t) => sum + count(t), 0) };
  } finally { db.close(); want.close(); }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const file = process.argv[2];
  if (!file) { console.error('usage: node tools/d1-backup-verify.mjs <export.sql> [--min-accounts N]'); process.exit(2); }
  const at = process.argv.indexOf('--min-accounts');
  const r = verifyBackup(fs.readFileSync(file, 'utf8'), { minAccounts: at > 0 ? Number(process.argv[at + 1]) || 1 : 1 });
  for (const p of r.problems) console.error(`  ✗ ${p}`);
  console.log(r.problems.length ? 'sauvegarde NON restaurable' : `sauvegarde restaurée et vérifiée : ${r.tables} tables, ${r.rows} lignes`);
  process.exit(r.problems.length ? 1 : 0);
}
