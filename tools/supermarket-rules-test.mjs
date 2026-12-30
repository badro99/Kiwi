#!/usr/bin/env node
/* Kiwi · supermarket-rules-test · les règles d'argent et de stock d'un supermarché, sans écran.
 *   node tools/supermarket-rules-test.mjs */
import fs from 'node:fs';
import assert from 'node:assert/strict';

const box = new Map();
globalThis.localStorage = { getItem: (k) => (box.has(k) ? box.get(k) : null), setItem: (k, v) => box.set(k, String(v)), removeItem: (k) => box.delete(k) };
globalThis.window = globalThis; globalThis.addEventListener = () => {}; globalThis.document = { addEventListener() {}, hidden: false };
globalThis.KiwiRefundSplit = (await import('../assets/refund-split.js')).default;   /* à la caisse, un script classique le pose sur window */
const W = await import('../assets/pos-boutique/by-weight.js');
const R = await import('../assets/pos-boutique/market-refund.js');
const F = await import('../assets/market-form.js');
const S = await import('../assets/market-stock.js');
const L = await import('../functions/api/product-lookup.js');
let n = 0;
const it = (name, fn) => { fn(); n++; console.log('  ✓ ' + name); };

it('a weighing costs the same to the centime everywhere', () => {
  assert.equal(W.weighedTotal(800, 1500), 12);
  assert.equal(W.weighedTotal(1295, 333), 4.31);
  for (let i = 0; i < 4000; i++) {
    const per = 1 + ((i * 7919) % 90000), g = 1 + ((i * 104729) % 25000), t = W.weighedTotal(per, g);
    assert.ok(Number.isInteger(Math.round(t * 100)) && Math.abs(t * 100 - (per * g) / 1000) <= 0.5 + 1e-6, `${per} × ${g} → ${t}`);
  }
});
it('« pour 20 dirhams » gives the weight worth 20 dirhams', () => {
  for (const per of [3, 7.5, 8, 12.95, 60]) assert.ok(Math.abs(W.weighedTotal(per * 100, W.gramsFor(20, per)) - 20) <= per / 2000 + 0.005, 'per ' + per);
  assert.equal(W.gramsFor(20, 0), 0);
});
it('a weighed line reaches the server in kilos and comes back in grams', () => {
  const P = { tom: { id: 'tom', name: 'Tomates', price: 8, cost: 5, soldBy: 'kg' } }, pid = W.weighedPid('tom', 'kg', 1500, 8);
  assert.equal(W.basePid(pid), 'tom'); assert.equal(W.parseWeighed(pid).grams, 1500);
  const w = W.wireLine({ pid, qty: 1 }, P); assert.equal(w.qty, 1.5); assert.equal(w.unit, 'kg'); assert.equal(w.name, 'Tomates');
});
it('a piece line is left exactly as a boutique writes it', () => {
  const w = W.wireLine({ pid: 'huile', qty: 3 }, { huile: { id: 'huile', name: 'Huile', price: 21.5 } });
  assert.equal(w.qty, 3); assert.equal(w.unit, 'piece');
});
it('scale labels are read, shop codes and maker codes are not', () => {
  const ean = (b) => { let s = 0; for (let i = 0; i < 12; i++) s += +b[i] * (i % 2 ? 3 : 1); return b + ((10 - (s % 10)) % 10); };
  const lab = W.scaleLabel(ean('210012301250')); assert.ok(lab && lab.value > 0);
  assert.equal(W.scaleLabel(ean('611100000001')), null);
  assert.equal(W.scaleLabel('2100123012509'.slice(0, 12) + 'x'), null);
});
it('weighed goods are not taken back unless the owner says so', () => {
  assert.equal(F.noReturn({ soldBy: 'kg' }), true); assert.equal(F.noReturn({ soldBy: 'kg', noReturn: false }), false);
  assert.equal(F.noReturn({}), false); assert.equal(F.noReturn({ noReturn: true }), true); assert.equal(F.noReturn(null), false);
});
it('expired and broken goods are lost, the rest goes back on the shelf', () => {
  assert.deepEqual(R.MARKET_REASONS.map(R.isLost), [true, true, false, false]);
});
it('a refund never gives more than the ticket received', () => {
  const sale = { total: 40, parts: [{ m: 'espèces', amount: 40 }] };
  assert.equal(R.planRefund(sale, 4000, 'cash').moneyCents, 4000);
  const again = R.planRefund({ ...sale, refundedCents: 3000 }, 2000, 'cash');
  assert.ok(!(again.moneyCents > 1000), 'only 10,00 is left to give back, got ' + again.moneyCents);
});
it('a ticket on the account gives no cash', () => {
  assert.equal(R.canRefund({ total: 40, received: 0, methods: 'compte', parts: [{ m: 'compte', amount: 40 }] }), false);
});
it('the same goods give the same refund id, a second piece another one', () => {
  const lines = [{ pid: 'a', qty: 3 }], id = (done, q) => R.refundIdFor('sale-1', lines, new Map([[0, q]]), () => done, 2000);
  assert.equal(id(0, 1), id(0, 1)); assert.notEqual(id(0, 1), id(1, 1)); assert.ok(/^[A-Za-z0-9:_-]{1,120}$/.test(id(0, 1)));
});
it('a refund leaves this drawer once, and only the till that paid it', () => {
  const totals = () => ({ cash: 100, card: 0, transfer: 0, cheque: 0, moneyIn: 100, cashHere: 100 }), yes = () => true;
  const own = R.refundTotals(totals(), [{ id: '1', ts: 1, method: 'cash', cents: 2150, here: true }], yes, yes);
  assert.equal(own.cashHere, 78.5); assert.equal(own.cash, 78.5); assert.equal(own.refundCash, 21.5);
  const other = R.refundTotals(totals(), [{ id: '1', ts: 1, method: 'cash', cents: 2150, here: false }], yes, yes);
  assert.equal(other.cashHere, 100, 'the other drawer paid'); assert.equal(other.cash, 78.5);
  const none = totals(); assert.equal(R.refundTotals(none, [], yes, yes), none); assert.deepEqual(none, totals());
});
it('a refund kept here and seen again in the shared list counts once', () => {
  box.set('kiwi:mkRefunds', JSON.stringify({ m: 'shop', list: [{ id: 'rb-1', ts: 5, method: 'cash', cents: 500 }] }));
  const log = [{ ts: 5, saleRef: '1000', refund: { id: 'rb-1', method: 'cash', cents: 500 } }, { ts: 6, saleRef: '1001', refund: { id: 'rb-2', method: 'cash', cents: 700 } }];
  assert.deepEqual(R.refundRows(log, 'shop').map((r) => [r.id, r.here]), [['rb-1', true], ['rb-2', false]]);
  assert.deepEqual(R.refundRows([], 'another-shop'), []);
  assert.equal(R.withRefunds(null, log, 'shop', () => true), null);
  assert.equal(R.withRefunds([], log, 'shop', () => true).reduce((a, r) => a + r.amount, 0), -12);
});
it('a typed quantity is a whole number, whatever the keyboard', () => {
  assert.equal(S.wholeQty('24'), 24); assert.equal(S.wholeQty(' 1 200 '), 1200); assert.ok(Number.isInteger(S.wholeQty('2,6')));
});
it('a maker barcode is looked up, a shop code never is', () => {
  assert.ok(L.makerCode('6111035000430')); assert.ok(!L.makerCode('2000000000015')); assert.ok(!L.makerCode('abc')); assert.ok(!L.makerCode(''));
});
it('every word of « how is it paid » exists in French, English and Arabic', () => {
  const table = fs.readFileSync(new URL('../assets/till-paid.js', import.meta.url), 'utf8').match(/const WORDS = (\{[\s\S]*?\n\});/)[1], words = Function('return ' + table)();
  assert.ok(Object.keys(words).length > 15);
  for (const [k, w] of Object.entries(words)) assert.ok(w.length === 3 && w.every((x) => String(x).trim()) && /[\u0600-\u06FF]/.test(w[2]), k);
});
it('a name found outside is plain text', () => {
  const name = String(L.productName({ product_name_fr: '<img src=x onerror=alert(1)>Eau', brands: 'Sidi "Ali"' }) || '');
  assert.ok(!/[<>]/.test(name), name);
});
it('a proposed name carries the brand, never the company', () => {
  const name = (brands, product_name_fr, quantity) => L.productName({ brands, product_name_fr, quantity });
  assert.equal(name('COCA-COLA SERVICES SA/NV', 'Coca-Cola', '330 ml'), 'Coca-Cola 330 ml');
  assert.equal(name('Sidi Ali, سيدي علي', 'sidi ali', '33 cl'), 'Sidi Ali 33 cl');
  assert.equal(name('Savola', 'Huile', '1.5 L'), 'Savola Huile 1,5 L');
});
it('« pour 20 dirhams » charges 20 dirhams, to the centime, and stays 20 after a reload', () => {
  for (const per of [3.5, 8, 12.95, 24.9, 60, 119.99, 120, 349]) for (let want = 100; want <= 20000; want += 37) {
    const pid = W.weighedPid('tom', 'kg', W.gramsFor(want / 100, per), per, want / 100), P = { tom: { id: 'tom', name: 'Tomates', price: per, cost: 1, soldBy: 'kg' } };
    W.weighedInject(P, { lines: [{ pid }] });
    assert.equal(Math.round(P[pid].price * 100), want); assert.equal(W.parseWeighed(pid).per, per); assert.equal(W.basePid(pid), 'tom');
    const wire = W.wireLine({ pid, qty: 1 }, P), back = W.unwireLine({ unit: 'kg', qty: wire.qty, total: want / 100 }, P.tom);
    assert.equal(Math.round(W.parseWeighed(back.pid).total * 100), want);
  }
});
it('a refund id fits the server and the Z check, even for the longest sale id', () => {
  const lines = [{ pid: 'huile', qty: 2 }], q = new Map([[0, 1]]);
  const id = R.refundIdFor('sale-' + 'a1b2c3d4-'.repeat(6) + 'zzzz', lines, q, () => 0, 2150);
  assert.match(id, /^[A-Za-z0-9:_-]{1,64}$/); assert.notEqual(id, R.refundIdFor('sale-' + 'a1b2c3d4-'.repeat(6) + 'zzzz', lines, q, () => 1, 2150));
});
it('a sale read back learns what was already given back', () => {
  const wire = (ln, n) => W.wireLine(ln, { huile: { id: 'huile', name: 'Huile' }, tom: { id: 'tom', name: 'Tomates' } }, n), back = (ln) => ln.returnedQty || 0;
  const mark = (ln, n) => { ln.returnedQty = back(ln) + n; };
  const sale = { lines: [{ pid: 'huile', qty: 3 }, { pid: W.weighedPid('tom', 'kg', 750, 8), qty: 1 }, { pid: W.weighedPid('tom', 'kg', 1200, 8), qty: 1 }] };
  const said = [{ i: 'huile', n: 'Huile', q: 2 }, { i: 'tom', n: 'Tomates', q: 0.75 }];
  R.applyRefunded(sale, said, wire, back, mark); assert.deepEqual(sale.lines.map(back), [2, 1, 0]);
  R.applyRefunded(sale, said, wire, back, mark); assert.deepEqual(sale.lines.map(back), [2, 1, 0]);
});
const { ownTag } = await import('../functions/api/_catalog-family.js');
it('two supermarkets never give two articles the same id, and a boutique keeps its own', () => {
  const [x, y] = [ownTag('epicerie', 'supermarche-un'), ownTag('epicerie', 'supermarche-deux')];
  assert.match(x, /^[a-z0-9]{7}$/); assert.notEqual(x, y); assert.equal(x, ownTag('epicerie', 'supermarche-un'));
  for (const type of ['boutique', 'maison', 'restaurant', '', undefined]) assert.equal(ownTag(type, 'santos-store'), '');
});
console.log('\n' + n + ' règles, tout est bon');
