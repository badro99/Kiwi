// Reseal the dry-cleaning move proof after wanted edits (any number of them).
// Carries every body's place in assets/pressing/*.js over the edits made since
// HEAD, then rewrites original.js.gz + sha256 from the live files.
// Run from the repo root: node tools/reseal-pressing-split.mjs
import fs from 'node:fs';
import { createHash } from 'node:crypto';
import { gzipSync } from 'node:zlib';
import source from './pressing-test-source.cjs';
import { carry, committed } from './split-carry.mjs';
const dir = 'tools/fixtures/pressing/';
const map = JSON.parse(fs.readFileSync(dir + 'split.json', 'utf8'));
let moved = 0;
for (const part of map.parts) {
  const live = fs.readFileSync(part.file, 'utf8');
  const { old, was } = committed(dir + 'split.json', part);
  if (live === old) continue;
  /* The recorded prefix may carry older ?v= numbers than the file: offsets count from the recorded one. */
  const lead = (text, prefix) => text.indexOf('export function create(owner)') - prefix.indexOf('export function create(owner)');
  const place = carry(old, live, part.file), from = lead(old, was.prefix), to = lead(live, part.prefix);
  part.fragments.forEach((f, i) => { const w = was.fragments[i], a = place(w.offset + from, false), b = place(w.offset + from + w.length, true); f.offset = a - to; f.length = b - a; });
  moved++;
}
fs.writeFileSync(dir + 'split.json', JSON.stringify(map, null, 2) + '\n');
const original = source.pressingTestSource();
for (const part of map.parts) {
  const live = fs.readFileSync(part.file, 'utf8'), lead = live.indexOf('export function create(owner)') - part.prefix.indexOf('export function create(owner)');
  for (const f of part.fragments) {
    const body = live.slice(f.offset + lead, f.offset + lead + f.length), at = original.indexOf(body);
    if (at < 0 || original.indexOf(body, at + 1) >= 0) throw Error(part.file + ': ' + f.name + ' is not found once in the rebuilt original');
    f.start = at; f.end = at + body.length;
  }
}
fs.writeFileSync(dir + 'original.js.gz', gzipSync(original));
fs.writeFileSync(dir + 'sha256', createHash('sha256').update(original).digest('hex') + '\n');
fs.writeFileSync(dir + 'split.json', JSON.stringify(map, null, 2) + '\n');
console.log('pressing move proof resealed (' + moved + ' part(s) changed)');
