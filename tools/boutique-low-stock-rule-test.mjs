#!/usr/bin/env node
/* Caisse boutique · « Stock bas » veut dire la même chose partout.
 *
 * Avant (Fable, 1er déc. 2026) : 2 pièces ou moins sur la carte de vente, 3
 * sur la fiche « disponibilité », 5 dans l'Inventaire et les chiffres du
 * catalogue. Trois constantes pour une idée ; un article à 4 pièces était
 * « bas » dans l'Inventaire et « disponible » à la vente.
 *
 * Règle tenue ici : le seuil d'un article est son reorderLevel quand il en a
 * un (le champ du catalogue, déjà lu par l'épicerie et la pharmacie), sinon le
 * défaut de la boutique, 5. inv-tools.js porte la règle (lowAt, isLowStock) ;
 * la carte de vente, la fiche disponibilité, les lignes et les alertes de
 * l'Inventaire la lisent ; stats() du catalogue applique la même ; compat()
 * transmet reorderLevel à la caisse. */
import assert from 'node:assert/strict';
import retailSource from './pos-retail-test-source.cjs';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
let n = 0;
const ok = (c, m) => { assert.ok(c, m); n++; };

const tools = read('assets/pos-boutique/inv-tools.js');
const rule = (tools.match(/\/\* STOCK-BAS \*\/([\s\S]*?)\/\* \/STOCK-BAS \*\//) || [])[1];
const R = new Function(rule.replace(/export /g, '') + '; return { LOW_STOCK_DEFAULT, lowAt, isLowStock };')();
ok(R.LOW_STOCK_DEFAULT === 5, 'the shop default is 5');
ok(R.lowAt({}) === 5 && R.lowAt(null) === 5 && R.lowAt({ reorderLevel: 0 }) === 5, 'no reorder level → the default');
ok(R.lowAt({ reorderLevel: 2 }) === 2 && R.lowAt({ reorderLevel: '8' }) === 8, 'a product reorder level wins');
ok(R.lowAt({ reorderLevel: -3 }) === 5 && R.lowAt({ reorderLevel: 'x' }) === 5, 'a nonsense level falls back to the default');
ok(R.isLowStock(4, {}) && R.isLowStock(5, {}) && !R.isLowStock(6, {}), '4 and 5 are low, 6 is not');
ok(!R.isLowStock(0, {}) && !R.isLowStock(-1, {}), 'out of stock is « épuisé », not « bas »');
ok(R.isLowStock(8, { reorderLevel: 10 }) && !R.isLowStock(3, { reorderLevel: 2 }), 'per-product level both ways');
/* Les alertes de l'Inventaire, exécutées telles qu'écrites dans inv-tools.js. */
const alertsSrc = (tools.match(/function alerts\(list\) \{[\s\S]*?\n\}/) || [])[0];
const alerts = new Function('LOW_STOCK_DEFAULT', alertsSrc + '; return alerts;')(R.LOW_STOCK_DEFAULT);
assert.deepEqual(alerts([['a', 0, 0], ['b', 4, 0], ['c', 6, 0], ['d', 8, 10], ['e', 3, 2]]), ['a:out', 'b:low', 'd:low']);
n++;

const sales = read('assets/pos-boutique/sales.js');
ok(/import \{[^}]*\bisLowStock\b[^}]*\} from '\.\/inv-tools\.js\?v=\d+'/.test(sales), 'sales.js imports the rule');
ok(!/\bst <= 2\b/.test(sales) && !/\btot <= 3\b/.test(sales), 'no 2 or 3 left in sales.js');
ok(/isLowStock\(st, p\)/.test(sales), 'the sale card flag uses the rule');
ok(/isLowStock\(tot, p\)/.test(sales), 'the availability sheet uses the rule');

const inv = read('assets/pos-boutique/inventory.js');
ok(/import \{[^}]*\blowAt\b[^}]*\} from '\.\/inv-tools\.js\?v=\d+'/.test(inv), 'inventory.js imports lowAt');
ok(!/shown <= 5\b/.test(inv), 'no 5 left in the Inventaire row');
ok(/shown <= lowAt\(p\)/.test(inv), 'the Inventaire row uses lowAt');
ok(/\[k, stockOf\(P\[k\]\), lowAt\(P\[k\]\)\]/.test(inv), 'the alert list carries each level');

/* Le catalogue, chargé et exécuté : stats() compte « bas » avec la même règle,
   compat() transmet reorderLevel à la caisse. */
function browser() {
  const store = new Map();
  const localStorage = {
    getItem: (k) => store.has(k) ? store.get(k) : null, setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k), get length() { return store.size; }, key: (i) => Array.from(store.keys())[i],
  };
  const node = () => ({ style: {}, classList: { add() {}, remove() {} }, appendChild() {}, addEventListener() {}, setAttribute() {} });
  const document = { addEventListener() {}, dispatchEvent() {}, createElement: node, getElementById: () => null,
    querySelector: () => null, querySelectorAll: () => [], head: node(), body: node() };
  const window = { document, localStorage, addEventListener() {}, removeEventListener() {},
    KiwiEnv: { isReal: () => false, local: true, hosted: false, demosAllowed: true },
    CustomEvent: class { constructor(type, opts) { this.type = type; this.detail = (opts || {}).detail; } },
    navigator: { userAgent: 'node' }, setTimeout, clearTimeout, fetch: () => Promise.reject(new Error('offline test')) };
  window.window = window;
  return window;
}
const win = browser();
for (const rel of ['assets/barcode.js', 'assets/color-palette.js', 'assets/boutique-catalog-parts.js', 'assets/boutique-catalog.js']) {
  new Function('window', 'document', 'localStorage', 'CustomEvent', 'navigator', 'setTimeout', 'clearTimeout', 'fetch', 'self', 'console',
    retailSource(read(rel)))(win, win.document, win.localStorage, win.CustomEvent, win.navigator, setTimeout, clearTimeout, win.fetch, win, console);
}
const C = win.KiwiBoutiqueCatalog;
const before = C.stats();
const four = C.addProduct({ name: 'Bas défaut', priceMAD: 100 });
C.addVariant({ productId: four.id, colorId: 'noir', size: 'M', stock: 4 });
const six = C.addProduct({ name: 'Assez', priceMAD: 100 });
C.addVariant({ productId: six.id, colorId: 'noir', size: 'M', stock: 6 });
const own = C.addProduct({ name: 'Seuil propre', priceMAD: 100, reorderLevel: 10 });
C.addVariant({ productId: own.id, colorId: 'noir', size: 'M', stock: 8 });
const after = C.stats();
ok(after.low - before.low === 2, 'stats(): 4 under the default and 8 under its own level 10 are low, 6 is not');
/* 24 déc. 2026 : la caisse disait « Rupture de stock 0 » avec un 42 épuisé, parce qu'elle comptait des modèles entiers. */
C.addVariant({ productId: six.id, colorId: 'noir', size: 'L', stock: 0 });
const holed = C.stats();
ok(holed.sizesOut - after.sizesOut === 1 && holed.ruptures === after.ruptures, 'stats(): a sold-out size counts on its own, the model still has stock');
/* la taille qui manque a un nom, et un article vide n'a pas de taille « épuisée » : il est épuisé tout entier (Stock, « À traiter maintenant ») */
const named = (id) => JSON.parse(JSON.stringify(C.soldOut(id)));
assert.equal(named(six.id).length, 1); ok(/ L$/.test(named(six.id)[0]) && /noir/i.test(named(six.id)[0]), 'soldOut(): the colour and the size that are gone: ' + named(six.id));
ok(named(four.id).length === 0, 'soldOut(): nothing when every size is there');
const none = C.addProduct({ name: 'Vide', priceMAD: 100 }); C.addVariant({ productId: none.id, colorId: 'noir', size: 'M', stock: 0 });
ok(named(none.id).length === 0, 'soldOut(): an empty article is out of stock, not « a size is gone »');
ok(C.compat().P[own.id].reorderLevel === 10 && C.compat().P[four.id].reorderLevel === 0, 'compat() hands reorderLevel to the till');

console.log(`✓ boutique-low-stock-rule · ${n} checks`);
