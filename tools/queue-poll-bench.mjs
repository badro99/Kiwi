// /usr/local/bin/node tools/queue-poll-bench.mjs
// Signed GET, including real SQL, no network delay. Report SQLite separately
// because production executes it outside the Worker. Repeat a fixed poll window.
import assert from 'node:assert/strict';
import { onRequestGet as before } from './fixtures/order-queue/poll-before.mjs';
import { onRequestGet as after } from '../functions/api/order/queue.js';
import { fixture, now } from './queue-poll-fixture.mjs';

Date.now = () => now;
const rounds = 5, n = 100;
for (const setup of [{}, { open: 12, closed: 120, history: 1000 }]) {
  const { db, stats, get } = await fixture(setup);
  for (const changed of setup.open ? [false, true] : [false]) {
    if (changed) db.prepare("UPDATE orders SET status='served', updated_ts=? WHERE id='ord-0'").run(now);
    const query = '&since=' + (now - 8000);
    const samples = { before: [], after: [] };
    const handlers = Object.entries({ before, after });
    for (let r = -1; r < rounds; r++) {
      for (const [label, handler] of handlers.reverse()) {
        const res = await get(handler, query);
        const body = await res.json();
        assert.equal(body.orders.length, Number(changed));
        assert.equal(body.sessions.length, setup.open || 0);
        assert.equal(body.closedSessions.length, setup.closed || 0);
        stats.calls = stats.batches = 0;
        stats.sql.clear();
        const t = performance.now();
        for (let i = 0; i < n; i++) await get(handler, query);
        const ms = (performance.now() - t) / n;
        const sql = [...stats.sql.values()].reduce((a,b) => a+b, 0) / n;
        if (r >= 0) samples[label].push({ ms, sql, calls: stats.calls / n, profile: [...stats.sql] });
      }
    }
    console.log(setup.open ? '12 live, 120 closed, 1000 historic' : 'empty', changed ? 'one served' : 'idle');
    for (const [label, runs] of Object.entries(samples)) {
      const { ms, sql, calls, profile } = runs.sort((a,b) => a.ms - b.ms)[rounds >> 1];
      console.log(label, ms.toFixed(3), 'ms/poll, SQLite', sql.toFixed(3), 'ms, D1 calls', calls);
      if (process.argv.includes('--profile')) for (const [q, time] of profile.sort((a,b) => b[1] - a[1]))
        console.log(' ', (time/n).toFixed(3), q.replace(/\s+/g,' ').slice(0,82));
    }
  }
  db.close();
}
