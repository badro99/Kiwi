(function () {
  'use strict';

  const waiting = [];
  let lead = null;
  let released = false;
  let fallbackTimer = null;

  /* « Cette page n'a pas encore le droit d'écrire. » Posé sur <html> dès l'arrivée, retiré au
   * déverrouillage, suivi de l'événement `kiwi:writes-open`. cloud-doc.js et merchant-config.js
   * le lisent : /api/store et /api/config ne sont pas retenus par le 423 ci-dessous. */
  const page = document.documentElement;
  page.setAttribute('data-kiwi-locked', '');

  function introFinished() {
    const lock = document.querySelector('[data-kiwi-lock]');
    const greet = document.querySelector('[data-kiwi-greet]');
    if (lock && lock.isConnected && getComputedStyle(lock).display !== 'none') return false;
    if (greet && greet.isConnected) return false;
    return document.readyState !== 'loading' && !!document.body;
  }

  function drain() {
    if (released) return;
    released = true;
    page.removeAttribute('data-kiwi-locked');
    if (fallbackTimer) clearTimeout(fallbackTimer);
    window.dispatchEvent(new Event('kiwi:writes-open'));

    const next = () => {
      const callback = waiting.shift();
      if (!callback) return;
      try { callback(); } catch (error) { setTimeout(() => { throw error; }, 0); }
      scheduleNext();
    };
    const scheduleNext = () => {
      if (!waiting.length) return;
      if (window.requestIdleCallback) requestIdleCallback(next, { timeout: 1500 });
      else setTimeout(next, 80);
    };
    openHome();
    scheduleNext();
  }

  function check() {
    if (!released && introFinished()) drain();
  }

  function arm() {
    if (released) return;
    check();
    if (!released && !fallbackTimer) fallbackTimer = setTimeout(() => { fallbackTimer = null; arm(); }, 10000);
  }

  /* `home` : le premier rendu de l'accueil. Il passait à son tour dans la file, derrière le stock,
     l'équipe et les notifications, chacun attendant un instant libre : la page s'ouvrait sans ses
     chiffres. Il part avec la page (showApp, dashboard.html), le reste attend la fin du bonjour. */
  function whenUnlocked(callback, home) {
    if (typeof callback !== 'function') return;
    if (released) { setTimeout(callback, 0); return; }
    if (home) lead = callback; else waiting.push(callback);
    arm();
  }
  function openHome() {
    const run = lead;
    lead = null;
    if (run) try { run(); } catch (error) { setTimeout(() => { throw error; }, 0); }
  }

  window.KiwiDashboardBoot = { whenUnlocked, isUnlocked: () => released || introFinished() };
  window.addEventListener('kiwi:home-ahead', openHome);   // code accepté, porte encore fermée
  window.addEventListener('kiwi:app-shown', openHome);
  window.addEventListener('kiwi:dashboard-unlocked', drain, { once: true });
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', arm, { once: true });
  else arm();
})();

/* Vue opérateur (?op=1&merchant=X) : la page parle du commerce X, et de lui
 * seul. Un navigateur qui a servi de caisse garde son appairage
 * (kiwiPairedVenue, kiwiPaired) ; six modules du tableau de bord (catalogue,
 * clients, rapports du jour, documents, opérations, quarantaine) le lisent
 * avant le commerce à l'écran. Santos, 19 nov. 2026 : la vue opérateur de
 * Santos interrogeait aussi le catalogue, les clients, les rapports et la
 * fidélité d'Amira Boutique, appairée un jour sur ce poste. Sur CETTE page,
 * l'appairage se lit vide ; rien n'est effacé, la caisse du poste reste
 * appairée. Chargé tôt et sans defer : avant tout module qui lit le stockage. */
(function () {
  'use strict';
  try {
    const q = new URLSearchParams(location.search);
    if (q.get('op') !== '1' || !q.get('merchant')) return;
    const hidden = new Set(['kiwiPairedVenue', 'kiwiPaired']);
    const store = window.localStorage, get = Storage.prototype.getItem;
    Storage.prototype.getItem = function (key) {
      return this === store && hidden.has(String(key)) ? null : get.apply(this, arguments);
    };
  } catch (_) {}
})();

/* L'écran de code se voit avant que son script (dashboard.html) soit arrivé : deux secondes en 4G,
 * la première fois. Ce qu'on tapait alors tombait dans un champ caché : aucun point à l'écran, et
 * retaper ne faisait rien, le champ étant plein. D'ici là, un doigt sur l'écran ouvre le clavier et
 * chaque chiffre se voit ; le script reprend la saisie où elle en est. */
(function () {
  'use strict';
  function early(e) { return !window.__kiwiLock && e.target && e.target.closest && e.target.closest('[data-kiwi-lock]'); }
  document.addEventListener('click', function (e) {
    var lock = early(e);
    if (!lock || e.target.closest('a,button')) return;
    var field = lock.querySelector('[data-kiwi-pin-input]');
    if (field) field.focus();
  });
  /* « Ouvrir la caisse » : tant que lock-till.js n'est pas là, c'est un lien nu, qui ouvre la
     dernière caisse de ce navigateur, peut-être celle d'un autre commerce. Le doigt attend la fin
     de la première vague (assets/pages/dashboard-startup.js), puis joue. */
  var till = null, arrived = false;
  window.addEventListener('click', function (e) {
    var link = !arrived && e.target && e.target.closest && e.target.closest('.kiwi-lock-caisse');
    if (!link) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    till = link;
  }, true);
  document.addEventListener('DOMContentLoaded', function () {
    arrived = true;
    if (till && till.isConnected) till.click();
    till = null;
  }, { once: true });
  document.addEventListener('input', function (e) {
    var lock = early(e);
    if (!lock) return;
    var n = String(e.target.value || '').replace(/\D/g, '').length;
    lock.querySelectorAll('.kiwi-pin-cell').forEach(function (cell, i) {
      cell.classList.toggle('is-filled', i < n);
      cell.classList.toggle('is-active', i === n);
      cell.textContent = i < n ? '•' : '';
    });
  });
})();

/* Kiwi · le tableau de bord face à son verrou serveur (ici plutôt que dans son
 * propre fichier : le tableau de bord est à son plafond de balises <script>).
 *
 * Le serveur verrouille la session du compte à chaque chargement du tableau de
 * bord (functions/auth/_dashboard-lock.js) : tant que le code n'est pas tapé,
 * les routes du tableau de bord répondent 423 { error: 'locked' }. Ce fichier,
 * chargé en tête de page avant tout autre appel :
 *   · RETIENT une requête qui reçoit ce 423 pendant que l'écran de code est
 *     levé, et la REJOUE dès que le serveur a rouvert (réponse « unlocked » de
 *     /api/pin/verify ou /api/pin/face). L'appelant ne voit jamais le 423 : il
 *     reçoit la vraie réponse, un peu plus tard. Deux GET identiques en attente
 *     n'en font qu'un (un sondeur toutes les 5 s ne s'empile pas) ;
 *   · RECHARGE la page quand un 423 arrive alors que le tableau de bord était
 *     ouvert : la session a été reverrouillée ailleurs (un autre onglet chargé,
 *     un déverrouillage hors ligne que le serveur n'a pas vu). Recharger rejoue
 *     l'écran de code, comme assets/idle-lock.js ;
 *   · signe ses appels X-Kiwi-Surface: dashboard, pour que le serveur réponde
 *     423 au tableau de bord du compte plutôt que de le servir comme la console
 *     d'un opérateur dont le cookie traîne dans le même navigateur ;
 *   · dans l'app native, dont la page est embarquée et ne passe pas le
 *     middleware, demande le verrou lui-même (POST /api/pin/lock) avant de laisser
 *     partir un code ou Face ID.
 * Rien de tout cela sur une vue portée (?op= / ?merchant=, la console). */
(function () {
  'use strict';
  var w = window;
  if (w.__kiwiDashLockOn || typeof w.fetch !== 'function') return;
  w.__kiwiDashLockOn = true;

  var inner = w.fetch;
  var DOOR = { '/api/pin/verify': 1, '/api/pin/face': 1 };
  var waiting = [];
  var shared = {};
  var open = false;
  var served = false;
  var reloading = false;

  function scoped() {
    try { var p = new URLSearchParams(location.search); return p.has('op') || p.has('merchant'); } catch (_) { return false; }
  }
  function nativeShell() {
    try { return !!(w.Capacitor && w.Capacitor.isNativePlatform && w.Capacitor.isNativePlatform()); } catch (_) { return false; }
  }
  var own = !scoped();

  function urlOf(input) {
    return typeof input === 'string' ? input : (input && typeof input.url === 'string') ? input.url : String(input || '');
  }
  /* Le chemin d'une API de ce site, sinon ''. */
  function apiPath(input) {
    try {
      var u = new URL(urlOf(input), location.href);
      /* protocole + hôte, pas origin : sous capacitor:// l'origine se lit « null ». */
      if (u.protocol !== location.protocol || u.host !== location.host || u.pathname.indexOf('/api/') !== 0) return '';
      return u.pathname;
    } catch (_) { return ''; }
  }
  function methodOf(input, init) {
    return String((init && init.method) || (input && typeof input === 'object' && input.method) || 'GET').toUpperCase();
  }
  function signed(input, init) {
    var base = (init && init.headers) || (input && typeof input === 'object' && input.headers) || undefined;
    var h = new Headers(base);
    h.set('X-Kiwi-Surface', 'dashboard');
    var out = {};
    for (var k in init) if (Object.prototype.hasOwnProperty.call(init, k)) out[k] = init[k];
    out.headers = h;
    return out;
  }

  /* L'app native verrouille elle-même ; un code ou Face ID attend ce verrou,
     sinon un déverrouillage rapide pourrait arriver avant lui et être annulé. */
  var locked = (own && nativeShell())
    ? inner('/api/pin/lock', { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json', Accept: 'application/json', 'X-Kiwi-Surface': 'dashboard' }, body: '{}' })
      .then(function () {}, function () {})
    : Promise.resolve();

  function release() {
    var q = waiting;
    waiting = [];
    shared = {};
    for (var i = 0; i < q.length; i++) { try { q[i](); } catch (_) {} }
    served = true;
    try { w.dispatchEvent(new Event('kiwi:server-unlocked')); } catch (_) {}
    shopOpen();
  }
  /* Le serveur répond : ce que l'accueil va montrer part pendant le bonjour (sales-history.js,
     live-link.js). À la première visite, le code est accepté avant que la page sache quel commerce
     elle ouvre ; l'annonce repart quand identity.js l'a installé, juste après son événement. */
  function shopOpen() { try { w.dispatchEvent(new Event('kiwi:shop-open')); } catch (_) {} }
  document.addEventListener('kiwi-identity', function () { if (served) setTimeout(shopOpen, 0); });
  /* Un rechargement au plus par minute et par onglet : un écran qui se lèverait
     tout seul à chaque chargement (l'assistant d'installation passait par-dessus
     la porte) rechargerait sinon en boucle. Dans la minute, le rechargement
     attend la fin de la minute ; la requête, elle, attend dans la file. (Pas de
     __kiwiLock.show() : la porte est retirée du DOM une fois ouverte.) */
  var RELOAD_KEY = 'kiwiDashLockReloadAt';
  var RELOAD_GAP = 60000;
  /* On part déjà vers une autre adresse : le serveur verrouille dès qu'il la sert, et cette page,
     qui vit encore un instant, l'apprenait et se rechargeait par-dessus le départ (1er janv. 2027).
     Si le départ n'a pas lieu (un fichier téléchargé), elle se recharge cinq secondes après. */
  var leftAt = 0, LEAVING = 5000;
  w.addEventListener('beforeunload', function () { leftAt = Date.now(); });
  function relock() {
    if (reloading) return;
    reloading = true;
    var wait = 0;
    try {
      var last = Number(sessionStorage.getItem(RELOAD_KEY) || 0);
      var since = Date.now() - last;
      if (since >= 0 && since < RELOAD_GAP) wait = RELOAD_GAP - since;
    } catch (_) {}
    setTimeout(function again() {
      var since = Date.now() - leftAt;
      if (since >= 0 && since < LEAVING) { setTimeout(again, LEAVING - since); return; }
      try { sessionStorage.setItem(RELOAD_KEY, String(Date.now())); } catch (_) {}
      try { location.reload(); } catch (_) {}
    }, wait);
  }
  /* Le délai d'une lecture (15 s d'habitude) court pendant que l'écran de code est levé : un
     code tapé après lui faisait partir une requête déjà annulée, et la tuile disait « À
     actualiser » alors que le serveur avait la réponse. Une LECTURE rejouée reçoit un délai
     neuf ; une écriture garde le signal de son appelant. */
  function afresh(input, init) {
    if (!((init && init.signal) || (input && typeof input === 'object' && input.signal))) return init;
    var out = {};
    for (var k in init) if (Object.prototype.hasOwnProperty.call(init, k)) out[k] = init[k];
    out.signal = typeof AbortSignal !== 'undefined' && AbortSignal.timeout ? AbortSignal.timeout(30000) : null;
    return out;
  }
  /* Rejouée par w.fetch : une réponse encore verrouillée se remet en attente. */
  function hold(input, init) {
    var read = methodOf(input, init) === 'GET';
    var key = read ? 'GET ' + urlOf(input) : '';
    /* La carte relance sa publication (1 s, 2 s, 4 s…) tant qu'elle n'a pas de réponse : la
       même carte n'attend qu'une fois. Elle porte sa révision, la rejouer une fois suffit.
       Aucune autre écriture : deux encaissements au même corps sont deux encaissements. */
    if (!key && apiPath(input) === '/api/menu' && init && typeof init.body === 'string') key = 'MENU ' + init.body;
    if (key && shared[key]) return shared[key].then(function (r) { return r.clone(); });
    var p = new Promise(function (resolve, reject) {
      waiting.push(function () { w.fetch(input, read ? afresh(input, init) : init).then(resolve, reject); });
    });
    if (!key) return p;
    shared[key] = p;
    return p.then(function (r) { return r.clone(); });
  }
  function sawUnlock(res) {
    try {
      res.clone().json().then(function (j) { if (j && j.unlocked === true) release(); }, function () {});
    } catch (_) {}
  }

  w.addEventListener('kiwi:dashboard-unlocked', function () { open = true; });

  w.fetch = function (input, init) {
    var path = own ? apiPath(input) : '';
    if (!path) return inner(input, init);
    init = signed(input, init);
    var send = DOOR[path] ? locked.then(function () { return inner(input, init); }) : inner(input, init);
    return send.then(function (res) {
      if (!res) return res;
      if (DOOR[path]) { sawUnlock(res); return res; }
      if (res.status !== 423) return res;
      return res.clone().json().then(function (j) {
        if (!j || j.error !== 'locked') return res;
        if (open) relock();
        return hold(input, init);
      }, function () { return res; });
    });
  };

  w.KiwiDashLock = { ready: locked, pending: function () { return waiting.length; } };
})();
