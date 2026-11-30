// GET /api/status : public, no session, no merchant data.
// What this server can prove at the moment of the request, and nothing more:
//   · the API answers (this code is running);
//   · the database (D1) answers a trivial read, and how fast.
// Every app component that depends on the server takes the database state; the
// till keeps selling offline, so a server outage reads "offline mode" for it,
// never "down". Support is people, not a probe: it is never claimed measured.
// One measure per isolate every 20 s, so a refresh storm cannot hammer D1.
import { json } from '../auth/_lib.js';
import { INCIDENTS } from './_status-incidents.js';

const SLOW_MS = 1500;
const MEMO_MS = 20000;
let memo = null;

export async function measure(env, now = Date.now()) {
  let db = 'down', dbMs = null;
  if (env && env.DB) {
    const t0 = Date.now();
    try {
      const row = await env.DB.prepare('SELECT 1 AS ok').first();
      dbMs = Date.now() - t0;
      db = row && Number(row.ok) === 1 ? (dbMs > SLOW_MS ? 'degraded' : 'operational') : 'down';
    } catch (_) { db = 'down'; }
  }
  const server = db === 'down' ? 'down' : db;
  return {
    at: now, api: 'operational', db, dbMs,
    components: {
      dashboard: server,
      caisse: db === 'down' ? 'offline' : server,
      serveur: server,
      livelink: db === 'down' ? 'queued' : server,
      print: server,
    },
    incidents: INCIDENTS.slice(0, 20),
  };
}

export async function onRequestGet({ env }) {
  const now = Date.now();
  if (!memo || now - memo.at > MEMO_MS) memo = await measure(env, now);
  return json({ ok: true, ...memo }, 200, { 'Cache-Control': 'public, max-age=20' });
}
