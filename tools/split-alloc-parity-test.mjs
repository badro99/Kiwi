#!/usr/bin/env node
/* One split allocation for the till (rating 22: till#B1, tables#B0, skins#B1).
 * The Design 2027 split pane (assets/kit/till.js) carried its own copy of
 * shareMoney / shareWeighted beside the shipped engine
 * (assets/caisse/split-tender.js), and the two disagreed: with every weight at
 * 0 the pane gave each share 0 while the engine split the total equally; a
 * negative weight was clamped by one and not the other. Both now run the rule
 * functions/api/_rules-split-alloc.js. This suite extracts the real functions
 * from both files and checks, over thousands of cases, that they give the same
 * centimes and that the shares always sum to the total. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { declaration } from './js-declarations.cjs';

const require = createRequire(new URL('../app/package.json', import.meta.url));
let fc;
try { fc = require('fast-check'); } catch { console.log('○ skip split-alloc-parity: fast-check unavailable (npm --prefix app ci)'); process.exit(0); }
const read = (f) => fs.readFileSync(new URL('../' + f, import.meta.url), 'utf8');
const pick = (src, names) => names.map((n) => { try { return declaration(src, n); } catch { return ''; } }).filter(Boolean).join('\n');

const KIT = read('assets/kit/till.js'), ENGINE = read('assets/caisse/split-tender.js');
const kit = vm.createContext({});
/* the kit is one IIFE: take its allocation section as it stands, from §10.30 to the round-up chips */
const kitAlloc = KIT.slice(KIT.indexOf('/* §10.30'), KIT.indexOf('/* The next two round amounts'));
assert.ok(kitAlloc.length > 100, 'the kit allocation section is found');
vm.runInContext(kitAlloc + '\nthis.eq = shareMoney; this.w = shareWeighted;', kit);
const engine = vm.createContext({ minor: (v) => Math.round(v * 100), major: (v) => v / 100 });
vm.runInContext(pick(ENGINE, ['KiwiSplitAlloc', 'shareMoney', 'shareWeighted']) + '\nthis.eq = shareMoney; this.w = shareWeighted;', engine);
const cents = (a) => Array.from(a, (v) => Math.round(v * 100));
const sum = (a) => a.reduce((s, v) => s + v, 0);
let n = 0;

/* The witness that was red: every weight at 0 (a split by item where nothing is priced yet). */
assert.deepEqual(Array.from(kit.w(1000, [0, 0])), cents(engine.w(10, [0, 0])), 'zero weights: the 2027 pane and the engine agree'); n++;
assert.deepEqual(Array.from(kit.w(1000, [-5, 5])), cents(engine.w(10, [-5, 5])), 'a negative weight counts as 0 in both'); n++;

fc.assert(fc.property(fc.integer({ min: 0, max: 5_000_000 }), fc.integer({ min: 1, max: 30 }), (total, parts) => {
  const a = Array.from(kit.eq(total, parts)), b = cents(engine.eq(total / 100, parts));
  assert.deepEqual(a, b); assert.equal(sum(a), total); assert.equal(a.length, parts);
  assert.ok(Math.max(...a) - Math.min(...a) <= 1);
}), { numRuns: 2000 }); n++;
fc.assert(fc.property(fc.integer({ min: 0, max: 5_000_000 }), fc.array(fc.oneof(fc.integer({ min: -50, max: 100_000 }), fc.constant(0)), { minLength: 1, maxLength: 12 }), (total, weights) => {
  const a = Array.from(kit.w(total, weights)), b = cents(engine.w(total / 100, weights));
  assert.deepEqual(a, b); assert.equal(sum(a), total); assert.ok(a.every((c) => c >= 0));
}), { numRuns: 3000 }); n++;
console.log(`✓ split-alloc-parity: ${n} properties (2027 split pane = shipped engine, centimes conserved)`);
