import { checkoutGate, noShowGate, NO_SHOW_CUTOFF } from './_checkout-gate.js';
import { DateTimeFormat } from '../_zone-law.js';
import { merchantZone } from '../_business-day.js';
import { bookingEpoch } from '../_booking-clock.js';
// Authenticated hotel stay writer. Manual, direct and OTA stays are committed
// into the same revisioned reservations document used by /api/booking, so a
// room accepted here disappears from public availability in the same write.
// GET accepts a paired till for its merchant, with a minimal board projection;
// owner and operator sessions retain the full dashboard response.
import { json, entitledMerchant, operatorActor } from '../../auth/_lib.js';
import { verifyStaffCredential } from '../../auth/_till-shift.js';
import { commercialSnapshot, readCommercial, quote, BOARDS, problem, directKey } from './_commercial.js';
import { stayOptions } from './_stay-options.js';
import { tenantFor } from '../_private.js';
import { poke } from '../_live.js';
import {
  currentRoomSegment, normalizeGuestSegments, readGuestSegments, readRoomSegments,
  resolveStayActor, writeReservationWithEvents,
  hotelReservationsTableExists, hydrateReservation,
} from './_stay-events.js';


const checkoutApprover = async (request, env, merchant, actor, pin) => {
  if ((await entitledMerchant(request, env, merchant)) === merchant) {
    const op = await operatorActor(request, env);
    const owner = actor.role === 'owner' ? await env.DB.prepare('SELECT name FROM accounts WHERE id = ? LIMIT 1').bind(actor.id).first() : null;
    if (actor.role === 'owner' || op?.id) return { approvedBy: { id: String(op?.id || actor.id).slice(0, 96), name: String(op?.label || owner?.name || actor.id).slice(0, 120), role: op?.id ? 'operator' : 'owner' } };
  }
  if (!pin) return { response: json({ error: 'owner-required' }, 403) };
  const verified = await verifyStaffCredential(request, env, merchant, pin, { requireTill: true });
  if (!verified.ok) return { response: verified.response || json({ error: verified.error }, verified.status) };
  const staff = verified.staff;
  const role = String(staff.role || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-');
  if (!['manager', 'owner', 'proprietaire', 'direction', 'gerant', 'manager-owner', 'hotel-manager'].includes(role)) return { response: json({ error: 'manager-required' }, 403) };
  return { approvedBy: { id: String(staff.id || '').slice(0, 96), name: String(staff.name || '').slice(0, 120), role: String(staff.role || '').slice(0, 80) } };
};

const ACTIVE = new Set(['requested', 'confirmed', 'checked_in']);
const CHANNELS = new Set(['direct', 'booking', 'airbnb', 'expedia', 'walkin', 'other']);
const STATUSES = new Set(['requested', 'confirmed', 'checked_in', 'completed', 'cancelled', 'no_show']);
const STATUS_TRANSITIONS = new Map([
  ['requested', new Set(['confirmed', 'cancelled', 'no_show'])],
  ['confirmed', new Set(['checked_in', 'cancelled', 'no_show'])],
  /* UNE ARRIVÉE ENREGISTRÉE PAR ERREUR DOIT POUVOIR ÊTRE DÉFAITE.
     `checked_in` n'avait qu'une seule sortie, `completed` : la réception qui
     cliquait sur le mauvais dossier n'avait plus qu'un chemin — clôturer un
     séjour qui n'a jamais commencé, et le facturer en entier. Le retour à
     `confirmed` rend la chambre et laisse le dossier exactement où il était.
     Il reste un geste tracé : `writeReservationWithEvents` l'inscrit au
     journal avec son auteur, comme toute autre transition. */
  ['checked_in', new Set(['completed', 'confirmed'])],
  /* RÉOUVERTURE : LA SORTIE DE SECOURS D'UN DOSSIER SUSPENDU.
     Les termes commerciaux d'un séjour clos sont verrouillés — c'est la bonne
     règle. Mais quand la matière de facturation d'un séjour casse AVANT le
     départ, la clôture enfermait le dossier pour toujours : chambres listées,
     aucun chemin de facturation, aucune action de réparation. Observé en
     production (H-72A5FCBC). On rouvre donc vers `checked_in`, ce qui rend le
     bloc commercial modifiable, puis on reclôture. Ce n'est pas une brèche
     dans le verrou : la réouverture est réservée au propriétaire, exige un
     geste explicite, et s'inscrit au journal comme toute autre transition. */
  ['completed', new Set(['checked_in'])],
  ['cancelled', new Set()],
  ['no_show', new Set()],
]);
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const REF = /^[A-Za-z0-9_-]{8,80}$/;
const TZ = 'Africa/Casablanca';
const str = (v, n) => String(v == null ? '' : v).trim().slice(0, n);
const num = (v, min, max, fallback) => Number.isFinite(+v) ? Math.max(min, Math.min(max, +v)) : fallback;

/** Reservations document; rows stay loose (any) because safeDoc() rebuilds each one field by field.
 * @returns {{ v: number, settings: Record<string, any>, services: any[], resources: any[], blocked: any[], bookings: any[], [k: string]: any }} */
function blank() {
  return { v: 1, settings: { published: false, confirmation: 'instant', minNoticeMinutes: 60, windowDays: 60, cancellationHours: 12, slotStep: 15, staffingEnabled: false, tablesPerStaff: 4 }, services: [], resources: [], blocked: [], bookings: [] };
}
/* Accepted direct-guest pricing survives document reads (server copy of the
 * client normalizePricing): without it a doc-mode replay would differ from
 * the fresh save response, and the boot sync would silently unprice direct
 * bookings. Shape-checked, never trusted blindly. */
function safePricing(raw) {
  if (!raw || typeof raw !== 'object' || raw.kind !== 'direct') return null;
  if (raw.agreed === true) {
    if (!Number.isSafeInteger(raw.amountCents) || raw.amountCents <= 0) return null;
    const by = (raw.agreedBy && typeof raw.agreedBy === 'object') ? raw.agreedBy : null;
    return {
      kind: 'direct', agreed: true, board: String(raw.board || ''), occupancy: Number(raw.occupancy) || 0,
      amountCents: raw.amountCents, totalCents: raw.amountCents, rows: [], taxBasis: 'inclusive',
      reason: String(raw.reason || ''),
      agreedBy: by ? { id: String(by.id || ''), role: String(by.role || ''), at: Number(by.at) || 0 } : null,
      acceptedAt: Number(raw.acceptedAt) || 0,
    };
  }
  if (!Array.isArray(raw.rows) || !raw.rows.length || !Number.isSafeInteger(raw.totalCents)) return null;
  return {
    kind: 'direct', board: String(raw.board || ''), occupancy: Number(raw.occupancy) || 0,
    rows: raw.rows.map((r) => ({
      date: String((r && r.date) || ''), roomCents: Number(r && r.roomCents) || 0,
      mealCents: Number(r && r.mealCents) || 0, quantity: Number(r && r.quantity) || 0,
      amountCents: Number(r && r.amountCents) || 0,
    })),
    totalCents: raw.totalCents, taxBasis: 'inclusive', acceptedAt: Number(raw.acceptedAt) || 0,
  };
}
function safeDoc(raw) {
  let d = raw;
  if (typeof d === 'string') { try { d = JSON.parse(d); } catch (_) { d = null; } }
  if (!d || typeof d !== 'object') return blank();
  const out = blank(), s = d.settings || {};
  out.settings = { ...out.settings, ...s, updatedAt: +s.updatedAt || 0 };
  out.services = Array.isArray(d.services) ? d.services.slice(0, 120) : [];
  out.resources = Array.isArray(d.resources) ? d.resources.slice(0, 120) : [];
  out.blocked = Array.isArray(d.blocked) ? d.blocked.slice(-500) : [];
  out.bookings = (Array.isArray(d.bookings) ? d.bookings : []).slice(-4000).map((x) => {
    const h = x?.hotel && typeof x.hotel === 'object' ? {
      roomTypeName: str(x.hotel.roomTypeName, 100), checkIn: str(x.hotel.checkIn, 10), checkOut: str(x.hotel.checkOut, 10),
      ...stayOptions(x.hotel),
      nights: x.hotel.dayUse === true ? 0 : num(x.hotel.nights, 1, 365, 1), rate: num(x.hotel.rate, 0, 1000000, 0), total: num(x.hotel.total, 0, 100000000, 0),
      channel: CHANNELS.has(x.hotel.channel) ? x.hotel.channel : (x.source === 'public' ? 'direct' : 'other'),
      externalRef: str(x.hotel.externalRef, 80),
      feedId: str(x.hotel.feedId, 64), syncedAt: +x.hotel.syncedAt || 0, conflict: !!x.hotel.conflict,
      guestSegments: readGuestSegments(x.hotel.guestSegments, str(x.hotel.checkIn, 10), str(x.hotel.checkOut, 10)),
      roomSegments: readRoomSegments(x.hotel.roomSegments, str(x.hotel.checkIn, 10), str(x.hotel.checkOut, 10)),
    } : null;
    const guests = (Array.isArray(x?.guests) ? x.guests : []).slice(0, 20).map((g) => ({
      id: str(g?.id, 64) || ('gst_' + crypto.randomUUID().slice(0, 12)),
      name: str(g?.name, 100),
      sex: ['M', 'F'].includes(g?.sex) ? g.sex : '',
      nationality: str(g?.nationality, 64),
      birthDate: str(g?.birthDate, 10),
      residenceCountry: str(g?.residenceCountry, 64),
      minorsUnder18: num(g?.minorsUnder18, 0, 10, 0),
      idDocType: ['CNIE', 'passeport', 'carte_sejour', 'autre'].includes(g?.idDocType) ? g.idDocType : '',
      idDocNumber: str(g?.idDocNumber, 40),
    })).filter((g) => g.name || g.nationality || g.idDocNumber);
    const roomSegments = (Array.isArray(x?.roomSegments) ? x.roomSegments : []).slice(0, 20).map((rs) => ({
      roomId: str(rs?.roomId, 64),
      fromDate: str(rs?.fromDate, 10),
      toDate: str(rs?.toDate, 10),
    })).filter((rs) => rs.roomId && rs.fromDate && rs.toDate);
    return {
      id: str(x?.id, 64), code: str(x?.code, 24), customer: { name: str(x?.customer?.name, 100), phone: str(x?.customer?.phone, 32), email: str(x?.customer?.email, 160) },
      serviceId: str(x?.serviceId, 64), resourceId: str(x?.resourceId, 64), startAt: +x?.startAt || 0, endAt: +x?.endAt || 0,
      partySize: num(x?.partySize, 1, 999, 1), status: STATUSES.has(x?.status) ? x.status : 'requested',
      source: ['public', 'staff', 'import'].includes(x?.source) ? x.source : 'staff', note: str(x?.note, 600),
      manageToken: str(x?.manageToken, 80), publicRef: str(x?.publicRef, 80), hotel: h,
      guests, roomSegments, commercial: commercialSnapshot(x?.commercial),
      ...(safePricing(x?.pricing) ? { pricing: safePricing(x?.pricing) } : {}),
      ...(x?.checkout ? { checkout: x.checkout } : {}),
      createdAt: +x?.createdAt || 0, updatedAt: +x?.updatedAt || 0,
    };
  }).filter((x) => x.id && x.customer.name && x.serviceId && x.startAt && x.endAt > x.startAt);
  return out;
}
function safeRooms(raw) {
  let d = raw;
  if (typeof d === 'string') { try { d = JSON.parse(d); } catch (_) { d = null; } }
  d = d && typeof d === 'object' ? d : {};
  const types = (Array.isArray(d.roomTypes) ? d.roomTypes : []).slice(0, 200).map((x) => {
    const type = {
      id: str(x?.id, 64), name: str(x?.name, 100), rate: x?.rate == null ? null : num(x.rate, 0, 1000000, null), maxGuests: num(x?.maxGuests, 1, 12, 2),
    };
    // Direct-guest meal supplements (MAD per person per night), configured on
    // the room type. Sanitized like any other rate: garbage reads as missing,
    // and pricing time reports the gap instead of inventing a price.
    const rawBoards = (x && typeof x.boardRates === 'object' && !Array.isArray(x.boardRates)) ? x.boardRates : null;
    if (rawBoards) {
      const boards = {};
      let any = false;
      for (const key of ['bb', 'hb_lunch', 'hb_dinner', 'full_board']) {
        const value = rawBoards[key];
        const rate = (value == null || value === '') ? null : num(value, 0, 100000, null);
        boards[key] = rate;
        if (rate != null) any = true;
      }
      if (any) type.boardRates = boards;
    }
    return type;
  }).filter((x) => x.id && x.name);
  const ids = new Set(types.map((x) => x.id));
  const rooms = (Array.isArray(d.rooms) ? d.rooms : []).slice(0, 1000).map((x) => ({
    id: str(x?.id, 64), n: num(x?.n, 1, 9999, 0), typeId: str(x?.typeId, 64), status: ['libre', 'sale', 'hs', 'occ', 'depart', 'arrivee'].includes(x?.status) ? x.status : 'libre', updatedAt: +x?.updatedAt || 0,
    dirty: x?.status === 'sale' || x?.hk === 'dirty',
  })).filter((x) => x.id && x.n && ids.has(x.typeId));
  // A closed bill says nothing about who is in the room tonight.
  const folios = (Array.isArray(d.folios) ? d.folios : []).filter((x) => !x?.closedAt).slice(0, 1000).map((x) => ({ room: num(x?.room, 1, 9999, 0), nights: num(x?.nights, 1, 365, 1), updatedAt: +x?.updatedAt || 0 })).filter((x) => x.room);
  return { baseRate: d.baseRate == null ? null : num(d.baseRate, 0, 1000000, null), types, rooms, folios };
}
function dateParts(epoch, zone = TZ) {
  const parts = new DateTimeFormat('en-CA', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date(epoch));
  const out = {}; parts.forEach((p) => { if (p.type !== 'literal') out[p.type] = p.value; }); return out;
}
function isCalendarDate(date) {
  if (!DATE.test(date) || date.startsWith('0000-')) return false;
  const epoch = Date.parse(`${date}T12:00:00Z`);
  // Date.parse normalizes e.g. February 30 into March instead of rejecting it.
  return Number.isFinite(epoch) && new Date(epoch).toISOString().slice(0, 10) === date;
}
function zonedEpoch(date, time, zone = TZ) {
  return isCalendarDate(date) ? bookingEpoch(date, time, zone) : 0;
}

function addDays(date, count) { const d = new Date(date + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + count); return d.toISOString().slice(0, 10); }

/* Direct-guest pricing (no commercial account): the hotel's own configured
 * rates, recomputed here so the client can never invent a price. Per night:
 * room rate (type, else house base) plus the meal supplement for the board
 * per person. Returns the snapshot to persist; throws problem() codes
 * (→ 409) on any gap or disagreement. */
const DIRECT_BOARDS = ['bb', 'hb_lunch', 'hb_dinner', 'full_board'];
const MAX_DIRECT_CENTS = 10000000000;
function directRoomRateCents(type, hotel) {
  const rate = type.rate == null ? hotel.baseRate : type.rate;
  if (rate == null || !Number.isFinite(+rate) || +rate < 0) return null;
  return Math.round(+rate * 100);
}
function directMealCents(type, board) {
  if (board === 'room_only') return 0;
  const sup = type.boardRates && typeof type.boardRates === 'object' ? type.boardRates[board] : null;
  if (sup == null || sup === '' || !Number.isFinite(+sup) || +sup < 0) return null;
  return Math.round(+sup * 100);
}
export function priceDirectStay({ type, hotel, nights, partySize, checkIn, board, direct, actor, now }) {
  if (!DIRECT_BOARDS.includes(board) && board !== 'room_only') problem('invalid-formula');
  if (!Number.isSafeInteger(partySize) || partySize < 1) problem('invalid');
  if (direct.agreed === true) {
    const amountCents = direct.amountCents;
    const reason = String(direct.reason || '').trim();
    if (!Number.isSafeInteger(amountCents) || amountCents <= 0 || amountCents > 100000000) problem('agreed-invalid');
    if (reason.length < 3 || reason.length > 280) problem('agreed-invalid');
    if (!actor || !['owner', 'operator'].includes(actor.role)) problem('agreed-forbidden');
    return {
      kind: 'direct', agreed: true, board, occupancy: partySize,
      amountCents, totalCents: amountCents, rows: [], taxBasis: 'inclusive',
      reason: reason.slice(0, 280),
      agreedBy: { id: String(actor.id || '').slice(0, 96), role: actor.role, at: now },
      acceptedAt: now,
    };
  }
  if (String(direct.board || '') !== board || Number(direct.occupancy) !== partySize) problem('price-mismatch');
  const roomCents = directRoomRateCents(type, hotel);
  if (roomCents == null) problem('rate-missing');
  const rows = [];
  for (let i = 0; i < nights; i++) {
    const date = addDays(checkIn, i);
    const mealCents = directMealCents(type, board);
    if (mealCents == null) problem('rate-missing');
    rows.push({ date, roomCents, mealCents, quantity: partySize, amountCents: roomCents + mealCents * partySize });
  }
  const totalCents = rows.reduce((s, r) => s + r.amountCents, 0);
  if (totalCents > MAX_DIRECT_CENTS) problem('price-overflow');
  const same = Array.isArray(direct.rows) && direct.rows.length === rows.length && rows.every((r, i) => {
    const c = direct.rows[i] || {};
    return String(c.date || '') === r.date && Number(c.roomCents) === r.roomCents && Number(c.mealCents) === r.mealCents
      && Number(c.quantity) === r.quantity && Number(c.amountCents) === r.amountCents;
  });
  if (!same || Number(direct.totalCents) !== totalCents) problem('price-mismatch');
  return { kind: 'direct', board, occupancy: partySize, rows, totalCents, taxBasis: 'inclusive', acceptedAt: now };
}
function overlaps(a0, a1, b0, b1) { return a0 < b1 && b0 < a1; }
function canTransition(from, to) {
  return from === to || !!STATUS_TRANSITIONS.get(from)?.has(to);
}
function currentRoomFree(hotel, room, startAt, endAt, zone = TZ) {
  if (room.status === 'hs') return false;
  if (!['occ', 'depart', 'arrivee'].includes(room.status)) return true;
  const folio = hotel.folios.find((x) => x.room === room.n), stamp = room.updatedAt || folio?.updatedAt;
  const p = dateParts(stamp || Date.now(), zone), day = `${p.year}-${p.month}-${p.day}`;
  return !overlaps(startAt, endAt, zonedEpoch(day, '15:00', zone), zonedEpoch(addDays(day, folio?.nights || 1), '11:00', zone));
}
export const MAX_DOC_BOOKINGS = 250;
export const HARD_DOC_LIMIT = 300;

/* B11 · A guest moved while in house keeps the trace of every room slept in: the room left
 * closes on the move day (with movedAt, so the plan sends it to cleaning) and the new room
 * opens there. Later saves keep that history; a stay never moved keeps one segment. */
export function stayRoomSegments(old, roomId, checkIn, checkOut, now = Date.now()) {
  const kept = old ? readRoomSegments(old.hotel?.roomSegments, old.hotel?.checkIn, old.hotel?.checkOut) : [];
  if (old?.status === 'checked_in' && old.resourceId && old.resourceId !== roomId) {
    const p = dateParts(now), today = `${p.year}-${p.month}-${p.day}`;
    const day = today < checkIn ? checkIn : (today > checkOut ? checkOut : today);
    const before = (kept.length ? kept : currentRoomSegment(old.resourceId, checkIn, checkOut)).filter((x) => x.fromDate <= day)
      .map((x, i, all) => (i === all.length - 1 ? { ...x, toDate: day, movedAt: now } : x));
    return [...before, ...(day < checkOut ? [{ roomId, fromDate: day, toDate: checkOut }] : [])].slice(-20);
  }
  if (kept.length > 1 && kept[kept.length - 1].roomId === roomId) {
    return kept.map((x, i) => (i === kept.length - 1 ? { ...x, toDate: checkOut } : x));
  }
  return currentRoomSegment(roomId, checkIn, checkOut);
}
export function pruneReservationsDoc(doc, now = Date.now()) {
  if (!doc || !Array.isArray(doc.bookings)) return doc;
  const p = dateParts(now);
  const today = `${p.year}-${p.month}-${p.day}`;
  const pastBound = addDays(today, -3);
  const futureBound = addDays(today, 14);

  const hotelBookings = [];
  const otherBookings = [];

  for (const b of doc.bookings) {
    if (!b || !b.id) continue;
    if (!b.hotel) {
      otherBookings.push(b);
      continue;
    }
    const cin = b.hotel.checkIn || '';
    const cout = b.hotel.checkOut || '';
    if (cout >= pastBound && cin <= futureBound) {
      hotelBookings.push(b);
    }
  }

  if (hotelBookings.length > MAX_DOC_BOOKINGS) {
    const todayEpoch = Date.parse(`${today}T12:00:00Z`);
    hotelBookings.sort((a, b) => {
      const aInHouse = a.status === 'checked_in' ? 0 : 1;
      const bInHouse = b.status === 'checked_in' ? 0 : 1;
      if (aInHouse !== bInHouse) return aInHouse - bInHouse;

      const aToday = (a.hotel?.checkIn === today || a.hotel?.checkOut === today) ? 0 : 1;
      const bToday = (b.hotel?.checkIn === today || b.hotel?.checkOut === today) ? 0 : 1;
      if (aToday !== bToday) return aToday - bToday;

      const aActive = (a.status === 'confirmed' || a.status === 'requested') ? 0 : 1;
      const bActive = (b.status === 'confirmed' || b.status === 'requested') ? 0 : 1;
      if (aActive !== bActive) return aActive - bActive;

      const aDist = Math.abs((a.startAt || 0) - todayEpoch);
      const bDist = Math.abs((b.startAt || 0) - todayEpoch);
      return aDist - bDist;
    });

    hotelBookings.splice(HARD_DOC_LIMIT);
  }

  const combined = hotelBookings.concat(otherBookings.slice(-100));
  doc.bookings = combined.slice(-HARD_DOC_LIMIT);
  return doc;
}

/* B29 · A guest checked in and past the departure date is still in the room until the
 * front desk checks them out (H-716112F5, yassine, due out 9 Nov, still in house 29 Nov):
 * staff saves, room moves and check-ins treat that room as taken for tonight and
 * tomorrow night (until 11:00 two days from today, store time), like the public booking
 * page since B26. The answer names the overdue stay so reception checks it out first. */
export function overdueHold(now, zone = TZ) { const p = dateParts(now, zone); return zonedEpoch(addDays(`${p.year}-${p.month}-${p.day}`, 2), '11:00', zone); }
function overdueInDoc(doc, roomId, startAt, endAt, ignoreId, now, zone = TZ) {
  const hold = overdueHold(now, zone);
  return doc.bookings.find((b) => b.id !== ignoreId && b.status === 'checked_in' && b.resourceId === roomId
    && +b.endAt <= now && overlaps(startAt, endAt, b.startAt, Math.max(+b.endAt, hold))) || null;
}
async function overdueInRoom(env, merchant, doc, roomId, startAt, endAt, ignoreId, hasResTable, zone = TZ) {
  const now = Date.now(), inDoc = overdueInDoc(doc, roomId, startAt, endAt, ignoreId, now, zone);
  if (inDoc || !hasResTable) return inDoc ? { id: inDoc.id, code: inDoc.code || '' } : null;
  const hold = overdueHold(now, zone);
  const row = await env.DB.prepare(
    "SELECT id, code FROM hotel_reservations WHERE merchant = ? AND room_id = ? AND status = 'checked_in' " +
    "AND end_at <= ? AND start_at < ? AND ? > ? AND id != ? LIMIT 1"
  ).bind(merchant, roomId, now, endAt, hold, startAt, ignoreId || '').first();
  return row ? { id: row.id, code: row.code || '' } : null;
}
const overdueAnswer = (roomId, stay) => json({ error: 'room-overdue', roomId, stayId: stay.id, code: stay.code }, 409);

function roomFree(doc, hotel, room, startAt, endAt, ignoreId, zone = TZ) {
  if (!currentRoomFree(hotel, room, startAt, endAt, zone)) return false;
  if (overdueInDoc(doc, room.id, startAt, endAt, ignoreId, Date.now(), zone)) return false;
  return !doc.bookings.some((b) => b.id !== ignoreId && ACTIVE.has(b.status) && b.resourceId === room.id && overlaps(startAt, endAt, b.startAt, b.endAt));
}

async function d1RoomFree(env, merchant, roomId, startAt, endAt, ignoreId) {
  const row = await env.DB.prepare(
    "SELECT id FROM hotel_reservations " +
    "WHERE merchant = ? AND room_id = ? AND status IN ('requested','confirmed','checked_in') " +
    "AND start_at < ? AND end_at > ? AND id != ? LIMIT 1"
  ).bind(merchant, roomId, endAt, startAt, ignoreId || '').first();
  return !row;
}

// A feed conflict can leave two *confirmed* reservations on one room. The
// first arrival may be checked in, but a second overlapping occupant must
// never be admitted. Checking all confirmed reservations here would strand
// both guests, so only an already checked-in stay blocks this transition.
async function checkedInRoomConflict(env, merchant, doc, stay, hasResTable) {
  if (doc.bookings.some((other) => other.id !== stay.id && other.status === 'checked_in'
    && other.resourceId === stay.resourceId
    && overlaps(stay.startAt, stay.endAt, other.startAt, other.endAt))) return true;
  if (!hasResTable) return false;
  const row = await env.DB.prepare(
    "SELECT id FROM hotel_reservations WHERE merchant = ? AND room_id = ? " +
    "AND status = 'checked_in' AND start_at < ? AND end_at > ? AND id != ? LIMIT 1"
  ).bind(merchant, stay.resourceId, stay.endAt, stay.startAt, stay.id).first();
  return !!row;
}

async function d1BusyRoomsForType(env, merchant, roomTypeId, startAt, endAt, ignoreId, zone = TZ) {
  const now = Date.now();
  const stmt = env.DB.prepare(
    "SELECT DISTINCT room_id FROM hotel_reservations " +
    "WHERE merchant = ? AND room_type_id = ? AND id != ? AND ((status IN ('requested','confirmed','checked_in') " +
    "AND start_at < ? AND end_at > ?) OR (status = 'checked_in' AND end_at <= ? AND start_at < ? AND ? > ?))"
  ).bind(merchant, roomTypeId, ignoreId || '', endAt, startAt, now, endAt, overdueHold(now, zone), startAt);
  const rows = typeof stmt.all === 'function' ? await stmt.all() : (typeof stmt.rows === 'function' ? await stmt.rows() : null);
  return new Set((rows?.results || []).map((r) => r.room_id));
}


async function rowsFor(env, merchant) {
  const rows = await env.DB.batch([
    env.DB.prepare("SELECT data, rev FROM store_docs WHERE merchant = ? AND feature = 'reservations'").bind(merchant),
    env.DB.prepare("SELECT data FROM store_docs WHERE merchant = ? AND feature = 'rooms'").bind(merchant),
  ]);
  const first = (r) => r?.results?.[0] || null;
  return { reservation: first(rows[0]), rooms: first(rows[1]) };
}

// Ce qu'une caisse appairée voit d'un séjour : une liste fermée de champs. Le
// contact, les autres voyageurs, la note, le lien de gestion, le contrat et le
// détail des prix restent à la réception (revue CodeRabbit des 9 et 10 déc.).
function tillStay(s) {
  return { id: s.id, resourceId: s.resourceId, startAt: s.startAt, endAt: s.endAt, status: s.status, serviceId: s.serviceId, partySize: s.partySize, customer: { name: s.customer?.name || '' }, hotel: { channel: s.hotel?.channel, checkIn: s.hotel?.checkIn, checkOut: s.hotel?.checkOut, nights: s.hotel?.nights, ...(s.hotel?.taxExempt ? { taxExempt: s.hotel.taxExempt } : {}) } };
}

export async function onRequestGet({ request, env }) {
  if (!env.DB) return json({ error: 'not-configured' }, 503);
  const u = new URL(request.url);
  const merchantParam = str(u.searchParams.get('merchant'), 64);
  const merchant = await tenantFor(request, env, merchantParam, { strict: true });
  if (!merchant) return json({ error: 'unauthorized' }, 401);
  const tillOnly = (await entitledMerchant(request, env, merchant)) !== merchant;
  const project = (s) => tillOnly ? tillStay(s) : s;
  const zone = await merchantZone(env, merchant);

  const fromParam = str(u.searchParams.get('from'), 32);
  const toParam = str(u.searchParams.get('to'), 32);
  const roomId = str(u.searchParams.get('roomId'), 64);
  const accountId = str(u.searchParams.get('accountId'), 80);
  const dossierId = str(u.searchParams.get('dossierId'), 64);
  const stayId = str(u.searchParams.get('id'), 64);
  const clientRef = str(u.searchParams.get('clientRef'), 80);
  const statusParam = str(u.searchParams.get('status'), 24);
  const includeCancelled = u.searchParams.get('includeCancelled') === '1' || statusParam === 'cancelled';

  // Keep numeric epoch bounds, but never normalize impossible calendar dates
  // or silently turn malformed date filters into an unbounded query.
  if ([fromParam, toParam].some((value) => value && !isCalendarDate(value)
    && !(Number.isFinite(+value) && +value >= 0))) {
    return json({ error: 'invalid-dates' }, 400);
  }

  const fromEpoch = DATE.test(fromParam)
    ? zonedEpoch(fromParam, '00:00', zone)
    : (Number.isFinite(+fromParam) && +fromParam > 0 ? +fromParam : 0);
  const toEpoch = DATE.test(toParam)
    ? zonedEpoch(toParam, '23:59', zone)
    : (Number.isFinite(+toParam) && +toParam > 0 ? +toParam : Number.MAX_SAFE_INTEGER);

  let hasResTable = false;
  try {
    hasResTable = await hotelReservationsTableExists(env);
  } catch (_) {
    return json({ error: 'service-unavailable' }, 503);
  }

  if (hasResTable) {
    try {
      // An exact id lookup is also used to reopen historical/completed stays
      // from billing. Do not let the default current-date window hide it.
      let query = "SELECT * FROM hotel_reservations WHERE merchant = ?";
      const params = [merchant];
      if (!stayId) {
        query += " AND start_at < ? AND end_at > ?";
        params.push(toEpoch, fromEpoch);
      }
      if (stayId) { query += ' AND id = ?'; params.push(stayId); }
      if (clientRef) {
        query += " AND CASE WHEN json_valid(raw_json) THEN json_extract(raw_json, '$.publicRef') END = ?";
        params.push(clientRef);
      }
      if (dossierId) {
        query += " AND COALESCE(NULLIF(CASE WHEN json_valid(raw_json) THEN json_extract(raw_json, '$.hotel.dossierId') END,''),id) = ?";
        params.push(dossierId);
      }
      if (accountId) {
        query += " AND CASE WHEN json_valid(raw_json) THEN json_extract(raw_json, '$.commercial.accountId') END = ?";
        params.push(accountId);
      }
      if (!includeCancelled) query += " AND status != 'cancelled'";

      if (roomId) {
        query += " AND room_id = ?";
        params.push(roomId);
      }
      if (statusParam && STATUSES.has(statusParam)) {
        query += " AND status = ?";
        params.push(statusParam);
      }
      // B23 · the front desk asks what changed since its last look, at any date (online bookings beyond the document's window).
      const updatedSince = Number(u.searchParams.get('updatedSince')) || 0;
      if (updatedSince > 0) { query += ' AND updated_ts >= ?'; params.push(updatedSince); }
      query += " ORDER BY start_at ASC LIMIT 1000";

      const stmt = env.DB.prepare(query).bind(...params);
      const rows = typeof stmt.all === 'function' ? await stmt.all() : (typeof stmt.rows === 'function' ? await stmt.rows() : null);
      const stays = (rows?.results || []).map(hydrateReservation).filter(Boolean);
      return json({ ok: true, stays: stays.map(project), coverage: 'ledger', capped: stays.length === 1000 }, 200, { 'Cache-Control': 'no-store' });

    } catch (_) {
      return json({ error: 'service-unavailable' }, 503);
    }
  }

  try {
    const row = await env.DB.prepare("SELECT data FROM store_docs WHERE merchant = ? AND feature = 'reservations'").bind(merchant).first();
    const doc = safeDoc(row?.data);
    const stays = (doc.bookings || []).filter((b) => {
      if (!b.hotel || (!includeCancelled && b.status === 'cancelled')) return false;
      if (stayId && b.id !== stayId) return false;
      if (clientRef && b.publicRef !== clientRef) return false;
      if (accountId && b.commercial?.accountId !== accountId) return false;
      if (dossierId && (b.hotel.dossierId || b.id) !== dossierId) return false;
      if (roomId && b.resourceId !== roomId) return false;
      if (statusParam && b.status !== statusParam) return false;
      return stayId || overlaps(fromEpoch, toEpoch, b.startAt, b.endAt);
    });
      return json({ ok: true, stays: stays.map(project), coverage: 'document' }, 200, { 'Cache-Control': 'no-store' });
  } catch (_) {
    return json({ error: 'service-unavailable' }, 503);
  }
}

export async function onRequestPost({ request, env }) {
  if (!env.DB || !env.AUTH_SECRET) return json({ error: 'not-configured' }, 503);
  let b; try { b = await request.json(); } catch (_) { return json({ error: 'bad-json' }, 400); }
  const merchant = await tenantFor(request, env, b?.merchant, { strict: true });
  if (!merchant) return json({ error: 'unauthorized' }, 401);
  /* Une caisse appairée lit les séjours sans le téléphone ni l'e-mail du client (GET) ; ses réponses d'écriture aussi (revue CodeRabbit, 10 déc. 2026). */
  const tillOnly = (await entitledMerchant(request, env, merchant)) !== merchant;
  const view = (s) => (tillOnly && s ? { ...tillStay(s), ...(s.checkout ? { checkout: s.checkout } : {}), ...(s.noShow ? { noShow: s.noShow } : {}) } : s);   // ce qu'une caisse relit de son écriture : la liste de la lecture, plus le départ et le no-show qu'elle vient d'écrire (revue du 10 déc.)
  const zone = await merchantZone(env, merchant);
  const action = str(b?.action || 'save', 16), existingId = str(b?.id, 64);
  const actor = await resolveStayActor(request, env, merchant, str(b?.terminalId, 96));

  for (let attempt = 0; attempt < 4; attempt++) {
    let rows; try { rows = await rowsFor(env, merchant); } catch (_) { return json({ error: 'unavailable' }, 503); }
    const doc = safeDoc(rows.reservation?.data), hotel = safeRooms(rows.rooms?.data), rev = +rows.reservation?.rev || 0;
    let old = existingId ? doc.bookings.find((x) => x.id === existingId && x.hotel) : null;

    let hasResTable = false;
    try {
      hasResTable = await hotelReservationsTableExists(env);
    } catch (_) {
      return json({ error: 'service-unavailable' }, 503);
    }

    if (existingId && hasResTable) {
      try {
        const row = await env.DB.prepare("SELECT * FROM hotel_reservations WHERE merchant = ? AND id = ?").bind(merchant, existingId).first();
        if (row) old = hydrateReservation(row);
      } catch (_) {
        return json({ error: 'service-unavailable' }, 503);
      }
    }
    if (existingId && !old) return json({ error: 'stay-not-found' }, 404);
    const now = Date.now();

    if (action === 'cancel') {
      if (!old) return json({ error: 'stay-not-found' }, 404);
      if (!canTransition(old.status, 'cancelled')) {
        return json({ error: 'invalid-status-transition', from: old.status, to: 'cancelled' }, 409);
      }
      const previous = { ...old, hotel: { ...old.hotel } };
      old.status = 'cancelled'; old.updatedAt = now;
      const indexInDoc = doc.bookings.findIndex((x) => x.id === old.id);
      if (indexInDoc >= 0) doc.bookings[indexInDoc] = old;
      /* Le bornage ne s'applique QUE si hotel_reservations existe. Sans la table,
         le document est l'unique copie : l'élaguer détruirait pour de bon toute
         réservation confirmée au-delà de la fenêtre, et la chambre repartirait
         à la vente. La disponibilité retombe déjà sur le document dans ce cas. */
      if (hasResTable) pruneReservationsDoc(doc, now);
      try {
        const next = await writeReservationWithEvents(env, { merchant, doc, rev, now, actor, events: [{ previous, current: old, action: 'cancel' }] });
        if (next) { await poke(env, merchant, 'reservations'); return json({ ok: true, rev: next, booking: view(old) }); }
      } catch (_) { return json({ error: 'write-failed' }, 503); }
      continue;
    }
    /* Arrivée et départ au comptoir.
     *
     * Un check-in ou un check-out ne change QUE le statut. Passer par `save`
     * obligerait la réception à renvoyer le dossier entier — nom, téléphone,
     * e-mail, voyageurs, note — et `rec` est reconstruit à partir de la
     * requête : le moindre champ oublié serait effacé sur une réservation
     * réelle. Cette action ne touche donc que `status`, exactement comme
     * `cancel`, et laisse `canTransition` refuser les sauts interdits
     * (une demande non confirmée ne peut pas arriver directement). */
    if (action === 'status') {
      if (!old) return json({ error: 'stay-not-found' }, 404);
      const next = str(b?.status, 24);
      /* `no_show` et le retour à `confirmed` passent par ICI, pas par `save`.
         Les y forcer obligeait la réception à renvoyer le dossier entier —
         référence client, chambre, dates, voyageurs — pour un simple
         changement d'état, et un envoi incomplet effaçait des champs réels.
         Pire : faute de chemin, un no-show finissait souvent en `completed`,
         c'est-à-dire facturé au tarif plein. Cette action ne touche que le
         statut, et `canTransition` refuse toujours les sauts interdits. */
      if (!['checked_in', 'completed', 'no_show', 'confirmed'].includes(next)) return json({ error: 'bad-status' }, 400);
      if (!canTransition(old.status, next)) {
        return json({ error: 'invalid-status-transition', from: old.status, to: next }, 409);
      }
      if (old.status === next) return json({ ok: true, rev, booking: view(old) });
      /* La réouverture n'arrive JAMAIS par accident : elle se demande, et seul
         le propriétaire peut la demander. Une caisse appairée ou un opérateur
         nommé ne rouvre pas une facturation close. */
      if (old.status === 'completed' && next === 'checked_in') {
        if (b?.reopen !== true) return json({ error: 'reopen-required' }, 409);
        if ((await entitledMerchant(request, env, merchant)) !== merchant) {
          return json({ error: 'reopen-forbidden' }, 403);
        }
        // Reopening consumes capacity again. Unlike an arrival on an existing
        // confirmed stay, it must respect every active reservation sold since
        // checkout, including those not yet checked in.
        try {
          if (doc.bookings.some(other => other.id !== old.id && ACTIVE.has(other.status)
            && other.resourceId === old.resourceId
            && overlaps(old.startAt, old.endAt, other.startAt, other.endAt))
            || (hasResTable && !await d1RoomFree(env, merchant, old.resourceId, old.startAt, old.endAt, old.id))) {
            return json({ error: 'room-occupied', roomId: old.resourceId }, 409);
          }
        } catch (_) { return json({ error: 'service-unavailable' }, 503); }
      }
      if (next === 'checked_in') {
        try {
          const overdue = await overdueInRoom(env, merchant, doc, old.resourceId, old.startAt, old.endAt, old.id, hasResTable, zone);
          if (overdue) return overdueAnswer(old.resourceId, overdue);
          if (await checkedInRoomConflict(env, merchant, doc, old, hasResTable)) {
            return json({ error: 'room-occupied', roomId: old.resourceId }, 409);
          }
        } catch (_) { return json({ error: 'service-unavailable' }, 503); }
      }
      let checkout = null;
      const previous = { ...old, hotel: { ...old.hotel } };
      if (next === 'completed') {
        // B32 · B33 · every departure, folio or not, late or not: see _checkout-gate.js.
        // Leaving with an unpaid balance is the owner's call (or an operator's): an allow-list, so an unresolved actor fails closed.
        const gate = await checkoutGate({ request, env, merchant, actor, stay: old, body: b, now, today: (() => { const d = dateParts(now, zone); return `${d.year}-${d.month}-${d.day}`; })(),
          endAtFor: (date, time) => zonedEpoch(date, time, zone), roomsData: rows.rooms?.data, ledger: hasResTable, approver: checkoutApprover });
        if (gate.response) return gate.response;
        checkout = gate.checkout;
        old.checkout = checkout;
      }
      if (next === 'no_show') {
        // B41 · not before the evening cut-off of the arrival day, with a reason, and with or without its first night.
        const ns = noShowGate({ stay: old, body: b, now, actor, cutoffAt: zonedEpoch(old.hotel.checkIn, old.hotel.dayUse ? old.hotel.departureTime : NO_SHOW_CUTOFF, zone) });
        if (ns.response) return ns.response;
        old.noShow = ns.noShow;
      }
      old.status = next; old.updatedAt = now;
      const indexInDoc = doc.bookings.findIndex((x) => x.id === old.id);
      if (indexInDoc >= 0) doc.bookings[indexInDoc] = old;
      /* Même règle que partout ailleurs : sans la table, le document est
         l'unique copie et l'élaguer détruirait des séjours confirmés. */
      if (hasResTable) pruneReservationsDoc(doc, now);
      try {
        const written = await writeReservationWithEvents(env, { merchant, doc, rev, now, actor, balanceGuard: /** @type {any} */ (checkout)?.guard, events: [{ previous, current: old, action: 'status' }] });
        if (written) { await poke(env, merchant, 'reservations'); return json({ ok: true, rev: written, booking: view(old) }); }
      } catch (_) { return json({ error: 'write-failed' }, 503); }
      continue;
    }
    if (action !== 'save') return json({ error: 'bad-action' }, 400);

    const checkIn = str(b?.checkIn, 32), checkOut = str(b?.checkOut, 32), typeId = str(b?.roomTypeId, 64), askedRoom = str(b?.resourceId, 64);
    const name = str(b?.customer?.name, 100), phone = str(b?.customer?.phone, 32), email = str(b?.customer?.email, 160), note = str(b?.note, 600);
    const channel = CHANNELS.has(b?.channel) ? b.channel : 'direct', externalRef = str(b?.externalRef, 80), status = STATUSES.has(b?.status) ? b.status : 'confirmed';
    const partySize = num(b?.partySize, 1, 12, 1), clientRef = str(b?.clientRef, 80);
    // Guests exempt from the taxe de séjour: at most the party; absent from the request keeps the stay's count.
    const taxExempt = Math.min(partySize, num(b?.taxExempt ?? b?.hotel?.taxExempt ?? old?.hotel?.taxExempt, 0, 12, 0));
    const dayUse = b.dayUse === undefined ? old?.hotel?.dayUse === true : b.dayUse === true;
    const arrivalTime = dayUse ? str(b.arrivalTime ?? old?.hotel?.arrivalTime, 5) : '15:00';
    const departureTime = dayUse ? str(b.departureTime ?? old?.hotel?.departureTime, 5) : '11:00';
    if (!DATE.test(checkIn) || !DATE.test(checkOut) || (dayUse ? checkOut !== checkIn : checkOut <= checkIn) || !typeId || !name || !REF.test(clientRef)) return json({ error: 'invalid' }, 400);
    if (!isCalendarDate(checkIn) || !isCalendarDate(checkOut)) return json({ error: 'invalid-dates' }, 400);
    const nights = Math.round((Date.parse(checkOut + 'T12:00:00Z') - Date.parse(checkIn + 'T12:00:00Z')) / 86400000);
    if ((!dayUse && nights < 1) || nights > 365) return json({ error: 'invalid-dates' }, 400);
    if (dayUse && (!/^([01]\d|2[0-3]):[0-5]\d$/.test(arrivalTime) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(departureTime) || arrivalTime >= departureTime)) return json({ error: 'invalid-day-use' }, 400);
    if (old && !!old.hotel.dayUse !== dayUse) return json({ error: 'stay-mode-locked' }, 409);
    if (dayUse && old?.hotel?.feedId) return json({ error: 'feed-day-use-unsupported' }, 409);
    const startAt = zonedEpoch(checkIn, arrivalTime, zone), endAt = zonedEpoch(checkOut, departureTime, zone);
    if (!startAt || !endAt || !Number.isFinite(startAt) || !Number.isFinite(endAt) || endAt <= startAt) return json({ error: 'invalid-day-use' }, 400);
    if (!old) {
      // Future stays may live only in D1. publicRef is stored in raw_json,
      // not a public_ref column; never let pruning defeat the form's retry key.
      // Read D1 first so a stale compact copy cannot resurrect an old status.
      let replay = null;
      if (hasResTable) {
        try {
          const row = await env.DB.prepare(
            "SELECT * FROM hotel_reservations WHERE merchant = ? " +
            "AND CASE WHEN json_valid(raw_json) THEN json_extract(raw_json, '$.publicRef') END = ? LIMIT 1"
          ).bind(merchant, clientRef).first();
          if (row) replay = hydrateReservation(row);
        } catch (_) {
          return json({ error: 'service-unavailable' }, 503);
        }
      }
      if (!replay) replay = doc.bookings.find((x) => x.publicRef === clientRef);
      if (replay) return json({ ok: true, rev, booking: view(replay), replayed: true });
    }
    /* ── DEUX RÉCEPTIONS SUR LE MÊME DOSSIER ────────────────────────────────
     * `save` reconstruit le séjour ENTIER à partir du corps de la requête :
     * nom, téléphone, e-mail, note, voyageurs, dates. Sans contrôle de
     * fraîcheur, la réception B qui a ouvert le dossier il y a dix minutes
     * écrase en silence le téléphone que la réception A vient d'y saisir — et
     * la boucle de reprise réappliquait ce corps périmé sur une copie fraîche,
     * donc même un conflit de révision ne protégeait rien.
     *
     * On exige donc l'`updatedAt` sur lequel l'éditeur a travaillé, comme
     * rooms-bulk.js le fait pour chaque chambre. Le dossier a bougé ? On
     * refuse, et on RENVOIE la version fraîche : la réception voit ce que sa
     * collègue a écrit au lieu de l'effacer. Un séjour jamais encore
     * enregistré (updatedAt 0) et une création n'ont rien à comparer. */
    if (old) {
      const seen = b?.expectedUpdatedAt;
      const live = +old.updatedAt || 0;
      if (seen === undefined || seen === null) {
        return json({ error: 'expected-updated-at-required', updatedAt: live, booking: view(old) }, 409);
      }
      if (!Number.isSafeInteger(+seen) || +seen !== live) {
        return json({ error: 'stay-conflict', updatedAt: live, booking: view(old) }, 409);
      }
    }

    const type = hotel.types.find((x) => x.id === typeId && x.maxGuests >= partySize);
    if (!type) return json({ error: 'room-type-not-found' }, 409);
    if (old && !canTransition(old.status, status)) {
      return json({ error: 'invalid-status-transition', from: old.status, to: status }, 409);
    }
    // A linked room is a new independently cancellable reservation, not an
    // update to the original room. The root is resolved in this tenant only.
    let dossierId = str(b.dossierId, 64) || old?.hotel?.dossierId || old?.id || '';
    if (!old && b.linkedStayId) {
      let linked;
      try {
        linked = hasResTable ? hydrateReservation(await env.DB.prepare('SELECT * FROM hotel_reservations WHERE merchant = ? AND id = ?').bind(merchant, str(b.linkedStayId, 64)).first()) : doc.bookings.find(x => x.id === b.linkedStayId);
      } catch (_) { return json({ error: 'service-unavailable' }, 503); }
      if (!linked?.hotel) return json({ error: 'linked-stay-not-found' }, 404);
      dossierId = linked.hotel.dossierId || linked.id;
    }
    if (externalRef) {
      if (hasResTable) {
        try {
          const dupRow = await env.DB.prepare(
            "SELECT id FROM hotel_reservations WHERE merchant = ? AND channel = ? AND external_ref = ? AND id != ? LIMIT 1"
          ).bind(merchant, channel, externalRef, existingId || '').first();
          if (dupRow) return json({ error: 'duplicate-reference' }, 409);
        } catch (_) {
          return json({ error: 'service-unavailable' }, 503);
        }
      } else if (doc.bookings.some((x) => x.id !== existingId && x.hotel?.channel === channel && x.hotel?.externalRef === externalRef)) {
        return json({ error: 'duplicate-reference' }, 409);
      }
    }

    let room = null;
    // An asked room still held by an overdue in-house guest: say who, not just « taken ».
    if (askedRoom && (!old || old.resourceId !== askedRoom || old.startAt !== startAt || old.endAt !== endAt)) {
      let overdue = null;
      try { overdue = await overdueInRoom(env, merchant, doc, askedRoom, startAt, endAt, existingId, hasResTable, zone); }
      catch (_) { return json({ error: 'service-unavailable' }, 503); }
      if (overdue) return overdueAnswer(askedRoom, overdue);
    }
    if (hasResTable) {
      if (askedRoom) {
        const candidate = hotel.rooms.find((r) => r.id === askedRoom && r.typeId === typeId && currentRoomFree(hotel, r, startAt, endAt, zone) && roomFree(doc, hotel, r, startAt, endAt, existingId, zone));
        if (!candidate) return json({ error: 'room-unavailable' }, 409);
        let isFree = false;
        try {
          isFree = await d1RoomFree(env, merchant, askedRoom, startAt, endAt, existingId);
        } catch (_) {
          return json({ error: 'service-unavailable' }, 503);
        }
        if (!isFree) return json({ error: 'room-unavailable' }, 409);
        room = candidate;
      } else {
        let busyRooms = new Set();
        try {
          busyRooms = await d1BusyRoomsForType(env, merchant, typeId, startAt, endAt, existingId, zone);
        } catch (_) {
          return json({ error: 'service-unavailable' }, 503);
        }
        const candidates = hotel.rooms.filter((r) => r.typeId === typeId && !busyRooms.has(r.id) && currentRoomFree(hotel, r, startAt, endAt, zone) && roomFree(doc, hotel, r, startAt, endAt, existingId, zone));
        if (!candidates.length) return json({ error: 'room-unavailable' }, 409);
        // N30b · a clean room before one still waiting for housekeeping.
        room = candidates.find((r) => !r.dirty) || candidates[0];
      }
    } else {
      const candidates = hotel.rooms.filter((r) => r.typeId === typeId && (!askedRoom || r.id === askedRoom) && roomFree(doc, hotel, r, startAt, endAt, existingId, zone));
      if (!candidates.length) return json({ error: 'room-unavailable' }, 409);
      room = candidates.find((r) => !r.dirty) || candidates[0];
    }


    // A saved stay owns its price. Editing identity, status, dates or the room
    // within the same category must not reprice it after a catalogue change.
    // An explicit category change still takes that category's current rate.
    const sameType = old && old.serviceId === type.id;
    let rate = sameType ? old.hotel.rate : (type.rate == null ? hotel.baseRate : type.rate);
    let total = sameType && nights === old.hotel.nights
      ? old.hotel.total
      : (rate == null ? 0 : Math.round(rate * nights * 100) / 100);
    if (dayUse) {
      if ((await entitledMerchant(request, env, merchant)) !== merchant) return json({ error: 'commercial-forbidden' }, 403);
      const cents = b.dayUseAmountCents === undefined && old ? Math.round(old.hotel.total * 100) : b.dayUseAmountCents;
      if (!Number.isSafeInteger(cents) || cents < 0 || cents > 100000000) return json({ error: 'day-use-price-required' }, 400);
      if (old && ['completed','cancelled','no_show'].includes(old.status) && (cents !== Math.round(old.hotel.total * 100) || startAt !== old.startAt || endAt !== old.endAt)) return json({ error: 'closed-commercial' }, 409);
      total = cents / 100; rate = total;
    }
    let commercial = commercialSnapshot(old?.commercial);
    const spec = b?.commercial;
    if (dayUse && (spec?.quoted || commercial?.quoted)) return json({ error: 'day-use-contract-unsupported' }, 409);
    const changedStay = old && (old.serviceId !== typeId || old.hotel.checkIn !== checkIn || old.hotel.checkOut !== checkOut || old.partySize !== partySize);
    if (commercial?.quoted && changedStay && (!spec || !b.acceptQuote)) return json({ error: 'quote-required' }, 409);
    // Pricing inputs vs pricing material (defects 1+3): a stay that already
    // owns accepted pricing keeps it — with its total — unless the caller
    // brings fresh material (a validated direct snapshot or a freshly
    // accepted contract quote). Resending nothing must never count as a
    // pricing change, otherwise no priced stay could ever be edited.
    // Effective previous terms (defect 1 fix): an empty booker nulls the
    // stored commercial block, so the old board/account must also be read
    // from the accepted pricing snapshot — otherwise every meal-plan edit
    // reads as a board change against a room_only default.
    const oldBoardRaw = commercial?.board || (old && old.pricing && old.pricing.board) || 'room_only';
    const oldBoard = BOARDS.includes(oldBoardRaw) ? oldBoardRaw : 'room_only';
    const oldAccount = commercial?.accountId || '';
    const oldQuoted = !!commercial?.quoted;
    // Fresh pricing material, independent of commercial: either a direct
    // snapshot or a freshly accepted contract quote. Anything else is "no
    // material" and may only ride along on an untouched priced stay.
    const direct = (b && b.directPricing && typeof b.directPricing === 'object') ? b.directPricing : null;
    // Effective newly asserted terms (omitted-field bypass fix): a request
    // that carries no commercial block asserts nothing, so its new terms
    // equal the old ones — except a standalone direct snapshot, which
    // carries its own board and must be validated on its own merits.
    const newAccount = spec !== undefined ? str(spec?.accountId, 80) : oldAccount;
    const newBoard = spec !== undefined
      ? (BOARDS.includes(spec?.board) ? spec.board : 'room_only')
      : (direct ? String(direct.board || '') : oldBoard);
    const newQuoted = spec !== undefined ? (spec?.quoted === true) : oldQuoted;
    const pricingInputsChanged = changedStay
      || newAccount !== oldAccount
      || newBoard !== oldBoard
      || newQuoted !== oldQuoted;
    // A priced stay keeps its snapshot (and its total) only while every
    // price-affecting input is untouched; otherwise the caller must bring
    // fresh, validated material. Without a commercial block the new terms
    // equal the old ones, so any stay change is a price-affecting change —
    // enforce before any write (spec-carrying requests keep their existing
    // in-block guard and its ordering further below).
    if (spec === undefined && old && old.pricing && pricingInputsChanged && !direct) {
      return json({ error: 'reprice-required' }, 409);
    }
    let pricing = (old && old.pricing && typeof old.pricing === 'object') ? old.pricing : null;
    let standaloneDirect = false;
    if (spec === undefined && direct) {
      if (old && ['completed', 'cancelled', 'no_show'].includes(old.status)) return json({ error: 'closed-commercial' }, 409);
      if (commercial?.accountId) return json({ error: 'mixed-pricing' }, 409);
      try {
        pricing = priceDirectStay({ type, hotel, nights, partySize, checkIn, board: newBoard, direct, actor, now });
      } catch (e) { return json({ error: e?.code || 'commercial-invalid' }, e?.code ? 409 : 503); }
      standaloneDirect = true;
    }
    if (spec !== undefined) {
      if ((await entitledMerchant(request, env, merchant)) !== merchant) return json({ error: 'commercial-forbidden' }, 403);
      const accountId = str(spec?.accountId, 80), board = BOARDS.includes(spec?.board) ? spec.board : 'room_only';
      const quoted = spec?.quoted === true;
      if (accountId && direct) return json({ error: 'mixed-pricing' }, 409);
      const directChanged = direct ? directKey(direct) !== directKey(old && old.pricing) : false;
      const changedPricing = pricingInputsChanged || directChanged;
      if (old && ['completed', 'cancelled', 'no_show'].includes(old.status) && (b.acceptQuote || changedPricing || str(spec?.voucher, 100) !== (commercial?.voucher || '') || str(spec?.booker, 160) !== (commercial?.booker || ''))) return json({ error: 'closed-commercial' }, 409);
      if (old && old.pricing && pricingInputsChanged && !direct && !(quoted && b.acceptQuote === true)) {
        return json({ error: 'reprice-required' }, 409);
      }
      try {
        const directory = await readCommercial(env, merchant);
        const selected = accountId ? directory.accounts.find(a => a.id === accountId) : null;
        if (accountId && !selected) return json({ error: 'account-not-found' }, 409);
        if (accountId && selected.archived && accountId !== commercial?.accountId) return json({ error: 'account-archived' }, 409);
        let accepted = commercial?.quote || null;
        if (quoted && (!commercial?.quoted || changedPricing || b.acceptQuote)) {
          if (old?.hotel?.feedId) return json({ error: 'feed-contract-unsupported' }, 409);
          if (b.acceptQuote !== true || b.quoteRevision !== directory.rev) return json({ error: 'quote-required' }, 409);
          accepted = quote(directory, { accountId, roomTypeId: typeId, checkIn, checkOut, occupancy: partySize, board });
          // HT can be simulated but not booked as TTC until hotel taxes are configured.
          if (accepted.taxBasis !== 'inclusive') return json({ error: 'tax-configuration-required' }, 409);
        }
        // New meal-plan stays (and any stay that moves its pricing inputs)
        // must arrive with explicit pricing; an untouched priced stay keeps
        // its snapshot without resending it (defects 1+3).
        if (!quoted && board !== 'room_only' && !direct && (!old || !old.pricing || pricingInputsChanged)) {
          return json({ error: 'direct-pricing-required' }, 409);
        }
        if (direct) {
          pricing = priceDirectStay({ type, hotel, nights, partySize, checkIn, board, direct, actor, now });
        }
        commercial = { accountId, billTo: accountId === commercial?.accountId ? commercial.billTo : selected,
          booker: str(spec?.booker, 160), voucher: str(spec?.voucher, 100), board, occupancy: partySize,
          quoted, acceptedAt: quoted && b.acceptQuote ? now : (commercial?.acceptedAt || 0), quote: quoted ? accepted : null };
        if (!quoted && old?.commercial?.quoted && !direct) {
          if (!b.acceptQuote) return json({ error: 'quote-required' }, 409);
          rate = type.rate == null ? hotel.baseRate : type.rate;
          total = Math.round((rate || 0) * nights * 100) / 100;
        }
        if (!commercial.accountId && !commercial.booker && !commercial.voucher && !commercial.quoted) commercial = null;
      } catch (e) { return json({ error: e?.code || 'commercial-unavailable' }, e?.code ? 409 : 503); }
    }
    // Exactly one source sets the payable total (defect 2): an accepted
    // contract quote wins outright and retires any direct snapshot; otherwise
    // the validated direct snapshot rules. Superseded snapshots move to
    // pricingHistory — history, never a competing active source.
    const contract = commercial && commercial.quoted && commercial.quote ? { terms: commercial, quote: commercial.quote } : null;
    const contractActive = !!contract;
    const directActive = !contractActive && !!(pricing && pricing.kind === 'direct');
    if (standaloneDirect && directActive && pricing) {
      // The validated snapshot is the terms now: carry its meal plan and
      // occupancy onto the stored commercial block so POST, GET, the editor
      // and later contact-only saves all read the same formula. Booker,
      // voucher and unrelated metadata are preserved; a block with nothing
      // but terms stays null so legacy reads keep falling back to the
      // snapshot. A live contract keeps winning and is never synced over.
      const synced = { accountId: '', billTo: (commercial && commercial.billTo) || null,
        booker: str(commercial && commercial.booker, 160), voucher: str(commercial && commercial.voucher, 100),
        board: pricing.board, occupancy: partySize, quoted: false,
        acceptedAt: (commercial && commercial.acceptedAt) || 0, quote: null };
      commercial = (!synced.booker && !synced.voucher) ? null : synced;
    }
    let pricingHistory = Array.isArray(old && old.pricingHistory) ? old.pricingHistory.slice(-9) : [];
    const prevSnap = (old && old.commercial && old.commercial.quoted && old.commercial.quote)
      ? { kind: 'contract', accountId: old.commercial.accountId || '', board: old.commercial.board || '', totalCents: old.commercial.quote.totalCents || 0, acceptedAt: old.commercial.acceptedAt || 0 }
      : (old && old.pricing && old.pricing.kind === 'direct' ? old.pricing : null);
    const nextSnap = contract
      ? { kind: 'contract', accountId: contract.terms.accountId || '', board: contract.terms.board || '', totalCents: contract.quote.totalCents || 0, acceptedAt: contract.terms.acceptedAt || 0 }
      : (directActive ? pricing : null);
    const snapMode = (s) => !s ? '' : (s.kind === 'contract' ? 'contract' : (s.agreed ? 'direct-agreed' : 'direct-configured'));
    const agreedMoved = !!(prevSnap && nextSnap && prevSnap.agreed && nextSnap.agreed
      && (prevSnap.amountCents !== nextSnap.amountCents || prevSnap.reason !== nextSnap.reason));
    if (prevSnap && nextSnap && (snapMode(prevSnap) !== snapMode(nextSnap) || agreedMoved)) {
      pricingHistory.push({ ...prevSnap, supersededAt: now });
    }
    if (contract) {
      total = contract.quote.totalCents / 100;
      rate = nights > 0 ? Math.round(total / nights * 100) / 100 : total;
      pricing = null;
    } else if (directActive) {
      total = pricing.totalCents / 100;
      rate = nights > 0 ? Math.round(total / nights * 100) / 100 : total;
    }
    const saveGuests = (Array.isArray(b?.guests) ? b.guests : (old?.guests || [])).slice(0, 20).map((g) => ({
      id: str(g?.id, 64) || ('gst_' + crypto.randomUUID().slice(0, 12)),
      name: str(g?.name, 100),
      sex: ['M', 'F'].includes(g?.sex) ? g.sex : '',
      nationality: str(g?.nationality, 64),
      birthDate: str(g?.birthDate, 10),
      residenceCountry: str(g?.residenceCountry, 64),
      minorsUnder18: num(g?.minorsUnder18, 0, 10, 0),
      idDocType: ['CNIE', 'passeport', 'carte_sejour', 'autre'].includes(g?.idDocType) ? g.idDocType : '',
      idDocNumber: str(g?.idDocNumber, 40),
    })).filter((g) => g.name || g.nationality || g.idDocNumber);
    const saveRoomSegments = (Array.isArray(b?.roomSegments) ? b.roomSegments : (old?.roomSegments || [])).slice(0, 20).map((rs) => ({
      roomId: str(rs?.roomId, 64),
      fromDate: str(rs?.fromDate, 10),
      toDate: str(rs?.toDate, 10),
    })).filter((rs) => rs.roomId && rs.fromDate && rs.toDate);
    const rec = {
      id: old?.id || 'bk-' + crypto.randomUUID(), code: old?.code || 'H-' + crypto.randomUUID().replace(/-/g, '').slice(0, 8).toUpperCase(),
      customer: { name, phone, email }, serviceId: type.id, resourceId: room.id, startAt, endAt, partySize, status,
      source: old?.source || (channel === 'direct' || channel === 'walkin' ? 'staff' : 'import'), note,
      manageToken: old?.manageToken || '', publicRef: old?.publicRef || clientRef,
      guests: saveGuests, commercial,
      ...(pricing && pricing.kind === 'direct' ? { pricing } : {}),
      ...(old?.checkout ? { checkout: old.checkout } : {}),
      ...(pricingHistory.length ? { pricingHistory } : (old && Array.isArray(old.pricingHistory) && old.pricingHistory.length ? { pricingHistory: old.pricingHistory.slice(-10) } : {})),
      roomSegments: saveRoomSegments,
      hotel: {
        dossierId, dayUse, arrivalTime, departureTime,
        ...(taxExempt ? { taxExempt } : {}),
        groupName: str(b?.groupName || b?.hotel?.groupName || old?.hotel?.groupName, 100),
        roomTypeName: type.name, checkIn, checkOut, nights,
        rate: rate == null ? 0 : rate, total,
        channel, externalRef: externalRef || old?.hotel?.externalRef || '',
        feedId: old?.hotel?.feedId || '', syncedAt: old?.hotel?.syncedAt || 0,
        conflict: false,
        guestSegments: normalizeGuestSegments(b?.guestSegments, old?.hotel?.guestSegments, partySize, checkIn, checkOut),
        roomSegments: stayRoomSegments(old, room.id, checkIn, checkOut, now),
      },
      createdAt: old?.createdAt || now, updatedAt: now,
    };
    let balance;
    if (status === 'completed' && old?.status !== 'completed') {
      const gate = await checkoutGate({ request, env, merchant, actor, stay: rec, body: b, now, today: (() => { const d = dateParts(now, zone); return `${d.year}-${d.month}-${d.day}`; })(),
        endAtFor: (date, time) => zonedEpoch(date, time, zone), roomsData: rows.rooms?.data, ledger: hasResTable, approver: checkoutApprover });
      if (gate.response) return gate.response;
      rec.checkout = balance = gate.checkout;
    }
    rec.hotel.dossierId ||= rec.id;
    const index = old ? doc.bookings.findIndex((x) => x.id === old.id) : -1;
    if (index < 0) doc.bookings.push(rec); else doc.bookings[index] = rec;
    /* Le bornage ne s'applique QUE si hotel_reservations existe. Sans la table,
       le document est l'unique copie : l'élaguer détruirait pour de bon toute
       réservation confirmée au-delà de la fenêtre, et la chambre repartirait
       à la vente. La disponibilité retombe déjà sur le document dans ce cas. */
    if (hasResTable) pruneReservationsDoc(doc, now);
    try {
      const next = await writeReservationWithEvents(env, { merchant, doc, rev, now, actor, balanceGuard: /** @type {any} */ (balance)?.guard, events: [{ previous: old, current: rec, action: old ? 'update' : 'create' }] });
      if (next) { await poke(env, merchant, 'reservations'); return json({ ok: true, rev: next, booking: view(rec) }); }
    } catch (_) { return json({ error: 'write-failed' }, 503); }
  }
  return json({ error: 'write-conflict' }, 409);
}
