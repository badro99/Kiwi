/* Kiwi · Promotions studio, the « Promotions » tab of the restaurant Menu page.
 *
 * The gallery shows every promotion as the customer will see it on OrderPro:
 * the dish, the badge, the struck price. Three kinds, one creator:
 *   · Réduction (%, MAD off, fixed price): the tested editor in
 *     assets/menu-promos-dashboard.js, opened from here;
 *   · X achetés, Y offerts (2 pour 1, 3 pour 2, le 2e à −50 %): menu.deals,
 *     KiwiMenuStore.saveDeal;
 *   · Combo: a menu item with a formula and combo: true, picked on purpose by
 *     the customer, KiwiMenuStore.saveCombo. Its struck price is computed.
 * Only the dashboard creates promotions. The till and the waiter app read the
 * published menu; the server prices every order (functions/api/order/).
 * Spec: docs/superpowers/specs/2026-12-02-restaurant-promotions-design.md */
(function () {
  'use strict';

  const P = () => window.KiwiMenuPromos;
  const S = () => window.KiwiMenuStore;
  const Panel = () => window.KiwiMenuPromosPanel;
  const venue = () => window.KiwiVenue?.getCurrentVenueData?.()?.id || window.KiwiVenue?.getVenue?.() || null;
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const lang = () => {
    try { return (window.KiwiI18n?.getLang?.()) || (window.KiwiMenuI18n?.lang?.()) || localStorage.getItem('kiwiLang') || 'fr'; }
    catch (_) { return 'fr'; }
  };
  const cash = (n) => {
    const v = +n || 0, o = { minimumFractionDigits: Number.isInteger(v) ? 0 : 2, maximumFractionDigits: 2 };
    return (window.KiwiNumber?.format(v, o) ?? new Intl.NumberFormat(lang() === 'en' ? 'en-GB' : 'fr-FR', o).format(v)) + ' MAD';
  };
  const dishName = (s) => (window.KiwiMenuI18n ? window.KiwiMenuI18n.t(s, lang()) : s);

  const T = {
    fr: {
      res30: '30 jours', resTickets: '{n} tickets', resTicket: '1 ticket', resGiven: '{m} offerts', resSales: '{m} de tickets', resNone: 'Pas encore utilisée', resHead: 'Sur 30 jours, vos promotions ont offert {m} sur {n} tickets.', resHeadNone: 'Sur 30 jours, aucune promotion n’a encore servi.',
      title: 'Promotions', sub: 'Chaque carte ci-dessous est ce que voit votre client, sur OrderPro comme à la caisse.',
      add: 'Nouvelle promotion', all: 'Toutes', active: 'En cours', scheduled: 'Programmée', waiting: 'Hors horaires', paused: 'En pause', ended: 'Terminée',
      emptyTitle: 'Votre première promotion', emptyDesc: 'Choisissez une forme. La caisse, l’appli Serveur et OrderPro l’appliquent toutes seules.',
      kindTitle: 'Quelle promotion ?',
      reduction: 'Réduction', reductionEx: '−20 % sur les boissons de 17:00 à 19:00',
      deal: 'X achetés, Y offerts', dealEx: 'Un dessert acheté, le deuxième offert',
      combo: 'Combo', comboEx: 'Plat + boisson + dessert, un seul prix',
      edit: 'Modifier', pause: 'Pause', resume: 'Reprendre', del: 'Supprimer', cancel: 'Annuler', save: 'Enregistrer', back: 'Retour',
      newDeal: 'X achetés, Y offerts', newCombo: 'Nouveau combo', editDeal: 'Modifier l’offre', editCombo: 'Modifier le combo',
      s1: 'L’offre', s2: 'Sur quels plats', s3: 'Quand',
      p11: '2 pour 1', p21: '3 pour 2', p150: '2e à −50 %', custom: 'Autre',
      buy: 'Achetés', get: 'Offerts ou réduits', off: 'Réduction sur ceux-là (%)',
      allCats: 'Toute la carte', catsHint: 'une catégorie entière, ou des plats un par un',
      name: 'Nom', namePhDeal: 'Le dessert du soir', namePhCombo: 'Menu midi',
      always: 'Toujours', moments: 'Certains moments', daysLbl: 'Jours', hours: 'Heures', dates: 'Dates', optional: 'facultatif',
      startAria: 'Heure de début', endAria: 'Heure de fin', fromAria: 'Premier jour', toAria: 'Dernier jour',
      steps: 'Les étapes du combo', stepsHint: 'Combien en choisir à chaque étape. Le même plat peut être pris plusieurs fois.',
      people: 'Pour combien de personnes ?', sizes: ['Solo', 'Duo', 'Trio', 'Famille'], person: 'personne', persons: 'personnes', forN: 'Pour {n} personnes', less: 'Un de moins', more: 'Un de plus', toPick: 'à choisir', addStep: 'Ajouter une étape', removeStep: 'Retirer l’étape',
      stepLbl: 'Étape {n}', stepDefaults: ['Plat', 'Boisson', 'Dessert', 'Accompagnement', 'Entrée', 'Extra'],
      price: 'Prix du combo', badge: 'Pastille', badgePh: 'Combo',
      insteadOf: 'au lieu de {p}', saves: 'Le client économise {p}', noSaving: 'Ce prix ne fait rien économiser : la carte n’affichera pas de prix barré.',
      preview: 'Aperçu client', previewSub: 'OrderPro, tel que le client le voit',
      cart: '{n} × {d}', youSave: 'Vous économisez {p}', until: 'jusqu’à {h}', nthFree: 'le {n}e offert', manyFree: '{n} offerts', nthOff: 'le {n}e à −{o} %',
      errDish: 'Choisissez au moins un plat ou une catégorie.', errName: 'Donnez un nom au combo.', errSteps: 'Un combo réunit au moins deux étapes, chacune avec un plat.',
      errPrice: 'Indiquez le prix du combo.', errHours: 'Indiquez l’heure de début et l’heure de fin, ou aucune.', errSame: 'L’heure de fin doit différer de l’heure de début.', errDates: 'Le dernier jour ne peut pas précéder le premier.',
      savedDeal: 'Offre enregistrée', savedCombo: 'Combo enregistré', savedDesc: 'La caisse, l’appli Serveur et OrderPro l’appliquent dès la prochaine synchronisation.',
      delDealQ: 'Supprimer cette offre ?', delComboQ: 'Retirer ce combo de la carte ?', delDesc: 'Les additions déjà passées gardent leur prix.', deleted: 'Supprimé',
      everyDay: 'Tous les jours', allDay: 'toute la journée',
      days: ['dim.', 'lun.', 'mar.', 'mer.', 'jeu.', 'ven.', 'sam.'],
    },
    en: {
      res30: '30 days', resTickets: '{n} tickets', resTicket: '1 ticket', resGiven: '{m} given away', resSales: '{m} in tickets', resNone: 'Not used yet', resHead: 'Over 30 days, your promotions gave away {m} across {n} tickets.', resHeadNone: 'Over 30 days, no promotion has been used yet.',
      title: 'Promotions', sub: 'Each card below is what your guest sees, on OrderPro as at the till.',
      add: 'New promotion', all: 'All', active: 'Running', scheduled: 'Scheduled', waiting: 'Outside its hours', paused: 'Paused', ended: 'Ended',
      emptyTitle: 'Your first promotion', emptyDesc: 'Pick a kind. The till, the waiter app and OrderPro apply it on their own.',
      kindTitle: 'Which promotion?',
      reduction: 'Discount', reductionEx: '−20% on drinks from 17:00 to 19:00',
      deal: 'Buy X, get Y', dealEx: 'One dessert bought, the second one free',
      combo: 'Combo', comboEx: 'Main + drink + dessert, one price',
      edit: 'Edit', pause: 'Pause', resume: 'Resume', del: 'Delete', cancel: 'Cancel', save: 'Save', back: 'Back',
      newDeal: 'Buy X, get Y', newCombo: 'New combo', editDeal: 'Edit the offer', editCombo: 'Edit the combo',
      s1: 'The offer', s2: 'On which dishes', s3: 'When',
      p11: '2 for 1', p21: '3 for 2', p150: '2nd at −50%', custom: 'Other',
      buy: 'Bought', get: 'Free or reduced', off: 'Discount on those (%)',
      allCats: 'Whole menu', catsHint: 'a whole category, or dishes one by one',
      name: 'Name', namePhDeal: 'Tonight’s dessert', namePhCombo: 'Lunch menu',
      always: 'Always', moments: 'At set times', daysLbl: 'Days', hours: 'Hours', dates: 'Dates', optional: 'optional',
      startAria: 'Start time', endAria: 'End time', fromAria: 'First day', toAria: 'Last day',
      steps: 'Combo steps', stepsHint: 'How many to pick at each step. The same dish can be taken more than once.',
      people: 'For how many people?', sizes: ['Solo', 'Duo', 'Trio', 'Family'], person: 'person', persons: 'people', forN: 'For {n} people', less: 'One less', more: 'One more', toPick: 'to pick', addStep: 'Add a step', removeStep: 'Remove the step',
      stepLbl: 'Step {n}', stepDefaults: ['Main', 'Drink', 'Dessert', 'Side', 'Starter', 'Extra'],
      price: 'Combo price', badge: 'Badge', badgePh: 'Combo',
      insteadOf: 'instead of {p}', saves: 'The guest saves {p}', noSaving: 'This price saves nothing: the menu will show no struck price.',
      preview: 'Guest preview', previewSub: 'OrderPro, as the guest sees it',
      cart: '{n} × {d}', youSave: 'You save {p}', until: 'until {h}', nthFree: 'one free in every {n}', manyFree: '{n} free', nthOff: 'one at −{o}% in every {n}',
      errDish: 'Pick at least one dish or category.', errName: 'Give the combo a name.', errSteps: 'A combo brings together at least two steps, each with a dish.',
      errPrice: 'Enter the combo price.', errHours: 'Enter both a start and an end time, or neither.', errSame: 'The end time must differ from the start time.', errDates: 'The last day cannot come before the first.',
      savedDeal: 'Offer saved', savedCombo: 'Combo saved', savedDesc: 'The till, the waiter app and OrderPro apply it from their next sync.',
      delDealQ: 'Delete this offer?', delComboQ: 'Take this combo off the menu?', delDesc: 'Bills already taken keep their price.', deleted: 'Deleted',
      everyDay: 'Every day', allDay: 'all day',
      days: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'],
    },
    ar: {
      res30: '30 يوما', resTickets: '{n} تذكرة', resTicket: 'تذكرة واحدة', resGiven: '{m} مجانا', resSales: '{m} من التذاكر', resNone: 'لم يُستعمل بعد', resHead: 'خلال 30 يوما، قدّمت عروضك {m} مجانا في {n} تذكرة.', resHeadNone: 'خلال 30 يوما، لم يُستعمل أي عرض بعد.',
      title: 'العروض', sub: 'كل بطاقة هنا هي بالضبط ما يراه زبونك، على OrderPro وعند الصندوق.',
      add: 'عرض جديد', all: 'الكل', active: 'جارٍ', scheduled: 'مبرمج', waiting: 'خارج أوقاته', paused: 'متوقف', ended: 'منتهٍ',
      emptyTitle: 'عرضك الأول', emptyDesc: 'اختر نوع العرض. الصندوق وتطبيق النادل وOrderPro يطبّقونه وحدهم.',
      kindTitle: 'أي عرض؟',
      reduction: 'تخفيض', reductionEx: '−20٪ على المشروبات من 17:00 إلى 19:00',
      deal: 'اشري وخذ', dealEx: 'حلوى واحدة، والثانية علينا',
      combo: 'كومبو', comboEx: 'طبق ومشروب وحلوى، بثمن واحد',
      edit: 'تعديل', pause: 'إيقاف', resume: 'استئناف', del: 'حذف', cancel: 'إلغاء', save: 'حفظ', back: 'رجوع',
      newDeal: 'اشري وخذ', newCombo: 'كومبو جديد', editDeal: 'تعديل العرض', editCombo: 'تعديل الكومبو',
      s1: 'العرض', s2: 'على أي أطباق', s3: 'متى',
      p11: '2 بثمن 1', p21: '3 بثمن 2', p150: 'الثاني بنصف الثمن', custom: 'آخر',
      buy: 'المشتراة', get: 'المجانية أو المخفّضة', off: 'التخفيض عليها (٪)',
      allCats: 'القائمة كلها', catsHint: 'فئة كاملة، أو أطباق واحداً واحداً',
      name: 'الاسم', namePhDeal: 'حلوى الليلة', namePhCombo: 'قائمة الغداء',
      always: 'دائماً', moments: 'في أوقات محددة', daysLbl: 'الأيام', hours: 'الساعات', dates: 'التواريخ', optional: 'اختياري',
      startAria: 'ساعة البداية', endAria: 'ساعة النهاية', fromAria: 'اليوم الأول', toAria: 'اليوم الأخير',
      steps: 'مراحل الكومبو', stepsHint: 'شحال يتختار في كل مرحلة. نفس الطبق يقدر يتاخد أكثر من مرة.',
      people: 'لكم من شخص؟', sizes: ['فردي', 'ثنائي', 'ثلاثي', 'عائلي'], person: 'شخص', persons: 'أشخاص', forN: 'لـ {n} أشخاص', less: 'ناقص واحد', more: 'زائد واحد', toPick: 'للاختيار', addStep: 'زيد مرحلة', removeStep: 'حيّد المرحلة',
      stepLbl: 'المرحلة {n}', stepDefaults: ['الطبق', 'المشروب', 'الحلوى', 'المرافق', 'المقبلات', 'إضافة'],
      price: 'ثمن الكومبو', badge: 'الشارة', badgePh: 'كومبو',
      insteadOf: 'عوض {p}', saves: 'الزبون كيربح {p}', noSaving: 'هاد الثمن ما كيربّح والو: القائمة ما غاديش تبيّن ثمن مشطوب.',
      preview: 'كيف يراه الزبون', previewSub: 'OrderPro، كما يظهر للزبون',
      cart: '{n} × {d}', youSave: 'ربحتي {p}', until: 'حتى {h}', nthFree: 'واحد مجاناً في كل {n}', manyFree: '{n} مجاناً', nthOff: 'واحد بتخفيض {o}٪ في كل {n}',
      errDish: 'اختر طبقاً أو فئة على الأقل.', errName: 'سمّي الكومبو.', errSteps: 'الكومبو فيه على الأقل جوج مراحل، كل وحدة فيها طبق.',
      errPrice: 'دخّل ثمن الكومبو.', errHours: 'أدخل ساعة البداية وساعة النهاية، أو لا شيء.', errSame: 'يجب أن تختلف ساعة النهاية عن ساعة البداية.', errDates: 'لا يمكن أن يسبق اليوم الأخير اليوم الأول.',
      savedDeal: 'تم حفظ العرض', savedCombo: 'تم حفظ الكومبو', savedDesc: 'الصندوق وتطبيق النادل وOrderPro يطبّقونه عند المزامنة التالية.',
      delDealQ: 'حذف هذا العرض؟', delComboQ: 'حيّد هاد الكومبو من القائمة؟', delDesc: 'الفواتير المسجّلة تحتفظ بسعرها.', deleted: 'تم الحذف',
      everyDay: 'كل يوم', allDay: 'طوال اليوم',
      days: ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'],
    },
  };
  const tr = (k, p) => {
    const l = T[lang()] ? lang() : 'fr';
    let s = T[l][k] != null ? T[l][k] : T.fr[k];
    if (p && typeof s === 'string') Object.keys(p).forEach((x) => { s = s.split('{' + x + '}').join(p[x]); });
    return s;
  };

  const data = () => S()?.data(venue()) || {};
  const items = () => (data().items || []).filter((i) => i && !i.archived);
  const promos = () => S()?.promos?.(venue()) || [];
  const deals = () => S()?.deals?.(venue()) || [];
  const combos = () => items().filter((i) => i.combo && i.formula);
  /* What each promotion did over 30 days (/api/reports?report=promotions, from
     the sale lines the till stamped). Real books only: a demo shows no figure. */
  let stats = null, statsFor = '', statsAt = 0;
  function loadStats() {
    let slug = '', real = false;
    try { slug = window.KiwiCloudDoc?.currentSlug?.() || ''; real = !!window.KiwiEnv?.isReal?.(); } catch (_) {}
    if (!slug || !real || typeof fetch !== 'function') return;
    if (statsFor === slug && Date.now() - statsAt < 60000) return;
    statsFor = slug; statsAt = Date.now();
    fetch('/api/reports?' + new URLSearchParams({ merchant: slug, report: 'promotions', preset: 'trenteJours' }), { credentials: 'same-origin' })
      .then((r) => (r.ok ? r.json() : null))
      .then((b) => { if (!b || !Array.isArray(b.rows) || statsFor !== slug) return; stats = { rows: Object.fromEntries(b.rows.map((x) => [x.id, x])), totals: b.totals || {} }; paint(); })
      .catch(() => {});
  }
  function resultHTML(id) {
    if (!stats) return '';
    const x = stats.rows[id];
    const bits = x ? [x.uses === 1 ? tr('resTicket') : tr('resTickets', { n: x.uses }), tr('resGiven', { m: cash(x.given / 100) }), tr('resSales', { m: cash(x.ticketSales / 100) })] : [tr('resNone')];
    return `<div class="ps-res" data-ps-res="${esc(id)}"><span class="ps-res-k">${esc(tr('res30'))}</span> ${bits.map(esc).join(' · ')}</div>`;
  }
  function resultHead() {
    if (!stats) return '';
    const t = stats.totals;
    return `<p class="st-hint" data-ps-res-head>${esc(t.uses ? tr('resHead', { m: cash((t.given || 0) / 100), n: t.uses }) : tr('resHeadNone'))}</p>`;
  }

  /* ── the guest card, the same markup and look as assets/orderpro (Task 4) ── */
  /* The mask is set inline, not through a custom property: a url() carried by
     a variable resolves against the stylesheet in Chrome, against the page here. */
  const icon = (name, cls) => { const u = `url('assets/icons/material/${name}.svg')`; return `<span class="ps-ic${cls ? ' ' + cls : ''}" style="-webkit-mask-image:${u};mask-image:${u}" aria-hidden="true"></span>`; };
  function cardHTML(item, view) {
    const nm = dishName(item ? item.name : '') || '';
    const media = item && item.photo
      ? `<img src="${esc(item.photo)}" alt="" loading="lazy">`
      : `<span class="ps-g-initial" aria-hidden="true">${esc(nm.trim().charAt(0).toUpperCase() || 'K')}</span>`;
    const price = view ? view.price : (item ? item.price : 0);
    const struck = view && view.before > view.price ? `<s>${esc(cash(view.before))}</s>` : '';
    return `<div class="ps-g-card">
      <div class="ps-g-media">${media}${view && view.badge ? `<span class="ps-g-badge">${esc(view.badge)}</span>` : ''}</div>
      <div class="ps-g-body"><div class="ps-g-name">${esc(nm)}</div>
        <div class="ps-g-price"><span class="ps-g-now">${esc(cash(price))}</span>${struck}</div>
        ${view && view.note ? `<div class="ps-g-note">${esc(view.note)}</div>` : ''}
        ${view && view.until ? `<div class="ps-g-until">${icon('schedule')}${esc(tr('until', { h: view.until }))}</div>` : ''}</div>
    </div>`;
  }

  /* A dish that stands for the promotion: one it names, else one in its
     categories, else the first on the menu. Photos first. */
  function sampleFor(rule) {
    const pool = items().filter((i) => !i.combo && !i.formulaOnly);
    const named = pool.filter((i) => (rule.items || []).indexOf(i.id) >= 0);
    const inCats = pool.filter((i) => (rule.cats || []).indexOf(i.catId) >= 0);
    const list = named.length ? named : (inCats.length ? inCats : pool);
    return list.find((i) => i.photo) || list[0] || null;
  }
  const timeless = (r) => Object.assign({}, r, { days: [], start: '', end: '', from: '', to: '', paused: false, code: '' });
  function promoView(p, item) {
    if (!item) return null;
    const v = P().cardDeal(item, { promos: [timeless(p)], menu: data(), locale: lang() });
    return v ? Object.assign(v, { until: p.end || '' }) : null;
  }
  function dealView(d, item) {
    if (!item) return null;
    return { kind: 'deal', price: item.price, before: item.price, badge: P().dealBadge(d, lang()), until: d.end || '',
      note: d.off < 100 ? tr('nthOff', { n: d.buy + d.get, o: d.off }) : (d.get === 1 ? tr('nthFree', { n: d.buy + 1 }) : tr('manyFree', { n: d.get })) };
  }
  function comboView(it) {
    return { kind: 'combo', price: it.price, before: P().comboCompareAt(it, data()), badge: it.comboBadge || tr('badgePh'), until: it.comboEnd || '' };
  }
  const comboWin = (it) => ({ days: it.comboDays || [], start: it.comboStart || '', end: it.comboEnd || '', from: it.comboFrom || '', to: it.comboTo || '' });
  function comboStatus(it, now) {
    if (it.avail === false) return 'paused';
    return P().comboLive(it, now) ? 'active' : 'waiting';
  }

  /* ── the gallery ── */
  let filter = 'all';
  function entries() {
    const now = Date.now();
    const out = [];
    combos().forEach((it) => out.push({ kind: 'combo', id: it.id, name: it.name, st: comboStatus(it, now), when: comboWin(it), item: it, view: comboView(it) }));
    deals().forEach((d) => { const it = sampleFor(d); out.push({ kind: 'deal', id: d.id, name: d.name, st: P().dealStatus(d, now), when: d, item: it, view: dealView(d, it), paused: d.paused }); });
    promos().forEach((p) => { const it = sampleFor(p); out.push({ kind: 'reduction', id: p.id, name: p.name, st: P().status(p, now), when: p, item: it, view: promoView(p, it), rule: p }); });
    return out;
  }
  const whenLabel = (w) => (Panel()?.windowLabel ? Panel().windowLabel(w) : '');
  function galleryCard(e) {
    const isPromo = e.kind === 'reduction';
    const act = isPromo ? 'data-mp-act' : 'data-ps-act';
    const paused = e.st === 'paused';
    const scope = isPromo && Panel()?.scopeLabel ? Panel().scopeLabel(e.rule) : '';
    const code = isPromo && e.rule.code ? `<span class="kpg-badge neutral" data-mp-code>${esc(Panel()?.tr ? Panel().tr('codeTag', { c: e.rule.code }) : e.rule.code)}</span>` : '';
    return `<article class="kpg-card ps-card${isPromo ? ' mp-card' : ''}" data-promo-card data-promo-of="${e.kind}" ${isPromo ? `data-mp-id="${esc(e.id)}"` : `data-ps-id="${esc(e.id)}"`}>
      ${cardHTML(e.item, e.view)}
      <div class="ps-meta">
        <div class="ps-meta-top"><span class="kpg-badge ${Panel()?.tone?.(e.st) || 'neutral'}" data-promo-status="${e.st}" ${isPromo ? `data-mp-status="${e.st}"` : ''}>${esc(tr(e.st))}</span><span class="ps-kind">${esc(tr(e.kind))}</span>${code}</div>
        ${e.item && e.name === e.item.name ? '' : `<div class="ps-name">${esc(e.name)}</div>`}
        <div class="ps-when">${e.kind === 'combo' && e.item.comboPeople > 1 ? esc(tr('forN', { n: e.item.comboPeople })) + '<br>' : ''}${scope ? esc(scope) + '<br>' : ''}${esc(whenLabel(e.when))}</div>${resultHTML(e.id)}
        <div class="ps-acts">
          <button type="button" class="kb sm" ${act}="edit" data-activation=write>${UI().ic('edit')}${esc(tr('edit'))}</button>
          <button type="button" class="kb sm" ${act}="pause">${UI().ic(paused ? 'play_arrow' : 'pause')}${esc(tr(paused ? 'resume' : 'pause'))}</button>
          <button type="button" class="kb kb-icon sm" ${act}="delete" data-activation=write aria-label="${esc(tr('del'))}">${UI().ic('delete')}</button>
        </div>
      </div>
    </article>`;
  }
  const UI = () => window.KiwiCatalogUI;
  const KINDS = [['reduction', 'percent'], ['deal', 'redeem'], ['combo', 'lunch_dining']];
  const kindTiles = () => KINDS.map(([k, ic]) => `<button type="button" class="ps-kind-tile" data-promo-kind="${k}">${icon(ic, 'ps-kind-ic')}<span class="ps-kind-t">${esc(tr(k))}</span><span class="ps-kind-ex">${esc(tr(k + 'Ex'))}</span></button>`).join('');
  function html() {
    const all = entries();
    const shown = all.filter((e) => filter === 'all' || e.st === filter || (filter === 'scheduled' && e.st === 'waiting'));
    if (!all.length) return `<div data-ps-root data-zone="content">${Panel().emptyHtml(tr('emptyTitle'), tr('emptyDesc'))}</div>`;
    const filters = ['all', 'active', 'scheduled', 'paused'].map((f) => `<button type="button" data-kpg-item role="tab" aria-selected="${filter === f}"${filter === f ? ' class="on"' : ''} data-ps-filter="${f}">${esc(tr(f))}</button>`).join('');
    return `<section data-ps-root><div class="kpg-toolbar" data-zone="toolbar"><div data-kpg-lens role="tablist" aria-label="${esc(tr('title'))}">${filters}</div></div><div data-zone="content">${resultHead()}${shown.length ? `<div class="ps-grid">${shown.map(galleryCard).join('')}</div>` : `<p class="st-hint">${esc(tr('emptyTitle'))}</p>`}</div></section>`;
  }

  /* ── the creator ── */
  const WEEK = [1, 2, 3, 4, 5, 6, 0];
  function whenHTML(w) {
    const open = !w.days.length && !w.start && !w.end && !w.from && !w.to && !w.open;
    const days = WEEK.map((n) => { const on = w.days.indexOf(n) >= 0; return `<button type="button" class="ps-pill${on ? ' on' : ''}" data-ps-day="${n}" aria-pressed="${on}">${esc(tr('days')[n])}</button>`; }).join('');
    return `<div class="ps-seg" data-lens-demo role="tablist"><button type="button" class="ps-segb${open ? ' on' : ''}" data-lens-item data-ps-when="always">${esc(tr('always'))}</button><button type="button" class="ps-segb${open ? '' : ' on'}" data-lens-item data-ps-when="moments">${esc(tr('moments'))}</button></div>
      <div class="ps-moments"${open ? ' hidden' : ''}>
        <div class="ps-lbl">${esc(tr('daysLbl'))}</div><div class="ps-pills" data-ps-days>${days}</div>
        <div class="ps-lbl">${esc(tr('hours'))}</div>
        <div class="ps-row"><input class="kf-input" type="time" step="900" data-ps-field="start" aria-label="${esc(tr('startAria'))}" value="${esc(w.start)}"><input class="kf-input" type="time" step="900" data-ps-field="end" aria-label="${esc(tr('endAria'))}" value="${esc(w.end)}"></div>
        <div class="ps-lbl">${esc(tr('dates'))} <span class="ps-hint">· ${esc(tr('optional'))}</span></div>
        <div class="ps-row"><input class="kf-input" type="date" data-ps-field="from" aria-label="${esc(tr('fromAria'))}" value="${esc(w.from)}"><input class="kf-input" type="date" data-ps-field="to" aria-label="${esc(tr('toAria'))}" value="${esc(w.to)}"></div>
      </div>`;
  }
  const dishTile = (it, on) => `<button type="button" class="ps-dish${on ? ' on' : ''}" data-ps-item="${esc(it.id)}" aria-pressed="${on}">
      <span class="ps-dish-media">${it.photo ? `<img src="${esc(it.photo)}" alt="" loading="lazy">` : `<span>${esc(dishName(it.name).trim().charAt(0).toUpperCase())}</span>`}</span>
      <span class="ps-dish-t">${esc(dishName(it.name))}</span><span class="ps-dish-p">${esc(cash(it.price))}</span>${icon('check', 'ps-dish-ok')}</button>`;
  const PEOPLE_MAX = 10;
  const PRESETS = [['p11', 1, 1, 100], ['p21', 2, 1, 100], ['p150', 1, 1, 50]];

  function sheet(kind, existing) {
    const K = window.Kiwi;
    if (!K || !K.modal) return;
    const d = data();
    const cats = (d.cats || []).filter((c) => c && c.id);
    const dishes = items().filter((i) => !i.combo && !i.formulaOnly);
    const isCombo = kind === 'combo';
    const draft = isCombo
      ? { id: existing?.id || '', name: existing?.name || '', price: existing ? existing.price : '', badge: existing?.comboBadge || '',
          people: Math.min(PEOPLE_MAX, Math.max(1, +existing?.comboPeople || Math.max(1, ...(existing?.formula?.slots || []).map((s) => +s.min || 1)))),
          steps: existing?.formula ? existing.formula.slots.map((s) => ({ id: s.id, label: s.label, qty: Math.min(PEOPLE_MAX, Math.max(1, +s.min || 1)), items: s.choices.map((c) => c.itemId), extras: Object.fromEntries(s.choices.map((c) => [c.itemId, +c.extra || 0])) }))
            : [0, 1, 2].map((n) => ({ label: tr('stepDefaults')[n], qty: 1, items: [] })),
          when: Object.assign(comboWin(existing || {}), {}) }
      : Object.assign({ id: '', name: '', buy: 1, get: 1, off: 100, all: false, cats: [], items: [], paused: false }, existing || {},
          { when: { days: (existing?.days || []).slice(), start: existing?.start || '', end: existing?.end || '', from: existing?.from || '', to: existing?.to || '' } });
    let custom = !isCombo && !PRESETS.some(([, b, g, o]) => b === draft.buy && g === draft.get && o === draft.off);

    const section = (n, title, inner) => `<section class="ps-sec"><div class="ps-sec-h"><span class="ps-num">${n}</span><h4>${esc(title)}</h4></div>${inner}</section>`;
    const dealForm = () => section(1, tr('s1'), `<div class="ps-pills" data-ps-presets>${PRESETS.map(([k, b, g, o]) => `<button type="button" class="ps-pill${!custom && draft.buy === b && draft.get === g && draft.off === o ? ' on' : ''}" data-ps-preset="${k}">${esc(tr(k))}</button>`).join('')}<button type="button" class="ps-pill${custom ? ' on' : ''}" data-ps-preset="custom">${esc(tr('custom'))}</button></div>
        <div class="ps-row3"${custom ? '' : ' hidden'} data-ps-custom>
          <label><span class="ps-lbl">${esc(tr('buy'))}</span><input class="kf-input" type="number" min="1" max="9" data-ps-field="buy" value="${draft.buy}"></label>
          <label><span class="ps-lbl">${esc(tr('get'))}</span><input class="kf-input" type="number" min="1" max="9" data-ps-field="get" value="${draft.get}"></label>
          <label><span class="ps-lbl">${esc(tr('off'))}</span><input class="kf-input" type="number" min="1" max="100" data-ps-field="off" value="${draft.off}"></label></div>
        <label class="ps-lbl" for="ps-name">${esc(tr('name'))} <span class="ps-hint">· ${esc(tr('optional'))}</span></label><input class="kf-input" id="ps-name" data-ps-field="name" maxlength="60" placeholder="${esc(tr('namePhDeal'))}" value="${esc(draft.name)}">`)
      + section(2, tr('s2'), `<p class="ps-hint">${esc(tr('catsHint'))}</p><div class="ps-pills" data-ps-cats><button type="button" class="ps-pill${draft.all ? ' on' : ''}" data-ps-cat="__all">${esc(tr('allCats'))}</button>${cats.map((c) => `<button type="button" class="ps-pill${!draft.all && draft.cats.indexOf(c.id) >= 0 ? ' on' : ''}" data-ps-cat="${esc(c.id)}">${esc(dishName(c.name))}</button>`).join('')}</div>
        <div class="ps-dishes" data-ps-dishes>${dishes.map((it) => dishTile(it, draft.items.indexOf(it.id) >= 0)).join('')}</div>`)
      + section(3, tr('s3'), `<div data-ps-whenbox>${whenHTML(draft.when)}</div>`);
    /* « − 2 + » : le nombre de personnes, et le nombre de plats de chaque étape. */
    const stepper = (what, n, label) => `<span class="ps-count" role="group" aria-label="${esc(label)}"><button type="button" class="ps-count-b" data-ps-count="${what}" data-by="-1" aria-label="${esc(tr('less'))}"${n <= 1 ? ' disabled' : ''}>${icon('remove')}</button><b data-ps-count-n="${what}">${n}</b><button type="button" class="ps-count-b" data-ps-count="${what}" data-by="1" aria-label="${esc(tr('more'))}"${n >= PEOPLE_MAX ? ' disabled' : ''}>${icon('add')}</button></span>`;
    const peopleHTML = () => `<div class="ps-people"><div class="ps-seg" data-lens-demo role="tablist">${tr('sizes').map((l, i) => { const on = Math.min(4, draft.people) === i + 1; return `<button type="button" class="ps-segb${on ? ' on' : ''}" data-lens-item role="tab" aria-selected="${on}" data-ps-people="${i + 1}">${esc(l)}</button>`; }).join('')}</div>${stepper('people', draft.people, tr('people'))}<span class="ps-hint" data-ps-people-l>${esc(tr(draft.people > 1 ? 'persons' : 'person'))}</span></div>`;
    const stepHTML = (s, n) => `<div class="ps-step" data-ps-step="${n}"><div class="ps-step-h"><input class="kf-input ps-step-l" data-ps-steplabel="${n}" maxlength="60" value="${esc(s.label)}" aria-label="${esc(tr('stepLbl', { n: n + 1 }))}">${stepper(n, s.qty, `${s.label} · ${tr('toPick')}`)}<span class="ps-hint">${esc(tr('toPick'))}</span>${draft.steps.length > 2 ? `<button type="button" class="ps-btn ps-danger" data-ps-dropstep="${n}" aria-label="${esc(tr('removeStep'))}">${icon('close')}</button>` : ''}</div>
        <div class="ps-dishes ps-dishes-sm">${dishes.map((it) => dishTile(it, s.items.indexOf(it.id) >= 0).replace('data-ps-item=', `data-ps-stepitem="${n}" data-ps-item=`)).join('')}</div></div>`;
    const comboForm = () => section(1, tr('people'), `<div data-ps-peoplebox>${peopleHTML()}</div>`)
      + section(2, tr('steps'), `<p class="ps-hint">${esc(tr('stepsHint'))}</p><div data-ps-steps>${draft.steps.map(stepHTML).join('')}</div>${draft.steps.length < 6 ? `<button type="button" class="ps-add" data-ps-addstep>${icon('add')}<span>${esc(tr('addStep'))}</span></button>` : ''}`)
      + section(3, tr('price'), `<label class="ps-lbl" for="ps-name">${esc(tr('name'))}</label><input class="kf-input" id="ps-name" data-ps-field="name" maxlength="120" placeholder="${esc(tr('namePhCombo'))}" value="${esc(draft.name)}">
        <div class="ps-row"><label><span class="ps-lbl">${esc(tr('price'))} (MAD)</span><input class="kf-input" type="number" min="0" step="0.5" inputmode="decimal" data-ps-field="price" value="${esc(draft.price)}"></label>
        <label><span class="ps-lbl">${esc(tr('badge'))} <span class="ps-hint">· ${esc(tr('optional'))}</span></span><input class="kf-input" maxlength="18" data-ps-field="badge" placeholder="${esc(tr('badgePh'))}" value="${esc(draft.badge)}"></label></div>
        <p class="ps-save-line" data-ps-saving></p>`)
      + section(4, tr('s3'), `<div data-ps-whenbox>${whenHTML(draft.when)}</div>`);

    const body = `<div class="ps-sheet"><div class="ps-form" data-ps-form>${isCombo ? comboForm() : dealForm()}<p class="ps-err" data-ps-err hidden></p></div>
      <aside class="ps-phone-wrap"><div class="ps-lbl">${esc(tr('preview'))}</div><div class="ps-phone" data-promo-preview></div><p class="ps-hint">${esc(tr('previewSub'))}</p></aside></div>`;
    const title = isCombo ? tr(existing?.id ? 'editCombo' : 'newCombo') : tr(existing?.id ? 'editDeal' : 'newDeal');
    const m = K.modal({ title, width: 980, body, foot: `<button class="kb ghost" data-dismiss>${esc(tr('cancel'))}</button><button class="eq-cta-gradient" data-promo-save data-activation=write>${esc(tr('save'))}</button>` });
    if (!m || !m.el) return;
    m.el.querySelector('.kiwi-modal')?.classList.add('ps-modal');
    const q = (s) => m.el.querySelector(s);
    const qa = (s) => Array.from(m.el.querySelectorAll(s));
    const val = (f) => (q(`[data-ps-field="${f}"]`) || {}).value || '';

    const readWhen = () => {
      const w = draft.when;
      if (q('.ps-moments')?.hidden) { w.days = []; w.start = w.end = w.from = w.to = ''; return; }
      w.start = val('start'); w.end = val('end'); w.from = val('from'); w.to = val('to');
    };
    const comboItem = () => ({ id: draft.id || '_preview', name: val('name') || tr('namePhCombo'), price: +String(val('price')).replace(',', '.') || 0, combo: true, comboPeople: draft.people,
      comboBadge: val('badge') || '', photo: (dishes.find((i) => draft.steps[0] && draft.steps[0].items.indexOf(i.id) >= 0) || {}).photo || '',
      formula: { slots: draft.steps.filter((s) => s.items.length).map((s) => ({ id: s.id, label: s.label, min: s.qty, max: s.qty, choices: s.items.map((id) => ({ itemId: id, extra: (s.extras && s.extras[id]) || 0 })) })) } });
    /* Une étape garde son identifiant d'un enregistrement à l'autre ; une nouvelle prend le premier libre. */
    const nameSteps = () => draft.steps.forEach((s) => { for (let n = 1; !s.id; n++) if (!draft.steps.some((x) => x.id === 's' + n)) s.id = 's' + n; });
    if (isCombo) nameSteps();
    const dealRule = () => ({ id: draft.id || '_preview', name: val('name') || 'x', buy: draft.buy, get: draft.get, off: draft.off, all: draft.all, cats: draft.cats, items: draft.items });

    function preview() {
      readWhen();
      const box = q('[data-promo-preview]');
      if (isCombo) {
        const it = comboItem();
        const v = comboView(it);
        v.until = draft.when.end || '';
        box.innerHTML = cardHTML(it, v);
        const line = q('[data-ps-saving]');
        if (it.price > 0 && v.before > it.price) line.innerHTML = `${esc(tr('insteadOf', { p: cash(v.before) }))} · <b>${esc(tr('saves', { p: cash(v.before - it.price) }))}</b>`;
        else line.textContent = it.price > 0 && it.formula.slots.length > 1 ? tr('noSaving') : '';
        return;
      }
      const rule = dealRule();
      const it = sampleFor(rule);
      if (!it) { box.innerHTML = ''; return; }
      const v = dealView(rule, it);
      v.until = draft.when.end || '';
      const n = rule.buy + rule.get;
      const run = P().applyDeals([{ itemId: it.id, catId: it.catId, name: it.name, qty: n, unitPrice: it.price }],
        P().sanitizeDeals([Object.assign({}, rule, { name: rule.name || 'x' })], null), Date.now(), lang());
      const total = run.lines.reduce((s, l) => s + l.unitPrice * l.qty, 0);
      box.innerHTML = cardHTML(it, v) + `<div class="ps-receipt"><div class="ps-r-row"><span>${esc(tr('cart', { n, d: dishName(it.name) }))}</span><span><s>${esc(cash(it.price * n))}</s> <b>${esc(cash(total))}</b></span></div>
        <div class="ps-r-save">${icon('redeem')}${esc(tr('youSave', { p: cash(it.price * n - total) }))}</div></div>`;
    }
    const fail = (k) => { const el = q('[data-ps-err]'); el.textContent = tr(k); el.hidden = false; el.scrollIntoView?.({ block: 'nearest' }); };

    const calm = () => { const el = q('[data-ps-err]'); if (el) el.hidden = true; };
    m.el.addEventListener('click', (e) => {
      const t = e.target;
      if (!t.closest('[data-promo-save]')) calm();
      const pre = t.closest('[data-ps-preset]');
      if (pre) {
        const k = pre.dataset.psPreset;
        custom = k === 'custom';
        const hit = PRESETS.find(([key]) => key === k);
        if (hit) { draft.buy = hit[1]; draft.get = hit[2]; draft.off = hit[3]; }
        qa('[data-ps-preset]').forEach((b) => b.classList.toggle('on', b === pre));
        q('[data-ps-custom]').hidden = !custom;
        if (custom) { q('[data-ps-field="buy"]').value = draft.buy; q('[data-ps-field="get"]').value = draft.get; q('[data-ps-field="off"]').value = draft.off; }
        return preview();
      }
      const cat = t.closest('[data-ps-cat]');
      if (cat) {
        const id = cat.dataset.psCat;
        if (id === '__all') { draft.all = !draft.all; if (draft.all) { draft.cats = []; draft.items = []; } }
        else { draft.all = false; const i = draft.cats.indexOf(id); if (i >= 0) draft.cats.splice(i, 1); else draft.cats.push(id); }
        qa('[data-ps-cat]').forEach((b) => b.classList.toggle('on', b.dataset.psCat === '__all' ? draft.all : (!draft.all && draft.cats.indexOf(b.dataset.psCat) >= 0)));
        qa('[data-ps-dishes] [data-ps-item]').forEach((b) => { const on = draft.items.indexOf(b.dataset.psItem) >= 0; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); });
        return preview();
      }
      const dish = t.closest('[data-ps-item]');
      if (dish) {
        const id = dish.dataset.psItem;
        const list = dish.hasAttribute('data-ps-stepitem') ? draft.steps[+dish.dataset.psStepitem].items : draft.items;
        const i = list.indexOf(id); if (i >= 0) list.splice(i, 1); else list.push(id);
        if (!dish.hasAttribute('data-ps-stepitem') && list.length) { draft.all = false; q('[data-ps-cat="__all"]')?.classList.remove('on'); }
        dish.classList.toggle('on', i < 0); dish.setAttribute('aria-pressed', i < 0);
        return preview();
      }
      if (t.closest('[data-ps-addstep]')) {
        draft.steps.push({ label: tr('stepDefaults')[draft.steps.length] || tr('stepLbl', { n: draft.steps.length + 1 }), qty: draft.people, items: [] });
        nameSteps();
        return redrawCombo();
      }
      const drop = t.closest('[data-ps-dropstep]');
      if (drop) { draft.steps.splice(+drop.dataset.psDropstep, 1); return redrawCombo(); }
      const size = t.closest('[data-ps-people]'), count = t.closest('[data-ps-count]');
      if (size) return setPeople(+size.dataset.psPeople);
      if (count) {
        const what = count.dataset.psCount, by = +count.dataset.by;
        if (what === 'people') return setPeople(draft.people + by);
        const s = draft.steps[+what];
        s.qty = Math.min(PEOPLE_MAX, Math.max(1, s.qty + by));
        syncCount(what, s.qty);
        return preview();
      }
      const wb = t.closest('[data-ps-when]');
      if (wb) {
        const moments = wb.dataset.psWhen === 'moments';
        qa('[data-ps-when]').forEach((b) => b.classList.toggle('on', b === wb));
        q('.ps-moments').hidden = !moments;
        return preview();
      }
      const day = t.closest('[data-ps-day]');
      if (day) {
        const n = +day.dataset.psDay, i = draft.when.days.indexOf(n);
        if (i >= 0) draft.when.days.splice(i, 1); else draft.when.days.push(n);
        day.classList.toggle('on', i < 0); day.setAttribute('aria-pressed', i < 0);
        return preview();
      }
    });
    m.el.addEventListener('input', (e) => {
      calm();
      const f = e.target.dataset.psField, lbl = e.target.dataset.psSteplabel;
      if (lbl != null) draft.steps[+lbl].label = e.target.value;
      if (f === 'buy' || f === 'get' || f === 'off') draft[f] = Math.max(1, Math.min(f === 'off' ? 100 : 9, Math.round(+e.target.value || 1)));
      preview();
    });
    function syncCount(what, n) {
      q(`[data-ps-count-n="${what}"]`).textContent = n;
      qa(`[data-ps-count="${what}"]`).forEach((b) => { b.disabled = +b.dataset.by < 0 ? n <= 1 : n >= PEOPLE_MAX; });
    }
    /* Les étapes suivent le nombre de personnes, sauf celles que le patron a réglées à part. */
    function setPeople(n) {
      const was = draft.people;
      draft.people = Math.min(PEOPLE_MAX, Math.max(1, n));
      draft.steps.forEach((s, i) => { if (s.qty === was) { s.qty = draft.people; syncCount(i, s.qty); } });
      syncCount('people', draft.people);
      qa('[data-ps-people]').forEach((b) => { const on = +b.dataset.psPeople === Math.min(4, draft.people); b.classList.toggle('on', on); b.setAttribute('aria-selected', on); });
      q('[data-ps-people-l]').textContent = tr(draft.people > 1 ? 'persons' : 'person');
      preview();
    }
    function redrawCombo() {
      readWhen();
      const keep = { name: val('name'), price: val('price'), badge: val('badge'), open: !q('.ps-moments')?.hidden };
      q('[data-ps-form]').innerHTML = comboForm() + '<p class="ps-err" data-ps-err hidden></p>';
      q('[data-ps-field="name"]').value = keep.name; q('[data-ps-field="price"]').value = keep.price; q('[data-ps-field="badge"]').value = keep.badge;
      if (keep.open) { q('.ps-moments').hidden = false; qa('[data-ps-when]').forEach((b) => b.classList.toggle('on', b.dataset.psWhen === 'moments')); }
      preview();
    }

    q('[data-promo-save]').onclick = () => {
      readWhen();
      const w = draft.when;
      if (!!w.start !== !!w.end) return fail('errHours');
      if (w.start && w.start === w.end) return fail('errSame');
      if (w.from && w.to && w.to < w.from) return fail('errDates');
      const days = w.days.length === 7 ? [] : w.days.slice().sort((a, b) => a - b);
      if (isCombo) {
        const it = comboItem();
        const name = val('name').trim();
        if (!name) return fail('errName');
        if (it.formula.slots.length < 2) return fail('errSteps');
        if (!(it.price > 0)) return fail('errPrice');
        const id = S().saveCombo({ id: draft.id || undefined, catId: existing?.catId, name, price: it.price, formula: it.formula, avail: existing ? existing.avail !== false : true,
          comboPeople: draft.people, comboBadge: val('badge').trim(), comboDays: days, comboStart: w.start, comboEnd: w.end, comboFrom: w.from, comboTo: w.to });
        if (!id) return fail('errSteps');
        m.close(); paint(); K.toast?.(tr('savedCombo'), { desc: tr('savedDesc'), type: 'success' });
        return;
      }
      if (!draft.all && !draft.cats.length && !draft.items.length) return fail('errDish');
      const sample = sampleFor(dealRule());
      const name = val('name').trim() || (P().dealBadge(dealRule(), lang()) + (sample && !draft.all && !draft.cats.length ? ' · ' + dishName(sample.name) : ''));
      const id = S().saveDeal({ id: draft.id || undefined, name, buy: draft.buy, get: draft.get, off: draft.off, all: draft.all, cats: draft.cats.slice(), items: draft.items.slice(),
        days, start: w.start, end: w.end, from: w.from, to: w.to, paused: !!draft.paused });
      if (!id) return fail('errDish');
      m.close(); paint(); K.toast?.(tr('savedDeal'), { desc: tr('savedDesc'), type: 'success' });
    };
    preview();
    setTimeout(() => { try { window.KiwiLens?.rescan?.(); } catch (_) {} }, 0);
  }

  function create() {
    const K = window.Kiwi;
    if (!K || !K.modal) return;
    const m = K.modal({ title: tr('kindTitle'), width: 760, body: `<div class="ps-kinds">${kindTiles()}</div>` });
    if (!m || !m.el) return;
    m.el.querySelector('.kiwi-modal')?.classList.add('ps-modal');
    m.el.addEventListener('click', (e) => {
      const b = e.target.closest('[data-promo-kind]'); if (!b) return;
      m.close();
      pick(b.dataset.promoKind);
    });
  }
  function pick(kind) {
    if (kind === 'reduction') return Panel()?.edit?.(null);
    return sheet(kind, null);
  }

  /* ── wiring: the panel hands the tab to the studio ── */
  let host = null;
  /* Painted again by the store's own notification right after a click has
     painted: the same markup is left alone, or the rebuild would swallow the
     next tap (CLAUDE.md, rendering under a poller). */
  let last = '';
  function paint() {
    if (!host || !host.isConnected) return;
    const next = html();
    if (next === last && host.querySelector('[data-ps-root]')) return;
    last = next;
    host.innerHTML = next;
    try { window.KiwiLens?.rescan?.(); } catch (_) {}
  }
  function onClick(e) {
    const f = e.target.closest('[data-ps-filter]');
    if (f) { filter = f.dataset.psFilter; return paint(); }
    const k = e.target.closest('[data-ps-root] [data-promo-kind]');
    if (k) return pick(k.dataset.promoKind);
    const b = e.target.closest('[data-ps-act]'); if (!b) return;
    const id = b.closest('[data-ps-id]')?.dataset.psId;
    const of = b.closest('[data-promo-of]')?.dataset.promoOf;
    const act = b.dataset.psAct;
    const deal = of === 'deal' && deals().find((x) => x.id === id);
    const combo = of === 'combo' && combos().find((x) => x.id === id);
    if (!deal && !combo) return;
    if (act === 'edit') return sheet(of, deal || combo);
    if (act === 'pause') {
      if (deal) S().saveDeal(Object.assign({}, deal, { paused: !deal.paused }));
      else S().updateItem(combo.id, { avail: combo.avail === false });
      return paint();
    }
    if (act === 'delete') {
      const K = window.Kiwi;
      const go = () => { if (deal) S().deleteDeal(id); else S().deleteItem(id); paint(); K?.toast?.(tr('deleted'), { type: 'success' }); };
      const m = K?.modal?.({ title: tr(deal ? 'delDealQ' : 'delComboQ'), width: 420, body: `<p class="mi-sub">${esc(tr('delDesc'))}</p>`, foot: `<button class="kb ghost" data-dismiss>${esc(tr('cancel'))}</button><button class="eq-cta-gradient danger" data-ps-ok>${esc(tr('del'))}</button>` });
      if (!m || !m.el) return go();
      m.el.querySelector('[data-ps-ok]').onclick = () => { m.close(); go(); };
    }
  }
  function injectCss() {
    if (document.getElementById('ps-css')) return;
    const l = document.createElement('link');
    l.id = 'ps-css'; l.rel = 'stylesheet'; l.href = 'assets/menu-promos-studio.css?v=6';
    document.head.appendChild(l);
  }
  function mount(el) {
    injectCss();
    host = el;
    if (!el.dataset.psBound) { el.dataset.psBound = '1'; el.addEventListener('click', onClick); }
    paint();
    loadStats();
  }

  const api = { html, count: () => entries().length, mount, paint, create, pick, cardHTML, sheet };
  window.KiwiMenuPromosPanel?.useStudio?.(api);
})();
