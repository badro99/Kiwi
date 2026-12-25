#!/usr/bin/env node
/* « 2 pour 1 » à une table, tour après tour, contre la vraie file (functions/api/order/queue.js) et une
 * vraie base SQLite.
 *   node tools/table-deals-rounds-test.mjs
 *
 * Défauts du 25 décembre 2026 :
 *   · le téléphone du serveur annonçait le second thé offert (total 15), l'envoi le facturait (30) : le
 *     serveur Kiwi ne comptait que le tour en cours, contre la décision du 2 décembre (une offre compte
 *     les tours d'une table) ;
 *   · un tour qui n'est que le plat offert vaut 0 et était refusé (bad-total) ;
 *   · envoyée par la caisse, la ligne perdait la marque de l'offre : le thé suivant repartait gratuit ;
 *   · « + » sur le plat offert en ajoutait un autre à 0. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import * as queueRoute from '../functions/api/order/queue.js';
import { tillToken, TILL_COOKIE } from '../functions/auth/_lib.js';

const sql = new DatabaseSync(':memory:');
sql.exec(fs.readFileSync(new URL('../schema.sql', import.meta.url), 'utf8'));
const merchant = 'tours-essai', secret = 'synthetic-rounds-secret', now = Date.now();
const DB = {
  prepare(query) { let args = []; return {
    bind(...values) { args = values.map((v) => (v === undefined ? null : v)); return this; },
    async first() { return sql.prepare(query).get(...args) || null; },
    async all() { return { results: sql.prepare(query).all(...args) }; },
    async run() { return { meta: { changes: sql.prepare(query).run(...args).changes } }; },
    now() { return { meta: { changes: sql.prepare(query).run(...args).changes } }; },
  }; },
  async batch(statements) {
    sql.exec('BEGIN IMMEDIATE');
    try { const out = statements.map((s) => s.now()); sql.exec('COMMIT'); return out; }
    catch (e) { sql.exec('ROLLBACK'); throw e; }
  },
};
const env = { DB, AUTH_SECRET: secret };
const carte = (deals) => JSON.stringify({ cats: [{ id: 'boissons', name: 'Boissons' }], deals,
  items: [{ id: 'the', name: 'Thé', price: 15, catId: 'boissons' }, { id: 'jus', name: 'Jus', price: 22.5, catId: 'boissons' }, { id: 'eau', name: 'Eau', price: 0, catId: 'boissons' }] });
const publie = (deals) => sql.prepare('INSERT OR REPLACE INTO menus(merchant,name,type,data,updated_ts) VALUES (?,?,?,?,?)').run(merchant, 'Essai', 'restaurant', carte(deals), now);
publie([{ id: 'd1', name: 'Thé 2 pour 1', buy: 1, get: 1, off: 100, items: ['the'], createdAt: 1 }]);
sql.prepare("INSERT INTO merchant_config(merchant,features,type,name,status,updated_ts) VALUES (?, '{}', 'restaurant', 'Essai', 'active', ?)").run(merchant, now);
sql.prepare("INSERT INTO store_docs(merchant,feature,data,rev,updated_ts) VALUES (?,'floorplan',?,1,?)")
  .run(merchant, JSON.stringify({ tables: ['1', '2', '3', '4', '5'].map((id) => ({ id, num: id })) }), now);
const cookie = `${TILL_COOKIE}=${await tillToken(secret, merchant)}`;
async function post(body) {
  const request = new Request('https://kiwi.test/api/order/queue', { method: 'POST',
    headers: { Cookie: cookie, 'Content-Type': 'application/json' }, body: JSON.stringify({ merchant, ...body }) });
  const res = await queueRoute.onRequestPost({ env, request, waitUntil() {} });
  return { status: res.status, ...(await res.json()) };
}
let k = 0;
const tour = (table, ...ids) => post({ create: true, mode: 'table', table, ref: 'tour-' + (++k), lines: ids.map((id) => ({ id, qty: 1, uid: 'u' + (++k) })) });
const row = (id) => sql.prepare('SELECT total, lines, status FROM orders WHERE id = ?').get(id);
const dit = (id) => JSON.parse(row(id).lines).map((l) => `${l.qty}×${l.name} ${l.unitPrice}${l.promo ? ' ' + l.promo.badge : ''}`).join(' + ');
let n = 0;
const ok = async (label, fn) => { await fn(); n++; console.log('  ✓ ' + label); };

await ok('le serveur : 15, puis 0, puis 15, comme le téléphone et la caisse', async () => {
  const a = await tour('1', 'the'), b = await tour('1', 'the'), c = await tour('1', 'the');
  assert.deepEqual([a, b, c].map((r) => [r.status, r.total]), [['accepted', 15], ['accepted', 0], ['accepted', 15]]);
  assert.equal(dit(b.id), '1×Thé 0 2 pour 1', 'le tour offert est en cuisine, avec sa marque');
  assert.deepEqual([JSON.parse(row(b.id).lines)[0].promo.before, JSON.parse(row(b.id).lines)[0].promo.deal], [15, true]);
});
await ok('la table d’à côté repart de zéro', async () => { assert.equal((await tour('2', 'the')).total, 15); });
await ok('la table libérée puis reprise aussi : une visite ne compte pas pour la suivante', async () => {
  assert.equal((await tour('3', 'the')).total, 15);
  sql.prepare("UPDATE table_sessions SET status = 'closed', closed_ts = ? WHERE merchant = ? AND table_no = '3'").run(Date.now(), merchant);
  sql.prepare("UPDATE orders SET paid_ts = ? WHERE merchant = ? AND table_no = '3'").run(Date.now(), merchant);
  assert.equal((await tour('3', 'the')).total, 15);
});
await ok('un plat à 0 sans offre ne passe toujours pas pour une commande', async () => {
  const r = await tour('2', 'eau');
  assert.deepEqual([r.status, r.error], [400, 'bad-total']);
});
await ok('envoyés par la caisse, 15 et 0 gardent la marque : le troisième thé se paie', async () => {
  const caisse = (x, price, promo, id = `ord-${(now + (++k)).toString(36)}-essai${x}`) => post({ create: { id, mode: 'table', table: '4', lines: [{ id: 'the', uid: id + '-l', name: 'Thé', qty: 1, unitPrice: price, ...(promo ? { promo } : {}) }] } });
  const a = await caisse('a', 15), b = await caisse('b', 0, { id: 'd1', name: 'Thé 2 pour 1', badge: '2 pour 1', before: 15, deal: true, autre: 'x' });
  assert.ok(a.ok && b.ok, JSON.stringify([a, b]));
  const seen = sql.prepare("SELECT lines FROM orders WHERE merchant = ? AND table_no = '4' ORDER BY created_ts, number").all(merchant).map((r) => JSON.parse(r.lines)[0]);
  assert.deepEqual(seen[1].promo, { id: 'd1', name: 'Thé 2 pour 1', badge: '2 pour 1', before: 15, deal: true }, 'la marque, sans rien de plus');
  assert.equal('promo' in seen[0], false);
  assert.equal((await tour('4', 'the')).total, 15);
});
await ok('une marque qui n’explique aucune remise est laissée dehors', async () => {
  const r = await post({ create: { id: `ord-${now.toString(36)}-essaic`, mode: 'table', table: '5', lines: [{ id: 'the', uid: 'c-l', name: 'Thé', qty: 1, unitPrice: 15, promo: { id: 'd1', before: 15, deal: true } }] } });
  assert.ok(r.ok, JSON.stringify(r));
  assert.equal('promo' in JSON.parse(sql.prepare("SELECT lines FROM orders WHERE merchant = ? AND table_no = '5'").get(merchant).lines)[0], false);
});
await ok('« + » sur le plat offert en ajoute un au prix de la carte', async () => {
  const a = await tour('2', 'the');               // 2e thé de la table 2 : offert
  assert.equal(a.total, 0);
  const line = JSON.parse(row(a.id).lines)[0];
  const plus = () => post({ editLine: { orderId: a.id, lineId: line.uid, table: '2', qty: 2, requestId: 'edl-essai-000001', actor: 'Essai' } });
  const r = await plus();
  assert.equal(r.status, 200, JSON.stringify(r));
  assert.deepEqual([r.action, r.appendedLine.unitPrice, 'promo' in r.appendedLine], ['appended', 15, false]);
  assert.match(dit(a.id), /^1×Thé 0 2 pour 1 \+ 1×Thé 15$/);
  assert.equal(row(a.id).total, 15);
  await plus(); assert.equal(row(a.id).total, 15, 'le même geste rejoué ne compte qu’une fois');
  const cooking = JSON.parse(row(a.id).lines); cooking[0].stationAccepted = true;
  sql.prepare('UPDATE orders SET lines = ? WHERE id = ?').run(JSON.stringify(cooking), a.id);
  const again = await post({ editLine: { orderId: a.id, lineId: line.uid, table: '2', qty: 2, requestId: 'edl-essai-000002', actor: 'Essai' } });
  assert.equal(again.status, 200, JSON.stringify(again)); assert.equal(row(a.id).total, 30, 'en préparation, même règle');
});
await ok('sans offre sur la carte, rien ne change et les tours d’avant ne sont pas relus', async () => {
  publie([]);
  const read = DB.prepare; let reads = 0;
  DB.prepare = (q) => { if (/JOIN table_sessions s ON s\.id = o\.session_id/.test(q) && /o\.paid_ts IS NULL AND o\.status <> 'rejected' ORDER BY o\.created_ts LIMIT 40/.test(q)) reads++; return read(q); };
  assert.equal((await tour('5', 'the')).total, 15); assert.equal(reads, 0);
  DB.prepare = read;
});
console.log(`table-deals-rounds: ${n} passed`);
