// What the owner's bell says about a closing that does not match the server,
// and the owner's « C'est vérifié » on it (19 Dec 2026, Amira Café: the same
// alert came back every few minutes and nothing could make it stop).
//
// Three rules:
//   · a service still open is never a closing to check. Its snapshot races the
//     sales being sent, so it only counts once its business day is over;
//   · an alert is dated from the moment the closing stopped matching, not from
//     the till's last automatic re-send: it rings once;
//   · a day the owner has checked stays quiet on every device of the store,
//     unless its gap grows by more than the closing sheet's 5 MAD tolerance.
import { addBusinessDays, businessBoundary, businessDate, merchantCutoff, merchantZone } from './_business-day.js';

const FEATURE = 'z-reviewed';
const TOLERANCE_CENTS = 500;
const WEEK = 7 * 86400000;
const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);

export function validDay(day) {
  if (!/^20\d\d-\d\d-\d\d$/.test(String(day))) return false;
  const parsed = Date.parse(day + 'T00:00:00Z');
  return Number.isFinite(parsed) && new Date(parsed).toISOString().slice(0, 10) === day;
}

/* {day: {cents, at, by}} */
export async function reviewedDays(db, merchant) {
  try {
    const row = await db.prepare('SELECT data FROM store_docs WHERE merchant = ? AND feature = ?').bind(merchant, FEATURE).first();
    const days = JSON.parse((row && row.data) || '{}').days;
    return days && typeof days === 'object' ? days : {};
  } catch (_) { return {}; }
}

/* pure: the owner already checked this gap, or a smaller version of it. */
export function isReviewed(entry, cents) {
  return !!entry && Math.abs(num(cents)) <= Math.abs(num(entry.cents)) + TOLERANCE_CENTS;
}

const dayGap = (db, merchant, day) => db.prepare(`SELECT SUM(reported_cents - server_cents) AS cents FROM z_reconciliations
  WHERE merchant = ? AND business_day = ? AND status = 'mismatch'`).bind(merchant, day).first();

/* Written in SQL so two devices checking two days never erase each other. */
export async function reviewDay(db, merchant, day, by, now = Date.now()) {
  if (!validDay(day)) return { ok: false, error: 'day' };
  const entry = JSON.stringify({ cents: num(((await dayGap(db, merchant, day)) || {}).cents), at: now, by: by === 'operator' ? 'operator' : 'owner' });
  await db.prepare(`INSERT INTO store_docs (merchant, feature, data, rev, updated_ts)
    VALUES (?, ?, json_object('days', json_object(?, json(?))), 1, ?)
    ON CONFLICT (merchant, feature) DO UPDATE SET data = json_set(store_docs.data, '$.days."' || ? || '"', json(?)),
      rev = store_docs.rev + 1, updated_ts = excluded.updated_ts`)
    .bind(merchant, FEATURE, day, entry, now, day, entry).run();
  return { ok: true, day };
}

/* For the day shown on the dashboard. A sale refused after the check is news. */
export async function dayReviewed(db, merchant, day, blocked) {
  const entry = (await reviewedDays(db, merchant))[day];
  if (!entry || (blocked || []).some((b) => num(b.ts) > num(entry.at))) return false;
  try { return isReviewed(entry, ((await dayGap(db, merchant, day)) || {}).cents); } catch (_) { return false; }
}

/* The closings of the last week to check, one line per day, newest first. */
export async function closingsToCheck(db, merchant, now = Date.now()) {
  let rows;
  const env = { DB: db };
  const [zone, cutoff] = [await merchantZone(env, merchant), await merchantCutoff(env, merchant)];
  try {
    rows = (await db.prepare(`SELECT business_day AS day, reported_cents AS reported, server_cents AS server, missing_count AS missing,
        json_extract(result_json, '$.closed') AS closed, COALESCE(json_extract(result_json, '$.since'), updated_ts) AS since
      FROM z_reconciliations WHERE merchant = ? AND status = 'mismatch' AND business_day >= ?
      ORDER BY business_day DESC`).bind(merchant, businessDate(now - WEEK, cutoff, zone)).all()).results || [];
  } catch (_) { return []; }
  const today = businessDate(now, cutoff, zone);
  const days = new Map();
  for (const row of rows) {
    const day = String(row.day);
    const open = row.closed === 0 || row.closed === false;   // before this field, every row was a closing
    if (open && day >= today) continue;
    const at = open ? Math.max(num(row.since), businessBoundary(addBusinessDays(day, 1), cutoff, zone)) : num(row.since);
    const d = days.get(day) || { day, reported: 0, server: 0, missing: 0, at: 0 };
    d.reported += num(row.reported); d.server += num(row.server); d.missing += num(row.missing); d.at = Math.max(d.at, at);
    days.set(day, d);
  }
  if (!days.size) return [];
  const reviewed = await reviewedDays(db, merchant);
  return [...days.values()].map((d) => ({ ...d, cents: d.reported - d.server })).filter((d) => !isReviewed(reviewed[d.day], d.cents));
}

/* Two tills, one day. The second till's day total includes the service the
 * first till already closed, but that till never held those receipts: it can
 * only send them as a count and an amount with no ids. When the receipts the
 * server holds up to a close of that day make exactly that count and that
 * amount, they are those receipts. Anything else stays an unexplained gap. */
export async function closedServiceReceipts(db, merchant, { from, to, rows, count, cents }) {
  if (!(count > 0) || !rows.length) return [];
  let closes;
  try {
    closes = (await db.prepare(`SELECT DISTINCT occurred_ts AS ts FROM cash_session_events
      WHERE merchant = ? AND event_type = 'close' AND occurred_ts > ? AND occurred_ts <= ? ORDER BY occurred_ts LIMIT 64`)
      .bind(merchant, from, to).all()).results || [];
  } catch (_) { return []; }
  for (const close of closes) {
    const before = rows.filter((r) => num(r.ts) <= num(close.ts));
    if (before.filter((r) => r.amountCents >= 0).length === count
      && before.reduce((n, r) => n + r.amountCents, 0) === cents) return before;
  }
  return [];
}
