/* « Prêt » sur un emporter payé d'avance.
 *
 * Au comptoir, encaisser remet : la commande passe à `served` au moment du
 * paiement, alors que la cuisine n'a pas fini (elle garde son bon). Son « prêt »
 * arrivait donc sur une commande terminée : refusé, et le temps de préparation
 * perdu. Ici l'heure s'écrit, et rien d'autre ne bouge : la commande reste
 * `served`, la vente et la remise aussi.
 *
 * Seulement quand c'est LE PAIEMENT qui a remis la commande (même instant, même
 * requête : `served_ts = paid_ts`). Une commande remise à la main est partie ;
 * un « prêt » touché après coup ne dit rien de sa préparation. */
import { json } from '../../auth/_lib.js';
import { recordOrderCourse } from './_course.js';
import { deferCourse } from './_queue-shared.js';

export async function readyAfterPayment(ctx, id, station) {
  const { context, env, merchant, now } = ctx;
  for (let attempt = 0; attempt < 4; attempt++) {
    let cur = null;
    try {
      cur = await env.DB.prepare(
        `SELECT o.number, o.lines, o.updated_ts, c.ready_ts FROM orders o
           JOIN order_course c ON c.merchant = o.merchant AND c.order_id = o.id
          WHERE o.id = ? AND o.merchant = ? AND o.mode = 'takeout' AND o.status = 'served'
            AND c.sent_ts IS NOT NULL AND c.served_ts = o.paid_ts`
      ).bind(id, merchant).first();
    } catch (_) { return null; }
    if (!cur) return null;
    const done = (extra) => json({ ok: true, id, status: 'served', number: cur.number, ...extra });
    if (cur.ready_ts != null) return done({ replayed: true });
    let lines = null;
    if (station) {
      try { lines = JSON.parse(cur.lines) || []; } catch (_) { lines = []; }
      if (!lines.some((l) => l && String(l.station || '') === station)) return json({ error: 'station-not-on-order' }, 400);
      lines = lines.map((l) => (l && String(l.station || '') === station ? { ...l, stationReady: true } : l));
      const previousTs = Number(cur.updated_ts) || 0;
      try {
        const saved = await env.DB.prepare(
          `UPDATE orders SET lines = ?, updated_ts = ?
            WHERE id = ? AND merchant = ? AND status = 'served' AND updated_ts = ? RETURNING id`
        ).bind(JSON.stringify(lines), Math.max(now, previousTs + 1), id, merchant, previousTs).first();
        if (!saved) continue;
      } catch (_) { return json({ error: 'write-failed' }, 500); }
      // Le bon n'est prêt que quand le dernier poste l'a dit.
      if (!lines.every((l) => l && l.stationReady === true)) return done({ station, lines });
    }
    deferCourse(context, recordOrderCourse(env, { merchant, orderId: id, orderNumber: cur.number, readyAt: now }));
    return done(station ? { station, lines } : {});
  }
  return json({ error: 'concurrent-update', retry: true }, 409);
}
