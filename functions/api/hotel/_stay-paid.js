/* Ce qu'un client a réglé pour son séjour, tel que le serveur le connaît, pour l'inscrire sur sa facture.
 *
 * Une facture numérotée sortait « Reste à payer » alors que le client était parti tout réglé (28 déc. 2026).
 * Trois endroits le savent : la note de la réception (ses lignes réglées, le solde pris au départ), la caisse
 * de l'hôtel (/api/hotel/stay-payments, net d'un remboursement ou d'une annulation) et, pour une agence, ses
 * règlements sur le dossier. Chacun devient un règlement de la facture, sous une clé stable : un renvoi ne
 * compte jamais deux fois. Rien n'est deviné : sans trace, la facture reste à payer. */
import { payment } from '../invoices/_payments.js';
import { getRow, sumsFor, balanceOf } from '../invoices/_documents.js';
import { keyedId } from '../invoices/_shared.js';
import { DateTimeFormat } from '../_zone-law.js';
import { ownFolios } from './_stay-balance.js';
import { livePayments } from './_billing-draft.js';
import { REFUNDED_SQL } from './stay-payments.js';

const METHODS = { cash: 'cash', especes: 'cash', card: 'card', carte: 'card', transfer: 'transfer', virement: 'transfer', cheque: 'cheque' };
const method = (m) => METHODS[String(m || '').toLowerCase()] || 'other';
const cents = (v) => { const n = Math.round(Number(v) * 100); return Number.isSafeInteger(n) && n > 0 ? n : 0; };
const day = (ts) => (Number(ts) > 0 ? new DateTimeFormat('en-CA', { timeZone: 'Africa/Casablanca', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(Number(ts))) : '');

/* La note de la réception : ses lignes réglées, regroupées par mode et par jour, puis le solde pris au départ. */
export function folioPaid(folios, stayId) {
  const parts = new Map(), add = (key, part) => { const p = parts.get(key); if (p) p.amountCents += part.amountCents; else parts.set(key, { key, ...part }); };
  for (const f of ownFolios(folios || [], stayId)) {
    for (const l of Array.isArray(f.lines) ? f.lines : []) {
      const amountCents = l && l.paid === true ? cents(l.amt) : 0, m = method(l && l.paidBy), date = day(l && l.paidAt);
      if (amountCents) add('note-' + m + '-' + (date || 'x'), { amountCents, method: m, date });
    }
    const settled = f.closedAt ? cents(f.settlementAmount) : 0;
    if (settled) add('depart', { amountCents: settled, method: method(f.settlementMethod), date: day(f.closedAt) });
  }
  return [...parts.values()];
}

export async function tillPaid(env, merchant, stayId) {
  const rows = (await env.DB.prepare(
    `SELECT e.sale_id, e.occurred_ts, s.method, MAX(0, e.amount_cents - ${REFUNDED_SQL}) AS amount_cents
       FROM hotel_room_charge_events e JOIN sales s ON s.merchant = e.merchant AND s.id = e.sale_id
      WHERE e.merchant = ? AND e.stay_id = ? AND e.kind = 'stay-payment' AND COALESCE(s.void_ts, 0) = 0 ORDER BY e.occurred_ts, e.id LIMIT 100`
  ).bind(merchant, stayId).all()).results || [];
  return rows.filter((r) => Number(r.amount_cents) > 0).map((r) => ({ key: 'caisse-' + r.sale_id, amountCents: Number(r.amount_cents), method: method(r.method), date: day(r.occurred_ts) }));
}

/* Par payeur : le client règle son séjour, l'agence ses propres versements. */
export async function paidParts(env, merchant, { stays, folios, payments, ledger }) {
  const out = new Map();
  for (const b of stays || []) {
    if (!b || !b.id) continue;
    let till = [];
    if (ledger) { try { till = await tillPaid(env, merchant, b.id); } catch (_) { till = []; } }
    const list = [...folioPaid(folios, b.id), ...till];
    if (list.length) out.set('guest:' + b.id, list);
  }
  for (const p of livePayments(payments)) {
    const list = out.get(p.payer) || [];
    list.push({ key: 'compte-' + p.id, amountCents: p.amountCents, method: method(p.method), date: p.date || '', reference: p.reference || '' });
    out.set(p.payer, list);
  }
  return out;
}

/* Jamais au-delà du solde : ce que le client a réglé pour un autre payeur reste sur sa note. Une facture où
 * quelqu'un a déjà saisi un règlement à la main n'en reçoit aucun d'ici : ce serait peut-être le même argent. */
export async function recordPaid(ctx, docId, parts) {
  const rows = (await ctx.db.prepare('SELECT id FROM invoice_payments WHERE merchant = ? AND doc_id = ?').bind(ctx.merchant, docId).all()).results || [];
  const keys = await Promise.all((parts || []).map((p) => stableKey(docId, p.key)));
  const ours = new Set(await Promise.all(keys.map((k) => keyedId('pay_', ctx.merchant, k))));
  const row = await getRow(ctx, docId);
  const balance = async () => { const { paid, credited } = await sumsFor(ctx, docId); return Math.max(0, balanceOf(row, paid, credited)); };
  let left = await balance();
  if (rows.some((r) => !ours.has(r.id))) return left;
  const have = new Set(rows.map((r) => r.id));
  for (const [i, p] of (parts || []).entries()) {
    const amountCents = Math.min(left, p.amountCents);
    if (!amountCents) break;
    if (have.has(await keyedId('pay_', ctx.merchant, keys[i]))) continue;
    try { await payment(ctx, { id: docId, amountCents, method: p.method, date: p.date || null, reference: p.reference || 'Séjour', clientKey: keys[i] }); left = await balance(); }
    catch (_) { /* la facture est émise ; un règlement refusé se saisit à la main */ }
  }
  return left;
}
async function stableKey(docId, key) {
  const bytes = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(docId + '\n' + key)));
  return 'sejour-' + [...bytes].slice(0, 14).map((x) => x.toString(16).padStart(2, '0')).join('');
}
