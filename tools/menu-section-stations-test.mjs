#!/usr/bin/env node
/* menu-section-stations-test · a menu section sent to several stations.
 *
 * Browse (20 Dec 2026): the sweets leave on two tickets, kitchen and counter.
 * The bill stays one line at one price; each station has its own ticket, its own
 * « Je prends » and its own « Prêt », and the order is ready when every station
 * is. Every surface runs its real code: the dashboard, the server, its queue, the
 * till, its paper, the kitchen screens and the other food tills.
 *   node tools/menu-section-stations-test.mjs */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { DatabaseSync } from 'node:sqlite';
import { sanitizeMenu } from '../functions/api/menu.js';
import { priceOrder } from '../functions/api/order/_guest-pricing.js';
import { openSides, closeSides, stationLines, sideStations, sideStarted, freshSides } from '../functions/api/_rules-kitchen-sides.js';
import { tillToken, TILL_COOKIE } from '../functions/auth/_lib.js';
import * as queue from '../functions/api/order/queue.js';

const read = (f) => fs.readFileSync(new URL('../' + f, import.meta.url), 'utf8');
const between = (src, a, b) => {
  const from = src.indexOf(a), to = src.indexOf(b, from + a.length);
  return from < 0 || to < 0 ? 'SOURCE NOT FOUND' : src.slice(from, to);   // not JavaScript: the vm refuses it
};
const plain = (v) => JSON.parse(JSON.stringify(v));
let checks = 0;
const eq = (got, want, label) => { assert.deepEqual(plain(got), want, label); checks++; };

/* ── the dashboard: tick, untick, delete a station ── */
const raw = () => ({
  stations: [{ id: 'cuisine', name: 'Cuisine' }, { id: 'bar', name: 'Comptoir' }, { id: 'patis', name: 'Pâtisserie' }], kitchenId: 'cuisine',
  cats: [{ id: 'c', name: 'Plats', station: '' }, { id: 's', name: 'Sweets', station: 'bar' }, { id: 'b', name: 'Boissons', station: 'bar' }],
  opts: [{ id: 'extra', name: 'Extras', kind: 'many', choices: [{ id: 'x1', name: 'Coca', itemId: 'coca' }, { id: 'x2', name: 'Crêpe', itemId: 'crepe' }] }],
  items: [{ id: 'tajine', name: 'Tajine', catId: 'c', price: 90, opts: ['extra'] }, { id: 'crepe', name: 'Crêpe', catId: 's', price: 45, opts: ['extra'] },
    { id: 'coca', name: 'Coca', catId: 'b', price: 18 }],
});
let data = raw();
const dash = vm.createContext({ rules: {
  stationsOf: (d) => d.stations, stationById: (d, id) => d.stations.find((s) => s.id === id) || null, catById: (d, id) => d.cats.find((c) => c.id === id) || null,
  kitchenIdOf: (d) => d.kitchenId }, store: { get: () => data, update: (fn) => { data = fn(data); } }, STATION_COLORS: ['#1F5D3C'], tr: (x) => x, T: {}, nid: () => 'st' });
vm.runInContext(`const { stationsOf, stationById, catById } = rules;
  ${between(read('assets/menu-catalog/state.js'), '  const kitchenIdOf = rules.kitchenIdOf;', '  function addStation(')}
  ${between(read('assets/menu-catalog/state.js'), '  function deleteStation(', '\n  }\n')}\n  }
  this.api = { categoryStations, setCategoryStation, toggleCategoryStation, deleteStation };`, dash);
const { api } = dash, sweets = () => data.cats.find((c) => c.id === 's'), on = () => api.categoryStations(data, sweets());
eq([api.toggleCategoryStation('s', 'cuisine'), on(), sweets().station], [true, ['bar', 'cuisine'], 'bar'], 'a second station is added, the first stays the main one');
api.toggleCategoryStation('s', 'patis');
eq(on(), ['bar', 'cuisine', 'patis'], 'and a third');
api.deleteStation('bar');
eq([on(), sweets().station, data.cats[2].station], [['cuisine', 'patis'], '', ''], 'deleting a station leaves the others; a section with nothing left goes to the kitchen');
api.toggleCategoryStation('s', 'cuisine');
eq([on(), 'also' in sweets(), api.toggleCategoryStation('s', 'patis')], [['patis'], false, false], 'the last station cannot be unticked');

/* ── published, then priced by the server ── */
const menu = raw(); menu.cats[1].also = ['cuisine', 'ghost'];
const published = sanitizeMenu(menu);
eq(published.cats.map((c) => c.also || null), [null, ['cuisine', 'ghost'], null], 'publishing keeps the extra stations');
const shop = { DB: { prepare: () => ({ bind() { return this; }, first: async () => ({ data: JSON.stringify(published), updated_ts: 1 }) }) } };
const price = (list) => priceOrder(shop, 'shop', list, { now: 1, publicCaller: true });
const guest = await price([{ id: 'crepe', qty: 2 }, { id: 'tajine', qty: 1 }]);
eq([guest.total, guest.lines.map((l) => [l.name, l.station, l.also || null])], [180, [['Crêpe', 'bar', [{ station: 'cuisine' }]], ['Tajine', 'cuisine', null]]],
  'a QR or waiter order carries every station, priced once; an unknown station is dropped');
const extra = { group: 'extra', choiceId: 'x2', label: 'Crêpe' };
eq((await price([{ id: 'tajine', qty: 1, optionChoices: [extra] }])).lines[0].visuals[0], { emoji: '', name: 'Crêpe', station: 'bar', stay: true, itemId: 'crepe' },
  'a sweet chosen with a dish goes to the counter and stays on the kitchen ticket');

/* ── the rule: opened to read, closed to write ── */
const line = { uid: 'ln-1', name: 'Crêpe', qty: 2, unitPrice: 45, station: 'bar', also: [{ station: 'cuisine' }], note: 'sans sucre',
  visuals: [{ emoji: '', name: 'Coca', station: 'patis', also: [{ station: 'bar' }], itemId: 'coca' }], options: 'Extras: Coca' };
const open = openSides([line]);
eq(open.map((l) => [l.name, l.station, l.unitPrice, l.qty]), [['Crêpe', 'bar', 45, 2], ['Crêpe', 'cuisine', 0, 2], ['Coca', 'patis', 0, 2], ['Coca', 'bar', 0, 2]], 'one ticket line per station, one price');
eq(open[1].note, 'sans sucre', 'the note travels to each station');
eq([closeSides(open), openSides(open)], [[plain(line)], plain(open)], 'closing gives the line back, opening twice changes nothing');
const flagged = closeSides(open.map((l) => (l.station === 'bar' ? { ...l, stationAccepted: true } : l)))[0];
eq([flagged.stationAccepted, flagged.also[0].stationAccepted || false, flagged.visuals[0].also[0].stationAccepted], [true, false, true], 'each station keeps its own progress');
eq([sideStarted(line), sideStarted(flagged), sideStarted({ ...line, ...freshSides(flagged) })], [false, true, false], 'a fresh « + » starts again everywhere');
const twice = openSides([{ ...line, uid: undefined, visuals: [] }, { ...line, uid: undefined, visuals: [] }]);
eq(closeSides(twice.map((l, i) => (i === 3 ? { ...l, stationReady: true } : l))).map((l) => !!l.also[0].stationReady), [false, true], 'two equal lines without an id keep their own progress');
const seen = (station) => stationLines(openSides([{ ...line, visuals: [] }]), station).map((l) => l.station);
eq([seen('all'), seen('bar'), seen('cuisine'), seen('patis')], [['bar'], ['bar'], ['cuisine'], ['bar']], 'a dish shows once on every screen');
eq([sideStations(['a'], ['a']), sideStations(['a', 'b'], ['b', 'c', 'd'])], [{}, { station: 'c', also: [{ station: 'd' }], stay: true }], 'a choice only leaves for stations its dish does not reach');
const formula = openSides([{ kind: 'formula', formulaUid: 'f', name: 'Brunch', station: 'bar', also: [{ station: 'cuisine' }] }, { kind: 'formula-part', formulaUid: 'f', name: 'Thé', station: 'bar' }]);
eq(formula.map((l) => [l.name, l.station]), [['Brunch', 'bar'], ['Thé', 'bar'], ['Brunch', 'cuisine']], 'a formula stays in one block');

/* ── the till: kitchen items, paper, relay ── */
const catalogue = read('assets/caisse/catalogue.js'), model = read('assets/caisse-kitchen/kds-model.js'), send = read('assets/caisse-kitchen/send-from-floor.js');
const till = vm.createContext({ window: {}, d: published, carteState: {}, kdsActiveStation: 'all', IS_DEMO: false,
  menuItems: published.items.map((i) => ({ ...i, cat: i.catId, ...(published.cats.find((c) => c.id === i.catId)) , id: i.id, name: i.name })),
  kdsStations: () => published.stations, kdsKitchenId: () => 'cuisine', courseMenuOn: () => false });
vm.runInContext(`
  ${between(catalogue, '      const onSale = new Set(', '      const stIds')}
  ${between(catalogue, '    function menuLineFind(', '    function carteSlug(')}
  ${between(catalogue, '    const optText', '    /* Le nom tel')}
  ${between(catalogue, '    function itemOptGroups(item) {', '    const optText')}
  ${between(model, '    function kdsStationFor(m) {', '\n    }\n')}\n    }
  ${between(model, '    function kdsEnsureFormulaParents(o) {', '    function kdsMatches(')}
  ${between(read('assets/caisse/courses.js'), '    /* GENERATED SHARED KiwiKitchenSides BEGIN', '    /* Copie exacte')}
  ${between(send, '    function kitchenItemsFromLines(', '    /* ═══════ À SUIVRE')}
  ${between(read('assets/caisse-kitchen/kitchen-paper.js'), '    function kitchenPaperItems(', '    function printKitchenTickets(')}
  this.items = kitchenItemsFromLines; this.relay = relayLinesFromCaisse; this.paper = kitchenPaperItems; this.shown = kdsShown; this.keep = keepKitchenSides;`, till);
const cart = [{ id: 'crepe', uid: 'ln-9', name: 'Crêpe', qty: 2, price: 45, note: 'sans sucre', opts: [] }, { id: 'tajine', uid: 'ln-8', name: 'Tajine', qty: 1, price: 90, opts: [{ g: 'extra', c: 'x2', cn: 'Crêpe', p: 0 }] }];
const cooked = till.items(cart), paper = (station) => till.paper(cooked, station, 'cuisine').map((i) => [i.qty, i.name, i.note]);
eq(paper('bar'), [[2, 'Crêpe', '"sans sucre"'], [1, 'Crêpe', 'avec Tajine']], 'the counter prints the sweets');
eq(paper('cuisine'), [[2, 'Crêpe', '"sans sucre"'], [1, 'Tajine', 'Crêpe']], 'the kitchen prints them too, once each');
eq(cooked.reduce((s, i) => s + i.p * i.q, 0), 180, 'the tickets are worth the bill');
eq(['all', 'bar', 'cuisine'].map((s) => till.shown({ items: cooked }, s).filter((i) => i.n === 'Crêpe' && i.q === 2).length), [1, 1, 1], 'the kitchen screen shows the dish once, on every tab');
eq(till.keep(cooked.slice(0, 2), [{ ...cooked[0], q: 3 }, { n: 'Crêpe', q: 1, p: 45, stations: ['bar'] }]).map((i) => [i.q, i.stations[0]]), [[3, 'bar'], [3, 'cuisine'], [1, 'bar'], [1, 'cuisine']],
  'a reopened takeaway keeps both tickets, and a dish added to it gets both');

/* ── the real queue, on the real schema ── */
const sql = new DatabaseSync(':memory:');
sql.exec(read('schema.sql'));
const DB = {
  prepare(query) {
    let args = [];
    const st = {
      bind(...a) { args = a.map((v) => (v === undefined ? null : v)); return st; },
      first() { return sql.prepare(query).get(...args) ?? null; },
      all() { return { results: sql.prepare(query).all(...args) }; },
      run() { return { success: true, meta: { changes: sql.prepare(query).run(...args).changes } }; },
    };
    return st;
  },
  async batch(list) { const out = []; for (const s of list) out.push(await s.run()); return out; },
};
const env = { DB, AUTH_SECRET: 'menu-section-stations-test' }, MERCHANT = 'browse-test';
sql.prepare('INSERT INTO merchant_config (merchant, features, name, updated_ts) VALUES (?, ?, ?, ?)').run(MERCHANT, '{}', 'Browse test', Date.now());
const cookie = `${TILL_COOKIE}=${await tillToken(env.AUTH_SECRET, MERCHANT)}`;
const post = async (body) => {
  const res = await queue.onRequestPost({ env, waitUntil() {}, request: new Request('https://kiwi-os.com/api/order/queue', { method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: cookie }, body: JSON.stringify({ merchant: MERCHANT, ...body }) }) });
  return { status: res.status, ...(await res.json().catch(() => ({}))) };
};
const id = 'ord-section-test-01', row = () => { const r = sql.prepare('SELECT status, lines, total FROM orders WHERE id = ?').get(id); return { status: r.status, total: r.total, lines: JSON.parse(r.lines) }; };
const relayed = till.relay(cart.slice(0, 1));
eq(relayed.map((l) => [l.station, l.also]), [['bar', [{ station: 'cuisine' }]]], 'the till sends one line with its stations');
await post({ create: { id, mode: 'takeout', lines: relayed } });
eq([row().total, row().lines.length, row().lines[0].also], [90, 1, [{ station: 'cuisine' }]], 'the queue stores one line');
await post({ id, status: 'cooking', station: 'cuisine' });
eq([!!row().lines[0].stationAccepted, row().lines[0].also[0].stationAccepted], [false, true], 'the kitchen takes its ticket, the counter has not');
await post({ id, status: 'ready', station: 'bar' });
eq(row().status, 'accepted', 'the counter is ready, the order is not');
await post({ id, status: 'ready', station: 'cuisine' });
eq([row().status, row().lines.length], ['ready', 1], 'the order is ready once both have answered');
await post({ id, status: 'recall', station: 'cuisine' });
eq([row().status, row().lines[0].stationReady, !!row().lines[0].also[0].stationReady], ['accepted', true, false], 'recalling the kitchen leaves the counter alone');

/* ── the other food tills: their menu and their production tickets ── */
const other = vm.createContext({ window: {}, real: () => true, carteSlug: () => 'shop', carteRaw: () => JSON.stringify(published), hash: () => 0 });
const state = read('assets/vertical-state.js'), from = state.lastIndexOf('\n  function ', state.indexOf('catStation = Object.create(null)'));
vm.runInContext(`${state.slice(from, state.indexOf('  var carteSubs = []'))}; this.carte = ${/function (\w+)/.exec(state.slice(from))[1]}();`, other);
eq(other.carte.items.map((i) => [i.station, i.also]), [['Cuisine', []], ['Comptoir', ['Cuisine']], ['Comptoir', []]], 'a fast-food or pizzeria till reads every station');
const prod = { window: {}, document: {} }; vm.createContext(prod); vm.runInContext(read('assets/food-production-print.js'), prod);
const jobs = prod.window.KiwiFoodProductionPrint.plan({ trade: 'fastfood', ref: '12', at: 1, lines: [{ name: 'Crêpe', qty: 2, station: 'Comptoir', also: ['Cuisine', 'Comptoir'] }, { name: 'Coca', qty: 1, station: 'Comptoir' }] });
eq(jobs.map((j) => [j.station, j.payload.items.map((i) => i.qty + '× ' + i.name)]), [['Comptoir', ['2× Crêpe', '1× Coca']], ['Cuisine', ['2× Crêpe']]], 'and prints one ticket per station');

console.log(`menu-section-stations-test: ${checks} checks passed`);
