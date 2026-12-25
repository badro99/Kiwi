import catalogKit from './catalog-kit.cjs';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { endQuiet, pollMode } from '../functions/api/_poll-mode.js';
const source = fs.readFileSync('assets/kiwi-env.js', 'utf8').split('/* Shared read admission.')[1];
function device(real = true, status = 200, page = 'dashboard.html') {
  let now = 0, hits = 0, seq = 0;
  const timers = new Map(), handlers = new Map();
  const listen = (type, fn) => handlers.set(type, [...(handlers.get(type) || []), fn]);
  const document = { hidden: false, screens: {}, getElementById(id) { return this.screens[id] || null; },
    querySelectorAll() { return Object.values(this.screens).filter((el) => el.opening); }, addEventListener: listen, dispatchEvent(e) { for (const fn of handlers.get(e.type) || []) fn(e); } };
  const window = { KiwiEnv: { isReal: () => real }, addEventListener: listen,
    fetch: async () => { hits++; return new Response('{}', { status }); } };
  vm.runInNewContext('/* Shared read admission.' + source, {
    window, document, location: new URL('https://kiwi.test/' + page), URL, URLSearchParams,
    Promise, Map, Error, CustomEvent: class { constructor(type) { this.type = type; } }, Date: { now: () => now },
    setTimeout(fn, ms) { timers.set(++seq, { fn, at: now + ms }); return seq; },
    clearTimeout(id) { timers.delete(id); }
  });
  const settle = async () => { for (let i = 0; i < 30; i++) await Promise.resolve(); };
  return { window, document, hits: () => hits, settle,
    fire(type, event = {}) { for (const fn of handlers.get(type) || []) fn({ isTrusted: true, ...event }); },
    async advance(ms) { const end = now + ms; for (;;) {
      const next = [...timers].sort((a,b) => a[1].at - b[1].at)[0];
      if (!next || next[1].at > end) break;
      now = next[1].at; timers.delete(next[0]); next[1].fn(); await settle();
    } now = end; await settle(); }
  };
}
for (const path of ['feed', 'config', 'floorplan', 'team', 'orders', 'store?feature=inventory', 'queue']) {
  const d = device(); await d.advance(1800000); d.window.KiwiPoll.hint('quiet');
  await d.window.fetch('/api/' + path); await d.settle();
  await assert.rejects(d.window.fetch('/api/' + path)); await d.advance(599999);
  assert.equal(d.hits(), 1, path + ' waits ten minutes');
  d.document.hidden = true; await d.advance(3600000);
  await assert.rejects(d.window.fetch('/api/' + path));
  assert.equal(d.hits(), 1, path + ' hidden');
  d.document.hidden = false; await d.window.fetch('/api/' + path); await d.settle();
  await assert.rejects(d.window.fetch('/api/' + path));
  d.fire('pointerdown'); await d.window.fetch('/api/' + path);
  assert.equal(d.hits(), 3, path + ' action wakes');
}
for (const shell of ['dashboard', 'till']) {
  const d = device(false);
  for (let i = 0; i < 360; i++) {
    await d.window.fetch('/api/feed').catch(() => {});
    await d.window.fetch('/api/store', { method: 'POST' }).catch(() => {});
    await d.advance(10000);
  }
  assert.equal(d.hits(), 0, shell + ' local fixture demo hour');
}
const denied = device(true, 401);
await denied.window.fetch('/api/feed'); await denied.settle();
await assert.rejects(denied.window.fetch('/api/store')); await denied.advance(1799999);
assert.equal(denied.hits(), 1); await denied.advance(1); await denied.window.fetch('/api/store');
const money = device(); money.window.KiwiPoll.hint('quiet'); money.document.hidden = true;
await money.window.fetch('/api/sale', { method: 'POST' });
await money.window.fetch('/api/print/jobs'); assert.equal(money.hits(), 2);
function db({ active = 0, test = 0 } = {}) {
  let checked = null, mode = null, probes = 0;
  return { get probes() { return probes; }, DB: { prepare(sql) { return { bind(...args) { return {
    async first() {
      if (sql.includes('SELECT test_account')) return { test_account: test, poll_checked_ts: checked, poll_mode: mode };
      probes++; return { active };
    }, async run() {
      if (sql.includes('SET poll_checked_ts')) { checked = args[0]; return { meta: { changes: 1 } }; }
      mode = args[0]; return { meta: { changes: 1 } };
    }
  }; } }; } } };
}
for (const active of [0, 1]) {
  const env = db({ active });
  assert.equal(await pollMode(env, 'shop', 1000000), active ? 'live' : 'quiet');
  await pollMode(env, 'shop', 1599999); assert.equal(env.probes, 1);
  await pollMode(env, 'shop', 1600000); assert.equal(env.probes, 2);
}
// A test account follows the same probe, over 30 minutes instead of 7 days:
// quiet while idle, live while someone is testing it.
assert.equal(await pollMode(db({ active: 1, test: 1 }), 'amira-cafe'), 'live');
assert.equal(await pollMode(db({ active: 0, test: 1 }), 'amira-cafe'), 'quiet');
console.log('quiet mode: read pacing, hidden pause, action wake, demo hour, money, 401 and server cache passed');
/* Le premier jour d'un restaurant (24 déc. 2026) : aucune vente depuis sept
   jours, donc « au calme ». Un écran qu'on vient d'allumer ou de toucher reste
   une demi-heure en direct, une caisse au service ouvert toute la journée, et un
   signal de la ligne directe laisse passer la lecture qu'il demande. */
{
  const d = device(), mode = () => d.window.KiwiPoll.mode();
  d.window.KiwiPoll.hint('quiet');
  assert.equal(mode(), 'live', 'a screen just turned on is live');
  await d.advance(1799999); assert.equal(mode(), 'live'); await d.advance(1); assert.equal(mode(), 'quiet', 'then quiet after half an hour');
  await d.window.fetch('/api/order/queue'); await d.settle();
  await assert.rejects(d.window.fetch('/api/order/queue'));
  d.fire('kiwi:request-wake'); await assert.rejects(d.window.fetch('/api/order/queue'), 'a plain wake changes nothing');
  d.fire('kiwi:request-wake', { detail: { source: 'socket', features: ['orders'] } });
  await d.window.fetch('/api/order/queue'); assert.equal(d.hits(), 2, 'the read the direct line asks for goes through');
}
for (const name of ['kiwi:caisse-service-ready', 'kiwi:till-open']) {
  const d = device(), P = d.window.KiwiPoll; P.hint('quiet'); await d.advance(1800000);
  assert.equal(P.mode(), 'quiet'); assert.equal(P.tillOpen(), false);
  d.fire(name, { detail: { openedAt: 1800000 } });
  assert.equal(P.tillOpen(), true); assert.equal(P.mode(), 'live', name + ' ends the calm at once');
  P.hint('quiet'); await d.advance(15 * 3600000); assert.equal(P.mode(), 'live', 'and keeps the whole day');
  await d.advance(3600000); assert.equal(P.mode(), 'quiet', 'a service nobody closed falls asleep after sixteen hours');
}
{
  const d = device(), P = d.window.KiwiPoll, box = (n, opening) => ({ opening, getClientRects: () => ({ length: n }) });
  assert.equal(P.tillAsleep(), false, 'nothing on screen');
  d.document.screens = { 'pin-screen': box(1) }; assert.equal(P.tillAsleep(), true, 'the code pad is up');
  /* La caisse boutique garde l'écran d'ouverture du restaurant, caché par le style. */
  d.document.screens = { 'pin-screen': box(0), 'clockin-screen': box(0, true) }; assert.equal(P.tillAsleep(), false, 'a hidden opening screen does not count');
  d.document.screens['bq-clockin'] = box(1, true); assert.equal(P.tillAsleep(), true, 'the opening screen is up');
  /* « Service ouvert » s'annonce pendant que cet écran s'efface encore. */
  d.fire('kiwi:till-open', { detail: { openedAt: 1 } }); assert.equal(P.tillAsleep(), false, 'the announcement wins over the fading screen');
  d.document.screens['pin-screen'] = box(1); assert.equal(P.tillAsleep(), true, 'locked again during the service');
}
console.log('quiet mode: first day (screen just on, till open, direct line) and « is this till asleep » passed');
// Execute the production query, including the exact seven-day boundary.
const { DatabaseSync } = await import('node:sqlite');
const sql = new DatabaseSync(':memory:');
sql.exec(fs.readFileSync('schema.sql', 'utf8'));
const now = 2000000000, since = now - 7 * 86400000;
const env = { DB: { prepare(query) { return { bind(...args) { return {
  async first() { return sql.prepare(query).get(...args); },
  async run() { return { meta: { changes: sql.prepare(query).run(...args).changes } }; }
}; } }; } } };
function reset() {
  sql.exec("DELETE FROM sales; DELETE FROM orders; DELETE FROM store_docs; DELETE FROM hotel_reservations; DELETE FROM cash_session_events; DELETE FROM merchant_config;");
  sql.prepare("INSERT INTO merchant_config (merchant, features, updated_ts) VALUES ('shop', '{}', 0)").run();
}
reset(); assert.equal(await pollMode(env, 'shop', now), 'quiet');
for (const age of [since - 1, since, now]) {
  reset(); sql.prepare("INSERT INTO sales (id, merchant, amount, method, ts) VALUES ('s', 'shop', 0, 'cash', ?)").run(age);
  assert.equal(await pollMode(env, 'shop', now), age < since ? 'quiet' : 'live');
}
for (const feature of ['attendance', 'reservations']) {
  reset(); sql.prepare("INSERT INTO store_docs VALUES ('shop', ?, '{}', 1, ?)").run(feature, now);
  assert.equal(await pollMode(env, 'shop', now), 'live', feature);
}
reset(); sql.prepare("INSERT INTO orders (id, merchant, number, mode, total, lines, status, created_ts, updated_ts) VALUES ('o', 'shop', 1, 'table', 0, '[]', 'pending', ?, ?)").run(now, now);
assert.equal(await pollMode(env, 'shop', now), 'live');
/* Une caisse ouverte compte comme une activité, même sans une seule vente. */
const opened = (at) => sql.prepare("INSERT INTO cash_session_events (id, merchant, session_id, terminal_id, event_type, actor_id, opened_ts, occurred_ts) VALUES ('c', 'shop', 's1', 't1', 'open', 'a', ?, ?)").run(at, at);
for (const age of [since - 1, since, now]) { reset(); opened(age); assert.equal(await pollMode(env, 'shop', now), age < since ? 'quiet' : 'live'); }
/* Et le verdict gardé dix minutes tombe à l'ouverture, pas dix minutes après. */
reset(); assert.equal(await pollMode(env, 'shop', now), 'quiet'); opened(now + 1000);
assert.equal(await pollMode(env, 'shop', now + 1000), 'quiet', 'the kept verdict'); await endQuiet(env, 'shop', now + 1000);
assert.equal(await pollMode(env, 'shop', now + 2000), 'live', 'an opening lifts it at once');
const kept = () => sql.prepare("SELECT poll_checked_ts AS at FROM merchant_config WHERE merchant = 'shop'").get().at;
const before = kept(); await endQuiet(env, 'shop', now + 5000); assert.equal(kept(), before, 'a live shop is not written again');
sql.close();
console.log('quiet server: real SQL, seven-day boundary, order, punch and booking passed');
const hour = device(); await hour.advance(1800000); hour.window.KiwiPoll.hint('quiet');
for (let second = 0; second < 3600; second++) {
  await hour.window.fetch('/api/feed?merchant=shop&cursor=' + second).catch(() => {});
  await hour.advance(1000);
}
assert.equal(hour.hits(), 6, 'quiet resource including moving cursor: six requests/device-hour');
// A refused read pauses READS only: a person's action still reaches the server
// (the server phone's cancel / send / table state were silenced for 30 min).
{ const paused = device(true, 401);
  await paused.window.fetch('/api/feed'); await paused.settle();
  await assert.rejects(paused.window.fetch('/api/store?feature=team'));
  await paused.window.fetch('/api/operations', { method: 'POST' });
  assert.equal(paused.hits(), 2, 'writes pass through the read pause'); }
// The role probe answers 401 to a staff-code session: it must not pause the device.
{ const probe = device(true, 401);
  await probe.window.fetch('/api/operations?view=whoami&merchant=shop'); await probe.settle();
  await probe.window.fetch('/api/order/queue?merchant=shop');
  assert.equal(probe.hits(), 2, 'whoami 401 does not pause the server phone'); }
// The server phone's staff session is refused by the gate on every route but
// its own: a 401 there must never freeze its table reads.
{ const phone = device(true, 401, 'kiwi-serveur.html');
  await phone.window.fetch('/api/pairs?merchant=shop'); await phone.settle();
  await phone.window.fetch('/api/service/events?merchant=shop');
  assert.equal(phone.hits(), 2, 'a staff-app 401 does not pause the server phone'); }
console.log('quiet budget: 6 HTTP/device-hour per read resource');

// The hint says whether a business has been inactive: only callers allowed to
// read this store get it, and nobody else triggers the activity probe or its write.
{
  const fs = await import('node:fs');
  const src = fs.readFileSync(new URL('../functions/api/config.js', import.meta.url), 'utf8');
  const calls = src.match(/pollMode\(env,[^)]*\)/g) || [];
  if (calls.length !== 1 || !/mayReadPins\s*\?\s*await pollMode\(env, merchant\)\s*:\s*["']live["']/.test(src)) {
    console.error('✗ /api/config computes pollMode for callers who may not read this store');
    process.exit(1);
  }
  console.log('quiet hint: only store-authorised callers get it');
}

// Boot discovery and explicit actions must not inherit a periodic read budget.
const boot = device(true, 401);
await boot.window.fetch('/api/me');
await boot.window.fetch('/api/feed');
await boot.window.fetch('/api/employee');
assert.equal(boot.hits(), 3, 'expected sign-in responses do not prevent boot or session recovery');
const action = device(); await action.advance(1800000); action.window.KiwiPoll.hint('quiet');
await action.window.fetch('/api/feed');
await assert.rejects(action.window.fetch('/api/feed'));
await action.window.fetch('/api/sale', { method: 'POST' });
await action.window.fetch('/api/feed');
assert.equal(action.hits(), 3, 'successful write immediately refreshes a previously paced resource');
const backgroundBoot = device(); backgroundBoot.document.hidden = true;
await backgroundBoot.window.fetch('/api/config');
await assert.rejects(backgroundBoot.window.fetch('/api/config'));
assert.equal(backgroundBoot.hits(), 1, 'hidden boot admits initial state but pauses repeated reads');
console.log('quiet boot: identity recovery, action refresh and hidden initial state passed');

const interacting = device(); await interacting.advance(1800000); interacting.fire('pointerdown');
interacting.window.KiwiPoll.hint('quiet');
await interacting.window.fetch('/api/config');
await interacting.window.fetch('/api/config');
assert.equal(interacting.hits(), 2, 'late quiet hint preserves an ongoing setup action');
await interacting.advance(1800000);
await interacting.window.fetch('/api/config'); await interacting.settle();
await assert.rejects(interacting.window.fetch('/api/config'));
console.log('quiet action lease: active setup stays live, then quiet pacing resumes');

const refusedAction = device(true, 401);
await refusedAction.window.fetch('/api/store', { method: 'POST' });
await refusedAction.window.fetch('/api/config');
assert.equal(refusedAction.hits(), 2, 'a refused boot write does not suspend unrelated discovery');

const demoRetry = device(false);
await demoRetry.window.fetch('/api/merchant-health');
await assert.rejects(demoRetry.window.fetch('/api/merchant-health'));
assert.equal(demoRetry.hits(), 1, 'demo boot may load a card once but cannot retry it periodically');

const bootFailure = device(false, 503);
await bootFailure.window.fetch('/api/merchant-health');
await bootFailure.window.fetch('/api/merchant-health');
await assert.rejects(bootFailure.window.fetch('/api/merchant-health'));
assert.equal(bootFailure.hits(), 2, 'one failed demo boot read can retry once, without periodic polling');

// Exercise the real stock-count renderer with an immediately paused transport.
// Bound the simulated rerenders so a regression fails instead of starving Node.
let countNow = 100000, countReads = 0, countRenders = 0, countApi;
const countState = { stCountsLastFetched: 0, stCountsCache: [], stPageActive: true,
  stItemSubView: 'counts', stCountDateFilter: 'tout', stCountStatusFilter: 'all',
  stCountSearch: '', stCountSubTab: 'list',
  rerenderTabBody() { if (++countRenders < 4) countApi.renderCountsHistory(); } };
const countScope = new Proxy(countState, { get(target, key) {
  if (key === 'kit') return () => catalogKit();
  return key in target ? target[key] : (value) => String(value ?? '');
} });
class CountClock extends Date { static now() { return countNow; } }
const countRealm = {
  window: { KiwiStockInternal: { install(_name, factory) { countApi = factory(countScope); } } },
  Date: CountClock, localStorage: { getItem: () => null },
  fetch: async () => { countReads++; throw new Error('Read paused by device poll policy'); }
};
vm.runInNewContext(fs.readFileSync('assets/stock/state.js', 'utf8'), countRealm);
countState.stockState = countRealm.window.KiwiStockState(() => ({}));
vm.runInNewContext(fs.readFileSync('assets/stock/counts.js', 'utf8'), countRealm);
countApi.renderCountsHistory();
for (let i = 0; i < 20; i++) await Promise.resolve();
assert.equal(countReads, 1, 'paused stock history performs one attempt, not a render/request loop');
assert.equal(countRenders, 1, 'a failed count read settles after one follow-up render');
countNow += 29999; countApi.renderCountsHistory();
assert.equal(countReads, 1, 'failed count reads retain the normal cooldown');
countNow += 2; countApi.renderCountsHistory();
for (let i = 0; i < 20; i++) await Promise.resolve();
assert.equal(countReads, 2, 'stock history retries once its cooldown expires');
assert.equal(countState.stCountsCache.length, 0, 'a failed read preserves the cached book');
console.log('quiet stock history: bounded failed reads and render recovery passed');
