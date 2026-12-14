// SQLite D1 for the print poll benchmark and byte comparisons. No cached
// statements, so the timings include preparing the actual SQL for every call.
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';

const schema = readFileSync(new URL('../schema.sql', import.meta.url), 'utf8');
export const start = Date.UTC(2026, 11, 14, 12);
export const token = 'kpb_' + '1'.repeat(64);
export const id = 'pb_' + '1'.repeat(16);
export const shop = 'poll-fixture';
export const android = 'kiwi-print-bridge-android/1.0.11';
export function request(key = token, ua = android, headers = {}) {
  return new Request('https://kiwi.test/api/print/jobs', {
    headers: { Authorization: 'Bearer ' + key, 'User-Agent': ua, ...headers },
  });
}

export function fixture(merchant = shop) {
  const sql = new DatabaseSync(':memory:');
  sql.exec(schema);
  sql.prepare(`INSERT INTO print_bridges (id, merchant, name, platform, version, token_hash, created_ts, last_seen_ts)
    VALUES (?, ?, 'Counter', 'android', '1.0.11', ?, ?, ?)`)
    .run(id, merchant, createHash('sha256').update(token).digest('hex'), start - 86400000, start - 2000);
  const trace = [];
  function statement(query, args = []) {
    function execute(method) {
      const t = performance.now();
      const r = sql.prepare(query)[method](...args);
      trace.push({ query, ms: performance.now() - t });
      return r;
    }
    return {
      bind: (...values) => statement(query, values),
      first: async () => execute('get') ?? null,
      run: async () => ({ meta: execute('run') }),
      all: async () => ({ results: execute('all') }),
    };
  }
  const DB = {
    prepare: statement,
    async batch(statements) {
      sql.exec('BEGIN IMMEDIATE');
      try {
        const results = [];
        for (const s of statements) results.push(await s.run());
        sql.exec('COMMIT');
        return results;
      } catch (e) { sql.exec('ROLLBACK'); throw e; }
    },
  };
  return { sql, trace, env: { DB } };
}
