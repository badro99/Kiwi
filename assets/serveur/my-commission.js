/* ═══════════════════════════════════════════════════════════
 * Kiwi · app employé › « Mes ventes »
 * ---------------------------------------------------------------------------
 * Le vendeur payé à la commission voit, sous ses heures, ce qu'il a vendu ce
 * mois et la commission que ça lui fait, aux mêmes chiffres que le propriétaire
 * dans Équipe › Commissions (GET /api/employee?view=commission,
 * functions/api/employee/_commission.js).
 *
 * Chargé par assets/employee-live.js seulement quand le sondage annonce la
 * carte (`sellerCommission` : l'option du commerce est allumée et la fiche du
 * vendeur a un taux). Relu au plus toutes les cinq minutes ; si l'option
 * s'éteint, la carte s'en va. Rien n'est calculé ici.
 * tools/employee-commission-test.mjs
 * ═══════════════════════════════════════════════════════════ */
(function () {
  'use strict';
  if (window.KiwiMyCommission) return;
  var EVERY = 5 * 60e3, last = 0, busy = false;
  var WORDS = {
    fr: { title: 'Mes ventes · ce mois', commission: 'Commission', net: 'Ventes nettes', tickets: 'Tickets', rate: 'Taux', mad: 'MAD' },
    en: { title: 'My sales · this month', commission: 'Commission', net: 'Net sales', tickets: 'Tickets', rate: 'Rate', mad: 'MAD' },
    ar: { title: 'مبيعاتي · هذا الشهر', commission: 'العمولة', net: 'صافي المبيعات', tickets: 'التذاكر', rate: 'النسبة', mad: 'درهم' },
  };
  function words() {
    var l = String((document.documentElement && document.documentElement.lang) || 'fr').slice(0, 2);
    return WORDS[l] || WORDS.fr;
  }
  function esc(s) { return String(s).replace(/[&<>"']/g, function (c) { return '&#' + c.charCodeAt(0) + ';'; }); }
  function money(cents) {
    var n = Math.round(Number(cents) || 0) / 100;
    return new Intl.NumberFormat('fr-FR', { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 }).format(n);
  }
  function rateText(rate, lang) {
    var r = String(Math.round((Number(rate) || 0) * 100) / 100);
    return lang === 'ar' ? r + '٪' : lang === 'en' ? r + '%' : r + ' %';
  }

  function remove() {
    var card = document.getElementById('kg-my-commission');
    if (card && card.remove) card.remove();
  }
  function draw(d) {
    var hours = document.getElementById('kg-hours-card');
    if (!hours || !d || !d.ok || !d.rated) { remove(); return; }
    var w = words(), lang = String((document.documentElement && document.documentElement.lang) || 'fr').slice(0, 2);
    var card = document.getElementById('kg-my-commission');
    if (!card) {
      card = document.createElement('div');
      card.className = 'kg-card kg-hours kg-my-commission';
      card.setAttribute('id', 'kg-my-commission');
      card.id = 'kg-my-commission';
      hours.after(card);
    }
    /* Seuls les chiffres sont isolés de gauche à droite : « درهم » suit le sens de la page. */
    var tile = function (num, unit, label, first) {
      return '<div class="kg-hours-tile' + (first ? ' is-today' : '') + '"><div class="kg-hours-num"><span dir="ltr">' + esc(num) + '</span>' + (unit ? ' ' + esc(unit) : '') + '</div><div class="kg-hours-label">' + esc(label) + '</div></div>';
    };
    card.innerHTML = '<div class="kg-hours-head"><div class="kg-eyebrow">' + esc(w.title) + '</div>'
      + '<span class="kg-hours-label">' + esc(w.rate) + ' <span dir="ltr">' + esc(rateText(d.rate, lang)) + '</span></span></div>'
      + '<div class="kg-hours-grid">'
      + tile(money(d.commissionCents), w.mad, w.commission, true)
      + tile(money(d.netCents), w.mad, w.net)
      + tile(String(Number(d.tickets) || 0), '', w.tickets)
      + '</div>';
  }
  function load() {
    if (busy) return;
    busy = true; last = Date.now();
    var f = window.fetch || (typeof fetch === 'function' ? fetch : null);
    if (!f) { busy = false; return; }
    Promise.resolve()
      .then(function () { return f('/api/employee?view=commission', { credentials: 'same-origin', cache: 'no-store', headers: { Accept: 'application/json' } }); })
      .then(function (r) { return r && r.ok ? r.json() : null; })
      .then(function (d) { if (d) draw(d); })
      .catch(function () {})
      .then(function () { busy = false; });
  }
  document.addEventListener('kiwi-employee-data', function (e) {
    var d = e && e.detail;
    if (!d || !d.sellerCommission) { remove(); return; }
    if (Date.now() - last >= EVERY) load();
  });
  window.KiwiMyCommission = { refresh: load };
  load();
})();
