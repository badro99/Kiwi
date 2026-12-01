/* Kiwi · le pont des notifications de l'app iOS (coque Kiwi Pro), seul
 * écrivain de window.KiwiNativePushResult (owner, 1er déc. 2026).
 *
 * La coque fournit le jeton APNs quand la page lui écrit
 * webkit.messageHandlers.kiwiShell.postMessage({push:'enable'}) et répond en
 * appelant window.KiwiNativePushResult(résultat). Plusieurs écrans demandent ce
 * jeton : le point du matin et les accords du patron (tableau de bord), les
 * notifications du planning (app employé, assets/employee-push.js). Chacun
 * écoute l'évènement `kiwi-native-push-result` au lieu de réécrire la fonction.
 *
 * Dans un navigateur, supported() rend false et enable() répond
 * { ok:false, reason:'unavailable' } sans rien demander.
 * tools/planning-push-test.mjs. */
(function () {
  'use strict';
  function supported() {
    return !!(window.__kiwiHostCaps && window.__kiwiHostCaps.push && window.webkit && window.webkit.messageHandlers && window.webkit.messageHandlers.kiwiShell);
  }
  window.KiwiNativePushResult = function (result) {
    try { window.dispatchEvent(new CustomEvent('kiwi-native-push-result', { detail: result })); } catch (_) {}
  };
  /* Le dialogue système peut rester ouvert longtemps : au-delà de deux minutes, on abandonne. */
  function enable() {
    return new Promise(function (resolve) {
      if (!supported()) { resolve({ ok: false, reason: 'unavailable' }); return; }
      var done = false;
      function finish(r) { if (done) return; done = true; window.removeEventListener('kiwi-native-push-result', onResult); resolve(r || { ok: false }); }
      function onResult(ev) { var r = ev && ev.detail; if (r && r.kind === 'enable') finish(r); }
      window.addEventListener('kiwi-native-push-result', onResult);
      setTimeout(function () { finish({ ok: false, reason: 'timeout' }); }, 120000);
      try { window.webkit.messageHandlers.kiwiShell.postMessage({ push: 'enable' }); } catch (_) { finish({ ok: false, reason: 'unavailable' }); }
    });
  }
  window.KiwiNativePush = { supported: supported, enable: enable };
})();
