// Public extraction, directory and operational reports. All data stays in memory.
import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { SITE_LOCALES, TRADES, FEATURE_LINKS, COMMERCE } from '../content/site/manifest.mjs';
import { decisions, routes } from '../content/site/decisions.mjs';
import { verifyStory } from '../content/site/stories.mjs';
import { buyer } from '../content/site/buyer.mjs';
import { TOPICS } from '../content/guides/manifest.mjs';
import { prices } from './landing-pricing.mjs';
import { normalizePhone,phoneKey } from '../functions/api/_phone.js';
import { cleanPhone, demoSource, slotDate } from '../functions/api/_demo-requests.js';
import { directoryPage, BASE } from '../functions/api/_directory-page.js';
import { directoryDb } from './directory-fixture.mjs';
import { outcomes } from './site-outcomes.mjs';

const read = file=>fs.readFileSync(file,'utf8');
const routeHTML = route=>read(route.slice(1)+(route.endsWith('/')?'index.html':'.html'));
const main = route=>routeHTML(route).split('<main')[1].split('</main>')[0];
const strip = html=>html.replace(/<[^>]+>/g,' ').replace(/&(?:nbsp|#8239);/g,' ').replace(/\s+/g,' ').trim();
const graph = html=>JSON.parse(html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)[1])['@graph'];
const report = createRequire(import.meta.url)('../assets/status-live.js');
const {DB,sql}=directoryDb({seed:false});
const phone={window:{},document:{addEventListener(){}}};
vm.runInNewContext(read('assets/phone.js'),phone);
const mobile=Array.from({length:10},(_,i)=>i===1?6:i%9).join('');
for (const offset of [0x660,0x6f0]) {
  const local='\u200f'+mobile.replace(/\d/g,x=>String.fromCharCode(offset+Number(x)));
  for(const raw of [local,'+212'+local.slice(2),'00212'+local.slice(2)]) {
    assert.ok(cleanPhone(raw)===mobile && phoneKey(raw)===phone.window.KiwiPhone.digits(raw));
    assert.ok(phone.window.KiwiPhone.normalize(raw)===normalizePhone(raw));
  }
}
for (const bad of [mobile.slice(1,6),'04'+mobile.slice(2),'+212'+mobile.slice(3),'1'+mobile,'x'+mobile])
  assert.ok(!normalizePhone(bad) && !phone.window.KiwiPhone.valid(bad) && !cleanPhone(bad));
assert.ok(slotDate('today',Date.parse('2026-12-10T23:30:00Z')).includes('10'));
assert.ok(slotDate('tomorrow',Date.parse('2026-12-10T23:30:00Z')).includes('11'));
assert.equal(demoSource('/fr/annuaire/private/?x=sensitive'),'/fr/annuaire/');
assert.equal(demoSource('/en/unrecognized/'),'');
assert.equal(demoSource(encodeURI(TRADES[1].routes.ar)),TRADES[1].routes.ar);
const urls=[...read('sitemap.xml').matchAll(/<loc>https:\/\/kiwi-os.com([^<]+)<\/loc>/g)].map(m=>decodeURI(m[1]));
assert.equal(urls.length,82);
assert.equal(new Set(urls).size,82);
const llms=read('llms.txt');
let claims=0;
for(const route of urls){
  const html=routeHTML(route), head=html.split('</head>')[0];
  const info=key=>head.match(new RegExp('(?:property|name)="'+key+'" content="([^"]*)"'))?.[1];
  assert.ok(!/^\/(?:404|dashboard|robot|$)/.test(route));
  for (const key of ['og:title','og:description','og:image:alt','og:image:type','twitter:title','twitter:description','twitter:image:alt']) assert.ok(info(key),route+' '+key);
  assert.equal(info('twitter:image'),info('og:image'));
  assert.ok(info('og:image').startsWith('https://kiwi-os.com/'));
  const bytes=fs.readFileSync(new URL(info('og:image')).pathname.slice(1));
  assert.equal(info('og:image:width'),'1200');
  assert.equal(info('og:image:height'),'630');
  if(info('og:image:type')==='image/png'){
    assert.equal(bytes.readUInt32BE(16),1200);assert.equal(bytes.readUInt32BE(20),630);
  } else {
    assert.equal(info('og:image:type'),'image/jpeg');
    assert.equal(bytes.readUInt16BE(0),0xffd8);
    const pos=bytes.indexOf(Buffer.from([255,192]));
    assert.ok(pos>0 && bytes.readUInt16BE(pos+5)===630 && bytes.readUInt16BE(pos+7)===1200);
  }
  assert.ok(!/document\.documentElement\.classList\.add\(['"]js/.test(head),route);
  if (!route.endsWith('/')) continue;
  const nodes=graph(html);
  claims+=(html.match(/data-claim="/g)||[]).length;
  for(const node of nodes) {
    if(node['@type']==='BreadcrumbList') node.itemListElement.forEach((v,i)=>assert.equal(v.position,i+1));
    if(node['@type']==='SoftwareApplication') for(const offer of [].concat(node.offers||[])){
      assert.ok(offer.name && +offer.price>0 && offer.priceCurrency==='MAD',route);
      const spec=offer.priceSpecification;
      assert.equal(Number(offer.price),Number(spec.price));
      if(spec.billingDuration==='P1Y') assert.ok(prices.some(p=>p.total===+offer.price));
      else assert.ok(prices.some(p=>p.monthly===+offer.price));
    }
  }
  for(const [tag] of html.matchAll(/<img [^>]+>/g)){
    assert.ok(/\balt="/.test(tag),route);
    if (/src="\/assets\/(?:site\/shots|features)\/[^"]+.webp/.test(tag)){
      assert.ok(/\balt="[^"]+"/.test(tag) && tag.includes('srcset='),route);
    }
  }
  for(const [,paths] of html.matchAll(/(?:data-)?srcset="([^"]+site\/responsive\/[^"]+)"/g))
    for(const entry of paths.split(', '))assert.ok(fs.existsSync(entry.split(/[? ]/)[0].slice(1)),route+' missing responsive image');
  if (/^\/(de|nl|it|es)\//.test(route)){
    const c=JSON.parse(read('content/landing-buyer.json'))[route.slice(1,3)];
    assert.equal(info('description'),c.description);
    assert.ok(html.includes(c.cta) && html.includes(c.account) && !html.includes(c.oldLanguages));
    const ids=[...html.matchAll(/id="(kw-spark[^"]*)"/g)].map(m=>m[1]);
    assert.ok(ids.length>1 && new Set(ids).size===ids.length);
    assert.equal((html.match(/hreflang="en" href="\/en\//g)||[]).length,6);
  } else {
    assert.ok(/class="brand(?: brand--commerce)?"[^>]+aria-label="[^"]+"/.test(html),route);
    assert.ok(llms.includes('https://kiwi-os.com'+encodeURI(route)),route);
  }
}
assert.equal(claims,546);
assert.throws(()=>verifyStory({approved:false}), /approval/);
assert.throws(()=>verifyStory({approved:true,redacted:false}), /redacted/);
const frHome=main('/fr/');
assert.ok(/data-claim="caisse.offline"[^<]*><div class="feat-copy">[^]*?La caisse enregistre les ventes sur l’appareil sans Internet. Les ventes se synchronisent au retour de la connexion\./.test(frHome),'Sales persist locally and sync when connected');
assert.ok(/data-claim="caisse.cloudprint"><details><summary>[^<]+<\/summary><p>Sur iPad, le ticket passe par Internet puis par le programme Kiwi au comptoir\./.test(frHome),'Online relay is explicit before testing an iPad');
for (const [question,path,answer,reference,source] of JSON.parse(read('content/site/answers.json'))) {
  const page = routeHTML(path);
  const nodes=graph(page);
  assert.ok(strip(main(path)).includes(answer) && llms.includes(reference),question);
  if (source==='faq') assert.ok(nodes.find(n=>n['@type']==='FAQPage').mainEntity.some(q=>q.acceptedAnswer.text.includes(answer)),question);
  if (source==='offer') assert.ok(nodes.find(n=>n['@type']==='SoftwareApplication').offers.some(o=>+o.price===399 && o.priceSpecification.billingDuration==='P1M'),question);
}
for(const l of SITE_LOCALES) {
  const d=decisions[l], home='/'+l+'/', h=main(home);
  assert.ok(h.indexOf('id="pricing"')<h.indexOf('class="feats"'));
  assert.ok(h.includes('data-billing-status') && h.includes('data-device'));
  assert.equal((h.match(/<template data-example=/g)||[]).length,5);
  assert.equal((h.match(/data-intent=/g)||[]).length,6);
  assert.ok(h.includes(d.tests) && h.includes(d.priceTitle));
  assert.ok(h.includes(buyer[l].need));
  assert.ok(h.includes('1 850</bdi> درهم'));
  const faq=graph(routeHTML(home)).find(n=>n['@type']==='FAQPage');
  d.questions.forEach(q=>assert.ok(h.includes(q) && faq.mainEntity.some(f=>f.name===q)));
  const offers=graph(routeHTML(routes.price[l])).find(n=>n['@type']==='SoftwareApplication').offers;
  assert.equal(offers.length,7);
  assert.deepEqual(offers.filter(o=>o.priceSpecification.billingDuration==='P1Y').map(o=>+o.price),[1188,2988,4188]);
  for(const offer of offers){
    assert.equal(offer.priceSpecification.valueAddedTaxIncluded,false);
    assert.equal(decodeURI(new URL(offer.url).pathname),routes.price[l]);
    assert.ok(main(routes.price[l]).includes('id="'+new URL(offer.url).hash.slice(1)+'"'));
  }
  assert.ok(!graph(routeHTML(COMMERCE.routes[l])).some(n=>n['@type']==='SoftwareApplication'));
  assert.ok(main(routes.trust[l]).includes('dpo@kiwi-os.com'));
  assert.ok(main(routes.stories[l]).includes(d.invite));
  assert.ok(main(routes.move[l]).includes('/assets/site/catalogue.csv'));
  for(const t of TRADES){
    const text=main(t.routes[l]);
    assert.ok(text.includes(d.trades[t.id][1]) && text.includes(routes.move[l]),t.id);
    assert.ok(text.includes('data-zoom'));
  }
  for (const k of ['stock','caisse','orderpro']) assert.ok(TRADES.some(t=>main(FEATURE_LINKS[k][l]).includes(t.routes[l]+'#plan')));
  assert.ok(d.matrix.every(v=>main(FEATURE_LINKS.caisse[l]).includes(v)));
  for(const k of ['Basic','Plus','Pro']) assert.ok(main(FEATURE_LINKS.stock[l]).split('class="hero-actions"')[0].includes(k));
  for (const t of TOPICS) {
    const doc=main(t.routes[l]);
    assert.ok(doc.includes(TRADES[0].routes[l]+'#plan') && doc.includes('plan=pro') && doc.includes('data-kiwi-demo'),l+' '+t.id);
    assert.ok(doc.indexOf('guide-offer') > 0 && doc.indexOf('guide-offer') < doc.indexOf('<section class="faq"'));
    if (t.id==='pos'){
      assert.ok(doc.includes('id="worksheet"') && d.worksheet.every(w=>doc.includes(w)));
      const q=graph(routeHTML(t.routes[l])).find(n=>n['@type']==='FAQPage');
      assert.ok(q.mainEntity[0].acceptedAnswer.text.replace(/[\s,]/g,'').includes('4188'));
    }
  }
  for (const components of [{},{dashboard:'operational'},{dashboard:'unknown'}]) {
    const summary=report.view({ok:true,components},l);
    assert.equal(summary.text,report.T[l].partial);
    assert.equal(summary.rows.print.state,'unknown');
  }
  assert.equal(report.view({ok:true,components:{caisse:'down'}},l).hero,'down');
  assert.equal(report.view({ok:true,components:Object.fromEntries(report.KEYS.map(k=>[k,'operational']))},l).hero,'operational');
  assert.ok(read('status.html').includes('data-st="scope"') && read('support.html').includes('id="printer-'+l+'"'));
}
const seeded=directoryDb();
for(const l of SITE_LOCALES) {
  const get=rel=>directoryPage({request:new Request('https://kiwi-os.com'+BASE[l]+rel),env:{DB:seeded.DB}},l);
  for (const rel of ['?page=20','casablanca/?page=20','casablanca/cafe/?page=20']) {
    const r=await get(rel);
    assert.equal(r.status,404);
    assert.ok((await r.text()).includes('noindex'));
  }
  const empty=await get('?ville=agadir');
  assert.equal(empty.status,200);
  assert.ok((await empty.text()).includes('noindex'));
  const listing=await (await get('cafe-atlas-casablanca/')).text();
  assert.ok(listing.includes('data-copy-listing') && listing.includes(TRADES[0].routes[l]));
  assert.ok(listing.includes('light.css') && !listing.includes('aura-dots') && !listing.includes('prive@example.com'));
}
seeded.sql.close();
const now=Date.parse('2026-12-12T12:00Z');
const account=sql.prepare("INSERT INTO accounts(id,email,name,business,salt,hash,created_ts) VALUES(?,?,'Fixture','Demo','','',?)");
for(const id of ['one','two','old','test'])account.run(id,id+'@example.invalid',id==='old'?1:now-50);
sql.prepare("INSERT INTO store_docs VALUES('one','signup-plan',?,1,?)").run(JSON.stringify({plan:'pro',period:'annual'}),now);
for(const id of ['one','two','old','test'])sql.prepare("INSERT INTO merchant_config(merchant,account_id,features,plan,subscription_kind,subscription_start,test_account,updated_ts) VALUES(?,?,'{}','basic',?,'2026-12-11',?,?)").run(id,id,id==='two'?'trial':'paid',+(id==='test'),now);
const record=sql.prepare("INSERT OR IGNORE INTO demo_requests(id,reference,created_ts,first_name,business,trade,phone,note,lang,page,status,notified) VALUES(?,?,?,'Fixture',?,'restaurant',?,'[Kiwi Ultra]','ar','/ar/guides/private/ ',?,'failed')");
for(const id of ['new','new','old','spam','test'])record.run(id,id,id==='old'?1:now-60,id==='test'?'TEST KIWI':'Demo',mobile,id==='spam'?'spam':'new');
const counts=outcomes(sql,now);
assert.equal(counts.signup.created,2);
assert.equal(counts.signup.preference.pro,1);
assert.equal(counts.signup.currentPlan.basic,2);
assert.equal(counts.signup.confirmedPaidStarts,1);
assert.equal(counts.paidStarts.owners,2);
assert.equal(counts.demo.saved,1);
assert.equal(counts.demo.kind.quote,1);
assert.equal(counts.demo.source['/ar/guides/'],1);
assert.equal(counts.backlog.failedNotification,2);
assert.ok(!JSON.stringify(counts).includes(mobile) && !JSON.stringify(counts).includes('private'));
sql.close();
console.log('Buyer checks passed across all indexed routes, directory fixtures and the weekly report');
