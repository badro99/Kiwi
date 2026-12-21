#!/usr/bin/env node
/* Les petites tailles des captures et des photos d'appareils du site public.
 *
 *   node tools/build-shot-sizes.mjs           écrit assets/site/{shots,devices}/sm/
 *   node tools/build-shot-sizes.mjs --check   échoue si une taille manque ou date
 *
 * Une capture fait 1920 ou 2560 px de large et une centaine de Ko : sur un
 * téléphone, elle s'affiche sur 390 px (audit du 21 déc. 2026, première image
 * à 3,9 s). srcset laisse le navigateur prendre 750 px, 1200 px ou l'original.
 * sizes.json garde l'empreinte de l'original : une capture reprise sans ses
 * petites tailles fait échouer tools/site-pages-test.mjs. Il faut cwebp. */
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SITE = path.join(ROOT, 'assets', 'site');
// Les téléphones (780 px, 576 px) sont déjà petits : rien à réduire.
export const SETS = { shots: { widths: [750, 1200], skip: /-phone-/ }, devices: { widths: [600], skip: /^(android|iphone)\./ } };
const hash = (file) => createHash('sha256').update(fs.readFileSync(file)).digest('hex').slice(0, 8);
const names = (set) => fs.readdirSync(path.join(SITE, set)).filter((f) => f.endsWith('.webp') && !SETS[set].skip.test(f)).map((f) => f.slice(0, -5)).sort();
const source = (set, name) => path.join(SITE, set, name + '.webp');
const small = (set, name, w) => path.join(SITE, set, 'sm', `${name}-${w}.webp`);
const ledger = (set) => path.join(SITE, set, 'sm', 'sizes.json');

export function staleShots(set) {
  let kept = {};
  try { kept = JSON.parse(fs.readFileSync(ledger(set), 'utf8')); } catch (_) {}
  return names(set).filter((n) => kept[n] !== hash(source(set, n)) || SETS[set].widths.some((w) => !fs.existsSync(small(set, n, w))));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  for (const set of Object.keys(SETS)) {
    const stale = staleShots(set);
    if (process.argv.includes('--check')) {
      if (stale.length) { console.error(`✗ petites tailles à refaire (${set}) : ${stale.join(', ')}\n  node tools/build-shot-sizes.mjs`); process.exitCode = 1; }
      continue;
    }
    fs.mkdirSync(path.join(SITE, set, 'sm'), { recursive: true });
    for (const n of stale) for (const w of SETS[set].widths) {
      const r = spawnSync('cwebp', ['-quiet', '-q', '72', '-m', '6', '-sharp_yuv', '-resize', String(w), '0', source(set, n), '-o', small(set, n, w)]);
      if (r.status !== 0) throw new Error(`cwebp : ${n} ${w}`);
    }
    fs.writeFileSync(ledger(set), JSON.stringify(Object.fromEntries(names(set).map((n) => [n, hash(source(set, n))])), null, 1) + '\n');
    console.log(`${set} : ${stale.length} images refaites`);
  }
}
