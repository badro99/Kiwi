#!/usr/bin/env node
/* « Corriger le paiement » côté appareils (30 nov. 2026).
 *
 * La route (tools/sale-method-test.mjs) change le mode au serveur. Ce fichier
 * tient les trois copies locales qui doivent suivre, sinon le tiroir et le Z
 * annoncent un écart qui n'existe pas :
 *   · le journal de la caisse boutique (assets/pos-boutique/method-fix.js) ;
 *   · le journal partagé des autres caisses (assets/pos-sale.js › setMethod) ;
 *   · le magasin du tableau de bord (assets/venues/helpers.js › annotatedEntry,
 *     nourri par live-link). */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = process.env.KIWI_ROOT || path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let checks = 0;
const check = (yes, msg) => { assert.ok(yes, msg); checks++; console.log('  ✓ ' + msg); };

/* 1 · La caisse boutique */
{
  const { applySaleMethods } = await import(pathToFileURL(path.join(ROOT, 'assets/pos-boutique/method-fix.js')).href);
  const now = Date.now();
  const sales = () => [
    { id: '2089', serverId: 'sale-ref-a', at: new Date(now - 60000), methods: 'carte', parts: [{ m: 'carte', amount: 230 }], total: 230 },
    { id: '2090', at: new Date(now - 50000), methods: 'espèces', parts: [{ m: 'espèces', amount: 240 }], total: 240 },
    { id: '2091', serverId: 'sale-ref-c', at: new Date(now - 40000), methods: 'espèces + carte', parts: [{ m: 'espèces', amount: 100 }, { m: 'carte', amount: 200 }], total: 300 },
    { id: '2092', serverId: 'sale-ref-d', at: new Date(now - 30000), methods: 'livraison', parts: [{ m: 'livraison', amount: 150 }], total: 150 },
    { id: '2093', serverId: 'sale-ref-e', at: new Date(now - 20000), methods: 'carte', parts: [{ m: 'carte', amount: 90 }], total: 90, voided: true },
    { id: '1990', at: new Date(now - 4 * 86400000), methods: 'carte', parts: [{ m: 'carte', amount: 50 }], total: 50 },
  ];
  let S = sales();
  check(applySaleMethods(S, [{ id: 'sale-ref-a', ref: '2089', ts: now - 60000, method: 'cash' }]) === 1 && S[0].methods === 'espèces' && S[0].parts[0].m === 'espèces' && S[0].parts[0].amount === 230,
    'ticket 2089 corrected to cash: the till journal now says espèces in its method and its one part, same amount');
  check(applySaleMethods(S, [{ id: 'sale-ref-a', ref: '2089', ts: now - 60000, method: 'cash' }]) === 0, 'a second announcement changes nothing');
  S = sales();
  check(applySaleMethods(S, [{ id: 'sale-ref-OTHER', ref: '2089', method: 'cash' }]) === 0 && S[0].methods === 'carte', 'a sale that knows its server id is matched by that id, never by its number alone');
  check(applySaleMethods(S, [{ id: 'x', ref: '2090', ts: now - 50000, method: 'transfer' }]) === 1 && S[1].methods === 'virement', 'a sale without a server id is matched by its ticket number on the same day');
  check(applySaleMethods(S, [{ id: 'y', ref: '1990', ts: now, method: 'cash' }]) === 0 && S[5].methods === 'carte', 'but never a ticket with the same number from another day');
  check(applySaleMethods(S, [{ id: 'sale-ref-c', ref: '2091', method: 'cash' }]) === 0 && S[2].parts[1].m === 'carte', 'a split payment never moves');
  check(applySaleMethods(S, [{ id: 'sale-ref-d', ref: '2092', method: 'cash' }]) === 0 && S[3].methods === 'livraison', 'a delivery never moves');
  check(applySaleMethods(S, [{ id: 'sale-ref-e', ref: '2093', method: 'cash' }]) === 0 && S[4].methods === 'carte', 'a cancelled sale never moves');
  check(applySaleMethods(S, [{ id: 'sale-ref-a', ref: '2089', method: 'cheque' }, { id: 'sale-ref-a', method: 'cash', voided: true }]) === 0 && S[0].methods === 'carte',
    'a server method outside cash, card and transfer, or a voided row, changes nothing');
  const derived = sales(); delete derived[0].serverId; derived[0].syncId = 'sync-1';
  globalThis.window = { KiwiLive: { saleIdFor: (s, m) => (m === 'mabs' && s.id === 'sync-1' ? 'sale-ref-a' : '') } };
  check(applySaleMethods(derived, [{ id: 'sale-ref-a', ref: '2089', method: 'cash' }], 'mabs') === 1 && derived[0].methods === 'espèces',
    'a till sale known only by its sync id is matched through the same server id the Z uses');
  delete globalThis.window;
}

/* 2 · Le journal partagé des caisses */
{
  const src = fs.readFileSync(path.join(ROOT, 'assets/pos-sale.js'), 'utf8');
  const memory = new Map();
  const localStorage = { getItem: (k) => (memory.has(k) ? memory.get(k) : null), setItem: (k, v) => memory.set(k, String(v)), removeItem: (k) => memory.delete(k) };
  const window = { localStorage, addEventListener() {}, dispatchEvent() {}, location: { search: '', hostname: 'kiwi.test' }, KiwiEnv: { isReal: () => true } };
  const document = { addEventListener() {}, querySelector: () => null, getElementById: () => null, readyState: 'complete' };
  vm.runInNewContext(src, { window, document, localStorage, setTimeout() {}, clearTimeout() {}, setInterval() {}, console, CustomEvent: function () {}, navigator: { onLine: true }, location: window.location, fetch: () => Promise.reject(new Error('offline')) });
  const K = window.KiwiPosSale;
  check(K && typeof K.setMethod === 'function', 'KiwiPosSale exposes setMethod');
  const now = Date.now();
  const rows = [
    { saleId: 'sale-ref-a', ref: '77', ts: now, total: 230, method: 'card', raw: 'carte', parts: [{ method: 'card', amount: 230 }] },
    { saleId: 'sale-ref-b', ref: '78', ts: now, total: 300, method: 'split', parts: [{ method: 'cash', amount: 100 }, { method: 'card', amount: 200 }] },
    { saleId: 'sale-ref-c', ref: '79', ts: now, total: 80, method: 'credit' },
  ];
  /* La clé du journal est celle du module : on l'écrit par le module lui-même. */
  window.KiwiPlatform = { pairedMerchant: () => 'boutique-banc' };
  rows.forEach((r) => { r.m = 'boutique-banc'; });
  const storeKey = (src.match(/var PREFIX = '([^']+)'/) || [])[1] + 'boutique';
  if (storeKey) {
    memory.set(storeKey, JSON.stringify(rows));
    check(K.setMethod('boutique', 'sale-ref-a', '77', 'cash') === 1, 'the journal entry of the corrected sale moves');
    const after = JSON.parse(memory.get(storeKey));
    check(after[0].method === 'cash' && after[0].parts[0].method === 'cash' && after[0].parts[0].amount === 230, 'its method and its one part now say cash, same amount');
    check(K.setMethod('boutique', 'sale-ref-b', '78', 'cash') === 0 && K.setMethod('boutique', 'sale-ref-c', '79', 'cash') === 0, 'a split payment and a customer credit never move');
    check(K.setMethod('boutique', 'sale-ref-a', '77', 'cheque') === 0, 'nothing moves to a cheque');
  } else {
    console.log('  ○ journal key not reachable in this harness; setMethod shape checked only');
    check(/function setMethod\(vertical, saleId, ref, method\)/.test(src) && /\^\(cash\|card\|transfer\)\$/.test(src), 'setMethod only moves between cash, card and transfer');
  }
}

/* 3 · Le magasin du tableau de bord */
{
  const src = fs.readFileSync(path.join(ROOT, 'assets/venues/helpers.js'), 'utf8');
  const window = {};
  vm.runInNewContext(src, { window });
  const { annotatedEntry } = window.__kiwiVenueParts.entries.call({}, {});
  const sale = { cursor: 5, method: 'card', amount: 230, paymentParts: [{ method: 'card', amountCents: 23000 }] };
  const moved = annotatedEntry(sale, { method: 'cash' });
  check(moved && moved.method === 'cash' && moved.paymentParts[0].method === 'cash' && moved.paymentParts[0].amountCents === 23000 && sale.method === 'card',
    'a stored dashboard sale takes the corrected method and its one part (a copy, the original untouched)');
  check(annotatedEntry({ cursor: 6, method: 'split' }, { method: 'cash' }) === null, 'a split payment in the store never takes a new method');
  check(annotatedEntry({ cursor: 7, method: 'card' }, { method: 'credit' }) === null, 'nor does a sale move to customer credit');
  check(annotatedEntry({ cursor: 8, method: 'cash' }, { method: 'cash' }) === null, 'the same method is not a change');
}

/* 4 · Les fils : l'écran, l'annonce, la relecture */
{
  const rp = fs.readFileSync(path.join(ROOT, 'assets/pos-reprint.js'), 'utf8');
  const bq = fs.readFileSync(path.join(ROOT, 'assets/pos-boutique.js'), 'utf8');
  const ll = fs.readFileSync(path.join(ROOT, 'assets/live-link.js'), 'utf8');
  check(/fetch\('\/api\/sale\/method'/.test(rp) && /data-kx-rp-method/.test(rp) && /kiwi-shift-code/.test(rp.slice(rp.indexOf('function showMethod'))),
    'the reprint panel offers « Corriger le paiement », posts to /api/sale/method and honours the manager on duty');
  check(/kiwi-sale-method/.test(rp) && /setMethod\(vertical, entry\.saleId/.test(rp), 'after a correction the panel rewrites the shared journal and announces it');
  check(/addEventListener\('kiwi-sale-method'/.test(bq) && /const fixed = applySaleMethods\(SALES, \(data && data\.sales\)/.test(bq),
    'the boutique till listens for the announcement and re-reads corrected methods when it mounts');
  check(/moved\.push\(\{ id: c\.id/.test(ll) && /'kiwi-sale-method'/.test(ll) && /method: s\.method \|\| ''/.test(ll), 'live-link carries a corrected method from the change feed to this screen and to the till');
}

/* 5 · La boutique donne son mode dans `raw` (« carte »), pas dans `method`
 * (30 nov. : ticket 2089 affiché « mode inconnu », sans le bouton). */
{
  const rp = fs.readFileSync(path.join(ROOT, 'assets/pos-reprint.js'), 'utf8');
  const ctx = {};
  vm.createContext(ctx);
  vm.runInContext(rp.slice(rp.indexOf('  var TO_SERVER = {'), rp.indexOf('  function canFixMethod(entry) {')) + ';this.fixMethodOf = fixMethodOf;', ctx);
  check(ctx.fixMethodOf({ raw: 'carte' }) === 'card' && ctx.fixMethodOf({ raw: 'espèces' }) === 'cash' && ctx.fixMethodOf({ method: 'card' }) === 'card',
    'a boutique ticket (raw « carte ») and a restaurant ticket (method card) both offer the correction');
  check(ctx.fixMethodOf({ raw: 'espèces + carte' }) === '' && ctx.fixMethodOf({ raw: 'avoir' }) === '' && ctx.fixMethodOf({ raw: 'livraison' }) === '', 'a split, a credit note or a delivery never do');
  check(!/methodLabel\(entry\.method\)/.test(rp) && !/methodLabel\(e\.method\)/.test(rp), 'the ticket and the list name the boutique method instead of « mode inconnu »');
}

/* 6 · Chaque ticket une seule fois (Mabs, 30 nov.) : la réimpression prend un
 * numéro de 1 à 4 chiffres pour une table et refuse d'y apparier la copie
 * serveur. Sans id, le journal de la boutique et le serveur montraient donc
 * chaque vente deux fois. Les deux caisses passent leur id serveur. */
for (const file of ['assets/pos-boutique.js', 'assets/pos-maison.js']) {
  const src = fs.readFileSync(path.join(ROOT, file), 'utf8');
  const block = src.slice(src.indexOf('const salesWeek = () =>'), src.indexOf('lines: lines,', src.indexOf('const salesWeek = () =>')));
  check(/ref: s\.id, saleId: reprintSaleId\(s\)/.test(block) && /const reprintSaleId = \(s\) =>/.test(block) && /saleIdFor\(\{ id: s\.syncId \}/.test(block),
    file + ' hands the reprint panel each sale with its server id, so the server copy merges instead of doubling');
}

console.log(`\nsale-method-till-test · ${checks} checks passed`);
