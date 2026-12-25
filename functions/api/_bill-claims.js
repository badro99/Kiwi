/* functions/api/_bill-claims.js · une seule vente par note
 *
 * sale_settlement_keys garde, pour chaque note (ou part d'une note partagée), la
 * vente qui l'a réglée : deux caisses qui encaissent la même table écrivent une
 * seule ligne (POST /api/sale).
 */
export async function claimRestaurantBill(env, merchant, sessionId, number, day, id) {
  await env.DB.prepare(`INSERT OR IGNORE INTO sale_settlement_keys
    (merchant,session_id,order_number,business_day,sale_id,created_ts) VALUES(?,?,?,?,?,?)`)
    .bind(merchant, sessionId, number, day, id, Date.now()).run();
  return await env.DB.prepare(`SELECT sale_id FROM sale_settlement_keys
    WHERE merchant = ? AND session_id = ? AND order_number = ? AND business_day = ?`)
    .bind(merchant, sessionId, number, day).first();
}
/* A voided payment releases its bill, or its share of a split: the cashier corrects
   the method or amount and settles it again. Only the voided holder is replaced, so
   two corrections cannot both take the key. */
export async function takeVoidedClaim(env, merchant, sessionId, number, day, voidedId, id) {
  const moved = await env.DB.prepare(`UPDATE sale_settlement_keys SET sale_id = ?, created_ts = ?
    WHERE merchant = ? AND session_id = ? AND order_number = ? AND business_day = ? AND sale_id = ?`)
    .bind(id, Date.now(), merchant, sessionId, number, day, voidedId).run();
  return !!Number(moved && moved.meta && moved.meta.changes);
}
/* The sale a split share is written under. One key per share, so two phones paying it
   write one row. A share paid, cancelled and paid again kept the CANCELLED sale's id:
   the money was in the drawer, the books held only the crossed-out line. */
export async function splitShareSale(env, merchant, key, id) {
  const holder = async () => { const claim = await claimRestaurantBill(env, merchant, 'split', key, '', id); return (claim && claim.sale_id) || ''; };
  const held = await holder();
  if (!held || held === id) return held;
  const rows = await env.DB.prepare('SELECT id, void_ts FROM sales WHERE merchant = ? AND id IN (?, ?)').bind(merchant, held, id).all();
  const known = new Map(((rows && rows.results) || []).map((row) => [String(row.id), row]));
  if (known.has(id)) return id;   // a payment already written answers for itself
  if (!known.has(held) || known.get(held).void_ts == null) return held;
  return (await takeVoidedClaim(env, merchant, 'split', key, '', held, id)) ? id : holder();
}
