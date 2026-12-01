/* ═══════════════════════════════════════════════════════════════════════════
 * Kiwi · CLIENTS — dashboard directory  (assets/clients-directory.js)
 * ---------------------------------------------------------------------------
 * The owner's address book: every client captured on the caisse (name, phone,
 * EMAIL, city, birthday…) with their fidelity stats, segment and consent — the
 * "see their email & phone number" surface, distinct from the marketing composer
 * (growth-crm.js). Reads the same shared KiwiClients book (clients-store.js), so
 * a client added on the till appears here live. Searchable, filterable, exportable.
 *
 * Triggered from the sidebar « Clients » entry (data-action="clients-directory").
 * Falls back to a demo directory when there is no real/paired store, so the pitch
 * demo (Café Atlas) stays populated. Vanilla; requires interactive.js (window.Kiwi).
 * ═══════════════════════════════════════════════════════════════════════════ */
(function () {
  'use strict';
  if (!window.Kiwi) { console.warn('clients-directory.js loaded before interactive.js'); return; }
  var Kiwi = window.Kiwi;
  var lang = function () { try { return (window.KiwiI18n && KiwiI18n.getLang && KiwiI18n.getLang()) || document.documentElement.lang || 'fr'; } catch (_) { return 'fr'; } };
  var fmt = function (n) { return window.KiwiClientNumbers.money(n, lang()); };
  var esc = function (x) { return String(x == null ? '' : x).replace(/[&<>"']/g, function (c) { return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]; }); };
  var ICON = { search: 'M784-120 532-372q-30 24-69 38t-83 14q-109 0-184.5-75.5T120-580q0-109 75.5-184.5T380-840q109 0 184.5 75.5T640-580q0 44-14 83t-38 69l252 252-56 56ZM380-400q75 0 127.5-52.5T560-580q0-75-52.5-127.5T380-760q-75 0-127.5 52.5T200-580q0 75 52.5 127.5T380-400Z', download: 'M480-320 280-520l56-58 104 104v-326h80v326l104-104 56 58-200 200ZM240-160q-33 0-56.5-23.5T160-240v-120h80v120h480v-120h80v120q0 33-23.5 56.5T720-160H240Z', redeem: 'M160-280v80h640v-80H160Zm0-440h88q-5-9-6.5-19t-1.5-21q0-50 35-85t85-35q30 0 55.5 15.5T460-826l20 26 20-26q18-24 44-39t56-15q50 0 85 35t35 85q0 11-1.5 21t-6.5 19h88q33 0 56.5 23.5T880-640v440q0 33-23.5 56.5T800-120H160q-33 0-56.5-23.5T80-200v-440q0-33 23.5-56.5T160-720Zm0 320h640v-240H596l84 114-64 46-136-184-136 184-64-46 82-114H160v240Zm228.5-331.5Q400-743 400-760t-11.5-28.5Q377-800 360-800t-28.5 11.5Q320-777 320-760t11.5 28.5Q343-720 360-720t28.5-11.5ZM600-720q17 0 28.5-11.5T640-760q0-17-11.5-28.5T600-800q-17 0-28.5 11.5T560-760q0 17 11.5 28.5T600-720Z', personAdd: 'M720-400v-120H600v-80h120v-120h80v120h120v80H800v120h-80ZM247-527q-47-47-47-113t47-113q47-47 113-47t113 47q47 47 47 113t-47 113q-47 47-113 47t-113-47ZM40-160v-112q0-34 17.5-62.5T104-378q62-31 126-46.5T360-440q66 0 130 15.5T616-378q29 15 46.5 43.5T680-272v112H40Zm80-80h480v-32q0-11-5.5-20T580-306q-54-27-109-40.5T360-360q-56 0-111 13.5T140-306q-9 5-14.5 14t-5.5 20v32Zm296.5-343.5Q440-607 440-640t-23.5-56.5Q393-720 360-720t-56.5 23.5Q280-673 280-640t23.5 56.5Q327-560 360-560t56.5-23.5ZM360-640Zm0 400Z', group: 'M40-160v-112q0-34 17.5-62.5T104-378q62-31 126-46.5T360-440q66 0 130 15.5T616-378q29 15 46.5 43.5T680-272v112H40Zm720 0v-120q0-44-24.5-84.5T666-434q51 6 96 20.5t84 35.5q36 20 55 44.5t19 53.5v120H760ZM247-527q-47-47-47-113t47-113q47-47 113-47t113 47q47 47 47 113t-47 113q-47 47-113 47t-113-47Zm466 0q-47 47-113 47-11 0-28-2.5t-28-5.5q27-32 41.5-71t14.5-81q0-42-14.5-81T544-792q14-5 28-6.5t28-1.5q66 0 113 47t47 113q0 66-47 113ZM120-240h480v-32q0-11-5.5-20T580-306q-54-27-109-40.5T360-360q-56 0-111 13.5T140-306q-9 5-14.5 14t-5.5 20v32Zm296.5-343.5Q440-607 440-640t-23.5-56.5Q393-720 360-720t-56.5 23.5Q280-673 280-640t23.5 56.5Q327-560 360-560t56.5-23.5ZM360-240Zm0-400Z', campaign: 'M720-440v-80h160v80H720Zm48 280-128-96 48-64 128 96-48 64Zm-80-480-48-64 128-96 48 64-128 96ZM200-200v-160h-40q-33 0-56.5-23.5T80-440v-80q0-33 23.5-56.5T160-600h160l200-120v480L320-360h-40v160h-80Zm240-182v-196l-98 58H160v80h182l98 58Zm120 36v-268q27 24 43.5 58.5T620-480q0 41-16.5 75.5T560-346ZM300-480Z' };
  ICON.merge = 'm256-120-56-56 193-194q23-23 35-52t12-61v-204l-64 63-56-56 160-160 160 160-56 56-64-63v204q0 32 12 61t35 52l193 194-56 56-224-224-224 224Z';
  ICON.check = 'M382-240 154-468l57-57 171 171 367-367 57 57-424 424Z';
  var ico = function (k) { return '<svg viewBox="0 -960 960 960" fill="currentColor" aria-hidden="true"><path d="' + ICON[k] + '"/></svg>'; };
  // Campaign delivery is not offered to regular stores. Preserve the composer
  // for a future Ultra rollout, but opt in explicitly rather than guessing
  // eligibility from venue type or a marketing label.
  var campaignsEnabled = function () { return window.KiwiConfig?.features?.ultraCampaigns === true; };

  var STR = {
    fr: { same: 'Même client', samePick: 'Touchez les 2 fiches de la même personne', sameGo: 'Comparer', sameCancel: 'Annuler', auditCancel: 'Annuler', auditProgress: 'Événements chargés', auditLimit: 'Journal trop volumineux. Contactez votre responsable pour un export complet.', auditPartial: 'Export interrompu après {n} fichier(s) enregistré(s). Relancez l’export pour reprendre à la suite.', auditPart: 'Partie {n}', auditDone: 'Export terminé en {n} fichiers.', mergeUncertain: 'Résultat de fusion non confirmé. Actualisez les fiches avant de réessayer.', merge: 'Fusionner', mergePick: 'Fiche à fusionner dans celle-ci', mergeConfirm: 'Confirmer la fusion', mergeExplain: 'Les visites et dépenses seront additionnées, sans compter deux fois un achat identifié. Points et tampons seront réunis, notes concaténées, étiquettes réunies. Cette fiche conserve ses coordonnées, sauf les champs vides. Les avoirs seront rattachés à cette fiche sans modifier leurs soldes ni leurs échéances. L’ancien identifiant continuera de fonctionner. Cette opération ne peut pas être annulée.', mergeError: 'Fusion impossible. Vérifiez vos droits propriétaire ou responsable et réessayez.', mergeDone: 'Fiches fusionnées', title: 'Clients', sub: 'Le carnet complet · coordonnées, fidélité et consentement.',
      search: 'Rechercher un nom, téléphone ou email…', export: 'Exporter (CSV)', campaign: 'Campagne', program: 'Programme de fidélité', retention: 'Fidélisation', book: 'Carnet', newClient: '+ Nouveau client',
      total: 'clients', withEmail: 'avec email', withPhone: 'avec téléphone', consented: 'contactables',
      seg: { all: 'Tous', owes: 'Doivent un solde', avoir: 'Avoir en cours', once: '1 seul achat', reg: 'Réguliers', vip: 'VIP', new: 'Nouveaux', win: 'Dormants' },
      sortBy: 'Trier', sorts: { spend: 'Plus dépensé', recent: 'Passage récent', visits: 'Plus d’achats', owes: 'Plus gros solde dû', name: 'Nom A → Z', birthday: 'Prochain anniversaire' }, owesTag: 'doit', avoirTag: 'avoir', owesRow: 'Reste à régler', avoirRow: 'Avoir en cours',
      th: { name: 'Client', phone: 'Téléphone', email: 'Email', city: 'Ville', visits: 'Visites', spend: 'Dépensé', points: 'Points', seg: 'Segment', last: 'Dernière visite' },
      tag: { reg: 'Régulier', vip: 'VIP', new: 'Nouveau', win: 'Dormant' }, none: '·', empty: 'Aucun client · créez la première fiche avec « Nouveau client ».',
      ago: function (d) { return d == null ? '·' : d === 0 ? "aujourd'hui" : 'il y a ' + d + ' j'; }, never: 'Jamais venu à la caisse', close: 'Fermer',
      detail: 'Fiche client', call: 'Appeler', whatsapp: 'WhatsApp', mail: 'E-mail', birthday: 'Anniversaire', gender: 'Genre', address: 'Adresse', notes: 'Notes', consent: 'Consentement', consentWa: 'WhatsApp / SMS', consentEmail: 'Email', firstSeen: 'Client depuis',
      previousPage: 'Page précédente', nextPage: 'Page suivante', audit: 'Télécharger le journal complet', auditError: 'Journal indisponible. Réessayez.', history: 'Historique des achats', noHistory: 'Aucun détail d’achat enregistré.', noHistorySub: 'Les prochains tickets attachés à ce client apparaîtront ici.', ticket: 'Ticket', unknownDate: 'Date inconnue', unknownPayment: 'Mode non renseigné', purchase: 'Achat enregistré',
      newShort: 'Nouveau client', loyalty: 'Fidélité', emptyTitle: 'Votre carnet est encore vide', emptyText: 'Ajoutez une fiche ici, ou enregistrez un client sur la caisse : il apparaîtra automatiquement.', noMatch: 'Aucun client ne correspond', noMatchText: 'Essayez un autre nom, numéro ou segment.', clear: 'Tout afficher', noneYet: 'Aucun pour l’instant', ofBook: 'du carnet', shared: 'Partagé avec la caisse', currency: 'MAD',
      form: { title: 'Nouveau client', sub: 'La fiche rejoint le carnet partagé, avec ou sans caisse.', save: 'Ajouter', cancel: 'Annuler',
        needNameOrPhone: 'Renseignez au moins un nom ou un numéro.', badPhone: 'Numéro invalide · pour l’étranger, ajoutez + et l’indicatif pays.',
        consentHint: 'Facultatif · cochez uniquement les canaux acceptés par le client pour les communications marketing.', alreadyExists: 'Client déjà enregistré', added: 'Client ajouté' } },
    en: { same: 'Same customer', samePick: 'Tap the 2 profiles of the same person', sameGo: 'Compare', sameCancel: 'Cancel', auditCancel: 'Cancel', auditProgress: 'Events loaded', auditLimit: 'History too large. Contact your manager for a complete export.', auditPartial: 'Export stopped after {n} saved file(s). Export again to continue where it stopped.', auditPart: 'Part {n}', auditDone: 'Export finished in {n} files.', mergeUncertain: 'Merge result unconfirmed. Refresh the profiles before retrying.', merge: 'Merge', mergePick: 'Profile to merge into this one', mergeConfirm: 'Confirm merge', mergeExplain: 'Visits and spend will be added, counting each identified purchase once. Points and stamps will be combined, notes concatenated and tags united. This profile keeps its contact details unless empty. Credit instruments will move to this profile with their balances and expiry dates preserved. The old ID will keep working. This operation cannot be undone.', mergeError: 'Merge unavailable. Check your owner or manager access and retry.', mergeDone: 'Profiles merged', title: 'Customers', sub: 'The full book · contacts, loyalty and consent.',
      search: 'Search name, phone or email…', export: 'Export (CSV)', campaign: 'Campaign', program: 'Loyalty program', retention: 'Retention', book: 'Book', newClient: '+ New customer', total: 'customers', withEmail: 'with email', withPhone: 'with phone', consented: 'contactable',
      seg: { all: 'All', owes: 'Owe a balance', avoir: 'Store credit', once: 'One purchase', reg: 'Regulars', vip: 'VIP', new: 'New', win: 'Dormant' },
      sortBy: 'Sort', sorts: { spend: 'Top spend', recent: 'Most recent', visits: 'Most purchases', owes: 'Largest balance due', name: 'Name A → Z', birthday: 'Next birthday' }, owesTag: 'owes', avoirTag: 'credit', owesRow: 'Balance due', avoirRow: 'Store credit',
      th: { name: 'Customer', phone: 'Phone', email: 'Email', city: 'City', visits: 'Visits', spend: 'Spent', points: 'Points', seg: 'Segment', last: 'Last visit' },
      tag: { reg: 'Regular', vip: 'VIP', new: 'New', win: 'Dormant' }, none: '·', empty: 'No customers yet · create the first record with “New customer”.',
      ago: function (d) { return d == null ? '·' : d === 0 ? 'today' : d + 'd ago'; }, never: 'Never seen at the till', close: 'Close',
      detail: 'Customer', call: 'Call', whatsapp: 'WhatsApp', mail: 'Email', birthday: 'Birthday', gender: 'Gender', address: 'Address', notes: 'Notes', consent: 'Consent', consentWa: 'WhatsApp / SMS', consentEmail: 'Email', firstSeen: 'Customer since',
      previousPage: 'Previous page', nextPage: 'Next page', audit: 'Download complete audit history', auditError: 'History unavailable. Please retry.', history: 'Purchase history', noHistory: 'No purchase details recorded.', noHistorySub: 'Future tickets attached to this customer will appear here.', ticket: 'Ticket', unknownDate: 'Unknown date', unknownPayment: 'Payment method unavailable', purchase: 'Recorded purchase',
      newShort: 'New customer', loyalty: 'Loyalty', emptyTitle: 'Your book is still empty', emptyText: 'Add a record here, or save a customer on the till: it shows up here automatically.', noMatch: 'No customer matches', noMatchText: 'Try another name, number or segment.', clear: 'Show all', noneYet: 'None yet', ofBook: 'of the book', shared: 'Shared with the till', currency: 'MAD',
      form: { title: 'New customer', sub: 'The record joins the shared book, with or without a till.', save: 'Add', cancel: 'Cancel',
        needNameOrPhone: 'Enter at least a name or a phone number.', badPhone: 'Invalid number · abroad, add + and the country code.',
        consentHint: 'Optional · select only the channels the customer has agreed to for marketing messages.', alreadyExists: 'Customer already on file', added: 'Customer added' } },
    ar: { same: 'نفس العميل', samePick: 'اختر ملفي نفس الشخص', sameGo: 'قارن', sameCancel: 'إلغاء', auditCancel: 'إلغاء', auditProgress: 'الأحداث المحملة', auditLimit: 'السجل كبير جداً. اتصل بالمسؤول للحصول على تصدير كامل.', auditPartial: 'توقف التصدير بعد حفظ ملفات عددها {n}. أعد التصدير للمتابعة من حيث توقف.', auditPart: 'الجزء {n}', auditDone: 'اكتمل التصدير. عدد الملفات: {n}.', mergeUncertain: 'نتيجة الدمج غير مؤكدة. حدّث الملفات قبل إعادة المحاولة.', merge: 'دمج', mergePick: 'الملف المراد دمجه في هذا الملف', mergeConfirm: 'تأكيد الدمج', mergeExplain: 'ستجمع الزيارات والمبالغ مع احتساب كل عملية شراء محددة مرة واحدة. ستجمع النقاط والأختام والملاحظات والوسوم. يحتفظ هذا الملف ببيانات الاتصال إلا إذا كانت فارغة. ستنقل قسائم الرصيد إلى هذا الملف مع الاحتفاظ بأرصدتها وتواريخ صلاحيتها. سيستمر المعرف القديم في العمل. لا يمكن التراجع عن هذه العملية.', mergeError: 'تعذر الدمج. تحقق من صلاحيات المالك أو المدير وأعد المحاولة.', mergeDone: 'تم دمج الملفين', title: 'العملاء', sub: 'الدفتر الكامل · جهات الاتصال والوفاء والموافقة.',
      search: 'ابحث بالاسم أو الهاتف أو البريد…', export: 'تصدير (CSV)', campaign: 'حملة', program: 'برنامج الوفاء', retention: 'الاحتفاظ', book: 'الدفتر', newClient: '+ عميل جديد', total: 'عميل', withEmail: 'ببريد', withPhone: 'بهاتف', consented: 'قابلون للتواصل',
      seg: { all: 'الكل', owes: 'عليهم باقي', avoir: 'لديهم رصيد', once: 'شراء واحد', reg: 'دائمون', vip: 'كبار', new: 'جدد', win: 'خاملون' },
      sortBy: 'ترتيب', sorts: { spend: 'الأكثر إنفاقًا', recent: 'آخر زيارة', visits: 'الأكثر شراءً', owes: 'أكبر باقٍ مستحق', name: 'الاسم أ → ي', birthday: 'أقرب عيد ميلاد' }, owesTag: 'عليه', avoirTag: 'رصيد', owesRow: 'باقٍ مستحق', avoirRow: 'رصيد متاح',
      th: { name: 'العميل', phone: 'الهاتف', email: 'البريد', city: 'المدينة', visits: 'الزيارات', spend: 'الإنفاق', points: 'النقاط', seg: 'الفئة', last: 'آخر زيارة' },
      tag: { reg: 'دائم', vip: 'كبير', new: 'جديد', win: 'خامل' }, none: '·', empty: 'لا يوجد عملاء بعد · أنشئ أول بطاقة بزر «عميل جديد».',
      ago: function (d) { return d == null ? '·' : d === 0 ? 'اليوم' : 'منذ ' + d + ' ي'; }, never: 'لم يأتِ إلى الصندوق بعد', close: 'إغلاق',
      detail: 'بطاقة العميل', call: 'اتصال', whatsapp: 'واتساب', mail: 'بريد', birthday: 'الميلاد', gender: 'الجنس', address: 'العنوان', notes: 'ملاحظات', consent: 'الموافقة', consentWa: 'واتساب / SMS', consentEmail: 'بريد', firstSeen: 'عميل منذ',
      previousPage: 'الصفحة السابقة', nextPage: 'الصفحة التالية', audit: 'تنزيل السجل الكامل', auditError: 'السجل غير متاح. حاول مجدداً.', history: 'سجل المشتريات', noHistory: 'لا توجد تفاصيل مشتريات مسجلة.', noHistorySub: 'ستظهر هنا التذاكر القادمة المرتبطة بهذا العميل.', ticket: 'التذكرة', unknownDate: 'تاريخ غير معروف', unknownPayment: 'طريقة الدفع غير مسجلة', purchase: 'عملية شراء مسجلة',
      newShort: 'عميل جديد', loyalty: 'الوفاء', emptyTitle: 'دفترك ما زال فارغاً', emptyText: 'أضف بطاقة هنا، أو سجّل عميلاً على الصندوق وسيظهر هنا تلقائياً.', noMatch: 'لا يوجد عميل مطابق', noMatchText: 'جرّب اسماً أو رقماً أو فئة أخرى.', clear: 'عرض الكل', noneYet: 'لا أحد بعد', ofBook: 'من الدفتر', shared: 'مشترك مع الصندوق', currency: 'درهم',
      form: { title: 'عميل جديد', sub: 'ينضم الملف إلى الدفتر المشترك، بالصندوق أو بدونه.', save: 'إضافة', cancel: 'إلغاء',
        needNameOrPhone: 'أدخل الاسم أو رقم الهاتف على الأقل.', badPhone: 'رقم غير صالح · للخارج أضف + ورمز البلد.',
        consentHint: 'اختياري · حدّد فقط القنوات التي وافق العميل على استخدامها للرسائل التسويقية.', alreadyExists: 'العميل مسجل مسبقاً', added: 'تمت إضافة العميل' } },
  };

  function genderLabel(value) {
    var values = { en:{Femme:'Woman',Homme:'Man',Autre:'Other'}, ar:{Femme:'أنثى',Homme:'ذكر',Autre:'آخر'} };
    return (values[lang()] || {})[value] || value;
  }

  var SEG_LBL = function (T, id) { return T.tag[id] || id; };
  var DAY = 86400000;
  function daysSince(ts) { return ts ? Math.floor((Date.now() - ts) / DAY) : Infinity; }
  function hospitalityMode() {
    try {
      var V = window.KiwiVenue;
      var d = V && V.getCurrentVenueData && V.getCurrentVenueData();
      var type = (V && V.getVenueType && V.getVenueType()) || (d && (d.type || d.kind)) || '';
      return String(type).toLowerCase() === 'hotel';
    } catch (_) { return false; }
  }
  var HOTEL = {
    fr: { title: 'Hospitality+', sub: 'Chaque séjour enrichit une seule fiche client · identité, préférences et attention personnalisée.', empty: 'Aucun client · créez la première fiche avec « Nouveau client ».',
      nationality: 'Nationalité', identity: 'Passeport / ID', language: 'Langue', room: 'Préférences chambre', food: 'Préférences repas', allergies: 'Allergies', access: 'Besoins particuliers', stays: 'Séjours' },
    en: { title: 'Hospitality+', sub: 'Every stay enriches one guest profile · identity, preferences and personalised care.', empty: 'No guests yet · create the first profile with “New customer”.',
      nationality: 'Nationality', identity: 'Passport / ID', language: 'Language', room: 'Room preferences', food: 'Food preferences', allergies: 'Allergies', access: 'Accessibility needs', stays: 'Stays' },
    ar: { merge: 'دمج', mergePick: 'الملف المراد دمجه في هذا الملف', mergeConfirm: 'تأكيد الدمج', mergeExplain: 'ستجمع الزيارات والمبالغ مع احتساب كل عملية شراء محددة مرة واحدة. ستجمع النقاط والأختام والملاحظات والوسوم. يحتفظ هذا الملف ببيانات الاتصال إلا إذا كانت فارغة. ستنقل قسائم الرصيد إلى هذا الملف مع الاحتفاظ بأرصدتها وتواريخ صلاحيتها. سيستمر المعرف القديم في العمل. لا يمكن التراجع عن هذه العملية.', mergeError: 'تعذر الدمج. تحقق من صلاحيات المالك أو المدير وأعد المحاولة.', mergeDone: 'تم دمج الملفين', title: 'Hospitality+', sub: 'كل إقامة تثري ملف ضيف واحداً · الهوية والتفضيلات والعناية الشخصية.', empty: 'لا يوجد ضيوف بعد · أنشئ أول ملف بزر «عميل جديد».',
      nationality: 'الجنسية', identity: 'جواز السفر / الهوية', language: 'اللغة', room: 'تفضيلات الغرفة', food: 'تفضيلات الطعام', allergies: 'الحساسيات', access: 'احتياجات خاصة', stays: 'الإقامات' },
  };

  // Demo directory — shown only when there's no real/paired store (pitch demo).
  var DEMO = [
    { name: 'Salma Fassi', phone: '0661 42 18 30', email: 'salma.fassi@gmail.com', city: 'Casablanca', birthday: '1988-03-14', gender: 'Femme', visits: 31, spend: 11780, points: 11780, consent: true, consentEmail: true, seg: 'vip', last: 2, firstSeen: 420 },
    { name: 'Nawal Karimi', phone: '0662 55 09 77', email: 'nawal.k@outlook.fr', city: 'Rabat', birthday: '1990-11-02', gender: 'Femme', visits: 24, spend: 3408, points: 3408, consent: true, consentEmail: false, seg: 'reg', last: 3, firstSeen: 300 },
    { name: 'Imane Saidi', phone: '0655 71 20 44', email: '', city: 'Tanger', birthday: '', gender: 'Femme', visits: 22, spend: 3124, points: 3124, consent: true, consentEmail: false, seg: 'reg', last: 7, firstSeen: 260 },
    { name: 'Karim Bennani', phone: '0670 88 12 05', email: 'k.bennani@gmail.com', city: 'Casablanca', birthday: '1983-06-21', gender: 'Homme', visits: 19, spend: 2698, points: 2698, consent: true, consentEmail: true, seg: 'reg', last: 5, firstSeen: 240 },
    { name: 'Youssef Amrani', phone: '0661 03 44 88', email: 'y.amrani@gmail.com', city: 'Marrakech', birthday: '1979-01-09', gender: 'Homme', visits: 14, spend: 6210, points: 6210, consent: true, consentEmail: true, seg: 'win', last: 41, firstSeen: 500 },
    { name: 'Mehdi Cherkaoui', phone: '0678 22 61 30', email: 'mehdi.c@gmail.com', city: 'Fès', birthday: '1995-08-17', gender: 'Homme', visits: 8, spend: 1136, points: 1136, consent: true, consentEmail: false, seg: 'new', last: 12, firstSeen: 22 },
    { name: 'Hind Moujahid', phone: '0654 90 71 12', email: '', city: 'Agadir', birthday: '', gender: 'Femme', visits: 6, spend: 940, points: 940, consent: false, consentEmail: false, seg: 'win', last: 38, firstSeen: 210 },
    { name: 'Walid Fassi', phone: '0663 18 55 40', email: 'walid.fassi@gmail.com', city: 'Casablanca', birthday: '1998-12-05', gender: 'Homme', visits: 5, spend: 720, points: 720, consent: true, consentEmail: true, seg: 'new', last: 9, firstSeen: 18 },
  ];

  function isRealTenant() {
    try { if (window.KiwiEnv && KiwiEnv.isReal && KiwiEnv.isReal()) return true; } catch (_) {} // hosted / signed-in → always real
    try { if (window.KiwiMe) return true; } catch (_) {}
    try {
      if (window.KiwiPlatform && typeof window.KiwiPlatform.isPaired === 'function' && window.KiwiPlatform.isPaired()) return true;
      var P = window.KiwiCaissePairing;
      if (P && P.isPaired && P.isPaired() && P.pairedVenue && (P.pairedVenue() || {}).merchant) return true;
      if (localStorage.getItem('kiwiPaired') === '1') {
        var pv = JSON.parse(localStorage.getItem('kiwiPairedVenue') || 'null');
        if ((pv && pv.merchant) || localStorage.getItem('kiwiLiveMerchant')) return true;
      }
    } catch (_) {}
    try { if (window.KiwiVenue && KiwiVenue.isCustom && KiwiVenue.isCustom()) return true; } catch (_) {}
    return false;
  }
  // Returns { rows:[…], real:bool }. Rows carry a uniform shape for the table.
  function load() {
    var KCl = window.KiwiClients;
    /* A real tenant with no book is an empty address book, not permission to
       fall through to Salma/Nawal and their phone numbers. */
    if (isRealTenant() && (!KCl || !KCl.hasBook || !KCl.hasBook())) {
      return { rows: [], real: true };
    }
    if (KCl && KCl.hasBook && KCl.hasBook() && (KCl.count() > 0 || isRealTenant())) {
      var rows = KCl.list().map(function (c) {
        return { id: c.id, name: c.name, phone: c.phone, email: c.email, city: c.city, address: c.address,
          birthday: c.birthday, gender: c.gender, notes: c.notes, hospitality: c.hospitality || {}, visits: c.visits, spend: c.spend,
          points: c.points, stamps: c.stamps || 0, lastSeen: c.lastSeen || 0, consent: c.consent, consentEmail: c.consentEmail, seg: KCl.segment(c),
          history: Array.isArray(c.history) ? c.history.slice() : [],
          /* Jamais vu en caisse : pas de dernière visite. 0 se lisait « aujourd'hui »
             sur une fiche qu'on venait seulement de créer. */
          last: daysSince(c.lastSeen) === Infinity ? null : daysSince(c.lastSeen), firstSeen: daysSince(c.firstSeen) };
      });
      return { rows: rows, real: true };
    }
    return { rows: DEMO.map(function (c, i) { const history = Array.from({length:c.visits}, function (_, visit) {
        const amount = Math.floor(c.spend * (visit + 1) / c.visits) - Math.floor(c.spend * visit / c.visits);
        var dish = ['Tajine poulet citron', 'Couscous royal', 'Pastilla au poulet', 'Salade marocaine', 'Brochettes kefta', 'Thé à la menthe'][(i + visit) % 6];
        return { ts: Date.now() - (c.last + visit * 7) * DAY, amount:amount, method:visit % 2 ? 'card' : 'cash', ref:String(4820 - i * 37 - visit * 5), items:[{ name:dish, qty:1 + (visit % 2) }] };
      });
      return Object.assign({ id: 'demo' + i, address: '', notes: '', history:history }, c); }), real: false };
  }

  var CSS = [
    '.cd{display:flex;flex-direction:column;gap:16px;min-width:0;}',
    '.cd-kpis{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:14px;}',
    '.cd-kpi{border:1px solid var(--n-200);border-radius:20px;background:var(--surface);padding:18px 20px;min-width:0;}',
    '.cd-kpi .l{display:flex;align-items:center;gap:8px;font-size:11px;font-weight:600;letter-spacing:.08em;text-transform:uppercase;color:var(--n-500);}',
    '.cd-kpi .l i{width:6px;height:6px;border-radius:50%;background:var(--atlas);flex:none;}',
    '.cd-kpi .v{font-size:32px;font-weight:600;line-height:1;letter-spacing:-.025em;margin-top:14px;font-variant-numeric:tabular-nums;color:var(--ink);}',
    '.cd-kpi .h{font-size:12px;color:var(--n-500);margin-top:8px;font-variant-numeric:tabular-nums;}',
    '.cd-kpi .h b{color:var(--atlas);font-weight:600;}',
    '.cd-kpi[data-cd-kpi]{cursor:pointer;transition:border-color .18s ease,box-shadow .18s ease;}.cd-kpi[data-cd-kpi]:hover{border-color:var(--n-300);}.cd-kpi[data-cd-kpi]:focus-visible{outline:2px solid var(--atlas);outline-offset:2px;}body .cd .cd-kpis .cd-kpi.cd-stat.on{border-color:var(--atlas);outline:2px solid var(--atlas);outline-offset:-2px;}body .cd .cd-kpis .cd-kpi.cd-stat.on .l{color:var(--atlas);}',
    '.cd-bar{display:flex;flex-direction:column;align-items:flex-start;gap:12px;}',
    '.cd-segs{display:flex;gap:2px;padding:4px;border-radius:999px;background:var(--n-100);border:1px solid var(--n-200);overflow-x:auto;scrollbar-width:none;max-width:100%;}',
    '.cd-segs::-webkit-scrollbar{display:none;}',
    /* Puces et tri sur une seule ligne : sur téléphone, une ligne de plus poussait la première fiche sous la barre du bas. */
    '.cd-segrow{display:flex;align-items:center;gap:10px;width:100%;min-width:0;}.cd-segrow .cd-segs{flex:1 1 auto;min-width:0;}.cd-segrow .cd-sort{flex:none;}@media (max-width:600px){.cd-sort>span{display:none;}}',
    '.cd-seg{flex:none;border:0;background:transparent;color:var(--n-600);font:inherit;font-size:13px;font-weight:500;padding:7px 11px;border-radius:999px;cursor:pointer;white-space:nowrap;transition:color .2s;}',
    '.cd-seg em{font-style:normal;color:var(--n-500);margin-inline-start:5px;font-variant-numeric:tabular-nums;}',
    '.cd-sort{display:inline-flex;gap:6px;align-items:center;font-size:13px;color:var(--n-600);}.cd-sort select{font:inherit;font-size:13px;padding:7px 10px;border-radius:10px;border:1px solid var(--n-200);background:var(--surface);color:var(--ink);min-height:36px;}',
    '.cd-tag.owes{background:color-mix(in srgb,#C0492F 14%,transparent);color:color-mix(in srgb,#C0492F 85%,var(--ink));}.cd-tag.avoir{background:color-mix(in srgb,var(--atlas) 14%,transparent);color:var(--atlas);}',
    '.cd-seg.on{color:var(--ink);}',
    '.cd-seg:not([data-kw-lens] *).on{background:var(--surface);box-shadow:0 1px 2px rgba(0,0,0,.08);}',
    '.genpage-body .cd-segs .kw-lens{background:var(--surface);box-shadow:0 1px 3px rgba(0,0,0,.10),inset 0 1px 0 rgba(255,255,255,.4);}',
    '.cd-seg:focus-visible{outline:2px solid var(--atlas);outline-offset:1px;}',
    '.cd-actions{display:flex;align-items:center;gap:8px;width:100%;flex-wrap:wrap;}',
    '.cd-field{position:relative;display:flex;align-items:center;flex:1;min-width:220px;}',
    '.cd-field svg{position:absolute;inset-inline-start:13px;width:18px;height:18px;color:var(--n-500);pointer-events:none;}',
    '.cd-search{width:100%;height:42px;box-sizing:border-box;padding:0 14px 0 40px;border:1px solid var(--n-200);border-radius:999px;font:inherit;font-size:14px;background:var(--surface);color:var(--ink);}',
    '[dir="rtl"] .cd-search{padding:0 40px 0 14px;}',
    '.cd-search:focus{outline:none;border-color:var(--atlas);box-shadow:0 0 0 3px color-mix(in srgb,var(--atlas) 14%,transparent);}',
    '.cd-exp{display:inline-flex;align-items:center;gap:7px;height:42px;box-sizing:border-box;padding:0 16px;border:1px solid var(--n-200);border-radius:999px;background:var(--surface);color:var(--ink);font:inherit;font-size:13.5px;font-weight:600;cursor:pointer;white-space:nowrap;}',
    '.cd-exp svg{width:18px;height:18px;flex:none;}',
    '.cd-exp:hover{border-color:var(--atlas);color:var(--atlas);}',
    '.cd-exp:focus-visible{outline:2px solid var(--atlas);outline-offset:2px;}',
    '.cd-exp.cd-new,.cd-exp.cd-camp{background:var(--atlas);color:#fff;border-color:var(--atlas);}',
    '.cd-exp.cd-new:hover,.cd-exp.cd-camp:hover{filter:brightness(1.07);color:#fff;}',
    '.cd-tblwrap{overflow-x:auto;border:1px solid var(--n-200);border-radius:20px;background:var(--surface);}',
    '.cd-tbl{width:100%;border-collapse:collapse;min-width:860px;}',
    '.cd-tbl th{font-size:11px;font-weight:600;letter-spacing:.07em;text-transform:uppercase;color:var(--n-500);text-align:start;padding:14px 16px;white-space:nowrap;border-bottom:1px solid var(--n-200);}',
    '.cd-tbl th.num,.cd-tbl td.num{text-align:end;font-variant-numeric:tabular-nums;}',
    '.cd-tbl td{padding:12px 16px;font-size:13.5px;border-top:1px solid var(--n-200);white-space:nowrap;color:var(--ink);}',
    '.cd-tbl tbody tr:first-child td{border-top:0;}',
    '.cd-tbl tbody tr{cursor:pointer;transition:background-color .12s;}',
    '.cd-tbl tbody tr:hover td{background:color-mix(in srgb,var(--atlas) 5%,transparent);}',
    '.cd-tbl td.mono{font-variant-numeric:tabular-nums;}',
    '.cd-who{display:flex;align-items:center;gap:12px;}',
    '.cd-av{width:34px;height:34px;border-radius:50%;display:grid;place-items:center;flex:none;font-size:12.5px;font-weight:600;letter-spacing:.02em;background:color-mix(in srgb,var(--atlas) 12%,transparent);color:var(--atlas);}',
    '.cd-nm{font-weight:600;}',
    '.cd-sub{display:block;font-size:12px;color:var(--n-500);font-weight:400;margin-top:2px;}',
    '.cd-muted{color:var(--n-500);}',
    '.cd-tag{display:inline-block;font-size:11.5px;font-weight:600;padding:4px 10px;border-radius:999px;}',
    '.cd-tag.reg{background:var(--mint-soft);color:#075238;}.cd-tag.vip{background:#FBF0D6;color:#8A6210;}.cd-tag.new{background:#E4ECF8;color:#3E78C9;}.cd-tag.win{background:#FBE3DD;color:#C0492F;}',
    '.cd-ok{color:var(--atlas);font-weight:700;}.cd-no{color: var(--n-500);}',
    '.cd-empty{display:flex;flex-direction:column;align-items:center;text-align:center;gap:10px;padding:56px 20px;border:1px dashed var(--n-200);border-radius:20px;background:var(--surface);}',
    '.cd-empty-ic{width:56px;height:56px;border-radius:50%;display:grid;place-items:center;background:color-mix(in srgb,var(--atlas) 10%,transparent);color:var(--atlas);margin-bottom:4px;}',
    '.cd-empty-ic svg{width:28px;height:28px;}',
    '.cd-empty b{font-size:17px;font-weight:600;color:var(--ink);text-wrap:balance;}',
    '.cd-empty p{margin:0;max-width:44ch;color:var(--n-500);font-size:14px;line-height:1.5;text-wrap:pretty;}',
    '.cd-empty .cd-exp{margin-top:8px;}',
    '.cd-drow{display:flex;justify-content:space-between;gap:16px;padding:11px 0;border-top:1px solid var(--n-200);font-size:13.5px;}',
    '.cd-drow a{color:var(--atlas);text-decoration:none;font-weight:600;}',
    '.cd-contact{display:flex;flex-wrap:wrap;gap:8px;margin:2px 0 14px;}',
    '.cd-act{display:inline-flex;align-items:center;justify-content:center;min-height:40px;padding:0 16px;border-radius:999px;border:1px solid var(--n-200);background:var(--surface,#FFFDFA);color:var(--atlas);font-weight:600;font-size:13.5px;text-decoration:none;}',
    '.cd-act:first-child{background:var(--atlas);border-color:var(--atlas);color:#F7F5F0;}', 'html[data-theme="dark"] .cd-act:first-child{color:#0A0F0D;}',
    '.cd-grabber{width:36px;height:5px;margin:-8px auto 8px;border-radius:999px;background:rgba(10,15,13,.18);}',
    '@media (max-width:600px){.cd-history-row{grid-template-columns:1fr auto;}.cd-history-items{grid-column:1 / -1;grid-row:2;}}',
    '.cd-drow:first-child{border-top:0;}.cd-drow .k{color:var(--n-500);}.cd-drow .v{font-weight:600;text-align:end;word-break:break-word;}',
    '.cd-f-sub{color:var(--n-500);font-size:13px;margin:2px 0 14px;}',
    '.cd-f-grid{display:grid;grid-template-columns:1fr 1fr;gap:10px 12px;}',
    '.cd-f{display:flex;flex-direction:column;gap:6px;font-size:12.5px;color:var(--n-600);min-width:0;}',
    '.cd-f input,.cd-f select{padding:11px 12px;border:1px solid var(--n-200);border-radius:10px;font-size:14px;background:var(--surface);color:var(--ink);min-width:0;}',
    '.cd-f input:focus,.cd-f select:focus{outline:none;border-color:var(--atlas);box-shadow:0 0 0 3px rgba(11,110,79,.12);}',
    '.cd-consent-hint{font-size:13px;line-height:1.5;color:var(--ink);margin:14px 0 0;}',
    '.cd-f-check{display:flex;align-items:center;gap:8px;font-size:13px;margin-top:12px;cursor:pointer;}',
    '.cd-f-check input{width:17px;height:17px;accent-color:var(--atlas);flex:none;}',
    '.cd-f-actions{display:flex;justify-content:flex-end;gap:10px;margin-top:18px;}',
    '.cd-history{margin-top:18px;}.cd-history-title{font:600 13px/1.2 inherit;margin-bottom:8px;color:var(--ink);}',
    '.cd-history-list{border:1px solid var(--n-200);border-radius:14px;overflow:hidden;background:var(--surface);}',
    '.cd-history-row{display:grid;grid-template-columns:minmax(112px,.7fr) minmax(180px,1.7fr) auto;gap:14px;align-items:start;padding:13px 14px;border-top:1px solid var(--n-200);font-size:13px;}',
    '.cd-history-row:first-child{border-top:0;}.cd-history-date,.cd-history-meta{color:var(--n-500);font-size:12px;}.cd-history-method{display:block;margin-top:3px;color:var(--ink);font-weight:600;}',
    '.cd-history-items{font-weight:600;line-height:1.4;overflow-wrap:anywhere;}.cd-history-meta{display:block;margin-top:4px;}.cd-history-amount{font-weight:700;white-space:nowrap;font-feature-settings:"tnum" 1;}',
    '.cd-history-empty{padding:22px 16px;text-align:center;color:var(--n-500);font-size:13px;}.cd-history-empty b{display:block;color:var(--ink);margin-bottom:4px;}',
    '@media(max-width:760px){.cd-kpis{grid-template-columns:repeat(2,minmax(0,1fr));gap:10px;}.cd-kpi{padding:14px 16px;border-radius:16px;}.cd-kpi .v{font-size:26px;margin-top:10px;}',
    '  .cd-actions .cd-exp:not(.cd-new) span{display:none;}.cd-actions .cd-exp:not(.cd-new){width:42px;padding:0;justify-content:center;}.cd-field{flex-basis:100%;}.cd-actions .cd-new{flex:1;justify-content:center;}}',
    '@media(max-width:620px){.cd-history-row{grid-template-columns:1fr auto;}.cd-history-date{grid-column:1/-1}.cd-history-amount{grid-column:2;grid-row:2}.cd-history-items{grid-column:1;grid-row:2}.cd-f-grid{grid-template-columns:1fr;}}',
    'html[data-theme="dark"] .cd-history-list{border-color:var(--n-200);}',
    /* Phone: the table scrolls sideways, so the name stays pinned at the start
       instead of scrolling away from the spend it explains. Opaque: --surface
       is a translucent lift in the Vexel skin, so it is laid over the page
       colour or the scrolled cells show through the name. */
    '@media(max-width:760px){.cd-tbl th:first-child,.cd-tbl td:first-child{position:sticky;inset-inline-start:0;z-index:1;background:linear-gradient(var(--surface),var(--surface)),var(--kno-bg,var(--paper));box-shadow:inset -1px 0 0 var(--n-200);}',
    '  .cd-seg{min-height:44px;}.cd-field input,.cd-field select,.cd-f-grid input,.cd-f-grid select,.cd-f-grid textarea{font-size:16px;}}',
    /* Phone, the client book (not the hotel register): one card per client
       instead of a table that still scrolled sideways for the phone and the
       spend (Fable, 30 Nov 2026; Square and Loyverse do cards). Name and spend
       on the first line, phone and last visit under them, then the tags.
       E-mail, visits and points stay on the client's sheet. Columns stay in
       the DOM: a tap still opens the client, the sort still applies. */
    '@media(max-width:760px){.cd-tbl.cd-cards,.cd-tbl.cd-cards tbody{display:block;width:100%;min-width:0;}.cd-tbl.cd-cards thead{display:none;}',
    '  .cd-tbl.cd-cards tr{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:6px 12px;align-items:center;padding:14px 16px;border-bottom:1px solid var(--n-200);}',
    '  .cd-tbl.cd-cards td,.cd-tbl.cd-cards td:first-child{display:block;position:static;padding:0;border:0;background:none;box-shadow:none;min-width:0;white-space:normal;}',
    '  .cd-tbl.cd-cards td:nth-child(1){grid-area:1/1;}.cd-tbl.cd-cards td:nth-child(5){grid-area:1/2;text-align:end;font-weight:600;}',
    '  .cd-tbl.cd-cards td:nth-child(2){grid-area:2/1;color:var(--n-600);}.cd-tbl.cd-cards td:nth-child(8){grid-area:2/2;text-align:end;}',
    '  .cd-tbl.cd-cards td:nth-child(7){grid-column:1/-1;grid-row:3;}.cd-tbl.cd-cards td:nth-child(7):empty{display:none;}',
    '  .cd-tbl.cd-cards td:nth-child(3),.cd-tbl.cd-cards td:nth-child(4),.cd-tbl.cd-cards td:nth-child(6){display:none;}.cd-tbl.cd-cards tr.cd-picked{background:color-mix(in srgb,var(--atlas) 9%,transparent);}.cd-tbl.cd-cards tr.cd-picked td{background:none;}}',
  ].join('');
  /* Carnet · Fidélisation : one Clients destination, two pages (owner, 29 Nov 2026).
     customer-retention.js paints the same switch; the style lives here, loaded at boot. */
  CSS += '.cx-switch{display:inline-flex;width:max-content;max-width:100%;justify-self:start;align-self:flex-start;gap:2px;padding:4px;margin:0 0 20px;border-radius:999px;background:var(--n-100);border:1px solid var(--n-200);}'
    + '.cx-sw{border:0;background:transparent;color:var(--n-600);font:inherit;font-size:14px;font-weight:600;padding:8px 18px;border-radius:999px;cursor:pointer;white-space:nowrap;min-height:40px;}'
    + '.cx-sw.on{color:var(--ink);}.cx-sw:not([data-kw-lens] *).on{background:var(--surface);box-shadow:0 1px 2px rgba(0,0,0,.08);}'
    + '.genpage-body .cx-switch .kw-lens{background:var(--surface);box-shadow:0 1px 3px rgba(0,0,0,.10),inset 0 1px 0 rgba(255,255,255,.4);}'
    + '.cx-sw:focus-visible{outline:2px solid var(--atlas);outline-offset:1px;}';
  CSS += '.cd-pickbar{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:10px;padding:10px 12px 10px 16px;border:1px solid color-mix(in srgb,var(--atlas) 35%,var(--n-200));border-radius:16px;background:color-mix(in srgb,var(--atlas) 6%,var(--surface));font-size:13.5px;color:var(--ink);}'
    + '.cd-pickbar b{font-variant-numeric:tabular-nums;color:var(--atlas);}.cd-pickbtns{display:flex;gap:8px;}.cd-pickbtns button[disabled]{opacity:.45;cursor:not-allowed;}'
    + '.cd-tbl tbody tr.cd-picked td{background:color-mix(in srgb,var(--atlas) 9%,transparent);}.cd-tbl tr.cd-picked .cd-av{background:var(--atlas);color:var(--paper);}.cd-av svg{width:18px;height:18px;}'
    + '#cd-pickbar:empty{display:none;}';
  var st = document.createElement('style'); st.textContent = CSS; document.head.appendChild(st);

  function csvExport(rows, T) {
    var head = [T.th.name, T.th.phone, T.th.email, T.th.city, T.birthday, T.th.visits, T.th.spend, T.th.points, T.th.seg, T.consentWa, T.consentEmail];
    var body = rows.map(function (c) {
      return [c.name || '', c.phone || '', c.email || '', c.city || '', c.birthday || '', c.visits || 0, window.KiwiClientNumbers.csv(c.spend), c.points || 0, SEG_LBL(T, c.seg), c.consent ? 'oui' : 'non', c.consentEmail ? 'oui' : 'non'];
    });
    if (hospitalityMode()) {
      var H = HOTEL[lang()] || HOTEL.fr;
      head = head.concat([H.nationality, H.identity, H.language, H.room, H.food, H.allergies, H.access]);
      body = body.map(function (r, i) {
        var h = rows[i].hospitality || {};
        return r.concat([h.nationality || '', [h.documentType, h.documentNumber].filter(Boolean).join(' · '), h.preferredLanguage || '', h.roomPreferences || '', h.foodPreferences || '', h.allergies || '', h.accessibilityNeeds || '']);
      });
    }
    var csvCell = function (v) {
      var s = String(v == null ? '' : v);
      // Excel/LibreOffice execute cells beginning with these characters. Client
      // names and emails are untrusted input, even when correctly CSV-quoted.
      if (/^[\t\r ]*[=+\-@]/.test(s)) s = "'" + s;
      return '"' + s.replace(/"/g, '""') + '"';
    };
    var csv = [head].concat(body).map(function (r) { return r.map(csvCell).join(','); }).join('\r\n');
    try {
      var blob = new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8;' });
      var url = URL.createObjectURL(blob);
      var a = document.createElement('a'); a.href = url; a.download = 'kiwi-clients.csv';
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(function () { URL.revokeObjectURL(url); }, 1500);
    } catch (_) {}
  }

  /* Customer retention (assets/customer-retention.js) reads the same rows,
     with the same real-or-demo rule, rather than a second guess of its own. */
  window.KiwiClientsDirectory = { load: load };

  window.Kiwi.handlers['clients-directory'] = function () {
    var T = STR[lang()] || STR.fr;
    var hotel = hospitalityMode();
    var H = HOTEL[lang()] || HOTEL.fr;
    if (hotel) T = Object.assign({}, T, { title: H.title, sub: H.sub, empty: H.empty });
    var data = load();
    var all = data.rows.slice().sort(function (a, b) { return (b.spend || 0) - (a.spend || 0); });
    var state = { q: '', seg: 'all', sort: 'spend', pick: null, has: '' };   /* has : la tuile choisie (téléphone, e-mail, contactables) filtre la liste */
    /* Qui doit un solde (notes ouvertes) et qui porte un avoir : lus sur le
       serveur, règles partagées avec la caisse (assets/client-filters.js). Tant
       qu'ils ne sont pas arrivés, ces deux puces comptent zéro, jamais un faux. */
    var money = { owes: new Map(), avoir: new Map() }, filtersLib = null;
    var moneyOf = function (c, k) { return money[k].get(String(c.id)) || 0; };
    function segMatch(c, id) {
      if (id === 'all') return true;
      if (id === 'owes' || id === 'avoir') return moneyOf(c, id) > 0;
      if (id === 'once') return (c.visits || 0) === 1;
      return c.seg === id;
    }

    function withEmail() { return all.filter(function (c) { return c.email; }).length; }
    function withPhone() { return all.filter(function (c) { return c.phone; }).length; }
    function contactable() { return all.filter(function (c) { return c.consent; }).length; }

    function filtered() {
      var q = state.q.trim();
      return all.filter(function (c) {
        if (state.seg !== 'all' && !segMatch(c, state.seg)) return false;
        if ((state.has === 'phone' && !c.phone) || (state.has === 'email' && !c.email) || (state.has === 'ok' && !c.consent)) return false;
        if (!q) return true;
        var extra = [SEG_LBL(T, c.seg)].concat(hotel ? Object.keys(c.hospitality || {}).map(function (k) { return c.hospitality[k]; }) : []);
        return searchMatch(c, q, extra) || !!(window.KiwiPhone && window.KiwiPhone.same(c.phone, q));
      });
    }

    /* Un client jamais vu à la caisse : le point se dit au survol et au lecteur d'écran. */
    function lastCell(d) { return d == null ? '<span title="' + esc(T.never) + '" aria-label="' + esc(T.never) + '">·</span>' : T.ago(d); }
    function initials(name) {
      var parts = String(name || '').trim().split(/\s+/).filter(Boolean);
      return esc(((parts[0] || '·').charAt(0) + (parts.length > 1 ? parts[parts.length - 1].charAt(0) : '')).toUpperCase());
    }
    function whoCell(c, sub) {
      return '<td><div class="cd-who"><span class="cd-av" aria-hidden="true">' + (picked(c) ? ico('check') : initials(c.name || c.phone)) + '</span><span class="cd-nm">' +
        esc(c.name || T.none) + (sub ? '<span class="cd-sub">' + esc(sub) + '</span>' : '') + '</span></div></td>';
    }
    /* « Même client » : tant que le patron choisit, la ligne se coche au lieu d'ouvrir la fiche. */
    function picked(c) { return !!state.pick && state.pick.indexOf(c.id) >= 0; }
    function trOpen(c) { return '<tr data-cd-id="' + esc(c.id) + '"' + (state.pick ? ' class="' + (picked(c) ? 'cd-picked' : 'cd-pickable') + '" aria-selected="' + picked(c) + '"' : '') + '>'; }
    function pickBar() {
      if (!state.pick) return '';
      return '<div class="cd-pickbar" role="status"><span>' + esc(T.samePick) + ' · <b>' + state.pick.length + '/2</b></span>' +
        '<span class="cd-pickbtns"><button type="button" class="cd-exp" data-cd-pick-cancel>' + esc(T.sameCancel) + '</button>' +
        '<button type="button" class="cd-exp cd-new" data-cd-pick-go' + (state.pick.length === 2 ? '' : ' disabled') + '>' + ico('merge') + '<span>' + esc(T.sameGo) + '</span></button></span></div>';
    }
    function rowHtml(c) {
      if (hotel) {
        var h = c.hospitality || {};
        var identity = [h.documentType, h.documentNumber].filter(Boolean).join(' · ') || T.none;
        return trOpen(c) +
          whoCell(c, h.preferredLanguage) +
          '<td class="mono">' + esc(c.phone || T.none) + '</td>' +
          '<td>' + esc(h.nationality || T.none) + '</td>' +
          '<td class="mono">' + esc(identity) + '</td>' +
          '<td>' + esc(h.roomPreferences || T.none) + '</td>' +
          '<td class="' + (h.allergies ? '' : 'cd-muted') + '">' + esc(h.allergies || T.none) + '</td>' +
          '<td class="num">' + (c.visits || 0) + '</td>' +
          '<td class="num">' + fmt(c.spend) + ' ' + T.currency + '</td>' +
          '<td class="cd-muted">' + lastCell(c.last) + '</td></tr>';
      }
      return trOpen(c) +
        whoCell(c, c.city) +
        '<td class="mono">' + esc(c.phone || T.none) + '</td>' +
        '<td class="' + (c.email ? '' : 'cd-muted') + '">' + esc(c.email || T.none) + '</td>' +
        '<td class="num">' + (c.visits || 0) + '</td>' +
        '<td class="num">' + fmt(c.spend) + ' ' + T.currency + '</td>' +
        '<td class="num">' + fmt(c.points) + '</td>' +
        '<td><span class="cd-tag ' + c.seg + '">' + SEG_LBL(T, c.seg) + '</span>' + moneyTags(c) + '</td>' +
        '<td class="cd-muted">' + lastCell(c.last) + '</td></tr>';
    }
    function tableHtml() {
      var rows = sorted(filtered());
      if (!rows.length) {
        if (!all.length) return '<div class="cd-empty"><span class="cd-empty-ic">' + ico('group') + '</span><b>' + esc(T.emptyTitle) + '</b><p>' + esc(T.emptyText) + '</p>' +
          '<button type="button" class="cd-exp cd-new" data-cd-new>' + ico('personAdd') + '<span>' + esc(T.newShort) + '</span></button></div>';
        return '<div class="cd-empty"><span class="cd-empty-ic">' + ico('search') + '</span><b>' + esc(T.noMatch) + '</b><p>' + esc(T.noMatchText) + '</p>' +
          '<button type="button" class="cd-exp" data-cd-clear>' + esc(T.clear) + '</button></div>';
      }
      if (hotel) return '<div class="cd-tblwrap" tabindex="0" role="region" aria-label="' + esc(T.title) + '"><table class="cd-tbl"><thead><tr>' +
        [T.th.name, T.th.phone, H.nationality, H.identity, H.room, H.allergies, H.stays, T.th.spend, T.th.last].map(function (label, i) { return '<th' + (i === 6 || i === 7 ? ' class="num"' : '') + '>' + esc(label) + '</th>'; }).join('') +
        '</tr></thead><tbody>' + rows.map(rowHtml).join('') + '</tbody></table></div>';
      return '<div class="cd-tblwrap" tabindex="0" role="region" aria-label="' + esc(T.title) + '"><table class="cd-tbl cd-cards"><thead><tr>' +
        ['name', 'phone', 'email', 'visits', 'spend', 'points', 'seg', 'last'].map(function (k) { return '<th' + (k === 'visits' || k === 'spend' || k === 'points' ? ' class="num"' : '') + '>' + T.th[k] + '</th>'; }).join('') +
        '</tr></thead><tbody>' + rows.map(rowHtml).join('') + '</tbody></table></div>';
    }
    var SEGS = ['all', 'owes', 'avoir', 'once', 'reg', 'vip', 'new', 'win'];
    function segCount(id) { return id === 'all' ? all.length : all.filter(function (c) { return segMatch(c, id); }).length; }
    function sorted(rows) {
      if (filtersLib && state.sort !== 'spend') return filtersLib.sortClients(rows, state.sort, money);
      return rows.slice().sort(function (a, b) { return (b.spend || 0) - (a.spend || 0); });
    }
    function sortSelect() {
      return '<label class="cd-sort"><span>' + esc(T.sortBy) + '</span><select id="cd-sort" aria-label="' + esc(T.sortBy) + '">' + ['spend', 'recent', 'visits', 'owes', 'name', 'birthday'].map(function (k) {
        return '<option value="' + k + '"' + (k === state.sort ? ' selected' : '') + '>' + esc(T.sorts[k]) + '</option>'; }).join('') + '</select></label>';
    }
    function moneyTags(c) {
      var o = moneyOf(c, 'owes'), a = moneyOf(c, 'avoir');
      return (o ? ' <span class="cd-tag owes">' + esc(T.owesTag) + ' ' + fmt(o / 100) + ' ' + T.currency + '</span>' : '') +
        (a ? ' <span class="cd-tag avoir">' + esc(T.avoirTag) + ' ' + fmt(a / 100) + ' ' + T.currency + '</span>' : '');
    }
    function segChips() {
      return SEGS.map(function (id) {
        var on = state.seg === id;
        return '<button type="button" class="cd-seg' + (on ? ' on' : '') + '" data-lens-item data-cd-seg="' + id + '" aria-pressed="' + on + '">' + T.seg[id] + '<em>' + segCount(id) + '</em></button>';
      }).join('');
    }
    function share(n) { return all.length ? Math.round(n / all.length * 100) + ' % ' + T.ofBook : T.noneYet; }
    function kpi(id, label, value, hint) {
      var on = id === 'total' ? !state.has : state.has === id;
      return '<div class="cd-kpi cd-stat' + (on && state.has ? ' on' : '') + '" data-cd-kpi="' + id + '" role="button" tabindex="0" aria-pressed="' + on + '"><div class="l"><i></i>' + esc(String(label).charAt(0).toUpperCase() + String(label).slice(1)) + '</div><div class="v">' + fmt(value) + '</div><div class="h">' + esc(hint) + '</div></div>';
    }
    function kpis() {
      return kpi('total', T.total, all.length, T.shared) + kpi('phone', T.withPhone, withPhone(), share(withPhone())) +
        kpi('email', T.withEmail, withEmail(), share(withEmail())) + kpi('ok', T.consented, contactable(), share(contactable()));
    }

    var body = '<div class="gk-reveal-root cd">' +
      (Kiwi.handlers['customer-retention'] ? '<div class="cx-switch" data-lens-demo role="tablist" aria-label="' + esc(T.title) + '">' +
        '<button type="button" role="tab" class="cx-sw on" data-lens-item aria-selected="true">' + esc(T.book) + '</button>' +
        '<button type="button" role="tab" class="cx-sw" data-lens-item aria-selected="false" id="cd-retention" data-action="customer-retention" data-feature="crm">' + esc(T.retention) + '</button></div>' : '') +
      '<div class="cd-kpis" id="cd-stats">' + kpis() + '</div>' +
      '<div class="cd-bar">' +
        '<div class="cd-actions">' +
          '<label class="cd-field">' + ico('search') + '<input class="cd-search" id="cd-q" type="search" placeholder="' + esc(T.search) + '" aria-label="' + esc(T.search) + '"></label>' +
          '<button data-activation=money type="button" class="cd-exp" id="cd-exp" title="' + esc(T.export) + '">' + ico('download') + '<span>' + T.export + '</span></button>' +
          '<button type="button" class="cd-exp" id="cd-loyalty" data-feature="loyalty" title="' + esc(T.program) + '">' + ico('redeem') + '<span>' + T.loyalty + '</span></button>' +
          (campaignsEnabled() ? '<button type="button" class="cd-exp cd-camp" id="cd-campaign" aria-label="' + esc(T.campaign) + '">' + ico('campaign') + '<span>' + T.campaign + '</span></button>' : '') +
          (data.real && window.KiwiClients && KiwiClients.bookId ? '<button type="button" class="cd-exp" id="cd-same" title="' + esc(T.same) + '" aria-label="' + esc(T.same) + '">' + ico('merge') + '<span>' + esc(T.same) + '</span></button>' : '') +
          '<button type="button" class="cd-exp cd-new" id="cd-new">' + ico('personAdd') + '<span>' + esc(T.newShort) + '</span></button>' +
        '</div>' +
        '<div class="cd-segrow"><div class="cd-segs" id="cd-segs" data-lens-demo role="group" aria-label="' + esc(T.th.seg) + '">' + segChips() + '</div>' + sortSelect() + '</div>' +
      '</div>' +
      '<div id="cd-pickbar">' + pickBar() + '</div><div id="cd-table">' + tableHtml() + '</div></div>';

    // Render IN-FLOW like every other sidebar destination (Terminaux, Équipe…) —
    // the dashboard shell + sidebar stay visible instead of a full-viewport takeover.
    var d = (Kiwi.appPage
      ? Kiwi.appPage('crm', { title: T.title, subtitle: T.sub, body: body })
      : Kiwi.drawer({ title: T.title, subtitle: T.sub, fullpage: true, body: body }));
    // appPage highlights [data-nav]; the CRM link is [data-action], so mark it here.
    try {
      document.querySelectorAll('.sidebar nav a').forEach(function (a) { a.classList.remove('active'); });
      document.querySelectorAll('.sidebar nav a[data-action="clients-directory"], .sidebar nav a[data-action="growth-crm"]').forEach(function (a) { a.classList.add('active'); });
    } catch (_) {}
    if (window.KiwiKit) KiwiKit.reveal(d.el.querySelector('.gk-reveal-root'));
    var root = d.el;
    /* What the page draws, published for a reader. The 2027 dashboard's
       Customers page was that reader and was removed (owner, 2026-10-27), so
       this publishes to nobody today; the shipped book is unaffected. */
    var kitModel = null;
    function kitPublish() {
      var rows = filtered();
      kitModel = {
        seg: state.seg, q: state.q, known: all.length, contactable: contactable(),
        counts: SEGS.reduce(function (o, id) { o[id] = segCount(id); return o; }, {}),
        rows: rows.map(function (c) {
          return { id: c.id, name: c.name || c.phone || T.none, city: c.city || '', last: T.ago(c.last),
            spend: fmt(c.spend) + ' ' + T.currency, seg: c.seg, status: SEG_LBL(T, c.seg) };
        }),
        empty: rows.length ? null : (all.length ? { title: T.noMatch, text: T.noMatchText, clear: T.clear } : { title: T.emptyTitle, text: T.emptyText, add: T.newShort }),
        /* The overflow holds what the shipped bar shows (a module that is off
           hides its button). */
        more: ['exp', 'loyalty', 'campaign'].filter(function (k) {
          var b = root.querySelector('#cd-' + k);
          return b && getComputedStyle(b).display !== 'none' && !b.hidden;
        })
      };
      try { window.dispatchEvent(new CustomEvent('kiwi:customers-model')); } catch (_) {}
    }
    window.KiwiClientsPage = { model: function () { return kitModel; }, page: function () { return root; } };
    function rerenderTable() { root.querySelector('#cd-pickbar').innerHTML = pickBar(); root.querySelector('#cd-table').innerHTML = tableHtml(); kitPublish(); }
    function sameClient(ids) {
      var book = KiwiClients.bookId();
      import('./client-merge.js?v=1').then(function (lib) {
        lib.openSameClient({ Kiwi: Kiwi, clients: KiwiClients, book: book, lang: lang(), ids: ids, fmt: fmt, currency: T.currency,
          done: function () { state.pick = null; refreshData(); } });
      });
    }
    function rerenderSegs() {
      root.querySelectorAll('[data-cd-seg]').forEach(function (b) {
        var id = b.getAttribute('data-cd-seg'), on = state.seg === id;
        b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on));
        var em = b.querySelector('em'); if (em) em.textContent = segCount(id);
      });
    }

    var q = root.querySelector('#cd-q');
    q.addEventListener('input', function () { state.q = q.value; rerenderTable(); });
    root.querySelector('#cd-sort').addEventListener('change', function (e) { state.sort = e.target.value; rerenderTable(); });
    var bookMerchant = data.real && window.KiwiClients && KiwiClients.bookId ? KiwiClients.bookId() : '';
    import('./client-filters.js?v=4').then(function (lib) {
      filtersLib = lib;
      return bookMerchant ? lib.loadClientMoney(bookMerchant) : null;
    }).then(function (m) {
      if (!m || !root.isConnected) return;
      /* Rien à montrer (hors ligne, ou personne ne doit rien) : la table reste
         telle quelle, une réécriture sous le doigt avalait le toucher sur une fiche. */
      money = m; rerenderSegs();
      if (m.owes.size || m.avoir.size) rerenderTable();
    }).catch(function () { /* hors ligne : les deux puces restent à zéro */ });
    root.addEventListener('click', function (e) {
      var sg = e.target.closest('[data-cd-seg]');
      if (sg) { state.seg = sg.getAttribute('data-cd-seg'); rerenderSegs(); rerenderTable(); return; }
      var kp = e.target.closest('[data-cd-kpi]');
      if (kp) { var kid = kp.getAttribute('data-cd-kpi'); state.has = kid === 'total' || state.has === kid ? '' : kid; rerenderStats(); rerenderTable(); return; }
      if (e.target.closest('#cd-same')) { state.pick = state.pick ? null : []; rerenderTable(); return; }
      if (e.target.closest('[data-cd-pick-cancel]')) { state.pick = null; rerenderTable(); return; }
      if (e.target.closest('[data-cd-pick-go]')) { if (state.pick && state.pick.length === 2) sameClient(state.pick.slice()); return; }
      if (e.target.closest('#cd-new,[data-cd-new]')) { openNewClient(); return; }
      if (e.target.closest('[data-cd-clear]')) { state.seg = 'all'; state.q = ''; state.has = ''; q.value = ''; rerenderSegs(); rerenderStats(); rerenderTable(); return; }
      if (e.target.closest('#cd-exp')) { csvExport(filtered(), T); Kiwi.toast && Kiwi.toast(T.export, { type: 'success', desc: fmt(filtered().length) + ' ' + T.total }); return; }
      if (e.target.closest('#cd-loyalty')) { if (window.Kiwi.handlers && Kiwi.handlers['loyalty']) Kiwi.handlers['loyalty'](); return; }
      // In-flow: growth-crm's appPage replaces this page's host, so no close() needed
      // (calling it would flash the home page in between).
      if (e.target.closest('#cd-campaign')) { if (campaignsEnabled() && window.Kiwi.handlers && Kiwi.handlers['growth-crm']) Kiwi.handlers['growth-crm'](); return; }
      var tr = e.target.closest('[data-cd-id]');
      if (tr && state.pick) {
        var id = tr.getAttribute('data-cd-id'), at = state.pick.indexOf(id);
        if (at >= 0) state.pick.splice(at, 1); else { state.pick.push(id); if (state.pick.length > 2) state.pick.shift(); }
        rerenderTable(); return;
      }
      if (tr) { openDetail(all.filter(function (c) { return c.id === tr.getAttribute('data-cd-id'); })[0], T, moneyOf); }
    });

    root.addEventListener('keydown', function (e) { var kp = (e.key === 'Enter' || e.key === ' ') && e.target.closest && e.target.closest('[data-cd-kpi]'); if (kp) { e.preventDefault(); kp.click(); } });

    // Ticket #0004 · dashboard-native creation: reception has no till, so the
    // directory creates fiches itself through the same shared book + server
    // sync as the caisse (KiwiClients.upsert), with the same validation.
    function openNewClient() {
      if (!window.KiwiClients || !window.Kiwi.modal) return;
      var F = T.form;
      var fld = function (id, label, inner) { return '<label class="cd-f"><span>' + esc(label) + '</span>' + inner + '</label>'; };
      var inp = function (id, val, ph, type) { return '<input id="' + id + '" value="' + esc(val || '') + '"' + (type ? ' type="' + type + '"' : '') + (ph ? ' placeholder="' + esc(ph) + '"' : '') + ' autocomplete="off">'; };
      var hotelBox = hotel ?
        fld('cdn-h-nationality', H.nationality, inp('cdn-h-nationality', '', '')) +
        fld('cdn-h-identity', H.identity, inp('cdn-h-identity', '', '')) +
        fld('cdn-h-language', H.language, inp('cdn-h-language', '', '')) +
        fld('cdn-h-room', H.room, inp('cdn-h-room', '', '')) +
        fld('cdn-h-food', H.food, inp('cdn-h-food', '', '')) +
        fld('cdn-h-allergies', H.allergies, inp('cdn-h-allergies', '', '')) +
        fld('cdn-h-access', H.access, inp('cdn-h-access', '', '')) : '';
      var m = window.Kiwi.modal({ tag: F.title, title: hotel ? H.title + ' · ' + F.title : F.title, width: 520,
        body: '<p class="cd-f-sub">' + esc(F.sub) + '</p><div class="cd-f-grid">' +
        fld('cdn-name', T.th.name, inp('cdn-name', '', '')) +
        fld('cdn-phone', T.th.phone, inp('cdn-phone', '', '06…')) +
        fld('cdn-email', T.th.email, inp('cdn-email', '', '', 'email')) +
        fld('cdn-city', T.th.city, inp('cdn-city', '', '')) +
        fld('cdn-birthday', T.birthday, inp('cdn-birthday', '', '', 'date')) +
        '<label class="cd-f"><span>' + esc(T.gender) + '</span><select id="cdn-gender"><option value=""></option>' + ['Femme','Homme','Autre'].map(function (g) { return '<option value="' + g + '">' + esc(genderLabel(g)) + '</option>'; }).join('') + '</select></label>' +
        hotelBox +
        fld('cdn-notes', T.notes, inp('cdn-notes', '', '')) +
        '</div><p class="cd-consent-hint" id="cdn-consent-hint">' + esc(F.consentHint) + '</p>' +
        '<label class="cd-f-check"><input type="checkbox" id="cdn-consent" aria-describedby="cdn-consent-hint"><span>' + esc(T.consentWa) + '</span></label>' +
        '<label class="cd-f-check"><input type="checkbox" id="cdn-consent-email" aria-describedby="cdn-consent-hint"><span>' + esc(T.consentEmail) + '</span></label>' +
        '<div class="cd-f-actions"><button class="cd-exp" data-close>' + esc(F.cancel) + '</button><button data-activation=write class="cd-exp cd-new" data-save>' + esc(F.save) + '</button></div>' });
      var val = function (sel) { var n = m.el.querySelector(sel); return n ? String(n.value || '').trim() : ''; };
      m.el.addEventListener('click', function (e) {
        if (e.target.closest('[data-close]')) { m.close(); return; }
        if (!e.target.closest('[data-save]')) return;
        var name = val('#cdn-name'), phone = val('#cdn-phone');
        if (!name && !phone) { Kiwi.toast && Kiwi.toast(F.needNameOrPhone, { type: 'warn' }); return; }
        if (phone && window.KiwiPhone && !window.KiwiPhone.valid(phone)) { Kiwi.toast && Kiwi.toast(F.badPhone, { type: 'warn' }); return; }
        var consent = !!m.el.querySelector('#cdn-consent').checked;
        if (phone) {
          var dupe = KiwiClients.findByPhone(phone);
          if (dupe) { m.close(); openDetail(all.filter(function (c) { return c.id === dupe.id; })[0] || dupe, T, moneyOf); Kiwi.toast && Kiwi.toast(F.alreadyExists, { type: 'info' }); return; }
        }
        var rec = KiwiClients.upsert({
          id: '', name: name, phone: phone, email: val('#cdn-email'), city: val('#cdn-city'),
          birthday: val('#cdn-birthday'), gender: val('#cdn-gender'), notes: val('#cdn-notes'),
          hospitality: hotel ? { nationality: val('#cdn-h-nationality'), documentType: '', documentNumber: val('#cdn-h-identity'),
            preferredLanguage: val('#cdn-h-language'), roomPreferences: val('#cdn-h-room'), foodPreferences: val('#cdn-h-food'),
            allergies: val('#cdn-h-allergies'), accessibilityNeeds: val('#cdn-h-access') } : {},
          consent: consent, consentEmail: !!m.el.querySelector('#cdn-consent-email').checked, source: 'dashboard',
        });
        m.close();
        refreshData();
        Kiwi.toast && Kiwi.toast(F.added, { type: 'success', desc: rec.name || rec.phone });
      });
    }

    // Live: pull the shared book from the server (cross-device) and refresh when it
    // changes here or on another device. Guarded so a closed drawer unsubscribes.
    var offSub = null;
    function rerenderStats() {
      var s = root.querySelector('#cd-stats'); if (!s) return;
      s.innerHTML = kpis();
    }
    function refreshData() {
      if (!root || !document.body.contains(root)) { if (offSub) { offSub(); offSub = null; } return; }
      data = load();
      all = data.rows.slice().sort(function (a, b) { return (b.spend || 0) - (a.spend || 0); });
      rerenderStats(); rerenderSegs(); rerenderTable();
    }
    if (window.KiwiClients) {
      if (KiwiClients.pull) KiwiClients.pull(function (ch) { if (ch) refreshData(); });
      if (KiwiClients.subscribe) offSub = KiwiClients.subscribe(function () { refreshData(); });
    }
    kitPublish();
  };

  /* La fiche ouvre le même écran « Même client » que la sélection du carnet (assets/client-merge.js) :
     on y cherche l'autre fiche, puis les deux sont comparées côte à côte avant la fusion. */
  function openMerge(c, T) {
    var book = window.KiwiClients && KiwiClients.bookId();
    if (!book) return;
    import('./client-merge.js?v=1').then(function (lib) {
      lib.openSameClient({ Kiwi: Kiwi, clients: KiwiClients, book: book, lang: lang(), ids: [c.id], fmt: fmt, currency: T.currency });
    });
  }

  /* The book's search (Fable, 30 Nov 2026). Accents, capitals and, in Arabic,
     short vowels and the hamza on the alef are ignored (« helene » finds
     Hélène, « احمد » finds « أحمد »). A number is found typed as 06…, +212 6…,
     00212 6…, with spaces, dashes or dots, and in part from three digits on.
     `extra` holds what else the row shows (its segment, hotel fields). */
  function searchMatch(c, q, extra) {
    var fold = function (s) {
      var t = String(s == null ? '' : s).toLowerCase();
      try { t = t.normalize('NFD').replace(/[̀-ًͯ-ٰٕ]/g, ''); } catch (_) {}
      return t;
    };
    var national = function (s) {
      var d = String(s == null ? '' : s).replace(/\D/g, '');
      if (/^00/.test(d)) d = d.slice(2);
      return /^212\d/.test(d) ? '0' + d.slice(3) : d;
    };
    var raw = String(q == null ? '' : q).trim(), f = fold(raw);
    if (!f) return true;
    var hay = [c.name, c.email, c.city].concat(extra || []).map(fold).join('\n');
    if (hay.indexOf(f) >= 0) return true;
    if (!/^[\d\s+().-]+$/.test(raw)) return false;
    var qd = national(raw);
    return qd.length >= 3 && national(c.phone).indexOf(qd) >= 0;
  }

  /* A journal longer than one file's bound (exportAudit's limit) goes out in
     numbered parts, one after the other while the window stays open, instead
     of asking for a click per part (Fable, 30 Nov 2026). A cancel or a failure
     keeps the place: the next click resumes at the part that did not finish. */
  async function downloadAudit(c, T) {
    const auditParts = downloadAudit.parts || (downloadAudit.parts = new Map());
    const partKey = KiwiClients.bookId() + ':' + c.id;
    let part = auditParts.get(partKey) || { n: 1, from: null };
    const copy = [T.auditCancel, T.auditProgress, T.auditLimit];
    const controller = new AbortController(), book = KiwiClients.bookId();
    const modal = Kiwi.modal({ title: T.audit, body: '<p role="status"></p><button type="button" class="kb">' + esc(copy[0]) + '</button>' });
    modal.el.querySelector('button').onclick = () => { controller.abort(); modal.close(); };
    const live = () => KiwiClients.bookId() === book && modal.el.isConnected;
    const stopped = () => { if (part.n > 1 && KiwiClients.bookId() === book) Kiwi.toast?.(T.auditPartial.replace('{n}', part.n - 1)); };
    try {
      const lib = await import('./clients-audit.js?v=10');
      for (;;) {
        const n = part.n, from = part.from;
        const result = await lib.exportAudit({ book, clientId: c.id, controller, from, current: live,
          progress: count => { modal.el.querySelector('[role=status]').textContent = (n > 1 ? T.auditPart.replace('{n}', n) + ' · ' : '') + copy[1] + ': ' + count; },
          download: blob => {
            const href = URL.createObjectURL(blob), a = document.createElement('a');
            a.href = href; a.download = 'client-audit-' + c.id + (n > 1 ? '-part' + n : '') + '.json';
            a.click();
            setTimeout(() => URL.revokeObjectURL(href), 1500);
          } });
        if (!result) { stopped(); return; }
        if (!result.partial) { auditParts.delete(partKey); if (n > 1) Kiwi.toast?.(T.auditDone.replace('{n}', n)); return; }
        if (result.continuation === from) throw new Error('audit-cursor');
        part = { n: n + 1, from: result.continuation };
        auditParts.set(partKey, part);
      }
    } catch (error) {
      if (!controller.signal.aborted && live()) {
        if (part.n > 1) stopped(); else Kiwi.toast?.(error.message === 'audit-limit' ? copy[2] : T.auditError, { type: 'error' });
      }
    }
    finally { modal.close(); }
  }

  function openDetail(c, T, moneyOf) {
    if (!c || !window.Kiwi.modal) return;
    function row(k, v) { return v ? '<div class="cd-drow"><span class="k">' + esc(k) + '</span><span class="v">' + esc(v) + '</span></div>' : ''; }
    var consent = [c.consent ? T.consentWa : '', c.consentEmail ? T.consentEmail : ''].filter(Boolean).join(' · ') || T.none;
    var owes = moneyOf ? moneyOf(c, 'owes') : 0, avoir = moneyOf ? moneyOf(c, 'avoir') : 0;
    var hotel = hospitalityMode();
    var H = HOTEL[lang()] || HOTEL.fr;
    var h = c.hospitality || {};
    var hospitalityRows = hotel ?
      row(H.nationality, h.nationality) + row(H.identity, [h.documentType, h.documentNumber].filter(Boolean).join(' · ')) +
      row(H.language, h.preferredLanguage) + row(H.room, h.roomPreferences) + row(H.food, h.foodPreferences) +
      row(H.allergies, h.allergies) + row(H.access, h.accessibilityNeeds) : '';
    var locale = lang() === 'ar' ? 'ar-MA' : (lang() === 'en' ? 'en-GB' : 'fr-FR');
    var payment = function (value) {
      var key = String(value || '').toLowerCase();
      var labels = lang() === 'ar'
        ? { cash: 'نقداً', 'espèces': 'نقداً', card: 'بطاقة', carte: 'بطاقة', wallet: 'محفظة', delivery: 'عند التسليم', livraison: 'عند التسليم', compte: 'على الحساب' }
        : lang() === 'en'
          ? { cash: 'Cash', 'espèces': 'Cash', card: 'Card', carte: 'Card', wallet: 'Wallet', delivery: 'Pay on delivery', livraison: 'Pay on delivery', compte: 'On account' }
          : { cash: 'Espèces', 'espèces': 'Espèces', card: 'Carte', carte: 'Carte', wallet: 'Portefeuille', delivery: 'Livraison', livraison: 'Livraison', compte: 'Compte client' };
      return labels[key] || value || T.unknownPayment;
    };
    var purchaseHistory = (Array.isArray(c.history) ? c.history : []).slice().sort(function (a, b) {
      return Number((b && (b.ts || b.createdAt)) || 0) - Number((a && (a.ts || a.createdAt)) || 0);
    });
    function renderHistory(page) {
    var total = purchaseHistory.length, start = page * 50;
    var historyBody = purchaseHistory.length ? purchaseHistory.slice(start, start + 50).map(function (entry) {
      entry = entry || {};
      var stamp = Number(entry.ts || entry.createdAt || 0);
      var when = stamp ? new Date(stamp).toLocaleString(locale, { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : T.unknownDate;
      var items = Array.isArray(entry.items) && entry.items.length ? entry.items.map(function (item) {
        return window.KiwiClientNumbers.quantity(item.qty ?? 1, lang()) + '× ' + (item.name || T.purchase);
      }).join(' · ') : T.purchase;
      return '<div class="cd-history-row"><span class="cd-history-date">' + esc(when) + '<span class="cd-history-method">' + esc(payment(entry.method)) + '</span></span>' +
        '<span class="cd-history-items">' + esc(items) + (entry.ref ? '<span class="cd-history-meta">' + esc(T.ticket + ' ' + entry.ref) + '</span>' : '') + '</span>' +
        '<span class="cd-history-amount">' + fmt(entry.amount || entry.amt || 0) + ' ' + (T.currency || 'MAD') + '</span></div>';
    }).join('') : '<div class="cd-history-empty"><b>' + esc(T.noHistory) + '</b>' + esc(T.noHistorySub) + '</div>';
    return historyBody + (total > 50 ? '<div><button type="button" class="cd-act" data-history-page="' + (page - 1) + '"' + (page === 0 ? ' disabled' : '') + '>' + esc(T.previousPage) + '</button> <span aria-live="polite">' + (start + 1) + '–' + Math.min(start + 50, total) + ' / ' + total + '</span> <button type="button" class="cd-act" data-history-page="' + (page + 1) + '"' + (start + 50 >= total ? ' disabled' : '') + '>' + esc(T.nextPage) + '</button></div>' : '');
    }
    var historyBody = renderHistory(0);
    /* Contact straight from the card: the number dials, WhatsApp and email
       open their apps. A Moroccan 06/07 number becomes +212 for wa.me. */
    var digits = String(c.phone || '').replace(/\D/g, '');
    var intl = /^00/.test(digits) ? digits.slice(2) : /^0\d{9}$/.test(digits) ? '212' + digits.slice(1) : digits;
    var link = function (href, label, cls) { return '<a class="cd-act' + (cls ? ' ' + cls : '') + '" href="' + esc(href) + '"' + (/^https:/.test(href) ? ' target="_blank" rel="noopener"' : '') + '>' + esc(label) + '</a>'; };
    var actions = [
      isRealTenant() ? '<button type="button" class="cd-act" data-client-audit>' + esc(T.audit) + '</button>' : '',
      isRealTenant() && window.KiwiClients ? '<button type="button" class="cd-act" data-client-merge>' + esc(T.merge) + '</button>' : '',
      digits ? link('tel:' + (String(c.phone).trim().charAt(0) === '+' ? '+' : '') + digits, T.call || 'Call') : '',
      intl && c.consent ? link('https://wa.me/' + intl, T.whatsapp || 'WhatsApp') : '',
      c.email ? link('mailto:' + c.email, T.mail || 'Email') : ''
    ].join('');
    var phoneRow = c.phone ? '<div class="cd-drow"><span class="k">' + esc(T.th.phone) + '</span><span class="v"><a href="tel:' + esc(digits) + '" dir="ltr">' + esc(c.phone) + '</a></span></div>' : '';
    var birthday = c.birthday;
    if (/^\d{4}-\d{2}-\d{2}$/.test(String(birthday || ''))) {
      try { birthday = new Date(birthday + 'T12:00:00').toLocaleDateString(locale, { day: 'numeric', month: 'long', year: 'numeric' }); } catch (_) {}
    }
    var refused = window.KiwiClients && KiwiClients.refusedRedemptions &&
      KiwiClients.refusedRedemptions().some(function (e) { return e.clientId === c.id; });
    var refusalText = (window.KiwiI18n && KiwiI18n.T[lang()] || {})['clients.rewardRefused'] ||
      'Récompense refusée par le serveur, peut-être déjà utilisée sur une autre caisse';
    var body = '<div style="margin-top:4px">' +
      (actions ? '<div class="cd-contact">' + actions + '</div>' : '') +
      phoneRow + row(T.th.email, c.email) + row(T.th.city, c.city) + row(T.address, c.address) +
      row(T.birthday, birthday) + row(T.gender, genderLabel(c.gender)) +
      hospitalityRows +
      '<div class="cd-drow"><span class="k">' + T.th.visits + ' · ' + T.th.spend + '</span><span class="v">' + (c.visits || 0) + ' · ' + fmt(c.spend) + ' ' + (T.currency || 'MAD') + '</span></div>' +
      '<div class="cd-drow"><span class="k">' + T.th.points + ' · ' + T.th.seg + '</span><span class="v">' + fmt(c.points) + ' · ' + SEG_LBL(T, c.seg) + '</span></div>' +
      /* Le compte client et l'avoir, lus sur le serveur comme les puces de la
         liste : une vente « Compte client » s'inscrit à 0 MAD dans l'historique
         (rien n'est encaissé), la fiche doit donc dire ce qui reste dû. */
      (owes > 0 ? row(T.owesRow, fmt(owes / 100) + ' ' + T.currency) : '') +
      (avoir > 0 ? row(T.avoirRow, fmt(avoir / 100) + ' ' + T.currency) : '') +
      (refused ? '<div class="cd-drow" data-i18n="clients.rewardRefused">' + esc(refusalText) + '</div>' : '') +
      row(T.notes, c.notes) +
      '<div class="cd-drow"><span class="k">' + T.consent + '</span><span class="v">' + esc(consent) + '</span></div>' +
      '<div class="cd-history"><div class="cd-history-title">' + esc(T.history) + '</div><div class="cd-history-list">' + historyBody + '</div></div>' +
      '</div>';
    /* On the phone the card is a bottom sheet with one close control (the X);
       the extra Close button only stays on the desktop dialog. */
    var sheet = document.documentElement.classList.contains('kiwi-native');
    var m = window.Kiwi.modal({ tag: T.detail, title: c.name || T.none, width: 460, body: body + (sheet ? '' : '<div style="display:flex;justify-content:flex-end;margin-top:18px"><button class="kb ghost" data-close>' + T.close + '</button></div>') });
    m.el.addEventListener('click', function (e) {
      var button = e.target.closest('[data-history-page]');
      if (button && !button.disabled) m.el.querySelector('.cd-history-list').innerHTML = renderHistory(Number(button.dataset.historyPage));
    });
    if (sheet) {
      m.el.classList.add('kiwi-native-order-sheet', 'kiwi-native-client-sheet');
      var card = m.el.querySelector('.kiwi-modal');
      if (card && !card.querySelector('.cd-grabber')) { var grab = document.createElement('div'); grab.className = 'cd-grabber'; grab.setAttribute('aria-hidden', 'true'); card.insertBefore(grab, card.firstChild); }
    }
    /* Ses chèques (en main, impayés) : patron et gérant, vrai compte seulement. */
    if (isRealTenant() && window.KiwiClients && KiwiClients.bookId) {
      var cqHost = m.el.querySelector('.cd-drow') && m.el.querySelector('.cd-drow').parentNode;
      import('./client-cheques.js?v=1').then(function (lib) { return lib.mountClientCheques(cqHost, { merchant: KiwiClients.bookId(), clientId: c.id, lang: lang(), close: m.close }); }).catch(function () {});
      /* Ses derniers événements, lisibles sur la fiche (le fichier complet reste au bouton). */
      import('./clients-audit.js?v=10').then(function (lib) { return lib.mountRecentAudit(cqHost, { merchant: KiwiClients.bookId(), clientId: c.id, lang: lang() }); }).catch(function () {});
    }
    m.el.addEventListener('click', function (e) { if (e.target.closest('[data-client-audit]')) { downloadAudit(c, T); return; } if (e.target.closest('[data-client-merge]')) { m.close(); openMerge(c, T); return; } if (e.target.closest('[data-close]')) m.close(); });
  }
})();
