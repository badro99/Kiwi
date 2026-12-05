#!/usr/bin/env node
/* Rating 22, stock#B0 et stock#B1 (assets/inventory-ledger.js).
 *  B0 · un registre local illisible (JSON cassé, tableau, nombre) n'est plus
 *       remplacé en silence par un registre vide que le mouvement suivant
 *       écrit par-dessus : la copie brute part en quarantaine
 *       (<clé>:corrupt:<empreinte>) et status() le dit. Si la quarantaine est
 *       refusée, l'original n'est pas écrasé.
 *  B1 · au-delà de 20 000 soldes initiaux fondus, aucun n'est oublié :
 *       ensureOpening ne réécrit jamais un solde déjà compté. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const SRC = fs.readFileSync(process.env.INVENTORY_LEDGER_SRC || 'assets/inventory-ledger.js', 'utf8');
const KEY = 'kiwi:inventoryLedger:v1:audit-shop';
let checks = 0;
const ok = (c, m) => { assert.ok(c, m); checks++; console.log('  ✓ ' + m); };

function load({ seed, refuse } = {}) {
  const memory = new Map(seed ? [[KEY, seed]] : []);
  const localStorage = {
    getItem: (k) => (memory.has(k) ? memory.get(k) : null),
    setItem: (k, v) => { if (refuse && refuse(k)) throw new Error('QuotaExceededError'); memory.set(k, String(v)); },
    removeItem: (k) => memory.delete(k),
  };
  const window = { localStorage, KiwiEnv: { isReal: () => true }, KiwiCloudDoc: { currentSlug: () => 'audit-shop' }, addEventListener() {} };
  window.window = window;
  const ctx = vm.createContext({ window, localStorage, navigator: { onLine: false }, crypto: globalThis.crypto,
    console, Date, Math, JSON, Map, Set, Promise, Array, setTimeout() { return 0; }, setInterval() { return 0; }, clearTimeout() {} });
  vm.runInContext(SRC, ctx, { filename: 'inventory-ledger.js' });
  return { I: window.KiwiInventory, memory };
}

console.log('inventory-ledger-recovery-test');

/* B0 · JSON tronqué (écriture coupée) avec des sorties jamais envoyées */
{
  const evidence = '{"cursor":0,"rows":[{"id":"mv-1","itemId":"flour","qty":-2,"reason":"sale"}],"queued":["mv-1"';
  const { I, memory } = load({ seed: evidence });
  ok(I.balance('flour') === 0, 'an unreadable ledger reads as empty (nothing invented)');
  const quarantined = [...memory.keys()].filter((k) => k.startsWith(KEY + ':corrupt:'));
  ok(quarantined.length === 1 && memory.get(quarantined[0]) === evidence, 'the raw document is kept in quarantine, byte for byte');
  ok(I.status().corrupt === quarantined[0] && I.status().corruptUnsaved === false, 'status() names the quarantine copy');
  I.ensureOpening('sugar', 4);
  ok(I.balance('sugar') === 4 && memory.get(quarantined[0]) === evidence, 'a later movement writes a fresh ledger and the evidence survives');
  I.balance('flour'); I.status();
  ok([...memory.keys()].filter((k) => k.startsWith(KEY + ':corrupt:')).length === 1, 'reading again does not multiply copies');
}

/* B0 · un tableau à la place du document est aussi une corruption */
{
  const { I, memory } = load({ seed: '[1,2,3]' });
  I.status();
  ok([...memory.keys()].some((k) => k.startsWith(KEY + ':corrupt:')), 'a JSON array in place of the ledger is quarantined too');
}

/* B0 · la quarantaine refusée : l'original n'est pas écrasé */
{
  const evidence = '{"rows":[{"id":"mv-9","qty":-1';
  const { I, memory } = load({ seed: evidence, refuse: (k) => k.includes(':corrupt:') });
  I.ensureOpening('salt', 3);
  ok(memory.get(KEY) === evidence, 'with quarantine refused, the corrupt original is left untouched');
  ok(I.status().corruptUnsaved === true && I.status().storageError === true, 'and the state says the movement was not stored');
}

/* B1 · plus de 20 000 soldes initiaux fondus */
{
  const opened = Array.from({ length: 20050 }, (_, i) => 'inv-open-x' + i);
  const rows = Array.from({ length: 6001 }, (_, i) => ({ id: 'r' + i, itemId: 'it' + (i % 50), qty: 1, reason: 'receipt', cursor: i + 1 }));
  const { I, memory } = load({ seed: JSON.stringify({ cursor: 6001, base: {}, rows, queued: [], opened }) });
  I.ensureOpening('fresh-item', 2);          // déclenche une écriture, donc la compaction
  const kept = JSON.parse(memory.get(KEY)).opened;
  ok(kept.includes('inv-open-x0') && kept.includes('inv-open-x20049'), 'compaction past 20 000 openings forgets none of them');
  ok(new Set(kept).size === kept.length, 'and keeps no duplicate');
}
{
  /* l'ouverture la plus ancienne, fondue puis poussée hors des 20 000 : jamais recomptée */
  const { I: first, memory } = load();
  first.ensureOpening('oldest', 7);
  const doc = JSON.parse(memory.get(KEY));
  const openId = doc.rows[0].id;
  doc.rows = doc.rows.map((r) => Object.assign(r, { cursor: 1 }));
  doc.rows = doc.rows.concat(Array.from({ length: 6001 }, (_, i) => ({ id: 'r' + i, itemId: 'x', qty: 1, reason: 'receipt', cursor: i + 2 })));
  doc.queued = []; doc.opened = Array.from({ length: 20000 }, (_, i) => 'inv-open-y' + i);
  doc.opened.unshift(openId);
  const { I, memory: m2 } = load({ seed: JSON.stringify(doc) });
  I.ensureOpening('trigger', 1);
  I.ensureOpening('oldest', 7);
  ok(I.balance('oldest') === 7, 'an opening balance folded long ago is not counted a second time: ' + I.balance('oldest'));
  ok(JSON.parse(m2.get(KEY)).opened.includes(openId), 'its id is still in the registry');
}

console.log(`✓ inventory-ledger-recovery-test · ${checks} checks`);
