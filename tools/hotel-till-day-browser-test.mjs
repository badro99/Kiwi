#!/usr/bin/env node
/* La caisse de l'hôtel, un jour où quelqu'un arrive (jouée le 28 décembre 2026).
 *
 *   node tools/hotel-till-day-browser-test.mjs
 *
 * Dès qu'un client était attendu, « Check-in » ne faisait rien et la page Chambres restait vide : le tableau ne
 * disait pas à la caisse d'où venait la réservation, et la caisse s'arrêtait en la cherchant. Et un client arrivé
 * par le tableau de bord laissait sa chambre « Libre » à la caisse : on pouvait la redonner. */
import assert from 'node:assert/strict';
import { openShop, sleep } from './shop-world.mjs';

const DAY = 864e5, zone = 'Africa/Casablanca';
const day = (n) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Atlantic/Reykjavik' }).format(new Date(Date.now() - 5 * 3600e3 + n * DAY));
const shop = await openShop({ type: 'hotel', name: 'hotel-un-jour' });
const book = (id, n, guest, from, to, status, channel) => {
  const now = Date.now(), at = (d, h) => Date.parse(day(d) + 'T' + h + ':00Z');
  const b = { id, code: 'H-' + id, customer: { name: guest, phone: '', email: '' }, serviceId: 'rt_double', resourceId: 'room:t:' + n, startAt: at(from, '15:00'), endAt: at(to, '11:00'), partySize: 2, status, source: 'staff', note: '', createdAt: now - DAY, updatedAt: now,
    hotel: { roomTypeName: 'Double', checkIn: day(from), checkOut: day(to), nights: to - from, rate: 600, total: 600 * (to - from), channel, dossierId: '', groupName: '' } };
  shop.db.prepare(`INSERT OR REPLACE INTO hotel_reservations (merchant,id,code,room_id,room_type_id,start_at,end_at,check_in,check_out,status,channel,external_ref,customer_name,customer_phone,customer_email,party_size,rate,total,raw_json,created_ts,updated_ts)
    VALUES (?,?,?,?,'rt_double',?,?,?,?,?,?,'',?,'','',2,600,?,?,?,?)`).run(shop.merchant, id, b.code, b.resourceId, b.startAt, b.endAt, b.hotel.checkIn, b.hotel.checkOut, status, channel, guest, b.hotel.total, JSON.stringify(b), b.createdAt, now);
  return b;
};
shop.doc('rooms', { v: 4, baseRate: 600, roomTypes: [{ id: 'rt_double', name: 'Double', rate: 600, maxGuests: 2, updatedAt: 1 }], floors: [{ id: 'fl_1', name: '1er étage', updatedAt: 1 }],
  rooms: [101, 102, 103, 104].map((n) => ({ id: 'room:t:' + n, n, typeId: 'rt_double', typeName: 'Double', floorId: 'fl_1', floor: '1er étage', rate: null, status: 'libre', hk: 'clean', updatedAt: 1 })), folios: [] });
const stays = [book('expected', 101, 'Marta Gómez', 0, 2, 'confirmed', 'booking'), book('strange', 104, 'Lina Haddad', 0, 1, 'confirmed', 'other'),
  book('inhouse', 102, 'Yassir Benali', -1, 2, 'checked_in', 'direct'), book('overdue', 103, 'Rita Costa', -4, -1, 'checked_in', 'airbnb')];
shop.doc('reservations', { v: 1, settings: {}, services: [], resources: [], blocked: [], bookings: stays });

try {
  let d = null;
  const card = (n) => d.text(`[data-ht-room="${n}"]`);
  await shop.S.run('un client attendu : « Check-in » ouvre sa fiche, avec d’où vient sa réservation', async (t) => {
    d = await shop.till(null, 'tablet'); t.watch(d.page);
    await d.until(() => /Marta/.test(document.querySelector('[data-ht-panel="reception"]')?.innerText || ''), null, 15000);
    await d.hit('.', { sel: '[data-ht-checkin="expected"]' });
    const sheet = await d.text('#ht-checkinm');
    assert.match(sheet, /Check-in, Ch\. 101/); assert.match(sheet, /Marta Gómez/); assert.match(sheet, /Booking\.com/);
    await d.hit('^Plus tard$'); await sleep(300);
    await d.hit('.', { sel: '[data-ht-checkin="strange"]' });
    assert.match(await d.text('#ht-checkinm'), /Autre canal/, 'un canal inconnu ne bloque plus rien');
    await d.hit('^Plus tard$'); await sleep(300);
    assert.deepEqual(d.errors, []);
  });
  await shop.S.run('le plan des chambres se dessine, et une chambre occupée par la réception n’est pas « Libre »', async (t) => {
    t.watch(d.page);
    await d.hit('^Chambres$'); await sleep(500);
    assert.match(await card(101), /Réservée, Marta Gómez/); assert.match(await card(101), /Booking\.com/);
    for (const [n, who] of [[102, 'Yassir Benali'], [103, 'Rita Costa']]) { assert.match(await card(n), new RegExp('Occupée[\\s\\S]*' + who), 'chambre ' + n); assert.doesNotMatch(await card(n), /Libre/); }
    if (process.env.KIWI_SHOTS) await d.page.screenshot({ path: process.env.KIWI_SHOTS + '/hotel-chambres.png' });
    await d.hit('.', { sel: '[data-ht-room="102"]' });
    const sheet = await d.text('#ht-roomm');
    assert.match(sheet, /Yassir Benali/); assert.match(sheet, /la note et le départ s’y font/); assert.doesNotMatch(sheet, /libre|Check-in maintenant|Passer en ménage/i, 'rien qui la redonnerait');
    if (process.env.KIWI_SHOTS) await d.page.screenshot({ path: process.env.KIWI_SHOTS + '/hotel-chambre-102.png' });
    assert.deepEqual(d.errors, []);
  });
  await shop.S.run('le client part par la réception : la chambre n’est plus « Occupée » à la lecture suivante', async (t) => {
    t.watch(d.page); await d.page.keyboard.press('Escape');
    book('inhouse', 102, 'Yassir Benali', -1, 2, 'completed', 'direct');
    await d.page.evaluate(() => document.querySelectorAll('.modal-veil.is-open').forEach((v) => v.classList.remove('is-open')));
    await d.hit('^Réception'); await d.page.evaluate(() => { document.dispatchEvent(new Event('visibilitychange')); window.dispatchEvent(new Event('focus')); });
    await d.hit('^Chambres$');
    assert.ok(await d.until(() => !/Yassir/.test(document.querySelector('[data-ht-room="102"]')?.innerText || 'Yassir'), null, 70000), 'la chambre est rendue');
  });
} finally { await shop.stop(); await shop.S.finish(); }
