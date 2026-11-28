#!/usr/bin/env node
// The receipt's « réseaux » line (Réglages › Reçu) that carries an @account
// prints as a small block: a dotted rule, « Suivez-nous · Instagram & TikTok »,
// the account in double size, a dotted rule. Mabs Outfitters asked for
// @mabs.outfitters « very cutely » on 28 Nov 2026. A line without @ stays the
// free line it always was.
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (f) => fs.readFileSync(path.join(root, f), 'utf8');

function realm() {
  const storage = new Map();
  const document = { readyState: 'loading', addEventListener() {}, getElementById() { return null; }, createElement() { return {}; } };
  const window = { document };
  const context = vm.createContext({
    window, document, console,
    localStorage: { getItem(k) { return storage.get(k) || null; }, setItem(k, v) { storage.set(k, String(v)); }, removeItem(k) { storage.delete(k); } },
    sessionStorage: { getItem() { return null; }, setItem() {} },
    setTimeout() { return 0; }, clearTimeout() {}, Uint8Array, Uint8ClampedArray, Promise, Date,
  });
  vm.runInContext(read('assets/escpos.js'), context);
  vm.runInContext(read('assets/barcode.js'), context);
  vm.runInContext(read('assets/qrcode.js'), context);
  vm.runInContext(read('assets/receipt.js'), context);
  return window.KiwiReceipt;
}

const R = realm();
const SALE = { ref: '2055', ts: Date.UTC(2026, 10, 27, 22, 11), cashier: 'Touaiba',
  lines: [{ qty: 1, name: 'ESP/0014 TU · Transparent', total: 282 }], subtotal: 282, total: 282,
  pay: [{ label: 'Carte bancaire', amount: 282 }] };
let n = 0;
const ok = (name, fn) => { fn(); n++; console.log('  ✓ ' + name); };
const docWith = (social) => { const d = R.build(SALE, { ticketCode: true }); d.foot.social = social; return d; };
const latin = (bytes) => Buffer.from(bytes).toString('latin1');
const at = (bytes, text) => latin(bytes).indexOf(text);

ok('printed: label, then the account in double width and height, between two dotted rules', () => {
  const bytes = Array.from(R.escpos(docWith('Instagram & TikTok @mabs.outfitters')));
  const s = latin(bytes);
  const label = s.indexOf('Suivez-nous · Instagram & TikTok'), handle = s.indexOf('@mabs.outfitters');
  assert.ok(label > 0 && handle > label, 'label before the account');
  const before = bytes.slice(Math.max(0, handle - 12), handle);
  assert.ok(before.some((b, i) => b === 0x1D && before[i + 1] === 0x21 && before[i + 2] === 0x11), 'GS ! 0x11: double width and height just before the account');
  assert.equal((s.match(/· · · · · · · ·/g) || []).length, 2, 'two dotted rules');
  assert.ok(handle < s.indexOf('Powered by kiwi-os.com'), 'above the Kiwi credit');
});

ok('the account alone gets « Suivez-nous » and no stray separators', () => {
  const s = latin(Array.from(R.escpos(docWith('@mabs.outfitters'))));
  assert.ok(s.includes('Suivez-nous\n') || s.includes('Suivez-nous\r\n') || /Suivez-nous[^·]/.test(s), 'plain Suivez-nous');
  assert.ok(!s.includes('Suivez-nous · ·') && !s.includes('Suivez-nous ·  '));
});

ok('the on-screen ticket shows the same block', () => {
  const html = R.html(docWith('Instagram · TikTok : @mabs.outfitters'));
  assert.ok(/kr-social[^>]*>Suivez-nous · Instagram · TikTok</.test(html), html.match(/kr-social[^<]*<?[^<]*/)?.[0]);
  assert.ok(/kr-handle[^>]*>@mabs\.outfitters</.test(html));
});

ok('a line without @ prints as before', () => {
  const s = latin(Array.from(R.escpos(docWith('facebook.com/mabs'))));
  assert.ok(s.includes('facebook.com/mabs') && !s.includes('Suivez-nous'));
});

ok('a long account that cannot fit twice as wide keeps the height only', () => {
  const bytes = Array.from(R.escpos(docWith('@' + 'a'.repeat(28))));
  const i = at(bytes, '@aaaa');
  const before = bytes.slice(Math.max(0, i - 12), i);
  assert.ok(before.some((b, k) => b === 0x1D && before[k + 1] === 0x21 && before[k + 2] === 0x01), 'GS ! 0x01: double height only');
});

console.log(`✓ receipt-social-test · ${n} checks`);
