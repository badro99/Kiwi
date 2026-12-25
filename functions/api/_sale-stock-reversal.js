// La marchandise d'une vente annulée revient au stock, une fois.
//
// Une vente sort ses ingrédients sur la caisse qui l'encaisse
// (assets/inventory-consumption.js, mouvements `inv-sale-…`, reason 'sale'),
// et la caisse les rendait seule (reconcileVoids), seulement pendant le
// service où la vente avait été encaissée et seulement si elle retrouvait ses
// lignes. Une annulation depuis le tableau de bord, depuis la console Kiwi ou
// après le Z laissait donc le stock bas pour toujours (audit du 1er déc. 2026).
//
// Ici, l'annulation elle-même écrit les contre-mouvements, en ajout seul
// (jamais de DELETE ni d'UPDATE du registre). Leur identifiant est celui que
// la caisse calcule pour le même geste (inventory-consumption.js › reverse :
// 'inv-void-' + fnv1a36(merchant + '|' + id de la sortie)) : la clé primaire
// fait qu'un contre-mouvement écrit par le serveur et celui écrit par une
// caisse ne s'appliquent jamais tous les deux. Ce qu'une annulation cuisine a
// déjà rendu (reversal_of = la sortie) est déduit.
//
// Les sorties d'une vente se reconnaissent à `meta.saleId` :
//   · l'id serveur de la vente (caisses à jour, ventes relues dans le flux) ;
//   · l'id LOCAL de la caisse (sorties écrites avant le 1er déc.) : l'id
//     serveur `sale-ref-<empreinte>-<fin>` en garde les 32 derniers caractères
//     (assets/live-link.js › stableId), on compare donc cette fin ;
//   · sans saleId (registre ancien) : le numéro du ticket, à 15 min près.
// Les mouvements de la boutique et de la maison (meta.module) ont leur propre
// retour et ne sont jamais touchés.

import { poke } from './_live.js';

const WINDOW_MS = 6 * 3600000;
const REF_SLACK_MS = 15 * 60000;
const ID_CHUNK = 90;
const PAGE_ROWS = 5000, MAX_PAGES = 10;

export function fnv36(text) {
  let h = 2166136261;
  const s = String(text);
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return (h >>> 0).toString(36);
}

export function reversalId(merchant, movementId) {
  return 'inv-void-' + fnv36([merchant || '', movementId].join('|'));
}

/* La fin d'id que stableId garde d'un id local : 32 caractères sûrs. */
function stableTail(localId) {
  return String(localId || '').replace(/[^a-zA-Z0-9_-]/g, '').slice(-32);
}

export function movementBelongsToSale(row, meta, sale) {
  const saleId = String((sale && sale.id) || '');
  const ref = String((sale && sale.ref) || '');
  const ts = Number(sale && sale.ts) || 0;
  if (!saleId || !row || !String(row.id || '').startsWith('inv-sale-')) return false;
  if (meta && meta.module) return false;                                  // boutique, maison : leur propre retour
  const own = meta && meta.saleId != null ? String(meta.saleId) : '';
  const near = Math.abs((Number(row.occurred_ts) || 0) - ts) <= REF_SLACK_MS;
  if (own) {
    if (own === saleId) return true;
    const legacy = /^sale-ref-[0-9a-f]+-(.+)$/.exec(saleId);
    if (legacy && stableTail(own) === legacy[1]) return true;
    /* Vente sans id local (empreinte KiwiSaleIdentity) : la clé était le ticket. */
    return /^[0-9a-f]{64}$/.test(saleId) && !!ref && own === ref && String(row.ref_id || '') === ref && near;
  }
  return !!ref && String(row.ref_id || '') === ref && near;
}

function stableValue(value) {
  if (Array.isArray(value)) return value.map(stableValue);
  if (value && typeof value === 'object') {
    return Object.keys(value).sort().reduce((out, key) => { out[key] = stableValue(value[key]); return out; }, {});
  }
  return value;
}

/* Même empreinte que functions/api/inventory/movements.js › movementPayload :
   une caisse qui renverrait exactement ce contre-mouvement serait acquittée. */
async function payloadHash(m) {
  let meta = null;
  try { meta = m.meta ? JSON.parse(m.meta) : null; } catch (_) { meta = null; }
  const text = JSON.stringify(stableValue({
    id: m.id, itemId: m.itemId, variantId: m.variantId || '', locationId: m.locationId || 'principal',
    qtyMilli: Number(m.qtyMilli), reason: m.reason,
    unitCostCents: m.unitCostCents ?? null, unitCostRate: m.unitCostRate ?? null,
    currency: m.currency || 'MAD', refType: m.refType || '', refId: m.refId || '',
    note: m.note || '', actor: m.actor || '', occurredTs: Number(m.occurredTs),
    reversalOf: m.reversalOf || '', meta,
  }));
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(bytes)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

async function nextCursor(env, merchant) {
  const now = Date.now();
  await env.DB.prepare('INSERT OR IGNORE INTO inventory_sync_sequences (merchant, last_ts) VALUES (?, 0)').bind(merchant).run();
  const row = await env.DB.prepare(
    `UPDATE inventory_sync_sequences
        SET last_ts = CASE WHEN last_ts >= ? THEN last_ts + 1 ELSE ? END
      WHERE merchant = ? RETURNING last_ts AS value`
  ).bind(now, now, merchant).first();
  return Number(row && row.value) || now;
}

/* sale : { id, ref, ts } tel que la table sales le porte. Ne lève jamais :
   l'annulation est déjà faite, le stock ne doit pas la faire échouer. */
export async function reverseSaleStock(env, merchant, sale, opts = {}) {
  const out = { reversed: 0, matched: 0 };
  try {
    if (!env || !env.DB || !merchant || !sale || !sale.id) return out;
    const ts = Number(sale.ts) || 0;
    if (!(ts > 0)) return out;
    /* Un remboursement n'a rien sorti ; l'annuler ne rend rien (un plat servi
       ne revient jamais au stock, cf. le remboursement restaurant). */
    if (Number(sale.amount) < 0) return out;
    /* Page par page, dans l'ordre : un LIMIT sec laissait hors de portée les
       sorties d'un jour à plus de 5 000 mouvements, sans rien dire. */
    const rows = [];
    let at = ts - WINDOW_MS, after = '';
    for (let page = 0; page < MAX_PAGES; page++) {
      const rs = await env.DB.prepare(
        `SELECT id, item_id, variant_id, location_id, qty_milli, unit_cost_cents, unit_cost_rate,
                currency, ref_type, ref_id, occurred_ts, meta
           FROM inventory_movements
          WHERE merchant = ? AND reason = 'sale' AND occurred_ts >= ? AND occurred_ts <= ?
            AND (occurred_ts > ? OR id > ?)
          ORDER BY occurred_ts, id LIMIT ${PAGE_ROWS}`
      ).bind(merchant, at, ts + WINDOW_MS, at, after).all();
      const got = (rs && rs.results) || [];
      for (const row of got) {
        let meta = null;
        try { meta = row.meta ? JSON.parse(String(row.meta)) : null; } catch (_) { meta = null; }
        if (Number(row.qty_milli) < 0 && movementBelongsToSale(row, meta, sale)) rows.push(row);
      }
      if (got.length < PAGE_ROWS) break;
      at = Number(got[got.length - 1].occurred_ts) || 0; after = String(got[got.length - 1].id);
    }
    out.matched = rows.length;
    if (!rows.length) return out;
    const restored = new Map();
    for (let i = 0; i < rows.length; i += ID_CHUNK) {
      const part = rows.slice(i, i + ID_CHUNK);
      const back = await env.DB.prepare(
        `SELECT reversal_of, SUM(qty_milli) AS qty FROM inventory_movements
          WHERE merchant = ? AND qty_milli > 0 AND reversal_of IN (${part.map(() => '?').join(',')})
          GROUP BY reversal_of`
      ).bind(merchant, ...part.map((r) => r.id)).all();
      ((back && back.results) || []).forEach((r) => restored.set(String(r.reversal_of), Number(r.qty) || 0));
    }
    const now = Number(opts.now) || Date.now();
    for (const row of rows) {
      const remaining = -Number(row.qty_milli) - (restored.get(String(row.id)) || 0);
      if (!(remaining > 0)) continue;
      /* Champ pour champ le contre-mouvement de la caisse
         (inventory-consumption.js › reverse) : il ne dépend que de la sortie,
         daté de la sortie + 1 ms, sans auteur ni meta. Une caisse qui l'écrit
         aussi envoie donc le même contenu et le serveur l'acquitte, au lieu
         de le refuser (409) et de lever une alerte « Stock bloqué en caisse ».
         Qui a annulé reste sur la vente elle-même (sales.voided_*). */
      const m = {
        id: reversalId(merchant, row.id), itemId: row.item_id, variantId: row.variant_id || '',
        locationId: row.location_id || 'principal', qtyMilli: Math.round(remaining), reason: 'sale-reversal',
        unitCostCents: row.unit_cost_cents ?? null, unitCostRate: row.unit_cost_rate ?? null,
        currency: row.currency || 'MAD', refType: row.ref_type || 'manual', refId: row.ref_id || '',
        note: 'Vente annulée', actor: '',
        occurredTs: (Number(row.occurred_ts) || 0) + 1, reversalOf: row.id,
        meta: null,
      };
      const hash = await payloadHash(m);
      const cursor = await nextCursor(env, merchant);
      const res = await env.DB.prepare(
        `INSERT OR IGNORE INTO inventory_movements
          (id, merchant, item_id, variant_id, location_id, qty_milli, reason,
           unit_cost_cents, unit_cost_rate, currency, ref_type, ref_id, note, actor, occurred_ts,
           srv_ts, reversal_of, meta, payload_hash, created_ts)
         VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`
      ).bind(m.id, merchant, m.itemId, m.variantId, m.locationId, m.qtyMilli, m.reason,
        m.unitCostCents, m.unitCostRate, m.currency, m.refType, m.refId, m.note, m.actor, m.occurredTs,
        cursor, m.reversalOf, m.meta, hash, now).run();
      if (Number(res && res.meta && res.meta.changes) > 0) out.reversed++;
    }
  } catch (error) {
    out.error = String((error && error.message) || error).slice(0, 120);
  }
  /* Le retour part souvent après la réponse (waitUntil) : c'est lui qui l'annonce,
     pas l'annulation, sinon les écrans reliraient un stock pas encore remonté. */
  if (out.reversed) await poke(env, merchant, 'movements');
  return out;
}
