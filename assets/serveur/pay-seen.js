/* La feuille de paiement encaisse la note qu'elle a montrée (22 déc. 2026).
   Le montant et la visite étaient relus à « Confirmer » / « Fermer ». Si la
   caisse soldait la table et qu'une nouvelle tablée s'installait pendant que le
   client payait, le téléphone relisait la salle et enregistrait la note de la
   NOUVELLE tablée, entière, comme payée. L'ouverture retient ce qui est à
   l'écran ; si la visite ou le total n'est plus le même, rien ne part.
   tools/serveur-pay-sheet-bill-browser-test.mjs. */
function svPaySeen(id) {
  svPaySeen.bill = !tables[id] ? null : { id: String(id), visit: serviceTableSessions.get(id) || '', cents: Math.round(getTableTotal(id) * 100) };
}
/* Vrai si la note de la table n'est plus celle de la feuille ouverte : la feuille
   se ferme, la table reste due, et le téléphone dit pourquoi. */
function svBillMoved(id, method) {
  const seen = svPaySeen.bill;
  if (!seen || seen.id !== String(id)) return false;
  const visit = serviceTableSessions.get(id) || '';
  const sameVisit = !seen.visit || !visit || seen.visit === visit;
  if (sameVisit && seen.cents === Math.round(getTableTotal(id) * 100)) return false;
  svPaySeen.bill = null;
  if (method === 'cash') closeCashModal({ tableId: id });
  if (tables[id] && tables[id].status === 'ka-tkhdam') svSetTable(id, { status: 'bgha-ykhlass' });
  if (currentTab === 'tables') renderTables();
  if (activeTableId === id) renderTableDetail();
  svBillChangedToast(id, method);
  try { pollServiceSync(); } catch (_) {}
  return true;
}
function svBillChangedToast(tableId, method) {
  if (method === 'card') {
    // Le terminal a pu débiter la carte avant le refus : la repasser la débiterait deux fois.
    toast(employeePick(
      `Table ${tableId} · la note a changé. La carte a pu être débitée : ne la repassez pas, vérifiez le ticket du terminal avant de réessayer`,
      `Table ${tableId} · the bill changed. The card may already have been charged: do not run it again, check the terminal slip before retrying`,
      `الطاولة ${tableId} · تغيّرت الفاتورة. ربما خُصم المبلغ من البطاقة: لا تمرّرها مجدداً، تحقّق من وصل الجهاز قبل إعادة المحاولة`,
    ), 9000);
  } else {
    toast(employeePick(
      `Table ${tableId} · la note a changé, vérifiez le total puis réessayez`,
      `Table ${tableId} · the bill changed, check the total then try again`,
      `الطاولة ${tableId} · تغيّرت الفاتورة، تحقّق من المجموع ثم أعد المحاولة`,
    ), 6000);
  }
}
