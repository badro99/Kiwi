// POST /api/menu/availability — a paired cashier changes one menu item's
// operational availability without republishing (and potentially overwriting)
// the whole menu document.
//
// Body: { merchant, itemId, available, until? }
// `until` (ms, optional, only with available:false) ends the 86 by itself:
// « épuisé jusqu'à 18 h ». It must lie in the future and within seven days;
// sanitizeMenu resolves it on every read (functions/api/menu.js).
// Auth: the normal owner/operator session or the paired till cookie for that
// exact merchant. The merchant is always resolved by tenantFor.

import { json } from '../../auth/_lib.js';
import { tenantFor } from '../_private.js';
import { sanitizeMenu } from '../menu.js';
import { poke } from '../_live.js';

const clean = (v, n) => String(v == null ? '' : v).trim().slice(0, n);

export async function onRequestPost(context) {
  const { request, env } = context;
  if (!env.DB || !env.AUTH_SECRET) return json({ error: 'not-configured' }, 503);

  let body;
  try { body = await request.json(); } catch (_) { return json({ error: 'bad-json' }, 400); }
  const asked = clean(body && body.merchant, 64);
  const itemId = clean(body && body.itemId, 40);
  if (!asked || !itemId || typeof (body && body.available) !== 'boolean') {
    return json({ error: 'invalid-availability' }, 400);
  }
  const now = Date.now();
  let until = null;
  if (body.until != null) {
    until = Math.floor(Number(body.until));
    if (body.available || !Number.isFinite(until) || until <= now || until - now > 7 * 24 * 3600 * 1000) {
      return json({ error: 'invalid-until' }, 400);
    }
  }

  const merchant = await tenantFor(request, env, asked, { strict: true });
  if (!merchant || merchant !== asked) return json({ error: 'unauthorized' }, 401);

  // Optimistic compare-and-swap keeps a simultaneous dashboard menu edit from
  // being lost. A conflict is reread and retried; only `avail` is changed.
  for (let attempt = 0; attempt < 3; attempt += 1) {
    let row;
    try {
      row = await env.DB.prepare(
        'SELECT type, data, updated_ts FROM menus WHERE merchant = ?'
      ).bind(merchant).first();
    } catch (_) { return json({ error: 'read-failed' }, 500); }
    if (!row || !row.data) return json({ error: 'menu-not-published' }, 404);
    if (String(row.type || '').toLowerCase() === 'boutique') {
      return json({ error: 'restaurant-menu-required' }, 409);
    }

    let data;
    try { data = sanitizeMenu(JSON.parse(row.data), now); }
    catch (_) { return json({ error: 'menu-invalid' }, 409); }
    const item = data.items.find((entry) => entry.id === itemId);
    if (!item || item.archived) return json({ error: 'item-not-found' }, 404);
    item.avail = body.available;
    if (until != null) item.availUntil = until;
    else delete item.availUntil;

    const updatedTs = Math.max(Date.now(), (+row.updated_ts || 0) + 1);
    let result;
    try {
      result = await env.DB.prepare(
        'UPDATE menus SET data = ?, updated_ts = ? WHERE merchant = ? AND updated_ts = ?'
      ).bind(JSON.stringify(data), updatedTs, merchant, +row.updated_ts || 0).run();
    } catch (_) { return json({ error: 'write-failed' }, 500); }
    if (result && result.meta && result.meta.changes === 1) {
      await poke(env, merchant, 'menu');
      /* Épuisé à la caisse → indisponible chez Glovo (et l'inverse), après la réponse. */
      if (env.GLOVO_TOKEN && context.waitUntil) {
        context.waitUntil(import('../channel/glovo/_glovo-menu.js').then((m) => m.syncGlovoItems(env, merchant)).catch(() => {}));
      }
      return json({ ok: true, merchant, itemId, available: body.available, until, updatedTs });
    }
  }

  return json({ error: 'menu-busy' }, 409);
}
