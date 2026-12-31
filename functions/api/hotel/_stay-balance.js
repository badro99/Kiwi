// Only explicitly linked folios count. Room number alone can identify a later
// guest. Paid lodging lines settle the accepted stay price; never add it twice.
// `linked` says whether a dashboard folio belongs to this stay. Without one the
// server does not know what was paid: the hotel till keeps its own payments, so
// an absent folio is not an unpaid stay, and the checkout guard stays silent.
/* One bill per stay. A guest moved to another room used to leave a copy of the bill in the old
 * one (28 Dec 2026): a copy whose every line is in the other bill counts once. */
export function ownFolios(folios, stayId) {
  const own = folios.filter(f => f && f.stayId === stayId);
  if (own.length < 2) return own;
  const lines = f => (Array.isArray(f.lines) ? f.lines : []).map(l => [l?.t, l?.label, l?.amt, l?.src].join('|'));
  const holds = (a, b) => { const left = lines(a); return lines(b).every(x => { const i = left.indexOf(x); if (i < 0) return false; left.splice(i, 1); return true; }); };
  const weight = f => (f.closedAt ? 1e15 : 0) + (+f.updatedAt || 0);
  return own.filter((f, i) => !own.some((g, j) => j !== i && holds(g, f) && (!holds(f, g) || weight(g) > weight(f) || (weight(g) === weight(f) && j < i))));
}
export function stayBalance(stay, folios = [], charges = []) {
  const cents = value => {
    const n = Math.round(Number(value) * 100);
    if (!Number.isSafeInteger(n)) throw new Error('invalid-stay-money');
    return n;
  };
  let total = cents(stay.hotel.total), paid = 0;
  const own = ownFolios(folios, stay.id);
  for (const f of own) {
    for (const line of f.lines || []) {
      const amount = cents(line.amt);
      if (line.src !== 'room') total += amount;
      if (line.paid === true) paid += amount;
    }
  }
  const reversed = new Set(charges.filter(c => c.kind === 'room-charge-reversal').map(c => c.reversal_of));
  for (const c of charges) {
    if (c.kind === 'room-charge' && !reversed.has(c.id)) total += Number(c.amount_cents);
    // Taken at the hotel till (stay-payments.js), net of a void or refund (chargeBalanceSQL).
    if (c.kind === 'stay-payment') paid += Number(c.amount_cents);
  }
  if (!Number.isSafeInteger(total) || !Number.isSafeInteger(paid) || !Number.isSafeInteger(total - paid)) throw new Error('invalid-stay-money');
  return { totalCents: total, paidCents: paid, owedCents: total - paid, linked: own.length > 0 };
}
// A stay-payment counts what the till kept: its sale voided, it stops counting; refunded (sale_audit), the refund comes off.
export const chargeBalanceSQL = "SELECT e.id AS id,e.kind AS kind,CASE WHEN e.kind='stay-payment' THEN MAX(0,e.amount_cents-COALESCE((SELECT SUM(ABS(COALESCE(a.amount_cents,a.amount*100))) FROM sale_audit a WHERE a.merchant=e.merchant AND a.sale_id=e.sale_id AND a.action='refund'),0)) ELSE e.amount_cents END AS amount_cents,e.reversal_of AS reversal_of FROM hotel_room_charge_events e WHERE e.merchant=? AND e.stay_id=? AND (e.kind<>'stay-payment' OR EXISTS (SELECT 1 FROM sales s WHERE s.merchant=e.merchant AND s.id=e.sale_id AND COALESCE(s.void_ts,0)=0)) ORDER BY e.id";
export async function checkoutBalance(env, merchant, stay, roomsData, ledger) {
  const rooms = typeof roomsData === 'string' ? JSON.parse(roomsData) : roomsData;
  const charges = ledger ? (await env.DB.prepare(
    chargeBalanceSQL
  ).bind(merchant, stay.id).all()).results || [] : [];
  const balance = stayBalance(stay, Array.isArray(rooms?.folios) ? rooms.folios : [], charges);
  Object.defineProperty(balance, 'guard', { value: { roomsData: roomsData ?? null, ledger, stayId: stay.id, charges: JSON.stringify(charges) } });
  return balance;
}
