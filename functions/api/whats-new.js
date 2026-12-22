// /api/whats-new?merchant=<slug> : which « Nouveautés » videos this owner has
// already been shown (assets/whats-new.js plays them after the dashboard opens).
//
// GET  → { ok, seen: { '<id>': { shows, last, done } }, off: ['<id>'] }
//        `off` lists the news about a page this shop has switched off.
// POST { merchant, id, event: 'shown' | 'done' }
//        shown: the window opened (counted before the video ends, so a closed
//               tab counts as a skip and nobody is asked a third time);
//        done : watched to the end, or its button was pressed.
//
// Owner only (MIN_TIER in functions/auth/_session-tier.js). An owner with
// several établissements is one person: GET reads the answer given in any of
// them. An operator viewing the store (God mode) reads and never writes.
// Kept in store_docs ('news-seen'), one small document per shop, no new table.
import { json, entitledMerchant, isOperator } from '../auth/_lib.js';

const FEATURE = 'news-seen';
const SLUG = /^[a-z0-9][a-z0-9-]{0,63}$/;
/* id → the merchant_config feature it needs. An unknown id is refused. */
export const NEWS = Object.freeze({ 'depenses-rapports': 'expenses' });

const num = (v) => (Number.isFinite(Number(v)) && Number(v) > 0 ? Math.floor(Number(v)) : 0);
const parse = (raw) => { try { const v = JSON.parse(raw || '{}'); return v && typeof v === 'object' && !Array.isArray(v) ? v : {}; } catch (_) { return {}; } };

/* pure: the documents of every shop of one owner, as one answer. */
export function mergeSeen(docs) {
  const out = {};
  for (const doc of docs) for (const id of Object.keys(NEWS)) {
    const v = doc && doc[id];
    if (!v || typeof v !== 'object') continue;
    const was = out[id] || { shows: 0, last: 0, done: false };
    out[id] = { shows: was.shows + num(v.shows), last: Math.max(was.last, num(v.last)), done: was.done || v.done === true };
  }
  return out;
}

async function guard(request, env, asked) {
  if (!env || !env.DB) return { error: json({ error: 'no-db' }, 503) };
  if (!SLUG.test(asked)) return { error: json({ error: 'merchant' }, 400) };
  const merchant = await entitledMerchant(request, env, asked);
  if (!merchant || merchant !== asked) return { error: json({ error: 'forbidden' }, 403) };
  let operator = false;
  try { operator = !!env.AUTH_SECRET && await isOperator(request, env); } catch (_) {}
  return { merchant, operator };
}

export async function onRequestGet({ request, env }) {
  const g = await guard(request, env, String(new URL(request.url).searchParams.get('merchant') || '').slice(0, 64));
  if (g.error) return g.error;
  try {
    const rows = await env.DB.prepare(`SELECT data FROM store_docs WHERE feature = ? AND (merchant = ? OR merchant IN (
      SELECT b.merchant FROM merchant_config a JOIN merchant_config b ON b.account_id = a.account_id
      WHERE a.merchant = ? AND COALESCE(a.account_id, '') != ''))`).bind(FEATURE, g.merchant, g.merchant).all();
    const cfg = await env.DB.prepare('SELECT features FROM merchant_config WHERE merchant = ?').bind(g.merchant).first();
    const features = parse(cfg && cfg.features);
    return json({ ok: true, operator: g.operator, seen: mergeSeen((rows.results || []).map((r) => parse(r.data))),
      off: Object.keys(NEWS).filter((id) => features[NEWS[id]] === false) }, 200, { 'Cache-Control': 'private, no-store' });
  } catch (_) { return json({ error: 'unavailable' }, 503); }
}

export async function onRequestPost({ request, env }) {
  let body = {};
  try { body = (await request.json()) || {}; } catch (_) { return json({ error: 'body' }, 400); }
  const g = await guard(request, env, String(body.merchant || '').slice(0, 64));
  if (g.error) return g.error;
  const id = String(body.id || '');
  if (!Object.hasOwn(NEWS, id)) return json({ error: 'id' }, 400);
  if (body.event !== 'shown' && body.event !== 'done') return json({ error: 'event' }, 400);
  if (g.operator) return json({ ok: true, operator: true });
  const now = Date.now(), done = body.event === 'done';
  /* One statement, so two devices opened together cannot lose each other's count. */
  const path = `$."${id}"`;
  const fresh = JSON.stringify({ [id]: { shows: done ? 0 : 1, last: now, done } });
  try {
    await env.DB.prepare(`INSERT INTO store_docs (merchant, feature, data, rev, updated_ts) VALUES (?1, ?2, ?3, 1, ?4)
      ON CONFLICT (merchant, feature) DO UPDATE SET rev = store_docs.rev + 1, updated_ts = excluded.updated_ts,
        data = json_set(store_docs.data, ?5, json_object(
          'shows', COALESCE(json_extract(store_docs.data, ?5 || '.shows'), 0) + ?6,
          'last', ?4,
          'done', json(CASE WHEN ?7 = 1 OR json_extract(store_docs.data, ?5 || '.done') = 1 THEN 'true' ELSE 'false' END)))`)
      .bind(g.merchant, FEATURE, fresh, now, path, done ? 0 : 1, done ? 1 : 0).run();
    return json({ ok: true });
  } catch (_) { return json({ error: 'unavailable' }, 503); }
}
