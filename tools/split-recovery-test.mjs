#!/usr/bin/env node
import caisseTestSource from './caisse-test-source.cjs';
/* Browse, 28 Nov 2026: Table 16 split in six, five shares paid, then the saved
 * split went missing. The till restarted from the whole bill, refused every new
 * split (« Répartition différente du solde ») and then refused to move the table
 * the server had already moved (bill-below-payments). The table's own payment
 * record still held the shares paid and the split layout; this runs the shipped
 * functions against that exact state. */
import fs from 'node:fs';
import vm from 'node:vm';

const source = caisseTestSource(fs.readFileSync(new URL('../kiwi-caisse.html', import.meta.url), 'utf8'));
const section = (start, end) => {
  const at = source.indexOf(start);
  if (at < 0) throw new Error('Missing till function: ' + start);
  const stop = source.indexOf(end, at + start.length);
  if (stop < 0) throw new Error('Missing till boundary: ' + end);
  return source.slice(at, stop);
};
const settlementBody = fs.readFileSync(new URL('../assets/caisse/table-settlement.js', import.meta.url), 'utf8');
const createTableSettlement = new Function(settlementBody.slice(0, settlementBody.indexOf('function tableSettlement()'))
  + '\nreturn createTableSettlement;')();

let passed = 0, failed = 0;
function check(ok, description) {
  if (ok) { passed++; console.log('  ✓ ' + description); }
  else { failed++; console.error('FAIL ' + description); }
}

const CUTS = [3800, 3800, 4000, 2800, 2800, 2800];
const PAID = [0, 2, 3, 4, 5];   /* share 2 (index 1) never went through */
function browseTill(readBill = null) {
  const tables = { '16': { status: 'ka-yaklo', covers: 6 }, '1': { status: 'khawya', covers: 0 } };
  const lineOwner = { replaceTable() {}, removeTable() {} };
  const settlement = createTableSettlement(tables, {}, readBill, lineOwner);
  settlement.open('16', { id: 'visit-open', totalCents: 20000, session: 'tsx-A' });
  settlement.allocateSplit('16', { id: 'split-x', parts: CUTS });
  const journal = PAID.map(i => ({ id: 'sale-' + i, amount: CUTS[i] / 100, tip: 0, method: 'cash', table: '16',
    session: 'tsx-A', split: { index: i, count: CUTS.length, flowId: 'split-x' } }));
  PAID.forEach(i => settlement.addPayment('16', { id: 'sale-' + i, amountCents: CUTS[i], method: 'cash' }));
  return { tables, settlement, journal };
}
function heldSales(till, visit = 'tsx-A') {
  let persists = 0;
  const context = vm.createContext({
    tables: till.tables, tableSplits: new Map(), journal: till.journal,
    phoneSessionOf: () => visit,
    splitPaidCount: saved => saved.parts.filter(part => part && part.paid === true).length,
    persistShift() { persists++; },
    money: n => Math.round(Number(n) * 100) / 100,
    generateOrder: () => [{ name: 'Tajine', qty: 1, total: 200 }],
    settledOrderLabel: id => 'Table ' + id + ' #239',
    String, Array, Number, Math, Set,
  });
  vm.runInContext(section('    /* Les paiements encore valables', '    function splitRemainingTotal(saved) {'), context);
  return { context, persists: () => persists };
}

{
  const till = browseTill();
  const { context, persists } = heldSales(till);
  const saved = context.liveTableSplit('16');
  check(!!saved && saved.parts.length === 6, 'a lost split is rebuilt from the table payment record (6 shares)');
  check(saved && saved.parts.filter(p => p.paid).length === 5 && saved.parts[1].paid === false,
    'the five paid shares stay paid, share 2 is the one still due');
  check(saved && saved.parts[1].base === 38 && saved.total === 200, 'share 2 asks for 38 MAD of a 200 MAD bill');
  check(saved && saved.parts.filter(p => p.paid).every(p => /^sale-\d$/.test(p.saleId)), 'each paid share keeps its sale');
  check(saved && saved.id === 'split-x' && context.tableSplits.has('16') && persists() === 1, 'the rebuilt split is saved for the next reload');
  check(context.tableHasOpenSplit('16') === true, 'the whole-bill « Encaisser » stays blocked while share 2 is due');
}

{
  const till = browseTill();
  const { context } = heldSales(till, 'tsx-renamed');
  const first = heldSales(till).context.liveTableSplit('16');
  context.tableSplits.set('16', first);
  check(context.liveTableSplit('16') === first, 'a renamed visit keeps a split whose paid shares are on this bill');
}

{
  const till = browseTill();
  const renamed = heldSales(till, 'tsx-renamed').context;
  check(renamed.liveTableSplit('16')?.id === 'split-x', 'a lost split comes back when only the phone visit was renamed');
  till.settlement.project('16', { timerSession: 'tsx-next-party' });
  const { context } = heldSales(till, 'tsx-next-party');
  context.tableSplits.set('16', { session: 'old-visit', parts: [{ paid: true }, { paid: false }] });
  check(context.liveTableSplit('16') === null && !context.tableSplits.has('16'),
    "another party's split is dropped and its shares are not handed to the next party");
}

{
  const tables = { '3': { status: 'ka-yaklo', covers: 2 } };
  const settlement = createTableSettlement(tables, {}, null, null);
  settlement.open('3', { id: 'v3', totalCents: 10000, session: 'tsx-C' });
  const { context } = heldSales({ tables, journal: [] }, 'tsx-C');
  check(context.liveTableSplit('3') === null, 'a table with no split and no payment stays without a split');
}

{
  /* The server moved Table 16 to Table 1, then the bill re-read for the move
     came back below what was already paid. */
  const till = browseTill(id => (id === '16' ? { totalCents: 5000, lines: [], payments: [] } : null));
  let error = null;
  try { till.settlement.transfer('16', '1', { id: 'move-16-1' }); } catch (err) { error = err; }
  check(!error, 'moving a part-paid table no longer throws bill-below-payments' + (error ? ' (' + error.message + ')' : ''));
  check(!error && till.settlement.balance('1') === 3800, 'table 1 still owes exactly share 2 (38 MAD) after the move');
  check(!error && till.settlement.snapshot('1').settlement.entries.length === 5, 'the five payments move with the bill');
}

{
  const launch = section('    function launchSplitFlow() {', '    function renderSplitFlow');
  check(/try \{\s*tableSettlement\(\)\.bill\(splitState\.tableId[\s\S]*?allocateSplit[\s\S]*?\} catch \(err\) \{[\s\S]*?splitState\.flow = null;[\s\S]*?toast\(/.test(launch),
    'a refused split tells the cashier instead of leaving a dead button');
}

console.log(`split recovery: ${passed} passed, ${failed} failed`);
if (failed) process.exitCode = 1;
