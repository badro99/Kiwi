#!/usr/bin/env node
/* Kiwi · importer les recettes depuis Excel (Jon's Burgers, 22 déc. 2026)
 *   node tools/recipe-import-test.mjs
 * Le moteur (assets/recipe-import/engine.mjs) lit les trois présentations
 * courantes, ne relie que ce qui se retrouve une seule fois, ne remplace jamais
 * une recette sans accord, et ses fiches passent par le vrai
 * KiwiRestaurantRecipes : coût du plat, préparation comprise. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import * as E from '../assets/recipe-import/engine.mjs';

let n = 0;
const ok = (label, fn) => { fn(); n++; console.log('  \x1b[32m✓\x1b[0m ' + label); };
const sheet = (rows, name = 'Feuil1') => [{ name, rows }];
const names = (r) => r.recipes.map((x) => [x.name, x.ingredients.map((i) => [i.name, i.qty, i.unit])]);

const SHOP = {
  items: [{ id: 'b1', name: 'Smash Burger' }, { id: 't1', name: 'Tacos Poulet' }, { id: 'k1', name: 'Menu Kids' }, { id: 'k2', name: 'Menu kids' }],
  stock: [{ id: 'pain', name: 'Pain burger', unit: 'unité' }, { id: 'steak', name: 'Steak haché', unit: 'kg' }, { id: 'tomate', name: 'Tomates', unit: 'kg' }],
  preps: [],
};

ok('one row per ingredient, the dish written once at the top (merged cells)', () => {
  const r = E.readRecipes(sheet([['Produit', 'Ingrédients', 'Qté', 'Unité'], ['Smash Burger', 'Pain burger', 1, 'unité'], ['', 'Steak haché', '0,15', 'kg'], ['Tacos Poulet', 'Tortilla', 1, 'pièce']]));
  assert.deepEqual(names(r), [['Smash Burger', [['Pain burger', 1, 'unité'], ['Steak haché', 0.15, 'kg']]], ['Tacos Poulet', [['Tortilla', 1, 'pièce']]]]);
});
ok('English headers, a title line above, « Quantity (g) » and « 150 g » both give the unit', () => {
  const r = E.readRecipes(sheet([['Jon recipes 2026'], [], ['Product Name', 'Ingredient', 'Quantity (g)'], ['Smash Burger', 'Beef', 150], ['Smash Burger', 'Milk', '20 ml'], ['Smash Burger', 'Butter', '1/2 kg']]));
  assert.deepEqual(names(r)[0][1], [['Beef', 150, 'g'], ['Milk', 20, 'ml'], ['Butter', 0.5, 'kg']]);
});
ok('one block per recipe: the dish alone on its line, header repeated, totals ignored', () => {
  const r = E.readRecipes(sheet([['Smash Burger'], ['Ingrédient', 'Quantité', 'Unité'], ['Pain burger', 1, 'unité'], ['Total', 1], [], ['Tacos Poulet'], ['Ingrédient', 'Quantité', 'Unité'], ['Tortilla', 1, 'unité']]));
  assert.deepEqual(names(r), [['Smash Burger', [['Pain burger', 1, 'unité']]], ['Tacos Poulet', [['Tortilla', 1, 'unité']]]]);
});
ok('one sheet per recipe: the sheet name is the dish, a cover page is left out', () => {
  const r = E.readRecipes([{ name: 'Accueil', rows: [['Bonjour'], ['Version 2']] }, { name: 'Smash Burger', rows: [['Ingredient', 'Qty', 'Unit'], ['Pain burger', 1, 'unité']] }, { name: 'Tacos Poulet', rows: [['Ingredient', 'Qty', 'Unit'], ['Tortilla', 1, 'unité']] }]);
  assert.deepEqual(r.recipes.map((x) => x.name), ['Smash Burger', 'Tacos Poulet']);
});
ok('Arabic headers and digits', () => {
  const r = E.readRecipes(sheet([['الطبق', 'المكون', 'الكمية', 'الوحدة'], ['برغر', 'لحم', '١٥٠', 'g']]));
  assert.deepEqual(names(r), [['برغر', [['لحم', 150, 'g']]]]);
});
ok('a file without ingredients is refused, a line without a quantity is named', () => {
  assert.equal(E.readRecipes(sheet([['Nom', 'Prix'], ['Burger', 40]])).error, 'noCols');
  assert.equal(E.readRecipes(sheet([['Plat', 'Ingrédient', 'Quantité'], ['Smash Burger', '', '']])).error, 'empty');
  const r = E.readRecipes(sheet([['Plat', 'Ingrédient', 'Quantité'], ['Smash Burger', 'Sel', 'à convenance']]));
  assert.deepEqual(r.issues.map((i) => [i.line, i.why, i.name]), [[2, 'noQty', 'Sel']]);
  assert.equal(r.recipes[0].ingredients[0].qty, 0, 'kept, to complete, never invented');
});
ok('names: plural and accents match, two dishes of the same name are left to the owner', () => {
  const p = E.matchRecipes(E.readRecipes(sheet([['Plat', 'Ingrédient', 'Quantité', 'Unité'], ['SMASH BURGER', 'tomate', 20, 'g'], ['Menu Kids', 'Pain burger', 1, 'unité'], ['Inconnu', 'Bacon', 30, 'g']])), SHOP);
  assert.deepEqual(p.recipes.map((r) => [r.kind, r.target]), [['dish', 'b1'], ['dish', ''], ['dish', '']]);
  assert.deepEqual(p.recipes[1].twins, ['k1', 'k2']);
  assert.equal(p.recipes[0].ingredients[0].stockId, 'tomate');
  assert.deepEqual(p.missing.map((m) => [m.name, m.unit, m.uses]), [['Bacon', 'g', 1]]);
});
ok('suggestions put the closest dish first', () => {
  assert.equal(E.suggest('Tacos au poulet', SHOP.items)[0].id, 't1');
});
ok('the template round-trips: its examples are ignored, its blank dishes are not recipes', () => {
  for (const lang of ['fr', 'en', 'ar']) {
    const rows = E.templateRows(lang, ['Smash Burger', 'Tacos Poulet']);
    assert.equal(E.readRecipes(sheet(rows)).error, 'empty', lang);
    rows[8][3] = 'Pain burger'; rows[8][4] = 1; rows[8][5] = 'unité';
    const r = E.readRecipes(sheet(rows));
    assert.deepEqual([r.recipes.length, r.blank, r.recipes[0].name], [1, 1, 'Smash Burger'], lang);
  }
});
ok('more than 80 ingredients is refused, never cut', () => {
  const rows = [['Plat', 'Ingrédient', 'Quantité']].concat(Array.from({ length: 81 }, (_, i) => ['Smash Burger', 'I' + i, 1]));
  const p = E.matchRecipes(E.readRecipes(sheet(rows)), SHOP);
  assert.equal(E.build(p, { newPrepId: () => 'prep:x' }).writes.length, 0);
});

/* ── Through the real recipe store ── */
const docs = {};
const store = (name) => { docs[name] ||= { items: {} }; return { get: () => docs[name], update: (fn) => (docs[name] = fn(docs[name]) || docs[name]), subscribe: () => () => {} }; };
docs.costs = { items: {}, ingredients: [], recipes: {}, charges: [], targets: {} };
const stock = [{ id: 'pain', name: 'Pain burger', unit: 'unité', costPerUnit: 2 }, { id: 'steak', name: 'Steak haché', unit: 'kg', costPerUnit: 100 }, { id: 'mayo', name: 'Mayonnaise', unit: 'kg', costPerUnit: 30 }];
const context = { console, window: { KiwiStore: { define: store }, KiwiVenue: { getVenue: () => 'v1' }, KiwiRestaurantStock: { items: () => stock }, KiwiSales: { list: () => [] },
  KiwiMenuStore: { items: () => SHOP.items.map((i) => ({ ...i, price: 50 })), updateItem() {} } } };
vm.createContext(context);
for (const f of ['assets/restaurant-units.js', 'assets/stock-identity.js', 'assets/cost.js', 'assets/restaurant-recipes.js']) new vm.Script(fs.readFileSync(f, 'utf8'), { filename: f }).runInContext(context);
const R = context.window.KiwiRestaurantRecipes, U = context.window.KiwiRestaurantUnits;
const opts = { newPrepId: R.newPrepId, get: (id) => R.get(id, '', 'v1'), unit: (u) => U.normalize(u, '') };
const FILE = [['Plat', 'Rendement', 'Unité rendement', 'Ingrédient', 'Quantité', 'Unité'],
  ['Smash Burger', 1, '', 'Pain burger', 1, 'pièce'], ['', '', '', 'Steak haché', 150, 'g'], ['', '', '', 'Sauce maison', 30, 'g'],
  ['Sauce maison', 2, 'kg', 'Mayonnaise', 2, 'kg']];
const planOf = () => E.matchRecipes(E.readRecipes(sheet(FILE)), { items: SHOP.items, stock, preps: R.preps('v1'), filled: () => false });
const save = (o) => { const b = E.build(planOf(), { ...opts, ...o }); b.writes.forEach((w) => R.save(w.id, w.value, 'v1')); return b; };
const cost = () => R.metrics({ id: 'b1', name: 'Smash Burger', price: 50 }, R.get('b1', '', 'v1'), 'v1');

ok('a house sauce used by a dish becomes a prep, and the dish cost is complete', () => {
  const b = save({});
  assert.deepEqual(b.writes.map((w) => w.prep), [true, false], 'the prep is saved before the dish that uses it');
  assert.equal(R.preps('v1').length, 1);
  assert.equal(cost().costComplete, true);
  assert.equal(cost().theoreticalCost, 17.9, '2 + 0,150 × 100 + 0,030 × 30');
});
ok('importing again keeps what is there; « replace » updates it without a second prep', () => {
  R.save('b1', { ...R.get('b1', '', 'v1'), steps: ['Griller'], ingredients: [{ stockId: 'pain', name: 'Pain burger', qty: 2, unit: 'unité' }] }, 'v1');
  const kept = save({});
  assert.equal(kept.writes.length, 0);
  assert.equal(kept.kept.length, 2);
  assert.equal(cost().theoreticalCost, 4, 'the owner’s own recipe is untouched');
  save({ replace: true });
  assert.equal(cost().theoreticalCost, 17.9);
  assert.equal(R.preps('v1').length, 1);
  assert.deepEqual([...R.get('b1', '', 'v1').steps], ['Griller'], 'steps the file does not mention stay');
});
ok('a choice made on screen wins; the same dish twice is written once', () => {
  const p = E.matchRecipes(E.readRecipes(sheet([['Plat', 'Ingrédient', 'Quantité', 'Unité'], ['Menu Kids', 'Bacon', 30, 'g'], ['Autre', 'Pain burger', 1, 'unité']])), { ...SHOP, stock });
  const b = E.build(p, { ...opts, targets: { 0: 'k2', 1: 'k2' }, stockIds: { bacon: 'bacon-1' } });
  assert.deepEqual(b.writes.map((w) => [w.id, w.value.ingredients[0].stockId]), [['k2', 'bacon-1']]);
  assert.equal(b.skipped.length, 1);
});
console.log(`\n✓ recipe import: ${n} checks`);
