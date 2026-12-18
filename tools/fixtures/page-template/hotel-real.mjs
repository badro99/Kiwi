/* Invented books of a real (not demo) hotel, for the page template checker: twelve rooms on two floors, stays at every
 * stage, two connected calendars, and the performance the server would compute from those stays. Every name is made up. */
import { hotelPerformance, performanceWindow, occupancyForecast, roomInventory } from '../../../functions/api/hotel/_performance.js';

const ZONE = 'Africa/Casablanca';
const ymd = (d) => new Intl.DateTimeFormat('en-CA', { timeZone: ZONE, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
const today = ymd(new Date());
const add = (d, n) => new Date(Date.parse(d + 'T12:00:00Z') + n * 86400000).toISOString().slice(0, 10);
const epoch = (d, h = 12) => Date.parse(d + 'T' + String(h).padStart(2, '0') + ':00:00Z');
const SLUG = 'tpl-hotel', VENUE = 'v-tpl-hotel';

const types = [
  { id: 'type:double', name: 'Chambre double', rate: 620, maxGuests: 2, beds: '1 grand lit', public: true, updatedAt: 1000 },
  { id: 'type:familiale', name: 'Chambre familiale avec terrasse sur le patio', rate: 890, maxGuests: 4, beds: '2 lits doubles', public: true, updatedAt: 1001 },
  { id: 'type:suite', name: 'Suite Riad', rate: 1450, maxGuests: 3, beds: '1 grand lit + canapé', public: true, updatedAt: 1002 },
];
const floors = [{ id: 'f0', name: 'Rez-de-chaussée · patio', order: 0, updatedAt: 1000 }, { id: 'f1', name: '1er étage', order: 1, updatedAt: 1001 }];
const rooms = Array.from({ length: 12 }, (_, i) => {
  const n = i + 1, t = n <= 6 ? types[0] : n <= 10 ? types[1] : types[2];
  return { id: 'room:' + n, n, typeId: t.id, typeName: t.name, floorId: n <= 5 ? 'f0' : 'f1', floor: n <= 5 ? floors[0].name : floors[1].name, rate: null, status: 'libre', hk: 'clean', guest: null, meta: 'Libre · propre', updatedAt: 1000 + n, view: null, characteristics: [] };
});
const set = (n, o) => Object.assign(rooms[n - 1], o);
set(3, { status: 'occ', guest: 'Omar Benali', meta: 'Booking · 4 nuits' }); set(5, { status: 'occ', guest: 'Hind Lahlou', meta: 'Direct · 2 nuits' });
set(8, { status: 'occ', guest: 'Famille Rousseau', meta: 'Booking · 5 nuits' }); set(9, { status: 'depart', guest: 'Karim Bennis', meta: 'Départ aujourd’hui', hk: 'dirty' });
set(2, { hk: 'dirty', meta: 'À nettoyer' }); set(7, { status: 'hs', meta: 'Fuite salle de bain', hk: 'dirty' }); set(11, { hk: 'encours', meta: 'Ménage en cours' });
const lines = (...l) => l.map(([t, label, amt, src]) => ({ t, label, qty: '', amt, src }));
const folios = {
  4: { room: 4, guest: 'Yassine Oubella', src: 'walkin', pax: 2, nights: 2, stayId: null, updatedAt: Date.now() - 3600000, lines: lines(['hier 15h04', 'Nuit 1 · Chambre double', 620, 'room'], ['hier 21h12', 'Dîner · tajine poulet ×2, thé ×2', 415, 'resto'], ['auto', 'Taxe de séjour · 2 pers × 1 nuit', 50, 'taxe']) },
};
const doc = { v: 4, rooms, roomTypes: types, floors, views: [], customCharacteristics: [], folios, roomAudits: [], baseRate: 620, updatedAt: 2000 };

const stay = (id, room, name, code, status, inD, outD, o = {}) => {
  const t = types.find((x) => x.id === rooms[room - 1].typeId), nights = Math.max(1, Math.round((Date.parse(outD) - Date.parse(inD)) / 86400000)), rate = o.rate ?? t.rate;
  return { id, code, serviceId: t.id, resourceId: 'room:' + room, startAt: epoch(inD, 15), endAt: epoch(outD, 11), status, partySize: o.pax || 2,
    customer: { name, phone: o.phone || '+212 6 00 00 00 00', email: o.email || '' },
    hotel: { roomTypeName: t.name, checkIn: inD, checkOut: outD, rate, total: o.total ?? rate * nights, channel: o.channel || 'direct', externalRef: o.ref || '', arrivalTime: o.eta || '15:00', departureTime: '11:00' },
    createdAt: epoch(add(today, -9)), updatedAt: epoch(add(today, -1)) + (o.n || 0) };
};
const stays = [
  stay('s-1', 1, 'Madame Fatima-Zahra El Idrissi Ben Abdelkrim', 'H-0231', 'confirmed', today, add(today, 3), { channel: 'booking', ref: '4219-8840', pax: 2, eta: '16:30' }),
  stay('s-2', 6, 'Atelier de Voyage Tanger', 'H-0232', 'confirmed', today, add(today, 2), { channel: 'direct', pax: 4, total: 5200 }),
  stay('s-3', 10, 'Lucía Marín', 'H-0233', 'confirmed', today, add(today, 1), { channel: 'expedia', ref: 'EXP-77120', pax: 1, total: 0 }),
  stay('s-4', 3, 'Omar Benali', 'H-0220', 'checked_in', add(today, -2), add(today, 2), { channel: 'booking', ref: '3377-1209', total: 2480 }),
  stay('s-5', 5, 'Hind Lahlou', 'H-0224', 'checked_in', add(today, -1), add(today, 1), { channel: 'direct', total: 1240 }),
  stay('s-6', 8, 'Famille Rousseau', 'H-0218', 'checked_in', add(today, -3), add(today, 2), { channel: 'booking', ref: '5521-0034', pax: 4, total: 4450 }),
  stay('s-7', 9, 'Karim Bennis', 'H-0215', 'checked_in', add(today, -3), today, { channel: 'airbnb', total: 1860 }),
  stay('s-8', 12, 'Sofia Alami', 'H-0227', 'checked_in', add(today, -4), add(today, -1), { channel: 'direct', total: 5800 }),
  stay('s-9', 4, 'Youssef Tahiri', 'H-0240', 'confirmed', add(today, 2), add(today, 5), { channel: 'expedia', ref: 'EXP-77391', pax: 2 }),
  stay('s-10', 2, 'Anna Weber', 'H-0212', 'completed', add(today, -8), add(today, -5), { channel: 'airbnb' }),
  stay('s-11', 11, 'Mei Chen', 'H-0213', 'cancelled', add(today, 1), add(today, 4), { channel: 'booking', ref: '8801-2210' }),
];
const channels = [
  { id: 'ch-1', channel: 'booking', label: 'Booking.com · Chambre 1', roomId: 'room:1', status: 'active', lastSyncAt: Date.now() - 1800000, lastError: '' },
  { id: 'ch-2', channel: 'airbnb', label: 'Airbnb · Suite Riad', roomId: 'room:11', status: 'active', lastSyncAt: Date.now() - 7200000, lastError: 'lien refusé (403)' },
  { id: 'ch-3', channel: 'expedia', label: 'Expedia · Chambre 6', roomId: 'room:6', status: 'paused', lastSyncAt: 0, lastError: '' },
];
const sold = stays.filter((s) => ['confirmed', 'checked_in', 'completed'].includes(s.status)).map((s) => ({ id: s.id, check_in: s.hotel.checkIn, check_out: s.hotel.checkOut, status: s.status, total: s.hotel.total, raw_json: '{}' }));
const inventory = roomInventory(doc);
const perf = (r) => {
  const q = new URL(r.url()).searchParams, w = performanceWindow(q.get('from'), q.get('to'));
  const body = { ok: true, coverage: 'ledger', ...hotelPerformance(sold, w, inventory) };
  if (q.get('forecast') === '1') body.forecast = occupancyForecast(sold, inventory, w.from);
  return { body };
};

export const routes = {
  'GET /api/hotel/stays': { ok: true, stays, coverage: 'ledger' },
  'GET /api/hotel/channels': { ok: true, channels },
  /* Économat de l'hôtel : deux unités, une caisse, un rapport consolidé lisible. */
  'GET /api/store': { ok: true, rev: 2, data: { units: [
    { id: 'u-eco', name: 'Économat central', kind: 'economat', storeType: 'economat', locationId: 'loc-economat-central', active: true },
    { id: 'u-resto', name: 'Restaurant du patio', kind: 'outlet', storeType: 'restaurant', locationId: 'loc-restaurant-patio', active: true },
  ], terminalUnits: { 'term_patio_1': 'u-resto' } } },
  'GET /api/inventory/hotel-reports': { ok: true, report: { consolidated: { closingMilli: 184000, items: [{}, {}, {}, {}, {}, {}] }, units: [
    { locationId: 'loc-economat-central', items: [{}, {}, {}, {}], reconciliation: { balanced: true, closingMilli: 150000 } },
    { locationId: 'loc-restaurant-patio', items: [{}, {}], reconciliation: { balanced: true, closingMilli: 34000 } } ], physicalCounts: { observed: 3, applied: 2 } } },
  'GET /api/hotel/room-charges': { ok: true, shifts: [{ shiftId: 'sh-1', lastTs: Date.now() - 3600e3, chargeCount: 4, reversalCount: 0, netCents: 38000 }] },
  'GET /api/hotel/performance': perf,
  'GET /api/hotel/commercial': { ok: true, rev: 3, accounts: [{ id: 'acc-1', name: 'Atelier de Voyage Tanger', kind: 'agency', active: true }], contracts: [] },
};
export const storage = {
  kiwiCustomVenues: JSON.stringify([{ id: VENUE, name: 'Maison Témoin', fullDisplay: 'Maison Témoin', slug: SLUG, type: 'hotel', subtype: 'hotel', custom: true, status: 'En service', profileInfo: { rooms: 12 } }]),
  ['kiwi:hotel-rooms:v2:' + VENUE]: JSON.stringify(doc),
};
export const prepare = async (page) => {
  await page.evaluate((slug) => { if (window.KiwiStore) window.KiwiStore.slugFor = () => slug; }, SLUG);
  /* A receptionist reads the stays on the first screen of the day: open it once so the other pages find them loaded. */
  await page.evaluate(() => { const h = window.Kiwi.handlers['nav-reception']; if (h) h(); });
  await new Promise((r) => setTimeout(r, 1800));
};
