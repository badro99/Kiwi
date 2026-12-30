/* ═══════════════════════════════════════════════════════════════════════
 * Kiwi · assets/finance.js
 * ───────────────────────────────────────────────────────────────────────
 * Full-page financial visibility (no banking — read-only insight).
 *
 *   1. Real-time P&L · today's revenue, ingredient cost, labour cost,
 *      gross margin — same row every owner should know off by heart.
 *   2. Budget vs actual · monthly revenue target + month-to-date
 *      progress, projected landing.
 *   3. Break-even · fixed costs / month + minimum revenue per working
 *      day to cover them.
 *   4. Profitability per service · lunch / dinner / weekend
 *      revenue, food cost, labour cost, margin %.
 *   5. Pricing suggestions · AI cards synthesised from KiwiRecipes
 *      variance data + menu mix.
 *
 * Pattern mirrors assets/stock.js and assets/team.js — body.page-finance
 * swaps the dashboard for a finance root, sidebar item stays highlighted
 * (Kiwi.setActivePage), all interactions in-memory, resets on refresh.
 *
 * Data sources (with sensible per-venue fallbacks when an upstream is
 *   unavailable):
 *   · window.KiwiVenue     · revenue per period (today/MTD)
 *   · window.KiwiRecipes   · food-cost % + variance per dish
 *   · TEAM block in venues.js · hours × hourly rate → labour cost
 *   · FIXED_COSTS / MONTHLY_TARGET / SERVICE_SPLIT inlined below
 * ═══════════════════════════════════════════════════════════════════════ */
(function () {
  'use strict';

  /* ──────────────────────────── i18n ──────────────────────────── */
  const STR = {
    fr: {
      breadcrumb: 'Marges',
      pageTitle: 'Marges & budget',
      pageSub: (n, r) => `${n} · ${r} aujourd’hui`,
      // P&L
      pnlEyebrow: 'Résultat aujourd\'hui',
      pnlUpdated: (h) => `mis à jour à ${h}`,
      pnlRevenue: 'Revenu',
      pnlFood: 'Coût ingrédients',
      pnlLabor: 'Coût personnel',
      pnlMargin: 'Marge brute',
      pnlKeep: (m) => `Soit <b>${m} MAD</b> que vous gardez aujourd'hui, avant loyer, énergie et fournitures.`,
      pnlOk: 'conforme',
      pnlWatch: 'à surveiller',
      pnlBad: 'élevé',
      // Budget
      budgetTitle: 'Budget du mois',
      budgetTarget: 'Cible',
      budgetMtd: 'Réalisé',
      budgetLeft: (d, mad, perDay) => `Reste <b>${mad} MAD</b> en ${d} jour${d > 1 ? 's' : ''} (~<b>${perDay} MAD/jour</b>)`,
      budgetForecast: (mad) => `À ce rythme, fin de mois à environ <b>${mad} MAD</b>`,
      budgetWillMiss: (mad) => `Vous risquez de manquer la cible de <b>${mad} MAD</b>.`,
      budgetWillBeat: (mad) => `Vous êtes parti·e pour la dépasser de <b>${mad} MAD</b>.`,
      budgetOnTrack: 'Vous êtes pile sur la trajectoire.',
      // Break-even
      bevTitle: 'Seuil de rentabilité',
      bevSub: 'Combien il faut vendre chaque jour pour couvrir vos charges fixes',
      bevRent: 'Loyer',
      bevSalaries: 'Salaires fixes',
      bevUtilities: 'Énergie',
      bevOther: 'Autres charges',
      bevTotal: 'Charges fixes / mois',
      bevDaily: 'Seuil quotidien',
      bevDailySub: (n) => `pour rester rentable (sur ${n} jours ouvrés)`,
      bevAboveBy: (n) => `Aujourd'hui vous êtes <b>${n} %</b> au-dessus du seuil.`,
      bevBelowBy: (n) => `Aujourd'hui vous êtes <b>${n} %</b> en dessous du seuil, la journée doit être rattrapée.`,
      // Service
      serviceTitle: 'Rentabilité par service',
      serviceSub: 'Depuis le début du mois',
      serviceCol: 'Service',
      priceKicker: 'Kiwi AI · 30 derniers jours',
      serviceLunch: 'Midi (12h–15h)',
      serviceDinner: 'Soir (19h–23h)',
      serviceWeekend: 'Brunch & week-end',
      serviceMarginCol: 'Marge nette',
      serviceRevCol: 'CA estimé',
      serviceAi: (best, worst, gap) => `Le service <b>${best}</b> est votre plus rentable. <b>${worst}</b> a une marge inférieure de <b>${gap} pts</b>, examinez le ratio personnel/couverts.`,
      // Pricing
      priceTitle: 'Recommandations de prix',
      priceFoot: 'Ces suggestions reposent sur l\'évolution réelle de vos coûts matière + votre mix de ventes des 30 derniers jours.',
      priceAbody: (v, m) => `Le coût matière a glissé de <b>+${v} %</b> sur 30 jours, votre marge est tombée à <b>${m} %</b>.`,
      priceAaction: (d, nm, imp) => `+${d} MAD restaure votre marge à <b>${nm} %</b>. Impact CA estimé : <b>+${imp} MAD/mois</b>.`,
      priceBbody: (m) => `Marge à <b>${m} %</b> (la plus haute de votre menu), demande très stable. Boisson la plus vendue de la catégorie.`,
      priceBaction: (d, p, u, imp) => `+${d} MAD = <b>+${p} %</b> sur ${u} unités/mois. Impact CA : <b>+${imp} MAD/mois</b>, risque demande nul.`,
      priceCpromo: ' (promo test)',
      priceCbody: (u, m) => `Plat sous-vendu (<b>${u} unités/mois</b>) malgré une bonne marge à <b>${m} %</b>. Le prix actuel décourage l'essai.`,
      priceCaction: (np, old, nw) => `Tester <b>${np} MAD</b> pendant 2 semaines. Si le volume monte de +40 %, le CA mensuel sur ce plat passe de <b>${old}</b> à <b>${nw} MAD</b>.`,
      priceFbTitle: 'Complétez vos recettes pour activer les suggestions de prix',
      priceFbBody: `Une fois que Kiwi connaît la composition exacte de chaque plat, l'algorithme peut détecter dérives de coût matière, marges anormales, et volumes décevants.`,
      priceFbAction: 'Dans Menu › Recettes, ouvrez un plat puis ajoutez ses ingrédients.',
      // Footer note
      noteUpdatePolicy: 'Toutes les valeurs sont calculées à partir des ventes du jour, du stock et de votre effectif. Aucune écriture comptable n\'est produite.',
    },
    en: {
      breadcrumb: 'Margins',
      pageTitle: 'Margins & budget',
      pageSub: (n, r) => `${n} · ${r} today`,
      pnlEyebrow: 'Today\'s result',
      pnlUpdated: (h) => `updated at ${h}`,
      pnlRevenue: 'Revenue',
      pnlFood: 'Ingredient cost',
      pnlLabor: 'Labour cost',
      pnlMargin: 'Gross margin',
      pnlKeep: (m) => `That's <b>${m} MAD</b> you keep today, before rent, utilities and supplies.`,
      pnlOk: 'on target',
      pnlWatch: 'watch',
      pnlBad: 'high',
      budgetTitle: 'Monthly budget',
      budgetTarget: 'Target',
      budgetMtd: 'Actual',
      budgetLeft: (d, mad, perDay) => `<b>${mad} MAD</b> left over ${d} day${d > 1 ? 's' : ''} (~<b>${perDay} MAD/day</b>)`,
      budgetForecast: (mad) => `At this pace, month-end at about <b>${mad} MAD</b>`,
      budgetWillMiss: (mad) => `You may miss the target by <b>${mad} MAD</b>.`,
      budgetWillBeat: (mad) => `You are on track to beat it by <b>${mad} MAD</b>.`,
      budgetOnTrack: 'You are right on track.',
      bevTitle: 'Break-even',
      bevSub: 'How much you must sell each day to cover fixed costs',
      bevRent: 'Rent',
      bevSalaries: 'Fixed salaries',
      bevUtilities: 'Utilities',
      bevOther: 'Other',
      bevTotal: 'Fixed costs / month',
      bevDaily: 'Daily break-even',
      bevDailySub: (n) => `to stay profitable (over ${n} working days)`,
      bevAboveBy: (n) => `Today you are <b>${n} %</b> above break-even.`,
      bevBelowBy: (n) => `Today you are <b>${n} %</b> below break-even, the day needs catching up.`,
      serviceTitle: 'Profit per service',
      serviceSub: 'Since the start of the month',
      serviceCol: 'Service',
      priceKicker: 'Kiwi AI · last 30 days',
      serviceLunch: 'Lunch (12pm–3pm)',
      serviceDinner: 'Dinner (7pm–11pm)',
      serviceWeekend: 'Brunch & weekend',
      serviceMarginCol: 'Net margin',
      serviceRevCol: 'Est. revenue',
      serviceAi: (best, worst, gap) => `<b>${best}</b> is your most profitable service. <b>${worst}</b> trails by <b>${gap} pts</b>, review labour-to-covers ratio.`,
      priceTitle: 'Pricing recommendations',
      priceFoot: 'Suggestions are based on actual food-cost drift + your sales mix over the last 30 days.',
      priceAbody: (v, m) => `Food cost slipped <b>+${v} %</b> over 30 days, your margin fell to <b>${m} %</b>.`,
      priceAaction: (d, nm, imp) => `+${d} MAD restores your margin to <b>${nm} %</b>. Est. revenue impact: <b>+${imp} MAD/mo</b>.`,
      priceBbody: (m) => `Margin at <b>${m} %</b> (the highest on your menu), very stable demand. Best-selling drink in its category.`,
      priceBaction: (d, p, u, imp) => `+${d} MAD = <b>+${p} %</b> on ${u} units/mo. Revenue impact: <b>+${imp} MAD/mo</b>, zero demand risk.`,
      priceCpromo: ' (promo test)',
      priceCbody: (u, m) => `Under-sold dish (<b>${u} units/mo</b>) despite a healthy <b>${m} %</b> margin. The current price discourages trial.`,
      priceCaction: (np, old, nw) => `Test <b>${np} MAD</b> for 2 weeks. If volume rises +40 %, this dish's monthly revenue goes from <b>${old}</b> to <b>${nw} MAD</b>.`,
      priceFbTitle: 'Complete your recipes to unlock price suggestions',
      priceFbBody: `Once Kiwi knows the exact composition of each dish, the algorithm can flag food-cost drift, abnormal margins, and disappointing volumes.`,
      priceFbAction: 'In Menu › Recipes, open a dish, then add its ingredients.',
      noteUpdatePolicy: 'All values are computed from today\'s sales, stock and headcount. No accounting entries are produced.',
    },
    ar: {
      breadcrumb: 'الهوامش',
      pageTitle: 'الهامش والميزانية',
      pageSub: (n, r) => `${n} · ${r} اليوم`,
      pnlEyebrow: 'نتيجة اليوم',
      pnlUpdated: (h) => `حُدِّثت ${h}`,
      pnlRevenue: 'الإيرادات',
      pnlFood: 'تكلفة المكونات',
      pnlLabor: 'تكلفة العمالة',
      pnlMargin: 'الهامش الإجمالي',
      pnlKeep: (m) => `أي <b>${m} درهم</b> تحتفظ بها اليوم، قبل الإيجار والطاقة والمستلزمات.`,
      pnlOk: 'مطابق',
      pnlWatch: 'يحتاج مراقبة',
      pnlBad: 'مرتفع',
      budgetTitle: 'ميزانية الشهر',
      budgetTarget: 'الهدف',
      budgetMtd: 'المُحقق',
      budgetLeft: (d, mad, perDay) => `يبقى <b>${mad} درهم</b> في ${d} يوم (~<b>${perDay} درهم/يوم</b>)`,
      budgetForecast: (mad) => `بهذا الإيقاع، نهاية الشهر عند حوالي <b>${mad} درهم</b>`,
      budgetWillMiss: (mad) => `قد تفوتك الهدف بـ <b>${mad} درهم</b>.`,
      budgetWillBeat: (mad) => `أنت في طريقك لتجاوز الهدف بـ <b>${mad} درهم</b>.`,
      budgetOnTrack: 'أنت على المسار الصحيح تمامًا.',
      bevTitle: 'نقطة التعادل',
      bevSub: 'كم يجب أن تبيع يوميًا لتغطية المصاريف الثابتة',
      bevRent: 'الإيجار',
      bevSalaries: 'الرواتب الثابتة',
      bevUtilities: 'الطاقة',
      bevOther: 'مصاريف أخرى',
      bevTotal: 'المصاريف الثابتة / شهر',
      bevDaily: 'نقطة التعادل اليومية',
      bevDailySub: (n) => `للحفاظ على الربحية (على ${n} يومًا)`,
      bevAboveBy: (n) => `اليوم أنت أعلى من نقطة التعادل بـ <b>${n} %</b>.`,
      bevBelowBy: (n) => `اليوم أنت أدنى من نقطة التعادل بـ <b>${n} %</b>، يجب تعويض اليوم.`,
      serviceTitle: 'الربحية حسب الخدمة',
      serviceSub: 'منذ بداية الشهر',
      serviceCol: 'الخدمة',
      priceKicker: 'Kiwi AI · آخر 30 يومًا',
      serviceLunch: 'خدمة الغداء',
      serviceDinner: 'خدمة العشاء',
      serviceWeekend: 'الفطور وعطلة نهاية الأسبوع',
      serviceMarginCol: 'الهامش الصافي',
      serviceRevCol: 'الإيرادات المُقدَّرة',
      serviceAi: (best, worst, gap) => `<b>${best}</b> هي الأكثر ربحية. <b>${worst}</b> أقل بـ <b>${gap}</b> نقطة، راجع نسبة الموظفين/الزبائن.`,
      priceTitle: 'توصيات التسعير',
      priceFoot: 'هذه الاقتراحات مبنية على تطور تكاليف المكونات + مزيج المبيعات خلال 30 يومًا.',
      priceAbody: (v, m) => `ارتفعت تكلفة المكوّنات بـ <b>+${v} %</b> خلال 30 يومًا، وتراجع هامشك إلى <b>${m} %</b>.`,
      priceAaction: (d, nm, imp) => `<b>+${d} درهم</b> يُعيد هامشك إلى <b>${nm} %</b>. الأثر المُقدَّر على رقم المعاملات: <b>+${imp} درهم/شهر</b>.`,
      priceBbody: (m) => `هامش <b>${m} %</b> (الأعلى في قائمتك) والطلب مستقرّ جدًا. المشروب الأكثر مبيعًا في فئته.`,
      priceBaction: (d, p, u, imp) => `<b>+${d} درهم</b> = <b>+${p} %</b> على ${u} وحدة/شهر. الأثر على رقم المعاملات: <b>+${imp} درهم/شهر</b>، دون أي خطر على الطلب.`,
      priceCpromo: ' (تجربة ترويجية)',
      priceCbody: (u, m) => `طبق ضعيف المبيعات (<b>${u} وحدة/شهر</b>) رغم هامش جيّد بلغ <b>${m} %</b>. السعر الحالي يُثبّط تجربته.`,
      priceCaction: (np, old, nw) => `جرّب <b>${np} درهم</b> لمدة أسبوعين. إذا ارتفع الحجم بـ +40%، ينتقل رقم معاملات هذا الطبق من <b>${old}</b> إلى <b>${nw} درهم</b>.`,
      priceFbTitle: 'أكمل وصفاتك لتفعيل اقتراحات التسعير',
      priceFbBody: `بمجرد أن يعرف كيوي التركيبة الدقيقة لكل طبق، تستطيع الخوارزمية رصد انحرافات تكلفة المكوّنات والهوامش غير الطبيعية والكميات المخيّبة.`,
      priceFbAction: 'في القائمة › الوصفات، افتح طبقًا ثم أضِف مكوّناته.',
      noteUpdatePolicy: 'جميع القيم محسوبة من مبيعات اليوم والمخزون وعدد الموظفين. لا يتم إنتاج أي قيود محاسبية.',
    },
  };

  const lang = () => (window.KiwiI18n && window.KiwiI18n.getLang && window.KiwiI18n.getLang()) || 'fr';
  const t = (k, ...args) => {
    const dict = STR[lang()] || STR.fr;
    const v = dict[k];
    return typeof v === 'function' ? v(...args) : (v == null ? k : v);
  };
  const esc = (v) => String(v == null ? '' : v).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const fmtInt = (n) => window.KiwiNumber?.number(Math.round(n)) || Math.round(n).toLocaleString('fr-FR');
  const fmtMad = (n) => `${fmtInt(n)} MAD`;
  /* Les pièces du gabarit de page (docs/specs/page-template.md) : cartes, pastilles,
     onglets, en-tête. Cette page n'a plus de boîte ni de bouton à elle. */
  const ui = () => window.KiwiCatalogUI;
  const pageHead = (title, facts, actions) => window.Kiwi.pageHead({ title, subtitle: facts, actions });
  const side = (s) => `<span>${esc(s)}</span>`;
  const hint = (html) => `<p class="st-foot">${html}</p>`;
  /* Une ligne de résultat : libellé, part, pastille, montant. `attrs` porte le chiffre brut lu par les tests. */
  const line = (label, value, share, badge, kind, attrs) => `<tr class="fin-line${kind ? ` ${kind}` : ''}"><td>${label}</td><td class="n s">${share || ''}</td>${badge == null ? '' : `<td class="n">${badge}</td>`}<td class="n k"${attrs ? ` ${attrs}` : ''}>${value}</td></tr>`;
  const ledger = (rows) => `<table class="st-table kpg-rows fin-lines"><tbody>${rows}</tbody></table>`;
  const mad = (n) => esc(fmtMad(n));
  /* locPeriod() et ses tables de mois vivaient ici pour traduire « Mai 2026 » et
     « 30 juin 2026 » sur la déclaration de TVA. La déclaration est partie
     (section 6), et rien d'autre n'affichait de mois : elles partent avec elle
     plutôt que de rester à attendre un appelant qui n'existe plus. */
  const fmtPct = (n, d = 1) => window.KiwiNumber?.percent(n, d) || `${(n).toFixed(d)} %`;

  /* ─────────────── Per-venue demo data (in MAD) ─────────────── */
  /* Fixed monthly costs — rent, fixed salaries (cuisine + permanent staff),
   * utilities (electricity, water, gas), other (cleaning, marketing, etc.).
   * Real-world numbers for an established Tangier/Casablanca venue. */
  const FIXED_COSTS = {
    cafeAtlas:     { rent: 22000, salaries: 78000, utilities: 9500,  other: 3500 },
    maisonMansour: { rent: 18000, salaries: 42000, utilities: 6500,  other: 2200 },
    spaBahia:      { rent: 32000, salaries: 95000, utilities: 12000, other: 5800 },
  };
  /* Monthly revenue ambition — what the owner targets in MAD/month. */
  const MONTHLY_TARGET = {
    cafeAtlas:     825000,
    maisonMansour: 365000,
    spaBahia:      275000,
  };
  /* Working days in the demo month (used for break-even daily computation). */
  const WORKING_DAYS = 26;
  /* Day index in the demo month — kept stable so the page is reproducible. */
  const DEMO_DAY_OF_MONTH = 19;

  /* Three service segments with revenue-share, food-cost % and labour %.
   * These shape the "profit per service" card and are tuned to look
   * realistic — dinner outperforms lunch on margin, weekend trails. */
  const SERVICE_SPLIT = {
    cafeAtlas: [
      { key: 'lunch',   revPct: 42, foodPct: 28, laborPct: 31, eyebrow: 'serviceLunch' },
      { key: 'dinner',  revPct: 38, foodPct: 23, laborPct: 26, eyebrow: 'serviceDinner' },
      { key: 'weekend', revPct: 20, foodPct: 27, laborPct: 32, eyebrow: 'serviceWeekend' },
    ],
    maisonMansour: [
      { key: 'lunch',   revPct: 30, foodPct: 26, laborPct: 28, eyebrow: 'serviceLunch' },
      { key: 'dinner',  revPct: 45, foodPct: 22, laborPct: 24, eyebrow: 'serviceDinner' },
      { key: 'weekend', revPct: 25, foodPct: 24, laborPct: 27, eyebrow: 'serviceWeekend' },
    ],
    spaBahia: [
      { key: 'lunch',   revPct: 25, foodPct: 18, laborPct: 38, eyebrow: 'serviceLunch' },
      { key: 'dinner',  revPct: 35, foodPct: 16, laborPct: 36, eyebrow: 'serviceDinner' },
      { key: 'weekend', revPct: 40, foodPct: 17, laborPct: 34, eyebrow: 'serviceWeekend' },
    ],
  };

  /* Monthly-to-date revenue (matches the homepage "Mois" period totals). */
  const MTD_REVENUE = {
    cafeAtlas:     512400,
    maisonMansour: 218300,
    spaBahia:      164200,
  };

  /* Today's revenue — pulled from the homepage "Aujourd'hui" demo data
   * when KiwiVenue exposes it; sensible fallback if not. */
  function todayRevenue(venueId) {
    const fallback = { cafeAtlas: 27512, maisonMansour: 11820, spaBahia: 8950 };
    return Math.round(fallback[venueId] || 27000);
  }

  /* ─────────────── Live cost computations ─────────────── */

  /* Food-cost % comes from KiwiRecipes.recipeStats when available — that
   * surfaces the avgFoodCostPct across all complete recipes. Falls back to
   * a venue-specific industry ratio when no recipes are wired. */
  function foodCostPct(venueId) {
    const stats = window.KiwiRecipes?.recipeStats?.(venueId);
    if (stats && stats.avgFoodCostPct > 0 && stats.complete > 0) return stats.avgFoodCostPct;
    return { cafeAtlas: 27.5, maisonMansour: 24.0, spaBahia: 18.0 }[venueId] || 26.0;
  }

  /* Labour cost % of the demo venues: industry baselines. */
  function laborCostPct(venueId) {
    return { cafeAtlas: 30.0, maisonMansour: 26.0, spaBahia: 36.0 }[venueId] || 30.0;
  }

  /* Severity classes for ratios — mirrors the recettes engine bands. */
  function fcSev(pct) { return pct > 32 ? 'crit' : pct > 28 ? 'warn' : 'ok'; }
  function lcSev(pct) { return pct > 35 ? 'crit' : pct > 30 ? 'warn' : 'ok'; }

  /* ─────────────── Venue resolution ─────────────── */
  function currentVenueId() {
    return (window.KiwiVenue && window.KiwiVenue.getVenue && window.KiwiVenue.getVenue()) || 'cafeAtlas';
  }
  function venueName(venueId) {
    const d = window.KiwiVenue && window.KiwiVenue.getVenueData?.(venueId);
    return (d && d.name) || 'Café Atlas';
  }

  /* ─────────────── State ─────────────── */
  let pageActive = false;
  let venueUnsub = null;

  /* ═══════════════════════════════════════════════════════════════════════
   * Section 1 · Real-time P&L
   * ═══════════════════════════════════════════════════════════════════════ */
  function pnlHtml() {
    const v = currentVenueId();
    const rev = todayRevenue(v);
    const fcPct = foodCostPct(v);
    const lcPct = laborCostPct(v);
    const foodCost = rev * fcPct / 100;
    const laborCost = rev * lcPct / 100;
    const margin = rev - foodCost - laborCost;
    const marginPct = rev > 0 ? (margin / rev) * 100 : 0;
    const fcSevCls = fcSev(fcPct);
    const lcSevCls = lcSev(lcPct);
    const sevLabel = (s) => s === 'ok' ? t('pnlOk') : s === 'warn' ? t('pnlWatch') : t('pnlBad');
    const now = new Date();
    const hh = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
    const tone = { ok: 'good', warn: 'warn', crit: 'bad' };
    const tag = (c) => ui().badge(tone[c], sevLabel(c));
    return ui().card(t('pnlEyebrow'), side(t('pnlUpdated', hh)), ledger(
      line(esc(t('pnlRevenue')), mad(rev), '100 %', '') +
      line(`− ${esc(t('pnlFood'))}`, mad(foodCost), fmtPct(fcPct), tag(fcSevCls), 'sub') +
      line(`− ${esc(t('pnlLabor'))}`, mad(laborCost), fmtPct(lcPct), tag(lcSevCls), 'sub') +
      line(`= ${esc(t('pnlMargin'))}`, mad(margin), fmtPct(marginPct), '', 'tot')) + hint(t('pnlKeep', fmtInt(margin))));
  }

  /* ═══════════════════════════════════════════════════════════════════════
   * Section 2 · Budget vs actual
   * ═══════════════════════════════════════════════════════════════════════ */
  function budgetHtml() {
    const v = currentVenueId();
    const target = MONTHLY_TARGET[v] || 800000;
    const mtd = MTD_REVENUE[v] || 500000;
    const todaysRev = todayRevenue(v);
    const dayOfMonth = DEMO_DAY_OF_MONTH;
    const daysLeft = Math.max(1, WORKING_DAYS - Math.floor(dayOfMonth * (WORKING_DAYS / 30)));
    const left = Math.max(0, target - mtd);
    const dailyPace = mtd / dayOfMonth;
    const forecast = dailyPace * 30;
    const variance = forecast - target;
    const pctReached = Math.min(100, (mtd / target) * 100);
    const verdict = variance >= 0 ? ['', 'check_circle', t('budgetWillBeat', fmtInt(variance))]
      : Math.abs(variance) < target * 0.02 ? ['', 'target', t('budgetOnTrack')]
        : ['warn', 'warning', t('budgetWillMiss', fmtInt(Math.abs(variance)))];
    return ui().card(t('budgetTitle'), '', ledger(
      line(esc(t('budgetTarget')), mad(target)) +
      line(`${esc(t('budgetMtd'))}<span class="st-bar"><i style="width:${pctReached}%"></i></span>`, mad(mtd), `${pctReached.toFixed(0)} %`)) +
      hint(`${t('budgetLeft', daysLeft, fmtInt(left), fmtInt(left / Math.max(1, daysLeft)))}.`) + hint(`${t('budgetForecast', fmtInt(forecast))}.`) +
      `<p class="st-calm fin-verdict ${verdict[0]}">${ui().ic(verdict[1])}<span>${verdict[2]}</span></p>`);
  }

  /* ═══════════════════════════════════════════════════════════════════════
   * Section 3 · Break-even calculator
   * ═══════════════════════════════════════════════════════════════════════ */

  /* ═══════════════════════════════════════════════════════════════════════
   * Section 4 · Profitability per service
   * ═══════════════════════════════════════════════════════════════════════ */
  function serviceHtml() {
    const v = currentVenueId();
    const mtd = MTD_REVENUE[v] || 500000;
    const segs = (SERVICE_SPLIT[v] || SERVICE_SPLIT.cafeAtlas).map((s) => {
      const rev = mtd * s.revPct / 100;
      const cost = rev * (s.foodPct + s.laborPct) / 100;
      const margin = rev - cost;
      const marginPct = rev > 0 ? (margin / rev) * 100 : 0;
      const sev = marginPct >= 45 ? 'ok' : marginPct >= 38 ? 'warn' : 'crit';
      return { ...s, rev, margin, marginPct, sev };
    });
    /* Sort by margin to find best / worst for the AI prose. */
    const sorted = [...segs].sort((a, b) => b.marginPct - a.marginPct);
    const best = sorted[0];
    const worst = sorted[sorted.length - 1];
    const gap = fmtPct(best.marginPct - worst.marginPct).replace(/\s*%/, '');

    const rows = segs.map((s) => `<tr><td><b>${esc(t(s.eyebrow))}</b><span class="st-bar"><i class="${{ ok: '', warn: 'warn', crit: 'bad' }[s.sev]}" style="width:${Math.min(100, s.marginPct * 2)}%"></i></span></td>
      <td class="n" data-l="${esc(t('serviceRevCol'))}">${mad(s.rev)}</td><td class="n k">${fmtPct(s.marginPct)}</td></tr>`).join('');
    return ui().card(t('serviceTitle'), side(t('serviceSub')), `<table class="st-table kpg-rows">
      <thead><tr><th>${esc(t('serviceCol'))}</th><th class="n">${esc(t('serviceRevCol'))}</th><th class="n">${esc(t('serviceMarginCol'))}</th></tr></thead>
      <tbody>${rows}</tbody></table>${hint(t('serviceAi', t(best.eyebrow), t(worst.eyebrow), gap))}`);
  }

  /* ═══════════════════════════════════════════════════════════════════════
   * Section 5 · Pricing recommendations
   * ═══════════════════════════════════════════════════════════════════════ */
  function priceHtml() {
    const v = currentVenueId();
    /* When KiwiRecipes is available, mine the engine for 3 real items:
     *   – worst variance (cost-pressure → raise price)
     *   – best variance + low units (low velocity → test promo)
     *   – best margin item (beverage typically → raise small) */
    const cards = [];
    const list = window.KiwiRecipes?.listRecipes?.(v) || [];
    const enriched = list
      .filter((r) => r.recipe && r.recipe.status === 'complete')
      .map((r) => {
        const va = window.KiwiRecipes.varianceByRecipe(r.menuItem.id);
        const variancePts = va && va.theoreticalFoodCostPct > 0
          ? ((va.actualFoodCostPct - va.theoreticalFoodCostPct) / va.theoreticalFoodCostPct) * 100
          : 0;
        const price = r.menuItem.price || 0;
        const marginPct = price > 0 ? ((price - (r.menuItem.cost || price * 0.3)) / price) * 100 : 0;
        return { it: r.menuItem, va, variancePts, marginPct };
      });

    /* Card A — biggest cost overrun: suggest +5 MAD price increase. */
    const overrun = enriched.filter((r) => r.variancePts > 10).sort((a, b) => b.variancePts - a.variancePts)[0];
    if (overrun) {
      const newPrice = Math.round(overrun.it.price * 1.06 / 5) * 5;
      const margenRecovery = Math.min(8, Math.round(overrun.variancePts * 0.4));
      cards.push({
        symbol: 'trending_up',
        title: `${overrun.it.name} · ${fmtInt(overrun.it.price)} → ${fmtInt(newPrice)} MAD`,
        body: t('priceAbody', overrun.variancePts.toFixed(0), overrun.marginPct.toFixed(0)),
        action: t('priceAaction', newPrice - overrun.it.price, (overrun.marginPct + margenRecovery).toFixed(0), fmtInt((newPrice - overrun.it.price) * (overrun.it.unitsThisMonth || 200))),
      });
    }

    /* Card B — best margin item with high volume: raise small (drinks). */
    const drinkCats = new Set(['boissons', 'boisson', 'bar', 'drinks']);
    const highMargin = enriched
      .filter((r) => drinkCats.has((r.it.category || '').toLowerCase()))
      .sort((a, b) => b.marginPct - a.marginPct)[0];
    if (highMargin) {
      const newP = highMargin.it.price + (highMargin.it.price >= 30 ? 5 : 3);
      cards.push({
        symbol: 'trending_up',
        title: `${highMargin.it.name} · ${fmtInt(highMargin.it.price)} → ${fmtInt(newP)} MAD`,
        body: t('priceBbody', highMargin.marginPct.toFixed(0)),
        action: t('priceBaction', newP - highMargin.it.price, Math.round((newP - highMargin.it.price) / highMargin.it.price * 100), fmtInt(highMargin.it.unitsThisMonth || 800), fmtInt((newP - highMargin.it.price) * (highMargin.it.unitsThisMonth || 800))),
      });
    }

    /* Card C — under-performing item: test promo. */
    const underperf = enriched
      .filter((r) => (r.it.unitsThisMonth || 0) < 80 && r.marginPct > 35)
      .sort((a, b) => (a.it.unitsThisMonth || 0) - (b.it.unitsThisMonth || 0))[0];
    if (underperf) {
      const newP = Math.round(underperf.it.price * 0.9 / 5) * 5;
      cards.push({
        symbol: 'trending_down',
        title: `${underperf.it.name} · ${fmtInt(underperf.it.price)} → ${fmtInt(newP)} MAD${t('priceCpromo')}`,
        body: t('priceCbody', underperf.it.unitsThisMonth || 0, underperf.marginPct.toFixed(0)),
        action: t('priceCaction', fmtInt(newP), fmtInt(underperf.it.price * (underperf.it.unitsThisMonth || 50)), fmtInt(newP * (underperf.it.unitsThisMonth || 50) * 1.4)),
      });
    }

    /* Fallback when no recipes are wired — show a "complete your recipes" prompt. */
    if (!cards.length) {
      cards.push({
        symbol: 'lightbulb',
        title: t('priceFbTitle'),
        body: t('priceFbBody'),
        action: t('priceFbAction'),
      });
    }

    return ui().card(t('priceTitle'), side(t('priceKicker')), cards.map((c) => `<div class="st-line fin-price">
        ${ui().ic(c.symbol)}<div><b>${esc(c.title)}</b><small>${c.body}</small><p>${c.action}</p></div></div>`).join('') + hint(esc(t('priceFoot'))));
  }

  /* ═══════════════════════════════════════════════════════════════════════
   * Section 6 · TVA — RETIRÉE
   *
   * Il y avait ici une déclaration de TVA marocaine complète : bases et taux
   * ventilés (10 / 20 / 14 / 0 %), un montant « à payer », une date limite de
   * dépôt, un historique de douze mois de déclarations, et l'adresse e-mail
   * d'un cabinet comptable nommé — la MÊME pour les trois établissements.
   * Les trois boutons (PDF, Excel, « envoyer à mon comptable ») n'envoyaient
   * rien : ils affichaient « téléchargement simulé ».
   *
   * Tout était inventé. Sur cette page, c'est le seul élément qui n'était pas
   * seulement faux mais RISQUÉ : une pièce fiscale fabriquée, avec un montant
   * et une échéance, qu'un commerçant pouvait croire et transmettre.
   *
   * Une vraie TVA se calculera un jour depuis les ventes réelles et le taux
   * que le patron a lui-même activé sur sa fiche reçu (KiwiReceipt.config().vat,
   * `mode:'none'` par défaut parce que beaucoup de petits commerces marocains
   * ne la facturent pas). Ce sera un chantier à part, pas un panneau.
   * ═══════════════════════════════════════════════════════════════════════ */

  /* ═══════════════════════════════════════════════════════════════════════
   * Top-level page render
   * ═══════════════════════════════════════════════════════════════════════ */
  // Every figure in this page is Café Atlas demo data (P&L, fixed costs, service
  // split, VAT history, the accountant email). A REAL session — hosted, a signed-in
  // merchant, an operator-scoped client, or a custom venue — must see none of it.
  function finShowReal(v) {
    try {
      if (window.KiwiEnv && window.KiwiEnv.isReal && window.KiwiEnv.isReal()) return true;
      if (window.KiwiVenue && window.KiwiVenue.isCustom && window.KiwiVenue.isCustom(v)) return true;
    } catch (_) {}
    return false;
  }
  /* LA PAGE D'UN VRAI COMMERÇANT.
   *
   * Elle était un écran d'attente : « Chiffrez votre carte, et vos marges se
   * calculent · 1 produit sur 1 reste à chiffrer ». Le compte ne regardait que
   * les coûts saisis à la main (`costs.items`) ; une carte entièrement chiffrée
   * par fiches techniques restait donc « à chiffrer », pendant que la tuile
   * Marge de l'accueil, elle, affichait la vraie marge. Et même chiffrée, la
   * page n'affichait jamais rien : elle renvoyait vers l'accueil.
   *
   * Elle lit maintenant le même moteur que l'accueil (KiwiCost.coverage, les
   * mêmes bornes de journée que KiwiDateRange) et dit, pour la période :
   * ce qui a été vendu, sur quelle part la marge est connue, le coût matière,
   * la marge brute, ce qu'il reste à chiffrer en priorité, et la marge de
   * chaque produit. Aucun loyer, aucun salaire, aucun objectif : Kiwi ne les
   * connaît pas, et la page ne les invente pas. */
  const REAL = {
    fr: {
      title: 'Marges',
      sub: (v, p, n) => `${v} · ${p} · ${n} produit${n > 1 ? 's' : ''} à la carte`,
      periods: { aujourdhui: 'Aujourd’hui', septJours: '7 jours', trenteJours: '30 jours' },
      periodAria: 'Période',
      pnl: 'Résultat matière',
      sales: 'Ventes de la période',
      costed: (p) => `dont chiffrées · ${p}`,
      net: 'Ventes chiffrées, hors TVA',
      cost: 'Coût matière',
      margin: 'Marge brute',
      noSales: 'Aucune vente sur la période.',
      partial: (p) => `Marge calculée sur ${p} de vos ventes. Le reste attend un coût.`,
      noDetail: (p) => `${p} des ventes n’ont pas de détail article (montant libre, lien de paiement) : elles comptent dans les ventes, jamais dans la marge.`,
      full: 'Marge calculée sur toutes vos ventes de la période.',
      excl: 'Avant loyer, salaires et charges : renseignez-les pour voir votre vrai résultat.',
      exclBtn: 'Renseigner mes charges dans Dépenses',
      chargesWhere: 'Voir dans Dépenses',
      pnlNet: 'Résultat de la période',
      marginAll: 'Marge brute, toutes ventes',
      estimated: 'estimée',
      estimatedNet: 'estimé',
      commissions: 'Commissions',
      staff: 'Personnel',
      staffNoSocial: 'Personnel, hors charges sociales', otherExp: 'Autres dépenses',
      fixed: (n) => `Charges fixes · ${n} jour${n > 1 ? 's' : ''}`,
      netRes: 'Résultat net',
      netEst: (p) => `Marge des ventes sans coût estimée au taux mesuré sur les ventes chiffrées (${p} des ventes).`,
      noData: 'Aucune donnée : aucun produit vendu n’a de coût. Saisissez le coût de vos plats ou produits pour voir votre résultat net.',
      netTooFew: (p) => `Résultat net non calculé : seules ${p} des ventes ont un coût. Il en faut au moins la moitié pour ne pas inventer la marge.`,
      noStaff: 'Aucun salaire dans Équipe : le personnel n’est pas compté.',
      chargesBasis: 'Charges fixes réparties jour par jour, salaires lus dans Équipe, autres dépenses et retraits de caisse. Un coût prévu puis payé compte une fois.',
      bridge: { estimated: 'Marge estimée sur le reste des ventes', fees: 'Frais de livraison encaissés', refunds: 'Remboursements, marge rendue', offered: 'Offerts, coût matière', packaging: 'Emballages' },
      todayProrata: (p) => `Journée en cours : loyer, charges fixes et personnel comptés pour la part écoulée de la journée de caisse (${p}, de 05:00 à 05:00).`,
      offeredNote: (a) => `${a} de coût matière offert sur la période, déduit du résultat dès que vos charges sont renseignées.`,
      refundsNote: (a) => `${a} de remboursements sur la période : ils réduisent vos ventes. La marge par plat, elle, compte tous les plats vendus, rendus compris.`,
      discountsNote: (a) => `${a} de remises au ticket, réparties au prorata sur les lignes de leur ticket.`,
      todayCost: 'Coûts actuels appliqués aux ventes passées : un changement de prix d’achat modifiera ces marges.',
      dups: (n, a) => `${n} règlement(s) reçu(s) en double, exclu(s) (${a}).`,
      missingT: 'À chiffrer en priorité',
      missingS: 'Classés par chiffre d’affaires sur la période',
      missingRow: (u, r) => `${u} vendu${u > 1 ? 's' : ''} · ${r}`,
      missingNone: 'Tout ce qui s’est vendu sur la période a un coût.',
      productsT: 'Marge par produit',
      productsS: (n) => `${n} produit${n > 1 ? 's' : ''} à la carte`,
      cols: ['Produit', 'Prix', 'Coût', 'Marge', 'Marge %', 'Vendus'],
      src: { recipe: 'fiche technique', flat: 'saisi', variant: 'catalogue', frozen: 'gelé à la vente' },
      toCost: 'à chiffrer',
      cta: 'Ouvrir ma carte',
      none: 'Créez d’abord votre carte : c’est elle qui porte vos produits.',
      emptyH: 'Vos marges commencent avec votre carte',
    },
    en: {
      title: 'Margins',
      sub: (v, p, n) => `${v} · ${p} · ${n} product${n > 1 ? 's' : ''} on the menu`,
      periods: { aujourdhui: 'Today', septJours: '7 days', trenteJours: '30 days' },
      periodAria: 'Period',
      pnl: 'Food-cost result',
      sales: 'Sales for the period',
      costed: (p) => `of which costed · ${p}`,
      net: 'Costed sales, excl. VAT',
      cost: 'Cost of goods',
      margin: 'Gross margin',
      noSales: 'No sales in this period.',
      partial: (p) => `Margin computed on ${p} of your sales. The rest is waiting for a cost.`,
      noDetail: (p) => `${p} of sales carry no item detail (free amount, payment link): they count in sales, never in the margin.`,
      full: 'Margin computed on all of this period’s sales.',
      excl: 'Before rent, wages and overheads: enter them to see your real result.',
      exclBtn: 'Enter my costs in Expenses',
      chargesWhere: 'See in Expenses',
      pnlNet: 'Result for the period',
      marginAll: 'Gross margin, all sales',
      estimated: 'estimated',
      estimatedNet: 'estimated',
      commissions: 'Fees',
      staff: 'Staff',
      staffNoSocial: 'Staff, excl. social charges', otherExp: 'Other expenses',
      fixed: (n) => `Fixed costs · ${n} day${n > 1 ? 's' : ''}`,
      netRes: 'Net result',
      netEst: (p) => `Margin on uncosted sales estimated at the rate measured on costed sales (${p} of sales).`,
      noData: 'No data: none of the products sold has a cost. Enter the cost of your dishes or products to see your net result.',
      netTooFew: (p) => `Net result not computed: only ${p} of sales have a cost. At least half is needed so the margin is not invented.`,
      noStaff: 'No salary in Team: staff is not counted.',
      chargesBasis: 'Fixed costs spread day by day, salaries read from Team, other expenses and till withdrawals. A cost planned and then paid counts once.',
      bridge: { estimated: 'Estimated margin on the other sales', fees: 'Delivery fees collected', refunds: 'Refunds, margin given back', offered: 'Offered items, cost of goods', packaging: 'Packaging' },
      todayProrata: (p) => `Current day: rent, fixed costs and staff count for the elapsed share of the business day (${p}, from 05:00 to 05:00).`,
      offeredNote: (a) => `${a} of cost of goods given away over the period, taken off the result once your costs are set.`,
      refundsNote: (a) => `${a} of refunds in the period: they reduce your sales. The margin per dish counts every dish sold, returned ones included.`,
      discountsNote: (a) => `${a} of ticket discounts, spread pro rata over the lines of their ticket.`,
      todayCost: 'Current costs applied to past sales: a change in purchase price will change these margins.',
      dups: (n, a) => `${n} settlement(s) received twice, excluded (${a}).`,
      missingT: 'Cost these first',
      missingS: 'Ranked by revenue over the period',
      missingRow: (u, r) => `${u} sold · ${r}`,
      missingNone: 'Everything sold in this period has a cost.',
      productsT: 'Margin by product',
      productsS: (n) => `${n} product${n === 1 ? '' : 's'} on the menu`,
      cols: ['Product', 'Price', 'Cost', 'Margin', 'Margin %', 'Sold'],
      src: { recipe: 'recipe', flat: 'entered', variant: 'catalogue', frozen: 'frozen at sale' },
      toCost: 'needs a cost',
      cta: 'Open my menu',
      none: 'Start with your menu: that is what carries your products.',
      emptyH: 'Your margins start with your menu',
    },
    ar: {
      title: 'الهوامش',
      sub: (v, p, n) => `${v} · ${p} · ${n} في القائمة`,
      periods: { aujourdhui: 'اليوم', septJours: '7 أيام', trenteJours: '30 يومًا' },
      periodAria: 'الفترة',
      pnl: 'نتيجة المواد',
      sales: 'مبيعات الفترة',
      costed: (p) => `منها محسوبة التكلفة · ${p}`,
      net: 'المبيعات المحسوبة، دون الضريبة',
      cost: 'تكلفة المواد',
      margin: 'الهامش الإجمالي',
      noSales: 'لا توجد مبيعات في هذه الفترة.',
      partial: (p) => `الهامش محسوب على ${p} من مبيعاتك. الباقي ينتظر تكلفة.`,
      noDetail: (p) => `${p} من المبيعات بدون تفاصيل المنتجات (مبلغ حر، رابط دفع): تُحتسب في المبيعات، لا في الهامش.`,
      full: 'الهامش محسوب على كل مبيعات الفترة.',
      excl: 'قبل الإيجار والأجور والمصاريف: أدخلها لترى نتيجتك الحقيقية.',
      exclBtn: 'إدخال مصاريفي في المصاريف',
      chargesWhere: 'عرضها في المصاريف',
      pnlNet: 'نتيجة الفترة',
      marginAll: 'الهامش الإجمالي، كل المبيعات',
      estimated: 'تقديري',
      estimatedNet: 'تقديرية',
      commissions: 'العمولات',
      staff: 'المستخدمون',
      staffNoSocial: 'المستخدمون، دون التحملات الاجتماعية', otherExp: 'مصاريف أخرى',
      fixed: (n) => `المصاريف الثابتة · ${n} يوم`,
      netRes: 'النتيجة الصافية',
      netEst: (p) => `هامش المبيعات بدون تكلفة مقدَّر بالنسبة المقيسة على المبيعات المحسوبة (${p} من المبيعات).`,
      noData: 'لا توجد بيانات: لا منتج مبيع له تكلفة. أدخل تكلفة أطباقك أو منتجاتك لترى نتيجتك الصافية.',
      netTooFew: (p) => `النتيجة الصافية غير محسوبة: ${p} فقط من المبيعات لها تكلفة. يلزم النصف على الأقل حتى لا يُخترع الهامش.`,
      noStaff: 'لا أجور في الفريق: لا تُحتسب كلفة المستخدمين.',
      chargesBasis: 'المصاريف الثابتة موزعة يومًا بيوم، والأجور من الفريق، والمصاريف الأخرى وسحوبات الصندوق. التكلفة المتوقعة التي دُفعت تُحسب مرة واحدة.',
      bridge: { estimated: 'الهامش المقدَّر على باقي المبيعات', fees: 'رسوم التوصيل المحصَّلة', refunds: 'المرجوعات، الهامش المُعاد', offered: 'المُهدى، تكلفة المواد', packaging: 'التغليف' },
      todayProrata: (p) => `اليوم الجاري: الإيجار والمصاريف الثابتة والمستخدمون محسوبة بالجزء المنقضي من يوم الصندوق (${p}، من 05:00 إلى 05:00).`,
      offeredNote: (a) => `${a} من تكلفة المواد المُهداة خلال الفترة، تُخصم من النتيجة بمجرد إدخال مصاريفك.`,
      refundsNote: (a) => `${a} مبالغ مستردة خلال الفترة: تُنقص مبيعاتك. أما الهامش حسب الطبق فيحتسب كل الأطباق المبيعة، بما فيها المُرجَعة.`,
      discountsNote: (a) => `${a} تخفيضات على التذكرة، موزعة بالتناسب على سطور تذكرتها.`,
      todayCost: 'التكاليف الحالية مطبقة على المبيعات السابقة: أي تغيير في سعر الشراء سيغيّر هذه الهوامش.',
      dups: (n, a) => `${n} عملية دفع وصلت مرتين، مستبعدة (${a}).`,
      missingT: 'احسب تكلفتها أولًا',
      missingS: 'مرتبة حسب رقم المعاملات في الفترة',
      missingRow: (u, r) => `${u} مبيع · ${r}`,
      missingNone: 'كل ما بيع في هذه الفترة له تكلفة.',
      productsT: 'الهامش لكل منتج',
      productsS: (n) => `${n} منتج في القائمة`,
      cols: ['المنتج', 'السعر', 'التكلفة', 'الهامش', 'الهامش %', 'المبيعات'],
      src: { recipe: 'بطاقة تقنية', flat: 'مُدخلة', variant: 'الكتالوج', frozen: 'مثبتة عند البيع' },
      toCost: 'بدون تكلفة',
      cta: 'افتح القائمة',
      none: 'ابدأ بقائمتك: هي التي تحمل منتجاتك.',
      emptyH: 'هوامشك تبدأ بقائمتك',
    },
  };
  const rt = () => REAL[lang()] || REAL.fr;
  const FIN_PERIODS = ['aujourdhui', 'septJours', 'trenteJours'];
  let finPeriod = 'septJours';
  /* Les bornes de l'accueil : une journée de caisse commence à 5 h, pas à
     minuit, et les deux pages doivent tomber sur les mêmes ventes. */
  function finBounds(p) {
    try {
      const b = window.KiwiDateRange && window.KiwiDateRange.bounds && window.KiwiDateRange.bounds(p);
      /* Une période en cours est ouverte à Infinity : ce n'est pas une
         panne, c'est « jusqu'à maintenant ». La refuser repliait Marges sur
         7 × 24 h glissantes et lui faisait compter des ventes d'avant la
         journée de caisse. */
      if (Array.isArray(b) && b.length === 2 && isFinite(b[0]) && (isFinite(b[1]) || b[1] === Infinity)) return [b[0], b[1] === Infinity ? Date.now() + 1 : b[1]];
    } catch (_) {}
    const to = Date.now();
    return [to - (p === 'trenteJours' ? 30 : p === 'septJours' ? 7 : 1) * 864e5, to];
  }
  /* Deux décimales quand il y en a, aucune pour un montant rond : 1,80 MAD
     de coût ne s'arrondit pas à 2. */
  const cash = (n) => {
    const v = Math.round((+n || 0) * 100) / 100;
    const d = Number.isInteger(v) ? 0 : 2;
    try { return `${new Intl.NumberFormat(lang() === 'en' ? 'en-GB' : 'fr-FR', { minimumFractionDigits: d, maximumFractionDigits: d }).format(v)} MAD`; }
    catch (_) { return `${v.toFixed(d)} MAD`; }
  };
  const pct = (n) => (n == null ? '·' : fmtPct(n));
  function finMenuItems() {
    try {
      const M = window.KiwiMenuStore;
      const items = (M && typeof M.items === 'function' && M.items()) || [];
      return items.filter((it) => it && it.id && !it.archived && !it.formulaOnly);
    } catch (_) { return []; }
  }
  /* Les remboursements de l'établissement (KiwiRefunds), lus par KiwiDateRange comme ceux des tuiles. */
  const refundList = () => { try { return (window.KiwiDateRange && window.KiwiDateRange.refunds && window.KiwiDateRange.refunds()) || []; } catch (_) { return []; } };
  function finSales(v) {
    try { return (window.KiwiSales && window.KiwiSales.list && window.KiwiSales.list(v)) || []; } catch (_) { return []; }
  }
  /* Unités vendues par produit sur la période : par identifiant, et par nom
     seulement pour une ligne qui n'en porte pas. */
  /* Les quantités vendues, lues dans le registre (KiwiCost.ledger) : une
     vente annulée ou un règlement reçu deux fois n'y comptent pas. */
  function finUnits(L) {
    const byId = new Map(); const byName = new Map();
    const norm = (x) => String(x == null ? '' : x).trim().toLowerCase();
    ((L && L.lines) || []).forEach((x) => {
      const q = +x.qty || 0;
      if (!q) return;
      if (x.itemId) byId.set(String(x.itemId), (byId.get(String(x.itemId)) || 0) + q);
      else { const k = norm((x.line && x.line.baseName) || x.name); byName.set(k, (byName.get(k) || 0) + q); }
    });
    return (it) => (byId.get(String(it.id)) || 0) + (byName.get(norm(it.name)) || 0);
  }
  function finEmpty() {
    const c = rt();
    return ui().empty('menu_book', c.emptyH, c.none, `<button class="kb atlas" type="button" data-action="nav-menu">${esc(c.cta)}</button>`);
  }
  function finReal(v) {
    const parts = finRealParts(v);
    const c = rt();
    if (parts.empty) return pageHead(c.title, venueName(v)) + `<div data-zone="content">${parts.empty}</div>`;
    return `${pageHead(c.title, parts.facts)}${parts.seg}<div data-zone="content">${parts.body}<div data-costvar-slot></div></div>`;
  }
  /* Le contenu de la page réelle, sans son en-tête : « Analyse du menu » le
     range sous son onglet « Vue d'ensemble », les autres métiers gardent la
     page « Marges » telle quelle. */
  function finRealParts(v) {
    const c = rt();
    const items = finMenuItems();
    if (!items.length) return { empty: finEmpty() };
    const C = window.KiwiCost;
    const [from, to] = finBounds(finPeriod);
    const sales = finSales(v);
    let cov = null;
    /* Restaurant : le registre d'« Analyse du menu » (KiwiCost.ledger avec le
       coût des fiches techniques), le même que lit la Performance des plats.
       Les deux onglets ne peuvent plus afficher deux marges différentes. */
    const A = menuAnalysis();
    let L = null;
    try {
      L = A && A.ledger ? A.ledger({ from, to }) : (C && C.ledger ? C.ledger(sales, { from, to, refunds: refundList() }) : null);
      cov = L && C.summarize ? C.summarize(L) : null;
    } catch (_) { L = null; cov = null; }
    const units = finUnits(L);
    const vat = !!(cov && cov.basis && cov.basis.mode === 'rate' && cov.basis.included);
    /* Le vrai résultat : la marge, moins les commissions, le personnel
       d'Équipe et les charges fixes de la période (assets/charges.js). */
    const K = window.KiwiCharges;
    let net = null;
    try { net = K && K.result ? K.result({ range: finPeriod, cov, ledger: L }) : null; } catch (_) { net = null; }
    const showNet = !!(net && (net.configured || net.staff));
    const netRows = () => {
      if (!showNet) return '';
const row = (kind, label, v, p, attrs) => line(label, esc(v), p, null, kind, attrs);
      const out = [];
      /* De la marge des ventes chiffrées à celle de toutes les ventes : chaque
         part de KiwiChargesEngine.result (parts), arrondie au centime, pour que
         les lignes affichées s'additionnent au résultat net. */
      const P = net.parts, B = c.bridge;
      const bridged = P ? [['estimated', P.estimated, '+'], ['fees', P.fees, '+'], ['refunds', -P.refunds, '−'], ['offered', -P.offered, '−']].filter((x) => Math.abs(x[1]) >= 0.005) : [];
      bridged.forEach(([k, v, sign]) => out.push(row('sub', `${sign} ${esc(B[k])}`, cash(v), '')));
      if (net.margin != null && (bridged.length || net.estimated)) out.push(row('sub', `= ${esc(c.marginAll)}${net.estimated ? ` <small>· ${esc(c.estimated)}</small>` : ''}`, cash(net.margin), '', `data-margin-all="${net.margin}"`));
      if (net.packaging && net.packaging.total > 0) out.push(row('sub', `− ${esc(B.packaging)}`, cash(net.packaging.total), ''));
      if (net.commissions.total > 0) out.push(row('sub', `− ${esc(c.commissions)}`, cash(net.commissions.total), '')); Object.keys(net.commissions.byKey || {}).filter((k) => k.indexOf('ch:') === 0 && net.commissions.byKey[k] > 0).forEach((k) => out.push(row('sub', `<small>· ${esc(K.channelLabel ? K.channelLabel(k.slice(3)) : k.slice(3))}</small>`, cash(net.commissions.byKey[k]), '')));   /* chaque plateforme : sa commission et ses frais par commande */
      if (net.staff) out.push(row('sub', `− ${esc(net.staff.socialSet ? c.staff : c.staffNoSocial)}`, cash(net.staff.total), ''));
      if (net.fixed.total > 0) out.push(row('sub', `− ${esc(c.fixed(K.daysFor(finPeriod).length))}`, cash(net.fixed.total), ''));
      if (net.extras && net.extras.total > 0) out.push(row('sub', `− ${esc(c.otherExp)}`, cash(net.extras.total), ''));
      const netPct = net.net != null && net.salesHT > 0 ? (net.net / net.salesHT) * 100 : null;
      out.push(row('tot', `= ${esc(c.netRes)}${net.estimated ? ` <small>· ${esc(c.estimatedNet)}</small>` : ''}`,
        net.net == null ? '·' : cash(net.net), net.net == null ? '' : pct(netPct), net.net == null ? '' : `data-net="${net.net}"`));
      return out.join('');
    };
    const expenses = (why, label) => `<div class="st-line fin-more"><p class="st-foot">${esc(why)}</p><button class="kb sm" type="button" data-action="nav-expenses">${esc(label)}</button></div>`;
    const netNotes = () => {
      if (!showNet) return [expenses(c.excl, c.exclBtn)];
      const n = [];
      if (net.tooFew) n.push(net.costedPct >= 0.5 ? c.netTooFew(pct(net.costedPct)) : c.noData);
      else if (net.estimated) n.push(c.netEst(pct(net.costedPct)));
      if (net.perDay && K.perDayText) { const p = K.perDayText(net.perDay); if (p) n.push(p); }
      if (net.todayShare != null) n.push(c.todayProrata(pct(net.todayShare * 100)));
      if (!net.staff) n.push(c.noStaff);
      return n.map((x) => hint(esc(x))).concat(expenses(c.chargesBasis, c.chargesWhere));
    };

    const seg = `<div data-zone="toolbar"><div data-kpg-lens role="group" aria-label="${esc(c.periodAria)}">` +
      FIN_PERIODS.map((p) => `<button type="button" data-kpg-item data-fin-period="${p}" class="${p === finPeriod ? 'on' : ''}" aria-pressed="${p === finPeriod}">${esc(c.periods[p])}</button>`).join('') +
      `</div></div>`;

    let pnl;
    if (!cov || !(cov.revenue > 0)) {
      /* Un jour sans vente n'est pas un jour sans charges : le loyer court. */
      pnl = ui().card(showNet ? c.pnlNet : c.pnl, side(c.periods[finPeriod]), `<p class="st-hint">${esc(c.noSales)}</p>` + (showNet ? ledger(netRows()) + netNotes().join('') : ''));
    } else {
      const costPct = cov.netCosted > 0 ? (cov.cost / cov.netCosted) * 100 : null;
      const notes = [];
      if (cov.pctCosted != null && cov.pctCosted < 100) notes.push(c.partial(pct(cov.pctCosted)));
      else if (cov.revenueCosted > 0) notes.push(c.full);
      if (cov.pctDetailed != null && cov.pctDetailed < 100) notes.push(c.noDetail(pct(100 - cov.pctDetailed)));
      if (cov.discounts >= 0.01) notes.push(c.discountsNote(cash(cov.discounts)));
      if (cov.refunds >= 0.01) notes.push(c.refundsNote(cash(cov.refunds)));
      if (cov.dupN) notes.push(c.dups(cov.dupN, cash(cov.dupAmt)));
      if (cov.todayCostQty > 0) notes.push(c.todayCost);
      if (!showNet && cov.offeredCost >= 0.01) notes.push(c.offeredNote(cash(cov.offeredCost)));
      const known = cov.revenueCosted > 0;
      const row = (label, value, share, kind) => line(label, esc(value), share, null, kind);
      pnl = ui().card(showNet ? c.pnlNet : c.pnl, side(c.periods[finPeriod]), ledger(
        row(esc(c.sales), cash(cov.revenue)) + row(esc(c.costed(pct(cov.pctCosted))), cash(cov.revenueCosted), '', 'sub') +
        (vat ? row(esc(c.net), cash(cov.netCosted), '100 %', 'sub') : '') +
        row(`− ${esc(c.cost)}`, known ? cash(cov.cost) : '·', pct(costPct), 'sub') +
        row(`= ${esc(c.margin)}`, known ? cash(cov.profit) : '·', pct(cov.marginPct), showNet ? 'mid' : 'tot') + netRows()) +
        notes.map((n) => hint(esc(n))).join('') + netNotes().join(''));
    }

    const miss = (cov && cov.missing) || [];
    const missing = ui().card(c.missingT, miss.length ? `<button class="kb sm" type="button" data-action="nav-menu">${esc(c.cta)}</button>` : '', miss.length
      ? `<p class="st-hint">${esc(c.missingS)}</p>` + miss.slice(0, 6).map((m) => `<div class="st-line"><div><b>${esc(m.name || '·')}</b><small>${esc(c.missingRow(m.units, cash(m.revenue)))}</small></div></div>`).join('')
      : `<p class="st-calm">${ui().ic('check_circle')}<span>${esc(cov && cov.revenue > 0 ? c.missingNone : c.noSales)}</span></p>`);

    const rows = items.map((it) => {
      let hit = null;
      try { hit = A && A.costOf ? A.costOf(it) : (C && C.of ? C.of({ kind: 'menu', id: it.id, name: it.name }) : null); } catch (_) { hit = null; }
      const costMad = hit && hit.mad != null && hit.mad > 0 ? hit.mad : null;
      let m = null;
      try { m = C && C.marginOf ? C.marginOf(it.price, costMad) : null; } catch (_) { m = null; }
      return { it, costMad, src: hit && hit.src, m, sold: units(it) };
    }).sort((a, b) => (b.sold * (+b.it.price || 0)) - (a.sold * (+a.it.price || 0)) || String(a.it.name).localeCompare(String(b.it.name), 'fr'));
    const products = ui().card(c.productsT, side(c.productsS(items.length)), `<table class="st-table kpg-rows fin-products">
        <thead><tr>${c.cols.map((h, k) => `<th${k ? ' class="n"' : ''}>${esc(h)}</th>`).join('')}</tr></thead>
        <tbody>${rows.map((r) => `<tr>
          <td><b>${esc(r.it.name)}</b></td>
          <td class="n" data-l="${esc(c.cols[1])}">${+r.it.price > 0 ? esc(cash(r.it.price)) : '·'}</td>
          <td class="n" data-l="${esc(c.cols[2])}">${r.costMad != null ? `${esc(cash(r.costMad))}${c.src[r.src] ? `<small>${esc(c.src[r.src])}</small>` : ''}` : ui().badge('warn', c.toCost)}</td>
          <td class="n" data-l="${esc(c.cols[3])}">${r.m ? esc(cash(r.m.profit)) : '·'}</td>
          <td class="n k">${r.m ? pct(r.m.pct) : '·'}</td>
          <td class="n" data-l="${esc(c.cols[5])}">${r.sold}</td>
        </tr>`).join('')}</tbody></table>`);

    /* Les charges fixes et le seuil de rentabilité vivent dans Dépenses
       (charges.js › panel) ; ici, le résultat du menu et ce qu'il reste à chiffrer. */
    const body = `<div class="st-pair">${pnl}${missing}</div>${products}`;
    return { seg, body, facts: c.sub(venueName(v), c.periods[finPeriod], items.length) };
  }
  document.addEventListener('click', (e) => {
    const b = e.target && e.target.closest && e.target.closest('[data-fin-period]');
    if (!b || !pageActive) return;
    const p = b.getAttribute('data-fin-period');
    if (FIN_PERIODS.indexOf(p) < 0 || p === finPeriod) return;
    finPeriod = p;
    render();
  });
  /* Une vente, une fiche, un prix : la page ouverte suit. */
  let finLiveBound = false;
  function finBindLive() {
    if (finLiveBound) return;
    finLiveBound = true;
    /* « Coût simple » ne lit ni les ventes ni les heures, et redessiner sous
       les doigts du patron lui ferait perdre le champ qu'il remplit. */
    const again = () => { if (pageActive) { try { render(); } catch (_) {} } };
    try { window.KiwiSales && window.KiwiSales.subscribe && window.KiwiSales.subscribe(again); } catch (_) {}
    try { window.KiwiCost && window.KiwiCost.subscribe && window.KiwiCost.subscribe(again); } catch (_) {}
    try { window.KiwiCharges && window.KiwiCharges.subscribe && window.KiwiCharges.subscribe(again); } catch (_) {}
    try { window.KiwiMenuStore && window.KiwiMenuStore.subscribe && window.KiwiMenuStore.subscribe(again); } catch (_) {}
    /* Les onglets Performance et Heures lisent aussi les recettes et les services. */
    try { window.KiwiRestaurantRecipes && window.KiwiRestaurantRecipes.subscribe && window.KiwiRestaurantRecipes.subscribe(again); } catch (_) {}
    try { window.KiwiHours && window.KiwiHours.subscribe && window.KiwiHours.subscribe(again); } catch (_) {}
    try { window.addEventListener('kiwi:langchange', again); } catch (_) {}
    try { window.addEventListener('kiwi:simple-food-cost', again); } catch (_) {}
  }

  /* ═══════════════════ ANALYSE DU MENU (restaurant) ═══════════════════
   * Chez un restaurant, cette page devient « Analyse du menu » : la vue
   * d'ensemble des marges, puis la Performance des articles et les Heures de
   * pointe, déplacées depuis Menu & modificateurs (qui ne garde que la
   * configuration de la carte). Les deux onglets déplacés sont rendus par
   * restaurant-menu-workspace.js lui-même (`.analysis`) : mêmes données, même
   * fenêtre de 30 journées commerciales, même comportement. « Ventes » (par
   * catégorie et par article, six périodes) lit le même registre
   * (KiwiCost.ledger) ; un fichier d'atelier plus ancien sans `.sales` retombe
   * sur la vue d'ensemble. Les autres métiers gardent la page « Marges » sans
   * onglets. */
  const ANALYSIS = {
    fr: { title: 'Analyse du menu', aria: 'Sections de l’analyse',
      tabs: { overview: 'Vue d’ensemble', sales: 'Ventes', performance: 'Performance', hours: 'Heures de pointe' } },
    en: { title: 'Menu analysis', aria: 'Analysis sections',
      tabs: { overview: 'Overview', sales: 'Sales', performance: 'Performance', hours: 'Peak hours' } },
    ar: { title: 'تحليل القائمة', aria: 'أقسام التحليل',
      tabs: { overview: 'نظرة عامة', sales: 'المبيعات', performance: 'الأداء', hours: 'ساعات الذروة' } },
  };
  const at = () => ANALYSIS[lang()] || ANALYSIS.fr;
  const FIN_TABS = ['overview', 'sales', 'performance', 'hours'];
  let finTab = 'overview';
  try { const saved = localStorage.getItem('kiwiMenuAnalysisTab'); if (FIN_TABS.indexOf(saved) >= 0) finTab = saved; } catch (_) {}
  function menuAnalysis() {
    try {
      const W = window.KiwiRestaurantMenuWorkspace;
      return W && W.analysis && W.isRestaurant && W.isRestaurant() ? W.analysis : null;
    } catch (_) { return null; }
  }
  const demoBody = () => `<div class="st-pair">${pnlHtml()}${budgetHtml()}</div>${serviceHtml()}${priceHtml()}${hint(esc(t('noteUpdatePolicy')))}`;
  function analysisPage(v, A) {
    const a = at();
    const tabs = `<div class="kpg-tabs" data-zone="tabs" data-kpg-lens role="tablist" aria-label="${esc(a.aria)}">` +
      FIN_TABS.map((k) => `<button type="button" role="tab" data-kpg-item data-fin-tab="${k}" class="${k === finTab ? 'on' : ''}" aria-selected="${k === finTab}">${esc(a.tabs[k])}</button>`).join('') +
      `</div>`;
    /* La démo a les tickets de son accueil : la page s'y calcule comme chez un vrai commerce. L'écart avec les comptages, lui, demande des comptages. */
    const lent = !!(A.sampled && A.sampled());
    let facts = t('pageSub', venueName(v), fmtMad(todayRevenue(v)));
    let zones = '';
    let body = '';
    /* Le coût réel (assets/pages-pro/cost-variance.js) vit sur l'écran du
       coût, jamais dans Ventes, qui ne parle que d'argent encaissé : au bas de la
       vue d'ensemble. */
    const varianceSlot = '<div data-costvar-slot></div>';
    const moved = { sales: A.sales, performance: A.performance, hours: A.hours }[finTab];
    if (moved) {
      /* Ces panneaux rendent leurs propres zones (filtres, chiffres, cartes) ; l'en-tête, lui, dit la période lue. */
      zones = moved();
      const range = A.range ? A.range(finTab) : '';
      facts = venueName(v) + (range ? ` · ${range}` : '');
    }
    else if (finShowReal(v) || lent) {
      const parts = finRealParts(v);
      if (parts.empty) { body = parts.empty; facts = venueName(v); }
      else { zones = parts.seg; body = parts.body; facts = parts.facts; }
    } else {
      body = demoBody();
    }
    if (finTab === 'overview' && !lent) body += varianceSlot;
    return `<div data-fin-tab-open="${finTab}">${pageHead(a.title, facts)}${tabs}${zones}${body ? `<div data-zone="content">${body}</div>` : ''}</div>`;
  }
  document.addEventListener('click', (e) => {
    const b = e.target && e.target.closest && e.target.closest('[data-fin-tab]');
    if (!b || !pageActive) return;
    openTab(b.getAttribute('data-fin-tab'));
  });
  function openTab(k) {
    if (FIN_TABS.indexOf(k) < 0) return;
    finTab = k;
    try { localStorage.setItem('kiwiMenuAnalysisTab', k); } catch (_) {}
    if (pageActive) render();
  }

  /* Coût théorique et réel (assets/pages-pro/cost-variance.js, chargé au
     premier usage) : /api/cost-variance pour un vrai commerçant, un exemple
     en démonstration. Plus jamais le « réel = théorique × 1,04 ». */
  const mountVariance = (root, v, restaurant, opening) => {
    const slot = root && root.querySelector ? root.querySelector('[data-costvar-slot]') : null;
    if (!slot) return;
    try { const r = window.Kiwi.handlers['costvar-mount'](slot, { real: finShowReal(v), restaurant: !!restaurant, fresh: !!opening }); if (r && r.catch) r.catch(() => {}); } catch (_) {}
  };
  function render(opening) {   // opening : la page vient d'être ouverte, sinon elle se redessine sous les yeux
    const root = document.querySelector('[data-finance-root]');
    if (!root) return;
    const v = currentVenueId();
    const A = menuAnalysis();
    if (A) { finBindLive(); root.innerHTML = analysisPage(v, A); ui().settle(root); mountVariance(root, v, true, opening); return; }
    if (finShowReal(v)) { finBindLive(); root.innerHTML = finReal(v); mountVariance(root, v, false, opening); return; }
    root.innerHTML = `${pageHead(t('pageTitle'), t('pageSub', venueName(v), fmtMad(todayRevenue(v))))}<div data-zone="content">${demoBody()}</div>`;
  }

  /* ═══════════════════════════════════════════════════════════════════════
   * Page show/hide — mirrors Stock pattern
   * ═══════════════════════════════════════════════════════════════════════ */
  function showPage() {
    pageActive = true;
    // Exactly one page shell at a time — see Kiwi.pageShell.
    if (window.Kiwi && Kiwi.pageShell) Kiwi.pageShell('finance');
    else document.body.classList.add('page-finance');
    // « Accueil / Marges » in the screen's language, repainted on a switch.
    window.Kiwi?.breadcrumb?.(() => (menuAnalysis() ? at().title : t('breadcrumb')));
    window.Kiwi?.setActivePage?.('finance');
    document.querySelectorAll('.sidebar nav a').forEach((a) => a.classList.remove('active'));
    document.querySelector('.sidebar nav a[data-nav="finance"]')?.classList.add('active');
    window.scrollTo({ top: 0 });
    render(true);
    /* Re-render on venue change so KPIs swap accordingly. */
    if (!venueUnsub && window.KiwiVenue?.subscribe) {
      venueUnsub = window.KiwiVenue.subscribe(() => { if (pageActive) render(); });
    }
  }
  function showDashboard() {
    if (!document.body.classList.contains('page-finance')) return;
    pageActive = false;
    document.body.classList.remove('page-finance');
    window.Kiwi?.breadcrumb?.();
    if (venueUnsub) { try { venueUnsub(); } catch (_) {} venueUnsub = null; }
    window.Kiwi?.setActivePage?.('accueil');
  }

  /* ═══════════════════════════════════════════════════════════════════════
   * Wire nav-finance handler + back-to-dashboard hooks.
   * Loads AFTER assets/venues.js + pages-pro.js so its nav-finance
   * registration wins.
   * ═══════════════════════════════════════════════════════════════════════ */
  function wire() {
    if (!window.Kiwi || !window.Kiwi.handlers) {
      return setTimeout(wire, 80);
    }
    /* Role gate — only the owner reaches Marges & budget, even if the entry is
     * somehow triggered. Bounce to dashboard + a soft toast.
     * Was `=== 'manager'`: the sidebar hides this page from manager AND staff,
     * so checking for the manager alone let the more restricted badge in. */
    window.Kiwi.handlers['nav-finance'] = () => {
      if ((window.__kiwiRole || 'owner') !== 'owner') {
        window.Kiwi.toast?.('Accès propriétaire uniquement', { type: 'info' });
        return;
      }
      showPage();
    };
    /* Any other nav-* handler returns the user to the dashboard. */
    ['nav-accueil', 'nav-tables', 'nav-menu', 'nav-kds', 'nav-stock', 'nav-equipe',
      'nav-payroll', 'nav-reservations', 'nav-orders', 'nav-terminals', 'nav-conformite']
      .forEach((k) => {
        const prev = window.Kiwi.handlers[k];
        window.Kiwi.handlers[k] = (...args) => { showDashboard(); return prev ? prev(...args) : undefined; };
      });
  }

  /* Public surface for any external hooks. */
  window.KiwiFinance = {
    showPage, showDashboard, render,
    /* Ouvre « Analyse du menu » sur un onglet : les anciens liens vers les
       onglets Performance / Heures de Menu & modificateurs arrivent ici. */
    open(tab) { if (FIN_TABS.indexOf(tab) >= 0) { finTab = tab; try { localStorage.setItem('kiwiMenuAnalysisTab', tab); } catch (_) {} } window.Kiwi?.handlers?.['nav-finance']?.(); },
    isActive: () => pageActive,
    /* Computation helpers — exposed for tests + the KPI strip if needed. */
    todayRevenue, foodCostPct, laborCostPct,
    FIXED_COSTS, MONTHLY_TARGET, SERVICE_SPLIT, MTD_REVENUE,
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', wire);
  } else {
    wire();
  }
})();
