/* Kiwi AI · l'argent, jour après jour : ce qui entre, ce qui sort, et le jour le plus serré.
 *
 * Une fin de mois qui tombe juste peut cacher un jour où la caisse est vide : la TVA part le 31, les ventes de janvier arrivent
 * après. Pur, pour que la fiche refasse le même calcul quand on touche « déjà payé » ou qu'on dit combien on a. */
const cents = (v) => Math.round(v * 100);
/* flow : [{ d, v }], ce que chaque jour laisse, dans l'ordre. rows : [{ date, amount }] ; une date passée compte le premier jour. */
export function tight(flow, rows, have = 0) {
  const out = new Map(), d0 = flow.length ? flow[0].d : ''; for (const r of rows) { const d = r.date < d0 ? d0 : r.date; out.set(d, (out.get(d) || 0) + cents(r.amount)); }
  let now = cents(have), /** @type {any} */ low = null; const line = flow.map((f) => { now += cents(f.v) - (out.get(f.d) || 0); if (!low || now < low.v) low = { d: f.d, v: now }; return { d: f.d, v: now / 100 }; });
  return { line, end: now / 100, low: low ? low.v / 100 : cents(have) / 100, day: low ? low.d : null };
}
