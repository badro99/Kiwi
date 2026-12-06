#!/usr/bin/env node
/* Coverage skin · a till cell counts for Design 2027 only when the page painted 2027 (r22, skins#A2 +
 * gate#A1). tools/coverage-probe.mjs recorded surface/locale/viewport only: split-bill-browser-test runs
 * the classic till and the 2027 till under one annotation, so the full gate could pass with the
 * fallback alone, while every client runs 2027 since 26 Nov 2026. tools/coverage-skin.cjs adds the
 * design, read from the page. This bench holds:
 *  1. the gate demands `skin:caisse-restaurant|fr|desktop|2027` (tools/coverage-required.json `skins`);
 *  2. the page reading: 2027 only when the kit frame holds the till AND a <k-bill> is painted; the
 *     classic fallback, a hidden bill or a kit that never mounted read classic;
 *  3. under the real probe, a classic-only run reaches the annotated cell but not the 2027 skin cell,
 *     so the gate stays red; a 2027 run reaches both;
 *  4. every required skin cell is a required French cell, and a suite that declares the cell calls
 *     witnessSkin for it (split-bill-browser-test today). */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
const skinLib = require('./coverage-skin.cjs');
const required = JSON.parse(fs.readFileSync(process.env.COVERAGE_REQUIRED || path.join(HERE, 'coverage-required.json'), 'utf8'));
let passed = 0;
const check = (label, fn) => { fn(); passed++; console.log('  ✓ ' + label); };
const CELL = 'caisse-restaurant|fr|desktop';

check('the full gate demands the 2027 design on the restaurant till cell', () => {
  const need = skinLib.requiredKeys(required);
  assert.ok(need.includes(skinLib.skinKey(CELL, '2027')), 'skin:' + CELL + '|2027 is required');
  assert.ok(need.includes(CELL), 'the French cell itself stays required');
});

check('the page reads 2027 only when the kit frame holds the till and a bill is painted', () => {
  const read = (globals) => vm.runInNewContext('(' + skinLib.readSkin.toString() + ')()', globals);
  const bill = (hidden, rects) => ({ hidden, getClientRects: () => ({ length: rects }) });
  const page = (kit, b) => ({ ...(kit === undefined ? {} : { tillKit: kit }), document: { querySelector: (s) => (s === 'k-bill' ? b : null) }, customElements: { get: (n) => (n === 'k-bill' && b ? class {} : undefined) } });
  assert.equal(read(page(true, bill(false, 1))), '2027');
  assert.equal(read(page(undefined, null)), 'classic', 'the classic fallback (kit blocked)');
  assert.equal(read(page(null, bill(false, 1))), 'classic', 'a kit that never took the till');
  assert.equal(read(page(true, bill(true, 1))), 'classic', 'a hidden bill');
  assert.equal(read(page(true, bill(false, 0))), 'classic', 'a bill that paints nothing');
});

check('under the real probe, a classic-only run leaves the 2027 skin cell unreached; a 2027 run reaches it', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kiwi-skin-'));
  try {
    fs.mkdirSync(path.join(dir, 'tools'));
    const suite = path.join(dir, 'tools', 'fixture-browser-test.mjs');
    fs.writeFileSync(suite, [
      `import { createRequire } from 'node:module';`,
      `const { witnessSkin } = createRequire(import.meta.url)(${JSON.stringify(path.join(HERE, 'coverage-skin.cjs'))});`,
      `const page = { goto: async () => {}, evaluate: async () => process.env.FAKE_SKIN };`,
      `// coverage: surface=caisse-restaurant locale=fr viewport=desktop`,
      `await page.goto('/kiwi-caisse.html');`,
      `await witnessSkin(page, ${JSON.stringify(CELL)});`,
    ].join('\n'));
    const run = (skin) => {
      const ledger = path.join(dir, 'ledger-' + skin);
      const r = spawnSync(process.execPath, ['--import', path.join(HERE, 'coverage-probe.mjs'), suite], { encoding: 'utf8', env: { ...process.env, KIWI_COVERAGE_LEDGER: ledger, FAKE_SKIN: skin } });
      assert.equal(r.status, 0, r.stderr);
      return new Set(fs.readFileSync(ledger, 'utf8').split('\n').filter(Boolean));
    };
    const unmet = (reached) => skinLib.requiredKeys({ required: [{ surface: 'caisse-restaurant', locale: 'fr', viewports: ['desktop'] }], skins: [{ cell: CELL, skin: '2027' }] }).filter((k) => !reached.has(k));
    const classic = run('classic');
    assert.ok(classic.has(CELL), 'the annotation alone is reached');
    assert.deepEqual(unmet(classic), [skinLib.skinKey(CELL, '2027')], 'the gate names the missing 2027 run');
    assert.deepEqual(unmet(run('2027')), [], 'a 2027 run satisfies the cell and its design');
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

check('every required skin cell is a required French cell and a suite witnesses it', () => {
  assert.ok(Array.isArray(required.skins) && required.skins.length > 0, 'coverage-required.json lists skins');
  const cells = new Set(skinLib.requiredKeys({ required: required.required }));
  const suites = fs.readdirSync(HERE).filter((f) => /test\.(?:mjs|js|cjs)$/.test(f)).map((f) => fs.readFileSync(path.join(HERE, f), 'utf8'));
  for (const s of required.skins) {
    assert.ok(cells.has(s.cell), s.cell + ' is a required French cell');
    assert.equal(s.skin, '2027', 'the required design is Design 2027');
    assert.ok(String(s.reason || '').trim(), s.cell + ' says why');
    const [surface, locale, viewport] = s.cell.split('|');
    const annotation = `// coverage: surface=${surface} locale=${locale} viewport=${viewport}`;
    assert.ok(suites.some((src) => src.includes(annotation) && src.includes(`witnessSkin(page, '${s.cell}')`)), 'a suite declaring ' + s.cell + ' witnesses its design');
  }
});

console.log(`✓ coverage-skin-test · ${passed} checks: a till cell counts for Design 2027 only when the page painted it`);
