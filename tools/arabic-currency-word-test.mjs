#!/usr/bin/env node
/* Le mot de la devise en arabe sur le rapport journalier du tableau de bord
 * (assets/day-report-dash.js › CUR). L'accueil (dateRange.js › curUnit) lit
 * « درهم » en arabe depuis longtemps ; le rapport journalier ne le faisait que
 * sous le drapeau 2027, jamais livré, et écrivait « MAD » à côté (note Fable du
 * 30 nov. 2026). Le CSV garde MAD : un tableur l'attend. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const src = fs.readFileSync(path.join(ROOT, 'assets/day-report-dash.js'), 'utf8');
const body = (src.match(/function CUR\(\) \{([\s\S]*?)\n  \}/) || [])[1];
assert.ok(body, 'CUR() is still where the report reads its currency word');
const CUR = (lang, skin) => new Function('LANG', 'document', body)(() => lang, { documentElement: { getAttribute: () => skin } });
assert.equal(CUR('ar', null), 'درهم', 'Arabic reads درهم in the shipped skin');
assert.equal(CUR('ar', 'dashboard'), 'درهم', 'and under 2027');
assert.equal(CUR('fr', null), 'MAD');
assert.equal(CUR('en', 'dashboard'), 'MAD');
const home = fs.readFileSync(path.join(ROOT, 'assets/dateRange.js'), 'utf8');
assert.match(home, /const curUnit = \(\) => \(getLang\(\) === 'ar' \? 'درهم' : 'MAD'\)/, 'the home says the same');
console.log('✓ arabic currency word holds');
