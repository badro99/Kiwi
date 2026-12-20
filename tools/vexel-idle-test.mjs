import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

// A mutation delivered after a refresh schedules the same observer as in enable().
let seed = 139, writes = 0, mutations = 0, pending, locale, mix, partial, scans = 0, sales;
const random = n => (seed = seed * 16807 % 2147483647) % n;
const nodes = {}, events = {};
function element() {
  let text = '';
  const attrs = {};
  const node = {
    dataset: new Proxy({}, { set(obj,k,v) { writes++; obj[k]=v; return true; } }),
    style: {}, querySelector: s => nodes[s], querySelectorAll: () => [],
    get textContent() { return text; },
    set textContent(v) { text = String(v); mutations++; writes++; },
    set innerHTML(v) { this.textContent = v; },
    appendChild(n) { this.textContent += n.textContent; },
    getAttribute: k => attrs[k] ?? null,
    setAttribute(k,v) { writes++; attrs[k] = String(v); },
    removeAttribute(k) { if (k in attrs) { writes++; delete attrs[k]; } }
  };
  for (const key of ['dir','title']) Object.defineProperty(node,key,{
    get: () => attrs[key] || '', set: v => node.setAttribute(key,v)
  });
  return node;
}
const data = id => nodes['[data-' + id + ']'] ||= element();
const vx = id => data('vexel-' + id);
for (const id of ['goal-target','goal-current','goal-fill','goal-pct','goal-rest','client-value',
  'client-pct','client-arc','client-chart-title','client-caption','client-delta','service-sub']) vx(id);
const svg = vx('client-chart-title').ownerSVGElement = element();
const rings = nodes['.vexel-rings'] = element();
nodes['.vexel-goals-card'] = element();
const document = { body: {classList:{contains:()=>true}}, querySelector:s=>nodes[s],querySelectorAll:()=>[],
  createElement:element,createTextNode:textContent=>({textContent}),addEventListener:(k,fn)=>{events[k]=fn;} };
const window = { KiwiI18n:{getLang:()=>locale}, KiwiDateRange:{clientMix:()=>mix,getDateRange:()=>'hier'},
  KiwiEnv:{isReal:()=>true}, KiwiSales:{list:()=>sales}, KiwiChannelSales:{rings(ids,rows){scans+=rows.length;return ['counter'];},appName:()=> 'Counter'},
  KiwiSalesHistory:{channels:()=>({partial,amounts:{counter:1},total:1})} };
const source = fs.readFileSync(new URL('../assets/design-vexel-layout.js',import.meta.url),'utf8');
vm.runInNewContext(source.replace('  start();',`
  state.active = true; scheduleBackfill = function(){};
  window.run = refresh; window.invalidate = scheduleRefresh;
  window.copy = [GOAL_STR, CLIENT_STR, SERVICE_STR];
`),{document,window,requestAnimationFrame:fn=>{pending=fn;return 1;}});
const [goals,clients,service] = window.copy;
function frame(fn) {
  pending = null; writes = mutations = 0;
  fn();
  if (mutations) window.invalidate();
}
// Final values produced by the old two-pass target and empty-ring writes.
function reference(amount,mode) {
  const g=goals[locale], c=clients[locale], unset=mode===0;
  let target=unset?'':'/ '+amount, title='';
  if (mode===2) { target='/ '+amount+' · '+g.short; title=g.suggested; }
  const known=mix?.visitors>0, none=mix?.visitors===0;
  const count=known?String(mix.regulars):none?'0':'·';
  const ratio=known?Math.min(1,mix.regulars/mix.visitors):0;
  let pct=known?Math.round(ratio*100)+' %':'·';
  if (none) pct='';
  const total=mix?.visitors;
  const name=!known?'':({en:count+' of '+total+' customers seen had come before · ',
    fr:count+' clients déjà venus sur '+total+' clients vus · ',
    ar:count+' من '+total+' من العملاء سبق أن زاروا · '})[locale]+pct;
  const circ=2*Math.PI*48;
  return [target,title,unset?'': '50',unset?service[locale].goalUnset:'20% '+g.reached,
    unset?'0%':'20%',unset?'':g.rest+' '+(amount-50)+(locale==='ar'?' درهم':' MAD'),
    count,known?c.of.replace('{n}',total):none?c.none:'',pct,name,known?null:'true',
    (known?(ratio*circ).toFixed(2):'0')+' '+circ.toFixed(2),'ltr','ltr'];
}
let repeatWrites=0;
for (const n of [2000,20000,100000]) {
  sales=Array(n); let idle=0;
  for (locale of ['fr','en','ar']) for (const mode of [0,1,2]) for (partial of [true,false]) {
    for (mix of [null,{visitors:0},{visitors:random(60)+1,regulars:random(60)}]) {
      const amount=100+random(850);
      data('goal-label').dataset={goalAmount:String(amount),goalUnset:mode===0,goalSuggested:mode===2};
      data('hero-amount').textContent='50 MAD'; data('goal-pct').textContent='20%'; data('goal-fill').style.width='20%';
      frame(window.run);
      const text=id=>vx(id).textContent;
      assert.deepEqual([text('goal-target'),vx('goal-target').title,text('goal-current'),text('goal-pct'),
        vx('goal-fill').style.width,text('goal-rest'),text('client-value'),text('client-caption'),text('client-pct'),
        text('client-chart-title'),svg.getAttribute('aria-hidden'),vx('client-arc').getAttribute('stroke-dasharray'),
        vx('client-value').dir,vx('client-delta').dir],reference(amount,mode));
      assert.equal(rings.textContent==='…',partial);
      frame(window.run); repeatWrites+=writes;
    }
  }
  scans=0;
  while (pending && idle<60) { frame(pending); idle++; }
  console.log(n,'sales, idle frames and rows handed to rings:',idle,scans);
}
assert.equal(repeatWrites,0,'unchanged refresh writes');
assert.equal(scans,0,'idle observer must settle');
events['kiwi:history-ready']();
assert.ok(pending,'history completion refreshes even without a DOM mutation');
frame(pending);
assert.equal(scans,100000);
console.log('Vexel goal, client and history parity passed');
