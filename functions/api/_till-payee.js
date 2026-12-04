/* À qui est allé l'argent d'une sortie de caisse.
 *
 * Amira Cafe, 30 nov. 2026 : à la caisse, « Personnel et avances » et
 * « Fournisseurs » ne disaient pas à QUI l'argent était donné. Une avance de
 * 300 MAD à Saad restait un motif tapé, que le patron devait retrouver le jour
 * de la paie ; un paiement au boucher n'apparaissait jamais sur le relevé du
 * boucher.
 *
 * La caisse nomme maintenant le bénéficiaire. Il voyage dans la colonne
 * `counterparty_actor_id` de la sortie (déjà là pour la passation de caisse,
 * jamais remplie pour un mouvement jusqu'ici), sous la forme
 * « staff:<id du membre> » ou « supplier:<id de la fiche> ». Aucune colonne
 * nouvelle, donc aucune migration à attendre : le registre de caisse reste en
 * ajout seul et le bénéficiaire est écrit dans le même ajout que la sortie.
 *
 *   staff    → la paie de la période relit ces sorties (pay-statements.js,
 *              `tillAdvances`) et les propose en déduction ;
 *   supplier → une ligne « paiement espèces » EN ATTENTE sur le relevé du
 *              fournisseur (money_ledger, status pending) : le patron
 *              l'approuve dans Fournisseurs › À approuver, comme une
 *              réception saisie par l'équipe. */
import { addBusinessDays, businessBoundary, businessDate, DEFAULT_CUTOFF, DEFAULT_ZONE, merchantCutoff, merchantZone } from './_business-day.js';
import { postLedgerEntry } from './_ledger.js';
import { createSupplier, findSupplierByName, getSupplier, listSuppliers } from './_suppliers.js';

/* La catégorie de la sortie décide du genre de bénéficiaire possible. */
export const PAYEE_FOR_CATEGORY = { staff: 'staff', supplier: 'supplier' };
const MEMBER_ID = /^[A-Za-z0-9._-]{1,80}$/;
const SUPPLIER_ID = /^[A-Za-z0-9_-]{3,80}$/;
/* Quelqu'un qui n'est pas (encore) dans la liste : la caisse tape son nom,
 * envoie « staff:_new » ou « supplier:_new », et le nom voyage dans le motif
 * (« Avance · Karim », « Fournisseur · Boucherie du coin »). Le tableau de bord
 * propose ensuite au patron de l'ajouter (newcomers, adoptSupplier). */
export const NEW_ID = '_new';
export function payeeName(reason) {
  const parts = String(reason || '').split(' · ');
  return parts.length > 1 ? parts[1].trim().slice(0, 80) : '';
}
export const nameKey = (name) => String(name || '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, ' ').trim().toLowerCase();

/** « staff:mem-ab12 » → { kind:'staff', id:'mem-ab12' }. Rend null si la valeur
 * est vide, { error } si elle ne va pas avec la sortie.
 * @param {unknown} value
 * @param {{ eventType?: string, movementKind?: string, movementCategory?: string }} [ctx] */
export function readPayee(value, { eventType, movementKind, movementCategory } = {}) {
  const text = String(value == null ? '' : value);
  if (!text) return null;
  const at = text.indexOf(':');
  const kind = at > 0 ? text.slice(0, at) : '';
  const id = at > 0 ? text.slice(at + 1) : '';
  if (eventType !== 'movement' || movementKind !== 'out') return { error: 'payee-on-non-sortie' };
  if (!kind || PAYEE_FOR_CATEGORY[movementCategory] !== kind) return { error: 'payee-category' };
  if (!(kind === 'staff' ? MEMBER_ID : SUPPLIER_ID).test(id)) return { error: 'payee-id' };
  return { kind, id };
}

async function clockOf(env, merchant) {
  let zone = DEFAULT_ZONE, cutoff = DEFAULT_CUTOFF;
  try { zone = await merchantZone(env, merchant); } catch (_) { zone = DEFAULT_ZONE; }
  try { cutoff = await merchantCutoff(env, merchant); } catch (_) { cutoff = DEFAULT_CUTOFF; }
  return { zone: zone || DEFAULT_ZONE, cutoff: Number.isFinite(cutoff) ? cutoff : DEFAULT_CUTOFF };
}

/* Une sortie payée à un fournisseur entre au grand livre, en attente. Jamais
 * bloquante : une fiche inconnue, une base sans 0031 ou un rejeu laissent la
 * sortie telle quelle (le tiroir a déjà bougé). La clé « cash:<id de la
 * sortie> » rend un renvoi de la caisse sans effet. */
export async function postSupplierCash(env, merchant, { eventId, supplierId, amountCents, reason, occurredAt, by }) {
  try {
    const supplier = await getSupplier(env, merchant, supplierId);
    if (!supplier || Number(supplier.archived) === 1) return { ok: false, error: 'unknown-supplier' };
    const { zone, cutoff } = await clockOf(env, merchant);
    return await postLedgerEntry(env, merchant, {
      idemKey: 'cash:' + eventId, amountCents, direction: 'out', partyType: 'supplier', partyId: String(supplier.id),
      kind: 'payment', method: 'cash', note: String(reason || '').slice(0, 280), pending: true,
      createdBy: ('Caisse' + (by ? ' · ' + by : '')).slice(0, 100), date: businessDate(occurredAt, cutoff, zone),
    });
  } catch (_) { return { ok: false, error: 'ledger-unavailable' }; }
}

/* Les avances données à la caisse pendant une période de paie, par membre :
 * { memberId: { cents, count, lines:[{ at, amountCents, reason }] } }. La
 * période est en journées commerciales (bascule à 5 h, fuseau du magasin) :
 * une avance donnée à 1 h du matin compte pour la veille, comme au Z. */
export async function tillAdvances(env, merchant, periodStart, periodEnd) {
  const out = {};
  try {
    const { zone, cutoff } = await clockOf(env, merchant);
    const from = businessBoundary(periodStart, cutoff, zone);
    const to = businessBoundary(addBusinessDays(periodEnd, 1), cutoff, zone);
    if (!Number.isFinite(from) || !Number.isFinite(to) || to <= from) return out;
    const got = await env.DB.prepare(
      `SELECT counterparty_actor_id AS payee, movement_amount_cents AS cents, movement_reason AS reason, occurred_ts AS at
         FROM cash_session_events
        WHERE merchant = ? AND event_type = 'movement' AND movement_kind = 'out'
          AND counterparty_actor_id LIKE 'staff:%' AND occurred_ts >= ? AND occurred_ts < ?
        ORDER BY occurred_ts LIMIT 5000`
    ).bind(merchant, from, to).all();
    for (const row of (got && got.results) || []) {
      let id = String(row.payee || '').slice(6);
      const cents = Number(row.cents) || 0;
      if (!MEMBER_ID.test(id) || cents <= 0) continue;
      /* Pas encore dans l'équipe : rangé sous son nom, la paie le retrouve
         une fois la fiche créée avec ce nom. */
      if (id === NEW_ID) { const k = nameKey(payeeName(row.reason)); if (!k) continue; id = 'name:' + k; }
      const slot = out[id] || (out[id] = { cents: 0, count: 0, lines: [] });
      slot.cents += cents;
      slot.count += 1;
      if (slot.lines.length < 40) slot.lines.push({ at: Number(row.at) || 0, amountCents: cents, reason: String(row.reason || '') });
    }
  } catch (_) { /* base muette : la paie garde la saisie du patron */ }
  return out;
}

/* Le mois commercial en cours, pour la caisse : « déjà 400 MAD ce mois ». */
export async function monthAdvanceTotals(env, merchant, now = Date.now()) {
  const { zone, cutoff } = await clockOf(env, merchant);
  const today = businessDate(now, cutoff, zone);
  const first = today.slice(0, 8) + '01';
  const all = await tillAdvances(env, merchant, first, today);
  return Object.fromEntries(Object.entries(all).map(([id, v]) => [id, v.cents]));
}

/* Les noms tapés à la caisse depuis 60 jours, pas encore dans l'équipe ni
 * dans les fournisseurs : [{ kind, name, key, cents, count, lastAt }]. Le
 * même nom tapé deux fois ne fait qu'une proposition. */
export async function newcomers(env, merchant, { days = 60, now = Date.now() } = {}) {
  const found = new Map();
  try {
    const got = await env.DB.prepare(
      `SELECT counterparty_actor_id AS payee, movement_amount_cents AS cents, movement_reason AS reason, occurred_ts AS at
         FROM cash_session_events
        WHERE merchant = ? AND event_type = 'movement' AND movement_kind = 'out'
          AND counterparty_actor_id IN ('staff:_new', 'supplier:_new') AND occurred_ts >= ?
        ORDER BY occurred_ts LIMIT 5000`
    ).bind(merchant, now - days * 86400000).all();
    for (const row of (got && got.results) || []) {
      const kind = String(row.payee).startsWith('staff:') ? 'staff' : 'supplier';
      const name = payeeName(row.reason);
      const key = nameKey(name);
      if (!key) continue;
      const k = kind + ':' + key;
      const slot = found.get(k) || { kind, name, key, cents: 0, count: 0, lastAt: 0 };
      slot.cents += Number(row.cents) || 0;
      slot.count += 1;
      if ((Number(row.at) || 0) >= slot.lastAt) { slot.lastAt = Number(row.at) || 0; slot.name = name; }
      found.set(k, slot);
    }
  } catch (_) { return []; }
  return [...found.values()].sort((a, b) => b.lastAt - a.lastAt);
}

/* « Oui, ajouter » pour un fournisseur : la fiche est créée (ou retrouvée par
 * son nom) et chaque paiement que la caisse lui a déjà fait entre sur son
 * relevé, en attente, comme s'il avait été choisi dans la liste. */
export async function adoptSupplier(env, merchant, name, { by = '', days = 60, now = Date.now() } = {}) {
  const key = nameKey(name);
  if (!key) return { ok: false, error: 'name-required' };
  /* Accents pliés : « epicerie du souk » retrouve « Épicerie du Souk ». */
  let supplier = (await listSuppliers(env, merchant)).find((r) => nameKey(r.name) === key) || await findSupplierByName(env, merchant, name);
  if (!supplier) {
    const made = await createSupplier(env, merchant, { name: String(name).trim().slice(0, 80) }, { source: 'till' });
    if (!made.ok) return made;
    supplier = made.supplier;
  }
  let posted = 0;
  try {
    const got = await env.DB.prepare(
      `SELECT id, movement_amount_cents AS cents, movement_reason AS reason, occurred_ts AS at
         FROM cash_session_events
        WHERE merchant = ? AND event_type = 'movement' AND movement_kind = 'out'
          AND counterparty_actor_id = 'supplier:_new' AND occurred_ts >= ? LIMIT 2000`
    ).bind(merchant, now - days * 86400000).all();
    for (const row of (got && got.results) || []) {
      if (nameKey(payeeName(row.reason)) !== key) continue;
      const r = await postSupplierCash(env, merchant, { eventId: row.id, supplierId: String(supplier.id), amountCents: Number(row.cents) || 0,
        reason: row.reason, occurredAt: Number(row.at) || now, by });
      if (r && r.ok && !r.duplicate) posted += 1;
    }
  } catch (_) { /* la fiche est créée ; les paiements suivront au prochain clic */ }
  return { ok: true, supplier: { id: String(supplier.id), name: String(supplier.name || '') }, posted };
}
