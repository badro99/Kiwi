// Final pass over the four frozen exports. Keep HTML and inline Flight in sync
// without rebuilding the app chunks or editing the archived English site.
import fs from 'node:fs';
import { TRADES } from '../content/site/manifest.mjs';
import { pricingCopy } from './landing-pricing.mjs';
const legacy = JSON.parse(fs.readFileSync('content/landing-buyer.json','utf8'));

export function legacyPages() {
  return Object.entries(legacy).map(([locale,c])=>{
    const route = '/'+locale+'/';
    const p = pricingCopy[locale];
    let html = fs.readFileSync(locale+'/index.html','utf8')
      .replaceAll(c.oldMeta,p.metadataDescription).replaceAll(c.oldHero,p.hero)
      .replaceAll(c.oldLanguages,c.languages).replaceAll(c.oldCta,c.cta)
      .replaceAll('Sprich mit jemandem','Kontakt aufnehmen').replaceAll('Boden','Gastraum');
    let n=0;
    html = html.replace(/id="kw-spark"|url\(#kw-spark\)/g,match=>match.replace('kw-spark','kw-spark-'+(match.startsWith('id')?++n:n)));
    const links=c.trades.split('|').map((label,i)=>'<a hreflang="en" href="'+TRADES[i].routes.en+'">'+label+' (EN)</a>').join(' · ');
    const help = '<nav data-buyer-links style="padding:24px;text-align:center;line-height:2">'+links+'</nav>';
    html = html.replace(/<nav data-buyer-links[^>]*>[\s\S]*?<\/nav>/g,'').replace('</body>',help+'</body>');
    const image='https://kiwi-os.com/assets/site/share/home-'+locale+'.jpg';
    const oldImage = html.match(/property="og:image" content="([^"]+)"/)[1];
    html = html.replaceAll(oldImage,image)
      .replace(/((?:og|twitter):image:type" content=")image\/png/g,'$1image/jpeg')
      .replace(/<meta (?:name|property)="(?:og|twitter):image:alt"[^>]*>/g,'')
      .replace('</head>','<meta property="og:image:alt" content="'+c.description+'"/><meta name="twitter:image:alt" content="'+c.description+'"/></head>');
    return {route,html};
  });
}
