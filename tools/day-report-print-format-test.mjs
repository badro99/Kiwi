import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';

const source = readFileSync(new URL('../assets/escpos.js', import.meta.url), 'utf8');
const context = { window: {}, Uint8Array, btoa: (s) => Buffer.from(s, 'binary').toString('base64') };
vm.runInNewContext(source, context);

const bytes = context.window.KiwiEscPos.dayReport({
  paper: '80',
  shop: 'Amira Cafe',
  title: 'RAPPORT JOURNALIER',
  fmt: (n) => new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 2 }).format(n),
  report: {
    day: '2026-08-24',
    net: 163,
    methods: { cash: 163 },
    categories: [],
    cash: { opening: 1000, sales: 163, expected: 1163, counted: null, movements: [] },
  },
});

const text = Buffer.from(bytes).toString('latin1');
assert.match(text, /Fond d'ouverture\s+1 000 MAD/, 'opening float uses a printable thousands separator');
assert.match(text, /ATTENDU EN CAISSE\s+1 163 MAD/, 'expected cash uses a printable thousands separator');
assert.doesNotMatch(text, /1\?000|1\?163/, 'unsupported Unicode spaces never become question marks');

// This is the exact amount /api/z-reconciliation and the dashboard compare:
// three live payments, one void excluded upstream, and a five-dirham refund.
const netBytes = context.window.KiwiEscPos.dayReport({ paper: '80', shop: 'Restaurant fixture',
  fmt: n => new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 2 }).format(n),
  report: { day: '2026-02-18', txns: 3, gross: 80, net: 75,
    refunds: { count: 1, amount: 5 }, methods: { cash: 45, card: 30 }, categories: [],
    cash: { opening: 0, sales: 45, expected: 45, counted: null, movements: [] } } });
const netText = Buffer.from(netBytes).toString('latin1');
assert.match(netText, /TOTAL ENCAISS[^\n]*75 MAD/, 'printed Total encaissé is net of refund');
assert.doesNotMatch(netText, /TOTAL ENCAISS[^\n]*80 MAD/, 'printed total never uses pre-refund gross');

// Le cas du commerçant (29 nov. 2026) : 1 500 de ventes en espèces, 100 de
// frais sortis du tiroir. « Espèces du jour » dit 1 400, le fond à part ; le
// total du tiroir, lui, garde le fond.
const dayBytes = context.window.KiwiEscPos.dayReport({ paper: '58', shop: 'Boutique fixture',
  fmt: n => new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 2 }).format(n),
  report: { day: '2026-11-29', txns: 4, gross: 1500, net: 1500, methods: { cash: 1500 }, categories: [],
    cash: { opening: 200, sales: 1500, expected: 1600, counted: 1600, ecart: 0,
      movements: [{ type: 'out', amount: 100, reason: 'Frais' }] } } });
const dayText = Buffer.from(dayBytes).toString('latin1');
assert.match(dayText, /ESP.CES DU JOUR\s+1 400 MAD/, 'the day cash is cash sales minus expenses, without the float');
assert.match(dayText, /ATTENDU EN CAISSE\s+1 600 MAD/, 'the drawer total still carries the float');
assert.ok(dayText.indexOf('Frais') < dayText.search(/ESP.CES DU JOUR/) && dayText.search(/ESP.CES DU JOUR/) < dayText.indexOf('ATTENDU EN CAISSE'),
  'the day cash sits after the expenses, before the drawer total');

console.log('day-report-print-format-test: 8 controls passed');
