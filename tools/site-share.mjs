// Offline, on demand after changing a title or screenshot. Regular builds
// refer to these checked-in 1200x630 cards and need no browser.
import fs from 'node:fs';
import { launchShell } from './site-chrome-shell.mjs';
import { STR } from '../functions/api/_directory-strings.js';
import { pricingCopy } from './landing-pricing.mjs';
import { esc } from './site-chrome.mjs';

const uri=(file,type)=>'data:'+type+';base64,'+fs.readFileSync(file).toString('base64');
const latin=uri('assets/fonts/inter-tight-latin.woff2','font/woff2');
const arabic=uri('assets/fonts/plex-arabic-700.woff2','font/woff2');
const cards=new Map();
for (const [,rel] of fs.readFileSync('sitemap.xml','utf8').matchAll(/<loc>https:\/\/kiwi-os\.com\/([^<]+)<\/loc>/g)) {
  const file=rel+(rel.endsWith('/')?'index.html':'.html');
  const html=fs.readFileSync(file,'utf8');
  const name=html.match(/property="og:image" content="https:\/\/kiwi-os.com\/assets\/site\/share\/([\w-]+).jpg/);
  if (!name) continue;
  const title=html.match(/<title>([^<]+)<\/title>/)[1].replace(/^(Kiwi · |Kiwi : )| · Kiwi$/g,'');
  const locale=rel.endsWith('/')?rel.split('/')[0]:'fr';
  const shot=html.match(/src="\/(assets\/site\/shots\/[^"?]+\.webp)/)?.[1];
  const fact=name[1].startsWith('commerce-')?pricingCopy[locale].quote:
    ['fr','ar','en'].includes(locale)&&shot?{fr:'15 jours d’essai',ar:'تجربة لمدة 15 يوماً',en:'15-day trial'}[locale]:'';
  cards.set(name[1],{title,locale,shot,fact});
}
for(const locale of ['ar','en','fr']) cards.set('directory-'+locale,{title:STR[locale].hubTitle,locale});
fs.mkdirSync('assets/site/share',{recursive:true});
const browser=await launchShell();
try {
  const page=await browser.newPage();
  await page.setViewport({width:1200,height:630});
  for (const [id,{title,locale,shot,fact}] of cards) {
    const rtl=locale==='ar';
    await page.setContent(`<!doctype html><html dir="${rtl?'rtl':'ltr'}" lang="${locale}"><style>
    @font-face{font-family:Kiwi;src:url(${latin})} @font-face{font-family:Arabic;src:url(${arabic})}
    body{margin:0;background:radial-gradient(ellipse at 75% 150%,#0B6E4F 0%,#000 58%);color:#f7f5f0;padding:62px 68px;height:506px;font:700 62px Kiwi,Arabic;letter-spacing:${rtl?'0':'-2px'}}
    b{color:#7DF2B0;font-size:66px;letter-spacing:-3px}
    h1{width:${shot?555:1010}px;font-size:76px;line-height:${rtl?1.32:1.04};margin:42px 0 0;text-wrap:balance}
    small{position:absolute;bottom:54px;font-size:36px;color:#7DF2B0;letter-spacing:0}
    img{position:absolute;inset-inline-start:664px;top:82px;height:462px;width:auto;border:6px solid #f7f5f0;border-radius:26px}
    </style><b>Kiwi</b><h1>${title}</h1><small>${fact?esc(fact)+' · ':''}kiwi-os.com</small>
    ${shot?'<img src="'+uri(shot,'image/webp')+'">':''}</html>`);
    const fits=await page.evaluate(async () => {
      await document.fonts.ready;
      const h=document.querySelector('h1');
      for(let n=76;n>=40;n-=2){
        h.style.fontSize=n+'px';
        if(h.getBoundingClientRect().bottom<510 && h.scrollWidth<=h.clientWidth+1)return true;
      }
    });
    if(!fits)throw Error(id);
    await page.screenshot({path:'assets/site/share/'+id+'.jpg',type:'jpeg',quality:90});
  }
  console.log(cards.size+' preview cards');
} finally { await browser.close(); }
