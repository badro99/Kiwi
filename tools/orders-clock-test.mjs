import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';

const read=file=>fs.readFileSync(new URL('../assets/'+file,import.meta.url),'utf8');
const page=read('pages-pro-spa-starter.js');
const start=page.indexOf('    const rows = inWindow.slice()');
const setup=page.indexOf('    const rowClock =');
const end=page.indexOf('      const when = hh;',start);
assert.ok(start>0 && end>start);
const renderer='(inWindow,lang,zone)=>{'+page.slice(setup<0?start:setup,end)+'return hh; }); return rows; }';
const law={Date,Intl,document:{addEventListener(){}},addEventListener(){},console};
law.window=law;
vm.runInNewContext(read('kit/haptics.js'),law);
const cut=Date.parse('2026-09-20T01:00Z'), dst=Date.parse('2026-10-25T01:00Z');
let seed=123,extra=0;
const random=n=>(seed=seed*16807%2147483647)%n;
for(const withLaw of [false,true]){
  const DTF=withLaw?law.KiwiZoneLaw.DateTimeFormat:Intl.DateTimeFormat;
  let calls=0;
  function counted(...args){calls++;return new DTF(...args);}
  const render=vm.runInNewContext(renderer,{Date,Intl:{DateTimeFormat:counted},
    KiwiZoneLaw:withLaw?{DateTimeFormat:counted}:undefined});
  for(const zone of ['Africa/Casablanca','Africa/El_Aaiun','Europe/Berlin','America/New_York']){
    for(const lang of ['fr','en','ar'])for(const n of [0,8,24,64]){
      const input=Array.from({length:n},(_,i)=>({
        ts:[cut-1,cut,cut+1,dst-1,dst,dst+1][i]??(cut+random(1e9)-500000000),
        amount:i%3===0?-10:15,kind:i%3===0?'refund':'sale'
      }));
      // Prior Orders cell formatter, constructed per ticket.
      const expected=input.slice().sort((a,b)=>b.ts-a.ts).map(s=>new DTF(
        lang==='ar'?'ar-MA-u-nu-latn':lang,{timeZone:zone,hour:'2-digit',minute:'2-digit',hourCycle:'h23'}
      ).format(new Date(s.ts||Date.now())));
      calls=0;
      assert.deepEqual(Array.from(render(input,lang,zone)),expected);
      extra+=Math.abs(calls-(n?1:0));
    }
  }
}
assert.equal(extra,0,'one row clock per nonempty render');
console.log('Orders time text parity, zone law, DST and bounded constructor count passed');
