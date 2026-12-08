#!/usr/bin/env node
/* Acompte de réservation déduit à la caisse (scorecard 307, 2 Dec 2026).
 *
 * Le tableau de bord note l'acompte reçu sur la réservation (assets/reservations-deposit.js). Quand la
 * table de cette réservation passe à l'addition, la caisse propose « Déduire l'acompte · N MAD » :
 *   - acompte inférieur à l'addition : une part « acompte » du montant de l'acompte, payée tout de
 *     suite par le flux de partage livré (finalizeTender + markSplitPartPaid), le reste devient la part
 *     suivante du kit ;
 *   - acompte égal ou supérieur : l'addition entière se règle « acompte », jamais plus que l'addition ;
 *   - une réservation ne se déduit qu'une fois sur cette caisse, un partage déjà ouvert est refusé ;
 *   - la journée compte l'acompte à part : ni espèces (le tiroir) ni carte (_rules-day-report.js).
 *   node tools/booking-deposit-till-test.mjs */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { ledgerFigures } from '../functions/api/_rules-day-report.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SRC = fs.readFileSync(path.join(ROOT, 'assets/caisse-reservations.js'), 'utf8');
let n = 0; const ok = (c, m) => { n++; assert.ok(c, m); };
const tick = () => new Promise((r) => setTimeout(r, 0));

function till({ dueMad, depositCents, splitOpen = false, seated = 'bk1', inFlight = false, slow = false }) {
  const log = { tenders: [], parts: [], toasts: [], saved: 0, locked: 0 };
  const store = { 'kiwiTillResaTables:resto-x': JSON.stringify(seated ? { 7: { id: seated, at: Date.now() } } : {}) };
  const booking = { id: 'bk1', startAt: Date.now(), status: 'checked_in', partySize: 4, customer: { name: 'Salma' },
    deposit: { amountCents: depositCents, method: 'cash' } };
  const el = () => ({ classList: { remove() {}, add() {} }, setAttribute() {}, appendChild() {}, insertBefore() {}, remove() {}, querySelector: () => null, innerHTML: '', parentNode: null });
  const ctx = {
    console, clearTimeout, setInterval: () => 0,
    // Unref'd: the bill watcher retries for 10 s when the page has no #rp-items; that must not hold the suite open.
    setTimeout: (fn, ms, ...a) => { const t = setTimeout(fn, ms, ...a); t.unref?.(); return t; }, requestAnimationFrame: () => 0, JSON, Math, Date, Promise, Object, String, Number, Array,
    MutationObserver: class { observe() {} },
    localStorage: { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); } },
    document: { readyState: 'complete', addEventListener() {}, getElementById: () => null, querySelector: () => null, querySelectorAll: () => [], createElement: el, head: { appendChild() {} }, body: {} },
    fetch: async () => ({ ok: false, json: async () => ({}) }),
    /* the till's shared lexical state, as caisse-app.js and its parts declare it */
    selectedId: '7', tables: {}, tenderInFlight: inFlight, splitPayCallback: null, cashAmountOverride: null,
    splitState: { flow: null },
    currentTotal: () => dueMad,
    tillKitSplitStarted: () => splitOpen,
    resetPayTip() {},
    lastSaleEntry: () => ({ id: 'sale-whole' }),
    openSplitModal(t) { log.opened = t; ctx.splitState.total = dueMad; },
    launchSplitFlow() {
      const dep = Math.round(+ctx.splitState.amountParts[0] * 100), rest = Math.round(dueMad * 100) - dep;
      log.mode = ctx.splitState.splitMode;
      ctx.splitState.flow = { parts: [{ base: dep / 100, amount: dep / 100, label: 'Part' }, { base: rest / 100, amount: rest / 100, label: 'Part' }], paidCount: 0 };
    },
    markSplitPartPaid(i, method) { const p = ctx.splitState.flow.parts[i]; p.paid = true; p.payMethod = method; p.saleId = 'sale-part-' + i; log.parts.push({ i, method, base: p.base }); return { id: p.saleId }; },
    async finalizeTender(method) {
      log.tenders.push({ method, override: ctx.cashAmountOverride });
      if (slow) await new Promise((r) => setTimeout(r, 20));
      if (ctx.splitPayCallback) { const cb = ctx.splitPayCallback; ctx.splitPayCallback = null; cb(); return 'split'; }
      return 'whole';
    },
    saveSplitFlow() { log.saved++; },
    tillKitLockedSplit() { log.locked++; return true; },
  };
  ctx.window = { KiwiCaisseToast: (m, d, k) => log.toasts.push({ m, k }), KiwiCloudDoc: { currentSlug: () => 'resto-x', attach: (o) => { ctx.window.__w = o.write; return { bind() {} }; } }, addEventListener() {} };
  vm.createContext(ctx);
  vm.runInContext(SRC, ctx, { filename: 'caisse-reservations.js' });
  ctx.window.__w({ v: 1, settings: {}, services: [], resources: [], blocked: [], bookings: [booking] });
  return { api: ctx.window.KiwiTillReservations, log, ctx, store };
}

/* 1 · acompte partiel : une part « acompte » payée, le reste devient la part suivante */
{
  const w = till({ dueMad: 650, depositCents: 20000 });
  w.api.applyDeposit('bk1'); await tick(); await tick();
  ok(w.log.mode === 'montant' && w.log.opened === '7', 'a partial deposit opens the shipped split by amount on this table');
  ok(w.log.parts.length === 1 && w.log.parts[0].method === 'acompte' && w.log.parts[0].base === 200, 'share 1 is the 200 MAD deposit, paid « acompte »');
  ok(w.log.tenders.length === 1 && w.log.tenders[0].method === 'acompte' && w.log.tenders[0].override === 200, 'it goes through finalizeTender (kitchen sent first) for exactly the deposit');
  ok(w.ctx.splitState.flow.parts[1].paid !== true && w.ctx.splitState.flow.parts[1].base === 450, 'the 450 MAD rest stays to take');
  ok(w.log.saved === 1 && w.log.locked === 1 && w.ctx.cashAmountOverride === null, 'the split is saved, the kit shows the rest, the override is cleared');
  ok(/déduit · reste à encaisser 450 MAD/.test(w.log.toasts.at(-1).m), 'the cashier is told what is left');
  w.api.applyDeposit('bk1'); await tick();
  ok(w.log.parts.length === 1 && w.log.tenders.length === 1, 'the same booking is never deducted twice');
  ok(/"bk1":\{"at":\d+,"sale":"sale-part-0","cents":20000\}/.test(w.store['kiwiTillResaDeposits:resto-x']), 'the deduction is kept per store, with its sale');
}
/* 2 · acompte qui couvre l'addition : réglée entière « acompte », jamais plus */
{
  const w = till({ dueMad: 150, depositCents: 20000 });
  w.api.applyDeposit('bk1'); await tick(); await tick();
  ok(w.log.tenders.length === 1 && w.log.tenders[0].method === 'acompte' && !w.log.parts.length, 'a deposit covering the bill settles it whole, no split');
  ok(/"cents":15000/.test(w.store['kiwiTillResaDeposits:resto-x']), 'only the bill is used, never more than the bill');
}
/* 3 · refus */
{
  const w = till({ dueMad: 650, depositCents: 20000, splitOpen: true });
  w.api.applyDeposit('bk1'); await tick();
  ok(!w.log.tenders.length && /partage est déjà en cours/.test(w.log.toasts.at(-1).m), 'an open split is refused with the reason');
  const none = till({ dueMad: 650, depositCents: 0 });
  none.api.applyDeposit('bk1'); await tick();
  ok(!none.log.tenders.length, 'no received deposit, nothing happens');
  const other = till({ dueMad: 650, depositCents: 20000, seated: 'bk-other' });
  other.api.applyDeposit('bk1'); await tick();
  ok(!other.log.tenders.length, 'a booking not seated at the open bill is never deducted from it');
  const busy = till({ dueMad: 650, depositCents: 20000, inFlight: true });
  busy.api.applyDeposit('bk1'); await tick();
  ok(!busy.log.tenders.length && /partage est déjà en cours|en cours/.test(busy.log.toasts.at(-1).m), 'a payment already in flight refuses the deduction');
  const twice = till({ dueMad: 150, depositCents: 20000, slow: true });
  twice.api.applyDeposit('bk1'); twice.api.applyDeposit('bk1');
  await new Promise((r) => setTimeout(r, 40));
  ok(twice.log.tenders.length === 1, 'two taps before the first tender settles deduct once');
}
/* 4 · la journée : ni espèces ni carte */
{
  const j = [{ amount: 200, method: 'acompte', time: new Date() }, { amount: 450, method: 'cash', time: new Date() }];
  const f = ledgerFigures(j, [], null);
  ok(f.revenue === 650 && f.cash === 450 && f.card === 0, 'the day counts the deposit in revenue, never in cash or card');
  const src = fs.readFileSync(path.join(ROOT, 'assets/caisse/split-tender.js'), 'utf8');
  ok(/method === 'acompte' \? 'acompte' : 'cash'/.test(src), 'a share paid « acompte » is recorded as such, never as cash');
}
console.log(`✓ booking-deposit-till · ${n} checks`);
