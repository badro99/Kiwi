(function () {
  'use strict';

  /* ────────────── Langues ────────────── */
  var T = {
    fr: {
      title: 'Espace comptable', loading: 'Chargement des livres…', month: 'Mois', prevMonth: 'Mois précédent', nextMonth: 'Mois suivant',
      readonly: 'Lecture seule.', readonlyNote: 'Vous consultez les livres de ce magasin. Rien ne peut être modifié depuis cet espace.',
      retry: 'Réessayer', offline: 'Vous êtes hors ligne. Les chiffres affichés ne sont peut-être plus à jour.', offlineTitle: 'Hors ligne',
      offlineSub: 'Impossible de joindre Kiwi. Vérifiez votre connexion puis réessayez.',
      unavailableTitle: 'Service momentanément indisponible', unavailableSub: 'Les livres ne peuvent pas être lus pour le moment. Réessayez dans un instant.',
      limitedTitle: 'Trop d\'essais', limitedSub: 'Patientez quelques minutes avant de rouvrir le lien.',
      revokedTitle: 'Ce lien a été désactivé', revokedSub: 'Le propriétaire du magasin a retiré cet accès. Demandez-lui de vous envoyer un nouveau lien.',
      expiredTitle: 'Ce lien a expiré', expiredSub: 'Demandez au propriétaire du magasin de vous envoyer un nouveau lien.',
      invalidTitle: 'Lien invalide', invalidSub: 'Ouvrez le lien complet que votre client vous a envoyé, ou demandez-lui un nouveau lien.',
      emptyTitle: 'Aucune donnée ce mois-ci', emptySub: 'Aucune vente, facture ou session de caisse n\'est enregistrée sur cette période. Choisissez un autre mois.',
      total: 'Total net encaissé', count: 'Ventes', countSub: 'tickets', refunds: 'Remboursements', voids: 'Ventes annulées', voidsSub: 'hors total', tips: 'Pourboires (hors total)',
      byMethod: 'Par mode de paiement', byMethodSub: 'Net des remboursements. Un ticket réglé en plusieurs modes est réparti.',
      daily: 'Journal par jour', dailySub: 'Jour d\'activité : de {h}:00 à {h}:00 le lendemain.', day: 'Jour', tickets: 'Tickets', gross: 'Brut', discounts: 'Remises', net: 'Net', total2: 'Total',
      adjust: 'Remboursements et annulations', refundsList: 'Remboursements', voidsList: 'Ventes annulées (sorties des totaux)', date: 'Date', time: 'Heure', ref: 'Pièce', method: 'Mode', amount: 'Montant', reason: 'Motif', none: 'Aucun',
      invoices: 'Factures émises', invoicesSub: 'Montants en dirhams, tels qu\'imprimés sur la facture.', number: 'N°', customer: 'Client', ice: 'ICE', ht: 'HT', tva: 'TVA', ttc: 'TTC', rate: 'Taux',
      vat: 'TVA d\'après les factures émises', vatNote: 'Les tickets de caisse ne portent pas de taux de TVA : seule la TVA des factures est indiquée.',
      session: 'Session de caisse', cash: 'Caisse et clôtures Z', cashSub: 'Sessions de caisse et rapprochement des clôtures avec les ventes du serveur.', register: 'Caisse', opening: 'Fond', moves: 'Mouvements', expected: 'Attendu', counted: 'Compté', gap: 'Écart', open: 'Ouverte',
      zTitle: 'Clôtures Z', reported: 'Déclaré', server: 'Serveur', status: 'Statut', matched: 'Concordant', mismatch: 'À vérifier',
      detail: 'Détail des ventes', detailMore: 'Les {n} premières lignes sur {t}. Le fichier CSV contient tout.', kind: 'Type', sale: 'Vente', refund: 'Remboursement', channel: 'Canal', tip: 'Pourboire',
      exports: 'Exports CSV', exportHint: 'Séparateur point-virgule, virgule décimale, ouverture directe dans Excel.', exJournal: 'Journal des ventes', exInvoices: 'Factures', exCash: 'Caisse et Z',
      notRecorded: 'Non enregistré pour ce magasin.', sectionDown: 'Section momentanément indisponible.', truncated: 'Résultat tronqué : choisissez une période plus courte.',
      footer: 'Accès {who} · valable jusqu\'au {date}', accessDefault: 'comptable',
      methods: { cash: 'Espèces', card: 'Carte', transfer: 'Virement', cheque: 'Chèque', tap: 'Sans contact', qr: 'QR', wallet: 'Portefeuille', credit: 'Avoir', delivery: 'Livraison', split: 'Mixte' },
      reasons: { onboarding: 'Prise en main', imprimante: 'Imprimante', formation: 'Formation', doublon: 'Doublon', installation: 'Installation', autre: 'Autre' }
    },
    en: {
      title: 'Accountant portal', loading: 'Loading the books…', month: 'Month', prevMonth: 'Previous month', nextMonth: 'Next month',
      readonly: 'Read only.', readonlyNote: 'You are viewing this store\'s books. Nothing can be changed from this space.',
      retry: 'Try again', offline: 'You are offline. The figures shown may be out of date.', offlineTitle: 'Offline',
      offlineSub: 'Kiwi cannot be reached. Check your connection and try again.',
      unavailableTitle: 'Service temporarily unavailable', unavailableSub: 'The books cannot be read right now. Try again in a moment.',
      limitedTitle: 'Too many attempts', limitedSub: 'Wait a few minutes before opening the link again.',
      revokedTitle: 'This link has been disabled', revokedSub: 'The store owner removed this access. Ask them to send you a new link.',
      expiredTitle: 'This link has expired', expiredSub: 'Ask the store owner to send you a new link.',
      invalidTitle: 'Invalid link', invalidSub: 'Open the full link your client sent you, or ask them for a new one.',
      emptyTitle: 'No data this month', emptySub: 'No sale, invoice or cash session is recorded for this period. Pick another month.',
      total: 'Net takings', count: 'Sales', countSub: 'tickets', refunds: 'Refunds', voids: 'Voided sales', voidsSub: 'not in totals', tips: 'Tips (not in total)',
      byMethod: 'By payment method', byMethodSub: 'Net of refunds. A ticket paid with several methods is split.',
      daily: 'Daily journal', dailySub: 'Business day: from {h}:00 to {h}:00 the next day.', day: 'Day', tickets: 'Tickets', gross: 'Gross', discounts: 'Discounts', net: 'Net', total2: 'Total',
      adjust: 'Refunds and voids', refundsList: 'Refunds', voidsList: 'Voided sales (excluded from totals)', date: 'Date', time: 'Time', ref: 'Receipt', method: 'Method', amount: 'Amount', reason: 'Reason', none: 'None',
      invoices: 'Issued invoices', invoicesSub: 'Amounts in dirhams, as printed on the invoice.', number: 'No.', customer: 'Customer', ice: 'ICE', ht: 'Excl. VAT', tva: 'VAT', ttc: 'Incl. VAT', rate: 'Rate',
      vat: 'VAT from issued invoices', vatNote: 'Till receipts carry no VAT rate: only the VAT on invoices is shown.',
      session: 'Cash session', cash: 'Cash and Z closings', cashSub: 'Cash sessions and the reconciliation of closings against the server\'s sales.', register: 'Register', opening: 'Float', moves: 'Movements', expected: 'Expected', counted: 'Counted', gap: 'Gap', open: 'Open',
      zTitle: 'Z closings', reported: 'Reported', server: 'Server', status: 'Status', matched: 'Matched', mismatch: 'To check',
      detail: 'Sales detail', detailMore: 'First {n} lines of {t}. The CSV file holds everything.', kind: 'Type', sale: 'Sale', refund: 'Refund', channel: 'Channel', tip: 'Tip',
      exports: 'CSV exports', exportHint: 'Semicolon separated, decimal comma, opens directly in Excel.', exJournal: 'Sales journal', exInvoices: 'Invoices', exCash: 'Cash and Z',
      notRecorded: 'Not recorded for this store.', sectionDown: 'Section temporarily unavailable.', truncated: 'Result truncated: choose a shorter period.',
      footer: 'Access {who} · valid until {date}', accessDefault: 'accountant',
      methods: { cash: 'Cash', card: 'Card', transfer: 'Transfer', cheque: 'Cheque', tap: 'Contactless', qr: 'QR', wallet: 'Wallet', credit: 'Store credit', delivery: 'Delivery', split: 'Mixed' },
      reasons: { onboarding: 'Onboarding', imprimante: 'Printer', formation: 'Training', doublon: 'Duplicate', installation: 'Installation', autre: 'Other' }
    },
    ar: {
      title: 'فضاء المحاسب', loading: 'جارٍ تحميل الدفاتر…', month: 'الشهر', prevMonth: 'الشهر السابق', nextMonth: 'الشهر التالي',
      readonly: 'للقراءة فقط.', readonlyNote: 'أنت تطّلع على دفاتر هذا المتجر. لا يمكن تعديل أي شيء من هذا الفضاء.',
      retry: 'إعادة المحاولة', offline: 'أنت غير متصل. قد لا تكون الأرقام المعروضة محدّثة.', offlineTitle: 'غير متصل',
      offlineSub: 'تعذّر الوصول إلى Kiwi. تحقّق من اتصالك ثم أعد المحاولة.',
      unavailableTitle: 'الخدمة غير متاحة مؤقتاً', unavailableSub: 'لا يمكن قراءة الدفاتر الآن. أعد المحاولة بعد قليل.',
      limitedTitle: 'محاولات كثيرة', limitedSub: 'انتظر بضع دقائق قبل فتح الرابط من جديد.',
      revokedTitle: 'تم تعطيل هذا الرابط', revokedSub: 'سحب صاحب المتجر هذا الوصول. اطلب منه إرسال رابط جديد.',
      expiredTitle: 'انتهت صلاحية هذا الرابط', expiredSub: 'اطلب من صاحب المتجر إرسال رابط جديد.',
      invalidTitle: 'رابط غير صالح', invalidSub: 'افتح الرابط الكامل الذي أرسله لك زبونك، أو اطلب منه رابطاً جديداً.',
      emptyTitle: 'لا توجد بيانات لهذا الشهر', emptySub: 'لا توجد مبيعات أو فواتير أو جلسات صندوق مسجّلة في هذه الفترة. اختر شهراً آخر.',
      total: 'صافي المقبوضات', count: 'المبيعات', countSub: 'تذكرة', refunds: 'المبالغ المستردة', voids: 'مبيعات ملغاة', voidsSub: 'خارج المجموع', tips: 'الإكراميات (خارج المجموع)',
      byMethod: 'حسب وسيلة الدفع', byMethodSub: 'بعد خصم المبالغ المستردة. التذكرة المدفوعة بعدة وسائل تُوزَّع عليها.',
      daily: 'اليومية حسب اليوم', dailySub: 'يوم العمل: من الساعة {h}:00 إلى الساعة {h}:00 من اليوم التالي.', day: 'اليوم', tickets: 'التذاكر', gross: 'الإجمالي', discounts: 'التخفيضات', net: 'الصافي', total2: 'المجموع',
      adjust: 'المبالغ المستردة والمبيعات الملغاة', refundsList: 'المبالغ المستردة', voidsList: 'مبيعات ملغاة (مستبعدة من المجاميع)', date: 'التاريخ', time: 'الوقت', ref: 'المرجع', method: 'الوسيلة', amount: 'المبلغ', reason: 'السبب', none: 'لا شيء',
      invoices: 'الفواتير الصادرة', invoicesSub: 'المبالغ بالدرهم كما هي مطبوعة على الفاتورة.', number: 'رقم', customer: 'الزبون', ice: 'ICE', ht: 'دون ضريبة', tva: 'الضريبة', ttc: 'بالضريبة', rate: 'النسبة',
      vat: 'الضريبة حسب الفواتير الصادرة', vatNote: 'لا تحمل تذاكر الصندوق نسبة ضريبة: تُعرض فقط ضريبة الفواتير.',
      session: 'جلسة صندوق', cash: 'الصندوق وإقفالات Z', cashSub: 'جلسات الصندوق ومطابقة الإقفالات مع مبيعات الخادم.', register: 'الصندوق', opening: 'الرصيد الافتتاحي', moves: 'الحركات', expected: 'المتوقع', counted: 'المعدود', gap: 'الفارق', open: 'مفتوحة',
      zTitle: 'إقفالات Z', reported: 'المصرّح به', server: 'الخادم', status: 'الحالة', matched: 'مطابق', mismatch: 'للتحقق',
      detail: 'تفاصيل المبيعات', detailMore: 'أول {n} سطراً من {t}. ملف CSV يحتوي كل شيء.', kind: 'النوع', sale: 'بيع', refund: 'استرداد', channel: 'القناة', tip: 'إكرامية',
      exports: 'تصدير CSV', exportHint: 'الفاصل فاصلة منقوطة، والفاصلة العشرية، ويُفتح مباشرة في Excel.', exJournal: 'يومية المبيعات', exInvoices: 'الفواتير', exCash: 'الصندوق وZ',
      notRecorded: 'غير مسجّل لهذا المتجر.', sectionDown: 'القسم غير متاح مؤقتاً.', truncated: 'النتيجة مقتطعة: اختر فترة أقصر.',
      footer: 'الوصول {who} · صالح حتى {date}', accessDefault: 'محاسب',
      methods: { cash: 'نقداً', card: 'بطاقة', transfer: 'تحويل', cheque: 'شيك', tap: 'دفع بدون تلامس', qr: 'QR', wallet: 'محفظة', credit: 'رصيد', delivery: 'توصيل', split: 'مختلط' },
      reasons: { onboarding: 'التهيئة', imprimante: 'الطابعة', formation: 'تدريب', doublon: 'تكرار', installation: 'تركيب', autre: 'أخرى' }
    }
  };
  var LOCALES = { fr: 'fr-FR', en: 'en-GB', ar: 'ar-MA-u-nu-latn' };

  var lang = 'fr';
  try { lang = localStorage.getItem('kiwiComptableLang') || ''; } catch (_) {}
  if (!T[lang]) {
    var nav = String(navigator.language || 'fr').slice(0, 2).toLowerCase();
    lang = T[nav] ? nav : 'fr';
  }
  function t(key, vars) {
    var s = (T[lang] && T[lang][key]) || T.fr[key] || key;
    if (vars) Object.keys(vars).forEach(function (k) { s = s.split('{' + k + '}').join(String(vars[k])); });
    return s;
  }
  function methodLabel(code) { var m = T[lang].methods; return m[code] || code || ''; }
  function reasonLabel(code) { var r = T[lang].reasons; return r[code] || code || ''; }

  /* ────────────── Utilitaires ────────────── */
  var $ = function (id) { return document.getElementById(id); };
  function esc(v) { return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function fmtMoney(cents) {
    if (cents == null || !isFinite(cents)) return '';
    var n = new Intl.NumberFormat(LOCALES[lang], { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(cents / 100);
    return n.replace(/\u202f/g, '\u00a0'); // l'espace étroite se lit collée : « 1535 »
  }
  function money(cents, withUnit) {
    if (cents == null) return '<span class="num">·</span>';
    cents = cents || 0; // -0 s'écrirait « -0,00 »
    return '<span class="num' + (cents < 0 ? ' neg' : '') + '">' + esc(fmtMoney(cents)) + (withUnit ? ' MAD' : '') + '</span>';
  }
  function fmtInt(n) { return new Intl.NumberFormat(LOCALES[lang]).format(n || 0).replace(/\u202f/g, '\u00a0'); }
  function dayFr(day) { var p = String(day).split('-'); return p.length === 3 ? p[2] + '/' + p[1] + '/' + p[0] : String(day); }
  function dateCell(day) { return '<span class="num">' + esc(dayFr(day)) + '</span>'; }
  function timeOf(ts) { return ts ? new Date(ts).toLocaleString(LOCALES[lang], { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }) : ''; }
  function table(head, rows, foot) {
    return '<div class="cp-scroll"><table><thead><tr>' + head.map(function (h) { return '<th' + (h.n ? ' class="n"' : '') + '>' + esc(h.t) + '</th>'; }).join('') + '</tr></thead><tbody>'
      + rows.join('') + '</tbody>' + (foot ? '<tfoot>' + foot + '</tfoot>' : '') + '</table></div>';
  }
  function tr(cells, cls) { return '<tr' + (cls ? ' class="' + cls + '"' : '') + '>' + cells.join('') + '</tr>'; }
  function td(html, n) { return '<td' + (n ? ' class="n"' : '') + '>' + html + '</td>'; }
  function sectionNotice(book) {
    if (book && book.status === 'not-recorded') return '<p class="cp-note">' + esc(t('notRecorded')) + '</p>';
    if (book && book.status !== 'ok') return '<p class="cp-note">' + esc(t('sectionDown')) + '</p>';
    return '';
  }

  /* ────────────── Rendu ────────────── */
  var state = { data: null, month: '', token: '', busy: false };

  function applyLang() {
    document.documentElement.lang = lang;
    document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
    document.title = 'Kiwi · ' + t('title');
    Array.prototype.forEach.call(document.querySelectorAll('[data-t]'), function (el) { el.textContent = t(el.getAttribute('data-t')); });
    Array.prototype.forEach.call(document.querySelectorAll('[data-t-attr]'), function (el) {
      var p = el.getAttribute('data-t-attr').split(':'); el.setAttribute(p[0], t(p[1]));
    });
    Array.prototype.forEach.call(document.querySelectorAll('#cp-lang button'), function (b) {
      b.classList.toggle('on', b.getAttribute('data-lang') === lang);
      b.setAttribute('aria-pressed', b.getAttribute('data-lang') === lang ? 'true' : 'false');
    });
    if (state.view === 'state') renderState(state.stateKind);
    if (state.data) render();
  }

  function render() {
    var d = state.data, s = d.sales;
    $('cp-store').textContent = d.store && d.store.name || d.merchant;
    $('cp-month').value = d.range.month || state.month;
    state.month = d.range.month || state.month;
    var salesOk = s && s.status === 'ok';
    var sum = salesOk ? s.summary : null;
    var has = salesOk && (sum.count || sum.refundCount || sum.voidCount)
      || d.invoices.status === 'ok' && d.invoices.rows.length
      || d.invoiceDocs && d.invoiceDocs.status === 'ok' && d.invoiceDocs.rows.length
      || d.cash.status === 'ok' && d.cash.sessions.length
      || d.z.status === 'ok' && d.z.rows.length;
    $('cp-empty').hidden = !!has;
    $('cp-data').hidden = !has;
    if (!has) { renderFoot(); return; }

    /* Cartes de synthèse */
    if (salesOk) {
      $('cp-stats').innerHTML =
        '<div class="cp-stat main"><div class="l">' + esc(t('total')) + '</div><div class="v">' + money(sum.netCents, true) + '</div></div>'
        + '<div class="cp-stat"><div class="l">' + esc(t('count')) + '</div><div class="v"><span class="num">' + fmtInt(sum.count) + '</span></div><div class="s">' + esc(t('countSub')) + '</div></div>'
        + '<div class="cp-stat"><div class="l">' + esc(t('refunds')) + '</div><div class="v">' + money(-sum.refundsCents, true) + '</div><div class="s"><span class="num">' + fmtInt(sum.refundCount) + '</span></div></div>'
        + '<div class="cp-stat"><div class="l">' + esc(t('voids')) + '</div><div class="v"><span class="num">' + fmtInt(sum.voidCount) + '</span></div><div class="s">' + esc(t('voidsSub')) + '</div></div>';
    } else {
      $('cp-stats').innerHTML = '';
    }
    renderMethods(); renderDays(); renderAdjust(); renderInvoices(); renderCash(); renderDetail(); renderFoot();
  }

  function methodKeys(sum) {
    return Object.keys(sum.byMethod).sort(function (a, b) { return sum.byMethod[b] - sum.byMethod[a]; });
  }
  function renderMethods() {
    var s = state.data.sales, el = $('cp-sec-methods');
    if (s.status !== 'ok') { el.innerHTML = '<h2>' + esc(t('byMethod')) + '</h2>' + sectionNotice(s); return; }
    var keys = methodKeys(s.summary), max = Math.max.apply(null, keys.map(function (k) { return Math.abs(s.summary.byMethod[k]); }).concat([1]));
    el.innerHTML = '<h2>' + esc(t('byMethod')) + '</h2><p class="sub">' + esc(t('byMethodSub')) + '</p><div class="cp-methods">'
      + keys.map(function (k) {
        var v = s.summary.byMethod[k];
        return '<div class="cp-method"><div>' + esc(methodLabel(k)) + '</div><div class="cp-bar"><span style="width:' + Math.max(2, Math.round(Math.abs(v) / max * 100)) + '%"></span></div><div>' + money(v, true) + '</div></div>';
      }).join('') + '</div>'
      + (s.summary.tipsCents ? '<p class="cp-note">' + esc(t('tips')) + ' : ' + money(s.summary.tipsCents, true) + '</p>' : '')
      + (s.truncated ? '<p class="cp-note">' + esc(t('truncated')) + '</p>' : '');
  }
  function renderDays() {
    var s = state.data.sales, el = $('cp-sec-days');
    if (s.status !== 'ok') { el.innerHTML = '<h2>' + esc(t('daily')) + '</h2>' + sectionNotice(s); return; }
    var keys = methodKeys(s.summary), h = state.data.range.cutoffHour;
    var head = [{ t: t('day') }, { t: t('tickets'), n: 1 }, { t: t('gross'), n: 1 }, { t: t('discounts'), n: 1 }, { t: t('refunds'), n: 1 }, { t: t('net'), n: 1 }].concat(keys.map(function (k) { return { t: methodLabel(k), n: 1 }; }));
    var rows = s.days.map(function (d) {
      var zero = !d.count && !d.refundsCents && !d.netCents;
      return tr([td(dateCell(d.day)), td('<span class="num">' + fmtInt(d.count) + '</span>', 1), td(money(d.grossCents), 1), td(money(-(d.discountsCents || 0)), 1), td(money(-d.refundsCents), 1), td(money(d.netCents), 1)]
        .concat(keys.map(function (k) { return td(money(d.byMethod[k] || 0), 1); })), zero ? 'zero' : '');
    });
    var foot = tr([td(esc(t('total2'))), td('<span class="num">' + fmtInt(s.summary.count) + '</span>', 1), td(money(s.summary.grossCents), 1), td(money(-(s.summary.discountsCents || 0)), 1), td(money(-s.summary.refundsCents), 1), td(money(s.summary.netCents), 1)]
      .concat(keys.map(function (k) { return td(money(s.summary.byMethod[k]), 1); })));
    el.innerHTML = '<h2>' + esc(t('daily')) + '</h2><p class="sub">' + esc(t('dailySub', { h: String(h).padStart(2, '0') })) + '</p>' + table(head, rows, foot);
  }
  function renderAdjust() {
    var s = state.data.sales, el = $('cp-sec-adjust');
    if (s.status !== 'ok') { el.innerHTML = '<h2>' + esc(t('adjust')) + '</h2>' + sectionNotice(s); return; }
    var refunds = s.refunds.length ? table([{ t: t('date') }, { t: t('time') }, { t: t('ref') }, { t: t('method') }, { t: t('amount'), n: 1 }],
      s.refunds.map(function (r) { return tr([td(dateCell(r.day)), td('<span class="num">' + esc(r.time) + '</span>'), td('<span class="mono">' + esc(r.ref) + '</span>'), td(esc(methodLabel(r.method))), td(money(r.amountCents), 1)]); })) : '<p class="cp-note">' + esc(t('none')) + '</p>';
    var voids = s.voids.length ? table([{ t: t('date') }, { t: t('time') }, { t: t('ref') }, { t: t('reason') }, { t: t('amount'), n: 1 }],
      s.voids.map(function (r) { return tr([td(dateCell(r.day)), td('<span class="num">' + esc(r.time) + '</span>'), td('<span class="mono">' + esc(r.ref) + '</span>'), td(esc(reasonLabel(r.reason))), td(money(r.amountCents), 1)]); })) : '<p class="cp-note">' + esc(t('none')) + '</p>';
    el.innerHTML = '<h2>' + esc(t('adjust')) + '</h2><p class="sub">' + esc(t('refundsList')) + '</p>' + refunds
      + '<p class="sub" style="margin-top:18px">' + esc(t('voidsList')) + '</p>' + voids;
  }
  /* Factures de caisse (une ligne par facture) + factures et avoirs saisis au
   * tableau de bord (une ligne par taux de TVA ; un avoir est retranché). */
  function invoiceRows() {
    var rows = state.data.invoices.rows.slice(), docs = state.data.invoiceDocs;
    if (docs && docs.status === 'ok') docs.rows.forEach(function (d) {
      var sign = d.type === 'credit_note' ? -1 : 1;
      (d.byRate.length ? d.byRate : [{ rate: null, baseCents: d.htCents, vatCents: d.vatCents }]).forEach(function (g) {
        rows.push({ number: d.number, day: d.day, customer: d.customer, tvaRate: g.rate,
          htCents: sign * g.baseCents, tvaCents: sign * g.vatCents, ttcCents: sign * (g.baseCents + g.vatCents) });
      });
    });
    return rows;
  }
  function renderInvoices() {
    var inv = state.data.invoices, vat = state.data.vat, el = $('cp-sec-invoices');
    if (inv.status !== 'ok') { el.innerHTML = '<h2>' + esc(t('invoices')) + '</h2>' + sectionNotice(inv); return; }
    var allRows = invoiceRows();
    var body = allRows.length ? table([{ t: t('number') }, { t: t('date') }, { t: t('customer') }, { t: t('ice') }, { t: t('ht'), n: 1 }, { t: t('rate'), n: 1 }, { t: t('tva'), n: 1 }, { t: t('ttc'), n: 1 }],
      allRows.map(function (r) {
        return tr([td('<span class="mono">' + esc(r.number) + '</span>'), td(dateCell(r.day)), td(esc(r.customer && r.customer.name || '')), td('<span class="mono">' + esc(r.customer && r.customer.ice || '') + '</span>'),
          td(money(r.htCents), 1), td('<span class="num">' + (r.tvaRate == null ? '' : esc(r.tvaRate) + ' %') + '</span>', 1), td(money(r.tvaCents), 1), td(money(r.ttcCents), 1)]);
      })) : '<p class="cp-note">' + esc(t('none')) + '</p>';
    var vatTable = '';
    if (vat && vat.status === 'ok' && vat.invoiceCount) {
      var rates = Object.keys(vat.byRate).sort();
      vatTable = '<h2 style="margin-top:22px">' + esc(t('vat')) + '</h2>' + table([{ t: t('rate') }, { t: t('tickets'), n: 1 }, { t: t('ht'), n: 1 }, { t: t('tva'), n: 1 }, { t: t('ttc'), n: 1 }],
        rates.map(function (k) { var b = vat.byRate[k]; return tr([td('<span class="num">' + (k === 'inconnu' ? '?' : esc(k) + ' %') + '</span>'), td('<span class="num">' + fmtInt(b.count) + '</span>', 1), td(money(b.htCents), 1), td(money(b.tvaCents), 1), td(money(b.ttcCents), 1)]); }),
        tr([td(esc(t('total2'))), td('<span class="num">' + fmtInt(vat.invoiceCount) + '</span>', 1), td(money(vat.htCents), 1), td(money(vat.tvaCents), 1), td(money(vat.ttcCents), 1)]))
        + '<p class="cp-note">' + esc(t('vatNote')) + '</p>';
    }
    el.innerHTML = '<h2>' + esc(t('invoices')) + '</h2><p class="sub">' + esc(t('invoicesSub')) + '</p>' + body + vatTable;
  }
  function renderCash() {
    var cash = state.data.cash, z = state.data.z, el = $('cp-sec-cash');
    var out = '<h2>' + esc(t('cash')) + '</h2><p class="sub">' + esc(t('cashSub')) + '</p>';
    if (cash.status !== 'ok') out += sectionNotice(cash);
    else if (!cash.sessions.length) out += '<p class="cp-note">' + esc(t('none')) + '</p>';
    else {
      out += table([{ t: t('date') }, { t: t('register') }, { t: t('opening'), n: 1 }, { t: t('moves'), n: 1 }, { t: t('expected'), n: 1 }, { t: t('counted'), n: 1 }, { t: t('gap'), n: 1 }],
        cash.sessions.map(function (c) {
          return tr([td(dateCell(c.day)), td('<span class="num">' + fmtInt(c.terminal) + '</span>'), td(money(c.openingCents), 1), td(money(movesNet(c)), 1),
            td(c.closedTs ? money(c.expectedCents) : '<span class="tag">' + esc(t('open')) + '</span>', 1), td(money(c.countedCents), 1), td(money(c.gapCents), 1)]);
        }));
    }
    out += '<h2 style="margin-top:22px">' + esc(t('zTitle')) + '</h2>';
    if (z.status !== 'ok') out += sectionNotice(z);
    else if (!z.rows.length) out += '<p class="cp-note">' + esc(t('none')) + '</p>';
    else {
      out += table([{ t: t('date') }, { t: t('register') }, { t: t('reported'), n: 1 }, { t: t('server'), n: 1 }, { t: t('status') }],
        z.rows.map(function (r) {
          var good = r.status === 'matched';
          return tr([td(dateCell(r.day)), td('<span class="num">' + fmtInt(r.terminal) + '</span>'),
            td('<span class="num">' + fmtInt(r.reportedCount) + '</span> · ' + money(r.reportedCents), 1), td('<span class="num">' + fmtInt(r.serverCount) + '</span> · ' + money(r.serverCents), 1),
            td('<span class="tag ' + (good ? 'ok' : 'bad') + '">' + esc(good ? t('matched') : t('mismatch')) + '</span>')]);
        }));
    }
    el.innerHTML = out + (cash.truncated ? '<p class="cp-note">' + esc(t('truncated')) + '</p>' : '');
  }
  function movesNet(c) { return c.movements.reduce(function (a, m) { return a + (m.kind === 'out' ? -m.amountCents : m.amountCents); }, 0); }
  var DETAIL_MAX = 100;
  function renderDetail() {
    var s = state.data.sales, el = $('cp-sec-detail');
    if (s.status !== 'ok') { el.innerHTML = '<h2>' + esc(t('detail')) + '</h2>' + sectionNotice(s); return; }
    var rows = s.journal.slice(0, DETAIL_MAX).map(function (j) {
      return tr([td(dateCell(j.day)), td('<span class="num">' + esc(j.time) + '</span>'), td('<span class="mono">' + esc(j.ref) + '</span>'),
        td(esc(j.kind === 'refund' ? t('refund') : t('sale'))), td(esc(j.parts ? j.parts.map(function (p) { return methodLabel(p.method); }).join(' + ') : methodLabel(j.method))), td(money(j.amountCents), 1)]);
    });
    el.innerHTML = '<h2>' + esc(t('detail')) + '</h2>'
      + table([{ t: t('date') }, { t: t('time') }, { t: t('ref') }, { t: t('kind') }, { t: t('method') }, { t: t('amount'), n: 1 }], rows)
      + (s.journal.length > DETAIL_MAX ? '<p class="cp-note">' + esc(t('detailMore', { n: DETAIL_MAX, t: fmtInt(s.journal.length) })) + '</p>' : '');
  }
  function renderFoot() {
    var d = state.data;
    $('cp-foot').textContent = t('footer', { who: d.accessLabel || t('accessDefault'), date: dayFr(new Date(d.accessExpiresTs).toISOString().slice(0, 10)) });
  }

  /* ────────────── États ────────────── */
  var STATES = {
    revoked: { icon: 'lock', bad: 1, title: 'revokedTitle', sub: 'revokedSub' },
    expired: { icon: 'schedule', bad: 1, title: 'expiredTitle', sub: 'expiredSub' },
    invalid: { icon: 'error', bad: 1, title: 'invalidTitle', sub: 'invalidSub' },
    limited: { icon: 'schedule', bad: 1, title: 'limitedTitle', sub: 'limitedSub' },
    offline: { icon: 'wifi_off', retry: 1, title: 'offlineTitle', sub: 'offlineSub' },
    unavailable: { icon: 'error', retry: 1, title: 'unavailableTitle', sub: 'unavailableSub' }
  };
  function renderState(kind) {
    var c = STATES[kind] || STATES.unavailable, el = $('cp-state');
    state.view = 'state'; state.stateKind = kind;
    $('cp-loading').hidden = true; $('cp-ready').hidden = true; el.hidden = false;
    el.className = 'cp-state' + (c.bad ? ' bad' : '');
    el.innerHTML = '<i data-icon="' + c.icon + '"></i><h2>' + esc(t(c.title)) + '</h2><p>' + esc(t(c.sub)) + '</p>'
      + (c.retry ? '<button type="button" class="cp-btn primary" id="cp-state-retry"><span>' + esc(t('retry')) + '</span></button>' : '');
    var b = $('cp-state-retry'); if (b) b.addEventListener('click', boot);
    $('cp-main').setAttribute('aria-busy', 'false');
  }
  function showReady() {
    state.view = 'ready';
    $('cp-loading').hidden = true; $('cp-state').hidden = true; $('cp-ready').hidden = false;
    $('cp-main').setAttribute('aria-busy', 'false');
  }
  function banner(on) { $('cp-banner').hidden = !on; $('cp-banner-text').textContent = t('offline'); }

  /* ────────────── Réseau ────────────── */
  function api(url, init) {
    var ctl = new AbortController(), timer = setTimeout(function () { ctl.abort(); }, 20000);
    init = init || {};
    init.credentials = 'same-origin'; init.cache = 'no-store'; init.signal = ctl.signal;
    init.headers = Object.assign({ Accept: 'application/json' }, init.headers || {});
    return fetch(url, init).then(function (res) {
      return res.json().catch(function () { return {}; }).then(function (body) { return { status: res.status, body: body }; });
    }).finally(function () { clearTimeout(timer); });
  }
  function failKind(res) {
    var e = res.body && res.body.error;
    if (res.status === 429) return 'limited';
    if (res.status === 401) return e === 'revoked' ? 'revoked' : e === 'expired' ? 'expired' : 'invalid';
    return 'unavailable';
  }

  /* Le jeton arrive dans le fragment : on l'échange une fois, puis on efface
   * l'adresse. Sur une erreur réseau on le GARDE (le fragment reste) pour
   * qu'un rechargement puisse réessayer. */
  function exchange() {
    var m = /^#([A-Za-z0-9_-]{43})$/.exec(location.hash || '');
    if (!m) return Promise.resolve(null);
    return api('/api/comptable/session', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token: m[1] }) }).then(function (res) {
      try { history.replaceState(null, '', location.pathname + location.search); } catch (_) {}
      return res;
    });
  }

  function load(month) {
    var q = month ? '?month=' + encodeURIComponent(month) : '';
    return api('/api/comptable/books' + q).then(function (res) {
      if (res.status !== 200 || !res.body || !res.body.ok) return Promise.reject({ res: res });
      state.data = res.body; showReady(); banner(false); render();
    });
  }

  function boot() {
    $('cp-state').hidden = true; $('cp-loading').hidden = false; $('cp-ready').hidden = true;
    state.busy = true;
    exchange().then(function (ex) {
      if (ex && ex.status !== 200) return Promise.reject({ res: ex });
      return load(state.month);
    }).catch(function (err) {
      if (err && err.res) renderState(failKind(err.res));
      else renderState('offline');
    }).finally(function () { state.busy = false; });
  }

  function go(month) {
    if (!/^20\d{2}-(0[1-9]|1[0-2])$/.test(month) || state.busy) { $('cp-month').value = state.month; return; }
    state.busy = true; $('cp-main').setAttribute('aria-busy', 'true');
    load(month).catch(function (err) {
      if (err && err.res && err.res.status !== undefined && err.res.status !== 0) {
        var k = failKind(err.res);
        if (k === 'revoked' || k === 'expired' || k === 'invalid') { renderState(k); return; }
      }
      $('cp-month').value = state.month; banner(true);
      $('cp-banner-text').textContent = err && err.res ? t('unavailableSub') : t('offline');
    }).finally(function () { state.busy = false; $('cp-main').setAttribute('aria-busy', 'false'); });
  }
  function shift(delta) {
    var p = state.month.split('-').map(Number); if (p.length !== 2) return;
    var d = new Date(Date.UTC(p[0], p[1] - 1 + delta, 1));
    go(d.getUTCFullYear() + '-' + String(d.getUTCMonth() + 1).padStart(2, '0'));
  }

  /* ────────────── Exports CSV ────────────── */
  /* Point-virgule, virgule décimale, BOM UTF-8, fin de ligne CRLF : s'ouvre
   * tel quel dans Excel en français. Un texte qui commencerait par = + - @ est
   * neutralisé (injection de formule) ; les nombres sont écrits par nous. */
  function csvNum(cents) { return cents == null ? '' : (cents < 0 ? '-' : '') + (Math.abs(cents) / 100).toFixed(2).replace('.', ','); }
  function csvText(v) {
    var s = String(v == null ? '' : v);
    if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
    return /[;"\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  }
  /* Un identifiant de 15 chiffres (ICE) deviendrait 1,23E+14 dans Excel : on le
   * force en texte avec ="…", seulement s'il est strictement alphanumérique. */
  function csvCell(c) {
    if (c && c.x !== undefined) return c.x && /^[0-9A-Za-z]+$/.test(c.x) ? '="' + c.x + '"' : csvText(c.x);
    return c && c.n !== undefined ? (c.n == null ? '' : csvNum(c.n)) : csvText(c);
  }
  function csv(header, rows) {
    return '\ufeff' + [header].concat(rows).map(function (r) { return r.map(csvCell).join(';'); }).join('\r\n') + '\r\n';
  }
  var N = function (cents) { return { n: cents }; };
  var X = function (text) { return { x: text }; };
  function download(name, text) {
    var blob = new Blob([text], { type: 'text/csv;charset=utf-8' });
    var url = URL.createObjectURL(blob), a = document.createElement('a');
    a.href = url; a.download = name; document.body.appendChild(a); a.click();
    setTimeout(function () { URL.revokeObjectURL(url); a.remove(); }, 500);
  }
  function fileName(part) { return 'kiwi-' + state.data.merchant + '-' + (state.data.range.month || (state.data.range.from + '_' + state.data.range.to)) + '-' + part + '.csv'; }

  function exportJournal() {
    var s = state.data.sales; if (s.status !== 'ok') return;
    var rows = [];
    s.journal.forEach(function (j) {
      var lines = j.parts ? j.parts.map(function (p) { return { method: p.method, cents: p.cents }; }) : [{ method: j.method, cents: j.amountCents }];
      lines.forEach(function (l) {
        rows.push([dayFr(j.day), j.time, j.ref, j.kind === 'refund' ? t('refund') : t('sale'), methodLabel(l.method), N(l.cents), j.channel || '']);
      });
    });
    download(fileName('journal'), csv([t('date'), t('time'), t('ref'), t('kind'), t('method'), t('amount') + ' (MAD)', t('channel')], rows));
  }
  function exportInvoices() {
    var inv = state.data.invoices; if (inv.status !== 'ok') return;
    download(fileName('factures'), csv([t('number'), t('date'), t('customer'), t('ice'), 'IF', t('rate') + ' (%)', t('ht') + ' (MAD)', t('tva') + ' (MAD)', t('ttc') + ' (MAD)'],
      invoiceRows().map(function (r) {
        return [r.number, dayFr(r.day), r.customer && r.customer.name || '', X(r.customer && r.customer.ice || ''), X(r.customer && r.customer.if || ''),
          r.tvaRate == null ? '' : String(r.tvaRate).replace('.', ','), N(r.htCents), N(r.tvaCents), N(r.ttcCents)];
      })));
  }
  function exportCash() {
    var cash = state.data.cash, z = state.data.z, rows = [];
    /* Repli pour une réponse d'avant `day` : le serveur date chaque mouvement
       au jour d'activité (coupure 05:00), comme les sessions et les Z. */
    var ymd = function (ts) { return dayFr(new Date(ts).toISOString().slice(0, 10)); };
    if (cash.status === 'ok') cash.sessions.forEach(function (c) {
      rows.push([t('session'), dayFr(c.day), c.terminal, N(c.openingCents), N(c.closedTs ? c.expectedCents : null), N(c.closedTs ? c.countedCents : null), N(c.closedTs ? c.gapCents : null), '', '', '', '', c.closedTs ? '' : t('open')]);
      c.movements.forEach(function (m) {
        rows.push([t('moves'), m.day ? dayFr(m.day) : ymd(m.ts), c.terminal, '', '', '', '', N(m.kind === 'out' ? -m.amountCents : m.amountCents), '', '', '', m.reason]);
      });
    });
    if (z.status === 'ok') z.rows.forEach(function (r) {
      rows.push(['Z', dayFr(r.day), r.terminal, '', '', '', '', '', r.reportedCount + ' / ' + r.serverCount, N(r.reportedCents), N(r.serverCents), r.status === 'matched' ? t('matched') : t('mismatch')]);
    });
    download(fileName('caisse-z'), csv([t('kind'), t('date'), t('register'), t('opening'), t('expected'), t('counted'), t('gap'), t('moves'), t('tickets') + ' (' + t('reported') + ' / ' + t('server') + ')', t('reported') + ' (MAD)', t('server') + ' (MAD)', t('status') + ' / ' + t('reason')], rows));
  }

  /* ────────────── Branchement ────────────── */
  document.addEventListener('DOMContentLoaded', function () {
    Array.prototype.forEach.call(document.querySelectorAll('#cp-lang button'), function (b) {
      b.addEventListener('click', function () {
        lang = b.getAttribute('data-lang');
        try { localStorage.setItem('kiwiComptableLang', lang); } catch (_) {}
        applyLang();
      });
    });
    $('cp-prev').addEventListener('click', function () { shift(-1); });
    $('cp-next').addEventListener('click', function () { shift(1); });
    $('cp-month').addEventListener('change', function (e) { go(e.target.value); });
    $('cp-banner-retry').addEventListener('click', function () { go(state.month); });
    $('cp-ex-journal').addEventListener('click', exportJournal);
    $('cp-ex-invoices').addEventListener('click', exportInvoices);
    $('cp-ex-cash').addEventListener('click', exportCash);
    window.addEventListener('offline', function () { if (state.view === 'ready') banner(true); });
    window.addEventListener('online', function () { if (state.view === 'ready') go(state.month); });
    applyLang();
    boot();
  });
})();
