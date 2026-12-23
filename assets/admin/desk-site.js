/* assets/admin/desk-site.js · « Site », quelle page amène des commerçants (21 déc. 2026).
   Les totaux de functions/api/site-event.js : visites et boutons par page, sans rien sur le visiteur.
   Une page en tête parce qu'elle fait écrire ou essayer, pas parce qu'elle est lue. */
(function () {
  'use strict';
  var D = window.KiwiDesk; if (!D) return;
  var t = D.t, esc = D.esc, RANGES = [['7', '7 jours'], ['30', '30 jours'], ['90', '90 jours']];
  function num(n) { return Number(n || 0).toLocaleString({ fr: 'fr-FR', en: 'en-GB', ar: 'ar-MA-u-nu-latn' }[D.lang()]).replace(/\u202f/g, '\u00a0'); }
  function rows(S) {
    return Object.keys(S.pages || {}).map(function (p) {
      var c = S.pages[p], talk = (c.whatsapp || 0) + (c.demo || 0) + (c.call || 0);
      return { page: p, view: c.view || 0, talk: talk, trial: c.trial || 0, tried: c['try'] || 0, sent: c['demo-sent'] || 0, did: talk + (c.trial || 0) + (c['try'] || 0) };
    }).sort(function (a, b) { return b.did - a.did || b.view - a.view; });
  }
  function sum(l, k) { return l.reduce(function (n, r) { return n + r[k]; }, 0); }
  D.page('site', {
    kind: 'flow', filter: '30',
    load: async function (S) { var j = await D.api('/site-counts?days=' + encodeURIComponent(S.filter)); S.ready = j.ready; S.since = j.since; S.pages = j.pages || {}; },
    verdict: function (S) {
      if (!S.pages) return esc(t('Lecture en cours…')); if (S.ready === false) return esc(t('Le compteur du site attend la base')); var l = rows(S), n = sum(l, 'did');
      return esc(!l.length ? t('Aucune visite comptée pour le moment') : D.many(n, '{n} clic pour écrire, essayer ou s’inscrire', '{n} clics pour écrire, essayer ou s’inscrire'));
    },
    lede: function (S) {
      if (S.ready === false) return esc(t('Appliquez la migration 0048 : les visites se comptent dès ce moment.')); var l = rows(S), v = sum(l, 'view'), sent = sum(l, 'sent');
      return v ? esc(D.comma([D.many(v, '{n} page vue', '{n} pages vues'), sent && D.many(sent, '{n} demande de démo envoyée', '{n} demandes de démo envoyées')])) : '';
    },
    filters: function () { return RANGES.map(function (r) { return { id: r[0], label: t(r[1]) }; }); },
    flow: function (S) {
      var l = rows(S); if (!l.length) return '<div class="dk-empty"><p>' + esc(S.ready === false ? '' : t('Les chiffres arrivent avec les premières visites.')) + '</p></div>';
      var cols = [['view', 'Visites'], ['talk', 'Contact'], ['trial', 'Essai gratuit'], ['tried', 'Caisse d’essai']];
      return '<table class="dk-visits"><thead><tr><th>' + esc(t('Page')) + '</th>' + cols.map(function (c) { return '<th>' + esc(t(c[1])) + '</th>'; }).join('') + '<th>' + esc(t('Sur 100 visites')) + '</th></tr></thead><tbody>'
        + l.map(function (r) { return '<tr data-key="s-' + esc(r.page) + '"><th scope="row">' + (r.page === 'autre' ? esc(t('Autres pages')) : '<a href="' + esc(r.page) + '" target="_blank" rel="noopener"><bdi>' + esc(r.page) + '</bdi></a>') + '</th>' + cols.map(function (c) { return '<td><small>' + esc(t(c[1])) + '</small>' + num(r[c[0]]) + '</td>'; }).join('') + '<td><small>' + esc(t('Sur 100 visites')) + '</small>' + (r.view >= 20 ? num(Math.round(r.did / r.view * 100)) : '·') + '</td></tr>'; }).join('')
        + '</tbody></table><p class="dk-quiet">' + esc(t('« Contact » réunit WhatsApp, la demande de démo et l’appel. Sous vingt visites, le rapport ne veut rien dire : il reste vide.')) + '</p>';
    }
  });
})();
