// /api/notifications?merchant=<slug> — the owner's bell.
//
// GET: what the owner should know, counted from rows Kiwi already writes (no
// new table). Two kinds of line:
//   · to handle (severity 'action') — something is waiting on a person:
//       print-incident : the print watch (print/_watch.js) opened today's
//                        incident: bridge offline or a ticket stuck;
//       print-failed   : print_jobs that failed or expired (a ticket nobody got);
//       till-offline   : a till or floor phone silent for 10 min (device_alerts);
//       web-orders     : online orders still waiting for a yes or no;
//       orders-pending : QR / OrderPro / delivery orders not accepted yet;
//       approvals      : a till asked the owner for a decision (owner_approvals);
//       z-gap          : a closed Z that the server's sales do not match, until
//                        the owner marks that day checked;
//       close-gap      : a drawer closed with money missing or left over, or not
//                        counted, for three days or until checked (_close-gap-alert.js);
//       contracts      : CDD and internships ending in the next 30 days, or
//                        ended in the last 14 with the person still on the team;
//       team-check     : Kiwi lost part of this store's team cards (_team-check.js);
//   · last 24 hours (severity 'info'):
//       bookings       : new hotel stays and new table reservations;
//       voids          : sales cancelled, with their amount (sales.void_ts;
//                        training voids left out);
//       kitchen-voids  : dishes cancelled after they reached the kitchen;
//       refunds        : card refunds issued.
// Every item has a stable `id` (its kind and the newest event it counts) and
// `at`, the newest event: an item is unread when `at` is after `seenAt`.
//
// POST {merchant, seenAt}: the owner opened the bell. `seenAt` is kept per
// store in store_docs ('notif-seen'), so every device of the store shows the
// same count. An operator viewing the store (God mode) never moves it.
// POST {merchant, reviewed: 'YYYY-MM-DD'}: « C'est vérifié » on that day's closing.
// POST {merchant, closeChecked: '<closing id>'}: the same press on one drawer's gap.
// POST {merchant, teamChecked: true}: the same press on the team line.
// A deliberate press, so it counts from God mode too, and says who did it.
//
// Every query is its own try: prod D1 can lag schema.sql, and a missing table
// drops its line instead of the whole answer. Counts, amounts, days, device
// names and who closed a drawer: no guest name, phone or code ever leaves here. Owner, or a
// manager allowed to read revenue (MIN_TIER in functions/auth/_session-tier.js).
import { json, entitledMerchant, teamRemovedIds, isOperator } from '../auth/_lib.js';
import { businessDate } from './_business-day.js';
import { serviceDay } from './print/_watch.js';
import { closingsToCheck, reviewDay } from './_z-review.js';
import { teamCheckItem, teamChecked } from './_team-check.js';
import { closesToCheck, closeChecked } from './_close-gap-alert.js';

const DAY = 86400000;
const SLUG = /^[a-z0-9][a-z0-9-]{0,63}$/;
const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);
const list = (v) => (Array.isArray(v) ? v : v && typeof v === 'object' ? Object.values(v) : []);
const ts = (v) => { const n = typeof v === 'number' ? v : Date.parse(v); return Number.isFinite(n) ? n : 0; };
const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;
/* Voids that are not a loss: the operator clearing a training or set-up sale. */
export const TRAINING_VOIDS = ['onboarding', 'formation', 'test', 'training'];
/* The print watch writes its incident title in French; its first words say what
   happened (print/_watch.js COPY). « Impression lente » is a delay the bridge
   already recovered from: the operator queue keeps it, the owner is not woken. */
export function printIncidentKind(title) {
  const t = String(title || '');
  if (/^Pont d.impression hors ligne/.test(t)) return 'offline';
  if (/^Impression bloquée/.test(t)) return 'stuck';
  if (/^Imprimante injoignable/.test(t)) return 'direct';
  return '';
}
const SEEN_FEATURE = 'notif-seen';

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
  /* `at` is the day the nearest contract entered the 30-day window, so the line
     is new once, not every time the bell is read. */
  if (!n || days === null) return null;
  return { kind: 'contracts', n, at: t0 - (30 - Math.min(30, Math.max(0, days))) * DAY, days, nav: { action: 'nav-equipe' } };
}

export async function notificationsFor(db, merchant, now = Date.now()) {
  const since = now - DAY;
  const one = async (sql, ...args) => { try { return (await db.prepare(sql).bind(...args).first()) || {}; } catch (_) { return null; } };
  const all = async (sql, ...args) => { try { const r = await db.prepare(sql).bind(...args).all(); return (r && r.results) || []; } catch (_) { return null; } };
  const items = [];
  const add = (kind, severity, row, extra) => {
    if (!row || num(row.n) <= 0) return;
    const at = num(row.at) || null;
    items.push({ id: kind + ':' + (at || 0), kind, severity, n: num(row.n), at, ...(extra || {}) });
  };

  /* ── to handle ─────────────────────────────────────────────────────────── */
  const days = [serviceDay(now), serviceDay(now - DAY)].map((d) => 'print:' + d);
  const tasks = await all(`SELECT signal_key AS k, title, status, source_ts AS at FROM operator_tasks
    WHERE merchant = ? AND signal_key IN (?, ?) AND status != 'resolved' AND source_ts >= ?
    ORDER BY source_ts DESC`, merchant, days[0], days[1], since);
  const incident = (tasks || []).map((t) => ({ ...t, sub: printIncidentKind(t.title) })).find((t) => t.sub);
  if (incident) {
    items.push({ id: 'print-incident:' + num(incident.at), kind: 'print-incident', severity: 'action', n: 1,
      at: num(incident.at) || null, sub: incident.sub, nav: { action: 'nav-terminaux' } });
  }
  add('print-failed', 'action', await one(`SELECT COUNT(*) AS n, MAX(created_ts) AS at FROM print_jobs
    WHERE merchant = ? AND status IN ('failed', 'expired') AND created_ts >= ?`, merchant, since), { nav: { action: 'nav-terminaux' } });

  /* A till (or floor phone) that stopped beating. A dashboard is allowed to
     sleep (operations.js deviceAlarm never raises it for one); an alarm older
     than two days is a retired device, not news. */
  const quiet = await all(`SELECT a.opened_ts AS at, COALESCE(NULLIF(h.custom_label, ''), h.label, '') AS label
    FROM device_alerts a LEFT JOIN device_health h ON h.merchant = a.merchant AND h.device_id = a.device_id
    WHERE a.merchant = ? AND a.code = 'device-offline' AND a.closed_ts = 0 AND a.opened_ts >= ?
      AND COALESCE(h.app, '') != 'dashboard'
    ORDER BY a.opened_ts DESC`, merchant, now - 2 * DAY);
  if (quiet && quiet.length) {
    items.push({ id: 'till-offline:' + num(quiet[0].at), kind: 'till-offline', severity: 'action', n: quiet.length,
      at: num(quiet[0].at) || null, label: String(quiet[0].label || '').slice(0, 60), nav: { action: 'nav-terminaux' } });
  }

  const web = await one(`SELECT COUNT(*) AS n, MAX(created_ts) AS at, MIN(created_ts) AS oldest FROM web_orders
    WHERE merchant = ? AND status = 'pending'`, merchant);
  add('web-orders', 'action', web, { oldest: num(web && web.oldest) || null, nav: { action: 'nav-weborders' } });
  const qr = await one(`SELECT COUNT(*) AS n, MAX(created_ts) AS at, MIN(created_ts) AS oldest FROM orders
    WHERE merchant = ? AND status = 'pending' AND created_ts >= ?`, merchant, since);
  add('orders-pending', 'action', qr, { oldest: num(qr && qr.oldest) || null, nav: { action: 'nav-transactions' } });
  add('approvals', 'action', await one(`SELECT COUNT(*) AS n, MAX(created_ts) AS at FROM owner_approvals
    WHERE merchant = ? AND status = 'pending' AND created_ts >= ?`, merchant, since), { nav: { action: 'owner-approvals' } });

  /* A closing that disagrees with the server, over the last week: one line per
     day, so each is checked on its own (_z-review.js). */
  for (const z of await closingsToCheck(db, merchant, now)) {
    items.push({ id: 'z-gap:' + z.day + ':' + z.at, kind: 'z-gap', severity: 'action', n: 1, at: z.at || null, day: z.day,
      cents: z.cents, reported: z.reported, server: z.server, missing: z.missing, nav: { action: 'nav-transactions-day', arg: z.day } });
  }
  for (const c of await closesToCheck(db, merchant, now)) {
    items.push({ id: 'close-gap:' + c.ref, kind: c.exact ? 'close-ok' : 'close-gap', severity: c.exact ? 'info' : 'action', n: 1, ...c, nav: { action: 'nav-rapport', arg: c.day } });
  }
  const team = await one("SELECT data FROM store_docs WHERE merchant = ? AND feature = 'team'", merchant);
  const due = team && contractsDue(team.data, now);
  if (due) items.push({ id: 'contracts:' + due.n + ':' + due.days, severity: 'action', ...due });
  const check = team && await teamCheckItem(db, merchant, team.data);
  if (check) items.push(check);
  /* Stock en photos (15 déc. 2026) : la caisse écrit ses commandes et ses réceptions dans le
     document procurement. Un prix reçu plus de 20 % au-dessus du dernier (priceAlerts, posé
     par la caisse) est à regarder pendant 7 jours. Une commande préparée à la caisse et pas encore
     envoyée attend le patron (7 jours) ; une commande partie de la caisse est une info des
     dernières 24 heures. « Voir » ouvre Stock › Commandes. */
  const proc = await one("SELECT data FROM store_docs WHERE merchant = ? AND feature = 'procurement'", merchant);
  if (proc && proc.data) {
    try {
      const d = JSON.parse(proc.data) || {};
      const jumps = list(d.receipts).filter((r) => r && list(r.priceAlerts).length && ts(r.receivedAt || r.createdAt) >= now - 7 * DAY);
      const lines = jumps.reduce((n, r) => n + list(r.priceAlerts).length, 0);
      if (lines > 0) {
        const at = jumps.reduce((m, r) => Math.max(m, ts(r.receivedAt || r.createdAt)), 0) || null;
        items.push({ id: 'stock-price:' + (at || 0), kind: 'stock-price', severity: 'action', n: lines, at, nav: { action: 'nav-stock' } });
      }
      const tillOrders = list(d.orders).filter((o) => o && o.origin === 'caisse');
      const pile = (kind, severity, rows, atOf) => {
        if (!rows.length) return;
        const at = rows.reduce((m, o) => Math.max(m, atOf(o)), 0) || null;
        items.push({ id: kind + ':' + (at || 0), kind, severity, n: rows.length, at, nav: { action: 'nav-stock', arg: 'orders' } });
      };
      const asked = (o) => ts(o.toOwnerAt || o.createdAt), left = (o) => ts(o.sentAt || o.createdAt);
      pile('stock-orders-todo', 'action', tillOrders.filter((o) => o.status === 'draft' && asked(o) >= now - 7 * DAY), asked);
      pile('stock-orders', 'info', tillOrders.filter((o) => !['draft', 'cancelled'].includes(o.status) && left(o) >= since), left);
    } catch (_) {}
  }

  /* ── last 24 hours ─────────────────────────────────────────────────────── */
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
    const at = Math.max(num(stays && stays.at), num(tables && tables.at)) || null;
    items.push({ id: 'bookings:' + (at || 0), kind: 'bookings', severity: 'info', n: bookingN, at,
      nav: { action: num(stays && stays.n) >= num(tables && tables.n) ? 'nav-sejours' : 'nav-reservations' } });
  }
  /* sales.void_ts is the void itself; sale_void_history only gets a row when the
     void carried a staff id (39 voids in prod over 30 days, 1 in the history). */
  const marks = TRAINING_VOIDS.map(() => '?').join(', ');
  let vd = await one(`SELECT COUNT(*) AS n, COALESCE(SUM(COALESCE(amount_cents, amount * 100)), 0) AS cents, MAX(void_ts) AS at FROM sales
    WHERE merchant = ? AND void_ts >= ? AND COALESCE(void_reason, '') NOT IN (${marks})`, merchant, since, ...TRAINING_VOIDS);
  if (vd === null) {
    vd = await one(`SELECT COUNT(*) AS n, COALESCE(SUM(amount_cents), 0) AS cents, MAX(voided_ts) AS at FROM sale_void_history
      WHERE merchant = ? AND voided_ts >= ? AND reason NOT IN (${marks})`, merchant, since, ...TRAINING_VOIDS);
  }
  add('voids', 'info', vd, { cents: num(vd && vd.cents), nav: { action: 'nav-transactions' } });
  const kv = await one(`SELECT COUNT(*) AS n, COALESCE(SUM(qty), 0) AS qty, COALESCE(SUM(price * qty), 0) AS mad, MAX(created_ts) AS at
    FROM kitchen_voids WHERE merchant = ? AND created_ts >= ? AND status = 'approved'`, merchant, since);
  add('kitchen-voids', 'info', kv && { n: num(kv.qty) || num(kv.n), at: kv.at }, { cents: Math.round(num(kv && kv.mad) * 100), nav: { action: 'nav-kds' } });
  const rf = await one(`SELECT COUNT(*) AS n, COALESCE(SUM(amount_cents), 0) AS cents, MAX(created_ts) AS at FROM payment_refunds
    WHERE merchant = ? AND created_ts >= ?`, merchant, since);
  add('refunds', 'info', rf, { cents: num(rf && rf.cents), nav: { action: 'nav-transactions' } });
  /* « Une remise qui sort de vos règles est signalée au propriétaire » (la page Caisse du site) : un
     pourcentage qu'il n'offre pas, un tarif sans accord (sale.js, _price-list-sale.js), ou une remise
     faite sans le droit (_permissions.js). Inscrites depuis septembre, les deux premières ne se
     voyaient que dans la console de Kiwi (24 déc. 2026). Une vente ne compte qu'une fois. */
  const off = await one(`SELECT COUNT(*) AS n, COALESCE(SUM(s.amount_cents), 0) AS cents, MAX(x.at) AS at FROM (
      SELECT ref, MAX(ts) AS at FROM (
        SELECT sale_id AS ref, ts FROM sale_audit WHERE merchant = ?1 AND ts >= ?2 AND action IN ('discount-policy', 'price-list-policy')
        UNION ALL
        SELECT json_extract(change, '$.ref'), ts FROM staff_permission_audit WHERE merchant = ?1 AND ts >= ?2
          AND CASE WHEN json_valid(change) THEN json_extract(change, '$.kind') = 'unauthorized' AND json_extract(change, '$.permission') = 'sales.discount' ELSE 0 END
      ) GROUP BY ref) x LEFT JOIN sales s ON s.id = x.ref AND s.merchant = ?1`, merchant, since);
  add('discounts', 'info', off, { cents: num(off && off.cents), nav: { action: 'nav-transactions' } });

  /* Newest first inside each group, the things to handle first. */
  const rank = (it) => (it.severity === 'action' ? 0 : 1);
  items.sort((a, b) => rank(a) - rank(b) || num(b.at) - num(a.at));
  const seen = await one('SELECT data FROM store_docs WHERE merchant = ? AND feature = ?', merchant, SEEN_FEATURE);
  let seenAt = 0;
  try { seenAt = num(JSON.parse((seen && seen.data) || '{}').at); } catch (_) {}
  return { items, since, seenAt, unread: unreadCount(items, seenAt), now };
}

export function unreadCount(items, seenAt) {
  return (items || []).filter((it) => num(it.at) > num(seenAt)).length;
}

async function guard(request, env, asked) {
  if (!env || !env.DB) return { error: json({ error: 'no-db' }, 503) };
  if (!SLUG.test(asked)) return { error: json({ error: 'merchant' }, 400) };
  const merchant = await entitledMerchant(request, env, asked);
  if (!merchant || merchant !== asked) return { error: json({ error: 'forbidden' }, 403) };
  return { merchant };
}

export async function onRequestGet({ request, env }) {
  const g = await guard(request, env, String(new URL(request.url).searchParams.get('merchant') || '').slice(0, 64));
  if (g.error) return g.error;
  return json({ ok: true, ...(await notificationsFor(env.DB, g.merchant)) }, 200, { 'Cache-Control': 'private, no-store' });
}

/* The bell was opened: everything up to `seenAt` is read, on every device of
   the store. Never backwards, never in the future, never from God mode. */
export async function markSeen(db, merchant, seenAt, now = Date.now()) {
  const at = Math.min(num(seenAt), now);
  if (!(at > 0)) return { ok: false, error: 'seenAt' };
  const row = await db.prepare('SELECT data FROM store_docs WHERE merchant = ? AND feature = ?').bind(merchant, SEEN_FEATURE).first().catch(() => null);
  let prior = 0;
  try { prior = num(JSON.parse((row && row.data) || '{}').at); } catch (_) {}
  if (at <= prior) return { ok: true, seenAt: prior };
  await db.prepare(`INSERT INTO store_docs (merchant, feature, data, rev, updated_ts) VALUES (?, ?, ?, 1, ?)
    ON CONFLICT (merchant, feature) DO UPDATE SET data = excluded.data, rev = store_docs.rev + 1, updated_ts = excluded.updated_ts`)
    .bind(merchant, SEEN_FEATURE, JSON.stringify({ at }), now).run();
  return { ok: true, seenAt: at };
}

export async function onRequestPost({ request, env }) {
  let body = {};
  try { body = await request.json(); } catch (_) { return json({ error: 'body' }, 400); }
  const g = await guard(request, env, String((body && body.merchant) || '').slice(0, 64));
  if (g.error) return g.error;
  /* God mode reads a store as its owner would, but its visit is not the owner's. */
  let operator = false;
  try { operator = !!env.AUTH_SECRET && await isOperator(request, env); } catch (_) {}
  if (body.reviewed !== undefined) {
    try { const done = await reviewDay(env.DB, g.merchant, String(body.reviewed), operator ? 'operator' : 'owner'); return json(done, done.ok ? 200 : 400); }
    catch (_) { return json({ error: 'unavailable' }, 503); }
  }
  if (body.closeChecked !== undefined) {
    try { const done = await closeChecked(env.DB, g.merchant, String(body.closeChecked), operator ? 'operator' : 'owner'); return json(done, done.ok ? 200 : 400); }
    catch (_) { return json({ error: 'unavailable' }, 503); }
  }
  if (body.teamChecked === true) {
    try { return json(await teamChecked(env.DB, g.merchant, operator ? 'operator' : 'owner')); }
    catch (_) { return json({ error: 'unavailable' }, 503); }
  }
  if (operator) return json({ ok: true, seenAt: null, operator: true });
  try { return json(await markSeen(env.DB, g.merchant, body.seenAt)); }
  catch (_) { return json({ error: 'unavailable' }, 503); }
}
