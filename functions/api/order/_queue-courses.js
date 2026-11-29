// Le service par plats (God mode › courseMenu, « Course menu », éteint par
// défaut) : entrées, plats, desserts. La caisse (ou le téléphone du serveur)
// garde les plats d'un service plus tardif sans les envoyer, et la cuisine les
// connaît par l'annonce `order_following` du bon précédent. Le serveur les
// lance (« Réclamer les plats ») ; le chef aussi, depuis l'écran cuisine.
//
// Le chef ne tient pas l'addition : son « Lancer » est une DEMANDE, posée sur
// l'annonce (`fire` sur les plats de ce service). L'appareil qui garde ces
// plats (la caisse, ou le téléphone du serveur) la lit au sondage suivant et
// fait la réclame lui-même, avec ses prix et ses lignes. Aucune colonne : la
// demande voyage dans le JSON de l'annonce, et `updated_ts` du bon remonte
// pour que tous les sondages la relisent.

import { json } from '../../auth/_lib.js';
import { ORDER_ID } from './_queue-shared.js';

/* 1 entrées, 2 plats, 3 desserts ; 0 = sans service (boissons), part tout de suite. */
export function cleanCrs(v) {
  const n = Math.round(Number(v));
  return n >= 1 && n <= 3 ? n : 0;
}

/* b.fireCourse = { id: <bon qui porte l'annonce>, crs: 1..3 } */
export async function fireCourse(ctx) {
  const { env, b, merchant, now } = ctx;
  const req = b && b.fireCourse;
  if (!req || typeof req !== 'object') return null;
  const id = String(req.id || '').trim();
  const crs = cleanCrs(req.crs);
  if (!ORDER_ID.test(id) || !crs) return json({ error: 'bad-request' }, 400);
  let row = null;
  try {
    row = await env.DB.prepare(
      `SELECT items FROM order_following WHERE order_id = ? AND merchant = ? AND cleared_ts IS NULL`
    ).bind(id, merchant).first();
  } catch (_) { return json({ error: 'following-unavailable' }, 503); }
  if (!row) return json({ error: 'nothing-waiting' }, 404);
  let items = [];
  try { items = JSON.parse(row.items) || []; } catch (_) { items = []; }
  if (!Array.isArray(items)) items = [];
  let matched = false;
  items = items.map((it) => {
    const c = cleanCrs(it && it.crs);
    if (!c || c > crs) return it;
    matched = true;
    return it.fire ? it : { ...it, fire: now };
  });
  if (!matched) return json({ error: 'nothing-waiting' }, 404);
  try {
    await env.DB.prepare(
      `UPDATE order_following SET items = ? WHERE order_id = ? AND merchant = ? AND cleared_ts IS NULL`
    ).bind(JSON.stringify(items), id, merchant).run();
    await env.DB.prepare(
      `UPDATE orders SET updated_ts = MAX(updated_ts + 1, ?) WHERE id = ? AND merchant = ?`
    ).bind(now, id, merchant).run();
  } catch (e) {
    return json({ error: 'write-failed', detail: String((e && e.message) || e) }, 500);
  }
  return json({ ok: true, id, crs, requested: now });
}

/* L'annonce d'un bon de salle (téléphone du serveur), écrite AVANT le bon pour
 * la même raison que celle du comptoir (_queue-create.js › createTicket) : la
 * cuisine sonde par `updated_ts`. Une réclame éteint ensuite les annonces
 * précédentes de la table. Une base sans la table ne bloque jamais le bon. */
export async function announceFollowing(env, merchant, table, id, following, now) {
  if (!table || !Array.isArray(following) || !following.length) return;
  try {
    await env.DB.prepare(
      `INSERT OR IGNORE INTO order_following (order_id, merchant, table_no, items, created_ts)
       VALUES (?, ?, ?, ?, ?)`
    ).bind(id, merchant, table, JSON.stringify(following), now).run();
  } catch (_) {}
}
export async function clearFollowing(env, merchant, table, exceptId, now) {
  if (!table) return;
  try {
    await env.DB.prepare(
      `UPDATE order_following SET cleared_ts = ?
        WHERE merchant = ? AND table_no = ? AND cleared_ts IS NULL AND order_id <> ?`
    ).bind(now, merchant, table, exceptId).run();
  } catch (_) {}
}
