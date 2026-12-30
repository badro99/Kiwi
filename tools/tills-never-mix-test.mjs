#!/usr/bin/env node
/* Une caisse ne montre, ne compte et n'imprime que ce qu'elle a vendu. Le
 * tableau de bord seul réunit tout (propriétaire, 30 décembre 2026).
 *
 * Santos Store a deux caisses : les livraisons à l'étage, la boutique en bas.
 * Les onze livraisons du jour s'affichaient dans « Réimprimer » de la caisse du
 * bas, et entraient dans son total. Le flux, le tiroir et le Z sont tenus par
 * till-own-drawer-test.mjs et two-tills-day-report-test.mjs ; ici, tout le
 * reste de l'écran : la liste à réimprimer, les compteurs des autres métiers,
 * les retours (le numéro exact d'un reçu, jamais une liste), les ventes par
 * vendeur de la clôture. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { DatabaseSync } from 'node:sqlite';
import caisseTestSource from './caisse-test-source.cjs';
import * as commissions from '../functions/api/commissions.js';
import { TILL_COOKIE, tillDeviceToken, makeSession, SESS_COOKIE } from '../functions/auth/_lib.js';

const ROOT = path.resolve(import.meta.dirname, '..'), read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
let passed = 0;
const check = async (label, run) => { await run(); passed++; console.log('  ✓ ' + label); };
const now = Date.now();

/* ── Les métiers qui encaissent par KiwiPosSale (épicerie, fast-food…) ── */
const store = new Map(); let sales = [];
const localStorage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k), key: (i) => [...store.keys()][i] ?? null, get length() { return store.size; } };
const document = { hidden: false, addEventListener() {}, dispatchEvent() {}, querySelector: () => null, querySelectorAll: () => [], getElementById: () => null, createElement: () => ({ style: {}, classList: { add() {} }, appendChild() {}, setAttribute() {}, addEventListener() {} }), body: { appendChild() {} }, head: { appendChild() {} } };
const window = { localStorage, KiwiLive: { merchant: () => 'santos-test', postSale() {} }, KiwiEnv: { isReal: () => true }, addEventListener() {},
  KiwiDayReport: { businessDay: () => '2026-12-30', today: () => '2026-12-30', dayBounds: () => ({ from: now - 3600000, to: now + 23 * 3600000 }) } };
window.window = window;
const context = vm.createContext({ console, window, document, localStorage, CustomEvent: class {}, Date, Map, Set, Uint8Array, Promise, URL, AbortController,
  crypto: { getRandomValues: (a) => a }, setTimeout: () => 1, clearTimeout() {}, fetch: async () => ({ ok: true, json: async () => ({ merchant: 'santos-test', sales, voided: [] }) }) });
vm.runInContext(read('assets/pos-sale.js'), context); vm.runInContext(read('assets/pos-reprint.js'), context);
const POS = window.KiwiPosSale, row = (id, ref, amount, method, more) => ({ cursor: +ref, id, amount, method, label: 'Ticket ' + ref, ref, ts: now, lines: [{ name: 'Jean', qty: 1, total: amount }], ...more });

await check('les compteurs du jour : ses ventes et l\'app serveur, rien d\'une autre caisse', async () => {
  sales = [row('up-1', '68001', 300, 'cash', { otherTill: true }), row('emp-1', '900', 80, 'card')];
  await POS.sync('fastfood');
  assert.deepEqual({ ...POS.totals('fastfood') }, { total: 80, cash: 0, card: 80, other: 0, count: 1 });
});
await check('une vente d\'une autre caisse déjà importée avant ce changement ressort de la caisse', async () => {
  sales = [row('up-2', '68002', 500, 'cash'), row('emp-1', '900', 80, 'card')];
  await POS.sync('fastfood'); assert.equal(POS.totals('fastfood').total, 580);
  sales = sales.map((s) => (s.id === 'up-2' ? { ...s, otherTill: true } : s));
  await POS.sync('fastfood'); assert.equal(POS.totals('fastfood').total, 80);
});
await check('« Réimprimer » : les tickets de cette caisse seule, même si son journal garde les autres', async () => {
  const ticket = (ref, more) => ({ ts: now, total: 10, method: 'cash', label: 'Vente', ref, lines: [{ name: 'Jean', qty: 1, total: 10 }], ...more });
  window.KiwiPosReprint.provide('boutique', () => [ticket('68501'), ticket('68001', { otherTill: true })]);
  assert.deepEqual([...window.KiwiPosReprint.rows('boutique')].map((r) => r.ref), ['68501']);
});

/* ── Restaurant : la liste des retours ── */
await check('retour : la liste est la sienne ; un reçu de l\'autre caisse se trouve par son numéro exact', () => {
  const env = vm.createContext({ refundState: { search: '' }, refundableLeft: () => 1, storeIsReal: () => true,
    journal: [{ id: 'a', ref: '67508', amount: 50, time: new Date(now) }, { id: 'b', ref: '68001', amount: 90, time: new Date(now), otherTill: true }] });
  vm.runInContext(caisseTestSource.declarations('refundableJournal') + '\nglobalThis.list = refundableJournal;', env);
  const asked = (q) => { env.refundState.search = q; return [...env.list()].map((e) => e.id); };
  assert.deepEqual(asked(''), ['a']);
  assert.ok(!asked('680').includes('b'), 'un début de numéro ne montre pas l\'autre caisse');
  assert.ok(asked(' 68001 ').includes('b'), 'le numéro exact, oui');
});
await check('boutique et maison : même règle, et l\'autre caisse est nommée', () => {
  const Z = new Function(read('assets/pos-boutique/z-split.js').replace(/^export \{[^}]*\};?\s*$/m, '') + '\nreturn { zMine, zShown };')();
  const mine = { id: '68501' }, other = { id: '68001', remote: true, otherTill: true };
  assert.deepEqual(Z.zMine([mine, other]), [mine]);
  assert.ok(Z.zShown(mine, '') && !Z.zShown(other, '') && !Z.zShown(other, '680') && Z.zShown(other, '68001'));
  for (const v of ['boutique', 'maison']) assert.match(read(`assets/pos-${v}/checkout.js`), /zOther\(s\)[^\n]*Autre caisse/);
});

/* ── « Ventes par vendeur » sur la clôture ── */
const sql = new DatabaseSync(':memory:'); sql.exec(read('schema.sql'));
const SHOP = 'santos-test', SECRET = 'tills-never-mix-fixture-only', A = 'term_mixA0000000000001', B = 'term_mixB0000000000002';
sql.prepare("INSERT INTO accounts (id, email, business, salt, hash, created_ts, status) VALUES ('acc-m', 'owner@mix.invalid', 'Mix', 'x', 'y', ?, 'active')").run(now);
sql.prepare("INSERT INTO merchant_config (merchant, features, status, account_id, plan, updated_ts) VALUES (?, '{\"sellerCommissions\":true}', 'active', 'acc-m', 'ultra', ?)").run(SHOP, now);
const ins = sql.prepare("INSERT INTO sales (id, merchant, amount, amount_cents, method, label, ref, ts, seller_id, seller_name, written_by) VALUES (?, ?, ?, ?, 'cash', 'Vente', ?, ?, ?, ?, ?)");
ins.run('m1', SHOP, 100, 10000, '1', now, 's1', 'Siham', 'till:' + A); ins.run('m2', SHOP, 40, 4000, '2', now, 's2', 'Nora', 'till:' + B);
ins.run('m3', SHOP, 7, 700, '3', now, 's2', 'Nora', 'shared:' + B); ins.run('m4', SHOP, 5, 500, '4', now, 's1', 'Siham', 'employee');
const DB = { prepare(q) { let a = []; return { bind(...v) { a = v; return this; }, async all() { return { results: sql.prepare(q).all(...a) }; }, async first() { return sql.prepare(q).get(...a) ?? null; }, async run() { const r = sql.prepare(q).run(...a); return { success: true, meta: { changes: Number(r.changes) } }; } }; }, async batch(l) { const out = []; for (const s of l) out.push(await s.all()); return out; } };
const env = { DB, AUTH_SECRET: SECRET }, today = new Date(now - 5 * 3600000).toISOString().slice(0, 10);
const ask = async (cookie, extra) => { const r = await commissions.onRequestGet({ env, request: new Request(`https://kiwi.test/api/commissions?merchant=${SHOP}&from=${today}&to=${today}${extra}`, { headers: { Cookie: cookie } }) }); assert.equal(r.status, 200); return r.json(); };
const cents = (r) => Object.fromEntries(r.sellers.map((s) => [s.name, s.salesCents]).filter((x) => x[1]));
await check('ventes par vendeur : la clôture d\'une caisse, puis le tableau de bord entier', async () => {
  const till = `${TILL_COOKIE}=${await tillDeviceToken(SECRET, SHOP, 0, A)}`, owner = `${SESS_COOKIE}=${await makeSession('acc-m', SECRET)}`;
  assert.deepEqual(cents(await ask(till, '&till=1')), { Siham: 10500 });
  assert.deepEqual(cents(await ask(owner, '')), { Siham: 10500, Nora: 4700 });
  assert.match(read('assets/pos-boutique/seller-day.js'), /'&to=' \+ day \+ '&till=1'/);
});

console.log(`✓ tills-never-mix : ${passed} contrôles`);
