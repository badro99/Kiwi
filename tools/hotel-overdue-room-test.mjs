#!/usr/bin/env node
/* B29 · H-716112F5 was checked in to 102 on 9 Nov and never checked out: on 29 Nov the
 * front desk sold 102 again (« + Réservation », 29→30 Nov) and checked the new guest in,
 * so two guests were « in house » in one room. The public page already kept such a room
 * (B26); the staff route did not. Real functions/api/hotel/stays.js on the real schema.sql
 * (node:sqlite): a room held by an overdue in-house stay (in D1 only, or in the
 * reservations document) is refused to a staff save and to a check-in, with the overdue
 * stay named; the category picks another room; later dates and a checked-out room are fine. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { makeSession, sessionCookie } from '../functions/auth/_lib.js';
import { onRequestPost } from '../functions/api/hotel/stays.js';
import { resetTableStateCacheForTests } from '../functions/api/hotel/_stay-events.js';

const sql = new DatabaseSync(':memory:');
sql.exec(fs.readFileSync(new URL('../schema.sql', import.meta.url), 'utf8'));
const now = Date.now(), secret = 'hotel-overdue-room-test-secret-0123';
sql.prepare('INSERT INTO accounts (id,email,name,business,salt,hash,created_ts) VALUES (?,?,?,?,?,?,?)').run('acc-hotel', 'owner@test.ma', 'Owner', 'Riad Test', 's', 'h', now);
sql.prepare('INSERT INTO merchant_config (merchant,features,type,account_id,name,status,updated_ts) VALUES (?,?,?,?,?,?,?)').run('riad-test', '{}', 'hotel', 'acc-hotel', 'Riad Test', 'active', now);
const day = (n) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);
const at = (n, hh) => Date.parse(day(n) + 'T' + hh + ':00Z');
const overdueDoc = { id: 'bk-over-doc', code: 'H-716112F5', customer: { name: 'Overdue Doc', phone: '', email: '' }, serviceId: 'type-atlas', resourceId: 'room:102',
  startAt: at(-20, '15:00'), endAt: at(-19, '11:00'), partySize: 1, status: 'checked_in', source: 'staff', note: '', updatedAt: now - 19 * 864e5, createdAt: now - 20 * 864e5,
  hotel: { roomTypeName: 'Atlas', checkIn: day(-20), checkOut: day(-19), nights: 1, rate: 850, total: 850, channel: 'direct', externalRef: '' } };
const reservations = { v: 1, settings: { published: true, confirmation: 'instant', minNoticeMinutes: 0, windowDays: 365 }, services: [], resources: [], blocked: [], bookings: [overdueDoc] };
const rooms = { v: 4, baseRate: 700, roomTypes: [{ id: 'type-atlas', name: 'Atlas', rate: 850, maxGuests: 2 }],
  rooms: ['101', '102', '103'].map((n) => ({ id: 'room:' + n, n: +n, typeId: 'type-atlas', status: 'libre' })), folios: [] };
sql.prepare('INSERT INTO store_docs (merchant,feature,data,rev,updated_ts) VALUES (?,?,?,?,?)').run('riad-test', 'reservations', JSON.stringify(reservations), 1, now);
sql.prepare('INSERT INTO store_docs (merchant,feature,data,rev,updated_ts) VALUES (?,?,?,?,?)').run('riad-test', 'rooms', JSON.stringify(rooms), 1, now);
// 101 · in D1 only (pruned from the document long ago): checked in, due out 9 days ago.
sql.prepare(`INSERT INTO hotel_reservations (merchant,id,code,room_id,room_type_id,start_at,end_at,check_in,check_out,status,channel,external_ref,customer_name,customer_phone,customer_email,party_size,rate,total,raw_json,created_ts,updated_ts)
  VALUES ('riad-test','bk-over-d1','H-0VERD1A1','room:101','type-atlas',?,?,?,?,'checked_in','direct','','Overdue D1','','',1,850,850,'{}',?,?)`)
  .run(at(-10, '15:00'), at(-9, '11:00'), day(-10), day(-9), now, now);
// 102 · in D1 and (until the next write prunes it) in the reservations document.
sql.prepare(`INSERT INTO hotel_reservations (merchant,id,code,room_id,room_type_id,start_at,end_at,check_in,check_out,status,channel,external_ref,customer_name,customer_phone,customer_email,party_size,rate,total,raw_json,created_ts,updated_ts)
  VALUES ('riad-test',?,?,'room:102','type-atlas',?,?,?,?,'checked_in','direct','','Overdue Doc','','',1,850,850,?,?,?)`)
  .run(overdueDoc.id, overdueDoc.code, overdueDoc.startAt, overdueDoc.endAt, day(-20), day(-19), JSON.stringify(overdueDoc), now, overdueDoc.updatedAt);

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
let ref = 0;
const save = (extra) => call({ action: 'save', clientRef: 'staff-ref-b29-' + (++ref), roomTypeId: 'type-atlas', checkIn: day(0), checkOut: day(1), partySize: 1, channel: 'direct', status: 'confirmed', customer: { name: 'New guest ' + ref, phone: '', email: '' }, ...extra });

// The H-A4C620E1 path: « + Réservation » for 102 tonight, while H-716112F5 is still in 102.
let r = await save({ resourceId: 'room:102' });
assert.equal(r.status, 409, 'room 102 is not sold over an overdue in-house guest');
assert.equal(r.body.error, 'room-overdue');
assert.equal(r.body.code, 'H-716112F5', 'the answer names the stay to check out first');
r = await save({ resourceId: 'room:101' });
assert.equal(r.status, 409, 'an overdue stay living only in D1 holds its room too');
assert.equal(r.body.code, 'H-0VERD1A1');
r = await save({});
assert.equal(r.status, 200, 'the category still sells');
assert.equal(r.body.booking.resourceId, 'room:103', 'on the one room really free');
r = await save({});
assert.equal(r.status, 409, 'and then it is full: neither 101 nor 102 is free tonight');
assert.equal(r.body.error, 'room-unavailable');
r = await save({ resourceId: 'room:102', checkIn: day(5), checkOut: day(7) });
assert.equal(r.status, 200, 'later dates in 102 are fine: the hold covers tonight and tomorrow night');

// A stay already sold on 102 for tonight (before this fix) cannot be checked in over the overdue guest.
const doc = JSON.parse(sql.prepare("SELECT data FROM store_docs WHERE merchant='riad-test' AND feature='reservations'").get().data);
doc.bookings.push({ ...overdueDoc, id: 'bk-second', code: 'H-A4C620E1', status: 'confirmed', customer: { name: 'Second guest', phone: '', email: '' }, startAt: at(0, '15:00'), endAt: at(1, '11:00'), updatedAt: now, hotel: { ...overdueDoc.hotel, checkIn: day(0), checkOut: day(1) } });
sql.prepare("UPDATE store_docs SET data=?, rev=rev+1 WHERE merchant='riad-test' AND feature='reservations'").run(JSON.stringify(doc));
r = await call({ action: 'status', id: 'bk-second', status: 'checked_in' });
assert.equal(r.status, 409, 'no second guest checked in to 102');
assert.equal(r.body.error, 'room-overdue');
assert.equal(r.body.code, 'H-716112F5');
r = await call({ action: 'status', id: 'bk-over-doc', status: 'completed', overstay: 'correct', force: true });
assert.equal(r.status, 200, 'the overdue guest is checked out');
r = await call({ action: 'status', id: 'bk-second', status: 'checked_in' });
assert.equal(r.status, 200, 'then 102 takes its next guest');

console.log('✓ hotel-overdue-room: a checked-in guest past the departure date keeps the room until checked out, for staff saves and check-ins');
