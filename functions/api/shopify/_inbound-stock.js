// Inbound stock retries are separate from the outbound Shopify stock outbox.
// No customer/address data is necessary to replay an inventory movement.
/* Une commande dont une ligne ne se résout jamais (variante retirée du lien,
 * catalogue illisible) ne tourne pas pour toujours : après ce nombre d'essais,
 * avec l'attente qui monte jusqu'à une heure (≈ 14 h au total), elle passe en
 * « dead » et le panneau de santé du connecteur la signale pour un traitement
 * manuel. Le stock n'a jamais été touché pour la ligne en cause. */
import { loadParts } from '../_catalog-parts.js';

export const INBOUND_MAX_ATTEMPTS = 20;

async function ensure(db) {
  // Schema owned by migrations 0001–0010.
}

export async function enqueueInboundStock(env, merchant, order) {
  await ensure(env.DB);
  const ref = String(order.id || order.name || '').slice(0, 96);
  if (!ref) throw new Error('order-ref-required');
  /* `name` (« #1047 ») is what the merchant knows the order by: the activity feed reads it. */
  const payload = JSON.stringify({ id: ref, name: String(order.name || '').slice(0, 40), created_at: order.created_at, line_items: (order.line_items || []).map(line => ({
    id: String(line.id || line.variant_id || ''), variant_id: String(line.variant_id || ''), quantity: line.quantity,
  })) });
  await env.DB.prepare(`INSERT INTO shopify_inbound_stock
    (merchant, order_ref, payload, created_ts, updated_ts) VALUES (?, ?, ?, ?, ?)
    ON CONFLICT(merchant, order_ref) DO NOTHING`).bind(merchant, ref, payload, Date.now(), Date.now()).run();
}

export async function flushInboundStock(env, apply, merchant = '', ref = '', limit = 50) {
  await ensure(env.DB);
  const rows = await env.DB.prepare(`SELECT * FROM shopify_inbound_stock
    WHERE status = 'pending' AND next_ts <= ?
      AND (? = '' OR merchant = ?) AND (? = '' OR order_ref = ?)
    ORDER BY next_ts, created_ts LIMIT ?`)
    .bind(Date.now(), merchant, merchant, ref, ref, Math.min(100, Math.max(1, limit))).all();
  let completed = 0, pending = 0;
  for (const row of rows.results || []) {
    let result, error = '';
    try { result = await apply(env, row.merchant, JSON.parse(row.payload)); }
    catch (_) { error = 'inventory-write-failed'; }
    const done = !!result && !result.unmatched;
    if (result && result.short) error = JSON.stringify({ code: 'stock-short', orderRef: row.order_ref, short: result.short });
    if (!done && !error) error = 'inventory-mapping-or-write-pending';
    const attempts = Number(row.attempts || 0) + 1;
    const dead = !done && attempts >= INBOUND_MAX_ATTEMPTS;
    await env.DB.prepare(`UPDATE shopify_inbound_stock
      SET status = ?, attempts = ?, next_ts = ?, last_error = ?, updated_ts = ?
      WHERE merchant = ? AND order_ref = ? AND status = 'pending'`)
      .bind(done ? 'done' : dead ? 'dead' : 'pending', attempts,
        done ? 0 : Date.now() + Math.min(3600000, 15000 * Math.pow(2, Math.min(attempts, 8))),
        error, Date.now(), row.merchant, row.order_ref).run();
    // Expose the outstanding reconciliation in the existing merchant connector
    // health panel; never erase an unrelated outbound/provider error.
    try {
      if (dead) await env.DB.prepare(`UPDATE shopify_connections SET last_error = ?, updated_ts = ? WHERE merchant = ?`)
        .bind(JSON.stringify({ code: 'stock-dead', orderRef: row.order_ref, attempts }), Date.now(), row.merchant).run();
      else if (!done) await env.DB.prepare(`UPDATE shopify_connections SET last_error = ?, updated_ts = ? WHERE merchant = ?`)
        .bind(JSON.stringify({ code: 'stock-pending', orderRef: row.order_ref }), Date.now(), row.merchant).run();
      else if (result.short) await env.DB.prepare(`UPDATE shopify_connections SET last_error = ?, updated_ts = ? WHERE merchant = ?`)
        .bind(JSON.stringify({ code: 'stock-short', orderRef: row.order_ref, short: result.short }), Date.now(), row.merchant).run();
      else await env.DB.prepare(`UPDATE shopify_connections SET last_error = '', updated_ts = ?
        WHERE merchant = ? AND last_error IN (?, ?) AND NOT EXISTS
          (SELECT 1 FROM shopify_inbound_stock WHERE merchant = ? AND status = 'pending')`)
        .bind(Date.now(), row.merchant, JSON.stringify({ code: 'stock-pending', orderRef: row.order_ref }), 'Stock Shopify à synchroniser : commande ' + row.order_ref, row.merchant).run();
    } catch (_) { /* Retry ownership is durable even if the health projection fails. */ }
    if (done) completed++; else if (!dead) pending++;
  }
  return { completed, pending };
}

// A manual retry reopens only orders whose entire mapping exists again.
export async function retryDeadInboundStock(env, merchant) {
  const rows = await env.DB.prepare("SELECT order_ref, payload FROM shopify_inbound_stock WHERE merchant = ? AND status = 'dead'").bind(merchant).all();
  const links = await env.DB.prepare("SELECT shopify_variant_id, kiwi_variant_id FROM shopify_variant_links WHERE merchant = ? AND status IN ('active','drift')").bind(merchant).all();
  const catalog = await loadParts(env.DB, merchant, await env.DB.prepare('SELECT data FROM catalogs WHERE merchant = ?').bind(merchant).first());
  const data = JSON.parse(catalog?.data || '{}');
  const variants = new Set((data.variants || []).map(v => String(v.id)));
  const mapped = new Map((links.results || []).map(l => [String(l.shopify_variant_id), String(l.kiwi_variant_id)]));
  for (const row of rows.results || []) {
    let order; try { order = JSON.parse(row.payload); } catch (_) { continue; }
    const lines = order.line_items;
    if (!Array.isArray(lines) || !lines.length || !lines.every(l => {
      const raw = String(l.variant_id || '');
      const gid = raw.startsWith('gid://') ? raw : 'gid://shopify/ProductVariant/' + raw;
      return variants.has(mapped.get(gid)) && Number(l.quantity) > 0;
    })) continue;
    await env.DB.prepare("UPDATE shopify_inbound_stock SET status = 'pending', attempts = 0, next_ts = 0, updated_ts = ? WHERE merchant = ? AND order_ref = ? AND status = 'dead'")
      .bind(Date.now(), merchant, row.order_ref).run();
  }
}
