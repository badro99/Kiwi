#!/usr/bin/env node
/* Type check of the backend (functions/), as a ratchet.
 *
 * TypeScript reads the plain JavaScript in functions/ (checkJs, no build, no
 * runtime change) with tsconfig.functions.json. Each file's error count is
 * pinned in tools/typecheck-baseline.json and may only go down:
 *   · a file with more errors than its pin fails, and its new errors print;
 *   · a file not in the baseline is pinned at 0, so new code starts clean;
 *   · a file below its pin passes and says so; KIWI_UPDATE_TS_BASELINE=1
 *     lowers the pins (it never raises one).
 * A second pass (tsconfig.functions.nulls.json, the same files with
 * strictNullChecks) is pinned the same way under `nullErrors` (8 Dec 2026,
 * phase 2 of the code quality plan): a value that may be null or undefined
 * must be handled before it is used. New files start at 0; the 1 065 errors
 * of the first pin only come down, file by file, money routes first.
 * `@ts-nocheck`, `@ts-ignore` and `@ts-expect-error` in functions/ are
 * counted and pinned the same way, or silencing a file would beat the ratchet.
 *
 * tsc comes from app/node_modules (a dev dependency of app/, like puppeteer);
 * without it the suite prints ○ skip, as the property suites do.
 */
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const BASELINE = path.join(root, 'tools/typecheck-baseline.json');
const CONFIG = path.join(root, 'tsconfig.functions.json');
const NULLS = path.join(root, 'tsconfig.functions.nulls.json');
const tsc = path.join(root, 'app/node_modules/typescript/bin/tsc');
const update = process.env.KIWI_UPDATE_TS_BASELINE === '1';
let failed = 0;
const fail = (msg) => { failed++; console.log('  ✗ ' + msg); };

/* The config itself is part of the guarantee. */
const config = JSON.parse(fs.readFileSync(CONFIG, 'utf8'));
const o = config.compilerOptions || {};
if (!(o.allowJs && o.checkJs && o.noEmit)) fail('tsconfig.functions.json must keep allowJs, checkJs and noEmit on');
if (!(config.include || []).includes('functions/**/*.js')) fail('tsconfig.functions.json must include functions/**/*.js');
const nulls = JSON.parse(fs.readFileSync(NULLS, 'utf8'));
if (!(nulls.extends === './tsconfig.functions.json' && nulls.compilerOptions && nulls.compilerOptions.strictNullChecks === true
  && Object.keys(nulls.compilerOptions).length === 1 && !nulls.include && !nulls.exclude)) {
  fail('tsconfig.functions.nulls.json must extend tsconfig.functions.json and only turn strictNullChecks on');
}

/* Escape hatches, counted per file. */
function walk(dir, out = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, out); else if (e.name.endsWith('.js')) out.push(p);
  }
  return out;
}
const hatches = {};
for (const file of walk(path.join(root, 'functions'))) {
  const n = (fs.readFileSync(file, 'utf8').match(/@ts-(?:nocheck|ignore|expect-error)\b/g) || []).length;
  if (n) hatches[path.relative(root, file)] = n;
}

if (!fs.existsSync(tsc)) {
  console.log('  ○ skip typecheck-ratchet · TypeScript is not installed (npm --prefix app ci)');
  process.exit(failed ? 1 : 0);
}

function check(config) {
  const run = spawnSync(process.execPath, [tsc, '-p', config, '--pretty', 'false'], { cwd: root, encoding: 'utf8', maxBuffer: 64 << 20 });
  if (run.error) { console.log('  ✗ tsc did not run: ' + run.error.message); process.exit(1); }
  const lines = (run.stdout + run.stderr).split('\n');
  const errors = {}, byFile = {};
  for (const line of lines) {
    const m = /^(.+?)\(\d+,\d+\): error (TS\d+): /.exec(line);
    if (!m) continue;
    const file = path.relative(root, path.resolve(root, m[1]));
    errors[file] = (errors[file] || 0) + 1;
    (byFile[file] = byFile[file] || []).push(line);
  }
  if (run.status !== 0 && !Object.keys(errors).length) {
    console.log('  ✗ tsc failed without reporting file errors (' + path.basename(config) + '):\n' + lines.slice(0, 20).join('\n'));
    process.exit(1);
  }
  return { errors, byFile };
}
const { errors, byFile } = check(CONFIG);
const { errors: nullErrors, byFile: nullByFile } = check(NULLS);

const base = fs.existsSync(BASELINE) ? JSON.parse(fs.readFileSync(BASELINE, 'utf8')) : { errors: {}, hatches: {} };
const lowered = [];
function compare(kind, now, pinned, detail) {
  for (const file of new Set([...Object.keys(now), ...Object.keys(pinned)])) {
    const n = now[file] || 0, was = pinned[file] || 0;
    if (n > was) {
      fail(`${file}: ${n} ${kind}, pinned at ${was}`);
      if (detail && detail[file]) for (const l of detail[file].slice(0, 8)) console.log('      ' + l);
    } else if (n < was) lowered.push(`${file}: ${kind} ${was} → ${n}`);
  }
}
compare('type errors', errors, base.errors || {}, byFile);
compare('@ts escape hatches', hatches, base.hatches || {});
compare('null-safety errors (strictNullChecks)', nullErrors, base.nullErrors || {}, nullByFile);

const total = Object.values(errors).reduce((a, b) => a + b, 0);
const pinnedTotal = Object.values(base.errors || {}).reduce((a, b) => a + b, 0);
if (lowered.length) {
  if (update && !failed) {
    const next = { note: base.note, errors: {}, hatches: {}, nullErrors: {} };
    for (const [f, n] of Object.entries(errors).sort()) if (n) next.errors[f] = Math.min(n, (base.errors || {})[f] ?? n);
    for (const [f, n] of Object.entries(nullErrors).sort()) if (n) next.nullErrors[f] = Math.min(n, (base.nullErrors || {})[f] ?? n);
    for (const [f, n] of Object.entries(hatches).sort()) if (n) next.hatches[f] = Math.min(n, (base.hatches || {})[f] ?? n);
    fs.writeFileSync(BASELINE, JSON.stringify(next, null, 2) + '\n');
    console.log(`  ✓ baseline lowered: ${lowered.join(' · ')}`);
  } else {
    console.log(`  ! below the pin, lower it with KIWI_UPDATE_TS_BASELINE=1: ${lowered.join(' · ')}`);
  }
}
if (failed) {
  console.log(`typecheck-ratchet: ${failed} file(s) above their pin. Fix the new errors; never raise a pin.`);
  process.exit(1);
}
const nullTotal = Object.values(nullErrors).reduce((a, b) => a + b, 0);
const nullPinned = Object.values(base.nullErrors || {}).reduce((a, b) => a + b, 0);
console.log(`✓ typecheck-ratchet · ${total} type errors in ${Object.keys(errors).length} files (pinned ${pinnedTotal}), `
  + `${nullTotal} null-safety errors in ${Object.keys(nullErrors).length} files (pinned ${nullPinned}), none above its pin`);
