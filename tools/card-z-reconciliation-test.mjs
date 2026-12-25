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
/* The shipped code, run in a scope that stands for the till's own state:
 * names the scope holds resolve there, everything else is the real global. */
function runShipped(file, names, scope) {
  const src = fs.readFileSync(path.join(ROOT, file), 'utf8');
  const body = names.map((n) => { const i = src.indexOf('function ' + n + '('); return declaration(src.slice(src.lastIndexOf('\n', i) + 1), n); }).join('\n');
  return new Function('scope', 'with (scope) {\n' + body + '\nreturn { ' + names.join(', ') + ' }; }')(
    new Proxy(scope, { has: (t, k) => typeof k === 'string' && k in t }));
}
/* Clôture (assets/caisse-accounting.js closeRegister): no close without a typed terminal total. */
{
  const attempt = (cash, card, hardware) => {
    const toasts = [], steps = [], focus = [];
    const field = (value, id) => ({ value, focus: () => focus.push(id) });
    const nodes = { '#clo-count': field(cash, 'count'), '#clo-card-z': field(card, 'card') };
    const scope = { registerClosed: false, registerClosing: false, terminalCardTotal: null, authorizations: [],
      $: (q) => nodes[q] || null, toast: (m) => toasts.push(m), finishClose() {}, openTableBills: () => [], renderOpenTableBills() {},
      money: (n) => Math.round(n * 100) / 100, persistShift() {}, setCloseBusy() {}, closeRegisterSteps: async (counted) => { steps.push(counted); },
      window: { KiwiHardware: hardware } };
    return runShipped('assets/caisse-accounting.js', ['closeRegister'], scope).closeRegister().then(() => ({ toasts, steps, focus, total: scope.terminalCardTotal }));
  };
  const blank = await attempt('120', '');
  ok(blank.toasts.at(-1) === 'Saisissez le total carte du Z terminal (0 si aucune carte)' && blank.steps.length === 0 && blank.focus.includes('card') && blank.total === null,
    'closing is blocked until an explicit terminal total is entered: it says so, focuses the field and closes nothing');
  for (const bad of ['-5', '1.005', 'abc']) {
    const r = await attempt('120', bad);
    ok(r.steps.length === 0 && r.total === null, 'a terminal total of « ' + bad + ' » never closes the register');
  }
  const zero = await attempt('120', '0');
  ok(zero.steps.length === 1 && zero.steps[0] === 120 && zero.total === 0, 'zero is an explicit terminal total: the close runs and keeps 0');
  const typed = await attempt('120', '170.5', { cardTotal: () => 999, terminalCardTotal: 999 });
  ok(typed.total === 170.5 && typed.steps.length === 1,
    'the typed Z total is the one kept, even when a payment terminal is present');
}
/* A refresh before closing (assets/caisse/offline.js): persistShift writes the
 * service, restoreShift reads it back. */
{
  const stored = new Map();
  const till = (over) => {
    const scope = { registerClosing: false, shiftOpenedAt: new Date('2026-12-08T09:00:00Z'), shiftMerchant: 'amira-cafe', currentMerchantSlug: () => 'amira-cafe',
      localStorage: { setItem: (k, v) => stored.set(k, v), getItem: (k) => stored.get(k) ?? null, removeItem: (k) => stored.delete(k) }, KC_STORE: 'kiwiCaisseShift',
      SERVICE_BILL_SYNC_VERSION: 1, ORDER_BRIDGE_SYNC_VERSION: 1, shiftOpenedBy: 'Amira', openingFloat: 500, terminalCardTotal: null,
      journal: [], cashMovements: [], shift: { cash: 0 }, currentCashier: null, posteOpenedAt: null, posteOpeningFloat: null, handovers: [],
      tableClosedAt: {}, phoneMovedVisits: new Map(), tables: [], tableOrders: {}, orders: {}, tableSplits: new Map(), vrapSplits: new Map(),
      cart: [], vrapDiscount: null, vrapEditingNum: null, kdsOrders: [], kdsOrderSeq: 0, storeIsReal: () => false, staleQueuedServerTicket: () => false,
      money: (n) => Math.round(n * 100) / 100, reviveJournalEntry: (e) => e, resetTableTimer() {}, updateKdsCount() {}, isDemoSeedOrder: () => false, ...over };
    return { scope, fns: runShipped('assets/caisse/offline.js', ['persistShift', 'restoreShift'], scope) };
  };
  const reloaded = (typed) => {
    stored.clear();
    const before = till({ terminalCardTotal: typed });
    before.fns.persistShift();
    const blob = JSON.parse(stored.get('kiwiCaisseShift'));
    const after = till({});
    try { after.fns.restoreShift(blob); } catch (_) { /* a later field this test does not stand up */ }
    return { saved: blob.terminalCardTotal, restored: after.scope.terminalCardTotal };
  };
  const kept = reloaded(170.5);
  ok(kept.saved === 170.5 && kept.restored === 170.5, 'a valid terminal count survives a refresh before closing');
  const none = reloaded(null);
  ok(none.saved === null && none.restored === null, 'no count typed stays « not typed » after a refresh (never 0)');
  for (const corrupt of [-5, 'abc']) {
    const t = till({ terminalCardTotal: 42 });
    try { t.fns.restoreShift({ openedAt: '2026-12-08T09:00:00Z', terminalCardTotal: corrupt }); } catch (_) {}
    ok(t.scope.terminalCardTotal === null, 'a stored terminal total of « ' + corrupt + ' » is dropped on reload, not compared');
  }
}
/* buildDayReport (assets/caisse-accounting.js): the service alone for the sheet and the printed Z, the day for the classeur. */
{
  const built = [];
  const scope = { window: { KiwiDayReport: { build: (x) => { built.push(x); return { methods: { card: 50 } }; }, preview: (r) => ({ methods: { card: 150 }, previewOf: r }), storeSlug: () => 'amira-cafe' } },
    dayReportSession: () => ({}), currentCashier: { name: 'Amira' }, storePaired: () => ({ type: 'restaurant' }), currentBusinessDay: () => '2026-12-08',
    shiftOpenedAt: new Date('2026-12-08T09:00:00Z'), journal: [], isReportableJournalEntry: () => true, storeName: () => 'Amira Cafe', storeCity: () => 'Rabat' };
  const { buildDayReport } = runShipped('assets/caisse-accounting.js', ['buildDayReport'], scope);
  ok(buildDayReport(null, 0, true).methods.card === 50 && !buildDayReport(null, 0, true).previewOf, 'a service-only report is this service\'s card, never the day preview');
  const wholeDay = buildDayReport(120, Date.UTC(2026, 11, 8, 22));
  ok(wholeDay.methods.card === 150 && wholeDay.previewOf && built.at(-1).session.closedBy === 'Amira', 'the full report adds the day (preview) and signs the close');
}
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
  const zOf = (card, more = {}) => ({ report: { methods: { card: 150 }, cardReconciliation: card, ...more }, paper: '80' });
  const escText = (card, more) => Buffer.from(escCtx.window.KiwiEscPos.dayReport(zOf(card, more))).toString('latin1').replace(/\s+/g, ' ');
  const drvText = (card, more) => drvWin.KiwiPrinter.dayReportHTML(zOf(card, more)).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
  for (const [name, printZ] of [['ESC/POS', escText], ['system-driver', drvText]]) {
    const higher = printZ({ kiwi: 150, terminal: 170, gap: 20 });
    ok(/RAPPROCHEMENT CARTE/.test(higher) && /Z terminal 170/.test(higher) && /RÉSULTAT TERMINAL \+ 20/.test(higher),
      name + ' Z prints the reconciliation and names the terminal side');
    ok(/RÉSULTAT KIWI \+ 30/.test(printZ({ kiwi: 150, terminal: 120, gap: -30 })), name + ' Z names the Kiwi side');
    ok(/RÉSULTAT RAPPROCHÉ/.test(printZ({ kiwi: 150, terminal: 150, gap: 0 })), name + ' Z says a match');
    ok(/Z terminal non saisi/.test(printZ({ kiwi: 150 })) && !/RÉSULTAT/.test(printZ({ kiwi: 150 })), name + ' Z never invents a result without a terminal total');
    ok(!/RAPPROCHEMENT CARTE|non saisi/.test(printZ({ kiwi: 0 }, { methods: { cash: 80, card: 0 } })) && /RAPPROCHEMENT CARTE/.test(printZ({ kiwi: 0, terminal: 40, gap: 40 }, { methods: { card: 0 } })),
      name + ' Z stays silent on the card when nothing was paid by card, and speaks as soon as the terminal has a total');
    /* deux caisses, ou un second service : le total du jour est celui du magasin, le tiroir celui de ce service */
    const drawer = (cash) => printZ({ kiwi: 0 }, { methods: { cash: 270 }, cash });
    ok(/Espèces encaissées \+ 120(?:\.00)? MAD 150(?:\.00)? MAD hors de ce service/.test(drawer({ opening: 300, sales: 120, expected: 420 })) && !/hors de ce service/.test(drawer({ opening: 0, sales: 270, expected: 270 })),
      name + ' Z says the cash taken outside this drawer\'s service');
  }
}
ok(!caisse.includes('terminalCardTotal = window.KiwiHardware'),
  'the feature remains independent of terminal/ECR integration');

console.log(`card-z-reconciliation-test: ${passed} controls passed`);
