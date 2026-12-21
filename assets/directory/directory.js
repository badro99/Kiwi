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
  var F = form.elements;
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

  function value(f) { return f ? String(f.value || '').trim() : ''; }
  function render() {
    var trade = F.trade, city = F.city;
    if (nameEl) nameEl.textContent = value(F.name) || namePh;
    if (metaEl) metaEl.textContent = (optionText(trade) || metaPh[0]) + ' · ' + (optionText(city) || metaPh[1] || '');
    if (descEl) { var d = value(F.description); descText.textContent = d; descEl.hidden = !d; }
    if (addrSlot) {
      var a = value(F.address), c = optionText(city);
      addrSlot.textContent = a ? '' : addrPh;
      if (a) {
        var b = document.createElement('bdi');
        b.textContent = a;
        addrSlot.appendChild(b);
        if (c) addrSlot.appendChild(document.createTextNode(sep + c));
      }
    }
    if (phoneRow) phoneRow.hidden = !(value(F.phone) && F.showPhone && F.showPhone.checked);
    if (webRow) webRow.hidden = !value(F.website);
    if (tile && trade) {
      var o = trade.options[trade.selectedIndex];
      var ic = (o && o.getAttribute('data-icon-key')) || 'storefront';
      var ms = tile.querySelector('.ms');
      if (ms) ms.className = ms.className.replace(/\bms--[a-z0-9_]+/, 'ms--' + ic);
    }
    card.classList.toggle('is-live', !!value(F.name));
  }
  /* Le logo facultatif : réduit à 512 px (WebP, sinon PNG) avant l'envoi,
   * montré dans la tuile du champ et dans l'aperçu. Sans createImageBitmap ou
   * DataTransfer, le fichier part tel quel et le serveur le vérifie. */
  var logoIn = form.querySelector('[data-logo-input]');
  var field = logoIn ? logoIn.closest('.dir-logo-field') : null;
  var thumb = field ? field.querySelector('[data-logo-thumb]') : null, cta = field ? field.querySelector('[data-logo-cta]') : null;
  var clearBtn = field ? field.querySelector('[data-logo-clear]') : null;
  var thumbIcon = thumb ? thumb.innerHTML : '', ctaText = cta ? cta.textContent : '', url = '';
  function showLogo(file) {
    if (url) { URL.revokeObjectURL(url); url = ''; }
    if (file) url = URL.createObjectURL(file);
    var img = function () { var i = document.createElement('img'); i.src = url; i.alt = ''; return i; };
    if (thumb) { thumb.textContent = ''; if (url) thumb.appendChild(img()); else thumb.innerHTML = thumbIcon; }
    if (tile) {
      tile.classList.toggle('has-img', !!url);
      var old = tile.querySelector('img'); if (old) old.remove();
      var ms = tile.querySelector('.ms'); if (ms) ms.hidden = !!url;
      if (url) tile.appendChild(img());
    }
    if (cta) cta.textContent = url ? (cta.getAttribute('data-change') || ctaText) : ctaText;
    if (clearBtn) clearBtn.hidden = !url;
    if (field) field.classList.toggle('has-logo', !!url);
  }
  function shrink(file) {
    if (!window.createImageBitmap || !window.DataTransfer) return Promise.resolve(file);
    return createImageBitmap(file).then(function (bmp) {
      var k = Math.min(1, 512 / Math.max(bmp.width, bmp.height));
      if (k === 1 && file.size <= 300 * 1024) return file;
      var c = document.createElement('canvas');
      c.width = Math.max(1, Math.round(bmp.width * k)); c.height = Math.max(1, Math.round(bmp.height * k));
      c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
      return new Promise(function (done) {
        c.toBlob(function (b) {
          done(b && b.size < file.size ? new File([b], 'logo.' + (b.type === 'image/webp' ? 'webp' : 'png'), { type: b.type }) : file);
        }, 'image/webp', 0.9);
      });
    }).catch(function () { return file; });
  }
  if (logoIn) {
    logoIn.addEventListener('change', function () {
      var f = logoIn.files && logoIn.files[0];
      if (!f) { showLogo(null); return; }
      if (!/^image\/(png|jpeg|webp)$/.test(f.type)) { logoIn.value = ''; showLogo(null); logoIn.setAttribute('aria-invalid', 'true'); return; }
      logoIn.removeAttribute('aria-invalid');
      showLogo(f);
      shrink(f).then(function (small) {
        if (small === f) return;
        try { var dt = new DataTransfer(); dt.items.add(small); logoIn.files = dt.files; } catch (_) {}
      });
    });
    if (clearBtn) clearBtn.addEventListener('click', function () { logoIn.value = ''; showLogo(null); logoIn.focus(); });
  }
  form.addEventListener('input', render);
  form.addEventListener('change', render);
  render();
})();
