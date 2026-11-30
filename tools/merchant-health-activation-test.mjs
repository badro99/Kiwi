/* « Mise en route » (functions/api/_merchant-health.js › activation): the first
 * steps of a new business, from facts that happened once, ever. Shown while a
 * step is left and the first sale is under 60 days old; gone after. */
import assert from 'node:assert/strict';
import { computeHealth, ACTIVATION_DAYS } from '../functions/api/_merchant-health.js';

let pass = 0;
const ok = (name, fn) => { fn(); pass += 1; console.log('  ✓ ' + name); };
const ids = (a) => a.steps.map((s) => s.id);

ok('a brand new restaurant sees its five first steps, none done', () => {
  const a = computeHealth({ type: 'restaurant', identity: { name: false, logo: false, legal: false }, menuItems: 0, menuWithPhoto: 0, codeHolders: 0, everSold: false, everClosed: false }).activation;
  assert.deepEqual(ids(a), ['identity', 'menu', 'codes', 'first-sale', 'first-close']);
  assert.equal(a.done, 0); assert.equal(a.total, 5);
  assert.deepEqual(a.steps.find((s) => s.id === 'menu').nav, { feature: 'menu' });
  assert.deepEqual(a.steps.find((s) => s.id === 'first-sale').nav, { href: 'kiwi-caisse.html' });
});

ok('steps tick off from lifetime facts, not the 30-day window', () => {
  const a = computeHealth({ type: 'boutique', identity: { name: true, logo: true, legal: false }, products: 12, productsWithBarcode: 0, productsWithCost: 0, codeHolders: 1, everSold: true, firstSaleAgeDays: 3, saleCount: 0, everClosed: false }).activation;
  assert.deepEqual(ids(a), ['identity', 'catalog', 'codes', 'first-sale', 'first-close']);
  assert.equal(a.done, 4, 'a sale ever counts even with none this month');
  assert.equal(a.steps.find((s) => !s.done).id, 'first-close');
});

ok('everything done, or a first sale over 60 days old: no list', () => {
  assert.equal(computeHealth({ type: 'boutique', identity: { name: true, logo: true, legal: true }, products: 3, productsWithBarcode: 3, productsWithCost: 3, codeHolders: 2, everSold: true, firstSaleAgeDays: 2, everClosed: true }).activation, null);
  assert.equal(computeHealth({ type: 'boutique', identity: { name: false, logo: false, legal: false }, products: 0, productsWithBarcode: 0, productsWithCost: 0, codeHolders: 0, everSold: true, firstSaleAgeDays: ACTIVATION_DAYS + 1, everClosed: false }).activation, null);
});

ok('a fact Kiwi could not read leaves its step out; under two steps, no list', () => {
  const a = computeHealth({ type: 'pressing', pressingServices: 0, everSold: false }).activation;
  assert.deepEqual(ids(a), ['pressing-prices', 'first-sale']);
  assert.equal(computeHealth({ type: 'pressing', everSold: false }).activation, null);
});

ok('a switched-off team module drops the codes step', () => {
  const a = computeHealth({ type: 'spa', features: { equipe: false }, services: 0, codeHolders: 0, everSold: false, everClosed: false }).activation;
  assert.deepEqual(ids(a), ['services', 'first-sale', 'first-close']);
});

ok('a hotel starts with rooms and a first stay, and has no till close step', () => {
  const a = computeHealth({ type: 'hotel', rooms: 8, stays: 0, staysCheckedIn: 0, codeHolders: 1, everSold: false, everClosed: false }).activation;
  assert.deepEqual(ids(a), ['rooms', 'codes', 'first-stay']);
  assert.equal(a.done, 2);
});

console.log(`merchant-health-activation: ${pass} passed`);
