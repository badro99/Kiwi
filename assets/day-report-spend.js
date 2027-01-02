/* Rapport journalier · les dépenses du jour, pour un supermarché
 * (Ayoub, TALIBI's MARKET, 2 janvier 2027).
 *
 * Le tiroir montrait chaque sortie sans jamais en faire la somme, et ce qui est
 * payé autrement (banque, coffre, argent du patron) ne se voyait que dans
 * Dépenses. Deux choses ici, et seulement chez un supermarché :
 *   · outTotal() : sous la liste du tiroir, le total de ce qui en est sorti ;
 *   · html()     : « Dépenses du jour », tout ce qui a été payé ce jour-là, un
 *     total. Les lignes sont celles de la page Dépenses, demandées à elle
 *     (assets/expenses/index.js, « kiwi:expense-day ») : un dépôt en banque n'y
 *     est pas une dépense, un retrait complété n'y compte qu'une fois.
 * Les lignes arrivent du serveur : le rapport se dessine d'abord, puis se redessine. */
(function () {
  'use strict';
  var TXT = {
    out: { fr: 'Total sorti de la caisse', en: 'Total taken from the till', ar: 'مجموع ما خرج من الصندوق' },
    title: { fr: 'Dépenses du jour', en: 'Expenses of the day', ar: 'مصاريف اليوم' },
    total: { fr: 'Total des dépenses', en: 'Total expenses', ar: 'مجموع المصاريف' },
    none: { fr: 'Aucune dépense ce jour-là.', en: 'No expense that day.', ar: 'لا مصاريف في هذا اليوم.' },
  };
  var FRESH = 60000, known = Object.create(null);
  function say(o, lang) { return o[lang] || o.fr; }
  function market() {
    try { return String(window.KiwiStoreTemplates.currentTrade()) === 'epicerie'; } catch (_) { return false; }
  }
  function slug() { try { return window.KiwiStore.slugFor() || ''; } catch (_) { return ''; } }
  function owner() { return (window.__kiwiRole || 'owner') === 'owner'; }

  function outTotal(cash, ui) {
    var outs = ((cash && cash.movements) || []).filter(function (m) { return m && m.type === 'out'; });
    if (!outs.length || !market()) return '';
    var sum = outs.reduce(function (s, m) { return s + Math.round((+m.amount || 0) * 100); }, 0) / 100;
    return ui.row(say(TXT.out, ui.LANG()), '− ' + ui.money(sum) + ' ' + ui.CUR(), 'total');
  }

  /* Demande les lignes du jour ; le rapport se redessine seulement si elles ont changé. */
  function ask(day) {
    var key = slug() + '|' + day, had = known[key], D = window.KiwiDashboardLoader;
    if (!D || (had && Date.now() - had.at < FRESH)) return;
    known[key] = { at: Date.now(), rows: had ? had.rows : null };
    Promise.resolve(D.load('expenses')).then(function () {
      window.dispatchEvent(new CustomEvent('kiwi:expense-day', { detail: { day: day, take: function (rows, of) {
        if (of + '|' + day !== key) return;
        var was = JSON.stringify(known[key].rows); known[key] = { at: Date.now(), rows: rows };
        if (JSON.stringify(rows) !== was) document.dispatchEvent(new CustomEvent('kiwi-report-changed'));
      } } }));
    }).catch(function () {});
  }
  window.addEventListener('kiwi:expenses-changed', function () { Object.keys(known).forEach(function (k) { known[k].at = 0; }); });

  /* Deux fois le même payé le même jour : une ligne. Le plus gros d'abord. null : pas (encore) lu. */
  function lines(day) {
    var hit = market() && owner() && known[slug() + '|' + day]; if (!hit || !hit.rows) return null;
    var by = Object.create(null), out = [];
    hit.rows.forEach(function (r) {
      var label = r.title + (r.how ? ' · ' + r.how : ''), k = label.toLowerCase();
      if (!by[k]) out.push(by[k] = { label: label, cents: 0, n: 0 });
      by[k].cents += r.cents; by[k].n++;
    });
    return out.sort(function (a, b) { return b.cents - a.cents; });
  }
  function totalOf(list) { return list.reduce(function (s, x) { return s + x.cents; }, 0) / 100; }

  function html(day, ui) {
    if (!market() || !owner()) return '';
    ask(day);
    var list = lines(day), L = ui.LANG(); if (!list) return '';
    return '<div class="kdr-sec" data-kdr-spend><div class="kdr-h"><span>' + ui.esc(say(TXT.title, L)) + '</span></div>'
      + (list.length ? list.map(function (x) { return ui.row(x.label + (x.n > 1 ? ' (' + x.n + ')' : ''), ui.money(x.cents / 100) + ' ' + ui.CUR()); }).join('')
        + ui.row(say(TXT.total, L), ui.money(totalOf(list)) + ' ' + ui.CUR(), 'total')
        : '<div class="kdr-note">' + ui.esc(say(TXT.none, L)) + '</div>') + '</div>';
  }

  /* Pour l'impression et le fichier (assets/day-report-export.js) : [libellé, montant], total en dernier. */
  function table(day) {
    var list = lines(day); if (!list || !list.length) return [];
    return list.map(function (x) { return [x.label, x.cents / 100]; }).concat([[TXT.total.fr, totalOf(list)]]);
  }

  if (window.KiwiDayReport) window.KiwiDayReport.spend = { outTotal: outTotal, html: html, table: table };
})();
