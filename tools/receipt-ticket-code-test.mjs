#!/usr/bin/env node
// A boutique sale receipt carries a scannable Code 128 of its ticket number, so a
// return starts with one scan instead of typing the number and hunting the day.
// Santos asked for it on 26 Nov 2026 (ticket 43015). Only callers that ask for it
// get it: a restaurant bill has no return to look up.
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
  window.KiwiReceipt.__qr = (u) => window.KiwiQR.svg(u, { size: 140, margin: 2, ecl: 'M' });
  return window.KiwiReceipt;
}

const R = realm();
const SALE = { ref: '43015', ts: Date.UTC(2026, 10, 26, 16, 47), cashier: 'Mohamed',
  lines: [{ qty: 1, name: 'JACK0013 S · Noir', total: 350 }], subtotal: 350, total: 350,
  pay: [{ label: 'espèces', amount: 350 }] };
let n = 0;
const ok = (name, fn) => { fn(); n++; console.log('  ✓ ' + name); };

const code128At = (bytes, value) => {
  const data = [...Buffer.from('{B' + value, 'latin1')];
  return bytes.findIndex((v, i) => v === 0x1D && bytes[i + 1] === 0x6B && bytes[i + 2] === 73
    && bytes[i + 3] === data.length && data.every((d, j) => bytes[i + 4 + j] === d));
};

ok('a sale built with ticketCode prints a Code 128 of the exact ticket number', () => {
  const doc = R.build(SALE, { ticketCode: true });
  assert.equal(doc.ticketCode, '43015');
  const bytes = Array.from(R.escpos(doc));
  assert.ok(code128At(bytes, '43015') > 0, 'GS k 73 {B43015');
});

ok('the system-print path draws the same code as a real barcode', () => {
  const html = R.html(R.build(SALE, { ticketCode: true }));
  assert.ok(/<svg[^>]*>/.test(html), 'svg barcode in the HTML ticket');
  assert.ok(html.includes('kr-tcode'), 'barcode block present');
});

ok('without the option, no barcode (restaurant bills stay as they are)', () => {
  const doc = R.build(SALE);
  assert.ok(!doc.ticketCode);
  assert.equal(code128At(Array.from(R.escpos(doc)), '43015'), -1);
  assert.ok(!R.html(doc).includes('kr-tcode'));
});

ok('a refund slip carries no return code', () => {
  const doc = R.build({ ...SALE, kind: 'refund', of: '43010' }, { ticketCode: true });
  assert.ok(!doc.ticketCode);
});

ok('a ticket with no number carries no barcode', () => {
  assert.ok(!R.build({ ...SALE, ref: '' }, { ticketCode: true }).ticketCode);
});

ok('the frozen copy kept for reprints keeps the code', () => {
  const snap = R.snapshot(R.build(SALE, { ticketCode: true }));
  assert.equal(snap.ticketCode, '43015');
});

ok('the boutique asks for the code and the douchette routes a ticket to Échanges', () => {
  const src = read('assets/pos-boutique/checkout.js');
  assert.ok(/ticketCode:\s*true/.test(src), 'boutique receipt asks for the ticket code');
  const at = src.indexOf('function handleWedge(');
  assert.ok(src.slice(at, at + 1200).includes('isTicketScan('), 'the douchette route tries tickets');
  assert.ok(src.includes('ticketDayIn(SALES, q,'), 'the Échanges search jumps to the ticket day');
});

const scan = await import(path.join(root, 'assets/pos-boutique/ticket-scan.js'));
const day = (t) => new Date(t).toISOString().slice(0, 10);
const SALES = [
  { id: '43015', at: Date.UTC(2026, 10, 24, 16) },
  { id: '43016', at: Date.UTC(2026, 10, 26, 10), voided: true },
  { id: '40001', at: Date.UTC(2026, 9, 1, 10) },
];
const none = () => false;

ok('a scanned ticket number is a ticket, unless an article carries that code', () => {
  assert.equal(scan.isTicketScan(SALES, '43015', none), true);
  assert.equal(scan.isTicketScan(SALES, '43015', (c) => c === '43015'), false, 'catalogue wins');
  assert.equal(scan.isTicketScan(SALES, '43016', none), false, 'voided sale');
  assert.equal(scan.isTicketScan(SALES, '99999', none), false, 'unknown');
  assert.equal(scan.isTicketScan(SALES, '', none), false);
});

/* Le bon d'avoir et la carte cadeau : reconnus par leur code, jamais pris pour un article ni pour un ticket (25 déc. 2026). */
ok('a credit note or a gift card is recognised, whatever the scanner did to its dash', () => {
  for (const raw of ['AV-TESTTESTTEST00', 'avtesttesttest00', ' AV-TESTTESTTEST00\n', 'AV6TESTTESTTEST00']) assert.equal(scan.bonCode(raw), 'AV-TESTTESTTEST00', JSON.stringify(raw));
  assert.equal(scan.bonCode('CC-TESTTEST0000'), 'CC-TESTTEST0000'); assert.equal(scan.bonCode('cc6testtest0000'), 'CC-TESTTEST0000');
  for (const raw of ['', null, '43015', '2000000000060', 'AV-TEST', 'AV-TESTTESTTEST000', 'CC-TESTTEST00001', 'AVOIR']) assert.equal(scan.bonCode(raw), '', JSON.stringify(raw));
});

/* Ce que la caisse montre, réduit à ce que useBon regarde : la fenêtre de paiement, son champ, le bouton « Encaisser ». */
function counter({ pay = false, opt = false, form = false, other = false, go = true, view = 'vente', busy = false } = {}) {
  const seen = [], input = { value: '', dispatchEvent: () => seen.push('input'), form: { requestSubmit: () => seen.push('submit ' + input.value) } };
  const $ = (sel) => (/-m=avoir\]/.test(sel) ? (pay && opt ? { click: () => { seen.push('option'); form = true; } } : null) : /av-code/.test(sel) ? (pay && form ? input : null) : (go ? { click: () => seen.push('encaisser') } : null));
  const state = { view, checkoutBusy: busy };
  return { seen, state, use: (code) => scan.useBon(code, { p: 'bq', $, $$: () => (pay || other ? [1] : []), root: {}, state, switchView: (v) => { state.view = v; seen.push('vue ' + v); }, toast: () => seen.push('mot'), tr: (x) => x }) };
}
/* l'attente de cinq minutes, tenue à la main : la vraie garderait l'épreuve ouverte */
const later = []; const realTimer = globalThis.setTimeout;
ok('the payment window takes a scanned credit note, or the sale opens it with the note', () => {
  const code = 'AV-TESTTESTTEST00'; globalThis.setTimeout = (fn, ms) => { later.push({ fn, ms }); return 0; };
  let c = counter({ pay: true, form: true }); assert.equal(c.use(code), true); assert.deepEqual(c.seen, ['input', 'submit ' + code], 'the field is on screen: filled and sent');
  c = counter({ pay: true, opt: true }); assert.equal(c.use(code), true); assert.deepEqual(c.seen, ['option', 'input', 'submit ' + code], 'the list of means: « Code d’avoir » is chosen first');
  c = counter({ view: 'clients' }); assert.equal(c.use(code), true); assert.deepEqual(c.seen, ['vue vente', 'encaisser']); assert.equal(c.state.useAvoir, code);
  c = counter({ go: false }); assert.equal(c.use(code), true); assert.deepEqual(c.seen, ['mot'], 'nothing on the ticket yet: the till says it waits'); assert.equal(c.state.useAvoir, code);
  assert.equal(later.at(-1).ms, 300000); later.at(-1).fn(); assert.equal(c.state.useAvoir, '', 'five minutes later it no longer waits: never for the next customer');
  c = counter({ other: true }); assert.equal(c.use(code), false, 'another window is open'); assert.deepEqual(c.seen, []); assert.equal(c.state.useAvoir, undefined);
  c = counter({ busy: true }); assert.equal(c.use(code), false, 'the card terminal is at work');
});
ok('an article that carries such a code keeps it', () => {
  globalThis.window = { KiwiBoutiqueCatalog: { resolveScan: (c) => (c === 'CCTESTTEST0000' ? { pid: 'p' } : null) } };
  try { const c = counter(); assert.equal(c.use('CC-TESTTEST0000'), false); assert.deepEqual(c.seen, []); assert.equal(counter().use('AV-TESTTESTTEST00'), true); } finally { delete globalThis.window; globalThis.setTimeout = realTimer; }
});

ok('the exact number finds its day inside the return window, and only there', () => {
  assert.equal(scan.ticketDayIn(SALES, '43015', day, '2026-11-20', '2026-11-26'), '2026-11-24');
  assert.equal(scan.ticketDayIn(SALES, ' 43015 ', day, '2026-11-20', '2026-11-26'), '2026-11-24');
  assert.equal(scan.ticketDayIn(SALES, '40001', day, '2026-11-20', '2026-11-26'), '', 'too old');
  assert.equal(scan.ticketDayIn(SALES, '4301', day, '2026-11-20', '2026-11-26'), '', 'partial number does not jump');
});

/* The Wallet card (docs/superpowers/specs/2026-11-27-wallet-loyalty-card-design.md):
   a receipt with no client on it carries a QR to /carte/<shop>?r=<sale>, which
   signs the customer up and credits this visit. Printed with the printer's own
   QR command (GS ( k, model 2), never as a picture. */
const CARD = 'https://kiwi-os.com/carte/santos-store?r=sale-ref-0a1b2c3d-856f-e05a-4a18-ae36-d2d316c27700';
const gsk = (bytes, i, len, cn, fn) => bytes[i] === 0x1D && bytes[i + 1] === 0x28 && bytes[i + 2] === 0x6B && bytes[i + 3] === (len & 0xFF) && bytes[i + 4] === (len >> 8) && bytes[i + 5] === cn && bytes[i + 6] === fn;
const qrStore = (bytes, text) => {
  const data = [...Buffer.from(text, 'latin1')];
  return bytes.findIndex((v, i) => gsk(bytes, i, data.length + 3, 49, 80) && bytes[i + 7] === 48 && data.every((d, j) => bytes[i + 8 + j] === d));
};
const qrPrint = (bytes) => bytes.findIndex((v, i) => gsk(bytes, i, 3, 49, 81) && bytes[i + 7] === 48);

ok('a receipt given a card link prints it as a QR the phone scans, under a line that says what it is', () => {
  const doc = R.build(SALE, { ticketCode: true, cardUrl: CARD, cardSvg: R.__qr(CARD) });
  assert.equal(doc.cardUrl, CARD);
  const bytes = Array.from(R.escpos(doc));
  const at = qrStore(bytes, CARD);
  assert.ok(at > 0, 'GS ( k 49 80 48 <link>: the link is stored');
  assert.ok(bytes.findIndex((v, i) => gsk(bytes, i, 4, 49, 65) && bytes[i + 7] === 50) > 0, 'model 2');
  assert.ok(qrPrint(bytes) > at, 'then printed');
  assert.ok(code128At(bytes, '43015') < at, 'below the return code');
  assert.ok(Buffer.from(bytes).toString('latin1').includes('carte fid'), 'the line above names it');
  const html = R.html(doc);
  assert.ok(/kr-card-qr[^>]*>\s*<svg/.test(html), 'the system-print ticket draws the same QR');
});

ok('no card link, no QR; a refund slip never carries one', () => {
  assert.equal(qrPrint(Array.from(R.escpos(R.build(SALE, { ticketCode: true })))), -1);
  const refund = R.build({ ...SALE, kind: 'refund', of: '43015' }, { cardUrl: CARD });
  assert.ok(!refund.cardUrl);
  assert.equal(qrPrint(Array.from(R.escpos(refund))), -1);
  assert.ok(!R.html(refund).includes('kr-card-qr'));
});

ok('only a drawn QR is put in the ticket: markup that is not an svg is dropped', () => {
  const doc = R.build(SALE, { cardUrl: CARD, cardSvg: '<img src=x onerror=alert(1)>' });
  assert.equal(doc.cardSvg, '');
  assert.ok(!R.html(doc).includes('onerror'));
  assert.ok(qrStore(Array.from(R.escpos(doc)), CARD) > 0, 'the printer still prints its own QR');
});

ok('an svg that is not exactly the QR drawing is refused, at build and again when a stored copy is drawn', () => {
  for (const bad of ['<svg onload="alert(1)"></svg>', R.__qr(CARD).replace('<path ', '<path onclick="x()" '), R.__qr(CARD).replace('</svg>', '<script>x()</script></svg>'), R.__qr(CARD).replace('<rect ', '<image href="//evil" /><rect ')]) {
    assert.equal(R.build(SALE, { cardUrl: CARD, cardSvg: bad }).cardSvg, '', bad.slice(0, 40));
  }
  const doc = R.build(SALE, { cardUrl: CARD, cardSvg: R.__qr(CARD) });
  assert.ok(doc.cardSvg.startsWith('<svg'), 'the real drawing is kept');
  const stored = JSON.parse(JSON.stringify(doc));
  stored.cardSvg = '<svg onload="alert(1)"></svg>';          /* a snapshot edited in storage */
  const html = R.html(stored);
  assert.ok(!html.includes('onload') && !html.includes('kr-card-qr'), 'nothing drawn from a tampered copy');
});

console.log(`receipt-ticket-code: ${n} checks passed`);
