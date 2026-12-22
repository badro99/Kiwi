// /api/whats-new?merchant=<slug> : les « Introductions » envoyées à ce commerce
// depuis le God mode (functions/api/admin/introductions.js), pour assets/whats-new.js.
//
// GET  → { ok, operator, campaigns: [{ id, v, kind, go, fr, en, ar, due, seen, done, off }] }
//        Seulement ce qui a été envoyé à CE commerce. `due` : à ouvrir maintenant,
//        une fois (envoyé après la dernière ouverture, dans n'importe lequel de ses commerces).
// POST { merchant, id, event: 'shown' | 'done' }
//        shown : la fenêtre s'est ouverte (compté avant la fin, un onglet fermé compte comme vu) ;
//        done  : vue jusqu'au bout, ou son bouton pressé.
//
// Le patron seul (MIN_TIER dans functions/auth/_session-tier.js). Un opérateur qui
// regarde le commerce (God mode) lit et n'écrit jamais : son passage ne consomme pas l'envoi.
// Gardé dans store_docs ('news-seen'), un petit document par commerce, pas de table.
import { json, entitledMerchant, isOperator } from '../auth/_lib.js';
import { CAMPAIGNS, FEATURE, byId, forOwner, parseDoc } from './_news-campaigns.js';

const SLUG = /^[a-z0-9][a-z0-9-]{0,63}$/;

async function guard(request, env, asked) {
  if (!env || !env.DB) return { error: json({ error: 'no-db' }, 503) };
  if (!SLUG.test(asked)) return { error: json({ error: 'merchant' }, 400) };
  const merchant = await entitledMerchant(request, env, asked);
  if (!merchant || merchant !== asked) return { error: json({ error: 'forbidden' }, 403) };
  let operator = false;
  try { operator = !!env.AUTH_SECRET && await isOperator(request, env) && !(await ownerToo(request, env, asked)); } catch (_) {}
  return { merchant, operator };
}

/* Le patron est souvent AUSSI connecté au God mode dans le même navigateur (la console
   ouverte dans un autre onglet) : son cookie opérateur faisait de lui un visiteur, et la
   fenêtre ne s'ouvrait jamais sur son propre tableau de bord (22 déc. 2026, Amira Boutique).
   Même règle qu'entitledMerchant, sans les cookies opérateur : si sa session de patron
   suffit à ouvrir ce commerce, c'est le patron qui regarde. */
async function ownerToo(request, env, asked) {
  const cookie = String(request.headers.get('Cookie') || '').split(/;\s*/).filter((c) => c && !/^kiwi_op(_id)?=/.test(c)).join('; ');
  const headers = new Headers(request.headers);
  headers.set('Cookie', cookie);
  return (await entitledMerchant(new Request(request.url, { headers }), env, asked)) === asked;
}

export async function onRequestGet({ request, env }) {
  const g = await guard(request, env, String(new URL(request.url).searchParams.get('merchant') || '').slice(0, 64));
  if (g.error) return g.error;
  try {
    const rows = await env.DB.prepare(`SELECT merchant, data FROM store_docs WHERE feature = ? AND (merchant = ? OR merchant IN (
      SELECT b.merchant FROM merchant_config a JOIN merchant_config b ON b.account_id = a.account_id
      WHERE a.merchant = ? AND COALESCE(a.account_id, '') != ''))`).bind(FEATURE, g.merchant, g.merchant).all();
    const list = rows.results || [];
    const own = list.find((r) => r.merchant === g.merchant);
    if (!own) return json({ ok: true, operator: g.operator, campaigns: [] }, 200, { 'Cache-Control': 'private, no-store' });
    const cfg = await env.DB.prepare('SELECT features FROM merchant_config WHERE merchant = ?').bind(g.merchant).first();
    const features = parseDoc(cfg && cfg.features);
    const off = Object.keys(features).filter((k) => features[k] === false);
    return json({ ok: true, operator: g.operator, campaigns: forOwner(parseDoc(own.data), list.map((r) => parseDoc(r.data)), off) },
      200, { 'Cache-Control': 'private, no-store' });
  } catch (_) { return json({ error: 'unavailable' }, 503); }
}

export async function onRequestPost({ request, env }) {
  let body = {};
  try { body = (await request.json()) || {}; } catch (_) { return json({ error: 'body' }, 400); }
  const g = await guard(request, env, String(body.merchant || '').slice(0, 64));
  if (g.error) return g.error;
  const id = String(body.id || '');
  if (!byId(id)) return json({ error: 'id' }, 400);
  if (body.event !== 'shown' && body.event !== 'done') return json({ error: 'event' }, 400);
  if (g.operator) return json({ ok: true, operator: true });
  const now = Date.now(), done = body.event === 'done', path = `$."${id}"`;
  /* Rien n'a été envoyé ici : on n'écrit rien (le document naît de l'envoi). Une seule
     instruction, pour que deux appareils ouverts ensemble ne perdent pas le compte de l'autre. */
  try {
    await env.DB.prepare(`UPDATE store_docs SET rev = rev + 1, updated_ts = ?1,
        data = json_set(data, ?2, json_object(
          'sent', COALESCE(json_extract(data, ?2 || '.sent'), 0),
          'shows', COALESCE(json_extract(data, ?2 || '.shows'), 0) + ?3,
          'shown', CASE WHEN ?3 = 1 THEN ?1 ELSE COALESCE(json_extract(data, ?2 || '.shown'), 0) END,
          'done', json(CASE WHEN ?4 = 1 OR json_extract(data, ?2 || '.done') = 1 THEN 'true' ELSE 'false' END)))
      WHERE merchant = ?5 AND feature = ?6 AND COALESCE(json_extract(data, ?2 || '.sent'), 0) > 0`)
      .bind(now, path, done ? 0 : 1, done ? 1 : 0, g.merchant, FEATURE).run();
    return json({ ok: true });
  } catch (_) { return json({ error: 'unavailable' }, 503); }
}

export { CAMPAIGNS };
