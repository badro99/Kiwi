#!/usr/bin/env node
/* Kiwi · the hotel till ties what it took to the stay (assets/pos-hotel/stays-board.js).
 *
 * The deposit at check-in and the balance at departure travel on the existing
 * till events as `paid` (the sale id). The board posts each to
 * /api/hotel/stay-payments before it asks for the departure, so a stay paid at
 * the till leaves without a manager code. Held here:
 *   · a departure waits for its payment to be tied first, then asks;
 *   · a sale the server has not received yet (404) is retried, then kept per
 *     store and sent on the next board read; a clear refusal is dropped;
 *   · offline: kept, never lost;
 *   · pos-hotel.js puts the sale ids on both events and tells the desk the
 *     numbered invoice is made at reception (FR/EN/AR).
 *   node tools/hotel-till-stay-payments-test.mjs */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const business = require('../assets/kit/business-day.js');

let n = 0;
const check = (ok, label, detail) => { assert.ok(ok, label + (detail !== undefined ? ' · ' + JSON.stringify(detail) : '')); n++; console.log('  ✓ ' + label); };

const window = { KiwiCloudDoc: { currentSlug: () => 'hotel' }, KiwiDayReport: { businessDay: (t) => business.businessDate(t, 5, 'UTC') } };
const on = {};
const document = { addEventListener: (name, fn) => { on[name] = (detail) => fn({ detail }); } };
const store = new Map();
const localStorage = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };
const calls = [];
let payAnswer = () => ({ ok: true, status: 200, body: { ok: true } });
let stayAnswer = () => ({ ok: true, status: 200, body: { booking: { status: 'completed' } } });
async function fetch(url, init = {}) {
  if (init.method === 'POST') {
    const body = JSON.parse(init.body);
    calls.push({ url, body });
    const a = url === '/api/hotel/stay-payments' ? payAnswer(body) : stayAnswer(body);
    if (a === 'offline') throw new Error('offline');
    return { ok: a.ok, status: a.status, json: async () => a.body };
  }
  return { ok: true, status: 200, json: async () => ({ stays: [] }) };
}
const context = vm.createContext({ window, document, localStorage, Date, fetch, setTimeout: (fn) => { fn(); return 0; } });
vm.runInContext(fs.readFileSync(new URL('../assets/pos-hotel/stays-board.js', import.meta.url), 'utf8'), context);
const outcome = () => { let r; const p = new Promise((res) => { r = res; }); return { done: (ok, why) => r({ ok, why }), p }; };
const KEY = 'kiwiHotelPaid:hotel';

/* 1. The departure ties its balance first, then asks. */
let o = outcome();
on['kiwi-hotel-checked-out']({ id: 'stay-1', paid: 'sale-bal', done: o.done });
check((await o.p).ok === true, 'a paid departure goes through');
check(calls[0].url === '/api/hotel/stay-payments' && calls[0].body.stayId === 'stay-1' && calls[0].body.saleId === 'sale-bal' && calls[0].body.merchant === 'hotel', 'the payment is tied to the stay first', calls[0]);
check(calls[1].url === '/api/hotel/stays' && calls[1].body.status === 'completed', 'then the departure is asked', calls[1]);
check(store.get(KEY) === undefined, 'nothing left waiting');

/* 2. The sale is still on its way: retried, then kept, and the departure still asked. */
calls.length = 0;
payAnswer = () => ({ ok: false, status: 404, body: { error: 'sale-not-found' } });
stayAnswer = () => ({ ok: false, status: 409, body: { error: 'stay-unpaid' } });
o = outcome();
on['kiwi-hotel-checked-out']({ id: 'stay-2', paid: 'sale-late', done: o.done });
const late = await o.p;
check(late.ok === false && late.why === 'stay-unpaid', 'the desk hears the folio is not settled yet', late);
check(calls.filter((c) => c.url === '/api/hotel/stay-payments').length >= 2, 'the payment was retried before giving up for now');
check(JSON.parse(store.get(KEY)).some((p) => p.saleId === 'sale-late' && p.stayId === 'stay-2'), 'kept per store for later', store.get(KEY));

/* 3. The next board read sends it. */
calls.length = 0;
payAnswer = () => ({ ok: true, status: 200, body: { ok: true } });
stayAnswer = () => ({ ok: true, status: 200, body: {} });
await on['kiwi-hotel-board-refresh']({ demo: false, arrivals: [], departures: [], rooms: {}, onChange() {} });
check(calls.some((c) => c.url === '/api/hotel/stay-payments' && c.body.saleId === 'sale-late'), 'the next board read ties the waiting payment');
check(store.get(KEY) === undefined, 'tied, so no longer waiting');

/* 4. A clear refusal is dropped (never retried forever); offline is kept. */
payAnswer = () => ({ ok: false, status: 409, body: { error: 'sale-outside-stay' } });
o = outcome();
on['kiwi-hotel-checked-in']({ id: 'stay-3', paid: 'sale-dep', done: o.done });
await o.p; await new Promise((r) => globalThis.setTimeout(r, 0));
check(store.get(KEY) === undefined, 'a refused payment is not kept');
check(calls.some((c) => c.url === '/api/hotel/stay-payments' && c.body.saleId === 'sale-dep'), 'the check-in deposit was sent');
payAnswer = () => 'offline';
o = outcome();
on['kiwi-hotel-checked-in']({ id: 'stay-4', paid: 'sale-dep-4', done: o.done });
await o.p; await new Promise((r) => globalThis.setTimeout(r, 0));
check(JSON.parse(store.get(KEY) || '[]').some((p) => p.saleId === 'sale-dep-4'), 'offline: the deposit waits per store');
calls.length = 0;
on['kiwi-hotel-checked-out']({ id: 'stay-5', done: () => {} });
await new Promise((r) => globalThis.setTimeout(r, 0));
check(!calls.some((c) => c.url === '/api/hotel/stay-payments' && c.body.stayId === 'stay-5'), 'a departure with nothing taken ties nothing');

/* 5. The till puts the sale ids on both events, and points to reception for the invoice. */
const hotel = fs.readFileSync(new URL('../assets/pos-hotel.js', import.meta.url), 'utf8');
check(/const dep = a\.acompte > 0 && postDay\(/.test(hotel) && /'kiwi-hotel-checked-in', \{ detail: \{ id: a\.id, paid: dep\?\.saleId \|\| ''/.test(hotel), 'the check-in carries the deposit sale');
check(/const done = \(method, amount, rendu, paidSale = null\) =>/.test(hotel) && /const entry = \(paidSale = postDay\(amount/.test(hotel) && /'kiwi-hotel-checked-out', \{ detail: \{ id: closed\.stayId, paid: paidSale\?\.saleId \|\| ''/.test(hotel), 'the departure carries the balance sale (never stored on the stay)');
check(hotel.includes('`Acompte réservation · Ch. ${a.room} · ${a.guest}`') && hotel.includes('`Solde séjour · Ch. ${n} · ${st.guest}`'), 'the deposit and balance labels name the room: /api/hotel/stay-payments ties a sale to a stay by them');
const msg = 'Séjour soldé · la facture numérotée se fait à la réception';
check(hotel.includes(`toast(KiwiPosSale.offer.tr('${msg}')`), 'a settled departure points to reception for the numbered invoice');
check(!/F-\$\{factureSeq\}[^\n]*stay-payments/.test(hotel), 'the till issues no numbered stay invoice of its own here');
const lang = fs.readFileSync(new URL('../assets/caisse-lang.js', import.meta.url), 'utf8');
for (const k of ['Séjour soldé', 'la facture numérotée se fait à la réception']) check(new RegExp(JSON.stringify(k) + ': \\["[^"]+", "[^"]*[\\u0600-\\u06FF][^"]*"\\]').test(lang), 'caisse-lang has « ' + k + ' » in EN and AR');

console.log(`✓ hotel-till-stay-payments-test · ${n} checks`);
