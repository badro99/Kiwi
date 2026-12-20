import assert from 'node:assert/strict';
import fixture from './recipe-panel-fixture.cjs';

const {w,api,menu,doc,reads,render}=fixture();
let seed=705;
const random=n=>(seed=seed*16807%2147483647)%n;
const fold=v=>String(v??'').trim().toLocaleLowerCase('fr').normalize('NFD').replace(/[\u0300-\u036f]/g,'');
// The old list preferred a direct hit, then the first eligible item in document order.
function oldGet(x) {
  const map=doc.items;
  if (x.id && map[x.id]) return api.get(x.id,'',w.venue);
  const name=fold(x.name);
  const hit=name&&Object.entries(map).find(([key,r])=>!key.trim().startsWith('prep:')&&r?.kind!=='prep'&&fold(r?.itemName)===name);
  return hit?api.get(hit[0],'',w.venue):null;
}
function oldPanel() {
  const panelBook=api.panelBook;
  try { api.panelBook=undefined; return render(); } finally { api.panelBook=panelBook; }
}
for(const n of [6,17,60]){
  menu.cats=[{id:'a',name:'First'},{id:'a',name:'Later'},{id:'b',name:'Other'}];
  menu.items=Array.from({length:n},(_,i)=>({id:'i'+i,name:'Café '+random(4),catId:['a','b','missing'][i%3],price:15}));
  for(let trial=0;trial<4;trial++){
    w.venue='v'+trial;
    doc.items={'prep:one':{itemName:'Cafe 1',portions:2},other:{itemName:'Cafe 0',kind:'prep'}};
    for(let i=0;i<n;i++){
      const key=(random(3)?'old':'i')+i;
      doc.items[key]={itemName:' CAFE '+random(4)+' ',totalCost:1+random(700)/100,updatedAt:10};
    }
    const expected=oldPanel();
    const actual=render();
    assert.equal(actual,expected);
    assert.ok(actual.includes('data-preps'));
    const search=Array.from(actual.matchAll(/data-find-text="([^"]*)"/g),m=>m[1]);
    assert.deepEqual(search,menu.items.map(x=>x.name+' '+(menu.cats.find(c=>c.id===x.catId)?.name||'')));
    const book=api.panelBook?.(w.venue);
    if(book)for(const x of menu.items)assert.deepEqual(book.get(x.id,x.name),oldGet(x));
  }
  doc.items={};
  delete menu.cats;
  const expected=oldPanel();
  assert.equal(render(),expected,'empty recipe book and missing categories');
  assert.equal(reads.menu,1,'one menu read per panel');
  assert.equal(reads.recipes,1,'one recipe index per panel');
  doc.items=Object.fromEntries(menu.items.map(x=>[x.id,{itemName:x.name,totalCost:3}]));
  render();
  assert.equal(reads.menu+reads.recipes,2,'costed list reads each document once');
}
console.log('Indexed lookup, category order, venue changes and bounded panel reads passed');
