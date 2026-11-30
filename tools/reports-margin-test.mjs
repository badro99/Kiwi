#!/usr/bin/env node
/* Rapports · la marge réelle, côté serveur (le patron, 30 nov. 2026 : « la
 * marge vraie dans les KPI, et dans les Rapports, avec la façon dont elle est
 * calculée »).
 *
 * Sur la vraie base (schema.sql) et la vraie route /api/reports :
 *   · le rapport « margin » rend les MÊMES étapes que le tableau de bord pour
 *     les mêmes ventes : le registre du navigateur (assets/cost.js) passé au
 *     moteur (assets/charges-engine.js) et D1 regroupé par canal passé au même
 *     moteur tombent au centime (ventes HT 430, marchandises 147, emballages
 *     21,50, commissions 62,20, marge 199,30) ;
 *   · par canal et par produit, comme le tiroir ;
 *   · le résumé affiche cette marge-là dans ses tuiles ;
 *   · deux établissements : la somme des deux, chacun avec ses emballages ;
 *   · un gérant (code d'équipe) ne voit ni coûts ni marge ; une autre
 *     boutique reste fermée ;
 *   · trop peu de coûts connus : pas de marge, la phrase dit pourquoi ;
 *   · les requêtes préparent sur le schéma minimum de production. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { makeSession, sessionCookie } from '../functions/auth/_lib.js';
import * as route from '../functions/api/reports.js';
import { baseCte } from '../functions/api/_reports-sql.js';
import { MQ } from '../functions/api/_reports-margin.js';
import { MINIMUM_SCHEMA_VERSION } from '../functions/_schema-version.js';
import { listMigrations, MIGRATIONS_DIR } from './d1-migrations.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const { loadCost } = require('./kiwi-cost-harness.js');
let n = 0;
const ok = (label, fn) => Promise.resolve(fn()).then(() => { n++; console.log('  ✓ ' + label); });
const near = (a, b, label) => assert.ok(a != null && Math.abs(a - b) < 0.011, `${label}: ${a} ≠ ${b}`);
console.log('■ Rapports · marge réelle (tools/reports-margin-test.mjs)');

/* ── Le moteur du tableau de bord, tel quel ── */
const vctx = vm.createContext({ console, Date, Math, JSON, Number, String, Array, Object, Map, Set });
vctx.window = vctx; vctx.globalThis = vctx;
vm.runInContext(fs.readFileSync(path.join(ROOT, 'assets', 'charges-engine.js'), 'utf8'), vctx, { filename: 'charges-engine.js' });
const E = vctx.KiwiChargesEngine;
const C = loadCost(vctx, { vat: { mode: 'rate', rate: 10, included: true } });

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
const SECRET = 'reports-margin-secret-0123456789';
const env = { AUTH_SECRET: SECRET, DB: d1 };
const now = Date.now();
sql.prepare('INSERT INTO accounts (id, email, business, salt, hash, created_ts, status, session_epoch) VALUES (?, ?, ?, ?, ?, ?, ?, 0)')
  .run('acc-mg', 'o@mg.ma', 'Marge Groupe', 's', 'h', now, 'active');
sql.prepare('INSERT INTO accounts (id, email, business, salt, hash, created_ts, status, session_epoch) VALUES (?, ?, ?, ?, ?, ?, ?, 0)')
  .run('acc-other', 'o@other.ma', 'Autre', 's', 'h', now, 'active');
const store = (m, name, aid) => sql.prepare(
  'INSERT INTO merchant_config (merchant, features, status, account_id, name, type, updated_ts, timezone, business_cutoff) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'
).run(m, '{}', 'active', aid, name, 'restaurant', now, 'Africa/Casablanca', 5);
store('mg-casa', 'MG Casablanca', 'acc-mg');
store('mg-rabat', 'MG Rabat', 'acc-mg');
store('other', 'Autre', 'acc-other');
const doc = (m, feature, data) => sql.prepare('INSERT INTO store_docs (merchant, feature, data, rev, updated_ts) VALUES (?, ?, ?, 1, ?)').run(m, feature, JSON.stringify(data), now);
const CHARGES = {
  commissions: { methods: { card: 2 }, channels: { glovo: 25 }, fees: { glovo: 5 } },
  packaging: { channels: { takeaway: 2, glovo: 3, delivery: 3 }, items: { pizza: 4, cola: 0.5 } },
};
for (const m of ['mg-casa', 'mg-rabat']) doc(m, 'receipt', { vat: { mode: 'rate', rate: 10, included: true } });
doc('mg-casa', 'charges', CHARGES);
doc('mg-rabat', 'charges', { packaging: { channels: { delivery: 10 } } });

const DAY = '2026-10-12';
const at = (h) => Date.parse(DAY + 'T00:00:00Z') + h * 3600000;
const insert = sql.prepare(`INSERT INTO sales (id, merchant, amount, amount_cents, method, payment_parts, label, ts, lines, channel)
  VALUES (?,?,?,?,?,?,?,?,?,?)`);
const sale = (o) => insert.run(o.id, o.m || 'mg-casa', o.c / 100, o.c, o.method || 'cash', o.parts ? JSON.stringify(o.parts) : null,
  'Vente', o.ts, o.lines ? JSON.stringify(o.lines) : null, o.channel ?? null);
/* Les ventes du banc tools/margin-steps-test.mjs, telles que la caisse les écrit (lignes compactes : i, n, q, t, k, kd). */
const L = (i, nm, q, t, k) => ({ i, n: nm, q, t, ...(k != null ? { k } : {}) });
sale({ id: 's1', c: 11000, method: 'card', ts: at(10), channel: 'dining', lines: [L('pizza', 'Pizza', 1, 88, 30), L('cola', 'Cola', 1, 22, 5)] });
sale({ id: 's2', c: 11000, method: 'cash', ts: at(11), channel: 'takeaway', lines: [L('pizza', 'Pizza', 1, 88, 30), L('cola', 'Cola', 1, 22, 5)] });
sale({ id: 's3', c: 22000, method: 'platform', ts: at(12), channel: 'glovo', lines: [L('pizza', 'Pizza', 2, 176, 30), L('salade', 'Salade', 1, 44)] });
sale({ id: 's4', c: 5500, method: 'cash', ts: at(13), channel: 'delivery', lines: [L('cola', 'Cola', 2, 44, 5), { n: 'Livraison zone A', q: 1, t: 11, kd: 'fee' }] });
sale({ id: 'r1', c: -2200, method: 'cash', ts: at(14), channel: 'refund' });
/* Rabat : une livraison, emballage 10 MAD par commande là-bas. */
sale({ id: 'rb1', m: 'mg-rabat', c: 10000, method: 'cash', ts: at(12), channel: 'delivery', lines: [L('tajine', 'Tajine', 1, 100, 40)] });
sale({ id: 'x1', m: 'other', c: 99900, ts: at(12), channel: 'delivery', lines: [L('secret', 'Secret', 1, 999, 1)] });

const owner = sessionCookie(await makeSession('acc-mg', SECRET));
const SID_MGR = 'b'.repeat(32);
sql.prepare('INSERT INTO session_tiers (sid, account_id, tier, staff_id, updated_ts) VALUES (?, ?, ?, ?, ?)').run(SID_MGR, 'acc-mg', 'manager', 'm2', now);
const manager = sessionCookie(await makeSession('acc-mg', SECRET, 0, SID_MGR));
async function get(qs, cookie) {
  const request = new Request('https://k.invalid/api/reports?' + qs, { headers: cookie ? { Cookie: cookie } : {} });
  const res = await route.onRequestGet({ request, env });
  return { status: res.status, body: await res.json() };
}
const q = (extra) => `merchant=mg-casa&from=${DAY}&to=${DAY}&${extra}`;

/* Le tableau de bord, sur les mêmes ventes. */
const line = (id, name, qty, total, k) => ({ itemId: id, name, qty, total, ...(k != null ? { unitCost: k } : {}) });
const DASH = E.steps(E.normalize(CHARGES), { L: C.ledger([
  { id: 's1', ts: 10, amount: 110, method: 'card', channel: 'dining', lines: [line('pizza', 'Pizza', 1, 88, 30), line('cola', 'Cola', 1, 22, 5)] },
  { id: 's2', ts: 11, amount: 110, method: 'cash', channel: 'takeaway', lines: [line('pizza', 'Pizza', 1, 88, 30), line('cola', 'Cola', 1, 22, 5)] },
  { id: 's3', ts: 12, amount: 220, method: 'platform', channel: 'glovo', lines: [line('pizza', 'Pizza', 2, 176, 30), line('salade', 'Salade', 1, 44)] },
  { id: 's4', ts: 13, amount: 55, method: 'cash', channel: 'delivery', lines: [line('cola', 'Cola', 2, 44, 5), { name: 'Livraison zone A', qty: 1, total: 11, kind: 'fee' }] },
  { id: 'r1', ts: 14, amount: -22, method: 'cash', kind: 'refund' },
], {}), netOf: (x) => C.netOf(x) });

await ok('the server margin is the dashboard margin, to the cent, step by step', async () => {
  const r = await get(q('report=margin'), owner);
  assert.equal(r.status, 200, JSON.stringify(r.body));
  const s = r.body.steps;
  near(s.salesTTC, 473, 'sales TTC'); near(s.salesHT, 430, 'sales HT');
  near(s.goods.measured, 140, 'goods measured'); near(s.goods.estimated, 14, 'estimated'); near(s.goods.returned, 7, 'returned'); near(s.goods.total, 147, 'goods');
  near(s.packaging.order, 8, 'per order'); near(s.packaging.items, 13.5, 'per item');
  near(s.commissions.methods, 2.2, 'card'); near(s.commissions.channels, 60, 'glovo');
  near(s.margin, 199.3, 'margin'); near(s.pct, 46.35, 'margin %');
  for (const k of ['salesHT', 'margin', 'pct', 'costedPct']) near(s[k], DASH[k], 'same as the dashboard · ' + k);
  near(s.goods.total, DASH.goods.total, 'same goods'); near(s.packaging.total, DASH.packaging.total, 'same packaging');
  near(s.commissions.total, DASH.commissions.total, 'same commissions');
  assert.match(r.body.headline.fr, /Marge réelle : 199\sMAD, soit 46\s% des ventes HT/);
  assert.ok(r.body.headline.en && r.body.headline.ar, 'three languages');
});

await ok('by channel and by product, like the drawer', async () => {
  const s = (await get(q('report=margin'), owner)).body.steps;
  const ch = Object.fromEntries(s.byChannel.map((c) => [c.channel, c]));
  near(ch.dining.margin, 62.8, 'dining'); near(ch.takeaway.margin, 58.5, 'takeaway'); near(ch.glovo.margin, 55, 'glovo'); near(ch.delivery.margin, 36, 'delivery');
  assert.equal(ch.glovo.n, 1); assert.equal(ch.takeaway.n, 1);
  const pr = Object.fromEntries(s.byProduct.map((p) => [p.key, p]));
  near(pr.pizza.margin, 188, 'pizza'); assert.equal(pr.salade.goods, null, 'unknown cost stays unknown');
  assert.ok(!s.byProduct.some((p) => /Livraison/.test(p.name)), 'a delivery fee is not a product');
});

await ok('the summary tiles carry the same real margin', async () => {
  const k = (await get(q('report=summary'), owner)).body.totals.cur;
  assert.equal(k.margin, 19930); assert.equal(k.marginPct, 46.3); assert.equal(k.cogs, 14700);
  assert.equal(k.salesHT, 43000); assert.equal(k.packaging, 2150); assert.equal(k.commissions, 6220);
});

await ok('two locations: their sum, each with its own packaging', async () => {
  const r = await get(q('report=margin&site=all'), owner);
  const casa = r.body.perSite.find((x) => x.merchant === 'mg-casa').steps, rabat = r.body.perSite.find((x) => x.merchant === 'mg-rabat').steps;
  near(rabat.packaging.total, 10, 'Rabat: 10 MAD per delivery'); near(rabat.margin, 100 / 1.1 - 40 - 10, 'Rabat margin');
  near(r.body.steps.margin, casa.margin + rabat.margin, 'the total is the sum');
  near(r.body.steps.packaging.total, 31.5, 'packaging of both');
  assert.ok(!JSON.stringify(r.body).includes('Secret'), 'another account never shows');
});

await ok('a manager sees no cost nor margin; another merchant stays closed', async () => {
  const r = await get(q('report=margin'), manager);
  assert.equal(r.status, 200); assert.equal(r.body.steps, null); assert.match(r.body.headline.fr, /réservés au patron/);
  const sm = (await get(q('report=summary'), manager)).body.totals.cur;
  assert.equal(sm.margin, null); assert.equal(sm.cogs, null);
  assert.equal((await get('merchant=other&report=margin&from=' + DAY + '&to=' + DAY, owner)).status, 403);
});

await ok('too few costs known: no margin, and the sentence says why', async () => {
  sale({ id: 'big', c: 200000, method: 'cash', ts: at(15), channel: 'dining', lines: [L('menu', 'Menu', 10, 2000)] });
  try {
    const r = await get(q('report=margin'), owner);
    assert.equal(r.body.steps.margin, null); assert.equal(r.body.steps.tooFew, true);
    assert.match(r.body.headline.fr, /n’est connu que sur \d+\s% des ventes/);
    near(r.body.steps.commissions.total, 62.2, 'commissions are still said');
    assert.equal((await get(q('report=summary'), owner)).body.totals.cur.margin, null, 'no margin tile either');
  } finally { sql.prepare("DELETE FROM sales WHERE id = 'big'").run(); }
});

await ok('the CSV export says every step, by channel and by product', async () => {
  const request = new Request('https://k.invalid/api/reports?' + q('report=margin&format=csv&lang=fr'), { headers: { Cookie: owner } });
  const res = await route.onRequestGet({ request, env });
  const text = (await res.text()).replace(/^\uFEFF/, '').replace(/"/g, '');
  assert.match(res.headers.get('Content-Type') || '', /text\/csv/);
  for (const re of [/= Ventes HT;430,00;100,0/, /− Marchandises mesurées;-140,00/, /− Emballages par commande;-8,00/, /− Commissions des plateformes;-60,00/,
    /= Marge réelle;199,30;46,3/, /Glovo;1;200,00/, /Salade;1;40,00;coût inconnu/]) assert.match(text, re);
});

await ok('the margin queries prepare on the minimum production schema', () => {
  const prod = new DatabaseSync(':memory:');
  for (const f of listMigrations().filter((x) => Number(x.slice(0, 4)) <= MINIMUM_SCHEMA_VERSION)) prod.exec(fs.readFileSync(path.join(MIGRATIONS_DIR, f), 'utf8'));
  const win = { from: 1, to: 2 };
  const base = baseCte({ sites: [{ buckets: ['a', 'b'], cur: win, prev: win, atSale: true }, { buckets: ['c'], cur: win, prev: win }] });
  for (const x of [MQ.sales(), MQ.parts(), MQ.lines()]) prod.prepare(base.sql + '\n' + x);
});

console.log(`✓ reports-margin · ${n} checks`);
