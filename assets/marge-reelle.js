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
    /* Les autres dépenses (KiwiCharges.result › extras) : pas encore lues, le
     * résultat attend au lieu d'afficher un chiffre trop beau. */
    const X = o.extras || null, wait = !!(X && X.state === 'loading');
    const other = X && X.state === 'ok' ? r2(X.total) : null;
    const net = contribution == null || wait ? null : r2(contribution - (staff || 0) - fixed - (other || 0));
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
      ...(X ? [{ key: 'other', kind: 'minus', value: other, state: X.state === 'ok' ? '' : X.state }] : []),
      { key: 'net', kind: 'total', value: net, state: tooFew ? 'toofew' : wait ? 'loading' : (staff == null || (X && X.state !== 'ok') ? 'partial' : '') },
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
      return { key, n: list.length, salesTTC: st ? r2(st.salesTTC) : 0, salesHT: ht, contribution: m, pct: m == null || !(ht > 0) ? null : r4((m / ht) * 100), tooFew: !!(st && st.tooFew) };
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
      title: 'Marge réelle', ownerOnly: 'Accès propriétaire uniquement',
      periodAria: 'Période',
      periods: { aujourdhui: 'Aujourd’hui', hier: 'Hier', septJours: '7 jours', trenteJours: '30 jours', moisDernier: 'Mois dernier', trimestre: 'Trimestre', annee: 'Année', personnalise: 'Période choisie' },
      demoH: 'La marge réelle se calcule sur vos vraies ventes',
      demoP: 'Cette page lit les ventes, les recettes, le stock, l’équipe et les charges de votre établissement. En démonstration, elle n’affiche aucun chiffre.',
      noEngine: 'Le calcul de la marge n’est pas disponible pour le moment. Rechargez la page.',
      reload: 'Recharger la page',
      noSales: 'Aucune vente sur la période.',
      cover: 'Coût connu sur {p} des ventes',
      coverAll: 'Coût connu sur toutes les ventes',
      coverFew: 'Trop peu chiffré : le coût n’est connu que sur {p} des ventes. Kiwi ne calcule pas de marge en dessous de 50 %, pour ne pas l’inventer.',
      tooFew: 'trop peu chiffré', noData: 'aucune donnée', unmeasured: 'non mesuré', missing: 'non renseigné', loading: 'lecture…', unavailable: 'indisponible',
      ofHT: 'du CA HT',
      wfTitle: 'De vos ventes à votre résultat', wfSub: 'Touchez une ligne pour voir comment elle se calcule',
      rows: {
        ttc: 'CA TTC', vat: 'TVA', ht: 'CA HT', goods: 'Coût matière théorique', losses: 'Pertes et écarts d’inventaire',
        com: 'Commissions plateformes et frais', pack: 'Emballages', contribution: 'Marge de contribution',
        labour: 'Main d’oeuvre', fixed: 'Charges fixes', other: 'Autres dépenses', net: 'Résultat net',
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
        goodsNone: 'Aucune donnée : aucun plat vendu n’a de coût. Saisissez le coût de vos plats pour voir votre marge.',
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
        other: 'Dépenses et retraits de caisse de la page Dépenses, hors achats de marchandise. Une charge déjà prévue et payée ne compte qu’une fois.',
        otherNone: 'Aucune autre dépense sur la période, en plus des charges fixes et du personnel.',
        otherDown: 'Les dépenses n’ont pas pu être lues : elles ne sont pas retirées.',
        net: 'Marge de contribution moins personnel, charges fixes et autres dépenses. Avant impôts et amortissements.',
      },
      fix: { recipes: 'Compléter les recettes', count: 'Compter le stock', charges: 'Régler les commissions', pack: 'Régler les emballages', team: 'Ouvrir Paie & planning', expenses: 'Ouvrir Dépenses' },
      kpi: {
        foodTheo: 'Coût matière théorique', foodReal: 'Coût matière réel', prime: 'Prime cost', primeSub: 'matière et personnel',
        primeTheo: 'sur le coût théorique', primeOver: 'les ventes ne couvrent pas encore la matière et le personnel', basket: 'Panier moyen', tickets: 'Tickets', be: 'Seuil de rentabilité',
        beOf: '{a} sur {b} ce mois-ci', beDone: 'Atteint', beDoneOf: '{a} vendus ce mois-ci, il en fallait {b}', beNoCosts: 'saisissez vos charges', beTooFew: 'trop peu chiffré', beNoSales: 'pas assez de ventes', beNegative: 'non atteignable',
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
      title: 'Real margin', ownerOnly: 'Owner access only',
      periodAria: 'Period',
      periods: { aujourdhui: 'Today', hier: 'Yesterday', septJours: '7 days', trenteJours: '30 days', moisDernier: 'Last month', trimestre: 'Quarter', annee: 'Year', personnalise: 'Chosen period' },
      demoH: 'Your real margin is computed on your real sales',
      demoP: 'This page reads your venue’s sales, recipes, stock, team and costs. In the demo, it shows no figures.',
      noEngine: 'The margin calculation is not available right now. Reload the page.',
      reload: 'Reload the page',
      noSales: 'No sales in this period.',
      cover: 'Cost known on {p} of sales',
      coverAll: 'Cost known on every sale',
      coverFew: 'Too few costs: the cost is known on only {p} of sales. Kiwi does not compute a margin below 50 %, so it never invents one.',
      tooFew: 'too few costs', noData: 'no data', unmeasured: 'not measured', missing: 'not set', loading: 'reading…', unavailable: 'unavailable',
      ofHT: 'of sales excl. VAT',
      wfTitle: 'From your sales to your result', wfSub: 'Tap a line to see how it is computed',
      rows: {
        ttc: 'Sales incl. VAT', vat: 'VAT', ht: 'Sales excl. VAT', goods: 'Theoretical food cost', losses: 'Waste and stock variance',
        com: 'Platform fees and commissions', pack: 'Packaging', contribution: 'Contribution margin',
        labour: 'Labour', fixed: 'Fixed costs', other: 'Other expenses', net: 'Net result',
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
        goodsNone: 'No data: none of the dishes sold has a cost. Enter the cost of your dishes to see your margin.',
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
        other: 'Expenses and till withdrawals from the Expenses page, without goods bought. A cost that was planned and then paid counts once.',
        otherNone: 'No other expense over the period, on top of fixed costs and staff.',
        otherDown: 'Expenses could not be read: they are not taken off.',
        net: 'Contribution margin minus staff, fixed costs and other expenses. Before tax and depreciation.',
      },
      fix: { recipes: 'Complete recipes', count: 'Count stock', charges: 'Set commissions', pack: 'Set packaging', team: 'Open Payroll & schedule', expenses: 'Open Expenses' },
      kpi: {
        foodTheo: 'Theoretical food cost', foodReal: 'Actual food cost', prime: 'Prime cost', primeSub: 'food and labour',
        primeTheo: 'on theoretical cost', primeOver: 'sales do not cover food and labour yet', basket: 'Average ticket', tickets: 'Tickets', be: 'Break-even',
        beOf: '{a} of {b} this month', beDone: 'Reached', beDoneOf: '{a} sold this month, {b} were needed', beNoCosts: 'enter your costs', beTooFew: 'too few costs', beNoSales: 'not enough sales', beNegative: 'out of reach',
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
      title: 'الهامش الحقيقي', ownerOnly: 'الوصول للمالك فقط',
      periodAria: 'الفترة',
      periods: { aujourdhui: 'اليوم', hier: 'أمس', septJours: '7 أيام', trenteJours: '30 يومًا', moisDernier: 'الشهر الماضي', trimestre: 'الربع', annee: 'السنة', personnalise: 'الفترة المختارة' },
      demoH: 'يُحسب الهامش الحقيقي على مبيعاتك الفعلية',
      demoP: 'تقرأ هذه الصفحة مبيعات مؤسستك ووصفاتها ومخزونها وفريقها ومصاريفها. في العرض التوضيحي لا تعرض أي رقم.',
      noEngine: 'حساب الهامش غير متاح حاليًا. أعد تحميل الصفحة.',
      reload: 'إعادة تحميل الصفحة',
      noSales: 'لا مبيعات في هذه الفترة.',
      cover: 'التكلفة معروفة على {p} من المبيعات',
      coverAll: 'التكلفة معروفة على كل المبيعات',
      coverFew: 'تكاليف غير كافية: التكلفة معروفة على {p} فقط من المبيعات. لا يحسب Kiwi الهامش تحت 50 % حتى لا يخترعه.',
      tooFew: 'تكاليف غير كافية', noData: 'لا توجد بيانات', unmeasured: 'غير مقيس', missing: 'غير مُدخل', loading: 'جارٍ القراءة…', unavailable: 'غير متاح',
      ofHT: 'من المبيعات دون ضريبة',
      wfTitle: 'من مبيعاتك إلى نتيجتك', wfSub: 'المس سطرًا لترى طريقة حسابه',
      rows: {
        ttc: 'المبيعات مع الضريبة', vat: 'الضريبة', ht: 'المبيعات دون ضريبة', goods: 'تكلفة المواد النظرية', losses: 'الخسائر وفوارق الجرد',
        com: 'عمولات المنصات والرسوم', pack: 'التغليف', contribution: 'هامش المساهمة',
        labour: 'اليد العاملة', fixed: 'المصاريف الثابتة', other: 'مصاريف أخرى', net: 'النتيجة الصافية',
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
        goodsNone: 'لا توجد بيانات: لا طبق مبيع له تكلفة. أدخل تكلفة أطباقك لترى هامشك.',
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
        other: 'المصاريف وسحوبات الصندوق من صفحة المصاريف، دون شراء السلعة. المصروف المتوقع الذي دُفع يُحسب مرة واحدة.',
        otherNone: 'لا مصاريف أخرى في هذه الفترة غير المصاريف الثابتة والمستخدمين.',
        otherDown: 'تعذّرت قراءة المصاريف: لم تُخصم.',
        net: 'هامش المساهمة ناقص المستخدمين والمصاريف الثابتة والمصاريف الأخرى. قبل الضرائب والاستهلاكات.',
      },
      fix: { recipes: 'إكمال الوصفات', count: 'جرد المخزون', charges: 'ضبط العمولات', pack: 'ضبط التغليف', team: 'فتح الأجور والتخطيط', expenses: 'فتح المصاريف' },
      kpi: {
        foodTheo: 'تكلفة المواد النظرية', foodReal: 'تكلفة المواد الفعلية', prime: 'التكلفة الأساسية', primeSub: 'المواد واليد العاملة',
        primeTheo: 'على التكلفة النظرية', primeOver: 'المبيعات لا تغطي بعد المواد واليد العاملة', basket: 'متوسط التذكرة', tickets: 'التذاكر', be: 'عتبة المردودية',
        beOf: '{a} من {b} هذا الشهر', beDone: 'تم بلوغها', beDoneOf: '{a} من المبيعات هذا الشهر، والمطلوب {b}', beNoCosts: 'أدخل مصاريفك', beTooFew: 'تكاليف غير كافية', beNoSales: 'مبيعات غير كافية', beNegative: 'غير قابلة للبلوغ',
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
  const th = (k, o) => esc(t(k)).replace(/\{(\w+)\}/g, (_, x) => (o && o[x] != null ? `<bdi>${esc(String(o[x]).replace(/ (MAD|%)$/, '\u00a0$1'))}</bdi>` : ''));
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
  /* La première vente du jour face aux salaires de la journée : « 1 269 % » est juste et ne dit rien. */
  const costPct = (v) => (num(v) > 100 ? '> 100 %' : pctTxt(v));
  /* Le même jour vu du résultat : « −1 042,0 % » du chiffre d'affaires ne dit rien non plus. */
  const totalPct = (v) => (num(v) < -100 ? '< −100 %' : pctTxt(v));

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
  /* La démo n'a pas de caisse : assets/sky/sample.js lui prête les tickets de son accueil. */
  let sample = null;
  if (typeof CustomEvent === 'function' && root.dispatchEvent) root.dispatchEvent(new CustomEvent('kiwi:sample', { detail: { page: 'marge', take: (f) => { sample = f; } } }));
  function money(from, to) {
    const lent = sample && sample(from, to);
    if (lent) return { list: lent, all: lent };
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
    try { State.be = window.KiwiCharges.breakEven(null, { track: false }); } catch (_) { State.be = null; }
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
    const { list, all } = money(from, to);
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
    try { res = K.result({ days, cov: null, ledger: null, sold: L.sales, pack: steps.packaging && steps.packaging.total > 0 }); } catch (_) { res = null; }
    const cv = costVariance(days);
    const losses = model.lossesFrom(cv.site, cv.state === 'ok' ? '' : cv.state);
    const wf = model.waterfall({ steps, losses, staff: res && res.staff, fixed: res && res.fixed, extras: res && res.extras });
    /* Une heure, un serveur : la même règle sur chaque tranche du registre, comptée quand on la demande
       (l'accueil n'écrit que ce qu'il reste : il n'attend pas après elles). */
    const once = (count) => { let kept = null; return () => (kept || (kept = count())); };
    /* le seuil du mois relit trois fois les tickets : seule la page qui l'affiche le demande */
    const kp = once(() => model.kpis({ steps, wf, breakEven: breakEven() }));
    const idOf = (e) => String(e.saleId || e.id || (e.cursor ? 'c' + e.cursor : ''));
    const hours = once(() => model.slices(L, (s) => (window.KiwiDayReport && window.KiwiDayReport.hourOf ? window.KiwiDayReport.hourOf(num(s.ts)) : new Date(num(s.ts)).getHours()), stepsOf).sort((x, y) => x.key - y.key));
    const sellers = once(() => {
      const who = new Map();
      list.forEach((e) => { if (e) who.set(idOf(e), String(e.server || e.seller || '').trim()); });
      return model.slices(L, (s) => who.get(String(s.id)) || '', stepsOf).sort((x, y) => (y.contribution == null ? -Infinity : y.contribution) - (x.contribution == null ? -Infinity : x.contribution) || y.salesHT - x.salesHT);
    });
    let basis = null;
    try { basis = L.basis || C.basis(); } catch (_) { basis = null; }
    let perDay = '';
    try { perDay = esc(K.perDayText(res && res.perDay)); } catch (_) { perDay = ''; }
    return { engine: true, steps, wf, get kp() { return kp(); }, losses, res, perDay, days, cov, basis, groups: model.channels(steps.byChannel), get hours() { return hours(); }, get sellers() { return sellers(); } };
  }

  /* ─────────────────────────── le dessin ─────────────────────────── */
  /* Le seul dessin que le gabarit n'a pas : la cascade, une ligne qui s'ouvre sur son
   * calcul. En-tête, période, chiffres, cartes, tableaux et états vides sont partagés. */
  const CSS = '.mr-row{display:grid;grid-template-columns:minmax(0,1fr) auto 64px 20px;gap:6px 12px;align-items:center;width:100%;min-height:57px;border:0;border-top:1px solid var(--n-100);background:transparent;padding:10px 0;font:inherit;font-size:14px;text-align:start;color:var(--ink);cursor:pointer}'
    + '.mr-row:first-child{border-top:0;padding-top:0}.mr-row:focus-visible{outline:2px solid var(--atlas);outline-offset:2px}'
    + '.mr-row .l{min-width:0}.mr-row .l small{display:block;margin-top:2px;font-size:13px;font-weight:400;color:var(--n-500)}'
    + '.mr-row .v{font-weight:500;font-variant-numeric:tabular-nums;text-align:end;white-space:nowrap}.mr-row .v.is-na{font-weight:400;color:var(--n-500)}'
    + '.mr-row .p{font-size:13px;color:var(--n-500);text-align:end;font-variant-numeric:tabular-nums;white-space:nowrap}'
    + '.mr-row svg{width:20px;height:20px;fill:var(--n-500);transition:transform .18s}.mr-row[aria-expanded="true"] svg{transform:rotate(180deg)}'
    + '.mr-row .st-bar{grid-column:1/4;margin:0}.mr-row .st-bar i{background:var(--n-300)}'
    + '.mr-row.is-total .l,.mr-row.is-total .v{font-weight:600}.mr-row.is-total .st-bar i{background:var(--atlas)}.mr-row.is-neg .st-bar i{background:var(--danger)}'
    + '.mr-why{padding:0 0 14px;max-width:92ch;font-size:13px;line-height:1.5;color:var(--n-600);display:grid;gap:8px;justify-items:start}.mr-why[hidden]{display:none}.mr-why p{margin:0}'
    + '.mr-best{margin-inline-start:8px}'
    + '@media (max-width:640px){.mr-row{grid-template-columns:minmax(0,1fr) auto 20px}.mr-row .p{grid-column:2;grid-row:2}.mr-row svg{grid-column:3;grid-row:1}.mr-row .st-bar{grid-column:1/-1}.mr-row .p:empty{display:none}}';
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
    return `<div class="kpg-toolbar" data-zone="toolbar"><div data-kpg-lens role="group" aria-label="${esc(t('periodAria'))}">`
      + list.map((p) => `<button type="button" data-kpg-item data-mr-period="${p}" class="${p === State.range ? 'on' : ''}" aria-pressed="${p === State.range}">${esc(t('periods.' + p))}</button>`).join('')
      + `</div></div>`;
  }
  const groupLabel = (k) => {
    if (k.indexOf('p:') === 0) { const c = k.slice(2); try { return window.KiwiCharges.channelLabel(c); } catch (_) { return c; } }
    return t('groups.' + k);
  };
  const ticketsTxt = (n) => (n === 1 ? t('ticket1', { n: nf(1) }) : t('tickets', { n: nf(n) }));
  const fixBtn = (action, label) => `<button type="button" class="kb sm" data-action="${action}">${esc(t('fix.' + label))}</button>`;

  /* Les catégories de la page Dépenses, hors marchandise. */
  const CATS = {
    hygiene: ['Hygiène et nettoyage', 'Cleaning and hygiene', 'النظافة'], packaging: ['Emballages', 'Packaging', 'التغليف'],
    energy: ['Énergie et gaz', 'Energy and gas', 'الطاقة والغاز'], rent: ['Loyer', 'Rent', 'الكراء'], repairs: ['Réparations', 'Repairs', 'الإصلاحات'],
    transport: ['Transport et livraison', 'Transport and delivery', 'النقل والتوصيل'], staff: ['Personnel et avances', 'Staff and advances', 'المستخدمون والتسبيقات'],
    marketing: ['Publicité', 'Advertising', 'الإشهار'], social: ['Réseaux sociaux', 'Social media', 'مواقع التواصل'],
    equipment: ['Matériel', 'Equipment', 'المعدات'], taxes: ['Taxes', 'Taxes', 'الضرائب'], other: ['Divers', 'Other', 'متفرقات'],
  };
  /* Où chaque montant se règle : le lien reste là même quand rien ne manque. */
  const FIX = { goods: ['nav-menu', 'recipes'], losses: ['nav-stock', 'count'], com: ['charges-open', 'charges'], pack: ['margin-charges', 'pack'], labour: ['nav-payroll', 'team'], fixed: ['nav-expenses', 'expenses'], other: ['nav-expenses', 'expenses'] };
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
        out.push(r.state === 'toofew' && !(num(s.costedPct) >= 0.5) ? th('why.goodsNone') : r.state === 'toofew' ? th('why.goodsFew', { p: p(s.costedPct) }) : s.estimated ? th('why.goodsEst', { p: p(s.costedPct) }) : th('why.goodsAll'));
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
      case 'fixed': return r.value > 0 ? { text: [th('why.fixed', { n: d.days.length }), d.perDay].filter(Boolean) } : { text: [th('why.fixedNone')], fix: fixBtn('nav-expenses', 'expenses') };
      case 'other': {
        if (r.state) return { text: [th(r.state === 'loading' ? 'why.lossLoading' : 'why.otherDown')] };
        const name = (k) => (CATS[k] || CATS.other)[Math.max(0, ['fr', 'en', 'ar'].indexOf(lang()))];
        const list = ((d.res && d.res.extras && d.res.extras.list) || []).map((x) => esc(name(x.cat)) + ' ' + bdi(cashTxt(x.amount)));
        return { text: [list.length ? list.join(' · ') : '', th(list.length ? 'why.other' : 'why.otherNone')].filter(Boolean) };
      }
      case 'net': out.push(th('why.net')); break;
      default: break;
    }
    return { text: out };
  }
  function valueTxt(r, none) {
    if (r.value != null) return { txt: (r.kind === 'minus' && Math.abs(r.value) >= 0.005 ? '− ' : '') + cashTxt(r.value), na: false };
    if (r.state === 'toofew') return { txt: t(none ? 'noData' : 'tooFew'), na: true };
    if (r.state === 'loading') return { txt: t('loading'), na: true };
    if (r.state === 'unavailable') return { txt: t('unavailable'), na: true };
    if (r.state === 'missing') return { txt: t('missing'), na: true };
    return { txt: t('unmeasured'), na: true };
  }
  const cardHead = (title, side) => `<div class="kpg-card-head"><h2>${esc(title)}</h2>${side ? `<span>${esc(side)}</span>` : ''}</div>`;
  /* Material Symbols « expand_more ». */
  const CHEVRON = '<svg viewBox="0 -960 960 960" aria-hidden="true"><path d="M480-345 240-585l56-56 184 184 184-184 56 56-240 240Z"/></svg>';
  function waterfallHtml(d) {
    const w = d.wf;
    const top = Math.max(1, ...w.rows.map((r) => Math.abs(num(r.value))));
    return `<section class="kpg-card">${cardHead(t('wfTitle'), t('wfSub'))}<div class="mr-wf">`
      + w.rows.map((r) => {
        const v = valueTxt(r, !(num(w.costedPct) >= 0.5));
        const open = State.open.has(r.key);
        const sub = r.state === 'estimated' ? t('estimated') : r.state === 'declared' ? t('declaredOnly') : r.state === 'partial' ? t('partialNet') : '';
        const width = r.value == null ? 0 : Math.min(100, (Math.abs(r.value) / top) * 100);
        const cls = 'mr-row' + (r.kind === 'total' ? ' is-total' : '') + (r.kind === 'start' ? ' is-start' : '') + (r.kind === 'total' && r.value != null && r.value < 0 ? ' is-neg' : '');
        const pre = r.kind === 'total' && r.key !== 'ht' ? '= ' : '';
        const w2 = why(r, d);
        return `<button type="button" class="${cls}" data-mr-row="${r.key}" aria-expanded="${open}">`
          + `<span class="l">${esc(pre + t('rows.' + r.key))}${sub ? `<small>${esc(sub)}</small>` : ''}</span>`
          + `<span class="v${v.na ? ' is-na' : ''}">${v.na ? esc(v.txt) : bdi(v.txt)}</span>`
          + `<span class="p">${r.pct == null ? '' : bdi((r.kind === 'minus' ? costPct : totalPct)(r.pct))}</span>`
          + CHEVRON + `<span class="st-bar" aria-hidden="true"><i style="width:${width.toFixed(1)}%"></i></span></button>`
          + `<div class="mr-why" data-mr-why="${r.key}"${open ? '' : ' hidden'}>${w2.text.map((x) => `<p>${x}</p>`).join('')}${w2.fix || ''}</div>`;
      }).join('')
      + `</div></section>`;
  }
  function kpiHtml(d) {
    const k = d.kp;
    /* Un chiffre est un nombre : quand il manque, le point reste et la raison passe dessous. */
    const unit = (v) => { const m = /^(.*\d) (MAD|%)$/.exec(v); return m ? `<bdi dir="ltr">${esc(m[1])}<wbr><span class="u">${esc(m[2])}</span></bdi>` : bdi(v); };
    const tile = (label, value, sub, na) => { const d = (na ? `${esc(value)}${sub && value !== '·' ? ' · ' : ''}` : '') + (sub || '');
      return `<div class="kx-kpi"><div class="l">${esc(label)}</div><div class="v">${na ? '·' : unit(value)}</div>${d && d !== '·' ? `<div class="d">${d}</div>` : ''}</div>`; };
    const naOf = (state) => t(state === 'toofew' ? (num(d.wf.costedPct) >= 0.5 ? 'tooFew' : 'noData') : state === 'missing' ? 'missing' : state === 'loading' ? 'loading' : state === 'unavailable' ? 'unavailable' : 'unmeasured');
    const out = [];
    out.push(k.foodTheo == null ? tile(t('kpi.foodTheo'), t(num(d.wf.costedPct) >= 0.5 ? 'tooFew' : 'noData'), '', true) : tile(t('kpi.foodTheo'), pctTxt(k.foodTheo), esc(t('ofHT'))));
    out.push(k.foodReal == null ? tile(t('kpi.foodReal'), naOf(k.foodRealState), '', true)
      : tile(t('kpi.foodReal'), pctTxt(k.foodReal), esc(k.foodRealState === 'declared' ? t('declaredOnly') : t('ofHT'))));
    out.push(k.prime == null ? tile(t('kpi.prime'), naOf(k.primeState), esc(t('kpi.primeSub')), true)
      : tile(t('kpi.prime'), costPct(k.prime), esc(t(k.prime > 100 ? 'kpi.primeOver' : k.primeBasis === 'theo' ? 'kpi.primeTheo' : 'kpi.primeSub'))));
    out.push(k.basket == null ? tile(t('kpi.basket'), '·', '', true) : tile(t('kpi.basket'), madTxt(k.basket), esc(ticketsTxt(k.tickets))));
    const be = k.breakEven;
    if (!be || be.need == null) {
      const reason = !be ? 'beNoCosts' : be.reason === 'too-few' ? 'beTooFew' : be.reason === 'no-sales' ? 'beNoSales' : be.reason === 'negative' ? 'beNegative' : 'beNoCosts';
      out.push(tile(t('kpi.be'), t('kpi.' + reason), '', true));
    } else {
      out.push(tile(t('kpi.be'), be.progress >= 100 ? t('kpi.beDone') : pctTxt(be.progress), `${th(be.progress >= 100 ? 'kpi.beDoneOf' : 'kpi.beOf', { a: madTxt(be.sold), b: madTxt(be.need) })}<span class="st-bar" aria-hidden="true"><i style="width:${num(be.progress).toFixed(1)}%"></i></span>`));
    }
    return `<div class="kx-kpi-strip" data-zone="figures">${out.join('')}</div>`;
  }
  /* Une ligne par canal : ses montants dans l'ordre de la cascade, sa contribution en fort. */
  function channelsHtml(d) {
    const g = d.groups;
    if (!g.length) return `<section class="kpg-card">${cardHead(t('chTitle'))}<p class="st-hint">${esc(t('chNone'))}</p></section>`;
    const rows = [['ht', 'salesHT', ''], ['goods', 'goods', 'minus'], ['com', 'commissions', 'minus'], ['pack', 'packaging', 'minus'], ['contribution', 'contribution', 'total'], ['pct', 'pct', 'pct']];
    const cell = (x, [k, f, kind]) => {
      const v = x[f], open = `<td class="n${kind === 'total' ? ' k' : ''}${v == null ? ' s' : ''}" data-l="${esc(t('chRows.' + (kind === 'pct' ? 'contribution' : k)))}">`;
      if (v == null) return `${open}${esc(kind === 'pct' && x.contribution != null ? '·' : t(num(d.wf.costedPct) >= 0.5 ? 'tooFew' : 'noData'))}</td>`;
      return `${open}${bdi(kind === 'pct' ? pctTxt(v) : (kind === 'minus' && Math.abs(num(v)) >= 0.005 ? '− ' : '') + madTxt(v))}</td>`;
    };
    return `<section class="kpg-card">${cardHead(t('chTitle'))}<div class="st-clip" tabindex="0" role="region" aria-label="${esc(t('chTitle'))}"><table class="st-table kpg-rows"><thead><tr><th><span class="kpg-sr">${esc(t('chTitle'))}</span></th>`
      + rows.map(([k]) => `<th class="n">${esc(t('chRows.' + k))}</th>`).join('') + `</tr></thead><tbody>`
      + g.map((x) => `<tr><td>${esc(groupLabel(x.key))}<small>${esc(ticketsTxt(x.n))}</small></td>${rows.map((r) => cell(x, r)).join('')}</tr>`).join('')
      + `</tbody></table></div><p class="st-foot">${esc(t('chSub'))}</p></section>`;
  }
  function slicesHtml(d, kind) {
    const list = kind === 'hours' ? d.hours : d.sellers;
    const title = t(kind === 'hours' ? 'hoursTitle' : 'sellersTitle');
    if (!list.length) return `<section class="kpg-card">${cardHead(title)}<p class="st-hint">${esc(t('none'))}</p></section>`;
    const ranked = list.filter((x) => x.pct != null);
    let best = ranked.length > 1 ? ranked.reduce((a, b) => (b.pct > a.pct ? b : a)) : null;
    let worst = ranked.length > 1 ? ranked.reduce((a, b) => (b.pct < a.pct ? b : a)) : null;
    if (best && worst && Math.abs(best.pct - worst.pct) < 0.05) best = worst = null;   /* tous égaux : personne n'est « meilleur » */
    const name = (x) => (kind === 'hours' ? t('hourLbl', { h: String(x.key).padStart(2, '0') }) : (x.key || t('unassigned')));
    const tag = (x) => (x === best ? `<span class="kpg-badge good mr-best">${esc(t('best'))}</span>` : x === worst ? `<span class="kpg-badge neutral mr-best">${esc(t('worst'))}</span>` : '');
    const cols = t('sliceCols');
    const td = (i, v, na) => `<td class="n${i === 1 ? ' k' : ''}${na ? ' s' : ''}" data-l="${esc(cols[i === 2 ? 1 : i])}">${na ? esc(v) : bdi(v)}</td>`;
    return `<section class="kpg-card">${cardHead(title)}<table class="st-table kpg-rows"><thead><tr><th>${esc(t(kind === 'hours' ? 'hourCol' : 'sellerCol'))}</th>${cols.map((c) => `<th class="n">${esc(c)}</th>`).join('')}</tr></thead><tbody>`
      + list.map((x) => `<tr><td>${esc(name(x))}${tag(x)}<small>${esc(ticketsTxt(x.n))}</small></td>${td(0, madTxt(x.salesHT))}`
        + (x.contribution == null ? td(1, t(num(d.wf.costedPct) >= 0.5 ? 'tooFew' : 'noData'), true) + td(2, '·', true) : td(1, madTxt(x.contribution)) + td(2, pctTxt(x.pct))) + `</tr>`).join('')
      + `</tbody></table><p class="st-foot">${esc(t('slicesSub'))}</p></section>`;
  }
  /* Ce que la page couvre : un fait de la ligne de contexte quand tout va bien, un avis quand un chiffre manque. */
  function coverHtml(d) {
    const s = d.steps;
    if (!(s.salesTTC > 0 || s.refundsTTC > 0)) return `<div class="kpg-notice" data-zone="notice"><div><p>${esc(t('noSales'))}</p></div></div>`;
    if (d.wf.tooFew) return `<div class="kpg-notice warn" data-zone="notice"><div><p>${esc(num(s.costedPct) >= 0.5 ? t('coverFew', { p: pctTxt(s.costedPct) }) : t('why.goodsNone'))}</p></div></div>`;
    return '';
  }
  function facts(d) {
    let shop = '';
    try { shop = String((window.KiwiVenue.getCurrentVenueData() || {}).name || ''); } catch (_) { shop = ''; }
    const s = d && d.engine && !d.wf.tooFew && d.steps.salesTTC > 0 ? d.steps : null;
    return [shop, d ? t('periods.' + State.range) : '', s ? (s.estimated ? t('cover', { p: pctTxt(s.costedPct) }) : t('coverAll')) : ''].filter(Boolean).join(' · ');
  }
  /* The shared empty state (.kx-empty, assets/genpage.css): icon, one heading,
     one sentence (UX pass, 6 Dec 2026). Material Symbols « monitoring ». */
  const EMPTY_ICON = '<div class="ico" aria-hidden="true"><svg viewBox="0 -960 960 960" fill="currentColor"><path d="M120-120v-80l80-80v160h-80Zm160 0v-240l80-80v320h-80Zm160 0v-320l80 81v239h-80Zm160 0v-239l80-80v319h-80Zm160 0v-400l80-80v480h-80ZM120-327v-113l280-280 160 160 280-280v113L560-447 400-607 120-327Z"/></svg></div>';
  function emptyCard(head, body, action) {
    return `<div data-zone="content"><section class="kx-empty">${EMPTY_ICON}<h3>${esc(head)}</h3>${body ? `<p>${esc(body)}</p>` : ''}${action || ''}</section></div>`;
  }
  /* La page entière, en chaîne : rendue telle quelle par le test. */
  function html(access, d) {
    if (access === 'demo') return `<div data-mr-root>${emptyCard(t('demoH'), t('demoP'), `<button type="button" class="kb" data-action="nav-expenses">${esc(t('fix.expenses'))}</button>`)}</div>`;
    if (!d || !d.engine) return `<div data-mr-root>${seg()}${emptyCard(t('noEngine'), '', `<button type="button" class="kb" data-mr-reload>${esc(t('reload'))}</button>`)}</div>`;
    return `<div data-mr-root>${seg()}${coverHtml(d)}${kpiHtml(d)}<div data-zone="content">${waterfallHtml(d)}${channelsHtml(d)}<div class="st-pair">${slicesHtml(d, 'hours')}${slicesHtml(d, 'sellers')}</div></div></div>`;
  }

  function render() {
    style(); State.read = null;
    const a = model.access({ role: role(), real: real() || !!sample });
    if (a === 'owner-only') { try { window.Kiwi.toast(t('ownerOnly'), { type: 'info' }); } catch (_) {} return null; }
    if (!State.range) {
      let r = '';
      try { r = window.KiwiDateRange.getDateRange(); } catch (_) { r = ''; }
      State.range = PERIODS.indexOf(r) >= 0 || r === 'personnalise' ? r : 'septJours';
    }
    const d = State.read = a === 'real' ? collect(State.range) : null;
    const page = window.Kiwi.appPage('marge', { title: t('title'), subtitle: facts(d), body: html(a, d) });
    if (page && page.el) bind(page.el);
    return page;
  }
  function bind(host) {
    host.addEventListener('click', (e) => {
      if (e.target.closest && e.target.closest('[data-mr-reload]')) { window.location.reload(); return; }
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
  function soon(what) {
    if (!onPage()) return;
    clearTimeout(State.timer);
    State.timer = setTimeout(() => { if (onPage()) { State.be = null; render(); } }, what === 'extras' ? 30 : 900);   /* les autres dépenses viennent d'arriver : le résultat les attendait */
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
  Object.assign(root.KiwiMarge, { show, render, html, collect, read: () => (State.read ? { d: State.read, range: State.range } : null) });
})(typeof window !== 'undefined' ? window : globalThis);
