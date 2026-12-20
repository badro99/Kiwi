/* « Je prends » et « Prêt » sur un emporter payé d'avance.
 *
 * Au comptoir, encaisser remet : la commande passe à `served` au moment du
 * paiement, alors que la cuisine n'a pas fini (elle garde son bon). Son « prêt »
 * arrivait donc sur une commande terminée : refusé, et le temps de préparation
 * perdu. Ici le geste s'écrit, et rien d'autre ne bouge : la commande reste
 * `served`, la vente et la remise aussi.
 *
 * Seulement quand c'est LE PAIEMENT qui a remis la commande (même instant, même
 * requête : `served_ts = paid_ts`). Une commande remise à la main est partie ;
 * un « prêt » touché après coup ne dit rien de sa préparation. */
import { json } from '../../auth/_lib.js';
import { recordOrderCourse } from './_course.js';
import { deferCourse } from './_queue-shared.js';
import { openSides, closeSides } from '../_rules-kitchen-sides.js';

/* Le 20 déc. 2026 à 3 h : services fermés. Un bon d'avant, payé et jamais marqué
 * « prêt », ne doit pas resurgir sur la tablette en plein service. */
const KEPT_FROM = Date.UTC(2026, 11, 20, 3);

/* Encore au feu ? `r` est la ligne du sondage, `course` ses jalons. Le jalon
 * `served_ts` s'écrit juste après la réponse du paiement : un sondage tombé entre
 * les deux ne le voit pas, d'où `updated_ts = paid_ts` (écrits ensemble). */
export function cookingAfterPayment(r, lines, course) {
  const paidTs = Number(r.paid_ts) || 0;
  if (r.status !== 'served' || r.mode !== 'takeout' || !paidTs || !(Number(r.created_ts) >= KEPT_FROM) || !course || course.sent_ts == null || course.ready_ts != null) return false;
  const byPayment = course.served_ts != null ? Number(course.served_ts) === paidTs : Number(r.updated_ts) === paidTs;
  return byPayment && lines.length > 0 && !openSides(lines).every((l) => l && l.stationReady === true);
}

/* Le même bon, vu d'une caisse : `served` dit « payé », pas « cuit ». Une caisse
 * qui le découvre a besoin de l'heure où la cuisine a fini, sinon elle le range
 * dans ses bons à préparer (Amira, 19 déc. 2026). 0 = la cuisine ne l'a pas dit. */
export function kitchenDoneAt(r, lines, course) {
  if (r.mode !== 'takeout' || !course) return 0;
  if (course.ready_ts != null) return Number(course.ready_ts) || 0;
  const servedTs = Number(course.served_ts) || 0;
  if (servedTs && servedTs !== Number(r.paid_ts)) return servedTs;   // remis à la main
  return lines.length && openSides(lines).every((l) => l && l.stationReady === true) ? Number(r.updated_ts) || 0 : 0;
}

async function afterPayment(ctx, id, station, flag) {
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
    let lines = [];
    try { lines = openSides(JSON.parse(cur.lines)); } catch (_) { lines = []; }
    const mine = (l) => !!l && (!station || String(l.station || '') === station);
    if (station && !lines.some(mine)) return json({ error: 'station-not-on-order' }, 400);
    lines = lines.map((l) => (mine(l) ? { ...l, [flag]: true } : l));
    /* `updated_ts` avance : les autres écrans de la cuisine relisent le bon. */
    const previousTs = Number(cur.updated_ts) || 0;
    try {
      const saved = await env.DB.prepare(
        `UPDATE orders SET lines = ?, updated_ts = ?
          WHERE id = ? AND merchant = ? AND status = 'served' AND updated_ts = ? RETURNING id`
      ).bind(JSON.stringify(closeSides(lines)), Math.max(now, previousTs + 1), id, merchant, previousTs).first();
      if (!saved) continue;
    } catch (_) { return json({ error: 'write-failed' }, 500); }
    const answer = station ? { station, lines: closeSides(lines) } : {};
    // Le bon n'est prêt que quand le dernier poste l'a dit.
    if (flag === 'stationReady' && (!station || lines.every((l) => l && l.stationReady === true))) {
      deferCourse(context, recordOrderCourse(env, { merchant, orderId: id, orderNumber: cur.number, readyAt: now }));
    }
    return done(answer);
  }
  return json({ error: 'concurrent-update', retry: true }, 409);
}

export const readyAfterPayment = (ctx, id, station) => afterPayment(ctx, id, station, 'stationReady');
export const takenAfterPayment = (ctx, id, station) => afterPayment(ctx, id, station, 'stationAccepted');
