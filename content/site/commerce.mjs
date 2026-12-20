/* Page Kiwi Commerce : le service de Kiwi qui crée, héberge et fait tourner le
 * site de vente d'un commerçant, relié à son stock Kiwi (docs/ops/COMMERCE.md).
 *
 * Décisions du propriétaire :
 * - 6 déc. 2026 : présenté comme disponible, construit et hébergé par
 *   l'équipe Kiwi ; aucun concurrent nommé.
 * - 14 déc. 2026 : la page s'appelle Kiwi Commerce, le nom doit coller et
 *   se distinguer de la caisse. Les atouts d'abord (stock relié, commandes
 *   sur la caisse, livraison, tableau de bord). Ouvert aux commerces sans
 *   magasin ni caisse (le premier client vend seulement en ligne : il reçoit
 *   le tableau de bord avec le stock relié) et aux restaurants qui livrent
 *   avec leurs propres livreurs. Pack de base : un forfait, sans abonnement.
 *   Tout le reste (Branding, Content, SEO, GEO, Ads) : sur devis, détaillé
 *   dans commerce-services.mjs (20 déc. 2026).
 *
 * Chaque point marqué d'une promesse (data-claim) a sa preuve dans
 * tools/web-orders-test.mjs (tools/site-claims-map.json). Ce qui est un
 * service de l'équipe (création, hébergement, SEO, publicité) ne porte pas
 * de promesse logicielle. L'arabe est écrit en arabe, pas traduit. */
export default {
  fr: {
    meta: {
      title: 'Création de site e-commerce au Maroc · Kiwi Commerce',
      description: 'Création de site e-commerce au Maroc, relié à votre stock et payé à la livraison. Branding, contenu, SEO, GEO et Ads par la même équipe.',
    },
    name: 'Kiwi Commerce',
    serviceType: 'Création et hébergement de site e-commerce',
    askMessage: 'Bonjour, je voudrais un site e-commerce Kiwi Commerce pour mon commerce.',
    heroAlt: 'Dessin : un client commande sur la boutique en ligne, le stock du magasin baisse d’une pièce, la commande arrive à la caisse puis part en livraison.',
    faqTitle: 'Questions fréquentes',
    faq: [
      ['Qu’est-ce que Kiwi Commerce ?', 'C’est le service de Kiwi qui crée, héberge et fait tourner votre site de vente en ligne. Le site est relié à votre stock Kiwi, et chaque commande arrive sur votre caisse et dans votre tableau de bord. Vos clients paient à la livraison.'],
      ['Faut-il avoir la caisse Kiwi ?', 'Non. Sans caisse, vous gérez votre stock et vos commandes dans le tableau de bord Kiwi, inclus avec Kiwi Commerce. Si vous avez un magasin, la caisse Kiwi peut s’ajouter : le magasin et le site vendent alors le même stock.'],
      ['Je n’ai pas de magasin. Est-ce pour moi ?', 'Oui. Kiwi Commerce marche aussi pour les commerces qui vendent seulement en ligne : vous recevez le site, le tableau de bord et la livraison.'],
      ['Combien coûte Kiwi Commerce ?', 'Le pack de base est un forfait unique, sans abonnement et sans commission sur vos ventes. Son prix dépend de votre catalogue : écrivez-nous sur WhatsApp, l’équipe vous répond avec un prix. Le branding, le contenu, le SEO, le GEO et les Ads sont sur devis.'],
      ['Faites-vous aussi le branding, le SEO et les Ads ?', 'Oui, sur devis. Branding : naming, direction artistique, identité visuelle et tone of voice. Content : shooting produit, copywriting et vidéo. Search : SEO, GEO et Google Maps. Ads : Meta Ads et Google Ads. Vous prenez un seul service ou plusieurs.'],
      ['C’est quoi, le GEO ?', 'GEO veut dire Generative Engine Optimization. C’est le travail qui aide les IA comme ChatGPT, Gemini et Perplexity à connaître votre commerce et à le citer dans leurs réponses. Il commence par un bon SEO, des pages claires et une fiche Google complète. Personne ne peut garantir une place dans une réponse.'],
      ['Avec quels livreurs travaillez-vous ?', 'Ozon Express est relié à Kiwi, à prix négociés : le client choisit sa ville, et le colis se crée tout seul quand vous confirmez la commande. Vous pouvez aussi livrer avec vos propres livreurs.'],
      ['Et pour un restaurant ?', 'Si vous livrez avec vos propres livreurs, Kiwi Commerce vous donne votre site de commande. La commande arrive sur votre caisse, vos livreurs partent avec, et vous ne payez aucune commission de plateforme.'],
      ['Comment le client paie-t-il ?', 'À la livraison : il règle le livreur quand il reçoit sa commande. Le paiement par carte n’est pas proposé.'],
      ['Et si un article n’est plus en stock ?', 'Kiwi vous prévient avant que vous confirmiez. Vous appelez le client, vous proposez une autre taille, ou vous confirmez quand même.', 'commerce.short'],
      ['Qui crée le site, et quand est-il en ligne ?', 'L’équipe Kiwi le crée et l’héberge pour vous, avec vos photos et vos rayons, et vous donne une date de mise en ligne avec le prix. Ensuite, vous changez vous-même le nom, l’annonce, les codes promo et la livraison depuis le tableau de bord.'],
    ],
    home: {
      // La carte de la vitrine : un article de démonstration, pas une vente réelle.
      card: {
        alt: 'Une fiche de la boutique en ligne : une djellaba en lin, sa taille, le stock lu dans la caisse, et la commande qui arrive dans Kiwi.',
        shop: 'Votre boutique', live: 'En ligne', item: 'Djellaba en lin', variant: 'Beige', price: '480 MAD',
        size: 'Taille', soldOut: 'épuisé', stockLabel: 'Stock de la caisse', stock: '3 en stock', cta: 'Commander, paiement à la livraison',
        order: 'Nouvelle commande', orderLine: 'Djellaba en lin · M · 480 MAD', cod: 'Paiement à la livraison', confirm: 'Confirmer',
        ship: 'Ozon Express', shipState: 'En route',
      },
      eyebrow: 'Kiwi Commerce',
      title: 'Votre site e-commerce, relié à votre stock.',
      body: 'Nous créons et hébergeons votre boutique en ligne. Elle vend le même stock que votre magasin, et chaque commande arrive sur votre caisse. Sans abonnement.',
      points: [
        ['commerce.catalog', '<b>Un seul stock,</b> en magasin et en ligne.'],
        ['commerce.confirm', '<b>Les commandes arrivent sur la caisse :</b> vous confirmez, le colis part, payé à la livraison.'],
        ['commerce.track', '<b>Livraison Ozon Express</b> et suivi de commande.'],
      ],
      more: 'Découvrir Kiwi Commerce',
    },
  },
  en: {
    meta: {
      title: 'Ecommerce website design in Morocco · Kiwi Commerce',
      description: 'Ecommerce websites in Morocco, linked to your stock, with cash on delivery. Branding, content, SEO, GEO and ads by the same team. No subscription.',
    },
    name: 'Kiwi Commerce',
    serviceType: 'Ecommerce website design and hosting',
    askMessage: 'Hello, I would like a Kiwi Commerce online store for my business.',
    heroAlt: 'Drawing: a customer orders on the online store, the shop stock drops by one, the order reaches the till, then leaves for delivery.',
    faqTitle: 'Frequently asked questions',
    faq: [
      ['What is Kiwi Commerce?', 'It is the Kiwi service that builds, hosts and runs your online store. The website is linked to your Kiwi stock, and every order lands on your till and in your dashboard. Customers pay on delivery.'],
      ['Do I need the Kiwi till?', 'No. Without a till, you manage your stock and your orders in the Kiwi dashboard, included with Kiwi Commerce. If you have a shop, the Kiwi till can be added: the shop and the website then sell the same stock.'],
      ['I do not have a shop. Is it for me?', 'Yes. Kiwi Commerce also works for businesses that only sell online: you get the website, the dashboard and delivery.'],
      ['How much does Kiwi Commerce cost?', 'The basic pack is a one-off fee, with no subscription and no commission on your sales. Its price depends on your catalogue: write to us on WhatsApp and the team will reply with a price. Branding, content, SEO, GEO and ads are on quote.'],
      ['Do you also do branding, SEO and ads?', 'Yes, on quote. Branding: naming, art direction, visual identity and tone of voice. Content: product photography, copywriting and video. Search: SEO, GEO and Google Maps. Ads: Meta Ads and Google Ads. Take one service or several.'],
      ['What is GEO?', 'GEO stands for Generative Engine Optimization. It is the work that helps AI assistants such as ChatGPT, Gemini and Perplexity know your business and mention it in their answers. It starts with good SEO, clear pages and a complete Google listing. Nobody can guarantee a place in an answer.'],
      ['Which couriers do you work with?', 'Ozon Express is connected to Kiwi, at negotiated rates: the customer picks their city, and the parcel is created on its own when you confirm the order. You can also deliver with your own couriers.'],
      ['What about restaurants?', 'If you deliver with your own couriers, Kiwi Commerce gives you your own ordering website. The order lands on your till, your couriers take it, and you pay no platform commission.'],
      ['How does the customer pay?', 'On delivery: they pay the courier when the order arrives. Card payment is not offered.'],
      ['What if an item is out of stock?', 'Kiwi warns you before you confirm. You call the customer, offer another size, or confirm anyway.', 'commerce.short'],
      ['Who builds the website, and when does it go live?', 'The Kiwi team builds and hosts it for you, with your photos and your categories, and gives you a launch date with the price. After that, you change the name, the banner, promo codes and delivery yourself from the dashboard.'],
    ],
    home: {
      card: {
        alt: 'An online store product card: a linen djellaba, its size, the stock read from the till, and the order landing in Kiwi.',
        shop: 'Your store', live: 'Online', item: 'Linen djellaba', variant: 'Beige', price: '480 MAD',
        size: 'Size', soldOut: 'sold out', stockLabel: 'Till stock', stock: '3 in stock', cta: 'Order, pay on delivery',
        order: 'New order', orderLine: 'Linen djellaba · M · 480 MAD', cod: 'Pay on delivery', confirm: 'Confirm',
        ship: 'Ozon Express', shipState: 'On its way',
      },
      eyebrow: 'Kiwi Commerce',
      title: 'Your ecommerce website, linked to your stock.',
      body: 'We build and host your online store. It sells the same stock as your shop, and every order lands on your till. No subscription.',
      points: [
        ['commerce.catalog', '<b>One stock,</b> in the shop and online.'],
        ['commerce.confirm', '<b>Orders land on the till:</b> you confirm, the parcel leaves, paid on delivery.'],
        ['commerce.track', '<b>Ozon Express delivery</b> and order tracking.'],
      ],
      more: 'Discover Kiwi Commerce',
    },
  },
  ar: {
    meta: {
      title: 'إنشاء متجر إلكتروني في المغرب · Kiwi Commerce',
      description: 'متجر إلكتروني في المغرب مربوط بمخزونك، والدفع عند الاستلام. ونفس الفريق يتكلف بالهوية التجارية والمحتوى وSEO وGEO والإعلانات.',
    },
    name: 'Kiwi Commerce',
    serviceType: 'تصميم واستضافة المتاجر الإلكترونية',
    askMessage: 'السلام عليكم، أريد متجرا إلكترونيا Kiwi Commerce لمحلي.',
    heroAlt: 'رسم: زبون يطلب من المتجر الإلكتروني، فينقص مخزون المحل بقطعة، ويصل الطلب إلى الكاشير ثم يخرج للتوصيل.',
    faqTitle: 'أسئلة متكررة',
    faq: [
      ['ما هو Kiwi Commerce؟', 'هو خدمة Kiwi التي تصمم موقع البيع ديالك وتستضيفه وتسيّره. الموقع مربوط بمخزون Kiwi ديالك، وكل طلب يصل إلى الكاشير وإلى لوحة التحكم. وزبناؤك يدفعون عند الاستلام.'],
      ['هل يجب أن يكون عندي كاشير Kiwi؟', 'لا. بدون كاشير، تسيّر مخزونك وطلباتك في لوحة تحكم Kiwi، وهي داخلة مع Kiwi Commerce. وإذا كان عندك محل، يمكن إضافة كاشير Kiwi: فيبيع المحل والموقع نفس المخزون.'],
      ['ما عنديش محل. هل هذا لي؟', 'نعم. Kiwi Commerce يصلح أيضا لمن يبيع على الإنترنت فقط: تحصل على الموقع ولوحة التحكم والتوصيل.'],
      ['كم يكلف Kiwi Commerce؟', 'الباقة الأساسية ثمن واحد تدفعه مرة واحدة، بدون اشتراك وبدون عمولة على مبيعاتك. ثمنها حسب كتالوجك: راسلنا على واتساب، ويرد عليك الفريق بالثمن. أما الهوية التجارية والمحتوى وSEO وGEO والإعلانات، فبعرض سعر.'],
      ['هل تقومون أيضا بالهوية التجارية وSEO والإعلانات؟', 'نعم، بعرض سعر. الهوية التجارية: الاسم والإدارة الفنية والهوية البصرية وأسلوب الخطاب. المحتوى: تصوير المنتجات والنصوص والفيديو. الظهور في البحث: SEO وGEO وخرائط Google. الإعلانات: فيسبوك وإنستغرام وGoogle. تأخذ خدمة واحدة أو أكثر.'],
      ['ما هو GEO؟', 'GEO هو العمل الذي يساعد الذكاء الاصطناعي، مثل ChatGPT وGemini وPerplexity، على معرفة محلك وذكره في أجوبته. يبدأ بـ SEO جيد وصفحات واضحة وبطاقة Google كاملة. ولا أحد يستطيع أن يضمن مكانا في الجواب.'],
      ['مع أي شركات توصيل تشتغلون؟', 'Ozon Express مربوط بـ Kiwi بأثمنة متفاوض عليها: يختار الزبون مدينته، ويُنشأ الطرد وحده حين تؤكد الطلب. ويمكنك أيضا التوصيل مع عمال التوصيل ديالك.'],
      ['وبالنسبة للمطاعم؟', 'إذا كنت توصّل مع عمال التوصيل ديالك، يعطيك Kiwi Commerce موقعا للطلبات باسمك. يصل الطلب إلى الكاشير، ويخرج به عمال التوصيل، ولا تدفع أي عمولة للمنصات.'],
      ['كيف يدفع الزبون؟', 'عند الاستلام: يدفع لعامل التوصيل حين يتوصل بطلبه. الدفع بالبطاقة غير متوفر.'],
      ['وإذا نفدت سلعة؟', 'ينبّهك Kiwi قبل أن تؤكد. تتصل بالزبون، أو تقترح مقاسا آخر، أو تؤكد رغم ذلك.', 'commerce.short'],
      ['من يصمم الموقع، ومتى يصبح على الإنترنت؟', 'فريق Kiwi يصممه ويستضيفه لك بصورك وأقسامك، ويعطيك تاريخ الإطلاق مع الثمن. بعد ذلك تغيّر بنفسك الاسم والإعلان وأكواد التخفيض والتوصيل من لوحة التحكم.'],
    ],
    home: {
      card: {
        alt: 'بطاقة منتج في المتجر الإلكتروني: جلابة من الكتان، مقاسها، المخزون كما في الكاشير، والطلب يصل إلى Kiwi.',
        shop: 'متجرك', live: 'مفتوح', item: 'جلابة من الكتان', variant: 'بيج', price: '480 درهم',
        size: 'المقاس', soldOut: 'نفد', stockLabel: 'مخزون الكاشير', stock: 'باقي 3', cta: 'اطلب وخلّص عند الاستلام',
        order: 'طلب جديد', orderLine: 'جلابة من الكتان · M‏ · 480 درهم', cod: 'الدفع عند الاستلام', confirm: 'أكّد',
        ship: 'Ozon Express', shipState: 'في الطريق',
      },
      eyebrow: 'Kiwi Commerce',
      title: 'متجرك الإلكتروني، مربوط بمخزونك.',
      body: 'نصمم متجرك الإلكتروني ونستضيفه. يبيع نفس مخزون المحل، وكل طلب يصل إلى الكاشير. بدون اشتراك.',
      points: [
        ['commerce.catalog', '<b>مخزون واحد،</b> في المحل وعلى الإنترنت.'],
        ['commerce.confirm', '<b>الطلبات تصل إلى الكاشير:</b> تؤكد، فينطلق الطرد ويُدفع عند الاستلام.'],
        ['commerce.track', '<b>توصيل Ozon Express</b> وتتبع الطلب.'],
      ],
      more: 'اكتشف Kiwi Commerce',
    },
  },
};
