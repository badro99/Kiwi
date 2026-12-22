/* Les outils gratuits du site (/fr/outils/…, tools/site-topic-pages.mjs).
 * Tout se passe dans la page : aucune requête, aucun stockage. Les mots
 * viennent de data-ui. Test : tools/site-tools-browser-test.mjs. */
(function () {
  'use strict';
  var form = document.querySelector('[data-tool]');
  if (!form) return;
  var ui = JSON.parse(form.getAttribute('data-ui')), locale = form.getAttribute('data-locale');
  var $ = function (s) { return form.querySelector(s); }, $$ = function (s) { return Array.prototype.slice.call(form.querySelectorAll(s)); };
  var val = function (n) { var e = form.elements[n]; return e ? String(e.value || '') : ''; };

  /* « 1 250,50 », « 1,250.50 », « ١٢٥٠ » : le dernier séparateur suivi d'une ou
     deux décimales est la virgule, les autres rangent les milliers. */
  function num(raw) {
    var s = String(raw).replace(/[٠-٩]/g, function (d) { return d.charCodeAt(0) - 1632; }).replace(/٫/g, '.').replace(/[\s\u00a0\u202f٬']/g, '').replace(/[^\d.,]/g, '');
    var m = /[.,](\d{1,2})$/.exec(s), whole = m ? s.slice(0, m.index) : s;
    var n = parseFloat(whole.replace(/[.,]/g, '') + (m ? '.' + m[1] : ''));
    return isFinite(n) ? n : 0;
  }
  function fmt(cents, digits) {
    return (cents / 100).toLocaleString(locale === 'en' ? 'en-US' : 'fr-FR', { minimumFractionDigits: digits, maximumFractionDigits: digits }).replace(/\u202f/g, '\u00a0');
  }

  var TOOLS = {
    ice: function () {
      var raw = val('ice').replace(/[٠-٩]/g, function (d) { return d.charCodeAt(0) - 1632; }).replace(/[\s.\-]/g, '');
      var digits = raw.replace(/\D/g, ''), say = $('.tool-say'), bad = raw !== digits, r = 0, state = '', text = '';
      $$('.ice-parts span').forEach(function (e, i) { e.textContent = digits[i] || ''; });
      for (var i = 0; i < digits.length; i++) r = (r * 10 + +digits[i]) % 97;
      if (bad) { state = 'bad'; text = ui.digits; }
      else if (digits.length > 15) { state = 'bad'; text = ui.length; }
      else if (digits.length === 15) { state = r === 0 && !/^0+$/.test(digits) ? 'good' : 'bad'; text = state === 'good' ? ui.valid : ui.checksum; }
      else if (digits.length) text = ui.count.replace('{n}', digits.length);
      form.setAttribute('data-state', state);
      if (say.textContent !== text) say.textContent = text;
    },
    vat: function () {
      var other = val('rate') === 'other', custom = $('[data-custom]');
      custom.hidden = !other;
      var rate = other ? num(val('custom')) : +val('rate'), cents = Math.round(num(val('amount')) * 100);
      /* Le montant tapé reste tel quel ; la TVA est la différence, donc les
         trois lignes tombent toujours juste. */
      var ht = val('from') === 'ttc' ? Math.round(cents / (1 + rate / 100)) : cents;
      var ttc = val('from') === 'ttc' ? cents : Math.round(cents * (1 + rate / 100));
      [ht, ttc - ht, ttc].forEach(function (v, i) { $('[data-out="' + i + '"]').textContent = fmt(v, 2); });
    },
    cost: function () {
      var n = function (k) { return num(val(k)); };
      var theirs, kiwi;
      theirs = n('upfront') + n('hardware') + n('monthly') * 24 + n('upkeep') * 2 + n('fee') / 100 * n('sales') * 24;
      var plan = val('plan').split(':').map(Number), yearly = plan[1] > 0;
      var year = $('[name="billing"][value="year"]'); year.disabled = !yearly;
      if (!yearly && year.checked) $('[name="billing"][value="month"]').checked = true;
      kiwi = (val('billing') === 'year' && yearly ? plan[1] * 2 : plan[0] * 24) + n('extra');
      theirs = Math.round(theirs); kiwi = Math.round(kiwi);
      var top = Math.max(theirs, kiwi, 1), diff = theirs - kiwi;
      $('[data-out="theirs"]').textContent = fmt(theirs * 100, 0); $('[data-out="kiwi"]').textContent = fmt(kiwi * 100, 0);
      $('[data-bar="theirs"]').style.width = theirs / top * 100 + '%'; $('[data-bar="kiwi"]').style.width = kiwi / top * 100 + '%';
      $('[data-say]').textContent = !theirs ? ui.empty : !diff ? ui.same : (diff > 0 ? ui.less : ui.more).replace('{n}', '\u2066' + fmt(Math.abs(diff) * 100, 0) + '\u2069');
    },
    book: function () {
      var per = form.elements.perCustomer.checked, cols = per ? ui.cols : ui.colsAll, sheet = $('[data-sheet]');
      var el = function (tag, text, cls) { var e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; };
      sheet.textContent = '';
      sheet.setAttribute('data-rows', val('rows'));
      var head = el('div', '', 'sheet-head'); head.appendChild(el('b', val('shop').trim() || ui.shopHint)); head.appendChild(el('span', ui.title)); sheet.appendChild(head);
      if (per) { var who = el('div', '', 'sheet-who'); who.appendChild(el('span', ui.customerName)); who.appendChild(el('span', ui.phone)); sheet.appendChild(who); }
      var table = el('table'), tr = el('tr'), thead = el('thead'), body = el('tbody');
      cols.forEach(function (c) { tr.appendChild(el('th', c)); }); thead.appendChild(tr); table.appendChild(thead);
      for (var i = 0; i < +val('rows'); i++) { var row = el('tr'); cols.forEach(function () { row.appendChild(el('td')); }); body.appendChild(row); }
      table.appendChild(body); sheet.appendChild(table);
    },
  };
  var name = form.getAttribute('data-tool'), run = TOOLS[name];
  form.addEventListener('input', run);
  form.addEventListener('change', run);
  form.addEventListener('submit', function (e) { e.preventDefault(); run(); if (name === 'book') window.print(); });
  form.classList.add('is-on');
  run();
})();
