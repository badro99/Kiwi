/* Course menu (God mode › courseMenu, off by default), dashboard side: the
 * Menu category carries `course` (1 entrées, 2 plats, 3 desserts, 0 sans
 * service), chosen beside its kitchen station, kept through the multi-device
 * merge and through the /api/menu allowlist the till and the waiter app read. */
import assert from 'node:assert/strict';
import fs from 'node:fs';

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
ok(/if \(v >= 0 && v <= 3\) c\.course = v; else delete c\.course;/.test(catalog), 'Automatique deletes cat.course, others save a number');
ok(/\$\{courseRow\(current\)\}/.test(catalog), 'the row is drawn under the stations');
ok(/dispatchEvent\(new CustomEvent\('kiwi-feature-nodes'\)\)/.test(catalog), 'the modal asks merchant-config to apply its feature node');
for (const key of ['crsLbl', 'crsAuto', 'crs0', 'crs1', 'crs2', 'crs3', 'crsHint']) {
  ok(new RegExp(key + ": \\{ fr: '[^']+', en: '[^']+', ar: '[^']+' \\}").test(catalog), key + ' has FR, EN and AR');
}
ok(catalog.includes("Au premier envoi, la cuisine reçoit les entrées. Les plats et les desserts attendent que le serveur ou le chef les réclame."), 'hint copy');
ok(!/—/.test(catalog.match(/crsLbl[\s\S]*?crsHint[^\n]*/)[0]), 'no em dash in the new copy');

// 3. merchant-config shows the node only when God mode turns the switch on.
ok(/if \(key === 'courseMenu'\) return !\(cfg\.features && cfg\.features\.courseMenu === true\);/.test(config), 'courseMenu is opt-in (off by default)');
ok(/addEventListener\('kiwi-feature-nodes', function \(\) \{ applyFeatures\(\); \}\)/.test(config), 'late modal nodes get applied on request');

// 4. The merge between devices keeps it, like the station.
ok(/const mkCat = \(c\) => \(\{[^\n]*\.\.\.\(Number\.isInteger\(c\.course\) \? \{ course: c\.course \} : \{\}\)/.test(state), 'mkCat keeps course');
ok(/if \(!\('course' in byId\[c\.id\]\) && Number\.isInteger\(c\.course\)\) byId\[c\.id\]\.course = c\.course;/.test(state), 'the other device fills a missing course');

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
