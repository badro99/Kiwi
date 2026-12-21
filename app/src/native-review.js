/* Kiwi Pro · l'avis sur l'App Store, demandé au bon moment : juste après une
 * clôture de caisse sans écart. Jamais pendant le service, jamais après un
 * problème, jamais à une boutique de démonstration.
 *
 * La page propose, iOS dispose : la feuille est celle d'Apple, qui la montre au
 * plus trois fois par an et respecte le réglage de l'iPhone ou de l'iPad. Rien
 * n'est lu ni envoyé. Sans la capacité `review` de la coque (versions plus
 * anciennes, navigateur, Android), ce fichier ne fait rien. */
(function () {
  'use strict';
  var KEY = 'kiwi:native:review', CLEAN_CLOSES = 10, GAP_CENTS = 500, EVERY_MS = 120 * 86400000, PAUSE_MS = 4000;
  if (!(window.__kiwiHostCaps && window.__kiwiHostCaps.review)) return;
  function read() { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch (_) { return {}; } }
  function write(s) { try { localStorage.setItem(KEY, JSON.stringify(s)); return true; } catch (_) { return false; } }
  document.addEventListener('kiwi:till-closed', function (event) {
    var d = (event && event.detail) || {}, s = read(), now = Date.now();
    if (!d.slug || (window.KiwiEnv && window.KiwiEnv.isReal && !window.KiwiEnv.isReal())) return;
    if (d.zIssue || !isFinite(d.gapCents) || Math.abs(d.gapCents) > GAP_CENTS) { s.clean = 0; write(s); return; }
    s.clean = (s.clean || 0) + 1;
    var due = s.clean >= CLEAN_CLOSES && !(s.askedAt && now - s.askedAt < EVERY_MS);
    if (due) { s.askedAt = now; s.clean = 0; }
    // Noté avant de demander : un stockage plein ne doit pas la faire revenir chaque soir.
    if (!write(s) || !due) return;
    setTimeout(function () {
      try { window.webkit.messageHandlers.kiwiShell.postMessage({ review: 1 }); } catch (_) {}
    }, PAUSE_MS);
  });
})();
