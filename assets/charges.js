/* Kiwi · CHARGES · window.KiwiCharges
 * ---------------------------------------------------------------------------
 * Le loyer, l'électricité, l'assurance, les abonnements : ce que le commerce
 * paie qu'il vende ou non. Plus le taux des charges sociales patronales et ce
 * que la carte ou Glovo prélèvent sur chaque vente. Avec ça, la page Marges
 * passe de « ce que chaque plat rapporte » à « ce que le commerce gagne ».
 *
 * Le calcul vit dans assets/charges-engine.js (pur, testé par
 * tools/charges-test.js). Ce fichier en est la surface :
 *   · le document `charges`, par établissement, synchronisé entre appareils
 *     (/api/store le réserve au propriétaire : une caisse appairée n'en lit
 *     qu'une copie vide et ne peut pas l'écrire) ;
 *   · l'éditeur (un tiroir) : les lignes, leur date d'effet, le taux social,
 *     les commissions des moyens de paiement et des canaux réellement vus ;
 *   · le résultat d'une période et le seuil de rentabilité du mois, pour
 *     finance.js, l'assistant et la Santé Kiwi.
 *
 * Les salaires ne se saisissent PAS ici : ils viennent d'Équipe
 * (KiwiTeam.labour, le calcul même de Paie & planning). Une seule saisie.
 *
 * Charge-moi APRÈS venue-store.js, cost.js et charges-engine.js. */
(function () {
  'use strict';
  const E = window.KiwiChargesEngine;
  if (!E || !window.KiwiStore || !window.KiwiStore.define) {
    console.warn('charges.js loaded before venue-store.js or charges-engine.js');
    return;
  }

  const isEmptyDoc = (d) => {
    const n = E.normalize(d);
    return !n.lines.length && n.social.rate == null
      && !Object.keys(n.commissions.methods).length && !Object.keys(n.commissions.channels).length
      && !Object.keys(n.packaging.channels).length && !Object.keys(n.packaging.items).length;
  };
  const store = window.KiwiStore.define('charges', {
    cloud: 'charges',
    blank: E.blank,
    isEmpty: isEmptyDoc,
    merge: (mine, theirs) => E.merge(mine, theirs),
  });
  const subs = new Set();
  const notify = (what) => subs.forEach((fn) => { try { fn(what); } catch (_) {} });
  store.subscribe(() => notify());
  window.addEventListener('kiwi-team-changed', () => notify());   // un salaire arrivé ou modifié : le résultat et la marge le comptent tout de suite
  /* Emballages comptés au stock (KiwiCost.packaging) : le calcul pur reçoit
   * leur coût par vente et par plat, jamais le document des coûts. */
  const packStock = () => {
    try {
      const P = window.KiwiCost && window.KiwiCost.packaging, r = P && P.rules();
      if (!r || !r.on) return null;
      return {
        sale: (s, rows) => { const f = P.forSale(r, { channel: s && s.channel, orders: s && s.orders, split: s && s.split, lines: rows && rows.length ? rows : [{ qty: 1 }] }); return { order: P.costOf(r, f.order).total, items: P.costOf(r, f.items).total }; },
        item: (id) => P.costOf(r, r.byItem[id] || []).total,
        counts: (c) => P.chanOf(r, c) != null,
      };
    } catch (_) { return null; }
  };
  const doc = () => { const d = E.normalize(store.get()), p = packStock(); if (p) d.packStock = p; return d; };

  /* ─────────────────────────── vocabulaire ─────────────────────────── */
  const lang = () => (window.KiwiI18n && window.KiwiI18n.getLang && window.KiwiI18n.getLang()) || 'fr';
  const esc = (v) => String(v == null ? '' : v).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const CATS = ['rent', 'utilities', 'telecom', 'insurance', 'accounting', 'financing', 'software', 'maintenance', 'marketing', 'social', 'taxes', 'other'];
  const STR = {
    fr: {
      cat: { rent: 'Loyer', utilities: 'Électricité et eau', telecom: 'Internet et téléphone', insurance: 'Assurance', accounting: 'Comptable', financing: 'Crédit ou leasing', software: 'Logiciels et abonnements', maintenance: 'Entretien', marketing: 'Publicité', social: 'Réseaux sociaux', taxes: 'Taxes locales', other: 'Autre charge' },
      freq: { month: 'par mois', quarter: 'par trimestre', year: 'par an' },
      method: { card: 'Carte bancaire', tap: 'Sans contact', qr: 'Paiement QR', wallet: 'Portefeuille mobile', delivery: 'Paiement à la livraison', link: 'Lien de paiement' },
      drawerT: 'Charges et commissions',
      drawerS: 'Ce que vous payez, que vous vendiez ou non',
      fixedT: 'Charges fixes',
      fixedHelp: 'Le montant tel qu’il est facturé. Une charge annuelle est répartie sur ses douze mois.',
      add: 'Ajouter',
      label: 'Libellé',
      amount: 'Montant (MAD)',
      every: 'Fréquence',
      from: 'À partir de',
      remove: 'Retirer',
      removeAria: (l) => `Retirer ${l}`,
      undo: 'Annuler le retrait',
      removedFrom: 'Retirée à partir de',
      removedKeep: 'Les mois d’avant la gardent.',
      stoppedN: (n) => `${n} charge${n > 1 ? 's' : ''} arrêtée${n > 1 ? 's' : ''}, gardée${n > 1 ? 's' : ''} dans les mois où elle${n > 1 ? 's' : ''} pesai${n > 1 ? 'en' : ''}t.`,
      noLines: 'Aucune charge pour l’instant. Commencez par le loyer.',
      staffT: 'Personnel',
      staffFrom: (a, s, r) => `${a} par mois de salaires de base, lus dans Équipe${s ? ` (${s} salarié${s > 1 ? 's' : ''}` : ''}${r ? `${s ? ', ' : ' ('}${r} payé${r > 1 ? 's' : ''} à l’heure` : ''}${s || r ? ')' : ''}.`,
      staffNone: 'Aucun salaire ni taux horaire dans Équipe : le personnel n’est pas compté.',
      staffOpen: 'Ouvrir Équipe',
      social: 'Charges sociales patronales (%)',
      socialHelp: 'Ajoutées aux salaires d’Équipe. Au Maroc, CNSS, AMO et taxe de formation font souvent un peu plus de 21 %. Vérifiez avec votre comptable.',
      commT: 'Commissions',
      commHelp: 'Le pourcentage que la banque ou la plateforme garde sur chaque vente. Seuls les moyens et canaux vus dans vos ventes sont proposés.',
      commMethods: 'Moyens de paiement',
      /* Décision Bank Al-Maghrib n° 265/W/2026 du 6 juillet 2026 (communiqué
       * conjoint BAM et Conseil de la concurrence). Un repère, jamais un
       * chiffre pré-rempli : le taux du commerçant est celui de son relevé. */
      commCap: "Repère : depuis le 1er octobre 2026, Bank Al-Maghrib plafonne l'interchange des cartes marocaines à 0,50 % HT, et à 0,15 % pour le commerce de proximité. Votre taux total l'inclut, plus la marge de votre banque : reprenez celui de votre relevé.",
      commChannels: 'Plateformes de vente',
      packT: 'Emballages',
      packHelp: 'Ce que coûte l’emballage quand la commande sort : par commande (sac, carton de livraison) et par article (boîte à pizza, gobelet). Sur place : rien. Déduit tout seul de la marge.',
      packOrder: 'Par commande', packItems: 'Par article qui sort', packNoItems: 'Les articles vendus à emporter ou en livraison apparaîtront ici.',
      errPack: 'Entre 0 et 1 000 MAD.',
      packStockOn: (n) => `Comptés au stock · ${n} emballage${n > 1 ? 's' : ''} réglé${n > 1 ? 's' : ''}. Ils sortent du stock avec les ventes, à leur prix d'achat.`,
      packStockOff: 'Vos sacs et emballages s’achètent chez un fournisseur : comptez-les au stock, la marge prend leur vrai prix.',
      packStockGo: 'Régler les emballages au stock',
      chan: { takeaway: 'À emporter', emporter: 'À emporter', delivery: 'Livraison', livraison: 'Livraison maison', counter: 'Comptoir', '': 'Sans canal' },
      save: 'Enregistrer',
      cancel: 'Annuler',
      saved: 'Charges enregistrées',
      savedDesc: 'Dépenses et Analyse du menu en tiennent compte.',
      errAmount: 'Un montant positif, en MAD.',
      errRate: 'Entre 0 et 60 %.',
      errLabel: 'Donnez-lui un nom.',
      /* la carte de Marges */
      cardT: 'Charges fixes',
      cardMonth: 'Par mois',
      cardStaff: 'Personnel, charges comprises',
      cardStaffNoSocial: 'Personnel (charges sociales non réglées)',
      cardFixed: 'Charges fixes',
      cardTotal: 'À couvrir chaque mois',
      cardEdit: 'Modifier',
      cardEmptyH: 'Votre vrai résultat commence ici',
      cardEmptyP: 'Loyer, électricité, abonnements, commissions de la carte : renseignez-les une fois et Kiwi vous montre ce que le commerce gagne vraiment, après tout.',
      cardEmptyCta: 'Renseigner mes charges',
      cardComm: (n) => `${n} taux de commission réglé${n > 1 ? 's' : ''}`,
      panSub: 'À couvrir chaque mois, que vous vendiez ou non.',
      dayOpen: (t, m, n, d) => `Charges fixes et salaires : ${t} en ${m}, divisés par ${n} jours d’ouverture, soit ${d} par jour.`,
      dayAll: (t, m, n, d) => `Charges fixes et salaires : ${t} en ${m}, divisés par les ${n} jours du mois, soit ${d} par jour.`,
      dayMany: (t, m, d) => `Charges fixes et salaires : ${t} en ${m}, divisés par les jours de chaque établissement, soit ${d} par jour.`,
      dayNow: (p, d) => `${p} de la journée d’aujourd’hui est passée : ${d} comptés pour l’instant.`,
      panUnit: 'MAD par mois',
      panStaffHint: 'Lu dans Équipe',
      panSpread: { quarter: 'Trimestriel, réparti sur 3 mois', year: 'Annuel, réparti sur 12 mois' },
      panSocial: (p) => `Charges sociales ${p}`,
      panMore: (n) => `${n} autre${n > 1 ? 's' : ''}`,
      panAfter: 'Reste ce mois après charges',
      panQuick: 'Ajouter une charge',
      beReached: 'du seuil atteint',
      beSoldShort: 'Vendu à ce jour',
      bePaceShort: 'Au rythme actuel',
      beT: 'Seuil de rentabilité',
      beSub: (m) => `Mois de ${m}`,
      beNeed: 'Ventes à faire ce mois',
      bePerDay: (n, open) => `soit ${n} par jour ${open ? 'd’ouverture' : 'calendaire'}`,
      beSold: 'Vendu ce mois à ce jour',
      bePace: 'Au rythme des jours écoulés',
      beTrack: (n, p) => `Sur vos ${n} derniers mois, ce rythme s’est trompé de ${p} en moyenne à ce stade du mois.`,
      beAhead: (a) => `À ce rythme, ${a} au-dessus du seuil`,
      beBehind: (a) => `À ce rythme, il manquera ${a} pour l’atteindre`,
      beBasis: (p) => `Calculé avec la marge, les emballages et les commissions des 30 derniers jours (${p} de ce qui reste après coût matière, emballages et commissions).`,
      beCivil: 'Horaires d’ouverture non renseignés : les jours calendaires servent de base.',
      beNoPace: 'Le rythme du mois se lira dès la fin de la première journée.',
      beNoCosts: 'Renseignez vos charges pour connaître le chiffre à atteindre.',
      beTooFew: 'Il faut connaître le coût d’au moins la moitié de vos ventes pour calculer un seuil juste.',
      beNoSales: 'Pas assez de ventes sur 30 jours pour mesurer votre marge.', beWait: 'Kiwi relit vos ventes.',
      beNegative: 'Sur 30 jours, coût matière et commissions dépassent vos ventes : aucun volume ne couvre les charges à ces prix.',
    },
    en: {
      cat: { rent: 'Rent', utilities: 'Electricity and water', telecom: 'Internet and phone', insurance: 'Insurance', accounting: 'Accountant', financing: 'Loan or lease', software: 'Software and subscriptions', maintenance: 'Maintenance', marketing: 'Advertising', social: 'Social media', taxes: 'Local taxes', other: 'Other cost' },
      freq: { month: 'per month', quarter: 'per quarter', year: 'per year' },
      method: { card: 'Bank card', tap: 'Contactless', qr: 'QR payment', wallet: 'Mobile wallet', delivery: 'Cash on delivery', link: 'Payment link' },
      drawerT: 'Costs and fees',
      drawerS: 'What you pay whether you sell or not',
      fixedT: 'Fixed costs',
      fixedHelp: 'The amount as invoiced. A yearly cost is spread over its twelve months.',
      add: 'Add',
      label: 'Label',
      amount: 'Amount (MAD)',
      every: 'Frequency',
      from: 'Starting',
      remove: 'Remove',
      removeAria: (l) => `Remove ${l}`,
      undo: 'Undo',
      removedFrom: 'Removed from',
      removedKeep: 'Earlier months keep it.',
      stoppedN: (n) => `${n} stopped cost${n > 1 ? 's' : ''}, kept in the months ${n > 1 ? 'they' : 'it'} applied to.`,
      noLines: 'No costs yet. Start with the rent.',
      staffT: 'Staff',
      staffFrom: (a, s, r) => `${a} a month in base salaries, read from Team${s ? ` (${s} salaried` : ''}${r ? `${s ? ', ' : ' ('}${r} paid hourly` : ''}${s || r ? ')' : ''}.`,
      staffNone: 'No salary or hourly rate in Team: staff is not counted.',
      staffOpen: 'Open Team',
      social: 'Employer social charges (%)',
      socialHelp: 'Added to the salaries from Team. In Morocco, CNSS, AMO and the training levy often come to a little over 21 %. Check with your accountant.',
      commT: 'Fees',
      commHelp: 'The percentage the bank or the platform keeps on each sale. Only the methods and channels seen in your sales are listed.',
      commMethods: 'Payment methods',
      commCap: "For reference: since 1 October 2026, Bank Al-Maghrib caps interchange on Moroccan cards at 0.50 % excl. tax, and 0.15 % for local shops. Your total rate includes it plus your bank's margin: use the one on your statement.",
      commChannels: 'Sales platforms',
      packT: 'Packaging',
      packHelp: 'What packaging costs when the order leaves: per order (bag, delivery box) and per item (pizza box, cup). Dine-in: nothing. Taken off the margin automatically.',
      packOrder: 'Per order', packItems: 'Per item that leaves', packNoItems: 'Items sold for takeaway or delivery will show here.',
      errPack: 'Between 0 and 1,000 MAD.',
      packStockOn: (n) => `Counted in stock · ${n} packaging item${n > 1 ? 's' : ''} set. They leave stock with your sales, at their purchase price.`,
      packStockOff: 'Your bags and packaging are bought from a supplier: count them in stock and the margin uses their real price.',
      packStockGo: 'Set packaging in stock',
      chan: { takeaway: 'Takeaway', emporter: 'Takeaway', delivery: 'Delivery', livraison: 'Own delivery', counter: 'Counter', '': 'No channel' },
      save: 'Save',
      cancel: 'Cancel',
      saved: 'Costs saved',
      savedDesc: 'Expenses and Menu analysis now include them.',
      errAmount: 'A positive amount, in MAD.',
      errRate: 'Between 0 and 60 %.',
      errLabel: 'Give it a name.',
      cardT: 'Fixed costs',
      cardMonth: 'Per month',
      cardStaff: 'Staff, charges included',
      cardStaffNoSocial: 'Staff (social charges not set)',
      cardFixed: 'Fixed costs',
      cardTotal: 'To cover each month',
      cardEdit: 'Edit',
      cardEmptyH: 'Your real result starts here',
      cardEmptyP: 'Rent, electricity, subscriptions, card fees: enter them once and Kiwi shows what the business really earns, after everything.',
      cardEmptyCta: 'Enter my costs',
      cardComm: (n) => `${n} fee rate${n > 1 ? 's' : ''} set`,
      panSub: 'To cover each month, whether you sell or not.',
      dayOpen: (t, m, n, d) => `Fixed costs and salaries: ${t} in ${m}, divided by ${n} opening days, so ${d} a day.`,
      dayAll: (t, m, n, d) => `Fixed costs and salaries: ${t} in ${m}, divided by the ${n} days of the month, so ${d} a day.`,
      dayMany: (t, m, d) => `Fixed costs and salaries: ${t} in ${m}, divided by each shop’s days, so ${d} a day.`,
      dayNow: (p, d) => `${p} of today has passed: ${d} counted for now.`,
      panUnit: 'MAD a month',
      panStaffHint: 'Read from Team',
      panSpread: { quarter: 'Quarterly, spread over 3 months', year: 'Yearly, spread over 12 months' },
      panSocial: (p) => `Social charges ${p}`,
      panMore: (n) => `${n} more`,
      panAfter: 'Left this month after costs',
      panQuick: 'Add a cost',
      beReached: 'of break-even reached',
      beSoldShort: 'Sold so far',
      bePaceShort: 'At this pace',
      beT: 'Break-even',
      beSub: (m) => `${m}`,
      beNeed: 'Sales needed this month',
      bePerDay: (n, open) => `that is ${n} per ${open ? 'opening' : 'calendar'} day`,
      beSold: 'Sold this month so far',
      bePace: 'At the pace of the days so far',
      beTrack: (n, p) => `Over your last ${n} months, this pace was off by ${p} on average at this point of the month.`,
      beAhead: (a) => `At this pace, ${a} above break-even`,
      beBehind: (a) => `At this pace, ${a} short of break-even`,
      beBasis: (p) => `Based on the margin, packaging and fees of the last 30 days (${p} left after cost of goods, packaging and fees).`,
      beCivil: 'Opening hours not set: calendar days are used.',
      beNoPace: 'The month’s pace shows once the first day is over.',
      beNoCosts: 'Enter your costs to see the figure to reach.',
      beTooFew: 'At least half of your sales need a cost to compute a fair break-even.',
      beNoSales: 'Not enough sales over 30 days to measure your margin.', beWait: 'Kiwi is reading your sales.',
      beNegative: 'Over 30 days, cost of goods and fees exceed your sales: no volume covers the costs at these prices.',
    },
    ar: {
      cat: { rent: 'الإيجار', utilities: 'الكهرباء والماء', telecom: 'الإنترنت والهاتف', insurance: 'التأمين', accounting: 'المحاسب', financing: 'قرض أو إيجار تمويلي', software: 'البرامج والاشتراكات', maintenance: 'الصيانة', marketing: 'الإشهار', social: 'مواقع التواصل', taxes: 'الضرائب المحلية', other: 'مصروف آخر' },
      freq: { month: 'شهريًا', quarter: 'كل ثلاثة أشهر', year: 'سنويًا' },
      method: { card: 'البطاقة البنكية', tap: 'الدفع اللاتلامسي', qr: 'الدفع بالرمز', wallet: 'المحفظة الإلكترونية', delivery: 'الدفع عند التسليم', link: 'رابط الدفع' },
      drawerT: 'المصاريف والعمولات',
      drawerS: 'ما تدفعه سواء بعت أم لا',
      fixedT: 'المصاريف الثابتة',
      fixedHelp: 'المبلغ كما هو في الفاتورة. المصروف السنوي يوزَّع على اثني عشر شهرًا.',
      add: 'إضافة',
      label: 'الاسم',
      amount: 'المبلغ (درهم)',
      every: 'الدورية',
      from: 'ابتداءً من',
      remove: 'إزالة',
      removeAria: (l) => `إزالة ${l}`,
      undo: 'التراجع عن الإزالة',
      removedFrom: 'أزيل ابتداءً من',
      removedKeep: 'الأشهر السابقة تحتفظ به.',
      stoppedN: (n) => `${n} مصاريف متوقفة، محفوظة في الأشهر التي احتُسبت فيها.`,
      noLines: 'لا توجد مصاريف بعد. ابدأ بالإيجار.',
      staffT: 'المستخدمون',
      staffFrom: (a, s, r) => `${a} شهريًا من الأجور الأساسية، مأخوذة من الفريق${s ? ` (${s} أجير` : ''}${r ? `${s ? '، ' : ' ('}${r} بأجر بالساعة` : ''}${s || r ? ')' : ''}.`,
      staffNone: 'لا أجر ولا سعر ساعة في الفريق: لا تُحتسب كلفة المستخدمين.',
      staffOpen: 'فتح الفريق',
      social: 'التحملات الاجتماعية للمشغل (%)',
      socialHelp: 'تضاف إلى أجور الفريق. في المغرب، الضمان الاجتماعي والتأمين الإجباري عن المرض ورسم التكوين تتجاوز غالبًا 21 % بقليل. تحقق مع محاسبك.',
      commT: 'العمولات',
      commHelp: 'النسبة التي يحتفظ بها البنك أو المنصة من كل عملية بيع. تظهر فقط وسائل الدفع والقنوات الموجودة في مبيعاتك.',
      commMethods: 'وسائل الدفع',
      commCap: 'للعلم: منذ 1 أكتوبر 2026، يحدد بنك المغرب سقف عمولة التبادل للبطاقات المغربية في 0,50 % دون احتساب الرسوم، و0,15 % لتجارة القرب. يشمل سعرك الإجمالي هذه العمولة وهامش بنكك: استعمل السعر المذكور في كشف حسابك.',
      commChannels: 'منصات البيع',
      packT: 'التغليف',
      packHelp: 'تكلفة التغليف حين يخرج الطلب: لكل طلب (كيس، علبة توصيل) ولكل منتج (علبة بيتزا، كوب). في المحل: لا شيء. تُخصم تلقائياً من الهامش.',
      packOrder: 'لكل طلب', packItems: 'لكل منتج يخرج', packNoItems: 'ستظهر هنا المنتجات المبيعة للأخذ أو للتوصيل.',
      errPack: 'بين 0 و1000 درهم.',
      packStockOn: (n) => `محسوبة في المخزون · ${n} من مواد التغليف. تخرج من المخزون مع المبيعات بسعر شرائها.`,
      packStockOff: 'الأكياس ومواد التغليف تُشترى من مورد: احسبها في المخزون لتأخذ الهامش سعرها الحقيقي.',
      packStockGo: 'ضبط التغليف في المخزون',
      chan: { takeaway: 'للأخذ', emporter: 'للأخذ', delivery: 'التوصيل', livraison: 'التوصيل الخاص', counter: 'الكونطوار', '': 'دون قناة' },
      save: 'حفظ',
      cancel: 'إلغاء',
      saved: 'تم حفظ المصاريف',
      savedDesc: 'المصاريف وتحليل القائمة يأخذانها بعين الاعتبار.',
      errAmount: 'مبلغ موجب بالدرهم.',
      errRate: 'بين 0 و60 %.',
      errLabel: 'أعطه اسمًا.',
      cardT: 'المصاريف الثابتة',
      cardMonth: 'شهريًا',
      cardStaff: 'المستخدمون مع التحملات',
      cardStaffNoSocial: 'المستخدمون (التحملات الاجتماعية غير محددة)',
      cardFixed: 'المصاريف الثابتة',
      cardTotal: 'ما يجب تغطيته كل شهر',
      cardEdit: 'تعديل',
      cardEmptyH: 'نتيجتك الحقيقية تبدأ هنا',
      cardEmptyP: 'الإيجار، الكهرباء، الاشتراكات، عمولات البطاقة: أدخلها مرة واحدة ويعرض Kiwi ما يربحه المحل فعلًا بعد كل شيء.',
      cardEmptyCta: 'إدخال مصاريفي',
      cardComm: (n) => `${n} نسب عمولة محددة`,
      panSub: 'تجب تغطيتها كل شهر، سواء بعتم أم لا.',
      dayOpen: (t, m, n, d) => `المصاريف الثابتة والأجور: ${t} في ${m}، مقسومة على ${n} يوم عمل، أي ${d} في اليوم.`,
      dayAll: (t, m, n, d) => `المصاريف الثابتة والأجور: ${t} في ${m}، مقسومة على ${n} يومًا في الشهر، أي ${d} في اليوم.`,
      dayMany: (t, m, d) => `المصاريف الثابتة والأجور: ${t} في ${m}، مقسومة على أيام كل متجر، أي ${d} في اليوم.`,
      dayNow: (p, d) => `مرّ ${p} من يوم العمل الحالي: ${d} محسوبة حتى الآن.`,
      panUnit: 'درهم في الشهر',
      panStaffHint: 'مأخوذة من الفريق',
      panSpread: { quarter: 'فصلية، موزعة على 3 أشهر', year: 'سنوية، موزعة على 12 شهرًا' },
      panSocial: (p) => `التكاليف الاجتماعية ${p}`,
      panMore: (n) => `${n} أخرى`,
      panAfter: 'المتبقي هذا الشهر بعد المصاريف',
      panQuick: 'إضافة مصروف',
      beReached: 'من العتبة',
      beSoldShort: 'المبيع حتى الآن',
      bePaceShort: 'بالوتيرة الحالية',
      beT: 'عتبة المردودية',
      beSub: (m) => `شهر ${m}`,
      beNeed: 'المبيعات اللازمة هذا الشهر',
      bePerDay: (n, open) => `أي ${n} في كل يوم ${open ? 'عمل' : 'تقويمي'}`,
      beSold: 'المبيعات هذا الشهر حتى الآن',
      bePace: 'بوتيرة الأيام الماضية',
      beTrack: (n, p) => `خلال أشهرك الـ${n} الأخيرة، أخطأ هذا الإيقاع بنسبة ${p} في المتوسط عند هذه المرحلة من الشهر.`,
      beAhead: (a) => `بهذه الوتيرة، ${a} فوق العتبة`,
      beBehind: (a) => `بهذه الوتيرة، سينقص ${a} لبلوغ العتبة`,
      beBasis: (p) => `محسوبة بهامش وتغليف وعمولات آخر 30 يومًا (${p} يبقى بعد تكلفة المواد والتغليف والعمولات).`,
      beCivil: 'ساعات العمل غير محددة: تُعتمد الأيام التقويمية.',
      beNoPace: 'تظهر وتيرة الشهر بعد انتهاء اليوم الأول.',
      beNoCosts: 'أدخل مصاريفك لمعرفة الرقم المطلوب.',
      beTooFew: 'يجب معرفة تكلفة نصف مبيعاتك على الأقل لحساب عتبة صحيحة.',
      beNoSales: 'المبيعات غير كافية خلال 30 يومًا لقياس هامشك.', beWait: 'يقرأ Kiwi مبيعاتك.',
      beNegative: 'خلال 30 يومًا، تكلفة المواد والعمولات تفوق مبيعاتك: لا يوجد حجم يغطي المصاريف بهذه الأسعار.',
    },
  };
  const S = () => STR[lang()] || STR.fr;
  const locale = () => (lang() === 'en' ? 'en-GB' : lang() === 'ar' ? 'ar-MA' : 'fr-FR');
  const cash = (n) => {
    const v = Math.round((+n || 0) * 100) / 100;
    const d = Number.isInteger(v) ? 0 : 2;
    try { return `${new Intl.NumberFormat(lang() === 'en' ? 'en-GB' : 'fr-FR', { minimumFractionDigits: d, maximumFractionDigits: d }).format(v)} MAD`; }
    catch (_) { return `${v.toFixed(d)} MAD`; }
  };
  const round0 = (n) => cash(Math.round(+n || 0));
  const pctTxt = (n) => `${(Math.round(n * 10) / 10).toLocaleString(lang() === 'en' ? 'en-GB' : 'fr-FR')} %`;
  function monthLabel(month) {
    try {
      const d = new Date(Date.UTC(+month.slice(0, 4), +month.slice(5, 7) - 1, 15));
      return new Intl.DateTimeFormat(locale(), { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(d);
    } catch (_) { return month; }
  }
  const methodLabel = (m) => (S().method[m] || (m.charAt(0).toUpperCase() + m.slice(1)));
  const channelLabel = (c) => {
    const known = { glovo: 'Glovo', yassir: 'Yassir', kooul: 'Kooul', livraison: 'Livraison maison', jumia: 'Jumia Food', shopify: 'Shopify', whatsapp: 'WhatsApp', uber: 'Uber Eats', deliveroo: 'Deliveroo', kaalix: 'Kaalix' };
    return known[c] || (S().chan || {})[c] || (/^pf[a-z]+$/.test(c) ? c.charAt(2).toUpperCase() + c.slice(3) : c.charAt(0).toUpperCase() + c.slice(1));   // pf + nom : une plateforme ajoutée (assets/delivery.js)
  };
  const icon = (name, size) => {
    try { return window.KiwiIcon && window.KiwiIcon.svg ? window.KiwiIcon.svg(name, size || 18) : ''; } catch (_) { return ''; }
  };

  /* ─────────────────────────── le temps ─────────────────────────── */
  const ISO = /^\d{4}-\d{2}-\d{2}$/;
  /* La journée de caisse en cours (5 h), celle de l'accueil et de Marges. */
  function today() {
    try { const d = window.KiwiDateRange && window.KiwiDateRange.selectedBusinessDay && window.KiwiDateRange.selectedBusinessDay('aujourdhui'); if (ISO.test(d)) return d; } catch (_) {}
    try { const d = window.KiwiDayReport && window.KiwiDayReport.today && window.KiwiDayReport.today(); if (ISO.test(d)) return d; } catch (_) {}
    const t = new Date(Date.now() - 5 * 3600e3);
    return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`;
  }
  /* Les journées d'une période de Marges, dans la même convention que
   * KiwiDateRange.bounds : la journée en cours comprise. */
  function daysFor(range) {
    const t = today();
    if (range === 'hier') return [E.days.addDays(t, -1)];
    const n = range === 'septJours' ? 7 : range === 'trenteJours' ? 30 : 1;
    return E.days.lastDays(t, n);
  }
  function dayStart(day) {
    try {
      const b = window.KiwiDayReport && window.KiwiDayReport.dayBounds && window.KiwiDayReport.dayBounds(day);
      if (b && isFinite(b.from)) return b.from;
    } catch (_) {}
    return new Date(`${day}T05:00:00`).getTime();
  }
  function isOpen(day) {
    try {
      const H = window.KiwiHours;
      if (!H || !H.isConfigured || !H.isConfigured()) return null;
      const r = H.periodsOn(day);
      return !!(r && r.periods && r.periods.length);
    } catch (_) { return null; }
  }
  function labour(days, here) {
    try { return window.KiwiTeam && window.KiwiTeam.labour ? window.KiwiTeam.labour(days, here) : null; } catch (_) { return null; }
  }
  function knownSales() {
    try { const vid = window.KiwiStore.currentVenue && window.KiwiStore.currentVenue(); return (window.KiwiSales && window.KiwiSales.list && window.KiwiSales.list(vid)) || []; } catch (_) { return []; }
  }
  /* La paie d'une période part du mois de la première vente que Kiwi connaît,
   * comme un loyer saisi (startNew, plus bas) : « Cette année » d'un commerce
   * arrivé en octobre ne porte pas neuf mois de salaires sans une vente en face.
   * La même règle au serveur : functions/api/_overheads.js › o.first. */
  function labourSinceOpening(inHand) {
    /* Les ventes que la page tient déjà comptent aussi : un trimestre qu'elle affiche a bien été travaillé. */
    const first = ([firstSaleMonth(knownSales()), firstSaleMonth(inHand)].filter(Boolean).sort()[0] || E.days.monthOf(today())) + '-01';
    return (days) => labour(days.filter((d) => d >= first));
  }
  const netOfFor = (basis) => (x) => {
    try { return window.KiwiCost && window.KiwiCost.netOf ? window.KiwiCost.netOf(x, basis) : x; } catch (_) { return x; }
  };

  /* ─────────────────────────── le résultat ─────────────────────────── */
  /* Le résultat d'une période de Marges, à partir du registre que la page a
   * déjà calculé (pas un second) et de son résumé. */
  /* La part écoulée de la journée de caisse en cours (05:00 → 05:00, la
   * journée de KiwiDayReport), entre 0 et 1. */
  function elapsedShare(day, now) {
    const t = now == null ? Date.now() : now;
    const a = dayStart(day), b = dayStart(E.days.addDays(day, 1));
    if (!(b > a)) return 1;
    return Math.max(0, Math.min(1, (t - a) / (b - a)));
  }
  /* Les dépenses de la page Dépenses que les charges fixes et la paie ne
   * couvrent pas (réparations, transport, retraits de caisse…), lues sur le
   * serveur avec la règle des Rapports (/api/expenses/summary?from&to) : les
   * deux pages donnent le même résultat. { state, total, list } en MAD ; une
   * période pas encore lue est `loading`, la page se redessine à l'arrivée.
   * null : ni magasin réel ni propriétaire, rien à lire. */
  const extrasSeen = new Map();
  function extrasFor(days, pack) {
    let m = '';
    try { m = (window.KiwiStore && window.KiwiStore.slugFor && window.KiwiStore.slugFor()) || ''; } catch (_) { m = ''; }
    if (!m || !days || !days.length || typeof fetch !== 'function') return null;
    const from = days[0], to = days[days.length - 1], key = [m, from, to, pack ? 1 : 0].join('|');
    const hit = extrasSeen.get(key);
    if (hit && (hit.pending || Date.now() - hit.at < 60000)) return hit.value;
    const entry = { at: Date.now(), pending: true, value: hit ? hit.value : { state: 'loading', total: 0, list: [] } };
    extrasSeen.set(key, entry);
    fetch(`/api/expenses/summary?merchant=${encodeURIComponent(m)}&from=${from}&to=${to}${pack ? '&pack=1' : ''}`, { credentials: 'same-origin' })
      .then((r) => (r.status === 401 || r.status === 403 ? { denied: true } : r.ok ? r.json() : null)).catch(() => null)
      .then((j) => {
        entry.pending = false; entry.at = Date.now();
        if (j && j.denied) entry.value = null;
        else if (j && j.extras) entry.value = { state: 'ok', total: (+j.extras.total || 0) / 100, list: (j.extras.list || []).map((x) => ({ cat: x.cat, amount: (+x.cents || 0) / 100 })) };
        else if (!hit || !hit.value || hit.value.state !== 'ok') entry.value = { state: 'unavailable', total: 0, list: [] };
        notify('extras');
      });
    return entry.value;
  }
  /* « Aujourd'hui » (et toute période qui finit aujourd'hui) : le loyer et les
   * salaires du jour courent au fil de la journée de caisse. À 10 h, cinq des
   * vingt-quatre heures sont écoulées, pas toute la journée : le résultat net
   * n'est plus négatif chaque matin par construction. Le chiffre affiché le dit
   * (`todayShare`, finance.js). */
  /* Ce que le mois coûte et par combien de jours il se divise : le petit texte
   * sous le chiffre (perDayText), le même partout. */
  function perDayOf(day, paid) {
    if (!day) return null;
    const month = E.days.monthOf(day), n = E.payingDays(month, isOpen);
    const lab = (paid || labour)(E.days.monthDays(day)), st = lab ? E.staffFor(Object.assign({}, lab, { variablePay: 0 }), doc().social.rate) : null;
    const fixed = E.monthlyTotal(doc(), month), staff = st ? st.total : 0;
    return { month, fixed, staff, days: n.days, open: n.open, perDay: (fixed + staff) / n.days };
  }
  /* La part du mois en cours déjà portée, aujourd'hui compris (page Dépenses). */
  function monthSoFar() {
    const t = today(), days = E.days.monthDays(t).filter((d) => d <= t);
    return E.monthShare(E.days.monthOf(t), days, E.dayWeights(days, isOpen, null, null));
  }
  /** @param {any} p perDayOf(), en MAD @param {number|null} [share] la part écoulée d'aujourd'hui */
  function perDayText(p, share) {
    if (!p || !(p.fixed + p.staff > 0)) return '';
    const c = S(), total = round0(p.fixed + p.staff), day = round0(p.perDay);
    return (p.days ? (p.open ? c.dayOpen : c.dayAll)(total, monthLabel(p.month), p.days, day) : c.dayMany(total, monthLabel(p.month), day))
      + (share != null && share < 1 ? ' ' + c.dayNow(pctTxt(share * 100), round0(p.perDay * share)) : '');
  }
  function result(a) {
    const o = a || {};
    const days = o.days || daysFor(o.range || 'septJours');
    const cov = o.cov || null;
    const t = today();
    const share = days.indexOf(t) >= 0 ? elapsedShare(t, o.now) : null;
    const weights = E.dayWeights(days, isOpen, t, share), paid = labourSinceOpening(o.sold || (o.ledger && o.ledger.sales));
    const r = E.result(doc(), {
      cov, L: o.ledger || null, sales: (o.ledger && o.ledger.sales) || [], days, weights,
      labour: E.labourOn(paid, days, weights, t, share), netOf: netOfFor(cov && cov.basis),
    });
    const extras = extrasFor(days, o.pack != null ? !!o.pack : !!(r.packaging && r.packaging.total > 0));
    if (extras && r.net != null) r.net = extras.state === 'loading' ? null : Math.round((r.net - extras.total) * 100) / 100;
    return Object.assign(r, { extras, todayShare: share != null && share < 1 ? Math.round(share * 1000) / 1000 : null, perDay: perDayOf(days[days.length - 1] < t ? days[days.length - 1] : t, paid) });
  }
  /* Le seuil du mois en cours. `ledgerFor(from, to)` rend le registre de la
   * page (restaurant : celui d'« Analyse du menu », avec les fiches
   * techniques), pour que la contribution soit la marge que la page affiche. */
  /* Le registre que la page Marges lit : celui d'« Analyse du menu » chez un
   * restaurant (fiches techniques comprises), sinon KiwiCost sur les ventes de
   * l'établissement. L'assistant et la Santé Kiwi passent par ici. */
  function defaultLedger(from, to) {
    const C = window.KiwiCost;
    try {
      const W = window.KiwiRestaurantMenuWorkspace;
      const A = W && W.analysis && W.isRestaurant && W.isRestaurant() ? W.analysis : null;
      if (A && A.ledger) return A.ledger({ from, to });
    } catch (_) {}
    let sales = [], refunds = [];
    try { const vid = window.KiwiStore.currentVenue && window.KiwiStore.currentVenue(); sales = (window.KiwiSales && window.KiwiSales.list && window.KiwiSales.list(vid)) || []; refunds = (window.KiwiDateRange && window.KiwiDateRange.refunds && window.KiwiDateRange.refunds()) || []; } catch (_) { sales = sales || []; refunds = []; }
    return C && C.ledger ? C.ledger(sales, { from, to, refunds }) : null;
  }
  /* opts.track === false : sans la fiabilité du rythme (six mois relus), pour
   * la tuile de l'accueil qui ne l'affiche pas. */
  function breakEven(ledgerFor, opts) {
    if (typeof ledgerFor !== 'function') ledgerFor = defaultLedger;
    const noTrack = !!(opts && opts.track === false);
    const C = window.KiwiCost;
    const t = today();
    const month = E.days.monthOf(t);
    const run = (from, to) => {
      try { const L = ledgerFor(from, to); return { L, cov: L && C && C.summarize ? C.summarize(L) : null }; } catch (_) { return { L: null, cov: null }; }
    };
    const last30 = E.days.lastDays(t, 30);
    const r30 = run(dayStart(last30[0]), Date.now());
    const recent = E.result(doc(), { cov: r30.cov, L: r30.L || null, sales: (r30.L && r30.L.sales) || [], days: [], labour: null, netOf: netOfFor(r30.cov && r30.cov.basis) });
    /* le mois entier : salaires de base complets (jusqu'à son dernier jour pour
     * qui s'en va), heures au rythme des 30 derniers jours (les heures futures
     * ne sont pas encore saisies) */
    const all = E.days.monthDays(t);
    const whole = labour(all), pace = labour(last30);
    const monthLabour = whole || pace ? { baseDue: whole ? whole.monthBase : 0, variablePay: pace ? pace.variablePay : 0 } : null;
    const elapsed = all.filter((d) => d < t);
    const openFlags = all.map(isOpen);
    const hoursKnown = openFlags.every((f) => f !== null);
    const openDays = hoursKnown ? openFlags.filter(Boolean).length : null;
    const openElapsed = hoursKnown ? all.filter((d, i) => d < t && openFlags[i]).length : null;
    const monthFrom = dayStart(all[0]);
    const done = run(monthFrom, dayStart(t));
    const sofar = run(monthFrom, Date.now());
    const sold = (x) => (x.cov ? Math.max(0, (+x.cov.revenue || 0) - (+x.cov.refunds || 0)) : 0);
    const be = E.breakEven(doc(), {
      recent, month, monthLabour,
      openDays: openDays || null, openElapsed: openDays ? openElapsed : null,
      elapsed: elapsed.length, mtdSales: sold(done),
    });
    /* La fiabilité du rythme : la même règle rejouée sur les six derniers mois
     * complets, coupée au même point du mois (E.paceTrack). Une seule lecture
     * du registre, répartie par journée de caisse. */
    let track = null;
    if (be.projection != null && !noTrack) {
      try {
        const months = [];
        let cursor = E.days.addDays(all[0], -1);
        for (let k = 0; k < 6; k++) { const ds = E.days.monthDays(cursor); months.unshift(ds); cursor = E.days.addDays(ds[0], -1); }
        const dayList = [].concat(...months);
        const starts = dayList.map(dayStart).concat([monthFrom]);
        const hist = run(starts[0], monthFrom);
        const perDay = new Array(dayList.length).fill(0);
        ((hist.L && hist.L.sales) || []).forEach((x) => {
          const ts = +x.ts || 0;
          if (!(ts >= starts[0] && ts < monthFrom)) return;
          let lo = 0, hi = dayList.length - 1;
          while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (starts[mid] <= ts) lo = mid; else hi = mid - 1; }
          perDay[lo] += Math.max(0, +x.amount || 0);
        });
        let i = 0;
        const hist6 = months.map((ds) => ({ days: ds.map((d) => ({ sold: perDay[i++], open: hoursKnown ? isOpen(d) : null })) }));
        const share = openDays ? openElapsed / openDays : elapsed.length / all.length;
        track = E.paceTrack(hist6, share);
      } catch (_) { track = null; }
    }
    /* Le jour où le mois a été payé. Les remboursements du mois sont retirés d'emblée : la date peut être un peu
     * tardive, jamais en avance. */
    let reachedOn = '';
    if (be.salesNeeded > 0 && sold(sofar) >= be.salesNeeded) {
      let left = be.salesNeeded + (+sofar.cov.refunds || 0);
      const hit = ((sofar.L && sofar.L.sales) || []).slice().sort((a, b) => a.ts - b.ts).find((x) => (left -= Math.max(0, +x.amount || 0)) <= 0);
      if (hit) reachedOn = all.filter((d) => dayStart(d) <= hit.ts).pop() || '';
    }
    return Object.assign(be, { reachedOn, month, soldSoFar: Math.round(sold(sofar) * 100) / 100, socialSet: doc().social.rate != null, recent, track });
  }
  /* Ce que le commerce doit couvrir chaque mois : pour l'assistant et la
   * Santé Kiwi. L'équipe d'aujourd'hui, sans ceux qui l'ont quittée. */
  function monthly() {
    const d = doc();
    const month = E.days.monthOf(today());
    const byCat = {};
    d.lines.forEach((l) => { const v = E.monthlyOf(l, month); if (v > 0) byCat[l.cat] = (byCat[l.cat] || 0) + v; });
    const lab = labour(E.days.lastDays(today(), 30), true);
    const staff = E.staffFor(lab ? { baseDue: lab.baseMass, variablePay: lab.variablePay } : null, d.social.rate);
    return {
      month, fixed: E.monthlyTotal(d, month), byCat, staff,
      socialRate: d.social.rate, commissions: d.commissions,
      configured: d.lines.some((l) => !l.deleted) || !!(staff && staff.total > 0),
    };
  }
  function configured() {
    const d = doc();
    return d.lines.some((l) => !l.deleted) || d.social.rate != null
      || Object.keys(d.commissions.methods).length > 0 || Object.keys(d.commissions.channels).length > 0;
  }

  /* ─────────────────────────── les cartes de Marges ─────────────────────────── */
  function css() {
    if (document.getElementById('kiwi-charges-css')) return;
    const st = document.createElement('style');
    st.id = 'kiwi-charges-css';
    st.textContent = [
      '.chg-rows{display:grid;gap:0;margin-top:4px;}',
      '.chg-row{display:flex;justify-content:space-between;gap:12px;padding:9px 0;border-top:1px solid var(--n-200);font-size:13px;}',
      '.chg-row:first-child{border-top:0;}',
      '.chg-row b{font-weight:520;color:var(--ink);min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}',
      '.chg-row span{color:var(--n-600);font-variant-numeric:tabular-nums;white-space:nowrap;}',
      '.chg-row.total{border-top:1px solid var(--n-300,var(--n-200));font-weight:600;}',
      '.chg-row.total b,.chg-row.total span{color:var(--ink);font-weight:600;}',
      '.chg-actions{display:flex;gap:8px;flex-wrap:wrap;margin-top:14px;}',
      '.chg-empty-h{font-size:15px;font-weight:600;letter-spacing:-.01em;color:var(--ink);margin:2px 0 6px;}',
      '.chg-empty-p{font-size:13px;line-height:1.55;color:var(--n-600);margin:0;}',
      '.chg-be-v{font-size:26px;font-weight:600;letter-spacing:-.02em;color:var(--ink);font-variant-numeric:tabular-nums;margin:6px 0 2px;}',
      '.chg-be-sub{font-size:12.5px;color:var(--n-600);}',
      '.chg-bar{position:relative;height:8px;border-radius:999px;background:var(--n-100);border:1px solid var(--n-200);overflow:hidden;margin:14px 0 6px;}',
      '.chg-bar i{position:absolute;inset-block:0;inset-inline-start:0;border-radius:inherit;background:var(--atlas);}',
      '.chg-bar i.pace{background:transparent;border-inline-end:2px solid var(--ink);border-radius:0;}',
      '.chg-be-state{font-size:13px;font-weight:560;margin-top:10px;}',
      '.chg-be-state.up{color:var(--atlas);}',
      '.chg-be-state.down{color:var(--ink);}',
      /* l'éditeur : mêmes repères que le panneau de Dépenses (vert Atlas, tuiles d'icône, bandeau Riad) */
      '.chg-ed{display:grid;gap:14px;align-content:start;font-variant-numeric:tabular-nums;--chg-tint:color-mix(in srgb,var(--atlas) 11%,transparent);--chg-tint2:color-mix(in srgb,var(--atlas) 6%,transparent);}',
      '.chg-ed *{font-style:normal;}',
      '.chg-sum{display:grid;gap:4px;padding:18px 20px;border-radius:18px;background:var(--inverse-surface,#053B2C);color:var(--inverse-ink,#F7F5F0);}',
      /* les skins remappent --mint et la couleur des <b> : le bandeau fixe les siennes */
      '.chg-ed .chg-sum .chg-sum-k{font-family:var(--mono);font-size:10.5px;letter-spacing:.09em;text-transform:uppercase;color:#7DF2B0;}',
      '.chg-ed .chg-sum .chg-sum-v{font-size:32px;font-weight:600;letter-spacing:-.025em;line-height:1.1;color:var(--inverse-ink,#F7F5F0);}',
      '.chg-ed .chg-sum .chg-sum-v small,.chg-ed .chg-sum .chg-sum-s{color:var(--inverse-ink,#F7F5F0);}',
      '.chg-sum-v small{font-size:13px;font-weight:500;letter-spacing:0;opacity:.7;margin-inline-start:6px;}',
      '.chg-sum-s{font-size:12.5px;line-height:1.45;opacity:.72;}',
      '.chg-sec{background:var(--surface);border:1px solid var(--n-200);border-radius:18px;padding:18px;display:grid;gap:12px;min-width:0;}',
      '.chg-sec-h{display:grid;grid-template-columns:38px minmax(0,1fr);gap:12px;align-items:start;}',
      '.chg-tile{display:grid;place-items:center;width:38px;height:38px;border-radius:12px;background:var(--chg-tint);color:var(--atlas);flex:none;}',
      '.chg-tile svg{width:20px;height:20px;fill:currentColor;}',
      '.chg-ed h4{margin:1px 0 3px;font-size:15px;font-weight:600;color:var(--ink);letter-spacing:-.01em;}',
      '.chg-ed .kf-help{margin:0;font-size:12.5px;line-height:1.5;color:var(--n-600);}',
      '.chg-ed [data-lines]{display:grid;gap:8px;}',
      '.chg-ed [data-nolines]{padding:14px;border:1px dashed var(--n-300,var(--n-200));border-radius:14px;text-align:center;}',
      '.chg-line{display:grid;grid-template-columns:minmax(0,1fr) 128px 40px;gap:8px;align-items:end;padding:12px;border-radius:14px;background:var(--chg-tint2);border:1px solid transparent;transition:border-color .18s;}',
      '.chg-line:focus-within{border-color:color-mix(in srgb,var(--atlas) 35%,transparent);}',
      '.chg-line .kf-group{margin:0;}',
      '.chg-line .chg-sub{grid-column:1/3;display:grid;grid-template-columns:1fr 1fr;gap:8px;}',
      '.chg-line .kf-label{font-size:11px;color:var(--n-600);}',
      '.chg-line .kf-input{min-height:40px;font-size:13.5px;background:var(--surface);}', '.chg-line .kiwi-select-trigger{min-height:40px;padding-block:6px;border-radius:10px;background:var(--surface);}', '.chg-line .kiwi-select-value{font-weight:inherit;}',
      '.chg-line input[data-c="amount"]{font-variant-numeric:tabular-nums;text-align:end;font-weight:600;}',
      '.chg-x{align-self:end;width:40px;height:40px;display:inline-flex;align-items:center;justify-content:center;border-radius:10px;border:1px solid var(--n-200);background:var(--surface);color:var(--n-600);cursor:pointer;transition:color .18s,border-color .18s;}',
      '.chg-x:hover{color:var(--danger,#B42318);border-color:currentColor;}',
      '.chg-x svg{fill:currentColor;}',
      '.chg-x:focus-visible,.chg-chip:focus-visible,.chg-link:focus-visible{outline:2px solid var(--atlas);outline-offset:2px;}',
      '.chg-line.gone{background:var(--n-100);border:1px dashed var(--n-300,var(--n-200));}',
      '.chg-line.gone .chg-gone{grid-column:1/-1;font-size:12.5px;color:var(--n-600);display:flex;flex-wrap:wrap;gap:8px 10px;align-items:center;}',
      '.chg-line.gone .chg-gone b{color:var(--ink);font-weight:560;text-decoration:line-through;text-decoration-color:var(--n-400,var(--n-300));}',
      '.chg-line.gone select{width:auto;min-height:36px;padding-block:4px;font-size:12.5px;}',
      '.chg-line .chg-gone button{border:0;background:none;color:var(--atlas);font:inherit;font-weight:600;cursor:pointer;padding:0;}',
      '.chg-chips{display:flex;flex-wrap:wrap;gap:6px;}',
      '.chg-chip{border:1px solid var(--n-200);background:var(--surface);color:var(--ink);font:inherit;font-size:12.5px;font-weight:500;height:34px;padding:0 12px 0 9px;border-radius:999px;cursor:pointer;display:inline-flex;gap:6px;align-items:center;transition:border-color .18s,background-color .18s;}',
      '.chg-chip:hover{border-color:var(--atlas);background:var(--chg-tint2);}',
      '.chg-chip svg{width:16px;height:16px;fill:currentColor;color:var(--atlas);}',
      '.chg-chip.other{border-style:dashed;}',
      '.chg-rates{border:1px solid var(--n-200);border-radius:14px;overflow:hidden;}',
      '.chg-rate{display:grid;grid-template-columns:30px minmax(0,1fr) 104px;gap:10px;align-items:center;padding:8px 10px;border-top:1px solid var(--n-200);font-size:13.5px;}',
      '.chg-rate:first-child{border-top:0;}',
      '.chg-rate .chg-tile{width:30px;height:30px;border-radius:9px;}',
      '.chg-rate .chg-tile svg{width:17px;height:17px;}',
      '.chg-rate label{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}',
      '.chg-suf{position:relative;display:block;}',
      '.chg-suf i{position:absolute;inset-inline-end:12px;top:50%;transform:translateY(-50%);font-size:12.5px;color:var(--n-500);pointer-events:none;}',
      '.chg-ed .chg-suf .kf-input{min-height:38px;text-align:end;padding-inline-end:28px;font-variant-numeric:tabular-nums;font-weight:600;}.chg-ed .chg-suf-w .kf-input{padding-inline-end:46px;}',
      '.chg-sub-h{font-size:10.5px;font-family:var(--mono);letter-spacing:.09em;text-transform:uppercase;color:var(--n-500);margin:4px 0 -4px;}',
      '.chg-ed .chg-cap{display:flex;gap:8px;align-items:flex-start;padding:10px 12px;border-radius:12px;background:var(--chg-tint2);}',
      '.chg-ed .chg-cap svg{width:16px;height:16px;fill:currentColor;color:var(--atlas);flex:none;margin-top:1px;}',
      '.chg-err{color:var(--danger,#B42318);font-size:11.5px;margin-top:3px;}',
      '.chg-staff{display:flex;justify-content:space-between;align-items:center;gap:12px;padding:12px 14px;border-radius:14px;background:var(--chg-tint2);font-size:13px;line-height:1.5;color:var(--ink);margin:0;}',
      '.chg-ed .chg-social{display:grid;grid-template-columns:minmax(0,1fr) 104px;gap:6px 12px;align-items:center;}',
      '.chg-ed .chg-social .kf-label{margin:0;font-size:13px;color:var(--ink);font-weight:500;}',
      '.chg-ed .chg-social .kf-help,.chg-ed .chg-social .chg-err{grid-column:1/-1;}',
      '.chg-link{display:inline-flex;align-items:center;gap:6px;justify-self:start;height:34px;padding:0 14px;border-radius:999px;border:1px solid var(--n-200);background:var(--surface);color:var(--atlas);font:inherit;font-size:13px;font-weight:600;cursor:pointer;transition:border-color .18s;}',
      '.chg-link:hover{border-color:var(--atlas);}',
      '.chg-link svg{width:16px;height:16px;fill:currentColor;}',
      '[dir="rtl"] .chg-link svg{transform:scaleX(-1);}',
      '@media (max-width:520px){.chg-sec{padding:14px;}.chg-line{grid-template-columns:minmax(0,1fr) 104px 40px;padding:10px;}.chg-sum-v{font-size:28px;}}',
    ].join('');
    document.head.appendChild(st);
  }

  /* La carte « Charges fixes » de Marges. */
  function card() {
    css();
    const c = S();
    const d = doc();
    const m = monthly();
    const lines = d.lines.filter((l) => E.monthlyOf(l, m.month) > 0)
      .map((l) => ({ label: l.label || c.cat[l.cat] || c.cat.other, v: E.monthlyOf(l, m.month) }))
      .sort((a, b) => b.v - a.v);
    const rates = Object.keys(d.commissions.methods).length + Object.keys(d.commissions.channels).length;
    if (!lines.length && !(m.staff && m.staff.total > 0) && !rates) {
      return `<div class="fin-card chg-card" data-charges-card>
        <div class="fin-eyebrow"><span>${esc(c.cardT)}</span></div>
        <div class="chg-empty-h">${esc(c.cardEmptyH)}</div>
        <p class="chg-empty-p">${esc(c.cardEmptyP)}</p>
        <div class="chg-actions"><button class="kb atlas" type="button" data-action="charges-open">${esc(c.cardEmptyCta)}</button></div>
      </div>`;
    }
    const shown = lines.slice(0, 5);
    const rest = lines.slice(5).reduce((s, l) => s + l.v, 0);
    const staff = m.staff && m.staff.total > 0 ? m.staff : null;
    const total = m.fixed + (staff ? staff.total : 0);
    return `<div class="fin-card chg-card" data-charges-card>
      <div class="fin-eyebrow"><span>${esc(c.cardT)}</span><span class="fin-eyebrow-sub">${esc(c.cardMonth)}</span></div>
      <div class="chg-rows">
        ${shown.map((l) => `<div class="chg-row"><b>${esc(l.label)}</b><span>${cash(l.v)}</span></div>`).join('')}
        ${rest > 0 ? `<div class="chg-row"><b>${esc(c.cat.other)} (${lines.length - 5})</b><span>${cash(rest)}</span></div>` : ''}
        ${staff ? `<div class="chg-row"><b>${esc(staff.socialSet ? c.cardStaff : c.cardStaffNoSocial)}</b><span>${cash(staff.total)}</span></div>` : ''}
        <div class="chg-row total"><b>${esc(c.cardTotal)}</b><span>${cash(total)}</span></div>
      </div>
      ${rates ? `<div class="fin-note-line">${esc(c.cardComm(rates))}</div>` : ''}
      <div class="chg-actions"><button class="kb ghost" type="button" data-action="charges-open">${icon('edit', 16)}${esc(c.cardEdit)}</button></div>
    </div>`;
  }

  /* La carte « Seuil de rentabilité ». Rien tant qu'aucune charge n'est
   * connue : un seuil de zéro serait un chiffre vrai et inutile. */
  function breakEvenCard(ledgerFor) {
    css();
    const c = S();
    if (!configured() && !(monthly().staff)) return '';
    const be = breakEven(ledgerFor);
    const head = `<div class="fin-eyebrow"><span>${esc(c.beT)}</span><span class="fin-eyebrow-sub">${esc(c.beSub(monthLabel(be.month)))}</span></div>`;
    if (be.salesNeeded == null) {
      const why = { 'no-costs': c.beNoCosts, 'too-few': c.beTooFew, 'no-sales': c.beNoSales, negative: c.beNegative }[be.reason] || c.beNoSales;
      return `<div class="fin-card chg-be" data-charges-breakeven data-reason="${esc(be.reason)}">${head}<div class="fin-note-line" style="margin-top:0;">${esc(why)}</div></div>`;
    }
    const need = be.salesNeeded;
    const fill = Math.max(0, Math.min(100, (be.soldSoFar / need) * 100));
    const pace = be.projection != null ? Math.max(0, Math.min(100, (be.projection / need) * 100)) : null;
    const state = be.gap == null ? `<div class="fin-note-line">${esc(c.beNoPace)}</div>`
      : `<div class="chg-be-state ${be.gap >= 0 ? 'up' : 'down'}" data-gap="${be.gap}">${esc(be.gap >= 0 ? c.beAhead(round0(be.gap)) : c.beBehind(round0(-be.gap)))}</div>`;
    return `<div class="fin-card chg-be" data-charges-breakeven data-need="${need}" data-sold="${be.soldSoFar}" data-perday="${be.perDay}" data-open="${be.daysAreOpenDays ? 1 : 0}" data-pace="${be.projection == null ? '' : be.projection}" data-reached="${be.reachedOn || ''}" data-today="${today()}">
      ${head}
      <div class="chg-be-v">${round0(need)}</div>
      <div class="chg-be-sub">${esc(c.bePerDay(round0(be.perDay), be.daysAreOpenDays))}</div>
      <div class="chg-bar" role="img" aria-label="${esc(`${c.beSold} · ${round0(be.soldSoFar)} / ${round0(need)}`)}"><i style="width:${fill.toFixed(1)}%"></i>${pace != null ? `<i class="pace" style="width:${pace.toFixed(1)}%"></i>` : ''}</div>
      <div class="chg-rows">
        <div class="chg-row"><b>${esc(c.beSold)}</b><span>${round0(be.soldSoFar)}</span></div>
        ${be.projection != null ? `<div class="chg-row"><b>${esc(c.bePace)}</b><span>${round0(be.projection)}</span></div>` : ''}
      </div>
      ${be.track ? `<div class="fin-note-line" data-pace-track="${be.track.error}">${esc(c.beTrack(be.track.months, pctTxt(be.track.error)))}</div>` : ''}
      ${state}
      <div class="fin-note-line">${esc(c.beBasis(pctTxt(be.contribution * 100)))}</div>
      ${be.daysAreOpenDays ? '' : `<div class="fin-note-line">${esc(c.beCivil)}</div>`}
    </div>`;
  }

  /* ─────────────────────────── le panneau de Dépenses ───────────────────────────
   * Les charges fixes et le seuil vivent dans Dépenses depuis le 30 nov. 2026 :
   * c'est là que le patron regarde ce qui sort. Deux cartes côte à côte,
   * mêmes jetons que la page (assets/expenses/style.js). `o.after` : ce qui
   * reste ce mois une fois les charges payées, calculé par la page. */
  const CAT_ICON = {
    rent: 'storefront', utilities: 'bolt', telecom: 'call', insurance: 'shield', accounting: 'calculate', financing: 'account_balance',
    software: 'language', maintenance: 'handyman', marketing: 'campaign', social: 'thumb_up', taxes: 'gavel', other: 'more_horiz', staff: 'group',
  };
  const QUICK = ['rent', 'utilities', 'telecom', 'insurance', 'software'];
  const PAY_ICON = { card: 'credit_card', tap: 'contactless', qr: 'qr_code_2', wallet: 'account_balance_wallet', delivery: 'local_shipping', link: 'link', cash: 'payments' };
  const numOnly = (n) => round0(n).replace(/\s*MAD$/, '');
  function panelCss() {
    if (document.getElementById('kiwi-charges-panel-css')) return;
    const st = document.createElement('style');
    st.id = 'kiwi-charges-panel-css';
    st.textContent = [
      '.chg2{display:grid;grid-template-columns:minmax(0,1.15fr) minmax(0,1fr);gap:16px;align-items:start;font-variant-numeric:tabular-nums;color:var(--ink);}',
      '.chg2.solo{grid-template-columns:minmax(0,1fr);}',
      '.chg2 *{font-style:normal;}',
      '.chg2-h{margin:0 0 4px;font-size:16px;font-weight:600;letter-spacing:-.01em;}',
      '.chg2 button{font:inherit;color:inherit;cursor:pointer;}',
      '.chg2-card{background:var(--surface);border:1px solid var(--n-200);border-radius:18px;padding:20px;display:flex;flex-direction:column;gap:16px;min-width:0;}',
      '.chg2-head{display:flex;justify-content:space-between;align-items:flex-start;gap:14px;}',
      '.chg2-tag{font-size:13px;color:var(--n-600);}',
      '.chg2-big{display:block;font-size:28px;font-weight:600;letter-spacing:-.025em;line-height:1.05;margin:6px 0 4px;}',
      '.chg2-big small{font-size:13px;font-weight:500;letter-spacing:0;color:var(--n-600);margin-inline-start:6px;}',
      '.chg2-sub{margin:0;font-size:14px;line-height:1.5;color:var(--n-600);}',
      '.chg2-mix{display:flex;gap:3px;height:10px;border-radius:999px;overflow:hidden;background:var(--n-100);}',
      '.chg2-mix i{display:block;width:var(--w);min-width:4px;background:var(--atlas);opacity:var(--o,1);}',
      '.chg2-mix i.staff{background:var(--n-600);opacity:1;}',
      '.chg2-list{list-style:none;margin:0;padding:0;display:grid;}',
      '.chg2-li{display:grid;grid-template-columns:34px minmax(0,1fr) auto;align-items:center;gap:12px;padding:10px 0;border-top:1px solid var(--n-200);}',
      '.chg2-li:first-child{border-top:0;padding-top:2px;}',
      '.chg2-ico{display:grid;place-items:center;width:34px;height:34px;border-radius:10px;background:var(--n-100);color:var(--atlas);}',
      '.chg2-li.staff .chg2-ico{color:var(--ink);}',
      '.chg2-ico svg{width:18px;height:18px;fill:currentColor;}',
      '.chg2-name{min-width:0;display:grid;gap:1px;}',
      '.chg2-name b{font-size:14px;font-weight:500;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}',
      '.chg2-name small{font-size:12px;color:var(--n-600);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}',
      '.chg2-amt{text-align:end;display:grid;gap:1px;}',
      '.chg2-amt b{font-size:14px;font-weight:600;white-space:nowrap;}',
      '.chg2-amt small{font-size:12px;color:var(--n-600);}',
      '.chg2-meta{display:flex;flex-wrap:wrap;gap:6px;}',
      '.chg2-after{display:flex;justify-content:space-between;align-items:baseline;gap:12px;margin-top:auto;padding-top:14px;border-top:1px solid var(--n-200);font-size:14px;}',
      '.chg2-after b{font-size:16px;font-weight:600;letter-spacing:-.01em;white-space:nowrap;}',
      '.chg2-after.neg b{color:var(--danger);}',
      /* le seuil */
      '.chg2-meter{display:grid;gap:8px;}',
      '.chg2-track{position:relative;height:14px;border-radius:999px;background:var(--mint-soft,var(--n-100));overflow:hidden;}',
      '.chg2-track i{position:absolute;inset-block:0;inset-inline-start:0;width:var(--w,0%);border-radius:inherit;background:var(--atlas);}',
      '.chg2-track i.pace{background:transparent;border-radius:0;border-inline-end:2px dashed var(--ink);}',
      '.chg2-meter-l{display:flex;justify-content:space-between;gap:10px;font-size:13px;color:var(--n-600);}',
      '.chg2-meter-l b{color:var(--ink);font-weight:600;}',
      '.chg2-stats{display:grid;grid-template-columns:1fr 1fr;gap:10px;}',
      '.chg2-stat{border-radius:12px;background:var(--n-50,var(--n-100));padding:12px 14px;display:grid;gap:4px;}',
      '.chg2-stat span{font-size:12px;color:var(--n-600);}',
      '.chg2-stat b{font-size:16px;font-weight:600;letter-spacing:-.01em;}',
      '.chg2-state{display:flex;align-items:center;gap:10px;padding:11px 14px;border-radius:12px;font-size:14px;font-weight:500;line-height:1.4;}',
      '.chg2-state svg{width:18px;height:18px;fill:currentColor;flex:none;}',
      '.chg2-state.up{background:var(--mint-soft,var(--n-100));color:var(--atlas);}',
      '.chg2-state.down{background:var(--warn-soft,var(--n-100));color:var(--warn-ink,var(--ink));}',
      '.chg2-notes{display:grid;gap:4px;margin:0;padding:0;list-style:none;font-size:12px;line-height:1.5;color:var(--n-600);}',
      '.chg2-why{display:flex;gap:10px;align-items:flex-start;font-size:14px;line-height:1.5;color:var(--n-600);margin:0;}',
      '.chg2-why svg{width:18px;height:18px;fill:currentColor;flex:none;margin-top:1px;color:var(--atlas);}',
      /* vide */
      '.chg2-quick{display:flex;flex-wrap:wrap;gap:8px;margin-top:14px;align-items:center;}',
      '@media (max-width:900px){.chg2{grid-template-columns:minmax(0,1fr);}}',
      '@media (max-width:520px){.chg2-card{padding:18px;}.chg2-head{flex-wrap:wrap;}}',
    ].join('');
    document.head.appendChild(st);
  }

  function fixedPanel(o) {
    const c = S();
    const d = doc();
    const m = monthly();
    const staff = m.staff && m.staff.total > 0 ? m.staff : null;
    const rates = Object.keys(d.commissions.methods).length + Object.keys(d.commissions.channels).length;
    const lines = d.lines.filter((l) => !l.deleted && E.monthlyOf(l, m.month) > 0)
      .map((l) => ({ cat: l.cat, label: l.label || c.cat[l.cat] || c.cat.other, v: E.monthlyOf(l, m.month), hint: c.panSpread[l.freq] || c.cat[l.cat] || '' }))
      .sort((a, b) => b.v - a.v);
    if (!lines.length && !staff && !rates) {
      return `<section class="chg2-card" data-charges-card>
        <div>
          <h2 class="chg2-h">${esc(c.cardEmptyH)}</h2>
          <p class="chg2-sub">${esc(c.cardEmptyP)}</p>
          <div class="chg2-quick" role="group" aria-label="${esc(c.panQuick)}">
            <button type="button" class="kb sm" data-action="charges-open">${icon('add', 17)}${esc(c.cardEmptyCta)}</button>
            ${QUICK.map((k) => `<button type="button" class="kb sm" data-chg-quick="${k}">${icon('add', 15)}${esc(c.cat[k])}</button>`).join('')}
          </div>
        </div>
      </section>`;
    }
    const total = m.fixed + (staff ? staff.total : 0);
    const items = lines.slice(0, 6);
    const rest = lines.slice(6);
    if (rest.length) items.push({ cat: 'other', label: c.panMore(rest.length), v: rest.reduce((s, l) => s + l.v, 0), hint: rest.map((l) => l.label).slice(0, 3).join(', ') });
    if (staff) items.push({ cat: 'staff', staff: true, label: staff.socialSet ? c.cardStaff : c.cardStaffNoSocial, v: staff.total, hint: c.panStaffHint });
    const share = (v) => (total > 0 ? Math.round((v / total) * 100) : 0);
    const mix = total > 0 ? `<div class="chg2-mix" aria-hidden="true">${items.map((it, i) => `<i class="${it.staff ? 'staff' : ''}" style="--w:${((it.v / total) * 100).toFixed(2)}%;--o:${Math.max(0.3, 1 - i * 0.13).toFixed(2)}"></i>`).join('')}</div>` : '';
    const meta = [];
    if (d.social.rate != null) meta.push(`<span class="kpg-badge neutral">${icon('group', 15)}${esc(c.panSocial(pctTxt(d.social.rate)))}</span>`);
    if (rates) meta.push(`<span class="kpg-badge neutral">${icon('percent', 15)}${esc(c.cardComm(rates))}</span>`);
    const after = o && o.after != null && isFinite(o.after) ? +o.after : null;
    return `<section class="chg2-card" data-charges-card>
      <div class="chg2-head">
        <div>
          <h2 class="chg2-h">${esc(c.cardT)}</h2>
          <b class="chg2-big" data-charges-total="${Math.round(total * 100) / 100}">${esc(numOnly(total))}<small>${esc(c.panUnit)}</small></b>
          <p class="chg2-sub">${esc(c.panSub)}</p>
          <p class="chg2-sub" data-charges-perday>${esc(perDayText(perDayOf(today())))}</p>
        </div>
        <button type="button" class="kb sm" data-action="charges-open">${icon('edit', 17)}${esc(c.cardEdit)}</button>
      </div>
      ${mix}
      <ul class="chg2-list">${items.map((it) => `<li class="chg2-li${it.staff ? ' staff' : ''}">
        <span class="chg2-ico">${icon(CAT_ICON[it.cat] || 'more_horiz', 18)}</span>
        <span class="chg2-name"><b>${esc(it.label)}</b>${it.hint && it.hint !== it.label ? `<small>${esc(it.hint)}</small>` : ''}</span>
        <span class="chg2-amt"><b>${esc(cash(it.v))}</b><small>${share(it.v)} %</small></span>
      </li>`).join('')}</ul>
      ${meta.length ? `<div class="chg2-meta">${meta.join('')}</div>` : ''}
      ${after != null ? `<div class="chg2-after${after < 0 ? ' neg' : ''}"><span>${esc(c.panAfter)}</span><b data-xp="after-fixed" data-cents="${Math.round(after * 100)}">${esc(round0(after))}</b></div>` : ''}
    </section>`;
  }

  function breakEvenPanel(ledgerFor, waiting) {
    const c = S();
    if (!configured() && !(monthly().staff)) return '';
    if (waiting) return `<section class="chg2-card" data-charges-breakeven data-reason="wait"><div class="chg2-head"><h2 class="chg2-h">${esc(c.beT)}</h2></div><p class="chg2-why">${icon('schedule', 18)}<span>${esc(c.beWait)}</span></p></section>`;
    const be = breakEven(ledgerFor);
    const head = `<div class="chg2-head"><h2 class="chg2-h">${esc(c.beT)}</h2><span class="chg2-tag">${esc(c.beSub(monthLabel(be.month)))}</span></div>`;
    if (be.salesNeeded == null) {
      const why = { 'no-costs': c.beNoCosts, 'too-few': c.beTooFew, 'no-sales': c.beNoSales, negative: c.beNegative }[be.reason] || c.beNoSales;
      return `<section class="chg2-card" data-charges-breakeven data-reason="${esc(be.reason)}">${head}<p class="chg2-why">${icon('info', 18)}<span>${esc(why)}</span></p></section>`;
    }
    const need = be.salesNeeded;
    const fill = Math.max(0, Math.min(100, (be.soldSoFar / need) * 100));
    const pace = be.projection != null ? Math.max(0, Math.min(100, (be.projection / need) * 100)) : null;
    const notes = [];
    if (be.track) notes.push(`<li data-pace-track="${be.track.error}">${esc(c.beTrack(be.track.months, pctTxt(be.track.error)))}</li>`);
    notes.push(`<li>${esc(c.beBasis(pctTxt(be.contribution * 100)))}</li>`);
    if (!be.daysAreOpenDays) notes.push(`<li>${esc(c.beCivil)}</li>`);
    const state = be.gap == null ? `<p class="chg2-why">${icon('schedule', 18)}<span>${esc(c.beNoPace)}</span></p>`
      : `<div class="chg2-state ${be.gap >= 0 ? 'up' : 'down'}" data-gap="${be.gap}">${icon(be.gap >= 0 ? 'trending_up' : 'flag', 18)}<span>${esc(be.gap >= 0 ? c.beAhead(round0(be.gap)) : c.beBehind(round0(-be.gap)))}</span></div>`;
    return `<section class="chg2-card" data-charges-breakeven data-need="${need}" data-sold="${be.soldSoFar}" data-perday="${be.perDay}" data-open="${be.daysAreOpenDays ? 1 : 0}" data-pace="${be.projection == null ? '' : be.projection}" data-reached="${be.reachedOn || ''}" data-today="${today()}">
      ${head}
      <div>
        <b class="chg2-big chg-be-v">${esc(numOnly(need))}<small>MAD</small></b>
        <p class="chg2-sub">${esc(c.beNeed)} · ${esc(c.bePerDay(round0(be.perDay), be.daysAreOpenDays))}</p>
      </div>
      <div class="chg2-meter">
        <div class="chg2-track" role="img" aria-label="${esc(`${c.beSold} · ${round0(be.soldSoFar)} / ${round0(need)}`)}"><i style="--w:${fill.toFixed(1)}%"></i>${pace != null ? `<i class="pace" style="--w:${pace.toFixed(1)}%"></i>` : ''}</div>
        <div class="chg2-meter-l"><span><b>${Math.round(fill)} %</b> ${esc(c.beReached)}</span><span>${esc(round0(need))}</span></div>
      </div>
      <div class="chg2-stats">
        <div class="chg2-stat"><span>${esc(c.beSoldShort)}</span><b>${esc(round0(be.soldSoFar))}</b></div>
        ${be.projection != null ? `<div class="chg2-stat"><span>${esc(c.bePaceShort)}</span><b>${esc(round0(be.projection))}</b></div>` : ''}
      </div>
      ${state}
      <ul class="chg2-notes">${notes.join('')}</ul>
    </section>`;
  }

  function panel(o) {
    panelCss();
    const fixed = fixedPanel(o || {});
    let be = '';
    try { be = breakEvenPanel(o && o.ledgerFor, o && o.waiting); } catch (_) { be = ''; }
    return `<div class="chg2${be ? '' : ' solo'}" data-charges-panel>${fixed}${be}</div>`;
  }
  document.addEventListener('click', (e) => {
    const b = e.target && e.target.closest && e.target.closest('[data-chg-quick]');
    if (b) open({ add: b.getAttribute('data-chg-quick') });
  });

  /* ─────────────────────────── l'éditeur ─────────────────────────── */
  /* Le mois de la première vente que Kiwi connaît, la même qu'au serveur
   * (functions/api/_overheads.js › firstSaleTs) : par journée de caisse (00 h 30
   * le 1er novembre, c'est encore la soirée d'octobre), et un ticket à 0 n'ouvre
   * pas le commerce. */
  function firstSaleMonth(sales) {
    let min = Infinity;
    (sales || []).forEach((s) => { const ts = +(s && s.ts) || 0; if (ts > 0 && ts < min && !(+s.amount <= 0)) min = ts; });
    if (!isFinite(min)) return null;
    try { const day = window.KiwiDayReport.businessDay(min); if (ISO.test(day)) return E.days.monthOf(day); } catch (_) {}
    const d = new Date(min);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
  }
  function monthOptions(selected, earliest) {
    const cur = E.days.monthOf(today());
    const list = [];
    let y = +cur.slice(0, 4), mo = +cur.slice(5, 7) + 3;
    while (mo > 12) { mo -= 12; y++; }
    for (let i = 0; i < 40; i++) {
      const m = `${y}-${String(mo).padStart(2, '0')}`;
      list.push(m);
      mo--; if (mo < 1) { mo = 12; y--; }
    }
    if (selected && list.indexOf(selected) < 0) list.push(selected);
    if (earliest && list.indexOf(earliest) < 0) list.push(earliest);
    list.sort().reverse();
    return list.map((m) => `<option value="${m}"${m === selected ? ' selected' : ''}>${esc(monthLabel(m))}</option>`).join('');
  }
  let seq = 0;
  const newId = () => `c${Date.now().toString(36)}${(seq++).toString(36)}`;
  const parseNum = (v) => {
    const t = String(v == null ? '' : v).replace(/\s| | /g, '').replace(',', '.');
    if (t === '') return null;
    const n = Number(t);
    return Number.isFinite(n) ? n : NaN;
  };

  function open(opts) {
    const o = opts || {};
    if (!window.Kiwi || !window.Kiwi.drawer) return;
    css();
    const c = S();
    const d = doc();
    const cur = E.days.monthOf(today());
    const sales = o.sales || knownSales();
    /* Une nouvelle charge vaut depuis la première vente que Kiwi connaît :
     * le loyer ne date pas du jour où le patron l'a saisi. Il peut changer. */
    const startNew = firstSaleMonth(sales) || cur;
    const L0 = (function () { try { const C = window.KiwiCost; return C && C.ledger ? C.ledger(sales, {}) : { sales: [], lines: [] }; } catch (_) { return { sales: [], lines: [] }; } })();
    const seen = E.seenKeys(L0.sales);
    /* Emballages : les canaux qui font sortir la commande, vus dans les ventes
     * ou déjà réglés ; les articles partis par ces canaux, les plus vendus
     * d'abord, et ceux déjà réglés. */
    const packChannels = Array.from(new Set(L0.sales.map((x) => String(x.channel || '').toLowerCase()).filter((k) => E.leavesShop(k)).concat(Object.keys(d.packaging.channels))));
    const packItems = (() => {
      const by = new Map();
      L0.sales.forEach((x) => { if (!E.leavesShop(x.channel)) return; L0.lines.slice(x.l0, x.l0 + x.ln).forEach((r) => { if (!r.itemId) return; const m = by.get(r.itemId) || { id: r.itemId, name: r.name || r.itemId, qty: 0 }; m.qty += Number(r.qty) || 0; by.set(r.itemId, m); }); });
      Object.keys(d.packaging.items).forEach((id) => { if (!by.has(id)) by.set(id, { id, name: (L0.lines.find((r) => r.itemId === id) || {}).name || id, qty: -1 }); });
      return Array.from(by.values()).sort((a, b) => b.qty - a.qty).slice(0, 40);
    })();
    const chanName = (k) => (Object.prototype.hasOwnProperty.call(c.chan, k) ? c.chan[k] : channelLabel(k));
    const packOn = !!d.packStock;
    const packArts = (() => { try { return Object.keys(window.KiwiCost.packaging.rules().art).length; } catch (_) { return 0; } })();
    const methods = Array.from(new Set(['card'].concat(seen.methods, Object.keys(d.commissions.methods))));
    const channels = Array.from(new Set(seen.channels.concat(Object.keys(d.commissions.channels))));

    /* L'état de travail : une ligne par charge qui pèse ce mois-ci ou plus
     * tard ; les charges arrêtées restent dans le document, pas à l'écran. */
    const live = (l) => !l.deleted && (E.monthlyOf(l, cur) > 0 || l.versions.some((v) => v.from > cur));
    const stopped = d.lines.filter((l) => !l.deleted && !live(l)).length;
    const amountNow = (l) => {
      const ref = l.versions.some((v) => v.from <= cur) ? cur : l.versions[0].from;
      let v = null; l.versions.forEach((x) => { if (x.from <= ref) v = x; });
      return v ? v.amount : l.versions[0].amount;
    };
    const rows = d.lines.filter(live).map((l) => ({
      id: l.id, label: l.label, cat: l.cat, freq: l.freq, amount: amountNow(l),
      from: l.versions.some((v) => v.from <= cur) ? cur : l.versions[0].from, orig: l, gone: false,
    })).map((r) => Object.assign(r, { fromInit: r.from }));

    const lineHtml = (r) => {
      const name = r.label || c.cat[r.cat] || c.cat.other;
      if (r.gone) {
        /* Le mois de retrait reste choisissable : le mois prochain par défaut
         * (le loyer d'octobre a été payé), le tout premier mois pour une ligne
         * saisie par erreur, qui disparaît alors entièrement. */
        return `<div class="chg-line gone" data-row="${esc(r.id)}"><div class="chg-gone">
          <span><b>${esc(name)}</b> · <label for="chg-m-${esc(r.id)}">${esc(c.removedFrom)}</label></span>
          <select class="kf-input" id="chg-m-${esc(r.id)}" data-c="from" data-kiwi-native-select>${monthOptions(r.from, r.orig && r.orig.versions[0] && r.orig.versions[0].from)}</select>
          <span>${esc(c.removedKeep)}</span><button type="button" data-chg="undo">${esc(c.undo)}</button></div></div>`;
      }
      return `<div class="chg-line" data-row="${esc(r.id)}">
        <div class="kf-group"><label class="kf-label" for="chg-l-${esc(r.id)}">${esc(c.label)}</label>
          <input class="kf-input" id="chg-l-${esc(r.id)}" data-c="label" maxlength="80" value="${esc(r.label)}" placeholder="${esc(c.cat[r.cat] || c.cat.other)}"></div>
        <div class="kf-group"><label class="kf-label" for="chg-a-${esc(r.id)}">${esc(c.amount)}</label>
          <input class="kf-input" id="chg-a-${esc(r.id)}" data-c="amount" inputmode="decimal" value="${r.amount == null ? '' : esc(r.amount)}" placeholder="0"></div>
        <button type="button" class="chg-x" data-chg="remove" aria-label="${esc(c.removeAria(name))}" title="${esc(c.remove)}">${icon('delete', 18)}</button>
        <div class="chg-sub">
          <div class="kf-group"><label class="kf-label" for="chg-f-${esc(r.id)}">${esc(c.every)}</label>
            <select class="kf-input" id="chg-f-${esc(r.id)}" data-c="freq">${['month', 'quarter', 'year'].map((f) => `<option value="${f}"${f === r.freq ? ' selected' : ''}>${esc(c.freq[f])}</option>`).join('')}</select></div>
          <div class="kf-group"><label class="kf-label" for="chg-m-${esc(r.id)}">${esc(c.from)}</label>
            <select class="kf-input" id="chg-m-${esc(r.id)}" data-c="from">${monthOptions(r.from, startNew)}</select></div>
        </div>
        <div class="chg-err" data-err hidden></div>
      </div>`;
    };
    const lab = labour(E.days.lastDays(today(), 30), true);
    const rateVal = (map, k) => (map[k] == null ? '' : String(map[k]).replace('.', lang() === 'en' ? '.' : ','));
    const rateRow = (kind, key, label, val) => `<div class="chg-rate"><span class="chg-tile">${icon(kind === 'methods' ? (PAY_ICON[key] || 'payments') : 'storefront', 17)}</span><label for="chg-r-${kind}-${esc(key)}">${esc(label)}</label>
      <span class="chg-suf"><input class="kf-input" id="chg-r-${kind}-${esc(key)}" data-rate="${kind}" data-key="${esc(key)}" inputmode="decimal" value="${esc(val)}" placeholder="0" aria-describedby="chg-comm-help"><i aria-hidden="true">%</i></span></div>`;
    const packRow = (kind, key, label, val, ico) => `<div class="chg-rate"><span class="chg-tile">${icon(ico, 17)}</span><label for="chg-p-${kind}-${esc(key)}">${esc(label)}</label>
      <span class="chg-suf chg-suf-w"><input class="kf-input" id="chg-p-${kind}-${esc(key)}" data-pack="${kind}" data-key="${esc(key)}" inputmode="decimal" value="${esc(val == null ? '' : rateVal({ v: val }, 'v'))}" placeholder="0" aria-describedby="chg-pack-help"><i aria-hidden="true">MAD</i></span></div>`;
    const secHead = (ico, title, help, helpId) => `<div class="chg-sec-h"><span class="chg-tile">${icon(ico, 20)}</span><div><h4>${esc(title)}</h4>${help ? `<div class="kf-help"${helpId ? ` id="${helpId}"` : ''}>${esc(help)}</div>` : ''}</div></div>`;
    const body = `<div class="chg-ed" data-charges-editor>
      <div class="chg-sum" data-surface="inverse" aria-live="polite">
        <span class="chg-sum-k">${esc(c.cardFixed)}</span>
        <b class="chg-sum-v"><span data-chg-sum>0</span><small>${esc(c.panUnit)}</small></b>
        <span class="chg-sum-s">${esc(c.panSub)}</span>
      </div>
      <section class="chg-sec">
        ${secHead('receipt_long', c.fixedT, c.fixedHelp)}
        <div data-lines>${rows.length ? rows.map(lineHtml).join('') : `<div class="kf-help" data-nolines>${esc(c.noLines)}</div>`}</div>
        <div class="chg-chips" role="group" aria-label="${esc(c.add)}">${CATS.map((k) => `<button data-activation=write type="button" class="chg-chip${k === 'other' ? ' other' : ''}" data-chg="add" data-cat="${k}">${icon(k === 'other' ? 'add' : CAT_ICON[k], 16)}${esc(c.cat[k])}</button>`).join('')}</div>
        ${stopped ? `<div class="kf-help">${esc(c.stoppedN(stopped))}</div>` : ''}
      </section>
      <section class="chg-sec">
        ${secHead('group', c.staffT, '')}
        <p class="chg-staff">${esc(lab ? c.staffFrom(cash(lab.baseMass), lab.salaried, lab.rated) : c.staffNone)}</p>
        <div class="kf-group chg-social"><label class="kf-label" for="chg-social">${esc(c.social)}</label>
          <span class="chg-suf"><input class="kf-input" id="chg-social" data-social inputmode="decimal" value="${esc(d.social.rate == null ? '' : rateVal({ r: d.social.rate }, 'r'))}" placeholder="21"><i aria-hidden="true">%</i></span>
          <div class="kf-help">${esc(c.socialHelp)}</div><div class="chg-err" data-err-social hidden></div></div>
        <button type="button" class="chg-link" data-chg="team">${esc(c.staffOpen)}${icon('arrow_forward', 16)}</button>
      </section>
      <section class="chg-sec">
        ${secHead('percent', c.commT, c.commHelp, 'chg-comm-help')}
        <div class="chg-sub-h">${esc(c.commMethods)}</div>
        <div class="chg-rates">${methods.map((m) => rateRow('methods', m, methodLabel(m), rateVal(d.commissions.methods, m))).join('')}</div>
        <div class="kf-help chg-cap" data-chg-cap>${icon('info', 16)}<span>${esc(c.commCap)}</span></div>
        ${channels.length ? `<div class="chg-sub-h">${esc(c.commChannels)}</div><div class="chg-rates">${channels.map((ch) => rateRow('channels', ch, chanName(ch), rateVal(d.commissions.channels, ch))).join('')}</div>` : ''}
        <div class="chg-err" data-err-rates hidden></div>
      </section>
      <section class="chg-sec" data-pack-sec>
        ${secHead('inventory_2', c.packT, c.packHelp, 'chg-pack-help')}
        <div class="kf-help chg-cap">${icon(packOn ? 'inventory' : 'info', 16)}<span>${esc(packOn ? c.packStockOn(packArts) : c.packStockOff)}</span></div>
        <button type="button" class="chg-link" data-action="packaging-setup">${esc(c.packStockGo)}${icon('arrow_forward', 16)}</button>
        <div${packOn ? ' hidden' : ''}>
        ${packChannels.length ? `<div class="chg-sub-h">${esc(c.packOrder)}</div><div class="chg-rates">${packChannels.map((k) => packRow('channels', k, chanName(k), d.packaging.channels[k], 'local_shipping')).join('')}</div>` : ''}
        <div class="chg-sub-h">${esc(c.packItems)}</div>
        ${packItems.length ? `<div class="chg-rates">${packItems.map((it) => packRow('items', it.id, it.name, d.packaging.items[it.id], 'lunch_dining')).join('')}</div>` : `<div class="kf-help">${esc(c.packNoItems)}</div>`}
        </div>
        <div class="chg-err" data-err-pack hidden></div>
      </section>
    </div>`;
    const foot = `<button class="kb ghost" type="button" data-dismiss>${esc(c.cancel)}</button><button data-activation=write class="kb atlas" type="button" data-chg="save">${esc(c.save)}</button>`;
    const dr = window.Kiwi.drawer({ title: c.drawerT, subtitle: c.drawerS, body, foot, width: 520 });
    const root = dr.el;
    const host = root.querySelector('[data-lines]');
    const rowOf = (el) => { const w = el.closest('[data-row]'); return w ? rows.find((r) => r.id === w.getAttribute('data-row')) : null; };
    /* ce que la personne a tapé reste quand une ligne se redessine */
    const capture = () => {
      host.querySelectorAll('[data-row]').forEach((w) => {
        const r = rows.find((x) => x.id === w.getAttribute('data-row'));
        if (!r) return;
        if (r.gone) { const el = w.querySelector('[data-c="from"]'); if (el && el.value) r.from = el.value; return; }
        const v = (k) => { const el = w.querySelector(`[data-c="${k}"]`); return el ? el.value : null; };
        r.label = String(v('label') || '').trim();
        r.amountRaw = v('amount');
        r.freq = v('freq') || r.freq;
        r.from = v('from') || r.from;
      });
    };
    /* `fresh` : l'état vient d'être modifié après capture(), ne pas relire le
     * DOM d'avant par-dessus */
    /* le bandeau du haut suit la saisie : chaque ligne ramenée au mois */
    const sumEl = root.querySelector('[data-chg-sum]');
    const sum = () => {
      if (!sumEl) return;
      let t = 0;
      host.querySelectorAll('[data-row]:not(.gone)').forEach((w) => {
        const a = parseNum((w.querySelector('[data-c="amount"]') || {}).value);
        const f = (w.querySelector('[data-c="freq"]') || {}).value || 'month';
        if (a > 0 && a <= E.MAX_AMOUNT) t += a / (E.FREQ_MONTHS[f] || 1);
      });
      sumEl.textContent = numOnly(t);
    };
    host.addEventListener('input', sum);
    host.addEventListener('change', sum);
    const redraw = (fresh) => { if (!fresh) capture(); host.innerHTML = rows.length ? rows.map((r) => lineHtml(Object.assign({}, r, { amount: r.amountRaw != null ? r.amountRaw : r.amount }))).join('') : `<div class="kf-help" data-nolines>${esc(c.noLines)}</div>`; sum(); };
    sum();
    root.addEventListener('click', (e) => {
      const b = e.target.closest && e.target.closest('[data-chg]');
      if (!b || !root.contains(b)) return;
      const act = b.getAttribute('data-chg');
      if (act === 'add') {
        capture();
        const cat = b.getAttribute('data-cat') || 'other';
        const r = { id: newId(), label: cat === 'other' ? '' : c.cat[cat], cat, freq: cat === 'insurance' || cat === 'taxes' ? 'year' : 'month', amount: null, from: startNew, isNew: true, gone: false };
        rows.push(r);
        redraw();
        const el = host.querySelector(`[data-row="${r.id}"] [data-c="${cat === 'other' ? 'label' : 'amount'}"]`);
        if (el) el.focus();
      } else if (act === 'remove') {
        const r = rowOf(b); if (!r) return;
        capture();
        if (r.isNew) rows.splice(rows.indexOf(r), 1);
        else {
          r.gone = true;
          r.from = E.days.monthOf(E.days.addDays(`${cur}-28`, 7));   // le mois prochain
        }
        redraw(true);
      } else if (act === 'undo') {
        const r = rowOf(b); if (!r) return;
        capture(); r.gone = false; r.from = r.fromInit; redraw(true);
      } else if (act === 'team') {
        dr.close();
        const h = window.Kiwi && window.Kiwi.handlers && window.Kiwi.handlers['nav-equipe'];
        if (typeof h === 'function') h();
      } else if (act === 'save') {
        save();
      }
    });

    if (o.focus === 'packaging') { const sec = root.querySelector('[data-pack-sec]'); if (sec && sec.scrollIntoView) sec.scrollIntoView({ block: 'start' }); }
    if (o.add && CATS.indexOf(o.add) >= 0) { const q = root.querySelector(`[data-chg="add"][data-cat="${o.add}"]`); if (q) q.click(); }

    function save() {
      capture();
      let bad = false;
      root.querySelectorAll('[data-err],[data-err-social],[data-err-rates],[data-err-pack]').forEach((x) => { x.hidden = true; x.textContent = ''; });
      root.querySelectorAll('[aria-invalid]').forEach((x) => x.removeAttribute('aria-invalid'));
      const now = Date.now();
      const next = E.normalize(store.get());
      const byId = new Map(next.lines.map((l) => [l.id, l]));
      rows.forEach((r) => {
        const w = host.querySelector(`[data-row="${r.id}"]`);
        const err = (msg, field) => {
          bad = true;
          const box = w && w.querySelector('[data-err]');
          if (box) { box.textContent = msg; box.hidden = false; }
          const el = w && w.querySelector(`[data-c="${field}"]`);
          if (el) el.setAttribute('aria-invalid', 'true');
        };
        if (r.gone) {
          const l = byId.get(r.id); if (!l) return;
          const stoppedLine = E.stop(l, r.from);
          byId.set(r.id, stoppedLine ? Object.assign(stoppedLine, { updatedAt: now }) : E.remove(l, now));
          return;
        }
        const amount = parseNum(r.amountRaw != null ? r.amountRaw : r.amount);
        if (amount == null && r.isNew && !r.label) { return; }   // une ligne ajoutée puis laissée vide : rien
        if (amount == null || !(amount > 0) || amount > E.MAX_AMOUNT) { err(c.errAmount, 'amount'); return; }
        const label = r.label || (r.cat !== 'other' ? c.cat[r.cat] : '');
        if (!label) { err(c.errLabel, 'label'); return; }
        const value = Math.round(amount * 100) / 100;
        if (r.isNew) {
          byId.set(r.id, { id: r.id, label, cat: r.cat, freq: r.freq, versions: [{ from: r.from, amount: value }], until: null, updatedAt: now });
          return;
        }
        let l = Object.assign({}, byId.get(r.id) || r.orig);
        let changed = false;
        if (l.freq !== r.freq) {
          /* changer la fréquence ne réécrit pas le passé : chaque version
           * garde son poids mensuel, exprimé dans la nouvelle fréquence */
          const k = (E.FREQ_MONTHS[r.freq] || 1) / (E.FREQ_MONTHS[l.freq] || 1);
          l.versions = l.versions.map((v) => ({ from: v.from, amount: Math.round(v.amount * k * 100) / 100 }));
          l.freq = r.freq; changed = true;
        }
        const was = (() => { let v = null; l.versions.forEach((x) => { if (x.from <= r.from) v = x; }); return v ? v.amount : null; })();
        if (was !== value) { l = E.setAmount(l, value, r.from); changed = true; }
        if (l.label !== label) { l.label = label; changed = true; }
        if (changed) { l.updatedAt = now; byId.set(r.id, l); }
      });
      const social = parseNum(root.querySelector('[data-social]').value);
      if (social != null && (isNaN(social) || social < 0 || social > E.MAX_RATE)) {
        bad = true;
        const box = root.querySelector('[data-err-social]'); box.textContent = c.errRate; box.hidden = false;
        root.querySelector('[data-social]').setAttribute('aria-invalid', 'true');
      }
      const commissions = { methods: Object.assign({}, next.commissions.methods), channels: Object.assign({}, next.commissions.channels), fees: Object.assign({}, next.commissions.fees) };
      root.querySelectorAll('[data-rate]').forEach((el) => {
        const kind = el.getAttribute('data-rate'), key = el.getAttribute('data-key');
        const v = parseNum(el.value);
        if (v == null) { delete commissions[kind][key]; return; }
        if (isNaN(v) || v < 0 || v > E.MAX_RATE) {
          bad = true; el.setAttribute('aria-invalid', 'true');
          const box = root.querySelector('[data-err-rates]'); box.textContent = c.errRate; box.hidden = false;
          return;
        }
        commissions[kind][key] = Math.round(v * 100) / 100;
      });
      /* Les emballages : un champ vidé retire le réglage, 0 le garde (« rien »). */
      const packaging = { channels: Object.assign({}, next.packaging.channels), items: Object.assign({}, next.packaging.items) };
      root.querySelectorAll('[data-pack]').forEach((el) => {
        const kind = el.getAttribute('data-pack'), key = el.getAttribute('data-key');
        const v = parseNum(el.value);
        if (v == null) { delete packaging[kind][key]; return; }
        if (isNaN(v) || v < 0 || v > E.MAX_PACK) {
          bad = true; el.setAttribute('aria-invalid', 'true');
          const box = root.querySelector('[data-err-pack]'); box.textContent = c.errPack; box.hidden = false;
          return;
        }
        packaging[kind][key] = Math.round(v * 100) / 100;
      });
      if (bad) {
        const first = root.querySelector('[aria-invalid="true"]');
        if (first) first.focus();
        return;
      }
      const out = { v: 1, lines: Array.from(byId.values()), social: { rate: social == null ? null : Math.round(social * 100) / 100 }, commissions, packaging, updatedAt: now };
      store.set(E.normalize(out));
      dr.close();
      try { window.Kiwi.toast(c.saved, { type: 'success', desc: c.savedDesc }); } catch (_) {}
    }
    return dr;
  }

  function bind() {
    const K = window.Kiwi;
    if (!K || !K.handlers) return false;
    K.handlers['charges-open'] = () => open();
    return true;
  }
  if (!bind()) document.addEventListener('DOMContentLoaded', bind, { once: true });

  /* La marge pas à pas des tuiles et du tiroir « Marge réelle » : le registre
   * de KiwiCost, ce document (commissions, emballages), la TVA du commerce. */
  /* progress : la tuile « Seuil du mois » de l'accueil (KiwiCost.progress),
   * rien tant qu'aucune charge n'est saisie. */
  /* La bande de l'accueil se redessine souvent (ventes, horloge) : la même
   * réponse sert vingt secondes, par établissement. Une charge enregistrée
   * l'efface (subscribe). */
  let progressMemo = null;
  subs.add(() => { progressMemo = null; });
  function progress() {
    let vid = '';
    try { vid = String((window.KiwiStore.currentVenue && window.KiwiStore.currentVenue()) || ''); } catch (_) { vid = ''; }
    if (progressMemo && progressMemo.vid === vid && Date.now() - progressMemo.at < 20000) return progressMemo.val;
    let val = null;
    if (configured() || monthly().staff) {
      const be = breakEven(null, { track: false });
      val = !(be.salesNeeded > 0) ? { reason: be.reason || 'no-sales', month: be.month, pct: null }
        : { month: be.month, salesNeeded: be.salesNeeded, soldSoFar: be.soldSoFar,
          pct: Math.round((be.soldSoFar / be.salesNeeded) * 1000) / 10, projection: be.projection, gap: be.gap };
    }
    progressMemo = { vid, at: Date.now(), val };
    return val;
  }
  try { window.KiwiCost.useCharges && window.KiwiCost.useCharges({ steps: (L) => E.steps(doc(), { L, netOf: (x) => window.KiwiCost.netOf(x) }), progress }); } catch (_) {}
  window.KiwiCharges = {
    doc, store, open, result, perDayText, monthSoFar, breakEven, ledger: defaultLedger, breakEvenPanel: (f) => breakEvenPanel(f), progress, elapsedShare, monthly, configured, card, breakEvenCard, panel, daysFor, today, channelLabel,
    text: (k) => { const v = S()[k]; return typeof v === 'string' ? v : ''; },
    catLabel: (k) => S().cat[k] || S().cat.other,
    subscribe: (fn) => { subs.add(fn); return () => subs.delete(fn); },
  };
})();
