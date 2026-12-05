/* Offline recovery drives the real catalogue in fresh browser contexts. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { createRequire } from 'node:module';
const require = createRequire(new URL('../app/package.json', import.meta.url));
const tick = () => new Promise(resolve => setTimeout(resolve, 2));
// No fake-indexeddb installed: asynchronous requests, staged writes, transaction commit.
function shim(fail = false) {
  const docs = new Map();
  return { docs, open() {
    const request = {};
    setTimeout(() => {
      request.result = { createObjectStore() {}, transaction() {
        const tx = {}, changes = [];
        let pending = 0;
        const finish = () => setTimeout(() => { if (pending) return; if (fail) { tx.onabort?.(); return; } changes.forEach(fn => fn()); tx.oncomplete?.(); }, 1);
        const op = fn => { const r = {}; pending++; setTimeout(() => { r.result = fn(); r.onsuccess?.(); pending--; finish(); }, 0); return r; };
        tx.objectStore = () => ({ get: k => op(() => structuredClone(docs.get(k))), put: (v, k) => op(() => { const copy = structuredClone(v); changes.push(() => docs.set(k, copy)); }), delete: k => op(() => changes.push(() => docs.delete(k))) });
        return tx;
      } };
      request.onupgradeneeded?.(); request.onsuccess?.();
    }, 0);
    return request;
  } };
}
let makeIDB;
try { const { IDBFactory } = require('fake-indexeddb'); makeIDB = () => new IDBFactory(); console.log('real fake-indexeddb implementation'); }
catch { makeIDB = shim; console.log('fake-indexeddb absent: asynchronous in-memory IDB shim'); }
function browser(idb, storage, venue = 'recovery-a') {
  const events = [];
  const el = () => ({ style: {}, classList: { add() {}, remove() {} }, appendChild() {}, setAttribute() {} });
  const w = { indexedDB: idb, localStorage: storage, console,
    document: { addEventListener() {}, querySelector: () => null, querySelectorAll: () => [], getElementById: () => null, createElement: el, head: el(), body: el() },
    KiwiEnv: { isReal: () => true }, navigator: {}, addEventListener() {}, dispatchEvent: e => events.push(e.detail),
    CustomEvent: class { constructor(type, o) { this.type = type; this.detail = o.detail; } },
    setTimeout: () => 0, clearTimeout() {}, fetch: () => Promise.reject(Error('offline')) };
  w.window = w; w.self = w;
  vm.createContext(w);
  for (const f of ['color-palette', 'boutique-catalog-parts', 'boutique-catalog']) vm.runInContext(fs.readFileSync(new URL(`../assets/${f}.js`, import.meta.url), 'utf8'), w);
  const K = w.KiwiBoutiqueCatalog; K.use(venue);
  return { K, events };
}
function storage() {
  const data = new Map();
  return { refusing: true, data, getItem: k => data.get(k) || null, setItem(k, v) { if (this.refusing) throw Object.assign(Error('quota'), { name: 'QuotaExceededError' }); data.set(k, String(v)); }, removeItem: k => data.delete(k) };
}
async function settle() { for (let i = 0; i < 25; i++) await tick(); }
function create(K) {
  const p = K.addProduct({ name: 'Article de récupération', priceMAD: 100 });
  const v = K.addVariant({ productId: p.id, colorId: 'noir', size: 'M', stock: 8 });
  K.generateBarcode(v.id);
  K.adjustStock(v.id, -1, 'vente');
  return { p, v };
}
const idb = makeIDB(), ls = storage();
let b = browser(idb, ls); const { p, v } = create(b.K);
assert.equal(b.K.durable(), false, 'not durable before transaction commit');
await settle();
assert.equal(b.K.durable(), true, 'durable after IDB transaction commit');
// Le second puits a pris : la surface n'entend rien (ni « non enregistré », ni « de nouveau »).
assert.deepEqual(b.events, [], 'no local-save noise when IndexedDB keeps the copy');
b = browser(idb, ls); let renders = 0; b.K.subscribe(() => renders++); await settle();
assert.equal(b.K.getProduct(p.id).product.name, p.name);
assert.equal(b.K.listVariants(p.id)[0].stock, 7);
assert.equal(b.K.listVariants(p.id)[0].barcodes[0].code, v.barcodes[0].code);
assert.ok(b.K._doc().moves.some(m => m.why === 'vente')); assert.ok(renders);
const other = browser(idb, ls, 'recovery-b'); await settle(); assert.equal(other.K.listProducts().length, 0);
ls.refusing = false; b = browser(idb, ls); await settle();
assert.equal(JSON.parse(ls.getItem(b.K._key)).variants[0].stock, 7);
const read = () => new Promise(resolve => { const r = idb.open('kiwi-catalog', 1); r.onsuccess = () => { const tx = r.result.transaction('docs', 'readonly'); const q = tx.objectStore('docs').get(b.K._key); q.onsuccess = () => resolve(q.result); }; });
assert.equal(await read(), undefined, 'fallback removed after localStorage recovery');
for (const unavailable of [undefined, { open() { throw Error('refused'); } }, shim(true)]) { const x = browser(unavailable, storage()); create(x.K); await settle(); assert.equal(x.K.durable(), false); assert.equal(x.events.length, 1, 'said once when nothing keeps the stock'); assert.equal(x.events[0].durable, false); assert.ok(x.events.every(e => e.store === 'catalog' && e.key === x.K._key)); }
// Switch while both reads and writes are still pending, including A -> B -> A.
const switchedDisk = makeIDB(), switchedLS = storage();
const switched = browser(switchedDisk, switchedLS);
const first = create(switched.K);
switched.K.use('recovery-b');
assert.equal(switched.K.listProducts().length, 0);
const second = create(switched.K);
await settle();
switched.K.use('recovery-a'); switched.K.use('recovery-b');
await settle();
assert.equal(switched.K.listProducts().length, 1);
assert.equal(switched.K._doc().variants[0].barcodes[0].code, second.v.barcodes[0].code);
switched.K.use('recovery-a'); await settle();
assert.equal(switched.K._doc().variants[0].barcodes[0].code, first.v.barcodes[0].code);
/* Another tenant never inherits the copy: the account or the pairing changed
   (transient venue ids such as « own » are reused), so the copy is ignored and
   erased; and the tenant purge drops the whole database. */
{
  const disk = makeIDB(), local = storage();
  local.data.set('kiwiAccountKey', 'first@example.com');
  const a = browser(disk, local, 'own'); create(a.K); await settle();
  assert.equal(a.K.durable(), true);
  local.data.set('kiwiAccountKey', 'second@example.com');
  const bTenant = browser(disk, local, 'own'); await settle();
  assert.equal(bTenant.K.listProducts().length, 0, 'another account never sees the previous tenant copy');
  const gone = await new Promise(resolve => { const r = disk.open('kiwi-catalog', 1); r.onsuccess = () => { const tx = r.result.transaction('docs', 'readonly'); const q = tx.objectStore('docs').get(bTenant.K._key); q.onsuccess = () => resolve(q.result); }; });
  assert.equal(gone, undefined, 'the foreign copy is erased');
  local.data.set('kiwiAccountKey', 'first@example.com');
  local.data.set('kiwiPairedVenue', JSON.stringify({ merchant: 'store-1' }));
  const c = browser(disk, local, 'own'); create(c.K); await settle();
  local.data.set('kiwiPairedVenue', JSON.stringify({ merchant: 'store-2' }));
  const d = browser(disk, local, 'own'); await settle();
  assert.equal(d.K.listProducts().length, 0, 'a till paired to another store never sees the copy');
  const deleted = [];
  const pw = { localStorage: { length: 0, key: () => null, removeItem() {}, getItem: () => null }, indexedDB: { deleteDatabase: n => deleted.push(n) } };
  pw.window = pw; vm.createContext(pw);
  vm.runInContext(fs.readFileSync(new URL('../assets/tenant-purge.js', import.meta.url), 'utf8'), pw);
  pw.KiwiTenantPurge.purge();
  // r21 hotelstaff#B1: the economat outbox is parked, not deleted (rows are account-tagged and replay only under their account).
  assert.deepEqual(deleted, ['kiwi-catalog', 'kiwi-clients-outbox-vault', 'kiwiSalesLedger', 'kiwi-pressing-spill'], 'the tenant purge deletes the catalogue fallback, the client outbox vault, the sales ledger copy and the pressing reserve (customer names and phones), and keeps the parked economat outbox');
}
let fc; try { fc = require('fast-check'); } catch {}
if (fc) await fc.assert(fc.asyncProperty(fc.array(fc.record({ kind: fc.constantFrom('create', 'sell', 'receive'), refuse: fc.boolean() }), { minLength: 1, maxLength: 25 }), async ops => {
  const disk = makeIDB(), local = storage(); let x = browser(disk, local); const ids = [];
  await settle();
  for (const op of ops) {
    local.refusing = op.refuse;
    if (op.kind === 'create' || !ids.length) ids.push(create(x.K).v.id);
    else x.K.adjustStock(ids.at(-1), op.kind === 'sell' ? -1 : 2, op.kind === 'sell' ? 'vente' : 'reception');
    await settle();
  }
  const stocks = JSON.stringify(x.K._doc().variants.map(v => [v.id, v.stock]));
  x = browser(disk, local); await settle();
  assert.equal(JSON.stringify(x.K._doc().variants.map(v => [v.id, v.stock])), stocks);
}), { numRuns: 40, seed: 20261023 });
console.log('✓ catalog-durable-recovery-test: recovery, migration, isolation, degraded storage and random histories');
