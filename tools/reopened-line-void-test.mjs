#!/usr/bin/env node
/* Retirer un plat d'une note rouverte, sur les vraies routes et une vraie base (SQLite).
 *
 *   node tools/reopened-line-void-test.mjs
 *
 * Une vente annulée puis rouverte revient sur une visite neuve ; ses commandes
 * restent payées, sous l'ancienne. Le plat à retirer était « order-not-found »,
 * et restait sur l'addition, code du responsable accepté ou non (24 déc. 2026,
 * functions/api/order/_reopened-lines.js). Ce qui doit tenir :
 *  · le plat part de sa commande, avec une trace au nom de la personne, et le
 *    téléphone du serveur affiche le nouveau montant ;
 *  · un plat vendu sans passer par la cuisine laisse sa trace, jamais plus que vendu ;
 *  · la note se corrige à SA table, tant qu'elle y est ouverte : nommer une
 *    autre table ouverte, ou une note déjà réglée, est refusé ;
 *  · l'accord du patron pour un plat ne sert pas à en retirer un autre. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { onRequestPost as cancel } from '../functions/api/sale/cancel.js';
import { onRequestPost as sale } from '../functions/api/sale.js';
import { onRequestPost as queue, reopenedFloorBills } from '../functions/api/order/queue.js';
import { reopenedLines } from '../functions/api/order/_reopened-lines.js';
import { tillToken, TILL_COOKIE, tillActorProof } from '../functions/auth/_lib.js';

const sql = new DatabaseSync(':memory:');
sql.exec(fs.readFileSync(new URL('../schema.sql', import.meta.url), 'utf8'));
const SHOP = 'reopened-fixture', secret = 'synthetic-reopened-secret', now = Date.now();
const DB = {
  prepare(query) { let args = []; return {
    bind(...values) { args = values.map((v) => (v === undefined ? null : v)); return this; },
    first() { return sql.prepare(query).get(...args) || null; },
    all() { return { results: sql.prepare(query).all(...args) }; },
    run() { return { meta: { changes: sql.prepare(query).run(...args).changes } }; },
  }; },
  batch(statements) {
    sql.exec('BEGIN IMMEDIATE');
    try { const out = statements.map((s) => s.run()); sql.exec('COMMIT'); return out; } catch (e) { sql.exec('ROLLBACK'); throw e; }
  },
};
const env = { DB, AUTH_SECRET: secret };
sql.prepare("INSERT INTO merchant_config(merchant,features,type,name,status,updated_ts) VALUES (?, '{}', 'restaurant', 'Fixture', 'active', ?)").run(SHOP, now);
sql.prepare("INSERT INTO staff_pins(id,merchant,pin,name,role,created_ts) VALUES ('fixture-manager', ?, '2468', 'Fixture Manager', 'manager', ?)").run(SHOP, now);
sql.prepare("INSERT INTO store_docs(merchant,feature,data,rev,updated_ts) VALUES (?,'floorplan',?,1,?)").run(SHOP, JSON.stringify({ tables: ['1', '2', '3', '4', '5'].map((id) => ({ id, num: id })) }), now);
const cookie = `${TILL_COOKIE}=${await tillToken(secret, SHOP)}`;
const person = await tillActorProof(secret, SHOP, { id: 'fixture-manager', name: 'Fixture Manager', role: 'manager' });
const owner = await tillActorProof(secret, SHOP, { id: 'owner-approval', name: 'Propriétaire', role: 'owner' });
async function post(route, body) {
  const request = new Request('https://kiwi.test/api/x', { method: 'POST', headers: { Cookie: cookie, 'Content-Type': 'application/json' }, body: JSON.stringify({ merchant: SHOP, ...body }) });
  const r = await route({ env, request, waitUntil() {} });
  return { status: r.status, body: await r.json() };
}
let seq = 0;
const tag = () => String(++seq).padStart(4, '0');
/* Une table servie, réglée, puis sa vente annulée et rouverte : { sale, session, order }. */
async function reopenedTable(table, dishes, { cooked = true } = {}) {
  const n = tag(), visit = 'tsx-visit-' + n, saleId = 'sale-fixture-' + n, order = 'ord-fixture-' + n, total = dishes.reduce((s, d) => s + d.qty * d.unitPrice, 0);
  sql.prepare("INSERT INTO table_sessions(id,merchant,mode,table_no,status,closed_by,opened_ts,seen_ts,closed_ts) VALUES (?,?,'table',?,'closed','service-payment',?,?,?)").run(visit, SHOP, table, now - 60000, now - 60000, now - 1000);
  if (cooked) sql.prepare("INSERT INTO orders(id,merchant,number,mode,table_no,status,lines,total,session_id,paid_ts,created_ts,updated_ts) VALUES (?,?,?,'table',?,'accepted',?,?,?,?,?,?)").run(order, SHOP, seq, table, JSON.stringify(dishes), total, visit, now - 1500, now - 50000, now - 1500);
  sql.prepare("INSERT INTO sales(id,merchant,amount,amount_cents,method,label,ref,ts,session_id,lines,channel) VALUES (?,?,?,?,'cash',?,?,?,?,?,'dining')")
    .run(saleId, SHOP, total, total * 100, 'Table ' + table, 'Table ' + table, now - 2000, visit, JSON.stringify(dishes.map((d) => ({ n: d.name, i: d.id, q: d.qty, t: d.qty * d.unitPrice }))));
  const r = await post(cancel, { id: saleId, pin: '2468', source: 'cashier', reopen: true, reopenTable: table, covers: 2 });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  return { sale: saleId, session: r.body.sessionId, order };
}
const dish = (uid, name, unitPrice, qty = 1) => ({ uid, id: 'p_' + name.toLowerCase(), name, qty, unitPrice });
let gesture = 0;
const take = (table, d, note, extra = {}) => post(queue, { actorProof: person, ...extra, voidLine: { table, reopened: { sale: note.sale, session: note.session }, immediate: true,
  requestId: extra.requestId || 'voi-0123456789abcdef-' + (++gesture), lineId: d.uid, itemId: d.id, name: d.name, qty: 1, reason: 'item_cancelled' } });
const lines = (id) => JSON.parse(sql.prepare('SELECT lines FROM orders WHERE id = ?').get(id).lines).map((l) => `${l.qty} ${l.name}`).join(', ');
const voids = (id) => sql.prepare('SELECT item_name, qty, actor, table_no FROM kitchen_voids WHERE order_id = ? ORDER BY created_ts, id').all(id).map((v) => ({ ...v }));
const due = async (note, table) => (await reopenedLines.current(env, SHOP, await reopenedFloorBills(env, SHOP, [{ id: note.session, table }], Date.now())))[0].amountCents;

let passed = 0;
async function check(label, run) { await run(); passed++; console.log('  ✓ ' + label); }
const TAJINE = dish('u-taj', 'Tajine', 70), TEA = dish('u-the', 'Thé', 15, 2);

console.log('■ Un plat retiré d\'une note rouverte');

await check('le plat part de sa commande, une trace au nom de la personne, le serveur voit le nouveau montant', async () => {
  const note = await reopenedTable('1', [TAJINE, TEA]);
  assert.equal(await due(note, '1'), 10000);
  const r = await take('1', TEA, note);
  assert.deepEqual([r.status, r.body.reopened, r.body.directVoid, r.body.orderId], [200, true, true, note.order], JSON.stringify(r.body));
  assert.equal(lines(note.order), '1 Tajine, 1 Thé');
  assert.deepEqual(voids(note.order), [{ item_name: 'Thé', qty: 1, actor: 'Fixture Manager', table_no: '1' }]);
  assert.equal(await due(note, '1'), 8500);
});

await check('le même geste rejoué ne retire pas une seconde fois', async () => {
  const note = await reopenedTable('2', [TAJINE, TEA]), requestId = 'voi-fedcba9876543210-same';
  await take('2', TEA, note, { requestId });
  const again = await take('2', TEA, note, { requestId });
  assert.deepEqual([again.status, again.body.replayed], [200, true]);
  assert.equal(lines(note.order), '1 Tajine, 1 Thé');
  assert.equal(voids(note.order).length, 1);
});

await check('un plat vendu sans la cuisine : sa trace, jamais plus que vendu', async () => {
  const note = await reopenedTable('3', [TEA], { cooked: false });
  const one = await take('3', TEA, note), two = await take('3', TEA, note), three = await take('3', TEA, note);
  assert.deepEqual([one.status, two.status, three.status, three.body.error], [200, 200, 409, 'line-not-on-order']);
  assert.equal(voids(note.sale).reduce((n, v) => n + v.qty, 0), 2);
  assert.equal(await due(note, '3'), 0);

  await check('… et l\'accord du patron n\'y sert pas : il vaut pour une ligne de commande', async () => {
    const r = await take('3', TEA, note, { actorProof: owner });
    assert.deepEqual([r.status, r.body.error], [403, 'owner-approval-invalid']);
    assert.equal(voids(note.sale).length, 2);
  });
});

await check('nommer une autre table ouverte est refusé : la note se corrige à la sienne', async () => {
  const mine = await reopenedTable('4', [TAJINE]), other = await reopenedTable('5', [TEA], { cooked: false });
  const r = await take('5', TAJINE, { sale: mine.sale, session: other.session });
  assert.deepEqual([r.status, r.body.error], [409, 'visit-closed']);
  assert.equal(lines(mine.order), '1 Tajine');
  const s = await take('4', TEA, { sale: other.sale, session: mine.session });
  assert.deepEqual([s.status, s.body.error], [409, 'visit-closed']);
  assert.equal(voids(other.sale).length, 0);

  await check('une fois réglée de nouveau, la note ne se corrige plus', async () => {
    const paid = await post(sale, { id: 'sale-again-' + tag(), table: '4', session: mine.session, ref: 'Table 4', amountCents: 7000, method: 'card', ts: now, lines: [{ n: 'Tajine', q: 1, t: 70 }] });
    assert.equal(paid.status, 200, JSON.stringify(paid.body));
    const late = await take('4', TAJINE, mine);
    assert.deepEqual([late.status, late.body.error], [409, 'visit-closed']);
    assert.equal(lines(mine.order), '1 Tajine');
  });
});

await check('sans le code d\'une personne, rien ne part', async () => {
  const note = await reopenedTable('4', [TAJINE]);
  const r = await take('4', TAJINE, note, { actorProof: undefined });
  assert.deepEqual([r.status, r.body.error], [403, 'operator-proof-required']);
  assert.equal(lines(note.order), '1 Tajine');
});

console.log(`\n✓ reopened-line-void : ${passed} cas`);
