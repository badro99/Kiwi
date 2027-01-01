/* What a customer was given, and what it was worth.
 *
 * TALIBI's MARKET, 1 Jan 2027: the owner rings up what his family takes on the
 * client « Dar » with 100 % off. The money is right (nothing came in), but the
 * client's page said 0 MAD for every ticket. The sale has always kept the full
 * value (gross and discount of a free ticket, `of` on a free line): this file
 * reads it back, per client. It never touches a balance, a visit or a point.
 *
 * A gift is a ticket given whole, or a line given inside a paid ticket. An
 * ordinary discount is not one, and a cancelled sale gives nothing. */
import { businessDate, merchantCutoff, merchantZone } from './_business-day.js';
import { purchaseKeySql } from './_client-merge.js';
import { serverSaleId } from './_store-credit-ledger.js';

const MONTHS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
const TICKETS = 200; // per client, the newest; the sums cover every one
/* The Kiwi Pro app carries its own screens: it only re-reads a client whose row
 * moved. Each device that last read before this moment gets, once, the clients
 * who were given something; its cursor then passes this moment. */
export const GIFTS_FROM = Date.parse('2027-01-01T15:11:00Z');

const linesOf = (text) => { try { const a = JSON.parse(text || '[]'); return Array.isArray(a) ? a : []; } catch (_) { return []; } };

/* One sale: { cents, full, lines } or null when nothing was given. */
export function giftOf(sale) {
  const free = linesOf(sale.lines).filter((l) => l && Number(l.of) > 0 && Number(l.t) === 0 && Number(l.q) > 0);
  const discount = Math.round(Number(sale.discount) || 0);
  const full = Math.round(Number(sale.paid) || 0) === 0 && discount > 0 && discount === Math.round(Number(sale.gross) || 0);
  const cents = full ? discount : free.reduce((sum, l) => sum + Math.round(Number(l.of) * Number(l.q) * 100), 0);
  if (!(cents > 0)) return null;
  return { cents, full, lines: (full ? linesOf(sale.lines) : free).filter((l) => l && Number(l.q) > 0).map((l) => ({ i: String(l.i || ''), q: Number(l.q) })) };
}

/* Map of client id → { total, months, tickets, items }, newest ticket first.
 * `ids` limits it to those clients. Only tickets that carry a free line or no
 * money at all are looked up in the sales, by primary key. */
export async function clientGifts(env, merchant, ids) {
  const out = new Map(), all = (r) => (r && r.results) || [];
  const bought = all(await env.DB.prepare(`
    SELECT client_id, ref, sale_ref, created_ts, ${purchaseKeySql} AS sale_id
      FROM client_purchase_events
     WHERE merchant = ? AND visits > 0 AND ref LIKE 'purchase:%'
       AND (amount = 0 OR items LIKE '%"total":0%')
       ${ids ? 'AND client_id IN (SELECT value FROM json_each(?))' : ''}`).bind(...[merchant].concat(ids ? [JSON.stringify(ids)] : [])).all());
  if (!bought.length) return out;
  /* A till's sale is filed under its own id or under the one worked out from it. */
  const named = bought.map((b) => [String(b.sale_id), serverSaleId(merchant, String(b.sale_id))]);
  const sales = new Map(all(await env.DB.prepare(`
    SELECT id, ts, amount_cents AS paid, gross_amount_cents AS gross, discount_amount_cents AS discount, lines
      FROM sales WHERE id IN (SELECT value FROM json_each(?)) AND merchant = ? AND COALESCE(void_ts, 0) = 0`)
    .bind(JSON.stringify([...new Set(named.flat())]), merchant).all()).map((r) => [r.id, r]));
  const rows = bought.map((b, i) => ({ ...b, ...(sales.get(named[i][0]) || sales.get(named[i][1])) })).filter((r) => r.id).sort((x, y) => y.ts - x.ts);
  const [zone, cutoff] = await Promise.all([merchantZone(env, merchant), merchantCutoff(env, merchant)]);
  for (const row of rows) {
    const gift = giftOf(row);
    if (!gift) continue;
    const id = String(row.client_id), month = businessDate(Number(row.ts), cutoff, zone).slice(0, 7);
    const mine = out.get(id) || { total: 0, months: {}, tickets: [], items: {} };
    mine.total += gift.cents;
    mine.months[month] = (mine.months[month] || 0) + gift.cents;
    const items = mine.items[month] = mine.items[month] || {};
    for (const line of gift.lines) items[line.i] = Math.round(((items[line.i] || 0) + line.q) * 1000) / 1000;
    if (mine.tickets.length < TICKETS) mine.tickets.push({ key: row.ref, ref: row.sale_ref || row.ref, ts: Number(row.created_ts), month, cents: gift.cents, full: gift.full });
    out.set(id, mine);
  }
  return out;
}

/* GET /api/clients?gifts=1 : what the Clients page adds to each name. The quantities are
 * those of the running month, for the page to price them at what the shop paid. */
export async function giftsAnswer(env, merchant, now = Date.now()) {
  const [all, zone, cutoff] = await Promise.all([clientGifts(env, merchant), merchantZone(env, merchant), merchantCutoff(env, merchant)]);
  const month = businessDate(now, cutoff, zone).slice(0, 7);
  return { merchant, month, gifts: Object.fromEntries([...all].map(([id, g]) => [id, { total: g.total, month: g.months[month] || 0, items: g.items[month] || {}, tickets: g.tickets.map(({ ref, ts, cents, full }) => ({ ref, ts, cents, full })) }])) };
}

const mad = (cents) => {
  const [whole, rest] = (cents / 100).toFixed(2).split('.');
  return whole.replace(/\B(?=(\d{3})+$)/g, '\u202f') + (rest === '00' ? '' : ',' + rest) + ' MAD';
};
/* A free ticket in the history every device already knows how to draw: what it
 * was worth instead of 0, « Offert » instead of a way to pay, and the month's
 * sum on the month's last one. */
export function dressHistory(history, gifts) {
  if (!gifts) return history;
  const said = new Set(), byKey = new Map();
  for (const t of gifts.tickets) {
    if (!t.full) continue;
    byKey.set(t.key, { amount: t.cents / 100, method: said.has(t.month) ? 'Offert' : `Offert · ${mad(gifts.months[t.month])} en ${MONTHS[Number(t.month.slice(5)) - 1]}` });
    said.add(t.month);
  }
  return history.map((row) => (byKey.has(row.ref) ? { ...row, ...byKey.get(row.ref) } : row));
}
/* The clients a device must read once more; null when it already has them. */
export async function giftsUnseen(env, merchant, since, now = Date.now()) {
  if (!(since > 0) || since >= GIFTS_FROM || now < GIFTS_FROM + 60000) return null;
  return [...(await clientGifts(env, merchant)).keys()].slice(0, 200);
}
