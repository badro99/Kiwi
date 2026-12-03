/* /api/hotel/stay-payments · ce que la caisse hôtel a encaissé pour un séjour.
 *
 * La caisse prend l'acompte au check-in et le solde au départ ; chacun est une
 * vente. Elle rattache ensuite cette vente au séjour sur le grand livre du
 * serveur (hotel_room_charge_events, kind `stay-payment`, id
 * `stay-payment:<vente>`). Le solde du séjour (_stay-balance.js) la compte comme
 * payée : un séjour réglé à la caisse part de la caisse sans code, et le folio
 * du tableau de bord montre ce que la caisse a pris.
 *
 * POST (caisse appairée ou propriétaire) {merchant, stayId, saleId}
 *   La vente doit exister (404 tant qu'elle n'est pas arrivée : la caisse la
 *   garde et réessaie), ne pas être annulée, ne pas être une charge chambre,
 *   tomber près des dates du séjour, et être l'acompte ou le solde que la caisse
 *   hôtel a posé pour la chambre de CE séjour (« Acompte réservation · Ch. N · »,
 *   « Solde séjour · Ch. N · ») : un ticket du restaurant du jour ou le solde
 *   d'une autre chambre ne règle jamais un séjour, sinon la porte du code manager
 *   s'ouvrait avec n'importe quelle vente. La même vente sur un autre séjour est un
 *   conflit : on ne réécrit jamais un paiement déjà compté.
 * GET (propriétaire, opérateur, responsable hôtel) ?merchant&stayId
 *   Les paiements et les charges postées à la caisse pour ce séjour. Une vente
 *   annulée depuis ne compte plus. La facture numérotée reste au tableau de bord. */
import { entitledMerchant, json } from '../../auth/_lib.js';
import { resolveHotelActor } from '../inventory/_hotel-actor.js';

const TABLE = 'hotel_room_charge_events';
const TOKEN = /^[A-Za-z0-9._:-]+$/;
const NOT_PAYMENTS = new Set(['room', 'folio', 'complimentary']);
const DAY = 86400000;
const SLACK = 3 * DAY;
const HOTEL_LABEL = /^(?:Acompte réservation|Solde séjour) · Ch\. ([^\s·]+) · /;
/* Ce qui a été remboursé sur la vente (sale_audit, action refund) ne compte pas comme payé. */
export const REFUNDED_SQL = "COALESCE((SELECT SUM(ABS(COALESCE(a.amount_cents, a.amount * 100))) FROM sale_audit a WHERE a.merchant = e.merchant AND a.sale_id = e.sale_id AND a.action = 'refund'), 0)";

function token(value, max = 100) {
  const text = String(value == null ? '' : value).trim();
  return text && text.length <= max && TOKEN.test(text) ? text : '';
}
const unavailable = () => json({ error: 'stay-payments-unavailable' }, 503);

async function roomNumber(env, merchant, roomId) {
  let n = '';
  try {
    const row = await env.DB.prepare("SELECT data FROM store_docs WHERE merchant = ? AND feature = 'rooms' LIMIT 1").bind(merchant).first();
    const rooms = row ? JSON.parse(row.data || '{}').rooms : null;
    const room = Array.isArray(rooms) ? rooms.find((r) => r && String(r.id || '') === roomId) : null;
    if (room && room.n != null) n = String(room.n);
  } catch (_) { n = ''; }
  return n || (/^room:(.+)$/.exec(roomId) || [])[1] || '';
}
async function stayFor(env, merchant, stayId) {
  return env.DB.prepare(
    'SELECT id, room_id, status, start_at, end_at FROM hotel_reservations WHERE merchant = ? AND id = ? LIMIT 1'
  ).bind(merchant, stayId).first();
}

export async function onRequestPost({ request, env }) {
  if (!env || !env.DB || !env.AUTH_SECRET) return json({ error: 'not-configured' }, 503);
  let body;
  try { body = await request.json(); } catch (_) { return json({ error: 'bad-json' }, 400); }
  const asked = token(body && body.merchant, 64);
  const merchant = await entitledMerchant(request, env, asked, { allowTill: true });
  if (!merchant || merchant !== asked) return json({ error: 'forbidden' }, 403);
  const stayId = token(body && body.stayId, 64);
  const saleId = token(body && body.saleId, 64);
  if (!stayId || !saleId) return json({ error: 'stay-and-sale-required' }, 400);
  let stay, sale;
  try {
    stay = await stayFor(env, merchant, stayId);
    sale = await env.DB.prepare(
      'SELECT id, amount, amount_cents, method, label, ts, void_ts FROM sales WHERE merchant = ? AND id = ? LIMIT 1'
    ).bind(merchant, saleId).first();
  } catch (_) { return unavailable(); }
  if (!stay || ['cancelled', 'no_show'].includes(String(stay.status))) return json({ error: 'stay-not-found' }, 404);
  if (!sale) return json({ error: 'sale-not-found' }, 404);
  if (Number(sale.void_ts)) return json({ error: 'sale-reversed' }, 409);
  if (NOT_PAYMENTS.has(String(sale.method || '').toLowerCase())) return json({ error: 'sale-not-payment' }, 409);
  const amountCents = Number.isSafeInteger(Number(sale.amount_cents))
    ? Number(sale.amount_cents) : Math.round(Number(sale.amount || 0) * 100);
  if (!(amountCents > 0)) return json({ error: 'sale-not-payment' }, 409);
  const ts = Number(sale.ts) || 0;
  if (ts < Number(stay.start_at) - SLACK || ts > Number(stay.end_at) + SLACK) return json({ error: 'sale-outside-stay' }, 409);
  const named = HOTEL_LABEL.exec(String(sale.label || ''));
  let room;
  try { room = await roomNumber(env, merchant, String(stay.room_id || '')); } catch (_) { return unavailable(); }
  if (!named || !room || named[1] !== room) return json({ error: 'sale-not-for-stay' }, 409);

  const id = `stay-payment:${saleId}`;
  try {
    const result = await env.DB.prepare(
      `INSERT OR IGNORE INTO ${TABLE}
        (merchant, id, kind, sale_id, outlet_id, shift_id, cashier_id, cashier_name,
         stay_id, room_id, amount_cents, occurred_ts, reversal_of, reversed_by_id)
       VALUES (?, ?, 'stay-payment', ?, '', '', '', '', ?, ?, ?, ?, '', '')`
    ).bind(merchant, id, saleId, stayId, String(stay.room_id || ''), amountCents, ts).run();
    const created = Number(result && result.meta && result.meta.changes) > 0;
    const stored = await env.DB.prepare(
      `SELECT stay_id, amount_cents, occurred_ts FROM ${TABLE} WHERE merchant = ? AND id = ? LIMIT 1`
    ).bind(merchant, id).first();
    if (!stored) return unavailable();
    /* Un paiement déjà compté ne change jamais de séjour ni de montant en silence. */
    if (String(stored.stay_id) !== stayId || Number(stored.amount_cents) !== amountCents) {
      return json({ error: 'stay-payment-conflict', stayId: String(stored.stay_id) }, 409);
    }
    return json({ ok: true, created, payment: { saleId, stayId, amountCents, occurredTs: ts } });
  } catch (_) { return unavailable(); }
}

export async function onRequestGet({ request, env }) {
  if (!env || !env.DB || !env.AUTH_SECRET) return json({ error: 'not-configured' }, 503);
  const url = new URL(request.url);
  const asked = token(url.searchParams.get('merchant'), 64);
  const stayId = token(url.searchParams.get('stayId'), 64);
  if (!asked || !stayId) return json({ error: 'merchant-and-stay-required' }, 400);
  let allowed = (await entitledMerchant(request, env, asked)) === asked;
  if (!allowed) {
    try { const actor = await resolveHotelActor(request, env, asked); allowed = !!actor && actor.kind === 'hotel-manager'; }
    catch (_) { allowed = false; }
  }
  if (!allowed) return json({ error: 'forbidden' }, 403);
  let rows;
  try {
    rows = (await env.DB.prepare(
      `SELECT e.id, e.kind, e.sale_id, e.reversal_of, e.occurred_ts,
              CASE WHEN e.kind = 'stay-payment' THEN MAX(0, e.amount_cents - ${REFUNDED_SQL}) ELSE e.amount_cents END AS amount_cents,
              s.method, s.label, s.void_ts
         FROM ${TABLE} e LEFT JOIN sales s ON s.merchant = e.merchant AND s.id = e.sale_id
        WHERE e.merchant = ? AND e.stay_id = ?
        ORDER BY e.occurred_ts, e.id`
    ).bind(asked, stayId).all()).results || [];
  } catch (_) { return unavailable(); }
  const reversed = new Set(rows.filter((r) => r.kind === 'room-charge-reversal').map((r) => String(r.reversal_of)));
  const payments = [], charges = [];
  for (const r of rows) {
    const line = { saleId: String(r.sale_id || ''), amountCents: Number(r.amount_cents) || 0, occurredTs: Number(r.occurred_ts) || 0, method: String(r.method || ''), label: String(r.label || '').slice(0, 120) };
    if (r.kind === 'stay-payment' && r.method != null && !Number(r.void_ts)) payments.push(line);
    else if (r.kind === 'room-charge' && !reversed.has(String(r.id))) charges.push(line);
  }
  const sum = (list) => list.reduce((s, x) => s + x.amountCents, 0);
  return json({ ok: true, stayId, payments, charges, paidCents: sum(payments), chargedCents: sum(charges) }, 200, { 'Cache-Control': 'no-store' });
}
