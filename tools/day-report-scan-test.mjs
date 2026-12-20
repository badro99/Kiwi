import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const source=fs.readFileSync(new URL('../assets/day-report.js',import.meta.url),'utf8');
// Keep the full builder, replacing only the filter with the prior normalize-first implementation.
const loop='(opts.sales || []).forEach(function (raw) {';
const start=source.indexOf(loop,source.indexOf('function build(opts)'));
const end=source.indexOf('/* /api/sale can acknowledge',start);
assert.ok(start>0&&end>start);
const original=source.slice(0,start)+loop+`
      if (raw && (raw.voided || raw.void_ts)) return;
      var s = normSale(raw);
      if (!s || s.voided || s.ts < Math.max(from, num(opts.since)) || s.ts >= b.to) return;
      `+source.slice(end);
class Clock extends Date { static now(){return 1744536645000;} }
function load(code,zone){
  const window={calls:0,addEventListener(){},KiwiConfig:{timezone:zone},
    KiwiLive:{canonicalSaleId:(_,id)=>id==='alias'?'original':id}};
  vm.runInNewContext(code.replace('function normSale(s) {','function normSale(s) { window.calls++;'),{
    window,Date:Clock,document:{addEventListener(){},querySelector:()=>null},localStorage:{getItem:()=>null},
    location:{search:'',pathname:'/dashboard.html'},console
  });
  return window;
}
let seed=2026;
const random=n=>(seed=seed*16807%2147483647)%n;
const store={type:'restaurant',slug:'test'};
for(const [zone,day] of [['Africa/Casablanca','2025-03-01'],['Europe/Berlin','2025-03-29'],['America/New_York','2025-11-01']]){
  const old=load(original,zone),next=load(source,zone);
  const {from,to}=next.KiwiDayReport.dayBounds(day,store.slug);
  for(let trial=0;trial<12;trial++){
    const shiftFrom=trial%2?from-3600000:0, since=trial%3?0:from+5000;
    const times=[from-1,from,from+1,to-1,to,to+1,shiftFrom,shiftFrom-1,since,since-1,0,NaN];
    const sales=Array.from({length:90},(_,i)=>{
      const ts=i<times.length?times[i]:from+random(150000000)-20000000;
      const time=i<times.length?{ts}:[{ts},{ts:String(ts)},{time:new Clock(ts)},{time:new Clock(ts).toISOString()}][random(4)];
      const amount=(random(5000)+1)/100;
      return {...time,saleId:'s'+i,ref:'r'+i,amount,method:i%3?'cash':'card',kind:i%7?'sale':'refund',
        lines:[{itemId:'i'+random(5),name:'Dish',qty:1,total:amount}],
        voided:i>12&&i%13===0,void_ts:i>12&&i%17===0?from:0};
    });
    const row={...sales[1],ts:from+6000,saleId:'original'};
    sales.push(row,{...row,saleId:'alias'},{...row,saleId:'copy'},null);
    const opts={store,day,sales,shiftFrom,since};
    assert.equal(JSON.stringify(next.KiwiDayReport.build(opts)),JSON.stringify(old.KiwiDayReport.build(opts)));
  }
  for(const n of [20,200,2000]){
    const sales=Array.from({length:n},(_,i)=>({ts:from-i,amount:10,id:String(i)}));
    sales.push({time:new Clock(from+1000),amount:2});
    next.calls=0;
    next.KiwiDayReport.build({store,day,sales});
    assert.equal(next.calls,2,'only today and the legacy fallback need normalization');
  }
}
console.log('Complete report parity and normalization bounds passed');
