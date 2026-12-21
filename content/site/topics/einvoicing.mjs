/* La facture électronique au Maroc : ce qui est publié, ce qui ne l'est pas, et
 * ce que Kiwi fait aujourd'hui. Chaque fait a sa source et sa date. À relire à
 * chaque texte officiel : changer `checked`, jamais une phrase sans la source.
 *
 * Lu le 21 déc. 2026. Le texte final de la loi de finances 2027 n'a pas été lu
 * mot à mot : la page le dit et renvoie aux articles qui le résument. */
const CGI = 'https://www.finances.gov.ma/Publication/dgi/2025/CGI-2026-FR.pdf';
const M24_PLF = 'https://medias24.com/2026/12/02/plf-2027-la-facturation-electronique-sera-dabord-facultative-1797609/';
const M24_DGI = 'https://medias24.com/2026/04/16/dgi-facturation-electronique-lancement-en-preparation-les-details-avec-younes-idrissi-kaitouni-1660967/';
const TR = 'https://europe.thomsonreuters.com/compliance/regulatory-updates/morocco';
export default {
  fr: {
    crumb: 'Facture électronique au Maroc',
    meta: { title: 'Facture électronique au Maroc : où en est-on ? · Kiwi', description: 'Ce que dit la loi de finances 2027 sur la facture électronique au Maroc, ce qui n’est pas encore publié, et comment préparer votre commerce sans vous presser.' },
    eyebrow: 'Vérifié le 21 décembre 2026', h1: 'Facture électronique au Maroc : ce que l’on sait.',
    deck: 'La loi de finances 2027 ouvre la facture électronique, d’abord au choix de l’entreprise, avec une mise en place progressive. Nous n’avons trouvé aucun texte publié qui fixe les dates, les seuils ou le format. Méfiez-vous de qui vous vend une échéance.',
    sections: [
      { kind: 'cards', title: 'Ce qui est publié', items: [
        ['gavel', 'Le principe existe depuis 2018', 'L’article 145-IX du Code général des impôts demande un système informatique de facturation conforme à des critères techniques fixés par l’administration, secteur par secteur, par voie réglementaire.'],
        ['check_circle', 'La loi de finances 2027 ouvre le choix', 'L’amendement adopté le 1er décembre 2026 en commission permet aux contribuables concernés d’utiliser ce système pour émettre, transmettre et recevoir leurs factures électroniques.'],
        ['schedule', 'La mise en place sera progressive', 'En avril 2026, le directeur général des impôts décrivait un déploiement par étapes, avec un outil en ligne gratuit pour les petites entreprises.'],
      ] },
      { kind: 'cards', title: 'Ce que nous n’avons pas trouvé', lede: 'Nous mettrons cette page à jour quand un texte officiel répondra.', items: [
        ['help', 'Une date d’obligation pour les petits commerces', 'Aucune, dans les textes publiés que nous avons lus.'],
        ['help', 'Un seuil de chiffre d’affaires', 'Il est annoncé par étapes, sans montant publié.'],
        ['help', 'Le format exact du fichier', 'L’administration n’a pas publié de format technique à ce jour.'],
      ] },
      { kind: 'points', title: 'Ce que Kiwi fait déjà.', body: 'Une bonne facture numérique commence par des données justes. C’est le travail de votre caisse, quel que soit le format choisi plus tard.', points: [
        ['caisse.invoice', '<b>L’ICE, l’IF et le RC sur la facture,</b> et la TVA du ticket au centime près.'],
        ['invoice.series', '<b>Des numéros qui se suivent,</b> dans une seule série pour la caisse et le bureau.'],
        ['invoice.credit', '<b>Un avoir garde le numéro de la facture</b> qu’il corrige.'],
        ['invoice.ubl', '<b>Un export XML UBL 2.1,</b> une norme ouverte que les logiciels comptables savent lire. Ce n’est pas un dépôt auprès de la DGI.'],
      ] },
      { kind: 'steps', title: 'Quatre choses utiles dès maintenant.', items: [
        ['1', 'Complétez votre fiche', 'Raison sociale, ICE, IF, RC, adresse.'],
        ['2', 'Demandez l’ICE de vos clients', 'Pour toute facture à une entreprise.'],
        ['3', 'Vérifiez vos taux', 'Chaque article avec sa TVA, confirmée par votre comptable.'],
        ['4', 'Numérotez au même endroit', 'Une seule série, plus de carnet à côté.'],
      ] },
      { kind: 'more', title: 'Pour vous aider', links: [['ice', 'Vérifier un ICE'], ['vat', 'Calculer la TVA d’un montant'], ['pricing', 'Les tarifs de Kiwi']] },
      { kind: 'sources', title: 'Nos sources', items: [
        ['Code général des impôts 2026, article 145-IX (DGI)', CGI],
        ['Médias24, 2 décembre 2026 : la facturation électronique sera d’abord facultative', M24_PLF],
        ['Médias24, 16 avril 2026 : les détails donnés par le directeur général des impôts', M24_DGI],
        ['Thomson Reuters, 17 décembre 2026 : la loi de finances 2027 introduit la facture électronique', TR],
      ], note: 'Cette page informe. Elle ne remplace pas l’avis de votre comptable ni celui de l’administration.' },
    ],
    faqTitle: 'Questions fréquentes',
    faq: [
      ['La facture électronique est-elle obligatoire au Maroc en 2027 ?', 'D’après la presse économique, elle commence au choix des entreprises concernées, puis s’étend par étapes. Au 21 décembre 2026, nous n’avons trouvé aucun texte publié qui fixe une date d’obligation pour les petits commerces.'],
      ['Mon logiciel doit-il être « certifié DGI » ?', 'Nous n’avons trouvé aucune liste officielle de logiciels de caisse certifiés. Demandez à tout vendeur qui l’affirme le texte et la date sur lesquels il s’appuie.'],
      ['Un PDF est-il une facture électronique ?', 'Au sens de ces réformes, non : on parle d’un fichier structuré, que les logiciels lisent sans ressaisie. Le PDF reste utile à votre client.'],
      ['Que doit porter une facture au Maroc ?', 'Entre autres, l’identité et l’ICE du vendeur, l’ICE du client professionnel, un numéro dans une série continue, la date, les articles, la TVA par taux et le total. Le détail est à l’article 145 du Code général des impôts.'],
      ['Kiwi suivra-t-il le format officiel ?', 'C’est notre intention dès qu’il sera publié. D’ici là, vos factures sont déjà numérotées, complètes et exportables.'],
    ],
    cta: { title: 'Des factures en ordre dès aujourd’hui.', body: '15 jours gratuits pour essayer avec vos vrais articles.' },
  },
  en: {
    crumb: 'E-invoicing in Morocco',
    meta: { title: 'E-invoicing in Morocco: where things stand · Kiwi', description: 'What the 2027 Finance Law says about electronic invoicing in Morocco, what has not been published yet, and how a shop can prepare without rushing.' },
    eyebrow: 'Checked on 21 December 2026', h1: 'E-invoicing in Morocco: what is known.',
    deck: 'The 2027 Finance Law opens electronic invoicing, at first as the company’s choice, with a gradual rollout. We found no published text that sets the dates, the thresholds or the format. Be careful with anyone selling you a deadline.',
    sections: [
      { kind: 'cards', title: 'What has been published', items: [
        ['gavel', 'The principle dates from 2018', 'Article 145-IX of the General Tax Code calls for a computerised invoicing system that meets technical criteria set by the administration, sector by sector, through regulation.'],
        ['check_circle', 'The 2027 Finance Law opens the choice', 'The amendment adopted in committee on 1 December 2026 lets the taxpayers concerned use that system to issue, send and receive electronic invoices.'],
        ['schedule', 'The rollout will be gradual', 'In April 2026 the head of the tax authority described a rollout in stages, with a free online tool for small businesses.'],
      ] },
      { kind: 'cards', title: 'What we could not find', lede: 'We will update this page when an official text answers.', items: [
        ['help', 'A mandatory date for small shops', 'None in the published texts we have read.'],
        ['help', 'A turnover threshold', 'Stages have been announced, with no published amount.'],
        ['help', 'The exact file format', 'The administration has not published a technical format so far.'],
      ] },
      { kind: 'points', title: 'What Kiwi already does.', body: 'A good digital invoice starts with correct data. That is your till’s job, whatever format is chosen later.', points: [
        ['caisse.invoice', '<b>ICE, IF and RC on the invoice,</b> and the receipt’s VAT to the centime.'],
        ['invoice.series', '<b>Numbers that follow each other,</b> in one series shared by the till and the office.'],
        ['invoice.credit', '<b>A credit note keeps the number of the invoice</b> it corrects.'],
        ['invoice.ubl', '<b>A UBL 2.1 XML export,</b> an open standard that accounting software can read. It is not a filing with the tax authority.'],
      ] },
      { kind: 'steps', title: 'Four useful things to do now.', items: [
        ['1', 'Complete your details', 'Legal name, ICE, IF, RC, address.'],
        ['2', 'Ask customers for their ICE', 'For every invoice to a company.'],
        ['3', 'Check your rates', 'Every item with its VAT, confirmed by your accountant.'],
        ['4', 'Number in one place', 'A single series, and no side notebook.'],
      ] },
      { kind: 'more', title: 'To help you', links: [['ice', 'Check an ICE number'], ['vat', 'Work out the VAT on an amount'], ['pricing', 'Kiwi prices']] },
      { kind: 'sources', title: 'Our sources', items: [
        ['General Tax Code 2026, article 145-IX (DGI, in French)', CGI],
        ['Médias24, 2 December 2026: e-invoicing will be optional at first (in French)', M24_PLF],
        ['Médias24, 16 April 2026: details from the head of the tax authority (in French)', M24_DGI],
        ['Thomson Reuters, 17 December 2026: Finance Law 2027 introduces electronic invoicing', TR],
      ], note: 'This page is for information. It does not replace advice from your accountant or the administration.' },
    ],
    faqTitle: 'Common questions',
    faq: [
      ['Is e-invoicing mandatory in Morocco in 2027?', 'According to the business press it starts as a choice for the companies concerned, then spreads in stages. As of 21 December 2026 we found no published text that sets a mandatory date for small shops.'],
      ['Does my software have to be “DGI certified”?', 'We found no official list of certified till software. Ask any vendor who claims it for the text and the date they rely on.'],
      ['Is a PDF an electronic invoice?', 'Not in the sense of these reforms, which mean a structured file that software reads without retyping. The PDF is still useful to your customer.'],
      ['What must an invoice in Morocco show?', 'Among other things: the seller’s identity and ICE, the business customer’s ICE, a number in a continuous series, the date, the items, VAT by rate and the total. Article 145 of the General Tax Code has the detail.'],
      ['Will Kiwi follow the official format?', 'That is our intention as soon as it is published. Until then your invoices are already numbered, complete and exportable.'],
    ],
    cta: { title: 'Invoices in order from today.', body: '15 days free to try it with your real products.' },
  },
  ar: {
    crumb: 'الفاتورة الإلكترونية في المغرب',
    meta: { title: 'الفاتورة الإلكترونية في المغرب: آخر المستجدات · Kiwi', description: 'ماذا يقول قانون المالية 2027 عن الفاتورة الإلكترونية في المغرب، وما الذي لم يُنشر بعد، وكيف تهيئ محلك دون استعجال.' },
    eyebrow: 'تحققنا منها يوم 21 دجنبر 2026', h1: 'الفاتورة الإلكترونية في المغرب: ما نعرفه اليوم.',
    deck: 'قانون المالية 2027 يفتح الباب للفاتورة الإلكترونية، باختيار المقاولة في البداية ثم بالتدريج. ولم نجد أي نص منشور يحدد التواريخ أو العتبات أو الصيغة. فاحذر ممن يبيعك أجلا.',
    sections: [
      { kind: 'cards', title: 'ما نُشر', items: [
        ['gavel', 'المبدأ موجود منذ 2018', 'المادة 145-IX من المدونة العامة للضرائب تطلب نظاما معلوماتيا للفوترة يستجيب لمعايير تقنية تحددها الإدارة، حسب كل قطاع، بنص تنظيمي.'],
        ['check_circle', 'قانون المالية 2027 يفتح الاختيار', 'التعديل الذي اعتمدته اللجنة في فاتح دجنبر 2026 يسمح للملزمين المعنيين باستعمال هذا النظام لإصدار فواتيرهم الإلكترونية وإرسالها وتسلمها.'],
        ['schedule', 'التنزيل سيكون بالتدريج', 'في أبريل 2026 تحدث المدير العام للضرائب عن مراحل، وعن أداة مجانية على الإنترنت للمقاولات الصغيرة.'],
      ] },
      { kind: 'cards', title: 'ما لم نجده', lede: 'سنحيّن هذه الصفحة حين يصدر نص رسمي يجيب.', items: [
        ['help', 'تاريخ إلزامي للمحلات الصغيرة', 'لا شيء في النصوص المنشورة التي قرأناها.'],
        ['help', 'عتبة لرقم المعاملات', 'أُعلن عن مراحل، دون مبلغ منشور.'],
        ['help', 'صيغة الملف بالضبط', 'لم تنشر الإدارة إلى اليوم صيغة تقنية.'],
      ] },
      { kind: 'points', title: 'ما يفعله Kiwi منذ الآن.', body: 'الفاتورة الرقمية الجيدة تبدأ بمعطيات صحيحة. وهذا عمل الكاشير، مهما كانت الصيغة التي ستُعتمد.', points: [
        ['caisse.invoice', '<b>ICE وIF وRC على الفاتورة،</b> وضريبة التذكرة بالسنتيم.'],
        ['invoice.series', '<b>أرقام متتابعة،</b> في سلسلة واحدة للكاشير والمكتب.'],
        ['invoice.credit', '<b>الإشعار الدائن (avoir) يحمل رقم الفاتورة</b> التي يصححها.'],
        ['invoice.ubl', '<b>ملف XML بصيغة UBL 2.1،</b> وهي معيار مفتوح تقرأه برامج المحاسبة. وليس تصريحا لدى إدارة الضرائب.'],
      ] },
      { kind: 'steps', title: 'أربعة أشياء تنفعك من الآن.', items: [
        ['1', 'أكمل معلومات محلك', 'الاسم القانوني وICE وIF وRC والعنوان.'],
        ['2', 'اطلب ICE زبنائك', 'في كل فاتورة لمقاولة.'],
        ['3', 'راجع نسب الضريبة', 'لكل منتج نسبته، بتأكيد من محاسبك.'],
        ['4', 'رقّم في مكان واحد', 'سلسلة واحدة، بلا دفتر جانبي.'],
      ] },
      { kind: 'more', title: 'أدوات تساعدك', links: [['ice', 'تحقق من رقم ICE'], ['vat', 'احسب ضريبة مبلغ'], ['pricing', 'أسعار Kiwi']] },
      { kind: 'sources', title: 'مصادرنا', items: [
        ['المدونة العامة للضرائب 2026، المادة 145-IX (بالفرنسية)', CGI],
        ['Médias24، 2 دجنبر 2026: الفاتورة الإلكترونية اختيارية في البداية (بالفرنسية)', M24_PLF],
        ['Médias24، 16 أبريل 2026: تفاصيل من المدير العام للضرائب (بالفرنسية)', M24_DGI],
        ['Thomson Reuters، 17 دجنبر 2026: قانون المالية 2027 يُدخل الفاتورة الإلكترونية (بالإنجليزية)', TR],
      ], note: 'هذه الصفحة للإخبار فقط، ولا تعوض رأي محاسبك ولا رأي الإدارة.' },
    ],
    faqTitle: 'أسئلة متكررة',
    faq: [
      ['هل الفاتورة الإلكترونية إلزامية في المغرب سنة 2027؟', 'حسب الصحافة الاقتصادية، تبدأ باختيار المقاولات المعنية ثم تتوسع على مراحل. وإلى غاية 21 دجنبر 2026 لم نجد أي نص منشور يحدد تاريخا إلزاميا للمحلات الصغيرة.'],
      ['هل يجب أن يكون برنامجي «معتمدا من الضرائب»؟', 'لم نجد أي لائحة رسمية لبرامج كاشير معتمدة. فاطلب من كل بائع يقول ذلك النص والتاريخ اللذين يعتمد عليهما.'],
      ['هل ملف PDF فاتورة إلكترونية؟', 'لا، بالمعنى المقصود في هذا الإصلاح. المقصود ملف منظم تقرأه البرامج دون إعادة كتابة. أما PDF فيبقى نافعا لزبونك.'],
      ['ماذا يجب أن تحمل الفاتورة في المغرب؟', 'من بين ما تحمله: هوية البائع وICE، وICE الزبون المهني، ورقم في سلسلة متصلة، والتاريخ، والمنتجات، والضريبة حسب النسبة، والمجموع. والتفصيل في المادة 145 من المدونة العامة للضرائب.'],
      ['هل سيعتمد Kiwi الصيغة الرسمية؟', 'هذه نيتنا فور نشرها. وإلى ذلك الحين فواتيرك مرقمة وكاملة وقابلة للتحميل.'],
    ],
    cta: { title: 'فواتير منظمة من اليوم.', body: '15 يوما مجانا لتجرّب بمنتجاتك الحقيقية.' },
  },
};
