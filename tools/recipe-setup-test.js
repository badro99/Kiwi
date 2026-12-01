#!/usr/bin/env node
/* ═══════════════════════════════════════════════════════════════════════════
 * Kiwi · une fiche technique se chiffre, ou elle dit pourquoi
 *
 *   node tools/recipe-setup-test.js
 *
 * Ce que ce banc défend (1er déc. 2026, restaurants en production) :
 *
 *   · « 2 œufs (unité) » face à un article tenu à la douzaine, ou « 120 g »
 *     face à un article compté à la pièce dont on connaît le contenu, se
 *     convertissent. Rien d'autre n'est deviné : une botte sans contenu reste
 *     incompatible ;
 *   · une fiche incomplète dit ce qui manque, ligne par ligne (diagnose) ;
 *   · le même article en grammes dans un plat et en kilos dans un autre ne
 *     partage plus une seule entrée de coût (facteur mille d'erreur) ;
 *   · le prix d'un article qui change arrive au coût du plat (KiwiCost.of),
 *     sans rouvrir la fiche.
 *
 * Il CHARGE assets/restaurant-units.js, assets/cost.js et
 * assets/restaurant-recipes.js tels qu'ils sont livrés.
 * ═══════════════════════════════════════════════════════════════════════════ */
'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');
const ROOT = path.resolve(__dirname, '..');
const R = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');

let pass = 0; const fails = [];
const ok = (label, cond, detail) => { if (cond) pass++; else fails.push(label + (detail ? ' · ' + detail : '')); };
const near = (a, b) => a != null && Math.abs(a - b) < 1e-6;

function boot(stockRows, menuItems) {
  const mem = new Map();
  const localStorage = { getItem: (k) => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k) };
  const noop = () => {};
  const timers = [];
  const listeners = {};
  const win = { addEventListener: (type, fn) => { (listeners[type] = listeners[type] || []).push(fn); }, __listeners: listeners, console, setTimeout: (fn) => { timers.push(fn); return timers.length; } };
  win.window = win;
  const document = { addEventListener: noop, querySelector: () => null, head: { appendChild: noop },
    createElement: () => ({ style: {} }), body: { classList: { add: noop, remove: noop, contains: () => false } }, readyState: 'complete' };
  const ctx = vm.createContext({ window: win, document, localStorage, console, setTimeout: win.setTimeout, clearTimeout: noop });
  vm.runInContext(`
    window.__v = 'v-test'; window.__subs = {}; window.__writes = 0;
    window.KiwiVenue = { getVenue: () => window.__v, getCurrentVenueData: () => ({ id: window.__v }) };
    window.KiwiStore = {
      currentVenue: () => window.__v,
      subscribe(feature, fn) { (window.__subs[feature] = window.__subs[feature] || []).push(fn); return () => {}; },
      define(feature, opts) {
        const key = () => 'kiwi:' + feature + ':v1:' + window.__v;
        const read = () => { const r = localStorage.getItem(key()); return r ? JSON.parse(r) : opts.blank(); };
        const write = (d) => { localStorage.setItem(key(), JSON.stringify(d)); window.__writes++; (window.__subs[feature] || []).forEach(f => f(window.__v)); return d; };
        return { feature, get: read, set: write, update(fn) { const d = read(); const n = fn(d); return write(n === undefined ? d : n); },
          subscribe(fn) { return window.KiwiStore.subscribe(feature, fn); }, cloud: () => null };
      }
    };
    window.KiwiMenuStore = { items: () => ${JSON.stringify(menuItems || [])}, updateItem: () => {} };
  `, ctx);
  const setRows = (rows) => vm.runInContext('window.KiwiRestaurantStock = { rows: () => ' + JSON.stringify(rows)
    + ', items: () => ' + JSON.stringify(rows) + ', theoreticalUsage: () => 0 };', ctx);
  setRows(stockRows);
  vm.runInContext(R('assets/restaurant-units.js'), ctx, { filename: 'restaurant-units.js' });
  vm.runInContext(R('assets/cost.js'), ctx, { filename: 'cost.js' });
  vm.runInContext(R('assets/restaurant-recipes.js'), ctx, { filename: 'restaurant-recipes.js' });
  const flush = () => { let n = 0; while (timers.length && n++ < 200) timers.shift()(); };
  flush();
  return { win, ctx, flush, setRows, doc: (f) => JSON.parse(localStorage.getItem('kiwi:' + f + ':v1:v-test') || 'null') };
}

const STOCK = [
  { id: 'oeufs', name: 'Oeufs', unit: 'douzaine', costPerUnit: 24 },
  { id: 'pain', name: 'Pain burger', unit: 'unité', costPerUnit: 1.5, packSize: 60, packMeasure: 'mass' },
  { id: 'citron', name: 'Citron', unit: 'unité', costPerUnit: 0.5, gramsPerUnit: 100 },
  { id: 'gobelet', name: 'Gobelets', unit: 'carton', costPerUnit: 50, packSize: 50, packMeasure: 'count' },
  { id: 'persil', name: 'Persil', unit: 'botte', costPerUnit: 3 },
  { id: 'poulet', name: 'Poulet', unit: 'kg', costPerUnit: 60 },
  { id: 'sel', name: 'Sel', unit: 'kg' },
];
const MENU = [{ id: 'omelette', name: 'Omelette' }, { id: 'burger', name: 'Burger' }, { id: 'tajine', name: 'Tajine' }, { id: 'brochette', name: 'Brochette' }];
const env = boot(STOCK, MENU);
const RR = env.win.KiwiRestaurantRecipes;
const COST = env.win.KiwiCost;
ok('les modules se chargent', !!RR && !!COST && typeof RR.diagnose === 'function');

/* ── les conversions ─────────────────────────────────────────────────────── */
ok('2 unités = 1/6 de douzaine', near(RR.convert(2, 'unité', 'douzaine', STOCK[0]), 2 / 12));
ok('une douzaine = 12 unités', near(RR.convert(1, 'douzaine', 'unité', null), 12));
ok('120 g d\'un pain de 60 g = 2 pains (contenu de l\'article)', near(RR.convert(120, 'g', 'unité', STOCK[1]), 2));
ok('50 g de citron = 1/2 citron (poids de la fiche nutrition)', near(RR.convert(50, 'g', 'unité', STOCK[2]), 0.5));
ok('2 gobelets = 2/50 de carton', near(RR.convert(2, 'unité', 'carton', STOCK[3]), 0.04));
ok('une botte sans contenu reste incompatible avec les grammes', RR.convert(10, 'g', 'botte', STOCK[4]) == null);
ok('kg ↔ g inchangé', near(RR.convert(250, 'g', 'kg', null), 0.25));
ok('un article au kilo ne devient pas une pièce', RR.convert(2, 'unité', 'kg', { packSize: 300, packMeasure: 'mass' }) == null);

/* ── une fiche qui se chiffre grâce aux conversions ───────────────────────── */
RR.save('omelette', { itemName: 'Omelette', portions: 1, ingredients: [
  { stockId: 'oeufs', name: 'Oeufs', qty: 3, unit: 'unité' },
  { stockId: 'pain', name: 'Pain burger', qty: 60, unit: 'g' },
] });
env.flush();
let costs = env.doc('costs');
const rec = costs.recipes.omelette;
ok('la fiche aux œufs est complète', rec && rec.status === 'complete', JSON.stringify(rec));
ok('· 3 œufs sortent 0,25 douzaine', near(rec.lines[0].stockQty, 0.25), JSON.stringify(rec.lines[0]));
ok('· coût d\'un œuf = 2 MAD', near((costs.ingredients.find((x) => x.id === 'stock:oeufs@unité') || {}).useCost, 2));
ok('· coût du plat = 3 × 2 + 1 pain à 1,5 = 7,5 MAD', near(COST.of({ kind: 'menu', id: 'omelette' }).mad, 7.5), JSON.stringify(COST.of({ kind: 'menu', id: 'omelette' })));

/* ── une fiche incomplète dit pourquoi ────────────────────────────────────── */
RR.save('tajine', { itemName: 'Tajine', portions: 2, ingredients: [
  { stockId: 'poulet', name: 'Poulet', qty: 500, unit: 'g' },
  { stockId: 'persil', name: 'Persil', qty: 20, unit: 'g' },
  { stockId: 'sel', name: 'Sel', qty: 5, unit: 'g' },
] });
env.flush();
costs = env.doc('costs');
ok('une unité incompatible rend la fiche incomplète', costs.recipes.tajine.status === 'incomplete');
const diag = RR.diagnose();
const tajine = diag.find((x) => x.itemId === 'tajine');
ok('diagnose nomme la fiche incomplète, pas la complète', !!tajine && !diag.some((x) => x.itemId === 'omelette'), JSON.stringify(diag));
const unitIssue = tajine && tajine.issues.find((x) => x.why === 'unit');
ok('· « unité incompatible : recette g, stock botte »', unitIssue && unitIssue.name === 'Persil' && unitIssue.recipeUnit === 'g' && unitIssue.stockUnit === 'botte' && unitIssue.stockId === 'persil', JSON.stringify(tajine));
ok('· « prix manquant » sur le sel', tajine && tajine.issues.some((x) => x.why === 'price' && x.stockId === 'sel'));
ok('· le poulet, chiffré et convertible, n\'est pas signalé', tajine && !tajine.issues.some((x) => x.stockId === 'poulet'));

/* ── un même article, deux unités, deux entrées ───────────────────────────── */
RR.save('brochette', { itemName: 'Brochette', portions: 1, ingredients: [{ stockId: 'poulet', name: 'Poulet', qty: 0.2, unit: 'kg' }] });
RR.save('burger', { itemName: 'Burger', portions: 1, ingredients: [{ stockId: 'poulet', name: 'Poulet', qty: 150, unit: 'g' }] });
env.flush();
ok('poulet au kilo : 0,2 kg × 60 = 12 MAD', near(COST.of({ kind: 'menu', id: 'brochette' }).mad, 12), JSON.stringify(COST.of({ kind: 'menu', id: 'brochette' })));
ok('poulet en grammes, enregistré après : 150 g = 9 MAD', near(COST.of({ kind: 'menu', id: 'burger' }).mad, 9), JSON.stringify(COST.of({ kind: 'menu', id: 'burger' })));
ok('· la fiche au kilo n\'a pas été ramenée au gramme', near(COST.of({ kind: 'menu', id: 'brochette' }).mad, 12));

/* ── le prix d'un article monte : le coût du plat suit ────────────────────── */
env.setRows(STOCK.map((r) => (r.id === 'poulet' ? { ...r, costPerUnit: 80 } : r)));
RR.recomputeForStock('poulet');
env.flush();
ok('nouvelle réception à 80 MAD/kg : la brochette passe à 16 MAD', near(COST.of({ kind: 'menu', id: 'brochette' }).mad, 16), JSON.stringify(COST.of({ kind: 'menu', id: 'brochette' })));
ok('· le burger passe à 12 MAD', near(COST.of({ kind: 'menu', id: 'burger' }).mad, 12));
const writes = env.win.__writes;
ok('· puis plus rien ne s\'écrit', RR.heal() === 0 && env.win.__writes === writes);

/* ── une réception « mettre à jour le coût » : seul kiwi-stock-changed part ─ */
env.setRows(STOCK.map((r) => (r.id === 'poulet' ? { ...r, costPerUnit: 90 } : r)));
(env.win.__listeners['kiwi-stock-changed'] || []).forEach((fn) => fn({ detail: { venue: 'v-test' } }));
env.flush();
ok('kiwi-stock-changed seul (réception, édition) : la brochette suit à 18 MAD', near(COST.of({ kind: 'menu', id: 'brochette' }).mad, 18), JSON.stringify(COST.of({ kind: 'menu', id: 'brochette' })));
env.setRows(STOCK.map((r) => (r.id === 'poulet' ? { ...r, costPerUnit: 80 } : r)));
(env.win.__listeners['kiwi-stock-changed'] || []).forEach((fn) => fn({}));
env.flush();

/* ── ce qu'une portion sort de chaque article ─────────────────────────────── */
const use = RR.usagePerPortion(RR.get('tajine'));
ok('une portion de tajine sort 0,25 kg de poulet', near(use.poulet, 0.25), JSON.stringify(use));

/* ── une fiche effacée ailleurs n'est pas ressuscitée ─────────────────────── */
COST.removeRecipe('burger');
const tomb = env.doc('costs');
tomb.removed = tomb.removed || {}; tomb.removed.recipes = tomb.removed.recipes || {};
tomb.removed.recipes.burger = Date.now() + 60000;
env.win.localStorage = null;
vm.runInContext('localStorage.setItem("kiwi:costs:v1:v-test", ' + JSON.stringify(JSON.stringify(tomb)) + ')', env.ctx);
RR.heal();
ok('heal() ne recrée pas une fiche effacée depuis sur un autre appareil', !(env.doc('costs').recipes || {}).burger);

console.log('\n' + (fails.length ? '✗' : '✓') + ' ' + pass + '/' + (pass + fails.length) + ' contrôles · fiches techniques : conversions, diagnostic, prix qui suit');
if (fails.length) { fails.forEach((f) => console.log('  ✗ ' + f)); process.exit(1); }
