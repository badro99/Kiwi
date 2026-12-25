#!/usr/bin/env node
/* A new commission rate leaves past months alone.
 *
 * The rate used to be the one on the profile today, whatever the period: 5 % to
 * 8 % in December also changed October. It now has a past, like a salary:
 * `rateHistory` on the member, read by one rule (assets/team/pay-rule.js) on the
 * server, on the owner's page and on the seller's phone. Every month is paid at
 * its own rate, a quarter or a year included.
 *
 * Real routes, real schema, made-up people. */
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import PayRule from '../assets/team/pay-rule.js';
import Former from '../assets/team/former.js';
import { fixture } from './server-money-fixture.mjs';
import { makeSession, SESS_COOKIE } from '../functions/auth/_lib.js';
import { onRequestGet as storeGet, onRequestPost as storePost } from '../functions/api/store.js';
import { onRequestGet as commissionsGet } from '../functions/api/commissions.js';
import { onRequestGet as sellersGet } from '../functions/api/sellers.js';
import { cardFor, myCommission } from '../functions/api/employee/_commission.js';
import { commissionsReport } from '../functions/api/_commissions.js';
import { commissionBoard } from '../assets/planning/seller-commissions.js';

const ROOT = process.env.KIWI_ROOT || path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let passed = 0, failed = 0;
const ok = async (label, fn) => {
  try { await fn(); passed++; console.log('  ✓ ' + label); } catch (e) { failed++; console.log(`  ✗ ${label}\n      ${String(e && e.message).split('\n').slice(0, 12).join('\n      ')}`); }
};
console.log('■ Le taux de commission garde son passé (tools/commission-history-test.mjs)');

let NOW = Date.parse('2026-12-20T12:00:00Z');
const RealNow = Date.now; Date.now = () => NOW;
const at = (text) => { NOW = Date.parse(text + ':00Z'); };
const Rate = PayRule.rate;
const seller = (commissionRate, ...steps) => ({ id: 'salma', firstName: 'Salma', lastName: 'Test', commissionRate, ...(steps.length ? { rateHistory: [...steps.map(([before, r]) => ({ before, commissionRate: r })), { commissionRate }] } : {}) });
const set = (m, rate, from) => ({ ...m, ...Rate.set(m, { commissionRate: rate }, from) });
const rates = (m, ...months) => months.map((mo) => Rate.at(m, mo).commissionRate);

console.log('· la règle');
await ok('a new rate from December: October and November keep theirs', () => {
  const m = set(seller(5), 8, '2026-12');
  assert.deepEqual(rates(m, '2026-10', '2026-11', '2026-12', '2027-01'), [5, 5, 8, 8]);
  assert.deepEqual([m.commissionRate, m.rateHistory, Rate.since(m)], [8, [{ before: '2026-12', commissionRate: 5 }, { commissionRate: 8 }], '2026-12']);
});
await ok('« Depuis le début » corrects every month', () => {
  const m = set(set(seller(5), 8, '2026-12'), 6, '');
  assert.deepEqual([rates(m, '2026-01', '2026-11', '2026-12'), Rate.since(m)], [[6, 6, 6], '']);
});
await ok('the first rate ever typed counts for every month', () => {
  assert.deepEqual(rates(set(seller(0), 5, '2026-12'), '2026-02', '2026-12'), [5, 5]);
});
await ok('a rate taken away, then given back: the months between earn nothing', () => {
  const m = set(set(seller(5), 0, '2026-11'), 7, '2026-12');
  assert.deepEqual(rates(m, '2026-10', '2026-11', '2026-12'), [5, 0, 7]);
});
await ok('a rate and a salary each keep their own past', () => {
  const m = set({ ...seller(5), baseSalary: 5000, payHistory: [{ before: '2026-11', baseSalary: 4000, hourlyRate: 0, contractHours: 0 }] }, 8, '2026-12');
  assert.deepEqual([PayRule.payAt(m, '2026-10').baseSalary, PayRule.payAt(m, '2026-11').baseSalary, PayRule.since(m), Rate.since(m)], [4000, 5000, '2026-11', '2026-12']);
});
await ok('the past says which rate it leads to: a rate changed by an app that does not know about it shows', () => {
  const m = set(seller(5), 8, '2026-12');
  assert.deepEqual([Rate.knows(m), Rate.knows({ ...m, commissionRate: 10 }), Rate.knows(seller(5)), Rate.knows(set(seller(5), 8, ''))], [true, false, false, true]);
});

console.log('· le calcul');
const months = ['2026-10', '2026-11', '2026-12'];
const sales = [['2026-10', 100000], ['2026-11', 50000], ['2026-12', 200000]].map(([month, cents]) => ({ seller_id: 'salma', seller_name: 'Salma Test', month, n: 1, cents }));
const report = (m, more = {}) => commissionsReport({ sales, members: [m], months, ...more }).sellers[0];
await ok('a quarter across the change adds each month at its own rate', () => {
  const row = report(seller(8, ['2026-12', 5]));
  assert.deepEqual([row.netCents, row.commissionCents, row.rates], [350000, 5000 + 2500 + 16000, [5, 8]]);
  assert.equal(commissionsReport({ sales, members: [seller(8, ['2026-12', 5])], months }).totals.commissionCents, 23500);
});
await ok('a refund takes back at the rate of the month it is made in', () => {
  const row = report(seller(8, ['2026-12', 5]), { refunds: [{ seller_id: 'salma', seller_name: 'Salma Test', month: '2026-12', cents: 100000 }] });
  assert.equal(row.commissionCents, 5000 + 2500 + 8000);
});
await ok('without any change the figure is the one of before, to the centime', () => {
  for (const [rate, cents] of [[5, 33333], [2.5, 777], [7.25, 1234567], [100, 1]]) {
    const parts = [Math.floor(cents / 3), Math.floor(cents / 3), cents - 2 * Math.floor(cents / 3)];
    const row = commissionsReport({ sales: months.map((month, i) => ({ seller_id: 'salma', month, n: 1, cents: parts[i] })), members: [seller(rate)], months }).sellers[0];
    assert.equal(row.commissionCents, Math.round(cents * rate / 100), `${rate} % of ${cents}`);
  }
});
await ok('no rate in the whole period: still « to set », never an invented zero; a rate in one of its months: counted', () => {
  assert.equal(report(seller(0)).commissionCents, null);
  assert.deepEqual([report(seller(0, ['2026-11', 5])).commissionCents, report(seller(0, ['2026-11', 5])).rates], [5000, [5]]);
  assert.equal(commissionsReport({ sales: [], members: [seller(0, ['2026-12', 5])], months: ['2026-12'] }).sellers.length, 0);
  assert.equal(commissionsReport({ sales: [], members: [seller(0, ['2026-12', 5])], months: ['2026-11'] }).sellers.length, 1, 'she was on commission in November');
});

/* ── The real routes ── */
const f = await fixture(ROOT), M = f.merchant;
const prepare = f.env.DB.prepare; f.env.DB.prepare = (q) => { const s = prepare(q), { first, all } = s; return Object.assign(s, { first: async () => first(), all: async () => all() }); };
f.sql.prepare("UPDATE merchant_config SET timezone = 'UTC', business_cutoff = 5, features = ? WHERE merchant = ?").run(JSON.stringify({ sellerCommissions: true, sellerPicker: true }), M);
const headers = { Cookie: `${SESS_COOKIE}=${await makeSession('money-owner', f.env.AUTH_SECRET)}`, 'Content-Type': 'application/json', 'CF-Connecting-IP': '10.1.0.1' };
const get = async (handler, url) => { const r = await handler({ env: f.env, request: new Request('https://kiwi.test' + url, { headers }) }); return { status: r.status, ...(await r.json()) }; };
const read = () => get(storeGet, `/api/store?merchant=${M}&feature=team&former=1`);
const stored = () => JSON.parse(f.sql.prepare("SELECT data FROM store_docs WHERE merchant = ? AND feature = 'team'").get(M).data);
const post = async (data) => {
  const { rev } = await read();
  const r = await storePost({ env: f.env, request: new Request('https://kiwi.test/api/store', { method: 'POST', headers, body: JSON.stringify({ merchant: M, feature: 'team', baseRev: rev || 0, data }) }) });
  assert.equal(r.status, 200, await r.clone().text());
  return (await read()).data;
};
const person = (id, firstName, more = {}) => ({ id, firstName, lastName: 'Test', function: 'Vendeur', department: 'Vente', contract: 'CDI', startDate: '2026-01-01', venueSlug: M, baseSalary: 3000, hourlyRate: 0, contractHours: 44, ...more });
const doc = (...members) => ({ members, former: [], removed: [], hours: {}, shifts: {}, planning: {}, locks: {} });
const sold = (id, day, cents, who = 'salma', name = 'Salma Test') => f.sql.prepare('INSERT INTO sales (id, merchant, amount, amount_cents, method, ts, seller_id, seller_name) VALUES (?,?,?,?,?,?,?,?)').run(id, M, Math.round(cents / 100), cents, 'cash', Date.parse(day + ':00Z'), who, name);
const period = async (from, to) => { const r = await get(commissionsGet, `/api/commissions?merchant=${M}&from=${from}&to=${to}`); assert.equal(r.status, 200, r.error); return r; };
const of = (r, id = 'salma') => r.sellers.find((s) => s.memberId === id) || null;
const clear = () => { f.sql.exec("DELETE FROM store_docs"); at('2026-12-20T12:00'); };
sold('oct', '2026-10-14T12:00', 100000);
sold('nov', '2026-11-20T12:00', 50000);
sold('nov-night', '2026-12-01T02:00', 10000);   // after midnight, still the evening of 30 November
sold('dec', '2026-12-03T12:00', 200000);
f.sql.prepare("INSERT INTO sale_audit (merchant, sale_id, action, amount, amount_cents, ts) VALUES (?, 'oct', 'refund', 200, 20000, ?)").run(M, Date.parse('2026-12-04T12:00:00Z'));

console.log('· le serveur');
const raised = { commissionRate: 8, rateHistory: [{ before: '2026-12', commissionRate: 5 }, { commissionRate: 8 }] };
await ok('October and November keep 5 %, December is at 8 %, and the quarter is the sum of the three', async () => {
  clear(); await post(doc(person('salma', 'Salma', { commissionRate: 5 })));
  assert.equal(of(await period('2026-10-01', '2026-10-31')).commissionCents, 5000);
  await post(doc(person('salma', 'Salma', raised)));
  const each = [];
  for (const [a, b] of [['2026-10-01', '2026-10-31'], ['2026-11-01', '2026-11-30'], ['2026-12-01', '2026-12-31']]) each.push(of(await period(a, b)).commissionCents);
  assert.deepEqual(each, [5000, 3000, 14400]);
  const quarter = of(await period('2026-10-01', '2026-12-31'));
  assert.deepEqual([quarter.commissionCents, quarter.netCents, quarter.tickets], [22400, 340000, 4]);
  assert.equal(of(await period('2026-01-01', '2026-12-31')).commissionCents, 22400);
});
await ok('the seller\'s phone and the owner\'s page say the same, before the change and after it', async () => {
  const cfg = { features: JSON.stringify({ sellerCommissions: true }) }, request = new Request('https://kiwi.test/api/employee', { headers });
  for (const [now, from, to, rate, cents] of [['2026-11-30T12:00', '2026-11-01', '2026-11-30', 5, 3000], ['2026-12-01T03:00', '2026-11-01', '2026-11-30', 5, 3000], ['2026-12-20T12:00', '2026-12-01', '2026-12-20', 8, 14400]]) {
    at(now);
    const member = stored().members[0], mine = await myCommission(request, f.env, M, member, cfg), own = of(await period(from, to));
    assert.deepEqual([mine.from, mine.to, mine.rate, mine.commissionCents], [from, to, rate, cents], now);
    assert.deepEqual([mine.commissionCents, mine.netCents, mine.tickets], [own.commissionCents, own.netCents, own.tickets]);
    assert.deepEqual(cardFor(cfg, member, to.slice(0, 7)), { rate });
  }
  at('2026-12-20T12:00');
});
await ok('a rate that starts or stops next month: she is a seller, at today\'s rate, until then', async () => {
  clear();
  await post(doc(person('salma', 'Salma', { commissionRate: 0, rateHistory: [{ before: '2027-01', commissionRate: 5 }, { commissionRate: 0 }] }), person('rania', 'Rania', { commissionRate: 4, rateHistory: [{ before: '2026-10', commissionRate: 5 }, { before: '2027-01', commissionRate: 0 }, { commissionRate: 4 }] })));
  const list = async () => (await get(sellersGet, '/api/sellers?merchant=' + M)).sellers.map((s) => s.id);
  assert.deepEqual(await list(), ['salma']);
  at('2027-01-02T12:00'); assert.deepEqual(await list(), ['rania']);
  assert.ok(!/ate/.test(JSON.stringify((await get(sellersGet, '/api/sellers?merchant=' + M)).sellers)), 'never the rate');
});
await ok('somebody who left: their months stay at the rate of those months', async () => {
  clear(); await post(doc(person('salma', 'Salma', raised), person('amal', 'Amal')));
  const before = await read(), gone = Former.record(before.data.members.find((m) => m.id === 'salma'), '2026-12-15', NOW);
  const after = await post({ ...before.data, members: before.data.members.filter((m) => m.id !== 'salma'), former: [gone], removed: [{ id: 'salma', ts: NOW }] });
  assert.equal(of(await period('2026-10-01', '2026-10-31')).commissionCents, 5000);
  assert.equal(of(await period('2026-10-01', '2026-12-31')).commissionCents, 22400);
  assert.ok(!JSON.stringify(after.former).includes('rateHistory'), 'no screen needs it, and one that ignores it would send the team back without end');
  await post({ ...after, members: after.members.map((m) => ({ ...m, phone: '0611' })) });
  assert.equal(of(await period('2026-10-01', '2026-10-31')).commissionCents, 5000, 'after another save');
  await post({ ...after, former: after.former.map((m) => ({ ...m, lastDay: '2026-12-10', at: NOW + 5 })) });
  assert.equal(of(await period('2026-10-01', '2026-10-31')).commissionCents, 5000, 'after a corrected last day');
});
await ok('the same when their last day passes by itself', async () => {
  clear(); const d = await post(doc(person('salma', 'Salma', { ...raised, lastDay: '2026-12-22' }), person('amal', 'Amal')));
  at('2026-12-24T12:00'); await post({ ...d, members: d.members.map((m) => ({ ...m, phone: '0612' })) });
  assert.deepEqual([stored().members.map((m) => m.id), stored().former.map((m) => m.id)], [['amal'], ['salma']]);
  assert.equal(of(await period('2026-10-01', '2026-12-31')).commissionCents, 22400);
});

console.log('· une app qui ne connaît pas ce passé');
const salma = (d) => d.members.find((m) => m.id === 'salma');
const change = (d, more, drop = []) => ({ ...d, members: d.members.map((m) => { if (m.id !== 'salma') return m; const n = { ...m, ...more }; drop.forEach((k) => delete n[k]); return n; }) });
const august = ({ former, ...d }) => d;   // the iPhone app of before 25 December: no `former` either
for (const [name, app] of [['the iPhone app of before', august], ['the dashboard of 25 December', (d) => d]]) {
  await ok(name + ': a new rate counts from this month, twice in the month is one change', async () => {
    clear(); let d = await post(doc(person('salma', 'Salma', { commissionRate: 5 })));
    d = await post(app(change(d, { commissionRate: 8 }, ['rateHistory'])));
    assert.deepEqual([rates(salma(d), '2026-10', '2026-11', '2026-12'), Rate.knows(salma(d))], [[5, 5, 8], true]);
    d = await post(app(change(d, { commissionRate: 9 }, ['rateHistory'])));
    assert.deepEqual(rates(salma(d), '2026-11', '2026-12'), [5, 9]);
    at('2027-02-03T12:00'); headers.Cookie = `${SESS_COOKIE}=${await makeSession('money-owner', f.env.AUTH_SECRET)}`;
    d = await post(app(change(d, { commissionRate: 10 })));   // it may carry the list along without reading it
    assert.deepEqual(rates(salma(d), '2026-11', '2026-12', '2027-01', '2027-02'), [5, 9, 9, 10]);
  });
  await ok(name + ': a phone number changed there touches no rate', async () => {
    clear(); let d = await post(doc(person('salma', 'Salma', raised)));
    d = await post(app(change(d, { phone: '0613' }, ['rateHistory'])));
    assert.deepEqual([salma(d).phone, salma(d).rateHistory], ['0613', raised.rateHistory]);
  });
  await ok(name + ': the first rate ever counts for every month', async () => {
    clear(); let d = await post(doc(person('salma', 'Salma', { commissionRate: 0 })));
    d = await post(app(change(d, { commissionRate: 6 })));
    assert.deepEqual(rates(salma(d), '2026-02', '2026-12'), [6, 6]);
  });
}
await ok('today\'s dashboard: a correction « Depuis le début » and another month stay as chosen', async () => {
  clear(); let d = await post(doc(person('salma', 'Salma', { commissionRate: 5 })));
  d = await post(change(d, Rate.set(salma(d), { commissionRate: 8 }, '')));
  assert.deepEqual(rates(salma(d), '2026-02', '2026-12'), [8, 8]);
  d = await post(change(d, Rate.set(salma(d), { commissionRate: 9 }, '2026-10')));
  assert.deepEqual(rates(salma(d), '2026-09', '2026-10', '2026-12'), [8, 9, 9]);
});
await ok('the list the server writes itself is dated, so a page holding the old one takes it', async () => {
  clear(); const key = (field) => JSON.stringify(['members', { id: 'salma' }, field]);
  let d = await post({ ...doc(person('salma', 'Salma', { commissionRate: 5 })), fieldEdits: { v: 1, fields: [[key('commissionRate'), NOW - 9, 'a', [], false]] } });
  d = await post({ ...change(d, { commissionRate: 8 }), fieldEdits: { v: 1, fields: [[key('commissionRate'), NOW, 'b', ['a'], false]] } });
  const line = d.fieldEdits.fields.find((r) => String(r[0]).replace(/[“”]/g, '"') === key('rateHistory'));
  assert.ok(line && line[1] >= NOW && line[4] === false, JSON.stringify(d.fieldEdits));
});

console.log('· la page du propriétaire');
globalThis.window = { KiwiPayRule: PayRule };
await ok('the board says what the server says, and follows a rate just typed', async () => {
  clear(); await post(doc(person('salma', 'Salma', raised)));
  for (const [a, b] of [['2026-10-01', '2026-10-31'], ['2026-12-01', '2026-12-31'], ['2026-10-01', '2026-12-31']]) {
    const r = await period(a, b), board = commissionBoard(r, stored().members);
    assert.deepEqual([board.board[0].commissionCents, board.board[0].rates, board.dueCents], [of(r).commissionCents, of(r).rates, r.totals.commissionCents]);
  }
  const quarter = await period('2026-10-01', '2026-12-31'), typed = { ...salma(stored()), ...Rate.set(salma(stored()), { commissionRate: 10 }, '2026-12') };
  assert.equal(commissionBoard(quarter, [typed]).board[0].commissionCents, 5000 + 3000 + 18000);
});
await ok('somebody who left is no longer in the page\'s team: the server\'s figure is shown', async () => {
  const quarter = await period('2026-10-01', '2026-12-31'), row = commissionBoard(quarter, []).board[0];
  assert.deepEqual([row.commissionCents, row.rates], [22400, [5, 8]]);
});

Date.now = RealNow;
console.log(`\ncommission-history: ${passed} passed${failed ? `, ${failed} FAILED` : ''}`);
if (failed) process.exit(1);
