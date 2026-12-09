#!/usr/bin/env node
/* Pasta Corner, 9 déc. 2026 · stockage du navigateur plein, reçu non imprimé.
 * assets/printer/storage-relief.js retire la copie LOCALE du grand livre des
 * ventes du tableau de bord (kiwiSales:*, kiwiRefunds:*) seulement quand
 * IndexedDB détient exactement le même texte. Le vrai module tourne ici contre
 * un faux IndexedDB : on vérifie ce qui part, et surtout ce qui reste. */
import fs from 'fs';
import path from 'path';
import vm from 'vm';
import { fileURLToPath } from 'url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SRC = fs.readFileSync(path.join(ROOT, 'assets/printer/storage-relief.js'), 'utf8');
let passed = 0; const fail = [];
const ok = (c, m) => { if (c) passed++; else { fail.push(m); console.error('  ✗ ' + m); } };

function storage(entries) {
  const m = new Map(entries);
  return {
    m,
    get length() { return m.size; },
    key: (i) => [...m.keys()][i] ?? null,
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => m.set(k, String(v)),
    removeItem: (k) => m.delete(k),
  };
}
/* Un IndexedDB réduit à ce que le module utilise : open, get dans « ledgers ». */
function fakeIdb(rows, opts = {}) {
  const opened = [];
  return {
    opened,
    open(name, version) {
      opened.push([name, version]);
      const req = {};
      setTimeout(() => {
        if (opts.error) { req.onerror && req.onerror(); return; }
        const db = {
          closed: false,
          transaction(store, mode) {
            if (store !== 'ledgers' || mode !== 'readonly') throw new Error('bad tx ' + store + ' ' + mode);
            return { objectStore: () => ({ get(k) { const r = {}; setTimeout(() => { r.result = rows[k]; r.onsuccess && r.onsuccess(); }, 0); return r; } }) };
          },
          close() { this.closed = true; },
        };
        req.result = db;
        req.onsuccess && req.onsuccess();
      }, 0);
      return req;
    },
  };
}
function load(ls, idb) {
  const events = [], listeners = {};
  const ctx = {
    localStorage: ls, indexedDB: idb, Promise, Date, JSON, Math, Object, Array, String, Number, RegExp, setTimeout,
    CustomEvent: class { constructor(type, init) { this.type = type; this.detail = init && init.detail; } },
  };
  ctx.window = ctx;
  ctx.addEventListener = (t, fn) => { (listeners[t] = listeners[t] || []).push(fn); };
  ctx.dispatchEvent = (e) => { events.push(e); (listeners[e.type] || []).forEach((fn) => fn(e)); return true; };
  vm.createContext(ctx);
  vm.runInContext(SRC, ctx, { filename: 'storage-relief.js' });
  return { api: ctx.KiwiStorageRelief, events, ctx, listeners };
}

console.log('■ Stockage plein · la copie locale du grand livre part, rien d\'autre');

{
  const ledger = JSON.stringify(Array.from({ length: 50 }, (_, i) => ({ id: 's' + i, amount: i })));
  const ls = storage([
    ['kiwiSales:own@pasta-corner', ledger],
    ['kiwiRefunds:own@pasta-corner', '[{"id":"r1"}]'],
    ['kiwiSales:v-old@pasta-corner', '[{"id":"local-only"}]'],
    ['kiwiLiveOutboxV1', '[{"id":"unsent-sale"}]'],
    ['kiwi:dayreports:v1:pasta-corner', '{"days":{}}'],
    ['kiwiKitchenPrintQueueV1:pasta-corner', '[]'],
  ]);
  const idb = fakeIdb({
    'kiwiSales:own@pasta-corner': ledger,
    'kiwiRefunds:own@pasta-corner': '[{"id":"r1"}]',
    'kiwiSales:v-old@pasta-corner': '[{"id":"different"}]',
  });
  const { api, events, ctx } = load(ls, idb);
  ok(!!api, 'le module s\'installe');
  ok(idb.opened.length === 0, 'un stockage loin d\'être plein ne déclenche rien au chargement');
  ctx.dispatchEvent(new ctx.CustomEvent('kiwi:kitchen-print-storage-full', { detail: { where: 'queue' } }));
  await new Promise((r) => setTimeout(r, 30));
  ok(idb.opened.length === 1 && idb.opened[0][0] === 'kiwiSalesLedger', 'la file d\'impression pleine lance le ménage, sur la base du grand livre');
  ok(!ls.m.has('kiwiSales:own@pasta-corner'), 'la copie locale identique à IndexedDB est retirée');
  ok(!ls.m.has('kiwiRefunds:own@pasta-corner'), 'les remboursements aussi, à la même condition');
  ok(ls.m.get('kiwiSales:v-old@pasta-corner') === '[{"id":"local-only"}]', 'une copie qui DIFFÈRE de IndexedDB reste intacte');
  ok(ls.m.has('kiwiLiveOutboxV1'), 'la file des ventes à envoyer n\'est jamais touchée');
  ok(ls.m.has('kiwi:dayreports:v1:pasta-corner'), 'ni les documents du commerce');
  ok(ls.m.has('kiwiKitchenPrintQueueV1:pasta-corner'), 'ni la file d\'impression');
  const relieved = events.find((e) => e.type === 'kiwi:storage-relieved');
  ok(relieved && relieved.detail.keys.length === 2 && relieved.detail.freed > ledger.length, 'le ménage se dit, avec ce qu\'il a libéré');
  const again = await api.relieve('again');
  ok(again.skipped === 'cooldown', 'pas plus d\'un ménage par minute');
}

{
  // IndexedDB sans la clé : rien ne part.
  const ls = storage([['kiwiSales:own@x', '[1,2,3]']]);
  const { api } = load(ls, fakeIdb({}));
  const r = await api.relieve('test');
  ok(r.freed === 0 && ls.m.has('kiwiSales:own@x'), 'sans copie dans IndexedDB, la copie locale est la seule : elle reste');
}

{
  // IndexedDB en panne : rien ne part, rien ne casse.
  const ls = storage([['kiwiSales:own@x', '[1]']]);
  const { api } = load(ls, fakeIdb({}, { error: true }));
  const r = await api.relieve('test');
  ok(r.freed === 0 && ls.m.has('kiwiSales:own@x'), 'IndexedDB indisponible : on ne retire rien');
}

{
  // Presque plein au chargement : le ménage part tout seul.
  const big = 'x'.repeat(4600000);
  const ls = storage([['kiwiSales:own@y', big]]);
  const idb = fakeIdb({ 'kiwiSales:own@y': big });
  load(ls, idb);
  await new Promise((r) => setTimeout(r, 30));
  ok(!ls.m.has('kiwiSales:own@y'), 'un stockage presque plein au chargement se libère avant le service');
}

{
  // Pasta Corner, 9 déc. au soir : la vraie cause était l'historique du stock (37 %)
  // et le registre des appairages (15 %). Le vrai inventory-ledger.js tourne ici.
  const rows = [];
  for (let i = 0; i < 3000; i++) rows.push({ id: 'r' + i, itemId: 'it' + (i % 7), variantId: '', locationId: 'principal', qty: (i % 3) - 1, reason: i < 7 ? 'opening' : 'sale', cursor: i + 1, ts: i });
  for (let i = 0; i < 5; i++) rows.push({ id: 'unsent' + i, itemId: 'it1', variantId: '', locationId: 'principal', qty: -1, reason: 'sale', cursor: 0, ts: 9000 + i });
  const doc = { cursor: 3000, base: { 'it0||principal': 10 }, rows, queued: [{ id: 'unsent0' }, { id: 'unsent1' }], unitId: '', locationId: '', economatLocationId: '', opened: [], synced: 1 };
  const total = (d) => {
    const t = {};
    Object.entries(d.base).forEach(([k, v]) => { const it = k.split('|')[0]; t[it] = (t[it] || 0) + v; });
    d.rows.forEach((r) => { t[r.itemId] = (t[r.itemId] || 0) + r.qty; });
    return JSON.stringify(Object.entries(t).sort());
  };
  const now = Date.now();
  const pairings = { kiwiPairings: {} };
  for (let i = 0; i < 400; i++) pairings.kiwiPairings['old' + i] = { merchant: 'pasta-corner', status: 'connected', connectedAt: now - 1e9 + i, createdAt: now - 2e9, name: 'Pasta Corner', location: 'Rabat' };
  pairings.kiwiPairings.latest = { merchant: 'pasta-corner', status: 'connected', connectedAt: now - 1000, name: 'Pasta Corner' };
  pairings.kiwiPairings.other = { merchant: 'amira-cafe', status: 'connected', connectedAt: now - 5000, name: 'Amira' };
  pairings.kiwiPairings.pending = { merchant: 'amira-cafe', status: 'pending', exp: now + 60000 };
  pairings.kiwiPairings.expired = { merchant: 'amira-cafe', status: 'pending', exp: now - 60000 };
  const ls = storage([
    ['kiwiPairedVenue', JSON.stringify({ merchant: 'pasta-corner' })],
    ['kiwi:inventoryLedger:v1:pasta-corner', JSON.stringify(doc)],
    ['kiwiPairings', JSON.stringify(pairings.kiwiPairings)],
  ]);
  const { api, ctx } = load(ls, fakeIdb({}));
  Object.assign(ctx, { navigator: { onLine: false }, crypto: globalThis.crypto, setInterval: () => 0, clearInterval() {}, clearTimeout() {}, fetch: () => Promise.reject(new Error('offline')), document: { addEventListener() {}, visibilityState: 'visible' } });
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'assets/inventory-ledger.js'), 'utf8'), ctx, { filename: 'inventory-ledger.js' });
  ok(typeof ctx.KiwiInventory.relieveStorage === 'function', 'le registre du stock expose relieveStorage');
  const before = ls.m.get('kiwi:inventoryLedger:v1:pasta-corner').length + ls.m.get('kiwiPairings').length;
  const r = await api.relieve('print-queue');
  const after = JSON.parse(ls.m.get('kiwi:inventoryLedger:v1:pasta-corner'));
  ok(after.rows.length <= 1005 && after.rows.length >= 1000, 'l\'historique acquitté du stock revient à 1 000 lignes (' + after.rows.length + ')');
  ok([0, 1, 2, 3, 4].every((i) => after.rows.some((x) => x.id === 'unsent' + i)), 'aucune ligne que le serveur n\'a pas reçue ne part');
  ok(after.queued.length === 2, 'la file vers le serveur reste entière');
  ok(total(after) === total(doc), 'le stock de chaque article reste le même (fondu dans le solde)');
  const pr = JSON.parse(ls.m.get('kiwiPairings'));
  ok(pr.latest && pr.other && pr.pending, 'les appairages gardent la dernière liaison de chaque commerce et le code en attente valide');
  ok(!pr.old0 && !pr.old399 && !pr.expired, 'les vieilles liaisons et le code expiré partent');
  const freed = before - ls.m.get('kiwi:inventoryLedger:v1:pasta-corner').length - ls.m.get('kiwiPairings').length;
  ok(r.freed > 0 && r.freed >= freed * 0.9, 'le ménage dit ce qu\'il a libéré (' + r.freed + ' caractères)');
}

{
  const queue = fs.readFileSync(path.join(ROOT, 'assets/kitchen-print-queue.js'), 'utf8');
  const sw = fs.readFileSync(path.join(ROOT, 'kiwi-sw.js'), 'utf8');
  const a = queue.match(/storage-relief\.js\?v=(\d+)/), b = sw.match(/storage-relief\.js\?v=(\d+)/);
  ok(a && b && a[1] === b[1], 'la file charge storage-relief.js sur l\'estampille du service worker (bump-stamp ne voit pas cette chaîne)');
}

if (fail.length) { console.error(`✗ storage-relief : ${fail.length} échec(s) sur ${passed + fail.length}`); process.exit(1); }
console.log(`  ✓ storage-relief : ${passed} contrôles`);
