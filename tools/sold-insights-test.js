#!/usr/bin/env node
const coreTestSource = require('./core-test-source.cjs');
const retailSource = require('./pos-retail-test-source.cjs');
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const ROOT = path.resolve(__dirname, '..');
let pass = 0; const fail = [];
function ok(name, yes) { if (yes) pass++; else fail.push(name); }

const products = [
  { id:'shirt', name:'Chemise', categoryId:'tops' },
  { id:'jean', name:'Jean', categoryId:'bottoms' },
  { id:'belt', name:'Ceinture', categoryId:'accessories' },
];
const stocks = { shirt:4, jean:8, belt:1 };
const window = {
  KiwiBoutiqueCatalog: {
    listCategories: () => [{id:'tops',name:'Hauts'},{id:'bottoms',name:'Bas'},{id:'accessories',name:'Accessoires'}],
    listProducts: () => products.map(p => ({...p})),
    listVariants: id => [{ stock:stocks[id] }],
  },
  addEventListener() {},
};
const context = { window, document:{ getElementById(){return null;} }, localStorage:{getItem(){return null;}}, console, Date, Intl, Number, String, Math, Set, Array, Object, JSON, Promise, fetch:undefined, setTimeout(){} };
vm.createContext(context);
vm.runInContext(retailSource(coreTestSource.readFileSync(path.join(ROOT,'assets','sold-insights.js'),'utf8')), context);

const now = Date.now();
const sales = [
  { ref:'A', ts:now-1000, amount:700, lines:[{name:'Chemise M',qty:2,total:400},{name:'Jean 40',qty:1,total:300}] },
  { ref:'B', ts:now-2000, amount:450, lines:[{name:'Chemise L',qty:1,total:200},{name:'Ceinture TU',qty:1,total:250}] },
  { ref:'B', ts:now-2000, amount:450, lines:[{name:'Chemise L',qty:1,total:200},{name:'Ceinture TU',qty:1,total:250}] }, // replay
];
const a = window.KiwiSoldInsights.analyze(sales, 7);
ok('counts distinct tickets', a.tickets === 2);
ok('deduplicates server/local replay', a.units === 5);
ok('ranks real products', a.products[0] && a.products[0].name === 'Chemise' && a.products[0].qty === 3);
ok('maps product category', a.categories.some(c => c.name === 'Hauts' && c.qty === 3));
ok('finds products bought together', a.pairs.some(p => p.a === 'Chemise' && p.b === 'Jean' && p.count === 1));
ok('carries current stock', a.products.find(p => p.name === 'Ceinture').stock === 1);

const dated = [
  { ref:'D1', ts:new Date(2026,8,10,9,30).getTime(), amount:100, lines:[{name:'Chemise',qty:1,total:100}] },
  { ref:'D2', ts:new Date(2026,8,11,18,45).getTime(), amount:200, lines:[{name:'Jean',qty:1,total:200}] },
  { ref:'D3', ts:new Date(2026,8,12,0,1).getTime(), amount:300, lines:[{name:'Ceinture',qty:1,total:300}] },
];
const exact = window.KiwiSoldInsights.analyze(dated, { from:'2026-09-11', to:'2026-09-11' });
ok('exact calendar day includes the whole selected day', exact.tickets === 1 && exact.sales[0].ref === 'D2');
const whole = window.KiwiSoldInsights.analyze(dated, { from:'2026-09-11', to:'2026-09-11' });
ok('a finished day is compared with the whole day before', whole.previousTickets === 1);
const period = window.KiwiSoldInsights.analyze(dated, { from:'2026-09-10', to:'2026-09-11' });
ok('calendar period includes both endpoints and excludes the next day', period.tickets === 2 && period.revenue === 300);
{
  /* « Aujourd'hui » est la journée d'activité, pas les dernières 24 h : à
     17 h 29 il montrait encore la vente d'hier à 18 h 57. */
  const mid = new Date(); mid.setHours(0, 0, 0, 0);
  const todayOnly = window.KiwiSoldInsights.analyze([
    { ref:'Y', ts:mid.getTime() - 60000, amount:200, lines:[{name:'Jean',qty:1,total:200}] },
    { ref:'T', ts:Date.now() - 1, amount:100, lines:[{name:'Chemise',qty:1,total:100}] },
  ], 1);
  ok('Aujourd\'hui excludes yesterday evening', todayOnly.tickets === 1 && todayOnly.sales[0].ref === 'T');
  /* La journée en cours se compare à hier à la même heure, jamais à tout hier. */
  const passed = Date.now() - todayOnly.from, before = new Date(todayOnly.from); before.setDate(before.getDate() - 1);
  const sale = (ref, ts) => ({ ref, ts, amount:200, lines:[{name:'Jean',qty:2,total:200}] });
  const fair = window.KiwiSoldInsights.analyze([sale('E', before.getTime() + passed - 1), sale('L', Math.min(todayOnly.from - 1, before.getTime() + passed + 60000)), sale('T', Date.now() - 1)], 1);
  ok('today is compared with yesterday at the same hour', fair.previousTickets === 1 && fair.products[0].delta === 0);
}

const src = retailSource(coreTestSource.readFileSync(path.join(ROOT,'assets','sold-insights.js'),'utf8'));
const venues = retailSource(coreTestSource.readFileSync(path.join(ROOT,'assets','venues.js'),'utf8'));
const caisse = retailSource(coreTestSource.readFileSync(path.join(ROOT,'assets','pos-boutique.js'),'utf8'));
ok('dashboard reads existing KiwiSales ledger', /KiwiSales\.list/.test(src));
ok('cashier backfills authenticated store feed', /api\/feed\?merchant=/.test(src) && /credentials:'same-origin'/.test(src));
{
  /* Une vente sortie des livres reste dans le journal de la caisse, marquée
     voided : le vrai panneau « Vendus » est rendu sur ce journal, sans elle. */
  const journal = { s: [
    { ref:'V1', ts:now-3000, amount:100, lines:[{name:'Chemise M',qty:1,total:100}] },
    { ref:'V2', ts:now-4000, amount:300, voided:true, lines:[{name:'Jean 40',qty:1,total:300}] },
  ] };
  const tillWin = { ...window, addEventListener() {} };
  const panel = { innerHTML:'', querySelectorAll(){ return []; }, querySelector(){ return null; } };
  const tillCtx = { ...context, window:tillWin,
    document:{ getElementById(){ return {}; }, documentElement:{ lang:'fr' } },
    localStorage:{ getItem:(k) => (k === 'kiwi:bqDay' ? JSON.stringify(journal) : null) } };
  vm.createContext(tillCtx);
  vm.runInContext(retailSource(coreTestSource.readFileSync(path.join(ROOT,'assets','sold-insights.js'),'utf8')), tillCtx);
  tillWin.KiwiSoldInsights.renderTill(panel);
  ok('cashier skips sales voided in its local journal', panel.innerHTML.includes('Chemise') && !panel.innerHTML.includes('Jean'));
}
ok('cashier rejects a differently stamped local journal', /b\.m\s*&&\s*slug\(\)\s*&&\s*b\.m\s*!==\s*slug\(\)/.test(src));
ok('dashboard nav sits after returns', /nav:\s*'returns'[\s\S]{0,300}nav:\s*'sold'/.test(venues));
ok('cashier has Vendus panel', /data-bq-view="vendus"/.test(caisse) && /data-bq-panel="vendus"/.test(caisse));
ok('dashboard keeps only its page-level Vendus title', /\(owner\?'':'<h1>'\+L\('Vendus','Sold','المباع'\)\+'<\/h1>'\)/.test(src));
ok('recommendations are evidence gated', /pairs\[0\][\s\S]{0,80}count\s*>=\s*2/.test(src));
ok('cashier component owns KPI and empty-state layout', /\.ksold \.kx-kpi-strip\{display:grid/.test(src) && /\.ksold \.kx-empty \.ico svg\{display:block;width:22px;height:22px/.test(src));
ok('Vendus exposes exact-day and period calendar modes', /data-ksold-mode="day"/.test(src) && /data-ksold-mode="range"/.test(src) && /type="date"/.test(src));
ok('Maison and boutique tills rerender their actual panel root', /renderTillNoFetch\(root\)/.test(src) && !/closest\('\[data-bq-panel="vendus"\]'\)/.test(src));

if (fail.length) { fail.forEach(x => console.log('  ✗ '+x)); process.exit(1); }
console.log('  ✓ Vendus ('+pass+' contrôles : historique existant, produits, catégories, paniers, stock, isolation, recommandations)');
