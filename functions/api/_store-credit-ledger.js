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
 * avoir de ce numéro, à quinze minutes près.
 *
 * Un paiement par avoir n'appartient qu'à UNE vente : celle de son empreinte si elle
 * existe, sinon celle qui porte son numéro tel quel. Et rendu une fois, par une
 * annulation (`void:<paiement>`) ou par un remboursement de l'une ou de l'autre, il
 * n'est plus à rendre, quelle que soit la vente qui le demande. */
const TICKET_SLACK_MS = 15 * 60000;
const rowsOf = async (query) => (await query.all()).results || [];
/* Ce que ces remboursements (sale_audit.impact) ont remis sur chaque avoir. */
function creditReturned(refunds) {
  const out = new Map();
  for (const { impact } of refunds) {
    let to = [];
    try { to = JSON.parse(impact).allocations || []; } catch (_) { to = []; }
    for (const x of to) if (x && x.method === 'credit' && +x.amountCents > 0) out.set(x.creditId, (out.get(x.creditId) || 0) + +x.amountCents);
  }
  return out;
}
export async function creditPayments(env, merchant, saleId) {
  const id = String(saleId || '');
  const sale = await env.DB.prepare('SELECT ref, ts, method, payment_parts FROM sales WHERE merchant = ? AND id = ?').bind(merchant, id).first();
  const tail = (/^sale-ref-[0-9a-f]+-(.+)$/.exec(id) || [])[1] || '';
  const ref = sale && paidByCredit(sale) ? String(sale.ref || '') : '';
  const ts = Number(sale && sale.ts) || 0;
  const rows = await rowsOf(env.DB.prepare(
    `SELECT id, credit_id, code, amount_cents, ref_id FROM store_credit_events e
      WHERE merchant = ? AND action = 'redeem'
        AND (ref_id = ? OR (? <> '' AND substr(ref_id, -length(?)) = ?) OR (? <> '' AND ref_id = ? AND ABS(ts - ?) <= ?))
        AND NOT EXISTS (SELECT 1 FROM store_credit_events v WHERE v.merchant = e.merchant
          AND v.id IN ('void:' || e.id, 'void:' || e.merchant || ':' || ? || ':' || e.credit_id))`   // la seconde forme : avant le 25 déc.
  ).bind(merchant, id, tail, tail, tail, ref, ref, ts, TICKET_SLACK_MS, id));
  const print = (row) => serverSaleId(merchant, row.ref_id), own = (row) => row.ref_id === id || print(row) === id;
  /* Les autres ventes qui portent ce paiement, et ce que leurs remboursements ont déjà remis sur l'avoir. */
  const names = [...new Set(rows.flatMap((row) => [print(row), row.ref_id]))].filter((x) => x && x !== id).slice(0, 90);
  const others = names.length ? await rowsOf(env.DB.prepare(
    `SELECT s.id, a.impact, a.id AS refund FROM sales s LEFT JOIN sale_audit a ON a.merchant = s.merchant AND a.sale_id = s.id AND a.action = 'refund'
      WHERE s.merchant = ? AND s.id IN (${names.map(() => '?').join(',')})`).bind(merchant, ...names)) : [];
  const sold = new Set(others.map((row) => row.id)), gone = creditReturned(others);
  let alone = false;
  if (ref && rows.some((row) => !own(row) && row.ref_id === ref)) {
    const twins = await rowsOf(env.DB.prepare('SELECT id, method, payment_parts FROM sales WHERE merchant = ? AND ref = ? AND ABS(ts - ?) <= ?')
      .bind(merchant, ref, ts, 2 * TICKET_SLACK_MS));
    alone = twins.filter(paidByCredit).length === 1;
  }
  const byCredit = new Map();
  for (const row of rows) {
    if (print(row) !== id && (sold.has(print(row)) || (row.ref_id !== id && (sold.has(row.ref_id) || !alone || row.ref_id !== ref)))) continue;
    const seen = byCredit.get(row.credit_id) || { credit_id: row.credit_id, code: String(row.code || ''), cents: 0, events: [] };
    const paid = Math.round(Number(row.amount_cents) || 0), cents = paid - Math.min(paid, gone.get(row.credit_id) || 0);
    gone.set(row.credit_id, (gone.get(row.credit_id) || 0) - (paid - cents));
    if (!(cents > 0)) continue;
    seen.cents += cents; seen.events.push({ id: row.id, cents });
    if (String(row.code || '') < seen.code) seen.code = String(row.code || '');
    byCredit.set(row.credit_id, seen);
  }
  const mine = [...byCredit.values()].sort((a, b) => (a.code < b.code ? -1 : a.code > b.code ? 1 : a.credit_id < b.credit_id ? -1 : 1));
  return { rows: mine, seen: { sales: names, refunds: others.filter((row) => row.refund != null).length, voids: mine.flatMap((row) => row.events.map((e) => 'void:' + e.id)) } };
}
export const creditRedemptions = async (env, merchant, saleId) => (await creditPayments(env, merchant, saleId)).rows;
/* Ce que creditPayments a vu, relu au moment d'écrire, en tête des écritures d'avoir : si l'une de ces
   ventes a été remboursée depuis (`refunds`), ou l'un de ces paiements rendu par une annulation (`voids`),
   le lot tombe entier et personne n'est crédité deux fois. `action` est NOT NULL : la ligne ne peut
   qu'échouer. On redemande, et la lecture suivante dit ce qui reste à rendre. */
export function creditGuard(env, merchant, saleId, ts, { sales, refunds, voids = [] }) {
  return env.DB.prepare(
    `INSERT INTO sale_audit (merchant, sale_id, action, ts) SELECT ?, ?, NULL, ?
      WHERE (SELECT COUNT(*) FROM sale_audit WHERE merchant = ? AND action = 'refund' AND sale_id IN (SELECT value FROM json_each(?))) <> ?
         OR EXISTS (SELECT 1 FROM store_credit_events WHERE merchant = ? AND id IN (SELECT value FROM json_each(?)))`
  ).bind(merchant, saleId, ts, merchant, JSON.stringify(sales), refunds, merchant, JSON.stringify(voids));
}

/* Annuler une vente payée (en partie) par avoir rend l'avoir (audit du 26 nov. :
 * 400 MAD de crédit perdus par la cliente). Les écritures rejoignent le lot de
 * l'annulation et ne valent que si CETTE annulation a eu lieu (void_ts = voidTs).
 * Un avoir expiré reçoit la validité d'un avoir neuf, comme au remboursement
 * (sale/refund.js). Une lecture impossible est une erreur, jamais « rien à rendre ». */
export async function creditsToGiveBack(env, merchant, saleId) {
  /* Jamais plus que la part avoir que la vente elle-même a enregistrée : une
     consommation qui nomme ce ticket sans l'avoir payé ne se rembourse pas. Ni ce qu'un
     remboursement a déjà remis sur l'avoir (la console sort la vente AVEC ses remboursements). */
  let cap = 0, rows = [], refunds = [], seen = null;
  try {
    const sale = await env.DB.prepare(`SELECT s.method, s.amount_cents, s.payment_parts, r.gross_ticket_cents FROM sales s
      LEFT JOIN sale_receipts r ON r.merchant = s.merchant AND r.sale_id = s.id WHERE s.merchant = ? AND s.id = ?`).bind(merchant, saleId).first();
    let parts = null;
    try { parts = JSON.parse(sale && sale.payment_parts || 'null'); } catch (_) { parts = null; }
    if (Array.isArray(parts) && parts.length) cap = parts.reduce((n, x) => n + (x && isCreditMethod(x.method) ? Math.max(0, Math.round(Number(x.amountCents) || 0)) : 0), 0);
    else if (sale && isCreditMethod(String(sale.method || ''))) cap = Math.max(Math.round(Number(sale.amount_cents) || 0), Math.round(Number(sale.gross_ticket_cents) || 0));
    if (!cap) return [];
    ({ rows, seen } = await creditPayments(env, merchant, saleId));
    refunds = await rowsOf(env.DB.prepare("SELECT impact FROM sale_audit WHERE merchant = ? AND sale_id = ? AND action = 'refund'").bind(merchant, saleId));
  } catch (_) { throw new Error('store-credit-unavailable'); }
  const out = [], returned = creditReturned(refunds);
  for (const cents of returned.values()) cap -= cents;
  for (const row of rows) for (const paid of row.events) {
    const gone = Math.min(returned.get(row.credit_id) || 0, paid.cents), cents = Math.min(paid.cents - gone, cap);
    returned.set(row.credit_id, (returned.get(row.credit_id) || 0) - gone);
    if (!(cents > 0)) continue;
    cap -= cents;
    out.push({ eventId: 'void:' + paid.id, credit_id: row.credit_id, code: row.code, cents, refunds: refunds.length, seen });
  }
  return out;
}
/* Cette vente a déjà rendu un avoir, ou retiré une carte cadeau, en quittant les livres. */
export async function balanceMovedByVoid(env, merchant, saleId) {
  return !!(await env.DB.prepare("SELECT 1 FROM store_credit_events WHERE merchant = ? AND ref_id = ? AND substr(id, 1, 5) = 'void:' LIMIT 1").bind(merchant, saleId).first());
}
/* `refundsToo` : la console sort une vente AVEC ses remboursements, la garde compte donc aussi les siens.
   Une caisse n'annule pas une vente remboursée : son UPDATE le refuse déjà, avec une réponse claire. */
export async function voidCreditBackStatements(env, merchant, saleId, voidTs, actor, renewedUntil, refundsToo) {
  const back = await creditsToGiveBack(env, merchant, saleId), out = [];
  if (back.length) {
    const { sales, refunds } = back[0].seen;
    out.push(creditGuard(env, merchant, saleId, voidTs, refundsToo ? { sales: [saleId, ...sales], refunds: refunds + back[0].refunds } : { sales, refunds }));
  }
  for (const { eventId, credit_id, cents } of back) {
    out.push(env.DB.prepare(
      `UPDATE store_credits SET balance_cents = balance_cents + ?,
          status = CASE WHEN status = 'consumed' THEN 'active' ELSE status END,
          expires_ts = CASE WHEN expires_ts < ? THEN ? ELSE expires_ts END,
          updated_ts = ?, last_event_id = ?
        WHERE merchant = ? AND id = ? AND status IN ('active', 'consumed')
          AND EXISTS (SELECT 1 FROM sales WHERE merchant = ? AND id = ? AND void_ts = ?)
          AND NOT EXISTS (SELECT 1 FROM store_credit_events WHERE merchant = ? AND id = ?)`
    ).bind(cents, voidTs, renewedUntil, voidTs, eventId, merchant, credit_id, merchant, saleId, voidTs, merchant, eventId));
    out.push(env.DB.prepare(
      `INSERT OR IGNORE INTO store_credit_events
         (id, merchant, credit_id, code, action, amount_cents, balance_after_cents, ref_id, actor, detail, ts)
       SELECT ?, merchant, id, code, 'adjust', ?, balance_cents, ?, ?, 'Restauration annulation de vente', ?
         FROM store_credits WHERE merchant = ? AND id = ? AND last_event_id = ?`
    ).bind(eventId, cents, saleId, actor || '', voidTs, merchant, credit_id, eventId));
  }
  return out;
}
