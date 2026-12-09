#!/usr/bin/env node
import printerTestSource from './printer-test-source.cjs';
import caisseTestSource from './caisse-test-source.cjs';
/* Card reconciliation has two independent facts:
 *   1. Kiwi's card ledger for the service being closed.
 *   2. The total printed by the external terminal's Z report for that service.
 * A close is absolute (Browse, 7 Dec 2026): a second service of the same day
 * is compared on its own card sales, never on the day's. The day classeur
 * adds the services AND their terminal totals.
 * This test proves the comparison, multi-service carry, save idempotency and
 * the actual caisse/print wiring without touching merchant data. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
const { declaration } = createRequire(import.meta.url)('./js-declarations.cjs');

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const daySrc = fs.readFileSync(path.join(ROOT, 'assets/day-report.js'), 'utf8');
const caisse = caisseTestSource(fs.readFileSync(path.join(ROOT, 'kiwi-caisse.html'), 'utf8'));
const escpos = fs.readFileSync(path.join(ROOT, 'assets/escpos.js'), 'utf8');
let passed = 0;
function ok(value, label) { assert.ok(value, label); passed++; }

const memory = new Map();
const ls = {
  getItem: (key) => memory.has(key) ? memory.get(key) : null,
  setItem: (key, value) => memory.set(key, String(value)),
  removeItem: (key) => memory.delete(key),
};
ls.setItem('kiwiPairedVenue', JSON.stringify({ merchant: 'card-z-test', type: 'restaurant' }));
const context = vm.createContext({
  window: { localStorage: ls, addEventListener() {} }, localStorage: ls,
  Date, Math, JSON, RegExp, Array, Object, String, Number,
});
context.window.window = context.window;
vm.runInContext(daySrc, context, { filename: 'assets/day-report.js' });
const DR = context.window.KiwiDayReport;
const day = '2026-09-16';
const store = { slug: 'card-z-test', name: 'Card Z test', type: 'restaurant' };
const at = (iso) => Date.parse(iso);
const sale = (id, ts, amount, method = 'card') => ({ id, ts: at(ts), amount, method, ref: id });

const exact = DR.build({
  day, store, sales: [sale('c1', '2026-09-16T10:00:00Z', 250)],
  session: { sessionId: 'shift-exact', openedAt: at('2026-09-16T09:00:00Z'), terminalCardTotal: 250 },
});
ok(exact.cardReconciliation.kiwi === 250 && exact.cardReconciliation.terminal === 250,
  'the report keeps both independent card totals');
ok(exact.cardReconciliation.gap === 0 && exact.cardReconciliation.status === 'matched',
  'an exact centime match is named matched');

const terminalHigh = DR.build({
  day, store, sales: [sale('c2', '2026-09-16T10:01:00Z', 250)],
  session: { sessionId: 'shift-high', openedAt: at('2026-09-16T09:00:00Z'), terminalCardTotal: 260 },
});
ok(terminalHigh.cardReconciliation.gap === 10 && terminalHigh.cardReconciliation.status === 'gap',
  'positive gap means the terminal is 10 MAD above Kiwi');

const kiwiHigh = DR.build({
  day, store, sales: [sale('c3', '2026-09-16T10:02:00Z', 250)],
  session: { sessionId: 'shift-low', openedAt: at('2026-09-16T09:00:00Z'), terminalCardTotal: 240 },
});
ok(kiwiHigh.cardReconciliation.gap === -10,
  'negative gap means Kiwi is 10 MAD above the terminal');

const unverified = DR.build({
  day, store, sales: [sale('c4', '2026-09-16T10:03:00Z', 25)],
  session: { sessionId: 'shift-open', openedAt: at('2026-09-16T09:00:00Z') },
});
ok(unverified.cardReconciliation.terminal === null && unverified.cardReconciliation.status === 'unverified',
  'a provisional report never invents a terminal total');
ok(unverified.cash.sales === 0 && unverified.cash.expected === 0,
  'card reconciliation does not move the physical cash drawer');

/* First closed service: 100 card. */
const first = DR.build({
  day, store, sales: [sale('s1', '2026-09-16T18:00:00Z', 100)],
  session: {
    sessionId: 'shift-1', terminalId: 'till-1', openedAt: at('2026-09-16T17:00:00Z'),
    closedAt: at('2026-09-16T20:00:00Z'), terminalCardTotal: 100,
  },
});
DR.save(first, { by: 'Amira' });

/* Second service is after the first closure but before the 05:00 cutoff. */
const second = DR.build({
  day, store, sales: [sale('s2', '2026-09-16T22:00:00Z', 50)],
  session: {
    sessionId: 'shift-2', terminalId: 'till-1', openedAt: at('2026-09-16T21:00:00Z'),
    closedAt: at('2026-09-16T23:00:00Z'), terminalCardTotal: 50,
  },
});
ok(second.methods.card === 50 && second.cardReconciliation.kiwi === 50 && second.cardReconciliation.status === 'matched',
  'the second service is closed on its own 50 MAD of card, not the day (Browse)');
const preview = DR.preview(second);
ok(preview.methods.card === 150 && preview.cardReconciliation.kiwi === 150 && preview.cardReconciliation.terminal === 150,
  'the day classeur adds both services and both terminal Z');
ok(preview.cardReconciliation.status === 'matched',
  '100 + 50 terminal matches the 150 MAD Kiwi day');
DR.save(preview, { by: 'Amira' });
const saved = DR.load(day, store.slug);
ok(saved.methods.card === 150 && saved.cardReconciliation.kiwi === 150,
  'saving a preview does not carry the first service twice');

/* Reclosing the same last shift recomputes on the original carried base. */
const revised = DR.build({
  day, store, sales: [sale('s2', '2026-09-16T22:00:00Z', 50), sale('s3', '2026-09-16T22:30:00Z', 25)],
  session: {
    sessionId: 'shift-2', terminalId: 'till-1', openedAt: at('2026-09-16T21:00:00Z'),
    closedAt: at('2026-09-16T23:30:00Z'), terminalCardTotal: 75,
  },
});
const revisedPreview = DR.preview(revised);
ok(revisedPreview.methods.card === 175 && revisedPreview.cardReconciliation.gap === 0,
  'same-shift revision inherits earlier services exactly once');

const acct = fs.readFileSync(path.join(ROOT, 'assets/caisse-accounting/closing.js'), 'utf8');
ok(/cardReport = buildDayReport\(null, 0, true\)/.test(acct) && /DR\.preview && !shiftOnly/.test(acct),
  'the closing sheet expects this service\'s card only');
ok(/shiftZ = buildDayReport\(counted, zAt, true\)/.test(acct) && acct.includes('showPostClose(shiftZ || report)'),
  'the printed Z after a close is the service alone; the classeur keeps the day');
ok(caisse.includes('id="clo-card-z"') && caisse.includes('Total carte du Z terminal'),
  'the real closing sheet asks for the terminal Z total');
/* La ligne d'écart de la feuille de clôture, telle que la caisse la charge
 * (assets/caisse-accounting.js), exécutée sur un Z terminal saisi. */
{
  const shipped = fs.readFileSync(path.join(ROOT, 'assets/caisse-accounting.js'), 'utf8');
  const body = declaration(shipped.slice(shipped.indexOf('function updateCardEcart(')), 'updateCardEcart');
  const sheet = (typed, expected) => {
    const cls = new Set(), el = { value: typed, textContent: '', classList: { add: (c) => cls.add(c), remove: (...c) => c.forEach((x) => cls.delete(x)) } };
    const nodes = { '#clo-card-ecart-line': el, '#clo-card-ecart': el, '#clo-card-z': el };
    const ctx = vm.createContext({ $: (q) => nodes[q], clotureCardExpected: expected, Number, Math, globalThis: {},
      minor: (n) => Math.round(((Number(n) || 0) + Number.EPSILON) * 100), major: (n) => n / 100, fmtMAD: (n) => n.toFixed(2) + ' MAD' });
    vm.runInContext(body + '\n;updateCardEcart();', ctx);
    return { text: el.textContent, off: cls.has('is-off'), okCls: cls.has('is-ok') };
  };
  ok(sheet('170', 150).text === 'Terminal + 20.00 MAD' && sheet('170', 150).off, 'the closing sheet names the terminal when it is higher');
  ok(sheet('120.5', 150).text === 'Kiwi + 29.50 MAD' && sheet('120.5', 150).off, 'the closing sheet names Kiwi when it is higher');
  ok(sheet('0.3', 0.1 + 0.2).text === 'Rapproché · 0.00 MAD' && sheet('0.3', 0.1 + 0.2).okCls, 'equal totals reconcile to the cent (no float residue)');
  ok(sheet('', 150).text === 'À saisir' && sheet('-5', 150).text === 'Montant invalide' && sheet('1.005', 150).text === 'Montant invalide',
    'an empty, negative or sub-cent terminal total is never compared');
}
ok(caisse.includes("Saisissez le total carte du Z terminal (0 si aucune carte)"),
  'closing is blocked until an explicit terminal total, including zero, is entered');
ok(caisse.includes('terminalCardTotal: typeof terminalCardTotal') && caisse.includes('d.terminalCardTotal'),
  'a valid terminal count survives a refresh before closing');
/* Les deux Z imprimés, exécutés : l'encodeur ESC/POS et la page du pilote système. */
{
  const escCtx = { window: {}, btoa: (v) => Buffer.from(v, 'binary').toString('base64') };
  vm.runInNewContext(escpos, escCtx);
  const prevRuntime = process.env.KIWI_PRINTER_RUNTIME; process.env.KIWI_PRINTER_RUNTIME = '1';
  const drvWin = { addEventListener() {}, location: { hostname: 'kiwi.test' }, navigator: {} };
  vm.runInNewContext(printerTestSource(), { window: drvWin, navigator: {}, setTimeout, clearTimeout, console,
    document: { addEventListener() {}, createElement: () => ({ style: {} }), querySelector: () => null, getElementById: () => null },
    localStorage: { getItem: () => null, setItem() {} } });
  if (prevRuntime == null) delete process.env.KIWI_PRINTER_RUNTIME; else process.env.KIWI_PRINTER_RUNTIME = prevRuntime;
  const zOf = (card) => ({ report: { methods: { card: 150 }, cardReconciliation: card }, paper: '80' });
  const escText = (card) => Buffer.from(escCtx.window.KiwiEscPos.dayReport(zOf(card))).toString('latin1').replace(/\s+/g, ' ');
  const drvText = (card) => drvWin.KiwiPrinter.dayReportHTML(zOf(card)).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
  for (const [name, text] of [['ESC/POS', escText], ['system-driver', drvText]]) {
    const higher = text({ kiwi: 150, terminal: 170, gap: 20 });
    ok(/RAPPROCHEMENT CARTE/.test(higher) && /Z terminal 170/.test(higher) && /RÉSULTAT TERMINAL \+ 20/.test(higher),
      name + ' Z prints the reconciliation and names the terminal side');
    ok(/RÉSULTAT KIWI \+ 30/.test(text({ kiwi: 150, terminal: 120, gap: -30 })), name + ' Z names the Kiwi side');
    ok(/RÉSULTAT RAPPROCHÉ/.test(text({ kiwi: 150, terminal: 150, gap: 0 })), name + ' Z says a match');
    ok(/Z terminal non saisi/.test(text({ kiwi: 150 })) && !/RÉSULTAT/.test(text({ kiwi: 150 })), name + ' Z never invents a result without a terminal total');
  }
}
ok(!caisse.includes('terminalCardTotal = window.KiwiHardware'),
  'the feature remains independent of terminal/ECR integration');

console.log(`card-z-reconciliation-test: ${passed} controls passed`);
