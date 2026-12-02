#!/usr/bin/env node
/* Scorecard « Taxe de séjour » (2 Dec 2026). The till charged 27 MAD per adult per night
 * and the dashboard's demo 25, whatever the hotel's commune had decided; there was no
 * register, only a toast. Now, on the real functions and schema.sql:
 *  - the hotel sets its rate (and one per room type if it wants) once, server-side;
 *  - the guests taxed are the party minus the guests the reception marked exempt
 *    (no age rule: docs/specs/HOTEL_TOURISM_REPORTING_SPEC.md §5 keeps it frozen);
 *  - the paired till reads the rate, never the statement; the owner gets the month's
 *    internal statement in JSON and CSV, nights split at the month's edge;
 *  - the stay invoice adds one 0 % line per rate, exempt guests left out;
 *  - the till's board hands nights, guests and taxed guests to the check-in, and
 *    pos-hotel.js charges the hotel's rate (27 only on the demo). */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { DatabaseSync } from 'node:sqlite';
import { makeSession, sessionCookie } from '../functions/auth/_lib.js';
import { normRates, rateCents, taxablePersons, nightsInMonth, monthStatement, stayTax } from '../functions/api/_rules-tourist-tax.js';
import { onRequestGet as taxGet, onRequestPost as taxPost, statementCsv } from '../functions/api/hotel/tourist-tax.js';
import { onRequestGet as staysGet, onRequestPost as staysPost } from '../functions/api/hotel/stays.js';
import { stayOptions } from '../functions/api/hotel/_stay-options.js';
import { stayInvoiceLines } from '../functions/api/hotel/_stay-invoice.js';
import { resetTableStateCacheForTests } from '../functions/api/hotel/_stay-events.js';

let checks = 0; const ok = (m) => { checks++; console.log('  ✓ ' + m); };

/* ── the rule ── */
assert.deepEqual(normRates({ touristTaxCents: 2500, touristTaxByType: { ste: 4000, bad: -1, big: 100001 } }), { defaultCents: 2500, byType: { ste: 4000 } });
assert.equal(rateCents({ defaultCents: 2500, byType: { ste: 4000 } }, 'ste'), 4000); assert.equal(rateCents({ defaultCents: 2500, byType: { ste: 4000 } }, 'dbl'), 2500);
assert.equal(rateCents({ defaultCents: 2500, byType: { ste: 0 } }, 'ste'), 0, 'a type can be set to no tax');
assert.equal(rateCents(null, 'x'), 0, 'a hotel that set nothing charges nothing');
assert.equal(taxablePersons(3, 1), 2); assert.equal(taxablePersons(2, 5), 0); assert.equal(taxablePersons('x', 0), 0);
assert.deepEqual(stayTax({ partySize: 4, serviceId: 'ste', hotel: { nights: 3, taxExempt: 2 } }, { defaultCents: 2500, byType: { ste: 4000 } }), { nights: 3, persons: 2, personNights: 6, rateCents: 4000, cents: 24000 });
assert.equal(stayTax({ partySize: 2, hotel: { nights: 1, dayUse: true } }, { defaultCents: 2500 }).cents, 0, 'day use carries no tax');
ok('rate per hotel and per room type, exempt guests left out, nothing set means nothing charged');
assert.equal(nightsInMonth('2026-10-30', '2026-11-03', '2026-10'), 2); assert.equal(nightsInMonth('2026-10-30', '2026-11-03', '2026-11'), 2);
assert.equal(nightsInMonth('2026-12-31', '2027-01-01', '2026-12'), 1); assert.equal(nightsInMonth('2026-11-03', '2026-11-03', '2026-11'), 0);
assert.equal(nightsInMonth('2026-02-27', '2026-03-02', '2026-02'), 2); assert.equal(nightsInMonth('bad', '2026-03-02', '2026-02'), 0);
ok('a night belongs to the date it starts: a stay across the month edge is split');
const st = monthStatement([
  { id: 'b', code: 'H-B', status: 'completed', partySize: 2, serviceId: 'dbl', customer: { name: 'B' }, hotel: { checkIn: '2026-11-10', checkOut: '2026-11-12', roomTypeName: 'Double' } },
  { id: 'a', code: 'H-A', status: 'checked_in', partySize: 3, serviceId: 'ste', customer: { name: 'A' }, hotel: { checkIn: '2026-10-30', checkOut: '2026-11-02', taxExempt: 1, roomTypeName: 'Suite' } },
  { id: 'c', code: 'H-C', status: 'cancelled', partySize: 2, customer: { name: 'C' }, hotel: { checkIn: '2026-11-05', checkOut: '2026-11-06' } },
  { id: 'd', code: 'H-D', status: 'requested', partySize: 2, customer: { name: 'D' }, hotel: { checkIn: '2026-11-05', checkOut: '2026-11-06' } },
  { id: 'e', code: 'H-E', status: 'completed', partySize: 2, customer: { name: 'E' }, hotel: { checkIn: '2026-11-05', checkOut: '2026-11-05', dayUse: true } },
  { id: 'f', code: 'H-F', status: 'completed', partySize: 2, customer: { name: 'F' }, hotel: { checkIn: '2026-12-01', checkOut: '2026-12-03' } },
], '2026-11', { defaultCents: 2500, byType: { ste: 4000 } });
assert.deepEqual(st.rows.map((r) => [r.code, r.nights, r.persons, r.personNights, r.rateCents, r.cents]), [['H-A', 1, 2, 2, 4000, 8000], ['H-B', 2, 2, 4, 2500, 10000]]);
assert.equal(st.personNights, 6); assert.equal(st.cents, 18000);
ok('the month statement: one row per stay that slept there, in arrival order, cancelled, unconfirmed, day-use and other months left out');

/* ── the invoice: one 0 % line per rate ── */
const draft = { lines: [
  { id: 'stay:s1:d1', kind: 'lodging', stayId: 's1', label: 'Suite', roomId: 'room:1', date: '2026-11-01', occupants: 3, amountCents: 60000, payer: 'guest:x' },
  { id: 'stay:s1:d2', kind: 'lodging', stayId: 's1', label: 'Suite', roomId: 'room:1', date: '2026-11-02', occupants: 3, amountCents: 60000, payer: 'guest:x' },
  { id: 'stay:s2:d1', kind: 'lodging', stayId: 's2', label: 'Double', roomId: 'room:2', date: '2026-11-01', occupants: 2, amountCents: 40000, payer: 'guest:x' },
], payers: [{ id: 'guest:x', amountCents: 160000 }] };
const info = new Map([['s1', { typeId: 'ste', exempt: 1 }], ['s2', { typeId: 'dbl', exempt: 0 }]]);
const built = stayInvoiceLines(draft, 'guest:x', { stayVat: 10, serviceVat: 10, touristTaxCents: 2500, touristTaxByType: { ste: 4000 } }, info);
const tax = built.lines.filter((l) => /^Taxe de séjour/.test(l.description));
assert.deepEqual(tax.map((l) => [l.qty, l.unitHT, l.vatRate]), [[4, 4000, 0], [2, 2500, 0]]);
assert.equal(tax[0].description, 'Taxe de séjour · 4 nuitée(s) × 40,00 MAD');
const noInfo = stayInvoiceLines(draft, 'guest:x', { stayVat: 10, serviceVat: 10, touristTaxCents: 2500 });
assert.deepEqual(noInfo.lines.filter((l) => /^Taxe/.test(l.description)).map((l) => [l.qty, l.unitHT]), [[8, 2500]], 'without stay facts: every occupant at the hotel rate, as before');
assert.throws(() => stayInvoiceLines(draft, 'guest:x', { touristTaxCents: 2500, touristTaxByType: { ste: 20001 } }), /invoice-tourist-tax-invalid/);
ok('the stay invoice: one 0 % line per rate, exempt guests left out, an absurd type rate refused');

/* ── the routes, on schema.sql ── */
const sql = new DatabaseSync(':memory:');
sql.exec(fs.readFileSync(new URL('../schema.sql', import.meta.url), 'utf8'));
const now = Date.now(), secret = 'hotel-tourist-tax-test-secret-01';
sql.prepare('INSERT INTO accounts (id,email,name,business,salt,hash,created_ts) VALUES (?,?,?,?,?,?,?)').run('acc-hotel', 'owner@test.ma', 'Owner', 'Riad Test', 's', 'h', now);
sql.prepare('INSERT INTO merchant_config (merchant,features,type,account_id,name,status,till_epoch,updated_ts) VALUES (?,?,?,?,?,?,?,?)').run('riad-test', '{}', 'hotel', 'acc-hotel', 'Riad Test', 'active', 0, now);
const ins = sql.prepare('INSERT INTO store_docs (merchant,feature,data,rev,updated_ts) VALUES (?,?,?,?,?)');
ins.run('riad-test', 'reservations', JSON.stringify({ v: 1, settings: { published: true, confirmation: 'instant', minNoticeMinutes: 0, windowDays: 365 }, services: [], resources: [], blocked: [], bookings: [] }), 1, now);
ins.run('riad-test', 'rooms', JSON.stringify({ v: 4, baseRate: 700, roomTypes: [{ id: 'type-atlas', name: 'Atlas', rate: 850, maxGuests: 3 }], rooms: [{ id: 'room:101', n: 101, typeId: 'type-atlas', status: 'libre' }, { id: 'room:102', n: 102, typeId: 'type-atlas', status: 'libre' }], folios: [] }), 1, now);
ins.run('riad-test', 'hotel-invoice-settings', JSON.stringify({ stayVat: 20, serviceVat: 10, touristTaxCents: 0 }), 1, now);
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
const env = { DB, AUTH_SECRET: secret };
const owner = sessionCookie(await makeSession('acc-hotel', secret)).split(';')[0];
const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
const till = 'kiwi_till=' + Array.from(new Uint8Array(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode('kiwi-till-v1:riad-test'))), (v) => v.toString(16).padStart(2, '0')).join('');
const get = async (fn, path, cookie) => { const r = await fn({ env, request: new Request('https://kiwi.test' + path, { headers: cookie ? { Cookie: cookie } : {} }) }); return { status: r.status, type: r.headers.get('Content-Type') || '', text: await r.text() }; };
const post = async (fn, path, body, cookie = owner) => { const r = await fn({ env, request: new Request('https://kiwi.test' + path, { method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: cookie }, body: JSON.stringify({ merchant: 'riad-test', ...body }) }) }); return { status: r.status, body: await r.json() }; };

let r = await get(taxGet, '/api/hotel/tourist-tax?merchant=riad-test', till);
assert.equal(r.status, 200); assert.deepEqual(JSON.parse(r.text).rates, { defaultCents: 0, byType: {} }); assert.deepEqual(JSON.parse(r.text).types, [{ id: 'type-atlas', name: 'Atlas' }]);
assert.equal((await get(taxGet, '/api/hotel/tourist-tax?merchant=riad-test')).status, 401);
let p = await post(taxPost, '/api/hotel/tourist-tax', { action: 'rates', defaultCents: 2500, byType: { 'type-atlas': 3000 } }, till);
assert.equal(p.status, 401, 'a paired till cannot set the rate');
p = await post(taxPost, '/api/hotel/tourist-tax', { action: 'rates', defaultCents: 2500, byType: { 'type-atlas': 3000 } });
assert.equal(p.status, 200); assert.deepEqual(p.body.rates, { defaultCents: 2500, byType: { 'type-atlas': 3000 } });
const saved = JSON.parse(sql.prepare("SELECT data FROM store_docs WHERE merchant='riad-test' AND feature='hotel-invoice-settings'").get().data);
assert.equal(saved.stayVat, 20, 'the VAT rates of the invoice settings are kept');
assert.equal((await post(taxPost, '/api/hotel/tourist-tax', { action: 'rates', defaultCents: 20001, byType: {} })).status, 400);
assert.equal((await post(taxPost, '/api/hotel/tourist-tax', { action: 'other' })).status, 400);
r = await get(taxGet, '/api/hotel/tourist-tax?merchant=riad-test', till);
assert.deepEqual(JSON.parse(r.text).rates, { defaultCents: 2500, byType: { 'type-atlas': 3000 } });
ok('the owner sets the rate (VAT kept, an absurd one refused); the paired till reads it and cannot change it');

/* stays carry the exempt count, clamped to the party, kept when an edit does not send it */
const day = (n) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);
const stayBody = { action: 'save', clientRef: 'staff-tax-0001', roomTypeId: 'type-atlas', checkIn: day(-1), checkOut: day(2), partySize: 3, taxExempt: 1, channel: 'direct', status: 'confirmed', customer: { name: 'TEST KIWI Famille', phone: '0612345678', email: '' } };
p = await post(staysPost, '/api/hotel/stays', stayBody);
assert.equal(p.status, 200, JSON.stringify(p.body)); const stayId = p.body.booking.id;
const edit = async (body) => { const res = await post(staysPost, '/api/hotel/stays', { ...body, id: stayId, expectedUpdatedAt: p.body.booking.updatedAt }); assert.equal(res.status, 200, JSON.stringify(res.body)); p = res; return res; };
assert.equal(p.body.booking.hotel.taxExempt, 1);
await edit({ ...stayBody, taxExempt: 9 });
assert.equal(p.body.booking.hotel.taxExempt, 3, 'at most the party');
const { taxExempt: _drop, ...noExempt } = stayBody;
await edit({ ...noExempt, note: 'edit' });
assert.equal(p.body.booking.hotel.taxExempt, 3, 'an edit that does not send it keeps it');
await edit({ ...stayBody, taxExempt: 0 });
assert.equal(p.body.booking.hotel.taxExempt, undefined, 'back to zero: no field');
assert.deepEqual(stayOptions({ taxExempt: 2 }).taxExempt, 2); assert.equal('taxExempt' in stayOptions({ taxExempt: -1 }), false);
await edit({ ...stayBody, taxExempt: 1 });
ok('a stay keeps the guests marked exempt: at most the party, kept by an edit that does not send it, gone at zero');

r = await get(staysGet, '/api/hotel/stays?merchant=riad-test&from=' + day(-1) + '&to=' + day(-1), till);
const tillStay = JSON.parse(r.text).stays.find((s) => s.id === stayId);
assert.equal(tillStay.partySize, 3); assert.equal(tillStay.hotel.nights, 3); assert.equal(tillStay.hotel.taxExempt, 1); assert.equal(tillStay.serviceId, 'type-atlas');
assert.ok(!r.text.includes('0612345678'), 'the till projection still carries no phone');
ok('the paired till sees the party, the nights and the exempt guests, and still no contact details');

/* the month statement, owner only, JSON and CSV */
const month = day(-1).slice(0, 7);
assert.equal((await get(taxGet, '/api/hotel/tourist-tax?merchant=riad-test&month=' + month, till)).status, 401, 'the till never reads the statement');
assert.equal((await get(taxGet, '/api/hotel/tourist-tax?merchant=riad-test&month=2026-13', owner)).status, 400);
r = await get(taxGet, '/api/hotel/tourist-tax?merchant=riad-test&month=' + month, owner);
const stm = JSON.parse(r.text).statement, row = stm.rows.find((x) => x.stayId === stayId);
assert.equal(row.persons, 2); assert.equal(row.rateCents, 3000); assert.equal(row.nights, nightsInMonth(day(-1), day(2), month));
assert.equal(stm.cents, stm.rows.reduce((t, x) => t + x.cents, 0));
r = await get(taxGet, '/api/hotel/tourist-tax?merchant=riad-test&month=' + month + '&format=csv', owner);
assert.match(r.type, /text\/csv/); assert.ok(r.text.startsWith('Code;Statut;Client;'), 'the decoder reads the BOM away');
assert.ok(r.text.includes('TEST KIWI Famille') && /Total;.*;\d+,\d\d\r\n$/.test(r.text));
const csv = statementCsv({ rows: [{ code: '=HYPERLINK("x")', status: 'completed', guest: 'A;B', roomType: '', checkIn: '', checkOut: '', partySize: 1, exempt: 0, persons: 1, nights: 1, personNights: 1, rateCents: 2500, cents: 2500 }], personNights: 1, cents: 2500 });
assert.ok(csv.startsWith('\uFEFF'), 'Excel opens the accents right'); assert.ok(csv.includes('"\'=HYPERLINK(""x"")"') && csv.includes('"A;B"'), 'a formula is neutralised, a separator quoted');
ok('the owner downloads the month’s internal statement (JSON and CSV, formulas neutralised); the till never reads it');

/* ── the till ── */
const posHotel = fs.readFileSync('assets/pos-hotel.js', 'utf8');
assert.doesNotMatch(posHotel, /TPT \* st\.adults|\$\{TPT\} MAD/, 'no fixed 27 on a real folio');
assert.match(posHotel, /const TPT = 27, tpt = \(st\) => \{ const t = BOARD_READ\.tax; if \(DEMO_HOTEL\) return TPT;/);
const tpt = new Function('BOARD_READ', 'DEMO_HOTEL', 'ROOMS', posHotel.match(/const TPT = 27, tpt = [^\n]+/)[0] + '\nreturn { tpt, taxed };');
const real = tpt({ tax: { defaultCents: 2500, byType: { ste: 4000 } } }, false, { 1: { type: 'ste' }, 2: { type: 'dbl' } });
assert.equal(real.tpt({ room: 1 }), 40); assert.equal(real.tpt({ room: 2 }), 25); assert.equal(real.taxed({ adults: 2 }), 2); assert.equal(real.taxed({}), 0);
assert.equal(tpt({}, false, {}).tpt({ room: 1 }), 0, 'a real hotel whose rate is not read yet charges nothing');
assert.equal(tpt({}, true, {}).tpt({ room: 1 }), 27, 'the demo keeps its 27');
ok('the till charges the hotel’s rate per room type (27 on the demo only, 0 before the first read)');

const board = fs.readFileSync('assets/pos-hotel/stays-board.js', 'utf8');
const listeners = {}, store = new Map(), calls = [];
const ctx = { console, Date, JSON, Math, Object, Array, Promise, encodeURIComponent,
  document: { addEventListener: (k, f) => { listeners[k] = f; }, dispatchEvent() {} },
  localStorage: { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) },
  fetch: async (url) => { calls.push(url); if (/tourist-tax/.test(url)) return { ok: true, json: async () => ({ rates: { defaultCents: 2500, byType: {} } }) }; return { ok: true, json: async () => ({ stays: [{ id: 's1', resourceId: 'room:1', status: 'confirmed', partySize: 3, serviceId: 't', customer: { name: 'G' }, hotel: { checkIn: '2026-12-02', checkOut: '2026-12-05', nights: 3, taxExempt: 1 } }] }) }; },
};
ctx.window = { KiwiCloudDoc: { currentSlug: () => 'riad-test' }, KiwiDayReport: { businessDay: () => '2026-12-02' } };
vm.createContext(ctx); vm.runInContext(board, ctx);
const arrivals = [], meta = { at: 0, failing: false };
await listeners['kiwi-hotel-board-refresh']({ detail: { demo: false, arrivals, departures: [], rooms: { 1: { id: 'room:1', n: 1 } }, meta, onChange() {} } });
assert.equal(arrivals.length, 1); assert.equal(arrivals[0].pax, 3); assert.equal(arrivals[0].adults, 2); assert.equal(arrivals[0].nights, 3);
assert.deepEqual(JSON.parse(JSON.stringify(meta.tax)), { defaultCents: 2500, byType: {} }); assert.ok(store.get('kiwiHotelTaxRates:riad-test'));
await listeners['kiwi-hotel-board-refresh']({ detail: { demo: false, arrivals, departures: [], rooms: { 1: { id: 'room:1', n: 1 } }, meta, onChange() {} } });
assert.equal(calls.filter((u) => /tourist-tax/.test(u)).length, 1, 'the rate is read again only after 10 minutes');
ok('the till board hands the check-in its nights, guests and taxed guests, and keeps the hotel’s rate for offline use');

/* ── the dashboard card ── */
const card = await import('../assets/hotel/tourist-tax-card.js');
assert.equal(card.centsOf('25'), 2500); assert.equal(card.centsOf(' 27,5 '), 2750); assert.equal(card.centsOf('12.05'), 1205);
assert.equal(card.centsOf(''), null); assert.ok(Number.isNaN(card.centsOf('-3'))); assert.ok(Number.isNaN(card.centsOf('1,234')));
assert.equal(card.previousMonth(new Date(2026, 0, 15).getTime()), '2025-12'); assert.equal(card.previousMonth(new Date(2026, 2, 31).getTime()), '2026-02');
for (const [fr, row] of Object.entries(card.WORDS)) { assert.ok(row[0] && row[1] && /[\u0600-\u06FF]/.test(row[1]), fr); assert.doesNotMatch(fr + row.join(''), /\u2014/); }
const mountSrc = fs.readFileSync('assets/hotel/tourist-tax-mount.js', 'utf8');
assert.match(mountSrc, /KiwiEnv\.isReal/); assert.match(mountSrc, /audit\.after\(host\)/); assert.match(fs.readFileSync('assets/pages/dashboard-loader.js', 'utf8'), /'assets\/hotel\/tourist-tax-mount\.js\?v=\d+'/);
const hosts = [];
const fakeHost = () => { const h = { innerHTML: '', removed: false, remove() { this.removed = true; }, querySelector: () => null, querySelectorAll: () => [] }; hosts.push(h); return h; };
const denied = async () => ({ ok: false, status: 401, json: async () => ({ error: 'unauthorized' }) });
let probes = 0; card.mount(fakeHost(), { slug: 'riad-x', fetch: async (...a) => { probes++; return denied(...a); } });
await new Promise((res) => setTimeout(res, 10));
assert.ok(hosts[0].removed, 'a reception login, not the owner: no card');
assert.equal(card.mount(fakeHost(), { slug: 'riad-x', fetch: async () => { probes++; return denied(); } }), null); assert.equal(probes, 1, 'refused once, never asked again on the next repaint');
ok('the dashboard card reads amounts as the owner types them, words in EN and AR, real hotels only, hidden and silent for anyone but the owner');

console.log(`hotel-tourist-tax-test: ${checks} checks green`);
