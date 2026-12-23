// /api/sale/method
//
// POST — corrects how one completed sale was paid (« Corriger le paiement »):
// a sale rung up as card that the customer paid in cash, or the reverse. The
// ticket keeps its number, its lines and its amount; only `method` and
// `payment_parts` move, in one batch with a sale_audit row (action 'method')
// naming who changed what. Every revenue surface reads the new method on its
// next pass (the sales_change_log trigger records the update), and the till
// that holds the sale rewrites its own journal from the feed, so the drawer
// and the Z agree with the server.
//
// Who: a manager code (or the shift proof of a manager on duty) on the shop's
// paired till, for a sale of the current business day; or the owner/operator
// from the dashboard, for a sale of the last 31 days. Same permission as a
// cancellation (`sales.cancel`): moving cash to card is how a drawer gets
// emptied, so it is not a cashier's call.
//
// What is never corrected here: split payments, cheques (they live in the
// cheque wallet), customer credit, deliveries, store credit, voided sales,
// sales already refunded or turned into a credit note (the refund carries its
// own method) and deliveries with collections.

import { safeDetail } from '../_safe-detail.js';
import { entitledMerchant, json, operatorActor, readCookie, readSession, SESS_COOKIE } from '../../auth/_lib.js';
import { verifyStaffCredential } from '../../auth/_till-shift.js';
import { businessDate, merchantCutoff, merchantZone } from '../_business-day.js';
import { creditsIssuedCents, refundsIssuedCents } from '../_store-credit-ledger.js';
import { ensureCollectionSchema } from '../receivables.js';
import { decide, dashboardMay, permissionDenied } from '../_permissions.js';
import { codeMayAct } from '../_owner-approvals.js';
import { poke } from '../_live.js';

/* Les seuls modes qu'on échange l'un contre l'autre sans toucher à un autre
 * livre : l'argent est entré, seule sa forme était fausse. */
export const CORRECTABLE = new Set(['cash', 'card', 'transfer']);
const DASHBOARD_DAYS = 31;

const MANAGER_ROLES = new Set([
  'manager', 'owner', 'proprietaire', 'proprietary', 'admin', 'administrateur',
  'direction', 'gerant', 'responsable', 'superviseur', 'manager-owner',
]);
function isManagerRole(role) {
  const value = String(role || '').toLowerCase().normalize('NFD')
    .replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  return MANAGER_ROLES.has(value) || /(?:^|-)manager$/.test(value);
}

async function dashboardActorId(request, env) {
  const op = await operatorActor(request, env);
  if (op && op.id) return `operator:${String(op.id).slice(0, 80)}`;
  try {
    const session = await readSession(readCookie(request, SESS_COOKIE), env.AUTH_SECRET);
    return session && session.aid ? `account:${String(session.aid).slice(0, 80)}` : '';
  } catch (_) { return ''; }
}

/* La part unique d'une vente, ou null quand elle a été payée de plusieurs façons. */
export function singlePart(sale) {
  const cents = sale.amount_cents != null ? Math.round(Number(sale.amount_cents)) : Math.round(Number(sale.amount || 0) * 100);
  let parts = null;
  try { parts = sale.payment_parts ? JSON.parse(sale.payment_parts) : null; } catch (_) { return null; }
  if (parts != null && !Array.isArray(parts)) return null;
  const paid = (parts || []).filter((p) => p && Math.round(Number(p.amountCents) || 0) > 0);
  if (paid.length > 1) return null;
  if (paid.length === 1 && String(paid[0].method || '') !== String(sale.method || '')) return null;
  return { method: String(sale.method || ''), cents, hadParts: paid.length === 1 };
}

export async function onRequestPost(ctx) {
  const { request, env } = ctx;
  if (!env || !env.DB) return json({ error: 'no-db' }, 503);
  if (typeof env.DB.batch !== 'function') return json({ error: 'atomic-method-unavailable' }, 503);
  let body;
  try { body = await request.json(); } catch (_) { return json({ error: 'bad-json' }, 400); }

  const merchant = String((body && body.merchant) || '').slice(0, 64);
  const id = String((body && body.id) || '').slice(0, 64);
  const method = String((body && body.method) || '').toLowerCase();
  const source = String((body && body.source) || 'cashier').toLowerCase();
  if (!merchant || !id) return json({ error: 'sale-required' }, 400);
  if (!CORRECTABLE.has(method)) return json({ error: 'bad-method' }, 400);
  if (source !== 'dashboard' && source !== 'cashier') return json({ error: 'invalid-source' }, 400);

  let actor, actorId, actorRole, ownerSide = false;
  if (source === 'dashboard') {
    if ((await entitledMerchant(request, env, merchant)) !== merchant) return json({ error: 'forbidden-dashboard' }, 403);
    const may = await dashboardMay(request, env, merchant, 'sales.cancel');   // ni verrouillé ni réception (_permissions.js)
    if (may.unavailable) return json({ error: 'permissions-unavailable' }, 503);
    if (!may.ok) return permissionDenied('sales.cancel');
    /* operatorActor() answers { id: '' } for a plain owner session: only an id names an operator. */
    const op = await operatorActor(request, env);
    const isOp = !!(op && op.id);
    ownerSide = isOp || (!!may.ok && may.tier == null && !may.staff);   // un gérant déverrouillé par son code porte un palier (sessionMay)
    actor = String(isOp ? op.label : (may.staff && may.staff.name) || (ownerSide ? 'propriétaire' : 'gérant')).slice(0, 80);
    actorId = await dashboardActorId(request, env);
    actorRole = isOp ? 'operator' : ownerSide ? 'dashboard-owner' : 'dashboard-manager';
  } else {
    const verified = await verifyStaffCredential(request, env, merchant, String((body && body.pin) || ''), { requireTill: true });
    if (!verified.ok) return verified.response || json({ error: verified.error }, verified.status);
    const staff = verified.staff;
    const ruling = await decide(env, merchant, staff, 'sales.cancel', isManagerRole(staff.role));
    if (ruling.unavailable) return json({ error: 'permissions-unavailable' }, 503);
    if (!ruling.ok) return ruling.configured ? permissionDenied('sales.cancel', { error: 'manager-required' }) : json({ error: 'manager-required' }, 403);
    actor = String(staff.name || staff.role || 'Manager').slice(0, 80);
    actorId = staff.id ? `staff:${String(staff.id).slice(0, 80)}` : '';
    actorRole = String(staff.role || '').slice(0, 80);
  }

  let sale;
  try {
    sale = await env.DB.prepare(
      `SELECT id, amount, amount_cents, method, payment_parts, ref, ts, void_ts
         FROM sales WHERE id = ? AND merchant = ? LIMIT 1`
    ).bind(id, merchant).first();
  } catch (e) { return json({ error: 'migration-needed', detail: safeDetail('method', e) }, 503); }
  if (!sale) return json({ error: 'sale-not-found' }, 404);
  if (sale.void_ts) return json({ error: 'already-cancelled' }, 409);
  const part = singlePart(sale);
  if (!part) return json({ error: 'split-payment' }, 409);
  if (!CORRECTABLE.has(part.method)) return json({ error: 'method-not-correctable', method: part.method }, 409);
  if (!(part.cents > 0)) return json({ error: 'nothing-paid' }, 409);
  if (part.method === method) return json({ ok: true, id, ref: sale.ref || '', method, unchanged: true });

  const now = Date.now();
  const [cutoff, zone] = await Promise.all([merchantCutoff(env, merchant), merchantZone(env, merchant)]);
  const saleTs = Number(sale.ts) || 0;
  if (source === 'cashier' && businessDate(saleTs, cutoff, zone) !== businessDate(now, cutoff, zone)) {
    return json({ error: 'sale-not-current-business-day' }, 409);
  }
  if (source === 'dashboard' && now - saleTs > DASHBOARD_DAYS * 86400000) return json({ error: 'sale-too-old' }, 409);
  /* Le patron qui veut accepter lui-même chaque annulation depuis son téléphone
     (functions/api/_owner-approvals.js) n'a pas à voir des espèces passer en
     carte sur un simple code manager : même règle, même montant. Sans accord
     possible ici, la caisse le renvoie au tableau de bord, où lui corrige. */
  if (!ownerSide) {
    const may = await codeMayAct(env, merchant, 'cancel-sale', part.cents);
    if (may === null) return json({ error: 'approval-unavailable' }, 503);
    if (!may) return json({ error: 'owner-approval-required' }, 403);
  }

  await ensureCollectionSchema(env.DB);
  const collected = await env.DB.prepare('SELECT 1 FROM delivery_collections WHERE merchant = ? AND sale_id = ? LIMIT 1').bind(merchant, id).first();
  if (collected) return json({ error: 'sale-has-collections' }, 409);
  const [refunded, credited] = await Promise.all([
    refundsIssuedCents(env, merchant, id).catch(() => null), creditsIssuedCents(env, merchant, id).catch(() => null),
  ]);
  if (refunded == null || credited == null) return json({ error: 'store-credit-unavailable' }, 503);
  if (refunded + credited > 0) return json({ error: 'sale-has-refunds', refundedCents: refunded, creditedCents: credited }, 409);

  const parts = JSON.stringify([{ method, amountCents: part.cents }]);
  const impact = JSON.stringify({ from: part.method, to: method, source, role: actorRole, amountCents: part.cents });
  try {
    /* La garde reprend la lecture : même mode, même parts, toujours vivante et
       jamais remboursée. Une autre correction, une annulation ou un retour posés
       entre les deux font perdre celle-ci (0 ligne), et l'audit ne s'écrit pas. */
    const update = env.DB.prepare(
      `UPDATE sales SET method = ?, payment_parts = ?
        WHERE id = ? AND merchant = ? AND void_ts IS NULL AND method = ?
          AND COALESCE(payment_parts, '') = COALESCE(?, '')
          AND NOT EXISTS (SELECT 1 FROM sale_audit WHERE merchant = ? AND sale_id = ? AND action = 'refund')
          AND NOT EXISTS (SELECT 1 FROM delivery_collections dc WHERE dc.merchant = sales.merchant AND dc.sale_id = sales.id)`
    ).bind(method, parts, id, merchant, part.method, sale.payment_parts == null ? null : String(sale.payment_parts), merchant, id);
    const audit = env.DB.prepare(
      `INSERT INTO sale_audit (merchant, sale_id, action, reason, note, actor, actor_id,
                               amount, amount_cents, method, ref, sale_ts, impact, ts)
       SELECT ?,?,?,?,?,?,?,?,?,?,?,?,?,? WHERE changes() = 1`
    ).bind(merchant, id, 'method', 'method-correction', `${part.method}->${method}`, actor, actorId,
      Math.round(part.cents / 100), part.cents, method, sale.ref || '', saleTs, impact, now);
    const result = await env.DB.batch([update, audit]);
    const changes = Number(result?.[0]?.meta?.changes ?? result?.[0]?.changes ?? 0);
    if (!changes) return json({ error: 'sale-changed' }, 409);
  } catch (e) {
    return json({ error: 'method-failed', detail: safeDetail('method', e) }, 500);
  }
  await poke(env, merchant, 'sale-method');
  return json({ ok: true, id, ref: sale.ref || '', from: part.method, method, amountCents: part.cents, actor, ts: now });
}
