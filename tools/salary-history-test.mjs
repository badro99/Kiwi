#!/usr/bin/env node
/* A raise or a departure leaves the months already worked alone.
 *
 * Until 25 December 2026 a salary had no past: a raise in November raised October
 * too, and removing somebody took their pay out of every month they had worked.
 * Now the record keeps what applied before (`payHistory`), somebody who leaves
 * keeps a last day, and the team document keeps the people who left (`former`).
 *
 * One rule for the dashboard and the server: assets/team/pay-rule.js and
 * assets/team/former.js. First the rule on its own, then the pages on the real
 * database: Rapports › Marge, « Où est votre argent », Dépenses, Marge réelle. */
import assert from 'node:assert/strict';
import { clients, ROOT } from './payroll-harness.mjs';
import { payrollFigures } from '../functions/api/_payroll-rule.js';
import PayRule from '../assets/team/pay-rule.js';
import Former from '../assets/team/former.js';
import Engine from '../assets/charges-engine.js';
import Rules from '../assets/team/access-rules.js';

let passed = 0, failed = 0;
const ok = async (label, fn) => {
  try { await fn(); passed++; console.log('  ✓ ' + label); } catch (e) { failed++; console.log(`  ✗ ${label}\n      ${String(e && e.message).split('\n').slice(0, 8).join('\n      ')}`); }
};
console.log('■ Un salaire a un passé (tools/salary-history-test.mjs)');

const c = clients();
const list = (from, to) => { const out = []; for (let d = from; d <= to; d = Engine.days.addDays(d, 1)) out.push(d); return out; };
const month = (m) => Engine.days.monthDays(m + '-01');
/* The same people and hours through the dashboard and the server. */
function figures(members, days, hours = {}) {
  c.setHours(hours);
  const server = payrollFigures(members, hours, { days });
  assert.equal(JSON.stringify(c.team.payrollFigures(members, 'x', { days })), JSON.stringify(server), 'the dashboard and the server pay the same');
  return server;
}
const base = (m, days) => figures([m], days).baseDue;
const extra = (m, days, row) => figures([m], days, { [m.id]: row }).variablePay;
const YEAR = list('2026-01-01', '2026-12-31');
const pay = (baseSalary, hourlyRate = 0, contractHours = 0) => ({ baseSalary, hourlyRate, contractHours });
const amal = { id: 'amal', firstName: 'Amal', ...pay(4000) };
const given = (m, next, from) => ({ ...m, ...PayRule.setPay(m, next, from) });
const steps = (m) => m.payHistory.map((s) => [s.before, s.baseSalary]);

console.log('· la règle');
await ok('a raise from November leaves October alone', () => {
  const raised = given(amal, pay(5000), '2026-11');
  assert.equal(base(raised, month('2026-10')), 4000);
  assert.equal(base(raised, month('2026-11')), 5000);
  assert.equal(base(raised, YEAR), 10 * 4000 + 2 * 5000);
  assert.equal(raised.baseSalary, 5000, 'the record itself is the latest pay');
  assert.equal(PayRule.since(raised), '2026-11');
});
await ok('a raise can be dated from a past month or a coming one', () => {
  assert.equal(base(given(amal, pay(5000), '2026-08'), YEAR), 7 * 4000 + 5 * 5000);
  const coming = given(amal, pay(5000), '2027-02');
  assert.equal(base(coming, YEAR), 48000);
  assert.equal(base(coming, month('2027-02')), 5000);
});
await ok('« Depuis le début » corrects a typing mistake everywhere', () => {
  const fixed = given(given(amal, pay(5000), '2026-11'), pay(4500), '');
  assert.deepEqual(fixed.payHistory, []);
  assert.equal(base(fixed, YEAR), 12 * 4500);
  assert.equal(PayRule.since(fixed), '');
});
await ok('the first salary entered counts for every month, whatever month is sent', () => {
  const first = given({ id: 'n', ...pay(0) }, pay(3000), '2026-12');
  assert.deepEqual(first.payHistory, []);
  assert.equal(base(first, YEAR), 36000);
});
await ok('several changes: what applied before the chosen month stays, everything after is replaced', () => {
  const twice = given(given(amal, pay(4500), '2026-06'), pay(5000), '2026-10');
  assert.deepEqual(steps(twice), [['2026-06', 4000], ['2026-10', 4500]]);
  assert.equal(base(twice, YEAR), 5 * 4000 + 4 * 4500 + 3 * 5000);
  assert.deepEqual(steps(given(twice, pay(5200), '2026-08')), [['2026-06', 4000], ['2026-08', 4500]]);
  assert.deepEqual(steps(given(twice, pay(5200), '2026-06')), [['2026-06', 4000]]);
  assert.deepEqual(steps(given(twice, pay(5200), '2026-03')), [['2026-03', 4000]]);
});
await ok('the wrong month is corrected by moving it, earlier or later', () => {
  const raised = given(amal, pay(5000), '2026-10');
  assert.deepEqual(steps(given(raised, pay(5000), '2026-11')), [['2026-11', 4000]]);
  assert.deepEqual(steps(given(raised, pay(5000), '2026-08')), [['2026-08', 4000]]);
  assert.deepEqual(steps(given(raised, pay(5000), '2026-10')), [['2026-10', 4000]]);
});
await ok('back to the old salary from the same month: as if nothing had changed', () => {
  assert.deepEqual(given(given(amal, pay(5000), '2026-10'), pay(4000), '2026-10').payHistory, []);
});
await ok('no salary any more from March: the months before keep it', () => {
  const none = given(amal, pay(0), '2026-03');
  assert.equal(base(none, YEAR), 8000);
  assert.equal(figures([none], month('2026-04')).salaried, 0);
});

/* The week of Monday 28 September to Sunday 4 October 2026: 3 days, then 4. */
const WEEK = list('2026-09-28', '2026-10-04');
const row = { '2026-09-28': 12, '2026-09-29': 12, '2026-09-30': 12, '2026-10-01': 5, '2026-10-02': 5 };
await ok('a raise in the middle of a week never creates overtime', () => {
  const m = { id: 'e', ...pay(3000, 25, 44) }, raised = given(m, pay(6200, 25, 44), '2026-10');
  assert.equal(extra(m, WEEK, row), 50, '46 h for a contract of 44');
  assert.equal(extra(raised, WEEK, row), 50, 'the same two hours after a raise');
  assert.equal(base(raised, WEEK), 3 * 100 + 4 * 200, 'three days at 3 000 a month, four at 6 200');
});
await ok('two hourly rates in one week: the extra hours follow the hours worked at each', () => {
  const m = given({ id: 'e', ...pay(3000, 25, 44) }, pay(3000, 30, 44), '2026-10');
  assert.equal(extra(m, WEEK, row), 52.17, '2 h × (36 × 25 + 10 × 30) / 46');
});
await ok('paid by the hour: each day at its own rate', () => {
  assert.equal(extra(given({ id: 'h', ...pay(0, 20) }, pay(0, 25), '2026-10'), WEEK, row), 36 * 20 + 10 * 25);
});
await ok('from hourly to a monthly salary: the hours before stay paid, the ones after are in the salary', () => {
  const m = given({ id: 'h', ...pay(0, 20) }, pay(6200, 20, 44), '2026-10'), f = figures([m], WEEK, { h: row });
  assert.equal(f.variablePay, 720);
  assert.equal(f.baseDue, 800);
});
await ok('one row of the pay page is the same figure as the total', () => {
  const m = given({ id: 'e', ...pay(3000, 25, 44) }, pay(3000, 30, 44), '2026-10');
  assert.equal(c.team.hourlyPayFor(m, 46, WEEK, row), 52.17);
  assert.equal(c.team.hourlyPayFor(m, 220, month('2026-10'), { '2026-10-05': 220 }), extra(m, month('2026-10'), { '2026-10-05': 220 }));
});
await ok('any run of months is the sum of its months, and a month is the pay of that month', () => {
  let s = 5; const rnd = () => (s = (s * 1103515245 + 12345) % 2147483648) / 2147483648;
  const name = (i) => `${2025 + Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, '0')}`;
  for (let i = 0; i < 150; i++) {
    const start = Math.floor(rnd() * 12), months = Array.from({ length: 1 + Math.floor(rnd() * 12) }, (_, k) => name(start + k));
    const some = () => pay(rnd() < 0.75 ? Math.round(rnd() * 900000) / 100 : 0, rnd() < 0.5 ? Math.round(rnd() * 5000) / 100 : 0, rnd() < 0.3 ? 20 + Math.floor(rnd() * 24) : 0);
    let m = { id: 'r', ...some() };
    for (let k = Math.floor(rnd() * 4); k > 0; k--) m = given(m, some(), rnd() < 0.15 ? '' : name(Math.floor(rnd() * 26)));
    const days = months.flatMap(month), hours = {}; days.forEach((d) => { if (rnd() < 0.7) hours[d] = Math.round(rnd() * 1000) / 100; });
    const whole = figures([m], days, { r: hours });
    const each = months.map((mo) => {
      const own = figures([m], month(mo), { r: hours }), p = PayRule.payAt(m, mo);
      assert.deepEqual(own, figures([{ id: 'r', ...pay(p.baseSalary, p.hourlyRate, p.contractHours) }], month(mo), { r: hours }), mo);
      return own;
    });
    const cents = (f) => Math.round(f * 100), sum = (k) => each.reduce((t, f) => t + cents(f[k]), 0);
    assert.ok(Math.abs(cents(whole.baseDue) - sum('baseDue')) <= months.length, 'salaries');
    assert.equal(cents(whole.variablePay), sum('variablePay'), 'hours');
  }
});
await ok('a broken history never breaks the pay page: it is ignored', () => {
  for (const payHistory of [null, 'x', {}, [null, 3, {}, { before: 'soon', baseSalary: 9 }, { before: '2026-13', baseSalary: 9 }]]) {
    assert.equal(base({ ...amal, payHistory }, YEAR), 48000);
  }
});

console.log('· la fiche');
/* What the form saves: the record as built from its fields, then what the form does not show (access-rules.js › keepPast). */
const saved = (data, prev, fields = {}, opened = { payFrom: prev ? PayRule.since(prev) : undefined }) => Rules.keepPast(
  { id: 'amal', firstName: 'Amal', ...pay(prev ? prev.baseSalary : 0, prev ? prev.hourlyRate : 0, prev ? prev.contractHours : 0), ...fields }, data, { opened: { data: opened } }, prev, PayRule);
await ok('a new salary keeps the old one for the months before the chosen one', () => {
  assert.deepEqual(steps(saved({ payFrom: '2026-12' }, amal, pay(5000))), [['2026-12', 4000]]);
  assert.deepEqual(saved({ payFrom: '' }, amal, pay(5000)).payHistory, [], '« Depuis le début » is written, never left out: a missing history means an old app');
});
await ok('any other change of the record leaves the history exactly as it was, even absent', () => {
  assert.equal('payHistory' in saved({ payFrom: '2026-12' }, amal, { phone: '0600' }), false, 'an empty one, dated now, would win over a raise given on another device');
  const raised = given(amal, pay(5000), '2026-11');
  assert.deepEqual(saved({ payFrom: '2026-11' }, raised, { phone: '0600' }).payHistory, raised.payHistory);
  assert.deepEqual(saved({}, raised, { phone: '0600' }).payHistory, raised.payHistory, 'a form without the pay fields');
});
await ok('only the month changed: the raise moves', () => {
  assert.deepEqual(steps(saved({ payFrom: '2026-12' }, given(amal, pay(5000), '2026-11'))), [['2026-12', 4000]]);
  assert.deepEqual(saved({ payFrom: '' }, given(amal, pay(5000), '2026-11')).payHistory, []);
});
await ok('a raise given on another device while the form was open is not undone by a phone number', () => {
  const raised = given(amal, pay(5000), '2026-11');
  assert.deepEqual(saved({ payFrom: '' }, raised, { phone: '0600' }, { payFrom: '' }).payHistory, raised.payHistory, 'the form was opened before the raise');
  assert.deepEqual(steps(saved({ payFrom: '2026-12' }, raised, pay(6000), { payFrom: '' })), [['2026-11', 4000], ['2026-12', 5000]], 'a new raise starts from the pay they have now');
});
await ok('two changes in the same month: the second one replaces the first', () => {
  const raised = given(amal, pay(4500), '2026-12');
  assert.deepEqual(steps(saved({ payFrom: '2026-12' }, raised, pay(5000))), [['2026-12', 4000]]);
});
await ok('somebody new, or paid for the first time, has no past', () => {
  assert.deepEqual(saved({ payFrom: '2026-12' }, null, pay(3000)).payHistory, []);
  assert.deepEqual(saved({ payFrom: '2026-12' }, { id: 'amal' }, pay(3000)).payHistory, []);
});
await ok('a planned last day survives any change of the record', () => {
  assert.equal(saved({ payFrom: '' }, { ...amal, lastDay: '2026-12-31' }, { phone: '0600' }).lastDay, '2026-12-31');
  assert.equal('lastDay' in saved({ payFrom: '' }, amal, { phone: '0600' }), false);
});

console.log('· les départs');
await ok('a CDI with a last day is paid to that day, and not after', () => {
  const m = { id: 'k', contract: 'CDI', lastDay: '2026-06-15', ...pay(3000) };
  assert.equal(base(m, YEAR), 5 * 3000 + 1500);
  assert.equal(base(m, month('2026-07')), 0);
  assert.equal(base({ ...m, startDate: '2026-03-01' }, YEAR), 3 * 3000 + 1500);
  assert.equal(base({ ...m, contract: 'CDD', endDate: '2026-04-30' }, YEAR), 4 * 3000, 'the contract ended before');
});
await ok('hours after the last day are not paid, nor counted', () => {
  const m = { id: 'k', lastDay: '2026-10-01', ...pay(0, 20) }, f = figures([m], WEEK, { k: row });
  assert.equal(f.variablePay, 41 * 20);
  assert.equal(f.totalHours, 41);
});
await ok('the record of somebody who left keeps their pay, never a code or a phone number', () => {
  const m = { ...given(amal, pay(5000), '2026-11'), lastName: 'Test', phone: '06', address: 'x', cin: 'y', email: 'a@b.c', pinCode: 'z', password: 'z', code: 'z',
    emergencyName: 'q', emergencyPhone: '07', notes: 'n', contract: 'CDI', function: 'Serveur', department: 'Salle', startDate: '2025-01-01', commissionRate: 3, venueSlug: 's', avatarTone: 'b' };
  assert.deepEqual(Former.record(m, '2026-12-20', 1000), { id: 'amal', firstName: 'Amal', lastName: 'Test', function: 'Serveur', department: 'Salle', contract: 'CDI', startDate: '2025-01-01',
    venueSlug: 's', avatarTone: 'b', baseSalary: 5000, hourlyRate: 0, contractHours: 0, payHistory: [{ before: '2026-11', ...pay(4000) }], commissionRate: 3, lastDay: '2026-12-20', at: 1000 });
});
const left = (id, lastDay, more = {}) => ({ id, lastDay, at: 1, ...pay(3000), ...more });
await ok('somebody who left counts in the periods they were there, and nowhere else', () => {
  const who = (days, hours = {}, former = [left('gone', '2026-10-10')]) => PayRule.paidPeople([amal], former, hours, days).map((m) => m.id);
  assert.deepEqual(who(month('2026-10')), ['amal', 'gone']);
  assert.deepEqual(who(month('2026-11')), ['amal']);
  assert.deepEqual(who(month('2026-09'), {}, [left('gone', '2026-10-10', { startDate: '2026-10-01' })]), ['amal'], 'not hired yet');
  const hourly = [left('gone', '2026-10-10', pay(0, 20))];
  assert.deepEqual(who(month('2026-10'), {}, hourly), ['amal', 'gone'], 'by the hour, there until the 10th: the hours may still have to be typed');
  assert.deepEqual(who(month('2026-11'), { gone: { '2026-11-12': 6 } }, hourly), ['amal'], 'only hours after the last day');
  const unpaid = [left('gone', '2026-10-10', pay(0))];
  assert.deepEqual(who(month('2026-10'), {}, unpaid), ['amal'], 'no pay, no hour: nothing to show');
  assert.deepEqual(who(month('2026-10'), { gone: { '2026-10-03': 6 } }, unpaid), ['amal', 'gone']);
  assert.deepEqual(who(month('2026-10'), {}, [left('amal', '2026-10-10')]), ['amal'], 'never twice');
});
await ok('two devices: the latest word on a departure wins, an erased person is gone', () => {
  const early = left('a', '2026-10-10', { at: 10 }), late = left('a', '2026-10-05', { at: 20 }), other = left('b', '2026-01-01', { at: 5 });
  assert.deepEqual(Former.merge([early, other], [late], []).map((m) => [m.id, m.lastDay]), [['a', '2026-10-05'], ['b', '2026-01-01']]);
  assert.deepEqual(Former.merge([late], [early, other], []), Former.merge([early, other], [late], []));
  assert.deepEqual(Former.merge([early, other], [late], [{ id: 'a', ts: 30, erased: true }]).map((m) => m.id), ['b']);
  assert.deepEqual(Former.merge([early], [], [{ id: 'a', ts: 30 }]).map((m) => m.id), ['a'], 'an ordinary removal keeps them');
  assert.deepEqual(Former.merge(null, [null, 4, {}, { id: '' }, early], undefined).map((m) => m.id), ['a']);
});
await ok('a last day that is over: they leave the team, dated from the end of that day', () => {
  const team = [amal, { ...amal, id: 'today', lastDay: '2026-12-25' }, { ...amal, id: 'over', lastDay: '2026-12-24' }];
  const swept = Former.sweep(team, '2026-12-25', (day) => Date.parse(day + 'T00:00:00Z') + 29 * 3600000);
  assert.deepEqual(swept.members.map((m) => m.id), ['amal', 'today'], 'the last day itself is still worked');
  const end = Date.parse('2026-12-25T05:00:00Z');
  assert.deepEqual(swept.former.map((m) => [m.id, m.lastDay, m.at]), [['over', '2026-12-24', end]]);
  assert.deepEqual(swept.removed, [{ id: 'over', ts: end }]);
  assert.equal(Former.sweep([amal], '2026-12-25', () => 0), null, 'nobody left: nothing to write');
});

console.log(failed ? `\n✗ ${failed} échec(s), ${passed} réussite(s)` : `\n✓ ${passed} contrôles`);
process.exit(failed ? 1 : 0);
