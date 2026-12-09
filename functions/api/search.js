// /api/search?merchant=<slug>&q=<text> — the dashboard's ⌘K, on the server.
//
// The palette searches what this device already holds in memory (the last
// sales the live link brought, the catalogue, the client book, the team). That
// misses everything older or never synced here: last month's ticket, an online
// order, a client the till created on another device. This route looks in the
// store's own rows, for this store only:
//   · sales of the last 180 days, by ticket ref, ticket label, line names or
//     exact amount (« 120 », « 120,50 »); a number is a ticket or an amount,
//     never a price buried in a line's JSON;
//   · online orders (web_orders) and QR / delivery orders (orders), by number,
//     customer name or phone, line names;
//   · the client book (clients), by name, phone or e-mail.
// Capped per group, newest first. Never a code or a PIN: the tables read here
// hold none, and the staff roster is not searched here (the palette has it).
// Owner, or a manager allowed to read revenue (ROUTE_PERMS + MIN_TIER).
import { json, entitledMerchant } from '../auth/_lib.js';

const DAY = 86400000;
const SLUG = /^[a-z0-9][a-z0-9-]{0,63}$/;
export const SALES_DAYS = 180;
export const CAP = 8;
const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);
const str = (v, n = 120) => String(v == null ? '' : v).slice(0, n);
const parse = (raw, fallback) => { try { const v = typeof raw === 'string' ? JSON.parse(raw) : raw; return v == null ? fallback : v; } catch (_) { return fallback; } };

/* « 120 », « 120,50 », « 120.5 MAD » → 12000 / 12050 / 12050 centimes; anything else → null. */
export function amountCents(q) {
  const m = String(q || '').trim().replace(/\s*(mad|dh|dhs|درهم)$/i, '').match(/^(\d{1,7})(?:[.,](\d{1,2}))?$/);
  if (!m) return null;
  return Number(m[1]) * 100 + (m[2] ? Number(m[2].padEnd(2, '0')) : 0);
}
/* LIKE needs its wildcards escaped, or « 100% » matches everything. */
export function likeOf(q) { return '%' + String(q).replace(/[\\%_]/g, (c) => '\\' + c) + '%'; }
/* A phone typed « 06 61 23 » matches « 0661234567 » and « +212661234567 ». */
export function phoneDigits(q) {
  const d = String(q || '').replace(/[\s.\-()]/g, '');
  if (!/^\+?\d{4,15}$/.test(d)) return '';
  return d.replace(/^\+?212/, '0').replace(/^\+/, '');
}

/* One sale line, whatever till wrote it: the compact form (n, q, t, u) or the long one. */
export function saleLines(raw) {
  return (Array.isArray(parse(raw, [])) ? parse(raw, []) : []).slice(0, 40).map((l) => {
    if (!l || typeof l !== 'object') return null;
    const qty = num(l.q ?? l.qty ?? 1) || 1;
    const unit = num(l.u ?? l.unitPrice ?? l.price ?? 0);
    const total = l.t != null ? num(l.t) : unit * qty;
    const name = str(l.n ?? l.name ?? l.bn ?? '', 80);
    const opts = str(l.options ?? (Array.isArray(l.fc) ? l.fc.map((x) => x && (x.n || x.name)).filter(Boolean).join(', ') : ''), 120);
    return name ? { name, qty, total, opts } : null;
  }).filter(Boolean);
}
function customerOf(raw) {
  const c = parse(raw, {});
  if (!c || typeof c !== 'object') return { name: '', phone: '' };
  return { name: str(c.name || [c.firstName, c.lastName].filter(Boolean).join(' '), 80), phone: str(c.phone, 24) };
}

export async function searchFor(db, merchant, rawQ, now = Date.now()) {
  const q = String(rawQ || '').trim().slice(0, 64);
  if (q.length < 2) return { q, sales: [], orders: [], clients: [] };
  const like = likeOf(q), cents = amountCents(q), digits = phoneDigits(q);
  const all = async (sql, ...args) => { try { const r = await db.prepare(sql).bind(...args).all(); return (r && r.results) || []; } catch (_) { return []; } };

  const sales = (await all(`SELECT id, ref, label, lines, amount, amount_cents, method, ts, void_ts, void_reason, seller_name, client_id, channel
      FROM sales WHERE merchant = ? AND ts >= ?
        AND (ref LIKE ? ESCAPE '\\' OR label LIKE ? ESCAPE '\\' OR (? IS NULL AND lines LIKE ? ESCAPE '\\') OR id = ?
             OR (? IS NOT NULL AND COALESCE(amount_cents, amount * 100) = ?))
      ORDER BY ts DESC LIMIT ?`,
    merchant, now - SALES_DAYS * DAY, like, like, cents, like, q, cents, cents, CAP))
    .map((s) => ({
      id: str(s.id, 80), ref: str(s.ref, 60), label: str(s.label, 120), ts: num(s.ts),
      cents: s.amount_cents != null ? num(s.amount_cents) : num(s.amount) * 100, method: str(s.method, 24),
      voided: num(s.void_ts) > 0 ? num(s.void_ts) : 0, voidReason: num(s.void_ts) > 0 ? str(s.void_reason, 80) : '',
      seller: str(s.seller_name, 60), channel: str(s.channel, 24), lines: saleLines(s.lines),
    }));

  const custLike = digits ? likeOf(digits) : like;
  const web = (await all(`SELECT id, number, status, customer, lines, total_cents, created_ts FROM web_orders
      WHERE merchant = ? AND (number LIKE ? ESCAPE '\\' OR customer LIKE ? ESCAPE '\\' OR customer LIKE ? ESCAPE '\\' OR (? IS NULL AND lines LIKE ? ESCAPE '\\') OR id = ?)
      ORDER BY created_ts DESC LIMIT ?`, merchant, like, like, custLike, cents, like, q, CAP))
    .map((o) => ({ source: 'web', id: str(o.id, 80), number: str(o.number, 40), status: str(o.status, 20), ts: num(o.created_ts),
      cents: num(o.total_cents), customer: customerOf(o.customer), lines: saleLines(o.lines) }));
  const qr = (await all(`SELECT id, number, mode, table_no, status, customer, lines, total, created_ts FROM orders
      WHERE merchant = ? AND (CAST(number AS TEXT) LIKE ? ESCAPE '\\' OR customer LIKE ? ESCAPE '\\' OR customer LIKE ? ESCAPE '\\' OR (? IS NULL AND lines LIKE ? ESCAPE '\\') OR id = ?)
      ORDER BY created_ts DESC LIMIT ?`, merchant, like, like, custLike, cents, like, q, CAP))
    .map((o) => ({ source: 'order', id: str(o.id, 80), number: str(o.number, 40), status: str(o.status, 20), ts: num(o.created_ts),
      cents: Math.round(num(o.total) * 100), mode: str(o.mode, 20), table: str(o.table_no, 20), customer: customerOf(o.customer), lines: saleLines(o.lines) }));
  const orders = web.concat(qr).sort((a, b) => b.ts - a.ts).slice(0, CAP);

  const clients = (await all(`SELECT id, name, phone, email, city, visits, COALESCE(spend_cents, spend * 100) AS cents, last_seen FROM clients
      WHERE merchant = ? AND COALESCE(deleted, 0) = 0
        AND (name LIKE ? ESCAPE '\\' OR email LIKE ? ESCAPE '\\' OR phone LIKE ? ESCAPE '\\'
             OR (? != '' AND REPLACE(REPLACE(REPLACE(phone, ' ', ''), '-', ''), '.', '') LIKE ? ESCAPE '\\'))
      ORDER BY COALESCE(last_seen, 0) DESC LIMIT ?`, merchant, like, like, like, digits, likeOf(digits.replace(/^0/, '')), CAP))
    .map((c) => ({ id: str(c.id, 80), name: str(c.name, 80), phone: str(c.phone, 24), email: str(c.email, 80), city: str(c.city, 40),
      visits: num(c.visits), cents: num(c.cents), lastSeen: num(c.last_seen) }));

  return { q, sales, orders, clients };
}

export async function onRequestGet({ request, env }) {
  if (!env || !env.DB) return json({ error: 'no-db' }, 503);
  const url = new URL(request.url);
  const asked = String(url.searchParams.get('merchant') || '').slice(0, 64);
  if (!SLUG.test(asked)) return json({ error: 'merchant' }, 400);
  const merchant = await entitledMerchant(request, env, asked);
  if (!merchant || merchant !== asked) return json({ error: 'forbidden' }, 403);
  return json({ ok: true, ...(await searchFor(env.DB, merchant, url.searchParams.get('q'))) }, 200, { 'Cache-Control': 'private, no-store' });
}
