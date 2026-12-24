/* KiwiLive — la socket qui remplace l'attente, pas le sondage.
 *
 * Ce que ce fichier NE fait PAS, et c'est le point le plus important : il ne
 * transporte aucune donnée et ne met à jour aucun écran. Il reçoit « ça a
 * bougé » et appelle la fonction de rafraîchissement que la page utilisait
 * déjà — pollEmployeeFloor() sur la caisse, pollServiceSync() sur le serveur.
 * Le chemin des données, ses droits et ses garde-fous restent identiques. On
 * n'a supprimé que le temps mort entre le changement et la relecture.
 *
 * D'où le repli, qui est gratuit : sans socket, les setInterval d'origine
 * tournent comme avant. La socket ne fait qu'AJOUTER des relectures plus tôt.
 * Binding absent, réseau coupé, proxy d'entreprise qui mange le WebSocket : la
 * caisse continue de fonctionner exactement comme aujourd'hui.
 *
 * KiwiLiveSocket.live() dit si une socket est réellement ouverte. La caisse s'en sert
 * pour espacer son sondage d'une seconde — et seulement tant que la socket
 * tient. À la première coupure, elle revient à la seconde toute seule, sans
 * qu'on ait rien à défaire.
 */
(function () {
  'use strict';

  /* On regroupe les pokes. Une caisse qui publie l'état de six tables déclenche
   * six écritures et donc six pokes ; il n'en faut qu'une relecture. */
  var COALESCE_MS = 400;

  /* Trois ouvertures ratées d'affilée passent sur un repli d'une minute. Un
   * WebSocket ne peut pas lire le code HTTP du refus : binding absent (503),
   * droits refusés (403) et proxy hostile se présentent tous comme une fermeture
   * immédiate. On évite donc la boucle courte sans condamner un poste ouvert
   * pendant un déploiement ou une coupure Wi-Fi à rester dégradé jusqu'au prochain
   * rechargement. */
  var MAX_COLD_FAILURES = 1;
  var COLD_RETRY_MS = 30 * 60000;

  /* Reconnexion — seulement après une socket qui avait bien vécu. */
  var BACKOFF = [2000, 5000, 15000, 30000];

  /* Cloudflare coupe une socket inactive. On envoie un battement bien avant. */
  var PING_MS = 50000;

  var sock = null;
  var opened = false;      // socket effectivement ouverte à l'instant
  var everOpened = false;  // au moins une ouverture réussie depuis le début
  var coldFailures = 0;
  var attempt = 0;
  var subs = [];
  var coalesceTimer = null;
  var pingTimer = null;
  var retryTimer = null;
  var cfg = null;
  var ticketPending = false;
  /* Jusqu'à quand un refus tient. Une horloge et pas seulement le minuteur :
   * mettre la socket en pause (onglet caché, rythme calme) annule le minuteur,
   * et le refus ne doit pas s'oublier avec lui. */
  var refusedUntil = 0;
  /* Le concentrateur dit QUEL sujet a bougé (functions/api/_live.js) : on le
   * garde le temps du regroupement et on le passe au réveil. `blind` : une
   * socket qui vient de s'ouvrir, ou un message sans nom, ne sait pas ce qu'elle
   * a manqué, et ce réveil-là concerne tout le monde. */
  var heard = {}, blind = false;
  function hear(data) {
    var name = '';
    try { name = String(JSON.parse(data).feature || ''); } catch (_) {}
    if (name) heard[name] = 1; else blind = true;
    /* Une annonce prouve que le magasin travaille : elle lève le rythme calme,
     * qui refuserait sinon pendant dix minutes la relecture qu'elle demande. */
    if (name && window.KiwiPoll && window.KiwiPoll.hint) window.KiwiPoll.hint('live');
  }

  function notify() {
    coalesceTimer = null;
    var features = blind ? null : Object.keys(heard);
    heard = {}; blind = false;
    /* source: 'socket' : le rafraîchissement complet de la caisse espace ces
     * réveils-là (assets/caisse-refresh.js), pas ceux d'un geste local. */
    try { document.dispatchEvent(new CustomEvent('kiwi:request-wake', { detail: { source: 'socket', features: features } })); } catch (_) {}
    /* Les abonnés suivent la salle et la file. Une annonce de stock seule
     * (chaque vente en fait une) leur ferait relire la salle pour rien. */
    if (features && features.every(function (n) { return n === 'catalog' || n === 'movements'; })) return;
    for (var i = 0; i < subs.length; i++) {
      try { subs[i](); } catch (_) { /* un abonné qui casse n'en bloque pas d'autres */ }
    }
  }

  function schedule() {
    if (coalesceTimer) return;
    coalesceTimer = setTimeout(notify, COALESCE_MS);
  }

  /* Le rythme commun (KiwiPoll) sait si les changements arrivent tout seuls. */
  function tell(open) { var p = window.KiwiPoll; if (p && p.pushed) p.pushed(open); }

  /* Le stock qui suit la vente (assets/live-stock.js) n'a de sens que ligne
   * ouverte, et seuls la caisse et le tableau de bord l'affichent. Chargé d'ici :
   * la page de la caisse est au plafond de balises <script>. */
  var stockAsked = false;
  function followStock() {
    if (stockAsked || !cfg || !/^(caisse|dashboard)$/.test(cfg.role)) return;
    stockAsked = true;
    try {
      var s = document.createElement('script');
      s.src = '/assets/live-stock.js?v=2';
      document.head.appendChild(s);
    } catch (_) { /* sans lui, le stock se relit à son rythme d'avant */ }
  }

  function cleanup() {
    tell(false);
    if (pingTimer) { clearInterval(pingTimer); pingTimer = null; }
    opened = false;
    sock = null;
  }

  function retry(coldWait) {
    if (retryTimer || !cfg) return;
    var wait = coldWait || BACKOFF[Math.min(attempt, BACKOFF.length - 1)];
    if (!coldWait) attempt++;
    else refusedUntil = Date.now() + coldWait;
    retryTimer = setTimeout(function () { retryTimer = null; open(); }, wait);
  }

  /* LE TICKET AVANT LA SOCKET (Browse, 5 déc. 2026). Dans l'app iPad, fetch
   * passe par le pot à cookies natif d'iOS, le WebSocket non : il partait sans
   * cookie et le serveur le refusait (401) à chaque fois. On demande donc
   * d'abord, par fetch, un ticket d'une minute (GET /api/live/ticket, même règle
   * que la socket) et on le joint à l'adresse. Sur le web, où le cookie part
   * aussi, le ticket ne change rien.
   * Ticket refusé (401/403) : c'est un refus à froid, la socket n'est même pas
   * tentée. Route absente (404, déploiement en cours) ou réseau muet : on ouvre
   * comme avant, sans ticket. */
  /* RYTHME CALME (magasin neuf, sans activité depuis sept jours, ou compte de
   * test après trente minutes) : la ligne RESTE ouverte. Elle s'y fermait, et
   * un écran que personne ne touche attendait jusqu'à dix minutes la première
   * vente (24 déc. 2026). Une socket endormie ne coûte presque rien. Seule la
   * démonstration ('off') n'en ouvre jamais. */
  function demo() { return !!window.KiwiPoll && window.KiwiPoll.mode() === 'off'; }
  function open() {
    if (demo()) return;
    if (sock || ticketPending || !cfg || document.hidden) return;
    if (typeof WebSocket === 'undefined') return;
    if (typeof fetch !== 'function') { connect(''); return; }
    var asked = cfg;
    ticketPending = true;
    fetch('/api/live/ticket?merchant=' + encodeURIComponent(cfg.merchant) + '&role=' + encodeURIComponent(cfg.role),
      { credentials: 'same-origin', cache: 'no-store' })
      .then(function (r) {
        if (r.status === 401 || r.status === 403) return { refused: true };
        return r.ok ? r.json().catch(function () { return {}; }) : {};
      }, function () { return {}; })
      .then(function (j) {
        ticketPending = false;
        if (cfg !== asked) { open(); return; }   // magasin changé pendant la demande : le ticket du nouveau
        if (sock || document.hidden) return;
        if (j && j.refused) { coldFailures++; retry(COLD_RETRY_MS); return; }
        connect(j && typeof j.ticket === 'string' ? j.ticket : '');
      });
  }

  function connect(ticket) {
    var proto = location.protocol === 'https:' ? 'wss://' : 'ws://';
    var url = proto + location.host + '/api/live/socket'
      + '?merchant=' + encodeURIComponent(cfg.merchant)
      + '&role=' + encodeURIComponent(cfg.role)
      + (ticket ? '&ticket=' + encodeURIComponent(ticket) : '');

    var ws;
    try { ws = new WebSocket(url); } catch (_) { retry(COLD_RETRY_MS); return; }
    sock = ws;

    ws.onopen = function () {
      opened = true;
      tell(true);
      everOpened = true;
      coldFailures = 0;
      attempt = 0;
      pingTimer = setInterval(function () {
        try { ws.send('ping'); } catch (_) {}
      }, PING_MS);
      /* Une socket qui vient de s'ouvrir a pu manquer des changements pendant
       * qu'elle était absente. On relit une fois, tout de suite. */
      blind = true;
      schedule();
      followStock();
    };

    ws.onmessage = function (ev) {
      if (ev.data === 'pong') return;
      hear(ev.data);
      schedule();
    };

    ws.onclose = function () {
      var wasOpen = opened;
      cleanup();
      if (wasOpen || everOpened) { retry(); return; }
      /* Fermée sans jamais s'être ouverte : refus, pas panne. */
      coldFailures++;
      if (coldFailures >= MAX_COLD_FAILURES) { retry(COLD_RETRY_MS); return; }
      retry();
    };

    ws.onerror = function () { /* onclose suit toujours */ };
  }

  /* Un retour réseau ou un poste qu'on rouvre est une preuve plus fraîche
   * qu'un refus : on annule le repli long et on tente tout de suite, sans
   * multiplier les sockets si l'ancienne vit encore (force).
   * Un simple réveil (un geste, une vente, un changement de rythme) ne lève
   * PAS un refus : chez Browse ces réveils tombaient sans arrêt et rouvraient
   * la socket refusée au lieu d'attendre ses trente minutes. */
  function wake(force) {
    if (!cfg || sock || ticketPending) return;
    if (force !== true && Date.now() < refusedUntil) return;
    if (retryTimer) { clearTimeout(retryTimer); retryTimer = null; }
    refusedUntil = 0;
    coldFailures = 0;
    attempt = 0;
    open();
  }
  function pauseSocket() {
    if (retryTimer) { clearTimeout(retryTimer); retryTimer = null; }
    if (sock) { sock.onclose = null; try { sock.close(1000); } catch (_) {} }
    cleanup();
  }
  document.addEventListener('kiwi:poll-mode', function () {
    if (demo()) pauseSocket(); else wake();
  });
  try {
    window.addEventListener('online', function () { wake(true); });
    document.addEventListener('kiwi:request-wake', function () { wake(); });
  } catch (_) {}
  try {
    document.addEventListener('visibilitychange', function () {
      if (document.visibilityState === 'visible') wake(true); else pauseSocket();
    });
  } catch (_) {}

  /* Keep the wake-up socket separate from assets/live-link.js. That module
   * deliberately owns `window.KiwiLive` for the durable sales ledger. Sharing
   * the same name made whichever deferred script ran last erase the other's
   * API; in caisse that killed the repeating table poll after its first tick. */
  window.KiwiLiveSocket = {
    /* Abonne fn aux changements du commerçant. Le premier appel ouvre la
     * socket ; les suivants ne font qu'ajouter un abonné. Un changement de
     * commerçant (caisse ré-appairée) rouvre proprement. */
    on: function (merchant, role, fn) {
      if (!merchant || typeof fn !== 'function') return;
      var next = { merchant: String(merchant), role: String(role || '') };
      /* Même commerce, même rôle : on garde `cfg`. open() compare l'objet pour
       * savoir si son ticket est encore demandé ; un second on() pendant ce temps
       * jetait le ticket reçu, et personne n'ouvrait la ligne (24 déc. 2026). */
      if (!cfg || cfg.merchant !== next.merchant || cfg.role !== next.role) {
        if (cfg) this.stop();
        cfg = next;
      }
      if (subs.indexOf(fn) === -1) subs.push(fn);
      /* La salle de la caisse rappelle on() à CHAQUE tour (une seconde). Tant
       * qu'un repli est armé, on le laisse courir : avant le 5 déc. 2026 ce
       * rappel rouvrait la socket refusée une fois par seconde (Browse). */
      if (!retryTimer && Date.now() >= refusedUntil) open();
    },

    /* true seulement tant qu'une socket est réellement ouverte. Sert aux pages
     * qui veulent espacer leur sondage — et le reprendre dès la coupure. */
    live: function () { return !!opened; },

    stop: function () {
      if (retryTimer) { clearTimeout(retryTimer); retryTimer = null; }
      if (coalesceTimer) { clearTimeout(coalesceTimer); coalesceTimer = null; }
      if (sock) { try { sock.close(1000); } catch (_) {} }
      cleanup();
      subs = [];
      cfg = null;
      attempt = 0;
      coldFailures = 0;
      refusedUntil = 0;
      everOpened = false;
    },
  };
})();
