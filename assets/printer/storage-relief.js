/* Caisse · faire de la place quand le stockage du navigateur est plein.
 *
 * Pasta Corner, 9 déc. 2026 : le stockage local du PC de caisse était plein, et
 * le reçu d'une vente n'a pas pu être mis en file. La caisse et le tableau de
 * bord partagent le même site, donc le même quota (environ 5 millions de
 * caractères). Sur ce PC le tableau de bord avait été ouvert : il y range
 * l'historique des ventes du commerce (`kiwiSales:*`, `kiwiRefunds:*`), plus
 * d'un million de caractères pour quelques milliers de ventes.
 *
 * Ce grand livre est déjà écrit EN DOUBLE : à chaque écriture, venues/helpers.js
 * (ledgerWrite) le range aussi dans IndexedDB (base `kiwiSalesLedger`), et au
 * démarrage le tableau de bord relit IndexedDB pour toute clé absente du
 * stockage local. La copie locale est donc un doublon. Quand le stockage est
 * plein, on retire la copie locale d'une clé SEULEMENT si IndexedDB détient
 * exactement le même texte. Une copie différente ou absente n'est jamais
 * touchée. Rien d'autre n'est effacé : ni la file des ventes, ni les documents
 * du commerce, ni la file d'impression.
 *
 * Le soir même, le rapport de la caisse a montré la vraie cause : l'historique
 * du stock (37 %) et le registre des appairages (15 %). Ce module refond donc
 * aussi l'historique ACQUITTÉ du stock (assets/inventory-ledger.js ›
 * relieveStorage, la file reste entière) et ne garde du registre des
 * appairages que la dernière liaison par commerce et les codes encore valides.
 */
(function () {
  'use strict';
  if (typeof window === 'undefined' || window.KiwiStorageRelief) return;
  var LEDGER = /^kiwi(Sales|Refunds):/;
  var busy = null, lastRunAt = 0, COOLDOWN_MS = 60000, NEAR_FULL = 4500000;

  function ledgerKeys() {
    var out = [];
    try {
      for (var i = 0; i < localStorage.length; i++) {
        var k = localStorage.key(i);
        if (k && LEDGER.test(k)) out.push(k);
      }
    } catch (_) {}
    return out;
  }
  function usedChars() {
    var n = 0;
    try {
      for (var i = 0; i < localStorage.length; i++) { var k = localStorage.key(i) || ''; n += k.length + String(localStorage.getItem(k) || '').length; }
    } catch (_) {}
    return n;
  }
  /* Le texte que IndexedDB détient pour chaque clé, ou rien. */
  function idbCopies(keys) {
    return new Promise(function (resolve) {
      var request;
      try { request = window.indexedDB.open('kiwiSalesLedger', 1); } catch (_) { resolve(null); return; }
      request.onerror = request.onblocked = function () { resolve(null); };
      request.onupgradeneeded = function () { request.result.createObjectStore('ledgers'); };
      request.onsuccess = function () {
        var db = request.result, got = {};
        try {
          var bucket = db.transaction('ledgers', 'readonly').objectStore('ledgers');
          var left = keys.length;
          if (!left) { db.close(); resolve(got); return; }
          keys.forEach(function (k) {
            var r = bucket.get(k);
            r.onsuccess = function () { if (typeof r.result === 'string') got[k] = r.result; if (--left === 0) { db.close(); resolve(got); } };
            r.onerror = function () { if (--left === 0) { db.close(); resolve(got); } };
          });
        } catch (_) { try { db.close(); } catch (__) {} resolve(null); }
      };
    });
  }
  /* Le registre des appairages (`kiwiPairings`) ne fait que grandir : chaque
   * code émis dans ce navigateur y restait (0,79 M caractères chez Pasta Corner,
   * 9 déc. 2026). On garde, par commerce, la dernière liaison connectée (celle
   * que le tableau de bord lit) et les codes en attente encore valides. */
  function prunePairings() {
    var raw = null, map;
    try { raw = localStorage.getItem('kiwiPairings'); map = JSON.parse(raw || '{}'); } catch (_) { return 0; }
    if (!raw || !map || typeof map !== 'object') return 0;
    var now = Date.now(), keep = {}, latest = {};
    Object.keys(map).forEach(function (code) {
      var e = map[code];
      if (!e || typeof e !== 'object') return;
      if (e.status === 'pending' && (!e.exp || e.exp > now)) { keep[code] = e; return; }
      if (e.status !== 'connected') return;
      var m = String(e.merchant || ''), at = +e.connectedAt || +e.createdAt || 0;
      if (!latest[m] || at >= latest[m].at) latest[m] = { code: code, at: at };
    });
    Object.keys(latest).forEach(function (m) { keep[latest[m].code] = map[latest[m].code]; });
    var next = JSON.stringify(keep);
    if (next.length >= raw.length) return 0;
    try { localStorage.setItem('kiwiPairings', next); return raw.length - next.length; } catch (_) { return 0; }
  }
  /* Ce qui se libère tout de suite, sans IndexedDB. */
  function relieveNow() {
    var freed = prunePairings();
    try {
      var inv = window.KiwiInventory;
      if (inv && typeof inv.relieveStorage === 'function') {
        var before = usedChars(); inv.relieveStorage(); freed += Math.max(0, before - usedChars());
      }
    } catch (_) {}
    return freed;
  }
  function relieve(reason) {
    if (busy) return busy;
    if (Date.now() - lastRunAt < COOLDOWN_MS) return Promise.resolve({ freed: 0, keys: [], skipped: 'cooldown' });
    lastRunAt = Date.now();
    var now = relieveNow();
    var keys = ledgerKeys();
    if (!keys.length || !window.indexedDB) {
      var out0 = { freed: now, keys: [], reason: String(reason || '') };
      if (now > 0) { try { window.dispatchEvent(new CustomEvent('kiwi:storage-relieved', { detail: out0 })); } catch (_) {} }
      return Promise.resolve(out0);
    }
    busy = idbCopies(keys).then(function (copies) {
      var freed = now, dropped = [];
      if (copies) keys.forEach(function (k) {
        var local = null;
        try { local = localStorage.getItem(k); } catch (_) {}
        if (local == null || copies[k] !== local) return;
        try { localStorage.removeItem(k); freed += k.length + local.length; dropped.push(k); } catch (_) {}
      });
      var out = { freed: freed, keys: dropped, reason: String(reason || '') };
      if (freed > 0) { try { window.dispatchEvent(new CustomEvent('kiwi:storage-relieved', { detail: out })); } catch (_) {} }
      return out;
    }, function () { return { freed: 0, keys: [] }; });
    busy.then(function () { busy = null; }, function () { busy = null; });
    return busy;
  }

  window.KiwiStorageRelief = { relieve: relieve, usedChars: usedChars };
  window.addEventListener('kiwi:kitchen-print-storage-full', function () { relieve('print-queue'); });
  window.addEventListener('kiwi:storage-full', function () { relieve('cloud-doc'); });
  /* Au chargement aussi : un stockage déjà presque plein se libère avant le service. */
  if (usedChars() > NEAR_FULL) relieve('boot');
})();
