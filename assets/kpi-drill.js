/* Tableau de bord › une tuile KPI ouverte, pour un vrai commerce : le détail
 * calculé sur SES ventes, au lieu d'une explication générique.
 *   · la valeur et la comparaison en tête sont celles de la tuile (rien n'est
 *     recalculé par-dessus) ;
 *   · la série découpe la période : heure par heure sur une journée, jour par
 *     jour jusqu'à deux mois, mois par mois au-delà ; chaque barre vient de
 *     realWindowStats, la même fonction que la tuile, donc les barres
 *     s'additionnent au chiffre affiché ;
 *   · « ce qui fait le chiffre » : les articles (en MAD, ou en quantité pour
 *     les tickets), les encaisseurs, et les moyens de paiement pour le CA ;
 *   · tuiles couvertes : ventes nettes, CA par jour, encaissé, tickets, panier
 *     moyen. Les autres gardent le tiroir générique ;
 *   · la démo garde ses tiroirs rédigés (interactive/handlers.js › kpi-detail
 *     demande d'abord kpi-drill, et kpi-drill ne répond que pour une vraie
 *     session).
 * Chargé par pages/dashboard-loader.js après le chargement de la page. */
(function (root) {
  'use strict';
  var METRIC = { revenue: 'revenue', revPerDay: 'revenue', collected: 'collected', tx: 'count', panier: 'basket' };
  var T = {
    fr: { byHour: 'Heure par heure', byDay: 'Jour par jour', byMonth: 'Mois par mois', items: 'Ce qui fait le chiffre', itemsQty: 'Articles les plus vendus', staff: 'Par encaisseur', pay: 'Moyens de paiement', none: 'Aucune vente sur la période.', peak: 'Pic', tickets: '{n} tickets', close: 'Fermer', noStaff: 'Sans nom', other: 'Autre', sub: 'Vos ventes · {range}' },
    en: { byHour: 'Hour by hour', byDay: 'Day by day', byMonth: 'Month by month', items: 'What makes the figure', itemsQty: 'Best-selling items', staff: 'By cashier', pay: 'Payment methods', none: 'No sale in this period.', peak: 'Peak', tickets: '{n} tickets', close: 'Close', noStaff: 'No name', other: 'Other', sub: 'Your sales · {range}' },
    ar: { byHour: 'ساعة بساعة', byDay: 'يوما بيوم', byMonth: 'شهرا بشهر', items: 'ما يصنع الرقم', itemsQty: 'الأكثر مبيعا', staff: 'حسب الكاشير', pay: 'وسائل الدفع', none: 'لا مبيعات في هذه الفترة.', peak: 'الذروة', tickets: '{n} تذكرة', close: 'إغلاق', noStaff: 'بدون اسم', other: 'أخرى', sub: 'مبيعاتك · {range}' },
  };
  var HOUR = 3600000, DAY = 86400000;

  /* pure: the buckets of one window. h = { businessDay, dayBounds, shiftDay } */
  function buckets(from, to, h) {
    if (!(to > from)) return { unit: 'hour', list: [] };
    var out = [];
    if (to - from <= DAY + 2 * HOUR) {
      for (var a = from; a < to; a += HOUR) out.push({ from: a, to: Math.min(a + HOUR, to) });
      return { unit: 'hour', list: out };
    }
    var day = h.businessDay(from + 1), guard = 0;
    while (guard++ < 800) {
      var b = h.dayBounds(day);
      if (b.from >= to) break;
      out.push({ from: Math.max(b.from, from), to: Math.min(b.to, to), day: day });
      day = h.shiftDay(day, 1);
    }
    if (out.length <= 62) return { unit: 'day', list: out };
    var months = [], last = null;
    out.forEach(function (d) {
      var m = d.day.slice(0, 7);
      if (!last || last.month !== m) { last = { from: d.from, to: d.to, month: m, day: d.day }; months.push(last); } else last.to = d.to;
    });
    return { unit: 'month', list: months };
  }
  /* pure: one value per bucket, from the stats function the tiles use */
  function series(list, metric, stats) {
    return list.map(function (b) {
      var s = stats(b.from, b.to) || {};
      var count = Number(s.count) || 0;
      var v = metric === 'basket' ? (count ? (Number(s.revenue) || 0) / count : null) : Number(s[metric]) || 0;
      return Object.assign({}, b, { value: v, count: count });
    });
  }
  /* pure: who and what make the figure. Lines in qty/name/total or q/n/t. */
  function contributors(sales, from, to, metric, tender) {
    var items = Object.create(null), staff = Object.create(null), pay = Object.create(null), n = 0;
    (sales || []).forEach(function (s) {
      var ts = Number(s && (s.ts != null ? s.ts : s.time));
      if (!(ts >= from && ts < to) || s.kind === 'refund') return;
      var amount = Number(s.amount) || 0; if (amount <= 0) return;
      n++;
      (Array.isArray(s.lines) ? s.lines : []).forEach(function (l) {
        if (!l) return;
        var name = String(l.name != null ? l.name : l.n || '').trim(); if (!name) return;
        var it = items[name] || (items[name] = { name: name, qty: 0, total: 0 });
        it.qty += Math.max(0, Number(l.qty != null ? l.qty : l.q) || 0);
        it.total += Math.max(0, Number(l.total != null ? l.total : l.t) || 0);
      });
      var who = String(s.cashier || s.staff || s.server || '').trim();
      var st = staff[who] || (staff[who] = { name: who, total: 0, count: 0 }); st.total += amount; st.count++;
      var k = tender ? tender(s) : (s.method || 'other');
      pay[k] = (pay[k] || 0) + amount;
    });
    var by = function (key) { return function (a, b) { return b[key] - a[key]; }; };
    var sum = Object.keys(pay).reduce(function (t, k) { return t + pay[k]; }, 0);
    return {
      tickets: n,
      items: Object.keys(items).map(function (k) { return items[k]; }).sort(by(metric === 'count' ? 'qty' : 'total')).slice(0, 5),
      staff: Object.keys(staff).map(function (k) { return staff[k]; }).sort(by('total')).slice(0, 5),
      pay: Object.keys(pay).map(function (k) { return { key: k, total: pay[k], share: sum ? pay[k] / sum : 0 }; }).sort(by('total')),
    };
  }
  if (typeof module !== 'undefined' && module.exports) { module.exports = { buckets: buckets, series: series, contributors: contributors, METRIC: METRIC, T: T }; return; }

  var doc = root.document;
  var esc = function (v) { return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var lang = function () { try { var l = root.KiwiI18n && root.KiwiI18n.getLang && root.KiwiI18n.getLang(); return T[l] ? l : 'fr'; } catch (_) { return 'fr'; } };
  var loc = function () { return lang() === 'ar' ? 'ar-MA' : lang() === 'en' ? 'en-GB' : 'fr-FR'; };
  var mad = function (v, dec) { try { return new Intl.NumberFormat(loc(), { minimumFractionDigits: dec ? 2 : 0, maximumFractionDigits: dec ? 2 : 0 }).format(v) + ' MAD'; } catch (_) { return String(Math.round(v)) + ' MAD'; } };
  var real = function () { try { return !!((root.KiwiEnv && root.KiwiEnv.isReal && root.KiwiEnv.isReal()) || (root.KiwiVenue && root.KiwiVenue.isCustom && root.KiwiVenue.isCustom())); } catch (_) { return false; } };

  function label(b, unit) {
    var R = root.KiwiDayReport;
    if (unit === 'hour') { var h = R && R.hourOf ? R.hourOf(b.from) : new Date(b.from).getHours(); return lang() === 'fr' ? h + 'h' : (h < 10 ? '0' : '') + h; }
    var d = new Date(b.day + 'T12:00:00Z');
    try { return unit === 'month' ? d.toLocaleDateString(loc(), { month: 'short', timeZone: 'UTC' }) : String(d.getUTCDate()); } catch (_) { return b.day.slice(unit === 'month' ? 5 : 8); }
  }
  function css() {
    if (doc.getElementById('kpd-css')) return;
    var st = doc.createElement('style'); st.id = 'kpd-css';
    st.textContent = '.kpd-hero{display:flex;align-items:baseline;gap:10px;flex-wrap:wrap;margin:2px 0 18px}.kpd-hero b{font:600 30px/1.1 var(--sans);letter-spacing:-.02em;color:var(--ink)}.kpd-hero span{font-size:13px;color:var(--n-500)}'
      + '.kpd-sec{margin:0 0 20px}.kpd-sec h4{display:flex;justify-content:space-between;gap:8px;margin:0 0 10px;font:600 11px/1.2 var(--mono);letter-spacing:.09em;text-transform:uppercase;color:var(--n-500)}.kpd-sec h4 span{text-transform:none;letter-spacing:0;font-family:var(--sans);color:var(--ink)}'
      + '.kpd-bars{display:flex;align-items:flex-end;gap:3px;height:120px;padding:0 0 4px;border-bottom:1px solid var(--n-200)}.kpd-bar{flex:1;min-width:2px;background:color-mix(in srgb,var(--atlas) 35%,transparent);border-radius:3px 3px 0 0}.kpd-bar.peak{background:var(--atlas)}'
      + '.kpd-axis{display:flex;gap:3px;margin-top:6px}.kpd-axis span{flex:1;min-width:2px;text-align:center;font:500 10px/1 var(--mono);color:var(--n-500);overflow:hidden;white-space:nowrap}'
      + '.kpd-list{list-style:none;margin:0;padding:0;display:grid;gap:8px}.kpd-list li{display:grid;grid-template-columns:1fr auto;gap:4px 12px;font-size:13px;color:var(--ink)}.kpd-list li small{grid-column:1/-1;height:4px;border-radius:2px;background:var(--n-100);overflow:hidden}.kpd-list li small i{display:block;height:100%;background:var(--atlas)}.kpd-list li em{font-style:normal;color:var(--n-500);font-variant-numeric:tabular-nums}'
      + '.kpd-empty{padding:28px 0;text-align:center;color:var(--n-500);font-size:13px}';
    doc.head.appendChild(st);
  }
  function list(rows, max, fmt) {
    return '<ul class="kpd-list">' + rows.map(function (r) {
      var pct = max > 0 ? Math.max(2, Math.round((r.v / max) * 100)) : 0;
      return '<li><span>' + esc(r.name) + '</span><em>' + esc(fmt(r)) + '</em><small><i style="width:' + pct + '%"></i></small></li>';
    }).join('') + '</ul>';
  }

  function open(el, arg) {
    var metric = METRIC[arg];
    var DR = root.KiwiDateRange, st = DR && DR.__internal, R = root.KiwiDayReport;
    if (!metric || !st || typeof st.realWindowStats !== 'function' || !DR.bounds || !R || !R.businessDay || !R.dayBounds) return null;
    var bnd = DR.bounds(), from = bnd[0], to = bnd[1] === Infinity ? Date.now() + 1 : bnd[1];
    if (!(to > from)) return null;
    var s = T[lang()];
    css();
    var B = buckets(from, Math.min(to, Date.now() + 1), { businessDay: R.businessDay, dayBounds: R.dayBounds, shiftDay: R.shiftDay });
    var rows = series(B.list, metric, function (a, b) { return st.realWindowStats(a, b); });
    var sales = []; try { sales = st.realSalesList() || []; } catch (_) {}
    var c = contributors(sales, from, to, metric, function (x) { try { return st.tenderBucket(x); } catch (_) { return 'other'; } });
    var vEl = el && el.querySelector && el.querySelector('.v');
    var value = vEl ? Array.from(vEl.childNodes).map(function (nd) { return (nd.textContent || '').trim(); }).filter(Boolean).join(' ') : '';
    var delta = (el && el.querySelector && el.querySelector('.d') && el.querySelector('.d').textContent.trim()) || '';
    var title = (el && el.querySelector && (el.querySelector('.l span') || el.querySelector('.l') || el.querySelector('.lbl'))) || null;
    var rangeTxt = ''; try { rangeTxt = (doc.querySelector('[data-dr-label]') || {}).textContent || ''; } catch (_) {}
    var max = rows.reduce(function (m, r) { return Math.max(m, r.value || 0); }, 0);
    var peak = rows.reduce(function (p, r) { return (r.value || 0) > ((p && p.value) || 0) ? r : p; }, null);
    var fmtV = function (v) { return metric === 'count' ? String(Math.round(v)) : mad(v, metric === 'basket'); };
    var body;
    if (!c.tickets && !max) body = '<div class="kpd-empty">' + esc(s.none) + '</div>';
    else {
      var step = rows.length > 16 ? Math.ceil(rows.length / 8) : 1;
      body = '<div class="kpd-sec"><h4>' + esc(B.unit === 'hour' ? s.byHour : B.unit === 'month' ? s.byMonth : s.byDay)
        + (peak && peak.value ? '<span>' + esc(s.peak + ' ' + label(peak, B.unit) + ' · ' + fmtV(peak.value)) + '</span>' : '') + '</h4>'
        + '<div class="kpd-bars">' + rows.map(function (r) {
          var hgt = max > 0 && r.value ? Math.max(3, Math.round((r.value / max) * 100)) : 0;
          return '<div class="kpd-bar' + (r === peak ? ' peak' : '') + '" style="height:' + hgt + '%" title="' + esc(label(r, B.unit) + ' · ' + (r.value == null ? '·' : fmtV(r.value))) + '"></div>';
        }).join('') + '</div><div class="kpd-axis">' + rows.map(function (r, i) { return '<span>' + (i % step === 0 ? esc(label(r, B.unit)) : '') + '</span>'; }).join('') + '</div></div>';
      if (c.items.length) {
        var qty = metric === 'count';
        body += '<div class="kpd-sec"><h4>' + esc(qty ? s.itemsQty : s.items) + '</h4>' + list(c.items.map(function (x) { return { name: x.name, v: qty ? x.qty : x.total, x: x }; }), qty ? c.items[0].qty : c.items[0].total, function (r) { return qty ? String(Math.round(r.x.qty * 100) / 100) : mad(r.x.total); }) + '</div>';
      }
      if (c.staff.length > 1 || (c.staff[0] && c.staff[0].name)) {
        body += '<div class="kpd-sec"><h4>' + esc(s.staff) + '</h4>' + list(c.staff.map(function (x) { return { name: x.name || s.noStaff, v: metric === 'count' ? x.count : x.total, x: x }; }), metric === 'count' ? Math.max.apply(null, c.staff.map(function (x) { return x.count; })) : c.staff[0].total, function (r) { return metric === 'count' ? s.tickets.replace('{n}', r.x.count) : mad(r.x.total); }) + '</div>';
      }
      if ((metric === 'revenue' || metric === 'collected') && c.pay.length) {
        var names = (st.TENDER_NAME && (st.TENDER_NAME[lang()] || st.TENDER_NAME.fr)) || {};
        body += '<div class="kpd-sec"><h4>' + esc(s.pay) + '</h4>' + list(c.pay.map(function (x) { var nm = names[x.key] || s.other; return { name: nm.charAt(0).toUpperCase() + nm.slice(1), v: x.total, x: x }; }), c.pay[0].total, function (r) { return Math.round(r.x.share * 100) + ' %'; }) + '</div>';
      }
    }
    var K = root.Kiwi;
    return K.drawer({
      title: title ? title.textContent.trim() : '',
      subtitle: s.sub.replace('{range}', rangeTxt.trim()).replace(/ · $/, ''),
      width: 520,
      body: '<div class="kpd-hero"><b>' + esc(value) + '</b>' + (delta ? '<span>' + esc(delta) + '</span>' : '') + '</div>' + body,
      foot: '<button class="kb ghost" data-dismiss style="flex:1;justify-content:center">' + esc(s.close) + '</button>',
    }) || true;
  }

  /* Lu, jamais créé : window.Kiwi appartient à interactive.js (tools/ownership-test.mjs). */
  var K = root.Kiwi;
  if (K && K.handlers) K.handlers['kpi-drill'] = function (el, arg) { return real() && METRIC[arg] ? open(el, arg) : null; };
})(typeof window !== 'undefined' ? window : globalThis);
