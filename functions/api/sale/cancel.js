// /api/sale/cancel
//
// POST — a paired till cancels one completed sale after verifying the staff
// member's personal PIN. The sale is never deleted: it is marked void so every
// revenue surface drops it, while sale_audit keeps the complete trail.
// GET  — the signed-in owner reads those cancellations for the Ventes page.

import { safeDetail } from '../_safe-detail.js';
import { entitledMerchant, isTillFor, json, operatorActor, readCookie, readSession, SESS_COOKIE } from '../../auth/_lib.js';
import { verifyStaffCredential } from '../../auth/_till-shift.js';
import { addBusinessDays, businessBoundary, businessDate, merchantCutoff, merchantZone } from '../_business-day.js';
import { reopenServiceTable, serviceTableExists, tableKey, tableAliases } from '../service/events.js';
import { creditsIssuedCents, ensureCreditEvents, refundsIssuedCents, voidCreditBackStatements } from '../_store-credit-ledger.js';
import { ensureCollectionSchema } from '../receivables.js';
import { voidSaleLoyalty } from '../clients.js';
import { planSaleVoid, saleVoidStatements } from '../_cheque-debt.js';
import { giftCardOfSale, giftRefusal, giftVoid } from '../_gift-cards.js';
import { decide, dashboardMay, permissionDenied } from '../_permissions.js';
import { approvedFor, markUsed, codeMayAct, approvalsEnabled } from '../_owner-approvals.js';
import { reverseSaleStock } from '../_sale-stock-reversal.js';
import { cancelVoidedTakeaway, takeawayCents } from '../order/_voided-takeaway.js';
import { poke } from '../_live.js';

/* Une vente déjà remboursée, ou transformée en avoir, ne s'annule plus : le
 * remboursement est une ligne négative qui reste dans le journal, l'annulation
 * retire la vente entière. Les deux ensemble soustraient la même somme deux
 * fois (revenu, tiroir, TVA, KPI). On refuse donc, avec les montants, et le
 * gérant garde la voie propre : rembourser le reste, ou laisser la vente. */
async function alreadyReturned(env, merchant, saleId) {
  const [refunded, credited] = await Promise.all([
    refundsIssuedCents(env, merchant, saleId), creditsIssuedCents(env, merchant, saleId),
  ]);
  return { refundedCents: refunded, creditedCents: credited, totalCents: refunded + credited };
}
function refundedResponse(returned) {
  return json({
    error: 'sale-has-refunds',
    message: 'Cette vente a déjà été remboursée ou transformée en avoir. L\u2019annuler retirerait cet argent une seconde fois.',
    refundedCents: returned.refundedCents, creditedCents: returned.creditedCents,
  }, 409);
}

/* Une carte cadeau qui a déjà payé quelque chose : reprendre son argent la
 * laisserait dépensée et jamais encaissée. Non retrouvée, elle resterait bonne à dépenser. */
const giftRefused = (error) => json({ error, message: error === 'gift-card-used' ? 'Cette carte cadeau a déjà servi. Sa vente ne s’annule plus.'
  : 'Cette carte cadeau n’a pas été reconnue. Annulez d’abord la carte dans « Avoirs », puis sa vente.' }, 409);

const MANAGER_ROLES = new Set([
  'manager', 'owner', 'proprietaire', 'proprietary', 'admin', 'administrateur',
  'direction', 'gerant', 'responsable', 'superviseur', 'manager-owner',
]);

function normalizedRole(role) {
  return String(role || '').toLowerCase().normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
}

function boundedReason(value, fallback) {
  const reason = String(value || '').toLowerCase().trim().replace(/[^a-z0-9-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40);
  return reason || fallback;
}

async function dashboardActorId(request, env) {
  const op = await operatorActor(request, env);
  if (op && op.id) return `operator:${String(op.id).slice(0, 80)}`;
  try {
    const session = await readSession(readCookie(request, SESS_COOKIE), env.AUTH_SECRET);
    return session && session.aid ? `account:${String(session.aid).slice(0, 80)}` : '';
  } catch (_) { return ''; }
}

function isManagerRole(role) {
  const value = normalizedRole(role);
  return MANAGER_ROLES.has(value) || /(?:^|-)manager$/.test(value);
}

function cleanLines(raw) {
  if (!raw) return [];
  try {
    const rows = typeof raw === 'string' ? JSON.parse(raw) : raw;
    return Array.isArray(rows) ? rows.map((l) => ({
      name: String((l && (l.n ?? l.name)) || 'Article').slice(0, 80),
      qty: Math.max(0, Number(l && (l.q ?? l.qty)) || 0),
      total: Math.max(0, Number(l && (l.t ?? l.total)) || 0),
      cat: String((l && (l.c ?? l.cat)) || '').slice(0, 40),
      itemId: String((l && (l.i ?? l.itemId)) || '').slice(0, 80),
      variantId: String((l && (l.v ?? l.variantId)) || '').slice(0, 80),
      unit: String((l && (l.u ?? l.unit)) || '').slice(0, 24),
      kind: String((l && (l.kd ?? l.kind)) || '').slice(0, 24),
      unitCost: Number.isFinite(Number(l && (l.k ?? l.unitCost))) ? Number(l && (l.k ?? l.unitCost)) : null,
      recipeVersionId: String((l && (l.r ?? l.recipeVersionId)) || '').slice(0, 80),
    })) : [];
  } catch (_) { return []; }
}

async function reopenVisitId(env, merchant, saleId) {
  /* The visit ID is a bearer capability on guest phones. Derive a stable,
   * unguessable retry ID from the server secret, never from a printed receipt. */
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(String(env.AUTH_SECRET || '')),
    { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(merchant + ':' + saleId + ':reopen-v1'));
  return 'tsx-' + Array.from(new Uint8Array(sig).slice(0, 11), b => b.toString(16).padStart(2, '0')).join('');
}

async function existingReopen(env, merchant, saleId) {
  const row = await env.DB.prepare("SELECT impact FROM sale_audit WHERE merchant = ? AND sale_id = ? AND action = 'reopen' ORDER BY id DESC LIMIT 1")
    .bind(merchant, saleId).first();
  if (!row) return null;
  try { return JSON.parse(row.impact || '{}'); } catch (_) { return null; }
}

async function voidAndReopen(env, body, merchant, id, sale, actor, actorId, actorRole, reason,
  saleAmountCents, legacyAmount, impact) {
  const saleTime = Number(sale.ts) || 0;
  if (!sale.session_id) return json({ error: 'table-visit-required' }, 409);
  let visit;
  try {
    visit = await env.DB.prepare("SELECT id, table_no, status, closed_by FROM table_sessions WHERE id = ? AND merchant = ? AND mode = 'table'")
      .bind(sale.session_id, merchant).first();
  } catch (_) { return json({ error: 'visit-lookup-unavailable' }, 503); }
  if (!visit) return json({ error: 'table-visit-required' }, 409);
  const originalTable = tableKey(visit.table_no);
  const target = tableKey(body.reopenTable || originalTable);
  if (!/^[A-Za-z0-9_-]{1,32}$/.test(target)) return json({ error: 'bad-table' }, 400);
  /* Old clients stored "T1" or "Table 1" while new tills use "1". Check
   * every spelling inside the same transaction, not just in a preflight,
   * or a newly seated party under an alias can be overwritten. */
  const aliases = tableAliases(target);
  const aliasMarks = aliases.map(() => '?').join(',');
  if (sale.void_ts) {
    const old = await existingReopen(env, merchant, id).catch(() => null);
    if (!old || !old.table || !old.sessionId) return json({ error: 'already-cancelled' }, 409);
    /* A previous floor notification may have failed after the atomic money
     * transition. The picker may no longer offer that table after the floor
     * learns it is occupied by THIS reopen, so the audit's table wins over
     * a stale selection. A safe retry republishes only while its visit lives. */
    const floor = await reopenServiceTable(env, merchant, old.table, old.sessionId, old.covers || 1)
      .catch(() => ({ ok: false }));
    return json({ ok: true, id, reopened: true, replayed: true, sessionId: old.sessionId,
      table: old.table, originalTable, ref: sale.ref || '', amountCents: saleAmountCents,
      lines: cleanLines(sale.lines), splitFlowId: sale.split_flow_id || '', floorPending: !floor.ok || undefined });
  }
  const zone = await merchantZone(env, merchant);
  if (businessDate(saleTime, 5, zone) !== businessDate(Date.now(), 5, zone)) {
    return json({ error: 'sale-not-current-business-day' }, 409);
  }
  if (!(await serviceTableExists(env, merchant, target))) return json({ error: 'floor-table-required' }, 409);
  const sameOpenVisit = visit.status === 'open' && target === originalTable;
  if (visit.status === 'open' && target !== originalTable) return json({ error: 'visit-still-open' }, 409);
  if (visit.status !== 'open' && !['service-payment', 'settled-at-till'].includes(visit.closed_by)) {
    return json({ error: 'visit-not-payment-closed' }, 409);
  }
  const covers = Math.max(1, Math.min(99, Math.trunc(Number(body.covers) || 1)));
  const newVisitId = sameOpenVisit ? visit.id : await reopenVisitId(env, merchant, id);
  let occupied;
  try {
    occupied = await env.DB.prepare(`SELECT id FROM table_sessions WHERE merchant = ? AND table_no IN (${aliasMarks})
      AND id <> ? AND mode = 'table' AND status = 'open' LIMIT 1`)
      .bind(merchant, ...aliases, sameOpenVisit ? visit.id : newVisitId).first();
  } catch (_) { return json({ error: 'visit-lookup-unavailable' }, 503); }
  if (occupied) {
    return json({ error: 'table-occupied', message: 'table occupée · rouvrir sur une autre table', table: target }, 409);
  }
  const ts = Date.now();
  const auditImpact = JSON.stringify({ ...JSON.parse(impact), fromSession: visit.id,
    sessionId: newVisitId, table: target, originalTable, covers, splitFlowId: sale.split_flow_id || '' });
  const insertVisit = sameOpenVisit ? null : env.DB.prepare(
    `INSERT OR IGNORE INTO table_sessions (id,merchant,mode,table_no,status,opened_ts,seen_ts)
     SELECT ?,?,'table',?,'open',?,? WHERE EXISTS
       (SELECT 1 FROM sales WHERE id = ? AND merchant = ? AND void_ts IS NULL)
       AND EXISTS (SELECT 1 FROM table_sessions WHERE id = ? AND merchant = ? AND status = 'closed')
       AND NOT EXISTS (SELECT 1 FROM table_sessions WHERE merchant = ? AND table_no IN (${aliasMarks}) AND mode = 'table' AND status = 'open')`
  ).bind(newVisitId, merchant, target, ts, ts, id, merchant, visit.id, merchant, merchant, ...aliases);
  /* Same credit guard as a plain void (see the main route below). */
  const reopenCreditGuard = (await ensureCreditEvents(env))
    ? `AND NOT EXISTS (SELECT 1 FROM store_credit_events WHERE merchant = ? AND ref_id = ? AND action = 'issue')` : '';
  const update = env.DB.prepare(
    `UPDATE sales SET void_ts = ?, void_reason = ?, void_note = '', void_actor = ?, void_actor_id = ?
       WHERE id = ? AND merchant = ? AND void_ts IS NULL AND EXISTS
         (SELECT 1 FROM table_sessions WHERE id = ? AND merchant = ? AND table_no = ? AND status = 'open')
         AND NOT EXISTS (SELECT 1 FROM table_sessions WHERE merchant = ? AND table_no IN (${aliasMarks})
           AND id <> ? AND mode = 'table' AND status = 'open')
         AND NOT EXISTS (SELECT 1 FROM delivery_collections dc WHERE dc.merchant = sales.merchant AND dc.sale_id = sales.id)
         AND NOT EXISTS (SELECT 1 FROM sale_audit WHERE merchant = ? AND sale_id = ? AND action = 'refund')
         ${reopenCreditGuard}`
  ).bind(ts, reason, actor, actorId, id, merchant, newVisitId, merchant,
    sameOpenVisit ? String(visit.table_no) : target,
    merchant, ...aliases, newVisitId, merchant, id, ...(reopenCreditGuard ? [merchant, id] : []));
  function audit(withCents, action, condition) {
    const cols = `merchant,sale_id,action,reason,note,actor,actor_id,amount,${withCents ? 'amount_cents,' : ''}method,ref,sale_ts,impact,ts`;
    const values = withCents ? '?,?,?,?,?,?,?,?,?,?,?,?,?,?' : '?,?,?,?,?,?,?,?,?,?,?,?,?';
    return env.DB.prepare(`INSERT INTO sale_audit (${cols}) SELECT ${values} WHERE ${condition}`)
      .bind(merchant, id, action, reason, '', actor, actorId, legacyAmount,
        ...(withCents ? [saleAmountCents] : []), sale.method || '', sale.ref || '', saleTime,
        action === 'reopen' ? auditImpact : impact, ts);
  }
  const chequeFix = saleVoidStatements(env, merchant, await planSaleVoid(env, merchant, id).catch(() => []),
    { saleId: id, voidTs: ts, now: ts, actor, ref: sale.ref || '' });
  /* L'avoir qui payait la note revient à la cliente, comme à l'annulation
     simple : la note rouverte se réglera de nouveau à son encaissement
     (CodeRabbit #177). Conditionné à CETTE réouverture (void_ts = ts). */
  let creditBack;
  try {
    const [cutoff, zone] = await Promise.all([merchantCutoff(env, merchant), merchantZone(env, merchant)]);
    creditBack = await voidCreditBackStatements(env, merchant, id, ts, actor,
      businessBoundary(addBusinessDays(businessDate(ts + 182 * 86400000, cutoff, zone), 1), cutoff, zone));
  } catch (_) { return json({ error: 'store-credit-unavailable', retry: true }, 503); }
  try {
    let result;
    try { result = await env.DB.batch([...(insertVisit ? [insertVisit] : []), update,
      audit(true, 'void', 'changes() = 1'), audit(true, 'reopen', 'changes() = 1'), ...chequeFix, ...creditBack]); }
    catch (_) { result = await env.DB.batch([...(insertVisit ? [insertVisit] : []), update,
      audit(false, 'void', 'changes() = 1'), audit(false, 'reopen', 'changes() = 1'), ...chequeFix, ...creditBack]); }
    const changed = Number(result?.[insertVisit ? 1 : 0]?.meta?.changes || 0);
    if (!changed) return json({ error: 'table-occupied', message: 'table occupée · rouvrir sur une autre table', table: target }, 409);
  } catch (error) {
    return json({ error: 'reopen-failed', detail: safeDetail('cancel', error) }, 503);
  }
  await voidSaleLoyalty(env, merchant, { id, ref: sale.ref || '' });
  /* La marchandise de la note annulée revient au stock ; la note rouverte la
     ressortira à son propre encaissement (_sale-stock-reversal.js). */
  await reverseSaleStock(env, merchant, { id, ref: sale.ref || '', ts: sale.ts, amount: sale.amount }, { now: ts, actor, source: 'reopen' });
  if (actorId) {
    try { await env.DB.prepare(`INSERT OR IGNORE INTO sale_void_history
      (id,merchant,sale_id,ref,voided_ts,reason,actor_id,amount_cents) VALUES(?,?,?,?,?,?,?,?)`)
      .bind(`${merchant}:${id}`, merchant, id, sale.ref || '', ts, reason, actorId, saleAmountCents).run(); }
    catch (_) { /* Secondary analytics cannot undo the atomic void. */ }
  }
  const floor = await reopenServiceTable(env, merchant, target, newVisitId, covers).catch(() => ({ ok: false }));
  await poke(env, merchant, 'sale-void');
  return json({ ok: true, id, reopened: true, sessionId: newVisitId,
    table: target, originalTable, ref: sale.ref || '', amountCents: saleAmountCents,
    lines: cleanLines(sale.lines), splitFlowId: sale.split_flow_id || '', floorPending: !floor.ok || undefined });
}

export async function onRequestGet({ request, env }) {
  if (!env || !env.DB) return json({ cancellations: [] });
  const url = new URL(request.url);
  const asked = String(url.searchParams.get('merchant') || '').slice(0, 64);
  const merchant = await entitledMerchant(request, env, asked);
  if (!merchant) return json({ error: 'forbidden-merchant' }, 403);
  const from = Math.max(0, Number(url.searchParams.get('from')) || 0);
  if (url.searchParams.get('history') === '1') {
    try {
      const rs = await env.DB.prepare(
        `SELECT id, sale_id AS saleId, ref, voided_ts AS voidedAt, reason,
                actor_id AS actorId, amount_cents AS amountCents
           FROM sale_void_history
          WHERE merchant = ? AND voided_ts >= ?
          ORDER BY voided_ts DESC LIMIT 500`
      ).bind(merchant, from).all();
      return json({ merchant, events: (rs && rs.results) || [] });
    } catch (_) {
      return json({ merchant, events: [], unavailable: true });
    }
  }
  try {
    const rs = await env.DB.prepare(
      `SELECT a.sale_id AS id, a.actor, a.actor_id, a.amount, a.amount_cents, a.method, a.ref,
              a.sale_ts, a.ts, a.reason, a.note, s.label, s.lines
         FROM sale_audit a LEFT JOIN sales s ON s.id = a.sale_id AND s.merchant = a.merchant
        WHERE a.merchant = ? AND a.action = 'void' AND a.ts >= ?
        ORDER BY a.ts DESC LIMIT 200`
    ).bind(merchant, from).all();
    const cancellations = ((rs && rs.results) || []).map((r) => {
      const cents = r.amount_cents != null ? Number(r.amount_cents) : Math.round(Number(r.amount || 0) * 100);
      return {
        ...r,
        amountCents: cents,
        amount: cents / 100,
        lines: cleanLines(r.lines),
      };
    });
    return json({ merchant, cancellations });
  } catch (_) {
    try {
      const rs = await env.DB.prepare(
        `SELECT a.sale_id AS id, a.actor, a.actor_id, a.amount, a.method, a.ref,
                a.sale_ts, a.ts, a.reason, a.note, s.label, s.lines
           FROM sale_audit a LEFT JOIN sales s ON s.id = a.sale_id AND s.merchant = a.merchant
          WHERE a.merchant = ? AND a.action = 'void' AND a.ts >= ?
          ORDER BY a.ts DESC LIMIT 200`
      ).bind(merchant, from).all();
      const cancellations = ((rs && rs.results) || []).map((r) => {
        const cents = Math.round(Number(r.amount || 0) * 100);
        return {
          ...r,
          amountCents: cents,
          amount: cents / 100,
          lines: cleanLines(r.lines),
        };
      });
      return json({ merchant, cancellations });
    } catch (__) {
      // Deploying code before the audit migration must not break Ventes.
      return json({ merchant, cancellations: [] });
    }
  }
}

export async function onRequestPost(ctx) {
  const { request, env } = ctx;
  const waitUntil = typeof ctx.waitUntil === 'function' ? ctx.waitUntil.bind(ctx) : null;
  if (!env || !env.DB) return json({ error: 'no-db' }, 503);
  if (typeof env.DB.batch !== 'function') {
    /* A void is a money mutation plus an audit mutation. Do not run either
       statement through an adapter that cannot provide one transaction. */
    return json({ error: 'atomic-cancel-unavailable' }, 503);
  }
  let body;
  try { body = await request.json(); } catch (_) { return json({ error: 'bad-json' }, 400); }

  const merchant = String((body && body.merchant) || '').slice(0, 64);
  const id = String((body && body.id) || '').slice(0, 64);
  const source = String((body && body.source) || 'cashier').toLowerCase();
  const pin = String((body && body.pin) || '');
  if (!merchant || !id) return json({ error: 'sale-required' }, 400);
  if (source !== 'dashboard' && source !== 'cashier') return json({ error: 'invalid-source' }, 400);

  let actor = 'equipe';
  let actorId = '';
  let actorRole = '';
  let reason = 'employee-cancel';
  let approval = null;
  let dashboardOwner = false;
  if (source === 'dashboard') {
    /* Dashboard cancellation is an owner/operator action, never a public
       browser write. entitledMerchant enforces the active account/tenant. */
    if ((await entitledMerchant(request, env, merchant)) !== merchant) {
      return json({ error: 'forbidden-dashboard' }, 403);
    }
    /* Un gérant qui a déverrouillé le tableau de bord avec son code n'annule
       que si ses droits le permettent (functions/api/_permissions.js). */
    const may = await dashboardMay(request, env, merchant, 'sales.cancel');   // ni verrouillé ni réception (_permissions.js)
    if (may.unavailable) return json({ error: 'permissions-unavailable' }, 503);
    if (!may.ok) return permissionDenied('sales.cancel');
    /* Le patron, c'est un opérateur nommé (op.id) ou une session sans palier
       de personnel (sessionMay ne pose `tier` que sur un gérant ou un
       employé). operatorActor() rend toujours un objet, même pour un simple
       compte : le tester tel quel dispensait AUSSI le gérant déverrouillé par
       son code de la règle d'accord du patron (codeMayAct, plus bas). */
    const op = await operatorActor(request, env);
    const isOp = !!(op && op.id);
    dashboardOwner = isOp || (!!may.ok && may.tier == null && !may.staff);
    actor = String(isOp ? op.label : (may.staff && may.staff.name) || (dashboardOwner ? 'propriétaire' : 'gérant')).slice(0, 80);
    actorId = await dashboardActorId(request, env);
    actorRole = dashboardOwner ? 'dashboard-owner' : 'dashboard-manager';
    reason = 'dashboard-cancel';
  } else if (body.ownerApproval) {
    /* Le patron a accepté CETTE annulation depuis son téléphone
       (functions/api/_owner-approvals.js) : pas de code, la caisse appairée
       présente l'accord, relu ici contre la vente demandée. */
    if (!(await isTillFor(request, env, merchant))) return json({ error: 'till-required' }, 403);
    approval = await approvedFor(env, merchant, String(body.ownerApproval), 'cancel-sale', id);
    if (!approval) return json({ error: 'owner-approval-invalid' }, 403);
    actor = String(approval.decided_by || 'Propriétaire').slice(0, 80);
    actorId = 'owner:approval';
    actorRole = 'owner';
  } else {
    const verified = await verifyStaffCredential(request, env, merchant, pin, { requireTill: true });
    if (!verified.ok) {
      if (verified.response) return verified.response;
      return json({ error: verified.error }, verified.status);
    }
    const staff = verified.staff;
    const perm = body.reopen ? 'sales.reopen' : 'sales.cancel';
    const ruling = await decide(env, merchant, staff, perm, isManagerRole(staff.role));
    if (ruling.unavailable) return json({ error: 'permissions-unavailable' }, 503);
    if (!ruling.ok) return ruling.configured ? permissionDenied(perm, { error: 'manager-required' }) : json({ error: 'manager-required' }, 403);
    actor = String(staff.name || staff.role || 'Manager').slice(0, 80);
    actorId = staff.id ? `staff:${String(staff.id).slice(0, 80)}` : '';
    actorRole = String(staff.role || '').slice(0, 80);
  }

  let sale;
  try {
    sale = await env.DB.prepare(
      `SELECT id, amount, amount_cents, method, label, ref, ts, lines, void_ts, session_id, split_flow_id
         FROM sales WHERE id = ? AND merchant = ? LIMIT 1`
    ).bind(id, merchant).first();
  } catch (e) {
    try {
      sale = await env.DB.prepare(
        `SELECT id, amount, method, label, ref, ts, lines, void_ts
           FROM sales WHERE id = ? AND merchant = ? LIMIT 1`
      ).bind(id, merchant).first();
    } catch (e2) {
      return json({ error: 'migration-needed', detail: safeDetail('cancel', e2) }, 503);
    }
  }
  if (!sale) return json({ error: 'sale-not-found' }, 404);
  await ensureCollectionSchema(env.DB);
  const collected = await env.DB.prepare('SELECT 1 FROM delivery_collections WHERE merchant = ? AND sale_id = ? LIMIT 1').bind(merchant, id).first();
  if (collected) return json({ error: 'sale-has-collections' }, 409);

  if (sale.void_ts && !body.reopen) return json({ error: 'already-cancelled' }, 409);

  // The reprint screen only offers today's sales. Keep a second server-side
  // boundary so a modified cashier client cannot cancel old accounting periods.
  // Dashboard owners may cancel a selected sale from the reporting period they
  // are reviewing, subject to the authenticated merchant entitlement above.
  if (source === 'cashier' && !body.reopen && Date.now() - Number(sale.ts || 0) > 36 * 60 * 60 * 1000) {
    return json({ error: 'sale-too-old' }, 409);
  }

  /* Remboursements et avoirs déjà émis : voir alreadyReturned(). Le rejeu d'une
     réouverture déjà faite (sale.void_ts posé) n'est pas concerné. */
  if (!sale.void_ts) {
    const returned = await alreadyReturned(env, merchant, id).catch(() => null);
    if (!returned) return json({ error: 'store-credit-unavailable' }, 503);
    if (returned.totalCents > 0) return refundedResponse(returned);
  }
  /* That read only answers early. Another till can issue a store credit on
     this ticket between it and the void, so the void's own UPDATE refuses a
     ticket with a credit, exactly as it refuses one with a refund. The table
     can be missing on a database that has never issued one: create it, or
     the guard would fail the void instead of passing it. A database that
     cannot hold the table cannot hold a credit either; there the guard is
     left out rather than failing every void. */
  const creditGuard = (await ensureCreditEvents(env))
    ? `AND NOT EXISTS (SELECT 1 FROM store_credit_events WHERE merchant = ? AND ref_id = ? AND action = 'issue')` : '';
  const creditArgs = creditGuard ? [merchant, id] : [];
  /* La vente d'une carte cadeau annule aussi la carte (_gift-cards.js › giftVoid). */
  let gift = null;
  if (!sale.void_ts) {
    try { gift = await giftCardOfSale(env, merchant, sale); } catch (_) { return json({ error: 'store-credit-unavailable' }, 503); }
    if (giftRefusal(gift)) return giftRefused(giftRefusal(gift));
  }

  reason = boundedReason(body && body.reason, reason);
  const saleAmountCents = sale.amount_cents != null
    ? Number(sale.amount_cents)
    : Math.round(Number(sale.amount || 0) * 100);
  const saleAmount = saleAmountCents / 100;
  const legacyAmount = Math.round(saleAmountCents / 100);
  /* Seuls le patron (ou l'opérateur Kiwi) au tableau de bord et un accord valide
     échappent à la règle ; un gérant au tableau de bord y est soumis. */
  if (!approval && !dashboardOwner) {
    const order = await takeawayCents(env, merchant, sale);
    const may = await codeMayAct(env, merchant, 'cancel-sale', Math.max(saleAmountCents, order || 0));
    if (may === null || (order === null && approvalsEnabled(merchant))) return json({ error: 'approval-unavailable' }, 503);
    if (!may) return json({ error: 'owner-approval-required' }, 403);
  }

  const ts = Date.now();
  const impact = JSON.stringify({
    source: source === 'dashboard' ? 'dashboard' : 'cashier-reprint',
    totals: { amount: saleAmount, amountCents: saleAmountCents, count: 1 },
    lines: cleanLines(sale.lines), role: actorRole,
  });
  if (body.reopen) {
    if (source !== 'cashier') return json({ error: 'cashier-reopen-required' }, 403);
    const reopened = await voidAndReopen(env, body, merchant, id, sale, actor, actorId, actorRole, reason,
      saleAmountCents, legacyAmount, impact);
    /* La reprise peut demander un second essai (floorPending) : l'accord reste
       valable tant que la note n'est pas rouverte. */
    if (approval && reopened.status < 300) {
      const done = await reopened.clone().json().catch(() => ({}));
      if (done && done.ok && !done.floorPending) await markUsed(env, merchant, approval.id);
    }
    return reopened;
  }
  try {
    /* Money and its audit trail are one state transition. D1 batch() is the
       production transaction boundary: if either statement fails, neither the
       void nor the audit row commits. The legacy statement shape is retained
       for stores that have not applied amount_cents yet; it is still inside
       the same atomic batch. `changes()` is evaluated by the following
       statement on the same SQLite transaction, so a losing concurrent UPDATE
       cannot satisfy an EXISTS check merely because it has the same actor and
       clock. */
    const card = giftVoid(env, merchant, id, gift, ts, actor);
    const update = env.DB.prepare(
      `UPDATE sales SET void_ts = ?, void_reason = ?, void_note = '', void_actor = ?, void_actor_id = ?
        WHERE id = ? AND merchant = ? AND void_ts IS NULL
          AND NOT EXISTS (SELECT 1 FROM delivery_collections dc WHERE dc.merchant = sales.merchant AND dc.sale_id = sales.id)
         AND NOT EXISTS (SELECT 1 FROM sale_audit WHERE merchant = ? AND sale_id = ? AND action = 'refund')
          ${creditGuard} ${card.guard}
          AND NOT EXISTS (SELECT 1 FROM delivery_collections WHERE merchant = sales.merchant AND sale_id = sales.id)`
    ).bind(ts, reason, actor, actorId, id, merchant, merchant, id, ...creditArgs, ...card.args);
    const auditWithCents = env.DB.prepare(
      `INSERT INTO sale_audit (merchant, sale_id, action, reason, note, actor, actor_id,
                               amount, amount_cents, method, ref, sale_ts, impact, ts)
       SELECT ?,?,?,?,?,?,?,?,?,?,?,?,?,?
        WHERE changes() = 1`
    ).bind(merchant, id, 'void', reason, '', actor, actorId, legacyAmount,
           saleAmountCents, sale.method || '', sale.ref || '', Number(sale.ts) || 0, impact, ts);
    const auditLegacy = env.DB.prepare(
      `INSERT INTO sale_audit (merchant, sale_id, action, reason, note, actor, actor_id,
                               amount, method, ref, sale_ts, impact, ts)
       SELECT ?,?,?,?,?,?,?,?,?,?,?,?,?
        WHERE changes() = 1`
    ).bind(merchant, id, 'void', reason, '', actor, actorId, legacyAmount,
           sale.method || '', sale.ref || '', Number(sale.ts) || 0, impact, ts);

    /* Un chèque rejeté payait ce ticket : sa part revient dans le même lot que
       l'annulation (ligne « Chèque impayé » et note de la cliente réduites ou
       fermées), conditionnée à CETTE annulation (_cheque-debt.js › planSaleVoid). */
    const chequeFix = saleVoidStatements(env, merchant, await planSaleVoid(env, merchant, id).catch(() => []),
      { saleId: id, voidTs: ts, now: ts, actor, ref: sale.ref || '' });
    /* L'avoir qui payait ce ticket revient à la cliente, et une « Livraison reçue »
       annulée rouvre le dû du livreur : sans cela l'argent sortait des deux livres
       (audit du 26 nov.). Les deux ne valent que si CETTE annulation a eu lieu. */
    const [cutoff, zone] = await Promise.all([merchantCutoff(env, merchant), merchantZone(env, merchant)]);
    const creditBack = await voidCreditBackStatements(env, merchant, id, ts, actor,
      businessBoundary(addBusinessDays(businessDate(ts + 182 * 86400000, cutoff, zone), 1), cutoff, zone));
    const collectionBack = env.DB.prepare(
      `DELETE FROM delivery_collections WHERE merchant = ? AND collection_sale_id = ?
         AND EXISTS (SELECT 1 FROM sales WHERE merchant = ? AND id = ? AND void_ts = ?)`
    ).bind(merchant, id, merchant, id, ts);
    let result;
    try { result = await env.DB.batch([update, auditWithCents, ...chequeFix, ...creditBack, ...card.statements, collectionBack]); }
    catch (_) { result = await env.DB.batch([update, auditLegacy, ...chequeFix, ...creditBack, ...card.statements, collectionBack]); }
    const changes = Number(result?.[0]?.meta?.changes ?? result?.[0]?.changes ?? 0);
    if (!changes) {
      /* Perdu contre une annulation concurrente, ou contre un remboursement
         posé entre la lecture et l'écriture : la garde de l'UPDATE a refusé. */
      const returned = await alreadyReturned(env, merchant, id).catch(() => null);
      if (returned && returned.totalCents > 0) return refundedResponse(returned);
      const spent = gift && giftRefusal(await giftCardOfSale(env, merchant, sale).catch(() => null));
      if (spent) return giftRefused(spent);
      return json({ error: 'already-cancelled' }, 409);
    }
  } catch (e) {
    return json({ error: 'cancel-failed', detail: safeDetail('cancel', e) }, 500);
  }
  await voidSaleLoyalty(env, merchant, { id, ref: sale.ref || '' }, waitUntil);
  /* La marchandise de la vente revient au stock, quel que soit l'écran qui
     annule et quel que soit le jour (_sale-stock-reversal.js). */
  const stockBack = reverseSaleStock(env, merchant, { id, ref: sale.ref || '', ts: sale.ts, amount: sale.amount }, { now: ts, actor, source });
  if (waitUntil) waitUntil(stockBack); else await stockBack;
  await cancelVoidedTakeaway(env, merchant, sale, { now: ts, actor, actorId });   // avant le signal plus bas : la cuisine relit

  /* The canonical void and its required audit row are committed above. This
     secondary index is analytics only; a missing migration must not turn an
     already-atomic money transition into an unexplained UI failure. */
  if (actorId) {
    try {
      await env.DB.prepare(
        `INSERT OR IGNORE INTO sale_void_history
           (id, merchant, sale_id, ref, voided_ts, reason, actor_id, amount_cents)
         VALUES (?,?,?,?,?,?,?,?)`
      ).bind(`${merchant}:${id}`, merchant, id, String(sale.ref || '').slice(0, 80), ts,
             reason, actorId, Math.max(0, Math.round(saleAmountCents))).run();
    } catch (_) { /* history unavailable: keep the successful void response */ }
  }

  /* Un chèque encore en portefeuille payait ce ticket : le serveur le nomme pour
     que l'écran propose de l'annuler (le portefeuille le marque « ticket annulé »). */
  let cheques = [];
  try {
    const rs = await env.DB.prepare(`SELECT c.id, c.number, c.amount_cents FROM cheque_links l JOIN cheques c ON c.merchant = l.merchant AND c.id = l.cheque_id
       WHERE l.merchant = ? AND l.link_type = 'sale' AND l.link_id = ? AND c.status = 'received'`).bind(merchant, id).all();
    cheques = ((rs && rs.results) || []).map((c) => ({ id: String(c.id), number: String(c.number || ''), amountCents: Number(c.amount_cents) || 0 }));
  } catch (_) { cheques = []; }

  if (approval) await markUsed(env, merchant, approval.id);
  await poke(env, merchant, 'sale-void');   // les autres caisses retirent la vente tout de suite
  return json({ ok: true, id, ref: sale.ref || '', amount: saleAmount, amountCents: saleAmountCents,
                actor, actor_id: actorId, source, ts, ...(cheques.length ? { cheques } : {}) });
}
