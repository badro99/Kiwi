/* Scorecard « Taxe de séjour » (2 Dec 2026). The hotel's own rate, set once
 * and read everywhere: the till charged a fixed 27 MAD per adult per night
 * and the dashboard 25, whatever the hotel's commune decided.
 *
 *  GET  ?merchant=          owner, operator or the paired till: the rates
 *                           ({ defaultCents, byType }) in centimes per person-night,
 *                           and the room types ({ id, name }) they can be set for.
 *  GET  ?merchant=&month=YYYY-MM[&format=csv]
 *                           owner or operator: the month's internal statement,
 *                           one row per stay (nights in the month, guests,
 *                           exempt guests, rate, amount). It is Kiwi's own
 *                           record for the declaration, not the commune's form:
 *                           administrative formats stay frozen
 *                           (docs/specs/HOTEL_TOURISM_REPORTING_SPEC.md §5).
 *  POST { action:'rates', merchant, defaultCents, byType }
 *                           owner or operator: saves the rates in the
 *                           hotel-invoice-settings document, VAT rates kept.
 */
import { json } from '../../auth/_lib.js';
import { authorize } from './commercial.js';
import { tenantFor, storeOperationalState } from '../_private.js';
import { hotelReservationsTableExists, hydrateReservation } from './_stay-events.js';
import { normSettings } from './_stay-invoice.js';
import { normRates, monthStatement } from '../_rules-tourist-tax.js';

const FEATURE = 'hotel-invoice-settings', MONTH = /^\d{4}-(0[1-9]|1[0-2])$/, LIMIT = 5000;
const reply = (b, s = 200) => json(b, s, { 'Cache-Control': 'no-store' });

export async function readTaxRates(env, merchant) {
  const row = await env.DB.prepare('SELECT data FROM store_docs WHERE merchant=? AND feature=?').bind(merchant, FEATURE).first();
  let doc = {}; try { doc = row?.data ? JSON.parse(row.data) : {}; } catch (_) { doc = {}; }
  return normRates({ defaultCents: doc.touristTaxCents, byType: doc.touristTaxByType });
}

async function roomTypes(env, merchant) {
  try {
    const row = await env.DB.prepare("SELECT data FROM store_docs WHERE merchant=? AND feature='rooms'").bind(merchant).first();
    const doc = row?.data ? JSON.parse(row.data) : {};
    return (Array.isArray(doc.roomTypes) ? doc.roomTypes : []).filter((t) => t && t.id).slice(0, 60).map((t) => ({ id: String(t.id).slice(0, 64), name: String(t.name || t.id).slice(0, 80) }));
  } catch (_) { return []; }
}

/* Stays that may sleep in the month: wide UTC bounds, then the calendar dates decide (nightsInMonth). */
async function monthStays(env, merchant, month) {
  const [y, m] = month.split('-').map(Number), from = Date.UTC(y, m - 1, 1) - 864e5, to = Date.UTC(y, m, 1) + 864e5;
  if (await hotelReservationsTableExists(env)) {
    const rows = await env.DB.prepare("SELECT * FROM hotel_reservations WHERE merchant = ? AND start_at < ? AND end_at > ? AND status NOT IN ('cancelled','no_show') ORDER BY start_at ASC LIMIT ?").bind(merchant, to, from, LIMIT + 1).all();
    return (rows?.results || []).map(hydrateReservation).filter(Boolean);
  }
  const row = await env.DB.prepare("SELECT data FROM store_docs WHERE merchant = ? AND feature = 'reservations'").bind(merchant).first();
  const doc = row?.data ? JSON.parse(row.data) : {};
  return (Array.isArray(doc.bookings) ? doc.bookings : []).filter((b) => b && b.hotel && b.startAt < to && b.endAt > from);
}

const csvCell = (v) => { const t = String(v == null ? '' : v); return /[";\n\r]/.test(t) || /^[=+\-@]/.test(t) ? '"' + (/^[=+\-@]/.test(t) ? "'" : '') + t.replace(/"/g, '""') + '"' : t; };
const mad = (c) => (c / 100).toFixed(2).replace('.', ',');
export function statementCsv(st) {
  const head = ['Code', 'Statut', 'Client', 'Catégorie', 'Arrivée', 'Départ', 'Personnes', 'Exonérées', 'Taxées', 'Nuits du mois', 'Nuitées taxées', 'Taux (MAD)', 'Montant (MAD)'];
  const lines = [head.join(';')].concat(st.rows.map((r) => [r.code, r.status, r.guest, r.roomType, r.checkIn, r.checkOut, r.partySize, r.exempt, r.persons, r.nights, r.personNights, mad(r.rateCents), mad(r.cents)].map(csvCell).join(';')));
  lines.push(['Total', '', '', '', '', '', '', '', '', '', st.personNights, '', mad(st.cents)].map(csvCell).join(';'));
  return '\uFEFF' + lines.join('\r\n') + '\r\n';
}

export async function onRequestGet({ request, env }) {
  if (!env.DB) return reply({ error: 'not-configured' }, 503);
  const u = new URL(request.url), asked = String(u.searchParams.get('merchant') || '').slice(0, 64), month = String(u.searchParams.get('month') || '');
  try {
    if (!month) {
      const merchant = await tenantFor(request, env, asked, { strict: true });
      if (!merchant) return reply({ error: 'unauthorized' }, 401);
      return reply({ ok: true, rates: await readTaxRates(env, merchant), types: await roomTypes(env, merchant) });
    }
    const merchant = await authorize(request, env, asked);
    if (!merchant) return reply({ error: 'unauthorized' }, 401);
    if (!MONTH.test(month)) return reply({ error: 'invalid-month' }, 400);
    const stays = await monthStays(env, merchant, month);
    if (stays.length > LIMIT) return reply({ error: 'statement-too-large' }, 413);
    const st = monthStatement(stays, month, await readTaxRates(env, merchant));
    if (u.searchParams.get('format') === 'csv') {
      return new Response(statementCsv(st), { status: 200, headers: { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="taxe-sejour-${merchant}-${month}.csv"`, 'Cache-Control': 'no-store' } });
    }
    return reply({ ok: true, statement: st });
  } catch (_) {
    return reply({ error: 'service-unavailable' }, 503);
  }
}

export async function onRequestPost({ request, env }) {
  if (!env.DB) return reply({ error: 'not-configured' }, 503);
  let b; try { b = await request.json(); } catch (_) { return reply({ error: 'bad-json' }, 400); }
  if (b?.action !== 'rates') return reply({ error: 'bad-action' }, 400);
  const merchant = await authorize(request, env, String(b.merchant || '').slice(0, 64), 'manager');
  if (!merchant) return reply({ error: 'unauthorized' }, 401);
  const state = await storeOperationalState(env, merchant);
  if (!state.ok || state.suspended || state.pending) return reply({ error: 'forbidden' }, 403);
  try {
    const row = await env.DB.prepare('SELECT data FROM store_docs WHERE merchant=? AND feature=?').bind(merchant, FEATURE).first();
    let kept = {}; try { kept = row?.data ? JSON.parse(row.data) : {}; } catch (_) { kept = {}; }
    let settings;
    try { settings = normSettings({ ...kept, touristTaxCents: Number(b.defaultCents), touristTaxByType: b.byType && typeof b.byType === 'object' ? b.byType : {} }); }
    catch (e) { return reply({ error: e.code || 'invalid' }, 400); }
    await env.DB.prepare('INSERT INTO store_docs(merchant,feature,data,rev,updated_ts) VALUES (?,?,?,1,?) ON CONFLICT(merchant,feature) DO UPDATE SET data=excluded.data,rev=store_docs.rev+1,updated_ts=excluded.updated_ts')
      .bind(merchant, FEATURE, JSON.stringify(settings), Date.now()).run();
    return reply({ ok: true, rates: normRates({ defaultCents: settings.touristTaxCents, byType: settings.touristTaxByType }) });
  } catch (_) {
    return reply({ error: 'service-unavailable' }, 503);
  }
}
