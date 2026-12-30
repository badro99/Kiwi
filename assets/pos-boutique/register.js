/* Owner: the boutique till's register day, from the money in the drawer to
 * the Z: what each sale put in the drawer, the day totals and the sales
 * report, the Z journal and its queue, the provisional report, the opening
 * screen (fond de caisse), the closing count (clôture) and the screen after
 * it. Split out of assets/pos-boutique.js (2026-12-09), line for line; the
 * Maison till has the same split in pos-maison/register.js.
 *
 * Interface: bqRegister(ctx) returns the functions the rest of the till calls
 * (listed at the bottom). `ctx` is the till's context, built once by
 * pos-boutique.js: one live getter per name this code reads from the till
 * (and a setter for the seven register variables it writes: bqShift,
 * bqCardZ, bqCloVeil, bqCloExpected, bqClosedReport, bqClosedPair,
 * bqOutstandingCents). Every read goes through `ctx.`, so the dependency list
 * is the getter list in pos-boutique.js and nothing else. This module imports
 * nothing: it stays out of the till's import cycle. */

export function bqRegister(ctx) {

  /* Ce que chaque vente a réellement mis dans le tiroir. Les parts de règlement
     sont figées sur la vente à l'encaissement (sale.parts) ; une vente d'avant
     cette version n'en porte pas, et on retombe sur `methods` — exact pour un
     règlement simple, et pour un mixte le total est posé sur le premier moyen
     monétaire (approximation limitée au jour de la transition). Un avoir n'est
     jamais de l'argent qui rentre : il consomme une dette déjà comptée. */
  function bqMoneyParts(s) {
    if (Array.isArray(s.parts) && s.parts.length) {
      return s.parts.filter((p) => p && p.m !== 'avoir' && p.m !== 'compte' && +p.amount > 0)
        .map((p) => ({ m: p.m, amount: +p.amount }));
    }
    const names = String(s.methods || '').split(' + ').filter((m) => m && m !== 'avoir');
    /* Vente importée sans détail : seul ce que le serveur a reçu est de l'argent. */
    const amount = s.remote && Number.isFinite(s.received) ? s.received : +s.total;
    return names.length && amount > 0 && !(s.remote && names[0] === 'livraison') ? [{ m: names[0], amount }] : [];
  }
  const BQ_SRV_METHOD = { 'espèces': 'cash', 'carte': 'card', 'virement': 'transfer', 'chèque': 'cheque', 'avoir': 'credit', 'livraison': 'delivery', 'compte': 'compte' };
  function bqPaymentParts(parts) {
    const by = new Map();   // le serveur refuse plus de huit lignes (_retail-tenders.js) : les parts d'un même mode s'additionnent
    (parts || []).filter((part) => part && +part.amount > 0).forEach((part) => { const m = BQ_SRV_METHOD[part.m] || 'wallet'; by.set(m, (by.get(m) || 0) + Math.round((+part.amount || 0) * 100)); });
    return Array.from(by, ([method, amountCents]) => ({ method, amountCents })).filter((part) => part.amountCents > 0);
  }
  function bqPaymentMethod(parts) {
    const methods = bqPaymentParts(parts);
    if (methods.length === 1) return methods[0].method;
    if (methods.some((part) => part.method !== 'credit' && part.method !== 'delivery' && part.method !== 'compte')) return 'split';
    return methods.some((part) => part.method === 'delivery') ? 'delivery' : 'credit';
  }

  /* `only` : ce que CETTE caisse montre et imprime, donc ses ventes à elle. Sans lui, le rapport classé au
     tableau de bord, qui reste celui du magasin entier (z-split.js › zOther). */
  function bqDayTotals(only, day) {   // day : toutes les ventes du jour (z-split.js › zWholeDay), sinon celles du service
    const t = { moneyIn: 0, cash: 0, cashHere: 0, card: 0, cardHere: 0, transfer: 0, cheque: 0, delivery: 0, other: 0, txns: 0, paidTxns: 0, items: 0, itemsReturned: 0, discounts: 0, discountsN: 0, promoOff: 0, avoirUsed: 0, avoirUsedN: 0, avoirIssued: 0, avoirIssuedN: 0, giftSold: 0, giftSoldN: 0, acompteReceived: 0, outstanding: 0 };
    const inDay = day ? ctx.isToday : ctx.inService;
    ctx.zSalesFor(day || (only ? ctx.salesToday() : ctx.shopToday()), only).forEach((s) => {
      let took = 0; const away = ctx.zAway(s, only);   /* livraison vue du Z magasin : l'argent du comptoir seul */
      /* L'avoir consommé, compté À PART du reste. bqMoneyParts l'écarte — à
         raison, ce n'est pas de l'argent qui rentre — mais l'écarter du total
         ne dispense pas de le dire : la marchandise, elle, est bien sortie du
         magasin. Sans cette ligne, un Z pouvait laisser partir 1 200 MAD de
         stock contre un avoir sans qu'aucun chiffre de la clôture ne bouge. */
      let onAvoir = 0;
      if (Array.isArray(s.parts)) s.parts.forEach((p) => { if (p && p.m === 'avoir') onAvoir += +p.amount || 0; });
      if (onAvoir > 0 && !away) { t.avoirUsed += onAvoir; t.avoirUsedN++; }
      ctx.zSplitParts(s, bqMoneyParts(s), only).forEach((p) => {
        if (p.m !== 'livraison') took += p.amount;
        if (p.m === 'espèces') { t.cash += p.amount; if (ctx.inService(s.at) && !ctx.zElsewhere(s, ctx.bqShift)) t.cashHere += p.amount; }   /* celles de CE tiroir */
        else if (p.m === 'carte') { t.card += p.amount; if (!ctx.zOther(s)) t.cardHere += p.amount; }
        else if (p.m === 'virement') t.transfer += p.amount;
        else if (p.m === 'chèque') t.cheque += p.amount;
        else if (p.m === 'livraison') t.delivery += p.amount;
        else t.other += p.amount;
      });
      if (took > 0) { t.moneyIn += took; t.paidTxns++; }
      if (s.kind === 'carte-cadeau') { t.giftSold += took; t.giftSoldN++; }
      if (s.kind === 'acompte' || s.kind === 'acompte-reglement') t.acompteReceived += took; if (away) return;   /* le ticket, ses articles et sa remise partent sur le Z livraisons */
      /* DEUX compteurs, parce qu'il y a deux questions. `paidTxns` ne retient
         que les tickets qui ont fait entrer de l'argent — c'est le diviseur du
         ticket moyen. `txns` compte TOUS les tickets du jour, y compris celui
         réglé entièrement par avoir ou parti en livraison : sans lui, la
         clôture affichait « Transactions 6 · Articles vendus 6 » alors que les
         articles, eux, étaient comptés sur sept tickets. Deux lignes voisines
         qui ne parlaient pas de la même journée. */
      t.txns++;
      (s.lines || []).forEach((ln) => { t.items += +ln.qty || 0; t.itemsReturned += ctx.lineReturnedQty(ln); });
      const d = +s.discount || 0;
      if (d > 0) { t.discounts += d; t.discountsN++; }
      /* Compté À PART des réductions. Une gérante qui voit « 4 200 MAD de
         réductions accordées » sans savoir que 3 900 viennent de la promotion
         qu'elle a elle-même lancée croit que son équipe brade le magasin. */
      t.promoOff += +s.promoOff || 0;
    });
    /* Les deux sens de l'avoir sur la même journée : ce qui a été ÉMIS (une
       dette que le magasin vient de contracter) et ce qui a été CONSOMMÉ (une
       dette qu'il vient d'éteindre en marchandise). Les additionner serait un
       contresens ; les taire l'était aussi. Une carte cadeau n'est pas un avoir
       émis : elle a sa ligne, et son argent est dans le total. */
    if (only !== 'delivery') ctx.AVOIRS.forEach((a) => {
      if (only && ctx.RETURN_LOG.some((r) => r && a && r.reference === a.code && ctx.zElseReturn(r))) return;   // émis à une autre caisse
      if (!a || !a.at || !inDay(a.at) || a.status === 'cancelled' || /^CC-/.test(a.code)) return;   // un avoir annulé n'est plus une dette émise
      const v = +a.amount || 0;
      if (v > 0) { t.avoirIssued += v; t.avoirIssuedN++; }
    });
    /* Ce qui est revenu AUJOURD'HUI, échanges compris, même vendu un autre jour :
       le registre des retours le sait, les lignes des ventes du jour non. Un
       avoir annulé a rendu sa pièce à la vente (avoir-undo.js) : il ne compte
       plus. La démo n'écrit pas ce registre, ses lignes répondent. */
    ctx.mkRefund.refundTotals(t, only === 'delivery' ? [] : ctx.mkRefund.refundRows(ctx.RETURN_LOG, ctx.merchantSlug()).filter((r) => !only || r.here), inDay, ctx.inService);   /* l'argent rendu au comptoir (market-refund.js) */
    const undone = new Set(ctx.AVOIRS.filter((a) => a && a.status === 'cancelled').map((a) => a.code));
    const sent = (r) => ctx.SALES.some((s) => s && s.id === r.saleRef && ctx.zAway(s, 'store'));
    const back = ctx.RETURN_LOG.filter((r) => r && inDay(r.ts) && !(only && ctx.zElseReturn(r)) && !(r.reference && undone.has(r.reference)) && (!only || sent(r) === (only === 'delivery')))
      .reduce((n, r) => n + (r.items || []).reduce((q, i) => q + (+i.qty || 1), 0), 0);
    t.itemsReturned = Math.max(t.itemsReturned, back);
    t.outstanding = only === 'delivery' ? 0 : ctx.bqOutstandingCents / 100;
    ['moneyIn', 'cash', 'cashHere', 'card', 'cardHere', 'transfer', 'cheque', 'delivery', 'other', 'discounts', 'promoOff', 'avoirUsed', 'avoirIssued', 'giftSold', 'acompteReceived'].forEach((k) => { t[k] = Math.round(t[k] * 100) / 100; });
    return t;
  }

  /* Le journal du jour, traduit vers la forme que KiwiDayReport.build attend.
     Une entrée PAR PART monétaire — la même écriture que la caisse restaurant,
     où chaque part d'un règlement partagé passe par recordSale : c'est ce qui
     rend le tiroir exact quand un ticket est réglé moitié carte moitié espèces.
     Le panier ne voyage qu'avec la première part, sinon le classement par
     rayon compterait chaque article deux fois. */
  function bqReportSales(only, day) {
    const out = [];
    const saleLabel = (s) => ctx.zIsCollection(s) ? 'Livraison reçue'
      : ({ echange: 'Différence échange', acompte: 'Acompte', 'acompte-reglement': 'Règlement acompte', 'carte-cadeau': 'Carte cadeau ' + s.id }[s.kind] || 'Vente');
    const weighed = (ln) => { const w = ctx.wireLine(ln, ctx.P, +ln.qty); return { qty: w.qty, ...(w.unit === 'piece' ? {} : { unit: w.unit }) }; };
    ctx.zSalesFor(day || (only ? ctx.salesToday() : ctx.shopToday()), only).forEach((s) => {
      const at = (s.at instanceof Date ? s.at : new Date(s.at)).getTime(), away = ctx.zAway(s, only);
      const lines = (away ? [] : s.lines || []).filter((ln) => (+ln.qty || 0) > 0).map((ln) => ({
        name: ctx.wireLine(ln, ctx.P).name || ((ctx.P[ln.pid] && ctx.P[ln.pid].name) || ln.name || 'Article') + (ctx.saySize(ln.size) ? ' ' + ctx.saySize(ln.size) : ''),
        ...weighed(ln), /* en kilos pour une pesée ; brut, comme les lignes du serveur : les pièces rendues sortent à part (itemsReturned) */
        total: Math.round((+ln.unit || 0) * (+ln.qty) * 100) / 100,
        cat: ctx.rayonOf(ln.pid) || (ln.odd && ln.odd.rayon) || '',
      }));
      const taken = ctx.zSplitParts(s, bqMoneyParts(s), only);
      if (s.syncId && (taken.length || lines.length)) { /* un ticket réglé sans argent (avoir) reste un ticket, comme au serveur */
        out.push({ id: s.syncId, ts: at,
          amount: taken.reduce((sum, part) => sum + part.amount, 0),
          method: bqPaymentMethod(ctx.zSentParts(s, only)),
          parts: bqPaymentParts(taken),
          label: saleLabel(s),
          ref: s.id, cashier: s.by || '', lines: lines.length ? lines : null });
        return;
      }
      let first = true;
      taken.forEach((p, i) => {
        out.push({
          id: s.id + (i ? '#' + i : ''),
          ts: at,
          amount: p.amount,
          method: BQ_SRV_METHOD[p.m] || 'wallet',
          label: saleLabel(s),
          ref: s.id,
          cashier: s.by || '',
          lines: first && lines.length ? lines : null,
        });
        first = false;
      });
    });
    return only === 'delivery' ? out : out.concat(ctx.mkRefund.refundReportRows(ctx.mkRefund.refundRows(ctx.RETURN_LOG, ctx.merchantSlug()).filter((r) => !only || r.here), day ? ctx.isToday : ctx.inService));
  }

  function bqReportSession(counted, only, day) {
    const t = bqDayTotals(only, day);
    return {
      openedAt: ctx.zServiceStart(ctx.bqShift, ctx.salesToday(), ctx.isToday, ctx.tillNow()),   /* le service du jour, pas un poste resté ouvert depuis des jours */
      sessionId: ctx.bqSessionId(),   /* sans lui, un deuxième service du jour REMPLAÇAIT le Z déjà clôturé au lieu de s'y ajouter (day-report.js › joinDay) */
      openedBy: ctx.bqShift ? ctx.bqShift.openedBy : '',
      closedBy: (ctx.STAFF.caissiere && ctx.STAFF.caissiere.name) || '',
      openingFloat: only !== 'delivery' && ctx.bqShift ? ctx.bqShift.float : 0,
      cashMovements: ctx.zDrawerMoves(ctx.salesToday(), only).concat(only === 'delivery' ? [] : ctx.mzReportMoves(ctx.bqShift)), handovers: [],
      discounts: t.discounts, discountsCount: t.discountsN, cancels: 0, itemsReturned: t.itemsReturned,
      /* L'avoir voyage jusqu'au rapport, sinon il ne sort que sur l'écran de
         clôture et disparaît du Z imprimé — le seul document qui reste. */
      avoirs: { issued: t.avoirIssued, issuedCount: t.avoirIssuedN, used: t.avoirUsed, usedCount: t.avoirUsedN, gifts: t.giftSold, giftsCount: t.giftSoldN },
      acomptes: { received: t.acompteReceived, outstanding: t.outstanding },
      countedCash: only === 'delivery' ? null : counted, otherTillCash: only === 'delivery' ? 0 : t.cash - t.cashHere, terminalCardTotal: only === 'delivery' ? null : ctx.bqCardZ, otherTillCard: only ? 0 : t.card - t.cardHere,
    };
  }
  /* La journée commerciale d'un service est celle de son OUVERTURE (même règle
     que la caisse restaurant) : une boutique de souk ouverte jusqu'après minuit
     clôture UNE journée, pas deux. */
  function bqBuildReport(counted, closedAt, only) {
    const DR = window.KiwiDayReport;
    if (!DR) return null;
    const day = only ? null : ctx.zWholeDay(ctx.SALES, ctx.isToday, ctx.inService, () => DR.load(DR.businessDay(ctx.tillNow()), DR.storeSlug()), ctx.bqShift, ctx.bqSessionId());
    const sess = bqReportSession(counted, only, day);
    if (closedAt) sess.closedAt = closedAt;
    const pv = ctx.pvPaired() || {};
    /* La journée commerciale EN COURS, comme closeRegister() côté restaurant :
       les ventes du rapport sont celles d'aujourd'hui (salesToday). Un poste
       ouvert la veille et jamais clôturé classait les ventes du jour sous la
       date d'ouverture, où le calcul n'en retenait aucune : la veille était
       réécrite à 0 et le jour qui vendait n'avait pas de rapport (Santos Store,
       ouvert le 17 octobre, 318 ventes en 30 jours pour 2 rapports). */
    return DR.build({
      day: DR.businessDay(ctx.tillNow()),
      sales: bqReportSales(only, day),
      session: sess,
      store: { slug: DR.storeSlug(), name: pv.name || '', location: pv.location || '', type: pv.type || 'boutique' },
      source: 'caisse',
    });
  }
  /* L'instantané provisoire (closed:false) tient le tableau de bord à jour
     pendant le service, sans compter comme une clôture — même contrat que
     saveProvisional() côté restaurant. */
  let bqLastProv = 0;
  /* Le rapprochement des ventes avec le serveur (z-reconciliation.js), que la
     caisse restaurant fait depuis longtemps et que la boutique ne faisait pas :
     Santos Store a encaissé 211 ventes en deux semaines sans qu'aucune ne soit
     jamais comparée au registre. Chaque vente envoyée est décrite comme le
     serveur la range : l'identifiant que postSale() lui donne, l'argent
     réellement reçu (ni l'avoir, ni la livraison encore à encaisser) et le
     moyen de paiement. Une vente réglée sans argent (avoir, livraison en
     compte) n'apporte rien à comparer et reste dehors ; une vente annulée
     part comme marque, pour retirer son identifiant d'un envoi précédent. */
  /* /api/sale garde 40 lignes. Les tickets plus longs perdaient le reste en
     silence : la recette restait entière, mais les lignes ne faisaient plus le
     ticket et les articles du bout n'existaient nulle part. Au-delà de 39, le
     reste part en une seule ligne « N autres articles », au centime près. Elle
     ne porte aucun identifiant d'article : rien n'est rendu au mauvais stock. */
  function bqFoldBasket(lines) {
    if (!Array.isArray(lines) || lines.length <= 40) return lines;
    const rest = lines.slice(39);
    return lines.slice(0, 39).concat([{
      name: rest.length + ' autres articles',
      qty: rest.reduce((n, l) => n + Math.max(0, Number(l && l.qty) || 0), 0),
      total: Math.round(rest.reduce((s, l) => s + Math.round((Number(l && l.total) || 0) * 100), 0)) / 100,
      cat: '', unit: 'piece', kind: 'product',
    }]);
  }
  /* LE PANIER AU CENTIME, ET À LA VALEUR DU TICKET. Deux écarts entre ce que
     la caisse encaissait et ce que ses lignes disaient au serveur. Un : chaque
     ligne était arrondie au dirham (Math.round), donc un caftan à 249,90 partait
     à 250, et le classement des articles comme le rapport par rayon portaient
     des centimes qui n'avaient jamais existé. Deux : la récompense fidélité
     baisse le TICKET, pas une ligne, et les lignes partaient à leur prix d'avant
     la récompense ; vu en production, un ticket encaissé 171,00 portait 190,00
     de lignes, et chaque article semblait avoir rapporté 10 % de plus.
     Ici, chaque ligne part au centime ; quand le ticket vaut moins que ses
     lignes, la baisse se répartit au prorata, le reste en centimes sur les plus
     grosses lignes, si bien que la somme des lignes est exactement le ticket.
     Un ticket inconnu (0, absent) ne touche à rien : mieux vaut des lignes
     pleines que des lignes à zéro. */
  function bqLineTotals(amounts, ticket) {
    const c = (amounts || []).map((x) => Math.max(0, Math.round((+x || 0) * 100)));
    const sum = c.reduce((a, b) => a + b, 0);
    /* Ticket inconnu → lignes telles quelles. Ticket explicitement à 0 (une
       récompense fidélité qui offre tout) → lignes à 0 : elles partaient au
       serveur à leur prix plein sur une vente à 0. */
    if (ticket == null || ticket === '' || !Number.isFinite(+ticket)) return c.map((x) => x / 100);
    const want = Math.max(0, Math.round(+ticket * 100));
    if (want >= sum) return c.map((x) => x / 100);
    if (want === 0) return c.map(() => 0);
    const out = c.map((x) => Math.floor(x * want / sum));
    let rest = want - out.reduce((a, b) => a + b, 0);
    const order = c.map((_, i) => i).sort((a, b) => c[b] - c[a] || a - b);
    for (let k = 0; rest > 0; k = (k + 1) % order.length) { out[order[k]]++; rest--; }
    return out.map((x) => x / 100);
  }
  function bqZJournal(slug) {
    const Live = window.KiwiLive;
    if (!Live || !Live.saleIdFor) return null;
    const out = [];
    ctx.SALES.forEach((s) => {
      if (!s || !s.syncId || !ctx.isToday(s.at)) return;
      const id = s.serverId ? String(s.serverId) : Live.saleIdFor({ id: s.syncId }, slug);
      if (s.voided) { out.push({ id, origin: true, voided: true }); return; }
      const parts = Array.isArray(s.parts) ? s.parts : [];
      /* La part du dépôt-vente (Maison) n'est pas la recette du commerce :
         postSale() la retire, la comparaison aussi. */
      const received = parts.reduce((sum, p) => sum
        + (p && p.m !== 'avoir' && p.m !== 'livraison' && p.m !== 'compte' && (+p.amount || 0) > 0 ? +p.amount : 0), 0);
      const cents = Math.round(Math.max(0, received - (+s.consigned || 0)) * 100);
      if (!(cents > 0)) return;
      out.push({ id, origin: true, time: new Date(s.at), amount: cents / 100, method: bqPaymentMethod(parts), kind: 'vente' });
    });
    return out;
  }
  /* Un échec ne bloque jamais la caisse : la vente est déjà au journal et dans
     la file de Live Link. Le rapprochement ne fait que dire si elle est arrivée. */
  function bqZQueue(closed) {
    try {
      const Z = window.KiwiZReconciliation, DR = window.KiwiDayReport;
      if (ctx.IS_DEMO || !Z || !DR || !DR.isReal || !DR.isReal()) return Promise.resolve({ ok: false, reason: 'not-real' });
      const slug = DR.storeSlug();
      const journal = ctx.mkRefund.withRefunds(bqZJournal(slug), ctx.RETURN_LOG, slug, ctx.isToday);
      if (!slug || !journal) return Promise.resolve({ ok: false, reason: 'unavailable' });
      const day = DR.businessDay(ctx.tillNow());
      /* Mêmes bornes que celles du module : une vente comptée ici et écartée
         là ressortirait en « vente sans envoi », une fausse alerte. */
      const bounds = DR.dayBounds(day, slug);
      const sent = journal.filter((e) => !e.voided && +e.time >= bounds.from && +e.time < bounds.to);
      const CS = window.KiwiCashSessions;
      const report = {
        store: { slug }, day, cutoff: DR.cutoff(slug),
        terminalId: (CS && CS.terminalId && CS.terminalId()) || 'boutique',
        txns: sent.filter((e) => e.amount >= 0).length, net: sent.reduce((sum, e) => sum + Math.round(e.amount * 100), 0) / 100,
      };
      return Promise.resolve(closed ? Z.queueClose(report, journal) : Z.queueSnapshot(report, journal))
        .catch(() => ({ ok: false, reason: 'queue-failed' }));
    } catch (_) { return Promise.resolve({ ok: false, reason: 'queue-failed' }); }
  }
  /* Une autre caisse a clôturé avant l'ouverture de celle-ci : ce service part de là (z-split.js › zFloorFrom). */
  function bqShopFloor() {
    try {
      const DR = window.KiwiDayReport, at = ctx.zFloorFrom(DR.load(DR.businessDay(ctx.tillNow()), DR.storeSlug()), ctx.bqShift, ctx.bqSessionId());
      if (at && ctx.inService(at)) ctx.bqMarkClosed(at);
    } catch (_) {}
  }
  function bqSaveProvisional(force) {
    if (ctx.IS_DEMO || !window.KiwiDayReport || !ctx.bqShift) return;
    ctx.bqAnnounceOpen(); document.dispatchEvent(new CustomEvent('kiwi:till-open', { detail: { openedAt: ctx.bqShift.openedAt } }));   /* un service ouvert n'est jamais « au calme » (kiwi-env.js) */
    bqZQueue(false);
    if (!force && Date.now() - bqLastProv < 90000) return;
    bqLastProv = Date.now(); bqShopFloor();
    const write = () => {
      try {
        const r = ctx.bqShift && bqBuildReport(null, 0);
        if (!r) return;
        r.closed = false;
        window.KiwiDayReport.save(r, { reopen: false, note: 'en cours', by: ctx.bqShift.openedBy });
      } catch (_) {}
    };
    /* Le jour est classé par une AUTRE caisse : relire ses ventes d'abord, ou ce rapport les effacerait du jour. */
    const DR = window.KiwiDayReport, prev = DR.load(DR.businessDay(ctx.tillNow()), DR.storeSlug());
    if (prev && prev.sessionId && prev.sessionId !== ctx.bqSessionId()) ctx.freshSales(4000).then(write); else write();
  }

  function bqPrintReport(report, copyLabel, only) {
    if (!window.KiwiPrinter || !window.KiwiPrinter.printDayReport) {
      ctx.toast((globalThis.window?.KiwiCaisseLang || { tr: s => s }).tr('Imprimante indisponible')); return Promise.resolve({ ok: false });
    }
    const DR = window.KiwiDayReport;
    const V = DR ? DR.vocab() : { items: 'articles', item: 'article', cat: 'rayon' };
    const hm = (ms) => { if (!ms) return ''; const d = new Date(ms); return ctx.pad2(d.getHours()) + ':' + ctx.pad2(d.getMinutes()); };
    const p = String(report.day || '').split('-');
    const pv = ctx.pvPaired() || {};
    return window.KiwiPrinter.printDayReport({
      report: report,
      shop: pv.name || 'Kiwi',
      address: pv.location || '',
      dateLabel: p.length === 3 ? `${p[2]}/${p[1]}/${p[0]}` : report.day,
      copy: copyLabel || '',
      openedLabel: hm(report.openedAt),
      closedLabel: hm(report.closedAt || ctx.tillNow()),
      detailTitle: 'DÉTAIL PAR ' + String(V.cat || 'rayon').toUpperCase(),
      drawerTitle: 'TIROIR-CAISSE',
      unitWord: V.items || 'articles',
      unitWordOne: V.item || '',
      notCounted: 'non compté',
      handoverWord: 'Passation',
      reopenWord: 'Clôture n°',
      methodLabels: { cash: 'Espèces', card: 'Carte', transfer: 'Virement / Versement', cheque: 'Chèque', wallet: 'Wallet', tap: 'Kiwi Tap', qr: 'QR', delivery: 'Livraison · à recevoir' },
      fmt: (n) => ctx.fmtMAD(n).replace(/\s*MAD\s*$/, ''), ...ctx.zTicketOpts(only),   /* titre, net et tiroir du ticket : magasin ou livraisons */
    }).then((res) => {
      if (res && res.ok) ctx.toast(res.via === 'pdf' ? (globalThis.window?.KiwiCaisseLang || { tr: s => s }).tr('Rapport prêt · imprimer ou partager le PDF') : res.via === 'browser' ? (globalThis.window?.KiwiCaisseLang || { tr: s => s }).tr('Rapport ouvert dans l\'impression système') : (globalThis.window?.KiwiCaisseLang || { tr: s => s }).tr('Rapport imprimé'));
      else ctx.toast((globalThis.window?.KiwiCaisseLang || { tr: s => s }).tr('Impression impossible · le rapport reste dans le tableau de bord'));
      return res || { ok: false };
    }, () => { ctx.toast((globalThis.window?.KiwiCaisseLang || { tr: s => s }).tr('Impression impossible · le rapport reste dans le tableau de bord')); return { ok: false }; });
  }

  /* ── l'écran d'ouverture (fond de caisse) ── même dessin et mêmes classes que le clock-in restaurant ; seul le conteneur porte .bq-clockin,
     que pos-boutique.css ré-affiche par-dessus body.is-pos. Le fond retenu est mémorisé PAR ÉTABLISSEMENT (clé de la caisse restaurant). */
  function bqFloatMemKey() {
    try { const p = ctx.pvPaired(); if (p && p.merchant) return 'kiwi:openingFloat:v1:' + p.merchant; } catch (_) {}
    return 'kiwi:openingFloat:v1:boutique';
  }
  let bqFloat = 0;
  /* kiwiSkin2027:till · le fond d'ouverture compté sur le kit (§18.9, comme caisse/shift.js), seule branche 2027 du métier ; drapeau éteint, l'écran livré. */
  function bqKitSkin() { try { return document.documentElement.getAttribute('data-skin-2027') === 'till' && !!customElements.get('k-cash-count') && !!customElements.get('k-sheet'); } catch (_) { return false; } }
  function bqKitFloat(screen, onCounted) {
    if (!bqKitSkin()) return false;
    const cc = document.createElement('k-cash-count'); cc.setAttribute('mode', 'open');
    return ctx.bqKitOpenSheet(screen, cc, onCounted, bqFloatMemKey());
  }
  function bqShowOpenScreen() { if (ctx.tillOperatorView()) return;   // God Mode regarde la caisse, sans ouvrir de poste (drawer.js)
    if (document.getElementById('bq-clockin')) return;
    document.dispatchEvent(new CustomEvent('kiwi:till-opening', { detail: { slug: ctx.merchantSlug() } }));   /* ce que la dernière clôture a laissé à vérifier */
    const pv = ctx.pvPaired() || {};
    const who = ((ctx.STAFF.caissiere && ctx.STAFF.caissiere.name) || '').trim().split(/\s+/)[0] || 'Caissier';
    const role = ((r) => ({ cashier: 'Caissier', manager: 'Manager', staff: 'Équipe', owner: 'Propriétaire', admin: 'Manager' })[r] || r)((ctx.STAFF.caissiere && ctx.STAFF.caissiere.role) || 'Caissier');   // une clé serveur (cashier, manager, staff) s'affiche en clair
    const DDAYS = ['Dimanche', 'Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi'];
    const DMONTHS = ['janvier','février','mars','avril','mai','juin','juillet','août','septembre','octobre','novembre','décembre'];
    const el = document.createElement('div');
    el.className = 'clockin-screen bq-clockin';
    el.id = 'bq-clockin';
    el.setAttribute('aria-hidden', 'true');
    el.innerHTML = `
      <div class="clockin-top">
        <div class="clockin-brand" aria-label="Kiwi"><img src="assets/kiwi-newlogo-inverse.svg" alt="" draggable="false"></div>
        <div class="clockin-tagline">version commerçant</div>
      </div>
      <div class="clockin-mid">
        <div class="clockin-greet">Bonjour <em>${ctx.esc(who)}</em></div>
        <div class="clockin-role">${ctx.esc(role)} · ${ctx.esc(pv.name || 'Boutique')}</div>
        <div class="clockin-clock" id="bqci-time">--:--</div>
        <div class="clockin-date" id="bqci-date"></div>
        <div class="clockin-float">
          <span class="clockin-float-label">Fond d'ouverture</span>
          <div class="clockin-float-chips" id="bqci-chips">
            <button class="ci-float-chip" data-float="0">0 MAD</button>
            <button class="ci-float-chip" data-float="300">300 MAD</button>
            <button class="ci-float-chip" data-float="500">500 MAD</button>
            <button class="ci-float-chip" data-float="1000">1 000 MAD</button>
            <button class="ci-float-chip" data-float="custom" aria-expanded="false" aria-controls="bqci-custom">Autre</button>
          </div>
          <div class="clockin-float-custom" id="bqci-custom" hidden>
            <input id="bqci-input" class="ci-float-input" type="number"
                   inputmode="decimal" min="0" step="any" placeholder="0"
                   aria-label="Fond d'ouverture, montant libre en dirhams">
            <span class="ci-float-cur" aria-hidden="true">MAD</span>
          </div>
          <!-- Rien n'est présélectionné : le fond est ce que le caissier a COMPTÉ. Le dernier fond n'est qu'un raccourci à toucher. -->
          <button type="button" class="ci-float-last" id="bqci-last" hidden></button>
          <div class="ci-float-err" id="bqci-hint" role="status">Comptez le tiroir et indiquez le fond d'ouverture avant d'ouvrir la caisse.</div>
        </div>
      </div>
      <div class="clockin-bottom">
        <button class="clockin-btn" id="bqci-btn" disabled aria-describedby="bqci-hint">
          <i data-lucide="unlock" class="clockin-btn-ic"></i>
          <span class="clockin-btn-label">Ouvrir la caisse</span>
          <span class="clockin-btn-check" aria-hidden="true"><i data-lucide="check"></i></span>
        </button>
        <div class="clockin-foot">${ctx.esc(pv.location || '')}</div>
      </div>`;
    document.body.appendChild(el);

    const chips  = el.querySelector('#bqci-chips');
    const custom = el.querySelector('#bqci-custom');
    const input  = el.querySelector('#bqci-input');
    const mark = (chip) => el.querySelectorAll('.ci-float-chip').forEach((c) => c.classList.toggle('is-active', c === chip));
    const showCustom = (on, focus) => {
      custom.hidden = !on;
      const b = chips.querySelector('[data-float="custom"]');
      if (b) b.setAttribute('aria-expanded', on ? 'true' : 'false');
      if (on && focus) { input.focus(); input.select(); }
    };
    const remember = () => { try { localStorage.setItem(bqFloatMemKey(), String(bqFloat)); } catch (_) {} };
    /* Le bouton ne s'enfonce qu'une fois le fond indiqué : jamais de 500 présélectionné qu'un seul toucher enregistrerait tel quel. */
    let chosen = false;
    const btnOpen = el.querySelector('#bqci-btn'), hint = el.querySelector('#bqci-hint'), last = el.querySelector('#bqci-last');
    /* Les pastilles ne s'effacent que si le kit est LÀ (bqKitFloat), pas si la peau
       est seulement demandée : kit absent, elles restent le seul moyen de saisir le fond. */
    const gate = () => { const kit = bqKitSkin(); el.classList.toggle('bq-float-kit', kit); if (btnOpen) btnOpen.disabled = !chosen && !kit; if (hint) hint.hidden = chosen || kit; };

    /* Restitution du dernier fond utilisé par CE magasin. */
    let saved = NaN;
    try { saved = parseFloat(localStorage.getItem(bqFloatMemKey())); } catch (_) {}
    bqFloat = 0;
    if (Number.isFinite(saved) && saved >= 0 && last) {
      last.textContent = 'Dernier fond : ' + saved + ' MAD';
      last.dataset.value = String(saved);
      last.hidden = false;
      last.addEventListener('click', () => {
        const v = parseFloat(last.dataset.value);
        if (!Number.isFinite(v) || v < 0) return;
        bqFloat = v; chosen = true; gate();
        const preset = chips.querySelector(`[data-float="${v}"]`);
        if (preset) { mark(preset); showCustom(false); return; }
        mark(chips.querySelector('[data-float="custom"]')); input.value = String(v); showCustom(true, false);
      });
    }
    gate();

    chips.addEventListener('click', (e) => {
      const chip = e.target.closest('[data-float]');
      if (!chip) return;
      mark(chip);
      if (chip.dataset.float === 'custom') {
        showCustom(true, true);
        const v = parseFloat(input.value);
        bqFloat = Number.isFinite(v) && v > 0 ? v : 0;
        chosen = input.value !== ''; gate();
        return;
      }
      showCustom(false);
      bqFloat = parseInt(chip.dataset.float, 10) || 0;
      chosen = true; gate();
      remember();
    });
    input.addEventListener('input', () => {
      if (input.value && parseFloat(input.value) < 0) input.value = input.value.replace('-', '');
      const v = parseFloat(input.value);
      bqFloat = Number.isFinite(v) && v > 0 ? v : 0;
      chosen = input.value !== ''; gate();
      if (chosen) remember();
    });
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); input.blur(); } });

    const tick = () => {
      const n = new Date();
      const tEl = el.querySelector('#bqci-time'), dEl = el.querySelector('#bqci-date');
      if (tEl) tEl.textContent = ctx.pad2(n.getHours()) + ':' + ctx.pad2(n.getMinutes());
      if (dEl) dEl.textContent = DDAYS[n.getDay()] + ' ' + n.getDate() + ' ' + DMONTHS[n.getMonth()];
    };
    tick(); const timer = setInterval(tick, 10000);

    const doOpen = () => {
      el.querySelector('#bqci-btn').classList.add('is-confirmed'); ctx.icons();
      const openedAt = Date.now();
      ctx.bqShift = { openedAt, openedBy: (ctx.STAFF.caissiere && ctx.STAFF.caissiere.name) || '', float: bqFloat, sid: 'bq-' + openedAt, openSent: false };
      ctx.bqShiftPersist();
      /* Le fond d'ouverture est le premier chiffre du rapprochement. */
      ctx.bqAnnounceOpen(); bqSaveProvisional(true); void ctx.freshSales();   /* une caisse neuve connaît déjà la journée du magasin */
      setTimeout(() => el.classList.add('is-leaving'), 420); setTimeout(() => { clearInterval(timer); el.remove(); }, 940);
    };
    el.querySelector('#bqci-btn').addEventListener('click', () => {
      /* Sous la peau, le tiroir se compte dans la feuille du kit ; le montant compté suit le chemin livré. */
      if (!chosen && bqKitFloat(el, (v) => { bqFloat = v; chosen = true; remember(); gate(); doOpen(); })) return;
      if (!chosen) { gate(); return; }
      doOpen();
    });

    requestAnimationFrame(() => { el.classList.add('is-visible'); el.setAttribute('aria-hidden', 'false'); ctx.icons(); });
  }   /* bqCardZ : le total carte recopié du Z du TPE, null = non vérifié (card-check.js) */
  function bqUpdateEcart() {
    const v = ctx.bqCloVeil; if (!v) return;
    const line = v.querySelector('#bqclo-ecart-line'), out = v.querySelector('#bqclo-ecart'), inp = v.querySelector('#bqclo-count');
    if (!line || !out) return;
    line.classList.remove('is-ok', 'is-off');
    const raw = inp ? inp.value : '';
    if (raw === '' || raw == null) { out.textContent = bqLang().tr('À saisir'); return; }
    const ecart = (parseFloat(raw) || 0) - ctx.bqCloExpected;
    out.textContent = (ecart > 0 ? '+ ' : (ecart < 0 ? '− ' : '')) + ctx.fmtMAD(Math.abs(ecart));
    line.classList.add(Math.abs(ecart) <= 5 ? 'is-ok' : 'is-off');
  }
  const bqLang = () => globalThis.window?.KiwiCaisseLang || { tr: (x) => x };
  /* Le motif de l'écart choisi sur le kit (il part avec l'événement de clôture,
     cash_session_events.gap_reason) et le comptage qui l'a rendu. */
  let bqGapReason = null, bqKitCount = null;
  /* La clôture sur le kit : le comptage s'ouvre à la place de la fenêtre livrée
     (kit-2027.js › bqKitCloseSheet), déjà dessinée derrière lui. « Voir le détail
     de la journée » la montre avec le montant déjà tapé ; « Clôturer » lui rend
     les montants et presse SON bouton : même question hors horaires, même
     rapport, même Z. Drapeau éteint, la fenêtre livrée s'ouvre. */
  function bqKitClose(v, t, mv, cardKiwi, show) {
    if (!bqKitSkin()) return false;
    const put = (id, val) => { const el = v.querySelector(id); if (!el) return; el.value = val == null ? '' : String(val); el.dispatchEvent(new Event('input', { bubbles: true })); };
    const left = ctx.zDrawerCash(ctx.salesToday()), some = (n) => (n > 0 ? n : null);
    bqKitCount = ctx.bqKitCloseSheet({
      cardKiwi, count: { opening: ctx.bqShift ? ctx.bqShift.float : 0, cashSales: t.cashHere, cashDeliveries: some(left), cashIn: some(mv.movesIn), cashOut: some(mv.movesOut), day: true },
      onDay: (counted) => { put('#bqclo-count', counted); show(); },
      onClose: (c) => { bqGapReason = c.reason || null; put('#bqclo-count', c.counted); put('#bqclo-card', c.cardTotal); v.querySelector('#bqclo-close').click(); },
    });
    return true;
  }
  let closing = false;
  async function bqOpenCloture() {
    if (closing) return; closing = true;   /* un second appui pendant la relecture n'ouvre pas deux clôtures */
    try {
      const fresh = Promise.all([ctx.freshSales(2500), window.KiwiDayReport?.pull?.(2500)]);   /* ce que l'autre caisse a vendu (z-split.js › zFresh) et classé, jusqu'à maintenant */
      if (window.KiwiRetailBalances) {
        const open = await Promise.resolve(window.KiwiRetailBalances.list(ctx.merchantSlug())).catch(() => null);   /* un carnet muet n'empêche pas de fermer */
        if (open) ctx.bqOutstandingCents = open.reduce((sum, row) => sum + window.KiwiRetailBalances.due(row), 0);
      }
      await fresh;
    } finally { closing = false; }
    if (!ctx.bqCloVeil) {
      ctx.bqCloVeil = document.createElement('div');
      ctx.bqCloVeil.className = 'cloture-veil';
      ctx.bqCloVeil.id = 'bq-cloture';
      ctx.bqCloVeil.setAttribute('role', 'dialog');
      ctx.bqCloVeil.setAttribute('aria-modal', 'true');
      document.body.appendChild(ctx.bqCloVeil);
    }
    const v = ctx.bqCloVeil; bqShopFloor();
    const now = new Date();
    const openedAt = ctx.bqShift ? new Date(ctx.zServiceStart(ctx.bqShift, ctx.salesToday(), ctx.isToday, +now)) : now;
    const durMin = Math.max(0, Math.floor((now - openedAt) / 60000));
    const t = bqDayTotals('store'), td = bqDayTotals('delivery');   /* l'écran comme le papier : la caisse hors livraisons, puis les livraisons */
    const pv = ctx.pvPaired() || {};
    const DR = window.KiwiDayReport;
    const V = DR ? DR.vocab() : { items: 'articles', cats: 'rayons', cat: 'rayon' };
    ctx.bqCardZ = null; const cardKiwi = (() => { try { const c = bqBuildReport(null, null, 'store')?.methods?.card; return Number.isFinite(c) ? c : t.card; } catch (_) { return t.card; } })();   /* le chiffre que le rapport comparera au TPE */

    const rows = [
      ['Service ouvert à', ctx.fmtHM(openedAt), false, ''],
      ['Durée du service', (durMin < 60 ? `${durMin} mn` : `${Math.floor(durMin / 60)}h${ctx.pad2(durMin % 60)}`), false, ''],
      ctx.zStoreHead(), ['Transactions', String(t.txns), false, ''],
      ['Articles vendus', String(t.items), false, ''], ...(t.itemsReturned > 0 ? [['Articles rendus ou échangés', String(t.itemsReturned), false, '']] : []),
      ...(t.refundsN ? [[`Remboursements (${t.refundsN})`, '− ' + ctx.fmtMAD(t.refunds), true, '']] : []), ['Total encaissé', ctx.fmtMAD(t.moneyIn), true, 'total'],
      ['dont Carte', ctx.fmtMAD(t.card), true, 'sub'],
      ['dont Espèces', ctx.fmtMAD(t.cash), true, 'sub'],
    ];
    if (t.other > 0) rows.push(['dont Autres', ctx.fmtMAD(t.other), true, 'sub']);
    if (t.transfer > 0) rows.push(['dont Virement / Versement', ctx.fmtMAD(t.transfer), true, 'sub']);
    if (t.cheque > 0) rows.push(['dont Chèque', ctx.fmtMAD(t.cheque), true, 'sub']);
    if (t.giftSold > 0) rows.push(['Cartes cadeaux vendues', ctx.fmtMAD(t.giftSold), true, '']);
    if (t.acompteReceived > 0) rows.push(['Acomptes reçus', ctx.fmtMAD(t.acompteReceived), true, '']);
    if (t.outstanding > 0) rows.push(['Soldes restant à régler', ctx.fmtMAD(t.outstanding), true, '']);
    /* HORS du bloc « dont » : une livraison n'est pas encaissée, elle est à
       recevoir. Nichée en sous-ligne du total, elle se lisait comme une de ses
       composantes — alors qu'aucun dirham correspondant n'est dans le tiroir. */
    /* Les livraisons ont leur propre bloc, sous les chiffres de la caisse (zDeliveryRows). */
    if (t.txns > 0) rows.push(['Ticket moyen', ctx.fmtMAD(t.moneyIn / t.txns), true, '']); /* ÷ les transactions affichées, comme le tableau de bord */
    if (t.promoOff > 0) rows.push(['Promotions du magasin', ctx.fmtMAD(t.promoOff), true, '']);
    rows.push(['Réductions accordées', ctx.fmtMAD(t.discounts), true, '']);
    if (t.avoirIssued > 0) rows.push(['Avoirs émis', ctx.fmtMAD(t.avoirIssued), true, '']);
    /* Réglé en avoir : la contrepartie du « Total encaissé ». Ces tickets ont
       vidé des rayons sans faire sonner le tiroir — les compter nulle part
       revenait à imprimer un Z où la marchandise partie ne figure pas. */
    if (t.avoirUsed > 0) rows.push([`Réglé en avoir (${t.avoirUsedN})`, ctx.fmtMAD(t.avoirUsed), true, '']); rows.push(...ctx.zDeliveryRows(td, ctx.fmtMAD, ctx.zCollected(ctx.salesToday())));

    /* Tiroir : fond + espèces + entrées − sorties de caisse. Pas de pourboires :
       les lignes qui n'existent pas ne s'affichent pas. */
    const mv = ctx.mzMoveTotals(ctx.bqShift); ctx.bqCloExpected = Math.round(((ctx.bqShift ? ctx.bqShift.float : 0) + t.cashHere + ctx.zDrawerCash(ctx.salesToday()) + mv.movesIn - mv.movesOut) * 100) / 100;   /* + les espèces qu'un livreur a laissées au comptoir */
    const dLines = [
      ["Fond d'ouverture", ctx.fmtMAD(ctx.bqShift ? ctx.bqShift.float : 0), ''],
      ['Espèces encaissées', '+ ' + ctx.fmtMAD(t.cash + (t.refundCash || 0)), ''], ...(t.refundCash ? [['Remboursé en espèces', '− ' + ctx.fmtMAD(t.refundCash), '']] : []), ...(t.cash > t.cashHere ? [["Espèces d'avant l'ouverture (déjà dans le fond)", '− ' + ctx.fmtMAD(t.cash - t.cashHere), '']] : []), ...ctx.zDrawerRows(ctx.salesToday(), ctx.fmtMAD),
      ['Attendu en caisse', ctx.fmtMAD(ctx.bqCloExpected), 'is-total'],
    ]; if (mv.movesIn > 0) dLines.splice(dLines.length - 1, 0, ['Entrées de caisse', '+ ' + ctx.fmtMAD(mv.movesIn), '']); if (mv.movesOut > 0) dLines.splice(dLines.length - 1, 0, ['Sorties de caisse', '− ' + ctx.fmtMAD(mv.movesOut), '']);
    const dayCash = Math.round((ctx.bqCloExpected - (ctx.bqShift ? ctx.bqShift.float : 0)) * 100) / 100; dLines.splice(dLines.length - 1, 0, ['Espèces du jour', (dayCash < 0 ? '− ' : '') + ctx.fmtMAD(Math.abs(dayCash)), '']);   /* sans le fond : ventes − frais + entrées (comme le Z) */

    const nCats = (() => {
      const seen = {};
      /* Le même compte que les pièces affichées juste à côté et que le
         rapport du tableau de bord : les ventes brutes. Les pièces rendues
         sont dites à part (« Articles rendus ou échangés »), elles ne retirent pas le
         rayon où la vente a eu lieu. */
      ctx.salesToday().forEach((s) => (s.lines || []).forEach((ln) => {
        if ((+ln.qty || 0) <= 0) return;
        const r = ctx.rayonOf(ln.pid); if (r) seen[r] = 1;
      }));
      return Object.keys(seen).length;
    })();
    const hlText = t.txns
      ? `<em>${t.items}</em> ${t.items === 1 ? (V.item || 'article') + ' vendu' : V.items + ' vendus'} sur ${t.txns} ticket${t.txns > 1 ? 's' : ''}${nCats ? `, ${nCats} ${nCats > 1 ? V.cats : V.cat}` : ''}.`
      : 'Aucune vente sur ce service.';

    v.innerHTML = `
      <div class="cloture-card">
        <div class="clo-eyebrow">Fin de service</div>
        <div class="clo-title">Clôture de caisse</div>
        <div class="clo-meta">${ctx.esc(pv.name || 'Boutique')} · ${ctx.esc((ctx.STAFF.caissiere && ctx.STAFF.caissiere.name) || '')} · ${ctx.fmtDay(now)}</div>
        <div class="clo-rows">${rows.map((r, i) => {
          const cls = 'clo-row' + (r[3] === 'total' ? ' is-total' : (r[3] === 'sub' ? ' is-sub' : (r[3] === 'head' ? ' is-head' : '')));
          const vCls = 'clo-row-value' + (r[2] ? ' mono' : '');
          return `<div class="${cls}" style="animation-delay:${i * 70}ms"><span class="clo-row-label">${r[0]}</span><span class="${vCls}">${r[1]}</span></div>`;
        }).join('')}</div>
        <div class="clo-drawer-box">
          <div class="clo-drawer-title">Tiroir-caisse</div>
          ${dLines.map((l) => `<div class="clo-drawer-line ${l[2]}"><span>${l[0]}</span><span class="mono">${l[1]}</span></div>`).join('')}
          <div class="clo-count-row">
            <label for="bqclo-count">Espèces comptées</label>
            <input class="clo-count-input" id="bqclo-count" type="number" inputmode="decimal" min="0" step="0.01" placeholder="0,00" />
          </div>
          <div class="clo-ecart-line" id="bqclo-ecart-line">
            <span>Écart</span><span class="mono" id="bqclo-ecart">${bqLang().tr('À saisir')}</span>
          </div>
        </div>
        ${ctx.cardCheckHtml(cardKiwi, ctx.fmtMAD)}
        <div class="clo-highlight">
          <div class="clo-highlight-icon"><i data-lucide="shopping-bag"></i></div>
          <div class="clo-highlight-text">${hlText}</div>
        </div>
        <div id="bqclo-sellers"></div>
        <div class="clo-actions">
          <button class="clo-btn secondary" id="bqclo-print"><i data-lucide="printer"></i><span>Imprimer le rapport Z</span></button>
          <button class="clo-btn primary" id="bqclo-close"><i data-lucide="lock"></i><span>Fermer la caisse</span></button>
        </div>
        <div class="clo-foot"><button id="bqclo-continue">Continuer le service</button></div>
      </div>`;
    bqGapReason = null; bqKitCount = null;
    const show = () => { v.classList.add('is-open'); ctx.icons(); bqSellerDay(v.querySelector('#bqclo-sellers')); };
    if (!bqKitClose(v, t, mv, cardKiwi, show)) show();

    v.querySelector('#bqclo-count').addEventListener('input', bqUpdateEcart); ctx.cardCheckWire(v, cardKiwi, ctx.fmtMAD);
    v.querySelector('#bqclo-continue').onclick = () => v.classList.remove('is-open');
    /* Imprimer AVANT de fermer — un tirage avec le comptage saisi à l'instant,
       aucune écriture (même contrat que #clo-print côté restaurant). */
    v.querySelector('#bqclo-print').onclick = () => {
      const raw = v.querySelector('#bqclo-count').value; ctx.bqCardZ = ctx.cardCheckValue(v);
      const pair = ctx.zPair(bqBuildReport, raw === '' || raw == null ? null : parseFloat(raw), 0, null);
      if (!pair) { ctx.toast((globalThis.window?.KiwiCaisseLang || { tr: s => s }).tr('Rapport indisponible')); return; }
      ctx.zPrintPair(bqPrintReport, pair, 'AVANT CLÔTURE');
    };
    const cloBtn = v.querySelector('#bqclo-close'); cloBtn.onclick = () => { if (cloBtn.dataset.wait) return; cloBtn.dataset.wait = '1'; import('../close-hours.js?v=3').then((m) => m.closeInHours({ go: bqCloseRegister, stay: () => v.classList.remove('is-open') }), () => bqCloseRegister()).finally(() => { delete cloBtn.dataset.wait; }); };   /* pendant les horaires du tableau de bord : « Fermer quand même ? » (close-hours.js), jamais un verrou */
  }

  const bqSellerDay = (host) => void ctx.mountSellerDay(host, { slug: ctx.merchantSlug, day: ctx.retDayKey(ctx.tillNow()), esc: ctx.esc, fmtMAD: ctx.fmtMAD, skin: bqKitSkin() });   // design 2027 + option « Commissions vendeurs » seulement

  /* L'ORDRE COMPTE (cf. closeRegister() restaurant) : le rapport s'écrit AVANT
     d'effacer le poste et avant le rechargement. Les ventes ne sont jamais
     touchées — une clôture produit un document, elle ne modifie pas le registre. */
  function bqCloseRegister() {
    const v = ctx.bqCloVeil;
    const raw = v ? v.querySelector('#bqclo-count').value : '';
    const counted = (raw === '' || raw == null) ? null : parseFloat(raw); ctx.bqCardZ = ctx.cardCheckValue(v);
    if (v) v.classList.remove('is-open');
    let report = null, reportSaved = false;
    try {
      report = bqBuildReport(counted, ctx.tillNow());
      if (report && window.KiwiDayReport) {
        report.closed = true;
        const saved = window.KiwiDayReport.save(report, { by: (ctx.STAFF.caissiere && ctx.STAFF.caissiere.name) || '' });
        const persisted = window.KiwiDayReport.load(report.day, report.store?.slug);
        reportSaved = !!saved && (!window.KiwiDayReport.isReal() ||
          (persisted?.closedAt === report.closedAt && persisted?.sessionId === report.sessionId));
        /* La page se recharge dans un instant : sans flush(), la remontée
           serveur débattue partirait après la mort de l'onglet — jamais. */
        window.KiwiDayReport.flush();
      }
    } catch (_) {}
    if (!report || !reportSaved) {
      if (v) v.classList.add('is-open');
      ctx.toast((globalThis.window?.KiwiCaisseLang || { tr: s => s }).tr('Clôture non enregistrée · poste conservé. Vérifiez le stockage puis réessayez.'));
      return;
    }
    /* Émis AVANT d'effacer le poste : l'événement porte openedAt et sessionId.
       Rien de compté : la clôture le dit (z-split.js › zCounted). */
    const money = ctx.zCounted(counted, ctx.bqCloExpected, ctx.bqCents);
    ctx.bqCashEvent('close', { ...money, ...(counted != null && bqGapReason ? { gapReason: bqGapReason } : {}) });
    if (bqKitCount) { try { bqKitCount.committed(); } catch (_) {} }
    document.dispatchEvent(new CustomEvent('kiwi:till-closed', { detail: { slug: ctx.merchantSlug(), day: report && report.day, closedAt: report && report.closedAt, ...money, by: (ctx.STAFF.caissiere && ctx.STAFF.caissiere.name) || '' } }));   /* l'écart attend l'ouverture suivante (22 nov. 2026) */
    bqZQueue(true); const pair = ctx.zPair(bqBuildReport, counted, report.closedAt, report);   /* les deux tickets du Z, avant d'effacer le poste */
    ctx.bqMarkClosed(report.closedAt || ctx.tillNow());   /* après le Z, avant tout le reste : rouvrir repart de zéro */
    ctx.bqShift = null;
    ctx.bqShiftPersist();
    if (report) bqShowPostClose(report, pair); else bqFinishClose();
  }
  function bqFinishClose() {
    const z = document.getElementById('bq-zsheet');
    if (z) z.classList.remove('is-open');
    ctx.toast((globalThis.window?.KiwiCaisseLang || { tr: s => s }).tr('Caisse fermée · à bientôt'));
    setTimeout(() => location.reload(), 640);
  }
  /* Le numéro du Z : les clôtures du classeur de ce commerce, celle-ci comprise. */
  function bqZNumber() {
    let n = 0;
    try { (window.KiwiDayReport.list() || []).forEach((d) => { n += Number(d && d.closedCount) || 0; }); } catch (_) {}
    return Math.max(1, n);
  }
  /* L'écran d'après-clôture : une décision, la trace papier. */
  function bqShowPostClose(report, pair) {
    ctx.bqClosedReport = report; ctx.bqClosedPair = pair || null;
    /* Sur le kit, le rapport Z de la caisse restaurant : les chiffres du premier
       ticket (le magasin), puis ceux du second (les livraisons). */
    const d = pair && pair.delivery, paper = (again) => (pair ? ctx.zPrintPair(bqPrintReport, pair, again ? 'DUPLICATA' : '') : bqPrintReport(report, again ? 'DUPLICATA' : ''));
    if (bqKitSkin() && window.KiwiTillZ && window.KiwiTillZ.open({
      report: pair ? pair.store : report, n: bqZNumber(), onPrint: paper, onDone: bqFinishClose, mount: bqSellerDay,
      delivery: d ? { sold: d.txns, due: d.receivable, got: ctx.zCollected(ctx.salesToday()) } : null,
    })) return;
    const L = window.KiwiCaisseLang || { t: s => s };
    const DR = window.KiwiDayReport;
    const V = DR ? DR.vocab() : { items: 'articles', cats: 'rayons', cat: 'rayon' };
    const mine = pair ? [pair.store, pair.delivery] : [report], cash = mine[0].cash, txns = mine.reduce((n, r) => n + (+r.txns || 0), 0);   /* cette caisse, pas la journée du magasin */
    const cats = mine.flatMap((r) => r.categories || []), nCat = new Set(cats.map((c) => c.name)).size;
    const nItems = cats.reduce((s, c) => s + (c.qty || 0), 0);
    const bits = [L.t(txns > 1 ? '{n} transactions' : '{n} transaction').replace('{n}', txns)];
    if (nCat) bits.push(`${nItems} ${V.items} · ${nCat} ${nCat > 1 ? V.cats : V.cat}`);
    if (cash && cash.ecart != null && Math.abs(cash.ecart) > 0.5) {
      bits.push(L.t(cash.ecart > 0 ? 'écart + {n} MAD' : 'écart − {n} MAD').replace('{n}', ctx.fmtMAD(Math.abs(cash.ecart)).replace(/\s*MAD$/, '')));
    }
    const z = document.createElement('div');
    z.className = 'cloture-veil is-open';
    z.id = 'bq-zsheet';
    z.setAttribute('role', 'dialog');
    z.setAttribute('aria-modal', 'true');
    z.innerHTML = `
      <div class="cloture-card zs-card">
        <div class="clo-eyebrow">${ctx.esc(L.t('Journée clôturée'))}</div>
        <div class="clo-title">${ctx.esc(L.t('Rapport journalier'))}</div>
        ${ctx.zCloseTotals(pair, report.net, ctx.fmtMAD, ctx.esc)}
        <div class="clo-meta">${bits.map(bit => ctx.esc(bit)).join(' · ')}</div>
        <div class="clo-actions">
          <button class="clo-btn primary" id="bqzs-print"><i data-icon="print"></i><span>${ctx.esc(L.t('Imprimer le rapport'))}</span></button>
          <button class="clo-btn secondary" id="bqzs-reprint" hidden><i data-icon="content_copy"></i><span>${ctx.esc(L.t('Réimprimer'))}</span></button>
        </div>
        <div class="clo-foot"><button id="bqzs-skip">${ctx.esc(L.t('Continuer sans imprimer'))}</button></div>
        <div class="zs-note">${ctx.esc(L.t('Le rapport reste disponible dans le tableau de bord, section Rapport journalier · même après un rechargement ou depuis un autre appareil.'))}</div>
      </div>`;
    document.body.appendChild(z);
    ctx.icons();
    const print = z.querySelector('#bqzs-print'), reprint = z.querySelector('#bqzs-reprint');
    const doPrint = (btn) => {
      if (!ctx.bqClosedReport) return bqFinishClose();
      btn.disabled = true;
      const copy = btn === reprint ? 'DUPLICATA' : '';
      (ctx.bqClosedPair ? ctx.zPrintPair(bqPrintReport, ctx.bqClosedPair, copy) : bqPrintReport(ctx.bqClosedReport, copy)).then((res) => {
        btn.disabled = false;
        if (res?.ok && reprint) { reprint.hidden = false; ctx.icons(); }
      });
    };
    print.onclick = () => doPrint(print);
    reprint.onclick = () => doPrint(reprint);
    z.querySelector('#bqzs-skip').onclick = bqFinishClose;
  }

  return { bqDayTotals, bqFoldBasket, bqKitSkin, bqLineTotals, bqOpenCloture, bqPaymentMethod, bqPaymentParts, bqSaveProvisional, bqShowOpenScreen };
}
