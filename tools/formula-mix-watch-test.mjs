#!/usr/bin/env node
/* formula-mix-watch-test · a paid sale whose plate choices disagree with its
 * kitchen order is caught by the server, never refused.
 *
 * Pasta Corner, ticket #94 (5 December 2026): a reopened takeaway order gave
 * all three plates the same formula id, the receipt put every choice under the
 * first plate and the stock left the wrong pasta and sauces. Ticket #123
 * (29 November) swapped two sauces between two plates. Nothing on the server
 * noticed. /api/sale now compares each plate of the sale (`fc`) with the
 * plates of its order (orders.lines, grouped by formulaUid):
 *
 *  - a plate the order never had, while an ordered plate went missing, is
 *    flagged once in sale_audit ('formula-flag', reason 'formula-mismatch')
 *    and opens one operator task;
 *  - a plate whose choices are the same list twice is flagged
 *    ('formula-doubled'), even with no order to compare with;
 *  - a matching sale, a plate added while paying, a partial payment of a
 *    table and a split bill are quiet;
 *  - the sale is booked in every case, and a retried receipt is flagged once.
 * Runs the real route over an in-memory D1. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { onRequestPost as salePost } from '../functions/api/sale.js';
import { formulaFlags } from '../functions/api/_formula-watch.js';
import { tillToken, TILL_COOKIE } from '../functions/auth/_lib.js';

const sql = new DatabaseSync(':memory:');
sql.exec(fs.readFileSync(new URL('../schema.sql', import.meta.url), 'utf8'));
const DB = {
  prepare(statement) {
    let args = [];
    const q = {
      bind(...v) { args = v; return q; },
      first() { return sql.prepare(statement).get(...args) || null; },
      all() { return { results: sql.prepare(statement).all(...args) }; },
      run() { const r = sql.prepare(statement).run(...args); return { meta: { changes: r.changes } }; },
    };
    return q;
  },
  batch(statements) {
    sql.exec('BEGIN IMMEDIATE');
    try { const result = statements.map(q => q.run()); sql.exec('COMMIT'); return result; }
    catch (e) { sql.exec('ROLLBACK'); throw e; }
  },
};
const env = { DB, AUTH_SECRET: 'formula-watch-fixture-secret' };
const M = 'formula-test';
const now = Date.now();
sql.prepare(`INSERT INTO accounts (id,email,name,business,salt,hash,created_ts,status,session_epoch)
 VALUES ('account-formula','formula@example.test','Owner','formula-test',?,?,?,'active',0)`)
  .run('00'.repeat(16), '11'.repeat(32), now);
sql.prepare(`INSERT INTO merchant_config (merchant,features,type,account_id,name,status,till_epoch,updated_ts)
 VALUES (?,'{}','restaurant','account-formula','Formula test','active',1,?)`).run(M, now);

/* The three plates of #94, as the kitchen order holds them. */
const PLATES = [['Penne', 'Sauce Champignon', 'Poulet'], ['Spaghetti', 'Rosa Pomodoro', 'Boulettes'], ['Penne', 'Crema di Fromaggi', 'Poulet']];
function orderLines(plates) {
  return plates.flatMap((parts, i) => [
    { n: 'Prépare ton Plat', q: 1, p: 85, kind: 'formula', formulaUid: 'ln' + (i + 1) },
    ...parts.map((n) => ({ n, q: 1, p: 0, kind: 'formula-part', formulaUid: 'ln' + (i + 1) })),
  ]);
}
function addOrder(id, plates, extra = {}) {
  sql.prepare(`INSERT INTO orders (id,merchant,number,mode,table_no,total,lines,status,created_ts,updated_ts,session_id)
    VALUES (?,?,?,?,?,?,?,?,?,?,?)`).run(id, M, 94, extra.session ? 'table' : 'takeout', '', 255,
    JSON.stringify(orderLines(plates)), extra.status || 'served', now, now, extra.session || null);
}
const saleLines = (plates) => plates.map((parts) => ({ n: 'Prépare ton Plat', q: 1, t: 85, fc: parts.map((n) => ({ n, q: 1, t: 0 })) }));

async function post(id, plates) {
  const token = await tillToken(env.AUTH_SECRET, M, 1);
  const body = { id, merchant: M, amountCents: plates.length * 8500, amount: plates.length * 85, method: 'cash',
    label: 'TEST KIWI', ref: id, ts: now, lines: saleLines(plates) };
  const request = new Request('https://kiwi.test/api/sale', { method: 'POST',
    headers: { 'Content-Type': 'application/json', cookie: `kiwi_gate=1; ${TILL_COOKIE}=${token}` }, body: JSON.stringify(body) });
  const response = await salePost({ request, env });
  return { status: response.status, body: await response.json() };
}
const flags = (id) => sql.prepare(`SELECT reason, note FROM sale_audit WHERE sale_id=? AND action='formula-flag'`).all(id);
const booked = (id) => sql.prepare('SELECT count(*) n FROM sales WHERE id=?').get(id).n;
const tasks = () => sql.prepare(`SELECT title, detail FROM operator_tasks WHERE merchant=? AND signal_key LIKE 'formula:%'`).all(M);

// A sale that carries the order's plates: nothing to say.
addOrder('ord-aa1-bb1', PLATES);
let r = await post('sale-ord-aa1-bb1', PLATES);
assert.equal(r.status, 200);
assert.equal(flags('sale-ord-aa1-bb1').length, 0, 'matching plates are not flagged');

// #94: every choice under the first plate, the other two empty.
addOrder('ord-aa2-bb2', PLATES);
const mixed = [PLATES.flat(), [], []];
r = await post('sale-ref-6f5fef65-sale-ord-aa2-bb2', mixed);
assert.equal(r.status, 200, 'the mixed sale is still booked');
assert.equal(booked('sale-ref-6f5fef65-sale-ord-aa2-bb2'), 1);
assert.equal(flags('sale-ref-6f5fef65-sale-ord-aa2-bb2')[0]?.reason, 'formula-mismatch', '#94 is flagged');
assert.equal(tasks().length, 1, 'one operator task is opened');
assert.match(tasks()[0].detail, /Penne/, 'the task says which plate went wrong');

// A retried receipt is flagged once and opens no second task.
await post('sale-ref-6f5fef65-sale-ord-aa2-bb2', mixed);
assert.equal(flags('sale-ref-6f5fef65-sale-ord-aa2-bb2').length, 1, 'a retried receipt is flagged once');
assert.equal(tasks().length, 1);

// #123: two sauces swapped between two plates.
const T = [['Tagliatelle', 'Salsa Tartufata', 'Poulet'], ['Tagliatelle', 'Salsa Aglio-e-Olio', 'Poulet']];
addOrder('ord-aa3-bb3', T);
r = await post('sale-ord-aa3-bb3', [['Tagliatelle', 'Salsa Aglio-e-Olio', 'Salsa Tartufata', 'Poulet'], ['Tagliatelle', 'Poulet']]);
assert.equal(r.status, 200);
assert.equal(flags('sale-ord-aa3-bb3')[0]?.reason, 'formula-mismatch', '#123 is flagged');

// A plate added at the till while paying (#12, #50): nothing ordered went missing.
addOrder('ord-aa7-bb7', [T[0]]);
await post('sale-ord-aa7-bb7', [T[0], ['Penne', 'Salsa Arrabiata', 'Poulet']]);
assert.equal(flags('sale-ord-aa7-bb7').length, 0, 'a plate added at checkout is not a mix');

// Same plates, other order of the lines: quiet.
addOrder('ord-aa4-bb4', T);
await post('sale-ord-aa4-bb4', [T[1], T[0].slice().reverse()]);
assert.equal(flags('sale-ord-aa4-bb4').length, 0, 'plate order and choice order do not matter');

// A plate whose choices are the same list twice, no order to compare with.
await post('sale-direct-1', [['Penne', 'Sauce Champignon', 'Penne', 'Sauce Champignon']]);
assert.equal(flags('sale-direct-1')[0]?.reason, 'formula-doubled');
await post('sale-direct-2', [['Penne', 'Sauce Champignon', 'Poulet']]);
assert.equal(flags('sale-direct-2').length, 0, 'a counter sale with honest plates is quiet');

// A table visit: paying one plate of three is a partial payment, not a mix.
addOrder('ord-aa5-bb5', PLATES, { session: 'visit-1' });
assert.deepEqual(await formulaFlags(env, M, 'sale-visit-1', JSON.stringify(saleLines([PLATES[1]])), { sessionId: 'visit-1' }), []);
const visitMix = await formulaFlags(env, M, 'sale-visit-2', JSON.stringify(saleLines([['Penne', 'Rosa Pomodoro', 'Poulet']])), { sessionId: 'visit-1' });
assert.equal(visitMix[0]?.code, 'formula-mismatch', 'a plate the visit never ordered is flagged');
// A split bill shares plates out by amount: it is not compared.
assert.deepEqual(await formulaFlags(env, M, 'sale-visit-3', JSON.stringify(saleLines([['Penne', 'Rosa Pomodoro', 'Poulet']])), { sessionId: 'visit-1', split: true }), []);
// A rejected order is not what the table ate.
addOrder('ord-aa6-bb6', [['Riz', 'Curry', 'Poulet']], { session: 'visit-2', status: 'rejected' });
assert.equal((await formulaFlags(env, M, 's-v', JSON.stringify(saleLines([['Riz', 'Curry', 'Poulet']])), { sessionId: 'visit-2' })).length, 0,
  'no live order for the visit: nothing to compare');
// Unreadable lines never throw.
assert.deepEqual(await formulaFlags(env, M, 'x', 'not json', {}), []);
assert.deepEqual(await formulaFlags(env, M, 'x', null, {}), []);

console.log('formula-mix-watch-test: ok');
