// GET /api/notifications?merchant=<slug> — what the owner should know from the
// last 24 hours, counted from rows Kiwi already writes (no new table):
//   · print-failed   : print_jobs that failed or expired (a ticket nobody got);
//   · web-orders     : online orders still waiting for a yes or no;
//   · orders-pending : QR / OrderPro / delivery orders not accepted yet;
//   · bookings       : new hotel stays and new table reservations;
//   · voids          : sales cancelled, with their amount;
//   · refunds        : card refunds issued;
//   · contracts      : CDD and internships from the Team document that end in
//                      the next 30 days, or ended in the last 14 and are still
//                      on the roster (a count and the nearest day, no name).
// Every query is its own try: prod D1 can lag schema.sql, and a missing table
// drops its line instead of the whole answer. Counts and amounts only: no guest
// name, phone or code ever leaves here. Owner, or a manager allowed to read
// revenue (MIN_TIER in functions/auth/_session-tier.js).
import { json, entitledMerchant, teamRemovedIds } from '../auth/_lib.js';
import { businessDate } from './_business-day.js';

const DAY = 86400000;
const SLUG = /^[a-z0-9][a-z0-9-]{0,63}$/;
const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);
const list = (v) => (Array.isArray(v) ? v : v && typeof v === 'object' ? Object.values(v) : []);
const ts = (v) => { const n = typeof v === 'number' ? v : Date.parse(v); return Number.isFinite(n) ? n : 0; };
const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;

/* pure: fixed-term contracts (CDD, stage) that need the owner soon. Counted on
 * Morocco's civil day (the zone law, cutoff 0: a contract ends at midnight,
 * not at the till's 5 h); a removed or deleted member never counts. */
export function contractsDue(raw, now = Date.now()) {
  let doc = null;
  try { doc = typeof raw === 'string' ? JSON.parse(raw || '{}') : raw; } catch (_) { return null; }
  if (!doc || typeof doc !== 'object') return null;
  const removed = teamRemovedIds(doc);
  const t0 = Date.parse(businessDate(now, 0) + 'T00:00:00Z');
  let n = 0, days = null;
  for (const m of Array.isArray(doc.members) ? doc.members : []) {
    if (!m || typeof m !== 'object' || !m.id || m.deleted || removed.has(String(m.id))) continue;
    if (m.contract !== 'CDD' && m.contract !== 'Stage') continue;
    const end = String(m.endDate || '');
    if (!ISO_DAY.test(end)) continue;
    const d = Math.round((Date.parse(end + 'T00:00:00Z') - t0) / DAY);
    if (!Number.isFinite(d) || d < -14 || d > 30) continue;
    n++; if (days === null || d < days) days = d;
  }
  return n ? { kind: 'contracts', n, at: null, days, nav: { action: 'nav-equipe' } } : null;
}

export async function notificationsFor(db, merchant, now = Date.now()) {
  const since = now - DAY;
  const one = async (sql, ...args) => { try { return (await db.prepare(sql).bind(...args).first()) || {}; } catch (_) { return null; } };
  const items = [];
  const add = (kind, row, extra) => { if (row && num(row.n) > 0) items.push({ kind, n: num(row.n), at: num(row.at) || null, ...(extra || {}) }); };

  add('print-failed', await one(`SELECT COUNT(*) AS n, MAX(created_ts) AS at FROM print_jobs
    WHERE merchant = ? AND status IN ('failed', 'expired') AND created_ts >= ?`, merchant, since), { nav: { action: 'settings' } });
  add('web-orders', await one(`SELECT COUNT(*) AS n, MIN(created_ts) AS at FROM web_orders
    WHERE merchant = ? AND status = 'pending'`, merchant), { nav: { action: 'nav-weborders' } });
  add('orders-pending', await one(`SELECT COUNT(*) AS n, MIN(created_ts) AS at FROM orders
    WHERE merchant = ? AND status = 'pending' AND created_ts >= ?`, merchant, since));
  const stays = await one(`SELECT COUNT(*) AS n, MAX(created_ts) AS at FROM hotel_reservations
    WHERE merchant = ? AND created_ts >= ? AND status NOT IN ('cancelled', 'no_show')`, merchant, since);
  let tables = null;
  const doc = await one("SELECT data FROM store_docs WHERE merchant = ? AND feature = 'reservations'", merchant);
  if (doc && doc.data) {
    try {
      const d = JSON.parse(doc.data) || {};
      const fresh = ['list', 'bookings'].flatMap((k) => list(d[k])).filter((r) => r && !r.deleted && !r.cancelled && r.status !== 'cancelled' && ts(r.createdAt || r.at) >= since);
      tables = { n: fresh.length, at: fresh.reduce((m, r) => Math.max(m, ts(r.createdAt || r.at)), 0) };
    } catch (_) {}
  }
  const bookingN = num(stays && stays.n) + num(tables && tables.n);
  if (bookingN > 0) {
    items.push({ kind: 'bookings', n: bookingN, at: Math.max(num(stays && stays.at), num(tables && tables.at)) || null,
      nav: { action: num(stays && stays.n) >= num(tables && tables.n) ? 'nav-sejours' : 'nav-reservations' } });
  }
  const vd = await one(`SELECT COUNT(*) AS n, COALESCE(SUM(amount_cents), 0) AS cents, MAX(voided_ts) AS at FROM sale_void_history
    WHERE merchant = ? AND voided_ts >= ?`, merchant, since);
  add('voids', vd, { cents: num(vd && vd.cents), nav: { action: 'nav-transactions' } });
  const rf = await one(`SELECT COUNT(*) AS n, COALESCE(SUM(amount_cents), 0) AS cents, MAX(created_ts) AS at FROM payment_refunds
    WHERE merchant = ? AND created_ts >= ?`, merchant, since);
  add('refunds', rf, { cents: num(rf && rf.cents), nav: { action: 'nav-transactions' } });
  const team = await one("SELECT data FROM store_docs WHERE merchant = ? AND feature = 'team'", merchant);
  const due = team && contractsDue(team.data, now);
  if (due) items.push(due);
  return { items, since };
}

export async function onRequestGet({ request, env }) {
  if (!env || !env.DB) return json({ error: 'no-db' }, 503);
  const asked = String(new URL(request.url).searchParams.get('merchant') || '').slice(0, 64);
  if (!SLUG.test(asked)) return json({ error: 'merchant' }, 400);
  const merchant = await entitledMerchant(request, env, asked);
  if (!merchant || merchant !== asked) return json({ error: 'forbidden' }, 403);
  return json({ ok: true, ...(await notificationsFor(env.DB, merchant)) }, 200, { 'Cache-Control': 'private, no-store' });
}
