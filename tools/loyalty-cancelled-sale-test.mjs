#!/usr/bin/env node
// A cancelled order never keeps its stamp (owner, 2 Dec 2026). Two holes closed
// in functions/api/clients/_events.js:
//   · a purchase that reaches the server AFTER its sale was voided (an offline
//     till, a slow sync, a void from the console first) earned the full stamp:
//     the void had found nothing to take back, the purchase came later;
//   · a sale that brought in no money (offered, on account) still earns a visit
//     stamp, and its void skipped it because it only took back money.
// Real schema (node:sqlite), real handlers; nothing leaves the machine.
import assert from 'node:assert/strict';
import { walletDb } from './wallet-d1-shim.mjs';
import { applyPurchase, voidSaleLoyalty, restoreSaleLoyalty } from '../functions/api/clients.js';

let n = 0; const ok = async (name, fn) => { await fn(); n++; console.log('  ✓', name); };
const M = 'pasta-corner';
globalThis.fetch = async () => new Response('{}');   // no Wallet card in these worlds; nothing leaves

function world(model = { model: 'visit', visit: { target: 10, reward: 'Lasagna offert' } }) {
  const { DB, sql } = walletDb();
  sql.prepare("INSERT INTO store_docs (merchant, feature, data, rev, updated_ts) VALUES (?, 'fidelity', ?, 1, 1)").run(M, JSON.stringify(model));
  sql.prepare("INSERT INTO clients (merchant, id, name, phone, updated_ts, srv_ts) VALUES (?, 'c1', 'Zaka', '0600000000', 1, 1)").run(M);
  const sale = (id, amount, method, voided = false) => sql.prepare('INSERT INTO sales (id, merchant, amount, amount_cents, method, ref, ts, void_ts) VALUES (?,?,?,?,?,?,?,?)')
    .run(id, M, amount, Math.round(amount * 100), method, '27', Date.now(), voided ? Date.now() : null);
  const client = () => sql.prepare("SELECT stamps, points, visits FROM clients WHERE merchant = ? AND id = 'c1'").get(M);
  const buy = async (saleId, amount, method) => (await applyPurchase({ DB }, M, {
    clientId: 'c1', ref: 'purchase:c1:' + saleId, saleRef: '27', amount, method, items: [{ name: 'Prépare ton Plat', qty: 1, total: amount }],
  })).json();
  return { DB, sql, sale, client, buy, env: { DB } };
}

await ok('control: a paid sale earns its stamp, its void takes it back', async () => {
  const w = world();
  w.sale('sale-a', 115, 'platform');
  await w.buy('sale-a', 115, 'platform');
  assert.equal(w.client().stamps, 1);
  w.sql.prepare("UPDATE sales SET void_ts = ? WHERE id = 'sale-a'").run(Date.now());
  await voidSaleLoyalty(w.env, M, { id: 'sale-a', ref: '27' });
  assert.equal(w.client().stamps, 0);
});

await ok('a purchase arriving after its sale was voided earns no stamp and no points', async () => {
  const w = world();
  w.sale('sale-b', 115, 'platform', true);
  await voidSaleLoyalty(w.env, M, { id: 'sale-b', ref: '27' });   // the void ran first: nothing to take back yet
  const r = await w.buy('sale-b', 115, 'platform');
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.deepEqual([w.client().stamps, w.client().points], [0, 0], 'a cancelled order gives nothing');
  assert.equal((await w.buy('sale-b', 115, 'platform')).replayed, true, 'and the replay stays a replay');
  assert.equal(w.client().stamps, 0);
});

await ok('same for points on an amount programme', async () => {
  const w = world({ model: 'amount', amount: { per: 10, points: 1, target: 100, reward: 'Café' } });
  w.sale('sale-c', 115, 'card', true);
  await w.buy('sale-c', 115, 'card');
  assert.equal(w.client().points, 0);
});

await ok('a sale that brought in no money keeps no stamp once voided, and gets it back if restored', async () => {
  const w = world();
  w.sale('sale-d', 0, 'offert');
  await w.buy('sale-d', 0, 'offert');
  assert.equal(w.client().stamps, 1, 'a visit stamp, money or not (the programme counts visits)');
  w.sql.prepare("UPDATE sales SET void_ts = ? WHERE id = 'sale-d'").run(Date.now());
  assert.equal(await voidSaleLoyalty(w.env, M, { id: 'sale-d', ref: '27' }), 1);
  assert.equal(w.client().stamps, 0, 'the cancelled visit takes its stamp back');
  assert.equal(await voidSaleLoyalty(w.env, M, { id: 'sale-d', ref: '27' }), 1, 'a retried void replays');
  assert.equal(w.client().stamps, 0, 'and takes nothing twice');
  w.sql.prepare("UPDATE sales SET void_ts = NULL WHERE id = 'sale-d'").run();
  await restoreSaleLoyalty(w.env, M, { id: 'sale-d', ref: '27' });
  assert.equal(w.client().stamps, 1, 'back in the books, back on the card');
});

await ok('the server stores the till sale as sale-ref-<hash>-<tail>: a voided one is still found', async () => {
  const w = world();
  const device = 'sale-ord-mx65ly2b-jnt504sc';
  w.sale('sale-ref-7dfa0965-' + device, 115, 'platform', true);
  const r = await w.buy(device, 115, 'platform');
  assert.equal(r.ok, true);
  assert.equal(w.client().stamps, 0, 'Pasta Corner #27: the void is seen through the server id');
});

await ok('a void named by the server id takes the stamp back even when the ticket number repeats', async () => {
  const w = world();
  const device = 'sale-ord-abcdef12-zz9900yy';
  w.sale('sale-ref-11111111-' + device, 115, 'platform');
  w.sale('sale-other-day', 90, 'cash');   // another day's ticket #27
  await w.buy(device, 115, 'platform');
  assert.equal(w.client().stamps, 1);
  w.sql.prepare("UPDATE sales SET void_ts = ? WHERE id = ?").run(Date.now(), 'sale-ref-11111111-' + device);
  assert.equal(await voidSaleLoyalty(w.env, M, { id: 'sale-ref-11111111-' + device, ref: '27' }), 1);
  assert.equal(w.client().stamps, 0);
});

await ok('the sale book unreadable: the purchase is refused (the till retries), never credited blind', async () => {
  const w = world();
  const DB = { prepare(q) { if (/WHEN void_ts > 0/.test(q)) throw new Error('D1 down'); return w.DB.prepare(q); }, batch: (l) => w.DB.batch(l) };
  const res = await applyPurchase({ DB }, M, { clientId: 'c1', ref: 'purchase:c1:sale-x', saleRef: '27', amount: 50, method: 'cash', items: [] });
  assert.equal(res.status, 503);
  assert.equal(w.client().stamps, 0);
});

console.log('✓ loyalty-cancelled-sale: ' + n + ' cases');
