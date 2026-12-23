/* ═══════════════════════════════════════════════════════════════════════════
 * Kiwi · DÉPENSES & CARTES — the outflow side of the merchant OS (Kiwi Pay).
 * ---------------------------------------------------------------------------
 * POS shows the money coming IN. This module shows where it goes OUT: Kiwi
 * cards handed to the team with per-category limits, approve-before-it-moves
 * requests, live budgets, and supplier bills — netted against the revenue the
 * dashboard already tracks.
 *
 * HONESTY: issuing cards + paying suppliers is a payment-institution / e-money
 * licence (Bank Al-Maghrib) = Kiwi Pay = Phase 2 on the roadmap. This is a
 * DEMO surface and a Phase-2 banner says so; nothing here claims to move real
 * money today.
 *
 * Reachable from the sidebar « Dépenses & cartes » (data-nav="depenses").
 * Renders through Kiwi.appPage like every other full-page destination. A
 * merchant-created (0000) venue gets an honest starter instead of demo data.
 * Trilingual FR/EN/AR; tokens-only so dark mode inverts cleanly. Vanilla JS.
 * ═══════════════════════════════════════════════════════════════════════════ */
(function () {
  'use strict';
  if (!window.Kiwi) { console.warn('depenses.js loaded before interactive.js'); return; }
  const { handlers, toast, modal, confetti } = window.Kiwi;
  const lang = () => (window.KiwiI18n && window.KiwiI18n.getLang && window.KiwiI18n.getLang()) || 'fr';
  const pick = (o) => (o == null ? '' : (o[lang()] ?? o.fr ?? ''));
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const mad = (n) => (window.KiwiNumber?.format(Math.round(n), {}) ?? Math.round(n).toLocaleString(document.documentElement?.lang === 'en' ? 'en-GB' : 'fr-FR', {}));

  /* ─────────────── STRINGS ─────────────── */
  const T = {
    title:    { fr: 'Dépenses & cartes', en: 'Spend & cards', ar: 'المصاريف والبطاقات' },
    subtitle: { fr: 'Café Atlas · juin · le contrôle des sorties', en: 'Café Atlas · June · outflow control', ar: 'قهوة أطلس · يونيو · مراقبة المصاريف' },
    phase:    { fr: 'Kiwi Pay · phase 2', en: 'Kiwi Pay · phase 2', ar: 'Kiwi Pay · المرحلة 2' },
    phaseMsg: { fr: 'Les cartes Kiwi et les paiements fournisseurs relèvent de l\'agrément établissement de paiement (Bank Al-Maghrib). Aperçu de la feuille de route, aucune transaction réelle ici.',
                en: 'Kiwi cards and supplier payments require a payment-institution licence (Bank Al-Maghrib). Roadmap preview, no real money moves here.',
                ar: 'بطاقات Kiwi ومدفوعات المورّدين تتطلب ترخيص مؤسسة دفع (بنك المغرب). معاينة لخارطة الطريق، لا معاملات حقيقية هنا.' },
    inLbl:    { fr: 'Encaissé ce mois', en: 'Collected this month', ar: 'المحصّل · هذا الشهر' },
    outLbl:   { fr: 'Dépensé ce mois', en: 'Spent this month', ar: 'المصروف · هذا الشهر' },
    netLbl:   { fr: 'Net', en: 'Net', ar: 'الصافي' },
    budgetLbl:{ fr: 'Budget mensuel', en: 'Monthly budget', ar: 'الميزانية الشهرية' },
    budgetOf: { fr: 'utilisés sur', en: 'used of', ar: 'مستعمل من' },
    cardsH:   { fr: 'Cartes Kiwi', en: 'Kiwi cards', ar: 'بطاقات Kiwi' },
    newCard:  { fr: 'Nouvelle carte', en: 'New card', ar: 'بطاقة جديدة' },
    perMonth: { fr: '/ mois', en: '/ mo', ar: '/ شهر' },
    unlimited:{ fr: 'Plafond libre', en: 'No limit', ar: 'بدون حدّ' },
    active:   { fr: 'Active', en: 'Active', ar: 'مفعّلة' },
    frozen:   { fr: 'Gelée', en: 'Frozen', ar: 'مجمّدة' },
    virtual:  { fr: 'Virtuelle', en: 'Virtual', ar: 'افتراضية' },
    physical: { fr: 'Physique', en: 'Physical', ar: 'مادية' },
    freeze:   { fr: 'Geler', en: 'Freeze', ar: 'تجميد' },
    unfreeze: { fr: 'Réactiver', en: 'Unfreeze', ar: 'إعادة تفعيل' },
    apprH:    { fr: 'À approuver', en: 'To approve', ar: 'بانتظار الموافقة' },
    apprNone: { fr: 'Rien à approuver, tout est à jour.', en: 'Nothing to approve, all clear.', ar: 'لا شيء للموافقة، كل شيء محدّث.' },
    receipt:  { fr: 'justificatif', en: 'receipt', ar: 'وصل' },
    noReceipt:{ fr: 'justificatif manquant', en: 'receipt missing', ar: 'وصل ناقص' },
    approve:  { fr: 'Approuver', en: 'Approve', ar: 'موافقة' },
    refuse:   { fr: 'Refuser', en: 'Refuse', ar: 'رفض' },
    budgetsH: { fr: 'Budgets par catégorie', en: 'Budgets by category', ar: 'الميزانيات حسب الفئة' },
    feedH:    { fr: 'Dépenses récentes', en: 'Recent spend', ar: 'المصاريف الأخيرة' },
    suppH:    { fr: 'Factures fournisseurs à payer', en: 'Supplier bills to pay', ar: 'فواتير المورّدين' },
    due:      { fr: 'échéance', en: 'due', ar: 'الاستحقاق' },
    pay:      { fr: 'Payer', en: 'Pay', ar: 'دفع' },
    auto:     { fr: 'auto', en: 'auto', ar: 'تلقائي' },
    tApproved:{ fr: 'Dépense approuvée', en: 'Expense approved', ar: 'تمت الموافقة' },
    tApprDesc:{ fr: 'Le montant est imputé au budget de la catégorie et exporté pour le comptable.', en: 'Booked to the category budget and exported for the accountant.', ar: 'تم تسجيله في ميزانية الفئة وتصديره للمحاسب.' },
    tRefused: { fr: 'Dépense refusée', en: 'Expense refused', ar: 'تم رفض المصروف' },
    tRefDesc: { fr: 'L\'employé est notifié par WhatsApp avec le motif.', en: 'The employee is notified on WhatsApp with the reason.', ar: 'يُخطر الموظف عبر واتساب بالسبب.' },
    tFrozen:  { fr: 'Carte gelée', en: 'Card frozen', ar: 'تم تجميد البطاقة' },
    tFrozenD: { fr: 'Plus aucune dépense ne passe tant qu\'elle reste gelée.', en: 'No spend goes through while it stays frozen.', ar: 'لن تمرّ أي مصاريف ما دامت مجمّدة.' },
    tUnfroze: { fr: 'Carte réactivée', en: 'Card reactivated', ar: 'تمت إعادة تفعيل البطاقة' },
    tUnfrozeD:{ fr: 'L\'équipe peut de nouveau l\'utiliser dans sa limite.', en: 'The team can use it again within its limit.', ar: 'يمكن للفريق استعمالها من جديد ضمن حدّها.' },
    tPaid:    { fr: 'Virement programmé', en: 'Transfer scheduled', ar: 'تمت برمجة التحويل' },
    tPaidD:   { fr: 'Le fournisseur reçoit le règlement à l\'échéance, rapproché automatiquement.', en: 'The supplier is paid on the due date, auto-reconciled.', ar: 'يُدفع للمورّد عند الاستحقاق، تتم المطابقة تلقائيًا.' },
    tNewCard: { fr: 'Carte émise', en: 'Card issued', ar: 'تم إصدار البطاقة' },
    tNewCardD:{ fr: 'Carte virtuelle prête, partagée par WhatsApp, active dans sa limite.', en: 'Virtual card ready, shared on WhatsApp, live within its limit.', ar: 'بطاقة افتراضية جاهزة، تُشارك عبر واتساب، مفعّلة ضمن حدّها.' },
    ncTag:    { fr: 'NOUVELLE CARTE', en: 'NEW CARD', ar: 'بطاقة جديدة' },
    ncTitle:  { fr: 'Émettre une carte Kiwi', en: 'Issue a Kiwi card', ar: 'إصدار بطاقة Kiwi' },
    ncDesc:   { fr: 'Carte virtuelle instantanée, partagée à l\'employé par WhatsApp.', en: 'Instant virtual card, shared to the employee on WhatsApp.', ar: 'بطاقة افتراضية فورية، تُشارك للموظف عبر واتساب.' },
    ncHolder: { fr: 'Titulaire', en: 'Holder', ar: 'الحامل' },
    ncLimit:  { fr: 'Plafond mensuel (MAD)', en: 'Monthly limit (MAD)', ar: 'الحدّ الشهري (درهم)' },
    ncCat:    { fr: 'Catégorie autorisée', en: 'Allowed category', ar: 'الفئة المسموحة' },
    ncIssue:  { fr: 'Émettre la carte', en: 'Issue card', ar: 'إصدار البطاقة' },
    cancel:   { fr: 'Annuler', en: 'Cancel', ar: 'إلغاء' },
    // Ultra · cross-site portfolio (fusion view)
    uTitle:   { fr: 'Dépenses · portefeuille', en: 'Spend · portfolio', ar: 'المصاريف · المحفظة' },
    uSub:     { fr: '3 établissements', en: '3 venues', ar: '3 منشآت' },
    uBadge:   { fr: 'Exclusif Ultra', en: 'Ultra exclusive', ar: 'حصري ألترا' },
    uBadgeMsg:{ fr: 'Une seule boîte d\'approbation et un seul net pour vos 3 établissements. Le contrôle des sorties à l\'échelle du portefeuille, réservé au palier Ultra (1 499 MAD/mois).',
                en: 'One approval inbox and one net across your 3 venues. Portfolio-wide outflow control, Ultra tier only (1,499 MAD/mo).',
                ar: 'صندوق موافقة واحد وصافٍ واحد لمنشآتك الثلاث. التحكّم في المصاريف على مستوى المحفظة، حصري لباقة ألترا (1,499 درهم/شهر).' },
    uInLbl:   { fr: 'Encaissé · 3 sites', en: 'Collected · 3 venues', ar: 'المحصّل · 3 مواقع' },
    uOutLbl:  { fr: 'Dépensé · 3 sites', en: 'Spent · 3 venues', ar: 'المصروف · 3 مواقع' },
    uNetLbl:  { fr: 'Net consolidé', en: 'Consolidated net', ar: 'الصافي الموحّد' },
    uSitesH:  { fr: 'Sorties par établissement', en: 'Outflow by venue', ar: 'المصاريف حسب المنشأة' },
    uInboxH:  { fr: 'À approuver · tous sites', en: 'To approve · all venues', ar: 'بانتظار الموافقة · كل المواقع' },
    uBudH:    { fr: 'Budgets consolidés', en: 'Consolidated budgets', ar: 'الميزانيات الموحّدة' },
    uOpen:    { fr: 'Ouvrir', en: 'Open', ar: 'فتح' },
    uShare:   { fr: 'des sorties', en: 'of outflow', ar: 'من المصاريف' },
    cardsWord:{ fr: 'cartes', en: 'cards', ar: 'بطاقات' },
    // starter (custom venue)
    stTitle:  { fr: 'Dépenses · prévu avec Kiwi Pay', en: 'Spending · planned with Kiwi Pay', ar: 'المصاريف · مخطّط مع Kiwi Pay' },
    stMsg:    { fr: 'Kiwi Pay n\'est pas encore disponible : aucune carte n\'est émise et aucune dépense ne passe par Kiwi aujourd\'hui. Voici ce que cette page fera quand il le sera.',
                en: 'Kiwi Pay is not available yet: no cards are issued and no spending goes through Kiwi today. Here is what this page will do once it is.',
                ar: 'Kiwi Pay غير متاح بعد: لا تُصدر أي بطاقة ولا يمرّ أي مصروف عبر Kiwi اليوم. هذا ما ستقوم به هذه الصفحة عند إطلاقه.' },
    stB1:     { fr: 'Cartes équipe avec plafond et catégorie', en: 'Team cards with a limit and category', ar: 'بطاقات للفريق بحدّ وفئة' },
    stB2:     { fr: 'Approbation avant chaque dépense', en: 'Approval before each expense', ar: 'موافقة قبل كل مصروف' },
    stB3:     { fr: 'Factures fournisseurs et export comptable', en: 'Supplier bills and accounting export', ar: 'فواتير المورّدين والتصدير المحاسبي' },
    realSuppH:{ fr: 'Ce que vous devez à vos fournisseurs', en: 'What you owe your suppliers', ar: 'شنو عليك للموردين' },
    realAll:  { fr: 'Tous les fournisseurs', en: 'All suppliers', ar: 'جميع الموردين' },
    realNone: { fr: 'Vous ne devez rien à vos fournisseurs.', en: 'You owe your suppliers nothing.', ar: 'ما عليك والو للموردين.' },
    realOld:  { fr: 'plus ancien', en: 'oldest', ar: 'الأقدم' },
    stFoot:   { fr: 'Pas encore disponible. Rien n\'est à configurer ici pour l\'instant.', en: 'Not available yet. Nothing to set up here for now.', ar: 'غير متاح بعد. لا شيء لإعداده هنا حالياً.' },
  };

  const CAT = {
    achats:  { fr: 'Achats marchandises', en: 'Goods & supplies', ar: 'مشتريات البضائع' },
    salaire: { fr: 'Salaires',            en: 'Payroll',          ar: 'الأجور' },
    energie: { fr: 'Énergie & eau',       en: 'Energy & water',   ar: 'الطاقة والماء' },
    loyer:   { fr: 'Loyer',               en: 'Rent',             ar: 'الكراء' },
    maint:   { fr: 'Maintenance',         en: 'Maintenance',      ar: 'الصيانة' },
    telecom: { fr: 'Télécom',             en: 'Telecom',          ar: 'الاتصالات' },
    market:  { fr: 'Marketing',           en: 'Marketing',        ar: 'التسويق' },
    menage:  { fr: 'Entretien',           en: 'Cleaning',         ar: 'النظافة' },
  };

  /* ─────────────── DEMO STATE (Café Atlas) ─────────────── */
  const REV_MONTH = 248600, BUDGET = 95000;
  let cards, pending, suppliers;
  function seed() {
    cards = [
      { id: 'c1', who: 'Hamid Jelloul', role: { fr: 'Chef de cuisine', en: 'Head chef', ar: 'رئيس المطبخ' }, av: 'HJ', cat: 'achats', limit: 12000, used: 8420, kind: 'virtual', frozen: false, hue: 'var(--atlas)' },
      { id: 'c2', who: 'Fatima Khalki', role: { fr: 'Responsable bar', en: 'Bar lead', ar: 'مسؤولة البار' }, av: 'FK', cat: 'achats', limit: 6000, used: 3180, kind: 'physical', frozen: false, hue: 'var(--riad)' },
      { id: 'c3', who: 'Rachid Benhima', role: { fr: 'Propriétaire', en: 'Owner', ar: 'المالك' }, av: 'RB', cat: null, limit: 0, used: 41200, kind: 'physical', frozen: false, hue: '#1f6f53' },
      { id: 'c4', who: 'Salma Ait', role: { fr: 'Entretien', en: 'Cleaning', ar: 'النظافة' }, av: 'SA', cat: 'menage', limit: 2000, used: 1760, kind: 'virtual', frozen: true, hue: 'var(--n-500)' },
    ];
    pending = [
      { id: 'p1', who: 'Hamid Jelloul', av: 'HJ', merchant: 'Métro Cash & Carry', cat: 'achats', amount: 2340, receipt: true },
      { id: 'p2', who: 'Fatima Khalki', av: 'FK', merchant: 'Sidi Ali (eau)', cat: 'achats', amount: 880, receipt: true },
      { id: 'p3', who: 'Salma Ait', av: 'SA', merchant: 'Produits ménagers', cat: 'menage', amount: 1240, receipt: false },
    ];
    suppliers = [
      { id: 's1', name: 'Atlas Coffee Roasters', cat: 'achats', days: 3, amount: 8600 },
      { id: 's2', name: 'Distrib Frais SARL', cat: 'achats', days: 7, amount: 4200 },
    ];
  }
  seed();

  const budgets = [
    { cat: 'achats',  spent: 42000, cap: 50000 },
    { cat: 'salaire', spent: 28000, cap: 30000 },
    { cat: 'energie', spent: 6800,  cap: 8000 },
    { cat: 'loyer',   spent: 12000, cap: 12000 },
    { cat: 'maint',   spent: 2100,  cap: 4000 },
    { cat: 'market',  spent: 1540,  cap: 3000 },
  ];
  const feed = [
    { t: '14:20', merchant: 'Métro Cash & Carry', cat: 'achats',  who: 'Hamid',  amount: 2340, receipt: true },
    { t: '11:05', merchant: 'Sidi Ali',           cat: 'achats',  who: 'Fatima', amount: 880,  receipt: true },
    { t: '09:30', merchant: 'Lydec',              cat: 'energie', who: null,     amount: 1920, receipt: true },
    { t: 'Hier',  merchant: 'Atelier Salé',       cat: 'achats',  who: 'Hamid',  amount: 1450, receipt: true },
    { t: 'Hier',  merchant: 'Maroc Telecom',      cat: 'telecom', who: null,     amount: 340,  receipt: true },
  ];

  /* ─── ULTRA · cross-site portfolio (fusion view) ───
   * The 1 499 MAD/mois superpower: one owner controls outflow across every
   * établissement from a single screen — one approval inbox, one net. */
  const SITES = [
    { id: 'cafeAtlas',     name: 'Café Atlas',     loc: 'Maarif',    av: 'CA', hue: 'var(--atlas)', rev: 248600, spent: 90440, cards: 4 },
    { id: 'maisonMansour', name: 'Maison Mansour', loc: 'Guéliz',    av: 'MM', hue: 'var(--riad)',  rev: 186200, spent: 71200, cards: 3 },
    { id: 'spaBahia',      name: 'Spa Bahia',      loc: 'Hivernage', av: 'SB', hue: '#1f6f53',      rev: 142800, spent: 58900, cards: 2 },
  ];
  const xbudgets = [
    { cat: 'achats',  spent: 96000, cap: 120000 },
    { cat: 'salaire', spent: 71000, cap: 78000 },
    { cat: 'energie', spent: 18400, cap: 22000 },
    { cat: 'loyer',   spent: 34000, cap: 34000 },
    { cat: 'market',  spent: 6900,  cap: 12000 },
  ];
  let xpending;
  function seedX() {
    xpending = [
      { id: 'x1', site: 'Café Atlas',     who: 'Hamid Jelloul',  av: 'HJ', merchant: 'Métro Cash & Carry',  cat: 'achats', amount: 2340, receipt: true },
      { id: 'x2', site: 'Maison Mansour', who: 'Salma Benani',   av: 'SB', merchant: 'Atelier textile Fès', cat: 'achats', amount: 5600, receipt: true },
      { id: 'x3', site: 'Spa Bahia',      who: 'Yasmine Tahiri', av: 'YT', merchant: 'Huiles & cosmétiques', cat: 'achats', amount: 3120, receipt: false },
      { id: 'x4', site: 'Maison Mansour', who: 'Karim Lahlou',   av: 'KL', merchant: 'Déco vitrine',        cat: 'market', amount: 1850, receipt: true },
    ];
  }
  seedX();

  /* ─────────────── STYLES ─────────────── */
  (function injectCss() {
    const css = `
    .dep-cards { display: grid; grid-template-columns: repeat(auto-fill, minmax(260px, 1fr)); gap: 16px; }
    .dep-tile { display: flex; flex-direction: column; gap: 12px; min-width: 0; }
    .dep-kc { border-radius: 12px; padding: 16px; min-height: 132px; color: #fff; display: flex; flex-direction: column; justify-content: space-between; gap: 14px; }
    .dep-kc.frozen { opacity: .55; }
    .dep-kc-top { display: flex; justify-content: space-between; align-items: flex-start; gap: 10px; }
    .dep-kc-who { font-size: 16px; font-weight: 500; }
    .dep-kc-role, .dep-kc-kind { font-size: 13px; opacity: .8; }
    .dep-kc-amt { font-size: 20px; font-weight: 500; }
    .dep-kc-amt span { font-size: 13px; font-weight: 400; opacity: .8; }
    .dep-bar { height: 6px; border-radius: 3px; background: color-mix(in srgb, currentColor 18%, transparent); overflow: hidden; }
    .dep-bar > i { display: block; height: 100%; width: 0; border-radius: 3px; background: var(--atlas); transition: width .5s ease; }
    .dep-bar > i.warn { background: var(--warn-ink, #8a5a00); }
    .dep-bar > i.full { background: var(--danger, #b3261e); }
    .dep-kc .dep-bar { margin-top: 8px; background: rgba(255,255,255,.25); }
    .dep-kc .dep-bar > i { background: #fff; }
    .dep-tile-foot { display: flex; align-items: center; justify-content: space-between; gap: 10px; }
    .dep-who { display: flex; align-items: center; gap: 12px; min-width: 0; }
    .dep-av { width: 36px; height: 36px; border-radius: 50%; flex: none; display: grid; place-items: center; font-size: 13px; font-weight: 500; color: var(--atlas); background: color-mix(in srgb, var(--atlas) 14%, transparent); }
    .dep-who b { display: block; font-weight: 500; }
    .dep-who small { display: block; font-size: 13px; color: var(--n-500); margin-top: 2px; }
    .dep-rows td.k { white-space: nowrap; }
    .dep-act { display: flex; gap: 8px; justify-content: flex-end; }
    .dep-list { margin: 14px 0 0; padding: 0; list-style: none; display: flex; flex-direction: column; gap: 6px; font-size: 14px; color: var(--n-600); }
    .kpg .kx-empty p + p { margin-top: 8px; }
    @media (min-width: 641px) {
      .dep-rows { width: 100%; border-collapse: collapse; }
      .dep-rows th { padding: 0 12px 10px; text-align: start; font-size: 13px; font-weight: 500; color: var(--n-500); white-space: nowrap; }
      .dep-rows td { padding: 12px; border-top: 1px solid var(--n-100); font-size: 14px; vertical-align: middle; }
      .dep-rows th:first-child, .dep-rows td:first-child { padding-inline-start: 0; }
      .dep-rows th:last-child, .dep-rows td:last-child { padding-inline-end: 0; }
      .dep-rows .dep-meter { min-width: 140px; }
    }
    @media (max-width: 640px) { .dep-rows td.dep-act { order: 9; flex: 0 0 100%; } .dep-rows td.dep-meter { flex: 0 0 100%; min-width: 100%; } }
    @media (prefers-reduced-motion: reduce) { .dep-bar > i { transition: none; } }`;
    const st = document.createElement('style'); st.textContent = css; document.head.appendChild(st);
  })();

  /* ─────────────── ICONS (Material Symbols) ─────────────── */
  const IC = {
    warning: 'M40-120 480-880l440 760H40Zm444-120q17 0 28.5-11.5T524-280q0-17-11.5-28.5T484-320q-17 0-28.5 11.5T444-280q0 17 11.5 28.5T484-240Zm-40-120h80v-200h-80v200Z',
    add: 'M440-440H200v-80h240v-240h80v240h240v80H520v240h-80v-240Z',
    credit_card: 'M880-720v480q0 33-23.5 56.5T800-160H160q-33 0-56.5-23.5T80-240v-480q0-33 23.5-56.5T160-800h640q33 0 56.5 23.5T880-720Zm-720 80h640v-80H160v80Zm0 160v240h640v-240H160Zm0 240v-480 480Z',
  };
  const mi = (n, c) => '<svg viewBox="0 -960 960 960" width="20" height="20" fill="currentColor" aria-hidden="true"' + (c ? ' class="' + c + '"' : '') + '><path d="' + IC[n] + '"/></svg>';

  /* ─────────────── RENDER ─────────────── */
  const initials = (n) => String(n || '').split(/\s+/).map((w) => w[0] || '').join('').slice(0, 2).toUpperCase();
  const fig = (l, v, d) => `<div class="kx-kpi"><div class="l">${esc(l)}</div><div class="v">${v}</div>${d ? `<div class="d">${esc(d)}</div>` : ''}</div>`;
  const money = (n) => `${mad(n)}<span class="u"> MAD</span>`;
  const card = (title, count, inner) => `<section class="kpg-card"><div class="kpg-card-head"><h2>${esc(title)}</h2>${count != null ? `<span>${esc(count)}</span>` : ''}</div>${inner}</section>`;
  const table = (heads, rows) => `<table class="kpg-rows dep-rows"><thead><tr>${heads.map((h) => `<th scope="col">${esc(h)}</th>`).join('')}</tr></thead><tbody>${rows}</tbody></table>`;
  const emptyBox = (title, msg) => `<div class="kx-empty"><h3>${esc(title)}</h3>${msg ? `<p>${esc(msg)}</p>` : ''}</div>`;
  const H = (fr, en, ar) => pick({ fr, en, ar });
  const noticeHtml = (title, msg, warn) => `<div class="kpg-notice${warn ? ' warn' : ''}" data-zone="notice"><i data-icon="warning" aria-hidden="true"></i><div><b>${esc(title)}</b><p>${esc(msg)}</p></div></div>`;
  const shop = (facts) => (window.Kiwi && window.Kiwi.shopLine ? window.Kiwi.shopLine(facts) : facts);
  const pageWrap = (notice, figs, content) => `${notice}${figs ? `<div class="kx-kpi-strip" data-zone="figures">${figs}</div>` : ''}<div data-zone="content">${content}</div>`;

  const approvalRows = (list, withSite) => list.map((p) => `<tr>
      <td data-l="${esc(H('Personne', 'Person', 'الشخص'))}"><span class="dep-who"><span class="dep-av">${esc(p.av)}</span><span><b>${esc(p.who)}</b><small>${esc(p.merchant)}${withSite ? ' · ' + esc(p.site) : ''}</small></span></span></td>
      <td data-l="${esc(H('Catégorie', 'Category', 'الفئة'))}">${esc(pick(CAT[p.cat]))}</td>
      <td data-l="${esc(H('Justificatif', 'Receipt', 'الوصل'))}"><span class="kpg-badge ${p.receipt ? 'good' : 'warn'}">${p.receipt ? pick(T.receipt) : pick(T.noReceipt)}</span></td>
      <td class="k" data-l="${esc(H('Montant', 'Amount', 'المبلغ'))}">${mad(p.amount)} MAD</td>
      <td class="dep-act"><button type="button" class="kb sm" data-action="dep-refuse" data-arg="${p.id}">${pick(T.refuse)}</button><button type="button" class="kb sm" data-action="dep-approve" data-arg="${p.id}">${pick(T.approve)}</button></td>
    </tr>`).join('');
  const approvalHeads = () => [H('Personne', 'Person', 'الشخص'), H('Catégorie', 'Category', 'الفئة'), H('Justificatif', 'Receipt', 'الوصل'), H('Montant', 'Amount', 'المبلغ'), ''];
  const budgetRows = (list) => list.map((b) => {
    const pct = Math.min(100, Math.round((b.spent / b.cap) * 100));
    const cls = pct >= 100 ? 'full' : pct >= 88 ? 'warn' : '';
    return `<tr>
      <td data-l="${esc(H('Catégorie', 'Category', 'الفئة'))}">${esc(pick(CAT[b.cat]))}</td>
      <td class="dep-meter"><div class="dep-bar"><i class="${cls}" data-grow="${pct}%"></i></div></td>
      <td class="k" data-l="${esc(H('Dépensé', 'Spent', 'المصروف'))}">${mad(b.spent)} / ${mad(b.cap)} MAD</td>
      <td data-l="%"><span class="kpg-badge ${cls === 'full' ? 'bad' : cls === 'warn' ? 'warn' : 'good'}">${pct} %</span></td>
    </tr>`;
  }).join('');
  const budgetHeads = () => [H('Catégorie', 'Category', 'الفئة'), H('Utilisé', 'Used', 'المستعمل'), H('Dépensé', 'Spent', 'المصروف'), '%'];

  function bodyHtml() {
    const spent = budgets.reduce((s, b) => s + b.spent, 0);
    const net = REV_MONTH - spent;
    const budgetPct = Math.min(100, Math.round((spent / BUDGET) * 100));
    const figs = fig(pick(T.inLbl), money(REV_MONTH), '') +
      fig(pick(T.outLbl), money(spent), `${budgetPct} % ${pick(T.budgetOf)} ${mad(BUDGET)} MAD`) +
      fig(pick(T.netLbl), '+' + money(net), '');

    const tiles = cards.map((c) => {
      const cap = c.limit ? `${mad(c.limit)} ${pick(T.perMonth)}` : pick(T.unlimited);
      const pct = c.limit ? Math.min(100, Math.round((c.used / c.limit) * 100)) : 36;
      const kind = c.kind === 'virtual' ? pick(T.virtual) : pick(T.physical);
      return `<div class="dep-tile">
        <div class="dep-kc${c.frozen ? ' frozen' : ''}" style="background:linear-gradient(135deg, ${c.hue}, color-mix(in srgb, ${c.hue} 62%, #02261c));">
          <div class="dep-kc-top"><div><div class="dep-kc-who">${esc(c.who)}</div><div class="dep-kc-role">${esc(pick(c.role))}</div></div><span class="dep-kc-kind">${kind}</span></div>
          <div><div class="dep-kc-amt">${mad(c.used)} <span>/ ${cap}</span></div><div class="dep-bar"><i data-grow="${pct}%"></i></div></div>
        </div>
        <div class="dep-tile-foot"><span class="kpg-badge ${c.frozen ? 'neutral' : 'good'}">${c.frozen ? pick(T.frozen) : pick(T.active)}</span><button type="button" class="kb sm" data-action="dep-freeze" data-arg="${c.id}">${c.frozen ? pick(T.unfreeze) : pick(T.freeze)}</button></div>
      </div>`;
    }).join('');

    const appr = pending.length ? table(approvalHeads(), approvalRows(pending, false)) : emptyBox(pick(T.apprNone));
    const feedRows = feed.map((f) => `<tr>
      <td data-l="${esc(H('Heure', 'Time', 'الوقت'))}">${esc(f.t)}</td>
      <td data-l="${esc(H('Marchand', 'Merchant', 'التاجر'))}">${esc(f.merchant)}</td>
      <td data-l="${esc(H('Catégorie', 'Category', 'الفئة'))}">${esc(pick(CAT[f.cat]))}</td>
      <td data-l="${esc(H('Par', 'By', 'بواسطة'))}">${f.who ? esc(f.who) : pick(T.auto)}</td>
      <td class="k" data-l="${esc(H('Montant', 'Amount', 'المبلغ'))}">−${mad(f.amount)} MAD</td></tr>`).join('');
    const suppRows = suppliers.map((s) => `<tr>
      <td data-l="${esc(H('Fournisseur', 'Supplier', 'المورّد'))}">${esc(s.name)}</td>
      <td data-l="${esc(H('Catégorie', 'Category', 'الفئة'))}">${esc(pick(CAT[s.cat]))}</td>
      <td data-l="${esc(H('Échéance', 'Due', 'الاستحقاق'))}"><span class="kpg-badge ${s.days <= 3 ? 'warn' : 'neutral'}">${s.days} j</span></td>
      <td class="k" data-l="${esc(H('Montant', 'Amount', 'المبلغ'))}">${mad(s.amount)} MAD</td>
      <td class="dep-act"><button type="button" class="kb sm" data-action="dep-pay" data-arg="${s.id}">${pick(T.pay)}</button></td></tr>`).join('');

    return pageWrap(
      noticeHtml(pick(T.phase), pick(T.phaseMsg), false), figs,
      card(pick(T.cardsH), cards.length, `<div class="dep-cards">${tiles}</div>`) +
      card(pick(T.apprH), pending.length || null, appr) +
      card(pick(T.budgetsH), null, table(budgetHeads(), budgetRows(budgets))) +
      card(pick(T.feedH), null, table([H('Heure', 'Time', 'الوقت'), H('Marchand', 'Merchant', 'التاجر'), H('Catégorie', 'Category', 'الفئة'), H('Par', 'By', 'بواسطة'), H('Montant', 'Amount', 'المبلغ')], feedRows)) +
      card(pick(T.suppH), suppliers.length || null, suppliers.length ? table([H('Fournisseur', 'Supplier', 'المورّد'), H('Catégorie', 'Category', 'الفئة'), H('Échéance', 'Due', 'الاستحقاق'), H('Montant', 'Amount', 'المبلغ'), ''], suppRows) : emptyBox(pick(T.apprNone)))
    );
  }

  function fusionBodyHtml() {
    const totIn = SITES.reduce((s, x) => s + x.rev, 0);
    const totOut = SITES.reduce((s, x) => s + x.spent, 0);
    const figs = fig(pick(T.uInLbl), money(totIn), '') + fig(pick(T.uOutLbl), money(totOut), '') + fig(pick(T.uNetLbl), '+' + money(totIn - totOut), '');
    const siteRows = SITES.map((x) => {
      const shareOut = Math.round((x.spent / totOut) * 100);
      const outRatio = Math.round((x.spent / x.rev) * 100);
      return `<tr>
        <td data-l="${esc(H('Établissement', 'Venue', 'المنشأة'))}"><span class="dep-who"><span class="dep-av">${esc(x.av)}</span><span><b>${esc(x.name)}</b><small>${esc(x.loc)} · ${x.cards} ${pick(T.cardsWord)}</small></span></span></td>
        <td class="k" data-l="${esc(H('Encaissé', 'Collected', 'المحصّل'))}">${mad(x.rev)} MAD</td>
        <td class="dep-meter"><div class="dep-bar"><i data-grow="${outRatio}%"></i></div></td>
        <td class="k" data-l="${esc(H('Dépensé', 'Spent', 'المصروف'))}">${mad(x.spent)} MAD</td>
        <td class="k" data-l="${esc(pick(T.netLbl))}">+${mad(x.rev - x.spent)} MAD</td>
        <td data-l="${esc(pick(T.uShare))}"><span class="kpg-badge neutral">${shareOut} %</span></td>
        <td class="dep-act"><button type="button" class="kb sm" data-action="dep-site" data-arg="${x.id}">${pick(T.uOpen)}</button></td></tr>`;
    }).join('');
    const inbox = xpending.length ? table(approvalHeads(), approvalRows(xpending, true)) : emptyBox(pick(T.apprNone));
    return pageWrap(
      noticeHtml(pick(T.uBadge), pick(T.uBadgeMsg), false), figs,
      card(pick(T.uSitesH), SITES.length, table([H('Établissement', 'Venue', 'المنشأة'), H('Encaissé', 'Collected', 'المحصّل'), '', H('Dépensé', 'Spent', 'المصروف'), pick(T.netLbl), pick(T.uShare), ''], siteRows)) +
      card(pick(T.uInboxH), xpending.length || null, inbox) +
      card(pick(T.uBudH), null, table(budgetHeads(), budgetRows(xbudgets)))
    );
  }

  /* Un point, pas une coche : ces lignes décrivent ce qui n'existe pas encore. */
  function starterHtml() {
    const rows = [T.stB1, T.stB2, T.stB3].map((b) => `<li>${esc(pick(b))}</li>`).join('');
    return `<section class="kpg-card"><div class="kx-empty"><span class="ico">${mi('credit_card')}</span><h3>${esc(pick(T.stTitle))}</h3><p>${esc(pick(T.stMsg))}</p><ul class="dep-list">${rows}</ul><p>${esc(pick(T.stFoot))}</p></div></section>`;
  }

  /* Compte réel : les vraies factures fournisseurs, depuis le grand livre
   * (/api/suppliers, functions/api/_ledger.js). « Payer » ouvre la saisie du
   * paiement de la page Fournisseurs (assets/pages-pro/suppliers.js). */
  function realSuppliersHtml() {
    return `<section class="kpg-card" data-dep-real-supp><div class="kpg-card-head"><h2>${esc(pick(T.realSuppH))}</h2><button type="button" class="kb sm" data-action="nav-fournisseurs">${esc(pick(T.realAll))}</button></div>
      <div data-dep-real-list></div></section>`;
  }
  async function fillRealSuppliers(root) {
    const host = root && typeof root.querySelector === 'function' && root.querySelector('[data-dep-real-list]');
    if (!host || !handlers['sup-owed']) return;
    try {
      const L = H;
      /* La page Fournisseurs (chargée à la demande) lit le grand livre. */
      const owed = await handlers['sup-owed']();
      if (!Array.isArray(owed)) throw new Error('unavailable');
      host.innerHTML = owed.length ? table([L('Fournisseur', 'Supplier', 'المورّد'), pick(T.realOld), L('Montant', 'Amount', 'المبلغ'), ''], owed.map((x) => `<tr>
          <td data-l="${esc(L('Fournisseur', 'Supplier', 'المورّد'))}">${esc(x.name)}</td>
          <td data-l="${esc(pick(T.realOld))}">${x.ageing && x.ageing.oldestDays ? `<span class="kpg-badge ${x.ageing.oldestDays > 60 ? 'warn' : 'neutral'}">${x.ageing.oldestDays} ${L('j', 'd', 'يوم')}</span>` : '<span class="z"></span>'}</td>
          <td class="k" data-l="${esc(L('Montant', 'Amount', 'المبلغ'))}">${mad(x.balanceCents / 100)} MAD</td>
          <td class="dep-act"><button type="button" class="kb sm" data-action="sup-pay" data-arg="${esc(x.id)}">${pick(T.pay)}</button></td></tr>`).join('')) : emptyBox(pick(T.realNone));
    } catch (_) {
      const card = root.querySelector('[data-dep-real-supp]');
      if (card) card.remove();
    }
  }

  function growBars(host) {
    if (!host) return;
    const els = host.querySelectorAll('[data-grow]');
    const reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduce) { els.forEach((e) => { e.style.width = e.dataset.grow; }); return; }
    const apply = () => els.forEach((e) => { e.style.width = e.dataset.grow; });
    requestAnimationFrame(() => requestAnimationFrame(apply));
    setTimeout(apply, 420);
  }

  function render() {
    const KV = window.KiwiVenue;
    const custom = !!(KV && KV.isCustom && KV.isCustom());
    /* A REAL session (hosted, signed-in merchant, operator-scoped client, or a
     * custom venue) must never see the Café Atlas demo cards (Rachid Benhima,
     * Salma Ait, Métro Cash…). Mirror finance.js/accounting.js which gate on
     * isReal() || isCustom(); depenses previously checked isCustom() only, so a
     * hosted / signed-in merchant on a non-custom venue fell through to bodyHtml(). */
    const real = custom || !!(window.KiwiEnv && window.KiwiEnv.isReal && window.KiwiEnv.isReal());
    /* Portfolio (fusion) venue → the consolidated Ultra view. A custom venue
     * is never the fusion demo, so custom wins the branch. */
    const fusion = !custom && !!(KV && KV.getVenue && KV.getVenue() === 'fusion');
    const demo = !real && !fusion;
    const sub = real ? shop(H('compte en démarrage', 'account starting up', 'الحساب في البداية'))
      : fusion ? shop(pick(T.uSub))
      : shop(`${cards.length} ${pick(T.cardsWord)} · ${pending.length} ${H('à approuver', 'to approve', 'بانتظار الموافقة')}`);
    const r = window.Kiwi.appPage('depenses', {
      title: fusion && !real ? pick(T.uTitle) : pick(T.title),
      subtitle: sub,
      actions: demo ? `<button type="button" class="kb atlas" data-action="dep-new-card">${mi('add')}${esc(pick(T.newCard))}</button>` : '',
      body: real ? pageWrap('', '', realSuppliersHtml() + starterHtml()) : fusion ? fusionBodyHtml() : bodyHtml(),
    });
    if (real) fillRealSuppliers(r && r.el ? r.el : document.querySelector('.dash-genpage'));
    if (!real && r && r.el) growBars(r.el);
  }

  handlers['nav-depenses'] = render;
  /* « Pour vous » opportunity card + any other in-page CTA opens the page. */
  handlers['open-depenses'] = render;

  /* ─────────────── ACTIONS ─────────────── */
  handlers['dep-freeze'] = (_el, id) => {
    const c = cards.find((x) => x.id === id); if (!c) return;
    c.frozen = !c.frozen;
    render();
    toast(c.frozen ? pick(T.tFrozen) : pick(T.tUnfroze), { type: c.frozen ? 'warn' : 'success', desc: c.frozen ? pick(T.tFrozenD) : pick(T.tUnfrozeD) });
  };
  /* x-prefixed ids belong to the cross-site (fusion) approval inbox. */
  handlers['dep-approve'] = (_el, id) => {
    if (id && id.charAt(0) === 'x') {
      if (!xpending.some((x) => x.id === id)) return;
      xpending = xpending.filter((x) => x.id !== id);
      render();
      toast(pick(T.tApproved), { type: 'success', desc: pick(T.tApprDesc) });
      return;
    }
    const p = pending.find((x) => x.id === id); if (!p) return;
    pending = pending.filter((x) => x.id !== id);
    render();
    toast(pick(T.tApproved), { type: 'success', desc: pick(T.tApprDesc) });
  };
  handlers['dep-refuse'] = (_el, id) => {
    if (id && id.charAt(0) === 'x') {
      if (!xpending.some((x) => x.id === id)) return;
      xpending = xpending.filter((x) => x.id !== id);
      render();
      toast(pick(T.tRefused), { type: 'warn', desc: pick(T.tRefDesc) });
      return;
    }
    const p = pending.find((x) => x.id === id); if (!p) return;
    pending = pending.filter((x) => x.id !== id);
    render();
    toast(pick(T.tRefused), { type: 'warn', desc: pick(T.tRefDesc) });
  };
  /* Drill into one établissement from the portfolio view — switching the
   * venue exits fusion; the venue subscriber below repaints this page. */
  handlers['dep-site'] = (_el, id) => {
    if (window.KiwiVenue && window.KiwiVenue.setVenue) window.KiwiVenue.setVenue(id);
    else render();
  };
  handlers['dep-pay'] = (_el, id) => {
    const s = suppliers.find((x) => x.id === id); if (!s) return;
    suppliers = suppliers.filter((x) => x.id !== id);
    render();
    toast(pick(T.tPaid), { type: 'success', desc: pick(T.tPaidD) });
  };
  handlers['dep-new-card'] = () => {
    const catOpts = Object.keys(CAT).map((k) => `<option value="${k}">${esc(pick(CAT[k]))}</option>`).join('');
    const m = modal({
      tag: pick(T.ncTag), title: pick(T.ncTitle), desc: pick(T.ncDesc), width: 460,
      body: `
        <div class="kf-group"><label class="kf-label">${pick(T.ncHolder)}</label>
          <input class="kf-input" data-nc="who" placeholder="${lang() === 'ar' ? 'الاسم الكامل' : lang() === 'en' ? 'Full name' : 'Nom complet'}"></div>
        <div class="kf-row">
          <div class="kf-group"><label class="kf-label">${pick(T.ncLimit)}</label>
            <input class="kf-input" data-nc="limit" inputmode="numeric" placeholder="5 000" style="font-family:var(--mono);"></div>
          <div class="kf-group"><label class="kf-label">${pick(T.ncCat)}</label>
            <select class="kf-input" data-nc="cat">${catOpts}</select></div>
        </div>
        <div style="display:flex;justify-content:flex-end;gap:10px;margin-top:18px;">
          <button class="kb ghost" data-close>${pick(T.cancel)}</button>
          <button class="kb atlas" data-nc-issue>${pick(T.ncIssue)}</button>
        </div>`,
    });
    const root = m.el;
    root.querySelector('[data-nc-issue]').onclick = () => {
      const who = (root.querySelector('[data-nc="who"]').value || '').trim() || (lang() === 'ar' ? 'موظف' : lang() === 'en' ? 'Teammate' : 'Employé');
      const limit = parseInt((root.querySelector('[data-nc="limit"]').value || '').replace(/\D/g, ''), 10) || 5000;
      const cat = root.querySelector('[data-nc="cat"]').value;
      const initials = who.split(/\s+/).map((w) => w[0]).join('').slice(0, 2).toUpperCase() || 'KP';
      cards.push({ id: 'c' + (cards.length + 1) + Date.now().toString(36).slice(-3), who, role: { fr: 'Équipe', en: 'Team', ar: 'الفريق' }, av: initials, cat, limit, used: 0, kind: 'virtual', frozen: false, hue: 'var(--atlas)' });
      m.close();
      render();
      confetti && confetti();
      toast(pick(T.tNewCard), { type: 'success', desc: pick(T.tNewCardD) });
    };
  };

  /* Re-render on language change while the page is open. */
  window.addEventListener('kiwi:langchange', () => {
    if (window.Kiwi && window.Kiwi.activePage === 'depenses') render();
  });

  /* Re-render when the venue changes while the page is open — so picking
   * « Go Ultra » (→ fusion) or drilling into a site repaints in place.
   * KiwiVenue may not exist yet at module load; retry until it does. */
  (function hookVenue() {
    if (window.KiwiVenue && window.KiwiVenue.subscribe) {
      window.KiwiVenue.subscribe(() => {
        if (window.Kiwi && window.Kiwi.activePage === 'depenses') render();
      });
    } else { setTimeout(hookVenue, 50); }
  })();
})();
