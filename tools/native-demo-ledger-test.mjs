#!/usr/bin/env node
// Local bundled demos plus script-free, already-open Team/Kitchen fixtures.
// No credentials, digit entry, gate bypass or merchant network requests.
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import http from 'node:http';
import { createRequire } from 'node:module';
import { build } from './build-app-www.mjs';
const root = path.resolve(fileURLToPath(new URL('..', import.meta.url)));
const require = createRequire(path.join(root, 'app/package.json'));
const puppeteer = require('puppeteer-core');
const bin = process.env.KIWI_CHROMIUM_BIN || ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome','/usr/bin/chromium','/usr/bin/google-chrome'].find(fs.existsSync);
assert.ok(bin, 'Chromium required');
const work = fs.mkdtempSync(path.join(os.tmpdir(), 'kiwi-pass3-locale-'));
const www = path.join(work, 'www');
build({ out:www, quiet:true });
const mime = { '.html':'text/html', '.js':'text/javascript', '.css':'text/css', '.svg':'image/svg+xml', '.woff2':'font/woff2' };
const server = http.createServer((req, res) => {
  const p = path.resolve(www, '.' + new URL(req.url,'http://local').pathname);
  if (!p.startsWith(www + path.sep)) { res.writeHead(403); res.end(); return; }
  fs.readFile(p, (err, data) => { res.writeHead(err ? 404 : 200, {'Content-Type':mime[path.extname(p)] || 'application/octet-stream'}); res.end(err ? '' : data); });
});
await new Promise(r => server.listen(0,'127.0.0.1',r));
const base = `http://127.0.0.1:${server.address().port}`;
const browser = await puppeteer.launch({executablePath:bin,headless:true,args:['--no-sandbox']});
const sleep = ms => new Promise(r => setTimeout(r,ms));
let checks = 0;
const check = (value,label) => { assert.ok(value,label); checks++; console.log('  ✓ ' + label); };
async function phone(lang, dark=false, signedOut=false) {
  const context = await browser.createBrowserContext();
  const page = await context.newPage();
  await page.setViewport({width:402,height:874,deviceScaleFactor:1,isMobile:true,hasTouch:true});
  await page.emulateMediaFeatures([{name:'prefers-color-scheme',value:dark?'dark':'light'},{name:'prefers-reduced-motion',value:'reduce'}]);
  await page.setRequestInterception(true);
  /* The demo serves from about 07:00 (05:00 business-day cut + 2 h). Run
   * between 05:00 and 10:00, this page reads the clock as 10:00 so every
   * check below has a morning of demo sales to read; otherwise untouched. */
  await page.evaluateOnNewDocument(() => {
    const RealDate = Date;
    const at = new RealDate();
    const mins = at.getHours() * 60 + at.getMinutes();
    if (mins < 300 || mins >= 600) return;
    const shift = (600 - mins) * 60000;
    class SuiteDate extends RealDate {
      constructor(...args) { if (args.length) super(...args); else super(RealDate.now() + shift); }
      static now() { return RealDate.now() + shift; }
    }
    window.Date = SuiteDate;
  });
  let verificationRequests = 0;
  let authRequests = 0;
  page.on('request', r => {
    if (/\/api\/pin\/verify/.test(r.url())) verificationRequests++;
    if (/\/auth\/login/.test(r.url())) authRequests++;
    if (signedOut && /\/api\/me(?:[?#]|$)/.test(r.url())) { r.respond({status:401,contentType:'application/json',body:'{}'}); return; }
    if (!r.url().startsWith(base) && !r.url().startsWith('data:')) r.abort(); else r.continue();
  });
  await page.evaluateOnNewDocument((locale) => {
    localStorage.setItem('kiwiNativeLocale',locale);
    localStorage.setItem('kiwi-employee-language:demo','fr');
    const noop = () => Promise.resolve({});
    const plug = new Proxy({}, {get:(_,k)=> k === 'addListener' ? () => ({remove(){}}) : noop});
    window.Capacitor = {isNativePlatform:()=>true,getPlatform:()=> 'ios',Plugins:new Proxy({}, {get:()=>plug})};
    window.webkit = {messageHandlers:{kiwiShell:{postMessage(v){ window.__host = v; }}}};
    document.addEventListener('DOMContentLoaded',()=> {
      const s = document.documentElement.style;
      s.setProperty('--kiwi-host-safe-top','62px'); s.setProperty('--kiwi-host-safe-bottom','34px'); s.setProperty('--kiwi-host-tab-height','106px');
    });
  },lang);
  return {page,context,verificationRequests:()=>verificationRequests,authRequests:()=>authRequests};
}
try {
  const {page,context}=await phone('en');
  // coverage: surface=dashboard locale=en viewport=phone
  await page.goto(base+'/dashboard.html',{waitUntil:'networkidle2'});
  await page.waitForSelector('.kob-root [data-explore]');
  await page.click('.kob-root [data-explore]'); await sleep(1200);
  await page.click('[data-kiwi-skip]'); await sleep(2200);
  for (const range of ['aujourdhui','hier','septJours','trenteJours']) {
    await page.click('.dr-pill[data-range="'+range+'"]'); await sleep(1200);
    const read = () => page.evaluate(range=>{
      const dr=KiwiDayReport, clock=KiwiDemoClock;
      const rows=range==='aujourdhui'?clock.getDaySales():range==='hier'?clock.getDaySales(dr.shiftDay(dr.today(),-1)):clock.getSales(range==='septJours'?7:30);
      const amount=Math.round(rows.reduce((s,r)=>s+Math.round(r.amount*100),0)/100);
      const text=document.querySelector('[data-rev-hero-val]').textContent.replace(/[^0-9,.\u202f\u00a0 -]/g,'');
      const shown=KiwiNumber.locale()==='en-GB'
        ? Number(text.replace(/,/g,''))
        : Number(text.replace(/[\s\u202f\u00a0]/g,'').replace(',','.'));
      const parse = e => Number(e.textContent.replace(/[\s\u202f\u00a0,%]/g,'').replace(/,/g,''));
      const collected = parse(document.querySelector('[data-mix-center-amt]'));
      const card = rows.filter(r=>['card','tap'].includes(r.method)).reduce((s,r)=>s+Math.round(r.amount*100),0);
      const cash = rows.filter(r=>r.method==='cash').reduce((s,r)=>s+Math.round(r.amount*100),0);
      const share = Math.round(card/(card+cash)*100);
      const ratio = document.querySelector('[data-kpi="ratio"] [data-kpi-val]').textContent.replace(/\s+/g,'');
      const labels = document.querySelector('[data-mix-legend]').textContent;
      return {amount,shown,collected,ratio,expectedRatio:`${share}/${100-share}%`,labels,
        unit:document.querySelector('[data-mix-center-amt]').parentElement.querySelector('.slash').textContent};
    },range);
    // Le chiffre défile jusqu'à sa valeur : une machine chargée le finit après la seconde d'attente.
    let values = await read(); for (let i=0; i<20 && Math.round(Number(values.shown))!==values.amount; i++) { await sleep(300); values = await read(); }
    check(Math.round(Number(values.shown))===values.amount, 'visible home '+range+' total matches ledger');
    check(Math.round(values.collected)===values.amount && values.unit==='MAD collected',range+': collected center and label match ledger');
    check(values.ratio===values.expectedRatio,range+': card/cash ratio uses ledger, excluding wallet from denominator');
    check(values.labels.includes('Cash') && values.labels.includes('Bank card') && values.labels.includes('QR / Wallet') && !/Visa|Mastercard/.test(values.labels),range+': only recorded tenders shown');
  }
  await page.click('.dr-pill[data-range="aujourdhui"]'); await sleep(1200);
  const stats = await page.evaluate(() => {
    const clock=KiwiDemoClock, dr=KiwiDayReport, rows=clock.getDaySales(), sim=clock.getSimState();
    const today=dr.today(), bounds=dr.dayBounds(today);
    const report=dr.build({day:today,sales:clock.getSales(30)});
    const yesterday=dr.shiftDay(today,-1), old=dr.build({day:yesterday,sales:clock.getSales(30)});
    return {count:rows.length, total:rows.reduce((s,r)=>s+Math.round(r.amount*100),0)/100, sim, report, old,
      valid:rows.every(r=>r.ts>=bounds.from && r.ts<bounds.to && r.ts<=Date.now()),
      stable:JSON.stringify(rows)===JSON.stringify(clock.getDaySales()),
      days:new Set(clock.getSales(14).map(r=>dr.businessDay(r.ts))).size};
  });
  check(stats.valid && stats.stable, 'demo timestamps inside current business day, never future; rows stable');
  check(stats.total===stats.sim.cumRevenue && stats.count===stats.sim.cumTx, 'home revenue and count sum the ledger');
  check(stats.report.net===stats.total && stats.report.txns===stats.count, 'daily report matches the same ledger');
  check(stats.old.txns>0 && stats.old.net>0 && stats.days>=13, 'yesterday and 14-day report history seeded');
  await page.evaluate(()=>window.KiwiNativeHostAction({action:"navigate",id:"transactions"})); await sleep(500);
  const orders=await page.$eval('[data-tx-host] [data-tx-figures]',e=>e.textContent);
  check(orders.includes(String(stats.count)), 'Orders renders ledger count');
  check(!/refresh|clock sync|horloge|ثوان/.test(orders), 'Orders never exposes a developer polling caption');
  await page.screenshot({path:path.join(work,'orders.png')});
  // Add a local demo-ledger fixture row without changing the wall clock:
  // jumping Date.now triggers the unrelated idle-lock navigation.
  await page.evaluate(()=>{
    window.__orderRow=document.querySelector('[data-action="tx-detail"]');
    window.__orderTop=window.__orderRow.getBoundingClientRect().top;
    window.__daySales=KiwiDemoClock.getDaySales;
    KiwiDemoClock.getDaySales=day=>{
      const rows=window.__daySales(day);
      return rows.length ? rows.concat({...rows[rows.length-1],id:'DEMO-fixture-new',ref:'D-fixture-new'}) : rows;
    };
  });
  await sleep(4100);
  check(await page.evaluate(()=>window.__orderRow===document.querySelector('[data-action="tx-detail"]')), 'clock tick preserves the touched order DOM node');
  check(await page.$eval('[data-tx-refresh]',e=>!e.disabled), 'new orders are offered as an explicit refresh');
  check(await page.evaluate(()=>Math.abs(window.__orderRow.getBoundingClientRect().top-window.__orderTop)<1), 'refresh notice never moves a row under the finger');
  await page.click('[data-action="tx-detail"]'); await sleep(350);
  const detail=await page.$eval('.kiwi-native-order-sheet',e=>e.textContent);
  check(['Items','Payment','Time','Table','Staff','Refund','Print'].every(t=>detail.includes(t)), 'order sheet contains transaction details and actions');
  check(await page.evaluate(()=>window.__host.tabs.length===0), 'native tabs hide behind the order sheet');
  for(const theme of ['light','dark']) {
    await page.evaluate(theme=>{document.documentElement.dataset.theme=theme;document.documentElement.dataset.vexelMode=theme;},theme);
    const layout=await page.evaluate(()=>{
      const sheet=document.querySelector('.kiwi-native-order-sheet .kiwi-modal'), r=sheet.getBoundingClientRect();
      return {left:r.left,width:r.width,bottom:r.bottom,viewport:innerHeight,screen:innerWidth,background:getComputedStyle(sheet).backgroundColor,primary:getComputedStyle(document.querySelector('[data-tx-print]')).backgroundColor};
    });
    check(layout.left===0 && Math.abs(layout.width-layout.screen)<2 && Math.abs(layout.bottom-layout.viewport)<2,theme+': order detail is a full-width bottom sheet');
    check(layout.primary==='rgb(11, 110, 79)' && layout.background===(theme==='dark'?'rgb(21, 27, 24)':'rgb(255, 253, 250)'),theme+': sheet is opaque and print uses atlas');
  }

  await page.click('[data-tx-refund]');
  check(await page.$eval('[data-tx-detail-status]',e=>e.textContent.includes('No money was charged')), 'demo refund is honest about no payment having been taken');
  await page.evaluate(()=>{window.KiwiPrinter={printReceipt:async sale=>{window.__printedSale=sale;return {ok:false}}};});
  await page.click('[data-tx-print]');await sleep(100);
  check(await page.$eval('[data-tx-detail-status]',e=>e.textContent.includes('No printer is connected')), 'failed print never claims success');
  check(await page.evaluate(()=>window.__printedSale.openDrawer===false && window.__printedSale.lines.length>0), 'receipt includes items and cannot kick the cash drawer');
  await page.screenshot({path:path.join(work,'order-detail.png')});
  await page.click('.kiwi-native-order-sheet .kiwi-modal-close');await sleep(350);
  await page.click('[data-tx-refresh]');
  check(await page.evaluate(()=>window.__orderRow!==document.querySelector('[data-action="tx-detail"]')), 'explicit refresh replaces the order list');
  await page.evaluate(()=>{KiwiDemoClock.getDaySales=window.__daySales;});

  await page.evaluate(()=>window.KiwiNativeHostAction({action:"navigate",id:"clients"})); await sleep(500);
  /* The first customer can sit under the tab bar: scroll it clear, as a person would. */
  await page.$eval('[data-cd-id]',e=>e.scrollIntoView({block:'center',behavior:'instant'})); await sleep(200);
  await page.click('[data-cd-id]'); await sleep(250);
  const history=await page.$$eval('.cd-history-row',els=>els.map(e=>e.textContent));
  check(history.length===31, 'VIP has 31 purchase records rather than empty history');
  await page.screenshot({path:path.join(work,'client.png')});
  const isolation=await page.evaluate(()=>{window.KiwiEnv={isReal:()=>true};return {sim:KiwiDemoClock.getSimState(),rows:KiwiDemoClock.getSales(30)}});
  check(isolation.sim===null && isolation.rows.length===0, 'real identity closes every demo ledger entry point');
  await context.close();
  console.log(`native demo ledger: ${checks} checks passed; evidence ${work}`);
} finally { await browser.close(); await new Promise(r=>server.close(r)); }
