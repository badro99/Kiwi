#!/usr/bin/env node
/* A week with a raise in the middle, and somebody who left in it, on the real screens (25 Dec 2026).
 *
 * The real team, pay and planning files (payroll-harness.mjs › dashboard) on Thursday 1 October 2026: the week shown
 * runs from Monday 28 September to Sunday 4 October, and the pay of three people changes on the 1st. The hours grid,
 * the planning costs, the CSV export, its import and the suggested schedule must each pay a day with the pay of its
 * month, and agree with the pay rule to the centime. The clicks: salary-history-browser-test, team-leaving-browser-test. */
import assert from 'node:assert/strict';
import { dashboard } from './payroll-harness.mjs';

let passed = 0, failed = 0;
const ok = (label, fn) => { try { fn(); passed++; console.log('  ✓ ' + label); } catch (e) { failed++; console.log(`  ✗ ${label}\n      ${String(e && e.message).split('\n').slice(0, 14).join('\n      ')}`); } };
console.log('■ Une paie qui change en pleine semaine, sur les vrais écrans (tools/salary-history-screens-test.mjs)');

const DAYS = ['2026-09-28', '2026-09-29', '2026-09-30', '2026-10-01', '2026-10-02', '2026-10-03', '2026-10-04'];
const fill = (days, v) => Object.fromEntries(days.map((d) => [d, v]));
const before = (pay) => [{ before: '2026-10', baseSalary: 0, hourlyRate: 0, contractHours: 0, ...pay }];
function week(lang = 'fr') {
  const p = dashboard(lang, '2026-10-01T12:00:00Z'), { core, key, state, context } = p;
  assert.deepEqual([...core.buildPeriod('week').days], DAYS, 'the bench shows the week of the change');
  state.byVenue[key] = [
    { id: 'aya', firstName: 'Aya', hourlyRate: 30, payHistory: before({ hourlyRate: 20 }) },                                  // 3 × 8 × 20 + 4 × 8 × 30 = 1 440
    { id: 'badr', firstName: 'Badr', hourlyRate: 25, payHistory: before({ baseSalary: 3100, hourlyRate: 20, contractHours: 35 }) },   // (30 − 15) × 20 + 40 × 25 = 1 300
    { id: 'dina', firstName: 'Dina', baseSalary: 3000 },
  ];
  state.formerByVenue = { [key]: [{ id: 'chama', firstName: 'Chama', hourlyRate: 10, lastDay: '2026-09-30', at: 1 }] };       // 3 × 8 × 10 = 240
  state.hoursByVenue[key] = { aya: fill(DAYS, 8), badr: fill(DAYS, 10), chama: fill(DAYS, 8), dina: fill(DAYS, 8) };
  state.shiftsByVenue[key] = { aya: fill(DAYS, { start: '08:00', end: '16:00' }), badr: fill(DAYS, { start: '08:00', end: '18:00' }), dina: fill(DAYS, { start: '08:00', end: '16:00' }) };
  const cells = (html, cls) => [...html.matchAll(new RegExp('<td class="' + cls + ' mono"[^>]*>([\\s\\S]*?)</td>', 'g'))].map((m) => m[1].replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim());
  const paid = core.paidMembers(key);
  const files = [];
  Object.assign(context, { Blob: class { constructor(parts) { files.push(parts.join('')); } }, URL: { createObjectURL: () => 'blob:x', revokeObjectURL() {} } });
  context.document.body.appendChild = () => {};
  const make = context.document.createElement; context.document.createElement = (tag) => Object.assign(make(tag), { click() {}, remove() {} });
  return { ...p, paid, files,
    grid: () => { const html = core.hours.renderHoursPane(core.t(), p.venue, key, paid); return { rows: cells(html, 'kt-h-pay'), foot: cells(html, 'kt-h-foot-tot').at(-1) }; },
    plan: () => { const html = core.hours.renderPayrollBody(core.t(), p.venue, key, core.getMembers(key)); return { rows: cells(html, 'kt-h-pay'), foot: cells(html, 'kt-h-foot-tot').at(-1) }; },
    csv() { core.handlers['kt-export-csv'](); return files.at(-1).replace(/^\uFEFF/, '').split('\r\n').map((l) => l.split(';').map((c) => c.replace(/^"|"$/g, ''))); } };
}

ok('la grille des heures paie chaque jour avec la paie de son mois, et garde la ligne de qui est parti', () => {
  const s = week(), g = s.grid();
  assert.deepEqual(Array.from(s.paid, (m) => m.id), ['aya', 'badr', 'dina', 'chama']);
  assert.deepEqual(g.rows, ['1 440 MAD', '1 300 MAD', '·', '240 MAD']);
  assert.match(g.foot, /^2 980 MAD/);
});
ok('le coût du planning suit la même règle, sans la personne partie', () => {
  const p = week().plan();
  assert.deepEqual(p.rows, ['1 440 MAD', '1 300 MAD', '·']);
  assert.match(p.foot, /^2 740 MAD/);
});
ok('l’export : le taux de chaque jour, et une colonne des coûts dont la somme est le total de la grille', () => {
  const [head, ...rows] = week().csv(), of = (id) => rows.filter((r) => r[2] === id);
  assert.equal(head[8], 'Coût heures MAD');
  assert.deepEqual(of('aya').map((r) => r[7]), ['20.00', '20.00', '20.00', '30.00', '30.00', '30.00', '30.00']);
  assert.deepEqual(of('chama').map((r) => r[5]), DAYS.slice(0, 3), 'aucune ligne après son dernier jour');
  assert.equal(of('badr').at(-1)[5], 'Total période (contrat 44 h / semaine)');
  assert.deepEqual(of('badr').map((r) => r[8]), ['', '', '', '', '', '', '', '1300.00'], 'un salaire et un taux dans la période : le coût est sur la ligne du total, et nulle part ailleurs');
  assert.equal(rows.reduce((sum, r) => sum + Math.round(100 * (+r[8] || 0)), 0), 298000);
});
ok('la semaine proposée est chiffrée au taux de chaque jour', () => {
  const s = week(), { core, state, key, context } = s, P = context.KiwiPlanningCore, planned = P.optimize, total = { textContent: '' };
  state.byVenue[key] = [state.byVenue[key][0]]; state.shiftsByVenue[key] = {};
  const day = (day) => ({ memberId: 'aya', day, start: '08:00', end: '16:00' });
  P.optimize = () => ({ assignments: [day('2026-09-30'), day('2026-10-01')], unresolved: [], shifts: {} });
  core.handlers['kt-plan-optimize'](); P.optimize = planned;
  const sheet = context.__kiwiPlanningOptimize;
  assert.ok(sheet && sheet.mdl.el, 'the sheet opened');
  sheet.mdl.el.querySelector = (sel) => (sel === '[data-kt-opt-total]' ? total : null);
  core.handlers['kt-plan-optimize-confirm']();   // redessine la feuille, puis pose les deux services
  assert.match(total.textContent, /\b400\b.*MAD/, total.textContent);   // 8 × 20 + 8 × 30
});
ok('un service posé après son dernier jour ne couvre plus une réservation', () => {
  const { state, key, context } = week(), at = (day, h) => Date.parse(`${day}T${h}:00:00`), cover = (day) => { const c = context.KiwiTeam.bookingCoverage(at(day, '12'), at(day, '13')); return [c.configured, Array.from(c.members, (m) => m.id)]; };
  Object.assign(state.byVenue[key][0], { function: 'Serveur', lastDay: '2026-10-02' });
  assert.deepEqual(cover('2026-10-02'), [true, ['aya']], 'le dernier jour lui-même');
  assert.deepEqual(cover('2026-10-03'), [true, []], 'les autres ont un planning ce jour-là, mais personne en salle');
  state.shiftsByVenue[key] = { aya: state.shiftsByVenue[key].aya };
  assert.deepEqual(cover('2026-10-03'), [false, []]);
});
ok('toute l’équipe est partie : ses semaines et ses relevés restent à un clic, et le planning vide propose d’ajouter quelqu’un', () => {
  const p = week(), { core, key, state, venue, context } = p, T = core.t();
  const more = context.Kiwi.pageMore; context.Kiwi.pageMore = (html) => `<more>${html}</more>`;
  const see = (tab, move) => {
    core.handlers['kt-paytab'](null, tab); if (move) core.handlers['kt-period-nav'](null, move);
    const here = core.getMembers(key), body = core.hours.renderPayrollBody(T, venue, key, here), head = core.hours.payrollHead(T, 'full', core.paidMembers(key).length, here.length);
    const has = (s) => body.includes(s), acts = [...head.matchAll(/data-action="([^"]+)"/g)].map((m) => m[1]);
    return { tabs: has('data-action="kt-paytab"'), moves: has('data-action="kt-period-nav"'), add: has(T.payEmptyH), rows: [...body.matchAll(/<tr[^>]*>\s*<td class="kt-h-member/g)].length, acts };
  };
  state.byVenue[key] = [];
  assert.deepEqual(see('planning'), { tabs: true, moves: true, add: true, rows: 0, acts: ['payslip-pdf'] }, 'la semaine de son départ, le planning');
  assert.deepEqual(see('hours'), { tabs: true, moves: true, add: false, rows: 1, acts: ['payslip-pdf', 'generate-payslips', 'kt-quick-entry', 'kt-import-csv', 'kt-export-csv', 'kt-validate-period'] }, 'ses heures');
  assert.deepEqual(see('hours', 'next'), { tabs: true, moves: true, add: true, rows: 0, acts: [] }, 'la semaine d’après : de quoi revenir en arrière');
  assert.equal(see('hours', 'prev').rows, 1, 'et la semaine d’avant la montre encore');
  state.formerByVenue = { [key]: [] };
  assert.deepEqual(see('planning'), { tabs: false, moves: false, add: true, rows: 0, acts: [] }, 'un magasin qui n’a jamais eu personne : comme avant');
  context.Kiwi.pageMore = more;
});
ok('la fiche dit la monnaie une seule fois, en français, en anglais et en arabe', () => {
  for (const [lang, want] of [['fr', ['3 000 MAD / mois', '40 MAD / heure', '2 500 MAD / mois']], ['en', ['3,000 MAD / month', '40 MAD / hour', '2,500 MAD / month']], ['ar', ['3 000 درهم / شهر', '40 درهم / ساعة', '2 500 درهم / شهر']]]) {
    const { core, key, state, modals } = week(lang), text = (s) => s.replace(/<[^>]*>/g, ' ').replace(/[\s\u00a0\u202f]+/g, ' ');
    state.byVenue[key] = [{ id: 'eva', firstName: 'Eva', baseSalary: 3000, hourlyRate: 40, payHistory: before({ baseSalary: 2500 }) }];
    core.handlers['kt-view-profile'](null, 'eva');
    const body = text(modals.at(-1).body).replace(/(\d)[.,\s](?=\d{3}\b)/g, lang === 'en' ? '$1,' : '$1 ');
    want.forEach((w) => assert.ok(body.includes(w), `${lang}: « ${w} » manque dans « ${body.slice(-900)} »`));
    assert.doesNotMatch(body, /MAD MAD|MAD درهم/);
  }
});
console.log(`\nsalary-history-screens: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
