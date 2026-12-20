#!/usr/bin/env node
/* Kiwi · la marchandise d'une vente restaurant sort une fois, et revient une fois
 *
 *   node tools/restaurant-stock-sale-flow-test.mjs
 *
 * Audit du 1er déc. 2026 (Jon's Burgers, Pasta Corner, Browse) :
 *   · deux caisses sortaient la même vente deux fois (clé locale d'un côté,
 *     clé serveur de l'autre) ;
 *   · une formule et une option ne sortaient rien (itemId du choix, optionIds
 *     perdus entre le panier et le registre) ;
 *   · une addition réglée sur l'app serveur, service fermé, ne sortait rien ;
 *   · un ingrédient sans prix rendait tout le plat muet ;
 *   · une annulation depuis le tableau de bord ou après le Z ne rendait rien.
 *
 * Le chemin est le vrai, bout à bout : receiptLinesFromOrder puis recordSale
 * (caisse A), la file Live Link (queue-store.js), /api/sale, /api/feed,
 * ingestSettledCloudSales (caisse B, service fermé), le registre du stock
 * (inventory-ledger.js) poussé à /api/inventory/movements, et /api/sale/cancel,
 * le tout sur schema.sql dans un SQLite en mémoire. Le code à quatre chiffres
 * ci-dessous est une valeur de banc, inventée pour ce fichier.
 * Branché dans tools/check.js.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import declarations from './js-declarations.cjs';
import { onRequestPost as salePost } from '../functions/api/sale.js';
import { onRequestGet as feedGet } from '../functions/api/feed.js';
import { onRequestPost as cancelPost } from '../functions/api/sale/cancel.js';
import { onRequestGet as movesGet, onRequestPost as movesPost } from '../functions/api/inventory/movements.js';
import { reverseSaleStock, reversalId, movementBelongsToSale } from '../functions/api/_sale-stock-reversal.js';
import { tillToken, TILL_COOKIE } from '../functions/auth/_lib.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const R = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
let checks = 0;
const ok = (cond, label, detail) => { assert.ok(cond, label + (detail ? ' · ' + detail : '')); checks++; console.log('  ✓ ' + label); };
const near = (a, b) => Math.abs(a - b) < 1e-6;

const MERCHANT = 'resto-stock-banc';
const SECRET = 'resto-stock-banc-secret-0123456';
const MANAGER_CODE = '6182';

/* ── Le serveur : schema.sql dans SQLite ─────────────────────────────── */
const sql = new DatabaseSync(':memory:');
sql.exec(R('schema.sql'));
const now0 = Date.now();
sql.prepare('INSERT INTO accounts (id,email,business,salt,hash,created_ts) VALUES (?,?,?,?,?,?)').run('acc-resto', 'o@banc.invalid', 'Resto Banc', 's', 'h', now0);
sql.prepare(`INSERT INTO merchant_config (merchant, features, plan, type, account_id, name, status, updated_ts) VALUES (?,?,?,?,?,?,?,?)`)
  .run(MERCHANT, '{}', 'pro', 'restaurant', 'acc-resto', 'Resto Banc', 'active', now0);
sql.prepare('INSERT INTO staff_pins (id, merchant, pin, name, role, created_ts) VALUES (?,?,?,?,?,?)').run('pin-gerant', MERCHANT, MANAGER_CODE, 'Nadia', 'Manager', now0);
const DB = {
  prepare(query) {
    const statement = sql.prepare(query);
    const bound = (args = []) => ({
      first: async () => statement.get(...args) || null,
      all: async () => ({ results: statement.all(...args) }),
      run: async () => { const r = statement.run(...args); return { success: true, meta: { changes: r.changes } }; },
      runSync: () => { const r = statement.run(...args); return { success: true, meta: { changes: r.changes } }; },
    });
    return { ...bound(), bind: (...args) => bound(args) };
  },
  async batch(statements) {
    sql.exec('BEGIN IMMEDIATE');
    try { const out = statements.map((s) => s.runSync()); sql.exec('COMMIT'); return out; }
    catch (error) { sql.exec('ROLLBACK'); throw error; }
  },
};
const env = { DB, AUTH_SECRET: SECRET };
const TILL = `${TILL_COOKIE}=${await tillToken(SECRET, MERCHANT)}`;
const request = (url, init = {}) => new Request(new URL(url, 'https://kiwi.test'), {
  ...init, headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': '10.0.0.9', ...(init.headers || {}), Cookie: TILL },
});
async function api(url, init = {}) {
  const u = new URL(url, 'https://kiwi.test');
  const method = String(init.method || 'GET').toUpperCase();
  const req = request(u, { method, body: init.body });
  if (u.pathname === '/api/inventory/movements') return method === 'POST' ? movesPost({ request: req, env }) : movesGet({ request: req, env });
  return new Response('{}', { status: 404 });
}
const serverMoves = (where = '1=1', ...args) => sql.prepare(`SELECT * FROM inventory_movements WHERE merchant = ? AND ${where}`).all(MERCHANT, ...args);

/* ── La carte et ses fiches techniques ───────────────────────────────── */
const optRecipe = (stock, qty, name, group, groupName) => ({
  status: 'complete', kind: 'option', name, group, groupName, yield: 1,
  lines: [{ ing: 'stock:' + stock, qty, stock, stockQty: qty }],
});
const COSTS = {
  ingredients: [],
  recipes: {
    it_burger: { status: 'complete', name: 'Burger', yield: 1, lines: [
      { ing: 'stock:pain', qty: 1, stock: 'pain', stockQty: 1 }, { ing: 'stock:steak', qty: 1, stock: 'steak', stockQty: 1 }] },
    /* Fiche complète dont une ligne ne se convertit pas (stockQty: null,
       restaurant-recipes.js) : la paille est sautée, jamais 4 « unités brutes ». */
    it_coca: { status: 'complete', name: 'Coca-Cola', yield: 1, lines: [{ ing: 'stock:coca', qty: 1, stock: 'coca', stockQty: 1 },
      { ing: 'stock:paille', qty: 4, stock: 'paille', stockQty: null }] },
    'opt:oc_cheddar': optRecipe('cheddar', 0.03, 'Cheddar', 'og_sup', 'Supplément'),
    /* Une fiche incomplète : la tomate se convertit, le sel (aucune quantité
       de stock connue) non. Le plat sort sa tomate, seul le sel est sauté. */
    it_salade: { status: 'incomplete', name: 'Salade', yield: 1, lines: [
      { ing: 'stock:tomate', qty: 0.2, stock: 'tomate', stockQty: 0.2 },
      { ing: 'stock:sel', qty: 3, stock: 'sel', stockQty: null }] },
  },
};
const ARTICLES = ['pain', 'steak', 'coca', 'cheddar', 'tomate', 'sel', 'paille'];

/* ── Une caisse : son propre navigateur ──────────────────────────────── */
const LEDGER = R('assets/inventory-ledger.js');
const CONSUMPTION = R('assets/inventory-consumption.js');
const LIVE = R('assets/live-link.js');
const RECEIPTS = R('assets/caisse/receipts.js');
const RECORD = R('assets/caisse-accounting/record-sale.js');
const CLOUD = R('assets/caisse-accounting/cloud-sales.js');

/* stableId, tel que live-link.js le livre : l'id serveur d'une vente. */
const idCtx = vm.createContext({ window: { KiwiSaleIdentity: () => 'x'.repeat(64) }, uid: () => 'uid' });
/* live-link.js est une IIFE : on en sort la seule fonction, telle quelle. */
vm.runInContext(/\n  function stableId\(merchantId, entry\) \{[\s\S]*?\n  \}\n/.exec(LIVE)[0], idCtx);
const stableId = (m, e) => idCtx.stableId(m, e);

function makeTill(name) {
  const memory = new Map();
  const localStorage = { getItem: (k) => (memory.has(k) ? memory.get(k) : null), setItem: (k, v) => memory.set(k, String(v)), removeItem: (k) => memory.delete(k) };
  const posted = [];
  const window = {
    KiwiEnv: { isReal: () => true }, KiwiCloudDoc: { currentSlug: () => MERCHANT },
    KiwiCost: { doc: () => COSTS, of: () => null },
    KiwiTillTenant: { stamp() {}, mismatch: () => false },
    KiwiLive: {
      now: () => Date.now(),
      moneyId: (entry) => stableId(MERCHANT, entry),
      postSale(entry) { posted.push(JSON.parse(JSON.stringify(entry))); return { ok: true, queued: true, id: stableId(MERCHANT, entry) }; },
    },
    addEventListener() {}, dispatchEvent() {},
  };
  const context = vm.createContext({
    window, localStorage, navigator: { onLine: true }, console, URL, Request, Response, AbortController,
    fetch: api, setTimeout() {}, clearTimeout() {}, setInterval() {}, clearInterval() {},
    crypto: globalThis.crypto, CustomEvent: class { constructor(type, init) { this.type = type; this.detail = init && init.detail; } },
  });
  vm.runInContext(LEDGER, context);
  vm.runInContext(CONSUMPTION, context);
  const I = window.KiwiInventory, C = window.KiwiInventoryConsumption;
  /* Le stock d'ouverture, posé par le patron au tableau de bord : la caisse le
     reçoit déjà acquitté (une réception écrite depuis le comptoir est refusée). */
  I.acknowledge(ARTICLES.map((id) => ({ id: `open-${name}-${id}`, itemId: id, qty: 100, unitCost: 2.5, reason: 'receipt', occurredTs: 1000, cursor: 1 })));
  const sold = (id, key) => -I.history(id).filter((r) => r.reason === 'sale' && (!key || (r.meta && r.meta.saleId === key))).reduce((s, r) => s + r.qty, 0);
  const saleRows = (key) => I.history().filter((r) => r.reason === 'sale' && (!key || (r.meta && r.meta.saleId === key)));
  return { name, window, context, localStorage, I, C, posted, sold, saleRows };
}

/* ── 1 · Caisse A encaisse : plat à recette + option, formule, fiche incomplète ── */
const A = makeTill('A');
Object.assign(A.context, {
  mode: 'vrap', vrapEditingNum: null, kdsOrders: [], tables: {}, journal: [], lastSaleId: null, splitState: null,
  currentCashier: { name: 'Banc' }, carteState: { formulaItems: [] }, menuItems: [], catLabels: {},
  lineLabel: (l) => String(l.name || ''), menuLineFind: () => null,
  money: (n) => Math.round((Number(n) || 0) * 100) / 100, minor: (n) => Math.round((Number(n) || 0) * 100),
  activeSaleDiscount: () => null, genRef: () => '1042', attachReceipt() {}, accountActiveDiscount() {},
  persistShift() {}, creditSaleToClient() {}, renderShiftStats() {}, renderJournal() {}, refreshOpenReconciliationModals() {},
  holdSaleLocally: (e) => e, warnSaleHeld() {}, currentMerchantSlug: () => MERCHANT,
  $: () => ({ classList: { contains: () => false } }),
});
vm.runInContext(declarations.declaration(RECEIPTS, 'formulaPartSupplement'), A.context);
vm.runInContext(declarations.declaration(RECEIPTS, 'lineCat'), A.context);
vm.runInContext(declarations.declaration(RECEIPTS, 'receiptLinesFromOrder'), A.context);
vm.runInContext(declarations.declaration(RECORD, 'recordSale'), A.context);

const cart = [
  { id: 'it_burger', name: 'Burger', qty: 2, price: 60, total: 120, opts: [{ g: 'og_sup', c: 'oc_cheddar', cn: 'Cheddar' }] },
  { id: 'it_menu', name: 'Menu burger', qty: 1, price: 85, total: 85, kind: 'formula', formulaUid: 'f1' },
  { id: 'it_burger', name: 'Burger', qty: 1, kind: 'formula-part', formulaUid: 'f1', formulaExtra: 0 },
  { id: 'it_coca', name: 'Coca-Cola', qty: 1, kind: 'formula-part', formulaUid: 'f1', formulaExtra: 0 },
  { id: 'it_salade', name: 'Salade', qty: 1, price: 40, total: 40 },
];
const lines = A.context.receiptLinesFromOrder(cart);
ok(lines.length === 3 && lines[1].formulaChoices.map((c) => c.itemId).join() === 'it_burger,it_coca'
  && lines[0].optionIds && lines[0].optionIds[0] === 'oc_cheddar', 'the receipt lines carry the formula components and the option ids');
const entry = A.context.recordSale(245, 'cash', 'À emporter', 0, lines, null, null, null);
const SERVER_ID = stableId(MERCHANT, entry);
ok(entry.stockKey === SERVER_ID && /^sale-ref-/.test(SERVER_ID), 'the paying till keys its stock on the server id of the sale', SERVER_ID);
ok(entry.lines[1].formulaChoices.every((c) => c.itemId) && entry.lines[0].optionIds[0] === 'oc_cheddar',
  'recordSale keeps the formula choice ids and the option ids on the journal line');
ok(A.sold('pain') === 3 && A.sold('steak') === 3, 'two burgers and the menu burger take three buns and three steaks');
ok(near(A.sold('cheddar'), 0.06), 'the cheddar option takes 0.03 per burger');
ok(A.sold('coca') === 1, 'the menu takes its Coca-Cola');
ok(A.sold('paille') === 0, 'a line whose unit cannot convert (stockQty null) is skipped even in a complete recipe, never the raw quantity');
ok(near(A.sold('tomate'), 0.2) && A.sold('sel') === 0, 'an incomplete recipe still takes its tomato; only the unconvertible salt is skipped');
ok(A.saleRows().every((r) => r.meta && r.meta.saleId === SERVER_ID), 'every movement of the sale names the server id');

/* Le stock part au serveur par le vrai registre. */
await A.I.sync();
ok(serverMoves("reason = 'sale'").length === A.saleRows().length && A.I.status().refused === 0, 'the till pushes its sale movements to /api/inventory/movements');

/* ── 2 · La vente part par la vraie file, /api/sale, puis revient par /api/feed ── */
async function wire(entryToSend) {
  const store = new Map();
  const localStorage = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };
  const window = { localStorage };
  vm.runInNewContext(R('assets/live-link/queue-store.js'), { window, localStorage, console });
  const queue = window.KiwiSaleQueueStore.create({ on: () => true, merchant: () => MERCHANT, tenantHold: () => null,
    stableId: (m, e) => stableId(m, e), serverSession: () => '', pingLocal() {}, flushQueue() {} });
  queue.enqueue(entryToSend);
  const body = JSON.parse(store.get('kiwiSaleQueue') || '[]').find(Boolean);
  const res = await salePost({ request: request('/api/sale', { method: 'POST', body: JSON.stringify(body) }), env, waitUntil() {} });
  return { body, status: res.status };
}
const sent = await wire(A.posted[0]);
ok(sent.status === 200 && sent.body.id === SERVER_ID, 'the sale reaches /api/sale under the same server id', `status ${sent.status}`);
async function feed() {
  const res = await feedGet({ request: request(`/api/feed?merchant=${MERCHANT}&since=0`), env });
  const body = await res.json();
  return body.sales || body.items || [];
}
let rows = await feed();
const feedRow = rows.find((s) => s.id === SERVER_ID);
ok(feedRow && feedRow.lines[1].formulaChoices.map((c) => c.itemId).join() === 'it_burger,it_coca'
  && feedRow.lines[0].options && feedRow.lines[0].options[0].id === 'oc_cheddar', 'the feed gives back the component ids and the option ids');

/* ── 3 · Caisse B relit le flux, service fermé ───────────────────────── */
function makeIngestTill(name) {
  const t = makeTill(name);
  Object.assign(t.context, {
    shiftOpenedAt: null, activeCloudSaleIds: new Set(), journal: [], shift: { tablesPaid: 0 },
    money: (n) => Math.round((Number(n) || 0) * 100) / 100, currentMerchantSlug: () => MERCHANT,
    attachReceipt() {}, persistShift() {}, saveProvisional() {}, renderShiftStats() {}, renderJournal() {},
    refreshOpenReconciliationModals() {}, reconcileCloudSaleInJournal: () => false, $: () => ({ classList: { contains: () => false } }),
  });
  vm.runInContext(declarations.declaration(CLOUD, 'cloudSaleJournalEntry'), t.context);
  vm.runInContext(declarations.declaration(CLOUD, 'ingestSettledCloudSales'), t.context);
  return t;
}
const B = makeIngestTill('B');
B.context.ingestSettledCloudSales(rows);
ok(B.saleRows().length === 0 && Number(B.localStorage.getItem('kiwiStockFeedFrom:' + MERCHANT)) > 0,
  'a till reading the feed for the first time only sets its starting point (nothing retroactive)');
B.localStorage.setItem('kiwiStockFeedFrom:' + MERCHANT, String(Date.now() - 3600000));
B.context.ingestSettledCloudSales(rows);
ok(B.saleRows().length === 0, 'a second till skips a sale another till already took out of stock: no double');

/* Pendant le déploiement, une caisse d'ANCIEN code relit encore la vente sous
   son id serveur (sa ligne de journal, sans `kind` ni identifiants de choix,
   puis record) : chaque mouvement qu'elle écrit porte un id que la caisse A a
   déjà écrit, et la clé primaire du registre n'en garde qu'un. */
{
  const old = makeTill('ancienne');
  old.C.record({ id: feedRow.id, ref: feedRow.receiptRef || feedRow.ref, time: new Date(feedRow.ts),
    lines: feedRow.lines.map((l) => ({ name: l.name, qty: Math.max(1, l.qty), total: l.total, itemId: l.itemId,
      formulaChoices: (l.formulaChoices || []).map((c) => ({ name: c.name, qty: c.qty, total: c.total })) })) });
  const mine = new Set(A.saleRows(SERVER_ID).map((r) => r.id));
  const theirs = old.saleRows(SERVER_ID).map((r) => r.id);
  ok(theirs.length > 0 && theirs.every((id) => mine.has(id)), 'an old-code till reading the same sale only writes movement ids the paying till already wrote');
}

/* ── 4 · Addition réglée sur l'app serveur, après la fermeture du service ── */
const WAITER_ID = 'employee-banc7q-emp';
{
  const waiterSale = {
    id: WAITER_ID, merchant: MERCHANT, amount: 130, amountCents: 13000, method: 'cash', label: 'Table 7', ref: 'T7-1',
    ts: Date.now(), channel: 'dining',
    /* Ce que payments.js › markTablePaid envoie : `i` et `o` quand il les
       connaît, le seul nom sinon (repêché par le nom de la fiche). */
    lines: [
      { name: 'Burger', qty: 1, total: 60, cat: 'Burgers', i: 'it_burger', o: [{ i: 'oc_cheddar', q: 1 }] },
      { name: 'Salade', qty: 1, total: 40, cat: 'Entrées' },
      { name: 'Coca-Cola', qty: 1, total: 30, cat: 'Boissons', i: 'it_coca' },
    ],
  };
  const res = await salePost({ request: request('/api/sale', { method: 'POST', body: JSON.stringify(waiterSale) }), env, waitUntil() {} });
  ok(res.status === 200, 'the waiter app sale is accepted by /api/sale', `status ${res.status}`);
}
rows = await feed();
B.context.ingestSettledCloudSales(rows);
ok(B.sold('pain', WAITER_ID) === 1 && B.sold('steak', WAITER_ID) === 1 && near(B.sold('cheddar', WAITER_ID), 0.03)
  && B.sold('coca', WAITER_ID) === 1, 'a waiter-app bill paid after the Z takes its burger, cheddar and Coca-Cola, service closed');
ok(near(B.sold('tomate', WAITER_ID), 0.2), 'a waiter line with no item id still takes stock by its recipe name');
const waiterRows = B.saleRows(WAITER_ID).length;
ok(B.saleRows(SERVER_ID).length === 0, 'and the counter sale read in the same feed still takes nothing on this till');
/* B pousse ses sorties et relit le registre (il y reçoit celles de A). */
await B.I.sync();
const beforeReplay = B.saleRows().length;
B.context.ingestSettledCloudSales(rows);
ok(B.saleRows().length === beforeReplay && B.saleRows(WAITER_ID).length === waiterRows && B.I.status().refused === 0,
  'reading the feed again takes nothing twice');

/* ── 5 · Annulation côté serveur : exactement un contre-mouvement ─────── */
const cancel = await cancelPost({ env, request: request('/api/sale/cancel', { method: 'POST',
  body: JSON.stringify({ merchant: MERCHANT, id: SERVER_ID, pin: MANAGER_CODE, reason: 'erreur' }) }) });
ok(cancel.status === 200, 'a manager voids the sale through /api/sale/cancel', `status ${cancel.status}`);
const sold = serverMoves("reason = 'sale' AND id IN (" + A.saleRows().map(() => '?').join(',') + ')', ...A.saleRows().map((r) => r.id));
const back = serverMoves("reason = 'sale-reversal'");
ok(back.length === sold.length && sold.every((s) => back.filter((b) => b.reversal_of === s.id).length === 1
  && back.find((b) => b.reversal_of === s.id).qty_milli === -s.qty_milli
  && back.find((b) => b.reversal_of === s.id).id === reversalId(MERCHANT, s.id)),
  'the void writes exactly one reversal per movement, same quantity, under the id the till computes');
ok(serverMoves("reason = 'sale' AND json_extract(meta, '$.saleId') = ?", WAITER_ID).length === waiterRows
  && back.every((b) => serverMoves('id = ?', b.reversal_of).every((s) => JSON.parse(s.meta || '{}').saleId === SERVER_ID)),
  'the waiter sale, voided by nobody, keeps every movement');
const again = await reverseSaleStock(env, MERCHANT, { id: SERVER_ID, ref: sent.body.ref, ts: sent.body.ts }, {});
ok(again.reversed === 0 && serverMoves("reason = 'sale-reversal'").length === back.length, 'replaying the void writes nothing more');

/* La caisse A apprend l'annulation (reconcileVoids) et écrit SON contre-
   mouvement : même id, même contenu, le serveur l'acquitte sans refus. */
A.C.reverse(entry.ref, 'Vente sortie des livres', [entry.id, entry.stockKey, SERVER_ID]);
const tillBack = () => A.I.history().filter((r) => r.reason === 'sale-reversal');
ok(tillBack().length === back.length && tillBack().filter((r) => r.itemId === 'pain').reduce((s, r) => s + r.qty, 0) === 3,
  'the till gives its stock back locally too, one row per movement');
await A.I.sync();
ok(A.I.status().refused === 0 && A.I.status().pending === 0 && tillBack().every((r) => r.cursor > 0)
  && serverMoves("reason = 'sale-reversal'").length === back.length,
  'the till reversal is acknowledged as the same movement: no 409, no « Stock bloqué en caisse » alert, nothing doubled');

/* ── 6 · Lignes écrites avant ce correctif (clé locale) ──────────────── */
{
  const legacy = makeTill('legacy');
  const local = { id: 'sale-0f3c9a7e-1b2d-4c5e-9f00-aa11bb22cc33', ref: '1050', time: new Date(Date.now() - 60000),
    lines: [{ itemId: 'it_burger', name: 'Burger', qty: 1, total: 60 }] };
  legacy.C.record(local);
  await legacy.I.sync();
  const legacyServerId = stableId(MERCHANT, local);
  const res = await reverseSaleStock(env, MERCHANT, { id: legacyServerId, ref: '1050', ts: Date.now() - 60000 }, {});
  ok(res.reversed === 2, 'a movement keyed on the till\'s local id (before this fix) is still found by the server void', JSON.stringify(res));
  const refund = await reverseSaleStock(env, MERCHANT, { id: legacyServerId, ref: '1050', ts: Date.now() - 60000, amount: -60 }, {});
  ok(refund.reversed === 0 && refund.matched === 0, 'voiding a refund gives nothing back (served food never returns to stock)');
  ok(!movementBelongsToSale({ id: 'inv-sale-x', ref_id: '1050', occurred_ts: 1 }, { saleId: 'other', module: 'boutique' }, { id: 'other', ref: '1050', ts: 1 }),
    'boutique and maison movements (meta.module) are never reversed here');
}

/* ── 6 bis · Un jour à plus de 5 000 mouvements ─────────────────────── */
{
  const ts = now0 - 40 * 86400000, add = sql.prepare(`INSERT INTO inventory_movements (id, merchant, item_id, qty_milli, reason, ref_type, ref_id, occurred_ts, meta, srv_ts, created_ts)
    VALUES (?, ?, 'pain', -1000, 'sale', 'sale', ?, ?, ?, ?, 1)`);
  sql.exec('BEGIN');
  for (let i = 0; i < 6000; i++) add.run('inv-sale-busy-' + String(i).padStart(5, '0'), MERCHANT, 'B' + i, ts - 7200000 + (i >> 2), JSON.stringify({ saleId: 'busy-sale-' + i }), ts);
  add.run('inv-sale-zz-mine', MERCHANT, 'MINE', ts, JSON.stringify({ saleId: 'busy-mine' }), ts);
  sql.exec('COMMIT');
  const late = await reverseSaleStock(env, MERCHANT, { id: 'busy-mine', ref: 'MINE', ts }, {});
  ok(late.reversed === 1, 'on a day with more than 5 000 movements the void still finds its own', JSON.stringify(late));
}

/* ── 7 · Le câblage des annulations ──────────────────────────────────── */
ok((R('functions/api/sale/cancel.js').match(/reverseSaleStock\(env, merchant, \{ id, ref: sale\.ref \|\| '', ts: sale\.ts, amount: sale\.amount \}/g) || []).length === 2,
  'both void paths of /api/sale/cancel (void, void-and-reopen) reverse stock server-side');
ok(/if \(action === 'void'\) \{\s*for \(const r of rows\)[^\n]*reverseSaleStock\(env, merchant, r,/.test(R('functions/api/admin/sales.js')),
  'the God mode void reverses stock server-side');

console.log(`restaurant-stock-sale-flow: ${checks} passed, 0 failed`);
