#!/usr/bin/env node
/* Rating 22, kitchen#B0 et kitchen#B1 (assets/kitchen-relay.js).
 *  B0 · la tablette refuse localStorage : un bon accepté en file va aussi dans
 *       la base IndexedDB partagée (KiwiOffline, table meta) et survit à la
 *       fermeture de la page ; la page suivante le relit et le renvoie.
 *  B1 · une copie de preuve (bons expirés, file illisible) a un verdict
 *       (local, idb, mémoire). Tant qu'elle n'est pas durable, l'original ne
 *       change pas : les bons expirés restent dans la file, la file illisible
 *       n'est pas écrasée. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const source = fs.readFileSync(process.env.KITCHEN_RELAY_SRC || 'assets/kitchen-relay.js', 'utf8');
let checks = 0;
const ok = (c, m, d) => { assert.ok(c, m + (d !== undefined ? ' · ' + JSON.stringify(d) : '')); checks++; console.log('  ✓ ' + m); };
const settle = async (n = 20) => { for (let i = 0; i < n; i++) await new Promise((r) => setImmediate(r)); };

function idb({ works = true } = {}) {
  const meta = new Map();
  return { meta, works, api() {
    const self = this;
    return {
      ready: () => Promise.resolve(self.works),
      getMeta: (k) => Promise.resolve(self.works && meta.has(k) ? JSON.parse(JSON.stringify(meta.get(k))) : null),
      putMeta: (k, v) => new Promise((r) => setImmediate(() => { if (!self.works) return r(false); meta.set(k, JSON.parse(JSON.stringify(v))); r(true); })),
    };
  } };
}
let clock = Date.UTC(2026, 11, 5, 10, 0, 0);
function relay({ store = new Map(), refuse = () => true, offline = null, respond = () => Promise.reject(new TypeError('offline')) } = {}) {
  if (!store.has('kiwiPaired')) { store.set('kiwiPaired', '1'); store.set('kiwiPairedVenue', JSON.stringify({ merchant: 'relay-fixture' })); }
  const events = [], intervals = [];
  class FakeDate extends Date { constructor(...a) { super(...(a.length ? a : [clock])); } static now() { return clock; } }
  const ctx = {
    JSON, Math, Array, Object, String, Number, Promise, Uint8Array, crypto, AbortController, Date: FakeDate,
    localStorage: {
      getItem: (k) => (store.has(k) ? store.get(k) : null),
      setItem: (k, v) => { if (refuse(k)) throw new Error('QuotaExceededError'); store.set(k, String(v)); },
      removeItem: (k) => store.delete(k),
      get length() { return store.size; }, key: (i) => [...store.keys()][i] ?? null,
    },
    setTimeout: () => 1, clearTimeout() {},
    setInterval: (fn) => { intervals.push(fn); return intervals.length; }, clearInterval() {},
    addEventListener() {}, dispatchEvent: (e) => { events.push(e); }, CustomEvent: class { constructor(type, init) { this.type = type; this.detail = init && init.detail; } },
    fetch: (url, init) => respond(url, init),
  };
  ctx.window = ctx;
  if (offline) ctx.KiwiOffline = offline.api();
  vm.createContext(ctx);
  vm.runInContext(source, ctx, { filename: 'assets/kitchen-relay.js' });
  return { R: ctx.KiwiKitchenRelay, store, events, tick: () => intervals.forEach((fn) => fn()) };
}
const ticket = (R) => ({ id: R.newId(), mode: 'table', table: '4', lines: [{ name: 'Tajine', qty: 1, unitPrice: 80 }] });

console.log('kitchen-relay-durable-test');

/* B0 · storage refused, the queued ticket survives closing the page */
{
  const db = idb();
  const a = relay({ offline: db });
  await (a.R.restored ? a.R.restored() : null);
  const t = ticket(a.R);
  const r = await a.R.send(t); await settle();
  ok(r.queued === false && a.R.pending() === 1, 'storage refused: the ticket waits in this page', r);
  const mirror = db.meta.get('kitchenRelay:queue');
  ok(mirror && mirror.rows.length === 1 && mirror.rows[0].create.id === t.id, 'and a copy of the queue is in IndexedDB');
  ok(a.R.queueDurability && a.R.queueDurability() === 'idb', 'the relay says the queue is kept in IndexedDB');
  // the page closes; a new page opens on the same tablet
  const posted = [];
  const b = relay({ offline: db, respond: (url, init) => { posted.push(JSON.parse(init.body)); return Promise.resolve(new Response(JSON.stringify({ ok: true, number: 5 }), { status: 200 })); } });
  await (b.R.restored ? b.R.restored() : null); await settle();
  ok(b.R.pending() === 1, 'the next page reads the ticket back from IndexedDB', b.R.pending());
  b.tick(); await settle();
  ok(posted.some((p) => p.create && p.create.id === t.id) && b.R.pending() === 0, 'and sends it to the kitchen');
}

/* B0 · storage comes back: the IndexedDB copy is cleared */
{
  const db = idb(); let refusing = true;
  const a = relay({ offline: db, refuse: () => refusing });
  await a.R.send(ticket(a.R)); await settle();
  refusing = false;
  await a.R.send(ticket(a.R)); await settle();
  ok(JSON.parse(a.store.get('kiwiKitchenQueue')).length === 2, 'once localStorage accepts, both tickets are on the device');
  ok(db.meta.get('kitchenRelay:queue').rows.length === 0, 'and the IndexedDB mirror is emptied');
}

/* B1 · expired tickets: the queue changes only after a durable copy */
{
  const db = idb();
  const refuseEvidence = (k) => k.startsWith('kiwi:kitchen-relay-');
  const a = relay({ offline: db, refuse: refuseEvidence });
  const old = ticket(a.R); await a.R.send(old);
  clock += 6.5 * 3600e3;
  db.works = true;
  a.tick();
  const queued = () => JSON.parse(a.store.get('kiwiKitchenQueue') || '[]').map((x) => x.create.id);
  ok(queued().includes(old.id), 'while the copy is only being written, the expired ticket stays in the queue');
  await settle(); a.tick(); await settle();
  const copies = a.R.recoveryCopies();
  ok(copies.length === 1 && copies[0].durable === true && copies[0].where === 'idb', 'the expired copy is durable in IndexedDB', copies);
  ok(!queued().includes(old.id), 'and only then does the ticket leave the queue', queued());
  ok(a.events.some((e) => e.type === 'kiwi:kitchen-relay-evidence' && e.detail.durable === true), 'the page is told the copy is durable');
  const b = relay({ offline: db, refuse: refuseEvidence, store: a.store });
  await b.R.restored(); await settle();
  const again = b.R.recoveryCopies();
  ok(again.length === 1 && JSON.parse(b.R.recoveryCopies(again[0].key))[0].create.id === old.id, 'after a reload the expired ticket is still listed, intact');
  b.R.recoveryCopies(again[0].key, true); await settle();
  ok(b.R.recoveryCopies().length === 0 && (db.meta.get('kitchenRelay:evidenceIndex') || []).length === 0, 'acknowledging removes it from IndexedDB too');
  clock -= 6.5 * 3600e3;
}
{
  const a = relay({ refuse: (k) => k.startsWith('kiwi:kitchen-relay-') });   // no IndexedDB at all
  const old = ticket(a.R); await a.R.send(old);
  clock += 6.5 * 3600e3; a.tick(); await settle(); a.tick(); await settle();
  const c = a.R.recoveryCopies();
  ok(c.length === 1 && c[0].durable === false && c[0].where === 'memory', 'no durable place: the copy says memory only', c);
  ok(JSON.parse(a.store.get('kiwiKitchenQueue')).some((x) => x.create.id === old.id), 'and the original queue keeps the expired ticket');
  clock -= 6.5 * 3600e3;
}

/* B1 · an unreadable queue is not overwritten before its copy is durable */
{
  const store = new Map();
  const bad = '[{"merchant":"relay-fixture","create":{"id":"ord-zzz';
  store.set('kiwiKitchenQueue', bad);
  const db = idb({ works: false });
  const a = relay({ store, offline: db, refuse: (k) => k.startsWith('kiwi:kitchen-relay-') });
  await a.R.send(ticket(a.R)); await settle();
  ok(a.store.get('kiwiKitchenQueue') === bad, 'copy refused everywhere: the unreadable queue is left as it was');
  ok(a.R.pending() === 1, 'the new ticket waits in memory meanwhile');
  db.works = true;
  const b = relay({ store, offline: db, refuse: (k) => k.startsWith('kiwi:kitchen-relay-') });
  await b.R.send(ticket(b.R)); await settle();
  ok(b.R.recoveryCopies().some((c) => c.where === 'idb') && b.store.get('kiwiKitchenQueue') !== bad, 'once the copy is in IndexedDB, the queue is written again');
}

/* Le plat annulé : le relais annonce le retour de stock par un événement
 * (plus d'appel direct au module de consommation, voir kitchen-void-protocol-test). */
{
  const a = relay({ refuse: () => false, respond: (url, init) => {
    const b = JSON.parse(init.body);
    if (b.voidLine) return Promise.resolve(new Response(JSON.stringify({ ok: true, directVoid: true, voidId: 'voi-1', orderId: 'ord-1', itemId: 'it', qty: 1 }), { status: 200 }));
    if (b.ackVoid) return Promise.resolve(new Response(JSON.stringify({ action: 'accepted', voids: [{ voidId: 'voi-2' }, { voidId: 'voi-3', isWaste: 1 }] }), { status: 200 }));
    return Promise.reject(new TypeError('offline'));
  } });
  await a.R.voidLine({ orderId: 'ord-1', itemId: 'it', qty: 1 });
  await a.R.ackVoid('ord-2', 'accept');
  const got = a.events.filter((e) => e.type === 'kiwi:kitchen-void-reverse').map((e) => e.detail.voidId);
  ok(JSON.stringify(got) === JSON.stringify(['voi-1', 'voi-2']), 'a direct void and an accepted (non-waste) void each announce one stock return', got);
}

console.log(`✓ kitchen-relay-durable-test · ${checks} checks`);
