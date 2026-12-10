// POST /api/sale — record one real sale into Cloudflare D1.
//
// Runs behind the passcode gate (functions/_middleware.js): the caisse's
// same-origin fetch carries the kiwi_gate cookie, so unlocked devices reach it
// and outsiders don't. Free on the Cloudflare Pages + D1 tiers.
//
// Requires a D1 binding named DB (see wrangler.toml / docs/ops/LIVE_LINK.md). If the
// binding is missing the endpoint fails soft (503) so the app never breaks.

import { safeDetail } from './_safe-detail.js'; import { namesServiceVisit, replayVisit } from './_sale-visit-guards.js';
import { entitledMerchant, activeServiceEmployee, isTillFor, isOperator, readSession, readCookie, SESS_COOKIE, storeOwner, tillVerification, readEmployee } from '../auth/_lib.js';
import { storeSuspended, storeSubscriptionPending } from './_private.js';
import { settleServiceTable, serviceVisitGuard, tableKey, publishReceiptPrint } from './service/events.js';
import { quarantineGuard } from './_quarantine-guard.js';
import { tillRecheck } from './_till-recheck.js';
import { poke } from './_live.js';
import { settleCoveredOrders, staleVisitPayment, paymentVisit } from './_visit-cover.js';
import { splitVisitCheck, splitPartsPaid } from './_split-visit.js';
import { businessDate, merchantZone, merchantCutoff } from './_business-day.js';
import { validateRetailTenders, retailTenderMethod } from './_retail-tenders.js';
import { claimRetailBalance, confirmRetailBalance } from './_retail-balances.js';
import { fitBasket, basketMismatch, clockFlags, recordSaleFlag, stampSupplier, flagSaleDiscount, watchFormulas } from './_sale-truth.js';
import { stampSale } from './_sale-stamp.js';
import { saveDeliveryCard, cleanDeliveryCard } from './_delivery-card.js';
import { markStockHeld } from './_delivery-stock.js';
import { autoParcel } from './ozon/parcels.js';
import { exactMerchant } from './ozon/_lib.js';
import { sellerOf } from './_seller.js';

async function legacyPaymentId(merchant, legacyId, payment) {
  const input = JSON.stringify([merchant, legacyId, payment.ref, payment.ts,
    payment.amountCents, payment.method, payment.split || null]);
  const bytes = new TextEncoder().encode(input);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  const suffix = Array.from(new Uint8Array(digest).slice(0, 12), b => b.toString(16).padStart(2, '0')).join('');
  return legacyId.slice(0, 38) + '-' + suffix;
}

function orderNumber(ref) {
  const text = String(ref || '').trim();
  // A printed restaurant order number is a cross-device settlement key. A
  // general receipt label is not: two independent payments may share one.
  const match = text.match(/^(?:Table\s*\d+\s*#|(?:OP-)?#?)(\d+)$/i);
  return match ? match[1] : '';
}

/* ── QUI A ÉCRIT LA VENTE (sales.written_by) ────────────────────────────────
 * Lu dans l'identité AUTHENTIFIÉE de la requête, jamais dans le corps : l'id, le
 * canal et le libellé sont choisis par le client, et cette route ré-identifie
 * les paiements de table. Le Z d'une caisse (z-reconciliation.js) ne certifie
 * que les reçus 'till:<son appareil>'. Une caisse dont le navigateur porte aussi
 * une session de compte ou d'employé valide (tableau de bord ou app serveur
 * ouverts sur la même tablette) écrit 'shared:<appareil>' : on ne sait pas
 * quelle page a vendu, donc le Z n'en fera pas une alerte. */
async function writtenBy(request, env, merchant) {
  const secret = env && env.AUTH_SECRET;
  if (!secret) return null;
  let till = null, employee = null, session = null;
  try { till = await tillVerification(request, env, merchant); } catch (_) { till = null; }
  try { employee = await readEmployee(request, env); } catch (_) { employee = null; }
  try { session = await readSession(readCookie(request, SESS_COOKIE), secret); } catch (_) { session = null; }
  if (till && till.ok) {
    if (!till.deviceId) return 'till';
    return (employee || session ? 'shared:' : 'till:') + till.deviceId;
  }
  return employee && employee.merchant === merchant ? 'employee' : 'account';
}
/* sales.written_by vient de migrations/0010, sous le minimum de production (0016) :
 * l'auteur authentifié s'écrit toujours. */
async function recordSaleConflict(env, merchant, id, amountCents, method) {
  try {
    const at = Date.now();
    await env.DB.prepare(`INSERT INTO sale_sync_conflicts
      (merchant,sale_id,amount_cents,method,first_ts,updated_ts) VALUES(?,?,?,?,?,?)
      ON CONFLICT(merchant,sale_id) DO UPDATE SET updated_ts=excluded.updated_ts`)
      .bind(merchant, id, amountCents, method, at, at).run();
  } catch (_) { /* The rejected receipt remains in the device outbox. */ }
}
async function claimRestaurantBill(env, merchant, sessionId, number, day, id) {
  await env.DB.prepare(`INSERT OR IGNORE INTO sale_settlement_keys
    (merchant,session_id,order_number,business_day,sale_id,created_ts) VALUES(?,?,?,?,?,?)`)
    .bind(merchant, sessionId, number, day, id, Date.now()).run();
  return await env.DB.prepare(`SELECT sale_id FROM sale_settlement_keys
    WHERE merchant = ? AND session_id = ? AND order_number = ? AND business_day = ?`)
    .bind(merchant, sessionId, number, day).first();
}

const MAX_AMOUNT_CENTS = 20000000; // 200,000 MAD in centimes
const DISCOUNT_REASONS = new Set(['commercial', 'loyal-customer', 'kitchen-error', 'other']);

async function ensureReceiptSchema(env) {
  // Schema owned by migrations 0001–0010.
}

function json(obj, status) {
  return new Response(JSON.stringify(obj), {
    status: status || 200,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  });
}

export async function onRequestPost({ request, env, waitUntil, quarantineSettlement = '' }) {
  if (!env || !env.DB) return json({ error: 'no-db' }, 503);

  let b;
  try { b = await request.json(); } catch (_) { return json({ error: 'bad-json' }, 400); }

  const hasAmountCents = b && b.amountCents != null && Number.isFinite(Number(b.amountCents));
  const hasAmount = b && b.amount != null && Number.isFinite(Number(b.amount));

  if (!hasAmountCents && !hasAmount) {
    return json({ error: 'bad-amount' }, 400);
  }

  let amountCents = 0;
  if (hasAmountCents) {
    amountCents = Math.round(Number(b.amountCents));
  } else {
    // Legacy client passed float or integer dirhams (e.g. 12.50 or 13)
    const rawAmount = Number(b.amount);
    amountCents = Math.round(rawAmount * 100);
  }

  // If both provided, verify they agree within rounding tolerance (<= 50 cents).
  // LOAD-BEARING: Must remain strict `> 50`, never `>= 50`. A .50 MAD sale (e.g. 12.50 MAD = 1250 cents)
  // sends rounded amount: 13 (1300 cents), giving an exact difference of 50. Changing to `>=`
  // produces a terminal 400 that permanently drops every half-dirham sale in the outbox.
  if (hasAmountCents && hasAmount) {
    const rawFromAmount = Math.round(Number(b.amount) * 100);
    if (Math.abs(amountCents - rawFromAmount) > 50) {
      return json({ error: 'bad-amount' }, 400);
    }
  }

  // Legacy whole dirham column value (rounded for backward-compatibility)
  const amount = Math.round(amountCents / 100);
  const settlementKind = String((b && b.settlementKind) || '').slice(0, 24);
  const complimentary = settlementKind === 'complimentary', zeroPriced = complimentary && b.zeroPriced === true; // plat à 0 MAD sur la carte (Repas Staff, Blue Tacos) : offert sur code responsable, brut = remise = 0, chaque ligne à 0
  /* ── LA VENTE RÉGLÉE ENTIÈREMENT EN AVOIR ─────────────────────────────────
   * Elle ne fait entrer AUCUN argent : la recette a été comptée le jour où
   * l'avoir a été émis, et la recompter ici doublerait le chiffre d'affaires.
   * Le montant est donc bien zéro, et il doit le rester. Mais la marchandise,
   * elle, est sortie du magasin — et comme un montant nul était refusé, le
   * serveur n'apprenait jamais l'existence du panier. La patronne ne pouvait
   * pas savoir quels articles étaient partis. On accepte donc la vente à zéro
   * quand elle DIT ce qui l'a réglée, avec le montant d'avoir consommé et ses
   * lignes : zéro dirham de recette, un panier de vérité. */
  const storeCredit = settlementKind === 'store-credit';
  const consignment = settlementKind === 'consignment';
  const receivable = settlementKind === 'receivable';
  const creditAmountCents = Math.round(Number((b && b.creditAmountCents) || 0));

  const hasTicketAmount = b && b.ticketAmountCents != null;
  const ticketAmountCents = hasTicketAmount ? Math.round(Number(b.ticketAmountCents)) : null;
  const consignedAmountCents = hasTicketAmount ? Math.round(Number(b.consignedAmountCents || 0)) : 0;
  if (ticketAmountCents !== null && (!Number.isSafeInteger(ticketAmountCents) || ticketAmountCents <= 0   // non nul exactement quand hasTicketAmount
      || ticketAmountCents > MAX_AMOUNT_CENTS || !Number.isSafeInteger(consignedAmountCents)
      || consignedAmountCents < 0 || consignedAmountCents > ticketAmountCents)) {
    return json({ error: 'bad-ticket-amount' }, 400);
  }

  // Zero is legal only when the settlement explicitly explains why no revenue
  // entered this ledger: gift, store credit, consignment, or receivable.
  if (amountCents < 0 || amountCents > MAX_AMOUNT_CENTS
    || (amountCents === 0 && !complimentary && !storeCredit && !consignment && !receivable)
    || (settlementKind && !complimentary && !storeCredit && !consignment && !receivable)) {
    return json({ error: 'bad-amount' }, 400);
  }
  if (storeCredit && (amountCents !== 0
    || !Number.isSafeInteger(creditAmountCents) || creditAmountCents <= 0 || creditAmountCents > MAX_AMOUNT_CENTS
    || !Array.isArray(b && b.lines) || !b.lines.length)) {
    return json({ error: 'bad-store-credit-settlement' }, 400);
  }
  if (consignment && (amountCents !== 0 || !hasTicketAmount
      || consignedAmountCents !== ticketAmountCents || !Array.isArray(b && b.lines) || !b.lines.length)) {
    return json({ error: 'bad-consignment-settlement' }, 400);
  }
  if (receivable && (amountCents !== 0 || !hasTicketAmount
      || !Array.isArray(b && b.lines) || !b.lines.length)) {
    return json({ error: 'bad-receivable-settlement' }, 400);
  }

  const hasDiscount = b && (b.grossAmountCents != null || b.discountAmountCents != null || b.discountReason != null || b.actorId != null);
  let grossAmountCents = null, discountAmountCents = null, discountReason = null, discountActorId = null;
  if (hasDiscount) {
    grossAmountCents = Math.round(Number(b.grossAmountCents));
    discountAmountCents = Math.round(Number(b.discountAmountCents));
    discountReason = String(b.discountReason || '');
    discountActorId = String(b.actorId || '').slice(0, 96);
    if (!Number.isFinite(grossAmountCents) || !Number.isFinite(discountAmountCents)
      || (zeroPriced ? grossAmountCents !== 0 || discountAmountCents !== 0 : grossAmountCents <= 0 || grossAmountCents > MAX_AMOUNT_CENTS
        || discountAmountCents <= 0 || discountAmountCents > grossAmountCents)
      || grossAmountCents - discountAmountCents !== amountCents) return json({ error: 'bad-discount-amount' }, 400);
    if (!DISCOUNT_REASONS.has(discountReason)) return json({ error: 'bad-discount-reason' }, 400);
    if (!/^[A-Za-z0-9:_-]{1,96}$/.test(discountActorId) || /^\d{4}$/.test(discountActorId)) return json({ error: 'bad-discount-actor' }, 400);
  }
  if (complimentary && (!hasDiscount || amountCents !== 0
    || grossAmountCents !== discountAmountCents)) {
    return json({ error: 'bad-complimentary-settlement' }, 400);
  }

  // A sale MUST name its store. The old fallback to a literal 'default' bucket
  // meant every device whose identity had not resolved yet wrote into one shared
  // tenant — which any other unresolved device then read back as its own (see the
  // tenant-scoping note in feed.js). Refusing is strictly safer than mis-filing:
  // an unattributed sale in a shared bucket is unrecoverable, a 400 is visible.
  const asked = String((b && b.merchant) || '').slice(0, 64);
  if (!asked) return json({ error: 'no-merchant' }, 400);

  /* …and it must be a store this caller is actually entitled to. Until now the
   * slug was taken from the body and never checked, so anyone past the gate
   * could inject revenue into any merchant's books — and there is no delete
   * path to undo it. The rule is feed.js's, now shared (auth/_lib.js). A paired
   * till writes to the store it was bound to; a signed-in merchant to its own,
   * whatever the body claimed. */
  /* A clocked-in service employee may settle a table from the employee app.
   * `allowEmployee` is deliberately backed by activeServiceEmployee(): the
   * signed employee cookie alone is not enough, and an off-shift waiter still
   * cannot write money into the ledger. */
  let merchant = await entitledMerchant(request, env, asked, { allowTill: true, allowEmployee: true }); if (asked && merchant !== asked) merchant = '';   // une vente qui nomme sa boutique ne retombe jamais sur celle du compte
  if (!merchant) {
    /* Un refus et une panne ne se disent pas de la même façon. La caisse lit un
     * 403 comme « cet appareil n'est plus la caisse de ce magasin » : elle
     * affiche « Appairage à vérifier » et cesse d'espérer. Si la seule chose qui
     * a échoué est la LECTURE du millésime de révocation, rien ne prouve un
     * dépairage — c'est une indisponibilité, elle doit se dire 503, et le
     * comptoir la retente tout seul. La vente reste en file dans les deux cas,
     * mais seul le 503 se répare sans que personne ne touche à la tablette. */
    const again = await tillRecheck(request, env, asked);
    if (again.response) return again.response;
    if (!(merchant = again.merchant)) return json({ error: 'forbidden-merchant' }, 403);
  }

  /* A waiter payment names its table. That turns this endpoint from a generic
   * ledger append into the single settlement boundary: only an on-shift floor
   * employee, paired till, or authorized store owner/operator may use it, and
   * success will also close the table/session below. */
  const employeeTable = String((b && b.table) || '').trim().replace(/^table\s*/i, '').replace(/^t(?=\d+$)/i, '').slice(0, 32);
  let employee = null;
  if (namesServiceVisit(b, employeeTable)) {   // _sale-visit-guards.js
    /* A browser may still carry an employee cookie after that person pauses or
     * clocks out. On a physical paired till, that stale secondary identity must
     * not outrank the till's own authorization: doing so rejected every table
     * payment as `employee-on-pause`, while counter/boutique sales (no table)
     * continued normally. Check the strongest device proof first. */
    const isTill = await isTillFor(request, env, merchant);
    if (!isTill) {
      employee = await activeServiceEmployee(request, env, merchant);
      if (!employee) {
        let isOwnerOrOp = false;
        const sess = await readSession(readCookie(request, SESS_COOKIE), env && env.AUTH_SECRET);
        if (sess && sess.aid) {
          isOwnerOrOp = (await storeOwner(env, merchant)) === sess.aid;
        }
        if (!isOwnerOrOp) {
          isOwnerOrOp = await isOperator(request, env);
        }
        if (!isOwnerOrOp) return json({ error: 'on-shift-service-required' }, 403);
      } else if (employee.attendance && employee.attendance.pauseTs) {
        return json({ error: 'employee-on-pause' }, 403);
      }
    }
  }
  /* God mode › « Encaissement par les serveurs ». Coupé, seul le téléphone
     serveur est refusé : la caisse et le propriétaire encaissent comme avant. */
  if (employee && await serverPaymentsOff(env, merchant)) return json({ error: 'server-payments-off' }, 403);

  /* A visit links the payment to its table; it is never the payment key. */
  const rawSession = String((b && b.session) || '').trim().slice(0, 64);
  /* Older local split flows wrote `flow-*` into the queued sale as if it were
     a server table visit. Recover only that unmistakable client token when the
     payload is explicitly a takeaway split. Any real-looking server session
     remains strict and still returns table-session-missing when absent. */
  const localSplitSession = b && b.channel === 'takeaway' && b.split
    && /^flow-[a-z0-9-]+$/i.test(rawSession);
  const requestedSession = localSplitSession ? '' : rawSession;
  const split = b && b.split;
  if (split != null && (!split
    || !Number.isInteger(split.index) || !Number.isInteger(split.count)
    || split.count < 1 || split.count > 50 || split.index < 0 || split.index >= split.count)) {
    return json({ error: 'bad-split' }, 400);
  }
  if (split && split.flowId != null && !/^[A-Za-z0-9_-]{8,64}$/.test(String(split.flowId))) {
    return json({ error: 'bad-split-flow' }, 400);
  }
  const splitFlowId = split && /^[A-Za-z0-9_-]{8,64}$/.test(String(split.flowId || ''))
    ? String(split.flowId) : '';

  let serviceSession = null;
  const phonePayment = !!(employee || b.surface === 'serveur');
  let visitLinkWarning = '';
  const paymentTsForVisit = (() => {
    const t = Number(b && b.ts);
    return Number.isFinite(t) && t > 0 && t <= Date.now() + 86400000 ? t : Date.now();
  })();
  if (requestedSession || employeeTable) {
    try {
      serviceSession = await paymentVisit(env, merchant, { requestedSession, table: employeeTable, paymentTs: paymentTsForVisit });
    } catch (_) { return json({ error: 'visit-lookup-unavailable' }, 503); }
    if (requestedSession && (!serviceSession || !serviceSession.id)) {
      visitLinkWarning ||= 'table-session-missing';
    }
    if (!serviceSession || !serviceSession.id) {
      if (employee) visitLinkWarning ||= 'open-service-session-missing';
    } else if (employeeTable && tableKey(serviceSession.table_no) !== employeeTable) {
      visitLinkWarning = 'service-session-table-mismatch';
      serviceSession = null; // Never close or pay orders on a different table.
    }
    /* Caisse persists its local receipt and closes the visit in parallel. The
       close request may arrive first; a closed visit must therefore still be
       allowed to write its deterministic sale row. INSERT OR IGNORE below is
       the arbiter, so a later replay remains one row. */
    if (employee && serviceSession && serviceSession.status === 'open') {
      let sent = null;
      try {
        sent = await env.DB.prepare(
          `SELECT id FROM orders WHERE merchant = ? AND session_id = ? AND paid_ts IS NULL LIMIT 1`
        ).bind(merchant, serviceSession.id).first();
      } catch (err) {
        return json({ error: 'visit-order-lookup-unavailable' }, 503);
      }
      if (serviceSession && (!sent || !sent.id)) {
        visitLinkWarning = 'send-order-before-payment';
        serviceSession = null; // Keep the financial receipt, not the unsafe table link.
      }
    }
  }

  /* Un établissement suspendu n'encaisse plus. C'est le seul endroit où la
   * suspension doit vraiment mordre : tout le reste est confort, ceci est la
   * caisse. La caisse garde sa file locale et retentera — rien n'est perdu, la
   * boutique rouvre avec sa journée à la réactivation. */
  if (await storeSuspended(env, merchant)) {
    return json({ error: 'store-suspended', merchant }, 423);
  }
  if (await storeSubscriptionPending(env, merchant)) {
    return json({ error: 'subscription-required', merchant }, 402);
  }
  const method = String((b && b.method) || 'cash').slice(0, 16);
  const paymentParts = validateRetailTenders(b && b.paymentParts, amountCents,
    ticketAmountCents, consignedAmountCents);
  if (paymentParts === false || (paymentParts && method !== retailTenderMethod(paymentParts))) {
    return json({ error: 'bad-payment-parts' }, 400);
  }
  /* « Compte client » : the only debt a receipt may carry is one written into an
     open note for a named customer (retail_balances). Without that note the sum
     would be owed by nobody, and no screen could ever collect it. */
  if (paymentParts && paymentParts.some((p) => p.method === 'compte')
      && !(b.retailBalance && b.retailBalance.stage === 'open' && receivable && amountCents === 0
        && paymentParts.length === 1)) {
    return json({ error: 'bad-account-settlement' }, 400);
  }
  /* Le pourboire, à côté de la vente et jamais dedans : `amount` reste le
     chiffre d'affaires. Facultatif ; quand il est là, un entier de centimes de
     0 au montant de la vente, sinon la vente est refusée (§10.26) : un
     pourboire illisible n'est plus avalé en silence. 0 ⇒ aucun pourboire. */
  let tipCents = 0;
  if (b && b.tipCents != null) {
    const tipRaw = Number(b.tipCents);
    /* Depuis la vague Q, `amount` ne contient plus le pourboire (salon, spa) :
       un pourboire plus grand qu'une petite prestation est réel, et le refuser
       laissait la vente bloquée sur la caisse. Plafond : le montant de la vente
       plus 200 MAD. Un pourboire hors de proportion avec une vente minuscule
       (1 MAD de vente, 1 000 de pourboire) ne passe pas : le pourboire ne
       compte pas en chiffre d'affaires, il serait donc moins visible. */
    if (!Number.isSafeInteger(tipRaw) || tipRaw < 0 || tipRaw > amountCents + 20000) return json({ error: 'bad-tip' }, 400);
    tipCents = tipRaw;
  }
  const label = String((b && b.label) || 'Vente').slice(0, 80);
  const ref = String((b && b.ref) || '').slice(0, 40);
  const channel = String((b && b.channel) || '').toLowerCase().replace(/[^a-z]/g, '').slice(0, 24);
  const rawTs = Number(b && b.ts);
  // A broken device clock must not create a sale dated years in the future,
  // which would poison daily reports indefinitely. Old offline sales remain
  // valid; only non-finite/non-positive/future values are normalised.
  const now = Date.now();
  const ts = Number.isFinite(rawTs) && rawTs > 0 && rawTs <= now + 86400000 ? rawTs : now;

  // The row id is the caller's idempotency key. A till that loses WiFi mid-POST
  // cannot know whether the sale landed, so it retries from its offline queue —
  // and with a server-invented id every retry would have written the day's
  // takings twice. The client now sends a stable id per sale (see the queue in
  // assets/live-link.js) and INSERT OR IGNORE makes the retry a no-op. Callers
  // that send no id keep the old behaviour: a fresh row every time.
  // A stale client-supplied visit is never a verified relationship. Its
  // absence must not prevent the already-paid receipt entering the ledger.
  const effectiveSessionId = (serviceSession && serviceSession.id) || '';
  const legacyBase = effectiveSessionId
    ? 'visit-' + String(effectiveSessionId).replace(/[^A-Za-z0-9_-]/g, '').slice(0, 52) + '-emp' : '';
  const legacySplit = split && effectiveSessionId
    ? 'visit-' + String(effectiveSessionId).replace(/[^A-Za-z0-9_-]/g, '').slice(0, 40) + '-split-' + split.index + '-emp' : '';
  const splitIds = split && effectiveSessionId && !splitFlowId
    ? Array.from({ length: split.count }, (_, i) => 'visit-' + String(effectiveSessionId).replace(/[^A-Za-z0-9_-]/g, '').slice(0, 40) + '-split-' + i + '-emp') : [];
  const suppliedId = String((b && b.id) || '').slice(0, 64); if (/^chq(?:bounce|back)-/i.test(suppliedId)) return json({ error: 'reserved-id' }, 400); if (/^hist:/i.test(suppliedId) || channel === 'historique') return json({ error: 'reserved-id' }, 400); if (/^shp:/i.test(suppliedId)) return json({ error: 'reserved-id' }, 400); // préfixes du portefeuille de chèques ; hist:/historique = /api/past-sales seulement ; shp: = les commandes Shopify (CodeRabbit GPT 239)
  const requestedId = splitIds.length ? legacySplit : (suppliedId || legacyBase || ('sale-' + ts + '-' + Math.random().toString(36).slice(2, 8)));
  const isLegacyVisitId = requestedId === legacyBase || requestedId === legacySplit;
  const custody = await quarantineGuard(env, merchant, suppliedId || requestedId, quarantineSettlement);
  if (custody.response) return custody.response;
  let id = requestedId;
  if (isLegacyVisitId) {
    // Deployed tills already have visit-keyed debts. Never mutate their queued
    // payload. Map it to a permanent per-payment key on the server instead.
    let anchor = null;
    try { anchor = await env.DB.prepare(
      'SELECT amount, amount_cents, method, ref, ts FROM sales WHERE merchant = ? AND id = ? LIMIT 1'
    ).bind(merchant, requestedId).first(); }
    catch (error) { return json({ error: 'db-verification-failed', detail: safeDetail('sale', error) }, 503); }
    const sameAnchor = anchor && (anchor.amount_cents != null ? Number(anchor.amount_cents) : Number(anchor.amount) * 100) === amountCents
      && String(anchor.method || '') === method && String(anchor.ref || '') === ref
      && (Number(anchor.ts) === ts || (!ref && (split && !splitFlowId || !Number.isFinite(rawTs))));
    id = sameAnchor || (!anchor && (!suppliedId || suppliedId !== requestedId))
      ? requestedId : await legacyPaymentId(merchant, requestedId,
      { ref, ts: Number.isFinite(rawTs) && rawTs > 0 ? rawTs : ts, amountCents, method, split });
  }

  /* The basket. Validated and re-serialised here rather than trusted: this is
   * client-supplied JSON going into a column the dashboard and the assistant
   * both read, so it gets the same treatment as every other field — bounded
   * length, bounded count, coerced types. A malformed or oversized basket
   * costs the line detail, never the sale. */
  let lines = null, basketRows = null, basketFolded = false, basketAllZero = false;
  try {
    const raw = b && b.lines;
    if (Array.isArray(raw) && raw.length) {
      /* `c` = la catégorie du produit AU MOMENT DE LA VENTE, telle que la
       * caisse la connaissait. Elle est facultative et le rapport journalier
       * sait s'en passer (il repêche la catégorie dans le catalogue actuel, par
       * nom) — mais le repêchage se trompe dès que le commerçant renomme un
       * rayon, déplace un produit ou le supprime. Deux mois plus tard, le
       * rapport d'une journée passée reclasserait ses ventes selon un catalogue
       * qui n'existait pas ce jour-là. Stockée avec la ligne, la catégorie est
       * datée comme le reste du ticket et ne bouge plus.
       *
       * Vide si absente, jamais inventée : le rapport distingue « pas de
       * catégorie connue » de « catégorie Divers », et ne prétend pas classer
       * l'historique écrit avant cette ligne. */
      /* An older till sends every line; keep 39 and fold the rest into one
       * « N autres articles » line, as pos-sale.js foldLines does, so the
       * stored ticket keeps all of its money instead of losing lines 41+. */
      const tail = raw.length > 40 ? raw.slice(39) : [];
      const kept = tail.length ? raw.slice(0, 39).concat([{
        n: tail.length + ' autres articles',
        q: tail.reduce((n, l) => n + Math.max(0, Math.min(1000000, Number(l && (l.q ?? l.qty ?? l.quantity)) || 0)), 0),
        t: tail.reduce((n, l) => n + Math.round(Math.max(0, Math.min(100000000, Number(l && (l.t ?? l.total)) || 0)) * 100), 0) / 100,
      }]) : raw;
      const clean = kept.map((l) => {
        const qty = Math.round(Math.max(0, Math.min(1000000,
          Number(l && (l.q ?? l.qty ?? l.quantity)) || 0)) * 1000) / 1000;
        const o = {
          n: String((l && (l.n ?? l.name)) || 'Article').slice(0, 60),
          q: qty,
          t: Math.round(Math.max(0, Math.min(100000000,
            Number(l && (l.t ?? l.total)) || 0)) * 100) / 100,
        };
        const c = String((l && (l.c ?? l.cat ?? l.category)) || '').slice(0, 40);
        if (c) o.c = c;
        const baseName = String((l && (l.bn ?? l.baseName)) || '').slice(0, 60);
        if (baseName) o.bn = baseName;
        /* Sale-line v2.  Names remain snapshots for receipts and old reports;
         * these stable identifiers are what stock, recipe and margin engines
         * need in order to avoid guessing against today's catalogue. */
        const itemId = String((l && (l.i ?? l.itemId ?? l.item_id ?? l.id)) || '').slice(0, 80);
        const variantId = String((l && (l.v ?? l.variantId ?? l.variant_id)) || '').slice(0, 80);
        const unit = String((l && (l.u ?? l.unit)) || '').slice(0, 24);
        const kind = String((l && (l.kd ?? l.kind)) || '').slice(0, 24);
        const recipeVersion = String((l && (l.r ?? l.recipeVersionId ?? l.recipe_version_id)) || '').slice(0, 80);
        if (itemId) o.i = itemId;
        if (variantId) o.v = variantId;
        if (unit) o.u = unit; stampSupplier(o, l); // + `sp` (fournisseur), _sale-truth.js
        if (kind) o.kd = kind;
        if (recipeVersion) o.r = recipeVersion;

        const rawFormulaChoices = l && (l.fc ?? l.formulaChoices);
        if (Array.isArray(rawFormulaChoices)) {
          const formulaChoices = rawFormulaChoices.slice(0, 30).map((choice) => {
            const fc = {
              n: String((choice && (choice.n ?? choice.name)) || 'Choix').slice(0, 60),
              q: Math.round(Math.max(0, Math.min(1000000,
                Number(choice && (choice.q ?? choice.qty)) || 1)) * 1000) / 1000 || 1,
              t: Math.round(Math.max(0, Math.min(100000000,
                Number(choice && (choice.t ?? choice.total)) || 0)) * 100) / 100,
            };
            /* L'identifiant du plat choisi : sans lui, une formule ne sort
             * aucun ingrédient sur la caisse qui relit la vente. fitBasket
             * retire `fc` en entier quand le panier déborde. */
            const choiceId = String((choice && (choice.i ?? choice.itemId)) || '').slice(0, 80);
            if (choiceId) fc.i = choiceId;
            return fc;
          });
          if (formulaChoices.length) o.fc = formulaChoices;
        }

        const rawCost = Number(l && (l.k ?? l.unitCost ?? l.unit_cost));
        if (Number.isFinite(rawCost) && rawCost >= 0 && rawCost <= 10000000) {
          o.k = Math.round(rawCost * 100) / 100;
        }

        /* Options are deliberately a small list of stable id + quantity
         * deltas.  Free-form notes and photos do not belong in the financial
         * sale row and would make the offline queue unbounded. */
        const rawOptions = l && (l.o ?? l.options ?? l.optionDeltas ?? l.option_deltas);
        if (Array.isArray(rawOptions)) {
          const options = rawOptions.slice(0, 16).map((x) => {
            if (typeof x === 'string') return { i: x.slice(0, 80), q: 1 };
            const id = String((x && (x.i ?? x.id ?? x.itemId)) || '').slice(0, 80);
            const oq = Math.round(Math.max(-1000000, Math.min(1000000,
              Number(x && (x.q ?? x.qty ?? x.quantity)) || 0)) * 1000) / 1000;
            return id ? { i: id, q: oq || 1 } : null;
          }).filter(Boolean);
          if (options.length) o.o = options;
        }
        /* The menu promotion that set this line's price (assets/menu-promos.js):
         * its id, its name as shown that day, and what the line would have
         * cost at the regular price. Reporting only; the amount stays the
         * line total above. */
        const rawPromo = l && (l.pm ?? l.promo);
        if (rawPromo && typeof rawPromo === 'object') {
          const pi = String(rawPromo.i ?? rawPromo.id ?? '').slice(0, 40);
          const full = Math.round(Math.max(0, Math.min(100000000, Number(rawPromo.f ?? rawPromo.full) || 0)) * 100) / 100;
          if (pi && full >= o.t) o.pm = { i: pi, n: String(rawPromo.n ?? rawPromo.name ?? '').slice(0, 60), f: full };
        }
        /* « Offert » : article donné au client, total 0, `of` = son prix
         * unitaire d'origine (MAD). Reporting seulement, comme `pm`. */
        const offered = Math.round(Math.max(0, Math.min(100000000, Number(l && (l.of ?? l.offered)) || 0)) * 100) / 100;
        if (offered > 0 && o.t === 0) o.of = offered;
        return o;
      }).filter((l) => l.q > 0); basketAllZero = clean.length > 0 && clean.every((l) => l.t === 0);
      if (clean.length) {
        /* Un panier trop gros est réduit (détail facultatif retiré, queue
         * repliée en « N autres articles » qui garde chaque centime), jamais
         * jeté : un `lines = null` laissait le chiffre d'affaires sans panier
         * et sans que personne le sache. */
        const fit = fitBasket(clean);
        lines = fit.text;
        basketRows = fit.rows;
        basketFolded = fit.folded;
      }
    }
  } catch (_) { lines = null; }
  if (complimentary && (!lines || method !== 'complimentary' || (zeroPriced && !basketAllZero))) {
    return json({ error: 'bad-complimentary-settlement' }, 400);
  }

  let linesMode = 'stored';
  let stored = false;

  // Une part du même flux a une seule clé, même depuis deux téléphones.
  if (splitFlowId) {
    try {
      const claim = await claimRestaurantBill(env, merchant, 'split',
        'split:' + splitFlowId + ':' + split.index, '', id);
      if (!claim || !claim.sale_id) return json({ error: 'settlement-key-unavailable' }, 503);
      id = claim.sale_id;
    } catch (_) { return json({ error: 'settlement-key-unavailable' }, 503); }
  }

  // A 503 keeps the same sale in the till outbox, including its tip.
  async function persistTip(saleId) {
    if (!tipCents) return null;
    try {
      await env.DB.prepare('UPDATE sales SET tip_cents = ? WHERE merchant = ? AND id = ? AND tip_cents IS NULL')
        .bind(tipCents, merchant, saleId).run();
      const saved = await env.DB.prepare('SELECT tip_cents FROM sales WHERE merchant = ? AND id = ?')
        .bind(merchant, saleId).first();
      if (!saved || saved.tip_cents == null) throw new Error('tip-not-persisted');
      // An earlier, different tip already stands on this sale and wins (the UPDATE
      // only fills an empty tip). Retrying can never change it, so do not 503.
      if (Number(saved.tip_cents) !== tipCents) return null;
    } catch (error) {
      return json({ error: 'tip-write-failed', tipRecorded: false, detail: safeDetail('sale', error), id: saleId }, 503);
    }
    return null;
  }

  // ── IDEMPOTENCY VS CONFLICT CHECK ─────────────────────────────────────────
  // A replay of the exact same financial transaction is safe and idempotent.
  // But a retry claiming the same unique sale ID with conflicting money or
  // method is rejected to prevent silent ledger corruption.
  let existing = null;
  let preflightError = null;
  try {
    existing = await env.DB.prepare(
      'SELECT id, amount, amount_cents, method, session_id FROM sales WHERE id = ? AND merchant = ? LIMIT 1'
    ).bind(id, merchant).first();
  } catch (err) {
    preflightError = err;
  }
  if (preflightError) {
    return json({
      error: 'db-verification-failed',
      detail: safeDetail('sale', preflightError),
      id,
    }, 503);
  }
  if (existing && existing.id) {
    const existingCents = existing.amount_cents != null
      ? Math.round(Number(existing.amount_cents))
      : Math.round(Number(existing.amount || 0) * 100);
    const existingMethod = String(existing.method || '');
    if (existingCents !== amountCents || existingMethod !== method) {
      await recordSaleConflict(env, merchant, id, amountCents, method);
      return json({
        error: 'sale-conflict',
        detail: 'conflicting-financial-data',
        id: id,
        expected: { amountCents: existingCents, method: existingMethod },
        received: { amountCents, method },
      }, 409);
    }
    stored = true; serviceSession = replayVisit(existing, serviceSession);   // un rejeu ne solde que SA visite (_sale-visit-guards.js)
  }
  /* A stale screen paying a visit already settled is refused and nothing is
     written: the phone on any settled visit, the till only when other sales
     already cover the bill (functions/api/_visit-cover.js; a split part paid on
     another visit: _split-visit.js). A replay of a stored sale is never refused. */
  if (!stored && requestedSession) {
    const refused = await staleVisitPayment(env, merchant, serviceSession, employeeTable, phonePayment ? null : { id, amountCents, method, split: !!split, lines: b.lines });
    if (refused) return json(refused.body, refused.status);
  }
  const splitVisit = await splitVisitCheck(env, merchant, { splitFlowId, sessionId: effectiveSessionId, stored, table: employeeTable });
  if (splitVisit.refusal) return json(splitVisit.refusal.body, splitVisit.refusal.status);

  /* SAME SETTLEMENT, DIFFERENT ID. The id above is derived from the table
     visit when the till names a table without a session, so a replay after
     the visit closed (or after the table reopened) arrives with another id.
     The receipt reference, the exact millisecond, the amount and the basket
     together identify one payment; a second row with all four is a replay,
     not a sale. Split parts legitimately share all four and are excluded.
     A failed lookup changes nothing: the insert below still decides. */
  if (!stored && !split && !b.retailBalance && ref && !(employeeTable && orderNumber(ref))) {
    let sameSettlement = null;
    try {
      sameSettlement = await env.DB.prepare(
        `SELECT id FROM sales
          WHERE merchant = ? AND ts = ? AND ref = ? AND amount_cents = ? AND lines IS ?
            AND void_ts IS NULL AND id <> ? AND id NOT LIKE '%-split-%'
          LIMIT 1`
      ).bind(merchant, ts, ref, amountCents, lines, id).first();
    } catch (_) { sameSettlement = null; }
    if (sameSettlement && sameSettlement.id) {
      return (await persistTip(sameSettlement.id)) || json({ ok: true, id: sameSettlement.id, duplicateOf: sameSettlement.id, requestedId: id, stored: true });
    }
  }

  // A waiter and a till can both submit the same printed bill under distinct
  // IDs. The bill number plus the short concurrent settlement window catches
  // that race without merging a later party or a different receipt on one visit.
  if (!stored && !split && !b.retailBalance && !employeeTable && orderNumber(ref)) {
    let candidates = [];
    try { candidates = (await env.DB.prepare(
      'SELECT id, ref FROM sales WHERE merchant = ? AND amount_cents = ? AND method = ? AND ts BETWEEN ? AND ? AND void_ts IS NULL LIMIT 30'
    ).bind(merchant, amountCents, method, ts - 10000, ts + 10000).all()).results || []; }
    catch (_) { /* old schema: exact-replay guard above still applies */ }
    const duplicate = candidates.find(row => row.id !== id && orderNumber(row.ref) === orderNumber(ref));
    if (duplicate) return (await persistTip(duplicate.id)) || json({ ok: true, id: duplicate.id, duplicateOf: duplicate.id, requestedId: id, stored: true });
  }

  if (!stored && !split && !b.retailBalance && !ref && effectiveSessionId) {
    try {
      const duplicate = await env.DB.prepare(
        `SELECT id FROM sales WHERE merchant = ? AND session_id = ? AND (ref IS NULL OR ref = '')
          AND amount_cents = ? AND method = ? AND ts BETWEEN ? AND ? AND void_ts IS NULL LIMIT 1`
      ).bind(merchant, effectiveSessionId, amountCents, method, ts - 10000, ts + 10000).first();
      if (duplicate) return (await persistTip(duplicate.id)) || json({ ok: true, id: duplicate.id, duplicateOf: duplicate.id, requestedId: id, stored: true });
    } catch (_) { /* absent on older schemas */ }
  }

  /* The owner can remove a percentage in Settings, and the tills only offer
   * the allowed ones. By the time a sale reaches this route, though, the
   * customer has already paid: refusing it would not undo the discount, it
   * would only keep real takings out of the books. A till that loaded the
   * policy before the owner changed it keeps offering the old percentages
   * until it re-reads it, and a 409 here stays in its outbox forever. So the
   * sale is booked, and a percentage outside the policy is recorded in
   * sale_audit ('discount-policy'), which God Mode surfaces to the operator.
   * Receipts timestamped before the setting changed are not flagged. */
  const retailPercents = b && b.discountPercents;
  if (retailPercents != null && (!Array.isArray(retailPercents) || retailPercents.length > 8
      || retailPercents.some(n => !Number.isInteger(n) || n < 1 || n > 100))) {
    return json({ error: 'bad-discount-percent' }, 400);
  }
  /* Boutique « prix convenu » (2026-11-18) : la caisse envoie le pourcentage
     effectif le plus profond de ses prix convenus. Il n'a pas à figurer dans
     la liste du patron (300 au lieu de 350, c'est 14,3 %) ; il ne doit pas
     dépasser le plus haut taux autorisé, qui fait le plancher de la caisse. */
  const agreedMax = b && b.agreedMaxPercent;
  if (agreedMax != null && (!Number.isInteger(agreedMax) || agreedMax < 1 || agreedMax > 100)) {
    return json({ error: 'bad-discount-percent' }, 400);
  }
  let discountFlag = null;
  if (!stored && (hasDiscount || retailPercents?.length || agreedMax)) {
    let policyRow = null;
    try {
      policyRow = await env.DB.prepare("SELECT data, updated_ts FROM store_docs WHERE merchant = ? AND feature = 'discountpolicy'")
        .bind(merchant).first();
    } catch (_) { /* no policy readable: nothing to compare against */ }
    if (policyRow && ts >= Number(policyRow.updated_ts || 0)) {
      let allowed = [];
      try { allowed = JSON.parse(policyRow.data).percentages; } catch (_) {}
      if (Array.isArray(allowed) && allowed.length) {
        const used = [];
        if (hasDiscount && String(b.discountKind || '') === 'percent') used.push(b.discountPercent);
        if (retailPercents?.length) used.push(...retailPercents);
        if (agreedMax && agreedMax > Math.max(...allowed)) used.push(agreedMax);
        const outside = used.filter(n => !allowed.includes(n));
        if (outside.length) discountFlag = { percents: [...new Set(outside)], allowed };
        else if (hasDiscount && !['amount', 'percent'].includes(String(b.discountKind || ''))) {
          discountFlag = { percents: [], allowed, unproved: true };
        }
      }
    }
  }

  /* sales.session_id et split_flow_id sont dans le schéma minimum (0001 et suivants) :
     plus de réparation de colonne dans la requête. */
  let hasVisitLink = !!(effectiveSessionId || splitFlowId);
  // An unlinked bill still has a stable identity across waiter/till uploads.
  // This namespace can never be a real visit ID and never closes a table.
  const settlementSessionId = effectiveSessionId || (employeeTable ? 'unlinked-table:' + employeeTable : '');
  if (!stored && !split && settlementSessionId && orderNumber(ref)) {
    let claim;
    const billDay = businessDate(ts, await merchantCutoff(env, merchant), await merchantZone(env, merchant));
    try { claim = await claimRestaurantBill(env, merchant, settlementSessionId, orderNumber(ref), billDay, id); }
    catch (_) { return json({ error: 'settlement-key-unavailable' }, 503); }
    if (!claim || !claim.sale_id) return json({ error: 'settlement-key-unavailable' }, 503);
    if (claim.sale_id !== id) {
      let first = null;
      try { first = await env.DB.prepare('SELECT id, amount_cents, amount, method, void_ts FROM sales WHERE merchant = ? AND id = ?')
        .bind(merchant, claim.sale_id).first(); }
      catch (_) { return json({ error: 'settlement-in-flight' }, 503); }
      if (!first) return json({ error: 'settlement-in-flight' }, 503);
      if (first.void_ts != null) {
        /* A voided payment releases its bill: the cashier corrects the method
           or amount and settles the same order number again. Only the voided
           holder is replaced, so two corrections cannot both take the key. */
        let moved = null;
        try { moved = await env.DB.prepare(`UPDATE sale_settlement_keys SET sale_id = ?, created_ts = ?
            WHERE merchant = ? AND session_id = ? AND order_number = ? AND business_day = ? AND sale_id = ?`)
          .bind(id, Date.now(), merchant, settlementSessionId, orderNumber(ref), billDay, first.id).run(); }
        catch (_) { return json({ error: 'settlement-key-unavailable' }, 503); }
        if (!Number(moved && moved.meta && moved.meta.changes)) return json({ error: 'settlement-in-flight' }, 503);
      } else {
        const firstCents = first.amount_cents == null ? Number(first.amount) * 100 : Number(first.amount_cents);
        if (firstCents !== amountCents || first.method !== method) {
          await recordSaleConflict(env, merchant, id, amountCents, method);
          return json({ error: 'sale-conflict', detail: 'same-bill-different-payment', id }, 409);
        }
        return (await persistTip(first.id)) || json({ ok: true, id: first.id, duplicateOf: first.id, requestedId: id, stored: true });
      }
    }
  }

  // Reserve capacity before the sale row is written. A concurrent till may
  // not claim the same remaining amount; a failed write remains pending and
  // the device outbox retries this same id until it can be confirmed.
  if (b.retailBalance != null) {
    const claimError = await claimRetailBalance(env.DB, merchant, b.retailBalance,
      id, amountCents, method, ts, waitUntil);
    if (claimError) return claimError;
  }

  // Auteur authentifié de l'écriture ; rien tant que la colonne manque. Une
  // ligne rangée sous un autre id que celui envoyé (id de visite ré-identifié,
  // part de partage reprise) ne figure pas telle quelle au manifeste de la
  // caisse : elle ne porte jamais l'auteur qui certifie, le Z la laisse informative.
  const signed = await writtenBy(request, env, merchant);
  // Seul un id de visite que le serveur a réellement remplacé perd l'auteur qui certifie ;
  // une vente envoyée sans id reste à l'appareil qui l'a écrite (sinon une caisse se soustrairait au Z).
  const seller = await sellerOf(employee, b, env, merchant);   // qui a vendu (_seller.js) : l'employé en service, sinon la preuve signée de la caisse
  const sellerCols = seller ? ['seller_id', ...(seller.name ? ['seller_name'] : [])] : [], sellerVals = seller ? [seller.id || null, ...(seller.name ? [seller.name] : [])] : [];
  const author = signed && signed.startsWith('till:') && isLegacyVisitId && id !== requestedId ? signed + '#rekeyed' : signed;
  if (hasDiscount) {
    try {
      await env.DB.prepare(
        `INSERT OR IGNORE INTO sales (id, merchant, amount, method, label, ref, ts, lines, channel, amount_cents, ${hasVisitLink ? 'session_id, split_flow_id, ' : ''}gross_amount_cents, discount_amount_cents, discount_reason, discount_actor_id${sellerCols.map((c) => ', ' + c).join('')}${author ? ', written_by' : ''}) VALUES (${Array((hasVisitLink ? 16 : 14) + sellerCols.length + (author ? 1 : 0)).fill('?').join(', ')})`
      ).bind(...[id, merchant, amount, method, label, ref, ts, lines, channel || null, amountCents,
             ...(hasVisitLink ? [effectiveSessionId || null, splitFlowId || null] : []),
             grossAmountCents, discountAmountCents, discountReason, discountActorId,
             ...sellerVals,
             ...(author ? [author] : [])]).run();
      stored = true;
    } catch (discountError) {
      const message = String((discountError && discountError.message) || discountError);
      if (!/gross_amount_cents|discount_amount_cents|discount_reason|discount_actor_id|seller_id|seller_name/.test(message)) {
        return json({ error: 'db', detail: safeDetail('sale', message) }, 500);
      }
    }
  }
  if (!stored) try {
    await env.DB.prepare(
      `INSERT OR IGNORE INTO sales (id, merchant, amount, method, label, ref, ts, lines, channel, amount_cents${hasVisitLink ? ', session_id, split_flow_id' : ''}${sellerCols.map((c) => ', ' + c).join('')}${author ? ', written_by' : ''}) VALUES (${Array((hasVisitLink ? 12 : 10) + sellerCols.length + (author ? 1 : 0)).fill('?').join(', ')})`
    ).bind(...[id, merchant, amount, method, label, ref, ts, lines, channel || null, amountCents,
      ...(hasVisitLink ? [effectiveSessionId || null, splitFlowId || null] : []),
      ...sellerVals,
      ...(author ? [author] : [])]).run();
  } catch (e) {
    // Optional legacy columns may be absent, but cents must never be dropped.
    const columns = ['lines', 'channel', 'amount_cents', ...(hasVisitLink ? ['session_id', 'split_flow_id'] : []),
      ...sellerCols, ...(author ? ['written_by'] : [])];
    const values = [lines, channel || null, amountCents, ...(hasVisitLink ? [effectiveSessionId || null, splitFlowId || null] : []),
      ...sellerVals, ...(author ? [author] : [])];
    let error = e;
    for (;;) {
      const message = String(error && error.message || error);
      const at = columns.findIndex(column => column !== 'amount_cents' && message.includes(column));
      if (at < 0) return json({ error: 'db', detail: safeDetail('sale', message) }, 503);
      columns.splice(at, 1); values.splice(at, 1);
      try {
        await env.DB.prepare(`INSERT OR IGNORE INTO sales (id, merchant, amount, method, label, ref, ts, ${columns.join(', ')}) VALUES (${Array(7 + columns.length).fill('?').join(', ')})`)
          .bind(id, merchant, amount, method, label, ref, ts, ...values).run();
        linesMode = columns.includes('lines') ? 'stored-channel-unmigrated' : 'unmigrated';
        break;
      } catch (next) { error = next; }
    }
  }

  // -- DURABLE WRITE BOUNDARY CONFLICT VERIFICATION ---------------------------
  // Under concurrency, competing requests with conflicting financial data
  // may both pass preflight reads before either insert finishes.
  // Inspect the winning persisted row in the database: if the stored row has
  // a different amount or method, this request lost the race and must fail 409 Conflict.
  let winning = null;
  let verifyError = null;
  try {
    winning = await env.DB.prepare(
      'SELECT id, amount, amount_cents, method FROM sales WHERE id = ? AND merchant = ? LIMIT 1'
    ).bind(id, merchant).first();
  } catch (err) {
    verifyError = err;
  }

  // If reading the winning row failed due to an unexpected DB error, fail safely with 503
  // so the client outbox retains and retries with the same idempotency key.
  if (verifyError) {
    return json({
      error: 'db-verification-failed',
      detail: safeDetail('sale', verifyError),
      id,
    }, 503);
  }

  // If the query returned null (no winning row found in database), persistence could not be verified.
  if (!winning || !winning.id) {
    return json({
      error: 'sale-not-persisted',
      id,
    }, 503);
  }

  const winningCents = winning.amount_cents != null
    ? Math.round(Number(winning.amount_cents))
    : Math.round(Number(winning.amount || 0) * 100);
  const winningMethod = String(winning.method || '');
  if (winningCents !== amountCents || winningMethod !== method) {
    await recordSaleConflict(env, merchant, id, amountCents, method);
    return json({
      error: 'sale-conflict',
      detail: 'conflicting-financial-data',
      id: id,
      expected: { amountCents: winningCents, method: winningMethod },
      received: { amountCents, method },
    }, 409);
  }

  /* The sale's customer record and its two clocks (migrations 0021, 0023). */
  await stampSale(env, merchant, id, b);

  /* Ce que le serveur sait et que la caisse affirme : l'heure de l'appareil et
   * le panier. Rien de tout cela ne refuse une vente encaissée ; chaque écart
   * est écrit une fois dans sale_audit pour la console opérateur
   * (functions/api/_sale-truth.js). */
  const saleFlags = [];
  try {
    const receivedTs = Date.now();
    const clock = await clockFlags(env, merchant, { rawTs, ts, sentAt: b && b.sentAt, now: receivedTs });
    const gap = basketRows ? basketMismatch(basketRows, [
      amountCents, ticketAmountCents, grossAmountCents,
      storeCredit || consignment || receivable ? creditAmountCents : null,
      ticketAmountCents != null ? ticketAmountCents + creditAmountCents : amountCents + creditAmountCents,
    ].map((n) => (n == null || Number.isNaN(n) ? null : n))) : null;
    const row = { amountCents, method, ref, ts, receivedTs };
    if (await recordSaleFlag(env, merchant, id, 'clock-flag', clock, row)) saleFlags.push(...clock.map((f) => f.code));
    const basket = [];
    if (gap) basket.push({ code: 'basket-sum-mismatch', detail: gap });
    if (basketFolded) basket.push({ code: 'basket-folded', detail: { limit: 24000 } });
    if (await recordSaleFlag(env, merchant, id, 'basket-flag', basket, row)) saleFlags.push(...basket.map((f) => f.code)); saleFlags.push(...await watchFormulas(env, merchant, id, lines, { sessionId: effectiveSessionId, split: !!splitFlowId }, row)); // plats ≠ commande cuisine (Pasta Corner #94)
  } catch (_) { /* the sale stands; the flags are best effort */ }

  if (discountFlag) {
    /* One audit row per sale: a till retrying the same receipt must not add a
     * second one. A failed audit write never un-books the money. */
    try {
      await env.DB.prepare(
        `INSERT INTO sale_audit (merchant, sale_id, action, reason, note, actor, actor_id, amount, amount_cents, method, ref, sale_ts, impact, ts)
         SELECT ?, ?, 'discount-policy', ?, ?, '', ?, ?, ?, ?, ?, ?, ?, ?
          WHERE NOT EXISTS (SELECT 1 FROM sale_audit WHERE merchant = ? AND sale_id = ? AND action = 'discount-policy')`
      ).bind(merchant, id, discountFlag.unproved ? 'discount-unproved' : 'discount-not-allowed',
        discountFlag.unproved ? 'Remise sans type déclaré' : 'Remise ' + discountFlag.percents.map(n => n + ' %').join(', ') + ' hors réglage (' + discountFlag.allowed.map(n => n + ' %').join(', ') + ')',
        String(discountActorId || ''), Math.round(amountCents / 100), amountCents, method, ref, ts,
        JSON.stringify(discountFlag), Date.now(), merchant, id).run();
    } catch (_) { /* the sale stands; the flag is best effort */ }
  }
  if (!stored && hasDiscount) await flagSaleDiscount(env, merchant, id, b, ts, grossAmountCents, discountAmountCents, discountActorId); // remise au-delà du seuil sans le droit : inscrite, auteur prouvé seulement (_sale-truth.js)
  const tipError = await persistTip(id);
  if (tipError) return tipError;

  /* La fiche du destinataire d'une livraison (functions/api/_delivery-card.js),
     au mieux et une seule fois : jamais une cliente du carnet. */
  if (channel === 'delivery' && b.deliveryCard) {
    try { await saveDeliveryCard(env.DB, merchant, id, b.deliveryCard, ts); } catch (_) { /* la vente reste */ }
  }
  /* La caisse n'a pas touché au stock : il sortira à la confirmation
     (functions/api/_delivery-stock.js). Une seule fois, au mieux. */
  if (channel === 'delivery' && b.stockHeld === true) {
    try { await markStockHeld(env.DB, merchant, id, ts, b.deliveryCard && b.deliveryCard.from); } catch (_) { /* la vente reste ; « Envoyé de » : _delivery-stock.js */ }
  }

  if (paymentParts) {
    try {
      const encoded = JSON.stringify(paymentParts);
      await env.DB.prepare('UPDATE sales SET payment_parts = ? WHERE merchant = ? AND id = ? AND payment_parts IS NULL')
        .bind(encoded, merchant, id).run();
      const saved = await env.DB.prepare('SELECT payment_parts FROM sales WHERE merchant = ? AND id = ?')
        .bind(merchant, id).first();
      if (!saved || saved.payment_parts !== encoded) {
        await recordSaleConflict(env, merchant, id, amountCents, method);
        return json({ error: 'sale-conflict', detail: 'conflicting-payment-parts', id }, 409);
      }
    } catch (error) {
      return json({ error: 'payment-parts-write-failed', detail: safeDetail('sale', error), id }, 503);
    }
  }

  /* Receipt value is a second immutable fact. It is deliberately outside the
     sales amount: using gross ticket value as revenue would make consignment
     and store-credit tickets overstate turnover. Existing deployments heal the
     small table on first use. */
  if (hasTicketAmount) {
    try {
      await ensureReceiptSchema(env);
      const priorReceipt = await env.DB.prepare(
        'SELECT gross_ticket_cents, consigned_cents FROM sale_receipts WHERE merchant = ? AND sale_id = ?'
      ).bind(merchant, id).first();
      if (priorReceipt && (Number(priorReceipt.gross_ticket_cents) !== ticketAmountCents
          || Number(priorReceipt.consigned_cents || 0) !== consignedAmountCents)) {
        await recordSaleConflict(env, merchant, id, amountCents, method);
        return json({ error: 'sale-conflict', detail: 'conflicting-receipt-data', id }, 409);
      }
      if (!priorReceipt) {
        await env.DB.prepare(
          'INSERT OR IGNORE INTO sale_receipts (merchant, sale_id, gross_ticket_cents, consigned_cents, created_ts) VALUES (?, ?, ?, ?, ?)'
        ).bind(merchant, id, ticketAmountCents, consignedAmountCents, ts).run();
      }
    } catch (error) {
      return json({ error: 'receipt-write-failed', detail: safeDetail('sale', error), id }, 503);
    }
  }

  // ONLY after durable verification succeeds:
  // An idempotent replay can carry a later canonical restaurant number.
  // The money, method, timestamp and basket are immutable; only the human-facing
  // reference may be reconciled.
  if (ref) {
    try {
      await env.DB.prepare(
        'UPDATE sales SET ref = ? WHERE id = ? AND merchant = ? AND (ref IS NULL OR ref <> ?)'
      ).bind(ref, id, merchant, ref).run();
    } catch (_) { /* Older schemas still retain the successfully inserted sale. */ }
  }

  let settlementPending = false;
  let splitComplete = !split;
  if (split) {
    if (splitFlowId) {
      try {
        splitComplete = await splitPartsPaid(env, merchant, { splitFlowId, sessionId: effectiveSessionId, spansVisits: splitVisit.spansVisits }) === split.count;
      } catch (_) { return json({ error: 'split-receipts-unavailable' }, 503); }
    } else if (splitIds.length) {
      // Distinct, deterministic rows preserve each tender and make retries safe.
      // Closing depends on durable receipts, never on a client's pre-fetch count.
      try {
        const receipts = await env.DB.prepare(
          `SELECT id FROM sales WHERE merchant = ? AND id IN (${splitIds.map(() => '?').join(',')})`
        ).bind(merchant, ...splitIds).all();
        splitComplete = new Set((receipts.results || []).map(row => row.id)).size === split.count;
      } catch (_) {
        return json({ error: 'split-receipts-unavailable' }, 503);
      }
    } else {
      splitComplete = true;
    }
  }
  /* A course ordered after the bill was taken is not paid by it. The waiter
   * charged what the table owed when the payment (or the split) was set up; a
   * dessert arriving between the split's parts, or while a queued payment was
   * still on its way, used to be stamped paid with the rest of the visit and
   * the table closed. Pasta Corner lost 202 MAD this way on 24 September.
   * When the visit's receipts pay exactly its oldest orders, those are
   * settled and the later ones stay payable on an open table; anything else
   * (a discount the till did not file, a payment never linked to the visit)
   * keeps the settlement below, unchanged. */
  /* La vente est écrite : le reçu du paiement pris au téléphone part à la
     caisse hub d'impression. Un échec ici ne touche jamais l'encaissement. */
  if (employee && employeeTable) {
    await publishReceiptPrint(env, merchant, { saleId: id, table: employeeTable,
      lines: b && b.lines, amountCents, method, employee });
  }
  let billOpen = null;
  if (serviceSession && serviceSession.id && splitComplete) {
    billOpen = await settleCoveredOrders(env, merchant, serviceSession.id, now, { phone: phonePayment });
  }
  if (serviceSession && serviceSession.id && splitComplete && !billOpen) {
    const settledTable = employeeTable || String(serviceSession.table_no || '');
    const sessionWasOpen = serviceSession.status === 'open';

    // Check if a newer visit has already opened on this table
    let hasNewerVisit = false;
    try {
      const newerRow = await env.DB.prepare(
        `SELECT id FROM table_sessions
          WHERE merchant = ? AND table_no = ? AND id <> ?
            AND (status = 'open' OR opened_ts >= ?)
          LIMIT 1`
      ).bind(merchant, settledTable, serviceSession.id, Number(serviceSession.opened_ts) || 0).first();
      if (newerRow && newerRow.id) hasNewerVisit = true;
    } catch (_) {
      // Receipt is already durable. Keep the same command retryable, but do
      // not interpret an unreadable ownership check as permission to settle.
      await poke(env, merchant, 'sales');
      return json({ ok: true, id, lines: linesMode, table: settledTable, settlementPending: true });
    }

    // 1. Close session if open, recording pending status until complete
    if (sessionWasOpen) {
      try {
        await env.DB.prepare(
          `UPDATE table_sessions SET status = 'closed', closed_ts = ?, closed_by = 'service-payment-pending'
            WHERE id = ? AND merchant = ? AND status = 'open'`
        ).bind(now, serviceSession.id, merchant).run();
      } catch (err) {
        console.error('[sale] Failed to mark table session closed for session', serviceSession.id, 'merchant', merchant);
        settlementPending = true;
      }
    }

    // A no-op or failed close is not a completed stage. Re-read the durable
    // boundary before freeing occupancy or paying unlinked orders.
    let closedSession = null;
    try {
      closedSession = await env.DB.prepare('SELECT status, closed_ts, closed_by FROM table_sessions WHERE id = ? AND merchant = ?')
        .bind(serviceSession.id, merchant).first();
    } catch (_) { settlementPending = true; }
    if (settlementPending || !closedSession || closedSession.status !== 'closed') {
      await poke(env, merchant, 'sales');
      return json({ ok: true, id, lines: linesMode, table: settledTable, settlementPending: true });
    }

    // 2. Settle orders
    const visitStart = Number(serviceSession.opened_ts) || now;
    const sessionCutoff = Number(closedSession.closed_ts) || Number(serviceSession.closed_ts) || now;
    const visitGuard = serviceVisitGuard(merchant, settledTable, serviceSession);
    try {
      if (!hasNewerVisit) {
        await env.DB.prepare(
          `UPDATE orders SET paid_ts = ?, updated_ts = ?
            WHERE merchant = ? AND paid_ts IS NULL
              AND ( session_id = ?
                 OR (session_id IS NULL AND table_no = ?
                     AND created_ts BETWEEN ? AND ? AND ${visitGuard.sql}) )`
        ).bind(now, now, merchant, serviceSession.id, settledTable, visitStart, sessionCutoff, ...visitGuard.args).run();
      } else {
        // Newer visit exists: strictly settle orders belonging to this specific session only
        await env.DB.prepare(
          `UPDATE orders SET paid_ts = ?, updated_ts = ?
            WHERE merchant = ? AND paid_ts IS NULL AND session_id = ?`
        ).bind(now, now, merchant, serviceSession.id).run();
      }
    } catch (_) {
      settlementPending = true;
    }

    // Check if any orders for this session remain unpaid
    try {
      const unpaid = await env.DB.prepare(
        `SELECT id FROM orders WHERE merchant = ? AND paid_ts IS NULL
          AND (session_id = ? OR (session_id IS NULL AND table_no = ?
            AND created_ts BETWEEN ? AND ? AND ${visitGuard.sql})) LIMIT 1`
      ).bind(merchant, serviceSession.id, settledTable, visitStart, sessionCutoff, ...visitGuard.args).first();
      if (unpaid && unpaid.id) settlementPending = true;
    } catch (_) {
      settlementPending = true;
    }

    // 3. Floor reconciliation (settleServiceTable)
    // Only attempt floor settlement if no newer visit has taken over this table
    if (!hasNewerVisit) {
      let floorNeedsSettlement = true;
      try {
        const docRow = await env.DB.prepare(
          "SELECT data FROM store_docs WHERE merchant = ? AND feature = 'service-events'"
        ).bind(merchant).first();
        const docData = JSON.parse((docRow && docRow.data) || '{}');
        const st = docData && docData.states && docData.states[settledTable];
        if (st && st.status === 'khawya') {
          floorNeedsSettlement = false;
        }
      } catch (_) {}

      if (floorNeedsSettlement) {
        const settled = await settleServiceTable(env, merchant, settledTable, serviceSession, { paid: true });   // payé : « Réglée » si tableStaysPaid
        if (!settled.ok) {
          settlementPending = true;
        }
      }
    }

    // Finalize only after all stages are verified. The parallel caisse close
    // may have won first, so its closed_by marker is not proof of completion.
    if (!settlementPending) {
      try {
        await env.DB.prepare(
          `UPDATE table_sessions SET closed_by = 'service-payment'
            WHERE id = ? AND merchant = ? AND status = 'closed'`
        ).bind(serviceSession.id, merchant).run();
        const complete = await env.DB.prepare('SELECT status, closed_by FROM table_sessions WHERE id = ? AND merchant = ?')
          .bind(serviceSession.id, merchant).first();
        if (!complete || complete.status !== 'closed' || complete.closed_by !== 'service-payment') settlementPending = true;
      } catch (_) { settlementPending = true; }
    }
  }
  if (b.retailBalance != null) {
    try { await confirmRetailBalance(env.DB, merchant, id); }
    catch (_) { return json({ error: 'retail-balance-confirm-pending', id }, 503); }
  }
  await poke(env, merchant, 'sales');
  /* Une livraison dont la ville vient de la liste Ozon part chez Ozon d'elle-
     même, une fois la vente et ce qu'elle doit écrits (un renvoi retrouve le
     colis déjà créé). Hors du temps de réponse quand la plateforme le permet. */
  if (channel === 'delivery' && b.deliveryCard) {
    const card = cleanDeliveryCard(b.deliveryCard);
    /* Même porte que « Envoyer avec Ozon » (functions/api/ozon/parcels.js) :
       la caisse appairée, le propriétaire ou un opérateur. */
    const allowed = card && card.cityId ? await exactMerchant(request, env, merchant, true).catch(() => '') : '';
    if (allowed === merchant) {
      const job = autoParcel(env, merchant, id, card).catch(() => null);
      let later = false;
      try { if (typeof waitUntil === 'function') { waitUntil(job); later = true; } } catch (_) { later = false; }
      if (!later) await job;
    }
  }
  return json({
    ok: true, id, lines: linesMode, table: employeeTable || (serviceSession && serviceSession.table_no) || undefined,
    settlementPending: settlementPending || undefined,
    billOpen: billOpen ? true : undefined,
    remainingCents: billOpen ? billOpen.remainingCents : undefined,
    settledOrders: billOpen ? billOpen.settledOrders : undefined,
    visitLinkWarning: visitLinkWarning || undefined,
    flags: saleFlags.length ? saleFlags : undefined,
  });
}

// A stray GET shouldn't 405-noise the console — just report health.
export function onRequestGet({ env }) {
  return json({ ok: true, db: !!(env && env.DB) });
}

/* Clé absente ⇒ allumé : seul un `false` explicite posé en God mode coupe. */
async function serverPaymentsOff(env, merchant) {
  try {
    const row = await env.DB.prepare('SELECT features FROM merchant_config WHERE merchant = ?').bind(merchant).first();
    const flags = row && row.features ? JSON.parse(row.features) : null;
    return !!(flags && flags.serverPayments === false);
  } catch (_) { return false; }
}
