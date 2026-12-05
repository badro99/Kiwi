// Fiche recette (r19) : dépasser 80 ingrédients ou 40 étapes est refusé, jamais
// coupé en silence ; une fiche dans les limites s'enregistre intacte.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const read = (f) => fs.readFileSync(new URL('../' + f, import.meta.url), 'utf8');
const docs = {};
const win = {
  KiwiStore: { define: (name) => { docs[name] = docs[name] || { items: {} }; return { get: () => docs[name], update: (fn) => { docs[name] = fn(docs[name]) || docs[name]; return docs[name]; }, subscribe: () => () => {} }; } },
  KiwiVenue: { getVenue: () => 'resto' },
  KiwiRestaurantStock: { items: () => [] },
};
const ctx = vm.createContext({ window: win, console, Date, Math, JSON, Number, String, Object, Array, Set, Promise });
vm.runInContext(read('assets/stock-identity.js'), ctx);
vm.runInContext(read('assets/restaurant-recipes.js'), ctx);
const R = win.KiwiRestaurantRecipes;
const ings = (n) => Array.from({ length: n }, (_, i) => ({ name: 'Ing ' + i, qty: 1, unit: 'g' }));
const steps = (n) => Array.from({ length: n }, (_, i) => 'Étape ' + i);
assert.equal(R.tooLong({ ingredients: ings(80), steps: steps(40) }), false);
assert.equal(R.tooLong({ ingredients: ings(81), steps: [] }), true);
assert.equal(R.tooLong({ ingredients: ings(2), steps: steps(41) }), true);
assert.equal(R.save('big', { itemName: 'Gros', ingredients: ings(85), steps: steps(3) }), false);
assert.equal(R.get('big'), null, 'a refused recipe is not stored, not even truncated');
R.save('ok', { itemName: 'Ok', ingredients: ings(80), steps: steps(40) });
assert.equal(R.get('ok').ingredients.length, 80); assert.equal(R.get('ok').steps.length, 40);
const J = (v) => JSON.parse(JSON.stringify(v));   // objets du bac à sable vm
// Méthode pas à pas : le texte reste une chaîne dans `steps` (lisible par un
// appareil plus ancien), temps / feu / °C vont à la même place dans `stepInfo`.
R.save('rx', { itemName: 'Poulet', ingredients: ings(1), steps: ['Mariner', ' ', 'Cuire', 'Servir'], stepInfo: [{ min: 120, heat: 'cold', temp: 4 }, { min: 9 }, { min: '35', heat: 'oven', temp: '200' }, { heat: 'volcan', temp: 900, min: -3 }] });
assert.deepEqual(J(R.get('rx').steps), ['Mariner', 'Cuire', 'Servir'], 'an empty step drops with its info');
assert.deepEqual(J(R.get('rx').stepInfo), [{ min: 120, heat: 'cold', temp: 4 }, { min: 35, heat: 'oven', temp: 200 }, {}], 'unknown heat, out-of-range °C and negative time are dropped');
R.save('obj', { itemName: 'Obj', ingredients: ings(1), steps: [{ text: 'Saisir', min: 3, heat: 'high' }, 'Dresser'] });
assert.deepEqual(J(R.get('obj').steps), ['Saisir', 'Dresser']);
assert.deepEqual(J(R.get('obj').stepInfo), [{ min: 3, heat: 'high' }, {}]);
R.save('old', { itemName: 'Ancienne', ingredients: ings(1), steps: ['Une', 'Deux'] });
assert.deepEqual(J(R.get('old').steps), ['Une', 'Deux']);
assert.equal('stepInfo' in R.get('old'), false, 'a recipe without times stays in the old shape');
assert.equal(R.tooLong({ ingredients: ings(1), steps: Array.from({ length: 41 }, (_, i) => ({ text: 'É' + i })) }), true);
// Rating 22, stock#A1 : une fiche déjà trop longue (appareil ancien, import
// direct dans le document) se LIT entière ; seule l'écriture refuse. Avant,
// normalizeRecipe la coupait à 80/40 et le prochain enregistrement rendait la
// perte définitive sans un mot.
docs.recipes = docs.recipes || { items: {} };
Object.values(docs).forEach((d) => { if (d && d.items && d.items.ok) d.items.legacy = { itemId: 'legacy', itemName: 'Ancienne longue', ingredients: ings(85), steps: steps(45) }; });
const legacy = R.get('legacy');
assert.ok(legacy, 'the stored over-long recipe is found');
assert.equal(legacy.ingredients.length, 85, 'reading never drops ingredients past 80');
assert.equal(legacy.steps.length, 45, 'reading never drops steps past 40');
assert.equal(R.all().find((r) => r.itemId === 'legacy').ingredients.length, 85, 'all() keeps them too');
assert.equal(R.save('legacy', legacy), false, 'saving it as is is refused');
assert.equal(R.get('legacy').ingredients.length, 85, 'and the stored recipe is untouched by the refusal');
console.log('✓ recipe caps refuse instead of truncating · step times, heat and °C round-trip');
