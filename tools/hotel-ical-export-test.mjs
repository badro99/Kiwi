import assert from 'node:assert/strict';
import { exportToken, verifyExportToken, buildCalendar, foldLine, platformOf } from '../functions/api/hotel/_ical-export.js';
const secret = 'fixture-secret-for-test-only';
const token = await exportToken(secret, 'merchant-a', 'room-a', 'feed-a');
assert.deepEqual(await verifyExportToken(secret, token, 'merchant-a'), {merchant:'merchant-a',roomId:'room-a',feedId:'feed-a'});
assert.equal(await verifyExportToken(secret, token, 'merchant-b'), null);
const parts = token.split('.'); parts[0] = (parts[0][0] === 'a' ? 'b' : 'a') + parts[0].slice(1);
assert.equal(await verifyExportToken(secret, parts.join('.')), null);
const stay = (id, status, feedId, roomId = 'room-a') => ({ id, status, resourceId:roomId, customer:{name:'Private Guest',phone:'0612345678'}, hotel:{checkIn:'2026-12-01',checkOut:'2026-12-03',feedId, total:12345} });
const calendar = buildCalendar([stay('direct','confirmed',''), stay('own','confirmed','feed-a'), stay('other','confirmed','feed-b'), stay('cancel','cancelled',''), stay('wrong','confirmed','','room-b')], 'room-a','feed-a','2026-11-29','2028-05-30');
assert.ok(calendar.startsWith('BEGIN:VCALENDAR\r\n'));
assert.ok(calendar.endsWith('END:VCALENDAR\r\n'));
assert.equal((calendar.match(/BEGIN:VEVENT/g) || []).length, 2);
assert.equal((calendar.match(/DTSTART;VALUE=DATE:20261201/g) || []).length, 2);
assert.equal((calendar.match(/DTEND;VALUE=DATE:20261203/g) || []).length, 2);
assert.ok(!/Private Guest|0612345678|12345|own|cancel/.test(calendar));
assert.ok(!/(?<!\r)\n|\r(?!\n)/.test(calendar));
const folded = foldLine('SUMMARY:' + 'é'.repeat(80));
assert.ok(folded.includes('\r\n '));
for (const line of folded.split('\r\n')) assert.ok(Buffer.byteLength(line) <= 75);
for (const line of calendar.split('\r\n')) assert.ok(Buffer.byteLength(line) <= 75);
assert.equal(calendar, buildCalendar([stay('direct','confirmed',''), stay('other','confirmed','feed-b')], 'room-a','feed-a','2026-11-29','2028-05-30'));
const changed = stay('direct','confirmed',''); changed.hotel.checkIn = '2026-12-02';
assert.equal(calendar.match(/UID:([^\r]+)/)[1], buildCalendar([changed], 'room-a','feed-a','2026-11-29','2028-05-30').match(/UID:([^\r]+)/)[1]);
/* Le lien donné à une plateforme sans calendrier entrant (31 déc. 2026) : ses propres séjours n'y reviennent pas, même après une nouvelle connexion. */
{
  const from = (channel, feedId) => { const s = stay(channel + feedId, 'confirmed', feedId); s.hotel.channel = channel; return s; };
  const bookings = [from('booking', 'feed-1'), from('booking', 'feed-2'), from('airbnb', 'feed-3'), from('booking', ''), stay('direct', 'confirmed', '')];
  const count = (id) => (buildCalendar(bookings, 'room-a', id, '2026-11-29', '2028-05-30').match(/BEGIN:VEVENT/g) || []).length;
  assert.equal(count('for:booking:1'), 3, 'Airbnb, the direct stay and a Booking stay typed by hand close the room on Booking; its two imported ones do not come back');
  assert.equal(count('for:airbnb:1'), 4); assert.equal(count('for:expedia:7'), 5); assert.equal(count('feed-1'), 4, 'a link given before this day still answers the same');
  assert.deepEqual(['for:booking:1', 'for:agoda:12', 'for:evil:1', 'for:booking', 'for:booking:0', 'feed-a', '', null].map(platformOf), ['booking', 'agoda', '', '', '', '', '', '']);
}
console.log('hotel iCal export tests passed');
