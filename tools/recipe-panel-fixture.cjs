'use strict';
const fs = require('node:fs');
const vm = require('node:vm');
const source = require('./menu-workspace-test-source.cjs');

// Execute the real panel without navigating or loading the rest of the dashboard.
module.exports = function fixture() {
  const reads = { recipes:0, menu:0, sales:0, refunds:0 };
  const doc = { items:{} }, menu = { items:[], cats:[] };
  const w = {
    KiwiStore:{ define:()=>({get(){ reads.recipes++; return JSON.parse(JSON.stringify(doc)); },subscribe(){}}) },
    KiwiVenue:{getVenue:()=>w.venue},venue:'one',
    KiwiMenuStore:{data(){ reads.menu++; return JSON.parse(JSON.stringify(menu)); }},
    KiwiSales:{list(){ reads.sales++;return [{ts:Date.now(),lines:[{itemId:'id0',qty:5}]}]; }},
    KiwiRefunds:{list(){ reads.refunds++;return []; }},
    document:{addEventListener(){},documentElement:{},getElementById:()=>({}),querySelector:s=>s==='#rmw-shell-css'?{}:null},
    Kiwi:{handlers:{}},addEventListener(){}
  };
  w.window=w;
  require('./catalog-kit.cjs').page(w);
  const ctx=vm.createContext(w);
  vm.runInContext(fs.readFileSync(require.resolve('../assets/restaurant-recipes.js'),'utf8'),ctx);
  const code=source();
  const end=code.indexOf('  bind();\n  document.addEventListener');
  vm.runInContext(code.slice(0,end)+'window.panel=recipesPanel;})();',ctx,{
    importModuleDynamically:async()=>{throw Error('no optional toolbar in this fixture');}
  });
  const render=()=>{
    for(const k in reads)reads[k]=0;
    return w.panel();
  };
  return {w,api:w.KiwiRestaurantRecipes,menu,doc,reads,render};
};
