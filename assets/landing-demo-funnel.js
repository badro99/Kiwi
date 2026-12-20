/* Kiwi landing · « Demander une démo », sur une seule feuille.
 *
 * Avant (ticket #0171) : cinq étapes, puis un message WhatsApp que le visiteur
 * devait encore envoyer lui-même. Une demande remplie jusqu'au bout mais jamais
 * envoyée n'arrivait nulle part, et personne ne le savait.
 *
 * Maintenant (2026-10-13) : une feuille, six réponses courtes, et la demande est
 * ENREGISTRÉE par Kiwi (POST /api/demo-request, table demo_requests) au moment
 * où le visiteur valide. L'équipe la voit dans la console opérateur (Démos).
 * WhatsApp reste une suite possible, jamais la seule voie :
 *   · après l'envoi, « Nous écrire sur WhatsApp » avec la référence ;
 *   · si le serveur ne répond pas (hors ligne, quota, panne), la même demande
 *     part par WhatsApp en un geste, préremplie, pour qu'aucune ne se perde.
 *
 * Script autonome par-dessus l'export statique de la landing. Les métiers
 * viennent de assets/trades.js (window.KiwiTrades), la liste du produit.
 * Textes : STR ci-dessous, dans les sept langues de la landing (fr, en, ar,
 * de, es, it, nl) ; une langue inconnue lit l'anglais.
 * Icônes : Material Symbols vendorisés (assets/icons/material), en masque CSS. */
(function () {
  'use strict';
  if (window.KiwiDemoFunnel) return;

  var WA = '212624495159';
  var STORE = 'kiwiDemoFunnel2';
  var API = '/api/demo-request';
  /* The stylesheet sits next to this script and carries the same stamp, so a
     page that loads only the script (a guide) still gets the matching CSS. */
  var SELF = (document.currentScript && document.currentScript.src) || '';
  var FAMILIES = [
    { id: 'restaurant', icon: 'restaurant' },
    { id: 'boutique', icon: 'storefront' },
    { id: 'spa', icon: 'spa' },
    { id: 'hotel', icon: 'hotel' },
  ];
  var DAYS = ['today', 'tomorrow', 'week'];
  var PARTS = ['morning', 'afternoon', 'evening'];

  var STR = {
    fr: {
      open: 'Demander une démo',
      close: 'Fermer',
      eyebrow: 'Démo Kiwi · 20 minutes',
      title: 'Une démo de 20 minutes pour votre commerce',
      lead: 'Quand préférez-vous être rappelé ?',
      firstName: 'Prénom',
      firstNamePh: 'Salma',
      business: 'Nom du commerce',
      businessPh: 'Café Atlas',
      family: 'Votre activité',
      families: { restaurant: 'Restauration', boutique: 'Commerce', spa: 'Beauté et bien-être', hotel: 'Hôtel ou riad' },
      phone: 'Téléphone',
      phonePh: '06 12 34 56 78',
      email: 'E-mail',
      optional: 'facultatif',
      emailPh: 'vous@exemple.ma',
      when: 'Quand vous appeler ?',
      days: { today: 'Aujourd’hui', tomorrow: 'Demain', week: 'Cette semaine' },
      parts: { morning: 'Matin', afternoon: 'Après-midi', evening: 'Fin de journée' },
      whenNote: 'Heure du Maroc. Nous confirmons le créneau avec vous.',
      note: 'Ce que vous aimeriez voir',
      notePh: 'La caisse, le stock, les rapports…',
      submit: 'Demander un rappel',
      sending: 'Envoi…',
      privacy: 'L’équipe Kiwi utilise vos coordonnées pour répondre à votre demande. WhatsApp s’ouvre sans vos réponses.',
      waAside: 'Plutôt WhatsApp ? Écrivez-nous',
      doneTitle: 'C’est noté, {name}.',
      doneLead: 'Demande reçue. L’équipe Kiwi vous contactera pour confirmer le créneau.',
      doneRef: 'Référence',
      doneSteps: ['Nous préparons une démo sur votre métier.', 'Nous vous appelons pour confirmer le créneau.', 'La démo dure environ 20 minutes, sans engagement.'],
      doneWa: 'Nous écrire sur WhatsApp',
      doneClose: 'Retour au site',
      failTitle: 'Votre demande n’est pas partie',
      failLead: 'Copiez le texte si vous souhaitez le transmettre sur WhatsApp.',
      failWa: 'Envoyer par WhatsApp',
      failRetry: 'Renvoyer la même demande',
      failKept: 'Votre demande est gardée sur cet appareil : vous pourrez la retrouver à votre retour.',
      failUncertainTitle: 'Nous ne savons pas si votre demande est arrivée',
      failUncertainLead: 'La connexion a coupé avant la réponse du serveur : elle est peut-être déjà enregistrée. Réessayer ne crée pas de doublon, la même demande est reconnue. Sinon, envoyez-la par WhatsApp.',
      failNotKept: 'Attention : cet appareil n’a pas pu garder votre demande. Envoyez-la par WhatsApp ou copiez-la avant de fermer la page.',
      failCopy: 'Copier la demande',
      failCopied: 'Demande copiée',
      slotAny: 'dès que possible',
      required: 'Ce champ est obligatoire.',
      phoneBad: 'Vérifiez ce numéro.',
      emailBad: 'Vérifiez cette adresse.',
      pickFamily: 'Choisissez votre activité.',
      wa: { hello: 'Bonjour Kiwi, je souhaite une démo.', name: 'Prénom', biz: 'Commerce', trade: 'Activité', when: 'Rappel souhaité', phone: 'Téléphone', email: 'E-mail', note: 'Précisions', ref: 'Référence' },
      data: 'Données',
      remove: 'Retirer',
      quote: 'Demander un devis',
      extra: 'Créneau ou question',
      part: 'Moment',
      quoteDone: 'Demande de devis reçue.',
      resume: 'Reprendre ma demande',
      discard: 'Effacer',
      sessionOnly: 'Sur cet onglet seulement',
      edit: 'Modifier',
      storage: 'Brouillon dans cet onglet. En cas d’échec, conservation sur cet appareil pendant 14 jours sauf si vous cochez la case.',
      migration: 'Montrer l’import avec trois articles fictifs',
    },
    en: {
      open: 'Book a demo',
      close: 'Close',
      eyebrow: 'Kiwi demo · 20 minutes',
      title: 'A 20-minute demo for your business',
      lead: 'When would you prefer a call?',
      firstName: 'First name',
      firstNamePh: 'Salma',
      business: 'Business name',
      businessPh: 'Café Atlas',
      family: 'Your business',
      families: { restaurant: 'Food and drink', boutique: 'Retail', spa: 'Beauty and wellness', hotel: 'Hotel or riad' },
      phone: 'Phone',
      phonePh: '+212 6 12 34 56 78',
      email: 'Email',
      optional: 'optional',
      emailPh: 'you@example.com',
      when: 'When should we call?',
      days: { today: 'Today', tomorrow: 'Tomorrow', week: 'This week' },
      parts: { morning: 'Morning', afternoon: 'Afternoon', evening: 'Late afternoon' },
      whenNote: 'Morocco time. We confirm the slot with you.',
      note: 'What you would like to see',
      notePh: 'The till, stock, reports…',
      submit: 'Request a call',
      sending: 'Sending…',
      privacy: 'Kiwi uses these details to respond. WhatsApp opens without your answers.',
      waAside: 'Prefer WhatsApp? Message us',
      doneTitle: 'Got it, {name}.',
      doneLead: 'Request received. Kiwi will contact you to confirm a time.',
      doneRef: 'Reference',
      doneSteps: ['We prepare a demo around your trade.', 'We call you to confirm the slot.', 'The demo takes about 20 minutes, with no commitment.'],
      doneWa: 'Message us on WhatsApp',
      doneClose: 'Back to the site',
      failTitle: 'Your request did not go through',
      failLead: 'Copy the text if you want to send it on WhatsApp.',
      failWa: 'Send on WhatsApp',
      failRetry: 'Resend the same request',
      failKept: 'Your request is kept on this device, so it is still here when you come back.',
      failUncertainTitle: 'We don’t know whether your request arrived',
      failUncertainLead: 'The connection dropped before the server answered: it may already be saved. Trying again will not create a duplicate, the same request is recognised. Or send it on WhatsApp.',
      failNotKept: 'Careful: this device could not keep your request. Send it on WhatsApp or copy it before you close the page.',
      failCopy: 'Copy the request',
      failCopied: 'Request copied',
      slotAny: 'as soon as possible',
      required: 'This field is required.',
      phoneBad: 'Please check this number.',
      emailBad: 'Please check this address.',
      pickFamily: 'Choose your business.',
      wa: { hello: 'Hello Kiwi, I would like a demo.', name: 'First name', biz: 'Business', trade: 'Activity', when: 'Preferred call', phone: 'Phone', email: 'Email', note: 'Details', ref: 'Reference' },
      data: 'Data',
      remove: 'Remove',
      quote: 'Request a quote',
      extra: 'Add a preferred time or question',
      part: 'Time',
      quoteDone: 'Quote request received.',
      resume: 'Resume request',
      discard: 'Discard',
      sessionOnly: 'This tab only',
      edit: 'Edit',
      storage: 'Draft saved in this tab. Failed requests stay on this device for 14 days unless you tick this box.',
      migration: 'Show me an import with three sample products',
    },
    ar: {
      open: 'اطلب عرضا توضيحيا',
      close: 'إغلاق',
      eyebrow: 'عرض Kiwi · 20 دقيقة',
      title: 'عرض لكيفية استعمال كيوي في محلك خلال 20 دقيقة',
      lead: 'متى يناسبك أن نتصل بك؟',
      firstName: 'الاسم',
      firstNamePh: 'سلمى',
      business: 'اسم المحل',
      businessPh: 'Café Atlas',
      family: 'نشاطك',
      families: { restaurant: 'مطاعم ومقاه', boutique: 'تجارة', spa: 'تجميل وعناية', hotel: 'فندق أو رياض' },
      phone: 'الهاتف',
      phonePh: '06 12 34 56 78',
      email: 'البريد الإلكتروني',
      optional: 'اختياري',
      emailPh: 'you@example.ma',
      when: 'متى نتصل بك؟',
      days: { today: 'اليوم', tomorrow: 'غدا', week: 'هذا الأسبوع' },
      parts: { morning: 'صباحا', afternoon: 'بعد الظهر', evening: 'آخر النهار' },
      whenNote: 'بتوقيت المغرب. نؤكد معك الموعد.',
      note: 'ما الذي تود رؤيته',
      notePh: 'الصندوق، المخزون، التقارير…',
      submit: 'أطلب اتصالًا',
      sending: 'جار الإرسال…',
      privacy: 'يستعمل فريق كيوي بياناتك للرد على طلبك. يفتح واتساب دون إرسال أجوبتك.',
      waAside: 'تفضل WhatsApp؟ راسلنا',
      doneTitle: 'تم التسجيل يا {name}.',
      doneLead: 'توصّلنا بطلبك. سيتواصل معك فريق كيوي لتأكيد الموعد.',
      doneRef: 'المرجع',
      doneSteps: ['نحضّر عرضا يناسب نشاطك.', 'نتصل بك لتأكيد الموعد.', 'يدوم العرض حوالي 20 دقيقة، دون أي التزام.'],
      doneWa: 'راسلنا على WhatsApp',
      doneClose: 'العودة إلى الموقع',
      failTitle: 'لم يُرسل طلبك',
      failLead: 'انسخ النص إذا أردت إرساله عبر واتساب.',
      failWa: 'إرسال عبر WhatsApp',
      failRetry: 'أعد إرسال الطلب نفسه',
      failKept: 'طلبك محفوظ على هذا الجهاز وستجده عند عودتك.',
      failUncertainTitle: 'لا نعرف إن كان طلبك قد وصل',
      failUncertainLead: 'انقطع الاتصال قبل أن يجيب الخادم، وربما سُجّل طلبك. إعادة المحاولة لن تُنشئ طلبا ثانيا، فنحن نتعرّف على الطلب نفسه. أو أرسله عبر WhatsApp.',
      failNotKept: 'انتبه: لم يستطع هذا الجهاز حفظ طلبك. أرسله عبر WhatsApp أو انسخه قبل إغلاق الصفحة.',
      failCopy: 'نسخ الطلب',
      failCopied: 'تم نسخ الطلب',
      slotAny: 'في أقرب وقت',
      required: 'هذا الحقل إلزامي.',
      phoneBad: 'تحقق من هذا الرقم.',
      emailBad: 'تحقق من هذا العنوان.',
      pickFamily: 'اختر نشاطك.',
      wa: { hello: 'مرحبا Kiwi، أود عرضا توضيحيا.', name: 'الاسم', biz: 'المحل', trade: 'النشاط', when: 'وقت الاتصال المفضل', phone: 'الهاتف', email: 'البريد الإلكتروني', note: 'تفاصيل', ref: 'المرجع' },
      data: 'البيانات',
      remove: 'حذف',
      quote: 'اطلب عرض سعر',
      extra: 'أضف سؤالًا أو اختر وقتًا للاتصال',
      part: 'الفترة',
      quoteDone: 'توصّلنا بطلب عرض السعر.',
      resume: 'أكمل طلبي',
      discard: 'امسح الطلب',
      sessionOnly: 'في هذا التبويب فقط',
      edit: 'تعديل',
      storage: 'نحفظ المسودة في هذا التبويب. إذا تعذّر الإرسال، يبقى الطلب في الجهاز 14 يومًا ما لم تختر حفظه في التبويب فقط.',
      migration: 'أريد تجربة استيراد ثلاثة منتجات افتراضية',
    },
    /* Les quatre autres langues de la landing reprennent les mots de
       content/landing-pricing.json : Kasse / TPV / cassa / kassa, Bestand,
       inventario, scorte, voorraad ; « Sie », « usted », « tu », « u » comme
       les tarifs. Les créneaux s'écrivent pour se lire aussi dans la phrase de
       confirmation (« morgen, vormittags »), voir slotText. */
    de: {
      open: 'Demo anfragen',
      close: 'Schließen',
      eyebrow: 'Kiwi-Demo · 20 Minuten',
      title: '20 Minuten für Ihren Betrieb',
      lead: 'Wann passt Ihnen ein Rückruf?',
      firstName: 'Vorname',
      firstNamePh: 'Salma',
      business: 'Name des Geschäfts',
      businessPh: 'Café Atlas',
      family: 'Ihre Branche',
      families: { restaurant: 'Gastronomie', boutique: 'Einzelhandel', spa: 'Beauty und Wellness', hotel: 'Hotel oder Riad' },
      phone: 'Telefon',
      phonePh: '+212 6 12 34 56 78',
      email: 'E-Mail',
      optional: 'optional',
      emailPh: 'name@beispiel.de',
      when: 'Wann sollen wir anrufen?',
      days: { today: 'Heute', tomorrow: 'Morgen', week: 'Diese Woche' },
      parts: { morning: 'Vormittags', afternoon: 'Nachmittags', evening: 'Gegen Abend' },
      whenNote: 'Marokkanische Zeit. Wir bestätigen den Termin mit Ihnen.',
      note: 'Was Sie gern sehen möchten',
      notePh: 'Die Kasse, den Bestand, die Berichte…',
      submit: 'Rückruf anfordern',
      sending: 'Wird gesendet…',
      privacy: 'Kiwi nutzt Ihre Angaben für die Antwort. WhatsApp öffnet sich ohne Ihre Angaben.',
      waAside: 'Lieber WhatsApp? Schreiben Sie uns',
      doneTitle: 'Notiert, {name}.',
      doneLead: 'Kiwi meldet sich zur Terminabsprache.',
      doneRef: 'Referenz',
      doneSteps: ['Wir bereiten eine Demo zu Ihrer Branche vor.', 'Wir rufen Sie an, um den Termin zu bestätigen.', 'Die Demo dauert etwa 20 Minuten und ist unverbindlich.'],
      doneWa: 'Schreiben Sie uns auf WhatsApp',
      doneClose: 'Zurück zur Website',
      failTitle: 'Ihre Anfrage wurde nicht gesendet',
      failLead: 'Sie können den Text für WhatsApp kopieren.',
      failWa: 'Über WhatsApp senden',
      failRetry: 'Erneut senden',
      failKept: 'Ihre Anfrage bleibt auf diesem Gerät gespeichert und ist bei Ihrer Rückkehr noch da.',
      failUncertainTitle: 'Wir wissen nicht, ob Ihre Anfrage angekommen ist',
      failUncertainLead: 'Die Verbindung ist abgebrochen, bevor der Server geantwortet hat: Vielleicht ist sie schon gespeichert. Ein neuer Versuch legt keine zweite Anfrage an, dieselbe Anfrage wird erkannt. Oder senden Sie sie über WhatsApp.',
      failNotKept: 'Achtung: Dieses Gerät konnte Ihre Anfrage nicht speichern. Senden Sie sie über WhatsApp oder kopieren Sie sie, bevor Sie die Seite schließen.',
      failCopy: 'Anfrage kopieren',
      failCopied: 'Anfrage kopiert',
      slotAny: 'so bald wie möglich',
      required: 'Dieses Feld ist erforderlich.',
      phoneBad: 'Bitte prüfen Sie diese Nummer.',
      emailBad: 'Bitte prüfen Sie diese Adresse.',
      pickFamily: 'Wählen Sie Ihre Branche.',
      wa: { hello: 'Hallo Kiwi, ich hätte gern eine Demo.', name: 'Vorname', biz: 'Geschäft', trade: 'Branche', when: 'Gewünschter Anruf', phone: 'Telefon', email: 'E-Mail', note: 'Details', ref: 'Referenz' },
      data: 'Datenschutz',
      remove: 'Entfernen',
      quote: 'Angebot anfordern',
      extra: 'Zeit oder Frage ergänzen',
      part: 'Uhrzeit',
      quoteDone: 'Anfrage eingegangen.',
      resume: 'Fortsetzen',
      discard: 'Löschen',
      sessionOnly: 'Nur in diesem Tab',
      edit: 'Bearbeiten',
      storage: 'Entwurf in diesem Tab. Bei Fehlern 14 Tage auf dem Gerät, außer bei Auswahl dieser Option.',
      migration: 'Import mit drei Musterartikeln zeigen',
    },
    es: {
      open: 'Solicitar una demo',
      close: 'Cerrar',
      eyebrow: 'Demo de Kiwi · 20 minutos',
      title: 'Una demo de 20 minutos para tu negocio',
      lead: '¿Cuándo prefieres que te llamemos?',
      firstName: 'Nombre',
      firstNamePh: 'Salma',
      business: 'Nombre del negocio',
      businessPh: 'Café Atlas',
      family: 'Su actividad',
      families: { restaurant: 'Restauración', boutique: 'Comercio', spa: 'Belleza y bienestar', hotel: 'Hotel o riad' },
      phone: 'Teléfono',
      phonePh: '+212 6 12 34 56 78',
      email: 'Correo electrónico',
      optional: 'opcional',
      emailPh: 'nombre@ejemplo.es',
      when: '¿Cuándo le llamamos?',
      days: { today: 'Hoy', tomorrow: 'Mañana', week: 'Esta semana' },
      parts: { morning: 'Por la mañana', afternoon: 'Por la tarde', evening: 'Al final del día' },
      whenNote: 'Hora de Marruecos. Confirmamos el horario con usted.',
      note: 'Lo que le gustaría ver',
      notePh: 'El TPV, el inventario, los informes…',
      submit: 'Pedir una llamada',
      sending: 'Enviando…',
      privacy: 'Kiwi usa estos datos para responder. WhatsApp se abre sin tus respuestas.',
      waAside: '¿Prefiere WhatsApp? Escríbanos',
      doneTitle: 'Anotado, {name}.',
      doneLead: 'Kiwi te contactará para confirmar el horario.',
      doneRef: 'Referencia',
      doneSteps: ['Preparamos una demo pensada para su actividad.', 'Le llamamos para confirmar el horario.', 'La demo dura unos 20 minutos, sin compromiso.'],
      doneWa: 'Escríbanos por WhatsApp',
      doneClose: 'Volver al sitio',
      failTitle: 'Su solicitud no se ha enviado',
      failLead: 'Puedes copiar el texto para WhatsApp.',
      failWa: 'Enviar por WhatsApp',
      failRetry: 'Reenviar la solicitud',
      failKept: 'Su solicitud queda guardada en este dispositivo y seguirá aquí cuando vuelva.',
      failUncertainTitle: 'No sabemos si su solicitud ha llegado',
      failUncertainLead: 'La conexión se cortó antes de que respondiera el servidor: quizá ya esté registrada. Volver a intentarlo no crea un duplicado, reconocemos la misma solicitud. O envíela por WhatsApp.',
      failNotKept: 'Atención: este dispositivo no ha podido guardar su solicitud. Envíela por WhatsApp o cópiela antes de cerrar la página.',
      failCopy: 'Copiar la solicitud',
      failCopied: 'Solicitud copiada',
      slotAny: 'lo antes posible',
      required: 'Este campo es obligatorio.',
      phoneBad: 'Revise este número.',
      emailBad: 'Revise esta dirección.',
      pickFamily: 'Elija su actividad.',
      wa: { hello: 'Hola Kiwi, quisiera una demo.', name: 'Nombre', biz: 'Negocio', trade: 'Actividad', when: 'Llamada preferida', phone: 'Teléfono', email: 'Correo', note: 'Detalles', ref: 'Referencia' },
      data: 'Datos',
      remove: 'Quitar',
      quote: 'Pedir presupuesto',
      extra: 'Horario o pregunta',
      part: 'Hora',
      quoteDone: 'Solicitud recibida.',
      resume: 'Continuar',
      discard: 'Borrar',
      sessionOnly: 'Solo en esta pestaña',
      edit: 'Editar',
      storage: 'Borrador en esta pestaña. Si falla el envío, se conserva 14 días en el dispositivo salvo que marques esta opción.',
      migration: 'Mostrar la importación de tres artículos ficticios',
    },
    it: {
      open: 'Richiedi una demo',
      close: 'Chiudi',
      eyebrow: 'Demo Kiwi · 20 minuti',
      title: 'Una demo di 20 minuti per la tua attività',
      lead: 'Quando preferisci essere richiamato?',
      firstName: 'Nome',
      firstNamePh: 'Salma',
      business: 'Nome dell’attività',
      businessPh: 'Café Atlas',
      family: 'La tua attività',
      families: { restaurant: 'Ristorazione', boutique: 'Commercio', spa: 'Bellezza e benessere', hotel: 'Hotel o riad' },
      phone: 'Telefono',
      phonePh: '+212 6 12 34 56 78',
      email: 'E-mail',
      optional: 'facoltativo',
      emailPh: 'nome@esempio.it',
      when: 'Quando ti chiamiamo?',
      days: { today: 'Oggi', tomorrow: 'Domani', week: 'Questa settimana' },
      parts: { morning: 'In mattinata', afternoon: 'Nel pomeriggio', evening: 'Verso sera' },
      whenNote: 'Ora del Marocco. Confermiamo l’orario con te.',
      note: 'Cosa ti piacerebbe vedere',
      notePh: 'La cassa, le scorte, i rapporti…',
      submit: 'Richiedi una chiamata',
      sending: 'Invio…',
      privacy: 'Kiwi usa questi dati per risponderti. WhatsApp si apre senza le risposte.',
      waAside: 'Preferisci WhatsApp? Scrivici',
      doneTitle: 'Ricevuto, {name}.',
      doneLead: 'Kiwi ti contatterà per confermare l’orario.',
      doneRef: 'Riferimento',
      doneSteps: ['Prepariamo una demo pensata per il tuo mestiere.', 'Ti chiamiamo per confermare l’orario.', 'La demo dura circa 20 minuti, senza impegno.'],
      doneWa: 'Scrivici su WhatsApp',
      doneClose: 'Torna al sito',
      failTitle: 'La tua richiesta non è partita',
      failLead: 'Puoi copiare il testo per WhatsApp.',
      failWa: 'Invia su WhatsApp',
      failRetry: 'Invia di nuovo',
      failKept: 'La richiesta resta salvata su questo dispositivo e la ritroverai al ritorno.',
      failUncertainTitle: 'Non sappiamo se la tua richiesta è arrivata',
      failUncertainLead: 'La connessione si è interrotta prima della risposta del server: forse è già registrata. Riprovare non crea un doppione, riconosciamo la stessa richiesta. Oppure inviala su WhatsApp.',
      failNotKept: 'Attenzione: questo dispositivo non è riuscito a salvare la richiesta. Inviala su WhatsApp o copiala prima di chiudere la pagina.',
      failCopy: 'Copia la richiesta',
      failCopied: 'Richiesta copiata',
      slotAny: 'il prima possibile',
      required: 'Questo campo è obbligatorio.',
      phoneBad: 'Controlla questo numero.',
      emailBad: 'Controlla questo indirizzo.',
      pickFamily: 'Scegli la tua attività.',
      wa: { hello: 'Ciao Kiwi, vorrei una demo.', name: 'Nome', biz: 'Attività', trade: 'Settore', when: 'Chiamata preferita', phone: 'Telefono', email: 'E-mail', note: 'Dettagli', ref: 'Riferimento' },
      data: 'Dati',
      remove: 'Rimuovi',
      quote: 'Chiedi un preventivo',
      extra: 'Orario o domanda',
      part: 'Ora',
      quoteDone: 'Richiesta ricevuta.',
      resume: 'Riprendi',
      discard: 'Elimina',
      sessionOnly: 'Solo in questa scheda',
      edit: 'Modifica',
      storage: 'Bozza in questa scheda. Se l’invio fallisce, resta sul dispositivo per 14 giorni salvo selezione di questa opzione.',
      migration: 'Mostra come importare tre articoli di esempio',
    },
    nl: {
      open: 'Demo aanvragen',
      close: 'Sluiten',
      eyebrow: 'Kiwi-demo · 20 minuten',
      title: 'Een demo van 20 minuten voor uw zaak',
      lead: 'Wanneer kunnen we u bellen?',
      firstName: 'Voornaam',
      firstNamePh: 'Salma',
      business: 'Naam van de zaak',
      businessPh: 'Café Atlas',
      family: 'Uw branche',
      families: { restaurant: 'Horeca', boutique: 'Winkel', spa: 'Beauty en wellness', hotel: 'Hotel of riad' },
      phone: 'Telefoon',
      phonePh: '+212 6 12 34 56 78',
      email: 'E-mail',
      optional: 'optioneel',
      emailPh: 'naam@voorbeeld.nl',
      when: 'Wanneer mogen we bellen?',
      days: { today: 'Vandaag', tomorrow: 'Morgen', week: 'Deze week' },
      parts: { morning: 'In de ochtend', afternoon: 'In de middag', evening: 'Aan het eind van de dag' },
      whenNote: 'Marokkaanse tijd. We bevestigen het tijdstip met u.',
      note: 'Wat u graag wilt zien',
      notePh: 'De kassa, de voorraad, de rapporten…',
      submit: 'Bel mij terug',
      sending: 'Versturen…',
      privacy: 'Kiwi gebruikt deze gegevens voor het antwoord. WhatsApp opent zonder uw antwoorden.',
      waAside: 'Liever WhatsApp? Stuur ons een bericht',
      doneTitle: 'Genoteerd, {name}.',
      doneLead: 'Kiwi neemt contact op om een tijd af te spreken.',
      doneRef: 'Referentie',
      doneSteps: ['We bereiden een demo voor rond uw vak.', 'We bellen u om het tijdstip te bevestigen.', 'De demo duurt ongeveer 20 minuten, zonder verplichtingen.'],
      doneWa: 'Stuur ons een bericht op WhatsApp',
      doneClose: 'Terug naar de website',
      failTitle: 'Uw aanvraag is niet verstuurd',
      failLead: 'U kunt de tekst voor WhatsApp kopiëren.',
      failWa: 'Versturen via WhatsApp',
      failRetry: 'Opnieuw versturen',
      failKept: 'Uw aanvraag blijft op dit toestel bewaard en staat er nog als u terugkomt.',
      failUncertainTitle: 'We weten niet of uw aanvraag is aangekomen',
      failUncertainLead: 'De verbinding viel weg voordat de server antwoordde: misschien is ze al opgeslagen. Opnieuw proberen maakt geen dubbele aanvraag, we herkennen dezelfde aanvraag. Of stuur ze via WhatsApp.',
      failNotKept: 'Let op: dit toestel kon uw aanvraag niet bewaren. Stuur ze via WhatsApp of kopieer ze voordat u de pagina sluit.',
      failCopy: 'Aanvraag kopiëren',
      failCopied: 'Aanvraag gekopieerd',
      slotAny: 'zo snel mogelijk',
      required: 'Dit veld is verplicht.',
      phoneBad: 'Controleer dit nummer.',
      emailBad: 'Controleer dit adres.',
      pickFamily: 'Kies uw branche.',
      wa: { hello: 'Hallo Kiwi, ik wil graag een demo.', name: 'Voornaam', biz: 'Zaak', trade: 'Branche', when: 'Gewenst belmoment', phone: 'Telefoon', email: 'E-mail', note: 'Details', ref: 'Referentie' },
      data: 'Gegevens',
      remove: 'Verwijderen',
      quote: 'Offerte aanvragen',
      extra: 'Tijd of vraag toevoegen',
      part: 'Tijdstip',
      quoteDone: 'Aanvraag ontvangen.',
      resume: 'Hervatten',
      discard: 'Wissen',
      sessionOnly: 'Alleen in dit tabblad',
      edit: 'Bewerken',
      storage: 'Concept in dit tabblad. Bij een fout 14 dagen op dit apparaat tenzij u deze optie kiest.',
      migration: 'Import met drie voorbeelden tonen',
    },
  };

  /* ───────────── language ───────────── */
  function lang() {
    var l = (document.documentElement.getAttribute('lang') || 'fr').slice(0, 2).toLowerCase();
    return STR[l] ? l : 'en';
  }
  function S() { return STR[lang()] || STR.fr; }
  function t(key, vars) {
    var v = S()[key];
    if (v == null) v = STR.fr[key];
    return vars ? fill(v, vars) : v;
  }
  function fill(v, vars) {
    return String(v == null ? '' : v).replace(/\{(\w+)\}/g, function (_, k) { return vars && vars[k] != null ? vars[k] : ''; });
  }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  /* ───────────── trades (the product's single list) ───────────── */
  function trades() { return (window.KiwiTrades && window.KiwiTrades.LIST) || []; }
  function tradeLabel(id) {
    var tr = trades().filter(function (x) { return x.id === id; })[0];
    if (!tr) return '';
    var l = tr.label || {};
    return l[lang()] || l.en || l.fr || tr.id;
  }

  /* ───────────── state ───────────── */
  var blank = function () {
    return { firstName: '', business: '', family: '', trade: '', phone: '', email: '', day: '', part: '', note: '', website: '', submission: '' };
  };
  var state = blank();
  var phase = 'form';      // form | sending | done | failed
  var errors = {};
  var reference = '';
  /* What the last failure knows: `uncertain` when no answer came back (the request may
     be stored), `kept` when this device could not hold the draft for later. */
  var uncertain = false, kept = true;
  var PENDING = 'kiwiDemoFunnelPending';
  function readDraft(storage, key) {
    try {
      var draft = JSON.parse(storage.getItem(key) || 'null');
      if (draft && Date.now() - draft.at >= 0 && Date.now() - draft.at < 14 * 86400000) return draft.state || draft;
      storage.removeItem(key);
    } catch (_) {}
    return null;
  }
  var pending, session;
  try { pending = readDraft(localStorage, PENDING); } catch (_) {}
  try { session = readDraft(sessionStorage, STORE); } catch (_) {}
  var draft = session || pending;
  function resume() {
    if (!draft) return;
    state = Object.assign(blank(), draft, {website:''});
    draft = null;
    refreshDates();
    render('title');
  }
  function discard() {
    draft = null;
    forget();
    state = blank();
    phase = 'form';
    if (document.body.dataset) chooseTrade(document.body.dataset.trade);
    render('title');
  }
  /* Says whether the draft is really on the device: a full or refused storage is shown, not swallowed. */
  function keepPending() {
    if (state.sessionOnly) return save();
    try {
      var s = Object.assign({}, state); delete s.website;
      var raw = JSON.stringify({ at: Date.now(), state: s });
      localStorage.setItem(PENDING, raw);
      return localStorage.getItem(PENDING) === raw;
    } catch (_) { return false; }
  }
  /* One identity per request, kept with the draft: a retry after a lost answer is
     recognised by the server instead of creating a second request. */
  function submissionId() {
    var version = JSON.stringify([state.firstName,state.business,state.phone,state.email,state.trade || state.family,state.day,state.part,state.note,state.subject || '']);
    if (state.sentVersion && state.sentVersion !== version) state.submission = '';
    state.sentVersion = version;
    if (/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(state.submission || '')) return state.submission;
    var c = typeof crypto === 'object' && crypto ? crypto : null, id = '';
    if (c && typeof c.randomUUID === 'function') id = c.randomUUID();
    else {
      var b = new Uint8Array(16);
      if (c && typeof c.getRandomValues === 'function') c.getRandomValues(b); else for (var i = 0; i < 16; i++) b[i] = Math.floor(Math.random() * 256);
      b[6] = (b[6] & 15) | 64; b[8] = (b[8] & 63) | 128;
      var h = Array.prototype.map.call(b, function (x) { return (x + 256).toString(16).slice(1); }).join('');
      id = h.slice(0, 8) + '-' + h.slice(8, 12) + '-' + h.slice(12, 16) + '-' + h.slice(16, 20) + '-' + h.slice(20);
    }
    state.submission = String(id).toLowerCase();
    return state.submission;
  }
  function save() {
    try {
      var s = Object.assign({}, state, {at:Date.now()}); delete s.website;
      var raw = JSON.stringify(s);
      sessionStorage.setItem(STORE,raw);
      return sessionStorage.getItem(STORE) === raw;
    } catch (_) { return false; }
  }
  function forget() { try { sessionStorage.removeItem(STORE); } catch (_) {} try { localStorage.removeItem(PENDING); } catch (_) {} }

  /* ───────────── rules (mirror functions/api/_demo-requests.js) ───────────── */
  function phoneOk(v) {
    // Validate before submission even on older exports without phone.js.
    var n = String(v).replace(/[\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, '')
      .replace(/[٠-٩۰-۹]/g, function(d) { return d.charCodeAt(0) & 15; }).trim();
    if (n.length > 64 || n.indexOf('+') > 0) return false;
    n = n.replace(/^(\+|00)(\d{1,3})\s*\(0\)/, '$1$2').replace(/[\s().-]/g, '');
    return /^(?:(?:0|(?:\+|00)?212)?[567]\d{8}|(?:\+|00)(?!212)[1-9]\d{6,14})$/.test(n);
  }
  function emailOk(v) { var e = String(v || '').trim(); return !e || /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e); }
  function validate() {
    var e = {};
    if (!state.firstName.trim()) e.firstName = t('required');
    if (!state.business.trim()) e.business = t('required');
    if (!state.family) e.family = t('pickFamily');
    if (!state.phone.trim()) e.phone = t('required'); else if (!phoneOk(state.phone)) e.phone = t('phoneBad');
    if (!emailOk(state.email)) e.email = t('emailBad');
    return e;
  }
  function slotText() {
    var d = state.day ? S().days[state.day] : '';
    var p = state.part ? S().parts[state.part] : '';
    if (!d && !p) return t('slotAny');
    /* Seule l'initiale passe en minuscule : « diese Woche » garde la majuscule
       que l'allemand doit à ses noms, le reste se lit comme avant. */
    return [d, p].filter(Boolean).map(function (x) { return x.charAt(0).toLowerCase() + x.slice(1); }).join(', ');
  }
  function tradeText() { return tradeLabel(state.trade) || (state.family ? S().families[state.family] : ''); }

  /* The same request, written for WhatsApp: the fallback when the server
     cannot take it, and the follow-up once it has. */
  function waText(ref) {
    var W = S().wa, lines = [W.hello, ''], sep = lang() === 'fr' ? ' : ' : ': ';
    var row = function (l, v) { if (v) lines.push(l + sep + v); };
    row(W.ref, ref);
    row(W.name, state.firstName.trim());
    row(W.biz, state.business.trim());
    row(W.trade, tradeText());
    row(W.when, slotText());
    row(W.phone, state.phone.trim());
    row(W.email, state.email.trim());
    row(W.note, payload().note);
    return lines.join('\n');
  }
  function waUrl() { return 'https://wa.me/' + WA; }

  function payload() {
    return {
      firstName: state.firstName.trim(), business: state.business.trim(),
      trade: state.trade || state.family, phone: state.phone.trim(), email: state.email.trim(),
      day: state.day || '', part: state.part || '', note: (state.subject ? '[Kiwi ' + state.subject + '] ' : '') + state.note.trim(),
      lang: lang(), page: String(location.pathname || '').slice(0, 200), website: state.website,
      submission: state.submission || '',
    };
  }

  /* ───────────── markup ───────────── */
  function icon(name) { return '<i class="kdf-ic" aria-hidden="true" style="--kdf-icon:url(/assets/icons/material/' + name + '.svg)"></i>'; }
  function errorFor(key) { return errors[key] ? '<p class="kdf-err" id="kdf-err-' + key + '">' + esc(errors[key]) + '</p>' : ''; }
  function textField(key, label, opts) {
    opts = opts || {};
    var attrs = ' id="kdf-' + key + '" name="' + key + '" data-field="' + key + '" value="' + esc(state[key]) + '"'
      + ' placeholder="' + esc(opts.ph || '') + '"' + (opts.type ? ' type="' + opts.type + '"' : ' type="text"')
      + (opts.auto ? ' autocomplete="' + opts.auto + '"' : '') + (opts.mode ? ' inputmode="' + opts.mode + '"' : '')
      + (opts.dir ? ' dir="' + opts.dir + '"' : '') + (opts.max ? ' maxlength="' + opts.max + '"' : '')
      + (errors[key] ? ' aria-invalid="true" aria-describedby="kdf-err-' + key + '"' : '') + (opts.required ? ' required' : '');
    return '<div class="kdf-field' + (opts.wide ? ' wide' : '') + '"><label for="kdf-' + key + '">' + esc(label)
      + (opts.optional ? ' <span class="kdf-opt">' + esc(t('optional')) + '</span>' : '') + '</label><input' + attrs + '>' + errorFor(key) + '</div>';
  }
  function selectField(key, label, options, required) {
    var error = key === 'trade' ? 'family' : key;
    return '<div class="kdf-field"><label for="kdf-' + key + '">' + esc(label) + '</label>'
      + '<select id="kdf-' + key + '" data-field="' + key + '"' + (required ? ' required' : '')
      + (errors[error] ? ' aria-invalid="true" aria-describedby="kdf-err-' + error + '"' : '')
      + '><option value="">' + esc(required ? t('pickFamily') : t('slotAny')) + '</option>' + options + '</select>' + errorFor(error) + '</div>';
  }
  function tradeChips() {
    var list = trades();
    return FAMILIES.map(function (f) {
      var family = esc(S().families[f.id]);
      if (!list.length) return '<option value="' + f.id + '"' + (f.id === state.family ? ' selected' : '') + '>' + family + '</option>';
      var items = list.filter(function (x) { return x.base === f.id; }).map(function (x) {
        return '<option value="' + esc(x.id) + '" data-trade="' + esc(x.id) + '" data-base="' + f.id + '"' + (x.id === state.trade ? ' selected' : '') + '>' + esc(tradeLabel(x.id)) + '</option>';
      }).join('');
      return items ? '<optgroup label="' + family + '">' + items + '</optgroup>' : '';
    }).join('');
  }
  function chooseTrade(value) {
    var match = trades().find(function (x) { return x.id === value; });
    state.trade = match ? value : '';
    state.family = match ? match.base : FAMILIES.some(function (f) { return f.id === value; }) ? value : '';
  }
  function casablanca(now) {
    // Match the server's _zone-law.js rule even on a device with old time zone data.
    var zone = now >= Date.UTC(2026,8,20,1) ? 'UTC' : 'Africa/Casablanca';
    var parts = Object.fromEntries(new Intl.DateTimeFormat('en-GB',{timeZone:zone,hourCycle:'h23',hour:'2-digit',year:'numeric',month:'2-digit',day:'2-digit'})
      .formatToParts(new Date(now)).map(function (p) {return [p.type,p.value];}));
    var date = new Date(Date.UTC(+parts.year,+parts.month-1,+parts.day));
    var iso = function (offset) {return new Date(+date+offset*86400000).toISOString().slice(0,10);};
    return {today:iso(0),tomorrow:iso(1),week:iso((7-date.getUTCDay())%7),hour:+parts.hour};
  }
  function refreshDates() {
    var now = casablanca(Date.now());
    if (state.date && state.date !== now[state.day]) {
      state.day = state.date === now.today ? 'today' : '';
      if (!state.day) state.part = state.date = '';
    }
    if (state.day === 'today' && now.hour >= ({morning:12, afternoon:18, evening:24})[state.part]) state.part='';
  }
  function slotOptions(key, values, labels) {
    var now = casablanca(Date.now());
    return values.filter(function(v){return state.day !== 'today' || !({morning:12,afternoon:18})[v] || now.hour < ({morning:12,afternoon:18})[v];}).map(function (v) {
      return '<option value="' + v + '"' + (v === state[key] ? ' selected' : '') + '>' + esc(labels[v]) + (key === 'day' ? ' · ' + now[v] : '') + '</option>';
    }).join('');
  }
  function formHtml() {
    return '<form class="kdf-form" novalidate>'
      + '<div class="kdf-grid">'
      + textField('firstName', t('firstName'), { ph: t('firstNamePh'), auto: 'given-name', max: 60, required: true })
      + '<div>' + textField('phone', t('phone'), { ph: t('phonePh'), type: 'tel', auto: 'tel', mode: 'tel', dir: 'ltr', max: 64, required: true })
      + '<a href="/privacy#demo" class="kdf-hint"><bdi dir="ltr">06… / +212…</bdi> · ' + esc(t('data')) + ' (FR)</a></div>'
      + textField('business', t('business'), { ph: t('businessPh'), auto: 'organization', max: 80, required: true })
      + selectField('trade', t('family'), tradeChips(), true) + '</div>'
      + '<div class="kdf-trap" aria-hidden="true"><label>Website<input tabindex="-1" autocomplete="off" data-field="website" value=""></label></div>'
      + (state.subject ? '<button type="button" class="kdf-secondary" data-remove-subject>Kiwi ' + esc(state.subject) + ' · ' + esc(t('remove')) + '</button>' : '')
      + '<div class="kdf-actions"><button type="submit" class="kdf-primary" data-submit' + (phase === 'sending' ? ' disabled aria-busy="true"' : '') + '>'
      + esc(phase === 'sending' ? t('sending') : state.subject ? t('quote') : t('submit')) + '</button></div>'
      + '<details class="kdf-extra"' + (errors.email || state.email || state.day || state.part || state.note ? ' open' : '') + '><summary>' + esc(t('extra')) + '</summary>'
      + '<div class="kdf-grid">' + selectField('day', t('when'), slotOptions('day', DAYS, S().days))
      + selectField('part', t('part'), slotOptions('part', PARTS, S().parts))
      + '<p class="kdf-hint wide">' + esc(t('whenNote')) + '</p>'
      + textField('email', t('email'), { ph: t('emailPh'), type: 'email', auto: 'email', mode: 'email', dir: 'ltr', max: 160, optional: true, wide:true })
      + '<button class="kdf-clear wide" type="button" data-migration>' + esc(t('migration')) + '</button>'
      + '<div class="kdf-field wide"><label for="kdf-note">' + esc(t('note')) + ' <span class="kdf-opt">' + esc(t('optional')) + '</span></label>'
      + '<textarea id="kdf-note" data-field="note" rows="2" maxlength="460" placeholder="' + esc(t('notePh')) + '">' + esc(state.note) + '</textarea></div></div></details>'
      + '<label class="kdf-hint"><input type="checkbox" data-field="sessionOnly"' + (state.sessionOnly ? ' checked' : '') + '> ' + esc(t('sessionOnly')) + '</label>'
      + '<p class="kdf-hint">' + esc(t('storage')) + ' <button type="button" class="kdf-clear" data-discard>' + esc(t('discard')) + '</button></p>'
      + '<p class="kdf-privacy">' + esc(t('privacy')) + '</p>'
      + '<a class="kdf-wa" data-wa-aside href="' + waUrl() + '" target="_blank" rel="noopener">' + icon('chat') + '<span>' + esc(t('waAside')) + '</span></a>'
      + '</form>';
  }
  function doneHtml() {
    var steps = state.subject ? '' : (S().doneSteps || []).map(function (s, i) { return '<li><b>' + (i + 1) + '</b><span>' + esc(s) + '</span></li>'; }).join('');
    return '<div class="kdf-state" data-state="done">' + icon('check_circle')
      + '<h2 tabindex="-1" data-title id="kdf-title">' + esc(t('doneTitle', { name: state.firstName.trim() })) + '</h2>'
      + '<p class="kdf-lead">' + esc(state.subject ? 'Kiwi ' + state.subject + ' · ' + t('quoteDone') : t('doneLead', { slot: slotText(), phone: state.phone.trim(), biz: state.business.trim() })) + '</p>'
      + (reference ? '<p class="kdf-ref"><span>' + esc(t('doneRef')) + '</span><b dir="ltr">' + esc(reference) + '</b></p>' : '')
      + '<ol class="kdf-steps">' + steps + '</ol>'
      + '<div class="kdf-actions"><button type="button" class="kdf-primary" data-close>' + esc(t('doneClose')) + '</button>'
      + '<a class="kdf-secondary" data-wa-done href="' + waUrl() + '" target="_blank" rel="noopener">' + icon('chat') + '<span>' + esc(t('doneWa')) + '</span></a></div></div>';
  }
  function failHtml() {
    return '<div class="kdf-state" data-state="failed">' + icon('chat')
      + '<h2 tabindex="-1" data-title id="kdf-title">' + esc(t(uncertain ? 'failUncertainTitle' : 'failTitle')) + '</h2>'
      + '<p class="kdf-lead"' + (uncertain ? ' data-uncertain' : '') + '>' + esc(t(uncertain ? 'failUncertainLead' : 'failLead')) + '</p>'
      + (kept ? '<p class="kdf-lead" data-kept>' + esc(t('failKept')) + '</p>' : '<p class="kdf-lead kdf-warn" role="alert" data-not-kept>' + esc(t('failNotKept')) + '</p>')
      + '<p class="kdf-hint">' + esc(t('privacy')) + '</p>'
      + '<div class="kdf-actions"><a class="kdf-primary" data-wa-fail href="' + waUrl() + '" target="_blank" rel="noopener">' + icon('chat') + '<span>' + esc(t('failWa')) + '</span></a>'
      + '<button type="button" class="kdf-secondary" data-copy-request>' + esc(t('failCopy')) + '</button>'
      + '<textarea hidden readonly data-manual aria-label="' + esc(t('failCopy')) + '"></textarea>'
      + '<button type="button" class="kdf-secondary" data-edit>' + esc(t('edit')) + '</button>'
      + '<button type="button" class="kdf-clear" data-discard>' + esc(t('discard')) + '</button>'
      + '<button type="button" class="kdf-secondary" data-retry>' + esc(t('failRetry')) + '</button></div></div>';
  }
  function bodyHtml() {
    if (draft) return '<h2 id="kdf-title" tabindex="-1" data-title>' + esc(t('resume')) + '</h2><div class="kdf-actions"><button type="button" class="kdf-primary" data-resume>' + esc(t('resume')) + '</button><button type="button" class="kdf-secondary" data-discard>' + esc(t('discard')) + '</button></div>';
    if (phase === 'done') return doneHtml();
    if (phase === 'failed') return failHtml();
    return '<p class="kdf-eyebrow">' + esc(state.subject ? 'Kiwi ' + state.subject : t('eyebrow')) + '</p><h2 tabindex="-1" data-title id="kdf-title">' + esc(t(state.subject ? 'quote' : 'title')) + '</h2>'
      + '<p class="kdf-lead">' + esc(t(state.subject ? 'privacy' : 'lead')) + '</p>' + formHtml();
  }

  /* ───────────── sheet ───────────── */
  var el = null, ui = null, lastFocus = null;
  function build() {
    injectCss();
    el = document.createElement('div');
    el.className = 'kdf-back';
    el.setAttribute('dir', lang() === 'ar' ? 'rtl' : 'ltr');
    el.innerHTML = '<div class="kdf" role="dialog" aria-modal="true" aria-labelledby="kdf-title">'
      + '<button type="button" class="kdf-close" data-close aria-label="' + esc(t('close')) + '">' + icon('close') + '</button>'
      + '<div class="kdf-scroll" data-body></div></div>';
    ui = el.querySelector('.kdf');
    el.addEventListener('click', onClick);
    el.addEventListener('input', onInput);
    el.addEventListener('change', onInput);
    el.addEventListener('submit', onSubmit);
    el.addEventListener('keydown', onKey);
    document.body.appendChild(el);
  }
  function render(focus) {
    if (!el) return;
    var body = el.querySelector('[data-body]');
    body.innerHTML = bodyHtml();
    if (focus === 'title') { var h = body.querySelector('[data-title]'); if (h) h.focus({ preventScroll: true }); body.scrollTop = 0; }
    else if (focus === 'error') focusFirstError();
  }
  function focusFirstError() {
    var first = el.querySelector('[aria-invalid="true"]');
    if (!first) return;
    var target = first.matches('input, select, textarea') ? first : first.querySelector('button');
    if (target) { target.focus(); try { target.scrollIntoView({ block: 'center' }); } catch (_) {} }
  }
  function open(subject) {
    if (el || phase === 'sending') return;
    state.subject = ['Ultra','Ultimate','Commerce'].includes(subject) ? subject : '';
    if (!state.manualTrade && document.body.dataset && document.body.dataset.trade) chooseTrade(document.body.dataset.trade);
    lastFocus = document.activeElement;
    if (phase !== 'form') { phase = 'form'; reference = ''; }
    errors = {};
    build();
    document.documentElement.classList.add('kdf-lock');
    render();
    requestAnimationFrame(function () {
      if (!el) return;
      el.classList.add('in');
      var first = el.querySelector('[data-title]');
      if (first) first.focus({ preventScroll: true });
    });
  }
  function close() {
    if (!el) return;
    var node = el;
    el = null; ui = null;
    node.classList.remove('in');
    document.documentElement.classList.remove('kdf-lock');
    if (phase === 'done') { state = blank(); forget(); phase = 'form'; reference = ''; }
    if (phase !== 'sending' && !draft && (state.firstName || state.business || state.phone || state.note || state.email)) {
      draft = state;
      state = blank();
    }
    /* Arrived through ?demo=1: closing drops it, so a reload does not reopen. */
    try {
      if (/[?&]demo=1(?:&|$)/.test(location.search) && history.replaceState) {
        var q = location.search.replace(/([?&])demo=1(&|$)/, function (_, a, b) { return b ? a : ''; }).replace(/^&/, '?');
        history.replaceState(history.state, '', location.pathname + (q === '?' ? '' : q) + location.hash);
      }
    } catch (_) {}
    setTimeout(function () { node.remove(); }, 220);
    try { if (lastFocus && lastFocus.focus) lastFocus.focus(); } catch (_) {}
  }

  var fetchDeadline = function (url, options, readBody, controller) {
    controller = controller || (typeof AbortController === 'function' ? new AbortController() : null);
    var timer;
    var request = new Promise(function (resolve, reject) {
      try { resolve(fetch(url, Object.assign({}, options, controller ? {signal: controller.signal} : {}))); }
      catch (error) { reject(error); }
    }).then(function (response) {
      if (readBody === false || !response || typeof response.json !== 'function') return response;
      return response.json().then(function (data) {
        response.json = function () { return Promise.resolve(data); }; return response;
      }, function (error) {
        response.json = function () { return Promise.reject(error); }; return response;
      });
    });
    var deadline = new Promise(function (_, reject) {
      timer = setTimeout(function () {
        var error = new Error('request-timeout'); error.code = 'timeout';
        reject(error);
        if (controller) controller.abort();
      }, 12000);
    });
    return Promise.race([request, deadline]).finally(function () { clearTimeout(timer); });
  };

  function failed(noAnswer) {
    phase = 'failed';
    uncertain = noAnswer;
    kept = keepPending();
    render('title');
  }
  function send() {
    phase = 'sending';
    submissionId();
    save();
    render();
    return fetchDeadline(API, {
      method: 'POST', credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(payload()),
    }).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (j) { return { status: r.status, ok: r.ok, body: j }; });
    }).then(function (res) {
      if (res.ok && res.body && res.body.ok) {
        reference = String(res.body.reference || '');
        phase = 'done';
        forget();
        render('title');
        return;
      }
      if (res.status === 409) { state.submission = ''; failed(true); return; }
      if (res.status === 400 && res.body && res.body.field) {
        phase = 'form';
        errors = {};
        errors[res.body.field === 'trade' ? 'family' : res.body.field] = res.body.field === 'phone' ? t('phoneBad') : (res.body.field === 'email' ? t('emailBad') : t('required'));
        render('error');
        return;
      }
      /* Our server's own refusal is certain; a 5xx with no word from it (a proxy page,
         a cut response) may hide a request that was stored. */
      failed(res.status >= 500 && !(res.body && res.body.error));
    }, function () {
      /* No answer at all (network, deadline): the request may have arrived. */
      failed(true);
    });
  }

  function onSubmit(e) {
    e.preventDefault();
    if (phase === 'sending') return;
    refreshDates();
    errors = validate();
    if (Object.keys(errors).length) { render('error'); return; }
    send();
  }
  function onClick(e) {
    if (e.target === el) { close(); return; }
    var b = e.target.closest('button, a');
    if (!b || !el.contains(b)) return;
    if (b.hasAttribute('data-close')) { close(); return; }
    if (b.hasAttribute('data-resume')) { resume(); return; }
    if (b.hasAttribute('data-discard') && phase !== 'sending') { discard(); return; }
    if (b.hasAttribute('data-retry')) { send(); return; }
    if (b.hasAttribute('data-edit')) { phase = 'form'; render('title'); return; }
    if (b.hasAttribute('data-copy-request')) {
      var text = waText(''), mark = function () { b.textContent = t('failCopied'); };
      var manual = function () {
        var box = el && el.querySelector('[data-manual]');
        if (box) { box.hidden=false; box.value=text; box.focus(); box.select(); }
      };
      try { navigator.clipboard.writeText(text).then(mark, manual); } catch (_) { manual(); }
      return;
    }
    if (b.hasAttribute('data-migration')) {
      var note = el.querySelector('#kdf-note');
      if (!note.value.includes(t('migration')) && note.value.length + t('migration').length + 1 <= note.maxLength) {
        note.value = (t('migration') + ' ' + note.value).trim().slice(0, note.maxLength);
        note.dispatchEvent(new Event('input',{bubbles:true}));
      }
      note.focus();
      return;
    }
    if (b.hasAttribute('data-remove-subject')) { state.subject = ''; save(); render('title'); }
  }
  function onInput(e) {
    var f = e.target && e.target.dataset && e.target.dataset.field;
    if (!f || phase === 'sending') return;
    if (f === 'sessionOnly') {
      state.sessionOnly = e.target.checked;
      if (state.sessionOnly) { try { localStorage.removeItem(PENDING); } catch (_) {} }
      save(); return;
    }
    if (f === 'trade') { chooseTrade(e.target.value); state.manualTrade = true; f = 'family'; }
    else state[f] = e.target.value;
    if (f === 'day') {
      state.date = casablanca(Date.now())[state.day] || '';
      refreshDates();
      var choices = el.querySelector('#kdf-part');
      var at = casablanca(Date.now()).hour;
      choices.replaceChildren(new Option(t('slotAny'), ''));
      PARTS.forEach(function (part) {
        if (state.day !== 'today' || !({morning:12,afternoon:18})[part] || at < ({morning:12,afternoon:18})[part]) {
          choices.add(new Option(S().parts[part], part, false, state.part === part));
        }
      });
    }
    if (f !== 'website') save();
    if (errors[f]) {
      delete errors[f];
      e.target.removeAttribute('aria-invalid');
      var msg = el.querySelector('#kdf-err-' + f);
      if (msg) msg.remove();
    }
  }
  function onKey(e) {
    if (e.key === 'Escape') { e.preventDefault(); close(); return; }
    if (e.key !== 'Tab' || !ui) return;
    var f = Array.prototype.filter.call(ui.querySelectorAll('button, a[href], input, select, textarea, summary'), function (x) {
      return !x.disabled && x.tabIndex !== -1 && x.offsetParent !== null;
    });
    if (!f.length) return;
    var first = f[0], last = f[f.length - 1];
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  }

  /* ───────────── the landing's demo buttons open the sheet ───────────── */
  var DEMO = /d[ée]mo|عرض|demostración/i;
  document.addEventListener('click', function (e) {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    var a = e.target.closest && e.target.closest('a[href^="https://wa.me/' + WA + '"], a[data-kiwi-demo]');
    if (!a || (el && el.contains(a))) return;
    var href = a.getAttribute('href') || '';
    if (!a.hasAttribute('data-kiwi-demo')) {
      if (href.indexOf('?') >= 0 && !/^(?:de|it|es|nl)$/.test(lang())) return;
      if (!DEMO.test(a.textContent || '')) return;
    }
    e.preventDefault();
    open(a.getAttribute('data-subject') || String(a.getAttribute('data-note') || '').match(/Ultimate|Ultra|Commerce/)?.[0]);
  }, true);
  /* A link to /?demo=1 (the guides use it) opens the sheet on arrival. */
  try {
    if (/[?&]demo=1(?:&|$)/.test(location.search)) {
      var go = function () { open(); };
      if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', go); else setTimeout(go, 0);
    }
  } catch (_) {}

  function injectCss() {
    if (document.getElementById('kdf-css') || document.querySelector('link[href*="landing-demo-funnel.css"]')) return;
    var l = document.createElement('link');
    l.id = 'kdf-css'; l.rel = 'stylesheet';
    l.href = /landing-demo-funnel\.js/.test(SELF) ? SELF.replace('landing-demo-funnel.js', 'landing-demo-funnel.css') : '/assets/landing-demo-funnel.css';
    document.head.appendChild(l);
  }

  window.KiwiDemoFunnel = {
    open: open, close: close, STR: STR,
    _resume: resume, _discard: discard, _clock: casablanca,
    _state: function () { return state; }, _phase: function () { return phase; },
    _waText: waText, _keepPending: keepPending, _send: send, _payload: payload, _validate: validate, _tradeChips: tradeChips,
  };
})();
