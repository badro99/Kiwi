import { sessionGuard } from './_permissions.js';
import { sessionTierAtLeast } from '../auth/_session-tier.js';
import { resolveClientId } from './clients.js';
// /api/store-credits — server-authoritative Maison store-credit ledger.
//
// Credits are liabilities, not browser preferences.  Issuance and redemption
// therefore live in D1, are tenant scoped and append an immutable event.  The
// request id is the idempotency key: retries cannot issue or spend twice.

import {
  activeEmployee, employeeRoleOpensDashboard, entitledMerchant, isOperator, json, readCookie,
  readManagerRefundProof, readSession, SESS_COOKIE, storeOwner,
} from '../auth/_lib.js';
import { storeSubscriptionPending, storeSuspended } from './_private.js';
import { poke } from './_live.js';
import { isGiftSale, sellGiftCard } from './_gift-cards.js';
import { returnWindowError } from './_return-window.js';
import { addBusinessDays, businessBoundary, businessDate, merchantCutoff, merchantZone } from './_business-day.js';

const MAX_CENTS = 20000000;
const clean = (value, max = 120) => String(value == null ? '' : value).trim().slice(0, max);
const cleanId = (value, max = 96) => clean(value, max).replace(/[^A-Za-z0-9:._-]/g, '');
const amount = (value) => {
  const n = Math.round(Number(value));
  return Number.isSafeInteger(n) && n > 0 && n <= MAX_CENTS ? n : 0;
};
const signedAmount = (value) => {
  const n = Math.round(Number(value));
  return Number.isSafeInteger(n) && n !== 0 && Math.abs(n) <= MAX_CENTS ? n : 0;
};
const now = () => Date.now();

async function ensureSchema(env) {
  // Schema owned by migrations 0001–0010.
}

async function actorName(request, env, merchant) {
  try {
    const employee = await activeEmployee(request, env, merchant);
    const member = employee && employee.member;
    const name = clean(member && (member.name || [member.firstName, member.lastName].filter(Boolean).join(' ')), 100);
    if (name) return name;
  } catch (_) {}
  return 'Caisse';
}

async function mayCancelCredit(request, env, merchant) {
  try { if (await isOperator(request, env)) return true; } catch (_) {}
  try {
    const session = await readSession(readCookie(request, SESS_COOKIE), env && env.AUTH_SECRET);
    /* Le compte du patron, au palier gérant au moins : une réception ou un
       tableau verrouillé au comptoir passe par le code d'un responsable,
       comme une caisse (CodeRabbit, 9 déc. 2026). */
    if (session && session.aid && await storeOwner(env, merchant) === session.aid) return sessionTierAtLeast(request, env, 'manager');
  } catch (_) {}
  try {
    const employee = await activeEmployee(request, env, merchant);
    const member = employee && employee.member;
    const role = clean(member && (member.function || member.role || member.title), 80)
      .normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
    return /proprietaire|owner|gerant|manager|responsable|admin/.test(role);
  } catch (_) { return false; }
}

/* Émettre un avoir, c'est créer une dette : même autorité qu'un remboursement.
 * Soit la session propriétaire / opérateur / un employé responsable
 * (mayCancelCredit), soit la capacité signée que /api/pin/verify délivre après
 * avoir vérifié CÔTÉ SERVEUR le code d'un responsable (verifyStaffPin), liée à
 * cette émission exacte : marchand, identifiant de requête, ticket, montant et
 * moyen « avoir ». Le code n'entre jamais ici, et ce fichier ne compare rien. */
/* Rend aussi le nom du responsable qui a donné son accord (vide quand la
   session elle-même en a le droit) : le registre l'inscrit comme émetteur, au
   lieu d'un « Caisse » qui ne dit pas qui a créé la dette. */
/* L'empreinte d'un accord signé. L'accord ne lie que les 64 premiers caractères
 * de l'identifiant de requête, et un identifiant de retour de la caisse en fait
 * souvent plus (stableCreditIssueId) : deux retours du même ticket, même montant,
 * pouvaient donc se partager un accord. L'empreinte est inscrite sur l'avoir
 * émis, et un accord déjà inscrit sur un autre avoir du même ticket est refusé :
 * un accord, un avoir (tools/avoir-approval-single-use-test.mjs). */
async function approvalKey(token) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(String(token || '')));
  return Array.from(new Uint8Array(digest).slice(0, 16), (b) => b.toString(16).padStart(2, '0')).join('');
}

async function issueAuthority(request, env, merchant, { approval, requestId, originalSaleId, cents }) {
  /* L'accord signé passe en premier : sur une tablette où le propriétaire est
     aussi connecté au tableau de bord, la session suffisait et le nom du
     responsable qui venait de frapper son code se perdait. */
  const proof = await readManagerRefundProof(String(approval || '').slice(0, 1400), env && env.AUTH_SECRET);
  const signed = !!(proof && proof.merchant === merchant
    && proof.refundId === requestId.slice(0, 64)
    && proof.originalSaleId === originalSaleId.slice(0, 64)
    && Number(proof.amountCents) === cents
    && proof.refundMethod === 'avoir'
    && proof.staffId && proof.staffName && employeeRoleOpensDashboard(proof.staffRole));
  if (signed) return { ok: true, approver: clean(proof.staffName, 100), proof, approvalKey: await approvalKey(approval) };
  /* Une session de responsable ou de propriétaire est elle-même l'accord : elle peut lever la fenêtre de retour. */
  return { ok: await mayCancelCredit(request, env, merchant), approver: '', proof: { windowOverride: true } };
}

const HISTORY_KEEP = 100;

export function view(row, events = []) {
  return {
    id: clean(row.id, 96), code: clean(row.code, 40), customerId: clean(row.customer_id, 96),
    customerName: clean(row.customer_name, 120), originalSaleId: clean(row.original_sale_id, 96),
    originalRef: clean(row.original_ref, 40), amountCents: Number(row.amount_cents || 0),
    balanceCents: Number(row.balance_cents || 0), status: clean(row.status, 20),
    expiresAt: Number(row.expires_ts || 0), reason: clean(row.reason, 160),
    issuedBy: clean(row.issued_by, 100), createdAt: Number(row.created_ts || 0),
    updatedAt: Number(row.updated_ts || 0),
    events,
  };
}

function eventView(row) {
  let detail = {};
  const rawDetail = clean(row.detail, 12000);
  try { detail = JSON.parse(rawDetail || '{}') || {}; }
  catch (_) { detail = rawDetail ? { note: rawDetail } : {}; }
  return {
    id: clean(row.id, 96), action: clean(row.action, 20), amountCents: Number(row.amount_cents || 0),
    balanceAfterCents: Number(row.balance_after_cents || 0), refId: clean(row.ref_id, 96),
    actor: clean(row.actor, 100), ts: Number(row.ts || 0),
    lines: Array.isArray(detail.lines) ? detail.lines : [], resellable: detail.resellable !== false,
    note: clean(detail.note || detail.reason || '', 500),
  };
}

/* Un bon se recopie à la main depuis le papier. L'ancien alphabet (base 36)
   mêlait O et 0, I, L et 1 : « AV-07OUG9E0R… » tapé avec un zéro de trop ne
   retrouvait plus rien. Les nouveaux codes n'ont que des signes sans sosie
   (Crockford : ni I, ni L, ni O, ni U), et la recherche plie les sosies des
   anciens, si bien qu'un bon déjà imprimé se retrouve aussi. */
const CODE_ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
/* Un avoir « sans date limite » (réglage Reçu · Validité des bons laissé vide) :
   une échéance lointaine plutôt qu'un NULL, pour que chaque lecture « active »
   (expires_ts >= maintenant) reste la même requête. Les caisses lisent l'an
   2900 et plus comme « sans date limite ». */
export const NO_EXPIRY_TS = Date.UTC(2999, 11, 31);
const MAX_VALIDITY_DAYS = 3650;
/* L'échéance d'un avoir : jusqu'à la bascule (05:00) du lendemain du jour J
   dans le fuseau du magasin. `noExpiry` l'emporte ; sinon 1 jour à 10 ans,
   182 jours quand la caisse ne dit rien (caisses d'avant le réglage). */
export async function creditExpiry(env, merchant, at, body) {
  if (body && body.noExpiry === true) return NO_EXPIRY_TS;
  const requested = Math.min(at + MAX_VALIDITY_DAYS * 86400000, Math.max(at + 86400000, Number(body && body.expiresAt) || at + 182 * 86400000));
  const [cutoff, zone] = await Promise.all([merchantCutoff(env, merchant), merchantZone(env, merchant)]);
  return businessBoundary(addBusinessDays(businessDate(requested, cutoff, zone), 1), cutoff, zone);
}

export function generatedCode() {
  const bytes = new Uint8Array(14);
  crypto.getRandomValues(bytes);
  return `AV-${Array.from(bytes, (b) => CODE_ALPHABET[b & 31]).join('')}`;
}
export function foldedCode(raw) {
  return String(raw || '').toUpperCase().replace(/[\s‐-―−_]+/g, '-').replace(/[^A-Z0-9-]/g, '')
    .replace(/O/g, '0').replace(/[IL]/g, '1').slice(0, 40);
}
const FOLDED_CODE_SQL = "REPLACE(REPLACE(REPLACE(REPLACE(code, '-', ''), 'O', '0'), 'I', '1'), 'L', '1')";
/* Le tiret ne compte pas : une caisse demandait « CC2KD… » pour la carte « CC-2KD… » vendue sur l'autre caisse et
   s'entendait dire qu'elle n'existe pas (25 déc. 2026). Une douchette AZERTY écrit « 6 » à la place du tiret. */
export const askedCode = (raw) => foldedCode(raw).replace(/-/g, '').replace(/^AV6(?=[0-9A-Z]{14}$)/, 'AV').replace(/^CC6(?=[0-9A-Z]{12}$)/, 'CC');

async function merchantFor(request, env, asked) {
  const merchant = await entitledMerchant(request, env, asked, { allowTill: true, allowEmployee: true });
  return merchant && merchant === asked ? merchant : '';
}

export async function onRequestGet(ctx) {
  try { return await readCredits(ctx); }
  catch (_) { return json({ error: 'store-credit-unavailable' }, 503); }
}
async function readCredits({ request, env }) {
  if (!env || !env.DB) return json({ error: 'no-db' }, 503);
  const url = new URL(request.url);
  const asked = clean(url.searchParams.get('merchant'), 64);
  const merchant = await merchantFor(request, env, asked);
  if (!merchant) return json({ error: 'unauthorized' }, 401);
  await ensureSchema(env);
  const code = clean(url.searchParams.get('code'), 40);
  const customerId = await resolveClientId(env, merchant, cleanId(url.searchParams.get('customerId'), 96));
  const active = url.searchParams.get('active') === '1';
  const clauses = ['merchant = ?'];
  /** @type {(string | number)[]} */
  const binds = [merchant];
  if (code) { clauses.push(`${FOLDED_CODE_SQL} = ?`); binds.push(askedCode(code)); }
  if (customerId) { clauses.push('customer_id = ?'); binds.push(customerId); }
  if (active) { clauses.push("status = 'active' AND balance_cents > 0 AND expires_ts >= ?"); binds.push(now()); }
  const selected = `SELECT id FROM store_credits WHERE ${clauses.join(' AND ')} ORDER BY updated_ts DESC LIMIT 500`;
  const rows = await env.DB.prepare(
    `SELECT * FROM store_credits WHERE ${clauses.join(' AND ')} ORDER BY updated_ts DESC LIMIT 500`
  ).bind(...binds).all();
  const credits = (rows && rows.results) || [];
  /* L'historique de CHAQUE avoir rendu, ses HISTORY_KEEP derniers événements.
     On lisait les 5000 derniers événements du commerce : derrière eux, un avoir
     plus ancien affichait un historique vide sans le dire. Au-delà de la
     borne, l'avoir porte historyTruncated. */
  const byCredit = new Map();
  if (credits.length) {
    const events = await env.DB.prepare(
      `SELECT * FROM (
         SELECT e.*, ROW_NUMBER() OVER (PARTITION BY e.credit_id ORDER BY e.ts DESC, e.id DESC) AS rn
           FROM store_credit_events e WHERE e.merchant = ? AND e.credit_id IN (${selected})
       ) WHERE rn <= ? ORDER BY ts DESC, id DESC`
    ).bind(merchant, ...binds, HISTORY_KEEP + 1).all();
    ((events && events.results) || []).forEach((row) => {
      const list = byCredit.get(row.credit_id) || [];
      list.push(eventView(row)); byCredit.set(row.credit_id, list);
    });
  }
  return json({ merchant, credits: credits.map((row) => {
    const events = byCredit.get(row.id) || [];
    return { ...view(row, events.slice(0, HISTORY_KEEP)), historyTruncated: events.length > HISTORY_KEEP };
  }) });
}

export async function onRequestPost({ request, env }) {
  if (!env || !env.DB) return json({ error: 'no-db' }, 503);
  let body;
  try { body = await request.json(); } catch (_) { return json({ error: 'bad-json' }, 400); }
  const asked = clean(body && body.merchant, 64);
  const merchant = await merchantFor(request, env, asked);
  if (!merchant) return json({ error: 'unauthorized' }, 401);
  if (await storeSuspended(env, merchant)) return json({ error: 'store-suspended' }, 423);
  if (await storeSubscriptionPending(env, merchant)) return json({ error: 'subscription-required' }, 402);
  await ensureSchema(env);

  const action = clean(body && body.action, 20);
  const requestId = cleanId(body && body.id, 96);
  const cents = amount(body && body.amountCents);
  const delta = signedAmount(body && body.deltaCents);
  if (!requestId || !['issue', 'gift', 'redeem', 'redeem-batch', 'cancel', 'adjust', 'edit'].includes(action)) return json({ error: 'invalid-request' }, 400);
  if ((action === 'cancel' || action === 'adjust') && !await mayCancelCredit(request, env, merchant)) return json({ error: 'manager-required' }, 403);
  if (action === 'cancel' || action === 'adjust') { const denied = await sessionGuard(request, env, merchant, 'customers.balance'); if (denied) return denied; } // droits par personne (_permissions.js)
  if (action === 'adjust' ? !delta : (action !== 'cancel' && action !== 'redeem-batch' && action !== 'edit' && action !== 'gift' && !cents)) return json({ error: 'bad-amount' }, 400);
  const eventId = `${requestId}:${action}`;
  const at = now();
  const actor = await actorName(request, env, merchant);

  const prior = action === 'redeem-batch' ? null
    : await env.DB.prepare('SELECT * FROM store_credit_events WHERE merchant = ? AND id = ?').bind(merchant, eventId).first();
  if (prior) {
    const expectedAmount = action === 'adjust' ? delta : cents;
    if (action !== 'cancel' && Number(prior.amount_cents) !== expectedAmount) return json({ error: 'idempotency-conflict' }, 409);
    const credit = await env.DB.prepare('SELECT * FROM store_credits WHERE merchant = ? AND id = ?').bind(merchant, prior.credit_id).first();
    return credit ? json({ ok: true, replay: true, credit: view(credit) }) : json({ error: 'ledger-incomplete' }, 503);
  }

  /* Une carte cadeau : un avoir acheté, une dette et pas une vente (_gift-cards.js).
     Créer une dette demande la même autorité qu'un avoir : l'accord signé d'un
     responsable lié à CETTE carte et à CE montant, ou une session de responsable. */
  if (action === 'gift') {
    /* L'accord signé ne lie que 64 signes (« gift:» + 59) : au-delà, deux cartes
       partageraient le même accord. */
    if (requestId.length > 59) return json({ error: 'invalid-request' }, 400);
    const authority = await issueAuthority(request, env, merchant, {
      approval: body && body.approval, requestId, originalSaleId: 'gift:' + requestId, cents: Math.round(Number(body && body.amountCents)) });
    if (!authority.ok) return json({ error: 'manager-required' }, 403);
    return sellGiftCard(env, merchant, body, { requestId, eventId, actor: authority.approver || actor, at, json });
  }

  if (action === 'issue') {
    const originalSaleId = cleanId(body && body.originalSaleId, 96);
    if (!originalSaleId) return json({ error: 'sale-required' }, 400);
    const authority = await issueAuthority(request, env, merchant, {
      approval: body && body.approval, requestId, originalSaleId, cents });
    if (!authority.ok) return json({ error: 'manager-required' }, 403);
    const usedMark = authority.approvalKey ? '"approval":"' + authority.approvalKey + '"' : '';
    if (usedMark && await env.DB.prepare(
      `SELECT 1 FROM store_credit_events WHERE merchant = ? AND ref_id = ? AND action = 'issue' AND credit_id <> ? AND instr(detail, ?) > 0 LIMIT 1`
    ).bind(merchant, originalSaleId, requestId, usedMark).first()) return json({ error: 'manager-required' }, 403);
    const issuer = authority.approver || actor;
    /* Fenêtre de retour du commerçant (assets/merchant-policies.js), relue ici. */
    const soldAt = await env.DB.prepare('SELECT ts, label FROM sales WHERE merchant = ? AND id = ?').bind(merchant, originalSaleId).first();
    if (isGiftSale(soldAt)) return json({ error: 'gift-card-cancel' }, 409);   // la carte reste bonne à dépenser : un avoir en plus vaudrait deux fois son argent
    const closed = await returnWindowError(env, merchant, soldAt && soldAt.ts, authority.proof, at);
    if (closed) return json({ error: closed }, 403);
    const customerId = cleanId(body && body.customerId, 96);
    const customerName = clean(body && body.customerName, 120) || 'Porteur du bon';
    const reason = clean(body && body.reason, 160) || 'Retour';
    const originalRef = clean(body && body.originalRef, 40);
    const detail = JSON.stringify({ ...(authority.approvalKey ? { approval: authority.approvalKey } : {}), lines: Array.isArray(body && body.lines) ? body.lines.slice(0, 40) : [], resellable: body && body.resellable !== false }).slice(0, 12000);
    /* Un avoir « valable jusqu'au J » reste utilisable toute la journée
       commerciale J du magasin, donc jusqu'à la bascule (05:00 par défaut) du
       lendemain dans le fuseau du magasin, et non jusqu'à l'instant arbitraire
       (heure de la caisse + 182 jours) que le client a envoyé. */
    const expiresAt = await creditExpiry(env, merchant, at, body);
    for (let attempt = 0; attempt < 4; attempt += 1) {
      const code = generatedCode();
      await env.DB.batch([
        env.DB.prepare(
          `INSERT OR IGNORE INTO store_credits
             (id, merchant, code, customer_id, customer_name, original_sale_id, original_ref,
              amount_cents, balance_cents, status, expires_ts, reason, issued_by,
              last_event_id, created_ts, updated_ts)
           SELECT ?, ?, ?, COALESCE((SELECT CASE
             WHEN deleted = 1 AND substr(source, 1, 7) = 'merged:' THEN substr(source, 8) ELSE id END
             FROM clients WHERE merchant = ? AND id = ?), ?), ?, ?, ?, ?, ?, 'active', ?, ?, ?, ?, ?, ?
             FROM sales s
            WHERE s.merchant = ? AND s.id = ? AND s.void_ts IS NULL
              AND ? <= COALESCE((
                SELECT r.gross_ticket_cents FROM sale_receipts r
                 WHERE r.merchant = s.merchant AND r.sale_id = s.id
              ), COALESCE(s.amount_cents, s.amount * 100)) - COALESCE((
                SELECT SUM(e.amount_cents) FROM store_credit_events e
                 WHERE e.merchant = ? AND e.ref_id = ? AND e.action = 'issue'
              ), 0) + COALESCE((SELECT SUM(MIN(c.amount_cents, i.amount_cents)) FROM store_credit_events c JOIN store_credit_events i ON i.credit_id = c.credit_id AND i.merchant = c.merchant AND i.action = 'issue' WHERE c.merchant = ? AND c.action = 'cancel' AND i.merchant = ? AND i.ref_id = ?), 0) - COALESCE((
                SELECT SUM(COALESCE(a.amount_cents, a.amount * 100)) FROM sale_audit a
                 WHERE a.merchant = s.merchant AND a.sale_id = s.id AND a.action = 'refund'
              ), 0)
              AND NOT EXISTS (SELECT 1 FROM store_credit_events u WHERE u.merchant = ? AND u.ref_id = ? AND u.action = 'issue' AND ? <> '' AND instr(u.detail, ?) > 0)`
        ).bind(requestId, merchant, code, merchant, customerId, customerId, customerName, originalSaleId, originalRef,
          cents, cents, expiresAt, reason, issuer, eventId, at, at,
          merchant, originalSaleId, cents, merchant, originalSaleId, merchant, merchant, originalSaleId, merchant, originalSaleId, usedMark, usedMark),
        env.DB.prepare(
          `INSERT OR IGNORE INTO store_credit_events
             (id, merchant, credit_id, code, action, amount_cents, balance_after_cents, ref_id, actor, detail, ts)
           SELECT ?, ?, id, code, 'issue', ?, balance_cents, original_sale_id, ?, ?, ?
             FROM store_credits WHERE merchant = ? AND id = ? AND last_event_id = ?`
        ).bind(eventId, merchant, cents, issuer, detail, at, merchant, requestId, eventId),
      ]);
      const credit = await env.DB.prepare('SELECT * FROM store_credits WHERE merchant = ? AND id = ?').bind(merchant, requestId).first();
      if (credit) {
        /* Chiffre d'affaires « à la vente » (merchant_config.features.revenueAtSale,
           assets/sales-history.js) : un retour en avoir retire la marchandise du
           chiffre comme caisse.ma, donc il entre au journal comme une vente
           négative payée en avoir. Le tiroir n'est pas touché (méthode credit). */
        try {
          const cfg = await env.DB.prepare('SELECT features FROM merchant_config WHERE merchant = ?').bind(merchant).first();
          if (cfg && JSON.parse(cfg.features || '{}').revenueAtSale === true) {
            await env.DB.prepare(
              `INSERT OR IGNORE INTO sales (id, merchant, amount, amount_cents, method, label, ref, ts, lines, channel, payment_parts, client_id)
               VALUES (?, ?, ?, ?, 'credit', ?, ?, ?, ?, 'refund', ?, ?)`
            ).bind('ret-' + requestId, merchant, -credit.amount_cents / 100, -credit.amount_cents, 'Retour en avoir · ' + reason,
              originalRef, at, JSON.stringify(Array.isArray(body && body.lines) ? body.lines.slice(0, 40) : []),
              JSON.stringify([{ method: 'credit', amountCents: credit.amount_cents }]), credit.customer_id || null).run();
          }
        } catch (_) { /* le chiffre « à la vente » attendra ; l'avoir, lui, est émis */ }
        try { await poke(env, merchant, 'store-credit-issued'); } catch (_) {}
        return json({ ok: true, credit: view(credit) });
      }
    }
    return json({ error: 'sale-credit-exceeds-available' }, 409);
  }

  if (action === 'redeem-batch') {
    const entries = Array.isArray(body && body.credits) ? body.credits.slice(0, 10).map((entry, index) => ({
      code: clean(entry && entry.code, 40), amountCents: amount(entry && entry.amountCents),
      eventId: `${requestId}:redeem:${index}`,
    })) : [];
    if (!entries.length || entries.some((entry) => !entry.code || !entry.amountCents)
        || new Set(entries.map((entry) => entry.code)).size !== entries.length) {
      return json({ error: 'invalid-credits' }, 400);
    }
    const existingEvents = await env.DB.prepare(
      `SELECT id, code, amount_cents FROM store_credit_events WHERE merchant = ? AND id IN (${entries.map(() => '?').join(',')})`
    ).bind(merchant, ...entries.map((entry) => entry.eventId)).all();
    const existing = (existingEvents && existingEvents.results) || [];
    if (existing.length) {
      const exactReplay = existing.length === entries.length && entries.every((entry) => existing.some((event) =>
        event.id === entry.eventId && event.code === entry.code && Number(event.amount_cents) === entry.amountCents));
      if (!exactReplay) return json({ error: 'idempotency-conflict' }, 409);
      const rows = await env.DB.prepare(
        `SELECT * FROM store_credits WHERE merchant = ? AND code IN (${entries.map(() => '?').join(',')})`
      ).bind(merchant, ...entries.map((entry) => entry.code)).all();
      return json({ ok: true, replay: true, credits: ((rows && rows.results) || []).map(view) });
    }

    const amountCase = `CASE code ${entries.map(() => 'WHEN ? THEN ?').join(' ')} ELSE 0 END`;
    const eventCase = `CASE code ${entries.map(() => 'WHEN ? THEN ?').join(' ')} ELSE last_event_id END`;
    const eligibility = entries.map(() => "(code = ? AND status = 'active' AND expires_ts >= ? AND balance_cents >= ?)").join(' OR ');
    const ids = entries.map(() => '?').join(',');
    const amountBinds = entries.flatMap((entry) => [entry.code, entry.amountCents]);
    const eventBinds = entries.flatMap((entry) => [entry.code, entry.eventId]);
    const eligibleBinds = entries.flatMap((entry) => [entry.code, at, entry.amountCents]);
    const statements = [env.DB.prepare(
      `UPDATE store_credits
          SET balance_cents = balance_cents - ${amountCase},
              status = CASE WHEN balance_cents - ${amountCase} = 0 THEN 'consumed' ELSE 'active' END,
              last_event_id = ${eventCase}, updated_ts = ?
        WHERE merchant = ? AND code IN (${ids})
          AND (SELECT COUNT(*) FROM store_credits WHERE merchant = ? AND (${eligibility})) = ?
          AND NOT EXISTS (SELECT 1 FROM store_credit_events WHERE merchant = ? AND id IN (${ids}))`
    ).bind(...amountBinds, ...amountBinds, ...eventBinds, at, merchant,
      ...entries.map((entry) => entry.code), merchant, ...eligibleBinds, entries.length,
      merchant, ...entries.map((entry) => entry.eventId))];
    entries.forEach((entry) => {
      statements.push(env.DB.prepare(
        `INSERT OR IGNORE INTO store_credit_events
           (id, merchant, credit_id, code, action, amount_cents, balance_after_cents, ref_id, actor, detail, ts)
         SELECT ?, ?, id, code, 'redeem', ?, balance_cents, ?, ?, ?, ?
           FROM store_credits WHERE merchant = ? AND code = ? AND last_event_id = ?`
      ).bind(entry.eventId, merchant, entry.amountCents, cleanId(body && body.saleId, 96), actor,
        clean(body && body.detail, 500), at, merchant, entry.code, entry.eventId));
    });
    await env.DB.batch(statements);
    const events = await env.DB.prepare(
      `SELECT id FROM store_credit_events WHERE merchant = ? AND id IN (${entries.map(() => '?').join(',')})`
    ).bind(merchant, ...entries.map((entry) => entry.eventId)).all();
    if (((events && events.results) || []).length !== entries.length) return json({ error: 'credit-batch-refused' }, 409);
    const rows = await env.DB.prepare(
      `SELECT * FROM store_credits WHERE merchant = ? AND code IN (${entries.map(() => '?').join(',')})`
    ).bind(merchant, ...entries.map((entry) => entry.code)).all();
    try { await poke(env, merchant, 'store-credit-redeemed'); } catch (_) {}
    return json({ ok: true, credits: ((rows && rows.results) || []).map(view) });
  }

  const code = clean(body && body.code, 40);
  if (!code) return json({ error: 'code-required' }, 400);
  const credit = await env.DB.prepare('SELECT * FROM store_credits WHERE merchant = ? AND code = ?').bind(merchant, code).first();
  if (!credit) return json({ error: 'credit-not-found' }, 404);
  if (action === 'edit') {
    /* Modifier un avoir déjà émis : à qui il est inscrit, et son motif. Jamais
       le montant (« adjust », responsable) ni l'échéance. Un bon « Porteur du
       bon » rattaché à une fiche, c'est la caisse qui le fait : la cliente
       revient, on l'inscrit à son nom. Passer un avoir d'une cliente à une
       autre, c'est déplacer une dette : il faut un responsable. L'événement
       garde l'avant et l'après, le solde ne bouge pas. */
    if (credit.status !== 'active') return json({ error: `credit-${credit.status}` }, 409);
    const before = { customerId: clean(credit.customer_id, 96), customerName: clean(credit.customer_name, 120), reason: clean(credit.reason, 160) };
    const hasHolder = body && Object.prototype.hasOwnProperty.call(body, 'customerId');
    const askedId = hasHolder ? cleanId(body.customerId, 96) : before.customerId;
    const customerId = askedId ? await resolveClientId(env, merchant, askedId) : '';
    const customerName = !hasHolder ? before.customerName : !customerId ? 'Porteur du bon'
      : clean(body && body.customerName, 120) || (customerId === before.customerId ? before.customerName : '') || 'Cliente';
    const reason = body && Object.prototype.hasOwnProperty.call(body, 'reason') ? clean(body.reason, 160) || before.reason : before.reason;
    const after = { customerId, customerName, reason };
    if (after.customerId === before.customerId && after.customerName === before.customerName && after.reason === before.reason) {
      return json({ ok: true, unchanged: true, credit: view(credit) });
    }
    /* « Nominatif » : une fiche, ou un nom autre que le porteur (un avoir émis
       au nom d'une cliente sans fiche). Seul un vrai bon porteur se rattache
       sans responsable ; changer la fiche OU le nom d'un avoir nominatif en
       demande un. Le motif, lui, reste à la caisse. */
    const named = !!before.customerId || (before.customerName && before.customerName !== 'Porteur du bon');
    if (named && (after.customerId !== before.customerId || after.customerName !== before.customerName)) {
      if (!await mayCancelCredit(request, env, merchant)) return json({ error: 'manager-required' }, 403);
      const denied = await sessionGuard(request, env, merchant, 'customers.balance'); if (denied) return denied;
    }
    await env.DB.batch([
      env.DB.prepare(
        /* Tient contre l'inscription lue plus haut : deux caisses qui modifient
           le même bon en même temps, la seconde est refusée et relit. */
        `UPDATE store_credits SET customer_id = ?, customer_name = ?, reason = ?, last_event_id = ?, updated_ts = ?
          WHERE merchant = ? AND code = ? AND status = 'active' AND COALESCE(customer_id, '') = ? AND COALESCE(customer_name, '') = ? AND COALESCE(reason, '') = ?
            AND NOT EXISTS (SELECT 1 FROM store_credit_events WHERE merchant = ? AND id = ?)`
      ).bind(customerId, customerName, reason, eventId, at, merchant, code,
        String(credit.customer_id || ''), String(credit.customer_name || ''), String(credit.reason || ''), merchant, eventId),
      env.DB.prepare(
        `INSERT OR IGNORE INTO store_credit_events
           (id, merchant, credit_id, code, action, amount_cents, balance_after_cents, ref_id, actor, detail, ts)
         SELECT ?, ?, id, code, 'edit', 0, balance_cents, '', ?, ?, ?
           FROM store_credits WHERE merchant = ? AND code = ? AND last_event_id = ?`
      ).bind(eventId, merchant, actor, JSON.stringify({ before, after, note: clean(body && body.note, 500) }), at, merchant, code, eventId),
    ]);
  } else if (action === 'redeem') {
    const detail = clean(body && body.detail, 500);
    await env.DB.batch([
      env.DB.prepare(
        `UPDATE store_credits
            SET balance_cents = balance_cents - ?,
                status = CASE WHEN balance_cents - ? = 0 THEN 'consumed' ELSE 'active' END,
                last_event_id = ?, updated_ts = ?
          WHERE merchant = ? AND code = ? AND status = 'active' AND expires_ts >= ?
            AND balance_cents >= ?
            AND NOT EXISTS (SELECT 1 FROM store_credit_events WHERE merchant = ? AND id = ?)`
      ).bind(cents, cents, eventId, at, merchant, code, at, cents, merchant, eventId),
      env.DB.prepare(
        `INSERT OR IGNORE INTO store_credit_events
           (id, merchant, credit_id, code, action, amount_cents, balance_after_cents, ref_id, actor, detail, ts)
         SELECT ?, ?, id, code, 'redeem', ?, balance_cents, ?, ?, ?, ?
           FROM store_credits WHERE merchant = ? AND code = ? AND last_event_id = ?`
      ).bind(eventId, merchant, cents, cleanId(body && body.saleId, 96), actor, detail, at, merchant, code, eventId),
    ]);
  } else if (action === 'adjust') {
    const reason = clean(body && body.reason, 500);
    if (!reason) return json({ error: 'reason-required' }, 400);
    await env.DB.batch([
      env.DB.prepare(
        `UPDATE store_credits
            SET balance_cents = balance_cents + ?,
                status = CASE WHEN balance_cents + ? = 0 THEN 'consumed' ELSE 'active' END,
                last_event_id = ?, updated_ts = ?
          WHERE merchant = ? AND code = ? AND status IN ('active','consumed') AND expires_ts >= ?
            AND balance_cents + ? BETWEEN 0 AND ?
            AND NOT EXISTS (SELECT 1 FROM store_credit_events WHERE merchant = ? AND id = ?)`
      ).bind(delta, delta, eventId, at, merchant, code, at, delta, MAX_CENTS, merchant, eventId),
      env.DB.prepare(
        `INSERT OR IGNORE INTO store_credit_events
           (id, merchant, credit_id, code, action, amount_cents, balance_after_cents, ref_id, actor, detail, ts)
         SELECT ?, ?, id, code, 'adjust', ?, balance_cents, ?, ?, ?, ?
           FROM store_credits WHERE merchant = ? AND code = ? AND last_event_id = ?`
      ).bind(eventId, merchant, delta, cleanId(body && body.refId, 96), actor, JSON.stringify({ reason }), at, merchant, code, eventId),
    ]);
  } else {
    await env.DB.batch([
      env.DB.prepare(
        /* The event records the balance read above as the amount written
           off. A till spending part of the credit in between would make the
           ledger write off money already spent, so the cancel holds only
           against that exact balance; otherwise it is refused and retried. */
        `UPDATE store_credits SET balance_cents = 0, status = 'cancelled', last_event_id = ?, updated_ts = ?
          WHERE merchant = ? AND code = ? AND status = 'active' AND balance_cents = ?
            AND NOT EXISTS (SELECT 1 FROM store_credit_events WHERE merchant = ? AND id = ?)`
      ).bind(eventId, at, merchant, code, Number(credit.balance_cents || 0), merchant, eventId),
      env.DB.prepare(
        `INSERT OR IGNORE INTO store_credit_events
           (id, merchant, credit_id, code, action, amount_cents, balance_after_cents, ref_id, actor, detail, ts)
         SELECT ?, ?, id, code, 'cancel', ?, 0, ?, ?, ?, ?
           FROM store_credits WHERE merchant = ? AND code = ? AND last_event_id = ?`
      ).bind(eventId, merchant, Number(credit.balance_cents || 0), cleanId(body && body.refId, 96), actor,
        JSON.stringify({ reason: clean(body && body.reason, 500) }), at, merchant, code, eventId),
      /* Chiffre « à la vente » : le retour en avoir (ret-<id>) avait retiré la
         marchandise du chiffre. Un avoir annulé sans jamais servir rend ce retrait
         (audit du 26 nov.) ; un avoir entamé garde sa ligne, la marchandise est partie. */
      env.DB.prepare(
        `UPDATE sales SET void_ts = ?, void_reason = 'avoir-cancelled'
          WHERE merchant = ? AND id = 'ret-' || ? AND void_ts IS NULL AND amount_cents = -?
            AND EXISTS (SELECT 1 FROM store_credit_events WHERE merchant = ? AND id = ?)`
      ).bind(at, merchant, String(credit.id || ''), Number(credit.balance_cents || 0), merchant, eventId),
    ]);
  }
  const event = await env.DB.prepare('SELECT * FROM store_credit_events WHERE merchant = ? AND id = ?').bind(merchant, eventId).first();
  const saved = await env.DB.prepare('SELECT * FROM store_credits WHERE merchant = ? AND code = ?').bind(merchant, code).first();
  if (!event || !saved) {
    const reason = action === 'edit' ? 'credit-changed'
      : Number(credit.expires_ts) < at ? 'credit-expired'
      : credit.status !== 'active' ? `credit-${credit.status}`
      : saved && (saved.status !== credit.status || Number(saved.balance_cents) !== Number(credit.balance_cents)) ? 'credit-changed'
      : 'insufficient-balance';
    return json({ error: reason }, 409);
  }
  try { await poke(env, merchant, action === 'redeem' ? 'store-credit-redeemed' : action === 'adjust' ? 'store-credit-adjusted' : action === 'edit' ? 'store-credit-edited' : 'store-credit-cancelled'); } catch (_) {}
  return json({ ok: true, credit: view(saved) });
}
