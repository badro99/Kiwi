// POST /api/pressing/cancel — authorize and durably cancel one pressing order.
// The PIN is accepted only here, server-side; the browser receives the proven
// manager identity and never gets a comparison list or a raw PIN record.
//
// Deux façons de prouver qui annule :
//   · le comptoir envoie le code manager ({merchant, orderId, pin}) ;
//   · le tableau de bord n'a pas de code à saisir : le propriétaire y est déjà
//     connecté, et un opérateur nommé aussi. Sans cette voie le bouton
//     « Annuler » du tableau de bord écrivait l'annulation dans le navigateur
//     seulement, le serveur refusait ensuite cette copie (une annulation ne
//     s'enregistre qu'ici) et la caisse gardait la commande vivante.
import { sessionTier } from '../../auth/_session-tier.js';
import {
  activeAccountSession, employeeRoleOpensDashboard, entitledMerchant, isOperator, json,
  operatorActor, slugMerchant,
} from '../../auth/_lib.js';
import { verifyStaffCredential, isShiftProof } from '../../auth/_till-shift.js';
import { poke } from '../_live.js';

const MAX_DOCUMENT = 1500000;

export async function onRequestPost(context) {
  const { request, env } = context;
  if (!env || !env.DB || !env.AUTH_SECRET) return json({ error: 'not-configured' }, 503);

  let body;
  try { body = await request.json(); } catch (_) { return json({ error: 'bad-json' }, 400); }
  const merchant = slugMerchant(body && body.merchant);
  const orderId = String(body && body.orderId || '').trim().slice(0, 40);
  const pin = String(body && body.pin || '').trim();
  if (!merchant || !orderId) return json({ error: 'bad-request' }, 400);

  /* Le propriétaire connecté (ou l'opérateur nommé) n'a pas de code à fournir.
     entitledMerchant() retombe sur les marchands de démonstration quand il n'y
     a ni session ni opérateur : on exige donc une vraie session active. */
  let staff = null;
  if (!pin) {
    try {
      const sess = await activeAccountSession(request, env);
      /* La session du compte au palier gérant au moins : une réception ouverte au
         comptoir n'annule pas sans code, et elle ne signe jamais « Propriétaire »
         sous un palier plus bas (CodeRabbit #58). */
      const st = sess && sess.aid ? await sessionTier(request, env) : { tier: null };
      if (sess && sess.aid && !st.unavailable && (st.tier === 'owner' || st.tier === 'manager')
          && (await entitledMerchant(request, env, merchant)) === merchant) {
        let name = '';
        try {
          const acc = await env.DB.prepare('SELECT name FROM accounts WHERE id = ?').bind(sess.aid).first();
          name = String((acc && acc.name) || '');
        } catch (_) {}
        staff = st.tier === 'owner'
          ? { id: 'account:' + sess.aid, name: name || 'Propriétaire', role: 'owner' }
          : { id: 'account:' + sess.aid + ':manager', name: (name || 'Compte') + ' · gérant', role: 'manager' };
      } else if (await isOperator(request, env)) {
        const op = await operatorActor(request, env);
        staff = { id: op.id ? 'operator:' + op.id : 'operator', name: op.label || 'equipe', role: 'operator' };
      }
    } catch (_) { staff = null; }
    if (!staff) return json({ error: 'bad-request' }, 400);
  } else {
    if (!/^\d{4}$/.test(pin) && !isShiftProof(pin)) return json({ error: 'bad-request' }, 400);
    const verified = await verifyStaffCredential(request, env, merchant, pin, { requireTill: true });
    if (!verified.ok) {
      if (verified.response) return verified.response;
      return json({ error: verified.error || 'unauthorized' }, verified.status || 403);
    }
    if (!employeeRoleOpensDashboard(verified.staff && verified.staff.role)) {
      return json({ error: 'manager-required' }, 403);
    }
    staff = verified.staff;
  }

  let current;
  try {
    current = await env.DB.prepare(
      'SELECT data, rev FROM store_docs WHERE merchant=? AND feature=\'pressing-orders\''
    ).bind(merchant).first();
  } catch (_) { return json({ error: 'unmigrated' }, 503); }
  if (!current) return json({ error: 'order-not-found' }, 404);

  let doc;
  try { doc = JSON.parse(current.data); } catch (_) { return json({ error: 'corrupt-document' }, 503); }
  if (!doc || !Array.isArray(doc.orders)) return json({ error: 'corrupt-document' }, 503);
  const order = doc.orders.find((row) => row && row.id === orderId);
  if (!order) return json({ error: 'order-not-found' }, 404);

  const actor = {
    id: String(staff.id || '').slice(0, 80),
    name: String(staff.name || '').slice(0, 100),
    role: String(staff.role || '').slice(0, 40),
  };
  if (!actor.id && !actor.name) return json({ error: 'identity-unavailable' }, 503);
  if (order.cancelledAt) {
    return json({ ok: true, alreadyCancelled: true, orderId, actor: order.cancelledBy || actor, cancelledAt: order.cancelledAt, rev: current.rev || 0 });
  }
  if (order.collectedAt || (Array.isArray(order.pieces) && order.pieces.some((piece) => piece && piece.status === 'livre'))) {
    return json({ error: 'order-already-collected' }, 409);
  }

  const refundDueCents = Math.round(Number(order.pay?.paid || 0) * 100);
  if (!Number.isSafeInteger(refundDueCents) || refundDueCents < 0) return json({ error: 'invalid-payment' }, 409);
  const cancelledAt = new Date().toISOString();
  const refundDue = refundDueCents / 100;
  const refundEntry = { id: 'cancel:' + orderId, kind: 'refund-due', amountCents: refundDueCents, at: cancelledAt, actor };
  doc.orders = doc.orders.map((row) => row && row.id === orderId
    ? { ...row, refundDue, refundEntry, cancelledAt, cancelledBy: actor, rack: null, updatedAt: Date.parse(cancelledAt) }
    : row);
  const cancellations = Array.isArray(doc.cancellations) ? doc.cancellations.filter((row) => row && row.id !== orderId) : [];
  cancellations.push({ id: orderId, refundDue, refundEntry, cancelledAt, cancelledBy: actor });
  doc.cancellations = cancellations;
  doc.updatedAt = Date.now();
  const text = JSON.stringify(doc);
  if (text.length > MAX_DOCUMENT) return json({ error: 'too-large' }, 413);

  const serverRev = Number(current.rev) || 0;
  const nextRev = serverRev + 1;
  let written;
  try {
    written = await env.DB.prepare(
      'UPDATE store_docs SET data=?, rev=?, updated_ts=? WHERE merchant=? AND feature=\'pressing-orders\' AND rev=?'
    ).bind(text, nextRev, Date.now(), merchant, serverRev).run();
  } catch (_) { return json({ error: 'write-failed' }, 500); }
  if (Number(written.meta?.changes) !== 1) return json({ error: 'stale', feature: 'pressing-orders' }, 409);

  await poke(env, merchant, 'pressing-orders');
  return json({ ok: true, orderId, actor, cancelledAt, rev: nextRev });
}
