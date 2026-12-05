#!/usr/bin/env node
/* Pressing · le résumé du propriétaire juge les retards à l'heure du serveur (r22, pressing#B1).
 * assets/pressing-ops.js:summary prenait Date.now() : une tablette en avance de deux heures
 * comptait « en retard » un bon promis dans trente minutes, une tablette en retard taisait un
 * vrai retard. Les vrais fichiers (assets/cloud-doc.js qui lit le document partagé, et
 * assets/pressing-ops.js) tournent ensemble dans un vm : l'horloge de l'appareil est décalée,
 * la réponse du serveur porte l'heure vraie dans son en-tête Date.
 * PRESSING_OPS_SRC et CLOUD_DOC_SRC remplacent les fichiers vivants (preuve rouge avant). */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';

const ROOT = path.resolve(import.meta.dirname, '..');
const read = (env, rel) => fs.readFileSync(process.env[env] || path.join(ROOT, rel), 'utf8');
const OPS = read('PRESSING_OPS_SRC', 'assets/pressing-ops.js'), CLOUD = read('CLOUD_DOC_SRC', 'assets/cloud-doc.js');
const H = 3600000, RealDate = Date;
let n = 0;
const ok = (c, m) => { assert.ok(c, m); n++; console.log('  ✓ ' + m); };

/* One device: its clock runs `skew` ms off the server's; `lag` ms pass during each read. */
function device(skew) {
  const clock = { skew, lag: 0 };
  class DeviceDate extends RealDate {
    constructor(...a) { if (a.length) super(...a); else super(RealDate.now() + clock.skew); }
    static now() { return RealDate.now() + clock.skew; }
  }
  const store = new Map(), events = [], listeners = {};
  const localStorage = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k), key: (i) => [...store.keys()][i] ?? null, get length() { return store.size; } };
  const document = { visibilityState: 'visible', head: { appendChild() {} }, createElement: () => ({}),
    addEventListener: (t, fn) => (listeners[t] ||= []).push(fn), dispatchEvent: (e) => { events.push(e); (listeners[e.type] || []).forEach((fn) => fn(e)); return true; } };
  const server = { announced: false };
  const fetch = async () => {
    const sentReal = RealDate.now();
    clock.skew += clock.lag;   // a slow answer: the device clock moves on during the round trip
    const res = { ok: true, status: 200, headers: { get: (h) => (/^date$/i.test(h) ? new RealDate(sentReal).toUTCString() : null) }, json: async () => ({ rev: 1, data: { note: 'x' } }) };
    if (server.announced) res.kiwiAnnounced = true;
    return res;
  };
  /* As in a browser, the global object IS window (pressing-ops reads bare KiwiVenue). */
  const window = vm.createContext({ document, localStorage, fetch, Date: DeviceDate, setTimeout, clearTimeout, setInterval: () => 1, clearInterval() {}, console,
    CustomEvent: class { constructor(type, init) { this.type = type; this.detail = init && init.detail; } }, Event: class { constructor(type) { this.type = type; } },
    KiwiEnv: { isReal: () => true }, addEventListener() {}, dispatchEvent() { return true; }, KiwiVenue: { getCurrentVenueData: () => ({ slug: 'essai-horloge' }) } });
  vm.runInContext('window = globalThis;', window);
  const ctx = window;
  vm.runInContext(CLOUD, ctx, { filename: 'cloud-doc.js' });
  vm.runInContext(OPS, ctx, { filename: 'pressing-ops.js' });
  const doc = window.KiwiCloudDoc.attach({ feature: 'settings-probe', slug: () => 'essai-horloge', read: () => ({ note: 'x' }), write() {}, isEmpty: (d) => !d });
  const ops = window.KiwiPressingOps;
  const seed = (readyAt) => localStorage.setItem('kiwi:pressing-ops:v1:essai-horloge', JSON.stringify([{ id: '0042', readyAt: new RealDate(readyAt).toISOString(), status: 'recu', pieces: [{ id: '0042-1', status: 'recu', services: ['sec'] }], due: 0 }]));
  return { clock, doc, ops, seed, events, server, read: () => doc.pull(true) };
}

/* 1. A tablet two hours ahead: an order promised in 30 minutes is not late. */
{
  const d = device(2 * H);
  d.seed(RealDate.now() + 30 * 60000);
  await d.read();
  ok(d.events.some((e) => e.type === 'kiwi:api-response'), 'the shared-document read announces its answer with its Date header');
  ok(d.ops.summary().orders.length === 1 && d.ops.summary().late === 0, 'a tablet two hours fast no longer counts an order promised in 30 minutes as late (late=' + d.ops.summary().late + ')');
  ok(Math.abs(+d.ops.now() - RealDate.now()) < 3000, 'pressing-ops tells the server time, not the tablet’s (' + Math.round((+d.ops.now() - RealDate.now()) / 1000) + ' s off)');
}
/* 2. A tablet two hours behind: an order due 30 minutes ago is late. */
{
  const d = device(-2 * H);
  d.seed(RealDate.now() - 30 * 60000);
  await d.read();
  ok(d.ops.summary().late === 1, 'a tablet two hours slow still sees the order due 30 minutes ago as late (late=' + d.ops.summary().late + ')');
  ok(d.ops.orderStatus([{ status: 'recu' }], null) === 'recu', 'orderStatus keeps its meaning');
}
/* 3. A slow round trip (> 2 s) teaches nothing; the device clock is the fallback. */
{
  const d = device(2 * H);
  d.clock.lag = 3000;
  d.seed(RealDate.now() + 30 * 60000);
  await d.read();
  ok(Math.abs(+d.ops.now() - (RealDate.now() + d.clock.skew)) < 1000, 'an answer that took longer than 2 s is not used as a clock sample');
}
/* 4. On the till the network shim already announced the answer: the read does not announce it twice. */
{
  const d = device(0);
  d.server.announced = true;
  await d.read();
  ok(!d.events.some((e) => e.type === 'kiwi:api-response'), 'an answer the till already announced is not announced again');
}
console.log(`✓ pressing-ops-clock · ${n} checks`);
