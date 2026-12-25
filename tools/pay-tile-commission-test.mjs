#!/usr/bin/env node
/* pay-tile-commission-test · « À payer » and the pay statement say the same amount.
 *
 * The statement (assets/planning/pay-statement.js) puts each employee's sales
 * commission for the period into the gross, read from /api/commissions. The
 * « À payer » tile on Paie & planning added base + hours only, so with sellers
 * on commission the tile and the printed statement disagreed. The tile now
 * reads the same figures, for the same employees, and says so while it reads
 * or when the read fails. Runs the real payroll-view module. */
import assert from 'node:assert/strict';

let checks = 0;
const ok = (yes, msg) => { assert.ok(yes, msg); checks++; console.log('  ✓ ' + msg); };
console.log('pay-tile-commission-test');

let calls = [], reply = () => ({ status: 200, body: { sellers: [] } });
globalThis.fetch = async (url) => { calls.push(String(url)); const r = reply(); return { ok: r.status === 200, status: r.status, json: async () => r.body }; };
globalThis.window = { KiwiConfig: { features: { sellerCommissions: true } }, __kiwiTeamV2: { hoursByVenue: {} } };
globalThis.document = { documentElement: { getAttribute: () => null }, addEventListener() {}, querySelector: () => null, querySelectorAll: () => [] };

const { createPayrollView } = await import('../assets/planning/payroll-view.js');
const fmtPay = (n) => n.toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).replace(/\s/g, ' ');
const payCents = (n) => Math.round((+n || 0) * 100);
const fn = () => '';
const T = { payStatDueSub: () => 'base + heures', payStatDueProrata: () => 'prorata', payStatNone: 'aucun', payStatHoursSub: '', payStatVarSub: '', noRate: '', payStatBaseMonthly: () => '', statPayrollNone: '' };
const period = { days: ['2026-11-01', '2026-11-30'], startFr: '1 nov.', endFr: '30 nov.' };
const team = [{ id: 'm1', firstName: 'Salma' }, { id: 'm2', firstName: 'Omar' }];
const f = { totalHours: 10, variablePay: 300.5, baseMass: 3000, salaried: 1, rated: 1, share: 1, baseDue: 3000 };

function view(slug = 'boutique-x') {
  let renders = 0;
  const v = createPayrollView({
    AVATAR_COLORS: {}, IC: {}, Kiwi: { toast() {}, __teamProfileCore: { teamSlug: () => slug } }, handlers: {}, live: {},
    buildPeriod: () => period, correctionsHtml: fn, dateLocale: () => 'fr-FR', fmtPay, payCents, deferredMark: fn, esc: String,
    fmtHours: String, fmtMad: String, getHours: () => ({}), getMembers: () => team, hourlyPayFor: () => 0,
    initials: fn, jobName: String, memberFullName: (m) => m.firstName, pad: String, payrollFigures: () => f,
    periodNavigatorHtml: fn, periodPillsHtml: fn, render() { renders++; }, renderPlanningPane: fn, saveCustomTeams() {},
    shiftHours: () => 0, svgIcon: fn, t: () => T, teamKey: () => 'v', toISO: String, trLang: () => 'fr',
  });
  return { v, renders: () => renders };
}
const settle = () => new Promise((r) => setTimeout(r, 20));

/* 1 · the commission enters « À payer », only for employees on this roster */
{
  reply = () => ({ status: 200, body: { sellers: [{ memberId: 'm1', commissionCents: 12345 }, { memberId: 'gone', commissionCents: 99900 }, { memberId: 'm2', commissionCents: 0 }] } });
  const { v, renders } = view();
  const first = v.payTiles(T, f, period, 2, team);
  ok(first[0].v === fmtPay(3300.5) + ' MAD' && /commissions en lecture/.test(first[0].sub), 'while it reads, the tile shows base + hours and says the commissions are being read');
  await settle();
  ok(calls.length === 1 && /\/api\/commissions\?merchant=boutique-x&from=2026-11-01&to=2026-11-30/.test(calls[0]), 'it reads /api/commissions for the period, as the statement does');
  ok(renders() === 1, 'the page redraws once the commissions arrive');
  const tiles = v.payTiles(T, f, period, 2, team);
  ok(tiles[0].v === fmtPay(3423.95) + ' MAD', 'À payer = 3 000 base + 300,50 hours + 123,45 commission (' + tiles[0].v + ')');
  ok(/dont 123,45 MAD de commissions/.test(tiles[0].sub), 'the sub line names the commission inside the total');
  ok(!/999/.test(tiles[0].v), 'a seller who is no longer on the roster is not paid here, as on the statement');
  v.payTiles(T, f, period, 2, team);
  ok(calls.length === 1, 'one read per period, not one per redraw');
}
/* 1b · a new rate: the tile reads the commissions again, it does not keep the figure of the old one */
{
  calls = []; reply = () => ({ status: 200, body: { sellers: [{ memberId: 'm1', commissionCents: 10000 }] } });
  const { v } = view(), crew = [{ id: 'm1', firstName: 'Salma', commissionRate: 5 }];
  v.payTiles(T, f, period, 1, crew); await settle();
  reply = () => ({ status: 200, body: { sellers: [{ memberId: 'm1', commissionCents: 16000 }] } });
  Object.assign(crew[0], { commissionRate: 8, rateHistory: [{ before: '2026-11', commissionRate: 5 }, { commissionRate: 8 }] });
  v.payTiles(T, f, period, 1, crew); await settle();
  ok(calls.length === 2 && v.payTiles(T, f, period, 1, crew)[0].v === fmtPay(3460.5) + ' MAD', 'a new rate reads the commissions again (' + v.payTiles(T, f, period, 1, crew)[0].v + ')');
}
/* 2 · read fails: the tile says so instead of pretending */
{
  calls = []; reply = () => ({ status: 500, body: { error: 'boom' } });
  const { v } = view('boutique-y');
  v.payTiles(T, f, period, 2, team); await settle();
  const tiles = v.payTiles(T, f, period, 2, team);
  ok(tiles[0].v === fmtPay(3300.5) + ' MAD' && /commissions non lues/.test(tiles[0].sub), 'a failed read keeps base + hours and says the statement will add the commissions');
}
/* 3 · store without the option: nothing read, tile unchanged */
{
  calls = []; window.KiwiConfig.features.sellerCommissions = false;
  const { v } = view('boutique-z');
  const tiles = v.payTiles(T, f, period, 2, team);
  ok(!calls.length && tiles[0].v === fmtPay(3300.5) + ' MAD' && tiles[0].sub === 'base + heures', 'no commission option: no read, the tile is as before');
  const old = v.payTiles(T, f, period, 2);
  ok(old[0].v === tiles[0].v, 'callers that pass no roster keep the old tile');
}
console.log(`✓ pay-tile-commission-test · ${checks} checks`);
