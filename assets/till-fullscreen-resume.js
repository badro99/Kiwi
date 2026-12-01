/* Caisse › plein écran qui revient après un rechargement (item 8).
 *
 * Le bouton « Plein écran » du shell (kiwi-caisse.html, #fs-toggle) est
 * masqué là où il ne sert à rien : app native, app installée, iPhone. Ailleurs,
 * un rechargement (mise à jour, retour de veille) sort la caisse du plein
 * écran, et aucun navigateur n'y rentre sans un geste. Alors on retient le
 * choix, et le PREMIER appui après le rechargement remet le plein écran, puis
 * fait ce qu'il devait faire. Échap ou le bouton l'éteignent pour de bon.
 * Un appui sur le bouton lui-même est laissé au bouton. */
(function () {
  'use strict';
  var KEY = 'kiwiTillFullscreen', d = document, h = d.documentElement;
  function fsEl() { return d.fullscreenElement || d.webkitFullscreenElement || null; }
  function remember() { try { localStorage.setItem(KEY, fsEl() ? '1' : '0'); } catch (_) {} }
  function init() {
    var btn = d.getElementById('fs-toggle');
    if (!btn || btn.hidden) return;
    d.addEventListener('fullscreenchange', remember);
    d.addEventListener('webkitfullscreenchange', remember);
    var want = false;
    try { want = localStorage.getItem(KEY) === '1'; } catch (_) {}
    if (!want || fsEl()) return;
    function resume(e) {
      d.removeEventListener('pointerdown', resume, true);
      if (fsEl() || (e && e.target && e.target.closest && e.target.closest('#fs-toggle'))) return;
      try {
        var r = (h.requestFullscreen || h.webkitRequestFullscreen).call(h);
        if (r && r.catch) r.catch(function () {});
      } catch (_) {}
    }
    d.addEventListener('pointerdown', resume, true);
  }
  /* After the shell's own init (DOMContentLoaded), which hides the button where full screen cannot work. */
  if (d.readyState === 'complete') init(); else window.addEventListener('load', init);
})();
