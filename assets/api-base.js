/* Kiwi · api-base.js — le seul endroit où l'app native apprend où vit l'API.
 *
 * Sur le web ce fichier n'est PAS chargé (aucune page ne le référence) ; même
 * chargé, il ne fait rien tant que window.KIWI_API_BASE est vide et que la page
 * ne tourne pas dans Capacitor. Dans l'app (docs/roadmaps/KIWI_APP_PLAN.md §1.4),
 * l'origine est capacitor://localhost (iOS) ou https://localhost (Android) :
 * `/api/…` et `/auth/…` n'existent pas là. Plutôt que d'éditer 118 sites d'appel,
 * tools/build-app-www.mjs injecte ce script EN PREMIER dans chaque page du
 * bundle, et il enveloppe les cinq portes de sortie du navigateur :
 *
 *   fetch · XMLHttpRequest · EventSource · WebSocket · navigator.sendBeacon
 *
 * plus les liens <a href="/auth/…"> (déconnexion), pour préfixer toute URL
 * relative `/api/…` ou `/auth/…` — et les URL absolues que certains modules
 * construisent à partir de location.host (assets/live-socket.js fabrique
 * ws://localhost/api/live/socket) — par window.KIWI_API_BASE.
 *
 * Aucun autre fichier ne doit savoir qu'il tourne dans une app ; s'il en a
 * besoin, il lit window.KiwiApiBase.native.
 *
 * Cookies : dans l'app, CapacitorHttp (capacitor.config.ts) fait passer fetch et
 * XHR par URLSession/OkHttp et leur pot à cookies natif, donc le cookie de
 * session HttpOnly est « same-site » de leur point de vue. EventSource et
 * WebSocket, eux, ne sont PAS interceptés par CapacitorHttp — c'est le point à
 * mesurer sur l'appareil (plan §1.4, point ouvert). On pose `credentials:
 * 'include'` / `withCredentials` partout où on réécrit, pour le cas d'un bundle
 * testé dans un navigateur de bureau contre un déploiement (CORS, voir
 * functions/_middleware.js, origines app). */
(function () {
  'use strict';
  var w = typeof window !== 'undefined' ? window : null;
  if (!w) return;

  function detectNative() {
    try {
      var c = w.Capacitor;
      return !!(c && typeof c.isNativePlatform === 'function' && c.isNativePlatform());
    } catch (_) { return false; }
  }

  var native = detectNative();
  var base = '';
  try { base = String(w.KIWI_API_BASE || '').trim(); } catch (_) {}
  if (!base && native) base = 'https://kiwi-os.com';
  base = base.replace(/\/+$/, '');
  var wsBase = base.replace(/^http/i, 'ws');

  // `/api/me`, `/auth/login`, `/api/sale?x=1` — mais pas `/apiary` ni `/authors`.
  var PATH = /^\/(?:api|auth)(?:\/|\?|#|$)/;
  // Ce qu'un module fabrique depuis location : ws://localhost/api/…,
  // https://localhost:8787/api/…, capacitor://localhost/auth/… (URL.href).
  var ABS = /^(wss?|https?|capacitor|ionic):\/\/localhost(?::\d+)?(\/(?:api|auth)(?:\/|\?|#|$)[^]*)$/i;

  function rewrite(u) {
    if (!base || typeof u !== 'string') return u;
    if (PATH.test(u)) return base + u;
    var m = ABS.exec(u);
    if (m) return (/^wss?$/i.test(m[1]) ? wsBase : base) + m[2];
    return u;
  }

  w.KiwiApiBase = {
    native: native,
    base: base,
    url: rewrite,
    rewrites: function (u) { return rewrite(u) !== u; }
  };

  /* Le design 2027 (owner, 2026-11-18). Sur le web, le middleware pose
   * <html data-store-skin="2027"> sur la caisse, la cuisine et l'équipe ; l'app
   * sert ses pages depuis le bundle et ne passe jamais par lui, donc elle pose
   * la même marque ici, avant la tête de page qui la lit. Depuis le 2026-12-01
   * (owner : « classic till gets removed once and for all »), c'est la seule
   * caisse : plus d'interrupteur par commerce, plus de refus retenu par
   * l'appareil (l'ancienne clé est effacée au passage). Le tableau de bord
   * garde ses écrans (owner, 2026-10-27). tools/app-store-skin-test.mjs. */
  if (native) {
    var staffPage = /^\/kiwi-(?:caisse|cuisine|serveur)(?:\.html)?$/.test(String((w.location && w.location.pathname) || ''));
    try { w.localStorage.removeItem('kiwiAppStoreSkin2027'); } catch (_) {}
    if (staffPage) { try { w.document.documentElement.setAttribute('data-store-skin', '2027'); } catch (_) {} }
  }

  if (!base) return; // web — no-op absolu

  /* fetch ------------------------------------------------------------------ */
  if (typeof w.fetch === 'function') {
    var nativeFetch = w.fetch;
    w.fetch = function kiwiFetch(input, init) {
      var target = input, changed = false;
      try {
        if (typeof input === 'string') {
          target = rewrite(input); changed = target !== input;
        } else if (typeof URL !== 'undefined' && input instanceof URL) {
          var href = rewrite(input.href); changed = href !== input.href; if (changed) target = href;
        } else if (input && typeof input.url === 'string') {
          var nu = rewrite(input.url);
          if (nu !== input.url) { target = new Request(nu, input); changed = true; }
        }
      } catch (_) { target = input; changed = false; }
      if (changed) {
        init = init ? Object.assign({}, init) : {};
        if (!init.credentials) init.credentials = 'include';
      }
      var pending = nativeFetch.call(w, target, init);
      return native ? honourSignal(pending, (init && init.signal) || (input && input.signal)) : pending;
    };
  }

  /* Dans l'app, CapacitorHttp sert les POST/PUT/DELETE par URLSession/OkHttp et
   * ne lit jamais `signal` : un AbortController n'interrompait rien, et chaque
   * délai « 12 s puis file d'attente » (kitchen-relay, live-link) devenait une
   * attente de dix minutes sur un Wi-Fi sans Internet. On rend au signal son
   * contrat web : la promesse rejette en AbortError dès l'abandon. La requête
   * native peut finir en arrière-plan ; les serveurs sont idempotents par id. */
  function abortReason(signal) {
    var reason = signal && signal.reason;
    if (reason !== undefined && reason !== null) return reason;
    try { return new w.DOMException('The operation was aborted.', 'AbortError'); }
    catch (_) { var e = new Error('The operation was aborted.'); e.name = 'AbortError'; return e; }
  }
  function honourSignal(pending, signal) {
    if (!signal || typeof signal.addEventListener !== 'function') return pending;
    if (signal.aborted) return Promise.reject(abortReason(signal));
    return new Promise(function (resolve, reject) {
      function onAbort() { reject(abortReason(signal)); }
      signal.addEventListener('abort', onAbort, { once: true });
      Promise.resolve(pending).then(function (value) {
        signal.removeEventListener('abort', onAbort);
        resolve(value);
      }, function (error) {
        signal.removeEventListener('abort', onAbort);
        reject(error);
      });
    });
  }

  /* XMLHttpRequest (assets/platform-ops.js envoie les médias en XHR) ---------
   * Le préfixe se pose sur l'INSTANCE, pas sur le prototype. CapacitorHttp
   * (native-bridge.js, injecté avant toute page) remplace window.XMLHttpRequest
   * par une fabrique qui réécrit open/send sur le prototype partagé à chaque
   * construction : un patch de prototype n'y tenait pas, et l'URL relative
   * partait vers capacitor://localhost. Aucune photo choisie dans l'app iPhone
   * n'atteignait /api/media (17 novembre 2026). */
  var XHR = w.XMLHttpRequest;
  if (typeof XHR === 'function') {
    var PrefixedXHR = function PrefixedXMLHttpRequest() {
      var xhr = new XHR(), open = xhr.open;
      if (typeof open !== 'function') return xhr;
      xhr.open = function kiwiOpen(method, url) {
        var args = Array.prototype.slice.call(arguments), cross = false;
        try {
          var s = String(url), nu = rewrite(s);
          if (nu !== s) { args[1] = nu; cross = true; }
        } catch (_) {}
        var r = open.apply(xhr, args);
        if (cross) { try { xhr.withCredentials = true; } catch (_) {} }
        return r;
      };
      return xhr;
    };
    PrefixedXHR.prototype = XHR.prototype;
    // La fabrique de Capacitor ne porte pas les constantes : valeurs standard.
    ['UNSENT', 'OPENED', 'HEADERS_RECEIVED', 'LOADING', 'DONE'].forEach(function (k, i) {
      PrefixedXHR[k] = typeof XHR[k] === 'number' ? XHR[k] : i;
    });
    w.XMLHttpRequest = PrefixedXHR;
  }

  /* navigator.sendBeacon (assets/err-reporter.js → /api/error) -------------- */
  if (w.navigator && typeof w.navigator.sendBeacon === 'function') {
    var nativeBeacon = w.navigator.sendBeacon;
    try {
      w.navigator.sendBeacon = function kiwiBeacon(url, data) {
        var u; try { u = rewrite(String(url)); } catch (_) { u = url; }
        return nativeBeacon.call(w.navigator, u, data);
      };
    } catch (_) {}
  }

  /* EventSource --------------------------------------------------------------- */
  if (typeof w.EventSource === 'function') {
    var ES = w.EventSource;
    var KES = function EventSource(url, init) {
      var s = String(url), u = rewrite(s);
      if (u !== s) {
        init = init ? Object.assign({}, init) : {};
        if (init.withCredentials == null) init.withCredentials = true;
      }
      return init === undefined ? new ES(u) : new ES(u, init);
    };
    KES.prototype = ES.prototype;
    KES.CONNECTING = ES.CONNECTING; KES.OPEN = ES.OPEN; KES.CLOSED = ES.CLOSED;
    w.EventSource = KES;
  }

  /* WebSocket (assets/live-socket.js) ---------------------------------------- */
  if (typeof w.WebSocket === 'function') {
    var WS = w.WebSocket;
    var KWS = function WebSocket(url, protocols) {
      var u; try { u = rewrite(String(url)); } catch (_) { u = url; }
      return protocols === undefined ? new WS(u) : new WS(u, protocols);
    };
    KWS.prototype = WS.prototype;
    KWS.CONNECTING = WS.CONNECTING; KWS.OPEN = WS.OPEN; KWS.CLOSING = WS.CLOSING; KWS.CLOSED = WS.CLOSED;
    w.WebSocket = KWS;
  }

  /* Médias <img> / <video> / <audio> / <source> -------------------------------
   * Un produit, un plat, une chambre portent l'URL de leur photo telle que
   * l'envoi l'a rendue : `/api/media/<boutique>/<fichier>`. Sur le web elle se
   * résout contre kiwi-os.com ; dans l'app, contre capacitor://localhost, où
   * elle tombe sur un 404 du bundle — la vignette affichait le petit carré « ? »
   * alors que la même photo s'affichait dans le navigateur (ticket #0140). Ces
   * éléments ne passent par aucune des portes ci-dessus : le navigateur les
   * charge seul. On réécrit donc l'attribut, à l'insertion et à chaque
   * changement (une caisse repeint ses cartes en innerHTML). L'URL réécrite est
   * absolue, donc ne correspond plus au motif : pas de boucle. La route
   * /api/media est publique en lecture, aucun cookie n'est nécessaire. */
  var MEDIA_ATTRS = { IMG: ['src'], VIDEO: ['src', 'poster'], AUDIO: ['src'], SOURCE: ['src'] };
  function fixMedia(el) {
    var attrs = el && el.tagName && MEDIA_ATTRS[el.tagName];
    if (!attrs) return;
    for (var i = 0; i < attrs.length; i++) {
      var v = el.getAttribute(attrs[i]);
      if (!v) continue;
      var nu = rewrite(v);
      if (nu !== v) el.setAttribute(attrs[i], nu);
    }
  }
  function fixMediaTree(node) {
    if (!node || node.nodeType !== 1) return;
    fixMedia(node);
    if (node.querySelectorAll) {
      var list = node.querySelectorAll('img,video,audio,source');
      for (var i = 0; i < list.length; i++) fixMedia(list[i]);
    }
  }
  if (w.document && typeof w.MutationObserver === 'function') {
    var MEDIA_WATCH = { childList: true, subtree: true, attributes: true, attributeFilter: ['src', 'poster'] };
    var mediaObserver = new w.MutationObserver(function (records) {
      for (var i = 0; i < records.length; i++) {
        var r = records[i];
        if (r.type === 'attributes') fixMedia(r.target);
        else for (var j = 0; j < r.addedNodes.length; j++) fixMediaTree(r.addedNodes[j]);
      }
    });
    var watchMedia = function () {
      try {
        fixMediaTree(w.document.documentElement);
        mediaObserver.observe(w.document.documentElement, MEDIA_WATCH);
      } catch (_) {}
    };
    /* Les tuiles 2027 (assets/kit) dessinent leurs photos dans un shadow root,
     * que l'observateur du document ne voit pas : dans l'app, la photo du
     * commerçant partait vers capacitor://localhost, échouait, et la tuile
     * retombait sur la photo de la bibliothèque Kiwi (Jon's Burgers, 18 déc.
     * 2026). Chaque racine est observée à sa création, avant son contenu. */
    var ElementProto = w.Element && w.Element.prototype, attachShadow = ElementProto && ElementProto.attachShadow;
    if (typeof attachShadow === 'function') {
      ElementProto.attachShadow = function () {
        var shadow = attachShadow.apply(this, arguments);
        try { mediaObserver.observe(shadow, MEDIA_WATCH); } catch (_) {}
        return shadow;
      };
    }
    // api-base.js is the first script of <head>: documentElement exists, the body does not yet.
    if (w.document.documentElement) watchMedia();
    else w.document.addEventListener('DOMContentLoaded', watchMedia, { once: true });
  }
  w.KiwiApiBase.fixMedia = fixMediaTree;

  /* Liens <a href="/auth/logout"> : une navigation vers capacitor://localhost/auth/…
   * tomberait sur un 404 du bundle. On fait l'appel en arrière-plan puis on
   * revient à l'écran d'accueil de l'app. Les liens /api/… (exports) s'ouvrent
   * en absolu. Capture, pour passer avant les délégations de clic des pages. */
  function closestAnchor(el) {
    while (el && el !== w.document) {
      if (el.tagName === 'A' && el.getAttribute && el.getAttribute('href')) return el;
      el = el.parentNode;
    }
    return null;
  }
  if (w.document && typeof w.document.addEventListener === 'function') {
    w.document.addEventListener('click', function (e) {
      if (e.defaultPrevented || e.button !== 0) return;
      var a = closestAnchor(e.target);
      if (!a) return;
      var href = a.getAttribute('href');
      if (!PATH.test(href)) return;
      e.preventDefault();
      if (/^\/auth\/logout(?:[?#]|$)/.test(href)) {
        var done = function () { try { w.location.replace('/'); } catch (_) {} };
        try {
          w.fetch(href, { credentials: 'include', redirect: 'manual' }).then(done, done);
        } catch (_) { done(); }
        return;
      }
      try { w.open(rewrite(href), '_blank'); } catch (_) {}
    }, true);
  }
})();
