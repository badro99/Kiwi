#!/usr/bin/env node
/* Une fiche technique qui atteint la caisse après la vente : le plat sort quand même ses ingrédients,
 * une seule fois, et jamais pour une vente d'avant la fiche ni pour une vente annulée (28 déc. 2026).
 * Le vrai registre et le vrai moteur ; le document des coûts est celui de l'épreuve.   node tools/late-recipe-test.mjs */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const src = (f) => fs.readFileSync(new URL('../assets/' + f, import.meta.url), 'utf8');
const NOW = 1_800_000_000_000, MIN = 60000;

function till({ type = 'restaurant', packaging = null } = {}) {
  const memory = new Map(), timers = [], subs = [];
  const localStorage = { getItem: (k) => memory.get(k) ?? null, setItem: (k, v) => memory.set(k, String(v)), removeItem: (k) => memory.delete(k) };
  const costs = { ingredients: [{ id: 'stock:riz', useCost: 0.01 }, { id: 'stock:poulet', useCost: 0.05 }], recipes: {} };
  const window = { KiwiEnv: { isReal: () => true }, KiwiCloudDoc: { currentSlug: () => 'cafe' }, addEventListener() {}, KiwiCost: { doc: () => costs, onShelf: () => type === 'boutique', subscribe: (fn) => subs.push(fn), ...(packaging ? { packaging } : {}) } };
  const context = vm.createContext({ window, localStorage, navigator: { onLine: false }, console, fetch: async () => ({ ok: true, json: async () => ({}) }),
    Date: class extends Date { static now() { return NOW; } }, setTimeout: (fn) => { timers.push(fn); return timers.length; }, setInterval() {} });
  vm.runInContext(src('inventory-ledger.js'), context);
  const I = window.KiwiInventory;
  I.add({ id: 'o1', itemId: 'riz', qty: 5000, unitCost: 0.01, reason: 'opening', occurredTs: 1000 });
  I.add({ id: 'o2', itemId: 'poulet', qty: 5000, unitCost: 0.05, reason: 'opening', occurredTs: 1000 });
  vm.runInContext(src('inventory-consumption.js'), context);
  timers.splice(0).forEach((fn) => fn());
  return { I, C: window.KiwiInventoryConsumption, costs, memory,
    out: (id) => I.history(id).filter((r) => r.reason === 'sale').reduce((n, r) => n - r.qty, 0),
    waiting: () => JSON.parse(memory.get('kiwi:stockLate:v1:cafe') || '[]'),
    recipe(id, qty, since) { costs.recipes[id] = { status: 'complete', yield: 1, at: NOW, since, lines: [{ ing: 'stock:poulet', qty, stockQty: qty }] }; },
    arrives() { subs.forEach((fn) => fn()); const run = timers.splice(0); run.forEach((fn) => fn()); } };
}
const sale = (o) => ({ id: 'v1', ref: '#12', ts: NOW - 2 * MIN, lines: [{ itemId: 'tajine', name: 'Tajine', qty: 2 }], ...o });
let n = 0; const ok = (what, fn) => { fn(); n++; console.log('  ✓ ' + what); };

ok('vendu avant que la caisse connaisse la fiche : le poulet sort quand la fiche arrive', () => {
  const t = till(); t.C.record(sale()); assert.equal(t.out('poulet'), 0);
  t.recipe('tajine', 250, NOW - 3 * MIN); t.arrives();
  assert.equal(t.out('poulet'), 500); assert.deepEqual(t.waiting(), []);
});
ok('la fiche relue, la vente rejouée : rien ne sort deux fois', () => {
  const t = till(); t.C.record(sale()); t.recipe('tajine', 250, NOW - 3 * MIN); t.arrives(); t.arrives(); t.C.record(sale()); t.arrives();
  assert.equal(t.out('poulet'), 500);
});
ok('vendu bien avant la fiche : rien à sortir, et la caisse n’y revient plus', () => {
  const t = till(); t.C.record(sale({ ts: NOW - 60 * MIN })); t.recipe('tajine', 250, NOW - 3 * MIN); t.arrives();
  assert.equal(t.out('poulet'), 0); assert.deepEqual(t.waiting(), []);
});
ok('une fiche corrigée depuis garde sa date de naissance', () => {
  const t = till(); t.C.record(sale({ ts: NOW - 10 * MIN })); t.recipe('tajine', 300, NOW - 20 * MIN); t.arrives();
  assert.equal(t.out('poulet'), 600);
});
ok('vente annulée entre-temps : la fiche n’y change rien', () => {
  const t = till(); t.C.record(sale()); t.C.reverse('#12', '', ['v1']); t.recipe('tajine', 250, NOW - 3 * MIN); t.arrives();
  assert.equal(t.out('poulet'), 0);
});
ok('annulée après coup : ce qui est sorti revient', () => {
  const t = till(); t.C.record(sale()); t.recipe('tajine', 250, NOW - 3 * MIN); t.arrives(); t.C.reverse('#12', '', ['v1']);
  assert.equal(t.I.history('poulet').reduce((s, r) => s + r.qty, 0), 5000);
});
ok('seule la ligne sans fiche est reprise, sans rejouer l’autre plat ni l’emballage', () => {
  let packs = 0; const t = till({ packaging: { rules: () => ({ on: true, art: { riz: { c: 1 } } }), forSale: () => { packs++; return { order: [{ a: 'riz', q: 1 }], items: [] }; } } });
  t.recipe('poulet-roti', 100, NOW - 60 * MIN);
  t.C.record(sale({ lines: [{ itemId: 'poulet-roti', name: 'Poulet', qty: 1 }, { itemId: 'tajine', name: 'Tajine', qty: 2 }] }));
  assert.equal(t.out('poulet'), 100); const before = packs;
  t.recipe('tajine', 250, NOW - 3 * MIN); t.arrives();
  assert.equal(t.out('poulet'), 600); assert.equal(t.out('riz'), 1); assert.equal(packs, before);
});
ok('la fiche n’est toujours pas là : la ligne attend', () => { const t = till(); t.C.record(sale()); t.arrives(); assert.equal(t.waiting().length, 1); });
ok('une boutique ne garde rien : elle n’a pas de fiches', () => { const t = till({ type: 'boutique' }); t.C.record(sale()); assert.deepEqual(t.waiting(), []); });
ok('la liste reste courte, quoi qu’on vende sans fiche', () => {
  const t = till(); for (let i = 0; i < 260; i++) t.C.record(sale({ id: 'v' + i, ref: '#' + i }));
  assert.equal(t.waiting().length, 200); assert.equal(t.waiting().at(-1).k, 'v259');
});
console.log(`late-recipe: ${n} controls green`);
