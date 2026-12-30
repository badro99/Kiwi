#!/usr/bin/env node
/* Une passe sur le stock (assets/inventory-ledger.js, KiwiInventory.pass) : tout un rayon lu d'affilée.
 *
 * Sur un appareil neuf, chaque article demandait son solde initial un par un. Chaque écriture était annoncée,
 * l'annonce relançait le rendu et le rendu écrivait le suivant, l'un dans l'autre : 200 articles, 8 s d'écran figé
 * au tableau de bord, et une caisse qui n'ouvrait plus avec 300. Tenu ici, sur le vrai registre :
 *   - les soldes d'une passe s'écrivent en une fois et s'annoncent une fois, même si l'annonce relit tout le rayon ;
 *   - les lignes, la file et les soldes sont les mêmes qu'un par un, et comptent dès l'intérieur de la passe ;
 *   - ce qu'un autre onglet a écrit pendant la passe est gardé ;
 *   - un stockage plein ne tourne pas en rond, et le solde est repris quand la place revient. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const SRC = fs.readFileSync(new URL('../assets/inventory-ledger.js', import.meta.url), 'utf8'), KEY = 'kiwi:inventoryLedger:v1:shop';
function device() {
  const store = new Map([[KEY, JSON.stringify({ rows: [], synced: 1 })]]), n = { get: 0, set: 0 }, W = { full: false };
  const window = { localStorage: { getItem(k) { if (k === KEY) n.get++; return store.get(k) ?? null; }, setItem(k, v) { if (W.full) throw Error('quota'); if (k === KEY) n.set++; store.set(k, String(v)); } },
    KiwiEnv: { isReal: () => true }, KiwiCloudDoc: { currentSlug: () => 'shop' }, addEventListener() {}, setTimeout() {}, setInterval() {} };
  window.window = window; vm.runInContext(SRC, vm.createContext(window));
  return Object.assign(W, { L: window.KiwiInventory, n, store, saved: () => JSON.parse(store.get(KEY)) });
}
const SHELF = Array.from({ length: 300 }, (_, i) => ({ id: 'it' + i, qty: (i * 7) % 40 + .5 }));
/* le rendu : le stock de chaque article, comme l'accueil, la page Stock et la caisse le demandent */
const draw = (L) => SHELF.map((x) => { L.ensureOpening(x.id, x.qty, { unitCost: 3, occurredTs: 5 }); return L.balance(x.id, { locationId: L.locationId() }); });
let ok = 0; const test = (name, fn) => { fn(); ok++; console.log('  ✓ ' + name); };

test('300 soldes : une écriture, une annonce, même quand l\'annonce relit tout le rayon', () => {
  const d = device(); let told = 0; d.L.subscribe(() => { told++; d.L.pass(() => draw(d.L)); }); d.n.get = 0;
  const seen = d.L.pass(() => draw(d.L));
  assert.equal(d.n.set, 1); assert.equal(told, 1); assert.ok(d.n.get < 12, `le registre est relu ${d.n.get} fois`);
  assert.deepEqual([...seen], SHELF.map((x) => x.qty)); assert.equal(d.saved().rows.length, 300); assert.equal(d.L.pending(), 300);
});
test('mêmes lignes, même file et mêmes soldes qu\'un par un', () => {
  const a = device(), b = device(); draw(a.L); b.L.pass(() => draw(b.L));
  assert.deepEqual(b.saved(), a.saved()); assert.deepEqual({ ...b.L.snapshot() }, { ...a.L.snapshot() });
});
test('une seconde passe n\'écrit rien, un solde déjà fondu n\'est pas réécrit', () => {
  const d = device(); d.L.pass(() => draw(d.L)); d.L.pass(() => draw(d.L)); assert.equal(d.n.set, 1);
  const doc = d.saved(); doc.opened = doc.rows.map((r) => r.id); doc.base = Object.fromEntries(doc.rows.map((r) => [`${r.itemId}||principal`, r.qty])); doc.rows = []; doc.queued = []; d.store.set(KEY, JSON.stringify(doc));
  assert.deepEqual([...d.L.pass(() => draw(d.L))], SHELF.map((x) => x.qty)); assert.equal(d.n.set, 1);
});
test('un mouvement écrit au milieu d\'une passe compte tout de suite et reste', () => {
  const d = device();
  const left = d.L.pass(() => { draw(d.L); d.L.add({ id: 'sale-1', itemId: 'it3', qty: -2, reason: 'sale' }); return d.L.balance('it3'); });
  assert.equal(left, SHELF[3].qty - 2); assert.equal(d.L.balance('it3'), SHELF[3].qty - 2); assert.equal(d.saved().rows.length, 301);
});
test('ce qu\'un autre onglet écrit pendant la passe est gardé', () => {
  const d = device();
  d.L.pass(() => { draw(d.L); const doc = JSON.parse(d.store.get(KEY)); doc.rows = [{ id: 'other-tab', itemId: 'it1', qty: -1, reason: 'sale', occurredTs: 9 }]; doc.queued = ['other-tab']; d.store.set(KEY, JSON.stringify(doc)); });
  const S = d.saved(); assert.equal(S.rows.length, 301); assert.ok(S.queued.includes('other-tab')); assert.equal(d.L.balance('it1'), SHELF[1].qty - 1);
});
test('stockage plein : pas de ronde sans fin, et le solde est repris quand la place revient', () => {
  const d = device(); let told = 0; d.L.subscribe(() => { if (++told > 5) throw Error('ronde'); d.L.pass(() => draw(d.L)); });
  d.full = true; assert.deepEqual([...d.L.pass(() => draw(d.L))], SHELF.map((x) => x.qty)); assert.equal(told, 1); assert.equal(d.saved().rows.length, 0);
  d.full = false; d.L.pass(() => draw(d.L)); assert.equal(d.saved().rows.length, 300);
});
test('l\'historique d\'un article est le même dans une passe et hors d\'elle, et suit ce qu\'on y ajoute', () => {
  const d = device(); d.L.pass(() => draw(d.L)); d.L.addMany(Array.from({ length: 900 }, (_, i) => ({ id: 'm' + i, itemId: 'it' + i % 300, qty: -1, reason: 'sale', occurredTs: 10 + i, locationId: i % 5 ? '' : 'reserve' })));
  const all = (o) => JSON.stringify(SHELF.map((x) => d.L.history(x.id, o)));
  for (const o of [undefined, { locationId: 'reserve' }, { locationId: d.L.locationId() }]) { const out = all(o); assert.equal(d.L.pass(() => all(o)), out); assert.ok(JSON.parse(out)[0].length); }
  const n = d.L.pass(() => { const was = d.L.history('it4').length; d.L.add({ id: 'now', itemId: 'it4', qty: 3, reason: 'manual', occurredTs: 99 }); return [was, d.L.history('it4').length]; });
  assert.deepEqual([...n], [4, 5]); assert.equal(d.L.pass(() => d.L.history('nobody')).length, 0); assert.equal(d.L.pass(() => d.L.history('')).length, 1201);
});
test('une erreur dans la passe laisse le registre en état', () => {
  const d = device(); assert.throws(() => d.L.pass(() => { draw(d.L); throw Error('dessin'); }), /dessin/);
  assert.equal(d.saved().rows.length, 300); d.L.add({ id: 'after', itemId: 'it0', qty: 1, reason: 'manual' }); assert.equal(d.saved().rows.length, 301);
});
console.log(`\ninventory-pass: ${ok} passed`);
