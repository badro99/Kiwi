import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { optionChoiceIds } from '../functions/api/_rules-option-ids.js';

// Reference before the empty-text fast path.
const fold = (v) => String(v == null ? '' : v).trim().toLocaleLowerCase('fr').normalize('NFD').replace(/[̀-ͯ]/g, '');
const listOf = (v) => (Array.isArray(v) ? v : []);

function oldIds(line, recipes) {
  const book = recipes || {};
  const out = [];
  const seen = new Set();
  let structured = false;
  const add = (raw) => {
    const id = String(raw == null ? '' : raw);
    if (!id) return;
    structured = true;
    if (!seen.has(id) && book['opt:' + id]) { seen.add(id); out.push(id); }
  };
  if (!line) return out;
  listOf(line.opts).forEach((o) => { if (o) add(o.c || o.choiceId); });
  listOf(line.optionIds).forEach(add);
  listOf(line.options).forEach((o) => { if (o) add(typeof o === 'object' ? o.id : o); });
  listOf(line.optionChoices).forEach((o) => { if (o && (o.choiceId || o.id)) add(o.choiceId || o.id); });
  if (structured) return out;
  const wanted = [];
  listOf(line.optionChoices).forEach((o) => { if (o && o.label) wanted.push({ group: String(o.group || ''), name: fold(o.label) }); });
  const text = typeof line.optionText === 'string' ? line.optionText : (typeof line.options === 'string' ? line.options : '');
  if (!wanted.length && text) {
    text.split(/\s*·\s*/).forEach((part) => {
      const at = part.indexOf(':');
      if (at > 0) wanted.push({ groupName: fold(part.slice(0, at)), name: fold(part.slice(at + 1)) });
    });
  }
  const keys = Object.keys(book).filter((k) => k.indexOf('opt:') === 0 && book[k]);
  wanted.forEach((w) => {
    const hits = keys.filter((k) => {
      const r = book[k];
      if (fold(r.name) !== w.name) return false;
      return w.group ? String(r.group || '') === w.group : fold(r.groupName) === w.groupName;
    });
    const id = hits.length === 1 ? hits[0].slice(4) : '';
    if (id && !seen.has(id)) { seen.add(id); out.push(id); }
  });
  return out;
}

let seed=47;
const random=n=>(seed=seed*16807%2147483647)%n;
const recipes={dish:{status:'complete',yield:1,lines:[{stock:'base',ing:'base',qty:1,stockQty:1}]}};
const ingredients=[{id:'base',useCost:4}];
for(let i=0;i<12;i++){
  const id='x'+i;
  ingredients.push({id,useCost:(random(100)+1)/10});
  recipes['opt:'+id]={status:'complete',kind:'option',yield:1,name:i<2?'Café':'Name '+i,group:'g',groupName:'Choix',
    lines:[{ing:id,stock:id,qty:0.25,stockQty:0.25}]};
}
const sales=Array.from({length:80},(_,i)=>{
  const id='x'+random(15);
  const fields=[{}, {optionText:' '}, {optionIds:[id,id]}, {opts:[{c:id}]}, {options:[{id}]},
    {optionChoices:[{group:'g',label:'Name 2'}]}, {options:'Choix : cafe'}, {optionText:'Choix : Name 3 · Choix : Name 3'},
    {optionChoices:[{choiceId:'unknown',label:'Name 2'}]}, {optionText:'malformed'}][i%10];
  const line={itemId:'dish',name:'Dish',qty:1+random(4),total:50,...fields};
  assert.deepEqual(optionChoiceIds(line,recipes),oldIds(line,recipes));
  return {id:'sale'+i,ref:'ref'+i,ts:1700000000000+i,amount:50,lines:[line]};
});
function results(reference) {
  const mem=new Map();
  const window={KiwiStore:{define:()=>({get:()=>({recipes,ingredients}),subscribe(){}})},
    KiwiEnv:{isReal:()=>true},KiwiCloudDoc:{currentSlug:()=>'sample'},addEventListener(){},
    localStorage:{getItem:k=>mem.get(k)??null,setItem:(k,v)=>mem.set(k,v)},setTimeout(){},setInterval(){},oldIds};
  window.window=window;
  const ctx=vm.createContext(window);
  for(const file of ['inventory-ledger','cost','inventory-consumption']){
    let code=fs.readFileSync(new URL('../assets/'+file+'.js',import.meta.url),'utf8');
    if(reference)code=code.replace('/* GENERATED SHARED KiwiOptionIds END */','KiwiOptionIds.optionChoiceIds=oldIds;');
    vm.runInContext(code,ctx);
  }
  const lines=()=>window.KiwiCost.ledger(sales).lines.map(l=>[l.unit,l.cost,l.src]);
  const priced=lines();
  sales.forEach(s=>window.KiwiInventoryConsumption.record(s));
  const moves=window.KiwiInventory.history();
  assert.equal(priced.length,sales.length);
  assert.ok(priced[0][0]>0 && priced[5][0]>priced[0][0]);
  assert.ok(moves.length>sales.length);
  return JSON.stringify([priced,moves,lines()]);
}
assert.equal(results(false),results(true),'same prices, ordered movements and costs after consumption');
for(const n of [80,300,1200]){
  let scans=0;
  const book=new Proxy(Object.fromEntries(Array.from({length:n},(_,i)=>['opt:'+i,{}])),{
    ownKeys(target){ scans++; return Reflect.ownKeys(target); }
  });
  for(const line of [{},{optionText:'invalid'},{options:[]},{optionIds:['1']}])optionChoiceIds(line,book);
  assert.equal(scans,0,'no option book enumeration without a label');
}
console.log('Plain, structured and textual choices, cost and consumption parity passed');
