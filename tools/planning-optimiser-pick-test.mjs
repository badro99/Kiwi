#!/usr/bin/env node
/* Équipe › Planning › « Optimiser » : la feuille de revue s'appliquait en bloc
 * (note Fable du 30 nov. 2026, « tout ou rien »). Chaque proposition porte une
 * case cochée ; « Appliquer » ne pose que les lignes cochées, sur le planning
 * tel qu'il est au moment du geste, sans toucher aux autres jours. Le vrai
 * module (assets/planning/optimiser.js), des aides injectées minimales. */
import assert from 'node:assert/strict';

const ASSIGN = [
  { memberId: 'm1', day: '2026-12-01', start: '09:00', end: '17:00' },
  { memberId: 'm2', day: '2026-12-02', start: '10:00', end: '14:00' },
  { memberId: 'm1', day: '2026-12-03', start: '12:00', end: '20:00' },
];
globalThis.window = { KiwiPlanningCore: { optimize: () => ({ assignments: ASSIGN, unresolved: [], shifts: { everyone: 'would be overwritten' } }) } };
const { createOptimiser } = await import('../assets/planning/optimiser.js');

let checks = 0;
const ok = (cond, msg) => { assert.ok(cond, msg); checks++; };
function run(ticked) {
  const handlers = {}; let body = '', saved = 0, closed = 0;
  window.__kiwiTeamV2 = { shiftsByVenue: { k: { m3: { '2026-12-01': { start: '08:00', end: '12:00' } } } } };
  createOptimiser({
    esc: (s) => String(s), handlers, memberFullName: (m) => m.id, render() {}, saveCustomTeams() { saved++; }, toast() {},
    modal: (o) => { body = o.body; return { el: { addEventListener() {}, querySelectorAll: () => ticked.map((i) => ({ getAttribute: () => String(i) })) }, close() { closed++; } }; },
    planningContext: () => ({ period: { days: ['2026-12-01', '2026-12-02', '2026-12-03'] }, planning: {}, shifts: {}, members: [{ id: 'm1' }, { id: 'm2' }], key: 'k' }),
    planningCopy: () => ({}), planningHolidaysByDay: () => ({}), planningHoursKey: () => 'h',
    t: () => ({ cancel: 'Annuler' }), trLang: () => 'fr',
  });
  handlers['kt-plan-optimize']();
  handlers['kt-plan-optimize-confirm']();
  return { body, saved, closed, shifts: window.__kiwiTeamV2.shiftsByVenue.k };
}

const all = run([0, 1, 2]);
ok((all.body.match(/data-kt-opt-pick="\d" checked/g) || []).length === 3, 'every proposal starts ticked');
ok(all.shifts.m1['2026-12-01'].start === '09:00' && all.shifts.m2['2026-12-02'].end === '14:00' && all.shifts.m1['2026-12-03'].start === '12:00', 'all ticked: every proposal lands');
ok(all.shifts.m3['2026-12-01'].start === '08:00' && !('everyone' in all.shifts), 'the planning is added to, never replaced by the draft');
ok(all.shifts.m1['2026-12-01'].generated === true, 'a proposal stays marked as generated');

const some = run([1]);
ok(!some.shifts.m1 && some.shifts.m2['2026-12-02'].start === '10:00', 'only the ticked line is written');
ok(some.saved === 1, 'saved once');

const none = run([]);
ok(none.saved === 0 && none.closed === 1 && Object.keys(none.shifts).join() === 'm3', 'nothing ticked: the sheet closes, nothing written');

/* Note Fable du 30 nov. (re-notation) : l'en-tête « 3 services proposés » ne
   suivait pas les cases, et « Appliquer » restait actif sans rien de coché. */
function sheet() {
  const handlers = {}, listeners = {}, ticked = new Set([0, 1, 2]);
  const strong = { textContent: '' }, apply = { disabled: false, attrs: {}, setAttribute(k, v) { this.attrs[k] = v; } };
  window.__kiwiTeamV2 = { shiftsByVenue: { k: {} } };
  createOptimiser({
    esc: (s) => String(s), handlers, memberFullName: (m) => m.id, render() {}, saveCustomTeams() {}, toast() {},
    modal: () => ({ el: {
      addEventListener(type, fn) { (listeners[type] ||= []).push(fn); },
      querySelectorAll: () => [...ticked].map((i) => ({ getAttribute: () => String(i) })),
      querySelector: (q) => (q.includes('kt-opt-summary') ? strong : q.includes('kt-plan-optimize-confirm') ? apply : null),
    }, close() {} }),
    planningContext: () => ({ period: { days: ['2026-12-01', '2026-12-02', '2026-12-03'] }, planning: {}, shifts: {}, members: [{ id: 'm1' }, { id: 'm2' }], key: 'k' }),
    planningCopy: () => ({}), planningHolidaysByDay: () => ({}), planningHoursKey: () => 'h',
    t: () => ({ cancel: 'Annuler' }), trLang: () => 'fr',
  });
  handlers['kt-plan-optimize']();
  const tick = (i, on) => { on ? ticked.add(i) : ticked.delete(i); (listeners.change || []).forEach((fn) => fn({ target: {} })); };
  return { strong, apply, tick };
}
const live = sheet();
live.tick(2, false);
ok(live.strong.textContent === '2 services proposés', 'unticking one: the header follows (« ' + live.strong.textContent + ' »)');
ok(live.apply.disabled === false, 'something still ticked: Apply stays on');
live.tick(0, false);
ok(live.strong.textContent === '1 service proposé', 'singular when one is left');
live.tick(1, false);
ok(live.strong.textContent === '0 service proposé' && live.apply.disabled === true && live.apply.attrs['aria-disabled'] === 'true', 'nothing ticked: Apply is off, and says so to a screen reader');
live.tick(1, true);
ok(live.apply.disabled === false && live.apply.attrs['aria-disabled'] === 'false', 'ticking again turns Apply back on');

console.log(`✓ planning-optimiser-pick · ${checks} checks`);
