/* assets/receipt-live.js · la fiche établissement et la fiche reçu, préchargées
 * et relues pendant le service. Sorti de assets/receipt.js (au plafond de taille
 * et de fonctions, tools/file-size-ratchet-test.mjs) et chargé par lui, comme
 * receipt-social.js. Il lit les deux stores par KiwiReceipt.ext.stores(). */
(function () {
  'use strict';
  if (window.__kiwiReceiptLive) return;
  window.__kiwiReceiptLive = true;
  function R() { return window.KiwiReceipt || {}; }
  /* ═══════════════════ ALLER CHERCHER LA FICHE AVANT D'EN AVOIR BESOIN ═══════
   * Les deux documents ne partaient chercher leur copie serveur qu'au premier
   * getBusiness()/getConfig() — et sur une caisse, le premier lecteur est
   * attachReceipt(), c'est-à-dire l'encaissement lui-même. La lecture est
   * synchrone, la relecture serveur ne l'est pas : le PREMIER ticket de la
   * session sortait donc avec ce que la tablette avait sous la main (rien du
   * tout sur une caisse neuve, la version d'avant sur les autres), et la copie
   * à jour n'arrivait qu'ensuite. Pire, tant que personne n'avait lu la fiche
   * elle n'était pas attachée au miroir : « Rafraîchir » ne pouvait pas la
   * relire, puisqu'il ne savait pas qu'elle existait.
   *
   * On la demande donc à l'ouverture de la page. Un simple get() suffit : il
   * matérialise l'enregistrement, l'attache au miroir et lance la relecture.
   * Aucune ligne n'est créée côté serveur pour autant — pushNow() refuse de
   * remonter un document vide qui n'a jamais eu de révision.
   *
   * Et on recommence quand la caisse s'appaire : avant le code à six chiffres il
   * n'y a aucun établissement à lire, donc rien à précharger. */
  function stores() {
    try { return (R().ext && R().ext.stores && R().ext.stores()) || []; } catch (_) { return []; }
  }
  function warm() {
    try {
      if (!R().venueKey()) return;
      stores().forEach(function (s) { if (s) s.get(); });
    } catch (_) {}
  }
  /* ── LA RELECTURE QUI SE CALME ──────────────────────────────────────────────
   * /api/store n'offre pas de flux poussé : la caisse relit pour savoir que le
   * dashboard a changé le reçu. Cette relecture tournait à cadence fixe, deux
   * documents toutes les 1,5 s tant que l'écran était visible — 57 600 appels par
   * appareil sur une journée de service, la moitié du trafic d'un restaurant,
   * pour un document qu'un commerçant modifie deux fois par an.
   *
   * pull() sait dire si quelque chose est effectivement arrivé (il rend `true`
   * seulement quand il a écrit la copie serveur). On garde donc la seconde et
   * demie tant que ça bouge, et on s'espace jusqu'à trente secondes quand le
   * serveur répète la même révision. Le retour sur l'onglet, l'appairage et le
   * moindre changement reçu ramènent la cadence rapide : le comptoir voit encore
   * la modification du bureau en moins de deux secondes quand elle a lieu. */
  /* Depuis le 23 déc. 2026 la socket nomme le document qui change et la caisse le
   * relit dans la seconde (assets/caisse-refresh.js, runOnly). Tant qu'elle est
   * ouverte, cette boucle n'est plus qu'un filet toutes les cinq minutes. */
  var PULL_MIN = 1500, PULL_MAX = 30000, PULL_DECAY = 1.6, PULL_FIRST = 5000, PULL_NET = 300000;
  function pushed() { var p = window.KiwiPoll; return !!(p && p.pushed && p.pushed()); }
  var livePullTimer = null, livePullEvery = PULL_MIN, livePullBusy = false;
  function isCaissePage() {
    try { return /\/kiwi-caisse(?:\.html)?$/.test(location.pathname || ''); } catch (_) { return false; }
  }
  /* Rend une promesse de « oui, le serveur portait autre chose » — c'est elle qui
   * décide de la prochaine cadence. Un échec réseau vaut « rien de neuf ». */
  function pullReceiptNow() {
    if (!isCaissePage()) return Promise.resolve(false);
    try { if (document.visibilityState === 'hidden') return Promise.resolve(false); } catch (_) {}
    var jobs = [];
    stores().forEach(function (s) {
      try {
        var c = s && s.cloud && s.cloud();
        if (c && c.pull) jobs.push(Promise.resolve(c.pull(false)).catch(function () { return false; }));
      } catch (_) {}
    });
    if (!jobs.length) return Promise.resolve(false);
    return Promise.all(jobs).then(function (r) { return r.indexOf(true) >= 0; });
  }
  function scheduleLivePull(delay) {
    if (livePullTimer || !isCaissePage() || typeof setTimeout !== 'function') return;
    livePullTimer = setTimeout(function () {
      livePullTimer = null;
      if (livePullBusy) { scheduleLivePull(livePullEvery); return; }   // jamais deux lectures en vol
      livePullBusy = true;
      pullReceiptNow().then(function (changed) {
        livePullBusy = false;
        livePullEvery = changed ? PULL_MIN : pushed() ? PULL_NET
                                : Math.min(PULL_MAX, Math.round(livePullEvery * PULL_DECAY));
        scheduleLivePull(livePullEvery);
      }, function () {
        livePullBusy = false;
        scheduleLivePull(livePullEvery);
      });
    }, delay == null ? livePullEvery : delay);
  }
  /* warm() vient de lire les deux fiches : la première relecture attend un peu. */
  function startLivePull() { scheduleLivePull(PULL_FIRST); }
  /* Le comptoir revient à l'écran, ou vient de s'appairer : on repart au plus
   * court sans attendre la fin de l'espacement en cours. */
  function quickenLivePull() {
    livePullEvery = PULL_MIN;
    if (livePullTimer) { clearTimeout(livePullTimer); livePullTimer = null; }
    scheduleLivePull(0);
  }
  (function bootWarm() {
    try {
      if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', function () { setTimeout(warm, 0); startLivePull(); });
      } else { setTimeout(warm, 0); startLivePull(); }
      document.addEventListener('kiwi-paired', function () { setTimeout(warm, 0); quickenLivePull(); });
      document.addEventListener('visibilitychange', function () {
        try { if (document.visibilityState === 'visible') quickenLivePull(); } catch (_) {}
      });
    } catch (_) {}
  })();
})();
