#!/usr/bin/env node
/* mall-hand-now-test · a drink sold alone in a mall restaurant.
 *
 * Jon's Burgers (22 Dec 2026): a Coca-Cola from the fridge took a bipeur and
 * sent a ticket to the kitchen. A menu section can now be « Remis au comptoir »:
 * an order made only of its products gets no bipeur and nothing in the kitchen.
 * One dish, or a menu, and the whole order goes to the kitchen as before.
 * The real till, dashboard, publish, queue and poll code run here.
 *   node tools/mall-hand-now-test.mjs */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { DatabaseSync } from 'node:sqlite';
import { sanitizeMenu } from '../functions/api/menu.js';
import { mergeMenu } from '../functions/api/_rules-menu-merge.js';
import { tillToken, TILL_COOKIE } from '../functions/auth/_lib.js';
import * as queue from '../functions/api/order/queue.js';

const read = (f) => fs.readFileSync(new URL('../' + f, import.meta.url), 'utf8');
const between = (src, a, b) => { const i = src.indexOf(a), j = src.indexOf(b, i + a.length); return i < 0 || j < 0 ? 'SOURCE NOT FOUND' : src.slice(i, j); };
const plain = (v) => JSON.parse(JSON.stringify(v));
let checks = 0;
const eq = (got, want, label) => { assert.deepEqual(plain(got), want, label); checks++; };

/* ── the dashboard switch, the merge of two devices, the publish ── */
const state = read('assets/menu-catalog/state.js');
let data = { cats: [{ id: 'b', name: 'Boisson' }, { id: 't', name: 'Tacos' }] };
const dash = vm.createContext({ catById: (d, id) => d.cats.find((c) => c.id === id), store: { update: (fn) => { data = fn(data); } } });
vm.runInContext(between(state, '  function setCategoryHandNow(', '  function addStation(') + ';this.set = setCategoryHandNow;', dash);
dash.set('t', false); dash.set('b', true);
eq(data.cats.map((c) => c.handNow ?? null), [true, null], 'on is written; a section never touched stays as it was');
dash.set('b', false);
eq(data.cats[0].handNow, false, 'off stays written');
eq(sanitizeMenu({ cats: [{ id: 'b', name: 'B', handNow: true }, { id: 't', name: 'T', handNow: 'yes' }, { id: 'o', name: 'O', handNow: false }], items: [] }).cats.map((c) => c.handNow ?? null),
  [true, null, false], 'publishing keeps the switch, and only a real yes or no');
const joined = mergeMenu({ cats: [{ id: 'b', name: 'B' }, { id: 'c', name: 'C' }] }, { cats: [{ id: 'b', name: 'Bar' }, { id: 'c', name: 'C' }] },
  { cats: [{ id: 'b', name: 'B', handNow: false }, { id: 'c', name: 'C' }] }).value.cats;
eq([joined[0].name, joined[0].handNow, 'handNow' in joined[1]], ['Bar', false, false], 'merging two devices carries it');

/* ── the till ── */
const item = (id, handNow, more = {}) => ({ id, name: id, handNow, ...more });
const MENU = [item('coca', true), item('eau', true), item('tacos', false), item('menu', true, { formula: { slots: [] } })];
const OPTS = [
  { id: 'gout', choices: [{ id: 'citron' }] },
  { id: 'plus', choices: [{ id: 'eau2', itemId: 'eau' }, { id: 'tac2', itemId: 'tacos' }] },
  { id: 'pk', pack: true, choices: [{ id: 'yes' }] },
];
function till(mall = true) {
  const toasts = [], printed = [], on = {}, timers = [];
  const window = { KiwiConfig: { features: { mallRestaurant: mall } }, KiwiDiscountPolicy: { counterFlow: () => ({ typeAtPay: true }) }, addEventListener: (n, f) => { on[n] = f; } };
  const c = vm.createContext({ window, console, MENU, OPTS, setTimeout: (f) => timers.push(f), toast: (m) => toasts.push(m), printKitchenTickets: (o) => printed.push(o.num) });
  vm.runInContext(`var mode = 'vrap', cart = [], vrapEditingNum = null, kdsOrders = [], tables = {}, selectedId = null, carteState = { opts: OPTS };
    const menuLineFind = (f) => MENU.find(f) || null;
    ${between(read('assets/caisse/courses.js'), '    function optionItem(o) {', '    /* Les postes d')}`, c);
  vm.runInContext(read('assets/caisse/counter-flow.js'), c);
  vm.runInContext(between(read('assets/caisse-kitchen/kds-model.js'), '    function kdsMatches(', '    function kdsViewStatus(')
    + between(read('assets/caisse-kitchen/takeaway-board.js'), '    function vrapIsCounterSale(', '    function vrapOrderCard('), c);
  const run = (s) => vm.runInContext(s, c);
  const pay = async (cart, num = 1) => {
    c.cart = cart; run('counterState()').type = 'emporter';
    if (!await run('counterTenderGate("cash")')) return null;
    c.order = { num, type: 'takeaway', status: 'new', sentAt: new Date(), items: cart.map((l) => ({ n: l.name, q: l.qty, stations: ['cuisine'] })), relayLines: cart.map((l) => ({ name: l.name, qty: l.qty, unitPrice: 10, id: l.id })) };
    run('counterStampOrder(order); kdsOrders.push(order); if (!mallKitchenHolds(order, order.items)) printKitchenTickets(order);');
    if (on['kiwi:sale-paid']) on['kiwi:sale-paid']();
    timers.splice(0).forEach((f) => f());
    return c.order;
  };
  return { c, run, pay, toasts, printed };
}
const L = (id, more = {}) => ({ id, name: id, qty: 1, price: 10, opts: [], ...more });
const T = till(), alone = await T.pay([L('coca', { qty: 2 }), L('eau')]);
eq([alone.handNow, alone.status, alone.pager || 0, alone.relayLines[0].handNow], [true, 'ready', 0, true], 'drinks alone: no bipeur, ready at once');
eq([T.printed, T.toasts], [[], ['À remettre tout de suite · sans bipeur']], 'nothing prints in the kitchen, the cashier is told');
eq([T.run('kdsMatches(kdsOrders[0], "all")'), T.run('vrapIsCounterSale(kdsOrders[0])')], [false, true], 'not on the kitchen screen, closed by its payment');
const kitchen = async (cart, label) => { const t = till(), o = await t.pay(cart); eq([!!o.handNow, o.status, o.pager, t.printed, !!o.relayLines[0].handNow], [false, 'new', 1, [1], false], label); };
await kitchen([L('tacos'), L('coca')], 'a tacos with a separate drink: bipeur, everything in the kitchen');
await kitchen([L('coca'), L('tacos')], 'whatever the order of the lines');
await kitchen([L('menu', { kind: 'formula', formulaUid: 'f' }), L('coca', { kind: 'formula-part', formulaUid: 'f' })], 'a menu with its drink');
await kitchen([L('menu')], 'a menu filed in the drinks section');
await kitchen([L('libre')], 'an article the menu does not know');
await kitchen([L('coca', { opts: [{ g: 'plus', c: 'tac2' }] })], 'a drink with a dish chosen as an option');
await kitchen([L('coca', { opts: [{ g: 'pk', c: 'yes' }] })], 'a drink taken with a pack');
eq((await till().pay([L('coca', { opts: [{ g: 'gout', c: 'citron' }, { g: 'plus', c: 'eau2' }] })])).handNow, true, 'a lemon slice or a second drink changes nothing');
const off = till(false), plainOrder = await off.pay([L('coca')]);
eq([plainOrder.handNow || false, plainOrder.pager || 0, off.printed], [false, 0, [1]], 'outside a mall: as before');
const M = till(); await M.pay([L('coca')]); const next = await M.pay([L('tacos')], 2);
eq([next.handNow || false, next.pager, M.printed], [false, 1, [2]], 'the next order is an ordinary one');
/* the payment failed, the cashier adds a dish to the same order */
const F = till(); await F.pay([L('coca')]); F.c.vrapEditingNum = 1;
F.c.cart = [L('coca')]; eq(await F.run('counterTenderGate("cash")'), true, 'the same drinks can be paid again');
F.c.cart = [L('coca'), L('tacos')]; eq(await F.run('counterTenderGate("cash")'), false, 'a dish the kitchen would never see is refused');
/* the bill changed after the gate */
const G = till(); G.c.cart = [L('coca')]; G.run('counterState()').type = 'emporter'; await G.run('counterTenderGate("cash")');
G.c.cart = [L('tacos')]; G.c.order = { type: 'takeaway', status: 'new', items: [], relayLines: [{}] }; G.run('counterStampOrder(order)');
eq([G.c.order.handNow || false, G.c.order.status], [false, 'new'], 'the rule reads the bill again when the order is made');
const seen = {}; T.run('counterFromQueue')(seen, [{ name: 'Coca', handNow: true }]);
eq(seen.handNow, true, 'a second till knows it too');

/* ── the real queue, on the real schema ── */
const sql = new DatabaseSync(':memory:'); sql.exec(read('schema.sql'));
const DB = { prepare(q) { let a = []; const s = { bind(...v) { a = v.map((x) => (x === undefined ? null : x)); return s; }, first: () => sql.prepare(q).get(...a) ?? null,
  all: () => ({ results: sql.prepare(q).all(...a) }), run: () => ({ success: true, meta: { changes: sql.prepare(q).run(...a).changes } }) }; return s; },
async batch(l) { const o = []; for (const s of l) o.push(await s.run()); return o; } };
const env = { DB, AUTH_SECRET: 'mall-hand-now-test' }, SHOP = 'mall-test', waits = [];
sql.prepare('INSERT INTO merchant_config (merchant, features, name, updated_ts) VALUES (?, ?, ?, ?)').run(SHOP, '{"mallRestaurant":true}', 'Mall test', Date.now());
const headers = { 'Content-Type': 'application/json', Cookie: `${TILL_COOKIE}=${await tillToken(env.AUTH_SECRET, SHOP)}` };
const call = async (method, body, qs = '') => {
  const res = await queue[method === 'GET' ? 'onRequestGet' : 'onRequestPost']({ env, waitUntil: (p) => waits.push(p),
    request: new Request('https://kiwi-os.com/api/order/queue' + qs, { method, headers, ...(body ? { body: JSON.stringify({ merchant: SHOP, ...body }) } : {}) }) });
  await Promise.all(waits.splice(0)); return { status: res.status, ...(await res.json()) };
};
const poll = async (role) => (await call('GET', null, `?merchant=${SHOP}&since=0${role ? '&role=' + role : ''}`)).orders;
const send = (id, lines, mode = 'takeout') => call('POST', { create: { id, mode, table: mode === 'table' ? '4' : '', lines } });
const course = (id) => sql.prepare('SELECT sent_ts, served_ts FROM order_course WHERE order_id = ?').get(id);
const drink = await send('ord-hand-now-0001', alone.relayLines), food = await send('ord-hand-now-0002', [{ name: 'Tacos', qty: 1, unitPrice: 60 }, { name: 'Coca', qty: 1, unitPrice: 15 }]);
eq([drink.status, food.status, food.number - drink.number], ['ready', 'accepted', 1], 'the drink keeps its place in the numbers and is born ready');
eq([(await poll('kitchen')).map((o) => o.id), (await poll('')).map((o) => o.id)], [['ord-hand-now-0002'], ['ord-hand-now-0001', 'ord-hand-now-0002']], 'the kitchen screen never receives it, the tills do');
await call('POST', { id: 'ord-hand-now-0001', status: 'served', paid: true });
const paid = (await poll('')).find((o) => o.id === 'ord-hand-now-0001');
eq([paid.status, paid.paid, (await poll('kitchen')).length], ['served', true, 1], 'paying hands it over, marked paid');
eq([course('ord-hand-now-0001').sent_ts, course('ord-hand-now-0001').served_ts > 0, course('ord-hand-now-0002').sent_ts > 0], [null, true, true], 'it stays out of the kitchen times');
eq((await send('ord-hand-now-0003', [{ name: 'Coca', qty: 1, handNow: true }], 'table')).status, 'accepted', 'a table is never concerned');

console.log(`mall-hand-now-test: ${checks} checks passed`);
