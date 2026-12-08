#!/usr/bin/env node
const serveurTestSource = require('./serveur-test-source.cjs');
/* Kiwi · rendering and spreadsheet-export injection regressions. */
'use strict';

const caisseTestSource = require('./caisse-test-source.cjs');

const fs = require('fs');
const path = require('path');
const ROOT = path.resolve(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
let passed = 0;
const failed = [];
const ok = (label, condition) => condition ? passed++ : failed.push(label);

const server = serveurTestSource(read('kiwi-serveur.html'));
[
  '${esc(r.name)}', '${esc(l.name)}', '${esc(m.name)}',
  '${esc(catLabels[m.cat] || \'\')}', '${esc(s.name)}',
].forEach((needle) => ok(`server POS rendering contains ${needle}`, server.includes(needle)));
ok('server POS no longer renders a raw merchant menu item name',
  !server.includes('<span class="menu-item-name">${m.name}</span>'));
ok('server POS does not interpolate merchant ids into a CSS selector',
  !server.includes('data-menu-id="${item.id}"'));

const caisse = caisseTestSource(read('kiwi-caisse.html'));
ok('kitchen greeting escapes the merchant store name',
  caisse.includes('${escTeam(storeName())} <em>·</em> file de préparation'));
const clients = read('assets/clients-book.js');
ok('client ids are escaped in HTML attributes',
  clients.includes('data-id="\' + esc(c.id) + \'"'));

const middleware = read('functions/_middleware.js');
for (const header of ['X-Content-Type-Options', 'X-Frame-Options', 'Referrer-Policy', 'Strict-Transport-Security']) {
  ok(`middleware applies ${header}`, middleware.includes(`headers.set('${header}'`));
}

/* Every module that BUILDS a CSV must neutralise spreadsheet formulas. The list
 * used to be hardcoded, and that hid two things at once: when the dashboard
 * report moved to assets/report.js the check kept passing against a file that no
 * longer produced CSVs, while the margins export inside dashboard-extra.js had
 * never been guarded at all — the file-level grep was satisfied by an unrelated
 * export sitting next to it. Derive the list from the code instead, so a new CSV
 * producer is covered the day it is written rather than the day someone
 * remembers to add it here. */
/* Files that hand the rows to a guarded builder elsewhere instead of quoting
 * them inline. Keep this list SHORT and justified — each entry is a promise that
 * the real escaping happens in the named module, which is itself checked below. */
const DELEGATES = {
  'assets/pages-pro-boutique.js': 'assets/boutique-catalog-parts.js', // bqx-export → CAT().exportCsv()
};

/* Producers whose CSV contains NO merchant data, so there is nothing to escape.
 * Justify every entry — "it looked fine" is not a reason. */
const STATIC_ONLY = new Set([
  // downloadTemplate() serves a hardcoded blank example for the merchant to
  // fill in (TEMPLATES, assets/catalog-import.js:570). No dynamic value reaches it.
  'assets/catalog-import.js',
]);

const csvProducers = fs.readdirSync(path.join(ROOT, 'assets'))
  .concat(fs.readdirSync(path.join(ROOT, 'assets/interactive')).map((f) => 'interactive/' + f))
  .filter((f) => f.endsWith('.js'))
  .map((f) => 'assets/' + f)
  .filter((rel) => /type:\s*['"]text\/csv/.test(read(rel)));

ok('CSV producers discovered by scan', csvProducers.length >= 4);

/* Run the guard, don't grep for it (December 2026). This check used to pass on
 * any file holding the characters `[=+\-@` anywhere, which is how the margins
 * export went unguarded beside a guarded one. Now every cell escaper that
 * carries a formula guard is cut out of the live file (tools/js-declarations.cjs),
 * run in a bare realm and fed what a spreadsheet would execute. Each producer
 * must have at least one, and each one must prefix the cell with an apostrophe
 * and leave an ordinary value alone. */
const vm = require('vm');
const { declaration } = require('./js-declarations.cjs');
const SIGIL_GUARD = /\/\^[^/\n]{0,12}\[[^\]\n]*=\+\\-@[^\]\n]*\][^/\n]*\/\.test\(/g;
const ESCAPER = /(?:(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=\s*(?:function\s*\(|\([^)]*\)\s*=>|[A-Za-z_$][\w$]*\s*=>))|(?:function\s+([A-Za-z_$][\w$]*)\s*\()/g;
/* OWASP's formula triggers: = + - @ at the start, and a tab or carriage return
 * in front of one. */
const FORMULAS = ['=1+1', '+1+1', '-1+1', '@SUM(A1)', '=HYPERLINK("http://x","y")'];
const LED = ['\t=1+1', '\r=1+1'];
/* Escapers that guard the four sigils but not a tab- or CR-led formula. A known
 * gap, listed so it stays visible: once fixed, the entry must go (checked below). */
const KNOWN_LED_GAP = new Set(['assets/team-hours.js:csv']);
function escapers(rel) {
  const src = read(rel), out = [];
  for (const g of src.matchAll(SIGIL_GUARD)) {
    let last = null;
    for (const m of src.slice(0, g.index).matchAll(ESCAPER)) last = m;
    if (!last) continue;
    const name = last[1] || last[2];
    if (out.some((e) => e.at === last.index)) continue;
    let fn = null;
    try { fn = vm.runInNewContext(declaration(src.slice(last.index), name) + '\n;' + name, {}); } catch (_) {}
    const line = src.slice(0, last.index).split('\n').length;
    out.push({ name: name + '@' + line, at: last.index, fn });
  }
  return out;
}
/* Some escapers take a cell, some a row: ask for a one-cell row when a cell fails. */
function firstCell(fn, value) {
  let out;
  try { out = fn(value); if (typeof out !== 'string') throw new TypeError('not a cell'); }
  catch (_) { out = fn([value]); }
  return String(out).replace(/^"/, '');
}
for (const rel of csvProducers.filter((r) => !STATIC_ONLY.has(r))) {
  const target = DELEGATES[rel] || rel;
  /* A delegate's own inline escapers run too: pages-pro-boutique hands the
     catalogue to boutique-catalog-parts but quotes its stock journal itself. */
  const found = [...new Set([target, rel])].flatMap((file) => escapers(file).map((e) => ({ ...e, file })));
  ok(`${rel}${target === rel ? '' : ' → ' + target}: a formula-guarded cell escaper is found and runs (${found.map((e) => e.name).join(', ') || 'none'})`,
    found.some((e) => e.file === target) && found.every((e) => typeof e.fn === 'function'));
  for (const { name, fn, file } of found) {
    if (typeof fn !== 'function') continue;
    const id = `${file}:${name.replace(/@\d+$/, '')}`;
    for (const f of FORMULAS) ok(`${id} neutralises ${JSON.stringify(f)}`, firstCell(fn, f).startsWith("'"));
    const led = LED.every((f) => firstCell(fn, f).startsWith("'"));
    if (KNOWN_LED_GAP.has(id)) ok(`${id} is still a known tab/CR gap (fixed? remove it from KNOWN_LED_GAP)`, !led);
    else ok(`${id} neutralises tab- and CR-led formulas`, led);
    ok(`${id} leaves an ordinary value alone`, firstCell(fn, 'Café 12').startsWith('Café 12'));
  }
}

if (failed.length) {
  failed.forEach((label) => console.error('  ✗ ' + label));
  process.exit(1);
}
console.log(`✓ ${passed} rendering/export security checks green`);
