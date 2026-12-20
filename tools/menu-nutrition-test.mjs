#!/usr/bin/env node
import adminConsoleSource from './admin-console-test-source.cjs'; // kiwi-admin.html with its assets/admin/ code back in place
import menuWorkspaceSource from './menu-workspace-test-source.cjs';
import dashboardDependencies from './dashboard-dependencies.cjs';
import stockTestSource from './stock-test-source.cjs';
import orderProTestSource from './orderpro-test-source.cjs';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import vm from 'node:vm';
import { onRequestGet as getPublicMenu, sanitizeMenu } from '../functions/api/menu.js';

const require = createRequire(import.meta.url);
const N = require('../assets/menu-nutrition.js');
const StockIdentity = require('../assets/stock-identity.js');

const nutrition = (extra = {}) => ({
  nutrition: { per100g: { kcal: 100, protein: 10, carbs: 20, fat: 5, sugars: 2, salt: 0.4 } },
  allergens: [],
  ...extra,
});

const legacyStock = [{ name: 'Tomates', unit: 'kg', category: 'legumes' }];
const stableLegacy = StockIdentity.ensureRows(legacyStock);
assert.match(stableLegacy[0].id, /^legacy-stock-/);
assert.equal(legacyStock[0].id, undefined, 'l’identité additive ne réécrit pas la ligne historique');
assert.equal(StockIdentity.ensureRows(legacyStock)[0].id, stableLegacy[0].id, 'l’identité historique est déterministe');
assert.equal(StockIdentity.bindRecipe({ ingredients: [{ name: 'Tomates' }] }, stableLegacy).ingredients[0].stockId,
  stableLegacy[0].id, 'une recette enregistrée adopte l’identifiant stable');

assert.equal(N.quantityToGrams(250, 'g', {}), 250);
assert.equal(N.quantityToGrams(1.5, 'kg', {}), 1500);
assert.equal(N.quantityToGrams(200, 'ml', { gramsPerUnit: 1.03 }), 206);
assert.equal(N.quantityToGrams(25, 'cl', { gramsPerUnit: 1 }), 250);
assert.equal(N.quantityToGrams(0.5, 'l', { gramsPerUnit: 1 }), 500);
assert.equal(N.quantityToGrams(2, 'pièce', { gramsPerUnit: 50 }), 100);
assert.equal(N.quantityToGrams(1, 'pièce', {}), null, 'une pièce sans poids reste insoluble');

const rows = [
  { id: 'farine', name: 'Farine', unit: 'kg', ...nutrition({ allergens: ['gluten'] }) },
  { id: 'oeuf', name: 'Œuf', unit: 'unité', ...nutrition({ gramsPerUnit: 50, allergens: ['oeufs'] }) },
];
const result = N.compute({ portions: 2, ingredients: [
  { stockId: 'farine', name: 'Farine', qty: 0.2, unit: 'kg' },
  { stockId: 'oeuf', name: 'Œuf', qty: 2, unit: 'pièce' },
] }, rows);
assert.deepEqual(result.nutrition, { kcal: 150, protein: 15, carbs: 30, fat: 7.5, sugars: 3, salt: 0.6 });
assert.deepEqual(result.allergens, ['gluten', 'oeufs']);
assert.equal(result.complete, true);

const rounded = N.compute({ portions: 3, ingredients: [{ stockId: 'farine', qty: 0.1, unit: 'kg' }] }, rows);
assert.deepEqual(rounded.nutrition, { kcal: 33, protein: 3.3, carbs: 6.7, fat: 1.7, sugars: 0.7, salt: 0.1 });

const missingNutrition = N.compute({ portions: 1, ingredients: [{ stockId: 'x', name: 'Mystère', qty: 1, unit: 'g' }] }, [{ id: 'x', name: 'Mystère', allergens: [] }]);
assert.equal(missingNutrition.nutritionComplete, false);
assert.equal(missingNutrition.allergensComplete, true);
assert.equal(missingNutrition.nutrition, null);

const missingAllergens = N.compute({ portions: 1, ingredients: [{ stockId: 'farine', qty: 1, unit: 'g' }] }, [{ id: 'farine', name: 'Farine', ...nutrition(), allergens: undefined }]);
assert.equal(missingAllergens.nutritionComplete, true);
assert.equal(missingAllergens.allergensComplete, false);
assert.equal(missingAllergens.complete, false);

const ignoredZero = N.compute({ portions: 1, ingredients: [
  { stockId: 'farine', qty: 100, unit: 'g' }, { stockId: 'missing', qty: 0, unit: 'pièce' },
] }, rows);
assert.equal(ignoredZero.complete, true, 'les lignes à quantité nulle ne bloquent pas la fiche');

const ambiguous = N.compute({ portions: 1, ingredients: [{ name: 'Sucre', qty: 10, unit: 'g' }] }, [
  { id: 'a', name: 'Sucre', ...nutrition() }, { id: 'b', name: 'Sucre', ...nutrition() },
]);
assert.equal(ambiguous.complete, false, 'un nom ambigu échoue sans produire un chiffre possiblement faux');

assert.deepEqual(N.normalizeAllergens(['lait', 'bogus', 'gluten', 'lait']), ['gluten', 'lait']);

const publicNutrition = { kcal: 520, protein: 32, carbs: 45, fat: 18, sugars: 7, salt: 1.2, perPortion: true };
const sanitized = sanitizeMenu({ items: [
  { id: 'ok', name: 'Plat', nutrition: publicNutrition, allergens: ['lait', 'bogus', 'gluten', 'lait'], nutritionComplete: true },
  { id: 'high', name: 'Hors borne', nutrition: { ...publicNutrition, kcal: 5001 }, allergens: [], nutritionComplete: true },
] });
assert.deepEqual(sanitized.items[0].nutrition, publicNutrition);
assert.deepEqual(sanitized.items[0].allergens, ['gluten', 'lait'], 'l’API ne conserve que les clés EU-14');
assert.equal(sanitized.items[0].nutritionComplete, true);
assert.equal(sanitized.items[1].nutrition, undefined, 'une valeur hors borne est entièrement refusée');
assert.equal(sanitized.items[1].nutritionComplete, false);

const storedMenu = JSON.stringify({ items: [
  { id: 'ok', name: 'Plat', price: 40, nutrition: publicNutrition, allergens: ['lait'], nutritionComplete: true },
  { id: 'hidden', name: 'Masqué', price: 40, nutrition: publicNutrition, allergens: [], nutritionComplete: true, hideNutrition: true },
  { id: 'incomplete', name: 'Incomplet', price: 40, nutrition: publicNutrition, allergens: [], nutritionComplete: false },
] });
const publicResponse = async (features) => {
  const env = { DB: { prepare: (sql) => ({ bind: () => ({ first: async () => {
    if (sql.includes('FROM menus')) return { name: 'Kiwi', type: 'restaurant', data: storedMenu };
    /* GET /api/menu lit statut, interrupteurs et fuseau en une ligne (menuSwitches). */
    if (sql.includes('SELECT status, features')) return { status: 'active', ...(features == null ? {} : { features }) };
    if (sql.includes('SELECT status')) return { status: 'active' };
    if (sql.includes('SELECT features')) return features == null ? null : { features };
    return null;
  } }) }) } };
  const response = await getPublicMenu({ request: new Request('https://kiwi.test/api/menu?merchant=test'), env });
  return response.json();
};
const nutritionDefaultOn = await publicResponse('{}');
assert.equal(nutritionDefaultOn.menuNutrition, true);
assert.equal(nutritionDefaultOn.menu.items[0].nutrition.kcal, 520, 'clé absente : publication nutritionnelle active');
assert.equal(nutritionDefaultOn.menu.items[1].nutrition, undefined, 'le masquage par plat retire toute nutrition publique');
assert.equal(nutritionDefaultOn.menu.items[2].nutrition, undefined, 'une recette incomplète ne publie rien');
const nutritionOff = await publicResponse('{"menuNutrition":false}');
assert.equal(nutritionOff.menuNutrition, false);
assert.equal(nutritionOff.menu.items[0].nutrition, undefined, 'flag faux : nutrition retirée de la réponse publique');
assert.equal(nutritionOff.menu.items[0].allergens, undefined);
assert.equal(nutritionOff.menu.items[0].nutritionComplete, undefined);

const ciqualPath = new URL('../assets/data/ciqual-lite.json', import.meta.url);
const ciqualSize = fs.statSync(ciqualPath).size;
const ciqual = JSON.parse(fs.readFileSync(ciqualPath, 'utf8'));
assert.match(ciqual.source.citation, /Anses\. 2025/);
assert.match(ciqual.source.licence, /Etalab 2\.0/);
for (const alias of ['smen', 'khlii', 'louiza', 'harcha']) {
  assert.ok(ciqual.aliases?.[alias], `alias marocain absent : ${alias}`);
  assert.ok(ciqual.foods.some((food) => String(food.id) === String(ciqual.aliases[alias])), `cible Ciqual absente : ${alias}`);
}
assert.ok(Object.values(ciqual.aliases).every((id) => ciqual.foods.some((food) => String(food.id) === String(id))),
  'chaque alias marocain cible une fiche réellement embarquée');
for (const [category, grams] of [['egg', 50], ['tomato', 120], ['bread_slice', 30], ['zucchini', 200]]) {
  assert.equal(ciqual.portionSuggestions?.[category]?.grams, grams, `préfill portion absent : ${category}`);
  assert.ok(ciqual.foods.some((food) => food.portionCategory === category), `catégorie portion sans aliment : ${category}`);
}
/* Classement de la recherche : « oeuf » doit montrer l'œuf, pas sept « Boeuf ». */
const top = (q, n) => N.searchFoods(ciqual, q, n || 5).map((hit) => hit.food.nameFr);
assert.equal(top('oeuf')[0], 'Oeuf cru', 'oeuf → l’œuf cru d’abord, pas le boeuf');
assert.equal(top('œuf')[0], 'Oeuf cru', 'la ligature œ est comprise');
assert.equal(top('egg')[0], 'Oeuf cru', 'le nom anglais compte aussi');
assert.ok(!top('oeuf', 8).some((name) => /^Boeuf/.test(name)), 'le boeuf ne prend plus les places de l’œuf');
assert.equal(top('boeuf')[0].slice(0, 5), 'Boeuf', 'boeuf reste boeuf');
assert.ok(top('lait').every((name) => /^Lait/.test(name)), 'lait → des laits, pas la laitue');
assert.deepEqual(N.searchFoods(ciqual, 'smen', 3).map((hit) => [hit.alias, String(hit.food.id)]), [['smen', '16402']], 'alias exact en tête avec son libellé');
assert.equal(top('lait entier')[0], 'Lait entier, UHT', 'requête à plusieurs mots');
assert.equal(N.searchFoods(ciqual, 'x', 5).length, 0, 'moins de deux caractères : rien');
assert.equal(N.searchFoods(ciqual, 'zzzz', 5).length, 0, 'aucune correspondance : liste vide');
/* Politique des valeurs bornées (2026-08-23) : « < x » vaut x, « traces » vaut 0,
 * et les aliments de base d'une cuisine marocaine sont dans la table. */
assert.match(ciqual.source.boundedValues || '', /borne supérieure/, 'la source documente la politique des valeurs bornées');
for (const [id, label] of [['20276', 'Tomate ronde, crue'], ['17270', 'Huile d\'olive vierge extra'], ['13009', 'Citron'], ['20009', 'Carotte, crue'],
  ['13005', 'Banane'], ['20019', 'Concombre'], ['19410', 'Crème 30% MG'], ['19805', 'lait ribot'], ['13034', 'Orange'], ['4008', 'Pomme de terre, sans peau, crue']]) {
  const food = ciqual.foods.find((row) => String(row.id) === id);
  assert.ok(food && String(food.nameFr).toLowerCase().includes(label.toLowerCase().split(',')[0]), `aliment de base absent : ${label} (${id})`);
}
assert.ok(ciqual.foods.every((food) => !food.bounded || (Array.isArray(food.bounded) && food.bounded.every((key) => N.NUTRIENT_KEYS.includes(key)))),
  '`bounded` ne liste que des nutriments');
assert.ok(ciqual.foods.some((food) => food.bounded), 'des lignes bornées sont présentes (sinon la politique n’a pas été appliquée)');
for (const [category, grams] of [['lemon', 60], ['banana', 120], ['orange', 150], ['carrot', 80], ['cucumber', 250]]) {
  assert.equal(ciqual.portionSuggestions?.[category]?.grams, grams, `préfill portion absent : ${category}`);
  assert.ok(ciqual.foods.some((food) => food.portionCategory === category), `catégorie portion sans aliment : ${category}`);
}
for (const [alias, id] of [['creme fraiche', '19410'], ['lben', '19805'], ['maticha', '20276'], ['zit zitoun', '17270'], ['hamed', '13009'], ['khizzo', '20009']]) {
  assert.equal(String(ciqual.aliases?.[alias]), id, `alias absent : ${alias}`);
}
assert.equal(top('citron')[0].slice(0, 6), 'Citron', 'citron → le citron');
assert.ok(!/sorbet/i.test(top('citron')[0]), 'citron → pas le sorbet');
assert.equal(top('banane')[0], 'Banane, chair sans peau, crue', 'banane → la banane crue, pas le plantain cuit');
assert.equal(top('tomate')[0], 'Tomate ronde, crue', 'tomate → la tomate crue');
assert.equal(top('pois chiche')[0], 'Pois chiche, sec', 'requête à deux mots : le premier mot nomme l’aliment');
assert.equal(top('huile olive')[0], 'Huile d\'olive vierge extra', 'huile olive → l’huile d’olive');
assert.ok(!/cru$/.test(top('lait')[0]), 'lait → pas le lait cru de chèvre');
assert.ok(ciqual.foods.length >= 800 && ciqual.foods.length <= 1500);
assert.ok(ciqualSize < 250 * 1024, `ciqual-lite dépasse 250 Ko (${ciqualSize} octets)`);
assert.ok(ciqual.foods.every((food) => ['id', 'nameFr', 'nameEn', 'kcal', 'protein', 'carbs', 'fat', 'sugars', 'salt', 'allergenHints'].every((key) => Object.hasOwn(food, key))));
assert.ok(ciqual.foods.every((food) => food.nameFr && food.nameEn && N.NUTRIENT_KEYS.every((key) => Number.isFinite(food[key]) && food[key] >= 0)));
assert.ok(ciqual.foods.every((food) => food.allergenHints.every((key) => N.ALLERGEN_KEYS.includes(key))));
const stockSource = stockTestSource();
const dashboardSource = dashboardDependencies(fs.readFileSync(new URL('../dashboard.html', import.meta.url), 'utf8'));
assert.match(stockSource, /fetch\('assets\/data\/ciqual-lite\.json\?v=\d+'/,
  'Ciqual reste chargé à la demande dans l’éditeur, avec une URL versionnée');
assert.match(stockSource, /Object\.entries\(ciqual\.aliases\)/, 'la recherche inclut les noms marocains du fichier lazy');
assert.match(stockSource, /N\.searchFoods\(ciqual, search\.value, 8\)/, 'l’éditeur stock passe par le classement du moteur');
assert.match(stockSource, /data-apply-grams[\s\S]*addEventListener\('click'[\s\S]*gramsInput\.value = String\(suggestion\.grams\)/,
  'la suggestion de portion exige une action explicite avant de remplir le champ');
assert.match(stockSource, /data-allergen-confirm/, 'les suggestions allergènes exigent une confirmation explicite');
assert.match(stockSource, /nutritionPatch = \{ nutrition: nutritionData\.nutrition, gramsPerUnit:/, 'la sauvegarde porte les champs optionnels');
assert.match(stockSource, /KiwiRestaurantRecipes\?\.recomputeForStock/, 'la sauvegarde stock déclenche la cascade nutritionnelle');
assert.ok(dashboardSource.indexOf('src="assets/menu-nutrition.js') < dashboardSource.indexOf('src="assets/stock.js'), 'le moteur nutrition charge avant le stock');

const docs = { recipes: { items: {} }, costs: { ingredients: [], recipes: {} } };
let stockRows = [{
  id: 'tomato', name: 'Tomate', unit: 'g', costPerUnit: 0.01, allergens: [],
  nutrition: { per100g: { kcal: 20, protein: 1, carbs: 4, fat: 0.2, sugars: 3, salt: 0.01 } },
}];
const menuDoc = { items: [{ id: 'dish', name: 'Salade', price: 40 }] };
const makeStore = (name) => ({
  get: () => docs[name] || (docs[name] = { items: {} }),
  update: (fn) => { const value = docs[name] || (docs[name] = { items: {} }); docs[name] = fn(value) || value; return docs[name]; },
  subscribe: () => () => {},
});
const recipeContext = {
  window: {
    KiwiStore: { define: (name) => makeStore(name), subscribe: () => () => {} },
    KiwiVenue: { getVenue: () => 'venue-1' },
    KiwiRestaurantUnits: { normalize: (unit) => unit, convert: (qty, from, to) => from === to ? qty : null, unitCost: (cost, from, to) => from === to ? cost : null },
    KiwiRestaurantStock: { rows: () => stockRows },
    KiwiMenuNutrition: N,
    KiwiMenuStore: {
      data: () => menuDoc,
      updateItem: (id, patch) => { const item = menuDoc.items.find((entry) => entry.id === id); Object.assign(item, patch); if (patch.nutrition == null) delete item.nutrition; },
    },
    KiwiCost: { store: makeStore('costs') }, KiwiSales: { list: () => [] },
  },
  console,
};
vm.createContext(recipeContext);
new vm.Script(fs.readFileSync(new URL('../assets/restaurant-recipes.js', import.meta.url), 'utf8')).runInContext(recipeContext);
const recipes = recipeContext.window.KiwiRestaurantRecipes;
recipes.save('dish', { itemName: 'Salade', portions: 1, ingredients: [{ stockId: 'tomato', name: 'Tomate', qty: 100, unit: 'g' }] }, 'venue-1');
assert.deepEqual(JSON.parse(JSON.stringify(menuDoc.items[0].nutrition)), { kcal: 20, protein: 1, carbs: 4, fat: 0.2, sugars: 3, salt: 0, perPortion: true });
assert.equal(menuDoc.items[0].nutritionComplete, true, 'une recette complète est publiée dans le catalogue');
stockRows = [{ ...stockRows[0], nutrition: { per100g: { ...stockRows[0].nutrition.per100g, kcal: 40 } } }];
assert.equal(recipes.recomputeForStock('tomato', 'venue-1'), 1, 'la cascade cible la recette dépendante');
assert.equal(menuDoc.items[0].nutrition.kcal, 40, 'une fiche stock modifiée recalcule le plat');
stockRows = [{ ...stockRows[0], allergens: undefined }];
recipes.recomputeForStock('tomato', 'venue-1');
assert.equal(menuDoc.items[0].nutritionComplete, false);
assert.equal(menuDoc.items[0].nutrition, undefined, 'une cascade incomplète efface un ancien chiffre publiable');

const workspaceSource = menuWorkspaceSource();
assert.match(workspaceSource, /nutritionStatus\(x\)/, 'le workspace affiche un indicateur nutrition par plat');
assert.match(workspaceSource, /data-hide-nutrition/, 'le masquage par plat reste disponible dans la recette');
assert.match(workspaceSource, /features\?\.menuNutrition!==false/, 'le workspace copie la règle absent = actif');
const adminSource = adminConsoleSource();
assert.match(adminSource, /key:'menuNutrition'/, 'God Mode expose le flag restaurant');
/* La carte client est OrderPro depuis l'étape 3c ; son rendu nutrition vit
   dans assets/orderpro-menu.js (kiwi-order.html n'est plus qu'une redirection). */
const orderSource = fs.readFileSync(new URL('../assets/orderpro-menu.js', import.meta.url), 'utf8');
const proSource = orderProTestSource();
/* Le « i » est exécuté, pas lu : il ouvre la description du plat ou ses valeurs
   publiées, et n'existe pas quand il n'y a ni l'une ni les autres. */
const orderWindow = {};
new vm.Script(orderSource).runInContext(vm.createContext({ window: orderWindow, globalThis: orderWindow, console }));
const infoOf = (item) => orderWindow.KiwiOrderMenu.infoButton({ id: 'd1', ...item }, 'Salade', (k) => k);
assert.equal(infoOf({}), '', 'ni description ni valeurs publiées : pas de bouton « i »');
assert.equal(infoOf({ desc: '   ' }), '', 'une description vide ne donne pas de bouton « i »');
assert.match(infoOf({ desc: 'Tomates, feta' }), /data-info="d1"[^>]*dish_about/, 'une description donne le bouton « i »');
assert.match(infoOf({ nutrition: { kcal: 20 } }), /data-info="d1"[^>]*nutrition_title/, 'des valeurs publiées donnent le bouton « i »');
assert.doesNotMatch(orderSource, /kcal<\/bdi><span aria-hidden/, 'la tuile ne porte plus de chiffres : ils sont derrière le « i »');
assert.match(orderSource, /function nutritionDetail\(item, t\)[\s\S]*nutrient_energy[\s\S]*nutrient_salt/, 'la fiche client rend les six valeurs');
assert.match(orderSource, /<bdi dir="ltr">' \+ esc\(n\[c\[1\]\]\) \+ ' ' \+ c\[2\] \+ '<\/bdi>/, 'les nombres sont isolés dans le rendu RTL');
assert.match(proSource, /nutrition: it\.nutritionComplete === true && it\.nutrition \?/, 'seules les valeurs complètes entrent dans la carte client');
assert.match(orderSource, /Valeurs indicatives par portion, hors options/);
assert.match(orderSource, /Indicative values per portion, excluding options/);
assert.match(orderSource, /قيم تقريبية لكل حصة، بدون الخيارات/);
console.log('✓ menu nutrition (unités, portions, arrondis, complétude et allergènes)');
