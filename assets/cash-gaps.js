/* Kiwi · « Écarts de caisse » (tableau de bord). window.KiwiCashGaps
 *
 * Le mois, comptage par comptage : chaque clôture et chaque passation, qui a
 * compté, ce que Kiwi attendait, ce qui a été trouvé, l'écart (zéro compris).
 * C'est l'autre moitié du comptage à l'aveugle (God mode › blindCount, Jon's
 * Burgers, 29 déc. 2026) : la caisse ne montre plus l'attendu à l'équipe, le
 * propriétaire le lit ici. Même règle que assets/caisse/blind-count.js et
 * functions/api/_blind-count.js (tools/blind-count-server-test.mjs les compare).
 *
 *   button()  le bouton de l'en-tête du Rapport journalier, vide si éteint
 *   open()    la page (aussi le handler « cash-gaps »)
 * Une ligne ouvre le rapport de ce jour. Données : GET /api/cash-counts. */
(function () {
  'use strict';
  var SHOPS = ['jon-s-burgers-blue-tacos'];
  var TXT = {
    fr: { title: 'Écarts de caisse', back: 'Rapport journalier', prev: 'Mois précédent', next: 'Mois suivant',
      total: 'Écart du mois', exact: 'Comptages justes', of: '{a} sur {b}', missing: 'Manque', over: 'En trop', times1: '1 comptage', timesN: '{n} comptages',
      list: 'Comptages du mois', day: 'Jour', time: 'Heure', what: 'Moment', who: 'Compté par', expected: 'Attendu', counted: 'Compté', gap: 'Écart',
      close: 'Clôture', handover: 'Passation', none: 'Non compté', unknown: 'Inconnu',
      empty: 'Aucun comptage ce mois-ci', emptyHint: 'Chaque clôture et chaque passation de caisse apparaît ici, avec son écart.',
      loading: 'Chargement…', fail: 'Comptages indisponibles', failHint: 'Le serveur n’a pas répondu. Réessayez dans un instant.', retry: 'Réessayer', openDay: 'Ouvrir le rapport du {d}' },
    en: { title: 'Till differences', back: 'Daily report', prev: 'Previous month', next: 'Next month',
      total: 'Difference this month', exact: 'Exact counts', of: '{a} of {b}', missing: 'Missing', over: 'Too much', times1: '1 count', timesN: '{n} counts',
      list: 'Counts of the month', day: 'Day', time: 'Time', what: 'When', who: 'Counted by', expected: 'Expected', counted: 'Counted', gap: 'Difference',
      close: 'Closing', handover: 'Handover', none: 'Not counted', unknown: 'Unknown',
      empty: 'No count this month', emptyHint: 'Every closing and every till handover appears here with its difference.',
      loading: 'Loading…', fail: 'Counts unavailable', failHint: 'The server did not answer. Try again in a moment.', retry: 'Try again', openDay: 'Open the report of {d}' },
    ar: { title: 'فروق الصندوق', back: 'التقرير اليومي', prev: 'الشهر السابق', next: 'الشهر التالي',
      total: 'فرق الشهر', exact: 'عمليات عدّ مضبوطة', of: '{a} من {b}', missing: 'الناقص', over: 'الزائد', times1: 'عملية عدّ واحدة', timesN: 'عمليات العدّ: {n}',
      list: 'عمليات العدّ في الشهر', day: 'اليوم', time: 'الساعة', what: 'المناسبة', who: 'من قام بالعدّ', expected: 'المتوقع', counted: 'المعدود', gap: 'الفرق',
      close: 'إقفال', handover: 'تسليم', none: 'لم يُعدّ', unknown: 'غير معروف',
      empty: 'لا يوجد أي عدّ هذا الشهر', emptyHint: 'يظهر هنا كل إقفال وكل تسليم للصندوق مع الفرق.',
      loading: 'جارٍ التحميل…', fail: 'عمليات العدّ غير متاحة', failHint: 'لم يستجب الخادم. أعد المحاولة بعد قليل.', retry: 'أعد المحاولة', openDay: 'فتح تقرير {d}' }
  };
  var month = '', seq = 0, last = 'loading';
  var lang = function () { try { var l = window.KiwiI18n.getLang(); return TXT[l] ? l : 'fr'; } catch (_) { return 'fr'; } };
  var tr = function (k, v) { return String(TXT[lang()][k]).replace(/\{(\w+)\}/g, function (_, x) { return v && v[x] != null ? v[x] : ''; }); };
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var ico = function (n) { return '<i data-icon="' + n + '" aria-hidden="true"></i>'; };
  var locale = function () { return { fr: 'fr-FR', en: 'en-GB', ar: 'ar-MA' }[lang()]; };
  var slug = function () { try { return String(window.KiwiLive.merchant() || ''); } catch (_) { return ''; } };

  function storeName() { try { return String(window.KiwiVenue.getCurrentVenueData().name || ''); } catch (_) { return ''; } }

  function rule(features, merchant) {
    var f = features || {};
    if (f.mallRestaurant !== true) return false;
    return typeof f.blindCount === 'boolean' ? f.blindCount : SHOPS.indexOf(merchant) !== -1;
  }
  function on() { return rule(window.KiwiConfig && window.KiwiConfig.features, slug()); }

  var cur = function () { try { return window.KiwiConfig.countryProfile.currency || 'MAD'; } catch (_) { return 'MAD'; } };
  function amount(cents) {
    var n = Math.abs(Number(cents) || 0) / 100;
    try { return window.KiwiNumber.amount(n); } catch (_) { return n.toFixed(2).replace('.', ','); }
  }
  var signed = function (c) { return (c > 0 ? '+ ' : c < 0 ? '− ' : '') + amount(c); };
  function fmt(o, at) { try { return new Intl.DateTimeFormat(locale() + '-u-nu-latn', o).format(at); } catch (_) { return ''; } }
  var dayLabel = function (d) { return fmt({ weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' }, new Date(d + 'T12:00:00Z')); };
  var monthLabel = function (m) { var s = fmt({ month: 'long', year: 'numeric', timeZone: 'UTC' }, new Date(m + '-15T12:00:00Z')); return s.charAt(0).toUpperCase() + s.slice(1); };
  function clock(at) {
    var o = { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }, C = window.KiwiConfig;
    try { if (C && C.timezone) return new (window.KiwiZoneLaw && window.KiwiZoneLaw.DateTimeFormat || Intl.DateTimeFormat)('en-GB', Object.assign({ timeZone: C.timezone }, o)).format(new Date(at)); } catch (_) {}
    return fmt(o, new Date(at));
  }
  function today() { try { return window.KiwiDayReport.today(); } catch (_) { return new Date().toISOString().slice(0, 10); } }
  function shift(m, n) { return new Date(Date.UTC(+m.slice(0, 4), +m.slice(5) - 1 + n, 1)).toISOString().slice(0, 7); }

  /* Les quatre chiffres, sans DOM. Un comptage absent n'est ni juste ni faux. */
  function totals(counts) {
    var t = { counted: 0, exact: 0, sum: 0, missing: 0, over: 0, short: 0, long: 0 };
    counts.forEach(function (c) {
      if (c.counted == null || c.gap == null) return;
      t.counted++; t.sum += c.gap;
      if (!c.gap) t.exact++;
      else if (c.gap < 0) { t.missing += c.gap; t.short++; } else { t.over += c.gap; t.long++; }
    });
    return t;
  }
  function kpi(label, value, note, unit, warn) {
    return '<div class="kx-kpi' + (warn ? ' warn' : '') + '"><div class="l">' + esc(label) + '</div><div class="v">' + (unit ? '<span class="kpg-ltr">' + esc(value) + '</span>' : esc(value)) + (unit ? '<span class="u">' + esc(cur()) + '</span>' : '') + '</div>'
      + (note ? '<div class="d">' + esc(note) + '</div>' : '') + '</div>';
  }
  var times = function (n) { return n ? (n === 1 ? tr('times1') : tr('timesN', { n: n })) : ''; };
  function gapBadge(c) {
    if (c.counted == null || c.gap == null) return '<span class="kpg-badge neutral">' + esc(tr('none')) + '</span>';
    return '<span class="kpg-badge ' + (c.gap === 0 ? 'good' : c.gap < 0 ? 'bad' : 'warn') + '"><span class="kpg-ltr">' + esc(signed(c.gap) + ' ' + cur()) + '</span></span>';
  }
  function rowHtml(c) {
    var td = function (k, v, cls) { return '<td data-l="' + esc(tr(k)) + '"' + (cls ? ' class="' + cls + '"' : '') + '>' + v + '</td>'; };
    var money = function (v) { return v == null ? '·' : '<span class="kpg-ltr">' + esc(amount(v)) + '</span>'; };
    return '<tr class="kpg-row" tabindex="0" data-cg-day="' + esc(c.day) + '" aria-label="' + esc(tr('openDay', { d: dayLabel(c.day) })) + '">'
      + td('day', '<b>' + esc(dayLabel(c.day)) + '</b>') + td('time', '<span class="kpg-ltr">' + esc(clock(c.at)) + '</span>') + td('what', esc(tr(c.type === 'handover' ? 'handover' : 'close')))
      + td('who', esc(c.by || tr('unknown')), c.by ? '' : 'z') + td('expected', money(c.expected), 'num') + td('counted', money(c.counted), 'num' + (c.counted == null ? ' z' : '')) + td('gap', gapBadge(c), 'k num') + '</tr>';
  }
  function bodyHtml(state) {
    var bar = '<div class="kpg-toolbar" data-zone="toolbar"><div class="kpg-step">'
      + '<button type="button" class="kb-icon sm" data-cg="prev" aria-label="' + esc(tr('prev')) + '">' + ico('chevron_left') + '</button><b>' + esc(monthLabel(month)) + '</b>'
      + '<button type="button" class="kb-icon sm" data-cg="next" aria-label="' + esc(tr('next')) + '"' + (month >= today().slice(0, 7) ? ' disabled' : '') + '>' + ico('chevron_right') + '</button></div></div>';
    var note = function (icon, title, hint, act) {
      return bar + '<div data-zone="content"><div class="kx-empty" role="status"><div class="ico">' + ico(icon) + '</div><h3>' + esc(title) + '</h3>' + (hint ? '<p>' + esc(hint) + '</p>' : '') + (act || '') + '</div></div>';
    };
    if (state === 'loading') return note('history', tr('loading'));
    if (state === 'fail') return note('warning', tr('fail'), tr('failHint'), '<button type="button" class="kb" data-cg="retry">' + esc(tr('retry')) + '</button>');
    if (!state.length) return note('history', tr('empty'), tr('emptyHint'));
    var t = totals(state), cols = ['day', 'time', 'what', 'who', 'expected', 'counted', 'gap'];
    return bar + '<div class="kx-kpi-strip" data-zone="figures">'
      + kpi(tr('total'), signed(t.sum), '', true, t.sum < 0) + kpi(tr('exact'), tr('of', { a: t.exact, b: t.counted }))
      + kpi(tr('missing'), amount(t.missing), times(t.short), true) + kpi(tr('over'), amount(t.over), times(t.long), true) + '</div>'
      + '<div class="kpg-card" data-zone="content"><div class="kpg-card-head"><h2>' + esc(tr('list')) + '</h2></div>'
      + '<table class="kpg-rows kcg-table"><thead><tr>' + cols.map(function (k) { return '<th' + (/expected|counted|gap/.test(k) ? ' class="num"' : '') + '>' + esc(tr(k)) + '</th>'; }).join('') + '</tr></thead><tbody>'
      + state.map(rowHtml).join('') + '</tbody></table></div>';
  }

  /* Même tableau que les autres pages (sold-insights.js) : pleine largeur, montants à droite. */
  function style() {
    if (document.getElementById('cash-gaps-css')) return;
    var s = document.createElement('style');
    s.id = 'cash-gaps-css';
    s.textContent = '@media(min-width:641px){.kpg .kcg-table{width:100%;border-collapse:collapse}'
      + '.kpg .kcg-table th{padding:0 10px 10px;font-size:13px;font-weight:500;text-align:start;color:var(--n-500);border-bottom:1px solid var(--n-200)}'
      + '.kpg .kcg-table td{padding:12px 10px;font-size:14px;border-bottom:1px solid var(--n-100)}.kpg .kcg-table tr:last-child td{border-bottom:0}'
      + '.kpg .kcg-table .num{text-align:end;white-space:nowrap;font-variant-numeric:tabular-nums}.kpg .kcg-table th:first-child,.kpg .kcg-table td:first-child{padding-inline-start:0}.kpg .kcg-table th:last-child,.kpg .kcg-table td:last-child{padding-inline-end:0}'
      + '.kpg .kcg-table tbody tr:hover td{background:var(--n-50)}}'
      + '.kpg .kcg-table b{font-weight:500}.kpg .kcg-table .kpg-row{cursor:pointer}.kpg .kcg-table .kpg-row:focus-visible{outline:2px solid var(--atlas);outline-offset:-2px}';
    document.head.appendChild(s);
  }
  function paint(state) {
    style();
    last = state;
    var page = window.Kiwi.appPage('rapport', { title: tr('title'), subtitle: storeName(),
      actions: '<button type="button" class="kb" data-action="nav-rapport">' + ico('receipt_long') + '<span>' + esc(tr('back')) + '</span></button>',
      body: '<div data-cash-gaps>' + bodyHtml(state) + '</div>' });
    var el = page && page.el;
    if (!el) return;
    var go = function (e) {
      var b = e.target.closest('[data-cg]'), row = e.target.closest('[data-cg-day]');
      if (b) { var a = b.getAttribute('data-cg'); if (a === 'prev') month = shift(month, -1); if (a === 'next') month = shift(month, 1); load(); }
      else if (row && window.Kiwi.handlers['nav-rapport']) window.Kiwi.handlers['nav-rapport'](null, row.getAttribute('data-cg-day'));
    };
    el.addEventListener('click', go);
    el.addEventListener('keydown', function (e) { if ((e.key === 'Enter' || e.key === ' ') && e.target.matches && e.target.matches('[data-cg-day]')) { e.preventDefault(); go(e); } });
  }
  var shown = function () { return !!document.querySelector('.dash-genpage [data-cash-gaps]'); };
  function load() {
    var mine = ++seq, asked = month, m = slug();
    paint('loading');
    fetch('/api/cash-counts?merchant=' + encodeURIComponent(m) + '&month=' + asked, { credentials: 'same-origin', headers: { Accept: 'application/json' } })
      .then(function (r) { return r.ok ? r.json() : Promise.reject(new Error('http')); })
      .then(function (d) { return Array.isArray(d.counts) ? d.counts : Promise.reject(new Error('shape')); })
      .catch(function () { return 'fail'; })
      .then(function (state) { if (mine === seq && slug() === m && shown()) paint(state); });   // la page a changé, ou un autre mois est demandé
  }
  function open() {
    if (!window.Kiwi || !window.Kiwi.appPage) return;
    month = today().slice(0, 7);
    load();
  }
  function button() {
    return on() ? '<button type="button" class="kb" data-action="cash-gaps">' + ico('payments') + '<span>' + esc(tr('title')) + '</span></button>' : '';
  }
  window.addEventListener('kiwi:langchange', function () { if (shown()) paint(last); });
  open.button = button;   // le Rapport journalier le lit par son handler
  window.KiwiCashGaps = { open: open, button: button, rule: rule, totals: totals };
  if (window.Kiwi && window.Kiwi.handlers) window.Kiwi.handlers['cash-gaps'] = open;
})();
