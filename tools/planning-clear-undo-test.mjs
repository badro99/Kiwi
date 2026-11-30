#!/usr/bin/env node
/* Planning › « Vider la période » puis « Annuler » (assets/planning/clear-undo.js).
 *
 * Vider une période se rattrape pendant dix secondes. L'audit GPT du 30 nov.
 * 2026 : le rattrapage remettait les services dans l'équipe COURANTE sous
 * l'ancienne clé ; changer de compte ou d'établissement avant de toucher
 * « Annuler » écrivait le planning d'un commerce dans un autre. Ici :
 *   · vider retire exactement les services de la période, rien d'autre ;
 *   · annuler les remet, sans écraser un service tapé depuis ;
 *   · autre compte, autre établissement, ou équipe rechargée : refusé, et
 *     rien n'est écrit nulle part. */
import assert from 'node:assert/strict';
import { clearPeriod, scopeOf, restoreCleared, refusedText } from '../assets/planning/clear-undo.js';

let n = 0;
const ok = (label, fn) => { fn(); n++; console.log('  ✓ ' + label); };
console.log('■ Planning · vider puis annuler (tools/planning-clear-undo-test.mjs)');

const fresh = () => ({ shiftsByVenue: { restaurant: {
  m1: { '2026-11-30': '09:00-17:00', '2026-12-01': '09:00-17:00', '2026-12-09': '10:00-18:00' },
  m2: { '2026-12-02': '12:00-20:00' },
} } });
const DAYS = ['2026-11-30', '2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05', '2026-12-06'];
const where = (root, account = 'acc-a', venueId = 'amira-cafe') => ({ account, root, venueKey: 'restaurant', venueId });

ok('clearing removes the period, and only the period', () => {
  const root = fresh();
  const removed = clearPeriod(root.shiftsByVenue.restaurant, DAYS);
  assert.equal(removed.length, 3);
  assert.deepEqual(root.shiftsByVenue.restaurant, { m1: { '2026-12-09': '10:00-18:00' }, m2: {} });
});

ok('undo puts the shifts back, never over a shift typed since', () => {
  const root = fresh();
  const scope = scopeOf(where(root));
  const removed = clearPeriod(root.shiftsByVenue.restaurant, DAYS);
  root.shiftsByVenue.restaurant.m1['2026-12-01'] = '14:00-22:00';
  const r = restoreCleared({ removed, scope, now: scopeOf(where(root)), shiftsOf: () => root.shiftsByVenue.restaurant });
  assert.deepEqual(r, { restored: 2, refused: false });
  assert.equal(root.shiftsByVenue.restaurant.m1['2026-11-30'], '09:00-17:00');
  assert.equal(root.shiftsByVenue.restaurant.m1['2026-12-01'], '14:00-22:00', 'the shift typed since wins');
  assert.equal(root.shiftsByVenue.restaurant.m2['2026-12-02'], '12:00-20:00');
});

for (const [label, change] of [
  ['another account', (root) => where(root, 'acc-b')],
  ['another establishment of the same kind', (root) => where(root, 'acc-a', 'amira-boutique')],
  ['a team reloaded under the same names', () => where(fresh())],
]) {
  ok(`switching to ${label} before « Annuler »: refused, nothing written anywhere`, () => {
    const root = fresh();
    const scope = scopeOf(where(root));
    const removed = clearPeriod(root.shiftsByVenue.restaurant, DAYS);
    const now = change(root);
    const before = JSON.stringify(now.root);
    let asked = 0;
    const r = restoreCleared({ removed, scope, now: scopeOf(now), shiftsOf: () => { asked++; return now.root.shiftsByVenue.restaurant; } });
    assert.deepEqual(r, { restored: 0, refused: true });
    assert.equal(asked, 0, 'the current team is not even read');
    assert.equal(JSON.stringify(now.root), before);
  });
}

ok('the demo (no account) still undoes in its own team', () => {
  const root = fresh();
  const scope = scopeOf(where(root, ''));
  const removed = clearPeriod(root.shiftsByVenue.restaurant, DAYS);
  assert.equal(restoreCleared({ removed, scope, now: scopeOf(where(root, '')), shiftsOf: () => root.shiftsByVenue.restaurant }).restored, 3);
});

/* The refusal is said in the screen's language, from this module, never as copy typed in team-hours.js (dynamic-i18n). */
for (const [lang, re] of [['fr', /rien n’a été remis/], ['en', /nothing was put back/], ['ar', /لم يُسترجع/]]) {
  assert.match(refusedText(lang), re, lang); n++;
}
assert.equal(refusedText('xx'), refusedText('fr'), 'an unknown language falls back to French'); n++;
assert.ok(!/—/.test(['fr', 'en', 'ar'].map(refusedText).join(' ')), 'no em dash'); n++;

console.log(`✓ planning-clear-undo · ${n} checks`);
