/* Shared delivery of persistence notices, translated by the active surface. */
(function () {
  'use strict';
  var seen = new Set();
  var french = {
    'persist.promoConflict': 'Une modification de promotion a été remplacée par la version enregistrée sur un autre appareil.',
    'persist.orders': 'Commandes non enregistrées sur cet appareil. Gardez cette page ouverte.',
    'persist.archive': 'Archive non enregistrée sur cet appareil. Gardez cette page ouverte.',
    'persist.recoveryPanel': 'Des copies de ventes attendent d’être vérifiées, mais leur panneau n’a pas pu se charger. Rechargez la page quand le réseau revient, sans effacer les données du navigateur.'
  };
  /* Notices the surface dictionaries do not carry yet. */
  var other = {
    en: { 'persist.recoveryPanel': 'Sale copies are waiting to be checked, but their panel could not load. Reload the page once the network is back, without clearing browser data.' },
    ar: { 'persist.recoveryPanel': 'نسخ من المبيعات تنتظر المراجعة، لكن تعذّر تحميل لوحتها. أعد تحميل الصفحة عند عودة الشبكة، دون مسح بيانات المتصفح.' }
  };
  window.addEventListener('kiwi:persistence-notice', function (event) {
    var detail = event.detail || {}, key = detail.key, identity = detail.edit || key;
    if (!french[key] || seen.has(identity)) return;
    seen.add(identity);
    var till = window.KiwiCaisseLang, dashboard = window.KiwiI18n;
    var message = till ? till.tr(french[key]) :
      (dashboard && dashboard.T[dashboard.getLang()][key]) || french[key];
    if (message === french[key] && other.en[key]) try {
      var lang = (till && till.get ? till.get() : dashboard && dashboard.getLang ? dashboard.getLang() : document.documentElement.lang) || 'fr';
      message = (other[String(lang).slice(0, 2)] || {})[key] || message;
    } catch (_) {}
    var notice = document.createElement('p');
    notice.className = 'px-note'; notice.setAttribute('role', 'status');
    notice.setAttribute('style', 'position:fixed;bottom:16px;left:16px;right:16px;z-index:10020;padding:16px;background:var(--paper);color:var(--ink);border:1px solid var(--n-200);border-radius:12px');
    notice.textContent = message; notice.onclick = function () { notice.remove(); };
    document.body.appendChild(notice);
  });
})();
