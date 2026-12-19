import dashboardDependencies from './dashboard-dependencies.cjs';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const layout = fs.readFileSync(new URL('../assets/design-vexel-layout.js', import.meta.url), 'utf8');
const dashboard = dashboardDependencies.eager(fs.readFileSync(new URL('../dashboard.html', import.meta.url), 'utf8'));
const channelSource = fs.readFileSync(new URL('../assets/channel-sales.js', import.meta.url), 'utf8');
const context = { window: {} };
vm.runInNewContext(channelSource, context);
const truth = context.window.KiwiChannelSales;
const restaurant = { base: () => 'restaurant' };
const ids = ['dining', 'takeaway', 'delivery', 'orderpro'];

assert.match(
  layout,
  /var pct = Math\.round\(\(empty \? 0 : share\) \* 100\) \+ ' %';/,
  'every channel ring keeps its percentage unit, including an empty 0 % ring'
);
assert.doesNotMatch(
  layout,
  /var pct = empty \? ['"]—['"] :/,
  'channel rings never replace a percentage with a dash'
);
assert.match(
  layout,
  /var splitLabel = hasAmounts \? copy\.share : \(total > 0 \? copy\.unavailable : copy\.noSales\)/,
  'the subtitle still distinguishes measured shares from unavailable breakdowns'
);
assert.match(dashboard, /assets\/channel-sales\.js\?v=\d+/);
assert.match(dashboard, /assets\/design-vexel-layout\.js\?v=\d+/);
assert.match(layout, /rawBase !== authoritative/, 'the active venue family overrides stale venue metadata');

assert.equal(truth.key({ channel: 'salle' }, ids, restaurant, 'restaurant'), 'dining');
assert.equal(truth.key({ session: 'visit-12' }, ids, restaurant, 'restaurant'), 'dining');
assert.equal(truth.key({ id: 'visit-12-emp' }, ids, restaurant, 'restaurant'), 'dining');
assert.equal(truth.key({ label: 'À emporter #12', origin: 'caisse' }, ids, restaurant, 'restaurant'), 'takeaway');
assert.equal(truth.key({ origin: 'orderpro' }, ids, restaurant, 'restaurant'), 'orderpro');
assert.equal(truth.key({ origin: 'caisse', label: 'SB-27' }, ids, restaurant, 'restaurant'), 'dining');
const boutique = { base: () => 'boutique' };
const boutiqueIds = ['counter', 'pickup', 'delivery'];
assert.equal(truth.key({ origin: 'caisse' }, boutiqueIds, boutique, 'boutique'), 'counter');
assert.equal(truth.key({ origin: 'caisse', method: 'delivery' }, boutiqueIds, boutique, 'boutique'), 'delivery');
assert.equal(truth.key({ origin: 'caisse', raw: 'livraison' }, boutiqueIds, boutique, 'boutique'), 'delivery');
assert.equal(truth.key({ origin: 'caisse', label: 'Réservation-retrait #17' }, boutiqueIds, boutique, 'boutique'), 'pickup');
assert.equal(truth.key({ origin: 'shopify' }, boutiqueIds, boutique, 'boutique'), '');

const yesterday = truth.breakdown([
  { ts: 110, amount: 180, origin: 'caisse', label: 'SB-24' },
  { ts: 120, amount: 97, origin: 'caisse', label: 'Table 3' },
], ids, 100, 200, restaurant, 'restaurant');
assert.equal(yesterday.total, 277);
assert.equal(yesterday.amounts.dining, 277);
assert.equal(yesterday.amounts.dining / yesterday.total, 1, 'all dining-room takings render Salle 100 %');

const boutiqueYesterday = truth.breakdown([
  { ts: 110, amount: 180, origin: 'caisse', label: 'Caftan +2 art.' },
  { ts: 120, amount: 97, origin: 'caisse', label: 'Jean noir' },
], boutiqueIds, 100, 200, boutique, 'boutique');
assert.equal(boutiqueYesterday.total, 277);
assert.equal(boutiqueYesterday.amounts.counter, 277);
assert.equal(boutiqueYesterday.unknown, 0);
assert.equal(boutiqueYesterday.amounts.counter / boutiqueYesterday.total, 1, 'legacy boutique caisse takings render Comptoir 100 %');

const boutiqueMixed = truth.breakdown([
  { ts: 110, amount: 50, origin: 'caisse' },
  { ts: 120, amount: 30, origin: 'caisse', method: 'delivery' },
  { ts: 130, amount: 20, origin: 'caisse', label: 'Réservation-retrait #17' },
], boutiqueIds, 100, 200, boutique, 'boutique');
assert.equal(boutiqueMixed.amounts.counter, 50);
assert.equal(boutiqueMixed.amounts.delivery, 30);
assert.equal(boutiqueMixed.amounts.pickup, 20);
assert.equal(boutiqueMixed.unknown, 0);

/* Boutique, owner 29 Oct 2026: the middle ring is « Chèque ». The real trade
 * registry names it; cheque money at the counter moves into it (whole ticket
 * or its cheque part), a delivery stays a delivery, a cheque refund comes off it. */
const tradesContext = { window: {}, document: { documentElement: { lang: 'fr' } }, localStorage: { getItem: () => 'fr' } };
vm.runInNewContext(fs.readFileSync(new URL('../assets/trades.js', import.meta.url), 'utf8'), tradesContext);
const registry = tradesContext.window.KiwiTrades;
const shopIds = [...registry.channels('boutique').map((c) => c.id)];
assert.deepEqual(shopIds, ['counter', 'cheque', 'delivery'], 'the boutique rings are Comptoir, Chèque, Livraison');
assert.equal(registry.channels('boutique')[1].label, 'Chèque');
const cheques = truth.breakdown([
  { ts: 110, amount: 100, origin: 'caisse', channel: 'counter', method: 'cash' },
  { ts: 120, amount: 60, origin: 'caisse', channel: 'counter', method: 'cheque' },
  { ts: 130, amount: 50, origin: 'caisse', channel: 'counter', method: 'split', paymentParts: [{ method: 'cash', amountCents: 2000 }, { method: 'cheque', amountCents: 3000 }] },
  { ts: 140, amount: 40, origin: 'caisse', channel: 'delivery', method: 'cheque' },
], shopIds, 100, 200, boutique, 'boutique', [{ ts: 150, amount: 10, method: 'cheque', saleId: 'x' }]);
assert.equal(cheques.amounts.cheque, 60 + 30 - 10, 'cheque tickets, cheque parts, minus a cheque refund');
assert.equal(cheques.amounts.counter, 100 + 20, 'the cash part of a split ticket stays at the counter');
assert.equal(cheques.amounts.delivery, 40, 'a delivery paid by cheque stays a delivery');
assert.equal(cheques.total, 240);
assert.equal(cheques.unknown, 0);
/* Amira Boutique, 29 Oct: a delivery sold today is worth its ticket in
 * Livraison today (0 MAD received, 190 owed); the courier's cash, written
 * later as « Livraison reçue · … », is the same sale and does not count again. */
const deliveries = truth.breakdown([
  { ts: 110, amount: 100, origin: 'caisse', channel: 'counter', method: 'cash' },
  { ts: 120, amount: 0, origin: 'caisse', channel: 'delivery', method: 'delivery', paymentParts: [{ method: 'delivery', amountCents: 19000 }] },
  { ts: 130, amount: 50, origin: 'caisse', channel: 'delivery', method: 'split', paymentParts: [{ method: 'cash', amountCents: 5000 }, { method: 'delivery', amountCents: 7000 }] },
  { ts: 140, amount: 190, channel: 'delivery', method: 'cash', label: 'Livraison reçue · Black jean S' },
], shopIds, 100, 200, boutique, 'boutique');
assert.equal(deliveries.amounts.delivery, 190 + 50 + 70, 'delivery tickets count at their full value on the day of sale');
assert.equal(deliveries.amounts.counter, 100);
assert.equal(deliveries.total, 410, 'the courier\'s collection is not counted a second time');
assert.equal(deliveries.unknown, 0);

const noCheque = truth.breakdown([{ ts: 120, amount: 60, origin: 'caisse', method: 'cheque' }], ids, 100, 200, restaurant, 'restaurant');
assert.equal(noCheque.amounts.cheque, undefined, 'a trade without a Chèque ring keeps cheque money in its channel');

const partial = truth.breakdown([
  { ts: 110, amount: 10, channel: 'dining' },
  { ts: 120, amount: 90 },
], ids, 100, 200, restaurant, 'restaurant');
assert.equal(partial.amounts.dining / partial.total, 0.1, 'unknown money stays in the denominator');
assert.equal(partial.unknown, 90);

/* Refunds come off the channel of the sale they reverse (sync ledger, 20 Oct):
 * 404,10 kept after a 20,40 card refund must not read 425 on the rings. */
const refunded = truth.breakdown([
  { ts: 110, amount: 300, saleId: 's-1', channel: 'dining' },
  { ts: 120, amount: 124.5, saleId: 's-2', label: 'À emporter #4' },
], ids, 100, 200, restaurant, 'restaurant', [
  { ts: 150, amount: 20.4, saleId: 's-1', method: 'card' },
]);
assert.equal(refunded.total, 404.1, 'a refund comes off the total: 424,50 sold, 20,40 refunded, 404,10 kept');
assert.equal(refunded.amounts.dining, 279.6, 'the refund comes off the channel of the sale it reverses');
assert.equal(refunded.amounts.takeaway, 124.5, 'other channels keep their takings');
assert.equal(refunded.unknown, 0);
const outside = truth.breakdown([{ ts: 110, amount: 100, saleId: 's-3', channel: 'dining' }], ids, 100, 200, restaurant, 'restaurant',
  [{ ts: 250, amount: 100, saleId: 's-3' }, { ts: 150, amount: 40, saleId: 'gone' }]);
assert.equal(outside.total, 60, 'a refund paid after the window stays out; one whose sale is unknown still leaves the total');
assert.equal(outside.classified, 0, 'an unmatched refund makes the remaining net unclassified rather than inventing an allocation');
assert.equal(outside.unknown, 60, 'the whole remaining net is visible as unknown');
assert.match(layout, /var shareBase = Math\.max\(total, classifiedTotal\);/, 'an unmatched refund leaves classified above the net: rings divide by the larger, never past 100 %');
assert.match(layout, /amount \/ shareBase/, 'each ring reads its share of shareBase');
/* Amira Café, 19 December 2026: the feed gives a refund its OWN id, never the
 * sale it reverses, so four refunds emptied all four rings. The label written by
 * /api/sale/refund (« Remboursement · » + the ticket's) names the sale. */
const live = truth.breakdown([
  { ts: 50, amount: 40, saleId: 'old', label: 'Table 8 #4', channel: 'takeaway' },
  { ts: 110, amount: 97, saleId: 'sale-a', label: 'Table 8 #4', channel: 'dining' },
  { ts: 120, amount: 80, saleId: 'sale-b', label: 'Glovo GLV-1 #5', channel: 'glovo' },
  { ts: 190, amount: 60, saleId: 'later', label: 'Table 8 #4', channel: 'takeaway' },
], ids, 100, 200, restaurant, 'restaurant', [
  { ts: 150, amount: 14, saleId: 'sale-ref-x-refund-1', label: 'Remboursement · Table 8 #4' },
]);
assert.equal(live.amounts.dining, 83, 'a refund known only by its label comes off the last ticket of that name before it');
assert.equal(live.amounts.delivery, 80, 'one refund never empties the other rings');
assert.equal(live.amounts.takeaway, 60, 'a later ticket of the same name is not touched');
assert.equal(live.unknown, 0);
/* Owner, 19 December 2026: « Livraison » is a shop word. In a restaurant every
 * delivery app has its own ring; its own couriers count as takeaway. */
const glovo = { ts: 110, amount: 80, channel: 'glovo', label: 'Glovo GLV-1 #5', saleId: 'g' };
const yassir = { ts: 120, amount: 60, channel: 'yassir', label: 'Yassir #6', saleId: 'y' };
const house = { ts: 130, amount: 50, channel: 'livraison', label: 'Livraison maison #7', origin: 'caisse', saleId: 'h' };
const custom = { ts: 140, amount: 40, channel: 'pfabc', label: 'Autre #8', origin: 'caisse', saleId: 'c' };
const ringsOf = (rows, on = []) => {
  truth.useDelivery({ platforms: () => [...on.map(id => ({ id, on: true })), { id: 'kooul', on: false }], labelOf: id => ({ pfabc: 'Ma Plateforme' })[id] || '' });
  return [...truth.rings(ids, rows, 'MA', restaurant, 'restaurant')];
};
assert.deepEqual(ringsOf([house]), ['dining', 'takeaway', 'orderpro'], 'no app, no ring: never « Livraison »');
assert.deepEqual(ringsOf([glovo, glovo]), ['dining', 'takeaway', 'glovo', 'orderpro']);
assert.deepEqual(ringsOf([yassir, custom], ['glovo']), ['dining', 'takeaway', 'glovo', 'yassir', 'pfabc', 'orderpro'], 'one ring per app, switched on or already sold');
const food = [glovo, yassir, house, custom];
const split = truth.breakdown(food, ringsOf(food), 100, 200, restaurant, 'restaurant', [{ ts: 150, amount: 10, saleId: 'r', label: 'Remboursement · Yassir #6' }]);
assert.deepEqual({ ...split.amounts }, { glovo: 80, yassir: 50, takeaway: 50, pfabc: 40 }, 'each app its own money, house couriers in takeaway');
assert.equal(split.unknown, 0);
assert.deepEqual([...truth.rings(shopIds, [glovo], 'MA', boutique, 'boutique')], shopIds, 'a shop keeps Livraison');
assert.equal(truth.appName('pfabc'), 'Ma Plateforme', 'a custom app keeps the name its owner gave it');
const over = truth.breakdown([{ ts: 110, amount: 30, saleId: 's-4', channel: 'dining' }], ids, 100, 200, restaurant, 'restaurant',
  [{ ts: 150, amount: 80, saleId: 's-4' }]);
assert.equal(over.amounts.dining, 0, 'a channel never goes below zero');
assert.equal(over.total, 0, 'the total never goes below zero');
assert.match(layout, /KiwiChannelSales\.breakdown\(rows, ids, from, to, window\.KiwiTrades, activeTrade\(\), refunds\)/,
  'the dashboard passes the refund ledger to the channel rings');

assert.match(layout, /distribution = channels\.map/);
assert.match(layout, /split\.unknown \/ split\.total/);

console.log('channel-percentage-test: 53 controls passed');
