/* Les pièces promises : confirmées pour une livraison, pas encore sorties du stock.
 *
 * Le stock d'une livraison ne bouge qu'à son règlement (propriétaire, 30 octobre 2026,
 * functions/api/_delivery-stock.js). Entre la confirmation et le règlement, plusieurs
 * jours, la dernière pièce restait en vente sur le site et au comptoir : elle pouvait
 * partir deux fois (joué le 28 décembre). Le compte du stock ne change pas ; ces
 * pièces-là sont simplement retirées de ce qui est encore à vendre :
 *   · le site ne les propose plus (functions/api/shop/catalog.js) ;
 *   · une autre commande du site qui les demande prévient la boutique à la
 *     confirmation (functions/api/shop/decide.js) ;
 *   · la caisse prévient avant de vendre la dernière (functions/api/shop/orders.js
 *     les lui donne, assets/pos-boutique/oversell.js les dit).
 * Une livraison réglée, rendue ou annulée ne retient plus rien. Lecture seule. */
import { catalogFamily } from './_catalog-family.js';
import { colorMatch, HELD, TAKEN } from './_delivery-stock.js';

/* Une livraison se confirme seule au bout de quinze jours (functions/api/receivables.js) :
 * au-delà de quarante, une ligne restée là ne retient plus une pièce. */
const WINDOW_MS = 40 * 86400000;
const list = (json) => { try { const v = JSON.parse(json || '[]'); return Array.isArray(v) ? v : []; } catch (_) { return []; } };
const shipsFrom = (row) => { try { return String((JSON.parse(row.impact || '{}') || {}).from || '') || row.merchant; } catch (_) { return row.merchant; } };

async function heldRows(db, merchant, since) {
  return (await db.prepare(`SELECT h.merchant, h.sale_id, h.impact, s.lines, s.ref FROM sale_audit h
      JOIN sales s ON s.id = h.sale_id AND s.merchant = h.merchant AND s.void_ts IS NULL
     WHERE h.merchant = ? AND h.ts >= ? AND h.action = '${HELD}'
       AND NOT EXISTS (SELECT 1 FROM sale_audit t WHERE t.sale_id = h.sale_id AND t.merchant = h.merchant AND t.action = '${TAKEN}')
     ORDER BY h.ts DESC LIMIT 500`).bind(merchant, since).all()).results || [];
}

/* [{ saleId, ref, productId, size, color, q }] ; [] quand rien n'est promis ou illisible :
 * une page qui s'affiche vaut mieux qu'une vitrine fermée. */
export async function reservedPieces(env, merchant, now = Date.now()) {
  const db = env.DB, since = now - WINDOW_MS;
  try {
    let rows = await heldRows(db, merchant, since);
    /* « Envoyé de » : le colis d'une boutique sœur peut partir d'ici, et le nôtre de là-bas. */
    const family = await catalogFamily(env, merchant);
    for (const sister of family ? family.members.filter((m) => m !== merchant) : []) rows = rows.concat(await heldRows(db, sister, since));
    rows = rows.filter((r) => { const from = shipsFrom(r); return (family && family.members.includes(from) ? from : r.merchant) === merchant; });
    const back = new Map();
    for (let i = 0; i < rows.length; i += 80) {
      const part = rows.slice(i, i + 80);
      const rs = await db.prepare(`SELECT sale_id, impact FROM sale_audit WHERE action = 'delivery-return' AND sale_id IN (${part.map(() => '?').join(',')})`)
        .bind(...part.map((r) => r.sale_id)).all();
      for (const r of rs.results || []) {
        let lines = [];
        try { lines = (JSON.parse(r.impact || '{}') || {}).lines || []; } catch (_) { lines = []; }
        for (const l of Array.isArray(lines) ? lines : []) { const k = r.sale_id + '|' + Number(l && l.i); back.set(k, (back.get(k) || 0) + (Number(l && l.q) || 0)); }
      }
    }
    return rows.flatMap((r) => list(r.lines).map((l, i) => {
      const [productId, size, color] = String((l && l.v) || '').split(':');
      return { saleId: String(r.sale_id), ref: String(r.ref || ''), productId, size: size || '', color: color || '',
        q: l && l.kd === 'fee' ? 0 : Math.max(0, (Number(l && l.q) || 0) - (back.get(r.sale_id + '|' + i) || 0)) };
    }).filter((p) => p.productId && p.q > 0));
  } catch (_) { return []; }
}

/* Le même catalogue, chaque taille moins ce qui en est promis. `except` : la vente que
 * l'on confirme de nouveau après une coupure ne se retient pas elle-même. */
export function lessReserved(catalog, pieces, except = '') {
  for (const p of pieces || []) {
    if (p.saleId === except) continue;
    let want = p.q;
    for (const v of (catalog.variants || []).filter((x) => x.productId === p.productId && String(x.size || '') === p.size && colorMatch(x, p.color))) {
      const take = Math.min(want, Math.max(0, Number(v.stock) || 0));
      v.stock = (Number(v.stock) || 0) - take; want -= take;
    }
  }
  return catalog;
}
