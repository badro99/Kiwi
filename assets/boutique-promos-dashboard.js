/* Kiwi · Boutique promotions manager · owner dashboard only.
 * The price engine stays in assets/promos.js and is read by the caisse. This
 * file owns the create/edit/pause/delete UI that used to live in the till. */
(function () {
  'use strict';
  if (!window.Kiwi || !window.Kiwi.handlers) return;

  var K = window.Kiwi;
  var H = K.handlers;
  var DAY = 86400000;
  var filter = 'active';
  var subscribed = false;
  var promoModal = null;
  var composer = { draft: null, editing: null };

  var lang = function () { try { return (window.KiwiI18n && KiwiI18n.getLang && KiwiI18n.getLang()) || 'fr'; } catch (_) { return 'fr'; } };
  function tr(key, params) { var i = window.KiwiI18n, d = i && i.T; var text = d && ((d[lang()] || {})[key] || (d.fr || {})[key]) || key; return text.replace(/\{(p\d+)\}/g, function (_, p) { return params && params[p] != null ? params[p] : ''; }); }
  /* Arabic number agreement: 1 and 2 have their own forms, 3-10 take the plural,
     11+ the singular accusative. a = [one, dual, few, many]; fullOne replaces the
     bare word when the count is 1 (« صنف واحد »). */
  function arW(n, a) { n = Math.abs(n); return n === 1 ? a[0] : n === 2 ? a[1] : (n === 0 || (n % 100 >= 3 && n % 100 <= 10)) ? a[2] : a[3]; }
  function arN(n, a, fullOne) { var w = arW(n, a); return n === 1 ? (fullOne || w) : n === 2 ? w : n + ' ' + w; }
  var ITEM = ['صنف', 'صنفان', 'أصناف', 'صنفًا'];
  var DAYW = ['يوم', 'يومان', 'أيام', 'يومًا'];
  var nItems = function (n) { return tr("promos.copy1", { p0: n, p1: (n > 1 ? 's' : ''), p2: n, p3: (n === 1 ? '' : 's'), p4: arN(n, ITEM, 'صنف واحد') }); };
  var pct = function (v) { return tr("promos.copy2", { p0: v, p1: v, p2: v }); };
  var loc = function () { return tr("promos.copy3"); };

  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]; }); };
  var money = function (n) { return new Intl.NumberFormat(loc(), { maximumFractionDigits: 2 }).format(+n || 0) + ' MAD'; };
  /* Les bornes d'une promotion suivent la JOURNÉE COMMERCIALE du magasin (bascule 05:00 dans son
   * fuseau), comme les promotions du menu : « jusqu'au 31 » finit le 1er à 05:00, pas à 23:59:59.
   * Le fuseau et la bascule viennent du rapport du jour ; sans lui, Casablanca et la bascule 05:00. */
  var FALLBACK_ZONE = 'Africa/Casablanca';
  var wallFormats = {};
  function dayReport() { try { var R = window.KiwiDayReport; return R && R.businessDay && R.dayBounds ? R : null; } catch (_) { return null; } }
  function zoneOf() { try { var z = window.KiwiDayReport && window.KiwiDayReport.timezone && window.KiwiDayReport.timezone(); if (z) return String(z); } catch (_) {} return FALLBACK_ZONE; }
  function wall(d) {
    var z = zoneOf(), p = {};
    var f = wallFormats[z] || (wallFormats[z] = new (globalThis.KiwiZoneLaw && globalThis.KiwiZoneLaw.DateTimeFormat || Intl.DateTimeFormat)('en-GB', { timeZone: z, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' }));
    f.formatToParts(new Date(d)).forEach(function (x) { p[x.type] = x.value; });
    return p;
  }
  /* La journée commerciale (YYYY-MM-DD) d'un instant. */
  function dayKey(d) { var R = dayReport(); if (R) { try { return R.businessDay(+d); } catch (_) {} } var p = wall(d), date = new Date(Date.UTC(+p.year, +p.month - 1, +p.day - (+p.hour < 5 ? 1 : 0))); return date.toISOString().slice(0, 10); }
  var fmtDay = function (d) { return new Intl.DateTimeFormat(loc(), { timeZone: 'UTC', day: 'numeric', month: 'short', year: 'numeric' }).format(new Date(dayKey(d) + 'T12:00:00Z')); };
  /* L'heure à laquelle la promotion s'arrête : `d` est sa dernière milliseconde, donc +1. */
  var fmtHM = function (d) { var p = wall(+d + 1); return p.hour + ':' + p.minute; };
  var toInput = function (ms) { return ms ? dayKey(ms) : ''; };
  /* `d` : un instant, ou une date choisie 'YYYY-MM-DD'. Début = la bascule du jour, fin = la veille de la suivante. */
  function boundary(d, end) {
    var key = typeof d === 'string' ? d : dayKey(d), R = dayReport();
    if (R) { try { var b = R.dayBounds(key); if (isFinite(b.from) && isFinite(b.to)) return end ? b.to - 1 : b.from; } catch (_) {} }
    var y = +key.slice(0, 4), m = +key.slice(5, 7) - 1, dd = +key.slice(8, 10);
    var target = Date.UTC(y, m, dd + (end ? 1 : 0), 5), at = target;
    for (var i = 0; i < 4; i++) { var w = wall(at); at += target - Date.UTC(+w.year, +w.month - 1, +w.day, +w.hour, +w.minute, +w.second); }
    return at - (end ? 1 : 0);
  }
  var startOfDay = function (d) { return boundary(d, false); };
  var endOfDay = function (d) { return boundary(d, true); };
  var icons = function () { document.querySelectorAll('[data-bpd-icon]').forEach(function (el) { var name = ICONS[el.getAttribute('data-bpd-icon')]; if (!name) return; var icon = document.createElement('span'); icon.className = 'bpd-material-icon'; icon.setAttribute('aria-hidden', 'true'); icon.style.mask = icon.style.webkitMask = 'url(assets/icons/material/' + name + '.svg) center/contain no-repeat'; el.replaceWith(icon); }); };
  var ICONS = { 'archive-restore':'inventory', printer:'print', play:'play_arrow', pause:'pause', pencil:'edit', 'trash-2':'delete', 'arrow-up-right':'north_east', plus:'add', 'scan-barcode':'barcode_scanner', 'receipt-text':'receipt_long', inbox:'inbox', 'refresh-cw':'sync_alt', search:'search', x:'close', 'arrow-right':'arrow_forward', 'alert-triangle':'warning', info:'info', 'check-circle-2':'check_circle', check:'check', store:'storefront', 'layout-grid':'grid_view', shirt:'checkroom', 'calendar-clock':'calendar_clock', 'package-minus':'inventory_2', 'calendar-days':'calendar_month', sparkles:'auto_awesome', tag:'sell', percent:'percent' };

  function CAT() { return window.KiwiBoutiqueCatalog; }
  function PRM() { return window.KiwiPromos; }

  /* Ce que l'écran a le droit d'annoncer après une écriture, selon
     KiwiPromos.lastCommit() : `local` (la copie de cet appareil a pris) et
     `res`, la réponse du serveur une fois ATTENDUE (null sans copie serveur,
     error 'disabled' en démonstration).
       ok      · tout ce qu'on annonçait avant est vrai
       pending · gardée ici, pas encore au serveur : la caisse ne l'a pas
       sent    · au serveur, mais pas sur cet appareil
       lost    · ni ici ni au serveur : seule la page ouverte la porte */
  function saveVerdict(local, res) {
    var noCloud = !res || res.error === 'disabled';
    var sent = !!(res && res.ok === true);
    if (local) return (sent || noCloud) ? 'ok' : 'pending';
    return sent ? 'sent' : 'lost';
  }
  /* `title` dit ce qui est vrai quand tout a pris (« la caisse est à jour ») ;
     `plain` ne promet que ce que cet appareil sait. Le toast attend la
     réponse du serveur avant de parler. */
  function announce(title, plain, type) {
    var c = PRM() && PRM().lastCommit ? PRM().lastCommit() : null;
    if (!c) { K.toast(title, { type: type }); return Promise.resolve('ok'); }
    return Promise.resolve(c.server).then(null, function () { return { ok: false }; }).then(function (res) {
      var v = saveVerdict(c.local !== false, res);
      if (v === 'ok') K.toast(title, { type: type });
      else if (v === 'pending') K.toast(plain, { type: 'warn', desc: tr("promos.copy4") });
      else if (v === 'sent') K.toast(plain, { type: 'warn', duration: 9000, desc: tr("promos.copy5") });
      else K.toast(tr("promos.copy6"), { type: 'warn', duration: 12000, desc: tr("promos.copy7") });
      return v;
    });
  }
  /* Only the boutique and maison tills read KiwiPromos at checkout. The page is
   * also offered to pharmacie, librairie, fleuriste and autre, where
   * « Synchronisé avec la caisse » and « la caisse est à jour » were false. */
  function tradeNow() {
    try { return String((window.KiwiStoreTemplates && window.KiwiStoreTemplates.currentTrade && window.KiwiStoreTemplates.currentTrade()) || '').toLowerCase(); } catch (_) { return ''; }
  }
  function tillApplies() {
    /* Le MÉTIER (sous-type), pas le type de base : getVenueType() renvoie
     * « boutique » pour la pharmacie aussi, dont la caisse ne lit pas les promotions. */
    var t = tradeNow();
    return !t || t === 'boutique' || t === 'maison' || t === 'epicerie';
  }
  function venueKey() { return window.KiwiBoutiqueVenueKey ? window.KiwiBoutiqueVenueKey() : 'maisonMansour'; }
  function ready() { return !!(CAT() && PRM()); }

  function context() {
    var cat = CAT();
    var key = venueKey();
    cat.use(key);
    PRM().use(key);
    try {
      if (window.KiwiCloudDoc) PRM().cloud(function () { return window.KiwiCloudDoc.slugFor(key); });
    } catch (_) {}
    var c = cat.compat();
    /* Supermarché : une sous-catégorie se lit « Boissons › Eau », et ses articles suivent aussi une promotion du rayon. */
    if (tradeNow() === 'epicerie') {
      var all = cat.listCategories(), up = {};
      all.forEach(function (x) { var m = x.parentId && all.find(function (y) { return y.id === x.parentId; }); if (m) up[x.id] = m; });
      (c.RAYONS || []).forEach(function (r) { if (up[r.id]) r.label = up[r.id].name + ' › ' + r.label; });
      Object.keys(c.P || {}).forEach(function (id) { var p = c.P[id]; if (p && up[p.rayon]) p.rayonUp = up[p.rayon].id; });
      /* un rayon dont tous les articles sont en sous-catégories manquait à la liste ; il se choisit en entier, avec le compte de tout ce que la promotion touchera */
      var own = c.RAYONS || [], tree = [];
      all.filter(function (x) { return !up[x.id]; }).forEach(function (x) {
        var me = own.find(function (r) { return r.id === x.id; }), kids = own.filter(function (r) { return up[r.id] && up[r.id].id === x.id; });
        if (me || kids.length) tree.push({ id: x.id, label: x.name, items: kids.reduce(function (n, r) { return n.concat(r.items); }, me ? me.items : []) });
        kids.forEach(function (r) { tree.push(r); });
      });
      c.RAYONS = tree.concat(own.filter(function (r) { return tree.every(function (q) { return q.id !== r.id; }); }));
    }
    return { cat: cat, key: key, rayons: c.RAYONS || [], products: c.P || {}, byEan: c.BY_EAN || {} };
  }

  function items(ctx) {
    return Object.keys(ctx.products).filter(function (id) { return ctx.products[id] && ctx.products[id].id === id; }).map(function (id) { return ctx.products[id]; });
  }
  function stockOf(it) { return PRM().stockOf(it); }
  function preview(ctx, p) { return PRM().preview(p, items(ctx), { stockOf: stockOf }); }


  function scopeText(ctx, p) {
    var base = scopeBaseText(ctx, p), n = ((p.scope || {}).exclude || []).length;
    return n ? tr("promos.copy201", { p0: base, p1: nItems(n) }) : base;
  }
  function scopeBaseText(ctx, p) {
    var sc = p.scope || {};
    if (sc.type === 'tout') return tr("promos.copy8");
    if (sc.type === 'rayon') {
      var names = (sc.ids || []).map(function (id) { var r = ctx.rayons.find(function (x) { return x.id === id; }); return r && r.label; }).filter(Boolean);
      if (!names.length) return tr("promos.copy9");
      if (names.length <= 2) return names.join(tr("promos.copy10"));
      var k = names.length - 1;
      return tr("promos.copy11", { p0: names[0], p1: k, p2: names[0], p3: k, p4: names[0], p5: arN(k, ['قسم آخر', 'قسمان آخران', 'أقسام أخرى', 'قسمًا آخر']) });
    }
    if (sc.type === 'produits') {
      var n = (sc.ids || []).length;
      if (!n) return tr("promos.copy12");
      if (n === 1) return ctx.products[sc.ids[0]] ? ctx.products[sc.ids[0]].name : tr("promos.copy13");
      return tr("promos.copy14", { p0: n, p1: n, p2: n });
    }
    if (sc.type === 'avant') return sc.before ? tr("promos.copy15", { p0: fmtDay(new Date(sc.before)), p1: fmtDay(new Date(sc.before)), p2: fmtDay(new Date(sc.before)) }) : tr("promos.copy16");
    if (sc.type === 'stock') return tr("promos.copy17", { p0: (sc.max || 0), p1: (sc.max || 0), p2: (sc.max || 0) });
    return '·';
  }

  /* « Mar, Jeu · 12:00–14:00 » : le créneau tel qu'on l'afficherait en
     vitrine. Vide quand la promotion court toute la journée, tous les jours. */
  var dayShort = function (i) { return ({ fr: ['Dim', 'Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam'], en: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'], ar: ['الأحد', 'الإثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'] }[lang()] || ['Dim', 'Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam'])[i]; };
  var dayLong = function (i) { return ({ fr: ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'], en: ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'], ar: ['يوم الأحد', 'يوم الإثنين', 'يوم الثلاثاء', 'يوم الأربعاء', 'يوم الخميس', 'يوم الجمعة', 'يوم السبت'] }[lang()] || ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'])[i]; };
  var WEEK = [1, 2, 3, 4, 5, 6, 0];
  function windowText(p) {
    var parts = [];
    if (p.days && p.days.length) parts.push(WEEK.filter(function (d) { return p.days.indexOf(d) >= 0; }).map(function (d) { return dayShort(d); }).join(tr("promos.copy20")));
    if (p.start && p.end) parts.push(p.start + '–' + p.end);
    return parts.join(' · ');
  }
  function resumeText(p, now) {
    var next = PRM().nextWindow ? PRM().nextWindow(p, now) : null;
    if (!next) return tr("promos.copy21");
    var day = next.day === 0 ? tr("promos.copy22") : next.day === 1 ? tr("promos.copy23") : dayLong(next.weekday);
    return tr("promos.copy24", { p0: day, p1: (next.at ? ' à ' + next.at : ''), p2: day, p3: (next.at ? ' at ' + next.at : ''), p4: day, p5: (next.at ? ' في الساعة ' + next.at : '') });
  }
  /* La période en deux temps : ce qu'on lit d'un coup d'œil (« Ven, Sam, Dim »),
     puis le détail en gris (« Reprend vendredi · Sans date de fin »). Sur une
     seule ligne, la colonne passait à trois lignes serrées. */
  function whenParts(p, now) {
    var st = PRM().status(p, now || Date.now()), slot = windowText(p), base = whenBase(p, st);
    if (!slot || st === 'ended') return [base, ''];
    return [slot, (st === 'waiting' ? resumeText(p, now) + ' · ' : '') + base];
  }
  function whenBase(p, st) {
    if (st === 'paused') return tr("promos.copy25");
    if (st === 'scheduled') {
      var j = Math.ceil((p.from - Date.now()) / DAY);
      return tr("promos.copy26", { p0: (j <= 1 ? 'demain' : 'dans ' + j + ' jours'), p1: fmtDay(new Date(p.from)), p2: (j <= 1 ? 'tomorrow' : 'in ' + j + ' days'), p3: fmtDay(new Date(p.from)), p4: (j <= 1 ? 'غدًا' : 'بعد ' + arN(j, DAYW, 'يوم واحد')), p5: fmtDay(new Date(p.from)) });
    }
    if (st === 'ended') return tr("promos.copy27", { p0: fmtDay(new Date(p.to)), p1: fmtDay(new Date(p.to)), p2: fmtDay(new Date(p.to)) });
    if (!p.to) return tr("promos.copy28");
    var left = p.to - Date.now();
    if (left < 2 * 3600000) return tr("promos.copy29", { p0: fmtHM(new Date(p.to)), p1: fmtHM(new Date(p.to)), p2: fmtHM(new Date(p.to)) });
    var days = Math.ceil(left / DAY);
    return days <= 1
      ? tr("promos.copy30", { p0: fmtHM(new Date(p.to)), p1: fmtHM(new Date(p.to)), p2: fmtHM(new Date(p.to)) })
      : tr("promos.copy31", { p0: days, p1: fmtDay(new Date(p.to)), p2: days, p3: fmtDay(new Date(p.to)), p4: arN(days, DAYW), p5: fmtDay(new Date(p.to)) });
  }

  /* Les modèles sont construits à l'appel : la langue peut changer entre deux
     ouvertures de la page. */
  function starters() {
    return {
      destock: { name: tr("promos.copy32"), kind: 'percent', value: 30, scope: { type: 'avant' }, months: 6, icon: 'archive-restore', kicker: tr("promos.copy33"), title: tr("promos.copy34"), desc: tr("promos.copy35") },
      finserie: { name: tr("promos.copy36"), kind: 'percent', value: 20, scope: { type: 'stock', max: 5 }, icon: 'package-minus', kicker: tr("promos.copy37"), title: tr("promos.copy38"), desc: tr("promos.copy39") },
      weekend: { name: tr("promos.copy40"), kind: 'percent', value: 10, scope: { type: 'tout' }, days: 2, icon: 'calendar-days', kicker: tr("promos.copy41"), title: tr("promos.copy42"), desc: tr("promos.copy43") }
    };
  }
  function starter(key) {
    var s = starters()[key]; if (!s) return null;
    var p = { name: s.name, kind: s.kind, value: s.value, scope: JSON.parse(JSON.stringify(s.scope)) };
    if (s.months) p.scope.before = startOfDay(new Date(Date.now() - s.months * 30 * DAY));
    if (s.days) p.to = endOfDay(new Date(Date.now() + s.days * DAY));
    return p;
  }

  /* Une promotion = une ligne : la remise, le nom et son état, la cible,
     la période, le nombre d'articles, puis les gestes. */
  function row(ctx, p, now) {
    var status = PRM().status(p, now);
    var n = preview(ctx, p).count;
    /* « Hors créneau » n'est pas une alerte : la promotion du week-end attend
       vendredi. Ton neutre ; l'orangé reste à ce qui est programmé. */
    var tone = status === 'active' ? 'active' : status === 'ended' ? 'ended' : status === 'waiting' ? 'wait' : status === 'paused' ? 'paused' : 'soon';
    var when = whenParts(p, now);
    var label = status === 'active' ? tr("promos.copy44") : status === 'waiting' ? tr("promos.copy45") : status === 'scheduled' ? tr("promos.copy46") : status === 'paused' ? tr("promos.copy47") : tr("promos.copy48");
    var tPrint = tr("promos.copy49");
    var tToggle = p.paused ? tr("promos.copy50") : tr("promos.copy51");
    var tEdit = tr("promos.copy52");
    var tDel = tr("promos.copy53");
    var badge = tone === 'active' ? 'good' : tone === 'ended' ? 'neutral' : tone === 'wait' ? 'neutral' : tone === 'paused' ? 'neutral' : 'warn';
    var L = { name: tr("promos.copy77"), off: tr("promos.copy76"), scope: tr("promos.copy78"), when: tr("promos.copy79"), n: tr("promos.copy80") };
    var ib = function (act, ic, title, extra) { return '<button data-activation=write class="kb-icon sm' + (extra || '') + '" data-action="' + act + '" data-arg="' + esc(p.id) + '" title="' + title + '" aria-label="' + title + '"><i data-bpd-icon="' + ic + '"></i></button>'; };
    return '<tr class="bpd-tr' + (tone === 'ended' ? ' ended' : '') + '"><td data-l="' + esc(L.name) + '"><b>' + esc(p.name) + '</b> <span class="kpg-badge ' + badge + '">' + label + '</span></td>' +
      '<td class="k" data-l="' + esc(L.off) + '">' + esc(PRM().badgeOf(p)) + '</td>' +
      '<td data-l="' + esc(L.scope) + '">' + esc(scopeText(ctx, p)) + '</td>' +
      '<td data-l="' + esc(L.when) + '">' + esc(when[0]) + (when[1] ? ' <small>' + esc(when[1]) + '</small>' : '') + '</td>' +
      '<td data-l="' + esc(L.n) + '">' + nItems(n) + '</td><td class="bpd-acts">' +
      (status !== 'ended' ? '<button class="kb-icon sm" data-action="bpd-toggle" data-arg="' + esc(p.id) + '" title="' + tToggle + '" aria-label="' + tToggle + '"><i data-bpd-icon="' + (p.paused ? 'play' : 'pause') + '"></i></button>' : '') +
      (n ? ib('bpd-print', 'printer', tPrint) : '') + ib('bpd-edit', 'pencil', tEdit) + ib('bpd-delete', 'trash-2', tDel, ' bpd-del') + '</td></tr>';
  }

  /* ── LA SEMAINE ─────────────────────────────────────────────────────────
     Sept journées commerciales à partir d'aujourd'hui, une ligne par promotion
     qui n'est pas finie, une barre sur les jours où la caisse l'applique. La
     question du commerçant n'est pas « quelles règles ai-je écrites » mais
     « qu'est-ce qui se passe samedi » : la grille y répond d'un regard. La
     ligne verticale est l'heure actuelle dans la journée d'aujourd'hui. */
  function weekKeys(now) {
    var k0 = dayKey(now), y = +k0.slice(0, 4), m = +k0.slice(5, 7) - 1, d = +k0.slice(8, 10), out = [];
    for (var i = 0; i < 7; i++) out.push(new Date(Date.UTC(y, m, d + i, 12)).toISOString().slice(0, 10));
    return out;
  }
  var weekdayOf = function (key) { return new Date(key + 'T12:00:00Z').getUTCDay(); };
  function runsOn(p, key) {
    if (p.from && p.from > endOfDay(key)) return false;
    if (p.to && p.to < startOfDay(key)) return false;
    return !(p.days && p.days.length) || p.days.indexOf(weekdayOf(key)) >= 0;
  }
  function weekHtml(ctx, list, now) {
    var keys = weekKeys(now), live = list.filter(function (p) { return PRM().status(p, now) !== 'ended'; });
    if (!live.length) return '';
    var rank = { active: 0, waiting: 1, scheduled: 2, paused: 3 };
    live.sort(function (a, b) { return (rank[PRM().status(a, now)] - rank[PRM().status(b, now)]) || ((a.from || 0) - (b.from || 0)); });
    var t0 = startOfDay(keys[0]), frac = Math.max(0, Math.min(1, (now - t0) / (endOfDay(keys[0]) + 1 - t0)));
    var head = '<div class="bpd-wk-corner" style="grid-row:1;grid-column:1"></div>' + keys.map(function (k, i) {
      var wd = weekdayOf(k), we = wd === 0 || wd === 6;
      return '<div class="bpd-wk-day' + (i ? '' : ' today') + (we ? ' we' : '') + '" style="grid-row:1;grid-column:' + (i + 2) + '"><small>' + (i ? dayShort(wd) : tr("promos.copy131")) + '</small><b>' + (+k.slice(8, 10)) + '</b></div>';
    }).join('');
    var rows = live.map(function (p, r) {
      var st = PRM().status(p, now), tone = p.paused ? 'paused' : (st === 'active' || st === 'waiting') ? 'live' : 'soon';
      var line = r + 2, bars = '', i = 0, slot = p.start && p.end ? p.start + '–' + p.end : '';
      while (i < 7) {
        if (!runsOn(p, keys[i])) { i++; continue; }
        var j = i; while (j + 1 < 7 && runsOn(p, keys[j + 1])) j++;
        bars += '<button data-activation=write class="bpd-wk-bar ' + tone + (i === 0 && st === 'active' ? ' now' : '') + '" style="grid-row:' + line + ';grid-column:' + (i + 2) + '/' + (j + 3) + ';--d:' + (r * 70 + i * 25) + 'ms" data-action="bpd-edit" data-arg="' + esc(p.id) + '" title="' + esc(p.name) + '"><b>' + esc(PRM().badgeOf(p)) + '</b>' + (slot && j - i >= 0 ? '<span>' + slot + '</span>' : '') + '</button>';
        i = j + 1;
      }
      return '<div class="bpd-wk-name" style="grid-row:' + line + ';grid-column:1"><i class="bpd-dot ' + tone + (st === 'active' ? ' pulse' : '') + '"></i><span>' + esc(p.name) + '</span></div>' + (bars || '<div class="bpd-wk-none" style="grid-row:' + line + ';grid-column:2/9">' + esc(tr("promos.copy205")) + '</div>');
    }).join('');
    return '<section class="kpg-card bpd-week"><header class="kpg-card-head"><h2>' + tr("promos.copy203") + '</h2>' +
      '<div class="bpd-wk-legend"><span><i class="bpd-dot live"></i>' + tr("promos.copy44") + '</span><span><i class="bpd-dot soon"></i>' + tr("promos.copy46") + '</span><span><i class="bpd-dot paused"></i>' + tr("promos.copy47") + '</span></div></header>' +
      '<div class="bpd-wk-scroll"><div class="bpd-wk" style="grid-template-rows:auto repeat(' + live.length + ',44px)">' +
      '<div class="bpd-wk-col" style="grid-column:2;grid-row:1/' + (live.length + 2) + '"><i class="bpd-wk-nowline" style="inset-inline-start:' + (frac * 100).toFixed(2) + '%"></i></div>' +
      head + rows + '</div></div></section>';
  }

  function startersHtml(title) {
    var ok = allowedPercents();
    var all = starters();
    var badge = function (s) { var v = s.value; if (ok && s.kind === 'percent') v = fitPolicy({ kind: 'percent', value: s.value }).value; return pct(v); };
    return '<section class="bpd-template-block"><div class="kpg-card-head"><h2>' + title + '</h2><span>' + tr("promos.copy54") + '</span></div>' +
      '<div class="bpd-starters">' + Object.keys(all).map(function (key) { var s = all[key]; return '<button class="kpg-card bpd-starter" data-action="bpd-starter" data-arg="' + key + '"><span class="bpd-starter-icon"><i data-bpd-icon="' + s.icon + '"></i></span><span class="bpd-starter-copy"><small>' + esc(s.kicker) + '</small><b>' + esc(s.title) + '</b><span>' + esc(s.desc) + '</span></span><strong>' + esc(badge(s)) + '</strong></button>'; }).join('') + '</div></section>';
  }

  function emptyHtml() {
    var pt = function (ic, a, b) { return '<div class="kpg-row bpd-point"><i data-bpd-icon="' + ic + '"></i><span><b>' + tr(a) + '</b><small>' + tr(b) + '</small></span></div>'; };
    return '<div class="kx-empty"><span class="ico"><i data-bpd-icon="tag"></i></span><h3>' + tr("promos.copy55") + '</h3>' +
      '<p>' + tr("promos.copy56") + (tillApplies() ? tr("promos.copy57") : tr("promos.copy58")) + '</p></div>' +
      '<section class="kpg-card bpd-points" aria-label="' + tr("promos.copy60") + '">' + pt('scan-barcode', "promos.copy61", "promos.copy62") + pt('receipt-text', "promos.copy63", "promos.copy64") + pt('printer', "promos.copy65", "promos.copy66") + '</section>' +
      startersHtml(tr("promos.copy67"));
  }

  function renderPage() {

    if (!ready()) { K.toast(tr("promos.copy68"), { type: 'warn', desc: tr("promos.copy69") }); return; }
    sizeWords();
    var ctx = context();
    var now = Date.now();
    var all = PRM().list();
    var groups = {
      /* « Hors créneau » n'est ni fini ni à venir : c'est une promotion en
         cours qui attend son heure. Elle reste sous « En cours ». */
      active: all.filter(function (p) { return ['active', 'waiting'].indexOf(PRM().status(p, now)) >= 0; }),
      soon: all.filter(function (p) { return ['scheduled', 'paused'].indexOf(PRM().status(p, now)) >= 0; }),
      ended: all.filter(function (p) { return PRM().status(p, now) === 'ended'; })
    };
    var shown = groups[filter] || groups.active;
    var seen = new Set();
    /* Un article n'est « remisé » que par une promotion qui s'applique À CET
       INSTANT ; celles qui attendent leur créneau restent sous « En cours ». */
    groups.active.forEach(function (p) { if (PRM().status(p, now) !== 'active') return; items(ctx).forEach(function (it) { if (PRM().matches(p, it, stockOf(it))) seen.add(it.id); }); });
    var na = groups.active.length, ns = seen.size;
    var sub = tr("promos.copy70", { p0: na, p1: (na > 1 ? 's' : ''), p2: (ns ? ' · ' + ns + ' article' + (ns > 1 ? 's' : '') + ' remisé' + (ns > 1 ? 's' : '') : ''), p3: na, p4: (na === 1 ? '' : 's'), p5: (ns ? ' · ' + ns + ' discounted item' + (ns === 1 ? '' : 's') : ''), p6: arN(na, ['عرض', 'عرضان', 'عروض', 'عرضًا'], 'عرض واحد'), p7: (ns ? ' · الأصناف المخفضة: ' + ns : '') });
    var lActive = tr("promos.copy73");
    var lSoon = tr("promos.copy74");
    var lEnded = tr("promos.copy75");
    var tab = function (key, lbl) { return '<button class="' + (filter === key ? 'on' : '') + '" data-kpg-item aria-pressed="' + (filter === key) + '" data-action="bpd-filter" data-arg="' + key + '">' + lbl + ' <small>' + groups[key].length + '</small></button>'; };
    var H = function (k) { return '<th>' + k + '</th>'; };
    var listHtml = shown.length
      ? '<table class="kpg-rows bpd-table"><thead><tr>' + H(tr("promos.copy77")) + H(tr("promos.copy76")) + H(tr("promos.copy78")) + H(tr("promos.copy79")) + H(tr("promos.copy80")) + '<th></th></tr></thead><tbody>' + shown.map(function (p) { return row(ctx, p, now); }).join('') + '</tbody></table>'
      : '<div class="kx-empty"><span class="ico"><i data-bpd-icon="inbox"></i></span><h3>' + tr("promos.copy81") + '</h3><p>' + tr("promos.copy82") + '</p></div>';
    K.appPage('promos', { title: tr("promos.copy84"), subtitle: K.shopLine(sub),
      actions: '<button data-activation=write class="kb atlas" data-action="bpd-new"><i data-bpd-icon="plus"></i>' + tr("promos.copy90") + '</button>', body:
      (all.length
        ? '<div class="kx-kpi-strip cols-3" data-zone="figures"><div class="kx-kpi' + (groups.active.length ? ' good' : '') + '"><div class="l">' + lActive + '</div><div class="v">' + groups.active.length + '</div></div>' +
          '<div class="kx-kpi"><div class="l">' + lSoon + '</div><div class="v">' + groups.soon.length + '</div><div class="d">' + tr("promos.copy85") + '</div></div>' +
          '<div class="kx-kpi"><div class="l">' + lEnded + '</div><div class="v">' + groups.ended.length + '</div><div class="d">' + tr("promos.copy86") + '</div></div></div>' +
          '<div data-zone="content">' + weekHtml(ctx, all, now) +
          '<section class="kpg-card"><header class="kpg-card-head"><h2>' + tr("promos.copy202") + '</h2><span>' + (tillApplies() ? tr("promos.copy88") : tr("promos.copy89")) + '</span></header>' +
          '<div class="bpd-lens" data-kpg-lens role="group" aria-label="' + tr("promos.copy87") + '">' + tab('active', lActive) + tab('soon', lSoon) + tab('ended', lEnded) + '</div>' +
          listHtml + '</section>' + startersHtml(tr("promos.copy91")) + '</div>'
        : '<div data-zone="content">' + emptyHtml() + '</div>') });
    icons();
    if (!subscribed) {
      subscribed = true;
      PRM().subscribe(function () { var active = document.querySelector('[data-nav="promos"].active'); if (active) renderPage(); });
    }
  }

  var scopes = function () {
    return [
      { id: 'tout', label: tr("promos.copy92"), icon: 'store' }, { id: 'rayon', label: tr("promos.copy93"), icon: 'layout-grid' },
      { id: 'produits', label: tr("promos.copy94"), icon: 'shirt' }, { id: 'avant', label: tr("promos.copy95"), icon: 'calendar-clock' },
      { id: 'stock', label: tr("promos.copy96"), icon: 'package-minus' }
    ];
  };
  /* Le pourcentage tapé n'est pas dans « Remises autorisées » : on le dit à
     côté du champ, avec le geste qui débloque (l'ajouter aux réglages), au lieu
     d'un bouton grisé et d'une ligne pâle en bas du formulaire. */
  function policyBlock(d) {
    var pol = window.KiwiDiscountPolicy;
    if (d.kind !== 'percent' || !d.value || !pol || !pol.configured(venueKey()) || pol.allowed(d.value, venueKey())) return null;
    var list = allowedPercents() || [];
    return { list: list, canAdd: Number.isInteger(d.value) && d.value >= 1 && d.value <= 100 && list.length < 8 };
  }
  function policyHtml(d) {
    var b = policyBlock(d); if (!b) return '';
    var list = b.list.map(function (v) { return pct(v); }).join(tr("promos.copy97"));
    return '<div class="bpd-policy" role="alert"><i data-icon="info"></i><span>' + esc(tr("promos.copy98", { p0: list, p1: list, p2: list })) + '</span>' +
      (b.canAdd ? '<button class="bpd-chip on" data-pr-allow>' + esc(tr("promos.copy99", { p0: pct(d.value), p1: pct(d.value), p2: pct(d.value) })) + '</button><small>' + esc(tr("promos.copy100")) + '</small>' : '') + '</div>';
  }
  function valid(d) {
    if (!d.value) return tr("promos.copy101");
    if (d.kind === 'percent' && window.KiwiDiscountPolicy?.configured(venueKey())
        && !window.KiwiDiscountPolicy.allowed(d.value, venueKey())) {
      var list = (allowedPercents() || []).map(function (v) { return pct(v); }).join(tr("promos.copy102"));
      return tr("promos.copy103", { p0: list, p1: list, p2: list });
    }
    var sc = d.scope || {};
    if ((sc.type === 'rayon' || sc.type === 'produits') && !(sc.ids || []).length) return tr("promos.copy104");
    if (sc.type === 'avant' && !sc.before) return tr("promos.copy105");
    if (sc.type === 'stock' && !sc.max) return tr("promos.copy106");
    if (d.to && d.from && d.to <= d.from) return tr("promos.copy107");
    if (!!d.start !== !!d.end) return tr("promos.copy108");
    if (d.start && d.start === d.end) return tr("promos.copy109");
    return '';
  }
  function autoName(ctx, d) {
    if (d.scope.type === 'avant') return tr("promos.copy110");
    if (d.scope.type === 'stock') return tr("promos.copy111");
    if (d.scope.type === 'rayon') return scopeText(ctx, d);
    if (d.scope.type === 'produits') return tr("promos.copy112");
    return d.kind === 'percent' ? tr("promos.copy113", { p0: d.value, p1: d.value, p2: d.value }) : tr("promos.copy114");
  }

  function scopeControl(ctx, d) {
    var sc = d.scope || {};
    if (sc.type === 'tout') return exclusionHtml(ctx, sc);
    if (sc.type === 'rayon') return '<div class="bpd-chips">' + ctx.rayons.map(function (r) { return '<button class="bpd-chip ' + ((sc.ids || []).indexOf(r.id) >= 0 ? 'on' : '') + '" data-prr="' + esc(r.id) + '">' + esc(r.label) + ' <small>' + r.items.length + '</small></button>'; }).join('') + '</div>' + exclusionHtml(ctx, sc);
    if (sc.type === 'produits') {
      var ids = sc.ids || [];
      return '<div class="bpd-search"><i data-bpd-icon="search"></i><input aria-label="' + tr("promos.copy116") + '" id="bpd-q" placeholder="' + tr("promos.copy117") + '" autocomplete="off"></div>' +
        '<div class="bpd-chips">' + (ids.length ? ids.map(function (id) { return '<button class="bpd-chip on" data-prp="' + esc(id) + '">' + esc(ctx.products[id] ? ctx.products[id].name : id) + ' <i data-bpd-icon="x"></i></button>'; }).join('') : '<span class="bpd-hint">' + tr("promos.copy118") + '</span>') + '</div><div class="bpd-hits" id="bpd-hits"></div>';
    }
    if (sc.type === 'avant') return '<div class="bpd-chips">' + [{m:3,l:tr("promos.copy119")},{m:6,l:tr("promos.copy120")},{m:12,l:tr("promos.copy121")}].map(function (o) { return '<button class="bpd-chip" data-pra="' + o.m + '">' + o.l + '</button>'; }).join('') + '</div><input class="bpd-input" id="bpd-before" aria-label="' + tr("promos.copy122") + '" type="date" value="' + toInput(sc.before) + '"><div class="bpd-hint">' + tr("promos.copy123") + '</div>';
    if (sc.type === 'stock') return '<div class="bpd-chips" data-bpd-pieces>' + [2,3,5,10].map(function (n) { return '<button class="bpd-chip ' + (sc.max === n ? 'on' : '') + '" data-prm="' + n + '">' + tr("promos.copy124", { p0: n, p1: n, p2: n }) + '</button>'; }).join('') + '</div><input class="bpd-input" id="bpd-max" aria-label="' + tr("promos.copy125") + '" type="number" min="1" value="' + (sc.max || '') + '" placeholder="' + tr("promos.copy126") + '"><div class="bpd-hint">' + tr("promos.copy127") + '</div>';
    return '';
  }

  /* « Sauf ces articles » : la cible large d'abord (tout le magasin, un rayon),
     puis les articles qui gardent leur prix. La recherche accepte un nom, un
     code-barres ou un prix (« 150 » liste les articles à 150 MAD), pour que le
     commerçant pose lui-même « −50 MAD partout sauf les hauts à 150 ». */
  function exclusionHtml(ctx, sc) {
    var ex = sc.exclude || [];
    return '<div class="bpd-excl"><label for="bpd-xq">' + tr("promos.copy196") + ' <span>' + tr("promos.copy197") + '</span></label>' +
      '<div class="bpd-search"><i data-bpd-icon="search"></i><input id="bpd-xq" placeholder="' + tr("promos.copy198") + '" autocomplete="off"></div>' +
      '<div class="bpd-chips">' + (ex.length ? ex.map(function (id) { return '<button class="bpd-chip" data-prx="' + esc(id) + '">' + esc(ctx.products[id] ? ctx.products[id].name : id) + ' <i data-bpd-icon="x"></i></button>'; }).join('') : '<span class="bpd-hint">' + tr("promos.copy199") + '</span>') + '</div><div class="bpd-hits" id="bpd-xhits"></div></div>';
  }
  function composerHtml(ctx) {
    var d = composer.draft;
    var prev = preview(ctx, d);
    var problem = valid(d);
    var sc = d.scope || {};
    var quick = d.kind === 'percent' ? (window.KiwiDiscountPolicy?.percentages(venueKey(), [10,20,30,50]) || [10,20,30,50]) : d.kind === 'amount' ? [20,50,100,200] : [49,99,149,199];
    var kinds = [['percent', tr("promos.copy128"), pct(20)], ['amount', tr("promos.copy129"), '−50 MAD'], ['fixed', tr("promos.copy130"), '99 MAD']];
    var presets = [['today', tr("promos.copy131")], ['we', tr("promos.copy132")], ['7', tr("promos.copy133")], ['30', tr("promos.copy134")], ['none', tr("promos.copy135")]];
    return '<div class="bpd-modal" data-bpd-host><div class="bpd-compose"><div class="bpd-form">' +
      '<section class="bpd-step"><header><span>1</span><div><b>' + tr("promos.copy136") + '</b><small>' + tr("promos.copy137") + '</small></div></header><div class="bpd-step-body">' +
      '<div class="bpd-field"><label for="bpd-name">' + tr("promos.copy138") + ' <span>' + tr("promos.copy139") + '</span></label><input class="bpd-input" id="bpd-name" maxlength="80" placeholder="' + tr("promos.copy140") + '" value="' + esc(d.name) + '"></div>' +
      '<div class="bpd-field"><label>' + tr("promos.copy141") + '</label><div class="bpd-kinds">' + kinds.map(function (x) { return '<button class="bpd-choice ' + (d.kind === x[0] ? 'on' : '') + '" aria-pressed="' + (d.kind === x[0]) + '" data-prk="' + x[0] + '"><b>' + x[1] + '</b><small>' + x[2] + '</small></button>'; }).join('') + '</div><div class="bpd-value"><span class="bpd-value-box"><input class="bpd-input" id="bpd-value" aria-label="' + tr("promos.copy142") + '" type="number" min="0" step="any" value="' + d.value + '"><span class="bpd-unit">' + (d.kind === 'percent' ? '%' : 'MAD') + '</span></span><div class="bpd-chips" data-bpd-quick>' + quick.map(function (n) { return '<button class="bpd-chip ' + (d.value === n ? 'on' : '') + '" data-prv="' + n + '">' + (d.kind === 'percent' ? pct(n) : d.kind === 'amount' ? '−' + n : n) + '</button>'; }).join('') + '</div></div><div data-bpd-allowed style="display:contents">' + policyHtml(d) + '</div></div></div></section>' +
      '<section class="bpd-step"><header><span>2</span><div><b>' + tr("promos.copy143") + '</b><small>' + tr("promos.copy144") + '</small></div></header><div class="bpd-step-body"><div class="bpd-field"><div class="bpd-scopes">' + scopes().map(function (x) { return '<button class="bpd-choice ' + (sc.type === x.id ? 'on' : '') + '" aria-pressed="' + (sc.type === x.id) + '" data-prs="' + x.id + '"><i data-bpd-icon="' + x.icon + '"></i><b>' + x.label + '</b></button>'; }).join('') + '</div><div class="bpd-scopebody">' + scopeControl(ctx, d) + '</div></div></div></section>' +
      '<section class="bpd-step"><header><span>3</span><div><b>' + tr("promos.copy145") + '</b><small>' + tr("promos.copy146") + '</small></div></header><div class="bpd-step-body"><div class="bpd-field"><div class="bpd-chips">' + presets.map(function (x) { return '<button class="bpd-chip" data-prw="' + x[0] + '">' + x[1] + '</button>'; }).join('') + '</div><div class="bpd-dates"><div><label for="bpd-from">' + tr("promos.copy147") + ' <span>' + tr("promos.copy148") + '</span></label><input class="bpd-input" id="bpd-from" type="date" value="' + toInput(d.from) + '"></div><div><label for="bpd-to">' + tr("promos.copy149") + ' <span>' + tr("promos.copy150") + '</span></label><input class="bpd-input" id="bpd-to" type="date" value="' + toInput(d.to) + '"></div></div></div>' +
        '<div class="bpd-field"><label>' + tr("promos.copy151") + ' <span>' + tr("promos.copy152") + '</span></label><div class="bpd-chips bpd-days" role="group" aria-label="' + tr("promos.copy153") + '">' + WEEK.map(function (wd) { var on = (d.days || []).indexOf(wd) >= 0; return '<button class="bpd-chip' + (on ? ' on' : '') + '" aria-pressed="' + on + '" data-prd="' + wd + '">' + dayShort(wd) + '</button>'; }).join('') + '</div></div>' +
        '<div class="bpd-field"><label>' + tr("promos.copy154") + ' <span>' + tr("promos.copy155") + '</span></label><div class="bpd-dates"><div><input class="bpd-input" id="bpd-start" type="time" step="900" aria-label="' + tr("promos.copy156") + '" value="' + esc(d.start || '') + '"></div><div><input class="bpd-input" id="bpd-end" type="time" step="900" aria-label="' + tr("promos.copy157") + '" value="' + esc(d.end || '') + '"></div></div><div class="bpd-hint">' + tr("promos.copy158") + '</div></div>' +
        '</div></section>' +
      '</div><aside class="bpd-preview" data-surface="inverse"><span class="bpd-preview-live"><i></i>' + tr("promos.copy159") + '</span><div class="bpd-preview-head"><span>' + tr("promos.copy160") + '</span><b>' + prev.count + '</b><em>' + tr("promos.copy161", { p0: (prev.count > 1 ? 's' : ''), p1: (prev.count === 1 ? '' : 's'), p2: arW(prev.count, ITEM) }) + '</em></div>' +
      (prev.count ? '<div class="bpd-swap"><div><span>' + tr("promos.copy162") + '</span><b>' + money(prev.from) + '</b></div><i data-bpd-icon="arrow-right"></i><div class="next"><span>' + tr("promos.copy163") + '</span><b>' + money(prev.to) + '</b></div></div><div class="bpd-give">' + tr("promos.copy164", { p0: money(prev.from - prev.to), p1: money(prev.from - prev.to), p2: money(prev.from - prev.to) }) + '</div>' + (prev.under ? '<div class="bpd-warn"><i data-bpd-icon="alert-triangle"></i><span><b>' + tr("promos.copy165", { p0: prev.under, p1: (prev.under > 1 ? 's passent' : ' passe'), p2: prev.under, p3: (prev.under === 1 ? ' falls' : 's fall'), p4: arN(prev.under, ITEM, 'صنف واحد') }) + '</b></span></div>' : '') + '<div class="bpd-sample">' + prev.sample.map(function (x) { return '<div class="bpd-srow"><span class="name">' + esc(x.name) + '</span><span class="prices"><s>' + money(x.was) + '</s><b>' + money(x.price) + '</b></span></div>'; }).join('') + '</div>' : '<div class="bpd-none">' + esc(problem || tr("promos.copy166")) + '</div>') + '</aside></div>' +
      '<div class="bpd-compose-foot"><span class="bpd-problem' + (problem ? ' is-bad' : '') + '">' + (problem ? '<i data-bpd-icon="info"></i>' + esc(problem) : '<i data-bpd-icon="check-circle-2"></i>' + (composer.editing ? tr("promos.copy167") : tr("promos.copy168"))) + '</span><span class="bpd-compose-actions"><button class="bpd-btn" data-bpd-cancel>' + tr("promos.copy169") + '</button><button data-activation=write class="bpd-btn primary" id="bpd-save" ' + (problem || !prev.count ? 'disabled' : '') + '><i data-bpd-icon="check"></i>' + (composer.editing ? tr("promos.copy170") : tr("promos.copy171")) + '</button></span></div></div>';
  }

  /* Les pourcentages que le propriétaire autorise (Réglages), ou null quand
     il n'a rien restreint. */
  function allowedPercents() {
    var pol = window.KiwiDiscountPolicy;
    return pol && pol.configured(venueKey()) ? pol.percentages(venueKey()).slice().sort(function (a, b) { return a - b; }) : null;
  }
  /* Un brouillon ne s'ouvre jamais sur une valeur que la boutique refuse :
     sinon le bouton « Lancer » est grisé avant même le premier geste. On prend
     le pourcentage autorisé le plus proche de celui proposé. */
  function fitPolicy(d) {
    var ok = allowedPercents();
    if (!ok || !ok.length || d.kind !== 'percent' || ok.indexOf(d.value) >= 0) return d;
    d.value = ok.reduce(function (best, v) { return Math.abs(v - d.value) < Math.abs(best - d.value) ? v : best; }, ok[0]);
    return d;
  }
  function openComposer(seed) {
    /* Le composeur s'ouvre aussi hors de la page Promotions (un modèle proposé
       ailleurs) : ses styles ne doivent pas dépendre d'y être passé avant. */

    var ctx = context();
    composer.editing = seed && seed.id ? seed.id : null;
    composer.draft = PRM().normalize(seed || { name:'', kind:'percent', value:20, scope:{type:'tout'} });
    if (!composer.editing) fitPolicy(composer.draft);
    if (!seed) composer.draft.name = '';
    promoModal = K.modal({ title: composer.editing ? tr("promos.copy172") : tr("promos.copy173"), desc: tr("promos.copy174"), width: 1080, body: '<div data-bpd-shell></div>', foot: '' });
    function draw() {
      var shell = promoModal.el.querySelector('[data-bpd-shell]');
      shell.innerHTML = composerHtml(ctx);
      wire(shell, ctx, draw);
      icons();
    }
    draw();
  }

  function wire(el, ctx, redraw) {
    var d = composer.draft;
    var name = el.querySelector('#bpd-name');
    if (name) name.oninput = function () { d.name = name.value; };
    el.querySelectorAll('[data-prk]').forEach(function (b) { b.onclick = function () { d.kind = b.dataset.prk; fitPolicy(d); redraw(); }; });
    /* La valeur et les pièces suivent la frappe. En quittant la case, la fenêtre se reconstruisait sous le doigt :
       le premier clic (la recherche, « Lancer la promotion ») se perdait, il fallait cliquer deux fois. */
    var typed = function (field, target, key, clean) {
      if (!field) return;
      field.oninput = function () { var v = clean(Math.max(0, +field.value || 0)); if (v === (target[key] || 0)) return; target[key] = v; soft(); };
      field.onchange = function () { field.oninput(); if ((+field.value || 0) !== (target[key] || 0)) field.value = target[key] || 0; };
    };
    typed(el.querySelector('#bpd-value'), d, 'value', function (n) { return Math.round(n * 100) / 100; });
    typed(el.querySelector('#bpd-max'), d.scope, 'max', Math.round);
    function bindQuick() {
    var allow = el.querySelector('[data-pr-allow]');
    if (allow) allow.onclick = function () {
      var pol = window.KiwiDiscountPolicy; allow.disabled = true;
      Promise.resolve().then(function () { return pol.save(pol.percentages().concat([d.value])); /* comme Réglages › Remises autorisées : le magasin courant */ })
        .then(function () { K.toast(tr("promos.copy175", { p0: pct(d.value), p1: pct(d.value), p2: pct(d.value) }), { type: 'success' }); redraw(); })
        .catch(function () { allow.disabled = false; K.toast(tr("promos.copy176"), { type: 'warn' }); });
    };
    el.querySelectorAll('[data-prv]').forEach(function (b) { b.onclick = function () { d.value = +b.dataset.prv; redraw(); }; });
    el.querySelectorAll('[data-prm]').forEach(function(b){b.onclick=function(){d.scope.max=+b.dataset.prm;redraw();};});
    }
    bindQuick();
    el.querySelectorAll('[data-prs]').forEach(function (b) { b.onclick = function () { d.scope = PRM().normalize({ scope:{type:b.dataset.prs} }).scope; redraw(); }; });
    el.querySelectorAll('[data-prr]').forEach(function (b) { b.onclick = function () { var ids = d.scope.ids || (d.scope.ids=[]); var i=ids.indexOf(b.dataset.prr); if(i>=0) ids.splice(i,1); else ids.push(b.dataset.prr); redraw(); }; });
    el.querySelectorAll('[data-prp]').forEach(function (b) { b.onclick = function () { var i=d.scope.ids.indexOf(b.dataset.prp); if(i>=0)d.scope.ids.splice(i,1); redraw(); }; });
    var fold = function (v) { return String(v || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/œ/gi, 'oe').toLowerCase(); }; /* « creme » finds « Crème » */
    var q = el.querySelector('#bpd-q');
    if (q) {
      var hits = el.querySelector('#bpd-hits');
      var paint = function () { var term=fold(q.value.trim()); if(!term){hits.innerHTML='';return;} var by=ctx.byEan[q.value.trim()]; var found=by?[ctx.products[by]].filter(Boolean):items(ctx).filter(function(it){return fold(it.name).indexOf(term)>=0;}); hits.innerHTML=found.map(function(it){return '<button class="bpd-hit" data-pick="'+esc(it.id)+'"><span>'+esc(it.name)+'</span><b>'+money(it.price)+'</b></button>';}).join('')||'<div class="bpd-hint">'+tr("promos.copy177")+'</div>'; hits.querySelectorAll('[data-pick]').forEach(function(b){b.onclick=function(){var ids=d.scope.ids||(d.scope.ids=[]);if(ids.indexOf(b.dataset.pick)<0)ids.push(b.dataset.pick);redraw();};}); };
      q.oninput = paint; q.onkeydown = function(e){if(e.key==='Enter'){e.preventDefault();paint();}};
    }
    el.querySelectorAll('[data-prx]').forEach(function (b) { b.onclick = function () { var ex = d.scope.exclude || [], i = ex.indexOf(b.dataset.prx); if (i >= 0) ex.splice(i, 1); redraw(); }; });
    var xq = el.querySelector('#bpd-xq');
    if (xq) {
      var xhits = el.querySelector('#bpd-xhits');
      var exclude = function (ids) { var ex = d.scope.exclude || (d.scope.exclude = []); ids.forEach(function (id) { if (ex.indexOf(id) < 0) ex.push(id); }); redraw(); };
      var xpaint = function () {
        var raw = xq.value.trim(), term = fold(raw), ex = d.scope.exclude || [];
        if (!term) { xhits.innerHTML = ''; return; }
        var price = /^\d+([.,]\d+)?$/.test(raw) ? +raw.replace(',', '.') : null, by = ctx.byEan[raw];
        var found = (by ? [ctx.products[by]].filter(Boolean) : items(ctx).filter(function (it) {
          return fold(it.name).indexOf(term) >= 0 || (price != null && +it.price === price);
        })).filter(function (it) { return ex.indexOf(it.id) < 0; });
        xhits.innerHTML = (found.length > 1 ? '<button class="bpd-hit bpd-hit-all" data-xall><span>' + tr("promos.copy200", { p0: found.length }) + '</span></button>' : '') +
          (found.map(function (it) { return '<button class="bpd-hit" data-xpick="' + esc(it.id) + '"><span>' + esc(it.name) + '</span><b>' + money(it.price) + '</b></button>'; }).join('') || '<div class="bpd-hint">' + tr("promos.copy177") + '</div>');
        xhits.querySelectorAll('[data-xpick]').forEach(function (b) { b.onclick = function () { exclude([b.dataset.xpick]); }; });
        var all = xhits.querySelector('[data-xall]'); if (all) all.onclick = function () { exclude(found.map(function (it) { return it.id; })); };
      };
      xq.oninput = xpaint; xq.onkeydown = function (e) { if (e.key === 'Enter') { e.preventDefault(); xpaint(); } };
    }
    el.querySelectorAll('[data-pra]').forEach(function(b){b.onclick=function(){d.scope.before=startOfDay(new Date(Date.now()-(+b.dataset.pra)*30*DAY));redraw();};});
    /* Les champs date et heure ne reconstruisent PAS le formulaire : Chrome
       émet « change » à chaque chiffre tapé, et la reconstruction renvoyait en
       haut de la fenêtre avec le champ désélectionné au milieu de la saisie.
       Seuls l'aperçu et le pied (message, bouton) sont rafraîchis. */
    var soft=function(){var tmp=document.createElement('div');tmp.innerHTML=composerHtml(ctx);['[data-bpd-quick]','[data-bpd-allowed]','[data-bpd-pieces]','.bpd-preview','.bpd-compose-foot'].forEach(function(sel){var a=el.querySelector(sel),b=tmp.querySelector(sel);if(a&&b)a.replaceWith(b);});bindQuick();bindFoot();icons();};
    var before=el.querySelector('#bpd-before');if(before)before.onchange=function(){d.scope.before=before.value?startOfDay(before.value):0;soft();};
    el.querySelectorAll('[data-prw]').forEach(function(b){b.onclick=function(){var key=b.dataset.prw,now=new Date();if(key==='none')d.to=0;else if(key==='today')d.to=endOfDay(now);else if(key==='we')d.to=endOfDay(new Date(now.getTime()+((7-new Date(toInput(+now)+'T12:00:00Z').getUTCDay())%7)*DAY));else d.to=endOfDay(new Date(now.getTime()+(+key)*DAY));redraw();};});
    var from=el.querySelector('#bpd-from');if(from)from.onchange=function(){d.from=from.value?startOfDay(from.value):0;soft();};
    var to=el.querySelector('#bpd-to');if(to)to.onchange=function(){d.to=to.value?endOfDay(to.value):0;soft();};
    el.querySelectorAll('[data-prd]').forEach(function(b){b.onclick=function(){var wd=+b.dataset.prd,days=(d.days||[]).slice(),i=days.indexOf(wd);if(i>=0)days.splice(i,1);else days.push(wd);d.days=days.length===7?[]:days.sort(function(a,z){return a-z;});redraw();};});
    var hStart=el.querySelector('#bpd-start');if(hStart)hStart.onchange=function(){d.start=hStart.value||'';soft();};
    var hEnd=el.querySelector('#bpd-end');if(hEnd)hEnd.onchange=function(){d.end=hEnd.value||'';soft();};
    bindFoot();
    function bindFoot(){
    el.querySelector('[data-bpd-cancel]').onclick=function(){promoModal.close();};
    var save=el.querySelector('#bpd-save');if(save)save.onclick=function(){if(valid(d))return;if(!d.name.trim())d.name=autoName(ctx,d);if(composer.editing)d.id=composer.editing;PRM().save(d);promoModal.close();announce(composer.editing?tr("promos.copy178", { p0: d.name, p1: d.name, p2: d.name }):(tillApplies()?tr("promos.copy179", { p0: d.name, p1: d.name, p2: d.name }):tr("promos.copy180", { p0: d.name, p1: d.name, p2: d.name })),tr("promos.copy181", { p0: d.name, p1: d.name, p2: d.name }),'success');renderPage();};
    }
  }

  /* Les mots d'une étiquette sont ceux de la fiche (boutique-sizes.js) : « Unique · TU » n'en est pas un. */
  var SIZES = null;
  function sizeWords() { if (!SIZES && typeof document !== 'undefined' && document.baseURI) import(new URL('assets/boutique-sizes.js?v=158', document.baseURI).href).then(function (m) { SIZES = m; }).catch(function () {}); }
  /* Comme à la caisse : 21,50 et non 21.5. */
  function labelMAD(n) { return new Intl.NumberFormat('fr-FR', { minimumFractionDigits: Math.round(n * 100) % 100 ? 2 : 0, maximumFractionDigits: 2 }).format(n || 0); }
  /* Le prix en promotion d'un article, pour l'étiquette imprimée depuis sa fiche ; null sans promotion en cours. */
  var asked = { pid: null, at: 0, deal: null };   // un article à vingt tailles : une seule lecture du catalogue
  H['bpd-price'] = function (_el, pid) {
    if (asked.pid === pid && Date.now() - asked.at < 1000) return asked.deal;
    var deal = null;
    try { if (ready() && tillApplies()) { var item = context().products[pid]; deal = item ? PRM().priceFor(item, { stock: stockOf(item) }) : null; } } catch (_) { deal = null; }
    asked = { pid: pid, at: Date.now(), deal: deal };
    return deal;
  };
  function labelFor(ctx, pid, variant) {
    var item = ctx.products[pid]; if (!item) return null;
    var code = ctx.cat.primaryBarcode(variant); if (!code) return null;
    var deal = PRM().priceFor(item, { stock: stockOf(item) });
    return { title:item.name, sub:SIZES ? SIZES.variantWords(variant, lang(), item) : tradeNow()==='epicerie' ? '' : variant.colorLabel+' · '+variant.size, price:labelMAD(deal ? deal.price : item.price), was:deal ? labelMAD(deal.was) : null, code:code, format:window.KiwiBarcode.isValidEan13(code)?'ean13':'code128', roll:tradeNow()==='epicerie' };
  }
  function labelPlan(id) {
    var ctx=context(), p=PRM().get(id), labels=[], products=0;
    if(!p)return {promo:null,labels:labels,products:0};
    items(ctx).forEach(function(item){if(!PRM().matches(p,item,stockOf(item)))return;var used=0;ctx.cat.listVariants(item.id).forEach(function(v){if(!(v.stock>0))return;var l=labelFor(ctx,item.id,v);if(l){labels.push(l);used++;}});if(used)products++;});
    return {promo:p,labels:labels,products:products};
  }

  document.addEventListener('kiwi:langchange', function () { if (document.querySelector('[data-nav="promos"].active')) renderPage(); });
  H['nav-promos'] = renderPage;
  H['bpd-filter'] = function (_el,arg) { filter=arg||'active';renderPage(); };
  H['bpd-new'] = function () { openComposer(null); };
  H['bpd-starter'] = function (_el,arg) { openComposer(starter(arg)); };
  H['bpd-edit'] = function (_el,arg) { var p=PRM().get(arg);if(p)openComposer(p); };
  H['bpd-toggle'] = function (_el,arg) { var p=PRM().get(arg);if(!p)return;PRM().setPaused(arg,!p.paused);var said=p.paused?tr("promos.copy182", { p0: p.name, p1: p.name, p2: p.name }):tr("promos.copy183", { p0: p.name, p1: p.name, p2: p.name });announce(said,said,p.paused?'success':'warn');renderPage(); };
  H['bpd-delete'] = function (_el,arg) { var p=PRM().get(arg);if(!p)return;var m=K.modal({title:tr("promos.copy184", { p0: p.name, p1: p.name, p2: p.name }),desc:tr("promos.copy185"),width:470,foot:'<button class="kb ghost" data-cancel>'+tr("promos.copy186")+'</button><button data-activation=write class="kb danger" data-delete>'+tr("promos.copy187")+'</button>'});m.el.querySelector('[data-cancel]').onclick=m.close;m.el.querySelector('[data-delete]').onclick=function(){PRM().remove(arg);m.close();var gone=tr("promos.copy188", { p0: p.name, p1: p.name, p2: p.name });announce(gone,gone,'warn');renderPage();}; };
  H['bpd-print'] = function (_el,arg) { var plan=labelPlan(arg);if(!plan.promo)return;var n=plan.labels.length;var m=K.modal({title:tr("promos.copy189")+plan.promo.name,desc:n?tr("promos.copy190"):tr("promos.copy191"),width:520,body:n?'<div class="bpd-print-summary"><b>'+n+'</b><span>'+tr("promos.copy192", { p0: (n>1?'s':''), p1: plan.products, p2: (plan.products>1?'s':''), p3: (plan.products>1?'s':''), p4: (n===1?'':'s'), p5: plan.products, p6: (plan.products===1?'':'s'), p7: arN(n,['ملصق','ملصقان','ملصقات','ملصقًا'],'ملصق واحد'), p8: plan.products })+'</span></div>':'',foot:'<button class="kb ghost" data-cancel>'+ (n?tr("promos.copy193"):tr("promos.copy194")) +'</button>'+(n?'<button data-activation=write data-activation=write class="kb atlas" data-print><i data-bpd-icon="printer"></i>'+tr("promos.copy195")+n+'</button>':'')});m.el.querySelector('[data-cancel]').onclick=m.close;var b=m.el.querySelector('[data-print]');if(b)b.onclick=function(){m.close();window.KiwiBarcode.printLabels(plan.labels,{copies:1});};icons(); };
})();
