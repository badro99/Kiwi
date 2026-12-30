/* Kiwi Serveur · l'app serveur en anglais et en arabe.
 *
 * Le français est la clé : kiwi-serveur.html écrit son interface en français
 * et employeeTranslation() remplace chaque texte, info-bulle et libellé
 * d'accessibilité par sa traduction (un dictionnaire de phrases entières,
 * puis des motifs pour les phrases qui portent un nom de table ou un nombre).
 *
 * Ce fichier tient les deux listes. Elles vivaient dans la page, qui dépasse
 * douze mille lignes (tools/file-size-baseline.json) ; une phrase de plus à
 * traduire ne doit pas la faire grossir. Chargé SANS defer, avant le script
 * de la page qui les lit au démarrage. S'il manque, l'app reste en français :
 * jamais une page cassée.
 *
 * Toute nouvelle clé va dans `en` ET dans `ar` :
 * tools/serveur-lang-coverage-test.mjs le vérifie, avec chaque texte du
 * balisage de la page. */
(function () {
  'use strict';
    /* GENERATED SHARED KiwiOrderWords BEGIN */
    /* Copy of functions/api/_rules-order-words.js made by tools/build-shared-rules.mjs. Edit the source, then run the tool. */
    var KiwiOrderWords = (function () {
      // Fixed order wording only. Merchant course and modifier names stay in the catalogue.
      const words = {
        fr: {
          "opt_choose_one": "choisir 1", "opt_choose_many": "plusieurs possibles", "opt_required": "obligatoire",
          "opt_required_missing": "Choisissez une option pour « {name} ».", "opt_unavailable": "Option indisponible", "opt_retirer_prefix": "Sans ",
          "custom_note_optional": "facultatif", "btn_add": "Ajouter", "bill_order_label": "Commande",
          "preparing": "En préparation", "ready": "Prête", "served": "Servie",
          "new": "Nouvelle", "suite": "Suite", "quantity": "×"
        },
        en: {
          "opt_choose_one": "pick 1", "opt_choose_many": "pick any", "opt_required": "required",
          "opt_required_missing": "Choose an option for “{name}”.", "opt_unavailable": "Option unavailable", "opt_retirer_prefix": "No ",
          "custom_note_optional": "optional", "btn_add": "Add", "bill_order_label": "Order",
          "preparing": "Preparing", "ready": "Ready", "served": "Served",
          "new": "New", "suite": "Next course", "quantity": "×"
        },
        ar: {
          "opt_choose_one": "اختار 1", "opt_choose_many": "اختار اللي بغيتي", "opt_required": "ضروري",
          "opt_required_missing": "اختار واحد الاختيار فـ «{name}».", "opt_unavailable": "خيار غير متوفر", "opt_retirer_prefix": "بلا ",
          "custom_note_optional": "اختياري", "btn_add": "زيد", "bill_order_label": "الطلب",
          "preparing": "قيد التحضير", "ready": "جاهزة", "served": "تم تقديمها",
          "new": "جديدة", "suite": "التالي", "quantity": "×"
        },
      };
      // Preserve the waiter sheet's shipped labels; guest spelling remains the default.
      const waiterWords = { fr: { opt_required: 'Obligatoire', custom_note_optional: 'Optionnel' },
        en: { opt_required: 'Required', custom_note_optional: 'Optional' }, ar: { opt_required: 'إجباري', custom_note_optional: 'اختياري', btn_add: 'إضافة' } };
      const word = (lang, key, surface) => {
        const locale = words[lang] ? lang : 'en';
        return (surface === 'waiter' ? waiterWords[locale][key] : undefined) ?? words[locale][key] ?? words.fr[key];
      };
      return { words, waiterWords, word };
    })();
    /* GENERATED SHARED KiwiOrderWords END */

  const EMPLOYEE_TRANSLATIONS = {
    en: {
      'Téléphone complet': 'Full phone number',
      'Saisissez le numéro de téléphone complet.': 'Enter the full phone number.',
      'Carnet indisponible.': 'Customer book unavailable.',
      "Annulation déjà en attente de la cuisine": "Cancellation already waiting for the kitchen",
      "Annulation en cours · attendez la réponse du serveur": "Cancelling · waiting for the server",
      "Article non vendable individuellement": "This item cannot be sold on its own",
      "Choisissez les options obligatoires": "Choose the required options",
      "Choix dupliqués pour toutes les portions": "Choices copied to every portion",
      "Commande en attente envoyée · cuisine": "Held order sent · kitchen",
      "Commande envoyée en cuisine": "Order sent to the kitchen",
      "Commande introuvable": "Order not found",
      "Complétez tous les choix obligatoires": "Complete every required choice",
      "Copié": "Copied",
      "Envoyé · SMS / WhatsApp": "Sent · SMS / WhatsApp",
      "Plat déjà en cuisine · parlez au chef ou annulez": "Dish already in the kitchen · talk to the chef or cancel",
      "Pointage non synchronisé · vérifiez la connexion": "Clock-in not synced · check the connection",
      "Pointage enregistré sur ce téléphone · envoi dès le retour du réseau": "Saved on this phone · it will be sent when the connection is back",
      "Pointage du téléphone envoyé": "Clock entry from this phone sent",
      "Pointage du téléphone refusé · voyez avec votre responsable": "Clock entry from this phone refused · check with your manager",
      "Pointage refusé · voyez avec votre responsable": "Clock entry refused · check with your manager",
      "Commandes non envoyées en cuisine, laissées sur cette tablette · voyez avec le responsable": "Orders not sent to the kitchen were left on this tablet · check with your manager",
      "Reprenez le service pour prendre une commande": "Resume your shift to take an order",
      "Pointez votre arrivée pour prendre une commande ou un paiement": "Clock in to take an order or a payment",
      "Saisissez le code de la caisse pour pointer le départ": "Enter the till code to clock out",
      "Session de service expirée · reconnectez-vous": "Service session expired · sign in again",
      "Session fermée": "Signed out",
      "Partage annulé": "Split cancelled",
      "Ticket en impression…": "Printing receipt…",
      "Pas vous ? Changer d'employé": "Not you? Switch employee",
      "Cet établissement est suspendu": "This establishment is suspended",
      "Service momentanément indisponible": "Service temporarily unavailable",
      "Code de pointage incorrect ou expiré": "Clock-in code is incorrect or expired",
      "Trop d'essais · réessayez plus tard": "Too many attempts · try again later",
      "Email ou code personnel incorrect": "Incorrect email or personal code",
      "Email ou code personnel incorrect.": "Incorrect email or personal code.",
      "Entrez votre email et votre code à 4 chiffres.": "Enter your email and your 4-digit code.",
      "Trop d’essais. Réessayez dans quelques minutes.": "Too many attempts. Try again in a few minutes.",
      "Cet établissement est suspendu.": "This establishment is suspended.",
      "Cet email existe dans plusieurs établissements. Contactez votre responsable.": "This email exists in several establishments. Contact your manager.",
      "Service momentanément indisponible. Réessayez.": "Service temporarily unavailable. Try again.",
      "Connexion indisponible. Vérifiez le réseau et réessayez.": "Connection unavailable. Check the network and try again.",
      "Session expirée · reconnectez-vous": "Session expired · sign in again",
      "Pointage non enregistré · réessayez": "Clock-in not recorded · try again",
      "Connexion indisponible · vérifiez le réseau": "Connection unavailable · check the network",
      "Opération impossible · réessayez": "Could not complete · try again",
      "Code saisi · il sera vérifié au pointage": "Code entered · it is checked when you clock",
      "Équipe": "Team",
      "Bonjour": "Hello",
      "Entrez votre code": "Enter your code",
      "Votre compte est créé par votre responsable dans Équipe": "Your manager creates your account in Team",
      "Connexion équipe": "Team sign in",
      "Email professionnel": "Work email",
      "Code personnel": "Personal code",
      "Se connecter": "Sign in",
      "Saisissez le code affiché dans la caisse": "Enter the code displayed on the till",
      "Saisissez le code de la caisse pour ouvrir le service": "Enter the till code to start your shift",
      "Saisissez le code de la caisse pour terminer le service": "Enter the till code to end your shift",
      "Pointer l'arrivée": "Clock in",
      "Pointer l’arrivée": "Clock in",
      "Pointer le départ": "Clock out",
      "Consulter sans pointer": "View without clocking in",
      "Consulter l'application sans pointer": "View without clocking in",
      "Apparence": "Appearance",
      "Jour": "Light",
      "Nuit": "Dark",
      "Système": "System",
      "Apparence de l'application": "App appearance",
      "Apparence : jour": "Appearance: light",
      "Apparence : nuit": "Appearance: dark",
      "Apparence : suivre le système": "Appearance: system",
      "Connexion PIN": "Code sign in",
      "Clavier numérique": "Number pad",
      "Effacer": "Delete",
      "Code de pointage à six chiffres": "Six-digit clock-in code",
      "Application équipe": "Team app",
      "Rafraîchir": "Refresh",
      'Notifications': 'Notifications',
      'Tables': 'Tables',
      "Rafraîchir l'application": 'Refresh app',
      'Votre service en direct': 'Your shift live',
      "Vous n'êtes pas en service": 'You are not on shift',
      'Consultation seulement · pointez votre arrivée pour commencer.': 'View only · clock in to start.',
      'Pointer mon arrivée': 'Clock in',
      'Se déconnecter': 'Log out',
      'Début de service': 'Shift started',
      'Durée actuelle': 'Current duration',
      'Tables actives': 'Active tables',
      'Tables réglées': 'Paid tables',
      'Cette semaine': 'This week',
      'Voir le mois': 'View month',
      'Prochain service': 'Next shift',
      'Heures travaillées': 'Hours worked',
      'Historique': 'History',
      "Aujourd'hui": 'Today',
      'Ce mois': 'This month',
      'Grade': 'Rank',
      'Aucun grade': 'No rank yet',
      'XP totale': 'Total XP',
      'Records personnels': 'Personal records',
      'Vos records apparaîtront après votre première table réglée.': 'Your records will appear after your first paid table.',
      'À établir': 'Pending',
      'Meilleur soir': 'Best evening',
      'Tables en série': 'Tables in a row',
      'Vitesse moyenne': 'Average speed',
      '+ Nouveau record': '+ New record',
      'Défi du soir': "Tonight's challenge",
      'Pause gérée depuis la caisse': 'Break managed from the register',
      'En pause · gérée depuis la caisse': 'On break · managed from the register',
      'Pointer le départ': 'Clock out',
      "Langue de l'application": 'App language',
      'Mes tables': 'My tables',
      'Toutes les tables': 'All tables',
      'Afficher toutes les tables': 'Show all tables',
      'Vos tables ce matin': 'Your tables this morning',
      'Vos tables ce midi': 'Your tables at lunch',
      'Vos tables cet après-midi': 'Your tables this afternoon',
      'Vos tables ce soir': 'Your tables tonight',
      'Vos tables cette nuit': 'Your tables tonight',
      'Disponible': 'Available',
      'Libre': 'Available',
      'À commander': 'To order',
      'En cours': 'In progress',
      'Addition demandée': 'Bill requested',
      'Paiement…': 'Payment…',
      'Réglée': 'Paid',
      'Menu': 'Menu',
      'Profil': 'Profile',
      'Planning du mois': 'Monthly schedule',
      'Vos services planifiés par votre responsable.': 'Your shifts scheduled by your manager.',
      'Mois précédent': 'Previous month',
      'Mois suivant': 'Next month',
      'Fermer': 'Close',
      'Historique des heures': 'Hours history',
      'Heures issues de vos pointages Kiwi, conservées séparément et partagées avec le tableau de bord.': 'Hours from your Kiwi time clock, saved separately and shared with the dashboard.',
      'Total du mois': 'Monthly total',
      'Aucune heure enregistrée pour ce mois.': 'No hours recorded this month.',
      'Aucune notification': 'No notifications',
      'Tables installées, commandes OrderPro, plats prêts et additions apparaîtront ici.': 'Seated tables, OrderPro orders, ready dishes and bills will appear here.',
      'Ajouter articles': 'Add items',
      'Prendre la commande': 'Take order',
      'Addition': 'Bill',
      'Encaisser': 'Take payment',
      'Annuler': 'Cancel',
      'Ouvrir': 'Open',
      'Combien de couverts?': 'How many guests?',
      'Client & fidélité': 'Customer & loyalty',
      'Client de passage': 'Walk-in customer',
      'Payer par carte': 'Pay by card',
      'Payer en espèces': 'Pay cash',
      "Partager l'addition": 'Split bill',
      'Confirmer': 'Confirm',
      'Rendu': 'Change',
      'Rendu au client': 'Change due',
      'Espèces confirmées': 'Cash confirmed',
      'Montant reçu': 'Amount received',
      'Encaissez sur le terminal carte, puis confirmez': 'Take the card payment on the terminal, then confirm',
      'Paiement reçu': 'Payment received',
      'Paiement carte confirmé': 'Card payment confirmed',
      'Nom ou téléphone': 'Name or phone',
      'Retour': 'Back',
      'Repos': 'Off',
      'Toutes': 'All',
      'Occupées': 'Occupied',
      'Libres': 'Available',
      'Filtrer les tables': 'Filter tables',
      'Aucune table ici': 'No tables here',
      'Modifiez le filtre pour retrouver vos tables.': 'Change the filter to find your tables.',
      'En service': 'On shift',
      'Hors service': 'Off shift'
      ,'Mon planning':'My schedule'
      ,'Disponibilités & congés':'Availability & leave'
      ,'Envoyez une demande au responsable sans message séparé.':'Send a request to your manager without a separate message.'
      ,'Mes disponibilités':'My availability'
      ,'Demander un congé':'Request leave'
      ,'Aucune demande envoyée.':'No request sent.'
      ,'Indiquer mes disponibilités':'Set my availability'
      ,'Date de début':'Start date'
      ,'Date de fin':'End date'
      ,'Jours concernés':'Days concerned'
      ,'Je suis disponible ces jours':'I am available on these days'
      ,'À partir de':'From'
      ,'Jusqu’à':'Until'
      ,'Note au responsable (facultatif)':'Note to manager (optional)'
      ,'Envoyer la demande':'Send request'
      ,'En attente':'Pending'
      ,'Approuvée':'Approved'
      ,'Refusée':'Rejected'
      ,'Annulée':'Cancelled'
      ,'Hors ligne · pas encore synchronisé':'Offline · not synced yet'
      ,'Chargement de la carte…':'Loading the menu…'
      ,"Impossible de charger la carte. Elle s'affichera au retour du réseau.":'Could not load the menu. It will appear when the network is back.'
      ,'Synchronisation des tables…':'Syncing tables…'
      ,"Serveur injoignable · l'état des tables n'est peut-être pas à jour":'Server unreachable · table status may be out of date'
      ,'Chargement des tables…':'Loading tables…'
      ,'Le plan de salle arrive du serveur.':'The floor plan is coming from the server.'
      ,'Serveur injoignable':'Server unreachable'
      ,"Les tables s'afficheront au retour du réseau.":'Tables will appear when the network is back.'
      ,'Aucune table dans le plan de salle':'No tables in the floor plan'
      ,'Le responsable compose le plan de salle depuis le tableau de bord.':'A manager sets up the floor plan from the dashboard.'
      ,'Envoi en cours…':'Sending…'
      ,"Pas de réseau. Le paiement n'est pas enregistré, réessayez au retour du réseau.":'No network. The payment is not recorded, try again when the network is back.'
      ,"Pas de réseau. L'addition n'est pas transmise, réessayez au retour du réseau.":'No network. The bill request was not sent, try again when the network is back.'
      ,"Nouvelle table":"New table"
      ,"Libérer la table":"Free the table"
      ,"Nouvelle commande":"New order"
      ,"Aucun article, appuyez sur":"No items yet, tap"
      ,"pour ouvrir le menu.":"to open the menu."
      ,"Fermer la table":"Close the table"
      ,"Annuler toute la table":"Cancel the whole table"
      ,"Changer table":"Move table"
      ,"Changer la table":"Move table"
      ,"Fusionner":"Merge"
      ,"Tout":"All"
      ,"Voir la commande":"View order"
      ,"Installer l’app":"Install the app"
      ,"Détail de la table":"Table details"
      ,"Déplacement":"Move"
      ,"Choisissez la nouvelle table libre pour ces convives :":"Choose a free table for these guests:"
      ,"Déplacer":"Move"
      ,"Rattacher cette table et son addition à :":"Attach this table and its bill to:"
      ,"Grand groupe":"Large group"
      ,"Cuisine & Pertes":"Kitchen & waste"
      ,"Ce plat a déjà été transmis en cuisine. Motif de l'annulation :":"This dish has already gone to the kitchen. Reason for cancelling:"
      ,"Changement client":"Customer changed their mind"
      ,"Le client change d'avis · pas de perte":"The customer changed their mind · no waste"
      ,"Erreur de saisie":"Entry mistake"
      ,"Erreur serveur avant cuisson":"Waiter mistake before cooking"
      ,"Perte cuisine":"Kitchen waste"
      ,"Déjà sur le feu / jeté · décompte stock":"Already cooking or thrown away · taken out of stock"
      ,"Retour qualité":"Sent back"
      ,"Plat refusé ou non conforme · perte":"Dish refused or not right · waste"
      ,"Conserver le plat":"Keep the dish"
      ,"Confirmer l'annulation":"Confirm cancellation"
      ,"Attachez un client existant à cette addition.":"Attach an existing customer to this bill."
      ,"Approchez la carte ou le téléphone":"Hold the card or phone close"
      ,"Choisissez un mode de partage.":"Choose how to split."
      ,"Parts égales":"Equal shares"
      ,"Part égale":"Equal share", "Part égale · pourboire inclus":"Equal share · tip included", "Approchez la carte":"Hold the card close", "Retirer":"Remove", "Pour qui?":"Who is this for?"
      ,"Part équilibrée":"Balanced share"
      ,"Assignez à un convive":"Assign to a guest"
      ,"Par article":"By item"
      ,"Nombre de parts":"Number of shares"
      ,"Par convive":"Per guest"
      ,"Combien de convives ?":"How many guests?","Combien de convives ?":"How many guests?","Ouvrir la table":"Open table"
      ,"+ pourboire 10%":"+ 10% tip"
      ,"Pourboire":"Tip"
      ,"Total à diviser":"Total to split"
      ,"Attribuez chaque article entier à un convive avant d’encaisser. Aucun article restant ne sera divisé automatiquement.":"Give each whole item to a guest before taking payment. Nothing left over is split automatically."
      ,"Sélectionnez le convive":"Select the guest"
      ,"Tapez les articles consommés":"Tap the items they had"
      ,"Lancer le partage":"Start the split"
      ,"Encaisser les parts":"Collect the shares"
      ,"Encaisser les articles attribués":"Collect the assigned items"
      ,"Attribution invalide : vérifiez les articles":"Invalid assignment: check the items"
      ,"Non assigné":"Not assigned"
      ,"Annuler le partage":"Cancel the split"
      ,"Tout khlass!":"All settled!"
      ,"L'addition est soldée · choukran":"The bill is settled · thank you"
      ,"Carte du soir":"Tonight's report"
      ,"Fin de service":"End of service"
      ,"Ce soir":"Tonight"
      ,"Partager":"Share"
      ,"Plus tard":"Later"
      ,"bon service":"have a good shift"
      ,"bon service.":"have a good shift."
      ,"Demande de l’eau":"Asking for water"
      ,"Demande du pain":"Asking for bread"
      ,"Demande des serviettes":"Asking for napkins"
      ,"Demande de débarrasser":"Asking to clear the table"
      ,"Appelle un serveur":"Calling a waiter"
      ,"Clients installés · menus à apporter":"Guests seated · bring the menus"
      ,"Table ouverte · commande en cours":"Table open · order in progress"
      ,"Paiement en cours":"Payment in progress"
      ,"Paiement en cours…":"Payment in progress…"
      ,"Addition réglée":"Bill paid"
      ,"Table libérée":"Table freed"
      ,"Vérification des notes indisponible":"Bill check unavailable"
      ,"Vérification indisponible":"Check unavailable"
      ,"La caisse peut encaisser. Le serveur ne peut pas confirmer ici qu’une note rouverte est encore due.":"The till can take payment. This app cannot confirm here that a reopened bill is still due."
      ,"Vérification en cours · encaisser au comptoir":"Checking · take payment at the counter"
      ,"Note rouverte · règlement au comptoir":"Bill reopened · pay at the counter"
      ,"Note rouverte":"Bill reopened"
      ,"Encaisser cette note au comptoir":"Take this bill at the counter"
      ,"prend la commande sur cette table":"is taking the order at this table"
      ,"Arrivée par le menu en ligne · elle n'est pas encore partie en cuisine.":"Came in from the online menu · not sent to the kitchen yet."
      ,"En attente de la cuisine":"Waiting for the kitchen"
      ,"Envoyez d’abord les modifications":"Send the changes first"
      ,"erreur réseau":"network error"
      ,"Aucune table libre disponible actuellement.":"No free table right now."
      ,"commande déjà envoyée en cuisine":"order already sent to the kitchen"
      ,"Aucune autre table active à fusionner.":"No other active table to merge with."
      ,"Sélectionné":"Selected"
      ,"Modifier":"Edit"
      ,"Sélectionnez une table d'abord":"Select a table first"
      ,"Carte approuvée":"Card approved"
      ,"Lancer la commande":"Send the order"
      ,"Ajouter":"Add"
      ,"Table réglée":"Table paid"
      ,"Sélectionnez une table d'abord pour ajouter des articles. Vous pouvez parcourir le menu pour information.":"Select a table first to add items. You can still browse the menu."
      ,"Sous-total":"Subtotal"
      ,"Service (compris)":"Service (included)"
      ,"Total":"Total","Total:":"Total:","Table":"Table"
      ,"Ajouter encore":"Add more"
      ,"Imprimer":"Print"
      ,"inclus":"included"
      ,"Formule":"Set menu"
      ,"Options":"Options"
      ,"autre":"other"
      ,"Option indisponible":"Option unavailable"
      ,"Oui":"Yes"
      ,"Diviser ·":"Split ·"
      ,"Combien de couverts ?":"How many guests?"
      ,"Combien de couverts ?":"How many guests?"
      ,"Même chose pour tous":"Same for everyone"
      ,"Aucun client trouvé.":"No customer found."
      ,"Note cuisine, ex. bien chaud, sans oignon":"Kitchen note, e.g. extra hot, no onion"
      ,"Service momentanément indisponible.":"Service briefly unavailable."
      ,"Tables servies":"Tables served"
      ,"Revenu encaissé":"Revenue collected"
      ,"Ticket moyen":"Average ticket"
      ,"Durée du service":"Shift length"
      ,"Vitesse moyenne / table":"Average time per table"
      ,"Réglé · Carte":"Paid · Card"
      ,"Réglé · Espèces":"Paid · Cash"
      /* Service par plats (serveur-courses.js) */
      ,"Entrées":"Starters","Plats":"Mains","Desserts":"Desserts","Sans service":"No course"
      ,"Entrée":"Starter","Plat":"Main","Dessert":"Dessert","Direct":"Now"
      ,"En attente":"Waiting","À envoyer":"To send","Envoyé":"Sent","Service":"Course"
      ,"Réclamer les entrées":"Call the starters","Réclamer les plats":"Call the mains","Réclamer les desserts":"Call the desserts"
    },
    ar: {
      'Téléphone complet': 'رقم الهاتف الكامل',
      'Saisissez le numéro de téléphone complet.': 'أدخل رقم الهاتف الكامل.',
      'Carnet indisponible.': 'دفتر العملاء غير متاح.',
      "Annulation déjà en attente de la cuisine": "الإلغاء بانتظار المطبخ",
      "Annulation en cours · attendez la réponse du serveur": "جارٍ الإلغاء · بانتظار الخادم",
      "Article non vendable individuellement": "لا يمكن بيع هذا الصنف منفرداً",
      "Choisissez les options obligatoires": "اختر الخيارات الإلزامية",
      "Choix dupliqués pour toutes les portions": "نُسخت الاختيارات لكل الحصص",
      "Commande en attente envoyée · cuisine": "أُرسل الطلب المعلّق · المطبخ",
      "Commande envoyée en cuisine": "أُرسل الطلب إلى المطبخ",
      "Commande introuvable": "الطلب غير موجود",
      "Complétez tous les choix obligatoires": "أكمل كل الاختيارات الإلزامية",
      "Copié": "تم النسخ",
      "Envoyé · SMS / WhatsApp": "أُرسل · SMS / واتساب",
      "Plat déjà en cuisine · parlez au chef ou annulez": "الطبق في المطبخ · كلّم الشيف أو ألغِ",
      "Pointage non synchronisé · vérifiez la connexion": "لم تتم مزامنة التسجيل · تحقّق من الاتصال",
      "Pointage enregistré sur ce téléphone · envoi dès le retour du réseau": "محفوظ على هذا الهاتف · سيُرسل عند عودة الاتصال",
      "Pointage du téléphone envoyé": "تم إرسال التسجيل المحفوظ على الهاتف",
      "Pointage du téléphone refusé · voyez avec votre responsable": "تم رفض التسجيل المحفوظ على الهاتف · راجع مسؤولك",
      "Pointage refusé · voyez avec votre responsable": "تم رفض التسجيل · راجع مسؤولك",
      "Commandes non envoyées en cuisine, laissées sur cette tablette · voyez avec le responsable": "طلبات لم تُرسل إلى المطبخ بقيت على هذا الجهاز · راجع المسؤول",
      "Reprenez le service pour prendre une commande": "استأنف ورديتك لأخذ طلب",
      "Pointez votre arrivée pour prendre une commande ou un paiement": "سجّل حضورك لأخذ طلب أو تسجيل دفعة",
      "Saisissez le code de la caisse pour pointer le départ": "أدخل رمز الصندوق لتسجيل الخروج",
      "Session de service expirée · reconnectez-vous": "انتهت جلسة الخدمة · سجّل الدخول مجدداً",
      "Session fermée": "تم تسجيل الخروج",
      "Partage annulé": "أُلغي التقسيم",
      "Ticket en impression…": "جارٍ طباعة الإيصال…",
      "Pas vous ? Changer d'employé": "لست أنت؟ غيّر الموظف",
      "Cet établissement est suspendu": "هذا الفرع موقوف",
      "Service momentanément indisponible": "الخدمة غير متاحة مؤقتاً",
      "Code de pointage incorrect ou expiré": "رمز بدء الوردية غير صحيح أو منتهي الصلاحية",
      "Trop d'essais · réessayez plus tard": "محاولات كثيرة · أعد المحاولة لاحقاً",
      "Email ou code personnel incorrect": "البريد الإلكتروني أو الرمز الشخصي غير صحيح",
      "Email ou code personnel incorrect.": "البريد الإلكتروني أو الرمز الشخصي غير صحيح.",
      "Entrez votre email et votre code à 4 chiffres.": "أدخل بريدك الإلكتروني ورمزك المكوّن من 4 أرقام.",
      "Trop d’essais. Réessayez dans quelques minutes.": "محاولات كثيرة. أعد المحاولة بعد دقائق.",
      "Cet établissement est suspendu.": "هذا الفرع موقوف.",
      "Cet email existe dans plusieurs établissements. Contactez votre responsable.": "هذا البريد موجود في عدة فروع. تواصل مع مسؤولك.",
      "Service momentanément indisponible. Réessayez.": "الخدمة غير متاحة مؤقتاً. أعد المحاولة.",
      "Connexion indisponible. Vérifiez le réseau et réessayez.": "لا يوجد اتصال. تحقّق من الشبكة وأعد المحاولة.",
      "Session expirée · reconnectez-vous": "انتهت الجلسة · سجّل الدخول من جديد",
      "Pointage non enregistré · réessayez": "لم يُسجَّل الحضور · أعد المحاولة",
      "Connexion indisponible · vérifiez le réseau": "لا يوجد اتصال · تحقّق من الشبكة",
      "Opération impossible · réessayez": "تعذّر إتمام العملية · أعد المحاولة",
      "Code saisi · il sera vérifié au pointage": "تم إدخال الرمز · سيُتحقَّق منه عند التسجيل",
      "Équipe": "الفريق",
      "Bonjour": "مرحباً",
      "Entrez votre code": "أدخل رمزك",
      "Votre compte est créé par votre responsable dans Équipe": "ينشئ مديرك حسابك في قسم الفريق",
      "Connexion équipe": "تسجيل دخول الفريق",
      "Email professionnel": "البريد الإلكتروني للعمل",
      "Code personnel": "الرمز الشخصي",
      "Se connecter": "تسجيل الدخول",
      "Saisissez le code affiché dans la caisse": "أدخل الرمز المعروض على الصندوق",
      "Saisissez le code de la caisse pour ouvrir le service": "أدخل رمز الصندوق لبدء الوردية",
      "Saisissez le code de la caisse pour terminer le service": "أدخل رمز الصندوق لإنهاء الوردية",
      "Pointer l'arrivée": "بدء الوردية",
      "Pointer l’arrivée": "بدء الوردية",
      "Pointer le départ": "إنهاء الوردية",
      "Consulter sans pointer": "عرض دون بدء الوردية",
      "Consulter l'application sans pointer": "عرض دون بدء الوردية",
      "Apparence": "المظهر",
      "Jour": "فاتح",
      "Nuit": "داكن",
      "Système": "النظام",
      "Apparence de l'application": "مظهر التطبيق",
      "Apparence : jour": "المظهر: فاتح",
      "Apparence : nuit": "المظهر: داكن",
      "Apparence : suivre le système": "المظهر: النظام",
      "Connexion PIN": "تسجيل الدخول بالرمز",
      "Clavier numérique": "لوحة الأرقام",
      "Effacer": "مسح",
      "Code de pointage à six chiffres": "رمز بدء الوردية من ستة أرقام",
      "Application équipe": "تطبيق الفريق",
      "Rafraîchir": "تحديث",
      'Notifications': 'الإشعارات',
      'Tables': 'الطاولات',
      "Rafraîchir l'application": 'تحديث التطبيق',
      'Votre service en direct': 'حالة ورديتك مباشرة',
      "Vous n'êtes pas en service": 'لست في وردية عمل الآن',
      'Consultation seulement · pointez votre arrivée pour commencer.': 'العرض فقط · سجّل حضورك للبدء.',
      'Pointer mon arrivée': 'تسجيل الحضور',
      'Se déconnecter': 'تسجيل الخروج من الحساب',
      'Début de service': 'بداية الوردية',
      'Durée actuelle': 'المدة الحالية',
      'Tables actives': 'الطاولات النشطة',
      'Tables réglées': 'الطاولات المسددة',
      'Cette semaine': 'هذا الأسبوع',
      'Voir le mois': 'عرض الشهر',
      'Prochain service': 'الوردية القادمة',
      'Heures travaillées': 'ساعات العمل',
      'Historique': 'السجل',
      "Aujourd'hui": 'اليوم',
      'Ce mois': 'هذا الشهر',
      'Grade': 'المستوى',
      'Aucun grade': 'لا يوجد مستوى بعد',
      'XP totale': 'إجمالي نقاط الخبرة',
      'Records personnels': 'الأرقام القياسية الشخصية',
      'Vos records apparaîtront après votre première table réglée.': 'ستظهر أرقامك القياسية بعد تسديد أول طاولة.',
      'À établir': 'قيد الاحتساب',
      'Meilleur soir': 'أفضل وردية مسائية',
      'Tables en série': 'الطاولات المتتالية',
      'Vitesse moyenne': 'متوسط السرعة',
      '+ Nouveau record': '+ رقم قياسي جديد',
      'Défi du soir': 'تحدي الوردية',
      'Pause gérée depuis la caisse': 'الاستراحة تُدار من نقطة البيع',
      'En pause · gérée depuis la caisse': 'في استراحة · تُدار من نقطة البيع',
      'Pointer le départ': 'تسجيل الانصراف',
      "Langue de l'application": 'لغة التطبيق',
      'Mes tables': 'طاولاتي',
      'Toutes les tables': 'جميع الطاولات',
      'Afficher toutes les tables': 'عرض جميع الطاولات',
      'Vos tables ce matin': 'طاولاتك هذا الصباح',
      'Vos tables ce midi': 'طاولاتك وقت الظهيرة',
      'Vos tables cet après-midi': 'طاولاتك بعد الظهر',
      'Vos tables ce soir': 'طاولاتك هذا المساء',
      'Vos tables cette nuit': 'طاولاتك هذه الليلة',
      'Disponible': 'متاحة',
      'Libre': 'شاغرة',
      'À commander': 'بانتظار الطلب',
      'En cours': 'قيد الخدمة',
      'Addition demandée': 'طُلبت الفاتورة',
      'Paiement…': 'جارٍ الدفع…',
      'Réglée': 'مسددة',
      'Menu': 'القائمة',
      'Profil': 'الملف الشخصي',
      'Planning du mois': 'جدول الشهر',
      'Vos services planifiés par votre responsable.': 'وردياتك التي حددها المسؤول.',
      'Mois précédent': 'الشهر السابق',
      'Mois suivant': 'الشهر التالي',
      'Fermer': 'إغلاق',
      'Historique des heures': 'سجل ساعات العمل',
      'Heures issues de vos pointages Kiwi, conservées séparément et partagées avec le tableau de bord.': 'ساعات العمل المسجلة عبر نظام الحضور في Kiwi، محفوظة بشكل مستقل ومشتركة مع لوحة التحكم.',
      'Total du mois': 'إجمالي الشهر',
      'Aucune heure enregistrée pour ce mois.': 'لا توجد ساعات مسجلة لهذا الشهر.',
      'Aucune notification': 'لا توجد إشعارات',
      'Tables installées, commandes OrderPro, plats prêts et additions apparaîtront ici.': 'ستظهر هنا الطاولات المشغولة وطلبات OrderPro والأطباق الجاهزة والفواتير.',
      'Ajouter articles': 'إضافة أصناف',
      'Prendre la commande': 'أخذ الطلب',
      'Addition': 'الفاتورة',
      'Encaisser': 'تحصيل الدفع',
      'Annuler': 'إلغاء',
      'Ouvrir': 'فتح',
      'Combien de couverts?': 'كم عدد الضيوف؟',
      'Client & fidélité': 'العميل والولاء',
      'Client de passage': 'عميل عابر',
      'Payer par carte': 'الدفع بالبطاقة',
      'Payer en espèces': 'الدفع نقداً',
      "Partager l'addition": 'تقسيم الفاتورة',
      'Confirmer': 'تأكيد',
      'Rendu': 'الباقي',
      'Rendu au client': 'الباقي للعميل',
      'Espèces confirmées': 'تم تأكيد الدفع النقدي',
      'Montant reçu': 'المبلغ المستلم',
      'Encaissez sur le terminal carte, puis confirmez': 'حصّل الدفع على جهاز البطاقة ثم أكّد',
      'Paiement reçu': 'تم استلام الدفع',
      'Paiement carte confirmé': 'تم تأكيد الدفع بالبطاقة',
      'Nom ou téléphone': 'الاسم أو رقم الهاتف',
      'Retour': 'رجوع',
      'Repos': 'عطلة',
      'Toutes': 'الكل',
      'Occupées': 'المشغولة',
      'Libres': 'الشاغرة',
      'Filtrer les tables': 'تصفية الطاولات',
      'Aucune table ici': 'لا توجد طاولات هنا',
      'Modifiez le filtre pour retrouver vos tables.': 'غيّر عامل التصفية لعرض الطاولات.',
      'En service': 'في الوردية',
      'Hors service': 'خارج الوردية'
      ,'Mon planning':'جدولي'
      ,'Disponibilités & congés':'أوقات التوفر والإجازات'
      ,'Envoyez une demande au responsable sans message séparé.':'أرسل طلبك إلى المسؤول مباشرة من التطبيق.'
      ,'Mes disponibilités':'أوقات توفري'
      ,'Demander un congé':'طلب إجازة'
      ,'Aucune demande envoyée.':'لم يتم إرسال أي طلب.'
      ,'Indiquer mes disponibilités':'تحديد أوقات التوفر'
      ,'Date de début':'تاريخ البداية'
      ,'Date de fin':'تاريخ النهاية'
      ,'Jours concernés':'الأيام المعنية'
      ,'Je suis disponible ces jours':'أنا متاح في هذه الأيام'
      ,'À partir de':'من الساعة'
      ,'Jusqu’à':'إلى الساعة'
      ,'Note au responsable (facultatif)':'ملاحظة للمسؤول (اختيارية)'
      ,'Envoyer la demande':'إرسال الطلب'
      ,'En attente':'قيد المراجعة'
      ,'Approuvée':'تمت الموافقة'
      ,'Refusée':'مرفوضة'
      ,'Annulée':'ملغاة'
      ,'Hors ligne · pas encore synchronisé':'غير متصل · لم تتم المزامنة بعد'
      ,'Chargement de la carte…':'جارٍ تحميل القائمة…'
      ,"Impossible de charger la carte. Elle s'affichera au retour du réseau.":'تعذّر تحميل القائمة. ستظهر عند عودة الشبكة.'
      ,'Synchronisation des tables…':'جارٍ مزامنة الطاولات…'
      ,"Serveur injoignable · l'état des tables n'est peut-être pas à jour":'تعذّر الوصول إلى الخادم · قد لا تكون حالة الطاولات محدّثة'
      ,'Chargement des tables…':'جارٍ تحميل الطاولات…'
      ,'Le plan de salle arrive du serveur.':'مخطط القاعة قادم من الخادم.'
      ,'Serveur injoignable':'تعذّر الوصول إلى الخادم'
      ,"Les tables s'afficheront au retour du réseau.":'ستظهر الطاولات عند عودة الشبكة.'
      ,'Aucune table dans le plan de salle':'لا توجد طاولات في مخطط القاعة'
      ,'Le responsable compose le plan de salle depuis le tableau de bord.':'يُعِدّ المسؤول مخطط القاعة من لوحة التحكم.'
      ,'Envoi en cours…':'جارٍ الإرسال…'
      ,"Pas de réseau. Le paiement n'est pas enregistré, réessayez au retour du réseau.":'لا توجد شبكة. لم يُسجَّل الدفع، أعد المحاولة عند عودة الشبكة.'
      ,"Pas de réseau. L'addition n'est pas transmise, réessayez au retour du réseau.":'لا توجد شبكة. لم يُرسَل طلب الفاتورة، أعد المحاولة عند عودة الشبكة.'
      ,"Nouvelle table":"طاولة جديدة"
      ,"Libérer la table":"تحرير الطاولة"
      ,"Nouvelle commande":"طلب جديد"
      ,"Aucun article, appuyez sur":"لا أصناف بعد، اضغط على"
      ,"pour ouvrir le menu.":"لفتح القائمة."
      ,"Fermer la table":"إغلاق الطاولة"
      ,"Annuler toute la table":"إلغاء الطاولة بالكامل"
      ,"Changer table":"تغيير الطاولة"
      ,"Changer la table":"تغيير الطاولة"
      ,"Fusionner":"دمج"
      ,"Tout":"الكل"
      ,"Voir la commande":"عرض الطلب"
      ,"Installer l’app":"تثبيت التطبيق"
      ,"Détail de la table":"تفاصيل الطاولة"
      ,"Déplacement":"نقل"
      ,"Choisissez la nouvelle table libre pour ces convives :":"اختر طاولة شاغرة لهؤلاء الضيوف:"
      ,"Déplacer":"نقل"
      ,"Rattacher cette table et son addition à :":"ضمّ هذه الطاولة وفاتورتها إلى:"
      ,"Grand groupe":"مجموعة كبيرة"
      ,"Cuisine & Pertes":"المطبخ والهدر"
      ,"Ce plat a déjà été transmis en cuisine. Motif de l'annulation :":"وصل هذا الطبق إلى المطبخ. سبب الإلغاء:"
      ,"Changement client":"تغيير من الزبون"
      ,"Le client change d'avis · pas de perte":"غيّر الزبون رأيه · بلا هدر"
      ,"Erreur de saisie":"خطأ في الإدخال"
      ,"Erreur serveur avant cuisson":"خطأ من النادل قبل الطهي"
      ,"Perte cuisine":"هدر المطبخ"
      ,"Déjà sur le feu / jeté · décompte stock":"على النار أو رُمي · يُخصم من المخزون"
      ,"Retour qualité":"أُرجع لعيب"
      ,"Plat refusé ou non conforme · perte":"طبق مرفوض أو غير مطابق · هدر"
      ,"Conserver le plat":"الاحتفاظ بالطبق"
      ,"Confirmer l'annulation":"تأكيد الإلغاء"
      ,"Attachez un client existant à cette addition.":"اربط زبوناً موجوداً بهذه الفاتورة."
      ,"Approchez la carte ou le téléphone":"قرّب البطاقة أو الهاتف"
      ,"Choisissez un mode de partage.":"اختر طريقة التقسيم."
      ,"Parts égales":"حصص متساوية"
      ,"Part égale":"حصة متساوية", "Part égale · pourboire inclus":"حصة متساوية · البقشيش مشمول", "Approchez la carte":"قرّب البطاقة", "Retirer":"إزالة", "Pour qui?":"لمن؟"
      ,"Part équilibrée":"حصة متوازنة"
      ,"Assignez à un convive":"خصّص لضيف"
      ,"Par article":"حسب الصنف"
      ,"Nombre de parts":"عدد الحصص"
      ,"Par convive":"حسب الضيف"
      ,"Combien de convives ?":"كم عدد الضيوف؟","Combien de convives ?":"كم عدد الضيوف؟","Ouvrir la table":"فتح الطاولة"
      ,"+ pourboire 10%":"+ بقشيش 10%"
      ,"Pourboire":"بقشيش"
      ,"Total à diviser":"المبلغ المراد تقسيمه"
      ,"Attribuez chaque article entier à un convive avant d’encaisser. Aucun article restant ne sera divisé automatiquement.":"خصّص كل صنف كامل لضيف قبل التحصيل. لن يُقسَّم أي صنف متبقٍّ تلقائياً."
      ,"Sélectionnez le convive":"اختر الضيف"
      ,"Tapez les articles consommés":"اضغط على الأصناف التي تناولها"
      ,"Lancer le partage":"بدء التقسيم"
      ,"Encaisser les parts":"تحصيل الحصص"
      ,"Encaisser les articles attribués":"تحصيل الأصناف المخصّصة"
      ,"Attribution invalide : vérifiez les articles":"تخصيص غير صالح: راجع الأصناف"
      ,"Non assigné":"غير مخصّص"
      ,"Annuler le partage":"إلغاء التقسيم"
      ,"Tout khlass!":"تم الدفع بالكامل!"
      ,"L'addition est soldée · choukran":"سُدّدت الفاتورة · شكراً"
      ,"Carte du soir":"حصيلة المساء"
      ,"Fin de service":"نهاية الخدمة"
      ,"Ce soir":"هذا المساء"
      ,"Partager":"مشاركة"
      ,"Plus tard":"لاحقاً"
      ,"bon service":"نتمنى لك وردية موفقة"
      ,"bon service.":"نتمنى لك وردية موفقة."
      ,"Demande de l’eau":"يطلب الماء"
      ,"Demande du pain":"يطلب الخبز"
      ,"Demande des serviettes":"يطلب مناديل"
      ,"Demande de débarrasser":"يطلب رفع الأطباق"
      ,"Appelle un serveur":"ينادي نادلاً"
      ,"Clients installés · menus à apporter":"الزبائن جالسون · أحضر القوائم"
      ,"Table ouverte · commande en cours":"الطاولة مفتوحة · الطلب جارٍ"
      ,"Paiement en cours":"الدفع جارٍ"
      ,"Paiement en cours…":"الدفع جارٍ…"
      ,"Addition réglée":"الفاتورة مدفوعة"
      ,"Table libérée":"الطاولة شاغرة"
      ,"Vérification des notes indisponible":"التحقق من الفواتير غير متاح"
      ,"Vérification indisponible":"التحقق غير متاح"
      ,"La caisse peut encaisser. Le serveur ne peut pas confirmer ici qu’une note rouverte est encore due.":"يمكن للصندوق التحصيل. لا يمكن لهذا التطبيق التأكد هنا من أن فاتورة أُعيد فتحها ما زالت مستحقة."
      ,"Vérification en cours · encaisser au comptoir":"جارٍ التحقق · حصّل عند الصندوق"
      ,"Note rouverte · règlement au comptoir":"فاتورة أُعيد فتحها · الدفع عند الصندوق"
      ,"Note rouverte":"فاتورة أُعيد فتحها"
      ,"Encaisser cette note au comptoir":"حصّل هذه الفاتورة عند الصندوق"
      ,"prend la commande sur cette table":"يأخذ الطلب على هذه الطاولة"
      ,"Arrivée par le menu en ligne · elle n'est pas encore partie en cuisine.":"وصل من القائمة الإلكترونية · لم يُرسل إلى المطبخ بعد."
      ,"En attente de la cuisine":"بانتظار المطبخ"
      ,"Envoyez d’abord les modifications":"أرسل التعديلات أولاً"
      ,"erreur réseau":"خطأ في الشبكة"
      ,"Aucune table libre disponible actuellement.":"لا توجد طاولة شاغرة حالياً."
      ,"commande déjà envoyée en cuisine":"الطلب أُرسل إلى المطبخ مسبقاً"
      ,"Aucune autre table active à fusionner.":"لا توجد طاولة نشطة أخرى للدمج."
      ,"Sélectionné":"محدّد"
      ,"Modifier":"تعديل"
      ,"Sélectionnez une table d'abord":"اختر طاولة أولاً"
      ,"Carte approuvée":"البطاقة مقبولة"
      ,"Lancer la commande":"إرسال الطلب"
      ,"Ajouter":"إضافة"
      ,"Table réglée":"الطاولة مدفوعة"
      ,"Sélectionnez une table d'abord pour ajouter des articles. Vous pouvez parcourir le menu pour information.":"اختر طاولة أولاً لإضافة أصناف. يمكنك تصفح القائمة للاطلاع."
      ,"Sous-total":"المجموع الفرعي"
      ,"Service (compris)":"الخدمة (مشمولة)"
      ,"Total":"المجموع","Total:":"المجموع:","Table":"الطاولة"
      ,"Ajouter encore":"إضافة المزيد"
      ,"Imprimer":"طباعة"
      ,"inclus":"مشمول"
      ,"Formule":"وجبة"
      ,"Options":"خيارات"
      ,"autre":"آخر"
      ,"Option indisponible":"خيار غير متاح"
      ,"Oui":"نعم"
      ,"Diviser ·":"تقسيم ·"
      ,"Combien de couverts ?":"كم عدد الضيوف؟"
      ,"Combien de couverts ?":"كم عدد الضيوف؟"
      ,"Même chose pour tous":"نفس الشيء للجميع"
      ,"Aucun client trouvé.":"لم يُعثر على زبون."
      ,"Note cuisine, ex. bien chaud, sans oignon":"ملاحظة للمطبخ، مثلاً ساخن جداً، بدون بصل"
      ,"Service momentanément indisponible.":"الخدمة غير متاحة مؤقتاً."
      ,"Tables servies":"الطاولات المخدومة"
      ,"Revenu encaissé":"الإيراد المحصّل"
      ,"Ticket moyen":"متوسط التذكرة"
      ,"Durée du service":"مدة الخدمة"
      ,"Vitesse moyenne / table":"متوسط الوقت لكل طاولة"
      ,"Réglé · Carte":"مدفوع · بطاقة"
      ,"Réglé · Espèces":"مدفوع · نقداً"
      ,"Entrées":"المقبلات","Plats":"الأطباق الرئيسية","Desserts":"الحلويات","Sans service":"بدون وجبة"
      ,"Entrée":"مقبلات","Plat":"طبق رئيسي","Dessert":"حلوى","Direct":"فوراً"
      ,"En attente":"في الانتظار","À envoyer":"للإرسال","Envoyé":"أُرسل","Service":"الوجبة"
      ,"Réclamer les entrées":"اطلب المقبلات","Réclamer les plats":"اطلب الأطباق الرئيسية","Réclamer les desserts":"اطلب الحلويات"
    }
  };
  const EMPLOYEE_PATTERNS = [
    [/^(\d+) tables? ce soir · bon service$/, '$1 tables tonight · have a good shift', '$1 طاولات هذا المساء · نتمنى لك وردية موفقة'],
    [/^En cours · (\d+) mn$/, 'In progress · $1 min', 'قيد الخدمة · $1 د'],
    [/^Table (.+?) · réglée ✓$/, 'Table $1 · paid ✓', 'الطاولة $1 · مدفوعة ✓'],
    [/^Table (.+?) déjà réglée$/, 'Table $1 already paid', 'الطاولة $1 مدفوعة مسبقاً'],
    [/^Table (.+?) · rien de nouveau à envoyer$/, 'Table $1 · nothing new to send', 'الطاولة $1 · لا جديد للإرسال'],
    [/^Table (.+?) · paiement impossible$/, 'Table $1 · payment failed', 'الطاولة $1 · تعذّر الدفع'],
    [/^Table (.+?) · paiement non enregistré, réessayez$/, 'Table $1 · payment not saved, try again', 'الطاولة $1 · لم يُسجَّل الدفع، أعد المحاولة'],
    [/^Table (.+?) · addition non transmise, réessayez$/, 'Table $1 · bill not sent, try again', 'الطاولة $1 · لم تُرسل الفاتورة، أعد المحاولة'],
    [/^Table (.+?) déplacée vers Table (.+)$/, 'Table $1 moved to Table $2', 'نُقلت الطاولة $1 إلى الطاولة $2'],
    [/^Table (.+?) fusionnée dans Table (.+)$/, 'Table $1 merged into Table $2', 'دُمجت الطاولة $1 في الطاولة $2'],
    [/^Addition demandée pour (.+)$/, 'Bill requested for $1', 'طُلبت الفاتورة لـ $1'],
    [/^\+1 (.+) ajouté$/, '+1 $1 added', '+1 $1 أُضيف'],
    [/^(.+?) ajouté · (.+)$/, '$1 added · $2', 'أُضيف $1 · $2'],
    [/^(.+) ajouté$/, '$1 added', 'أُضيف $1'],
    [/^Table (\S+)$/, 'Table $1', 'الطاولة $1'],
    [/^(.+) annulé en cuisine$/, '$1 cancelled in the kitchen', 'أُلغي $1 في المطبخ'],
    [/^(.+) · fidélité mise à jour$/, '$1 · loyalty updated', '$1 · تم تحديث الوفاء'],
    [/^Erreur réseau : (.+)$/, 'Network error: $1', 'خطأ في الشبكة: $1'],
    [/^Hors ligne · dernière mise à jour (\d{1,2}:\d{2})$/, 'Offline · last updated $1', 'غير متصل · آخر تحديث $1'],
    [/^Table (.+?) · paiement non confirmé, réessayez$/, 'Table $1 · payment not confirmed, try again', 'الطاولة $1 · لم يتأكد الدفع، أعد المحاولة'],
    [/^Table (.+?) · paiement non confirmé, ne repassez pas la carte, réessayez$/, 'Table $1 · payment not confirmed, do not run the card again, just retry', 'الطاولة $1 · لم يتأكد الدفع، لا تمرّر البطاقة مرة أخرى، أعد المحاولة فقط'],
    [/^Part (\d+) · (.+)$/, 'Share $1 · $2', 'الحصة $1 · $2'],
    [/^Part (\d+)$/, 'Share $1', 'الحصة $1'],
    [/^Table (.+?) · hors ligne · commande gardée, elle partira seule au retour du réseau$/, 'Table $1 · offline · order kept, it goes out by itself when the network is back', 'الطاولة $1 · غير متصل · الطلب محفوظ، سيُرسَل وحده عند عودة الشبكة'],
    [/^Table (.+?) · réponse perdue · commande gardée, elle repartira seule sans doublon$/, 'Table $1 · answer lost · order kept, it is resent by itself, never twice', 'الطاولة $1 · ضاع الرد · الطلب محفوظ، سيُعاد إرساله وحده دون تكرار'],
    [/^Table (.*?) · part (\d+) non confirmée, réessayez$/, 'Table $1 · share $2 not confirmed, try again', 'الطاولة $1 · لم يتأكد الجزء $2، أعد المحاولة'],
    [/^Table (.*?) · part (\d+) non confirmée, ne repassez pas la carte, réessayez$/, 'Table $1 · share $2 not confirmed, do not run the card again, just retry', 'الطاولة $1 · لم يتأكد الجزء $2، لا تمرّر البطاقة مرة أخرى، أعد المحاولة فقط'],
    [/^Table (.*?) · part (\d+) non enregistrée, réessayez$/, 'Table $1 · share $2 not saved, try again', 'الطاولة $1 · لم يُسجَّل الجزء $2، أعد المحاولة'],
    [/^Commande pour (.+)$/, "Order for $1", "طلب $1"],
    [/^1 couvert · ajoutez des articles ci-dessous$/, "1 guest · add items below", "ضيف واحد · أضف الأصناف أدناه"],
    [/^(\d+) couverts · ajoutez des articles ci-dessous$/, "$1 guests · add items below", "$1 ضيوف · أضف الأصناف أدناه"],
    [/^Fusionner avec (.+)$/, "Merge with $1", "دمج مع $1"],
    [/^Déplacer vers (.+)$/, "Move to $1", "نقل إلى $1"],
    [/^Conv\.? (\d+)$/, "Guest $1", "الضيف $1"],
    [/^Convive (\d+)$/, "Guest $1", "الضيف $1"],
    [/^Articles de Convive (\d+)$/, "Items for guest $1", "أصناف الضيف $1"],
    [/^Convive (\d+) n'a encore rien · tapez un article ci-dessus$/, "Guest $1 has no items yet · tap an item above", "الضيف $1 ليس لديه أصناف بعد · اضغط على صنف أعلاه"],
    [/^\+ pourboire (.+)%$/, "+ $1% tip", "+ بقشيش $1%"],
    [/^Part (\d+) · (.+)$/, "Share $1 · $2", "الحصة $1 · $2"],
    [/^(\d+) parts · (.+) chacun$/, "$1 shares · $2 each", "$1 حصص · $2 لكل واحد"],
    [/^Partage en cours · (\d+)\/(\d+) réglées$/, "Split in progress · $1/$2 paid", "التقسيم جارٍ · $1/$2 مدفوعة"],
    [/^Partage en cours · (\d+)\/(\d+)$/, "Split in progress · $1/$2", "التقسيم جارٍ · $1/$2"],
    [/^Partage (\d+)\/(\d+)$/, "Split $1/$2", "التقسيم $1/$2"],
    [/^Continuer le partage · 1 part$/, "Carry on with the split · 1 share", "متابعة التقسيم · حصة واحدة"],
    [/^Continuer le partage · (\d+) parts$/, "Carry on with the split · $1 shares", "متابعة التقسيم · $1 حصص"],
    [/^(\d+) \/ (\d+) réglées$/, "$1 / $2 paid", "$1 / $2 مدفوعة"],
    [/^\/ (\d+) restants? · (.+) chacun$/, "/ $1 left · $2 each", "/ $1 متبقية · $2 للواحد"],
    [/^1 article à attribuer$/, "1 item left to assign", "صنف واحد للتخصيص"],
    [/^(\d+) articles à attribuer$/, "$1 items left to assign", "$1 أصناف للتخصيص"],
    [/^[Cc]ommande (.+) prête$/, "Order $1 ready", "الطلب $1 جاهز"],
    [/^Commande (.+) en attente$/, "Order $1 waiting", "الطلب $1 في الانتظار"],
    [/^Commande OrderPro à valider · (.+)$/, "OrderPro order to confirm · $1", "طلب OrderPro للتأكيد · $1"],
    [/^Départ autorisé · (.+)$/, "Clock-out allowed · $1", "الخروج مسموح · $1"],
    [/^Arrivée autorisée · (.+)$/, "Clock-in allowed · $1", "الدخول مسموح · $1"],
    [/^Note (.*) rouverte en caisse$/, "Bill $1 reopened at the till", "أُعيد فتح الفاتورة $1 في الصندوق"],
    [/^Partie à régler : (.+?)\. Les autres parties déjà payées restent réglées\.$/, "Left to pay: $1. Shares already paid stay paid.", "المتبقي للدفع: $1. الحصص المدفوعة تبقى مدفوعة."], [/^Total à régler : (.+)$/, "Total to pay: $1", "المجموع للدفع: $1"],
    [/^Annuler un (.+)$/, "Cancel one $1", "إلغاء $1 واحد"],
    [/^Note cuisine · (.+)$/, "Kitchen note · $1", "ملاحظة للمطبخ · $1"],
    [/^Note cuisine, (.+)$/, "Kitchen note, $1", "ملاحظة للمطبخ، $1"],
    [/^(\d+) à (\d+) choix$/, "$1 to $2 choices", "من $1 إلى $2 اختيارات"],
    [/^(.+) MAD · Choisissez la formule et ses options$/, "$1 MAD · Choose the set menu and its options", "$1 MAD · اختر الوجبة وخياراتها"],
    [/^Ajouter · (.+)$/, "Add · $1", "إضافة · $1"],
    [/^Table (.+?) · envoyez d'abord la commande en cuisine$/, "Table $1 · send the order to the kitchen first", "الطاولة $1 · أرسل الطلب إلى المطبخ أولاً"],
    [/^Prise en cours par (.+)$/, "Being taken by $1", "يتولاها $1"],
    [/^Table (.+?) annulée · cuisine prévenue · plan en cours de synchronisation$/, "Table $1 cancelled · kitchen told · floor plan syncing", "أُلغيت الطاولة $1 · أُبلغ المطبخ · جارٍ مزامنة المخطط"],
    [/^Table (.+?) annulée · 1 commande retirée · cuisine prévenue$/, "Table $1 cancelled · 1 order withdrawn · kitchen told", "أُلغيت الطاولة $1 · سُحب طلب واحد · أُبلغ المطبخ"],
    [/^Table (.+?) annulée · (\d+) commandes retirées · cuisine prévenue$/, "Table $1 cancelled · $2 orders withdrawn · kitchen told", "أُلغيت الطاولة $1 · سُحبت $2 طلبات · أُبلغ المطبخ"],
    [/^Clients installé · (\d+) pers\. · menus à apporter$/, "Guests seated · $1 people · bring the menus", "الزبائن جالسون · $1 أشخاص · أحضر القوائم"],
    [/^Clients installé · menus à apporter$/, "Guests seated · bring the menus", "الزبائن جالسون · أحضر القوائم"],
    [/^(.+?) installé · (\d+) pers\. · menus à apporter$/, "$1 seated · $2 people · bring the menus", "$1 جالس · $2 أشخاص · أحضر القوائم"],
    [/^(.+?) installé · menus à apporter$/, "$1 seated · bring the menus", "$1 جالس · أحضر القوائم"],
    [/^(.+?) · 1 couvert$/, "$1 · 1 guest", "\u2068$1\u2069 · ضيف واحد"],
    [/^(.+?) · (\d+) couverts?$/, "$1 · $2 guests", "\u2068$1\u2069 · $2 ضيوف"],
    [/^En service · (\d+)h (\d{2})$/, 'On shift · $1h $2', 'في الوردية · $1:$2'],
    [/^(\d+) MAD · \+(\d+) MAD d'options · personnalisez avant d'ajouter à la commande$/, "$1 MAD · +$2 MAD of options · customise before adding to the order", "$1 MAD · +$2 MAD خيارات · خصّص الصنف قبل إضافته إلى الطلب"],
    [/^(\d+) MAD · personnalisez avant d'ajouter à la commande$/, "$1 MAD · customise before adding to the order", "$1 MAD · خصّص الصنف قبل إضافته إلى الطلب"],
    [/^1 choix$/, '1 choice', 'اختيار واحد'],
    [/^(\d+) choix$/, '$1 choices', '$1 اختيارات'],
    [/^Encaisser (\d[\d\s\u202f]*(?:,\d+)? MAD)$/, 'Take payment $1', 'تحصيل $1'],
    [/^Table (.+?) · commande envoyée · notes transmises$/, 'Table $1 · order sent · notes passed on', 'الطاولة $1 · أُرسل الطلب · نُقلت الملاحظات'],
    [/^Table (.+?) · commande envoyée · (.+) · notes transmises$/, 'Table $1 · order sent · $2 · notes passed on', 'الطاولة $1 · أُرسل الطلب · $2 · نُقلت الملاحظات'],
    [/^Table (.+?) · commande envoyée · (.+)$/, 'Table $1 · order sent · $2', 'الطاولة $1 · أُرسل الطلب · $2'],
    [/^Table (.+?) · commande envoyée$/, 'Table $1 · order sent', 'الطاولة $1 · أُرسل الطلب'],
    [/^Serveur · (.+)$/, 'Server · $1', 'مقدّم خدمة · $1'],
    [/^Caissier · (.+)$/, 'Cashier · $1', 'أمين الصندوق · $1'],
    [/^Cuisinier · (.+)$/, 'Kitchen · $1', 'طاقم المطبخ · $1'],
    [/^Plongeur · (.+)$/, 'Dishwasher · $1', 'عامل نظافة الأواني · $1'],
    [/^Manager · (.+)$/, 'Manager · $1', 'مدير · $1'],
    [/^Table (.+?) · Entrées réclamées$/, 'Table $1 · starters called', 'الطاولة $1 · طُلبت المقبلات'],
    [/^Table (.+?) · Plats réclamés$/, 'Table $1 · mains called', 'الطاولة $1 · طُلبت الأطباق الرئيسية'],
    [/^Table (.+?) · Desserts réclamés$/, 'Table $1 · desserts called', 'الطاولة $1 · طُلبت الحلويات'],
    [/^Table (.+?) · Entrées lancées par la cuisine$/, 'Table $1 · starters fired by the kitchen', 'الطاولة $1 · أطلق المطبخ المقبلات'],
    [/^Table (.+?) · Plats lancés par la cuisine$/, 'Table $1 · mains fired by the kitchen', 'الطاولة $1 · أطلق المطبخ الأطباق الرئيسية'],
    [/^Table (.+?) · Desserts lancés par la cuisine$/, 'Table $1 · desserts fired by the kitchen', 'الطاولة $1 · أطلق المطبخ الحلويات'],
  ];
  EMPLOYEE_TRANSLATIONS.word = (lang, key) => KiwiOrderWords.word(lang, key, 'waiter');
  window.KiwiServeurLang = { translations: EMPLOYEE_TRANSLATIONS, patterns: EMPLOYEE_PATTERNS, word: EMPLOYEE_TRANSLATIONS.word };
})();
/* ── Les packs (Browse, 21 déc. 2026) ──────────────────────────────────────
 * « Brunch it » à +50 MAD sur un plat : le serveur coche le pack, puis choisit
 * une boisson chaude, une froide et un yaourt, de vrais articles. Sans la
 * case, ces questions n'existent pas. La règle est celle du serveur qui
 * vérifie la commande (functions/api/_rules-packs.js), copiée ici.
 *
 * La carte (carte.js) garde `item.packs` et les champs pack / steps / packOf
 * des groupes ; la feuille d'options (menu.js, payment-support.js) demande ici
 * ses questions. Livré dans le paquet assets/serveur/lang.js, chargé avant les
 * deux autres : rien n'est appelé au chargement. */
function svPacks() {
  if (svPacks.rule) return svPacks.rule;
  /* GENERATED SHARED KiwiPacks BEGIN */
  /* Copy of functions/api/_rules-packs.js made by tools/build-shared-rules.mjs. Edit the source, then run the tool. */
  var KiwiPacks = (function () {
    /* Les packs (Browse, 21 déc. 2026). « Brunch it » à +50 DH sur La Béné,
     * Dolce Vita, El Croissant : le client coche le pack, puis choisit une
     * boisson chaude, une boisson froide et un yaourt, chacun un vrai article de
     * la carte. Sans le pack, ces trois questions n'existent pas.
     *
     * Ce n'est ni une option (qui change le plat) ni une formule (un menu vendu
     * seul) : c'est un menu qu'on ajoute à un plat. Il se range pourtant dans la
     * bibliothèque des options (`menu.opts`), pour que tout ce qui lit déjà les
     * options le lise sans rien changer : le prix une fois par plat
     * (`group.price`), le poste du choix qui est un article (la boisson part au
     * bar), son stock et son coût (`opt:<id du choix>`), ses traductions.
     *
     * · le pack : `{ pack: true, price, steps: [ids], choices: [un seul choix] }`.
     *   Son unique choix est la case « je prends le pack » ;
     * · une étape : un groupe ordinaire `{ packOf: <id du pack>, choices }`, un
     *   seul choix, obligatoire. Aucun plat ne la porte directement ;
     * · un plat porte ses packs dans `item.packs`, pas dans `item.opts` : une
     *   caisse d'avant les packs ne les voit donc pas du tout, au lieu de vendre
     *   « Brunch it » sans demander les boissons.
     *
     * Une règle, quatre lecteurs : la caisse, l'app serveur, OrderPro et le
     * serveur qui vérifie la commande (order/_guest-pricing.js). */
    const key = (v) => String(v == null ? '' : v);
    const list = (v) => (Array.isArray(v) ? v : []);

    const PACK_STEPS_MAX = 6;
    const isPack = (group) => !!(group && group.pack === true);
    const isPackStep = (group) => !!(group && group.pack !== true && group.packOf);

    /* Les étapes d'un pack, dans son ordre. Une étape supprimée ou qui appartient
     * à un autre pack ne compte pas. */
    function packStepsOf(pack, library) {
      if (!isPack(pack)) return [];
      const lib = list(library);
      const seen = new Set();
      const out = [];
      list(pack.steps).slice(0, PACK_STEPS_MAX).forEach((id) => {
        const step = lib.find((g) => g && key(g.id) === key(id));
        if (!isPackStep(step) || key(step.packOf) !== key(pack.id) || seen.has(key(step.id))) return;
        seen.add(key(step.id));
        out.push(step);
      });
      return out;
    }

    /* Un pack ne se propose que s'il peut se finir : un choix pour le prendre, et
     * au moins un choix disponible à chacune de ses étapes. Une étape vidée par un
     * article épuisé retire le pack, au lieu d'ouvrir une question sans réponse. */
    function packReady(pack, library, usable) {
      if (!isPack(pack) || !list(pack.choices).some((c) => c && c.id)) return false;
      const ok = typeof usable === 'function' ? usable : (c) => !!c;
      const steps = packStepsOf(pack, library);
      /* Toutes ses étapes : une étape absente (vidée, puis écartée par l'écran) ne
       * doit pas laisser passer un pack à deux questions au lieu de trois. */
      const declared = new Set(list(pack.steps).slice(0, PACK_STEPS_MAX).map(key).filter(Boolean)).size;
      return steps.length > 0 && steps.length === declared && steps.every((s) => list(s.choices).some((c) => c && c.id && ok(c)));
    }

    /* Les questions d'un plat, dans l'ordre : ses options, puis ses packs, et
     * juste après un pack pris, les étapes de ce pack. `taken(pack)` dit si la
     * case du pack est cochée. Une étape n'est jamais demandée hors de son pack. */
    function dishGroups(item, library, taken, usable) {
      const lib = list(library);
      const find = (id) => lib.find((g) => g && key(g.id) === key(id));
      const out = [];
      const seen = new Set();
      const add = (g) => {
        if (!g || seen.has(key(g.id))) return false;
        seen.add(key(g.id));
        out.push(g);
        return true;
      };
      list(item && item.opts).forEach((id) => {
        const g = find(id);
        if (g && !isPack(g) && !isPackStep(g)) add(g);
      });
      list(item && item.packs).forEach((id) => {
        const pack = find(id);
        if (!packReady(pack, lib, usable) || !add(pack)) return;
        if (typeof taken === 'function' && taken(pack)) packStepsOf(pack, lib).forEach(add);
      });
      return out;
    }

    /* Ce qu'un pack écrit sur le bon et sur le reçu : son nom seul (« Brunch it »),
     * pas « Brunch it : Brunch it ». Les étapes gardent « Groupe : Choix ». */
    const packLabel = (group, choice) => (isPack(group) ? key(group.name) : key(group && group.name) + ': ' + key(choice && choice.name));
    return { PACK_STEPS_MAX, isPack, isPackStep, packStepsOf, packReady, dishGroups, packLabel };
  })();
  /* GENERATED SHARED KiwiPacks END */
  return (svPacks.rule = KiwiPacks);
}

/* Les questions d'un plat dans la bibliothèque de l'app (optionGroups) : ses
   options, ses packs prêts et, après un pack que `taken` dit coché, ses
   étapes. Les choix épuisés sont déjà retirés de la bibliothèque, un pack dont
   une étape n'a plus de réponse ne se propose donc pas. */
function svPackQuestions(item, groups, taken) {
  const lib = groups || {};
  const library = Object.keys(lib).map((id) => ({
    id, pack: lib[id].pack === true, steps: lib[id].steps || [], packOf: lib[id].packOf || '',
    choices: (lib[id].vals || []).map((v) => ({ id: v.n })),
  }));
  return svPacks().dishGroups({ opts: (item && item.opts) || [], packs: (item && item.packs) || [] }, library, taken).map((g) => g.id);
}

/* Les questions de la feuille pour ce brouillon. `all` : toutes les étapes,
   cochées ou non (la feuille les pose d'avance, cachées). Un plat sans pack
   garde sa liste d'options telle quelle. */
function svDishGroups(itemId, sel, all) {
  const ids = (typeof itemOptions !== 'undefined' && itemOptions[itemId]) || [];
  const item = typeof menuItems !== 'undefined' ? menuItems.find((m) => m.id === itemId) : null;
  if (!item || !Array.isArray(item.packs) || !item.packs.length) return ids;
  return svPackQuestions(item, optionGroups, all ? () => true : (pack) => svPackTaken(pack.id, sel));
}

/* La case du pack est cochée : son unique choix est pris. */
function svPackTaken(packId, sel) {
  return !!(sel && sel[packId] != null && sel[packId] !== false);
}

/* Une étape d'un pack coché reste sans réponse : « Ajouter » attend. */
function svPackStepsMissing(itemId, sel) {
  return svDishGroups(itemId, sel).some((g) => optionGroups[g] && optionGroups[g].packOf && (sel || {})[g] == null);
}

/* La carte d'un pack, de la même famille que les options : une seule case,
   « Brunch it · +50 MAD ». Cochée, ses étapes apparaissent juste dessous. */
function svPackCardHTML(g, def, sel) {
  const v = def.vals[0] || { n: def.name, p: 0 };
  const on = sel === v.n;
  const label = window.KiwiMenuI18n ? window.KiwiMenuI18n.t(def.name, employeeLanguage) : def.name;
  const packPrice = (+def.price || 0) + (+v.p || 0);
  return `
          <div class="opt-group opt-pack" data-pack="${esc(g)}">
            <div class="opt-group-head">
              <span class="opt-group-name">${esc(employeePick('Pack', 'Pack', 'باك'))}</span>
              <span class="opt-group-tag opt">${EMPLOYEE_TRANSLATIONS.word(employeeLanguage, 'custom_note_optional')}</span>
            </div>
            <div class="opt-vals"><button class="opt-pill opt-pack-tile ${on ? 'on' : ''}" aria-pressed="${on ? 'true' : 'false'}" data-opt-group="${esc(g)}" data-opt-val="${esc(v.n)}">${esc(label)}${packPrice ? ` · <span class="opt-pr">+${fmtMAD(packPrice)}</span>` : ''}</button></div>
          </div>`;
}

/* Les étapes dont le pack n'est pas coché : un pack décoché oublie leurs
   réponses (svOptSync les efface), recoché elles repartent vides. */
function svPackStaleSteps(itemId, sel) {
  return svDishGroups(itemId, null, true).filter((g) => optionGroups[g] && optionGroups[g].packOf && !svPackTaken(optionGroups[g].packOf, sel));
}

/* Après un toucher, sur place (svOptSync) : une étape d'un pack coché se
   montre, les autres se cachent ; « Ajouter » attend tant qu'une étape d'un
   pack coché est sans réponse. */
function svPackSync(body, itemId, sel) {
  body.querySelectorAll('.opt-group[data-pack-step-of]').forEach((step) => {
    step.hidden = !svPackTaken(step.dataset.packStepOf, sel);
    if (step.hidden) step.classList.remove('missing');
  });
  body.querySelectorAll('.opt-pill').forEach((pill) => {
    const def = optionGroups[pill.dataset.optGroup];
    if (def && def.pack) pill.setAttribute('aria-pressed', svPackTaken(pill.dataset.optGroup, sel) ? 'true' : 'false');
  });
  const confirm = body.querySelector('#opt-confirm');
  if (confirm) confirm.disabled = svPackStepsMissing(itemId, sel);
}
/* ── Les combos (Pasta Corner, 29 déc. 2026) ───────────────────────────────
 * « Solo », « Duo », « Friends » : la feuille des formules rangeait chaque
 * choix comme un plat fini. Un plat à étapes (« Prépare ton Plat ») partait
 * donc sans ses pâtes ni sa sauce, et un combo pour deux ne pouvait pas prendre
 * deux fois le même plat. Cette feuille pose les deux questions. La règle, les
 * prix et les lignes sont ceux du serveur qui vérifie la commande
 * (functions/api/_rules-combos.js), copiés ici.
 *
 * openFormulaSheet (menu.js) passe la main ici quand l'article est un combo, ou
 * une formule dont un choix a ses étapes. Livré dans assets/serveur/lang.js,
 * chargé avant les deux autres paquets : rien n'est appelé au chargement. */
function svCombos() {
  if (svCombos.rule) return svCombos.rule;
  /* GENERATED SHARED KiwiCombos BEGIN */
  /* Copy of functions/api/_rules-combos.js made by tools/build-shared-rules.mjs. Edit the source, then run the tool. */
  var KiwiCombos = (function () {
    /* Les combos (Pasta Corner, 29 déc. 2026). « Solo », « Duo », « Friends » : un
     * plat, une boisson, un dessert par personne, un seul prix. Deux choses
     * manquaient à la fenêtre des formules :
     *
     * · un plat choisi dans le combo peut avoir SES questions : « Prépare ton Plat »
     *   demande les pâtes, la sauce, les extras. Le combo les pose, une fois par
     *   plat choisi ;
     * · un combo pour deux demande deux plats, et deux fois le même est permis
     *   (deux Coca, deux « Prépare ton Plat » avec deux sauces). Le nombre d'une
     *   étape est son `min` = `max`, écrit au bureau ; rien ne part tant qu'il
     *   n'est pas atteint.
     *
     * Tout reste à plat, sous le même `formulaUid`, comme une formule ordinaire :
     *   · un plat du combo : `formulaSlotId` = l'étape, dans l'ordre des unités ;
     *   · un choix de ce plat : `formulaSlotId` = « étape.unité.étape du plat »
     *     (subKey), posé juste derrière son plat.
     * La cuisine, le reçu, le stock et l'addition lisent donc ces lignes sans rien
     * apprendre de nouveau.
     *
     * Prix : le prix du combo est le prix payé, rien de plus (29 déc. 2026). Une
     * sauce à +15 y est comprise. Seule exception, demandée par Pasta Corner : ses
     * extras (poulet, crevettes, parmesan) gardent leur prix et s'ajoutent. Un extra
     * est ce que le client peut laisser, ou ce que la carte appelle « Extras ».
     * Une formule ordinaire, sans promotion, garde ses suppléments.
     *
     * Une formule sans plat à étapes garde sa fenêtre d'avant (isComposed).
     *
     * Une règle, quatre lecteurs : la caisse, l'app serveur, OrderPro, et le serveur
     * qui vérifie la commande (order/_guest-pricing.js).
     *
     * `ctx` vient de l'écran : `find(id)` rend un article vendable (ou rien),
     * `slots(plat)` ses étapes au prix d'ici, `groups(plat)` ses options
     * `[{ id, name, kind: 'one'|'many', required, max, price, choices: [{ id, name, price, emoji }] }]`,
     * `store` le magasin. */
    const key = (v) => String(v == null ? '' : v);
    const list = (v) => (Array.isArray(v) ? v : []);
    const whole = (v) => Math.max(0, Math.round(Number(v) || 0));
    const cents = (v) => Math.round((Number(v) || 0) * 100);

    const COMBO_PEOPLE_MAX = 10;
    const slotMin = (slot) => whole(slot && slot.min);
    const slotMax = (slot) => Math.max(1, slotMin(slot), whole(slot && slot.max));
    const formulaSlots = (item) => list(item && item.formula && item.formula.slots).filter((s) => s && s.id && list(s.choices).length);

    /* L'étape d'un plat choisi dans un combo : 40 caractères au plus, la place que
     * lui garde chaque lecteur. */
    const subKey = (slotId, unit, subId) => (key(slotId) + '.' + unit + '.' + key(subId)).slice(0, 40);

    /* La fenêtre « combo » sert un combo, ou une formule dont un choix a lui-même
     * des étapes. Toute autre formule garde la sienne. */
    function isComposed(item, find) {
      const slots = formulaSlots(item);
      if (!slots.length) return false;
      if (item.combo === true) return true;
      return slots.some((s) => s.choices.some((c) => formulaSlots(find(key(c && c.itemId))).length > 0));
    }

    /* Les magasins dont les extras restent payants dans un combo. */
    const PAID_EXTRAS = ['pasta-corner'];
    const EXTRA_NAME = /^\s*(extra|suppl[eé]ment)s?(\s|$)/i;

    /* Cette question (étape ou option) est-elle comprise dans le prix du combo ? */
    const comboCovers = (item, store, label, optional) => !!(item && item.combo === true)
      && !(PAID_EXTRAS.indexOf(key(store).trim().toLowerCase()) >= 0 && (optional || EXTRA_NAME.test(key(label))));

    /* Les étapes et les options d'un plat, au prix qu'elles ont dans `item`. */
    const slotsOf = (ctx, dish, item) => (typeof ctx.slots === 'function' ? list(ctx.slots(dish)) : formulaSlots(dish)).filter((s) => s && s.id && list(s.choices).length)
      .map((s) => (comboCovers(item, ctx.store, s.label, slotMin(s) === 0) ? Object.assign({}, s, { choices: s.choices.map((c) => Object.assign({}, c, { extra: 0 })) }) : s));
    const groupsOf = (ctx, dish, item) => (typeof ctx.groups === 'function' ? list(ctx.groups(dish)) : []).filter((g) => g && g.id && list(g.choices).length)
      .map((g) => (comboCovers(item, ctx.store, g.name, !g.required) ? Object.assign({}, g, { price: 0, choices: g.choices.map((c) => Object.assign({}, c, { price: 0 })) }) : g));

    const subChoices = (ctx, sub) => list(sub.choices).flatMap((c) => {
      const it = c && ctx.find(key(c.itemId));
      return it ? [{ id: key(c.itemId), name: key(it.name), extra: Math.max(0, Number(c.extra) || 0), emoji: '', item: it }] : [];
    });

    /* Un plat qu'on ne peut pas finir (sa seule sauce est épuisée) ne se propose pas. */
    const finishable = (ctx, dish) => slotsOf(ctx, dish, null).every((s) => subChoices(ctx, s).length >= slotMin(s));
    const slotChoices = (ctx, slot) => subChoices(ctx, slot).filter((c) => finishable(ctx, c.item));

    /* Un combo ne se propose que s'il peut se finir : un choix à chaque étape
     * obligatoire. Un seul dessert suffit pour deux, il se prend deux fois. */
    const comboReady = (item, ctx) => formulaSlots(item).length > 0
      && slotsOf(ctx, item, item).every((s) => slotMin(s) === 0 || slotChoices(ctx, s).length > 0);

    /* Le brouillon. Vide, sauf une étape à un seul choix, déjà prise ; ou celui
     * d'une ligne rouverte (`saved` : { parts, opts, optsOf(part) }), moins ce que
     * la carte ne propose plus. */
    function comboStart(item, ctx, saved) {
      const state = { units: {}, own: {} };
      const parts = list(saved && saved.parts);
      const optsOf = (part) => list(saved && typeof saved.optsOf === 'function' ? saved.optsOf(part) : part && part.opts);
      const keepOpts = (dish, picks) => {
        const out = {};
        groupsOf(ctx, dish, item).forEach((g) => {
          const ids = list(picks).filter((p) => p && key(p.g) === key(g.id)).map((p) => key(p.c)).filter((id) => g.choices.some((c) => key(c.id) === id));
          if (ids.length) out[key(g.id)] = [...new Set(ids)];
        });
        return out;
      };
      slotsOf(ctx, item, item).forEach((slot) => {
        const sid = key(slot.id), offered = slotChoices(ctx, slot), max = slotMax(slot);
        if (!saved) {
          state.units[sid] = offered.length === 1 ? Array.from({ length: slotMin(slot) }, () => ({ id: offered[0].id, sub: {}, opts: {} })) : [];
          return;
        }
        state.units[sid] = parts.filter((p) => p && key(p.formulaSlotId) === sid).map((part, i) => {
          const hit = offered.find((c) => c.id === key(part.id));
          if (!hit) return null;
          const sub = {};
          slotsOf(ctx, hit.item, item).forEach((s) => {
            const allowed = subChoices(ctx, s);
            const ids = parts.filter((p) => p && key(p.formulaSlotId) === subKey(sid, i + 1, s.id)).map((p) => key(p.id)).filter((id) => allowed.some((c) => c.id === id));
            if (ids.length) sub[key(s.id)] = [...new Set(ids)].slice(0, slotMax(s));
          });
          return { id: hit.id, sub, opts: keepOpts(hit.item, optsOf(part)) };
        }).filter(Boolean).slice(0, max);
      });
      state.own = keepOpts(item, saved && saved.opts);
      return state;
    }

    const optionBlock = (g, picked, more) => {
      const many = g.kind === 'many';
      const ids = list(picked);
      return Object.assign({ kind: 'opt', label: key(g.name), min: g.required ? 1 : 0, max: many ? (whole(g.max) || g.choices.length) : 1, have: ids.length, repeat: false,
        price: Math.max(0, Number(g.price) || 0), group: key(g.id),
        choices: g.choices.map((c) => ({ id: key(c.id), name: key(c.name), extra: Math.max(0, Number(c.price) || 0), emoji: key(c.emoji), count: ids.indexOf(key(c.id)) >= 0 ? 1 : 0 })) }, more);
    };

    /* Les questions, dans l'ordre où l'écran les pose : une étape, puis les
     * questions de chaque plat pris à cette étape, puis l'étape suivante. */
    function comboBlocks(item, ctx, state) {
      const out = [];
      slotsOf(ctx, item, item).forEach((slot) => {
        const sid = key(slot.id), units = list(state.units[sid]), max = slotMax(slot), choices = slotChoices(ctx, slot);
        out.push({ key: sid, kind: 'slot', slot: sid, label: key(slot.label), min: slotMin(slot), max, have: units.length, repeat: max > 1, price: 0,
          choices: choices.map((c) => ({ id: c.id, name: c.name, extra: c.extra, emoji: '', item: c.item, count: units.filter((u) => u.id === c.id).length })) });
        units.forEach((unit, i) => {
          const hit = choices.find((c) => c.id === unit.id);
          if (!hit) return;
          const where = { slot: sid, n: i + 1, of: max, dish: hit.name, dishId: hit.id };
          const asked = slotsOf(ctx, hit.item, item).map((s) => {
            const ids = list(unit.sub[key(s.id)]);
            return Object.assign({ key: subKey(sid, i + 1, s.id), kind: 'sub', sub: key(s.id), label: key(s.label), min: slotMin(s), max: slotMax(s), have: ids.length, repeat: false, price: 0,
              choices: subChoices(ctx, s).map((c) => ({ id: c.id, name: c.name, extra: c.extra, emoji: '', item: c.item, count: ids.indexOf(c.id) >= 0 ? 1 : 0 })) }, where);
          }).concat(groupsOf(ctx, hit.item, item).map((g) => optionBlock(g, unit.opts[key(g.id)], Object.assign({ key: sid + '.' + (i + 1) + '.o:' + key(g.id) }, where))));
          asked.forEach((b, k) => { b.first = k === 0; out.push(b); });
        });
      });
      groupsOf(ctx, item, item).forEach((g) => out.push(optionBlock(g, state.own[key(g.id)], { key: 'own.o:' + key(g.id), own: true })));
      return out;
    }

    const pickedOf = (state, b) => {
      if (b.own) return { bag: state.own, id: b.group };
      const unit = list(state.units[b.slot])[b.n - 1];
      return unit ? (b.kind === 'sub' ? { bag: unit.sub, id: b.sub } : { bag: unit.opts, id: b.group }) : null;
    };

    /* Un toucher. Une étape à plusieurs AJOUTE une unité (comboLess la retire) ; un
     * choix unique remplace, et se retire en le retouchant. Rend vrai si quelque
     * chose a changé. */
    function comboTap(item, ctx, state, blockKey, choiceId) {
      const b = comboBlocks(item, ctx, state).find((x) => x.key === key(blockKey));
      const id = key(choiceId);
      if (!b || !b.choices.some((c) => c.id === id)) return false;
      if (b.kind === 'slot') {
        const units = list(state.units[b.slot]);
        if (b.repeat) {
          if (units.length >= b.max) return false;
          state.units[b.slot] = units.concat({ id, sub: {}, opts: {} });
        } else state.units[b.slot] = units.some((u) => u.id === id) ? [] : [{ id, sub: {}, opts: {} }];
        return true;
      }
      const at = pickedOf(state, b);
      if (!at) return false;
      const ids = list(at.bag[at.id]);
      if (ids.indexOf(id) >= 0) at.bag[at.id] = ids.filter((x) => x !== id);
      else if (b.max === 1) at.bag[at.id] = [id];
      else if (ids.length < b.max) at.bag[at.id] = ids.concat(id);
      else return false;
      return true;
    }

    /* Une unité de moins : la dernière prise de ce choix, ou l'unité `n`. */
    function comboLess(state, slotId, choiceId, n) {
      const units = list(state.units[key(slotId)]);
      let at = n ? n - 1 : -1;
      if (!n) units.forEach((u, i) => { if (u.id === key(choiceId)) at = i; });
      if (at < 0 || at >= units.length) return false;
      state.units[key(slotId)] = units.filter((_, i) => i !== at);
      return true;
    }

    /* Ce qui manque encore, dans l'ordre. Vide : le combo peut partir. */
    const comboMissing = (blocks) => list(blocks).filter((b) => b.have < b.min)
      .map((b) => ({ key: b.key, kind: b.kind, label: b.label, left: b.min - b.have, min: b.min, have: b.have, dish: b.dish || '', n: b.n || 0, of: b.of || 1 }));

    /* Les options du combo lui-même, sur sa ligne. */
    const comboOwnPicks = (item, ctx, state) => optionPicks(groupsOf(ctx, item, item), state.own);

    /* Les options prises : le prix du groupe compte une fois, sur le premier choix. */
    function optionPicks(groups, picked) {
      return list(groups).flatMap((g) => list(g.choices).filter((c) => list(picked && picked[key(g.id)]).indexOf(key(c.id)) >= 0)
        .map((c, i) => ({ g: key(g.id), gn: key(g.name), c: key(c.id), cn: key(c.name), e: key(c.emoji), p: (cents(c.price) + (i ? 0 : cents(g.price))) / 100 })));
    }
    const sumPicks = (picks) => picks.reduce((s, p) => s + cents(p.p), 0);

    /* Le combo choisi, en lignes : chaque plat, puis ses choix juste derrière lui.
     * `extra` est le supplément de cette ligne, déjà compté dans `comboExtra`. */
    function comboParts(item, ctx, state, uid) {
      const out = [];
      slotsOf(ctx, item, item).forEach((slot) => {
        const sid = key(slot.id), choices = slotChoices(ctx, slot), max = slotMax(slot);
        list(state.units[sid]).forEach((unit, i) => {
          const hit = choices.find((c) => c.id === unit.id);
          if (!hit) return;
          const n = i + 1, subs = slotsOf(ctx, hit.item, item), picks = optionPicks(groupsOf(ctx, hit.item, item), unit.opts);
          /* « Plat 1 », « Plat 2 » : la cuisine sait à quel plat va chaque sauce. */
          const label = key(slot.label) + (max > 1 && subs.length ? ' ' + n : '');
          out.push({ id: hit.id, name: hit.name, item: hit.item, slotLabel: label, formulaSlotId: sid, lineId: (key(uid) + '-' + sid + '-' + n).slice(0, 60),
            extra: (cents(hit.extra) + sumPicks(picks)) / 100, picks, n, nested: false });
          subs.forEach((s) => subChoices(ctx, s).filter((c) => list(unit.sub[key(s.id)]).indexOf(c.id) >= 0).forEach((c, k) => out.push({
            id: c.id, name: c.name, item: c.item, slotLabel: (max > 1 ? label + ' · ' : '') + key(s.label), formulaSlotId: subKey(sid, n, s.id),
            lineId: (key(uid) + '.' + subKey(sid, n, s.id) + '.' + (k + 1)).slice(0, 60), extra: c.extra, picks: [], n, nested: true })));
        });
      });
      return out;
    }

    /* Tout ce qui s'ajoute au prix du combo (rien, sauf les extras gardés payants), ou
     * au prix d'une formule : suppléments des étapes, des plats, options. */
    const comboExtra = (item, ctx, state) => (comboParts(item, ctx, state, '').reduce((s, p) => s + cents(p.extra), 0)
      + sumPicks(comboOwnPicks(item, ctx, state))) / 100;

    /* Pour combien de personnes : le nombre écrit au bureau, sinon (combo d'avant)
     * la plus grande étape. */
    const comboPeople = (item) => Math.min(COMBO_PEOPLE_MAX, Math.max(1, whole(item && item.comboPeople)
      || formulaSlots(item).reduce((n, s) => Math.max(n, slotMin(s)), 1)));
    return { COMBO_PEOPLE_MAX, slotMin, slotMax, formulaSlots, subKey, isComposed, comboCovers, comboReady, comboStart, comboBlocks, comboTap, comboLess, comboMissing, comboOwnPicks, optionPicks, comboParts, comboExtra, comboPeople };
  })();
  /* GENERATED SHARED KiwiCombos END */
  return (svCombos.rule = KiwiCombos);
}

/* La carte de l'app, lue comme la règle l'attend : une option y est désignée
   par son libellé, c'est lui qui part à la cuisine. */
function svComboCtx() {
  const pool = typeof svFormulaItems !== 'undefined' && svFormulaItems.length ? svFormulaItems : menuItems;
  return {
    store: typeof svSlug === 'function' ? svSlug() : '',
    find: (id) => pool.find((m) => String(m.id) === String(id) && !m.archived && m.avail !== false) || null,
    groups: (dish) => ((dish && dish.opts) || []).map(String).filter((g) => optionGroups[g] && !optionGroups[g].pack && !optionGroups[g].packOf && (optionGroups[g].vals || []).length)
      .map((g) => ({ id: g, name: optionGroups[g].name, kind: optionGroups[g].kind === 'multi' ? 'many' : 'one', required: !!optionGroups[g].required, max: optionGroups[g].max, price: optionGroups[g].price,
        choices: optionGroups[g].vals.map((v) => ({ id: v.n, name: v.n, price: v.p, emoji: v.emoji })) })),
  };
}

function svComboOpens(item) { return svCombos().isComposed(item, svComboCtx().find); }

/* Un nom de la carte dans la langue de l'employé, le nom du patron sinon. */
function svComboSay(name) { return window.KiwiMenuI18n ? window.KiwiMenuI18n.t(name, employeeLanguage) : name; }

function svComboBlockHTML(b, showMissing) {
  const full = b.repeat && b.have >= b.max, short = b.have < b.min;
  const count = b.max > 1 ? `${b.have} / ${b.min === b.max ? b.max : `${b.min}–${b.max}`}`
    : (b.min ? employeePick('Obligatoire', 'Required', 'إجباري') : EMPLOYEE_TRANSLATIONS.word(employeeLanguage, 'custom_note_optional'));
  const chips = b.choices.map((c) => {
    const at = `data-cmb="${esc(b.key)}" data-cmb-id="${esc(c.id)}"`;
    const chip = `<button type="button" class="fml-chip${c.count ? ' on' : ''}${full && !c.count ? ' disabled' : ''}" ${at} aria-pressed="${c.count > 0}">${c.emoji ? `${esc(c.emoji)} ` : ''}${esc(svComboSay(c.name))}${c.count && b.repeat ? ` <b class="fml-many-n">×${c.count}</b>` : ''}${c.extra ? ` <span class="fml-extra">+${fmtMAD(c.extra)}</span>` : ''}</button>`;
    return b.repeat && c.count ? `<span class="fml-many">${chip}<button type="button" class="fml-less" ${at.replace('data-cmb=', 'data-cmb-less=')} aria-label="${esc(employeePick('Retirer', 'Remove', 'إزالة'))} ${esc(c.name)}">−</button></span>` : chip;
  }).join('');
  return `<div class="fml-slot${b.kind === 'slot' || b.own ? '' : ' fml-sub'}${showMissing && short ? ' missing' : ''}">
    <div class="fml-slot-head"><span class="fml-slot-title">${b.first ? `${b.of > 1 ? `${b.n} · ` : ''}${esc(svComboSay(b.dish))} · ` : ''}${esc(svComboSay(b.label))}${b.price ? ` <span class="fml-extra">+${fmtMAD(b.price)}</span>` : ''}</span>
    <span class="fml-slot-badge${b.min ? ' req' : ''}">${esc(count)}</span></div>
    <div class="fml-chips">${chips}</div></div>`;
}

function openSvCombo(item) {
  const C = svCombos(), ctx = svComboCtx(), state = C.comboStart(item, ctx), tableId = menuContextId, people = C.comboPeople(item);
  const body = $('#formula-modal-body');
  const paint = () => {
    const blocks = C.comboBlocks(item, ctx, state), missing = C.comboMissing(blocks);
    const say = (m) => (m.kind === 'slot' ? `${m.min > 1 ? `${m.left} × ` : ''}${svComboSay(m.label)}` : `${svComboSay(m.label)}${m.dish ? ` (${svComboSay(m.dish)}${m.of > 1 ? ` ${m.n}` : ''})` : ''}`);
    body.innerHTML = `
      <h3 class="modal-title">${esc(svComboSay(item.name))}</h3>
      <p class="modal-subtle">${fmtMAD(item.price)}${item.combo ? ` · ${people} ${esc(people > 1 ? employeePick('personnes', 'people', 'أشخاص') : employeePick('personne', 'person', 'شخص'))}` : ''}</p>
      ${blocks.map((b) => svComboBlockHTML(b, false)).join('')}
      ${missing.length ? `<p class="fml-miss">${esc(employeePick('À choisir', 'To choose', 'للاختيار'))} : ${missing.slice(0, 2).map((m) => esc(say(m))).join(', ')}${missing.length > 2 ? ` · +${missing.length - 2}` : ''}</p>` : ''}
      <div class="fml-foot">
        <button type="button" class="td-btn ghost" id="fml-cancel">${esc(employeePick('Annuler', 'Cancel', 'إلغاء'))}</button>
        <button type="button" class="td-btn primary" id="cmb-confirm"${missing.length ? ' disabled' : ''}>${EMPLOYEE_TRANSLATIONS.word(employeeLanguage, 'btn_add')} · ${fmtMAD(item.price + C.comboExtra(item, ctx, state))}</button>
      </div>`;
  };
  body.onclick = (e) => {
    const less = e.target.closest('[data-cmb-less]'), chip = e.target.closest('[data-cmb]');
    if (less) { if (C.comboLess(state, less.dataset.cmbLess, less.dataset.cmbId)) paint(); return; }
    if (chip) { if (C.comboTap(item, ctx, state, chip.dataset.cmb, chip.dataset.cmbId)) paint(); return; }
    if (!e.target.closest('#cmb-confirm') || !tableId || C.comboMissing(C.comboBlocks(item, ctx, state)).length) return;
    svComboLines(item, ctx, state).forEach((line) => svAddLine(tableId, line));
    markDirty(tableId);
    renderMenu();
    renderCartBar();
    toast(employeePick(`${item.name} ajouté`, `${item.name} added`, `تمت إضافة ${item.name}`));
    closeFormulaSheet();
  };
  paint();
  $('#formula-modal').classList.add('is-open');
}

/* Le combo en lignes de la table : le menu, puis chaque plat suivi de ses choix. */
function svComboLines(item, ctx, state) {
  const C = svCombos();
  const formulaUid = 'fml-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 6);
  const optsOf = (picks) => picks.map((p) => ({ group: p.g, label: p.cn, price: p.p }));
  const line = (more) => Object.assign({ uid: newLineUid(), qty: 1, sentQty: 0, note: '', formulaUid, formulaName: item.name, sourceLocal: true }, more, { optsSig: optsSig(more.opts) });
  const price = Math.round((item.price + C.comboExtra(item, ctx, state)) * 100) / 100;
  return [line({ id: item.id, name: item.name, kind: 'formula', price, basePrice: item.price, unitPrice: price, opts: optsOf(C.comboOwnPicks(item, ctx, state)) })]
    .concat(C.comboParts(item, ctx, state, formulaUid).map((p) => line({
      id: p.item.id, name: p.item.name, kind: 'formula-part', price: 0, basePrice: 0, unitPrice: 0, station: p.item.station || '',
      slotLabel: p.slotLabel, formulaSlotId: p.formulaSlotId, lineId: p.lineId, opts: optsOf(p.picks),
    })));
}
/* La feuille de paiement encaisse la note qu'elle a montrée (22 déc. 2026).
   Le montant et la visite étaient relus à « Confirmer » / « Fermer ». Si la
   caisse soldait la table et qu'une nouvelle tablée s'installait pendant que le
   client payait, le téléphone relisait la salle et enregistrait la note de la
   NOUVELLE tablée, entière, comme payée. L'ouverture retient ce qui est à
   l'écran ; si la visite ou le total n'est plus le même, rien ne part.
   tools/serveur-pay-sheet-bill-browser-test.mjs. */
function svPaySeen(id) {
  svPaySeen.bill = !tables[id] ? null : { id: String(id), visit: serviceTableSessions.get(id) || '', cents: Math.round(getTableTotal(id) * 100) };
}
/* Vrai si la note de la table n'est plus celle de la feuille ouverte : la feuille
   se ferme, la table reste due, et le téléphone dit pourquoi. */
function svBillMoved(id, method) {
  const seen = svPaySeen.bill;
  if (!seen || seen.id !== String(id)) return false;
  const visit = serviceTableSessions.get(id) || '';
  const sameVisit = !seen.visit || !visit || seen.visit === visit;
  if (sameVisit && seen.cents === Math.round(getTableTotal(id) * 100)) return false;
  svPaySeen.bill = null;
  if (method === 'cash') closeCashModal({ tableId: id });
  if (tables[id] && tables[id].status === 'ka-tkhdam') svSetTable(id, { status: 'bgha-ykhlass' });
  if (currentTab === 'tables') renderTables();
  if (activeTableId === id) renderTableDetail();
  svBillChangedToast(id, method);
  try { pollServiceSync(); } catch (_) {}
  return true;
}
function svBillChangedToast(tableId, method) {
  if (method === 'card') {
    // Le terminal a pu débiter la carte avant le refus : la repasser la débiterait deux fois.
    toast(employeePick(
      `Table ${tableId} · la note a changé. La carte a pu être débitée : ne la repassez pas, vérifiez le ticket du terminal avant de réessayer`,
      `Table ${tableId} · the bill changed. The card may already have been charged: do not run it again, check the terminal slip before retrying`,
      `الطاولة ${tableId} · تغيّرت الفاتورة. ربما خُصم المبلغ من البطاقة: لا تمرّرها مجدداً، تحقّق من وصل الجهاز قبل إعادة المحاولة`,
    ), 9000);
  } else {
    toast(employeePick(
      `Table ${tableId} · la note a changé, vérifiez le total puis réessayez`,
      `Table ${tableId} · the bill changed, check the total then try again`,
      `الطاولة ${tableId} · تغيّرت الفاتورة، تحقّق من المجموع ثم أعد المحاولة`,
    ), 6000);
  }
}
/* Ce que la cuisine a accepté mais que la file relue ne montre pas encore (22 déc. 2026). La ligne de ce téléphone le
   garde (`unread`, écrit par l'accord de « Lancer »), sinon la table se vidait jusqu'à la relecture : « Aucun article »,
   plus d'« Encaisser », et des plats ressaisis en double. Dès que la commande est lue, ou qu'une relecture partie après
   l'accord (`asked`) a répondu, la file fait foi et la part envoyée quitte la ligne : elle n'est pas comptée deux fois.
   `settled` : les commandes qu'un paiement partiel vient de solder, parties elles aussi. */
function svShedReadLines(tableId, asked, settled) {
      let shed = false;
      (tableOrders[tableId] || []).forEach((line) => {
        if (!line || !Array.isArray(line.unread) || !line.unread.length) return;
        const waiting = line.unread.filter((u) => !(serviceOrderStatus.has(u.order) || (settled || []).includes(u.order) || Number(asked) > Number(u.at)));
        if (waiting.length === line.unread.length) return;
        const read = line.unread.reduce((n, u) => n + u.qty, 0) - waiting.reduce((n, u) => n + u.qty, 0);
        line.unread = waiting; shed = true;
        line.qty = Math.max(0, (Number(line.qty) || 0) - read);
        line.sentQty = Math.min(line.qty, Math.max(0, (Number(line.sentQty) || 0) - read));
        /* Un lot en vol compte à partir de l'ancien « déjà envoyé » : sans ce report, son accord marquerait envoyé un plat tapé depuis. */
        const pending = svReadPending(tableId);
        if (pending && pending.baseSentQty && pending.baseSentQty[line.uid]) { pending.baseSentQty[line.uid] = Math.max(0, pending.baseSentQty[line.uid] - read); svWritePending(tableId, pending); }
      });
      if (shed) svSaveDrafts();
    }
