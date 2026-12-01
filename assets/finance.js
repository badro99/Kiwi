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
      pageSub: (n) => `Vos résultats à jour · ${n}`,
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
      budgetForecast: (mad) => `À ce rythme → fin de mois ≈ <b>${mad} MAD</b>`,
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
      serviceSub: 'Où se cache vraiment votre marge',
      serviceLunch: 'Midi (12h–15h)',
      serviceDinner: 'Soir (19h–23h)',
      serviceWeekend: 'Brunch & week-end',
      serviceMarginCol: 'Marge nette',
      serviceRevCol: 'CA estimé',
      serviceAi: (best, worst, gap) => `Le service <b>${best}</b> est votre plus rentable. <b>${worst}</b> a une marge inférieure de <b>${gap} pts</b>, examinez le ratio personnel/couverts.`,
      // Pricing
      priceTitle: 'Recommandations de prix',
      priceSub: 'Décisions data-driven plutôt qu\'à l\'intuition',
      priceAiEyebrow: 'Kiwi AI · prix',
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
      priceFbAction: 'Direction : Menu › Recettes → ouvrir un plat → ajouter ses ingrédients.',
      // Footer note
      noteUpdatePolicy: 'Toutes les valeurs sont calculées à partir des ventes du jour, du stock et de votre effectif. Aucune écriture comptable n\'est produite.',
    },
    en: {
      breadcrumb: 'Margins',
      pageTitle: 'Margins & budget',
      pageSub: (n) => `Live financials · ${n}`,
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
      budgetForecast: (mad) => `At this pace → month-end ≈ <b>${mad} MAD</b>`,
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
      serviceSub: 'Where your margin actually hides',
      serviceLunch: 'Lunch (12pm–3pm)',
      serviceDinner: 'Dinner (7pm–11pm)',
      serviceWeekend: 'Brunch & weekend',
      serviceMarginCol: 'Net margin',
      serviceRevCol: 'Est. revenue',
      serviceAi: (best, worst, gap) => `<b>${best}</b> is your most profitable service. <b>${worst}</b> trails by <b>${gap} pts</b>, review labour-to-covers ratio.`,
      priceTitle: 'Pricing recommendations',
      priceSub: 'Data-driven price moves, not gut feelings',
      priceAiEyebrow: 'Kiwi AI · pricing',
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
      priceFbAction: 'Go to: Menu › Recipes → open a dish → add its ingredients.',
      noteUpdatePolicy: 'All values are computed from today\'s sales, stock and headcount. No accounting entries are produced.',
    },
    ar: {
      breadcrumb: 'الهوامش',
      pageTitle: 'الهامش والميزانية',
      pageSub: (n) => `النتائج المالية مباشرة · ${n}`,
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
      budgetForecast: (mad) => `بهذا الإيقاع → نهاية الشهر ≈ <b>${mad} درهم</b>`,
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
      serviceSub: 'أين يختبئ هامشك فعلاً',
      serviceLunch: 'خدمة الغداء',
      serviceDinner: 'خدمة العشاء',
      serviceWeekend: 'الفطور وعطلة نهاية الأسبوع',
      serviceMarginCol: 'الهامش الصافي',
      serviceRevCol: 'الإيرادات المُقدَّرة',
      serviceAi: (best, worst, gap) => `<b>${best}</b> هي الأكثر ربحية. <b>${worst}</b> أقل بـ <b>${gap}</b> نقطة، راجع نسبة الموظفين/الزبائن.`,
      priceTitle: 'توصيات التسعير',
      priceSub: 'قرارات مبنية على البيانات لا على الحدس',
      priceAiEyebrow: 'كيوي AI · الأسعار',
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
      priceFbAction: 'الوجهة: القائمة › الوصفات → افتح طبقًا → أضِف مكوّناته.',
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

  /* Labour cost % comes from the TEAM block when KiwiTeam exposes it.
   * Otherwise compute from inlined daily-rate × headcount estimate. */
  function laborCostPct(venueId) {
    const T = window.KiwiTeam;
    if (T && typeof T.getDailyLaborCost === 'function') {
      const dailyLabor = T.getDailyLaborCost(venueId);
      const dailyRev = todayRevenue(venueId);
      if (dailyLabor && dailyRev) return Math.min(45, (dailyLabor / dailyRev) * 100);
    }
    /* Industry baselines for the demo venues. */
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
    return `
      <div class="fin-pnl fin-card">
        <div class="fin-eyebrow"><span>${esc(t('pnlEyebrow'))}</span><span class="fin-eyebrow-sub">${esc(t('pnlUpdated', hh))}</span></div>
        <div class="fin-pnl-rows">
          <div class="fin-pnl-row">
            <span class="fin-pnl-l">${esc(t('pnlRevenue'))}</span>
            <span class="fin-pnl-v">${fmtMad(rev)}</span>
            <span class="fin-pnl-p">100 %</span>
          </div>
          <div class="fin-pnl-row fin-pnl-row-sub">
            <span class="fin-pnl-l">− ${esc(t('pnlFood'))}</span>
            <span class="fin-pnl-v">${fmtMad(foodCost)}</span>
            <span class="fin-pnl-p">${fmtPct(fcPct)}</span>
            <span class="fin-pip fin-pip-${fcSevCls}">${esc(sevLabel(fcSevCls))}</span>
          </div>
          <div class="fin-pnl-row fin-pnl-row-sub">
            <span class="fin-pnl-l">− ${esc(t('pnlLabor'))}</span>
            <span class="fin-pnl-v">${fmtMad(laborCost)}</span>
            <span class="fin-pnl-p">${fmtPct(lcPct)}</span>
            <span class="fin-pip fin-pip-${lcSevCls}">${esc(sevLabel(lcSevCls))}</span>
          </div>
          <div class="fin-pnl-row fin-pnl-total">
            <span class="fin-pnl-l">= ${esc(t('pnlMargin'))}</span>
            <span class="fin-pnl-v">${fmtMad(margin)}</span>
            <span class="fin-pnl-p">${fmtPct(marginPct)}</span>
          </div>
        </div>
        <div class="fin-pnl-foot">${t('pnlKeep', fmtInt(margin))}</div>
      </div>`;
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
    const verdictHtml = variance >= 0
      ? `<div class="fin-budget-verdict fin-budget-verdict-ok">✓ ${t('budgetWillBeat', fmtInt(variance))}</div>`
      : Math.abs(variance) < target * 0.02
        ? `<div class="fin-budget-verdict fin-budget-verdict-warn">○ ${t('budgetOnTrack')}</div>`
        : `<div class="fin-budget-verdict fin-budget-verdict-bad">▲ ${t('budgetWillMiss', fmtInt(Math.abs(variance)))}</div>`;
    return `
      <div class="fin-budget fin-card">
        <div class="fin-eyebrow"><span>${esc(t('budgetTitle'))}</span></div>
        <div class="fin-budget-grid">
          <div class="fin-budget-stat">
            <div class="fin-budget-stat-l">${esc(t('budgetTarget'))}</div>
            <div class="fin-budget-stat-v">${fmtMad(target)}</div>
          </div>
          <div class="fin-budget-stat">
            <div class="fin-budget-stat-l">${esc(t('budgetMtd'))}</div>
            <div class="fin-budget-stat-v">${fmtMad(mtd)}</div>
          </div>
        </div>
        <div class="fin-budget-bar"><i style="width:${pctReached}%"></i></div>
        <div class="fin-budget-bar-l">${pctReached.toFixed(0)} %</div>
        <div class="fin-budget-rows">
          <div class="fin-budget-row">${t('budgetLeft', daysLeft, fmtInt(left), fmtInt(left / Math.max(1, daysLeft)))}</div>
          <div class="fin-budget-row">${t('budgetForecast', fmtInt(forecast))}</div>
        </div>
        ${verdictHtml}
      </div>`;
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
    const gap = (best.marginPct - worst.marginPct).toFixed(1);

    const rows = segs.map((s) => `
      <div class="fin-service-row">
        <div class="fin-service-name">${esc(t(s.eyebrow))}</div>
        <div class="fin-service-rev">${fmtMad(s.rev)}</div>
        <div class="fin-service-bar"><i style="width:${Math.min(100, s.marginPct * 2)}%; background:${s.sev === 'ok' ? 'var(--atlas)' : s.sev === 'warn' ? 'var(--warning)' : 'var(--danger)'};"></i></div>
        <div class="fin-service-pct fin-service-pct-${s.sev}">${fmtPct(s.marginPct)}</div>
      </div>`).join('');
    return `
      <div class="fin-service fin-card">
        <div class="fin-eyebrow"><span>${esc(t('serviceTitle'))}</span><span class="fin-eyebrow-sub">${esc(t('serviceSub'))}</span></div>
        <div class="fin-service-head">
          <span>Service</span>
          <span>${esc(t('serviceRevCol'))}</span>
          <span></span>
          <span>${esc(t('serviceMarginCol'))}</span>
        </div>
        <div class="fin-service-rows">${rows}</div>
        <div class="fin-service-ai">${t('serviceAi', t(best.eyebrow), t(worst.eyebrow), gap)}</div>
      </div>`;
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
        tone: 'up',
        symbol: '↗',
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
        tone: 'up',
        symbol: '⇧',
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
        tone: 'down',
        symbol: '↘',
        title: `${underperf.it.name} · ${fmtInt(underperf.it.price)} → ${fmtInt(newP)} MAD${t('priceCpromo')}`,
        body: t('priceCbody', underperf.it.unitsThisMonth || 0, underperf.marginPct.toFixed(0)),
        action: t('priceCaction', fmtInt(newP), fmtInt(underperf.it.price * (underperf.it.unitsThisMonth || 50)), fmtInt(newP * (underperf.it.unitsThisMonth || 50) * 1.4)),
      });
    }

    /* Fallback when no recipes are wired — show a "complete your recipes" prompt. */
    if (!cards.length) {
      cards.push({
        tone: 'neutral', symbol: '○',
        title: t('priceFbTitle'),
        body: t('priceFbBody'),
        action: t('priceFbAction'),
      });
    }

    const cardsHtml = cards.map((c) => `
      <div class="fin-price-card fin-price-card-${c.tone}">
        <div class="fin-price-symbol">${c.symbol}</div>
        <div class="fin-price-body">
          <div class="fin-price-eyebrow">${esc(t('priceAiEyebrow'))}</div>
          <div class="fin-price-t">${esc(c.title)}</div>
          <div class="fin-price-b">${c.body}</div>
          <div class="fin-price-a">→ ${c.action}</div>
        </div>
      </div>`).join('');
    return `
      <div class="fin-price fin-card">
        <div class="fin-eyebrow"><span>${esc(t('priceTitle'))}</span><span class="fin-eyebrow-sub">${esc(t('priceSub'))}</span></div>
        <div class="fin-price-grid">${cardsHtml}</div>
        <div class="fin-price-foot">${esc(t('priceFoot'))}</div>
      </div>`;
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
      sub: (v) => `Ce que vous gardez sur ce que vous vendez · ${v}`,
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
      staffNoSocial: 'Personnel, hors charges sociales',
      fixed: (n) => `Charges fixes · ${n} jour${n > 1 ? 's' : ''}`,
      netRes: 'Résultat net',
      netEst: (p) => `Marge des ventes sans coût estimée au taux mesuré sur les ventes chiffrées (${p} des ventes).`,
      netTooFew: (p) => `Résultat net non calculé : seules ${p} des ventes ont un coût. Il en faut au moins la moitié pour ne pas inventer la marge.`,
      noStaff: 'Aucun salaire dans Équipe : le personnel n’est pas compté.',
      chargesBasis: 'Charges fixes réparties jour par jour, salaires lus dans Équipe.',
      bridge: { estimated: 'Marge estimée sur le reste des ventes', fees: 'Frais de livraison encaissés', refunds: 'Remboursements, marge rendue', offered: 'Offerts, coût matière', packaging: 'Emballages' },
      todayProrata: (p) => `Journée en cours : loyer, charges fixes et personnel comptés pour la part écoulée de la journée de caisse (${p}, de 05:00 à 05:00).`,
      offeredNote: (a) => `${a} de coût matière offert sur la période, déduit du résultat dès que vos charges sont renseignées.`,
      refundsNote: (a) => `${a} de remboursements sur la période : ils réduisent vos ventes, mais ne disent pas quel plat ils annulent, donc la marge par plat ne les répartit pas.`,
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
      sub: (v) => `What you keep from what you sell · ${v}`,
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
      staffNoSocial: 'Staff, excl. social charges',
      fixed: (n) => `Fixed costs · ${n} day${n > 1 ? 's' : ''}`,
      netRes: 'Net result',
      netEst: (p) => `Margin on uncosted sales estimated at the rate measured on costed sales (${p} of sales).`,
      netTooFew: (p) => `Net result not computed: only ${p} of sales have a cost. At least half is needed so the margin is not invented.`,
      noStaff: 'No salary in Team: staff is not counted.',
      chargesBasis: 'Fixed costs spread day by day, salaries read from Team.',
      bridge: { estimated: 'Estimated margin on the other sales', fees: 'Delivery fees collected', refunds: 'Refunds, margin given back', offered: 'Offered items, cost of goods', packaging: 'Packaging' },
      todayProrata: (p) => `Current day: rent, fixed costs and staff count for the elapsed share of the business day (${p}, from 05:00 to 05:00).`,
      offeredNote: (a) => `${a} of cost of goods given away over the period, taken off the result once your costs are set.`,
      refundsNote: (a) => `${a} of refunds in the period: they reduce your sales, but do not say which dish they reverse, so the margin per dish does not split them.`,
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
      sub: (v) => `ما تحتفظ به مما تبيعه · ${v}`,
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
      staffNoSocial: 'المستخدمون، دون التحملات الاجتماعية',
      fixed: (n) => `المصاريف الثابتة · ${n} يوم`,
      netRes: 'النتيجة الصافية',
      netEst: (p) => `هامش المبيعات بدون تكلفة مقدَّر بالنسبة المقيسة على المبيعات المحسوبة (${p} من المبيعات).`,
      netTooFew: (p) => `النتيجة الصافية غير محسوبة: ${p} فقط من المبيعات لها تكلفة. يلزم النصف على الأقل حتى لا يُخترع الهامش.`,
      noStaff: 'لا أجور في الفريق: لا تُحتسب كلفة المستخدمين.',
      chargesBasis: 'المصاريف الثابتة موزعة يومًا بيوم، والأجور مأخوذة من الفريق.',
      bridge: { estimated: 'الهامش المقدَّر على باقي المبيعات', fees: 'رسوم التوصيل المحصَّلة', refunds: 'المرجوعات، الهامش المُعاد', offered: 'المُهدى، تكلفة المواد', packaging: 'التغليف' },
      todayProrata: (p) => `اليوم الجاري: الإيجار والمصاريف الثابتة والمستخدمون محسوبة بالجزء المنقضي من يوم الصندوق (${p}، من 05:00 إلى 05:00).`,
      offeredNote: (a) => `${a} من تكلفة المواد المُهداة خلال الفترة، تُخصم من النتيجة بمجرد إدخال مصاريفك.`,
      refundsNote: (a) => `${a} مبالغ مستردة خلال الفترة: تُنقص مبيعاتك، لكنها لا تحدد الطبق الذي تلغيه، لذلك لا يوزعها الهامش حسب الطبق.`,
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
    return `<div class="fin-page"><div class="fin-empty" style="padding:56px 24px;text-align:center;max-width:520px;margin:0 auto;">
      <div style="font-size:17px;font-weight:640;letter-spacing:-.01em;margin-bottom:8px;">${esc(c.emptyH)}</div>
      <div style="font-size:13px;color:var(--ink);font-weight:560;margin-top:14px;">${esc(c.none)}</div>
      <button class="kb atlas" type="button" data-action="nav-menu" style="margin-top:18px;">${esc(c.cta)}</button>
    </div></div>`;
  }
  function finCss() {
    if (document.getElementById('fin-real-css')) return;
    const st = document.createElement('style');
    st.id = 'fin-real-css';
    st.textContent = [
      '.fin-seg{display:inline-flex;gap:2px;padding:4px;border-radius:999px;background:var(--n-100);border:1px solid var(--n-200);}',
      '.fin-seg button{border:0;background:transparent;color:var(--n-600);font:inherit;font-size:13px;font-weight:500;padding:7px 14px;border-radius:999px;cursor:pointer;white-space:nowrap;}',
      '.fin-seg button.on{color:var(--ink);}',
      '.fin-seg:not([data-kw-lens]) button.on{background:var(--surface);box-shadow:0 1px 2px rgba(0,0,0,.08);}',
      '.fin-seg button:focus-visible{outline:2px solid var(--atlas);outline-offset:2px;}',
      '.fin-real{display:grid;grid-template-columns:minmax(0,1.3fr) minmax(0,1fr);gap:16px;align-items:start;}',
      '.fin-real>.fin-products{grid-column:1/-1;}',
      '.fin-col{display:grid;gap:16px;align-content:start;min-width:0;}',
      '.fin-real .chg-link{border:0;background:none;color:var(--atlas);font:inherit;font-weight:560;padding:0;cursor:pointer;}',
      '.fin-tabrow{margin:4px 0 18px;overflow-x:auto;}',
      '@media (max-width:980px){.fin-real{grid-template-columns:minmax(0,1fr);}}',
      '.fin-note-line{font-size:12.5px;color:var(--n-600);line-height:1.5;margin-top:10px;}',
      '.fin-pnl-mid{font-weight:600;color:var(--ink);border-bottom:1px solid var(--n-200);}',
      '.fin-pnl-mid .fin-pnl-v{font-weight:600;}',
      '.fin-pnl-l small{font-size:11.5px;color:var(--n-500);font-weight:500;}',
      '.fin-pnl-net .fin-pnl-v{font-weight:650;}',
      '.fin-note-line .chg-link{border:0;background:none;color:var(--atlas);font:inherit;font-weight:600;padding:0;cursor:pointer;}',
      '.fin-miss{display:flex;justify-content:space-between;gap:12px;padding:10px 0;border-top:1px solid var(--n-200);font-size:13px;}',
      '.fin-miss:first-of-type{border-top:0;}',
      '.fin-miss b{font-weight:560;color:var(--ink);min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}',
      '.fin-miss span{color:var(--n-500);font-variant-numeric:tabular-nums;white-space:nowrap;}',
      '.fin-tbl-wrap{overflow-x:auto;}',
      '.fin-tbl{width:100%;border-collapse:collapse;font-size:13px;}',
      '.fin-tbl th{text-align:start;font-size:11px;font-family:var(--mono);letter-spacing:.06em;text-transform:uppercase;color:var(--n-500);font-weight:600;padding:8px 10px;border-bottom:1px solid var(--n-200);white-space:nowrap;}',
      '.fin-tbl td{padding:10px;border-bottom:1px solid var(--n-200);vertical-align:top;}',
      '.fin-tbl tr:last-child td{border-bottom:0;}',
      '.fin-tbl .num{text-align:end;font-variant-numeric:tabular-nums;white-space:nowrap;}',
      '.fin-tbl small{display:block;color:var(--n-500);font-size:11.5px;margin-top:2px;}',
    ].join('');
    document.head.appendChild(st);
  }
  function finReal(v) {
    const parts = finRealParts(v);
    if (parts.empty) return parts.empty;
    const c = rt();
    return `<div class="fin-page">
      <div class="fin-head">
        <div>
          <div class="fin-title">${esc(c.title)}</div>
          <div class="fin-sub">${esc(c.sub(venueName(v)))}</div>
        </div>
        ${parts.seg}
      </div>
      ${parts.body}
      <div data-costvar-slot></div>
    </div>`;
  }
  /* Le contenu de la page réelle, sans son en-tête : « Analyse du menu » le
     range sous son onglet « Vue d'ensemble », les autres métiers gardent la
     page « Marges » telle quelle. */
  function finRealParts(v) {
    const c = rt();
    const items = finMenuItems();
    if (!items.length) return { empty: finEmpty() };
    finCss();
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
      const row = (cls, label, v, p) => `<div class="fin-pnl-row ${cls}"><span class="fin-pnl-l">${label}</span><span class="fin-pnl-v">${v}</span><span class="fin-pnl-p">${p || ''}</span><span></span></div>`;
      const out = [];
      /* De la marge des ventes chiffrées à celle de toutes les ventes : chaque
         part de KiwiChargesEngine.result (parts), arrondie au centime, pour que
         les lignes affichées s'additionnent au résultat net. */
      const P = net.parts, B = c.bridge;
      const bridged = P ? [['estimated', P.estimated, '+'], ['fees', P.fees, '+'], ['refunds', -P.refunds, '−'], ['offered', -P.offered, '−']].filter((x) => Math.abs(x[1]) >= 0.005) : [];
      bridged.forEach(([k, v, sign]) => out.push(row('fin-pnl-row-sub', `${sign} ${esc(B[k])}`, cash(v), '')));
      if (net.margin != null && (bridged.length || net.estimated)) out.push(row('fin-pnl-row-sub', `= ${esc(c.marginAll)}${net.estimated ? ` <small>· ${esc(c.estimated)}</small>` : ''}`, `<span data-margin-all="${net.margin}">${cash(net.margin)}</span>`, ''));
      if (net.packaging && net.packaging.total > 0) out.push(row('fin-pnl-row-sub', `− ${esc(B.packaging)}`, cash(net.packaging.total), ''));
      if (net.commissions.total > 0) out.push(row('fin-pnl-row-sub', `− ${esc(c.commissions)}`, cash(net.commissions.total), '')); Object.keys(net.commissions.byKey || {}).filter((k) => k.indexOf('ch:') === 0 && net.commissions.byKey[k] > 0).forEach((k) => out.push(row('fin-pnl-row-sub', `<small>· ${esc(K.channelLabel ? K.channelLabel(k.slice(3)) : k.slice(3))}</small>`, cash(net.commissions.byKey[k]), '')));   /* chaque plateforme : sa commission et ses frais par commande */
      if (net.staff) out.push(row('fin-pnl-row-sub', `− ${esc(net.staff.socialSet ? c.staff : c.staffNoSocial)}`, cash(net.staff.total), ''));
      if (net.fixed.total > 0) out.push(row('fin-pnl-row-sub', `− ${esc(c.fixed(K.daysFor(finPeriod).length))}`, cash(net.fixed.total), ''));
      const netPct = net.net != null && net.salesHT > 0 ? (net.net / net.salesHT) * 100 : null;
      out.push(row('fin-pnl-total fin-pnl-net', `= ${esc(c.netRes)}${net.estimated ? ` <small>· ${esc(c.estimatedNet)}</small>` : ''}`,
        net.net == null ? '·' : `<span data-net="${net.net}">${cash(net.net)}</span>`, net.net == null ? '' : pct(netPct)));
      return out.join('');
    };
    const netNotes = () => {
      if (!showNet) return [`<div class="fin-note-line">${esc(c.excl)} <button class="chg-link" type="button" data-action="nav-expenses">${esc(c.exclBtn)}</button></div>`];
      const n = [];
      if (net.tooFew) n.push(c.netTooFew(pct(net.costedPct)));
      else if (net.estimated) n.push(c.netEst(pct(net.costedPct)));
      if (net.todayShare != null) n.push(c.todayProrata(pct(net.todayShare * 100)));
      if (!net.staff) n.push(c.noStaff);
      return n.map((x) => `<div class="fin-note-line">${esc(x)}</div>`).concat(`<div class="fin-note-line">${esc(c.chargesBasis)} <button class="chg-link" type="button" data-action="nav-expenses">${esc(c.chargesWhere)}</button></div>`);
    };

    const seg = `<div class="fin-seg" data-lens-demo role="group" aria-label="${esc(c.periodAria)}">` +
      FIN_PERIODS.map((p) => `<button type="button" data-lens-item data-fin-period="${p}" class="${p === finPeriod ? 'on' : ''}" aria-pressed="${p === finPeriod}">${esc(c.periods[p])}</button>`).join('') +
      `</div>`;

    let pnl;
    if (!cov || !(cov.revenue > 0)) {
      /* Un jour sans vente n'est pas un jour sans charges : le loyer court. */
      pnl = `<div class="fin-pnl fin-card"><div class="fin-eyebrow"><span>${esc(showNet ? c.pnlNet : c.pnl)}</span>${showNet ? `<span class="fin-eyebrow-sub">${esc(c.periods[finPeriod])}</span>` : ''}</div>` +
        `<div class="fin-note-line" style="margin-top:0;">${esc(c.noSales)}</div>` +
        (showNet ? `<div class="fin-pnl-rows">${netRows()}</div>${netNotes().slice(1).join('')}` : '') + `</div>`;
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
      pnl = `<div class="fin-pnl fin-card">
        <div class="fin-eyebrow"><span>${esc(showNet ? c.pnlNet : c.pnl)}</span><span class="fin-eyebrow-sub">${esc(c.periods[finPeriod])}</span></div>
        <div class="fin-pnl-rows">
          <div class="fin-pnl-row"><span class="fin-pnl-l">${esc(c.sales)}</span><span class="fin-pnl-v">${cash(cov.revenue)}</span><span class="fin-pnl-p"></span><span></span></div>
          <div class="fin-pnl-row fin-pnl-row-sub"><span class="fin-pnl-l">${esc(c.costed(pct(cov.pctCosted)))}</span><span class="fin-pnl-v">${cash(cov.revenueCosted)}</span><span class="fin-pnl-p"></span><span></span></div>
          ${vat ? `<div class="fin-pnl-row fin-pnl-row-sub"><span class="fin-pnl-l">${esc(c.net)}</span><span class="fin-pnl-v">${cash(cov.netCosted)}</span><span class="fin-pnl-p">100 %</span><span></span></div>` : ''}
          <div class="fin-pnl-row fin-pnl-row-sub"><span class="fin-pnl-l">− ${esc(c.cost)}</span><span class="fin-pnl-v">${cov.revenueCosted > 0 ? cash(cov.cost) : '·'}</span><span class="fin-pnl-p">${pct(costPct)}</span><span></span></div>
          <div class="fin-pnl-row ${showNet ? 'fin-pnl-mid' : 'fin-pnl-total'}"><span class="fin-pnl-l">= ${esc(c.margin)}</span><span class="fin-pnl-v">${cov.revenueCosted > 0 ? cash(cov.profit) : '·'}</span><span class="fin-pnl-p">${pct(cov.marginPct)}</span><span></span></div>
          ${netRows()}
        </div>
        ${notes.map((n) => `<div class="fin-note-line">${esc(n)}</div>`).join('')}
        ${netNotes().join('')}
      </div>`;
    }

    const miss = (cov && cov.missing) || [];
    const missing = `<div class="fin-card">
      <div class="fin-eyebrow"><span>${esc(c.missingT)}</span>${miss.length ? `<span class="fin-eyebrow-sub">${esc(c.missingS)}</span>` : ''}</div>
      ${miss.length
        ? miss.slice(0, 6).map((m) => `<div class="fin-miss"><b>${esc(m.name || '·')}</b><span>${esc(c.missingRow(m.units, cash(m.revenue)))}</span></div>`).join('') +
          `<button class="kb atlas" type="button" data-action="nav-menu" style="margin-top:14px;">${esc(c.cta)}</button>`
        : `<div class="fin-note-line" style="margin-top:0;">${esc(cov && cov.revenue > 0 ? c.missingNone : c.noSales)}</div>`}
    </div>`;

    const rows = items.map((it) => {
      let hit = null;
      try { hit = A && A.costOf ? A.costOf(it) : (C && C.of ? C.of({ kind: 'menu', id: it.id, name: it.name }) : null); } catch (_) { hit = null; }
      const costMad = hit && hit.mad != null && hit.mad > 0 ? hit.mad : null;
      let m = null;
      try { m = C && C.marginOf ? C.marginOf(it.price, costMad) : null; } catch (_) { m = null; }
      return { it, costMad, src: hit && hit.src, m, sold: units(it) };
    }).sort((a, b) => (b.sold * (+b.it.price || 0)) - (a.sold * (+a.it.price || 0)) || String(a.it.name).localeCompare(String(b.it.name), 'fr'));
    const products = `<div class="fin-card fin-products">
      <div class="fin-eyebrow"><span>${esc(c.productsT)}</span><span class="fin-eyebrow-sub">${esc(c.productsS(items.length))}</span></div>
      <div class="fin-tbl-wrap" tabindex="0" role="region" aria-label="${esc(c.productsT)}"><table class="fin-tbl">
        <thead><tr><th>${esc(c.cols[0])}</th><th class="num">${esc(c.cols[1])}</th><th class="num">${esc(c.cols[2])}</th><th class="num">${esc(c.cols[3])}</th><th class="num">${esc(c.cols[4])}</th><th class="num">${esc(c.cols[5])}</th></tr></thead>
        <tbody>${rows.map((r) => `<tr>
          <td>${esc(r.it.name)}</td>
          <td class="num">${+r.it.price > 0 ? cash(r.it.price) : '·'}</td>
          <td class="num">${r.costMad != null ? `${cash(r.costMad)}${c.src[r.src] ? `<small>${esc(c.src[r.src])}</small>` : ''}` : `·<small>${esc(c.toCost)}</small>`}</td>
          <td class="num">${r.m ? cash(r.m.profit) : '·'}</td>
          <td class="num">${r.m ? pct(r.m.pct) : '·'}</td>
          <td class="num">${r.sold}</td>
        </tr>`).join('')}</tbody>
      </table></div>
    </div>`;

    /* Les charges fixes et le seuil de rentabilité vivent dans Dépenses
       (charges.js › panel) ; ici, le résultat du menu et ce qu'il reste à chiffrer. */
    const body = `<div class="fin-real">${pnl}${missing}${products}</div>`;
    return { seg, body };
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
    const again = () => { if (pageActive && !(finTab === 'cost' && costOn() && document.querySelector('[data-sfc-root]'))) { try { render(); } catch (_) {} } };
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
    fr: { title: 'Analyse du menu', sub: (v) => `Ce que votre carte vend, et ce qu’elle vous laisse · ${v}`, aria: 'Sections de l’analyse',
      tabs: { overview: 'Vue d’ensemble', sales: 'Ventes', performance: 'Performance', hours: 'Heures de pointe' } },
    en: { title: 'Menu analysis', sub: (v) => `What your menu sells, and what it leaves you · ${v}`, aria: 'Analysis sections',
      tabs: { overview: 'Overview', sales: 'Sales', performance: 'Performance', hours: 'Peak hours' } },
    ar: { title: 'تحليل القائمة', sub: (v) => `ما تبيعه قائمتك، وما تتركه لك · ${v}`, aria: 'أقسام التحليل',
      tabs: { overview: 'نظرة عامة', sales: 'المبيعات', performance: 'الأداء', hours: 'ساعات الذروة' } },
  };
  const at = () => ANALYSIS[lang()] || ANALYSIS.fr;
  const FIN_TABS = ['overview', 'sales', 'performance', 'hours', 'cost'];
  /* « Coût simple » n'existe que là où l'option `simple_food_cost` est
     explicitement allumée (assets/simple-food-cost.js › available). Un onglet
     retenu qui n'est plus disponible retombe sur la vue d'ensemble. */
  const costOn = () => { try { return !!(window.KiwiSimpleFoodCost && window.KiwiSimpleFoodCost.available()); } catch (_) { return false; } };
  const tabsNow = () => FIN_TABS.filter((k) => k !== 'cost' || costOn());
  let finTab = 'overview';
  try { const saved = localStorage.getItem('kiwiMenuAnalysisTab'); if (FIN_TABS.indexOf(saved) >= 0) finTab = saved; } catch (_) {}
  function menuAnalysis() {
    try {
      const W = window.KiwiRestaurantMenuWorkspace;
      return W && W.analysis && W.isRestaurant && W.isRestaurant() ? W.analysis : null;
    } catch (_) { return null; }
  }
  function analysisPage(v, A) {
    const a = at();
    if (finTab === 'cost' && !costOn()) finTab = 'overview';
    const tabs = `<div class="fin-seg fin-tabs" data-lens-demo role="tablist" aria-label="${esc(a.aria)}">` +
      tabsNow().map((k) => `<button type="button" role="tab" data-lens-item data-fin-tab="${k}" class="${k === finTab ? 'on' : ''}" aria-selected="${k === finTab}">${esc(k === 'cost' ? window.KiwiSimpleFoodCost.tabLabel() : a.tabs[k])}</button>`).join('') +
      `</div>`;
    let seg = '';
    let body = '';
    /* Le coût réel (assets/pages-pro/cost-variance.js) vit sur l'écran du
       coût, jamais dans Ventes, qui ne parle que d'argent encaissé : au bas de
       l'onglet Coût quand il existe, sinon au bas de la vue d'ensemble. */
    const varianceSlot = '<div data-costvar-slot></div>';
    if (finTab === 'cost') body = window.KiwiSimpleFoodCost.panel() + varianceSlot;
    else if (finTab === 'sales' && A.sales) body = A.sales();
    else if (finTab === 'performance') body = A.performance();
    else if (finTab === 'hours') body = A.hours();
    else if (finShowReal(v)) {
      const parts = finRealParts(v);
      if (parts.empty) body = parts.empty;
      else { seg = parts.seg; body = parts.body; }
    } else {
      body = `<div class="fin-grid">${pnlHtml()}${budgetHtml()}${serviceHtml()}${priceHtml()}</div>
        <div class="fin-note">${esc(t('noteUpdatePolicy'))}</div>`;
    }
    if (finTab === 'overview' && !costOn()) body += varianceSlot;
    return `<div class="fin-page fin-analysis" data-fin-tab-open="${finTab}">
      <div class="fin-head">
        <div>
          <div class="fin-title">${esc(a.title)}</div>
          <div class="fin-sub">${esc(a.sub(venueName(v)))}</div>
        </div>
        ${seg}
      </div>
      <div class="fin-tabrow">${tabs}</div>
      ${body}
    </div>`;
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
  const mountVariance = (root, v, restaurant) => {
    const slot = root && root.querySelector ? root.querySelector('[data-costvar-slot]') : null;
    if (!slot) return;
    try { const r = window.Kiwi.handlers['costvar-mount'](slot, { real: finShowReal(v), restaurant: !!restaurant }); if (r && r.catch) r.catch(() => {}); } catch (_) {}
  };
  function render() {
    const root = document.querySelector('[data-finance-root]');
    if (!root) return;
    const v = currentVenueId();
    const A = menuAnalysis();
    if (A) { finCss(); finBindLive(); root.innerHTML = analysisPage(v, A); mountVariance(root, v, true); return; }
    if (finShowReal(v)) { finBindLive(); root.innerHTML = finReal(v); mountVariance(root, v, false); return; }
    root.innerHTML = `
      <div class="fin-page">
        <div class="fin-head">
          <div>
            <div class="fin-title">${esc(t('pageTitle'))}</div>
            <div class="fin-sub">${esc(t('pageSub', venueName(v)))}</div>
          </div>
        </div>
        <div class="fin-grid">
          ${pnlHtml()}
          ${budgetHtml()}
          ${serviceHtml()}
          ${priceHtml()}
        </div>
        <div class="fin-note">${esc(t('noteUpdatePolicy'))}</div>
      </div>`;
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
    render();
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
