/* ═══════════════════════════════════════════════════════════════════════════
 * Kiwi · CE QUI APPARTIENT À UN COMMERÇANT — window.KiwiTenantPurge
 * ---------------------------------------------------------------------------
 * L'état d'un locataire (liste des établissements, codes, appairage, cible du
 * flux, drapeau d'inscription, et chaque magasin par établissement) vit dans
 * des clés localStorage GLOBALES au navigateur. Quand cet appareil passe d'un
 * commerçant à un autre, tout cela doit partir — sinon le nouveau commerçant
 * hérite de l'ancien : des boutiques étrangères dans le sélecteur, les codes
 * d'un autre magasin, ses ventes, son catalogue, ses clientes.
 *
 * POURQUOI CE FICHIER EXISTE. La règle vivait dans assets/identity.js, qui la
 * déclenche quand un AUTRE COMPTE se connecte. Mais un appareil change aussi de
 * commerçant SANS qu'aucun compte ne se connecte : une caisse se ré-appaire
 * (assets/caisse-pairing.js), et identity.js n'est même pas chargé sur
 * kiwi-caisse.html. Il y avait donc deux portes et une seule serrure — et par
 * la seconde, la caisse d'un client s'est retrouvée à afficher les ventes d'un
 * autre commerce dans « Échanges & avoirs » et dans « Réimprimer ».
 *
 * La règle est ici, une fois, pour que les deux portes ferment pareil. Y
 * ajouter une clé la fait respecter des deux côtés le même jour.
 * ═══════════════════════════════════════════════════════════════════════════ */
(function () {
  'use strict';

  var OUTBOX_PARKED = 'kiwi:economat:outbox:';
  var TENANT_KEYS = [
    'kiwiCustomVenues', 'kiwiVenue', 'kiwiVenueCount', 'kiwiOnboarded', 'kiwiSkipOnboard', 'kiwiOnboardingDraft:v1',
    /* La dette de suppression du brouillon serveur nomme un COMPTE, et la tâche « terminer l'import de l'équipe » un établissement : aucun ne suit un autre commerçant. */
    'kiwiOnboardingDraft:clear', 'kiwiOnboardingTeamPending',
    'kiwiOwnerName', 'kiwiBizName', 'kiwiBizType', 'kiwiCity', 'kiwiTeamSize', 'kiwiGoals',
    'kiwiPins', 'kiwiLiveMerchant', 'kiwiLive', 'kiwiPaired', 'kiwiPairedVenue', 'kiwiPairings',
    'kiwiBizExtra', 'kiwiTeamV2:custom', 'kiwiSet:ownerName', 'kiwiSet:ownerEmail',
    'kiwiOwnerEmail', 'kiwiRole',
    /* Ancienne clé GLOBALE du consentement IA serveur : elle ne vaut consentement
       pour aucun compte (les clés actuelles portent l'e-mail : voir ci-dessous). */
    'kiwiAiCloud',
    /* Le service en cours du comptoir. Il porte le journal, les additions, les
       bons cuisine et les mouvements d'espèces — c'est-à-dire l'argent d'un
       commerce, qu'une caisse ré-appairée pousserait sous le nom de l'autre. */
    'kiwi-caisse-shift', 'kiwiTillStaff', 'kiwiTillStore',
    /* La file du passe. Une tablette de cuisine s'appaire elle aussi
       (kiwi-cuisine.html), et les bons « je m'en occupe » qu'elle garde
       désignent la cuisine d'un commerce précis. kiwiCuisineMute, lui, n'est
       PAS ici : le son coupé est une préférence de cette tablette, pas la
       donnée d'un commerçant. */
    'kiwiCuisineCookingV2',
  ];
  // Toute clé commençant par l'un de ces préfixes est de la donnée par
  // établissement → elle part au changement de commerçant.
  var TENANT_PREFIXES = ['kiwi:', 'kiwiSales:', 'kiwiBoutiqueCatalog:', 'kiwiLiveIngested:',
    'kiwiBarcodeSeq:', 'kiwiSet:biz:', 'kiwi-caisse-shift:',
    /* IA : consentement serveur et exécution directe, par compte (et par magasin). */
    'kiwiAiCloud:', 'kiwiAiAutoAct:',
    /* Remboursements (le pendant de kiwiSales:), totaux journaliers du serveur
       et début de l'historique local (sales-history.js) : données d'un magasin. */
    'kiwiRefunds:', 'kiwiSalesSummary:', 'kiwiSalesCoverage:', 'kiwiFeedMark:',
    /* Point de reprise du flux de changements et état de l'allègement du
       registre : propres au magasin, comme sa couverture. L'interrupteur
       kiwiSalesTrim, lui, est un réglage du navigateur et reste. */
    'kiwiSalesChangeCheckpoint:', 'kiwiSalesTrimAt:', 'kiwiSalesTrimPending:',
    /* Carte en attente de publication (assets/menu-catalog/state.js) : celle d'un commerce. */
    'kiwiMenuPending:'];
  // Chrome de l'appareil / préférences d'affichage : ce n'est PAS la donnée d'un
  // commerçant, et ça doit survivre au changement.
  var PRESERVE = {
    kiwiAccountKey: 1, kiwiLang: 1, kiwiCaisseLang: 1, kiwiTheme: 1, kiwiMode: 1,
    kiwiDesign2026: 1,
    /* kiwiDateRange n'est délibérément PAS préservé. C'est une vue sur les
       données d'UN locataire, pas une préférence d'appareil : la transporter
       posait une boutique toute neuve sur « Hier », affichant ENCAISSÉ HIER
       0,00 MAD juste au-dessus d'une vente de 450 MAD bien réelle. */
    kiwiDesignIOS27: 1, kiwiRamadan: 1, kiwiRevCompare: 1,
    kiwiHeroView: 1, kiwiKpiLayout: 1, kiwiGlassLevel: 1, cafeAtlasLang: 1, kiwiDemos: 1,
    kiwiPrinterCfg: 1,   /* l'imprimante est branchée à ce comptoir, pas au commerçant */
  };

  function purge() {
    /* Posé AVANT d'effacer quoi que ce soit : les écrivains qui ont gardé leur
       état en mémoire (le roster d'équipe sur `pagehide`) doivent se taire,
       sinon ils réécrivent l'ancien locataire dans le stockage du nouveau. La
       page se recharge juste après : le drapeau n'a pas à être levé. */
    try { window.__kiwiTenantPurging = true; } catch (_) {}
    try {
      TENANT_KEYS.forEach(function (k) { try { localStorage.removeItem(k); } catch (_) {} });
      var kill = [];
      for (var i = 0; i < localStorage.length; i++) {
        var k = localStorage.key(i);
        if (!k || PRESERVE[k]) continue;
        /* Les demandes d'économat en attente sont de l'argent et du stock promis par un
           compte : elles restent garées pour lui (chaque ligne porte son compte et ne
           repart que sous celui-ci). Seul le cache de lecture, qui n'est dû à personne, part. */
        if (k.indexOf(OUTBOX_PARKED) === 0 && k.indexOf(OUTBOX_PARKED + 'cache:') !== 0) continue;
        for (var p = 0; p < TENANT_PREFIXES.length; p++) {
          if (k.indexOf(TENANT_PREFIXES[p]) === 0) { kill.push(k); break; }
        }
      }
      kill.forEach(function (k) { try { localStorage.removeItem(k); } catch (_) {} });
      /* Le second puits du catalogue (IndexedDB, utilisé quand localStorage
         refuse) part aussi. La suppression est asynchrone et la page se
         recharge juste après : chaque copie porte donc aussi son locataire, et
         une copie qui n'est pas celle du locataire courant n'est jamais lue. */
      try { if (window.indexedDB) { window.indexedDB.deleteDatabase('kiwi-catalog'); window.indexedDB.deleteDatabase('kiwi-clients-outbox-vault'); window.indexedDB.deleteDatabase('kiwiSalesLedger'); window.indexedDB.deleteDatabase('kiwi-pressing-spill'); } } catch (_) {}
      return kill.length + TENANT_KEYS.length;
    } catch (_) { return 0; }
  }

  window.KiwiTenantPurge = {
    purge: purge,
    keys: TENANT_KEYS.slice(),
    prefixes: TENANT_PREFIXES.slice(),
    preserve: PRESERVE,
  };
})();
