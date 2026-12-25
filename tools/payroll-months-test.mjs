#!/usr/bin/env node
/* Several months, several salaries.
 *
 * Found on 24 December 2026: payrollFigures capped the salary share at ONE for
 * the whole period, so a quarter, a year and « depuis l'ouverture » took a single
 * month of salaries off the profit (27 900 from January to November, not 306 900).
 * The cap is per calendar month now. Overtime follows the same rule: somebody
 * with a salary AND an hourly rate is paid October's extra hours in October, and
 * a quiet November never takes them back.
 *
 * One pretend team goes through the two copies of the rule
 * (functions/api/_payroll-rule.js and assets/team.js, equal to the byte), then
 * through the pages themselves: Rapports › Marge and « Où est votre argent »
 * (the real route, on schema.sql), Marge réelle (the real dashboard modules).
 * A payslip is a week, a fortnight or one month: it does not move. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { clients, ROOT } from './payroll-harness.mjs';
import { fixture } from './server-money-fixture.mjs';
import { makeSession, SESS_COOKIE } from '../functions/auth/_lib.js';
import { payrollFigures } from '../functions/api/_payroll-rule.js';
import { chargesOf } from '../functions/api/_reports-money.js';
import * as reports from '../functions/api/reports.js';
import * as summary from '../functions/api/expenses/summary.js';
import Engine from '../assets/charges-engine.js';
import PayRule from '../assets/team/pay-rule.js';
import Former from '../assets/team/former.js';
import { staffNames } from '../functions/api/_overheads.js';

/* Tuesday 15 December 2026, noon: 7 of the 24 hours of the business day are gone. */
const NOW = Date.parse('2026-12-15T12:00:00Z'), TODAY = '2026-12-15';
Date.now = () => NOW;

let passed = 0, failed = 0;
const ok = async (label, fn) => {
  try { await fn(); passed++; console.log('  ✓ ' + label); } catch (e) { failed++; console.log(`  ✗ ${label}\n      ${String(e && e.message).split('\n').slice(0, 16).join('\n      ')}`); }
};
console.log('■ Plusieurs mois, plusieurs salaires (tools/payroll-months-test.mjs)');

const c = clients();
const list = (from, to) => { const out = []; for (let d = from; d <= to; d = Engine.days.addDays(d, 1)) out.push(d); return out; };
/* The same people and hours through both copies of the rule. */
function paid(members, hours, days) {
  c.setHours(hours);
  const server = payrollFigures(members, hours, { days });
  assert.equal(JSON.stringify(c.team.payrollFigures(members, 'x', { days })), JSON.stringify(server), `${days[0]} → ${days[days.length - 1]}: the dashboard and the server pay the same`);
  return server;
}
const figures = (members, hours, from, to) => paid(members, hours, list(from, to));
/* A café with 27 900 MAD of salaries a month: 900 a day in a month of 31 days. */
const TEAM = [{ id: 'a', baseSalary: 12000 }, { id: 'b', baseSalary: 8900 }, { id: 'c', baseSalary: 7000 }];
const due = (from, to, team = TEAM) => figures(team, {}, from, to).baseDue;

await ok('one month is one salary, a quarter is three, January to November is eleven', () => {
  assert.equal(due('2026-10-01', '2026-10-31'), 27900);
  assert.equal(due('2026-09-01', '2026-10-31'), 55800);
  assert.equal(due('2026-07-01', '2026-09-30'), 83700);
  assert.equal(due('2026-01-01', '2026-11-30'), 306900);
  assert.equal(due('2028-01-01', '2028-12-31'), 334800, 'a leap year is twelve salaries');
});
await ok('a month under way adds its own days, and 30 days around February are more than a month', () => {
  assert.equal(due('2026-10-01', TODAY), 2 * 27900 + 15 * 900);
  assert.equal(due('2026-01-31', '2026-03-01'), 900 + 27900 + 900);
});
await ok('the cap is per month: October listed twice is one salary, and the 1st of November still counts', () => {
  const october = list('2026-10-01', '2026-10-31');
  assert.equal(paid(TEAM, {}, [...october, ...october, '2026-11-01']).baseDue, 27900 + 930);
});
await ok('a contract that starts or ends inside the period runs on its own days, month by month', () => {
  const m = (id, startDate, endDate) => ({ id, baseSalary: 3000, startDate, endDate });
  const of = (...team) => due('2026-01-01', '2026-11-30', team);
  const hired = m('h', '2026-09-10', ''), left = m('l', '2026-03-01', '2026-06-15'), all = m('t', '', '');
  assert.equal(of(hired), 2100 + 2 * 3000, 'hired on 10 September: 21 days of 30, then two months');
  assert.equal(of(left), 3 * 3000 + 1500, 'March to mid-June: three months and a half');
  assert.equal(of(m('n', '2026-12-01', '')), 0, 'starts after the period');
  assert.equal(of(m('o', '', '2025-12-31')), 0, 'ended before it');
  assert.equal(of(all, hired, left), 33000 + 8100 + 10500);
});
await ok('hours paid by the hour are all paid, once', () => {
  const hours = { h: {} };
  list('2026-01-01', '2026-11-30').forEach((d) => { if (+d.slice(8) <= 20) hours.h[d] = 8; });
  const team = [{ id: 'h', hourlyRate: 20 }];
  assert.equal(figures(team, hours, '2026-10-01', '2026-10-31').variablePay, 3200);
  assert.equal(figures(team, hours, '2026-01-01', '2026-11-30').variablePay, 11 * 3200);
});
/* Salary for 44 h a week, 25 MAD for each hour past it. October: 216 h worked,
   44 × 31 / 7 = 194.86 h of contract, 21.14 h extra. November: 100 h, nothing extra. */
const EXTRA = { id: 'e', baseSalary: 4400, hourlyRate: 25, contractHours: 44 };
const extraHours = { e: {} };
list('2026-10-01', '2026-10-27').forEach((d) => { extraHours.e[d] = 8; });
list('2026-11-01', '2026-11-20').forEach((d) => { extraHours.e[d] = 5; });
await ok('October\'s extra hours stay paid when November was quiet', () => {
  const pay = (from, to) => figures([EXTRA], extraHours, from, to).variablePay;
  assert.equal(pay('2026-10-01', '2026-10-31'), 528.57);
  assert.equal(pay('2026-11-01', '2026-11-30'), 0);
  assert.equal(pay('2026-10-01', '2026-11-30'), 528.57);
});
await ok('a payslip does not move: a week or a fortnight across two months is still one pay period', () => {
  /* 28 September to 4 October: three days of 30, four of 31. */
  assert.equal(due('2026-09-28', '2026-10-04'), 2790 + 3600);
  const hours = { e: { '2026-09-28': 12, '2026-09-29': 12, '2026-09-30': 12, '2026-10-01': 5, '2026-10-02': 5 } };
  assert.equal(figures([EXTRA], hours, '2026-09-28', '2026-10-04').variablePay, 50, '46 h for a contract of 44: two hours extra, not split at the month');
  hours.e['2026-10-06'] = 44;
  assert.equal(figures([EXTRA], hours, '2026-09-28', '2026-10-11').variablePay, 50, '90 h in two weeks of 44');
});
await ok('any run of whole months is the sum of its months, whoever is on the team', () => {
  let s = 11; const rnd = () => (s = (s * 1103515245 + 12345) % 2147483648) / 2147483648;
  const month = (i) => { const m = `${2025 + Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, '0')}`; return Engine.days.monthDays(m + '-01'); };
  for (let i = 0; i < 120; i++) {
    const start = Math.floor(rnd() * 24), months = Array.from({ length: 2 + Math.floor(rnd() * 11) }, (_, k) => month(start + k)), days = months.flat();
    const some = () => days[Math.floor(rnd() * days.length)];
    const members = Array.from({ length: 1 + Math.floor(rnd() * 5) }, (_, k) => ({ id: 'm' + k,
      baseSalary: rnd() < 0.7 ? Math.round(rnd() * 900000) / 100 : 0, hourlyRate: rnd() < 0.5 ? Math.round(rnd() * 5000) / 100 : 0,
      contractHours: rnd() < 0.3 ? 20 + Math.floor(rnd() * 24) : 0, ...(rnd() < 0.25 ? { startDate: some() } : {}), ...(rnd() < 0.15 ? { endDate: some() } : {}) }));
    const hours = {}; members.forEach((m) => { hours[m.id] = {}; days.forEach((d) => { if (rnd() < 0.7) hours[m.id][d] = Math.round(rnd() * 1000) / 100; }); });
    const whole = figures(members, hours, days[0], days[days.length - 1]);
    const each = months.map((ds) => figures(members, hours, ds[0], ds[ds.length - 1])), sum = (k) => each.reduce((t, f) => t + f[k], 0);
    /* A partial contract is rounded once per period: at most a centime per person and month. */
    assert.ok(Math.abs(whole.baseDue - sum('baseDue')) <= 0.01 * members.length * months.length + 1e-6, `salaries ${whole.baseDue}, month by month ${sum('baseDue')}`);
    assert.equal(Math.round(whole.variablePay * 100), Math.round(sum('variablePay') * 100), 'hours paid');
  }
});

/* ── the pages, on the real database ─────────────────────────────────────── */
const f = await fixture(ROOT), M = f.merchant;
/* The reports read their queries in one batch: it hands back rows, as D1 does. */
f.env.DB = { ...f.DB, batch: async (l) => l.map((s) => s.all()) };
f.sql.prepare("UPDATE merchant_config SET timezone = 'UTC', business_cutoff = 5 WHERE merchant = ?").run(M);
/* A day is its noon, unless the hour is given. */
const at = (day) => Date.parse(day + (day.length > 10 ? ':00Z' : 'T12:00:00Z'));
const put = (feature, data) => f.sql.prepare('INSERT OR REPLACE INTO store_docs (merchant, feature, data, rev, updated_ts) VALUES (?, ?, ?, 1, ?)').run(M, feature, JSON.stringify(data), NOW);
const sell = (day, merchant = M, amount = 50000) => f.sql.prepare('INSERT INTO sales (id, merchant, amount, amount_cents, method, label, ts, lines, channel) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
  .run(merchant + day, merchant, amount, amount * 100, 'cash', 'Vente', at(day), JSON.stringify([{ i: 'plat', n: 'Plat', q: 500, t: 50000, k: 30 }]), 'walkin');
/* Each check writes the whole shop again: nothing is left over from the one before.
   `first` is its first sale on Kiwi, then it sells on the 10th of each month;
   `tries` are a ticket at 0 and a cancelled one, before it. */
const shop = ({ first = '2026-01-05', tries = false, team = TEAM, former = [], worked = {}, charges = {}, spent = [], open = {} } = {}) => {
  put('team', { members: team.map((m) => ({ firstName: 'Test', ...m })), former, hours: worked });
  put('charges', charges); put('expenses', { list: spent }); put('hours', open);
  f.sql.exec('DELETE FROM sales');
  if (tries) { sell('2026-09-20', M, 0); sell('2026-08-20'); f.sql.exec('UPDATE sales SET void_ts = ts + 60000 WHERE amount > 0'); }
  if (first) [first, ...Array.from({ length: 12 }, (_, i) => `2026-${String(i + 1).padStart(2, '0')}-10`).filter((d) => d > first && d <= TODAY)].forEach((d) => sell(d));
};
const typed = (date, amountCents) => ({ id: 'p' + date, date, amountCents, category: 'staff' });
const cookie = `${SESS_COOKIE}=${await makeSession('money-owner', f.env.AUTH_SECRET)}`;
const ask = async (route, url) => {
  const r = await route.onRequestGet({ env: f.env, request: new Request(`https://kiwi.test/api/${url}`, { headers: { Cookie: cookie } }) });
  const body = await r.json();
  assert.equal(r.status, 200, JSON.stringify(body).slice(0, 200));
  return body;
};
/* What Rapports › Marge takes off the margin, and « Où est votre argent » on the summary. */
const costs = async (q) => (await ask(reports, `reports?merchant=${M}&report=margin&${q}`)).steps.charges;
const between = (from, to) => costs(`from=${from}&to=${to}`);
const staffIn = (list) => ((list || []).find((x) => x.cat === 'staff') || { cents: 0 }).cents;
/* A month is 27 900. 1 to 14 December, and 7/24 of the 15th. */
const MONTH = 2790000, DECEMBER = 14 * 90000 + 26250;

await ok('Rapports › Marge: the quarter, the year and a chosen period carry every month', async () => {
  shop();
  assert.equal((await costs('preset=moisDernier')).staff, MONTH);
  assert.equal((await between('2026-01-01', '2026-11-30')).staff, 11 * MONTH);
  assert.equal((await costs('preset=trimestre')).staff, 2 * MONTH + DECEMBER);
  assert.equal((await costs('preset=annee')).staff, 11 * MONTH + DECEMBER);
});
await ok('« Où est votre argent » since opening: salaries run from the first sale, 2 March', async () => {
  shop({ first: '2026-03-02' });
  const { money } = await ask(reports, `reports?merchant=${M}&report=summary&preset=annee`);
  assert.equal(money.opened, '2026-03-02');
  assert.equal(staffIn(money.expenses), 30 * 90000 + 8 * MONTH + DECEMBER);
});
await ok('a shop that joined Kiwi in October: its year is October to today, never nine months without a sale', async () => {
  shop({ first: '2026-10-02' });
  assert.equal((await costs('preset=annee')).staff, 2 * MONTH + DECEMBER);
  assert.equal((await between('2026-07-01', '2026-09-30')).staff, 0);
  assert.equal((await between('2026-10-01', '2026-10-31')).staff, MONTH, 'the month it joined is a whole salary, like its rent');
  const { money } = await ask(reports, `reports?merchant=${M}&report=summary&from=2026-01-01&to=2026-11-30`);
  assert.equal(staffIn(money.expenses), 2 * MONTH, 'a period that ended before today too');
  shop({ first: '2026-11-01T00:30' });
  assert.equal((await costs('preset=annee')).staff, 2 * MONTH + DECEMBER, 'half past midnight on 1 November is still October\'s last evening');
});
await ok('no sale yet: only this month, as for a rent', async () => {
  shop({ first: null });
  assert.equal((await costs('preset=annee')).staff, DECEMBER);
});
await ok('a first sale that cannot be read is not « no sale »: the period keeps its months', async () => {
  shop();
  const DB = { ...f.env.DB, prepare: (q) => { if (/MIN\(ts\)/.test(q)) throw new Error('D1 down'); return f.env.DB.prepare(q); } };
  assert.equal((await chargesOf({ ...f.env, DB }, [{ merchant: M }], '2026-01-01', '2026-11-30')).staff, 11 * MONTH);
});
/* What Marge réelle adds under « Autres dépenses »: paid in Dépenses, and not already planned. */
const over = async () => (await ask(summary, `expenses/summary?merchant=${M}&from=2026-01-01&to=2026-11-30`)).extras.total;
await ok('sales kept under the shop\'s old name are its first sales, for the report and for Dépenses', async () => {
  /* An account with one shop, renamed since: _sales-scope.js reads both names. */
  const account = (business, other) => { f.sql.prepare("UPDATE accounts SET business = ? WHERE id = 'money-owner'").run(business); f.sql.prepare("UPDATE merchant_config SET account_id = ? WHERE merchant = 'server-other-shop'").run(other); };
  account('Old name', 'somebody');
  shop({ first: '2026-10-02', spent: [typed('2026-09-30', 1000000)] }); sell('2026-08-20', 'old-name');
  assert.equal((await between('2026-01-01', '2026-11-30')).staff, 4 * MONTH);
  assert.equal(await over(), 0, 'open since August: September\'s salaries cover it');
  account('Server Properties', 'money-owner');
});
await ok('staff paid in Dépenses before the first sale is not lost, on the server and for Marge réelle', async () => {
  shop({ first: '2026-10-02', spent: [typed('2026-09-30', 1000000)] });
  assert.equal(staffIn((await between('2026-01-01', '2026-11-30')).list), 1000000 + 2 * MONTH);
  assert.equal(await over(), 1000000);
  shop({ spent: [typed('2026-09-30', 1000000)] });
  assert.equal(await over(), 0, 'already open: September\'s salaries cover it');
});
await ok('salaries also typed in Dépenses each month: every month counts once, and what was paid above it', async () => {
  shop({ spent: [typed('2026-09-30', MONTH), typed('2026-10-31', MONTH), typed('2026-11-30', 3000000)] });
  assert.equal(staffIn((await between('2026-09-01', '2026-11-30')).list), 3 * MONTH + 210000);
});
await ok('the employer charges follow every salary', async () => {
  shop({ charges: { social: { rate: 20 } } });
  assert.equal((await between('2026-09-01', '2026-11-30')).staff, 3 * 3348000);
});
await ok('closed on Sundays: the full months keep their salary, December runs on its opening days', async () => {
  const day = (open) => ({ open, periods: open ? [{ from: '08:00', to: '22:00' }] : [] });
  shop({ open: { week: { mon: day(true), tue: day(true), wed: day(true), thu: day(true), fri: day(true), sat: day(true), sun: day(false) } } });
  /* 27 opening days in December, 12 of them done before the 15th. */
  assert.equal((await costs('preset=trimestre')).staff, Math.round(2 * MONTH + MONTH * (12 + 7 / 24) / 27));
});
await ok('rent, salaries, extra hours: a period costs what its months cost one by one', async () => {
  shop({ team: [...TEAM, EXTRA], worked: extraHours, charges: { lines: [{ id: 'l1', label: 'Loyer', cat: 'rent', freq: 'month', versions: [{ from: '2026-01', amount: 9000 }] }] } });
  const whole = (await between('2026-01-01', '2026-11-30')).total;
  let sum = 0;
  for (let m = 1; m <= 11; m++) { const ds = Engine.days.monthDays(`2026-${String(m).padStart(2, '0')}-01`); sum += (await between(ds[0], ds[ds.length - 1])).total; }
  assert.equal(whole, sum);
  assert.equal(whole, 11 * (900000 + MONTH + 440000) + 52857);
});

/* ── A raise and a departure (25 December 2026) ──────────────────────────── */
/* 12 000 a month until October, 15 000 from November. */
const RAISED = { ...TEAM[0], ...PayRule.setPay(TEAM[0], { baseSalary: 15000 }, '2026-11') };
/* 7 000 a month, last day on 15 November. */
const GONE = Former.record({ ...TEAM[2], firstName: 'Karima' }, '2026-11-15', NOW);
await ok('a raise from November: October keeps its salaries, on every page', async () => {
  shop({ team: [RAISED, TEAM[1], TEAM[2]] });
  assert.equal((await between('2026-10-01', '2026-10-31')).staff, MONTH);
  assert.equal((await between('2026-11-01', '2026-11-30')).staff, MONTH + 300000);
  assert.equal((await between('2026-01-01', '2026-11-30')).staff, 11 * MONTH + 300000);
  const { money } = await ask(reports, `reports?merchant=${M}&report=summary&from=2026-01-01&to=2026-11-30`);
  assert.equal(staffIn(money.expenses), 11 * MONTH + 300000, 'Où est votre argent');
});
await ok('somebody who left keeps their pay in the months they worked, and costs nothing after', async () => {
  shop({ team: TEAM.slice(0, 2), former: [GONE] });
  assert.equal((await between('2026-10-01', '2026-10-31')).staff, MONTH);
  assert.equal((await between('2026-11-01', '2026-11-30')).staff, 2090000 + 350000);
  assert.equal((await between('2026-01-01', '2026-11-30')).staff, 10 * MONTH + 2440000);
  assert.equal((await between('2026-12-01', '2026-12-14')).staff, Math.round(2090000 * 14 / 31));
});
await ok('their hours too, up to their last day', async () => {
  const hourly = Former.record({ id: 'h', firstName: 'Hind', hourlyRate: 20 }, '2026-10-20', NOW);
  shop({ team: [], former: [hourly], worked: { h: { '2026-10-19': 8, '2026-10-20': 8, '2026-10-21': 8 } } });
  assert.equal((await between('2026-10-01', '2026-10-31')).staff, 32000);
});
await ok('money handed to somebody who left is still staff money, by their name', () => {
  assert.deepEqual(staffNames({ members: [{ id: 'a', firstName: 'Saad' }], former: [GONE, { id: 'z', firstName: 'Saad' }] }), ['Saad', 'Karima']);
  assert.deepEqual(staffNames({ members: [{ id: 'a', firstName: 'Saad' }] }), ['Saad']);
});

/* ── Marge réelle, with the dashboard's own modules ──────────────────────── */
const { loadCost } = createRequire(import.meta.url)('./kiwi-cost-harness');
function dashboard(members, hours, former = []) {
  class Clock extends Date { constructor(...a) { super(...(a.length ? a : [NOW])); } static now() { return NOW; } }
  const noop = () => {}, el = { classList: { contains: () => false, add: noop, remove: noop }, setAttribute: noop, addEventListener: noop, appendChild: noop, querySelector: () => null, querySelectorAll: () => [] };
  const win = vm.createContext({ console, Date: Clock, Intl, setTimeout, clearTimeout, addEventListener: noop, localStorage: { getItem: () => null, setItem: noop },
    document: { readyState: 'complete', body: el, head: el, documentElement: el, addEventListener: noop, createElement: () => el, getElementById: () => null, querySelector: () => null, querySelectorAll: () => [] } });
  win.window = win;
  /* What the feed hands to the dashboard: the shop's own rows. */
  const rows = f.sql.prepare('SELECT id, ts, amount, method FROM sales WHERE merchant = ? AND void_ts IS NULL ORDER BY ts').all(M);
  const from = (day) => at(day + 'T05:00');
  const RANGE = { aujourdhui: [from(TODAY), Infinity], moisDernier: [from('2026-11-01'), from('2026-12-01')], trimestre: [from('2026-10-01'), Infinity], annee: [from('2026-01-01'), Infinity] };
  Object.assign(win, { Kiwi: { handlers: {} }, KiwiEnv: { isReal: () => true }, KiwiI18n: { getLang: () => 'fr' }, KiwiSales: { list: () => rows, subscribe: noop }, KiwiStore: { currentVenue: () => 'v' },
    KiwiVenue: { getVenue: () => 'v', getCurrentVenueData: () => ({ name: 'Café', type: 'cafe', timezone: 'UTC' }), subscribe: noop },
    KiwiDateRange: { bounds: (r) => RANGE[r], selectedBusinessDay: () => TODAY } });
  const run = (file) => vm.runInContext(fs.readFileSync(path.join(ROOT, file), 'utf8'), win, { filename: file });
  run('assets/day-report.js'); run('assets/charges-engine.js'); loadCost(win, {}); run('assets/team/roster-list.js');
  c.setHours(hours);
  win.KiwiTeam = win.KiwiTeamParts.rosterList.create({ teamKey: () => 'x', getMembers: () => members, getFormer: () => former, payrollFigures: c.team.payrollFigures });
  run('assets/charges.js'); run('assets/marge-reelle.js');
  const page = (range) => { const p = win.KiwiMarge.collect(range); return { staff: Math.round(p.wf.rows.find((r) => r.key === 'labour').value * 100), month: Math.round(p.res.perDay.staff * 100) }; };
  /* The sentence about the staff in the charges form, read from the drawer it opens. */
  const form = () => { let body = ''; win.Kiwi.drawer = (o) => { body = o.body; throw Error('read'); }; assert.throws(() => win.KiwiCharges.open(), /^Error: read$/); return /<p class="chg-staff">([^<]*)/.exec(body)[1].replace(/[\u00a0\u202f]/g, ' '); };
  return Object.assign(page, { charges: win.KiwiCharges, form });
}
for (const [who, opening] of [['a shop open since January', { first: '2026-01-05' }], ['a shop that joined in October', { first: '2026-10-02' }], ['a shop that joined this month', { first: '2026-12-03' }],
  ['a shop with no sale yet', { first: null }], ['a first sale at half past midnight on 1 November', { first: '2026-11-01T00:30' }], ['a ticket at 0 and a cancelled one, then the first sale in October', { first: '2026-10-02', tries: true }]])
  await ok(`Marge réelle, ${who}: last month, quarter and year are the salaries of Rapports › Marge`, async () => {
    const team = [...TEAM, EXTRA];
    shop({ ...opening, team, worked: extraHours });
    const page = dashboard(team, extraHours);
    for (const range of ['moisDernier', 'trimestre', 'annee']) {
      const server = await costs('preset=' + range), here = page(range);
      assert.equal(here.staff, server.staff, range);
      assert.equal(here.month, server.perDay ? server.perDay.staff : 0, range + ': the month written under the figure');
    }
  });
await ok('Marge réelle after a raise and a departure: the salaries of Rapports › Marge again', async () => {
  const team = [RAISED, TEAM[1], EXTRA];
  shop({ team, former: [GONE], worked: extraHours });
  const page = dashboard(team, extraHours, [GONE]);
  for (const range of ['moisDernier', 'trimestre', 'annee']) assert.equal(page(range).staff, (await costs('preset=' + range)).staff, range);
  assert.equal(page('moisDernier').staff, 1500000 + 890000 + 440000 + 350000);
});
await ok('what a month must bring in: the whole salary of who stays, the days worked of who leaves', () => {
  shop({ team: TEAM });
  const [saad, rime, karima] = TEAM, stay = 12000 + 8900;
  const asks = (team, former = [], hours = {}) => { const { charges } = dashboard(team, hours, former), m = charges.monthly().staff; return [m ? m.total : 0, charges.breakEven().staffMonth]; };
  const gone = (day, more = {}) => [Former.record({ ...karima, ...more }, day, NOW)];
  assert.deepEqual(asks(TEAM), [27900, 27900], 'nobody leaves: as before');
  assert.deepEqual(asks([saad, rime], gone('2026-12-10')), [stay, stay + 2258.06], 'left on 10 December: ten days of this month, and nothing in the months to come');
  assert.deepEqual(asks([saad, rime], gone('2026-11-20')), [stay, stay], 'left last month');
  assert.deepEqual(asks([saad, rime, { ...karima, lastDay: '2026-12-20' }]), [27900, stay + 4516.13], 'leaves on 20 December: still in the team');
  assert.deepEqual(asks([saad, rime, { ...karima, lastDay: '2027-01-20' }]), [27900, 27900]);
  assert.deepEqual(asks([], gone('2026-12-10')), [0, 2258.06], 'the only employee left');
  assert.deepEqual(asks([{ ...saad, ...PayRule.setPay(saad, { baseSalary: 15000 }, '2027-01') }]), [12000, 12000], 'a raise from January');
  assert.deepEqual(asks([{ ...saad, ...PayRule.setPay(saad, { baseSalary: 15000 }, '2026-12') }]), [15000, 15000], 'a raise from this month');
  const hourly = { hourlyRate: 20, baseSalary: 0 }, worked = { c: { '2026-12-09': 8 }, a: { '2026-12-09': 5 } };
  assert.deepEqual(asks([{ ...saad, ...hourly }], gone('2026-12-10', hourly), worked), [100, 260], 'paid by the hour: the month at the pace of the last 30 days, the months to come at the team\'s');
  assert.equal(dashboard([saad, rime], {}, gone('2026-12-10')).form(), '20 900 MAD par mois de salaires de base, lus dans Équipe (2 salariés).');
  assert.equal(dashboard([], {}, gone('2026-12-10')).form(), 'Aucun salaire ni taux horaire dans Équipe : le personnel n’est pas compté.');
});
f.close();

console.log(failed ? `✗ payroll months · ${failed} failed, ${passed} passed` : `✓ payroll months · ${passed} checks`);
if (failed) process.exitCode = 1;
