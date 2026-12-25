/* Le tableau de bord entre dans la salle temps réel du magasin affiché.
 *
 * Seuls la caisse et l'app serveur ouvraient la ligne directe
 * (assets/live-socket.js). Ici, une vente attendait le prochain relevé du
 * tableau de bord, espacé jusqu'à une minute dès que rien ne bougeait : 23 à 55 s
 * mesurées le 24 déc. 2026 après deux minutes de calme, et le stock avec.
 *
 * Ce fichier n'affiche rien et ne lit rien : il ouvre la ligne, et les modules
 * qui savent relire entendent `kiwi:request-wake` avec le nom de ce qui a bougé
 * (assets/live-link.js les ventes, assets/inventory-ledger.js et
 * assets/boutique-catalog-parts.js le stock, assets/team.js l'équipe).
 * Ligne refusée ou coupée : leurs relevés espacés reprennent, comme avant.
 *
 * Après le code du tableau de bord, jamais en démonstration, un seul magasin à
 * la fois : changer de magasin change de salle. */
(function () {
  'use strict';
  function nothing() { /* le réveil fait tout ; l'abonnement garde la ligne ouverte */ }

  function store() {
    try {
      return window.KiwiEnv.isReal() && window.KiwiLive.isOn() ? String(window.KiwiLive.merchant() || '') : '';
    } catch (_) { return ''; }
  }

  var joined = '';
  function join() {
    var line = window.KiwiLiveSocket, m = store();
    if (!line || m === joined) return;
    joined = m;
    if (m) line.on(m, 'dashboard', nothing); else line.stop();
  }

  function start() {
    join();
    /* Le nouveau magasin est posé après l'appel de ses abonnés. */
    if (window.KiwiVenue && window.KiwiVenue.subscribe) window.KiwiVenue.subscribe(function () { setTimeout(join, 0); });
  }
  if (window.KiwiDashboardBoot && window.KiwiDashboardBoot.whenUnlocked) window.KiwiDashboardBoot.whenUnlocked(start);
  else start();
})();
