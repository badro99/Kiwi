/* ═══════════════════════════════════════════════════════════
 * Kiwi · caisse restaurant › Attente › Réservations
 * ---------------------------------------------------------------------------
 * Le patron, 30 nov. 2026 : les réservations prises sur le lien Kiwi doivent
 * apparaître à la caisse. Son choix : la liste du jour, « Arrivé » / « Absent »,
 * et la table réservée marquée sur le plan autour de l'heure.
 *
 *   · La caisse lit le carnet `reservations` comme le tableau de bord, par
 *     KiwiCloudDoc, mais dans la vue que le serveur réserve aux comptoirs :
 *     ni téléphone, ni courriel, ni lien « gérer ma réservation »
 *     (functions/api/_reservations-view.js). Elle ne le remonte JAMAIS
 *     (canPush faux) : c'est un document à arbitrage, gardé contre la double
 *     réservation.
 *   · « Arrivé », « Absent » et le retour arrière passent par un seul geste,
 *     POST /api/reservations/arrival, qui ne change que ce statut-là.
 *   · Les réservations vivent dans la vue Attente, au-dessus de la file des
 *     arrivées sans réservation, avec les cartes de la file (wl-card) : même
 *     écran, même geste pour l'hôte. Le plan de salle ne change pas de dessin :
 *     une table LIBRE réservée dans l'heure porte une petite mention, et son
 *     nom pour les lecteurs d'écran.
 *   · La journée suit la caisse : 5 h, pas minuit.
 * tools/till-reservations-browser-test.mjs
 * ═══════════════════════════════════════════════════════════ */
(function () {
  'use strict';
  if (window.KiwiTillReservations) return;

  var STR = {
    fr: { title: 'Réservations du jour', arrived: 'Arrivé', noShow: 'Absent', undo: 'Annuler', waiting: 'Attendue', request: 'À confirmer',
      person: 'personne', people: 'personnes', table: 'Table', none: 'Aucune réservation aujourd’hui.', tomorrow: 'Demain', later: 'Plus tard',
      booking: 'réservation', bookings: 'réservations', reserved: 'Réservée', badge: 'Réservée · {h}', aria: ', réservée {h}, {n}', offline: 'Pas de réseau. Réessayez dans un instant.',
      refused: 'Cette réservation a été modifiée ailleurs. Réessayez.', markedIn: '{n} est arrivé', markedOut: '{n} marqué absent', back: '{n} : retour à « attendue »' },
    en: { title: 'Today’s bookings', arrived: 'Arrived', noShow: 'No-show', undo: 'Undo', waiting: 'Expected', request: 'To confirm',
      person: 'person', people: 'people', table: 'Table', none: 'No bookings today.', tomorrow: 'Tomorrow', later: 'Later',
      booking: 'booking', bookings: 'bookings', reserved: 'Reserved', badge: 'Reserved · {h}', aria: ', reserved {h}, {n}', offline: 'No connection. Try again in a moment.',
      refused: 'This booking was changed elsewhere. Try again.', markedIn: '{n} has arrived', markedOut: '{n} marked as no-show', back: '{n}: back to expected' },
    ar: { title: 'حجوزات اليوم', arrived: 'وصل', noShow: 'لم يحضر', undo: 'تراجع', waiting: 'منتظَر', request: 'بانتظار التأكيد',
      person: 'شخص', people: 'أشخاص', table: 'طاولة', none: 'لا حجوزات اليوم.', tomorrow: 'غداً', later: 'لاحقاً',
      booking: 'حجز', bookings: 'حجوزات', reserved: 'محجوزة', badge: 'محجوزة · {h}', aria: '، محجوزة {h}، {n}', offline: 'لا يوجد اتصال. أعد المحاولة بعد قليل.',
      refused: 'تغيّر هذا الحجز من جهاز آخر. أعد المحاولة.', markedIn: 'وصل {n}', markedOut: '{n} لم يحضر', back: '{n}: عاد إلى منتظَر' },
  };
  var ACTIVE = { requested: 1, confirmed: 1, checked_in: 1, no_show: 1 };
  var SOON = 60 * 60e3, GRACE = 30 * 60e3, DAY = 864e5;

  var doc = null, slug = '';
  var lang = function () { var l = window.KiwiCaisseLang && window.KiwiCaisseLang.get && window.KiwiCaisseLang.get(); return STR[l] ? l : 'fr'; };
  var t = function (k, n) { var s = STR[lang()][k] || STR.fr[k]; return n == null ? s : s.replace('{n}', n); };
  var tr = function (k, o) { return t(k).replace(/\{(\w)\}/g, function (_, x) { return o[x] == null ? '' : o[x]; }); };
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var hm = function (ms) { var d = new Date(ms); return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0'); };
  var toast = function (msg, kind) { try { window.KiwiCaisseToast && window.KiwiCaisseToast(msg, 4000, kind); } catch (_) {} };
  /* La journée de la caisse commence à 5 h (CLAUDE.md, « two clocks »). */
  function dayStart(now) {
    var d = new Date(now); if (d.getHours() < 5) d.setDate(d.getDate() - 1);
    d.setHours(5, 0, 0, 0); return d.getTime();
  }
  function configured() { return !!(doc && ((doc.services || []).length || (doc.bookings || []).length)); }
  function bookings() {
    return (doc && Array.isArray(doc.bookings) ? doc.bookings : []).filter(function (b) {
      return b && b.id && !b.hotel && ACTIVE[b.status] && +b.startAt > 0;
    });
  }
  /* La table d'une réservation, en numéro du plan : une ressource créée depuis
     le plan de salle porte l'id de sa table (« tpl-floor-<id> »), les autres
     se reconnaissent au numéro de leur nom (« Table 4 »). */
  function tableOf(b) {
    var res = ((doc && doc.resources) || []).find(function (r) { return r && r.id === b.resourceId; });
    var plan = window.KiwiFloorPlan && Array.isArray(window.KiwiFloorPlan.tables) ? window.KiwiFloorPlan.tables : [];
    var m = /^tpl-floor-(.+)$/.exec(String(b.resourceId || ''));
    if (m) { var tb = plan.find(function (x) { return x && String(x.id) === m[1]; }); if (tb) return { num: String(tb.num || tb.id), label: t('table') + ' ' + (tb.num || tb.id) }; }
    if (!res) return null;
    var n = /(\d+)\s*$/.exec(res.name || '');
    var onPlan = n && plan.some(function (x) { return x && String(x.num || x.id) === n[1]; });
    return { num: onPlan ? n[1] : '', label: res.name || '' };
  }
  function todayList(now) {
    var from = dayStart(now), to = from + DAY;
    return bookings().filter(function (b) { return b.startAt >= from && b.startAt < to; }).sort(function (a, b) { return a.startAt - b.startAt; });
  }
  function expected(now) { return todayList(now).filter(function (b) { return b.status === 'requested' || b.status === 'confirmed'; }); }

  /* ── La liste, dans la vue Attente ───────────────────────── */
  function host() {
    var wl = document.getElementById('waitlist-list'); if (!wl) return null;
    var el = document.getElementById('resa-list');
    if (!el) { el = document.createElement('div'); el.id = 'resa-list'; el.className = 'resa-block'; el.hidden = true; wl.parentNode.insertBefore(el, wl); }
    return el;
  }
  function card(b, now) {
    var tb = tableOf(b), people = +b.partySize || 1;
    var meta = '<span class="wl-size"><b>' + people + '</b> ' + esc(t(people > 1 ? 'people' : 'person')) + '</span>'
      + (tb && tb.label ? '<span class="wl-pref">' + esc(tb.label) + '</span>' : '');
    var state = b.status === 'checked_in' ? 'arrived' : b.status === 'no_show' ? 'noShow' : b.status === 'requested' ? 'request' : 'waiting';
    var acts;
    if (b.status === 'checked_in' || b.status === 'no_show') {
      acts = '<button type="button" class="wl-act remove" data-resa-status="confirmed">' + esc(t('undo')) + '</button>';
    } else {
      acts = '<button type="button" class="wl-act seat" data-resa-status="checked_in">' + esc(t('arrived')) + '</button>'
        + (now >= b.startAt ? '<button type="button" class="wl-act remove" data-resa-status="no_show">' + esc(t('noShow')) + '</button>' : '');
    }
    return '<article class="wl-card resa-card is-' + state + '" data-resa-id="' + esc(b.id) + '">'
      + '<div class="wl-main"><div class="resa-top"><span class="resa-time">' + esc(hm(b.startAt)) + '</span><span class="resa-state">' + esc(t(state)) + '</span></div>'
      + '<div class="wl-name">' + esc(b.customer && b.customer.name) + '</div><div class="wl-meta">' + meta + '</div>'
      + (b.note ? '<div class="resa-note">' + esc(b.note) + '</div>' : '') + '</div>'
      + '<div class="wl-acts">' + acts + '</div></article>';
  }
  function laterLine(now) {
    var from = dayStart(now) + DAY, by = {};
    bookings().forEach(function (b) {
      if (b.startAt < from || b.startAt >= from + 7 * DAY || b.status === 'no_show' || b.status === 'checked_in') return;
      var k = b.startAt < from + DAY ? 'tomorrow' : 'later'; by[k] = (by[k] || 0) + 1;
    });
    return ['tomorrow', 'later'].filter(function (k) { return by[k]; })
      .map(function (k) { return t(k) + ' : ' + by[k] + ' ' + t(by[k] > 1 ? 'bookings' : 'booking'); }).join(' · ');
  }
  function renderList() {
    var el = host(); if (!el) return;
    if (!configured()) { el.hidden = true; el.innerHTML = ''; return; }
    var now = Date.now(), list = todayList(now), later = laterLine(now);
    el.hidden = false;
    el.innerHTML = '<div class="resa-head"><span>' + esc(t('title')) + '</span>' + (later ? '<span class="resa-later">' + esc(later) + '</span>' : '') + '</div>'
      + (list.length ? '<div class="wl-grid resa-grid">' + list.map(function (b) { return card(b, now); }).join('') + '</div>'
        : '<div class="resa-none">' + esc(t('none')) + '</div>');
  }
  function renderCount() {
    var pill = document.querySelector('.mode-pill[data-mode="waitlist"]'); if (!pill) return;
    var n = configured() ? expected(Date.now()).length : 0;
    var c = pill.querySelector('[data-resa-count]');
    if (!c) { c = document.createElement('span'); c.className = 'resa-count'; c.setAttribute('data-resa-count', ''); pill.appendChild(c); }
    c.hidden = !n; c.textContent = n ? String(n) : '';
    c.setAttribute('aria-label', n + ' ' + t(n > 1 ? 'bookings' : 'booking'));
  }

  /* ── Le plan : une table libre réservée dans l'heure ─────── */
  var marking = false;
  function markFloor() {
    if (marking || (!configured() && !document.querySelector('.cplan-tbl[data-resa]'))) return; marking = true;
    try {
      var now = Date.now(), want = {};
      if (configured()) expected(now).forEach(function (b) {
        if (now < b.startAt - SOON || now > b.startAt + GRACE) return;
        var tb = tableOf(b); if (tb && tb.num && !want[tb.num]) want[tb.num] = b;
      });
      document.querySelectorAll('.cplan-tbl[data-table]').forEach(function (cell) {
        var b = cell.getAttribute('data-status') === 'khawya' ? want[cell.getAttribute('data-table')] : null;
        /* Le plan réécrit son propre libellé quand la table change d'état : on
           ne retire que la fin que ce module a posée, jamais un libellé gardé. */
        var tag = cell.querySelector('.cplan-resa'), label = cell.ariaLabel || '', mine = cell.getAttribute('data-resa-suffix') || '';
        var base = mine && label.slice(-mine.length) === mine ? label.slice(0, -mine.length) : label;
        if (!b) {
          if (tag) tag.remove();
          if (cell.hasAttribute('data-resa')) { cell.removeAttribute('data-resa'); cell.removeAttribute('data-resa-suffix'); cell.setAttribute('aria-label', base); }
          return;
        }
        var text = tr('badge', { h: hm(b.startAt) }), suffix = tr('aria', { h: hm(b.startAt), n: (b.customer && b.customer.name) || '' });
        var face = cell.querySelector('.cplan-face');
        if (face && (!tag || tag.textContent !== text)) { if (tag) tag.remove(); tag = document.createElement('span'); tag.className = 'cplan-resa'; tag.textContent = text; face.appendChild(tag); }
        cell.setAttribute('data-resa', b.id);
        cell.setAttribute('data-resa-suffix', suffix);
        if (label !== base + suffix) cell.setAttribute('aria-label', base + suffix);
      });
    } finally { marking = false; }
  }
  function render() { renderList(); renderCount(); markFloor(); }

  /* ── Le geste : un statut, une réservation ────────────────── */
  function setStatus(id, status) {
    var b = bookings().find(function (x) { return x.id === id; }); if (!b) return;
    var name = (b.customer && b.customer.name) || '';
    fetch('/api/reservations/arrival', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ merchant: slug, id: id, status: status }) })
      .then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { return { ok: r.ok, j: j }; }); })
      .then(function (res) {
        if (!res.ok || !res.j || !res.j.ok) { toast(t('refused'), 'warn'); return; }
        b.status = res.j.status; b.updatedAt = +res.j.updatedAt || Date.now();
        save(); render();
        toast(t(status === 'checked_in' ? 'markedIn' : status === 'no_show' ? 'markedOut' : 'back', name), 'ok');
      }, function () { toast(t('offline'), 'warn'); });
  }

  /* ── La lecture du carnet ─────────────────────────────────── */
  var mirror = function (s) { return 'kiwiTillReservations:' + s; };
  function save() { try { if (slug && doc) localStorage.setItem(mirror(slug), JSON.stringify(doc)); } catch (_) {} }
  function attach() {
    var C = window.KiwiCloudDoc;
    slug = C && C.currentSlug ? C.currentSlug() : '';
    if (!C || !C.attach || !slug) return false;
    try { doc = JSON.parse(localStorage.getItem(mirror(slug)) || 'null'); } catch (_) { doc = null; }
    var h = C.attach({
      feature: 'reservations',
      slug: function () { return C.currentSlug(); },
      localKey: function () { var s = C.currentSlug(); return s ? mirror(s) : ''; },
      read: function () { return doc || { v: 1, settings: {}, services: [], resources: [], blocked: [], bookings: [] }; },
      write: function (d) { doc = d && typeof d === 'object' ? d : null; slug = C.currentSlug() || slug; save(); render(); },
      /* La caisse ne remonte jamais le carnet : le serveur fait foi. */
      merge: function (mine, theirs) { return theirs || mine; },
      canPush: function () { return false; },
      isEmpty: function (d) { return !d || !((d.bookings || []).length || (d.services || []).length); },
    });
    try { h && h.bind && h.bind(); } catch (_) {}
    render();
    return true;
  }

  var css = '.resa-block{display:flex;flex-direction:column;gap:10px;margin-bottom:18px}'
    + '.resa-head{display:flex;align-items:baseline;justify-content:space-between;gap:12px;flex-wrap:wrap;font-size:13px;font-weight:600;color:var(--ink-3)}'
    + '.resa-later{font-weight:500;font-size:12px}.resa-none{font-size:13px;color:var(--ink-3);padding:4px 0}'
    + '.resa-top{display:flex;align-items:center;gap:10px;margin-bottom:4px}'
    + '.resa-time{font:600 14px/1 var(--mono, monospace);color:var(--ink)}'
    + '.resa-state{font-size:11px;font-weight:600;color:var(--ink-3)}'
    + '.resa-card.is-arrived .resa-state{color:var(--forest)}'
    + '.resa-card.is-noShow{opacity:.6}'
    + '.resa-note{margin-top:6px;font-size:12px;color:var(--ink-3);overflow-wrap:anywhere}'
    + '.resa-card .wl-act{min-height:38px}'
    + '.resa-count{display:inline-flex;align-items:center;justify-content:center;min-width:18px;height:18px;padding:0 5px;margin-inline-start:6px;border-radius:999px;background:var(--forest);color:var(--paper);font-size:11px;font-weight:600}'
    + '.resa-count[hidden]{display:none}'
    /* L'ambre de l'état « À commander » du plan (.legend-swatch.st-acmd) : la
       couleur que la salle lit déjà comme « attend quelqu'un ». */
    + '.cplan-resa{--resa-amber:#E8C067;margin-top:3px;font:600 9px/1.1 var(--font-ui, system-ui);letter-spacing:.02em;color:var(--resa-amber);white-space:nowrap}'
    + '@media (max-width:640px){.resa-card{flex-wrap:wrap}.resa-card .wl-acts{width:100%}.resa-card .wl-act{flex:1;justify-content:center}}';
  function style() { if (document.getElementById('resa-style')) return; var s = document.createElement('style'); s.id = 'resa-style'; s.textContent = css; document.head.appendChild(s); }

  function boot() {
    style();
    document.addEventListener('click', function (e) {
      var btn = e.target.closest && e.target.closest('#resa-list [data-resa-status]'); if (!btn) return;
      var cardEl = btn.closest('[data-resa-id]'); if (cardEl) setStatus(cardEl.getAttribute('data-resa-id'), btn.getAttribute('data-resa-status'));
    });
    /* Le plan se redessine sous ses propres règles : la mention revient après. */
    var queued = false;
    new MutationObserver(function () {
      if (queued || marking) return; queued = true;
      requestAnimationFrame(function () { queued = false; markFloor(); });
    }).observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['data-status'] });
    setInterval(render, 60e3);
    try { window.KiwiCaisseLang && window.KiwiCaisseLang.subscribe && window.KiwiCaisseLang.subscribe(render); } catch (_) {}
    var left = 40;
    (function again() { if (attach()) return; if (--left > 0) setTimeout(again, 250); })();
    document.addEventListener('kiwi-paired', function () { if (!slug) attach(); });
  }
  window.KiwiTillReservations = { render: render, _today: todayList };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})();
