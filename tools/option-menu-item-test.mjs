#!/usr/bin/env node
/* option-menu-item-test · an option choice that IS a menu item.
 *
 * Browse (20 Dec 2026): « Boissons à volonté · 50 MAD » on any dish, with drinks
 * that are also sold alone. Picked from the menu, the drink must leave from the
 * bar (its own printer), from its own stock, at its own cost, and disappear when
 * it is sold out, while the bill stays one line at one price. Every surface runs
 * its real code here: the server, its queue, the till, its paper, the tablet's
 * line rule, the stock ledger and the cost engine.
 *   node tools/option-menu-item-test.mjs */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { DatabaseSync } from 'node:sqlite';
import { sanitizeMenu } from '../functions/api/menu.js';
import { priceOrder } from '../functions/api/order/_guest-pricing.js';
import { openSides, closeSides } from '../functions/api/_rules-kitchen-sides.js';
import { buildGlovoMenu } from '../functions/api/channel/glovo/_glovo-menu.js';
import { tillToken, TILL_COOKIE } from '../functions/auth/_lib.js';
import * as queue from '../functions/api/order/queue.js';

const require = createRequire(import.meta.url);
const read = (f) => fs.readFileSync(new URL('../' + f, import.meta.url), 'utf8');
const between = (src, a, b) => {
  const from = src.indexOf(a), to = src.indexOf(b, from + a.length);
  return from < 0 || to < 0 ? 'SOURCE NOT FOUND' : src.slice(from, to);   // not JavaScript: the vm refuses it
};
const plain = (v) => JSON.parse(JSON.stringify(v));
let checks = 0;
const eq = (got, want, label) => { assert.deepEqual(plain(got), want, label); checks++; };

const raw = () => ({
  stations: [{ id: 'cuisine', name: 'Cuisine' }, { id: 'bar', name: 'Bar' }], kitchenId: 'cuisine',
  cats: [{ id: 'c', name: 'Plats', station: 'cuisine' }, { id: 'b', name: 'Boissons', station: 'bar' }],
  opts: [{ id: 'boissons', name: 'Boissons', kind: 'many', required: false, price: 50, max: 3, choices: [
    { id: 'oc1', name: 'Coca', price: 0, itemId: 'coca' }, { id: 'oc2', name: 'Jus', price: 5, itemId: 'jus' },
    { id: 'oc3', name: 'Yaourt', price: 0, itemId: 'yaourt' }, { id: 'oc4', name: 'Sans glaçons', price: 0 }] }],
  items: [
    { id: 'pancake', name: 'Pancakes', catId: 'c', price: 60, avail: true, opts: ['boissons'] },
    { id: 'coca', name: 'Coca', catId: 'b', price: 18, avail: true },
    { id: 'jus', name: 'Jus', catId: 'b', price: 25, avail: true },
    { id: 'yaourt', name: 'Yaourt', catId: 'c', price: 22, avail: true },
  ],
});
const published = sanitizeMenu(raw());
eq(published.opts[0].choices.map((c) => c.itemId || ''), ['coca', 'jus', 'yaourt', ''], 'publishing keeps the link, and a written choice stays a plain choice');

/* ── the server: one price, and the drink carries the bar ── */
const shop = (menu) => ({ DB: { prepare: () => ({ bind() { return this; }, first: async () => ({ data: JSON.stringify(menu), updated_ts: 1 }) }) } });
const pick = (...ids) => ids.map((choiceId) => ({ group: 'boissons', choiceId, label: raw().opts[0].choices.find((c) => c.id === choiceId).name }));
const order = (menu, ids, qty = 2) => priceOrder(shop(menu), 'shop', [{ id: 'pancake', qty, optionChoices: pick(...ids) }], { now: 1, publicCaller: true });
const priced = await order(published, ['oc1', 'oc2', 'oc3']);
eq([priced.lines.length, priced.lines[0].unitPrice, priced.total], [1, 115, 230], 'one line, one price: the drink is never charged at its own price');
eq(priced.lines[0].visuals.map((v) => v.station || ''), ['bar', 'bar', ''], 'the drinks carry the bar, the yogurt stays with its dish');

const soldOut = sanitizeMenu({ ...raw(), items: raw().items.map((i) => (i.id === 'coca' ? { ...i, avail: false } : i)) });
const refused = await order(soldOut, ['oc1']);
eq([refused.unavailable, refused.lines.length], [['Coca'], 0], 'a sold-out drink is refused by name');
eq((await order(soldOut, ['oc2'])).total, 230, 'the others still sell');
const forced = { ...soldOut, opts: [{ ...soldOut.opts[0], required: true, choices: [soldOut.opts[0].choices[0]] }] };
eq((await order(forced, [])).invalidOptions, [], 'a required option whose only drink ran out does not block the dish');

/* ── the stations: opened to read, closed to write, nothing lost ── */
const lines = priced.lines.map((l) => ({ ...l, uid: 'ln-1', note: 'bien chaud', station: 'cuisine' }));
const open = openSides(lines);
eq(open.map((l) => [l.name, l.qty, l.station, l.unitPrice]), [['Pancakes', 2, 'cuisine', 115], ['Coca', 2, 'bar', 0], ['Jus', 2, 'bar', 0]], 'the bar reads the drinks, in the quantity of the dish');
eq(open[0].visuals.map((v) => v.name), ['Yaourt'], 'the kitchen no longer reads the drinks');
eq(closeSides(open), plain(lines), 'closing gives the order back exactly');
eq(openSides(open), plain(open), 'opening twice changes nothing');
const old = [{ name: 'Burger', qty: 1, visuals: [{ emoji: '', name: 'À point' }], options: 'Cuisson: À point' }, null];
assert.equal(openSides(old)[0], old[0]); checks++;   // the same object: an order without links is untouched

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
const env = { DB, AUTH_SECRET: 'option-menu-item-test' }, MERCHANT = 'browse-test';
sql.prepare('INSERT INTO merchant_config (merchant, features, name, updated_ts) VALUES (?, ?, ?, ?)').run(MERCHANT, '{}', 'Browse test', Date.now());
const cookie = `${TILL_COOKIE}=${await tillToken(env.AUTH_SECRET, MERCHANT)}`;
const post = async (body) => {
  const res = await queue.onRequestPost({ env, waitUntil() {}, request: new Request('https://kiwi-os.com/api/order/queue', { method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: cookie }, body: JSON.stringify({ merchant: MERCHANT, ...body }) }) });
  return { status: res.status, ...(await res.json().catch(() => ({}))) };
};
const row = (id) => { const r = sql.prepare('SELECT status, lines, total FROM orders WHERE id = ?').get(id); return { status: r.status, total: r.total, lines: JSON.parse(r.lines) }; };

/* ── the till: its real menu mapping, kitchen items, relay and paper ── */
const catalogue = read('assets/caisse/catalogue.js'), send = read('assets/caisse-kitchen/send-from-floor.js'), model = read('assets/caisse-kitchen/kds-model.js');
const till = vm.createContext({ window: {}, d: published, carteState: {}, menuItems: published.items.map((i) => ({ ...i, station: i.catId === 'b' ? 'bar' : 'cuisine' })),
  kdsStations: () => published.stations, kdsKitchenId: () => 'cuisine', courseMenuOn: () => false, globalThis: {} });
vm.runInContext(`
  ${between(catalogue, '      const onSale = new Set(', '      const stIds')}
  ${between(catalogue, '    function menuLineFind(', '    function carteSlug(')}
  ${between(catalogue, '    const optText', '    /* Le nom tel')}
  ${between(catalogue, '    function itemOptGroups(item) {', '    const optText')}
  ${between(model, '    function kdsStationFor(m) {', '\n    }\n')}\n    }
  ${between(read('assets/caisse/courses.js'), '    /* GENERATED SHARED KiwiKitchenSides BEGIN', '    /* Copie exacte')}
  ${between(send, '    function kitchenItemsFromLines(', '    /* ═══════ À SUIVRE')}
  ${between(read('assets/caisse-kitchen/kitchen-paper.js'), '    function kitchenPaperItems(', '    function printKitchenTickets(')}
  this.items = kitchenItemsFromLines; this.relay = relayLinesFromCaisse; this.paper = kitchenPaperItems; this.groups = itemOptGroups; this.keep = keepKitchenSides;`, till);
const chosen = [{ g: 'boissons', c: 'oc1', cn: 'Coca', p: 50 }, { g: 'boissons', c: 'oc3', cn: 'Yaourt', p: 0 }];
const cart = [{ id: 'pancake', uid: 'ln-9', name: 'Pancakes', qty: 2, price: 110, note: 'bien chaud', opts: chosen }];
const cooked = till.items(cart);
const paper = (station) => till.paper(cooked, station, 'cuisine').map((i) => [i.qty, i.name, i.note]);
eq(paper('bar'), [[2, 'Coca', 'avec Pancakes']], 'the bar printer gets the drink and the dish it goes with');
eq(paper('cuisine'), [[2, 'Pancakes', 'Yaourt · "bien chaud"']], 'the kitchen printer gets the dish without the drink');
eq(cooked.reduce((s, i) => s + i.p * i.q, 0), 220, 'the ticket is worth the bill, the drink adds nothing');
eq(till.keep(cooked, [{ ...cooked[0], q: 3 }]).map((i) => [i.n, i.q]), [['Pancakes', 3], ['Coca', 3]], 'a reopened takeaway keeps its drink at the new quantity');

const relayed = till.relay(cart);
eq([relayed.length, relayed[0].visuals.map((v) => v.station || '')], [1, ['bar', '']], 'the till sends one line, its drink marked for the bar');
const id = 'ord-linked-test-01';
const created = await post({ create: { id, mode: 'takeout', lines: relayed } });
eq([created.ok, row(id).total, row(id).lines[0].visuals[0].station], [true, 220, 'bar'], 'the queue stores the line and the station of the drink');
await post({ id, status: 'cooking', station: 'bar' });
eq([!!row(id).lines[0].stationAccepted, row(id).lines[0].visuals[0].stationAccepted], [false, true], 'the bar takes the drink, the kitchen has not started');
const half = await post({ id, status: 'ready', station: 'bar' });
eq([half.status, row(id).status, row(id).lines.length], ['accepted', 'accepted', 1], 'the bar is ready, the order is not');
await post({ id, status: 'ready', station: 'cuisine' });
eq([row(id).status, row(id).lines[0].visuals[0].stationReady], ['ready', true], 'the order is ready once both have answered');
const recalled = await post({ id, status: 'recall', station: 'bar' });
eq([recalled.recalled, row(id).status, !!row(id).lines[0].visuals[0].stationReady, row(id).lines[0].stationReady], [true, 'accepted', false, true], 'recalling the bar brings back the drink only');

/* ── sold out: hidden everywhere ── */
const tillOff = vm.createContext({ d: soldOut, carteState: {} });
vm.runInContext(`${between(catalogue, '      const onSale = new Set(', '      const stIds')}
  ${between(catalogue, '    function itemOptGroups(item) {', '    const optText')}; this.groups = itemOptGroups;`, tillOff);
eq(tillOff.groups({ opts: ['boissons'] })[0].choices.map((c) => c.name), ['Jus', 'Yaourt', 'Sans glaçons'], 'the till hides the sold-out drink');
const carte = vm.createContext({ d: soldOut, allItems: soldOut.items, optionGroups: {} });
vm.runInContext(`${between(read('assets/serveur/carte.js'), '      const lib = {}', '      optionGroups = lib;')} optionGroups = lib;`, carte);
eq(carte.optionGroups.boissons.vals.length, 3, 'the waiter app hides it');
const page = vm.createContext({ data: soldOut, allItems: soldOut.items, OPT: {} });
vm.runInContext(between(read('assets/orderpro/menu.js'), '      const groups = new Map()', '      /* Every language'), page);
eq(page.OPT.boissons.choices.length, 3, 'the QR page hides it');
const single = (menu) => buildGlovoMenu({ ...menu, opts: [{ ...menu.opts[0], kind: 'one' }] }).menu.attributes.find((a) => a.id === 'boissons.oc1').available;
eq([single(published), single(soldOut)], [true, false], 'Glovo marks it unavailable');

/* ── stock: the drink leaves like a drink sold alone ── */
const costs = { ingredients: [{ id: 'orange', name: 'Orange', useCost: 3, stockId: 'orange' }], items: { coca: { cost: 6 } }, recipes: {
  jus: { status: 'complete', name: 'Jus', yield: 1, lines: [{ ing: 'orange', qty: 4, stock: 'orange', stockQty: 4 }] },
  'opt:oc1': { status: 'complete', kind: 'option', name: 'Coca', group: 'boissons', groupName: 'Boissons', item: 'coca', yield: 1, lines: [] },
  'opt:oc2': { status: 'complete', kind: 'option', name: 'Jus', group: 'boissons', groupName: 'Boissons', item: 'jus', yield: 1, lines: [] },
} };
function ledger() {
  const memory = new Map();
  const window = { KiwiEnv: { isReal: () => true }, KiwiCloudDoc: { currentSlug: () => 'linked' }, addEventListener() {}, KiwiCost: { doc: () => costs } };
  const ctx = vm.createContext({ window, console, navigator: { onLine: false }, setTimeout() {}, setInterval() {}, fetch: async () => ({ ok: false, json: async () => ({}) }),
    localStorage: { getItem: (k) => memory.get(k) ?? null, setItem: (k, v) => memory.set(k, String(v)), removeItem: (k) => memory.delete(k) } });
  vm.runInContext(read('assets/inventory-ledger.js'), ctx);
  ['coca', 'orange'].forEach((i) => window.KiwiInventory.add({ id: 'open-' + i, itemId: i, qty: 100, unitCost: 2, reason: 'receipt', occurredTs: 100 }));
  vm.runInContext(read('assets/inventory-consumption.js'), ctx);
  const sum = (i, reason) => Math.abs(window.KiwiInventory.history(i).filter((r) => r.reason === reason).reduce((s, r) => s + r.qty, 0));
  return { C: window.KiwiInventoryConsumption, out: (i) => sum(i, 'sale'), back: (i) => sum(i, 'sale-reversal') };
}
const stock = ledger();
const sale = { id: 's1', ref: '#1', ts: 2000, lines: [{ itemId: 'pancake', name: 'Pancakes', qty: 2, opts: [{ g: 'boissons', c: 'oc1', cn: 'Coca' }, { g: 'boissons', c: 'oc2', cn: 'Jus' }] }] };
stock.C.record(sale); stock.C.record(sale);
eq([stock.out('coca'), stock.out('orange')], [2, 8], 'two cans by their article, eight oranges by the recipe of the juice, once even if replayed');
stock.C.reverse('#1', 'test', 's1');
eq([stock.back('coca'), stock.back('orange')], [2, 8], 'cancelling gives them back');
const waiter = ledger();
waiter.C.record({ id: 's2', ref: '#2', ts: 2000, lines: [{ itemId: 'pancake', name: 'Pancakes', qty: 1, options: 'Boissons: Coca' }] });
eq(waiter.out('coca'), 1, 'an order that only carries the server text finds the drink too');
const inFormula = ledger();
inFormula.C.record({ id: 's3', ref: '#3', ts: 2000, lines: [{ kind: 'formula', name: 'Menu', qty: 1, opts: [{ g: 'boissons', c: 'oc1' }], formulaChoices: [{ itemId: 'jus', qty: 1 }] }] });
eq([inFormula.out('coca'), inFormula.out('orange')], [1, 4], 'on a formula, its option leaves with its dishes');

/* ── cost and editor: the real dashboard modules ── */
globalThis.window = undefined;
const rules = require('../assets/menu-catalog.js');
eq(rules.patchGroup(published.opts[0], { name: 'Softs', price: '40' }).choices[0].itemId, 'coca', 'editing the group keeps the links');
const mem = new Map(), noop = () => {};
const win = { addEventListener: noop, console }; win.window = win;
win.KiwiStore = { currentVenue: () => 'v', subscribe: noop, define(feature, o) {
  const key = 'k:' + feature, get = () => (mem.has(key) ? JSON.parse(mem.get(key)) : o.blank()), set = (d) => { mem.set(key, JSON.stringify(d)); return d; };
  return { get, set, update(fn) { const d = get(); return set(fn(d) ?? d); }, subscribe: noop, cloud: () => null };
} };
const live = { opts: plain(published.opts), items: published.items, cats: published.cats, stations: published.stations };
let changed = noop;
win.KiwiVenue = { getVenue: () => 'v' };
win.KiwiMenuStore = { data: () => live, subscribe: (fn) => { changed = fn; } };
const dash = vm.createContext({ window: win, console, clearTimeout: noop, setInterval: noop, setTimeout: (fn) => { fn(); return 0; },
  localStorage: { getItem: () => null, setItem: noop, removeItem: noop },
  document: { addEventListener: noop, querySelector: () => null, getElementById: () => null, head: { appendChild: noop }, createElement: () => ({ style: {} }) } });
vm.runInContext(read('assets/cost.js'), dash);
vm.runInContext(read('assets/menu-option-stock.js'), dash);
const C = win.KiwiCost, rec = (c) => C.doc().recipes['opt:' + c];
eq([rec('oc1').item, rec('oc1').groupName, rec('oc4') || null], ['coca', 'Boissons', null], 'the link is filed privately, a written choice files nothing');
C.setItemCost('pancake', 20); C.setItemCost('coca', 6);
const cost = (opts) => C.ledger([{ id: 'r1', ref: 'r1', ts: 1000, amount: 220, lines: [{ itemId: 'pancake', name: 'Pancakes', qty: 2, total: 220, opts }] }]).lines[0].unit;
eq([cost([]), cost([{ g: 'boissons', c: 'oc1' }]), cost([{ g: 'boissons', c: 'oc2' }])], [20, 26, null], 'the margin counts the dish and the drink, and a drink without a cost leaves the line unpriced');
const at = rec('oc1').at; changed();
eq(rec('oc1').at, at, 'nothing is rewritten when nothing changed');
live.opts[0].name = 'Softs'; live.opts[0].choices[0].itemId = 'jus'; changed();
eq([rec('oc1').item, rec('oc1').groupName], ['jus', 'Softs'], 'renaming the group or changing the drink follows');
delete live.opts[0].choices[0].itemId; changed();
eq(rec('oc1') || null, null, 'an unlinked choice stops taking stock');
live.opts[0].choices[1].id = 'oc9'; changed();
eq([rec('oc2') || null, rec('oc9').item], [null, 'jus'], 'a drink removed then picked again keeps a single link, so a text-only order still finds it');

console.log(`✓ option-menu-item-test · ${checks} checks`);
