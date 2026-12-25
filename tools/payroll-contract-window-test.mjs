#!/usr/bin/env node
/* payroll-contract-window-test · a contract that starts or ends inside the
 * pay period is paid for its own days only (scorecard 664).
 *
 * Before: « À payer · période » prorated every monthly salary by the share of
 * the month the period covers, whatever the contract dates said: someone hired
 * on Thursday was paid the whole week, someone whose CDD ended on Tuesday too.
 * Now payrollFigures counts, per person, the period days inside
 * [startDate, endDate] (Équipe › Date de début / de fin). The hours their
 * salary covers shrink the same way, so hours past that are paid at the rate.
 * Staff without dates keep exactly the figures they had (one rounding).
 *
 * Runs the real payrollFigures / hourlyPayFor of assets/team.js through the
 * payroll harness. */
import assert from 'node:assert/strict';
import { clients } from './payroll-harness.mjs';

let checks = 0;
const ok = (yes, msg) => { assert.ok(yes, msg); checks++; };
const c = clients();
const WEEK = ['2026-10-05', '2026-10-06', '2026-10-07', '2026-10-08', '2026-10-09', '2026-10-10', '2026-10-11'];
const P = { days: WEEK };
c.setHours({});

const due = (m) => c.team.payrollFigures([m], 'x', P).baseDue;
ok(due({ id: 'a', baseSalary: 3100 }) === 700, 'no contract dates: 7/31 of 3 100 = 700, as before');
ok(due({ id: 'b', baseSalary: 3100, startDate: '2026-10-08' }) === 400, 'hired on Thursday 8: four days, 400, not the whole week');
ok(due({ id: 'c', baseSalary: 3100, startDate: '2026-01-01', endDate: '2026-10-06' }) === 200, 'CDD ending Tuesday 6: two days, 200');
ok(due({ id: 'd', baseSalary: 3100, startDate: '2026-10-12' }) === 0, 'a contract that starts after the period owes nothing for it');
ok(due({ id: 'e', baseSalary: 3100, endDate: '2026-10-04' }) === 0, 'nor one that ended before it');
ok(due({ id: 'f', baseSalary: 3100, startDate: '2026-10-05', endDate: '2026-10-11' }) === 700, 'dates that cover the whole period change nothing');

{
  const team = [{ id: 'a', baseSalary: 3100 }, { id: 'b', baseSalary: 3100, startDate: '2026-10-08' }, { id: 'c', baseSalary: 3100, endDate: '2026-10-06' }];
  const f = c.team.payrollFigures(team, 'x', P);
  ok(f.baseDue === 1300, 'the team total adds each person\'s own days: 700 + 400 + 200 = 1 300 (got ' + f.baseDue + ')');
  ok(f.baseMass === 9300 && f.salaried === 3, 'the monthly mass stays the contracts\' monthly sum');
}
{
  /* Same figures as before for a team without dates, to the centime (one rounding of the sum). */
  const team = [{ id: 'a', baseSalary: 3000.1 }, { id: 'b', baseSalary: 2000.2 }, { id: 'c', baseSalary: 1000.3 }];
  const f = c.team.payrollFigures(team, 'x', P);
  ok(f.baseDue === Math.round(600060 * (7 / 31)) / 100, 'without dates the total is rounded once, exactly as before: ' + f.baseDue);
}
{
  /* Salary + rate, hired Thursday: the salary covers 4 days of the 44 h week, not 7. */
  c.setHours({ g: { '2026-10-08': 8, '2026-10-09': 8, '2026-10-10': 8, '2026-10-11': 6 } });
  const m = { id: 'g', baseSalary: 3100, hourlyRate: 50, contractHours: 44, startDate: '2026-10-08' };
  const f = c.team.payrollFigures([m], 'x', P);
  const covered = 44 * 4 / 7, expected = Math.round((30 - covered) * 50 * 100) / 100;
  ok(Math.abs(f.variablePay - expected) < 0.011, `30 h worked in 4 contract days: ${(30 - covered).toFixed(2)} h past the contract are paid at the rate (${f.variablePay} ≈ ${expected})`);
  const before = c.team.payrollFigures([{ ...m, startDate: '' }], 'x', P);
  ok(before.variablePay === 0, 'without the start date the same hours fit in a full week of contract (control)');
  /* The person's own line on Heures travaillées (and in the exported file) is that same figure. It used to spread the
   * contract over the whole week, whatever its dates, and showed 0 here (25 Dec 2026). */
  const row = { '2026-10-08': 8, '2026-10-09': 8, '2026-10-10': 8, '2026-10-11': 6 };
  ok(c.team.hourlyPayFor(m, 30, P.days, row) === f.variablePay, `hired on Thursday: the line says what the total says (${c.team.hourlyPayFor(m, 30, P.days, row)} = ${f.variablePay})`);
  ok(c.team.hourlyPayFor(m, 30, P.days) === f.variablePay, 'the same without the hours day by day');
  const ends = { ...m, startDate: '', endDate: '2026-10-06' }, early = { '2026-10-05': 10, '2026-10-06': 10 };
  c.setHours({ g: early });
  ok(c.team.payrollFigures([ends], 'x', P).variablePay > 0 && c.team.hourlyPayFor(ends, 20, P.days, early) === c.team.payrollFigures([ends], 'x', P).variablePay, 'a contract that ends on Tuesday: the same');
  let s = 11; const rnd = () => (s = (s * 1103515245 + 12345) % 2147483648) / 2147483648, day = () => P.days[Math.floor(rnd() * 7)];
  let wrong = 0;
  for (let i = 0; i < 400; i++) {
    const who = { id: 'r', baseSalary: rnd() < 0.8 ? 3100 : 0, hourlyRate: Math.round(rnd() * 9000) / 100, contractHours: rnd() < 0.5 ? Math.ceil(rnd() * 44) : 0,
      ...(rnd() < 0.5 ? { startDate: day() } : {}), ...(rnd() < 0.4 ? { endDate: day() } : {}), ...(rnd() < 0.3 ? { lastDay: day() } : {}) };
    const hours = Object.fromEntries(P.days.filter(() => rnd() < 0.7).map((d) => [d, Math.round(rnd() * 720) / 60]));
    c.setHours({ r: hours });
    const total = P.days.reduce((sum, d) => sum + (who.lastDay && d > who.lastDay ? 0 : hours[d] || 0), 0);
    if (c.team.hourlyPayFor(who, total, P.days, hours) !== c.team.payrollFigures([who], 'x', P).variablePay) wrong++;
  }
  ok(wrong === 0, '400 people with and without dates: the line is always the total, to the centime (' + wrong + ' wrong)');
  c.setHours({});
}
console.log('✓ payroll contract window: ' + checks + ' checks');
