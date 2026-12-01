/* Équipe › « Saisie rapide · heures » : une semaine entière pour une personne,
 * dans une seule feuille (assets/team-hours.js, kt-quick-entry / kt-qe-save).
 *   · la feuille couvre le lundi au dimanche de la date choisie, quel que soit
 *     le jour pris (dimanche compris : il appartient à la semaine qui finit) ;
 *   · une case par jour, pavé numérique au toucher, les heures déjà saisies
 *     reprises, le total suit la frappe ;
 *   · l'enregistrement borne chaque jour entre 0 et 24 h, écrit les sept jours,
 *     sauve l'équipe tout de suite (plus d'attente du pagehide) ;
 *   · les deux preuves de découpe (planning, team-owners) relisent ce bloc
 *     comme un changement voulu. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const src = fs.readFileSync(path.join(root, 'assets/team-hours.js'), 'utf8');
let n = 0;
const ok = (c, m) => { assert.ok(c, m); n++; console.log('  ✓ ' + m); };

/* the same helpers team.js hands over through Kiwi.__teamCore */
const pad = (x) => String(x).padStart(2, '0');
const toISO = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const fromISO = (d) => { const p = String(d || '').split('-').map(Number); return new Date(p[0], (p[1] || 1) - 1, p[2] || 1); };
const addDays = (d, k) => { const x = new Date(d); x.setDate(x.getDate() + k); return x; };
const line = /const qeWeek = (\(iso\) => \{[^\n]+\});\n/.exec(src);
ok(!!line, 'the week is computed by one qeWeek helper');
const qeWeek = new Function('fromISO', 'toISO', 'addDays', 'return ' + line[1])(fromISO, toISO, addDays);
const mon = ['2026-11-30', '2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05', '2026-12-06'];
ok(qeWeek('2026-11-30').join() === mon.join(), 'a Monday opens its own week');
ok(qeWeek('2026-12-03').join() === mon.join(), 'a Thursday opens the week from Monday 30 to Sunday 6');
ok(qeWeek('2026-12-06').join() === mon.join(), 'a Sunday belongs to the week it ends, not the next one');
ok(qeWeek('2026-03-29').join() === '2026-03-23,2026-03-24,2026-03-25,2026-03-26,2026-03-27,2026-03-28,2026-03-29', 'a week across a clock change still has seven distinct days');
ok(qeWeek('2026-12-31')[0] === '2026-12-28' && qeWeek('2026-12-31')[6] === '2027-01-03', 'a week across the new year');

const at = src.indexOf("handlers['kt-quick-entry'] = () => {"), save = src.indexOf("handlers['kt-qe-save'] = () => {");
const sheet = src.slice(src.indexOf('function qePaint(qe)'), save), saving = src.slice(save, src.indexOf('/* The payroll export', save));
ok(at > 0 && /data-kt-qe-day="\$\{esc\(d\)\}"/.test(sheet) && /inputmode="decimal"/.test(sheet), 'one input per day, numeric keypad on touch');
ok(/Number\(mine\[d\]\) > 0 \? esc\(String\(mine\[d\]\)\) : ''/.test(sheet), 'hours already entered are shown; an empty day shows a 0 placeholder');
ok(/addEventListener\('change'[^\n]+qePaint\(qe\)/.test(sheet) && /addEventListener\('input'[^\n]+qeTotal\(qe\)/.test(sheet), 'changing the person or the date redraws the week; typing updates the total');
ok(/Math\.min\(24, Math\.max\(0, parseFloat\(i\.value\) \|\| 0\)\)/.test(saving) && /hours\[mid\]\[i\.dataset\.ktQeDay\] = h/.test(saving), 'each day is clamped to 0 to 24 h and written');
ok(saving.indexOf('saveCustomTeams();') > 0 && saving.indexOf('saveCustomTeams();') < saving.indexOf('render()'), 'the team is saved at once, before the redraw');
ok(!/[—]/.test(sheet + saving), 'no em dash');

const owners = fs.readFileSync(path.join(root, 'tools/team-owners-split-test.mjs'), 'utf8');
ok(owners.includes('« Saisie rapide » enters a whole week'), 'the team-owners proof records this change');
console.log(`team-week-entry: ${n} passed`);
