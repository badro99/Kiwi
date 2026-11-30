// Fil « Activité récente » du panneau Shopify (GET /api/shopify/status › activity).
// Lu dans les tables qui existent déjà, sans migration : commandes qui touchent le
// stock (shopify_inbound_stock), envois du stock Kiwi encore en file ou en échec
// (shopify_sync_outbox ; un envoi réussi efface sa ligne, la dernière synchro le
// dit), ce que Shopify a signalé (shopify_webhook_events, regroupé par heure),
// la dernière synchro et la connexion. Seuls des champs d'affichage sortent :
// jamais de payload ni de texte d'erreur. tools/shopify-activity-test.mjs le tient.
//
// Audit GPT du 30 nov. 2026 : shopify_webhook_events n'a pas de colonne
// commerce, seulement le domaine. Une boutique déconnectée chez A puis reliée
// chez B gardait l'historique de A ; on ne lit donc que depuis la connexion en
// cours (la déconnexion efface la ligne, une nouvelle connexion repart de
// zéro). Et Shopify signe ses webhooks du domaine permanent, que le lien de
// canal garde une fois connu (samePermanentShop, api/channel/shopify/[link].js).

const HOUR = 3600e3;
// Les commandes se lisent déjà sur leur propre ligne ; une annulation aussi.
const TOPICS = ['inventory_levels/update', 'refunds/create'];

/** @param {unknown} v */
const num = (v) => Math.max(0, Number(v) || 0);

/**
 * @typedef {{ kind: string, ts: number, state?: string, ref?: string, n?: number, topic?: string, shop?: string }} ActivityItem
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
  try {
    const orders = await db.prepare(
      `SELECT order_ref, status, last_error, updated_ts FROM shopify_inbound_stock
        WHERE merchant = ? ORDER BY updated_ts DESC LIMIT ?`
    ).bind(merchant, limit).all();
    for (const o of orders.results || []) {
      const state = o.status === 'done' && o.last_error === 'commande-annulee' ? 'cancelled'
        : ['done', 'pending', 'dead'].includes(o.status) ? o.status : 'pending';
      items.push({ kind: 'order', ts: num(o.updated_ts), state, ref: String(o.order_ref || '').slice(0, 40) });
    }
    const pushes = await db.prepare(
      `SELECT CASE WHEN status = 'failed' THEN 'failed' ELSE 'pending' END AS state, COUNT(*) AS n, MAX(updated_ts) AS ts
         FROM shopify_sync_outbox WHERE merchant = ? AND status IN ('pending', 'processing', 'failed') GROUP BY state`
    ).bind(merchant).all();
    for (const p of pushes.results || []) items.push({ kind: 'push', ts: num(p.ts), state: p.state, n: num(p.n) });
    const shops = [String(row.shop_domain || '').toLowerCase()];
    if (row.channel_link_id) {
      const link = await db.prepare(
        `SELECT json_extract(config, '$.myshopifyDomain') AS permanent FROM channel_links
          WHERE id = ? AND merchant = ? AND json_valid(config)`
      ).bind(row.channel_link_id, merchant).first();
      const permanent = String(link && link.permanent || '').toLowerCase().slice(0, 120);
      if (permanent && !shops.includes(permanent)) shops.push(permanent);
    }
    if (shops[0] && num(row.connected_ts)) {
      const hooks = await db.prepare(
        `SELECT topic, COUNT(*) AS n, MAX(received_ts) AS ts FROM shopify_webhook_events
          WHERE shop_domain IN (${shops.map(() => '?').join(', ')}) AND received_ts >= ?
            AND topic IN (${TOPICS.map(() => '?').join(', ')})
          GROUP BY topic, received_ts / ${HOUR} ORDER BY ts DESC LIMIT ?`
      ).bind(...shops, num(row.connected_ts), ...TOPICS, limit).all();
      for (const h of hooks.results || []) items.push({ kind: 'hook', ts: num(h.ts), topic: h.topic, n: num(h.n) });
    }
  } catch (_) { /* a missing table on an old database leaves the rest of the panel intact */ }
  /* The last sync and the connection always keep their line (note Fable du
     30 nov. : a busy day of orders pushed them out of the eight). */
  /** @type {ActivityItem[]} */
  const fixed = [];
  if (num(row.last_sync_ts)) fixed.push({ kind: 'sync', ts: num(row.last_sync_ts) });
  if (num(row.connected_ts)) fixed.push({ kind: 'connected', ts: num(row.connected_ts), shop: String(row.shop_domain || '') });
  const rest = items.filter((x) => x.ts > 0).sort((a, b) => b.ts - a.ts).slice(0, Math.max(0, limit - fixed.length));
  return rest.concat(fixed).sort((a, b) => b.ts - a.ts).slice(0, limit);
}
