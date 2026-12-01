#!/usr/bin/env node
/* Reseal the planning MOVE proof (tools/fixtures/planning) after a deliberate
 * edit to assets/team-hours.js or to a moved body in assets/planning/*.js.
 *
 *   node tools/reseal-planning-split.mjs
 *
 * planning-split-test rebuilds the frozen controller from every live byte:
 * each planning part is prefix + fragments + suffix, and each fragment sits at
 * [start, end) of the frozen original. An edit inside a fragment changes its
 * length, which moves every later offset; an edit in team-hours.js moves every
 * later start. This tool re-measures both and seals the rebuilt original:
 *   · an unchanged fragment keeps its length; an edited one runs up to the
 *     next fragment's frozen text (so two neighbouring fragments edited in
 *     the same pass are refused: reseal one, then the other);
 *   · prefix, suffix, imports and bindings must be unchanged (that is an
 *     interface change, not an edit, and needs a new split);
 *   · it prints what moved and refuses when the rebuild is ambiguous.
 * It does not touch team-owners-split-test's SINCE_MOVE: add the [now, then]
 * pair for your change there by hand, it is the review record. */
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import crypto from 'node:crypto';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const read = (f) => fs.readFileSync(path.join(root, f), 'utf8');
const mapPath = path.join(root, 'tools/fixtures/planning/split.json');
const gzPath = path.join(root, 'tools/fixtures/planning/original.js.gz');
const map = JSON.parse(fs.readFileSync(mapPath, 'utf8'));
const original = zlib.gunzipSync(fs.readFileSync(gzPath)).toString();
const fail = (m) => { console.error('✗ reseal-planning-split · ' + m); process.exit(1); };

const before = JSON.stringify(map);
for (const part of map.parts) {
  const live = read(part.file);
  if (!live.startsWith(part.prefix) || !live.endsWith(part.suffix)) fail(part.file + ': wrapper changed (prefix or suffix): that is a new split, not a reseal');
  let cursor = part.prefix.length;
  part.fragments.forEach((f, k) => {
    const next = part.fragments[k + 1];
    let length;
    if (live.slice(cursor, cursor + f.length) === original.slice(f.start, f.end) && live[cursor + f.length] === '\n') {
      length = f.length;                     /* unchanged */
    } else if (next) {
      const text = original.slice(next.start, next.end);
      const at = live.indexOf(text, cursor);
      if (at < 0) fail(part.file + ': fragments ' + k + ' and ' + (k + 1) + ' both changed; reseal one at a time');
      length = at - cursor - 1;
    } else {
      length = live.length - part.suffix.length - cursor - 1;
    }
    if (live[cursor + length] !== '\n') fail(part.file + ': fragment ' + k + ' is not followed by its newline');
    if (f.offset !== cursor || f.length !== length) console.log(`  ${part.file} #${k}: offset ${f.offset} → ${cursor}, length ${f.length} → ${length}`);
    f.offset = cursor; f.length = length;
    cursor += length + 1;
  });
}
fs.writeFileSync(mapPath, JSON.stringify(map, null, 2) + '\n');
delete require.cache[require.resolve('./planning-test-source.cjs')];
let rebuilt;
try { rebuilt = require('./planning-test-source.cjs').planningTestSource(); }
catch (e) { fs.writeFileSync(mapPath, JSON.stringify(JSON.parse(before), null, 2) + '\n'); fail(e.message); }
for (const part of map.parts) {
  const live = read(part.file);
  for (const f of part.fragments) {
    const text = live.slice(f.offset, f.offset + f.length);
    const at = rebuilt.indexOf(text);
    if (at < 0 || rebuilt.indexOf(text, at + 1) >= 0) { fs.writeFileSync(mapPath, JSON.stringify(JSON.parse(before), null, 2) + '\n'); fail(part.file + ': a fragment is not unique in the rebuilt original'); }
    if (f.start !== at) console.log(`  ${part.file} ${f.marker.trim()}: start ${f.start} → ${at}`);
    f.start = at; f.end = at + f.length;
  }
}
map.sha256 = crypto.createHash('sha256').update(rebuilt).digest('hex');
fs.writeFileSync(mapPath, JSON.stringify(map, null, 2) + '\n');
fs.writeFileSync(gzPath, zlib.gzipSync(rebuilt, { level: 9 }));
console.log(`✓ reseal-planning-split · original ${original.length} → ${rebuilt.length} bytes, sha ${map.sha256.slice(0, 12)}`);
