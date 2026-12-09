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
  function relieve(reason) {
    if (busy) return busy;
    if (Date.now() - lastRunAt < COOLDOWN_MS) return Promise.resolve({ freed: 0, keys: [], skipped: 'cooldown' });
    lastRunAt = Date.now();
    var keys = ledgerKeys();
    if (!keys.length || !window.indexedDB) return Promise.resolve({ freed: 0, keys: [] });
    busy = idbCopies(keys).then(function (copies) {
      var freed = 0, dropped = [];
      if (copies) keys.forEach(function (k) {
        var local = null;
        try { local = localStorage.getItem(k); } catch (_) {}
        if (local == null || copies[k] !== local) return;
        try { localStorage.removeItem(k); freed += k.length + local.length; dropped.push(k); } catch (_) {}
      });
      var out = { freed: freed, keys: dropped, reason: String(reason || '') };
      if (dropped.length) { try { window.dispatchEvent(new CustomEvent('kiwi:storage-relieved', { detail: out })); } catch (_) {} }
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
