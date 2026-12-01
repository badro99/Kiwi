/* Kiwi · app employé : « Prévenir ce téléphone » pour le planning (owner,
 * 1er déc. 2026 : pas de notification pour le planning, noté 4.5).
 *
 * Dans l'app iOS seulement (KiwiNativePush.supported()). La carte du planning
 * (assets/employee-planning.js) laisse une place [data-kep-push] et annonce
 * chaque rendu par `kiwi:kep-rendered` ; ce fichier la remplit d'un
 * interrupteur. Activer demande le jeton à la coque puis l'enregistre pour
 * l'employé de la session (POST /api/employee push-register) ; le serveur
 * prévient alors ce téléphone d'un planning publié, d'un créneau accordé, d'un
 * échange accepté ou d'un créneau ouvert (functions/api/push/_planning.js).
 * Se déconnecter coupe l'appareil (assets/employee-live.js).
 * Hors de l'app, la place reste vide. tools/planning-push-test.mjs. */
(function () {
  'use strict';
  var KEY = 'kiwiEmployeePush';
  var busy = false;
  var T = {
    title: ['Notifications du planning', 'Schedule notifications', 'إشعارات الجدول'],
    sub: ['Planning publié, créneau accordé, échange accepté.', 'Schedule published, shift granted, swap accepted.', 'نشر الجدول، منح فترة، قبول تبديل.'],
    on: ['Activées sur ce téléphone', 'On for this phone', 'مفعّلة على هذا الهاتف'],
    off: ['Désactivées', 'Off', 'غير مفعّلة'],
    denied: ['Autorisez les notifications pour Kiwi Pro dans les Réglages de l’iPhone.', 'Allow notifications for Kiwi Pro in iPhone Settings.', 'اسمح بالإشعارات لتطبيق Kiwi Pro من إعدادات الهاتف.'],
    failed: ['Activation impossible pour le moment. Réessayez.', 'Could not turn this on right now. Try again.', 'تعذّر التفعيل حالياً. أعد المحاولة.'],
  };
  function lang() { var l = document.documentElement.lang; return l === 'en' || l === 'ar' ? l : 'fr'; }
  function t(k) { var row = T[k]; return row[{ fr: 0, en: 1, ar: 2 }[lang()]]; }
  function read() { try { return JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (_) { return null; } }
  function write(v) { try { if (v) localStorage.setItem(KEY, JSON.stringify(v)); else localStorage.removeItem(KEY); } catch (_) {} }
  function bridge() { return window.KiwiNativePush; }
  function live() { return window.KiwiEmployeeLive; }
  /* Qui tient la session : le téléphone se souvient de l'employé pour qui il est
     activé. Un autre employé connecté sur ce téléphone (la déconnexion d'avant
     n'a pas pu joindre le serveur) le voit éteint, et l'ancien lien est coupé. */
  function owner() { try { var d = live() && live().data && live().data(); return d && d.merchant && d.employee && d.employee.id ? String(d.merchant) + ':' + String(d.employee.id) : ''; } catch (_) { return ''; } }
  var clearing = false;
  function stale() {
    var v = read(), me = owner();
    if (clearing || !v || !v.token || !me || v.owner === me) return;
    clearing = true;
    live().planningPush(false, v.token).then(function () { if ((read() || {}).token === v.token) write(null); }, function () {}).then(function () { clearing = false; paint(); });
  }
  function esc(v) { return String(v == null ? '' : v).replace(/[&<>'"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;' }[c]; }); }

  function paint(note) {
    var slot = document.querySelector('[data-kep-push]');
    if (!slot) return;
    if (!bridge() || !bridge().supported() || !live() || !live().planningPush) { slot.hidden = true; slot.textContent = ''; return; }
    stale();
    var v = read(), on = !!(v && v.token && v.owner && v.owner === owner());
    slot.hidden = false;
    slot.innerHTML = '<div class="kep-push"><div class="kep-push-copy"><b>' + esc(t('title')) + '</b><span>' + esc(note || (on ? t('on') : t('sub'))) + '</span></div>'
      + '<button type="button" class="kep-push-switch" role="switch" aria-checked="' + (on ? 'true' : 'false') + '" aria-label="' + esc(t('title')) + '"' + (busy ? ' disabled' : '') + '><span></span></button></div>';
  }

  async function toggle() {
    if (busy) return;
    var was = read(), want = !(was && was.token && was.owner === owner());
    busy = true; paint();
    var note = '';
    try {
      if (want) {
        var res = await bridge().enable();
        if (!res || !res.ok || !res.token) { note = res && res.reason === 'denied' ? t('denied') : t('failed'); return; }
        await live().planningPush(true, res.token, lang());
        write({ token: res.token, owner: owner() });
      } else {
        await live().planningPush(false, was.token).catch(function () {});
        write(null);
      }
    } catch (_) {
      note = t('failed');
    } finally {
      busy = false; paint(note);
    }
  }

  document.addEventListener('kiwi:kep-rendered', function () { paint(); });
  document.addEventListener('click', function (e) {
    var b = e.target && e.target.closest && e.target.closest('[data-kep-push] .kep-push-switch');
    if (b) toggle();
  });
  paint();
})();
