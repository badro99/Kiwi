#!/usr/bin/env node
/* Ouvrir le tableau de bord ne demande ni n'envoie deux fois la même chose (23 déc. 2026).
 * Chaque module qui s'annonçait faisait réécrire le point du matin au serveur, à l'identique ; la
 * liste des codes partait deux fois ; six mois d'annulations se relisaient trois fois.
 * Vrais fichiers, serveur simulé : une fois suffit, et ce qui change part toujours.
 *   node tools/opening-once-test.mjs */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), require = createRequire(import.meta.url);
const read = (f) => fs.readFileSync(path.join(root, f), 'utf8');
const flush = async () => { for (let i = 0; i < 12; i++) await new Promise((r) => setTimeout(r, 0)); };
let n = 0; const check = (label, fn) => fn().then(() => { n++; console.log('  ✓ ' + label); });

/* ── Le point du matin ── */
await check('point du matin : un même résultat s’écrit et part une fois, une ligne nouvelle repart, un envoi refusé se retente', async () => {
  const mem = new Map(), heard = {}; let pushes = 0, answer = { ok: true }, writes = 0;
  const localStorage = { getItem: (k) => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => { if (/^kiwi:briefing:/.test(k) && !/cloud-save$/.test(k)) writes++; mem.set(k, String(v)); }, removeItem: (k) => mem.delete(k) };
  const document = { readyState: 'loading', documentElement: { lang: 'fr' }, head: { appendChild() {} }, querySelector: () => null, getElementById: () => null, addEventListener(t, f) { heard[t] = f; },
    createElement: () => ({ setAttribute() {}, addEventListener() {}, className: '', textContent: '' }) };
  const window = { document, localStorage, KiwiEnv: { isReal: () => true }, KiwiMe: { accountId: 'acc-7' }, KiwiDayReport: { businessDay: () => '2026-12-23', cutoff: () => 5 }, KiwiAgentTier: () => 'owner', addEventListener() {},
    KiwiCloudDoc: { currentSlug: () => 'test-kiwi', attach: () => ({ bind: () => Promise.resolve(true), pushNow: () => { pushes++; return Promise.resolve(answer); } }) } };
  window.window = window;
  vm.runInNewContext(require('./briefing-test-source.cjs')(), { window, document, localStorage, console, Date, setTimeout, clearTimeout }, { filename: 'assets/briefing.js' });
  const T = window.KiwiBriefing._test, line = (count) => () => ({ id: 'x', kind: 'test', roles: ['owner'], copy: { fr: 'Mesure ' + count }, evidence: { count, window: 'jour', source: 'fixture' } });
  heard.DOMContentLoaded(); await flush();
  pushes = writes = 0;
  const first = T.compute([line(4)]); await flush();
  assert.equal(pushes, 1); assert.ok(writes >= 1);
  const wrote = writes;
  for (let i = 0; i < 5; i++) assert.equal(T.compute([line(4)]).id, first.id);
  await flush();
  assert.equal(pushes, 1, 'cinq modules annoncés, aucun envoi de plus'); assert.equal(writes, wrote, 'ni aucune écriture');
  answer = { ok: false };
  assert.equal(T.compute([line(5)]).lines[0].evidence.count, 5); await flush();
  assert.equal(pushes, 2, 'une mesure qui change part');
  answer = { ok: true };
  T.compute([line(5)]); await flush();
  assert.equal(pushes, 3, 'le serveur ne l’avait pas prise : le même résultat repart');
  T.compute([line(5)]); await flush();
  assert.equal(pushes, 3);
  /* un réglage saisi part, même si aucune ligne ne change */
  const kept = () => JSON.parse(mem.get([...mem.keys()].find((k) => /^kiwi:briefing:/.test(k) && !/cloud-save$/.test(k))));
  assert.equal(window.KiwiBriefing.setSettings({ stockFactor: 3 }), true); await flush();
  assert.equal(pushes, 4); assert.equal(kept().settings.stockFactor, 3);
});

await check('point du matin : deux calculs rapprochés ne disent plus « copie non confirmée » quand le serveur a tout ; un vrai échec, si', async () => {
  const mem = new Map(), trips = []; let hooks, venue = 'test-kiwi';
  const cloud = { bind: () => Promise.resolve(true), pushNow: () => new Promise((done) => trips.push(done)) };
  const P = require('../assets/briefing-persistence.js').createPersistence({ slug: () => venue, localKey: () => 'kiwi:briefing:' + venue, validSettings: (x) => x || {}, render() {}, compute() {}, isReal: () => true, limits: {}, canDispatch: () => false,
    localStorage: { getItem: (k) => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => mem.set(k, v), removeItem: (k) => mem.delete(k) }, cloudDoc: () => ({ attach: (o) => { hooks = o; return cloud; } }) });
  P.attachCloud();
  const day = (at) => P.writeLocal({ days: [{ id: 'd1', venue, day: '2026-12-23', updatedAt: at, lines: [], handled: {} }] });
  day(1000); const first = P.save(); await flush();
  day(2000); const second = P.save(), third = P.save(); await flush();
  assert.equal(trips.length, 1, 'un envoi à la fois'); assert.equal(P.cloudFailed(), false, 'rien à signaler tant que la réponse est en route');
  trips.shift()({ ok: true }); await flush();
  assert.equal((await first).ok, true); assert.equal(trips.length, 1, 'ce qui a changé pendant le trajet part ensuite, une fois');
  trips.shift()({ ok: true }); assert.deepEqual([(await second).ok, (await third).ok], [true, true]); await flush();
  assert.equal(P.cloudFailed(), false); assert.equal(mem.has('kiwi:briefing:' + venue + ':cloud-save'), false);
  day(3000); const lost = P.save(); await flush(); trips.shift()({ ok: false, error: 'busy' }); assert.equal((await lost).ok, false);
  assert.equal(P.cloudFailed(), true, 'un envoi qui n’a pas abouti se dit');
  hooks.onPushed({ days: [] }); assert.equal(P.cloudFailed(), true, 'une autre copie acceptée ne l’efface pas');
  hooks.onPushed(hooks.read()); assert.equal(P.cloudFailed(), false, 'reparti tout seul et accepté : la note s’en va');
  day(4000); P.save(); await flush(); venue = 'test-kiwi-2'; assert.equal(P.cloudFailed(), false, 'chaque magasin répond pour lui');
});

/* ── Les codes de l'équipe ── */
await check('codes de l’équipe : la même liste, même encore en route, ne part qu’une fois ; un refus, une saisie ou un autre magasin repartent', async () => {
  let slug = 'test-kiwi-a', status = 200; const sent = [], wait = [];
  const document = { readyState: 'loading', addEventListener() {}, querySelector: () => null, querySelectorAll: () => [], body: null, documentElement: { setAttribute() {}, removeAttribute() {}, hasAttribute: () => false } };
  const window = { location: { search: '' }, addEventListener() {}, removeEventListener() {}, dispatchEvent() {}, Kiwi: { toast() {} }, KiwiI18n: { getLang: () => 'fr' }, document,
    KiwiVenue: { isCustom: () => true, getCurrentVenueData: () => ({ id: 'v1', slug, name: slug, custom: true }), slugOf: () => slug }, URLSearchParams, console, setTimeout, clearTimeout, Promise, JSON, Date, Math,
    localStorage: { getItem: () => null, setItem() {}, removeItem() {} },
    fetch: (url, init) => { sent.push(JSON.parse(init.body).merchant); return new Promise((done) => wait.push(() => done({ ok: status < 300, status, json: async () => ({ error: 'tier' }) }))); } };
  window.window = window.self = window;
  vm.runInContext(read('assets/merchant-config.js'), vm.createContext(window), { filename: 'merchant-config.js' });
  const KC = window.KiwiConfig, list = [{ memberId: 'm-1', name: 'TEST KIWI', role: 'Caissier' }], go = async () => { wait.splice(0).forEach((f) => f()); await flush(); };
  sent.length = 0;
  const a = KC.syncPins(list, { auto: true }), b = KC.syncPins(list, { auto: true });
  assert.deepEqual(sent, ['test-kiwi-a'], 'le second attend le premier');
  await go(); assert.deepEqual([await a, await b], [true, true]);
  assert.equal(await KC.syncPins(list, { auto: true }), true); assert.equal(sent.length, 1);
  slug = 'test-kiwi-b'; const c = KC.syncPins(list, { auto: true }); await go(); await c;
  assert.deepEqual(sent, ['test-kiwi-a', 'test-kiwi-b'], 'un autre magasin reçoit la sienne');
  const more = list.concat({ memberId: 'm-2', name: 'TEST KIWI 2', role: 'Serveur' }), d = KC.syncPins(more); await go(); await d;
  assert.equal(sent.length, 3, 'une saisie part');
  status = 403; const e = KC.syncPins(list, { auto: true }); await go(); assert.equal(await e, false);
  status = 200; const f = KC.syncPins(list, { auto: true }); await go(); assert.equal(await f, true);
  assert.equal(sent.length, 5, 'une liste refusée n’est pas tenue pour prise');
});

/* ── Les annulations du point du matin ── */
await check('annulations : une lecture par ouverture, une autre passé dix minutes, au changement de magasin ou après un échec', async () => {
  let merchant = '', ok = true, now = 1e12; const asked = [], heard = {}; let venue;
  const window = { addEventListener(t, f) { heard[t] = f; }, dispatchEvent() {}, KiwiEnv: { isReal: () => true }, KiwiLive: { merchant: () => merchant }, KiwiVenue: { subscribe(f) { venue = f; } }, KiwiCloudDoc: { currentSlug: () => '' } };
  window.window = window;
  const fetch = (url) => { asked.push(new URL(url, 'http://t').searchParams.get('merchant')); return Promise.resolve({ ok, json: async () => ({ merchant: asked[asked.length - 1], events: [] }) }); };
  class Clock extends Date { static now() { return now; } }
  vm.runInNewContext(read('assets/cancellation-history.js'), { window, document: { readyState: 'complete', addEventListener() {} }, fetch, console, Date: Clock, Math, JSON, Set, Promise, CustomEvent: class {}, setTimeout, clearTimeout }, { filename: 'cancellation-history.js' });
  venue(); await flush(); assert.deepEqual(asked, [], 'pas de magasin, pas de demande');
  merchant = 'test-kiwi-a'; venue(); await flush(); venue(); await flush(); heard.load(); await flush();
  assert.deepEqual(asked, ['test-kiwi-a']); assert.equal(window.KiwiCancellationHistory.ready(), true);
  now += 11 * 60000; venue(); await flush(); assert.equal(asked.length, 2, 'une page restée ouverte se remet à jour');
  ok = false; merchant = 'test-kiwi-b'; venue(); await flush(); assert.equal(window.KiwiCancellationHistory.ready(), false);
  ok = true; heard.load(); await flush(); assert.deepEqual(asked.slice(2), ['test-kiwi-b', 'test-kiwi-b'], 'un échec se retente');
  assert.equal(window.KiwiCancellationHistory.ready(), true);
});
console.log(`opening-once: ${n} checks passed`);
