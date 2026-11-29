#!/usr/bin/env node
/* B34 · Hotel Chellah QA, 29 Nov. A tour-operator group could only leave room by room and
 * nothing recorded what the agency paid: the pre-invoice of grp_1794246447575 stayed at
 * 7 200 MAD owed. Real functions/api/hotel/stays.js + billing-draft.js on schema.sql:
 *  - every agency room of the dossier leaves « billed to the account » with no code; a room
 *    without an account in the same dossier is refused (stay-unpaid) and stays in house;
 *  - agency rooms need no folio: the dossier's payment status is no longer « not reconciled »;
 *  - « record-payment » lowers what the agency owes, refuses more than is owed, replays an
 *    identical command, refuses a stale revision; « void-payment » needs a reason and takes
 *    the payment out of the totals while keeping it listed;
 *  - the « Arrivées » count of the room plan includes a dirty room expecting tonight's guest. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { makeSession, sessionCookie } from '../functions/auth/_lib.js';
import { onRequestPost as staysPost } from '../functions/api/hotel/stays.js';
import { onRequestGet as draftGet, onRequestPost as draftPost } from '../functions/api/hotel/billing-draft.js';
import { resetTableStateCacheForTests } from '../functions/api/hotel/_stay-events.js';
import { accountBalances, inHouseRooms, T } from '../assets/hotel/group-settle.mjs';

const sql = new DatabaseSync(':memory:');
sql.exec(fs.readFileSync(new URL('../schema.sql', import.meta.url), 'utf8'));
const now = Date.now(), secret = 'hotel-group-settle-test-secret-0001';
sql.prepare('INSERT INTO accounts (id,email,name,business,salt,hash,created_ts) VALUES (?,?,?,?,?,?,?)').run('acc-hotel', 'owner@test.ma', 'Owner', 'Riad Test', 's', 'h', now);
sql.prepare('INSERT INTO merchant_config (merchant,features,type,account_id,name,status,updated_ts) VALUES (?,?,?,?,?,?,?)').run('riad-test', '{}', 'hotel', 'acc-hotel', 'Riad Test', 'active', now);
const zoneDay = (n) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Casablanca', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(now + n * 86400000));
const at = (n, hh) => Date.parse(zoneDay(n) + 'T' + hh + ':00Z');
const DOSSIER = 'grp_test_atlas_0001';
const agency = { id: 'acc-agency', name: 'Atlas Voyages', legalName: 'Atlas Voyages SARL', kind: 'agency' };
const quoteRows = (from, nights) => ({ currency: 'MAD', taxBasis: 'inclusive', totalCents: 40000 * nights,
  rows: Array.from({ length: nights }, (_, i) => ({ date: zoneDay(from + i), contractId: 'ctr-dbl', label: 'Double BB', unit: 'room', quantity: 1, unitCents: 40000, amountCents: 40000, taxBasis: 'inclusive' })) });
const stay = (id, code, room, account) => ({ id, code, customer: { name: 'TEST KIWI ' + code, phone: '', email: '' }, serviceId: 'type-dbl', resourceId: room,
  startAt: at(-2, '15:00'), endAt: at(0, '11:00'), partySize: 2, status: 'checked_in', source: 'staff', note: '', updatedAt: now - 1000, createdAt: now - 864e5 * 5,
  hotel: { roomTypeName: 'Double', checkIn: zoneDay(-2), checkOut: zoneDay(0), nights: 2, rate: 400, total: 800, channel: 'direct', externalRef: '', dossierId: DOSSIER, groupName: 'TEST KIWI Atlas' },
  ...(account ? { commercial: { accountId: agency.id, billTo: agency, booker: '', voucher: '', board: 'bb', occupancy: 2, quoted: true, acceptedAt: now - 864e5 * 5, quote: quoteRows(-2, 2) } } : {}) });
const stays = [stay('bk-a1', 'H-A1', 'room:101', true), stay('bk-a2', 'H-A2', 'room:102', true), stay('bk-a3', 'H-A3', 'room:103', true), stay('bk-direct', 'H-D1', 'room:104', false)];
const rooms = { v: 4, baseRate: 400, roomTypes: [{ id: 'type-dbl', name: 'Double', rate: 400, maxGuests: 2 }], rooms: [101, 102, 103, 104].map((n) => ({ id: 'room:' + n, n, typeId: 'type-dbl', status: 'occ' })), folios: [] };
const ins = sql.prepare('INSERT INTO store_docs (merchant,feature,data,rev,updated_ts) VALUES (?,?,?,?,?)');
ins.run('riad-test', 'reservations', JSON.stringify({ v: 1, settings: {}, services: [], resources: [], blocked: [], bookings: stays }), 1, now);
ins.run('riad-test', 'rooms', JSON.stringify(rooms), 1, now);
ins.run('riad-test', 'hotel-commercial', JSON.stringify({ v: 1, accounts: [{ ...agency, paymentDays: 30, archived: false }], contracts: [] }), 1, now);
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
const DB = { prepare: (text) => new Statement(text), async batch(statements) {
  if (!statements.some((s) => !/^\s*SELECT\b/i.test(s.text))) return statements.map((s) => s.rows());
  sql.exec('BEGIN IMMEDIATE');
  try { const out = []; for (const s of statements) out.push(/^\s*SELECT\b/i.test(s.text) ? s.rows() : await s.run()); sql.exec('COMMIT'); return out; }
  catch (error) { sql.exec('ROLLBACK'); throw error; } } };
resetTableStateCacheForTests();
const cookie = sessionCookie(await makeSession('acc-hotel', secret)).split(';')[0];
const env = { DB, AUTH_SECRET: secret };
const post = async (fn, path, body) => { const r = await fn({ env, request: new Request('https://kiwi.test' + path, { method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: cookie }, body: JSON.stringify({ merchant: 'riad-test', ...body }) }) }); return { status: r.status, body: await r.json() }; };
const dossier = async () => { const r = await draftGet({ env, request: new Request('https://kiwi.test/api/hotel/billing-draft?merchant=riad-test&dossierId=' + DOSSIER, { headers: { Cookie: cookie } }) }); return { status: r.status, body: await r.json() }; };
let checks = 0; const ok = (msg) => { checks++; console.log('  ✓ ' + msg); };

let d = await dossier();
assert.equal(d.status, 200, JSON.stringify(d.body));
assert.equal(inHouseRooms(d.body).length, 4); ok('the dossier lists its four rooms in house');
assert.deepEqual(d.body.payments, []); assert.equal(d.body.payRev, 0);
let bal = accountBalances(d.body.preview, d.body.payments);
assert.deepEqual(bal.map((b) => [b.id, b.dueCents, b.leftCents]), [['account:acc-agency', 240000, 240000]]); ok('the agency owes 3 rooms × 2 nights × 400 MAD');

// Group departure: the client sends settle:'account' for every room in house.
const results = [];
for (const r of inHouseRooms(d.body)) results.push([r.id, await post(staysPost, '/api/hotel/stays', { action: 'status', id: r.id, status: 'completed', settle: 'account' })]);
for (const [id, r] of results.filter(([id]) => id !== 'bk-direct')) { assert.equal(r.status, 200, id + ' ' + JSON.stringify(r.body)); assert.equal(r.body.booking.checkout.settlement, 'account'); assert.equal(r.body.booking.checkout.forced, false); }
ok('the three agency rooms leave billed to Atlas Voyages, no manager code');
const direct = results.find(([id]) => id === 'bk-direct')[1];
assert.equal(direct.status, 409); assert.equal(direct.body.error, 'stay-unpaid'); assert.equal(direct.body.owedCents, 80000);
assert.equal(sql.prepare("SELECT status FROM hotel_reservations WHERE id='bk-direct'").get().status, 'checked_in'); ok('the room without an account stays in house with its 800 MAD to settle');

d = await dossier();
assert.equal(d.body.preview.paymentStatus, 'not-reconciled', 'the direct room still has no folio');
assert.ok(!d.body.preview.paymentIssues.some((i) => i.stayId !== 'bk-direct'), 'agency rooms raise no « no folio » issue: ' + JSON.stringify(d.body.preview.paymentIssues)); ok('agency rooms need no folio to be reconciled');

const pay = (extra) => post(draftPost, '/api/hotel/billing-draft', { action: 'record-payment', dossierId: DOSSIER, payRev: 0, commandId: 'pay-cmd-0001', payer: 'account:acc-agency', amountCents: 150000, method: 'transfer', reference: 'VIR 778', date: zoneDay(0), ...extra });
let r = await pay({ amountCents: 240001, commandId: 'pay-cmd-over' });
assert.equal(r.status, 409); assert.equal(r.body.error, 'payment-exceeds-balance'); assert.equal(r.body.owedCents, 240000); ok('a payment above what the agency owes is refused');
r = await pay({ payer: 'guest:bk-direct', commandId: 'pay-cmd-guest' });
assert.equal(r.body.error, 'payment-payer-invalid'); ok('only an account pays on the dossier');
r = await pay({ method: 'bitcoin', commandId: 'pay-cmd-meth' }); assert.equal(r.body.error, 'payment-method-invalid');
r = await pay();
assert.equal(r.status, 200, JSON.stringify(r.body)); assert.equal(r.body.payRev, 1); assert.equal(r.body.payments.length, 1); ok('a 1 500 MAD transfer is recorded');
r = await pay(); assert.equal(r.body.replayed, true); assert.equal(r.body.payments.length, 1); ok('the same command replays, no second payment');
r = await pay({ commandId: 'pay-cmd-0002', amountCents: 10000 }); assert.equal(r.status, 409); assert.equal(r.body.error, 'payments-stale'); ok('a stale revision is refused');

d = await dossier();
bal = accountBalances(d.body.preview, d.body.payments);
assert.equal(bal[0].paidCents, 150000); assert.equal(bal[0].leftCents, 90000); ok('the agency now owes 900 MAD');
r = await pay({ commandId: 'pay-cmd-0003', payRev: 1, amountCents: 90001 }); assert.equal(r.body.error, 'payment-exceeds-balance');
r = await pay({ commandId: 'pay-cmd-0004', payRev: 1, amountCents: 90000, method: 'cheque', reference: 'CHQ 12' }); assert.equal(r.status, 200, JSON.stringify(r.body));
d = await dossier(); bal = accountBalances(d.body.preview, d.body.payments);
assert.equal(bal[0].leftCents, 0); ok('a 900 MAD cheque settles the agency');

const first = d.body.payments.find((p) => p.amountCents === 150000);
r = await post(draftPost, '/api/hotel/billing-draft', { action: 'void-payment', dossierId: DOSSIER, payRev: 2, commandId: 'void-cmd-0001', paymentId: first.id, reason: '' });
assert.equal(r.body.error, 'void-reason-required');
r = await post(draftPost, '/api/hotel/billing-draft', { action: 'void-payment', dossierId: DOSSIER, payRev: 2, commandId: 'void-cmd-0001', paymentId: first.id, reason: 'virement rejeté' });
assert.equal(r.status, 200, JSON.stringify(r.body));
d = await dossier(); bal = accountBalances(d.body.preview, d.body.payments);
assert.equal(d.body.payments.length, 2); assert.ok(d.body.payments.find((p) => p.id === first.id).voidedAt); assert.equal(bal[0].leftCents, 150000); ok('a voided payment stays listed and leaves the totals');

// The « Arrivées » count of the room plan: a dirty room expecting tonight's guest counts.
const editors = fs.readFileSync(new URL('../assets/hotel/editors.js', import.meta.url), 'utf8');
const views = fs.readFileSync(new URL('../assets/hotel/views.js', import.meta.url), 'utf8');
assert.match(editors, /arrivee: all\.filter\(\(r\) => \{ const k = cuRoomStatus\(r\)\.key; return k === 'arrivee' \|\| \(k === 'sale' && cuRoomLive\(r\)\?\.kind === 'arrivee'\); \}\)/);
assert.match(views, /dirtyArrival = k === 'sale' && cuRackFilter\.status === 'arrivee' && cuRoomLive\(r\)\?\.kind === 'arrivee'/);
ok('the plan counts and filters a dirty room with an arrival as an arrival');
// Its own words: every tx('…') of the module has English and Arabic with the same {variables}, and no em dash.
const mod = fs.readFileSync(new URL('../assets/hotel/group-settle.mjs', import.meta.url), 'utf8');
const keys = [...new Set([...mod.matchAll(/\btx\('((?:[^'\\]|\\.)*)'/g)].map((m) => m[1]))];
const vars = (x) => [...String(x).matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join(',');
const lang = fs.readFileSync(new URL('../assets/hotel-language.js', import.meta.url), 'utf8');
for (const k of keys) { if (!T[k]) { assert.ok(lang.includes(JSON.stringify(k) + ': { en: '), 'missing EN/AR: ' + k); continue; } assert.ok(T[k].en && T[k].ar, 'missing EN/AR: ' + k); assert.equal(vars(T[k].en), vars(k), k); assert.equal(vars(T[k].ar), vars(k), k); }
assert.ok(!/\u2014/.test(mod), 'no em dash in the module');
ok(keys.length + ' strings of the group panel read in English and Arabic');
console.log(`hotel-group-settle-test: ${checks} checks green`);
