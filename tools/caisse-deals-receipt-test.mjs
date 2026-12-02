#!/usr/bin/env node
/* caisse-deals-receipt-test · the promotion words on a receipt follow the
 * receipt's language, not the till's (assets/caisse/deals.js › receipt).
 * A till run in Arabic that prints French receipts must print « Promotions »
 * and « Offert », and an auto receipt follows the till.
 *   node tools/caisse-deals-receipt-test.mjs */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const root = process.env.KIWI_ROOT || path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const src = fs.readFileSync(path.join(root, 'assets/caisse/deals.js'), 'utf8');
let passed = 0, failed = 0;
const ok = (label, fn) => { try { fn(); passed++; console.log('  ✓ ' + label); } catch (e) { failed++; console.log('  ✗ ' + label + '\n      ' + String(e.message).split('\n')[0]); } };

function load(tillLang, printLang) {
  const store = { kiwiCaisseLang: tillLang };
  const win = {
    localStorage: { getItem: (k) => (k in store ? store[k] : null) },
    KiwiMenuPromos: {},
    KiwiReceipt: printLang == null ? undefined : { config: () => ({ print: { lang: printLang } }) },
    console,
  };
  win.window = win;
  vm.runInNewContext(src, win);
  return win.KiwiCaisseDeals;
}
const sale = () => ({ kind: 'sale', lines: [{ name: 'Tajine', qty: 1, total: 60 }, { name: 'Tajine', qty: 1, total: 0, promo: { id: 'deux', full: 60 } }] });

ok('Arabic till, French receipts: the receipt says « Promotions » and « Offert »', () => {
  const r = load('ar', 'fr').receipt(sale());
  assert.equal(r.promo.label, 'Promotions');
  assert.equal(r.lines[1].name, 'Tajine · Offert');
  assert.equal(r.promo.amount, 60);
  assert.equal(r.subtotal, 120);
});
ok('French till, Arabic receipts: Arabic words', () => {
  const r = load('fr', 'ar').receipt(sale());
  assert.equal(r.promo.label, 'العروض');
  assert.equal(r.lines[1].name, 'Tajine · مجاناً');
});
ok('receipts on « auto » follow the till', () => {
  const r = load('en', 'auto').receipt(sale());
  assert.equal(r.promo.label, 'Deals');
  assert.equal(r.lines[1].name, 'Tajine · Free');
});
ok('no receipt settings (waiter app): the till language', () => {
  assert.equal(load('ar', null).receipt(sale()).promo.label, 'العروض');
});

console.log(`caisse-deals-receipt: ${passed} passed, ${failed} failed`);
if (failed) process.exit(1);
