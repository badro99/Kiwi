/* ═══════════════════════════════════════════════════════════════════════════
 * Kiwi · CLOUD DOC — window.KiwiCloudDoc
 * ---------------------------------------------------------------------------
 * LE FILET, rendu réutilisable. Une copie serveur sur laquelle retomber, pour
 * n'importe quelle donnée d'établissement.
 *
 * L'inventaire d'une boutique a été le premier à en avoir une (assets/boutique-
 * catalog.js → /api/catalog). Tout le reste de ce qu'un commerçant configure
 * vivait encore UNIQUEMENT dans le localStorage du navigateur qui l'avait saisi :
 * sa carte, son équipe et ses plannings de paie, son programme de fidélité, son
 * plan de salle. Une fenêtre privée fermée, un deuxième appareil, un cache vidé,
 * et l'établissement était vide. Ressaisir vingt salariés et quatre semaines de
 * planning parce qu'on a ouvert Kiwi sur l'iPad du comptoir n'est pas
 * acceptable.
 *
 * Ce fichier ne contient donc AUCUNE connaissance d'une fonctionnalité
 * particulière : juste les trois règles, écrites une fois, que chaque
 * fonctionnalité câble avec son propre `read` / `write` / `merge`.
 *
 *  1. NE JAMAIS PERDRE DE DONNÉE. Toute panne — hors ligne, 500, table pas
 *     encore migrée, session expirée — est avalée : la copie locale reste la
 *     vérité de travail et la remontée est retentée. La caisse continue de
 *     vendre dans un sous-sol sans réseau.
 *  2. NE JAMAIS ÉCRASER L'AUTRE APPAREIL. On envoie la révision sur laquelle on
 *     s'est basé ; si le serveur a bougé entre-temps il refuse (409) et rend sa
 *     copie. On fusionne et on repropose.
 *  3. NE JAMAIS POUSSER AVANT D'AVOIR LU. Un navigateur neuf a un document
 *     vide ; s'il poussait en premier il effacerait le vrai.
 *
 * ── LA CLÉ, ET POURQUOI CE N'EST PAS L'IDENTIFIANT DE VENUE ────────────────
 *
 * assets/venue-store.js range tout sous `kiwi:<feature>:v1:<venueId>`. Or cet
 * identifiant est PROPRE À CE NAVIGATEUR : venues.js le tire de l'horloge à la
 * création (`'v' + Date.now()`), et du slug à l'adoption d'un magasin déjà
 * enregistré (`'v-' + slug`, ajouté avec /api/me). Deux navigateurs du même
 * commerçant ne tombent donc JAMAIS sur la même clé — une copie serveur rangée
 * sous l'identifiant de venue ne serait relue par personne.
 *
 * La clé serveur est le SLUG DU NOM DU MAGASIN, que la caisse et le tableau de
 * bord calculent tous les deux à l'identique (functions/auth/_lib.js
 * slugMerchant · merchant-config.js storeSlug · pages-pro.js _bqxVenue). C'est
 * la colonne vertébrale de sales / menus / catalogs, et maintenant de
 * store_docs.
 *
 * Le stockage LOCAL, lui, ne bouge pas : il reste rangé sous l'identifiant de
 * venue, parce que c'est ce que lisent toutes les surfaces existantes. Ce
 * fichier ne fait que traduire l'un vers l'autre — plus `carryForward()`, qui
 * récupère un enregistrement laissé orphelin sous un ANCIEN identifiant du même
 * magasin (le cas exact d'un navigateur qui avait créé la boutique à l'horloge
 * puis l'a ré-adoptée au slug).
 *
 * Charger AVANT venue-store.js et team.js. Vanilla, autonome, sans dépendance.
 * ═══════════════════════════════════════════════════════════════════════════ */
(function () {
  'use strict';
  // Bound transport and JSON reads, even when a transport ignores abort.
  function fetchDeadline(url, options, readBody) {
    var controller = typeof AbortController === 'function' ? new AbortController() : null;
    var timer;
    var request = new Promise(function (resolve, reject) {
      try { resolve(fetch(url, Object.assign({}, options, controller ? {signal: controller.signal} : {}))); }
      catch (error) { reject(error); }
    }).then(function (response) {
      if (readBody === false || !response || typeof response.json !== 'function') return response;
      return response.json().then(function (data) {
        response.json = function () { return Promise.resolve(data); }; return response;
      }, function (error) {
        response.json = function () { return Promise.reject(error); }; return response;
      });
    });
    var deadline = new Promise(function (_, reject) {
      timer = setTimeout(function () {
        var error = new Error('request-timeout'); error.code = 'timeout';
        reject(error);
        if (controller) controller.abort();
      }, 12000);
    });
    return Promise.race([request, deadline]).finally(function () { clearTimeout(timer); });
  }


  var REV_PREFIX = 'kiwiDocRev:v1:';
  var STORE_PREFIX = 'kiwi:';          // le préfixe de venue-store.js
  var COOLDOWN = 20000;                // relecture au retour d'onglet
  var DEBOUNCE = 900;
  var SAVE_TIMEOUT = 10000;
  /* Une remontée refusée pour une raison passagère (hors ligne, délai, 5xx, révision
     dépassée) n'attendait que la saisie suivante : une chambre libérée restait occupée
     sur les autres appareils (B14). Elle est maintenant retentée seule, de plus en
     plus espacée, et au troisième échec la page le dit (événement kiwi:doc-unsaved). */
  var RETRY_DELAYS = [2000, 5000, 15000, 30000, 60000, 120000];
  var UNSAVED_AFTER = 3;

  function ls(k) { try { return localStorage.getItem(k); } catch (_) { return null; } }

  /* ── LE QUOTA QUI TUE LA SYNCHRO EN SILENCE ───────────────────────────────
   * Chaque magasin consulté laisse ici trois clés : un signet de révision, et
   * au besoin une marque « modifié » ou « refusé ». Rien ne les enlevait
   * jamais. Une vue opérateur qui parcourt des centaines de commerces finissait
   * par remplir le quota du navigateur — et `setItem` jetait, l'exception était
   * avalée, et à partir de là PLUS AUCUNE remontée ne se marquait. La
   * synchronisation mourait sans un mot, et la première saisie faite hors ligne
   * ne repartait jamais.
   *
   * Deux réponses. D'abord, le signet de révision est un CACHE : le perdre coûte
   * une relecture complète, jamais une donnée. On peut donc en jeter. Les
   * marques « modifié » et « refusé », elles, portent du travail non remonté :
   * on n'y touche pas, et le signet d'un magasin qui en porte une est gardé
   * avec elles. Ensuite, une écriture qui échoue malgré le ménage ne se tait
   * plus : elle le dit, pour que la surface au-dessus puisse alerter. */
  var REV_KEEP = 200;

  function docKeys(prefix) {
    var out = [];
    try {
      for (var i = 0; i < localStorage.length; i++) {
        var k = localStorage.key(i);
        if (k && k.indexOf(prefix) === 0) out.push(k);
      }
    } catch (_) {}
    return out;
  }

  /* Un signet porte « <révision> » ou « <révision>|<dernier contact> ». Les deux
     se lisent avec parseInt, qui s'arrête à la barre : les signets écrits par
     les versions précédentes restent valides, et les nouveaux datent. */
  function touchedAt(value) {
    var bar = String(value == null ? '' : value).indexOf('|');
    return bar < 0 ? 0 : (parseInt(String(value).slice(bar + 1), 10) || 0);
  }

  function pending(tail) {
    return !!(ls('kiwiDocDirty:v1:' + tail) || ls('kiwiDocRefused:v1:' + tail));
  }

  /* Rend de la place en jetant les signets les plus anciens qui ne gardent
     aucun travail. Renvoie le nombre de clés retirées. `tidy` : le ménage d'ouverture, qui ne
     touche à rien sous le plafond. Il jetait la moitié des signets à CHAQUE ouverture, et une
     copie sans signet passe pour une nouveauté : elle repartait par-dessus le serveur (20 déc. 2026). */
  function reclaim(keep, tidy) {
    var rows = [];
    docKeys(REV_PREFIX).forEach(function (k) {
      var tail = k.slice(REV_PREFIX.length);
      if (pending(tail) || /\|s$/.test(ls(k) || '')) return;   // du travail attend, ou la copie rangée est dépassée : on garde
      rows.push({ key: k, at: touchedAt(ls(k)) });
    });
    if (tidy && rows.length <= keep) return 0;
    if (rows.length <= keep) keep = Math.max(0, Math.floor(rows.length / 2));
    rows.sort(function (a, b) { return a.at - b.at; });   // les plus anciens d'abord
    var drop = rows.slice(0, Math.max(0, rows.length - keep));
    drop.forEach(function (r) { try { localStorage.removeItem(r.key); } catch (_) {} });
    return drop.length;
  }

  /* Le tableau de bord verrouillé n'écrit RIEN. /api/store reste ouvert pendant le verrou
   * (la caisse du même comptoir en a besoin), mais la session n'a alors aucun droit : chaque
   * remontée automatique du chargement était refusée, et « Modification refusée » revenait à
   * chaque ouverture sans que personne ait rien modifié (18 déc. 2026). La marque vient de
   * dashboard-startup-gate.js ; la caisse ne l'a pas, rien ne change pour elle. L'assistant
   * d'installation (.kob-root) s'ouvre par-dessus l'écran de code et enregistre : il écrit. */
  function dashboardLocked() {
    try { return document.documentElement.hasAttribute('data-kiwi-locked') && !document.querySelector('.kob-root'); } catch (_) { return false; }
  }

  /* LA BASE D'UNE SAISIE EN ATTENTE. Elle ne vivait que dans la page : une saisie faite hors
   * ligne, puis la page rouverte avant l'envoi, et toute la copie locale repassait pour « la
   * mienne », anciennes valeurs comprises. Elle attend donc à côté de la marque « modifié » et
   * part avec elle. Trop grosse ou plus de place : on s'en passe, jamais l'inverse. */
  var BASE_PREFIX = 'kiwiDocBase:v1:', BASE_MAX = 150000;
  function dropBases() {
    var keys = docKeys(BASE_PREFIX);
    keys.forEach(function (k) { try { localStorage.removeItem(k); } catch (_) {} });
    return keys.length;
  }

  function lset(k, v) {
    try { localStorage.setItem(k, v); return true; } catch (_) {}
    /* Plein. On fait de la place, puis on réessaie UNE fois. */
    try {
      if (reclaim(REV_KEEP)) { localStorage.setItem(k, v); return true; }
    } catch (_) {}
    /* Toujours plein après le ménage : le stockage est réellement saturé par
       autre chose. On ne peut pas l'écrire, mais on refuse de le taire. */
    try {
      window.dispatchEvent(new CustomEvent('kiwi:storage-full', { detail: { key: String(k).slice(0, 80) } }));
    } catch (_) {}
    return false;
  }

  /* ── STOCKAGE PLEIN : LES MODULES QUI RANGENT EUX-MÊMES LEUR DOCUMENT ────────
   * Une vingtaine de modules écrivent leur copie avec setItem et avalent l'erreur. Stockage
   * plein, l'écran relisait donc l'ANCIENNE copie, le miroir la remontait comme si c'était la
   * saisie, et l'écran disait « Enregistré » : une ordonnance, un retour, une fiche d'équipe
   * disparaissaient sans un mot (20 déc. 2026). La garde est ici une fois pour tous : pour ces
   * clés seulement, ce qui ne tient pas reste en mémoire, les lectures de la page passent par
   * là, et c'est la saisie qui part au serveur. venue-store.js tient l'alerte, et la même règle
   * pour ses propres documents. Un document attaché ailleurs s'ajoute ici, ou donne
   * `opts.durable` (tools/storage-full-modules-test.mjs). */
  var STARTER = { terminaux: 'terminals', promos: 'promotions' };
  var GUARDED = [
    [/^kiwi:agent-actions:v1:/, 'agentactions'], [/^kiwiPlanDeSalle:/, 'floorplan'], [/^kiwiTillReservations:/, 'reservations'],
    [/^kiwi:stockOverlay:/, 'stock'], [/^kiwiTillWaitlist:/, 'waitlist'], [/^kiwi:dayreports:v1:/, 'dayreports'],
    [/^kiwi:hotel-rooms:v2:/, 'rooms'], [/^kiwi:bqReturns$/, 'returns'], [/^kiwi:outreach:v1:/, 'outreach'],
    [/^kiwiTeamV2:custom$/, 'team'], [/^kiwi:pressing-catalog:v1:/, 'pressing-catalog'], [/^kiwiPressingRounds:/, 'pressing-rounds'],
    [/^kiwi:openTickets:v1:/, 'opentickets'], [/^kiwi:retailCredit:v1:/, 'retailcredit'], [/^kiwi:workspaces:v1:/, 'workspaces'],
  ];
  function featureOf(key) {
    key = String(key);
    if (key.indexOf('kiwi') !== 0) return '';
    var nav = /^kiwiStarter:.+:([a-z-]+)$/.exec(key);
    if (nav) return STARTER[nav[1]] || nav[1];
    for (var i = 0; i < GUARDED.length; i++) if (GUARDED[i][0].test(key)) return GUARDED[i][1];
    return '';
  }
  var heldCopies = Object.create(null), mirrorWrites = 0;   // clé -> { text, feature, slug, edit }
  function heldFor(feature, slug) {
    return Object.keys(heldCopies).map(function (k) { return heldCopies[k]; })
      .filter(function (h) { return h.feature === feature && (!h.slug || !slug || h.slug === slug); });
  }
  /* `durable` : ce module-là garde et annonce lui-même ce qui ne tient pas (stock.js, promos.js). */
  function mirrorOf(feature, own) { return live.filter(function (h) { return h.feature === feature && h.durable === !!own && h.enabled(); })[0]; }
  var strict = 0;   // venue-store.js écrit : il tient ses propres copies
  /* `typed` : quelqu'un vient d'écrire, son « Enregistré » doit se taire. */
  function tellHeld(typed) {
    try { window.dispatchEvent(new CustomEvent('kiwi:copy-held', { detail: { typed: !!typed } })); } catch (_) {}
  }
  function dropHeld(key) { if (heldCopies[key]) { delete heldCopies[key]; tellHeld(false); } }
  (function guardWrites() {
    var store, host, set, remove, get = null;
    try {
      store = window.localStorage;
      host = typeof Storage === 'function' && store instanceof Storage ? Storage.prototype : store;
      set = host.setItem; remove = host.removeItem;
    } catch (_) { return; }
    /* Posée à la première copie tenue : tant que tout tient, une lecture ne coûte rien de plus. */
    function readThrough() {
      if (get) return;
      get = host.getItem;
      host.getItem = function (key) {
        var h = this === store ? heldCopies[key] : null;
        return h ? h.text : get.apply(this, arguments);
      };
    }
    host.setItem = function (key, value) {
      try { try { set.apply(this, arguments); } catch (full) { if (this !== store || !dropBases()) throw full; set.apply(this, arguments); } } catch (error) {
        var feature = this === store ? featureOf(key) : '';
        if (!feature || strict) throw error;
        var was = heldCopies[key], mirror = mirrorOf(feature), typed = !mirrorWrites;
        if (!mirror && mirrorOf(feature, true)) throw error;
        readThrough();
        /* Avec un miroir, c'est sa remontée qui dit « saisie » (heldEdited) ; sans lui, rien d'autre
         * ne la portera. */
        heldCopies[key] = { text: String(value), feature: feature, slug: (mirror ? mirror.slug() : currentSlug()) || '', edit: !!(was && was.edit) || (typed && !mirror) };
        tellHeld(typed);
        try { window.dispatchEvent(new CustomEvent('kiwi:storage-full', { detail: { key: String(key).slice(0, 80) } })); } catch (_) {}
        return;
      }
      if (this === store) dropHeld(key);
    };
    host.removeItem = function (key) {
      remove.apply(this, arguments);
      if (this === store) dropHeld(key);
    };
    /* storage-relief.js a fait de la place. La marque « modifié » appartient au miroir, qui ne
     * parle que pour le magasin à l'écran : la copie d'un autre magasin attend. */
    window.addEventListener('kiwi:storage-relieved', function () {
      Object.keys(heldCopies).forEach(function (key) {
        var h = heldCopies[key], mirror = mirrorOf(h.feature);
        if (mirror && h.slug && mirror.slug() !== h.slug) return;
        if (mirror && !mirror.keepMark()) return;   // sa marque d'abord : rangée sans elle, la copie passerait pour envoyée
        try { set.call(store, key, h.text); } catch (_) { if (mirror) mirror.keepMark(true); return; }
        dropHeld(key);
        if (mirror) mirror.stored();
      });
    });
    /* La copie d'un autre onglet a tenu, et elle est plus récente que la nôtre. */
    window.addEventListener('storage', function (e) {
      if (e.key && heldCopies[e.key] && !heldCopies[e.key].edit) dropHeld(e.key);
    });
  })();

  /* Deux documents sont-ils le même ? Sert uniquement à ne pas remonter une
   * fusion qui n'a rien changé. Prudent dans le bon sens : deux documents
   * identiques rangés dans un ordre de clés différent seront déclarés
   * différents, et on remontera une fois pour rien — exactement ce que faisait
   * l'ancien code à chaque fois. L'inverse (déclarer identiques deux documents
   * qui diffèrent, donc taire une modification) est impossible ici. */
  function identical(a, b) {
    try { return JSON.stringify(a) === JSON.stringify(b); } catch (_) { return false; }
  }
  function snapshot(value) {
    try { return value == null ? value : JSON.parse(JSON.stringify(value)); } catch (_) { return value; }
  }

  /* Jumeau de slugMerchant (functions/auth/_lib.js). Le nom d'un magasin doit
   * produire le MÊME slug ici, sur la caisse et sur le serveur, sinon les deux
   * bouts se parlent sous deux clés différentes sans jamais s'en apercevoir. */
  function slugStore(s) {
    return String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '')
      .toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  }

  /* venues.js les déclare transitoires et « never persisted » : 'own' est un
   * placeholder de session — il ne désigne aucun magasin en particulier, et rien
   * ne doit jamais partir sous son nom.
   *
   * 'scoped' était rangé ici avec lui, et c'était l'erreur : la vue opérateur
   * n'est pas un placeholder, elle porte le magasin d'un client bien réel, celui
   * que /api/me a résolu. La traiter comme anonyme coupait toute synchronisation
   * en God mode — l'opérateur ouvrait le tableau de bord d'un client et lisait
   * « horaires non renseignés » sur un établissement qui les avait enregistrés
   * depuis des semaines, ainsi que reçu, équipe, fidélité, plan de salle et
   * rapports de clôture, tous vides pour la même raison. Les fonctionnalités
   * paraissaient marcher parce qu'elles passent, elles, par /api/config et
   * /api/catalog, qui prennent le magasin dans l'URL et pas dans la venue. */
  var TRANSIENT = { own: 1 };

  /* Le magasin de la vue portée. Lu sur la venue synthétique, que venues.js
   * n'écrit qu'après confirmation du cookie opérateur par le serveur : coller
   * « ?merchant=… » derrière l'adresse ne suffit donc pas à s'en réclamer. */
  function scopedSlug() {
    try {
      var KV = window.KiwiVenue;
      var d = KV && KV.getVenueData && KV.getVenueData('scoped');
      var s = (d && d.id === 'scoped' && d.slug) ? String(d.slug).trim() : '';
      return s;
    } catch (_) { return ''; }
  }

  /* La vue opérateur (console → caisse ?op=1, ou tableau de bord en vue portée)
   * regarde le commerce d'un AUTRE. Ce que ce navigateur garde de lui en local
   * est un cache d'une visite précédente, pas du travail : Browse, 19 nov. 2026,
   * un plan de salle d'août fusionné puis repoussé a remplacé celui que l'équipe
   * venait de dessiner (tools/cloud-doc-operator-test.mjs). */
  function operatorLooking(slug) {
    if (!slug) return false;
    try { if (window.sessionStorage && window.sessionStorage.getItem('kiwi:tillOperator:v1') === slug) return true; } catch (_) {}
    return scopedSlug() === slug;
  }

  function isReal() {
    try {
      if (window.KiwiEnv && window.KiwiEnv.isReal && window.KiwiEnv.isReal()) return true;
      /* Une caisse appairée n'a normalement PAS de session propriétaire — et
         c'est voulu. La traiter comme une démo coupait pourtant TOUS les
         documents cloud du comptoir : horaires, rapports journaliers, équipe,
         reçu, plan de salle… La caisse calculait alors sa journée commerciale
         avec le seuil local par défaut pendant que le dashboard connaissait les
         vraies heures du magasin.

         L'appairage ne donne aucun droit ici : /api/store vérifie encore le
         cookie httpOnly kiwi_till et le slug. Il dit seulement au navigateur
         qu'il doit tenter la synchronisation de CE terminal réel. */
      if (window.KiwiPlatform && typeof window.KiwiPlatform.isPaired === 'function') {
        if (window.KiwiPlatform.isPaired()) return true;
      }
      var pv = window.KiwiCaissePairing && window.KiwiCaissePairing.pairedVenue
        && window.KiwiCaissePairing.pairedVenue();
      if (pv && pv.merchant) return true;
      var saved = JSON.parse(ls('kiwiPairedVenue') || 'null');
      return !!(saved && saved.merchant);
    } catch (_) { return false; }
  }

  /* Les magasins de démonstration ne quittent jamais ce navigateur : ils sont
   * semés localement et n'appartiennent à aucun compte. */
  function isDemoId(id) {
    return /^demo-/.test(id) || { cafeAtlas: 1, maisonMansour: 1, spaBahia: 1, riadYasmina: 1 }[id] === 1;
  }

  function venueList() {
    try {
      var a = JSON.parse(ls('kiwiCustomVenues') || '[]');
      return Array.isArray(a) ? a : [];
    } catch (_) { return []; }
  }

  /* Attention au repli de getVenueData() : `VENUES[id] || VENUES[courante]`.
   * Un identifiant INCONNU en ressort donc avec la fiche de la venue affichée —
   * et comme on en tire un slug, un magasin absent prenait le nom de celui qu'on
   * regarde. En vue portée, où la seule venue est le client ouvert, ça faisait
   * reconnaître l'enregistrement local de N'IMPORTE quel autre magasin comme
   * étant celui du client : carryForward() recopiait les horaires du client
   * précédent chez le suivant. On exige donc que la fiche rendue soit bien celle
   * qu'on a demandée. */
  function venueById(id) {
    var KV = window.KiwiVenue;
    try {
      var d = KV && KV.getVenueData && KV.getVenueData(id);
      if (d && d.id === id) return d;
    } catch (_) {}
    try {
      var c = KV && KV.getCurrentVenueData && KV.getCurrentVenueData();
      if (c && c.id === id) return c;
    } catch (_) {}
    var list = venueList();
    for (var i = 0; i < list.length; i++) if (list[i] && list[i].id === id) return list[i];
    return null;
  }

  /* Un identifiant local (venue ou carnet) → le slug du magasin, ou '' quand
   * rien ne doit partir sur le réseau.
   *
   * Deux cas, et surtout PAS de troisième deviné au hasard :
   *   · l'identifiant désigne une venue connue → le slug de son NOM. Pas celui
   *     du compte : un compte qui tient deux boutiques verrait sinon les deux
   *     partager un seul document.
   *   · l'identifiant EST déjà un slug (clients-store.js range son carnet sous
   *     `kiwiLiveMerchant`) → on ne l'accepte que si on peut le RECONNAÎTRE
   *     comme le slug d'un magasin de ce compte. Une reconnaissance à l'allure
   *     — « ça ressemble à un slug » — enverrait un jour l'identifiant de venue
   *     `v1abcd` d'un magasin supprimé sous un nom de magasin inventé. */
  function slugFor(id) {
    if (!isReal()) return '';
    id = String(id == null ? '' : id).trim();
    /* La vue portée : son slug est porté par la venue, jamais deviné de son nom
     * — un magasin peut s'appeler autrement que son slug d'inscription, et se
     * tromper de slug ferait écrire chez le voisin. Vide tant que le serveur
     * n'a pas répondu : on ne synchronise rien plutôt que n'importe quoi. */
    if (id === 'scoped') return scopedSlug();
    if (!id || TRANSIENT[id] || isDemoId(id)) return '';

    /* `vd.slug` est l'identité gravée de l'établissement (venues.js › slugOf) ;
     * `slugStore(vd.name)` n'en est qu'une reconstitution — juste tant que
     * personne n'a corrigé l'enseigne, fausse ensuite. Un document rangé sous un
     * slug reconstitué est un document perdu pour le magasin qui le croyait
     * sien. */
    var vd = venueById(id);
    if (vd) {
      if (vd.slug) return String(vd.slug);
      return (vd.custom && vd.name) ? slugStore(vd.name) : '';
    }

    // Pas une venue : est-ce un slug qu'on sait rattacher à ce compte ?
    if (ls('kiwiLiveMerchant') === id) return id;
    var list = venueList();
    for (var i = 0; i < list.length; i++) {
      var v = list[i];
      if (v && v.custom && (v.slug === id || (v.name && slugStore(v.name) === id))) return id;
    }
    try {
      var biz = (window.KiwiMe && window.KiwiMe.business) || '';
      if (biz && slugStore(biz) === id) return id;
    } catch (_) {}
    try {
      var pv = window.KiwiCaissePairing && window.KiwiCaissePairing.pairedVenue
        && window.KiwiCaissePairing.pairedVenue();
      if (pv && pv.merchant && pv.merchant === id) return id;
    } catch (_) {}
    return '';
  }

  /* Le slug du magasin actuellement à l'écran (ou derrière le comptoir). */
  function currentSlug() {
    var KV = window.KiwiVenue;
    try {
      var d = KV && KV.getCurrentVenueData && KV.getCurrentVenueData();
      if (d && d.id) { var s = slugFor(d.id); if (s) return s; }
    } catch (_) {}
    // Caisse : pas de moteur de venues, mais un magasin appairé.
    try {
      var pv = window.KiwiCaissePairing && window.KiwiCaissePairing.pairedVenue
        && window.KiwiCaissePairing.pairedVenue();
      if (pv && pv.merchant) return slugFor(pv.merchant);
    } catch (_) {}
    var m = ls('kiwiLiveMerchant');
    return m ? slugFor(m) : '';
  }

  /* ── RÉCUPÉRATION DES ENREGISTREMENTS ORPHELINS ────────────────────────────
   * Le stockage local est rangé sous l'identifiant de venue, et cet identifiant
   * peut CHANGER pour un même magasin sur un même navigateur : celui qui a créé
   * la boutique la range sous `v` + horloge, puis un effacement partiel suivi
   * d'une reconnexion la fait ré-adopter sous `v-<slug>` (venues.js
   * adoptServerStores). L'ancien enregistrement reste alors en place, complet,
   * mais plus personne ne le lit — et comme le nouveau est vide, la première
   * remontée aurait proposé du vide au serveur.
   *
   * On balaie donc les clés `kiwi:<feature>:v1:*` du navigateur à la recherche
   * d'un autre identifiant qui désigne LE MÊME magasin, et on recopie. Copie,
   * jamais déplacement : si l'hypothèse est fausse, rien n'a été détruit.
   *
   * `shape` sert aux fonctionnalités antérieures à venue-store.js, qui portent
   * leur propre convention de clé : `kiwi:stockOverlay:<venueId>` et
   * `kiwiPlanDeSalle:<venueId>` (un simple préfixe), `kiwiStarter:<venueId>:<nav>`
   * (l'identifiant au MILIEU, d'où le suffixe). Elles souffrent exactement du
   * même changement d'identifiant ; sans ce paramètre le balayage cherchait un
   * préfixe `:v1:` qu'elles n'ont jamais eu et ne trouvait donc jamais rien —
   * un sauvetage silencieusement inopérant, pire que pas de sauvetage.
   * Une chaîne vaut pour `{ prefix }`. */
  function carryForward(feature, venueId, slug, hasData, shape) {
    /* God Mode's view reads the server copy; it never adopts local orphans. */
    if (!slug || !venueId || venueId === 'scoped') return null;
    if (typeof shape === 'string') shape = { prefix: shape };
    shape = shape || {};
    var pre = shape.prefix || (STORE_PREFIX + feature + ':v1:');
    var suf = shape.suffix || '';
    var mine = pre + venueId + suf;
    try {
      if (hasData(ls(mine))) return null;                 // déjà quelque chose ici
      for (var i = 0; i < localStorage.length; i++) {
        var k = localStorage.key(i);
        if (!k || k.indexOf(pre) !== 0 || k === mine) continue;
        if (suf && k.slice(-suf.length) !== suf) continue;   // une autre destination
        var otherId = suf ? k.slice(pre.length, k.length - suf.length) : k.slice(pre.length);
        if (slugFor(otherId) !== slug) continue;          // un autre magasin
        var raw = ls(k);
        if (!hasData(raw)) continue;                      // rien à récupérer
        lset(mine, raw);
        return raw;
      }
    } catch (_) {}
    return null;
  }

  /* ── FUSION PAR DÉFAUT ─────────────────────────────────────────────────────
   * Union, cet appareil prioritaire. Un tableau d'objets porteurs d'`id` est
   * fusionné par id ; un objet, clé par clé ; un scalaire, c'est le nôtre.
   *
   * Deux appareils qui modifient LA MÊME entrée en même temps voient donc l'un
   * des deux gagner — mais rien ne DISPARAÎT jamais, ce qui est le seul
   * arbitrage acceptable quand la donnée perdue serait un salarié ou un produit.
   * Une fonctionnalité qui sait mieux arbitrer (une horloge par ligne, par
   * exemple) passe son propre `merge`. */
  function idOf(e) { return e && typeof e === 'object' ? (e.id || e.key || e.code || '') : ''; }

  /* A value-only array has no row identity, but dropping the remote side on a
   * 409 loses another device's additions. Canonicalize JSON object keys so the
   * same item is not doubled merely because the two devices serialized fields
   * in a different order. */
  function valueKey(e) {
    if (Array.isArray(e)) return '[' + e.map(valueKey).join(',') + ']';
    if (e && typeof e === 'object') return '{' + Object.keys(e).sort().map(function (k) {
      return JSON.stringify(k) + ':' + valueKey(e[k]);
    }).join(',') + '}';
    return JSON.stringify(e);
  }

  /* LE MÊME DOCUMENT, DANS UN AUTRE ORDRE. Deux appareils qui tiennent les mêmes
   * lignes rangées autrement (un retour noté en tête sur une caisse, reçu en queue
   * sur l'autre) ne doivent pas se le renvoyer : identical() compare le texte
   * JSON, et la fusion range le local d'abord. Du 4 au 7 novembre 2026, le
   * document « returns » de Santos Store a gagné jusqu'à 1 500 révisions par
   * soirée ainsi, la socket réveillant chaque appareil 400 ms après l'écriture
   * de l'autre. Ici les clés d'objet sont triées, et une liste dont chaque ligne
   * porte un identifiant se compare comme un ensemble ; une liste de valeurs
   * sans identité (un tracé, des horaires) garde son ordre. */
  function canon(v) {
    if (v && typeof v.toJSON === 'function') v = v.toJSON();
    if (Array.isArray(v)) {
      var rows = v.map(canon);
      if (v.length && v.every(function (e) { return !!idOf(e); })) rows.sort();
      return '[' + rows.join(',') + ']';
    }
    if (v && typeof v === 'object') {
      return '{' + Object.keys(v).filter(function (k) { return v[k] !== undefined && typeof v[k] !== 'function'; })
        .sort().map(function (k) { return JSON.stringify(k) + ':' + canon(v[k]); }).join(',') + '}';
    }
    return v === undefined ? 'null' : JSON.stringify(v);
  }
  function sameContent(a, b) {
    try { return canon(a) === canon(b); } catch (_) { return false; }
  }

  /* Une case vide que la fusion d'un module ajoute (`removed: {}`) n'est pas une nouvelle. */
  function filledPart(d) {
    if (!d || typeof d !== 'object' || Array.isArray(d)) return d;
    var out = {};
    Object.keys(d).forEach(function (k) { var v = d[k]; if (v != null && !(typeof v === 'object' && !Object.keys(v).length)) out[k] = v; });
    return out;
  }

  function mergeDefault(mine, theirs) {
    if (theirs == null) return mine;
    if (mine == null) return theirs;
    if (Array.isArray(mine) && Array.isArray(theirs)) {
      if (!mine.length) return theirs.slice();
      var seen = Object.create(null);
      var seenValue = Object.create(null);
      var out = [];
      var take = function (e) {
        var id = idOf(e);
        if (!id) {
          var key = valueKey(e);
          if (seenValue[key]) return;
          seenValue[key] = 1; out.push(e); return;
        }
        if (seen[id]) return;
        seen[id] = 1; out.push(e);
      };
      mine.forEach(take);
      theirs.forEach(take);
      return out;
    }
    if (typeof mine === 'object' && typeof theirs === 'object'
        && !Array.isArray(mine) && !Array.isArray(theirs)) {
      var o = {};
      Object.keys(theirs).forEach(function (k) { o[k] = theirs[k]; });
      Object.keys(mine).forEach(function (k) {
        o[k] = Object.prototype.hasOwnProperty.call(theirs, k)
          ? mergeDefault(mine[k], theirs[k]) : mine[k];
      });
      return o;
    }
    return mine;
  }

  /* CE QUE CET APPAREIL N'A PAS TOUCHÉ N'EST PAS UNE SAISIE. La fusion ci-dessus donne raison à
   * « cet appareil » : une copie en retard remettait donc son ancienne ligne par-dessus celle que
   * le patron venait de corriger ailleurs, et une saisie sur une autre ligne suffisait à la
   * renvoyer (une quantité de stock passée de 50 à 10, 20 déc. 2026). `base` est la copie que
   * le serveur portait au dernier échange avec cet appareil : ce qui lui est
   * identique prend la valeur du serveur AVANT la fusion. Rien n'est retiré : une ligne absente
   * d'en face reste. Sans base connue, la fusion est celle d'avant. */
  function refresh(mine, theirs, base) {
    if (mine == null || theirs == null || base === undefined) return mine;
    if (Array.isArray(mine)) {
      if (!Array.isArray(theirs) || !Array.isArray(base)) return mine;
      var T = Object.create(null), B = Object.create(null);
      theirs.forEach(function (e) { var id = idOf(e); if (id && !T[id]) T[id] = e; });
      base.forEach(function (e) { var id = idOf(e); if (id && !B[id]) B[id] = e; });
      return mine.map(function (e) { var id = idOf(e); return id && T[id] && B[id] ? refreshRow(e, T[id], B[id]) : e; });
    }
    if (typeof mine === 'object') {
      if (typeof theirs !== 'object' || Array.isArray(theirs) || !base || typeof base !== 'object') return mine;
      var out = {};
      Object.keys(mine).forEach(function (k) {
        out[k] = Object.prototype.hasOwnProperty.call(theirs, k) ? refresh(mine[k], theirs[k], base[k]) : mine[k];
      });
      return out;
    }
    return sameContent(mine, base) ? theirs : mine;
  }

  /* Une ligne touchée des deux côtés : champ par champ, sinon corriger une note remettait
   * l'ancienne quantité. La fusion garde ensuite la ligne de cet appareil en bloc, un champ que
   * seul le serveur vient d'ajouter la rejoint donc ici. */
  function refreshRow(mine, theirs, base) {
    if (sameContent(mine, base)) return theirs;
    var out = refresh(mine, theirs, base);
    if (out && typeof out === 'object' && !Array.isArray(out)) Object.keys(theirs).forEach(function (k) {
      if (!Object.prototype.hasOwnProperty.call(out, k) && !Object.prototype.hasOwnProperty.call(base, k)) out[k] = theirs[k];
    });
    return out;
  }

  /* « Vide » = rien qui ressemble à du contenu. Un compteur ou un numéro de
   * version ne comptent pas : `{ v: 1, seq: 0 }` est un navigateur neuf, pas un
   * commerçant qui a tout supprimé. Sert à ne jamais effacer le serveur. */
  function emptyDefault(d) {
    if (d == null) return true;
    if (Array.isArray(d)) return !d.length;
    if (typeof d !== 'object') return false;
    var keys = Object.keys(d);
    for (var i = 0; i < keys.length; i++) {
      var v = d[keys[i]];
      if (v == null) continue;
      if (Array.isArray(v)) { if (v.length) return false; continue; }
      if (typeof v === 'object') { if (!emptyDefault(v)) return false; continue; }
      if (typeof v === 'string') { if (v.trim()) return false; continue; }
    }
    return true;
  }

  /* ── LA COPIE PARTIELLE ────────────────────────────────────────────────────
   * Ces documents ont une vue réduite (functions/api/_access.js › CLOSED_DOCS et
   * PARTIAL_DOCS) : sous le verrou du tableau de bord, ou à la caisse, le serveur en
   * retire des lignes. La copie reçue alors n'est PAS la révision N : elle s'affiche,
   * mais ne remplace jamais le document (20 fiches techniques lues « vides », puis 3
   * renvoyées à la révision 38, 17 perdues, 20 déc. 2026). Une copie partielle se relit
   * en entier après le code ; si une écriture part avant, elle se déclare (`partial`) et
   * le serveur rend le document complet à fusionner au lieu de l'accepter.
   *
   * La valeur : les champs que la vue VIDE et que la fusion du module remplacerait en
   * bloc. Le serveur les rend. `reservations` n'y est pas : ses lignes retirées ont
   * leur propre règle (_reservations-view.js), vérifiée sans perte. `team` non plus : elle relit
   * ses fiches entières elle-même après le code (_team-fields.js, 42afaafb5). */
  var PARTIAL_VIEWS = { agentactions: [], briefing: [], retention: [], charges: [], recipes: [], workspaces: [], costs: ['charges', 'targets'] };

  /* ── CE QU'UN ÉCRAN GARDE POUR LUI ─────────────────────────────────────────
   * Dans le plan de salle : la zone ouverte et le mode de l'éditeur, l'état d'une
   * table, et le métier d'un serveur, écrit dans la langue de l'écran. La fusion
   * garde ceux d'ici, c'est voulu. Mais les compter comme une nouvelle faisait
   * renvoyer le plan par chaque écran éveillé, chacun réveillant l'autre : 1,5
   * enregistrement par seconde, sans fin (Amira Cafe, 25 déc. 2026).
   * Jumeau côté serveur : samePlan (functions/api/_floorplan-field-edits.js). */
  var OWN_VIEW = { floorplan: ['activeZone', 'mode', 'snap', 'zone', 'zoneId'] };
  /* Ce que la fusion du plan date elle-même, ligne par ligne. Le reste (serveurs,
   * roulement, chaises) n'a pas de date : il suit la règle de `base`, sinon une
   * caisse remettait l'ancien prénom d'un serveur corrigé au bureau. */
  var DATED = { floorplan: ['v', 'epoch', 'tables', 'elements', 'zones', 'gone', 'goneHorizon', 'fieldEdits'] };
  function without(d, keys) {
    if (!keys || !d || typeof d !== 'object' || Array.isArray(d)) return d;
    var out = {};
    Object.keys(d).forEach(function (k) { if (keys.indexOf(k) < 0) out[k] = d[k]; });
    return out;
  }

  /* ── LE MIROIR ─────────────────────────────────────────────────────────────
   * opts.feature        nom de la fonctionnalité (doit être dans FEATURES,
   *                     functions/api/store.js)
   * opts.slug()         le magasin concerné, '' = ne rien synchroniser
   * opts.read()         le document local du magasin courant
   * opts.write(doc)     le remplacer + prévenir l'écran. NE DOIT PAS reprogrammer
   *                     de remontée : le miroir décide lui-même quand repousser.
   * opts.canPush()      optionnel — faux = ce document ne doit pas partir pour
   *                     l'instant (423 « held », marque « modifié » gardée)
   * opts.onPushed(doc)   optionnel — appelé quand le serveur a accepté `doc`
   * opts.merge(a, b)    optionnel — a = le nôtre, b = celui du serveur
   * opts.isEmpty(doc)   optionnel
   * opts.ask            optionnel : à ajouter à l'adresse de lecture, ce que cette page sait
   *                     lire en plus (`&former=1`, _team-former.js › teamView)
   * opts.onPulled(doc)  optionnel — appelé après une hydratation réussie
   * opts.localKey()     optionnel — SOUS QUEL NOM ce navigateur range la copie
   *                     que read()/write() manipulent. Voir LE SIGNET plus bas :
   *                     sans lui, deux copies locales du même magasin partagent
   *                     un seul signet de révision et l'une des deux se croit à
   *                     jour en portant l'autre version.
   */
  function attach(opts) {
    opts = opts || {};
    var feature = opts.feature;
    /* Un plan de salle peut venir d'une caisse appairée et se lit en HTML :
       ses ids et couleurs sont nettoyés avant d'atteindre l'écran
       (functions/api/_rules-floorplan-clean.js, copie dans floorplan-core.js). */
    if (feature === 'floorplan' && typeof opts.write === 'function') {
      var writePlan = opts.write;
      opts.write = function (doc) {
        try { if (doc && window.KiwiFloorCore && window.KiwiFloorCore.cleanPlan) window.KiwiFloorCore.cleanPlan(doc); } catch (_) {}
        return writePlan.apply(this, arguments);
      };
    }
    /* Ce que le miroir range n'est pas une saisie : pas d'alerte pour elle. */
    if (typeof opts.write === 'function') {
      var writeCopy = opts.write;
      opts.write = function () {
        mirrorWrites++;
        try { return writeCopy.apply(this, arguments); } finally { mirrorWrites--; }
      };
    }
    function heldEdited(edit) {
      var rows = heldFor(feature, slugOf()).filter(function (h) { return h.edit !== edit; });
      rows.forEach(function (h) { h.edit = edit; });
      if (rows.length) tellHeld(edit);
    }
    var merge = opts.merge || mergeDefault;
    /* Les fusions qui datent chaque ligne savent déjà qui est le plus récent. Le stock date ses
     * articles, pas ses quantités de départ (`stockOv`). */
    var own = OWN_VIEW[feature] || null, dated = DATED[feature] || null;
    var undated = !opts.merge || feature === 'stock' || !!dated;
    /* Le document tel que les autres écrans le voient : c'est lui qu'on compare. */
    function shared(d) {
      d = without(filledPart(d), own);
      if (!own || !d) return d;
      if (Array.isArray(d.tables)) d.tables = d.tables.map(function (t) { return without(t, ['status', 'since']); });
      if (Array.isArray(d.staff)) d.staff = d.staff.map(function (s) { return s && s.from === 'team' ? without(s, ['role']) : s; });
      return d;
    }
    /* La copie du serveur, avec la vue de cet écran et l'état qu'il donne à ses tables. */
    function withOwnView(doc, mine) {
      if (!own) return doc;
      var out = Object.assign({}, doc), live = Object.create(null);
      own.forEach(function (k) { if (mine[k] !== undefined) out[k] = mine[k]; });
      (Array.isArray(mine.tables) ? mine.tables : []).forEach(function (t) { if (idOf(t)) live[idOf(t)] = t; });
      if (Array.isArray(doc.tables)) out.tables = doc.tables.map(function (t) {
        var m = live[idOf(t)];
        if (!m) return t;
        var w = without(t, ['status', 'since']);
        ['status', 'since'].forEach(function (k) { if (m[k] !== undefined) w[k] = m[k]; });
        return w;
      });
      return out;
    }
    var empty = opts.isEmpty || emptyDefault;
    var slugOf = opts.slug || currentSlug;
    var localOf = typeof opts.localKey === 'function' ? opts.localKey : null;

    var views = PARTIAL_VIEWS[feature] || null;
    var st = { revs: Object.create(null), read: Object.create(null), partial: Object.create(null), sealed: Object.create(null), mem: Object.create(null), have: Object.create(null), mark: Object.create(null), base: Object.create(null), timer: null, busy: false,
               again: false, tries: 0, last: 0, retryN: 0, retryTimer: null, unsaved: false, edited: false, waiting: false, busyAt: 0, lastStatus: 0, lastError: '' };

    function on() { return !!(isReal() && feature && slugOf()); }

    /* ── LA COPIE QUI N'A PAS TENU SUR L'APPAREIL ─────────────────────────────
     * Stockage plein : la page tient la bonne copie, le disque garde une version
     * dépassée (venue-store.js › held). `opts.durable` le dit. Tant que c'est le cas, la
     * marque « modifié » reste en mémoire (`st.mem`) : sur le disque, elle ferait partir
     * l'ancienne copie au prochain chargement comme si c'était la saisie. Le signet finit
     * alors par « s » : la prochaine page prend la copie du serveur au lieu de croire la
     * sienne à jour, ou de la lui renvoyer. `st.have` : la révision que cette page tient. */
    function kept() { return typeof opts.durable === 'function' ? !!opts.durable() : !heldFor(feature, slugOf()).length; }
    function superseded(slug) { return !st.have[revKey(slug)] && /\|s$/.test(ls(revKey(slug)) || ''); }

    /* ── LE SIGNET DE RÉVISION ────────────────────────────────────────────────
     * « la copie que je tiens EST la révision N du serveur ». C'est ce signet qui
     * autorise pull() à ne rien faire quand il n'y a rien de nouveau.
     *
     * Il était rangé sous le seul slug du magasin. Or le slug désigne le magasin
     * CÔTÉ SERVEUR, pas la copie locale : le tableau de bord range la sienne sous
     * l'identifiant de venue (`kiwi:business:v1:v-amira-boutique`) et la caisse
     * sous le slug (`kiwi:business:v1:amira-boutique`) — deux enregistrements
     * distincts, un seul signet, dans le même navigateur. Le propriétaire
     * corrigeait donc son adresse au bureau ; la remontée estampillait le signet
     * « révision 2 » ; et la caisse, qui portait encore la révision 1, lisait ce
     * signet, se déclarait à jour et ne relisait plus JAMAIS — ni au retour sur
     * l'onglet, ni sur « Rafraîchir », ni au rechargement. Le comptoir imprimait
     * l'ancienne adresse indéfiniment, sans un mot.
     *
     * Le signet nomme donc maintenant la copie qu'il décrit. Les surfaces qui
     * rangeaient déjà leur copie sous le slug (le rapport journalier, le carnet
     * de clientes) gardent exactement leur clé : rien à re-synchroniser chez
     * elles. Un signet perdu ne coûte de toute façon qu'une réconciliation de
     * plus — jamais une donnée : pull() fusionne au lieu d'écraser. */
    function revKey(slug) {
      var lk = localOf ? String(localOf() || '') : '';
      return REV_PREFIX + feature + ':' + slug + (lk && lk !== slug ? '@' + lk : '');
    }
    /* La révision connue du serveur est PAR MAGASIN (et par copie locale, comme le
     * signet ci-dessous), pas un nombre unique : le même miroir sert tour à tour
     * plusieurs établissements d'un compte. Avec un seul `st.rev`, revenir sur un
     * magasin déjà lu proposait la révision de l'AUTRE comme `baseRev` — au mieux
     * un 409 pour rien, au pire une écriture acceptée parce que deux révisions se
     * trouvaient égales. */
    function revOf(slug) { return st.revs[revKey(slug)] || 0; }
    function setRevOf(slug, r) { st.revs[revKey(slug)] = r || 0; }
    function readRev(slug) { var n = parseInt(ls(revKey(slug)) || '0', 10); return n > 0 ? n : 0; }
    /* Le signet date son dernier contact : c'est ce qui permet de jeter les
       plus anciens d'abord quand le quota se referme, plutôt qu'au hasard. */
    function writeRev(slug, r) {
      var k = revKey(slug);
      var safe = kept();
      st.have[k] = safe ? 0 : (r || 0);
      lset(k, String(r || 0) + '|' + Date.now() + (!safe ? '|s' : views ? (st.partial[slug] ? '|p' : '|f') : ''));
      st.mark[slug] = ls(k);
    }
    /* La copie locale EST la révision `r`, entière. Un signet sans lettre vient d'une
     * version qui le posait aussi sur une copie partielle : on ne le croit plus. */
    function completeAt(slug, r) {
      if (st.have[revKey(slug)]) return st.have[revKey(slug)] === r && !st.partial[slug];
      if (superseded(slug)) return false;
      if (!views) return readRev(slug) === r;
      return readRev(slug) === r && /\|f$/.test(ls(revKey(slug)) || '');
    }
    /* Ce que cette page sait, ou ce qu'un autre onglet a rangé depuis dans la même copie. */
    function isPartial(slug) {
      if (!views) return false;
      var k = ls(revKey(slug));
      return !!st.partial[slug] || (k !== st.mark[slug] && /\|p$/.test(k || ''));
    }
    /* Fusion. Sur une copie partielle, un champ vidé par la vue n'est pas un champ effacé :
     * on garde celui du serveur, et une saisie en attente s'y ajoute. */
    function setBase(slug, doc) {
      if (!undated) return;
      st.base[revKey(slug)] = snapshot(without(without(doc, dated), own));
      if (ls(baseKey(slug))) keepBase(slug);
    }
    /* Jamais un document dont le serveur cache une partie, ni l'équipe : leurs codes et leurs
     * noms ne se rangent pas deux fois. */
    var keepsBase = undated && !views && feature !== 'team';
    function baseKey(slug) { return BASE_PREFIX + revKey(slug).slice(REV_PREFIX.length); }
    function keepBase(slug) {
      var b = st.base[revKey(slug)], text = '';
      if (!keepsBase || b === undefined) return;
      try { text = JSON.stringify(b) || ''; if (text.length <= BASE_MAX) { localStorage.setItem(baseKey(slug), text); return; } } catch (_) {}
      try { localStorage.removeItem(baseKey(slug)); } catch (_) {}
    }
    /* Page rouverte avec une saisie en attente : sa base l'attendait. */
    function readBase(slug) {
      if (!keepsBase || st.base[revKey(slug)]) return;
      try { var b = JSON.parse(ls(baseKey(slug)) || 'null'); if (b) st.base[revKey(slug)] = b; } catch (_) {}
    }
    function combine(mine, theirs, wasPartial, edited) {
      /* Ce qui diffère de la base est à nous, marqué « modifié » ou non. */
      if (undated) mine = refresh(mine, theirs, st.base[revKey(slugOf())]);
      var next = merge(mine, theirs);
      if (wasPartial && next && theirs) views.forEach(function (k) {
        if (theirs[k] == null) return;
        next[k] = edited && mine ? mergeDefault(mine[k], theirs[k]) : theirs[k];
      });
      return next;
    }

    /* ── LA REMONTÉE REFUSÉE ────────────────────────────────────────────────
     * Un 413 (document hors bornes) laissait la copie locale intacte — c'est la
     * bonne décision — puis PLUS RIEN. Le commentaire disait « on retentera » ;
     * personne ne retentait. Le commerçant posait son logo, le voyait dans son
     * aperçu, et son ticket de caisse ne changeait jamais.
     *
     * On garde donc une marque du refus, à côté du signet de révision. Elle
     * survit au rechargement, et le prochain contact avec le serveur repropose
     * le document : le jour où la borne serveur bouge, la copie en attente
     * repart toute seule, sans que le commerçant ait à ré-enregistrer ce qu'il
     * avait déjà enregistré. Une tentative par ouverture de page, pas plus. */
    function refusedKey(slug) { return 'kiwiDocRefused:v1:' + revKey(slug).slice(REV_PREFIX.length); }
    function markRefused(slug, why) { lset(refusedKey(slug), String(why || '1')); }
    function clearRefused(slug) { try { localStorage.removeItem(refusedKey(slug)); } catch (_) {} }
    function isRefused(slug) { return !!ls(refusedKey(slug)); }

    /* Une panne réseau n'est pas un refus applicatif, mais elle doit survivre au
     * rechargement de la page de la même façon. Sans cette marque, le signet de
     * révision reste égal au serveur et le prochain pull conclut à tort que la
     * copie locale (modifiée hors ligne) est déjà synchronisée. Le jeton change
     * à chaque modification : une réponse à un ancien POST ne peut donc pas
     * effacer la marque d'une saisie plus récente faite pendant son trajet. */
    function dirtyKey(slug) { return 'kiwiDocDirty:v1:' + revKey(slug).slice(REV_PREFIX.length); }
    function markDirty(slug) {
      var token = Date.now().toString(36) + ':' + Math.random().toString(36).slice(2);
      var k = dirtyKey(slug);
      delete st.mem[k];
      if (!kept()) {
        st.mem[k] = token;
        if (!ls(k) && readRev(slug)) writeRev(slug, readRev(slug));   // rien n'attend sur le disque : au prochain chargement, le serveur fait foi
        return token;
      }
      if (!ls(k) && !isRefused(slug)) keepBase(slug);
      if (lset(k, token)) return token;
      /* Pas même la place de la marque : le signet, un cache, lui laisse la sienne. */
      try { localStorage.removeItem(revKey(slug)); } catch (_) {}
      if (!lset(k, token)) st.mem[k] = token;
      return token;
    }
    function dirtyToken(slug) { return st.mem[dirtyKey(slug)] || ls(dirtyKey(slug)); }
    function clearDirty(slug, token) {
      var held = st.mem[dirtyKey(slug)];
      if (held && (!token || held === token)) {
        delete st.mem[dirtyKey(slug)]; token = null;   // elle contenait aussi ce qui attendait sur le disque
        heldEdited(false);
        if (opts.onHeldSent) { try { opts.onHeldSent(); } catch (_) {} }
      }
      try {
        if (!token || localStorage.getItem(dirtyKey(slug)) === token) {
          localStorage.removeItem(dirtyKey(slug));
          localStorage.removeItem(baseKey(slug));
        }
      } catch (_) {}
    }

    /* Lit la copie serveur et la réconcilie avec la locale. `first` = tout
     * premier contact pour ce magasin : c'est le SEUL cas où un document local
     * vide est remplacé en bloc (le navigateur neuf adopte l'établissement).
     * Ensuite on fusionne toujours, pour ne pas jeter ce qui vient d'être saisi
     * ici pendant l'aller-retour. */
    function pull(first) {
      var slug = slugOf();
      if (!on()) return Promise.resolve(false);
      /* Page rouverte : le signet dit que la copie rangée vient d'un échange, et rien n'attend. */
      if (undated && !st.base[revKey(slug)] && readRev(slug) && !dirtyToken(slug) && !isRefused(slug)) setBase(slug, opts.read());
      if (dirtyToken(slug) || isRefused(slug)) readBase(slug);
      var readFetch = feature === 'team' ? fetchDeadline : fetch, sentAt = Date.now(), askedLocked = dashboardLocked();
      return readFetch('/api/store?feature=' + encodeURIComponent(feature)
                   + '&merchant=' + encodeURIComponent(slug) + (opts.ask || ''),
                   { headers: { Accept: 'application/json' } })
        .then(function (r) {
          /* L'en-tête Date de la lecture sert d'horloge serveur à qui l'écoute (pressing-ops, r22). */
          if (r && r.ok && !r.kiwiAnnounced) { try { document.dispatchEvent(new CustomEvent('kiwi:api-response', { detail: { res: r, sentAt: sentAt } })); } catch (_) {} }
          if (feature === 'verticalops' && (!r || !r.ok)) throw new Error('credit-book-unavailable'); return (r && r.ok) ? r.json() : null; })
        .then(function (res) {
          // Le commerçant a changé de magasin pendant l'aller-retour : cette
          // réponse concerne un autre établissement, on la jette.
          if (!res && (slug === slugOf() ? askedLocked : !st.read[slugOf()])) rereadOpen(slugOf());   // refusée sous le verrou (charges, paie, dépenses), ou sous le nom d'attente alors que le vrai commerce est connu : elle se redemande
          if (!res || slug !== slugOf()) return false;
          st.read[slug] = 1;
          st.last = Date.now();

          var serverRev = +res.rev || 0;
          var reduced = !!(views && (res.redacted || res.partial)), wasPartial = isPartial(slug) || (!!views && !completeAt(slug, readRev(slug)));
          st.partial[slug] = reduced && !completeAt(slug, serverRev) ? 1 : 0;
          st.sealed[slug] = res.redacted ? 1 : 0;
          if (st.partial[slug] && (askedLocked || dashboardLocked())) rereadOpen(slug);
          if (wasPartial) first = true;   // une copie vide parce que cachée adopte celle du serveur
          var mayPush = !res.redacted;   // une vue expurgée : cette session ne réécrit pas le document, rien ne remonte d'ici
          var theirs = res.data;
          var mine = opts.read();
          var mineEmpty = empty(mine);
          var theirsEmpty = empty(theirs);

          if (theirsEmpty) {
            // Rien en ligne : c'est ce navigateur qui fait référence (sauf en vue opérateur).
            setRevOf(slug, serverRev);
            if (mayPush && !mineEmpty && !operatorLooking(slug)) push(0);
            return false;
          }
          setRevOf(slug, serverRev);
          /* Déjà à jour : notre dernière remontée EST ce que le serveur porte.
             Sauf si une remontée a été refusée : le signet dit alors « à jour »
             pour une copie que le serveur n'a jamais acceptée. On repropose. */
          if (!mineEmpty && (reduced ? !superseded(slug) && readRev(slug) === serverRev : completeAt(slug, serverRev))) {
            if (mayPush && (isRefused(slug) || dirtyToken(slug))) push(0, true);
            return false;
          }

          /* Vue opérateur, copie locale en retard : on prend le serveur tel quel,
             on ne remonte rien, et les marques d'une ancienne visite tombent. */
          var operatorCache = operatorLooking(slug) && !completeAt(slug, serverRev);
          if (operatorCache) { clearDirty(slug); clearRefused(slug); }
          var pendingTok = dirtyToken(slug), adopt = (first && mineEmpty) || operatorCache || (superseded(slug) && !pendingTok && !isRefused(slug)) || (opts.serverWins && (mineEmpty || (!pendingTok && !isRefused(slug)))); // serverWins : un réglage (fidélité) dont la copie locale n'a pas de saisie en attente n'est qu'un vieux cache ; le fusionner rendait l'ancien seuil au serveur toutes les 30 s (Amira Boutique, 21/11/2026)
          if (reduced && !mineEmpty && !operatorCache) adopt = false;   // une vue ne remplace jamais ce que l'appareil a déjà
          var next = adopt ? theirs : combine(mine, theirs, wasPartial && !reduced, !!pendingTok || isRefused(slug));
          /* La fusion n'apporte rien que le serveur n'ait déjà (seul l'ordre change, ou la
             vue de cet écran) : on prend sa copie et on ne remonte rien. Une saisie locale
             en attente (marque « modifié ») garde son ordre et part comme avant. */
          var calm = !adopt && !dirtyToken(slug) && sameContent(shared(next), shared(theirs));
          if (calm) next = withOwnView(theirs, next);
          setBase(slug, theirs);
          opts.write(next);
          if (views || mayPush || !dashboardLocked()) writeRev(slug, serverRev);   // avec sa lettre, entière ou partielle ; l'équipe lue sous le verrou n'en reçoit pas
          if (opts.onPulled) { try { opts.onPulled(next); } catch (_) {} }
          /* Notre fusion doit remonter — SAUF si elle n'a rien ajouté à ce que le
           * serveur porte déjà. Repousser une copie identique incrémente `rev`
           * pour rien, et surtout périme le signet de l'autre appareil : il
           * relit, refusionne, repousse, et les deux surfaces se renvoient
           * indéfiniment le même document à chaque retour d'onglet. Observé au
           * banc : une adresse propagée correctement faisait tout de même passer
           * la révision de 2 à 3 sans qu'un caractère ait changé. */
          if (!mayPush || (reduced && dashboardLocked())) return true;   // sous le verrou, l'écart se jugera sur la copie entière
          if (!adopt && !calm && !identical(next, theirs)) push(0);
          else if (!adopt && pendingTok) { clearDirty(slug, pendingTok); settleRetry(slug, { ok: true }); }
          return true;
        })
        .catch(function (error) { if (opts.onPullError) opts.onPullError(error); return false; });   // hors ligne → le local fait foi
    }

    /* Cette lecture s'est faite sous le verrou : elle se refait après le code, ou tout de
     * suite quand sa réponse n'arrive qu'une fois le tableau de bord ouvert. */
    function rereadOpen(slug) {
      if (dashboardLocked()) afterUnlock();
      else setTimeout(function () { if (slug === slugOf()) pull(true); }, 0);
    }

    /* Au déverrouillage : on relit d'abord (une lecture verrouillée rend un document
     * expurgé), puis la copie marquée « modifié » ne part que si elle diffère encore. */
    function afterUnlock() {
      if (st.waiting) return;
      st.waiting = true;
      window.addEventListener('kiwi:writes-open', function () {
        st.waiting = false;
        if (!on()) return;
        pull(!st.read[slugOf()] || isPartial(slugOf())).then(function () { if (on() && st.read[slugOf()] && !st.sealed[slugOf()] && dirtyToken(slugOf())) push(0, true); });   // toujours caché à cette session : rien à tenter
      }, { once: true });
    }

    /* Le module qui remonte une saisie passe ici ; les remontées du miroir lui-même (fusion,
     * reprise, relecture) appellent push() et restent « automatiques » : un refus ne se dit
     * qu'à celui qui vient de modifier quelque chose. */
    function pushEdit(delay, alreadyDirty) {
      if (!alreadyDirty && !dashboardLocked()) st.edited = true;
      if (!alreadyDirty) heldEdited(true);
      return push(delay, alreadyDirty);
    }

    function push(delay, alreadyDirty) {
      if (!on()) return;
      st.retryN = 0;
      if (st.retryTimer) { clearTimeout(st.retryTimer); st.retryTimer = null; }
      if (!alreadyDirty) markDirty(slugOf());
      schedulePush(delay, slugOf());
    }

    function schedulePush(delay, originSlug) {
      if (st.timer) clearTimeout(st.timer);
      var scheduledSlug = originSlug || slugOf();
      var timer = setTimeout(function () {
        if (st.timer === timer) st.timer = null;
        if (scheduledSlug !== slugOf()) return;
        pushNow();
      }, delay == null ? DEBOUNCE : delay);
      st.timer = timer;
    }

    function pushNow(o) {
      o = o || {};
      var explicit = !!o.explicit;
      if (!on()) return Promise.resolve({ ok: false, status: 403, error: 'disabled', rev: revOf(slugOf()) });
      if (dashboardLocked()) {
        if (!explicit && !dirtyToken(slugOf())) markDirty(slugOf());
        if (!explicit) afterUnlock();
        return Promise.resolve({ ok: false, status: 423, error: 'held', rev: revOf(slugOf()) });
      }
      /* Un document qui n'est pas en état de partir (opts.canPush) ne part pas :
       * remonter une copie qui a oublié une partie de ce que le serveur porte
       * l'EFFACERAIT là-bas. Ce n'est pas un échec : la marque « modifié » reste, et
       * c'est la fonctionnalité qui relance (push) quand le document est complet. */
      if (opts.canPush) {
        var allowed = true;
        try { allowed = !!opts.canPush(); } catch (_) { allowed = false; }
        if (!allowed) {
          if (!explicit && !dirtyToken(slugOf())) markDirty(slugOf());
          return Promise.resolve({ ok: false, status: 423, error: 'held', rev: revOf(slugOf()) });
        }
      }
      var slug = slugOf();
      var sentDirty = explicit ? null : (dirtyToken(slug) || markDirty(slug));
      var hasExplicitData = Object.prototype.hasOwnProperty.call(o, 'data');
      var requestedData = explicit && hasExplicitData ? snapshot(o.data) : null;
      var payloadData = hasExplicitData ? (explicit ? snapshot(o.data) : o.data) : opts.read();
      if (o && o.expectedRevisions && payloadData && typeof payloadData === 'object') {
        payloadData = Object.assign({}, payloadData, { _expectedRevisions: o.expectedRevisions });
      }
      // Règle 3 : jamais pousser avant d'avoir lu, sinon un navigateur neuf efface.
      if (!st.read[slug]) {
        if (!explicit) pull(true);
        return Promise.resolve({ ok: false, status: 409, error: 'unread', rev: revOf(slug) });
      }
      /* Rien à dire au serveur : le document est vide ET il n'y a encore aucune
       * ligne en face. Sans ce garde, la simple ouverture d'une page suffisait à
       * créer une ligne — celle de la valeur par défaut que le module vient de
       * matérialiser, que le commerçant n'a jamais choisie. Le prochain appareil
       * l'aurait alors reçue comme un vrai réglage. Un document vidé APRÈS coup
       * (rev > 0) passe, lui : c'est une suppression, pas un silence. */
      /* Explicit saves carry an intentional payload. A feature may define
       * isEmpty() around one primary collection (for example rooms), while a
       * section-only settings edit is still meaningful and must be posted. */
      if (!explicit && !revOf(slug) && empty(opts.read())) {
        clearDirty(slug, sentDirty);
        return Promise.resolve({ ok: true, status: 204, error: 'empty', rev: revOf(slug) });
      }
      if (st.busy && Date.now() - st.busyAt > SAVE_TIMEOUT + 5000) st.busy = false;
      if (st.busy) {
        if (!explicit) st.again = true;
        return Promise.resolve({ ok: false, status: 409, error: 'busy', rev: revOf(slug) });
      }
      st.busy = true;
      st.busyAt = Date.now();
      var sentPartial = isPartial(slug), sentBase = undated ? snapshot(without(payloadData, dated)) : null;   // une saisie faite pendant le trajet n'est pas dedans
      var controller = typeof AbortController === 'function' ? new AbortController() : null;
      var timeout;
      var request = Promise.resolve().then(function () { return fetch('/api/store', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          feature: feature, merchant: slug, baseRev: (o && o.baseRev != null) ? o.baseRev : revOf(slug), data: payloadData, partial: sentPartial || undefined,
        }),
        // L'onglet peut se fermer juste après une saisie : keepalive laisse la
        // requête partir quand même.
        keepalive: !!(o && o.keepalive),
        signal: controller ? controller.signal : undefined,
      }); })
        .then(function (r) {
          return r.json().then(function (j) { return { status: r.status, j: j }; })
            .catch(function () { return { status: r.status, j: null }; });
        })
        ;
      var timeoutResult = new Promise(function (resolve) {
        timeout = setTimeout(function () {
          if (controller) controller.abort();
          resolve({ timeout: true });
        }, SAVE_TIMEOUT);
      });
      return Promise.race([request, timeoutResult])
        .then(function (res) {
          if (res && res.timeout) {
            return { ok: false, status: 408, error: 'timeout', rev: revOf(slug) };
          }
          if (slug !== slugOf()) {
            return { ok: false, status: 409, error: 'tenant-switched', rev: revOf(slug) };
          }
          if (res.status === 200 && res.j && res.j.ok) {
            st.partial[slug] = sentPartial && revOf(slug) ? 1 : 0;   // acceptée d'une vue : le serveur a gardé le reste, pas nous
            setRevOf(slug, +res.j.rev || 0);
            writeRev(slug, revOf(slug));
            setBase(slug, sentBase);
            clearRefused(slug);
            /* Le serveur a ACCEPTÉ ce document : une fonctionnalité qui ne garde
               en local que ce que le serveur n'a pas sait désormais quoi lâcher. */
            if (opts.onPushed) { try { opts.onPushed(payloadData); } catch (_) {} }
            if (!explicit || identical(requestedData, opts.read())) clearDirty(slug, sentDirty || dirtyToken(slug));
            if (explicit && identical(requestedData, opts.read())) {
              if (st.timer) clearTimeout(st.timer);
              st.timer = null;
              st.again = false;
            }
            st.tries = 0;
            settleRetry(slug, { ok: true });
            return { ok: true, status: 200, rev: revOf(slug), data: (res.j && res.j.data != null) ? res.j.data : payloadData };
          }
          /* 413 : le document dépasse une borne du serveur. La copie locale est
             intacte, mais elle ne quittera JAMAIS cet appareil tant que rien ne
             change -- un silence qui se lit comme « c'est enregistré ». On le
             marque, on le retentera, et la surface qui sait parler au commerçant
             peut le lui dire. */
          if (res.status === 413) {
            var tooLarge = (res.j && res.j.why) || 'too-large';
            if (!explicit) markRefused(slug, tooLarge);
            if (opts.onRefused) {
              try { opts.onRefused(tooLarge); } catch (_) {}
            }
            return { ok: false, status: 413, error: tooLarge, rev: revOf(slug) };
          }
          // 409 : le serveur a bougé (ou a refusé un envoi vide). Il rend sa
          // copie -- on fusionne et on repropose, quelques fois au plus pour ne
          // jamais tourner en rond si l'autre appareil écrit en continu.
          /* Ce document appartient à un autre établissement (quarantaine
             serveur) : ne pas fusionner, ne pas retenter. On abandonne la copie
             locale au profit de celle du serveur, ou d'aucune. */
          if (res.status === 409 && res.j && res.j.error === 'foreign-document') {
            opts.write(res.j.data != null ? res.j.data : null);
            setRevOf(slug, +res.j.rev || 0);
            writeRev(slug, revOf(slug));
            clearDirty(slug, sentDirty || dirtyToken(slug));
            clearRefused(slug);
            return { ok: false, status: 409, error: 'foreign-document', rev: revOf(slug) };
          }
          if (res.status === 409) {
            if (!explicit && (!o || !o.noAutoMerge) && (!res.j || res.j.error !== 'room-conflict') && res.j && res.j.data && st.tries < 3) {
              st.tries++;
              var next = combine(opts.read(), res.j.data, isPartial(slug) && !res.j.partial, true);
              setBase(slug, res.j.data);
              opts.write(next);
              st.partial[slug] = views && res.j.partial ? 1 : 0;   // une réponse de conflit peut elle aussi n'être qu'une vue
              setRevOf(slug, +res.j.rev || 0);
              writeRev(slug, revOf(slug));
              if (opts.onPulled) { try { opts.onPulled(next); } catch (_) {} }
              st.again = true;
            }
            return { ok: false, status: 409, error: (res.j && res.j.error) || 'stale', rev: res.j && res.j.rev, data: res.j && res.j.data };
          }
          return { ok: false, status: res.status, error: (res.j && res.j.error) || 'save-failed', rev: revOf(slug) };
        })
        .catch(function (err) {
          /* hors ligne : la saisie reste, la remontée attendra */
          return { ok: false, status: 0, offline: true, error: String(err), rev: revOf(slug) };
        })
        .then(function (result) {
          clearTimeout(timeout);
          st.busy = false;
          if (result) { st.lastStatus = result.status || 0; st.lastError = result.ok ? '' : String(result.error || '').slice(0, 60); }
          /* Une remontée qui a ABOUTI ou ÉCHOUÉ pour de bon se dit (pas une pause voulue : held,
             busy, unread…) : l'écran du document peut alors prévenir le patron. */
          if (result && (result.ok === true || (result.ok === false && !/^(held|busy|unread|empty|disabled|tenant-switched|foreign-document)$/.test(String(result.error || ''))))) {
            /* `transient` : un échec que settleRetry() retente tout seul (réseau, délai, 5xx,
               conflit fusionné). L'écran ne prévient pas là-dessus, il attend `kiwi:doc-unsaved`. */
            try { window.dispatchEvent(new CustomEvent('kiwi:doc-push', { detail: { feature: feature, ok: result.ok === true, status: result.status || 0, transient: result.ok !== true && passingFailure(result), auto: !explicit && !st.edited, error: result.ok ? '' : String(result.error || '').slice(0, 60) } })); } catch (_) {}
          }
          if (result && (result.ok === true || !passingFailure(result)) && !st.again && !/^(busy|unread)$/.test(String(result.error || ''))) st.edited = false;
          if (st.again) {
            st.again = false;
            schedulePush(400, slug);
          } else if (!explicit) settleRetry(slug, result);
          return result;
        });
    }

    /* Retente une copie « modifiée » qui n'a pas pu partir, de plus en plus espacée et
     * un nombre borné de fois ; l'onglet qui revient, `online` et « Réessayer »
     * relancent ensuite. Un conflit métier (chambre déjà prise, refus) n'est pas
     * passager : il ne se retente pas tout seul. */
    function settleRetry(slug, result) {
      if (result && result.ok === true) {
        st.retryN = 0;
        if (st.retryTimer) { clearTimeout(st.retryTimer); st.retryTimer = null; }
        if (st.unsaved) { st.unsaved = false; announceUnsaved(false, ''); }
        return;
      }
      var r = result || {};
      var passing = passingFailure(r);
      if (!passing || !dirtyToken(slug) || st.retryTimer) return;
      if (st.retryN >= UNSAVED_AFTER - 1 && !st.unsaved) { st.unsaved = true; announceUnsaved(true, r.error); }
      if (st.retryN >= RETRY_DELAYS.length) return;
      var delay = RETRY_DELAYS[st.retryN++];
      st.retryTimer = setTimeout(function () {
        st.retryTimer = null;
        if (slug !== slugOf() || !on() || !dirtyToken(slug)) return;
        st.tries = 0;   // une nouvelle série de fusions sur 409
        pushNow();
      }, delay);
    }
    function passingFailure(r) { return r.status === 0 || r.status === 408 || r.status >= 500 || (r.status === 409 && r.error === 'stale'); }
    function announceUnsaved(unsaved, error) {
      try { window.dispatchEvent(new CustomEvent('kiwi:doc-unsaved', { detail: { feature: feature, unsaved: unsaved, error: String(error || '').slice(0, 60) } })); } catch (_) {}
    }
    function retryNow() {
      var slug = slugOf();
      if (!on() || !(dirtyToken(slug) || isRefused(slug))) return;
      st.tries = 0;
      push(0, true);
    }

    // Le magasin actif vient de changer (ou la page vient de s'ouvrir) : on lit
    // sa copie serveur une fois.
    function bind() {
      var slug = slugOf();
      if (!on() || st.read[slug]) return Promise.resolve(false);
      return pull(true);
    }

    /* Revenir sur l'onglet est le moment où l'on veut voir ce que l'AUTRE
     * appareil a fait — la caisse a encaissé pendant qu'on regardait ailleurs.
     * On relit, sans marteler le serveur. */
    document.addEventListener('visibilitychange', function () {
      if (document.visibilityState !== 'visible') return;
      if (on() && dirtyToken(slugOf())) { retryNow(); return; }
      if (!on() || Date.now() - st.last < COOLDOWN) return;
      pull(false);
    });

    /* `online` est le seul signal immédiat du navigateur après une coupure. Une
     * copie sale repart sans attendre une nouvelle saisie ni un aller-retour
     * d'onglet ; une copie propre relit simplement ce que les autres appareils
     * ont pu faire pendant la panne. Le POST garde baseRev, donc un serveur qui
     * a avancé répondra 409 et passera par la fusion normale. */
    window.addEventListener('online', function () {
      var slug = slugOf();
      if (!on()) return;
      if (dirtyToken(slug) || isRefused(slug)) retryNow();
      else pull(false);
    });
    window.addEventListener('kiwi:doc-retry', retryNow);

    // Une modification en attente ne doit pas mourir avec l'onglet.
    window.addEventListener('pagehide', function () {
      if (st.timer) { clearTimeout(st.timer); st.timer = null; pushNow({ keepalive: true }); }
    });

    var handle = {
      feature: feature,
      slug: slugOf,
      durable: typeof opts.durable === 'function',
      enabled: on,
      bind: bind,
      pull: pull,
      push: pushEdit,
      pushNow: pushNow,
      rev: function () { return revOf(slugOf()); },
      unsaved: function () { return st.unsaved; },
      save: function (data) { return pushNow({ explicit: true, noAutoMerge: true, data: snapshot(data) }); },
      flush: function () { if (st.timer) clearTimeout(st.timer); st.timer = null; return pushNow({ keepalive: true }); },
    };
    /* La copie tenue en mémoire vient d'être rangée : sa marque et son signet la suivent. */
    var markWas = null;
    handle.readAt = function () { return st.read[slugOf()] ? st.last : 0; };
    handle.keepMark = function (undo) {
      var d = dirtyKey(slugOf());
      if (!st.mem[d]) return true;
      try {
        if (!undo) { markWas = ls(d); localStorage.setItem(d, st.mem[d]); }
        else if (markWas) localStorage.setItem(d, markWas);
        else localStorage.removeItem(d);
        return true;
      } catch (_) { return false; }
    };
    handle.stored = function () {
      var slug = slugOf(), d = dirtyKey(slug), r = st.have[revKey(slug)];
      if (st.mem[d] && lset(d, st.mem[d])) delete st.mem[d];
      if (r) writeRev(slug, r);
    };
    handle.status = function () {
      var slug = slugOf();
      return { feature: feature, slug: slug, enabled: on(), read: !!st.read[slug], partial: isPartial(slug), rev: revOf(slug), dirty: !!dirtyToken(slug),
        refused: isRefused(slug), busy: st.busy, retries: st.retryN, retrying: !!st.retryTimer, unsaved: st.unsaved,
        lastStatus: st.lastStatus, lastError: st.lastError };
    };
    live.push(handle);
    return handle;
  }

  /* Tous les documents attachés dans cette page — plan de salle, classeur du
   * jour, etc. Le bouton « Rafraîchir » de la caisse les relit d'un coup : il
   * n'a pas à savoir lesquels existent sur ce métier-là. */
  var live = [];
  /* `only` : les noms reçus par la socket. Sans liste, tout est relu. */
  function pullAll(only) {
    var on = live.filter(function (h) { return h.enabled() && (!only || only.indexOf(h.feature) >= 0); });
    if (!on.length) return Promise.resolve(false);
    return Promise.all(on.map(function (h) {
      return h.pull(false).catch(function () { return false; });
    })).then(function (rs) { return rs.some(Boolean); });
  }

  /* Tout a-t-il été lu il y a moins de `ms` ? Une caisse qui s'ouvre vient de
   * lire chaque document : la déverrouiller une seconde plus tard ne les relit pas. */
  function readWithin(ms) {
    var on = live.filter(function (h) { return h.enabled(); });
    return on.length > 0 && on.every(function (h) { return Date.now() - h.readAt() < ms; });
  }

  /* Ne pas attendre d'être au bord du quota pour faire le ménage. Une fois par
     ouverture de page suffit à contenir la croissance d'une vue opérateur qui
     parcourt des centaines de commerces, et le travail en attente est
     préservé — voir reclaim(). */
  try { reclaim(REV_KEEP, true); } catch (_) {}

  window.KiwiCloudDoc = {
    attach: attach,
    /* Exposés pour les tests et pour une surface qui voudrait afficher l'état
       du stockage. `reclaim` ne touche jamais une copie non remontée. */
    _storage: { featureOf: featureOf,
      strict: function (write) { strict++; try { return write(); } finally { strict--; } },
      /* Les saisies que ni cet appareil ni le serveur n'ont encore : `true` si un miroir les envoie. */
      unsent: function () { return Object.keys(heldCopies).filter(function (k) { return heldCopies[k].edit; }).map(function (k) { return !!mirrorOf(heldCopies[k].feature); }); },
      reclaim: reclaim, keep: REV_KEEP, pending: pending, touchedAt: touchedAt },
    pullAll: pullAll, readWithin: readWithin,
    /* Diagnostic en lecture seule : l'état de remontée de chaque document de la page. */
    status: function () { return live.map(function (h) { return h.status(); }); },
    /* Relit seulement les documents nommés (la réception relit réservations et chambres). */
    pullFeatures: function (features) {
      return Promise.all(live.filter(function (h) { return h.enabled() && features.indexOf(h.feature) >= 0; })
        .map(function (h) { return h.pull(false).catch(function () { return false; }); }));
    },
    slugFor: slugFor,
    currentSlug: currentSlug,
    slugStore: slugStore,
    carryForward: carryForward,
    mergeDefault: mergeDefault,
    sameContent: sameContent,
    isEmpty: emptyDefault,
    isReal: isReal,
  };
})();
