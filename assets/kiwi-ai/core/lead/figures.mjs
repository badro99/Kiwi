/* Kiwi AI · les petits calculs de la première phrase. Pas un mot ici : seulement des chiffres
 * tirés des faits, les mêmes pour les cinq écritures. */

/* Les heures presque aussi fortes que la meilleure (à 8 % près), quatre au plus. */
export const strong = (f) => { const h = [...(f.hours || [])].sort((a, b) => b.amount - a.amount); return h.filter((x) => x.amount >= h[0].amount * 0.92).slice(0, 4); };
/* Les trois heures les plus calmes, dans l'ordre de la journée ; l'heure qui vient de commencer ne compte pas. */
export const calm = (f) => { const h = (f.hours || []).filter((x) => x.tickets).map((x, i) => ({ ...x, i })), low = [...h].sort((a, b) => a.amount - b.amount).slice(0, Math.min(3, Math.floor(h.length / 3))); return low.sort((a, b) => a.i - b.i); };
/* Les trois mois les plus forts et les deux plus calmes, le mois en cours mis à part. */
export const seasons = (f) => { const M = [...(f.months || [])].filter((x) => x.tickets).sort((a, b) => b.amount - a.amount); return { high: M.slice(0, 3), low: M.length > 5 ? M.slice(-2).reverse() : [] }; };
/* Sur 100 de ventes sans TVA : où ils partent, ce qui reste. */
export function of100(f) {
  const S = f.sales_without_vat || 0; if (!(S > 0)) return null;
  const pc = (v) => Math.round(v / S * 100), all = [{ key: 'goods', v: f.cost_of_goods || 0 }, ...(f.costs || []).map((x) => ({ key: x.name, v: x.amount }))].filter((x) => x.v > 0).sort((a, b) => b.v - a.v), top = all.slice(0, 4).map((x) => ({ key: x.key, pct: pc(x.v) })).filter((x) => x.pct > 0);
  return { top, rest: Math.max(0, pc(all.slice(4).reduce((t, x) => t + x.v, 0))), left: pc(f.result_before_income_tax || 0) };
}
/* Ce qui reste en un mois normal : sans l'achat exceptionnel quand il y en a un. */
export const kept = (f) => ({ amount: f.result_without_one_off ?? f.result_before_income_tax, apart: f.result_without_one_off != null });
/* « garder 10 000 par mois » : les ventes qu'il faut par jour, à la marge d'aujourd'hui. */
export function targetPerDay(f, x) { const rate = f.sales_with_vat > 0 ? f.gross_margin / f.sales_with_vat : 0; return rate > 0 && x > 0 && f.break_even_sales_per_day_with_vat ? f.break_even_sales_per_day_with_vat + x / 30.4 / rate : null; }
/* Un jour de la semaine (0 = dimanche) : ce qu'il fait, son rang, et les deux jours les plus calmes. */
/* i : un jour, ou plusieurs (« lundi et mardi ») ; asked dit alors que ce sont les siens, pas les plus calmes. */
export function weekdayOf(f, i, u) {
  if (Array.isArray(i)) { const rows = i.map((x) => weekdayOf(f, x, u)).filter((x) => x.row).map((x) => x.row); return rows.length > 1 ? { n: rows.length, asked: true, calm: rows, lost: rows.reduce((t, x) => t + x.average_per_day, 0) * 4.33 } : weekdayOf(f, rows.length ? i.find((x) => weekdayOf(f, x, u).row) : i[0], u); }
  const L = [...(f.weekdays || [])].sort((a, b) => a.average_per_day - b.average_per_day), name = i == null ? null : u.wd(`2026-12-${20 + Number(i)}`), row = name && L.find((x) => x.name === name), n = L.length;
  return { name, row, n, weak: L[0], calm: L.slice(0, 2), best: row && L[n - 1] === row, worst: row && L[0] === row, rank: row ? n - L.indexOf(row) : null, lost: L.slice(0, 2).reduce((t, x) => t + x.average_per_day, 0) * 4.33 };
}
export const fixedCosts = (f) => Math.max(0, (f.total_costs_besides_goods || 0) - (f.one_off_purchases_included || []).reduce((t, x) => t + x.amount, 0));
/* La facture d'un fournisseur que la TVA n'a pas comptée. */
export const refusedBill = (f, who) => (f.bills_not_counted || []).find((x) => String(x.supplier).toLowerCase() === String(who || '').toLowerCase()) || null;
/* Une remise sur un article qui se vend : ce qu'il laisse encore, et combien il faut en vendre de plus. */
export function promo(f, pct = 10) {
  const net = f.price_without_vat ?? f.price, now = f.margin_per_unit; if (typeof f.cost !== 'number' || !(now > 0)) return null;
  const then = Math.round((net * (1 - pct / 100) - f.cost) * 100) / 100; return { pct, now, then, need: then > 0 ? Math.round((now / then - 1) * 1000) / 10 : null };
}
/* L'échéance d'un calcul d'impôt, quel que soit l'impôt. */
export function deadline(f) {
  if (f.vat_to_pay != null || f.vat_credit_to_carry_over != null) return { kind: 'vat', period: f.period, amount: f.vat_to_pay || 0, legal: f.legal_date, pay: f.pay_before };
  if (f.turnover_to_declare != null) return { kind: 'ae', period: f.period, amount: f.total_to_pay, legal: f.legal_date, pay: f.declare_and_pay_before };
  if (f.to_pay_cnss != null) return { kind: 'cnss', period: f.month, amount: f.to_pay_cnss, legal: f.legal_date, pay: f.cnss_pay_before };
  if (f.minimum_contribution != null && !f.exempt) return { kind: 'cm', amount: f.minimum_contribution, legal: f.legal_date, pay: f.pay_before };
  return null;
}
/* Les lignes du matin qui rapportent : ce que ses propres chiffres proposent pour gagner plus. */
const GAIN = ['menu', 'sizes', 'supplier', 'bills', 'lost', 'sleeping', 'debts', 'order'];
export const gains = (f) => (f.what_matters_most_first || []).filter((x) => GAIN.includes(x.id)).sort((a, b) => GAIN.indexOf(a.id) - GAIN.indexOf(b.id)).slice(0, 4);
export const teamByHours = (f) => [...(f.people || [])].sort((a, b) => (b.hours || 0) - (a.hours || 0));
/* « j'ai compté 8000 » : le chiffre du patron ne se compare aux ventes que s'il leur ressemble. */
export const counted = (f, x) => (typeof x === 'number' && f.total > 0 && x > f.total * 0.2 && x < f.total * 5 && Math.abs(x - f.total) >= 1 ? x - f.total : null);
