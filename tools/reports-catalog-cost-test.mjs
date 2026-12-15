#!/usr/bin/env node
/* Rapports · le prix d'achat du catalogue pour les lignes sans coût figé.
 *
 * Athletica Wear, 15 déc. 2026 : les 18 produits ont leur prix d'achat, ses
 * 155 ventes sont des « Ventes antérieures » importées (/api/past-sales, nom,
 * quantité, montant, sans coût), et la Marge réelle des Rapports disait « le
 * coût d'achat n'est connu que sur 0 % des ventes ». Le tableau de bord, lui,
 * prend le prix d'achat du produit (assets/cost.js › of, étage 2).
 *
 * Sur la vraie base (schema.sql) et la vraie route /api/reports :
 *   · une vente antérieure (nom seul, casse différente comprise) prend le prix
 *     d'achat du produit ; le rapport Marge chiffre la marge ;
 *   · un coût figé par la caisse reste souverain ;
 *   · un produit retrouvé par son identifiant décide seul, même sans prix
 *     d'achat (pas de repli par nom vers un autre produit) ;
 *   · deux produits du même nom : le premier gagne, comme le navigateur ;
 *   · les étapes du serveur sont celles du tableau de bord, au centime ;
 *   · les Produits et le résumé disent le même coût ;
 *   · sans prix d'achat au catalogue, rien ne change (coût inconnu). */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { makeSession, sessionCookie } from '../functions/auth/_lib.js';
import * as route from '../functions/api/reports.js';
import { costRows, sqlName } from '../functions/api/_reports-costs.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const { loadCost } = require('./kiwi-cost-harness.js');
let n = 0;
const ok = (label, fn) => Promise.resolve(fn()).then(() => { n++; console.log('  ✓ ' + label); });
const near = (a, b, label) => assert.ok(a != null && Math.abs(a - b) < 0.011, `${label}: ${a} ≠ ${b}`);
console.log('■ Rapports · prix d’achat du catalogue (tools/reports-catalog-cost-test.mjs)');

const PRODUCTS = [
  { id: 'p-alea', name: 'Alea set', cost: 234 },
  { id: 'p-top', name: 'Sculpt Top Black', cost: 78 },
  { id: 'p-nocost', name: 'Sans prix', cost: 0 },
  { id: 'p-dup1', name: 'Double', cost: 10 },
  { id: 'p-dup2', name: 'double', cost: 99 },
];

/* ── Le tableau de bord, tel quel ── */
const vctx = vm.createContext({ console, Date, Math, JSON, Number, String, Array, Object, Map, Set });
vctx.window = vctx; vctx.globalThis = vctx;
vm.runInContext(fs.readFileSync(path.join(ROOT, 'assets', 'charges-engine.js'), 'utf8'), vctx, { filename: 'charges-engine.js' });
const E = vctx.KiwiChargesEngine;
const C = loadCost(vctx, { vat: { mode: 'rate', rate: 10, included: true } });
vctx.KiwiBoutiqueCatalog = { use() {}, listProducts: () => PRODUCTS.map((p) => ({ ...p })) };

/* ── La base ── */
const sql = new DatabaseSync(':memory:');
sql.exec(fs.readFileSync(path.join(ROOT, 'schema.sql'), 'utf8'));
const d1 = {
  prepare(q) {
    let a = [];
    const st = {
      bind(...v) { a = v.map((x) => (x === undefined ? null : x)); return st; },
      async first() { return sql.prepare(q).get(...a) ?? null; },
      async all() { return { results: sql.prepare(q).all(...a) }; },
      async run() { const r = sql.prepare(q).run(...a); return { success: true, meta: { changes: Number(r.changes) } }; },
    };
    return st;
  },
  async batch(list) { const out = []; for (const s of list) out.push(await s.all()); return out; },
};
const SECRET = 'reports-catalog-cost-secret-0123';
const env = { AUTH_SECRET: SECRET, DB: d1 };
const now = Date.now();
sql.prepare('INSERT INTO accounts (id, email, business, salt, hash, created_ts, status, session_epoch) VALUES (?, ?, ?, ?, ?, ?, ?, 0)')
  .run('acc-aw', 'o@aw.ma', 'AW', 's', 'h', now, 'active');
sql.prepare('INSERT INTO merchant_config (merchant, features, status, account_id, name, type, updated_ts, timezone, business_cutoff) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
  .run('aw', '{}', 'active', 'acc-aw', 'AW Tanger', 'boutique', now, 'Africa/Casablanca', 5);
sql.prepare('INSERT INTO store_docs (merchant, feature, data, rev, updated_ts) VALUES (?, ?, ?, 1, ?)')
  .run('aw', 'receipt', JSON.stringify({ vat: { mode: 'rate', rate: 10, included: true } }), now);
const setCatalog = (products) => {
  sql.prepare('DELETE FROM catalogs WHERE merchant = ?').run('aw');
  if (products) sql.prepare('INSERT INTO catalogs (merchant, data, rev, updated_ts) VALUES (?, ?, 1, ?)').run('aw', JSON.stringify({ products }), now);
};
setCatalog(PRODUCTS);

const DAY = '2026-10-12';
const at = (h) => Date.parse(DAY + 'T00:00:00Z') + h * 3600000;
const insert = sql.prepare(`INSERT INTO sales (id, merchant, amount, amount_cents, method, label, ts, lines, channel, written_by)
  VALUES (?,?,?,?,?,?,?,?,?,?)`);
const sale = (id, h, lines, hist) => {
  const c = Math.round(lines.reduce((s, l) => s + l.t, 0) * 100);
  insert.run(id, 'aw', c / 100, c, 'cash', hist ? 'Ventes antérieures' : 'Vente', at(h), JSON.stringify(lines), hist ? 'historique' : 'walkin', hist ? 'account' : null);
};
/* Ventes antérieures : nom, quantité, montant, rayon. Pas d'identifiant, pas de coût. */
sale('hist:aw:' + DAY + ':0', 9, [{ n: 'Alea set', q: 1, t: 500, c: 'set' }, { n: 'sculpt top BLACK', q: 2, t: 300, c: 'top' }, { n: 'Inconnu', q: 1, t: 100 }], true);
/* À la caisse : un coût figé (200, pas 234) et une ligne dont l'identifiant mène à un produit sans prix. */
sale('t1', 11, [{ i: 'p-alea', n: 'Alea set', q: 1, t: 500, k: 200 }]);
sale('t2', 12, [{ i: 'p-nocost', n: 'Alea set', q: 1, t: 500 }]);
/* Deux produits « Double » : le premier (10) gagne. */
sale('t3', 13, [{ n: 'DOUBLE', q: 1, t: 400 }]);

const owner = sessionCookie(await makeSession('acc-aw', SECRET));
async function get(extra) {
  const request = new Request(`https://k.invalid/api/reports?merchant=aw&from=${DAY}&to=${DAY}&${extra}`, { headers: { Cookie: owner } });
  const res = await route.onRequestGet({ request, env });
  return { status: res.status, body: await res.json() };
}

const line = (l) => ({ itemId: l.i || '', name: l.n, qty: l.q, total: l.t, ...(l.k != null ? { unitCost: l.k } : {}) });
const DASH = E.steps(E.normalize({}), { L: C.ledger([
  { id: 'h', ts: 9, amount: 900, method: 'cash', channel: 'historique', lines: [line({ n: 'Alea set', q: 1, t: 500 }), line({ n: 'sculpt top BLACK', q: 2, t: 300 }), line({ n: 'Inconnu', q: 1, t: 100 })] },
  { id: 't1', ts: 11, amount: 500, method: 'cash', channel: 'walkin', lines: [line({ i: 'p-alea', n: 'Alea set', q: 1, t: 500, k: 200 })] },
  { id: 't2', ts: 12, amount: 500, method: 'cash', channel: 'walkin', lines: [line({ i: 'p-nocost', n: 'Alea set', q: 1, t: 500 })] },
  { id: 't3', ts: 13, amount: 400, method: 'cash', channel: 'walkin', lines: [line({ n: 'DOUBLE', q: 1, t: 400 })] },
], {}), netOf: (x) => C.netOf(x) });

await ok('the table: every product, first name wins, names folded like SQLite lower(trim())', () => {
  const rows = costRows(0, PRODUCTS);
  assert.deepEqual(rows.filter((r) => r.t === 'n').map((r) => [r.n, r.k]), [['alea set', 234], ['sculpt top black', 78], ['sans prix', null], ['double', 10]]);
  assert.equal(rows.find((r) => r.i === 'p-nocost').k, null, 'a product without a price is kept, unpriced');
  assert.equal(sqlName('  Élan TOP '), 'Élan top', 'only ASCII is folded, only spaces trimmed, like SQLite');
});

await ok('past sales take the catalogue cost: the margin report has a margin', async () => {
  const r = await get('report=margin');
  assert.equal(r.status, 200, JSON.stringify(r.body));
  const s = r.body.steps;
  /* Connus : Alea 500 (234), tops 300 (2 × 78), caisse 500 (figé 200), Double 400 (10). Inconnus : Inconnu 100, t2 500. */
  near(s.costedPct, 1700 / 2300 * 100, 'share of sales with a known cost');
  near(s.goods.measured, 234 + 156 + 200 + 10, 'goods measured');
  assert.notEqual(s.margin, null, 'a margin, not « 0 % connu »');
  assert.match(r.body.headline.fr, /^Marge réelle/);
});

await ok('the server steps are the dashboard steps, to the cent', async () => {
  const s = (await get('report=margin')).body.steps;
  for (const k of ['salesHT', 'margin', 'pct', 'costedPct']) near(s[k], DASH[k], 'same as the dashboard · ' + k);
  near(s.goods.total, DASH.goods.total, 'same goods');
});

await ok('a frozen cost wins; an id hit decides alone; the first of two names wins', async () => {
  const s = (await get('report=margin')).body.steps;
  const pr = Object.fromEntries(s.byProduct.map((p) => [p.key, p]));
  assert.equal(pr['p-nocost'].goods, null, 'the id leads to a product without a price: unknown, not 234 by name');
  near(pr['p-alea'].goods, 200, 'the till froze 200: not 234');
  near(pr['alea set'].goods, 234, 'the past sale, by name');
  near(pr.double.goods, 10, 'two « Double »: the first one');
});

await ok('the Produits ranking and the summary say the same cost', async () => {
  const rows = (await get('report=products')).body.rows;
  const alea = rows.find((x) => /alea/i.test(x.name || x.key || ''));
  assert.ok(alea, JSON.stringify(rows));
  near(alea.cost / 100, 234 + 200, 'Alea set: past sale by name + frozen till cost, t2 unknown');
  const k = (await get('report=summary')).body.totals.cur;
  assert.notEqual(k.margin, null); near(k.costCoverage, 1700 / 2300 * 100, 'summary coverage');
});

await ok('no purchase price in the catalogue: nothing changes, the cost stays unknown', async () => {
  setCatalog(PRODUCTS.map((p) => ({ ...p, cost: 0 })));
  try {
    const s = (await get('report=margin')).body.steps;
    near(s.costedPct, 500 / 2300 * 100, 'only the frozen till cost is known');
    assert.equal(s.margin, null);
  } finally { setCatalog(PRODUCTS); }
});

console.log(`✓ reports-catalog-cost · ${n} checks`);
