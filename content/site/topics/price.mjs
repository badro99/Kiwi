/* « Combien coûte une caisse enregistreuse au Maroc ? » : personne ne publiait un
 * total en dirhams. Les prix du matériel viennent d'un relevé, les nombres des
 * trois langues sortent tous d'ici, et tools/site-guides-math-test.mjs refait les
 * additions.
 *
 * Relevé du 23 déc. 2026 sur jumia.ma, première page de résultats de chaque
 * recherche : [le moins cher, le plus cher, le prix du milieu, annonces lues].
 * Pour le refaire : relire les pages de SOURCES, écarter ce qui n'est pas
 * l'appareil cherché, puis changer SURVEY, READ_ON et les trois dates écrites. */
export const READ_ON = '2026-12-23';
export const SURVEY = Object.freeze({
  printer: [459, 1300, 699, 28],
  drawer: [400, 1527, 499, 25],
  scanner: [245, 1400, 599, 33],
  screen: [4400, 7347, 6045, 15],
  pack: [5599, 6799, 6099, 6],
});
/* La moitié des tiroirs se vend entre ces deux prix. */
export const DRAWER_HALF = Object.freeze([440, 560]);
export const TABLET_FROM = 1650;
/* Kiwi Basic, hors taxes : le mois, et l'année en un paiement (content/landing-pricing.json). */
export const BASIC = Object.freeze({ month: 150, year: 1188 });

const small = SURVEY.printer[2] + SURVEY.drawer[2] + SURVEY.scanner[2];
const software = BASIC.year * 2;
export const SUMS = Object.freeze({ small, software, own: small + software, pack: SURVEY.pack[2] + software, about: Math.round(small / 100) * 100, fee: 40000 * 0.01 * 12, tax: 1000 * 1.2 });

const spaced = (n) => String(n).replace(/\B(?=(\d{3})+$)/g, '\u00a0');
const comma = (n) => String(n).replace(/\B(?=(\d{3})+$)/g, ',');
const [printer, drawer, scanner, screen, pack] = Object.values(SURVEY);
const rows = (names, show, to) => names.map((name, i) => { const [low, high, mid, count] = Object.values(SURVEY)[i]; return [name, `${show(low)} ${to} ${show(high)}`, show(mid), String(count)]; });

const JUMIA = 'https://www.jumia.ma';
const SOURCES = [
  `${JUMIA}/catalog/?q=imprimante+ticket+80mm`,
  `${JUMIA}/catalog/?q=tiroir+caisse`,
  `${JUMIA}/catalog/?q=lecteur+code+barre`,
  `${JUMIA}/mlp-caisse-tactile/`,
  `${JUMIA}/catalog/?q=caisse+enregistreuse`,
  `${JUMIA}/catalog/?q=tablette+android+10+pouces`,
];

const f = spaced, e = comma, a = spaced;
export default {
  fr: {
    crumb: 'Prix d’une caisse',
    meta: { title: 'Prix d’une caisse enregistreuse au Maroc (2026) · Kiwi', description: `Pack tactile complet : ${f(pack[0])} à ${f(pack[1])} MAD. Imprimante, tiroir et douchette : environ ${f(SUMS.about)} MAD. Les prix relevés au Maroc, et le calcul sur deux ans.` },
    eyebrow: 'Prix relevés le 23 décembre 2026', h1: 'Combien coûte une caisse enregistreuse au Maroc ?',
    deck: `Environ ${f(SUMS.about)} MAD si vous gardez votre ordinateur ou votre tablette : il ne vous manque qu’une imprimante à tickets, un tiroir et une douchette. Un pack tactile complet se vend de ${f(pack[0])} à ${f(pack[1])} MAD. Ajoutez le logiciel, s’il n’est pas compris.`,
    sections: [
      { kind: 'table', title: 'Quel est le prix du matériel de caisse ?', lede: 'Prix affichés sur Jumia Maroc le 23 décembre 2026, en dirhams, sans la livraison.',
        head: ['Matériel', 'Du moins cher au plus cher', 'Prix du milieu', 'Annonces'],
        rows: rows(['Imprimante à tickets 80 mm', 'Tiroir-caisse', 'Lecteur de codes-barres', 'Écran tactile seul', 'Pack : écran, tiroir, imprimante, lecteur'], f, 'à'),
        note: 'Le prix du milieu partage les annonces en deux moitiés : autant de moins chères que de plus chères. Nous avons lu la première page de résultats de chaque recherche. Les prix bougent, regardez-les le jour de votre achat.' },
      { kind: 'table', title: 'Combien coûte une caisse sur deux ans ?', lede: 'Le même petit commerce, avec l’appareil qu’il a déjà ou avec un pack neuf.',
        head: ['Sur deux ans, en MAD', 'Votre appareil', 'Pack complet'],
        rows: [['Matériel', f(SUMS.small), f(pack[2])], ['Logiciel', f(SUMS.software), f(SUMS.software)]], foot: ['Total', f(SUMS.own), f(SUMS.pack)],
        note: `Matériel : les prix du milieu, soit ${printer[2]} pour l’imprimante, ${drawer[2]} pour le tiroir et ${scanner[2]} pour la douchette. Logiciel : Kiwi Basic payé à l’année, ${f(BASIC.year)} MAD par an, hors taxes. S’il vous faut une tablette, les modèles Android de 10 pouces commencent vers ${f(TABLET_FROM)} MAD.` },
      { kind: 'text', title: 'Faut-il acheter une caisse complète ?', paras: [
        'Non, si vous avez déjà un ordinateur, une tablette Android ou un iPad. La caisse s’ouvre dans le navigateur et imprime sur votre imprimante thermique. Commencez par l’imprimante. Le tiroir et la douchette s’ajoutent quand vous en avez besoin.',
        'Oui, si le comptoir est vide et que vous voulez tout dans un seul carton. Demandez alors trois choses au vendeur : quel logiciel est installé dessus, qui le met à jour, et ce que coûte la licence le jour où l’appareil tombe en panne.',
      ], link: ['cost', 'Refaire le calcul avec vos chiffres'] },
      { kind: 'cards', title: 'Ce que le prix affiché ne dit pas', items: [
        ['receipt_long', 'La TVA', `Un prix de ${f(1000)} MAD hors taxes se paie ${f(SUMS.tax)} avec la TVA à 20 %.`],
        ['percent', 'La commission', `À ${f(40000)} MAD de ventes par mois, 1 % fait ${f(SUMS.fee)} MAD par an. Kiwi n’en prend pas.`],
        ['handyman', 'La réparation', 'Qui se déplace, au bout de combien de jours, et qui paie la pièce ?'],
        ['download', 'Vos données', 'Une caisse en panne garde vos ventes avec elle. Demandez où se trouve la copie.'],
        ['cloud_off', 'Internet', 'Le logiciel doit vendre quand le réseau coupe. Kiwi continue.', 'caisse.offline'],
        ['translate', 'Le ticket en arabe', 'Faites-en imprimer un avant de payer. Kiwi l’imprime en vraies lettres.', 'caisse.arabic'],
      ] },
      { kind: 'points', title: 'Ce qu’il vous faut pour démarrer avec Kiwi.', body: `Le logiciel coûte ${BASIC.month} MAD par mois, ou ${f(BASIC.year)} MAD pour l’année entière, hors taxes. Les 15 premiers jours sont gratuits.`, points: [
        ['caisse.devices', '<b>Un appareil que vous avez déjà :</b> PC, Mac, tablette Android ou iPad.'],
        ['caisse.print-direct', '<b>Une imprimante thermique,</b> en Bluetooth ou en USB, depuis Chrome ou Edge.'],
        ['caisse.scan', '<b>Une douchette USB, ou rien :</b> la caméra du téléphone lit les codes-barres.'],
        ['caisse.drawer', '<b>Un tiroir, si vous en voulez un.</b> Au restaurant et à l’épicerie, il s’ouvre à l’encaissement en espèces.'],
      ] },
      { kind: 'more', title: 'Pour décider', links: [['pricing', 'Tous les tarifs Kiwi, plan par plan'], ['cost', 'Le coût d’une caisse sur 2 ans'], ['morocco', 'Huit questions à poser au vendeur'], ['tools', 'Les outils gratuits']] },
      { kind: 'sources', title: 'Où nous avons relevé ces prix', items: ['Jumia Maroc · imprimantes à tickets 80 mm', 'Jumia Maroc · tiroirs-caisses', 'Jumia Maroc · lecteurs de codes-barres', 'Jumia Maroc · caisses tactiles', 'Jumia Maroc · caisses enregistreuses', 'Jumia Maroc · tablettes Android de 10 pouces'].map((label, i) => [label, SOURCES[i]]), note: 'Pages lues le 23 décembre 2026. Ces liens ne nous rapportent rien.' },
    ],
    faqTitle: 'Les questions sur le prix d’une caisse',
    faq: [
      ['Quel est le prix d’une caisse tactile au Maroc ?', `Le 23 décembre 2026, un pack avec écran, tiroir, imprimante et lecteur se vendait de ${f(pack[0])} à ${f(pack[1])} MAD sur Jumia Maroc. Un écran tactile seul se vendait de ${f(screen[0])} à ${f(screen[1])} MAD.`],
      ['Combien coûte une imprimante à tickets ?', `De ${printer[0]} à ${f(printer[1])} MAD pour un modèle thermique de 80 mm. Le prix du milieu, sur ${printer[3]} annonces, est de ${printer[2]} MAD.`],
      ['Combien coûte un tiroir-caisse ?', `Autour de 500 MAD. Sur ${drawer[3]} annonces, la moitié se situe entre ${DRAWER_HALF[0]} et ${DRAWER_HALF[1]} MAD.`],
      ['Combien coûte le logiciel de caisse ?', `Chez Kiwi, ${BASIC.month} MAD par mois pour une caisse simple, ou ${f(BASIC.year)} MAD en payant l’année, hors taxes. Les autres plans sont sur la page <a href="/fr/tarifs/">Tarifs</a>.`],
      ['Un téléphone ou une tablette peut-il remplacer la caisse ?', 'Oui. Kiwi s’ouvre sur une tablette Android, un iPad ou un téléphone, et la caméra lit les codes-barres. Ajoutez une imprimante thermique le jour où vos clients demandent un ticket.'],
      ['Et un logiciel de caisse gratuit ?', 'Il peut suffire pour noter des ventes. Avant de lui confier votre comptoir, vérifiez trois choses : le ticket s’imprime, la vente passe sans Internet, et vos données s’exportent.'],
    ],
    cta: { title: 'Essayez avec le matériel que vous avez.', body: '15 jours gratuits. Un ticket test sur votre imprimante, et vous savez.' },
  },
  en: {
    crumb: 'Cash register prices',
    meta: { title: 'Cash register prices in Morocco (2026) · Kiwi', description: `A full touchscreen kit costs ${e(pack[0])} to ${e(pack[1])} MAD. A printer, drawer and scanner cost about ${e(SUMS.about)} MAD. Prices read in Morocco, and the two-year total.` },
    eyebrow: 'Prices read on 23 December 2026', h1: 'How much does a cash register cost in Morocco?',
    deck: `About ${e(SUMS.about)} MAD if you keep your computer or tablet: you only need a receipt printer, a cash drawer and a scanner. A full touchscreen kit sells for ${e(pack[0])} to ${e(pack[1])} MAD. Add the software if it is not included.`,
    sections: [
      { kind: 'table', title: 'What does till hardware cost?', lede: 'Prices shown on Jumia Morocco on 23 December 2026, in dirhams, before delivery.',
        head: ['Hardware', 'Cheapest to dearest', 'Middle price', 'Listings'],
        rows: rows(['80 mm receipt printer', 'Cash drawer', 'Barcode scanner', 'Touchscreen alone', 'Kit: screen, drawer, printer, scanner'], e, 'to'),
        note: 'The middle price splits the listings in half: as many cheaper as dearer. We read the first page of results for each search. Prices move, so check them on the day you buy.' },
      { kind: 'table', title: 'What does a till cost over two years?', lede: 'The same small shop, with the device it already has or with a new kit.',
        head: ['Over two years, in MAD', 'Your device', 'Full kit'],
        rows: [['Hardware', e(SUMS.small), e(pack[2])], ['Software', e(SUMS.software), e(SUMS.software)]], foot: ['Total', e(SUMS.own), e(SUMS.pack)],
        note: `Hardware: the middle prices, which are ${printer[2]} for the printer, ${drawer[2]} for the drawer and ${scanner[2]} for the scanner. Software: Kiwi Basic paid yearly, ${e(BASIC.year)} MAD a year before tax. If you need a tablet, 10-inch Android models start at about ${e(TABLET_FROM)} MAD.` },
      { kind: 'text', title: 'Do you need to buy a full till?', paras: [
        'No, if you already have a computer, an Android tablet or an iPad. The till opens in the browser and prints on your thermal printer. Start with the printer. The drawer and the scanner can come later, when you need them.',
        'Yes, if the counter is empty and you want everything in one box. Then ask the seller three things: which software is on it, who updates it, and what the licence costs the day the machine breaks.',
      ], link: ['cost', 'Do the sum with your own figures'] },
      { kind: 'cards', title: 'What the price tag leaves out', items: [
        ['receipt_long', 'VAT', `A price of ${e(1000)} MAD before tax costs ${e(SUMS.tax)} with VAT at 20%.`],
        ['percent', 'Commission', `On ${e(40000)} MAD of sales a month, 1% comes to ${e(SUMS.fee)} MAD a year. Kiwi takes none.`],
        ['handyman', 'Repairs', 'Who comes out, after how many days, and who pays for the part?'],
        ['download', 'Your data', 'A broken till keeps your sales inside it. Ask where the copy is.'],
        ['cloud_off', 'The internet', 'The software has to sell when the network drops. Kiwi carries on.', 'caisse.offline'],
        ['translate', 'The receipt in Arabic', 'Have one printed before you pay. Kiwi prints it in real letters.', 'caisse.arabic'],
      ] },
      { kind: 'points', title: 'What you need to start with Kiwi.', body: `The software costs ${BASIC.month} MAD a month, or ${e(BASIC.year)} MAD for the whole year, before tax. The first 15 days are free.`, points: [
        ['caisse.devices', '<b>A device you already own:</b> PC, Mac, Android tablet or iPad.'],
        ['caisse.print-direct', '<b>A thermal printer,</b> over Bluetooth or USB, from Chrome or Edge.'],
        ['caisse.scan', '<b>A USB scanner, or nothing:</b> the phone’s camera reads barcodes.'],
        ['caisse.drawer', '<b>A drawer, if you want one.</b> In restaurants and groceries it opens when you take cash.'],
      ] },
      { kind: 'more', title: 'Before you decide', links: [['pricing', 'All Kiwi prices, plan by plan'], ['cost', 'What a till costs over 2 years'], ['morocco', 'Eight questions for the seller'], ['tools', 'Free tools']] },
      { kind: 'sources', title: 'Where we read these prices', items: ['Jumia Morocco · 80 mm receipt printers', 'Jumia Morocco · cash drawers', 'Jumia Morocco · barcode scanners', 'Jumia Morocco · touchscreen tills', 'Jumia Morocco · cash registers', 'Jumia Morocco · 10-inch Android tablets'].map((label, i) => [label, SOURCES[i]]), note: 'Pages read on 23 December 2026. We earn nothing from these links.' },
    ],
    faqTitle: 'Questions about the price of a till',
    faq: [
      ['How much is a touchscreen till in Morocco?', `On 23 December 2026, a kit with a screen, drawer, printer and scanner sold for ${e(pack[0])} to ${e(pack[1])} MAD on Jumia Morocco. A touchscreen alone sold for ${e(screen[0])} to ${e(screen[1])} MAD.`],
      ['How much is a receipt printer?', `From ${printer[0]} to ${e(printer[1])} MAD for an 80 mm thermal model. The middle price, over ${printer[3]} listings, is ${printer[2]} MAD.`],
      ['How much is a cash drawer?', `Around 500 MAD. Out of ${drawer[3]} listings, half fall between ${DRAWER_HALF[0]} and ${DRAWER_HALF[1]} MAD.`],
      ['How much is the software?', `With Kiwi, ${BASIC.month} MAD a month for a simple till, or ${e(BASIC.year)} MAD paid yearly, before tax. The other plans are on the <a href="/en/pricing/">pricing page</a>.`],
      ['Can a phone or a tablet replace the till?', 'Yes. Kiwi opens on an Android tablet, an iPad or a phone, and the camera reads barcodes. Add a thermal printer the day your customers ask for a receipt.'],
      ['What about free till software?', 'It can be enough to note down sales. Before you trust it with your counter, check three things: the receipt prints, a sale goes through without internet, and your data exports.'],
    ],
    cta: { title: 'Try it with the hardware you have.', body: '15 days free. One test receipt on your printer and you will know.' },
  },
  ar: {
    crumb: 'ثمن الكاشير',
    meta: { title: 'كم ثمن الكاشير في المغرب؟ أثمنة 2026 · Kiwi', description: `طقم كامل بشاشة لمس من ${a(pack[0])} إلى ${a(pack[1])} درهم. والطابعة والدرج وقارئ الباركود بنحو ${a(SUMS.about)} درهم. أثمنة من السوق المغربية، ومعها حساب سنتين.` },
    eyebrow: 'أثمنة يوم 23 دجنبر 2026', h1: 'كم ثمن الكاشير في المغرب؟',
    deck: `نحو ${a(SUMS.about)} درهم إن كان عندك حاسوب أو لوحة، فلا تنقصك إلا طابعة تذاكر ودرج وقارئ باركود. أما الطقم الكامل بشاشة اللمس فيباع من ${a(pack[0])} إلى ${a(pack[1])} درهم. وزد ثمن البرنامج إن لم يكن معه.`,
    sections: [
      { kind: 'table', title: 'كم ثمن أجهزة الكاشير؟', lede: 'أثمنة معروضة في جوميا المغرب يوم 23 دجنبر 2026، بالدرهم، دون التوصيل.',
        head: ['الجهاز', 'من الأرخص إلى الأغلى', 'الثمن الأوسط', 'العروض'],
        rows: rows(['طابعة تذاكر 80 ملم', 'درج النقود', 'قارئ الباركود', 'شاشة لمس وحدها', 'طقم: شاشة ودرج وطابعة وقارئ'], a, 'إلى'),
        note: 'الثمن الأوسط نصف العروض أرخص منه ونصفها أغلى. قرأنا الصفحة الأولى من نتائج كل بحث. والأثمنة تتغير، فانظر إليها يوم الشراء.' },
      { kind: 'table', title: 'كم يكلفك الكاشير في سنتين؟', lede: 'المحل الصغير نفسه، بالجهاز الذي عنده أو بطقم جديد.',
        head: ['في سنتين، بالدرهم', 'بجهازك', 'بطقم كامل'],
        rows: [['الأجهزة', a(SUMS.small), a(pack[2])], ['البرنامج', a(SUMS.software), a(SUMS.software)]], foot: ['المجموع', a(SUMS.own), a(SUMS.pack)],
        note: `الأجهزة بالثمن الأوسط: ${printer[2]} للطابعة و${drawer[2]} للدرج و${scanner[2]} للقارئ. والبرنامج هو Kiwi Basic بالأداء السنوي، ${a(BASIC.year)} درهم في السنة دون احتساب الضرائب. وإن احتجت لوحة، فلوحات Android بقياس 10 بوصات تبدأ من نحو ${a(TABLET_FROM)} درهم.` },
      { kind: 'text', title: 'هل تحتاج إلى طقم كامل؟', paras: [
        'لا، إن كان عندك حاسوب أو لوحة Android أو iPad. يُفتح الكاشير في المتصفح ويطبع على طابعتك الحرارية. ابدأ بالطابعة، ثم أضف الدرج والقارئ يوم تحتاج إليهما.',
        'نعم، إن كنت تفتح محلا من الصفر وتريد كل شيء في علبة واحدة. واسأل البائع ثلاثة أسئلة: أي برنامج فيه؟ ومن يحدّثه؟ وكم ثمن الرخصة إن تعطل الجهاز؟',
      ], link: ['cost', 'احسبها بأرقام محلك'] },
      { kind: 'cards', title: 'ما لا يقوله الثمن المكتوب', items: [
        ['receipt_long', 'الضريبة', `ثمن ${a(1000)} درهم دون ضريبة يصبح ${a(SUMS.tax)} مع ضريبة 20%.`],
        ['percent', 'العمولة', `إن كنت تبيع بـ${a(40000)} درهم في الشهر، فنسبة 1% منها ${a(SUMS.fee)} درهم في السنة. وKiwi لا يأخذ شيئا.`],
        ['handyman', 'الإصلاح', 'من يأتي إليك؟ وبعد كم يوم؟ ومن يؤدي ثمن القطعة؟'],
        ['download', 'بياناتك', 'إذا تعطل الكاشير بقيت مبيعاتك داخله. اسأل أين توجد النسخة.'],
        ['cloud_off', 'الإنترنت', 'يجب أن يبيع البرنامج حين تنقطع الشبكة. وKiwi لا يتوقف.', 'caisse.offline'],
        ['translate', 'التذكرة بالعربية', 'اطلب أن يطبعوا لك واحدة قبل أن تؤدي. Kiwi يطبعها بحروف حقيقية.', 'caisse.arabic'],
      ] },
      { kind: 'points', title: 'ما تحتاج إليه لتبدأ مع Kiwi.', body: `ثمن البرنامج ${BASIC.month} درهم في الشهر، أو ${a(BASIC.year)} درهم للسنة كلها، دون احتساب الضرائب. و15 يوما الأولى مجانية.`, points: [
        ['caisse.devices', '<b>جهاز عندك من قبل:</b> حاسوب PC أو Mac أو لوحة Android أو iPad.'],
        ['caisse.print-direct', '<b>طابعة حرارية</b> بالبلوتوث أو USB، من Chrome أو Edge.'],
        ['caisse.scan', '<b>قارئ USB، أو لا شيء:</b> كاميرا الهاتف تقرأ الباركود.'],
        ['caisse.drawer', '<b>درج، إن أردت.</b> وفي المطعم والبقالة يُفتح وحده عند الأداء نقدا.'],
      ] },
      { kind: 'more', title: 'قبل أن تقرر', links: [['pricing', 'كل أسعار Kiwi، باقة بباقة'], ['cost', 'كم يكلف الكاشير في سنتين'], ['morocco', 'ثمانية أسئلة تطرحها على البائع'], ['tools', 'أدوات مجانية']] },
      { kind: 'sources', title: 'أين قرأنا هذه الأثمنة', items: ['جوميا المغرب · طابعات التذاكر 80 ملم', 'جوميا المغرب · أدراج النقود', 'جوميا المغرب · قارئات الباركود', 'جوميا المغرب · كاشير بشاشة لمس', 'جوميا المغرب · آلات الكاشير', 'جوميا المغرب · لوحات Android بقياس 10 بوصات'].map((label, i) => [label, SOURCES[i]]), note: 'قُرئت الصفحات يوم 23 دجنبر 2026. ولا نربح شيئا من هذه الروابط.' },
    ],
    faqTitle: 'أسئلة عن ثمن الكاشير',
    faq: [
      ['كم ثمن كاشير بشاشة لمس في المغرب؟', `يوم 23 دجنبر 2026، كان الطقم الذي فيه شاشة ودرج وطابعة وقارئ يباع من ${a(pack[0])} إلى ${a(pack[1])} درهم في جوميا المغرب. والشاشة وحدها من ${a(screen[0])} إلى ${a(screen[1])} درهم.`],
      ['كم ثمن طابعة التذاكر؟', `من ${printer[0]} إلى ${a(printer[1])} درهم لطابعة حرارية 80 ملم. والثمن الأوسط في ${printer[3]} عرضا هو ${printer[2]} درهم.`],
      ['كم ثمن درج النقود؟', `نحو 500 درهم. في ${drawer[3]} عرضا، نصفها بين ${DRAWER_HALF[0]} و${DRAWER_HALF[1]} درهم.`],
      ['كم ثمن برنامج الكاشير؟', `مع Kiwi، ${BASIC.month} درهم في الشهر لكاشير بسيط، أو ${a(BASIC.year)} درهم بالأداء السنوي، دون احتساب الضرائب. وباقي الباقات في صفحة <a href="/ar/الأسعار/">الأسعار</a>.`],
      ['هل يعوّض الهاتف أو اللوحة آلة الكاشير؟', 'نعم. يُفتح Kiwi على لوحة Android أو iPad أو هاتف، والكاميرا تقرأ الباركود. وأضف طابعة حرارية يوم يطلب زبناؤك التذكرة.'],
      ['وماذا عن برنامج كاشير مجاني؟', 'قد يكفيك لتسجيل المبيعات. وقبل أن تعتمد عليه في محلك تأكد من ثلاثة أمور: أن التذكرة تُطبع، وأن البيع يمر بلا إنترنت، وأن بياناتك تُحمَّل متى شئت.'],
    ],
    cta: { title: 'جرّب بالأجهزة التي عندك.', body: '15 يوما مجانا. تذكرة واحدة على طابعتك، وتعرف الجواب.' },
  },
};
