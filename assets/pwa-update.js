/* Kiwi — safe update notice for long-lived dashboard, caisse and Serveur tabs.
 * A new worker may control the app, but JavaScript already running in an open
 * service cannot replace itself. Never force-reload during a payment: announce
 * the update and let the operator refresh at a safe moment.
 *
 * Deux garde-fous d'expérience (2026-08) :
 *  · Premier chargement du jour : la mise à jour arrive dans les toutes
 *    premières secondes, avant le moindre geste de l'opérateur — on recharge
 *    en silence au lieu de lui demander de cliquer sur une page qu'il vient
 *    à peine d'ouvrir. Une seule fois par onglet, jamais après un geste.
 *  · « Rafraîchir » attend que le nouveau worker contrôle la page avant de
 *    recharger ; recharger trop tôt resservait l'ancien shell depuis le
 *    cache et l'avis revenait une deuxième fois. Un clic, un rechargement. */
(function () {
  'use strict';

  var shown = false;
  var shownAt = 0;   /* quand l'avis est apparu : la caisse le rapporte (heartbeat) */
  var reg = null;
  var interacted = false;
  var born = Date.now();
  /* La page avait-elle déjà un worker aux commandes à son ouverture ? Sur une
     première visite, non : le worker s'installe, fait clients.claim(), et
     `controllerchange` part alors que rien n'a changé (le shell servi est
     déjà le plus récent). Ce n'est pas une mise à jour, et la prendre pour
     une rechargeait la page une seconde fois (2026-10-12). */
  var hadController = false;
  try { hadController = !!(navigator.serviceWorker && navigator.serviceWorker.controller); } catch (_) {}

  /* Le moindre geste (toucher, clavier) marque la page comme « en cours
     d'usage » : plus aucun rechargement silencieux possible ensuite. */
  try {
    ['pointerdown', 'keydown'].forEach(function (ev) {
      window.addEventListener(ev, function () { interacted = true; }, { capture: true, passive: true });
    });
  } catch (_) {}

  function markRefreshed() {
    try { sessionStorage.setItem('kiwiSwRefreshedAt', String(Date.now())); } catch (_) {}
  }
  /* Vrai dans les 10 s qui suivent un rechargement déclenché ici : les
     événements résiduels du worker ne doivent pas re-montrer l'avis. */
  function justRefreshed() {
    try { return (Date.now() - Number(sessionStorage.getItem('kiwiSwRefreshedAt') || 0)) < 10000; } catch (_) { return false; }
  }

  /* Recharge la page une fois le NOUVEAU worker aux commandes. Recharger
     avant la prise de contrôle ressort l'ancien shell — c'était la cause
     du double avis. Secours à 1,5 s si l'activation ne vient pas. */
  function refresh(button) {
    if (button) { button.disabled = true; button.style.opacity = '.65'; }
    var waiting = null;
    try { waiting = reg && reg.waiting; } catch (_) {}
    var done = false;
    function go() { if (done) return; done = true; markRefreshed(); window.location.reload(); }
    if (waiting && navigator.serviceWorker) {
      try { waiting.postMessage({ type: 'SKIP_WAITING' }); } catch (_) {}
      navigator.serviceWorker.addEventListener('controllerchange', go, { once: true });
      setTimeout(go, 1500);
    } else {
      go();
    }
  }

  /* Mise à jour invisible : page plus jeune que 45 s, jamais touchée, et pas
     déjà auto-rechargée dans cet onglet (garde anti-boucle). */
  function silentReload() {
    if (interacted || (Date.now() - born) > 45000) return false;
    try {
      if (sessionStorage.getItem('kiwiSwAutoReloaded')) return false;
      sessionStorage.setItem('kiwiSwAutoReloaded', '1');
    } catch (_) { return false; }
    refresh(null);
    return true;
  }

  var COPY = {
    fr: { ready: 'Nouvelle version prête', go: 'Rafraîchir', aria: 'Nouvelle version de Kiwi prête. Rafraîchir maintenant.' },
    en: { ready: 'New version ready', go: 'Refresh', aria: 'A new version of Kiwi is ready. Refresh now.' },
    ar: { ready: 'إصدار جديد جاهز', go: 'تحديث', aria: 'إصدار جديد من كيوي جاهز. حدّث الآن.' }
  };
  function copy() {
    var l = '';
    try { l = document.documentElement.lang || localStorage.getItem('kiwiLang') || ''; } catch (_) {}
    l = String(l || 'fr').slice(0, 2).toLowerCase();
    return COPY[l] || COPY.fr;
  }

  /* Material Symbols « refresh » (Outlined, assets/icons/material/refresh.svg,
     copied so the pill needs no icon runtime): the pill used a Unicode arrow
     character, which each platform drew its own way. */
  var REFRESH_ICON = '<svg viewBox="0 -960 960 960" width="16" height="16" fill="currentColor" aria-hidden="true" focusable="false" style="flex:none"><path d="M480-160q-134 0-227-93t-93-227q0-134 93-227t227-93q69 0 132 28.5T720-690v-110h80v280H520v-80h168q-32-56-87.5-88T480-720q-100 0-170 70t-70 170q0 100 70 170t170 70q77 0 139-44t87-116h84q-28 106-114 173t-196 67Z"/></svg>';

  /* Is a modal, a sheet or the code screen showing? The pill sat at the very
     top of the stack, bottom-centre, over the footer of every modal: over
     « Ajouter le membre », and on the till over the buttons of its sheets.
     It now waits behind them and comes back when they close. The till keeps
     its dialogs in the page and toggles them, so presence is not enough:
     only one that is laid out, visible and clickable counts. */
  function dialogUp() {
    var list = document.querySelectorAll('.kiwi-backdrop, [aria-modal="true"], dialog[open]');
    for (var i = 0; i < list.length; i++) {
      var el = list[i];
      if (!el.getClientRects().length) continue;
      var cs = window.getComputedStyle(el);
      /* Not opacity: a backdrop is still fading in when it is first seen. */
      if (cs.visibility === 'hidden' || cs.pointerEvents === 'none') continue;
      return true;
    }
    return false;
  }
  /* The dashboard's phone tab bar (mobile.css, up to 860 px) owns the bottom
     edge. Centred there, the pill sat on « Vendre », the button a merchant
     reaches for most, after every deploy until they refreshed. While a bar
     is showing, the pill rides 12 px above the whole bottom cluster: the
     bar, the day-report chip on its left and the activation pill on its
     right. The caisse, Serveur and the employee portal have no bar and
     keep the bottom edge. */
  var BASE_BOTTOM = 'max(18px,var(--kiwi-safe-bottom, env(safe-area-inset-bottom)))';
  function shows(el) {
    if (!el || !el.getClientRects().length) return false;
    var cs = window.getComputedStyle(el);
    return cs.display !== 'none' && cs.visibility !== 'hidden';
  }
  function floorTop() {
    if (!shows(document.querySelector('.kw-tabbar'))) return 0;
    var top = 0, list = document.querySelectorAll('.kw-tabbar, .kcl-chip, .kiwi-entitlement-pill');
    for (var i = 0; i < list.length; i++) {
      if (!shows(list[i])) continue;
      var t = list[i].getBoundingClientRect().top;
      if (t > 0 && t < window.innerHeight && (!top || t < top)) top = t;
    }
    return top;
  }
  function keepClear(button) {
    var queued = false;
    function sync() {
      queued = false;
      var hide = dialogUp();
      button.style.opacity = hide ? '0' : '1';
      button.style.visibility = hide ? 'hidden' : 'visible';
      button.style.pointerEvents = hide ? 'none' : 'auto';
      if (hide) button.setAttribute('aria-hidden', 'true'); else button.removeAttribute('aria-hidden');
      var top = floorTop();
      button.style.bottom = top ? Math.max(18, Math.round(window.innerHeight - top + 12)) + 'px' : BASE_BOTTOM;
    }
    function queue() { if (!queued) { queued = true; (window.requestAnimationFrame || setTimeout)(sync); } }
    sync();
    try {
      new MutationObserver(queue).observe(document.body || document.documentElement, {
        childList: true, subtree: true, attributes: true, attributeFilter: ['class', 'hidden', 'open', 'aria-modal']
      });
    } catch (_) {}
    window.addEventListener('transitionend', queue, true);
    window.addEventListener('animationend', queue, true);
    window.addEventListener('resize', queue);
  }

  function show() {
    if (shown || document.getElementById('kiwi-update-ready')) return;
    if (justRefreshed()) return;
    if (silentReload()) return;
    shown = true;
    shownAt = Date.now();
    var button = document.createElement('button');
    button.id = 'kiwi-update-ready';
    button.type = 'button';
    /* In the operator's language (the page's own <html lang>, which the
       dashboard, the caisse and Serveur each set), and on one line: on a
       phone the French copy used to wrap into a three-line pill. */
    var t = copy();
    button.setAttribute('aria-label', t.aria);
    button.innerHTML = REFRESH_ICON + '<span style="white-space:nowrap">' + t.ready + '</span><strong style="white-space:nowrap">' + t.go + '</strong>';
    /* a page with its own look gives the notice its colours (--up-*); everywhere else they are these */
    button.style.cssText = [
      'position:fixed', 'left:50%', 'bottom:' + BASE_BOTTOM,
      'transform:translateX(-50%)', 'z-index:2147483000', 'display:flex',
      'align-items:center', 'gap:10px', 'max-width:calc(100vw - 32px)',
      'padding:12px 16px', 'border:1px solid var(--up-line,rgba(125,242,176,.45))',
      'border-radius:999px', 'background:var(--up-bg,#053B2C)', 'color:var(--up-ink,#F7F5F0)',
      'box-shadow:var(--up-shade,0 14px 36px rgba(5,59,44,.32))',
      'font:600 14px/1.2 "Inter Tight",system-ui,sans-serif', 'cursor:pointer',
      'transition:opacity 160ms ease,visibility 160ms'
    ].join(';');
    var strong = button.querySelector('strong');
    if (strong) strong.style.cssText = 'color:var(--up-go,#7DF2B0);font-weight:700;white-space:nowrap';
    button.addEventListener('click', function () { refresh(button); });
    (document.body || document.documentElement).appendChild(button);
    keepClear(button);
  }

  function watch(registration) {
    if (!registration || !navigator.serviceWorker) return;
    reg = registration;
    if (registration.waiting && navigator.serviceWorker.controller) show();
    registration.addEventListener('updatefound', function () {
      var worker = registration.installing;
      if (!worker) return;
      worker.addEventListener('statechange', function () {
        if (worker.state === 'installed' && navigator.serviceWorker.controller) show();
      });
    });
    /* Un changement de contrôleur n'annonce une mise à jour que si un autre
       worker contrôlait déjà la page. */
    if (hadController) navigator.serviceWorker.addEventListener('controllerchange', show, { once: true });
    poll(registration);
  }

  /* Le navigateur ne cherche une nouvelle version qu'en chargeant une page. Une
     caisse reste ouverte des jours sans navigation : celle de Santos Store
     tournait encore, le 21 octobre au soir, le code d'avant le correctif du
     matin. On demande toutes les 30 minutes, au retour sur l'onglet et au
     retour du réseau. La mise à jour trouvée s'annonce par l'avis ci-dessus ;
     rien ne recharge la page pendant un encaissement. */
  var POLL_MS = 30 * 60000;
  var polling = false;
  var lastCheck = Date.now();
  function check() {
      if (window.KiwiPoll && (window.KiwiPoll.mode() === 'off'
      || (window.KiwiPoll.mode() === 'quiet' && Date.now() - lastCheck < 600000))) return;
    if (!reg || shown || document.visibilityState === 'hidden') return;
    lastCheck = Date.now();
    try {
      var p = reg.update();
      if (p && p.catch) p.catch(function () {});
    } catch (_) {}
  }
  function poll(registration) {
    if (polling || !registration) return;
    polling = true;
    try {
      var t = setInterval(check, POLL_MS);
      if (t && t.unref) t.unref();
      document.addEventListener('visibilitychange', function () {
        if (document.visibilityState === 'visible' && Date.now() - lastCheck > 5 * 60000) check();
      });
      window.addEventListener('online', check);
    } catch (_) {}
  }

  window.KiwiPWAUpdate = { watch: watch, show: show, check: check, POLL_MS: POLL_MS,
    readySince: function () { return shown ? shownAt : 0; } };
})();

/* ═══════════════════════════════════════════════════════════════════════════
 * A stray tap never throws work away (till and waiter app)
 *
 * Browse, 29 Dec 2026: « tu touches par erreur un bout de l'écran, la fenêtre
 * se ferme et tu dois tout reprendre à zéro ». Every window of the till and of
 * the waiter app closes on a tap beside it. That stays true for a window
 * nobody has touched; once something was typed in it (or chosen, for the
 * windows in CHOICES), the tap beside it does nothing and its own button
 * closes it. The closing report never closes that way.
 *
 * One listener in the capture phase, ahead of each window's own: no window
 * has to know about it. The kit's sheets (assets/kit/overlays.js) live in
 * their shadow root and carry their own rule. The dashboard loads this file
 * too and keeps its own windows as they are.
 * ═══════════════════════════════════════════════════════════════════════════ */
(function () {
  'use strict';
  var VEIL = '.modal-veil,.cloture-veil,.drawer-veil,.cf-veil,.vc-veil,.ozs-veil,.bq-tr-veil,.blp-veil,.kc-credit-veil';
  var ALWAYS = '#cloture-modal,#bq-cloture,#mz-cloture';
  /* Windows built up tap by tap: a choice is work, like a typed word. */
  var CHOICES = '.opt-veil,#opt-modal,#formula-modal,#split-modal,#refund-modal,#handover-modal,#void-reason-modal';
  var WAY_OUT = /cancel|close|annul|ferm|retour|continue|إلغاء|إغلاق/i;
  var worked = new WeakMap();   /* window → the observer that forgets it once closed */

  function here() { return !!document.getElementById('cash-modal'); }   /* the till and the waiter app */
  function shown(v) {
    return v.isConnected && !v.hidden && getComputedStyle(v).display !== 'none' &&
      (!v.__byClass || v.classList.contains('is-open'));
  }
  function mark(v) {
    if (worked.has(v)) return;
    v.__byClass = v.classList.contains('is-open');
    var o = new MutationObserver(function () { if (!shown(v)) { o.disconnect(); worked.delete(v); } });
    o.observe(v, { attributes: true, attributeFilter: ['class', 'hidden', 'style'] });
    worked.set(v, o);
  }
  /* A window without a visible way out keeps closing on the tap: nobody is trapped. */
  function hasWayOut(v) {
    return Array.prototype.some.call(v.querySelectorAll('button,a,[role="button"]'), function (b) {
      if (!b.getClientRects().length) return false;
      var said = b.id + ' ' + b.className + ' ' + b.textContent + ' ' + (b.getAttribute('aria-label') || '');
      for (var i = 0; i < b.attributes.length; i++) if (b.attributes[i].name.indexOf('data-') === 0) said += ' ' + b.attributes[i].name + ' ' + b.attributes[i].value;
      return WAY_OUT.test(said);
    });
  }
  function typed(e) {
    var f = e.target;
    if (!e.isTrusted || !here() || !f.closest || !f.matches('input:not([type="search"]),textarea,select')) return;
    var v = f.closest(VEIL);
    if (v) mark(v);
  }
  document.addEventListener('input', typed, true);
  document.addEventListener('change', typed, true);
  document.addEventListener('click', function (e) {
    var el = e.target;
    if (!el || !el.matches || !here()) return;
    if (!el.matches(VEIL)) {
      var v = el.closest(CHOICES);
      if (v && e.isTrusted && el.closest('button,label,[role="button"],[role="radio"],[role="checkbox"]')) mark(v);
      return;
    }
    if (!(worked.has(el) || el.matches(ALWAYS)) || !hasWayOut(el)) return;
    e.stopPropagation();
    e.preventDefault();
  }, true);
})();
