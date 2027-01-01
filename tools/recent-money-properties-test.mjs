#!/usr/bin/env node
/* Random tickets and random evenings on the money code written at the end of December 2026, which the other
 * *-properties suites do not reach. A failure is shrunk to the smallest case and printed with its seed.
 *   · a till sale, its invoice, its paper and its electronic file all say the same centimes;
 *   · an invoice bears the shop's day, not the computer's;
 *   · a hotel guest who changes rooms keeps one bill, each line on it once, whatever an old tablet brings back.
 *
 *   node tools/recent-money-properties-test.mjs       KIWI_PROPERTY_RUNS=5000 digs deeper, KIWI_PROPERTY_SEED=1 elsewhere */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { ublDocument, saleInvoiceDoc } from '../assets/invoicing/ubl.mjs';
import * as zoneLaw from '../functions/api/_zone-law.js';

const ROOT = process.env.KIWI_ROOT || path.resolve(import.meta.dirname, '..'), read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
let fc; try { fc = createRequire(path.join(ROOT, 'app/package.json'))('fast-check'); } catch { console.log('○ skip fast-check unavailable (npm --prefix app ci), recent money properties not executed'); process.exit(0); }
const RUNS = Number(process.env.KIWI_PROPERTY_RUNS) || 400, SEED = process.env.KIWI_PROPERTY_SEED ? Number(process.env.KIWI_PROPERTY_SEED) : 20270101; let passed = 0, failed = 0;
function strict(label, property, examples = []) { const r = fc.check(property, { numRuns: RUNS, seed: SEED, examples }); if (r.failed) { failed++; console.error(`✗ ${label}\n  smallest case: ${fc.stringify(r.counterexample)}\n  seed ${r.seed}, path ${r.counterexamplePath}\n  ${String(r.errorInstance && r.errorInstance.message || r.error).split('\n').slice(0, 12).join('\n  ')}`); } else { passed++; console.log('✓ ' + label); } }
const sum = (xs) => xs.reduce((a, b) => a + b, 0), cents = (mad) => Math.round(mad * 100);

/* ── the sale, its invoice, its file ── */
const win = { KiwiReceipt: { business: () => ({ name: 'Café Test', ice: '001234567000089' }), config: () => ({}) }, document: { baseURI: 'https://kiwi.test/' } }, KI = new Function('window', 'document', 'localStorage', read('assets/invoice.js') + '; return window.KiwiInvoice;')(win, win.document, { getItem: () => null, setItem() {} });
const all = (xml, tag) => [...xml.matchAll(new RegExp(`<cbc:${tag}(?: [^>]*)?>([^<]*)<`, 'g'))].map((m) => m[1]), toCents = (s) => { assert.match(s, /^\d+\.\d{2}$/, 'an amount is written with two decimals, never negative'); return Number(s.replace('.', '')); };
const rateArb = fc.constantFrom(0, 7, 10, 14, 20), lineArb = fc.record({ n: fc.constantFrom('Thé', 'Tajine <poulet>', 'Tissu', "L'eau & gaz"), milli: fc.oneof(fc.integer({ min: 1, max: 9 }).map((x) => x * 1000), fc.integer({ min: 1, max: 9999 })), c: fc.integer({ min: 0, max: 900000 }) });
const saleArb = fc.record({ rate: rateArb, lines: fc.array(lineArb, { maxLength: 40 }), cut: fc.integer({ min: 0, max: 10000 }), extra: fc.constantFrom(0, 0, 0, 1, 50), method: fc.constantFrom('cash', 'card', 'tpe', 'cheque', 'credit') });
const sell = (s) => { const full = sum(s.lines.map((l) => l.c)), paid = Math.max(s.lines.length ? 0 : 500, full - Math.floor(full * s.cut / 10000) + s.extra); return { paid, sale: { id: 's', ref: 'T-1', ts: 1798761600000, amountCents: paid, method: s.method, lines: s.lines.map((l) => ({ n: l.n, q: l.milli / 1000, t: l.c / 100 })) } }; };
strict('the invoice of a sale: what was received, to the centime, in its lines, its VAT and its total', fc.property(saleArb, (s) => {
  const { paid, sale } = sell(s), d = KI.build(sale, { tvaRate: s.rate, number: 'F-2027-0001' });
  assert.equal(cents(d.totals.ttc), paid, 'total'); assert.equal(cents(d.totals.ht) + cents(d.totals.tva), paid, 'before tax + tax'); assert.ok(d.totals.ht >= 0 && d.totals.tva >= 0);
  assert.equal(sum(d.lines.map((l) => cents(l.totalTTC))), paid, 'the lines read down to the total'); if (paid) assert.ok(KI.html(d).includes(KI.amountWords.arreteFr('invoice', paid)), 'in words');
}));
strict('its electronic file says the same, line by line, with no negative amount', fc.property(saleArb, (s) => {
  const { paid, sale } = sell(s), d = KI.build(sale, { tvaRate: s.rate, number: 'F-2027-0001' }), xml = ublDocument(saleInvoiceDoc(d, '2027-01-01'));
  const ht = cents(d.totals.ht), monetary = xml.slice(xml.indexOf('<cac:LegalMonetaryTotal>'), xml.indexOf('</cac:LegalMonetaryTotal>')), lines = xml.split(/<cac:InvoiceLine>/).slice(1), off = all(monetary, 'AllowanceTotalAmount').map(toCents)[0] || 0;
  assert.equal(toCents(all(monetary, 'PayableAmount')[0]), paid); assert.equal(toCents(all(monetary, 'TaxExclusiveAmount')[0]), ht); assert.equal(sum(lines.map((l) => toCents(all(l, 'LineExtensionAmount')[0]))) - off, ht, 'lines less the discount');
  all(xml, 'TaxAmount').forEach((a) => assert.equal(toCents(a), paid - ht)); lines.forEach((l) => { const q = Number(all(l, 'InvoicedQuantity')[0]), p = Number(all(l, 'PriceAmount')[0]); assert.ok(q > 0 && Math.abs(q * p - toCents(all(l, 'LineExtensionAmount')[0]) / 100) < 0.005 + q * 1e-6, `${q} × ${p}`); });
}));

/* The page loads the clock law before anything else; here its server twin stands in (zone-law-test keeps the two equal). */
globalThis.KiwiZoneLaw = zoneLaw; const device = process.env.TZ;
strict('an invoice bears the shop\'s day and hour, whatever computer prints it', fc.property(fc.integer({ min: Date.UTC(2026, 9, 1) / 6e4, max: Date.UTC(2029, 0, 2) / 6e4 }), fc.constantFrom('Africa/Casablanca', 'Europe/Paris', 'America/Montreal', 'Asia/Tokyo'), (minute, zone) => {
  process.env.TZ = zone; const html = KI.html(KI.build({ id: 's', ref: 'T-1', ts: minute * 6e4, amountCents: 1000, method: 'cash', lines: [{ n: 'Thé', q: 1, t: 10 }] }, { tvaRate: 20, number: 'F-1' })), iso = new Date(minute * 6e4).toISOString(); // Morocco is on UTC since 20 September 2026
  assert.ok(html.includes(`${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)} à ${iso.slice(11, 16)}`), `${iso} printed from ${zone}: ${(/Vente du[^<]*<\/strong>([^<]*)/.exec(html) || [])[1]}`);
}), [[Date.UTC(2026, 11, 31, 23, 30) / 6e4, 'Europe/Paris']]); // a number of 2026, dated 2027
if (device === undefined) delete process.env.TZ; else process.env.TZ = device;

/* ── the hotel bill ── */
const hotel = { console }; new Function('window', read('assets/hotel/bills.js') + '\n' + read('assets/hotel/model.js'))(hotel); const S = hotel.__kiwiHotelSections, bills = S.bills(), model = S.model(new Proxy({}, { get: (_, k) => (/^[A-Z_]+$/.test(String(k)) ? [] : () => '') }));
const ROOMS = [101, 102, 103], START = Date.now() - 864e5;
const rooms = () => Object.fromEntries(ROOMS.map((n) => [n, { id: 'room:' + n, n, updatedAt: 1 }])), fresh = () => ({ rooms: rooms(), folios: {}, closedFolios: [] }), copy = (x) => structuredClone(x);
const toDoc = (st) => ({ rooms: Object.values(st.rooms), folios: st.closedFolios.concat(Object.values(st.folios)) }), toState = (doc) => ({ rooms: rooms(), folios: Object.fromEntries(doc.folios.filter((f) => !f.closedAt).map((f) => [f.room, f])), closedFolios: doc.folios.filter((f) => f.closedAt) });
/* One evening: a desk always on line, and an old tablet whose copy dates from some earlier moment. */
function evening(steps) {
  let t = START, server = fresh(), id = 0; const stamp = () => (t += 1000), stays = new Map(), truth = new Map(), old = [];
  const join = (mine) => { server = toState(bills.merge(model.cuMerge, toDoc(mine), toDoc(server))); }, follow = () => { const st = copy(server); bills.follow(st, stays, stamp); join(st); }, free = () => ROOMS.filter((n) => ![...stays.values()].some((b) => b.status === 'checked_in' && b.resourceId === 'room:' + n)), roomOf = (g) => Number(stays.get(g).resourceId.slice(5)), here = () => [...stays].filter(([, b]) => b.status === 'checked_in').map(([g]) => g);
  for (const [what, a, b] of steps) { const guests = here(), g = guests[a % (guests.length || 1)], spare = free();
    if (what === 'arrive' && spare.length) { const n = spare[a % spare.length], who = 'g' + (++id); stays.set(who, { id: who, resourceId: 'room:' + n, status: 'checked_in' }); truth.set(who, new Map()); const st = copy(server); st.folios[n] = { room: n, stayId: who, lines: [], updatedAt: stamp() }; join(st); }
    if (!g) continue;
    if (what === 'charge') { const st = copy(server), f = st.folios[roomOf(g)], l = { t: '20:00', label: 'repas ' + (b % 2 ? 'menu' : ++id), amt: b + 1, src: 'resto' }; if (b % 2) l.label += ' ' + (++id); f.lines = f.lines.concat(l); f.updatedAt = stamp(); truth.get(g).set(l.label, { amt: l.amt, paid: false }); join(st); }
    if (what === 'pay') { const st = copy(server), f = st.folios[roomOf(g)], l = f.lines.find((x) => !x.paid); if (l) { l.paid = true; f.updatedAt = stamp(); truth.get(g).get(l.label).paid = true; join(st); } }
    if (what === 'move' && spare.length) { stays.get(g).resourceId = 'room:' + spare[b % spare.length]; follow(); }
    if (what === 'leave') { const st = copy(server), f = st.folios[roomOf(g)]; f.lines.forEach((l) => { l.paid = true; }); f.updatedAt = stamp(); join(st); Object.assign(stays.get(g), { status: 'completed', checkout: { at: stamp(), owedCents: 0 } }); truth.delete(g); follow(); }
    if (what === 'photo') old.push(copy(server));
    if (what === 'late' && old.length) { const st = copy(old[b % old.length]), f = Object.values(st.folios).find((x) => x.stayId === g), l = { t: '21:00', label: 'bar ' + (++id), amt: b + 1, src: 'bar' }; if (f && f.room !== roomOf(g)) { f.lines = f.lines.concat(l); f.updatedAt = stamp(); truth.get(g).set(l.label, { amt: l.amt, paid: false }); join(st); follow(); } }
    if (what === 'back' && old.length) { join(copy(old[a % old.length])); follow(); }
  }
  follow(); follow(); return { server, truth, roomOf };
}
const stepArb = fc.tuple(fc.constantFrom('arrive', 'charge', 'charge', 'pay', 'move', 'move', 'leave', 'photo', 'back', 'late'), fc.nat(5), fc.nat(60)), eveningArb = fc.array(stepArb, { minLength: 1, maxLength: 40 }).map((xs) => [['arrive', 0, 0], ...xs]);
strict('a hotel guest who changes rooms keeps one bill, each line once, and one who paid and left owes nothing', fc.property(eveningArb, (steps) => {
  const { server, truth, roomOf } = evening(steps), open = Object.values(server.folios);
  for (const [g, due] of truth) { const mine = open.filter((f) => f.stayId === g); assert.deepEqual(mine.map((f) => Number(f.room)), [roomOf(g)], `${g} has one open bill, in its room`); assert.deepEqual(mine[0].lines.map((l) => [l.label, l.amt, !!l.paid]).sort(), [...due].map(([label, x]) => [label, x.amt, x.paid]).sort(), `${g}'s lines`); }
  server.closedFolios.filter((f) => f.displaced && !truth.has(f.stayId)).forEach((f) => assert.fail(`the bill of ${f.stayId}, who left, is kept aside for ever`));
  open.filter((f) => !truth.has(f.stayId)).forEach((f) => assert.fail(`room ${f.room} still shows the bill of ${f.stayId}, who left`));
}), [[[['arrive', 0, 0], ['photo', 0, 0], ['move', 0, 0], ['arrive', 0, 0], ['late', 0, 0]]]]); // found on 1 January 2027: the next guest's bill was gone

console.log(`\nrecent-money-properties: ${passed} passed, ${failed} failed (${RUNS} runs each, seed ${SEED})`);
process.exit(failed ? 1 : 0);
