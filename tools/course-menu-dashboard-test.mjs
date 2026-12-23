/* Course menu (God mode › courseMenu, off by default), dashboard side: the
 * Menu category carries `course` (1 entrées, 2 plats, 3 desserts, 0 sans
 * service), chosen beside its kitchen station, kept through the multi-device
 * merge and through the /api/menu allowlist the till and the waiter app read. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { mergeMenu } from '../functions/api/_rules-menu-merge.js';

const read = (f) => fs.readFileSync(f, 'utf8');
let n = 0;
const ok = (cond, msg) => { assert.ok(cond, msg); n++; };

const catalog = read('assets/menu-catalog.js');
const state = read('assets/menu-catalog/state.js');
const config = read('assets/merchant-config.js');

// 1. The guess, one copy shared word for word with the till and the waiter app.
const guessSrc = catalog.match(/const courseGuess = \(name\) => \{[\s\S]*?return 0; \};/);
ok(guessSrc, 'menu-catalog.js defines courseGuess');
const courseGuess = new Function(guessSrc[0] + '; return courseGuess;')();
const cases = { 'Entrées': 1, 'Entrées froides': 1, 'Soupes': 1, 'Starters': 1, 'Plats': 2, 'Nos tajines': 2, 'Couscous': 2,
  'Pizzas': 2, 'Desserts': 3, 'Pâtisseries': 3, 'Glaces': 3, 'Boissons': 0, 'Cafés': 0, 'Jus frais': 0, '': 0 };
for (const [name, want] of Object.entries(cases)) ok(courseGuess(name) === want, `courseGuess(${JSON.stringify(name)}) = ${want}`);

// 2. The select sits in the category's station modal, hidden until the switch is on.
ok(/data-feature="courseMenu" hidden/.test(catalog), 'the Service row is a courseMenu feature node, hidden by default');
ok(/\[-1, 1, 2, 3, 0\]\.map/.test(catalog), 'options: Automatique, Entrées, Plats, Desserts, Sans service');
{ /* the real save line, run: Automatique (-1) deletes cat.course, a service saves its number */
  const line = catalog.match(/if \(v >= 0 && v <= 3\) c\.course = v; else delete c\.course;/);
  const save = new Function('c', 'v', line[0] + ' return c;');
  ok(!('course' in save({ course: 2 }, -1)) && save({}, 3).course === 3 && save({}, 0).course === 0, 'Automatique deletes cat.course, others save a number');
}
ok(/\$\{courseRow\(current\)\}/.test(catalog), 'the row is drawn under the stations');
ok(/dispatchEvent\(new CustomEvent\('kiwi-feature-nodes'\)\)/.test(catalog), 'the modal asks merchant-config to apply its feature node');
{ /* the real copy block, evaluated: every key in three languages, no em dash */
  const block = catalog.match(/crsLbl:[\s\S]*?crsHint: \{[^\n]*\},?/)[0].replace(/,\s*$/, '');
  const T = new Function('return ({' + block + '});')();
  const keys = ['crsLbl', 'crsAuto', 'crs0', 'crs1', 'crs2', 'crs3', 'crsHint'];
  ok(keys.every((k) => T[k] && ['fr', 'en', 'ar'].every((l) => typeof T[k][l] === 'string' && T[k][l].trim() && !T[k][l].includes('\u2014'))), 'every Service label has FR, EN and AR, with no em dash');
  ok(T.crsHint.fr === 'Au premier envoi, la cuisine reçoit les entrées. Les plats et les desserts attendent que le serveur ou le chef les réclame.', 'hint copy');
}

// 3. merchant-config shows the node only when God mode turns the switch on.
{ /* the real hide rule, run: hidden unless God mode turned it on */
  const rule = config.match(/if \(key === 'courseMenu'\) return !\(cfg\.features && cfg\.features\.courseMenu === true\);/);
  const hides = new Function('key', 'cfg', rule[0] + ' return null;');
  ok(hides('courseMenu', {}) === true && hides('courseMenu', { features: { courseMenu: false } }) === true && hides('courseMenu', { features: { courseMenu: true } }) === false, 'courseMenu is opt-in (off by default)');
}
ok(/addEventListener\('kiwi-feature-nodes', function \(\) \{ applyFeatures\(\); \}\)/.test(config), 'late modal nodes get applied on request');

// 4. The merge between devices keeps it, like the station.
{ /* the live merge (functions/api/_rules-menu-merge.js, copied into the dashboard), run */
  const base = { cats: [{ id: 'p', name: 'Plats' }, { id: 'b', name: 'Boissons', course: 0 }, { id: 'x', name: 'X' }] };
  const mine = { cats: [{ id: 'p', name: 'Nos plats' }, { id: 'b', name: 'Boissons', course: 0 }, { id: 'x', name: 'X' }] };
  const theirs = { cats: [{ id: 'p', name: 'Plats', course: 2 }, { id: 'b', name: 'Boissons', course: 0 }, { id: 'x', name: 'X' }] };
  const { value, conflicts } = mergeMenu(base, mine, theirs);
  ok(value.cats[0].course === 2 && value.cats[0].name === 'Nos plats' && !conflicts.length, 'a service set on the other device joins the name changed on this one');
  ok(value.cats[1].course === 0 && !('course' in value.cats[2]), 'a service already set survives, a missing one stays missing');
}

// 5. /api/menu keeps it (allowlist), clamped to 0..3.
const { sanitizeMenu } = await import('../functions/api/menu.js');
const out = sanitizeMenu({ cats: [
  { id: 'c1', name: 'Entrées', course: 1 }, { id: 'c2', name: 'Boissons', course: 0 },
  { id: 'c3', name: 'Plats' }, { id: 'c4', name: 'X', course: 7 }, { id: 'c5', name: 'Y', course: '2' },
], items: [] });
const by = Object.fromEntries(out.cats.map((c) => [c.id, c]));
ok(by.c1.course === 1, 'course 1 passes');
ok(by.c2.course === 0, 'course 0 (sans service) passes');
ok(!('course' in by.c3), 'no course stays absent (the till guesses)');
ok(!('course' in by.c4) && !('course' in by.c5), 'out of range or non-integer is dropped');

console.log(`✓ course menu dashboard: ${n} checks`);
