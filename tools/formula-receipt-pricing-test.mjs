#!/usr/bin/env node
import caisseTestSource from './caisse-test-source.cjs';
import assert from 'node:assert/strict';
import nativeFs from 'node:fs';
import queueCoreSource from './core-test-source.cjs';
const fs = { ...nativeFs, readFileSync: queueCoreSource.readFileSync };
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (name) => fs.readFileSync(path.join(ROOT, name), 'utf8');
function extractFunction(source, name) {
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

const document = { readyState: 'loading', addEventListener() {}, getElementById() { return null; } };
const window = { document };
const context = vm.createContext({
  window, document, console, Date, Promise, Uint8Array,
  localStorage: { length: 0, getItem() { return null; }, setItem() {}, key() { return null; }, removeItem() {} },
  sessionStorage: { getItem() { return null; }, setItem() {} },
  setTimeout() { return 0; }, clearTimeout() {},
});
vm.runInContext(read('assets/receipt.js'), context);

const R = window.KiwiReceipt;
const doc = R.build({
  ref: 'TEST-FORMULA', ts: Date.now(), total: 52, method: 'cash',
  lines: [{
    name: 'Prépare ton Plat', qty: 1, total: 52,
    formulaChoices: [
      { name: 'Gnocchi', qty: 1, total: 0 },
      { name: 'Rosa Pomodoro', qty: 1, total: 12 },
    ],
  }],
}, {
  config: R.blankConfig(),
  business: { name: 'Pasta Corner', legal: {} },
});

assert.deepEqual(Array.from(doc.lines, (line) => [line.name, line.qty, line.total]), [
  ['Prépare ton Plat', 1, 40],
  ['Gnocchi', 1, 0],
  ['Rosa Pomodoro', 1, 12],
]);
assert.equal(doc.lines.reduce((sum, line) => sum + line.total, 0), 52,
  'itemised rows must equal the amount paid; the supplement is never counted twice');
assert.equal(doc.totals.total, 52, 'the settled total remains authoritative');

const caisse = caisseTestSource(read('kiwi-caisse.html'));
const liveLink = read('assets/live-link.js');
const saleApi = read('functions/api/sale.js');
const feedApi = read('functions/api/feed.js');

const receiptLinesFromOrder = new Function('carteState', 'menuItems', 'lineLabel', 'lineCat', `
  ${extractFunction(caisse, 'formulaPartSupplement')}
  ${extractFunction(caisse, 'receiptLinesFromOrder')}
  return receiptLinesFromOrder;
`)({ formulaItems: [] }, [], (line) => line.name, () => 'Formules');
const caisseLines = receiptLinesFromOrder([
  { id: 'formula', name: 'Prépare ton Plat', price: 52, qty: 1, kind: 'formula', formulaUid: 'f-1' },
  { id: 'gnocchi', name: 'Gnocchi', price: 0, qty: 1, kind: 'formula-part', formulaUid: 'f-1', formulaExtra: 0 },
  { id: 'rosa', name: 'Rosa Pomodoro', price: 0, qty: 1, kind: 'formula-part', formulaUid: 'f-1', formulaExtra: 12 },
]);
assert.equal(caisseLines.length, 1, 'formula preparation parts stay nested under one billable receipt line');
assert.equal(caisseLines[0].total, 52, 'Caisse keeps the settled formula total');
assert.deepEqual(caisseLines[0].formulaChoices.map((choice) => [choice.name, choice.total]), [
  ['Gnocchi', 0], ['Rosa Pomodoro', 12],
]);

assert.ok(caisse.includes('function formulaPartSupplement(parent, part)')
  && caisse.includes('function receiptLinesFromOrder(lines)')
  && caisse.includes('formulaChoices: Array.isArray(i.formulaChoices)'),
  'Caisse keeps the formula breakdown for counter, table, and reopened OrderPro receipts');
/* The API prices the menu itself (functions/api/order/_lib.js › priceOrder),
 * run against a published catalogue: the supplement of each choice comes from
 * the menu, never from the device, even one that claims 999 MAD or 0 MAD. */
{
  const { priceOrder } = await import('../functions/api/order/_lib.js');
  const { sanitizeMenu } = await import('../functions/api/menu.js');
  const menu = sanitizeMenu({
    cats: [{ id: 'pates', name: 'Pâtes' }, { id: 'sauces', name: 'Sauces' }, { id: 'formules', name: 'Formules' }],
    items: [
      { id: 'gnocchi', name: 'Gnocchi', price: 30, catId: 'pates' },
      { id: 'rosa', name: 'Rosa Pomodoro', price: 25, catId: 'sauces' },
      { id: 'plat', name: 'Prépare ton Plat', price: 40, catId: 'formules', combo: true,
        formula: { slots: [
          { id: 'p', label: 'Pâte', min: 1, max: 1, choices: [{ itemId: 'gnocchi', extra: 0 }] },
          { id: 's', label: 'Sauce', min: 1, max: 1, choices: [{ itemId: 'rosa', extra: 12 }] },
        ] } },
    ],
  });
  const data = JSON.stringify(menu);
  const env = { DB: { prepare: () => ({ bind: () => ({ first: async () => ({ data, updated_ts: 1 }) }) }) } };
  const r = await priceOrder(env, 'pasta-banc', [
    { id: 'plat', qty: 1, kind: 'formula', formulaUid: 'f-1', unitPrice: 1 },
    { id: 'gnocchi', qty: 1, kind: 'formula-part', formulaUid: 'f-1', formulaSlotId: 'p', formulaExtra: 999, unitPrice: 999 },
    { id: 'rosa', qty: 1, kind: 'formula-part', formulaUid: 'f-1', formulaSlotId: 's', formulaExtra: 0, unitPrice: 0 },
  ]);
  assert.equal(r.total, 52, 'the API: 40 MAD menu + 12 MAD sauce, whatever the device sent');
  const byId = Object.fromEntries(r.lines.map((l) => [l.id, l]));
  assert.equal(byId.plat.unitPrice, 52, 'the menu line carries the supplement once');
  assert.deepEqual([byId.gnocchi.unitPrice, byId.rosa.unitPrice], [0, 0], 'choices are never billed as articles');
  assert.deepEqual([byId.gnocchi.formulaExtra, byId.rosa.formulaExtra], [0, 12], 'each choice says what it added, from the catalogue');
}
assert.ok(liveLink.includes('o.fc = formulaChoices')
  && saleApi.includes('if (formulaChoices.length) o.fc = formulaChoices')
  && feedApi.includes('formulaChoices: Array.isArray(l && l.fc)'),
  'the itemised breakdown survives offline sync and cross-device reprints');

console.log('✓ Formula receipt prints 40 MAD base + 0 MAD included choice + 12 MAD paid choice = 52 MAD');
console.log('✓ Formula choice prices remain server-authoritative and survive Caisse/cloud receipt paths');
