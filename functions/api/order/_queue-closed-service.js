/* Une clôture est absolue, cuisine comprise (Amira, 19 déc. 2026).
 *
 * Caisse A clôturée à 22 h 08 ; caisse B ouverte à 22 h 21 recevait les 157
 * emporters payés du service clos et les affichait « à préparer · En retard ».
 * La file ne regardait que l'âge des bons (six heures), jamais la clôture.
 *
 * Un bon payé avant la dernière clôture du commerce est rendu `archived`, l'état
 * que les caisses, les applications déjà installées et la tablette de cuisine
 * retirent déjà de l'écran. Rien n'est écrit en base : ventes, remises et temps
 * de préparation restent. Ne sont jamais retirés :
 *  · un bon impayé (une table laissée ouverte, un retrait à encaisser) ;
 *  · un emporter payé mais pas encore remis ;
 *  · un plat peut-être au feu quand une AUTRE caisse est restée ouverte : il
 *    garde trente minutes, sauf si la cuisine l'a déjà dit prêt. */
import { KITCHEN_TTL_MS } from './_queue-poll-policy.js';

const STILL_COOKING_MS = 30 * 60000;
/* Un poste jamais clôturé ne compte plus comme ouvert le lendemain. */
const OPEN_TILL_MS = 16 * 3600000;
/* L'heure de clôture vient de la caisse : une minute pour l'écart d'horloge et
 * l'envoi. Les écrans déjà ouverts reçoivent leurs retraits dans cette minute. */
const LATE_MS = 60000;

export const lastClose = (env, merchant, now) => env.DB.prepare(
  `SELECT c.occurred_ts AS ts, EXISTS (SELECT 1 FROM cash_session_events o
      WHERE o.merchant = c.merchant AND o.event_type = 'open' AND o.terminal_id <> c.terminal_id
        AND o.occurred_ts BETWEEN c.occurred_ts - ${OPEN_TILL_MS} AND c.occurred_ts
        AND NOT EXISTS (SELECT 1 FROM cash_session_events x WHERE x.merchant = o.merchant
          AND x.terminal_id = o.terminal_id AND x.session_id = o.session_id AND x.event_type = 'close')) AS others
     FROM cash_session_events c
    WHERE c.merchant = ? AND c.event_type = 'close' AND c.occurred_ts > ? AND c.terminal_id <> 'historique'
    ORDER BY c.occurred_ts DESC LIMIT 1`
).bind(merchant, now - KITCHEN_TTL_MS);

/* `batched` : la lecture du premier lot, absente quand le lot a été refusé. */
export async function readClose(env, merchant, now, batched) {
  let row = batched && batched.results && batched.results[0];
  if (!batched) { try { row = await lastClose(env, merchant, now).first(); } catch (_) { row = null; } }
  return row && Number(row.ts) > 0 ? { ts: Number(row.ts), others: !!Number(row.others) } : null;
}

export function ofClosedService(r, close, now) {
  if (!close || !r.paid_ts || Number(r.paid_ts) > close.ts + LATE_MS || !(Number(r.created_ts) < close.ts)) return false;
  if (r.mode !== 'table' && r.status !== 'served') return false;
  return !close.others || r.status === 'ready' || now - Number(r.created_ts) > STILL_COOKING_MS;
}

/* Un écran déjà ouvert ne relit que ce qui a changé, et une clôture ne change
 * aucun bon : il reçoit donc une fois la liste de ceux qu'elle retire. */
export async function closedTombstones(env, merchant, close, since, now) {
  if (!close || !since || since >= close.ts + LATE_MS) return [];
  try {
    const rows = await env.DB.prepare(
      `SELECT id, number, mode, table_no, total, status, created_ts, updated_ts, paid_ts FROM orders
        WHERE merchant = ? AND updated_ts > ? AND paid_ts IS NOT NULL AND created_ts < ?
          AND status IN ('accepted','ready','served') LIMIT 1000`
    ).bind(merchant, now - KITCHEN_TTL_MS, close.ts).all();
    return (rows.results || []).filter((r) => ofClosedService(r, close, now)).map((r) => ({
      id: r.id, number: r.number, mode: r.mode, table: r.table_no || '', total: r.total, lines: [],
      status: 'archived', paid: true, created_ts: r.created_ts, updated_ts: r.updated_ts,
    }));
  } catch (_) { return []; }
}
