#!/usr/bin/env node
/* Catalogue boutique · un catalogue illisible n'est plus recouvert en silence
 * (r22, catalogue#B0, assets/boutique-catalog.js + boutique-catalog-shelf.js).
 *
 * load() lisait un document coupé (stockage plein en pleine écriture, autre
 * version) comme « pas de catalogue » (db = null), démarrait un document vide et
 * l'écrivait par-dessus : les articles créés ou modifiés sur la caisse et pas
 * encore remontés disparaissaient sans trace. Ici, les vrais fichiers (parts,
 * rayon, noyau) dans une vm, un stockage simulé et un IndexedDB simulé, hors
 * ligne :
 *  1 · un catalogue coupé est mis de côté tel quel (<clé>:corrupt:<empreinte>)
 *      AVANT que le document vide de démarrage ne s'écrive, annoncé
 *      (kiwi:catalog-corrupt), listé et rendu par recoveryCopies() ;
 *  2 · l'article suivant s'enregistre et laisse la copie intacte ; un accusé
 *      l'efface ;
 *  3 · du JSON valide qui n'est pas un catalogue est gardé aussi ;
 *  4 · sans place pour la copie, elle reste en mémoire, l'original illisible
 *      n'est pas réécrit, l'article suivant part au secours IndexedDB et
 *      revient après un rechargement ;
 *  5 · après un rechargement, la copie gardée est encore listée ;
 *  6 · le panneau des copies à vérifier la liste, traduite, et se repeint à
 *      l'annonce.
 * Rouge sur l'ancien code : CATALOG_CORE_SRC / CATALOG_SHELF_SRC désignent
 * d'autres fichiers. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const read = (f) => fs.readFileSync(new URL('../' + f, import.meta.url), 'utf8');
const CORE = process.env.CATALOG_CORE_SRC ? fs.readFileSync(process.env.CATALOG_CORE_SRC, 'utf8') : read('assets/boutique-catalog.js');
const SHELF = process.env.CATALOG_SHELF_SRC ? fs.readFileSync(process.env.CATALOG_SHELF_SRC, 'utf8') : read('assets/boutique-catalog-shelf.js');
const helper = read('assets/request-deadline.mjs').replace('export ', '');
const PARTS = read('assets/boutique-catalog-parts.js').replaceAll("import('./request-deadline.mjs')", 'Promise.resolve({ deadlineFetch })');
const PALETTE = read('assets/color-palette.js');
let checks = 0;
const ok = (c, m, d) => { assert.ok(c, m + (d !== undefined ? ' · ' + JSON.stringify(d) : '')); checks++; console.log('  ✓ ' + m); };
const tick = () => new Promise((r) => setTimeout(r, 2));
async function settle(n = 40) { for (let i = 0; i < n; i++) await tick(); }

function idbShim() {
  const docs = new Map();
  return { docs, open() {
    const request = {};
    setTimeout(() => {
      request.result = { createObjectStore() {}, transaction() {
        const tx = {}, changes = [];
        let pending = 0;
        const finish = () => setTimeout(() => { if (pending) return; changes.forEach((fn) => fn()); tx.oncomplete?.(); }, 1);
        const op = (fn) => { const r = {}; pending++; setTimeout(() => { r.result = fn(); r.onsuccess?.(); pending--; finish(); }, 0); return r; };
        tx.objectStore = () => ({ get: (k) => op(() => structuredClone(docs.get(k))), put: (v, k) => op(() => { const copy = structuredClone(v); changes.push(() => docs.set(k, copy)); }), delete: (k) => op(() => changes.push(() => docs.delete(k))) });
        return tx;
      } };
      request.onupgradeneeded?.(); request.onsuccess?.();
    }, 0);
    return request;
  } };
}
/* A Web Storage with the parts a browser has: length and key(i) included. */
function storage(refuse = () => false) {
  const data = new Map();
  return { data, get length() { return data.size; }, key: (i) => [...data.keys()][i] ?? null,
    getItem: (k) => (data.has(k) ? data.get(k) : null),
    setItem(k, v) { if (refuse(k)) { const e = new Error('QuotaExceededError'); e.name = 'QuotaExceededError'; throw e; } data.set(k, String(v)); },
    removeItem: (k) => data.delete(k) };
}
function page({ ls, idb }) {
  const events = [];
  const el = () => ({ style: {}, classList: { add() {}, remove() {} }, appendChild() {}, setAttribute() {} });
  const w = { indexedDB: idb, localStorage: ls, console, AbortController,
    document: { addEventListener() {}, querySelector: () => null, querySelectorAll: () => [], getElementById: () => null, createElement: el, head: el(), body: el(), visibilityState: 'visible' },
    KiwiEnv: { isReal: () => true }, navigator: {}, addEventListener() {}, dispatchEvent(e) { events.push(e); return true; },
    CustomEvent: class { constructor(type, o) { this.type = type; this.detail = o && o.detail; } },
    setTimeout: (fn, ms) => setTimeout(fn, ms >= 2000 ? ms : Math.min(ms || 0, 3)), clearTimeout,
    fetch: () => Promise.reject(Error('offline')) };
  w.window = w; w.self = w;
  vm.createContext(w);
  vm.runInContext(PALETTE, w);
  vm.runInContext(helper + '\n' + PARTS, w);
  vm.runInContext(SHELF, w, { filename: 'assets/boutique-catalog-shelf.js' });
  vm.runInContext(CORE, w, { filename: 'assets/boutique-catalog.js' });
  const K = w.KiwiBoutiqueCatalog; K.use('vogue-test');
  return { K, events, w };
}
const KEY = 'kiwiBoutiqueCatalog:v1:vogue-test';
const copiesOf = (K) => (K.recoveryCopies ? K.recoveryCopies() : []);

console.log('catalog-corrupt-recovery-test');

/* 1-2 · a catalogue cut in the middle of a write */
{
  const ls = storage(), idb = idbShim();
  const a = page({ ls, idb });
  a.K.addProduct({ name: 'Plaid laine écrue', priceMAD: 450 });
  await settle();
  const good = ls.getItem(KEY);
  ok(/Plaid laine/.test(good), 'the new product is on the device before the cut');
  const cut = good.slice(0, Math.floor(good.length / 2));
  ls.setItem(KEY, cut);
  idb.docs.clear();                               /* no second copy: the device's bytes are the only evidence */
  const { K, events } = page({ ls, idb });
  await settle();
  ok(K.listProducts().length === 0, 'an unreadable catalogue shows no invented product');
  const rec = copiesOf(K);
  ok(rec.length === 1 && rec[0].doc === KEY && rec[0].kept === 'local' && rec[0].key.startsWith(KEY + ':corrupt:'), 'its raw bytes are set aside and listed', rec);
  ok(ls.getItem(rec[0].key) === cut && K.recoveryCopies(rec[0].key) === cut, 'verbatim, readable from the catalogue’s own entry');
  ok(events.some((e) => e.type === 'kiwi:catalog-corrupt' && e.detail.doc === KEY && e.detail.key === rec[0].key), 'the recovery panel is told');
  K.addProduct({ name: 'Coussin lin', priceMAD: 220 });
  await settle();
  ok(ls.getItem(rec[0].key) === cut && /Coussin lin/.test(ls.getItem(KEY)) && K.durable() === true, 'the next product lands on the device and leaves the kept copy untouched');
  K.recoveryCopies(rec[0].key, true);
  ok(copiesOf(K).length === 0 && ls.getItem(rec[0].key) === null, 'acknowledging removes it');
}

/* 3 · valid JSON that is not a catalogue */
{
  const ls = storage(), idb = idbShim();
  ls.setItem(KEY, '{"items":[{"id":"old","name":"Ancien format"}]}');
  const { K } = page({ ls, idb });
  await settle();
  ok(copiesOf(K).length === 1, 'valid JSON of the wrong shape is set aside too');
}

/* 4 · no room for the copy: the unreadable original is not overwritten */
{
  const cut = '{"v":1,"categories":[],"products":[{"id":"prod_1","name":"Nappe brodée","priceMAD":3';
  const ls = storage((k) => k.includes(':corrupt:')), idb = idbShim();
  ls.data.set(KEY, cut);
  const { K } = page({ ls, idb });
  await settle();
  const rec = copiesOf(K);
  ok(rec.length === 1 && rec[0].kept === 'memory' && K.recoveryCopies(rec[0].key) === cut, 'with no room for the copy, it is held in memory', rec);
  ok(ls.data.get(KEY) === cut, 'the blank starting document did not replace the unreadable original');
  K.addProduct({ name: 'Serviette coton', priceMAD: 90 });
  await settle();
  ok(ls.data.get(KEY) === cut, 'the next product does not overwrite it either');
  ok(idb.docs.get(KEY) && idb.docs.get(KEY).doc.products.some((p) => p.name === 'Serviette coton') && K.durable() === true, 'that product is kept in the IndexedDB backup instead, so it survives');
  const again = page({ ls, idb }); await settle();
  ok(again.K.listProducts().some((p) => p.name === 'Serviette coton') && ls.data.get(KEY) === cut && copiesOf(again.K).length === 1,
    'after a reload: the product is back from the backup, the unreadable original and its copy still there');
}

/* 5 · reload: the kept copy is still listed */
{
  const ls = storage(), idb = idbShim();
  ls.setItem(KEY, '{"v":1,"products":[{"id":"p');
  const first = page({ ls, idb }); await settle(); first.K.addProduct({ name: 'Bougie', priceMAD: 60 }); await settle();
  const { K } = page({ ls, idb }); await settle();
  const rec = copiesOf(K);
  ok(rec.length === 1 && rec[0].kept === 'local' && K.recoveryCopies(rec[0].key) === '{"v":1,"products":[{"id":"p', 'after a reload the kept copy is still listed and readable', rec);
}

/* 6 · the copies-to-review panel */
{
  const ls = storage(), idb = idbShim();
  ls.setItem(KEY, '{"v":1,"products":[{"id":"cut');
  const { K } = page({ ls, idb }); await settle();
  const listeners = {}, appended = [];
  const mk = (tag) => ({ tag, style: {}, children: [], textContent: '', append(...n) { this.children.push(...n); }, setAttribute() {}, remove() {} });
  const document = { readyState: 'complete', createElement: mk, documentElement: { lang: 'en' }, body: { append: (n) => appended.push(n) }, addEventListener() {} };
  const window = { KiwiBoutiqueCatalog: K, KiwiCaisseLang: { tr: (s) => s, get: () => 'en' }, addEventListener: (n, f) => { listeners[n] = f; } };
  vm.runInContext(read('assets/queue-recovery.js'), vm.createContext({ window, document, setTimeout, Date, Blob: class {}, URL: {}, navigator: {} }));
  const flat = (n) => [n.textContent].concat(...(n.children || []).map(flat));
  const texts = appended.flatMap(flat).join(' | ');
  ok(/Product catalogue unreadable on this device, copy kept/.test(texts), 'the recovery panel lists the kept catalogue, in the page language: ' + texts.slice(0, 90));
  ok(typeof listeners['kiwi:catalog-corrupt'] === 'function', 'and repaints when the catalogue announces a new copy');
}

console.log(`✓ catalog-corrupt-recovery-test · ${checks} checks`);
