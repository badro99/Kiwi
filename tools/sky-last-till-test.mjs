/* The last till, on the home page under the living sky (assets/sky/last-till.js), over the real day reports
 * (assets/day-report.js): what one line says of last night, and above all what it never says without a count. */
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';

const read = (f) => readFileSync(new URL('../assets/' + f, import.meta.url), 'utf8'), TODAY = '2026-12-30';
function open({ lang = 'fr', role = 'owner', real = true, lend = null, late = false } = {}) {
  const kept = new Map(), heard = {}, node = () => ({ dataset: {}, style: {}, classList: { add() {}, remove() {}, toggle() {}, contains: () => false }, addEventListener() {}, appendChild() {}, remove() {}, setAttribute() {}, removeAttribute() {}, getAttribute: () => null, querySelector: () => null, querySelectorAll: () => [], click() {} });
  const root = Object.assign(node(), { lang, hasAttribute: () => true }), document = { head: node(), body: node(), documentElement: root, createElement: node, getElementById: () => null, querySelector: () => null, querySelectorAll: () => [], addEventListener() {} };
  const localStorage = { getItem: (k) => kept.get(k) || null, setItem: (k, v) => kept.set(k, String(v)), removeItem: (k) => kept.delete(k) }, now = Date.parse(TODAY + 'T11:00:00Z');
  class Clock extends Date { constructor(...a) { if (a.length) super(...a); else super(now); } static now() { return now; } }
  const listen = (n, f) => { (heard[n] = heard[n] || []).push(f); }, tell = (e) => { (heard[e.type] || []).forEach((f) => f(e)); return true; };
  const window = { localStorage, addEventListener: listen, dispatchEvent: tell, __kiwiRole: role, KiwiEnv: { isReal: () => real }, KiwiCloudDoc: null, KiwiI18n: { getLang: () => lang }, KiwiVenue: { isCustom: () => real, getVenue: () => 'v-qa', getCurrentVenue: () => 'v-qa', getCurrentVenueData: () => ({ slug: 'qa', name: 'QA', /* this machine's own table may still hold Morocco's old summer hour */ timezone: 'Atlantic/Reykjavik' }) }, Kiwi: { handlers: {} },
    KiwiSkyHome: { num: (v, d) => v.toLocaleString('fr-FR', { minimumFractionDigits: d, maximumFractionDigits: d }), unit: () => 'MAD' }, KiwiSkyBooks: { shop: () => 'v-qa|qa' }, KiwiDemoClock: { getDaySales: () => [] } };
  const env = vm.createContext({ window, document, localStorage, console, Date: Clock, Intl, Map, Set, setTimeout() {}, clearTimeout() {}, addEventListener: listen, dispatchEvent: tell, CustomEvent: class { constructor(type, o = {}) { this.type = type; this.detail = o.detail; } }, Event: class { constructor(type) { this.type = type; } } });
  if (lend) listen('kiwi:sample', (e) => e.detail.take(lend(e.detail.day)));
  let say = null, again = 0; const reports = () => vm.runInContext(read('day-report.js'), env), sheet = () => tell({ type: 'kiwi:sheet', detail: { till(f) { say = f; }, refresh() { again++; } } });
  if (!late) reports(); vm.runInContext(read('sky/last-till.js'), env); sheet(); /* the home is asked before the file of the reports is there */ if (late) { assert.equal(say(), null); reports(); } const R = window.KiwiDayReport;
  /* one drawer of one day: what was sold in cash, what was counted (null = nobody counted), who closed, when */
  const drawer = (day, { id = 's1', sold = 200, counted, by = 'Salma', from = '08:00', to = '23:40', moves = [], hands = [] } = {}) => { const at = (h) => Date.parse(`${day}T${h}:00Z`), r = R.build({ day, store: { slug: 'qa', name: 'QA' }, sales: [{ id: day + id, amount: sold, ts: at(from) + 6e5, method: 'cash' }], session: { sessionId: id, openedAt: at(from), openedBy: 'Omar', closedAt: to ? at(to) : 0, closedBy: to ? by : '', openingFloat: 500, countedCash: counted, cashMovements: moves, handovers: hands } }); R.save(r, to ? {} : { reopen: false, note: 'en cours' }); };
  return { R, drawer, line: () => { const x = say(); return x && { day: x.day, t: x.t.replace(/\u00a0/g, ' '), s: x.s.replace(/\u00a0/g, ' ') }; }, get again() { return again; } };
}
const Y = '2026-12-29', said = (o, L) => { const s = open(o); L.forEach(([d, x]) => s.drawer(d, x)); const l = s.line(); return l && l.t + ' | ' + l.s; };

test('a till that adds up, one that is short, one that holds too much', () => {
  assert.equal(said({}, [[Y, { counted: 700 }]]), 'Caisse d’hier, rien ne manque | Fermée à 23:40 par Salma');
  assert.equal(said({}, [[Y, { counted: 690 }]]), 'Caisse d’hier, il manque 10 MAD | Fermée à 23:40 par Salma');
  assert.equal(said({}, [[Y, { counted: 702.5 }]]), 'Caisse d’hier, 2,50 MAD de trop | Fermée à 23:40 par Salma');
});
test('a drawer nobody counted is never said to be right', () => assert.equal(said({}, [[Y, { counted: null }]]), 'Caisse d’hier, tiroir non compté | Fermée à 23:40 par Salma'));
test('two drawers that make up for each other are two gaps, not none', () => {
  assert.equal(said({}, [[Y, { counted: 650, to: '15:00' }], [Y, { id: 's2', from: '15:30', counted: 750, by: 'Nawal' }]]), 'Caisse d’hier, il manque 50 MAD et 50 MAD de trop | 2 tiroirs, le dernier fermé à 23:40 par Nawal');
  assert.equal(said({}, [[Y, { counted: 650, to: '15:00' }], [Y, { id: 's2', from: '15:30', counted: null, by: 'Nawal' }]]), 'Caisse d’hier, il manque 50 MAD | 2 tiroirs, le dernier fermé à 23:40 par Nawal, 1 non compté');
});
test('what was missing when one person handed the till to another is missing at night too', () => {
  const l = said({}, [[Y, { counted: 650, hands: [{ ecart: -50, ts: Date.parse(Y + 'T15:00:00Z') }] }]]); assert.equal(l.replace(/[\u2066\u2069]/g, ''), 'Caisse d’hier, il manque 50 MAD | Fermée à 23:40 par Salma, dont −50 MAD à la passation');
  assert.match(said({}, [[Y, { counted: 700, hands: [{ ecart: -50, ts: Date.parse(Y + 'T15:00:00Z') }] }]]), /il manque 50 MAD et 50 MAD de trop/, 'found again at night, but nobody knows it is the same money');
});
test('today is spoken of once its till is closed; until then, last night', () => {
  assert.equal(said({}, [[Y, { counted: 700 }], [TODAY, { to: '' }]]), 'Caisse d’hier, rien ne manque | Fermée à 23:40 par Salma');
  assert.equal(said({}, [[Y, { counted: 690 }], [TODAY, { counted: 700, from: '08:00', to: '10:30' }]]), 'Caisse du jour, rien ne manque | Fermée à 10:30 par Salma');
});
test('a till left open is said so, and a day of rest does not hide the last one', () => {
  assert.equal(said({}, [[Y, { to: '' }]]), 'Caisse d’hier, pas encore fermée | Ouverte à 08:00 par Omar');
  assert.equal(said({}, [['2026-12-27', { counted: 700 }]]), 'Caisse de dimanche, rien ne manque | Fermée à 23:40 par Salma');
  assert.equal(said({}, [['2026-12-20', { counted: 700 }]]), null, 'ten days ago is not the last till any more');
});
test('nothing kept, or nobody it concerns: no line', () => { assert.equal(said({}, []), null); assert.equal(said({ role: 'manager' }, [[Y, { counted: 690 }]]), null); assert.equal(said({ role: 'staff' }, [[Y, { counted: 690 }]]), null); });
test('in English and in Arabic', () => {
  assert.equal(said({ lang: 'en' }, [[Y, { counted: 690 }]]), 'Yesterday’s till, 10 MAD short | Closed at 23:40 by Salma'); assert.equal(said({ lang: 'en' }, [['2026-12-27', { counted: 700 }]]), 'Sunday’s till, nothing missing | Closed at 23:40 by Salma');
  assert.equal(said({ lang: 'ar' }, [[Y, { counted: 700 }]]), 'صندوق الأمس، لا ينقص شيء | أُغلق على 23:40 من طرف Salma');
});
test('a till closed while the page is open is heard', () => { const s = open(); s.drawer(Y, { counted: 700 }); assert.match(s.line().t, /^Caisse d’hier/); const n = s.again; s.drawer(TODAY, { counted: 680, to: '10:30' }); assert.ok(s.again > n, 'the home is asked to write itself again'); assert.equal(s.line().t, 'Caisse du jour, il manque 20 MAD'); });
test('the sample shop lends its own till, asked again until it has arrived', () => {
  let ready = false; const at = (h) => Date.parse(`${Y}T${h}:00Z`), s = open({ real: false, lend: (d) => (ready && d === Y ? { openedAt: at('07:00'), openedBy: 'Omar', closedAt: at('23:00'), closedBy: 'Salma', openingFloat: 1000, countedCash: 1005, cashMovements: [] } : null) });
  assert.equal(s.line(), null); ready = true; assert.equal(s.line().t, 'Caisse d’hier, 5 MAD de trop');
});
test('the reports arrive after the home: the line signs up all the same, and an early « nothing » is not kept', () => {
  for (const late of [false, true]) {
    const s = open({ late }), first = s.again; assert.equal(s.line(), null, 'nothing is known yet'); s.drawer(Y, { counted: 690 });
    assert.ok(s.again > first, 'the home is written again when the till sends its day'); assert.equal((s.line() || {}).t, 'Caisse d’hier, il manque 10 MAD');
  }
});
