/* POST /api/print/heartbeat · appelé chaque minute par le Worker
 * kiwi-print-heartbeat (workers/print-heartbeat), avec le secret partagé
 * PRINT_WATCH_SECRET. La logique vit dans _heartbeat.js. */
import { runHeartbeat } from './_heartbeat.js';

function json(body, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
}

function constantTimeEqual(a, b) {
  const x = String(a || ''), y = String(b || '');
  let diff = x.length ^ y.length;
  for (let i = 0; i < Math.max(x.length, y.length); i++) diff |= (x.charCodeAt(i) || 0) ^ (y.charCodeAt(i) || 0);
  return diff === 0;
}

function authorized(request, env) {
  const secret = String(env && env.PRINT_WATCH_SECRET || '').trim();
  if (secret.length < 32) return false;
  return constantTimeEqual(request.headers.get('Authorization'), `Bearer ${secret}`);
}

export async function onRequestPost({ request, env }) {
  if (!authorized(request, env)) return json({ error: 'unauthorized' }, 401);
  if (!env.DB) return json({ error: 'not-configured' }, 503);
  try {
    return json({ ok: true, ...(await runHeartbeat(env)) });
  } catch (_) {
    /* Une base illisible n'est pas une minute calme : 503, pour que le journal
       du Worker montre la panne. */
    return json({ ok: false, error: 'db-unavailable' }, 503);
  }
}

export const __test = { authorized, constantTimeEqual };
