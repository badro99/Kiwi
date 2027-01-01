// What a customer was given: months, lines, cancelled sales, and the one re-read of installed apps.
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { migrated } from './fixtures/migrated-tables.cjs';
import { makeSession, sessionCookie } from '../functions/auth/_lib.js';
import { onRequestGet } from '../functions/api/clients.js';
import { GIFTS_FROM } from '../functions/api/_client-gifts.js';
import { serverSaleId } from '../functions/api/_store-credit-ledger.js';
import { giftCost, giftRows, giftTicket, giftLine } from '../assets/client-gifts.js';

const sql = new DatabaseSync(':memory:'); migrated(sql);
const DB = { prepare(q) { let a = []; return { bind(...v) { a = v; return this; }, async first() { return sql.prepare(q).get(...a) || null; }, async all() { return { results: sql.prepare(q).all(...a) }; }, async run() { return { meta: { changes: Number(sql.prepare(q).run(...a).changes) } }; } }; } };
const env = { DB, AUTH_SECRET: 'client-gifts-synthetic-secret' }, M = 'gift-shop', real = Date.now;
const NOW = Date.UTC(2027, 0, 9, 12); Date.now = () => NOW;
try {
  sql.prepare('INSERT INTO accounts(id,email,business,salt,hash,created_ts) VALUES(?,?,?,?,?,?)').run('owner', 'gifts@example.test', 'Fixture', 's', 'h', NOW);
  sql.prepare('INSERT INTO merchant_config(merchant,account_id,features,type,status,updated_ts) VALUES(?,?,?,?,?,?)').run(M, 'owner', '{}', 'epicerie', 'active', NOW);
  const person = (id, srv) => sql.prepare('INSERT INTO clients(merchant,id,name,visits,spend,srv_ts,updated_ts) VALUES(?,?,?,1,0,?,?)').run(M, id, id, srv, srv);
  const sale = (who, key, ts, { paid = 0, gross = null, off = null, lines = [], gone = null, as } = {}) => {
    sql.prepare('INSERT INTO sales(id,merchant,amount,amount_cents,gross_amount_cents,discount_amount_cents,method,ref,ts,lines,void_ts) VALUES(?,?,?,?,?,?,?,?,?,?,?)')
      .run(as || serverSaleId(M, key), M, Math.round(paid / 100), paid, gross, off, paid ? 'cash' : 'complimentary', key, ts, JSON.stringify(lines), gone);
    sql.prepare('INSERT INTO client_purchase_events(merchant,ref,client_id,amount,visits,created_ts,srv_ts,method,items,sale_ref) VALUES(?,?,?,?,1,?,?,?,?,?)')
      .run(M, `purchase:${who}:${key}`, who, paid / 100, ts, 50, paid ? 'espèces' : 'offert', JSON.stringify(lines.map((l) => ({ name: l.n, qty: l.q, total: l.t }))), key.slice(-4));
  };
  person('dar', 50); person('sara', 60);
  const jan = Date.UTC(2027, 0, 3, 10), oil = { n: 'Huile', i: 'oil', q: 2, t: 0, of: 21.5 }, kg = { n: 'Tomates', i: 'tom', q: 0.75, t: 0, of: 8 };
  sale('dar', 'sale-00000000-0000-4000-8000-000000000001', jan, { gross: 4300, off: 4300, lines: [oil] });
  sale('dar', 'sale-00000000-0000-4000-8000-000000000002', jan + 1000, { gross: 600, off: 600, lines: [kg], as: 'sale-00000000-0000-4000-8000-000000000002' });
  sale('dar', 'sale-00000000-0000-4000-8000-000000000003', Date.UTC(2027, 0, 1, 2), { gross: 1000, off: 1000, lines: [{ ...oil, q: 1, of: 10 }] });          // 2 am on the 1st: still December's day
  sale('dar', 'sale-00000000-0000-4000-8000-000000000004', jan + 2000, { paid: 700, lines: [{ n: 'Sucre', i: 'sug', q: 1, t: 7 }, { ...kg, q: 1 }] });       // one line given inside a paid ticket
  sale('dar', 'sale-00000000-0000-4000-8000-000000000005', jan + 3000, { gross: 9900, off: 9900, lines: [oil], gone: jan + 4000 });                          // cancelled
  sale('dar', 'sale-00000000-0000-4000-8000-000000000006', jan + 5000, { lines: [{ n: 'Crédit', i: 'x', q: 1, t: 30 }] });                                    // on account: not a gift
  sale('sara', 'sale-00000000-0000-4000-8000-000000000007', jan, { paid: 900, gross: 1000, off: 100, lines: [{ n: 'Thé', i: 'tea', q: 1, t: 9 }] });         // an ordinary discount
  const cookie = sessionCookie(await makeSession('owner', env.AUTH_SECRET)).split(';')[0];
  const get = async (q) => { const r = await onRequestGet({ env, request: new Request(`https://kiwi.test/api/clients?merchant=${M}${q}`, { headers: { Cookie: cookie } }) }); assert.equal(r.status, 200); return r.json(); };

  const g = await get('&gifts=1');
  assert.equal(g.month, '2027-01'); assert.deepEqual(Object.keys(g.gifts), ['dar'], 'only who was given something');
  const dar = g.gifts.dar;
  assert.deepEqual([dar.total, dar.month], [4300 + 600 + 1000 + 800, 4300 + 600 + 800], 'the month is the shop\'s own, a cancelled sale gives nothing');
  assert.deepEqual(dar.items, { oil: 2, tom: 1.75 }); assert.equal(dar.tickets.length, 4); assert.equal(dar.tickets.filter((t) => !t.full).length, 1);
  await assert.rejects(async () => { const r = await onRequestGet({ env, request: new Request(`https://kiwi.test/api/clients?merchant=${M}&gifts=1`) }); assert.equal(r.status, 200); }, 'nobody reads it signed out');

  const first = (await get('')).clients.find((c) => c.id === 'dar'), said = first.purchase_history.map((h) => [h.method, h.amount]);
  assert.equal(first.spend, 0, 'nothing enters what was paid');
  assert.deepEqual(said.filter((x) => /^Offert/.test(x[0])).sort((a, b) => a[1] - b[1]), [['Offert · 57 MAD en janvier', 6], ['Offert · 10 MAD en décembre', 10], ['Offert', 43]], 'each free ticket says its worth, the month\'s last one its sum');
  assert.equal(said.filter((x) => x[0] === 'espèces')[0][1], 7, 'a paid ticket keeps what was paid');

  const again = await get('&since=100'); assert.deepEqual(again.clients.map((c) => c.id), ['dar'], 'a device that read before sees him once more');
  assert.ok(again.cursor >= GIFTS_FROM); assert.deepEqual((await get('&since=' + again.cursor)).clients, [], 'and never again');
  Date.now = () => GIFTS_FROM - 1; assert.deepEqual([(await get('&since=100')).clients.length, (await get('&since=100')).cursor], [0, 100], 'not before its moment'); Date.now = () => NOW;

  const mad = (v) => v + ' MAD', shelf = [{ id: 'oil', cost: 18 }, { id: 'tom', cost: 0 }];
  assert.deepEqual(giftCost(dar, shelf), { cents: 3600, known: 1, count: 2 });
  assert.deepEqual(giftRows(dar, 'fr', mad, shelf).map((r) => r[1]), ['57 MAD', '36 MAD (prix d’achat connu pour 1 produit sur 2)', '67 MAD']);
  assert.deepEqual(giftRows(dar, 'fr', mad, []).length, 2, 'no cost known: no cost said'); assert.deepEqual(giftRows(null, 'fr', mad, shelf), []); assert.equal(giftLine(dar, 'en', mad), 'Given free 67 MAD');
  const part = dar.tickets.find((t) => !t.full); assert.deepEqual(giftTicket(dar, { ts: part.ts, ref: part.ref, amount: 7 }, 'fr', mad, 'Espèces'), { method: 'Espèces, et 8 MAD offerts', amount: 7 });
  console.log('✓ client-gifts-test');
} finally { Date.now = real; }
