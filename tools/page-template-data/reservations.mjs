/* The bookings page filled: a published diary with tables and a spa room, bookings today and next days (one to confirm,
 * one large party that asks for a deposit, one without a phone), then the windows it opens (edit, settings, link). */
const fill = (page) => page.evaluate(() => {
  const R = window.KiwiReservations; if (!R) return 0;
  const b = R.businessDayBounds(Date.now()), H = 3600000, at = (h) => b.from + h * H, day = 24 * H;
  const doc = R.blank();
  doc.settings.published = true; doc.settings.updatedAt = Date.now();
  doc.services = [
    { id: 'svc-diner', name: 'Dîner', duration: 90, price: 0, deposit: 100, capacity: 40, resourceIds: [], active: true },
    { id: 'svc-massage', name: 'Massage relaxant aux huiles essentielles', duration: 60, price: 450, deposit: 0, capacity: 2, resourceIds: [], active: true },
  ];
  doc.resources = [
    { id: 'res-t1', name: 'Table 1', kind: 'table', capacity: 4, active: true },
    { id: 'res-t9', name: 'Grande table terrasse', kind: 'table', capacity: 12, active: true },
    { id: 'res-room', name: 'Cabine Atlas', kind: 'room', capacity: 1, active: true },
  ];
  const bk = (i, name, phone, svc, res, h, dur, size, status, source) => ({ id: 'bk-demo-' + i, customer: { name, phone, email: phone ? '' : 'client@example.com' }, serviceId: svc, resourceId: res, startAt: at(h), endAt: at(h) + dur * 60000, partySize: size, status, source, note: '' });
  const v = (window.KiwiVenue && window.KiwiVenue.getCurrentVenueData && window.KiwiVenue.getCurrentVenueData()) || {};
  const hotel = /hotel|riad/.test(String(v.trade || v.type || '').toLowerCase());
  const stay = (i, name, room, nights, total, status, startH) => ({ ...bk(i, name, '0600000000'.slice(0, 9 - i) + '12' + i, 'svc-room', 'res-room1', startH, nights * 24 * 60, 2, status, 'staff'), hotel: { roomTypeName: room, checkIn: new Date(at(startH)).toISOString().slice(0, 10), checkOut: new Date(at(startH) + nights * day).toISOString().slice(0, 10), nights, rate: total / nights, total, channel: 'direct' } });
  doc.bookings = hotel ? (doc.services.push({ id: 'svc-room', name: 'Nuitée', duration: 1440, price: 900, deposit: 0, capacity: 1, resourceIds: [], active: true }), doc.resources.push({ id: 'res-room1', name: 'Chambre 12', kind: 'room', capacity: 2, active: true }), [
    stay(1, 'Salma Bennani', 'Chambre double vue jardin', 3, 2700, 'confirmed', 14),
    stay(2, 'Youssef El Amrani', 'Suite junior', 1, 1500, 'requested', 16),
    stay(3, 'Fatima Zahra El Idrissi Ben Abdelkader', 'Chambre familiale', 5, 4800, 'checked_in', 12),
  ].map((b) => ({ ...b, id: b.id }))) : [
    bk(1, 'Salma Bennani', '0612345678', 'svc-diner', 'res-t1', 20, 90, 2, 'requested', 'public'),
    bk(2, 'Fatima Zahra El Idrissi Ben Abdelkader', '0661203344', 'svc-diner', 'res-t9', 21, 90, 10, 'confirmed', 'staff'),
    bk(3, 'Youssef El Amrani', '', 'svc-massage', 'res-room', 15, 60, 1, 'checked_in', 'staff'),
    bk(4, 'Rania Cherkaoui', '0522334455', 'svc-diner', 'res-t1', 24 + 20, 90, 4, 'confirmed', 'public'),
    bk(5, 'Hamza Ouazzani', '0678901234', 'svc-massage', 'res-room', 48 + 11, 60, 1, 'requested', 'public'),
  ];
  if (hotel) Object.defineProperty(window, 'KiwiHotelRooms', { configurable: true, writable: true, value: { current: () => ({ rooms: [{ id: 'r1', name: '12' }, { id: 'r2', name: '14' }, { id: 'r3', name: '21' }], roomTypes: [{ id: 't1', name: 'Chambre double', rate: 900, public: true }], baseRate: 900 }), tonight: () => ({ known: true, total: 3, sold: 2 }) } });
  R.set(doc, R.blank()); R.render();
  return doc.bookings.length;
});
const closeThen = (go) => async (page) => { await page.keyboard.press('Escape'); await new Promise((ok) => setTimeout(ok, 350)); await page.evaluate(go); };
export default {
  stores: ['cafe', 'spa', 'boutique', 'newhotel'],
  prepare: fill,
  steps: [
    closeThen(() => document.querySelector('[data-kr-edit]').click()),
    closeThen(() => document.querySelector('[data-kr-setup]').click()),
    closeThen(() => document.querySelector('[data-kr-share]').click()),
  ],
};
