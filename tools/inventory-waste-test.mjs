#!/usr/bin/env node
import stockTestSource from './stock-test-source.cjs';
import caisseTestSource from './caisse-test-source.cjs';
/* ═══════════════════════════════════════════════════════════════════════════
 * Kiwi · Inventory Waste Management Test (tools/inventory-waste-test.mjs)
 * ---------------------------------------------------------------------------
 * Verifies waste recording from caisse, cashier actor attribution, reason
 * mappings to ledger reasons, FIFO cost freezing, append-only reversals,
 * and UI integrity across caisse and dashboard.
 * ═══════════════════════════════════════════════════════════════════════════ */
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

let passed = 0;
const failures = [];
function ok(cond, msg) {
  if (cond) { passed++; console.log(`  ✓ ${msg}`); }
  else { failures.push(msg); console.log(`  ✗ ${msg}`); }
}

console.log("■ Gestion des pertes de stock (tools/inventory-waste-test.mjs)");

const caisseSrc = caisseTestSource(fs.readFileSync(path.join(ROOT, 'kiwi-caisse.html'), 'utf8'));
const stockSyncSrc = fs.readFileSync(path.join(ROOT, 'assets/caisse-stock-sync.js'), 'utf8');
const stockDashSrc = stockTestSource(ROOT);
const ledgerSrc = fs.readFileSync(path.join(ROOT, 'assets/inventory-ledger.js'), 'utf8');

// ── 2. Ledger and Waste Reason Engine ───────────────────────────────────────
const fakeStorage = new Map();
const windowMock = {
  localStorage: {
    getItem: (k) => fakeStorage.get(k) || null,
    setItem: (k, v) => fakeStorage.set(k, String(v)),
    removeItem: (k) => fakeStorage.delete(k),
  },
  KiwiEnv: { isReal: () => true },
  KiwiCloudDoc: { currentSlug: () => 'test-waste-venue' },
  addEventListener: () => {},
};

const ledgerFn = new Function('window', 'localStorage', ledgerSrc);
ledgerFn(windowMock, windowMock.localStorage);
const KiwiInventory = windowMock.KiwiInventory;

ok(typeof KiwiInventory?.add === 'function', 'KiwiInventory.add is initialized');
ok(typeof KiwiInventory?.reverse === 'function', 'KiwiInventory.reverse is initialized');

// Record test movements: Opening stock
KiwiInventory.ensureOpening('tomates-fraiches', 20, { unitCost: 12.5 });
ok(KiwiInventory.balance('tomates-fraiches') === 20, 'opening balance is 20 kg');

// Test waste movement with cashier attribution
const cashier = { id: 'usr-karim', name: 'Karim B.', role: 'Caissier' };
const wasteMov = KiwiInventory.add({
  itemId: 'tomates-fraiches',
  qty: -2.5,
  reason: 'loss',
  refType: 'waste',
  refId: 'waste-t001',
  note: 'Tomates écrasées en caisse',
  unitCost: 12.5,
  actor: cashier.name,
  meta: { wasteReason: 'casse', actorId: cashier.id },
  occurredTs: Date.now()
});

ok(wasteMov && wasteMov.qty === -2.5, 'negative waste movement written');
ok(wasteMov.actor === 'Karim B.', 'movement preserves cashier actor name');
ok(wasteMov.meta && wasteMov.meta.actorId === 'usr-karim', 'movement meta preserves actorId');
ok(wasteMov.meta && wasteMov.meta.wasteReason === 'casse', 'movement meta preserves fine-grained reason');
ok(KiwiInventory.balance('tomates-fraiches') === 17.5, 'balance decremented to 17.5 kg');

// Test append-only reversal
const revMov = KiwiInventory.reverse(wasteMov, 'manual', 'Annulation perte waste-t001');
ok(revMov && revMov.qty === 2.5, 'reversal movement is positive');
ok(revMov.reversalOf === wasteMov.id, 'reversal points to original waste movement ID');
ok(revMov.reason === 'manual', 'reversal reason is manual');
ok(KiwiInventory.balance('tomates-fraiches') === 20, 'balance restored to 20 kg after reversal');

// ── 1. Caisse Stock Sync Adapter: the shipped move() writes who did it ─────
/* assets/caisse-stock-sync.js runs against the ledger above: the cashier comes
 * from the actor given, then meta, then the open shift; an operation id makes a
 * replay return the first movement and a different replay refuse. */
{
  const stockWin = {
    KiwiInventory, currentCashier: { id: 'usr-shift', name: 'Salma' }, addEventListener() {},
    KiwiCloudDoc: { currentSlug: () => 'test-waste-venue', attach: () => ({ bind: () => Promise.resolve(false), pull: () => Promise.resolve(false) }) },
  };
  const doc = { readyState: 'complete', addEventListener() {} };
  new Function('window', 'localStorage', 'document', stockSyncSrc)(stockWin, windowMock.localStorage, doc);
  const S = stockWin.KiwiCaisseStock;
  const byObj = S.move('tomates-fraiches', -1, 'loss', 'w-1', 12.5, { wasteReason: 'casse' }, { id: 'usr-karim', name: ' Karim B. ' });
  ok(byObj && byObj.actor === 'Karim B.' && byObj.meta.actorId === 'usr-karim' && byObj.meta.wasteReason === 'casse',
    'move() takes the cashier name and id from the actor object');
  const byStr = S.move('tomates-fraiches', -1, 'loss', 'w-2', 12.5, null, 'Nadia');
  ok(byStr && byStr.actor === 'Nadia' && byStr.meta.actorId === 'usr-shift', 'a name alone keeps the open shift as actorId');
  const byMeta = S.move('tomates-fraiches', -1, 'loss', 'w-3', 12.5, { actorName: 'Youssef', actorId: 'usr-y' });
  ok(byMeta && byMeta.actor === 'Youssef' && byMeta.meta.actorId === 'usr-y', 'move() reads meta.actorName when no actor is given');
  const byShift = S.move('tomates-fraiches', -1, 'loss', 'w-4', 12.5);
  ok(byShift && byShift.actor === 'Salma' && byShift.meta.actorId === 'usr-shift', 'with nothing given, the open shift signs the movement');
  ok(KiwiInventory.balance('tomates-fraiches') === 16, 'four 1 kg losses leave 16 kg');
  const op = { operationId: 'waste-op-1', wasteReason: 'perime' };
  const first = S.move('tomates-fraiches', -2, 'loss', 'w-5', 12.5, op, 'Karim B.');
  const replay = S.move('tomates-fraiches', -2, 'loss', 'w-5', 12.5, op, 'Karim B.');
  ok(first && replay && replay.id === first.id && KiwiInventory.balance('tomates-fraiches') === 14, 'a replayed operation is written once');
  ok(S.move('tomates-fraiches', -3, 'loss', 'w-5', 12.5, op, 'Karim B.') === null && KiwiInventory.balance('tomates-fraiches') === 14,
    'the same operation id with another quantity is refused');
  ok(S.move('tomates-fraiches', -1, 'loss', 'w-6', 12.5, { operationId: 'bad id!' }) === null, 'a malformed operation id writes nothing');
  ok(S.move('tomates-fraiches', 0, 'loss', 'w-7') === null, 'a zero quantity writes nothing');
}

// ── 3. Caisse UI Source Inspection ──────────────────────────────────────────
ok(/data-sk-newwaste|sk-new-waste-btn/.test(caisseSrc), 'caisse has primary button to declare waste on Vue d\'ensemble');
ok(/data-sk-waste=/.test(caisseSrc), 'caisse has row action button to declare waste on article rows');
ok(/openWasteModal/.test(caisseSrc), 'caisse implements openWasteModal function');
ok(/meta\.wasteReason|wasteReason:/.test(caisseSrc), 'caisse stores fine-grained waste reason in meta');
ok(/currentCashier/.test(caisseSrc) && /sk-commit-waste|commitWaste/.test(caisseSrc), 'caisse binds currentCashier to waste movements');
ok(/Derni[eè]res pertes/.test(caisseSrc), 'caisse renders Dernières pertes section in Vue d\'ensemble');

// ── 4. Dashboard UI Source Inspection ───────────────────────────────────────
ok(/Journal des pertes|tabWaste|stWasteSection|stock-waste/.test(stockDashSrc), 'dashboard stock.js includes Journal des pertes view');
ok(/data-stock-export-waste-csv|exportWasteCsv|downloadWasteCsv/.test(stockDashSrc), 'dashboard supports CSV export for waste history');
ok(/Annuler cette perte|stock-cancel-waste|stock-reverse-waste/.test(stockDashSrc), 'dashboard includes owner-only reversal action for waste movements');
ok(/KiwiInventory\.reverse/.test(fs.readFileSync(path.join(ROOT, 'assets/stock/loss-form.js'), 'utf8')), 'dashboard reversal uses KiwiInventory.reverse append-only path');

if (failures.length) {
  console.log(`\n✗ ${failures.length} failure(s)`);
  process.exit(1);
} else {
  console.log(`\n✓ ${passed} controls green`);
  process.exit(0);
}
