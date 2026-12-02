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
 *   · « Arrivé » installe le groupe (1er déc. 2026) : sa table réservée si
 *     elle est libre, avec les couverts réservés, sinon le plan s'ouvre pour
 *     en toucher une, comme « Attabler » dans la file. L'addition de cette
 *     table rappelle la réservation : confirmée ou non, acompte reçu ou
 *     demandé. L'acompte y est montré, pas encore déduit.
 * tools/till-reservations-browser-test.mjs
 * ═══════════════════════════════════════════════════════════ */
(function () {
  'use strict';
  if (window.KiwiTillReservations) return;

  var STR = {
    fr: { title: 'Réservations du jour', arrived: 'Arrivé', absent: 'Absent', undo: 'Annuler', waiting: 'Attendue', request: 'À confirmer',
      person: 'personne', people: 'personnes', table: 'Table', none: 'Aucune réservation aujourd’hui.', tomorrow: 'Demain', later: 'Plus tard',
      booking: 'réservation', bookings: 'réservations', reserved: 'Réservée', badge: 'Réservée · {h}', aria: ', réservée {h}, {n}', offline: 'Pas de réseau. Réessayez dans un instant.',
      refused: 'Cette réservation a été modifiée ailleurs. Réessayez.', markedIn: '{n} est arrivé', markedOut: '{n} marqué absent', back: '{n} : retour à « attendue »',
      seated: '{n} installé à la table {t} · {c} couverts', pick: 'Installer {n} · {c} pers. · touchez une table libre', confirmedWa: 'Confirmée par WhatsApp',
      depositIn: 'Acompte reçu · {a} MAD', depositAsked: 'Acompte demandé · {a} MAD', onBill: 'Réservation · {n}', before: 'payé avant la venue', apply: 'Déduire l’acompte · {a} MAD', applied: 'Acompte déduit · {a} MAD', saleLabel: 'Acompte réservation · {n}', done: 'Acompte de {a} MAD déduit · reste à encaisser {r} MAD', doneAll: 'Acompte de {a} MAD déduit · addition réglée', busy: 'Un partage est déjà en cours sur cette addition : terminez-le d’abord.', notRecorded: 'Acompte non enregistré · l’addition reste entière',
      cash: 'espèces', terminal: 'carte TPE', transfer: 'virement', other: 'autre' },
    en: { title: 'Today’s bookings', arrived: 'Arrived', absent: 'No-show', undo: 'Undo', waiting: 'Expected', request: 'To confirm',
      person: 'person', people: 'people', table: 'Table', none: 'No bookings today.', tomorrow: 'Tomorrow', later: 'Later',
      booking: 'booking', bookings: 'bookings', reserved: 'Reserved', badge: 'Reserved · {h}', aria: ', reserved {h}, {n}', offline: 'No connection. Try again in a moment.',
      refused: 'This booking was changed elsewhere. Try again.', markedIn: '{n} has arrived', markedOut: '{n} marked as no-show', back: '{n}: back to expected',
      seated: '{n} seated at table {t} · {c} covers', pick: 'Seat {n} · {c} people · tap a free table', confirmedWa: 'Confirmed on WhatsApp',
      depositIn: 'Deposit received · {a} MAD', depositAsked: 'Deposit requested · {a} MAD', onBill: 'Booking · {n}', before: 'paid before the visit', apply: 'Deduct the deposit · {a} MAD', applied: 'Deposit deducted · {a} MAD', saleLabel: 'Booking deposit · {n}', done: 'Deposit of {a} MAD deducted · {r} MAD left to take', doneAll: 'Deposit of {a} MAD deducted · bill settled', busy: 'A split is already open on this bill: finish it first.', notRecorded: 'Deposit not recorded · the bill is unchanged',
      cash: 'cash', terminal: 'card terminal', transfer: 'bank transfer', other: 'other' },
    ar: { title: 'حجوزات اليوم', arrived: 'وصل', absent: 'لم يحضر', undo: 'تراجع', waiting: 'منتظَر', request: 'بانتظار التأكيد',
      person: 'شخص', people: 'أشخاص', table: 'طاولة', none: 'لا حجوزات اليوم.', tomorrow: 'غداً', later: 'لاحقاً',
      booking: 'حجز', bookings: 'حجوزات', reserved: 'محجوزة', badge: 'محجوزة · {h}', aria: '، محجوزة {h}، {n}', offline: 'لا يوجد اتصال. أعد المحاولة بعد قليل.',
      refused: 'تغيّر هذا الحجز من جهاز آخر. أعد المحاولة.', markedIn: 'وصل {n}', markedOut: '{n} لم يحضر', back: '{n}: عاد إلى منتظَر',
      seated: 'جلس {n} على الطاولة {t} · {c} أفراد', pick: 'إجلاس {n} · {c} أفراد · اختر طاولة فارغة', confirmedWa: 'مؤكَّد عبر واتساب',
      depositIn: 'العربون مستلَم · {a} درهم', depositAsked: 'عربون مطلوب · {a} درهم', onBill: 'حجز · {n}', before: 'دُفع قبل الحضور', apply: 'خصم العربون · {a} درهم', applied: 'تم خصم العربون · {a} درهم', saleLabel: 'عربون الحجز · {n}', done: 'تم خصم عربون {a} درهم · الباقي للتحصيل {r} درهم', doneAll: 'تم خصم عربون {a} درهم · سُدّد الحساب', busy: 'هناك تقسيم مفتوح على هذا الحساب: أكمله أولاً.', notRecorded: 'لم يُسجَّل العربون · الحساب كما هو',
      cash: 'نقداً', terminal: 'بطاقة بنكية', transfer: 'تحويل بنكي', other: 'أخرى' },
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
  /* L'acompte tel que le tableau de bord le note (assets/reservations-deposit.js) :
     reçu à la main, ou seulement attendu par la réservation ou son service. */
  function depositOf(b) {
    if (b.deposit && +b.deposit.amountCents > 0) return { received: true, cents: Math.round(+b.deposit.amountCents), method: b.deposit.method };
    var svc = ((doc && doc.services) || []).find(function (s) { return s && s.id === b.serviceId; });
    var cents = b.depositExpectation ? Math.round(+b.depositExpectation.amountCents || 0) : Math.round((svc && +svc.deposit || 0) * 100);
    return cents > 0 ? { received: false, cents: cents } : null;
  }
  var mad = function (c) { return (c / 100).toFixed(c % 100 ? 2 : 0); };
  function chips(b) {
    var out = [], dep = depositOf(b);
    if (b.confirmed) out.push(['ok', t('confirmedWa')]);
    if (dep) out.push([dep.received ? 'ok' : '', tr(dep.received ? 'depositIn' : 'depositAsked', { a: mad(dep.cents) })
      + (dep.received && STR.fr[dep.method] ? ' · ' + t(dep.method) : '')]);
    return out;
  }
  function chipsHTML(b) {
    var c = chips(b); if (!c.length) return '';
    return '<div class="resa-chips">' + c.map(function (x) { return '<span class="resa-chip' + (x[0] ? ' is-ok' : '') + '">' + esc(x[1]) + '</span>'; }).join('') + '</div>';
  }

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
    var state = b.status === 'checked_in' ? 'arrived' : b.status === 'no_show' ? 'absent' : b.status === 'requested' ? 'request' : 'waiting';
    var acts;
    if (b.status === 'checked_in' || b.status === 'no_show') {
      acts = '<button type="button" class="wl-act remove" data-resa-status="confirmed">' + esc(t('undo')) + '</button>';
    } else {
      acts = '<button type="button" class="wl-act seat" data-resa-status="checked_in">' + esc(t('arrived')) + '</button>'
        + (now >= b.startAt ? '<button type="button" class="wl-act remove" data-resa-status="no_show">' + esc(t('absent')) + '</button>' : '');
    }
    return '<article class="wl-card resa-card is-' + state + '" data-resa-id="' + esc(b.id) + '">'
      + '<div class="wl-main"><div class="resa-top"><span class="resa-time">' + esc(hm(b.startAt)) + '</span><span class="resa-state">' + esc(t(state)) + '</span></div>'
      + '<div class="wl-name">' + esc(b.customer && b.customer.name) + '</div><div class="wl-meta">' + meta + '</div>'
      + chipsHTML(b) + (b.note ? '<div class="resa-note">' + esc(b.note) + '</div>' : '') + '</div>'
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
  function render() { renderList(); renderCount(); markFloor(); pruneLinks(); billStrip(); }

  /* ── « Arrivé » installe le groupe ───────────────────────────
     La caisse a déjà le geste « Attabler » de la file d'attente
     (caisse-floor/new-table-waitlist.js) : on lui passe la réservation comme
     un groupe. Sa table libre : installée tout de suite, avec les couverts
     réservés. Sinon (occupée, ou pas de table) : le plan s'ouvre et l'hôte
     touche une table libre. Sans plan de salle, le statut suffit. */
  function seat(b) {
    try {
      if (typeof seatPartyAt !== 'function' || typeof hasTables !== 'function' || !hasTables()) return;
      var tb = tableOf(b), size = Math.max(1, Math.round(+b.partySize || 1)), name = (b.customer && b.customer.name) || '';
      var cell = tb && tb.num ? tables[tb.num] : null;
      wlSeating = { id: 'resa-' + b.id, resa: b.id, name: name, size: size, pref: 'peu-importe', addedAt: Date.now() };
      if (cell && cell.status === 'khawya') { seatPartyAt(tb.num); return; }
      var bn = document.getElementById('wl-seat-banner-text');
      if (bn) bn.innerHTML = '<i data-icon="table_restaurant"></i><span>' + esc(tr('pick', { n: name, c: size })) + '</span>';
      document.body.classList.add('is-seating');
      if (typeof setMode === 'function') setMode('salle');
      if (typeof markSeatTables === 'function') markSeatTables();
      try { window.lucide && window.lucide.createIcons(); } catch (_) {}
    } catch (_) {}
  }

  /* ── La table installée garde sa réservation, le temps de l'addition ── */
  var links = {};   // numéro de table → { id, at }
  var linkKey = function (s) { return 'kiwiTillResaTables:' + s; };
  function loadLinks() { try { links = JSON.parse(localStorage.getItem(linkKey(slug)) || '{}') || {}; } catch (_) { links = {}; } }
  function saveLinks() { try { if (slug) localStorage.setItem(linkKey(slug), JSON.stringify(links)); } catch (_) {} }
  function pruneLinks() {
    var now = Date.now(), from = dayStart(now), changed = false, live = null;
    try { live = tables; } catch (_) {}
    Object.keys(links).forEach(function (num) {
      var l = links[num], cell = live && live[num];
      /* Une table rendue libre a fini son service : la réservation la quitte. */
      if (!l || +l.at < from || (cell && cell.status === 'khawya' && now - l.at > 10e3)) { delete links[num]; changed = true; }
    });
    if (changed) saveLinks();
  }
  /* L'acompte reçu se déduit de l'addition (scorecard 307) : une part payée « acompte », jamais des espèces ni de la
     carte (la journée le compte à part, _rules-day-report.js), puis le reste se règle comme une part ordinaire.
     Une réservation ne se déduit qu'une fois sur cette caisse. */
  var applied = {};
  var appliedKey = function (s) { return 'kiwiTillResaDeposits:' + s; };
  function loadApplied() { try { applied = JSON.parse(localStorage.getItem(appliedKey(slug)) || '{}') || {}; } catch (_) { applied = {}; } }
  function saveApplied() { try { if (slug) localStorage.setItem(appliedKey(slug), JSON.stringify(applied)); } catch (_) {} }
  var applying = false;
  function applyDeposit(id) {
    var b = bookings().find(function (x) { return x.id === id; }), dep = b && depositOf(b), table = null;
    try { table = selectedId; } catch (_) {}
    if (!dep || !dep.received || applied[id] || applying || table == null || typeof finalizeTender !== 'function') return;
    var lk = links[String(table)]; if (!lk || lk.id !== id) return;   /* only the booking seated at the open bill */
    try { if (tenderInFlight) { toast(t('busy'), 'warn'); return; } } catch (_) {}
    var dueC = Math.round(currentTotal() * 100), cents = Math.min(dep.cents, dueC);
    if (!(cents > 0)) return;
    if (typeof tillKitSplitStarted === 'function' && tillKitSplitStarted()) { toast(t('busy'), 'warn'); return; }
    var label = tr('saleLabel', { n: (b.customer && b.customer.name) || '' });
    applying = true;   /* one deduction at a time, held until the tender settles */
    var after = function (saleId) {
      applying = false; applied[id] = { at: Date.now(), sale: saleId || '', cents: cents }; saveApplied(); billStrip();
      toast(cents >= dueC ? tr('doneAll', { a: mad(cents) }) : tr('done', { a: mad(cents), r: mad(dueC - cents) }), 'ok');
    };
    resetPayTip();
    if (cents >= dueC) {
      finalizeTender('acompte').then(function () { var e = lastSaleEntry(); after(e && e.id); }, function () { applying = false; toast(t('notRecorded'), 'warn'); });
      return;
    }
    openSplitModal(table);
    var modal = document.getElementById('split-modal'); if (modal) modal.classList.remove('is-open');
    splitState.tipMode = '0'; splitState.customTipPct = 0; splitState.splitMode = 'montant'; splitState.amountParts = [(cents / 100).toFixed(2)];
    launchSplitFlow();
    var part = splitState.flow && splitState.flow.parts[0];
    if (!part) { applying = false; return; }
    part.label = label;
    cashAmountOverride = part.base;
    splitPayCallback = function () { return markSplitPartPaid(0, 'acompte'); };
    finalizeTender('acompte').then(function () {
      cashAmountOverride = null;
      if (!part.paid) { applying = false; toast(t('notRecorded'), 'warn'); return; }
      saveSplitFlow();
      if (typeof tillKitLockedSplit === 'function') tillKitLockedSplit();   /* the rest is the next share on the kit */
      after(part.saleId);
    }, function () { applying = false; cashAmountOverride = null; splitPayCallback = null; toast(t('notRecorded'), 'warn'); });
  }
  function billStrip() {
    var items = document.getElementById('rp-items'); if (!items || !items.parentNode) return;
    var el = document.getElementById('rp-resa'), sel = null;
    try { sel = selectedId; } catch (_) {}
    var l = sel != null ? links[String(sel)] : null;
    var b = l ? bookings().find(function (x) { return x.id === l.id; }) : null;
    if (!b) { if (el) el.remove(); return; }
    if (!el) { el = document.createElement('div'); el.id = 'rp-resa'; el.className = 'rp-resa'; items.parentNode.insertBefore(el, items); }
    var people = +b.partySize || 1, dep = depositOf(b);
    var bits = [people + ' ' + t(people > 1 ? 'people' : 'person'), hm(b.startAt)];
    var html = '<span class="rp-resa-ic"><i data-icon="event_available"></i></span><div class="rp-resa-txt"><b>' + esc(tr('onBill', { n: (b.customer && b.customer.name) || '' })) + '</b>'
      + '<span>' + esc(bits.join(' · ')) + '</span>' + chipsHTML(b)
      + (dep && dep.received ? '<span class="rp-resa-dep">' + esc(t('before')) + '</span>' : '')
      + (dep && dep.received ? (applied[b.id] ? '<span class="rp-resa-dep is-applied">' + esc(tr('applied', { a: mad(applied[b.id].cents) })) + '</span>' : '<button type="button" class="rp-resa-apply" data-resa-apply="' + esc(b.id) + '" data-activation="write"' + (applying ? ' disabled' : '') + '>' + esc(tr('apply', { a: mad(dep.cents) })) + '</button>') : '') + '</div>';
    if (el.innerHTML !== html) { el.innerHTML = html; try { window.lucide && window.lucide.createIcons(); } catch (_) {} }
  }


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
        if (status !== 'checked_in') { Object.keys(links).forEach(function (k) { if (links[k] && links[k].id === id) delete links[k]; }); saveLinks(); }
        save(); render();
        toast(t(status === 'checked_in' ? 'markedIn' : status === 'no_show' ? 'markedOut' : 'back', name), 'ok');
        if (status === 'checked_in') seat(b);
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
    loadLinks(); loadApplied();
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
    + '.resa-card.is-absent{opacity:.6}'
    + '.resa-note{margin-top:6px;font-size:12px;color:var(--ink-3);overflow-wrap:anywhere}'
    + '.resa-card .wl-act{min-height:38px}'
    + '.resa-chips{display:flex;flex-wrap:wrap;gap:6px;margin-top:6px}'
    + '.resa-chip{font-size:11px;font-weight:600;line-height:1.3;padding:3px 8px;border-radius:999px;background:var(--paper-mute,#EFEDE6);color:var(--ink-3)}'
    + '.resa-chip.is-ok{background:var(--mint-tint,#E6F6EE);color:var(--forest)}'
    + '.rp-resa{display:flex;align-items:flex-start;gap:10px;margin:0 0 10px;padding:10px 12px;border:1px solid var(--line);border-radius:var(--r-lg,12px);background:var(--paper)}'
    + '.rp-resa-ic{display:inline-flex;color:var(--forest)}.rp-resa-ic svg,.rp-resa-ic i{width:18px;height:18px}'
    + '.rp-resa-txt{display:flex;flex-direction:column;gap:2px;min-width:0;font-size:12px;color:var(--ink-3)}'
    + '.rp-resa-txt b{font-size:13px;font-weight:600;color:var(--ink)}.rp-resa-dep{font-size:11px}.rp-resa-dep.is-applied{color:var(--forest);font-weight:600}'
    + '.rp-resa-apply{align-self:flex-start;margin-top:6px;min-height:36px;padding:0 12px;border-radius:10px;border:1px solid var(--forest);background:transparent;color:var(--forest);font-family:inherit;font-size:12px;font-weight:600;line-height:1;cursor:pointer}'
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
    document.addEventListener('click', function (e) {
      var btn = e.target.closest && e.target.closest('#rp-resa [data-resa-apply]'); if (btn) applyDeposit(btn.getAttribute('data-resa-apply'));
    });
    /* Le plan se redessine sous ses propres règles : la mention revient après. */
    var queued = false;
    new MutationObserver(function () {
      if (queued || marking) return; queued = true;
      requestAnimationFrame(function () { queued = false; markFloor(); });
    }).observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['data-status'] });
    setInterval(render, 60e3);
    /* Installée par « Arrivé » (ou par la file) : la table garde la réservation. */
    document.addEventListener('kiwi-party-seated', function (e) {
      var d = (e && e.detail) || {}, p = d.party;
      if (!p || !p.resa || d.table == null) return;
      links[String(d.table)] = { id: p.resa, at: Date.now() }; saveLinks(); billStrip();
      toast(tr('seated', { n: p.name || '', t: d.table, c: p.size }), 'ok');
    });
    /* L'addition se réécrit à chaque table ouverte : le rappel suit. */
    (function watchBill(left) {
      var items = document.getElementById('rp-items');
      if (!items) { if (left > 0) setTimeout(function () { watchBill(left - 1); }, 500); return; }
      new MutationObserver(billStrip).observe(items, { childList: true });
    })(20);
    try { window.KiwiCaisseLang && window.KiwiCaisseLang.subscribe && window.KiwiCaisseLang.subscribe(render); } catch (_) {}
    var left = 40;
    (function again() { if (attach()) return; if (--left > 0) setTimeout(again, 250); })();
    document.addEventListener('kiwi-paired', function () { if (!slug) attach(); });
  }
  window.KiwiTillReservations = { render: render, _today: todayList, applyDeposit: applyDeposit };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})();
