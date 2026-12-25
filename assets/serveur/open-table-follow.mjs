/* L'écran de table ouvert suit la salle (rework serveur, 6 déc. 2026).
 *
 * Le serveur a une table ouverte à l'écran, pose son téléphone (iPhone en
 * veille) ; pendant ce temps la caisse encaisse la table, ou un collègue y
 * ajoute un café. Les sondages du téléphone mettaient bien à jour la salle
 * et l'addition en mémoire, mais rien ne redessinait l'écran de table : au
 * réveil il montrait toujours l'ancienne addition et le bouton « Encaisser »
 * d'une table déjà réglée (seul un minuteur d'une minute le repeignait). Un
 * serveur qui encaisse depuis cet écran fait payer le client deux fois.
 *
 * Appelé après chaque lecture de la file des commandes (ingestServiceOrders) :
 *   · la visite que cet écran montrait est close ailleurs (plus de visite, la
 *     table libre ou réglée), sans paiement de ce téléphone en cours ni
 *     fenêtre ouverte : retour à la salle, avec un mot qui ne prétend pas
 *     savoir qui l'a fermée ;
 *   · sinon, si ce que l'écran montre a changé (lignes, statut, couverts,
 *     part déjà réglée, note rouverte, partage), il est redessiné quand le
 *     serveur ne touche pas l'écran (svWhenIdle), jamais sous son doigt.
 * La première lecture après l'ouverture d'une table ne fait que retenir son
 * état : pas de second dessin juste après l'ouverture.
 *
 * Module à part, chargé à la demande : écrit quand l'app serveur n'acceptait
 * aucune nouvelle fonction (avant l'étape 3 du rework serveur). Il lit les
 * liaisons globales des scripts classiques (tables, activeTableId,
 * serviceTableSessions…) comme n'importe quel script. */

const seen = { table: null, visit: '', sig: '' };

function forget() { seen.table = null; seen.visit = ''; seen.sig = ''; }

/* UNE PART ANNULÉE À LA CAISSE REDEVIENT À RÉGLER (25 déc. 2026). La part encaissée ici restait « Réglé » pour toujours : son
   argent rendu au client, le serveur n'encaissait que l'autre moitié. Le serveur nomme les ventes annulées d'une visite
   ouverte (`voided`, functions/api/order/_queue-poll-batch.js) : la part qui porte ce numéro se rouvre, et le prochain
   paiement prend un numéro NEUF, l'ancien étant celui d'une vente annulée. Rejouable : une part rouverte n'a plus de vente. */
export function releaseVoidedShares(sessions) {
  (sessions || []).forEach((session) => {
    const gone = new Set(((session && session.voided) || []).map(String));
    const id = gone.size ? serviceTableId(session.table) : '';
    const split = id && tableSplits.get(id);
    if (!split || (split.visit && String(split.visit) !== String(session.id))) return;
    const back = split.parts.map((p, i) => i).filter((i) => split.parts[i].paid && gone.has(String(split.parts[i].saleId)));
    if (!back.length) return;
    back.forEach((i) => {
      Object.assign(split.parts[i], { paid: false, payMethod: null, saleId: null });
      employeePaymentRefForget(id + ':split:' + i);
    });
    split.paidCount = split.parts.filter((p) => p.paid).length;
    saveSplitFlow({ tableId: id, splitMode: split.mode, totalCents: split.totalCents, flow: split });
    if (splitState.flow && splitState.flow.parts === split.parts) { splitState.flow.paidCount = split.paidCount; renderSplitFlow(); }
    const n = back.map((i) => i + 1).join(', '), t = svTable(id);
    toast(employeePick(`${t} · part ${n} annulée à la caisse, à encaisser de nouveau`, `${t} · share ${n} cancelled at the till, collect it again`,
      `${t} · أُلغي الجزء ${n} في الصندوق، يجب تحصيله من جديد`), 6000);
  });
}

function shownState(id) {
  const t = tables[id] || {};
  const lines = (tableOrders[id] || [])
    .map((l) => [l.uid, l.name, l.qty, l.sentQty, l.price, l.note || ''].join(':')).join('|');
  /* Une note rouverte se lit par son montant et ses plats : un plat retiré en caisse laissait ici l'ancien total. */
  const bill = serviceReopenedBills.get(id);
  return [t.status, t.covers, lines, serviceVisitCredit.get(id) || 0,
    serviceReopenedBillsAvailable ? 1 : 0, bill ? JSON.stringify([bill.saleId, bill.amountCents, bill.lines]) : 0, tableSplits.has(id) ? 1 + tableSplits.get(id).paidCount : 0].join('#');
}

export function followOpenTable() {
  const screen = document.getElementById('screen-table');
  const id = activeTableId;
  if (!id || !screen || !screen.classList.contains('is-active') || !tables[id]) return forget();
  const visit = serviceTableSessions.get(id) || '';
  if (seen.table !== id) { seen.table = id; seen.visit = visit; seen.sig = shownState(id); return; }
  const t = tables[id];
  /* La visite a disparu : table libre ou réglée, ou plus rien à régler (la caisse l'a soldée
     sans que l'état de salle soit encore arrivé). */
  const closed = !!seen.visit && !visit
    && (t.status === 'khawya' || t.status === 'khlass' || !(tableOrders[id] || []).length);
  if (closed) {
    const draft = (tableOrders[id] || []).some((l) => Number(l.sentQty || 0) < Number(l.qty || 0));
    /* Une fenêtre de paiement ouverte attend sa propre réponse (« déjà réglée ») ;
       la visite retenue reste, le prochain sondage ramène l'écran à la salle. */
    if (employeePaymentsInFlight.has(id) || draft || document.querySelector('.modal-veil.is-open')) return;
    forget();
    returnToFloor();
    toast(employeePick(
      `Table ${id} · fermée sur un autre appareil, rien à encaisser ici`,
      `Table ${id} · closed on another device, nothing to collect here`,
      `الطاولة ${id} · أُغلقت من جهاز آخر، لا شيء للتحصيل هنا`), 5200);
    return;
  }
  if (visit) seen.visit = visit;
  const sig = shownState(id);
  if (sig === seen.sig) return;
  seen.sig = sig;
  svWhenIdle('detail', () => {
    if (activeTableId === id && screen.classList.contains('is-active')) renderTableDetail();
  });
}
