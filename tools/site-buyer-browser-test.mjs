import fs from 'node:fs';
import { Readable } from 'node:stream';
import path from 'node:path';
import assert from 'node:assert/strict';
import { launchShell } from './site-chrome-shell.mjs';
import { suite, ROOT } from './browser-trace.mjs';
import { onRequest } from '../functions/_middleware.js';
import { normalizePhone } from '../functions/api/_phone.js';
import { directoryDb } from './directory-fixture.mjs';
import { directoryPage, BASE } from '../functions/api/_directory-page.js';
import { routes } from '../content/site/decisions.mjs';
import { TRADES, FEATURE_LINKS } from '../content/site/manifest.mjs';
import { prices } from './landing-pricing.mjs';

const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
const types = {'.js':'text/javascript','.css':'text/css','.html':'text/html;charset=utf-8','.webp':'image/webp','.svg':'image/svg+xml','.woff2':'font/woff2'};
const {DB,sql}=directoryDb();
const oldCopy=JSON.parse(fs.readFileSync('content/landing-buyer.json','utf8'));
let blocked = '', posted, demoAttempts = 0;
const capture=async id=>{if(process.env.KIWI_SITE_SHOTS)await page.screenshot({path:path.join(process.env.KIWI_SITE_SHOTS,id+'.png')});};
async function serve(req,res) {
  const url = new URL(req.url,'http://localhost'), route = decodeURI(url.pathname);
  const send = (body,status=200,type='text/html;charset=utf-8') => {
    res.writeHead(status,{'Content-Type':type, 'Cache-Control':'no-store'}); res.end(body);
  };
  if (blocked && route.endsWith(blocked)) return send('',404);
  if(route.startsWith(BASE.fr)){
    const r=await directoryPage({env:{DB},request:new Request(base+req.url)},'fr');
    return send(await r.text(),r.status);
  }
  if (['/dashboard','/dashboard.html'].includes(route)) {
    const response = await onRequest({request:new Request('https://kiwi.test'+req.url,{headers:{Accept:'text/html', Cookie:'kiwi_lang=fr'}}),
      env:{AUTH_SECRET:crypto.randomUUID()},next:async()=>new Response('open')});
    return send(await response.text());
  }
  if (req.method==='POST') {
    let raw = '';
    for await (const chunk of req) raw+=chunk;
    const {plan, period, phone, trade, submission} = JSON.parse(raw);
    posted = {plan,period,valid:!!normalizePhone(phone),trade,submission};
    if (route === '/api/demo-request' && ++demoAttempts > 1) return send('{"ok":true,"reference":"TEST"}',200,'application/json');
    return send('{"error":"unavailable"}',503,'application/json');
  }
  let file=path.resolve(ROOT,'.'+route+(route.endsWith('/')?'index.html':''));
  if (!file.startsWith(ROOT+'/')) return send('',404);
  if (!fs.existsSync(file) && fs.existsSync(file+'.html')) file+='.html';
  if (!fs.existsSync(file) || !fs.statSync(file).isFile()) return send(fs.readFileSync('404.html'),404);
  send(fs.readFileSync(file),200,types[path.extname(file)] || 'application/octet-stream');
}
const base = 'https://kiwi.test';
const browser = await launchShell();
const tests=suite('site-buyer',{browser});
const page=await browser.newPage();
page.setDefaultTimeout(5000);
await page.setRequestInterception(true);
page.on('request',async request=>{
  if(request.url().startsWith('data:')) return request.continue();
  if(!request.url().startsWith(base+'/')) return request.abort();
  const req = Object.assign(Readable.from([request.postData() || '']),{method:request.method(), url:request.url().slice(base.length)});
  let status,headers;
  await serve(req,{writeHead(code,h){status=code;headers=h;},end(body){request.respond({status,headers,body}).catch(()=>{});}});
});
const load = async (route,width=390,block='')=>{
  await page.goto('about:blank');
  blocked=block;
  await page.setViewport({width,height:width===360?740:width===390?844:900,deviceScaleFactor:width<500?2:1});
  const response=await page.goto(base+route,{waitUntil:'load'});
  await page.evaluate(()=>document.fonts.ready);
  return response.status();
};
const click = selector=>page.$eval(selector,el=>el.click());
const input = (selector,value)=>page.$eval(selector,(el,v)=>{el.value=v;el.dispatchEvent(new Event('input',{bubbles:true}));},value);
const next = ()=>click('#form-signup .go');
const step = ()=>page.$eval('#form-signup',f=>f.dataset.step);
const language = code=>Promise.all([page.waitForNavigation({waitUntil:'load'}),click('.auth-langs a[href*="lang='+code+'"]')]);
const digits = Array.from({length:10},(_,i)=>String.fromCodePoint(0x660+(i===1?6:i%9))).join('');
const verifyPrice = async annual=>{
  assert.ok(prices.every(p=>p.fixed ? !p.total : p.annual*12===p.total));
  const controls=await page.$$eval('.billing [aria-pressed]',buttons=>buttons.filter(b=>b.getAttribute('aria-pressed')==='true').map(b=>b.dataset.period));
  assert.deepEqual(controls,[annual?'annuel':'mensuel']);
  const result=await page.$$eval('.tier',cards=>cards.map(c=>{
    const amount=c.querySelector('.amount:not([hidden]) b');
    const link=c.querySelector('a[href*="?plan="]');
    return [Number(amount.textContent.replace(/\D/g,'')), link ? new URL(link.href).searchParams.get('period') : null, c.querySelector('.bill').hidden,
      link ? new URL(link.href).searchParams.get('plan') : null, Number(c.querySelector('.bill').textContent.replace(/\D/g,''))];
  }));
  assert.deepEqual(result,prices.map((p,i)=>[annual && !p.fixed?p.annual:p.monthly,p.fixed?null:annual?'annual':'monthly',!annual,['basic','plus','pro',null][i],p.total||0]));
};
for (const locale of ['fr','ar','en']) await tests.run(locale+' offer, keyboard, history, no script and viewport checks',async t=>{
  t.watch(page);
  for(const width of [1440,1024,390]){
    await load('/'+locale+'/',width);
    await pause(350);
    const metrics=await page.evaluate(()=>[document.documentElement.scrollWidth,Math.round(document.querySelector('#pricing').getBoundingClientRect().top), Math.round(document.querySelector('.hero-actions a').getBoundingClientRect().bottom),performance.getEntriesByType('resource').length]);
    console.log(locale,width,'scrollWidth, pricing, trial, resources',metrics);
    if(process.env.KIWI_SITE_SHOTS) await page.screenshot({path:path.join(process.env.KIWI_SITE_SHOTS,locale+width+'.png')});
    assert.ok(metrics[0]<=width+1 && metrics[2]<844);
  }
  for(const motion of ['no-preference','reduce']){
    await page.emulateMediaFeatures([{name:'prefers-reduced-motion',value:motion}]);
    await load('/'+locale+'/#pricing');
    await verifyPrice(false);
    for(const period of ['annuel','mensuel','annuel']){await click('.billing [data-period="'+period+'"]');await pause(100);}
    await pause(500);
    await verifyPrice(true);
    assert.equal(new URL(page.url()).searchParams.get('period'),'annual');
    assert.ok(await page.$$eval('a[href*="dashboard.html?plan="]',links=>links.length>3 && links.every(l=>new URL(l.href).searchParams.get('period')==='annual')));
    assert.ok(await page.$eval('.language-menu a[hreflang=ar]',a=>a.href.includes('period=annual')));
    await page.focus('.billing [data-period="mensuel"]');await page.keyboard.press('Enter');
    await verifyPrice(false);
    await click('.billing [data-period="annuel"]');
    await page.reload({waitUntil:'load'});
    await verifyPrice(true);
    await Promise.all([page.waitForNavigation(),click('#pro a[href*="?plan="]')]);
    assert.ok(page.url().includes('period=annual'));
    if (locale==='fr') {
      posted=null;
      await input('#su-biz','TEST KIWI');await click('[data-trade=restaurant]');await next();
      await input('#su-name','Fixture');await input('#su-phone',digits);await next();
      await input('#su-email','fixture@example.test');await input('#su-pass',crypto.randomUUID());
      assert.equal(await step(),'3');
      await next();
      await page.waitForFunction(()=>document.querySelector('#su-err').textContent.length);
      assert.ok(posted?.valid && posted.plan==='pro' && posted.period==='annual');
    }
    await page.goBack({waitUntil:'load'});
    await verifyPrice(true);
  }
  await page.emulateMediaFeatures([{name:'prefers-reduced-motion',value:'no-preference'}]);
  await load('/'+locale+'/#pricing',390,'site.js');
  assert.equal(await page.$$eval('.tier',els=>els.filter(e=>getComputedStyle(e).opacity==='1' && e.querySelector('.is-monthly').offsetHeight).length),4);
  assert.ok(await page.$eval('.billing',e=>!e.offsetWidth));
  await verifyPrice(false);
  await load(TRADES[0].routes[locale],390,'site.js');
  assert.ok(await page.$eval('.plan-box',e=>+getComputedStyle(e).opacity===1));
});
await tests.run('signup from retail, a product page and a guide',async t=>{
  t.watch(page);
  for(const [route,plan] of [[TRADES[1].routes.fr,'plus'],[FEATURE_LINKS.orderpro.en,'pro'],['/fr/guides/logiciel-caisse-restaurant-maroc/','pro']]){
    await load(route,390);
    await Promise.all([page.waitForNavigation(),click('.nav-trial')]);
    await language('ar');
    assert.ok(await page.evaluate(plan=>new URL(location.href).searchParams.get('plan')===plan &&
      document.documentElement.dir==='rtl' && document.querySelector('#trial-choice').textContent.toLowerCase().includes(plan),plan));
  }
});
await tests.run('trade to Arabic signup, field recovery, saved intent',async t=>{
  t.watch(page);
  await load('/fr/caisse-restaurant/',360);
  await Promise.all([page.waitForNavigation(),click('.nav-trial')]);
  await capture('trial');
  assert.equal(await page.$eval('#su-trade',e=>e.value),'restaurant');
  await input('#su-biz','TEST KIWI');await next();
  await input('#su-name','Fixture');await input('#su-phone','x');await next();
  assert.equal(await step(),'2');
  assert.equal(await page.evaluate(()=>document.activeElement.id),'su-phone');
  await language('ar');
  // The offer, the open step and the typed answers follow; the stored copy is gone once read.
  assert.equal(await page.evaluate(()=>document.documentElement.lang==='ar' && document.querySelector('#su-name').value==='Fixture' && document.querySelector('#su-biz').value==='TEST KIWI' && document.querySelector('#form-signup').dataset.step==='2' && document.querySelector('#form-signup').offsetHeight>0 && document.querySelector('#trial-choice').textContent.includes('Pro') && !sessionStorage.getItem('kiwiGateDraft')),true);
  assert.ok(await page.evaluate(()=>localStorage.getItem('kiwiLang')==='ar' && document.cookie.includes('kiwi_lang=ar')));
  assert.ok(await page.$eval('#wa-help a:last-child',e=>new URL(e.href).searchParams.get('trade')==='restaurant'));
  await input('#su-phone',digits);await next();
  await input('#su-email','fixture@example.test');await input('#su-pass',crypto.randomUUID());
  await next();
  await page.waitForFunction(()=>document.querySelector('#su-err').textContent.length);
  assert.ok(posted.valid && posted.plan==='pro' && posted.period==='monthly' && posted.trade==='restaurant');
  // A password is never written anywhere when the language changes.
  await language('en');
  assert.ok(await page.evaluate(()=>!document.querySelector('#su-pass').value && document.querySelector('#su-email').value==='fixture@example.test' && !Object.values(sessionStorage).some(v=>v.includes('su-pass'))));
});
await tests.run('callback intent, optional details, retry and privacy',async t=>{
  t.watch(page);
  for(const [locale,width] of [['fr',390],['ar',360]]) {
    await load(TRADES[0].routes[locale],width);
    await click('.hero-copy [data-kiwi-demo]');
    await pause(450);
    const pos=await page.evaluate(()=>['#kdf-phone','[data-submit]'].map(sel=>Math.round(document.querySelector(sel).getBoundingClientRect().bottom)));
    console.log(locale,'phone and send bottom',pos);await capture('demo'+locale);
    assert.ok(await page.$eval('[data-field=sessionOnly]',e=>e.offsetWidth<36));
    assert.ok(pos[0]<400 && pos[1]<740);
    assert.equal(await page.$eval('#kdf-trade',e=>e.value),'restaurant');
    assert.equal(await page.evaluate(()=>document.activeElement.id),'kdf-title');
  }
  await input('#kdf-firstName','Test');await input('#kdf-phone',digits);await input('#kdf-business','TEST KIWI');
  await click('[data-submit]');
  await page.waitForSelector('[data-retry]');
  assert.ok(posted.valid && posted.trade==='restaurant');
  assert.ok(await page.$eval('[data-wa-fail]',e=>!new URL(e.href).search));
  await page.evaluate(()=>Object.defineProperty(navigator,'clipboard',{value:{writeText:()=>Promise.reject(Error('denied'))},configurable:true}));
  await click('[data-copy-request]');
  assert.ok(await page.$eval('[data-manual]',e=>!e.hidden && e.readOnly && e.value.includes('TEST KIWI')));
  const id=posted.submission;
  await click('[data-retry]');
  await page.waitForSelector('[data-state=done]');
  assert.ok(id && id===posted.submission);
});
await tests.run('manual selection, blocked transfer and mail fallback',async t=>{
  t.watch(page);
  await load('/fr/',390,'landing-demo-funnel.js');
  assert.ok(await page.$eval('.hero-copy [data-kiwi-demo]',e=>e.href.startsWith('mailto:')));
  await click('[data-intent=boutique]');
  await page.waitForSelector('[data-intent=boutique][aria-pressed=true]');
  assert.ok(await page.$eval('.hero-actions a',e=>e.href.includes('plan=plus')));
  assert.ok(await page.$eval('.language-menu a[hreflang=ar]',a=>a.href.includes('trade=boutique')));
  const current=await page.$eval('#hero-till img',e=>e.src);
  blocked=await page.$eval('[data-intent=pressing]',e=>e.dataset.src.split('?')[0].split('/').pop());
  await click('[data-intent=pressing]');await pause(350);
  assert.ok(await page.$eval('#hero-till img',(e,v)=>e.src===v && e.naturalWidth>0,current));
});
await tests.run('directory opt-in and viewport with blocked script',async t=>{
  t.watch(page);
  for(const path of ['', 'ajouter/']){
    assert.equal(await load(BASE.fr+path,390,'site.js'),200);
    assert.ok(await page.$eval('header',h=>h.getBoundingClientRect().top<40));
    assert.ok(await page.$eval('h1',h=>h.getBoundingClientRect().top<350));
    await capture(path?'add':'directory');
  }
  assert.ok(await page.$eval('[name=whatsapp]',e=>e.disabled && !e.checked));
  await input('#f-phone',digits);
  await page.focus('#f-phone');await page.keyboard.press('Tab');
  assert.ok(await page.$eval('#f-phone',e=>!/[٠-٩]/.test(e.value)));
  await click('[name=showPhone]');await click('[name=whatsapp]');
  assert.ok(await page.$eval('[name=whatsapp]',e=>e.checked));
  await click('[name=showPhone]');
  assert.ok(await page.$eval('[name=whatsapp]',e=>e.disabled && !e.checked));
  assert.equal(await load(BASE.fr+'?page=20'),404);
  assert.equal(await load('/unknown-public-path/'),404);
  assert.ok(await page.$('meta[name=robots][content*=noindex]'));
});
await tests.run('new decision pages at all three viewport sizes',async t=>{
  t.watch(page);
  const openPage=load;
  for(const locale of ['fr','ar','en']) for(const width of [1440,1024,390]) for(const routesByLocale of Object.values(routes)){
    // coverage: surface=site-price locale=fr viewport=desktop
    // coverage: surface=site-price locale=fr viewport=tablet
    // coverage: surface=site-price locale=fr viewport=phone
    // coverage: surface=site-price locale=ar viewport=desktop
    // coverage: surface=site-price locale=ar viewport=tablet
    // coverage: surface=site-price locale=ar viewport=phone
    // coverage: surface=site-price locale=en viewport=desktop
    // coverage: surface=site-price locale=en viewport=tablet
    // coverage: surface=site-price locale=en viewport=phone
    // coverage: surface=site-move locale=fr viewport=desktop
    // coverage: surface=site-move locale=fr viewport=tablet
    // coverage: surface=site-move locale=fr viewport=phone
    // coverage: surface=site-move locale=ar viewport=desktop
    // coverage: surface=site-move locale=ar viewport=tablet
    // coverage: surface=site-move locale=ar viewport=phone
    // coverage: surface=site-move locale=en viewport=desktop
    // coverage: surface=site-move locale=en viewport=tablet
    // coverage: surface=site-move locale=en viewport=phone
    // coverage: surface=site-trust locale=fr viewport=desktop
    // coverage: surface=site-trust locale=fr viewport=tablet
    // coverage: surface=site-trust locale=fr viewport=phone
    // coverage: surface=site-trust locale=ar viewport=desktop
    // coverage: surface=site-trust locale=ar viewport=tablet
    // coverage: surface=site-trust locale=ar viewport=phone
    // coverage: surface=site-trust locale=en viewport=desktop
    // coverage: surface=site-trust locale=en viewport=tablet
    // coverage: surface=site-trust locale=en viewport=phone
    // coverage: surface=site-stories locale=fr viewport=desktop
    // coverage: surface=site-stories locale=fr viewport=tablet
    // coverage: surface=site-stories locale=fr viewport=phone
    // coverage: surface=site-stories locale=ar viewport=desktop
    // coverage: surface=site-stories locale=ar viewport=tablet
    // coverage: surface=site-stories locale=ar viewport=phone
    // coverage: surface=site-stories locale=en viewport=desktop
    // coverage: surface=site-stories locale=en viewport=tablet
    // coverage: surface=site-stories locale=en viewport=phone
    const status=await openPage(routesByLocale[locale],width);
    assert.equal(status,200);
    const ok=await page.evaluate((locale,width)=>document.documentElement.lang===locale &&
      document.documentElement.scrollWidth<=width+1 && document.querySelectorAll('main h1').length===1 &&
      document.querySelector('main h1').offsetWidth>0, locale,width);
    assert.ok(ok,locale+' '+routesByLocale[locale]+' '+width);
  }
});
await tests.run('mobile decision pages, annual link and print view',async t=>{
  t.watch(page);
  for(const locale of ['fr','ar','en']){
    for(const [key,route] of Object.entries({price:routes.price[locale]+'?period=annual#pro',stock:FEATURE_LINKS.stock[locale],move:routes.move[locale],restaurant:TRADES[0].routes[locale]})){
      await load(route,390);
      await pause(320);
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=391),locale+' '+key+' overflow');
      if(key==='price'){
        await verifyPrice(true);
        const top=await page.$eval('#pro',el=>el.getBoundingClientRect().top);
        assert.ok(top>=40 && top<270,'annual Pro in view '+top);
      }
      if(locale==='fr')await capture(key);
    }
    await page.setJavaScriptEnabled(false);
    await load('/'+locale+'/#pricing');
    assert.ok(await page.$eval('.billing',e=>e.hidden));
    assert.ok(await page.$$eval('.tier',els=>els.every(e=>e.offsetWidth<=390 && getComputedStyle(e).opacity==='1')));
    await verifyPrice(false);
    await page.setJavaScriptEnabled(true);
  }
  await load('/fr/guides/logiciel-caisse-restaurant-maroc/#worksheet');
  await page.emulateMediaType('print');
  assert.ok(await page.$eval('#worksheet',e=>e.offsetHeight>120 && e.querySelector('button').offsetHeight===0));
  await page.emulateMediaType('screen');
});
await tests.run('device examples, no automatic trade, recovery of a private draft',async t=>{
  t.watch(page);
  await load('/fr/');
  assert.ok(await page.evaluate(()=>!document.body.dataset.trade && document.querySelectorAll('[data-dev]').length===1));
  assert.ok(await page.evaluate(()=>performance.getEntriesByType('resource').filter(r=>r.name.includes('site/devices/')).length<=1));
  await page.select('select[data-device]','4');
  await page.waitForFunction(()=>document.querySelectorAll('[data-dev]').length===2);
  await click('.hero-copy [data-kiwi-demo]');
  await input('#kdf-firstName','Test');await click('[data-close]');
  await pause(450);await click('.hero-copy [data-kiwi-demo]');
  assert.ok(await page.$('[data-resume]') && !await page.$('#kdf-firstName'));
  await click('[data-resume]');
  assert.ok(await page.$eval('#kdf-firstName',e=>e.value==='Test'));
  await click('[data-discard]');
  assert.ok(await page.$eval('#kdf-firstName',e=>!e.value));
});
for(const [locale,c] of Object.entries(oldCopy))await tests.run(locale+' hydrated home',async t=>{
  t.watch(page);
  await load('/'+locale+'/',390);
  await pause(800);
  const state=await page.evaluate(c=>{
    const ids=Array.from(document.querySelectorAll('linearGradient[id^="kw-spark"]'),el=>el.id);
    return [document.body.innerText.includes(c.cta),document.body.innerText.includes(c.languages),
      document.querySelectorAll('[data-buyer-links] a').length,new Set(ids).size===ids.length,document.querySelector('meta[name=description]').content===c.description];
  },c);
  assert.deepEqual(state,[true,true,6,true,true]);
});
sql.close();
await tests.finish();
