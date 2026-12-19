#!/usr/bin/env node
import { forLocales } from './test-locales.mjs';
// Local bundled demos plus script-free, already-open Team/Kitchen fixtures.
// No credentials, digit entry, gate bypass or merchant network requests.
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import http from 'node:http';
import { createRequire } from 'node:module';
import { build, NATIVE_RUNTIME_SCRIPTS } from './build-app-www.mjs';
const root = path.resolve(fileURLToPath(new URL('..', import.meta.url)));
const require = createRequire(path.join(root, 'app/package.json'));
const puppeteer = require('puppeteer-core');
const bin = process.env.KIWI_CHROMIUM_BIN || ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome','/usr/bin/chromium','/usr/bin/google-chrome'].find(fs.existsSync);
assert.ok(bin, 'Chromium required');
const work = fs.mkdtempSync(path.join(os.tmpdir(), 'kiwi-pass2-'));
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
  const privacyKeys=['NSMicrophoneUsageDescription','NSSpeechRecognitionUsageDescription','NSCameraUsageDescription','NSFaceIDUsageDescription','NSLocalNetworkUsageDescription'];
  for(const file of ['Info.plist',...['fr','en','ar'].map(lang=>lang+'.lproj/InfoPlist.strings')]) {
    const content=fs.readFileSync(path.join(root,'app/ios/App/App',file),'utf8');
    check(privacyKeys.every(key=>content.includes(key)),file+': all five privacy purposes present');
  }
  // Invalid/empty native login uses only an empty password, never credentials.
  for (const lang of forLocales(['fr','en','ar'])) {
    const {page,context,authRequests} = await phone(lang,false,true);
    // coverage: surface=native-shell locale=fr viewport=phone
    // coverage: surface=native-shell locale=en viewport=phone
    // coverage: surface=native-shell locale=ar viewport=phone
    await page.goto(base+'/index.html',{waitUntil:'networkidle2'});
    await page.waitForFunction(()=>window.__host?.screen==='setup');
    // The first screen asks who holds the device; the owner door holds the sign-in.
    await page.evaluate(()=>window.KiwiNativeHostAction({action:'select-entry',id:'owner'}));
    await page.waitForFunction(()=>window.__host?.kind==='account');
    for (const email of ['', 'invalid-email']) {
      await page.evaluate(email=>window.KiwiNativeHostAction({action:'login',email,password:''}),email);
      await page.waitForFunction(()=>window.__host?.statusKind==='error' && window.__host.status.length>0);
      check(await page.$eval('#login-err',e=>!e.hidden && e.textContent.length>0),lang+': native invalid sign-in returns a visible error');
      check(authRequests()===0,lang+': invalid sign-in never reaches authentication');
    }
    // Native host context is asserted above; Chromium cannot paint Swift UI.
    // Do not save a misleading blank web screenshot as sign-in evidence.
    await context.close();
  }
  // Local onboarding only: synthetic names, no code, no final account creation.
  for (const lang of forLocales(['fr','ar'])) {
    const {page,context,verificationRequests}=await phone(lang);
    // coverage: surface=dashboard locale=fr viewport=phone
    // coverage: surface=dashboard locale=ar viewport=phone
    await page.goto(base+'/dashboard.html',{waitUntil:'networkidle2'});
    await page.waitForSelector('.kob-root .kob-foot .primary');
    for(let step=0;step<=6;step++) {
      if(step===6) {
        await page.click('[data-pin-add]'); await page.click('[data-pin-add]');
      }
      const box = await page.$eval('.kob-foot .primary',e=> {
        e.scrollIntoView({block:'center'}); const r=e.getBoundingClientRect();
        return {top:r.top,bottom:r.bottom,height:r.height,overflow:document.documentElement.scrollWidth-innerWidth};
      });
      check(box.top>=62 && box.bottom<=840 && box.height>=44 && box.overflow<=0,`${lang}: onboarding step ${step} primary reachable `+JSON.stringify(box));
      if(step===6) {
        check(await page.$eval('.kob-top',e=>e.getBoundingClientRect().top>=62),'scrolled onboarding header stays below status strip');
        check(await page.$$eval('[data-pin-code]',nodes=>nodes.every(n=>n.value==='')),'no onboarding code entered');
        await page.screenshot({path:path.join(work,`onboarding-access-${lang}.png`)});
        await page.click('.kob-foot [data-go="back"]');
        check(await page.$('[data-f="dailyGoal"]')!==null,'long onboarding can return to previous step');
        break;
      }
      if(step===1) await page.type('[data-f="ownerName"]','Layout Review');
      if(step===2) {
        // No type is pre-selected (fix-now #11): Continue stays disabled until
        // one is chosen, so choose first, then prove the empty-name feedback.
        check(await page.$eval('.kob-foot .primary',e=>e.disabled),'business step waits for a type before Continue opens');
        await page.click('[data-type]:not(.hide)');
        await page.click('.kob-foot .primary');
        check(await page.$eval('.kob-err',e=>e.getAttribute('role')==='alert' && e.textContent.length>0),'empty business name gives inline accessible feedback');
        await page.type('[data-f="bizName"]','Local Layout Fixture');
      }
      await page.click('.kob-foot .primary');
      await sleep(400);
    }
    check(verificationRequests()===0,'onboarding layout check does not verify any code');
    await context.close();
  }
  for (const lang of forLocales(['fr','en','ar'])) for (const dark of [false,true]) {
    const {page,context,verificationRequests} = await phone(lang,dark);
    // coverage: surface=dashboard locale=fr viewport=phone
    // coverage: surface=dashboard locale=en viewport=phone
    // coverage: surface=dashboard locale=ar viewport=phone
    await page.goto(base+'/dashboard.html',{waitUntil:'networkidle2'});
    await sleep(1600);
    await page.evaluate(()=>document.querySelector('.kob-root [data-explore]')?.click());
    await sleep(900);
    const keypad = await page.evaluate(()=> {
      const input = document.querySelector('[data-kiwi-pin-input]');
      const pad = document.querySelector('.kiwi-native-owner-keypad');
      return {readonly:input.readOnly,mode:input.inputMode,buttons:[...pad.querySelectorAll('button')].map(b=>({w:b.getBoundingClientRect().width,h:b.getBoundingClientRect().height})),rtl:document.documentElement.dir,overflow:document.documentElement.scrollWidth-innerWidth};
    });
    check(keypad.readonly && keypad.mode==='none' && keypad.buttons.length===11 && keypad.buttons.every(b=>b.w>=44 && b.h>=44) && keypad.overflow<=0,`${lang}/${dark?'dark':'light'}: keypad suppresses software keyboard, 44pt keys, no overflow`);
    check(await page.$eval('.kiwi-native-backspace',e=>getComputedStyle(e).color===getComputedStyle(e.parentElement).color),'delete glyph inherits readable keypad foreground');
    if(lang==='ar') check(keypad.rtl==='rtl','Arabic gate is RTL, numeric keypad retains conventional order');
    // No digit is entered, even in the local demo. Empty delete cannot authenticate.
    await page.click('.kiwi-native-owner-keypad [data-key="back"]');
    check(verificationRequests()===0,'empty delete never sends a verification request');
    await page.setViewport({width:320,height:568,deviceScaleFactor:1,isMobile:true,hasTouch:true});
    const small = await page.evaluate(()=> {
      document.documentElement.style.setProperty('--type-scale','1.35');
      const skip=document.querySelector('[data-kiwi-skip]'); skip.scrollIntoView({block:'end'});
      const r=skip.getBoundingClientRect();
      return {bottom:r.bottom,top:r.top,overflow:document.documentElement.scrollWidth-innerWidth};
    });
    await page.screenshot({path:path.join(work,'small-lock.png')});
    check(small.top>=62 && small.bottom<=535 && small.overflow<=0,'small phone / large text: demo entry clears both safe areas '+JSON.stringify(small));
    await page.setViewport({width:402,height:874,deviceScaleFactor:1,isMobile:true,hasTouch:true});
    await page.screenshot({path:path.join(work,`owner-lock-${lang}-${dark?'dark':'light'}.png`)});
    const hidden = await page.evaluate(()=> {
      document.documentElement.classList.add('kiwi-hosted');
      const hidden=getComputedStyle(document.querySelector('[data-kiwi-skip]')).display==='none';
      document.documentElement.classList.remove('kiwi-hosted'); return hidden;
    });
    check(hidden,'native styles do not reveal the demo link on a hosted account');
    await page.evaluate(()=>document.querySelector('[data-kiwi-skip]').click());
    await sleep(1600);
    const deltas = await page.evaluate(()=> {
      const get=s=>document.querySelector(s)?.textContent || '';
      const pct=s=>Number((s.match(/([+−-]?[\d.,]+)\s*%/)||[])[1]?.replace('−','-').replace(',','.'));
      return [pct(get('[data-rev-hero-delta]')),pct(get('[data-hero-delta="hier"] [data-hero-delta-val]'))];
    });
    check(deltas.every(Number.isFinite) && Math.abs(deltas[0]-deltas[1])<=0.01,`demo comparisons agree (${deltas.join(' / ')})`);
    check(await page.evaluate(()=>document.querySelectorAll('.kiwi-native-owner-actions button').length===4),'all four quick actions survive locale hydration');
    const goal = await page.$eval('[data-vexel-goal-label]',n=>n.textContent);
    check(goal === ({fr:'Objectif du jour',en:"Today's goal",ar:'هدف اليوم'})[lang],lang+': goal label is translated');
    await page.screenshot({path:path.join(work,`owner-home-${lang}-${dark?'dark':'light'}.png`)});
    check(await page.evaluate(()=>document.elementFromPoint(innerWidth/2,innerHeight-60)?.classList.contains('kiwi-native-touch-shield')),'capsule footprint absorbs web click-through');
    await page.evaluate(()=> {
      const button=document.createElement('button'); button.id='qa-under-tab'; button.textContent='Fixture';
      button.style.cssText='position:fixed;bottom:40px;left:calc(50% - 30px);width:60px;height:40px;z-index:2147483642';
      window.__underTabClicks=0; button.onclick=()=>window.__underTabClicks++;
      document.body.appendChild(button);
    });
    await page.touchscreen.tap(201,814);
    check(await page.evaluate(()=>window.__underTabClicks===0),'real browser touch does not activate content beneath native capsule');
    await page.evaluate(()=>document.getElementById('qa-under-tab').remove());
    // Exercise the real shared overlay primitive with harmless layout content.
    await page.evaluate(()=> { window.__qaModal=Kiwi.modal({title:'Layout fixture',body:'No merchant action',foot:'<button type="button">Close fixture</button>'}); });
    await page.waitForFunction(()=>window.__host.tabs.length===0);
    check(await page.$eval('.kiwi-native-touch-shield',e=>e.hidden),'shared modal hides native capsule and touch shield');
    await page.evaluate(()=>window.__qaModal.close());
    await page.waitForFunction(()=>window.__host.tabs.length>0);

    await page.evaluate(()=>window.KiwiNativeHostAction({action:'navigate',id:'transactions'}));
    await sleep(700);
    const rows = await page.evaluate(()=>[...document.querySelectorAll('[data-payment-kind]')].map(r=>({kind:r.dataset.paymentKind,folded:getComputedStyle(r).display!=='table-row',text:r.innerText})));
    /* Page template (18 Dec 2026): an order is the same two-line row as on the web, its payment named in words. */
    check(rows.length>0 && rows.every(r=>r.folded && /\d/.test(r.text) && /[A-Za-zÀ-ÿ]{3}/.test(r.text.split('\n')[0])),'order rows fold in two lines and name their payment');
    await context.close();
  }
  // Real pairing/login screens, inspected without entering a code.
  for (const [file,role] of [['kiwi-cuisine.html','Kitchen'],['kiwi-serveur.html','Team']]) {
    const {page,context}=await phone('fr');
    // coverage: surface=kitchen-entry locale=fr viewport=phone
    // coverage: surface=team-entry locale=fr viewport=phone
    await page.goto(base+'/'+file,{waitUntil:'networkidle2'}); await sleep(1200);
    check(await page.evaluate(()=>window.__host?.tabs.length===0),role+' hides native navigation at the code gate');
    await page.screenshot({path:path.join(work,role.toLowerCase()+'-gate.png')});
    if(role==='Kitchen') {
      check(await page.$eval('.kiwi-native-role-back',e=>{e.scrollIntoView({block:'center'});const r=e.getBoundingClientRect();return r.height>=44 && r.top>=62 && r.bottom<=840;}),'Kitchen exit remains reachable below keypad');
      await Promise.all([page.waitForNavigation({waitUntil:'networkidle2'}),page.click('.kiwi-native-role-back')]);
      check(new URL(page.url()).searchParams.has('choose'),'Kitchen returns to role selection without a pairing code');
    }

    await context.close();
  }
  for (const lang of forLocales(['en','ar'])) {
    const {page,context}=await phone(lang);
    // coverage: surface=team-entry locale=en viewport=phone
    // coverage: surface=team-entry locale=ar viewport=phone
    await page.goto(base+'/kiwi-serveur.html',{waitUntil:'networkidle2'});
    check(await page.evaluate(lang=>document.documentElement.lang===lang && window.__host.locale===lang,lang),'Team inherits native '+lang+' locale before any code entry');
    await context.close();
  }
  // The staff sign-in on a phone: the app paints it ink in every theme, so the
  // kit title and field must switch to the inverse ground with it. In a light
  // theme the title used to stay ink on ink (10 Dec 2026). On a tablet the
  // screen is painted light and the light tokens come back.
  for (const dark of [false, true]) {
    const {page,context}=await phone('fr',dark);
    await page.evaluateOnNewDocument(()=>{ try { localStorage.setItem('kiwiNativeRole','equipe'); } catch (_) {} });
    await page.goto(base+'/kiwi-serveur.html',{waitUntil:'networkidle2'});
    await page.waitForSelector('.k-team-title',{visible:true,timeout:15000}).catch(()=>{});
    const contrast = () => page.evaluate(() => {
      const lum = (c) => { const v = (c.match(/[\d.]+/g) || []).slice(0, 3).map((x) => { x = x / 255; return x <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4); }); return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2]; };
      const screen = document.querySelector('.k-team-screen'), title = document.querySelector('.k-team-title');
      if (!screen || !title) return 0;
      const a = lum(getComputedStyle(title).color), b = lum(getComputedStyle(screen).backgroundColor);
      return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
    });
    const phoneRatio = await contrast();
    check(phoneRatio >= 7, `fr ${dark?'dark':'light'}: the phone staff sign-in title reads on its ink screen (contrast ${phoneRatio.toFixed(1)})`);
    await page.setViewport({width:1024,height:1366,deviceScaleFactor:1,isMobile:true,hasTouch:true});
    await new Promise((r)=>setTimeout(r,300));
    const tabletRatio = await contrast();
    check(tabletRatio >= 7, `fr ${dark?'dark':'light'}: the tablet staff sign-in title still reads once the screen is wider (contrast ${tabletRatio.toFixed(1)})`);
    await context.close();
  }
  // Isolated production-layout fixtures: application scripts are NOT run.
  // These are not authenticated sessions and cannot read or write a merchant.
  for (const [file,role,screen] of [['kiwi-serveur.html','Team','screen-main'],['kiwi-cuisine.html','Kitchen','screen']]) {
    for (const [lang,dark] of forLocales([['fr',false],['en',true],['ar',true]])) {
      const {page,context}=await phone(lang,dark);
      // coverage: surface=native-shell locale=fr viewport=phone
      // coverage: surface=native-shell locale=en viewport=phone
      // coverage: surface=native-shell locale=ar viewport=phone
      await page.goto(base+'/index.html');
      const raw=fs.readFileSync(path.join(root,file),'utf8');
      await page.evaluate(({raw,screen,lang,dark,base})=> {
        const parsed=new DOMParser().parseFromString(raw,'text/html');
        document.head.innerHTML='<base href="'+base+'/"><meta name="viewport" content="width=device-width,initial-scale=1">'+[...parsed.querySelectorAll('style,link[rel="stylesheet"]')].map(n=>n.outerHTML).join('')+'<link rel="stylesheet" href="native-runtime.css">';
        document.body.innerHTML='';document.body.className='';
        const node=parsed.getElementById(screen);node.hidden=false;node.inert=false;node.classList.add('is-active');node.setAttribute('aria-hidden','false');
        document.body.append(document.importNode(node,true));
        document.documentElement.lang=lang;document.documentElement.dir=lang==='ar'?'rtl':'ltr';document.documentElement.dataset.theme=dark?'dark':'light';
        document.querySelectorAll('#screen-main .bottom-tabs button').forEach(b=>b.addEventListener('click',()=> {
          document.querySelectorAll('.bottom-tabs button').forEach(x=>x.setAttribute('aria-pressed',String(x===b)));window.__forwarded=b.dataset.tab;
        }));
        history.replaceState(null,'',screen==='screen-main'?'kiwi-serveur.html':'kiwi-cuisine.html');
      },{raw,screen,lang,dark,base});
      for (const s of NATIVE_RUNTIME_SCRIPTS) await page.addScriptTag({url:base+'/'+s}); await sleep(500);
      check(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),`${role} ${lang}: isolated phone fixture has no horizontal overflow`);
      check(await page.evaluate(()=>{const b=document.querySelector('.kiwi-native-burger');if(!b)return false;b.click();return document.body.classList.contains('kiwi-native-menu-open')&&[...document.querySelectorAll('.kiwi-native-menu [data-kno-account]')].map(x=>x.dataset.knoAccount).join(',')==='change-role,sign-out';}),`${role} ${lang}: the header menu opens the account drawer, without account deletion or AI privacy (owner-only)`);
      await page.evaluate(()=>document.querySelector('.kiwi-native-menu-close').click());
      if(role==='Team') {
        check(await page.evaluate(()=>window.__host.tabs.map(t=>t.id).join(',')==='tables,menu,notifications,profil'),'Team publishes its actual four routes, no More tab');
        for(const id of ['menu','notifications','profil','tables']) {
          await page.evaluate(id=>window.KiwiNativeHostAction({action:'navigate',id}),id);
          check(await page.evaluate(id=>window.__forwarded===id && window.__host.selected===id,id),'Team host forwards '+id+' and tracks selection');
        }
      } else {
        // Synthetic long tickets in the actual production markup, no KDS APIs.
        await page.evaluate(()=> {
          document.querySelectorAll('.stack').forEach((s,i)=> {
            s.innerHTML='<article class="tk"><div class="tk-top"><span class="tk-no">Demo '+(i+1)+'</span><span class="tk-timer">12:45</span></div><ul class="tk-items"><li><span class="tk-q">2×</span><span class="tk-n">Synthetic long kitchen item with preparation notes and allergen instructions<span class="tk-note">Layout fixture only, not a merchant order</span></span></li></ul><button class="tk-act act-ready">Fixture action</button></article>';
          });
        });
        const queues = await page.evaluate(()=>[...document.querySelectorAll('.col')].map(c=>getComputedStyle(c).display));
        check(queues.length===3 && queues.every(d=>d==='flex'),'Kitchen phone exposes new, preparation and pass queues');
        const ticket = await page.evaluate(()=> {
          const b=document.querySelector('#s-pass .tk-act'); b.scrollIntoView({block:'center'});
          const r=b.getBoundingClientRect();
          return {top:r.top,bottom:r.bottom,height:r.height,overflow:document.documentElement.scrollWidth-innerWidth};
        });
        check(ticket.height>=44 && ticket.top>=62 && ticket.bottom<874-34 && ticket.overflow<=0,'long Kitchen ticket stays readable and its action can be reached');
        await page.evaluate(()=>document.querySelector('.cols').scrollTop=0);
      }
      await page.screenshot({path:path.join(work,`${role.toLowerCase()}-fixture-${lang}.png`)});
      await context.close();
    }
  }
  console.log(`native-pass2-browser-test: ${checks} controls passed; evidence: ${work}`);
} finally { await browser.close(); await new Promise(r=>server.close(r)); }
