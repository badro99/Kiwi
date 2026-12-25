const qtyOf = line => Math.max(0, Number(line?.q ?? line?.qty) || 0);
const nameOf = line => String(line?.n ?? line?.name ?? '').slice(0, 60);
const idOf = line => String(line?.i ?? line?.itemId ?? '');
/* La ligne du ticket dont revient un article choisi au comptoir : même identifiant,
   sinon même nom ; entre deux, celle du même nom (ses options, son prix). */
function soldLine(basket, line) {
  const same = basket.filter(l => (idOf(line) && idOf(l) ? idOf(l) === idOf(line) : nameOf(l) === nameOf(line)));
  return same.find(l => nameOf(l) === nameOf(line)) || same[0];
}
/* Ce que vaut une quantité rendue, au prix de la ligne vendue (avant la remise de
   l'addition, comme les ventes des rapports), avec sa famille. Sans prix, le rapport
   journalier retirait le plat et laissait son argent : « Harira · 0 plat · 25 MAD ». */
const returnedLine = (sold, line, qty) => ({
  itemId: idOf(line), name: nameOf(line), qty,
  ...(sold && qtyOf(sold) > 0 ? { total: Math.round((Number(sold.t ?? sold.total) || 0) * 100 * qty / qtyOf(sold)) / 100 } : {}),
  ...(sold && (sold.bn || sold.baseName) ? { baseName: String(sold.bn || sold.baseName) } : {}),
  ...(sold && (sold.c || sold.cat) ? { cat: String(sold.c || sold.cat) } : {}),
});

/* Refunds store original basket quantities in their immutable audit impact.
   Amount-only partial refunds reverse each line pro-rata, never a whole basket;
   those lines say `share`: no dish came back, only money. */
export async function enrichRecipeRefunds(env, merchant, rows, legacy = merchant) {
  const refunds = rows.filter(row => row.channel === 'refund' || Number(row.amount_cents ?? row.amountCents ?? Number(row.amount) * 100) < 0);
  for (let offset = 0; offset < refunds.length; offset += 75) {
    const batch = refunds.slice(offset, offset + 75);
    const result = await env.DB.prepare(`SELECT a.note AS refund_id, a.impact, s.lines AS original_lines FROM sale_audit a
      LEFT JOIN sales s ON s.merchant = a.merchant AND s.id = a.sale_id
      WHERE a.merchant IN (?, ?) AND a.action = 'refund' AND a.note IN (${batch.map(() => '?').join(',')})`)
      .bind(merchant, legacy || merchant, ...batch.map(row => row.id)).all();
    const impacts = new Map((result.results || []).map(row => [row.refund_id, row]));
    batch.forEach(row => {
      try {
        const audit = impacts.get(row.id);
        const impact = JSON.parse(audit.impact);
        let basket = impact.lines;
        try { if (audit.original_lines) basket = JSON.parse(audit.original_lines); } catch (_) { /* illisible : la copie de l'audit */ }
        if (!Array.isArray(basket)) basket = [];
        /* Articles choisis au comptoir (sale/refund.js › refundedLines) : ceux-là
           sont revenus, entiers, et rien d'autre. */
        if (Array.isArray(impact.refundedLines) && impact.refundedLines.length) {
          row.lines = impact.refundedLines.map(line => returnedLine(soldLine(basket, line), line, qtyOf(line)));
          return;
        }
        const original = Number(impact.originalAmountCents);
        const returned = (impact.allocations || []).reduce((sum, part) => sum + Math.max(0, Number(part.amountCents) || 0), 0);
        if (!(original > 0) || !(returned > 0)) return;
        const ratio = Math.min(1, returned / original);
        row.lines = basket.map(line => ({ ...returnedLine(line, line, qtyOf(line) * ratio), ...(ratio < 1 ? { share: true } : {}) }));
      } catch (_) { /* An old audit without quantities cannot invent a basket. */ }
    });
  }
}
