// Fil « Activité récente » du panneau Shopify (GET /api/shopify/status › activity).
// Commandes qui touchent le stock (shopify_inbound_stock, nommées « #1047 »),
// ce que l'envoi du stock Kiwi a fait (document serveur 'shopify-push-log' :
// envoyé, échoué, écart, disparu, avec les articles nommés par le catalogue),
// ce qui attend encore dans la file (shopify_sync_outbox), ce que Shopify a
// signalé (shopify_webhook_events, regroupé par heure),
// la dernière synchro et la connexion. Seuls des champs d'affichage sortent :
// jamais de payload ni de texte d'erreur. tools/shopify-activity-test.mjs et
// tools/shopify-push-log-test.mjs le tiennent.
//
// Audit GPT du 30 nov. 2026 : shopify_webhook_events n'a pas de colonne
// commerce, seulement le domaine. Une boutique déconnectée chez A puis reliée
// chez B gardait l'historique de A ; on ne lit donc que depuis la connexion en
// cours (la déconnexion efface la ligne, une nouvelle connexion repart de
// zéro). Et Shopify signe ses webhooks du domaine permanent, que le lien de
// canal garde une fois connu (samePermanentShop, api/channel/shopify/[link].js).

import { failureCause, rankCauses, readPushLog, variantNames } from './_push-log.js';

const HOUR = 3600e3;
// Les commandes se lisent déjà sur leur propre ligne ; une annulation aussi.
const TOPICS = ['inventory_levels/update', 'refunds/create'];

/** @param {unknown} v */
const num = (v) => Math.max(0, Number(v) || 0);

/**
 * @typedef {{ kind: string, ts: number, state?: string, ref?: string, name?: string, n?: number, topic?: string, shop?: string, names?: string[], causes?: string[], causeCounts?: Record<string, number> }} ActivityItem
 * @param {any} db D1 binding
 * @param {string} merchant
 * @param {{ shop_domain?: string, channel_link_id?: string, connected_ts?: number, last_sync_ts?: number } | null} row shopify_connections row
 * @param {number} [limit]
 * @returns {Promise<ActivityItem[]>}
 */
export async function activity(db, merchant, row, limit = 8) {
  if (!row || !merchant) return [];
  /** @type {ActivityItem[]} */
  const items = [];
  const since = num(row.connected_ts);
  try {
    const orders = await db.prepare(
      `SELECT order_ref, status, last_error, updated_ts,
              CASE WHEN json_valid(payload) THEN json_extract(payload, '$.name') END AS name
         FROM shopify_inbound_stock WHERE merchant = ? ORDER BY updated_ts DESC LIMIT ?`
    ).bind(merchant, limit).all();
    for (const o of orders.results || []) {
      const state = o.status === 'done' && o.last_error === 'commande-annulee' ? 'cancelled'
        : ['done', 'pending', 'dead'].includes(o.status) ? o.status : 'pending';
      /** @type {ActivityItem} */
      const item = { kind: 'order', ts: num(o.updated_ts), state, ref: String(o.order_ref || '').slice(0, 40) };
      const name = String(o.name || '').trim().slice(0, 40);
      if (name) item.name = name;
      items.push(item);
    }
  } catch (_) { /* a missing table on an old database leaves the rest of the panel intact */ }
  /* What the push did, from its history ('shopify-push-log'). Until that
     history holds a failure (failures from before it existed), the failing
     queue is shown instead, so a failure is never hidden. */
  let logged = false;
  /** @type {ActivityItem | null} */
  let failedFallback = null;
  /** @type {{ item: ActivityItem, ids: string[] }[]} */
  const named = [];
  try {
    for (const r of await readPushLog(db, merchant, since, limit)) {
      if (r.o !== 'pushed') logged = true;
      /** @type {ActivityItem} */
      const item = { kind: 'push', ts: r.t, state: r.o, n: r.n };
      if (Array.isArray(r.causes) && r.causes.length) { item.causes = r.causes; if (r.causeCounts) item.causeCounts = r.causeCounts; }
      named.push({ item, ids: r.ids });
      items.push(item);
    }
  } catch (_) {}
  try {
    const pushes = await db.prepare(
      `SELECT CASE WHEN status = 'failed' THEN 'failed' ELSE 'pending' END AS state, COUNT(*) AS n, MAX(updated_ts) AS ts
         FROM shopify_sync_outbox WHERE merchant = ? AND status IN (${logged ? "'pending', 'processing'" : "'pending', 'processing', 'failed'"}) GROUP BY state`
    ).bind(merchant).all();
    for (const p of pushes.results || []) {
      const item = { kind: 'push', ts: num(p.ts), state: p.state, n: num(p.n) };
      items.push(item);
      if (p.state === 'failed' && !logged) failedFallback = item;
    }
  } catch (_) {}
  /* Pourquoi ces échecs-là : le dernier message stocké de chaque ligne, rangé
     en une cause (failureCause). Au mieux : sans cette lecture, la ligne reste
     là, simplement sans cause. */
  if (failedFallback) {
    try {
      const reasons = await db.prepare(
        `SELECT last_error, COUNT(*) AS n FROM shopify_sync_outbox WHERE merchant = ? AND status = 'failed' GROUP BY last_error`
      ).bind(merchant).all();
      /** @type {Record<string, number>} */
      const counts = {};
      for (const r of reasons.results || []) {
        const cause = failureCause(String(r.last_error || ''));
        counts[cause] = (counts[cause] || 0) + num(r.n);
      }
      const causes = rankCauses(counts);
      if (causes.length) { failedFallback.causes = causes; failedFallback.causeCounts = Object.fromEntries(causes.map((c) => [c, counts[c]])); }
    } catch (_) {}
  }
  if (named.length) {
    const names = await variantNames(db, merchant, named.flatMap((x) => x.ids));
    for (const { item, ids } of named) {
      const list = ids.map((id) => names.get(id)).filter(Boolean);
      if (list.length) item.names = /** @type {string[]} */ (list);
    }
  }
  try {
    const shops = [String(row.shop_domain || '').toLowerCase()];
    if (row.channel_link_id) {
      const link = await db.prepare(
        `SELECT json_extract(config, '$.myshopifyDomain') AS permanent FROM channel_links
          WHERE id = ? AND merchant = ? AND json_valid(config)`
      ).bind(row.channel_link_id, merchant).first();
      const permanent = String(link && link.permanent || '').toLowerCase().slice(0, 120);
      if (permanent && !shops.includes(permanent)) shops.push(permanent);
    }
    if (shops[0] && since) {
      const hooks = await db.prepare(
        `SELECT topic, COUNT(*) AS n, MAX(received_ts) AS ts FROM shopify_webhook_events
          WHERE shop_domain IN (${shops.map(() => '?').join(', ')}) AND received_ts >= ?
            AND topic IN (${TOPICS.map(() => '?').join(', ')})
          GROUP BY topic, received_ts / ${HOUR} ORDER BY ts DESC LIMIT ?`
      ).bind(...shops, since, ...TOPICS, limit).all();
      for (const h of hooks.results || []) items.push({ kind: 'hook', ts: num(h.ts), topic: h.topic, n: num(h.n) });
    }
  } catch (_) {}
  /* The last sync and the connection always keep their line (note Fable du
     30 nov. : a busy day of orders pushed them out of the eight). */
  /** @type {ActivityItem[]} */
  const fixed = [];
  if (num(row.last_sync_ts)) fixed.push({ kind: 'sync', ts: num(row.last_sync_ts) });
  if (since) fixed.push({ kind: 'connected', ts: since, shop: String(row.shop_domain || '') });
  const rest = items.filter((x) => x.ts > 0).sort((a, b) => b.ts - a.ts).slice(0, Math.max(0, limit - fixed.length));
  return rest.concat(fixed).sort((a, b) => b.ts - a.ts).slice(0, limit);
}
