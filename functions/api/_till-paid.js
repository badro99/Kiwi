/* Ce que la caisse règle SANS toucher au tiroir, et ce qu'elle paiera plus tard.
 *
 * Supermarché, 30 déc. 2026 : le livreur de boissons est payé par virement, par
 * chèque, avec l'argent du coffre ou celui du patron, le plus souvent dans
 * quinze ou trente jours. La feuille « Mouvement de caisse » ne savait que
 * sortir des espèces du tiroir : tout le reste faussait la clôture ou n'était
 * noté nulle part.
 *
 *   later                → une facture à payer sur le relevé du fournisseur,
 *                          avec sa date (`ref` = « due:AAAA-MM-JJ ») ;
 *   card, transfer, cheque, safe, own
 *     · un fournisseur   → le paiement sur son relevé, et la facture du jour
 *                          qu'il règle quand l'argent paie la livraison
 *                          d'aujourd'hui (`goods`) : sans elle, le relevé
 *                          annonçait une avance chez lui ;
 *     · toute autre      → une ligne du document `expenses`, la page Dépenses.
 *
 * Rien ici n'écrit dans le journal du tiroir : l'attendu de la clôture ne bouge
 * pas. Rejouable : l'identifiant du geste fait la clé de chaque ligne. */
import { addBusinessDays, businessDate, DEFAULT_CUTOFF, DEFAULT_ZONE, merchantCutoff, merchantZone } from './_business-day.js';
import { CASH_CATEGORIES } from './_cash-category.js';
import { mutateDoc } from './_doc-cas.js';
import { postLedgerEntry, dueRef } from './_ledger.js';
import { OWNER_ACTOR_ID } from './_owner-approvals.js';
import { accountOwnerRole } from './_staff-publication.js';
import { createSupplier, findSupplierByName, getSupplier } from './_suppliers.js';

export const OFF_DRAWER = new Set(['card', 'transfer', 'cheque', 'safe', 'own']);
/* Les catégories qui paient de la marchandise : elles seules nomment un fournisseur. */
export const GOODS_CATEGORIES = new Set(['supplier', 'meat', 'produce', 'grocery', 'drinks', 'packaging', 'hygiene']);
const ID = /^[A-Za-z0-9_-]{8,64}$/;
const SUPPLIER_ID = /^[A-Za-z0-9_-]{3,80}$/;
const MAX_CENTS = 1000000000;
const text = (v, n) => String(v == null ? '' : v).replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n);

/* L'auteur prouvé est-il le patron ? Alors sa saisie compte tout de suite ;
 * sinon elle attend dans « À approuver », comme toute saisie de l'équipe. */
export async function byOwner(env, merchant, proven) {
  if (!proven || !proven.id) return false;
  if (proven.id === OWNER_ACTOR_ID || accountOwnerRole(proven.role)) return true;
  try {
    const row = await env.DB.prepare('SELECT role FROM staff_pins WHERE id = ? AND merchant = ? LIMIT 1').bind(String(proven.id).slice(0, 96), merchant).first();
    return !!row && accountOwnerRole(row.role);
  } catch (_) { return false; }
}

/* La fiche citée, sinon celle qui porte ce nom, sinon une fiche neuve sous
 * l'identifiant que la caisse a calculé (le même sur deux appareils). */
export async function supplierFor(env, merchant, { id, name }) {
  const wanted = SUPPLIER_ID.test(String(id || '')) && id !== '_new' ? String(id) : '';
  let row = wanted ? await getSupplier(env, merchant, wanted) : null;
  const label = text(name, 80);
  if (!row && label) row = await findSupplierByName(env, merchant, label);
  if (!row && label) {
    const made = await createSupplier(env, merchant, { id: wanted, name: label }, { source: 'till' });
    row = made.ok ? made.supplier : null;
  }
  return row && Number(row.archived) !== 1 ? row : null;
}

export async function clockOf(env, merchant) {
  let zone = DEFAULT_ZONE, cutoff = DEFAULT_CUTOFF;
  try { zone = (await merchantZone(env, merchant)) || DEFAULT_ZONE; } catch (_) { zone = DEFAULT_ZONE; }
  try { cutoff = await merchantCutoff(env, merchant); } catch (_) { cutoff = DEFAULT_CUTOFF; }
  return { zone, cutoff: Number.isFinite(cutoff) ? cutoff : DEFAULT_CUTOFF };
}

/* La saisie de la caisse, vérifiée. { error } ou { value }. */
export function readPaid(body) {
  const b = body || {};
  const id = String(b.id || ''), method = String(b.method || ''), category = String(b.category || '');
  const amountCents = Number(b.amountCents), at = Number(b.occurredAt), days = b.dueDays == null || b.dueDays === '' ? null : Number(b.dueDays);
  if (!ID.test(id)) return { error: 'bad-id' };
  if (!Number.isSafeInteger(amountCents) || amountCents <= 0 || amountCents > MAX_CENTS) return { error: 'bad-amount' };
  if (method !== 'later' && !OFF_DRAWER.has(method)) return { error: 'bad-method' };
  if (!CASH_CATEGORIES.has(category)) return { error: 'bad-category' };
  if (!Number.isFinite(at) || at <= 0 || at > Date.now() + 86400000) return { error: 'bad-date' };
  if (days != null && !(Number.isInteger(days) && days >= 0 && days <= 365)) return { error: 'bad-terms' };
  const supplier = GOODS_CATEGORIES.has(category) && (b.supplierId || b.supplierName) ? { id: String(b.supplierId || ''), name: text(b.supplierName, 80) } : null;
  if (method === 'later' && !supplier) return { error: 'supplier-required' };
  return { value: { id, method, category, amountCents, at, days, supplier, goods: b.goods !== false, note: text(b.note, 200), payee: text(b.payeeName, 80) } };
}

/* `who` : { name, owner } lu des preuves signées, jamais de la requête. */
export async function recordPaid(env, merchant, v, who) {
  const { zone, cutoff } = await clockOf(env, merchant);
  const day = businessDate(v.at, cutoff, zone);
  const by = ('Caisse' + (who && who.name ? ' · ' + who.name : '')).slice(0, 100);
  if (v.supplier) {
    const supplier = await supplierFor(env, merchant, v.supplier);
    if (!supplier) return { ok: false, error: 'unknown-supplier' };
    const link = 'till-' + v.id;
    const base = { amountCents: v.amountCents, partyType: 'supplier', partyId: String(supplier.id), date: day, createdBy: by, pending: !(who && who.owner), expenseId: link };
    let due = '';
    if (v.method === 'later' || v.goods) {
      if (v.method === 'later') due = addBusinessDays(day, v.days == null ? Number(supplier.terms_days) || 30 : v.days);
      const bill = await postLedgerEntry(env, merchant, { ...base, idemKey: 'paid:' + v.id + ':bill', direction: 'in', kind: 'bill', method: 'other', note: v.note, ref: due ? dueRef(due) : '' });
      if (!bill.ok) return bill;
    }
    if (v.method !== 'later') {
      const paid = await postLedgerEntry(env, merchant, { ...base, idemKey: 'paid:' + v.id, direction: 'out', kind: 'payment', method: v.method, note: v.note });
      if (!paid.ok) return paid;
    }
    return { ok: true, supplierId: String(supplier.id), due, pending: base.pending };
  }
  const row = {
    id: 'xp_till_' + v.id, date: day, amountCents: v.amountCents, category: v.category, method: v.method, supplier: '',
    note: [v.payee, v.note, by].filter(Boolean).join(' · ').slice(0, 200), vatCents: 0, source: 'manual', createdAt: Date.now(), updatedAt: Date.now(),
  };
  let known = false;
  const done = await mutateDoc(env, merchant, 'expenses', { list: [] }, (doc) => {
    const list = doc && Array.isArray(doc.list) ? doc.list : [];
    known = list.some((r) => r && r.id === row.id);   // déjà là, même supprimée par le patron : un renvoi ne la ramène pas
    return known ? null : { ...doc, list: [...list, row] };
  });
  return done || known ? { ok: true, expenseId: row.id } : { ok: false, error: 'busy' };
}
