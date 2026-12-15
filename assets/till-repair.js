/* Kiwi Caisse · la caisse se répare seule quand ses fichiers ne vont pas ensemble.
 *
 * 15 déc. 2026, Santos Rabat : après un déploiement, la caisse avait gardé des
 * fichiers d'avant sous les adresses neuves. Elle chargeait deux versions
 * d'elle-même et s'ouvrait vide, sans produits ni rail, pendant deux heures ;
 * l'app installée n'a pas de bouton Recharger, et recharger relisait les mêmes
 * copies. kiwi-sw.js vérifie désormais chaque fichier avant de le garder ;
 * ceci est le filet quand une copie fausse a quand même été chargée.
 *
 * KiwiTillRepair.run(raison, { auto }) vide les caches du service worker et
 * recharge la page : le SW redemande chaque fichier et le vérifie.
 *   · auto (par défaut) : une fois par 10 min au plus, pour ne jamais boucler ;
 *   · jamais hors ligne : sans réseau, le cache est tout ce qui reste à la
 *     caisse, on ne le vide pas (sonde HEAD sur /kiwi-sw.js d'abord).
 * Qui le déclenche :
 *   · pos-dispatch.js quand un métier se déclare deux fois (deux copies du
 *     module sous deux adresses) ou que son module ne se charge pas ;
 *   · le menu du caissier, « Réparer la caisse » (auto: false).
 * Le chargeur et les menus envoient l'évènement « kiwi:till-repair ».
 * Un appel arrivé avant ce fichier laisse KiwiPosDispatch.repairWanted ; on
 * le reprend ici (la réparation recharge la page, rien à effacer). Les dernières réparations restent dans localStorage
 * (kiwiTillRepairLog) pour le diagnostic. */
(function () {
  'use strict';
  var KEY = 'kiwiTillRepairAt';
  var LOG = 'kiwiTillRepairLog';
  var GUARD_MS = 10 * 60 * 1000;
  var busy = false;

  function note(reason) {
    try {
      var l = JSON.parse(localStorage.getItem(LOG) || '[]');
      if (!Array.isArray(l)) l = [];
      l.push({ at: Date.now(), reason: String(reason || '').slice(0, 80) });
      localStorage.setItem(LOG, JSON.stringify(l.slice(-10)));
    } catch (_) {}
  }
  function online() {
    if (navigator.onLine === false) return Promise.resolve(false);
    return fetch('/kiwi-sw.js', { method: 'HEAD', cache: 'no-store', credentials: 'same-origin' })
      .then(function (r) { return !!r && r.ok; }, function () { return false; });
  }
  function clearCaches() {
    if (!window.caches || !caches.keys) return Promise.resolve();
    return caches.keys().then(function (keys) {
      return Promise.all(keys.map(function (k) { return caches.delete(k); }));
    }).catch(function () {});
  }

  function run(reason, opts) {
    var auto = !opts || opts.auto !== false;
    if (busy) return Promise.resolve(false);
    if (auto) {
      var last = 0;
      try { last = +(localStorage.getItem(KEY) || 0); } catch (_) {}
      if (Date.now() - last < GUARD_MS) return Promise.resolve(false);
    }
    busy = true;
    return online().then(function (up) {
      if (!up) { busy = false; return false; }
      try { localStorage.setItem(KEY, String(Date.now())); } catch (_) {}
      note(reason);
      return clearCaches().then(function () {
        location.reload();
        return true;
      });
    });
  }

  window.KiwiTillRepair = { run: run };
  /* Le chargeur et les menus parlent par évènement (pas de global en plus,
     tools/coupling-ratchet-test.mjs) : detail { reason, auto, done(ok) }. */
  window.addEventListener('kiwi:till-repair', function (e) {
    var d = (e && e.detail) || {};
    run(d.reason || 'evenement', { auto: d.auto !== false }).then(function (ok) {
      if (typeof d.done === 'function') { try { d.done(ok); } catch (_) {} }
    });
  });
  var wanted = window.KiwiPosDispatch && window.KiwiPosDispatch.repairWanted;
  if (wanted) run(wanted, { auto: true });
})();
