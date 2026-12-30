import assert from 'node:assert/strict';
import fixture from './recipe-panel-fixture.cjs';

const {api,menu,doc,reads,render}=fixture();
let seed=341;
const random=n=>(seed=seed*16807%2147483647)%n;
// The old panel always requested full metrics, including seven days of sales.
function oldPanel() {
  const summary=api.panelMetrics;
  try { api.panelMetrics=(x,r,v)=>api.metrics(x,r,v); return render(); }
  finally { api.panelMetrics=summary; }
}
for(const n of [4,17,50]) {
  menu.items=Array.from({length:n},(_,i)=>({id:'id'+i,name:'Café '+i,price:random(200)}));
  for(let trial=0;trial<5;trial++){
    doc.items={};
    for(const [i,x] of menu.items.entries()){
      if(trial===1&&i%3===0)continue;
      const totalCost=[0,'',null,'1,005',0.001,random(10000)/1000][random(6)];
      const ingredients=trial%2?[{name:'a',price:trial===1?undefined:2.22,qty:1}]:[];
      doc.items[i%4?x.id:'legacy'+i]={itemName:'CAFE '+i,totalCost,ingredients,portions:2};
    }
    const expected=oldPanel();
    assert.equal(render(),expected,'same HTML for incomplete, mixed and name-matched dishes');
  }
  doc.items=Object.fromEntries(menu.items.map(x=>[x.id,{itemName:x.name,totalCost:random(8000)/1000+0.001}]));
  const expected=oldPanel();
  assert.equal(reads.sales,1,'the full panel reads the sales once, however many dishes it shows');
  assert.equal(render(),expected);
  assert.equal(reads.sales+reads.refunds,0,'typed-only panel must skip both ledgers');
  assert.equal(api.metrics(menu.items[0],api.get('id0')).sold,5,'full metrics still calculate units sold');
}
console.log('Recipe panel parity and zero sales reads for typed-only costs passed');
