#!/usr/bin/env node
/* Équipe › Planning › « Optimiser » (assets/planning/optimiser.js) : la feuille
 * de revue listait chaque créneau avec sa date ISO (« 2026-12-01 ») ; note Fable
 * du 30 nov. 2026. Tenu ici : la date se lit comme une date, dans la langue du
 * tableau de bord, et le jour de la semaine est le bon (pas de décalage de
 * fuseau). Le vrai module, des aides injectées minimales. */
import assert from 'node:assert/strict';
import PayRule from '../assets/team/pay-rule.js';

globalThis.window = { KiwiPlanningCore: { optimize: () => ({ assignments: [
  { memberId: 'm1', day: '2026-12-01', start: '09:00', end: '17:00' },
  { memberId: 'm1', day: '2026-12-06', start: '10:00', end: '14:00' },
], unresolved: [], shifts: {} }) } };
const { createOptimiser } = await import('../assets/planning/optimiser.js');

let checks = 0;
const ok = (cond, msg) => { assert.ok(cond, msg); checks++; };
function sheet(lang) {
  const handlers = {};
  let body = '';
  createOptimiser({
    esc: (s) => String(s), handlers, memberFullName: () => 'Lina TEST', payAt: PayRule.payAt, render() {}, saveCustomTeams() {}, toast() {},
    modal: (o) => { body = o.body; return { el: { addEventListener() {}, querySelector: () => null, querySelectorAll: () => [] }, close() {} }; },
    planningContext: () => ({ period: { days: ['2026-12-01', '2026-12-06'] }, planning: {}, shifts: {}, members: [{ id: 'm1' }], key: 'k' }),
    planningCopy: () => ({}), planningHolidaysByDay: () => ({}), planningHoursKey: () => 'h',
    t: () => ({ cancel: 'Annuler' }), trLang: () => lang,
  });
  handlers['kt-plan-optimize']();
  /* What a reader sees: the ISO day stays only as a data-* key on the day section. */
  return body.replace(/<[^>]*>/g, ' ');
}

const fr = sheet('fr');
ok(!/2026-12-0[16]/.test(fr), 'fr: no ISO date in the review sheet');
ok(/mar\.? 1 déc/.test(fr), 'fr: Tuesday 1 December reads « mar. 1 déc. »');
ok(/dim\.? 6 déc/.test(fr), 'fr: Sunday 6 December reads « dim. 6 déc. »');
const en = sheet('en');
ok(/Tue,? 1 Dec/.test(en) && !/2026-12-01/.test(en), 'en: « Tue 1 Dec »');
const ar = sheet('ar');
ok(!/2026-12-01/.test(ar) && /1/.test(ar) && !/[٠-٩]/.test(ar), 'ar: a date in Latin digits, like the rest of the dashboard');
console.log(`✓ planning-optimiser-dates · ${checks} checks`);
