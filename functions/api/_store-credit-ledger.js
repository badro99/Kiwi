// Ce que le serveur sait déjà avoir rendu sur UNE vente : remboursements
// (sale_audit, action = 'refund') et avoirs émis (store_credit_events,
// action = 'issue'). Trois routes en ont besoin pour la même raison : une vente
// ne peut pas être rendue deux fois.
//   · /api/sale/refund   : plafonne le remboursement à ce qui reste après les
//                          avoirs déjà émis ;
//   · /api/store-credits : plafonne l'avoir à ce qui reste après les
//                          remboursements déjà versés ;
//   · /api/sale/cancel   : refuse d'annuler une vente déjà (en partie) rendue,
//                          sinon la même somme sort deux fois des chiffres.
// Un underscore au début du nom : Cloudflare Pages n'en fait pas une route.

// Compatibility helper: migrations own store_credit_events.
export async function ensureCreditEvents(env) {
  return true;
}

/* Somme des avoirs émis sur la vente (en centimes), moins ce qu'un avoir annulé
 * a rendu : un avoir émis par erreur puis annulé ne retient plus le ticket (audit
 * du 26 nov.). Une lecture impossible reste une erreur, jamais un solde nul. */
export async function creditsIssuedCents(env, merchant, saleId) {
  try {
    const row = await env.DB.prepare(
      `SELECT COALESCE((SELECT SUM(amount_cents) FROM store_credit_events
        WHERE merchant = ? AND ref_id = ? AND action = 'issue'), 0) - COALESCE((SELECT SUM(MIN(c.amount_cents, i.amount_cents)) FROM store_credit_events c JOIN store_credit_events i ON i.credit_id = c.credit_id AND i.merchant = c.merchant AND i.action = 'issue' WHERE c.merchant = ? AND c.action = 'cancel' AND i.merchant = ? AND i.ref_id = ?), 0) AS c`
    ).bind(merchant, saleId, merchant, merchant, saleId).first();
    return Math.max(0, Math.round(Number(row && row.c) || 0));
  } catch (_) { throw new Error('store-credit-unavailable'); }
}

/* Somme des remboursements versés sur la vente (en centimes).
 * Le schéma minimum garantit amount_cents ; aucune erreur ne vaut zéro. */
export async function refundsIssuedCents(env, merchant, saleId) {
  try {
    const row = await env.DB.prepare(
      `SELECT COALESCE(SUM(COALESCE(amount_cents, amount * 100)), 0) AS c FROM sale_audit
        WHERE merchant = ? AND sale_id = ? AND action = 'refund'`
    ).bind(merchant, saleId).first();
    return Math.max(0, Math.round(Number(row && row.c) || 0));
  } catch (_) { throw new Error('store-credit-unavailable'); }
}

/* L'identifiant que le serveur garde pour un ticket de caisse : la même empreinte que
 * assets/live-link.js › stableId (store-credit-till-id-test.mjs compare les deux). */
export function serverSaleId(merchant, localId) {
  const source = String(localId || '');
  if (!source || source.startsWith('visit-')) return source.slice(0, 64);
  const seed = String(merchant || '') + '|' + source;
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) { h ^= seed.charCodeAt(i); h = Math.imul(h, 16777619); }
  return 'sale-ref-' + (h >>> 0).toString(16) + '-' + source.replace(/[^a-zA-Z0-9_-]/g, '').slice(-32);
}

const isCreditMethod = (m) => m === 'credit' || m === 'avoir';
function paidByCredit(sale) {
  let parts = null;
  try { parts = JSON.parse(sale && sale.payment_parts || 'null'); } catch (_) { parts = null; }
  return Array.isArray(parts) && parts.length ? parts.some((x) => x && isCreditMethod(x.method)) : isCreditMethod(String(sale && sale.method || ''));
}

/* Les avoirs qu'une vente a consommés, un par ligne : { credit_id, code, cents }.
 *
 * La caisse paie l'avoir AVANT d'enregistrer la vente : elle nomme donc SON ticket
 * (`sale-<uuid>`, ou le numéro imprimé pour les caisses d'avant le 26 nov.), jamais
 * l'identifiant du serveur. On comparait les deux tels quels : aucun des 14 paiements
 * par avoir en production ne retrouvait sa vente (25 déc. 2026), et l'annuler ou la
 * rembourser gardait l'argent de la cliente. On refait l'empreinte, qui est exacte. Le
 * numéro imprimé, lui, peut revenir : il ne vaut que pour la seule vente payée par
 * avoir de ce numéro, à quinze minutes près. */
const TICKET_SLACK_MS = 15 * 60000;
export async function creditRedemptions(env, merchant, saleId) {
  const id = String(saleId || '');
  const sale = await env.DB.prepare('SELECT ref, ts, method, payment_parts FROM sales WHERE merchant = ? AND id = ?').bind(merchant, id).first();
  const tail = (/^sale-ref-[0-9a-f]+-(.+)$/.exec(id) || [])[1] || '';
  const ref = sale && paidByCredit(sale) ? String(sale.ref || '') : '';
  const ts = Number(sale && sale.ts) || 0;
  const rows = (await env.DB.prepare(
    `SELECT credit_id, code, amount_cents, ref_id FROM store_credit_events
      WHERE merchant = ? AND action = 'redeem'
        AND (ref_id = ? OR (? <> '' AND substr(ref_id, -length(?)) = ?) OR (? <> '' AND ref_id = ? AND ABS(ts - ?) <= ?))`
  ).bind(merchant, id, tail, tail, tail, ref, ref, ts, TICKET_SLACK_MS).all()).results || [];
  const own = (row) => row.ref_id === id || serverSaleId(merchant, row.ref_id) === id;
  let alone = false;
  if (ref && rows.some((row) => !own(row) && row.ref_id === ref)) {
    const twins = (await env.DB.prepare('SELECT id, method, payment_parts FROM sales WHERE merchant = ? AND ref = ? AND ABS(ts - ?) <= ?')
      .bind(merchant, ref, ts, 2 * TICKET_SLACK_MS).all()).results || [];
    alone = twins.filter(paidByCredit).length === 1;
  }
  const byCredit = new Map();
  for (const row of rows) {
    if (!own(row) && !(alone && row.ref_id === ref)) continue;
    const seen = byCredit.get(row.credit_id) || { credit_id: row.credit_id, code: String(row.code || ''), cents: 0 };
    seen.cents += Math.round(Number(row.amount_cents) || 0);
    if (String(row.code || '') < seen.code) seen.code = String(row.code || '');
    byCredit.set(row.credit_id, seen);
  }
  return [...byCredit.values()].sort((a, b) => (a.code < b.code ? -1 : a.code > b.code ? 1 : a.credit_id < b.credit_id ? -1 : 1));
}

/* Annuler une vente payée (en partie) par avoir rend l'avoir (audit du 26 nov. :
 * 400 MAD de crédit perdus par la cliente). Les écritures rejoignent le lot de
 * l'annulation et ne valent que si CETTE annulation a eu lieu (void_ts = voidTs).
 * Un avoir expiré reçoit la validité d'un avoir neuf, comme au remboursement
 * (sale/refund.js). Une lecture impossible est une erreur, jamais « rien à rendre ». */
export async function voidCreditBackStatements(env, merchant, saleId, voidTs, actor, renewedUntil) {
  let rows;
  try { rows = await creditRedemptions(env, merchant, saleId); }
  catch (_) { throw new Error('store-credit-unavailable'); }
  /* Jamais plus que la part avoir que la vente elle-même a enregistrée : une
     consommation qui nomme ce ticket sans l'avoir payé ne se rembourse pas. */
  let cap = 0;
  try {
    const sale = await env.DB.prepare(`SELECT s.method, s.amount_cents, s.payment_parts, r.gross_ticket_cents FROM sales s
      LEFT JOIN sale_receipts r ON r.merchant = s.merchant AND r.sale_id = s.id WHERE s.merchant = ? AND s.id = ?`).bind(merchant, saleId).first();
    let parts = null;
    try { parts = JSON.parse(sale && sale.payment_parts || 'null'); } catch (_) { parts = null; }
    if (Array.isArray(parts) && parts.length) cap = parts.reduce((n, x) => n + (x && isCreditMethod(x.method) ? Math.max(0, Math.round(Number(x.amountCents) || 0)) : 0), 0);
    else if (sale && isCreditMethod(String(sale.method || ''))) cap = Math.max(Math.round(Number(sale.amount_cents) || 0), Math.round(Number(sale.gross_ticket_cents) || 0));
  } catch (_) { throw new Error('store-credit-unavailable'); }
  const out = [];
  for (const row of rows) {
    const cents = Math.min(Math.round(Number(row.cents) || 0), cap);
    if (!(cents > 0)) continue;
    cap -= cents;
    const eventId = `void:${merchant}:${saleId}:${row.credit_id}`;
    out.push(env.DB.prepare(
      `UPDATE store_credits SET balance_cents = balance_cents + ?,
          status = CASE WHEN status = 'consumed' THEN 'active' ELSE status END,
          expires_ts = CASE WHEN expires_ts < ? THEN ? ELSE expires_ts END,
          updated_ts = ?, last_event_id = ?
        WHERE merchant = ? AND id = ? AND status IN ('active', 'consumed')
          AND EXISTS (SELECT 1 FROM sales WHERE merchant = ? AND id = ? AND void_ts = ?)
          AND NOT EXISTS (SELECT 1 FROM store_credit_events WHERE merchant = ? AND id = ?)`
    ).bind(cents, voidTs, renewedUntil, voidTs, eventId, merchant, row.credit_id, merchant, saleId, voidTs, merchant, eventId));
    out.push(env.DB.prepare(
      `INSERT OR IGNORE INTO store_credit_events
         (id, merchant, credit_id, code, action, amount_cents, balance_after_cents, ref_id, actor, detail, ts)
       SELECT ?, merchant, id, code, 'adjust', ?, balance_cents, ?, ?, 'Restauration annulation de vente', ?
         FROM store_credits WHERE merchant = ? AND id = ? AND last_event_id = ?`
    ).bind(eventId, cents, saleId, actor || '', voidTs, merchant, row.credit_id, eventId));
  }
  return out;
}
