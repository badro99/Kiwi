(function (root) {
  'use strict';
  var copy = {
    fr: {requested:'Acompte demandé', received:'Acompte reçu', record:'Enregistrer un acompte', undo:'Annuler l’acompte reçu', amount:'Montant en MAD', method:'Mode de paiement', by:'Enregistré par', cash:'espèces', terminal:'carte TPE', transfer:'virement', other:'autre', save:'Enregistrer', cancel:'Annuler', whatsapp:'Demander confirmation WhatsApp', confirmed:'Confirmé par WhatsApp', threshold:'Seuil de groupe pour confirmation WhatsApp (vide pour désactiver)', settings:'Seuil de confirmation', message:'Bonjour, merci de confirmer votre réservation du {date} à {time} pour {size} personnes en répondant OUI.', invalid:'Veuillez renseigner un montant et votre nom.', unavailable:'Numéro de téléphone indisponible'},
    en: {requested:'Deposit requested', received:'Deposit received', record:'Record deposit', undo:'Undo received deposit', amount:'Amount in MAD', method:'Payment method', by:'Recorded by', cash:'cash', terminal:'card terminal', transfer:'bank transfer', other:'other', save:'Save', cancel:'Cancel', whatsapp:'Request WhatsApp confirmation', confirmed:'Confirmed on WhatsApp', threshold:'Group size for WhatsApp confirmation (leave empty to disable)', settings:'Confirmation threshold', message:'Hello, please confirm your booking on {date} at {time} for {size} guests by replying OUI.', invalid:'Enter an amount and your name.', unavailable:'Phone number unavailable'},
    ar: {requested:'العربون المطلوب', received:'تم استلام العربون', record:'تسجيل استلام العربون', undo:'إلغاء تسجيل العربون', amount:'المبلغ بالدرهم', method:'طريقة الدفع', by:'اسم المسجل', cash:'نقداً', terminal:'بطاقة عبر الجهاز', transfer:'تحويل بنكي', other:'أخرى', save:'حفظ', cancel:'إلغاء', whatsapp:'طلب التأكيد عبر واتساب', confirmed:'تم التأكيد عبر واتساب', threshold:'عدد أفراد المجموعة لطلب التأكيد عبر واتساب (اتركه فارغاً للتعطيل)', settings:'حد التأكيد', message:'مرحباً، يرجى تأكيد حجزكم يوم {date} الساعة {time} لعدد {size} أشخاص بالرد OUI.', invalid:'أدخل المبلغ واسمك.', unavailable:'رقم الهاتف غير متوفر'}
  };
  function threshold(value, size) { return value !== '' && +size >= (value == null ? 8 : +value) && +value !== 0; }
  function message(lang, booking) {
    var locale = lang === 'ar' ? 'ar-MA' : lang === 'en' ? 'en-GB' : 'fr-FR', opts = {timeZone:'Africa/Casablanca'};
    var date = new Date(booking.startAt);
    return (copy[lang] || copy.fr).message.replace('{date}', date.toLocaleDateString(locale, opts)).replace('{time}', date.toLocaleTimeString(locale, Object.assign({hour:'2-digit',minute:'2-digit'}, opts))).replace('{size}', String(booking.partySize));
  }
  function change(booking, deposit, now) { return Object.assign({}, booking, {deposit:deposit, updatedAt:now}); }
  if (typeof module !== 'undefined' && module.exports) { module.exports = {threshold:threshold, message:message, change:change}; return; }
  function language() { var l = root.KiwiI18n && root.KiwiI18n.getLang && root.KiwiI18n.getLang(); return copy[l] ? l : 'fr'; }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (m) { return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[m]; }); }
  function node(tag, text, cls) { var el = document.createElement(tag); el.textContent = text; if (cls) el.className = cls; return el; }
  function button(text, fn, cls) { var el = node('button', text, cls || 'kb sm'); el.type = 'button'; el.setAttribute('data-activation', 'write'); el.onclick = function (e) { e.stopPropagation(); fn(el); }; return el; }
  function css() {
    if (document.getElementById('kr-dep-css')) return;
    var s = document.createElement('style'); s.id = 'kr-dep-css';
    s.textContent = '.kr-dep{display:flex;flex-wrap:wrap;align-items:center;gap:8px;margin-top:12px}'
      + '.kr-dep [aria-pressed="true"]{background:var(--mint-soft);border-color:var(--atlas);color:var(--riad)}html[data-theme="dark"] .kr-dep [aria-pressed="true"]{color:var(--mint)}'
      + '.kr-dep-note{font-size:12px;color:var(--n-500)}.kr-dep-form{grid-template-columns:1fr 1fr}.kr-dep-form .kr-field.full{grid-column:1/-1}'
      + '@media(max-width:560px){.kr-dep-form{grid-template-columns:1fr}.kr-dep .kb{flex:1 1 auto}}';
    document.head.appendChild(s);
  }
  function update(id, patch) {
    var api = root.KiwiReservations, doc = api.get(), base = JSON.parse(JSON.stringify(doc)), now = Date.now();
    doc.bookings = doc.bookings.map(function (b) { return b.id === id ? Object.assign({}, b, patch, {updatedAt: now}) : b; });
    api.set(doc, base); api.render();
  }
  /* a modal form on the reservations kit: kr-form / kr-field / kr-form-actions */
  function formModal(title, fields, t, onSave) {
    var body = '<form class="kr-form kr-dep-form" data-deposit-form>' + fields.map(function (f) {
      return '<label class="kr-field' + (f.full ? ' full' : '') + '"><span>' + esc(f.label) + '</span>' + f.html + '</label>';
    }).join('') + '<div class="kr-form-actions"><span class="kr-form-error" data-error></span><button type="button" class="kr-btn ghost" data-cancel>' + esc(t.cancel) + '</button><button type="submit" class="kr-btn primary" data-activation="write">' + esc(t.save) + '</button></div></form>';
    var m = root.Kiwi.modal({title: title, body: body, width: 520});
    var form = m.el.querySelector('form');
    form.querySelector('[data-cancel]').onclick = function () { m.close(); };
    form.onsubmit = function (e) { e.preventDefault(); if (onSave(form)) m.close(); else form.querySelector('[data-error]').textContent = t.invalid; };
    var first = form.querySelector('input'); if (first) setTimeout(function () { try { first.focus(); } catch (_) {} }, 60);
    return m;
  }
  function editDeposit(b, expected, t) {
    var methods = ['cash', 'terminal', 'transfer', 'other'].map(function (k) { return '<option value="' + k + '">' + esc(t[k]) + '</option>'; }).join('');
    formModal(t.record, [
      {label: t.amount, html: '<input name="amount" type="number" inputmode="decimal" min="0.01" max="1000000" step="0.01" required value="' + (expected ? expected / 100 : '') + '">'},
      {label: t.method, html: '<select name="method">' + methods + '</select>'},
      {label: t.by, full: true, html: '<input name="by" maxlength="100" required autocomplete="name">'},
    ], t, function (form) {
      var cents = Math.round(Number(form.elements.amount.value) * 100), name = form.elements.by.value.trim();
      if (!cents || cents < 0 || cents > 100000000 || !name) return false;
      update(b.id, {deposit: {amountCents: cents, method: form.elements.method.value, at: Date.now(), by: name}});
      return true;
    });
  }
  function editThreshold(doc, t) {
    var api = root.KiwiReservations, v = doc.settings.largePartyThreshold == null ? 8 : doc.settings.largePartyThreshold;
    formModal(t.settings, [{label: t.threshold, full: true, html: '<input name="threshold" type="number" inputmode="numeric" min="1" max="999" value="' + esc(v) + '">'}], t, function (form) {
      var raw = form.elements.threshold.value, current = api.get(), base = JSON.parse(JSON.stringify(current));
      current.settings.largePartyThreshold = raw === '' ? '' : Math.max(1, Math.min(999, Math.round(+raw) || 8));
      current.settings.updatedAt = Date.now(); api.set(current, base); api.render();
      return true;
    });
  }
  /* Sur téléphone, les boutons d'acompte rejoignent « Modifier » sur une seule ligne qui passe à la ligne ; ailleurs ils ont leur ligne sous la réservation. */
  var narrow = typeof matchMedia === 'function' ? matchMedia('(max-width: 640px)') : null;
  function place(area) { var host = narrow && narrow.matches ? area.__row.querySelector('td.kr-act') : area.__cell; if (host && area.parentNode !== host) host.appendChild(area); }
  if (narrow && narrow.addEventListener) narrow.addEventListener('change', function () { document.querySelectorAll('.kr-dep').forEach(function (a) { if (a.__row) place(a); }); });
  function enhance() {
    var api = root.KiwiReservations, shell = document.querySelector('[data-kr-root]'); if (!api || !shell) return;
    css();
    var doc = api.get(), t = copy[language()];
    /* Le seuil de confirmation est un réglage de plus : il se range dans « Plus » de l'en-tête, avant l'action pleine. L'en-tête de CETTE page : celui du Stock déjà visité est caché plus haut dans le document. */
    var actions = (shell.closest('.dash-genpage') || document).querySelector('.genpage-head .kpg-more-items');
    if (actions && !actions.querySelector('[data-deposit-settings]')) { var s = button(t.settings, function () { editThreshold(api.get(), t); }, 'kb'); s.setAttribute('data-deposit-settings', ''); actions.appendChild(s); }
    shell.querySelectorAll('[data-kr-booking], [data-kr-edit]').forEach(function (row) {
      if (row.hasAttribute('data-deposit-ready') || row.matches('button[data-kr-edit]') && row.closest('[data-kr-booking]')) return;
      var id = row.dataset.krBooking || row.dataset.krEdit, b = doc.bookings.find(function (x) { return x.id === id; }), res = b && doc.resources.find(function (x) { return x.id === b.resourceId; });
      if (!b || !res || res.kind !== 'table') return;
      row.dataset.depositReady = '';
      var area = node('div', '', 'kr-dep'), svc = doc.services.find(function (x) { return x.id === b.serviceId; });
      var expected = b.depositExpectation ? b.depositExpectation.amountCents : Math.round((svc && svc.deposit || 0) * 100), amount = b.deposit ? b.deposit.amountCents : expected;
      area.addEventListener('click', function (e) { e.stopPropagation(); });
      if (amount) area.appendChild(node('span', (b.deposit ? t.received : t.requested) + ' · ' + (amount / 100) + ' MAD' + (b.deposit ? ' · ' + t[b.deposit.method] : ''), 'kpg-badge ' + (b.deposit ? 'good' : 'neutral')));
      area.appendChild(button(b.deposit ? t.undo : t.record, function () { if (b.deposit) update(id, {deposit: null}); else editDeposit(b, expected, t); }));
      if (threshold(doc.settings.largePartyThreshold, b.partySize)) {
        var digits = String(b.customer.phone || '').replace(/\D/g, ''); if (digits.charAt(0) === '0') digits = '212' + digits.slice(1);
        if (digits) { var link = node('a', t.whatsapp, 'kb sm'); link.href = 'https://wa.me/' + digits + '?text=' + encodeURIComponent(message(language(), b)); link.target = '_blank'; link.rel = 'noopener noreferrer'; area.appendChild(link); }
        else area.appendChild(node('span', t.unavailable, 'kr-dep-note'));
        var ok = button(t.confirmed, function () { update(id, {confirmed: !b.confirmed}); });
        ok.setAttribute('aria-pressed', b.confirmed ? 'true' : 'false'); area.appendChild(ok);
      }
      if (row.tagName === 'BUTTON') row.insertAdjacentElement('afterend', area);
      else if (row.tagName === 'TR') { var line = document.createElement('tr'), cell = document.createElement('td'); line.className = 'kr-dep-row'; cell.colSpan = row.children.length; line.appendChild(cell); row.insertAdjacentElement('afterend', line); area.__row = row; area.__cell = cell; place(area); }
      else (row.querySelector('.kr-booking-main') || row).appendChild(area);
    });
  }
  /* one pass per frame, and only while the reservations page is on screen */
  var queued = false;
  new MutationObserver(function () { if (queued || !document.querySelector('[data-kr-root]')) return; queued = true; requestAnimationFrame(function () { queued = false; enhance(); }); }).observe(document.body || document.documentElement, {childList: true, subtree: true});
})(typeof window !== 'undefined' ? window : globalThis);
