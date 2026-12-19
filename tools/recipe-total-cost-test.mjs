#!/usr/bin/env node
/* « Coût total du plat » : le patron écrit 8 MAD dans la recette et c'est le coût
 * du plat (restaurant-recipes.js › totalCost, cost.js › of, recipes.js › totalField).
 *
 *   1. Sans ingrédients : le plat est chiffré, partout, et rien ne sort du stock.
 *   2. Avec des ingrédients : le coût écrit gagne, le stock sort toujours.
 *   3. Effacé : les ingrédients décident de nouveau ; sans ingrédients, inconnu, jamais 0.
 *   4. Les deux façons vivent ensemble ; une recette sans coût écrit ne change pas d'un octet.
 *   5. Le coût figé d'une vente passée ne bouge pas.
 *   6. La case n'existe que si l'option est allumée (ou si un coût est déjà écrit). */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const R = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');

const stock = [{ id: 's-poulet', name: 'Poulet', unit: 'kg', costPerUnit: 50 }, { id: 's-sel', name: 'Sel', unit: 'kg' }];
const menu = [{ id: 'shawarma', name: 'Shawarma', price: 35 }, { id: 'toast', name: 'Avocado toast', price: 60 }];
const docs = {}, defs = {};
const win = {
  addEventListener() {}, console,
  KiwiVenue: { getVenue: () => 'v', getCurrentVenueData: () => ({ id: 'v' }) },
  KiwiRestaurantStock: { rows: () => stock },
  KiwiMenuStore: { items: () => menu, data: () => ({ items: menu }), updateItem() {}, subscribe() {} },
  KiwiStore: { currentVenue: () => 'v', subscribe() {}, define(f, o) { defs[f] = o; const g = () => docs[f] || (docs[f] = o.blank()); return { get: g, update(fn) { docs[f] = fn(JSON.parse(JSON.stringify(g()))) || docs[f]; return docs[f]; }, subscribe() {} }; } },
};
win.window = win;
const doc = { addEventListener() {}, querySelector: () => null, documentElement: { lang: 'fr' } };
const ctx = vm.createContext({ window: win, document: doc, console, setTimeout: () => 0, Intl });
for (const f of ['restaurant-units', 'cost', 'restaurant-recipes']) vm.runInContext(R(`assets/${f}.js`), ctx, { filename: f });
const A = win.KiwiRestaurantRecipes, C = win.KiwiCost;
const cost = (id) => C.of({ kind: 'menu', id }).mad, item = (id) => menu.find((x) => x.id === id);
const chicken = { stockId: 's-poulet', name: 'Poulet', qty: 200, unit: 'g' };

/* 1 */
A.save('shawarma', { itemName: 'Shawarma', portions: 3, totalCost: '8,5', ingredients: [] });
assert.equal(A.get('shawarma').totalCost, 8.5);
assert.equal(cost('shawarma'), 8.5);
assert.equal(C.of({ name: 'Shawarma' }).mad, 8.5, 'une vente sans identifiant, par son nom');
let m = A.metrics(item('shawarma'), A.get('shawarma'));
assert.equal(m.theoreticalCost, 8.5); assert.equal(m.costComplete, true); assert.equal(m.theoreticalProfit, 26.5); assert.equal(m.actualCost, null);
let rec = docs.costs.recipes.shawarma;
assert.equal(rec.status, 'complete');
assert.ok(rec.lines.every((l) => !l.stock && l.stockQty === null), 'rien ne sort du stock');
/* Une caisse d'avant, qui ne connaît pas `total`, trouve le même coût par la ligne. */
const oldRec = { ...rec }; delete oldRec.total;
assert.equal(C.of({ kind: 'menu', id: 'shawarma' }, { doc: { ...docs.costs, recipes: { shawarma: oldRec } } }).mad, 8.5);

/* 4 · la recette complète, à côté, se calcule comme avant */
A.save('toast', { itemName: 'Avocado toast', portions: 1, ingredients: [chicken] });
assert.equal(cost('toast'), 10); assert.equal(cost('shawarma'), 8.5);
assert.ok(!('total' in docs.costs.recipes.toast) && !('totalCost' in docs.recipes.items.toast));

/* 2 */
A.save('toast', { itemName: 'Avocado toast', portions: 1, totalCost: 12, ingredients: [chicken] });
assert.equal(cost('toast'), 12); assert.equal(A.metrics(item('toast'), A.get('toast')).theoreticalCost, 12);
assert.equal(docs.costs.recipes.toast.lines[0].stock, 's-poulet'); assert.equal(docs.costs.recipes.toast.lines[0].stockQty, 0.2, 'le stock sort toujours');
A.save('toast', { itemName: 'Avocado toast', portions: 1, totalCost: 12, ingredients: [chicken, { stockId: 's-sel', name: 'Sel', qty: 2, unit: 'g' }] });
assert.equal(cost('toast'), 12, 'un ingrédient sans prix n’empêche plus la marge');
assert.equal(A.diagnose().length, 0);

/* heal : rien à réécrire, et un document de coûts amputé se répare */
assert.equal(A.heal(), 0);
delete docs.costs.recipes.shawarma; delete docs.costs.recipes.toast.total;
assert.equal(A.heal(), 2); assert.equal(cost('shawarma'), 8.5); assert.equal(cost('toast'), 12); assert.equal(A.heal(), 0);

/* 5 */
const sale = (k) => C.ledger([{ id: 's', ts: 1, amount: 35, lines: [{ itemId: 'shawarma', name: 'Shawarma', qty: 1, price: 35, ...(k ? { unitCost: k } : {}) }] }]).lines[0].cost;
assert.equal(sale(6), 6, 'coût figé à la vente'); assert.equal(sale(0), 8.5);

/* 3 */
for (const v of ['', null, 0, '0', 'abc', -4]) { A.save('shawarma', { itemName: 'Shawarma', portions: 1, totalCost: v, ingredients: [] }); assert.equal(A.get('shawarma').totalCost, undefined); assert.equal(cost('shawarma'), null, 'inconnu, jamais 0 : ' + v); }
A.save('toast', { itemName: 'Avocado toast', portions: 1, ingredients: [chicken] });
assert.equal(cost('toast'), 10, 'les ingrédients décident de nouveau');
A.save('prep:x', { kind: 'prep', itemName: 'Sauce', portions: 2, yieldUnit: 'kg', totalCost: 9, ingredients: [chicken] });
assert.equal(A.get('prep:x').totalCost, undefined, 'jamais sur une préparation');

/* 6 · la vraie fenêtre de recette, option éteinte puis allumée */
const parts = {}; const w2 = { KiwiMenuWorkspaceParts: parts, KiwiRestaurantRecipes: A, KiwiRestaurantUnits: win.KiwiRestaurantUnits, KiwiCost: C, KiwiSimpleFoodCost: { available: () => on } }; let on = false, body = '';
w2.window = w2; vm.runInNewContext(R('assets/restaurant-menu/strings.js'), w2); vm.runInNewContext(R('assets/restaurant-menu/recipes.js'), w2);
const all = parts.strings().UI_I18N, stop = new Error('rendered');
const ed = parts.recipes({ $: () => null, $$: () => [], esc: String, ui: (k) => all.fr[k] || k, venue: () => 'v', cash: String, cat: () => null, t: String, modal: (o) => { body = o.body; throw stop; }, recipeStyle() {}, K: () => ({}) });
const open = (x) => { assert.throws(() => ed.openRecipe(x), (e) => e === stop); return body; };
assert.ok(!open(item('toast')).includes('data-total-cost'), 'option éteinte : pas de case');
on = true;
assert.match(open(item('toast')), /Coût total du plat[\s\S]*data-total-cost value=""/);
assert.ok(!open({ id: 'prep:x', name: 'Sauce', price: 0, kind: 'prep' }).includes('data-total-cost'));
A.save('toast', { itemName: 'Avocado toast', portions: 1, totalCost: 12, ingredients: [chicken] });
on = false; assert.match(open(item('toast')), /data-total-cost value="12"/, 'un coût déjà écrit reste visible');
for (const l of ['fr', 'en', 'ar']) for (const k of ['rxTotal', 'rxTotalHint', 'rxTotalOk']) assert.ok(all[l][k] && !/—/.test(all[l][k]), l + ' ' + k);
console.log('✓ recipe-total-cost : le coût écrit est le coût du plat, les ingrédients restent une autre façon de faire, aucun onglet de coût dans Analyse du menu');
