/* Le dernier passage du pont est visible à la caisse et décide si elle peut
 * déposer un ticket (45 s exactement). Garder son heure à chaque tour, et
 * profiter de cette écriture pour sonder la file du seul pont autorisé.
 * RETURNING ne s'exécute qu'après vérification du jeton et de sa révocation.
 * Même test que bridgeFromRequest : un horodatage nul ou zéro ne révoque pas.
 *
 * ?1 = maintenant, ?2 = version annoncée, ?3 = empreinte du jeton,
 * ?4 = limite du bail, ?5 = limite d'activité. Aucun état entre les tours. */
import { bearer, sha256Hex, bridgeFromRequest } from './_relay.js';

const AUTH = "token_hash = ?3 AND (revoked_ts IS NULL OR revoked_ts = 0 OR revoked_ts = '')";
const POLL = `id, merchant, name, version,
  EXISTS (SELECT 1 FROM print_jobs WHERE merchant = print_bridges.merchant
          AND status = 'queued' AND expires_ts <= ?1) AS expired,
  EXISTS (SELECT 1 FROM print_jobs WHERE merchant = print_bridges.merchant
          AND status = 'claimed' AND claimed_ts <= ?4) AS lapsed,
  EXISTS (SELECT 1 FROM print_jobs WHERE merchant = print_bridges.merchant
          AND status = 'queued' AND expires_ts > ?1
          AND (bridge_id IS NULL OR bridge_id = print_bridges.id)
          AND (claimed_ts IS NULL OR claimed_ts <= ?1)) AS pending,
  EXISTS (SELECT 1 FROM print_jobs WHERE merchant = print_bridges.merchant
          AND created_ts > ?5) AS recent`;

const TOUCH = `UPDATE print_bridges SET last_seen_ts = ?1, version = COALESCE(?2, version)
  WHERE ${AUTH} AND (last_seen_ts IS NOT ?1 OR version IS NOT COALESCE(?2, version))
  RETURNING ${POLL}`;
// Deux tours dans la même milliseconde : relire la file sans réécrire le pont.
const UNCHANGED = `SELECT ${POLL} FROM print_bridges
  WHERE ${AUTH} AND last_seen_ts = ?1 AND version IS COALESCE(?2, version)`;

export async function pollBridge(request, env, version, t, leaseLimit, activeLimit) {
  const token = bearer(request);
  if (!token) return null;
  try {
    const hash = await sha256Hex(token);
    const row = await env.DB.prepare(TOUCH).bind(t, version, hash, leaseLimit, activeLimit).first();
    if (row) return row;
    return await env.DB.prepare(UNCHANGED).bind(t, version, hash, leaseLimit, activeLimit).first();
  } catch (e) {
    // Distinguer une base indisponible (503, le pont garde son jeton) d'une
    // file absente ou illisible après authentification. Ne jamais réclamer ici.
    const bridge = await bridgeFromRequest(request, env);
    if (!bridge) return bridge;
    throw e;
  }
}
