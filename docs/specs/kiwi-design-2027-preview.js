(function () {
  'use strict';
  /* The frames above are static markup written once. Nothing here renders them
     from the fixture: the checks derive every expected value from the fixture's
     sources (lines, prices, the order log, the ticket log, dated visits, the
     clock, the tallies, the cash movements) and compare it with the text the
     frames draw. The mutation self-test then breaks one source or one frame at a
     time and confirms that the named check goes red (spec §18.0). */
  var FX0 = JSON.parse(document.getElementById('fixture').textContent);
  function copy(o) { return JSON.parse(JSON.stringify(o)); }
  function mins(t) { var p = String(t).split(':'); return (+p[0]) * 60 + (+p[1]); }
  function money(v, dec) { var s = Math.abs(v).toLocaleString('en-US', { minimumFractionDigits: dec, maximumFractionDigits: dec }); return (v < 0 ? '−' : '') + s; }
  /* KiwiFormat (§6.3, revision 9, M3): named locale tags, then assembled from Intl's formatToParts by part type, so the
     output does not depend on which grouping space, bidi marks or minus a browser's ICU emits. The expected strings of
     checks 1 and 14 come from here, and FORMAT_VECTORS (the §6.3 table) is asserted first, in check 1. */
  var KF = (function () {
    var TAG = { en: 'en-GB', fr: 'fr-FR', ar: 'ar-MA-u-nu-latn' };
    var SEP = { en: [',', '.'], fr: ['\u00a0', ','], ar: ['\u00a0', ','] };
    var PCT = { en: '%', fr: '\u00a0%', ar: '\u00a0%' };
    var KMS = { en: ['K', 'M'], fr: ['\u00a0k', '\u00a0M'], ar: ['\u00a0ألف', '\u00a0مليون'] };
    var BAN = /[\u200e\u200f\u061c\u202f-]/;
    function out(s) { if (BAN.test(s)) throw new Error('KiwiFormat emitted a banned character in "' + s + '"'); return s; }
    function parts(L, v, o) { return new Intl.NumberFormat(TAG[L], o).formatToParts(v); }
    /* Number parts by type: digits kept, group and decimal from SEP, every minus is U+2212, literals (bidi marks, spaces) dropped. */
    function digits(ps, L) { return ps.map(function (p) { return p.type === 'integer' || p.type === 'fraction' ? p.value : p.type === 'group' ? SEP[L][0] : p.type === 'decimal' ? SEP[L][1] : p.type === 'minusSign' ? '\u2212' : p.type === 'plusSign' ? '+' : ''; }).join(''); }
    /* Revision 10 (P3): round first, so a value that rounds to zero is 0 with no sign (never \u22120.00). */
    function z(v, dec) { var r = Math.round(v * Math.pow(10, dec)) / Math.pow(10, dec); return r === 0 ? 0 : r; }
    function num(v, dec, L) { return out(digits(parts(L, z(v, dec), { minimumFractionDigits: dec, maximumFractionDigits: dec, signDisplay: 'auto' }), L)); }
    function signed(v, dec, L) { return out(digits(parts(L, z(v, dec), { minimumFractionDigits: dec, maximumFractionDigits: dec, signDisplay: 'exceptZero' }), L)); }
    function pct(v, L) { return out(digits(parts(L, z(v, 3), { style: 'percent', minimumFractionDigits: 1, maximumFractionDigits: 1, signDisplay: 'exceptZero' }), L) + PCT[L]); }
    /* Revision 24 (P4, M2): a share, a part of a whole and never a change: whole, unsigned (signDisplay 'auto'). */
    function share(v, L) { return out(digits(parts(L, z(v, 2), { style: 'percent', maximumFractionDigits: 0, signDisplay: 'auto' }), L) + PCT[L]); }
    function compact(v, L) { var m = Math.abs(v) >= 1e6 ? 1 : 0; return out(digits(parts(L, v / (m ? 1e6 : 1e3), { maximumFractionDigits: 1 }), L) + KMS[L][m]); }
    function dparts(iso, L, o) { var r = {}; new Intl.DateTimeFormat(TAG[L], Object.assign({ timeZone: 'UTC' }, o)).formatToParts(new Date(iso + 'T12:00:00Z')).forEach(function (p) { r[p.type] = p.value; }); return r; }
    /* Dates are assembled from weekday, day and month only, in that order, joined by a space: no comma of any script. */
    function date(iso, L) { var d = dparts(iso, L, { weekday: 'long', day: 'numeric', month: 'long' }); return out(d.weekday + ' ' + d.day + ' ' + d.month); }
    function short(iso, L) { var d = dparts(iso, L, { day: 'numeric', month: 'short' }); return out(d.day + ' ' + d.month); }
    function time(hm, L) { var d = new Intl.DateTimeFormat(TAG[L], { timeZone: 'UTC', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date('2026-01-01T' + hm + ':00Z')), r = {}; d.forEach(function (p) { r[p.type] = p.value; }); return out(r.hour + ':' + r.minute); }
    /* Revision 10 (P2): relative days. 0 and 1 day back with numeric 'auto' (today, yesterday); 2 or more with numeric
       'always' ("2 days ago", never ICU's "avant-hier" or "أول أمس"); bidi marks dropped and U+2019 written as U+0027,
       the apostrophe every keyed string uses. */
    function rel(n, L) { var f = new Intl.RelativeTimeFormat(TAG[L], { numeric: n < 2 ? 'auto' : 'always' }); return out(f.formatToParts(-n, 'day').map(function (p) { return p.type === 'integer' ? p.value : p.value.replace(/[\u200e\u200f\u061c]/g, '').replace(/\u2019/g, "'"); }).join('')); }
    function weekday(iso, L) { return out(dparts(iso, L, { weekday: 'long' }).weekday); }
    return { TAG: TAG, num: num, signed: signed, pct: pct, share: share, compact: compact, date: date, short: short, time: time, rel: rel, weekday: weekday };
  })();
  /* §6.3's test-vector table, shared with format-vectors-test (§20): [function, input, EN, FR, AR]. U+00A0 is written \u00a0. */
  var FORMAT_VECTORS = [
    ['num', [19174.5, 2], '19,174.50', '19\u00a0174,50', '19\u00a0174,50'],
    ['num', [19174, 0], '19,174', '19\u00a0174', '19\u00a0174'],
    ['num', [-1127, 0], '\u22121,127', '\u22121\u00a0127', '\u22121\u00a0127'],
    ['pct', [-0.05551], '\u22125.6%', '\u22125,6\u00a0%', '\u22125,6\u00a0%'],
    ['pct', [0.042], '+4.2%', '+4,2\u00a0%', '+4,2\u00a0%'],
    ['compact', [20000], '20K', '20\u00a0k', '20\u00a0ألف'],
    ['compact', [30100], '30.1K', '30,1\u00a0k', '30,1\u00a0ألف'],
    ['date', ['2026-10-12'], 'Monday 12 October', 'lundi 12 octobre', 'الاثنين 12 أكتوبر'],
    ['short', ['2026-10-03'], '3 Oct', '3 oct.', '3 أكتوبر'],
    ['time', ['17:39'], '17:39', '17:39', '17:39'],
    ['num', [-0.004, 2], '0.00', '0,00', '0,00'],
    ['signed', [23, 0], '+23', '+23', '+23'],
    ['signed', [-1127, 0], '\u22121,127', '\u22121\u00a0127', '\u22121\u00a0127'],
    ['signed', [-0.004, 2], '0.00', '0,00', '0,00'],
    ['pct', [0], '0.0%', '0,0\u00a0%', '0,0\u00a0%'],
    ['share', [0.8159], '82%', '82\u00a0%', '82\u00a0%'],
    ['share', [0.05], '5%', '5\u00a0%', '5\u00a0%'],
    ['share', [1.234], '123%', '123\u00a0%', '123\u00a0%'],
    ['rel', [0], 'today', "aujourd'hui", 'اليوم'],
    ['rel', [1], 'yesterday', 'hier', 'أمس'],
    ['rel', [2], '2 days ago', 'il y a 2 jours', 'قبل يومين'],
    ['rel', [11], '11 days ago', 'il y a 11 jours', 'قبل 11 يومًا'],
    ['weekday', ['2026-10-05'], 'Monday', 'lundi', 'الاثنين']
  ];
  function vectors() {
    var L = ['en', 'fr', 'ar'];
    for (var i = 0; i < FORMAT_VECTORS.length; i++) for (var j = 0; j < 3; j++) {
      var v = FORMAT_VECTORS[i], got = KF[v[0]].apply(null, v[1].concat([L[j]]));
      if (got !== v[2 + j]) return 'KiwiFormat.' + v[0] + '(' + v[1].join(', ') + ') in ' + KF.TAG[L[j]] + ' gives "' + got + '", the §6.3 vector is "' + v[2 + j] + '"';
    }
  }
  function num(v, dec, lang) { return KF.num(v, dec, lang === 'ar' ? 'ar' : 'en'); }
  function unit(lang) { return lang === 'ar' ? 'درهم' : 'MAD'; }
  /* Revision 10 (M1): only markup whitespace (ASCII space, tab, newline) is collapsed. U+00A0, U+202F and every other
     code point stay as drawn, so an ordinary space where §6.3 puts U+00A0 fails the comparison. */
  var NB = '\u00a0';
  function fold(s) { return String(s).replace(/[ \t\n\r]+/g, ' ').trim(); }
  /* AR noun forms for "customer" after من أصل (§9.2 table). */
  function arOfCustomers(n) { var m = n % 100; return n === 1 ? 'من أصل زبون واحد' : n === 2 ? 'من أصل زبونين' : (m >= 3 && m <= 10) ? 'من أصل ' + n + ' زبناء' : (m >= 11 && m <= 99) ? 'من أصل ' + n + ' زبونًا' : 'من أصل ' + n + ' زبون'; }
  function esc(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;'); }
  function txt(n) { return n ? fold(n.textContent) : ''; }
  /* Names the difference when two strings differ only by the kind of space, which the eye cannot see in a message. */
  function sp(got, want) { return got !== want && got.replace(/\u00a0/g, ' ') === String(want).replace(/\u00a0/g, ' ') ? ' (an ordinary space where §6.3 puts U+00A0)' : ''; }
  function need(v, what) { if (v === undefined || v === null || v === false) throw new Error('missing reference: ' + what); return v; }
  function days(a, b) { return Math.round((Date.parse(a + 'T00:00:00Z') - Date.parse(b + 'T00:00:00Z')) / 86400000); }
  /* Dates and times are derived from FX.date and FX.now, never typed (§17, revision 8, F3). */
  function dayLabel(iso, L) { return (L === 'ar' ? 'اليوم · ' : 'Today · ') + KF.date(iso, L); }
  /* §9.6 copy the paid moment may draw under the amount (revision 8, F1). */
  var PAID_LINE = { saved: 'Saved on this till', screen: 'Recorded on this screen only. Keep the till open.' };
  function bag(lines) { var m = {}; lines.forEach(function (l) { m[l[0]] = (m[l[0]] || 0) + l[1]; }); return Object.keys(m).sort().map(function (k) { return k + '×' + m[k]; }).join(', '); }

  /* ---------- frames ---------- */
  var MOCKS = ['home', 'home-se', 'home-ar', 'orders', 'till', 'customers', 'ai', 'ai-shop'];
  /* The Home frames and the locale each is drawn in (spec §6.3). */
  var HOMES = [['home', 'en'], ['home-se', 'en'], ['home-ar', 'ar']];
  function frame(mock) { return document.getElementById('t-' + mock).content.firstElementChild.cloneNode(true); }
  function frameSet() { var R = {}; MOCKS.forEach(function (m) { R[m] = frame(m); }); return R; }
  function one(root, sel, what) { return need(root.querySelector(sel), what || sel); }
  /* Revision 17 (M4): what an icon DRAWS is the path data of the symbol its <use> references. The symbol is identified by
     that path data, hashed and looked up in ICON_HASH, which a script generated from the vendored files in
     assets/icons/material/ (viewBox and every path's d; the kit self-test re-reads the files when the page is served).
     So a symbol whose paths were swapped, emptied or given any attribute but d draws nothing that has a name here, and
     neither data-i (a label) nor the href id (a reference) can stand in for the drawing. '' means nothing known is drawn. */
  var ICON_HASH = {"arrow_downward":"9bfb69b716140f6f","arrow_upward":"f172561975c5c049","auto_awesome":"43cb0d58d0e9a2d8","bar_chart":"e342473d737fff61","battery_5_bar":"4c87a66d6e8c93d5","call_split":"416ad10b8d59ab3b","check_circle":"98883ffd74bdef09","chevron_right":"c680b83d9792d741","close":"2a0b2754b36c3cf6","credit_card":"d1923852d043b3c6","dashboard":"aa526e721b536ef6","dialpad":"ceafb77e8453104c","edit_note":"b178d8050e4d3795","expand_more":"20fc793bca5e883b","filter_list":"b21bc7dcc936cd9c","group":"571cd3d255ee75a2","list":"4db817bd035e8a61","mic":"67e3d42e83378194","more_horiz":"8a2d76338b7c1523","notifications":"0e4370b18acd3fc9","payments":"c4c9daa2e4a2d508","pending_actions":"2b59574a755b51c2","percent":"b9a8819249ca4b5a","person_add":"afbd35235bc03953","print":"19b4caa3cc023023","receipt_long":"b6e1f6b009b092ee","restaurant":"43c7731cbff3f238","schedule":"ff994480874495ac","search":"e6e4d760d8e0a636","send":"dde43f8c3ed6147c","shopping_bag":"f02f099e3d99ccea","skillet":"f2e780bebeb7f6a2","star":"82e212d8a5d32450","table_restaurant":"6130d952575027d2","today":"9929b6400bf41016","tune":"b7cbdffaac797348","undo":"03b30d0eef705920","upload":"d017f82afb4444c0"}, HASH_ICON = {};
  Object.keys(ICON_HASH).forEach(function (k) { HASH_ICON[ICON_HASH[k]] = k; });
  function fnv(str) { var h = 0x811c9dc5; for (var i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; } return ('0000000' + h.toString(16)).slice(-8); }
  function pathKey(vb, ds) { var k = vb + '\n' + ds.join('\n'); return fnv(k) + fnv(k.split('').reverse().join('')); }
  function symbolName(sym) {
    if (!sym || sym.tagName.toLowerCase() !== 'symbol') return '';
    var extra = [].filter.call(sym.attributes, function (a) { return a.name !== 'id' && a.name !== 'viewBox'; }); if (extra.length) return '';
    var kids = sym.children, ds = [];
    for (var i = 0; i < kids.length; i++) { var k = kids[i]; if (k.tagName.toLowerCase() !== 'path' || k.attributes.length !== 1 || !k.hasAttribute('d')) return ''; ds.push(k.getAttribute('d')); }
    return ds.length ? (HASH_ICON[pathKey(sym.getAttribute('viewBox') || '', ds)] || '') : '';
  }
  function glyph(el) {
    if (!el) return '';
    var u = el.tagName && el.tagName.toLowerCase() === 'use' ? el : el.querySelector('use'); if (!u) return '';
    var id = (u.getAttribute('href') || u.getAttribute('xlink:href') || '').replace(/^#/, '');
    return id ? symbolName(document.getElementById(id)) : '';
  }
  /* Revision 17 (M4): is this icon actually painted, as a reader sees it? Called inside painted(), so computed style is
     real. From the <use> up to the frame root: visible, opacity above 0, no display:none, no scale or rotate, and no
     transform except §9.5's scaleX(-1) on the icon element itself when it is .mir and its glyph may mirror; no transform
     attribute on the use or its svg. The fill on the <use> and on its svg must be the icon's own colour, which must not be
     transparent; fill-opacity above 0; and the box must have an area. Returns '' or what is wrong. */
  var MIRRORS = { chevron_left: 1, chevron_right: 1, arrow_back: 1, arrow_forward: 1, send: 1, backspace: 1, undo: 1, redo: 1, logout: 1, open_in_new: 1, reply: 1 };
  var MIRROR_MATRIX = 'matrix(-1, 0, 0, 1, 0, 0)';
  function drawnErr(ms, F) {
    var svg = ms.querySelector('svg'), u = svg && svg.querySelector('use'), lab = ms.getAttribute('data-i');
    if (!u) return 'draws no use';
    if (u.hasAttribute('transform') || svg.hasAttribute('transform')) return 'carries a transform attribute';
    /* Revision 19 (M5): where the glyph sits. The <use> spans the whole box (no x or y, width and height 100 %), and the svg
       carries no viewBox or preserveAspectRatio, so its box is the glyph's viewport. The drawn glyph is measured too, below. */
    var ux = u.getAttribute('x'), uy = u.getAttribute('y'), cu = getComputedStyle(u);
    if ((ux !== null && parseFloat(ux) !== 0) || (uy !== null && parseFloat(uy) !== 0) || parseFloat(cu.x || 0) !== 0 || parseFloat(cu.y || 0) !== 0) return 'its use is offset (x ' + (ux || cu.x) + ', y ' + (uy || cu.y) + ')';
    if (u.getAttribute('width') !== '100%' || u.getAttribute('height') !== '100%') return 'its use is sized ' + u.getAttribute('width') + ' by ' + u.getAttribute('height') + ', not the whole box';
    if (svg.hasAttribute('viewBox') || svg.hasAttribute('preserveAspectRatio')) return 'its svg carries a viewBox (' + svg.getAttribute('viewBox') + ')';
    var chain = [u, svg], n = ms; while (n) { chain.push(n); if (n === F) break; n = n.parentElement; }
    for (var i = 0; i < chain.length; i++) {
      var c = getComputedStyle(chain[i]), who = i === 0 ? 'its use' : i === 1 ? 'its svg' : chain[i] === ms ? 'the icon' : 'an ancestor (' + chain[i].tagName.toLowerCase() + (chain[i].className && typeof chain[i].className === 'string' ? '.' + chain[i].className.split(' ').join('.') : '') + ')';
      if (c.display === 'none') return who + ' is display:none';
      if (c.visibility !== 'visible') return who + ' is visibility:' + c.visibility;
      if (!(parseFloat(c.opacity) > 0)) return who + ' has opacity ' + c.opacity;
      if (c.scale && c.scale !== 'none') return who + ' has scale ' + c.scale;
      if (c.rotate && c.rotate !== 'none') return who + ' has rotate ' + c.rotate;
      if (c.transform !== 'none' && !(chain[i] === ms && ms.classList.contains('mir') && MIRRORS[lab] && c.transform === MIRROR_MATRIX)) return who + ' has transform ' + c.transform + (chain[i] === ms && c.transform === MIRROR_MATRIX ? ' but ' + lab + ' may not mirror (§9.5)' : '');
      /* Revision 18 (M1): the paint effects that can hide a drawing without touching the properties above. */
      var fx = paintFx(c); if (fx) return who + ' has ' + fx;
      /* Revision 19 (M5): a stroke widens the glyph into a block; the icon, its svg and its use may paint nothing but the
         glyph, so no shadow and no background image on them; an ancestor may not lay an inset shadow over its content. */
      if (i < 2 && c.stroke !== 'none') return who + ' has stroke ' + c.stroke;
      if (i < 3 && c.boxShadow !== 'none') return who + ' has box-shadow ' + c.boxShadow;
      if (i < 3 && c.backgroundImage !== 'none') return who + ' has background-image ' + c.backgroundImage;
      if (i >= 3 && /inset/.test(c.boxShadow)) return who + ' has an inset box-shadow';
      /* The contrast read below composites background colours only, so an image behind an icon is refused, not left unread. */
      if (i >= 3 && c.backgroundImage !== 'none') return who + ' has a background image behind it';
    }
    /* Revision 21 (F1): an element of the chain sent behind (a negative z-index) under a background painted between it and
       its stacking context's root; then the positioned pseudo-elements of the icon and its ancestors, summed. */
    var be = behindErr(chain.slice(1), ms); if (be) return be;
    var pce = pseudoCoverErr(chain.slice(2), ms); if (pce) return pce;
    /* Revision 18 (M1): the sprite's own path, as styled in the document. A rule that reaches the symbol's path (a fill,
       an opacity, a filter) is copied into every <use> of it, so it is read here: nothing may be set on it but what it
       inherits from the sprite. */
    var sp = document.getElementById('kiwi-sprite'), spc = getComputedStyle(sp), sy = document.getElementById((u.getAttribute('href') || '').replace(/^#/, ''));
    var paths = sy ? sy.querySelectorAll('path') : [];
    for (var pi = 0; pi < paths.length; pi++) {
      var pc = getComputedStyle(paths[pi]);
      if (pc.display === 'none' || pc.visibility !== 'visible' || !(parseFloat(pc.opacity) > 0) || !(parseFloat(pc.fillOpacity) > 0)) return 'its sprite path is hidden (' + pc.display + ', ' + pc.visibility + ', opacity ' + pc.opacity + ', fill-opacity ' + pc.fillOpacity + ')';
      if (pc.fill !== spc.fill) return 'its sprite path sets its own fill, ' + pc.fill;
      if (pc.stroke !== spc.stroke) return 'its sprite path sets its own stroke, ' + pc.stroke;
      if (pc.transform !== 'none') return 'its sprite path has transform ' + pc.transform;
      var pfx = paintFx(pc); if (pfx) return 'its sprite path has ' + pfx;
    }
    var col = getComputedStyle(ms).color, fu = getComputedStyle(u), fs = getComputedStyle(svg);
    if (/rgba\([^)]*,\s*0\)$/.test(col) || col === 'transparent') return 'its colour is transparent';
    if (fu.fill !== col) return 'its use is filled ' + fu.fill + ', not its colour ' + col;
    if (fs.fill !== col) return 'its svg is filled ' + fs.fill + ', not its colour ' + col;
    if (!(parseFloat(fu.fillOpacity) > 0) || !(parseFloat(fs.fillOpacity) > 0)) return 'its fill-opacity is 0';
    var r = svg.getBoundingClientRect(); if (!(r.width > 0 && r.height > 0)) return 'its box has no area';
    /* Revision 19 (M5): the glyph as drawn, the <use>'s rendered box, has an area and lies inside the icon's box. */
    var gr = u.getBoundingClientRect();
    if (!(gr.width > 0 && gr.height > 0)) return 'its glyph is drawn with no area';
    if (gr.left < r.left - 1 || gr.top < r.top - 1 || gr.right > r.right + 1 || gr.bottom > r.bottom + 1) return 'its glyph is drawn outside its box';
    /* Revision 18 (M1): inside every box that clips it, the frame included (overflow other than visible, or paint
       containment). One exception: an icon inside a frame's scroll region (.clip) may run past that region's bottom edge,
       because that is content the reader scrolls to (Home's and Orders' lower rows); it may not leave it to the side or
       above. So a check cannot tell an icon moved below the fold from one that is there by design. */
    var scroller = ms.closest('.clip');
    for (var a = ms.parentElement; a; a = a.parentElement) {
      var ac = getComputedStyle(a);
      if (a === F || ac.overflowX !== 'visible' || ac.overflowY !== 'visible' || /paint|strict|content/.test(ac.contain)) {
        var ar = a.getBoundingClientRect(), below = r.bottom > ar.bottom + 0.5;
        if (r.left < ar.left - 0.5 || r.top < ar.top - 0.5 || r.right > ar.right + 0.5 || (below && !(scroller && r.top >= ar.top - 0.5))) return 'lies outside a box that clips it (' + a.tagName.toLowerCase() + (typeof a.className === 'string' && a.className ? '.' + a.className.split(' ').join('.') : '') + ')';
      }
      if (a === F) break;
    }
    /* Revision 18 (M1): it stands out from what it is drawn on: at least 3:1 (WCAG 1.4.11) against the first opaque
       background behind it, semi-transparent backgrounds composited on the way up. */
    var bg = backdrop(ms, F), fg = rgba(col), cr = contrast(mix(fg, bg), bg);
    if (cr < 3) return 'is ' + cr.toFixed(2) + ':1 against its background ' + 'rgb(' + bg.slice(0, 3).map(Math.round).join(', ') + ')';
    return '';
  }
  function nameOf(el, ms) { return el === ms ? 'the icon' : el.tagName && el.tagName.toLowerCase() === 'svg' && el.parentElement === ms ? 'its svg' : 'an ancestor (' + el.tagName.toLowerCase() + (typeof el.className === 'string' && el.className ? '.' + el.className.split(' ').join('.') : '') + ')'; }
  /* Revision 21 (F1): every property that makes an element the containing block of a positioned descendant, read from
     computed style: a position other than static (not for a fixed box), transform, translate, rotate, scale, perspective,
     filter, backdrop-filter, transform-style preserve-3d, will-change naming any of those, contain layout, paint, strict or
     content, a container-type other than normal, and content-visibility auto. */
  function makesCB(c, fixed) {
    if (!fixed && c.position !== 'static') return true;
    if (c.transform !== 'none' || (c.translate && c.translate !== 'none') || (c.rotate && c.rotate !== 'none') || (c.scale && c.scale !== 'none')) return true;
    if ((c.perspective && c.perspective !== 'none') || (c.filter && c.filter !== 'none') || c.transformStyle === 'preserve-3d') return true;
    var bf = c.backdropFilter || c.webkitBackdropFilter; if (bf && bf !== 'none') return true;
    if (/transform|translate|rotate|scale|perspective|filter/.test(c.willChange || '')) return true;
    if (/layout|paint|strict|content/.test(c.contain || '')) return true;
    if (c.containerType && c.containerType !== 'normal') return true;
    return c.contentVisibility === 'auto';
  }
  /* Revision 21 (F1): every property that makes an element the root of a stacking context, read from computed style. */
  function stackRoot(el) {
    for (var a = el.parentElement; a; a = a.parentElement) {
      if (a === document.documentElement) return a;
      var c = getComputedStyle(a), pc = a.parentElement ? getComputedStyle(a.parentElement) : null, item = pc && /flex|grid/.test(pc.display);
      if ((c.position !== 'static' || item) && c.zIndex !== 'auto') return a;
      if (c.position === 'fixed' || c.position === 'sticky' || parseFloat(c.opacity) < 1 || c.isolation === 'isolate' || c.mixBlendMode !== 'normal') return a;
      if (c.transform !== 'none' || (c.translate && c.translate !== 'none') || (c.rotate && c.rotate !== 'none') || (c.scale && c.scale !== 'none') || (c.perspective && c.perspective !== 'none')) return a;
      var bf = c.backdropFilter || c.webkitBackdropFilter, mk = c.maskImage || c.webkitMaskImage;
      if ((c.filter && c.filter !== 'none') || (bf && bf !== 'none') || (c.clipPath && c.clipPath !== 'none') || (mk && mk !== 'none')) return a;
      if (/layout|paint|strict|content/.test(c.contain || '') || (c.containerType && c.containerType !== 'normal')) return a;
      if (/opacity|transform|translate|rotate|scale|perspective|filter|isolation|mix-blend-mode|z-index|clip-path|mask/.test(c.willChange || '')) return a;
    }
    return document.documentElement;
  }
  /* Revision 21 (F1): an element whose z-index is negative (positioned, or a flex or grid item) paints just above its
     stacking context root's own background, so any background painted by an ancestor between the two is drawn over it. */
  function behindErr(els, ms) {
    for (var i = 0; i < els.length; i++) {
      var el = els[i], c = getComputedStyle(el), pc = el.parentElement ? getComputedStyle(el.parentElement) : null;
      if (!(parseInt(c.zIndex, 10) < 0) || (c.position === 'static' && !(pc && /flex|grid/.test(pc.display)))) continue;
      var sc = stackRoot(el);
      for (var a = el.parentElement; a && a !== sc; a = a.parentElement) {
        var ac = getComputedStyle(a);
        if (rgba(ac.backgroundColor)[3] > 0 || ac.backgroundImage !== 'none') return nameOf(el, ms) + ' is sent behind (z-index ' + c.zIndex + ') the background of ' + nameOf(a, ms);
      }
    }
    return '';
  }
  /* Revision 19 (M5); revision 21 (F1): the box of each ::before and ::after of the icon and of its ancestors that is
     positioned (absolute or fixed), not sent behind (a negative z-index paints under the in-flow content of its stacking
     context, the icon included) and paints something (a background, an image, a border, a shadow or text). The box comes
     from its containing block (makesCB), its resolved offsets, margins and size, scaled as the frame is drawn. */
  function pseudoBoxes(el, ms, k) {
    var out = [], sides = ['::before', '::after'];
    for (var i = 0; i < sides.length; i++) {
      var p = getComputedStyle(el, sides[i]);
      if (!p.content || p.content === 'none' || p.content === 'normal' || p.display === 'none') continue;
      if (p.position !== 'absolute' && p.position !== 'fixed') continue;
      if (parseInt(p.zIndex, 10) < 0) continue;
      var paints = rgba(p.backgroundColor)[3] > 0 || p.backgroundImage !== 'none' || p.boxShadow !== 'none'
        || ['Top', 'Right', 'Bottom', 'Left'].some(function (s) { return parseFloat(p['border' + s + 'Width']) > 0 && rgba(p['border' + s + 'Color'])[3] > 0; })
        || (/^["'].+["']$/.test(p.content));
      if (!paints) continue;
      var fixed = p.position === 'fixed', cb = el;
      while (cb && cb !== document.documentElement && !makesCB(getComputedStyle(cb), fixed)) cb = cb.parentElement;
      var bl, bt;
      if (!cb || cb === document.documentElement) { if (fixed) { bl = 0; bt = 0; } else { var dr = document.documentElement.getBoundingClientRect(); bl = dr.left; bt = dr.top; } }
      else { var q = cb.getBoundingClientRect(), qc = getComputedStyle(cb); bl = q.left + k * parseFloat(qc.borderLeftWidth); bt = q.top + k * parseFloat(qc.borderTopWidth); }
      var w = parseFloat(p.width), h = parseFloat(p.height);
      if (isNaN(w) || isNaN(h)) continue;
      if (p.boxSizing !== 'border-box') { w += parseFloat(p.paddingLeft) + parseFloat(p.paddingRight) + parseFloat(p.borderLeftWidth) + parseFloat(p.borderRightWidth); h += parseFloat(p.paddingTop) + parseFloat(p.paddingBottom) + parseFloat(p.borderTopWidth) + parseFloat(p.borderBottomWidth); }
      out.push({ who: nameOf(el, ms) + '’s ' + sides[i], x: bl + k * ((parseFloat(p.left) || 0) + (parseFloat(p.marginLeft) || 0)), y: bt + k * ((parseFloat(p.top) || 0) + (parseFloat(p.marginTop) || 0)), w: k * w, h: k * h });
    }
    return out;
  }
  /* Revision 21 (F1): coverage summed over every such pseudo-element of the icon and its ancestors, at 25 points spread
     evenly over the icon's box (a 5 × 5 grid whose middle point is the centre): the centre, or 7 points or more, covered
     by any of them together, fails. */
  function pseudoCoverErr(els, ms) {
    var r = ms.querySelector('svg').getBoundingClientRect(), k = ms.offsetWidth ? ms.getBoundingClientRect().width / ms.offsetWidth : 1, boxes = [];
    for (var e = 0; e < els.length; e++) boxes = boxes.concat(pseudoBoxes(els[e], ms, k));
    if (!boxes.length) return '';
    var hits = 0, by = {};
    for (var gy = 0; gy < 5; gy++) for (var gx = 0; gx < 5; gx++) {
      var px = r.left + r.width * (gx + 0.5) / 5, py = r.top + r.height * (gy + 0.5) / 5;
      for (var b = 0; b < boxes.length; b++) { var bx = boxes[b]; if (px >= bx.x && px <= bx.x + bx.w && py >= bx.y && py <= bx.y + bx.h) { hits++; by[bx.who] = 1; if (gx === 2 && gy === 2) return bx.who + ' is painted over its centre'; break; } }
    }
    if (hits >= 7) return Object.keys(by).join(' and ') + ' together cover ' + hits + ' of 25 points of it';
    return '';
  }
  function paintFx(c) {
    if (c.clipPath && c.clipPath !== 'none') return 'clip-path ' + c.clipPath;
    var mk = c.maskImage || c.webkitMaskImage; if (mk && mk !== 'none') return 'mask ' + mk;
    if (c.mask && c.mask !== 'none' && !/^none\b/.test(c.mask)) return 'mask ' + c.mask;
    if (c.filter && c.filter !== 'none') return 'filter ' + c.filter;
    if (c.mixBlendMode && c.mixBlendMode !== 'normal') return 'mix-blend-mode ' + c.mixBlendMode;
    if (c.contentVisibility === 'hidden') return 'content-visibility hidden';
    /* Revision 19 (M5): the legacy clip property, and an outline drawn inward over the content. */
    if (c.clip && c.clip !== 'auto') return 'clip ' + c.clip;
    if (c.outlineStyle && c.outlineStyle !== 'none' && parseFloat(c.outlineWidth) > 0 && parseFloat(c.outlineOffset) < 0) return 'an outline drawn inward, ' + c.outlineWidth + ' at ' + c.outlineOffset;
    return '';
  }
  function rgba(str) { var m = /rgba?\(([^)]+)\)/.exec(str || ''); if (!m) return [0, 0, 0, 0]; var p = m[1].split(/[ ,\/]+/).filter(Boolean).map(parseFloat); return [p[0], p[1], p[2], p.length > 3 ? p[3] : 1]; }
  function mix(top, under) { var a = top[3]; return [top[0] * a + under[0] * (1 - a), top[1] * a + under[1] * (1 - a), top[2] * a + under[2] * (1 - a), 1]; }
  function backdrop(el, F) {
    var layers = [];
    for (var a = el; a; a = a.parentElement) { var b = rgba(getComputedStyle(a).backgroundColor); if (b[3] > 0) { layers.push(b); if (b[3] >= 1) break; } if (a === F) break; }
    var out = [255, 255, 255, 1]; for (var i = layers.length - 1; i >= 0; i--) out = mix(layers[i], out); return out;
  }
  function lum(c) { var f = function (v) { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }; return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]); }
  function contrast(a, b) { var x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); }
  /* Revision 18 (M1): no other element's box is on top of it. With the frame on screen, the browser's hit test at the icon's
     centre and at four points inset 20 % from its corners must find the icon, an element inside it, or one of its ancestors.
     Revision 19 (M5): that is all this proves; a pseudo-element is not an element here, so pseudoCoverErr() reads those.
     Revision 20 (M3): an element inside the icon other than its svg and use counts as a covering. */
  function visibleRect(ms, F) {
    var v = { left: -Infinity, top: -Infinity, right: Infinity, bottom: Infinity };
    for (var a = ms.parentElement; a; a = a.parentElement) {
      var ac = getComputedStyle(a);
      if (a === F || ac.overflowX !== 'visible' || ac.overflowY !== 'visible' || /paint|strict|content/.test(ac.contain)) { var q = a.getBoundingClientRect(); v = { left: Math.max(v.left, q.left), top: Math.max(v.top, q.top), right: Math.min(v.right, q.right), bottom: Math.min(v.bottom, q.bottom) }; }
      if (a === F) break;
    }
    return v;
  }
  function coveredErr(ms, F) {
    /* Only the sample points the reader can see are tested; an icon wholly below a scroll fold has none, and is skipped. */
    /* The page behind an open sheet (the AI frame) is under the scrim, inert by design (§10.3): every icon drawn before the
       scrim is behind it and is not tested; the sheet's own icons, drawn after it, are. */
    var scrim = F.querySelector('.scrim'); if (scrim && (scrim.compareDocumentPosition(ms) & Node.DOCUMENT_POSITION_PRECEDING)) return '';
    var r = ms.querySelector('svg').getBoundingClientRect(), v = visibleRect(ms, F), pts = [[0.5, 0.5], [0.2, 0.2], [0.8, 0.2], [0.2, 0.8], [0.8, 0.8]], covered = 0;
    for (var i = 0; i < pts.length; i++) {
      var x = r.left + r.width * pts[i][0], y = r.top + r.height * pts[i][1];
      if (x < v.left || x > v.right || y < v.top || y > v.bottom) continue;
      var top = document.elementFromPoint(x, y);
      if (!top) return 'cannot be hit-tested (outside the viewport)';
      /* Revision 20 (M3): only the icon, its svg, its use or an ancestor may be the topmost hit; any other element inside the
         icon is a covering like any other. */
      var su = ms.querySelector('svg'), uu = su && su.querySelector('use');
      if (top !== ms && top !== su && top !== uu && !top.contains(ms)) {
        var by = top.tagName.toLowerCase() + (typeof top.className === 'string' && top.className ? '.' + top.className.split(' ').join('.') : '');
        /* Two coverings are by design and allowed: page content passing under the floating tab bar (.capsule; spec §18.11:
           the SE Home's second tile row "passes under the capsule" as scroll content), and one corner under a badge (the
           bell's count). Otherwise the centre must be clear and at most one corner covered; anything else on top fails. */
        if (top.closest('.capsule') && !ms.closest('.capsule')) continue;

        if (i === 0 || ++covered > 1) return 'is covered by ' + by;
      }
    }
    return '';
  }
  function hasGlyph(root, name) { return [].some.call(root.querySelectorAll('.ms'), function (e) { return glyph(e) === name; }); }
  var hitStyle = document.createElement('style'); hitStyle.textContent = '.kiwi-hit,.kiwi-hit *{pointer-events:auto!important}'; document.head.appendChild(hitStyle);
  /* Computed style needs the frame in the document and its theme class: attach it off screen (never hidden, revision 17: the
     icon test reads visibility), run fn once per theme, restore. */
  function painted(F, fn, onScreen) {
    var host = document.createElement('div'), parent = F.parentNode, next = F.nextSibling, cls = F.className;
    host.style.cssText = 'position:fixed;left:-30000px;top:0;pointer-events:none'; document.body.appendChild(host); host.appendChild(F);
    /* Revision 18 (M1): on screen, for hit testing. Pinned at the top-left corner and scaled to fit; this all runs in one task,
       so nothing is ever painted (the page renders only after the task). Every element of the frame takes pointer events
       while it is here, so an element on top is found even if it would let a tap through. */
    if (onScreen) { var w = F.offsetWidth || 1, h = F.offsetHeight || 1, k = Math.min(1, (window.innerWidth || 0) / w, (window.innerHeight || 0) / h);
      host.className = 'kiwi-hit'; host.style.cssText = 'position:fixed;left:0;top:0;z-index:2147483647;transform-origin:0 0;transform:scale(' + k + ')'; }
    try { var themes = ['light', 'dark']; for (var t = 0; t < themes.length; t++) { F.classList.remove('light', 'dark'); F.classList.add(themes[t]); var e = fn(themes[t]); if (e) return e; } return ''; }
    finally { F.className = cls; if (parent) parent.insertBefore(F, next); else host.removeChild(F); host.remove(); }
  }

  /* ---------- the checks' own model, from sources only ---------- */
  function model(FX) {
    var M = { price: {}, station: {}, soldout: {}, options: {}, plan: {}, now: mins(FX.now) };
    FX.menu.forEach(function (c) { c.items.forEach(function (it) { M.price[it[0]] = it[1]; M.station[it[0]] = it[2]; M.soldout[it[0]] = it[3] === 'soldout'; M.options[it[0]] = it[3] === 'options'; }); });
    /* Revision 23: the plan only says which tables exist and in which zone (the floor itself is kept as shipped, §18.4). */
    Object.keys(FX.plan).forEach(function (z) { FX.plan[z].forEach(function (id) { M.plan[id] = z; }); });
    M.dish = function (n) { return need(M.price[n] !== undefined ? n : null, 'dish "' + n + '" on the menu'); };
    M.amount = function (lines) { return lines.reduce(function (a, l) { return a + M.price[M.dish(l[0])] * l[1]; }, 0); };
    M.table = function (id) { for (var i = 0; i < FX.tables.length; i++) if (FX.tables[i].id === id) return FX.tables[i]; return null; };
    M.order = function (n, refund) { for (var i = 0; i < FX.orders.length; i++) if (FX.orders[i].n === n && !!FX.orders[i].refund === !!refund) return FX.orders[i]; return null; };
    M.status = function (id) {
      need(M.plan[id] ? id : null, 'table ' + id + ' on the plan');
      var t = M.table(id); if (!t) return { s: 'free' };
      var by = null; FX.orders.forEach(function (o) { if (!o.refund && o.table === id && mins(o.time) >= mins(t.opened)) by = o; });
      if (by) return { s: 'paid', by: by, t: t };
      if (t.billAsked) return { s: 'bill', t: t };
      if (!t.lines.length) return { s: 'open', t: t };
      if (t.lines.some(function (l) { return !l[2]; })) return { s: 'ordering', t: t };
      return { s: 'progress', t: t };
    };
    var T = FX.tallies; M.rev = 0; M.orders = 0;
    Object.keys(T).forEach(function (k) { M.rev += T[k].gross - T[k].refunds; M.orders += T[k].orders; });
    M.card = T.card.gross - T.card.refunds;
    M.segment = function (c) {
      var ds = c.visits.map(function (v) { return v[0]; }).sort();
      if (days(FX.date, ds[0]) <= 30) return 'New';
      if (days(FX.date, ds[ds.length - 1]) > 60) return 'Inactive';
      return 'Regular';
    };
    M.rel = function (d) { return KF.rel(days(FX.date, d), 'en'); };
    return M;
  }
  var CLS = { free: 't-free', open: 't-open', ordering: 't-ord', progress: 't-prog', bill: 't-bill', paid: 't-paid' };

  /* ---------- the twenty checks of spec §18.0 (check 6 retired) ---------- */
  var CHECKS = [
    ['1 · Revenue', function (FX, M, R) {
      var Y = FX.yesterday, share = Math.round(M.card / M.rev * 100), yshare = Math.round(Y.card / Y.revenue * 100);
      var d = M.rev - Y.revenue, b = M.rev / M.orders, yb = Y.revenue / Y.orders;
      var vbad = vectors(); if (vbad) return vbad;
      for (var h = 0; h < HOMES.length; h++) {
        var raw = R[HOMES[h][0]].textContent, ban = /[\u200e\u200f\u061c\u202f]/.exec(raw);
        if (ban) return HOMES[h][0] + ' draws U+' + ban[0].charCodeAt(0).toString(16).toUpperCase().padStart(4, '0') + ', which KiwiFormat never emits (§6.3)';
        var F = R[HOMES[h][0]], L = HOMES[h][1], ar = L === 'ar', sg = d < 0 ? '−' : '+';
        var want = {
          'home.revenue': num(M.rev, 0, L), 'home.orders': String(M.orders), 'home.card_share': KF.share(M.card / M.rev, L),
          'home.delta': KF.signed(d, 0, L) + NB + unit(L) + ' (' + KF.pct(d / Y.revenue, L) + ')',
          /* Revision 11, M5: every change is the arrow plus KiwiFormat.signed, as the compare control is. */
          'home.orders_delta': KF.signed(M.orders - Y.orders, 0, L), 'home.basket': String(Math.round(b)),
          'home.basket_delta': KF.signed(b - yb, 0, L) + NB + unit(L), 'home.share_delta': KF.signed(share - yshare, 0, L) + NB + (ar ? 'نقطة' : 'pt')
        };
        for (var k in want) { var got = txt(one(F, '[data-fx="' + k + '"]', HOMES[h][0] + ' ' + k)); if (got !== fold(want[k])) return HOMES[h][0] + ' ' + k + ' draws "' + got + '", the tallies give "' + fold(want[k]) + '"' + sp(got, fold(want[k])); }
        /* Revision 15 (P9): the key figure's and the basket tile's units are spans of their own, so they are read on their own:
           exactly U+00A0, then the frame's unit. EUR, دولار or a plain space fails, and Arabic uses the same construction as English. */
        var UN = ['home.revenue', 'home.basket'];
        for (var un = 0; un < UN.length; un++) { var ug = one(F, '[data-unit="' + UN[un] + '"]', HOMES[h][0] + ' ' + UN[un] + ' unit').textContent; if (ug !== NB + unit(L)) return HOMES[h][0] + ' ' + UN[un] + ' unit draws "' + ug + '", the formatter gives "' + NB + unit(L) + '"' + sp(ug, NB + unit(L)); }
        var arrows = { 'home.orders_delta': M.orders >= Y.orders, 'home.basket_delta': b >= yb, 'home.share_delta': share >= yshare };
        /* Revision 16 (M2): the arrow drawn, read from its <use>, not from its label. */
        for (var a in arrows) { var i = glyph(one(F, '[data-fx="' + a + '"] .ms')); if (i !== (arrows[a] ? 'arrow_upward' : 'arrow_downward')) return HOMES[h][0] + ' ' + a + ' draws ' + (i || 'no arrow') + ', its change points ' + (arrows[a] ? 'up' : 'down'); }
        var ca = glyph(one(F, '[data-fx="home.compare"] .ms')); if (ca !== (d >= 0 ? 'arrow_upward' : 'arrow_downward')) return HOMES[h][0] + ': the compare control draws ' + (ca || 'no arrow') + ', the change points ' + (d >= 0 ? 'up' : 'down');
        /* Dates and times from FX.date and FX.now: the date button, the baseline, the legend, the status bar. */
        var times = { 'date': dayLabel(FX.date, L), 'home.baseline': (ar ? 'مقارنةً بالأمس عند ' : 'vs yesterday at ') + FX.now, 'legend.today': ar ? 'اليوم' : 'Today', 'legend.base': (ar ? 'الأمس عند ' : 'Yesterday at ') + FX.now, 'clock': FX.now };
        for (var tk in times) { var tg = txt(one(F, '[data-fx="' + tk + '"]', HOMES[h][0] + ' ' + tk)); if (tg !== times[tk]) return HOMES[h][0] + ' ' + tk + ' draws "' + tg + '", the date and clock give "' + times[tk] + '"'; }
        /* Polarity (§10.21): revenue, orders and basket are up-is-good (accent up, danger down); card share is neutral (ink-2 both ways). */
        var pol = { 'home.delta': d >= 0 ? 'acc' : 'dang', 'home.orders_delta': M.orders >= Y.orders ? 'acc' : 'dang', 'home.basket_delta': b >= yb ? 'acc' : 'dang', 'home.share_delta': 'ink2' };
        for (var p in pol) { var el = one(F, '[data-fx="' + p + '"]'); if (!el.classList.contains(pol[p])) return HOMES[h][0] + ' ' + p + ' is painted ' + (['acc', 'dang', 'ink2'].filter(function (c) { return el.classList.contains(c); })[0] || 'with no polarity') + ', its polarity gives ' + pol[p]; }
        /* Revision 16 (M2): each arrow is PAINTED in its polarity's colour (§10.21), in the light and the dark theme: its computed
           colour and its glyph's fill must equal those of an element carrying the polarity class, put beside it. */
        var perr = painted(F, function (theme) {
          for (var pp in pol) {
            var ar = one(F, (pp === 'home.delta' ? '[data-fx="home.compare"]' : '[data-fx="' + pp + '"]') + ' .ms'), pr = document.createElement('span');
            pr.className = pol[pp]; pr.textContent = 'x'; ar.parentNode.insertBefore(pr, ar);
            var want = getComputedStyle(pr).color; pr.remove();
            var got = getComputedStyle(ar).color, fill = getComputedStyle(need(ar.querySelector('svg'), pp + ' arrow svg')).fill, ufill = getComputedStyle(need(ar.querySelector('use'), pp + ' arrow use')).fill;
            if (got !== want || fill !== want || ufill !== want) return (pp === 'home.delta' ? 'the compare arrow' : 'the ' + pp + ' arrow') + ' is painted ' + (ufill !== want ? ufill : fill !== want ? fill : got) + ' in the ' + theme + ' theme, its polarity (' + pol[pp] + ') gives ' + want;
            /* Revision 17 (M4): the change's own text, by computed colour, never by its class. */
            var tcs = getComputedStyle(one(F, '[data-fx="' + pp + '"]')), tc = tcs.color, tf = tcs.webkitTextFillColor || tc;
            if (tc !== want) return 'the ' + pp + ' text is painted ' + tc + ' in the ' + theme + ' theme, its polarity (' + pol[pp] + ') gives ' + want;
            /* Revision 19 (M5): the text is filled with that colour too; -webkit-text-fill-color overrides color when it paints. */
            if (tf !== want) return 'the ' + pp + ' text is filled ' + tf + ' in the ' + theme + ' theme, its polarity (' + pol[pp] + ') gives ' + want;
          }
          return '';
        });
        if (perr) return HOMES[h][0] + ': ' + perr;
      }
      if (txt(one(R.orders, '[data-fx="orders.revenue"]')) !== money(M.rev, 2) + NB + 'MAD') return 'Orders key figure draws ' + txt(one(R.orders, '[data-fx="orders.revenue"]')) + sp(txt(one(R.orders, '[data-fx="orders.revenue"]')), money(M.rev, 2) + NB + 'MAD');
      var sum = M.orders + ' orders · average basket ' + money(b, 2) + NB + 'MAD';
      if (txt(one(R.orders, '[data-fx="orders.summary"]')) !== sum) return 'Orders summary draws "' + txt(one(R.orders, '[data-fx="orders.summary"]')) + '", expected "' + sum + '"';
      /* Revision 12 (M4): a change inside a sentence is unsigned, and the sentence's word (less or more) carries its direction. */
      var ai = money(M.rev, 0) + NB + 'MAD from ' + M.orders + ' orders, ' + money(Math.abs(d), 0) + NB + 'MAD ' + (d < 0 ? 'less' : 'more') + ' than yesterday at the same time.';
      if (txt(one(R.ai, '[data-fx="ai.card"]')) !== ai) return 'Kiwi AI card draws "' + txt(one(R.ai, '[data-fx="ai.card"]')) + '"';
      if (txt(one(R.ai, '[data-fx="ai.at"]')) !== 'Today at ' + FX.now) return 'Kiwi AI card is stamped "' + txt(one(R.ai, '[data-fx="ai.at"]')) + '", the clock says ' + FX.now;
      if (txt(one(R.orders, '[data-fx="date"]')) !== dayLabel(FX.date, 'en')) return 'Orders’ date draws "' + txt(one(R.orders, '[data-fx="date"]')) + '"';
      for (var cf in R) { [].forEach.call(R[cf].querySelectorAll('[data-fx="clock"]'), function (c) { if (txt(c) !== FX.now) throw new Error(cf + '’s status bar draws ' + txt(c) + ', the clock says ' + FX.now); }); }
    }],
    ['2 · Latest orders', function (FX, M, R) {
      function rows(root, sel, home) {
        var prev = Infinity, nums = [];
        var ar = home === 'ar';
        [].forEach.call(root.querySelectorAll(sel), function (row) {
          var t = txt(row.querySelector('[data-k="title"]')), m = /^#(\d+) · (.+?)( · Refund)?$/.exec(t);
          need(m, 'an order title in "' + t + '"');
          var o = need(M.order(+m[1], !!m[3]), 'order #' + m[1] + (m[3] ? ' (refund)' : '') + ' in the log');
          var label = o.table === 'Takeaway' ? (ar ? 'للأخذ' : 'Takeaway') : (need(M.plan[o.table] ? o.table : null, 'table ' + o.table + ' of #' + o.n + ' on the plan'), (ar ? 'الطاولة ' : 'Table ') + o.table.slice(1));
          if (m[2] !== label) throw new Error('#' + o.n + ' draws "' + m[2] + '", the log says ' + label);
          var sub = (ar ? { Card: 'بطاقة', Cash: 'نقدًا' }[o.method] : o.method) + ' · ' + o.time + (home ? '' : ' · ' + need(FX.staff[o.staff], 'staff ' + o.staff).short);
          if (txt(row.querySelector('[data-k="sub"]')) !== sub) throw new Error('#' + o.n + ' draws "' + txt(row.querySelector('[data-k="sub"]')) + '", the log says "' + sub + '"');
          if (mins(o.time) > M.now) throw new Error('#' + o.n + ' at ' + o.time + ' is after the clock (' + FX.now + ')');
          if (mins(o.time) > prev) throw new Error('rows are not newest first at #' + o.n);
          prev = mins(o.time);
          var amt = num(M.amount(o.lines), home ? 0 : 2, ar ? 'ar' : 'en') + NB + unit(ar ? 'ar' : 'en');
          if (txt(row.querySelector('[data-k="amount"]')) !== amt) throw new Error('#' + o.n + ' draws ' + txt(row.querySelector('[data-k="amount"]')) + ', its lines sum to ' + amt);
          if (o.table !== 'Takeaway') { var st = M.status(o.table).s; if (st !== 'paid' && st !== 'free') throw new Error('#' + o.n + ' is on ' + o.table + ', which is ' + st); }
          nums.push(o.n + (m[3] ? 'r' : ''));
        });
        return nums;
      }
      var latest = FX.orders.filter(function (o) { return !o.refund; }).sort(function (a, b) { return mins(b.time) - mins(a.time); }).slice(0, 3).map(function (o) { return String(o.n); });
      var homeEn = rows(R.home, '[data-fx="home.latest"] [data-row="order"]', true);
      if (homeEn.join() !== latest.join()) return 'Home lists ' + homeEn.join(', ') + '; the log’s latest are ' + latest.join(', ');
      var homeAr = rows(R['home-ar'], '[data-fx="home.latest"] [data-row="order"]', 'ar');
      if (homeAr.join() !== latest.join()) return 'Home in Arabic lists ' + homeAr.join(', ') + '; the log’s latest are ' + latest.join(', ');
      /* Orders draws the whole log: every order and refund once, newest first (a refund sorts by its own time). */
      var drawn = rows(R.orders, '[data-fx="orders.group"] [data-row="order"]', false);
      var log = FX.orders.slice().sort(function (a, b) { return mins(b.time) - mins(a.time); }).map(function (o) { return o.n + (o.refund ? 'r' : ''); });
      if (drawn.join() !== log.join()) return 'Orders draws ' + drawn.length + ' rows (' + drawn.join(', ') + '); the log holds ' + log.length + ' (' + log.join(', ') + ')';
      if (txt(one(R.home, '[data-fx="home.see_all"]')) !== 'See all ' + M.orders + ' orders') return 'Home’s last row draws "' + txt(one(R.home, '[data-fx="home.see_all"]')) + '"';
      if (txt(one(R['home-ar'], '[data-fx="home.see_all"]')) !== 'اعرض كل الطلبات (' + M.orders + ')') return 'Home in Arabic’s last row draws "' + txt(one(R['home-ar'], '[data-fx="home.see_all"]')) + '"';
      for (var i = 0; i < FX.tables.length; i++) { var s = M.status(FX.tables[i].id); if (s.s === 'paid' && bag(s.by.lines) !== bag(s.t.lines)) return s.t.id + ' is paid by #' + s.by.n + ', whose lines (' + bag(s.by.lines) + ') are not the table’s (' + bag(s.t.lines) + ')'; }
    }],
    ['3 · Elapsed time', function (FX, M, R) {
      /* Revision 23: the floor's tiles are no longer drawn (§18.4), so only the bill's opening time is compared. */
      var bt = /^Table (\d+)$/.exec(txt(one(R.till, '[data-fx="bill.title"]'))), rec = need(M.table('T' + (bt && bt[1])), 'the bill’s table');
      if (txt(one(R.till, '[data-fx="bill.meta"]')).indexOf('open since ' + rec.opened) < 0) return 'the bill header does not say open since ' + rec.opened;
    }],
    ['4 · Kitchen tickets', function (FX, M, R) {
      var K = FX.kitchen, D = FX.drawnElsewhere.kds;
      for (var i = 0; i < FX.tickets.length; i++) {
        var k = FX.tickets[i];
        k.lines.forEach(function (l) { M.dish(l[0]); });
        if (mins(k.sent) > M.now) return 'ticket ' + k.n + ' was sent after the clock';
        if (k.table) {
          var t = need(M.table(need(M.plan[k.table] ? k.table : null, 'table ' + k.table + ' of ticket ' + k.n + ' on the plan')), 'record of ' + k.table);
          var sent = t.lines.filter(function (l) { return l[2] === k.sent; });
          if (bag(sent) !== bag(k.lines)) return 'ticket ' + k.n + ' holds ' + bag(k.lines) + '; ' + k.table + ' sent ' + (bag(sent) || 'nothing') + ' at ' + k.sent;
        } else if (k.order) {
          var o = need(M.order(k.order, false), 'order #' + k.order + ' of ticket ' + k.n);
          if (bag(o.lines) !== bag(k.lines)) return 'ticket ' + k.n + ' holds ' + bag(k.lines) + '; #' + o.n + ' has ' + bag(o.lines);
        } else {
          /* A ticket on no table and no paid order is an open order: its record is FX.pending (revision 8, F3). */
          var pr = need((FX.pending || []).filter(function (p) { return p.id === k.pending; })[0], 'open order ' + k.pending + ' of ticket ' + k.n);
          if (pr.source !== k.source) return 'ticket ' + k.n + ' says ' + k.source + ', its order ' + pr.id + ' came from ' + pr.source;
          if (bag(pr.lines) !== bag(k.lines)) return 'ticket ' + k.n + ' holds ' + bag(k.lines) + '; order ' + pr.id + ' has ' + bag(pr.lines);
          if (mins(pr.placed) > mins(k.sent)) return 'ticket ' + k.n + ' was sent before its order ' + pr.id + ' was placed';
        }
        if (k.lane === 'ready') continue;
        var age = M.now - mins(k.sent), ageText = age < 1 ? 'Just now' : age + NB + 'min';
        var state = age >= K.lateMin ? 'late' : age >= K.warnMin ? 'warning' : undefined;
        if (D.ages[k.n] !== ageText) return 'ticket ' + k.n + ' is drawn ' + D.ages[k.n] + ', the clock gives ' + ageText;
        if (D.states[k.n] !== state) return 'ticket ' + k.n + ' is drawn ' + (D.states[k.n] || 'calm') + ', its age gives ' + (state || 'calm');
      }
    }],
    ['5 · Kitchen counts', function (FX, M, R) {
      var act = FX.tickets.filter(function (k) { return k.lane !== 'ready'; }), D = FX.drawnElsewhere.kds;
      var c = { all: act.length, 'new': 0, preparing: 0, hot: 0, cold: 0, pastry: 0, drinks: 0 };
      act.forEach(function (k) { c[k.lane]++; var seen = {}; k.lines.forEach(function (l) { var s = M.station[M.dish(l[0])]; if (!seen[s]) { seen[s] = 1; c[s]++; } }); });
      for (var x in c) if (c[x] !== D[x]) return x + ': the log counts ' + c[x] + ', the board draws ' + D[x];
      /* §10.13: the till's Kitchen badge counts New tickets only, and its name is badge.new ("Kitchen, 3 new"). */
      var badges = [R.till].map(function (f) { return txt(one(f, '[data-fx="rail.kitchen"]')); });
      if (badges.some(function (b) { return b !== String(c['new']); })) return 'the rail badge draws ' + badges.join(' and ') + ', the log has ' + c['new'] + ' New tickets';
    }],
    /* Revision 23: check 6 compared the floor's tiles, which the direction no longer draws (§18.4). Its number is kept and marked retired. */
    ['6 · Occupancy (retired in revision 23: the floor is kept as shipped)', null],
    ['7 · Menu', function (FX, M, R) {
      var tl = R.till.querySelectorAll('[data-tile]');
      if (!tl.length) return 'no menu tiles drawn';
      for (var i = 0; i < tl.length; i++) {
        var n = M.dish(txt(tl[i].querySelector('[data-k="name"]'))), p = txt(tl[i].querySelector('[data-k="price"]'));
        var want = M.soldout[n] ? 'Sold out' : money(M.price[n], 2) + NB + 'MAD';
        if (p !== want) return n + ' drawn at "' + p + '", the menu says "' + want + '"';
      }
      var ln = R.till.querySelectorAll('[data-line]');
      for (var j = 0; j < ln.length; j++) {
        var q = parseInt(txt(ln[j].querySelector('[data-k="qty"]')), 10), nm = M.dish(txt(ln[j].querySelector('[data-k="name"]')));
        var amt = money(q * M.price[nm], 2);
        if (txt(ln[j].querySelector('[data-k="amount"]')) !== amt) return 'bill line ' + nm + ' draws ' + txt(ln[j].querySelector('[data-k="amount"]')) + ', ' + q + ' × ' + M.price[nm] + ' = ' + amt;
      }
      FX.orders.forEach(function (o) { o.lines.forEach(function (l) { M.dish(l[0]); }); });
      FX.tables.forEach(function (t) { t.lines.forEach(function (l) { M.dish(l[0]); }); });
    }],
    ['8 · Returning', function (FX, M, R) {
      var ret = FX.customers.filter(function (c) { return c.visits.some(function (v) { return v[0] === FX.date; }) && c.visits.length >= 2; }).length;
      for (var h = 0; h < HOMES.length; h++) {
        var F = R[HOMES[h][0]], n = FX.customers.length;
        if (txt(one(F, '[data-fx="home.returning"]')) !== String(ret)) return HOMES[h][0] + ' draws ' + txt(one(F, '[data-fx="home.returning"]')) + ', the dated visits give ' + ret;
        var all = HOMES[h][1] === 'ar' ? arOfCustomers(n) : (n === 1 ? 'of 1 customer' : 'of ' + n + ' customers');
        if (txt(one(F, '[data-fx="home.returning_value"]')) !== all) return HOMES[h][0] + ' draws "' + txt(one(F, '[data-fx="home.returning_value"]')) + '", expected "' + all + '"';
      }
    }],
    ['9 · Statuses', function (FX, M, R) {
      var c = { Regular: 0, New: 0, Inactive: 0 }, by = {}, vip = 0;
      FX.customers.forEach(function (x) { c[M.segment(x)]++; by[x.name] = x; if (x.vip) vip++; });
      var seg = [].map.call(R.customers.querySelectorAll('[data-fx="customers.seg"] span'), txt).join(' · ');
      var want = 'All ' + FX.customers.length + ' · Regular ' + c.Regular + ' · VIP ' + vip + ' · New ' + c.New + ' · Inactive ' + c.Inactive; /* revision 23, P2: VIP is a filter over the statuses, outside their sum */
      if (seg !== want) return 'the segmented control draws "' + seg + '", the visits give "' + want + '"';
      var rows = R.customers.querySelectorAll('[data-row="customer"]');
      if (rows.length !== FX.customers.length) return rows.length + ' rows for ' + FX.customers.length + ' customers';
      var sorted = FX.customers.slice().sort(function (a, b) {
        var la = a.visits.map(function (v) { return v[0]; }).sort().pop(), lb = b.visits.map(function (v) { return v[0]; }).sort().pop();
        if (la !== lb) return la < lb ? 1 : -1;
        return b.visits.reduce(function (s, v) { return s + v[1]; }, 0) - a.visits.reduce(function (s, v) { return s + v[1]; }, 0);
      }).map(function (c) { return c.name; });
      var order = [].map.call(rows, function (r) { return txt(r.querySelector('[data-k="name"]')); });
      if (order.join('|') !== sorted.join('|')) return 'rows are drawn ' + order.join(', ') + '; by last visit, then spend, they are ' + sorted.join(', ');
      for (var i = 0; i < rows.length; i++) {
        var nm = txt(rows[i].querySelector('[data-k="name"]')), x = need(by[nm], 'customer ' + nm);
        var dates = x.visits.map(function (v) { return v[0]; }).sort(), last = dates[dates.length - 1];
        var st = txt(rows[i].querySelector('[data-k="status"]')), spend = money(x.visits.reduce(function (a, v) { return a + v[1]; }, 0), 0) + NB + 'MAD';
        if (st !== M.segment(x)) return nm + ' is drawn ' + st + ', the visits make ' + M.segment(x);
        if (txt(rows[i].querySelector('[data-k="spend"]')) !== spend) return nm + ' draws ' + txt(rows[i].querySelector('[data-k="spend"]')) + ', the visits sum to ' + spend;
        var sub = x.city + ' · last visit ' + M.rel(last);
        if (txt(rows[i].querySelector('[data-k="sub"]')) !== sub) return nm + ' draws "' + txt(rows[i].querySelector('[data-k="sub"]')) + '", expected "' + sub + '"';
      }
      var reach = FX.customers.filter(function (x) { return x.phone; }).length;
      var summ = FX.customers.length + ' known customers · ' + reach + ' can be contacted';
      if (txt(one(R.customers, '[data-fx="customers.summary"]')) !== summ) return 'the summary draws "' + txt(one(R.customers, '[data-fx="customers.summary"]')) + '"';
    }],
    ['10 · Bill', function (FX, M, R) {
      var bt = /^Table (\d+)$/.exec(txt(one(R.till, '[data-fx="bill.title"]'))), t = need(M.table('T' + (bt && bt[1])), 'the bill’s table');
      var total = money(M.amount(t.lines), 2) + NB + 'MAD', uns = t.lines.filter(function (l) { return !l[2]; }).length;
      if (txt(one(R.till, '[data-fx="bill.total"]')) !== total) return 'the bill total draws ' + txt(one(R.till, '[data-fx="bill.total"]')) + ', its lines sum to ' + total + sp(txt(one(R.till, '[data-fx="bill.total"]')), total);
      if (txt(one(R.till, '[data-fx="bill.notsent"]')) !== 'Not sent · ' + uns) return 'the bill draws "' + txt(one(R.till, '[data-fx="bill.notsent"]')) + '", it has ' + uns + ' unsent lines';
      if (uns && txt(one(R.till, '[data-fx="bill.primary"]')) !== 'Send ' + uns + ' to kitchen') return 'the primary draws "' + txt(one(R.till, '[data-fx="bill.primary"]')) + '"';
      /* Each drawn line, in order, is the record's line: unsent first, then each send under its time (§18.3). */
      var recLines = t.lines.filter(function (l) { return !l[2]; }).concat(t.lines.filter(function (l) { return l[2]; }));
      var drawnLines = [].map.call(R.till.querySelectorAll('[data-line]'), function (el) {
        var note = el.querySelector('[data-k="note"]');
        return txt(el.querySelector('[data-k="qty"]')) + ' ' + txt(el.querySelector('[data-k="name"]')) + ' ' + txt(el.querySelector('[data-k="amount"]')) + (note ? ' (' + txt(note) + ')' : '');
      });
      var wantLines = recLines.map(function (l) { return l[1] + '× ' + M.dish(l[0]) + ' ' + money(l[1] * M.price[l[0]], 2) + (l[3] ? ' (' + l[3] + ')' : ''); });
      if (drawnLines.join(' | ') !== wantLines.join(' | ')) return 'the bill draws [' + drawnLines.join(' | ') + '], ' + t.id + '’s record holds [' + wantLines.join(' | ') + ']';
      var sends = t.lines.filter(function (l) { return l[2]; }).map(function (l) { return l[2]; }).filter(function (v, i, a) { return a.indexOf(v) === i; });
      var heads = [].map.call(R.till.querySelectorAll('[data-fx="bill.sent_at"]'), txt);
      if (heads.join() !== sends.map(function (v) { return 'Sent ' + v; }).join()) return 'the bill’s send headers draw "' + heads.join(', ') + '", the record sent at ' + sends.join(', ');
      /* Revision 14 (P4): which group a line is in is read from where it is drawn, as check 17 reads tables. Walking the bill
         from the top, each line belongs to the nearest header above it, "Not sent" or "Sent hh:mm"; so a sent line drawn
         in an unsent line's place fails even though the markup order is unchanged. */
      var marks = [].map.call(R.till.querySelectorAll('[data-fx="bill.notsent"],[data-fx="bill.sent_at"],[data-line]'), function (el) { return { el: el, top: parseFloat(el.style.top) }; });
      for (var mk = 0; mk < marks.length; mk++) if (isNaN(marks[mk].top)) return 'a bill line or header has no drawn position';
      marks.sort(function (a, b) { return a.top - b.top; });
      var grp = '', seen = [];
      marks.forEach(function (x) { var f = x.el.getAttribute('data-fx'); if (f === 'bill.notsent') grp = 'Not sent'; else if (f === 'bill.sent_at') grp = txt(x.el); else seen.push((grp || 'above every header') + ': ' + txt(x.el.querySelector('[data-k="name"]'))); });
      var wantG = t.lines.filter(function (l) { return !l[2]; }).map(function (l) { return 'Not sent: ' + M.dish(l[0]); });
      sends.forEach(function (v) { t.lines.filter(function (l) { return l[2] === v; }).forEach(function (l) { wantG.push('Sent ' + v + ': ' + M.dish(l[0])); }); });
      if (seen.join(' | ') !== wantG.join(' | ')) return 'read by position, the bill groups its lines as [' + seen.join(' | ') + '], ' + t.id + '’s record gives [' + wantG.join(' | ') + ']';
      var meta = t.guests + ' guests · open since ' + t.opened + ' · ' + need(FX.staff[t.staff], 'staff ' + t.staff).short;
      if (txt(one(R.till, '[data-fx="bill.meta"]')) !== meta) return 'the bill meta draws "' + txt(one(R.till, '[data-fx="bill.meta"]')) + '", the record gives "' + meta + '"';
    }],
    ['11 · Close', function (FX, M, R) {
      var C = FX.close, D = FX.drawnElsewhere.close, T = C.tallies;
      var inn = 0, out = 0; C.moves.forEach(function (m) { if (m[0] === 'in') inn += m[1]; else out += m[1]; });
      /* assets/day-report.js:719 at 31c94529: expected = round2(opening + cashSales + cashTips + movesIn - movesOut),
         where cashSales is already net of cash refunds (:717). Refunds are not a second term. */
      var cashNet = T.cash.gross - T.cash.refunds, cardNet = T.card.gross - T.card.refunds;
      var expected = C.float + cashNet + T.cash.tips + inn - out;
      var counted = C.denominations.reduce(function (a, d) { return a + d[0] * d[1]; }, 0);
      var want = { expected: expected, counted: counted, difference: counted - expected, total: cardNet + cashNet, card: cardNet, cash: cashNet, cashRefunds: T.cash.refunds, orders: T.card.orders + T.cash.orders, tips: T.card.tips + T.cash.tips };
      for (var k in want) if (want[k] !== D[k]) return 'the close draws ' + k + ' ' + D[k] + ', its sources give ' + want[k];
      need(FX.staff[D.by], 'staff ' + D.by);
      if (Math.abs(want.difference) > C.tolerance) return 'the difference is outside the tolerance the fixture says it is within';
    }],
    ['12 · Rail and hours', function (FX, M, R) {
      /* The rail names the till's signed-in cashier, on every till frame. */
      var who = need(FX.staff[FX.till.cashier], 'staff ' + FX.till.cashier);
      var frames = [['till', R.till]];
      for (var f = 0; f < frames.length; f++) {
        if (txt(one(frames[f][1], '[data-fx="rail.ini"]')) !== FX.till.cashier) return frames[f][0] + '’s rail avatar draws ' + txt(one(frames[f][1], '[data-fx="rail.ini"]')) + ', the till is signed in as ' + FX.till.cashier;
        if (txt(one(frames[f][1], '[data-fx="rail.cashier"]')) !== who.short) return frames[f][0] + '’s rail names ' + txt(one(frames[f][1], '[data-fx="rail.cashier"]')) + ', the till is signed in as ' + who.short;
      }
      /* Orders' hour headers: one per hour of the log, newest first, and each group holds only that hour. */
      var hours = FX.orders.map(function (o) { return o.time.slice(0, 2) + ':00'; }).filter(function (v, i, a) { return a.indexOf(v) === i; }).sort().reverse();
      var heads = [].map.call(R.orders.querySelectorAll('[data-fx="orders.hour"]'), txt), groups = R.orders.querySelectorAll('[data-fx="orders.group"]');
      if (heads.join() !== hours.join()) return 'Orders’ hour headers draw ' + heads.join(', ') + '; the log’s hours are ' + hours.join(', ');
      for (var g = 0; g < groups.length; g++) {
        var bad = [].filter.call(groups[g].querySelectorAll('[data-k="sub"]'), function (s) { return (txt(s).split(' · ')[1] || '').slice(0, 2) + ':00' !== heads[g]; })[0];
        if (bad) return 'the ' + heads[g] + ' group holds a row at ' + txt(bad).split(' · ')[1];
      }
    }],
    ['13 · Marks', function (FX, M, R) {
      /* Revision 16 (M2): every icon in every frame draws the symbol its label names; revision 17 (M4): "draws" is the symbol's
         path data against the vendored file (glyph above), so neither a label nor a reference can stand in for a glyph. */
      var nIcons = 0;
      for (var fr in R) { var ics = R[fr].querySelectorAll('[data-i]'); nIcons += ics.length; for (var z = 0; z < ics.length; z++) { var lab = ics[z].getAttribute('data-i'), gz = glyph(ics[z]); if (gz !== lab) return fr + ': an icon labelled ' + lab + ' draws ' + (gz ? 'the ' + gz + ' symbol' : 'no vendored symbol'); } }
      if (!nIcons) return 'the frames draw no icon';
      /* Revision 17 (M4): and every icon is drawn as a reader sees it, in both themes (drawnErr above). */
      for (var fr2 in R) { var derr = painted(R[fr2], function (theme) { var ms = R[fr2].querySelectorAll('[data-i]'); for (var q = 0; q < ms.length; q++) { var e2 = drawnErr(ms[q], R[fr2]); if (e2) return 'an icon labelled ' + ms[q].getAttribute('data-i') + ' ' + e2 + ' in the ' + theme + ' theme'; } return ''; }); if (derr) return fr2 + ': ' + derr; }
      /* Revision 18 (M1): and nothing covers it. Hit testing needs a viewport; a window without one fails this check rather than skip it. */
      if (!window.innerWidth || !window.innerHeight) return 'icons cannot be hit-tested: this window has no viewport';
      for (var fr3 in R) { var cerr = painted(R[fr3], function (theme) { var ms = R[fr3].querySelectorAll('[data-i]'); for (var q = 0; q < ms.length; q++) { var e3 = coveredErr(ms[q], R[fr3]); if (e3) return 'an icon labelled ' + ms[q].getAttribute('data-i') + ' ' + e3; } return ''; }, true); if (cerr) return fr3 + ': ' + cerr; }
      /* Customers: a star exactly on the VIP records. */
      var rows = R.customers.querySelectorAll('[data-row="customer"]');
      for (var i = 0; i < rows.length; i++) {
        var nm = txt(rows[i].querySelector('[data-k="name"]')), c = need(FX.customers.filter(function (x) { return x.name === nm; })[0], 'customer ' + nm), star = hasGlyph(one(rows[i], '[data-k="name"]'), 'star');
        if (star !== !!c.vip) return nm + (star ? ' draws a VIP star the record does not have' : ' is VIP but draws no star');
      }
      /* Revision 14 (P4): Orders' leading icon is read from the log, row by row (the row's number and whether it is a refund):
         credit_card for a card sale, payments for cash, undo for a refund (§18.2). */
      var MI = { Card: 'credit_card', Cash: 'payments' }, orows = R.orders.querySelectorAll('[data-fx="orders.group"] [data-row="order"]');
      if (orows.length !== FX.orders.length) return 'Orders draws ' + orows.length + ' rows, the log holds ' + FX.orders.length;
      for (var oi = 0; oi < orows.length; oi++) {
        var ttl = txt(orows[oi].querySelector('[data-k="title"]')), on = /^#(\d+)/.exec(ttl), rf = / · Refund$/.test(ttl);
        var rec = need(FX.orders.filter(function (o) { return on && o.n === +on[1] && !!o.refund === rf; })[0], 'order ' + ttl);
        var wi = rec.refund ? 'undo' : MI[rec.method], gi = orows[oi].querySelector('.sq [data-i]');
        if (!wi) return 'order #' + rec.n + ' has the method ' + rec.method + ', for which §18.2 names no icon';
        if (glyph(gi) !== wi) return ttl + ' draws the ' + (glyph(gi) || 'no') + ' icon, its record (' + (rec.refund ? 'a refund' : rec.method) + ') gives ' + wi;
      }
      /* Till tiles: the in-bill badge is the bill table's quantity of that dish; the options mark is on exactly the dishes with options. */
      var bt = need(M.table(FX.till.billTable), 'the bill’s table ' + FX.till.billTable), q = {};
      bt.lines.forEach(function (l) { q[l[0]] = (q[l[0]] || 0) + l[1]; });
      var tl = R.till.querySelectorAll('[data-tile]');
      for (var j = 0; j < tl.length; j++) {
        var n = M.dish(txt(tl[j].querySelector('[data-k="name"]'))), b = tl[j].querySelector('[data-k="qty"]'), opt = hasGlyph(tl[j], 'tune');
        if ((b ? txt(b) : '') !== (q[n] ? String(q[n]) : '')) return n + '’s tile badge draws "' + (b ? txt(b) : 'none') + '", ' + bt.id + ' holds ' + (q[n] || 0);
        if (opt !== !!M.options[n]) return n + (opt ? ' draws an options mark the menu does not give it' : ' has options but draws no mark');
      }
    }],
    ['14 · Chart band', function (FX, M, R) {
      /* §10.22: no point of either line enters the legend band, the top gridline sits on the band's lower edge, and its label is the larger series' maximum. */
      var mx = Math.max(FX.yesterday.dayTotal, M.rev);
      for (var h = 0; h < HOMES.length; h++) {
        var F = R[HOMES[h][0]], ar = HOMES[h][1] === 'ar', svg = one(F, 'svg[data-legend-band]'), band = +svg.getAttribute('data-legend-band');
        var tr = one(svg, 'g').getAttribute('transform'), t = /translate\(([-\d.]+),([-\d.]+)\)/.exec(tr), sc = /scale\(([-\d.]+),([-\d.]+)\)/.exec(tr);
        var a = t ? +t[2] : 0, b = +need(sc, 'the plot scale')[2], minY = Infinity, dayEnd = null;
        [].forEach.call(svg.querySelectorAll('g path'), function (p) { var ys = (p.getAttribute('d').match(/[-\d.]+,[-\d.]+/g) || []).map(function (pt) { return a + b * +pt.split(',')[1]; }); ys.forEach(function (y) { minY = Math.min(minY, y); }); if (p.getAttribute('stroke-dasharray')) dayEnd = ys[ys.length - 1]; });
        if (minY < band - 0.05) return HOMES[h][0] + ': a line reaches y ' + minY.toFixed(1) + ', inside the ' + band + ' band';
        var top = one(svg, 'line[data-grid="top"]', HOMES[h][0] + ' top gridline');
        if (Math.abs(+top.getAttribute('y1') - band) > 0.05) return HOMES[h][0] + ': the top gridline is at ' + top.getAttribute('y1') + ', the band edge at ' + band;
        if (Math.abs(dayEnd - band) > 0.5) return HOMES[h][0] + ': the larger series ends at y ' + dayEnd.toFixed(1) + ', not on the band edge ' + band;
        var want = KF.compact(mx, HOMES[h][1]);
        if (txt(one(svg, '[data-fx="chart.max"]')) !== want) return HOMES[h][0] + ': the top gridline is labelled "' + txt(one(svg, '[data-fx="chart.max"]')) + '", the larger series’ maximum is ' + want;
        /* Revision 9 (M5): the plot scale from the band edge, the plot bottom and the larger maximum; x from the cutoff over 24 h. */
        var W = +svg.getAttribute('width'), bottom = +need(svg.getAttribute('data-plot-bottom'), 'the plot bottom'), tx = t ? +t[1] : 0, sx = +sc[1], nm = HOMES[h][0];
        var Y = function (v) { return bottom - v / mx * (bottom - band); };
        var X = function (m) { var f = (m - FX.cutoff * 60) / 1440 * W; return ar ? W - f : f; };
        var pts = function (sel) { return (one(svg, sel, nm + ' ' + sel).getAttribute('d').match(/[-\d.]+,[-\d.]+/g) || []).map(function (q) { q = q.split(','); return [tx + sx * +q[0], a + b * +q[1]]; }); };
        var at = function (ps, x) { for (var i = 0; i + 1 < ps.length; i++) { var p0 = ps[i], p1 = ps[i + 1]; if ((p0[0] - x) * (p1[0] - x) <= 0 && p0[0] !== p1[0]) return p0[1] + (p1[1] - p0[1]) * (x - p0[0]) / (p1[0] - p0[0]); } return NaN; };
        var nx = X(M.now), today = pts('path[data-series="today"]'), yest = pts('path[data-series="yesterday"]'), last = today[today.length - 1];
        var MAD = function (y) { return Math.round((bottom - y) / (bottom - band) * mx); };
        if (Math.abs(last[0] - nx) > 0.5) return nm + ': today’s line ends at x ' + last[0].toFixed(1) + ', the clock ' + FX.now + ' is at x ' + nx.toFixed(1);
        if (Math.abs(last[1] - Y(M.rev)) > 0.5) return nm + ': today’s line ends at ' + MAD(last[1]) + ' MAD, the tallies give ' + M.rev;
        /* Revision 10 (P1): both lines start at the cutoff at 0, and yesterday's ends at the end of its business day. */
        var x0 = X(FX.cutoff * 60), x1 = X(FX.cutoff * 60 + 1440);
        if (Math.abs(today[0][0] - x0) > 0.5 || Math.abs(today[0][1] - Y(0)) > 0.5) return nm + ': today’s line starts at (' + today[0][0].toFixed(1) + ', ' + today[0][1].toFixed(1) + '), the cutoff and 0 MAD are at (' + x0.toFixed(1) + ', ' + Y(0).toFixed(1) + ')';
        if (Math.abs(yest[yest.length - 1][0] - x1) > 0.5) return nm + ': yesterday’s line ends at x ' + yest[yest.length - 1][0].toFixed(1) + ', its business day ends at x ' + x1.toFixed(1);
        var yv = at(yest, nx);
        if (!(Math.abs(yv - Y(FX.yesterday.revenue)) <= 0.5)) return nm + ': yesterday’s line is at ' + MAD(yv) + ' MAD at ' + FX.now + ', the fixture gives ' + FX.yesterday.revenue;
        var dot = one(svg, '[data-fx="chart.now"]', nm + ' now-dot');
        if (Math.abs(+dot.getAttribute('cx') - nx) > 0.5 || Math.abs(+dot.getAttribute('cy') - Y(M.rev)) > 0.5) return nm + ': the now-dot is at (' + dot.getAttribute('cx') + ', ' + dot.getAttribute('cy') + '), the clock and the tallies put it at (' + nx.toFixed(1) + ', ' + Y(M.rev).toFixed(1) + ')';
        /* Step gridlines: the smallest of 1, 2, 5 × 10^k giving at most three steps up to the maximum; a step within 18 of the band edge is left out (its label would meet the band-edge label). */
        var step = 1; for (var k = 0; ; k++) { var s0 = [1, 2, 5][k % 3] * Math.pow(10, Math.floor(k / 3)); if (Math.floor(mx / s0) <= 3) { step = s0; break; } }
        var steps = []; for (var v = step; Y(v) - band >= 18; v += step) steps.push(v);
        var gl = [].map.call(svg.querySelectorAll('g line[data-grid="step"]'), function (l) { return a + b * +l.getAttribute('y1'); }).sort(function (p, q) { return q - p; });
        if (gl.length !== steps.length || gl.some(function (y, i) { return Math.abs(y - Y(steps[i])) > 0.5; })) return nm + ': step gridlines at y ' + gl.map(function (y) { return y.toFixed(1); }).join(', ') + ', the scale puts ' + steps.join(', ') + ' at ' + steps.map(function (v) { return Y(v).toFixed(1); }).join(', ');
        var sl = [].slice.call(svg.querySelectorAll('[data-fx="chart.step"]')).sort(function (p, q) { return +q.getAttribute('y') - +p.getAttribute('y'); });
        if (sl.length !== steps.length) return nm + ': ' + sl.length + ' gridline labels for ' + steps.length + ' steps';
        for (var si = 0; si < sl.length; si++) {
          if (txt(sl[si]) !== KF.compact(steps[si], HOMES[h][1])) return nm + ': the gridline at ' + steps[si] + ' is labelled "' + txt(sl[si]) + '", KiwiFormat gives "' + KF.compact(steps[si], HOMES[h][1]) + '"';
          if (Math.abs(+sl[si].getAttribute('y') - (Y(steps[si]) - 4.5)) > 0.5) return nm + ': the "' + txt(sl[si]) + '" label sits at y ' + sl[si].getAttribute('y') + ', its gridline is at ' + Y(steps[si]).toFixed(1);
        }
        /* Axis labels: the cutoff, then every 6 h, at quarter widths from the day's start side. */
        var ax = svg.querySelectorAll('[data-fx="chart.axis"]');
        if (ax.length !== 4) return nm + ': ' + ax.length + ' axis labels, the day has 4';
        for (var ai = 0; ai < 4; ai++) {
          var hh = (FX.cutoff + 6 * ai) % 24, lab = KF.time((hh < 10 ? '0' : '') + hh + ':00', HOMES[h][1]), ex = ar ? W - ai * W / 4 : ai * W / 4;
          if (txt(ax[ai]) !== lab) return nm + ': axis label ' + (ai + 1) + ' draws ' + txt(ax[ai]) + ', the cutoff gives ' + lab;
          if (Math.abs(+ax[ai].getAttribute('x') - ex) > 0.5) return nm + ': the ' + lab + ' label is at x ' + ax[ai].getAttribute('x') + ', the scale puts ' + lab + ' at ' + ex.toFixed(1);
        }
      }
    }],
    ['15 · Paid line, sync rows and the store lock', function (FX, M, R) {
      /* §10.26 item 3. Revision 14 (P3): ONE predicate, written in §10.26 and used for every case below, paid, replay, lock
         and pad alike. A service that is open and belongs to a store locks the till while that store is not the paired one
         (revision 21: as shipped in 762bb255); a service with no store, or no service, never does. The merchant guard: postSale only for a
         non-empty merchant equal to KiwiLive.merchant(), and never under the lock. Rows are listed by their §10.26 number,
         every row that applies, none folded. One banner, the first of rows 1 and 2; none under the lock. tillSave is the
         till's last persistShift answer; its 'other-store' return is exactly "the service's store is not the paired one". */
      var D = FX.drawnElsewhere, ROW = { storage_error: 1, not_saved: 2, blocked: 3, not_synced: 4, waiting_store: 5, waiting: 6, sending: 7, off: 8, all_sent: 9 };
      /* Revision 21 (F2): the predicate is the one main ships in 762bb255, KiwiTillTenant.mismatch(): a service is open,
         it belongs to a store, and that store is not the paired one (unpaired included). There is one lock screen, the
         same whether the till was re-paired or unpaired; the roster step of revisions 14 to 20 is removed, because the
         shipped pair-back takes the store's ordinary staff gate. */
      var STAFF_LIST = { loaded: 'staff_pad', 'none-by-choice': 'till', unavailable: 'till' };
      function lockStep(t) { return !t.open || t.service === '' ? '' : t.service !== t.paired ? 'lock' : ''; }
      /* Every paid case and replay case has a service open (a sale needs one), of the store the entry names; lockCases
         cover idle tills, a till paired back, and a service with no store. */
      function svc(c) { return { open: true, service: c.merchant, paired: c.paired }; }
      function guard(c) { return c.merchant !== '' && c.merchant === c.liveMerchant && !lockStep(svc(c)); }
      for (var i = 0; i < FX.paidCases.length; i++) {
        var c = FX.paidCases[i], ok = c.tillSave === true, step = lockStep(svc(c)), lock = step !== '', line, ind = [], post;
        if ((c.tillSave === 'other-store') !== (c.merchant !== c.paired)) return 'the ' + c.id + ' case records the autosave answer "' + c.tillSave + '" for a service of ' + c.merchant + ' on a till paired with ' + (c.paired || 'no store');
        if (c.path === 'receipt') {
          if (c.outbox !== null) return 'the ' + c.id + ' case gives the receipt-return path an outbox answer, but no postSale runs on it';
          post = 'none'; line = ok ? '' : PAID_LINE.screen;
        } else {
          if (!guard(c) && c.outbox !== 'none') return 'the ' + c.id + ' sale reached postSale although the merchant guard holds it';
          post = !guard(c) ? (lock ? 'lock' : c.live ? 'store' : 'off') : !c.live ? 'off' : c.outbox === 'none' ? 'n/a' : c.outbox !== 'queued' ? 'refused' : 'queued';
          line = !ok ? PAID_LINE.screen : (post === 'store' || post === 'refused' || (post === 'queued' && !c.online)) ? PAID_LINE.saved : '';
        }
        var full = c.outbox === 'queue-storage-full' || !!c.storageError;
        if (full) ind.push('storage_error');
        if (c.tillSave === false) ind.push('not_saved');
        if (post === 'refused') ind.push('not_synced');
        if (post === 'store') ind.push('waiting_store');
        if (post === 'queued' && !c.online) ind.push('waiting');
        if (post === 'off') ind.push('off');
        ind.sort(function (x, y) { return ROW[x] - ROW[y]; });
        var banner = lock ? '' : ind[0] === 'storage_error' || ind[0] === 'not_saved' ? ind[0] : '';
        var lk = step;
        if (D.paidLine[c.id] !== line) return 'the ' + c.id + ' paid moment draws "' + D.paidLine[c.id] + '", its record gives "' + line + '"';
        var drawn = D.indicator[c.id] || [];
        for (var q = 0; q < drawn.length; q++) if (!ROW[drawn[q]]) return 'the ' + c.id + ' till draws the row "' + drawn[q] + '", which §10.26 does not have';
        if (drawn.join() !== ind.join()) return 'the ' + c.id + ' sync rows draw [' + drawn.join(', ') + '], its record gives [' + ind.join(', ') + '] (rows by number, every one listed)';
        if ((D.banner[c.id] || '') !== banner) return 'the ' + c.id + ' till draws the banner "' + (D.banner[c.id] || 'none') + '", its record gives "' + (banner || 'none') + '"';
        if ((D.lock[c.id] || '') !== lk) return 'the ' + c.id + ' till draws ' + (D.lock[c.id] ? 'the ' + D.lock[c.id] + ' store lock' : 'no store lock') + ', its record gives ' + (lk ? 'the ' + lk + ' lock' : 'none');
      }
      /* Replay: only a pending entry the guard lets through. Every entry the guard holds is shown, by the lock or by row 5
         (revision 11, P2: revision 10 had a held entry that nothing showed). */
      var want = FX.replayCases.filter(function (r) { return r.pending && guard(r); }).map(function (r) { return r.id; });
      if (D.replayed.join() !== want.join()) return 'the heartbeat replays [' + D.replayed.join(', ') + '], the merchant guard allows [' + want.join(', ') + ']';
      var held = FX.replayCases.filter(function (r) { return r.pending && !guard(r); });
      for (var h = 0; h < held.length; h++) {
        var r = held[h], by = lockStep(svc(r)) ? 'lock' : r.live ? 'waiting_store' : 'off';
        if ((D.heldShownBy[r.id] || '') !== by) return 'the held entry ' + r.id + ' is shown by ' + (D.heldShownBy[r.id] || 'nothing') + ', the guard holds it for ' + by;
      }
      if (Object.keys(D.heldShownBy).length !== held.length) return 'heldShownBy names ' + Object.keys(D.heldShownBy).length + ' entries, the guard holds ' + held.length;
      /* The same predicate on whole tills (revision 13, B1; revision 14, P3; revision 21, F2): the lock, or, with no lock,
         the paired store's staff pad, or the pairing pad when unpaired. An idle till and a service with no store never lock. */
      for (var lc = 0; lc < FX.lockCases.length; lc++) {
        var k = FX.lockCases[lc], st = lockStep(k);
        var scr = st ? 'lock' : k.paired ? 'staff_pad' : 'pairing_pad';
        if ((D.lockScreen[k.id] || '') !== scr) return 'the ' + k.id + ' till shows ' + (D.lockScreen[k.id] || 'nothing') + ', its service and pairing give ' + scr;
      }
      if (Object.keys(D.lockScreen).length !== FX.lockCases.length) return 'lockScreen names ' + Object.keys(D.lockScreen).length + ' tills for ' + FX.lockCases.length + ' cases';
      /* Each code entered on the pad the lock's button opens (revision 21, F2, as shipped in 762bb255). With no answer, the
         pad's no-answer state. Another store's code pairs the till with that store, and the page restarts as its till: the
         held service stays set aside. The held store's own code pairs the till back, the predicate no longer holds, and the
         store's ordinary staff gate follows: its staff pad when the staff list loads; the till when the store has no staff
         codes by choice, or when the list cannot load, since the switch deleted the till's verifier rows for that store
         (§10.2's staff-list row, owner decision 2). */
      var LA = FX.lockAttempts;
      for (var la = 0; la < LA.attempts.length; la++) {
        var t = LA.attempts[la], out;
        if (!t.online) out = 'offline';
        else if (t.codeStore !== LA.heldStore) out = 'set_aside';
        else {
          if (!STAFF_LIST[t.roster]) return 'the attempt ' + t.id + ' records the staff list answer "' + t.roster + '", which §10.26 does not read';
          if (lockStep({ open: true, service: LA.heldStore, paired: t.codeStore })) return 'the attempt ' + t.id + ' leaves the till locked after pairing back';
          out = STAFF_LIST[t.roster];
        }
        if ((D.lockAttempt[t.id] || '') !== out) return 'the pad answers ' + t.id + ' with ' + (D.lockAttempt[t.id] || 'nothing') + ', its sources give ' + out;
      }
      if (Object.keys(D.lockAttempt).length !== LA.attempts.length) return 'lockAttempt names ' + Object.keys(D.lockAttempt).length + ' answers for ' + LA.attempts.length + ' attempts';
    }],
    ['16 · Bell, source and actions', function (FX, M, R) {
      /* Revision 9 (M5): the bell's badge counts the unread notifications; the Kiwi AI card names the source it read. */
      var n = need(FX.notifications, 'the notifications source').filter(function (x) { return x.unread; }).length;
      for (var h = 0; h < HOMES.length; h++) { var got = txt(one(R[HOMES[h][0]], '[data-fx="home.unread"]', HOMES[h][0] + ' bell badge')); if (got !== String(n)) return HOMES[h][0] + '’s bell badge draws ' + got + ', the fixture holds ' + n + ' unread'; }
      var src = 'Sales · ' + M.rel(FX.date);
      if (txt(one(R.ai, '[data-fx="ai.source"]')) !== src) return 'the Kiwi AI card cites "' + txt(one(R.ai, '[data-fx="ai.source"]')) + '", its figures are from "' + src + '"';
      /* Revision 23 (M1): the Action Center's badge counts the queue's entries that wait for a decision. */
      var pa = need(FX.aiActions, 'the Action Center queue').filter(function (x) { return x.status === 'pending'; }).length, ga = txt(one(R.ai, '[data-fx="ai.actions"]', 'Action Center badge'));
      if (ga !== String(pa)) return 'the Action Center badge draws ' + ga + ', the queue holds ' + pa + ' pending';
      /* Revision 25 (M2): the till rail's Takeaway badge counts the online orders waiting to be accepted, placed by the clock. */
      var oo = need(FX.onlineOrders, 'the online orders'), po = 0;
      for (var q = 0; q < oo.length; q++) { if (mins(oo[q].placed) > M.now) return 'online order ' + oo[q].ref + ' is placed at ' + oo[q].placed + ', after the clock'; if (oo[q].status === 'pending') po++; }
      var tb = R.till.querySelector('[data-fx="rail.takeaway"]'), tg = tb ? txt(tb) : '';
      if (po ? tg !== String(po) : !!tb) return 'the Takeaway badge draws ' + (tg || 'nothing') + ', ' + po + ' online order' + (po === 1 ? '' : 's') + ' wait to be accepted';
    }],
    ['17 · Names and places', function (FX, M, R) {
      /* Revision 10 (P1): the venue and the till's categories (the Kiwi AI suggestion's weekday until revision 25). */
      for (var f in R) { var vs = R[f].querySelectorAll('[data-fx="venue"]'); for (var i = 0; i < vs.length; i++) if (txt(vs[i]) !== FX.venue) return f + ' names the venue "' + txt(vs[i]) + '", the fixture’s venue is ' + FX.venue; }
      var vn = R.home.querySelectorAll('[data-fx="venue"]').length + R['home-ar'].querySelectorAll('[data-fx="venue"]').length + R['home-se'].querySelectorAll('[data-fx="venue"]').length + R.ai.querySelectorAll('[data-fx="venue"]').length;
      if (vn !== 5) return vn + ' venue names drawn on the Home and Kiwi AI frames, 5 expected';
      var cats = [].map.call(R.till.querySelectorAll('[data-fx="till.cats"] span'), txt), wc = FX.menu.map(function (c) { return c.cat; });
      if (cats.join('|') !== wc.join('|')) return 'the till’s category tabs draw ' + cats.join(', ') + '; the menu’s order is ' + wc.join(', ');
      var heads = [].map.call(R.till.querySelectorAll('[data-fx="till.cat_head"]'), txt);
      if (heads.join('|') !== wc.slice(0, heads.length).join('|')) return 'the menu grid’s headers draw ' + heads.join(', ') + '; the menu’s first categories are ' + wc.slice(0, heads.length).join(', ');
      var mt = [].map.call(R.till.querySelectorAll('[data-tile]'), function (el) { return { n: txt(el.querySelector('[data-k="name"]')), l: parseFloat(el.style.left), t: parseFloat(el.style.top) }; }).sort(function (x, y) { return x.t - y.t || x.l - y.l; }).map(function (x) { return x.n; });
      var wm = []; FX.menu.forEach(function (c) { c.items.forEach(function (it) { wm.push(it[0]); }); }); wm = wm.slice(0, mt.length);
      if (mt.join('|') !== wm.join('|')) { for (var mi = 0; mi < mt.length && mt[mi] === wm[mi]; mi++); return 'the till’s tile ' + (mi + 1) + ' is ' + mt[mi] + ', the menu’s order puts ' + wm[mi] + ' there'; }
      /* Each customer row's avatar: the initials of the customer's name, first and last word. */
      var rows = R.customers.querySelectorAll('[data-row="customer"]');
      for (var r = 0; r < rows.length; r++) { var nm = txt(rows[r].querySelector('[data-k="name"]')), w = nm.split(' '), ini = (w[0][0] + w[w.length - 1][0]).toUpperCase(), got = txt(rows[r].querySelector('[data-k="ini"]')); if (got !== ini) return nm + '’s avatar draws ' + got + ', the name gives ' + ini; }
      /* Revision 25 (M1): rows 1 to 3 are the trade's shipped questions, which name no weekday; check 20 compares them. */
    }],
    ['18 · Daily goal', function (FX, M, R) {
      /* Revision 24 (M2): the goal line under the key figure. Its text is the day's revenue over the goal through
         KiwiFormat.share and the goal through num (§6.3), and its mark is filled to that share, never past the track. */
      var g = need(FX.goal, 'the daily goal'), r = M.rev / g;
      for (var h = 0; h < HOMES.length; h++) {
        var F = R[HOMES[h][0]], L = HOMES[h][1], ar = L === 'ar';
        var want = ar ? KF.share(r, L) + ' من هدف ' + num(g, 0, L) + NB + unit(L) : KF.share(r, L) + ' of the ' + num(g, 0, L) + NB + unit(L) + ' goal';
        var got = txt(one(F, '[data-fx="home.goal"]', HOMES[h][0] + ' goal line'));
        if (got !== fold(want)) return HOMES[h][0] + '’s goal line draws "' + got + '", the revenue and the goal give "' + fold(want) + '"' + sp(got, fold(want));
        /* Revision 25 (P6): what is painted, not the inline width. In the attached frame, in both themes: the mark and its line
           are shown; the track is 96 × 4; the fill's box is the share of the track's, from the track's start edge (its right
           edge in Arabic); the fill is painted accent-ink and the track --k-line, so the two differ; and the line sits between
           the key figure and the compare control, overlapping neither. */
        var gerr = painted(F, function (theme) {
          var tr = one(F, '[data-goal-track]', 'goal mark'), fl = one(F, '[data-fx="home.goal_fill"]', 'goal fill'), line = one(F, '[data-fx="home.goal"]').parentNode;
          var els = [fl, tr, line];
          for (var e = 0; e < els.length; e++) for (var el = els[e]; el && el !== F.parentNode; el = el.parentNode) { var cs = getComputedStyle(el); if (cs.display === 'none' || cs.visibility !== 'visible' || +cs.opacity === 0) return 'the goal ' + (e === 0 ? 'fill' : e === 1 ? 'mark' : 'line') + ' is hidden (' + (cs.display === 'none' ? 'display: none' : cs.visibility !== 'visible' ? 'visibility: ' + cs.visibility : 'opacity 0') + ') in the ' + theme + ' theme'; }
          var rt = tr.getBoundingClientRect(), rf = fl.getBoundingClientRect();
          if (Math.abs(rt.width - 96) > 0.5 || Math.abs(rt.height - 4) > 0.5) return 'the goal track is ' + rt.width.toFixed(1) + ' × ' + rt.height.toFixed(1) + ', §18.1 gives 96 × 4';
          var wf = Math.min(1, r) * rt.width;
          if (Math.abs(rf.width - wf) > 0.5) return 'the goal fill paints ' + rf.width.toFixed(1) + ' of the track’s ' + rt.width.toFixed(1) + ', the share gives ' + wf.toFixed(1);
          if (rf.top < rt.top - 0.5 || rf.bottom > rt.bottom + 0.5 || rf.height < rt.height - 0.5) return 'the goal fill is not the track’s height';
          if (ar ? Math.abs(rf.right - rt.right) > 0.5 : Math.abs(rf.left - rt.left) > 0.5) return 'the goal fill starts at the track’s ' + (ar ? 'left' : 'right') + ' edge; it starts at the ' + (ar ? 'right, the start edge in Arabic' : 'left') + ' (§9.5)';
          var pr = document.createElement('span'); pr.style.background = 'var(--acci)'; line.appendChild(pr); var wa = getComputedStyle(pr).backgroundColor; pr.style.background = 'var(--line)'; var wl = getComputedStyle(pr).backgroundColor; pr.remove();
          var cf = getComputedStyle(fl).backgroundColor, ct = getComputedStyle(tr).backgroundColor;
          if (cf !== wa) return 'the goal fill is painted ' + cf + ' in the ' + theme + ' theme, accent-ink is ' + wa;
          if (ct !== wl) return 'the goal track is painted ' + ct + ' in the ' + theme + ' theme, --k-line is ' + wl;
          var rl = line.getBoundingClientRect(), rc = one(F, '[data-fx="home.compare"]').getBoundingClientRect(), rk = one(F, '[data-fx="home.revenue"]').parentNode.getBoundingClientRect();
          if (rl.top < rk.bottom - 0.5 || rl.bottom > rc.top + 0.5) return 'the goal line (' + Math.round(rl.top - F.getBoundingClientRect().top) + ' to ' + Math.round(rl.bottom - F.getBoundingClientRect().top) + ') overlaps the ' + (rl.top < rk.bottom - 0.5 ? 'key figure' : 'compare control');
          return '';
        });
        if (gerr) return HOMES[h][0] + ': ' + gerr;
      }
    }],
    ['19 · Controls present', function (FX, M, R) {
      /* Revision 24 (P7): every frame draws the icons it is written with, as many times as it is written with them, so
         removing a control (the mic, the Action Center, Calculator, Attach, a tab) turns this red. Check 13 then holds
         that each one present is painted and draws its own symbol. */
      for (var f in PRESENT) {
        var got = {}; [].forEach.call(R[f].querySelectorAll('.ms[data-i]'), function (el) { var k = el.getAttribute('data-i'); got[k] = (got[k] || 0) + 1; });
        var names = Object.keys(PRESENT[f]).concat(Object.keys(got)).filter(function (v, i, a) { return a.indexOf(v) === i; }).sort();
        for (var n = 0; n < names.length; n++) { var w = PRESENT[f][names[n]] || 0, gg = got[names[n]] || 0; if (gg !== w) return f + ' draws ' + names[n] + ' ' + gg + ' time' + (gg === 1 ? '' : 's') + ', it is written with ' + w; }
      }
      /* Revision 25 (P13): a labelled control's label is present, once, with its key's text, so a capsule cannot lose its word. */
      for (var lf in LABELS) {
        var lab = {}; [].forEach.call(R[lf].querySelectorAll('[data-lbl]'), function (el) { var k = el.getAttribute('data-lbl'); lab[k] = (lab[k] || []).concat(txt(el)); });
        var lk = Object.keys(LABELS[lf]).concat(Object.keys(lab)).filter(function (v, i, a) { return a.indexOf(v) === i; });
        for (var li = 0; li < lk.length; li++) { var lw = LABELS[lf][lk[li]], lg = lab[lk[li]] || []; if (lg.length !== 1 || lg[0] !== lw) return lf + ' draws the ' + lk[li] + ' label ' + (lg.length ? '"' + lg.join('", "') + '"' : 'nowhere') + ', it is written with "' + (lw || 'none') + '"'; }
      }
    }],
    ['20 · Trade suggestions', function (FX, M, R) {
      /* Revision 25 (M1): Kiwi AI's rows 1 to 3 are the store's trade's questions (the shipped aiChips), then the two
         simulators when its costs are set up, or the new-store questions and the trade family's operational one when not.
         The shop frame draws its own store, no Today card before the first sale of the day, and no badge when nothing waits. */
      var S = need(FX.aiShop, 'the shop of the second Kiwi AI frame');
      var sets = [['ai', need(FX.trade, 'the trade'), FX.costsSet], ['ai-shop', need(S.trade, 'the shop’s trade'), S.costsSet]];
      for (var a = 0; a < sets.length; a++) {
        var fr = sets[a][0], tr = sets[a][1], want = need(SUGGEST[tr], 'the ' + tr + ' questions').concat(sets[a][2] ? ['Can I hire a waiter?', 'What if I raise my prices by ' + KF.share(0.05, 'en') + '?'] : ['Which Kiwi features do I have?', 'Help me configure my business', need(OPS[OPS_OF[tr]], 'the ' + tr + ' operational question')]);
        var got = [].map.call(R[fr].querySelectorAll('[data-sg]'), txt);
        for (var q = 0; q < Math.max(got.length, want.length); q++) if (got[q] !== want[q]) return fr + '’s row ' + (q + 1) + ' draws ' + (got[q] === undefined ? 'nothing' : '"' + got[q] + '"') + ', a ' + tr + (sets[a][2] ? ' with costs set up' : ' without costs') + ' asks ' + (want[q] === undefined ? 'nothing there' : '"' + want[q] + '"');
      }
      var sv = R['ai-shop'].querySelectorAll('[data-fx="ai.shop_venue"]');
      if (sv.length !== 2) return 'the shop frame names its store ' + sv.length + ' times, 2 expected';
      for (var v = 0; v < sv.length; v++) if (txt(sv[v]) !== S.venue) return 'the shop frame names "' + txt(sv[v]) + '", the fixture’s shop is ' + S.venue;
      var card = R['ai-shop'].querySelector('[data-fx="ai.card"]');
      if (!S.salesToday !== !card) return 'the shop frame ' + (card ? 'draws' : 'has no') + ' Today card, and the shop has ' + S.salesToday + ' sales today';
      var sb = R['ai-shop'].querySelector('[data-fx="ai.actions"]');
      if (S.pendingActions ? !sb || txt(sb) !== String(S.pendingActions) : !!sb) return 'the shop frame’s Action Center badge draws ' + (sb ? txt(sb) : 'nothing') + ', ' + S.pendingActions + ' wait';
    }]
  ];
  /* Revision 24 (P7): the icons each frame is written with (spec §18.0, check 19). */
  /* Revision 25 (M1): rows 1 to 3 per trade, the shipped aiChips (spec §9.6 ai.suggest.*), and row 6 per trade family. */
  var SUGGEST = {
    restaurant: ['Which dish should I drop?', "Tonight's sales forecast", 'Why is my average basket falling?'],
    boutique: ['Which item is not selling?', 'Sales forecast this week', 'Why is my average basket falling?'],
    spa: ['Which service fills my quiet hours?', 'Revenue forecast this week', 'Why is my average basket falling?'],
    hotel: ['How do I fill my empty rooms?', 'Arrivals forecast this week', 'Why is my average basket falling?']
  };
  var OPS_OF = { restaurant: 'restaurant', boutique: 'boutique', spa: 'other', hotel: 'other' };
  var OPS = { restaurant: 'How many tables are free or occupied now?', boutique: 'What is the inventory status now?', other: 'Which operational data is available now?' };
  /* Revision 25 (P13): the labels of the labelled controls each frame is written with (check 19). */
  var LABELS = { home: { 'nav.ai': 'Kiwi AI' }, 'home-se': { 'nav.ai': 'Kiwi AI' }, 'home-ar': { 'nav.ai': 'Kiwi AI' }, ai: { 'ai.actions.button': 'Actions', 'ai.calculator': 'Calculator', 'ai.attach': 'Attach' }, 'ai-shop': { 'ai.actions.button': 'Actions', 'ai.calculator': 'Calculator', 'ai.attach': 'Attach' } };
  var PRESENT = {"home": {"arrow_downward": 2, "arrow_upward": 2, "auto_awesome": 1, "bar_chart": 1, "battery_5_bar": 1, "chevron_right": 1, "dashboard": 1, "expand_more": 3, "group": 1, "more_horiz": 1, "notifications": 1, "receipt_long": 1, "today": 1}, "home-se": {"arrow_downward": 2, "arrow_upward": 2, "auto_awesome": 1, "bar_chart": 1, "battery_5_bar": 1, "dashboard": 1, "expand_more": 3, "group": 1, "more_horiz": 1, "notifications": 1, "receipt_long": 1, "today": 1}, "home-ar": {"arrow_downward": 2, "arrow_upward": 2, "auto_awesome": 1, "bar_chart": 1, "battery_5_bar": 1, "chevron_right": 1, "dashboard": 1, "expand_more": 3, "group": 1, "more_horiz": 1, "notifications": 1, "receipt_long": 1, "today": 1}, "orders": {"bar_chart": 1, "battery_5_bar": 1, "credit_card": 7, "dashboard": 1, "expand_more": 1, "filter_list": 1, "group": 1, "more_horiz": 1, "payments": 5, "receipt_long": 1, "search": 1, "today": 1, "undo": 1}, "till": {"call_split": 1, "dialpad": 1, "more_horiz": 2, "percent": 1, "print": 1, "schedule": 1, "search": 1, "send": 1, "shopping_bag": 1, "skillet": 1, "table_restaurant": 1, "tune": 5}, "customers": {"bar_chart": 1, "battery_5_bar": 1, "dashboard": 1, "group": 1, "more_horiz": 2, "person_add": 1, "receipt_long": 1, "search": 1, "star": 1}, "ai": {"battery_5_bar": 1, "chevron_right": 1, "close": 1, "dialpad": 1, "expand_more": 1, "mic": 1, "pending_actions": 1, "send": 1, "upload": 1}, "ai-shop": {"battery_5_bar": 1, "close": 1, "dialpad": 1, "expand_more": 1, "mic": 1, "pending_actions": 1, "send": 1, "upload": 1}};

  function runChecks(FX, R, only) {
    var M = model(FX);
    /* only: the check numbers to run (the mutation self-test runs each row's own targets); the others are reported as skipped. */
    return CHECKS.map(function (c, i) { if (!c[1]) return { name: c[0], ok: true, why: '', retired: true }; if (only && only.indexOf(i + 1) < 0) return { name: c[0], ok: true, why: '', skipped: true }; var why = ''; try { why = c[1](FX, M, R) || ''; } catch (e) { why = e.message; } return { name: c[0], ok: !why, why: why }; });
  }

  /* ---------- the mutation table of spec §18.0 ---------- */
  function tbl(FX, id) { return need(FX.tables.filter(function (t) { return t.id === id; })[0], 'table ' + id); }
  function ord(FX, n) { return need(FX.orders.filter(function (o) { return o.n === n && !o.refund; })[0], 'order ' + n); }
  function tick(FX, n) { return need(FX.tickets.filter(function (k) { return k.n === n; })[0], 'ticket ' + n); }
  function cust(FX, name) { return need(FX.customers.filter(function (c) { return c.name === name; })[0], name); }
  function setText(root, sel, v) { one(root, sel).textContent = v; }
  var MUT = [
    [1, 'R', 'T2 gains a line (1 Café noir); revision 23: check 10 no longer reads the floor’s totals', [2], function (F) { tbl(F, 'T2').lines.push(['Café noir', 1, '17:10']); }],
    [2, 'R', 'Hind’s visits become two, on 20 September and 10 October', [9], function (F) { cust(F, 'Hind Berrada').visits = [['2026-09-20', 1980], ['2026-10-10', 1980]]; }],
    [3, 'R', '#1206’s Baghrir becomes Café noir', [2], function (F) { ord(F, 1206).lines.forEach(function (l) { if (l[0] === 'Baghrir') l[0] = 'Café noir'; }); }],
    [4, 'R', 'T9 gains a line (1 Harira)', [10], null, null], /* retired in revision 23 */
    [5, 'R', '#1207 at 17:50, after the clock', [2], function (F) { ord(F, 1207).time = '17:50'; }],
    [6, '', '#1206 on T15, not on the plan', [2], function (F) { ord(F, 1206).table = 'T15'; }],
    [7, '', 'ticket 44 holds 2 Harira', [4], function (F) { tick(F, 44).lines[0][1] = 2; }],
    [8, '', 'the card tally says 999 orders', [1], function (F) { F.tallies.card.orders = 999; }],
    [9, '', 'Leila’s 3 October visit removed', [8], function (F) { var c = cust(F, 'Leila Fassi'); c.visits = c.visits.filter(function (v) { return v[0] !== '2026-10-03'; }); }],
    [10, '', 'Salma’s last visit is yesterday', [8], function (F) { cust(F, 'Salma Bennani').visits.forEach(function (v) { if (v[0] === F.date) v[0] = '2026-10-11'; }); }],
    [11, '', 'a 999.00 cash-in movement at the close', [11], function (F) { F.close.moves.push(['in', 999, 'Unexplained']); }],
    [12, '', 'ticket 40 on T99', [4], function (F) { tick(F, 40).table = 'T99'; }],
    [13, '', 'Harira costs 36.00 on the menu', [7], function (F) { F.menu.forEach(function (c) { c.items.forEach(function (it) { if (it[0] === 'Harira') it[1] = 36; }); }); }],
    [14, '', 'ticket 45 moves to Ready', [5], function (F) { tick(F, 45).lane = 'ready'; }],
    [15, '', 'T7 opens at 17:37 with no lines', [6], null, null], /* retired in revision 23 */
    [16, '', 'the clock is 17:45; revision 23: check 3 no longer reads the floor’s elapsed times, so the kitchen’s ticket ages catch it', [4], function (F) { F.now = '17:45'; }],
    [17, '', 'Home’s key figure drawn "19,175"', [1], null, function (R) { setText(R.home, '[data-fx="home.revenue"]', '19,175'); }],
    [18, '', 'Home’s #1206 row draws "999 MAD"', [2], null, function (R) { [].forEach.call(R.home.querySelectorAll('[data-row="order"]'), function (r) { if (/^#1206 /.test(txt(r.querySelector('[data-k="title"]')))) r.querySelector('[data-k="amount"]').textContent = '999\u00a0MAD'; }); }],
    [19, '', 'Floor’s T4 draws "36 min"', [3], null, null], /* retired in revision 23 */
    [20, '', 'Floor’s T2 draws "Paid 17:35"', [3], null, null], /* retired in revision 23 */
    [21, '', 'Floor’s header draws "6 of 16"', [6], null, null], /* retired in revision 23 */
    [22, '', 'the till’s Harira tile draws "36.00 MAD"', [7], null, function (R) { [].forEach.call(R.till.querySelectorAll('[data-tile]'), function (t) { if (txt(t.querySelector('[data-k="name"]')) === 'Harira') t.querySelector('[data-k="price"]').textContent = '36.00\u00a0MAD'; }); }],
    [23, '', 'the bill draws "Not sent · 3"', [10], null, function (R) { setText(R.till, '[data-fx="bill.notsent"]', 'Not sent · 3'); }],
    [24, '', 'Customers’ segment draws "New 3"', [9], null, function (R) { R.customers.querySelectorAll('[data-fx="customers.seg"] span')[3].textContent = 'New 3'; }],
    [25, 'S', 'the bill draws Harira as 2× at 70.00 (consistent with itself, not with T4)', [10], null, function (R) { billLine(R, 'Harira', function (el) { el.querySelector('[data-k="qty"]').textContent = '2×'; el.querySelector('[data-k="amount"]').textContent = '70.00'; }); }],
    [26, 'S', 'the bill draws Soupe du jour 30.00 in place of Harira', [10], null, function (R) { billLine(R, 'Harira', function (el) { el.querySelector('[data-k="name"]').textContent = 'Soupe du jour'; el.querySelector('[data-k="amount"]').textContent = '30.00'; }); }],
    [27, 'S', 'Orders drops the #1203 row', [2], null, function (R) { orderRow(R.orders, '#1203 ').remove(); }],
    [28, 'S', 'Orders swaps the #1205 and #1204 rows', [2], null, function (R) { var a = orderRow(R.orders, '#1205 '), b = orderRow(R.orders, '#1204 '); a.parentNode.insertBefore(b, a); }],
    [29, 'S', 'Home on the SE draws the key figure "19,175"', [1], null, function (R) { setText(R['home-se'], '[data-fx="home.revenue"]', '19,175'); }],
    [30, 'S', 'Home in Arabic draws the orders tile "138"', [1], null, function (R) { setText(R['home-ar'], '[data-fx="home.orders"]', '138'); }],
    [31, 'S', 'Home in Arabic draws returning "4"', [8], null, function (R) { setText(R['home-ar'], '[data-fx="home.returning"]', '4'); }],
    [32, 'S', 'the bill meta draws "4 guests"', [10], null, function (R) { var el = one(R.till, '[data-fx="bill.meta"]'); el.textContent = el.textContent.replace('3 guests', '4 guests'); }],
    [33, 'S', 'Floor’s T22 waiter badge draws "NA"', [6], null, null], /* retired in revision 23 */
    [34, 'S', 'Floor’s T5 draws 4 seat ticks for its 6 seats (revision 22)', [6], null, null], /* retired in revision 23 */
    [35, 'S', 'Customers swaps the Omar and Hind rows', [9], null, function (R) { var rs = [].slice.call(R.customers.querySelectorAll('[data-row="customer"]')), o = rs.filter(function (r) { return /^Omar/.test(txt(r.querySelector('[data-k="name"]'))); })[0], h = rs.filter(function (r) { return /^Hind/.test(txt(r.querySelector('[data-k="name"]'))); })[0]; o.parentNode.insertBefore(h, o); }],
    [36, 'S', 'the close draws expected 8,800 (cash refunds taken off a net figure a second time)', [11], function (F) { F.drawnElsewhere.close.expected = 8800; F.drawnElsewhere.close.difference = 102; }],
    [37, 'S', 'the rail badge draws 9 (every active ticket, not New)', [5], null, function (R) { setText(R.till, '[data-fx="rail.kitchen"]', '9'); }],
    [38, 'S', 'Home paints the revenue fall in accent', [1], null, function (R) { var el = one(R.home, '[data-fx="home.delta"]'); el.classList.remove('dang'); el.classList.add('acc'); }],
    [39, 'S', 'Home in Arabic draws #1208 at 157', [2], null, function (R) { orderRow(R['home-ar'], '#1208 ').querySelector('[data-k="amount"]').innerHTML = '<bdi>157</bdi>\u00a0درهم'; }],
    [40, 'S', 'the bill’s send header draws "Sent 17:27"', [10], null, function (R) { setText(R.till, '[data-fx="bill.sent_at"]', 'Sent 17:27'); }],
    [41, 'S', 'the close’s cash refund is 0 with gross unchanged', [11], function (F) { F.close.tallies.cash.refunds = 0; }],
    [42, 'T', 'Home’s date draws "Today · Monday 13 October"', [1], null, function (R) { setText(R.home, '[data-fx="date"]', 'Today · Monday 13 October'); }],
    [43, 'T', 'the compare baseline draws "vs yesterday at 17:38"', [1], null, function (R) { setText(R.home, '[data-fx="home.baseline"]', 'vs yesterday at 17:38'); }],
    [44, 'T', 'the legend draws "Yesterday at 16:39"', [1], null, function (R) { setText(R['home-se'], '[data-fx="legend.base"]', 'Yesterday at 16:39'); }],
    [45, 'T', 'the Kiwi AI card is stamped "Today at 18:39"', [1], null, function (R) { setText(R.ai, '[data-fx="ai.at"]', 'Today at 18:39'); }],
    [46, 'T', 'the rail’s cashier draws Karim', [12], null, function (R) { setText(R.till, '[data-fx="rail.cashier"]', 'Karim'); }],
    [47, 'T', 'Orders’ 16:00 header draws 15:00', [12], null, function (R) { R.orders.querySelectorAll('[data-fx="orders.hour"]')[1].textContent = '15:00'; }],
    [48, 'T', 'Orders’ #1208 leading icon draws check_circle (revision 23: moved from Floor’s T4)', [13], null, function (R) { orderIcon(R, '#1208 · Table 2', 'check_circle'); }],
    [49, 'T', 'Salma’s VIP star is removed', [13], null, function (R) { [].forEach.call(R.customers.querySelectorAll('[data-row="customer"]'), function (r) { var s = r.querySelector('[data-i="star"]'); if (/^Salma/.test(txt(r.querySelector('[data-k="name"]'))) && s) s.remove(); }); }],
    [50, 'T', 'the Harira tile’s badge draws 2', [13], null, function (R) { [].forEach.call(R.till.querySelectorAll('[data-tile]'), function (t) { if (txt(t.querySelector('[data-k="name"]')) === 'Harira') t.querySelector('[data-k="qty"]').textContent = '2'; }); }],
    [51, 'T', 'Tajine poulet citron loses its options mark', [13], null, function (R) { [].forEach.call(R.till.querySelectorAll('[data-tile]'), function (t) { if (txt(t.querySelector('[data-k="name"]')) === 'Tajine poulet citron') t.querySelector('[data-i="tune"]').remove(); }); }],
    [52, 'T', 'Glovo 3412’s order holds a Harira the ticket lacks', [4], function (F) { F.pending[0].lines.push(['Harira', 1]); }],
    [53, 'T', 'the chart’s top gridline is labelled 30K', [14], null, function (R) { setText(R.home, '[data-fx="chart.max"]', '30K'); }],
    [54, 'T', 'the SE chart’s scale lets the baseline into the band', [14], null, function (R) { var g = one(R['home-se'], 'svg[data-legend-band] g'); g.setAttribute('transform', g.getAttribute('transform').replace(/scale\(([-\d.]+),[-\d.]+\)/, 'scale($1,0.70)').replace(/translate\(([-\d.]+),[-\d.]+\)/, 'translate($1,0)')); }],
    [55, 'T', 'the storage-full paid moment draws "Saved on this till"', [15], function (F) { F.drawnElsewhere.paidLine['storage-full'] = 'Saved on this till'; }],
    [56, 'T', 'the storage-full sale’s autosave is recorded as written', [15], function (F) { F.paidCases[3].tillSave = true; }],
    [57, 'T', 'the status bar draws 17:40', [1], null, function (R) { R.home.querySelector('[data-fx="clock"]').textContent = '17:40'; }],
    [58, 'T', 'Home in Arabic draws the 13th', [1], null, function (R) { one(R['home-ar'], '[data-fx="date"] bdi').textContent = '13'; }],
    [59, 'U', 'today’s line ends at source y 90, about 13,000 MAD (critic’s 1)', [14], null, function (R) { lastPt(R.home, 'today', null, 90); }],
    [60, 'U', 'yesterday’s 17:39 point drawn at about 11,000 MAD (critic’s 2)', [14], null, function (R) { movePt(R.home, 'yesterday', '210.8', 100.5); }],
    [61, 'U', 'the same on the SE: today’s line ends at y 90 (critic’s 3)', [14], null, function (R) { lastPt(R['home-se'], 'today', null, 90); }],
    [62, 'U', 'the same in Arabic: yesterday at 17:39 drawn at about 11,000 (critic’s 3)', [14], null, function (R) { movePt(R['home-ar'], 'yesterday', '210.8', 100.5); }],
    [63, 'U', 'the now-dot at x 260, about 18:40 (critic’s 4)', [14], null, function (R) { one(R.home, '[data-fx="chart.now"]').setAttribute('cx', '260'); }],
    [64, 'U', 'the "20K" gridline relabelled "25K" (critic’s 5)', [14], null, function (R) { [].forEach.call(R.home.querySelectorAll('[data-fx="chart.step"]'), function (t) { if (txt(t) === '20K') t.textContent = '25K'; }); }],
    [65, 'U', 'the "17:00" axis label drawn "18:00" (critic’s 5)', [14], null, function (R) { [].forEach.call(R.home.querySelectorAll('[data-fx="chart.axis"]'), function (t) { if (txt(t) === '17:00') t.textContent = '18:00'; }); }],
    [66, 'U', 'the bell badge draws 9 on all Home frames (critic’s 6)', [16], null, function (R) { HOMES.forEach(function (h) { setText(R[h[0]], '[data-fx="home.unread"]', '9'); }); }],
    [67, 'U', 'the Kiwi AI source chip draws "Sales · yesterday" (critic’s 7)', [16], null, function (R) { one(R.ai, '[data-fx="ai.source"]').firstChild.textContent = 'Sales · yesterday'; }],
    [68, 'U', 'the business day starts at 06:00', [14], function (F) { F.cutoff = 6; }],
    [69, 'U', 'the late-ticket notification is read', [16], function (F) { F.notifications[0].unread = false; }],
    [70, 'U', 'the 10K gridline drawn at 15K', [14], null, function (R) { var l = R['home-se'].querySelector('g line[data-grid="step"]'); l.setAttribute('y1', '82.3'); l.setAttribute('y2', '82.3'); }],
    [71, 'U', 'Home in Arabic’s delta carries a U+200E from Intl', [1], null, function (R) { var el = one(R['home-ar'], '[data-fx="home.delta"] bdi'); el.textContent = '\u200e' + el.textContent; }],
    [72, 'U', 'Home in Arabic groups the key figure with U+202F', [1], null, function (R) { var el = one(R['home-ar'], '[data-fx="home.revenue"]'); el.textContent = el.textContent.replace('\u00a0', '\u202f'); }],
    [73, 'U', 'the Live Link off till draws "not sent"', [15], function (F) { F.drawnElsewhere.indicator['live-off'] = ['not_synced']; }],
    [74, 'U', 'the Live Link off sale is recorded as Live Link on', [15], function (F) { F.paidCases[4].live = true; }],
    [75, 'U', 'the no-tenant sale is drawn as not applicable', [15], function (F) { F.drawnElsewhere.indicator['no-tenant'] = []; F.drawnElsewhere.paidLine['no-tenant'] = ''; }],
    [76, 'U', 'a failed autosave with the outbox queued draws no banner', [15], function (F) { F.drawnElsewhere.banner['autosave-failed'] = ''; }],
    [77, 'U', 'the other-store autosave is recorded as written', [15], function (F) { F.paidCases[7].tillSave = true; }],
    [78, 'U', 'the receipt-return path draws "Recorded on this screen only"', [15], function (F) { F.drawnElsewhere.paidLine['receipt-return'] = 'Recorded on this screen only. Keep the till open.'; }],
    [79, 'U', 'the receipt-return path on a till whose autosave is failing', [15], function (F) { F.paidCases[9].tillSave = false; }],
    [80, 'V', 'every U+00A0 in the Home frames becomes U+0020 (critic’s M1)', [1], null, function (R) { HOMES.forEach(function (h) { var w = document.createTreeWalker(R[h[0]], NodeFilter.SHOW_TEXT), n; while ((n = w.nextNode())) n.nodeValue = n.nodeValue.replace(/\u00a0/g, ' '); }); }],
    [81, 'V', 'Orders’ key figure draws an ordinary space before MAD', [1], null, function (R) { var el = one(R.orders, '[data-fx="orders.revenue"]'); el.textContent = el.textContent.replace('\u00a0', ' '); }],
    [82, 'V', 'the bill total draws an ordinary space before MAD', [10], null, function (R) { var el = one(R.till, '[data-fx="bill.total"]'); el.textContent = el.textContent.replace('\u00a0', ' '); }],
    [83, 'V', 'the receipt-return path offline draws "Saved on this till" (critic’s M6)', [15], function (F) { F.paidCases[9].online = false; F.drawnElsewhere.paidLine['receipt-return'] = 'Saved on this till'; }],
    [84, 'V', 'the receipt-return path is given an outbox answer', [15], function (F) { F.paidCases[9].outbox = 'queued'; }],
    [85, 'V', 'the other-store sale reaches the outbox', [15], function (F) { F.paidCases[7].outbox = 'queued'; }],
    [86, 'V', 'other store with storage full draws the storage banner over the store lock', [15], function (F) { F.drawnElsewhere.banner['other-store-full'] = 'storage_error'; }],
    [87, 'V', 'other store with storage full folds its storage row away', [15], function (F) { F.drawnElsewhere.indicator['other-store-full'] = []; }],
    [88, 'V', 'the heartbeat replays a sale made before the re-pair (critic’s M3)', [15], function (F) { F.drawnElsewhere.replayed = ['same-store', 'sold-before-re-pair']; }],
    [89, 'V', 'the heartbeat replays an entry before KiwiLive.merchant() resolves', [15], function (F) { F.drawnElsewhere.replayed = ['same-store', 'before-merchant-resolves']; }],
    [90, 'V', 'the venue drawn "Café Atlas 2" on Home (critic’s P1)', [17], null, function (R) { setText(R.home, '[data-fx="venue"]', 'Café Atlas 2'); }],
    [91, 'V', 'Kiwi AI names another venue in its body', [17], null, function (R) { R.ai.querySelectorAll('[data-fx="venue"]')[1].textContent = 'Café Riad'; }],
    [92, 'V', 'the Terrace zone drawn "Patio"', [17], null, null], /* retired in revision 23 */
    [93, 'V', 'the till’s first two category tabs swapped', [17], null, function (R) { var t = R.till.querySelectorAll('[data-fx="till.cats"] span'); t[0].parentNode.insertBefore(t[1], t[0]); }],
    [94, 'V', 'the sticky category header drawn "Mains"', [17], null, function (R) { R.till.querySelectorAll('[data-fx="till.cat_head"]')[0].textContent = 'Mains'; }],
    [95, 'V', 'retired in revision 25: rows 1 to 3 no longer name a weekday (check 20 holds them)', [17], null, function (R) { }],
    [96, 'V', 'today’s first point moved to 2,000 MAD', [14], null, function (R) { var p = one(R.home, 'path[data-series="today"]'); p.setAttribute('d', p.getAttribute('d').replace(/^M0\.0,148\.0/, 'M0.0,139.2')); }],
    [97, 'V', 'yesterday’s last point at x 300 (23:00), its y unchanged', [14], null, function (R) { var p = one(R.home, 'path[data-series="yesterday"]'); p.setAttribute('d', p.getAttribute('d').replace(/L400\.0,16\.3\s*$/, 'L300.0,16.3')); }],
    [98, 'V', 'Customers draws ICU’s "the day before yesterday" wording where §6.3 says "2 days ago" (P2)', [9], null, function (R) { [].forEach.call(R.customers.querySelectorAll('[data-k="sub"]'), function (el) { el.textContent = el.textContent.replace('2 days ago', 'the day before yesterday'); }); }],
    [99, 'V', 'Salma Bennani’s avatar draws "SA"', [17], null, function (R) { R.customers.querySelector('[data-row="customer"] [data-k="ini"]').textContent = 'SA'; }],
    /* Revision 11 (round 11 critique). */
    [100, 'W', 'storage full draws revision 10’s order, not_synced before storage_error (M4)', [15], function (F) { F.drawnElsewhere.indicator['storage-full'] = ['not_synced', 'storage_error']; }],
    [101, 'W', 'storage full draws its three current rows in revision 10’s reversed order, not_synced, not_saved, storage_error (M4; rewritten in revision 14, P5)', [15], function (F) { F.drawnElsewhere.indicator['storage-full'] = ['not_synced', 'not_saved', 'storage_error']; }],
    [102, 'W', 'the re-paired till draws no store lock (M1)', [15], function (F) { F.drawnElsewhere.lock['other-store'] = ''; }],
    [103, 'W', 'revision 10’s older-store entry comes back, held and shown by nothing (P2)', [15], function (F) { F.replayCases.push({ id: 'older-store-entry', merchant: 'atlas-annex', paired: 'cafe-atlas', liveMerchant: 'cafe-atlas', live: true, pending: true }); }],
    [104, 'W', 'Home’s Orders tile draws its change unsigned, "↑ 4" (M5)', [1], null, function (R) { var el = one(R.home, '[data-fx="home.orders_delta"]'); el.lastChild.nodeValue = el.lastChild.nodeValue.replace('+', ''); }],
    [105, 'W', 'the AR basket tile draws its change unsigned (M5)', [1], null, function (R) { var el = one(R['home-ar'], '[data-fx="home.basket_delta"] bdi'); el.textContent = el.textContent.replace('\u2212', ''); }],
    [106, 'W', 'the unpaired till with a service open draws no store lock (P4; revision 21: one lock screen for both cases)', [15], function (F) { F.drawnElsewhere.lock.unpaired = ''; }],
    [107, 'W', 'tables T4 and T22 swap places, T4 drawn on the Terrace (P11)', [17], null, null], /* retired in revision 23 */
    [108, 'W', 'the Harira and Tajine de poisson tiles swap places (P11)', [17], null, function (R) { swapPos(R.till, '[data-tile]', 'Harira', 'Tajine de poisson'); }],
    [109, 'W', 'an entry with no merchant is replayed because \'\' equals \'\' (P3)', [15], function (F) { F.replayCases.push({ id: 'blank-merchant', merchant: '', paired: 'cafe-atlas', liveMerchant: '', live: true, pending: true }); F.drawnElsewhere.replayed.push('blank-merchant'); }],
    /* Revision 12 (round 12 critique). */
    [110, 'X', 'the Kiwi AI card signs the delta inside its sentence, "−1,127 MAD less" (M4)', [1], null, function (R) { var el = one(R.ai, '[data-fx="ai.card"]'); el.textContent = el.textContent.replace(/(\d[\d,]*)\u00a0MAD less/, '\u2212$1\u00a0MAD less'); }],
    [111, 'X', 'an idle till re-paired to another store is drawn behind the store lock (revision 13, B1)', [15], function (F) { F.drawnElsewhere.lockScreen['idle-repaired'] = 'lock'; }],
    [112, 'X', 'the store’s own code on the pad opens the till, skipping the staff pad (M3; revision 13 from sources)', [15], function (F) { F.drawnElsewhere.lockAttempt['own-code'] = 'till'; }],
    [113, 'X', 'a third store’s code on the pad reaches the held store’s staff pad (P8; revision 21: it sets the service aside)', [15], function (F) { F.drawnElsewhere.lockAttempt['third-store-code'] = 'staff_pad'; }],
    /* Revision 13 (round 13 critique). */
    [114, 'Y', 'an idle till that is unpaired is drawn behind the store lock (B1)', [15], function (F) { F.drawnElsewhere.lockScreen['idle-unpaired'] = 'lock'; }],
    [115, 'Y', 'the store’s own code, its staff list unavailable, is drawn on a staff pad that has no list (revision 21)', [15], function (F) { F.drawnElsewhere.lockAttempt['own-code-staff-list-unavailable'] = 'staff_pad'; }],
    [116, 'Y', 'offline, the pad treats the store’s own code as another store’s (P3; revision 21)', [15], function (F) { F.drawnElsewhere.lockAttempt['own-code-offline'] = 'set_aside'; }],
    [117, 'Y', 'the idle till is marked as having a service open, and the screen is not redrawn (B1)', [15], function (F) { F.lockCases[2].open = true; }],
    /* Revision 14 (round 14 critique). */
    [118, 'Z', 'Harira (sent at 17:28) is drawn in Salade marocaine’s place, under “Not sent” (P4)', [10], null, function (R) { swapPos(R.till, '[data-line]', 'Salade marocaine', 'Harira'); }],
    [119, 'Z', 'Orders draws #1208, a card sale, with the cash icon (P4)', [13], null, function (R) { orderIcon(R, '#1208 · Table 2', 'payments'); }],
    [120, 'Z', 'Orders draws #1207, a cash sale, with the card icon (P4)', [13], null, function (R) { orderIcon(R, '#1207 · Takeaway', 'credit_card'); }],
    [121, 'Z', 'a till paired back with its service’s store is still drawn behind the lock (revision 21)', [15], function (F) { F.drawnElsewhere.lockScreen['paired-back'] = 'lock'; }],
    [122, 'Z', 'after the store’s own code, a staff list that cannot load sends the cashier back to the pairing pad (revision 21)', [15], function (F) { F.drawnElsewhere.lockAttempt['own-code-staff-list-unavailable'] = 'pairing_pad'; }],
    [123, 'Z', 'the paired store’s code is drawn as refused, which the shipped pad does not do (revision 21)', [15], function (F) { F.drawnElsewhere.lockAttempt['paired-store-code'] = 'wrong_store'; }],
    [124, 'Z', 'a service with no store is drawn behind the store lock (P3)', [15], function (F) { F.drawnElsewhere.lockScreen['no-store-service'] = 'lock'; }],
    /* Revision 15 (round 15 critique). */
    [125, 'AA', 'Home’s key figure is drawn in EUR (P9)', [1], null, function (R) { one(R.home, '[data-unit="home.revenue"]').textContent = '\u00a0EUR'; }],
    [126, 'AA', 'Arabic Home’s key figure is drawn in دولار (P9)', [1], null, function (R) { one(R['home-ar'], '[data-unit="home.revenue"]').textContent = '\u00a0دولار'; }],
    [127, 'AA', 'Home’s basket tile loses the U+00A0 before its unit (P9)', [1], null, function (R) { one(R.home, '[data-unit="home.basket"]').textContent = ' MAD'; }],
    [128, 'AA', 'Home on the SE draws its basket tile in EUR (P9)', [1], null, function (R) { one(R['home-se'], '[data-unit="home.basket"]').textContent = '\u00a0EUR'; }],
    [129, 'AA', 'a till paired back is drawn on the pairing pad (revision 21)', [15], function (F) { F.drawnElsewhere.lockScreen['paired-back'] = 'pairing_pad'; }],
    [130, 'AA', 'the store’s own code, online, is drawn as no answer (revision 21)', [15], function (F) { F.drawnElsewhere.lockAttempt['own-code'] = 'offline'; }],
    [131, 'AA', 'a store with no staff codes by choice is drawn on a staff pad (revision 21)', [15], function (F) { F.drawnElsewhere.lockAttempt['own-code-no-staff-codes'] = 'staff_pad'; }],
    [132, 'AA', 'an unpaired till with a service open is drawn on the pairing pad, outside the lock (revision 21)', [15], function (F) { F.drawnElsewhere.lockScreen['open-unpaired'] = 'pairing_pad'; }],
    [133, 'AA', 'the pad answers a code the sources do not hold (revision 21)', [15], function (F) { F.drawnElsewhere.lockAttempt['extra-code'] = 'till'; }],
    /* Revision 16 (round 16 critique, M2): each row redraws a glyph through its <use> or repaints it, and leaves data-i alone. */
    [134, 'AB', 'Home’s compare arrow is redrawn pointing up, its label unchanged', [1], null, function (R) { setGlyph(one(R.home, '[data-fx="home.compare"] .ms'), 'arrow_upward'); }],
    [135, 'AB', 'Arabic Home’s basket change is redrawn with an up arrow, its label unchanged', [1], null, function (R) { setGlyph(one(R['home-ar'], '[data-fx="home.basket_delta"] .ms'), 'arrow_upward'); }],
    [136, 'AB', 'Orders redraws #1208, a card sale, with the cash glyph, its label unchanged', [13], null, function (R) { var row = need([].filter.call(R.orders.querySelectorAll('[data-row="order"]'), function (el) { return txt(el.querySelector('[data-k="title"]')) === '#1208 · Table 2'; })[0], '#1208'); setGlyph(one(row, '.sq [data-i]'), 'payments'); }],
    [137, 'AB', 'Orders’ #1208 leading glyph is redrawn as check_circle, its label unchanged (revision 23: moved from Floor’s T4)', [13], null, function (R) { setGlyph(one(orderRow(R.orders, '#1208'), '.sq [data-i]'), 'check_circle'); }],
    [138, 'AB', 'Salma’s VIP star keeps its label and draws nothing', [13], null, function (R) { [].forEach.call(R.customers.querySelectorAll('[data-row="customer"]'), function (r) { if (/^Salma/.test(txt(r.querySelector('[data-k="name"]')))) one(r, '[data-i="star"] use').remove(); }); }],
    [139, 'AB', 'Tajine poulet citron’s options mark is redrawn as a star, its label unchanged', [13], null, function (R) { [].forEach.call(R.till.querySelectorAll('[data-tile]'), function (t) { if (txt(t.querySelector('[data-k="name"]')) === 'Tajine poulet citron') setGlyph(one(t, '[data-i="tune"]'), 'star'); }); }],
    [140, 'AB', 'Orders’ status-bar battery is redrawn as a search glyph, its label unchanged', [13], null, function (R) { setGlyph(one(R.orders, '.sb [data-i="battery_5_bar"]'), 'search'); }],
    [141, 'AB', 'Home’s compare arrow is painted accent instead of danger, as the critic’s sweep did', [1], null, function (R) { var a = one(R.home, '[data-fx="home.compare"] .ms'); a.classList.remove('dang'); a.classList.add('acc'); }],
    [142, 'AB', 'the SE Home’s orders arrow, up and good, is painted danger', [1], null, function (R) { one(R['home-se'], '[data-fx="home.orders_delta"] .ms').classList.add('dang'); }],
    /* Revision 17 (round 17 critique, M4): the critic's cases, each on the drawing itself; no row touches a label or an href. */
    [143, 'AC', 'the sprite’s arrow_upward and arrow_downward path data are swapped, so every Home arrow points the wrong way', [1, 13], null, function () { var a = spritePath('arrow_upward'), b = spritePath('arrow_downward'), d = a.getAttribute('d'); a.setAttribute('d', b.getAttribute('d')); b.setAttribute('d', d); }],
    [144, 'AC', 'the sprite’s check_circle and receipt_long contents are swapped', [13], null, function () { var a = sym('check_circle'), b = sym('receipt_long'), h = a.innerHTML; a.innerHTML = b.innerHTML; b.innerHTML = h; }],
    [145, 'AC', 'the sprite’s star path is emptied', [13], null, function () { spritePath('star').setAttribute('d', ''); }],
    [146, 'AC', 'Home’s compare arrow is turned 180 degrees', [13], null, function (R) { one(R.home, '[data-fx="home.compare"] .ms').style.transform = 'rotate(180deg)'; }],
    [147, 'AC', 'Arabic Home’s compare arrow is flipped vertically, scaleY(-1)', [13], null, function (R) { one(R['home-ar'], '[data-fx="home.compare"] .ms').style.transform = 'scaleY(-1)'; }],
    [148, 'AC', 'Home’s compare arrow’s use gets fill="#0B6E4F" as an attribute', [1, 13], null, function (R) { one(R.home, '[data-fx="home.compare"] .ms use').setAttribute('fill', '#0B6E4F'); }],
    [149, 'AC', 'Home’s compare arrow’s use gets fill:#0B6E4F as a style', [1, 13], null, function (R) { one(R.home, '[data-fx="home.compare"] .ms use').setAttribute('style', 'fill:#0B6E4F'); }],
    [150, 'AC', 'Home’s compare arrow is visibility:hidden', [13], null, function (R) { one(R.home, '[data-fx="home.compare"] .ms').style.visibility = 'hidden'; }],
    [151, 'AC', 'the SE Home’s orders arrow is opacity:0', [13], null, function (R) { one(R['home-se'], '[data-fx="home.orders_delta"] .ms').style.opacity = '0'; }],
    [152, 'AC', 'Orders’ #1208 leading icon is scaled to 0 (revision 23: moved from Floor’s T4)', [13], null, function (R) { one(orderRow(R.orders, '#1208'), '.sq [data-i]').style.transform = 'scale(0)'; }],
    [153, 'AC', 'Home’s compare change keeps its dang class and is painted accent inline', [1], null, function (R) { one(R.home, '[data-fx="home.delta"]').style.color = 'var(--acci)'; }],
    [154, 'AC', 'the sprite’s search path gets a fill attribute of its own', [13], null, function () { spritePath('search').setAttribute('fill', '#0B6E4F'); }],
    [155, 'AC', 'Home’s selected capsule item, an ancestor of its icon, is opacity:0', [13], null, function (R) { one(R.home, '.capsule .it.on').style.opacity = '0'; }],
    /* Revision 18 (round 18 critique, M1): one row per further way to hide or blank an icon. */
    [156, 'AD', 'Home’s compare arrow’s svg is display:none', [13], null, function (R) { one(R.home, '[data-fx="home.compare"] .ms svg').style.display = 'none'; }],
    [157, 'AD', 'Home’s compare arrow is clipped away, clip-path: inset(50%)', [13], null, function (R) { one(R.home, '[data-fx="home.compare"] .ms').style.clipPath = 'inset(50%)'; }],
    [158, 'AD', 'Orders’ #1208 leading icon is masked out with a transparent mask (revision 23: moved from Floor’s T4)', [13], null, function (R) { var e = one(orderRow(R.orders, '#1208'), '.sq [data-i]'); e.style.webkitMaskImage = 'linear-gradient(transparent, transparent)'; e.style.maskImage = 'linear-gradient(transparent, transparent)'; }],
    [159, 'AD', 'the SE Home’s orders arrow is filtered to nothing, filter: opacity(0)', [13], null, function (R) { one(R['home-se'], '[data-fx="home.orders_delta"] .ms').style.filter = 'opacity(0)'; }],
    [160, 'AD', 'a stylesheet rule gives the sprite’s star path fill-opacity 0', [13], null, function () { spriteRule('#i-star path{fill-opacity:0}'); }],
    [161, 'AD', 'a stylesheet rule fills the sprite’s receipt_long path transparent', [13], null, function () { spriteRule('#i-receipt_long path{fill:transparent}'); }],
    [162, 'AD', 'Home’s bell is painted the colour of the surface it sits on', [13], null, function (R) { one(R.home, '[data-i="notifications"]').style.color = 'var(--bg)'; }],
    [163, 'AD', 'Orders’ #1208 leading icon is set at font-size 0 (revision 23: moved from Floor’s T4)', [13], null, function (R) { one(orderRow(R.orders, '#1208'), '.sq [data-i]').style.fontSize = '0'; }],
    [164, 'AD', 'Home’s venue chevron is moved 600 px to the side, out of the frame', [13], null, function (R) { var e = one(R.home, '[data-fx="venue"] + .ms, .row [data-i="expand_more"]'); e.style.position = 'relative'; e.style.left = '-600px'; }],
    [165, 'AD', 'a plain panel is laid over Orders’ #1208 leading icon (revision 23: moved from Floor’s T4)', [13], null, function (R) { var ic = one(orderRow(R.orders, '#1208'), '.sq [data-i]'), sq = ic.parentNode, d = document.createElement('div'); if (getComputedStyle(sq).position === 'static') sq.style.position = 'relative'; d.style.cssText = 'position:absolute;left:0;top:0;right:0;bottom:0;background:var(--bg);z-index:5'; sq.appendChild(d); }],
    [166, 'AD', 'Orders’ search icon is drawn as an outline only, fill none and a stroke', [13], null, function (R) { one(R.orders, '[data-i="search"] use').setAttribute('style', 'fill:none;stroke:currentColor;stroke-width:8'); }],
    /* Revision 19 (round 19 critique, M5): the critic's cases A to G and the text fill, each on Home's compare control. */
    [167, 'AE', 'A · Home’s compare arrow’s use is moved out of its box, x="60"', [13], null, function (R) { one(R.home, '[data-fx="home.compare"] .ms use').setAttribute('x', '60'); }],
    [168, 'AE', 'B · Home’s compare arrow’s use is sized 0 by 0', [13], null, function (R) { var u = one(R.home, '[data-fx="home.compare"] .ms use'); u.setAttribute('width', '0'); u.setAttribute('height', '0'); }],
    [169, 'AE', 'C · Home’s compare arrow’s svg gets viewBox="0 0 1 1"', [13], null, function (R) { one(R.home, '[data-fx="home.compare"] .ms svg').setAttribute('viewBox', '0 0 1 1'); }],
    [170, 'AE', 'D · Home’s compare arrow’s use is stroked 2000 wide in its own colour', [13], null, function (R) { var u = one(R.home, '[data-fx="home.compare"] .ms use'); u.style.stroke = 'currentColor'; u.style.strokeWidth = '2000'; }],
    [171, 'AE', 'E · an ancestor’s ::after, absolute, inset −4 px, paper background, is laid over Home’s compare arrow', [13], null, function (R) { var a = one(R.home, '[data-fx="home.compare"]'); a.classList.add('kiwi-mut-e'); var st = document.createElement('style'); st.textContent = '.kiwi-mut-e::after{content:"";position:absolute;inset:-4px;background:#F7F5F0}'; R.home.appendChild(st); }],
    [172, 'AE', 'F · Home’s compare arrow gets box-shadow: inset 0 0 0 200px currentColor', [13], null, function (R) { one(R.home, '[data-fx="home.compare"] .ms').style.boxShadow = 'inset 0 0 0 200px currentColor'; }],
    [173, 'AE', 'G · Home’s compare arrow gets a background image in its own colour', [13], null, function (R) { one(R.home, '[data-fx="home.compare"] .ms').style.backgroundImage = 'linear-gradient(currentColor, currentColor)'; }],
    [174, 'AE', 'Home’s compare change text is filled transparent, -webkit-text-fill-color', [1], null, function (R) { one(R.home, '[data-fx="home.delta"]').style.webkitTextFillColor = 'transparent'; }],
    [175, 'AE', 'G on an ancestor · Home’s compare control gets a background image in the arrow’s colour', [13], null, function (R) { one(R.home, '[data-fx="home.compare"]').style.backgroundImage = 'linear-gradient(var(--dang), var(--dang))'; }],
    [176, 'AE', 'Home’s compare control is cut away with the legacy clip property', [13], null, function (R) { var a = one(R.home, '[data-fx="home.compare"]'); a.style.position = 'absolute'; a.style.clip = 'rect(0px, 0px, 0px, 0px)'; }],
    [177, 'AE', 'Home’s compare arrow is covered by its own outline, drawn inward', [13], null, function (R) { var e = one(R.home, '[data-fx="home.compare"] .ms'); e.style.outline = '12px solid var(--bg)'; e.style.outlineOffset = '-12px'; }],
    /* Revision 20 (round 20 critique, M3): the two classes the check now reads; the others are listed as not read. */
    [178, 'AF', 'an element inside Home’s compare arrow, absolute, inset −2 px, paper background, covers it', [13], null, function (R) { var e = one(R.home, '[data-fx="home.compare"] .ms'), b = document.createElement('b'); e.style.position = 'relative'; b.style.cssText = 'position:absolute;inset:-2px;background:#F7F5F0'; e.appendChild(b); }],
    [179, 'AF', 'an ancestor’s ::after is moved over Home’s compare arrow by a margin, not by left', [13], null, function (R) { var a = one(R.home, '[data-fx="home.compare"]'); a.classList.add('kiwi-mut-m'); var st = document.createElement('style'); st.textContent = '.kiwi-mut-m::after{content:"";position:absolute;left:3000px;top:0;width:24px;height:44px;margin-left:-3002px;background:#F7F5F0}'; R.home.appendChild(st); }],
    /* Revision 21 (round 21 critique, F1): the critic's three cases, each green before revision 21. */
    [180, 'AG', 'A · Home’s compare arrow is sent behind (z-index −1) its control, which paints a background', [13], null, function (R) { var a = one(R.home, '[data-fx="home.compare"]'), e = one(a, '.ms'); a.style.background = 'var(--bg)'; e.style.position = 'relative'; e.style.zIndex = '-1'; }],
    [181, 'AG', 'B · the arrow’s own ::before and ::after, each under half its width, cover it together, leaving a gap at its centre', [13], null, function (R) { one(R.home, '[data-fx="home.compare"] .ms').classList.add('kiwi-mut-b'); var st = document.createElement('style'); st.textContent = '.kiwi-mut-b{position:relative}.kiwi-mut-b::before,.kiwi-mut-b::after{content:"";position:absolute;top:0;width:7.7px;height:16px;background:var(--bg)}.kiwi-mut-b::before{left:0}.kiwi-mut-b::after{left:8.3px}'; R.home.appendChild(st); }],
    [182, 'AG', 'C · will-change: transform makes the arrow the containing block of its own ::after, which covers it', [13], null, function (R) { one(R.home, '[data-fx="home.compare"] .ms').classList.add('kiwi-mut-c'); var st = document.createElement('style'); st.textContent = '.kiwi-mut-c{will-change:transform}.kiwi-mut-c::after{content:"";position:absolute;left:0;top:0;width:16px;height:16px;background:var(--bg)}'; R.home.appendChild(st); }],
    [183, 'AG', 'C · contain: layout does the same', [13], null, function (R) { one(R.home, '[data-fx="home.compare"] .ms').classList.add('kiwi-mut-d'); var st = document.createElement('style'); st.textContent = '.kiwi-mut-d{contain:layout}.kiwi-mut-d::after{content:"";position:absolute;left:0;top:0;width:16px;height:16px;background:var(--bg)}'; R.home.appendChild(st); }],
    [184, 'AH', 'Floor’s T7 is drawn 70.91 px (60 cm) left of where the plan puts it', [17], null, null], /* retired in revision 23 */
    [185, 'AH', 'Floor’s T5, a round six-seater in the plan, is drawn with corners', [17], null, null], /* retired in revision 23 */
    [186, 'AH', 'Ticket 42 of T22 moves to Ready in the fixture; the frame still tags T22 Late', [6], null, null], /* retired in revision 23 */
    [187, 'AH', 'The kitchen is drawn on the terrace, at the terrace’s top edge', [17], null, null], /* retired in revision 23 */
    [188, 'AH', 'Floor’s T9 loses its Bill tag', [6], null, null], /* retired in revision 23 */
    /* Revision 23 (AI): the round 23 critique's M1 and P2, kept features that a frame now draws. */
    [189, 'AI', 'The order-status action is confirmed in the queue; the badge still draws 2', [16], function (F) { F.aiActions[1].status = 'approved'; }, null],
    [190, 'AI', 'The Action Center badge draws 3', [16], null, function (R) { one(R.ai, '[data-fx="ai.actions"]').textContent = '3'; }],
    [191, 'AI', 'The composer’s mic is redrawn as send, its label unchanged', [13], null, function (R) { setGlyph(one(R.ai, '[data-i="mic"]'), 'send'); }],
    [192, 'AI', 'Salma is no longer VIP in the fixture; the segment still draws VIP 1 (and her star)', [9], function (F) { F.customers.forEach(function (c) { if (/^Salma/.test(c.name)) c.vip = false; }); }, null],
    [193, 'P', 'Kiwi AI loses the mic (its icon button removed)', [19], null, function (R) { one(R.ai, '[data-i="mic"]').parentNode.remove(); }],
    [194, 'P', 'Kiwi AI loses the Action Center (the capsule removed, badge and all)', [16, 19], null, function (R) { one(R.ai, '[data-i="pending_actions"]').parentNode.remove(); }],
    [195, 'P', 'Kiwi AI loses Calculator', [19], null, function (R) { one(R.ai, '[data-i="dialpad"]').parentNode.remove(); }],
    [196, 'P', 'Kiwi AI loses Attach', [19], null, function (R) { one(R.ai, '[data-i="upload"]').parentNode.remove(); }],
    [197, 'G', 'The daily goal is 25,000 in the fixture; Home still draws 82% of 23,500', [18], function (F) { F.goal = 25000; }, null],
    [198, 'G', 'The 6.9 Home fills the goal mark to 100%', [18], null, function (R) { one(R.home, '[data-fx="home.goal_fill"]').style.width = '100%'; }],
    [199, 'G', 'The SE Home loses its goal line', [18], null, function (R) { one(R['home-se'], '[data-fx="home.goal"]').parentNode.remove(); }],
    [200, 'G', 'The AR Home draws "82 %" with an ordinary space', [18], null, function (R) { one(R['home-ar'], '[data-fx="home.goal"] bdi').textContent = '82 %'; }],
    [201, 'GP', 'The 6.9 goal fill is scaled to a tenth (transform: scaleX(0.1)), its inline width unchanged (round 25 critic)', [18], null, function (R) { one(R.home, '[data-fx="home.goal_fill"]').style.transform = 'scaleX(0.1)'; }],
    [202, 'GP', 'The 6.9 goal fill has max-width: 0', [18], null, function (R) { one(R.home, '[data-fx="home.goal_fill"]').style.maxWidth = '0'; }],
    [203, 'GP', 'The SE goal mark is display: none', [18], null, function (R) { one(R['home-se'], '[data-goal-track]').style.display = 'none'; }],
    [204, 'GP', 'The 6.9 goal track is 10 px wide', [18], null, function (R) { one(R.home, '[data-goal-track]').style.width = '10px'; }],
    [205, 'GP', 'The 6.9 goal fill is painted --k-line, the track’s colour', [18], null, function (R) { one(R.home, '[data-fx="home.goal_fill"]').style.background = 'var(--line)'; }],
    [206, 'GP', 'An injected stylesheet sets .gf{width:100%!important}', [18], null, function (R) { spriteRule('.gf{width:100%!important}'); }],
    [207, 'GP', 'The AR goal track is direction: ltr, so it fills from the left', [18], null, function (R) { one(R['home-ar'], '[data-goal-track]').style.direction = 'ltr'; }],
    [208, 'GP', 'The 6.9 goal line moves to top 236, onto the compare control', [18], null, function (R) { one(R.home, '[data-fx="home.goal"]').parentNode.style.top = '236px'; }],
    [209, 'TR', 'Café Atlas is a shop in the fixture; Kiwi AI still asks about dishes (revision 25, M1)', [20], function (F) { F.trade = 'boutique'; }, null],
    [210, 'TR', 'The shop frame’s row 1 asks the restaurant’s "Which dish should I drop?"', [20], null, function (R) { R['ai-shop'].querySelectorAll('[data-sg]')[0].textContent = 'Which dish should I drop?'; }],
    [211, 'TR', 'The shop frame loses row 6, its operational question', [20], null, function (R) { var r6 = R['ai-shop'].querySelectorAll('[data-sg]')[5]; r6.parentNode.parentNode.remove(); }],
    [212, 'TR', 'The shop’s costs are set up in the fixture; the frame still shows the new-store rows', [20], function (F) { F.aiShop.costsSet = true; }, null],
    [213, 'TR', 'The shop has 3 sales today in the fixture; the frame still has no Today card', [20], function (F) { F.aiShop.salesToday = 3; }, null],
    [214, 'TR', 'Café Atlas’s row 3 says "average check", the shipped restaurant wording, which revision 25 replaces with the tile’s name', [20], null, function (R) { R.ai.querySelectorAll('[data-sg]')[2].textContent = 'Why is my average check dropping?'; }],
    [215, 'L', 'Home’s Kiwi AI capsule loses its label (revision 25, P13)', [19], null, function (R) { one(R.home, '[data-lbl="nav.ai"]').remove(); }],
    [216, 'L', 'Kiwi AI’s Actions label is emptied', [19], null, function (R) { one(R.ai, '[data-lbl="ai.actions.button"]').textContent = ''; }],
    [217, 'L', 'The shop frame’s Calculator loses its label', [19], null, function (R) { one(R['ai-shop'], '[data-lbl="ai.calculator"]').remove(); }],
    [218, 'O', 'The online order is accepted in the fixture; the Takeaway badge still draws 1 (revision 25, M2)', [16], function (F) { F.onlineOrders[0].status = 'accepted'; }, null],
    [219, 'O', 'The Takeaway badge draws 2', [16], null, function (R) { one(R.till, '[data-fx="rail.takeaway"]').textContent = '2'; }],
  ];
  /* A rule placed inside the sprite, so the runner's sprite restore removes it with the row. */
  function spriteRule(css) { var st = document.createElementNS('http://www.w3.org/2000/svg', 'style'); st.textContent = css; document.getElementById('kiwi-sprite').appendChild(st); }
  function sym(name) { return need(document.getElementById('i-' + name), 'symbol ' + name); }
  function spritePath(name) { return need(sym(name).querySelector('path'), 'path of ' + name); }
  /* Set the leading icon of the Orders row with this title. */
  function orderIcon(R, title, icon) { var row = need([].filter.call(R.orders.querySelectorAll('[data-row="order"]'), function (el) { return txt(el.querySelector('[data-k="title"]')) === title; })[0], title); var ic = one(row, '.sq [data-i]'); ic.setAttribute('data-i', icon); setGlyph(ic, icon); }
  /* Revision 16 (M2): redraw an icon by pointing its <use> at another symbol, leaving its label as it was. */
  function setGlyph(el, name) { one(el, 'use').setAttribute('href', '#i-' + name); }
  /* Swap two drawn elements' positions, found by their number or name. */
  function swapPos(root, sel, a, b) {
    var find = function (v) { return need([].filter.call(root.querySelectorAll(sel), function (el) { return txt(el.querySelector('[data-k="num"],[data-k="name"]')) === v; })[0], v); };
    var x = find(a), y = find(b), s = x.getAttribute('style'); x.setAttribute('style', y.getAttribute('style')); y.setAttribute('style', s);
  }
  /* Move a series point in source units: the last point, or the point at source x. */
  function lastPt(root, series, x, y) { var p = one(root, 'path[data-series="' + series + '"]'), d = p.getAttribute('d'); p.setAttribute('d', d.replace(/([-\d.]+),([-\d.]+)\s*$/, function (m, a) { return a + ',' + y; })); }
  function movePt(root, series, x, y) { var p = one(root, 'path[data-series="' + series + '"]'), d = p.getAttribute('d'), re = new RegExp('(L' + x.replace('.', '\\.') + '),[-\\d.]+'); need(re.test(d), series + ' point at ' + x); p.setAttribute('d', d.replace(re, '$1,' + y)); }
  function billLine(R, name, f) { var hit = [].filter.call(R.till.querySelectorAll('[data-line]'), function (el) { return txt(el.querySelector('[data-k="name"]')) === name; })[0]; f(need(hit, 'bill line ' + name)); }
  function orderRow(root, prefix) { return need([].filter.call(root.querySelectorAll('[data-row="order"]'), function (r) { return txt(r.querySelector('[data-k="title"]')).indexOf(prefix) === 0; })[0], 'row ' + prefix); }
  /* Revision 17 (M4): some rows redraw the sprite itself, which every frame shares; it is restored after each row. */
  function withSprite(fn) { var sp = document.getElementById('kiwi-sprite'), keep = sp.innerHTML; try { return fn(); } finally { sp.innerHTML = keep; } }
  /* Revision 23: rows that mutated the floor's frame, or fixture data only the floor drew, are retired with it (§18.4). Their
     numbers are kept, so every other row and the spec's table keep theirs; they are listed, not run. */
  var RETIRED = [4, 15, 19, 20, 21, 33, 34, 92, 95, 107, 184, 185, 186, 187, 188];
  function runMutations() {
    return MUT.filter(function (m) { return RETIRED.indexOf(m[0]) < 0; }).map(function (m) {
      return withSprite(function () {
        var F = copy(FX0), R = frameSet();
        try { if (m[4]) m[4](F); if (m[5]) m[5](R); } catch (e) { return { m: m, ok: false, why: 'could not apply: ' + e.message }; }
        var res = runChecks(F, R, m[3]), red = m[3].filter(function (n) { return !res[n - 1].ok; });
        return { m: m, ok: red.length === m[3].length, why: red.length === m[3].length ? '' : 'check ' + m[3].filter(function (n) { return res[n - 1].ok; }).join(' and ') + ' stayed green' };
      });
    });
  }

  /* ---------- put the frames on the page ---------- */
  var slots = document.querySelectorAll('[data-mock]');
  for (var i = 0; i < slots.length; i++) {
    var slot = slots[i], node = frame(slot.getAttribute('data-mock'));
    node.classList.add(slot.getAttribute('data-theme') === 'dark' ? 'dark' : 'light');
    node.setAttribute('aria-hidden', 'true');
    slot.appendChild(node);
    slot.setAttribute('role', 'img');
    slot.setAttribute('aria-label', 'After, ' + slot.getAttribute('data-theme') + ' theme: ' + slot.closest('section').querySelector('h2').textContent);
  }

  /* ---------- before images: say what is missing instead of a broken image ---------- */
  [].forEach.call(document.querySelectorAll('.before img'), function (img) {
    function missing() { var d = document.createElement('div'); d.className = 'missing ' + img.className; d.innerHTML = '<b>Capture not loaded</b><span>' + esc(img.getAttribute('src')) + '</span><span>Serve the folder that holds this page (for example <code>python3 -m http.server</code> from the repository root) and open it over http, so the captures beside it load.</span>'; img.replaceWith(d); }
    if (img.complete && img.naturalWidth === 0) missing(); else img.addEventListener('error', missing);
  });

  /* ---------- report ---------- */
  function box(id, ok, head, items) {
    var b = document.getElementById(id); b.className = b.className.replace(/ ?(pass|fail)/g, '') + (ok === null ? '' : ok ? ' pass' : ' fail');
    b.innerHTML = '<b>' + head + '</b><ol>' + items.join('') + '</ol>';
  }
  var resAll = runChecks(copy(FX0), frameSet()), res = resAll.filter(function (r) { return !r.retired; }), pass = res.filter(function (r) { return r.ok; }).length;
  box('checks', pass === res.length, 'Fixture checks: ' + pass + ' of ' + res.length + ' pass; check 6 is retired (revision 23: the floor is kept as shipped).</b> Each compares the text a frame draws with a value derived from the fixture’s sources (spec §18.0). A reference that does not resolve fails its check.<b>',
    res.map(function (r) { return '<li>' + (r.ok ? 'Pass' : 'Fail') + ' · ' + esc(r.name) + (r.ok ? '' : ': ' + esc(r.why)) + '</li>'; }));
  var mut = runMutations(), caught = mut.filter(function (x) { return x.ok; }).length;
  box('mutations', caught === mut.length, 'Mutation self-test: ' + caught + ' of ' + mut.length + ' mutations turn their check red; rows ' + RETIRED.join(', ') + ' are retired (revision 23: the floor is kept as shipped).</b> Each row of spec §18.0’s table is applied to a copy of the fixture or of the frames; R marks the five that passed revision 5; S marks the seventeen added in revision 7 for what revision 6 drew but did not check; T marks the seventeen added in revision 8; U marks the twenty-one added in revision 9; V marks the twenty added in revision 10, including the round 10 critic’s mutations for M1, M3, M5, M6 and P1; W marks the ten added in revision 11 (M1, M4, M5, P2, P3, P4, P11); X marks the four added in revision 12 (M3, M4, P8), of which revision 13 rewrote 111 to 113 to derive from sources; Y marks the four added in revision 13 (B1, P3, P4); Z marks the seven added in revision 14 (M1, P3, P4), and revision 14 rewrote 101 with the current rows; AA marks the nine added in revision 15 (M1, P9); AB marks the nine added in revision 16 (M2), which redraw a glyph through its <code>use</code> or repaint it, and never touch its label; AC marks the thirteen added in revision 17 (M4), which redraw the sprite itself, transform, hide or repaint an icon, or repaint a change’s text, and never touch a label or a reference; AD marks the eleven added in revision 18 (M1), one per further way to hide or blank an icon (display, clip-path, mask, filter, the sprite path’s own fill-opacity and fill, a colour equal to the surface, a zero size, a position outside the frame, a covering element, an outline-only drawing); AE marks the eleven added in revision 19 (M5): the round 19 critic’s cases A to G (a <code>use</code> moved or sized to nothing, a viewBox on the <code>svg</code>, a stroke, an ancestor’s painted <code>::after</code>, an inset shadow and a background image on the icon), a background image on an ancestor, the legacy clip, an outline drawn inward, and a change’s text filled transparent; AF marks the two added in revision 20 (M3): an element inside the icon covering it, and an ancestor’s painted <code>::after</code> moved over it by a margin; AG marks the four added in revision 21 (F1): the icon sent behind a background by a negative z-index, its own two pseudo-elements covering it together around a gap at its centre, and its own <code>::after</code> placed over it once <code>will-change: transform</code> or <code>contain: layout</code> makes it the containing block. Revision 21 also rewrote the store-lock rows 106, 113, 115, 116, 121 to 123 and 129 to 133 for the lock <code>main</code> ships (F2); AH marks the five revision 22 added for its floor; they are retired with rows 4, 15, 19 to 21, 33, 34, 92 and 107 in revision 23, when the owner kept the floor as shipped, and rows 48, 137, 152, 158, 163 and 165 moved from Floor’s T4 to Orders’ #1208 leading icon; AI marks the four revision 23 added for the round 23 critique (M1, P2): the Action Center’s badge, from its queue and on the frame, the composer’s mic, and the VIP segment’s count. P and G mark the eight revision 24 added: the mic, the Action Center, Calculator and Attach removed, and the daily goal line; GP, TR, L and O mark the nineteen revision 25 added: the goal mark hidden, shrunk or repainted the eight ways the round 25 critic found (GP), the trade’s questions and the shop frame (TR), a label removed or emptied (L), and the Takeaway badge (O). Row 95 is retired in revision 25: rows 1 to 3 no longer name a weekday. Each row runs only the checks it targets.<b>',
    mut.map(function (x) { return '<li>' + (x.ok ? 'Caught' : 'Missed') + ' · ' + x.m[0] + (x.m[1] ? ' (' + x.m[1] + ')' : '') + ' · ' + esc(x.m[2]) + ' → check ' + x.m[3].join(' and ') + (x.ok ? '' : ': ' + esc(x.why)) + '</li>'; }));

  /* ---------- kit self-tests that need layout: icons render, segments hit 44 ---------- */
  function kitTests() {
    var items = [], ok = true;
    if (!window.innerWidth || !window.innerHeight) { var kb = document.getElementById('kit'); kb.innerHTML = '<b>Kit self-tests not run:</b> this window has no viewport (a hidden pane or a zero-size frame), so nothing can be hit-tested. Open the page in a visible window.'; return; }
    var svgs = document.querySelectorAll('.frame .ms svg'), drawn = 0, bad = [];
    [].forEach.call(svgs, function (svg) {
      var u = svg.querySelector('use'), a = svg.getBoundingClientRect(), b = u ? u.getBoundingClientRect() : null;
      var w = b ? Math.min(a.right, b.right) - Math.max(a.left, b.left) : 0, h = b ? Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) : 0;
      if (w > 0 && h > 0) drawn++; else bad.push(svg.parentNode.getAttribute('data-i'));
    });
    if (drawn !== svgs.length || !svgs.length) ok = false;
    items.push('<li>' + (drawn === svgs.length ? 'Pass' : 'Fail') + ' · Icons: ' + drawn + ' of ' + svgs.length + ' render with a visible area inside their box' + (bad.length ? ' (not: ' + esc(bad.filter(function (v, i, s) { return s.indexOf(v) === i; }).join(', ')) + ')' : '') + '. Every symbol is a vendored file from <code>assets/icons/material/</code>; no icon font is loaded.</li>');
    [].forEach.call(document.querySelectorAll('.kitdemo .kseg'), function (orig) {
      /* Hit testing only works inside the viewport, so the test runs on an exact
         copy pinned at the top-left corner (opacity does not change hit testing),
         then removes it; the page does not scroll. */
      var holder = document.createElement('div'); holder.style.cssText = 'position:fixed;left:8px;top:8px;z-index:2147483647;opacity:.01';
      var seg = orig.cloneNode(true); holder.appendChild(seg); document.body.appendChild(holder);
      var label = seg.getAttribute('data-label'), worst = Infinity, miss = 0, n = 0;
      [].forEach.call(seg.querySelectorAll('button'), function (btn) {
        var r = btn.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2;
        worst = Math.min(worst, r.height);
        for (var dx = -21; dx <= 21; dx += 6) for (var dy = -21; dy <= 21; dy += 6) {
          n++; var hit = document.elementsFromPoint(cx + dx, cy + dy)[0];
          if (!hit || hit.closest('button') !== btn) miss++;
        }
      });
      holder.remove();
      if (miss || worst < 44) ok = false;
      items.push('<li>' + (!miss && worst >= 44 ? 'Pass' : 'Fail') + ' · ' + esc(label) + ' segmented: hit height ' + Math.round(worst) + ' px; ' + (n - miss) + ' of ' + n + ' points on a 44 × 44 grid around each segment resolve to that segment (<code>elementsFromPoint</code>).</li>');
    });
    /* The face the frames are drawn in is the face §6.6 was measured in: Inter Tight from the file beside this page.
       A fallback face would pass every check above and still draw different widths, so this is measured, not assumed. */
    var probeT = document.createElement('span');
    probeT.style.cssText = 'position:fixed;left:0;top:0;white-space:pre;font:600 17px "Inter Tight",serif;letter-spacing:.01em;font-variant-numeric:tabular-nums;visibility:hidden';
    probeT.textContent = 'Send 2 to kitchen'; document.body.appendChild(probeT);
    var fw = probeT.getBoundingClientRect().width; probeT.remove();
    var loaded = document.fonts && document.fonts.check ? document.fonts.check('600 17px "Inter Tight"') : false;
    var faceOk = loaded && Math.abs(fw - 136.1) <= 0.3;
    if (!faceOk) ok = false;
    var fn = document.getElementById('face-note'); if (fn) fn.textContent = faceOk ? 'Face check: Inter Tight is loaded here and measures the §6.6 width.' : 'Face check failed: this browser did not draw the frames in Inter Tight.';
    items.push('<li>' + (faceOk ? 'Pass' : 'Fail') + ' · Face: <code>"Inter Tight"</code> ' + (loaded ? 'is loaded' : 'is not loaded') + '; "Send 2 to kitchen" at Body strong measures ' + fw.toFixed(1) + ' px here against 136.1 in §6.6 (label-fit-test logs the same face and width).</li>');
    /* Revision 15 (P13): the faces this page declares are §6.1's block, descriptor for descriptor. The spec's block is copied
       here as data; every @font-face of the page except the revision 13 negative control must match one entry and every entry
       one face, and each file's size must be the size §6.1 measured. The negative control is revision 14's Inter Tight face,
       which had no unicode-range: the same comparison must reject it. */
    var LATR = 'U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD', LEXR = 'U+0100-02BA,U+02BD-02C5,U+02C7-02CC,U+02CE-02D7,U+02DD-02FF,U+0304,U+0308,U+0329,U+1D00-1DBF,U+1E00-1E9F,U+1EF2-1EFF,U+2020,U+20A0-20AB,U+20AD-20C0,U+2113,U+2C60-2C7F,U+A720-A7FF', ARR = 'U+0600-06FF,U+0750-077F,U+08A0-08FF,U+FB50-FDFF,U+FE70-FEFF';
    var SPEC_FACES = [
      { family: 'Inter Tight', weight: '100 900', style: 'normal', display: 'swap', range: LATR, src: 'url', bytes: 44872 },
      { family: 'Inter Tight', weight: '100 900', style: 'normal', display: 'swap', range: LEXR, src: 'url', bytes: 89800 },
      { family: 'Kiwi Arabic', weight: '400', style: 'normal', display: 'swap', size: '108%', range: ARR, src: 'url', bytes: 42848 },
      { family: 'Kiwi Arabic', weight: '500', style: 'normal', display: 'swap', size: '108%', range: ARR, src: 'url', bytes: 45296 },
      { family: 'Kiwi Arabic', weight: '600', style: 'normal', display: 'swap', size: '108%', range: ARR, src: 'url', bytes: 45688 },
      { family: 'Kiwi Arabic', weight: '700', style: 'normal', display: 'swap', size: '108%', range: ARR, src: 'url', bytes: 44280 },
      { family: 'Inter Tight Fallback', size: '97%', asc: '99.9%', desc: '24.9%', gap: '0%', range: LATR + ',' + LEXR, src: 'local(Arial)' }
    ];
    var ranges = function (t) { var out = []; String(t || 'U+0-10FFFF').split(',').forEach(function (p) { p = p.trim().replace(/^U\+/i, ''); if (!p) return; var ab = p.split('-'); out.push([parseInt(ab[0], 16), parseInt(ab[1] || ab[0], 16)]); }); out.sort(function (x, y) { return x[0] - y[0]; }); var m = []; out.forEach(function (r) { var l = m[m.length - 1]; if (l && r[0] <= l[1] + 1) l[1] = Math.max(l[1], r[1]); else m.push([r[0], r[1]]); }); return m.map(function (r) { return r[0].toString(16) + '-' + r[1].toString(16); }).join(','); };
    var pageFaces = [];
    [].forEach.call(document.styleSheets, function (sh) { var rules; try { rules = sh.cssRules; } catch (e) { return; } [].forEach.call(rules, function (r) { if (!(r instanceof CSSFontFaceRule)) return; var g = function (p) { return r.style.getPropertyValue(p).trim(); }, src = g('src'), u = /url\(["']?([^"')]+)/.exec(src), l = /local\(["']?([^"')]+)/.exec(src); pageFaces.push({ family: g('font-family').replace(/["']/g, ''), weight: g('font-weight'), style: g('font-style'), display: g('font-display'), size: g('size-adjust'), asc: g('ascent-override'), desc: g('descent-override'), gap: g('line-gap-override'), range: g('unicode-range'), src: u ? 'url' : l ? 'local(' + l[1] + ')' : src, url: u ? new URL(u[1], document.baseURI).href : '' }); }); });
    var faceDiff = function (page, spec) {
      var diffs = [], used = [];
      page = page.filter(function (f) { return f.family !== 'Kiwi R13 Fallback'; });
      spec.forEach(function (sf) {
        var hit = page.filter(function (f, i) { return used.indexOf(i) < 0 && f.family === sf.family && (f.weight || '') === (sf.weight || f.weight || '') && ranges(f.range) === ranges(sf.range); })[0];
        if (!hit) { diffs.push(sf.family + ' ' + (sf.weight || '') + ': no face here with the spec\u2019s weight and unicode-range'); return; }
        used.push(page.indexOf(hit));
        ['style', 'display', 'size', 'asc', 'desc', 'gap', 'src'].forEach(function (k) { if ((hit[k] || '') !== (sf[k] || '') && !(k === 'weight')) diffs.push(sf.family + ' ' + (sf.weight || '') + ': ' + k + ' is "' + (hit[k] || '') + '", the spec says "' + (sf[k] || '') + '"'); });
        if (sf.bytes && FACE_BYTES[hit.url] !== sf.bytes) diffs.push(sf.family + ' ' + sf.weight + ': its file is ' + FACE_BYTES[hit.url] + ' B, the spec measured ' + sf.bytes + ' B');
      });
      if (page.length !== spec.length) diffs.push('this page declares ' + page.length + ' faces, the spec ' + spec.length);
      return diffs;
    };
    var fd = faceDiff(pageFaces, SPEC_FACES);
    var r14 = pageFaces.map(function (f) { return f.family === 'Inter Tight' && ranges(f.range) === ranges(LATR) ? Object.assign({}, f, { range: '' }) : f; });
    var fdNeg = faceDiff(r14, SPEC_FACES);
    var facesOk = !fd.length && fdNeg.length > 0;
    if (!facesOk) ok = false;
    items.push('<li>' + (facesOk ? 'Pass' : 'Fail') + ' · Face declarations: ' + (fd.length ? esc(fd.join('; ')) : 'the ' + SPEC_FACES.length + ' faces of spec \u00a76.1 are declared here with the same families, weights, styles, display, ranges, size-adjust and metric overrides, and each file has the size \u00a76.1 measured') + '. Negative control: revision 14\u2019s Inter Tight face, with no unicode-range, ' + (fdNeg.length ? 'is rejected (' + esc(fdNeg[0]) + ')' : 'would pass, so the comparison proves nothing') + '.</li>');
    /* Revision 14 (B1): an Arabic word in the shipped stack must measure what Plex alone measures, an Arabic reference label
       must measure its §6.6 width, and the Arabic frames must use exactly that stack. Revision 13's stack, rebuilt with its
       unranged fallback face, is the negative control: per-character fallback gives every Arabic letter to Arial there. */
    var KS = getComputedStyle(document.documentElement).getPropertyValue('--k-font').trim();
    var arw = function (fam, w, str) { var p = document.createElement('span'); p.dir = 'rtl'; p.style.cssText = 'position:fixed;left:0;top:0;white-space:pre;visibility:hidden;letter-spacing:0;font:' + w + ' 17px ' + fam; p.style.fontVariantNumeric = 'tabular-nums'; p.textContent = str; document.body.appendChild(p); var x = p.getBoundingClientRect().width; p.remove(); return x; };
    var aStack = arw(KS, 400, 'مقعدان'), aPlex = arw('"Kiwi Arabic"', 400, 'مقعدان'), aOld = arw('"Inter Tight","Kiwi R13 Fallback","Kiwi Arabic",system-ui', 400, 'مقعدان'), aRef = arw(KS, 600, 'أرسل إلى المطبخ · 2');
    var norm = function (v) { return String(v).replace(/[\s']/g, '').replace(/"/g, ''); }, rtlF = document.querySelector('.m[dir="rtl"]');
    var sameStack = !!rtlF && norm(getComputedStyle(rtlF).fontFamily) === norm(KS);
    var arOk = sameStack && Math.abs(aStack - aPlex) <= 0.3 && Math.abs(aRef - 136.4) <= 0.3;
    if (!arOk) ok = false;
    items.push('<li>' + (arOk ? 'Pass' : 'Fail') + ' · Arabic face: the Arabic frames are set in ' + (sameStack ? 'the shipped stack' : 'a stack other than the shipped one') + ', <code>' + esc(KS) + '</code>; "مقعدان" at 400 17 px measures ' + aStack.toFixed(2) + ' px in it and ' + aPlex.toFixed(2) + ' px in Kiwi Arabic alone; <code>bill.send</code> in Arabic at Body strong measures ' + aRef.toFixed(1) + ' px against 136.4 in §6.6 (kit-in-host-test and label-fit-test assert the same).</li>');
    var negA = Math.abs(aOld - aPlex) > 1;
    items.push('<li>Pass · Arabic negative control: revision 13\u2019s stack, its fallback face without a range, sets the same word at ' + aOld.toFixed(2) + ' px, ' + (negA ? 'so the check above would catch it (the word is in Arial)' : 'the same as Plex, because this browser has no local Arial with Arabic; the bug cannot occur here') + '.</li>');
    /* Negative controls: the revision 5 markup, rebuilt here, must fail the same two tests, or the tests prove nothing. */
    var ns = 'http://www.w3.org/2000/svg', probe = document.createElement('div');
    probe.style.cssText = 'position:fixed;left:8px;top:8px;z-index:2147483647;opacity:.01';
    probe.innerHTML = '<svg viewBox="0 -960 960 960" width="24" height="24"><use href="#i-search"/></svg>'
      + '<div class="r5seg" style="display:flex;height:36px;width:200px;contain:layout paint;margin-top:20px;background:#EFECE5;border-radius:18px">'
      + '<button style="position:relative;flex:1;border:0;background:transparent">A</button><button style="position:relative;flex:1;border:0;background:transparent">B</button></div>';
    document.body.appendChild(probe);
    var st = document.createElement('style'); st.textContent = '.r5seg button::before{content:"";position:absolute;left:0;right:0;top:-4px;bottom:-4px}'; document.head.appendChild(st);
    var ps = probe.querySelector('svg'), pa = ps.getBoundingClientRect(), pb = ps.querySelector('use').getBoundingClientRect();
    var r5icon = (Math.min(pa.right, pb.right) - Math.max(pa.left, pb.left)) > 0 && (Math.min(pa.bottom, pb.bottom) - Math.max(pa.top, pb.top)) > 0;
    var rb = probe.querySelector('.r5seg button').getBoundingClientRect(), cy = rb.top + rb.height / 2, cx = rb.left + rb.width / 2, top = 0, bottom = 0;
    for (var y = cy - 22; y <= cy + 22; y += 0.5) { var e = document.elementsFromPoint(cx, y)[0]; if (e && e.closest && e.closest('.r5seg button')) { if (!top) top = y; bottom = y; } }
    var r5hit = top ? Math.round(bottom - top + 0.5) : 0;
    probe.remove(); st.remove();
    var fk = Object.keys(ICON_FILES), fm = fk.filter(function (k) { return ICON_FILES[k] === 'match'; }), fd = fk.filter(function (k) { return ICON_FILES[k] === 'differs'; }), fu = fk.filter(function (k) { return ICON_FILES[k] === 'unreadable'; });
    if (fd.length) ok = false;
    items.push('<li>' + (fd.length ? 'Fail' : fu.length || fm.length < Object.keys(ICON_HASH).length ? 'Not run' : 'Pass') + ' · Icon path table (revision 17, M4): ' + (fu.length === fk.length ? 'the vendored files cannot be read from here (open the page from the repository through a server to compare them); the table was generated from them' : fm.length + ' of ' + fk.length + ' symbols hash to the same path data as <code>assets/icons/material/</code>' + (fd.length ? '; differ: ' + esc(fd.join(', ')) : '') + (fu.length ? '; unreadable: ' + esc(fu.join(', ')) : '')) + '</li>');
    var neg = !r5icon && r5hit < 44;
    if (!neg) ok = false;
    items.push('<li>' + (neg ? 'Pass' : 'Fail') + ' · Negative controls (revision 5\u2019s markup rebuilt): an icon whose outer <code>svg</code> repeats the <code>viewBox</code> ' + (r5icon ? 'still renders, so the icon test cannot see the bug' : 'renders nothing, so the icon test would catch it') + '; a 36 px track with <code>contain: layout paint</code> and a 44 px <code>::before</code> extension hits ' + r5hit + ' px tall, so the hit test would catch it.</li>');
    /* Revision 23 (P5): an icon file that could not be read is not a pass, so the box is neither green nor red: not complete. */
    var partial = ok && fu.length > 0;
    box('kit', partial ? null : ok, 'Kit self-tests: ' + (partial ? 'not complete (' + fu.length + ' icon file' + (fu.length === 1 ? '' : 's') + ' unread)' : ok ? 'pass' : 'fail') + '.</b> Measured in this browser, on the frames above and on the two controls below (spec §8 and §10.6).<b>', items);
  }
  /* setTimeout, not requestAnimationFrame: a page opened in a background tab gets no frames, but it is laid out. */
  var ran = false, FACE_BYTES = {}, ICON_FILES = {};
  /* Revision 17 (M4): ICON_HASH was generated from the vendored files; when the page is served from the repository, each
     file is read again and hashed the same way, so the table itself cannot drift from assets/icons/material/. */
  function iconFiles() {
    return Promise.all(Object.keys(ICON_HASH).map(function (n) {
      return fetch('../../assets/icons/material/' + n + '.svg').then(function (r) { if (!r.ok) throw new Error(r.status); return r.text(); }).then(function (t) {
        var doc = new DOMParser().parseFromString(t, 'image/svg+xml'), sv = doc.documentElement, ps = sv.querySelectorAll('path'), ds = [], clean = true;
        [].forEach.call(ps, function (p) { if (p.attributes.length !== 1 || !p.hasAttribute('d')) clean = false; ds.push(p.getAttribute('d')); });
        ICON_FILES[n] = clean && pathKey(sv.getAttribute('viewBox') || '', ds) === ICON_HASH[n] ? 'match' : 'differs';
      }, function () { ICON_FILES[n] = 'unreadable'; });
    }));
  }
  function later() { setTimeout(function () { if (ran) return; ran = true;
    /* Load the Arabic faces the kit test measures first: a face that has not loaded would be measured as its fallback. */
    var ks = getComputedStyle(document.documentElement).getPropertyValue('--k-font').trim();
    var loads = document.fonts && document.fonts.load ? [document.fonts.load('400 17px "Kiwi Arabic"', 'مقعدان'), document.fonts.load('600 17px "Kiwi Arabic"', 'مقعدان'), document.fonts.load('400 17px "Kiwi R13 Fallback"', 'مقعدان'), document.fonts.load('600 17px ' + ks, 'أرسل إلى المطبخ · 2')] : [];
    /* Revision 15 (P13): each face file's size, read once, for the declaration test. */
    var urls = [];
    [].forEach.call(document.styleSheets, function (sh) { var rules; try { rules = sh.cssRules; } catch (e) { return; } [].forEach.call(rules, function (r) { if (r instanceof CSSFontFaceRule) { var u = /url\(["']?([^"')]+)/.exec(r.style.getPropertyValue('src')); if (u) urls.push(new URL(u[1], document.baseURI).href); } }); });
    loads = loads.concat(urls.map(function (u) { return fetch(u).then(function (r) { return r.arrayBuffer(); }).then(function (b) { FACE_BYTES[u] = b.byteLength; }, function () { FACE_BYTES[u] = 'unreadable'; }); }));
    loads.push(iconFiles());
    Promise.all(loads).then(kitTests, kitTests); }, 60); }
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(later); else window.addEventListener('load', later);
  /* why(n): the reason each target check of mutation n gives when it goes red, so a reviewer can confirm it fails for the
     reason the row names (revision 14, P5). */
  function why(n) { return withSprite(function () { return why0(n); }); }
  function why0(n) { var mm = MUT.filter(function (x) { return x[0] === n; })[0], F = copy(FX0), R = frameSet(); if (mm[4]) mm[4](F); if (mm[5]) mm[5](R); var rr = runChecks(F, R, mm[3]); return mm[3].map(function (c) { return c + ': ' + (rr[c - 1].ok ? 'green' : rr[c - 1].why); }); }
  window.__kiwiPreview = { checks: res, mutations: mut, retiredChecks: [6], retiredMutations: RETIRED, run: runChecks, model: model, why: why };
})();

