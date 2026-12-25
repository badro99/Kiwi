#!/usr/bin/env node
/* Données perdues, mélangées ou rendues deux fois : la relecture du 20 décembre 2026.
 *
 *   node tools/till-data-guards-test.mjs
 *   KIWI_GUARD_SRC=/chemin/d'un/ancien/arbre node tools/till-data-guards-test.mjs   (doit échouer)
 *
 * Chaque cas fait tourner la fonction livrée, extraite telle quelle :
 *   · le registre de stock n'écrit jamais la boutique A sous la clé de la B ;
 *   · la carte reprise du serveur garde ses modèles de formule, la fusion garde les offres,
 *     deux catalogues dont une ligne se répète fusionnent sans lever ;
 *   · une livraison annulée ne rend que ce que sa confirmation avait sorti ;
 *   · le journal du jour survit à un stockage plein, et la caisse le dit sinon ;
 *   · l'avoir d'une caisse appairée va chez son commerce ;
 *   · la part payée sur un autre appareil n'est pas une remise ; la marque « autre caisse » survit ;
 *   · le verrou de table porte la personne et l'appareil ; une table attribuée depuis la file part propre ;
 *   · un mouvement de caisse est écrit tout de suite ; le battement des 5 s respecte les pauses de reprise ;
 *   · l'ICE d'un client ne reste pas sur la facture du suivant ; un échange payé n'est plus refusé. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { shippedFunction } from './shipped-function.mjs';

const ROOT = process.env.KIWI_GUARD_SRC || path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
const load = (f) => import(pathToFileURL(path.join(ROOT, f)).href);
const same = (a, b, m) => assert.deepEqual(JSON.parse(JSON.stringify(a ?? null)), b, m);
let passed = 0; const failed = [];
async function test(name, fn) {
  try { await fn(); passed++; console.log('  ✓ ' + name); }
  catch (e) { failed.push(name); console.log('  ✗ ' + name + ' · ' + String(e.message).split('\n')[0]); }
}
function memory(entries = [], limit = Infinity) {
  const m = new Map(entries);
  return { m, getItem: (k) => (m.has(k) ? m.get(k) : null), removeItem: (k) => m.delete(k),
    setItem: (k, v) => { if (String(v).length > limit) throw new Error('QuotaExceededError'); m.set(k, String(v)); } };
}

/* ── registre de stock ──────────────────────────────────────────────── */
const LEDGER = read('assets/inventory-ledger.js');
function ledger(onFetch) {
  const shop = { slug: 'shop-a' };
  const doc = (id) => JSON.stringify({ cursor: 5, base: {}, rows: [{ id: 'mv-' + id, itemId: 'it-' + id, qty: 3, reason: 'receipt', cursor: 5 }], queued: [], opened: [] });
  const store = memory([['kiwi:inventoryLedger:v1:shop-a', doc('a')], ['kiwi:inventoryLedger:v1:shop-b', doc('b')]]);
  const window = { localStorage: store, KiwiEnv: { isReal: () => true }, KiwiCloudDoc: { currentSlug: () => shop.slug }, addEventListener() {} };
  window.window = window;
  vm.runInContext(LEDGER, vm.createContext({ window, localStorage: store, navigator: { onLine: true }, crypto: globalThis.crypto, AbortController,
    console, Date, Math, JSON, Map, Set, Promise, Array, encodeURIComponent, setTimeout() { return 0; }, setInterval() { return 0; }, clearTimeout() {},
    fetch: async (url, init) => onFetch(shop, String(url), init) }));
  return { I: window.KiwiInventory, shop, store };
}
const answer = (body) => ({ ok: true, status: 200, json: async () => body });
await test('stock ledger: switching shop during a sync never writes shop A under shop B', async () => {
  const t = ledger((shop) => { shop.slug = 'shop-b'; return answer({ movements: [], cursor: 5, next: 0 }); });
  const before = t.store.m.get('kiwi:inventoryLedger:v1:shop-b');
  await t.I.sync();
  assert.equal(t.store.m.get('kiwi:inventoryLedger:v1:shop-b'), before);
});
await test('stock ledger: a normal sync still records what the server sent', async () => {
  const t = ledger(() => answer({ movements: [{ id: 'mv-new', itemId: 'it-a', qty: 2, reason: 'receipt', cursor: 6 }], cursor: 6, next: 0 }));
  assert.equal(await t.I.sync(), true);
  assert.ok(t.store.m.get('kiwi:inventoryLedger:v1:shop-a').includes('mv-new'));
});

/* ── carte et catalogue ─────────────────────────────────────────────── */
await test('menu: a menu taken from the server keeps its set-menu templates', () => {
  let saved = null;
  const adopt = shippedFunction(read('assets/menu-catalog/state.js'), 'adoptServerMenu',
    { healSeq: (d) => d, applyingServer: {}, store: { set: (d) => { saved = d; } }, Array, Object, String });
  adopt({ cats: [], items: [], formulaTemplates: [{ id: 'f1', name: 'Midi' }], deals: [{ id: 'd1' }] }, 'v');
  same(saved.formulaTemplates, [{ id: 'f1', name: 'Midi' }]);
});
await test('menu: two devices each adding a deal keep both', async () => {
  const { mergeMenu } = await load('functions/api/_rules-menu-merge.js');
  const base = { cats: [], items: [], deals: [{ id: 'd1', price: 10 }] };
  const out = mergeMenu(base, { ...base, deals: [...base.deals, { id: 'mine', price: 20 }] }, { ...base, deals: [...base.deals, { id: 'theirs', price: 30 }] });
  same(out.value.deals.map((d) => d.id).sort(), ['d1', 'mine', 'theirs']);
});
await test('catalogue: a repeated row merges instead of throwing', async () => {
  const rules = await load('functions/api/_rules-catalog.js');
  const cat = (name, u) => ({ id: 'c1', name, updatedAt: u });
  const doc = (k, rows) => ({ categories: [], products: [], variants: [], moves: [], [k]: rows });
  /* Cette caisse ne connaît pas la ligne, le serveur la porte deux fois. */
  for (const k of ['categories', 'products', 'variants']) {
    const there = doc(k, [cat('A', 1), cat('B', 2)].map((r) => ({ ...r, productId: 'p1', size: 'S' })));
    if (k === 'variants') there.products = [{ id: 'p1', name: 'P' }];
    assert.equal(rules.mergeDocs(doc(k, []), there, 5).doc[k].length, 1, k);
  }
});

/* ── caisse boutique ────────────────────────────────────────────────── */
const BOUTIQUE = read('assets/pos-boutique.js');
await test('boutique: a cancelled delivery gives back only what its confirmation took', () => {
  const at = BOUTIQUE.includes('  function takenByDelivery(') ? BOUTIQUE.indexOf('  function takenByDelivery(') : BOUTIQUE.indexOf('  function reconcileVoids(');
  const from = BOUTIQUE.indexOf('  function reconcileVoids(');
  const body = BOUTIQUE.slice(at, BOUTIQUE.indexOf('\n  }\n', from) + 4);
  const refs = (list) => (list && list.length ? (id) => list.includes(id) : null);
  const run = (moves) => {
    const given = []; const line = (size) => ({ pid: 'p', size, color: 'noir', qty: 2 });
    const SALES = [{ id: 'T-1', syncId: 'sale-1', stockHeld: true, lines: [line('S'), line('M')] }, { id: 'T-2', lines: [line('L')] }];
    const window = { KiwiPosSale: { refMatcher: refs },
      KiwiBoutiqueCatalog: { deliveryMoves: (tag) => moves.filter((m) => m.id.startsWith(tag)) } };
    const fn = vm.runInNewContext('(function (IS_DEMO, pvReal, window, SALES, persistStock, lineAvailableQty, persistDay, root, rebuildCatalog, pruneTicket, refreshOps, $, headSubVente) {'
      + body + '\nreturn reconcileVoids; })', {})(false, () => true, window, SALES, (p, size, c, d) => given.push([size, d]),
      (ln) => ln.qty, () => {}, null, () => {}, () => {}, () => {}, () => null, () => '');
    return { given, fn };
  };
  let r = run([]); r.fn(['T-1', 'T-2']);
  same(r.given, [['L', 2]], 'never confirmed: nothing was taken, nothing comes back; an ordinary sale still gives back');
  r.fn([], true); same(r.given, [['L', 2], ['L', -2]], 'put back in the books: the delivery takes nothing either');
  r = run([{ id: 'dlv-sale-1-0-v9', n: 1 }, { id: 'dlv-sale-1-1-v9', n: 2 }, { id: 'dlv-sale-10-0-v9', n: 5 }]); r.fn(['T-1']);
  same(r.given, [['S', 1], ['M', 2]], 'confirmed: exactly the pieces it took, another sale never counted');
  r.fn([], true); same(r.given.slice(2), [['S', -1], ['M', -2]]);
});
await test('boutique: stockHeld is set before the day journal is written', () => {
  const at = BOUTIQUE.indexOf('        SALES.unshift(sale);');
  const held = BOUTIQUE.indexOf('sale.stockHeld = zHoldsStock', at), saved = BOUTIQUE.indexOf('persistDay();', at);
  assert.ok(held > at && held < saved);
});
function holdKit(store, later = []) {
  const window = { dispatchEvent() {} };
  vm.runInNewContext(read('assets/retail-sale-hold.js'), { window, localStorage: store, Date, Object, JSON, Math, Array, Promise, CustomEvent: class {}, setTimeout: (fn) => { later.push(fn); return 0; }, clearTimeout() {} });
  return window.KiwiRetailSaleHold;
}
await test('shop day journal: full storage drops old receipt copies, never a sale', () => {
  const sales = Array.from({ length: 100 }, (_, i) => ({ id: 'T-' + i, total: i, rc: 'x'.repeat(200) }));
  const store = memory([], 12000); let told = 0;
  assert.equal(holdKit(store).saveDay('day', { v: 1, m: 'shop' }, sales, () => told++), true);
  const kept = JSON.parse(store.m.get('day'));
  assert.equal(kept.s.length, 100); assert.equal(kept.m, 'shop'); assert.equal(told, 0);
  assert.ok(kept.s[0].rc && !kept.s[99].rc, 'the newest keep their receipt');
  assert.ok(sales[99].rc, 'the live sale is untouched');
});
await test('shop day journal: nothing fits, the till says so once', async () => {
  let told = 0; const later = [], kit = holdKit(memory([], 10), later);
  const save = () => kit.saveDay('day', { v: 1 }, [{ id: 'T-1' }], () => told++);
  assert.equal(save(), false); save(); later.forEach((fn) => fn());
  assert.equal(told, 1);
});
await test('both shop tills save their day through it', () => {
  for (const f of ['assets/pos-boutique.js', 'assets/pos-maison.js']) {
    const calls = []; const SALES = [{ id: 'T-1', at: 1 }];
    const persist = shippedFunction(read(f), 'persistDay', { IS_DEMO: false, DAY_KEY: 'k', merchantSlug: () => 'shop', SALES, withinRetention: () => true,
      toast() {}, globalThis: {}, localStorage: memory(), JSON, window: { KiwiRetailSaleHold: { saveDay: (...a) => { calls.push(a); return true; } } } });
    assert.equal(persist(), true); assert.equal(calls.length, 1, f); same(calls[0].slice(0, 3), ['k', { v: 1, m: 'shop' }, SALES]);
  }
});
await test('boutique: an exchange already paid is recorded even when the piece is gone', () => {
  /* Le vrai `apply` des deux échanges, jusqu'au moment où l'échange est acquis. */
  for (const f of ['assets/pos-boutique/checkout.js', 'assets/pos-boutique/exch-combined.js']) {
    const code = read(f), at = code.indexOf('const apply = (reserved'), end = code.indexOf('applied = true;', at);
    const run = (paid) => {
      const sold = [], issues = [], told = [], piece = { pid: 'p', size: 'S', color: 'noir' };
      const apply = vm.runInNewContext('let applied = false; ' + code.slice(at, end) + 'return true; }; apply', {
        persistStock: (...a) => { sold.push(a); return false; }, showStockIssue: (i) => issues.push(i), toast: (m) => told.push(m), tr: (s) => s,
        variantStock: () => 0, picks: [piece], P: { p: { name: 'Robe' } }, newP: { name: 'Robe' }, newPid: 'p', newSize: 'S', newColor: 'noir', moveRef: 'T-1' });
      return { done: apply(false, paid), oversell: sold[0][6], issues: issues.length, told: told.length };
    };
    same(run(true), { done: true, oversell: true, issues: 0, told: 1 }, f + ': paid, the exchange goes through and the cashier is told');
    same(run(false), { done: false, oversell: false, issues: 1, told: 0 }, f + ': nothing paid, the missing piece still stops it');
  }
});
await test('store credit: a paired till uses its own shop, not the last one opened here', () => {
  const src = read('assets/clients-book/credit.js');
  const of = (entries) => shippedFunction(src, 'creditMerchant', { window: {}, localStorage: memory([['kiwiLiveMerchant', 'other-shop'], ...entries]), String, JSON })();
  const venue = ['kiwiPairedVenue', JSON.stringify({ merchant: 'my-shop', venueId: 'v1' })];
  assert.equal(of([['kiwiPaired', '1'], venue]), 'my-shop');
  assert.equal(of([venue]), 'other-shop', 'not paired: unchanged');
  assert.equal(of([['kiwiPaired', '1']]), 'other-shop', 'no paired shop known: unchanged');
});

/* ── caisse restaurant ──────────────────────────────────────────────── */
await test('restaurant: what another device collected is not a discount', () => {
  const src = read('assets/caisse-accounting/discounts.js');
  const run = (amount, elsewhere) => shippedFunction(src, 'activeSaleDiscount', { selectedId: 'T1', mode: 'table', vrapDiscount: null,
    tables: { T1: { discount: { kind: 'pct', value: 10 } } }, money: (n) => Math.round(n * 100) / 100, minor: (n) => Math.round(n * 100),
    discountReasonCode: () => 'other', currentCashier: { id: 'c' }, visitPaidElsewhere: () => elsewhere, Number, Math, String, Array })(amount, [{ total: 200 }]);
  const alone = run(180, 0); assert.equal(alone.grossAmountCents, 20000); assert.equal(alone.discountAmountCents, 2000);
  const split = run(80, 10000); assert.equal(split.grossAmountCents, 10000); assert.equal(split.discountAmountCents, 2000);
  assert.equal(run(100, 10000), null, 'the whole rest paid: no discount at all');
});
await test('restaurant: « other till », the sale’s client (its WhatsApp receipt) and its platform (« Glovo ») survive a reload', () => {
  const revive = shippedFunction(read('assets/caisse/offline.js'), 'reviveJournalEntry', { Date, Array, String, Number, Math, money: (n) => n, JSON, Object });
  const row = { id: 's', time: 1, label: 'T1', amount: 10, method: 'cash', ref: '1' };
  const kept = { otherTill: true, clientId: 'c1', delivery: { id: 'glovo', ref: 'A1' } };
  const back = (sale) => { const e = revive(sale); return JSON.stringify(Object.fromEntries(Object.keys(kept).filter((k) => k in e).map((k) => [k, e[k]]))); };
  assert.equal(back({ ...row, ...kept }), JSON.stringify(kept));
  assert.equal(back(row), '{}');
});
await test('restaurant: a table lock names the person and this device', () => {
  const src = read('assets/caisse-floor/bill-panel.js') + read('assets/caisse/two-tills.js'); const sent = [];
  const env = { currentCashier: { name: 'Salma' }, localStorage: memory([['kiwi:caisse:terminal-id:v1', 'term-1']]), window: {}, String, JSON,
    currentMerchantSlug: () => 'shop', storeIsReal: () => true, fetch: (u, o) => { sent.push(JSON.parse(o.body).lock); return Promise.resolve(); } };
  if (src.includes('function tableLockSelf(')) env.tableLockSelf = shippedFunction(src, 'tableLockSelf', env);
  shippedFunction(src, 'setCaisseTableLock', env)('T1', 'acquire');
  assert.equal(sent[0].actor, 'Salma'); assert.equal(sent[0].actorId, 'till:term-1');
  assert.ok(!/\bcashierName\b/.test(src.replace(/\/\*[\s\S]*?\*\//g, '')), 'the missing variable is gone');
});
await test('restaurant: seating a waiting party clears the last table’s discount and split', () => {
  const t = { status: 'khawya', discount: { kind: 'pct', value: 50 } }; let saved = 0;
  const env = { wlSeating: { id: 'w', name: 'Amal', size: 2 }, waitlist: [{ id: 'w' }], tables: { T1: t }, orders: { T1: [] }, servers: {}, tableSplits: new Map([['T1', {}]]),
    tableClosedAt: { T1: 1 }, tableKey: (x) => x, resetTableTimer() {}, currentOrder: () => ({ replaceTable() {} }), refreshTableNode() {}, endSeating() {}, toast() {},
    tableSettlement: () => ({ project: (row, patch, drop) => { Object.assign(row, patch); (drop || []).forEach((k) => delete row[k]); } }),
    persistShift: () => { saved++; }, document: { dispatchEvent() {} }, CustomEvent: class {}, window: {}, currentMerchantSlug: () => '', fetch: () => Promise.resolve() };
  shippedFunction(read('assets/caisse-floor/new-table-waitlist.js'), 'seatPartyAt', env)('T1');
  assert.equal(t.status, 'a-commander'); assert.equal(t.discount, undefined);
  assert.equal(env.tableSplits.size, 0); assert.equal('T1' in env.tableClosedAt, false); assert.equal(saved, 1);
});
await test('restaurant: cash moves and drawer openings are saved at once, under the person who approved', () => {
  const src = read('assets/caisse-accounting/drawer.js');
  for (const [name, gate] of [['confirmCashMove', 'requireTillOperator'], ['openDrawerNoSale', 'requireManager']]) {
    const cashMovements = [], seen = [];
    const fn = shippedFunction(src, name, { cashMovements, cmType: 'in', cmReason: 'Apport', $: (s) => (s === '#cm-amount' ? { value: '12.5' } : null), money: Number,
      renderCmReasons: {}, fmtMAD: String, cashActorId: () => 'till', currentCashier: { id: 'c', name: 'Caissier' }, isFeatureOff: () => false, window: {}, globalThis: {}, toast() {},
      [gate]: (_, then) => then({ id: 'm1', name: 'Salma' }), persistShift: () => { seen.push(cashMovements.length); },
      emitCashSession() {}, cashSessionId: () => 's', drawerExpected: () => 0, shiftOpenedAt: new Date(), refreshOpenReconciliationModals() {}, closeCashMove() {}, Date, String, Math, parseFloat });
    try { fn(); } catch (_) {}   // la suite (tiroir physique, écran) n'est pas simulée
    assert.equal(seen[0], 1, name + ': written with the movement in it');
    assert.equal(cashMovements[0].actorName, 'Salma', name);
  }
});
await test('restaurant: the 5 s heartbeat respects the retry pause', () => {
  const run = (onlyMissing, duplicate) => {
    const flushes = [];
    const journal = [{ id: 'a', amount: 10, saleSyncPending: true, serverSaleId: 'srv' }];
    const n = shippedFunction(read('assets/caisse-accounting/closing.js'), 'reconcileJournalSales', { journal, Number, String, Object, Date, currentMerchantSlug: () => 'shop',
      releaseHeldSale() {}, holdSaleLocally() {}, refundOriginalFor: () => null, persistShift() {}, setTimeout() {},
      window: { KiwiLive: { postSale: () => ({ ok: true, queued: true, id: 'srv', duplicate }), flush: (f) => flushes.push(!!f) } } })(onlyMissing);
    return { n, flushes };
  };
  same(run(true, true), { n: 0, flushes: [false] }, 'already queued: nothing new, no forced send');
  same(run(true, false).flushes, [true], 'a sale just queued goes out now');
  same(run(false, true).flushes, [true], 'closing the till still forces it');
});

/* ── factures ───────────────────────────────────────────────────────── */
await test('invoice: picking a client without an ICE clears the previous one', () => {
  const fields = { name: {}, phone: {}, email: {}, addr: {}, ice: { value: '001234567000089' } };
  const change = shippedFunction(read('assets/invoicing.js'), 'onChange', { sheetNode: null, clientBook: () => [{ id: 'c1', name: 'Amal' }], F: (n) => fields[n], cmp: {},
    checkIce() {}, updateComposer() {}, scheduleAutosave() {}, Number });
  change({ target: { value: '0', closest: () => true, matches: (s) => s === '[data-f="pick"]' } });
  assert.equal(fields.ice.value, ''); assert.equal(fields.name.value, 'Amal');
});

console.log(`till-data-guards-test: ${passed} passed, ${failed.length} failed`);
process.exit(failed.length ? 1 : 0);
