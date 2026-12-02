/* Épicerie · la casse sort du stock (scorecard 414).
 *
 * A breakage, expiry or discrepancy record in the épicerie operations tab,
 * tied to a catalogue item, takes that quantity out of the shared catalogue
 * stock, once. The move is noted on the record (stockMove): saving it again,
 * on this device or another one that received it, moves nothing; changing the
 * quantity, the item or the reason moves only the difference; deleting it
 * puts the stock back. Runs the real trade-workspace-schema.js against a
 * catalogue double that keeps every adjustStock call. */
import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';

const read = (p) => fs.readFileSync(p, 'utf8');
let checks = 0;
const ok = (c, m) => { assert.ok(c, m); checks++; };

function world({ withCatalog = true } = {}) {
  const variants = { P1: [{ id: 'v1', stock: 2 }, { id: 'v2', stock: 5 }], P2: [{ id: 'w1', stock: 0 }], GONE: [] };
  const moves = [];
  const catalog = {
    currentVenue: () => 'test-hanout', use() {},
    listVariants: (pid) => (variants[pid] || []).map((v) => ({ ...v })),
    getProduct: (pid) => (variants[pid] ? { product: { id: pid, name: 'Produit ' + pid } } : null),
    listProducts: () => [], listCategories: () => [],
    adjustStock(vid, d, why, extra) {
      for (const list of Object.values(variants)) { const v = list.find((x) => x.id === vid); if (v) { v.stock += d; moves.push([vid, d, why, extra && extra.ref]); return v; } }
      return null;
    },
  };
  const window = { KiwiBoutiqueVenueKey: () => 'test-hanout' };
  if (withCatalog) window.KiwiBoutiqueCatalog = catalog;
  const context = vm.createContext({ window, localStorage: { getItem: () => null, setItem() {} }, console, Intl, Date });
  vm.runInContext(read('assets/trade-workspace-schema.js'), context);
  return { S: window.KiwiTradeSchema, variants, moves };
}
const rec = (values, extra) => ({ id: 'tw-1', title: 'Huile 1 L', status: 0, values: { reason: 'breakage', qty: 3, item: 'P1', ...values }, ...(extra || {}) });

{
  const { S, variants, moves } = world();
  ok(typeof S.stockLoss === 'function', 'KiwiTradeSchema.stockLoss exists');
  const sc = S.get('epicerie', 'returns');
  const f = sc.fields.find((x) => x.id === 'item');
  ok(f && f.type === 'product' && !f.required && !f.unique, 'the breakage form gets an optional catalogue item (free text product stays)');

  let r = S.stockLoss('epicerie', 'returns', rec());
  ok(JSON.stringify(moves) === JSON.stringify([['v1', -2, 'casse', 'workspace:tw-1'], ['v2', -1, 'casse', 'workspace:tw-1']]), 'breakage of 3 takes 2 from the first size in stock, then 1 from the next: ' + JSON.stringify(moves));
  ok(variants.P1[0].stock === 0 && variants.P1[1].stock === 4, 'catalogue stock moved');
  ok(r.stockMove && r.stockMove.itemId === 'P1' && r.stockMove.qty === 3 && r.stockMove.why === 'casse', 'the move is noted on the record');

  moves.length = 0;
  r = S.stockLoss('epicerie', 'returns', { ...r, note: 'carton écrasé' });
  ok(moves.length === 0, 'saving the same record again moves nothing');
  ok(S.stockLoss('epicerie', 'returns', JSON.parse(JSON.stringify(r))) && moves.length === 0, 'nor does the copy another device received with its mark');

  r = S.stockLoss('epicerie', 'returns', { ...r, values: { ...r.values, qty: 1 } });
  const net = moves.reduce((a, [, d]) => a + d, 0);
  ok(net === 2 && variants.P1[0].stock + variants.P1[1].stock === 6, 'quantity 3 → 1: two come back, net, the shelf holds 6');
  ok(moves.some(([, d, why]) => d > 0 && why === 'correction-in'), 'the undo is written as a correction, visible in the stock journal');

  moves.length = 0;
  r = S.stockLoss('epicerie', 'returns', { ...r, values: { ...r.values, reason: 'expiry' } });
  ok(moves.some(([, d, why]) => d < 0 && why === 'perte') && r.stockMove.why === 'perte', 'casse → périmé: the reason of the move follows');

  moves.length = 0;
  r = S.stockLoss('epicerie', 'returns', { ...r, values: { ...r.values, reason: 'return' } });
  ok(moves.length === 1 && moves[0][1] === 1 && !r.stockMove, 'a customer return is not a loss: the stock comes back and the mark goes');

  r = S.stockLoss('epicerie', 'returns', { ...r, values: { ...r.values, reason: 'shortage', qty: 2 } });
  moves.length = 0;
  r = S.stockLoss('epicerie', 'returns', { ...r, deletedAt: Date.now() });
  ok(moves.reduce((a, [, d]) => a + d, 0) === 2 && !r.stockMove, 'deleting the record puts its stock back');

  moves.length = 0;
  r = S.stockLoss('epicerie', 'returns', rec({ item: 'P2', qty: 2 }, { id: 'tw-2' }));
  ok(JSON.stringify(moves) === JSON.stringify([['w1', -2, 'casse', 'workspace:tw-2']]) && variants.P2[0].stock === -2, 'no stock left: the loss is still written, the shelf reads −2 (never hidden)');

  moves.length = 0;
  ok(!S.stockLoss('epicerie', 'returns', rec({ item: 'GONE' }, { id: 'tw-3' })).stockMove && !moves.length, 'an item no longer in the catalogue: nothing moves, no mark');
  ok(!S.stockLoss('epicerie', 'returns', rec({ item: '' }, { id: 'tw-4' })).stockMove && !moves.length, 'no item picked: free-text breakage stays a note, as before');
  ok(!S.stockLoss('epicerie', 'returns', rec({ qty: 0 }, { id: 'tw-5' })).stockMove && !moves.length, 'quantity 0: nothing');
  S.stockLoss('epicerie', 'returns', rec({ qty: 2.7, item: 'P1' }, { id: 'tw-6' }));
  ok(moves.reduce((a, [, d]) => a + d, 0) === -2, 'a whole number of units leaves (2.7 → 2), as the catalogue counts');
  moves.length = 0;
  const other = { id: 'x', values: { reason: 'breakage', qty: 3, item: 'P1' } };
  ok(S.stockLoss('fleuriste', 'returns', other) === other && S.stockLoss('epicerie', 'credit', other) === other && !moves.length, 'other trades and tabs are untouched');
}
/* Security review (2 Dec): the mark travels with a synced record, so a forged one must not mint stock. */
{
  const { S, variants, moves } = world();
  const forged = (stockMove) => S.stockLoss('epicerie', 'returns', rec({ reason: 'return' }, { id: 'tw-f', stockMove }));
  forged({ itemId: 'P1', qty: 500, why: 'casse', parts: [['w1', 500]] });
  ok(!moves.length && variants.P2[0].stock === 0, 'a mark naming a size of ANOTHER item puts nothing back');
  forged({ itemId: 'P1', qty: 1, why: 'casse', parts: [['v1', 900]] });
  ok(!moves.length, 'a mark whose parts do not add up to its quantity puts nothing back');
  forged({ itemId: 'P1', qty: 2.5, why: 'casse', parts: [['v1', 2.5]] });
  forged({ itemId: 'P1', qty: -3, why: 'casse', parts: [['v1', -3]] });
  forged({ itemId: 'P1', qty: 1, why: 'casse', parts: 'v1' });
  ok(!moves.length, 'nor one with fractional, negative or malformed parts');
  const r = forged({ itemId: 'P1', qty: 3, why: 'casse', parts: [['v1', 2], ['v2', 1]] });
  ok(moves.reduce((x, [, d]) => x + d, 0) === 3 && !r.stockMove, 'a well-formed mark of this item is still undone exactly');
  moves.length = 0;
  const big = S.stockLoss('epicerie', 'returns', rec({ qty: 5000000 }, { id: 'tw-big' }));
  ok(!moves.length && !big.stockMove, 'an absurd quantity (over 100 000) moves nothing');
}
{
  const { S, moves } = world({ withCatalog: false });
  const r = rec();
  ok(S.stockLoss('epicerie', 'returns', r) === r && !moves.length, 'demo or no catalogue loaded: the record is saved as it was');
}

/* Both save paths go through it. */
ok(/function save\(nav,r\)\{r=window\.KiwiTradeSchema\?\.stockLoss\?\.\(trade\(\),nav,r\)\|\|r;/.test(read('assets/pos-workspaces.js')), 'the till saves through stockLoss (add, edit, next stage, delete)');
ok(/function saveRecord\(cfg, record\) \{\n\s*record = window\.KiwiTradeSchema\?\.stockLoss\?\.\(cfg\.trade, cfg\.nav, record\) \|\| record;/.test(read('assets/trade-workspaces.js')), 'the dashboard saves through stockLoss too');

console.log('✓ workspace breakage stock: ' + checks + ' checks');
