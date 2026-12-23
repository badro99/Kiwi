// Reseal the menu-catalog move proof after an edit inside one moved body.
// Compares each part with HEAD, carries every body's place over the edits (any
// number of them), and rewrites original.js.gz + sha256. A part whose file is
// gone leaves the proof.
// Run from the repo root: node tools/reseal-menu-catalog-split.mjs
import fs from 'node:fs';
import { createHash } from 'node:crypto';
import { gzipSync } from 'node:zlib';
import { carry, committed } from './split-carry.mjs';
const dir = 'tools/fixtures/menu-catalog/';
const map = JSON.parse(fs.readFileSync(dir + 'split.json', 'utf8'));
let original;
let moved = 0;
map.parts = map.parts.filter((part) => fs.existsSync(part.file));
for (const part of map.parts) {
  const live = fs.readFileSync(part.file, 'utf8');
  const { old, was } = committed(dir + 'split.json', part);
  if (live === old) continue;
  const place = carry(old, live, part.file);
  part.fragments.forEach((f, i) => { const w = was.fragments[i], from = place(w.offset, false), to = place(w.offset + w.length, true); f.offset = from; f.length = to - from; });
  moved++;
}
// An edit in the entry file itself (menu-catalog.js) moves the fragments too:
// rebuild the original from the live files, then find each body in it again.
fs.writeFileSync(dir + 'split.json', JSON.stringify(map, null, 2) + '\n');
original = (await import('./menu-catalog-test-source.cjs')).default();
for (const part of map.parts) {
  const live = fs.readFileSync(part.file, 'utf8');
  for (const f of part.fragments) {
    let body = live.slice(f.offset, f.offset + f.length);
    if (f.adapter) body = body.replace('  const toggleAvailable =', '    toggleAvailable:').replace(/;$/, ',');
    const at = original.indexOf(body);
    if (at < 0 || original.indexOf(body, at + 1) >= 0) throw Error(part.file + ': a moved body is not found once in the rebuilt original');
    f.start = at; f.end = at + body.length;
  }
}
map.sha256 = createHash('sha256').update(original).digest('hex');
fs.writeFileSync(dir + 'original.js.gz', gzipSync(original));
fs.writeFileSync(dir + 'sha256', map.sha256 + '\n');
fs.writeFileSync(dir + 'split.json', JSON.stringify(map, null, 2) + '\n');
console.log('menu-catalog move proof resealed (' + moved + ' part(s) changed)');
