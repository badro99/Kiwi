/* La vente d'un emporter annulée annule sa commande.
 *
 * Joué à Amira Cafe le 25 décembre 2026, puis sur une vraie caisse le 28 : un
 * emporter payé, sa vente annulée. L'argent et le stock revenaient, mais la
 * commande restait `served`, « payée » : la cuisine gardait « Commencer » sur un
 * plat que personne n'attendait plus, aucun bon ANNULÉ ne sortait, et
 * l'historique disait « Payée à ». Une commande annulée AVANT d'être payée, elle,
 * prévenait déjà la cuisine : c'est le même état, `rejected` et `cancel_ts`, que
 * chaque écran sait lire.
 *
 * Ne bougent pas :
 *   · une table : ses convives mangent (« Rouvrir la table » est l'autre geste) ;
 *   · une commande remise à la main : elle est partie, la cuisine a fini ;
 *   · une addition partagée dont une autre part est encore payée ;
 *   · une commande Glovo ou d'une boutique en ligne : c'est là-bas qu'on l'annule ;
 *   · une commande de plus d'un jour : corriger les livres ne touche pas la cuisine ;
 *   · une commande que personne n'a payée, ou que les ventes annulées ne couvrent pas.
 *     Le numéro d'une vente vient de la caisse : une vente de 1 MAD qui nomme une
 *     commande l'aurait annulée sans l'accord du patron (`cancel-order`).
 *
 * Pas de ligne dans kitchen_voids : la vente annulée est déjà au journal, avec
 * son montant et la personne. Une seconde ligne la compterait deux fois. */
import { closeOrderCourses } from './_course.js';

const DAY_MS = 24 * 60 * 60 * 1000;

/* La caisse nomme la vente d'après la commande (caisse-accounting/record-sale.js),
 * et le serveur garde les 32 derniers caractères : `sale-ref-…-sale-ord-x-y`, et
 * `-split-n` pour une part. */
export const orderOfSale = (saleId) => (/(ord-[a-z0-9]{6,12}-[a-z0-9]{6,12})(?:-split-\d{1,2})?$/.exec(String(saleId || '')) || [])[1] || '';

/* Les ventes annulées qui nomment la commande `o` la paient en entier, avant remise.
 * Au journal (activity.js), c'est aussi ce qui dit que la vente raconte déjà
 * l'annulation. `paid_ts` ne suffit pas : payer une table le pose sur toutes les
 * commandes de la visite, même celles annulées avant. */
export const VOIDS_COVER_ORDER = `(o.paid_ts IS NOT NULL AND o.mode <> 'table' AND (
  SELECT COALESCE(SUM(COALESCE(s.gross_amount_cents, s.amount_cents, s.amount * 100)), 0) FROM sales s
   WHERE s.merchant = o.merchant AND s.void_ts IS NOT NULL AND instr(s.id, o.id) > 0
     AND s.ts BETWEEN o.created_ts - ${DAY_MS} AND o.created_ts + ${DAY_MS}) >= ROUND(o.total * 100) - 1)`;

/* Ce que vaut l'emporter que la vente emporterait avec elle : c'est là-dessus que se juge l'accord du patron.
 * Le montant avant remise vient de la caisse : une vente « 72,50, remise 71,50 » coûte 1 MAD et annulait une
 * commande de 72,50 sous le seuil. Pas de commande : 0. Illisible : null, jamais 0 :
 * l'appelant refuse, sinon une panne d'un instant ferait passer l'annulation sous le seuil. */
export async function takeawayCents(env, merchant, sale) {
  const id = orderOfSale(sale && sale.id);
  if (!id) return 0;
  try {
    const row = await env.DB.prepare("SELECT total FROM orders WHERE id = ? AND merchant = ? AND mode <> 'table' AND paid_ts IS NOT NULL AND created_ts > ?")
      .bind(id, merchant, Date.now() - DAY_MS).first();
    return row ? Math.max(0, Math.round((Number(row.total) || 0) * 100)) : 0;
  } catch (_) { return null; }
}

/* Rend la commande annulée, ou null. Ne lève jamais : la vente est déjà annulée. */
export async function cancelVoidedTakeaway(env, merchant, sale, { now, actor = '', actorId = '' }) {
  const id = orderOfSale(sale && sale.id);
  if (!id) return null;
  try {
    const row = await env.DB.prepare(
      `UPDATE orders AS o SET status = 'rejected', updated_ts = MAX(?, updated_ts + 1),
              cancel_actor_id = ?, cancel_actor_name = ?, cancel_ts = ?
        WHERE o.id = ? AND o.merchant = ? AND o.created_ts > ? AND ${VOIDS_COVER_ORDER}
          AND COALESCE(o.channel, '') IN ('', 'kiwi', 'caisse', 'serveur')
          AND (o.status IN ('pending','accepted','ready')
            OR (o.status = 'served' AND o.paid_ts = COALESCE((SELECT c.served_ts FROM order_course c
                  WHERE c.merchant = o.merchant AND c.order_id = o.id), o.paid_ts)))
          AND NOT EXISTS (SELECT 1 FROM sales s WHERE s.merchant = o.merchant AND s.void_ts IS NULL
                AND s.ts >= o.created_ts - ? AND instr(s.id, o.id) > 0)
        RETURNING id, number, session_id`
    ).bind(now, String(actorId).slice(0, 80), String(actor).slice(0, 80), now, id, merchant, now - DAY_MS, DAY_MS).first();
    if (!row) return null;
    if (row.session_id) await closeOrderCourses(env, { merchant, sessionId: row.session_id, closedAt: now });
    return { id: row.id, number: row.number };
  } catch (_) { return null; }
}
