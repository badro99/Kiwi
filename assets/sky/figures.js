/* Kiwi · the figures under the sky answer where they stand (the owner's partner, 29 Dec 2026: « what a client will need »).
 * Two are added to the shipped ones: what is left once everything is paid, and the time an order spends in the kitchen.
 * Each opens under its own row and says what it is made of. Nothing is worked out here that a page does not already say:
 * what is left is « Marge réelle » (KiwiMarge.collect), the kitchen and the dishes are the reports, the rest is a sum of
 * the shop's own tickets. */
(function () {
  'use strict';
  const root = document.documentElement; if (!root.hasAttribute('data-sky') || root.classList.contains('kiwi-native')) return;
  const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)], calm = matchMedia('(prefers-reduced-motion: reduce)');
  const W = {
    fr: { kept: 'Il vous reste', miss: 'Il vous manque', of: '{p} % de vos ventes', pay: 'pour tout payer', noSold: 'Aucune vente', few: 'À chiffrer', fewS: 'Ajoutez vos prix d’achat', before: 'Avant {x}', wages: 'salaires', rent: 'loyer et charges', both: 'salaires et loyer', kit: 'Temps en cuisine', min: 'min', s: 's',
      per100: 'Sur 100 MAD vendus, il vous en reste {p}.', per0: 'Il manque {v} pour tout payer.', paid: 'Le loyer et les salaires du jour sont payés depuis {h} h.', paidY: 'Le loyer et les salaires du jour étaient payés à {h} h.', short: 'Encore {v} à gagner pour payer le loyer et les salaires du jour.', perD: 'Soit {v} par jour.', noPay: 'Ajoutez vos salaires et votre loyer : ce qui reste sera juste.', noCost: 'Le prix d’achat est connu sur {p} % de vos ventes. Au-delà de la moitié, Kiwi vous dit ce qui reste.',
      sold: 'Vendu', goods: 'Marchandise', losses: 'Pertes', com: 'Commissions', pack: 'Emballages', vat: 'TVA à reverser', labour: 'Salaires', fixed: 'Loyer et charges', other: 'Autres dépenses', soFar: 'à cette heure',
      peak: 'L’heure la plus chargée : {h} h, {n} commandes.', peakN: 'C’est vers {h} h que vous en servez le plus.', ref0: 'Aucun remboursement.', ref1: '1 remboursement, {v}.', ref: '{n} remboursements, {v}.', big: 'La plus grosse commande : {v}.', items: '{n} articles par commande en moyenne.',
      m100: 'Sur 100 MAD hors taxes, {p} partent en marchandise.', best: 'Ce qui vous rapporte le plus', slow: 'L’heure la plus lente : {h} h, {m}.', wait: 'Une commande prête attend {m} avant de partir.', noWait: 'Le temps est connu sur {n} commandes.', made: 'Préparation, puis attente', cook: '{m} en cuisine', then: '{m} d’attente',
      gLeft: 'Encore {v} pour l’atteindre.', gOver: 'Atteint, et dépassé de {v}.', gSug: 'Kiwi le propose d’après vos quatre dernières semaines.', g7: 'Atteint {n} jours sur les {k} derniers.', gSet: 'Changer l’objectif', gNew: 'Fixer un objectif', gNone: 'Fixez un objectif : la barre se remplit à chaque vente.', gAsk: 'Ventes visées par jour', save: 'Enregistrer', today: 'Aujourd’hui',
      toMarge: 'Voir la marge réelle', toExp: 'Ajouter mes charges', toMenu: 'Ajouter mes prix d’achat', toOrders: 'Voir les commandes', toBig: 'Ouvrir cette commande', toMenuA: 'Analyser le menu', toGoods: 'Voir tous les articles', toKit: 'Voir le rapport de cuisine', x: 'Fermer', n: '{n}', load: 'Lecture de vos ventes' },
    en: { kept: 'What you keep', miss: 'You are short', of: '{p}% of your sales', pay: 'to pay everything', noSold: 'No sale', few: 'Costs needed', fewS: 'Add your purchase prices', before: 'Before {x}', wages: 'wages', rent: 'rent and bills', both: 'wages and rent', kit: 'Time in the kitchen', min: 'min', s: 's',
      per100: 'Out of every 100 MAD sold, you keep {p}.', per0: '{v} missing to pay everything.', paid: 'Today’s rent and wages have been paid since {h}:00.', paidY: 'The day’s rent and wages were paid by {h}:00.', short: '{v} more to earn to pay today’s rent and wages.', perD: 'That is {v} a day.', noPay: 'Add your wages and your rent: what you keep will be right.', noCost: 'The purchase price is known on {p}% of your sales. Past half, Kiwi tells you what you keep.',
      sold: 'Sold', goods: 'Goods', losses: 'Losses', com: 'Commissions', pack: 'Packaging', vat: 'VAT to hand over', labour: 'Wages', fixed: 'Rent and bills', other: 'Other expenses', soFar: 'so far',
      peak: 'The busiest hour: {h}:00, {n} orders.', peakN: 'You serve the most around {h}:00.', ref0: 'No refund.', ref1: '1 refund, {v}.', ref: '{n} refunds, {v}.', big: 'The largest order: {v}.', items: '{n} items per order on average.',
      m100: 'Out of every 100 MAD before tax, {p} go to goods.', best: 'What earns you the most', slow: 'The slowest hour: {h}:00, {m}.', wait: 'A ready order waits {m} before it leaves.', noWait: 'The time is known on {n} orders.', made: 'Preparing, then waiting', cook: '{m} in the kitchen', then: '{m} waiting',
      gLeft: '{v} more to reach it.', gOver: 'Reached, and beaten by {v}.', gSug: 'Kiwi suggests it from your last four weeks.', g7: 'Reached on {n} of the last {k} days.', gSet: 'Change the goal', gNew: 'Set a goal', gNone: 'Set a goal: the bar fills with every sale.', gAsk: 'Sales wanted per day', save: 'Save', today: 'Today',
      toMarge: 'See the real margin', toExp: 'Add my fixed costs', toMenu: 'Add my purchase prices', toOrders: 'See the orders', toBig: 'Open this order', toMenuA: 'Analyse the menu', toGoods: 'See every item', toKit: 'See the kitchen report', x: 'Close', n: '{n}', load: 'Reading your sales' },
    ar: { kept: 'يبقى لك', miss: 'ينقصك', of: '{p}% من مبيعاتك', pay: 'لدفع كل شيء', noSold: 'لا مبيعات', few: 'ينقص الثمن', fewS: 'أضف أثمنة الشراء', before: 'قبل {x}', wages: 'الأجور', rent: 'الكراء والمصاريف', both: 'الأجور والكراء', kit: 'الوقت في المطبخ', min: 'د', s: 'ث',
      per100: 'من كل 100 درهم مبيعة، يبقى لك {p}.', per0: 'ينقصك {v} لدفع كل شيء.', paid: 'كراء اليوم وأجوره مدفوعة منذ {h}:00.', paidY: 'كان كراء اليوم وأجوره مدفوعة في {h}:00.', short: 'يبقى أن تربح {v} لدفع كراء اليوم وأجوره.', perD: 'أي {v} في اليوم.', noPay: 'أضف الأجور والكراء: سيصبح ما يبقى لك دقيقًا.', noCost: 'ثمن الشراء معروف في {p}% من مبيعاتك. بعد النصف، يخبرك كيوي بما يبقى لك.',
      sold: 'المبيعات', goods: 'السلعة', losses: 'الخسائر', com: 'العمولات', pack: 'التغليف', vat: 'الضريبة المستحقة', labour: 'الأجور', fixed: 'الكراء والمصاريف', other: 'مصاريف أخرى', soFar: 'إلى الآن',
      peak: 'الساعة الأكثر ازدحامًا: {h}:00، الطلبات: {n}.', peakN: 'أكثر طلباتك تكون حوالي {h}:00.', ref0: 'لا توجد مبالغ مستردة.', ref1: 'استرداد واحد، {v}.', ref: 'المبالغ المستردة: {n}، {v}.', big: 'أكبر طلب: {v}.', items: 'متوسط المنتجات في الطلب: {n}.',
      m100: 'من كل 100 درهم دون ضريبة، تذهب {p} إلى السلعة.', best: 'ما يربحك أكثر', slow: 'أبطأ ساعة: {h}:00، {m}.', wait: 'ينتظر الطلب الجاهز {m} قبل أن يخرج.', noWait: 'الوقت معروف في الطلبات: {n}.', made: 'التحضير ثم الانتظار', cook: '{m} في المطبخ', then: '{m} انتظار',
      gLeft: 'يبقى {v} لبلوغه.', gOver: 'تم بلوغه وتجاوزه بـ {v}.', gSug: 'يقترحه كيوي حسب أسابيعك الأربعة الأخيرة.', g7: 'تم بلوغه في {n} من آخر {k} أيام.', gSet: 'تغيير الهدف', gNew: 'حدّد هدفًا', gNone: 'حدّد هدفًا: يمتلئ الشريط مع كل عملية بيع.', gAsk: 'المبيعات المستهدفة في اليوم', save: 'حفظ', today: 'اليوم',
      toMarge: 'عرض الهامش الحقيقي', toExp: 'إضافة المصاريف', toMenu: 'إضافة أثمنة الشراء', toOrders: 'عرض الطلبات', toBig: 'فتح هذا الطلب', toMenuA: 'تحليل القائمة', toGoods: 'عرض كل المنتجات', toKit: 'عرض تقرير المطبخ', x: 'إغلاق', n: '{n}', load: 'قراءة مبيعاتك' }
  };
  const SHOP = { fr: { peak: 'L’heure la plus chargée : {h} h, {n} ventes.', big: 'La plus grosse vente : {v}.', items: '{n} articles par vente en moyenne.', toOrders: 'Voir les ventes', toBig: 'Ouvrir cette vente' }, en: { peak: 'The busiest hour: {h}:00, {n} sales.', big: 'The largest sale: {v}.', items: '{n} items per sale on average.', toOrders: 'See the sales', toBig: 'Open this sale' }, ar: { peak: 'الساعة الأكثر ازدحامًا: {h}:00، المبيعات: {n}.', big: 'أكبر عملية بيع: {v}.', items: 'متوسط المنتجات في كل عملية بيع: {n}.', toOrders: 'عرض المبيعات', toBig: 'فتح هذه العملية' } };
  const lang = () => (W[root.lang] ? root.lang : 'fr'), w = (k, o) => ((!food() && SHOP[lang()][k]) || W[lang()][k]).replace(/\{(\w+)\}/g, (_, x) => o[x]).replace(/ (?=[:?!])/g, '\u00a0').replace(/(\d) (?=h\b)/g, '$1\u00a0');
  const esc = (s) => String(s == null ? '' : window.KiwiSkyWords ? window.KiwiSkyWords(String(s)) : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  const num = (v, d = 0) => new Intl.NumberFormat(lang() === 'en' ? 'en-GB' : 'fr-FR', { minimumFractionDigits: 0, maximumFractionDigits: d }).format(v).replace(/\u202f/g, '\u00a0');
  const home = () => (window.KiwiDateRange && window.KiwiDateRange.home()) || {}, unit = () => (home().hero || {}).unit || 'MAD', mad = (v) => (v < 0 ? '−' : '') + num(Math.abs(v)) + '\u00a0' + unit(), range = () => window.KiwiDateRange.getDateRange(), one = (r) => /^(aujourdhui|hier)$/.test(r);
  const bdi = (t) => `<bdi dir="${/[\u0600-\u06ff]/.test(t) ? 'auto' : 'ltr'}">${esc(t)}</bdi>`, food = () => (document.body.dataset.venueType || 'restaurant') === 'restaurant', Bk = () => window.KiwiSkyBooks;
  /* a time as it is read on a clock: « 45 s », « 3,5 min », « 22 min » */
  const clock = (s) => (s < 60 ? [num(s), w('s')] : [num(s < 600 ? Math.round(s / 30) / 2 : Math.round(s / 60), 1), w('min')]), time = (s) => clock(s).join('\u00a0');
  const ic = { x: 'm256-200-56-56 224-224-224-224 56-56 224 224 224-224 56 56-224 224 224 224-56 56-224-224-224 224Z', go: 'M647-440H160v-80h487L423-744l57-56 320 320-320 320-57-56 224-224Z' }, svg = (k) => `<svg viewBox="0 -960 960 960" fill="currentColor" aria-hidden="true"><path d="${ic[k]}"/></svg>`;

  /* ── what is left ── */
  let kept = null, busy = false, cost = 0, later = 0; const seen = new Map();
  /* what is left once wages and rent are paid is the owner's alone, as Marge réelle is: the figure, what it is made of, and
     every other figure that would open it (« Seuil de rentabilité »). What was read for one role is never shown to another. */
  const role = () => window.__kiwiRole || 'owner', mayKeep = () => role() === 'owner' && !!window.KiwiCost && !!window.KiwiCharges;
  const sold = () => [Bk().venue(), range(), (home().hero || {}).amountText, unit()].join('|'), here = () => [Bk().shop(), range(), range() === 'personnalise' ? window.KiwiDateRange.bounds(range()).join() : '', role()].join('|');
  /* the page « Marge réelle » is asked, once it is there, when nothing moves; a shop whose books are long to read is asked less often */
  function weigh() {
    /* a period seen a moment ago, and sold as much since: its figure is there at once */
    if (!kept || kept.of !== here()) { const old = seen.get(here()); if (old && old.at === sold()) kept = old; }
    if (busy || !window.KiwiCost || !window.KiwiCharges) return; const since = kept ? Date.now() - kept.t : 1e9, rest = Math.max(12e3, cost * 60); if (kept && kept.of === here() && since < rest) { if (kept.at !== sold() && !later) later = setTimeout(() => { later = 0; weigh(); }, rest - since + 50); return; } if (kept && kept.at === sold() && since < 60e3) return; busy = true;
    Bk().later().then(() => window.KiwiDashboardLoader.load('marge')).then(Bk().later).then(() => {
      const t0 = performance.now(), at = sold(), of = here(), c = window.KiwiMarge.collect(range()); cost = performance.now() - t0; kept = { at, of, t: Date.now(), c: c && c.engine ? c : null }; seen.delete(of); seen.set(of, kept); if (seen.size > 8) seen.delete(seen.keys().next().value);
    }).catch(() => { kept = { at: sold(), of: here(), t: Date.now(), c: null }; }).then(() => { busy = false; again(); refresh(); });
  }
  /* the cascade of Marge réelle, in whole dirhams that add up to the last one */
  function fall(c) {
    const V = {}; c.wf.rows.forEach((r) => { V[r.key] = r; }); const L = []; let run = V.ttc.value, seen = Math.round(run);
    L.push({ k: 'sold', v: seen, a: 0, z: 1 });
    const O = ['goods', 'losses', 'com', 'pack', 'vat', 'labour', 'fixed', 'other'].filter((k) => V[k] && V[k].value).map((k) => { const v = V[k].value; run -= v; return { k, v: Math.floor(v), r: v - Math.floor(v) }; }), end = Math.round(run); let over = seen - end - O.reduce((n, o) => n + o.v, 0); O.slice().sort((a, b) => b.r - a.r).forEach((o) => { if (over > 0) { o.v += 1; over -= 1; } }); O.forEach((o) => { if (o.v) L.push({ k: o.k, v: -o.v }); }); seen = end;
    return { L, net: seen, sold: L[0].v, few: c.wf.tooFew, part: !!V.labour && V.labour.value == null, bare: !(V.fixed.value > 0), wait: V.net.state === 'loading', known: Math.round((c.wf.costedPct || 0) * (c.wf.costedPct > 1 ? 1 : 100)) };
  }

  /* ── the tiles ── */
  const unread = () => !((home().chart || {}).restingVal > 0) && !!Bk().way('sales');
  function tiles(d) {
    /* nothing of its sales has been read yet: each figure keeps its place, and says nothing */ const g = home(), rest = unread(), L = d.L.map((x) => (rest ? { ...x, v: '', u: '', d: '', c: '' } : /* the average of nothing is not zero */ x.k === 'panier' && !/[1-9]/.test(x.v) ? { ...x, v: w('noSold'), u: '', d: '', c: '', z: true } : x)), rep = $('.vexel-report-btn'), r = range();
    /* « Générer le rapport »: that day's report, or the reports of the same period */
    if (rep) { rep.dataset.to = one(r) ? 'rapport' : 'reports'; if (one(r)) rep.dataset.day = window.KiwiDayReport.shiftDay(window.KiwiDayReport.today(), r === 'hier' ? -1 : 0); else delete rep.dataset.day; }
    if (mayKeep() && g.hero) {
      weigh(); const c = kept && kept.of === here() ? kept.c : null, f = c && fall(c), t = { k: 'kept', l: w('kept'), v: '', u: '', d: '', c: '', bar: 0 };
      if (rest) t.v = ''; else if (f && f.few) Object.assign(t, { v: w('few'), d: w('fewS'), z: true }); else if (f && !f.wait) Object.assign(t, { l: w(f.net < 0 ? 'miss' : 'kept'), v: num(Math.abs(f.net)), u: unit(), d: f.net < 0 ? w('pay') : f.part || f.bare ? w('before', { x: w(f.part && f.bare ? 'both' : f.part ? 'wages' : 'rent') }) : w('of', { p: num(Math.round(f.net / Math.max(1, f.sold) * 100)) }), bar: Math.max(0, Math.min(1, f.net / Math.max(1, f.sold))) });
      if (kept && kept.of === here() && !kept.c && !busy) t.v = null; if (t.v != null) L.unshift(t);
    }
    if (food() && kitchen()) {
      const K = Bk().peek('kitchen'), t = K && K.totals && K.totals.cur, p = K && K.totals && K.totals.prev; if (Date.now() - asked > (K === undefined ? 9e3 : 9e4) || put !== here()) { asked = Date.now(); put = here(); Bk().ask('kitchen').then((d) => { again(); if (d === undefined) setTimeout(again, 9500); }); }
      /* its place is kept while it is read, where it was there the last time: nothing moves aside when it arrives */
      if (t && t.avg) { const q = p && p.avg ? t.avg - p.avg : 0, [v, u] = clock(t.avg), big = Math.abs(q) >= 15; L.push({ k: 'kitchen', l: w('kit'), v, u, d: big ? (q < 0 ? '−' : '+') + time(Math.abs(q)) : '', c: big ? (q < 0 ? 'up' : 'dn') : '' }); } else if (K === undefined && !gone(Bk().venue())) L.push({ k: 'kitchen', l: w('kit'), v: '', u: '', d: '', c: '' }); if (K !== undefined) gone(Bk().venue(), !(t && t.avg));
    }
    /* the shop's own choice is shown as it was made; without one, the rule below */
    const M = mine(), K = d.L.map((t) => t.k); more = L.length - K.length; const see = M ? M.show : fits(K, more), R = L.filter((t) => mayRead(t.k) && (!K.includes(t.k) || see.includes(t.k))).map((t) => ({ ...t, l: called(t.k, t.l), d: lang() === 'en' ? String(t.d || '').replace(/(\d)[ \u00a0\u202f]+%/g, '$1%') : t.d })).map((t) => (/\d{4}/.test(t.u) ? { ...t, u: t.u.replace(/\d{4,}/g, (n) => num(+n)) } : t));
    if (R.length % 2 && R[0] && R[0].k === 'kept') R[0].w = true; return { ...d, L: R, rest };
  }

  /* ── which figures ──
     « Choisir les chiffres » was written for a band of five. Here the goal, what is left and the kitchen have their own places,
     what was sold is the great number of the sky (never said twice), and how it was paid is drawn whole a little lower (it leaves
     when the row is full). So the window offers what this row can show, as many places as it has, and what is chosen is what shows. */
  let more = 0; const OWN = 'kiwiSkyFigures', read = (k) => { try { return JSON.parse(localStorage.getItem(k)) || {}; } catch (_) { return {}; } }, trade = () => { try { return window.KiwiVenue.getVenueType() || 'restaurant'; } catch (_) { return 'restaurant'; } };
  const mine = () => { const m = read(OWN)[trade()], a = read('kiwiKpiLayout')[trade()]; return m && Array.isArray(a) && a.join() === m.of ? m : null; };
  /* what a month must bring in is worked out from the rent and the wages: the owner's alone */ const mayRead = (k) => k !== 'seuil' || role() === 'owner';
  function fits(K, n) { K = K.filter((k) => k !== 'success' /* no till measures it */); [['revenue', 2], ['ratio', 4]].forEach(([k, max]) => { if (K.includes(k) && K.length + n > max) K = K.filter((x) => x !== k); }); return K; }
  /* two of them had the same name: the money of a day, and the number of a day */
  const NAME = { revPerDay: { fr: 'Montant vendu par jour', en: 'Amount sold per day', ar: 'المبلغ المبيع في اليوم' }, txPerDay: { fr: 'Commandes par jour', en: 'Orders per day', ar: 'الطلبات في اليوم' }, txShop: { fr: 'Nombre de ventes par jour', en: 'Number of sales per day', ar: 'عدد المبيعات في اليوم' }, cogsShop: { fr: 'Coût d’achat', en: 'Purchase cost', ar: 'تكلفة الشراء' }, sales: { fr: 'Ventes', en: 'Sales', ar: 'المبيعات' } }, called = (k, own) => { const n = NAME[food() ? k : /* a shop of goods sells: it takes no orders */ k === 'tx' && /^(Commandes|Orders|الطلبات)$/.test(own) ? 'sales' : { txPerDay: 'txShop', cogs: 'cogsShop' }[k] || k]; return n ? n[lang()] : own; };
  const PICK = { fr: ['Choisir les chiffres', 'L’objectif', 'ce qu’il vous reste', 'le temps en cuisine', ' et ', ' reste toujours affiché.', ' restent toujours affichés.'], en: ['Choose the figures', 'The goal', 'what you keep', 'the time in the kitchen', ' and ', ' always stays.', ' always stay.'], ar: ['اختيار الأرقام', 'الهدف', 'ما يبقى لك', 'الوقت في المطبخ', ' و', ' يظهر دائمًا.', ' تظهر دائمًا.'] };
  document.addEventListener('kiwi:kpi-picker', (e) => {
    const o = e.detail.opts, P = PICK[lang()], T = trade(), std = fits(o.defaults, more), can = o.items.filter((i) => i.key !== 'success' && mayRead(i.key) && (i.key !== 'revenue' || std.includes('revenue'))).map((i) => ({ ...i, label: called(i.key, i.label), html: i.html.replace(`<span>${i.label}</span>`, `<span>${called(i.key, i.label)}</span>`) })), M = mine(), max = std.length || Math.min(3, can.length); if (!max) return;
    const F = [P[1], tile('kept') && P[2], tile('kitchen') && P[3]].filter(Boolean), said = F.length > 1 ? F.slice(0, -1).join(root.lang === 'ar' ? '، ' : ', ') + P[4] + F[F.length - 1] + P[6] : F[0] + P[5];
    /* the shared list keeps its five: what is chosen first, then what this row does not show */
    const keep = (keys) => { const all = [...new Set([...keys, 'success', 'revenue', ...o.selected, ...o.defaults, 'ratio', 'tx', 'panier'])].slice(0, o.max || 5), L = read(OWN); L[T] = { show: keys, of: all.join() }; try { localStorage.setItem(OWN, JSON.stringify(L)); } catch (_) { /* no room on this device */ } o.onSave(all); look(); };
    const back = () => { const L = read(OWN); delete L[T]; try { localStorage.setItem(OWN, JSON.stringify(L)); } catch (_) { /* no room on this device */ } o.onDefaults(); look(); };
    e.detail.opts = { ...o, title: P[0], subtitle: said, items: can, max, selected: M ? M.show : fits(o.selected, more), defaults: std, onSave: keep, onDefaults: back };
  });
  /* the button is at the foot of the page, the figures at its head: the page goes to them, so that the change is seen */
  const look = () => setTimeout(() => { const r = row(), said = $('.kiwi-toasts'); if (r && said && said.lastElementChild) said.lastElementChild.remove(); /* the page itself says it */ if (r) r.scrollIntoView({ block: 'center', behavior: calm.matches ? 'auto' : 'smooth' }); }, 60);
  let asked = 0, put = ''; const gone = (v, is) => { try { if (is === undefined) return localStorage.getItem('kiwiSkyKitchen:' + v) === '0'; localStorage.setItem('kiwiSkyKitchen:' + v, is ? '0' : '1'); } catch (_) {} return false; };
  const kitchen = () => { try { return Bk().real() ? window.KiwiRestaurantMenuWorkspace.isRestaurant() : Bk().venue() === 'cafeAtlas'; } catch (_) { return false; } };

  /* ── what each one is made of ── */
  const whole = () => { if (kept && kept.of === here()) return kept.c; weigh(); return null; };
  /* what was given back over the period: how many, how much, and the last one */
  const backs = () => { const [a, z] = bounds(); let F = []; try { F = (window.KiwiRefunds.list(Bk().venue()) || []).filter((r) => +r.ts >= a && +r.ts < z); } catch (_) { /* no record on this device */ } return { n: F.length, v: F.reduce((n, r) => n + Math.abs(+r.amount || 0), 0), last: F.reduce((m, r) => (!m || +r.ts > +m.ts ? r : m), null) }; };
  const bounds = () => { const [a, z] = window.KiwiDateRange.bounds(range()); return [a, Math.min(z, Date.now() + 1)]; }, order = (h) => (h + 19) % 24;
  const named = (id) => { const x = window.KiwiHomeChannels.names().find((c) => c.id === id); if (x) return x.label; try { return window.KiwiCharges.channelLabel(id) || id; } catch (_) { return id; } };
  function ways(c, f) { const M = new Map(); (c.steps.byChannel || []).forEach((x) => { const n = named(x.channel), m = M.get(n) || { n, k: 0, v: 0 }; m.k += x.n; m.v += x.salesTTC; M.set(n, m); }); return [...M.values()].filter((m) => m.k > 0).sort((a, b) => f(b) - f(a)); }
  const plain = (R) => { const top = Math.max(1, ...R.map((r) => r.q)); return R.map((r) => ({ ...r, a: 0, z: Math.max(0, r.q / top) })); };
  const SAY = {
    kept() {
      const c = mayKeep() ? whole() : null; if (!c) return null; const f = fall(c); if (f.few) return { say: w('fewS'), sub: w('noCost', { p: num(f.known) }), rows: [], go: ['menu', w('toMenu')] };
      let left = f.sold; const today = range() === 'aujourdhui', R = f.L.map((r) => { if (r.k === 'sold') return { n: w('sold'), v: mad(r.v), a: 0, z: 1, c: 'tot' }; const z = Math.max(0, left), n = left += r.v; return { n: w(r.k), s: today && /^(labour|fixed)$/.test(r.k) ? w('soFar') : '', v: mad(r.v), a: Math.max(0, n) / f.sold, z: z / f.sold }; });
      R.push({ n: w(f.net < 0 ? 'miss' : 'kept'), v: mad(Math.abs(f.net)), a: 0, z: Math.max(0, f.net) / f.sold, c: 'end' });
      let sub = ''; const need = c.res && c.res.perDay && c.res.perDay.perDay; if (f.part || f.bare) sub = w('noPay'); else if (one(range()) && need > 0) { let run = 0, h = null; c.hours.slice().sort((a, b) => order(a.key) - order(b.key)).forEach((x) => { run += x.contribution || 0; if (h == null && run >= need) h = x.key; }); sub = h == null ? (today ? w('short', { v: mad(Math.ceil(need - run)) }) : '') : w(today ? 'paid' : 'paidY', { h: (h + 1) % 24 }); } else if (c.days.length > 1 && f.net > 0) sub = w('perD', { v: mad(Math.round(f.net / c.days.length)) });
      return { say: f.net < 0 ? w('per0', { v: mad(-f.net) }) : w('per100', { p: num(Math.round(f.net / Math.max(1, f.sold) * 100)) }), sub, rows: R, go: f.part || f.bare ? ['expenses', w('toExp')] : ['marge', w('toMarge')], fall: true };
    },
    orders() {
      const c = whole(); if (!c) return null; const H = c.hours.slice().sort((a, b) => b.n - a.n)[0], B = backs(), all = ways(c, (m) => m.k), n = all.reduce((q, m) => q + m.k, 0);
      return { say: H ? one(range()) ? w('peak', { h: H.key, n: num(H.n) }) : w('peakN', { h: H.key }) : '', sub: B.n ? w(B.n > 1 ? 'ref' : 'ref1', { n: num(B.n), v: mad(B.v) }) : tile('tauxRetour') ? '' : w('ref0'), rows: plain(all.map((m) => ({ n: m.n, s: num(Math.round(m.k / n * 100)) + (lang() === 'en' ? '%' : '\u00a0%'), v: num(m.k), q: m.k }))), go: ['transactions', w('toOrders')] };
    },
    avg() {
      const c = whole(); if (!c) return null; const T = Bk().tickets(...bounds()), top = T.reduce((m, r) => (!m || r.amount > m.amount ? r : m), null), it = T.filter((r) => Array.isArray(r.lines) && r.lines.length), k = it.reduce((n, r) => n + r.lines.reduce((q, l) => q + (+l.qty || 1), 0), 0);
      return { say: top ? w('big', { v: mad(top.amount) }) : '', sub: it.length ? w('items', { n: num(k / it.length, 1) }) : '', rows: plain(ways(c, (m) => m.v / m.k).map((m) => ({ n: m.n, v: mad(m.v / m.k), q: m.v / m.k }))), go: top && (top.id || top.saleId) ? ['transactions', w('toBig'), { sale: top.saleId || top.id, at: top.ts }] : ['transactions', w('toOrders')] };
    },
    margin() {
      const c = whole(), P = Bk().peek('products'); if (P === undefined) Bk().ask('products').then(() => refresh()); if (!c) return null; const g = c.wf.rows.find((r) => r.key === 'goods').value, R = ((P && P.rows) || []).filter((r) => r.margin > 0).sort((a, b) => b.margin - a.margin).slice(0, 5);
      return { say: g == null ? w('fewS') : w('m100', { p: num(Math.round(g / Math.max(1, c.wf.ht) * 100)) }), sub: R.length ? w('best') : '', wait: P === undefined, rows: plain(R.map((r) => ({ n: r.name, s: r.marginPct == null ? '' : num(Math.round(r.marginPct)) + (lang() === 'en' ? '%' : '\u00a0%'), v: mad(r.margin / 100), q: r.margin }))), go: food() ? ['finance', w('toMenuA')] : ['products', w('toGoods')] };
    },
    kitchen() {
      const K = Bk().peek('kitchen'); if (!K || !K.totals) return null; const t = K.totals.cur, S = (K.hours || []).filter((h) => h.avg && h.n >= Math.max(2, t.measured / 40)).sort((a, b) => b.avg - a.avg)[0], C = (K.channels || []).filter((c) => c.prep), top = Math.max(1, ...C.map((c) => c.prep + (c.wait || 0)));
      return { say: S ? w('slow', { h: S.hour, m: time(S.avg) }) : '', sub: t.wait ? w('wait', { m: time(t.wait) }) : w('noWait', { n: num(t.measured) }), rows: C.map((c) => ({ n: c.label && c.label.fr ? c.label[lang()] || c.label.fr : c.label, s: c.wait ? w('then', { m: time(c.wait) }) : '', v: time(c.prep), a: 0, z: c.prep / top, b: (c.prep + (c.wait || 0)) / top })), go: ['reports', w('toKit'), { report: 'kitchen' }] };
    },
    goal() {
      const g = home().goal || {}, edit = role() === 'owner' && (own() || one(range())) ? ['', w(g.unset || g.suggested ? 'gNew' : 'gSet'), { edit: 'goal' }] : null; if (g.unset) return { say: w('gNone'), sub: '', rows: [], go: edit };
      const D = window.KiwiDayReport, R = one(range()), t = D.today(), n = 7, days = Array.from({ length: n }, (_, i) => D.shiftDay(t, i - n + 1)), day = (k) => window.KiwiSkyWords.first(new Intl.DateTimeFormat({ fr: 'fr-FR', en: 'en-GB', ar: 'ar-MA-u-nu-latn' }[lang()], { weekday: 'long', day: 'numeric', timeZone: 'UTC' }).format(new Date(k + 'T12:00:00Z'))), left = g.goal - g.current;
      let L = []; if (R) { const S = days.map(() => 0), a = D.dayBounds(days[0]).from; Bk().tickets(a, Date.now() + 1).forEach((r) => { const i = days.indexOf(D.businessDay(r.ts)); if (i >= 0) S[i] += +r.amount || 0; }); const top = Math.max(g.goal, ...S); L = days.map((k, i) => ({ n: k === t ? w('today') : day(k)[0].toUpperCase() + day(k).slice(1), v: mad(S[i]), q: S[i], a: 0, z: S[i] / top, m: g.goal / top, c: S[i] >= g.goal ? '' : 'no' })).filter((r) => r.q > 0).reverse(); }
      const past = L.filter((r, i) => range() !== 'aujourdhui' || i > 0), hit = past.filter((r) => r.q >= g.goal).length;
      return { say: left > 0 ? w('gLeft', { v: mad(left) }) : w('gOver', { v: mad(-left) }), sub: g.suggested ? w('gSug') : past.length > 2 ? w('g7', { n: num(hit), k: num(past.length) }) : '', rows: L, go: edit };
    }
  };
  /* the goal is written where it is read: the sample shop keeps its own in this browser, a real one in its sheet, as « Paramètres » does */
  const own = () => { try { return Bk().real() || window.KiwiVenue.isCustom(); } catch (_) { return false; } };
  function ask() { const g = home().goal || {}, day = own() ? +(window.KiwiVenue.getCurrentVenueData() || {}).goal || 0 : one(range()) ? g.goal : 0, L = $('[data-fig-edit]', pane); if (!L) return; const F = document.createElement('form'); F.dataset.figForm = ''; F.innerHTML = `<label><small>${esc(w('gAsk'))}</small><span><input inputmode="numeric" autocomplete="off" maxlength="9" value="${day ? num(day) : ''}" aria-label="${esc(w('gAsk'))}"><i>${esc(unit())}</i></span></label><button type="submit" class="ns-l k">${esc(w('save'))}</button>`; L.replaceWith(F); const i = $('input', F); i.focus({ preventScroll: true }); i.select(); if (!calm.matches) move(F, [{ opacity: 0, transform: 'translateY(8px)' }, { opacity: 1, transform: 'none' }], { duration: 380 }); }
  function save(F) { if (role() !== 'owner') return; const n = +$('input', F).value.replace(/[^\d]/g, ''); if (!(n > 0)) { $('input', F).focus(); return; } F.remove(); pane._h = ''; if (own()) window.KiwiVenue.updateVenue(Bk().venue(), { goal: n }); else try { localStorage.setItem('kiwiSet:goal', String(n)); } catch (_) {} window.KiwiDateRange.setDateRange(range()); again(); refresh(); }
  /* the shipped tiles have their own names in each trade */
  const KIND = { tx: 'orders', panier: 'avg', marge: 'margin', profit: 'margin', cogs: 'margin', seuil: 'kept', kept: 'kept', kitchen: 'kitchen', goal: 'goal' }, kind = (k) => { const q = KIND[k] || ''; return q === 'kept' && !mayKeep() ? '' : q; };

  /* ── the drawing ── */
  function html(k) {
    let m = null; try { m = SAY[kind(k)](); } catch (e) { m = null; } if (!m) return `<p class="s">${esc(w('load'))}</p>`; const [to, t, x] = m.go || [];
    const link = to || x ? `<button type="button" class="ns-l"${to ? ` data-to="${to}"` : ''}${x && x.at ? ` data-at="${esc(x.at)}" data-sale="${esc(x.sale)}"` : ''}${x && x.report ? ` data-ask="${esc(x.report)}"` : ''}${x && x.edit ? ' data-fig-edit' : ''} data-word="${esc(t)}"><span>${esc(t)}</span>${svg('go')}</button>` : '';
    const rows = m.rows.map((r, i) => `<li class="${r.c || ''}" style="--i:${i}"><span>${esc(r.n)}${r.s ? `<small>${esc(r.s)}</small>` : ''}</span><i class="b"><i style="--a:${(r.a || 0).toFixed(4)};--z:${(r.b || r.z).toFixed(4)}"${r.b ? ' class="w"' : ''}></i>${r.b ? `<i style="--a:0;--z:${r.z.toFixed(4)}"></i>` : ''}${r.m ? `<em style="--m:${r.m.toFixed(4)}"></em>` : ''}</i><b>${bdi(r.v)}</b></li>`).join('') || (m.wait ? '<li class="w8"><span>\u00a0</span><i class="b"><i style="--a:0;--z:1"></i></i><b></b></li>'.repeat(5) : '');
    return `<header><div><p class="s">${esc(m.say)}</p>${m.sub ? `<p class="t">${esc(m.sub)}</p>` : ''}</div>${link}</header>${rows ? `<ul class="${m.fall ? 'fall' : ''}">${rows}</ul>` : ''}<button type="button" class="x" data-fig="" aria-label="${w('x')}">${svg('x')}</button>`;
  }

  let open = '', pane = null, tl = [];
  const row = () => $('.ns-figs'), tile = (k) => $$('.ns-f', row()).find((b) => b.dataset.fig === k), E = 'cubic-bezier(.22,1,.3,1)';
  /* it stands right after the row of the figure that was pressed: on a phone two figures make a row */
  function stand() {
    const e = row(), b = open && tile(open); if (!e) return; $$('.ns-f', e).forEach((x) => { const on = x.dataset.fig === open; x.classList.toggle('is', on); if (kind(x.dataset.fig)) x.setAttribute('aria-expanded', on); }); e.classList.toggle('on', !!b); if (b) e.classList.add('used'); /* from now on they fade; before, it would fight the arrival */ if (!b || !pane) { if (pane) { pane.remove(); pane = null; } return; }
    pane.remove(); const y = b.offsetTop, L = $$('.ns-f', e).filter((x) => Math.abs(x.offsetTop - y) < 8), z = L[L.length - 1]; if (z.nextSibling !== pane) z.after(pane);
  }
  /* the sheet has written its row again: the open figure takes its place back, and a figure that was awaited comes in */
  const settle = () => { if (open && (!tile(open) || !kind(open))) open = ''; if (open && pane && !writes()) { const h = html(open); if (pane._h !== h) { pane._h = h; pane.firstChild.innerHTML = h; } } stand(); $$('.ns-f', row()).forEach((e) => { const k = e.dataset.fig, v = $('.v', e).textContent.trim(); if (v && blank.has(k) && !calm.matches) [$('.v', e), $('.d', e), $('.ns-bar', e)].forEach((x, i) => x && x.animate([{ opacity: 0, transform: 'translateY(8px)' }, { opacity: 1, transform: 'none' }], { duration: 620, delay: i * 40, easing: E, fill: 'backwards' })); if (v) blank.delete(k); else blank.add(k); }); };
  const blank = new Set(), writes = () => !!$('[data-fig-form]', pane);
  function refresh() { if (open && pane && root.dataset.sky === 'home' && !writes()) { const h = html(open); if (pane._h !== h) { const was = pane.offsetHeight, F = below(), y0 = F.map(top); pane._h = h; pane.firstChild.innerHTML = h; grow(pane.firstChild); if (was !== pane.offsetHeight) F.forEach((e, i) => slide(e, y0[i] - top(e))); } } }
  /* one more reading of the row, by the sheet that draws it */
  let sheet = null; const again = () => { if (sheet) sheet.refresh(); };

  const top = (e) => e.getBoundingClientRect().top, below = () => { const e = row(), S = [...e.parentElement.children].filter((x) => x !== e && !x.hidden && e.compareDocumentPosition(x) & 4 && top(x) < innerHeight + 900); return pane ? $$('.ns-f', e).filter((x) => pane.compareDocumentPosition(x) & 4).concat(S) : $$('.ns-f', e).concat(S); };
  const move = (e, f, o) => { const a = e.animate(f, { duration: 560, easing: E, ...o }); tl.push(a); return a; }, slide = (e, d) => { if (Math.abs(d) > .5 && !calm.matches) move(e, [{ transform: `translateY(${d}px)` }, { transform: 'none' }]); };
  const grow = (p, late = 0) => { if (calm.matches || !p.animate) return; $$('li', p).forEach((e, i) => { move(e, [{ opacity: 0, transform: 'translateY(10px)' }, { opacity: 1, transform: 'none' }], { duration: 460, delay: late + 60 + i * 26, fill: 'backwards' }); const fall = e.parentElement.matches('.fall'), rtl = root.dir === 'rtl', end = e.matches('.tot,.end') || !fall; $$('.b>i', e).forEach((b) => { b.style.transformOrigin = (rtl ? end : !end) ? '100% 50%' : '0 50%'; move(b, [{ transform: 'scaleX(0)' }, { transform: 'none' }], { duration: 720, delay: late + 90 + i * 34, fill: 'backwards' }); }); }); $$('header>*', p).forEach((e, i) => move(e, [{ opacity: 0, transform: 'translateY(10px)' }, { opacity: 1, transform: 'none' }], { duration: 460, delay: late + 40 + i * 40, fill: 'backwards' })); };
  function press(k) {
    /* card against cash is drawn whole a little lower */ if (k === 'ratio') { const m = sheet.money(); if (m && !m.hidden) scrollTo({ top: m.getBoundingClientRect().top + scrollY - 90, behavior: calm.matches ? 'auto' : 'smooth' }); return; }
    const e = row(), next = k && k !== open && SAY[kind(k)] ? k : ''; if (!next && !open) return; tl.forEach((a) => a.cancel()); tl = []; $$('.nf.bye', e).forEach((x) => x.remove());
    const F0 = below(), y0 = new Map(F0.map((x) => [x, top(x)])), was = pane, h0 = was ? was.offsetHeight : 0, t0 = was ? was.offsetTop : 0, bye = was && !calm.matches ? was.cloneNode(true) : null; open = next;
    if (next) { pane = document.createElement('div'); pane.className = 'nf'; pane.innerHTML = '<div class="nf-in"></div>'; pane._h = html(next); pane.firstChild.innerHTML = pane._h; if (was) was.remove(); } stand();
    /* measured before anything moves: the figure and what it says are both on screen at the end */
    if (next) { const low = top(pane) + pane.offsetHeight + (innerWidth <= 860 ? 120 : 28) - innerHeight, up = top(tile(next)) - 96, d = up < 0 ? up : Math.max(0, Math.min(low, up)); if (d) scrollBy({ top: d, behavior: calm.matches ? 'auto' : 'smooth' }); }
    if (calm.matches) return; const h1 = pane ? pane.offsetHeight : 0, same = was && pane && Math.abs(pane.offsetTop - t0) < 4;
    if (pane) { if (same) { if (h0 !== h1) move(pane, h0 < h1 ? [{ clipPath: `inset(0 0 ${h1 - h0}px 0 round 34px)` }, { clipPath: 'inset(0 0 0 0 round 34px)' }] : [{ clipPath: 'inset(0 0 0 0 round 34px)' }, { clipPath: 'inset(0 0 0 0 round 34px)' }]); } else move(pane, [{ clipPath: `inset(0 0 ${h1}px 0 round 34px)` }, { clipPath: 'inset(0 0 0 0 round 34px)' }]); grow(pane.firstChild, same ? 70 : 0); }
    /* what closes is rolled up in its place, and what stood below comes back up with it; when another figure takes that place, the
       old words fade over the new ones and only the surplus of the card is rolled up, behind */
    if (bye) { bye.className = 'nf bye' + (same ? ' under' : ''); bye.inert = true; bye.style.top = t0 + 'px'; e.append(bye); const words = $('.nf-in', bye), x = $('.x', words); if (x && same) x.remove();
      if (same) { const over = document.createElement('div'); over.className = 'nf bye over'; over.style.top = bye.style.top; bye.style.height = h0 + 'px'; over.inert = true; over.append(words); e.append(over); if (h0 > h1) move(over, [{ clipPath: 'inset(0 0 0 0)' }, { clipPath: `inset(0 0 ${h0 - h1}px 0)` }]); words.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 110, fill: 'forwards' }).onfinish = () => over.remove(); } else words.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 150, fill: 'forwards' });
      move(bye, [{ clipPath: 'inset(0 0 0 0 round 34px)' }, { clipPath: `inset(0 0 ${same ? Math.max(0, h0 - h1) : h0 + (parseFloat(getComputedStyle(e).rowGap) || 0)}px 0 round 34px)` }]).onfinish = () => bye.remove(); }
    const F1 = below(); F1.forEach((x) => { const y = y0.has(x) ? y0.get(x) : null; if (y != null) slide(x, y - top(x)); });
  }
  addEventListener('keydown', (e) => { if (e.key === 'Escape' && open && root.dataset.sky === 'home' && !$$('.pp,.kw-pop,.dr-popover,.kiwi-backdrop').some((x) => x.checkVisibility())) { const b = tile(open); press(''); if (b) b.focus({ preventScroll: true }); } });
  document.addEventListener('click', (e) => { if (pane && e.target.closest && e.target.closest('[data-fig-edit]')) ask(); }); document.addEventListener('submit', (e) => { if (e.target.matches('[data-fig-form]')) { e.preventDefault(); e.stopPropagation(); save(e.target); } }, true);
  addEventListener('kw:trip', () => { if (open) setTimeout(() => { if (open && root.dataset.sky !== 'home') { open = ''; stand(); } }, 900); });
  document.addEventListener('pointerover', (e) => { const b = e.target.closest && e.target.closest('.ns-f[data-fig]'); if (!b) return; weigh(); if (kind(b.dataset.fig) === 'margin' && Bk().peek('products') === undefined) Bk().ask('products').then(refresh); }, { passive: true });
  /* what the sheet cannot see change by itself: the two figures it does not hold */
  /* all that decides what the row says besides today's own figures: « it has been read » counts as much as a figure, or the row stays empty beside a great number that is there */
  const mark = () => { const K = Bk().peek('kitchen'); return [role(), kept && kept.of === here() ? kept.t : '', K === undefined ? '?' : ((K && K.totals) || { cur: {} }).cur.avg || '', unread()].join(); };
  addEventListener('kiwi:sheet', (e) => { sheet = e.detail; sheet.take({ tiles, settle, press, mark, backs, opens: (k) => k === 'ratio' || !!kind(k) }); });
})();
