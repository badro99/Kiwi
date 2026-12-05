#!/usr/bin/env node
/* Kiwi · tableau des séjours de la caisse hôtel (assets/pos-hotel/stays-board.js).
 * Rating 22 : i18n#B1, hotel#B0, hotel#B1.
 *  1. les heures sont celles du fuseau du magasin, pas de la tablette ;
 *  2. la tête du tableau parle la langue de la caisse ;
 *  3. un appel qui pend n'attend jamais plus que l'échéance (hors ligne, en file) ;
 *  4. une file que la tablette ne peut pas écrire reste en mémoire et se dit. */
import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';

/* La tablette est ailleurs que le magasin : ses heures ne doivent jamais passer. */
process.env.TZ = 'Asia/Tokyo';

const src = fs.readFileSync(new URL('../assets/pos-hotel/stays-board.js', import.meta.url), 'utf8');
const dayReport = fs.readFileSync(new URL('../assets/day-report.js', import.meta.url), 'utf8');
const langSrc = fs.readFileSync(new URL('../assets/caisse-lang.js', import.meta.url), 'utf8');
let passed = 0;
const ok = (c, l) => { assert.ok(c, l); passed++; console.log('✓ ' + l); };

/* La vraie table de assets/caisse-lang.js, chargée seule, la caisse hôtel active. */
function caisseLang(lang) {
  const el = () => ({ style: {}, dataset: {}, classList: { add() {}, remove() {}, toggle() {}, contains: () => false },
    attributes: [], childNodes: [], children: [], setAttribute() {}, getAttribute: () => null, hasAttribute: () => false,
    removeAttribute() {}, appendChild() {}, insertBefore() {}, addEventListener() {}, querySelector: () => null, querySelectorAll: () => [] });
  const store = new Map([['kiwiCaisseLang', lang]]);
  const ls = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };
  const window = { localStorage: ls, KiwiPosDispatch: { current: () => 'hotel' } };
  const c = { window, localStorage: ls, console,
    document: { readyState: 'complete', documentElement: el(), body: el(), head: el(), createElement: el, getElementById: () => null,
      querySelector: () => null, querySelectorAll: () => [], addEventListener() {}, createTreeWalker: () => ({ nextNode: () => null }) },
    MutationObserver: function () { this.observe = function () {}; this.disconnect = function () {}; },
    NodeFilter: { SHOW_TEXT: 4, SHOW_ELEMENT: 1 }, WeakMap, Map, Set, Array, Object, String, Number, JSON, Math, RegExp,
    setTimeout: () => 0, clearTimeout: () => {}, requestAnimationFrame: () => 0 };
  vm.runInNewContext(langSrc, c, { filename: 'caisse-lang.js' });
  const L = window.KiwiCaisseLang;
  if (L.get() !== lang) L.set(lang);
  assert.equal(L.get(), lang, 'caisse-lang in ' + lang);
  return L;
}

function world({ fetchImpl, storageFull = false, lang = null, zone = 'Africa/Casablanca' } = {}) {
  const listeners = {};
  const store = new Map();
  const localStorage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => { if (storageFull) { const e = new Error('QuotaExceededError'); e.name = 'QuotaExceededError'; throw e; } store.set(k, String(v)); },
    removeItem: (k) => { store.delete(k); },
  };
  const events = [];
  const document = {
    addEventListener: (t, f) => { listeners[t] = f; },
    dispatchEvent: (e) => { events.push(e); return true; },
    documentElement: { setAttribute() {}, lang: 'fr', dir: 'ltr' },
    querySelectorAll: () => [], querySelector: () => null, body: null,
  };
  const ctx = {
    console, JSON, Promise, Date, Intl, Math, Object, Array, String, Number, Error, setTimeout, clearTimeout,
    AbortController, CustomEvent: class { constructor(t, o) { this.type = t; this.detail = o && o.detail; } },
    localStorage, document, fetch: fetchImpl || (() => Promise.reject(new Error('offline'))),
    KiwiConfig: { timezone: zone },
    KiwiCloudDoc: { currentSlug: () => 'hotel-test' },
  };
  ctx.window = ctx; ctx.globalThis = ctx; ctx.self = ctx; ctx.addEventListener = () => {}; ctx.removeEventListener = () => {};
  vm.createContext(ctx);
  new vm.Script(dayReport, { filename: 'day-report.js' }).runInContext(ctx);
  if (lang) ctx.KiwiCaisseLang = caisseLang(lang);
  new vm.Script(src, { filename: 'stays-board.js' }).runInContext(ctx);
  return { ctx, listeners, store, events };
}

/* 1 · un séjour qui arrive à 13:05 UTC : 14h05 à Paris, quel que soit le fuseau de la tablette */
{
  const day = '2026-12-05';
  const stays = [{ id: 's1', status: 'confirmed', resourceId: 'r1', customer: { name: 'A' }, startAt: Date.parse('2026-12-05T13:05:00Z'), hotel: { checkIn: day, checkOut: '2026-12-06', nights: 1 } }];
  const fetchImpl = async (url) => {
    if (String(url).startsWith('/api/hotel/stays?')) return { ok: true, json: async () => ({ stays }) };
    return { ok: true, json: async () => ({}) };
  };
  const { ctx, listeners } = world({ fetchImpl, zone: 'Europe/Paris' });
  const realNow = Date.now;
  ctx.Date.now = () => Date.parse('2026-12-05T15:00:00Z');
  const opts = { rooms: { a: { id: 'r1', n: '12' } }, arrivals: [], departures: [], onChange() {}, meta: {} };
  await listeners['kiwi-hotel-board-refresh']({ detail: opts });
  ctx.Date.now = realNow;
  ok(opts.arrivals.length === 1, 'the arrival is on the board');
  ok(opts.arrivals[0].t === '14h05', 'arrival time is in the store zone (Europe/Paris): ' + opts.arrivals[0].t);
  const head = opts.meta.fresh(opts.meta, opts.meta.at);
  ok(/À jour à \d\dh\d\d/.test(head), 'the head says « À jour à … » in French: ' + head);
}

/* 2 · la tête parle anglais sur une caisse en anglais */
{
  const w = world({ lang: 'en', zone: 'Europe/Paris', fetchImpl: () => Promise.reject(new Error('offline')) });
  const lang = w.ctx.KiwiCaisseLang;
  if (lang && lang.tr) {
    const meta = { at: Date.parse('2026-12-05T10:00:00Z'), slug: 'hotel-test' };
    /* fresh() is handed out through opts.meta by refresh(); a refresh that fails fast hands it over. */
    const opts = { rooms: {}, arrivals: [], departures: [], onChange() {}, meta };
    await w.listeners['kiwi-hotel-board-refresh']({ detail: opts });
    const text = opts.meta.fresh({ at: meta.at, slug: 'hotel-test' }, meta.at + 1000);
    ok(/Up to date at 11h00/.test(text), 'the head reads in English on an English till: ' + text);
    const none = opts.meta.fresh({}, Date.now());
    ok(/Stays not read yet/.test(none), 'and so does « not read yet »: ' + none);
  } else {
    assert.fail('KiwiCaisseLang did not load in the harness');
  }
}

/* 3 · un réseau qui pend : le check-in rend la main à l'échéance, l'arrivée part en file */
{
  const fetchImpl = (url, init) => new Promise((resolve, reject) => {
    if (init && init.signal) init.signal.addEventListener('abort', () => reject(Object.assign(new Error('aborted'), { name: 'AbortError' })));
  });
  const { ctx, listeners, store } = world({ fetchImpl });
  const realSetTimeout = ctx.setTimeout;
  ctx.setTimeout = (f, ms) => realSetTimeout(f, Math.min(ms, 20)); /* l'échéance tombe vite dans le test */
  let answered = null;
  const p = listeners['kiwi-hotel-checked-in']({ detail: { id: 'stay-9', done: (okk, why) => { answered = { okk, why }; } } });
  await Promise.race([p, new Promise((r) => realSetTimeout(r, 1500))]);
  ok(answered && answered.okk === false && answered.why === 'offline', 'a hung network ends at the deadline as offline: ' + JSON.stringify(answered));
  ok(JSON.parse(store.get('kiwiHotelArrived:hotel-test') || '[]').includes('stay-9'), 'and the arrival waits in the queue');
}

/* 4 · stockage plein : le lien payé reste en mémoire, la tête le dit */
{
  const fetchImpl = async () => { throw new Error('offline'); };
  const { ctx, listeners, events } = world({ fetchImpl, storageFull: true });
  const realSetTimeout = ctx.setTimeout;
  ctx.setTimeout = (f, ms) => realSetTimeout(f, 1);
  let done = false;
  await listeners['kiwi-hotel-checked-out']({ detail: { id: 'stay-3', paid: 'sale-77', done: () => { done = true; } } });
  ok(done, 'the checkout still answers when the tablet cannot store');
  const ev = events.filter((e) => e.type === 'kiwi-hotel-queue-unsaved').pop();
  ok(ev && ev.detail.count >= 2, 'an unsaved-queue event names what waits only in memory: ' + (ev && ev.detail.count));
  /* le lien reste à rejouer : un réseau revenu le pousse au serveur */
  const sent = [];
  ctx.fetch = async (url, init) => { sent.push([url, init && init.body]); return { ok: true, json: async () => ({ stays: [] }) }; };
  const opts = { rooms: {}, arrivals: [], departures: [], onChange() {}, meta: {} };
  await listeners['kiwi-hotel-board-refresh']({ detail: opts });
  ok(sent.some(([u, b]) => u === '/api/hotel/stay-payments' && /sale-77/.test(b)), 'the paid link kept in memory is sent once the network is back');
  ok(sent.some(([u, b]) => u === '/api/hotel/stays' && /stay-3/.test(b) && /completed/.test(b)), 'and so is the departure');
  ok(!/en attente, non gardés/.test(opts.meta.fresh(opts.meta, Date.now())), 'once sent, the head no longer warns');
}

console.log(`\n${passed} checks passed · hotel-stays-board-test`);
