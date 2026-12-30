#!/usr/bin/env node
// « 1er janvier », never « 1 janvier » (31 Dec 2026). Dates are written in some twenty places of the
// new look and by the shop's own pages underneath; the rule lives in assets/sky/words.js. Run here on
// what those places really write, in the three languages, together with what merely starts with a 1; and
// a name someone typed goes through the word list untouched.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const code = fs.readFileSync(new URL('../assets/sky/words.js', import.meta.url), 'utf8');
function words(lang) {
  const root = { lang, dir: lang === 'ar' ? 'rtl' : 'ltr' }, window = {};
  vm.runInNewContext(code, { window, document: { documentElement: root }, console });
  return window.KiwiSkyWords;
}
const fr = words('fr').first, en = words('en').first, ar = words('ar').first; let checks = 0;
const is = (say, from, to) => { assert.equal(say(from), to); checks++; };
/* each month, long and short, as the browser itself writes it */
for (let m = 0; m < 12; m++) for (const month of ['long', 'short']) for (const o of [{}, { weekday: 'long' }, { weekday: 'short' }, { year: 'numeric' }]) {
  const at = (d) => new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month, timeZone: 'UTC', ...o }).format(new Date(Date.UTC(2027, m, d)));
  is(fr, at(1), at(1).replace(/(^|\s)1(?=\s)/, '$11er')); assert.match(fr(at(1)), /(^|\s)1er\s/);
  for (const d of [2, 11, 21, 31]) if (new Date(Date.UTC(2027, m, d)).getUTCMonth() === m) is(fr, at(d), at(d));
  const E = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month, timeZone: 'UTC', ...o }).format(new Date(Date.UTC(2027, m, 1))), A = new Intl.DateTimeFormat('ar-MA-u-nu-latn', { day: 'numeric', month, timeZone: 'UTC', ...o }).format(new Date(Date.UTC(2027, m, 1)));
  is(en, E, E); is(ar, A, A);
}
is(fr, '26 déc. – 1 janv. 2027', '26 déc. – 1er janv. 2027'); is(fr, 'Dû le 1\u00a0févr.', 'Dû le 1er\u00a0févr.'); is(fr, 'Du 1 juin au 1 juil.', 'Du 1er juin au 1er juil.');
for (const t of ['1 article', '1 maintenant', '1 octets', '1 marché', '1 marsouin', '21 mai', '2,1 mai', '1 200 MAD', '1', '', 'Table 1']) is(fr, t, t);
/* a day of the week and its number, without the month */
is(fr, 'Vendredi 1', 'Vendredi 1er'); is(fr, 'il reste à faire vendredi 1, samedi 2', 'il reste à faire vendredi 1er, samedi 2'); is(fr, 'Mardi 11', 'Mardi 11'); is(fr, 'vendredi 1er mai', 'vendredi 1er mai');
/* said twice, it is still said once; the word list never touches what someone typed */
is(fr, fr('1 mai'), '1er mai'); is(words('fr'), 'Loyer 1 janvier', 'Loyer 1 janvier'); is(words('fr'), 'Kiwi Wallet', 'Virement');
console.log(`✓ sky-first-of-month · ${checks} checks`);
