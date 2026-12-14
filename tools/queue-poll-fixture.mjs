import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { tillDeviceToken, TILL_COOKIE, employeeToken, employeeCookie } from '../functions/auth/_lib.js';

export const merchant = 'queue-lab', now = 1797256800000;
const schema = readFileSync(new URL('../schema.sql', import.meta.url), 'utf8');
export async function fixture({ history = 0, closed = 0, open = 0 } = {}) {
  const db = new DatabaseSync(':memory:');
  db.exec(schema);
  const stats = { calls: 0, sql: new Map(), batches: 0 };
  function execute(sql, args) {
    const start = performance.now();
    const st = db.prepare(sql);
    const results = st.all(...args);
    const changes = st.columns().length ? 0 : db.prepare('SELECT changes() n').get().n;
    stats.sql.set(sql, (stats.sql.get(sql) || 0) + performance.now() - start);
    return { success: true, results, meta: { changes } };
  }
  const DB = {
    prepare(sql) {
      let args = [];
      return {
        bind(...params) { args = params; return this; },
        execute() { return execute(sql, args); },
        async all() { stats.calls++; return this.execute(); },
        async first() { return (await this.all()).results[0] ?? null; },
        async run() { return this.all(); },
      };
    },
    async batch(statements) {
      stats.calls++; stats.batches++;
      db.exec('BEGIN');
      try {
        const out = statements.map(s => s.execute());
        db.exec('COMMIT');
        return out;
      } catch (e) { db.exec('ROLLBACK'); throw e; }
    },
  };
  const env = { DB, AUTH_SECRET: randomUUID() };
  const till = TILL_COOKIE + '=' + await tillDeviceToken(env.AUTH_SECRET, merchant, 0, 'test-terminal-01');
  const staff = employeeCookie(await employeeToken(env.AUTH_SECRET, { merchant, staffId: 'waiter' })).split(';')[0];
  const get = (handler, query = '', cookie = till) => handler({ env, request: new Request(
    'https://kiwi.test/api/order/queue?merchant=' + merchant + query, { headers: { cookie, 'If-None-Match': '*' } }) });
  db.prepare("INSERT INTO merchant_config(merchant, features, timezone, updated_ts) VALUES (?, '{}', 'Europe/Paris', ?)").run(merchant, now);
  const doc = db.prepare('INSERT INTO store_docs (merchant,feature,data,rev,updated_ts) VALUES (?,?,?,1,?)');
  const team = { members: [{ id: 'waiter', firstName: 'Ada', role: 'Serveur', function: 'Serveur' }] };
  for (const key of ['team', 'employee-access']) doc.run(merchant, key, JSON.stringify(team), now);
  doc.run(merchant, 'attendance', JSON.stringify({ entries: [{ memberId: 'waiter', inTs: now - 3600000 }] }), now);
  doc.run(merchant, 'floorplan', JSON.stringify({ tables: Array.from({ length: 20 }, (_, i) => ({ num: String(i + 1) })) }), now);
  const session = db.prepare(`INSERT INTO table_sessions
    (id,merchant,table_no,status,opened_ts,seen_ts,closed_ts,closed_by) VALUES (?,?,?,?,?,?,?,?)`);
  const order = db.prepare(`INSERT INTO orders
    (id,merchant,number,mode,table_no,total,lines,status,created_ts,updated_ts,session_id,paid_ts,customer)
    VALUES (?,?,?,'table',?,120,?,?,?,?,?,?,?)`);
  const sale = db.prepare("INSERT INTO sales(id,merchant,amount,amount_cents,method,ts,session_id) VALUES (?,?,120,12000,'cash',?,?)");
  const lines = JSON.stringify(['Entrée','Tajine','Thé','Dessert'].map((name,i) =>
    ({ name, qty: 1, unitPrice: 30, note: '', station: i === 2 ? 'bar' : 'cuisine', options: [] })));
  const customer = JSON.stringify({ name: 'Guest', phone: 'synthetic', address: 'test only' });
  db.exec('BEGIN');
  for (let i = 0; i < open + closed + history; i++) {
    const live = i < open, table = String(i % Math.max(open, 20) + 1), id = 'visit-' + i;
    const at = now - (live ? 900000 : i < open + closed ? (i - open + 1) * 120000 : i * 900000 + 86400000);
    session.run(id, merchant, table, live ? 'open' : 'closed', at - 900000, at, live ? null : at, live ? '' : 'settle');
    order.run('ord-' + i, merchant, i, table, lines, live ? 'accepted' : 'served', at, at, id, live ? null : at, customer);
    if (!live) sale.run('sale-' + i, merchant, at, id);
  }
  db.exec('COMMIT');
  return { db, env, stats, get, till, staff };
}
