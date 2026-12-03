import { entitledMerchant, json } from '../../auth/_lib.js';
import { resolveHotelActor } from '../inventory/_hotel-actor.js';
import { resolveInventoryUnitScope } from '../inventory/_unit-scope.js';
import { appendRoomCharge, reverseRoomCharge, roomChargesByCashier } from './_room-charge-data.js';

const TABLE = 'hotel_room_charge_events';
const ROOM_METHODS = new Set(['room', 'folio']);
/* The same ledger also holds what the hotel till took for a stay (stay-payments.js): never a room charge. */
const ROOM_CHARGE_KINDS = new Set(['room-charge', 'room-charge-reversal']);
const TOKEN = /^[A-Za-z0-9._:-]+$/;

function token(value, max = 100) {
  const text = String(value == null ? '' : value).trim();
  return text && text.length <= max && TOKEN.test(text) ? text : '';
}
function timestamp(value) {
  const number = Number(value);
  return Number.isSafeInteger(number) && number > 0 ? number : 0;
}
function unavailable() {
  return json({ error: 'room-charge-unavailable', migrationRequired: true }, 503);
}
function eventFromRow(row) {
  if (!row) return null;
  return {
    id: String(row.id || ''), kind: String(row.kind || ''), saleId: String(row.sale_id || ''),
    outletId: String(row.outlet_id || ''), shiftId: String(row.shift_id || ''),
    cashierId: String(row.cashier_id || ''), cashierName: String(row.cashier_name || ''),
    stayId: String(row.stay_id || ''), roomId: String(row.room_id || ''),
    amountCents: Number(row.amount_cents) || 0, occurredTs: Number(row.occurred_ts) || 0,
    reversalOf: String(row.reversal_of || ''), reversedById: String(row.reversed_by_id || ''),
  };
}
async function saleFor(env, merchant, saleId) {
  return env.DB.prepare(
    `SELECT id, amount, amount_cents, method, ts, void_ts FROM sales
      WHERE merchant = ? AND id = ? LIMIT 1`
  ).bind(merchant, saleId).first();
}
async function cashierFor(env, merchant, cashierId) {
  const rows = await env.DB.prepare(
    "SELECT feature, data, updated_ts FROM store_docs WHERE merchant = ? AND feature IN ('employee-access', 'team')"
  ).bind(merchant).all();
  const docs = ((rows && rows.results) || []).map((row) => {
    try { return { ...row, value: JSON.parse(row.data || '{}') }; }
    catch (_) { return { ...row, value: {} }; }
  }).sort((a, b) => Number(b.updated_ts || 0) - Number(a.updated_ts || 0));
  for (const doc of docs) {
    const member = (Array.isArray(doc.value.members) ? doc.value.members : [])
      .find((entry) => entry && String(entry.id || '') === cashierId);
    if (member) return {
      id: cashierId,
      name: [member.firstName, member.lastName].filter(Boolean).join(' ').trim().slice(0, 100),
    };
  }
  return null;
}
async function storedEvent(env, merchant, id) {
  const row = await env.DB.prepare(
    `SELECT id, kind, sale_id, outlet_id, shift_id, cashier_id, cashier_name, stay_id, room_id,
            amount_cents, occurred_ts, reversal_of, reversed_by_id
       FROM ${TABLE} WHERE merchant = ? AND id = ? LIMIT 1`
  ).bind(merchant, id).first();
  return eventFromRow(row);
}
async function insertEvent(env, merchant, line) {
  const result = await env.DB.prepare(
    `INSERT OR IGNORE INTO ${TABLE}
      (merchant, id, kind, sale_id, outlet_id, shift_id, cashier_id, cashier_name,
       stay_id, room_id, amount_cents, occurred_ts, reversal_of, reversed_by_id)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).bind(
    merchant, line.id, line.kind, line.saleId, line.outletId, line.shiftId,
    line.cashierId, line.cashierName || '', line.stayId || '', line.roomId || '', line.amountCents, line.occurredTs,
    line.reversalOf || '', line.reversedById || '',
  ).run();
  const created = Number(result && result.meta && result.meta.changes) > 0;
  const stored = await storedEvent(env, merchant, line.id);
  /* ── UN RENVOI N'EST PAS UN ENREGISTREMENT ─────────────────────────────────
   * `INSERT OR IGNORE` ne dit pas « déjà fait », il ne dit rien du tout. Une
   * reprise de la MÊME vente avec un poste ou un montant corrigé repartait
   * donc avec `ok:true` et l'ANCIENNE ligne : l'appelant lisait une réussite,
   * et la charge restait attribuée au mauvais poste, au mauvais montant,
   * définitivement. On compare ce qui est en base à ce qu'on voulait écrire :
   * identique, c'est une reprise inoffensive ; différent, c'est un conflit, et
   * il se dit. La correction passe par une contre-passation, jamais par une
   * réécriture silencieuse d'un événement déjà comptabilisé. */
  const differs = !created && !!stored && (
    stored.outletId !== line.outletId ||
    stored.shiftId !== line.shiftId ||
    stored.cashierId !== line.cashierId ||
    stored.stayId !== (line.stayId || '') ||
    stored.roomId !== (line.roomId || '') ||
    stored.amountCents !== line.amountCents ||
    stored.kind !== line.kind
  );
  return { created, stored, differs };
}
async function activeStayFor(env, merchant, roomId, occurredTs) {
  const result = await env.DB.prepare(
    `SELECT id, room_id FROM hotel_reservations
      WHERE merchant = ? AND room_id = ?
        AND status IN ('confirmed', 'checked_in')
        AND start_at <= ? AND end_at > ?
      ORDER BY CASE status WHEN 'checked_in' THEN 0 ELSE 1 END, updated_ts DESC
      LIMIT 2`
  ).bind(merchant, roomId, occurredTs, occurredTs).all();
  const rows = (result && result.results) || [];
  return rows.length === 1 ? { stayId: String(rows[0].id || ''), roomId: String(rows[0].room_id || '') } : null;
}
async function hotelManager(request, env, merchant) {
  const actor = await resolveHotelActor(request, env, merchant);
  return actor && actor.kind === 'hotel-manager' ? actor : null;
}

export async function onRequestGet({ request, env }) {
  if (!env || !env.DB || !env.AUTH_SECRET) return json({ error: 'not-configured' }, 503);
  const url = new URL(request.url);
  const merchant = token(url.searchParams.get('merchant'), 64);
  const shiftId = token(url.searchParams.get('shiftId'), 80);
  const mode = String(url.searchParams.get('mode') || (shiftId ? 'shift' : ''));
  if (!merchant || !['shift', 'shifts'].includes(mode) || (mode === 'shift' && !shiftId)) {
    return json({ error: 'merchant-and-shift-required' }, 400);
  }
  if (!(await hotelManager(request, env, merchant))) return json({ error: 'forbidden' }, 403);
  const scope = await resolveInventoryUnitScope(request, env, merchant);
  if (!scope.scoped) return json({ error: 'hotel-units-required' }, 409);
  const since = timestamp(url.searchParams.get('since'));
  const until = timestamp(url.searchParams.get('until')) || Date.now();
  if (since && until < since) return json({ error: 'bad-range' }, 400);
  try {
    if (mode === 'shifts') {
      const result = await env.DB.prepare(
        `SELECT id, kind, sale_id, outlet_id, shift_id, cashier_id, cashier_name, stay_id, room_id,
                amount_cents, occurred_ts, reversal_of, reversed_by_id
           FROM ${TABLE}
          WHERE merchant = ? AND occurred_ts >= ? AND occurred_ts <= ?
          ORDER BY occurred_ts DESC, id DESC`
      ).bind(merchant, since, until).all();
      const lines = ((result && result.results) || []).map(eventFromRow)
        .filter((line) => line && ROOM_CHARGE_KINDS.has(line.kind) && scope.unitIds.has(line.outletId));
      const grouped = new Map();
      for (const line of lines) {
        const row = grouped.get(line.shiftId) || {
          shiftId: line.shiftId, firstTs: line.occurredTs, lastTs: line.occurredTs,
          lineCount: 0, chargeCount: 0, reversalCount: 0, netCents: 0,
        };
        row.firstTs = Math.min(row.firstTs, line.occurredTs);
        row.lastTs = Math.max(row.lastTs, line.occurredTs);
        row.lineCount += 1;
        row.chargeCount += line.kind === 'room-charge' ? 1 : 0;
        row.reversalCount += line.kind === 'room-charge-reversal' ? 1 : 0;
        row.netCents += line.amountCents;
        grouped.set(line.shiftId, row);
      }
      return json({ ok: true, shifts: [...grouped.values()].sort((a, b) => b.lastTs - a.lastTs).slice(0, 50) });
    }
    const result = await env.DB.prepare(
      `SELECT id, kind, sale_id, outlet_id, shift_id, cashier_id, cashier_name, stay_id, room_id,
              amount_cents, occurred_ts, reversal_of, reversed_by_id
         FROM ${TABLE}
        WHERE merchant = ? AND shift_id = ? AND occurred_ts >= ? AND occurred_ts <= ?
        ORDER BY occurred_ts, id`
    ).bind(merchant, shiftId, since, until).all();
    const lines = ((result && result.results) || []).map(eventFromRow).filter(Boolean);
    return json({ ok: true, report: roomChargesByCashier(lines, { shiftId, since, until }) });
  } catch (_) { return unavailable(); }
}

export async function onRequestPost({ request, env }) {
  if (!env || !env.DB || !env.AUTH_SECRET) return json({ error: 'not-configured' }, 503);
  let body;
  try { body = await request.json(); }
  catch (_) { return json({ error: 'bad-json' }, 400); }
  const asked = token(body && body.merchant, 64);
  const merchant = await entitledMerchant(request, env, asked, { allowTill: true });
  if (!merchant || merchant !== asked) return json({ error: 'forbidden' }, 403);
  const terminalId = token(body && body.terminalId, 80);
  const scope = await resolveInventoryUnitScope(request, env, merchant, { terminalId });
  if (!scope.scoped) return json({ error: 'hotel-units-required' }, 409);
  if (!scope.allowed) return json({ error: 'unit-forbidden' }, 403);
  const saleId = token(body && body.saleId, 64);
  if (!saleId) return json({ error: 'sale-required' }, 400);
  let sale;
  try { sale = await saleFor(env, merchant, saleId); }
  catch (_) { return unavailable(); }
  if (!sale) return json({ error: 'sale-not-found' }, 404);

  const action = String(body && body.action || 'append');
  if (action === 'reverse') {
    if (!Number(sale.void_ts)) return json({ error: 'sale-not-reversed' }, 409);
    let original;
    try { original = await storedEvent(env, merchant, `folio-charge:${saleId}`); }
    catch (_) { return unavailable(); }
    if (!original) return json({ error: 'room-charge-not-found' }, 404);
    if (scope.role === 'till' && original.outletId !== scope.unitId) {
      return json({ error: 'unit-forbidden' }, 403);
    }
    const reversed = reverseRoomCharge([original], saleId, {
      occurredTs: timestamp(sale.void_ts),
      actorId: scope.role === 'till' ? original.cashierId : 'manager',
    });
    if (!reversed.ok) return json({ error: reversed.error }, 422);
    reversed.line.stayId = original.stayId;
    reversed.line.roomId = original.roomId;
    try {
      const saved = await insertEvent(env, merchant, reversed.line);
      if (saved.differs) return json({ error: 'room-charge-conflict', charge: saved.stored }, 409);
      return saved.stored ? json({ ok: true, created: saved.created, charge: saved.stored }) : unavailable();
    } catch (_) { return unavailable(); }
  }
  if (action !== 'append') return json({ error: 'bad-action' }, 400);
  if (!ROOM_METHODS.has(String(sale.method || '').toLowerCase())) {
    return json({ error: 'sale-not-room-charge' }, 409);
  }
  if (Number(sale.void_ts)) return json({ error: 'sale-reversed' }, 409);
  const shiftId = token(body && body.shiftId, 80);
  const cashierId = token(body && body.cashierId, 80);
  if (!shiftId || !cashierId || /^\d{4}$/.test(cashierId)) {
    return json({ error: 'shift-and-cashier-required' }, 400);
  }
  const outletId = scope.role === 'till' ? scope.unitId : scope.effectiveUnit(body && body.outletId);
  if (!outletId || !scope.activeUnitIds.has(outletId)) {
    return json({ error: 'active-outlet-required' }, 422);
  }
  const roomId = token(body && body.roomId, 64);
  if (!roomId) return json({ error: 'room-required' }, 400);
  let stay;
  try { stay = await activeStayFor(env, merchant, roomId, timestamp(sale.ts)); }
  catch (_) { return unavailable(); }
  if (!stay || !stay.stayId) return json({ error: 'active-stay-required' }, 409);
  let cashier;
  try { cashier = await cashierFor(env, merchant, cashierId); }
  catch (_) { return unavailable(); }
  if (!cashier) return json({ error: 'cashier-not-found' }, 422);
  const amountCents = Number.isSafeInteger(Number(sale.amount_cents))
    ? Number(sale.amount_cents) : Math.round(Number(sale.amount || 0) * 100);
  const appended = appendRoomCharge([], {
    saleId, outletId, shiftId, cashierId: cashier.id, cashierName: cashier.name,
    amountCents, occurredTs: timestamp(sale.ts),
  });
  if (!appended.ok) return json({ error: appended.error }, 422);
  appended.line.stayId = stay.stayId;
  appended.line.roomId = stay.roomId;
  try {
    const saved = await insertEvent(env, merchant, appended.line);
    /* Le poste, le montant ou la caissière ont changé depuis le premier envoi :
       on ne peut ni écraser (l'événement est déjà dans les comptes) ni prétendre
       que c'est passé. On le dit, avec la ligne réellement stockée. */
    if (saved.differs) return json({ error: 'room-charge-conflict', charge: saved.stored }, 409);
    return saved.stored ? json({ ok: true, created: saved.created, charge: saved.stored }) : unavailable();
  } catch (_) { return unavailable(); }
}
