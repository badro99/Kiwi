#!/usr/bin/env node
/* Les autres coûts, au même endroit pour toutes les pages (functions/api/_overheads.js).
 *
 * Le patron, 19 déc. 2026 : « other costs from one place », et les paiements
 * faits dans Stock arrivent tout seuls dans Dépenses. Sur la vraie base
 * (schema.sql) et les vraies routes :
 *   · la paie côté serveur = celle d'Équipe, au centime (les fonctions de
 *     assets/team.js sont exécutées à côté sur des équipes tirées au hasard) ;
 *   · un coût prévu PUIS payé compte une fois : le plus grand des deux ;
 *   · une caisse qui sort de l'argent compte, une marchandise jamais ;
 *   · un paiement fournisseur saisi dans Stock est une dépense du mois ; celui
 *     venu de la caisse ou d'une dépense n'y est pas deux fois, une livraison
 *     non payée n'y est pas, un chèque rejeté non plus. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { makeSession, sessionCookie } from '../functions/auth/_lib.js';
import * as summary from '../functions/api/expenses/summary.js';
import { overheadsOf, spentIn } from '../functions/api/_overheads.js';
import { payrollFigures } from '../functions/api/_payroll-rule.js';
import { extraCosts, monthView, spentRows } from '../assets/expenses/engine.js';
import { clients } from './payroll-harness.mjs';

const ROOT = process.env.KIWI_ROOT || path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let n = 0;
const ok = async (label, fn) => { await fn(); n++; console.log('  ✓ ' + label); };
console.log('■ Les autres coûts, une seule règle (tools/overheads-test.mjs)');

const sql = new DatabaseSync(':memory:');
sql.exec(fs.readFileSync(path.join(ROOT, 'schema.sql'), 'utf8'));
const DB = {
  prepare(q) {
    let a = [];
    const st = {
      bind(...v) { a = v.map((x) => (x === undefined ? null : x)); return st; },
      async first() { return sql.prepare(q).get(...a) ?? null; },
      async all() { return { results: sql.prepare(q).all(...a) }; },
      async run() { sql.prepare(q).run(...a); return { success: true, meta: { changes: 1 } }; },
    };
    return st;
  },
  async batch(list) { const out = []; for (const s of list) out.push(await s.all()); return out; },
};
const SECRET = 'overheads-secret-0123456789abcdef';
const env = { AUTH_SECRET: SECRET, DB };
const M = 'resto', t0 = Date.parse('2026-11-01T00:00:00Z');
sql.prepare('INSERT INTO accounts (id, email, business, salt, hash, created_ts, status, session_epoch) VALUES (?, ?, ?, ?, ?, ?, ?, 0)').run('acc', 'o@r.ma', 'R', 's', 'h', t0, 'active');
sql.prepare('INSERT INTO merchant_config (merchant, features, status, account_id, name, type, updated_ts, timezone, business_cutoff) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
  .run(M, '{}', 'active', 'acc', 'R', 'restaurant', t0, 'UTC', 5);
const put = (feature, data) => sql.prepare('INSERT OR REPLACE INTO store_docs (merchant, feature, data, rev, updated_ts) VALUES (?, ?, ?, 1, ?)').run(M, feature, JSON.stringify(data), t0);
const move = (id, day, cents, reason, category) => {
  const cols = sql.prepare('PRAGMA table_info(cash_session_events)').all();
  const row = { id, merchant: M, event_type: 'movement', movement_kind: 'out', occurred_ts: Date.parse(day + 'T12:00:00Z'), movement_amount_cents: cents, movement_reason: reason, actor_id: 'x', movement_category: category || null };
  cols.filter((c) => c.notnull && c.dflt_value == null && row[c.name] == null).forEach((c) => { row[c.name] = /INT|REAL/i.test(c.type) ? 0 : 'x-' + id; });
  const k = Object.keys(row).filter((x) => cols.some((c) => c.name === x));
  sql.prepare(`INSERT INTO cash_session_events (${k.join(',')}) VALUES (${k.map(() => '?').join(',')})`).run(...k.map((x) => row[x]));
};
const ledger = (id, o) => sql.prepare(`INSERT INTO money_ledger (id, merchant, idem_key, entry_date, amount_cents, direction, party_type, party_id, kind, method, cheque_id, archived, status, internal, created_at)
  VALUES (?, ?, ?, ?, ?, ?, 'supplier', 's1', ?, ?, ?, ?, ?, 0, ?)`).run(id, M, o.idem || id, o.day, o.cents, o.dir || 'out', o.kind || 'payment', o.method || 'transfer', o.cheque || null, o.archived || 0, o.status || 'posted', o.at || t0);
const NOW = Date.parse('2026-12-15T12:00:00Z');
const run = (from, to, o) => overheadsOf(env, M, from, to, { now: NOW, ...o });
const cents = (r, cat) => (r.list.find((x) => x.cat === cat) || { cents: 0 }).cents;

await ok('the server payroll is the Team payroll, to the cent', () => {
  const c = clients();
  let s = 7; const rnd = () => (s = (s * 1103515245 + 12345) % 2147483648) / 2147483648;
  const days = (k, from) => Array.from({ length: k }, (_, i) => new Date(Date.parse(from + 'T12:00:00Z') + i * 864e5).toISOString().slice(0, 10));
  for (let i = 0; i < 400; i++) {
    const period = { days: days(1 + Math.floor(rnd() * 45), ['2026-02-03', '2026-11-20', '2026-12-01'][i % 3]) };
    const members = Array.from({ length: 1 + Math.floor(rnd() * 5) }, (_, k) => ({ id: 'm' + k,
      baseSalary: rnd() < 0.6 ? Math.round(rnd() * 900000) / 100 : 0, hourlyRate: rnd() < 0.5 ? Math.round(rnd() * 5000) / 100 : 0,
      contractHours: rnd() < 0.3 ? 20 + Math.floor(rnd() * 24) : 0,
      ...(rnd() < 0.2 ? { startDate: period.days[Math.floor(rnd() * period.days.length)] } : {}), ...(rnd() < 0.1 ? { endDate: period.days[period.days.length - 1] } : {}) }));
    const hours = {}; members.forEach((m) => { hours[m.id] = {}; period.days.forEach((d) => { if (rnd() < 0.7) hours[m.id][d] = Math.round(rnd() * 1000) / 100; }); });
    c.setHours(hours);
    assert.equal(JSON.stringify(payrollFigures(members, hours, period)), JSON.stringify(c.team.payrollFigures(members, 'x', period)));
  }
});

put('charges', { lines: [{ id: 'l1', label: 'Loyer', cat: 'rent', freq: 'month', versions: [{ from: '2026-10', amount: 3100 }] }, { id: 'l2', label: 'Web', cat: 'telecom', freq: 'month', versions: [{ from: '2026-10', amount: 310 }] }] });
put('team', { members: [{ id: 'm1', firstName: 'Kawtar', baseSalary: 6200, password: 'p', pinCode: '0000' }], hours: {} });

await ok('planned only: rent and salary run day by day', async () => {
  const r = await run('2026-12-01', '2026-12-10');
  assert.equal(cents(r, 'rent'), 100000); assert.equal(cents(r, 'other'), 10000); assert.equal(cents(r, 'staff'), 200000);
  assert.equal(r.total, 310000); assert.equal(r.staff, 200000); assert.equal(r.fixed, 110000); assert.equal(r.goods, 0);
  assert.ok(!/620000|Kawtar|pinCode/.test(JSON.stringify(r)), 'no salary line, no name, no code');
});
await ok('a rent planned and then paid counts once; what was paid above it counts too', async () => {
  put('expenses', { list: [{ id: 'r', date: '2026-12-05', amountCents: 310000, category: 'rent' }] });
  assert.equal((await run('2026-12-01', '2026-12-10')).total, 310000);
  put('expenses', { list: [{ id: 'r', date: '2026-12-05', amountCents: 350000, category: 'rent' }] });
  const r = await run('2026-12-01', '2026-12-10');
  assert.equal(cents(r, 'rent'), 140000); assert.equal(r.extras.total, 40000);
});
await ok('till withdrawals count, goods never do, an advance is part of the salary', async () => {
  put('expenses', { list: [{ id: 'g', date: '2026-12-04', amountCents: 90000, category: 'meat' }, { id: 'x', date: '2026-12-04', amountCents: 12000, category: 'repairs' }] });
  move('c1', '2026-12-06', 5000, 'taxi', 'transport');
  move('c2', '2026-12-06', 20000, 'avance Kawtar', 'staff');
  move('c3', '2026-12-06', 33000, 'légumes marché', 'produce');
  move('c4', '2026-11-20', 7000, 'plombier', 'repairs');
  const r = await run('2026-12-01', '2026-12-10');
  assert.equal(cents(r, 'repairs'), 12000); assert.equal(cents(r, 'transport'), 5000); assert.equal(cents(r, 'staff'), 200000, 'the advance is inside the month pay');
  assert.equal(r.goods, 123000); assert.equal(r.total, 310000 + 17000);
});
await ok('without salaries in Team, staff paid in Dépenses counts on its date', async () => {
  put('team', { members: [{ id: 'm1', firstName: 'Kawtar' }], hours: {} });
  const r = await run('2026-12-01', '2026-12-10');
  assert.equal(cents(r, 'staff'), 20000); assert.equal(r.staff, 0);
});
await ok('packaging is an expense, unless the margin already takes it off', async () => {
  put('expenses', { list: [{ id: 'p', date: '2026-12-04', amountCents: 4000, category: 'packaging' }] });
  assert.equal(cents(await run('2026-12-01', '2026-12-05'), 'packaging'), 4000);
  const r = await run('2026-12-01', '2026-12-05', { packagingInMargin: true });
  assert.equal(cents(r, 'packaging'), 0); assert.equal(r.goods, 4000);
});
await ok('a period split in two gives the same total as the whole', async () => {
  put('expenses', { list: [{ id: 'r', date: '2026-12-05', amountCents: 350000, category: 'rent' }, { id: 'x', date: '2026-12-12', amountCents: 999, category: 'hygiene' }] });
  const a = await run('2026-12-01', '2026-12-07'), b = await run('2026-12-08', '2026-12-14'), all = await run('2026-12-01', '2026-12-14');
  assert.ok(Math.abs(a.total + b.total - all.total) <= 3, `${a.total} + ${b.total} = ${all.total}`);
});
await ok('today carries only its elapsed share', async () => {
  put('expenses', { list: [] });
  /* 12 h sur une journée commerciale qui a commencé à 5 h : 7/24. */
  assert.equal(cents(await run('2026-12-15', '2026-12-15'), 'rent'), Math.round(10000 * 7 / 24));
});

sql.prepare("INSERT INTO suppliers (merchant, id, name, created_ts, updated_ts) VALUES (?, 's1', 'Ferme Atlas', ?, ?)").run(M, t0, t0);
await ok('a supplier paid in Stock is in Dépenses, once; a delivery not paid is not', async () => {
  ledger('p1', { day: '2026-12-03', cents: 150000 });
  ledger('p2', { day: '2026-12-03', cents: 11100, idem: 'cash:c3' });                       // payé à la caisse
  ledger('p3', { day: '2026-12-03', cents: 22200, kind: 'expense-payment' });               // saisi dans Dépenses
  ledger('p4', { day: '2026-12-03', cents: 33300, kind: 'purchase', dir: 'in' });            // livraison reçue
  ledger('p5', { day: '2026-12-03', cents: 44400, archived: 1 });                           // annulé
  ledger('p6', { day: '2026-12-03', cents: 55500, status: 'pending' });                     // en attente du patron
  ledger('p7', { day: '2026-12-04', cents: 70000, method: 'cheque', cheque: 'q1' });
  ledger('p8', { day: '2026-12-09', cents: 70000, method: 'cheque', cheque: 'q1', kind: 'cheque-rejected', dir: 'in', at: t0 + 1 });
  ledger('p9', { day: '2026-11-03', cents: 80000 });                                         // un autre mois
  const cookie = sessionCookie(await makeSession('acc', SECRET));
  const ask = async (q, ck) => { const r = await summary.onRequestGet({ request: new Request('https://k.invalid/api/expenses/summary?merchant=' + M + q, { headers: ck ? { Cookie: ck } : {} }), env }); return { status: r.status, body: await r.json() }; };
  const j = (await ask('&month=2026-12', cookie)).body;
  assert.deepEqual(j.stockPayments, [{ id: 'p1', day: '2026-12-03', amountCents: 150000, method: 'transfer', supplier: 'Ferme Atlas', note: '' }]);
  const v = monthView({ month: '2026-12', today: '2026-12-15', expenses: [], cashOuts: j.cashOuts, stockPayments: j.stockPayments, salesDays: [], staff: j.staff });
  const r = v.rows.find((x) => x.source === 'stock');
  assert.equal(r.supplier, 'Ferme Atlas'); assert.equal(r.category, 'supplier'); assert.equal(r.id, 'sup:p1');
  assert.equal(v.outCents, 150000 + 5000 + 20000 + 33000);
  assert.equal((await spentIn(env, M, '2026-12-01', '2026-12-31')).get('supplier'), 150000);
  /* Le mode période : Marge réelle lit la même règle, le patron seul. */
  const p = await ask('&from=2026-12-01&to=2026-12-10', cookie);
  assert.equal(p.status, 200); assert.equal(p.body.extras.total, (await run('2026-12-01', '2026-12-10')).extras.total);
  assert.equal(p.body.goods, 150000 + 33000);
  assert.equal((await ask('&from=2026-12-10&to=2026-12-01', cookie)).status, 400);
  assert.ok([401, 403].includes((await ask('&from=2026-12-01&to=2026-12-10', '')).status));
});

await ok('the pure rule: the larger of planned and paid, spread on the days paid', () => {
  const rows = spentRows({ expenses: [{ id: 'a', date: '2026-12-02', amountCents: 6000, category: 'energy' }, { id: 'b', date: '2026-12-20', amountCents: 6000, category: 'energy' }] });
  const at = (from, to) => extraCosts({ rows, from, to, plannedFor: () => ({ energy: 4000 }) }).total;
  assert.equal(at('2026-12-01', '2026-12-31'), 8000); assert.equal(at('2026-12-01', '2026-12-10'), 4000); assert.equal(at('2026-12-03', '2026-12-10'), 0);
});
console.log(`✓ overheads · ${n} checks`);
