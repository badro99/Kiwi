#!/usr/bin/env node
/* Scorecard « Fiscal invoice for stays » (2 Dec 2026). The saved pre-invoice of a hotel
 * dossier becomes one numbered invoice per payer, through invoicing v2. Real
 * functions/api/hotel/billing-draft.js + functions/api/invoices.js on schema.sql:
 *  - the TTC of each payer becomes HT per VAT rate with the exact same TTC; when the VAT
 *    rounding jumps a centime, that centime is a printed 0 % « Arrondi » line (2 000 cases);
 *  - the taxe de séjour is its own 0 % line, per occupant and night, with its mention;
 *  - issuing needs the current saved pre-invoice and every room checked out;
 *  - the agency and the guest each get an F-AAAA-NNNN number; a replay returns the same
 *    invoices, never a second number; an agency with a wrong ICE does not stop the guest;
 *  - a full credit note cancels the invoice, and only then does a new one open;
 *  - a guest who changed room and left all paid: the real room number, the dinner once, nothing left to pay;
 *  - the dossier lists its invoices; the panel's words read in English and Arabic. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { makeSession, sessionCookie } from '../functions/auth/_lib.js';
import { onRequestGet as draftGet, onRequestPost as draftPost } from '../functions/api/hotel/billing-draft.js';
import { onRequestPost as invoicesPost } from '../functions/api/invoices.js';
import { computeTotals } from '../functions/api/invoices/_tax.js';
import { htBase, stayInvoiceLines, MENTIONS } from '../functions/api/hotel/_stay-invoice.js';
import { resetTableStateCacheForTests } from '../functions/api/hotel/_stay-events.js';
import { T, panelHtml } from '../assets/hotel/stay-invoice.mjs';
import { DateTimeFormat } from '../functions/api/_zone-law.js'; // Morocco as the law has it, not as this Node's table does

let checks = 0; const ok = (msg) => { checks++; console.log('  ✓ ' + msg); };

/* ── the conversion, alone ── */
assert.deepEqual(htBase(55000, 10), { baseCents: 50000, gapCents: 0 });
assert.deepEqual(htBase(50000, 10), { baseCents: 45454, gapCents: 1 }); ok('550 MAD TTC at 10 % is 500 MAD HT; 500 MAD leaves one centime');
let seed = 7; const rnd = (n) => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed % n; };
for (let i = 0; i < 2000; i++) {
  const lines = Array.from({ length: 1 + rnd(6) }, (_, k) => ({ id: 'l' + k, kind: ['lodging', 'room_charge', 'extra', 'no_show'][rnd(4)], stayId: 's' + rnd(2), label: 'L' + rnd(3), roomId: 'room:' + (100 + rnd(3)), date: '2026-11-2' + rnd(9), occupants: rnd(4), amountCents: 1 + rnd(900000), payer: 'guest:a' }));
  const draft = { lines, payers: [{ id: 'guest:a', amountCents: lines.reduce((s, l) => s + l.amountCents, 0) }] };
  const settings = { stayVat: [10, 20, 14, 7][rnd(4)], serviceVat: [10, 20, 14, 7][rnd(4)] };
  const built = stayInvoiceLines(draft, 'guest:a', settings);
  assert.equal(computeTotals(built.lines).ttcCents, draft.payers[0].amountCents, JSON.stringify({ lines, settings }));
  assert.ok(built.lines.every((l) => l.unitHT >= 0 && Number.isSafeInteger(l.unitHT)));
  const round = built.lines.filter((l) => l.description === 'Arrondi');
  assert.ok(round.length <= 1 && (round[0]?.unitHT || 0) <= 2);
}
ok('2 000 random pre-invoices: the invoice TTC equals the payer’s TTC to the centime');

const split = { lines: [
  { id: 'stay:s1:2026-11-28', kind: 'lodging', stayId: 's1', label: 'Double BB', roomId: 'room:101', date: '2026-11-28', occupants: 2, amountCents: 40000, parts: [{ payer: 'account:ag', amountCents: 30000 }, { payer: 'guest:s1', amountCents: 10000 }] },
  { id: 'stay:s1:2026-11-29', kind: 'lodging', stayId: 's1', label: 'Double BB', roomId: 'room:101', date: '2026-11-29', occupants: 2, amountCents: 40000, payer: 'account:ag' },
  { id: 'charge:c1', kind: 'room_charge', stayId: 's1', label: 'Minibar', roomId: 'room:101', date: '2026-11-29', occupants: 0, amountCents: 3000, payer: 'guest:s1' },
], payers: [{ id: 'account:ag', amountCents: 70000 }, { id: 'guest:s1', amountCents: 13000 }] };
let built = stayInvoiceLines(split, 'account:ag', { stayVat: 10, serviceVat: 20, touristTaxCents: 2500 });
assert.equal(built.lines[0].description, 'Double BB · Ch. 101 · 2 nuits du 28/11/2026 au 30/11/2026');
const tax = built.lines.find((l) => /^Taxe de séjour/.test(l.description));
assert.deepEqual([tax.qty, tax.unitHT, tax.vatRate], [4, 2500, 0]); assert.ok(built.mention.includes(MENTIONS.tax));
assert.equal(computeTotals(built.lines).ttcCents, 70000 + 10000); ok('two nights group into one line; the agency pays the night tax of 2 people × 2 nights at 25 MAD');
built = stayInvoiceLines(split, 'guest:s1', { stayVat: 10, serviceVat: 20, touristTaxCents: 2500 });
assert.ok(!built.lines.some((l) => /Taxe/.test(l.description)), 'the guest paid only part of a night: the tax stays with the main payer');
assert.deepEqual(computeTotals(built.lines).byRate.map((g) => g.rate), [20, 10]); ok('the minibar goes at the service rate, the split night at the stay rate');
assert.throws(() => stayInvoiceLines(split, 'guest:s1', { stayVat: 0 }), /invoice-vat-invalid/);
assert.throws(() => stayInvoiceLines(split, 'guest:s1', { touristTaxCents: 20001 }), /invoice-tourist-tax-invalid/); ok('a 0 % stay rate or an absurd tourist tax is refused');

/* ── the route, on schema.sql ── */
const sql = new DatabaseSync(':memory:');
sql.exec(fs.readFileSync(new URL('../schema.sql', import.meta.url), 'utf8'));
const now = Date.now(), secret = 'hotel-stay-invoice-test-secret-0001';
sql.prepare('INSERT INTO accounts (id,email,name,business,salt,hash,created_ts) VALUES (?,?,?,?,?,?,?)').run('acc-hotel', 'owner@test.ma', 'Owner', 'Riad Test', 's', 'h', now);
sql.prepare('INSERT INTO merchant_config (merchant,features,type,account_id,name,status,updated_ts) VALUES (?,?,?,?,?,?,?)').run('riad-test', '{}', 'hotel', 'acc-hotel', 'Riad Test', 'active', now);
const zoneDay = (n) => new DateTimeFormat('en-CA', { timeZone: 'Africa/Casablanca', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(now + n * 86400000));
const at = (n, hh) => Date.parse(zoneDay(n) + 'T' + hh + ':00Z');
const DOSSIER = 'grp_test_invoice_0001';
const agency = { id: 'acc-agency', name: 'Atlas Voyages', legalName: 'Atlas Voyages SARL', kind: 'agency', address: '12 rue Test, Rabat', ice: '123' };
const quoteRows = (from, nights) => ({ currency: 'MAD', taxBasis: 'inclusive', totalCents: 50000 * nights,
  rows: Array.from({ length: nights }, (_, i) => ({ date: zoneDay(from + i), contractId: 'ctr-dbl', label: 'Double BB', unit: 'room', quantity: 1, unitCents: 50000, amountCents: 50000, taxBasis: 'inclusive' })) });
const stay = (id, code, room, account, status) => ({ id, code, customer: { name: 'TEST KIWI ' + code, phone: '', email: '' }, serviceId: 'type-dbl', resourceId: room,
  startAt: at(-3, '15:00'), endAt: at(-1, '11:00'), partySize: 2, status, source: 'staff', note: '', updatedAt: now - 1000, createdAt: now - 864e5 * 5,
  hotel: { roomTypeName: 'Double', checkIn: zoneDay(-3), checkOut: zoneDay(-1), nights: 2, rate: 500, total: 1000, channel: 'direct', externalRef: '', dossierId: DOSSIER, groupName: 'TEST KIWI Atlas' },
  ...(account ? { commercial: { accountId: agency.id, billTo: agency, booker: '', voucher: '', board: 'bb', occupancy: 2, quoted: true, acceptedAt: now - 864e5 * 5, quote: quoteRows(-3, 2) } } : {}) });
const stays = [stay('bk-a1', 'H-A1', 'room:101', true, 'completed'), stay('bk-g1', 'H-G1', 'room:102', false, 'checked_in')];
const ins = sql.prepare('INSERT INTO store_docs (merchant,feature,data,rev,updated_ts) VALUES (?,?,?,?,?)');
ins.run('riad-test', 'reservations', JSON.stringify({ v: 1, settings: {}, services: [], resources: [], blocked: [], bookings: stays }), 1, now);
ins.run('riad-test', 'rooms', JSON.stringify({ v: 4, baseRate: 500, roomTypes: [{ id: 'type-dbl', name: 'Double', rate: 500, maxGuests: 2 }], rooms: [101, 102].map((n) => ({ id: 'room:' + n, n, typeId: 'type-dbl', status: 'libre' })), folios: [] }), 1, now);
ins.run('riad-test', 'hotel-commercial', JSON.stringify({ v: 1, accounts: [{ ...agency, paymentDays: 30, archived: false }], contracts: [] }), 1, now);
const putStay = sql.prepare(`INSERT OR REPLACE INTO hotel_reservations (merchant,id,code,room_id,room_type_id,start_at,end_at,check_in,check_out,status,channel,external_ref,customer_name,customer_phone,customer_email,party_size,rate,total,raw_json,created_ts,updated_ts)
    VALUES ('riad-test',?,?,?,'type-dbl',?,?,?,?,?,'direct','',?,'','',2,?,?,?,?,?)`);
for (const b of stays) putStay.run(b.id, b.code, b.resourceId, b.startAt, b.endAt, b.hotel.checkIn, b.hotel.checkOut, b.status, b.customer.name, b.hotel.rate, b.hotel.total, JSON.stringify(b), b.createdAt, b.updatedAt);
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
const issueBody = (d, extra) => ({ action: 'issue-invoices', dossierId: DOSSIER, rev: d.body.rev, settings: { stayVat: 10, serviceVat: 10, touristTaxCents: 2500 }, ...extra });

let d = await dossier();
assert.equal(d.status, 200, JSON.stringify(d.body));
assert.deepEqual(d.body.invoices, []); assert.deepEqual(d.body.invoiceSettings, { stayVat: 10, serviceVat: 10, touristTaxCents: 0, touristTaxByType: {} }); ok('a new dossier has no invoice and the default settings (10 %, no tax)');
let r = await post(draftPost, '/api/hotel/billing-draft', issueBody(d));
assert.equal(r.status, 409); assert.equal(r.body.error, 'invoice-needs-saved-draft'); ok('no invoice without a saved pre-invoice');
r = await post(draftPost, '/api/hotel/billing-draft', { action: 'save-draft', dossierId: DOSSIER, rev: d.body.rev, sourceDigest: d.body.sourceDigest, directoryRev: d.body.directoryRev, commandId: 'draft-cmd-0001', input: { extras: [], allocations: [], note: '' } });
assert.equal(r.status, 200, JSON.stringify(r.body));
d = await dossier();
r = await post(draftPost, '/api/hotel/billing-draft', issueBody(d));
assert.equal(r.status, 409); assert.equal(r.body.error, 'invoice-rooms-open'); assert.deepEqual(r.body.rooms, ['H-G1']); ok('no invoice while a room is still in house');

// The guest checks out: the reservation changes, so the saved pre-invoice is stale until saved again.
stays[1].status = 'completed'; const g = stays[1];
putStay.run(g.id, g.code, g.resourceId, g.startAt, g.endAt, g.hotel.checkIn, g.hotel.checkOut, g.status, g.customer.name, g.hotel.rate, g.hotel.total, JSON.stringify(g), g.createdAt, now);
d = await dossier();
r = await post(draftPost, '/api/hotel/billing-draft', issueBody(d));
assert.equal(r.body.error, 'invoice-needs-saved-draft'); ok('a pre-invoice saved before the dossier changed is not invoiced');
r = await post(draftPost, '/api/hotel/billing-draft', { action: 'save-draft', dossierId: DOSSIER, rev: d.body.rev, sourceDigest: d.body.sourceDigest, directoryRev: d.body.directoryRev, commandId: 'draft-cmd-0002', input: { extras: [], allocations: [], note: 'Groupe TEST KIWI' } });
assert.equal(r.status, 200, JSON.stringify(r.body));
d = await dossier();
r = await post(draftPost, '/api/hotel/billing-draft', issueBody(d, { rev: d.body.rev - 1 }));
assert.equal(r.body.error, 'draft-stale');
r = await post(draftPost, '/api/hotel/billing-draft', issueBody(d, { settings: { stayVat: 0 } }));
assert.equal(r.status, 400); assert.equal(r.body.error, 'invoice-vat-invalid'); ok('a stale screen or a 0 % stay rate is refused');

const year = zoneDay(0).slice(0, 4);
r = await post(draftPost, '/api/hotel/billing-draft', issueBody(d));
assert.equal(r.status, 200, JSON.stringify(r.body)); assert.equal(r.body.ok, false);
assert.equal(r.body.invoices.find((i) => i.payer === 'account:acc-agency').error, 'invalid-ice');
assert.equal(r.body.invoices.find((i) => i.payer === 'guest:bk-g1').number, 'F-' + year + '-0001'); ok('an agency with a wrong ICE is refused alone; the guest still gets F-…-0001');
// The ICE is corrected in the directory: the pre-invoice is saved again, then the agency is invoiced.
sql.prepare("UPDATE store_docs SET data = json_set(data, '$.accounts[0].ice', ''), rev = rev + 1 WHERE merchant = 'riad-test' AND feature = 'hotel-commercial'").run();
d = await dossier();
r = await post(draftPost, '/api/hotel/billing-draft', { action: 'save-draft', dossierId: DOSSIER, rev: d.body.rev, sourceDigest: d.body.sourceDigest, directoryRev: d.body.directoryRev, commandId: 'draft-cmd-0003', input: { extras: [], allocations: [], note: 'Groupe TEST KIWI' } });
assert.equal(r.status, 200, JSON.stringify(r.body));
d = await dossier();
r = await post(draftPost, '/api/hotel/billing-draft', issueBody(d));
assert.equal(r.status, 200, JSON.stringify(r.body)); assert.equal(r.body.ok, true, JSON.stringify(r.body));
const byPayer = Object.fromEntries(r.body.invoices.map((i) => [i.payer, i]));
assert.deepEqual(Object.keys(byPayer).sort(), ['account:acc-agency', 'guest:bk-g1']);
assert.equal(byPayer['guest:bk-g1'].number, 'F-' + year + '-0001'); assert.equal(byPayer['guest:bk-g1'].existing, true);
assert.equal(byPayer['account:acc-agency'].number, 'F-' + year + '-0002'); assert.equal(byPayer['account:acc-agency'].existing, false);
assert.equal(byPayer['account:acc-agency'].ttcCents, 100000 + 2 * 2 * 2500); assert.equal(byPayer['guest:bk-g1'].ttcCents, 100000 + 2 * 2 * 2500);
ok('the agency and the guest each get a numbered invoice: 1 000 MAD of nights + 100 MAD of tourist tax');
const row = sql.prepare('SELECT * FROM invoice_docs WHERE id = ?').get(byPayer['account:acc-agency'].id);
const totals = JSON.parse(row.totals), lines = JSON.parse(row.lines), customer = JSON.parse(row.customer);
assert.equal(row.status, 'issued'); assert.equal(customer.name, 'Atlas Voyages SARL'); assert.equal(customer.address, '12 rue Test, Rabat');
assert.deepEqual(totals.byRate.map((x) => x.rate), [10, 0]); assert.equal(totals.byRate[0].baseCents + totals.byRate[0].vatCents + totals.byRate[1].baseCents, totals.ttcCents);
assert.ok(lines.some((l) => /^Taxe de séjour · 4 nuitée/.test(l.description) && l.vatRate === 0));
assert.ok(row.exemption_mention.includes(MENTIONS.tax)); assert.match(row.note, /^Séjour · dossier H-A1, H-G1 · Groupe TEST KIWI/);
ok('the agency invoice prints TVA 10 % and the taxe de séjour as its own 0 % line, with its mention');

r = await post(draftPost, '/api/hotel/billing-draft', issueBody(d));
assert.equal(r.status, 200); assert.ok(r.body.invoices.every((i) => i.existing));
assert.equal(sql.prepare("SELECT COUNT(*) AS n FROM invoice_docs WHERE type = 'invoice'").get().n, 2); ok('issuing again returns the same two invoices, no third number');
d = await dossier();
assert.deepEqual(d.body.invoices.map((i) => i.number).sort(), ['F-' + year + '-0001', 'F-' + year + '-0002']);
assert.deepEqual(d.body.invoiceSettings, { stayVat: 10, serviceVat: 10, touristTaxCents: 2500, touristTaxByType: {} }); ok('the dossier lists its invoices and remembers the hotel’s rates');

// A full credit note cancels the guest invoice; a new one then opens on the next slot.
const guestInv = byPayer['guest:bk-g1'];
r = await post(invoicesPost, '/api/invoices', { action: 'credit-note', id: guestInv.id, reason: 'TEST KIWI erreur de nom' });
assert.equal(r.status, 200, JSON.stringify(r.body));
r = await post(invoicesPost, '/api/invoices', { action: 'issue', id: r.body.doc.id });
assert.equal(r.status, 200, JSON.stringify(r.body)); assert.equal(r.body.doc.number, 'AV-' + year + '-0001');
assert.equal(sql.prepare('SELECT status FROM invoice_docs WHERE id = ?').get(guestInv.id).status, 'cancelled');
r = await post(draftPost, '/api/hotel/billing-draft', issueBody(d, { payers: ['guest:bk-g1'] }));
assert.equal(r.status, 200, JSON.stringify(r.body)); assert.equal(r.body.invoices.length, 1);
assert.equal(r.body.invoices[0].number, 'F-' + year + '-0003'); assert.notEqual(r.body.invoices[0].id, guestInv.id);
d = await dossier(); assert.equal(d.body.invoices.length, 3); ok('a credited invoice stays cancelled; the corrected one takes F-…-0003');


/* ── a guest who changed room, dined, and left all paid (played on 28 Dec 2026) ── */
const MOVED = 'bk-moved', night = quoteRows(-3, 2);
const moved = { ...stay(MOVED, 'H-S1', 'room:my7rwqpe:102', false, 'completed'), pricing: night };
moved.hotel = { ...moved.hotel, dossierId: '', groupName: '', roomSegments: [{ roomId: 'room:my7rwqpe:101', fromDate: zoneDay(-3), toDate: zoneDay(-2), movedAt: now }, { roomId: 'room:my7rwqpe:102', fromDate: zoneDay(-2), toDate: zoneDay(-1) }] };
putStay.run(moved.id, moved.code, moved.resourceId, moved.startAt, moved.endAt, moved.hotel.checkIn, moved.hotel.checkOut, moved.status, moved.customer.name, 500, 1000, JSON.stringify(moved), moved.createdAt, moved.updatedAt);
const dinner = { t: '20:40', serviceAt: at(-2, '20:40'), label: 'Dîner au restaurant', qty: '', amt: 180, src: 'resto' };
const bill = [{ t: '15:00', label: 'Nuitées', amt: 1000, src: 'room', paid: true, paidBy: 'card', paidAt: at(-2, '09:00') }, dinner, { t: '15:00', label: 'Taxe de séjour', amt: 100, src: 'taxe' }];
const setRooms = (folios) => sql.prepare("UPDATE store_docs SET data = ?, rev = rev + 1 WHERE merchant = 'riad-test' AND feature = 'rooms'").run(JSON.stringify({ v: 4, baseRate: 500, roomTypes: [{ id: 'type-dbl', name: 'Double', rate: 500, maxGuests: 2 }], rooms: [101, 102].map((n) => ({ id: 'room:my7rwqpe:' + n, n, typeId: 'type-dbl', status: 'libre' })), folios }));
// The copy left in 101 by the room change, still open; the real bill, closed at the departure with 200 MAD taken in cash.
setRooms([{ room: 101, stayId: MOVED, updatedAt: 10, lines: [dinner] }, { room: 102, stayId: MOVED, updatedAt: 20, closedAt: now - 5000, settlementAmount: 200, settlementMethod: 'cash', lines: bill }]);
// The minibar, charged to the first room before the move; 80 MAD paid at the hotel till.
const event = sql.prepare('INSERT INTO hotel_room_charge_events (merchant,id,kind,sale_id,outlet_id,shift_id,cashier_id,stay_id,room_id,amount_cents,occurred_ts) VALUES (?,?,?,?,?,?,?,?,?,?,?)');
const sale = sql.prepare('INSERT INTO sales (id,merchant,amount,amount_cents,method,label,ts) VALUES (?,?,?,?,?,?,?)');
sale.run('sale-minibar', 'riad-test', 80, 8000, 'room', 'Minibar', at(-3, '22:00')); event.run('riad-test', 'charge:minibar', 'room-charge', 'sale-minibar', 'bar', 'sh1', 'c1', MOVED, 'room:my7rwqpe:101', 8000, at(-3, '22:00'));
sale.run('sale-till', 'riad-test', 80, 8000, 'card', 'Séjour', at(-1, '10:00')); event.run('riad-test', 'stay-payment:sale-till', 'stay-payment', 'sale-till', 'bar', 'sh1', 'c1', MOVED, 'room:my7rwqpe:102', 8000, at(-1, '10:00'));
const one = async () => { const x = await draftGet({ env, request: new Request('https://kiwi.test/api/hotel/billing-draft?merchant=riad-test&dossierId=' + MOVED, { headers: { Cookie: cookie } }) }); return { status: x.status, body: await x.json() }; };
let m = await one(); assert.equal(m.status, 200, JSON.stringify(m.body));
const dinners = m.body.source.lines.filter((l) => l.label === 'Dîner au restaurant');
assert.equal(dinners.length, 1); assert.equal(dinners[0].amountCents, 18000); assert.equal(dinners[0].date, zoneDay(-2)); ok('the dinner is on the pre-invoice once, though the room change left a copy of the bill');
const saveMoved = (rev, cmd) => post(draftPost, '/api/hotel/billing-draft', { action: 'save-draft', dossierId: MOVED, rev, sourceDigest: m.body.sourceDigest, directoryRev: m.body.directoryRev, commandId: cmd, input: { extras: [], allocations: [], note: '' } });
r = await saveMoved(m.body.rev, 'draft-cmd-moved1'); assert.equal(r.status, 200, JSON.stringify(r.body)); m = await one();
const issueMoved = () => post(draftPost, '/api/hotel/billing-draft', { action: 'issue-invoices', dossierId: MOVED, rev: m.body.rev, settings: { stayVat: 10, serviceVat: 10, touristTaxCents: 2500 } });
r = await issueMoved(); assert.equal(r.status, 200, JSON.stringify(r.body)); assert.equal(r.body.ok, true, JSON.stringify(r.body));
const [inv] = r.body.invoices, doc = sql.prepare('SELECT * FROM invoice_docs WHERE id = ?').get(inv.id), said = JSON.parse(doc.lines).map((l) => l.description);
assert.ok(said.some((x) => /· Ch\. 102 ·/.test(x)), said.join(' | ')); assert.ok(!said.some((x) => /my7rwqpe/.test(x)), said.join(' | ')); ok('the invoice says « Ch. 102 », never the code of the room');
assert.equal(said.filter((x) => /Dîner au restaurant/.test(x)).length, 1); assert.equal(doc.ttc_cents, 100000 + 18000 + 8000 + 10000); ok('nights, dinner, minibar and tourist tax: 1 360 MAD');
const paidRows = () => sql.prepare('SELECT method, amount_cents AS c, date FROM invoice_payments WHERE doc_id = ? ORDER BY amount_cents DESC').all(inv.id).map((x) => ({ ...x }));
assert.deepEqual(paidRows().map((x) => [x.method, x.c]), [['card', 100000], ['cash', 20000], ['card', 8000]]); assert.equal(paidRows()[0].date, zoneDay(-2));
assert.equal(inv.balanceCents, 136000 - 128000); ok('what the guest gave is on the invoice, by its own method and day; the 80 MAD nobody recorded stay to pay');
r = await issueMoved(); assert.equal(r.body.invoices[0].existing, true); assert.equal(paidRows().length, 3); ok('issuing again adds no payment');
sql.prepare('DELETE FROM invoice_payments WHERE doc_id = ?').run(inv.id); sql.prepare("INSERT INTO invoice_payments (id,merchant,doc_id,amount_cents,date,method,created_ts) VALUES ('pay_by_hand','riad-test',?,50000,?,'cash',?)").run(inv.id, zoneDay(-1), now);
r = await issueMoved(); assert.equal(paidRows().length, 1); assert.equal(r.body.invoices[0].balanceCents, 86000); ok('a payment typed by hand is never counted a second time');
// A line added to the bill after the pre-invoice was saved makes it stale; a payment alone does not.
const digest = (await one()).body.sourceDigest;
setRooms([{ room: 102, stayId: MOVED, updatedAt: 30, closedAt: now - 5000, settlementAmount: 200, settlementMethod: 'cash', lines: bill.map((l) => ({ ...l, paid: true })) }]); assert.equal((await one()).body.sourceDigest, digest);
setRooms([{ room: 102, stayId: MOVED, updatedAt: 40, lines: [...bill, { label: 'Spa', amt: 90, src: 'spa', serviceAt: now }] }]); assert.notEqual((await one()).body.sourceDigest, digest); ok('a spa added later asks to save the pre-invoice again');

/* ── the panel ── */
const paint = (data) => panelHtml({ data, tx: (s, v) => String(s).replace(/\{(\w+)\}/g, (_, k) => v?.[k] ?? ''), lang: () => 'fr', money: (c) => (c / 100).toFixed(2) });
let html = paint(d.body);
assert.match(html, /F-\d{4}-0003/); assert.match(html, /data-hx-invoice-open/); assert.match(html, /Annulée par avoir/); assert.doesNotMatch(html, /data-hx-invoice-issue/);
ok('the panel lists the numbered invoices, the credited one marked, with nothing left to issue');
html = paint({ ...d.body, invoices: [] });
assert.match(html, /Émettre les factures · 2 payeur\(s\)/); assert.match(html, /<option value="10" selected>/); assert.match(html, /value="25.00"/);
html = paint({ ...d.body, invoices: [], source: { ...d.body.source, rooms: d.body.source.rooms.map((r, i) => i ? { ...r, status: 'checked_in' } : r) } });
assert.match(html, /Facturable après le départ de toutes les chambres : H-G1/); assert.doesNotMatch(html, /data-hx-invoice-issue/);
ok('before any invoice the form offers both payers with the remembered rates; a room in house holds it back');
const mod = fs.readFileSync(new URL('../assets/hotel/stay-invoice.mjs', import.meta.url), 'utf8');
const keys = [...new Set([...mod.matchAll(/\btx\('((?:[^'\\]|\\.)*)'/g)].map((m) => m[1]))];
const vars = (x) => [...String(x).matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join(',');
const langFile = fs.readFileSync(new URL('../assets/hotel-language.js', import.meta.url), 'utf8');
for (const k of keys) { if (!T[k]) { assert.ok(langFile.includes(JSON.stringify(k) + ': { en: '), 'missing EN/AR: ' + k); continue; } assert.ok(T[k].en && T[k].ar, 'missing EN/AR: ' + k); assert.equal(vars(T[k].en), vars(k), k); assert.equal(vars(T[k].ar), vars(k), k); }
assert.ok(!/—/.test(mod), 'no em dash in the module');
ok(keys.length + ' strings of the invoice panel read in English and Arabic');
console.log(`hotel-stay-invoice-test: ${checks} checks green`);
