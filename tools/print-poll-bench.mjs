// /usr/local/bin/node tools/print-poll-bench.mjs
// Measure just the handler, excluding request construction, fixture writes,
// and checking the response. No middleware, network or simulated D1 latency.
import assert from 'node:assert/strict';
import { onRequestGet as before } from './print-poll-before.mjs';
import { onRequestGet as after } from '../functions/api/print/jobs.js';
import { fixture, request, start, shop } from './print-poll-fixture.mjs';
import { sha256Hex } from '../functions/api/print/_relay.js';

const realNow = Date.now;
let clock = start;
Date.now = () => clock;
const n = 500, rounds = 7;

async function measure(handler, active) {
  clock = start;
  const { sql, trace, env } = fixture();
  const insert = sql.prepare(`INSERT INTO print_jobs (id, merchant, kind, target, data_b64, status, created_ts, expires_ts)
    VALUES (?, ?, 'receipt', '{"ip":"192.0.2.1","port":9100}', ?, ?, ?, ?)`);
  const data = 'G0AK'.repeat(1024);
  for (let i = 0; i < 500; i++) {
    const t = clock - 180000 - i * 90000;
    insert.run('history-' + i, shop, data, 'done', t, t + 600000);
  }
  const enqueue = sql.prepare("UPDATE print_jobs SET status='queued', claimed_ts=NULL, bridge_id=NULL, created_ts=?, expires_ts=? WHERE id='next'");
  if (active) insert.run('next', shop, data, 'queued', clock, clock + 600000);
  const parts = new Map();
  let elapsed = 0, cpu = 0;
  for (let i = -100; i < n; i++) {
    clock += 2000;
    if (active) enqueue.run(clock - 500, clock + 599500);
    const context = { env, request: request() };
    trace.length = 0;
    const c = process.cpuUsage(), t = performance.now();
    const res = await handler(context);
    const ms = performance.now() - t, used = process.cpuUsage(c);
    assert.equal(res.status, 200);
    const { jobs } = await res.json();
    assert.equal(jobs.length, Number(active));
    if (active) assert.equal(jobs[0].id, 'next');
    if (i < 0) continue;
    elapsed += ms;
    cpu += (used.user + used.system) / 1000;
    for (const { query, ms } of trace) parts.set(query, (parts.get(query) || 0) + ms / n);
  }
  sql.close();
  return { wall: elapsed / n, cpu: cpu / n, count: trace.length, parts };
}

const median = values => values.sort((a, b) => a - b)[Math.floor(values.length / 2)];
try {
  console.log(process.version, 'median of', rounds, 'rounds of', n, 'polls, ms/call');
  for (const active of [false, true]) {
    const samples = { before: [], after: [] };
    for (let i = 0; i < rounds; i++) {
      const order = Object.entries({ before, after });
      for (const [label, fn] of (i % 2 ? order.reverse() : order)) samples[label].push(await measure(fn, active));
    }
    for (const [label, runs] of Object.entries(samples)) {
      const mid = get => median(runs.map(get)).toFixed(4);
      console.log(active ? 'one job' : 'idle', label, 'CPU', mid(r => r.cpu), 'wall', mid(r => r.wall), 'statements', runs[0].count);
      if (!active) for (const q of runs[0].parts.keys()) console.log(' ', mid(r => r.parts.get(q)), q.replace(/\s+/g, ' ').slice(0, 62));
    }
  }
  const { token } = await import('./print-poll-fixture.mjs');
  const t = performance.now();
  for (let i = 0; i < n * rounds; i++) await sha256Hex(token);
  console.log('token SHA-256 + hex, wall', ((performance.now() - t) / (n * rounds)).toFixed(4));
} finally { Date.now = realNow; }
