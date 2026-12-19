#!/usr/bin/env node
/* Rapports · le coût d'un plat vient de sa recette quand la vente n'en porte pas.
 *
 * Amira Café, 19 déc. 2026 : 22 coûts écrits dans les recettes à 21 h, 423
 * plats déjà vendus. Analyse du menu disait 78,3 % de marge sur 100 % des
 * ventes, les Rapports « coût inconnu » : ils ne lisaient que le coût figé et
 * le prix d'achat d'un produit de boutique.
 *
 * Sur la vraie base (schema.sql) et la vraie route /api/reports, face au vrai
 * assets/cost.js : chaque ligne a le même coût des deux côtés, et le rapport
 * Marge rend les étapes du tableau de bord au centime. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { makeSession, sessionCookie } from '../functions/auth/_lib.js';
import * as route from '../functions/api/reports.js';
import { withRecipes } from '../functions/api/_reports-recipe-costs.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
/* Le vrai assets/cost.js dans une VM ; un nom en « load… » passerait pour une lecture de fichier (assertion-mix.cjs). */
const { loadCost: costEngine } = createRequire(import.meta.url)('./kiwi-cost-harness.js');
let n = 0;
const ok = async (label, fn) => { await fn(); n++; console.log('  ✓ ' + label); };
const near = (a, b, label) => assert.ok(a != null && b != null && Math.abs(a - b) < 0.011, `${label}: ${a} ≠ ${b}`);
console.log('■ Rapports · coût des recettes (tools/reports-recipe-cost-test.mjs)');

const MENU = [
  { id: 'it_1', name: 'Avocado toast' }, { id: 'it_2', name: 'Tajine' }, { id: 'it_3', name: 'Soupe' },
  { id: 'it_4', name: 'Café noir' }, { id: 'it_5', name: 'Sans coût' }, { id: 'it_6', name: 'Brouillon' },
  { id: 'it_7', name: 'Boucle' }, { id: 'it_8', name: 'Sirop' }, { id: 'it_new', name: 'Crêpe' },
];
const COSTS = {
  ingredients: [{ id: 'a', useCost: 0.02 }, { id: 'b', useCost: 1.5 }, { id: 'c', useCost: '' }],
  recipes: {
    it_1: { name: 'Avocado toast', status: 'complete', total: 19, lines: [{ ing: 'a', qty: 999 }] },      // le total écrit gagne
    it_2: { name: 'Tajine', status: 'complete', yield: 4, lines: [{ ing: 'a', qty: 500 }, { sub: 'prep:s', qty: 2 }] },
    'prep:s': { name: 'Sauce', kind: 'prep', status: 'complete', yield: 2, lines: [{ ing: 'b', qty: 3 }] },
    it_3: { name: 'Soupe', status: 'complete', lines: [{ ing: 'c', qty: 1 }] },                           // prix manquant : inconnu, jamais le coût simple
    it_6: { name: 'Brouillon', status: 'draft', lines: [{ ing: 'a', qty: 100 }] },
    it_7: { name: 'Boucle', status: 'complete', lines: [{ sub: 'it_7', qty: 1 }] },
    it_new: { name: 'Crêpe', status: 'complete', total: 6 },
    it_gone: { name: 'Plat retiré', status: 'complete', total: 9 },                                       // plus à la carte, fiche gardée
  },
  items: { it_3: { cost: 5 }, it_4: { cost: 2.5 }, it_6: { cost: 7 } },
};
const PRODUCTS = [{ id: 'p-1', name: 'Mug Kiwi', cost: 40 }, { id: 'p-2', name: 'Sirop', cost: 11 }, { id: 'p-3', name: 'Avocado toast', cost: 1 }];
const LINES = [
  { i: 'it_1', n: 'Avocado toast', q: 2, t: 130 },
  { i: 'it_1', n: 'Avocado toast', q: 1, t: 65, k: 15 },          // coût figé : souverain
  { i: 'it_2', n: 'Tajine', q: 1, t: 80 },
  { i: 'it_3', n: 'Soupe', q: 1, t: 30 },
  { i: 'it_4', n: 'Café noir', q: 3, t: 36 },
  { i: 'it_5', n: 'Sans coût', q: 1, t: 20 },
  { i: 'it_6', n: 'Brouillon', q: 1, t: 25 },                     // fiche non terminée : le coût simple
  { i: 'it_7', n: 'Boucle', q: 1, t: 25 },
  { i: 'it_8', n: 'Sirop', q: 1, t: 35 },                         // le prix d'achat du produit du même nom
  { n: 'AVOCADO TOAST', q: 1, t: 65 },                            // sans identifiant : la recette, par le nom
  { i: 'it_old', n: 'Crêpe', q: 1, t: 28 },                       // ancien identifiant : jamais la recette d'un autre plat
  { i: 'it_old2', n: 'Café noir', q: 1, t: 12 },                  // mais le coût simple, oui
  { n: 'Plat retiré', q: 1, t: 45 }, { n: 'Sauce', q: 1, t: 10 }, // une préparation ne se vend pas
  { n: 'Soupe', q: 1, t: 30 }, { i: 'p-1', n: 'Mug Kiwi', q: 1, t: 90 },
  { i: 'p-3', n: 'Avocado toast', q: 1, t: 65 }, { n: 'Inconnu', q: 1, t: 15 },
];

/* ── Le tableau de bord, tel quel ── */
const ctx = vm.createContext({ console, Date, Math, JSON, Number, String, Array, Object, Map, Set });
ctx.window = ctx; ctx.globalThis = ctx;
vm.runInContext(fs.readFileSync(path.join(ROOT, 'assets', 'charges-engine.js'), 'utf8'), ctx, { filename: 'charges-engine.js' });
const E = ctx.KiwiChargesEngine;
const C = costEngine(ctx, { vat: { mode: 'rate', rate: 10, included: true }, costs: COSTS });
ctx.KiwiMenuStore = { items: () => MENU.map((x) => ({ ...x })) };
ctx.KiwiBoutiqueCatalog = { use() {}, listProducts: () => PRODUCTS.map((p) => ({ ...p })) };
const dashLine = (l) => ({ itemId: l.i || '', name: l.n, qty: l.q, total: l.t, ...(l.k != null ? { unitCost: l.k } : {}) });
const L = C.ledger(LINES.map((l, i) => ({ id: 's' + i, ts: 1000 + i, amount: l.t, method: 'cash', channel: 'dinein', lines: [dashLine(l)] })), {});
const DASH = E.steps(E.normalize({}), { L, netOf: (x) => C.netOf(x) });

/* ── La base ── */
const sql = new DatabaseSync(':memory:');
sql.exec(fs.readFileSync(path.join(ROOT, 'schema.sql'), 'utf8'));
const DB = {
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
const env = { AUTH_SECRET: 'reports-recipe-cost-secret-01234', DB }, now = Date.now();
sql.prepare('INSERT INTO accounts (id, email, business, salt, hash, created_ts, status, session_epoch) VALUES (?, ?, ?, ?, ?, ?, ?, 0)')
  .run('acc', 'o@cafe.ma', 'Café', 's', 'h', now, 'active');
for (const m of ['cafe', 'autre']) {
  sql.prepare('INSERT INTO merchant_config (merchant, features, status, account_id, name, type, updated_ts, timezone, business_cutoff) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
    .run(m, '{}', 'active', 'acc', m, 'restaurant', now, 'Africa/Casablanca', 5);
}
const setDoc = (m, feature, data) => {
  sql.prepare('DELETE FROM store_docs WHERE merchant = ? AND feature = ?').run(m, feature);
  if (data) sql.prepare('INSERT INTO store_docs (merchant, feature, data, rev, updated_ts) VALUES (?, ?, ?, 1, ?)').run(m, feature, typeof data === 'string' ? data : JSON.stringify(data), now);
};
setDoc('cafe', 'receipt', { vat: { mode: 'rate', rate: 10, included: true } });
setDoc('cafe', 'costs', COSTS);
sql.prepare("INSERT INTO menus (merchant, name, type, data, updated_ts) VALUES ('cafe', 'Café', 'restaurant', ?, ?)").run(JSON.stringify({ items: MENU }), now);
sql.prepare("INSERT INTO catalogs (merchant, data, rev, updated_ts) VALUES ('cafe', ?, 1, ?)").run(JSON.stringify({ products: PRODUCTS }), now);

const DAY = '2026-10-12', T0 = Date.parse(DAY + 'T09:00:00Z');
const insert = sql.prepare(`INSERT INTO sales (id, merchant, amount, amount_cents, method, label, ts, lines, channel) VALUES (?,?,?,?,'cash','Vente',?,?,'dinein')`);
LINES.forEach((l, i) => insert.run('s' + i, 'cafe', l.t, l.t * 100, T0 + i * 60000, JSON.stringify([l])));
insert.run('o1', 'autre', 65, 6500, T0, JSON.stringify([LINES[0]]));

const owner = sessionCookie(await makeSession('acc', env.AUTH_SECRET));
async function get(extra, merchant = 'cafe') {
  const request = new Request(`https://k.invalid/api/reports?merchant=${merchant}&from=${DAY}&to=${DAY}&${extra}`, { headers: { Cookie: owner } });
  const res = await route.onRequestGet({ request, env });
  const body = await res.json();
  assert.equal(res.status, 200, JSON.stringify(body));
  return body;
}

await ok('each line has the same cost as on the dashboard', async () => {
  const all = sql.prepare('SELECT id, lines FROM sales WHERE merchant = ?').all('cafe');
  for (const [i, l] of LINES.entries()) {
    /* Une vente à la fois : le rapport ne rend que des totaux. */
    sql.prepare("UPDATE sales SET void_ts = CASE WHEN id = ? THEN NULL ELSE 1 END WHERE merchant = 'cafe'").run('s' + i);
    const row = (await get('report=products')).rows[0];
    const want = L.lines[i].cost, got = row.cost == null ? null : row.cost / 100;
    if (want == null) assert.equal(got, null, `${JSON.stringify(l)}: unknown on the dashboard, ${got} in Rapports`);
    else near(got, want, JSON.stringify(l));
  }
  sql.prepare("UPDATE sales SET void_ts = NULL WHERE merchant = 'cafe'").run();
  assert.equal(all.length, LINES.length);
});

await ok('the values themselves: total, ingredients, sub-recipe, simple cost, unknown', () => {
  const c = L.lines.map((x) => x.cost);
  near(c[0], 38, 'total written: 2 × 19'); near(c[1], 15, 'frozen cost kept');
  near(c[2], (0.02 * 500 + 2 * (1.5 * 3 / 2)) / 4, 'ingredients and sub-recipe'); assert.equal(c[3], null, 'a missing price is unknown, not 5');
  near(c[6], 7, 'draft recipe: the simple cost'); assert.equal(c[7], null, 'a loop has no cost');
  near(c[9], 19, 'no id: the recipe by name'); assert.equal(c[10], null, 'a retired id never takes another dish’s recipe');
});

await ok('the margin report is the dashboard margin, to the cent; summary and locations too', async () => {
  const s = (await get('report=margin')).steps;
  for (const k of ['salesHT', 'margin', 'pct', 'costedPct']) near(s[k], DASH[k], k);
  near(s.goods.total, DASH.goods.total, 'goods');
  near((await get('report=summary')).totals.cur.costCoverage, DASH.costedPct, 'summary coverage');
});

await ok('another location of the account never takes these recipes', async () => {
  assert.equal((await get('report=products', 'autre')).rows[0].cost, null);
});

await ok('no recipe costs: the catalogue table is returned untouched; unreadable costs do not break Rapports', async () => {
  const shop = [{ s: 0, t: 'i', i: 'p', k: 3 }, { s: 0, t: 'n', n: 'p', k: 3 }];
  assert.equal(withRecipes(0, shop, { recipes: {}, items: {} }, MENU), shop);
  const rows = withRecipes(0, shop, COSTS, MENU);
  assert.equal(new Set(rows.map((r) => r.t + (r.i ?? r.n))).size, rows.length, 'one entry per id and per name, or a line would be counted twice');
  setDoc('cafe', 'costs', '{broken');
  const s = (await get('report=products')).rows;
  assert.ok(s.length > 5); near(s.find((r) => r.name === 'Mug Kiwi').cost / 100, 40, 'the shop product keeps its price');
  setDoc('cafe', 'costs', COSTS);
});

console.log(`✓ reports-recipe-cost · ${n} checks`);
