#!/usr/bin/env node
/* tools/takeaway-reopen-formula-test.mjs · a reopened takeaway order keeps each
 * plate's own choices.
 *
 * Pasta Corner, 5 Dec 2026, order #94: two « Prépare ton Plat » (penne /
 * champignon / poulet, then spaghetti / rosa pomodoro / crema / boulettes) and
 * a panacotta. The cashier reopened it from the takeaway board, added a third
 * plate and cashed it. The kitchen ticket was right; the sale, the receipt and
 * the stock got the first plate's choices on every plate, twice, and lost the
 * spaghetti plate. vrapCartItems() matched each cart line back to the order BY
 * NAME, so every « Prépare ton Plat » took the first plate's formulaUid; and the
 * till's line counter restarts at every load, so a plate added after a reload
 * could reuse an id the reopened order already carries.
 *
 * This runs the shipped openVrapOrder() and vrapCartItems() from
 * assets/caisse-kitchen.js, then receiptLinesFromOrder() from
 * assets/caisse/receipts.js, which builds the sale lines. */
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');
function fn(source, name) {
  const at = source.search(new RegExp('\\n\\s*function ' + name + '\\('));
  assert.ok(at >= 0, name + ' exists');
  let i = source.indexOf('{', source.indexOf('function ' + name + '(', at)), depth = 0;
  for (let j = i; j < source.length; j++) {
    if (source[j] === '{') depth++;
    else if (source[j] === '}' && --depth === 0) return source.slice(source.indexOf('function ' + name + '(', at), j + 1);
  }
  throw new Error('unbalanced ' + name);
}
const kitchen = read('assets/caisse-kitchen.js');
const receipts = read('assets/caisse/receipts.js');

const order = {
  num: 94, type: 'takeaway', paid: false,
  items: [
    { q: 1, n: 'Prépare ton Plat', p: 81, kind: 'formula', formulaUid: 'ln5', stations: ['st_81'] },
    { q: 1, n: 'Penne', p: 0, kind: 'formula-part', formulaUid: 'ln5', stations: ['st_81'] },
    { q: 1, n: 'Sauce Champignon', p: 0, kind: 'formula-part', formulaUid: 'ln5', stations: ['st_81'] },
    { q: 1, n: 'Poulet', p: 0, kind: 'formula-part', formulaUid: 'ln5', stations: ['st_81'] },
    { q: 1, n: 'Prépare ton Plat', p: 84, kind: 'formula', formulaUid: 'ln9', stations: ['st_81'] },
    { q: 1, n: 'Spaghetti', p: 0, kind: 'formula-part', formulaUid: 'ln9', stations: ['st_81'] },
    { q: 1, n: 'Rosa Pomodoro', p: 0, kind: 'formula-part', formulaUid: 'ln9', stations: ['st_81'] },
    { q: 1, n: 'Crema di Fromaggi', p: 0, kind: 'formula-part', formulaUid: 'ln9', stations: ['st_81'] },
    { q: 1, n: 'Boulettes de viande & épinard', p: 0, kind: 'formula-part', formulaUid: 'ln9', stations: ['st_81'] },
    { q: 1, n: 'Panacotta', p: 35, stations: ['st_81'] },
  ],
};
const menu = [
  { id: 'it_26', name: 'Prépare ton Plat', price: 81 }, { id: 'it_6', name: 'Penne', price: 0 },
  { id: 'it_7', name: 'Spaghetti', price: 0 }, { id: 'it_67', name: 'Sauce Champignon', price: 0 },
  { id: 'it_14', name: 'Rosa Pomodoro', price: 0 }, { id: 'it_15', name: 'Crema di Fromaggi', price: 0 },
  { id: 'it_21', name: 'Poulet', price: 0 }, { id: 'it_63', name: 'Boulettes de viande & épinard', price: 0 },
  { id: 'it_66', name: 'Panacotta', price: 35 },
];
const c = {
  console, kdsOrders: [order], mode: 'vrap', cart: [], lineSeq: 0, carteState: { formulaItems: [] }, menuItems: menu,
  setMode() {}, setVrapView() {}, renderMenu() {}, renderCart() {}, $: () => null,
  savedTakeawaySplitFor: () => false, openSplitModal() {}, ticketNo: (o) => '#' + o.num,
  menuLineFind: (pred) => menu.find(pred) || null,
  kdsStations: () => [{ id: 'st_81' }], kdsStationFor: () => 'st_81',
  lineLabel: (l) => l.name, lineCat: () => '',
  currentOrder: () => ({ setEditing() {}, setDiscount() {}, replaceCart(lines) { c.cart = lines; } }),
};
vm.createContext(c);
vm.runInContext('var vrapEditingNum = null, vrapDiscount = null; var newLineUid = () => "ln" + (++lineSeq);\n'
  + ['vrapFinancialItems', 'openVrapOrder', 'vrapCartItems'].map((n) => fn(kitchen, n)).join('\n')
  + '\n' + ['formulaPartSupplement', 'receiptLinesFromOrder'].map((n) => fn(receipts, n)).join('\n'), c);

let checks = 0;
const pass = (t) => { checks++; console.log('  ✓ ' + t); };

// The page was reloaded before the order is reopened: the counter starts over.
c.openVrapOrder(94);
assert.equal(c.cart.length, 10);
// The cashier adds a third plate, the way catalogue.js does: a fresh uid for the formula.
const uid = c.newLineUid();
c.cart.push({ uid, id: 'it_26', name: 'Prépare ton Plat', price: 81, qty: 1, kind: 'formula', formulaUid: uid, formulaChoices: [] });
for (const [id, name] of [['it_6', 'Penne'], ['it_67', 'Sauce Champignon'], ['it_21', 'Poulet']]) {
  c.cart.push({ uid: c.newLineUid(), id, name, price: 0, qty: 1, kind: 'formula-part', formulaUid: uid, formulaChoices: [] });
}
assert.ok(!['ln5', 'ln9'].includes(uid), 'a plate added after a reload gets an id the reopened order does not use (got ' + uid + ')');
pass('a plate added after reopening gets its own id (' + uid + '), not one of the order\'s');

const items = c.vrapCartItems(order);
const plates = items.filter((i) => i.kind === 'formula').map((i) => i.formulaUid);
assert.equal(new Set(plates).size, 3, 'three plates, three ids: ' + plates.join(','));
assert.equal(plates[1], 'ln9', 'the spaghetti plate keeps its own id');
pass('each plate keeps its own id: ' + plates.join(', '));

// What the sale records: same shape as the cart the till pays from.
const cart = items.map((i, k) => ({ uid: 'p' + k, id: (menu.find((m) => m.name === i.n) || {}).id, name: i.n, qty: i.q, price: i.p, kind: i.kind, formulaUid: i.formulaUid }));
const sale = c.receiptLinesFromOrder(cart).filter((l) => l.kind === 'formula').map((l) => l.formulaChoices.map((x) => x.name).join(' / '));
assert.deepEqual(sale, [
  'Penne / Sauce Champignon / Poulet',
  'Spaghetti / Rosa Pomodoro / Crema di Fromaggi / Boulettes de viande & épinard',
  'Penne / Sauce Champignon / Poulet',
]);
pass('the sale lists each plate with its own choices, once');
// An order taken late in a session carries high ids (#138 had ln23 and ln26).
// After a reload the counter restarts: a plate added on reopening must not reuse them.
c.lineSeq = 0;
c.kdsOrders.push({ num: 95, type: 'takeaway', paid: false, items: [
  { q: 1, n: 'Prépare ton Plat', p: 81, kind: 'formula', formulaUid: 'ln23', stations: ['st_81'] },
  { q: 1, n: 'Penne', p: 0, kind: 'formula-part', formulaUid: 'ln23', stations: ['st_81'] },
] });
c.openVrapOrder(95);
const fresh = Array.from({ length: 30 }, () => c.newLineUid());
assert.ok(!fresh.includes('ln23'), 'the counter skips past the reopened order\'s ids (lineSeq ' + c.lineSeq + ')');
pass('after a reload, new lines never reuse a reopened order\'s ids (next ' + fresh[0] + ')');
// Defence in depth: a cart whose plates all carry one id (the shape #94 was
// paid with) must still put each choice under the plate it follows.
const broken = cart.map((l) => (l.kind ? Object.assign({}, l, { formulaUid: 'ln5' }) : l));
assert.deepEqual(c.receiptLinesFromOrder(broken).filter((l) => l.kind === 'formula').map((l) => l.formulaChoices.map((x) => x.name).join(' / ')), [
  'Penne / Sauce Champignon / Poulet',
  'Spaghetti / Rosa Pomodoro / Crema di Fromaggi / Boulettes de viande & épinard',
  'Penne / Sauce Champignon / Poulet',
]);
// A part whose id matches no plate follows the plate before it too.
const orphan = cart.map((l, k) => (k === 6 ? Object.assign({}, l, { formulaUid: 'ln404' }) : l));
assert.equal(c.receiptLinesFromOrder(orphan).filter((l) => l.kind === 'formula')[1].formulaChoices.length, 4, 'the orphan part stays on its plate');
pass('shared or unknown plate ids fall back to line order: each plate keeps its choices');
/* Restaurant, 11 Dec 2026: 18 crashes of the kitchen screen in one evening
 * (« i.stations.includes »). A house delivery reopened or paid at the till put
 * its fee line among the dishes, with no station: every station tab then threw,
 * for every order on the board. The fee lives on the order; a line without a
 * station (a service restored from an older version) finds one before it is read. */
const delivery = read('assets/caisse/delivery.js');
Object.assign(c, {
  kdsStations: () => [{ id: 'st_81' }, { id: 'bar' }], kdsStationFor: (m) => (m && m.name === 'Citronnade' ? 'bar' : 'st_81'),
  itemStations: () => ({ also: [] }), dlvT: () => 'Livraison', counterFlow: undefined,
});
menu.push({ id: 'it_90', name: 'Citronnade', price: 20 });
vm.runInContext([...['keepKitchenSides', 'kitchenLinesReady'].map((n) => fn(read('assets/caisse/courses.js'), n)), ...['dlvKitchenLine', 'dlvFeeLines', 'dlvKeepFees'].map((n) => fn(delivery, n)),
  ...['saveVrapBillItems', 'saveVrapEdits', 'kdsEnsureFormulaParents', 'kdsMatches', 'kdsViewStatus'].map((n) => fn(kitchen, n))].join('\n')
  + '\nvar vrapEditingNum = 96;', c);
const home = { num: 96, type: 'takeaway', paid: false, status: 'cooking', total: 90, delivery: { id: 'maison', name: 'Livraison', ref: '', fee: 15 },
  items: [{ q: 1, n: 'Penne', p: 55, stations: ['st_81'] }, { q: 1, n: 'Citronnade', p: 20, stations: ['bar'] }] };
c.kdsOrders.push(home);
c.openVrapOrder(96);
assert.deepEqual(c.cart.map((l) => l.kind || l.name), ['Penne', 'Citronnade', 'fee'], 'the reopened bill shows its delivery fee');
c.saveVrapEdits();
assert.deepEqual(home.items.map((i) => i.n + ' ' + i.stations), ['Penne st_81', 'Citronnade bar'], 'the fee is never a dish');
assert.equal(home.total, 90, 'the order still totals its fee');
for (const sid of ['all', 'st_81', 'bar']) assert.equal(typeof c.kdsViewStatus(home, sid), 'string', 'the « ' + sid + ' » tab opens');
c.openVrapOrder(96);
assert.equal(c.cart.filter((l) => l.kind === 'fee').length, 1, 'reopened again, the fee is there once');
c.cart.find((l) => l.kind === 'fee').price = 25; c.saveVrapEdits();
assert.equal(c.vrapFinancialItems(home).find((i) => i.kind === 'fee').p, 25, 'a fee changed on the bill stays changed');
c.cart = c.cart.filter((l) => l.kind !== 'fee'); c.saveVrapEdits();
assert.equal(c.vrapFinancialItems(home).some((i) => i.kind === 'fee'), false, 'a fee taken off the bill stays off');
pass('a reopened delivery keeps its fee on the bill and out of the kitchen');
const old = { num: 97, type: 'takeaway', status: 'new', items: [{ q: 1, n: 'Citronnade', p: 20 }, { q: 1, n: 'Livraison', p: 15, kind: 'fee' }, null] };
assert.equal(c.kdsMatches(old, 'bar'), true); assert.equal(c.kdsMatches(old, 'st_81'), false);
assert.deepEqual(old.items.map((i) => i.n), ['Citronnade'], 'an older service keeps its dishes, without the fee');
pass('a service saved by an older version no longer stops the kitchen screen');
console.log('✓ takeaway-reopen-formula · ' + checks + ' checks');
