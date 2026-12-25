// D1 batches are ordered transactions. If an optional table/column is
// missing, retry each statement with its own original degradation policy.
// Some local adapters implement batch only for writes (no SELECT results).
export async function pollBatch(db, statements) {
  if (typeof db.batch !== 'function') return null;
  try {
    const results = await db.batch(statements());
    if (results.every(r => r.success !== false) && Array.isArray(results.at(-1)?.results)) return results;
  } catch (_) {}
  return null;
}

// Same calculation as visitCredits in _visit-cover.js. Start with unvoided
// payments, then look up only their settled tickets via idx_orders_session.
// With no payments there is no second scan of the merchant's order history.
// `voided`: the visit's cancelled sales, by id. A waiter's phone keeps each
// share it collected; without the name of the one the till cancelled it said
// « Réglé » for ever and collected only the other half.
export async function pollCredits(db, merchant, sessions) {
  const ids = sessions.map(s => String(s.id)).filter(Boolean);
  if (!ids.length) return { credits: new Map(), voided: new Map() };
  const paid = await db.prepare(
    `SELECT s.session_id AS id, COALESCE(SUM(COALESCE(s.gross_amount_cents, s.amount_cents)) FILTER (WHERE s.void_ts IS NULL), 0) AS cents,
       json_group_array(s.id) FILTER (WHERE s.void_ts IS NOT NULL) AS gone,
       (SELECT COALESCE(SUM(CAST(ROUND(o.total * 100) AS INTEGER)), 0) FROM orders o
          WHERE o.merchant = s.merchant AND o.session_id = s.session_id
            AND o.paid_ts IS NOT NULL AND o.status <> 'rejected') AS used
       FROM sales s WHERE s.merchant = ?
         AND s.session_id IN (${ids.map(() => '?').join(',')}) GROUP BY s.session_id`
  ).bind(merchant, ...ids).all();
  const credits = new Map(), voided = new Map();
  for (const row of paid.results) {
    const left = (Number(row.cents) || 0) - (Number(row.used) || 0);
    if (left > 0) credits.set(String(row.id), left);
    const gone = JSON.parse(row.gone || '[]');
    if (gone.length) voided.set(String(row.id), gone.map(String));
  }
  return { credits, voided };
}
