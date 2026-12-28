#!/usr/bin/env node
/* Rapports › Résumé · « Où est votre argent » (functions/api/_reports-money.js).
 *
 * Athletica Wear, 15 déc. 2026 : « combien je devrais avoir, combien dort
 * dans le stock, combien on me doit, après la marchandise et les dépenses ».
 * Sur la vraie base (schema.sql) et la vraie route /api/reports :
 *   · le stock d'aujourd'hui au prix d'achat : chaque taille × le prix du
 *     produit, une quantité négative ne compte pas, un produit sans prix est
 *     compté à part ;
 *   · les dépenses de la page Dépenses, aux dates de la période, par catégorie ;
 *   · une période qui part de l'ouverture : achats = vendu + en stock, et la
 *     valeur du commerce = argent restant + stock + dû ;
 *   · une période plus courte : achats = vendu, pas de valeur ;
 *   · « Fournisseurs » = achats de marchandise, jamais comptés deux fois ;
 *   · « on vous doit » = livraisons pas encore payées + chèques reçus pas encaissés ;
 *   · un gérant ne voit rien de tout ça. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { makeSession, sessionCookie } from '../functions/auth/_lib.js';
import * as route from '../functions/api/reports.js';
import { payoutDay, stockValue } from '../functions/api/_reports-money.js';
import { businessDate, addBusinessDays } from '../functions/api/_business-day.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let n = 0;
const ok = (label, fn) => Promise.resolve(fn()).then(() => { n++; console.log('  ✓ ' + label); });
console.log('■ Rapports · où est votre argent (tools/reports-money-test.mjs)');

const sql = new DatabaseSync(':memory:');
sql.exec(fs.readFileSync(path.join(ROOT, 'schema.sql'), 'utf8'));
const d1 = {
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
const SECRET = 'reports-money-secret-0123456789ab';
const env = { AUTH_SECRET: SECRET, DB: d1 };
const now = Date.now();
const M = 'aw';
sql.prepare('INSERT INTO accounts (id, email, business, salt, hash, created_ts, status, session_epoch) VALUES (?, ?, ?, ?, ?, ?, ?, 0)').run('acc', 'o@aw.ma', 'AW', 's', 'h', now, 'active');
sql.prepare('INSERT INTO merchant_config (merchant, features, status, account_id, name, type, updated_ts, timezone, business_cutoff) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
  .run(M, '{}', 'active', 'acc', 'AW', 'boutique', now, 'Africa/Casablanca', 5);

const CATALOG = {
  products: [
    { id: 'set', name: 'Alea set', cost: 234 },
    { id: 'top', name: 'Sculpt Top', cost: 78 },
    { id: 'free', name: 'Sans prix', cost: 0 },
    { id: 'old', name: 'Archivé', cost: 50, archived: true },
    { id: 'mug', name: 'Mug', cost: 20, stock: 4 },
  ],
  variants: [
    { id: 'v1', productId: 'set', size: 'S', stock: 2 }, { id: 'v2', productId: 'set', size: 'M', stock: 1 },
    { id: 'v3', productId: 'top', size: 'M', stock: 5 }, { id: 'v4', productId: 'top', size: 'L', stock: -2 },
    { id: 'v5', productId: 'free', size: 'U', stock: 3 }, { id: 'v6', productId: 'old', size: 'U', stock: 9 },
  ],
};
sql.prepare('INSERT INTO catalogs (merchant, data, rev, updated_ts) VALUES (?, ?, 1, ?)').run(M, JSON.stringify(CATALOG), now);

const today = businessDate(now, 5, 'Africa/Casablanca');
const day = (k) => addBusinessDays(today, k);
const at = (d) => Date.parse(d + 'T12:00:00Z');
const ins = sql.prepare(`INSERT INTO sales (id, merchant, amount, amount_cents, method, payment_parts, label, ts, lines, channel) VALUES (?,?,?,?,?,?,?,?,?,?)`);
/* La première vente : il y a 20 jours. 1 000 MAD, coût figé 234 + 2 × 78. */
ins.run('s1', M, 1000, 100000, 'cash', null, 'Vente', at(day(-20)), JSON.stringify([{ i: 'set', n: 'Alea set', q: 1, t: 600, k: 234 }, { i: 'top', n: 'Sculpt Top', q: 2, t: 400, k: 78 }]), 'walkin');
/* Il y a 5 jours : 500 MAD, coût du catalogue (pas de k). */
ins.run('s2', M, 500, 50000, 'card', null, 'Vente', at(day(-5)), JSON.stringify([{ i: 'set', n: 'Alea set', q: 1, t: 500 }]), 'walkin');
/* Une livraison : 300 MAD dus, le transporteur en a versé 100. */
ins.run('d1', M, 0, 0, 'delivery', null, 'Livraison', at(day(-4)), JSON.stringify([{ i: 'top', n: 'Sculpt Top', q: 1, t: 300 }]), 'delivery');
sql.prepare('INSERT INTO sale_receipts (merchant, sale_id, gross_ticket_cents, created_ts) VALUES (?, ?, ?, ?)').run(M, 'd1', 30000, now);
sql.prepare('INSERT INTO delivery_collections (merchant, collection_sale_id, sale_id, method, amount_cents, ts) VALUES (?, ?, ?, ?, ?, ?)').run(M, 'c1', 'd1', 'transfer', 10000, now);
/* Un chèque reçu pas encore encaissé, un autre déjà encaissé. */
const chq = (id, cents, status) => sql.prepare(`INSERT INTO cheques (merchant, id, idem_key, direction, amount_cents, reception_date, status, created_at, updated_at)
  VALUES (?, ?, ?, 'received', ?, ?, ?, ?, ?)`).run(M, id, id, cents, today, status, now, now);
chq('ch1', 45000, 'received'); chq('ch2', 99900, 'collected');
/* Les dépenses : deux dans la fenêtre, une avant l'ouverture de la fenêtre courte. */
sql.prepare('INSERT INTO store_docs (merchant, feature, data, rev, updated_ts) VALUES (?, ?, ?, 1, ?)').run(M, 'expenses', JSON.stringify({ list: [
  { id: 'e1', date: day(-15), amountCents: 15000, category: 'marketing' },
  { id: 'e2', date: day(-3), amountCents: 5000, category: 'social' },
  { id: 'e3', date: day(-3), amountCents: 2000, category: 'nimporte' },
  { id: 'e4', date: day(-75), amountCents: 77700, category: 'rent' },
] }), now);

const owner = sessionCookie(await makeSession('acc', SECRET));
const SID = 'c'.repeat(32);
sql.prepare('INSERT INTO session_tiers (sid, account_id, tier, staff_id, updated_ts) VALUES (?, ?, ?, ?, ?)').run(SID, 'acc', 'manager', 'm', now);
const manager = sessionCookie(await makeSession('acc', SECRET, 0, SID));
async function money(from, to, cookie) {
  const res = await route.onRequestGet({ request: new Request(`https://k.invalid/api/reports?merchant=${M}&report=summary&from=${from}&to=${to}`, { headers: { Cookie: cookie || owner } }), env });
  const b = await res.json();
  assert.equal(res.status, 200, JSON.stringify(b));
  return b;
}

await ok('stock at purchase price: each size × the product cost, nothing negative, archived out, unpriced apart', () => {
  const s = stockValue(CATALOG);
  assert.equal(s.cents, (3 * 234 + 5 * 78 + 4 * 20) * 100);
  assert.equal(s.units, 3 + 5 + 3 + 4);
  assert.equal(s.unpriced, 3);
});

await ok('from the opening to today: purchases = sold + in stock, value = money left + stock + owed', async () => {
  const m = (await money(day(-30), today)).money;
  assert.equal(m.basis, 'since-opening');
  assert.equal(m.sales, 150000);
  assert.equal(m.goodsSold, (234 + 156 + 234) * 100, 'frozen cost, then the catalogue');
  const stock = (3 * 234 + 5 * 78 + 4 * 20) * 100;
  assert.equal(m.stock.cents, stock);
  assert.equal(m.purchases, m.goodsSold + stock);
  assert.deepEqual(m.expenses, [{ cat: 'marketing', cents: 15000 }, { cat: 'social', cents: 5000 }, { cat: 'other', cents: 2000 }]);
  assert.equal(m.expensesTotal, 22000, 'the rent from before the period is not in it');
  assert.equal(m.owed.delivery, 20000); assert.equal(m.owed.cheques, 45000);
  assert.equal(m.cash, 150000 - m.purchases - 22000);
  assert.equal(m.owed.inCash, 45000, 'a customer cheque pays a sale already in `sales`');
  assert.equal(m.value, m.cash + stock + 20000, 'a pending cheque is never counted twice');
});

await ok('a shorter period: stock is supposed renewed, no shop value', async () => {
  const m = (await money(day(-10), today)).money;
  assert.equal(m.basis, 'renewed');
  assert.equal(m.sales, 50000); assert.equal(m.goodsSold, 23400); assert.equal(m.purchases, 23400);
  assert.equal(m.expensesTotal, 7000); assert.equal(m.cash, 50000 - 23400 - 7000);
  assert.equal(m.value, null);
  assert.equal(m.stock.cents, (3 * 234 + 5 * 78 + 4 * 20) * 100, 'today’s stock is still told');
});

await ok('a period that ends before today does not count today’s stock as bought in it', async () => {
  const m = (await money(day(-30), day(-6))).money;
  assert.equal(m.basis, 'renewed'); assert.equal(m.purchases, m.goodsSold); assert.equal(m.value, null);
});

await ok('Glovo: the sale counts on its day, the money on its payout day (Browse, 28 Dec 2026)', async () => {
  /* La règle, avec un 31 dans un mois court, la bascule de 5 h, et une règle changée depuis. */
  const H = [{ at: 1, days: [1, 15] }], t = (s) => Date.parse(s);
  assert.equal(payoutDay(H, t('2026-12-27T20:00:00Z'), 5, 'Africa/Casablanca'), '2027-01-01');
  assert.equal(payoutDay(H, t('2026-12-15T12:00:00Z'), 5, 'Africa/Casablanca'), '2027-01-01', 'strictly after');
  assert.equal(payoutDay(H, t('2026-12-15T01:00:00Z'), 5, 'Africa/Casablanca'), '2026-12-15', 'still the 14th at the till');
  assert.equal(payoutDay([{ at: 1, days: [31] }], t('2027-02-03T12:00:00Z'), 5, 'Africa/Casablanca'), '2027-02-28');
  assert.equal(payoutDay([{ at: t('2026-12-20'), days: [1] }], t('2026-12-10T12:00:00Z'), 5, 'Africa/Casablanca'), '', 'no rule that day');
  const before = (await money(day(-30), today)).money;
  assert.deepEqual(before.platforms, { waiting: [], paid: [] });
  const next = new Date(Date.parse(today) + 86400000 * 2).getUTCDate(), was = new Date(Date.parse(day(-3))).getUTCDate();
  sql.prepare("INSERT OR REPLACE INTO store_docs (merchant, feature, data, rev, updated_ts) VALUES (?, 'delivery', ?, 1, ?)").run(M, JSON.stringify({ platforms: { glovo: { on: true, payH: [{ at: 1, days: [next, was] }] } } }), now);
  const add = (id, cents, ts, method = 'platform') => sql.prepare("INSERT INTO sales (id, merchant, amount, amount_cents, method, label, ts, channel, lines) VALUES (?, ?, ?, ?, ?, 'G', ?, 'glovo', ?)").run(id, M, cents / 100, cents, method, ts, JSON.stringify([{ i: 'top', n: 'Sculpt Top', q: 1, t: cents / 100, k: 1 }]));
  try {
    add('g1', 521400, at(day(-1))); add('g2', 172600, at(day(-1)), 'cash'); add('g3', 10000, at(day(-5)));
    const m = (await money(day(-30), today)).money, brief = (l) => l.map((x) => [x.id, x.cents, x.inPeriod]);
    assert.deepEqual(brief(m.platforms.waiting), [['glovo', 521400, 521400]]);
    assert.deepEqual(brief(m.platforms.paid), [['glovo', 10000, 10000]]);
    assert.equal(m.platforms.paid[0].at, day(-3));
    assert.equal(m.sales, before.sales + 521400 + 172600 + 10000, 'every sale is in the takings');
    assert.equal(m.owed.platforms, 521400); assert.equal(m.owed.cents, before.owed.cents + 521400); assert.equal(m.owed.inCash, before.owed.inCash + 521400);
    assert.equal(m.value, before.value + 704000 - 300, 'the money at Glovo is counted once');
    const later = (await money(today, today)).money.platforms.waiting[0];
    assert.equal(later.cents, 521400); assert.equal(later.inPeriod, 0, 'yesterday’s sale is not in today’s takings');
  } finally { sql.exec("DELETE FROM sales WHERE id IN ('g1','g2','g3')"); sql.exec("DELETE FROM store_docs WHERE feature = 'delivery'"); }
});

await ok('« Fournisseurs » expenses are stock purchases: out of the expenses, never counted twice', async () => {
  const doc = JSON.parse(sql.prepare("SELECT data FROM store_docs WHERE merchant = ? AND feature = 'expenses'").get(M).data);
  const put = (list) => sql.prepare("UPDATE store_docs SET data = ? WHERE merchant = ? AND feature = 'expenses'").run(JSON.stringify({ list }), M);
  try {
    /* Moins que vendu + en stock : la marchandise l'explique déjà, rien ne change aux achats. */
    put(doc.list.concat([{ id: 'f1', date: day(-2), amountCents: 30000, category: 'supplier' }]));
    let m = (await money(day(-30), today)).money;
    const explained = m.goodsSold + m.stock.cents;
    assert.equal(m.supplierPaid, 30000);
    assert.ok(!m.expenses.some((x) => x.cat === 'supplier'), 'not an expense');
    assert.equal(m.expensesTotal, 22000);
    assert.equal(m.unexplained, 0); assert.equal(m.purchases, explained);
    assert.equal(m.cash, 150000 - explained - 22000);
    /* Plus que vendu + en stock : on prend ce qui a été payé, l'écart est dit. */
    put(doc.list.concat([{ id: 'f2', date: day(-2), amountCents: explained + 12300, category: 'supplier' }]));
    m = (await money(day(-30), today)).money;
    assert.equal(m.unexplained, 12300); assert.equal(m.purchases, explained + 12300);
    assert.equal(m.cash, 150000 - explained - 12300 - 22000);
    assert.equal(m.value, m.cash + m.stock.cents + m.owed.delivery);
  } finally { put(doc.list); }
});

await ok('the month’s rent and salaries are shared over its days, and the page says how (19 Dec 2026)', async () => {
  const row = (f) => sql.prepare('SELECT data FROM store_docs WHERE merchant = ? AND feature = ?').get(M, f);
  const put = (f, d) => sql.prepare('INSERT OR REPLACE INTO store_docs (merchant, feature, data, rev, updated_ts) VALUES (?, ?, ?, 1, ?)').run(M, f, JSON.stringify(d), now);
  const had = row('expenses').data, team = row('team'), mo = day(-5).slice(0, 7), n = new Date(Date.UTC(+mo.slice(0, 4), +mo.slice(5, 7), 0)).getUTCDate();
  try {
    put('expenses', { list: [{ id: 'r', date: mo + '-01', amountCents: 900000, category: 'taxes' }, { id: 'x', date: day(-5), amountCents: 1500, category: 'repairs' }] });
    put('charges', { lines: [{ id: 'l1', label: 'Loyer', cat: 'rent', freq: 'month', versions: [{ from: '2020-01', amount: 4000 }] }] });
    put('team', { members: [{ id: 'm1', firstName: 'Sara', baseSalary: 3000 }], hours: {} });
    const m = (await money(day(-5), day(-5))).money;
    assert.ok(Math.abs(m.fixed - 1300000 / n) <= 2, 'rent planned + tax paid, one day of them: ' + m.fixed);
    assert.ok(Math.abs(m.staff - 300000 / n) <= 1); assert.deepEqual(m.others, [{ cat: 'repairs', cents: 1500 }]);
    assert.equal(m.expensesTotal, m.fixed + m.staff + 1500); assert.equal(m.oneDay, true);
    assert.deepEqual(m.perDay, { month: mo, fixed: 1300000, staff: 300000, cents: Math.round(1600000 / n), days: n, open: false });
    if (m.cash != null) assert.equal(m.cash, m.sales - m.purchases - m.expensesTotal);
  } finally {
    put('expenses', JSON.parse(had)); sql.prepare("DELETE FROM store_docs WHERE merchant = ? AND feature IN ('charges', 'team')").run(M);
    if (team) put('team', JSON.parse(team.data));
  }
});

await ok('food bought under any category is goods, not an expense (19 Dec 2026)', async () => {
  const doc = JSON.parse(sql.prepare("SELECT data FROM store_docs WHERE merchant = ? AND feature = 'expenses'").get(M).data);
  const put = (list) => sql.prepare("UPDATE store_docs SET data = ? WHERE merchant = ? AND feature = 'expenses'").run(JSON.stringify({ list }), M);
  const of = async (cat) => { put(doc.list.concat([{ id: 'g', date: day(-2), amountCents: 30000, category: cat }])); return (await money(day(-30), today)).money; };
  try {
    const ref = await of('supplier');
    for (const cat of ['meat', 'produce', 'grocery', 'drinks']) {
      const m = await of(cat);
      assert.deepEqual([m.cash, m.expensesTotal, m.supplierPaid, m.purchases], [ref.cash, ref.expensesTotal, ref.supplierPaid, ref.purchases], cat);
    }
  } finally { put(doc.list); }
});

await ok('the margin report goes on to the result: margin − the period’s expenses, goods purchases not taken twice', async () => {
  const doc = JSON.parse(sql.prepare("SELECT data FROM store_docs WHERE merchant = ? AND feature = 'expenses'").get(M).data);
  const put = (list) => sql.prepare("UPDATE store_docs SET data = ? WHERE merchant = ? AND feature = 'expenses'").run(JSON.stringify({ list }), M);
  try {
    put(doc.list.concat([{ id: 'f1', date: day(-2), amountCents: 30000, category: 'supplier' }, { id: 'p1', date: day(-2), amountCents: 4000, category: 'packaging' }]));
    const get = async (cookie) => (await (await route.onRequestGet({ request: new Request(`https://k.invalid/api/reports?merchant=${M}&report=margin&from=${day(-30)}&to=${today}`, { headers: { Cookie: cookie || owner } }), env })).json());
    const s = (await get()).steps;
    assert.deepEqual(s.charges.list, [{ cat: 'marketing', cents: 15000 }, { cat: 'social', cents: 5000 }, { cat: 'packaging', cents: 4000 }, { cat: 'other', cents: 2000 }]);
    assert.equal(s.charges.total, 26000, 'same expenses as « Où est votre argent »; no packaging rule, so the margin does not hold it yet');
    assert.equal(s.charges.goods, 30000, 'goods bought: told, not deducted');
    const m = (await money(day(-30), today)).money;
    assert.equal(m.expensesTotal, s.charges.total);
    assert.equal((await get(manager)).steps, null, 'a manager sees no margin, so no expenses');
  } finally { put(doc.list); }
});

await ok('a manager sees no money block', async () => {
  const b = await money(day(-30), today, manager);
  assert.equal(b.money, undefined);
});

/* Le résumé relisait le catalogue entier et les dépenses de chaque commerce deux fois. */
await ok('one summary reads each shop’s catalogue and expenses once', async () => {
  const seen = []; const prepare = d1.prepare;
  d1.prepare = (q) => { seen.push(q); return prepare(q); };
  try { await money(day(-30), today); } finally { d1.prepare = prepare; }
  const reads = (re) => seen.filter((q) => re.test(q)).length;
  assert.equal(reads(/SELECT data FROM catalogs/), 1);
  assert.equal(reads(/FROM money_ledger l LEFT JOIN suppliers/), 1);
  assert.equal(reads(/FROM cash_session_events WHERE merchant = \? AND event_type = 'movement'/), 1);
});

console.log(`✓ reports-money · ${n} checks`);
