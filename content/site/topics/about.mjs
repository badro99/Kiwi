/* Qui est derrière Kiwi. La page d'ancrage que lisent Google et les assistants
 * avant de citer une marque. Rien ici qui ne soit déjà public : les fondateurs,
 * les villes et les contacts viennent de content/site/company.mjs, le reste des
 * mentions légales. Pas de date de création ni de nombre de clients : le
 * propriétaire ne les a pas donnés. */
export default {
  fr: {
    crumb: 'À propos',
    meta: { title: 'À propos de Kiwi · La caisse faite pour le Maroc', description: 'Qui fait Kiwi et où : deux fondateurs, une conception à Cologne, une équipe à Tanger et à Casablanca. Ce que fait la caisse, et ce qu’elle ne fait pas.' },
    eyebrow: 'Cologne · Tanger · Casablanca', h1: 'Kiwi, une caisse faite pour le Maroc.',
    deck: 'Kiwi est un logiciel de caisse et de gestion pour les commerces du Maroc, vendu par abonnement. Badr-Eddin Bakkioui et Zakariae Attahiri l’ont fondé. Il est conçu à Cologne, avec une équipe à Tanger et à Casablanca.',
    sections: [
      { kind: 'cards', title: 'Kiwi en bref', items: [
        ['groups', 'Les fondateurs', 'Badr-Eddin Bakkioui dirige Kiwi. Zakariae Attahiri dirige la technique.'],
        ['location_on', 'Les villes', 'Une conception à Cologne, une équipe au Maroc, à Tanger et à Casablanca.'],
        ['storefront', 'Les commerces', 'Restaurants, boutiques, épiceries, magasins de décoration, hôtels et pressings.'],
        ['chat', 'Les langues', 'On vous répond en darija, en français, en arabe ou en anglais.'],
        ['payments', 'Le prix', 'De 150 à 1\u00a0499 MAD par mois, hors taxes. Aucune commission sur vos ventes.'],
        ['phonelink', 'Les appareils', 'PC, Mac, tablette Android ou iPad, sans installation pour vendre.', 'caisse.devices'],
      ] },
      { kind: 'points', title: 'Ce que nous avons voulu régler.', body: 'Quatre ennuis que beaucoup de commerçants connaissent au Maroc. Nos réponses se vérifient sur la caisse de démonstration.', points: [
        ['caisse.offline', '<b>Internet coupe.</b> La caisse continue de vendre et envoie les ventes quand le réseau revient.'],
        ['caisse.arabic', '<b>Le ticket en arabe sort en carrés.</b> Le nôtre sort en vraies lettres.'],
        ['caisse.invoice', '<b>Un client demande une facture.</b> Elle porte l’ICE, l’IF et le RC, avec la TVA du ticket.'],
        ['caisse.manager', '<b>De l’argent manque le soir.</b> Annuler une vente encaissée demande le code d’un manager.'],
      ] },
      { kind: 'text', title: 'Ce que Kiwi ne fait pas', paras: [
        'Kiwi n’encaisse pas les paiements par carte. Le règlement se fait sur le terminal de votre banque, et nous ne recevons aucune donnée de carte.',
        'Kiwi n’est ni une banque ni un établissement de paiement. L’argent de vos ventes ne passe jamais par nous.',
      ] },
      { kind: 'text', title: 'Nous joindre', paras: [
        'Par e-mail à <a href="mailto:contact@kiwi-os.com">contact@kiwi-os.com</a>, par téléphone ou sur WhatsApp au <a href="tel:+212624495159"><bdi>+212 624 495 159</bdi></a>. Une question sur votre caisse ? Commencez par la page <a href="/support.html">Assistance</a>.',
        'Qui publie ce site : les <a href="/mentions-legales.html">mentions légales</a>. Ce que deviennent vos données : la page <a href="/privacy.html">Confidentialité</a>.',
      ] },
      { kind: 'more', title: 'Pour aller plus loin', links: [['morocco', 'Comment choisir sa caisse au Maroc'], ['pricing', 'Les tarifs, plan par plan'], ['price', 'Le prix d’une caisse, matériel compris'], ['einvoicing', 'La facture électronique au Maroc']] },
    ],
    faqTitle: 'Questions sur Kiwi',
    faq: [
      ['Qui a créé Kiwi ?', 'Badr-Eddin Bakkioui et Zakariae Attahiri. Le premier dirige Kiwi, le second la technique.'],
      ['Kiwi est-il fait au Maroc ?', 'Il est fait pour le Maroc : prix en dirhams, ICE sur la facture, ticket en arabe, vente sans Internet. Il est conçu à Cologne, avec une équipe à Tanger et à Casablanca.'],
      ['Kiwi est-il une banque ?', 'Non. Kiwi vend un logiciel de caisse. Les paiements par carte passent par le terminal de votre banque et l’argent ne transite jamais par nous.'],
      ['Où sont mes données ?', 'Le site et l’application sont hébergés par Cloudflare, sur son réseau mondial. Les données peuvent donc être traitées hors du Maroc. Tout est expliqué dans la page <a href="/privacy.html">Confidentialité</a>.'],
      ['Y a-t-il une application Kiwi ?', 'Oui, <a href="https://apps.apple.com/ma/app/kiwi-pro/id6807952061" target="_blank" rel="noreferrer">Kiwi Pro</a> est sur l’App Store. Sur un ordinateur ou une tablette Android, la caisse s’ouvre dans le navigateur.'],
    ],
    cta: { title: 'Voyez par vous-même.', body: 'La caisse de démonstration s’ouvre sans compte. L’essai de 15 jours est gratuit.' },
  },
  en: {
    crumb: 'About',
    meta: { title: 'About Kiwi · The till made for Morocco', description: 'Who makes Kiwi, and where: two founders, design in Cologne, a team in Tangier and Casablanca. What the till does, and what it does not do.' },
    eyebrow: 'Cologne · Tangier · Casablanca', h1: 'Kiwi, a till made for Morocco.',
    deck: 'Kiwi is till and management software for shops in Morocco, sold by subscription. It was founded by Badr-Eddin Bakkioui and Zakariae Attahiri. It is designed in Cologne, with a team in Tangier and Casablanca.',
    sections: [
      { kind: 'cards', title: 'Kiwi in brief', items: [
        ['groups', 'The founders', 'Badr-Eddin Bakkioui runs Kiwi. Zakariae Attahiri leads the engineering.'],
        ['location_on', 'The cities', 'Designed in Cologne, with a team in Morocco, in Tangier and Casablanca.'],
        ['storefront', 'The shops', 'Restaurants, boutiques, groceries, home decor stores, hotels and dry cleaners.'],
        ['chat', 'The languages', 'We answer in Darija, French, Arabic or English.'],
        ['payments', 'The price', 'From 150 to 1,499 MAD a month, before tax. No commission on your sales.'],
        ['phonelink', 'The devices', 'PC, Mac, Android tablet or iPad, with nothing to install to sell.', 'caisse.devices'],
      ] },
      { kind: 'points', title: 'What we set out to fix.', body: 'Four troubles many shopkeepers in Morocco know. You can check our answers on the demo till.', points: [
        ['caisse.offline', '<b>The internet drops.</b> The till keeps selling and sends the sales when the network returns.'],
        ['caisse.arabic', '<b>Arabic receipts come out as squares.</b> Ours come out in real letters.'],
        ['caisse.invoice', '<b>A customer wants an invoice.</b> It carries the ICE, the IF and the RC, with the receipt’s VAT.'],
        ['caisse.manager', '<b>Money is missing at night.</b> Cancelling a paid sale takes a manager’s code.'],
      ] },
      { kind: 'text', title: 'What Kiwi does not do', paras: [
        'Kiwi does not process card payments. The payment happens on your bank’s terminal, and we never receive any card data.',
        'Kiwi is neither a bank nor a payment institution. The money from your sales never goes through us.',
      ] },
      { kind: 'text', title: 'How to reach us', paras: [
        'By e-mail at <a href="mailto:contact@kiwi-os.com">contact@kiwi-os.com</a>, by phone or on WhatsApp at <a href="tel:+212624495159"><bdi>+212 624 495 159</bdi></a>. A question about your till? Start with the <a href="/support.html">support page</a>.',
        'Who publishes this site: the <a href="/mentions-legales.html">legal notice</a>. What happens to your data: the <a href="/privacy.html">privacy page</a>.',
      ] },
      { kind: 'more', title: 'Read on', links: [['morocco', 'How to choose a till in Morocco'], ['pricing', 'Prices, plan by plan'], ['price', 'What a till costs, hardware included'], ['einvoicing', 'E-invoicing in Morocco']] },
    ],
    faqTitle: 'Questions about Kiwi',
    faq: [
      ['Who created Kiwi?', 'Badr-Eddin Bakkioui and Zakariae Attahiri. The first runs Kiwi, the second leads the engineering.'],
      ['Is Kiwi made in Morocco?', 'It is made for Morocco: prices in dirhams, the ICE on invoices, receipts in Arabic, sales without internet. It is designed in Cologne, with a team in Tangier and Casablanca.'],
      ['Is Kiwi a bank?', 'No. Kiwi sells till software. Card payments go through your bank’s terminal and the money never passes through us.'],
      ['Where is my data?', 'The site and the app are hosted by Cloudflare, on its worldwide network, so data can be processed outside Morocco. The <a href="/privacy.html">privacy page</a> explains everything.'],
      ['Is there a Kiwi app?', 'Yes, <a href="https://apps.apple.com/ma/app/kiwi-pro/id6807952061" target="_blank" rel="noreferrer">Kiwi Pro</a> is on the App Store. On a computer or an Android tablet, the till opens in the browser.'],
    ],
    cta: { title: 'See for yourself.', body: 'The demo till opens without an account. The 15-day trial is free.' },
  },
  ar: {
    crumb: 'من نحن',
    meta: { title: 'من نحن · Kiwi، كاشير صُنع للمغرب', description: 'من يصنع Kiwi وأين: مؤسسان، وتصميم في كولونيا، وفريق في طنجة والدار البيضاء. ما الذي يفعله الكاشير، وما الذي لا يفعله.' },
    eyebrow: 'كولونيا · طنجة · الدار البيضاء', h1: 'Kiwi، كاشير صُنع للمغرب.',
    deck: 'Kiwi برنامج كاشير وتدبير لمحلات المغرب، باشتراك شهري أو سنوي. أسسه Badr-Eddin Bakkioui وZakariae Attahiri. يُصمَّم في كولونيا، وله فريق في طنجة والدار البيضاء.',
    sections: [
      { kind: 'cards', title: 'Kiwi في سطور', items: [
        ['groups', 'المؤسسان', 'Badr-Eddin Bakkioui يدير Kiwi، وZakariae Attahiri يقود الجانب التقني.'],
        ['location_on', 'المدن', 'التصميم في كولونيا، والفريق في المغرب، في طنجة والدار البيضاء.'],
        ['storefront', 'المحلات', 'مطاعم ومتاجر ملابس وبقالات ومحلات ديكور وفنادق ومصبنات.'],
        ['chat', 'اللغات', 'نجيبك بالدارجة أو الفرنسية أو العربية أو الإنجليزية.'],
        ['payments', 'الثمن', 'من 150 إلى 1\u00a0499 درهم في الشهر دون احتساب الضرائب، وبلا عمولة على مبيعاتك.'],
        ['phonelink', 'الأجهزة', 'حاسوب PC أو Mac أو لوحة Android أو iPad، دون تثبيت شيء للبيع.', 'caisse.devices'],
      ] },
      { kind: 'points', title: 'ما أردنا أن نحله.', body: 'أربع مشاكل يعرفها كثير من تجار المغرب. وتتأكد من أجوبتنا بنفسك على كاشير التجربة.', points: [
        ['caisse.offline', '<b>ينقطع الإنترنت.</b> فيواصل الكاشير البيع، ويرسل المبيعات حين تعود الشبكة.'],
        ['caisse.arabic', '<b>تخرج التذكرة العربية مربعات.</b> وعندنا تخرج بحروف حقيقية.'],
        ['caisse.invoice', '<b>يطلب الزبون فاتورة.</b> فتخرج وعليها ICE وIF وRC، وضريبتها هي ضريبة التذكرة.'],
        ['caisse.manager', '<b>ينقص المال في المساء.</b> فإلغاء بيعة مؤداة يحتاج رمز المسؤول.'],
      ] },
      { kind: 'text', title: 'ما لا يفعله Kiwi', paras: [
        'لا يستخلص Kiwi الأداء بالبطاقة. يتم الأداء على جهاز البنك الذي تتعامل معه، ولا تصلنا أي معلومة من بطاقة زبونك.',
        'وليس Kiwi بنكا ولا مؤسسة أداء. مال مبيعاتك لا يمر عندنا أبدا.',
      ] },
      { kind: 'text', title: 'كيف تصل إلينا', paras: [
        'بالبريد على <a href="mailto:contact@kiwi-os.com"><bdi>contact@kiwi-os.com</bdi></a>، أو بالهاتف وواتساب على <a href="tel:+212624495159"><bdi dir="ltr">+212 624 495 159</bdi></a>. وإن كان سؤالك عن الكاشير فابدأ من <a href="/support.html">مركز المساعدة</a>.',
        'من ينشر هذا الموقع؟ الجواب في <a href="/mentions-legales.html">الإشعار القانوني</a>. وأين تذهب بياناتك؟ في صفحة <a href="/privacy.html">الخصوصية</a>.',
      ] },
      { kind: 'more', title: 'اقرأ أيضا', links: [['morocco', 'كيف تختار كاشير محلك في المغرب'], ['pricing', 'كل الأسعار، باقة بباقة'], ['price', 'كم ثمن الكاشير مع أجهزته'], ['einvoicing', 'الفاتورة الإلكترونية في المغرب']] },
    ],
    faqTitle: 'أسئلة عن Kiwi',
    faq: [
      ['من أنشأ Kiwi؟', 'Badr-Eddin Bakkioui وZakariae Attahiri. الأول يدير Kiwi، والثاني يقود الجانب التقني.'],
      ['هل Kiwi مغربي؟', 'صُنع للمغرب: أثمنة بالدرهم، وICE على الفاتورة، وتذكرة بالعربية، وبيع بلا إنترنت. يُصمَّم في كولونيا، وله فريق في طنجة والدار البيضاء.'],
      ['هل Kiwi بنك؟', 'لا. Kiwi يبيع برنامج كاشير. والأداء بالبطاقة يمر عبر جهاز بنكك، والمال لا يمر عندنا أبدا.'],
      ['أين توجد بياناتي؟', 'الموقع والتطبيق مستضافان عند Cloudflare، على شبكتها العالمية، وقد تُعالَج البيانات خارج المغرب. والتفاصيل كلها في صفحة <a href="/privacy.html">الخصوصية</a>.'],
      ['هل لـKiwi تطبيق؟', 'نعم، <a href="https://apps.apple.com/ma/app/kiwi-pro/id6807952061" target="_blank" rel="noreferrer">Kiwi Pro</a> موجود في App Store. وعلى الحاسوب أو لوحة Android يُفتح الكاشير في المتصفح.'],
    ],
    cta: { title: 'انظر بنفسك.', body: 'كاشير التجربة يُفتح بلا حساب، و15 يوما الأولى مجانية.' },
  },
};
