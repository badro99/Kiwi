/* Kiwi · l'installation, ses données (assets/setup/studio-data.js)
 * Ce que l'installation demande selon le métier, les postes de l'équipe et leur
 * rôle, les textes FR/EN/AR. Aucune logique d'écran ici : assets/setup/studio.js
 * lit ce fichier. Les métiers et leurs familles viennent de assets/trades.js.
 *
 * Un poste a un intitulé FRANÇAIS (c'est lui qui part dans la fiche Équipe et que
 * permissions-catalog.js › presetForRole lit pour choisir les droits : « Caissier »
 * ouvre la caisse, « Magasinier » le stock, « Gérant » la gestion) et un rôle
 * (manager ou staff) qui décide de ce que la personne voit. */
(function () {
  'use strict';

  var L = function (fr, en, ar) { return { fr: fr, en: en, ar: ar }; };

  /* ── Postes, par famille de métier ─────────────────────────────────── */
  var JOBS = {
    food: [
      { id: 'Gérant', role: 'manager', label: L('Gérant', 'Manager', 'مسيّر') },
      { id: 'Chef de salle', role: 'manager', label: L('Chef de salle', 'Floor manager', 'رئيس القاعة') },
      { id: 'Serveur', role: 'staff', label: L('Serveur', 'Waiter', 'نادل') },
      { id: 'Caissier', role: 'staff', label: L('Caissier', 'Cashier', 'أمين الصندوق') },
      { id: 'Barista', role: 'staff', label: L('Barista', 'Barista', 'باريستا') },
      { id: 'Cuisinier', role: 'staff', label: L('Cuisinier', 'Cook', 'طباخ') },
      { id: 'Livreur', role: 'staff', label: L('Livreur', 'Delivery rider', 'موصّل') },
    ],
    retail: [
      { id: 'Gérant', role: 'manager', label: L('Gérant', 'Manager', 'مسيّر') },
      { id: 'Responsable de boutique', role: 'manager', label: L('Responsable de boutique', 'Store lead', 'مسؤول المتجر') },
      { id: 'Vendeur', role: 'staff', label: L('Vendeur', 'Sales assistant', 'بائع') },
      { id: 'Caissier', role: 'staff', label: L('Caissier', 'Cashier', 'أمين الصندوق') },
      { id: 'Magasinier', role: 'staff', label: L('Magasinier', 'Stock keeper', 'أمين المخزن') },
    ],
    care: [
      { id: 'Gérant', role: 'manager', label: L('Gérant', 'Manager', 'مسيّر') },
      { id: 'Praticien', role: 'staff', label: L('Praticien', 'Practitioner', 'ممارس') },
      { id: 'Coiffeur', role: 'staff', label: L('Coiffeur', 'Hairdresser', 'حلاق') },
      { id: 'Réceptionniste', role: 'staff', label: L('Réceptionniste', 'Receptionist', 'موظف الاستقبال') },
      { id: 'Caissier', role: 'staff', label: L('Caissier', 'Cashier', 'أمين الصندوق') },
    ],
    stay: [
      { id: 'Directeur', role: 'manager', label: L('Directeur', 'General manager', 'مدير') },
      { id: 'Réceptionniste', role: 'staff', label: L('Réceptionniste', 'Receptionist', 'موظف الاستقبال') },
      { id: 'Gouvernante', role: 'staff', label: L('Gouvernante', 'Housekeeper', 'مسؤولة التنظيف') },
      { id: 'Serveur', role: 'staff', label: L('Serveur', 'Waiter', 'نادل') },
      { id: 'Caissier', role: 'staff', label: L('Caissier', 'Cashier', 'أمين الصندوق') },
    ],
  };
  /* Ce que voit chaque rôle, dit simplement sous la ligne. */
  var ROLE_SEES = {
    owner: L('Tout : ventes, réglages, équipe, rapports.', 'Everything: sales, settings, team, reports.', 'كل شيء: المبيعات والإعدادات والفريق والتقارير.'),
    manager: L('La caisse, le stock, l’équipe et les rapports du jour.', 'The till, stock, team and the day’s reports.', 'الصندوق والمخزون والفريق وتقارير اليوم.'),
    staff: L('La caisse seulement, avec son propre code.', 'The till only, with their own code.', 'الصندوق فقط، برمزه الخاص.'),
  };

  /* ── Questions « comment vous travaillez », par famille ───────────── */
  /* kind: count (compteur), pick (un choix), multi (plusieurs). `key` est le
     nom du champ rangé dans le profil du commerce (profile.setup). */
  var ASK = {
    food: [
      { key: 'tables', kind: 'count', min: 0, max: 200, def: 10, icon: 'table_restaurant', label: L('Tables en salle', 'Tables', 'الطاولات'), hint: L('Gardé avec votre commerce, pour dessiner le plan de salle.', 'Kept with your business, to draw the floor plan.', 'يُحفظ مع محلّكم لرسم مخطط القاعة.') },
      { key: 'service', kind: 'multi', icon: 'room_service', label: L('Vous servez', 'You serve', 'تقدّمون'), options: [['place', L('Sur place', 'Dine-in', 'في المحل')], ['emporter', L('À emporter', 'Takeaway', 'سفري')], ['livraison', L('En livraison', 'Delivery', 'توصيل')]], def: ['place'] },
      { key: 'kitchen', kind: 'pick', icon: 'soup_kitchen', label: L('Écran en cuisine', 'Kitchen screen', 'شاشة المطبخ'), options: [['oui', L('Oui', 'Yes', 'نعم')], ['ticket', L('Bons imprimés', 'Printed tickets', 'وصولات مطبوعة')], ['non', L('Pas besoin', 'Not needed', 'لا حاجة')]], def: 'ticket' },
      { key: 'menuSize', kind: 'pick', icon: 'menu_book', label: L('Votre carte compte', 'Your menu has', 'قائمتكم فيها'), options: [['s', L('Moins de 30 plats', 'Under 30 items', 'أقل من 30 طبقاً')], ['m', L('30 à 100', '30 to 100', 'من 30 إلى 100')], ['l', L('Plus de 100', 'Over 100', 'أكثر من 100')]], def: 's' },
    ],
    retail: [
      { key: 'catalog', kind: 'pick', icon: 'category', label: L('Votre catalogue compte', 'Your catalogue has', 'كتالوجكم فيه'), options: [['s', L('Moins de 100 articles', 'Under 100 items', 'أقل من 100 صنف')], ['m', L('100 à 1 000', '100 to 1,000', 'من 100 إلى 1000')], ['l', L('Plus de 1 000', 'Over 1,000', 'أكثر من 1000')]], def: 's' },
      { key: 'variants', kind: 'pick', icon: 'layers', label: L('Tailles et couleurs', 'Sizes and colours', 'المقاسات والألوان'), options: [['oui', L('Oui', 'Yes', 'نعم')], ['non', L('Non', 'No', 'لا')]], def: 'non' },
      { key: 'barcodes', kind: 'pick', icon: 'barcode_scanner', label: L('Codes-barres', 'Barcodes', 'الباركود'), options: [['oui', L('Mes articles en ont', 'My items have them', 'أصنافي فيها')], ['etiquettes', L('J’ai besoin d’étiquettes', 'I need labels', 'أحتاج ملصقات')], ['non', L('Pas de codes', 'No barcodes', 'بدون باركود')]], def: 'oui' },
      { key: 'credit', kind: 'pick', icon: 'receipt_long', label: L('Vente à crédit (carnet)', 'Sales on credit (book)', 'البيع بالكريدي (الكناش)'), options: [['oui', L('Oui', 'Yes', 'نعم')], ['non', L('Non', 'No', 'لا')]], def: 'non' },
    ],
    care: [
      { key: 'stations', kind: 'count', min: 1, max: 60, def: 3, icon: 'content_cut', label: L('Postes ou cabines', 'Chairs or rooms', 'الكراسي أو الغرف'), hint: L('Pour l’agenda des rendez-vous.', 'For the booking calendar.', 'لأجندة المواعيد.') },
      { key: 'booking', kind: 'pick', icon: 'calendar_month', label: L('Rendez-vous', 'Appointments', 'المواعيد'), options: [['oui', L('Sur rendez-vous', 'By appointment', 'بموعد')], ['mixte', L('Les deux', 'Both', 'الاثنان')], ['non', L('Sans rendez-vous', 'Walk-ins', 'بدون موعد')]], def: 'mixte' },
      { key: 'products', kind: 'pick', icon: 'shopping_bag', label: L('Vous vendez aussi des produits', 'You also sell products', 'تبيعون منتجات أيضاً'), options: [['oui', L('Oui', 'Yes', 'نعم')], ['non', L('Non', 'No', 'لا')]], def: 'non' },
    ],
    stay: [
      { key: 'rooms', kind: 'count', min: 1, max: 400, def: 12, icon: 'bed', label: L('Chambres', 'Rooms', 'الغرف'), hint: L('Gardé avec votre commerce, pour le planning des chambres.', 'Kept with your business, for the room board.', 'يُحفظ مع محلّكم للوحة الغرف.') },
      { key: 'restaurant', kind: 'pick', icon: 'restaurant', label: L('Restaurant sur place', 'Restaurant on site', 'مطعم في المكان'), options: [['oui', L('Oui', 'Yes', 'نعم')], ['non', L('Non', 'No', 'لا')]], def: 'non' },
      { key: 'channels', kind: 'pick', icon: 'language', label: L('Réservations en ligne', 'Online bookings', 'الحجوزات عبر الإنترنت'), options: [['oui', L('Oui, sur des plateformes', 'Yes, on platforms', 'نعم، عبر المنصات')], ['non', L('Non', 'No', 'لا')]], def: 'oui' },
    ],
  };
  var ASK_ALL = [
    { key: 'tills', kind: 'count', min: 1, max: 30, def: 1, icon: 'point_of_sale', label: L('Caisses', 'Tills', 'الصناديق'), hint: L('Combien de postes encaissent en même temps.', 'How many stations take payment at once.', 'كم نقطة تحصّل في نفس الوقت.') },
    { key: 'devices', kind: 'multi', icon: 'tablet_mac', label: L('Vous encaisserez sur', 'You will sell on', 'ستبيعون على'), options: [['ipad', L('iPad', 'iPad', 'iPad')], ['android', L('Tablette Android', 'Android tablet', 'لوحة Android')], ['pc', L('Ordinateur', 'Computer', 'حاسوب')], ['phone', L('Téléphone', 'Phone', 'هاتف')]], def: [] },
  ];

  /* ── Avant Kiwi ──────────────────────────────────────────────────── */
  var BEFORE = [
    ['none', 'auto_awesome', L('Rien, je démarre', 'Nothing, I’m starting out', 'لا شيء، أبدأ الآن')],
    ['cahier', 'edit', L('Un cahier', 'A notebook', 'كناش')],
    ['excel', 'description', L('Un fichier Excel', 'An Excel file', 'ملف Excel')],
    ['caisse', 'point_of_sale', L('Une autre caisse', 'Another till system', 'صندوق آخر')],
  ];
  var HEARD = [
    ['instagram', L('Instagram', 'Instagram', 'إنستغرام')], ['tiktok', L('TikTok', 'TikTok', 'تيك توك')], ['facebook', L('Facebook', 'Facebook', 'فيسبوك')],
    ['google', L('Google', 'Google', 'غوغل')], ['bouche', L('Bouche-à-oreille', 'Word of mouth', 'من شخص أعرفه')], ['commercial', L('Un conseiller Kiwi', 'A Kiwi advisor', 'مستشار Kiwi')], ['autre', L('Autre', 'Other', 'آخر')],
  ];
  var GOALS = [
    ['sales', 'trending_up', L('Vendre plus', 'Sell more', 'بيع أكثر')],
    ['time', 'schedule', L('Gagner du temps', 'Save time', 'ربح الوقت')],
    ['theft', 'shield', L('Réduire les pertes', 'Cut losses', 'تقليل الخسائر')],
    ['margins', 'bar_chart', L('Comprendre mes marges', 'Understand my margins', 'فهم هوامشي')],
    ['stock', 'inventory_2', L('Tenir mon stock', 'Keep stock right', 'ضبط المخزون')],
    ['loyalty', 'favorite', L('Fidéliser mes clients', 'Keep customers coming back', 'كسب ولاء الزبائن')],
    ['remote', 'phonelink', L('Suivre à distance', 'Follow from anywhere', 'المتابعة عن بعد')],
    ['multi', 'location_city', L('Gérer plusieurs points', 'Run several locations', 'إدارة عدة نقاط')],
  ];

  /* ── Textes ───────────────────────────────────────────────────────── */
  var T = {
    fr: {
      brand: 'Kiwi',
      dImport1: '1 article prêt à importer', dImportN: '{n} articles prêts à importer', dHistory1: '1 fichier de ventes à vérifier', dHistoryN: '{n} fichiers de ventes à vérifier', item1: '1 article', itemsN: '{n} articles', 
      doneTitleBiz: '{name}, {biz} est prêt.', doneTitleBizAnon: '{biz} est prêt.',
      close: 'Fermer',
      venueN: '{n} établissement', venuesN: '{n} établissements', 
      yourBiz: 'Votre commerce', showCode: 'Voir ce code', hideCode: 'Masquer ce code', statPeople: 'dans Équipe', statCodes: 'codes actifs', statCodesOff: 'codes à renvoyer', statTables: 'tables au plan',
      almostTitle: '{name}, presque prêt.', almostTitleAnon: 'Presque prêt.', almostSub: 'Une chose reste à faire, elle est marquée ci-dessous.', seeTeam: 'Voir mon équipe',
      toReview: '{n} ligne incomplète, à revoir pendant l’import', toReviewP: '{n} lignes incomplètes, à revoir pendant l’import', allComplete: 'Toutes les lignes sont complètes',
      dCodesFail: '{n} code pas encore actif : le serveur l’a refusé', dCodesFailP: '{n} codes pas encore actifs : le serveur les a refusés', dCodesLocal: '{n} code créé, il s’active à la première connexion de la caisse', dCodesLocalP: '{n} codes créés, ils s’activent à la première connexion de la caisse', retryCodes: 'Renvoyer les codes', changeTrade: 'Changer d’activité', tools: '{n} outil', toolsP: '{n} outils',
      steps: ['Commerce', 'Fonctionnement', 'Équipe', 'Vos données', 'Priorités', 'Récapitulatif'],
      stepOf: 'Étape {n} sur {m}', next: 'Continuer', back: 'Retour', skip: 'Passer cette étape', later: 'Plus tard',
      hello: 'Bienvenue {name}.', helloAnon: 'Bienvenue chez Kiwi.',
      s1: 'On installe {biz}.', s1Anon: 'On installe votre commerce.', s1Sub: 'Deux minutes. Chaque réponse change ce que vous trouverez en entrant : écrans, équipe, rapports.',
      firstName: 'Votre prénom', bizName: 'Nom du commerce', trade: 'Activité', city: 'Ville', places: 'Établissements', placesHint: 'Chaque établissement a sa caisse, son stock et son équipe.',
      s2: 'Comment travaille {biz} ?', s2Sub: 'Kiwi règle ses écrans sur vos réponses. Tout reste modifiable dans les Réglages.',
      s3: 'Votre équipe.', s3Sub: 'Chaque personne aura son code à 4 chiffres pour ouvrir la caisse, et ne verra que ce qui la concerne. Elles apparaîtront dans Équipe dès la création.',
      you: 'Vous', name: 'Prénom et nom', job: 'Poste', code: 'Code', newCode: 'Générer un code', showCodes: 'Afficher tous les codes', hideCodes: 'Masquer tous les codes',
      addMember: 'Ajouter une personne', remove: 'Retirer', members: '{n} personne', membersP: '{n} personnes', ownerTitle: 'Propriétaire',
      codeHint: 'Notez les codes et donnez-les à chacun : Kiwi ne les réaffiche plus après la création.',
      s4: 'Vous aviez déjà une caisse ?', s4Sub: 'Apportez vos articles et vos ventes passées : vos rapports commencent avec votre vrai historique.',
      before: 'Avant Kiwi, vous utilisiez', whichTill: 'Laquelle ?', whichTillPh: 'Nom de votre ancienne caisse',
      dropCatalog: 'Articles et prix', dropCatalogMenu: 'Votre carte', dropCatalogSub: 'Export Excel ou CSV de votre ancienne caisse, ou votre propre fichier.',
      dropHistory: 'Ventes passées', dropHistorySub: 'Excel ou CSV : tickets, ventes par article ou par jour, services. Plusieurs fichiers possibles, une ligne d’en-tête suffit.',
      choose: 'Choisir un fichier', chooseMany: 'Choisir des fichiers', replace: 'Remplacer', drop: 'ou déposez-le ici',
      rows: '{n} lignes lues', reading: 'Lecture…', unreadable: 'Ce fichier n’a pas pu être lu.', excelLater: 'Fichier Excel, lu à l’étape de vérification.',
      reviewNote: 'Rien n’est enregistré avant votre vérification : après la création, chaque fichier s’ouvre dans l’import Kiwi pour que vous validiez ligne par ligne.',
      help: 'L’équipe Kiwi m’aide à importer, gratuitement', helpSub: 'Un conseiller Kiwi vous écrit sur WhatsApp, au numéro de l’inscription.',
      s5: 'Qu’est-ce qui compte pour vous ?', s5Sub: 'Votre tableau de bord met ces sujets en avant.',
      dailyGoal: 'Objectif de ventes par jour', dailyGoalPh: 'Ex. 5 000', heard: 'Vous avez connu Kiwi par',
      s6: '{name}, tout est prêt.', s6Anon: 'Tout est prêt.', s6Sub: 'Voici ce que Kiwi va créer. Vous pourrez tout ajuster ensuite.',
      create: 'Créer mon espace', creating: 'Création en cours…',
      rBiz: 'Commerce', rWork: 'Fonctionnement', rTeam: 'Équipe', rData: 'Données', rGoals: 'Priorités', none: 'Rien pour l’instant',
      progress: ['Création de l’établissement', 'Ajout de l’équipe dans Équipe', 'Enregistrement des codes de caisse', 'Réglage des écrans pour votre métier', 'Préparation de vos données'],
      doneTitle: '{name}, votre espace est prêt.', doneTitleAnon: 'Votre espace est prêt.', doneSub: 'Voici ce qui a été fait.', previewBadge: 'Essai', previewBadgeMore: 'rien n’est enregistré', previewDone: 'Mode essai : rien n’a été enregistré. Sur un vrai compte, tout ceci serait déjà en place.', previewAgain: 'Recommencer', previewLeave: 'Quitter l’essai', pvVenue: '{biz} serait créé', pvWork: 'Écrans prévus pour {trade}', pvPeople: 'dans l’équipe', pvCodes: 'codes choisis',
      dVenue: '{biz} est créé', dTeamFail: 'Équipe à compléter : la liste n’a pas pu être remplie sur cet appareil.',
      dWork: 'Écrans réglés pour {trade}', dImport: 'Vos fichiers attendent votre vérification', dHelp: 'Un conseiller vous contacte pour l’import',
      importNow: 'Vérifier et importer', importCatalog: 'Importer les articles', importHistory: 'Importer les ventes', imported: 'Importé',
      enter: 'Entrer dans mon espace', failed: 'La création n’a pas abouti.', retry: 'Réessayer',
      edit: 'Modifier', goalBad: 'Saisissez un montant positif, deux décimales au plus.',
      saved: 'Enregistré', codeRequired: 'Choisissez votre code à 4 chiffres, il est obligatoire.', codeFour: 'Chaque code fait 4 chiffres.', codeSame: 'Deux personnes ont le même code.', codeReserved: 'Le code {c} est réservé, choisissez-en un autre.', needName: 'Indiquez votre prénom.', needBiz: 'Donnez un nom à votre commerce.', needTrade: 'Choisissez votre activité.', needMemberName: 'Donnez un prénom à chaque personne ajoutée, ou retirez la ligne.',
    },
    en: {
      brand: 'Kiwi',
      dImport1: '1 item ready to import', dImportN: '{n} items ready to import', dHistory1: '1 sales file to review', dHistoryN: '{n} sales files to review', item1: '1 item', itemsN: '{n} items', 
      doneTitleBiz: '{name}, {biz} is ready.', doneTitleBizAnon: '{biz} is ready.',
      close: 'Close',
      venueN: '{n} location', venuesN: '{n} locations', 
      yourBiz: 'Your business', showCode: 'Show this code', hideCode: 'Hide this code', statPeople: 'in Team', statCodes: 'active codes', statCodesOff: 'codes to resend', statTables: 'tables on the plan',
      almostTitle: '{name}, almost ready.', almostTitleAnon: 'Almost ready.', almostSub: 'One thing is left to do, it is marked below.', seeTeam: 'See my team',
      toReview: '{n} incomplete row, to review during the import', toReviewP: '{n} incomplete rows, to review during the import', allComplete: 'Every row is complete',
      dCodesFail: '{n} code not active yet: the server refused it', dCodesFailP: '{n} codes not active yet: the server refused them', dCodesLocal: '{n} code created, it turns on when the till first connects', dCodesLocalP: '{n} codes created, they turn on when the till first connects', retryCodes: 'Send the codes again', changeTrade: 'Change trade', tools: '{n} tool', toolsP: '{n} tools',
      steps: ['Business', 'How you work', 'Team', 'Your data', 'Priorities', 'Summary'],
      stepOf: 'Step {n} of {m}', next: 'Continue', back: 'Back', skip: 'Skip this step', later: 'Later',
      hello: 'Welcome {name}.', helloAnon: 'Welcome to Kiwi.',
      s1: 'Setting up {biz}.', s1Anon: 'Setting up your business.', s1Sub: 'Two minutes. Every answer changes what you find inside: screens, team, reports.',
      firstName: 'Your first name', bizName: 'Business name', trade: 'Trade', city: 'City', places: 'Locations', placesHint: 'Each location has its own till, stock and team.',
      s2: 'How does {biz} work?', s2Sub: 'Kiwi tunes its screens to your answers. Everything stays editable in Settings.',
      s3: 'Your team.', s3Sub: 'Each person gets a 4-digit code to open the till, and only sees what concerns them. They appear in Team as soon as you create your space.',
      you: 'You', name: 'Full name', job: 'Role', code: 'Code', newCode: 'Generate a code', showCodes: 'Show all codes', hideCodes: 'Hide all codes',
      addMember: 'Add a person', remove: 'Remove', members: '{n} person', membersP: '{n} people', ownerTitle: 'Owner',
      codeHint: 'Write the codes down and hand them out: Kiwi does not show them again after creation.',
      s4: 'Did you use a till before?', s4Sub: 'Bring your items and past sales: your reports start with your real history.',
      before: 'Before Kiwi, you used', whichTill: 'Which one?', whichTillPh: 'Name of your previous till',
      dropCatalog: 'Items and prices', dropCatalogMenu: 'Your menu', dropCatalogSub: 'An Excel or CSV export from your old till, or your own file.',
      dropHistory: 'Past sales', dropHistorySub: 'Excel or CSV: receipts, sales by item or by day, shifts. Several files are fine, one header row is enough.',
      choose: 'Choose a file', chooseMany: 'Choose files', replace: 'Replace', drop: 'or drop it here',
      rows: '{n} rows read', reading: 'Reading…', unreadable: 'This file could not be read.', excelLater: 'Excel file, read at the review step.',
      reviewNote: 'Nothing is saved before you check it: after creation, each file opens in the Kiwi import so you approve it line by line.',
      help: 'The Kiwi team helps me import, free of charge', helpSub: 'A Kiwi advisor messages you on WhatsApp, on your signup number.',
      s5: 'What matters most to you?', s5Sub: 'Your dashboard puts these first.',
      dailyGoal: 'Daily sales target', dailyGoalPh: 'e.g. 5,000', heard: 'You heard about Kiwi through',
      s6: '{name}, you’re all set.', s6Anon: 'You’re all set.', s6Sub: 'Here is what Kiwi will create. You can adjust everything later.',
      create: 'Create my space', creating: 'Creating…',
      rBiz: 'Business', rWork: 'How you work', rTeam: 'Team', rData: 'Data', rGoals: 'Priorities', none: 'Nothing yet',
      progress: ['Creating the business', 'Adding the team to Team', 'Saving till codes', 'Tuning screens to your trade', 'Getting your data ready'],
      doneTitle: '{name}, your space is ready.', doneTitleAnon: 'Your space is ready.', doneSub: 'Here is what was done.', previewBadge: 'Trial', previewBadgeMore: 'nothing is saved', previewDone: 'Trial mode: nothing was saved. On a real account, all of this would already be set up.', previewAgain: 'Start over', previewLeave: 'Leave the trial', pvVenue: '{biz} would be created', pvWork: 'Screens planned for {trade}', pvPeople: 'in the team', pvCodes: 'codes chosen',
      dVenue: '{biz} is created', dTeamFail: 'Team to finish: the list could not be filled on this device.',
      dWork: 'Screens tuned for {trade}', dImport: 'Your files are waiting for your review', dHelp: 'An advisor will contact you about the import',
      importNow: 'Review and import', importCatalog: 'Import items', importHistory: 'Import sales', imported: 'Imported',
      enter: 'Enter my space', failed: 'Creation did not go through.', retry: 'Try again',
      edit: 'Edit', goalBad: 'Enter a positive amount with at most two decimals.',
      saved: 'Saved', codeRequired: 'Choose your 4-digit code, it is required.', codeFour: 'Each code is 4 digits.', codeSame: 'Two people share the same code.', codeReserved: 'Code {c} is reserved, pick another.', needName: 'Enter your first name.', needBiz: 'Give your business a name.', needTrade: 'Choose your trade.', needMemberName: 'Give each added person a name, or remove the row.',
    },
    ar: {
      brand: 'Kiwi',
      dImport1: 'صنف واحد جاهز للاستيراد', dImportN: '{n} أصناف جاهزة للاستيراد', dHistory1: 'ملف مبيعات واحد للمراجعة', dHistoryN: '{n} ملفات مبيعات للمراجعة', item1: 'صنف واحد', itemsN: '{n} أصناف', 
      doneTitleBiz: '{name}، {biz} جاهز.', doneTitleBizAnon: '{biz} جاهز.',
      close: 'إغلاق',
      venueN: 'فرع واحد', venuesN: '{n} فروع', 
      yourBiz: 'نشاطك', showCode: 'إظهار هذا الرمز', hideCode: 'إخفاء هذا الرمز', statPeople: 'في الفريق', statCodes: 'رموز مفعّلة', statCodesOff: 'رموز لإعادة الإرسال', statTables: 'طاولات في المخطط',
      almostTitle: '{name}، كل شيء تقريباً جاهز.', almostTitleAnon: 'كل شيء تقريباً جاهز.', almostSub: 'بقي أمر واحد، تجده مُعلَّماً في الأسفل.', seeTeam: 'عرض فريقي',
      toReview: 'سطر {n} غير مكتمل، يُراجع أثناء الاستيراد', toReviewP: '{n} أسطر غير مكتملة، تُراجع أثناء الاستيراد', allComplete: 'كل الأسطر مكتملة',
      dCodesFail: '{n} رمز غير مفعّل بعد: رفضه الخادم', dCodesFailP: '{n} رموز غير مفعّلة بعد: رفضها الخادم', dCodesLocal: '{n} رمز جاهز، يتفعّل عند أول اتصال للصندوق', dCodesLocalP: '{n} رموز جاهزة، تتفعّل عند أول اتصال للصندوق', retryCodes: 'إعادة إرسال الرموز', changeTrade: 'تغيير النشاط', tools: '{n} أداة', toolsP: '{n} أدوات',
      steps: ['النشاط', 'طريقة العمل', 'الفريق', 'بياناتك', 'الأولويات', 'الملخص'],
      stepOf: 'الخطوة {n} من {m}', next: 'متابعة', back: 'رجوع', skip: 'تخطّي هذه الخطوة', later: 'لاحقاً',
      hello: 'مرحباً {name}.', helloAnon: 'مرحباً بك في Kiwi.',
      s1: 'نجهّز {biz}.', s1Anon: 'نجهّز نشاطك.', s1Sub: 'دقيقتان. كل جواب يغيّر ما ستجده عند الدخول: الشاشات والفريق والتقارير.',
      firstName: 'اسمك الشخصي', bizName: 'اسم النشاط', trade: 'النشاط', city: 'المدينة', places: 'نقاط البيع', placesHint: 'لكل نقطة بيع صندوقها ومخزونها وفريقها.',
      s2: 'كيف يعمل {biz}؟', s2Sub: 'يضبط Kiwi شاشاته حسب أجوبتك. ويبقى كل شيء قابلاً للتعديل في الإعدادات.',
      s3: 'فريقك.', s3Sub: 'لكل شخص رمز من 4 أرقام لفتح الصندوق، ولا يرى إلا ما يخصه. يظهرون في الفريق بمجرد الإنشاء.',
      you: 'أنت', name: 'الاسم الكامل', job: 'المنصب', code: 'الرمز', newCode: 'إنشاء رمز', showCodes: 'إظهار كل الرموز', hideCodes: 'إخفاء كل الرموز',
      addMember: 'إضافة شخص', remove: 'حذف', members: '{n} شخص', membersP: '{n} أشخاص', ownerTitle: 'المالك',
      codeHint: 'دوّن الرموز وسلّمها لكل واحد: لن يعرضها Kiwi مرة أخرى بعد الإنشاء.',
      s4: 'هل كان عندك صندوق من قبل؟', s4Sub: 'أحضر أصنافك ومبيعاتك السابقة: تبدأ تقاريرك بتاريخك الحقيقي.',
      before: 'قبل Kiwi، كنت تستعمل', whichTill: 'أيّ صندوق؟', whichTillPh: 'اسم صندوقك السابق',
      dropCatalog: 'الأصناف والأثمنة', dropCatalogMenu: 'قائمتك', dropCatalogSub: 'ملف Excel أو CSV من صندوقك القديم، أو ملفك الخاص.',
      dropHistory: 'المبيعات السابقة', dropHistorySub: 'Excel أو CSV: التذاكر، المبيعات حسب الصنف أو حسب اليوم، الورديات. يمكن عدة ملفات، ويكفي سطر عناوين واحد.',
      choose: 'اختيار ملف', chooseMany: 'اختيار ملفات', replace: 'استبدال', drop: 'أو أفلته هنا',
      rows: 'تمت قراءة {n} سطر', reading: 'جارٍ القراءة…', unreadable: 'تعذّرت قراءة هذا الملف.', excelLater: 'ملف Excel، يُقرأ في خطوة المراجعة.',
      reviewNote: 'لا يُحفظ شيء قبل مراجعتك: بعد الإنشاء، يُفتح كل ملف في استيراد Kiwi لتوافق عليه سطراً بسطر.',
      help: 'فريق Kiwi يساعدني في الاستيراد مجاناً', helpSub: 'يراسلك مستشار من Kiwi على واتساب، على رقم التسجيل.',
      s5: 'ما الأهم بالنسبة لك؟', s5Sub: 'تضع لوحة التحكم هذه المواضيع في المقدمة.',
      dailyGoal: 'هدف المبيعات اليومي', dailyGoalPh: 'مثال: 5000', heard: 'تعرّفت على Kiwi عبر',
      s6: '{name}، كل شيء جاهز.', s6Anon: 'كل شيء جاهز.', s6Sub: 'هذا ما سينشئه Kiwi. يمكنك تعديل كل شيء لاحقاً.',
      create: 'إنشاء مساحتي', creating: 'جارٍ الإنشاء…',
      rBiz: 'النشاط', rWork: 'طريقة العمل', rTeam: 'الفريق', rData: 'البيانات', rGoals: 'الأولويات', none: 'لا شيء الآن',
      progress: ['إنشاء النشاط', 'إضافة الفريق', 'حفظ رموز الصندوق', 'ضبط الشاشات حسب نشاطك', 'تجهيز بياناتك'],
      doneTitle: '{name}، مساحتك جاهزة.', doneTitleAnon: 'مساحتك جاهزة.', doneSub: 'هذا ما تم.', previewBadge: 'تجربة', previewBadgeMore: 'لا يُحفظ شيء', previewDone: 'وضع التجربة: لم يُحفظ أي شيء. في حساب حقيقي، سيكون كل هذا جاهزاً.', previewAgain: 'إعادة من البداية', previewLeave: 'الخروج من التجربة', pvVenue: 'سيتم إنشاء {biz}', pvWork: 'الشاشات المقترحة لـ{trade}', pvPeople: 'في الفريق', pvCodes: 'رموز مختارة',
      dVenue: 'تم إنشاء {biz}', dTeamFail: 'الفريق غير مكتمل: تعذّر ملء القائمة على هذا الجهاز.',
      dWork: 'الشاشات مضبوطة لـ{trade}', dImport: 'ملفاتك تنتظر مراجعتك', dHelp: 'سيتصل بك مستشار بخصوص الاستيراد',
      importNow: 'مراجعة واستيراد', importCatalog: 'استيراد الأصناف', importHistory: 'استيراد المبيعات', imported: 'تم الاستيراد',
      enter: 'الدخول إلى مساحتي', failed: 'لم يكتمل الإنشاء.', retry: 'إعادة المحاولة',
      edit: 'تعديل', goalBad: 'أدخل مبلغاً موجباً بعشريتين على الأكثر.',
      saved: 'محفوظ', codeRequired: 'اختر رمزك من 4 أرقام، فهو إلزامي.', codeFour: 'كل رمز من 4 أرقام.', codeSame: 'شخصان لهما نفس الرمز.', codeReserved: 'الرمز {c} محجوز، اختر غيره.', needName: 'أدخل اسمك.', needBiz: 'أدخل اسم نشاطك.', needTrade: 'اختر نشاطك.', needMemberName: 'أعطِ اسماً لكل شخص مضاف، أو احذف السطر.',
    },
  };

  var RESERVED = ['0000', '0505', '1111', '0909', '0001'];
  /* Un code facile à dire, difficile à deviner : ni réservé, ni pris, ni 1234,
     ni quatre fois le même chiffre. */
  function makeCode(taken) {
    var used = {};
    (taken || []).forEach(function (c) { used[c] = 1; });
    for (var i = 0; i < 400; i++) {
      var n = 1000;
      try { var a = new Uint32Array(1); window.crypto.getRandomValues(a); n = 1000 + (a[0] % 9000); } catch (_) { n = 1000 + Math.floor(Math.random() * 9000); }
      var c = String(n);
      if (used[c] || RESERVED.indexOf(c) >= 0) continue;
      if (/^(\d)\1{3}$/.test(c) || '0123456789'.indexOf(c) >= 0 || '9876543210'.indexOf(c) >= 0) continue;
      return c;
    }
    return '';
  }

  window.KiwiSetupStudioData = {
    JOBS: JOBS, ROLE_SEES: ROLE_SEES, ASK: ASK, ASK_ALL: ASK_ALL, BEFORE: BEFORE, HEARD: HEARD, GOALS: GOALS, T: T,
    RESERVED: RESERVED, makeCode: makeCode,
  };
})();
