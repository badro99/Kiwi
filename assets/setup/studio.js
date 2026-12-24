/* Kiwi · l'installation, la porte d'entrée (assets/setup/studio.js)
 * Injecté par dashboard.html (pas de balise : les coques sont plafonnées).
 * assets/onboarding.js et onboarding-data.js sont scellés par la preuve de
 * découpe (tools/onboarding-split-test.mjs) : on ne les touche pas. Quand
 * l'assistant classique pose sa racine (.kob-root), on regarde : pour un vrai
 * compte qui s'installe, on la masque avant qu'elle ne s'affiche (un
 * MutationObserver passe avant le dessin) et l'installation prend sa place, sur
 * le même kit (window.KiwiOnboarding.kit : état, brouillon, finish, enter).
 * Démo, opérateur ou ?setup=classic : on ne fait rien, l'assistant classique
 * s'ouvre, inchangé. Si un fichier manque (hors ligne), il réapparaît. */
(function () {
  'use strict';
  var FILES = [
    '/assets/gate/icons.js?v=1',
    '/assets/setup/studio-data.js?v=2',
    '/assets/setup/studio-import.js?v=1',
    '/assets/setup/studio-app.js?v=2',
  ];
  var CSS = '/assets/setup/studio.css?v=4';
  var classic = false;
  /* Lu au chargement : assets/onboarding.js efface la requête (?onboarding=1)
     avant d'ouvrir l'installation. */
  var me = document.currentScript;
  var asked = (me && me.getAttribute('data-setup')) || (/[?&]setup=(classic|studio|preview|essai)\b/.exec(location.search || '') || [])[1] || '';
  /* ?setup=preview (ou ?setup=essai) : l'installation complète, pour voir, sur
     n'importe quel compte, démo ou console. Elle tourne sur un état jetable
     (previewKit) : pas de brouillon, pas d'établissement créé, pas d'équipe,
     pas de codes envoyés, pas de réponses au serveur. Fermer recharge la page
     telle qu'elle était. */
  var preview = asked === 'preview' || asked === 'essai';

  function wanted() {
    if (preview) return true;
    if (classic || asked === 'classic') return false;
    if (asked === 'studio') return true;
    var me = window.KiwiMe;
    return !!(me && me.email && !me.operator);
  }
  function script(src) {
    return new Promise(function (ok, ko) {
      var el = document.createElement('script'); el.src = src; el.async = false;
      el.onload = ok; el.onerror = function () { ko(new Error(src)); };
      document.head.appendChild(el);
    });
  }
  var loading = null;
  function load() {
    if (window.KiwiSetupStudioApp) return Promise.resolve();
    if (!loading) {
      if (!document.querySelector('link[data-ks-css]')) {
        var l = document.createElement('link'); l.rel = 'stylesheet'; l.href = CSS; l.setAttribute('data-ks-css', ''); document.head.appendChild(l);
      }
      loading = FILES.reduce(function (p, src) { return p.then(function () { return script(src); }); }, Promise.resolve())
        .catch(function (e) { loading = null; throw e; });
    }
    return loading;
  }
  /* L'écran d'attente : le papier de la marque et le logo, rien d'autre. */
  function shell() {
    var el = document.createElement('div');
    el.setAttribute('data-ks-shell', '');
    el.setAttribute('aria-busy', 'true');
    el.style.cssText = 'position:fixed;inset:0;z-index:9000;display:grid;place-items:center;background:' + (document.documentElement.getAttribute('data-theme') === 'dark' ? '#0A0F0D' : '#F7F5F0');
    var img = document.createElement('img');
    img.src = document.documentElement.getAttribute('data-theme') === 'dark' ? '/images/kiwi-logo.svg' : '/images/kiwi-logo-ink.svg';
    img.alt = 'Kiwi'; img.style.cssText = 'height:30px;opacity:.85';
    el.appendChild(img);
    document.body.appendChild(el);
    return el;
  }

  var busy = false;
  function release(classicRoot) {
    if (!classicRoot) return;
    classicRoot.style.display = '';
    classicRoot.removeAttribute('inert');
    classicRoot.removeAttribute('aria-hidden');
  }
  function mount(kit, opts, classicRoot) {
    if (busy || !kit || !kit.state || !wanted()) return false;
    busy = true;
    if (classicRoot) { classicRoot.style.display = 'none'; classicRoot.setAttribute('inert', ''); classicRoot.setAttribute('aria-hidden', 'true'); }
    try { if (window.__kiwiLock && window.__kiwiLock.hide) window.__kiwiLock.hide(); } catch (_) {}
    document.documentElement.style.overflow = 'hidden';
    var cover = shell();
    load().then(function () {
      window.KiwiSetupStudioApp.start(kit, opts || {}, cover, function () { busy = false; });
    }, function () {
      /* Hors ligne ou fichier refusé : l'assistant classique, tout de suite. */
      cover.remove(); busy = false; classic = true;
      release(classicRoot);
    });
    return true;
  }
  /* Le kit de l'essai : la même forme que window.KiwiOnboarding.kit, mais un
     état neuf à part et aucune écriture. finish() répond comme une création
     réussie sans rien créer. */
  function previewKit() {
    var S = { step: 0, ownerName: '', bizName: '', typeId: '', venueCount: 1, city: '', teamSize: 1, teamGiven: false, goals: [], dailyGoal: '',
      pins: [{ role: 'owner', name: '', code: '' }], setup: {} };
    var none = function () {};
    return {
      preview: true, state: S,
      save: function () { return true; },
      dailyGoal: function () { var raw = String(S.dailyGoal == null ? '' : S.dailyGoal).trim().replace(',', '.'); var n = Number(raw); return raw && isFinite(n) && n >= 0 ? Math.round(n * 100) / 100 : 0; },
      finish: function () { return new Promise(function (ok) { setTimeout(function () { ok({ vid: 'preview', preview: true }); }, 1400); }); },
      enter: none, done: none,
    };
  }
  /* Fermer l'essai : la page revient comme avant, sans le paramètre. */
  function leavePreview() {
    try { var q = new URLSearchParams(location.search); q.delete('setup'); var rest = q.toString(); location.replace(location.pathname + (rest ? '?' + rest : '') + location.hash); } catch (_) { location.reload(); }
  }
  var previewMounted = false;
  function takeOver(node) {
    var ob = window.KiwiOnboarding;
    if (!(node && node.classList && node.classList.contains('kob-root'))) return;
    if (preview) {
      /* L'assistant classique s'ouvre aussi (compte neuf, démo) : il reste
         masqué sous l'essai, qui ne touche pas à son état. */
      node.style.display = 'none'; node.setAttribute('inert', ''); node.setAttribute('aria-hidden', 'true');
      return;
    }
    if (ob && ob.kit) mount(ob.kit, {}, node);
  }
  function watch() {
    if (preview && !previewMounted) { previewMounted = true; mount(previewKit(), { preview: true, leave: leavePreview }, null); }
    takeOver(document.querySelector('.kob-root'));
    new MutationObserver(function (recs) {
      for (var i = 0; i < recs.length; i++) for (var j = 0; j < recs[i].addedNodes.length; j++) takeOver(recs[i].addedNodes[j]);
    }).observe(document.body, { childList: true });
  }
  if (document.body) watch(); else document.addEventListener('DOMContentLoaded', watch);

  window.KiwiSetupStudio = { mount: mount, wanted: wanted, load: load, preview: preview };
})();
