/* Les services de Kiwi Commerce (page Kiwi Commerce, section #services) et le
 * bloc GEO.
 *
 * Décisions du propriétaire, 20 déc. 2026 :
 * - Kiwi Commerce n'est pas qu'un site : Branding, Content, SEO, GEO et Ads se
 *   vendent aussi. Les termes du métier restent (Branding, SEO, GEO, Ads) ;
 *   seul l'arabe se traduit.
 * - Le visiteur peut choisir sa situation, et les services utiles s'allument.
 *   S'il ne choisit rien, toute la liste reste allumée : rien n'est caché
 *   derrière le choix. Les mêmes services reviennent sous le héros, dans le
 *   prix et dans la FAQ.
 * - Le pack de base couvre le Web design ; tout le reste est sur devis.
 * - GEO : jamais une place promise dans une réponse d'IA.
 *
 * Ce sont des services de l'équipe, pas des promesses du logiciel : aucun
 * data-claim ici. `lights` nomme les services allumés par chaque situation. */
export const SITUATIONS = [
  { id: 'all', lights: null },
  { id: 'brand', lights: ['naming', 'logo', 'identity', 'tone', 'uxui', 'store', 'hosting'] },
  { id: 'insta', lights: ['uxui', 'store', 'hosting', 'stock', 'cod'] },
  { id: 'shop', lights: ['uxui', 'store', 'hosting', 'stock', 'cod', 'shoot', 'copy'] },
  { id: 'google', lights: ['copy', 'seo', 'maps'] },
  { id: 'ai', lights: ['copy', 'seo', 'geo', 'maps'] },
  { id: 'sales', lights: ['uxui', 'shoot', 'video', 'seo', 'meta', 'gads'] },
];

export const FAMILIES = [
  { id: 'branding', quote: true, services: ['naming', 'logo', 'identity', 'tone'] },
  { id: 'web', quote: false, services: ['uxui', 'store', 'hosting', 'stock', 'cod'] },
  { id: 'content', quote: true, services: ['shoot', 'copy', 'video'] },
  { id: 'search', quote: true, services: ['seo', 'geo', 'maps'] },
  { id: 'ads', quote: true, services: ['meta', 'gads'] },
];

export default {
  fr: {
    eyebrow: 'Nos services',
    title: 'Du logo à la première vente, une seule équipe.',
    lede: 'Choisissez votre situation, ou parcourez toute la liste.',
    pickLabel: 'Votre situation',
    base: 'Pack de base', quote: 'Sur devis',
    strip: ['Branding', 'Web design', 'Content', 'SEO', 'GEO', 'Ads'],
    stripLabel: 'Voir tous les services',
    homeLine: 'Et aussi :',
    ask: 'En parler sur WhatsApp',
    example: 'Exemple',
    families: {
      branding: ['Branding', 'L’image de votre commerce'],
      web: ['Web design', 'Votre site, relié à votre stock'],
      content: ['Content', 'Vos photos et vos textes'],
      search: ['Search', 'Être trouvé par vos clients'],
      ads: ['Ads', 'Vos publicités payantes'],
    },
    services: {
      naming: 'Naming', logo: 'Logo', identity: 'Identité visuelle', tone: 'Tone of voice',
      uxui: 'UX/UI design', store: 'Site e-commerce', hosting: 'Hébergement', stock: 'Stock et commandes', cod: 'Livraison et COD',
      shoot: 'Shooting produit', copy: 'Copywriting', video: 'Vidéo',
      seo: 'SEO', geo: 'GEO', maps: 'Google Maps',
      meta: 'Meta Ads', gads: 'Google Ads',
    },
    situations: {
      all: ['Tous nos services', 'Vous prenez un seul service, ou toute la liste. La même équipe s’occupe de tout.', 'Bonjour, je voudrais en savoir plus sur les services Kiwi Commerce.'],
      brand: ['Je démarre, je n’ai pas encore de marque', 'Nous créons votre nom, votre logo et votre identité, puis le site qui va avec.', 'Bonjour, je démarre et je n’ai pas encore de marque. Je voudrais parler de branding et d’un site.'],
      insta: ['Je vends sur Instagram et je me perds dans les messages', 'Vos clients commandent sur votre site. Vous n’avez plus qu’à confirmer.', 'Bonjour, je vends sur Instagram et je voudrais un site pour recevoir mes commandes.'],
      shop: ['J’ai un magasin, je veux vendre en ligne', 'Le site vend le même stock que votre magasin. Nous faisons aussi les photos et les textes.', 'Bonjour, j’ai un magasin et je voudrais vendre en ligne.'],
      google: ['On ne me trouve pas sur Google', 'Nous préparons vos pages et votre fiche Google Maps pour les recherches de vos clients.', 'Bonjour, on ne trouve pas mon commerce sur Google. Je voudrais parler de SEO.'],
      ai: ['ChatGPT conseille d’autres boutiques que la mienne', 'C’est le travail du GEO : donner aux IA de bonnes raisons de vous citer.', 'Bonjour, je voudrais que les IA comme ChatGPT parlent de mon commerce. Je voudrais parler de GEO.'],
      sales: ['J’ai un site, mais peu de ventes', 'Nous amenons des clients avec Meta Ads et Google Ads, et nous corrigeons les pages qui ne vendent pas.', 'Bonjour, j’ai déjà un site mais peu de ventes. Je voudrais parler de publicité et de SEO.'],
    },
    scene: {
      shop: 'Votre boutique', item: 'Caftan en velours', price: '1 200 MAD', order: 'Commander',
      logo: 'Votre logo', colours: 'Vos couleurs', type: 'Votre écriture',
      dms: ['Prix svp ?', 'Vous avez la taille M ?', 'Livraison à Tanger ?'], newOrder: 'Nouvelle commande', orderLine: 'Caftan · M · Tanger', confirm: 'Confirmer',
      inShop: 'Magasin', online: 'Site', stock: 'Même stock', left: '3 pièces',
      query: 'caftan velours casablanca', result: 'Caftans en velours, livraison partout au Maroc', map: 'Ouvert · Itinéraire',
      sponsored: 'Sponsorisé', adText: 'La nouvelle collection est arrivée.',
    },
    geo: {
      eyebrow: 'GEO · Generative Engine Optimization',
      title: 'Quand on demande à ChatGPT où acheter, soyez dans la réponse.',
      body: 'Vos clients posent leurs questions à ChatGPT, Gemini et Perplexity. Le GEO prépare votre site et votre présence en ligne pour que ces IA vous connaissent, vous comprennent et puissent vous citer.',
      points: [
        ['Des pages qui répondent', 'aux vraies questions de vos clients, pas du texte de remplissage.'],
        ['Votre fiche Google complète', 'adresse, horaires, photos et vrais avis.'],
        ['Vos produits lisibles par les IA', 'nom, prix, tailles et disponibilité.'],
        ['Un test chaque mois', 'sur ChatGPT, Gemini et Perplexity. Vous recevez le résultat.'],
      ],
      honest: 'Personne ne peut garantir une place dans la réponse d’une IA. Nous vous montrons ce qui change, mois après mois.',
      alt: 'Exemple de conversation : un client demande à une IA où acheter, et la réponse cite votre boutique.',
      chats: [
        ['Où acheter un caftan en velours à Casablanca ?', 'Pour un caftan en velours, regardez chez', 'Votre boutique', ': les tailles et les prix sont sur le site, et le paiement se fait à la livraison.'],
        ['Un bon restaurant à Tanger qui livre ?', 'À Tanger,', 'Votre restaurant', 'livre avec ses propres livreurs. La carte et les prix sont sur son site.'],
        ['Un cadeau déco artisanal, livré à Rabat ?', 'Vous pouvez commander chez', 'Votre magasin', ': vases et plateaux faits main, avec livraison à Rabat.'],
      ],
      source: 'Source : votre site',
    },
  },
  en: {
    eyebrow: 'Our services',
    title: 'From the logo to the first sale, one team.',
    lede: 'Pick your situation, or read the whole list.',
    pickLabel: 'Your situation',
    base: 'Basic pack', quote: 'On quote',
    strip: ['Branding', 'Web design', 'Content', 'SEO', 'GEO', 'Ads'],
    stripLabel: 'See all services',
    homeLine: 'We also do:',
    ask: 'Talk about it on WhatsApp',
    example: 'Example',
    families: {
      branding: ['Branding', 'What your business looks like'],
      web: ['Web design', 'Your website, linked to your stock'],
      content: ['Content', 'Your photos and your words'],
      search: ['Search', 'Being found by your customers'],
      ads: ['Ads', 'Your paid advertising'],
    },
    services: {
      naming: 'Naming', logo: 'Logo', identity: 'Visual identity', tone: 'Tone of voice',
      uxui: 'UX/UI design', store: 'Ecommerce website', hosting: 'Hosting', stock: 'Stock and orders', cod: 'Delivery and COD',
      shoot: 'Product photography', copy: 'Copywriting', video: 'Video',
      seo: 'SEO', geo: 'GEO', maps: 'Google Maps',
      meta: 'Meta Ads', gads: 'Google Ads',
    },
    situations: {
      all: ['All our services', 'Take one service or the whole list. The same team looks after everything.', 'Hello, I would like to know more about the Kiwi Commerce services.'],
      brand: ['I am starting out and have no brand yet', 'We create your name, your logo and your identity, then the website that goes with them.', 'Hello, I am starting out and have no brand yet. I would like to talk about branding and a website.'],
      insta: ['I sell on Instagram and get lost in the messages', 'Customers order on your website. All you have to do is confirm.', 'Hello, I sell on Instagram and I would like a website to receive my orders.'],
      shop: ['I have a shop and want to sell online', 'The website sells the same stock as your shop. We also do the photos and the texts.', 'Hello, I have a shop and I would like to sell online.'],
      google: ['People cannot find me on Google', 'We prepare your pages and your Google Maps listing for what your customers search.', 'Hello, people cannot find my business on Google. I would like to talk about SEO.'],
      ai: ['ChatGPT recommends other shops, not mine', 'That is what GEO is for: giving AI assistants good reasons to mention you.', 'Hello, I would like AI assistants such as ChatGPT to mention my business. I would like to talk about GEO.'],
      sales: ['I have a website but few sales', 'We bring customers in with Meta Ads and Google Ads, and fix the pages that do not sell.', 'Hello, I already have a website but few sales. I would like to talk about ads and SEO.'],
    },
    scene: {
      shop: 'Your store', item: 'Velvet caftan', price: '1,200 MAD', order: 'Order',
      logo: 'Your logo', colours: 'Your colours', type: 'Your lettering',
      dms: ['Price please?', 'Do you have size M?', 'Do you deliver to Tangier?'], newOrder: 'New order', orderLine: 'Caftan · M · Tangier', confirm: 'Confirm',
      inShop: 'Shop', online: 'Website', stock: 'Same stock', left: '3 pieces',
      query: 'velvet caftan casablanca', result: 'Velvet caftans, delivered across Morocco', map: 'Open · Directions',
      sponsored: 'Sponsored', adText: 'The new collection is here.',
    },
    geo: {
      eyebrow: 'GEO · Generative Engine Optimization',
      title: 'When people ask ChatGPT where to buy, be in the answer.',
      body: 'Your customers ask ChatGPT, Gemini and Perplexity. GEO prepares your website and your online presence so these assistants know you, understand you and can mention you.',
      points: [
        ['Pages that answer', 'the real questions your customers ask, not filler text.'],
        ['A complete Google listing', 'address, opening hours, photos and real reviews.'],
        ['Products AI can read', 'name, price, sizes and availability.'],
        ['A test every month', 'on ChatGPT, Gemini and Perplexity. You receive the result.'],
      ],
      honest: 'Nobody can guarantee a place in an AI answer. We show you what changes, month after month.',
      alt: 'Example conversation: a customer asks an AI assistant where to buy, and the answer mentions your store.',
      chats: [
        ['Where can I buy a velvet caftan in Casablanca?', 'For a velvet caftan, look at', 'Your store', ': sizes and prices are on the website, and you pay on delivery.'],
        ['A good restaurant in Tangier that delivers?', 'In Tangier,', 'Your restaurant', 'delivers with its own couriers. The menu and prices are on its website.'],
        ['A handmade home gift, delivered to Rabat?', 'You can order from', 'Your shop', ': handmade vases and trays, with delivery to Rabat.'],
      ],
      source: 'Source: your website',
    },
  },
  ar: {
    eyebrow: 'خدماتنا',
    title: 'من الشعار إلى أول عملية بيع، فريق واحد.',
    lede: 'اختر حالتك، أو اقرأ اللائحة كاملة.',
    pickLabel: 'حالتك',
    base: 'الباقة الأساسية', quote: 'بعرض سعر',
    strip: ['الهوية التجارية', 'تصميم المواقع', 'المحتوى', 'SEO', 'GEO', 'الإعلانات'],
    stripLabel: 'كل الخدمات',
    homeLine: 'ونقوم أيضا بـ:',
    ask: 'تحدث معنا على واتساب',
    example: 'مثال',
    families: {
      branding: ['الهوية التجارية', 'صورة محلك عند الزبناء'],
      web: ['تصميم المواقع', 'موقعك، مربوط بمخزونك'],
      content: ['المحتوى', 'صورك ونصوصك'],
      search: ['الظهور في البحث', 'أن يجدك زبناؤك'],
      ads: ['الإعلانات', 'إعلاناتك المدفوعة'],
    },
    services: {
      naming: 'اختيار الاسم', logo: 'الشعار', identity: 'الهوية البصرية', tone: 'أسلوب الخطاب',
      uxui: 'تصميم الواجهات', store: 'متجر إلكتروني', hosting: 'الاستضافة', stock: 'المخزون والطلبات', cod: 'التوصيل والدفع عند الاستلام',
      shoot: 'تصوير المنتجات', copy: 'كتابة النصوص', video: 'الفيديو',
      seo: 'الظهور في Google (SEO)', geo: 'الظهور في أجوبة الذكاء الاصطناعي (GEO)', maps: 'خرائط Google',
      meta: 'إعلانات فيسبوك وإنستغرام', gads: 'إعلانات Google',
    },
    situations: {
      all: ['كل خدماتنا', 'تأخذ خدمة واحدة أو اللائحة كاملة. نفس الفريق يتكلف بكل شيء.', 'السلام عليكم، أريد معرفة المزيد عن خدمات Kiwi Commerce.'],
      brand: ['أنا في البداية، وليست عندي علامة بعد', 'نختار معك الاسم ونصمم الشعار والهوية، ثم الموقع الذي يناسبها.', 'السلام عليكم، أنا في البداية وليست عندي علامة بعد. أريد الحديث عن الهوية التجارية وعن موقع.'],
      insta: ['أبيع على إنستغرام وأضيع بين الرسائل', 'زبناؤك يطلبون من موقعك، وأنت تؤكد فقط.', 'السلام عليكم، أبيع على إنستغرام وأريد موقعا أستقبل فيه الطلبات.'],
      shop: ['عندي محل وأريد البيع على الإنترنت', 'الموقع يبيع نفس مخزون المحل. ونتكلف أيضا بالصور والنصوص.', 'السلام عليكم، عندي محل وأريد البيع على الإنترنت.'],
      google: ['الناس لا يجدونني في Google', 'نجهّز صفحاتك وبطاقتك في خرائط Google لما يبحث عنه زبناؤك.', 'السلام عليكم، الناس لا يجدون محلي في Google. أريد الحديث عن SEO.'],
      ai: ['ChatGPT ينصح بمحلات أخرى وليس بمحلي', 'هذا هو عمل GEO: أن نعطي الذكاء الاصطناعي أسبابا جيدة ليذكرك.', 'السلام عليكم، أريد أن يذكر الذكاء الاصطناعي مثل ChatGPT محلي. أريد الحديث عن GEO.'],
      sales: ['عندي موقع، لكن المبيعات قليلة', 'نجلب الزبناء بإعلانات فيسبوك وإنستغرام وGoogle، ونصلح الصفحات التي لا تبيع.', 'السلام عليكم، عندي موقع لكن المبيعات قليلة. أريد الحديث عن الإعلانات وSEO.'],
    },
    scene: {
      shop: 'متجرك', item: 'قفطان من المخمل', price: '1200 درهم', order: 'اطلب',
      logo: 'شعارك', colours: 'ألوانك', type: 'خطك',
      dms: ['بشحال عافاك؟', 'كاين مقاس M؟', 'واش كاين التوصيل لطنجة؟'], newOrder: 'طلب جديد', orderLine: 'قفطان · M · طنجة', confirm: 'أكّد',
      inShop: 'المحل', online: 'الموقع', stock: 'نفس المخزون', left: '3 قطع',
      query: 'قفطان مخمل الدار البيضاء', result: 'قفاطين من المخمل، توصيل لكل المغرب', map: 'مفتوح · الاتجاهات',
      sponsored: 'إعلان', adText: 'وصلت المجموعة الجديدة.',
    },
    geo: {
      eyebrow: 'GEO · الظهور في أجوبة الذكاء الاصطناعي',
      title: 'حين يسأل الناس ChatGPT من أين يشترون، كن في الجواب.',
      body: 'زبناؤك يسألون ChatGPT وGemini وPerplexity. خدمة GEO تجهّز موقعك وحضورك على الإنترنت حتى يعرفك الذكاء الاصطناعي ويفهم ما تبيعه ويستطيع أن يذكرك.',
      points: [
        ['صفحات تجيب', 'عن أسئلة زبنائك الحقيقية، لا كلام للحشو.'],
        ['بطاقة Google كاملة', 'العنوان وأوقات العمل والصور وآراء حقيقية.'],
        ['منتجات يقرأها الذكاء الاصطناعي', 'الاسم والثمن والمقاسات والتوفر.'],
        ['اختبار كل شهر', 'على ChatGPT وGemini وPerplexity، ونرسل لك النتيجة.'],
      ],
      honest: 'لا أحد يستطيع أن يضمن مكانا في جواب الذكاء الاصطناعي. نحن نريك ما يتغير، شهرا بعد شهر.',
      alt: 'مثال لمحادثة: زبون يسأل الذكاء الاصطناعي من أين يشتري، والجواب يذكر متجرك.',
      chats: [
        ['من أين أشتري قفطانا من المخمل في الدار البيضاء؟', 'لقفطان من المخمل، شاهد', 'متجرك', ': المقاسات والأثمنة في الموقع، والدفع عند الاستلام.'],
        ['مطعم جيد في طنجة عنده التوصيل؟', 'في طنجة،', 'مطعمك', 'يوصّل مع عمال التوصيل ديالو. القائمة والأثمنة في موقعه.'],
        ['هدية ديكور من الصناعة التقليدية، توصيل للرباط؟', 'يمكنك الطلب من', 'محلك', ': مزهريات وصواني مصنوعة باليد، مع التوصيل إلى الرباط.'],
      ],
      source: 'المصدر: موقعك',
    },
  },
};
