import cuisineSource from './cuisine-test-source.cjs';
import { deadlineVmSource } from './deadline-vm-source.mjs';
import teamOwners from './team-owners-test-source.cjs';
import assert from 'node:assert/strict';
import nativeFs from 'node:fs';
import queueCoreSource from './core-test-source.cjs';
const fs = { ...nativeFs, readFileSync: queueCoreSource.readFileSync };
import vm from 'node:vm';
const read = p => fs.readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const T0 = Date.UTC(2026, 11, 24, 12, 0, 0);
function harness(extra = {}) {
  let now = 0, id = 0, calls = 0;
  const timers = new Map(), listeners = new Map();
  const target = name => ({
    addEventListener(type, fn) { const key = name + type; listeners.set(key, [...(listeners.get(key) || []), fn]); },
    removeEventListener() {}, dispatchEvent(e) { this.fire(e.type); },
    fire(type, event = {}) { for (const fn of listeners.get(name + type) || []) fn(event); }
  });
  const document = Object.assign(target('d'), { hidden: false, visibilityState: 'visible', querySelector: () => null, getElementById: () => null });
  const window = target('w');
  class Clock extends Date { constructor(...a) { super(...(a.length ? a : [T0 + now])); } static now() { return T0 + now; } }
  const ctx = vm.createContext({ window, document, console, URL, Date: Clock, Promise, AbortController, CustomEvent: class { constructor(type) { this.type = type; } },
    setTimeout(fn, ms) { timers.set(++id, { fn, at: now + ms }); return id; }, clearTimeout(i) { timers.delete(i); },
    setInterval(fn, ms) { const i = ++id, arm = () => timers.set(i, { fn: () => { arm(); fn(); }, at: now + ms }); arm(); return i; }, clearInterval(i) { timers.delete(i); },
    ...extra });
  const settle = async () => { for (let i = 0; i < 60; i++) await Promise.resolve(); };
  return { ctx, window, document, timers, count: () => calls, hit: () => { calls++; }, settle,
    run: src => vm.runInContext(src, ctx),
    async advance(ms) { const end = now + ms; for (;;) { const next = [...timers].sort((a,b) => a[1].at - b[1].at)[0]; if (!next || next[1].at > end) break; now = next[1].at; timers.delete(next[0]); next[1].fn(); await settle(); } now = end; await settle(); },
    async hide(hidden) { document.hidden = hidden; document.visibilityState = hidden ? 'hidden' : 'visible'; document.fire('visibilitychange'); await settle(); }
  };
}
async function pacing(name, h, start, { cap = 120000, first = true, quietCap = 600000, focusGap = 0 } = {}) {
  start(); await h.settle();
  if (first) assert.ok(h.count() > 0, name + ' initial request');
  await h.advance(600000);
  const before = h.count();
  await h.advance(cap - 1);
  assert.ok(h.count() - before <= 1, name + ' reaches idle cap');
  await h.hide(true); const hidden = h.count();
  await h.advance(600000);
  assert.equal(h.count(), hidden, name + ' no hidden requests');
  await h.hide(false); await h.advance(0);
  assert.equal(h.count(), hidden + 1, name + ' resumes immediately');
  const wake = h.count(); h.document.fire('kiwi:request-wake'); await h.settle(); await h.advance(0);
  assert.equal(h.count(), wake + 1, name + ' push signal resumes immediately');
  const focus = h.count(); h.window.fire('focus'); await h.settle(); await h.advance(0);
  if (focusGap) {
    /* A full reading has just started: coming back to the window waits for the end of the gap, once. */
    assert.equal(h.count(), focus, name + ' focus right after a reading starts no other');
    await h.advance(focusGap); assert.equal(h.count(), focus + 1, name + ' and reads once at the end of the gap');
    await h.advance(focusGap); const later = h.count(); h.window.fire('focus'); await h.settle(); await h.advance(0);
    assert.equal(h.count(), later + 1, name + ' focus resumes immediately after the gap');
  } else assert.equal(h.count(), focus + 1, name + ' focus resumes immediately');
  let quiet = true;
  h.window.KiwiPoll = { delay: ms => quiet ? Math.max(600000, ms) : ms };
  h.document.fire('kiwi:request-wake'); await h.settle(); await h.advance(0);
  const quietStart = h.count();
  await h.advance(quietCap - 1); assert.equal(h.count(), quietStart, name + ' quiet minimum delay');
  await h.advance(1); assert.equal(h.count(), quietStart + 1, name + ' quiet tick');
  await h.hide(true); const quietHidden = h.count();
  await h.advance(3600000); assert.equal(h.count(), quietHidden, name + ' quiet hidden hour');
  quiet = false; await h.hide(false); await h.advance(0);
  assert.equal(h.count(), quietHidden + 1, name + ' local wake restores live');
  console.log('✓ ' + name + ': idle backoff, hidden pause, visibility/focus/push resume');
}
{
  const h = harness();
  Object.assign(h.window, { KiwiCloudDoc: { currentSlug: () => 'test' }, KiwiEnv: { isReal: () => true } });
  h.ctx.fetch = async () => { h.hit(); return { ok: true, json: async () => ({ ok: true, tables: {}, stats: {}, now: Date.now() }) }; };
  h.run(deadlineVmSource(read('assets/floorplan-live.js')));
  await pacing('floor live', h, () => h.window.KiwiFloorLive.watch(() => {}), { cap: 15000, quietCap: 15000 });
}
{
  const h = harness({ on: () => true, merchant: () => 'test', FAST_MS: 2500, SLOW_MS: 60000,
    flushQueue() {}, feedComplete: {}, feedSeen: {}, kept: null, voidedEvents: [], applyVoids() {}, publishTill() {}, PING_KEY: 'ping', chan: null });
  h.ctx.readFeed = async () => { h.hit(); return { merchant: 'test', sales: [], voided: [], cursor: 0, changeFence: 0 }; };
  const src = read('assets/live-link.js');
  h.run(src.slice(src.indexOf('  function watchFeed('), src.indexOf('  /* ─── announce a sale')));
  await pacing('sales feed', h, () => h.ctx.watchFeed(() => {}), { cap: 60000 });
  h.document.querySelector = () => ({ isConnected: true, style: { display: '' } });
  h.document.fire('kiwi:request-wake'); await h.advance(0);
  assert.ok([...h.timers.values()].some(t => t.at > 0), 'locked feed keeps a recovery timer');
  const before = h.count(); await h.advance(299999); assert.equal(h.count(), before, 'locked feed waits five minutes');
  await h.advance(1); assert.equal(h.count(), before + 1);

}
{
  const h = harness({ on: () => true, merchant: () => 'test', VOID_MS: 15000, applyVoids() {} });
  h.ctx.fetch = async () => { h.hit(); return { ok: true, json: async () => ({ voided: [] }) }; };
  const src = read('assets/live-link.js');
  h.run(src.slice(src.indexOf('  function watchVoids()'), src.indexOf('  function boot()', src.indexOf('  function watchVoids()'))));
  await pacing('till void feed', h, () => h.ctx.watchVoids());
}
{
  const h = harness({ POLL_MS: 6000, state: { orders: {}, sessions: [], closedSessions: [], expired: [] }, merchant: () => 'test', chip() {}, orderProOn: () => false });   // la marque « absente » (onglet caché) n'est pas la relève mesurée ici
  h.ctx.pull = async () => { h.hit(); return 0; };
  const src = read('assets/orderpro-inbox.js');
  h.run(src.slice(src.indexOf('  /* Request pacing:'), src.indexOf("  if (document.readyState", src.indexOf('  /* Request pacing:'))));
  await pacing('OrderPro inbox', h, () => h.ctx.start());
  h.ctx.state.orders.a = { status: 'pending' }; h.document.fire('kiwi:request-wake'); await h.settle();
  const before = h.count(); await h.advance(6000); assert.equal(h.count(), before + 1, 'pending order stays fast');
  h.ctx.state.orders = {};
  const live = extra => Object.assign({ delay: ms => ms, pushed: () => false, tillOpen: () => false, tillAsleep: () => false }, extra);
  h.window.KiwiPoll = live({ tillAsleep: () => true });
  h.ctx.wakeInbox(); await h.settle();
  const locked = h.count(); await h.advance(299999); assert.equal(h.count(), locked, 'locked empty inbox waits five minutes');
  await h.advance(1); assert.equal(h.count(), locked + 1);
  /* 24 déc. 2026 : service ouvert, Order Pro actif, pas de socket. Rien ne
     prévient la caisse, donc elle demande toutes les 15 s au plus, même au
     calme et même derrière le code. Avec la socket, les longues pauses restent. */
  h.ctx.orderProOn = () => true;
  for (const asleep of [false, true]) {
    h.window.KiwiPoll = live({ tillOpen: () => true, tillAsleep: () => asleep });
    h.ctx.wakeInbox(); await h.settle(); await h.advance(600000);
    const open = h.count(); await h.advance(60000);
    assert.equal(h.count() - open, 4, 'open till without a socket asks every 15 s' + (asleep ? ', locked too' : ''));
    h.window.KiwiPoll = live({ tillOpen: () => true, tillAsleep: () => asleep, pushed: () => true });
    h.ctx.wakeInbox(); await h.settle(); await h.advance(600000);
    const pushed = h.count(); await h.advance(120000);
    assert.ok(h.count() - pushed <= 1, 'with the socket the long idle pause stays');
  }
}
{
  /* Glovo à la caisse (22 nov. 2026) : l'état Glovo de la caisse se relit une
     fois par minute au calme, se tait onglet caché et reprend au retour. */
  const h = harness({ state: { orders: {} }, merchant: () => 'test', orderProOn: () => true, paint() {}, clockTime: () => '', esc: String });
  h.ctx.fetch = async () => { h.hit(); return { ok: true, json: async () => ({ ok: true, stores: [{ storeId: 'g-1' }], orders: [] }) }; };
  const src = read('assets/orderpro-inbox.js');
  h.run(src.slice(src.indexOf('  /* ── Glovo à la caisse'), src.indexOf('  (function glvCss()')));
  await pacing('Glovo till state', h, () => h.ctx.glvLoad(), { cap: 60000 });
}
{
  /* Pasta Corner, 17 nov. : le poste hub d'impression cuisine ne ralentit pas
     sur un comptoir calme ni derrière le verrou, sinon la commande du
     téléphone serveur attend minutes avant de sortir en cuisine. */
  const store = new Map();
  const localStorage = { getItem: k => store.has(k) ? store.get(k) : null, setItem: (k, v) => store.set(k, String(v)) };
  const h = harness({ POLL_MS: 6000, state: { orders: {}, sessions: [], closedSessions: [], expired: [] }, merchant: () => 'test', chip() {}, localStorage });
  h.ctx.pull = async () => { h.hit(); return 0; };
  const src = read('assets/orderpro-inbox.js');
  h.run(src.slice(src.indexOf('  /* Request pacing:'), src.indexOf("  if (document.readyState", src.indexOf('  /* Request pacing:'))));
  store.set('kiwiKitchenPrintHubV1', JSON.stringify({ enabled: true, merchant: 'test', deviceId: 'web_a' }));
  h.ctx.start(); await h.settle();
  await h.advance(600000);
  let before = h.count(); await h.advance(60000);
  assert.equal(h.count() - before, 10, 'print hub keeps the 6 s pull on an idle counter');
  h.window.KiwiPoll = { delay: ms => ms, tillAsleep: () => true };
  h.ctx.wakeInbox(); await h.settle();
  before = h.count(); await h.advance(60000);
  assert.equal(h.count() - before, 10, 'print hub keeps the 6 s pull behind the lock screen');
  h.window.KiwiPoll = { delay: ms => Math.max(600000, ms) };
  h.ctx.wakeInbox(); await h.settle(); before = h.count();
  await h.advance(599999); assert.equal(h.count(), before, 'a quiet merchant stays capped even on the print hub');
  h.window.KiwiPoll = undefined;
  store.set('kiwiKitchenPrintHubV1', JSON.stringify({ enabled: true, merchant: 'other', deviceId: 'web_a' }));
  h.ctx.wakeInbox(); await h.settle(); await h.advance(600000);
  before = h.count(); await h.advance(60000);
  assert.ok(h.count() - before <= 1, 'a hub chosen for another merchant does not keep this till awake');
  console.log('✓ OrderPro inbox: the kitchen print hub stays at 6 s when idle or locked, quiet merchants stay capped');
}
{
  /* Browse, 5 déc. 2026 (owner) : son iPad hub relève la file toutes les 3 s,
     les autres hubs gardent 6 s. */
  const store = new Map();
  const localStorage = { getItem: k => store.has(k) ? store.get(k) : null, setItem: (k, v) => store.set(k, String(v)) };
  const h = harness({ POLL_MS: 6000, state: { orders: {}, sessions: [], closedSessions: [], expired: [] }, merchant: () => 'browse', chip() {}, localStorage });
  h.ctx.pull = async () => { h.hit(); return 0; };
  const src = read('assets/orderpro-inbox.js');
  h.run(src.slice(src.indexOf('  /* Request pacing:'), src.indexOf("  if (document.readyState", src.indexOf('  /* Request pacing:'))));
  store.set('kiwiKitchenPrintHubV1', JSON.stringify({ enabled: true, merchant: 'browse', deviceId: 'ipad' }));
  h.ctx.start(); await h.settle();
  await h.advance(600000);
  let before = h.count(); await h.advance(60000);
  assert.equal(h.count() - before, 20, 'Browse print hub pulls every 3 s');
  store.set('kiwiKitchenPrintHubV1', JSON.stringify({ enabled: false, merchant: 'browse', deviceId: 'ipad' }));
  h.ctx.wakeInbox(); await h.settle(); await h.advance(600000);
  before = h.count(); await h.advance(60000);
  assert.ok(h.count() - before <= 1, 'a Browse till that is not the hub still slows down when idle');
  console.log('✓ OrderPro inbox: Browse’s print hub reads every 3 s, its other tills keep the idle slowdown');
}
{
  const h = harness({ liveTeamBusy: false, isCustomVenue: () => true, teamSlug: () => 'test',
    liveTeamSignature: JSON.stringify(['test', [], {}, {}, []]), pageActive: true, applyLiveTeam() {} });
  h.ctx.fetch = async () => { h.hit(); return { ok: true, json: async () => ({ ok: true, merchant: 'test' }) }; };
  const src = teamOwners.originalFile('assets/team.js');
  h.run(src.slice(src.indexOf('  function fetchDeadline('),src.indexOf('\n  }',src.indexOf('  function fetchDeadline(')))+'\n  }');
  h.run(src.slice(src.indexOf('  let teamReadFailed'),src.indexOf('  function hydrateCodes()')));
  h.run(src.slice(src.indexOf('  function pollLiveTeam()'), src.indexOf('  /* ═══════════════ HELPERS')));
  await pacing('team live', h, () => {}, { first: false });
}
{
  const h = harness({ S: { orders: {}, fails: 0, cfgAt: Date.now(), stationsOk: true }, paired: () => true,
    POLL_MS: 5000, POLL_MAX_MS: 30000, CONFIG_POLL_MS: 60000, PULL_STALL_MS: 15000,
    boardSig: () => 'same', checkKdsFeature() {}, loadStations() {} });
  h.ctx.pull = async () => { h.hit(); };
  const src = cuisineSource();
  h.run(src.slice(src.indexOf('  function nextPollDelay('), src.indexOf('  /* ── Démarrage', src.indexOf('  function nextPollDelay('))));
  h.document.addEventListener('visibilitychange', () => h.document.hidden ? h.ctx.cancelTick() : h.ctx.wakePoll());
  await pacing('kitchen board', h, () => h.ctx.tick(), { cap: 30000 });
  h.ctx.S.orders.a = { status: 'pending' }; h.ctx.wakePoll(); await h.settle();
  const before = h.count(); await h.advance(5000); assert.equal(h.count(), before + 1, 'kitchen work stays fast');
  h.ctx.S.orders.a.status = 'cooking'; h.ctx.wakePoll(); await h.settle();
  const cooking = h.count(); await h.advance(5000); assert.equal(h.count(), cooking + 1, 'cooking work also stays fast');
  h.ctx.S.orders = {}; h.window.KiwiLiveSocket = { live: () => true, on() {}, stop() {} };
  h.ctx.wakePoll(); await h.settle(); await h.advance(600000);
  const told = h.count(); await h.advance(59999); assert.ok(h.count() - told <= 1, 'with the live line the idle kitchen reads once a minute');

}

{
  const h = harness({ navigator: { onLine: true }, location: { search: '' }, URLSearchParams });
  h.ctx.run = async () => { h.hit(); return { changed: [], orders: 0, reached: true }; };
  const src = read('assets/caisse-refresh.js');
  h.run(src.slice(src.indexOf('  var autoTimer = null'), src.indexOf('})(); } catch')));
  await pacing('till shared refresh', h, () => h.ctx.autoRefresh(), { focusGap: 15000 });
  h.window.KiwiTillServiceReady = false;
  h.ctx.wakeAutoRefresh(); await h.settle();
  const closed = h.count(); await h.advance(299999); assert.equal(h.count(), closed, 'closed till refresh waits five minutes');
  await h.advance(1); assert.equal(h.count(), closed + 1);

}
{
  /* Santos, 5 déc. 2026 : chaque poke de la socket relançait TOUT le
     rafraîchissement (une vingtaine de documents, catalogue, config, file).
     Un poke de socket n'en relance qu'un par 30 s ; un réveil local (un geste,
     une vente, le retour sur l'onglet) reste immédiat. */
  const h = harness({ navigator: { onLine: true }, location: { search: '' }, URLSearchParams });
  h.ctx.run = async () => { h.hit(); return { changed: [], orders: 0, reached: true }; };
  const src = read('assets/caisse-refresh.js');
  h.run(src.slice(src.indexOf('  var autoTimer = null'), src.indexOf('})(); } catch')));
  h.ctx.autoRefresh(); await h.settle();
  const socket = () => h.document.fire('kiwi:request-wake', { detail: { source: 'socket' } });
  let before = h.count();
  for (let i = 0; i < 6; i++) { socket(); await h.settle(); await h.advance(2000); }
  assert.equal(h.count(), before, 'socket pokes within 30 s of a refresh wait');
  await h.advance(18000); await h.settle();
  assert.equal(h.count(), before + 1, 'then one refresh covers them all');
  before = h.count();
  socket(); await h.settle(); await h.advance(0);
  assert.equal(h.count(), before, 'a poke right after it waits again');
  h.document.fire('kiwi:request-wake'); await h.settle(); await h.advance(0);
  assert.equal(h.count(), before + 1, 'a local wake still refreshes at once');
  before = h.count(); await h.advance(30000); await h.settle();
  assert.ok(h.count() - before <= 1, 'the waiting poke does not add a second refresh on top');
  console.log('✓ till shared refresh: socket pokes refresh at most once per 30 s, local wakes stay immediate');
}
{
  /* Santos, 5 déc. 2026 (owner) : personne n'y suit l'équipe en direct depuis
     la caisse. Le tiroir équipe se lit à l'ouverture et après un pointage sur
     ce poste, mais plus toutes les 5 s. Les autres commerces gardent 5 s. */
  const run = async (merchant, pushed = false) => {
    const h = harness({ storeIsReal: () => true, pairedTeamMerchant: () => merchant, applyLiveTeam() {},
      liveTeamBusy: false, liveTeamTimer: null, LIVE_TEAM_VISIBLE_MS: 5000, LIVE_TEAM_HIDDEN_MS: 30000, tillPushed: () => pushed });
    h.ctx.fetch = async () => { h.hit(); return { ok: true, json: async () => ({ ok: true, members: [] }) }; };
    const src = read('assets/caisse/catalogue.js');
    h.run(src.slice(src.indexOf('    function pollLiveTeam() {'), src.indexOf('    function rebuildRealRoster()')));
    h.ctx.startLiveTeam(); await h.settle();
    const first = h.count();
    await h.advance(60000);
    const minute = h.count() - first;
    await h.hide(true); await h.hide(false);
    return { first, minute, back: h.count() - first - minute, h };
  };
  const santos = await run('santos-store');
  assert.equal(santos.first, 1, 'Santos till reads its team once on open');
  assert.equal(santos.minute, 0, 'and no longer every 5 s');
  assert.equal(santos.back, 0, 'nor on coming back to the screen');
  santos.h.ctx.pollLiveTeam(); await santos.h.settle();
  assert.equal(santos.h.count(), 2, 'a clock-in on this till still refreshes the drawer');
  santos.h.ctx.startLiveTeam(); santos.h.ctx.startLiveTeam(); await santos.h.settle();
  const restarted = santos.h.count(); await santos.h.hide(true); await santos.h.hide(false); await santos.h.advance(60000);
  assert.equal(santos.h.count(), restarted, 'config reloads do not stack screen listeners or timers');
  const other = await run('browse');
  assert.equal(other.minute, 12, 'other shops keep the 5 s refresh');
  assert.equal((await run('browse', true)).minute, 1, 'socket open: a clock-in is announced by name, one safety read a minute is enough');
  console.log('✓ till team drawer: Santos reads on open and after its own clock-ins, others keep 5 s');
}
{
  /* Prod 5 déc. 2026 : une boutique ne reçoit jamais de carte de /api/menu (type
     boutique, `shop`), et la caisse Santos la relisait quand même toutes les
     6 s (~570 fois par heure, ~7 ms de CPU chacune). Plus qu'une relecture par
     demi-heure ; l'amorçage, l'appairage et « Rafraîchir » relisent toujours. */
  const run = async (answer, pushed = false) => {
    let t = 1.8e12;
    const h = harness({ Date: { now: () => t }, IS_DEMO: false, tillPushed: () => pushed, carteSlug: () => 'shop', _carteAt: 0, CARTE_MIRROR: 'k:',
      menuItems: [], localStorage: { getItem: () => null, setItem() {} }, rebuildCarteWhenIdle: () => true });
    h.ctx.fetch = async () => { h.hit(); return { ok: true, json: async () => answer }; };
    const src = read('assets/caisse/catalogue.js');
    h.run(src.slice(src.indexOf('    function fetchCarte(force) {'), src.indexOf('    const newLineUid')));
    await h.ctx.fetchCarte(true);
    for (let i = 0; i < 600; i++) { t += 6000; await h.ctx.fetchCarte(false); }   // one hour of the 6 s poll
    const hour = h.count();
    await h.ctx.fetchCarte(true);
    return { hour, forced: h.count() - hour };
  };
  const shop = await run({ name: 'S', type: 'boutique', menu: null, shop: { products: [{ id: 'p' }] } });
  assert.ok(shop.hour <= 3, `a boutique till reads /api/menu at most twice an hour after boot (got ${shop.hour})`);
  assert.equal(shop.forced, 1, 'boot, pairing and Rafraîchir still read it');
  const resto = await run({ name: 'R', type: 'restaurant', menu: { items: [{ id: 'a' }] } });
  assert.equal(resto.hour, 601, 'a restaurant till keeps its 6 s carte poll');
  assert.equal((await run({ name: 'R', type: 'restaurant', menu: { items: [{ id: 'a' }] } }, true)).hour, 61, 'socket open: a menu change is announced by name, one safety read a minute is enough');
  console.log('✓ till carte: a boutique stops polling /api/menu every 6 s, restaurants keep it');
}

{
  /* La socket dit QUEL sujet a bougé : la caisse ne relit que celui-là. Avant le
     23 déc. 2026, une vente faite ailleurs relançait vingt-trois lectures. */
  const sockets = [];
  const h = harness({ WebSocket: class { constructor() { sockets.push(this); } send() {} close() {} }, location: { protocol: 'https:', host: 'k' } });
  const wakes = [];
  h.ctx.CustomEvent = class { constructor(type, init) { this.type = type; this.detail = init && init.detail; } };
  h.document.dispatchEvent = (e) => { h.document.fire(e.type, e); };
  h.document.addEventListener('kiwi:request-wake', (e) => wakes.push(e.detail));
  let open = null;
  h.window.KiwiPoll = { mode: () => 'live', pushed: (v) => { if (typeof v === 'boolean') open = v; return open; } };
  h.run(read('assets/live-socket.js'));
  let told = 0;
  h.window.KiwiLiveSocket.on('shop', 'caisse', () => told++); await h.settle();
  assert.equal(sockets.length, 1); sockets[0].onopen(); await h.advance(400);
  assert.equal(wakes[0].features, null, 'a socket that just opened does not know what it missed: everybody reads');
  assert.equal(open, true, 'the shared pace knows changes now arrive on their own');
  const poke = (feature) => sockets[0].onmessage({ data: JSON.stringify({ t: 'poke', feature, ts: 1 }) });
  poke('sales'); poke('service-events'); poke('sales'); sockets[0].onmessage({ data: 'pong' }); await h.advance(400);
  assert.deepEqual([...wakes[1].features], ['sales', 'service-events'], 'one wake for a burst, each topic named once');
  poke('stock'); await h.advance(400);
  assert.deepEqual([...wakes[2].features], ['stock'], 'topics do not leak into the next wake');
  poke('sales'); sockets[0].onmessage({ data: 'garbled' }); await h.advance(400);
  assert.equal(wakes[3].features, null, 'a message without a name wakes everybody');
  assert.equal(told, 4, 'subscribers are still called on every wake');
  sockets[0].onclose(); assert.equal(open, false, 'a lost socket gives the regular reads their pace back');

  const reads = [];
  const t = harness({ navigator: { onLine: true }, location: { search: '' }, URLSearchParams });
  Object.assign(t.window, { document: t.document, setInterval() {}, KiwiEnv: { isReal: () => true },
    KiwiPosDispatch: { repaint: () => reads.push('repaint') },
    KiwiCloudDoc: { fresh: false, readWithin() { return this.fresh; }, pullAll: async (only) => { reads.push(only ? 'docs:' + only.join('+') : 'docs'); return only ? only.includes('business') : false; } },
    KiwiBoutiqueCatalog: { sync: async () => { reads.push('catalogue'); return false; } },
    KiwiCaisseCarte: { fetch: async () => { reads.push('carte'); return true; }, team: () => { reads.push('team'); } },
    KiwiConfig: { reload: async () => { reads.push('config'); return true; } }, KiwiOrderInbox: { refresh: async () => { reads.push('orders'); return 0; } },
    KiwiPoll: { delay: (ms) => ms, pushed: () => true } });
  Object.assign(t.document, { createElement: () => ({ style: {}, classList: { add() {} }, appendChild() {} }), head: { appendChild() {} } });
  t.run(read('assets/caisse-refresh.js'));
  const say = async (features) => { reads.length = 0; t.document.fire('kiwi:request-wake', { detail: { source: 'socket', features } }); await t.settle(); return reads.join(' '); };
  assert.equal(await say(['service-events']), 'docs:service-events', 'a dish sent to the kitchen reads no document and repaints nothing');
  assert.equal(await say(['business']), 'docs:business repaint', 'a changed receipt sheet is read at once, alone');
  assert.equal(await say(['menu']), 'docs:menu carte repaint', 'a changed menu reads the menu');
  assert.equal(await say(['stock']), 'docs:stock catalogue', 'changed stock reads the catalogue');
  assert.equal(await say(['team']), 'config team docs:team', 'a changed team reads the roster');
  assert.equal(await say(['config']), 'config docs:config', 'a module switched on reads the configuration');
  assert.ok((await say(null)).startsWith('catalogue docs carte config orders'), 'an unnamed wake still reads everything');
  reads.length = 0; t.window.KiwiCloudDoc.fresh = true; t.document.fire('kiwi:caisse-service-ready'); await t.settle();
  assert.equal(reads.join(' '), 'orders', 'unlocking a till that has just read everything reads only the order queue, which a locked till checks every five minutes');
  t.window.KiwiCloudDoc.fresh = false; t.document.fire('kiwi:caisse-service-ready'); await t.settle();
  assert.ok(reads.includes('docs'), 'unlocking after a while reads everything');
  t.document.hidden = true; assert.equal(await say(['business']), '', 'a hidden till waits for its return to the screen');
  console.log('✓ named pushes: only the topic that moved is read, unnamed ones still wake everything');
}
{
  /* La fiche reçu : une relecture qui s'espace sans socket, un filet de cinq minutes avec. */
  const run = async (pushed) => {
    const h = harness({ location: { pathname: '/kiwi-caisse' } });
    const doc = { get() {}, cloud: () => ({ pull: async () => { h.hit(); return false; } }) };
    h.window.KiwiReceipt = { venueKey: () => 'v', ext: { stores: () => [doc] } };
    h.window.KiwiPoll = { pushed: () => pushed };
    h.run(read('assets/receipt-live.js')); await h.settle();
    await h.advance(600000);
    return h.count();
  };
  const alone = await run(false), pushed = await run(true);
  assert.ok(alone >= 20, `without a socket the receipt sheet is still read every 30 s (got ${alone})`);
  assert.ok(pushed <= 3, `with one it is read about every five minutes (got ${pushed})`);
  console.log('✓ receipt sheet: read on change, a five-minute safety read otherwise');
}

{
  const h = harness();
  let message;
  h.window.BroadcastChannel = true;
  h.ctx.BroadcastChannel = class { addEventListener(type, fn) { if (type === 'message') message = fn; } };
  let wakes = 0;
  h.document.addEventListener('kiwi:request-wake', () => wakes++);
  const src = read('assets/live-link.js');
  h.run(src.slice(src.indexOf('  var PING_KEY ='), src.indexOf('  function pingLocal()')));
  message();
  assert.equal(wakes, 1, 'real BroadcastChannel fans out to schedulers');
  console.log('✓ BroadcastChannel wakes the shared request schedulers');
}
