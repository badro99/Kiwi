/* Rapport journalier › « Partager sur WhatsApp » : le résumé du jour, envoyé à
 * la main. Le patron (ou son associé) veut les chiffres du soir sur son
 * téléphone ; Kiwi n'a pas d'API WhatsApp payante, et l'ancien interrupteur
 * « résumé WhatsApp » n'envoyait rien. Ici, rien ne part tout seul :
 *   · le bouton ouvre wa.me avec un texte déjà rédigé (magasin, jour, net,
 *     comparaison, tickets, ticket moyen, écart de caisse s'il est connu,
 *     journée clôturée ou non) ;
 *   · c'est WhatsApp qui demande à qui l'envoyer ; aucun numéro n'est stocké ;
 *   · le texte vient du modèle que day-report-dash.js publie après chaque
 *     rendu (KiwiReportPage.model, évènement kiwi:report-model) : rien n'est
 *     recalculé, ce sont les chiffres affichés à l'écran ;
 *   · une journée sans vente n'a pas de bouton.
 * Chargé par pages/dashboard-loader.js après le chargement de la page. */
(function (root) {
  'use strict';
  var T = {
    fr: { btn: 'WhatsApp', title: 'Ouvre WhatsApp avec le résumé du jour. Vous choisissez à qui l’envoyer.', head: 'Rapport du {day}', net: 'Net du jour', txns: 'Tickets', basket: 'Ticket moyen', from: 'Envoyé depuis Kiwi' },
    en: { btn: 'WhatsApp', title: 'Opens WhatsApp with the day summary. You choose who gets it.', head: 'Report for {day}', net: 'Net for the day', txns: 'Tickets', basket: 'Average ticket', from: 'Sent from Kiwi' },
    ar: { btn: 'واتساب', title: 'يفتح واتساب مع ملخص اليوم. أنت تختار لمن ترسله.', head: 'تقرير {day}', net: 'صافي اليوم', txns: 'التذاكر', basket: 'متوسط التذكرة', from: 'أُرسل من Kiwi' },
  };

  /* pure: the message for one published model */
  function summary(m, store, lang) {
    var s = T[lang] || T.fr;
    if (!m || m.empty || !m.netText) return '';
    var unit = function (v, u) { return v + (u ? ' ' + u : ''); };
    var lines = [];
    lines.push((store ? store + ' · ' : '') + s.head.replace('{day}', m.dayLabel || m.day || ''));
    var d = m.netDelta && m.netDelta.text ? ' (' + m.netDelta.text + ' ' + (m.netDelta.note || '') + ')' : '';
    lines.push(s.net + ' : ' + unit(m.netText, m.unit) + d.replace(/\s+\)$/, ')'));
    (Array.isArray(m.tiles) ? m.tiles : []).forEach(function (t) {
      if (!t || t.value == null || t.value === '') return;
      var label = t.key === 'txns' ? s.txns : t.key === 'basket' ? s.basket : t.label;
      lines.push(label + ' : ' + unit(t.value, t.unit));
    });
    if (m.status) lines.push(m.status);
    lines.push('', s.from);
    return lines.join('\n');
  }
  function link(text) { return 'https://wa.me/?text=' + encodeURIComponent(text); }
  if (typeof module !== 'undefined' && module.exports) { module.exports = { summary: summary, link: link, T: T }; return; }

  var doc = root.document;
  var esc = function (v) { return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var lang = function () { try { var l = root.KiwiI18n && root.KiwiI18n.getLang && root.KiwiI18n.getLang(); return T[l] ? l : 'fr'; } catch (_) { return 'fr'; } };
  var store = function () { try { var v = root.KiwiVenue && root.KiwiVenue.getCurrentVenueData && root.KiwiVenue.getCurrentVenueData(); return (v && v.name) || ''; } catch (_) { return ''; } };

  function paint() {
    var page = root.KiwiReportPage, m = page && page.model && page.model();
    var navs = doc.querySelectorAll('.kdr-nav'), nav = navs[navs.length - 1];
    if (!nav) return;
    var old = nav.querySelector('[data-kdr-wa]');
    var text = summary(m, store(), lang());
    var print = nav.querySelector('[data-kdr="print"]');
    if (!text || !print) { if (old) old.remove(); return; }
    var s = T[lang()];
    if (!old) {
      print.insertAdjacentHTML('afterend', '<a class="kdr-btn kdr-wa" data-kdr-wa target="_blank" rel="noopener" title="' + esc(s.title) + '"><img src="assets/icons/material/share.svg" alt=""><span>' + esc(s.btn) + '</span></a>');
      old = nav.querySelector('[data-kdr-wa]');
    }
    old.setAttribute('href', link(text));
  }
  function css() {
    if (doc.getElementById('kdr-wa-css')) return;
    var st = doc.createElement('style'); st.id = 'kdr-wa-css';
    st.textContent = '.kdr-btn.kdr-wa{display:inline-flex;align-items:center;gap:6px;text-decoration:none;color:inherit}.kdr-btn.kdr-wa img{width:16px;height:16px;opacity:.75}html[data-theme="dark"] .kdr-btn.kdr-wa img{filter:invert(1)}';
    doc.head.appendChild(st);
  }
  css();
  root.addEventListener('kiwi:report-model', function () { try { paint(); } catch (_) {} });
  paint();
})(typeof window !== 'undefined' ? window : globalThis);
