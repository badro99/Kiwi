#!/usr/bin/env node
// Mutation vérifiée : edError() retourne avant de signaler ou effacer une erreur.
// Anciennes assertions vertes, exécution rouge ; octets livrés restaurés ensuite.
import { createRequire as text2Require } from 'node:module';
text2Require(import.meta.url)('./text2-runtime.cjs').run('team-member-editor');
/* Équipe · the member editor and the empty roster say only what is true.
 *
 * 2026-10-12. The form behind « Ajouter un membre » was a single grey column
 * whose placeholders read like a filled-in record (« Sara », « Belkadi »,
 * « BK 384721 », « Allergie crustacés… »). A new member was pre-set as the
 * catalogue's first post (« Chef de cuisine · Cuisine ») speaking French and
 * Arabic, nobody having said so. Contract and language names stayed French
 * under EN and AR, a missing field only raised a toast, and the empty
 * roster's « Ajouter un membre » button re-opened the page instead.
 * What a person sees and what is saved (defaults, errors under their fields,
 * code rules, the saved member, the profile, the empty roster, EN labels) is
 * judged in the real dashboard by team-member-persisted-browser-test (r22,
 * team#B1). This file keeps what a browser run cannot see: every string in
 * FR, EN and AR, no em dash, the dark sheet, the lens registration, the empty
 * e-mail rule and the RTL icon rule.
 *   node tools/team-member-editor-test.mjs
 */
import teamTestSource from './team-test-source.cjs';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = process.env.KIWI_ROOT || path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const team = teamTestSource();
const lens = readFileSync(path.join(ROOT, 'assets/liquid-lens.js'), 'utf8');

let passed = 0, failed = 0;
function ok(label, fn) {
  try { fn(); passed++; console.log(`  ✓ ${label}`); }
  catch (e) { failed++; console.log(`  ✗ ${label}\n      ${String(e.message).split('\n')[0]}`); }
}
const slice = (from, to) => {
  const a = team.indexOf(from);
  return a < 0 ? '' : team.slice(a, to ? team.indexOf(to, a + from.length) : undefined);
};
const submit = slice("  handlers['kt-submit-member'] = () => {", '  /* ═══════════════ VIEW PROFILE MODAL');

console.log('member editor · words and themes');
ok('every new string exists in FR, EN and AR', () => {
  for (const k of ['edReq', 'edEmailHint', 'edChooseFn', 'edChooseDept', 'edRoleUnset', 'edSalary', 'edHourly',
    'edPerMonth', 'edPerHour', 'edCompHint', 'edCodeT', 'edCodeHint', 'edErrRequired', 'edCheck', 'noMembersYet', 'noMembersHint',
    'pvTitle', 'pvNotSet', 'pvShow', 'pvHide', 'pvNoCode', 'pvCodeHint', 'pvIdEmergency']) {
    assert.equal((team.match(new RegExp(`^      ${k}: `, 'gm')) || []).length, 3, k);
  }
});
ok('no em dash in the new copy', () => {
  const block = team.slice(team.indexOf("      edReq: 'obligatoire',"), team.indexOf("      edReq: 'required',"));
  assert.ok(block && !/—/.test(block));
});
ok('the dark sheet is opaque too', () => {
  assert.match(team, /body\[data-vexel-mode="dark"\] \.kiwi-backdrop\.kt-ed-modal \.kiwi-modal\.kiwi-modal \{ --kt-bg: #0F1512;/);
});
ok('the contract segment rides the liquid lens', () => {
  assert.match(lens, /\{ sel: '\.kt-ed-seg', item: '\.kt-ed-segi', skin: 'surface',/);
  assert.match(lens, /\.kt-ed-seg\[data-kw-lens\] \.kt-ed-segi\.on span\{background:transparent;box-shadow:none;\}/);
});

console.log('member editor · errors');
ok('an empty e-mail is not compared against members who have none', () => {
  assert.match(submit, /if \(emailKey && members\.some\(/);
});

console.log('arabic · icons in buttons');
ok('only arrows and chevrons are mirrored in RTL (the check on « Ajouter » read as a chevron)', () => {
  const theme = readFileSync(path.join(ROOT, 'assets/theme.css'), 'utf8');
  assert.ok(!/html\[dir="rtl"\] \.btn svg, html\[dir="rtl"\] \.kb svg/.test(theme), 'the old flip-every-icon rule');
  assert.match(theme, /svg:is\(\[data-lucide\*="arrow"\], \[data-lucide\*="chevron"\], \[data-material-symbol\*="arrow"\], \[data-material-symbol\*="chevron"\]\) \{ transform: scaleX\(-1\); \}/);
});

console.log(`\nteam-member-editor: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
