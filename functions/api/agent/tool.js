/* POST /api/agent/tool { merchant, lang, calls: [{ name, args }] } → { ok, owner, results: [{ facts, card, args } | { ask, info }] }
 *
 * Les recherches de Kiwi AI sans aucune IA : l'accueil, les boutons, les questions courantes et le mode
 * privé. Lecture seule. La phrase s'écrit dans le navigateur (assets/kiwi-ai/core/say.mjs) : la
 * question du patron ne voyage pas, seul le nom de la recherche et ses réglages arrivent ici. */
import { json } from '../../auth/_lib.js';
import { aiDoor, lookup, LANGS } from './_door.js';
import { openShop } from './_shop-data.js';

const MAX_CALLS = 6;
export async function onRequestPost({ request, env }) {
  let b; try { b = await request.json(); } catch (_) { return json({ error: 'body' }, 400); }
  const door = await aiDoor(request, env, b && b.merchant); if (door.error) return json({ error: door.error }, door.status);
  const calls = (Array.isArray(b.calls) ? b.calls : []).slice(0, MAX_CALLS).filter((c) => c && typeof c.name === 'string' && (c.args == null || (typeof c.args === 'object' && !Array.isArray(c.args)))); if (!calls.length) return json({ error: 'calls' }, 400);
  const lang = LANGS.includes(b.lang) ? b.lang : 'fr', shop = await openShop(env, door.merchant, { buckets: door.buckets }), results = [];
  for (const c of calls) { try { results.push(await lookup(shop, c.name, c.args, lang, door)); } catch (e) { console.error('kiwi-ai tool', c.name.slice(0, 24), e && e.message); results.push({ ask: 'failed' }); } }
  return json({ ok: true, owner: door.owner, results });
}
