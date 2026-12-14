// Le sondage du pont d'impression (GET /api/print/jobs, Bearer) en une seule
// requête (functions/api/print/_poll.js, 14 déc. 2026) : 58 000 sondages par jour,
// presque tous à vide, coûtaient six requêtes dont trois écritures. Ce test rejoue
// l'ancien gestionnaire (tools/print-poll-before.mjs, figé à 35bbf9248) et le
// nouveau sur les mêmes situations et exige la même réponse, octet pour octet,
// et la même base après coup (tickets, ponts). Aucun vrai commerce, aucun réseau.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { onRequestGet as before } from './print-poll-before.mjs';
import { onRequestGet as after } from '../functions/api/print/jobs.js';
import { fixture, request, start, token, id, shop, android } from './print-poll-fixture.mjs';

const realNow = Date.now;
let passed = 0;
const job = (sql, row) => sql.prepare(`INSERT INTO print_jobs (id, merchant, bridge_id, kind, target, data_b64, status, created_ts, expires_ts, claimed_ts, done_ts, error)
  VALUES (@id, @merchant, @bridge_id, @kind, @target, @data, @status, @created, @expires, @claimed, @done, @error)`).run({
  id: 'job-1', merchant: shop, bridge_id: null, kind: 'receipt', target: JSON.stringify({ ip: '192.168.1.87', port: 9100 }),
  data: 'G0A=', status: 'queued', created: start - 1000, expires: start + 600000, claimed: null, done: null, error: null, ...row,
});
const other = (sql) => sql.prepare(`INSERT INTO print_bridges (id, merchant, name, platform, version, token_hash, created_ts, last_seen_ts)
  VALUES ('pb_other', ?, 'Cuisine', 'android', '1.0.11', ?, ?, ?)`).run(shop, createHash('sha256').update('kpb_' + '2'.repeat(64)).digest('hex'), start - 86400000, start - 2000);

const cases = {
  'idle': () => {},
  'one queued job': (sql) => job(sql),
  'five queued jobs and one more': (sql) => { for (let i = 0; i < 6; i++) job(sql, { id: 'job-' + i, created: start - 9000 + i }); },
  'a job past its expiry': (sql) => job(sql, { expires: start - 1 }),
  'a claimed job past its lease': (sql) => job(sql, { status: 'claimed', claimed: start - 31000, bridge_id: id }),
  'a claimed job inside its lease': (sql) => job(sql, { status: 'claimed', claimed: start - 5000, bridge_id: id }),
  'expired, lapsed and fresh together': (sql) => { job(sql, { id: 'a', expires: start - 1 }); job(sql, { id: 'b', status: 'claimed', claimed: start - 40000 }); job(sql, { id: 'c' }); },
  'a job aimed at another bridge': (sql) => { other(sql); job(sql, { bridge_id: 'pb_other' }); },
  'a job printed a minute ago (active window)': (sql) => job(sql, { status: 'done', created: start - 60000, done: start - 59000 }),
  'a job printed an hour ago (idle window)': (sql) => job(sql, { status: 'done', created: start - 3600000, done: start - 3599000 }),
  'a retried job behind a fresh one': (sql) => { job(sql, { id: 'r', error: 'connect-timeout', created: start - 20000 }); job(sql, { id: 'n' }); },
  'a revoked bridge': (sql) => { sql.prepare('UPDATE print_bridges SET revoked_ts = ?').run(start - 1000); job(sql); },
  'revoked_ts written as 0': (sql) => { sql.prepare('UPDATE print_bridges SET revoked_ts = 0').run(); job(sql); },
  'another merchant’s job': (sql) => job(sql, { merchant: 'someone-else' }),
};
const requests = {
  'android bridge': () => request(),
  'a newer bridge version': () => request(token, 'kiwi-print-bridge-android/1.0.12'),
  'an unknown token': () => request('kpb_' + '9'.repeat(64)),
};

async function run(handler, setup, make, twice) {
  const { sql, env } = fixture();
  setup(sql);
  Date.now = () => start;
  const answers = [];
  try {
    for (let i = 0; i < (twice ? 2 : 1); i++) {
      const res = await handler({ request: make(), env, waitUntil: (p) => p.catch(() => {}) });
      answers.push({ status: res.status, body: await res.text(), type: res.headers.get('Content-Type') });
    }
  } finally { Date.now = realNow; }
  const jobs = sql.prepare('SELECT * FROM print_jobs ORDER BY id').all();
  const bridges = sql.prepare('SELECT id, merchant, name, version, last_seen_ts, revoked_ts FROM print_bridges ORDER BY id').all();
  sql.close();
  return { answers, jobs, bridges };
}

for (const [label, setup] of Object.entries(cases)) {
  for (const [who, make] of Object.entries(requests)) {
    for (const twice of [false, true]) {
      const name = `${label} · ${who}${twice ? ' · two polls in the same millisecond' : ''}`;
      const a = await run(before, setup, make, twice);
      const b = await run(after, setup, make, twice);
      assert.deepEqual(b.answers, a.answers, name + ': same answer to the bridge');
      assert.deepEqual(b.jobs, a.jobs, name + ': same print queue afterwards');
      assert.deepEqual(b.bridges, a.bridges, name + ': same bridge row afterwards');
      passed++;
    }
  }
}

/* Le gain : un pont qui ne trouve rien ne fait plus qu'une requête, sans écrire dans la file. */
{
  const { sql, trace, env } = fixture();
  Date.now = () => start;
  try { await after({ request: request(), env, waitUntil: () => {} }); } finally { Date.now = realNow; }
  assert.equal(trace.length, 1, 'an idle poll is one statement');
  assert.ok(!trace.some((s) => /UPDATE print_jobs/.test(s.query)), 'an idle poll writes nothing to the print queue');
  sql.close();
  passed++;
}

void android;
console.log(`✓ print poll parity: ${passed} cases identical to the previous handler`);
