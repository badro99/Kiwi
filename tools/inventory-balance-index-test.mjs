import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const storage = new Map(), prefix = 'kiwi:inventoryLedger:v1:';
let shop = 'one', deny = false, seed = 511;
const random = n => (seed = seed * 16807 % 2147483647) % n;
const localStorage = { getItem:k=>storage.get(k) ?? null,
  setItem(k,v) { if (deny) throw Error('quota'); storage.set(k,v); } };
const window = { localStorage, KiwiEnv:{isReal:()=>true}, KiwiCloudDoc:{currentSlug:()=>shop},
  addEventListener(){}, setTimeout(){}, setInterval(){} };
window.window=window;
const ctx=vm.createContext(window);
vm.runInContext(`
  let splitCount=0;
  const split=String.prototype.split;
  String.prototype.split=function(...args) {
    if(args[0]==='|') splitCount++;
    return split.apply(this,args);
  };
  window.splits=()=>splitCount;
`,ctx);
vm.runInContext(fs.readFileSync(new URL('../assets/inventory-ledger.js',import.meta.url),'utf8'),ctx);
const inv=window.KiwiInventory;
const put=d=>localStorage.setItem(prefix+shop,JSON.stringify(d));
const read=()=>JSON.parse(storage.get(prefix+shop));
const loc=(d,v)=>{const id=String(v||'principal').slice(0,80);return id==='principal'&&d.economatLocationId?d.economatLocationId:id;};
// Original lookup, working from the ordered public snapshot even during a staged append.
function oldBalance(d,snap,item,opts) {
  let total=0;
  const requested=opts.locationId==null?null:loc(d,opts.locationId);
  Object.keys(snap).forEach(k=>{
    const p=k.split('|');
    if(p[0]!==String(item))return;
    if(opts.variantId!=null&&p[1]!==String(opts.variantId))return;
    if(requested!=null&&p[2]!==requested)return;
    total+=+snap[k]||0;
  });
  return Math.round(total*1000)/1000;
}
const items=['a','b','__proto__','2','missing'], variants=['','x','y'], locations=['principal','central','side'];
function compare(staged=false) {
  const d=read(),snap=inv.snapshot();
  const before=JSON.stringify(snap);
  for(const item of items) {
    for(const variantId of [null,...variants]) for(const locationId of [null,...locations]){
      const opts={variantId,locationId};
      assert.equal(inv.balance(item,opts),oldBalance(d,snap,item,opts));
    }
    if(!staged)assert.deepEqual(Array.from(inv.history(item),r=>r.id),d.rows.filter(r=>r.itemId===item).sort((a,b)=>b.occurredTs-a.occurredTs).map(r=>r.id));
  }
  assert.equal(JSON.stringify(inv.snapshot()),before);
  if(!staged)assert.equal(storage.get(prefix+shop),JSON.stringify(d));
}
const row=i=>({id:'m'+i,itemId:items[random(4)],variantId:variants[random(3)],locationId:locations[random(3)],
  qty:(random(20000)-10000)/1000||0.001,cursor:i+1,occurredTs:i+1});
const doc=n=>({rows:Array.from({length:n},(_,i)=>row(i)),economatLocationId:'central',synced:1,
  base:{'a|x|principal':1.234,'a|x|central':-1.233,'a||side':-0.001}});
put(doc(80)); compare();
const opening=inv.ensureOpening('a',12.340,{variantId:'x'});
assert.ok(opening);compare();
inv.reverse(opening); compare();
inv.addMany(append=>{
  for(let i=100;i<104;i++) { append(row(i));compare(true); }
});
compare();
const saved=storage.get(prefix+shop);
deny=true;assert.equal(inv.addMany([row(900)]),null);deny=false;
assert.equal(storage.get(prefix+shop),saved);compare();
put(doc(19));compare(); // Another tab replaced storage, without an event.
shop='two';put({...doc(20),economatLocationId:''});compare();
shop='one';compare();
const full=doc(6000);
full.rows[0]={...opening,cursor:1};
put(full);
inv.addMany(append=>{
  append(row(6001));assert.equal(append.compactionVersion,1); compare(true);
});
assert.equal(read().rows.length,4000);
assert.equal(inv.ensureOpening('a',12.340,{variantId:'x'}),null);
compare();
assert.equal(inv.relieveStorage(),3000);
compare();
for(const n of [10,30,90]){
  put({rows:Array.from({length:n},(_,i)=>({...row(i),itemId:'id'+i}))});
  const start=window.splits();
  for(let pass=0;pass<2;pass++)for(let i=0;i<n;i++)inv.balance('id'+i);
  const visits=window.splits()-start;
  assert.ok(visits<=n,'two sweeps split '+visits+' keys for '+n+' balances');
}
console.log('Inventory balance parity, staging, compaction and bounded key scans passed');
