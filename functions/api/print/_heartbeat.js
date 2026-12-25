/* ═══════════════════════════════════════════════════════════════════════════
 * La veille d'impression, chaque minute (plan du 9 déc. 2026, semaine 1).
 * ---------------------------------------------------------------------------
 * _watch.js lève une alerte quand le serveur VOIT passer quelque chose : un
 * ticket déposé sans pont en ligne, un ticket réclamé sans acquittement. Mais
 * un pont qui se tait entre deux commandes (tablette tuée par le système, Wi-Fi
 * perdu) ne produit aucun passage : on l'apprenait au ticket suivant, raté,
 * par le commerçant. Le Worker kiwi-print-heartbeat (workers/print-heartbeat)
 * appelle POST /api/print/heartbeat chaque minute ; ce module cherche :
 *   silent  · un commerce en service (un ticket relayé dans les 2 h) dont le
 *             pont le plus récent ne s'est plus montré depuis 3 min ;
 *   stuck   · un ticket réclamé il y a plus d'une minute, jamais acquitté ni
 *             passé « incertain » (aucun pont ne repasse pour le marquer) ;
 *   waiting · un ticket en file depuis plus d'une minute, encore valide ;
 *   printer · le même, mais qu'un pont a déjà essayé : c'est l'imprimante.
 * Chaque signal passe par raisePrintIncident : une tâche opérateur par commerce
 * et par journée, un courriel seulement quand elle naît ou se rouvre. La nuit,
 * sans ticket depuis 2 h, rien ne sonne.
 * Lecture seule sur print_jobs et print_bridges, tables purgées (quelques
 * centaines de lignes) : trois requêtes par minute.
 * ═══════════════════════════════════════════════════════════════════════════ */

import { raisePrintIncident } from './_watch.js';

export const SILENT_MS = 3 * 60 * 1000;
export const ACTIVE_MS = 2 * 3600 * 1000;
export const STUCK_MS = 60 * 1000;
export const WAITING_MS = 60 * 1000;
/* Un pont muet depuis plus de 6 h n'est plus « tombé en service » : c'est une
   tablette rangée ou remplacée. La console le montre déjà hors ligne. */
export const FORGOTTEN_MS = 6 * 3600 * 1000;

/* Pur : lignes lues → signaux. Testé sans base (print-heartbeat-test). */
export function findIncidents({ bridges = [], recent = [], open = [] }, t) {
  const out = [];
  const lastJob = new Map(recent.map((r) => [r.merchant, Number(r.last_job) || 0]));
  const freshest = new Map();
  for (const b of bridges) {
    const seen = Number(b.last_seen_ts) || 0;
    const cur = freshest.get(b.merchant);
    if (!cur || seen > cur.seen) freshest.set(b.merchant, { seen, name: b.name || b.id, version: b.version || '' });
  }
  for (const [merchant, b] of freshest) {
    const silentMs = t - b.seen, job = lastJob.get(merchant);
    if (!job || t - job > ACTIVE_MS) continue;
    if (silentMs < SILENT_MS || silentMs > FORGOTTEN_MS) continue;
    out.push({ merchant, kind: 'silent', detail: { silentMs, sinceJobMs: t - job, bridge: b.name, version: b.version } });
  }
  const stuck = new Map(), waiting = new Map(), printer = new Map();
  for (const j of open) {
    if (j.status === 'claimed' && t - (Number(j.claimed_ts) || 0) > STUCK_MS) stuck.set(j.merchant, (stuck.get(j.merchant) || 0) + 1);
    else if (j.status === 'queued' && t - (Number(j.created_ts) || 0) > WAITING_MS && Number(j.expires_ts) > t) {
      if (j.error) printer.set(j.merchant, { count: ((printer.get(j.merchant) || {}).count || 0) + 1, target: j.ip || '', error: j.error });
      else waiting.set(j.merchant, (waiting.get(j.merchant) || 0) + 1);
    }
  }
  for (const [merchant, count] of stuck) out.push({ merchant, kind: 'stuck', detail: { count } });
  for (const [merchant, detail] of printer) out.push({ merchant, kind: 'printer', detail });
  for (const [merchant, count] of waiting) out.push({ merchant, kind: 'waiting', detail: { count } });
  return out;
}

export async function runHeartbeat(env, t = Date.now()) {
  const [bridges, recent, open] = await Promise.all([
    env.DB.prepare(
      `SELECT id, merchant, name, version, last_seen_ts FROM print_bridges
        WHERE revoked_ts IS NULL AND last_seen_ts > ?`
    ).bind(t - FORGOTTEN_MS).all(),
    env.DB.prepare(
      `SELECT merchant, MAX(created_ts) AS last_job FROM print_jobs
        WHERE created_ts > ? AND (kind IS NULL OR kind <> 'probe') GROUP BY merchant`
    ).bind(t - ACTIVE_MS).all(),
    env.DB.prepare(
      `SELECT merchant, status, created_ts, claimed_ts, expires_ts, error, json_extract(target, '$.ip') AS ip FROM print_jobs
        WHERE status IN ('queued', 'claimed') AND created_ts > ? AND (kind IS NULL OR kind <> 'probe')`
    ).bind(t - ACTIVE_MS).all(),
  ]);
  const incidents = findIncidents({
    bridges: (bridges && bridges.results) || [],
    recent: (recent && recent.results) || [],
    open: (open && open.results) || [],
  }, t);
  const raised = [];
  for (const i of incidents) raised.push({ merchant: i.merchant, kind: i.kind, outcome: await raisePrintIncident(env, i.merchant, i.kind, i.detail, t) });
  return { checked: ((bridges && bridges.results) || []).length, raised };
}
