#!/usr/bin/env node
/* Déplace des fonctions de l'app serveur entre le noyau et ses parties,
 * sans toucher à l'archive scellée (rework serveur, étape 2, 6 déc. 2026).
 *
 *   node tools/serveur-move.mjs <plan.json>
 *
 * Le plan :
 *   {
 *     "bundles": { "assets/serveur/app.js": ["assets/serveur/payment-support.js", "assets/serveur/basics.js", …],
 *                  "assets/serveur/service.js": [ … ] },
 *     "assign":  { "assets/serveur/basics.js": ["svPaired", "svMerchant", …], … }
 *   }
 *
 * Un nom pris au noyau (assets/serveur-app.js) en sort avec son commentaire
 * d'en-tête (celui qui commence sur sa propre ligne) et les blancs qui le
 * suivent ; un nom déjà dans une partie (un fragment scellé) change seulement
 * de fichier. Chaque fragment est placé dans les coordonnées de l'archive et
 * vérifié octet pour octet contre elle : l'archive ne change pas, seule la
 * carte (tools/fixtures/serveur/split.json) dit où vit chaque fonction. Les
 * parties touchées sont réécrites dans l'ordre de l'archive, une partie vidée
 * disparaît, chaque paquet est refait (concaténation de ses fichiers).
 * tools/serveur-split-test.mjs juge ensuite le résultat. Un fichier d'un
 * paquet qui n'est pas une partie (payment-support.js) y entre tel quel. */
import fs from 'node:fs';
import { createHash } from 'node:crypto';
import { gunzipSync } from 'node:zlib';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const ts = require('../app/node_modules/typescript');
const MAP = 'tools/fixtures/serveur/split.json';
const ARCHIVE = 'tools/fixtures/serveur/original.js.gz';
const CORE = 'assets/serveur-app.js';
const read = (f) => fs.readFileSync(f, 'utf8');
const hash = (t) => createHash('sha256').update(t).digest('hex');
const die = (m) => { console.error('✗ ' + m); process.exit(1); };

const plan = JSON.parse(read(process.argv[2] || die('usage: node tools/serveur-move.mjs <plan.json>')));
const map = JSON.parse(read(MAP));
const original = gunzipSync(fs.readFileSync(ARCHIVE)).toString();
if (hash(original) !== map.sha256) die('archive et carte ne concordent pas');
const core = read(CORE);
const parts = Object.fromEntries(map.parts.map((f) => [f, read(f)]));
const moved = [...map.moved].sort((a, b) => a.start - b.start);

/* Position de chaque fragment scellé dans le noyau actuel. */
let delta = 0;
for (const m of moved) { m.coreAt = m.start - delta; delta += (m.end - m.start) - (m.replacement || '').length; }
const toOriginal = (c) => { let d = 0; for (const m of moved) { if (m.coreAt > c) break; d += (m.end - m.start) - (m.replacement || '').length; } return c + d; };

const sf = ts.createSourceFile(CORE, core, ts.ScriptTarget.Latest, true);
const coreFns = new Map();
for (const n of sf.statements) if (ts.isFunctionDeclaration(n)) {
  if (coreFns.has(n.name.text)) coreFns.set(n.name.text, null); else coreFns.set(n.name.text, n);
}
/* Le commentaire d'en-tête d'une fonction : ceux qui commencent sur leur propre ligne. */
function sliceOf(n) {
  let s = n.getStart(sf), e = n.end;
  const lead = ts.getLeadingCommentRanges(core, n.getFullStart()) || [];
  const own = lead.find((r) => /\n/.test(core.slice(n.getFullStart(), r.pos)) || n.getFullStart() === 0);
  if (own) s = own.pos;
  for (const r of ts.getTrailingCommentRanges(core, e) || []) e = r.end;
  /* Des lignes entières : l'indentation devant, les lignes vides derrière (pas l'indentation de la suivante). */
  while (s > 0 && (core[s - 1] === ' ' || core[s - 1] === '\t')) s--;
  let end = e;
  while (end < core.length && /[ \t\r\n]/.test(core[end])) { end++; if (core[end - 1] === '\n') e = end; }
  if (end >= core.length) e = end;
  return [s, e];
}

const fresh = [], left = new Set();
for (const [file, names] of Object.entries(plan.assign)) {
  for (const name of names) {
    const sealed = moved.filter((m) => m.name === name);
    if (sealed.length > 1) die(name + ' : plusieurs fragments scellés de ce nom');
    if (sealed.length === 1) {
      if (coreFns.has(name)) die(name + ' : à la fois dans le noyau et dans une partie');
      if (sealed[0].prefix !== undefined || sealed[0].replacement !== undefined) die(name + ' : fragment enveloppé (prefix, replacement), il ne se déplace pas');
      sealed[0].body = parts[sealed[0].file].slice(sealed[0].offset, sealed[0].offset + sealed[0].length);
      left.add(sealed[0].file);
      sealed[0].file = file;
      continue;
    }
    const n = coreFns.get(name);
    if (n === undefined) die(name + ' : ni dans le noyau ni dans une partie');
    if (n === null) die(name + ' : déclaré deux fois dans le noyau, la priorité des doublons ne se déplace pas');
    const [s, e] = sliceOf(n);
    const body = core.slice(s, e), start = toOriginal(s);
    if (original.slice(start, start + body.length) !== body) die(name + ' : le fragment ne se retrouve pas tel quel dans l\'archive');
    fresh.push({ name, start, end: start + body.length, file, coreFrom: s, coreTo: e, body, sha256: hash(body) });
  }
}

/* Le noyau perd les fragments neufs (de la fin vers le début). */
let nextCore = core;
for (const f of [...fresh].sort((a, b) => b.coreFrom - a.coreFrom)) nextCore = nextCore.slice(0, f.coreFrom) + nextCore.slice(f.coreTo);

/* Seules les parties qui gagnent ou perdent un fragment sont réécrites. */
const touched = new Set([...Object.keys(plan.assign), ...left]);
for (const m of moved) if (m.body === undefined && touched.has(m.file)) m.body = parts[m.file].slice(m.offset, m.offset + m.length);

const all = [...moved, ...fresh].sort((a, b) => a.start - b.start);
for (let i = 1; i < all.length; i++) if (all[i].start < all[i - 1].end) die(all[i].name + ' chevauche ' + all[i - 1].name);

/* Les parties touchées, réécrites dans l'ordre de l'archive. */
const out = {};
for (const file of touched) {
  let text = '';
  for (const m of all.filter((x) => x.file === file)) {
    /* Un fragment qui ne porte pas son indentation la retrouve, telle que l'archive l'avait. */
    if (!/^[ \t]/.test(m.body)) { const line = original.lastIndexOf('\n', m.start - 1) + 1, indent = original.slice(line, m.start); if (/^[ \t]*$/.test(indent)) text += indent; }
    m.offset = text.length; m.length = m.body.length;
    text += m.body + (m.body.endsWith('\n\n') ? '' : m.body.endsWith('\n') ? '\n' : '\n\n');
  }
  out[file] = text;
}
const partsOrder = Object.values(plan.bundles).flat().filter((f) => all.some((m) => m.file === f));
for (const f of new Set(all.map((m) => m.file))) if (!partsOrder.includes(f)) die(f + ' : partie absente de tous les paquets');

const nextMap = {
  sha256: map.sha256,
  parts: partsOrder,
  bundles: plan.bundles,
  moved: all.map((m) => {
    const o = { name: m.name, start: m.start, end: m.end, file: m.file };
    for (const k of ['replacement', 'prefix', 'suffix']) if (m[k] !== undefined) o[k] = m[k];
    if (m.offset !== undefined) { o.offset = m.offset; o.length = m.length; }
    o.sha256 = m.sha256;
    return o;
  }),
};

for (const [file, text] of Object.entries(out)) {
  if (text) fs.writeFileSync(file, text);
  else if (fs.existsSync(file)) fs.unlinkSync(file);
}
fs.writeFileSync(CORE, nextCore);
fs.writeFileSync(MAP, JSON.stringify(nextMap, null, 2) + '\n');
for (const [bundle, files] of Object.entries(plan.bundles)) fs.writeFileSync(bundle, files.map(read).join(''));
console.log(`✓ ${fresh.length} fonctions sorties du noyau, ${all.length} fragments ; noyau ${core.split('\n').length} → ${nextCore.split('\n').length} lignes`);
for (const f of partsOrder) console.log('  ' + f + ' · ' + all.filter((m) => m.file === f).length + ' fonctions · ' + read(f).split('\n').length + ' lignes');
for (const b of Object.keys(plan.bundles)) console.log('  paquet ' + b + ' · ' + read(b).split('\n').length + ' lignes');
