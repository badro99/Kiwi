import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const memory = new Map();
const storage = { getItem:k=>memory.get(k)||null, setItem:(k,v)=>memory.set(k,String(v)) };
const node = () => ({
  dataset:{}, style:{}, classList:{add(){},remove(){},toggle(){}},
  addEventListener(){}, removeEventListener(){}, appendChild(){}, remove(){},
  setAttribute(){}, removeAttribute(){}, getAttribute(){return null;},
  querySelector(){return null;}, querySelectorAll(){return [];},
  textContent:'', innerHTML:'', id:'', click(){},
});
const document = {
  head:node(), body:node(), documentElement:node(),
  createElement:node, getElementById(){return null;},
  querySelector(){return null;}, querySelectorAll(){return [];},
};
let dashPage = null;
const ctx = { console, Date, Intl, localStorage:storage, setTimeout(){},
  CustomEvent, window:{ localStorage:storage, KiwiEnv:{isReal:()=>true}, addEventListener(){}, dispatchEvent(){},
    KiwiCloudDoc:null, KiwiI18n:{getLang:()=> 'fr'},
    KiwiVenue:{ isCustom:()=>true, getCurrentVenue:()=> 'qa-drawers', getCurrentVenueData:()=>({slug:'qa-drawers',name:'QA'}) },
    Kiwi:{ handlers:{}, appPage:(_nav,data)=>{ dashPage=data; return {el:node()}; } },
  }, document };
vm.createContext(ctx);
vm.runInContext(fs.readFileSync(new URL('../assets/day-report.js',import.meta.url),'utf8'),ctx);
const R=ctx.window.KiwiDayReport;
const day='2026-09-08',store={slug:'qa-drawers',name:'QA'};
const ts=h=>Date.parse('2026-09-08T'+h+':00Z');
const sale=(id,amount,h,kind)=>({id,amount,ts:ts(h),method:'cash',kind});
const morning=[sale('a',70,'11:30'),sale('b',35,'11:33'),sale('c',25,'11:40'),sale('d',10,'11:46')];
const afternoon=[sale('e',45,'12:09'),sale('r',-10,'12:10','refund')];
const build=(sales,session)=>R.build({day,store,sales,session});
const one=build(morning,{sessionId:'s1',openedAt:ts('11:28'),closedAt:ts('11:56'),openingFloat:500,countedCash:640,closedBy:'Owner'});
assert.equal(one.cash.ecart,0); R.save(one);
const twoSession={sessionId:'s2',openedAt:ts('12:03'),openingFloat:500,closedBy:'Wrong current cashier',cashMovements:[{ts:ts('12:11'),type:'in',amount:50}]};
const open=build(afternoon,twoSession);
assert.equal(open.closedBy,'');
R.save(open,{reopen:false,note:'en cours'});
R.save(build(afternoon,twoSession),{reopen:false,note:'en cours'});
assert.equal(R.load(day,store.slug).closedCount,1);
assert.equal(R.closureRevisions(R.load(day,store.slug)).length,1);
const two=build(afternoon,{...twoSession,closedAt:ts('12:12'),countedCash:585,closedBy:'Owner'});
assert.equal(two.cash.ecart,0);R.save(two);R.save({...two});
const snap=R.load(day,store.slug);
assert.equal(snap.closedCount,2,'retry of same close is idempotent');
assert.equal(R.closureRevisions(snap).length,2,'autosaves are not closures');
assert.equal(snap.drawerSessions.length,2,'both drawers retained');
assert.deepEqual(Array.from(snap.drawerSessions,s=>s.cash.ecart),[0,0]);
const daily=R.inheritDrawers(build(morning.concat(afternoon),{...twoSession,closedAt:two.closedAt,countedCash:585}),snap);
assert.equal(daily.net,175);assert.equal(daily.gross,185);assert.equal(daily.txns,5);
assert.equal(daily.cash.expected,585,'daily refresh must not invent725 expected');
assert.equal(daily.cash.ecart,0);
assert.deepEqual(Array.from(R.drawerSessions(daily),s=>s.cash.expected),[640,585]);
assert.equal(R.closureRevisions({revisions:[{at:1,note:'en cours'},{at:2,note:'clôture'},{at:2,note:'clôture'},{at:3,note:'réouverture'}]}).length,2);
/* The OPEN drawer follows the live sales of its own window (Amira, 29/10: the
 * till's last snapshot left before the last cash sale, the dashboard drawer
 * read 1 900 MAD short). A closed drawer keeps its frozen figures. */
{
  const fDay='2026-09-11', fts=h=>Date.parse('2026-09-11T'+h+':00Z'), fsale=(id,amount,h)=>({id,amount,ts:fts(h),method:'cash'});
  const fbuild=(sales,session)=>R.build({day:fDay,store,sales,session});
  const am=[fsale('m1',100,'10:05')], pm=[fsale('p1',60,'12:16')];
  R.save(fbuild(am,{sessionId:'f1',openedAt:fts('10:00'),closedAt:fts('11:00'),openingFloat:500,countedCash:600,closedBy:'Owner'}));
  R.save(fbuild(pm,{sessionId:'f2',openedAt:fts('12:15'),openingFloat:200,cashMovements:[{ts:fts('12:17'),type:'out',amount:20}]}),{reopen:false,note:'en cours'});
  const openSnap=R.load(fDay,store.slug);
  const liveOpts={day:fDay,store,sales:am.concat(pm,[fsale('late',100,'12:20'),{id:'cardlate',amount:50,ts:fts('12:21'),method:'card'}]),session:{}};
  const followed=R.inheritDrawers(R.build(liveOpts),openSnap,liveOpts);
  const rows=R.drawerSessions(followed);
  assert.deepEqual(Array.from(rows,s=>s.cash.expected),[600,340],'closed drawer frozen; open drawer = 200 float + 160 cash − 20 out');
  assert.equal(rows[1].cash.sales,160,'open drawer counts only cash sales of its own window, including the late one');
  assert.equal(rows[1].cash.opening,200,'open drawer keeps the till float');
  assert.equal(followed.cash.expected,340,'top-level drawer follows the open session');
  assert.equal(R.drawerSessions(openSnap)[1].cash.expected,240,'the stored snapshot itself is not mutated');
  assert.equal(R.inheritDrawers(R.build(liveOpts),openSnap).cash.expected,240,'without build options the snapshot drawer is kept');
}
const legacy={...two};delete legacy.drawerSessions;delete legacy.sessionId;
const legacyDay=R.inheritDrawers(build(morning.concat(afternoon),{}),legacy);
assert.equal(legacyDay.cash.ecart,0,'legacy drawer evidence survives feed rebuild');
assert.equal(R.drawerSessions(legacyDay).length,1,'do not invent missing historical drawers');

/* Session identity is terminal + session, not sessionId alone. Two terminals
 * can legitimately reuse the same till session key without collapsing their
 * counted evidence into one drawer. */
const collisionDay='2026-09-09';
const collision=(reportDay,terminalId,openedAt,closedAt,countedCash)=>R.build({day:reportDay,store,sales:[],session:{
  sessionId:'same-session-key', terminalId, openedAt, closedAt,
  openingFloat:500, countedCash, closedBy:'Owner',
}});
R.save(collision(collisionDay,'terminal-a',ts('13:00'),ts('13:10'),500));
R.save(collision(collisionDay,'terminal-b',ts('13:20'),ts('13:30'),500));
const collisionSnap=R.load(collisionDay,store.slug);
assert.equal(R.drawerSessions(collisionSnap).length,2,'same session key on distinct terminals stays distinct');
assert.equal(R.closureRevisions(collisionSnap).length,2,'terminal/session collision keeps both closure events');

/* Cloud snapshots are not additive reports. A stale open snapshot for the
 * same terminal/session may have a later client clock, but it must not erase
 * the already-counted final drawer or its author. The production merge helper
 * keeps the explicit closure revision and marks the contradictory overlap. */
const cloudDay='2026-09-10';
const cloudTs=h=>Date.parse('2026-09-10T'+h+':00Z');
const finalDrawer=R.build({day:cloudDay,store,sales:[{id:'cloud-sale',amount:85,ts:cloudTs('14:05'),method:'cash'}],session:{
  sessionId:'same-session-key', terminalId:'cloud-terminal', openedAt:cloudTs('14:00'),
  closedAt:cloudTs('14:10'), openingFloat:500, countedCash:585, closedBy:'Owner',
}});
R.save(finalDrawer,{by:'Owner'});
const finalSnapshot=R.load(cloudDay,store.slug);
const staleSnapshot=R.build({day:cloudDay,store,sales:[],session:{
  sessionId:'same-session-key', terminalId:'cloud-terminal', openedAt:cloudTs('14:00'),
  openingFloat:500, countedCash:725, closedBy:'Wrong stale actor',
}});
staleSnapshot.builtAt=Number(finalSnapshot.builtAt)+100000;
staleSnapshot.cash.expected=725;
const merged=R.mergeDaySnapshots(finalSnapshot,staleSnapshot);
assert.equal(R.drawerSessions(merged)[0].cash.expected,585,'stale cloud snapshot cannot replace final drawer expected');
assert.equal(merged.closed,true,'stale open snapshot cannot reopen final aggregate');
assert.equal(merged.closedBy,'Owner','stale snapshot cannot erase closure actor');
assert.equal(merged.closedCount,1,'overlapping snapshots do not double-count closure');
assert.equal(R.closureRevisions(merged).length,1,'overlapping snapshots keep one explicit closure revision');
assert.equal(merged.snapshotConflicts.length,1,'contradictory same-session snapshots are explicitly flagged');
const countedConflict=R.build({day:cloudDay,store,sales:[{id:'cloud-sale',amount:85,ts:cloudTs('14:05'),method:'cash'}],session:{
  sessionId:'same-session-key', terminalId:'cloud-terminal', openedAt:cloudTs('14:00'),
  closedAt:cloudTs('14:10'), openingFloat:500, countedCash:600, closedBy:'Owner',
}});
countedConflict.builtAt=Number(finalSnapshot.builtAt)+200000;
const countedMerged=R.mergeDaySnapshots(finalSnapshot,countedConflict);
assert.equal(countedMerged.snapshotConflicts.length,1,'same expected with different counted cash is flagged');
assert.equal(countedMerged.snapshotConflicts[0].right.counted,600,'counted cash is retained in conflict evidence');
assert.equal(countedMerged.snapshotConflicts[0].right.ecart,15,'variance is retained in conflict evidence');
const openEarly=R.build({day:cloudDay,store,sales:[],session:{
  sessionId:'progress-session', terminalId:'progress-terminal', openedAt:cloudTs('15:00'), openingFloat:500,
}});
const openLater=R.build({day:cloudDay,store,sales:[],session:{
  sessionId:'progress-session', terminalId:'progress-terminal', openedAt:cloudTs('15:00'), openingFloat:500,
  cashMovements:[{ts:cloudTs('15:05'),type:'in',amount:10}],
}});
openLater.builtAt=Number(openEarly.builtAt)+1;
const openMerged=R.mergeDaySnapshots(openEarly,openLater);
assert.equal(openMerged.snapshotConflicts.length,0,'normal open-session progression is not flagged as a closure conflict');
assert.equal(R.drawerSessions(openMerged)[0].cash.expected,510,'newer open-session drawer row is retained');
const closedPlusNewOpen=R.mergeDaySnapshots(finalSnapshot,openLater);
assert.equal(closedPlusNewOpen.closed,true,'closed aggregate remains final while a new session is open');
assert.equal(R.drawerSessions(closedPlusNewOpen).length,2,'new open drawer is merged without replacing the closed aggregate');
assert.equal(R.drawerSessions(closedPlusNewOpen).find((s)=>s.sessionId==='progress-session').cash.expected,510,
  'new open drawer cash state remains available alongside the closed aggregate');

/* Load the production dashboard resolver and both export surfaces. The seam is
 * the same local report store and KiwiSales/KiwiRefunds adapters used by the
 * shipped modules; no resolver or export arithmetic is copied into this test. */
const feedSales=morning.concat([sale('e',45,'12:09')]);
ctx.window.KiwiSales={list:()=>feedSales};
ctx.window.KiwiRefunds={list:()=>[sale('r',10,'12:10','refund')]};
ctx.window.KiwiLive={status:()=>({on:false,backfillComplete:false})};
R.today=()=>day;
R.lastClosedDay=()=>day;
for (const file of ['../assets/day-report-export.js','../assets/day-report-dash.js']) {
  vm.runInContext(fs.readFileSync(new URL(file,import.meta.url),'utf8'),ctx,{filename:file});
}
assert.equal(typeof ctx.window.Kiwi.handlers['nav-rapport'],'function','dashboard report route is installed');
ctx.window.Kiwi.handlers['nav-rapport']();
assert.ok(dashPage && dashPage.body,'dashboard resolver rendered a report page');
assert.match(dashPage.body,/175(?:[.,]00)?\s*MAD/,'dashboard displays net 175');
assert.match(dashPage.body,/185(?:[.,]00)?\s*MAD/,'dashboard displays gross 185');
assert.match(dashPage.body,/640(?:[.,]00)?\s*MAD/,'dashboard displays first drawer expected 640');
assert.match(dashPage.body,/585(?:[.,]00)?\s*MAD/,'dashboard displays latest drawer expected 585, not 725');
assert.doesNotMatch(dashPage.body,/Wrong current cashier/,'open-session actor is absent from the closed-actor surface');

const Export=ctx.window.KiwiDayReportExport;
const resolved=Export.resolveCurrent();
assert.equal(resolved.net,175,'export resolver returns net 175');
assert.equal(resolved.gross,185,'export resolver returns gross 185');
assert.equal(resolved.cash.expected,585,'export resolver keeps latest expected 585');
assert.deepEqual(Array.from(R.drawerSessions(resolved),s=>s.cash.expected),[640,585],'export resolver keeps both drawer expected values');
const csv=Export.build(resolved,{summary:true,payments:true});
const html=Export.reportHtml(resolved,{summary:true,payments:true});
assert.match(csv,/"Attendu","640"/,'CSV contains first drawer expected 640');
assert.match(csv,/"Attendu","585"/,'CSV contains latest drawer expected 585');
assert.match(html,/640(?:,00)?\s*MAD/,'HTML contains first drawer expected 640');
assert.match(html,/585(?:,00)?\s*MAD/,'HTML contains latest drawer expected 585');
const openHtml=ctx.window.KiwiDayReportExport.reportHtml(open,{summary:true,payments:true});
assert.doesNotMatch(openHtml,/Wrong current cashier/,'HTML export omits closed actor while drawer is open');
R.save(open,{reopen:false,note:'en cours'});
dashPage=null;
ctx.window.Kiwi.handlers['nav-rapport']();
assert.ok(dashPage && dashPage.body,'dashboard resolver rendered the open report');
assert.match(dashPage.body,/175(?:[.,]00)?\s*MAD/,'open dashboard resolver keeps net 175');
assert.doesNotMatch(dashPage.body,/Fermé par|Wrong current cashier/,'open dashboard resolver omits closed actor');
/* Deux caisses, l'une fermée sans compter, l'autre encore ouverte (24 déc. 2026). La page disait
 * « Journée clôturée » en vert et « non compté » pour le tiroir qui tournait encore. */
{
  const kept=[ctx.window.KiwiSales,ctx.window.KiwiRefunds], on='2026-09-15', at=h=>Date.parse(on+'T'+h+':00Z');
  const rows=[{id:'x',amount:149.5,ts:at('10:30'),method:'cash'},{id:'y',amount:120,ts:at('10:43'),method:'cash'}];
  ctx.window.KiwiSales={list:()=>rows};ctx.window.KiwiRefunds={list:()=>[]};
  R.save(R.build({day:on,store,sales:rows.slice(0,1),session:{sessionId:'t1',terminalId:'A',openedAt:at('10:28'),openedBy:'Nadia',openingFloat:500}}),{reopen:false,note:'en cours'});
  R.save(R.build({day:on,store,sales:rows,session:{sessionId:'t2',terminalId:'B',openedAt:at('10:42'),closedAt:at('10:56'),openingFloat:300,closedBy:'Sara',otherTillCash:149.5}}));
  const show=()=>{dashPage=null;ctx.window.Kiwi.handlers['nav-rapport']();return dashPage.body.replace(/<[^>]+>/g,' ').replace(/\s+/g,' ');};
  R.today=()=>on;R.lastClosedDay=()=>'2026-09-14';show();
  assert.match(dashPage.subtitle,/14 septembre/,'while the sales are still loading, yesterday is not yet known to be empty');
  ctx.window.KiwiLive={status:()=>({on:true,backfillComplete:true})};
  let page=show();
  assert.match(dashPage.subtitle,/15 septembre/,'a yesterday without a sale opens on today, when today has some');
  assert.match(page,/Une caisse encore ouverte/,'the badge names the till nobody closed');
  assert.doesNotMatch(page,/Journée clôturée/,'the day is not said closed while a till is open');
  assert.match(page,/Ouverture \d\d:28 · Dernière vente \d\d:43/,'the day runs from the first opening; no closing time yet');
  assert.match(page,/Tiroir-caisse \d\d:28 · encore ouverte · Nadia [^]*?Attendu en caisse 649,50 MAD Compté pas encore compté/,'the open drawer is said open, its count still to come');
  assert.match(page,/Tiroir-caisse \d\d:42 · \d\d:56 · Sara [^]*?Attendu en caisse 420 MAD Compté non compté/,'the closed one says nobody counted it');
  R.today=()=>'2026-09-16';R.lastClosedDay=()=>on;page=show();
  assert.match(page,/Une caisse non clôturée/,'the next day, the badge says it was left unclosed');
  assert.match(page,/Tiroir-caisse \d\d:28 · non clôturée · Nadia/);
  assert.doesNotMatch(page,/encore ouverte|pas encore/,'nothing pretends to know that till is open now');
  R.save(R.build({day:on,store,sales:rows,session:{sessionId:'t1',terminalId:'A',openedAt:at('10:28'),closedAt:at('18:05'),openedBy:'Nadia',closedBy:'Nadia',openingFloat:500,countedCash:649.5,otherTillCash:120}}));
  page=show();
  assert.match(page,/Journée clôturée/,'once every till is closed, so is the day');
  assert.match(page,/Ouverture \d\d:28 · Fermeture \d\d:05/,'from the first opening to the last closing');
  R.today=()=>on;R.lastClosedDay=()=>'2026-09-14';
  ctx.window.location={hash:'#/rapport?r=hier'};show();ctx.window.location={hash:''};show();
  assert.match(dashPage.subtitle,/14 septembre/,'a day somebody chose stays');
  [ctx.window.KiwiSales,ctx.window.KiwiRefunds]=kept;R.today=()=>day;R.lastClosedDay=()=>day;ctx.window.KiwiLive={status:()=>({on:false,backfillComplete:false})};
}
/* « Réglé en avoir » is read from the feed's credit parts on a boutique; issued
 * credit notes come from the till's snapshot. A credit-only ticket is a ticket. */
const avoirDay=R.build({day,store:{slug:'qa-drawers',name:'QA',type:'boutique'},session:{avoirs:{issued:380,issuedCount:1,used:30,usedCount:1}},sales:[
  {saleId:'c1',amount:0,ts:ts('11:00'),method:'credit',paymentParts:[{method:'credit',amountCents:35000}],lines:[{name:'Jean',qty:2,total:350}]},
  {saleId:'c2',amount:380,ts:ts('11:10'),method:'split',paymentParts:[{method:'credit',amountCents:3000},{method:'cash',amountCents:38000}],lines:[{name:'Robe',qty:1,total:410}]},
  {saleId:'c3',amount:820,ts:ts('11:20'),method:'card',lines:[{name:'Veste',qty:3,total:820}]}]});
assert.equal(avoirDay.txns,3,'credit-only ticket is counted');
assert.equal(avoirDay.basket,400,'basket = collected / transactions shown');
assert.equal(avoirDay.items,6,'items sold = gross pieces');
assert.deepEqual({...avoirDay.avoirs},{issued:380,issuedCount:1,used:380,usedCount:2},'used credit follows the feed');
assert.equal(avoirDay.receivable,0,'a credit note is not a receivable');
/* The address wins over the remembered day: #/rapport?r=aujourdhui opens today
 * even when yesterday was on screen (Amira, 29/10). */
R.lastClosedDay=()=>'2026-09-07';
ctx.window.location={hash:'#/rapport?r=hier'}; ctx.window.Kiwi.handlers['nav-rapport']();
dashPage=null; ctx.window.location={hash:'#/rapport?r=aujourdhui'};
ctx.window.Kiwi.handlers['nav-rapport']();
assert.match(dashPage.subtitle,/8 septembre/,'r=aujourdhui opens today');
ctx.window.location={hash:'#/rapport?r=hier'}; ctx.window.Kiwi.handlers['nav-rapport']();
assert.match(dashPage.subtitle,/7 septembre/,'r=hier opens the last closed day');
console.log('✓ operating-day drawers: two services, refund, movement, reopen, close retries and legacy snapshot');
