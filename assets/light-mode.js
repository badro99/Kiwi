/* Kiwi · assets/light-mode.js · le tableau de bord sur un vieux PC.
 *
 * Ses halos et ses reflets bougent sans arrêt : sans carte graphique, les
 * redessiner prend le processeur entier, même quand personne ne touche à rien
 * (épicerie de Guelmim, 1er janvier 2027). Sur un tel poste, les règles déjà
 * écrites pour « moins d'animations » (prefers-reduced-motion) s'appliquent
 * d'elles-mêmes, comme si Windows l'avait demandé. Les barres toujours à
 * l'écran perdent aussi leur verre : leur fond suffit, le dessin ne change pas.
 *
 * Décidé tout de suite sur un petit PC Windows, sinon en mesurant la page une
 * fois ouverte ; retenu 14 jours sur ce poste, puis mesuré de nouveau.
 * ?lite=1 l'impose, ?lite=0 l'interdit, ?lite=auto rend la main à la mesure. */
(function () {
  'use strict';
  var KEY = 'kiwiLite', DAYS = 14, root = document.documentElement, on = false;
  var calm = function (q) {
    return String(q).replace(/\(\s*prefers-reduced-motion\s*:\s*reduce\s*\)/g, '(min-width: 0px)')
      .replace(/\(\s*prefers-reduced-motion\s*:\s*no-preference\s*\)/g, '(max-width: 0px)');
  };
  function read() { try { return localStorage.getItem(KEY) || ''; } catch (_) { return ''; } }
  function write(v) { try { if (v) localStorage.setItem(KEY, v); else localStorage.removeItem(KEY); } catch (_) {} }

  function walk(rules) {
    for (var i = 0; rules && i < rules.length; i++) {
      var r = rules[i];
      if (r.media && /prefers-reduced-motion/.test(r.media.mediaText)) r.media.mediaText = calm(r.media.mediaText);
      if (r.cssRules && r.cssRules.length) walk(r.cssRules);
    }
  }
  function sweep() {
    for (var i = 0; i < document.styleSheets.length; i++) {
      var s = document.styleSheets[i];
      if (s.kiwiCalm) continue;
      try { walk(s.cssRules); s.kiwiCalm = true; } catch (_) {}   /* pas encore chargée, ou d'un autre site */
    }
  }
  var BARS = '.topbar,.loc-switch,.search-big,.icon-btn,.dash-date-range,.dr-pills,.kpi-customize,.dash-more-toggle,.kiwi-app-install-card';
  function plainBars() {
    var css = document.createElement('style');
    css.textContent = BARS.split(',').map(function (b) { return 'html.kiwi-lite body ' + b; }).join(',') + '{-webkit-backdrop-filter:none!important;backdrop-filter:none!important}';
    document.head.appendChild(css);
  }
  function start() {
    if (on) return;
    on = true;
    root.classList.add('kiwi-lite');
    plainBars();
    sweep();
    /* Une page ouverte plus tard apporte sa propre feuille. */
    document.addEventListener('load', function (e) { if (e.target && e.target.tagName === 'LINK') sweep(); }, true);
    document.addEventListener('DOMContentLoaded', sweep);
    window.addEventListener('load', sweep);
    if (window.MutationObserver) new MutationObserver(sweep).observe(document.head, { childList: true });
  }
  function slow() { write('auto:' + Date.now()); start(); }

  function smallPc() {
    var cores = navigator.hardwareConcurrency || 8, mem = navigator.deviceMemory || 8;
    return /Windows NT/.test(navigator.userAgent) && (cores <= 2 || (cores <= 4 && mem <= 4));
  }
  function noGraphicsCard() {
    try {
      var g = document.createElement('canvas').getContext('webgl');
      if (!g) return true;
      var e = g.getExtension('WEBGL_debug_renderer_info'), name = e ? String(g.getParameter(e.UNMASKED_RENDERER_WEBGL)) : '';
      var end = g.getExtension('WEBGL_lose_context');
      if (end) end.loseContext();
      return /swiftshader|llvmpipe|basic render|software/i.test(name);
    } catch (_) { return false; }
  }
  /* Quarante images de suite, la page au repos. Au-delà de 40 ms l'une (moins de
     25 par seconde), le poste ne suit pas ; l'économiseur d'énergie de Chrome,
     à 33 ms, n'est pas un poste lent. Page cachée : on ne conclut rien. */
  function measure(done) {
    var gaps = [], last = 0;
    requestAnimationFrame(function tick(t) {
      if (document.hidden) return done(false);
      if (last) gaps.push(t - last);
      last = t;
      if (gaps.length < 40) return requestAnimationFrame(tick);
      gaps.sort(function (a, b) { return a - b; });
      done(gaps[20] > 40);
    });
  }
  function check() {
    if (on || document.hidden) return;
    if (noGraphicsCard()) return slow();
    measure(function (bad) { if (bad) setTimeout(function () { measure(function (again) { if (again) slow(); }); }, 3000); });
  }

  var asked = (/[?&]lite=(1|0|auto)\b/.exec(location.search) || [])[1];
  if (asked) write(asked === 'auto' ? '' : asked);
  var kept = read(), at = Number((/^auto:(\d+)$/.exec(kept) || [])[1]) || 0;
  if (kept === '0') return;
  if (kept === '1' || (at && Date.now() - at < DAYS * 864e5)) return start();
  if (smallPc()) return start();
  window.addEventListener('load', function () { setTimeout(check, 6000); });
})();
