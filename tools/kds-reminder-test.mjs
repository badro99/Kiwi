/* Écran cuisine › rappel des bons non pris (assets/kds-reminder.js).
 *   · track() date chaque bon à sa première apparition et oublie ceux qui
 *     sont partis (pris, servis, annulés) ;
 *   · overdue() ne sonne qu'après 30 s sans geste, puis pas plus d'une fois
 *     toutes les 30 s ;
 *   · FR, EN et AR portent les mêmes clés, sans tiret long ;
 *   · les deux cloches sont les icônes Material vendues, copiées telles
 *     quelles ;
 *   · kiwi-cuisine.html expose KiwiKdsState (pas KiwiKdsBoard, qui est la
 *     vue 2027) et charge le module en defer ;
 *   · le module n'envoie rien et ne garde que son interrupteur. */
import cuisineSource from './cuisine-test-source.cjs';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const { overdue, track, T, ICON, EVERY } = require('../assets/kds-reminder.js');
const src = fs.readFileSync(path.join(root, 'assets/kds-reminder.js'), 'utf8');
let n = 0;
const ok = (c, m) => { assert.ok(c, m); n++; console.log('  ✓ ' + m); };

const t0 = 1_000_000;
let seen = track([{ id: 'a' }, { id: 'b' }], {}, t0);
ok(seen.a === t0 && seen.b === t0, 'a ticket is dated the first time the board shows it');
seen = track([{ id: 'a' }, { id: 'c' }], seen, t0 + 10_000);
ok(seen.a === t0 && seen.c === t0 + 10_000 && !('b' in seen), 'a ticket keeps its first date; one that left the board is forgotten');
ok(EVERY === 30000, 'the reminder period is 30 s');
ok(overdue([{ id: 'a' }], seen, t0 + 29_999, 0).length === 0, 'under 30 s untouched: silent');
ok(overdue([{ id: 'a' }, { id: 'c' }], seen, t0 + 30_000, 0).join() === 'a', 'from 30 s untouched: that ticket is overdue, the younger one is not');
ok(overdue([{ id: 'a' }], seen, t0 + 45_000, t0 + 30_000).length === 0, 'once it rang, it waits 30 s before ringing again');
ok(overdue([{ id: 'a' }], seen, t0 + 60_000, t0 + 30_000).join() === 'a', '30 s later it rings again while the ticket is still untouched');
ok(overdue([], seen, t0 + 90_000, 0).length === 0 && overdue([{ id: 'zz' }], seen, t0 + 90_000, 0).length === 0, 'no untaken ticket, or one not yet tracked: silent');

ok(['fr', 'en', 'ar'].every((l) => Object.keys(T[l]).join() === Object.keys(T.fr).join()) && !JSON.stringify(T).includes('—') && !src.includes('—'), 'FR, EN and AR carry the same keys; no em dash');
const d = (name) => /\sd="([^"]+)"/.exec(fs.readFileSync(path.join(root, 'assets/icons/material', name + '.svg'), 'utf8'))[1];
ok(ICON.on === d('notifications_active') && ICON.off === d('notifications_off'), 'the bell icons are the vendored Material paths, unedited');
ok(!/fetch\(|XMLHttpRequest|sendBeacon/.test(src) && (src.match(/localStorage\.setItem/g) || []).length === 1 && (src.match(/\bset\(/g) || []).length === 1 && /set\(KEY,/.test(src), 'no network call; the only thing written is the reminder switch');

const page = cuisineSource();
ok(/<script src="assets\/kds-reminder\.js\?v=\d+" defer><\/script>/.test(page), 'the kitchen page loads the module, deferred');
ok(/window\.KiwiKdsState = \{ untouched: function \(\) \{ return group\('new'\)/.test(page) && !/window\.KiwiKdsBoard = /.test(page), 'the page exposes its untaken tickets as KiwiKdsState and leaves KiwiKdsBoard (the 2027 view) alone');
console.log(`kds-reminder: ${n} passed`);
