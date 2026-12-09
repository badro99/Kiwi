// La veille d'impression : Worker planifié, chaque minute. Il ne fait qu'une
// chose, POSTer sur https://kiwi-os.com/api/print/heartbeat avec le secret
// partagé PRINT_WATCH_SECRET. Toute la logique (pont muet, ticket bloqué,
// ticket en attente, une tâche par commerce et par journée, courriel à
// l'ouverture) vit dans functions/api/print/_heartbeat.js.

const DEFAULT_URL = 'https://kiwi-os.com/api/print/heartbeat';

export async function run(env) {
  const secret = String((env && env.PRINT_WATCH_SECRET) || '');
  if (secret.length < 32) throw new Error('PRINT_WATCH_SECRET is not configured');
  const res = await fetch(String((env && env.HEARTBEAT_URL) || DEFAULT_URL), {
    method: 'POST',
    headers: { Authorization: `Bearer ${secret}`, 'User-Agent': 'kiwi-print-heartbeat/1' },
  });
  if (!res.ok) throw new Error(`heartbeat endpoint returned ${res.status}`);
  return res.json();
}

export default {
  async scheduled(_controller, env, ctx) {
    ctx.waitUntil(run(env).then((result) => {
      if (result && result.raised && result.raised.length) console.log(JSON.stringify({ event: 'print-heartbeat', raised: result.raised }));
    }));
  },

  async fetch(request) {
    if (new URL(request.url).pathname !== '/health') return new Response('Not found', { status: 404 });
    return Response.json({ ok: true }, { headers: { 'Cache-Control': 'no-store' } });
  },
};
