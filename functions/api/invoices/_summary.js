import { balanceOf, displayStatus } from './_documents.js';
// Register-wide figures, independent of list filters and loaded pages.
export async function registerSummary(ctx, today) {
  const rows = await ctx.db.prepare(`SELECT d.id, d.type, d.status, d.number, d.due_date, d.valid_until, d.ttc_cents,
    COALESCE((SELECT SUM(p.amount_cents) FROM invoice_payments p WHERE p.merchant=d.merchant AND p.doc_id=d.id),0) paid,
    COALESCE((SELECT SUM(c.ttc_cents) FROM invoice_docs c WHERE c.merchant=d.merchant AND c.original_id=d.id AND c.type='credit_note' AND c.number IS NOT NULL),0) credited
    FROM invoice_docs d WHERE d.merchant=?`).bind(ctx.merchant).all();
  const s = {outstanding:0, late:0, paidMonth:0, waiting:0, lateCount:0, total:rows.results.length};
  let oldest = '';
  for (const r of rows.results) {
    const status = displayStatus(r, r.paid, r.credited, today);
    if (r.type !== 'invoice' || !['issued','partial','overdue'].includes(status)) continue;
    const balance = balanceOf(r, r.paid, r.credited);
    s.outstanding += balance; s.waiting++;
    if (status === 'overdue') { s.late += balance; s.lateCount++; if (!s.oldest || r.due_date < s.oldest.due) { s.oldest = {due: r.due_date}; oldest = r.id; } }
  }
  /* celle qui attend depuis le plus longtemps, avec le nom de son client : l'accueil la nomme */
  if (s.oldest) { const c = await ctx.db.prepare('SELECT customer FROM invoice_docs WHERE merchant=? AND id=?').bind(ctx.merchant, oldest).first(); try { s.oldest.name = String(JSON.parse(c.customer).name || ''); } catch (_) { s.oldest.name = ''; } }
  const paid = await ctx.db.prepare("SELECT COALESCE(SUM(amount_cents),0) amount FROM invoice_payments WHERE merchant=? AND substr(date,1,7)=?").bind(ctx.merchant, today.slice(0,7)).first();
  s.paidMonth = Number(paid.amount);
  const sales = await ctx.db.prepare('SELECT COUNT(*) n FROM sale_invoices WHERE merchant=?').bind(ctx.merchant).first();
  s.total += Number(sales.n);
  return s;
}

/* Ce qui reste dû sur chaque facture émise, dans la forme des carnets de crédit (_credit-accounts.js) : le reste
   du registre, règlements et avoirs déduits. Qui est qui se décide dans assets/kiwi-ai/core/owing.mjs. */
export async function invoiceDebtors(env, merchant) {
  const rows = (await env.DB.prepare(`SELECT d.id, d.type, d.status, d.number, d.issue_date, d.due_date, d.ttc_cents, d.customer,
    COALESCE((SELECT SUM(p.amount_cents) FROM invoice_payments p WHERE p.merchant=d.merchant AND p.doc_id=d.id),0) paid,
    COALESCE((SELECT SUM(c.ttc_cents) FROM invoice_docs c WHERE c.merchant=d.merchant AND c.original_id=d.id AND c.type='credit_note' AND c.number IS NOT NULL),0) credited
    FROM invoice_docs d WHERE d.merchant=? AND d.type='invoice' AND d.status='issued' ORDER BY d.issue_date, d.id`).bind(merchant).all()).results || [];
  return rows.map((r) => {
    let c = {}; try { c = JSON.parse(r.customer) || {}; } catch (_) { /* un client illisible garde sa dette, sans nom */ }
    const due = balanceOf(r, r.paid, r.credited);
    return { source: 'invoice', key: 'facture:' + r.id, clientId: String(c.clientId || ''), ice: String(c.ice || ''), name: String(c.name || '').trim(), phone: String(c.phone || ''), owedCents: Math.max(0, due), pieces: [{ cents: due, day: r.issue_date || '' }] };
  }).filter((d) => d.owedCents > 0);
}
