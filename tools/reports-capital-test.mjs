#!/usr/bin/env node
/* Rapports › Résumé · « Argent du patron » (functions/api/_reports-capital.js).
 *
 * Athletica Wear, 15 déc. 2026 : sans l'investissement de départ, Kiwi ne peut
 * pas dire si le commerce est en plus ou en moins. Sur la vraie base
 * (schema.sql) et la vraie route /api/reports :
 *   · depuis l'ouverture, l'argent mis AVANT la première vente compte ;
 *   · apport et prêt entrent, retrait et remboursement sortent, jamais des
 *     ventes ni des dépenses ;
 *   · la marchandise en route est un achat ET une partie de la valeur, pas un
 *     écart ; reçue, elle sort de Kiwi (le stock saisi la remplace) ;
 *   · gagné depuis l'ouverture = valeur − apport net − prêt restant, soit
 *     exactement ce que l'activité a fait ;
 *   · une période courte ne compte que ses propres lignes ;
 *   · un restaurant n'a pas « Argent du patron » (boutique et maison d'abord) ;
 *   · le document se lit et s'écrit par le patron seul. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { makeSession, sessionCookie, tillToken } from '../functions/auth/_lib.js';
import * as route from '../functions/api/reports.js';
import * as store from '../functions/api/store.js';
import { capitalIn } from '../functions/api/_reports-capital.js';
import { businessDate, addBusinessDays } from '../functions/api/_business-day.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let n = 0;
const ok = (label, fn) => Promise.resolve(fn()).then(() => { n++; console.log('  ✓ ' + label); });
console.log('■ Rapports · argent du patron (tools/reports-capital-test.mjs)');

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
const SECRET = 'reports-capital-secret-0123456789';
const env = { AUTH_SECRET: SECRET, DB: d1 };
const now = Date.now();
const M = 'aw';
sql.prepare('INSERT INTO accounts (id, email, business, salt, hash, created_ts, status, session_epoch) VALUES (?, ?, ?, ?, ?, ?, ?, 0)').run('acc', 'o@aw.ma', 'AW', 's', 'h', now, 'active');
sql.prepare('INSERT INTO merchant_config (merchant, features, status, account_id, name, type, updated_ts, timezone, business_cutoff) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
  .run(M, '{}', 'active', 'acc', 'AW', 'boutique', now, 'Africa/Casablanca', 5);
sql.prepare('INSERT INTO catalogs (merchant, data, rev, updated_ts) VALUES (?, ?, 1, ?)').run(M, JSON.stringify({
  products: [{ id: 'set', name: 'Alea set', cost: 234 }],
  variants: [{ id: 'v1', productId: 'set', size: 'S', stock: 4 }],
}), now);

const today = businessDate(now, 5, 'Africa/Casablanca');
const day = (k) => addBusinessDays(today, k);
const at = (d) => Date.parse(d + 'T12:00:00Z');
const ins = sql.prepare(`INSERT INTO sales (id, merchant, amount, amount_cents, method, payment_parts, label, ts, lines, channel) VALUES (?,?,?,?,?,?,?,?,?,?)`);
ins.run('s1', M, 1000, 100000, 'cash', null, 'Vente', at(day(-20)), JSON.stringify([{ i: 'set', n: 'Alea set', q: 2, t: 1000, k: 234 }]), 'walkin');
ins.run('s2', M, 600, 60000, 'card', null, 'Vente', at(day(-5)), JSON.stringify([{ i: 'set', n: 'Alea set', q: 1, t: 600, k: 234 }]), 'walkin');
sql.prepare('INSERT INTO store_docs (merchant, feature, data, rev, updated_ts) VALUES (?, ?, ?, 1, ?)').run(M, 'expenses', JSON.stringify({ list: [
  { id: 'e1', date: day(-15), amountCents: 15000, category: 'marketing' },
] }), now);
const CAPITAL = [
  { id: 'c1', date: day(-40), kind: 'own', amountCents: 3000000, note: 'Investissement de départ' },
  { id: 'c2', date: day(-30), kind: 'loan', amountCents: 1000000 },
  { id: 'c3', date: day(-2), kind: 'draw', amountCents: 200000 },
  { id: 'c4', date: day(-8), kind: 'repay', amountCents: 300000 },
  { id: 'c5', date: day(-1), kind: 'transit', amountCents: 2170000, note: 'Commande fournisseur' },
  { id: 'c6', date: day(-25), kind: 'transit', amountCents: 50000, received: true, receivedDate: day(-21) },
  { id: 'c7', date: day(-3), kind: 'own', amountCents: 999900, deleted: true },
  { id: 'c8', date: day(-3), kind: 'gift', amountCents: 12300 },
  { id: 'c9', date: day(3), kind: 'own', amountCents: 45600 },
];
sql.prepare('INSERT INTO store_docs (merchant, feature, data, rev, updated_ts) VALUES (?, ?, ?, 1, ?)').run(M, 'capital', JSON.stringify({ list: CAPITAL }), now);

const owner = sessionCookie(await makeSession('acc', SECRET));
const SID = 'c'.repeat(32);
sql.prepare('INSERT INTO session_tiers (sid, account_id, tier, staff_id, updated_ts) VALUES (?, ?, ?, ?, ?)').run(SID, 'acc', 'manager', 'm', now);
const ownerAsManager = sessionCookie(await makeSession('acc', SECRET, 0, SID));
async function money(from, to) {
  const res = await route.onRequestGet({ request: new Request(`https://k.invalid/api/reports?merchant=${M}&report=summary&from=${from}&to=${to}`, { headers: { Cookie: owner } }), env });
  const b = await res.json();
  assert.equal(res.status, 200, JSON.stringify(b));
  return b.money;
}

await ok('en route until received; once received it leaves Kiwi entirely (the stock entered replaces it)', () => {
  const list = [{ id: 'a', date: '2026-12-01', kind: 'transit', amountCents: 100, received: true, receivedDate: '2026-12-10' }];
  assert.equal(capitalIn(list, '', '2026-12-05').enRoute, 100, 'a period ending before arrival still sees it on the way');
  assert.deepEqual(capitalIn(list, '', '2026-12-12'), { own: 0, loan: 0, draw: 0, repay: 0, transit: 0, enRoute: 0 });
  assert.equal(capitalIn([{ ...list[0], receivedDate: undefined }], '', '2026-12-05').transit, 0, 'received without a date: gone');
});

await ok('since opening: money put in before the first sale counts, in and out are never sales or expenses', async () => {
  const m = await money(day(-30), today);
  assert.equal(m.basis, 'since-opening');
  assert.deepEqual(m.capital, { own: 3000000, loan: 1000000, draw: 200000, repay: 300000, transit: 2170000, debt: 700000 });
  assert.equal(m.sales, 160000, 'sales unchanged');
  assert.equal(m.expensesTotal, 15000, 'expenses unchanged');
  assert.equal(m.enRoute, 2170000);
  const stock = 4 * 23400;
  assert.equal(m.goodsSold, 3 * 23400);
  /* La marchandise reçue (c6) n'est plus nulle part ; celle en route est un achat, pas un écart. */
  const explained = m.goodsSold + stock;
  assert.equal(m.unexplained, 0);
  assert.equal(m.purchases, explained + 2170000 + m.unexplained);
  assert.equal(m.cash, 160000 - m.purchases - 15000 + 4000000 - 500000);
  assert.equal(m.value, m.cash + stock + 2170000 + m.owed.cents);
  assert.equal(m.result, m.value - (3000000 - 200000) - 700000);
  assert.equal(m.result, 160000 - m.goodsSold - m.unexplained - 15000 + m.owed.cents, 'made since opening = what the business did');
});

await ok('a shorter period only counts its own lines', async () => {
  const m = await money(day(-10), today);
  assert.equal(m.basis, 'renewed');
  assert.deepEqual(m.capital, { own: 0, loan: 0, draw: 200000, repay: 300000, transit: 2170000, debt: 0 });
  assert.equal(m.enRoute, 2170000);
  assert.equal(m.purchases, m.goodsSold + 2170000);
  assert.equal(m.cash, 60000 - m.purchases - 0 - 500000);
  assert.equal(m.value, null); assert.equal(m.result, null);
});

await ok('a restaurant has no « Argent du patron » yet: the money block is as before', async () => {
  sql.prepare('UPDATE merchant_config SET type = ? WHERE merchant = ?').run('restaurant', M);
  try {
    const m = await money(day(-30), today);
    assert.equal(m.capital, null); assert.equal(m.result, null); assert.equal(m.enRoute, 0);
    assert.equal(m.cash, 160000 - m.purchases - 15000);
  } finally { sql.prepare('UPDATE merchant_config SET type = ? WHERE merchant = ?').run('boutique', M); }
});

await ok('the document is the owner’s alone: a till or the owner’s device unlocked by a manager reads and writes nothing', async () => {
  const get = (c) => store.onRequestGet({ request: new Request(`https://k.invalid/api/store?feature=capital&merchant=${M}`, { headers: { Cookie: c, 'CF-Connecting-IP': '10.0.0.9' } }), env });
  const r = await get(owner);
  assert.equal(r.status, 200);
  assert.equal((await r.json()).data.list.length, CAPITAL.length);
  const till = `kiwi_till=${await tillToken(SECRET, M)}`;
  for (const [who, c] of [['till', till], ['owner device unlocked by a manager', ownerAsManager]]) {
    const x = await get(c);
    const body = await x.text();
    assert.ok(x.status === 401 || x.status === 403, who + ' read ' + x.status);
    assert.ok(!/Investissement/.test(body), who + ' sees nothing');
    const w = await store.onRequestPost({ request: new Request('https://k.invalid/api/store', { method: 'POST',
      headers: { Cookie: c, 'Content-Type': 'application/json', 'CF-Connecting-IP': '10.0.0.9' },
      body: JSON.stringify({ feature: 'capital', merchant: M, baseRev: 1, data: { list: [] } }) }), env });
    assert.ok(w.status === 401 || w.status === 403, who + ' write ' + w.status);
  }
  assert.equal(JSON.parse(sql.prepare("SELECT data FROM store_docs WHERE merchant = ? AND feature = 'capital'").get(M).data).list.length, CAPITAL.length, 'nothing erased');
});

console.log(`✓ reports-capital · ${n} checks`);
