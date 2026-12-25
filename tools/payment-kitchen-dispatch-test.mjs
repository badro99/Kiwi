#!/usr/bin/env node
import caisseTestSource from './caisse-test-source.cjs';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const source = caisseTestSource(fs.readFileSync(path.join(ROOT, 'kiwi-caisse.html'), 'utf8'));

function extractFunction(name) {
  const start = source.indexOf(`function ${name}(`);
  assert.notEqual(start, -1, `${name} exists`);
  const open = source.indexOf('{', start);
  let depth = 0;
  for (let i = open; i < source.length; i++) {
    if (source[i] === '{') depth++;
    if (source[i] === '}' && --depth === 0) return source.slice(start, i + 1);
  }
  throw new Error(`${name} has no closing brace`);
}

// A paid OrderPro takeaway leaves `held` once, prints once, and cannot print
// again when the server echo or a second payment callback revisits it.
const takeawayHarness = new Function(`
  ${caisseTestSource.orderDeclarations()}
  const prints = [], pushes = [];
  const window = {};
  const kdsEl = { classList: { contains: () => false } };
  const printKitchenTickets = (order, items, options) => prints.push({ order, items, options });
  const opPush = (order, status, extra) => pushes.push({ order, status, extra });
  const updateKdsCount = () => {};
  const kdsPaint = () => {};
  const persistShift = () => {};
  ${caisseTestSource.declarations('opTell', 'sayUntold')}
  ${extractFunction('dispatchHeldTakeaway')}
  const order = { num: 8, opId: 'op-takeout-8', status: 'held', items: [{ q: 1, n: 'Pasta' }] };
  const first = dispatchHeldTakeaway(order, true, true);
  const second = dispatchHeldTakeaway(order, true, true);
  return { first, second, order, prints, pushes };
`)();

assert.equal(takeawayHarness.first, true, 'payment dispatches a held takeaway');
assert.equal(takeawayHarness.second, false, 'the same order cannot dispatch twice');
assert.equal(takeawayHarness.order.status, 'new', 'the order becomes visible to KDS');
assert.equal(takeawayHarness.prints.length, 1, 'the kitchen ticket is printed exactly once');
assert.equal(takeawayHarness.prints[0].options.sourceId, 'op-takeout-8', 'paper dedup uses the canonical OrderPro id');
assert.equal(takeawayHarness.prints[0].options.remote, false,
  'the accepting caisse prints its own OrderPro ticket without requiring the remote hub lease');
assert.deepEqual(takeawayHarness.pushes.map(x => [x.status, x.extra.paid]), [['accepted', true]],
  'the customer queue learns that the paid order was accepted');

const freshTakeawayHarness = new Function(`
  ${caisseTestSource.orderDeclarations()}
  let mode = 'vrap', vrapEditingNum = null, kdsOrderSeq = 0;
  let cart = [{ id: 'pasta', name: 'Pasta', qty: 1, price: 40 }];
  const kdsOrders = [], prints = [], relays = [];
  const window = {};
  const kdsEl = { classList: { contains: () => false } };
  const kitchenItemsFromLines = lines => lines.map(line => ({ q: line.qty, n: line.name, p: line.price }));
  const relayLinesFromCaisse = lines => lines;
  const relayToKitchen = order => { relays.push(order.num); return Promise.resolve(null); };
  const printKitchenTickets = order => prints.push(order.num);
  const persistShift = () => {};
  const updateKdsCount = () => {};
  const kdsPaint = () => {};
  const opPush = () => {};
  const selectedId = null;
  const dispatchTableUnsentToKitchen = () => null;
  ${extractFunction('createTakeawayKitchenOrder')}
  ${extractFunction('dispatchHeldTakeaway')}
  ${extractFunction('dispatchUnsentKitchenBeforePayment')}
  const first = dispatchUnsentKitchenBeforePayment();
  const second = dispatchUnsentKitchenBeforePayment();
  return { first, second, vrapEditingNum, kdsOrders, prints, relays };
`)();

// Printing is deliberately scheduled after canonical-number allocation.
await Promise.resolve();

assert.equal(freshTakeawayHarness.kdsOrders.length, 1, 'paying a fresh counter cart creates one KDS order');
assert.equal(freshTakeawayHarness.prints.length, 1, 'the fresh counter cart prints once');
assert.equal(freshTakeawayHarness.relays.length, 1, 'the fresh counter cart reaches remote KDS once');
assert.equal(freshTakeawayHarness.vrapEditingNum, freshTakeawayHarness.kdsOrders[0].num,
  'checkout settles the exact kitchen order it just created');
assert.equal(freshTakeawayHarness.second, freshTakeawayHarness.first,
  're-entering the payment callback finds the existing order instead of creating another');

// Table acceptance dispatches each pending OrderPro order once, locally first,
// then acknowledges it to the server. Clearing orderProPending is the durable
// guard used by both the manual button and payment fallback.
const tableHarness = new Function(`
  ${caisseTestSource.orderDeclarations()}
  const ingested = [], statuses = [];
  const tableOrders = { T4: [
    { orderProPending: true, orderProLine: 'op-table-a:0' },
    { orderProPending: true, orderProLine: 'op-table-a:1' },
    { orderProPending: true, orderProLine: 'op-table-b:0' },
  ] };
  const remote = {
    'op-table-a': { id: 'op-table-a', mode: 'table', table: 'T4', status: 'pending', lines: [] },
    'op-table-b': { id: 'op-table-b', mode: 'table', table: 'T4', status: 'pending', lines: [] },
  };
  const KiwiOrderInbox = {
    orders: () => remote,
    setStatus: (id, status, extra) => statuses.push({ id, status, extra }),
  };
  const window = { KiwiOrderInbox };
  const serverNameFor = () => 'Sara', opTickets = new Map();
  const opIngest = (order) => {
    ingested.push(order);
    if (order.id === 'op-table-a') opTickets.set(order.id, { opId: order.id });   // l'autre n'a pas encore son ticket ici
    tableOrders.T4.forEach(line => {
      if (line.orderProLine.startsWith(order.id + ':')) line.orderProPending = false;
    });
  };
  ${caisseTestSource.declarations('opPush', 'opTell', 'sayUntold')}
  ${extractFunction('orderProPendingIdsForTable')}
  ${extractFunction('dispatchPendingOrderProAtTable')}
  const first = dispatchPendingOrderProAtTable('T4', false);
  const second = dispatchPendingOrderProAtTable('T4', false);
  return { first, second, ingested, statuses, untold: opTickets.get('op-table-a').untold };
`)();

assert.equal(tableHarness.first, 2, 'two pending table orders are dispatched independently');
assert.equal(tableHarness.second, 0, 'the manual/payment fallback cannot resend them');
assert.deepEqual(tableHarness.ingested.map(x => x.id), ['op-table-a', 'op-table-b'],
  'each original OrderPro id enters KDS once');
assert.ok(tableHarness.ingested.every(x => x.status === 'accepted'), 'local KDS sees accepted orders immediately');
assert.ok(tableHarness.ingested.every(x => x.localKitchenAction === true),
  'table acceptance is classified as a local operator print action');
assert.deepEqual(tableHarness.statuses.map(x => x.id), ['op-table-a', 'op-table-b'],
  'each acceptance is acknowledged to the server once');
assert.deepEqual(tableHarness.untold.map(x => x.status), ['accepted'], 'an acceptance the server did not answer is kept, to be said again');

// A cashier-only table may already have a ticket in the kitchen. Its relay
// must finish before a later cash tender records the visit, even when this
// tender adds no new dish (the physical #0068 sequence).
const lateRelay = new Function(`
  ${caisseTestSource.orderDeclarations()}
  let resolveRelay;
  const pending = new Promise(resolve => { resolveRelay = resolve; });
  const selectedId = '13', mode = 'salle';
  const ticket = { type: 'dineIn', table: '13', paid: false, canonicalNumberPromise: pending };
  const kdsOrders = [ticket];
  async ${extractFunction('awaitCanonicalTicketNumber')}
  return { wait: awaitCanonicalTicketNumber({ remote: null, local: null }), resolveRelay };
`)();
let relayFinished = false;
lateRelay.wait.then(() => { relayFinished = true; });
await Promise.resolve();
assert.equal(relayFinished, false, 'cashier tender waits for an earlier kitchen relay');
lateRelay.resolveRelay({ ok: true, session: 'visit-table-13' });
await lateRelay.wait;
assert.equal(relayFinished, true, 'cashier tender continues once the canonical visit is known');

assert.match(source, /async function finalizeTender\(method(?:, shown = null)?\)\s*\{[\s\S]{0,900}?const tenderOrder = dispatchUnsentKitchenBeforePayment\(\);[\s\S]{0,500}?await awaitCanonicalTicketNumber\(tenderOrder\);[\s\S]{0,160}?const tenderBase = currentTotal\(\)/,
  'every confirmed tender dispatches and resolves its canonical number before sale settlement');
assert.match(source, /tableKitchenPending[\s\S]{0,220}?kitchenBtn\.hidden = !tableKitchenPending/,
  'the table bill exposes a kitchen button while anything is pending');
assert.match(source, /mode === 'salle'[\s\S]{0,40}?&& selectedId[\s\S]{0,900}?dispatchTableUnsentToKitchen\(selectedId, false, (?:next \|\| )?suite\)/,
  'the table kitchen button uses the shared dispatch path');
assert.match(source, /function dispatchTableUnsentToKitchen\(tableId, paid, fire\)[\s\S]{0,400}?sendTableToKitchen\(tableId, \(paid === true \|\| fire === true\) \? \{ fire: true \} : (?:null|\(Number\(fire\) > 0 \? \{ fire: true, upTo: Number\(fire\) \} : null\))\)/,
  'a paid table sends every dish, including those held « à suivre »');
assert.match(source, /confirmAccepted\(order\)[\s\S]{0,500}?opIngest\(Object\.assign/,
  'successful OrderPro acceptance returns through the idempotent ingestion bridge');
{
  /* « Envoyer en cuisine » sur la carte : le vrai bouton du tableau, une commande à payer plus tard. */
  const board = new Function(`
    const order = { num: 9, opId: 'op-takeout-9', status: 'held', paid: false, items: [{ q: 1, n: 'Pasta' }] };
    const kdsOrders = [order], prints = [], pushes = [], says = [], window = {};
    const kdsEl = { classList: { contains: () => false } }, updateKdsCount = () => {}, kdsPaint = () => {}, persistShift = () => {}, renderVrapBoard = () => {};
    const printKitchenTickets = (o, items, options) => prints.push(options), opPush = (o, status, extra) => pushes.push([status, !!(extra && extra.paid)]);
    const toast = said => says.push(said), ticketNo = () => 'OPD-9', counterTr = s => s, sendTakeawayMore = () => 0;
    ${caisseTestSource.declarations('opTell', 'sayUntold', 'takeawayCardTap')}
    ${extractFunction('dispatchHeldTakeaway')}
    const tap = name => takeawayCardTap({ target: { closest: sel => (sel === '[data-vrap-' + name + ']' ? { dataset: { vrapSend: '9' } } : null) } });
    return { sent: tap('send'), again: tap('send'), other: tap('cancel'), order, prints, pushes, says };
  `)();
  assert.equal(board.sent && board.again, true, 'the board button is handled, once sent too');
  assert.equal(board.other, false, 'a button of another kind is left to its own handler');
  assert.equal(board.order.status, 'new', 'an unpaid OrderPro takeaway goes to the kitchen from its card');
  assert.equal(board.order.paid, false, 'and stays to be paid');
  assert.deepEqual(board.pushes, [['accepted', false]], 'the server hears « accepted », never « paid »');
  assert.equal(board.prints.length, 1, 'one kitchen slip');
  assert.deepEqual(board.says, ['Commande OPD-9 envoyée en cuisine · paiement en attente'], 'and the till says the payment is still to come');
}
/* La garde n'admet qu'un seul discriminant en plus de l'état : la provenance.
 * Une vente encaissée au comptoir n'a personne à prévenir ; une commande
 * OrderPro, si — et toujours indépendamment du commerçant ou du KDS, ce que
 * l'assertion suivante continue de vérifier. */
assert.match(source, /const readyBtn = \(!ready && o\.status !== 'held' && !counterSale\)/,
  'every accepted OrderPro takeaway exposes Marquer prêt regardless of merchant or KDS configuration');
assert.match(source, /function vrapIsCounterSale\(o\)/,
  'the counter-sale discriminant is a named, testable rule rather than an inline condition');
assert.doesNotMatch(source, /const readyBtn = \(kdsDisabled/,
  'readiness is never restricted to stores without a KDS');
assert.match(source, /action = readyBtn \|\| \(?[^;]{0,160}?`<button class="vrap-act" data-vrap-handover=/,
  'paid takeaways must become ready before the caisse offers handover');
assert.match(source, /remote: o\.localKitchenAction === true \? false[\s\S]{0,180}?o\.session && o\.server \? 'connected' : true[\s\S]{0,160}?sourceId: o\.id/,
  'operator acceptance prints locally, employee-authorised tables print on the connected caisse, and other polling remains hub-only');
assert.match(source, /!l\.sent && !l\.orderProPending/,
  'pending remote lines cannot be merged into a second local table ticket');
assert.match(source, /if \(cart && cart\.length\)[\s\S]{0,180}?createTakeawayKitchenOrder\(cart\)[\s\S]{0,100}?currentOrder\(\)\.setEditing\(created\.num\)/,
  'paying a fresh counter order creates one kitchen order and then settles that same order');

console.log('✓ payment and table confirmation dispatch each unsent kitchen order exactly once');
