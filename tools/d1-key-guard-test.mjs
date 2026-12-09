#!/usr/bin/env node
/* tools/d1-key-guard-test.mjs — une clé primaire TEXT ne reçoit jamais NULL, et une
 * vente porte toujours son montant en centimes.
 *
 * SQLite laisse une clé primaire TEXT d'une table à rowid recevoir NULL, autant de
 * fois qu'on veut : la ligne existe, personne ne peut plus l'adresser. Ajouter
 * NOT NULL demande de reconstruire la table (migration destructive sur de vraies
 * écritures). migrations/0046_pk_not_null_guards.sql pose à la place un
 * déclencheur BEFORE INSERT par table, qui refuse la même chose sans toucher aux
 * lignes existantes. Ce test, en mémoire (node:sqlite) :
 *   1. chaque clé TEXT nullable de schema.sql a son déclencheur (une table
 *      nouvelle écrit `TEXT PRIMARY KEY NOT NULL`, ou ajoute le déclencheur) ;
 *   2. le déclencheur refuse NULL et laisse passer une vraie clé ;
 *   3. chaque INSERT statique de functions/ vers ces tables nomme sa clé ;
 *   4. chaque INSERT INTO sales de functions/ nomme amount_cents. La colonne reste
 *      nullable pour les ventes d'avant les centimes (les lectures font
 *      COALESCE(amount_cents, amount * 100)) ; refuser à l'écriture ferait perdre
 *      une vente au comptoir, donc la garde est ici, sur le code qui écrit.
 *
 * `node tools/d1-key-guard-test.mjs`
 */

import { DatabaseSync } from 'node:sqlite';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
let failures = 0;
function check(label, ok, detail) {
  if (ok) console.log(`  ✓ ${label}`);
  else { failures += 1; console.log(`  ✗ ${label}${detail ? `\n      ${detail}` : ''}`); }
}

const db = new DatabaseSync(':memory:');
db.exec(readFileSync(join(ROOT, 'schema.sql'), 'utf8'));
const tables = db.prepare("SELECT name, sql FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name").all();
const triggers = new Map(db.prepare("SELECT name, tbl_name, sql FROM sqlite_master WHERE type = 'trigger'").all().map((t) => [t.name, t]));

console.log('\n■ Chaque clé primaire TEXT nullable a son déclencheur');
const guarded = new Map();
const missing = [];
for (const { name, sql } of tables) {
  if (/WITHOUT\s+ROWID/i.test(sql)) continue;
  const pk = db.prepare(`PRAGMA table_info("${name}")`).all().filter((c) => c.pk);
  for (const c of pk) {
    if (c.notnull || (pk.length === 1 && /^INTEGER$/i.test(c.type))) continue;
    const trigger = triggers.get(`${name}_pk_not_null`);
    if (trigger && trigger.tbl_name === name && new RegExp(`BEFORE INSERT ON ${name} WHEN NEW\\.${c.name} IS NULL`).test(trigger.sql)) guarded.set(name, c.name);
    else missing.push(`${name}.${c.name}`);
  }
}
check(`${guarded.size} clés gardées, aucune sans garde`, !missing.length,
  `${missing.join(', ')} : écris \`TEXT PRIMARY KEY NOT NULL\`, ou ajoute <table>_pk_not_null par une migration`);

console.log('\n■ Le déclencheur refuse NULL, laisse passer une vraie clé');
for (const table of ['sales', 'orders', 'staff_pins', 'invoice_docs', 'print_jobs']) {
  const key = guarded.get(table);
  if (!key) { check(`${table} est gardée`, false); continue; }
  const cols = db.prepare(`PRAGMA table_info("${table}")`).all();
  const value = (c) => (c.name === key ? null : c.dflt_value != null ? undefined : /INT|REAL|NUM/i.test(c.type) ? 1 : 'x');
  const named = cols.filter((c) => value(c) !== undefined);
  const insert = (k) => db.prepare(`INSERT INTO "${table}" (${named.map((c) => `"${c.name}"`).join(',')}) VALUES (${named.map(() => '?').join(',')})`)
    .run(...named.map((c) => (c.name === key ? k : value(c))));
  let refused = '';
  try { insert(null); } catch (error) { refused = error.message; }
  check(`${table}.${key} NULL est refusé`, refused.includes(`${table}.${key} NULL`), refused || 'accepté');
  let accepted = true;
  try { insert(`guard-${table}`); } catch (error) { accepted = false; refused = error.message; }
  check(`${table} accepte une vraie clé`, accepted, refused);
}

function walk(dir, out = []) {
  for (const f of readdirSync(dir)) {
    const p = join(dir, f);
    if (statSync(p).isDirectory()) { if (f !== 'node_modules') walk(p, out); } else if (/\.m?js$/.test(f)) out.push(p);
  }
  return out;
}
const sources = walk(join(ROOT, 'functions')).map((f) => [f.slice(ROOT.length + 1), readFileSync(f, 'utf8')]);
/* La liste de colonnes d'un INSERT, parenthèses de `${…}` comprises. Rend null
 * quand elle est construite à l'exécution (on ne peut pas la juger ici). */
function columnsAt(src, from) {
  let depth = 0, i = from;
  for (; i < src.length; i++) {
    if (src[i] === '(') depth++;
    else if (src[i] === ')' && --depth === 0) break;
  }
  const list = src.slice(from + 1, i);
  if (list.includes('${')) return null;
  return list.split(',').map((c) => c.trim().replace(/["`]/g, ''));
}

console.log('\n■ Chaque INSERT de functions/ nomme la clé de la table');
const keyless = [];
let seen = 0;
for (const [file, src] of sources) {
  for (const m of src.matchAll(/INSERT\s+(?:OR\s+\w+\s+)?INTO\s+"?(\w+)"?\s*\(/gi)) {
    const key = guarded.get(m[1]);
    if (!key) continue;
    const cols = columnsAt(src, m.index + m[0].length - 1);
    if (!cols) continue;
    seen++;
    if (!cols.includes(key)) keyless.push(`${file}:${src.slice(0, m.index).split('\n').length} ${m[1]} sans ${key}`);
  }
}
check(`${seen} INSERT statiques vers une table gardée nomment leur clé`, seen > 100 && !keyless.length, keyless.join(' | ') || `seulement ${seen} trouvés`);

console.log('\n■ Chaque vente écrite porte amount_cents');
const centless = [];
let sales = 0;
for (const [file, src] of sources) {
  for (const m of src.matchAll(/INSERT\s+(?:OR\s+\w+\s+)?INTO\s+sales\s*\(/gi)) {
    sales++;
    const from = m.index + m[0].length - 1;
    const cols = columnsAt(src, from);
    /* Liste construite à l'exécution : 'amount_cents' doit figurer en dur dans la
     * liste qu'elle assemble (juste avant) ou dans la requête (juste après). */
    const named = cols ? cols.includes('amount_cents')
      : /'amount_cents'/.test(src.slice(Math.max(0, m.index - 900), m.index)) || /amount_cents/.test(src.slice(from, from + 600));
    if (!named) centless.push(`${file}:${src.slice(0, m.index).split('\n').length}`);
  }
}
check(`${sales} INSERT INTO sales nomment amount_cents`, sales >= 10 && !centless.length, centless.join(' | ') || `seulement ${sales} trouvés`);

console.log(failures ? `\nd1-key-guard-test: ${failures} échec(s)` : '\nd1-key-guard-test: tout est vert');
process.exit(failures ? 1 : 0);
