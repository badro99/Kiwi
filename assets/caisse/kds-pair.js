/* Kiwi · RELIER UNE TABLETTE DE CUISINE DEPUIS LA CAISSE  (assets/caisse/kds-pair.js)
 * ---------------------------------------------------------------------------
 * Jon's Burgers, 4 déc. 2026 : la tablette de la cuisine demandait « le code à
 * six chiffres du tableau de bord ». Seul le patron, connecté au tableau de
 * bord, pouvait le créer, caché dans le panneau Caisse, et il meurt en quinze
 * minutes : en cuisine, personne ne le trouvait.
 *
 * La caisse appairée du magasin le crée maintenant sur place : « Relier une
 * tablette » dans l'en-tête de son Écran cuisine ouvre la même feuille code + QR
 * que le tableau de bord (assets/device-access.js). Le serveur n'accorde à une
 * caisse qu'un code CUISINE, pour son propre magasin (functions/api/pair/create.js).
 *
 * Rien n'est affiché sur une caisse non appairée : elle n'a pas de magasin à relier. */
(function () {
  'use strict';
  var LABEL = { fr: 'Relier une tablette', en: 'Link a tablet', ar: 'ربط لوحة المطبخ' };
  var FAIL = { fr: 'Ouverture impossible. Vérifiez la connexion.', en: 'Could not open. Check the connection.', ar: 'تعذّر الفتح. تحقّق من الاتصال.' };

  function lang() {
    var l = '';
    try { l = localStorage.getItem('kiwiCaisseLang') || document.documentElement.lang || 'fr'; } catch (_) { l = 'fr'; }
    return /^ar/.test(l) ? 'ar' : /^en/.test(l) ? 'en' : 'fr';
  }
  function store() {
    try {
      var p = JSON.parse(localStorage.getItem('kiwiPairedVenue') || 'null');
      if (p && p.merchant) return { merchant: String(p.merchant), name: String(p.name || ''), type: String(p.type || '') };
    } catch (_) {}
    return null;
  }
  function load(src, ready) {
    if (ready()) return Promise.resolve();
    return new Promise(function (resolve, reject) {
      var s = document.createElement('script');
      s.src = src; s.async = true;
      s.onload = function () { resolve(); };
      s.onerror = function () { s.remove(); reject(new Error(src)); };
      document.head.appendChild(s);
    });
  }
  function open() {
    var where = store();
    if (!where) return;
    load('assets/qrcode.js?v=2', function () { return !!window.KiwiQR; })
      .then(function () { return load('assets/device-access.js?v=3', function () { return !!window.KiwiDeviceAccess; }); })
      .then(function () { window.KiwiDeviceAccess.open('cuisine', where); })
      .catch(function () {
        try { if (typeof window.toast === 'function') window.toast(FAIL[lang()]); } catch (_) {}
      });
  }
  function mount() {
    var head = document.querySelector('#kds-screen .kds-head');
    if (!head || !store()) return;
    var label = LABEL[lang()];
    var b = head.querySelector('[data-kds-pair]');
    if (!b) {
      b = document.createElement('button');
      b.type = 'button';
      b.className = 'kds-close kds-pair';
      b.setAttribute('data-kds-pair', '');
      b.innerHTML = '<span aria-hidden="true" style="display:inline-block;width:18px;height:18px;background:currentColor;-webkit-mask:url(assets/icons/material/qr_code_2.svg) center/contain no-repeat;mask:url(assets/icons/material/qr_code_2.svg) center/contain no-repeat"></span><span data-kds-pair-label></span>';
      b.addEventListener('click', open);
      var close = head.querySelector('.kds-close');
      if (close) { close.parentNode.insertBefore(b, close); close.style.marginInlineStart = '8px'; }
      else head.appendChild(b);
      b.style.marginInlineStart = 'auto';
    }
    b.setAttribute('aria-label', label);
    b.querySelector('[data-kds-pair-label]').textContent = label;
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mount);
  else mount();
  /* L'appairage et la langue peuvent changer sans recharger la page. */
  window.addEventListener('storage', mount);
  document.addEventListener('click', function (e) {
    if (e.target && e.target.closest && e.target.closest('#open-kds')) mount();
  }, true);
})();
