/* Kiwi (owner app) — PWA registration, install affordance, offline banner,
 * standalone detection. Registers the shared root service worker (/kiwi-sw.js).
 * FR-only injected UI (matches caisse-pwa.js); no data-action / data-i18n. */
(function () {
  'use strict';
  // App native (Capacitor) : pas de service worker ni de bouton « Installer » —
  // le bundle embarqué est versionné par la release (docs/roadmaps/KIWI_APP_PLAN.md §1.4).
  if (window.Capacitor && typeof window.Capacitor.isNativePlatform === 'function' && window.Capacitor.isNativePlatform()) return;

  // Standalone (installed) detection → body.standalone gates the native layer.
  function isStandalone() {
    return (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) ||
           window.navigator.standalone === true;
  }
  function markStandalone() {
    if (isStandalone() && document.body) document.body.classList.add('standalone');
  }
  if (document.readyState !== 'loading') markStandalone();
  else document.addEventListener('DOMContentLoaded', markStandalone);

  // Register the shared root service worker.
  if ('serviceWorker' in navigator) {
    window.addEventListener('load', function () {
      navigator.serviceWorker.register('/kiwi-sw.js?v=674').then(function (reg) {
        try { reg.update(); } catch (_) {}
        if (window.KiwiPWAUpdate) window.KiwiPWAUpdate.watch(reg);
      }).catch(function () {});
    });
  }

  // Install affordance — lives in the sidebar instead of floating over cards.
  var deferred = null;
  window.addEventListener('beforeinstallprompt', function (e) {
    e.preventDefault(); deferred = e; renderInstallCard();
  });

  var COPY = {
    fr: {
      eyebrow: 'APPLICATION KIWI', title: 'Kiwi, toujours à portée de main.',
      body: 'Installez votre tableau de bord pour un accès rapide, même avec une connexion instable.',
      quick: 'Accès rapide', offline: 'Prêt hors ligne', install: 'Installer Kiwi',
      installed: 'Kiwi est installée', hint: 'Ouvrez le menu du navigateur puis choisissez « Installer Kiwi ».'
    },
    en: {
      eyebrow: 'KIWI APP', title: 'Kiwi, always within reach.',
      body: 'Install your dashboard for faster access, even when your connection is unreliable.',
      quick: 'Quick access', offline: 'Offline ready', install: 'Install Kiwi',
      installed: 'Kiwi is installed', hint: 'Open your browser menu and choose “Install Kiwi”.'
    },
    ar: {
      eyebrow: 'تطبيق KIWI', title: 'Kiwi في متناول يدك دائماً.',
      body: 'ثبّت لوحة التحكم للوصول السريع حتى عندما يكون الاتصال غير مستقر.',
      quick: 'وصول سريع', offline: 'يعمل دون اتصال', install: 'تثبيت Kiwi',
      installed: 'تم تثبيت Kiwi', hint: 'افتح قائمة المتصفح ثم اختر «تثبيت Kiwi».'
    }
  };

  function language() {
    var l = window.KiwiI18n && window.KiwiI18n.getLang && window.KiwiI18n.getLang();
    return l === 'en' || l === 'ar' ? l : 'fr';
  }

  function renderInstallCard() {
    var wrap = document.querySelector('[data-upsell]');
    if (!wrap) return;
    var c = COPY[language()] || COPY.fr;
    var installed = isStandalone();
    wrap.className = 'upsell kiwi-app-install-card' + (installed ? ' is-installed' : '');
    wrap.innerHTML =
      '<div class="kiwi-install-head"><span class="kiwi-install-mark" aria-hidden="true">' +
        '<img src="assets/kiwi-favicon-new.svg" alt="" width="18" height="18">' +
      '</span><span class="t">' + c.eyebrow + '</span></div>' +
      '<h4>' + c.title + '</h4>' +
      '<p>' + c.body + '</p>' +
      '<div class="kiwi-install-benefits"><span><i></i>' + c.quick + '</span><span><i></i>' + c.offline + '</span></div>' +
      '<button type="button" data-pwa-install' + (installed ? ' disabled' : '') + '>' +
        (installed
          ? '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12l4 4L19 6"/></svg>'
          : '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v12m0 0l-5-5m5 5l5-5M5 21h14"/></svg>') +
        '<span>' + (installed ? c.installed : c.install) + '</span>' +
      '</button>';
  }

  function install() {
    if (isStandalone()) return;
    if (!deferred) {
      window.alert((COPY[language()] || COPY.fr).hint);
      return;
    }
    deferred.prompt();
    deferred.userChoice.finally(function () {
      deferred = null;
      renderInstallCard();
    });
  }

  document.addEventListener('click', function (e) {
    if (!e.target.closest('[data-pwa-install]')) return;
    install();
  });

  window.addEventListener('appinstalled', function () {
    deferred = null;
    if (document.body) document.body.classList.add('standalone');
    renderInstallCard();
  });

  function bindVenue() {
    if (!window.KiwiVenue || typeof window.KiwiVenue.subscribe !== 'function') {
      setTimeout(bindVenue, 40);
      return;
    }
    window.KiwiVenue.subscribe(renderInstallCard);
    renderInstallCard();
  }
  window.addEventListener('kiwi:langchange', renderInstallCard);
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', bindVenue);
  else bindVenue();

  /* La croix de la carte : le patron qui ne veut pas installer la ferme, et
     elle reste fermée sur cet appareil (kiwiInstallCardOff). Deux fichiers
     dessinent la carte (ici et venues.js) : un observateur remet la croix
     après chaque rendu, une classe sur <html> la cache. */
  var OFF_KEY = 'kiwiInstallCardOff';
  var CLOSE = { fr: 'Masquer', en: 'Hide', ar: 'إخفاء' };
  function cardOff() { try { return localStorage.getItem(OFF_KEY) === '1'; } catch (_) { return false; } }
  function applyOff() { if (cardOff()) document.documentElement.classList.add('kiwi-install-off'); }
  function addClose() {
    var wrap = document.querySelector('[data-upsell]');
    if (!wrap || !wrap.classList.contains('kiwi-app-install-card') || wrap.querySelector('[data-pwa-dismiss]')) return;
    var label = CLOSE[language()] || CLOSE.fr;
    var b = document.createElement('button');
    b.type = 'button';
    b.className = 'kiwi-install-x';
    b.setAttribute('data-pwa-dismiss', '');
    b.setAttribute('aria-label', label);
    b.title = label;
    b.innerHTML = '<svg viewBox="0 -960 960 960" aria-hidden="true"><path d="m256-200-56-56 224-224-224-224 56-56 224 224 224-224 56 56-224 224 224 224-56 56-224-224-224 224Z"/></svg>';
    wrap.appendChild(b);
  }
  (function closeStyle() {
    var st = document.createElement('style');
    st.textContent = 'html.kiwi-install-off .kiwi-app-install-card{display:none!important;}' +
      'body .sidebar .upsell.kiwi-app-install-card button.kiwi-install-x{position:absolute;z-index:2;top:12px;inset-inline-end:12px;width:28px;height:28px;min-height:0;margin:0;padding:0;display:grid;place-items:center;border:0;border-radius:999px;background:transparent;color:rgba(247,250,248,.55);cursor:pointer;box-shadow:none;}' +
      'body .sidebar .upsell.kiwi-app-install-card button.kiwi-install-x:hover{background:rgba(247,250,248,.1);color:var(--paper,#F7F5F0);}' +
      'body .sidebar .upsell.kiwi-app-install-card button.kiwi-install-x:focus-visible{outline:2px solid var(--mint,#7DF2B0);outline-offset:1px;}' +
      'body .sidebar .upsell.kiwi-app-install-card button.kiwi-install-x svg{width:16px;height:16px;fill:currentColor;stroke:none;}';
    (document.head || document.documentElement).appendChild(st);
  })();
  applyOff();
  document.addEventListener('click', function (e) {
    if (!e.target.closest || !e.target.closest('[data-pwa-dismiss]')) return;
    try { localStorage.setItem(OFF_KEY, '1'); } catch (_) {}
    document.documentElement.classList.add('kiwi-install-off');
  });
  function watchCard() {
    var wrap = document.querySelector('[data-upsell]');
    if (!wrap) return;
    addClose();
    try { new MutationObserver(addClose).observe(wrap, { childList: true, attributes: true, attributeFilter: ['class'] }); } catch (_) {}
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', watchCard);
  else watchCard();

  window.KiwiPWAInstall = { install: install, render: renderInstallCard, isStandalone: isStandalone };

  // Offline banner — honest "showing last-cached data" reflection (styled in
  // dashboard-native.css as #kiwi-offline).
  function banner() {
    var el = document.getElementById('kiwi-offline');
    if (navigator.onLine) { if (el) el.remove(); return; }
    if (el || !document.body) return;
    el = document.createElement('div');
    el.id = 'kiwi-offline';
    el.setAttribute('role', 'status');
    el.textContent = 'Hors ligne, données de la dernière synchronisation';
    document.body.appendChild(el);
  }
  window.addEventListener('online', banner);
  window.addEventListener('offline', banner);

  /* B14 · a document that keeps failing to reach the server (cloud-doc.js retries it on
     its own) is announced here instead of passing for saved; a tap retries at once. */
  var UNSAVED = {
    fr: 'Modifications non enregistrées en ligne · nouvel essai automatique. Toucher pour réessayer.',
    en: 'Changes not saved online · retrying automatically. Tap to retry now.',
    ar: 'تغييرات غير محفوظة عبر الإنترنت · إعادة المحاولة تلقائيًا. اضغط لإعادة المحاولة الآن.'
  };
  var unsavedDocs = Object.create(null);
  window.addEventListener('kiwi:doc-unsaved', function (e) {
    var d = e && e.detail;
    if (!d || !d.feature) return;
    if (d.unsaved) unsavedDocs[d.feature] = 1; else delete unsavedDocs[d.feature];
    var el = document.getElementById('kiwi-unsaved');
    if (!Object.keys(unsavedDocs).length) { if (el) el.remove(); return; }
    if (el || !document.body) return;
    el = document.createElement('button');
    el.type = 'button';
    el.id = 'kiwi-unsaved';
    el.setAttribute('aria-live', 'polite'); // un bouton garde son rôle et son nom ; l'annonce passe par aria-live
    el.textContent = UNSAVED[language()];
    el.addEventListener('click', function () { try { window.dispatchEvent(new CustomEvent('kiwi:doc-retry')); } catch (_) {} });
    document.body.appendChild(el);
  });
  if (document.readyState !== 'loading') banner();
  else document.addEventListener('DOMContentLoaded', banner);
})();
