/* Page métier · restaurants et cafés (Kiwi Pro). */
const G = {
  fr: ['/fr/guides/logiciel-caisse-restaurant-maroc/', '/fr/guides/calcul-food-cost-restaurant/', '/fr/guides/gestion-stock-restaurant/', '/fr/fonctionnalites/orderpro/'],
  en: ['/en/guides/restaurant-pos-software-morocco/', '/en/guides/restaurant-food-cost/', '/en/guides/restaurant-inventory-management/', '/en/features/orderpro/'],
  ar: ['/ar/guides/برنامج-كاشير-للمطعم-في-المغرب/', '/ar/guides/حساب-تكلفة-الطعام-للمطعم/', '/ar/guides/إدارة-مخزون-المطعم/', '/ar/features/orderpro/'],
};

export default {
  // Les rangées se montrent en figures dessinées (tools/site-figures.mjs).
  figures: ['salle', 'cuisine', 'qr'],
  shots: { hero: 'resto-ticket', rows: [['resto-salle', '0% 20%', 1.45], ['resto-cuisine', '0% 27.5%', 1.84, 'gutter'], 'orderpro-sheet'] },
  fr: {
    meta: {
      title: 'Caisse restaurant au Maroc : salle, cuisine, QR · Kiwi',
      description: 'Caisse restaurant et café : plan de salle, commandes serveurs, bons cuisine par poste, carte QR, addition partagée. Hors ligne. Kiwi Pro, 399 MAD/mois.',
    },
    name: 'Restaurants et cafés',
    card: 'Plan de salle, serveurs, cuisine, carte QR et recettes au coût matière.',
    eyebrow: 'Caisse restaurant et café',
    h1: 'La caisse restaurant qui tient la salle et la cuisine.',
    deck: 'Le plan de salle sous les yeux, les commandes des serveurs qui arrivent au bon poste, la carte QR sur le téléphone du client et l’addition qui se partage sans calcul. Même quand Internet coupe en plein service.',
    heroAlt: 'La caisse Kiwi en vente à emporter : la carte par catégories et le ticket en cours, prêt à partir en cuisine.',
    dayTitle: 'Un service, du fond de caisse à la clôture.',
    day: [
      ['08:00', 'Ouverture', 'Le fond de caisse est compté, chaque employé pointe avec son code.'],
      ['12:30', 'Le coup de feu', 'Les serveurs commandent depuis leur téléphone, chaque plat part au poste qui le prépare.'],
      ['15:00', 'Entre deux services', 'Un plat épuisé sort de la carte QR, le stock des ingrédients est à jour.'],
      ['23:30', 'Clôture', 'On compte la caisse, Kiwi montre l’écart, le rapport du jour est prêt.'],
    ],
    rows: [
      {
        title: 'La salle, table par table.',
        body: 'Chaque table dit où elle en est : libre, à commander, en cours, addition. Le serveur prend la commande à table, la caisse la voit aussitôt.',
        alt: 'Plan de salle avec la salle et la terrasse, et le ticket de la table à droite.',
        points: [
          ['resto.waiter', '<b>Commande du serveur :</b> elle part en cuisine, ou attend que la caisse la valide si vous le préférez.'],
          ['op.split', '<b>Addition partagée</b> par article ou en parts égales, sans calcul à la main.'],
          ['resto.reopen', '<b>Table rouverte :</b> le serveur voit ce qui a déjà été payé, pas une addition vide.'],
        ],
      },
      {
        title: 'La cuisine reçoit juste.',
        body: 'Le ticket part au bon poste, et une erreur se corrige sans semer la confusion derrière le passe.',
        alt: 'L’écran cuisine : la commande de la table 9 vient d’arriver, celle de la table 4 est signalée en retard.',
        points: [
          ['resto.void', '<b>Plat annulé après l’envoi :</b> un bon « ANNULÉ » sort sur le seul poste qui le cuisine.'],
          ['resto.recall', '<b>Bon clôturé par erreur</b> sur l’écran cuisine : il revient en préparation.'],
          ['stock.recipes', '<b>Fiche recette par plat,</b> avec son coût matière calculé depuis vos ingrédients.'],
          ['resto.prep', '<b>À préparer demain :</b> une quantité par article, avec sa fourchette, calculée sur vos ventes.'],
        ],
      },
      {
        title: 'La carte sur le téléphone du client.',
        body: 'OrderPro met votre carte derrière un QR par table. Le client commande sans application, l’équipe garde la main.',
        alt: 'Un cappuccino ouvert sur OrderPro : le client choisit le sucre, le lait et l’intensité, puis l’ajoute à sa commande.',
        points: [
          ['op.qr', '<b>Un QR par table :</b> le client scanne et commande, sans rien installer.'],
          ['op.inbox', '<b>La commande arrive à la caisse,</b> un membre de l’équipe l’accepte, puis elle part en cuisine.'],
          ['op.langs', '<b>Carte en français, en anglais et en arabe,</b> et dans d’autres langues si vous les publiez.'],
        ],
      },
    ],
    also: [
      ['event_available', 'Lien de réservation', 'Des créneaux calculés depuis vos tables et vos horaires.', 'op.booking'],
      ['schedule', 'Pointage et paie', 'Chaque employé pointe avec son code, les heures descendent dans la paie, une seule fois.', 'resto.hours'],
      ['wifi_off', 'Hors ligne', 'Sans Internet, la caisse encaisse et imprime. Tout remonte au retour du réseau.', 'caisse.offline'],
      ['tablet_mac', 'Caisse sur iPad', 'L’iPad envoie le ticket, le pont du comptoir l’imprime.', 'caisse.cloudprint'],
      ['inventory_2', 'Stock des ingrédients', 'Chaque plat vendu sort les ingrédients de sa recette.', 'stock.sale'],
      ['block', 'Plat épuisé', 'Retiré de la carte QR, au besoin jusqu’à une heure précise.', 'op.soldout'],
    ],
    planWhy: 'Le plan de salle, les serveurs, l’écran cuisine, OrderPro et l’équipe sont dans Kiwi Pro.',
    faq: [
      ['Les serveurs ont-ils besoin d’une tablette ?', 'Non. Ils prennent les commandes depuis leur téléphone, dans le navigateur. Si vous le souhaitez, chaque commande attend la validation de la caisse avant de partir en cuisine.'],
      ['Peut-on garder nos imprimantes de cuisine ?', 'Oui. Kiwi imprime sur les imprimantes thermiques que vous avez déjà, en Bluetooth, en USB ou par le petit programme Kiwi de l’ordinateur du comptoir, et chaque plat part au poste qui le prépare.'],
      ['La commande QR se paie-t-elle en ligne ?', 'Non. Le client commande depuis la table et paie comme d’habitude, à table ou au comptoir. Le prix vient toujours de votre carte publiée, jamais du téléphone.'],
      ['Et si Internet coupe pendant le service ?', 'La caisse continue d’encaisser et d’imprimer. Les ventes attendent dans l’appareil et remontent dès que le réseau revient.'],
    ],
    related: [[G.fr[0], 'Guide : choisir un logiciel de caisse restaurant au Maroc'], [G.fr[1], 'Guide : calculer le food cost'], [G.fr[2], 'Guide : gérer le stock d’un restaurant'], [G.fr[3], 'OrderPro, la commande par QR code']],
    cta: { title: 'Essayez Kiwi pendant un vrai service.', body: '15 jours gratuits, sur vos tablettes et vos imprimantes. Sans engagement.' },
  },
  en: {
    meta: {
      title: 'Restaurant POS in Morocco: floor plan, kitchen, QR · Kiwi',
      description: 'Restaurant and café till: floor plan, waiter orders, kitchen tickets by station, QR menu and split bills. Works offline. Kiwi Pro, 399 MAD a month.',
    },
    name: 'Restaurants and cafés',
    card: 'Floor plan, waiters, kitchen, QR menu and recipes at food cost.',
    eyebrow: 'Restaurant and café POS',
    h1: 'The restaurant till that runs the floor and the kitchen.',
    deck: 'The floor plan in front of you, waiter orders reaching the right station, the QR menu on the guest’s phone and bills that split without maths. Even when the internet drops mid-service.',
    heroAlt: 'The Kiwi till on a takeaway sale: the menu by category and the open ticket, ready to go to the kitchen.',
    dayTitle: 'One service, from the float to closing.',
    day: [
      ['08:00', 'Opening', 'The float is counted, each employee clocks in with their code.'],
      ['12:30', 'The rush', 'Waiters order from their phones, each dish goes to the station that cooks it.'],
      ['15:00', 'Between services', 'A sold-out dish leaves the QR menu, ingredient stock is up to date.'],
      ['23:30', 'Closing', 'You count the till, Kiwi shows the gap, the day report is ready.'],
    ],
    rows: [
      {
        title: 'The floor, table by table.',
        body: 'Every table shows where it stands: free, to order, in progress, bill. The waiter orders at the table and the till sees it at once.',
        alt: 'Floor plan with the dining room and terrace, the table’s ticket on the right.',
        points: [
          ['resto.waiter', '<b>Waiter orders</b> go straight to the kitchen, or wait for the till to approve them if you prefer.'],
          ['op.split', '<b>Split bills</b> by item or in equal shares, with no maths by hand.'],
          ['resto.reopen', '<b>Reopened table:</b> the waiter sees what has already been paid, not an empty bill.'],
        ],
      },
      {
        title: 'The kitchen gets it right.',
        body: 'Each ticket goes to the right station, and a mistake gets fixed without confusion at the pass.',
        alt: 'The kitchen screen: table 9’s order has just come in, table 4’s is flagged as late.',
        points: [
          ['resto.void', '<b>Dish cancelled after sending:</b> a “CANCELLED” slip prints at the one station that cooks it.'],
          ['resto.recall', '<b>Ticket closed by mistake</b> on the kitchen screen: it goes back into preparation.'],
          ['stock.recipes', '<b>A recipe card per dish,</b> with its food cost worked out from your ingredients.'],
          ['resto.prep', '<b>Tomorrow’s prep list:</b> a quantity per item, with its range, worked out from your sales.'],
        ],
      },
      {
        title: 'The menu on the guest’s phone.',
        body: 'OrderPro puts your menu behind a QR per table. Guests order with no app, your team stays in charge.',
        alt: 'A cappuccino opened in OrderPro: the guest picks sugar, milk and strength, then adds it to the order.',
        points: [
          ['op.qr', '<b>A QR per table:</b> the guest scans and orders, nothing to install.'],
          ['op.inbox', '<b>The order lands at the till,</b> a team member accepts it, then it goes to the kitchen.'],
          ['op.langs', '<b>Menu in French, English and Arabic,</b> and other languages if you publish them.'],
        ],
      },
    ],
    also: [
      ['event_available', 'Booking link', 'Time slots worked out from your tables and opening hours.', 'op.booking'],
      ['schedule', 'Time clock and payroll', 'Each employee clocks in with a code, hours flow into payroll, once.', 'resto.hours'],
      ['wifi_off', 'Offline', 'Without internet the till sells and prints. Everything goes up when the network returns.', 'caisse.offline'],
      ['tablet_mac', 'Till on iPad', 'The iPad sends the ticket, the counter bridge prints it.', 'caisse.cloudprint'],
      ['inventory_2', 'Ingredient stock', 'Each dish sold takes its recipe’s ingredients out of stock.', 'stock.sale'],
      ['block', 'Sold out', 'Removed from the QR menu, until a set time if you like.', 'op.soldout'],
    ],
    planWhy: 'Floor plan, waiters, kitchen screen, OrderPro and staff tools are in Kiwi Pro.',
    faq: [
      ['Do waiters need a tablet?', 'No. They take orders on their own phone, in the browser. If you like, each order waits for the till’s approval before it goes to the kitchen.'],
      ['Can we keep our kitchen printers?', 'Yes. Kiwi prints on the thermal printers you already have, over Bluetooth, USB or the small Kiwi program on the counter computer, and each dish goes to the station that cooks it.'],
      ['Is the QR order paid online?', 'No. Guests order from the table and pay as usual, at the table or the counter. The price always comes from your published menu, never from the phone.'],
      ['What if the internet drops during service?', 'The till keeps selling and printing. Sales wait on the device and go up as soon as the network is back.'],
    ],
    related: [[G.en[0], 'Guide: choosing restaurant POS software in Morocco'], [G.en[1], 'Guide: working out food cost'], [G.en[2], 'Guide: restaurant inventory management'], [G.en[3], 'OrderPro, QR code ordering']],
    cta: { title: 'Try Kiwi during a real service.', body: '15 days free, on your tablets and printers. No commitment.' },
  },
  ar: {
    meta: {
      title: 'كاشير المطاعم في المغرب: القاعة، المطبخ، قائمة QR · Kiwi',
      description: 'كاشير للمطاعم والمقاهي: مخطط القاعة، طلبات النوادل، أوراق المطبخ حسب القسم، قائمة QR وتقسيم الحساب. يشتغل حتى دون إنترنت. Kiwi Pro بـ399 درهم في الشهر.',
    },
    name: 'المطاعم والمقاهي',
    card: 'مخطط القاعة، النوادل، المطبخ، قائمة QR والوصفات بتكلفتها.',
    eyebrow: 'كاشير المطاعم والمقاهي',
    h1: 'كاشير المطعم الذي يضبط القاعة والمطبخ.',
    deck: 'مخطط القاعة أمام عينيك، وطلبات النوادل تصل إلى القسم المعني، وقائمة QR في هاتف الزبون، والحساب يُقسَّم دون عمليات حسابية. حتى حين ينقطع الإنترنت في عزّ الخدمة.',
    heroAlt: 'كاشير Kiwi في طلب للأخذ: القائمة حسب الأصناف، والتذكرة مفتوحة وجاهزة للذهاب إلى المطبخ.',
    dayTitle: 'خدمة كاملة، من فتح الصندوق إلى إغلاقه.',
    day: [
      ['08:00', 'الافتتاح', 'يُحسب رصيد الصندوق، وكل موظف يسجّل حضوره برمزه.'],
      ['12:30', 'وقت الذروة', 'النوادل يطلبون من هواتفهم، وكل طبق يذهب إلى القسم الذي يحضّره.'],
      ['15:00', 'بين خدمتين', 'الطبق الذي نفد يخرج من قائمة QR، ومخزون المكونات محيَّن.'],
      ['23:30', 'الإغلاق', 'تُعدّ النقود، ويُظهر Kiwi الفارق، وتقرير اليوم جاهز.'],
    ],
    rows: [
      {
        title: 'القاعة، طاولة بطاولة.',
        body: 'كل طاولة تقول أين وصلت: فارغة، في انتظار الطلب، قيد الخدمة، الحساب. النادل يأخذ الطلب عند الطاولة، والكاشير يراه في اللحظة نفسها.',
        alt: 'مخطط القاعة والتراس، وتذكرة الطاولة على الجانب.',
        points: [
          ['resto.waiter', '<b>طلب النادل</b> يذهب مباشرة إلى المطبخ، أو ينتظر مصادقة الكاشير إن فضّلت ذلك.'],
          ['op.split', '<b>تقسيم الحساب</b> حسب الأطباق أو بالتساوي، دون حساب باليد.'],
          ['resto.reopen', '<b>طاولة أُعيد فتحها:</b> يرى النادل ما سبق أداؤه، لا حسابا فارغا.'],
        ],
      },
      {
        title: 'المطبخ يتوصّل بالصحيح.',
        body: 'تذهب التذكرة إلى القسم الصحيح، ويُصحَّح الخطأ دون أن يربك من في المطبخ.',
        alt: 'شاشة المطبخ: طلب الطاولة 9 وصل للتو، وطلب الطاولة 4 ظاهر عليه أنه متأخر.',
        points: [
          ['resto.void', '<b>طبق أُلغي بعد إرساله:</b> تخرج ورقة «ملغى» في القسم الذي يطبخه وحده.'],
          ['resto.recall', '<b>طلب أُغلق خطأ</b> على شاشة المطبخ: يعود إلى التحضير.'],
          ['stock.recipes', '<b>بطاقة وصفة لكل طبق،</b> وتكلفة مكوناته محسوبة من أثمنة مشترياتك.'],
          ['resto.prep', '<b>ما يجب تحضيره غدا:</b> كمية لكل منتج مع هامشها، محسوبة من مبيعاتك.'],
        ],
      },
      {
        title: 'القائمة في هاتف الزبون.',
        body: 'يضع OrderPro قائمتك خلف رمز QR لكل طاولة. يطلب الزبون دون تطبيق، ويبقى القرار لفريقك.',
        alt: 'كابتشينو مفتوح في OrderPro: يختار الزبون السكر ونوع الحليب ودرجة التركيز، ثم يضيفه إلى طلبه.',
        points: [
          ['op.qr', '<b>رمز QR لكل طاولة:</b> يمسحه الزبون ويطلب دون تثبيت أي شيء.'],
          ['op.inbox', '<b>الطلب يصل إلى الكاشير،</b> يقبله أحد أفراد الفريق، ثم يذهب إلى المطبخ.'],
          ['op.langs', '<b>القائمة بالعربية والفرنسية والإنجليزية،</b> وبلغات أخرى إن نشرت ترجمتها.'],
        ],
      },
    ],
    also: [
      ['event_available', 'رابط الحجز', 'مواعيد تُحسب من طاولاتك وأوقات عملك.', 'op.booking'],
      ['schedule', 'الحضور والأجور', 'كل موظف يسجّل حضوره برمزه، والساعات تنتقل إلى الأجور مرة واحدة.', 'resto.hours'],
      ['wifi_off', 'دون إنترنت', 'دون إنترنت، يبيع الكاشير ويطبع. وكل شيء يصعد حين تعود الشبكة.', 'caisse.offline'],
      ['tablet_mac', 'الكاشير على الآيباد', 'الآيباد يرسل التذكرة، وبرنامج Kiwi الصغير في الكونطوار يطبعها.', 'caisse.cloudprint'],
      ['inventory_2', 'مخزون المكونات', 'كل طبق يُباع يُخرج مكونات وصفته من المخزون.', 'stock.sale'],
      ['block', 'طبق نفد', 'يُسحب من قائمة QR، وإن شئت إلى ساعة محددة.', 'op.soldout'],
    ],
    planWhy: 'مخطط القاعة والنوادل وشاشة المطبخ وOrderPro وأدوات الفريق كلها في Kiwi Pro.',
    faq: [
      ['هل يحتاج النوادل إلى لوحة إلكترونية؟', 'لا. يأخذون الطلبات من هواتفهم في المتصفح. وإن شئت، ينتظر كل طلب مصادقة الكاشير قبل أن يذهب إلى المطبخ.'],
      ['هل نحتفظ بطابعات المطبخ التي عندنا؟', 'نعم. يطبع Kiwi على طابعاتك الحرارية الحالية عبر البلوتوث أو USB أو برنامج Kiwi الصغير على حاسوب الكونطوار، وكل طبق يذهب إلى القسم الذي يحضّره.'],
      ['هل يُدفع طلب QR عبر الإنترنت؟', 'لا. يطلب الزبون من الطاولة ويدفع كالمعتاد، عند الطاولة أو في الكونطوار. والثمن يأتي دائما من قائمتك المنشورة، لا من الهاتف.'],
      ['وإذا انقطع الإنترنت أثناء الخدمة؟', 'يواصل الكاشير البيع والطباعة. تبقى المبيعات في الجهاز وتصعد بمجرد عودة الشبكة.'],
    ],
    related: [[G.ar[0], 'دليل: اختيار برنامج كاشير للمطعم في المغرب'], [G.ar[1], 'دليل: حساب تكلفة الطعام'], [G.ar[2], 'دليل: إدارة مخزون المطعم'], [G.ar[3], 'OrderPro، الطلب عبر رمز QR']],
    cta: { title: 'جرّب Kiwi خلال خدمة حقيقية.', body: '15 يوما مجانا، على لوحاتك وطابعاتك. بلا التزام.' },
  },
};
