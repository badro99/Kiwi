// /api/admin/introductions · God mode › « Introductions » (assets/admin/desk-introductions.js).
//   GET  → { ok, campaigns: [{ id, v, kind, go, fr, en, ar, needs }],
//            stores: [{ merchant, name, off: [modules coupés], seen: { '<id>': { sent, shows, shown, done } } }] }
//   POST { id, merchants: [slug…], action: 'send' | 'withdraw' }
//        send     : chaque commerce coché verra la campagne une fois, à sa prochaine ouverture
//                   du tableau de bord (un commerce qui l'a déjà vue la reverra une fois) ;
//        withdraw : l'envoi est retiré ; ce qui a déjà été vu reste compté.
// Opérateurs seulement ; une écriture venue d'une autre origine est refusée (guard).
// Rien n'est jamais envoyé à « tous » : la liste des commerces est celle que l'opérateur a cochée.
import { json } from '../../auth/_lib.js';
import { guard, merchantKey } from './_workspace.js';
import { CAMPAIGNS, FEATURE, byId, entry, parseDoc, publicCampaign } from '../_news-campaigns.js';

const MAX = 200;

export async function onRequestGet(context) {
  const bad = await guard(context);
  if (bad) return bad;
  const { env } = context;
  try {
    const cfg = await env.DB.prepare('SELECT merchant, name, features FROM merchant_config ORDER BY merchant LIMIT 2000').all();
    const docs = await env.DB.prepare('SELECT merchant, data FROM store_docs WHERE feature = ?').bind(FEATURE).all();
    const byShop = new Map((docs.results || []).map((r) => [r.merchant, parseDoc(r.data)]));
    const stores = (cfg.results || []).map((r) => {
      const f = parseDoc(r.features), doc = byShop.get(r.merchant) || {}, seen = {};
      for (const c of CAMPAIGNS) { const e = entry(doc, c.id); if (e.sent || e.shown) seen[c.id] = e; }
      return { merchant: r.merchant, name: r.name || '', off: Object.keys(f).filter((k) => f[k] === false), seen };
    });
    return json({ ok: true, campaigns: CAMPAIGNS.map((c) => ({ ...publicCampaign(c), needs: c.needs || '' })), stores }, 200, { 'Cache-Control': 'private, no-store' });
  } catch (_) { return json({ error: 'unavailable' }, 503); }
}

export async function onRequestPost(context) {
  const bad = await guard(context, true);
  if (bad) return bad;
  const { request, env } = context;
  let b = null;
  try { b = await request.json(); } catch (_) {}
  if (!b || typeof b !== 'object') return json({ error: 'bad-json' }, 400);
  const c = byId(String(b.id || ''));
  if (!c) return json({ error: 'id' }, 400);
  if (b.action !== 'send' && b.action !== 'withdraw') return json({ error: 'action' }, 400);
  const list = Array.isArray(b.merchants) ? [...new Set(b.merchants.map((m) => merchantKey(String(m || '').trim().toLowerCase())).filter(Boolean))] : [];
  if (!list.length) return json({ error: 'no-merchants' }, 400);
  if (list.length > MAX) return json({ error: 'too-many' }, 400);
  try {
    const known = await env.DB.prepare(`SELECT merchant FROM merchant_config WHERE merchant IN (${list.map(() => '?').join(',')})`).bind(...list).all();
    const ok = new Set((known.results || []).map((r) => r.merchant));
    const missing = list.filter((m) => !ok.has(m));
    if (missing.length) return json({ error: 'merchant-not-found', merchants: missing }, 404);
    const now = Date.now(), path = `$."${c.id}"`, sent = b.action === 'send' ? now : 0;
    const fresh = JSON.stringify({ [c.id]: { sent, shows: 0, shown: 0, done: false } });
    /* Un envoi touche le seul champ `sent` : ce qui a été vu garde son compte. */
    await env.DB.batch(list.map((m) => env.DB.prepare(`INSERT INTO store_docs (merchant, feature, data, rev, updated_ts) VALUES (?1, ?2, ?3, 1, ?4)
      ON CONFLICT (merchant, feature) DO UPDATE SET rev = store_docs.rev + 1, updated_ts = excluded.updated_ts,
        data = json_set(store_docs.data, ?5, json_object(
          'sent', ?6,
          'shows', COALESCE(json_extract(store_docs.data, ?5 || '.shows'), 0),
          'shown', COALESCE(json_extract(store_docs.data, ?5 || '.shown'), 0),
          'done', json(CASE WHEN json_extract(store_docs.data, ?5 || '.done') = 1 THEN 'true' ELSE 'false' END)))`)
      .bind(m, FEATURE, fresh, now, path, sent)));
    return json({ ok: true, id: c.id, action: b.action, merchants: list, at: now });
  } catch (_) { return json({ error: 'unavailable' }, 503); }
}
