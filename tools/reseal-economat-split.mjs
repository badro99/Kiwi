#!/usr/bin/env node
/* Rescelle la preuve de découpe de l'économat (tools/fixtures/economat/)
 * après un correctif volontaire dans la route
 * functions/api/inventory/internal-requests.js.
 *
 *   node tools/reseal-economat-split.mjs
 *
 * La preuve garde l'original d'avant la découpe (gzip + sha256) et la place
 * de chaque étape privée dans cet original. Un correctif dans la route
 * change l'original de la même façon : ce script prend la différence entre
 * la route scellée (HEAD) et la route livrée, l'applique au même endroit de
 * l'original, déplace les segments qui suivent, puis exige que
 * tools/economat-source.mjs reconstruise ce nouvel original octet pour octet.
 * Sinon il n'écrit rien.
 *
 * Il ne rescelle pas un changement des étapes privées, du préfixe ni de
 * l'insertion (le contrat) : tools/economat-split-test.mjs les refuse. Une
 * seule zone modifiée par passage ; plusieurs zones, plusieurs commits. */
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { gzipSync, gunzipSync } from 'node:zlib';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ROUTE = 'functions/api/inventory/internal-requests.js';
const mapPath = path.join(root, 'tools/fixtures/economat/split.json');
const gzPath = path.join(root, 'tools/fixtures/economat/original.js.gz');
const fail = (msg) => { console.error(`✗ rescellement de l'économat refusé : ${msg}`); process.exit(1); };

const map = JSON.parse(fs.readFileSync(mapPath, 'utf8'));
const original = gunzipSync(fs.readFileSync(gzPath)).toString('utf8');
if (createHash('sha256').update(original).digest('hex') !== map.sha256) fail('l’original scellé ne correspond plus à son sha256');

const routeNow = fs.readFileSync(path.join(root, ROUTE), 'utf8');
let routeThen;
try { routeThen = execFileSync('git', ['show', `HEAD:${ROUTE}`], { cwd: root, encoding: 'utf8', maxBuffer: 64 << 20 }); }
catch (_) { fail('route introuvable à HEAD'); }
if (routeThen === routeNow) { console.log('✓ économat : la route n’a pas changé depuis HEAD, rien à rescelller'); process.exit(0); }
const strip = (route, label) => {
  if (!route.startsWith(map.prefix)) fail(`le préfixe de la route ${label} a changé (contrat)`);
  const body = route.slice(map.prefix.length);
  if (body.split(map.insertion).length !== 2) fail(`l’insertion de la route ${label} a changé (contrat)`);
  return body.replace(map.insertion, '');
};
const then = strip(routeThen, 'scellée'), now = strip(routeNow, 'livrée');

/* La zone modifiée : plus long préfixe et plus long suffixe communs. */
let p = 0;
while (p < then.length && p < now.length && then[p] === now[p]) p++;
let q = 0;
while (q < then.length - p && q < now.length - p && then[then.length - 1 - q] === now[now.length - 1 - q]) q++;
const oldMid = then.slice(p, then.length - q), newMid = now.slice(p, now.length - q);

/* La retrouver dans l'original : le plus large contexte qui n'y figure qu'une fois. */
let found = null;
for (let k = 400; k >= 0 && !found; k = k > 40 ? k - 40 : k - 1) {
  const before = then.slice(Math.max(0, p - k), p), after = then.slice(then.length - q, then.length - q + k);
  const needle = before + oldMid + after;
  if (!needle) continue;
  const at = original.indexOf(needle);
  if (at >= 0 && original.indexOf(needle, at + 1) < 0) found = { at: at + before.length };
}
if (!found) fail('la zone modifiée ne se retrouve pas une seule fois dans l’original');
const editAt = found.at, delta = newMid.length - oldMid.length;
const next = original.slice(0, editAt) + newMid + original.slice(editAt + oldMid.length);

/* Un segment placé après la zone glisse de delta ; un segment qui la chevauche
   voudrait dire qu'on a touché une étape privée, ce qui n'est pas ce script. */
const segments = map.segments.map((part) => {
  if (part.start < editAt + oldMid.length && part.end > editAt) fail(`la zone modifiée chevauche ${part.file}`);
  return part.start >= editAt + oldMid.length && (part.start > editAt || oldMid.length)
    ? { ...part, start: part.start + delta, end: part.end + delta }
    : part;
});
const sealed = { ...map, sha256: createHash('sha256').update(next).digest('hex'), segments };

/* Vérifier avant d'écrire : la reconstruction livrée doit redonner `next`. */
const backup = { map: fs.readFileSync(mapPath), gz: fs.readFileSync(gzPath) };
fs.writeFileSync(mapPath, JSON.stringify(sealed, null, 2) + '\n');
fs.writeFileSync(gzPath, gzipSync(Buffer.from(next, 'utf8'), { level: 9 }));
const { reconstructEconomat } = await import(new URL('./economat-source.mjs', import.meta.url));
if (reconstructEconomat() !== next) {
  fs.writeFileSync(mapPath, backup.map);
  fs.writeFileSync(gzPath, backup.gz);
  fail('la reconstruction ne redonne pas l’original modifié (rien n’a été écrit)');
}
for (const part of segments) {
  const body = fs.readFileSync(path.join(root, part.file), 'utf8').slice(part.header.length, -part.footer.length);
  if (next.slice(part.start, part.end) !== body) {
    fs.writeFileSync(mapPath, backup.map);
    fs.writeFileSync(gzPath, backup.gz);
    fail(`${part.file} ne se retrouve plus à sa place (rien n’a été écrit)`);
  }
}
console.log(`✓ économat rescellé : ${oldMid.length} → ${newMid.length} caractères à l’octet ${editAt} de l’original, ${segments.filter((s, i) => s.start !== map.segments[i].start).length} segment(s) déplacé(s)`);
