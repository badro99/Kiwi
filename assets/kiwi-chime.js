/* Le son Kiwi : ce qu'on entend quand de l'argent arrive sans qu'on regarde.
 *
 * Trois sons, tous synthétisés ici (aucun fichier à télécharger, rien de payant) :
 *  · « order »   la signature, « la pièce » (choisie par le patron, 10 déc.) :
 *                deux pièces qui tombent dans un plateau (do 7, puis mi 7 qui
 *                sonne plus longtemps) et un petit rebond. Une commande en
 *                ligne, une commande QR. Net, court, moins d'une seconde.
 *  · « booking » la même pièce, plus grave et plus douce : une réservation.
 *  · « bill »    la sonnette de comptoir (un coup franc, un second plus léger) :
 *                un client demande l'addition depuis sa table. Quelqu'un attend
 *                pour payer ; ce n'est pas encore de l'argent, donc pas la pièce.
 *  · « alert »   deux coups graves sur la même note : quelque chose demande la
 *                main (pont d'impression muet, validation du patron, écart de Z).
 *                Il appelle sans alarmer ; il ne ressemble jamais au son de l'argent.
 *
 * Rien n'appelle ce fichier directement. On demande un son par un évènement :
 *   document.dispatchEvent(new CustomEvent('kiwi:chime', { detail: { kind: 'order' }, cancelable: true }))
 * Ce fichier y répond et annule l'évènement (preventDefault) quand il a pris la
 * main, joué ou volontairement tu (son coupé). Un écran où il n'est pas chargé
 * garde son ancien bip (orderpro-inbox.js) : le repli est gratuit.
 *
 * Un navigateur ne joue aucun son avant un premier geste sur la page. Le
 * contexte audio naît donc au premier toucher, clic ou touche, et la ligne de
 * réglage dit quand le son attend ce geste.
 *
 * Réglage par appareil : localStorage kiwiChime = '0' coupe le son. Allumé par
 * défaut. Un même son ne rejoue pas avant 4 s (une rafale de commandes = un son).
 */
(function () {
  'use strict';
  if (window.KiwiChime) return;

  var KEY = 'kiwiChime';
  var GAP_MS = 4000;
  var ctx = null, master = null, wet = null;
  var lastAt = {};

  function enabled() { try { return localStorage.getItem(KEY) !== '0'; } catch (_) { return true; } }
  function setEnabled(on) {
    try { localStorage.setItem(KEY, on ? '1' : '0'); } catch (_) {}
    try { document.dispatchEvent(new CustomEvent('kiwi:chime-setting', { detail: { on: !!on } })); } catch (_) {}
  }
  function activated() {
    var ua = navigator.userActivation;
    return !ua || ua.hasBeenActive;
  }
  /* Prêt à jouer : le contexte existe et tourne. */
  function ready() { return !!(ctx && ctx.state === 'running'); }

  function build() {
    if (ctx) return ctx;
    var AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    try { ctx = new AC({ latencyHint: 'interactive' }); } catch (_) { try { ctx = new AC(); } catch (__) { return null; } }
    /* Un compresseur doux : deux sons qui se chevauchent ne saturent jamais. */
    var comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14; comp.knee.value = 12; comp.ratio.value = 4;
    comp.attack.value = 0.003; comp.release.value = 0.2;
    master = ctx.createGain(); master.gain.value = 0.9;
    master.connect(comp); comp.connect(ctx.destination);
    /* Un écho court et feutré : la clochette sonne dans une pièce, pas dans le vide. */
    var delay = ctx.createDelay(1); delay.delayTime.value = 0.105;
    var fb = ctx.createGain(); fb.gain.value = 0.24;
    var lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 3400;
    wet = ctx.createGain(); wet.gain.value = 0.2;
    wet.connect(delay); delay.connect(lp); lp.connect(fb); fb.connect(delay); lp.connect(master);
    return ctx;
  }
  /* Pas de nouveau rendu pendant un geste : reconstruire la ligne sous le doigt
   * avalerait le clic. On ne repeint que quand l'état prêt change vraiment. */
  var shownReady = false;
  function wake() {
    if (!build()) return;
    if (ctx.state === 'suspended') {
      try { var p = ctx.resume(); if (p && p.then) p.then(function () { if (ready() !== shownReady) setTimeout(emitState, 0); }); } catch (_) {}
    }
    /* iOS Safari ne libère le son qu'après un tampon joué pendant le geste. */
    try {
      var b = ctx.createBuffer(1, 1, 22050), s = ctx.createBufferSource();
      s.buffer = b; s.connect(ctx.destination); s.start(0);
    } catch (_) {}
  }
  /* Ouvrir la carte son fige la page (80 ms mesurés, parfois une demi-seconde). Fait au
   * premier geste, c'était le premier clic de chaque journée qui accrochait. Chrome et ses
   * cousins n'ont besoin d'aucun geste EN COURS pour sonner, un geste passé suffit : la carte
   * s'ouvre alors quand plus personne ne touche la page depuis 6 s, ou au premier son.
   * Safari (iPad, iPhone) exige le geste : rien ne change pour lui. */
  var anyTime = !!(navigator.userAgentData && navigator.userActivation), calmTimer = 0;
  function whenCalm() {
    clearTimeout(calmTimer);
    if (ctx) return;
    calmTimer = setTimeout(function () { if (activated() && enabled()) (window.requestIdleCallback || setTimeout)(function () { build(); }); else whenCalm(); }, 6000);
  }
  ['pointerdown', 'keydown', 'touchend'].forEach(function (type) {
    window.addEventListener(type, function once() {
      if (anyTime) whenCalm(); else wake();
      if (ready()) window.removeEventListener(type, once, true);
    }, true);
  });

  /* Une pièce : les partiels d'un disque de métal (rapports inharmoniques),
   * chacun avec sa propre chute, très courte : ça tinte, ça ne sonne pas. */
  var COIN = [[1, 1, 0.35], [2.76, 0.5, 0.22], [5.4, 0.3, 0.12], [8.93, 0.15, 0.07]];
  var SOFT = [[1, 1, 0.75], [2.0, 0.22, 0.32], [3.0, 0.06, 0.16]];
  /* La sonnette de comptoir : les partiels d'une cloche à main, longs. */
  var DESK = [[1, 1, 1.5], [2.32, 0.5, 1.0], [4.25, 0.35, 0.6], [6.63, 0.2, 0.35], [9.38, 0.1, 0.2]];
  /* tick : [fréquence, volume] du choc de métal ; volume 0, pas de choc. */
  function strike(t, freq, vel, partials, length, tick) {
    partials.forEach(function (p) {
      var o = ctx.createOscillator(), g = ctx.createGain();
      o.type = 'sine';
      o.frequency.setValueAtTime(freq * p[0], t);
      var peak = 0.16 * vel * p[1], dur = p[2] * (length || 1);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(Math.max(peak, 0.0002), t + 0.004);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(g); g.connect(master); g.connect(wet);
      o.start(t); o.stop(t + dur + 0.02);
    });
    /* Le « tic » du métal : un souffle filtré très court. */
    var tf = tick ? tick[0] : Math.min(freq * 4, 9000), tg = tick ? tick[1] : 0.05 * vel;
    if (!tg) return;
    var n = Math.floor(ctx.sampleRate * 0.012);
    var buf = ctx.createBuffer(1, n, ctx.sampleRate), d = buf.getChannelData(0);
    for (var i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n);
    var src = ctx.createBufferSource(), bp = ctx.createBiquadFilter(), ng = ctx.createGain();
    src.buffer = buf; bp.type = 'bandpass'; bp.frequency.value = tf; bp.Q.value = 1.5;
    ng.gain.value = tg;
    src.connect(bp); bp.connect(ng); ng.connect(master);
    src.start(t);
  }
  var SOUNDS = {
    order: function (t) {
      strike(t, 2093.0, 0.85, COIN, 1, [6000, 0.35]);         // première pièce, do 7
      strike(t + 0.075, 2637.02, 1, COIN, 2.6, [7000, 0.3]);  // la seconde, mi 7, qui sonne
      strike(t + 0.2, 2637.02, 0.25, COIN, 1, [0, 0]);        // le petit rebond
    },
    booking: function (t) {
      strike(t, 1567.98, 0.5, COIN, 1.3, [5000, 0.15]);       // sol 6, plus grave
      strike(t + 0.1, 2093.0, 0.65, COIN, 2.2, [6000, 0.12]); // do 7, sans rebond
    },
    bill: function (t) {
      strike(t, 1760, 1, DESK, 1, [8000, 0.3]);           // la 6, un coup franc
      strike(t + 0.16, 1760, 0.35, DESK, 0.7, [0, 0]);    // le second, plus léger
    },
    alert: function (t) {
      strike(t, 659.25, 0.85, SOFT, 0.9);      // mi 5
      strike(t + 0.2, 659.25, 0.7, SOFT, 0.9); // la même note : on appelle, on n'alarme pas
    },
  };

  /* Joue un son. Rend true quand il part, false quand rien ne peut sonner
   * (son coupé, pas encore de geste sur la page, navigateur sans audio). */
  function play(kind, opts) {
    var force = !!(opts && opts.force);
    var fn = SOUNDS[kind] || SOUNDS.order;
    if (!force && !enabled()) return false;
    var now = Date.now();
    if (!force && lastAt[kind] && now - lastAt[kind] < GAP_MS) return false;
    if (!activated() || !build()) return false;
    if (ctx.state === 'suspended') { try { ctx.resume(); } catch (_) {} }
    lastAt[kind] = now;
    try { fn(ctx.currentTime + 0.02); } catch (_) { return false; }
    return true;
  }

  document.addEventListener('kiwi:chime', function (e) {
    var kind = e && e.detail && e.detail.kind;
    if (!SOUNDS[kind]) return;
    if (!enabled()) { e.preventDefault(); return; }
    if (play(kind)) e.preventDefault();
  });

  /* ── la ligne de réglage (tiroir des notifications du tableau de bord) ── */
  var WORDS = {
    fr: { title: 'Son des nouvelles commandes', on: 'Une commande en ligne ou une réservation joue le son Kiwi sur cet appareil.',
      off: 'Coupé sur cet appareil.', wait: 'Touchez la page une fois pour que le son puisse jouer.', listen: 'Écouter' },
    en: { title: 'New order sound', on: 'An online order or a booking plays the Kiwi sound on this device.',
      off: 'Off on this device.', wait: 'Tap the page once so the sound can play.', listen: 'Listen' },
    ar: { title: 'صوت الطلبات الجديدة', on: 'كل طلب عبر الإنترنت أو حجز يُسمِع صوت Kiwi على هذا الجهاز.',
      off: 'الصوت متوقف على هذا الجهاز.', wait: 'المس الصفحة مرة واحدة حتى يشتغل الصوت.', listen: 'استمع' },
  };
  function words() {
    var l = String(document.documentElement.lang || 'fr').slice(0, 2);
    return WORDS[l] || WORDS.fr;
  }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function rowHtml() {
    var w = words(), on = enabled();
    var rtl = document.documentElement.dir === 'rtl';
    var knob = on ? (rtl ? 'translateX(-16px)' : 'translateX(16px)') : 'none';
    var ico = window.KiwiIcon && window.KiwiIcon.svg ? window.KiwiIcon.svg('volume_up', 18) : '';
    var sub = !on ? w.off : (activated() ? w.on : w.wait);
    return '<div data-chime-row-in style="display:flex;align-items:center;gap:12px;padding:14px 4px 4px;margin-top:10px;border-top:1px solid color-mix(in srgb,var(--ink) 8%,transparent)">'
      + '<span aria-hidden="true" style="flex:none;display:grid;place-items:center;width:34px;height:34px;border-radius:10px;background:color-mix(in srgb,var(--atlas) 10%,transparent);color:var(--atlas)">' + ico + '</span>'
      + '<span style="flex:1;min-width:0"><span style="display:block;font-size:13.5px;font-weight:600;color:var(--ink)">' + esc(w.title) + '</span>'
      + '<span data-chime-sub style="display:block;font-size:12px;line-height:1.45;color:var(--n-500);margin-top:2px">' + esc(sub) + '</span></span>'
      + '<button type="button" data-chime-listen style="flex:none;padding:7px 12px;border-radius:999px;border:1px solid color-mix(in srgb,var(--ink) 14%,transparent);background:transparent;color:var(--ink);font:inherit;font-size:12.5px;font-weight:600;cursor:pointer">' + esc(w.listen) + '</button>'
      + '<button type="button" data-chime-toggle role="switch" aria-checked="' + on + '" aria-label="' + esc(w.title) + '" style="position:relative;flex:none;width:38px;height:22px;padding:0;border:0;border-radius:999px;cursor:pointer;transition:background .18s ease;background:' + (on ? 'var(--atlas)' : 'var(--n-300)') + '">'
      + '<i style="position:absolute;top:3px;inset-inline-start:3px;width:16px;height:16px;border-radius:50%;background:var(--surface,#fff);box-shadow:0 1px 3px color-mix(in srgb,var(--ink) 30%,transparent);transition:transform .31s cubic-bezier(0.34,1.45,0.5,1);transform:' + knob + '"></i></button>'
      + '</div>';
  }
  function emitState() {
    shownReady = ready();
    document.querySelectorAll('[data-chime-row]').forEach(function (el) { el.innerHTML = rowHtml(); });
  }
  document.addEventListener('kiwi:chime-mount', function (e) {
    var el = e && e.detail && e.detail.el;
    if (el && el.nodeType === 1) { el.setAttribute('data-chime-row', ''); el.innerHTML = rowHtml(); }
  });
  document.addEventListener('click', function (e) {
    var t = e.target && e.target.closest ? e.target : null;
    if (!t) return;
    if (t.closest('[data-chime-toggle]')) { setEnabled(!enabled()); wake(); emitState(); if (enabled()) play('order', { force: true }); return; }
    if (t.closest('[data-chime-listen]')) { wake(); play('order', { force: true }); emitState(); }
  });

  window.KiwiChime = Object.freeze({ play: play, enabled: enabled, setEnabled: setEnabled, ready: ready, kinds: Object.keys(SOUNDS) });
})();
