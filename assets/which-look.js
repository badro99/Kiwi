/* Kiwi · which look the shop on screen has (the owner's yes of 30 Dec 2026: the living sky, online, for the shops
 * of Amira's account only). The first script of dashboard.html decides it before anything is drawn (KiwiSkyFor); the shop is
 * sometimes known only after /api/me, or changes: the page then opens again in the look that is its own. At most
 * twice in a row while nobody has touched anything: never a page that goes round in circles. */
(function () {
  'use strict';
  var on = document.documentElement.hasAttribute('data-sky'), hand = false;
  ['pointerdown', 'keydown'].forEach(function (k) { addEventListener(k, function () { hand = true; }, { capture: true, passive: true, once: true }); });
  function look() {
    setTimeout(function () {
      var L = window.KiwiLive, mine = window.KiwiSkyFor, m = L && L.merchant && L.merchant(); if (!m || !mine || mine(m) === on) return;
      try {
        var p = (sessionStorage.getItem('kiwiSkySwap') || '0|0').split('|'), n = hand || Date.now() - p[1] > 15000 ? 0 : +p[0]; if (n > 1) return;
        sessionStorage.setItem('kiwiSkySwap', (n + 1) + '|' + Date.now()); location.reload();
      } catch (_) { /* no storage: the look on screen stays */ }
    }, 0);
  }
  document.addEventListener('kiwi-identity', look);
  (function hear(n) { var V = window.KiwiVenue; if (V && V.subscribe) V.subscribe(look); else if (n < 100) setTimeout(hear, 100, n + 1); })(0);
  look();
})();
