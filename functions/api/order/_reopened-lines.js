/* LES PLATS D'UNE NOTE ROUVERTE. Une vente annulée puis rouverte (sale/cancel.js › voidAndReopen)
 * revient sur une visite neuve ; ses commandes restent rangées, et réglées, sous la visite où elles
 * ont été prises. queue.js passe ces lectures par le contexte (ctx.reopenedLines) :
 *   find      le plat à retirer (_queue-quantities.js › voidLine) ;
 *   voidSold  sa trace, quand seule la vente annulée le connaît ;
 *   current   les additions rouvertes telles qu'elles sont maintenant (_queue-poll.js). */

const rowsOf = (raw) => { try { const rows = JSON.parse(raw || '[]'); return Array.isArray(rows) ? rows : []; } catch (_) { return []; } };
const low = (value) => String(value || '').trim().toLowerCase();
const sameDish = (line, itemId, name) => (!!itemId && String(line.itemId || '') === String(itemId)) || low(line.name) === low(name);

/* La réouverture d'une vente : { impact, ts }, ou null. */
async function reopening(env, merchant, saleId) {
  const row = await env.DB.prepare(`SELECT impact, ts FROM sale_audit
    WHERE merchant = ? AND sale_id = ? AND action = 'reopen' ORDER BY ts DESC LIMIT 1`).bind(merchant, String(saleId)).first();
  if (!row) return null;
  try { return { impact: JSON.parse(row.impact || '{}') || {}, ts: Number(row.ts) || 0 }; } catch (_) { return null; }
}

/* Les visites par lesquelles la note est passée, en remontant ses réouvertures (huit au plus). */
async function noteVisits(env, merchant, impact) {
  const ids = [];
  for (let at = String(impact.fromSession || ''); at && !ids.includes(at) && ids.length < 8;) {
    ids.push(at);
    const row = await env.DB.prepare(`SELECT json_extract(impact, '$.fromSession') AS id FROM sale_audit
      WHERE merchant = ? AND action = 'reopen' AND json_valid(impact) AND json_extract(impact, '$.sessionId') = ?
      ORDER BY ts DESC LIMIT 1`).bind(merchant, at).first();
    at = String((row && row.id) || '');
  }
  return ids;
}

/* UN PLAT À RETIRER. La recherche ordinaire (les commandes à payer) répondait « order-not-found » et le
 * plat restait sur l'addition, code du responsable accepté ou non. Il se retrouve par l'identifiant de
 * sa ligne dans les visites de la note, tant que la visite en cours est ouverte :
 *   { order }  la commande qui le porte ;
 *   { sold }   un plat encaissé sans être passé par la file : la ligne du ticket annulé ;
 *   { error, status }. */
async function find(env, merchant, { saleId, sessionId, lineId, itemId, name }) {
  const visit = await env.DB.prepare(`SELECT id FROM table_sessions WHERE id = ? AND merchant = ? AND status = 'open'`)
    .bind(sessionId, merchant).first();
  if (!visit) return { error: 'visit-closed', status: 409 };
  const past = await reopening(env, merchant, saleId);
  if (!past) return { error: 'order-not-found', status: 404 };
  /* La visite ouverte est celle où CETTE vente est revenue, pas n'importe quelle table ouverte. */
  if (String(past.impact.sessionId || '') !== sessionId) return { error: 'visit-closed', status: 409 };
  const visits = await noteVisits(env, merchant, past.impact);
  const found = visits.length ? await env.DB.prepare(`SELECT id, table_no, total, lines, status, updated_ts, number FROM orders
     WHERE merchant = ? AND paid_ts IS NOT NULL AND status <> 'rejected' AND session_id IN (${visits.map(() => '?').join(',')})
     ORDER BY created_ts DESC LIMIT 200`).bind(merchant, ...visits).all() : null;
  const orders = (found && found.results) || [];
  const order = orders.find((o) => rowsOf(o.lines).some((l) => String((l && l.uid) || '') === lineId))
    || orders.find((o) => rowsOf(o.lines).some((l) => l && !l.uid && String(l.id || '') === String(itemId || lineId)));
  if (order) return { order };
  const sold = (Array.isArray(past.impact.lines) ? past.impact.lines : []).find((l) => l && Number(l.qty) > 0 && sameDish(l, itemId, name));
  if (!sold) return { error: 'line-not-on-order', status: 404 };
  return { sold: { saleId, name: String(sold.name || 'Article').slice(0, 80), itemId: String(sold.itemId || itemId || ''),
    qty: Number(sold.qty), price: Math.round(Number(sold.total || 0) / Number(sold.qty) * 100) / 100 } };
}

/* Il n'y a pas de commande à corriger : seulement la trace, au nom de la personne, et jamais plus que
 * la quantité vendue. Faux quand rien n'a été écrit. */
async function voidSold(env, merchant, sold, { id, sessionId, table, qty, reason, isWaste, actor, now }) {
  const done = await env.DB.prepare(`INSERT INTO kitchen_voids (id, merchant, order_id, table_no, item_id, item_name, qty, price, reason, is_waste, actor, status, created_ts)
    SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'approved', ?
     WHERE EXISTS (SELECT 1 FROM table_sessions WHERE id = ? AND merchant = ? AND status = 'open')
       AND (SELECT COALESCE(SUM(qty), 0) FROM kitchen_voids WHERE merchant = ? AND order_id = ? AND item_name = ? AND status = 'approved') + ? <= ?`)
    .bind(id, merchant, sold.saleId, table || '', sold.itemId, sold.name, qty, sold.price, reason, isWaste, actor, now,
      sessionId, merchant, merchant, sold.saleId, sold.name, qty, Math.ceil(sold.qty)).run();
  return !!Number(done && done.meta && done.meta.changes);
}

/* Le téléphone du serveur affichait encore les plats retirés et le montant d'avant. Une remise du
 * ticket garde sa proportion. Une lecture impossible laisse l'addition comme elle était. */
async function currentBill(env, merchant, bill) {
  const past = await reopening(env, merchant, bill.saleId);
  if (!past) return bill;
  bill = { ...bill, part: !!past.impact.splitFlowId };   // une part d'une addition divisée, ou la note entière
  const visits = await noteVisits(env, merchant, past.impact);
  const rows = await env.DB.prepare(`SELECT item_id, item_name, qty FROM kitchen_voids
     WHERE merchant = ? AND status = 'approved' AND created_ts >= ? AND (order_id = ? OR order_id IN
       (SELECT id FROM orders WHERE merchant = ? AND paid_ts IS NOT NULL AND session_id IN (${visits.map(() => '?').join(',') || "''"})))`)
    .bind(merchant, past.ts, String(bill.saleId), merchant, ...visits).all();
  const removed = (rows && rows.results) || [];
  if (!removed.length) return bill;
  const ids = Array.isArray(past.impact.lines) ? past.impact.lines.map((l) => String((l && l.itemId) || '')) : [];
  const lines = bill.lines.map((l, i) => ({ ...l, itemId: ids[i] || '' }));
  const gross = lines.reduce((sum, l) => sum + l.total, 0);
  let left = gross;
  for (const v of removed) {
    const line = lines.find((l) => l.qty > 0 && sameDish(l, v.item_id, v.item_name));
    if (!line) continue;
    const qty = Math.min(line.qty, Number(v.qty) || 0), off = line.total * qty / line.qty;
    line.qty -= qty;
    line.total = Math.round((line.total - off) * 100) / 100;
    left -= off;
  }
  return { ...bill, amountCents: gross > 0 ? Math.max(0, Math.round(bill.amountCents * left / gross)) : bill.amountCents,
    lines: lines.filter((l) => l.qty > 0).map(({ name, qty, total }) => ({ name, qty, total })) };
}
async function current(env, merchant, bills) {
  if (!Array.isArray(bills) || !bills.length) return bills;
  return Promise.all(bills.map((bill) => currentBill(env, merchant, bill).catch(() => bill)));
}

export const reopenedLines = { find, voidSold, current };
