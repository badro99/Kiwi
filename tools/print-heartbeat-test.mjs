#!/usr/bin/env node
/* tools/print-heartbeat-test.mjs · la veille d'impression de chaque minute
 * (functions/api/print/_heartbeat.js, route heartbeat.js, Worker
 * workers/print-heartbeat), sur schema.sql complet (node:sqlite).
 *
 * Ce qu'elle défend : un pont qui se tait entre deux commandes ne se voyait
 * qu'au ticket suivant, raté. Ici : pont muet en service → tâche + courriel une
 * fois ; nuit calme ; ticket bloqué ou en attente → tâche ; secret obligatoire. */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { DatabaseSync } from 'node:sqlite';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');
let pass = 0, fail = 0;
function ok(v, msg) { if (v) pass++; else { fail++; console.error('  ✗ ' + msg); } }

function fakeD1(db) {
  const stmt = (sql, args) => ({
    bind: (...a) => stmt(sql, a),
    first: async () => { const r = db.prepare(sql).get(...(args || [])); return r === undefined ? null : r; },
    all: async () => ({ results: db.prepare(sql).all(...(args || [])) }),
    run: async () => { const r = db.prepare(sql).run(...(args || [])); return { meta: { changes: Number(r.changes) } }; },
  });
  return { prepare: (sql) => stmt(sql, []), batch: async (stmts) => { const out = []; for (const s of stmts) out.push(await s.run()); return out; } };
}

const hb = await import(pathToFileURL(path.join(root, 'functions/api/print/_heartbeat.js')).href);
const route = await import(pathToFileURL(path.join(root, 'functions/api/print/heartbeat.js')).href);
const worker = await import(pathToFileURL(path.join(root, 'workers/print-heartbeat/index.js')).href);

const T = Date.UTC(2026, 11, 9, 13, 0, 0);
const MIN = 60000;

/* ── règles pures ─────────────────────────────────────────────────────────── */
{
  const kinds = (r) => r.map((i) => i.merchant + ':' + i.kind).sort().join(',');
  const bridges = [{ id: 'b1', merchant: 'pc', name: 'Tablette', version: '1.0.10', last_seen_ts: T - 5 * MIN },
    { id: 'b2', merchant: 'pc', name: 'Vieille', last_seen_ts: T - 50 * MIN }];
  ok(kinds(hb.findIncidents({ bridges, recent: [{ merchant: 'pc', last_job: T - 20 * MIN }] }, T)) === 'pc:silent', 'a bridge silent 5 min while the shop printed 20 min ago is flagged');
  ok(hb.findIncidents({ bridges, recent: [{ merchant: 'pc', last_job: T - 3 * 3600000 }] }, T).length === 0, 'no ticket for 2 h (closed, night): nothing rings');
  ok(hb.findIncidents({ bridges: [{ id: 'b', merchant: 'pc', last_seen_ts: T - 2 * MIN }], recent: [{ merchant: 'pc', last_job: T - MIN }] }, T).length === 0, 'a bridge seen 2 min ago is not yet silent');
  ok(hb.findIncidents({ bridges: [{ id: 'a', merchant: 'pc', last_seen_ts: T - 10 * MIN }, { id: 'b', merchant: 'pc', last_seen_ts: T - 10000 }], recent: [{ merchant: 'pc', last_job: T - MIN }] }, T).length === 0, 'one healthy bridge is enough: an old second tablet does not ring');
  ok(hb.findIncidents({ bridges: [{ id: 'a', merchant: 'pc', last_seen_ts: T - 7 * 3600000 }], recent: [{ merchant: 'pc', last_job: T - MIN }] }, T).length === 0, 'a bridge gone for 6 h is a retired tablet, not an outage');
  const open = [
    { merchant: 'pc', status: 'claimed', claimed_ts: T - 90000, created_ts: T - 95000, expires_ts: T + 5 * MIN },
    { merchant: 'pc', status: 'claimed', claimed_ts: T - 10000, created_ts: T - 11000, expires_ts: T + 5 * MIN },
    { merchant: 'mabs', status: 'queued', created_ts: T - 2 * MIN, expires_ts: T + 8 * MIN },
    { merchant: 'mabs', status: 'queued', created_ts: T - 20000, expires_ts: T + 8 * MIN },
    { merchant: 'old', status: 'queued', created_ts: T - 11 * MIN, expires_ts: T - MIN },
  ];
  const r = hb.findIncidents({ open }, T);
  ok(kinds(r) === 'mabs:waiting,pc:stuck', 'a ticket claimed 90 s ago is stuck, one queued 2 min is waiting; fresh and expired ones are not');
  ok(r.find((i) => i.kind === 'stuck').detail.count === 1 && r.find((i) => i.kind === 'waiting').detail.count === 1, 'counts only the late tickets');
}

/* ── sur la vraie base : une tâche, un courriel ───────────────────────────── */
{
  const db = new DatabaseSync(':memory:');
  db.exec(read('schema.sql'));
  db.prepare(`INSERT INTO print_bridges (id, merchant, name, platform, version, token_hash, created_ts, last_seen_ts) VALUES ('pb_1', 'pasta-corner', 'SM-T720', 'android', '1.0.10', 'h1', ?, ?)`).run(T - 86400000, T - 4 * MIN);
  db.prepare(`INSERT INTO print_jobs (id, merchant, kind, target, data_b64, status, created_ts, expires_ts, done_ts) VALUES ('pj_1', 'pasta-corner', 'kitchen', '{}', 'G0A=', 'done', ?, ?, ?)`).run(T - 15 * MIN, T - 5 * MIN, T - 15 * MIN);
  db.prepare(`INSERT INTO print_jobs (id, merchant, kind, target, data_b64, status, created_ts, expires_ts) VALUES ('pj_probe', 'quiet-shop', 'probe', '{}', 'G0A=', 'queued', ?, ?)`).run(T - 3 * MIN, T + 7 * MIN);
  const mails = [];
  const env = { DB: fakeD1(db), MAIL_WEBHOOK: 'https://mail.invalid/hook', SUPPORT_ALERT_EMAIL: 'alerts@example.invalid', PRINT_WATCH_SECRET: 'x'.repeat(40) };
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (url, init) => { mails.push(String(url)); return new Response('{}', { status: 200 }); };
  try {
    const first = await hb.runHeartbeat(env, T);
    ok(first.raised.length === 1 && first.raised[0].merchant === 'pasta-corner' && first.raised[0].kind === 'silent' && first.raised[0].outcome === 'created', 'the silent bridge opens one operator task');
    const task = db.prepare(`SELECT title, detail, priority FROM operator_tasks WHERE merchant = 'pasta-corner'`).get();
    ok(task && /muet/.test(task.title) && /4 min/.test(task.detail) && task.priority === 1, 'the task says the bridge is silent, for how long, priority 1');
    ok(mails.length === 1, 'one alert e-mail when the task is born');
    const again = await hb.runHeartbeat(env, T + MIN);
    ok(again.raised[0].outcome === 'quiet' && mails.length === 1, 'the next minute neither rewrites the task nor e-mails again');
    ok(!first.raised.some((i) => i.merchant === 'quiet-shop'), 'probe jobs never count as service');
    const res = await route.onRequestPost({ request: new Request('https://kiwi-os.com/api/print/heartbeat', { method: 'POST', headers: { Authorization: 'Bearer ' + 'x'.repeat(40) } }), env });
    ok(res.status === 200 && (await res.json()).ok === true, 'the route answers 200 with the shared secret');
  } finally { globalThis.fetch = realFetch; }
}

/* ── secret ───────────────────────────────────────────────────────────────── */
{
  const env = { DB: {}, PRINT_WATCH_SECRET: 's'.repeat(40) };
  const call = (auth) => route.onRequestPost({ request: new Request('https://x/api/print/heartbeat', { method: 'POST', headers: auth ? { Authorization: auth } : {} }), env });
  ok((await call(null)).status === 401 && (await call('Bearer nope')).status === 401, 'no or wrong secret: 401');
  ok((await route.onRequestPost({ request: new Request('https://x', { method: 'POST', headers: { Authorization: 'Bearer short' } }), env: { PRINT_WATCH_SECRET: 'short' } })).status === 401, 'a secret under 32 characters is refused even when it matches');
  const broken = { PRINT_WATCH_SECRET: 's'.repeat(40), DB: { prepare() { throw new Error('d1 down'); } } };
  ok((await route.onRequestPost({ request: new Request('https://x', { method: 'POST', headers: { Authorization: 'Bearer ' + 's'.repeat(40) } }), env: broken })).status === 503, 'an unreadable database answers 503, not a quiet 200');
  let threw = false; try { await worker.run({}); } catch (_) { threw = true; }
  ok(threw, 'the Worker refuses to run without its secret');
  const toml = read('workers/print-heartbeat/wrangler.toml');
  ok(/crons = \["\* \* \* \* \*"\]/.test(toml) && !/PRINT_WATCH_SECRET\s*=/.test(toml), 'the Worker runs every minute and keeps its secret out of wrangler.toml');
}

if (fail) { console.error(`✗ print-heartbeat · ${fail} failed, ${pass} passed`); process.exit(1); }
console.log(`✓ print-heartbeat · ${pass} checks (silent bridge, night quiet, stuck and waiting tickets, one task and one e-mail, secret)`);
