#!/usr/bin/env node
/* orders-method-labels-test · every way the till records a payment has a name
 * on the dashboard's Orders page, in FR, EN and AR
 * (assets/pages-pro-spa-starter.js). The till's own list is the Live Link
 * method dictionary (assets/live-link.js); a key missing on the page prints
 * the raw key (« acompte ») on a merchant's order row.
 *   node tools/orders-method-labels-test.mjs */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = process.env.KIWI_ROOT || path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (f) => fs.readFileSync(path.join(root, f), 'utf8');
const keysOf = (obj) => [...obj.matchAll(/(?:^|[{,\s])([a-z][a-zA-Z_]*)\s*:/g)].map((m) => m[1]);

const live = read('assets/live-link.js');
const till = new Set();
for (const m of live.matchAll(/methods:\s*\{([^}]*)\}/g)) keysOf(m[1]).forEach((k) => till.add(k));
assert.ok(till.size >= 6, 'read the till method names from live-link.js');

const page = read('assets/pages-pro-spa-starter.js');
let checked = 0;
for (const lang of ['fr', 'en', 'ar']) {
  const m = page.match(new RegExp(`\\n\\s*${lang}: \\{ cash: [^\\n]*unknown:[^\\n]*\\}`));
  assert.ok(m, `the Orders page has its ${lang} method labels`);
  const have = new Set(keysOf(m[0].replace(/^\s*\w+:\s*/, '')));
  for (const k of till) {
    assert.ok(have.has(k), `the Orders page names « ${k} » in ${lang.toUpperCase()}`);
    checked++;
  }
}
console.log(`✓ orders-method-labels-test · ${till.size} till payment methods named in FR, EN and AR (${checked} checks)`);
