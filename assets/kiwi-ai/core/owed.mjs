/* Kiwi AI · ce que la boutique doit à ses fournisseurs, et ce qu'un paiement règle.
 *
 * Le grand livre des Fournisseurs fait foi (functions/api/_ledger.js) : une livraison reçue ou une facture à crédit y entre, un
 * paiement solde la plus ancienne. Une facture « pas encore payée » notée ici y est aussi ; elle garde en plus sa TVA dans la
 * mémoire de Kiwi AI (`bills`), parce que la TVA se récupère le mois du paiement (CGI 2026, art. 101-3°) : elle ne devient une
 * dépense que ce jour-là, et pour la part payée. */
import { add, dayName } from './period.mjs';
import { mad, noHouse, oneHouse, readPeriod, Ask } from './sales.mjs';
import { settle } from './settle.mjs';
import { profileOf } from './tax-who.mjs';

const age = (from, to) => Math.max(0, Math.round((Date.parse(to) - Date.parse(from)) / 864e5)), sum = (L, f) => L.reduce((t, x) => t + f(x), 0);

/* Chaque fournisseur avec qui un compte est ouvert, le plus pressé d'abord. « En retard » ne se dit que si un délai ou une date a
 * été convenu : sans cela, on donne l'âge de la dette et rien d'autre. */
export async function owing(shop) {
  return (await shop.owed()).list.map((s) => {
    const debts = s.debts.map((d) => { const due = d.due || (s.terms > 0 ? add(d.date, s.terms) : null); return { ...d, due, late: due && due < shop.today ? age(due, shop.today) : 0 }; });
    return { ...s, debts, lateCents: sum(debts, (d) => (d.late ? d.cents : 0)), late: Math.max(0, ...debts.map((d) => d.late)), since: debts.map((d) => d.date).sort()[0] || null, next: debts.filter((d) => d.due && !d.late).map((d) => d.due).sort()[0] || null };
  }).sort((a, b) => b.lateCents - a.lateCents || b.cents - a.cents);
}

const billRow = (d, shop) => ({ id: d.id, date: d.date, left: mad(d.cents), total: mad(d.total), ref: d.ref || '', kind: d.kind, days: age(d.date, shop.today), ...(d.due ? { due: d.due } : {}), ...(d.late ? { late: d.late } : {}), ...(d.bill ? { bill: d.bill } : {}) });

/* « Cette semaine » et « ce mois » vont jusqu'au bout quand on parle de payer, pas jusqu'à ce soir. */
export const untilOf = (shop, p) => readPeriod(shop, p, undefined, { whole: true }).to;
export async function owed(shop, a = {}) {
  const all = await owing(shop), O = await shop.owed();
  if (a.supplier) {
    const n = oneHouse(a.supplier, all.map((x) => x.name)), s = n && all.find((x) => x.name === n);
    if (!s) { const names = (await shop.suppliers()).map((x) => x.name), k = oneHouse(a.supplier, names); if (!k) throw noHouse(a.supplier, names); return { facts: { supplier: k, you_owe: 0, note: 'nothing open with this supplier in Kiwi' }, card: null }; }
    const rows = s.debts.map((d) => billRow(d, shop)), facts = s.cents > 0 ? { supplier: s.name, you_owe: mad(s.cents), since: s.since, ...(s.lateCents ? { late: mad(s.lateCents), late_days: s.late } : {}), ...(s.next ? { next_due: s.next } : {}), ...(s.terms ? { days_agreed: s.terms } : {}), open: rows.map(({ id, bill, ...x }) => x) } : { supplier: s.name, you_owe: 0, ...(s.cents < 0 ? { owes_you: mad(-s.cents) } : {}) };
    return { facts, card: s.cents > 0 ? { type: 'owed', one: s.name, sid: s.id, total: mad(s.cents), late: mad(s.lateCents), terms: s.terms || 0, rows } : null };
  }
  let due = all.filter((s) => s.cents > 0); const total = sum(due, (s) => s.cents), late = sum(due, (s) => s.lateCents), back = all.filter((s) => s.cents < 0);
  /* « Que dois-je payer cette semaine ? » : ce qui est en retard et ce qui tombe d'ici là ; le reste, sans date convenue, se dit à part. */
  let by = null; if (a.until && due.length) { by = untilOf(shop, a.until); due = due.map((s) => { const L = s.debts.filter((d) => d.due && d.due <= by); return { ...s, cents: sum(L, (d) => d.cents), debts: L, next: L.filter((d) => !d.late).map((d) => d.due).sort()[0] || null, since: L.map((d) => d.date).sort()[0] }; }).filter((s) => s.cents > 0); }
  const rows = due.map((s) => ({ id: s.id, name: s.name, owes: mad(s.cents), since: s.since, days: age(s.since, shop.today), bills: s.debts.filter((d) => d.cents > 0).length, ...(s.lateCents ? { late: mad(s.lateCents), late_days: s.late } : {}), ...(s.next ? { due: s.next } : {}) })), sums = sum(due, (s) => s.cents);
  /* « la plus grosse facture à payer » : une facture, pas un fournisseur. */
  const top = due.flatMap((s) => s.debts.filter((d) => d.cents > 0).map((d) => ({ s, d }))).sort((x, y) => y.d.cents - x.d.cents)[0];
  const facts = { ...(by ? { until: by, to_pay_by_then: mad(sums), without_agreed_date: mad(sum(all.filter((s) => s.cents > 0), (s) => sum(s.debts, (d) => (d.due ? 0 : d.cents)))) } : {}), total_owed: mad(total), suppliers: rows.length, ...(late ? { late: mad(late), late_suppliers: due.filter((s) => s.lateCents).length } : {}), list: rows.slice(0, 10).map(({ id, ...x }) => x), ...(top ? { biggest_bill: { supplier: top.s.name, left: mad(top.d.cents), date: top.d.date, ...(top.d.due ? { due: top.d.due } : {}), ...(top.d.late ? { late_days: top.d.late } : {}) } } : {}), ...(back.length ? { suppliers_owe_you: back.slice(0, 5).map((s) => ({ name: s.name, amount: mad(-s.cents) })) } : {}), ...(O.waiting ? { deliveries_waiting_for_your_ok: O.waiting } : {}), ...(total ? {} : { none: 'Kiwi only knows deliveries received in Stock and bills noted as not paid yet' }) };
  return { facts, card: rows.length ? { type: 'owed', total: mad(by ? sums : total), late: mad(late), ...(by ? { until: by } : {}), rows } : null };
}

/* « J'ai payé 5 000 à Distrib Boissons » : si un compte est ouvert à ce nom, c'est lui que ça règle. Rien d'ouvert : null, et c'est une
 * dépense comme une autre (do.mjs › expense). Sans montant : tout ce qui est dû. */
export async function payFor(shop, a, lang = 'fr') {
  const open = (await owing(shop)).filter((s) => s.cents > 0), n = a.supplier ? oneHouse(a.supplier, open.map((x) => x.name)) : null; if (!n) return null; const s = open.find((x) => x.name === n);
  const cents = a.amount ? Math.round(Number(a.amount) * 100) : s.cents, day = a.date ? readPeriod(shop, a.date).from : shop.today; if (!(cents > 0) || cents > 1e9) throw new Ask('which-amount'); if (day > shop.today) throw new Ask('date-in-the-future', { date: day });
  /* Une dette se règle aussi bien en espèces que par chèque daté : le moyen dit quand l'argent part, Kiwi le demande toujours. */
  const said = ['cash', 'card', 'transfer', 'cheque'].includes(a.method) ? a.method : null, method = said || '', { parts, rest } = settle(s.debts, cents, a.bill), at = new Map(s.debts.map((d) => [d.id, d])), T = await profileOf(shop), takes = !T.done || T.takesVat, vat = takes ? sum(parts, (p) => (p.bill ? at.get(p.id).vat(p.cents) : 0)) : 0;
  const row = { supplierId: s.id, supplier: s.name, amountCents: cents, method, date: day, ...(a.bill ? { bill: a.bill } : {}), ...(method === 'cheque' ? { cheque: { date: a.due || day, number: '' } } : {}) };
  return { facts: { proposal: { pay: s.name, amount: mad(cents), ...(a.amount ? {} : { meaning: 'everything the shop owes this supplier' }), owed_now: mad(s.cents), left_after: mad(Math.max(0, s.cents - cents)), ...(rest ? { more_than_owed: mad(rest), then: 'the difference becomes an advance' } : {}), paid_by: said || 'not said', date: day, ...(row.cheque && row.cheque.date > day ? { cheque_dated: row.cheque.date } : {}), ...(vat ? { vat_recovered: mad(vat) } : {}) }, status: 'prepared on a card: nothing is saved until the owner taps the button' },
    card: { type: 'propose', kind: 'pay', row, owed: mad(s.cents), all: !a.amount, ...(T.done && ['ae', 'cpu'].includes(T.regime) ? { real: false } : {}), day: dayName(day, lang), open: s.debts.filter((d) => d.cents > 0).map((d) => ({ ...billRow(d, shop), ...(takes && d.bill && d.vat(d.cents) ? { vat: mad(d.vat(d.cents)) } : {}) })) } };
}
