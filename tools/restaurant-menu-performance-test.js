#!/usr/bin/env node
const menuWorkspaceSource = require('./menu-workspace-test-source.cjs');
const catalogKit = require('./catalog-kit.cjs');
/* Performance et Heures de pointe vivent dans « Analyse du menu » : la page les rend par KiwiRestaurantMenuWorkspace.analysis, les mêmes panneaux qu'avant. */
'use strict';

const fs = require('fs');
const vm = require('vm');
const assert = require('assert');

const now = Date.now();
const items = [
  { id: 'star', name: 'Tajine vedette', price: 100, catId: 'plats', avail: true },
  { id: 'plow', name: 'Tajine populaire', price: 50, catId: 'plats', avail: true },
  { id: 'puzzle', name: 'Pastilla rentable', price: 100, catId: 'plats', avail: true },
  { id: 'dog', name: 'Soupe lente', price: 50, catId: 'plats', avail: true },
  { id: 'unknown', name: 'Recette absente', price: 40, catId: 'plats', avail: true },
  { id: 'adult', name: 'Shawarma', price: 25, catId: 'plats' },
  { id: 'kids', name: 'Shawarma', price: 30, catId: 'kids' },
];
const costs = { star: 20, plow: 40, puzzle: 10, dog: 40 };
const root = { hidden: true, innerHTML: '' };
const breadcrumb = { innerHTML: '' };
const classList = { add() {}, remove() {}, toggle() {}, contains: (x) => x === 'page-menu' };
const node = () => ({ id: '', textContent: '', innerHTML: '', style: {}, classList, appendChild() {}, addEventListener() {}, querySelector: () => null, querySelectorAll: () => [] });
const document = {
  readyState: 'complete', body: { classList }, head: { appendChild() {} },
  querySelector: (s) => s === '[data-menu-root]' ? root : s === '.breadcrumb' ? breadcrumb : null,
  querySelectorAll: () => [], createElement: node, addEventListener() {},
};
const data = { cats: [{ id: 'plats', name: 'Plats' }, { id: 'kids', name: 'Menu Enfants' }], items, stations: [], opts: [] };
const window = {
  KiwiCatalogUI: catalogKit({}, { bare: true }),
  Kiwi: { pageHead: (o) => o.title + o.subtitle + o.actions, pageMore: (b) => b, handlers: {}, pageShell() {}, setActivePage() {} },
  KiwiVenue: { getCurrentVenueData: () => ({ id: 'resto', name: 'Restaurant test', type: 'restaurant' }), getVenueType: () => 'restaurant', subscribe() {} },
  KiwiMenuStore: { data: () => data, items: () => data.items, subscribe() {}, kitchenId: () => '' },
  KiwiSales: { list: () => [
    { ts: now, lines: [
      { id: 'star', name: 'Tajine vedette', qty: 20, total: 2000 },
      { name: 'Tajine populaire', qty: 20, total: 1000 },
      { name: 'Pastilla rentable', qty: 5, total: 500 },
      { name: 'Soupe lente', qty: 5, total: 250 },
      { name: 'Recette absente', qty: 2, total: 80 },
      { itemId: 'adult', name: 'Shawarma (Pain Pita · Fromage)', qty: 42, total: 1260 },
      { itemId: 'adult', name: 'Shawarma', qty: 28, total: 760 },
      { name: 'Shawarma (Baguette)', cat: 'Plats', qty: 2, total: 60 },
      { name: 'Shawarma', qty: 999, total: 99900 }, // ambiguous: never assign to kids
    ] },
    { ts: now - 40 * 864e5, lines: [{ id: 'star', qty: 999, total: 99900 }] },
    { ts: now + 864e5, lines: [{ itemId: 'adult', qty: 999, total: 99900 }] },
    { ts: now, void_ts: now, lines: [{ itemId: 'adult', qty: 999, total: 99900 }] },
  ] },
  KiwiRestaurantRecipes: {
    get: (id) => costs[id] == null ? null : { itemId: id, ingredients: [{}] },
    metrics: (item) => ({ costComplete: true, theoreticalCost: costs[item.id], actualCost: null }),
  },
  addEventListener() {},
};

const context = { window, document, console, setTimeout, clearTimeout, requestAnimationFrame: (fn) => fn(), innerWidth: 1400, innerHeight: 900, Date, Math, Intl, Map, Number, String, Array, Object, RegExp };
window.window = window;
window.document = document;
vm.createContext(context);
/* Le vrai moteur de coûts : Performance et Heures lisent KiwiCost.ledger. */
require('./kiwi-cost-harness').loadCost(context);
new vm.Script(menuWorkspaceSource()).runInContext(context);
root.innerHTML = window.KiwiRestaurantMenuWorkspace.analysis.performance();

const html = root.innerHTML;
assert.match(html, /data-mx><div class="kpg-card-head"><h2>Matrice de la carte/);
assert.match(html, /30 derniers jours/);
assert.match(html, /<em>STARS</);
assert.match(html, />À OPTIMISER</);
assert.match(html, />À DÉVELOPPER</);
assert.match(html, />À REVOIR</);
assert.match(html, /Tajine vedette/);
assert.match(html, /2[\s\u202f]?000 MAD/);
assert.match(html, /Compléter la recette/);
assert.doesNotMatch(html, /999[\s\u202f]?00 MAD/, 'sales older than 30 days must stay outside the analysis');
assert.match(html, /<h2>[^<]*<\/h2><span>30 jours<\/span>/, 'the analysed period is stated on the sales card');
assert.match(html, /<b>Shawarma<\/b><small>Plats<\/small><\/td><td class="n"[^>]*>72<\/td>/, 'saved itemId includes options and distinguishes duplicate menu names');
assert.match(html, /<b>Shawarma<\/b><small>Menu Enfants<\/small><\/td><td class="n"[^>]*>0<\/td>/, 'no invented kids sales');

/* Les seuils de Kasavana et Smith, pas des médianes. */
const q = window.KiwiRestaurantMenuWorkspace.analysis.quadrants();
const byId = Object.fromEntries(q.items.map((x) => [x.id, x]));
assert.deepStrictEqual(['star', 'plow', 'puzzle', 'dog'].map((id) => byId[id] && byId[id].quadrant), ['star', 'plow', 'puzzle', 'dog'], 'the four reference dishes keep their quadrant');
const sold = q.items.reduce((n, x) => n + x.qty, 0);
assert.ok(Math.abs(q.popularFrom - 0.7 * sold / q.items.length) < 1e-9, 'popular from 70 % of a fair share of sales');
const weighted = q.items.reduce((n, x) => n + x.unitProfit * x.qty, 0) / sold;
assert.ok(Math.abs(q.averageContribution - weighted) < 1e-9, 'profitable from the sales-weighted average contribution');

/* Une carte où chaque plat se vend bien : une médiane en rangeait la moitié en
   « peu populaire » ; la part équitable, aucun. */
const evenSales = [{ ts: now, lines: [
  { id: 'star', name: 'Tajine vedette', qty: 10, total: 1000 },
  { id: 'plow', name: 'Tajine populaire', qty: 9, total: 450 },
  { id: 'puzzle', name: 'Pastilla rentable', qty: 8, total: 800 },
  { id: 'dog', name: 'Soupe lente', qty: 7, total: 350 },
] }];
window.KiwiSales.list = () => evenSales;
const even = window.KiwiRestaurantMenuWorkspace.analysis.quadrants();
assert.strictEqual(even.items.length, 4);
assert.ok(even.items.every((x) => x.quadrant === 'star' || x.quadrant === 'plow'), 'when every dish sells its share, none is called unpopular: ' + even.items.map((x) => x.id + ':' + x.quadrant).join(', '));

console.log('✓ restaurant Performance uses real 30-day sales, recipe costs, margins and four-quadrant ranking (Kasavana-Smith thresholds)');
