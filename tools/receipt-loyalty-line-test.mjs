#!/usr/bin/env node
/* Fidélité sur le reçu (758) : sous le nom de la cliente, le solde APRÈS la
 * vente avec ce que CE ticket a rapporté (« 52 (+12) »), puis ce qui manque
 * pour la récompense, ou qu'elle est prête. Vrais receipt.js et
 * pos-boutique/receipt-doc.js. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

let n = 0;
const ok = async (name, fn) => { await fn(); n++; console.log('  ✓ ' + name); };

const storage = new Map();
const document = { readyState: 'loading', addEventListener() {}, getElementById() { return null; }, createElement() { return {}; } };
const win = { document };
const ctx = vm.createContext({
  window: win, document, console,
  localStorage: { getItem(k) { return storage.get(k) || null; }, setItem(k, v) { storage.set(k, String(v)); }, key() { return null; }, length: 0 },
  sessionStorage: { getItem() { return null; }, setItem() {} },
  setTimeout() { return 0; }, clearTimeout() {}, Uint8Array, Uint8ClampedArray, Promise, Date, TextEncoder,
});
vm.runInContext(fs.readFileSync('assets/escpos.js', 'utf8'), ctx);
vm.runInContext(fs.readFileSync('assets/receipt.js', 'utf8'), ctx);
const K = win.KiwiReceipt;
globalThis.window = { KiwiClients: { config: () => ({ model: 'amount', amount: { perMad: 0.1, threshold: 100 } }), loyaltyOn: () => true } };
const { withLoyalty, receiptDocInput } = await import('../assets/pos-boutique/receipt-doc.js');
const base = { name: 'Souad B.', phone: '0600000001', points: 40 };
const opts = (rcLoyalty) => ({ ref: 'B-7', amount: 120, lines: [{ qty: 1, name: 'Foulard', amount: 120 }], customer: base, rcLoyalty });

await ok('the receipt input carries the balance after the sale, what this ticket earned, and the distance to the reward', () => {
  const c = receiptDocInput(opts({ points: 52, earned: 12 }), [{ m: 'espèces', amount: 120 }], 'Lina').customer;
  assert.deepEqual({ points: c.points, earned: c.earned, toGo: c.toGo, name: c.name }, { points: 52, earned: 12, toGo: 48, name: 'Souad B.' });
});
await ok('no answer from the book keeps the customer block as it was, nothing guessed', () => {
  assert.equal(withLoyalty(base, null), base);
  globalThis.window.KiwiClients = { config: () => ({ model: 'visit' }), loyaltyOn: () => true };
  const c = withLoyalty(base, { points: 3, earned: 0 });
  assert.equal(c.toGo, undefined, 'a stamp card has no points distance');
  globalThis.window.KiwiClients = { config: () => ({ model: 'amount', amount: { threshold: 100 } }), loyaltyOn: () => true };
});
await ok('the printed ticket says « 52 (+12) » and « Encore 48 points », in HTML and on the thermal printer', () => {
  const doc = K.build({ ref: 'B-7', lines: [{ qty: 1, name: 'Foulard', total: 120 }], total: 120, pay: [{ label: 'espèces', amount: 120 }], customer: withLoyalty(base, { points: 52, earned: 12 }) });
  assert.equal(doc.customer.earned, 12); assert.equal(doc.customer.toGo, 48);
  const h = K.html(doc);
  assert.match(h, /52 \(\+12\)/);
  assert.match(h, /Encore 48 points pour la récompense/);
  assert.ok(h.indexOf('Encore 48') < h.indexOf('Foulard'), 'with the customer, above the items');
  const s = Buffer.from(K.escpos(doc)).toString('latin1');
  assert.ok(s.includes('52 (+12)') && s.includes('Encore 48 points'), 'thermal: same two lines');
});
await ok('a reached threshold says the reward is ready; a block without loyalty data prints neither line', () => {
  const ready = K.html(K.build({ ref: 'B-8', lines: [{ qty: 1, name: 'Sac', total: 900 }], total: 900, pay: [], customer: withLoyalty(base, { points: 130, earned: 90 }) }));
  assert.match(ready, /Récompense prête pour la prochaine visite/);
  const plain = K.html(K.build({ ref: 'B-9', lines: [{ qty: 1, name: 'Sac', total: 900 }], total: 900, pay: [], customer: base }));
  assert.ok(!/Encore|Récompense prête|\(\+/.test(plain));
});

console.log(`receipt-loyalty-line-test: ${n} ok`);
