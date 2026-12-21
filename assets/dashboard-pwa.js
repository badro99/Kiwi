/* Kiwi (owner app) — PWA registration, install affordance, offline banner,
 * standalone detection. Registers the shared root service worker (/kiwi-sw.js).
 * Injected UI in FR/EN/AR (COPY below); no data-action / data-i18n. */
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
      navigator.serviceWorker.register('/kiwi-sw.js?v=683').then(function (reg) {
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
      installed: 'Kiwi est installée', hint: 'Ouvrez le menu du navigateur puis choisissez « Installer Kiwi ».',
      iosTitle: 'Ajouter Kiwi à l’écran d’accueil', ios: ['Touchez Partager, le carré avec une flèche vers le haut, en bas ou en haut de Safari.', 'Faites défiler puis choisissez « Sur l’écran d’accueil ».', 'Touchez « Ajouter » : Kiwi s’ouvre ensuite comme une app.'], ok: 'Compris'
    },
    en: {
      eyebrow: 'KIWI APP', title: 'Kiwi, always within reach.',
      body: 'Install your dashboard for faster access, even when your connection is unreliable.',
      quick: 'Quick access', offline: 'Offline ready', install: 'Install Kiwi',
      installed: 'Kiwi is installed', hint: 'Open your browser menu and choose “Install Kiwi”.',
      iosTitle: 'Add Kiwi to your Home Screen', ios: ['Tap Share, the square with an arrow pointing up, at the bottom or top of Safari.', 'Scroll and choose “Add to Home Screen”.', 'Tap “Add”: Kiwi then opens like an app.'], ok: 'Got it'
    },
    ar: {
      eyebrow: 'تطبيق KIWI', title: 'Kiwi في متناول يدك دائماً.',
      body: 'ثبّت لوحة التحكم للوصول السريع حتى عندما يكون الاتصال غير مستقر.',
      quick: 'وصول سريع', offline: 'يعمل دون اتصال', install: 'تثبيت Kiwi',
      installed: 'تم تثبيت Kiwi', hint: 'افتح قائمة المتصفح ثم اختر «تثبيت Kiwi».',
      iosTitle: 'أضف Kiwi إلى الشاشة الرئيسية', ios: ['المس «مشاركة»، المربع الذي فيه سهم إلى الأعلى، أسفل Safari أو أعلاه.', 'مرّر ثم اختر «إضافة إلى الشاشة الرئيسية».', 'المس «إضافة»: يُفتح Kiwi بعدها كتطبيق.'], ok: 'فهمت'
    }
  };

  /* i18n.js pose <html lang> à chaque changement de langue : on lit la page,
     sans dépendre du module (comme oppo-cards.js). */
  function language() {
    var l = String(document.documentElement.lang || '').slice(0, 2);
    return l === 'en' || l === 'ar' ? l : 'fr';
  }

  /* Material Symbols (assets/icons/material/), jamais un trait dessiné à la main. */
  var ICON = { download: 'M480-320 280-520l56-58 104 104v-326h80v326l104-104 56 58-200 200ZM240-160q-33 0-56.5-23.5T160-240v-120h80v120h480v-120h80v120q0 33-23.5 56.5T720-160H240Z', check: 'M382-240 154-468l57-57 171 171 367-367 57 57-424 424Z', addBox: 'M440-280h80v-160h160v-80H520v-160h-80v160H280v80h160v160ZM200-120q-33 0-56.5-23.5T120-200v-560q0-33 23.5-56.5T200-840h560q33 0 56.5 23.5T840-760v560q0 33-23.5 56.5T760-120H200Zm0-80h560v-560H200v560Zm0-560v560-560Z' };
  function icon(d) { return '<svg viewBox="0 -960 960 960" fill="currentColor" aria-hidden="true"><path d="' + d + '"/></svg>'; }
  /* iPhone et iPad (iPadOS se dit Mac, mais tactile) : Safari n'a pas d'invite
     d'installation, le chemin passe par Partager (note Fable du 30 nov. 2026). */
  function isIOS() {
    var n = window.navigator || {};
    return /iPad|iPhone|iPod/.test(n.userAgent || '') || (n.platform === 'MacIntel' && n.maxTouchPoints > 1);
  }
  /* Sans invite du navigateur, la consigne s'ouvre dans une feuille Kiwi. */
  function showHow() {
    var c = COPY[language()] || COPY.fr, K = window.Kiwi;
    if (!K || typeof K.modal !== 'function') { window.alert(isIOS() ? c.ios.join('\n') : c.hint); return; }
    var body = isIOS()
      ? '<ol data-pwa-steps style="margin:0;padding-inline-start:20px;display:grid;gap:12px;font-size:14px;line-height:1.5;">' +
          c.ios.map(function (step, i) { return '<li>' + step + (i === 1 ? ' <span style="display:inline-flex;vertical-align:-4px;width:18px;height:18px;color:var(--atlas,#0B6E4F);">' + icon(ICON.addBox) + '</span>' : '') + '</li>'; }).join('') +
        '</ol>'
      : '<p style="margin:0;font-size:14px;line-height:1.5;">' + c.hint + '</p>';
    var m = K.modal({ title: isIOS() ? c.iosTitle : c.install, width: 440, body: body,
      foot: '<button type="button" class="kb atlas" data-pwa-how-ok style="width:100%;justify-content:center;">' + c.ok + '</button>' });
    if (m && m.el) m.el.addEventListener('click', function (e) { if (e.target.closest('[data-pwa-how-ok]')) m.close(); });
  }

  function renderInstallCard() {
    var wrap = document.querySelector('[data-upsell]');
    if (!wrap) return;
    var c = COPY[language()] || COPY.fr;
    // Already installed, or inside Kiwi Pro: the card only said so on a greyed
    // button, so it gives its room back to the dashboard.
    if (isStandalone() || document.documentElement.classList.contains('kiwi-native')) {
      wrap.hidden = true; wrap.innerHTML = ''; return;
    }
    wrap.hidden = false;
    wrap.className = 'upsell kiwi-app-install-card';
    wrap.innerHTML =
      '<div class="kiwi-install-head"><span class="kiwi-install-mark" aria-hidden="true">' +
        '<img src="assets/kiwi-favicon-new.svg" alt="" width="18" height="18">' +
      '</span><span class="t">' + c.eyebrow + '</span></div>' +
      '<h4>' + c.title + '</h4>' +
      '<p>' + c.body + '</p>' +
      '<div class="kiwi-install-benefits"><span><i></i>' + c.quick + '</span><span><i></i>' + c.offline + '</span></div>' +
      '<button type="button" data-pwa-install>' +
        icon(ICON.download) +
        '<span>' + c.install + '</span>' +
      '</button>';
  }

  function install() {
    if (isStandalone()) return;
    if (!deferred) { showHow(); return; }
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
      'body .sidebar .upsell.kiwi-app-install-card button.kiwi-install-x svg{width:16px;height:16px;fill:currentColor;stroke:none;}' +
      'body .sidebar .upsell.kiwi-app-install-card button[data-pwa-install] svg{fill:currentColor;stroke:none;}';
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

  /* Un refus net du serveur (droits, session, document illisible) ne se retente pas : sans
     écran qui le lise, la modification restait sur cet appareil sans un mot (Mabs, 7 déc.
     2026). Équipe et Réservations disent déjà le leur ; les refus métier (créneau pris,
     remise invalide…) restent à leur écran. Une fois par document, jusqu'au prochain succès,
     et seulement pour une saisie : `auto` (relecture, fusion, reprise) ne dérange personne. */
  var REFUSED = {
    tier: { fr: 'Modification refusée : cette session n’a pas ce droit. Déverrouillez avec un code de gérant ou de propriétaire.', en: 'Change refused: this session does not have that right. Unlock with a manager or owner code.', ar: 'رُفض التعديل: هذه الجلسة لا تملك هذا الحق. افتحها برمز المسيّر أو صاحب المحل.' },
    session: { fr: 'Modification refusée : la session a expiré. Reconnectez-vous, elle reste sur cet appareil.', en: 'Change refused: the session has expired. Sign in again, it stays on this device.', ar: 'رُفض التعديل: انتهت الجلسة. سجّل الدخول من جديد، التعديل باقٍ على هذا الجهاز.' },
    other: { fr: 'Modification refusée par le serveur. Elle reste sur cet appareil, contactez Kiwi si cela continue.', en: 'Change refused by the server. It stays on this device, contact Kiwi if this goes on.', ar: 'رفض الخادم التعديل. يبقى على هذا الجهاز، تواصل مع Kiwi إذا تكرّر ذلك.' }
  };
  var DOC_NAMES = {
    recipes: ['Fiches techniques', 'Recipes', 'الوصفات'], delivery: ['Livraison', 'Delivery', 'التوصيل'],
    wallet: ['Carte Wallet', 'Wallet card', 'بطاقة Wallet'], guestpage: ['Page client', 'Guest page', 'صفحة الزبون'],
    storefront: ['Boutique en ligne', 'Online shop', 'المتجر الإلكتروني'], weblinks: ['Liens du site', 'Site links', 'روابط الموقع'],
    discountpolicy: ['Remises', 'Discounts', 'التخفيضات'], counterflow: ['Service au comptoir', 'Counter service', 'خدمة الكونتوار'],
    policies: ['Règles du commerce', 'Store rules', 'قواعد المحل'], monthreport: ['Rapport du mois', 'Month report', 'تقرير الشهر'],
    costs: ['Coûts', 'Costs', 'التكاليف'], charges: ['Charges', 'Charges', 'المصاريف'], payroll: ['Paie', 'Payroll', 'الأجور'],
    stock: ['Stock', 'Stock', 'المخزون'], rooms: ['Chambres', 'Rooms', 'الغرف'], verticalops: ['Carnet de crédit', 'Credit book', 'دفتر الكريدي'],
    hours: ['Horaires', 'Opening hours', 'أوقات العمل'], receipt: ['Ticket de caisse', 'Receipt', 'التذكرة'], fidelity: ['Fidélité', 'Loyalty', 'الولاء'],
    floorplan: ['Plan de salle', 'Floor plan', 'مخطط القاعة'], promotions: ['Promotions', 'Promotions', 'العروض'], suppliers: ['Fournisseurs', 'Suppliers', 'الموردون'] };
  function docName(feature) { var n = DOC_NAMES[feature]; return n ? n[{ en: 1, ar: 2 }[language()] || 0] + ' · ' : ''; }
  var OWN_SCREEN = { team: 1, reservations: 1 };
  var NET_REFUSAL = /^(tier|unauthorized|forbidden-feature|forbidden-credit-book|staff-code-key-unavailable|corrupt-document|unmigrated)$/;
  var refusedSaid = Object.create(null);
  window.addEventListener('kiwi:doc-push', function (e) {
    var d = e && e.detail;
    if (!d || !d.feature || OWN_SCREEN[d.feature]) return;
    if (d.ok) { delete refusedSaid[d.feature]; return; }
    if (d.auto || d.transient || !NET_REFUSAL.test(String(d.error || '')) || refusedSaid[d.feature]) return;
    refusedSaid[d.feature] = 1;
    var kind = d.error === 'tier' || d.error === 'forbidden-feature' ? 'tier' : d.error === 'unauthorized' ? 'session' : 'other';
    if (window.Kiwi && window.Kiwi.toast) window.Kiwi.toast(docName(d.feature) + REFUSED[kind][language()], { type: 'warn', duration: 10000, force: true });
  });
  if (document.readyState !== 'loading') banner();
  else document.addEventListener('DOMContentLoaded', banner);
})();
