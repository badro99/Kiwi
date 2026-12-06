/* Kiwi · « Marge réelle » · Kiwi.handlers['nav-marge'] · window.KiwiMarge
 * ---------------------------------------------------------------------------
 * Une seule question, pour le patron d'un restaurant ou d'un café : « qu'est-ce
 * qu'il me reste vraiment ? ». Une cascade, de ce qui est encaissé à ce qui
 * reste, puis la même chose par canal, par heure et par serveur.
 *
 *   CA TTC − TVA = CA HT
 *   − coût matière théorique (recettes)       KiwiChargesEngine.steps
 *   − pertes et écarts d'inventaire            GET /api/cost-variance (réel − théorique)
 *   − commissions plateformes et frais         KiwiChargesEngine.steps
 *   − emballages                               KiwiChargesEngine.steps
 *   = marge de contribution
 *   − main d'oeuvre (paie d'Équipe + charges sociales)   KiwiCharges.result
 *   − charges fixes (réparties jour par jour)            KiwiCharges.result
 *   = résultat net
 *
 * Ce fichier ne calcule aucune marge lui-même : il lit le moteur de la tuile
 * « Marge » (KiwiChargesEngine.steps sur le registre de KiwiCost) et celui de
 * « Résultat net » (KiwiCharges.result), puis les range. Sous le seuil de
 * chiffrage du moteur (la moitié des ventes), il écrit « trop peu chiffré »,
 * jamais un chiffre. Une session de démonstration ne voit aucun montant.
 *
 * Chargé au premier clic par assets/pages/dashboard-loader.js (entrée
 * `marge`), jamais au démarrage. La partie pure (`model`) est testée par
 * tools/marge-reelle-test.mjs avec un moteur factice. */
(function (root) {
  'use strict';

  /* ═══════════════════════════ le modèle (pur) ═══════════════════════════ */
  const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
  const r4 = (n) => Math.round((Number(n) || 0) * 10000) / 10000;
  const num = (x) => { const n = Number(x); return Number.isFinite(n) ? n : 0; };
  const chKey = (c) => String(c == null ? '' : c).trim().toLowerCase();

  /* Les canaux d'un restaurant, ramenés à ce que le patron reconnaît. Un ticket
   * sans canal reste en salle : c'est la règle du moteur (aucune boîte n'est
   * inventée) et celle des anciens tickets de la caisse restaurant. */
  const DINE = new Set(['', 'dining', 'terrace', 'terrasse', 'surplace', 'salle', 'table', 'qr', 'counter', 'comptoir']);
  const TAKE = new Set(['takeaway', 'emporter', 'pickup', 'retrait', 'clickcollect']);
  const HOME = new Set(['livraison', 'delivery', 'domicile', 'maison']);
  const PLATFORM = /^(?:glovo|kooul|yassir|jumia|uber|ubereats|deliveroo|kaalix|careem|pf[a-z]{1,22})$/;
  const GROUP_ORDER = ['surplace', 'emporter', 'livraison'];
  function groupKey(channel) {
    const c = chKey(channel);
    if (DINE.has(c)) return 'surplace';
    if (TAKE.has(c)) return 'emporter';
    if (HOME.has(c)) return 'livraison';
    if (PLATFORM.test(c)) return 'p:' + c;
    return 'autres';
  }
  /* steps().byChannel → une colonne par groupe. Personnel et charges fixes
   * ne sont PAS répartis : ils n'apparaissent qu'au total. */
  function channels(byChannel) {
    const map = new Map();
    (byChannel || []).forEach((c) => {
      if (!c) return;
      const k = groupKey(c.channel);
      const g = map.get(k) || { key: k, channels: [], n: 0, salesTTC: 0, salesHT: 0, goods: 0, commissions: 0, packaging: 0, contribution: 0, unknown: false };
      g.channels.push(chKey(c.channel));
      g.n += num(c.n); g.salesTTC += num(c.salesTTC); g.salesHT += num(c.salesHT);
      g.commissions += num(c.commissions); g.packaging += num(c.packaging);
      if (c.goods == null || c.margin == null) g.unknown = true;
      else { g.goods += num(c.goods); g.contribution += num(c.margin); }
      map.set(k, g);
    });
    const rank = (k) => { const i = GROUP_ORDER.indexOf(k); return i >= 0 ? i : k === 'autres' ? 99 : 10; };
    return Array.from(map.values()).map((g) => {
      const ht = r2(g.salesHT);
      const contribution = g.unknown ? null : r2(g.contribution);
      return {
        key: g.key, channels: g.channels, n: g.n, salesTTC: r2(g.salesTTC), salesHT: ht,
        goods: g.unknown ? null : r2(g.goods), commissions: r2(g.commissions), packaging: r2(g.packaging),
        contribution, pct: contribution == null || !(ht > 0) ? null : r4((contribution / ht) * 100),
      };
    }).filter((g) => g.salesTTC > 0 || g.n > 0)
      .sort((a, b) => rank(a.key) - rank(b.key) || b.salesHT - a.salesHT);
  }

  /* Les pertes lues dans /api/cost-variance (un établissement) : la
   * consommation réelle moins la théorique (Z − A = v, en centimes). Sans
   * inventaire compté, l'écart n'est pas mesuré : seules les pertes déclarées
   * comptent, et c'est dit. */
  function lossesFrom(site, state) {
    if (state === 'loading' || state === 'unavailable') return { status: state, amount: null };
    const r = site && site.ratios;
    if (!r) return { status: 'unavailable', amount: null };
    const counted = !!(site.variance && site.variance.countsFound);
    const cents = Math.round(num(r.wasteCents));
    const parts = {
      declared: r2(num(r.declaredWasteCents) / 100), gifts: r2(num(r.giftCostCents) / 100),
      lost: r2(num(r.lostDeliveryCents) / 100), counts: r2((num(r.countShrinkCents) - num(r.countOverCents)) / 100),
    };
    if (counted) return { status: 'measured', amount: r2(cents / 100), parts };
    if (cents !== 0) return { status: 'declared', amount: r2(cents / 100), parts };
    return { status: 'unmeasured', amount: null, parts };
  }

  /* LA CASCADE. Chaque total est le total précédent moins ce qui le sépare de
   * lui, calculé ici sur les montants affichés (au centime) pour que la page
   * se lise et s'additionne sans écart d'arrondi. */
  function waterfall(a) {
    const o = a || {};
    const s = o.steps;
    if (!s) return null;
    const ht = r2(s.salesHT);
    const tooFew = !!s.tooFew;
    const goods = tooFew || !s.goods ? null : r2(s.goods.total);
    const L = o.losses || { status: 'unmeasured', amount: null };
    const loss = (L.status === 'measured' || L.status === 'declared') && L.amount != null ? r2(L.amount) : null;
    const com = r2(s.commissions && s.commissions.total);
    const pack = r2(s.packaging && s.packaging.total);
    const contribution = tooFew ? null : r2(ht - goods - (loss || 0) - com - pack);
    const staff = o.staff ? r2(o.staff.total) : null;
    const fixed = o.fixed ? r2(o.fixed.total) : 0;
    const net = contribution == null ? null : r2(contribution - (staff || 0) - fixed);
    const rows = [
      { key: 'ttc', kind: 'start', value: r2(s.salesTTC) },
      { key: 'vat', kind: 'minus', value: r2(num(s.salesTTC) - ht) },
      { key: 'ht', kind: 'total', value: ht },
      { key: 'goods', kind: 'minus', value: goods, state: tooFew ? 'toofew' : (s.estimated ? 'estimated' : '') },
      { key: 'losses', kind: 'minus', value: loss, state: L.status },
      { key: 'com', kind: 'minus', value: com },
      { key: 'pack', kind: 'minus', value: pack },
      { key: 'contribution', kind: 'total', value: contribution, state: tooFew ? 'toofew' : '' },
      { key: 'labour', kind: 'minus', value: staff, state: staff == null ? 'missing' : (o.staff.socialSet ? '' : 'nosocial') },
      { key: 'fixed', kind: 'minus', value: fixed, state: fixed > 0 ? '' : 'none' },
      { key: 'net', kind: 'total', value: net, state: tooFew ? 'toofew' : (staff == null ? 'partial' : '') },
    ];
    rows.forEach((r) => { r.pct = r.value == null || !(ht > 0) ? null : r4((r.value / ht) * 100); });
    return { rows, tooFew, costedPct: s.costedPct == null ? null : num(s.costedPct), ht, contribution, net };
  }
  const rowOf = (w, key) => (w && w.rows.find((r) => r.key === key)) || null;

  /* Le bandeau d'indicateurs : coût matière théorique et réel, prime cost,
   * panier moyen, tickets, et le seuil de rentabilité du mois. */
  function kpis(a) {
    const o = a || {};
    const s = o.steps, w = o.wf;
    if (!s || !w) return null;
    const ht = w.ht;
    const goods = rowOf(w, 'goods').value;
    const lossRow = rowOf(w, 'losses');
    const loss = lossRow.value;
    const staff = rowOf(w, 'labour').value;
    const p = (v) => (v == null || !(ht > 0) ? null : r4((v / ht) * 100));
    const tickets = (s.byChannel || []).reduce((n, c) => n + num(c.n), 0);
    const grossTTC = (s.byChannel || []).reduce((n, c) => n + num(c.salesTTC), 0);
    const be = o.breakEven || null;
    let breakEven = null;
    if (be) {
      const need = be.salesNeeded != null && be.salesNeeded > 0 ? num(be.salesNeeded) : null;
      breakEven = {
        reason: need == null ? (be.reason || 'no-costs') : '',
        need: need == null ? null : r2(need), sold: r2(be.soldSoFar), month: be.month || '',
        progress: need == null ? null : Math.max(0, Math.min(100, r4((num(be.soldSoFar) / need) * 100))),
      };
    }
    return {
      foodTheo: goods == null ? null : p(goods),
      foodReal: goods == null || loss == null ? null : p(goods + loss),
      foodRealState: goods == null ? 'toofew' : lossRow.state,
      prime: goods == null || staff == null ? null : p(goods + (loss || 0) + staff),
      primeBasis: loss == null ? 'theo' : 'real',
      primeState: goods == null ? 'toofew' : staff == null ? 'missing' : '',
      tickets,
      basket: tickets > 0 ? r2(grossTTC / tickets) : null,
      breakEven,
    };
  }

  /* Les journées d'une période, dans la convention de « Résultat net » : la
   * liste de KiwiCharges.daysFor pour les quatre périodes qu'elle connaît, et
   * pour les autres les journées de caisse que couvrent les bornes de
   * KiwiDateRange (`t0` : début de la journée en cours). */
  const STANDARD = ['aujourdhui', 'hier', 'septJours', 'trenteJours'];
  function periodDays(o) {
    const a = o || {};
    if (STANDARD.indexOf(a.range) >= 0 && typeof a.daysFor === 'function') return a.daysFor(a.range);
    const today = a.today, add = a.addDays;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(today || '')) || typeof add !== 'function') return [];
    const t0 = num(a.t0), from = num(a.from);
    const first = add(today, -Math.round((t0 - from) / 864e5));
    const open = !(a.to < Infinity) || a.to > num(a.now);
    const last = open ? today : add(today, -Math.round((t0 - num(a.to)) / 864e5) - 1);
    const out = [];
    for (let d = first, i = 0; d <= last && i < 400; d = add(d, 1), i++) out.push(d);
    return out;
  }

  /* Une tranche du registre (une heure, un serveur) : ses ventes et leurs
   * lignes, renumérotées, sans remboursements (ils ne disent ni l'heure ni
   * le serveur de la vente qu'ils annulent). Le moteur la lit comme une
   * période entière, seuil de chiffrage compris. */
  function subLedger(L, sales) {
    const lines = [], out = [];
    let gross = 0;
    (sales || []).forEach((s) => {
      const rows = (L.lines || []).slice(num(s.l0), num(s.l0) + num(s.ln));
      out.push(Object.assign({}, s, { l0: lines.length, ln: rows.length }));
      rows.forEach((r) => lines.push(r));
      gross += num(s.amount);
    });
    return { basis: L.basis, sales: out, lines, gross, refunds: 0, net: gross };
  }
  function slices(L, keyOf, stepsOf) {
    if (!L || typeof keyOf !== 'function' || typeof stepsOf !== 'function') return [];
    const groups = new Map();
    (L.sales || []).forEach((s) => {
      const k = keyOf(s);
      if (!groups.has(k)) groups.set(k, []);
      groups.get(k).push(s);
    });
    return Array.from(groups.entries()).map(([key, list]) => {
      let st = null;
      try { st = stepsOf(subLedger(L, list)); } catch (_) { st = null; }
      const ht = st ? r2(st.salesHT) : 0;
      const m = st && st.margin != null ? r2(st.margin) : null;
      return { key, n: list.length, salesHT: ht, contribution: m, pct: m == null || !(ht > 0) ? null : r4((m / ht) * 100), tooFew: !!(st && st.tooFew) };
    });
  }

  /* Qui voit des chiffres : une vraie session, et le patron seul (la page
   * porte les salaires). Une démonstration ne voit jamais un montant. */
  function access(o) {
    const a = o || {};
    if ((a.role || 'owner') !== 'owner') return 'owner-only';
    return a.real ? 'real' : 'demo';
  }

  const model = { groupKey, channels, lossesFrom, waterfall, kpis, periodDays, subLedger, slices, access, PLATFORM, DINE, TAKE, HOME };

  /* ═══════════════════════════ les mots ═══════════════════════════ */
  const STR = {
    fr: {
      title: 'Marge réelle', sub: 'Ce qui reste vraiment de vos ventes', ownerOnly: 'Accès propriétaire uniquement',
      periodAria: 'Période',
      periods: { aujourdhui: 'Aujourd’hui', hier: 'Hier', septJours: '7 jours', trenteJours: '30 jours', moisDernier: 'Mois dernier', trimestre: 'Trimestre', annee: 'Année', personnalise: 'Période choisie' },
      demoH: 'La marge réelle se calcule sur vos vraies ventes',
      demoP: 'Cette page lit les ventes, les recettes, le stock, l’équipe et les charges de votre établissement. En démonstration, elle n’affiche aucun chiffre.',
      noEngine: 'Le calcul de la marge n’est pas disponible pour le moment. Rechargez la page.',
      noSales: 'Aucune vente sur la période.',
      cover: 'Coût connu sur {p} des ventes',
      coverAll: 'Coût connu sur toutes les ventes',
      coverFew: 'Trop peu chiffré : le coût n’est connu que sur {p} des ventes. Kiwi ne calcule pas de marge en dessous de 50 %, pour ne pas l’inventer.',
      tooFew: 'trop peu chiffré', unmeasured: 'non mesuré', missing: 'non renseigné', loading: 'lecture…', unavailable: 'indisponible',
      ofHT: 'du CA HT',
      wfTitle: 'De vos ventes à votre résultat', wfSub: 'Touchez une ligne pour voir comment elle se calcule',
      rows: {
        ttc: 'CA TTC', vat: 'TVA', ht: 'CA HT', goods: 'Coût matière théorique', losses: 'Pertes et écarts d’inventaire',
        com: 'Commissions plateformes et frais', pack: 'Emballages', contribution: 'Marge de contribution',
        labour: 'Main d’oeuvre', fixed: 'Charges fixes', net: 'Résultat net',
      },
      estimated: 'en partie estimé', declaredOnly: 'pertes déclarées seulement', partialNet: 'sans le personnel',
      why: {
        ttc: 'Tout ce qui est encaissé sur la période, remboursements déduits ({r}). Les tickets annulés et les règlements reçus deux fois ne comptent pas.',
        vatRate: 'TVA de {p} % réglée dans votre caisse, sur des prix TTC.',
        vatExcl: 'Vos prix sont saisis hors taxe : il n’y a rien à retirer.',
        vatNone: 'Aucune TVA réglée dans votre caisse : le CA HT est égal au CA TTC.',
        ht: 'La base de tous les pourcentages de cette page.',
        goodsAll: 'Coût d’achat de chaque ligne vendue : fiche technique, coût saisi ou coût gelé au moment de la vente.',
        goodsEst: 'Coût d’achat mesuré sur {p} des ventes, ligne par ligne. Le reste est estimé au même ratio.',
        goodsFew: 'Le coût n’est connu que sur {p} des ventes. En dessous de 50 %, la marge n’est pas calculée.',
        goodsMissing: '{n} produit(s) vendu(s) sans coût, à commencer par {name}.',
        lossMeasured: 'Consommation réelle moins théorique, d’après le stock : pertes déclarées {a}, offerts {b}, livraisons perdues {c}, écarts d’inventaire {d}.',
        lossDeclared: 'Aucun inventaire compté sur la période : seules les pertes déclarées comptent ({a}). L’écart entre stock réel et théorique n’est pas mesuré.',
        lossNone: 'Aucun inventaire compté sur la période : l’écart entre stock réel et théorique n’est pas mesuré.',
        lossLoading: 'Lecture du stock en cours.',
        lossDown: 'Le stock n’a pas pu être lu. Réessayez dans un moment.',
        com: 'Paiements par carte {a} · plateformes {b}, aux taux réglés dans Charges et commissions.',
        comNone: 'Aucun taux de commission réglé : rien n’est déduit.',
        pack: 'Par commande {a} · par article qui sort de la salle {b}.',
        packNone: 'Aucun emballage réglé : rien n’est déduit.',
        contribution: 'Ce que vos ventes laissent pour payer le personnel et les charges fixes.',
        labour: 'Paie d’Équipe sur {n} journée(s) : salaires {a}, heures {b}, charges sociales {c}.',
        labourNoSocial: 'Taux de charges sociales non réglé : elles ne sont pas comptées.',
        labourMissing: 'Aucun salaire dans Équipe : le personnel n’est pas compté.',
        fixed: 'Charges fixes de Dépenses réparties jour par jour sur {n} journée(s).',
        fixedNone: 'Aucune charge fixe saisie : loyer, énergie et abonnements ne sont pas comptés.',
        net: 'Marge de contribution moins personnel et charges fixes. Avant impôts et amortissements.',
      },
      fix: { recipes: 'Compléter les recettes', count: 'Compter le stock', charges: 'Régler les commissions', pack: 'Régler les emballages', team: 'Ouvrir Paie & planning', expenses: 'Ouvrir Dépenses' },
      kpi: {
        foodTheo: 'Coût matière théorique', foodReal: 'Coût matière réel', prime: 'Prime cost', primeSub: 'matière et personnel',
        primeTheo: 'sur le coût théorique', basket: 'Panier moyen', tickets: 'Tickets', be: 'Seuil de rentabilité',
        beOf: '{a} sur {b} ce mois-ci', beNoCosts: 'saisissez vos charges', beTooFew: 'trop peu chiffré', beNoSales: 'pas assez de ventes', beNegative: 'non atteignable',
      },
      chTitle: 'Par canal', chSub: 'Le personnel et les charges fixes ne sont pas répartis par canal : ils comptent seulement au total.',
      chNone: 'Aucune vente par canal sur la période.',
      chRows: { ht: 'CA HT', goods: 'Coût matière', com: 'Commissions', pack: 'Emballages', contribution: 'Contribution', pct: 'Contribution %' },
      groups: { surplace: 'Sur place', emporter: 'À emporter', livraison: 'Livraison maison', autres: 'Autres canaux' },
      tickets: '{n} tickets', ticket1: '{n} ticket',
      hoursTitle: 'Par heure', sellersTitle: 'Par serveur',
      slicesSub: 'Mêmes règles que le total, vente par vente. Les remboursements ne sont pas répartis.',
      hourLbl: '{h} h', unassigned: 'Non attribué', best: 'meilleure', worst: 'plus faible',
      sliceCols: ['Ventes HT', 'Contribution', '%'], sellerCol: 'Serveur', hourCol: 'Heure',
      none: 'Rien sur la période.',
    },
    en: {
      title: 'Real margin', sub: 'What your sales really leave you', ownerOnly: 'Owner access only',
      periodAria: 'Period',
      periods: { aujourdhui: 'Today', hier: 'Yesterday', septJours: '7 days', trenteJours: '30 days', moisDernier: 'Last month', trimestre: 'Quarter', annee: 'Year', personnalise: 'Chosen period' },
      demoH: 'Your real margin is computed on your real sales',
      demoP: 'This page reads your venue’s sales, recipes, stock, team and costs. In the demo, it shows no figures.',
      noEngine: 'The margin calculation is not available right now. Reload the page.',
      noSales: 'No sales in this period.',
      cover: 'Cost known on {p} of sales',
      coverAll: 'Cost known on every sale',
      coverFew: 'Too few costs: the cost is known on only {p} of sales. Kiwi does not compute a margin below 50 %, so it never invents one.',
      tooFew: 'too few costs', unmeasured: 'not measured', missing: 'not set', loading: 'reading…', unavailable: 'unavailable',
      ofHT: 'of sales excl. VAT',
      wfTitle: 'From your sales to your result', wfSub: 'Tap a line to see how it is computed',
      rows: {
        ttc: 'Sales incl. VAT', vat: 'VAT', ht: 'Sales excl. VAT', goods: 'Theoretical food cost', losses: 'Waste and stock variance',
        com: 'Platform fees and commissions', pack: 'Packaging', contribution: 'Contribution margin',
        labour: 'Labour', fixed: 'Fixed costs', net: 'Net result',
      },
      estimated: 'partly estimated', declaredOnly: 'declared waste only', partialNet: 'without staff',
      why: {
        ttc: 'Everything cashed in over the period, refunds deducted ({r}). Voided tickets and settlements received twice do not count.',
        vatRate: '{p} % VAT set on your till, on VAT-inclusive prices.',
        vatExcl: 'Your prices are entered excluding VAT: nothing to remove.',
        vatNone: 'No VAT set on your till: sales excl. VAT equal sales incl. VAT.',
        ht: 'The base of every percentage on this page.',
        goodsAll: 'Purchase cost of each line sold: recipe, entered cost, or cost frozen at the time of sale.',
        goodsEst: 'Purchase cost measured on {p} of sales, line by line. The rest is estimated at the same ratio.',
        goodsFew: 'The cost is known on only {p} of sales. Below 50 %, the margin is not computed.',
        goodsMissing: '{n} product(s) sold without a cost, starting with {name}.',
        lossMeasured: 'Actual minus theoretical use, from your stock: declared waste {a}, comps {b}, lost deliveries {c}, stock count variance {d}.',
        lossDeclared: 'No stock count in this period: only declared waste counts ({a}). The gap between actual and theoretical stock is not measured.',
        lossNone: 'No stock count in this period: the gap between actual and theoretical stock is not measured.',
        lossLoading: 'Reading your stock.',
        lossDown: 'Your stock could not be read. Try again in a moment.',
        com: 'Card payments {a} · platforms {b}, at the rates set in Costs and commissions.',
        comNone: 'No commission rate set: nothing is deducted.',
        pack: 'Per order {a} · per item that leaves the dining room {b}.',
        packNone: 'No packaging set: nothing is deducted.',
        contribution: 'What your sales leave to pay staff and fixed costs.',
        labour: 'Team payroll over {n} day(s): salaries {a}, hours {b}, social charges {c}.',
        labourNoSocial: 'Social charge rate not set: they are not counted.',
        labourMissing: 'No salary in Team: staff is not counted.',
        fixed: 'Fixed costs from Expenses, spread day by day over {n} day(s).',
        fixedNone: 'No fixed cost entered: rent, utilities and subscriptions are not counted.',
        net: 'Contribution margin minus staff and fixed costs. Before tax and depreciation.',
      },
      fix: { recipes: 'Complete recipes', count: 'Count stock', charges: 'Set commissions', pack: 'Set packaging', team: 'Open Payroll & schedule', expenses: 'Open Expenses' },
      kpi: {
        foodTheo: 'Theoretical food cost', foodReal: 'Actual food cost', prime: 'Prime cost', primeSub: 'food and labour',
        primeTheo: 'on theoretical cost', basket: 'Average ticket', tickets: 'Tickets', be: 'Break-even',
        beOf: '{a} of {b} this month', beNoCosts: 'enter your costs', beTooFew: 'too few costs', beNoSales: 'not enough sales', beNegative: 'out of reach',
      },
      chTitle: 'By channel', chSub: 'Staff and fixed costs are not split by channel: they only count in the total.',
      chNone: 'No sales by channel in this period.',
      chRows: { ht: 'Sales excl. VAT', goods: 'Food cost', com: 'Commissions', pack: 'Packaging', contribution: 'Contribution', pct: 'Contribution %' },
      groups: { surplace: 'Dine-in', emporter: 'Takeaway', livraison: 'Own delivery', autres: 'Other channels' },
      tickets: '{n} tickets', ticket1: '{n} ticket',
      hoursTitle: 'By hour', sellersTitle: 'By server',
      slicesSub: 'Same rules as the total, sale by sale. Refunds are not split.',
      hourLbl: '{h}:00', unassigned: 'Unassigned', best: 'best', worst: 'lowest',
      sliceCols: ['Sales excl. VAT', 'Contribution', '%'], sellerCol: 'Server', hourCol: 'Hour',
      none: 'Nothing in this period.',
    },
    ar: {
      title: 'الهامش الحقيقي', sub: 'ما يتبقى فعلاً من مبيعاتك', ownerOnly: 'الوصول للمالك فقط',
      periodAria: 'الفترة',
      periods: { aujourdhui: 'اليوم', hier: 'أمس', septJours: '7 أيام', trenteJours: '30 يومًا', moisDernier: 'الشهر الماضي', trimestre: 'الربع', annee: 'السنة', personnalise: 'الفترة المختارة' },
      demoH: 'يُحسب الهامش الحقيقي على مبيعاتك الفعلية',
      demoP: 'تقرأ هذه الصفحة مبيعات مؤسستك ووصفاتها ومخزونها وفريقها ومصاريفها. في العرض التوضيحي لا تعرض أي رقم.',
      noEngine: 'حساب الهامش غير متاح حاليًا. أعد تحميل الصفحة.',
      noSales: 'لا مبيعات في هذه الفترة.',
      cover: 'التكلفة معروفة على {p} من المبيعات',
      coverAll: 'التكلفة معروفة على كل المبيعات',
      coverFew: 'تكاليف غير كافية: التكلفة معروفة على {p} فقط من المبيعات. لا يحسب Kiwi الهامش تحت 50 % حتى لا يخترعه.',
      tooFew: 'تكاليف غير كافية', unmeasured: 'غير مقيس', missing: 'غير مُدخل', loading: 'جارٍ القراءة…', unavailable: 'غير متاح',
      ofHT: 'من المبيعات دون ضريبة',
      wfTitle: 'من مبيعاتك إلى نتيجتك', wfSub: 'المس سطرًا لترى طريقة حسابه',
      rows: {
        ttc: 'المبيعات مع الضريبة', vat: 'الضريبة', ht: 'المبيعات دون ضريبة', goods: 'تكلفة المواد النظرية', losses: 'الخسائر وفوارق الجرد',
        com: 'عمولات المنصات والرسوم', pack: 'التغليف', contribution: 'هامش المساهمة',
        labour: 'اليد العاملة', fixed: 'المصاريف الثابتة', net: 'النتيجة الصافية',
      },
      estimated: 'مقدّرة جزئيًا', declaredOnly: 'الخسائر المصرّح بها فقط', partialNet: 'دون المستخدمين',
      why: {
        ttc: 'كل ما تم قبضه خلال الفترة بعد خصم المرجوعات ({r}). التذاكر الملغاة والدفعات المستلمة مرتين لا تُحتسب.',
        vatRate: 'ضريبة {p} % مضبوطة في صندوقك، على أسعار شاملة للضريبة.',
        vatExcl: 'أسعارك مُدخلة دون ضريبة: لا شيء يُخصم.',
        vatNone: 'لا ضريبة مضبوطة في صندوقك: المبيعات دون ضريبة تساوي المبيعات مع الضريبة.',
        ht: 'أساس كل النسب في هذه الصفحة.',
        goodsAll: 'تكلفة شراء كل سطر مبيع: البطاقة التقنية، أو التكلفة المُدخلة، أو التكلفة المثبتة عند البيع.',
        goodsEst: 'تكلفة الشراء مقيسة على {p} من المبيعات سطرًا بسطر، والباقي مقدّر بالنسبة نفسها.',
        goodsFew: 'التكلفة معروفة على {p} فقط من المبيعات. تحت 50 % لا يُحسب الهامش.',
        goodsMissing: '{n} منتج مبيع دون تكلفة، أولها {name}.',
        lossMeasured: 'الاستهلاك الفعلي ناقص النظري حسب المخزون: خسائر مصرّح بها {a}، مجانيات {b}، توصيلات ضائعة {c}، فوارق الجرد {d}.',
        lossDeclared: 'لا جرد خلال الفترة: تُحتسب الخسائر المصرّح بها فقط ({a}). الفارق بين المخزون الفعلي والنظري غير مقيس.',
        lossNone: 'لا جرد خلال الفترة: الفارق بين المخزون الفعلي والنظري غير مقيس.',
        lossLoading: 'جارٍ قراءة المخزون.',
        lossDown: 'تعذرت قراءة المخزون. حاول بعد قليل.',
        com: 'الأداء بالبطاقة {a} · المنصات {b}، بالنسب المضبوطة في المصاريف والعمولات.',
        comNone: 'لا نسبة عمولة مضبوطة: لا شيء يُخصم.',
        pack: 'لكل طلب {a} · لكل منتج يخرج من القاعة {b}.',
        packNone: 'لا تغليف مضبوط: لا شيء يُخصم.',
        contribution: 'ما تتركه مبيعاتك لأداء أجور المستخدمين والمصاريف الثابتة.',
        labour: 'أجور الفريق على {n} يوم: الرواتب {a}، الساعات {b}، التحملات الاجتماعية {c}.',
        labourNoSocial: 'نسبة التحملات الاجتماعية غير مضبوطة: لا تُحتسب.',
        labourMissing: 'لا أجور في الفريق: لا تُحتسب كلفة المستخدمين.',
        fixed: 'المصاريف الثابتة من المصاريف موزعة يومًا بيوم على {n} يوم.',
        fixedNone: 'لا مصاريف ثابتة مُدخلة: الإيجار والطاقة والاشتراكات غير محتسبة.',
        net: 'هامش المساهمة ناقص المستخدمين والمصاريف الثابتة. قبل الضرائب والاستهلاكات.',
      },
      fix: { recipes: 'إكمال الوصفات', count: 'جرد المخزون', charges: 'ضبط العمولات', pack: 'ضبط التغليف', team: 'فتح الأجور والتخطيط', expenses: 'فتح المصاريف' },
      kpi: {
        foodTheo: 'تكلفة المواد النظرية', foodReal: 'تكلفة المواد الفعلية', prime: 'التكلفة الأساسية', primeSub: 'المواد واليد العاملة',
        primeTheo: 'على التكلفة النظرية', basket: 'متوسط التذكرة', tickets: 'التذاكر', be: 'عتبة المردودية',
        beOf: '{a} من {b} هذا الشهر', beNoCosts: 'أدخل مصاريفك', beTooFew: 'تكاليف غير كافية', beNoSales: 'مبيعات غير كافية', beNegative: 'غير قابلة للبلوغ',
      },
      chTitle: 'حسب القناة', chSub: 'المستخدمون والمصاريف الثابتة لا توزع حسب القناة: تُحتسب في المجموع فقط.',
      chNone: 'لا مبيعات حسب القناة في هذه الفترة.',
      chRows: { ht: 'المبيعات دون ضريبة', goods: 'تكلفة المواد', com: 'العمولات', pack: 'التغليف', contribution: 'المساهمة', pct: 'المساهمة %' },
      groups: { surplace: 'في المحل', emporter: 'للأخذ', livraison: 'توصيل المحل', autres: 'قنوات أخرى' },
      tickets: '{n} تذكرة', ticket1: 'تذكرة واحدة',
      hoursTitle: 'حسب الساعة', sellersTitle: 'حسب النادل',
      slicesSub: 'نفس قواعد المجموع، بيعًا ببيع. المرجوعات لا توزع.',
      hourLbl: '{h}:00', unassigned: 'غير محدد', best: 'الأفضل', worst: 'الأضعف',
      sliceCols: ['المبيعات دون ضريبة', 'المساهمة', '%'], sellerCol: 'النادل', hourCol: 'الساعة',
      none: 'لا شيء في هذه الفترة.',
    },
  };
  root.KiwiMarge = { model, STR };
  if (typeof module !== 'undefined' && module.exports) module.exports = root.KiwiMarge;

  /* ═══════════════════════════ la page ═══════════════════════════ */
  if (typeof document === 'undefined' || !window.Kiwi || !window.Kiwi.handlers) return;

  const lang = () => { let l = 'fr'; try { l = window.KiwiI18n.getLang() || 'fr'; } catch (_) {} return STR[l] ? l : 'fr'; };
  const S = () => STR[lang()];
  /* t('why.goodsEst', { p }) : une clé à points, puis {x} remplacés. */
  const t = (k, o) => {
    let v = k.split('.').reduce((acc, p) => (acc && acc[p] != null ? acc[p] : null), S());
    if (v == null) v = k.split('.').reduce((acc, p) => (acc && acc[p] != null ? acc[p] : null), STR.fr);
    return o ? String(v).replace(/\{(\w+)\}/g, (_, x) => (o[x] == null ? '' : o[x])) : v;
  };
  const esc = (v) => String(v == null ? '' : v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  /* Une phrase traduite, déjà échappée, dont chaque valeur insérée (montant,
   * nom de plat) est isolée : en arabe « 20 000 MAD » ne se retourne pas. */
  const th = (k, o) => esc(t(k)).replace(/\{(\w+)\}/g, (_, x) => (o && o[x] != null ? `<bdi>${esc(o[x])}</bdi>` : ''));
  /* Les nombres du tableau de bord : 1 376 et 68,8 en français et en arabe,
   * 1,376 et 68.8 en anglais ; isolés de gauche à droite dans une phrase
   * arabe, le signe moins reste devant le montant (U+2212). */
  const nf = (v, d) => {
    const o = { minimumFractionDigits: d || 0, maximumFractionDigits: d || 0 };
    try { return new Intl.NumberFormat(lang() === 'en' ? 'en-GB' : 'fr-FR', o).format(v); } catch (_) { return Number(v).toFixed(d || 0); }
  };
  const signed = (v, d) => (v < 0 ? '−' : '') + nf(Math.abs(v), d);
  const bdi = (x) => `<bdi dir="ltr">${esc(x)}</bdi>`;
  const madTxt = (v) => signed(Math.round(num(v))) + ' MAD';
  const cashTxt = (v) => { const x = r2(v); return signed(x, Number.isInteger(x) ? 0 : 2) + ' MAD'; };
  const pctTxt = (v) => (v == null ? '·' : signed(Math.round(num(v) * 10) / 10, 1) + ' %');

  const State = { range: '', open: new Set(), cv: new Map(), be: null, beAt: 0, timer: 0 };
  const PERIODS = ['aujourdhui', 'hier', 'septJours', 'trenteJours', 'moisDernier', 'trimestre', 'annee'];

  function role() { try { return window.__kiwiRole || 'owner'; } catch (_) { return 'owner'; } }
  function real() { try { return !!(window.KiwiEnv && window.KiwiEnv.isReal && window.KiwiEnv.isReal()); } catch (_) { return false; } }
  function venueId() { try { return window.KiwiVenue.getVenue(); } catch (_) { return ''; } }
  function slug() { try { return String((window.KiwiVenue.getCurrentVenueData() || {}).slug || ''); } catch (_) { return ''; } }
  function onPage() { return document.body.classList.contains('page-genpage') && !!document.querySelector('.dash-genpage [data-mr-root]'); }

  function bounds(range) {
    try {
      const b = window.KiwiDateRange.bounds(range);
      if (Array.isArray(b) && isFinite(b[0])) return [b[0], b[1] === Infinity ? Date.now() + 1 : b[1], b[1]];
    } catch (_) {}
    return null;
  }
  /* Le journal de la caisse, comme la tuile Marge le lit (ventes « à la
   * vente », règlements de compte exclus), plus les remboursements. */
  function money() {
    const vid = venueId();
    let list = [];
    try { list = window.KiwiSales.list(vid) || []; } catch (_) { list = []; }
    try {
      const M = window.KiwiSalesMath;
      if (M && M.atSale && M.atSale()) list = list.filter((e) => !M.isSettlement(e)).map((e) => Object.assign({}, e, { amount: M.saleValue(e), received: Math.max(0, num(e.amount)) }));
    } catch (_) {}
    let refunds = [];
    try { refunds = (window.KiwiRefunds.list(vid) || []).map((r) => Object.assign({}, r, { amount: -Math.abs(num(r.amount)), kind: 'refund' })); } catch (_) { refunds = []; }
    return { list, all: list.concat(refunds) };
  }

  /* /api/cost-variance sur les journées de la période, gardé 60 s. */
  function costVariance(days) {
    const m = slug();
    if (!m || !days.length) return { state: 'unavailable' };
    const key = [m, days[0], days[days.length - 1]].join('|');
    const hit = State.cv.get(key);
    if (hit && (hit.pending || Date.now() - hit.at < 60000)) return hit.pending ? { state: 'loading' } : hit.res;
    const pending = fetch(`/api/cost-variance?merchant=${encodeURIComponent(m)}&from=${days[0]}&to=${days[days.length - 1]}`, { credentials: 'same-origin' })
      .then((r) => (r.ok ? r.json() : null)).catch(() => null)
      .then((body) => {
        const site = body && Array.isArray(body.sites) ? (body.sites.find((x) => x && x.merchant === m) || body.sites[0]) : null;
        State.cv.set(key, { at: Date.now(), res: site ? { state: 'ok', site } : { state: 'unavailable' } });
        if (onPage()) render();
      });
    State.cv.set(key, { at: Date.now(), pending });
    return { state: 'loading' };
  }
  function breakEven() {
    if (State.be && Date.now() - State.beAt < 60000) return State.be;
    try { State.be = window.KiwiCharges.breakEven(); } catch (_) { State.be = null; }
    State.beAt = Date.now();
    return State.be;
  }

  /* Tout ce que la page affiche, lu une fois par rendu. */
  function collect(range) {
    const C = window.KiwiCost, K = window.KiwiCharges, E = window.KiwiChargesEngine;
    if (!C || !C.ledger || !K || !K.doc || !E || !E.steps) return { engine: false };
    const b = bounds(range);
    if (!b) return { engine: false };
    const [from, to, rawTo] = b;
    const { list, all } = money();
    let L = null;
    try { L = C.ledger(all, { from, to }); } catch (_) { L = null; }
    if (!L) return { engine: false };
    const doc = K.doc();
    const netOf = (x) => { try { return C.netOf(x, L.basis); } catch (_) { return x; } };
    const stepsOf = (sub) => E.steps(doc, { L: sub, netOf });
    let steps = null;
    try { steps = stepsOf(L); } catch (_) { steps = null; }
    if (!steps) return { engine: false };
    let cov = null;
    try { cov = C.summarize(L); } catch (_) { cov = null; }
    const b0 = bounds('aujourdhui');
    const days = model.periodDays({ range, daysFor: K.daysFor, today: K.today && K.today(), addDays: E.days && E.days.addDays, t0: b0 ? b0[0] : from, from, to: rawTo, now: Date.now() });
    let res = null;
    try { res = K.result({ days, cov: null, ledger: null }); } catch (_) { res = null; }
    const cv = costVariance(days);
    const losses = model.lossesFrom(cv.site, cv.state === 'ok' ? '' : cv.state);
    const wf = model.waterfall({ steps, losses, staff: res && res.staff, fixed: res && res.fixed });
    const kp = model.kpis({ steps, wf, breakEven: breakEven() });
    /* Une heure, un serveur : la même règle sur chaque tranche du registre. */
    const idOf = (e) => String(e.saleId || e.id || (e.cursor ? 'c' + e.cursor : ''));
    const who = new Map();
    list.forEach((e) => { if (e) who.set(idOf(e), String(e.server || e.seller || '').trim()); });
    const hours = model.slices(L, (s) => new Date(num(s.ts)).getHours(), stepsOf).sort((x, y) => x.key - y.key);
    const sellers = model.slices(L, (s) => who.get(String(s.id)) || '', stepsOf).sort((x, y) => (y.contribution == null ? -Infinity : y.contribution) - (x.contribution == null ? -Infinity : x.contribution) || y.salesHT - x.salesHT);
    let basis = null;
    try { basis = L.basis || C.basis(); } catch (_) { basis = null; }
    return { engine: true, steps, wf, kp, losses, res, days, cov, basis, groups: model.channels(steps.byChannel), hours, sellers };
  }

  /* ─────────────────────────── le dessin ─────────────────────────── */
  const CSS = '.mr{display:grid;gap:16px;min-width:0;container-type:inline-size}'
    + '.mr-seg{display:inline-flex;gap:2px;padding:4px;border-radius:999px;background:var(--n-100);border:1px solid var(--n-200);max-width:100%;overflow-x:auto;scrollbar-width:none}'
    + '.mr-seg button{border:0;background:transparent;color:var(--n-600);font:inherit;font-size:13px;font-weight:500;padding:7px 14px;border-radius:999px;cursor:pointer;white-space:nowrap;min-height:36px}'
    + '.mr-seg button.on{color:var(--ink)}body:not(.design-vexel) .mr-seg[data-kw-lens] button.on{color:var(--inverse-ink)}'
    + '.mr-seg:not([data-kw-lens]) button.on{background:var(--surface);box-shadow:0 1px 2px rgba(0,0,0,.08)}'
    + '.mr button:focus-visible{outline:2px solid var(--atlas);outline-offset:2px}'
    + '.mr-card{background:var(--surface);border:1px solid var(--n-200);border-radius:16px;padding:18px;min-width:0}'
    + '.mr-h{display:flex;flex-wrap:wrap;justify-content:space-between;gap:4px 12px;align-items:baseline;margin-bottom:12px}'
    + '.mr-h b{font-size:15px;font-weight:600;color:var(--ink)}.mr-h span{font-size:12.5px;color:var(--n-500)}'
    + '.mr-cover{font-size:13px;color:var(--n-600);line-height:1.5;padding:12px 14px;border-radius:12px;background:var(--n-100);border:1px solid var(--n-200)}'
    + '.mr-cover.is-few{background:var(--warn-soft);color:var(--warn-ink);border-color:transparent}'
    + '.mr-kpis{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:10px}'
    + '.mr-kpi{background:var(--surface);border:1px solid var(--n-200);border-radius:14px;padding:12px 14px;display:grid;gap:4px;align-content:start;min-width:0}'
    + '.mr-kpi span{font-size:12px;color:var(--n-500)}.mr-kpi b{font-size:20px;font-weight:600;letter-spacing:-.01em;color:var(--ink);font-variant-numeric:tabular-nums}'
    + '.mr-kpi small{font-size:11.5px;color:var(--n-500)}.mr-kpi b.is-na{font-size:14px;font-weight:500;color:var(--n-500)}'
    + '.mr-track{height:6px;border-radius:999px;background:var(--n-100);overflow:hidden;margin-top:4px}.mr-track i{display:block;height:100%;background:var(--atlas);border-radius:inherit}'
    + '.mr-wf{display:grid}'
    + '.mr-row{display:grid;grid-template-columns:minmax(0,1fr) auto 64px;gap:2px 12px;align-items:center;width:100%;border:0;border-top:1px solid var(--n-200);background:transparent;padding:11px 2px;font:inherit;text-align:start;color:var(--ink);cursor:pointer;min-height:44px}'
    + '.mr-row:first-child{border-top:0}.mr-row .l{font-size:14px;min-width:0}.mr-row .l small{display:block;font-size:11.5px;color:var(--n-500)}'
    + '.mr-row .v{font-size:14px;font-variant-numeric:tabular-nums;text-align:end;white-space:nowrap}.mr-row .p{font-size:12.5px;color:var(--n-500);text-align:end;font-variant-numeric:tabular-nums;white-space:nowrap}'
    + '.mr-row .v.is-na{color:var(--n-500);font-size:13px}'
    + '.mr-row .bar{grid-column:1/-1;height:4px;border-radius:999px;background:var(--n-100);overflow:hidden}.mr-row .bar i{display:block;height:100%;border-radius:inherit;background:var(--n-300)}'
    + '.mr-row.is-total .l,.mr-row.is-total .v{font-weight:600}.mr-row.is-total .bar i{background:var(--atlas)}.mr-row.is-neg .bar i{background:var(--danger)}'
    + '.mr-row.is-start .bar i{background:var(--n-400)}'
    + '.mr-why{padding:0 2px 12px;font-size:12.5px;line-height:1.5;color:var(--n-600);display:grid;gap:8px;justify-items:start}.mr-why[hidden]{display:none}'
    + '.mr-why p{margin:0}.mr-fix{border:1px solid var(--n-200);background:transparent;color:var(--atlas);font:inherit;font-size:13px;font-weight:500;padding:8px 14px;border-radius:999px;cursor:pointer;min-height:40px}'
    + '.mr-grid{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:16px;align-items:start}'
    + '@media (max-width:980px){.mr-grid{grid-template-columns:minmax(0,1fr)}}@container (max-width:900px){.mr-grid{grid-template-columns:minmax(0,1fr)}}'
    + '.mr-tw{overflow-x:auto;-webkit-overflow-scrolling:touch}'
    + '.mr-tbl{width:100%;border-collapse:collapse;font-size:13px}'
    + '.mr-tbl th{font-weight:500;color:var(--n-500);text-align:end;padding:8px 10px;border-bottom:1px solid var(--n-200);white-space:nowrap;vertical-align:bottom}'
    + '.mr-tbl th small{display:block;font-size:11px;font-weight:400}'
    + '.mr-tbl td{padding:9px 10px;border-bottom:1px solid var(--n-200);text-align:end;font-variant-numeric:tabular-nums;white-space:nowrap;color:var(--ink)}'
    + '.mr-tbl tr:last-child td{border-bottom:0}.mr-tbl th:first-child,.mr-tbl td:first-child{text-align:start;position:sticky;inset-inline-start:0;background:var(--surface)}'
    + '.mr-tbl tr.is-total td{font-weight:600}.mr-tbl td.is-na{color:var(--n-500)}.mr-tbl td small{display:block;color:var(--n-500);font-size:11px;font-weight:400}'
    + '.mr-tag{display:inline-block;margin-inline-start:6px;font-size:11px;color:var(--atlas);font-weight:500}.mr-tag.is-low{color:var(--n-500)}'
    + '.mr-note{font-size:12.5px;color:var(--n-500);line-height:1.5;margin:10px 0 0}'
    + '.mr-empty{padding:40px 22px;text-align:center;max-width:540px;margin:0 auto;display:grid;gap:8px}'
    + '.mr-empty-ico{justify-self:center;width:48px;height:48px;border-radius:14px;display:grid;place-items:center;margin-bottom:8px;color:var(--atlas);background:color-mix(in srgb,var(--atlas) 10%,transparent);border:1px solid color-mix(in srgb,var(--atlas) 18%,transparent)}'
    + '.mr-empty b{font-size:17px;font-weight:600;color:var(--ink)}.mr-empty p{margin:0;font-size:13.5px;color:var(--n-600);line-height:1.5}'
    + '@media (max-width:600px){.mr-card{padding:14px}.mr-row{grid-template-columns:minmax(0,1fr) auto;}.mr-row .p{grid-column:2;grid-row:2}.mr-kpi b{font-size:18px}}';
  function style() {
    if (document.getElementById('mr-css')) return;
    const st = document.createElement('style');
    st.id = 'mr-css';
    st.textContent = CSS;
    document.head.appendChild(st);
  }

  function seg() {
    const list = PERIODS.slice();
    if (State.range === 'personnalise') list.push('personnalise');
    return `<div class="mr-seg" data-lens-demo role="group" aria-label="${esc(t('periodAria'))}">`
      + list.map((p) => `<button type="button" data-lens-item data-mr-period="${p}" class="${p === State.range ? 'on' : ''}" aria-pressed="${p === State.range}">${esc(t('periods.' + p))}</button>`).join('')
      + `</div>`;
  }
  const groupLabel = (k) => {
    if (k.indexOf('p:') === 0) { const c = k.slice(2); try { return window.KiwiCharges.channelLabel(c); } catch (_) { return c; } }
    return t('groups.' + k);
  };
  const ticketsTxt = (n) => (n === 1 ? t('ticket1', { n: nf(1) }) : t('tickets', { n: nf(n) }));
  const fixBtn = (action, label) => `<button type="button" class="mr-fix" data-action="${action}">${esc(t('fix.' + label))}</button>`;

  /* Où chaque montant se règle : le lien reste là même quand rien ne manque. */
  const FIX = { goods: ['nav-menu', 'recipes'], losses: ['nav-stock', 'count'], com: ['charges-open', 'charges'], pack: ['margin-charges', 'pack'], labour: ['nav-payroll', 'team'], fixed: ['nav-expenses', 'expenses'] };
  function why(r, d) {
    const w = whyText(r, d);
    if (!w.fix && FIX[r.key]) w.fix = fixBtn(FIX[r.key][0], FIX[r.key][1]);
    return w;
  }
  /* La ligne de chaque étape, et la phrase qui dit comment elle se calcule. */
  function whyText(r, d) {
    const s = d.steps, out = [];
    const p = (v) => pctTxt(v);
    switch (r.key) {
      case 'ttc': out.push(th('why.ttc', { r: cashTxt(s.refundsTTC) })); break;
      case 'vat': {
        const b = d.basis || {};
        out.push(b.mode === 'rate' && b.included ? th('why.vatRate', { p: nf(num(b.rate), Number.isInteger(num(b.rate)) ? 0 : 1) }) : b.mode === 'rate' ? th('why.vatExcl') : th('why.vatNone'));
        break;
      }
      case 'ht': out.push(th('why.ht')); break;
      case 'goods': {
        out.push(r.state === 'toofew' ? th('why.goodsFew', { p: p(s.costedPct) }) : s.estimated ? th('why.goodsEst', { p: p(s.costedPct) }) : th('why.goodsAll'));
        const miss = (d.cov && d.cov.missing) || [];
        if (miss.length) return { text: out.concat(th('why.goodsMissing', { n: miss.length, name: miss[0].name || '·' })), fix: fixBtn('nav-menu', 'recipes') };
        return { text: out };
      }
      case 'losses': {
        const L = d.losses, q = L.parts || {};
        if (L.status === 'measured') return { text: [th('why.lossMeasured', { a: cashTxt(q.declared), b: cashTxt(q.gifts), c: cashTxt(q.lost), d: cashTxt(q.counts) })] };
        if (L.status === 'declared') return { text: [th('why.lossDeclared', { a: cashTxt(L.amount) })], fix: fixBtn('nav-stock', 'count') };
        if (L.status === 'loading') return { text: [th('why.lossLoading')] };
        if (L.status === 'unavailable') return { text: [th('why.lossDown')] };
        return { text: [th('why.lossNone')], fix: fixBtn('nav-stock', 'count') };
      }
      case 'com': return s.commissions.total > 0 ? { text: [th('why.com', { a: cashTxt(s.commissions.methods), b: cashTxt(s.commissions.channels) })] } : { text: [th('why.comNone')], fix: fixBtn('charges-open', 'charges') };
      case 'pack': return s.packaging.total > 0 ? { text: [th('why.pack', { a: cashTxt(s.packaging.order), b: cashTxt(s.packaging.items) })] } : { text: [th('why.packNone')], fix: fixBtn('margin-charges', 'pack') };
      case 'contribution': out.push(th('why.contribution')); break;
      case 'labour': {
        const st = d.res && d.res.staff;
        if (!st) return { text: [th('why.labourMissing')], fix: fixBtn('nav-payroll', 'team') };
        out.push(th('why.labour', { n: d.days.length, a: cashTxt(st.base), b: cashTxt(st.variable), c: cashTxt(st.social) }));
        if (!st.socialSet) return { text: out.concat(th('why.labourNoSocial')), fix: fixBtn('charges-open', 'charges') };
        return { text: out };
      }
      case 'fixed': return r.value > 0 ? { text: [th('why.fixed', { n: d.days.length })] } : { text: [th('why.fixedNone')], fix: fixBtn('nav-expenses', 'expenses') };
      case 'net': out.push(th('why.net')); break;
      default: break;
    }
    return { text: out };
  }
  function valueTxt(r) {
    if (r.value != null) return { txt: (r.kind === 'minus' && Math.abs(r.value) >= 0.005 ? '− ' : '') + cashTxt(r.value), na: false };
    if (r.state === 'toofew') return { txt: t('tooFew'), na: true };
    if (r.state === 'loading') return { txt: t('loading'), na: true };
    if (r.state === 'unavailable') return { txt: t('unavailable'), na: true };
    if (r.state === 'missing') return { txt: t('missing'), na: true };
    return { txt: t('unmeasured'), na: true };
  }
  function waterfallHtml(d) {
    const w = d.wf;
    const top = Math.max(1, ...w.rows.map((r) => Math.abs(num(r.value))));
    return `<section class="mr-card"><div class="mr-h"><b>${esc(t('wfTitle'))}</b><span>${esc(t('wfSub'))}</span></div><div class="mr-wf">`
      + w.rows.map((r) => {
        const v = valueTxt(r);
        const open = State.open.has(r.key);
        const sub = r.state === 'estimated' ? t('estimated') : r.state === 'declared' ? t('declaredOnly') : r.state === 'partial' ? t('partialNet') : '';
        const width = r.value == null ? 0 : Math.min(100, (Math.abs(r.value) / top) * 100);
        const cls = 'mr-row' + (r.kind === 'total' ? ' is-total' : '') + (r.kind === 'start' ? ' is-start' : '') + (r.kind === 'total' && r.value != null && r.value < 0 ? ' is-neg' : '');
        const pre = r.kind === 'total' && r.key !== 'ht' ? '= ' : '';
        const w2 = why(r, d);
        return `<button type="button" class="${cls}" data-mr-row="${r.key}" aria-expanded="${open}">`
          + `<span class="l">${esc(pre + t('rows.' + r.key))}${sub ? `<small>${esc(sub)}</small>` : ''}</span>`
          + `<span class="v${v.na ? ' is-na' : ''}">${v.na ? esc(v.txt) : bdi(v.txt)}</span>`
          + `<span class="p">${r.pct == null ? '' : bdi(pctTxt(r.pct))}</span>`
          + `<span class="bar" aria-hidden="true"><i style="width:${width.toFixed(1)}%"></i></span></button>`
          + `<div class="mr-why" data-mr-why="${r.key}"${open ? '' : ' hidden'}>${w2.text.map((x) => `<p>${x}</p>`).join('')}${w2.fix || ''}</div>`;
      }).join('')
      + `</div></section>`;
  }
  function kpiHtml(d) {
    const k = d.kp;
    const tile = (label, value, sub, na) => `<div class="mr-kpi"><span>${esc(label)}</span><b${na ? ' class="is-na"' : ''}>${na ? esc(value) : bdi(value)}</b>${sub || ''}</div>`;
    const naOf = (state) => t(state === 'toofew' ? 'tooFew' : state === 'missing' ? 'missing' : state === 'loading' ? 'loading' : state === 'unavailable' ? 'unavailable' : 'unmeasured');
    const out = [];
    out.push(k.foodTheo == null ? tile(t('kpi.foodTheo'), t('tooFew'), '', true) : tile(t('kpi.foodTheo'), pctTxt(k.foodTheo), `<small>${esc(t('ofHT'))}</small>`));
    out.push(k.foodReal == null ? tile(t('kpi.foodReal'), naOf(k.foodRealState), '', true)
      : tile(t('kpi.foodReal'), pctTxt(k.foodReal), `<small>${esc(k.foodRealState === 'declared' ? t('declaredOnly') : t('ofHT'))}</small>`));
    out.push(k.prime == null ? tile(t('kpi.prime'), naOf(k.primeState), `<small>${esc(t('kpi.primeSub'))}</small>`, true)
      : tile(t('kpi.prime'), pctTxt(k.prime), `<small>${esc(k.primeBasis === 'theo' ? t('kpi.primeTheo') : t('kpi.primeSub'))}</small>`));
    out.push(k.basket == null ? tile(t('kpi.basket'), '·', '', true) : tile(t('kpi.basket'), madTxt(k.basket), `<small>${esc(ticketsTxt(k.tickets))}</small>`));
    const be = k.breakEven;
    if (!be || be.need == null) {
      const reason = !be ? 'beNoCosts' : be.reason === 'too-few' ? 'beTooFew' : be.reason === 'no-sales' ? 'beNoSales' : be.reason === 'negative' ? 'beNegative' : 'beNoCosts';
      out.push(tile(t('kpi.be'), t('kpi.' + reason), '', true));
    } else {
      out.push(tile(t('kpi.be'), pctTxt(be.progress), `<small>${th('kpi.beOf', { a: madTxt(be.sold), b: madTxt(be.need) })}</small><div class="mr-track" aria-hidden="true"><i style="width:${num(be.progress).toFixed(1)}%"></i></div>`));
    }
    return `<div class="mr-kpis">${out.join('')}</div>`;
  }
  function channelsHtml(d) {
    const g = d.groups;
    const head = `<div class="mr-h"><b>${esc(t('chTitle'))}</b></div>`;
    if (!g.length) return `<section class="mr-card">${head}<p class="mr-note">${esc(t('chNone'))}</p></section>`;
    const cell = (v, kind) => {
      if (v == null) return `<td class="is-na">${esc(t('tooFew'))}</td>`;
      return `<td>${bdi(kind === 'pct' ? pctTxt(v) : (kind === 'minus' && Math.abs(num(v)) >= 0.005 ? '− ' : '') + madTxt(v))}</td>`;
    };
    const rows = [['ht', 'salesHT', ''], ['goods', 'goods', 'minus'], ['com', 'commissions', 'minus'], ['pack', 'packaging', 'minus'], ['contribution', 'contribution', 'total'], ['pct', 'pct', 'pct']];
    return `<section class="mr-card">${head}<div class="mr-tw" tabindex="0" role="region" aria-label="${esc(t('chTitle'))}"><table class="mr-tbl"><thead><tr><th></th>`
      + g.map((x) => `<th>${esc(groupLabel(x.key))}<small>${esc(ticketsTxt(x.n))}</small></th>`).join('') + `</tr></thead><tbody>`
      + rows.map(([k, f, kind]) => `<tr${kind === 'total' ? ' class="is-total"' : ''}><td>${esc(t('chRows.' + k))}</td>${g.map((x) => (kind === 'pct' && x.pct == null && x.contribution != null ? '<td class="is-na">·</td>' : cell(x[f], kind))).join('')}</tr>`).join('')
      + `</tbody></table></div><p class="mr-note">${esc(t('chSub'))}</p></section>`;
  }
  function slicesHtml(d, kind) {
    const list = kind === 'hours' ? d.hours : d.sellers;
    const title = t(kind === 'hours' ? 'hoursTitle' : 'sellersTitle');
    const head = `<div class="mr-h"><b>${esc(title)}</b></div>`;
    if (!list.length) return `<section class="mr-card">${head}<p class="mr-note">${esc(t('none'))}</p></section>`;
    const ranked = list.filter((x) => x.pct != null);
    let best = ranked.length > 1 ? ranked.reduce((a, b) => (b.pct > a.pct ? b : a)) : null;
    let worst = ranked.length > 1 ? ranked.reduce((a, b) => (b.pct < a.pct ? b : a)) : null;
    if (best && worst && Math.abs(best.pct - worst.pct) < 0.05) best = worst = null;   /* tous égaux : personne n'est « meilleur » */
    const name = (x) => (kind === 'hours' ? t('hourLbl', { h: String(x.key).padStart(2, '0') }) : (x.key || t('unassigned')));
    const cols = t('sliceCols');
    return `<section class="mr-card">${head}<div class="mr-tw" tabindex="0" role="region" aria-label="${esc(title)}"><table class="mr-tbl"><thead><tr><th>${esc(t(kind === 'hours' ? 'hourCol' : 'sellerCol'))}</th>${cols.map((c) => `<th>${esc(c)}</th>`).join('')}</tr></thead><tbody>`
      + list.map((x) => `<tr><td>${esc(name(x))}${x === best ? `<span class="mr-tag">${esc(t('best'))}</span>` : x === worst ? `<span class="mr-tag is-low">${esc(t('worst'))}</span>` : ''}<small>${esc(ticketsTxt(x.n))}</small></td>`
        + `<td>${bdi(madTxt(x.salesHT))}</td>`
        + (x.contribution == null ? `<td class="is-na">${esc(t('tooFew'))}</td><td class="is-na">·</td>` : `<td>${bdi(madTxt(x.contribution))}</td><td>${bdi(pctTxt(x.pct))}</td>`) + `</tr>`).join('')
      + `</tbody></table></div><p class="mr-note">${esc(t('slicesSub'))}</p></section>`;
  }
  function coverHtml(d) {
    const s = d.steps;
    if (!(s.salesTTC > 0 || s.refundsTTC > 0)) return `<div class="mr-cover">${esc(t('noSales'))}</div>`;
    if (d.wf.tooFew) return `<div class="mr-cover is-few">${esc(t('coverFew', { p: pctTxt(s.costedPct || 0) }))}</div>`;
    return `<div class="mr-cover">${esc(s.estimated ? t('cover', { p: pctTxt(s.costedPct) }) : t('coverAll'))}</div>`;
  }
  /* Icon, one heading, one sentence: the empty state every page uses (UX pass,
     6 Dec 2026). Material Symbols « monitoring », assets/icons/material/. */
  const EMPTY_ICON = '<span class="mr-empty-ico" aria-hidden="true"><svg width="24" height="24" viewBox="0 -960 960 960" fill="currentColor"><path d="M120-120v-80l80-80v160h-80Zm160 0v-240l80-80v320h-80Zm160 0v-320l80 81v239h-80Zm160 0v-239l80-80v319h-80Zm160 0v-400l80-80v480h-80ZM120-327v-113l280-280 160 160 280-280v113L560-447 400-607 120-327Z"/></svg></span>';
  function emptyCard(head, body) {
    return `<section class="mr-card mr-empty">${EMPTY_ICON}<b>${esc(head)}</b>${body ? `<p>${esc(body)}</p>` : ''}</section>`;
  }
  /* La page entière, en chaîne : rendue telle quelle par le test. */
  function html(access, d) {
    if (access === 'demo') return `<div class="mr" data-mr-root>${emptyCard(t('demoH'), t('demoP'))}</div>`;
    if (!d || !d.engine) return `<div class="mr" data-mr-root>${seg()}${emptyCard(t('noEngine'), '')}</div>`;
    return `<div class="mr" data-mr-root>${seg()}${coverHtml(d)}${kpiHtml(d)}${waterfallHtml(d)}${channelsHtml(d)}<div class="mr-grid">${slicesHtml(d, 'hours')}${slicesHtml(d, 'sellers')}</div></div>`;
  }

  function render() {
    style();
    const a = model.access({ role: role(), real: real() });
    if (a === 'owner-only') { try { window.Kiwi.toast(t('ownerOnly'), { type: 'info' }); } catch (_) {} return null; }
    if (!State.range) {
      let r = '';
      try { r = window.KiwiDateRange.getDateRange(); } catch (_) { r = ''; }
      State.range = PERIODS.indexOf(r) >= 0 || r === 'personnalise' ? r : 'septJours';
    }
    const d = a === 'real' ? collect(State.range) : null;
    const page = window.Kiwi.appPage('marge', { title: t('title'), subtitle: t('sub') + (a === 'real' ? ' · ' + t('periods.' + State.range) : ''), body: html(a, d) });
    if (page && page.el) bind(page.el);
    return page;
  }
  function bind(host) {
    host.addEventListener('click', (e) => {
      const p = e.target.closest && e.target.closest('[data-mr-period]');
      if (p) {
        const r = p.getAttribute('data-mr-period');
        if (r && r !== State.range) { State.range = r; State.open.clear(); render(); }
        return;
      }
      const row = e.target.closest && e.target.closest('[data-mr-row]');
      if (row) {
        const k = row.getAttribute('data-mr-row');
        const panel = host.querySelector(`[data-mr-why="${k}"]`);
        const open = !State.open.has(k);
        if (open) State.open.add(k); else State.open.delete(k);
        row.setAttribute('aria-expanded', String(open));
        if (panel) panel.hidden = !open;
      }
    });
  }
  /* Une vente, un coût, une charge : la page ouverte suit, une fois par
   * rafale, et garde ses lignes ouvertes (appPage garde la position). */
  function soon() {
    if (!onPage()) return;
    clearTimeout(State.timer);
    State.timer = setTimeout(() => { if (onPage()) { State.be = null; render(); } }, 900);
  }
  function show() {
    State.open.clear();
    State.range = '';
    return render();
  }
  try { window.KiwiSales.subscribe(soon); } catch (_) {}
  try { window.KiwiCost.subscribe(soon); } catch (_) {}
  try { window.KiwiCharges.subscribe(soon); } catch (_) {}
  try { window.KiwiVenue.subscribe(() => { State.cv.clear(); soon(); }); } catch (_) {}
  window.addEventListener('kiwi:langchange', () => { if (onPage()) render(); });

  window.Kiwi.handlers['nav-marge'] = show;
  Object.assign(root.KiwiMarge, { show, render, html, collect });
})(typeof window !== 'undefined' ? window : globalThis);
