import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { analyse } from './ownership-lib.mjs';
import dashboardDependencies from './dashboard-dependencies.cjs';
const read = file => fs.readFileSync(file, 'utf8');
const code = read('assets/pages/dashboard-loader.js');
const workspace = code.match(/workspace: \{ dependencies: \[\], scripts: \[([\s\S]*?)\n    \] \}/);
assert.ok(workspace, 'the shell needs an explicit first-use owner graph');
const urls = [...workspace[1].matchAll(/'(assets\/[^']+)'/g)].map(m => m[1]);
// Execute the parser owner exactly as the page does. A late document.write
// could replace the live POS document, so reject that path explicitly.
const startupCode = read('assets/pages/dashboard-startup.js');
let emitted = '';
vm.runInNewContext(startupCode, { document: { readyState: 'loading', write: html => { emitted += html; } } });
assert.throws(() => vm.runInNewContext(startupCode, { document: { readyState: 'complete', write() { assert.fail('late parser write'); } } }), /requires the HTML parser/);
const startupTags = [...emitted.matchAll(/<script (?:src="([^"]+)" (defer)[^>]*|(type="kiwi\/later")(?: data-module)? data-src="([^"]+)")><\/script>/g)]
  .map(([, now, defer, later, url]) => ({ url: now || url, first: !!defer, later: !!later }));
// 45, then the stock strings, the team catalogue, three menu parts (26 Oct 2026 splits), the stock state owner
// and the day report's two-closures notice (wave 12, 27 Oct), then the briefing's rules and persistence owners
// split out of briefing.js (note 13 briefing#1, 28 Oct), then the boutique « Corriger le stock » window
// (boutique-stock-correct.js, 8356a202) and the categories page view (boutique-categories-view.js, aa737d46), 2 Nov,
// then the day report's refused-sales notice (day-report-refused.js, r21 cash), 9 Nov,
// then the inventory « Scanner » button (inventory-scan.js), 21 Nov,
// then the assistant's « ajoute aux dépenses » follow-up, moved off the shell's script tags, 23 Nov.
// (The product sheet's competing suppliers, boutique-sourcing.js, left the list the same day:
// the boutique product sheet imports it on first open.)
// then the delivery platforms (delivery.js: home split per platform, the menu's « Livraison » settings and price row), 24 Nov.
// then the owner approvals (owner-approvals.js: Réglages › Accords du patron and the Accepter / Refuser cards), 25 Nov.
// then the option-to-stock link in the menu's Options window (menu-option-stock.js, 747c78c6b), 27 Nov.
// then the recipe's printable sheet (restaurant-menu/fiche.js, dc4fac945) and the KPI picker (kpi-picker.js), 30 Nov.
// then Mon profil's real password change and cancellation (account-actions.js), « Exporter mes données » (data-export.js)
// and the booking link's QR / WhatsApp / site button (booking-share.js), 30 Nov.
// then « La marge, pas à pas » (margin-steps-view.js), moved out of the eager shell under its 123-tag ceiling, 30 Nov.
// then the promotions studio (menu-promos-studio.js), the day report archive (day-report-archive.js), the sale method fix
// (sale-method-fix.js), the plan choice at the end of the trial (plan-request.js, account-plan.js), 1-3 Dec, and the
// packaging setup (packaging-setup.js), moved here from the shell to keep it under its 123-tag ceiling, 4 Dec.
// then Équipe's cash advances (team/advances.js, a06e1ca2e), added as a shell tag on 7 Dec and moved here on 8 Dec.
// then the bell's live feed (notifications-feed.js) and ⌘K's records (search-records.js), 9 Dec.
// then the Kiwi sound (kiwi-chime.js), 10 Dec.
// then the menu's packs card and editor (restaurant-menu/packs.js), 21 Dec.
// then « Ouvrir la caisse » (lock-till.js), on screen with the lock: it left the first-use loader, 23 Dec.
// then the door of the new Kiwi AI (kiwi-ai/host.js, 11 KB: the app itself loads at the first touch), 25 Dec.
// then the sheet of a real sale, with its cancel (sale-sheet.js), 25 Dec.
// then who may still read Kiwi AI's month (account-usage.js), what « Mon Kiwi » says of the plan, 30 Dec.
// then long inventory lists drawn a screen at a time (inventory-rows.js), and starter-copy.js, moved here from the shell
// under its 123-tag ceiling when light-mode.js came in (it must run after every sheet), and the guests' bills of a hotel
// that two tills merge (hotel/bills.js), 1 Jan 2027.
// Since 23 Dec the list has two waves: what the lock and the home page draw with stays `defer`; pages, drawers and the
// assistant wait as `kiwi/later` and run in this same order once the page is open (dashboard-second-wave-browser-test.mjs).
assert.equal(startupTags.length, 87, 'startup providers retain one ordered deferred execution each');
assert.match(emitted, /<script type="kiwi\/later" data-module data-src="assets\/team\.js\?/, 'team entry imports its pieces as an ordered module');
for (const { url, first, later } of startupTags) {
  assert.ok(first !== later, 'one wave each: ' + url);
  assert.ok(fs.existsSync(url.split('?')[0]));
  assert.ok(read('kiwi-sw.js').includes("'/" + url + "'"), 'offline startup: ' + url);
}
assert.ok(read('dashboard.html').includes('<script src="assets/pages/dashboard-startup.js'), 'startup record is parser blocking');
const before = JSON.parse(read('tools/fixtures/dashboard-first-use.json'));
const shell = [...dashboardDependencies.eager(read('dashboard.html')).matchAll(/<script\b[^>]*src="([^"]+)"/g)].map(m => m[1]);
for (const [provider, consumer] of [['assets/team/merge.js', 'assets/team.js'], ['assets/field-merge.js', 'assets/floorplan-core.js']]) {
  const at = name => shell.findIndex(url => url.split('?')[0] === name);
  assert.ok(at(provider) >= 0 && at(provider) < at(consumer), provider + ' precedes its consumer');
}
// Eight since the campaign composer (growth-crm) was retired (1 Dec); nine when the past-sales entry joined the optional tools (Jon's Burgers, 26 Nov).
assert.equal(urls.length, 8, 'only optional drawer owners leave the eager shell');
assert.equal(new Set(urls).size, urls.length);
for (const surface of ['menu', 'salle']) { const at = (name) => urls.findIndex((u) => u.split('?')[0] === name); assert.ok(at('assets/ai-image-import.js') >= 0 && at('assets/ai-image-import.js') < at('assets/' + surface + '-scan.js'), 'shared import precedes consumers'); }
// 123 since note 13 (29 Oct): loyalty-product-links.js and pressing-numbering.js left features.js and pressing-ops.js.
assert.ok([...read('dashboard.html').matchAll(/<script\b[^>]*src=/g)].length <= 123, 'dashboard shell script ceiling');
const asset = url => url.split('?')[0];
// Versions move with every edit; the precache check below holds them to the current stamp.
assert.deepEqual(before.map(asset).filter(u => urls.map(asset).includes(u)), urls.map(asset), 'moved dependencies retain their proven relative order');
assert.deepEqual(shell.map(asset).filter(u => before.map(asset).includes(u)), before.map(asset).filter(u => !urls.map(asset).includes(u)), 'remaining startup order is unchanged across restamps');
for (const url of urls) {
  assert.ok(!shell.includes(url), 'first-use owner is absent at startup: ' + url);
  assert.ok(fs.existsSync(url.split('?')[0]));
  assert.ok(read('kiwi-sw.js').includes("'/" + url + "'"), 'offline first use: ' + url);
}
// A drawer move cannot strand a retained module's startup dependency. Inspect
// all retained scripts, including modules outside the twelve ownership units.
const moved = new Map(), eagerDefinitions = new Set(), retained = [];
for (const url of urls) for (const name of analyse(read(url.split('?')[0]), url).definitions) moved.set(name, url);
const inlineBoot = [...read('dashboard.html').matchAll(/\bjs\("(assets\/[^\"]+\.js\?v=\d+)"\)/g)].map(m => m[1]);
for (const url of [...shell, ...inlineBoot].filter(url => url.startsWith('assets/'))) {
  const parsed = analyse(read(url.split('?')[0]), url);
  retained.push([url, parsed]);
  for (const name of parsed.definitions) eagerDefinitions.add(name);
}
for (const [url, parsed] of retained) for (const [name, eager] of parsed.reads) {
  assert.ok(!eager || !moved.has(name) || eagerDefinitions.has(name), `${url} captures deferred ${name} at startup`);
}
// The first wave runs alone, before the page opens: nothing it reads while loading may come from the second.
assert.deepEqual(dashboardDependencies.readTooEarly(retained, read('dashboard.html')), []);
for (const file of ['assets/dateRange.js', 'assets/daterange/renderers.js', 'assets/design-vexel-layout.js']) {
  for (const [name] of analyse(read(file), file).reads) {
    assert.ok(!moved.has(name) || eagerDefinitions.has(name), `${file} needs ${name} for unchanged home figures before drawer use`);
  }
}
const requests = [], removed = [], events = new Map();
let guarded = false;
const hints = []; // asked for ahead of their turn: the download starts, the execution waits
const win = { Kiwi: {handlers:{} }, addEventListener(type, fn) { events.set(type, fn); } };
const doc = { baseURI:'https://kiwi.test/dashboard.html', currentScript:null,
  addEventListener(type, fn) { assert.notEqual(type, 'click', 'first use precedes the legacy document capture router'); events.set(type, fn); },
  dispatchEvent(event) { assert.equal(event.type, 'kiwi:dashboard-owners-ready'); guarded = true; },
  createElement() { return {remove() { removed.push(this.src); }}; },
  head: {appendChild(node) { (node.rel ? hints : requests).push(node); }},
};
vm.runInNewContext(code, { window:win, document:doc, URL, Map, Promise, Event });
assert.equal(requests.length, 0);
events.get('click')({target:{closest:()=>({getAttribute:key=>key==='data-nav'?'accueil':'',hasAttribute:()=>false})},
  preventDefault(){assert.fail('home navigation must not be deferred');},stopImmediatePropagation(){assert.fail();}});
assert.equal(requests.length, 0, 'returning home does not load drawer owners');
for (const action of ['open-date-picker', 'nav-finance', 'stock-open']) {
  events.get('click')({ target: { closest: () => ({ getAttribute: key => key === 'data-action' ? action : '', hasAttribute: () => false }) },
    preventDefault() { assert.fail(action + ' must remain synchronous'); }, stopImmediatePropagation() { assert.fail(); } });
}
assert.equal(requests.length, 0, 'eager actions never wait for optional owners');
const first = win.KiwiDashboardLoader.load('workspace');
const concurrent = win.KiwiDashboardLoader.load('workspace');
assert.equal(first, concurrent, 'single flight');
const asked = hints.map(h => `${h.rel} ${h.as} ${h.href}`); // before the first file answers
async function waitRequest(n) {
  for (let spin=0;spin<1000 && requests.length<n;spin++) await Promise.resolve();
  assert.equal(requests.length,n);
}
// Fail the third file: successful owners are never executed a second time.
for (let i=0;i<2;i++) { await waitRequest(i+1); assert.equal(requests[i].src,urls[i]); requests[i].onload(); }
await waitRequest(3); requests[2].onerror(); await assert.rejects(first); await assert.rejects(concurrent);
assert.deepEqual(removed,[urls[2]]);
let replayed=0, prevented=0;
const target={isConnected:true, getAttribute:key=>key==='data-action'?'mx-import':'', hasAttribute:()=>false, click(){assert.ok(guarded,'guards precede intent replay');replayed++;}};
events.get('click')({target:{closest:()=>target}, preventDefault(){prevented++;}, stopImmediatePropagation(){prevented++;}});
const retry=win.KiwiDashboardLoader.load('workspace');
for(let i=2;i<urls.length;i++){ await waitRequest(i+2); assert.equal(requests[i+1].src,urls[i]); requests[i+1].onload(); }
await retry; await Promise.resolve();
assert.equal(prevented,2); assert.equal(replayed,1,'replay the user intent once, after all owners register');
assert.deepEqual(asked,[...new Set(requests.map(r => r.src))].slice(1).map(u => 'preload script ' + u),'every file that ran had been asked for on the first tap');
await win.KiwiDashboardLoader.load('workspace'); assert.equal(requests.length,urls.length+1,'only the failed dependency was retried');
// Enter in the home question form opens the same drawer without a nav click.
const formRequests = [], formEvents = new Map();
const formWindow = {Kiwi:{handlers:{}},addEventListener(type, fn){formEvents.set(type,fn);}};
const formDocument = {...doc,head:{appendChild(node){if(!node.rel)formRequests.push(node);}}};
vm.runInNewContext(code,{window:formWindow,document:formDocument,URL,Map,Promise,Event});
let submitted=0;
const form={isConnected:true,requestSubmit(){submitted++;}};
formEvents.get('submit')({target:{closest:()=>form},preventDefault(){},stopImmediatePropagation(){}});
for(let i=0;i<urls.length;i++) {
  for(let spin=0;spin<1000 && formRequests.length<=i;spin++) await Promise.resolve();
  assert.equal(formRequests.length,i+1); assert.equal(formRequests[i].src,urls[i]);
  assert.equal(submitted,0,'question waits for its owners'); formRequests[i].onload();
}
await formWindow.KiwiDashboardLoader.load('workspace'); await Promise.resolve();
assert.equal(submitted,1,'one question submit after dependencies are ready');
// These controls can be reached through synchronous page APIs as well as nav.
// Their first click must load the optional owner before the existing router sees it.
for (const action of ['mx-import', 'bqx-import', 'rmw-menu-scan', 'clients-directory', 'scan-salle']) {
  const queue = [], listeners = new Map();
  const root = { Kiwi: { handlers: {} }, addEventListener(type, fn) { listeners.set(type, fn); } };
  vm.runInNewContext(code, { window: root, document: { ...doc, head: { appendChild(node) { if (!node.rel) queue.push(node); } } }, URL, Map, Promise, Event });
  let clicked = 0, stopped = 0;
  const optional = action === 'scan-salle';
  const control = { isConnected: true, getAttribute: key => key === 'data-action' && !optional ? action : '', hasAttribute: () => false,
    matches: () => optional, click() { clicked++; } };
  listeners.get('click')({ target: { closest: () => control }, preventDefault() { stopped++; }, stopImmediatePropagation() { stopped++; } });
  assert.equal(stopped, 2, action + ': intercept before the page router');
  for (let i = 0; i < urls.length; i++) {
    for (let spin = 0; spin < 1000 && queue.length <= i; spin++) await Promise.resolve();
    assert.equal(queue.length, i + 1); assert.equal(clicked, 0); queue[i].onload();
  }
  await root.KiwiDashboardLoader.load('workspace'); await Promise.resolve();
  assert.equal(clicked, 1, action + ': replay once after owner registration');
}
assert.match(read('assets/view-link.js'), /load\('workspace'\)\)[\s\S]*?\.then\(\(\) => restoreReady\(target\)/, 'deep links await the same first-use owner graph');
console.log('PASS dashboard dependencies: ordered deferred startup; 8 offline optional owners, single flight, retry and one intent replay');
