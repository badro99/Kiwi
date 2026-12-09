// One door for every departure (B32 · B33).
//
// B32 · A stay with no folio used to leave in one click: the server only
// guarded stays whose folio it could read, and called the rest "paid
// elsewhere". Nothing was paid elsewhere: group rooms and stays checked in
// before folios existed simply had no place to take money. Now the folio is
// the place (the dashboard opens one for any in-house stay), so a stay
// without one has paid nothing the server knows of, and leaving with the
// balance needs the manager code like every other unpaid departure.
//
// B33 · A departure after the booked date is not an on-time departure. Before
// closing, the desk says what the extra nights are: billed (the stay is
// extended to today, price rows included, so the pre-invoice keeps matching)
// or a date correction (the guest left on the booked date and the desk
// recorded it late). Nothing is decided silently.
import { checkoutBalance } from './_stay-balance.js';
import { json } from '../../auth/_lib.js';

const DAY = 86400000;
const addDays = (date, n) => new Date(Date.parse(date + 'T12:00:00Z') + n * DAY).toISOString().slice(0, 10);

export function overstayOf(stay, today) {
  const h = stay?.hotel;
  if (!h || h.dayUse === true || !/^\d{4}-\d{2}-\d{2}$/.test(h.checkOut || '') || !(today > h.checkOut)) return null;
  const nights = Math.round((Date.parse(today + 'T12:00:00Z') - Date.parse(h.checkOut + 'T12:00:00Z')) / DAY);
  if (!(nights >= 1 && nights <= 365)) return null;
  const q = stay.commercial?.quoted && Array.isArray(stay.commercial.quote?.rows) ? stay.commercial.quote.rows : null;
  const p = Array.isArray(stay.pricing?.rows) && stay.pricing.rows.length ? stay.pricing.rows : null;
  const totalCents = Math.round(Number(h.total) * 100), booked = Math.max(1, Number(h.nights) || 1);
  // The last booked night's price when the stay has nightly rows, else the average night.
  const nightlyCents = Math.max(0, Math.round(q?.length ? q[q.length - 1].amountCents : p ? p[p.length - 1].amountCents : totalCents / booked));
  if (!Number.isSafeInteger(nightlyCents * nights)) return null;
  return { nights, nightlyCents, extraCents: nightlyCents * nights, bookedCheckOut: h.checkOut, departureDate: today };
}

// Extends the stay to the departure date. Every list that ends on the booked
// date ends on the new one, and nightly price rows gain the extra nights.
export function extendStay(stay, late, endAt) {
  const h = stay.hotel, from = late.bookedCheckOut, to = late.departureDate;
  const grow = (list) => (Array.isArray(list) ? list.map((s) => (s && s.toDate === from ? { ...s, toDate: to } : s)) : list);
  const extraRows = (rows) => {
    const last = rows[rows.length - 1];
    return Array.from({ length: late.nights }, (_, i) => ({ ...last, date: addDays(from, i) }));
  };
  h.checkOut = to;
  h.nights = (Number(h.nights) || 0) + late.nights;
  h.total = (Math.round(Number(h.total) * 100) + late.extraCents) / 100;
  h.rate = h.nights > 0 ? Math.round(h.total / h.nights * 100) / 100 : h.total;
  h.roomSegments = grow(h.roomSegments);
  h.guestSegments = grow(h.guestSegments);
  if (Array.isArray(stay.roomSegments)) stay.roomSegments = grow(stay.roomSegments);
  if (endAt) stay.endAt = endAt;
  const q = stay.commercial?.quoted ? stay.commercial.quote : null;
  if (q && Array.isArray(q.rows) && q.rows.length) {
    stay.commercial = { ...stay.commercial, quote: { ...q, rows: [...q.rows, ...extraRows(q.rows)], totalCents: (Number(q.totalCents) || 0) + late.extraCents } };
  }
  const p = stay.pricing;
  if (p && Array.isArray(p.rows) && p.rows.length) stay.pricing = { ...p, rows: [...p.rows, ...extraRows(p.rows)], totalCents: (Number(p.totalCents) || 0) + late.extraCents };
  else if (p && p.agreed === true) stay.pricing = { ...p, amountCents: (Number(p.amountCents) || 0) + late.extraCents, totalCents: (Number(p.totalCents) || 0) + late.extraCents };
}

/* Returns { response } to send as is, or { checkout } to record on the stay.
 * `stay` is mutated only when the desk chose to bill the extra nights. */
export async function checkoutGate({ request, env, merchant, actor, stay, body, now, today, endAtFor, roomsData, ledger, approver }) {
  const late = overstayOf(stay, today);
  let overstay = null;
  if (late) {
    if (body.overstay === 'bill') {
      extendStay(stay, late, endAtFor(late.departureDate, stay.hotel.departureTime));
      overstay = { policy: 'billed', nights: late.nights, nightlyCents: late.nightlyCents, extraCents: late.extraCents, bookedCheckOut: late.bookedCheckOut };
    } else if (body.overstay === 'correct') {
      overstay = { policy: 'date-corrected', nights: late.nights, bookedCheckOut: late.bookedCheckOut };
    } else {
      return { response: json({ error: 'stay-overstay', confirm: 'overstay', ...late }, 409) };
    }
  }
  let balance;
  try { balance = await checkoutBalance(env, merchant, stay, roomsData, ledger); }
  catch (_) { return { response: json({ error: 'stay-balance-unavailable' }, 503) }; }
  // A stay sold to a commercial account (agency, company) may leave with its
  // balance billed to that account: an explicit choice, recorded, no code.
  const account = stay.commercial?.accountId ? { accountId: stay.commercial.accountId, accountName: String(stay.commercial.billTo?.name || stay.commercial.billTo?.legalName || '').slice(0, 160) } : null;
  const onAccount = balance.owedCents > 0 && !!account && body.settle === 'account';
  const owed = balance.owedCents > 0 && !onAccount;
  if (owed && body.force !== true) return { response: json({ error: 'stay-unpaid', confirm: 'force', ...balance, ...(account || {}), ...(overstay ? { overstay } : {}) }, 409) };
  let approvedBy = null;
  if (owed) {
    const proof = await approver(request, env, merchant, actor, body.pin);
    if (proof.response) return { response: proof.response };
    approvedBy = proof.approvedBy;
  }
  const corrected = overstay?.policy === 'date-corrected' ? late : null;   // une date corrigée suppose un dépassement
  const checkout = {
    ...balance, ...(approvedBy ? { approvedBy } : {}), forced: owed, actor, at: now,
    ...(onAccount ? { settlement: 'account', billedTo: account } : {}),
    actualDepartureAt: corrected ? (endAtFor(corrected.bookedCheckOut, stay.hotel.departureTime) || now) : now,
    actualDepartureDate: corrected ? corrected.bookedCheckOut : today,
    billingPolicy: overstay?.policy === 'billed' ? 'overstay-billed' : 'booked-nights-retained',
    ...(overstay ? { overstay } : {}),
    cancellationFeeCents: 0,
  };
  // The balance proof travels with the write (CAS on the folio document and charges).
  Object.defineProperty(checkout, 'guard', { value: balance.guard });
  return { checkout };
}

// B41 · A no-show is declared after the evening cut-off of the arrival day,
// with its reason, and with or without the first night as its fee. A stay
// sold to an account bills it through the pre-invoice like any other line.
export const NO_SHOW_CUTOFF = '20:00';
export function firstNightCents(stay) {
  const q = stay?.commercial?.quoted && stay.commercial.quote?.rows, p = stay?.pricing?.rows, h = stay?.hotel || {};
  const n = Math.max(1, Number(h.nights) || 1), v = q?.length ? q[0].amountCents : p?.length ? p[0].amountCents : Math.round(Number(h.total) * 100 / n);
  return Number.isSafeInteger(v) && v > 0 ? v : 0;
}
export function noShowGate({ stay, body, now, actor, cutoffAt }) {
  const reason = String(body?.reason || '').trim().slice(0, 300);
  if (reason.length < 3) return { response: json({ error: 'no-show-reason-required' }, 400) };
  if (Number.isFinite(cutoffAt) && now < cutoffAt) return { response: json({ error: 'no-show-too-early', notBefore: cutoffAt }, 409) };
  const feeCents = body?.noShowFee === 'first-night' ? firstNightCents(stay) : 0;
  return { noShow: { reason, policy: feeCents ? 'first-night' : 'none', feeCents, at: now, actor } };
}
