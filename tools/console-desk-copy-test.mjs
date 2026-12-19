#!/usr/bin/env node
/* Console · chaque phrase des pages de travail (assets/admin/desk*.js) existe en anglais et en
 * arabe dans assets/admin/desk-copy.js. La lecture est statique : toute chaîne passée à t(),
 * many(), add() ou mute(), et tout mot d'une table de libellés que les pages traduisent plus tard.
 *   node tools/console-desk-copy-test.mjs */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const dir = new URL('../assets/admin/', import.meta.url);
const ctx = { window: {} }; vm.runInNewContext(fs.readFileSync(new URL('desk-copy.js', dir), 'utf8'), ctx);
const copy = ctx.window.KiwiDeskCopy;
const unquote = (s) => s.replace(/\\(.)/g, '$1');
const LITERAL = /'((?:[^'\\]|\\.)*)'/g;
/* Les arguments d'un appel, parenthèses équilibrées, chaînes comprises. */
function args(src, from) {
  let depth = 1, quote = '', i = from;
  for (; i < src.length && depth; i++) {
    const c = src[i];
    if (quote) { if (c === '\\') i++; else if (c === quote) quote = ''; } else if (c === "'" || c === '"') quote = c; else if (c === '(') depth++; else if (c === ')') depth--;
  }
  return src.slice(from, i - 1);
}
/* Une phrase à montrer commence par une majuscule, une accolade, ou porte une lettre accentuée ou une espace. */
const spoken = (s) => /[A-Za-zÀ-ÿ]{2}/.test(s) && !/[<=#/]|^[a-z-]+:/.test(s) && (/^[A-ZÀ-Ý{]/.test(s) || /[ à-ÿ’]/.test(s));
const PROPER = new Set(['Français', 'English', 'GET', 'POST', 'PATCH', 'DELETE']);
const missing = new Set(); let seen = 0;
for (const file of fs.readdirSync(dir).filter((f) => /^desk.*\.js$/.test(f) && f !== 'desk-copy.js')) {
  const src = fs.readFileSync(new URL(file, dir), 'utf8'), found = new Set();
  for (const m of src.matchAll(/(?<![\w.])(?:D\.)?(?:t|many|add|mute)\(/g)) for (const s of args(src, m.index + m[0].length).matchAll(LITERAL)) found.add(unquote(s[1]));
  for (const m of src.matchAll(/^\s*var [A-Z][A-Z, ]*= .*$/gm)) for (const s of m[0].matchAll(LITERAL)) found.add(unquote(s[1]));
  for (const s of found) if (spoken(s) && !PROPER.has(s)) { seen++; if (!copy[s]) missing.add(file + ' : ' + s); }
}
assert.deepEqual([...missing], [], 'une phrase sans anglais ni arabe');
assert.ok(seen > 380, 'la lecture trouve bien les phrases (' + seen + ')');
for (const [fr, row] of Object.entries(copy)) {
  assert.equal(row.length, 2, fr);
  for (const s of row) { assert.ok(s.trim(), fr); assert.ok(!s.includes('—'), fr + ' : pas de tiret cadratin'); assert.deepEqual([...s.matchAll(/\{\w+\}/g)].map(String).sort(), [...fr.matchAll(/\{\w+\}/g)].map(String).sort(), fr + ' : mêmes valeurs'); }
  assert.ok(/[\u0600-\u06ff]/.test(row[1]), fr + ' : écrit en arabe');
}
console.log(`console-desk-copy: ${seen} phrases lues, ${Object.keys(copy).length} traduites`);
