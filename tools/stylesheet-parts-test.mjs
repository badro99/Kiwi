#!/usr/bin/env node
/* stylesheet-parts-test · a split stylesheet stays whole wherever it loads.
 *
 * A stylesheet over 1 500 lines is cut at top-level seams into parts that
 * concatenate back to it (tools/stylesheet-parts.json). The cascade only stays
 * the same if every page that links the first file links every part, right
 * after it and in order: a part linked late, or forgotten in one template,
 * changes which rule wins without a single error. This suite holds that:
 *
 *   1. each listed file exists and is a stylesheet;
 *   2. every shell page, server template and service-worker list naming the
 *      first file names each part the same number of times, right after it
 *      (nothing but markup between) and in the listed order;
 *   3. no part is named anywhere its first file is not;
 *   4. a versioned first file (?v=N) has versioned parts, and the reverse;
 *   5. tools/stylesheet-source.cjs reads the parts back as one sheet.
 */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const { PARTS, readStylesheet } = require('./stylesheet-source.cjs');

let failures = 0;
const ok = (m) => console.log('  ✓ ' + m);
const bad = (m) => { failures++; console.log('  ✗ ' + m); };
console.log('stylesheet-parts-test');

/* Every place a stylesheet is linked from: the shells, the pages the server
   writes itself (functions/), and the service worker's precache list. Tests
   build their own fixtures and are held by their own suites. */
const tracked = execFileSync('git', ['ls-files', '-z', '--', '*.html', 'functions/*.js', 'kiwi-sw.js'], { cwd: ROOT, encoding: 'utf8' })
  .split('\0').filter(Boolean).filter((f) => !f.startsWith('tools/') && fs.existsSync(path.join(ROOT, f)));
const sources = tracked.map((f) => [f, fs.readFileSync(path.join(ROOT, f), 'utf8')]);

const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const refRe = (rel) => new RegExp(`(?<![\\w-])/?${esc(rel)}(\\?v=\\d+)?(?![\\w.-])`, 'g');

for (const [first, parts] of Object.entries(PARTS)) {
  const files = [first, ...parts];
  const missing = files.filter((f) => !fs.existsSync(path.join(ROOT, f)) || !f.endsWith('.css'));
  if (missing.length) { bad(`${first}: ${missing.join(', ')} missing or not a stylesheet`); continue; }
  ok(`${first}: ${parts.length} parts on disk`);

  let places = 0;
  for (const [file, text] of sources) {
    const hits = files.map((f) => [...text.matchAll(refRe(f))]);
    const n = hits[0].length;
    const stray = files.slice(1).filter((f, i) => hits[i + 1].length !== n);
    if (!n && !stray.length) continue;
    if (stray.length) { bad(`${file}: names ${first} ${n} time(s) but ${stray.map((f) => `${f} ${hits[files.indexOf(f)].length}`).join(', ')}`); continue; }
    places += n;
    for (let k = 0; k < n; k++) {
      for (let i = 1; i < files.length; i++) {
        const prev = hits[i - 1][k], cur = hits[i][k];
        const between = text.slice(prev.index + prev[0].length, cur.index);
        if (cur.index < prev.index || between.length > 120 || /assets\//.test(between)) {
          bad(`${file}: ${files[i]} does not follow ${files[i - 1]} directly (occurrence ${k + 1})`);
        }
        if (!!cur[1] !== !!prev[1]) bad(`${file}: ${files[i]} and ${files[i - 1]} disagree on a ?v= stamp`);
      }
    }
  }
  if (places) ok(`${first}: linked whole, in order, in ${places} place(s)`);
  else bad(`${first}: linked nowhere, so its parts guard nothing`);

  const whole = readStylesheet(first);
  const lengths = files.reduce((a, f) => a + fs.readFileSync(path.join(ROOT, f), 'utf8').length, 0) + files.length - 1;
  if (whole.length === lengths) ok(`${first}: readStylesheet() returns all ${files.length} files`);
  else bad(`${first}: readStylesheet() returned ${whole.length} characters, expected ${lengths}`);
}

if (failures) { console.log(`\n✗ stylesheet-parts-test · ${failures} failure(s)`); process.exit(1); }
console.log('\n✓ stylesheet-parts-test · every split stylesheet loads whole and in order');
