#!/usr/bin/env node
/* B32 · B33 · N30b · N30d · Hotel Chellah QA, 29 Nov. H-7573BBEA (a tour-operator group
 * room) and H-8EE66854 (a direct stay booked before folios) left from Réception in one
 * click with 800 and 1 000 MAD owed: the server only guarded stays whose folio it could
 * read. Both left 19–20 nights after their booked date and were billed the booked nights
 * only. Real functions/api/hotel/stays.js on the real schema.sql (node:sqlite):
 *  - a stay with no folio owes its whole price: 409 stay-unpaid, then the manager code
 *    (owner session) or, for a stay sold to a commercial account, « billed to the account »;
 *  - a departure after the booked date is answered first (409 stay-overstay): billing the
 *    extra nights extends the stay (D1 row, nightly quote rows, pre-invoice still matches),
 *    a date correction keeps the booked nights and records the booked departure date;
 *  - auto-assign takes a clean room before one waiting for housekeeping;
 *  - a contract priced for another occupancy says so instead of « complete the dates ». */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { makeSession, sessionCookie } from '../functions/auth/_lib.js';
import { onRequestPost } from '../functions/api/hotel/stays.js';
import { resetTableStateCacheForTests } from '../functions/api/hotel/_stay-events.js';
import { draftSource } from '../functions/api/hotel/_billing-draft.js';
import { quote } from '../functions/api/hotel/_commercial.js';
import { carryInput } from '../functions/api/hotel/billing-draft.js';
import { DateTimeFormat } from '../functions/api/_zone-law.js';   // le jour du Maroc selon la loi (UTC+0), pas selon la table de ce Node

const sql = new DatabaseSync(':memory:');
sql.exec(fs.readFileSync(new URL('../schema.sql', import.meta.url), 'utf8'));
const now = Date.now(), secret = 'hotel-checkout-gate-test-secret-01';
sql.prepare('INSERT INTO accounts (id,email,name,business,salt,hash,created_ts) VALUES (?,?,?,?,?,?,?)').run('acc-hotel', 'owner@test.ma', 'Owner', 'Riad Test', 's', 'h', now);
sql.prepare('INSERT INTO merchant_config (merchant,features,type,account_id,name,status,updated_ts) VALUES (?,?,?,?,?,?,?)').run('riad-test', '{}', 'hotel', 'acc-hotel', 'Riad Test', 'active', now);
const zoneDay = (n) => new DateTimeFormat('en-CA', { timeZone: 'Africa/Casablanca', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(now + n * 86400000));
const at = (n, hh) => Date.parse(zoneDay(n) + 'T' + hh + ':00Z');
const stay = (id, code, room, from, to, extra = {}) => {
  const nights = to - from, total = 500 * nights;
  return { id, code, customer: { name: 'Guest ' + code, phone: '', email: '' }, serviceId: 'type-dbl', resourceId: room, startAt: at(from, '15:00'), endAt: at(to, '11:00'),
    partySize: 2, status: 'checked_in', source: 'staff', note: '', updatedAt: now - 1000, createdAt: now - 864e5 * 30,
    hotel: { roomTypeName: 'Double', checkIn: zoneDay(from), checkOut: zoneDay(to), nights, rate: 500, total, channel: 'direct', externalRef: '', dossierId: id }, ...extra };
};
const agencyQuote = (from, nights) => ({ currency: 'MAD', taxBasis: 'inclusive', totalCents: 40000 * nights,
  rows: Array.from({ length: nights }, (_, i) => ({ date: zoneDay(from + i), contractId: 'ctr-dbl', label: 'Double BB', unit: 'room', quantity: 1, unitCents: 40000, amountCents: 40000, taxBasis: 'inclusive' })) });
const stays = [
  stay('bk-direct', 'H-8EE66854', 'room:303', -1, 2),
  stay('bk-late', 'H-LATE0001', 'room:304', -5, -3),
  stay('bk-fixdate', 'H-FIXD0001', 'room:305', -4, -2),
  { ...stay('bk-group', 'H-7573BBEA', 'room:106', -21, -19), hotel: { ...stay('x', 'x', 'x', -21, -19).hotel, total: 800, rate: 400, dossierId: 'grp_1' },
    commercial: { accountId: 'acc-agency', billTo: { id: 'acc-agency', name: 'Atlas Voyages', legalName: 'Atlas Voyages SARL', kind: 'agency' }, booker: '', voucher: '', board: 'bb', occupancy: 2, quoted: true, acceptedAt: now - 864e5 * 30, quote: agencyQuote(-21, 2) } },
  // B41 · two agency rooms not arrived: one due tomorrow (too early), one due yesterday.
  ...[['bk-ns-early', 'H-NSEARLY1', 'room:401', 1, 3], ['bk-ns', 'H-FB3B718F', 'room:402', -1, 1]].map(([id, code, room, from, to]) => ({ ...stay(id, code, room, from, to), status: 'confirmed',
    commercial: { accountId: 'acc-agency', billTo: { id: 'acc-agency', name: 'Atlas Voyages', kind: 'agency' }, booker: '', voucher: '', board: 'bb', occupancy: 2, quoted: true, acceptedAt: now, quote: agencyQuote(from, to - from) },
    hotel: { ...stay(id, code, room, from, to).hotel, total: 400 * (to - from), rate: 400 } })),
];
const reservations = { v: 1, settings: { published: true, confirmation: 'instant', minNoticeMinutes: 0, windowDays: 365 }, services: [], resources: [], blocked: [], bookings: stays.filter((b) => b.hotel.checkOut >= zoneDay(-3)) };
const rooms = { v: 4, baseRate: 500, roomTypes: [{ id: 'type-dbl', name: 'Double', rate: 500, maxGuests: 2 }],
  // 201 is first in the document and still to be turned over: auto-assign must take 202.
  rooms: [{ n: 201, status: 'sale', hk: 'dirty' }, { n: 202, status: 'libre', hk: 'clean' }, ...[106, 303, 304, 305].map((n) => ({ n, status: 'occ' }))]
    .map((r) => ({ id: 'room:' + r.n, typeId: 'type-dbl', ...r })), folios: [] };
sql.prepare('INSERT INTO store_docs (merchant,feature,data,rev,updated_ts) VALUES (?,?,?,?,?)').run('riad-test', 'reservations', JSON.stringify(reservations), 1, now);
sql.prepare('INSERT INTO store_docs (merchant,feature,data,rev,updated_ts) VALUES (?,?,?,?,?)').run('riad-test', 'rooms', JSON.stringify(rooms), 1, now);
for (const b of stays) {
  sql.prepare(`INSERT INTO hotel_reservations (merchant,id,code,room_id,room_type_id,start_at,end_at,check_in,check_out,status,channel,external_ref,customer_name,customer_phone,customer_email,party_size,rate,total,raw_json,created_ts,updated_ts)
    VALUES ('riad-test',?,?,?,'type-dbl',?,?,?,?,?,'direct','',?,'','',2,?,?,?,?,?)`)
    .run(b.id, b.code, b.resourceId, b.startAt, b.endAt, b.hotel.checkIn, b.hotel.checkOut, b.status, b.customer.name, b.hotel.rate, b.hotel.total, JSON.stringify(b), b.createdAt, b.updatedAt);
}

class Statement {
  constructor(text) { this.text = text; this.args = []; }
  bind(...args) { this.args = args; return this; }
  async first() { return sql.prepare(this.text).get(...this.args) || null; }
  async run() { const r = sql.prepare(this.text).run(...this.args); return { success: true, meta: { changes: Number(r.changes) } }; }
  async all() { return this.rows(); }
  rows() { return { results: sql.prepare(this.text).all(...this.args) }; }
}
const DB = {
  prepare: (text) => new Statement(text),
  async batch(statements) {
    if (!statements.some((s) => !/^\s*SELECT\b/i.test(s.text))) return statements.map((s) => s.rows());
    sql.exec('BEGIN IMMEDIATE');
    try { const out = []; for (const s of statements) out.push(/^\s*SELECT\b/i.test(s.text) ? s.rows() : await s.run()); sql.exec('COMMIT'); return out; }
    catch (error) { sql.exec('ROLLBACK'); throw error; }
  },
};
resetTableStateCacheForTests();
const cookie = sessionCookie(await makeSession('acc-hotel', secret)).split(';')[0];
const env = { DB, AUTH_SECRET: secret };
const call = async (body) => { const r = await onRequestPost({ env, request: new Request('https://kiwi.test/api/hotel/stays', { method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: cookie }, body: JSON.stringify({ merchant: 'riad-test', ...body }) }) }); return { status: r.status, body: await r.json() }; };
const row = (id) => sql.prepare("SELECT status, check_out, total FROM hotel_reservations WHERE merchant='riad-test' AND id=?").get(id);
const unchanged = (id) => assert.equal(row(id).status, 'checked_in', id + ' is still in house');

// N30b · auto-assign: the clean room, not the first one in the document.
let r = await call({ action: 'save', clientRef: 'staff-ref-n30b-1', roomTypeId: 'type-dbl', checkIn: zoneDay(1), checkOut: zoneDay(2), partySize: 2, channel: 'direct', status: 'confirmed', customer: { name: 'Sara', phone: '', email: '' } });
assert.equal(r.status, 200, JSON.stringify(r.body));
assert.equal(r.body.booking.resourceId, 'room:202', 'a clean room before one waiting for housekeeping');

// B32 · a direct stay with no folio, on time: its whole price is owed.
r = await call({ action: 'status', id: 'bk-direct', status: 'completed' });
assert.equal(r.status, 409); assert.equal(r.body.error, 'stay-unpaid');
assert.equal(r.body.owedCents, 150000, 'no folio: the whole stay is owed'); assert.equal(r.body.linked, false);
assert.equal(r.body.accountId, undefined, 'no account offered to a direct guest');
r = await call({ action: 'status', id: 'bk-direct', status: 'completed', settle: 'account' });
assert.equal(r.body.error, 'stay-unpaid', 'no account, no on-account departure'); unchanged('bk-direct');
r = await call({ action: 'status', id: 'bk-direct', status: 'completed', force: true });
assert.equal(r.status, 200, JSON.stringify(r.body));
assert.equal(r.body.booking.checkout.forced, true); assert.equal(r.body.booking.checkout.approvedBy.role, 'owner');
assert.equal(r.body.booking.checkout.billingPolicy, 'booked-nights-retained');

// B33 · three nights late, billed: the stay is extended to today, then the unpaid door.
r = await call({ action: 'status', id: 'bk-late', status: 'completed' });
assert.equal(r.status, 409); assert.equal(r.body.error, 'stay-overstay', 'a late departure is answered before anything else');
assert.equal(r.body.nights, 3); assert.equal(r.body.nightlyCents, 50000); assert.equal(r.body.extraCents, 150000);
assert.equal(r.body.bookedCheckOut, zoneDay(-3)); assert.equal(r.body.departureDate, zoneDay(0)); unchanged('bk-late');
r = await call({ action: 'status', id: 'bk-late', status: 'completed', overstay: 'bill' });
assert.equal(r.body.error, 'stay-unpaid'); assert.equal(r.body.owedCents, 250000, 'booked nights plus the extra nights');
assert.equal(row('bk-late').check_out, zoneDay(-3), 'nothing written until the departure is confirmed'); unchanged('bk-late');
r = await call({ action: 'status', id: 'bk-late', status: 'completed', overstay: 'bill', force: true });
assert.equal(r.status, 200, JSON.stringify(r.body));
let h = r.body.booking.hotel;
assert.equal(h.checkOut, zoneDay(0)); assert.equal(h.nights, 5); assert.equal(h.total, 2500);
assert.equal(r.body.booking.checkout.billingPolicy, 'overstay-billed'); assert.equal(r.body.booking.checkout.overstay.nights, 3);
assert.deepEqual({ ...row('bk-late') }, { status: 'completed', check_out: zoneDay(0), total: 2500 }, 'D1 holds the extended stay');
assert.equal(draftSource([r.body.booking]).lines.length, 5, 'the pre-invoice lists every night');

// B33 · the guest left on time and the desk recorded it late: the date is corrected, nothing more billed.
r = await call({ action: 'status', id: 'bk-fixdate', status: 'completed', overstay: 'correct', force: true });
assert.equal(r.status, 200, JSON.stringify(r.body));
assert.equal(r.body.booking.hotel.checkOut, zoneDay(-2)); assert.equal(r.body.booking.hotel.total, 1000);
assert.equal(r.body.booking.checkout.actualDepartureDate, zoneDay(-2), 'the booked date is the departure date');
assert.equal(r.body.booking.checkout.overstay.policy, 'date-corrected');

// B32 · B33 · the tour-operator room: 19 nights late, billed to the agency, quote rows kept whole.
r = await call({ action: 'status', id: 'bk-group', status: 'completed', overstay: 'bill' });
assert.equal(r.body.error, 'stay-unpaid'); assert.equal(r.body.accountId, 'acc-agency'); assert.equal(r.body.accountName, 'Atlas Voyages');
assert.equal(r.body.owedCents, 80000 + 19 * 40000, 'the last contracted night prices the extra nights');
r = await call({ action: 'status', id: 'bk-group', status: 'completed', overstay: 'bill', settle: 'account' });
assert.equal(r.status, 200, JSON.stringify(r.body));
const group = r.body.booking;
assert.equal(group.checkout.settlement, 'account'); assert.equal(group.checkout.forced, false, 'billed to the account: no code needed');
assert.deepEqual(group.checkout.billedTo, { accountId: 'acc-agency', accountName: 'Atlas Voyages' });
assert.equal(group.commercial.quote.rows.length, 21); assert.equal(group.commercial.quote.totalCents, 84000 * 10);
const source = draftSource([group]);
assert.equal(source.lines.length, 21, 'the agency pre-invoice still matches its quote');
assert.equal(source.lines.reduce((s, l) => s + l.amountCents, 0), 840000);

// N30d · a contract for Double occupancy, asked for one person: the occupancy is named, not the dates.
const directory = { accounts: [{ id: 'acc-agency', name: 'Atlas Voyages', archived: false }],
  contracts: [{ id: 'ctr-dbl', accountId: 'acc-agency', roomTypeId: 'type-dbl', occupancy: 2, board: 'bb', from: '2026-01-01', to: '2026-12-31', amountCents: 40000, unit: 'room', name: 'Double BB', taxBasis: 'inclusive' }] };
const why = (input) => { try { quote(directory, { accountId: 'acc-agency', roomTypeId: 'type-dbl', board: 'bb', ...input }); return 'ok'; } catch (e) { return e.code; } };
assert.equal(why({ checkIn: '2026-06-01', checkOut: '2026-06-03', occupancy: 2 }), 'ok');
assert.equal(why({ checkIn: '2026-06-01', checkOut: '2026-06-03', occupancy: 1 }), 'rate-occupancy');
assert.equal(why({ checkIn: '2027-06-01', checkOut: '2027-06-03', occupancy: 2 }), 'rate-gap');

// B41 · a no-show: not before 20:00 on the arrival day, never without a reason, its first night billed when asked.
r = await call({ action: 'status', id: 'bk-ns-early', status: 'no_show', reason: 'aucune nouvelle' });
assert.equal(r.status, 409); assert.equal(r.body.error, 'no-show-too-early', 'the guest may still arrive');
r = await call({ action: 'status', id: 'bk-ns', status: 'no_show' });
assert.equal(r.status, 400); assert.equal(r.body.error, 'no-show-reason-required');
assert.equal({ ...row('bk-ns') }.status, 'confirmed', 'refused: nothing written');
r = await call({ action: 'status', id: 'bk-ns', status: 'no_show', reason: 'Agence prévenue, aucune nouvelle', noShowFee: 'first-night' });
assert.equal(r.status, 200, JSON.stringify(r.body));
assert.deepEqual({ reason: r.body.booking.noShow.reason, policy: r.body.booking.noShow.policy, feeCents: r.body.booking.noShow.feeCents }, { reason: 'Agence prévenue, aucune nouvelle', policy: 'first-night', feeCents: 40000 });
const nsDraft = draftSource([r.body.booking]);
assert.deepEqual(nsDraft.lines.map((l) => [l.kind, l.amountCents, l.payer]), [['no_show', 40000, 'account:acc-agency']], 'the pre-invoice keeps one no-show line, billed to the agency');

// B40 · cancelling room 102 kept nothing: supplements and splits of the live rooms are carried, the cancelled room's dropped.
const liveSource = { payers: [{ id: 'account:acc-agency' }, { id: 'guest:live' }], lines: [{ id: 'stay:live:2026-12-01', amountCents: 50000 }] };
const carried = carryInput({ note: 'n', extras: [{ id: 'ex-transfer', payer: 'account:acc-agency', unitCents: 20025, quantity: 2 }, { id: 'ex-gone', payer: 'guest:cancelled', unitCents: 100, quantity: 1 }],
  allocations: [{ lineId: 'stay:live:2026-12-01', parts: [{ payer: 'account:acc-agency', amountCents: 30000 }, { payer: 'guest:live', amountCents: 20000 }] }, { lineId: 'stay:cancelled:2026-12-01', parts: [{ payer: 'guest:cancelled', amountCents: 50000 }] }, { lineId: 'extra:ex-transfer', parts: [{ payer: 'guest:live', amountCents: 40050 }] }] }, liveSource);
assert.deepEqual(carried.extras.map((e) => e.id), ['ex-transfer'], 'the transfer stays');
assert.deepEqual(carried.allocations.map((a) => a.lineId), ['stay:live:2026-12-01', 'extra:ex-transfer'], 'the live room\'s split stays');
assert.equal(carried.dropped, 2); assert.equal(carried.note, 'n');

console.log('✓ hotel-checkout-gate: every departure owes what the server knows of, late nights are billed or the date corrected, agency rooms bill the account, clean rooms first');
