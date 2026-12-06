/* Annuaire Kiwi · l'aperçu vivant du formulaire d'inscription.
 *
 * La page /annuaire/ajouter/ rend côté serveur une fiche d'aperçu
 * ([data-dir-preview]) à côté du formulaire. Ce script la remplit pendant que
 * le commerce écrit : nom, métier et ville, adresse, présentation, et les
 * lignes « Appeler » / « Site web » quand elles seront visibles. Rien n'est
 * envoyé ni gardé : sans ce script, la page et le formulaire marchent pareil.
 * Aucune variable globale. */
(function () {
  'use strict';
  var card = document.querySelector('[data-dir-preview]');
  var form = document.querySelector('.dir-form');
  if (!card || !form) return;
  var field = function (name) { return form.elements[name]; };
  var slot = function (attr) { return card.querySelector('[' + attr + ']'); };
  var optionText = function (select) {
    var o = select && select.options[select.selectedIndex];
    return o && o.value ? o.textContent : '';
  };
  var nameEl = slot('data-p-name'), metaEl = slot('data-p-meta'), descEl = slot('data-p-desc');
  var addrRow = slot('data-p-addr'), phoneRow = slot('data-p-phone'), webRow = slot('data-p-web');
  var tile = slot('data-p-tile');
  var namePh = card.getAttribute('data-placeholder') || '';
  var metaPh = (card.getAttribute('data-meta-placeholder') || ' · ').split(' · ');
  var addrSlot = addrRow ? addrRow.querySelector('span') : null;
  var addrPh = addrSlot ? addrSlot.textContent : '';
  /* Le texte du commerce s'isole dans un <bdi> (un nom latin dans une page
   * arabe), et l'adresse se lit « adresse، ville » en arabe. */
  var sep = document.documentElement.lang === 'ar' ? '، ' : ', ';
  var descText = descEl ? (descEl.querySelector('bdi') || descEl) : null;

  function value(name) { var f = field(name); return f ? String(f.value || '').trim() : ''; }
  function render() {
    var trade = field('trade'), city = field('city');
    if (nameEl) nameEl.textContent = value('name') || namePh;
    if (metaEl) metaEl.textContent = (optionText(trade) || metaPh[0]) + ' · ' + (optionText(city) || metaPh[1] || '');
    if (descEl) { var d = value('description'); descText.textContent = d; descEl.hidden = !d; }
    if (addrSlot) {
      var a = value('address'), c = optionText(city);
      addrSlot.textContent = a ? '' : addrPh;
      if (a) {
        var b = document.createElement('bdi');
        b.textContent = a;
        addrSlot.appendChild(b);
        if (c) addrSlot.appendChild(document.createTextNode(sep + c));
      }
    }
    if (phoneRow) phoneRow.hidden = !(value('phone') && field('showPhone') && field('showPhone').checked);
    if (webRow) webRow.hidden = !value('website');
    if (tile && trade) {
      var o = trade.options[trade.selectedIndex];
      var ic = (o && o.getAttribute('data-icon')) || 'storefront';
      var ms = tile.querySelector('.ms');
      if (ms) ms.style.setProperty('--ms', 'url(/assets/icons/material/' + ic + '.svg)');
    }
    card.classList.toggle('is-live', !!value('name'));
  }
  form.addEventListener('input', render);
  form.addEventListener('change', render);
  render();
})();
