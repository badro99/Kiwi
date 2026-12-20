#!/usr/bin/env node
/* Rescelle la preuve de découpe d'OrderPro après un correctif.
 *
 *   node tools/reseal-orderpro-split.mjs
 *
 * tools/orderpro-split-test.mjs prouve que orderpro-page.js + les parties de
 * assets/orderpro/ reconstruisent une archive (tools/fixtures/orderpro/
 * original.js.gz) octet pour octet, et que orderpro-guest.js / -boutique.js
 * sont leurs archives entre un en-tête et un pied fixes. Un correctif de
 * comportement dans l'un de ces fichiers déplace les coordonnées : cet outil
 * les recalcule depuis HEAD (la carte scellée y est cohérente) vers l'arbre de
 * travail, refait les archives et vérifie la reconstruction. Même méthode que
 * tools/reseal-serveur-split.mjs.
 *
 * Il refuse quand le début d'un fragment tombe dans une ligne modifiée : un
 * fragment ne change pas de place sans qu'on le relise. */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { gzipSync, gunzipSync } from 'node:zlib';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const DIR = 'tools/fixtures/orderpro/';
const MAP = DIR + 'split.json';
const ARCHIVE = DIR + 'original.js.gz';
const hash = (t) => createHash('sha256').update(t).digest('hex');
const read = (f) => fs.readFileSync(f, 'utf8');
const atHead = (f) => execFileSync('git', ['show', 'HEAD:' + f], { encoding: 'utf8', maxBuffer: 64 << 20 });

/* Old char offset → new char offset, through the line hunks of a -U0 diff. */
function mapperFrom(before, after, diff, label) {
  if (before === after) return (pos) => pos;
  const hunks = [...diff.matchAll(/^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/gm)].map((m) => ({
    a: +m[1], b: m[2] == null ? 1 : +m[2], c: +m[3], d: m[4] == null ? 1 : +m[4],
  }));
  const starts = (text) => { const out = [0]; for (let i = 0; i < text.length; i++) if (text[i] === '\n') out.push(i + 1); return out; };
  const oldStarts = starts(before), newStarts = starts(after);
  return (pos) => {
    let line = 0; while (line + 1 < oldStarts.length && oldStarts[line + 1] <= pos) line++;
    const col = pos - oldStarts[line];
    const L = line + 1;
    let shift = 0;
    for (const h of hunks) {
      const firstOld = h.b === 0 ? h.a + 1 : h.a;
      if (L < firstOld) break;
      if (h.b > 0 && L <= h.a + h.b - 1) throw new Error(`${label}: un début de fragment (ligne ${L}) est dans une zone modifiée`);
      shift += h.d - h.b;
    }
    return newStarts[L - 1 + shift] + col;
  };
}
function textMapper(before, after, label) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'orderpro-reseal-'));
  const a = path.join(tmp, 'a.js'), b = path.join(tmp, 'b.js');
  fs.writeFileSync(a, before); fs.writeFileSync(b, after);
  let diff = '';
  try { diff = execFileSync('git', ['diff', '--no-index', '--no-color', '-U0', a, b], { encoding: 'utf8', maxBuffer: 64 << 20 }); }
  catch (e) { diff = e.stdout || ''; }
  fs.rmSync(tmp, { recursive: true, force: true });
  return mapperFrom(before, after, diff, label);
}

/* Toujours depuis la carte et l'archive de HEAD : l'outil se relance sans risque. */
const map = JSON.parse(atHead(MAP));
const oldOriginal = gunzipSync(execFileSync('git', ['show', 'HEAD:' + ARCHIVE], { maxBuffer: 64 << 20 })).toString();
if (hash(oldOriginal) !== map.sha256) throw new Error('archive et carte ne concordent pas déjà dans HEAD');
const sealedBefore = map.parts.flatMap((p) => p.fragments.map((f) => hash(oldOriginal.slice(f.start, f.end))));

/* 1. Dans chaque partie (extractions déployées, comme la reconstruction la lit), les
   fragments se suivent, chacun suivi d'un saut de ligne. */
const { expandExtractions } = require('./orderpro-split-source.cjs');
/* Les extractions (draft.js, money.js, transport.js) telles que HEAD les écrit : lire
   celles de l'arbre de travail décalait tout dès qu'un correctif touchait l'une d'elles. */
const headRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'orderpro-head-'));
for (const f of [DIR + 'extractions.json', 'assets/orderpro/draft.js', 'assets/orderpro/money.js', 'assets/orderpro/transport.js']) {
  fs.mkdirSync(path.join(headRoot, path.dirname(f)), { recursive: true });
  fs.writeFileSync(path.join(headRoot, f), atHead(f));
}
for (const part of map.parts) {
  const src = expandExtractions(read(part.file), part.file);
  const to = textMapper(expandExtractions(atHead(part.file), part.file, headRoot), src, part.file);
  if (!src.startsWith(part.header) || !src.endsWith(part.footer)) throw new Error(part.file + ' : en-tête ou pied changé, relire à la main');
  const offs = part.fragments.map((f) => to(f.offset));
  part.fragments.forEach((f, i) => {
    const end = (i + 1 < offs.length ? offs[i + 1] : src.length - part.footer.length) - 1;
    if (src[end] !== '\n') throw new Error(part.file + ' › ' + f.name + ' : pas de saut de ligne en fin de fragment');
    f.offset = offs[i]; f.length = end - offs[i];
  });
}
fs.writeFileSync(MAP, JSON.stringify(map, null, 2) + '\n');
delete require.cache[require.resolve('./orderpro-split-source.cjs')];
const original = require('./orderpro-split-source.cjs').orderProScriptSource();

/* 2. Les fragments suivent l'archive refaite. */
const toOriginal = textMapper(oldOriginal, original, 'archive');
for (const part of map.parts) {
  const src = expandExtractions(read(part.file), part.file);
  for (const f of part.fragments) {
    const body = src.slice(f.offset, f.offset + f.length);
    f.start = toOriginal(f.start);
    f.end = f.start + body.length;
    if (original.slice(f.start, f.end) !== body) throw new Error(part.file + ' › ' + f.name + ' : introuvable dans l\'archive refaite');
  }
}
map.sha256 = hash(original);
fs.writeFileSync(ARCHIVE, gzipSync(original));
fs.writeFileSync(DIR + 'sha256', map.sha256 + '\n');

/* 3. Les extensions (invité, boutique) : leur archive est le fichier entre en-tête et pied. */
for (const e of map.extensions) {
  const src = read(e.file);
  if (!src.startsWith(e.header) || !src.endsWith(e.footer)) throw new Error(e.file + ' : en-tête ou pied changé, relire à la main');
  const body = src.slice(e.header.length, src.length - e.footer.length);
  e.sha256 = hash(body);
  fs.writeFileSync(DIR + e.name + '.js.gz', gzipSync(body));
}
fs.writeFileSync(MAP, JSON.stringify(map, null, 2) + '\n');

delete require.cache[require.resolve('./orderpro-split-source.cjs')];
if (require('./orderpro-split-source.cjs').orderProScriptSource() !== original) throw new Error('la reconstruction ne redonne pas l\'archive');
const after = map.parts.flatMap((p) => p.fragments.map((f) => [p.file + ' › ' + f.name, hash(original.slice(f.start, f.end))]));
const changed = after.filter(([, h], i) => h !== sealedBefore[i]).map(([n]) => n);
console.log(`✓ preuve OrderPro rescellée : ${after.length} fragments, archive ${map.sha256.slice(0, 12)}`);
console.log(changed.length ? `  contenu changé depuis HEAD (à relire) :\n${changed.map((c) => '    · ' + c).join('\n')}` : '  aucun fragment n\'a changé de contenu depuis HEAD');
