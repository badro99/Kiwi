import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const business = require('../assets/kit/business-day.js');
const window = { KiwiCloudDoc: { currentSlug: () => 'hotel' }, KiwiDayReport: { businessDay: (t) => business.businessDate(t, 5, 'UTC') } };
let now = Date.parse('2026-11-30T04:59:00Z');
class Clock extends Date { static now() { return now; } }
let result = { ok: true, json: async () => ({ stays: [
  { id: 'a', resourceId: 'r', customer: { name: 'Guest' }, hotel: { checkIn: '2026-11-29', checkOut: '2026-11-30' }, status: 'checked_in', startAt: now, endAt: now },
  { id: 'b', resourceId: 'r', customer: { name: 'Other' }, hotel: { checkIn: '2026-11-30', checkOut: '2026-12-01' }, status: 'confirmed' },
  { id: 'c', hotel: { checkIn: '2026-11-30' }, status: 'cancelled' },
] }) };
const on = {};
const document = { addEventListener: (name, fn) => { on[name] = (detail) => fn({ detail }); } };
const refresh = (detail) => on['kiwi-hotel-board-refresh'](detail);
const store = new Map(), localStorage = { getItem: (k) => store.has(k) ? store.get(k) : null, setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };
const context = vm.createContext({ window, document, localStorage, Date: Clock, fetch: async () => result });
vm.runInContext(fs.readFileSync(new URL('../assets/pos-hotel/stays-board.js', import.meta.url), 'utf8'), context);
let changes = 0;
const meta = { at: 0, failing: false };
const board = { demo: false, arrivals: [], departures: [], rooms: { 1: { id: 'r', n: 1 } }, meta, onChange() { changes++; } };
await refresh(board);
assert.equal(board.arrivals[0].id, 'a'); assert.equal(board.arrivals[0].done, true); assert.equal(board.departures.length, 0);
/* « À jour à … » : une lecture réussie date le tableau. */
assert.equal(meta.at, now, 'a good read stamps the board'); assert.equal(meta.failing, false);
now = Date.parse('2026-11-30T05:00:00Z');
await refresh(board);
assert.equal(board.arrivals.length, 1); assert.equal(board.arrivals[0].id, 'b'); assert.equal(board.departures[0].id, 'a');
const before = JSON.stringify(board.arrivals), good = result; result = { ok: false };
const goodAt = meta.at; changes = 0;
await refresh(board); assert.equal(JSON.stringify(board.arrivals), before);
/* Une lecture ratée garde le tableau, garde l'heure de la dernière bonne lecture,
   et le dit une fois (un seul rendu par série d'échecs, pas un à chaque poll). */
assert.equal(meta.at, goodAt, 'a failed read keeps the last good time'); assert.equal(meta.failing, true); assert.equal(changes, 1);
await refresh(board); assert.equal(changes, 1, 'a second failure does not repaint');
result = { ok: true, json: async () => ({ stays: [], capped: true }) };
await refresh(board); assert.equal(meta.at, goodAt, 'an incomplete read is not fresh');
const fetchFail = context.fetch; context.fetch = async () => { throw new Error('offline'); };
await refresh(board); assert.equal(meta.failing, true); context.fetch = fetchFail;
result = good; now += 60000;
await refresh(board); assert.equal(meta.at, now); assert.equal(meta.failing, false, 'the next good read clears it');
assert.equal(JSON.stringify(board.arrivals), before);
result = { ok: false };
board.demo = true; result = { ok: true, json: async () => ({ stays: [] }) };
await refresh(board); assert.equal(JSON.stringify(board.arrivals), before);
/* Le rendu : l'heure sur la tête du tableau, « ancien » passé 10 min ou après un échec ;
   le module le confie à pos-hotel.js par meta.fresh ; les trois libellés existent en EN et AR. */
assert.equal(typeof meta.fresh, 'function', 'the board hands its label to the till');
const T0 = Date.parse('2026-11-30T14:32:00Z');
assert.match(meta.fresh({ at: T0, failing: false }, T0 + 60000), /À jour à \d\dh\d\d/);
assert.doesNotMatch(meta.fresh({ at: T0, failing: false }, T0 + 60000), /is-stale/);
assert.match(meta.fresh({ at: T0, failing: false }, T0 + 11 * 60000), /is-stale[^>]*>Tableau ancien, lu à \d\dh\d\d/);
assert.match(meta.fresh({ at: T0, failing: true }, T0 + 60000), /is-stale[^>]*>Tableau ancien, lu à/);
assert.match(meta.fresh({ at: 0, failing: true }, T0), /is-stale[^>]*>Séjours pas encore lus/);
const demoMeta = {}; await refresh({ demo: true, meta: demoMeta }); assert.equal(demoMeta.fresh, undefined, 'demo hotel: no stamp');
const hotel = fs.readFileSync(new URL('../assets/pos-hotel.js', import.meta.url), 'utf8');
assert.equal((hotel.match(/meta: BOARD_READ, onChange/g) || []).length, 3, 'every board refresh carries the stamp holder');
assert.match(hotel, /BOARD_READ\.fresh \? BOARD_READ\.fresh\(BOARD_READ, Date\.now\(\)\) : ''/, 'the reception head prints it');
const lang = fs.readFileSync(new URL('../assets/caisse-lang.js', import.meta.url), 'utf8');
/* Load the real caisse-lang dictionary: a phrase is covered when the Arabic till gives something else back. */
const caisseLang = (() => {
  const el = () => ({ style: {}, dataset: {}, classList: { add() {}, remove() {}, toggle() {}, contains: () => false }, attributes: [], childNodes: [], children: [],
    setAttribute() {}, getAttribute: () => null, hasAttribute: () => false, removeAttribute() {}, appendChild() {}, insertBefore() {}, addEventListener() {}, querySelector: () => null, querySelectorAll: () => [] });
  const store = new Map();
  /* Asked as the hotel till: its phrases live in the hotel's own dictionary (VERTICAL_DICT). */
  const window = { KiwiPosDispatch: { current: () => 'hotel' }, localStorage: { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) } };
  const document = { readyState: 'complete', documentElement: el(), body: Object.assign(el(), { classList: { toggle() {} } }), head: el(), createElement: el, getElementById: () => null,
    querySelector: () => null, querySelectorAll: () => [], addEventListener() {}, createTreeWalker: () => ({ nextNode: () => null }) };
  vm.runInNewContext(lang, { window, document, localStorage: window.localStorage, console, MutationObserver: function () { this.observe = () => {}; this.disconnect = () => {}; },
    NodeFilter: { SHOW_TEXT: 4, SHOW_ELEMENT: 1 }, WeakMap, Map, Set, Array, Object, String, Number, JSON, Math, RegExp, setTimeout: () => 0, clearTimeout: () => {}, requestAnimationFrame: () => 0 });
  return window.KiwiCaisseLang;
})();
const arabic = (k) => { caisseLang.set('ar'); const out = caisseLang.t(k); caisseLang.set('fr'); return out; };
for (const k of ['À jour à {x}', 'Tableau ancien, lu à {x}', 'Séjours pas encore lus']) assert.ok(arabic(k) && arabic(k) !== k && /[\u0600-\u06FF]/.test(arabic(k)), 'caisse-lang has ' + k);
/* Le check-in de la caisse part au serveur (H-check-in, 1er déc.) : sans lui, l'arrivée
   revenait « à faire » au poll suivant et le tableau de bord ne voyait jamais le client. */
assert.equal(typeof on['kiwi-hotel-checked-in'], 'function', 'the board listens for till check-ins');
const posts = []; let answer = { ok: true, status: 200, json: async () => ({ booking: { id: 'b', status: 'checked_in' } }) };
context.fetch = async (url, init) => { if (init?.method === 'POST') { posts.push({ url, body: JSON.parse(init.body) }); if (answer === 'offline') throw new Error('offline'); return answer; } return good; };
const outcome = () => { let r; const p = new Promise((res) => { r = res; }); return { done: (ok, why) => r({ ok, why }), p }; };
let o = outcome(); on['kiwi-hotel-checked-in']({ id: 'b', done: o.done });
assert.deepEqual(await o.p, { ok: true, why: undefined });
assert.equal(posts[0].url, '/api/hotel/stays');
assert.deepEqual(posts[0].body, { action: 'status', merchant: 'hotel', id: 'b', status: 'checked_in' }, 'only the status moves, never the whole booking');
answer = { ok: false, status: 409, json: async () => ({ error: 'room-occupied' }) };
o = outcome(); on['kiwi-hotel-checked-in']({ id: 'b', done: o.done });
assert.deepEqual(await o.p, { ok: false, why: 'room-occupied' }, 'a refusal is said, not queued');
assert.equal(store.get('kiwiHotelArrived:hotel'), undefined);
answer = 'offline'; posts.length = 0;
o = outcome(); on['kiwi-hotel-checked-in']({ id: 'b', done: o.done });
assert.deepEqual(await o.p, { ok: false, why: 'offline' });
assert.deepEqual(JSON.parse(store.get('kiwiHotelArrived:hotel')), ['b'], 'offline: kept per store to send later');
answer = { ok: true, status: 200, json: async () => ({ booking: { id: 'b', status: 'checked_in' } }) }; posts.length = 0;
board.demo = false; await refresh(board);
assert.equal(posts.length, 1, 'the next board read sends the waiting check-in first'); assert.equal(posts[0].body.id, 'b');
assert.equal(store.get('kiwiHotelArrived:hotel'), undefined, 'sent, so no longer waiting');
const ci = hotel.slice(hotel.indexOf('const finishCheckin'), hotel.indexOf('refreshOps();', hotel.indexOf('const finishCheckin')));
assert.match(ci, /!DEMO_HOTEL && a\.id\) document\.dispatchEvent\(new CustomEvent\('kiwi-hotel-checked-in'/, 'a real check-in is sent to the board');
assert.match(ci, /if \(DEMO_HOTEL\) \{ st\.serviceRequests[^\n]*Thé à la menthe de bienvenue/, 'the welcome tea task is demo only');
assert.match(hotel, /\$\{DEMO_HOTEL \? `<div class="ht-welcome">/, 'the welcome tea promise is demo only');
assert.doesNotMatch(hotel, /Vérification locale/, 'a photo looked at is not a verification');
for (const k of ['Pièce vue par la réception', 'Check-in non enregistré au serveur', 'Hors ligne, le check-in partira au retour du réseau']) assert.ok(arabic(k) && arabic(k) !== k && /[\u0600-\u06FF]/.test(arabic(k)), 'caisse-lang has ' + k);
/* Le vrai tableau a ses boutons (notes Fable du 2 déc.) : Check-in sur une arrivée dont la chambre est connue de
   la caisse, Check-out sur un départ dont la caisse tient le folio ; le départ part au serveur sous la porte de la
   réception, jamais forcé d'ici. */
assert.equal(typeof on['kiwi-hotel-checked-out'], 'function', 'the board listens for till departures');
answer = { ok: true, status: 200, json: async () => ({ booking: { id: 'b', status: 'completed' } }) }; posts.length = 0;
o = outcome(); on['kiwi-hotel-checked-out']({ id: 'b', done: o.done });
assert.deepEqual(await o.p, { ok: true, why: undefined });
assert.deepEqual(posts[0].body, { action: 'status', merchant: 'hotel', id: 'b', status: 'completed' }, 'a till departure moves only the status, to completed');
assert.equal(posts[0].body.force, undefined, 'the till never forces a departure past the front desk gate');
answer = { ok: false, status: 409, json: async () => ({ error: 'stay-unpaid', confirm: 'force' }) };
o = outcome(); on['kiwi-hotel-checked-out']({ id: 'b', done: o.done });
assert.deepEqual(await o.p, { ok: false, why: 'stay-unpaid' }, 'an unpaid front desk folio is said, not queued');
assert.equal(store.get('kiwiHotelLeft:hotel'), undefined);
answer = 'offline';
o = outcome(); on['kiwi-hotel-checked-out']({ id: 'b', done: o.done }); await o.p;
assert.deepEqual(JSON.parse(store.get('kiwiHotelLeft:hotel')), ['b'], 'offline: the departure waits per store');
answer = { ok: true, status: 200, json: async () => ({ booking: { id: 'b', status: 'completed' } }) }; posts.length = 0;
await refresh(board);
assert.ok(posts.some((p) => p.body.status === 'completed' && p.body.id === 'b'), 'the next board read sends the waiting departure');
assert.equal(store.get('kiwiHotelLeft:hotel'), undefined, 'sent, so no longer waiting');
assert.match(hotel, /: \(DEMO_HOTEL \|\| ROOMS\[a\.room\]\) \? `<button class="ht-cta[^`]*data-ht-checkin=/, 'a real arrival whose room the till knows shows Check-in');
assert.match(hotel, /: \(DEMO_HOTEL \|\| st\) \? `<button class="ht-cta[^`]*data-ht-checkout=/, 'a real departure whose folio the till holds shows Check-out');
assert.match(hotel, /if \(!r\) \{ toast\((?:KiwiPosSale\.offer\.tr\()?'Chambre inconnue sur cette caisse/, 'an arrival on a room this till does not know is refused with the reason');
const stayIdLine = hotel.slice(hotel.indexOf('st.police = ci.police;'), hotel.indexOf('\n', hotel.indexOf('st.police = ci.police;')));
const stayAfter = (demo) => { const st = {}; new Function('st', 'ci', 'a', 'DEMO_HOTEL', stayIdLine)(st, { police: 'P' }, { id: 41 }, demo); return st; };
assert.equal(stayAfter(false).stayId, '41', 'a real check-in keeps the stay id for the departure');
assert.equal(stayAfter(true).stayId, '', 'a demo check-in keeps none');
const outAt = hotel.indexOf('delete STAYS[n]; if (!DEMO_HOTEL && closed.stayId)');
const outLine = hotel.slice(outAt, hotel.indexOf(' // pos-hotel/stays-board.js', outAt));
const departure = (demo, stayId) => { const sent = [], STAYS = { 12: {} };
  new Function('STAYS', 'n', 'DEMO_HOTEL', 'closed', 'document', 'CustomEvent', 'paidSale', 'setTimeout', 'toast', 'KiwiPosSale', outLine)(
    STAYS, 12, demo, { stayId }, { dispatchEvent: (e) => sent.push(e) }, function (type, init) { this.type = type; this.detail = init.detail; }, { saleId: 'S-9' }, () => 0, () => {}, { offer: { tr: (x) => x } });
  return { sent, gone: !(12 in STAYS) }; };
const real = departure(false, 'stay-41');
assert.ok(real.gone && real.sent.length === 1 && real.sent[0].type === 'kiwi-hotel-checked-out' && real.sent[0].detail.id === 'stay-41' && real.sent[0].detail.paid === 'S-9', 'a real till checkout is sent to the board');
assert.ok(departure(true, 'stay-41').sent.length === 0 && departure(false, '').sent.length === 0, 'a demo departure, or one with no stay id, is not sent');
for (const k of ['Chambre inconnue sur cette caisse : check-in depuis la réception', 'Hors ligne, le départ partira au retour du réseau', 'Départ encaissé ici, mais le folio de la réception garde un solde : à confirmer à la réception', 'Départ après la date prévue : à confirmer à la réception (nuits en plus ou date corrigée)', 'Départ non enregistré au serveur, à confirmer à la réception']) assert.ok(arabic(k) && arabic(k) !== k && /[\u0600-\u06FF]/.test(arabic(k)), 'caisse-lang has ' + k);
console.log('hotel till board: passed');
