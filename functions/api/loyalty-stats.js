// GET /api/loyalty-stats?merchant=<slug> — how the loyalty programme is doing,
// computed from the ledgers the programme already writes (no new table, no
// service):
//   · client_purchase_events : one row per identified purchase, with the points
//     and stamps it earned and the amount spent (MAD);
//   · client_reward_events   : one row per reward handed over (negative delta);
//   · sales                  : the shop's takings over the same 30 days.
// A member is a client who has earned at least once. Every figure is a count
// over real rows; nothing is estimated. The route is the owner's (or a manager
// the owner let read revenue): see MIN_TIER in functions/auth/_session-tier.js.
import { json, entitledMerchant } from '../auth/_lib.js';

const DAY = 86400000;
const SLUG = /^[a-z0-9][a-z0-9-]{0,63}$/;

const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);

export async function loyaltyStats(db, merchant, now = Date.now()) {
  const d30 = now - 30 * DAY, d60 = now - 60 * DAY, d56 = now - 56 * DAY;
  const one = async (sql, ...args) => (await db.prepare(sql).bind(...args).first()) || {};
  const earners = `SELECT client_id, MIN(created_ts) AS first_ts FROM client_purchase_events
    WHERE merchant = ? AND (points > 0 OR stamps > 0) GROUP BY client_id`;

  const members = await one(`SELECT COUNT(*) AS n, SUM(CASE WHEN first_ts >= ? THEN 1 ELSE 0 END) AS fresh FROM (${earners})`, d30, merchant);
  const active = await one(`SELECT COUNT(DISTINCT p.client_id) AS n, COALESCE(SUM(p.amount), 0) AS spend, COUNT(*) AS visits
    FROM client_purchase_events p JOIN (${earners}) m ON m.client_id = p.client_id
    WHERE p.merchant = ? AND p.created_ts >= ? AND p.visits > 0`, merchant, merchant, d30);
  const rewards = await one(`SELECT COUNT(*) AS n, COALESCE(-SUM(CASE WHEN points_delta < 0 THEN points_delta ELSE 0 END), 0) AS points,
      COALESCE(-SUM(CASE WHEN stamps_delta < 0 THEN stamps_delta ELSE 0 END), 0) AS stamps
    FROM client_reward_events WHERE merchant = ? AND created_ts >= ? AND (points_delta < 0 OR stamps_delta < 0)`, merchant, d30);
  /* Return rate: members seen 31 to 60 days ago, and how many came back since. */
  const cohort = await one(`SELECT COUNT(*) AS n, SUM(back) AS back FROM (
      SELECT p.client_id, MAX(CASE WHEN p.created_ts >= ? THEN 1 ELSE 0 END) AS back,
             MAX(CASE WHEN p.created_ts >= ? AND p.created_ts < ? THEN 1 ELSE 0 END) AS before
        FROM client_purchase_events p JOIN (${earners}) m ON m.client_id = p.client_id
       WHERE p.merchant = ? AND p.created_ts >= ? AND p.visits > 0 GROUP BY p.client_id) WHERE before = 1`,
  d30, d60, d30, merchant, merchant, d60);
  const takings = await one(`SELECT COALESCE(SUM(COALESCE(amount_cents, amount * 100)), 0) AS cents FROM sales
    WHERE merchant = ? AND ts >= ? AND void_ts IS NULL AND COALESCE(channel, '') <> 'refund'`, merchant, d30);
  const weeks = (await db.prepare(`SELECT CAST((first_ts - ?) / ? AS INTEGER) AS w, COUNT(*) AS n FROM (${earners})
      WHERE first_ts >= ? GROUP BY w`).bind(d56, 7 * DAY, merchant, d56).all()).results || [];

  const spendCents = Math.round(num(active.spend) * 100);
  const takingsCents = Math.max(0, Math.round(num(takings.cents)));
  const cohortN = num(cohort.n);
  const perWeek = Array.from({ length: 8 }, (_, i) => num((weeks.find((r) => num(r.w) === i) || {}).n));
  return {
    members: num(members.n),
    newMembers30: num(members.fresh),
    activeMembers30: num(active.n),
    memberVisits30: num(active.visits),
    memberSpendCents30: spendCents,
    takingsCents30: takingsCents,
    memberShare30: takingsCents > 0 ? Math.min(1, spendCents / takingsCents) : null,
    rewards30: num(rewards.n),
    rewardPoints30: num(rewards.points),
    rewardStamps30: num(rewards.stamps),
    returnBase: cohortN,
    returnRate: cohortN > 0 ? num(cohort.back) / cohortN : null,
    newMembersByWeek: perWeek,
    since: d30,
  };
}

export async function onRequestGet({ request, env }) {
  if (!env || !env.DB) return json({ error: 'no-db' }, 503);
  const asked = String(new URL(request.url).searchParams.get('merchant') || '').slice(0, 64);
  if (!SLUG.test(asked)) return json({ error: 'merchant' }, 400);
  const merchant = await entitledMerchant(request, env, asked);
  if (!merchant || merchant !== asked) return json({ error: 'forbidden' }, 403);
  try {
    return json({ ok: true, ...(await loyaltyStats(env.DB, merchant)) }, 200, { 'Cache-Control': 'private, no-store' });
  } catch (_) {
    return json({ error: 'unavailable' }, 503);
  }
}
