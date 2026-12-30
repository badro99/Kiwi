#!/usr/bin/env node
/* La copie d'essai (tools/test-shop.mjs) s'ouvre, se laisse ouvrir avec ce que dit son fichier, et ne laisse rien derrière elle.
 *
 * Tenu ici, avec le vrai lancement et le vrai serveur local :
 *   1 · l'e-mail et le mot de passe du fichier ouvrent une session, un autre mot de passe non ;
 *   2 · le terminal ne montre ni mot de passe ni code, et le fichier n'est lisible que par son propriétaire ;
 *   3 · le serveur refuse tout autre nom que localhost ;
 *   4 · arrêtée, elle efface son fichier et sa base ;
 *   5 · un commerce ou une formule inconnus sont refusés avant de rien lancer. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), SCRIPT = path.join(ROOT, 'tools/test-shop.mjs');
let n = 0;
const ok = (what) => { n++; console.log('  ✓ ' + what); };

const wrong = spawnSync(process.execPath, ['--no-warnings', SCRIPT, '--type', 'banque'], { encoding: 'utf8' });
assert.equal(wrong.status, 2); assert.match(wrong.stderr, /usage/);
ok('un commerce inconnu est refusé avant de rien lancer');

const child = spawn(process.execPath, ['--no-warnings', SCRIPT, '--type', 'boutique'], { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, PORT: '' } });
let said = '';
const over = new Promise((r) => child.once('exit', r));
try {
  await new Promise((resolve, reject) => {
    const late = setTimeout(() => reject(new Error('pas ouverte en 40 s : ' + said.slice(-300))), 40000);
    const hear = (d) => { said += d; if (/connexion, codes .*\.json/.test(said)) { clearTimeout(late); resolve(); } };
    child.stdout.on('data', hear); child.stderr.on('data', hear);
    over.then(() => { clearTimeout(late); reject(new Error('arrêtée trop tôt : ' + said.slice(-300))); });
  });
  const file = path.resolve(ROOT, said.match(/connexion, codes (\S+\.json)/)[1]), shop = JSON.parse(fs.readFileSync(file, 'utf8'));
  assert.match(shop.base, /^http:\/\/localhost:\d+$/); assert.equal(shop.type, 'boutique');
  assert.deepEqual(Object.keys(shop.codes), ['owner', 'manager', 'cashier']);
  const enter = (password) => fetch(shop.base + '/auth/login', { method: 'POST', headers: { 'content-type': 'application/json', origin: shop.base }, body: JSON.stringify({ email: shop.email, password }) });
  assert.equal((await enter('un-autre-mot-de-passe')).status, 401);
  const session = await enter(shop.password);
  assert.equal(session.status, 200); assert.ok(session.headers.getSetCookie().length, 'une session est posée');
  ok('le fichier ouvre une vraie session, un autre mot de passe non');

  assert.equal(fs.statSync(file).mode & 0o777, 0o600);
  assert.ok(!said.includes(shop.password), 'le mot de passe est dans le terminal');
  for (const code of Object.values(shop.codes)) assert.doesNotMatch(said, new RegExp(`(?<!\\d)${code}(?!\\d)`), 'un code est dans le terminal');
  ok('rien de secret dans le terminal, un fichier pour soi seul');

  const status = await new Promise((resolve, reject) => http.get({ host: 'localhost', port: new URL(shop.base).port, path: '/', headers: { host: 'kiwi-os.com' } }, (r) => { r.resume(); resolve(r.statusCode); }).on('error', reject));
  assert.equal(status, 403);
  ok('le serveur refuse un autre nom que localhost');

  child.kill('SIGTERM'); await over;
  assert.ok(!fs.existsSync(file), 'le fichier des codes est resté'); assert.ok(!fs.existsSync(shop.database), 'la base est restée');
  ok('arrêtée, elle ne laisse rien');
} finally { child.kill('SIGTERM'); }
console.log(`test-shop: ${n} passed`);
