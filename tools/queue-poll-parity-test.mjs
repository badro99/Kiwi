// La file des commandes (GET /api/order/queue) lue en deux lots D1 au lieu
// d'une dizaine d'appels (14 déc. 2026 : 40 000 sondages par jour, ~10 ms de
// CPU chacun, surtout le coût fixe de chaque aller-retour vers D1). Ce test
// rejoue l'ancien gestionnaire (tools/fixtures/order-queue/poll-before.mjs, figé
// à 35bbf9248) et le nouveau sur les mêmes salles et exige la même réponse et
// la même base après coup : commandes, visites, ventes. Données synthétiques.
import assert from 'node:assert/strict';
import { onRequestGet as before } from './fixtures/order-queue/poll-before.mjs';
import { onRequestGet as after } from '../functions/api/order/queue.js';
import { fixture, now, merchant } from './queue-poll-fixture.mjs';

const realNow = Date.now;
const lines = JSON.stringify([{ name: 'Tajine', qty: 1, unitPrice: 60, note: '', station: 'cuisine', options: [] }]);
let seq = 0;
function add(db, row) {
  const o = { id: 'x-' + String(++seq).padStart(3, '0'), number: 900, mode: 'table', table_no: '7', total: 60,
    status: 'accepted', created: now - 60000, updated: now - 60000, session: null, paid: null, channel: null, server: null, ...row };
  db.prepare(`INSERT INTO orders (id,merchant,number,mode,table_no,total,lines,status,created_ts,updated_ts,session_id,paid_ts,channel,server_name)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(o.id, merchant, o.number, o.mode, o.table_no, o.total, lines, o.status,
    o.created, o.updated, o.session, o.paid, o.channel, o.server);
  return o.id;
}
const visit = (db, id, table, seen, status = 'open') => db.prepare(`INSERT INTO table_sessions
  (id,merchant,table_no,status,opened_ts,seen_ts,closed_ts,closed_by) VALUES (?,?,?,?,?,?,?,?)`)
  .run(id, merchant, table, status, seen - 600000, seen, status === 'open' ? null : seen, status === 'open' ? '' : 'settle');

const scenes = {
  'empty': [{}, () => {}],
  'busy floor': [{ open: 12, closed: 120, history: 300 }, () => {}],
  'a served order with its clock': [{ open: 3 }, (db) => {
    const id = add(db, { status: 'served', session: 'visit-0', table_no: '1', updated: now - 2000 });
    db.prepare('INSERT INTO order_course (merchant,order_id,served_ts,created_ts,updated_ts) VALUES (?,?,?,?,?)').run(merchant, id, now - 2000, now, now);
  }],
  'dishes announced to follow': [{ open: 2 }, (db) => {
    const id = add(db, { session: 'visit-1', table_no: '2', updated: now - 3000 });
    db.prepare('INSERT INTO order_following (order_id,merchant,table_no,items,created_ts) VALUES (?,?,?,?,?)').run(id, merchant, '2', JSON.stringify([{ name: 'Dessert', qty: 2 }]), now - 3000);
    const cleared = add(db, { session: 'visit-0', table_no: '1', updated: now - 3000 });
    db.prepare('INSERT INTO order_following (order_id,merchant,table_no,items,created_ts,cleared_ts) VALUES (?,?,?,?,?,?)').run(cleared, merchant, '1', '[{"name":"Thé"}]', now - 3000, now - 1000);
  }],
  'pending orders past their time': [{}, (db) => {
    add(db, { status: 'pending', created: now - 40 * 60000, updated: now - 40 * 60000, mode: 'takeaway', table_no: '' });
    add(db, { status: 'pending', created: now - 40 * 60000, updated: now - 40 * 60000, channel: 'serveur' });
    add(db, { status: 'pending', created: now - 5 * 60000, updated: now - 5 * 60000, mode: 'delivery', table_no: '' });
  }],
  'an empty visit left open': [{ open: 2 }, (db) => { visit(db, 'empty-1', '9', now - 45 * 60000); visit(db, 'fresh-1', '10', now - 60000); }],
  'refused orders still shown': [{}, (db) => {
    add(db, { status: 'rejected', updated: now - 60000 });
    add(db, { status: 'rejected', updated: now - 60000, server: 'dismissed' });
  }],
  'a part already paid on another till': [{ open: 2 }, (db) => {
    db.prepare("INSERT INTO sales(id,merchant,amount,amount_cents,method,ts,session_id) VALUES ('part-1',?,50,5000,'card',?,'visit-0')").run(merchant, now - 30000);
    db.prepare("INSERT INTO sales(id,merchant,amount,amount_cents,method,ts,session_id,void_ts) VALUES ('void-1',?,80,8000,'cash',?,'visit-1',?)").run(merchant, now - 30000, now - 20000);
  }],
  'a table moved to another': [{ open: 3 }, (db) => {
    db.prepare("INSERT INTO table_transfers (id,merchant,from_table,to_table,session_id,is_merge,created_ts) VALUES ('trf-1',?,'1','15','visit-0',0,?)").run(merchant, now - 50000);
    db.prepare("UPDATE table_sessions SET table_no = '15' WHERE id = 'visit-0'").run();
  }],
  'more orders than one page': [{}, (db) => { for (let i = 0; i < 130; i++) add(db, { id: 'p-' + String(i).padStart(3, '0'), number: i, updated: now - 100000 + i, table_no: String(i % 20 + 1) }); }],
  'a store without the course table': [{ open: 2 }, (db) => { add(db, { status: 'served', session: 'visit-0', table_no: '1', updated: now - 2000 }); db.exec('DROP TABLE order_course'); }],
  'a store without table transfers': [{ open: 2 }, (db) => db.exec('DROP TABLE table_transfers')],
  'a store without the following table': [{ open: 2 }, (db) => db.exec('DROP TABLE order_following')],
};
const callers = {
  'till, fresh poll': (f) => [''],
  'till, since 8 s': (f) => ['&since=' + (now - 8000)],
  'till, two polls': (f) => ['', '&since=' + (now - 8000)],
  'waiter on the floor': (f) => ['&role=service', f.staff],
  'kitchen screen': (f) => ['&role=kitchen'],
};

const dump = (db) => Object.fromEntries(['orders', 'table_sessions', 'sales'].map((t) => [t, db.prepare(`SELECT * FROM ${t} ORDER BY 1`).all()]));
async function run(handler, setup, seed, caller) {
  Date.now = () => now;
  try {
    const f = await fixture(setup);
    seq = 0;
    seed(f.db);
    const [query, cookie] = caller(f);
    const answers = [];
    for (const q of (Array.isArray(query) ? query : [query])) {
      const res = await f.get(handler, q, cookie);
      answers.push({ status: res.status, body: await res.text() });
    }
    if (caller === callers['till, two polls']) {
      const res = await f.get(handler, '&since=' + (now - 8000), cookie);
      answers.push({ status: res.status, body: await res.text() });
    }
    const out = { answers, db: dump(f.db) };
    f.db.close();
    return out;
  } finally { Date.now = realNow; }
}

/* La seule différence admise (25 déc. 2026) : le téléphone d'un serveur reçoit en plus les ventes annulées de chaque visite
   ouverte (share-cancelled-elsewhere-test.mjs). Elle n'est dite qu'à lui, et seulement quand il y en a une. */
function takeCancelled(answers) {
  const seen = [];
  for (const answer of answers) {
    const body = JSON.parse(answer.body);
    for (const s of body.sessions || []) if ('voided' in s) { seen.push([s.id, s.voided]); delete s.voided; }
    if (seen.length) answer.body = JSON.stringify(body);
  }
  return seen;
}

let n = 0;
for (const [label, [setup, seed]] of Object.entries(scenes)) {
  for (const [who, caller] of Object.entries(callers)) {
    const a = await run(before, setup, seed, caller);
    const b = await run(after, setup, seed, caller);
    assert.deepEqual(takeCancelled(b.answers), label === 'a part already paid on another till' && who === 'waiter on the floor' ? [['visit-1', ['void-1']]] : [],
      `${label} · ${who}: a cancelled sale is named to the waiter only`);
    assert.deepEqual(b.answers, a.answers, `${label} · ${who}: same answer`);
    assert.deepEqual(b.db, a.db, `${label} · ${who}: same database afterwards`);
    n++;
  }
}

/* Le gain, sur une salle ordinaire : beaucoup moins d'allers-retours vers D1. */
{
  Date.now = () => now;
  const counts = [];
  for (const handler of [before, after]) {
    const f = await fixture({ open: 12, closed: 120, history: 100 });
    await f.get(handler, '&since=' + (now - 8000));
    f.stats.calls = 0;
    await f.get(handler, '&since=' + (now - 8000));
    counts.push(f.stats.calls);
    f.db.close();
  }
  Date.now = realNow;
  assert.ok(counts[1] < counts[0] - 3, `a till poll makes fewer D1 calls (${counts[0]} → ${counts[1]})`);
  console.log(`  D1 calls per till poll: ${counts[0]} → ${counts[1]}`);
}
console.log(`✓ queue poll parity: ${n} cases identical to the previous handler`);
