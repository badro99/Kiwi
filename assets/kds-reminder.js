/* Écran cuisine › le rappel des bons pas encore pris, et le son à débloquer.
 * Le carillon d'arrivée sonne une fois. Personne ne regarde l'écran en
 * permanence : un bon arrivé pendant un coup de feu peut rester là sans
 * que personne n'ait entendu. Ici :
 *   · tant qu'un bon reste « nouveau » (personne n'a tapé « je m'en occupe »)
 *     depuis 30 s, une note courte sonne, puis toutes les 30 s ;
 *   · le bouton cloche, à côté du haut-parleur, coupe ce rappel seul ; le
 *     haut-parleur coupé fait taire tout, rappel compris ; sur un téléphone
 *     (moins de 480 px) l'en-tête n'a pas la place : la cloche s'efface, le
 *     rappel reste actif et le haut-parleur le coupe ;
 *   · un navigateur refuse le son tant que personne n'a touché la page : un
 *     bandeau « Touchez l'écran pour activer le son » le dit, et le premier
 *     geste débloque le son et l'efface ;
 *   · le bon est lu dans l'état de la page (window.KiwiKdsState, exposé par
 *     kiwi-cuisine.html), pas dans les cartes : la vue 2027 dessine ses bons
 *     dans <k-lane>, l'état est le même.
 * Rien n'est envoyé, rien n'est stocké hors de l'interrupteur du rappel. */
(function (root) {
  'use strict';
  var EVERY = 30000;
  var KEY = 'kiwiCuisineRemind';
  var T = {
    fr: { on: 'Rappel des bons non pris : activé', off: 'Rappel des bons non pris : coupé', unlock: 'Touchez l’écran pour activer le son' },
    en: { on: 'Reminder for untaken tickets: on', off: 'Reminder for untaken tickets: off', unlock: 'Tap the screen to turn the sound on' },
    ar: { on: 'تذكير الطلبات غير المأخوذة: مفعّل', off: 'تذكير الطلبات غير المأخوذة: متوقف', unlock: 'المس الشاشة لتشغيل الصوت' },
  };
  /* Material Symbols Outlined, copiés tels quels de assets/icons/material/ */
  var ICON = {
    on: 'M80-560q0-100 44.5-183.5T244-882l47 64q-60 44-95.5 111T160-560H80Zm720 0q0-80-35.5-147T669-818l47-64q75 55 119.5 138.5T880-560h-80ZM160-200v-80h80v-280q0-83 50-147.5T420-792v-28q0-25 17.5-42.5T480-880q25 0 42.5 17.5T540-820v28q80 20 130 84.5T720-560v280h80v80H160Zm320-300Zm0 420q-33 0-56.5-23.5T400-160h160q0 33-23.5 56.5T480-80ZM320-280h320v-280q0-66-47-113t-113-47q-66 0-113 47t-47 113v280Z',
    off: 'M160-200v-80h80v-280q0-33 8.5-65t25.5-61l60 60q-7 16-10.5 32.5T320-560v280h248L56-792l56-56 736 736-56 56-146-144H160Zm560-154-80-80v-126q0-66-47-113t-113-47q-26 0-50 8t-44 24l-58-58q20-16 43-28t49-18v-28q0-25 17.5-42.5T480-880q25 0 42.5 17.5T540-820v28q80 20 130 84.5T720-560v206Zm-276-50Zm36 324q-33 0-56.5-23.5T400-160h160q0 33-23.5 56.5T480-80Zm33-481Z',
  };

  /* pure: should the reminder ring now?
     list: [{id}] the untaken tickets; seen: {id: first time on the board};
     last: when it last rang (0 = never). Returns the ids that are overdue. */
  function overdue(list, seen, now, last, every) {
    every = every || EVERY;
    if (last && now - last < every) return [];
    return (list || []).filter(function (t) {
      return t && t.id != null && seen[t.id] != null && now - seen[t.id] >= every;
    }).map(function (t) { return t.id; });
  }
  /* pure: remember when each ticket first showed, forget those gone */
  function track(list, seen, now) {
    var next = {};
    (list || []).forEach(function (t) { if (t && t.id != null) next[t.id] = seen[t.id] != null ? seen[t.id] : now; });
    return next;
  }
  if (typeof module !== 'undefined' && module.exports) { module.exports = { overdue: overdue, track: track, T: T, ICON: ICON, EVERY: EVERY }; return; }

  var doc = root.document;
  var board = function () { return root.KiwiKdsState || null; };
  var lang = function () { try { var l = board() && board().lang(); return T[l] ? l : 'fr'; } catch (_) { return 'fr'; } };
  var muted = function () { try { return !!(board() && board().muted()); } catch (_) { return false; } };
  var get = function (k) { try { return root.localStorage.getItem(k); } catch (_) { return null; } };
  var set = function (k, v) { try { root.localStorage.setItem(k, v); } catch (_) {} };
  var enabled = function () { return get(KEY) !== '0'; };
  var seen = {}, last = 0, ctx = null;

  function audio() {
    if (ctx) return ctx;
    var Ctx = root.AudioContext || root.webkitAudioContext;
    if (!Ctx) return null;
    try { ctx = new Ctx(); } catch (_) { ctx = null; }
    return ctx;
  }
  /* one short, lower note: not the arrival chime, not the cancellation */
  function ring() {
    var c = audio();
    if (!c || c.state !== 'running') return false;
    try {
      var o = c.createOscillator(), g = c.createGain(), t0 = c.currentTime;
      o.type = 'triangle'; o.frequency.value = 698;
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(0.18, t0 + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.5);
      o.connect(g); g.connect(c.destination);
      o.start(t0); o.stop(t0 + 0.52);
      return true;
    } catch (_) { return false; }
  }

  function tick() {
    var b = board();
    if (!b) return;
    var list = [];
    try { list = b.untouched() || []; } catch (_) {}
    var now = Date.now();
    seen = track(list, seen, now);
    paintHint();
    if (muted() || !enabled()) return;
    if (overdue(list, seen, now, last).length && ring()) last = now;
  }

  function svg(d) { return '<svg viewBox="0 -960 960 960" fill="currentColor" aria-hidden="true"><path d="' + d + '"/></svg>'; }
  function paintButton() {
    var btn = doc.getElementById('remind');
    if (!btn) return;
    var on = enabled(), s = T[lang()];
    btn.innerHTML = svg(on ? ICON.on : ICON.off);
    btn.classList.toggle('off', !on);
    btn.setAttribute('aria-pressed', on ? 'true' : 'false');
    btn.setAttribute('aria-label', on ? s.on : s.off);
    btn.title = on ? s.on : s.off;
    btn.disabled = muted();
  }
  function mountButton() {
    var sound = doc.getElementById('sound');
    if (!sound || doc.getElementById('remind')) return;
    var btn = doc.createElement('button');
    btn.className = 'tool'; btn.id = 'remind'; btn.type = 'button';
    sound.insertAdjacentElement('afterend', btn);
    btn.addEventListener('click', function () { set(KEY, enabled() ? '0' : '1'); last = 0; paintButton(); });
    sound.addEventListener('click', function () { setTimeout(function () { paintButton(); paintHint(); }, 0); });
    var langBtn = doc.getElementById('lang');
    if (langBtn) langBtn.addEventListener('click', function () { setTimeout(function () { paintButton(); paintHint(); }, 0); });
    paintButton();
  }

  /* the browser holds sound until a first touch: say so, then get out of the way */
  function blocked() {
    var ua = root.navigator && root.navigator.userActivation;
    if (ua && ua.hasBeenActive) return false;
    var c = audio();
    return !!c && c.state === 'suspended';
  }
  function paintHint() {
    var screen = doc.getElementById('screen');
    var show = !!screen && !screen.hidden && !muted() && blocked();
    var el = doc.getElementById('kds-unlock');
    if (!show) { if (el) el.hidden = true; return; }
    if (!el) {
      el = doc.createElement('div'); el.id = 'kds-unlock'; el.setAttribute('role', 'status');
      el.innerHTML = svg(ICON.on) + '<span></span>';
      doc.body.appendChild(el);
    }
    el.querySelector('span').textContent = T[lang()].unlock;
    el.hidden = false;
  }
  function unlock() {
    var c = audio();
    if (c && c.state === 'suspended') { try { var p = c.resume(); if (p && p.then) p.then(paintHint, paintHint); } catch (_) {} }
    setTimeout(paintHint, 0);
  }
  function css() {
    if (doc.getElementById('kds-reminder-css')) return;
    var st = doc.createElement('style'); st.id = 'kds-reminder-css';
    st.textContent = '#remind[disabled]{opacity:.45}@media (max-width:479px){#remind{display:none}}'
      + '#kds-unlock{position:fixed;inset-inline:0;bottom:20px;margin-inline:auto;width:max-content;max-width:calc(100% - 32px);display:flex;align-items:center;gap:10px;padding:12px 20px;border-radius:999px;background:var(--forest,#0B6E4F);color:var(--paper,#F7F5F0);font-weight:600;font-size:16px;z-index:50;box-shadow:0 8px 24px rgba(10,15,13,.18);pointer-events:none}'
      /* It only says so: any tap turns the sound on. Sitting on the last ticket's « Commencer », it took the tap itself (audit 10). */
      + '#kds-unlock{pointer-events:none}#kds-unlock[hidden]{display:none}body:has(#kds-unlock:not([hidden])) .stack{padding-bottom:96px}#kds-unlock svg{width:22px;height:22px;flex-shrink:0}';
    doc.head.appendChild(st);
  }

  function start() {
    css();
    mountButton();
    ['pointerdown', 'keydown', 'touchstart'].forEach(function (ev) { doc.addEventListener(ev, unlock, { capture: true, passive: true }); });
    var screen = doc.getElementById('screen');
    if (screen && root.MutationObserver) new root.MutationObserver(function () { paintHint(); }).observe(screen, { attributes: true, attributeFilter: ['hidden'] });
    tick();
    root.setInterval(tick, 5000);
  }
  if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', start); else start();
})(typeof window !== 'undefined' ? window : globalThis);
