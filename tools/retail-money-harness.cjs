// Real named declarations; browser/network/storage edges are explicit stubs.
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const sharedRules = require('./shared-rules-source.cjs');
const { declaration } = require('./js-declarations.cjs');
const { inlineRegister } = require('./pos-retail-test-source.cjs');   /* the till's register day lives in pos-<till>/register.js: read it back in place */
const KiwiMoney = require('../assets/money-cents.js');
const ROOT = process.env.KIWI_ROOT || path.resolve(__dirname, '..');
function source(file) {
  return inlineRegister(fs.readFileSync(path.join(ROOT,file),'utf8')).replace(/^(?:import .*;\n)+/,'').replace(/\nexport \{[^\n]+\};\n$/,'')
    .replace(/^[\s\S]*?\(function \(\) \{\s*['"]use strict['"];?/, '').replace(/\}\)\(\);\s*$/, '');
}
function load(c,file,names) { vm.runInContext(sharedRules(source(file))+'\n'+names.map(name=>declaration(source(file),name)).join('\n')+'\nObject.assign(globalThis,{'+names.join(',')+'});',c,{filename:file}); }
const TS=Date.parse('2026-10-22T12:00:00Z');
const DELIVERY_CARD={name:'Test',phone:'0600000000',city:'Casablanca',address:'Test'};
function world(vertical) {
  const prefix=vertical==='maison'?'mz':'bq', nodes=new Map(), storage=new Map(), timers=[], events=[];
  const no=()=>{};
  function element(attrs={}) {
    let html='';
    const el={...attrs,dataset:{},style:{},value:'',textContent:'',disabled:false,hidden:false,
      classList:{add:no,remove:no,toggle:no,contains:()=>true},focus:no,select:no,closest:()=>({classList:{contains:()=>true}})};
    Object.defineProperty(el,'innerHTML',{get:()=>html,set(value){html=String(value);if(el.isPanel)nodes.clear();
      for(const tag of html.matchAll(/<([\w-]+)\b([^>]*)>/g)){
        const child=element();child.tag=tag[1];
        for(const [,key,value]of tag[2].matchAll(/([\w-]+)="([^"]*)"/g)){
          child[key]=value;if(key.startsWith('data-'))child.dataset[key.slice(5).replace(/-([a-z])/g,(_,c)=>c.toUpperCase())]=value;
        }
        if(/\bdisabled(?:\s|$)/.test(tag[2]))child.disabled=true;
        nodes.set(child.id||'node'+nodes.size,child);
      }
    }}); return el;
  }
  const panel=element({isPanel:true}), exchange=element({isPanel:true});
  const $=s=>s===`#${prefix}-paym`?panel:s===`#${prefix}-exchm`?exchange:nodes.get(s.replace(/^#/,''))||null;
  const $$=s=>{const m=/^\[([\w-]+)\]$/.exec(s);return m?[...nodes.values()].filter(n=>Object.hasOwn(n,m[1])):[];};
  class Clock extends Date { constructor(...args){super(...(args.length?args:[TS]));} static now(){return TS;} }
  const c=vm.createContext({console,Date:Clock,Math,Number,String,Array,Object,Map,Set,JSON,Promise,KiwiMoney,M:KiwiMoney,
    root:{},$, $$,setTimeout:fn=>{timers.push(fn);return 1;},clearTimeout:no,
    /* assets/retail-avance.js : les imports partagés de l'encaissement (modes de God mode, Avance, Compte client) */
    retailModes:()=>({avance:true,credit:false,virement:true,cheque:true,livraison:true}),heldUntilText:()=>'',accountOptionHtml:()=>'',avanceOptionHtml:()=>'',dropOffMethods:no,
    localStorage:{getItem:k=>storage.get(k)??null,setItem:(k,v)=>storage.set(k,String(v))},navigator:{onLine:false},
    SALES:[],AVOIRS:[],P:{},state:{},STAFF:{caissiere:{name:'Test'}},bqOutstandingCents:0,
    renderEchanges:no,icons:no,openVeil:no,closeVeil:no,toast:no,persistDay:no,persistAvoirs:no,bqSaveProvisional:no,renderAll:no,
    // « Vendu par » (pos-boutique/seller-pick.js) : option éteinte, caisse hors design 2027.
    bqKitSkin:()=>false,sellerPickOn:()=>false,mountSellerPick:no,
    creditIntent:()=> 'test-intent',IS_DEMO:true,activeAvoirs:()=>c.AVOIRS.filter(a=>a.balance>0),avoirExpired:()=>false,
    mt:s=>s,printReceiptNow:(...args)=>events.push(['print',...args]),fmtMAD:n=>String(n),fmtDayY:()=>'',fmtValidUntil:()=>'',esc:s=>String(s??''),
    sizesOf:()=>['TU'],merchantSlug:()=> 'test-shop',rayonOf:()=>'',lineDeal:ln=>({price:ln.promoPrice}),
    depotOn:()=>false,artOf:()=>'',colorDot:()=>'',colorLabel:()=>'',saleClient:()=>({id:'customer',name:'Test'}),
    findSale:id=>c.SALES.find(s=>s.id===id),newSaleId:()=> 'new-sale',
    // The cheque sheet is a lazy module (pos-boutique/cheque-sheet.js, tools/cheques-test.mjs): absent here, a cheque settles as before.
    CQ:null,
    // The recipient form of a delivery part is a browser edge: it submits a
    // filled card at once, and the real done() → settle() books the money.
    bqDeliveryCard:(el,o)=>o.done({...DELIVERY_CARD}),mzDeliveryCard:(el,o)=>o.done({...DELIVERY_CARD},{}),
    // The drawer pulse is hardware (pos-maison/drawer.js, tools/maison-drawer-test.mjs): recorded, never sent.
    mzKickForCash:(parts)=>{events.push(['drawer',parts.some(p=>p.m==='espèces')]);return Promise.resolve(null);},
    // The discount sent with a sale is pure (pos-maison/sale-discount.js): the real one runs here.
    mzSaleDiscount:require('../assets/pos-maison/sale-discount.js').mzSaleDiscount,
    // The gift-ticket option of the payment sheet (pos-boutique/gift-ticket.js) is a browser edge, off here.
    giftTicket:()=>null,
    // « La cliente paie » under an exchange difference (pos-boutique/exch-cut.js): a browser edge; tests drive its onPay.
    mountExchCut:(host,o)=>{c.__exchCut=o;},_bqKey:null,cutFields:require('../assets/pos-boutique/exch-cut.js').cutFields,
    RETURN_LOG:[],bqShift:null,retainDays:()=>7,windowDays:()=>7,outsideWindow:()=>false,ozonConnected:()=>false,ozonCities:()=>[],clById:id=>({id,name:'Test'}),
  });c.window=c;c.KiwiLive={saleIdFor:({id})=>id};
  // The real shared modules of the till (exports stripped), not stubs: the paid-share allocation and the till clock.
  const moduleSource=f=>fs.readFileSync(path.join(ROOT,f),'utf8').replace(/^export /gm,'');
  vm.runInContext(moduleSource('assets/pos-boutique/paid-share.js')+'\nObject.assign(globalThis,{paidCents,lineBudgets});',c);
  vm.runInContext(moduleSource('assets/pos-boutique/till-clock.js')+'\nObject.assign(globalThis,{tillNow,tillDate});',c);
  // « Corriger le paiement » relu à chaque lecture du serveur (pos-boutique/method-fix.js, tools/sale-method-till-test.mjs): the real one.
  vm.runInContext(moduleSource('assets/pos-boutique/method-fix.js')+'\nObject.assign(globalThis,{applySaleMethods});',c);
  // The loyalty reward of both shop tills (assets/retail-reward.js), the real one: an import the harness strips.
  vm.runInContext('(()=>{const wordMatcher=(w)=>KiwiLoyaltyRules.wordMatcher(w);'+moduleSource('assets/retail-reward.js').replace(/^import .*$/gm,'')+'\nObject.assign(globalThis,{rewardFits,dropEmptyReward});})();',c);
  // The supermarket's modules (weights, words, money given back): the real pure ones; this bench is not a supermarket.
  vm.runInContext('(()=>{'+moduleSource('assets/pos-boutique/by-weight.js').replace(/^import .*$/gm,'')+'\nObject.assign(globalThis,{basePid,isWeighed,wireLine,unwireLine,plainSize,moveKilos,weighedInject,weighedPromo});})();',c);
  Object.assign(c,{isMarket:()=>false,saySize:s=>s,walkIn:()=>'Cliente de passage'});
  vm.runInContext('(()=>{const noReturn=()=>false;'+moduleSource('assets/pos-boutique/market-refund.js').replace(/^import .*$/gm,'')+'\nglobalThis.mkRefund={refundRows,refundTotals,refundReportRows,refundJournal,refundedSum,withRefunds};globalThis.marketReturns=marketReturns;})();',c);
  c.mkRet=()=>null;
  c.readDayRows=async()=>null;
  // The maison credit sheet (pos-maison/avoir-sheet.js) is a browser edge like the delivery card: its real
  // refusal rule and code cleaning run here, and a valid code reaches the real ctx.lookup → ctx.apply of checkout.js.
  vm.runInContext('(()=>{'+moduleSource('assets/pos-maison/avoir-sheet.js')+'\nglobalThis.__avoirSheet={refusal,cleanCode};globalThis.codeKey=codeKey;})();',c);
  c.mzAvoirSheet=(el,ctx)=>{const form=element({id:'mz-av-code-form'}),input=element({id:'mz-av-code'});nodes.set(input.id,input);nodes.set(form.id,form);
    let done=false;form.onsubmit=async()=>{if(done)return;const S=c.__avoirSheet,av=await ctx.lookup(S.cleanCode(input.value));
      if(S.refusal(av,{expired:ctx.expired,active:ctx.active,untilOf:ctx.untilOf}))return;done=true;ctx.apply(av);};};
  const core=`assets/pos-${vertical}.js`, checkout=`assets/pos-${vertical}/checkout.js`;
  load(c,`assets/pos-${vertical}/sales.js`,['shelf']);
  if(vertical==='boutique')load(c,core,['pvPaired','pvReal','canonicalPid']);
  if(vertical==='boutique')vm.runInContext(source('assets/pos-boutique/pack-out.js').replace('export function','function')+'\nglobalThis.packOut=packOut;',c);   // the import the harness strips
  if(vertical==='boutique'||vertical==='maison')load(c,'assets/pos-boutique/z-split.js',['zOther','zMine','zShown','zTill','zElseReturn','zElsewhere','zFloorFrom','zCounted','zFresh','zIsDelivery','zSplitParts','zSalesFor','zSentParts','zHoldsStock','zIsCollection','zRowKind','zAway','zCollected','zDrawerCash','zDrawerMoves','zDrawerRows']);
  load(c,core,['lineBase','lineUnit','lineTotal','rewardDiscount',...(vertical==='maison'?['isConsigned','consignedOf','lineShelf']:[]),'ticketTotals',
    'RETAIN_DAYS','srvMethod','remoteLine',...(vertical==='boutique'?['retDayKey','retShiftDay','remoteMoney']:[]),'syncReturnSales','bqLineTotals','bqFoldBasket','BQ_SRV_METHOD','bqPaymentParts','bqPaymentMethod','originalSalePayload',
    'businessDayKey','isToday','bqClosedFloor','inService','shopToday','salesToday','notCashedOf',...(vertical==='maison'?['cashedOf']:[]),'caToday','bqMoneyParts','bqDayTotals','bqZJournal']);
  load(c,'assets/pos-boutique/receipt-doc.js',['isGiftCode','creditWord','creditLeft']); vm.runInContext('(()=>{'+source('assets/pos-boutique/ticket-scan.js').replace(/^export /gm,'')+'\nglobalThis.bonCode=bonCode;})();',c);   // a voucher or a gift card: same register, its own word
  load(c,checkout,['lineReturnedQty','lineAvailableQty','pickedQty','markLineReturned','paidAmount','paidUnit','doAvoir','openExchSummary','openPay',...(vertical==='boutique'?['recordDeliveryCash']:[])]);
  const api={c,prefix,nodes,storage,timers,events,panel,exchange,$,$$};
  api.start=(amount,extra={})=>{api.receipts=[];timers.length=0;c.openPay({title:'Test',subtitle:'Test',amount,customerId:'customer',sale:{id:'sale'},
    onPaid:(parts,meta)=>{api.receipts.push({parts:JSON.parse(JSON.stringify(parts)),meta});return {};},...extra});};
  api.click=s=>{const el=$(s);if(!el||typeof el.onclick!=='function')throw Error('Missing button '+s);if(!el.disabled)el.onclick();};
  api.part=(amount,method='cash',given=amount)=>{
    const input=$(`#${prefix}-split-in`);if(input){input.value=String(amount);input.oninput();}
    const m=$$(`[data-${prefix}-m]`).find(n=>n.dataset[prefix+'M']===(method==='cash'?'especes':method==='card'?'carte':method));
    if(!m)throw Error('Missing tender '+method);m.onclick();
    if(method==='cash'){const n=$(`#${prefix}-cash-in`);n.value=String(given);n.oninput({target:n});api.click(`#${prefix}-cash-ok`);}
    else if(method==='card'){while(timers.length)timers.shift()();api.click(`#${prefix}-card-ok`);}
    else if(method==='virement'||method==='cheque')api.click(`#${prefix}-external-ok`);
  };
  api.voucher=code=>{const m=$$(`[data-${prefix}-m]`).find(n=>n.dataset[prefix+'M']==='avoir');m.onclick();const input=$(`#${prefix}-av-code`);input.value=code;$(`#${prefix}-av-code-form`).onsubmit({preventDefault:no});};
  return api;
}
module.exports={world,load,source,TS};
