/* Le curseur survit au repeint de la page.
 *
 * Une page du tableau de bord se redessine quand une vente ou un stock arrive,
 * en une seconde depuis la ligne directe (assets/dashboard-live.js). Le champ où
 * l'on écrivait est alors remplacé par un champ neuf, sans curseur : dans la
 * recherche de l'Inventaire, les lettres suivantes partaient dans le vide
 * (24 déc. 2026). Ici, le champ neuf reprend le curseur au même endroit.
 *
 * Seulement quand la page s'est redessinée TOUTE SEULE. Entrée, Échap, Tab, un
 * toucher ailleurs ou un repeint provoqué par la frappe elle-même sont des
 * gestes : la page sait ce qu'elle fait. Si autre chose a pris le curseur, il le
 * garde. Le contenu appartient à la page : un champ qu'elle vide reste vide
 * (un code-barres déjà lu ne doit pas revenir). Jamais un mot de passe ni un code. */
(function () {
  'use strict';
  var page = document.querySelector('.container');
  if (!page || !window.MutationObserver) return;
  var KINDS = /^(?:text|search|tel|number|email|url)$/, WAIT_MS = 1500;
  var held = null, eye = null, typing = false;

  function writable(el) {
    return !!el && (el.tagName === 'TEXTAREA' || (el.tagName === 'INPUT' && KINDS.test(el.type)))
      && !el.readOnly && !el.disabled && el.autocomplete !== 'one-time-code' && !el.closest('[data-kiwi-lock]');
  }
  /* Le même champ dans la page redessinée : son id, sinon son nom et ses attributs data-*. */
  function selector(el) {
    if (el.id) return '#' + CSS.escape(el.id);
    var s = '';
    for (var i = 0; i < el.attributes.length; i++) {
      var a = el.attributes[i];
      if (a.name === 'name' || a.name.indexOf('data-') === 0) s += '[' + a.name + '="' + CSS.escape(a.value) + '"]';
    }
    return s && el.tagName.toLowerCase() + s;
  }
  function caret() {
    held.text = held.el.value;
    try { held.from = held.el.selectionStart; held.to = held.el.selectionEnd; } catch (_) { held.from = null; }
  }
  function drop() { held = null; if (eye) eye.disconnect(); }
  function hold(el) {
    var sel = selector(el);
    if (!sel) { drop(); return; }
    held = { el: el, sel: sel, nth: Array.prototype.indexOf.call(document.querySelectorAll(sel), el), waiting: false };
    caret();
    if (!eye) eye = new MutationObserver(giveBack);
    eye.observe(page, { childList: true, subtree: true });
  }

  function giveBack() {
    if (!held || held.el.isConnected) return;
    var was = held, now = document.activeElement;
    if (now && now !== document.body && now !== document.documentElement) { drop(); if (page.contains(now) && writable(now)) hold(now); return; }
    if (typing) { drop(); return; }
    var next = document.querySelectorAll(was.sel)[was.nth];
    if (!writable(next) || !next.getClientRects().length) {      // pas encore redessiné : on l'attend un instant
      if (!was.waiting) { was.waiting = true; setTimeout(function () { if (held === was) drop(); }, WAIT_MS); }
      return;
    }
    /* Une recherche range « chemise » pour « chemise » suivi d'une espace : l'espace revient. */
    if (next.value !== was.text && next.value === was.text.trim()) next.value = was.text;
    next.focus({ preventScroll: true });
    if (was.from == null) { var v = next.value; next.value = ''; next.value = v; }   // un nombre : curseur à la fin
    else try { next.setSelectionRange(was.from, was.to); } catch (_) { /* le champ a changé de nature */ }
    hold(next);
  }

  page.addEventListener('focusin', function (e) { if (!writable(e.target)) drop(); else if (!held || held.el !== e.target) hold(e.target); });
  page.addEventListener('focusout', function (e) {
    /* Retirer un champ du document peut aussi envoyer « focusout » : on regarde après coup s'il y est encore. */
    setTimeout(function () { if (held && held.el === e.target && held.el.isConnected && document.activeElement !== held.el) drop(); }, 0);
  });
  /* « typing » dure le temps de l'événement de la frappe, du premier écouteur au dernier. Pas une
     minuterie : sur une page ralentie elle finissait trop tard, et le curseur n'était pas rendu. */
  function typed() { typing = false; }
  window.addEventListener('input', function (e) {
    if (!page.contains(e.target) || !writable(e.target)) return;
    if (!held || held.el !== e.target) hold(e.target); else caret();
    typing = true; setTimeout(typed, 0);      // si un écouteur arrête l'événement en route
  }, true);
  window.addEventListener('input', typed);
  ['keyup', 'pointerup'].forEach(function (name) { page.addEventListener(name, function (e) { if (held && held.el === e.target) caret(); }); });
  document.addEventListener('keydown', function (e) {
    if (held && /^(?:Enter|Escape|Tab)$/.test(e.key) && !(e.key === 'Enter' && held.el.tagName === 'TEXTAREA')) drop();
  }, true);
  document.addEventListener('pointerdown', function (e) { if (held && e.target !== held.el) drop(); }, true);
})();
