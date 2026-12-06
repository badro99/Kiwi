#!/usr/bin/env node
/* A lost IndexedDB connection is not a full till, and it heals itself.
 *   node tools/storage-reconnect-test.mjs
 *
 * Jon's Burgers, 6 Dec 2026, 23:00: a Safari tab open for nine hours lost its
 * IndexedDB connection. One read of the sale outbox failed, the queue's
 * storageError stayed true, and the till showed « Le stockage de cette caisse
 * est plein … ne la rechargez pas » for the rest of the evening, with 0 sales
 * waiting (all 88 of the evening had reached the server).
 *
 * Held here, on the shipped assets/live-link/queue-store.js in a VM:
 *   · a failed outbox read reports storageCause 'connection', not 'full';
 *   · while it lasts, the queue reopens the base once a minute (one timer at a
 *     time) and a read that works clears the error;
 *   · a write the local storage refuses stays 'full' and is not cleared by a
 *     good read;
 *   · the till banner says « rechargez » only for a lost base with nothing
 *     waiting, and keeps « stockage plein » otherwise (FR, EN, AR strings).
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const ROOT = new URL('../', import.meta.url);
const src = fs.readFileSync(new URL('assets/live-link/queue-store.js', ROOT), 'utf8');
let passed = 0;
const ok = (yes, msg, detail) => { assert.ok(yes, msg + (detail ? ' · ' + detail : '')); passed++; console.log('  ✓ ' + msg); };
const settle = async () => { for (let i = 0; i < 30; i++) await new Promise((r) => setImmediate(r)); };

let readFails = false, reconnects = 0, setItemFails = false;
const timers = [];
const O = {
  available: () => true,
  subscribe() {},
  migrateLegacy: () => Promise.resolve(),
  reconnect() { reconnects++; return Promise.resolve(true); },
  stats: () => (readFails
    ? Promise.resolve({ pending: 0, blocked: 0, held: 0, sending: 0, total: 0, storageError: true, lastStatus: 0, lastError: '', lastAttemptAt: 0, blockedEntries: [] })
    : Promise.resolve({ pending: 0, blocked: 0, held: 0, sending: 0, total: 0, storageError: false, lastStatus: 0, lastError: '', lastAttemptAt: 0, blockedEntries: [] })),
  list: () => Promise.resolve([]),
  claim: () => Promise.resolve(null),
  enqueue: () => Promise.resolve(true),
};
const store = new Map();
const window = { KiwiOffline: O, dispatchEvent() {} };
const context = {
  window, Date, Promise, JSON, Math, Object, Array, Number, String, console,
  CustomEvent: class { constructor(t, o) { this.type = t; this.detail = o && o.detail; } },
  navigator: { onLine: true },
  localStorage: {
    get length() { return store.size; },
    key: (i) => [...store.keys()][i] ?? null,
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => { if (setItemFails) { const e = new Error('QuotaExceededError'); e.name = 'QuotaExceededError'; throw e; } store.set(k, String(v)); },
    removeItem: (k) => store.delete(k),
  },
  setTimeout: (fn, ms) => { const t = { fn, ms, done: false }; timers.push(t); return t; },
  clearTimeout() {},
};
vm.runInNewContext(src, context);
const ctx = {
  merchant: () => 'fixture-burgers', on: () => true, tenantHold: () => null, serverSession: () => '',
  stableId: (m, e) => e.id, scheduleRecovery() {}, refundApprovalRefused: () => false, recoverTillProof() {},
  moneySignal() {}, pingLocal() {}, flushQueue() {},
  moneyRequest: () => Promise.resolve({ ok: true, status: 201, json: () => Promise.resolve({ ok: true }) }),
  paymentCompletion: (r) => r.json().then((j) => ({ complete: true, id: j.id })),
};
const q = window.KiwiSaleQueueStore.create(ctx);
const retries = () => timers.filter((t) => !t.done && t.ms === 60000);
const fire = async () => { const t = retries()[0]; t.done = true; t.fn(); await settle(); };

await q.migrateLegacy();
await q.refresh();
await settle();
ok(q.status().storageError === false && q.status().storageCause === '', 'a healthy till reports no storage error');
ok(retries().length === 0, 'and schedules no reconnect');

console.log('\nThe base is lost (Jon\'s Burgers, 23:00)');
readFails = true;
await q.refresh();
await settle();
let s = q.status();
ok(s.storageError === true, 'a failed outbox read is a storage error');
ok(s.storageCause === 'connection', 'whose cause is the lost base, not a full storage', s.storageCause);
ok(retries().length === 1, 'one reconnect is scheduled, a minute later', String(retries().map((t) => t.ms)));
await q.refresh(); await settle();
ok(retries().length === 1, 'more failed reads do not pile up timers');

await fire();
ok(reconnects === 1, 'the minute passes: the base is reopened');
ok(q.status().storageError === true && retries().length === 1, 'still unreadable: the error stays and the next try is set');

readFails = false;
await fire();
s = q.status();
ok(reconnects === 2, 'the next minute reopens it again');
ok(s.storageError === false && s.storageCause === '', 'a read that works clears the error on its own', JSON.stringify({ e: s.storageError, c: s.storageCause }));
ok(retries().length === 0, 'and no more reconnects are scheduled');

console.log('\nA storage that refuses to write is still « full »');
setItemFails = true;
q.enqueueCommand({ id: 'sale-full-1', merchant: 'fixture-burgers', kind: 'sale', amountCents: 5000, ts: Date.now() }, 'fixture-burgers');
await settle();
s = q.status();
ok(s.storageError === true && s.storageCause === 'full', 'a refused write says full', JSON.stringify({ e: s.storageError, c: s.storageCause }));
await q.refresh(); await settle();
ok(q.status().storageCause === 'full', 'a good read does not clear a refused write');
setItemFails = false;

console.log('\nThe till banner');
const frame = fs.readFileSync(new URL('assets/caisse/till-frame.js', ROOT), 'utf8');
const rule = frame.match(/const lost = ([^;]+);/);
ok(!!rule, 'till-frame decides between the two messages');
const lost = (qs, stuck) => vm.runInNewContext(rule[1], { q: qs, stuck });
ok(lost({ storageError: true, storageCause: 'connection', pending: 0, blocked: 0, held: 0 }, false) === true, 'lost base, nothing waiting: « rechargez »');
ok(lost({ storageError: true, storageCause: 'connection', pending: 2, blocked: 0, held: 0 }, false) === false, 'lost base with sales waiting: keeps « ne rechargez pas »');
ok(lost({ storageError: true, storageCause: 'connection', pending: 0, blocked: 1, held: 0 }, false) === false, 'a blocked sale keeps it too');
ok(lost({ storageError: true, storageCause: 'full', pending: 0, blocked: 0, held: 0 }, false) === false, 'a full storage keeps « stockage plein »');
ok(lost({ storageError: true, storageCause: 'connection', pending: 0, blocked: 0, held: 0 }, true) === false, 'a sale the queue refused keeps « stockage plein »');
ok(lost({ storageError: true }, false) === false, 'an unknown cause keeps the safe message');
ok(/lost \? 'sync\.storage_reconnect' : 'sync\.storage_error'/.test(frame), 'and the row uses sync.storage_reconnect for it');
for (const l of ['fr', 'en', 'ar']) {
  const t = fs.readFileSync(new URL(`assets/kit/strings/till.${l}.js`, ROOT), 'utf8').match(/"sync\.storage_reconnect": "([^"]+)"/);
  ok(t && t[1].length > 20 && !t[1].includes('—'), `sync.storage_reconnect exists in ${l.toUpperCase()}, no em dash`);
}
const off = fs.readFileSync(new URL('assets/offline-db.js', ROOT), 'utf8');
ok(/reconnect: function \(\) \{ return reopen\(\); \}/.test(off), 'KiwiOffline.reconnect reopens the base');

console.log(`\n✓ storage-reconnect-test · ${passed} checks`);
