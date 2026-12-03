#!/usr/bin/env node
/* Kiwi · one folio for the hotel till and the dashboard.
 *
 * The till takes the deposit at check-in and the balance at departure. Each is a
 * sale; the till then ties that sale to the stay on the server ledger
 * (hotel_room_charge_events, kind `stay-payment`). Held here, on the real schema:
 *   · a paid stay leaves from the till without a manager code (it used to be
 *     refused as unpaid: the server only knew the dashboard folio);
 *   · a repeat is harmless, the same sale on another stay is a conflict;
 *   · refused: no sale yet (kept by the till for later), a room charge, a voided
 *     sale, another merchant's sale or stay, a sale far from the stay's dates,
 *     a stranger;
 *   · the sale must be the hotel till's own deposit or balance for this stay's room
 *     (« Acompte réservation · Ch. N » / « Solde séjour · Ch. N »): a restaurant ticket
 *     the same day, or another room's balance, never settles a stay;
 *   · a payment whose sale is voided later stops counting, a refund is taken off;
 *   · the dashboard reads what the till took and posted for the stay; the till
 *     and a stranger read nothing;
 *   · the per-shift room-charge totals never count a payment.
 *   node tools/hotel-stay-payments-test.mjs */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { makeSession, SESS_COOKIE, tillToken, TILL_COOKIE } from '../functions/auth/_lib.js';
import { onRequestPost as stays } from '../functions/api/hotel/stays.js';
import * as route from '../functions/api/hotel/stay-payments.js';

const ROOT = path.resolve(import.meta.dirname, '..');
let n = 0;
const check = (ok, label, detail) => { assert.ok(ok, label + (detail !== undefined ? ' · ' + JSON.stringify(detail) : '')); n++; console.log('  ✓ ' + label); };

const sql = new DatabaseSync(':memory:');
sql.exec(fs.readFileSync(path.join(ROOT, 'schema.sql'), 'utf8'));
const DB = {
  prepare(q) {
    let args = [];
    return {
      query: q,
      bind(...a) { args = a.map((x) => (x === undefined ? null : x)); return this; },
      async first() { return sql.prepare(q).get(...args) || null; },
      async all() { return { results: sql.prepare(q).all(...args) }; },
      async run() { return this.execute(); },
      execute() {
        if (/^\s*SELECT/i.test(q)) return { results: sql.prepare(q).all(...args) };
        const r = sql.prepare(q).run(...args); return { success: true, meta: { changes: Number(r.changes) } };
      },
    };
  },
  async batch(ss) {
    sql.exec('BEGIN IMMEDIATE');
    try { const out = ss.map((s) => s.execute()); sql.exec('COMMIT'); return out; }
    catch (e) { sql.exec('ROLLBACK'); throw e; }
  },
};
const merchant = 'folio-hotel', other = 'other-hotel', secret = 'local-hotel-stay-payments-secret';
const env = { DB, AUTH_SECRET: secret };
for (const [m, a] of [[merchant, 'owner'], [other, 'stranger']]) {
  sql.prepare('INSERT INTO accounts(id,email,business,salt,hash,created_ts) VALUES(?,?,?,?,?,?)').run(a, a + '@example.test', m, 's', 'h', 1);
  sql.prepare("INSERT INTO merchant_config(merchant,account_id,type,features,status,updated_ts) VALUES(?,?,'hotel','{}','active',1)").run(m, a);
}
const cookies = {
  owner: SESS_COOKIE + '=' + await makeSession('owner', secret),
  stranger: SESS_COOKIE + '=' + await makeSession('stranger', secret),
  till: TILL_COOKIE + '=' + await tillToken(secret, merchant),
  otherTill: TILL_COOKIE + '=' + await tillToken(secret, other),
};
async function call(handler, b = {}, role = 'owner', get = false, m = merchant) {
  const u = new URL('https://kiwi.test/api/hotel/stay-payments');
  if (get) for (const [k, v] of Object.entries({ merchant: m, ...b })) u.searchParams.set(k, v);
  const r = await handler({ env, request: new Request(u, { method: get ? 'GET' : 'POST', headers: { Cookie: cookies[role] || '', 'Content-Type': 'application/json' }, ...(get ? {} : { body: JSON.stringify({ merchant: m, ...b }) }) }) });
  return { status: r.status, body: await r.json().catch(() => ({})) };
}
const day = (d) => new Date(Date.UTC(2026, 10, 1 + d)).toISOString().slice(0, 10);
function doc(feature, data, m = merchant) {
  sql.prepare('INSERT INTO store_docs(merchant,feature,data,rev,updated_ts) VALUES(?,?,?,1,1) ON CONFLICT(merchant,feature) DO UPDATE SET data=excluded.data,rev=1').run(m, feature, JSON.stringify(data));
}
for (const m of [merchant, other]) {
  doc('rooms', { baseRate: 100, roomTypes: [{ id: 'type-basic', name: 'Basic', rate: 100, maxGuests: 4 }], rooms: [1, 2, 3].map((r) => ({ id: 'room:' + r, n: r, typeId: 'type-basic', status: 'libre' })), folios: [] }, m);
  doc('reservations', { v: 1, settings: {}, services: [], resources: [], blocked: [], bookings: [] }, m);
}
const payload = (i, room = 1) => ({ action: 'save', clientRef: 'folio-ref-' + i, roomTypeId: 'type-basic', resourceId: 'room:' + room, checkIn: day(0), checkOut: day(2), partySize: 1, customer: { name: 'Guest ' + i }, guests: [{ name: 'Guest ' + i, idDocType: 'passeport', idDocNumber: 'SYNTHETIC-' + i }] });
async function stay(i, room = 1, m = merchant) {
  const r = await call(stays, payload(i, room), m === merchant ? 'owner' : 'stranger', false, m);
  assert.equal(r.status, 200, 'stay created ' + JSON.stringify(r.body));
  const s = r.body.booking;
  assert.equal((await call(stays, { action: 'status', id: s.id, status: 'checked_in' }, m === merchant ? 'owner' : 'stranger', false, m)).status, 200, 'checked in');
  return sql.prepare('SELECT id, start_at, end_at, total FROM hotel_reservations WHERE merchant=? AND id=?').get(m, s.id);
}
const insertSale = sql.prepare('INSERT INTO sales (id, merchant, amount, amount_cents, method, label, ts, lines, void_ts) VALUES (?,?,?,?,?,?,?,?,?)');
const sale = (o) => insertSale.run(o.id, o.m || merchant, Math.round(o.c / 100), o.c, o.method || 'carte', o.label || 'Solde séjour · Ch. 1 · Guest', o.ts, '[]', o.void ?? null);

const a = await stay(1);
const totalCents = Math.round(Number(a.total) * 100);
check(totalCents === 20000, 'the stay is two nights at 100 MAD', a);

/* Before any payment the till checkout is refused as unpaid. */
const leave = { action: 'status', id: a.id, status: 'completed', overstay: 'correct' };
check((await call(stays, leave, 'till')).status === 409, 'unpaid: the till checkout is refused first');

/* The deposit (check-in) and the balance (departure), both at the till. */
sale({ id: 'dep-1', c: 5000, ts: a.start_at + 3600000, label: 'Acompte réservation · Ch. 1 · Guest 1' });
sale({ id: 'bal-1', c: 15000, ts: a.end_at - 3600000, method: 'especes', label: 'Solde séjour · Ch. 1 · Guest 1' });
const dep = await call(route.onRequestPost, { stayId: a.id, saleId: 'dep-1' }, 'till');
check(dep.status === 200 && dep.body.created === true && dep.body.payment.amountCents === 5000, 'the till ties its deposit to the stay', dep.body);
const again = await call(route.onRequestPost, { stayId: a.id, saleId: 'dep-1' }, 'till');
check(again.status === 200 && again.body.created === false, 'sending it again is harmless', again.body);
check((await call(stays, leave, 'till')).status === 409, 'a deposit alone does not settle the stay');
const bal = await call(route.onRequestPost, { stayId: a.id, saleId: 'bal-1' }, 'till');
check(bal.status === 200 && bal.body.created === true, 'the till ties the departure balance to the stay', bal.body);

/* Refusals. */
check((await call(route.onRequestPost, { stayId: a.id, saleId: 'nope' }, 'till')).status === 404, 'a sale the server has not received yet is 404 (the till keeps it)');
sale({ id: 'room-1', c: 3000, ts: a.start_at + 7200000, method: 'room', label: 'Hammam' });
check((await call(route.onRequestPost, { stayId: a.id, saleId: 'room-1' }, 'till')).status === 409, 'a room charge is not a payment');
sale({ id: 'void-1', c: 3000, ts: a.start_at + 7200000, void: a.start_at + 7300000 });
check((await call(route.onRequestPost, { stayId: a.id, saleId: 'void-1' }, 'till')).status === 409, 'a voided sale is not a payment');
sale({ id: 'far-1', c: 3000, ts: a.end_at + 10 * 86400000 });
check((await call(route.onRequestPost, { stayId: a.id, saleId: 'far-1' }, 'till')).status === 409, 'a sale far from the stay dates is refused');
sale({ id: 'resto-1', c: 60000, ts: a.start_at + 7200000, label: 'Table 4' });
const resto = await call(route.onRequestPost, { stayId: a.id, saleId: 'resto-1' }, 'till');
check(resto.status === 409 && resto.body.error === 'sale-not-for-stay', 'a restaurant ticket the same day cannot pay a stay', resto.body);
sale({ id: 'room2-1', c: 60000, ts: a.start_at + 7200000, label: 'Solde séjour · Ch. 2 · Someone' });
check((await call(route.onRequestPost, { stayId: a.id, saleId: 'room2-1' }, 'till')).body.error === 'sale-not-for-stay', 'nor the balance of another room');
sale({ id: 'x-1', m: other, c: 3000, ts: a.start_at + 3600000 });
check((await call(route.onRequestPost, { stayId: a.id, saleId: 'x-1' }, 'till')).status === 404, 'another merchant\'s sale is not found');
check((await call(route.onRequestPost, { stayId: 'no-such-stay', saleId: 'bal-1' }, 'till')).status === 404, 'an unknown stay is refused');
check((await call(route.onRequestPost, { stayId: a.id, saleId: 'bal-1' }, 'stranger')).status === 403, 'a stranger posts nothing');
check((await call(route.onRequestPost, { stayId: a.id, saleId: 'bal-1' }, 'otherTill')).status === 403, 'another merchant\'s till posts nothing');
const b = await stay(2, 2);
const moved = await call(route.onRequestPost, { stayId: b.id, saleId: 'bal-1' }, 'till');
check(moved.status === 409, 'a sale tied to room 1 never pays the stay in room 2', moved.body);
/* The same room, a later guest: the sale is already tied, so it is a conflict. */
sql.prepare("UPDATE hotel_reservations SET room_id='room:1' WHERE merchant=? AND id=?").run(merchant, b.id);
const again2 = await call(route.onRequestPost, { stayId: b.id, saleId: 'bal-1' }, 'till');
check(again2.status === 409 && again2.body.error === 'stay-payment-conflict', 'the same sale on another stay is a conflict', again2.body);
sql.prepare("UPDATE hotel_reservations SET room_id='room:2' WHERE merchant=? AND id=?").run(merchant, b.id);

/* The dashboard reads it; the till and a stranger do not. */
const read = await call(route.onRequestGet, { stayId: a.id }, 'owner', true);
check(read.status === 200 && read.body.paidCents === 20000 && read.body.payments.length === 2, 'the dashboard reads 200,00 MAD taken at the till', read.body);
check(read.body.payments.some((p) => p.method === 'especes' && p.amountCents === 15000), 'each payment carries its method', read.body.payments);
check((await call(route.onRequestGet, { stayId: a.id }, 'till', true)).status === 403, 'the till reads nothing back');
check((await call(route.onRequestGet, { stayId: a.id }, 'stranger', true)).status === 403, 'a stranger reads nothing');

/* Paid: the till checkout goes through with no code. */
const left = await call(stays, leave, 'till');
check(left.status === 200 && left.body.booking.status === 'completed' && left.body.booking.checkout.forced === false, 'a stay paid at the till leaves from the till, no code', left.body);

/* A payment voided later stops counting. */
const c = await stay(3);
sale({ id: 'bal-3', c: 20000, ts: c.end_at - 3600000, label: 'Solde séjour · Ch. 1 · Guest 3' });
check((await call(route.onRequestPost, { stayId: c.id, saleId: 'bal-3' }, 'till')).status === 200, 'third stay paid in full at the till');
sql.prepare('UPDATE sales SET void_ts=? WHERE merchant=? AND id=?').run(c.end_at, merchant, 'bal-3');
const voided = await call(stays, { ...leave, id: c.id }, 'till');
check(voided.status === 409 && voided.body.error === 'stay-unpaid', 'once that sale is voided the stay is unpaid again', voided.body);
const after = await call(route.onRequestGet, { stayId: c.id }, 'owner', true);
check(after.status === 200 && after.body.paidCents === 0, 'and the dashboard no longer counts it', after.body);

/* A payment refunded later counts only what was kept. */
const d = await stay(4, 3);
sale({ id: 'bal-4', c: 20000, ts: d.end_at - 3600000, label: 'Solde séjour · Ch. 3 · Guest 4' });
check((await call(route.onRequestPost, { stayId: d.id, saleId: 'bal-4' }, 'till')).status === 200, 'fourth stay paid in full at the till');
sql.prepare("INSERT INTO sale_audit (merchant, sale_id, action, reason, note, actor, amount, amount_cents, method, ref, sale_ts, ts) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)").run(merchant, 'bal-4', 'refund', 'client', 'refund-4', 'equipe', 50, 5000, 'carte', '', d.end_at - 3600000, d.end_at);
const refunded = await call(stays, { ...leave, id: d.id }, 'till');
check(refunded.status === 409 && refunded.body.error === 'stay-unpaid' && refunded.body.paidCents === 15000, 'a 50 MAD refund leaves 150 paid: the stay is unpaid again', refunded.body);
const afterRefund = await call(route.onRequestGet, { stayId: d.id }, 'owner', true);
check(afterRefund.body.paidCents === 15000, 'the dashboard counts what was kept', afterRefund.body);

/* The room-charge shift totals stay room charges only. */
const charges = fs.readFileSync(path.join(ROOT, 'functions/api/hotel/room-charges.js'), 'utf8');
check(/ROOM_CHARGE_KINDS\.has\(line\.kind\)/.test(charges), 'the per-shift totals filter to room-charge kinds');

sql.close();
console.log(`✓ hotel-stay-payments-test · ${n} checks`);
