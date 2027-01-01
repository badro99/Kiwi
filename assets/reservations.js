/* Kiwi Reservations — one tenant-safe booking truth for dashboard and public page. */
(function () {
  'use strict';

  var VERSION = 1;
  /* GENERATED SHARED KiwiBookingRules BEGIN */
  /* Copy of functions/api/_rules-booking.js made by tools/build-shared-rules.mjs. Edit the source, then run the tool. */
  var KiwiBookingRules = (function () {
    /* Règles de réservation : une seule source (piste A, une règle, un propriétaire).
     *
     * Quel statut occupe une place, quand deux créneaux se chevauchent, quelle
     * ressource convient à un groupe, combien de réservations simultanées un
     * service accepte : ces règles étaient écrites deux fois, dans
     * functions/api/booking.js et dans assets/reservations.js, et la copie du
     * navigateur ne connaissait pas la capacité d'un service (le serveur la refusait
     * à l'enregistrement). Module pur : le serveur l'importe, le navigateur en
     * reçoit une copie générée par tools/build-shared-rules.mjs (KiwiBookingRules). */

    const BOOKING_ACTIVE = new Set(['requested', 'confirmed', 'checked_in']);

    const ignored = (b, ignoreId) => ignoreId != null && ignoreId !== '' && b.id === ignoreId;

    function bookingOverlaps(a0, a1, b0, b1) { return a0 < b1 && b0 < a1; }

    // Une ressource est libre quand aucune réservation active ni aucun blocage ne la chevauche.
    function bookingResourceFree(doc, rid, startAt, endAt, ignoreId) {
      const busy = (doc.bookings || []).some((b) => !ignored(b, ignoreId) && b.resourceId === rid
        && BOOKING_ACTIVE.has(b.status) && bookingOverlaps(startAt, endAt, b.startAt, b.endAt));
      if (busy) return false;
      return !(doc.blocked || []).some((b) => (!b.resourceId || b.resourceId === rid)
        && bookingOverlaps(startAt, endAt, b.startAt, b.endAt));
    }

    // Les ressources actives assez grandes, limitées à celles du service quand il en liste.
    function bookingResourceCandidates(doc, svc, asked, partySize) {
      const allowed = svc && svc.resourceIds && svc.resourceIds.length ? svc.resourceIds : null;
      return (doc.resources || []).filter((r) => r.active && (Number(r.capacity) || 1) >= partySize
        && (!asked || r.id === asked) && (!allowed || allowed.indexOf(r.id) >= 0));
    }

    // Réservations actives simultanées sur la plage, toutes ressources confondues.
    function bookingConcurrent(doc, startAt, endAt, ignoreId) {
      return (doc.bookings || []).filter((b) => !ignored(b, ignoreId) && BOOKING_ACTIVE.has(b.status)
        && bookingOverlaps(startAt, endAt, b.startAt, b.endAt)).length;
    }

    // Occupation d'un service : une réservation consomme une place simultanée quelle
    // que soit la ressource qui la sert. Intervalles demi-ouverts, annulées exclues.
    function bookingServiceCapacityAvailable(doc, service, startAt, endAt, ignoreId) {
      const events = [];
      for (const b of doc.bookings || []) {
        if (ignored(b, ignoreId) || b.serviceId !== service.id || !BOOKING_ACTIVE.has(b.status)
          || b.startAt >= endAt || b.endAt <= startAt) continue;
        events.push([Math.max(startAt, b.startAt), 1], [Math.min(endAt, b.endAt), -1]);
      }
      events.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
      let occupied = 0;
      for (const [, delta] of events) {
        occupied += delta;
        if (occupied >= Math.max(1, Number(service.capacity) || 1)) return false;
      }
      return true;
    }
    return { BOOKING_ACTIVE, bookingOverlaps, bookingResourceFree, bookingResourceCandidates, bookingConcurrent, bookingServiceCapacityAvailable };
  })();
  /* GENERATED SHARED KiwiBookingRules END */
  var DONE = { completed: 1, cancelled: 1, no_show: 1 };
  var store = null;
  var open = false;
  function normalizePhone(value) {
    var raw = cleanText(value, 32);
    return !raw ? '' : (window.KiwiPhone ? window.KiwiPhone.normalize(raw) : raw);
  }

  var COPY = {
    fr: {
      title: 'Réservations', subtitle: 'Un agenda clair, relié au travail réel de votre établissement.',
      today: "Aujourd'hui", upcoming: 'À venir', needs: 'À confirmer', occupancy: 'Occupation', occupancyTonight: 'Occupation ce soir', arrivalsToday: "Arrivées aujourd'hui", noArrivalToday: "Aucune arrivée aujourd'hui", readingStays: 'lecture des séjours…', noRooms: 'aucune chambre déclarée',
      add: 'Nouvelle réservation', share: 'Lien de réservation', settings: 'Configurer',
      all: 'Toutes', confirmed: 'Confirmées', requested: 'À confirmer', completed: 'Terminées',
      emptyTitle: 'Préparez votre agenda', emptyBody: 'Ajoutez un service et une ressource, puis ouvrez les réservations en ligne.', emptyTables: 'Ajoutez un service et une table, puis ouvrez les réservations en ligne.', stepService: 'Un service', stepResource: 'Une ressource', stepTable: 'Une table', stepOnline: 'Réservations en ligne',
      setup: 'Configurer les réservations', noService: 'Aucun service actif', noResource: 'Aucune ressource active',
      client: 'Client', phone: 'Téléphone', contact: 'Contact', guestsShort: 'pers.', email: 'E-mail', service: 'Service', resource: 'Ressource',
      anyResource: 'Première disponibilité', start: 'Date et heure', guests: 'Personnes', note: 'Note interne',
      save: 'Enregistrer', cancel: 'Annuler', edit: 'Modifier', confirm: 'Confirmer', checkin: 'Arrivé',
      complete: 'Terminer', noShow: 'Absent', cancelled: 'Annulée', conflict: 'Ce créneau vient d’être pris. Choisissez une autre heure.',
      invalid: 'Vérifiez les champs obligatoires.', saved: 'Réservation enregistrée', reviewConflict: 'Modifications reçues pendant la saisie. Vérifiez votre formulaire puis enregistrez à nouveau pour appliquer vos champs modifiés.',
      setupTitle: 'Paramètres de réservation', publicLabel: 'Accepter les réservations en ligne',
      notice: 'Préavis minimum', window: 'Réservable sur', cancelDelay: "Délai d’annulation", direct: 'Confirmation immédiate',
      minutes: 'minutes', days: 'jours', hours: 'heures', businessHours: "Les disponibilités suivent les horaires de l’établissement.",
      services: 'Services', resources: 'Équipe & ressources', addService: 'Ajouter un service', tooMany: 'Au plus 120 services et 120 ressources. Retirez-en avant d’enregistrer, rien n’a été changé.', addResource: 'Ajouter une ressource',
      name: 'Nom', duration: 'Durée', price: 'Prix', deposit: 'Acompte', kind: 'Type', active: 'Visible en ligne',
      person: 'Membre de l’équipe', room: 'Espace / cabine', table: 'Table', capacity: 'Capacité', serviceCapacity: 'Réservations simultanées',
      linkCopied: 'Lien copié', linkOff: 'Activez les réservations en ligne avant de partager le lien.',
      linkTitle: 'Votre lien de réservation', linkBody: 'Ce lien utilise les mêmes disponibilités et réservations que ce tableau.',
      copy: 'Copier le lien', openLink: 'Ouvrir', settingsSaved: 'Paramètres enregistrés', settingsSaving: 'Enregistrement en ligne…', settingsNotSaved: 'Paramètres gardés sur cet appareil, pas encore enregistrés en ligne. Nouvel essai automatique.', onlinePending: 'Ouverture en ligne en attente d’enregistrement',
      overview: 'Vue agenda', configuration: 'Configuration', past: 'Passées', status: 'Statut',
      unavailable: 'Configurez au moins un service et une ressource actifs.', delete: 'Supprimer',
      requestedStatus: 'À confirmer', confirmedStatus: 'Confirmée', checked_inStatus: 'Client arrivé',
      completedStatus: 'Terminée', cancelledStatus: 'Annulée', no_showStatus: 'Absent',
      sourcePublic: 'En ligne', sourceStaff: 'Équipe', sourceImport: 'Importée',
      todayEmpty: "Aucune réservation aujourd'hui", onlineOff: 'Réservation en ligne fermée', onlineOn: 'Réservation en ligne ouverte', onlineNoHours: 'En ligne · aucun créneau, horaires à renseigner', guestsToday: 'Personnes attendues', placesAtOnce: 'places en même temps', free: 'Sans frais', cancelBooking: 'Annuler la réservation'
    },
    en: {
      title: 'Bookings', subtitle: 'A clear diary connected to the real work of your venue.', today: 'Today', upcoming: 'Upcoming', needs: 'To confirm', occupancy: 'Occupancy', occupancyTonight: 'Occupancy tonight', arrivalsToday: 'Arrivals today', noArrivalToday: 'No arrival today', readingStays: 'reading the stays…', noRooms: 'no rooms declared',
      add: 'New booking', share: 'Booking link', settings: 'Configure', all: 'All', confirmed: 'Confirmed', requested: 'To confirm', completed: 'Completed',
      emptyTitle: 'Set up your diary', emptyBody: 'Add a service and a resource, then open online booking.', emptyTables: 'Add a service and a table, then open online booking.', stepService: 'A service', stepResource: 'A resource', stepTable: 'A table', stepOnline: 'Online booking', setup: 'Set up bookings', noService: 'No active service', noResource: 'No active resource',
      client: 'Customer', phone: 'Phone', contact: 'Contact', guestsShort: 'guests', email: 'Email', service: 'Service', resource: 'Resource', anyResource: 'First available', start: 'Date and time', guests: 'Guests', note: 'Internal note',
      save: 'Save', cancel: 'Cancel', edit: 'Edit', confirm: 'Confirm', checkin: 'Check in', complete: 'Complete', noShow: 'No-show', cancelled: 'Cancelled', conflict: 'That slot was just taken. Choose another time.', invalid: 'Check the required fields.', saved: 'Booking saved', reviewConflict: 'Changes arrived while editing. Review your form, then save again to apply the fields you edited.',
      setupTitle: 'Booking settings', publicLabel: 'Accept online bookings', notice: 'Minimum notice', window: 'Bookable for', cancelDelay: 'Cancellation deadline', direct: 'Instant confirmation', minutes: 'minutes', days: 'days', hours: 'hours', businessHours: 'Availability follows the venue opening hours.',
      services: 'Services', resources: 'Team & resources', addService: 'Add service', tooMany: 'At most 120 services and 120 resources. Remove some before saving, nothing was changed.', addResource: 'Add resource', name: 'Name', duration: 'Duration', price: 'Price', deposit: 'Deposit', kind: 'Type', active: 'Visible online', person: 'Team member', room: 'Room / space', table: 'Table', capacity: 'Capacity', serviceCapacity: 'Simultaneous bookings',
      linkCopied: 'Link copied', linkOff: 'Turn on online booking before sharing the link.', linkTitle: 'Your booking link', linkBody: 'This link uses the same availability and bookings as this dashboard.', copy: 'Copy link', openLink: 'Open', settingsSaved: 'Settings saved', settingsSaving: 'Saving online…', settingsNotSaved: 'Settings kept on this device, not saved online yet. Retrying automatically.', onlinePending: 'Online booking waiting to be saved', overview: 'Diary', configuration: 'Configuration', past: 'Past', status: 'Status', unavailable: 'Configure at least one active service and resource.', delete: 'Delete',
      requestedStatus: 'To confirm', confirmedStatus: 'Confirmed', checked_inStatus: 'Checked in', completedStatus: 'Completed', cancelledStatus: 'Cancelled', no_showStatus: 'No-show', sourcePublic: 'Online', sourceStaff: 'Team', sourceImport: 'Imported', todayEmpty: 'No bookings today', onlineOff: 'Online booking closed', onlineOn: 'Online booking open', onlineNoHours: 'Online · no slots, opening hours missing', guestsToday: 'Guests expected', placesAtOnce: 'places at a time', free: 'Free', cancelBooking: 'Cancel booking'
    },
    ar: {
      title: 'الحجوزات', subtitle: 'جدول واضح مرتبط بالعمل الفعلي للمؤسسة.', today: 'اليوم', upcoming: 'القادمة', needs: 'بانتظار التأكيد', occupancy: 'نسبة الإشغال', occupancyTonight: 'الإشغال هذه الليلة', arrivalsToday: 'وصول اليوم', noArrivalToday: 'لا وصول اليوم', readingStays: 'جارٍ قراءة الإقامات…', noRooms: 'لا توجد غرف مصرّح بها', add: 'حجز جديد', share: 'رابط الحجز', settings: 'الإعدادات', all: 'الكل', confirmed: 'المؤكدة', requested: 'بانتظار التأكيد', completed: 'المنتهية', emptyTitle: 'جهّز جدول الحجوزات', emptyBody: 'أضف خدمة ومورداً ثم فعّل الحجز عبر الإنترنت.', emptyTables: 'أضف خدمة وطاولة، ثم افتح الحجز عبر الإنترنت.', stepService: 'خدمة', stepResource: 'مورد', stepTable: 'طاولة', stepOnline: 'الحجز عبر الإنترنت', setup: 'إعداد الحجوزات', noService: 'لا توجد خدمة مفعّلة', noResource: 'لا يوجد مورد مفعّل', client: 'العميل', phone: 'الهاتف', contact: 'جهة الاتصال', guestsShort: 'أشخاص', email: 'البريد الإلكتروني', service: 'الخدمة', resource: 'المورد', anyResource: 'أول موعد متاح', start: 'التاريخ والوقت', guests: 'عدد الأشخاص', note: 'ملاحظة داخلية', save: 'حفظ', cancel: 'إلغاء', edit: 'تعديل', confirm: 'تأكيد', checkin: 'وصل العميل', complete: 'إنهاء', noShow: 'لم يحضر', cancelled: 'ملغى', conflict: 'تم حجز هذا الموعد للتو. اختر وقتاً آخر.', invalid: 'تحقق من الحقول المطلوبة.', saved: 'تم حفظ الحجز', reviewConflict: 'وصلت تعديلات أثناء الإدخال. راجع النموذج ثم احفظ مرة أخرى لتطبيق الحقول التي عدّلتها.', setupTitle: 'إعدادات الحجز', publicLabel: 'قبول الحجوزات عبر الإنترنت', notice: 'الحد الأدنى للإشعار', window: 'فترة الحجز المتاحة', cancelDelay: 'مهلة الإلغاء', direct: 'تأكيد فوري', minutes: 'دقيقة', days: 'يوماً', hours: 'ساعات', businessHours: 'تتبع المواعيد ساعات عمل المؤسسة.', services: 'الخدمات', resources: 'الفريق والموارد', addService: 'إضافة خدمة', tooMany: 'الحد الأقصى 120 خدمة و120 مورداً. احذف بعضها قبل الحفظ، لم يتغيّر شيء.', addResource: 'إضافة مورد', name: 'الاسم', duration: 'المدة', price: 'السعر', deposit: 'العربون', kind: 'النوع', active: 'ظاهر على الإنترنت', person: 'عضو من الفريق', room: 'قاعة أو غرفة', table: 'طاولة', capacity: 'السعة', serviceCapacity: 'الحجوزات المتزامنة', linkCopied: 'تم نسخ الرابط', linkOff: 'فعّل الحجز عبر الإنترنت قبل مشاركة الرابط.', linkTitle: 'رابط الحجز الخاص بك', linkBody: 'يستخدم هذا الرابط نفس المواعيد والحجوزات الموجودة في لوحة التحكم.', copy: 'نسخ الرابط', openLink: 'فتح', settingsSaved: 'تم حفظ الإعدادات', settingsSaving: 'جارٍ الحفظ عبر الإنترنت…', settingsNotSaved: 'الإعدادات محفوظة على هذا الجهاز ولم تُحفظ بعد عبر الإنترنت. إعادة المحاولة تلقائيًا.', onlinePending: 'فتح الحجز عبر الإنترنت بانتظار الحفظ', overview: 'الجدول', configuration: 'الإعدادات', past: 'السابقة', status: 'الحالة', unavailable: 'أضف خدمة ومورداً مفعّلين على الأقل.', delete: 'حذف', requestedStatus: 'بانتظار التأكيد', confirmedStatus: 'مؤكد', checked_inStatus: 'وصل العميل', completedStatus: 'منتهٍ', cancelledStatus: 'ملغى', no_showStatus: 'لم يحضر', sourcePublic: 'عبر الإنترنت', sourceStaff: 'الفريق', sourceImport: 'مستوردة', todayEmpty: 'لا توجد حجوزات اليوم', onlineOff: 'الحجز عبر الإنترنت مغلق', onlineOn: 'الحجز عبر الإنترنت مفتوح', onlineNoHours: 'مفتوح · لا مواعيد، ساعات العمل غير محددة', guestsToday: 'الضيوف المنتظرون', placesAtOnce: 'مكاناً في آن واحد', free: 'بدون رسوم', cancelBooking: 'إلغاء الحجز'
    }
  };

  var TEMPLATE_COPY = {
    fr: {
      title: 'Démarrer avec un modèle restaurant', body: 'Ajoutez une base prête à adapter. Vos services et vos tables actuels restent intacts.',
      use: 'Ajouter ce modèle', added: 'Modèle ajouté. Vérifiez les détails puis enregistrez.', already: 'Ce modèle est déjà dans votre configuration.',
      services: 'services', tables: 'tables', seats: 'couverts', service1: 'service', table1: 'table', seat1: 'couvert',
      floorTitle: 'Mon plan de salle', floorBody: 'Reprend automatiquement les tables et capacités déjà dessinées.',
      hoursReady: 'Horaires d’ouverture reliés', hoursMissing: 'Horaires à configurer', teamReady: 'Équipe reliée', teamMissing: 'Planning équipe à compléter',
      staffing: "Adapter les créneaux au planning de l’équipe", tablesPerStaff: 'Tables par membre en salle',
      cafeTitle: 'Café & petite salle', cafeBody: 'Réservation simple et service rapide pour une petite équipe.',
      classicTitle: 'Restaurant classique', classicBody: 'Déjeuner et dîner, avec tables de 2 à 6 couverts.',
      groupsTitle: 'Groupes & privatisation', groupsBody: 'Grandes tables, salon privé et demandes à confirmer.',
      tableBooking: 'Réserver une table', lunch: 'Déjeuner', dinner: 'Dîner', groupMeal: 'Repas de groupe', privateEvent: 'Privatisation',
      table: 'Table', privateRoom: 'Salon privé', groupTerrace: 'Terrasse groupe'
    },
    en: {
      title: 'Start with a restaurant template', body: 'Add a ready-to-edit foundation. Your current services and tables stay intact.',
      use: 'Add this template', added: 'Template added. Review the details, then save.', already: 'This template is already in your configuration.',
      services: 'services', tables: 'tables', seats: 'seats', service1: 'service', table1: 'table', seat1: 'seat',
      floorTitle: 'My floor plan', floorBody: 'Automatically uses the tables and capacities already drawn.',
      hoursReady: 'Opening hours connected', hoursMissing: 'Opening hours to configure', teamReady: 'Team connected', teamMissing: 'Team schedule to complete',
      staffing: 'Adapt slots to the team schedule', tablesPerStaff: 'Tables per floor team member',
      cafeTitle: 'Cafe & small dining room', cafeBody: 'Simple bookings and fast service for a small team.',
      classicTitle: 'Classic restaurant', classicBody: 'Lunch and dinner, with tables seating 2 to 6 guests.',
      groupsTitle: 'Groups & private events', groupsBody: 'Large tables, a private room and requests to confirm.',
      tableBooking: 'Book a table', lunch: 'Lunch', dinner: 'Dinner', groupMeal: 'Group meal', privateEvent: 'Private event',
      table: 'Table', privateRoom: 'Private room', groupTerrace: 'Group terrace'
    },
    ar: {
      title: 'ابدأ بنموذج جاهز للمطعم', body: 'أضف إعداداً جاهزاً للتعديل. لن يتم حذف خدماتك أو طاولاتك الحالية.',
      use: 'إضافة هذا النموذج', added: 'تمت إضافة النموذج. راجع التفاصيل ثم احفظ.', already: 'هذا النموذج موجود بالفعل في إعداداتك.',
      services: 'خدمات', tables: 'طاولات', seats: 'مقاعد', service1: 'خدمة', table1: 'طاولة', seat1: 'مقعد',
      floorTitle: 'مخطط القاعة الخاص بي', floorBody: 'يستخدم تلقائياً الطاولات والسعات المرسومة مسبقاً.',
      hoursReady: 'ساعات العمل مرتبطة', hoursMissing: 'ساعات العمل تحتاج إلى إعداد', teamReady: 'الفريق مرتبط', teamMissing: 'جدول الفريق يحتاج إلى استكمال',
      staffing: 'تكييف المواعيد مع جدول الفريق', tablesPerStaff: 'عدد الطاولات لكل عضو في القاعة',
      cafeTitle: 'مقهى وقاعة صغيرة', cafeBody: 'حجز بسيط وخدمة سريعة لفريق صغير.',
      classicTitle: 'مطعم كلاسيكي', classicBody: 'الغداء والعشاء مع طاولات من مقعدين إلى ستة مقاعد.',
      groupsTitle: 'المجموعات والحجوزات الخاصة', groupsBody: 'طاولات كبيرة وقاعة خاصة وطلبات تحتاج إلى تأكيد.',
      tableBooking: 'حجز طاولة', lunch: 'الغداء', dinner: 'العشاء', groupMeal: 'وجبة جماعية', privateEvent: 'حجز خاص',
      table: 'طاولة', privateRoom: 'قاعة خاصة', groupTerrace: 'تراس للمجموعات'
    }
  };

  function lang() { try { var l = window.KiwiI18n && window.KiwiI18n.getLang && window.KiwiI18n.getLang(); return COPY[l] ? l : 'fr'; } catch (_) { return 'fr'; } }
  function t(k) { return (COPY[lang()] || COPY.fr)[k] || COPY.fr[k] || k; }
  function tt(k) { return (TEMPLATE_COPY[lang()] || TEMPLATE_COPY.fr)[k] || TEMPLATE_COPY.fr[k] || k; }
  /* « 1 services · 2 tables · 5 couverts » : le singulier a sa clé. */
  function ttn(n, k) { return n + ' ' + tt(n === 1 ? k.replace(/s$/, '') + '1' : k); }
  function esc(v) { return String(v == null ? '' : v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
  function clone(v) { try { return JSON.parse(JSON.stringify(v)); } catch (_) { return v; } }
  function id(prefix) { return prefix + '-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8); }
  function venueId() { try { return window.KiwiVenue && window.KiwiVenue.getVenue && window.KiwiVenue.getVenue(); } catch (_) { return ''; } }
  function venue() { try { return window.KiwiVenue && window.KiwiVenue.getCurrentVenueData && window.KiwiVenue.getCurrentVenueData() || {}; } catch (_) { return {}; } }
  function slug() { try { return window.KiwiStore && window.KiwiStore.slugFor && window.KiwiStore.slugFor(venueId()) || ''; } catch (_) { return ''; } }
  function trade() { var v = venue(); return String(v.trade || v.type || window.KiwiTrade || '').toLowerCase(); }
  function hotelMode() { return /hotel|riad/.test(trade()); }
  function hotelInventory() { try { return window.KiwiHotelRooms && window.KiwiHotelRooms.current ? window.KiwiHotelRooms.current() : { rooms:[], roomTypes:[] }; } catch (_) { return { rooms:[], roomTypes:[] }; } }
  function blank() {
    return { v: VERSION, settings: { published: false, confirmation: 'instant', minNoticeMinutes: 60, windowDays: 60, cancellationHours: 12, slotStep: 15, staffingEnabled: false, tablesPerStaff: 4, updatedAt: 0 }, services: [], resources: [], blocked: [], bookings: [] };
  }
  function diningTrade() { return /restaurant|cafe|café|food|pizzeria|boulanger/.test(trade()); }
  function restaurantTemplates() {
    function svc(id, name, duration) { return { id: 'tpl-' + id, name: name, duration: duration, price: 0, deposit: 0, capacity: 1, resourceIds: [], active: true, updatedAt: 0 }; }
    function tables(prefix, specs) {
      var out = [], n = 0;
      specs.forEach(function (spec) {
        for (var i = 0; i < spec.count; i += 1) {
          n += 1;
          out.push({ id: 'tpl-' + prefix + '-table-' + n, name: tt('table') + ' ' + n, kind: 'table', capacity: spec.capacity, active: true, week: null, updatedAt: 0 });
        }
      });
      return out;
    }
    var presets = [
      { id: 'cafe', icon: 'local_cafe', title: tt('cafeTitle'), body: tt('cafeBody'), settings: { confirmation: 'instant', minNoticeMinutes: 30, windowDays: 30, cancellationHours: 2, staffingEnabled: true, tablesPerStaff: 5 }, services: [svc('cafe-table', tt('tableBooking'), 60)], resources: tables('cafe', [{ count: 4, capacity: 2 }, { count: 2, capacity: 4 }]) },
      { id: 'classic', icon: 'restaurant', title: tt('classicTitle'), body: tt('classicBody'), settings: { confirmation: 'instant', minNoticeMinutes: 120, windowDays: 60, cancellationHours: 12, staffingEnabled: true, tablesPerStaff: 4 }, services: [svc('classic-lunch', tt('lunch'), 90), svc('classic-dinner', tt('dinner'), 120)], resources: tables('classic', [{ count: 4, capacity: 2 }, { count: 4, capacity: 4 }, { count: 2, capacity: 6 }]) },
      { id: 'groups', icon: 'room_service', title: tt('groupsTitle'), body: tt('groupsBody'), settings: { confirmation: 'request', minNoticeMinutes: 1440, windowDays: 90, cancellationHours: 48, staffingEnabled: true, tablesPerStaff: 2 }, services: [svc('groups-meal', tt('groupMeal'), 180), svc('groups-private', tt('privateEvent'), 240)], resources: [
        { id: 'tpl-groups-table-1', name: tt('table') + ' 1', kind: 'table', capacity: 8, active: true, week: null, updatedAt: 0 },
        { id: 'tpl-groups-table-2', name: tt('table') + ' 2', kind: 'table', capacity: 10, active: true, week: null, updatedAt: 0 },
        { id: 'tpl-groups-private-room', name: tt('privateRoom'), kind: 'table', capacity: 12, active: true, week: null, updatedAt: 0 },
        { id: 'tpl-groups-terrace', name: tt('groupTerrace'), kind: 'table', capacity: 16, active: true, week: null, updatedAt: 0 }
      ] }
    ];
    var floor = floorPlanTemplate();
    return floor ? [floor].concat(presets) : presets;
  }
  function floorPlanTemplateFrom(raw) {
    var plan = raw;
    if (typeof plan === 'string') { try { plan = JSON.parse(plan); } catch (_) { plan = null; } }
    var rows = plan && Array.isArray(plan.tables) ? plan.tables : [];
    if (!rows.length) return null;
    var resources = rows.slice(0, 120).map(function (x, i) {
      var match = String(x && x.type || '').match(/(2|4|6|8|10|12)$/), cap = number(x && (x.capacity || x.seats), 1, 999, match ? +match[1] : 4);
      var rawId = cleanText(x && x.id, 40).replace(/[^a-zA-Z0-9_-]/g, '-') || String(i + 1);
      var label = cleanText(x && (x.num || x.name), 40) || String(i + 1);
      return { id: 'tpl-floor-' + rawId, name: tt('table') + ' ' + label, kind: 'table', capacity: cap, active: true, week: null, updatedAt: 0 };
    });
    return { id: 'floorplan', icon: 'restaurant', title: tt('floorTitle'), body: tt('floorBody'), settings: { confirmation: 'instant', minNoticeMinutes: 120, windowDays: 60, cancellationHours: 12, staffingEnabled: true, tablesPerStaff: 4 }, services: [{ id:'tpl-floorplan-table', name:tt('tableBooking'), duration:90, price:0, deposit:0, capacity:1, resourceIds:[], active:true, updatedAt:0 }], resources: resources };
  }
  function floorPlanTemplate() {
    try {
      var keys = ['kiwiPlanDeSalle:' + venueId(), 'kiwiPlanDeSalle:slug:' + slug()];
      for (var i = 0; i < keys.length; i += 1) { var raw = localStorage.getItem(keys[i]); if (raw) { var tpl = floorPlanTemplateFrom(raw); if (tpl) return tpl; } }
    } catch (_) {}
    return null;
  }
  function templateSeats(tpl) { return (tpl.resources || []).reduce(function (sum, r) { return sum + (+r.capacity || 0); }, 0); }
  function templatePanel() {
    if (!diningTrade()) return '';
    var hoursReady=false,teamCount=0;try{hoursReady=!!(window.KiwiHours&&window.KiwiHours.isConfigured&&window.KiwiHours.isConfigured(venueId()));}catch(_){}try{teamCount=(window.KiwiTeam&&window.KiwiTeam.roster?window.KiwiTeam.roster():[]).length;}catch(_){}
    return '<section class="kr-template-section"><div class="kr-template-intro"><span>'+esc(tt('title'))+'</span><p>'+esc(tt('body'))+'</p></div><div class="kr-template-smart"><span>'+icon('calendar')+esc(hoursReady?tt('hoursReady'):tt('hoursMissing'))+'</span><span>'+icon('person')+esc(teamCount?tt('teamReady')+' · '+teamCount:tt('teamMissing'))+'</span></div><div class="kr-template-grid">'+restaurantTemplates().map(function (tpl) {
      return '<article class="kr-template-card"><div class="kr-template-icon"><img src="assets/icons/material/'+tpl.icon+'.svg" alt="" aria-hidden="true"></div><div class="kr-template-copy"><h3>'+esc(tpl.title)+'</h3><p>'+esc(tpl.body)+'</p><div class="kr-template-meta"><span>'+esc(ttn(tpl.services.length,'services'))+'</span><span>'+esc(ttn(tpl.resources.length,'tables'))+'</span><span>'+esc(ttn(templateSeats(tpl),'seats'))+'</span></div></div><button type="button" class="kr-btn ghost" data-kr-template="'+esc(tpl.id)+'" aria-label="'+esc(tt('use')+' · '+tpl.title)+'">'+esc(tt('use'))+'</button></article>';
    }).join('')+'</div></section>';
  }
  function cleanText(v, max) { return String(v == null ? '' : v).trim().slice(0, max); }
  function number(v, min, max, fallback) { v = Number(v); return Number.isFinite(v) ? Math.max(min, Math.min(max, v)) : fallback; }
  // Keep server-owned identities and dated segments through every get/set and
  // merge. Normalization must not mint new guest ids or collapse room history.
  function normalizeGuests(raw) {
    return (Array.isArray(raw) ? raw : []).slice(0, 20).filter(function (g) { return g && typeof g === 'object'; }).map(function (g) {
      return {
        id: cleanText(g.id, 64), name: cleanText(g.name, 100),
        sex: ['M', 'F'].indexOf(g.sex) >= 0 ? g.sex : '',
        nationality: cleanText(g.nationality, 64), birthDate: cleanText(g.birthDate, 10),
        residenceCountry: cleanText(g.residenceCountry, 64), minorsUnder18: number(g.minorsUnder18, 0, 10, 0),
        idDocType: ['CNIE', 'passeport', 'carte_sejour', 'autre'].indexOf(g.idDocType) >= 0 ? g.idDocType : '',
        idDocNumber: cleanText(g.idDocNumber, 40)
      };
    });
  }
  function normalizeRoomSegments(raw, cap) {
    return (Array.isArray(raw) ? raw : []).slice(0, cap).filter(function (s) { return s && typeof s === 'object'; }).map(function (s) {
      var out = { roomId: cleanText(s.roomId, 64), fromDate: cleanText(s.fromDate, 10), toDate: cleanText(s.toDate, 10) };
      if (+s.movedAt > 0) out.movedAt = Math.round(+s.movedAt);   // B11 · when a moved guest left this room
      return out;
    }).filter(function (s) { return s.roomId && s.fromDate && s.toDate; });
  }
  function normalizeGuestSegments(raw) {
    return (Array.isArray(raw) ? raw : []).slice(0, 20).filter(function (s) { return s && typeof s === 'object'; }).map(function (s) {
      return {
        guestId: cleanText(s.guestId, 80), nationalityCountry: cleanText(s.nationalityCountry, 2),
        usualResidenceCountry: cleanText(s.usualResidenceCountry, 2),
        ageCategory: ['adult', 'minor', 'unknown'].indexOf(s.ageCategory) >= 0 ? s.ageCategory : 'unknown',
        fromDate: cleanText(s.fromDate, 10), toDate: cleanText(s.toDate, 10)
      };
    }).filter(function (s) { return s.guestId; });
  }
  function normalizeCommercial(raw) {
    if (!raw || typeof raw !== 'object') return null;
    var a = raw.billTo, billTo = null;
    if (a && typeof a === 'object') {
      billTo = {};
      ['id', 'kind', 'name', 'legalName', 'address', 'city', 'country', 'ice', 'taxId', 'rc', 'contact', 'email', 'phone', 'notes'].forEach(function (k) { billTo[k] = cleanText(a[k], k === 'notes' ? 600 : k === 'address' ? 500 : 160); });
      billTo.paymentDays = number(a.paymentDays, 0, 365, 0); billTo.archived = a.archived === true;
    }
    var q = raw.quote, quote = null;
    if (q && typeof q === 'object') quote = { currency: 'MAD', taxBasis: q.taxBasis === 'exclusive' ? 'exclusive' : 'inclusive', totalCents: number(q.totalCents, 0, 109500000000, 0), rows: (Array.isArray(q.rows) ? q.rows : []).slice(0, 365).map(function (r) {
      return { date: cleanText(r.date, 10), contractId: cleanText(r.contractId, 80), label: cleanText(r.label, 160), unit: r.unit === 'person' ? 'person' : 'room', quantity: number(r.quantity, 1, 3, 1), unitCents: number(r.unitCents, 0, 100000000, 0), amountCents: number(r.amountCents, 0, 300000000, 0), taxBasis: r.taxBasis === 'exclusive' ? 'exclusive' : 'inclusive' };
    }) };
    return { accountId: cleanText(raw.accountId, 80), billTo: billTo, booker: cleanText(raw.booker, 160), voucher: cleanText(raw.voucher, 100), board: ['room_only','bb','hb_lunch','hb_dinner','full_board'].indexOf(raw.board) >= 0 ? raw.board : 'room_only', occupancy: number(raw.occupancy, 1, 12, 1), quoted: raw.quoted === true, acceptedAt: +raw.acceptedAt || 0, quote: quote };
  }
  /* Superseded snapshots travel with the booking like pricing itself:
   * dropping them here would make every later sync look like tampering. */
  /* Same canonical shape as canonPricingHistory server-side (field order
   * included: the sync guard compares JSON strings). Superseded snapshots
   * stay readable audit, never active pricing. */
  function normalizeHistory(raw) {
    if (!Array.isArray(raw)) return [];
    return raw.filter((h) => h && typeof h === 'object' && typeof h.kind === 'string').slice(-10).map((h) => {
      if (h.kind === 'contract') {
        return {
          kind: 'contract', accountId: cleanText(h.accountId, 80), board: String(h.board || ''),
          totalCents: number(h.totalCents, 0, 10000000000, 0), acceptedAt: +h.acceptedAt || 0,
          supersededAt: +h.supersededAt || 0,
        };
      }
      const p = normalizePricing(h);
      if (!p) return null;
      return { ...p, supersededAt: +h.supersededAt || 0 };
    }).filter(Boolean);
  }
  /* Accepted direct-guest pricing must survive the boot sync like contract
   * quotes do: without it a reload silently unprices every direct booking
   * (the editor fell back to room-only). Sanitized, never trusted blindly. */
  function normalizePricing(raw) {
    if (!raw || typeof raw !== 'object' || raw.kind !== 'direct') return null;
    var board = ['room_only','bb','hb_lunch','hb_dinner','full_board'].indexOf(raw.board) >= 0 ? raw.board : 'room_only';
    if (raw.agreed === true) {
      var amount = number(raw.amountCents, 1, 100000000, 0);
      if (!amount) return null;
      var by = (raw.agreedBy && typeof raw.agreedBy === 'object') ? raw.agreedBy : null;
      return { kind: 'direct', agreed: true, board: board, occupancy: number(raw.occupancy, 1, 12, 1),
        amountCents: amount, totalCents: amount, rows: [], taxBasis: 'inclusive',
        reason: cleanText(raw.reason, 280),
        agreedBy: by ? { id: cleanText(by.id, 96), role: cleanText(by.role, 24), at: +by.at || 0 } : null,
        acceptedAt: +raw.acceptedAt || 0 };
    }
    var rows = (Array.isArray(raw.rows) ? raw.rows : []).slice(0, 365).map(function (r) {
      return { date: cleanText(r && r.date, 10), roomCents: number(r && r.roomCents, 0, 10000000000, 0), mealCents: number(r && r.mealCents, 0, 10000000000, 0), quantity: number(r && r.quantity, 1, 12, 1), amountCents: number(r && r.amountCents, 0, 10000000000, 0) };
    });
    if (!rows.length) return null;
    return { kind: 'direct', board: board, occupancy: number(raw.occupancy, 1, 12, 1),
      rows: rows, totalCents: number(raw.totalCents, 0, 10000000000, 0),
      taxBasis: 'inclusive', acceptedAt: +raw.acceptedAt || 0 };
  }
  /* Plafond de 4000 réservations : les PASSÉES les plus anciennes partent d'abord, jamais
     une réservation à venir (même règle que functions/api/_booking-cap.js, éprouvée par
     tools/booking-cap-test.mjs). Au-delà, le serveur refuse l'écriture, il ne coupe rien. */
  function capBookings(rows) {
    var CAP = 4000, DAY = 86400000, now = Date.now();
    if (rows.length <= CAP) return rows;
    var drop = rows.map(function (x, i) { return { i: i, end: +x.endAt || 0, open: ['requested', 'confirmed', 'checked_in'].indexOf(x.status) >= 0 }; })
      .filter(function (x) { return x.end < now - (x.open ? 7 * DAY : 0); })
      .sort(function (a, b) { return a.end - b.end || a.i - b.i; })
      .slice(0, rows.length - CAP).map(function (x) { return x.i; });
    return rows.filter(function (x, i) { return drop.indexOf(i) < 0; });
  }
  function normalize(raw) {
    var out = blank(), r = raw && typeof raw === 'object' ? raw : {};
    var s = r.settings || {};
    if (r.fieldEdits) out.fieldEdits = clone(r.fieldEdits);
    out.settings = { published: !!s.published, confirmation: s.confirmation === 'request' ? 'request' : 'instant', minNoticeMinutes: number(s.minNoticeMinutes, 0, 10080, 60), windowDays: number(s.windowDays, 1, 365, 60), cancellationHours: number(s.cancellationHours, 0, 720, 12), slotStep: [5, 10, 15, 20, 30, 60].indexOf(+s.slotStep) >= 0 ? +s.slotStep : 15, staffingEnabled: !!s.staffingEnabled, tablesPerStaff: number(s.tablesPerStaff, 1, 12, 4), largePartyThreshold: s.largePartyThreshold === '' ? '' : number(s.largePartyThreshold == null ? 8 : s.largePartyThreshold, 1, 999, 8), updatedAt: +s.updatedAt || 0 };
    out.services = (Array.isArray(r.services) ? r.services : []).map(function (x) { return { id: cleanText(x && x.id, 64) || id('svc'), name: cleanText(x && x.name, 100), duration: number(x && x.duration, 5, 1440, 30), price: number(x && x.price, 0, 1000000, 0), deposit: number(x && x.deposit, 0, 1000000, 0), capacity: number(x && x.capacity, 1, 999, 1), resourceIds: (Array.isArray(x && x.resourceIds) ? x.resourceIds : []).map(function (z) { return cleanText(z, 64); }).filter(Boolean), active: x && x.active !== false, updatedAt: +x.updatedAt || 0 }; }).filter(function (x) { return x.id && x.name; });
    out.services.forEach(function (x) { x.price = Math.round(x.price * 100) / 100; x.deposit = Math.min(x.price, Math.round(x.deposit * 100) / 100); });
    out.resources = (Array.isArray(r.resources) ? r.resources : []).map(function (x) { var kind = ['person', 'room', 'table'].indexOf(x && x.kind) >= 0 ? x.kind : 'person'; return { id: cleanText(x && x.id, 64) || id('res'), name: cleanText(x && x.name, 100), kind: kind, capacity: number(x && x.capacity, 1, 999, 1), active: x && x.active !== false, week: x && typeof x.week === 'object' ? clone(x.week) : null, updatedAt: +x.updatedAt || 0 }; }).filter(function (x) { return x.id && x.name; });
    out.blocked = (Array.isArray(r.blocked) ? r.blocked : []).filter((x, i, rows) => +x?.endAt > Date.now() || i >= rows.length - 500).map(function (x) { return { id: cleanText(x && x.id, 64) || id('blk'), resourceId: cleanText(x && x.resourceId, 64), startAt: +x.startAt || 0, endAt: +x.endAt || 0, reason: cleanText(x && x.reason, 120), updatedAt: +x.updatedAt || 0 }; }).filter(function (x) { return x.startAt && x.endAt > x.startAt; });
    out.bookings = (Array.isArray(r.bookings) ? r.bookings : []).map(function (x) {
      var status = ['requested','confirmed','checked_in','completed','cancelled','no_show'].indexOf(x && x.status) >= 0 ? x.status : 'requested';
      var hotel = x && x.hotel && typeof x.hotel === 'object' ? {
        roomTypeName: cleanText(x.hotel.roomTypeName, 100), checkIn: cleanText(x.hotel.checkIn, 10),
        checkOut: cleanText(x.hotel.checkOut, 10), nights: x.hotel.dayUse === true ? 0 : number(x.hotel.nights, 1, 365, 1),
        dayUse: x.hotel.dayUse === true, dossierId: cleanText(x.hotel.dossierId, 64), groupName: cleanText(x.hotel.groupName, 100), arrivalTime: cleanText(x.hotel.arrivalTime, 5), departureTime: cleanText(x.hotel.departureTime, 5),
        rate: number(x.hotel.rate, 0, 1000000, 0), total: number(x.hotel.total, 0, 100000000, 0),
        channel: ['direct','booking','airbnb','expedia','walkin','other'].indexOf(x.hotel.channel) >= 0 ? x.hotel.channel : (x.source === 'public' ? 'direct' : 'other'),
        externalRef: cleanText(x.hotel.externalRef, 80), feedId: cleanText(x.hotel.feedId, 64),
        syncedAt: +x.hotel.syncedAt || 0, conflict: !!x.hotel.conflict,
        guestSegments: normalizeGuestSegments(x.hotel.guestSegments),
        roomSegments: normalizeRoomSegments(x.hotel.roomSegments, 40)
      } : null;
      return { id: cleanText(x && x.id, 64) || id('bk'), code: cleanText(x && x.code, 24), customer: { name: cleanText(x && x.customer && x.customer.name, 100), phone: cleanText(x && x.customer && x.customer.phone, 32), email: cleanText(x && x.customer && x.customer.email, 160) }, serviceId: cleanText(x && x.serviceId, 64), resourceId: cleanText(x && x.resourceId, 64), startAt: +x.startAt || 0, endAt: +x.endAt || 0, partySize: number(x && x.partySize, 1, 999, 1), status: status, source: ['public','staff','import'].indexOf(x && x.source) >= 0 ? x.source : 'staff', note: cleanText(x && x.note, 600), manageToken: cleanText(x && x.manageToken, 80), publicRef: cleanText(x && x.publicRef, 80), hotel: hotel, guests: normalizeGuests(x && x.guests), pricing: normalizePricing(x && x.pricing), pricingHistory: normalizeHistory(x && x.pricingHistory), roomSegments: normalizeRoomSegments(x && x.roomSegments, 20), createdAt: +x.createdAt || 0, updatedAt: +x.updatedAt || 0 };
    }).filter(function (x) { return x.id && x.customer.name && x.serviceId && x.startAt && x.endAt > x.startAt; });
    out.bookings = capBookings(out.bookings);
    var originalBookings = byId(r.bookings);
    out.bookings.forEach(function (b) { var o = originalBookings[b.id] || {}; b.commercial = normalizeCommercial(o.commercial); b.depositExpectation = o.depositExpectation && { amountCents: number(o.depositExpectation.amountCents, 0, 100000000, 0) }; b.deposit = o.deposit && ['cash','terminal','transfer','other'].indexOf(o.deposit.method) >= 0 ? { amountCents: number(o.deposit.amountCents, 1, 100000000, 1), method: o.deposit.method, at: +o.deposit.at || 0, by: cleanText(o.deposit.by, 100) } : null; b.confirmed = o.confirmed === true; });
    return out;
  }
  function byId(rows) { var out = Object.create(null); (Array.isArray(rows) ? rows : []).forEach(function (x) { if (x && x.id) out[x.id] = x; }); return out; }
  function merge(a, b) {
    if (window.KiwiFieldMerge) return normalize(window.KiwiFieldMerge.merge(normalize(a), normalize(b)));
    a = normalize(a); b = normalize(b);
    function records(aa, bb, cap) { var all = byId(aa); (bb || []).forEach(function (x) { var p = all[x.id]; if (!p || (+x.updatedAt || 0) > (+p.updatedAt || 0)) all[x.id] = x; }); return Object.keys(all).map(function (k) { return all[k]; }).sort(function (x, y) { return (+x.updatedAt || 0) - (+y.updatedAt || 0); }).slice(-cap); }
    return { v: VERSION, settings: (+a.settings.updatedAt || 0) >= (+b.settings.updatedAt || 0) ? a.settings : b.settings, services: records(a.services, b.services, 120), resources: records(a.resources, b.resources, 120), blocked: records(a.blocked, b.blocked, Infinity), bookings: records(a.bookings, b.bookings, 4000) };
  }
  function S() {
    if (store) return store;
    if (!window.KiwiStore || !window.KiwiStore.define) return null;
    store = window.KiwiStore.define('reservations', { blank: blank, cloud: true, merge: merge, isEmpty: function (d) { d = normalize(d); return !d.services.length && !d.resources.length && !d.bookings.length; } });
    store.subscribe(function (vid) {
      if (!vid || vid === venueId()) window.KiwiFieldMerge?.notice(get(), 'bookings');
      try { window.dispatchEvent(new CustomEvent('kiwi-reservations-changed', { detail: { venue: vid || venueId() } })); } catch (_) {}
      if (open && (!vid || vid === venueId())) render();
    });
    return store;
  }
  function get() { var s = S(); return normalize(s ? s.get(venueId()) : blank()); }
  /* B14 · « Paramètres enregistrés » et « ouverte » ne se disent qu'une fois le serveur
     d'accord : la copie locale disait « ouverte » pendant que la page publique restait fermée. */
  function cloudState() { try { var c = S() && S().cloud && S().cloud(); return c && c.enabled && c.enabled() && c.status ? c.status() : null; } catch (_) { return null; } }
  function cloudPending() { var st = cloudState(); return !!(st && (st.dirty || st.refused || st.unsaved)); }
  function confirmSettings() {
    if (!cloudState()) { window.Kiwi.toast(t('settingsSaved'), { type: 'success' }); return; }
    window.Kiwi.toast(t('settingsSaving'), { type: 'info' });
    var done = false, timer = setTimeout(function () { finish(false); }, 25000);
    // A « stale » answer is merged and sent again at once: wait for that outcome.
    function onPush(e) { var d = e && e.detail; if (d && d.feature === 'reservations' && (d.ok || d.error !== 'stale')) finish(!!d.ok); }
    function finish(ok) {
      if (done) return; done = true; clearTimeout(timer); window.removeEventListener('kiwi:doc-push', onPush);
      window.Kiwi.toast(t(ok ? 'settingsSaved' : 'settingsNotSaved'), { type: ok ? 'success' : 'warn' });
      if (open) render();
    }
    window.addEventListener('kiwi:doc-push', onPush);
  }
  function set(doc, base) {
    doc = normalize(doc);
    if (window.KiwiFieldMerge) {
      var current = get();
      // B3 · a hotel stay is written by /api/hotel/stays: the copy kept here is what the server answered, not an edit.
      var stays = {}; doc.bookings.forEach(function (b) { if (b.hotel) stays[b.id] = 1; });
      var observed = function (path) { return path[0] === 'bookings' && !!path[1] && stays[path[1].id] === 1; };
      doc = normalize(window.KiwiFieldMerge.merge(window.KiwiFieldMerge.stamp(doc, base || current, 0, observed), current));
      window.KiwiFieldMerge.notice(doc, 'bookings');
    }
    if (S()) S().set(doc, venueId());
    try { window.dispatchEvent(new CustomEvent('kiwi-reservations-changed', { detail: { venue: venueId() } })); } catch (_) {}
    return doc;
  }
  function service(doc, sid) { return doc.services.find(function (x) { return x.id === sid && x.active; }); }
  function resourceCandidates(doc, svc, rid, partySize) {
    return KiwiBookingRules.bookingResourceCandidates(doc, svc, rid, number(partySize, 1, 999, 1));
  }
  function resourceFree(doc, rid, startAt, endAt, ignoreId) { return KiwiBookingRules.bookingResourceFree(doc, rid, startAt, endAt, ignoreId); }
  function withinHours(resource, startAt, endAt) {
    var H = window.KiwiHours, configured = !!(resource && resource.week) || !!(H && H.isConfigured && H.isConfigured(venueId()));
    if (!configured) return true;
    // Vérifier les minutes réelles : nuit précédente et changement d'heure compris.
    function openAt(ts) {
      var d = venueWall(ts), mins = d.getHours() * 60 + d.getMinutes();
      return [0, 1].some(function (back) {
        var day = new Date(d.getFullYear(), d.getMonth(), d.getDate() - back, 12), periods;
        if (resource && resource.week) {
          var w = resource.week[['sun','mon','tue','wed','thu','fri','sat'][day.getDay()]];
          periods = w && w.open !== false ? w.periods || [] : [];
        } else {
          var on = H && H.periodsOn ? H.periodsOn(day, venueId()) : [];
          periods = Array.isArray(on) ? on : on && on.periods || [];
        }
        return periods.some(function (p) {
          if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(p.from) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(p.to)) return false;
          var a = +p.from.slice(0, 2) * 60 + +p.from.slice(3), z = +p.to.slice(0, 2) * 60 + +p.to.slice(3);
          if (z <= a) z += 1440;
          return mins + back * 1440 >= a && mins + back * 1440 < z;
        });
      });
    }
    for (var t0 = startAt; t0 < endAt; t0 += 60000) if (!openAt(t0)) return false;
    return openAt(endAt - 1);
  }

  function chooseResource(doc, svc, rid, startAt, endAt, ignoreId, partySize) { return resourceCandidates(doc, svc, rid, partySize).find(function (r) { return withinHours(r, startAt, endAt) && resourceFree(doc, r.id, startAt, endAt, ignoreId); }) || null; }
  function staffingAllows(doc, startAt, endAt, ignoreId) {
    if (!doc.settings.staffingEnabled || !window.KiwiTeam || !window.KiwiTeam.bookingCoverage) return true;
    var coverage = window.KiwiTeam.bookingCoverage(startAt, endAt);
    if (!coverage || !coverage.configured) return true;
    var concurrent = KiwiBookingRules.bookingConcurrent(doc, startAt, endAt, ignoreId);
    return coverage.members.length > 0 && concurrent < coverage.members.length * doc.settings.tablesPerStaff;
  }
  function validate(input, doc, ignoreId) {
    doc = normalize(doc); input = input || {};
    var svc = service(doc, input.serviceId), startAt = +input.startAt || 0;
    if (!cleanText(input.customer && input.customer.name, 100) || !svc || !startAt) return { ok: false, error: 'invalid' };
    var endAt = startAt + svc.duration * 60000;
    var res = chooseResource(doc, svc, input.resourceId, startAt, endAt, ignoreId, input.partySize);
    if (!res || !KiwiBookingRules.bookingServiceCapacityAvailable(doc, svc, startAt, endAt, ignoreId) || !staffingAllows(doc, startAt, endAt, ignoreId)) return { ok: false, error: 'conflict' };
    var now = Date.now();
    if (!ignoreId && startAt < now + doc.settings.minNoticeMinutes * 60000) return { ok: false, error: 'invalid' };
    if (startAt > now + doc.settings.windowDays * 86400000) return { ok: false, error: 'invalid' };
    return { ok: true, service: svc, resource: res, startAt: startAt, endAt: endAt };
  }
  function statusLabel(s) { return t(s + 'Status'); }
  /* L'heure de l'établissement, pas celle de l'appareil. La page publique et
     l'API comptent en Africa/Casablanca ; un tableau de bord ouvert depuis un
     autre fuseau affichait 12:00 pour une table gardée à 11:00, et une heure
     saisie tombait une heure à côté. */
  var VENUE_TZ = 'Africa/Casablanca', venueClock = null, venueClockZone = '';
  function venueZone() {
    // Sans fuseau publié, garder le défaut serveur, jamais celui du visiteur.
    try {
      var v = window.KiwiVenue && window.KiwiVenue.getCurrentVenueData && window.KiwiVenue.getCurrentVenueData() || {};
      var c = window.KiwiConfig || {}, p = window.KiwiPlatform && window.KiwiPlatform.pairedVenue && window.KiwiPlatform.pairedVenue() || {};
      return v.timezone || v.timeZone || v.tz || c.timezone || c.timeZone || p.timezone || p.timeZone || p.tz || VENUE_TZ;
    } catch (_) { return VENUE_TZ; }
  }

  function venueParts(ts) {
    try {
      var zone = venueZone();
      if (!venueClock || venueClockZone !== zone) { venueClockZone = zone; venueClock = new (globalThis.KiwiZoneLaw?.DateTimeFormat || Intl.DateTimeFormat)('en-CA', { timeZone: zone, year:'numeric', month:'2-digit', day:'2-digit', hour:'2-digit', minute:'2-digit', hourCycle:'h23' }); }
      var o = {}; venueClock.formatToParts(new Date(ts)).forEach(function (p) { if (p.type !== 'literal') o[p.type] = +p.value; });
      return { y:o.year, m:o.month, d:o.day, h:o.hour % 24, mi:o.minute };
    } catch (_) { var l = new Date(ts); return { y:l.getFullYear(), m:l.getMonth()+1, d:l.getDate(), h:l.getHours(), mi:l.getMinutes() }; }
  }
  // A local Date whose fields read the venue's wall clock (getDay, getHours…).
  function venueWall(ts) { var p = venueParts(ts); return new Date(p.y, p.m - 1, p.d, p.h, p.mi); }
  // The instant at which the venue's clock reads y-m-d h:mi.
  function venueEpoch(y, m, d, h, mi) {
    var target = Date.UTC(y, m - 1, d, h || 0, mi || 0), guess = target;
    for (var i = 0; i < 3; i++) { var p = venueParts(guess); guess += target - Date.UTC(p.y, p.m - 1, p.d, p.h, p.mi); }
    var check = venueParts(guess);
    return check.y === y && check.m === m && check.d === d && check.h === (h || 0) && check.mi === (mi || 0) ? guess : 0;
  }
  function dateLabel(ts, withDate) { var o = withDate ? { weekday:'short', day:'numeric', month:'short', hour:'2-digit', minute:'2-digit' } : { hour:'2-digit', minute:'2-digit' }, l = lang() === 'ar' ? 'ar-MA' : lang() === 'en' ? 'en-GB' : lang(); try { return new Date(ts).toLocaleString(l, Object.assign({ timeZone: (globalThis.KiwiZoneLaw?.effectiveZone(venueZone(), ts) || venueZone()) }, o)); } catch (_) { try { return new Date(ts).toLocaleString(l, o); } catch (__) { return ''; } } }
  function money(n) { try { return Number(n || 0).toLocaleString(lang() === 'ar' ? 'ar-MA' : 'fr-FR') + ' MAD'; } catch (_) { return n + ' MAD'; } }
  /* Le « jour » d'un agenda est la JOURNÉE COMMERCIALE (bascule à 5 h par
     défaut), pas le jour civil : une table réservée à 23 h 30 ou à 00 h 30
     appartient au service du soir, et à 00 h 15 elle ne doit pas disparaître de
     « Aujourd'hui » parce que minuit est passé. On prend les bornes du rapport
     du jour quand il est chargé ; sinon la même bascule par défaut. */
  var FALLBACK_CUTOFF_H = 5;
  function businessDayBounds(ts) {
    ts = ts || Date.now();
    try {
      var R = window.KiwiDayReport;
      if (R && typeof R.businessDay === 'function' && typeof R.dayBounds === 'function') {
        var b = R.dayBounds(R.businessDay(ts));
        if (b && isFinite(b.from) && isFinite(b.to) && b.to > b.from) return { from: b.from, to: b.to };
      }
    } catch (_) {}
    var p = venueParts(ts - FALLBACK_CUTOFF_H * 3600000);
    var from = venueEpoch(p.y, p.m, p.d, FALLBACK_CUTOFF_H, 0);
    var q = venueParts(from + 36 * 3600000);
    return { from: from, to: venueEpoch(q.y, q.m, q.d, FALLBACK_CUTOFF_H, 0) };
  }
  function dayStart(ts) { return businessDayBounds(ts).from; }
  function icon(name) { var safe = { calendar:'today', add:'today', link:'phonelink', settings:'schedule', person:'schedule', room:'room_service', table:'restaurant', service:'redeem' }[name] || 'today'; return '<img src="assets/icons/material/' + safe + '.svg" alt="" aria-hidden="true">'; }
  /* Une réservation prise en ligne n'arrivait jamais sur la page ouverte :
     le document ne se relisait qu'à l'ouverture ou au retour sur l'onglet.
     Au comptoir, l'agenda restait à « 0 » pendant que les clients
     réservaient. Tant que la page est À L'ÉCRAN (et l'onglet visible), on
     relit le serveur toutes les 30 s ; ailleurs, rien. */
  /* B23 · la réception hôtel (toutes ses pages, pas seulement celle-ci) relit les réservations
     et annonce les réservations en ligne : assets/hotel-live.js, chargé sans balise de plus. */
  try { import('/assets/hotel-live.js?v=6').catch(function () {}); } catch (_) {}
  var pollTimer = null;
  function schedulePull() {
    clearTimeout(pollTimer);
    pollTimer = setTimeout(function () {
      try {
        var root = document.querySelector('[data-kr-root]');
        if (root && root.isConnected && root.offsetParent && document.visibilityState === 'visible') {
          var c = S() && S().cloud && S().cloud();
          if (c && c.pull) c.pull(false).catch(function () {});
        }
      } catch (_) {}
      schedulePull();
    }, 30000);
  }
  function render() {
    if (!window.Kiwi || !window.Kiwi.appPage) return;
    open = true;
    if (!pollTimer) schedulePull();
    var doc = get(), now = Date.now(), bizDay = businessDayBounds(now), today = bizDay.from, tomorrow = bizDay.to;
    var active = doc.bookings.filter(function (b) { return !DONE[b.status] && b.endAt >= today; }).sort(function (a,b){ return a.startAt-b.startAt; });
    var todayRows = active.filter(function (b) { return b.startAt >= today && b.startAt < tomorrow; });
    var upcoming = active.filter(function (b) { return b.startAt >= tomorrow; });
    var requested = active.filter(function (b) { return b.status === 'requested'; });
    var hotel = hotelMode() ? hotelInventory() : null;
    var configured = hotel ? hotel.rooms.some(function(x){return !x.deletedAt && x.status !== 'hs';}) && hotel.roomTypes.some(function(x){return !x.deletedAt && x.public !== false && (x.rate != null || hotel.baseRate != null);}) : doc.services.some(function (x) { return x.active; }) && doc.resources.some(function (x) { return x.active; });
    var capacity = hotel ? hotel.rooms.filter(function(x){return !x.deletedAt && x.status !== 'hs';}).length : doc.resources.filter(function (x) { return x.active; }).reduce(function (n,x){ return n + (+x.capacity || 1); },0);
    /* Hôtel : l'occupation de CETTE NUIT, lue dans les séjours (chambres vendues
       cette nuit / chambres). Avant : les arrivées du jour divisées par quatre
       fois le nombre de chambres, soit « 6 % » pour deux chambres vendues sur
       huit. Sans lecture des séjours ou sans chambre : « · », pas un zéro. */
    var tonight = null;
    try { tonight = hotel && window.KiwiHotelRooms && window.KiwiHotelRooms.tonight ? window.KiwiHotelRooms.tonight() : null; } catch (_) {}
    var occupancy = tonight && tonight.known && tonight.total ? Math.round(tonight.sold / tonight.total * 100) : null;
    /* « Occupation 0 % · 5 équipe & ressources » divisait le NOMBRE de
       réservations du jour par quatre fois la somme des places : un ratio
       inventé. Hors hôtel, la tuile dit ce que Kiwi sait : combien de
       personnes sont attendues aujourd'hui, et combien de places existent en
       même temps. */
    var guestsToday = todayRows.reduce(function (n, b) { return n + (+b.partySize || 1); }, 0);
    /* Ouverte en ligne sans aucun horaire : la page publique n'a aucun
       créneau à proposer. Le badge ne dit plus « ouverte » tout court. */
    var hoursMissing = false;
    if (!hotel && doc.settings.published) {
      try {
        var ownWeek = doc.resources.some(function (r) { return r.active && r.week && Object.keys(r.week).length; });
        hoursMissing = !ownWeek && !!(window.KiwiHours && window.KiwiHours.isConfigured && !window.KiwiHours.isConfigured(venueId()));
      } catch (_) {}
    }
    var onlineText = doc.settings.published ? (cloudPending() ? t('onlinePending') : hoursMissing ? t('onlineNoHours') : t('onlineOn')) : t('onlineOff');
    /* La page est le gabarit commun : en-tête, une bande de chiffres, des cartes. Les gestes de l'en-tête (lien, réglages,
       seuil d'acompte) restent dans « Plus », la nouvelle réservation est la seule action pleine. */
    var kpi = function (label, value, fact) { return '<div class="kx-kpi"><div class="l">' + esc(label) + '</div><div class="v">' + value + '</div>' + (fact ? '<div class="d">' + esc(fact) + '</div>' : '') + '</div>'; };
    var fourth = hotel
      ? kpi(t('occupancyTonight'), occupancy == null ? '·' : occupancy + '<span class="u">%</span>', occupancy == null ? (tonight && tonight.total ? t('readingStays') : t('noRooms')) : tonight.sold + ' / ' + tonight.total + ' ' + (lang()==='ar'?'غرف':lang()==='en'?(tonight.total === 1 ? 'room' : 'rooms'):(tonight.total === 1 ? 'chambre' : 'chambres')))
      : kpi(t('guestsToday'), guestsToday, capacity ? capacity + ' ' + t('placesAtOnce') : '');
    var figures = '<div class="kx-kpi-strip" data-zone="figures">' + kpi(hotel ? t('arrivalsToday') : t('today'), todayRows.length, hotel ? (todayRows.length ? '' : t('noArrivalToday')) : (todayRows.length ? dateLabel(todayRows[0].startAt, false) : t('todayEmpty')))
      + kpi(t('upcoming'), upcoming.length, upcoming.length ? dateLabel(upcoming[0].startAt, true) : '')
      + '<div class="kx-kpi' + (requested.length ? ' warn' : '') + '"><div class="l">' + esc(t('needs')) + '</div><div class="v">' + requested.length + '</div>' + (requested.length ? '<div class="d">' + esc(requested[0].customer.name) + '</div>' : '') + '</div>' + fourth + '</div>';
    var content = !configured
      ? '<div class="kx-empty" data-zone="content"><span class="ico">' + planIcon() + '</span><h3>' + esc(t('emptyTitle')) + '</h3><p>' + esc(t(diningTrade() ? 'emptyTables' : 'emptyBody')) + '</p>' + setupSteps(doc) + '<button type="button" class="kb atlas" data-kr-setup>' + esc(t('setup')) + '</button></div>'
      : agenda(doc, todayRows, upcoming);
    var body = '<div data-kr-root>' + (configured ? figures : '') + content + '</div>';
    /* Lien, réglages et seuil d'acompte vont dans « Plus » : une seule action pleine, la nouvelle réservation. */
    var actions = configured ? window.Kiwi.pageMore('<button type="button" class="kb" data-kr-share>' + esc(t('share')) + '</button><button type="button" class="kb" data-kr-setup>' + esc(t('settings')) + '</button>') + '<button data-activation=write type="button" class="kb atlas" data-kr-new>' + addIcon() + esc(t('add')) + '</button>' : '';
    var host = window.Kiwi.appPage('reservations', { title: t('title'), subtitle: (venue().name || '') + ' · ' + onlineText, actions: actions, body: body });
    if (host && host.el) host.el.classList.add('kr-page');
    wire(host && host.el);
  }
  /* Pictogrammes : Material Symbols (assets/icons/material/), en ligne pour suivre la couleur du texte. */
  function planIcon() { return '<svg viewBox="0 -960 960 960" aria-hidden="true" fill="currentColor"><path d="M289-329q-29-29-29-71t29-71q29-29 71-29t71 29q29 29 29 71t-29 71q-29 29-71 29t-71-29ZM200-80q-33 0-56.5-23.5T120-160v-560q0-33 23.5-56.5T200-800h40v-80h80v80h320v-80h80v80h40q33 0 56.5 23.5T840-720v560q0 33-23.5 56.5T760-80H200Zm0-80h560v-400H200v400Zm0-480h560v-80H200v80Zm0 0v-80 80Z"/></svg>'; }
  function addIcon() { return '<svg viewBox="0 -960 960 960" aria-hidden="true" fill="currentColor"><path d="M440-440H200v-80h240v-240h80v240h240v80H520v240h-80v-240Z"/></svg>'; }
  /* Les trois étapes de mise en route, lues dans le document, jamais décoratives :
   * un service actif, une ressource active, la réservation en ligne ouverte. */
  function setupSteps(doc) {
    var steps = [
      { k: 'stepService', ok: doc.services.some(function (x) { return x.active; }) },
      { k: diningTrade() ? 'stepTable' : 'stepResource', ok: doc.resources.some(function (x) { return x.active; }) },
      { k: 'stepOnline', ok: !!doc.settings.published }
    ];
    return '<div class="kr-steps">' + steps.map(function (st, i) {
      return '<span class="kpg-badge ' + (st.ok ? 'good' : 'neutral') + '">' + (i + 1) + ' · ' + esc(t(st.k)) + '</span>';
    }).join('') + '</div>';
  }
  /* L'agenda : deux cartes de lignes, aujourd'hui puis à venir, avec les mêmes colonnes. */
  function shortDay(iso) { try { return new Date(iso + 'T12:00:00').toLocaleDateString(lang() === 'ar' ? 'ar-MA' : lang(), { day: 'numeric', month: 'short' }); } catch (_) { return iso; } }
  function agenda(doc, todayRows, upcoming) {
    var services = byId(doc.services), resources = byId(doc.resources);
    var tone = { requested: 'warn', confirmed: 'good', checked_in: 'good' };
    function row(b, withDate) {
      var svc = services[b.serviceId] || {}, res = resources[b.resourceId] || {};
      var label = b.hotel ? b.hotel.roomTypeName + ' · ' + b.hotel.nights + ' ' + (lang()==='en'?(b.hotel.nights===1?'night':'nights'):lang()==='ar'?'ليالٍ':(b.hotel.nights===1?'nuit':'nuits')) + ' · ' + money(b.hotel.total) : [svc.name, res.name].filter(Boolean).join(' · ');
      var when = b.hotel ? shortDay(b.hotel.checkIn) + ' → ' + shortDay(b.hotel.checkOut) : dateLabel(b.startAt, withDate);
      var fact = b.hotel ? '' : (svc.duration || '') ? svc.duration + (lang() === 'ar' ? ' د' : ' min') : '';
      var src = b.source ? '<span class="kpg-badge neutral">' + esc(t('source' + b.source.charAt(0).toUpperCase() + b.source.slice(1))) + '</span>' : '';
      var guests = b.partySize > 1 ? ' · ' + b.partySize + ' ' + t('guestsShort') : '';
      return '<tr data-kr-booking="' + esc(b.id) + '"><td class="kr-booking-main" data-l="' + esc(t('client')) + '">' + esc(b.customer.name) + '</td>'
        + '<td class="k" data-l="' + esc(t('start')) + '">' + esc(when) + '</td>'
        + '<td data-l="' + esc(t('service')) + '">' + esc(label + guests + (fact ? ' · ' + fact : '')) + '</td>'
        + '<td data-l="' + esc(t('contact')) + '"' + ((b.customer.phone || b.customer.email) ? '' : ' class="z"') + '>' + '<span class="kpg-ltr">' + esc(b.customer.phone || b.customer.email || '') + '</span></td>'
        + '<td><span class="kpg-badge ' + (tone[b.status] || 'neutral') + '">' + esc(statusLabel(b.status)) + '</span>' + src + '</td>'
        + '<td class="kr-act"><button data-activation=write type="button" class="kb sm" data-kr-edit="' + esc(b.id) + '">' + esc(t('edit')) + '</button></td></tr>';
    }
    function table(rows, withDate) {
      return '<table class="kpg-rows kr-rows"><thead><tr><th>' + esc(t('client')) + '</th><th class="k">' + esc(t('start')) + '</th><th>' + esc(t('service')) + '</th><th>' + esc(t('contact')) + '</th><th>' + esc(t('status')) + '</th><th><span class="kr-sr">' + esc(t('edit')) + '</span></th></tr></thead><tbody>' + rows.map(function (b) { return row(b, withDate); }).join('') + '</tbody></table>';
    }
    var day = (function () { var o = { weekday: 'long', day: 'numeric', month: 'long' }, l = lang() === 'ar' ? 'ar-MA' : lang(); try { return new Date().toLocaleDateString(l, Object.assign({ timeZone: (globalThis.KiwiZoneLaw?.effectiveZone(VENUE_TZ, Date.now()) || VENUE_TZ) }, o)); } catch (_) { return new Date().toLocaleDateString(l, o); } })();
    var first = todayRows.length
      ? '<section class="kpg-card" data-zone="content"><header class="kpg-card-head"><h2>' + esc(t('today')) + '</h2><span>' + esc(day) + '</span></header>' + table(todayRows) + '</section>'
      : '<div class="kx-empty" data-zone="content"><span class="ico">' + planIcon() + '</span><h3>' + esc(t('todayEmpty')) + '</h3></div>';
    var next = upcoming.length ? '<section class="kpg-card"><header class="kpg-card-head"><h2>' + esc(t('upcoming')) + '</h2></header>' + table(upcoming.slice(0, 12), true) + '</section>' : '';
    return first + next;
  }
  function formField(label, control, full) { return '<label class="kr-field' + (full ? ' full' : '') + '"><span>' + esc(label) + '</span>' + control + '</label>'; }
  function reviewBeforeSave(form, base, current) {
    if (!window.KiwiFieldMerge || !window.KiwiFieldMerge.review(base, current)) return false;
    var signature = JSON.stringify(current);
    if (form._reviewedRevision === signature) return false;
    form._reviewedRevision = signature;
    var error = form.querySelector('[data-kr-error]');
    if (error) error.textContent = t('reviewConflict');
    else window.Kiwi.toast(t('reviewConflict'), { type:'warning' });
    return true;
  }
  /* Un enregistrement range les ressources par identifiant : « Table 1, 10, 11, 2 ». On les lit dans l'ordre où l'on compte. */
  function counted(list) { return list.slice().sort(function (a, b) { return String(a.name).localeCompare(String(b.name), undefined, { numeric: true }); }); }
  function bookingModal(existing) {
    var doc = get(), b = existing || {}, services = doc.services.filter(function(x){return x.active;}), resources=counted(doc.resources.filter(function(x){return x.active;}));
    if (!services.length || !resources.length) { window.Kiwi.toast(t('unavailable'), { type:'warning' }); return setupModal(); }
    var start = b.startAt ? new Date(b.startAt) : new Date(Date.now() + Math.max(60, doc.settings.minNoticeMinutes) * 60000); start.setMinutes(Math.ceil(start.getMinutes()/15)*15,0,0);
    var val = function(d){ var p=venueParts(d.getTime()), z=function(n){return (n<10?'0':'')+n;}; return p.y+'-'+z(p.m)+'-'+z(p.d)+'T'+z(p.h)+':'+z(p.mi); };
    var m = window.Kiwi.modal({ title: existing ? t('edit') : t('add'), width: 700, body:'<form class="kr-form" data-kr-form>' +
      formField(t('client'), '<input name="name" maxlength="100" required autocomplete="name" value="'+esc(b.customer&&b.customer.name||'')+'">') +
      formField(t('phone'), '<input name="phone" maxlength="32" inputmode="tel" autocomplete="tel" placeholder="06… / +33…" value="'+esc(b.customer&&b.customer.phone||'')+'">') +
      formField(t('email'), '<input name="email" maxlength="160" type="email" autocomplete="email" value="'+esc(b.customer&&b.customer.email||'')+'">') +
      formField(t('guests'), '<input name="partySize" type="number" min="1" max="999" value="'+esc(b.partySize||1)+'">') +
      formField(t('service'), '<select name="serviceId" required>'+(services.length>1?'<option value="">·</option>':'')+services.map(function(x){return '<option value="'+esc(x.id)+'"'+(x.id===b.serviceId||services.length===1?' selected':'')+'>'+esc(x.name)+' · '+esc(x.duration)+' min · '+esc(x.price>0?money(x.price):t('free'))+'</option>';}).join('')+'</select>') +
      formField(t('resource'), '<select name="resourceId"><option value="">'+esc(t('anyResource'))+'</option>'+resources.map(function(x){return '<option value="'+esc(x.id)+'"'+(x.id===b.resourceId?' selected':'')+'>'+esc(x.name)+'</option>';}).join('')+'</select>') +
      formField(t('start'), '<input name="startAt" type="datetime-local" required value="'+esc(val(start))+'">') +
      formField(t('note'), '<textarea name="note" maxlength="600">'+esc(b.note||'')+'</textarea>', true) +
      '<div class="kr-form-error full" data-kr-error></div><div class="kr-form-actions full">'+'<span></span><button type="button" class="kr-btn ghost" data-kr-close>'+esc(t('cancel'))+'</button><button data-activation=write type="submit" class="kr-btn primary">'+esc(t('save'))+'</button></div></form>' + (existing ? lifecycle(existing) : '') });
    var form=m.el.querySelector('[data-kr-form]');
    m.el.querySelector('[data-kr-close]').onclick=function(){m.close();};
    /* Il y avait ici un bouton « Supprimer » qui ne supprimait rien : il
       passait la réservation en « annulée », exactement comme « Annuler la
       réservation » juste en dessous. Une seule action, sous son vrai nom. */
    form.onsubmit=function(e){ e.preventDefault(); var current=get(); if(reviewBeforeSave(form,existing,current.bookings.find(function(x){return x.id===(existing&&existing.id);})))return; var fd=new FormData(form), rawPhone=cleanText(fd.get('phone'),32), phone=normalizePhone(rawPhone), startAt=(function(v){var m=/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(String(v||''));return m?venueEpoch(+m[1],+m[2],+m[3],+m[4],+m[5]):NaN;})(fd.get('startAt')), input={customer:{name:fd.get('name'),phone:phone,email:fd.get('email')},serviceId:fd.get('serviceId'),resourceId:fd.get('resourceId'),startAt:startAt,partySize:fd.get('partySize'),note:fd.get('note')}; if(rawPhone&&!phone){form.querySelector('[data-kr-error]').textContent=lang()==='ar'?'أدخل رقم الهاتف مع رمز الدولة، مثل +33 أو +49.':lang()==='en'?'Include the country code for foreign numbers, such as +33 or +49.':'Pour un numéro étranger, ajoutez l’indicatif pays, par exemple +33 ou +49.';return;} var d=clone(doc), check=validate(input,current,existing&&existing.id); if(!check.ok){form.querySelector('[data-kr-error]').textContent=t(check.error);return;} var now=Date.now(), rec={ id:existing&&existing.id||id('bk'), code:existing&&existing.code||('K'+Math.random().toString(36).slice(2,8).toUpperCase()), customer:{name:cleanText(input.customer.name,100),phone:phone,email:cleanText(input.customer.email,160)}, serviceId:check.service.id,resourceId:check.resource.id,startAt:check.startAt,endAt:check.endAt,partySize:number(input.partySize,1,999,1),status:existing&&existing.status||'confirmed',source:existing&&existing.source||'staff',note:cleanText(input.note,600),manageToken:existing&&existing.manageToken||'',createdAt:existing&&existing.createdAt||now,updatedAt:now}; rec=Object.assign({},existing||{},rec); var i=d.bookings.findIndex(function(x){return x.id===rec.id;}); if(i<0)d.bookings.push(rec);else d.bookings[i]=rec;set(d,doc);m.close();window.Kiwi.toast(t('saved'),{type:'success'});render(); };
    wireLifecycle(m, existing);
  }
  function lifecycle(b){ if(DONE[b.status])return''; var buttons=[]; if(b.status==='requested')buttons.push(['confirmed',t('confirm')]); if(b.status==='confirmed')buttons.push(['checked_in',t('checkin')]); if(b.status==='checked_in')buttons.push(['completed',t('complete')]); buttons.push(['no_show',t('noShow')]); buttons.push(['cancelled',t('cancelBooking')]); return '<div class="kr-lifecycle">'+buttons.map(function(x){return '<button type="button" data-kr-status="'+x[0]+'">'+esc(x[1])+'</button>';}).join('')+'</div>'; }
  function wireLifecycle(m,b){ if(!b)return;m.el.querySelectorAll('[data-kr-status]').forEach(function(btn){btn.onclick=function(){var d=get();d.bookings=d.bookings.map(function(x){return x.id===b.id?Object.assign({},x,{status:btn.dataset.krStatus,updatedAt:Date.now()}):x;});set(d);m.close();render();};}); }
  function hotelSettingsModal() {
    var doc=get(),s=doc.settings,inventory=hotelInventory();
    var m=window.Kiwi.modal({title:t('setupTitle'),width:720,body:'<form class="kr-settings" data-kr-hotel-settings><div class="kr-setting-hero" data-surface="inverse"><label><input type="checkbox" name="published" '+(s.published?'checked':'')+'><span></span><strong>'+esc(t('publicLabel'))+'</strong></label><p>'+(lang()==='ar'?'يستخدم الرابط فئات الغرف والأسعار والتوفر الفعلي.':lang()==='en'?'The link uses your room categories, nightly rates and real availability.':'Le lien utilise vos catégories, tarifs par nuit et disponibilités réelles.')+'</p></div><div class="kr-setting-grid">'+formField(t('notice'),'<div class="kr-unit"><input type="number" name="noticeHours" min="0" max="168" value="'+Math.round(s.minNoticeMinutes/60)+'"><span>'+esc(t('hours'))+'</span></div>')+formField(t('window'),'<div class="kr-unit"><input type="number" name="windowDays" min="1" max="365" value="'+s.windowDays+'"><span>'+esc(t('days'))+'</span></div>')+formField(t('cancelDelay'),'<div class="kr-unit"><input type="number" name="cancelHours" min="0" max="720" value="'+s.cancellationHours+'"><span>'+esc(t('hours'))+'</span></div>')+formField(t('direct'),'<select name="confirmation"><option value="instant"'+(s.confirmation==='instant'?' selected':'')+'>'+esc(t('direct'))+'</option><option value="request"'+(s.confirmation==='request'?' selected':'')+'>'+esc(t('requested'))+'</option></select>')+'</div><div class="kr-empty"><div><h3>'+inventory.roomTypes.length+' '+(lang()==='ar'?'فئات':lang()==='en'?'room categories':'catégories de chambres')+'</h3><p>'+(lang()==='ar'?'عدّل السعة والإطلالة والأسرة والمرافق من مخطط الغرف.':lang()==='en'?'Edit occupancy, view, beds and amenities from the room plan.':'Modifiez capacité, vue, couchage et équipements depuis le plan des chambres.')+'</p></div><button type="button" class="kr-btn ghost" data-kr-room-types>'+(lang()==='ar'?'إدارة الفئات':lang()==='en'?'Manage categories':'Gérer les catégories')+'</button></div><div class="kr-form-actions"><span></span><button type="button" class="kr-btn ghost" data-kr-close>'+esc(t('cancel'))+'</button><button data-activation=write class="kr-btn primary" type="submit">'+esc(t('save'))+'</button></div></form>'});
    var form=m.el.querySelector('[data-kr-hotel-settings]');m.el.querySelector('[data-kr-close]').onclick=function(){m.close();};m.el.querySelector('[data-kr-room-types]').onclick=function(){m.close();var h=window.Kiwi&&window.Kiwi.handlers&&window.Kiwi.handlers['hx-room-types'];if(h)h();};
    form.onsubmit=function(e){e.preventDefault();if(reviewBeforeSave(form,doc.settings,get().settings))return;var fd=new FormData(form),d=clone(doc),now=Date.now();d.settings=Object.assign({},d.settings,{published:!!form.elements.published.checked,confirmation:fd.get('confirmation')==='request'?'request':'instant',minNoticeMinutes:number(fd.get('noticeHours'),0,168,1)*60,windowDays:number(fd.get('windowDays'),1,365,60),cancellationHours:number(fd.get('cancelHours'),0,720,12),updatedAt:now});set(d,doc);m.close();render();confirmSettings();};
  }
  function setupModal() {
    if (hotelMode()) return hotelSettingsModal();
    var doc=get(), s=doc.settings;
    var m=window.Kiwi.modal({title:t('setupTitle'),width:980,body:'<form class="kr-settings" data-kr-settings>'+templatePanel()+'<div class="kr-setting-hero" data-surface="inverse"><label><input type="checkbox" name="published" '+(s.published?'checked':'')+'><span></span><strong>'+esc(t('publicLabel'))+'</strong></label><p>'+esc(t('businessHours'))+'</p></div><div class="kr-setting-grid">'+formField(t('notice'),'<div class="kr-unit"><input type="number" name="minNotice" min="0" max="10080" value="'+s.minNoticeMinutes+'"><span>'+esc(t('minutes'))+'</span></div>')+formField(t('window'),'<div class="kr-unit"><input type="number" name="windowDays" min="1" max="365" value="'+s.windowDays+'"><span>'+esc(t('days'))+'</span></div>')+formField(t('cancelDelay'),'<div class="kr-unit"><input type="number" name="cancelHours" min="0" max="720" value="'+s.cancellationHours+'"><span>'+esc(t('hours'))+'</span></div>')+formField(t('direct'),'<select name="confirmation"><option value="instant"'+(s.confirmation==='instant'?' selected':'')+'>'+esc(t('direct'))+'</option><option value="request"'+(s.confirmation==='request'?' selected':'')+'>'+esc(t('requested'))+'</option></select>')+formField(tt('staffing'),'<label class="kr-staffing-toggle"><input type="checkbox" name="staffingEnabled" '+(s.staffingEnabled?'checked':'')+'><span>'+esc(tt('staffing'))+'</span></label>')+formField(tt('tablesPerStaff'),'<input type="number" name="tablesPerStaff" min="1" max="12" value="'+s.tablesPerStaff+'">')+'</div><section class="kr-config-section"><div class="kr-config-head"><h3>'+esc(t('services'))+'</h3><button data-activation=write class="kr-btn ghost" type="button" data-kr-add-service>'+esc(t('addService'))+'</button></div><div class="kr-config-list" data-kr-services>'+doc.services.map(serviceRow).join('')+'</div></section><section class="kr-config-section"><div class="kr-config-head"><h3>'+esc(t('resources'))+'</h3><button data-activation=write class="kr-btn ghost" type="button" data-kr-add-resource>'+esc(t('addResource'))+'</button></div><div class="kr-config-list" data-kr-resources>'+counted(doc.resources).map(resourceRow).join('')+'</div></section><div class="kr-form-actions"><span></span><button type="button" class="kr-btn ghost" data-kr-close>'+esc(t('cancel'))+'</button><button data-activation=write class="kr-btn primary" type="submit">'+esc(t('save'))+'</button></div></form>'});
    var form=m.el.querySelector('[data-kr-settings]');
    var pristine=!doc.services.length&&!doc.resources.length;
    m.el.querySelector('[data-kr-close]').onclick=function(){m.close();};
    m.el.querySelector('[data-kr-add-service]').onclick=function(){form.querySelector('[data-kr-services]').insertAdjacentHTML('beforeend',serviceRow({id:id('svc'),name:'',duration:30,price:0,deposit:0,capacity:1,active:true,resourceIds:[],updatedAt:0}));};
    m.el.querySelector('[data-kr-add-resource]').onclick=function(){form.querySelector('[data-kr-resources]').insertAdjacentHTML('beforeend',resourceRow({id:id('res'),name:'',kind:kindForTrade(),capacity:1,active:true,updatedAt:0}));};
    m.el.querySelectorAll('[data-kr-template]').forEach(function(btn){btn.onclick=function(){
      var tpl=restaurantTemplates().find(function(x){return x.id===btn.dataset.krTemplate;});
      if(!tpl)return;
      var added=0,serviceHost=form.querySelector('[data-kr-services]'),resourceHost=form.querySelector('[data-kr-resources]');
      tpl.services.forEach(function(x){if(!serviceHost.querySelector('[data-id="'+x.id+'"]')){serviceHost.insertAdjacentHTML('beforeend',serviceRow(x));added+=1;}});
      tpl.resources.forEach(function(x){if(!resourceHost.querySelector('[data-id="'+x.id+'"]')){resourceHost.insertAdjacentHTML('beforeend',resourceRow(x));added+=1;}});
      if(pristine&&tpl.settings){form.elements.confirmation.value=tpl.settings.confirmation;form.elements.minNotice.value=tpl.settings.minNoticeMinutes;form.elements.windowDays.value=tpl.settings.windowDays;form.elements.cancelHours.value=tpl.settings.cancellationHours;form.elements.staffingEnabled.checked=!!tpl.settings.staffingEnabled;form.elements.tablesPerStaff.value=tpl.settings.tablesPerStaff||4;pristine=false;}
      window.Kiwi.toast(added?tt('added'):tt('already'),{type:added?'success':'info'});
    };});
    form.addEventListener('click',function(e){var b=e.target.closest('[data-kr-remove-row]');if(b)b.closest('.kr-config-row').remove();});
    form.onsubmit=function(e){e.preventDefault();var current=get();if(reviewBeforeSave(form,{settings:doc.settings,services:doc.services,resources:doc.resources},{settings:current.settings,services:current.services,resources:current.resources}))return;var now=Date.now(),d=clone(doc),fd=new FormData(form);d.settings=Object.assign({},d.settings,{published:!!form.elements.published.checked,confirmation:fd.get('confirmation')==='request'?'request':'instant',minNoticeMinutes:number(fd.get('minNotice'),0,10080,60),windowDays:number(fd.get('windowDays'),1,365,60),cancellationHours:number(fd.get('cancelHours'),0,720,12),slotStep:15,staffingEnabled:!!form.elements.staffingEnabled.checked,tablesPerStaff:number(fd.get('tablesPerStaff'),1,12,4),updatedAt:now});d.services=[].slice.call(form.querySelectorAll('[data-service-row]')).map(function(row){return{id:row.dataset.id,name:cleanText(row.querySelector('[name=name]').value,100),duration:number(row.querySelector('[name=duration]').value,5,1440,30),price:number(row.querySelector('[name=price]').value,0,1000000,0),deposit:number(row.querySelector('[name=deposit]').value,0,1000000,0),capacity:number(row.querySelector('[name=serviceCapacity]').value,1,999,1),resourceIds:[],active:row.querySelector('[name=active]').checked,updatedAt:now};}).filter(function(x){return x.name;});d.resources=[].slice.call(form.querySelectorAll('[data-resource-row]')).map(function(row){return{id:row.dataset.id,name:cleanText(row.querySelector('[name=name]').value,100),kind:row.querySelector('[name=kind]').value,capacity:number(row.querySelector('[name=capacity]').value,1,999,1),active:row.querySelector('[name=active]').checked,week:null,updatedAt:now};}).filter(function(x){return x.name;});var over=['services','resources'].find(function(k){return d[k].length>120&&d[k].length>((doc[k]||[]).length);});if(over){window.Kiwi.toast(t('tooMany'),{type:'error'});return;}set(d,doc);m.close();render();confirmSettings();};
  }
  function serviceRow(x){return '<div class="kr-config-row" data-service-row data-id="'+esc(x.id)+'"><input name="name" placeholder="'+esc(t('name'))+'" value="'+esc(x.name)+'"><label><span>'+esc(t('duration'))+'</span><input name="duration" type="number" min="5" max="1440" value="'+esc(x.duration)+'"></label><label><span>'+esc(t('price'))+'</span><input name="price" type="number" min="0" step="0.01" value="'+esc(x.price)+'"></label><label><span>'+esc(t('deposit'))+'</span><input name="deposit" type="number" min="0" step="0.01" value="'+esc(x.deposit)+'"></label><label><span>'+esc(t('serviceCapacity'))+'</span><input name="serviceCapacity" type="number" min="1" max="999" value="'+esc(x.capacity||1)+'"></label><label class="kr-check"><input name="active" type="checkbox" '+(x.active?'checked':'')+'><span>'+esc(t('active'))+'</span></label><button type="button" class="kr-row-remove" data-kr-remove-row aria-label="'+esc(t('delete'))+'">×</button></div>';}
  function resourceRow(x){return '<div class="kr-config-row resource" data-resource-row data-id="'+esc(x.id)+'"><input name="name" placeholder="'+esc(t('name'))+'" value="'+esc(x.name)+'"><select name="kind"><option value="person"'+(x.kind==='person'?' selected':'')+'>'+esc(t('person'))+'</option><option value="room"'+(x.kind==='room'?' selected':'')+'>'+esc(t('room'))+'</option><option value="table"'+(x.kind==='table'?' selected':'')+'>'+esc(t('table'))+'</option></select><label><span>'+esc(t('capacity'))+'</span><input name="capacity" type="number" min="1" max="999" value="'+esc(x.capacity||1)+'"></label><label class="kr-check"><input name="active" type="checkbox" '+(x.active?'checked':'')+'><span>'+esc(t('active'))+'</span></label><button type="button" class="kr-row-remove" data-kr-remove-row aria-label="'+esc(t('delete'))+'">×</button></div>';}
  function kindForTrade(){var x=trade();if(/restaurant|cafe|food|pizzeria|boulanger/.test(x))return'table';if(/spa|hotel|riad/.test(x))return'room';return'person';}
  function shareModal(){var d=get();if(!d.settings.published){window.Kiwi.toast(t('linkOff'),{type:'warning'});return setupModal();}var link=location.origin+'/booking?merchant='+encodeURIComponent(slug());/* QR, WhatsApp et bouton de site : assets/booking-share.js, qui annule cet évènement ; sinon la feuille d'origine. */if(!document.dispatchEvent(new CustomEvent('kiwi-booking-share',{cancelable:true,detail:{link:link}})))return;var m=window.Kiwi.modal({title:t('linkTitle'),desc:esc(t('linkBody')),width:580,body:'<div class="kr-share"><div class="kr-share-url">'+esc(link)+'</div><div><button type="button" class="kr-btn ghost" data-kr-copy>'+esc(t('copy'))+'</button><a class="kr-btn primary" href="'+esc(link)+'" target="_blank" rel="noopener">'+esc(t('openLink'))+'</a></div></div>'});m.el.querySelector('[data-kr-copy]').onclick=function(){navigator.clipboard&&navigator.clipboard.writeText(link);window.Kiwi.toast(t('linkCopied'),{type:'success'});};}
  function wire(host){if(!host)return;host.onclick=function(e){if(e.target.closest('[data-kr-new]')){if(hotelMode()){var h=window.Kiwi&&window.Kiwi.handlers&&window.Kiwi.handlers['hx-walkin'];if(h)return h();}return bookingModal();}if(e.target.closest('[data-kr-setup]'))return setupModal();if(e.target.closest('[data-kr-share]'))return shareModal();var edit=e.target.closest('[data-kr-edit]');if(edit){var b=get().bookings.find(function(x){return x.id===edit.dataset.krEdit;});if(b&&b.hotel){window.Kiwi.toast((b.hotel.roomTypeName||'')+' · '+b.hotel.checkIn+' → '+b.hotel.checkOut,{type:'info',desc:b.customer.name+' · '+money(b.hotel.total)});return;}if(b)return bookingModal(b);}};}
  function install(){if(!window.Kiwi||!window.Kiwi.handlers)return setTimeout(install,80);var fn=function(){render();};fn.__kiwiReservations=true;window.Kiwi.handlers['nav-reservations']=fn;}
  if(window.Kiwi&&window.Kiwi.handlers)install();
  document.addEventListener('click',function(e){var a=e.target.closest&&e.target.closest('.sidebar a[data-nav="reservations"]');if(!a)return;e.preventDefault();e.stopImmediatePropagation();render();},true);
  /* Une langue changée re-rend la page seulement si elle est à l'écran. « open » survit au retour à l'accueil (seul un changement d'établissement le remet à zéro) : la page se rouvrait par-dessus le tableau de bord. */
  window.addEventListener('load',function(){setTimeout(function(){S();install();},420);window.KiwiVenue&&window.KiwiVenue.subscribe&&window.KiwiVenue.subscribe(function(){store=null;open=false;setTimeout(install,0);});window.addEventListener('kiwi:langchange',function(){var root=document.querySelector('[data-kr-root]');if(open&&root&&root.isConnected&&document.body.classList.contains('page-genpage'))render();});});
  /* La première lecture des séjours de l'hôtel remplace le « · » de l'occupation, uniquement si la page est à l'écran. */
  window.addEventListener('kiwi-hotel-stays-loaded',function(){try{var root=document.querySelector('[data-kr-root]');if(root&&root.isConnected&&root.offsetParent&&hotelMode())render();}catch(_){}});
  window.KiwiReservations={blank:blank,normalize:normalize,merge:merge,validate:validate,resourceFree:resourceFree,chooseResource:chooseResource,staffingAllows:staffingAllows,restaurantTemplates:restaurantTemplates,floorPlanTemplateFrom:floorPlanTemplateFrom,templateSeats:templateSeats,get:get,set:set,render:render,businessDayBounds:businessDayBounds,wall:venueWall};
  try { window.dispatchEvent(new CustomEvent('kiwi-reservations-ready')); } catch (_) {}
}());
