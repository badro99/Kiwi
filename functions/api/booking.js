import { serviceCapacityAvailable } from './_booking-capacity.js';
import { capBookings, BOOKING_CAP } from './_booking-cap.js';
import { BOOKING_ACTIVE as ACTIVE, bookingOverlaps as overlaps, bookingResourceFree as free, bookingResourceCandidates as candidates, bookingConcurrent } from './_rules-booking.js';
import { DateTimeFormat } from './_cached-clock.js';
import { merchantZone } from './_business-day.js';
import { bookingEpoch, openingSlots, calendarDate } from './_booking-clock.js';
import { bookingMail, mailLang } from './_booking-mail.js';
// Public Kiwi booking surface. It exposes availability, never another client's details.
import { json, limitCheck, limitFail, limitClear, sendMail } from '../auth/_lib.js';
import { storeSubscriptionPending } from './_private.js';
import { poke } from './_live.js';
import { sourceIdentity } from './_booking-source.js';
import { normalizePhone, phoneKey } from './_phone.js';
import { currentRoomSegment, normalizeGuestSegments, readGuestSegments, readRoomSegments, writeReservationWithEvents, hotelReservationsTableExists, findStayByKey } from './hotel/_stay-events.js';
import { pruneReservationsDoc } from './hotel/stays.js';
import { commercialSnapshot } from './hotel/_commercial.js';
import { stayOptions } from './hotel/_stay-options.js';

const ID = /^[a-z0-9][a-z0-9-]{2,63}$/;
const REF = /^[A-Za-z0-9_-]{8,80}$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const HHMM = /^([01]\d|2[0-3]):([0-5]\d)$/;
const TZ = 'Africa/Casablanca';
const str = (v, n) => String(v == null ? '' : v).trim().slice(0, n);
/* UNE ADRESSE QUI NE PEUT PAS RECEVOIR N'EST PAS UN CONTACT.
 * `str(email,160)` acceptait « marie.dupont » ou « marie@gmail » : la
 * réservation était enregistrée, l'établissement n'avait aucun moyen de
 * joindre la cliente, et personne ne le découvrait avant le jour J. Le test
 * reste volontairement large — il refuse ce qui ne peut PAS être délivré, pas
 * ce qui est inhabituel — et une adresse absente reste permise tant qu'un
 * téléphone est donné. */
const EMAIL = /^[^\s@,;:<>()[\]\\"]+@[A-Za-z0-9]([A-Za-z0-9-]*[A-Za-z0-9])?(\.[A-Za-z0-9]([A-Za-z0-9-]*[A-Za-z0-9])?)*\.[A-Za-z]{2,24}$/;
function normalizeEmail(value) {
  const s = str(value, 160).toLowerCase();
  if (!s) return '';
  return EMAIL.test(s) ? s : '';
}
const TOKEN = /^[a-f0-9]{16,80}$/;
const num = (v, min, max, fallback) => Number.isFinite(+v) ? Math.max(min, Math.min(max, +v)) : fallback;

/** Reservations document; rows stay loose (any) because safeDoc() rebuilds each one field by field.
 * @returns {{ v: number, settings: Record<string, any>, services: any[], resources: any[], blocked: any[], bookings: any[], [k: string]: any }} */
function blank() {
  return { v: 1, settings: { published: false, confirmation: 'instant', minNoticeMinutes: 60, windowDays: 60, cancellationHours: 12, slotStep: 15, staffingEnabled: false, tablesPerStaff: 4 }, services: [], resources: [], blocked: [], bookings: [] };
}
function safeDoc(raw) {
  let d = raw;
  if (typeof d === 'string') { try { d = JSON.parse(d); } catch (_) { d = null; } }
  if (!d || typeof d !== 'object') return blank();
  const out = blank(), s = d.settings || {};
  if (d.fieldEdits && typeof d.fieldEdits === 'object') out.fieldEdits = d.fieldEdits;
  out.settings = { published: !!s.published, confirmation: s.confirmation === 'request' ? 'request' : 'instant', minNoticeMinutes: num(s.minNoticeMinutes, 0, 10080, 60), windowDays: num(s.windowDays, 1, 365, 60), cancellationHours: num(s.cancellationHours, 0, 720, 12), slotStep: [5,10,15,20,30,60].includes(+s.slotStep) ? +s.slotStep : 15, staffingEnabled: !!s.staffingEnabled, tablesPerStaff: num(s.tablesPerStaff, 1, 12, 4), largePartyThreshold: s.largePartyThreshold === '' ? '' : num(s.largePartyThreshold == null ? 8 : s.largePartyThreshold, 1, 999, 8), updatedAt: +s.updatedAt || 0 };
  out.services = (Array.isArray(d.services) ? d.services : []).map((x) => ({ id: str(x?.id, 64), name: str(x?.name, 100), duration: num(x?.duration, 5, 1440, 30), price: num(x?.price, 0, 1000000, 0), deposit: num(x?.deposit, 0, 1000000, 0), capacity: num(x?.capacity, 1, 999, 1), resourceIds: (Array.isArray(x?.resourceIds) ? x.resourceIds : []).map((z) => str(z, 64)).filter(Boolean), active: x?.active !== false, updatedAt: +x?.updatedAt || 0 })).filter((x) => x.id && x.name);
  out.services.forEach(x => { x.price = Math.round(x.price * 100) / 100; x.deposit = Math.min(x.price, Math.round(x.deposit * 100) / 100); });
  out.resources = (Array.isArray(d.resources) ? d.resources : []).map((x) => ({ id: str(x?.id, 64), name: str(x?.name, 100), kind: ['person','room','table'].includes(x?.kind) ? x.kind : 'person', capacity: num(x?.capacity, 1, 999, 1), active: x?.active !== false, week: x?.week && typeof x.week === 'object' ? x.week : null, updatedAt: +x?.updatedAt || 0 })).filter((x) => x.id && x.name);
  out.blocked = (Array.isArray(d.blocked) ? d.blocked : []).filter((x, i, rows) => +x?.endAt > Date.now() || i >= rows.length - 500).map((x) => ({ id: str(x?.id, 64), resourceId: str(x?.resourceId, 64), startAt: +x?.startAt || 0, endAt: +x?.endAt || 0, reason: str(x?.reason, 120), updatedAt: +x?.updatedAt || 0 })).filter((x) => x.startAt && x.endAt > x.startAt);
  out.bookings = (Array.isArray(d.bookings) ? d.bookings : []).map((x) => ({ id: str(x?.id, 64), code: str(x?.code, 24), customer: { name: str(x?.customer?.name, 100), phone: str(x?.customer?.phone, 32), email: str(x?.customer?.email, 160) }, serviceId: str(x?.serviceId, 64), resourceId: str(x?.resourceId, 64), startAt: +x?.startAt || 0, endAt: +x?.endAt || 0, partySize: num(x?.partySize, 1, 999, 1), status: ['requested','confirmed','checked_in','completed','cancelled','no_show'].includes(x?.status) ? x.status : 'requested', source: ['public','staff','import'].includes(x?.source) ? x.source : 'staff', note: str(x?.note, 600), manageToken: str(x?.manageToken, 80), publicRef: str(x?.publicRef, 80), hotel: x?.hotel && typeof x.hotel === 'object' ? { roomTypeName:str(x.hotel.roomTypeName,100), checkIn:str(x.hotel.checkIn,10), checkOut:str(x.hotel.checkOut,10), nights:num(x.hotel.nights,1,365,1), rate:num(x.hotel.rate,0,1000000,0), total:num(x.hotel.total,0,100000000,0), channel:['direct','booking','airbnb','expedia','walkin','other'].includes(x.hotel.channel)?x.hotel.channel:(x.source==='public'?'direct':'other'), externalRef:str(x.hotel.externalRef,80), feedId:str(x.hotel.feedId,64), syncedAt:+x.hotel.syncedAt||0, conflict:!!x.hotel.conflict } : null, createdAt: +x?.createdAt || 0, updatedAt: +x?.updatedAt || 0 })).filter((x) => x.id && x.customer.name && x.serviceId && x.startAt && x.endAt > x.startAt);
  const originals = new Map((Array.isArray(d.bookings) ? d.bookings : []).map(x => [x?.id, x]));
  out.bookings.forEach(x => {
    const original = originals.get(x.id);
    x.deposit = original?.deposit && ['cash','terminal','transfer','other'].includes(original.deposit.method) ? {amountCents:num(original.deposit.amountCents,1,100000000,1),method:original.deposit.method,at:+original.deposit.at||0,by:str(original.deposit.by,100)} : null; x.confirmed = original?.confirmed === true;
    if (original?.depositExpectation) x.depositExpectation = { amountCents:num(original.depositExpectation.amountCents,0,100000000,0),status:'not-collected',policy:'arrange-with-venue' };
    x.commercial = commercialSnapshot(original?.commercial);
    if (original?.checkout) x.checkout = original.checkout;
    if (!x.hotel) return;
    Object.assign(x.hotel, stayOptions(original?.hotel));
    if (x.hotel.dayUse) x.hotel.nights = 0;
    // Public intake rewrites the shared document. Preserve bounded staff-only
    // identity/history fields, but never include them in the public response.
    x.guests = (Array.isArray(original?.guests) ? original.guests : []).slice(0, 20).map(g => ({
      id: str(g?.id, 64), name: str(g?.name, 100), sex: ['M', 'F'].includes(g?.sex) ? g.sex : '',
      nationality: str(g?.nationality, 64), birthDate: str(g?.birthDate, 10), residenceCountry: str(g?.residenceCountry, 64),
      minorsUnder18: num(g?.minorsUnder18, 0, 10, 0),
      idDocType: ['CNIE', 'passeport', 'carte_sejour', 'autre'].includes(g?.idDocType) ? g.idDocType : '',
      idDocNumber: str(g?.idDocNumber, 40),
    })).filter(g => g.name || g.nationality || g.idDocNumber);
    x.roomSegments = (Array.isArray(original?.roomSegments) ? original.roomSegments : []).slice(0, 20).map(r => ({
      roomId: str(r?.roomId, 64), fromDate: str(r?.fromDate, 10), toDate: str(r?.toDate, 10),
    })).filter(r => r.roomId && r.fromDate && r.toDate);
    x.hotel.guestSegments = readGuestSegments(original?.hotel?.guestSegments, x.hotel.checkIn, x.hotel.checkOut);
    x.hotel.roomSegments = readRoomSegments(original?.hotel?.roomSegments, x.hotel.checkIn, x.hotel.checkOut);
  });
  return out;
}
function dateParts(epoch, tz = TZ) {
  const parts = new DateTimeFormat('en-CA', { timeZone: tz, year:'numeric', month:'2-digit', day:'2-digit', hour:'2-digit', minute:'2-digit', hourCycle:'h23', weekday:'short' }).formatToParts(new Date(epoch));
  const o = {}; parts.forEach((p) => { if (p.type !== 'literal') o[p.type] = p.value; }); return o;
}
function zonedEpoch(date, time, tz = TZ) {
  return bookingEpoch(date, time, tz);
}
function dayKey(date) { const d = new Date(date + 'T12:00:00Z'); return ['sun','mon','tue','wed','thu','fri','sat'][d.getUTCDay()]; }
function addDays(date, count) { const d = new Date(date + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + count); return d.toISOString().slice(0,10); }
function timeMin(v) { const m = HHMM.exec(String(v || '')); return m ? +m[1] * 60 + +m[2] : null; }
function publicHours(raw) {
  let h = raw;
  if (typeof h === 'string') { try { h = JSON.parse(h); } catch (_) { h = null; } }
  return h && typeof h === 'object' ? h : { week: {}, exceptions: [] };
}
function periodsFor(date, resource, hours) {
  const source = resource?.week || hours.week || {}, key = dayKey(date);
  let periods = source[key]?.open === false ? [] : (Array.isArray(source[key]?.periods) ? source[key].periods : []);
  const exception = (hours.exceptions || []).filter((x) => x && x.from <= date && x.to >= date).sort((a,b) => String(b.from).localeCompare(String(a.from)))[0];
  if (!resource?.week && exception) periods = exception.kind === 'hours' ? (exception.periods || []) : [];
  return periods.map((p) => ({ from: str(p?.from, 5), to: str(p?.to, 5) })).filter((p) => HHMM.test(p.from) && HHMM.test(p.to));
}
/* The largest party this service can actually seat — the public page needs a
 * real number to draw its guest stepper. Reading it off the resources is the
 * only honest source: the seats live on the table, not on the service. */
function maxParty(doc, svc) {
  let top = 0;
  for (const r of candidates(doc, svc, '', 1)) if (r.capacity > top) top = r.capacity;
  return top || 1;
}
function safeTeam(raw) {
  let d = raw; if (typeof d === 'string') { try { d = JSON.parse(d); } catch (_) { d = null; } }
  return { members: Array.isArray(d?.members) ? d.members.slice(0,500) : [], shifts: d?.shifts && typeof d.shifts === 'object' ? d.shifts : {} };
}
function roleText(m) { return str([m?.role,m?.function,m?.department].filter(Boolean).join(' '),180).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase(); }
function floorMember(m) { return /serveur|server|waiter|service|salle|rang|maitre|barista|barman|accueil|host|manager|proprietaire|owner|staff|equipier/.test(roleText(m)); }
function teamCoverage(team, startAt, endAt, zone = TZ) {
  const p = dateParts(startAt,zone), day = `${p.year}-${p.month}-${p.day}`, days = [addDays(day,-1),day];
  const members = team?.members || [], shifts = team?.shifts || {}, here = (m, d) => !m?.lastDay || d <= m.lastDay; // un service prévu après son dernier jour ne compte plus
  const configuredToday = members.some((m) => here(m,day) && Object.prototype.hasOwnProperty.call(shifts[m?.id] || {},day));
  const active = members.filter(floorMember).filter((m) => days.some((d) => {
    const s=(shifts[m?.id]||{})[d]; if(!s||!here(m,d)||s.off||!HHMM.test(s.start)||!HHMM.test(s.end))return false;
    const a=zonedEpoch(d,s.start,zone),z=zonedEpoch((timeMin(s.end)??0)>(timeMin(s.start)??0)?d:addDays(d,1),s.end,zone); // HHMM vérifié : timeMin rend un nombre
    return a<=startAt&&z>=endAt;
  }));
  return { configured:configuredToday||active.length>0, count:active.length };
}
function staffAllows(doc, team, startAt, endAt, zone = TZ) {
  if(!doc.settings.staffingEnabled)return true;
  const coverage=teamCoverage(team,startAt,endAt,zone);if(!coverage.configured)return true;
  const concurrent=bookingConcurrent(doc,startAt,endAt);
  return coverage.count>0&&concurrent<coverage.count*doc.settings.tablesPerStaff;
}
function slotsFor(doc, svc, date, hours, asked, partySize = 1, team = safeTeam(null), zone = TZ) {
  partySize = num(partySize, 1, 999, 1);
  const step = doc.settings.slotStep, now = Date.now(), earliest = now + doc.settings.minNoticeMinutes * 60000;
  const last = now + doc.settings.windowDays * 86400000, out = new Map();
  for (const r of candidates(doc, svc, asked, partySize)) {
    for (const p of periodsFor(date, r, hours)) {
      for (const startAt of openingSlots(date, p.from, p.to, step, svc.duration, zone)) {
        const endAt = startAt + svc.duration * 60000;
        if (startAt < earliest || startAt > last || !free(doc, r.id, startAt, endAt) || !serviceCapacityAvailable(doc, svc, startAt, endAt) || !staffAllows(doc,team,startAt,endAt,zone)) continue;
        const old = out.get(startAt); if (!old) out.set(startAt, { startAt, endAt, resourceIds:[r.id] }); else if (!old.resourceIds.includes(r.id)) old.resourceIds.push(r.id);
      }
    }
  }
  return [...out.values()].sort((a,b) => a.startAt - b.startAt);
}
function safeHotel(raw) {
  let d = raw; if (typeof d === 'string') { try { d = JSON.parse(d); } catch (_) { d = null; } }
  d = d && typeof d === 'object' ? d : {};
  const safePhoto = (x) => { const url=str(typeof x==='string'?x:x?.url,240); return /^\/api\/media\/(?:media\/)?[a-z0-9][a-z0-9-]{2,63}\/(?:hotel-room\/)?[a-z0-9-]{6,80}\.(?:jpe?g|png|webp|gif|avif)$/i.test(url)?{url,alt:str(x?.alt,120)}:null; };
  const types = (Array.isArray(d.roomTypes) ? d.roomTypes : []).slice(0,200).map((x) => ({
    id:str(x?.id,64), name:str(x?.name,100), rate:x?.rate == null ? null : num(x.rate,0,1000000,null),
    description:str(x?.description,300), maxGuests:num(x?.maxGuests,1,12,2), beds:str(x?.beds,80),
    sizeM2:x?.sizeM2 == null ? null : num(x.sizeM2,1,999,null), view:str(x?.view,80),
    amenities:(Array.isArray(x?.amenities) ? x.amenities : []).slice(0,12).map((v)=>str(v,40)).filter(Boolean),
    photos:(Array.isArray(x?.photos)?x.photos:[]).slice(0,8).map(safePhoto).filter(Boolean),
    public:x?.public !== false,
  })).filter((x)=>x.id&&x.name);
  const typeIds = new Set(types.map((x)=>x.id));
  const rooms = (Array.isArray(d.rooms) ? d.rooms : []).slice(0,1000).map((x)=>({
    id:str(x?.id,64), n:num(x?.n,1,9999,0), typeId:str(x?.typeId,64), status:['libre','sale','hs','occ','depart','arrivee'].includes(x?.status)?x.status:'libre', updatedAt:+x?.updatedAt||0,
  })).filter((x)=>x.id&&x.n&&typeIds.has(x.typeId));
  // A closed bill says nothing about who is in the room tonight.
  const folios = (Array.isArray(d.folios) ? d.folios : []).filter((x)=>!x?.closedAt).slice(0,1000).map((x)=>({ room:num(x?.room,1,9999,0), nights:num(x?.nights,1,365,1), updatedAt:+x?.updatedAt||0 })).filter((x)=>x.room);
  return { baseRate:d.baseRate == null ? null : num(d.baseRate,0,1000000,null), types, rooms, folios };
}
function hotelTrade(meta) { return /hotel|riad/.test(str(meta?.type,60).toLowerCase()); }
function stayRange(checkIn, checkOut, settings, zone = TZ) {
  if (!calendarDate(checkIn) || !calendarDate(checkOut) || checkOut <= checkIn) return null;
  const nights = Math.round((Date.parse(checkOut+'T12:00:00Z')-Date.parse(checkIn+'T12:00:00Z'))/86400000);
  if (nights < 1 || nights > 365) return null;
  const startAt=zonedEpoch(checkIn,'15:00',zone), endAt=zonedEpoch(checkOut,'11:00',zone), now=Date.now();
  if (!startAt || !endAt || startAt < now + settings.minNoticeMinutes*60000 || startAt > now + settings.windowDays*86400000) return null;
  return { checkIn, checkOut, nights, startAt, endAt };
}
/* B26 · A checked-in guest past the departure date is still in the room until the
 * front desk checks them out: the room stays blocked for tonight and tomorrow night
 * (until 11:00 two days from today, store time), not sold as free. */
function overdueHold(now, zone = TZ) { const p=dateParts(now,zone); return zonedEpoch(addDays(`${p.year}-${p.month}-${p.day}`,2),'11:00',zone); }
async function d1BusyRoomsFor(env, merchant, stay, zone = TZ) {
  const now = Date.now();
  const stmt = env.DB.prepare(
    "SELECT DISTINCT room_id FROM hotel_reservations WHERE merchant = ? AND ((status IN ('requested','confirmed','checked_in') AND start_at < ? AND end_at > ?)"
    + " OR (status = 'checked_in' AND end_at <= ? AND start_at < ? AND ? > ?))"
  ).bind(merchant, stay.endAt, stay.startAt, now, stay.endAt, overdueHold(now, zone), stay.startAt);
  const busyRows = typeof stmt.all === 'function' ? await stmt.all() : (typeof stmt.rows === 'function' ? await stmt.rows() : null);
  return new Set((busyRows?.results || []).map((r) => r.room_id));
}
function overdueFree(doc, rid, startAt, endAt, zone = TZ) {
  const now = Date.now(), hold = overdueHold(now, zone);
  return !(doc.bookings || []).some((b) => b.resourceId === rid && b.status === 'checked_in' && b.endAt <= now && overlaps(startAt, endAt, b.startAt, hold));
}
function currentRoomFree(hotel, room, startAt, endAt, zone = TZ) {
  if (room.status === 'hs') return false;
  if (!['occ','depart','arrivee'].includes(room.status)) return true;
  /* Room.updatedAt is the check-in transition. A folio's updatedAt moves every
   * time restaurant, spa or minibar posts a charge, so using it here would
   * silently extend the stay and hide inventory after each room charge. */
  const folio=hotel.folios.find((x)=>x.room===room.n), stamp=room.updatedAt||folio?.updatedAt;
  const p=dateParts(stamp||Date.now(),zone), day=`${p.year}-${p.month}-${p.day}`, now=Date.now();
  let busyEnd=zonedEpoch(addDays(day,folio?.nights||1),'11:00',zone);
  if (room.status !== 'arrivee' && busyEnd <= now) busyEnd = overdueHold(now, zone);
  const busyStart=zonedEpoch(day,'15:00',zone);
  return !overlaps(startAt,endAt,busyStart,busyEnd);
}
/** @param {Set<unknown> | null} [d1BusyRooms] */
function hotelCategories(doc, hotel, stay, guests, onlyType='', d1BusyRooms = null, zone = TZ) {
  guests=num(guests,1,12,1);
  return hotel.types.filter((t)=>t.public&&t.maxGuests>=guests&&(!onlyType||t.id===onlyType)).map((t)=>{
    const rate=t.rate == null ? hotel.baseRate : t.rate;
    const rooms=hotel.rooms.filter((r)=>r.typeId===t.id&&currentRoomFree(hotel,r,stay.startAt,stay.endAt,zone)&&(!d1BusyRooms||!d1BusyRooms.has(r.id))&&free(doc,r.id,stay.startAt,stay.endAt)&&overdueFree(doc,r.id,stay.startAt,stay.endAt,zone));
    return { ...t, rate, total:rate == null ? null : Math.round(rate*100)*stay.nights/100, rooms };

  }).filter((t)=>t.rate != null);
}
function publicHotelCategory(x) { return { id:x.id,name:x.name,description:x.description,maxGuests:x.maxGuests,beds:x.beds,sizeM2:x.sizeM2,view:x.view,amenities:x.amenities,photos:x.photos,rate:x.rate,total:x.total,available:x.rooms.length }; }
/* ── LE LIEN QUI REND LA RÉSERVATION RETROUVABLE ───────────────────────────
 * Le jeton de gestion était frappé puis jeté : ni route serveur, ni lien pour
 * la cliente. Fermer l'onglet suffisait à rendre la réservation inatteignable
 * pour toujours — aucune consultation, aucune annulation. Le lien ci-dessous
 * est la seule chose qu'il faut conserver ; il est envoyé par e-mail quand une
 * adresse délivrable est donnée, et affiché à l'écran dans tous les cas. */
function manageUrl(request, merchant, token) {
  let origin = '';
  try { origin = new URL(request.url).origin; } catch (_) { origin = ''; }
  return origin + '/booking.html?merchant=' + encodeURIComponent(merchant) + '&manage=' + encodeURIComponent(token);
}
function publicBooking(rec) {
  return {
    id: rec.id, code: rec.code, status: rec.status, startAt: rec.startAt, endAt: rec.endAt,
    partySize: rec.partySize, note: rec.note,
    depositExpectation: rec.depositExpectation || null,
    customer: { name: rec.customer.name },
    hotel: rec.hotel ? {
      roomTypeName: rec.hotel.roomTypeName, checkIn: rec.hotel.checkIn,
      checkOut: rec.hotel.checkOut, nights: rec.hotel.nights, total: rec.hotel.total,
    } : null,
  };
}
/* Le délai d'annulation est celui que l'établissement a publié. Passé ce
   délai, la cliente n'annule plus seule : elle appelle. On le dit clairement
   plutôt que d'afficher un bouton qui échoue. */
function cancellableAt(rec, settings) {
  return rec.startAt - (num(settings.cancellationHours, 0, 720, 12) * 3600000);
}
/* Le lien de gestion n'est pas éternel. Trente jours après la fin de la
   réservation, son jeton ne lit ni ne modifie plus rien : la réponse est la
   même que pour un jeton inconnu, pour ne rien révéler. Une ancienne
   réservation reste dans les livres de l'établissement, pas derrière un lien
   d'e-mail transféré ou retrouvé des mois plus tard. Sans aucune heure connue
   on ne peut pas dater la fin : la règle ne s'applique pas. */
const MANAGE_TTL_MS = 30 * 86400000;
function manageExpired(rec, now = Date.now()) {
  const end = +rec?.endAt || +rec?.startAt || 0;
  return end > 0 && now > end + MANAGE_TTL_MS;
}
async function confirmationMail(env, request, merchant, meta, rec, lang, zone) {
  if (!rec.customer.email) return { ok: false, reason: 'no-recipient' };
  const mail = bookingMail({ lang, venue: str(meta?.name, 100), rec, zone, manageUrl: manageUrl(request, merchant, rec.manageToken) });
  return sendMail(env, { to: rec.customer.email, subject: mail.subject, text: mail.text }, 1500);
}

async function readRows(env, merchant) {
  const rows = await env.DB.batch([
    env.DB.prepare("SELECT data, rev FROM store_docs WHERE merchant = ? AND feature = 'reservations'").bind(merchant),
    env.DB.prepare("SELECT data FROM store_docs WHERE merchant = ? AND feature = 'hours'").bind(merchant),
    env.DB.prepare('SELECT name, type FROM merchant_config WHERE merchant = ?').bind(merchant),
    env.DB.prepare("SELECT data FROM store_docs WHERE merchant = ? AND feature = 'team'").bind(merchant),
    env.DB.prepare("SELECT data FROM store_docs WHERE merchant = ? AND feature = 'rooms'").bind(merchant),
  ]);
  const first = (r) => r?.results?.[0] || null;
  return { zone: await merchantZone(env, merchant), reservation: first(rows[0]), hours: publicHours(first(rows[1])?.data), merchant: first(rows[2]), team: safeTeam(first(rows[3])?.data), hotel:safeHotel(first(rows[4])?.data) };
}
/* Une boutique peut ouvrir la réservation en ligne sans avoir saisi un seul
   horaire : la page publique proposait alors quatorze jours, tous « Aucun
   créneau disponible ». On le dit une fois, à l'entrée. */
function hasBookableHours(hours, doc) {
  const anyWeek = (w) => !!w && typeof w === 'object' && Object.values(w).some((d) => d && d.open !== false && Array.isArray(d.periods) && d.periods.length);
  return anyWeek(hours?.week) || doc.resources.some((r) => r.active && anyWeek(r.week))
    || (hours?.exceptions || []).some((x) => x && x.kind === 'hours' && Array.isArray(x.periods) && x.periods.length);
}
function publicConfig(merchant, meta, doc, slots, hoursSet = true) {
  return { ok:true, merchant, tz:meta?.timezone || TZ, name:str(meta?.name,100), trade:str(meta?.type,60), hoursSet, settings:{ confirmation:doc.settings.confirmation, cancellationHours:doc.settings.cancellationHours, windowDays:doc.settings.windowDays }, services:doc.services.filter((x)=>x.active).map((x)=>({id:x.id,name:x.name,duration:x.duration,price:x.price,deposit:x.deposit,capacity:x.capacity,maxParty:maxParty(doc,x)})), slots:slots || [] };
}
export async function onRequestGet({ request, env }) {
  if (!env.DB) return json({ error:'not-configured' },503);
  const u = new URL(request.url), merchant = str(u.searchParams.get('merchant'),64).toLowerCase();
  if (!ID.test(merchant)) return json({ error:'merchant-required' },400);
  let rows; try { rows = await readRows(env, merchant); } catch (_) { return json({ error:'unavailable' },503); }
  const doc = safeDoc(rows.reservation?.data);
  /* Consultation par jeton. Elle précède le contrôle `published` : une
     réservation déjà prise reste consultable même si l'établissement a depuis
     fermé ses réservations en ligne — sinon fermer le formulaire effacerait
     l'accès de toutes les clientes déjà engagées. */
  const manage = str(u.searchParams.get('manage'), 80).toLowerCase();
  if (manage) {
    if (!TOKEN.test(manage)) return json({ error:'not-found' },404);
    let rec = doc.bookings.find((x) => x.manageToken && x.manageToken === manage);
    /* Au-delà de la fenêtre chaude le séjour n'est plus dans le document, il
       reste dans hotel_reservations : le lien reçu par e-mail doit le retrouver. */
    if (!rec) { try { rec = await findStayByKey(env, merchant, 'manageToken', manage); } catch (_) { return json({ error:'unavailable' },503); } }
    if (!rec || manageExpired(rec)) return json({ error:'not-found' },404);
    return json({
      ok:true, kind:'manage', merchant, tz:rows.zone, name:str(rows.merchant?.name,100), trade:str(rows.merchant?.type,60),
      booking:publicBooking(rec),
      cancellableUntil:cancellableAt(rec, doc.settings),
      cancellationHours:num(doc.settings.cancellationHours,0,720,12),
    },200,{ 'Cache-Control':'no-store' });
  }
  if (!rows.merchant || !doc.settings.published) return json({ error:'booking-closed' },404);
  if (hotelTrade(rows.merchant)) {
    const checkIn=str(u.searchParams.get('checkIn'),10), checkOut=str(u.searchParams.get('checkOut'),10), guests=num(u.searchParams.get('guests'),1,12,2);
    let stay=null,categories=[];
    if (checkIn||checkOut) {
      stay=stayRange(checkIn,checkOut,doc.settings,rows.zone);
      if(!stay)return json({error:'invalid-dates'},400);
      let d1BusyRooms = null;
      if (await hotelReservationsTableExists(env)) {
        try { d1BusyRooms = await d1BusyRoomsFor(env, merchant, stay, rows.zone); }
        catch (_) {
          return json({ error: 'service-unavailable' }, 503);
        }

      }
      categories=hotelCategories(doc,rows.hotel,stay,guests,'',d1BusyRooms,rows.zone).map(publicHotelCategory);
    }
    else categories=rows.hotel.types.filter((t)=>t.public&&t.maxGuests>=guests).map((t)=>publicHotelCategory({...t,rate:t.rate==null?rows.hotel.baseRate:t.rate,total:null,rooms:[]})).filter((t)=>t.rate!=null);
    return json({ok:true,kind:'hotel',merchant,tz:rows.zone,name:str(rows.merchant.name,100),trade:str(rows.merchant.type,60),settings:{confirmation:doc.settings.confirmation,cancellationHours:doc.settings.cancellationHours,windowDays:doc.settings.windowDays},hotel:{checkIn:stay?.checkIn||'',checkOut:stay?.checkOut||'',nights:stay?.nights||0,guests,categories}},200,{'Cache-Control':'no-store'});
  }

  const sid = str(u.searchParams.get('service'),64), date = str(u.searchParams.get('date'),10), rid = str(u.searchParams.get('resource'),64), partySize = num(u.searchParams.get('partySize'),1,999,1);
  let slots = [];
  if (sid && DATE.test(date)) { const svc = doc.services.find((x)=>x.id===sid && x.active); if (!svc) return json({ error:'service-not-found' },404); slots = slotsFor(doc,svc,date,rows.hours,rid,partySize,rows.team,rows.zone); }
  return json(publicConfig(merchant, {...rows.merchant, timezone:rows.zone}, doc, slots, hasBookableHours(rows.hours, doc)),200,{ 'Cache-Control':'no-store' });
}
/* Annulation par la cliente. Le jeton de gestion est le SEUL justificatif —
 * il n'est jamais renvoyé par une consultation, il n'est pas devinable, et il
 * ne donne accès qu'à cette réservation-là. On ne supprime rien : une
 * réservation annulée passe au statut `cancelled`, et l'établissement garde
 * l'historique. */
export async function onRequestDelete({ request, env }) {
  if (!env.DB) return json({ error:'not-configured' },503);
  const limited = await limitCheck(request,env,'booking'); if (limited) return limited;
  let b; try { b = await request.json(); } catch (_) { b = null; }
  const u = new URL(request.url);
  const merchant = str((b && b.merchant) || u.searchParams.get('merchant'),64).toLowerCase();
  const token = str((b && b.manageToken) || u.searchParams.get('manage'),80).toLowerCase();
  if (!ID.test(merchant) || !TOKEN.test(token)) { await limitFail(request,env,'booking'); return json({ error:'invalid' },400); }

  for (let attempt = 0; attempt < 4; attempt++) {
    let rows; try { rows = await readRows(env, merchant); } catch (_) { return json({ error:'unavailable' },503); }
    const doc = safeDoc(rows.reservation?.data), rev = +rows.reservation?.rev || 0;
    const index = doc.bookings.findIndex((x) => x.manageToken && x.manageToken === token);
    let rec = index >= 0 ? doc.bookings[index] : null;
    if (!rec) { try { rec = await findStayByKey(env, merchant, 'manageToken', token); } catch (_) { return json({ error:'unavailable' },503); } }
    if (!rec || manageExpired(rec)) { await limitFail(request,env,'booking'); return json({ error:'not-found' },404); }
    await limitClear(request,env,'booking');
    /* Déjà annulée : on répond ok. Une cliente qui reclique sur son lien après
       une coupure ne doit pas lire un message d'erreur pour un geste qui a
       réussi. */
    if (rec.status === 'cancelled') return json({ ok:true, status:'cancelled', already:true });
    if (!ACTIVE.has(rec.status)) return json({ error:'not-cancellable', status:rec.status },409);
    const deadline = cancellableAt(rec, doc.settings);
    if (Date.now() > deadline) {
      return json({ error:'cancellation-closed', cancellableUntil:deadline,
        cancellationHours:num(doc.settings.cancellationHours,0,720,12) },409);
    }
    const now = Date.now();
    const previous = JSON.parse(JSON.stringify(rec));
    rec.status = 'cancelled';
    rec.updatedAt = now;
    try {
      if (rec.hotel) {
        const next = await writeReservationWithEvents(env, { merchant, doc, rev, now,
          actor:{ id:'public-booking', role:'public' },
          events:[{ previous, current:rec, action:'cancel' }] });
        if (next) { await poke(env, merchant, 'reservations'); return json({ ok:true, status:'cancelled' }); }
      } else {
        /* Annuler ne refuse jamais : on retire du passé si le document dépasse, sinon on écrit tel quel. */
        const capped = capBookings(doc.bookings, now);
        if (!capped.full) doc.bookings = capped.bookings;
        const text = JSON.stringify(doc);
        const result = await env.DB.prepare(
          "UPDATE store_docs SET data = ?, rev = ?, updated_ts = ? WHERE merchant = ? AND feature = 'reservations' AND rev = ?"
        ).bind(text, rev + 1, now, merchant, rev).run();
        if ((result?.meta?.changes || 0) > 0) { await poke(env, merchant, 'reservations'); return json({ ok:true, status:'cancelled' }); }
      }
    } catch (_) { return json({ error:'write-failed' },503); }
  }
  return json({ error:'write-failed' },503);
}

/* « Retrouver ma réservation » (note 13, booking#2). La page ne garde que les
 * vingt derniers liens de ce navigateur ; une cliente qui a perdu le sien donne
 * son code de réservation et le téléphone ou l'e-mail de la réservation. Le lien
 * ne repart que si les deux concordent. Toute absence répond pareil (rien à
 * énumérer) et compte contre la limite de débit, comme un jeton inconnu. */
const BOOKING_CODE = /^[RH]-[0-9A-F]{8}$/;
async function recoverBooking(request, env, b) {
  /* Its own limiter, never cleared by a success: holding one real booking must
     not reset the count between guesses at someone else's. Misses also count
     against the code itself, so spreading guesses over many addresses does not
     help either, and against the route's shared limiter. */
  const ipLimited = await limitCheck(request, env, 'booking-recover'); if (ipLimited) return ipLimited;
  const merchant = str(b?.merchant, 64).toLowerCase();
  const code = str(b?.code, 24).toUpperCase().replace(/\s+/g, '');
  const contact = str(b?.contact, 160), key = phoneKey(contact), email = normalizeEmail(contact);
  const codeKey = ID.test(merchant) && BOOKING_CODE.test(code) ? merchant + '|' + code : '';
  if (codeKey) { const codeLimited = await limitCheck(request, env, 'booking-recover', codeKey); if (codeLimited) return codeLimited; }
  const miss = async () => {
    await limitFail(request, env, 'booking'); await limitFail(request, env, 'booking-recover');
    if (codeKey) await limitFail(request, env, 'booking-recover', codeKey);
    return json({ error:'not-found' }, 404);
  };
  if (!codeKey || (!key && !email)) return miss();
  let rows; try { rows = await readRows(env, merchant); } catch (_) { return json({ error:'unavailable' }, 503); }
  const doc = safeDoc(rows.reservation?.data);
  let rec = doc.bookings.find((x) => x && x.code === code) || null;
  if (!rec) { try { rec = await findStayByKey(env, merchant, 'code', code); } catch (_) { return json({ error:'unavailable' }, 503); } }
  if (!rec || !rec.manageToken || manageExpired(rec)) return miss();
  const c = rec.customer || {};
  const same = (key && c.phone && phoneKey(c.phone) === key) || (email && c.email && normalizeEmail(c.email) === email);
  if (!same) return miss();
  return json({ ok:true, code:rec.code, manageToken:rec.manageToken, manageUrl:manageUrl(request, merchant, rec.manageToken) });
}

/* Réservations publiques créées : au plus 10 par adresse et par quart d'heure
   (la fenêtre du limiteur), au plus 60 par boutique et par heure. */
const PUBLIC_CREATES_PER_WINDOW=10, PUBLIC_BOOKINGS_PER_HOUR=60;
export async function onRequestPost({ request, env }) {
  if (!env.DB) return json({ error:'not-configured' },503);
  const limited = await limitCheck(request,env,'booking'); if (limited) return limited;
  let b; try { b=await request.json(); } catch (_) { await limitFail(request,env,'booking'); return json({error:'bad-json'},400); }
  if (b && b.action === 'recover') return recoverBooking(request, env, b);
  const merchant=str(b?.merchant,64).toLowerCase(), ref=str(b?.ref,80), sid=str(b?.serviceId||b?.roomTypeId,64), asked=str(b?.resourceId,64), startAt=+b?.startAt||0;
  const name=str(b?.customer?.name,100), rawPhone=str(b?.customer?.phone,32), phone=normalizePhone(rawPhone);
  const rawEmail=str(b?.customer?.email,160), email=normalizeEmail(rawEmail), partySize=num(b?.partySize,1,999,1);
  if(!ID.test(merchant)||!REF.test(ref)||!name||(!rawPhone&&!rawEmail)||rawPhone&&!phone||!sid){await limitFail(request,env,'booking');return json({error:'invalid'},400);}
  /* Une adresse saisie mais indélivrable est refusée AVANT l'écriture : mieux
     vaut corriger une faute de frappe pendant que la cliente est encore devant
     l'écran que découvrir le jour de l'arrivée qu'elle est injoignable. */
  if(rawEmail&&!email){await limitFail(request,env,'booking');return json({error:'invalid-email'},400);}
  if(await storeSubscriptionPending(env,merchant))return json({error:'subscription-required'},402);
  /* La langue de la page de réservation (FR, EN, AR) : celle du courriel de confirmation. */
  const guestLang=mailLang(b?.lang,request.headers.get('Accept-Language'));
  for(let attempt=0;attempt<4;attempt++){
    let rows;try{rows=await readRows(env,merchant);}catch(_){return json({error:'unavailable'},503);}
    const doc=safeDoc(rows.reservation?.data), rev=+rows.reservation?.rev||0;
    if(!rows.merchant||!doc.settings.published)return json({error:'booking-closed'},409);
    let prior=doc.bookings.find((x)=>x.publicRef===ref);
    /* Une réservation d'hôtel prise à plus de 14 jours a quitté le document :
       sans cette seconde recherche, le nouvel essai d'une cliente (réseau
       coupé, double clic) ne retrouvait pas la première et réservait deux fois. */
    if(!prior&&hotelTrade(rows.merchant)){try{prior=await findStayByKey(env,merchant,'publicRef',ref);}catch(_){return json({error:'unavailable'},503);}}
    if(prior){
      /* A publicRef is client-chosen and is only an idempotency key, never
         proof of ownership. Do not disclose the booking or its management
         bearer token to a caller replaying somebody else's reference. The
         token is returned only with the original successful write. */
      const samePhone=!!phone&&!!prior.customer.phone&&phoneKey(phone)===phoneKey(prior.customer.phone);
      const sameEmail=!!email&&!!prior.customer.email&&email.toLowerCase()===String(prior.customer.email).toLowerCase();
      const sameVisit=prior.hotel
        ? prior.hotel.checkIn===str(b?.checkIn,10)&&prior.hotel.checkOut===str(b?.checkOut,10)
        : prior.startAt===startAt;
      if(name!==prior.customer.name||!(samePhone||sameEmail)||prior.serviceId!==sid
        ||prior.partySize!==partySize||!sameVisit)return json({error:'reference-conflict'},409);
      await limitClear(request,env,'booking');return json({ok:true,id:prior.id,code:prior.code,status:prior.status,
        startAt:prior.startAt,total:prior.hotel?.total,replayed:true});
    }
    const now=Date.now(), contactKey=(phoneKey(phone)||email).toLowerCase();
    const recentForContact=doc.bookings.filter((x)=>x.source==='public'&&x.createdAt>now-86400000&&((phone&&phoneKey(x.customer.phone)===contactKey)||String(x.customer.email||'').toLowerCase()===contactKey)).length;
    const activeFuture=doc.bookings.filter((x)=>ACTIVE.has(x.status)&&x.endAt>now).length;
    if(recentForContact>=5||activeFuture>=2000){await limitFail(request,env,'booking');return json({error:'booking-limit'},429);}
    /* Squatter : le plafond par contact se contourne en changeant de numéro, et
       chaque réservation réussie remet à zéro le seau d'échecs de l'adresse.
       Deux plafonds sur les créations réussies : par adresse (seau propre,
       jamais remis à zéro) et par boutique sur la dernière heure. */
    /* Seuil boutique : on ne refuse JAMAIS un vrai client (un acteur qui remplit
       puis annule bloquerait tout le monde). Au-delà du seuil de réservations
       publiques VIVANTES de la dernière heure, la demande est acceptée comme
       « requested » : le lieu la confirme lui-même, aucun créneau ne se
       confirme tout seul pendant une rafale. */
    const lastHourPublic=doc.bookings.filter((x)=>x.source==='public'&&ACTIVE.has(x.status)&&x.createdAt>now-3600000).length;
    const burst=lastHourPublic>=PUBLIC_BOOKINGS_PER_HOUR;
    const createId=sourceIdentity(request);
    const createBlocked=await limitCheck(request,env,'booking-new',createId);if(createBlocked)return createBlocked;
    if(hotelTrade(rows.merchant)){
      const stay=stayRange(str(b?.checkIn,10),str(b?.checkOut,10),doc.settings,rows.zone);if(!stay)return json({error:'invalid-dates'},400);
      let d1BusyRooms = null;
      if (await hotelReservationsTableExists(env)) {
        try { d1BusyRooms = await d1BusyRoomsFor(env, merchant, stay, rows.zone); }
        catch (_) {
          return json({ error: 'service-unavailable' }, 503);
        }

      }
      const categories=hotelCategories(doc,rows.hotel,stay,partySize,sid,d1BusyRooms,rows.zone),category=categories[0];
      if(!category||!category.rooms.length)return json({error:'room-unavailable'},409);
      /* The displayed quote is the guest's price agreement. A concurrent
         rate edit must send them back to review, not silently book at the new
         price. Older cached pages omit expectedTotal and remain compatible. */
      if(b?.expectedTotal!==undefined&&(!Number.isFinite(+b.expectedTotal)||+b.expectedTotal!==category.total))
        return json({error:'rate-changed',total:category.total},409);
      const room=category.rooms[0],code='H-'+crypto.randomUUID().replace(/-/g,'').slice(0,8).toUpperCase(),token=crypto.randomUUID().replace(/-/g,'');
      const rec={id:'bk-'+crypto.randomUUID(),code,customer:{name,phone,email},serviceId:category.id,resourceId:room.id,startAt:stay.startAt,endAt:stay.endAt,partySize,status:burst||doc.settings.confirmation==='request'?'requested':'confirmed',source:'public',note:str(b?.note,600),manageToken:token,publicRef:ref,hotel:{roomTypeName:category.name,checkIn:stay.checkIn,checkOut:stay.checkOut,nights:stay.nights,rate:category.rate,total:category.total,channel:'direct',externalRef:'',guestSegments:normalizeGuestSegments([],[],partySize,stay.checkIn,stay.checkOut),roomSegments:currentRoomSegment(room.id,stay.checkIn,stay.checkOut)},createdAt:now,updatedAt:now};
      doc.bookings.push(rec);
      /* Le bornage ne s'applique QUE si hotel_reservations existe. Sans la table,
         le document est l'unique copie : l'élaguer détruirait pour de bon toute
         réservation confirmée au-delà de la fenêtre, et la chambre repartirait
         à la vente. La disponibilité retombe déjà sur le document dans ce cas. */
      if (d1BusyRooms !== null) pruneReservationsDoc(doc, now);
      try{const next=await writeReservationWithEvents(env,{merchant,doc,rev,now,actor:{id:'public-booking',role:'public'},events:[{previous:null,current:rec,action:'create'}]});if(next){await poke(env,merchant,'reservations');await limitClear(request,env,'booking');await limitFail(request,env,'booking-new',createId,PUBLIC_CREATES_PER_WINDOW);
        /* L'envoi ne conditionne JAMAIS la réservation : elle est écrite, elle
           existe. On dit seulement si la confirmation est partie, pour que la
           page n'annonce pas un e-mail qui n'a jamais quitté le serveur. */
        const mail=await confirmationMail(env,request,merchant,rows.merchant,rec,guestLang,rows.zone);
        return json({ok:true,id:rec.id,code,status:rec.status,checkIn:stay.checkIn,checkOut:stay.checkOut,nights:stay.nights,total:category.total,manageToken:token,manageUrl:manageUrl(request,merchant,token),confirmationSent:!!(mail&&mail.ok)});}}catch(_){return json({error:'write-failed'},503);}
      continue;
    }

    if(!Number.isFinite(startAt)||startAt<=0)return json({error:'invalid'},400);
    // Refuser la borne avant Intl, qui lève sur les dates hors plage.
    if(startAt<now+doc.settings.minNoticeMinutes*60000||startAt>now+doc.settings.windowDays*86400000)return json({error:'slot-unavailable'},409);
    const svc=doc.services.find((x)=>x.id===sid&&x.active);if(!svc)return json({error:'service-not-found'},409);
    const endAt=startAt+svc.duration*60000, date=dateParts(startAt,rows.zone), ymd=`${date.year}-${date.month}-${date.day}`;
    // Le créneau après minuit appartient encore à l'ouverture de la veille.
    const validSlot=[ymd,addDays(ymd,-1)].flatMap(day=>slotsFor(doc,svc,day,rows.hours,asked,partySize,rows.team,rows.zone)).find((x)=>x.startAt===startAt);
    if(!validSlot)return json({error:'slot-unavailable'},409);
    const rid=asked&&validSlot.resourceIds.includes(asked)?asked:validSlot.resourceIds[0];
    const code='R-'+crypto.randomUUID().replace(/-/g,'').slice(0,8).toUpperCase(), token=crypto.randomUUID().replace(/-/g,'');
    const rec={depositExpectation:{amountCents:Math.round(svc.deposit*100),status:'not-collected',policy:'arrange-with-venue'},id:'bk-'+crypto.randomUUID(),code,customer:{name,phone,email},serviceId:sid,resourceId:rid,startAt,endAt,partySize,status:burst||doc.settings.confirmation==='request'?'requested':'confirmed',source:'public',note:str(b?.note,600),manageToken:token,publicRef:ref,createdAt:now,updatedAt:now};
    doc.bookings.push(rec);
    /* Plafond du document : les plus anciennes réservations PASSÉES partent d'abord ;
       s'il ne reste que des réservations à venir, la demande est refusée, jamais perdue. */
    const capped=capBookings(doc.bookings,now);
    if(capped.full)return json({error:'bookings-full',cap:BOOKING_CAP},409);
    doc.bookings=capped.bookings;
    const text=JSON.stringify(doc),next=rev+1;
    try{
      let result;
      if(rev){result=await env.DB.prepare("UPDATE store_docs SET data = ?, rev = ?, updated_ts = ? WHERE merchant = ? AND feature = 'reservations' AND rev = ?").bind(text,next,now,merchant,rev).run();}
      else{result=await env.DB.prepare("INSERT OR IGNORE INTO store_docs (merchant, feature, data, rev, updated_ts) VALUES (?, 'reservations', ?, 1, ?)").bind(merchant,text,now).run();}
      if((result?.meta?.changes||0)>0){await poke(env,merchant,'reservations');await limitClear(request,env,'booking');await limitFail(request,env,'booking-new',createId,PUBLIC_CREATES_PER_WINDOW);
        const mail=await confirmationMail(env,request,merchant,rows.merchant,rec,guestLang,rows.zone);
        return json({ok:true,id:rec.id,code,status:rec.status,startAt,manageToken:token,manageUrl:manageUrl(request,merchant,token),confirmationSent:!!(mail&&mail.ok)});}
    }catch(_){return json({error:'write-failed'},503);}
  }
  // Each attempt re-checked the slot, so it is still free: only the write lost its races. Same ref retries safely.
  return json({error:'busy',retryable:true},503);
}
