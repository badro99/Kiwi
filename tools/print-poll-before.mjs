// Bridge GET frozen from functions/api/print/jobs.js at 35bbf9248 (no till or POST).
import { keepsAwake, keepAwakeProbe } from '../functions/api/print/_keep-awake.js';
import {
  CLAIM_BATCH,
  bridgeFromRequest, dbDown, relayJson, isMissingTable, safeJsonParse, now,
} from '../functions/api/print/_relay.js';
import { SLOW_CLAIM_MS, raisePrintIncident, bridgeVersionFrom, updateOffer } from '../functions/api/print/_watch.js';

/* Une alerte ne retarde jamais la réponse au pont ou à la caisse. */
function later(context, promise) {
  try { if (context && typeof context.waitUntil === 'function') { context.waitUntil(promise); return; } } catch (_) {}
  promise.catch(() => {});
}

export const probesOn = (env) => !!(env && env.PRINT_PROBES === 'on');

/* Un ticket visé sur un pont précis garde ce pont jusqu'au bout. La colonne
   bridge_id ne le dit plus une fois le ticket réclamé (elle prend alors le pont
   qui l'a réclamé), donc le dépôt écrit la visée dans la cible, sous `_pin`,
   et elle n'est jamais rendue au pont. */
function publicTarget(t) {
  if (!t || typeof t !== 'object' || !('_pin' in t || '_refused' in t || '_reprintOf' in t)) return t;
  const { _pin, _refused, _reprintOf, _attempt, ...rest } = t;
  return rest;
}
const CLAIM_LEASE_MS = 30000;
const ACTIVE_WINDOW_MS = 2 * 60 * 1000, ACTIVE_POLL_MS = 1000, IDLE_POLL_MS = 5000;
/* Pasta Corner (owner, 5 Dec 2026): after a quiet spell its first ticket and
   drawer kick waited up to 5.8 s for the 5 s idle step. Its bridge idles at 2 s
   (about 43 000 polls a day instead of 17 000); every other shop keeps 5 s. */
const IDLE_POLL_BY_MERCHANT = { 'pasta-corner': 2000 };
const UNCERTAIN_OUTPUT = 'output-unknown-ack-timeout';
export async function onRequestGet(context) {
  const { request, env } = context;
  if (!env.DB) return relayJson({ error: 'not-configured' }, 503, request);
  const t = now();

  /* ── le pont vient chercher du travail ───────────────────────────────────── */
  if (/^Bearer\s/i.test(request.headers.get('Authorization') || '')) {
    const bridge = await bridgeFromRequest(request, env);
    if (bridge === undefined) return dbDown(request);
    if (!bridge) return relayJson({ ok: false, error: 'unauthorized' }, 401, request);
    const seen = bridgeVersionFrom(request);
    try {
      const swept = await env.DB.batch([
        env.DB.prepare('UPDATE print_bridges SET last_seen_ts = ?, version = COALESCE(?, version) WHERE id = ?')
          .bind(t, seen ? seen.version : null, bridge.id),
        env.DB.prepare(`UPDATE print_jobs SET status = 'expired', done_ts = ? WHERE merchant = ? AND status = 'queued' AND expires_ts <= ?`)
          .bind(t, bridge.merchant, t),
        /* A claimed ticket whose lease elapsed may have reached paper before
         * the bridge lost its ACK. Quarantine it as evidence, never as safe
         * work: a bridge restart must not print an ambiguous ticket twice. */
        env.DB.prepare(`UPDATE print_jobs SET status = 'uncertain', error = ?
          WHERE merchant = ? AND status = 'claimed' AND claimed_ts <= ?`)
          .bind(UNCERTAIN_OUTPUT, bridge.merchant, t - CLAIM_LEASE_MS),
      ]);
      /* Veille (_watch.js) : un ticket pris sans accusé dans le bail ouvre une
       * tâche opérateur et prévient l'équipe, une fois par jour de service. */
      const lapsed = Number(swept && swept[2] && swept[2].meta && swept[2].meta.changes) || 0;
      const who = { bridge: bridge.name || bridge.id, version: seen ? seen.version : (bridge.version || '') };
      if (lapsed > 0) later(context, raisePrintIncident(env, bridge.merchant, 'stuck', { ...who, count: lapsed }, t));
      /* Une imprimante morte ne bloque pas les autres (Browse, 23 nov. 2026 :
       * reçus en panne, tickets cuisine servis 7 à 10 min en retard). Un pont
       * imprime en série et chaque essai vers une imprimante éteinte lui coûte
       * jusqu'à 16 s ; une reprise (`error` posé) garde sa date de dépôt et
       * passait donc devant tout ticket neuf, cinq par tour. Désormais : les
       * tickets neufs d'abord, une seule reprise par tour, et pas de réveil
       * vers une imprimante dont un ticket est en reprise. */
      const rs = await env.DB.prepare(
        `UPDATE print_jobs SET status = 'claimed', claimed_ts = ?, bridge_id = ?
          WHERE id IN (SELECT id FROM (
                        SELECT id, error, created_ts,
                               ROW_NUMBER() OVER (PARTITION BY error IS NOT NULL ORDER BY created_ts) AS nth
                          FROM print_jobs p
                         WHERE merchant = ? AND status = 'queued' AND expires_ts > ?
                           AND (bridge_id IS NULL OR bridge_id = ?)
                           AND (claimed_ts IS NULL OR claimed_ts <= ?)
                           AND NOT EXISTS (SELECT 1 FROM json_each(target, '$._refused') WHERE value = ?)
                           AND NOT (kind = 'wake' AND EXISTS (SELECT 1 FROM print_jobs f
                                     WHERE f.merchant = p.merchant AND f.status = 'queued' AND f.error IS NOT NULL
                                       AND json_extract(f.target, '$.ip') = json_extract(p.target, '$.ip'))))
                        WHERE error IS NULL OR nth = 1
                        ORDER BY error IS NOT NULL, created_ts LIMIT ${CLAIM_BATCH})
          RETURNING id, kind, target, data_b64, error, created_ts`
      ).bind(t, bridge.id, bridge.merchant, t, bridge.id, t, bridge.id).all();
      /* Un ticket réclamé tard : pont occupé ou bloqué ailleurs. Un wake ou un
       * probe n'attend personne au comptoir. */
      let waitMs = 0;
      for (const j of rs.results || []) {
        if (j.kind === 'wake' || j.kind === 'probe') continue;
        waitMs = Math.max(waitMs, t - (Number(j.created_ts) || t));
      }
      if (waitMs > SLOW_CLAIM_MS) later(context, raisePrintIncident(env, bridge.merchant, 'slow', { ...who, waitMs }, t));
      // RETURNING ne garantit pas l'ordre : le pont imprime dans l'ordre reçu.
      const jobs = (rs.results || [])
        .sort((a, b) => (a.error == null ? 0 : 1) - (b.error == null ? 0 : 1) || Number(a.created_ts) - Number(b.created_ts))
        .map((j) => ({
          id: j.id, kind: j.kind || 'other', target: publicTarget(safeJsonParse(j.target, {})), dataB64: j.data_b64,
        }));
      /* Every bridge calls here around the clock, so its idle rate is most
       * of the relay's cost. Stay at 1 s while the counter is printing (a job
       * in the last two minutes), then ease to 5 s. The Node and Rust bridges
       * honour `poll` (200–5000 ms); the Android app only from 1.0.5 (up to
       * 1.0.4 it polled every second regardless). */
      let poll = 250;
      if (!jobs.length) {
        const recent = keepsAwake(bridge.merchant) || await env.DB.prepare(
          'SELECT 1 AS hit FROM print_jobs WHERE merchant = ? AND created_ts > ? LIMIT 1'
        ).bind(bridge.merchant, t - ACTIVE_WINDOW_MS).first();
        poll = recent ? ACTIVE_POLL_MS : (IDLE_POLL_BY_MERCHANT[bridge.merchant] || IDLE_POLL_MS);
        /* Browse : une imprimante restée muette une minute reçoit un probe (_keep-awake.js). */
        const probe = probesOn(env) ? await keepAwakeProbe(env, bridge.merchant, bridge.id, t).catch(() => null) : null;
        if (probe) jobs.push(probe);
      }
      /* Une app Android en retard le voit et propose sa mise à jour (1.0.7+). */
      const update = updateOffer(seen);
      return relayJson(update ? { ok: true, merchant: bridge.merchant, jobs, poll, update } : { ok: true, merchant: bridge.merchant, jobs, poll }, 200, request);
    } catch (e) {
      if (isMissingTable(e)) return relayJson({ ok: false, error: 'relay-not-provisioned' }, 503, request);
      return relayJson({ ok: false, error: 'read-failed' }, 500, request);
    }
  }
}
