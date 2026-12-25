/* Kiwi AI · ce qu'un paiement règle. Pur : le serveur (functions/api/agent/_bills.js) et la fiche du paiement font le même calcul,
 * la fiche pendant qu'on change le montant, le serveur au moment d'enregistrer, sur ce qui est dû à cet instant. */
const sum = (L, f) => L.reduce((t, x) => t + f(x), 0), older = (x, y) => (x.date < y.date ? -1 : x.date > y.date ? 1 : 0);
/* La facture du même montant si elle existe, sinon la plus ancienne d'abord. debts : [{ id, date, cents, bill? }]. */
export function settle(debts, cents, first) {
  const L = debts.filter((d) => d.cents > 0), same = L.find((d) => first && d.bill === first) || L.find((d) => d.cents === cents), order = same ? [same, ...L.filter((d) => d !== same).sort(older)] : L.slice().sort(older), parts = []; let rest = cents;
  for (const d of order) { if (rest <= 0) break; const c = Math.min(rest, d.cents); parts.push({ id: d.id, bill: d.bill || null, cents: c }); rest -= c; } return { parts, rest };
}
/* La TVA d'une facture suit la part payée ; la dernière part prend ce qui reste, au centime. */
export const paidOf = (b) => sum(b.pays || [], (p) => p.cents), restOf = (b) => Math.max(0, b.cents - paidOf(b));
export const vatShare = (b, cents) => { const left = b.vatCents - sum(b.pays || [], (p) => p.vatCents); return cents >= restOf(b) ? left : Math.min(left, Math.round(b.vatCents * cents / b.cents)); };
