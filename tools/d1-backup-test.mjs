#!/usr/bin/env node
/* La sauvegarde quotidienne de la base (.github/workflows/db-backup.yml).
 *   node tools/d1-backup-test.mjs */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import { verifyBackup, MUST_HAVE_ROWS } from './d1-backup-verify.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const schema = fs.readFileSync(path.join(ROOT, 'schema.sql'), 'utf8');
let n = 0;
const ok = (cond, label) => { assert.ok(cond, label); n++; console.log(`  ✓ ${label}`); };

/* Un export comme celui de wrangler : le schéma, puis une ligne par table clé,
 * avec une valeur quelconque dans chaque colonne obligatoire. */
const db = new DatabaseSync(':memory:');
db.exec(schema);
const fill = (t) => {
  const cols = db.prepare(`PRAGMA table_info("${t}")`).all().filter((c) => (c.notnull && c.dflt_value === null) || c.pk);
  const names = cols.map((c) => `"${c.name}"`).join(', ');
  const values = cols.map((c) => (/INT|REAL/i.test(c.type) ? '1' : `'secret-du-commercant'`)).join(', ');
  return `INSERT INTO "${t}" (${names}) VALUES (${values});`;
};
const good = `PRAGMA defer_foreign_keys=TRUE;\n${schema}\n${MUST_HAVE_ROWS.map(fill).join('\n')}\n`;

const r = verifyBackup(good);
assert.deepEqual(r.problems, []);
ok(r.rows >= MUST_HAVE_ROWS.length && r.tables > 50, `une copie complète se restaure (${r.tables} tables)`);
ok(verifyBackup(good.slice(0, good.length / 2)).problems.length > 0, 'une copie coupée en deux est refusée');
ok(verifyBackup(schema).problems.some((p) => /accounts/.test(p)), 'une base sans comptes est refusée');
ok(verifyBackup(`${good}\nDROP TABLE store_docs;`).problems.some((p) => /table absente : store_docs/.test(p)), 'une table perdue est nommée');
ok(verifyBackup(`${good}\nALTER TABLE accounts DROP COLUMN business;`).problems.some((p) => /colonnes absentes : accounts \(business\)/.test(p)), 'une colonne perdue est nommée');
ok(!JSON.stringify(verifyBackup(`${good}\nINSERT INTO accounts VALUES ('secret-du-commercant');`)).includes('secret'), 'une erreur ne recopie jamais la donnée');

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kiwi-backup-'));
try {
  const f = (x) => path.join(dir, x);
  if (spawnSync('gpg', ['--version']).status === 0) {
    // Un trousseau à part : le chiffrement ne touche pas celui de la machine.
    const env = { ...process.env, GNUPGHOME: dir, BACKUP_PASSPHRASE: 'phrase de test' };
    const sh = (script, args, e = env) => spawnSync('sh', [path.join(ROOT, 'tools', script), ...args], { env: e, encoding: 'utf8' });
    fs.writeFileSync(f('a.sql'), good);
    assert.equal(sh('d1-backup-seal.sh', [f('a.sql'), f('a.gpg')]).status, 0);
    ok(!fs.readFileSync(f('a.gpg')).includes('secret-du-commercant') && !fs.existsSync(f('a.gpg.gz')), 'la copie gardée est chiffrée, sans reste en clair');
    assert.equal(sh('d1-backup-open.sh', [f('a.gpg'), f('b.sql')]).status, 0);
    ok(fs.readFileSync(f('b.sql'), 'utf8') === good, 'elle se rouvre à l’identique');
    ok(sh('d1-backup-open.sh', [f('a.gpg'), f('c.sql')], { ...env, BACKUP_PASSPHRASE: 'autre' }).status !== 0, 'une autre phrase ne l’ouvre pas');
  } else console.log('  (gpg absent ici : chiffrement jugé par le workflow, qui rouvre chaque copie)');
} finally { fs.rmSync(dir, { recursive: true, force: true }); }

const wf = fs.readFileSync(path.join(ROOT, '.github/workflows/db-backup.yml'), 'utf8');
ok(/if: github\.repository == 'zaka33333-hash\/Kiwi'/.test(wf) && wf.includes('--jq .private'), 'jamais sur le dépôt public');
ok(wf.indexOf('d1-backup-verify.mjs') < wf.indexOf('gh release upload'), 'gardée seulement après une restauration réussie');
ok(!/upload-artifact/.test(wf), 'aucune copie en artefact');
console.log(`d1-backup-test: ${n} vérifications tenues`);
