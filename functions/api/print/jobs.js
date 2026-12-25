/* ═══════════════════════════════════════════════════════════════════════════
 * /api/print/jobs — la FILE d'impression du relais cloud.
 * ---------------------------------------------------------------------------
 *   POST ?merchant=  (caisse / propriétaire)  { target:{ip,port}|{osPrinter}, dataB64, kind, bridgeId? }
 *        → 200 { ok, id, expires_ts }
 *        → 409 { ok:false, error:'relay-offline' }   aucun pont vu depuis 45 s — la caisse
 *                                                    retombe sur son aperçu, comme un pont local absent
 *   GET  ?merchant=&id=   (caisse)            → { ok, job:{id,status,error,bytes,done_ts} }
 *
 *   GET            (pont, Bearer)             → { ok, jobs:[{id,kind,target,dataB64}], poll }
 *                                                réclame jusqu'à 5 tickets d'un coup (atomique :
 *                                                deux ponts d'un même commerce n'impriment jamais
 *                                                le même ticket) et rafraîchit last_seen
 *   POST           (pont, Bearer)             { action:'ack', id, ok, bytes?, error? } → { ok }
 *
 * Un ticket vit 10 minutes : un pont éteint pendant une heure ne recrache pas
 * quarante reçus au réveil — il les marque périmés, et la caisse l'a déjà dit
 * au comptoir à l'instant de la vente.
 * ═══════════════════════════════════════════════════════════════════════════ */

import { tenantFor } from '../_private.js';
import { pollBridge } from './_poll.js';
import { keepsAwake, keepAwakeProbe } from './_keep-awake.js';
import {
  BRIDGE_ONLINE_MS, JOB_TTL_MS, EXPIRED_RETENTION_MS, MAX_DATA_B64, CLAIM_BATCH, randomHex,
  bridgeFromRequest, dbDown, relayJson, isMissingTable, safeJsonParse, now,
} from './_relay.js';
import { SLOW_CLAIM_MS, raisePrintIncident, bridgeVersionFrom, updateOffer, saveTiming } from './_watch.js';

/* Une alerte ne retarde jamais la réponse au pont ou à la caisse. */
function later(context, promise) {
  try { if (context && typeof context.waitUntil === 'function') { context.waitUntil(promise); return; } } catch (_) {}
  promise.catch(() => {});
}

const KINDS = ['receipt', 'kitchen', 'label', 'test', 'drawer', 'report', 'wake', 'probe', 'other'];
/* ── UNE IMPRIMANTE ÉTEINTE SE VOIT AVANT LA PREMIÈRE COMMANDE (Browse, 25 nov. 2026) ──
 * L'imprimante cuisine ne répondait qu'au premier bon après une longue pause
 * (3 h la veille, la nuit ce matin) : le bon de 12:21 a expiré sans sortir.
 * Un « probe » est un vrai travail, donc le pont ouvre vraiment la connexion
 * (un « wake » est acquitté sans preuve) ; il n'écrit que ESC @, qui
 * réinitialise l'imprimante sans rien imprimer. Le contenu est imposé ici :
 * un probe ne peut rien imprimer d'autre. Il vit une minute, échoue au premier
 * refus au lieu d'être repris, n'entre jamais dans la liste des tickets à
 * réimprimer et ne peut pas être réimprimé. */
const PROBE_B64 = 'G0A=';
/* Rien à lire sur papier : jamais « à réimprimer », et vite périmé. Un tiroir-caisse qui s'ouvre cinq
   minutes après la vente, au retour de l'imprimante, n'a plus personne devant lui (25 déc. 2026). */
const PAPERLESS = "('probe', 'wake', 'drawer')";
const SHORT_LIVED = new Set(['probe', 'wake', 'drawer']);
/* ── COUPÉ (owner, 25 nov. 2026, 14:15) ──
 * Incident Browse : plus aucun ticket déposé par les caisses depuis 13:03,
 * routage par poste perdu, hub d'impression tombé. Les probes de la caisse
 * (assets/printer-health.js) et ceux du serveur (_keep-awake.js) sont arrêtés
 * le temps de trouver la cause : le dépôt d'un probe est refusé (la caisse lit
 * « pas de verdict » et ne dit rien) et le tour vide du pont n'en ajoute plus.
 * PRINT_PROBES=on (variable du projet Pages) les rallume sans déploiement de code. */
export const probesOn = (env) => !!(env && env.PRINT_PROBES === 'on');

/* L'identifiant dérive du commerce ET de la clé de l'appelant : deux commerces
   qui choisissent la même clé ne se marchent pas dessus, et la clé elle-même
   n'est pas lisible dans l'identifiant. */
async function refDigest(merchant, clientRef) {
  const bytes = new TextEncoder().encode(merchant + '\u0000' + clientRef);
  const hash = await crypto.subtle.digest('SHA-256', bytes);
  return [...new Uint8Array(hash)].slice(0, 8).map((b) => b.toString(16).padStart(2, '0')).join('');
}
/* Un ticket visé sur un pont précis garde ce pont jusqu'au bout. La colonne
   bridge_id ne le dit plus une fois le ticket réclamé (elle prend alors le pont
   qui l'a réclamé), donc le dépôt écrit la visée dans la cible, sous `_pin`,
   et elle n'est jamais rendue au pont. */
/* Le même ticket échoue encore 15 s après son dépôt : ce n'était pas une imprimante endormie, qui se
   réveille au premier essai. L'équipe l'apprend maintenant, avec le nom de l'imprimante. */
async function watchRefusedPrinter(env, bridge, id, error, t) {
  try {
    const job = await env.DB.prepare('SELECT kind, target, created_ts FROM print_jobs WHERE id = ? AND merchant = ?').bind(id, bridge.merchant).first();
    if (!job || SHORT_LIVED.has(job.kind) || t - Number(job.created_ts) < SLOW_CLAIM_MS) return;
    const target = safeJsonParse(job.target, {}) || {};
    return raisePrintIncident(env, bridge.merchant, 'printer', { target: target.osPrinter || target.ip + ':' + target.port, error, bridge: bridge.name || bridge.id, version: bridge.version || '' }, t);
  } catch (_) {}
}
function publicTarget(t) {
  if (!t || typeof t !== 'object' || !('_pin' in t || '_refused' in t || '_reprintOf' in t)) return t;
  const { _pin, _refused, _reprintOf, _attempt, ...rest } = t;
  return rest;
}
/* Someone has to fetch the ticket: an unrevoked bridge of the store seen in
   the last 45 s, or the one bridge the ticket is pinned to. */
async function bridgeOnline(env, merchant, t, bridgeId) {
  const seen = await env.DB.prepare(
    `SELECT COUNT(*) AS n FROM print_bridges
      WHERE merchant = ? AND revoked_ts IS NULL AND last_seen_ts > ?` + (bridgeId ? ' AND id = ?' : '')
  ).bind(...(bridgeId ? [merchant, t - BRIDGE_ONLINE_MS, bridgeId] : [merchant, t - BRIDGE_ONLINE_MS])).first();
  return !!(seen && Number(seen.n));
}
const MAX_REPRINT_ATTEMPTS = 8;
/** @param {string} merchant @param {string} sourceId @param {number} attempt */
async function reprintId(merchant, sourceId, attempt) {
  return 'pj_' + await refDigest(merchant, 'reprint:' + sourceId + (attempt ? ':' + attempt : ''));
}
const RECOVERABLE = "('expired', 'failed', 'uncertain')";
const RETRY_DELAY_MS = 10000;
const CLAIM_LEASE_MS = 30000;
const ACTIVE_WINDOW_MS = 2 * 60 * 1000, ACTIVE_POLL_MS = 1000, IDLE_POLL_MS = 5000;
/* Pasta Corner (owner, 5 Dec 2026): after a quiet spell its first ticket and
   drawer kick waited up to 5.8 s for the 5 s idle step. Its bridge idles at 2 s
   (about 43 000 polls a day instead of 17 000); every other shop keeps 5 s. */
const IDLE_POLL_BY_MERCHANT = { 'pasta-corner': 2000 };
const MAX_WAKE_TARGETS = 6;
const UNCERTAIN_OUTPUT = 'output-unknown-ack-timeout';
/** @type {Set<string | null>} un ticket imprimé n'a pas d'erreur (null) : jamais permanente */
const PERMANENT_BRIDGE_ERRORS = new Set(['printer-target-not-local', 'printer-target-not-saved']);

/* L'appli iPad écrit elle-même aux imprimantes et ne dépose ici qu'après deux essais ratés : la cause
   est l'imprimante ou le Wi-Fi, pas un pont. `printer` est le nom que porte l'imprimante à la caisse. */
function directFailure(d) {
  if (!d || typeof d !== 'object') return null;
  const clean = (v, n) => String(v || '').replace(/[\x00-\x1f<>]/g, ' ').trim().slice(0, n);
  return { printer: clean(d.printer, 80) || 'Une imprimante', reason: clean(d.reason, 40) };
}

function cleanTarget(t) {
  if (!t || typeof t !== 'object') return null;
  if (t.osPrinter) {
    const n = String(t.osPrinter).replace(/[\x00-\x1f]/g, '').trim().slice(0, 120);
    return n ? { osPrinter: n } : null;
  }
  const ip = String(t.ip || '').trim().slice(0, 253);
  const okIp = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.test(ip)
    ? ip.split('.').every((o) => Number(o) <= 255)
    : /^[a-z0-9]([a-z0-9-]{0,62}[a-z0-9])?(\.[a-z0-9]([a-z0-9-]{0,62}[a-z0-9])?)+$/i.test(ip);
  if (!okIp) return null;
  const port = Number(t.port) || 9100;
  if (!Number.isInteger(port) || port < 1 || port > 65535) return null;
  return { ip, port };
}

export async function onRequestOptions() {
  return new Response(null, { status: 204 });
}

export async function onRequestGet(context) {
  const { request, env } = context;
  if (!env.DB) return relayJson({ error: 'not-configured' }, 503, request);
  const t = now();

  /* ── le pont vient chercher du travail ───────────────────────────────────── */
  if (/^Bearer\s/i.test(request.headers.get('Authorization') || '')) {
    const seen = bridgeVersionFrom(request);
    try {
      const bridge = await pollBridge(request, env, seen ? seen.version : null, t, t - CLAIM_LEASE_MS, t - ACTIVE_WINDOW_MS);
      if (bridge === undefined) return dbDown(request);
      if (!bridge) return relayJson({ ok: false, error: 'unauthorized' }, 401, request);

      /* On sonde les deux échéances à chaque tour, sans écriture sur la file
       * tant que rien n'est dû. Une réclamation sans accusé a pu sortir sur
       * papier : la mettre à part, jamais la resservir automatiquement. */
      const who = { bridge: bridge.name || bridge.id, version: bridge.version || '' };
      if (bridge.expired || bridge.lapsed) {
        const sweep = [];
        if (bridge.expired) sweep.push(env.DB.prepare(
          "UPDATE print_jobs SET status = 'expired', done_ts = ? WHERE merchant = ? AND status = 'queued' AND expires_ts <= ?"
        ).bind(t, bridge.merchant, t));
        if (bridge.lapsed) sweep.push(env.DB.prepare(
          "UPDATE print_jobs SET status = 'uncertain', error = ? WHERE merchant = ? AND status = 'claimed' AND claimed_ts <= ?"
        ).bind(UNCERTAIN_OUTPUT, bridge.merchant, t - CLAIM_LEASE_MS));
        const swept = await env.DB.batch(sweep);
        // Seul le pont qui a effectivement changé ces lignes donne l'alerte.
        const lapsed = bridge.lapsed && Number(swept[sweep.length - 1]?.meta?.changes);
        if (lapsed > 0) later(context, raisePrintIncident(env, bridge.merchant, 'stuck', { ...who, count: lapsed }, t));
      }
      /* Une imprimante morte ne bloque pas les autres (Browse, 23 nov. 2026 :
       * reçus en panne, tickets cuisine servis 7 à 10 min en retard). Un pont
       * imprime en série et chaque essai vers une imprimante éteinte lui coûte
       * jusqu'à 16 s ; une reprise (`error` posé) garde sa date de dépôt et
       * passait donc devant tout ticket neuf, cinq par tour. Désormais : les
       * tickets neufs d'abord, une seule reprise par tour, et pas de réveil
       * vers une imprimante dont un ticket est en reprise. */
      const rs = bridge.pending ? await env.DB.prepare(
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
      ).bind(t, bridge.id, bridge.merchant, t, bridge.id, t, bridge.id).all() : { results: [] };
      /* Un ticket réclamé tard : pont occupé ou bloqué ailleurs. Un wake ou un
       * probe n'attend personne au comptoir, et une reprise (`error` posé) est
       * en retard à cause de l'imprimante, dit à son second échec plus bas. */
      let waitMs = 0;
      for (const j of rs.results || []) {
        if (j.kind === 'wake' || j.kind === 'probe' || j.error) continue;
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
        const recent = keepsAwake(bridge.merchant) || bridge.recent;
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

  /* ── la caisse suit un ticket qu'elle a déposé ──────────────────────────── */
  const url = new URL(request.url);
  const merchant = await tenantFor(request, env, url.searchParams.get('merchant') || '');
  if (!merchant) return relayJson({ error: 'unauthorized' }, 401, request);
  const id = String(url.searchParams.get('id') || '').slice(0, 40);
  try {
    await env.DB.prepare("UPDATE print_jobs SET status = 'expired', done_ts = expires_ts WHERE merchant = ? AND status = 'queued' AND expires_ts <= ?").bind(merchant, t).run();
    if (!id) {
      /* Not printed, for sure or maybe: expired, refused for good, or left
       * uncertain by a lost acknowledgement. Each is offered for 24 h with its
       * state, so nothing ends silently (owner ruling, 26 October).
       * A wake or a probe prints nothing: one nobody claimed is not a lost
       * ticket, so it is never listed and never reprinted (28 November). */
      const rows = await env.DB.prepare(`SELECT id, kind, status, created_ts, expires_ts, target FROM print_jobs
        WHERE merchant = ? AND status IN ${RECOVERABLE} AND COALESCE(kind, '') NOT IN ${PAPERLESS} AND expires_ts > ? ORDER BY created_ts DESC`).bind(merchant, t - EXPIRED_RETENTION_MS).all();
      // A recovery owns its own lifecycle. Hide its source even for recoveries
      // created before this filter existed; an expired replacement remains recoverable.
      // A copy that was itself copied again (a later attempt of the same source)
      // is superseded by that attempt and hidden too.
      // One lookup per 90 ids for every candidate, not one or two queries per job.
      const wanted = await Promise.all((rows.results || []).map(async (job) => {
        const lineage = safeJsonParse(job.target, {}) || {};
        return { job, copy: 'pj_' + await refDigest(merchant, 'reprint:' + job.id),
          next: lineage._reprintOf ? await reprintId(merchant, lineage._reprintOf, Number(lineage._attempt || 0) + 1) : '' };
      }));
      const ids = [...new Set(wanted.flatMap((w) => [w.copy, w.next]).filter(Boolean))], found = new Set();
      for (let i = 0; i < ids.length; i += 90) {
        const part = ids.slice(i, i + 90);
        const hit = await env.DB.prepare(`SELECT id FROM print_jobs WHERE merchant = ? AND id IN (${part.map(() => '?').join(',')})`).bind(merchant, ...part).all();
        for (const r of hit.results || []) found.add(r.id);
      }
      const pending = wanted.filter((w) => !found.has(w.copy) && !(w.next && found.has(w.next)))
        .map(({ job }) => ({ id: job.id, kind: job.kind, status: job.status, created_ts: job.created_ts, expires_ts: job.expires_ts }));
      return relayJson({ ok: true, jobs: pending }, 200, request);
    }
    const j = await env.DB.prepare(
      'SELECT id, status, error, bytes, done_ts, claimed_ts FROM print_jobs WHERE id = ? AND merchant = ?'
    ).bind(id, merchant).first();
    if (!j) return relayJson({ ok: false, error: 'not-found' }, 404, request);
    return relayJson({ ok: true, job: j }, 200, request);
  } catch (e) {
    if (isMissingTable(e)) return relayJson({ ok: false, error: 'relay-not-provisioned' }, 503, request);
    return relayJson({ ok: false, error: 'read-failed' }, 500, request);
  }
}

export async function onRequestPost(context) {
  const { request, env } = context;
  if (!env.DB) return relayJson({ error: 'not-configured' }, 503, request);
  const t = now();
  let body = {};
  try { body = (await request.json()) || {}; } catch (_) { body = {}; }

  /* ── le pont acquitte ───────────────────────────────────────────────────── */
  if (/^Bearer\s/i.test(request.headers.get('Authorization') || '')) {
    const bridge = await bridgeFromRequest(request, env);
    if (bridge === undefined) return dbDown(request);
    if (!bridge) return relayJson({ ok: false, error: 'unauthorized' }, 401, request);
    if (String(body.action || '') !== 'ack') return relayJson({ ok: false, error: 'unknown-action' }, 400, request);
    const id = String(body.id || '').slice(0, 40);
    if (!id) return relayJson({ ok: false, error: 'id-required' }, 400, request);
    const ok = !!body.ok;
    const outcome = String(body.outcome || (ok ? 'printed' : 'failed')).toLowerCase();
    if (['printed', 'failed', 'uncertain'].indexOf(outcome) === -1) return relayJson({ ok: false, error: 'invalid-outcome' }, 422, request);
    const bytes = Number(body.bytes) || 0;
    const error = outcome === 'printed' ? null : String(body.error || (outcome === 'uncertain' ? UNCERTAIN_OUTPUT : 'print-failed')).replace(/[\x00-\x1f]/g, ' ').slice(0, 300);
    try {
      /* ── LE PONT N'A PAS CETTE IMPRIMANTE ─────────────────────────────────
       * « printer-target-not-saved » / « not-local » disent : CE pont ne peut
       * pas joindre cette imprimante. C'est définitif pour lui, pas pour le
       * commerce. Un ticket non visé passe donc à un AUTRE pont en ligne du
       * commerce, et ce pont-ci est noté sous `_refused` dans la cible (jamais
       * rendue au pont) pour ne plus le réclamer. Plus aucun pont candidat, ou
       * ticket visé, ou ticket périmé : échec définitif, comme avant. */
      if (outcome === 'failed' && PERMANENT_BRIDGE_ERRORS.has(error)) {
        const job = await env.DB.prepare(
          `SELECT target, expires_ts FROM print_jobs WHERE id = ? AND merchant = ? AND bridge_id = ? AND status = 'claimed'`
        ).bind(id, bridge.merchant, bridge.id).first();
        if (!job) return relayJson({ ok: true, updated: false }, 200, request);
        const target = safeJsonParse(job.target, {}) || {};
        const refused = Array.isArray(target._refused) ? target._refused.filter((x) => typeof x === 'string') : [];
        if (!refused.includes(bridge.id)) refused.push(bridge.id);
        let other = 0;
        if (!('_pin' in target) && Number(job.expires_ts) > t) {
          const row = await env.DB.prepare(
            `SELECT COUNT(*) AS n FROM print_bridges
              WHERE merchant = ? AND revoked_ts IS NULL AND last_seen_ts > ?
                AND id NOT IN (SELECT value FROM json_each(?))`
          ).bind(bridge.merchant, t - BRIDGE_ONLINE_MS, JSON.stringify(refused)).first();
          other = Number(row && row.n) || 0;
        }
        const r = other
          ? await env.DB.prepare(
            `UPDATE print_jobs SET status = 'queued', bridge_id = NULL, claimed_ts = ?, done_ts = NULL, bytes = 0, error = ?, target = ?
              WHERE id = ? AND merchant = ? AND bridge_id = ? AND status = 'claimed'`
          ).bind(t, error, JSON.stringify({ ...target, _refused: refused.slice(-20) }), id, bridge.merchant, bridge.id).run()
          : await env.DB.prepare(
            `UPDATE print_jobs SET status = 'failed', done_ts = ?, bytes = 0, error = ?
              WHERE id = ? AND merchant = ? AND bridge_id = ? AND status = 'claimed'`
          ).bind(t, error, id, bridge.merchant, bridge.id).run();
        return relayJson({ ok: true, updated: !!(r && r.meta && r.meta.changes) }, 200, request);
      }
      /* Once a caisse has deposited a job, the durable relay owns retries.
       * A failed printer write is re-queued with the same id after the same
       * 10-second backoff the browser queue historically used. This lets the
       * browser release independent station tickets immediately without
       * weakening delivery or losing retries on navigation/reload. A job aimed
       * at one bridge (`_pin` in its target) keeps that bridge. An untargeted
       * job that the printer refused is released (bridge_id NULL) so any healthy
       * bridge of the store, including the same one, can take the retry; the
       * old claimant's duplicate ACK no longer matches and changes nothing. */
      const r = outcome === 'printed'
        ? await env.DB.prepare(
          `UPDATE print_jobs SET status = 'done', done_ts = ?, bytes = ?, error = NULL
            WHERE id = ? AND merchant = ? AND bridge_id = ? AND status IN ('claimed', 'uncertain')`
        ).bind(t, bytes, id, bridge.merchant, bridge.id).run()
        : outcome === 'uncertain'
        ? await env.DB.prepare(
          `UPDATE print_jobs SET status = 'uncertain', error = ?, bytes = 0
            WHERE id = ? AND merchant = ? AND bridge_id = ? AND status = 'claimed'`
        ).bind(error, id, bridge.merchant, bridge.id).run()
        : await env.DB.prepare(
          `UPDATE print_jobs
              SET status = CASE WHEN expires_ts <= ? OR ? = 1 OR kind = 'probe' THEN 'failed' ELSE 'queued' END,
                  done_ts = CASE WHEN expires_ts <= ? OR kind = 'probe' THEN ? ELSE NULL END,
                  claimed_ts = CASE WHEN expires_ts <= ? OR ? = 1 OR kind = 'probe' THEN claimed_ts ELSE ? END,
                  bridge_id = CASE WHEN expires_ts <= ? OR ? = 1 OR kind = 'probe' THEN bridge_id
                                   WHEN json_extract(target, '$._pin') IS NULL THEN NULL
                                   ELSE bridge_id END,
                  bytes = 0, error = ?
            WHERE id = ? AND merchant = ? AND bridge_id = ? AND status = 'claimed'`
        ).bind(t, PERMANENT_BRIDGE_ERRORS.has(error) ? 1 : 0, t, t, t, PERMANENT_BRIDGE_ERRORS.has(error) ? 1 : 0, t + RETRY_DELAY_MS, t, PERMANENT_BRIDGE_ERRORS.has(error) ? 1 : 0, error, id, bridge.merchant, bridge.id).run();
      if (outcome === 'failed') later(context, watchRefusedPrinter(env, bridge, id, error, t));
      /* Ouverture et écriture mesurées par le pont : gardées sur la ligne (migration 0039). */
      if (outcome === 'printed' && r && r.meta && r.meta.changes) later(context, saveTiming(env, bridge.merchant, bridge.id, id, body.timing));
      return relayJson({ ok: true, updated: !!(r && r.meta && r.meta.changes) }, 200, request);
    } catch (e) {
      if (isMissingTable(e)) return relayJson({ ok: false, error: 'relay-not-provisioned' }, 503, request);
      return relayJson({ ok: false, error: 'write-failed' }, 500, request);
    }
  }

  /* ── la caisse dépose un ticket ─────────────────────────────────────────── */
  const url = new URL(request.url);
  const asked = String(body.merchant || url.searchParams.get('merchant') || '');
  const merchant = await tenantFor(request, env, asked, { strict: true });
  if (!merchant) return relayJson({ error: 'unauthorized' }, 401, request);

  if (body.action === 'reprint-expired') {
    const sourceId = String(body.id || '').slice(0, 40);
    try {
      const source = await env.DB.prepare(`SELECT * FROM print_jobs WHERE id = ? AND merchant = ? AND COALESCE(kind, '') NOT IN ${PAPERLESS} AND expires_ts > ?
          AND ((status IN ('queued', 'expired') AND expires_ts <= ?) OR status IN ('failed', 'uncertain'))`).bind(sourceId, merchant, t - EXPIRED_RETENTION_MS, t).first();
      if (!source) return relayJson({ ok: false, error: 'not-found' }, 404, request);
      /* One copy per ATTEMPT. A second tap within the same attempt lands on the
       * same row (a double tap deposits one job). Once that copy has itself
       * expired or failed, the next Reprint opens attempt n+1, so the original
       * can always be sent again. A copy that is queued, claimed, done or
       * uncertain (it may have printed) is returned as it is. */
      let id = '', attempt = 0;
      for (; attempt < MAX_REPRINT_ATTEMPTS; attempt++) {
        const candidate = await reprintId(merchant, sourceId, attempt);
        const prior = await env.DB.prepare('SELECT status, expires_ts FROM print_jobs WHERE merchant = ? AND id = ?').bind(merchant, candidate).first();
        if (!prior) { id = candidate; break; }
        const dead = prior.status === 'expired' || prior.status === 'failed'
          || (prior.status === 'queued' && Number(prior.expires_ts) <= t);
        if (!dead) return relayJson({ ok: true, id: candidate }, 200, request);
      }
      if (!id) return relayJson({ ok: false, error: 'too-many-reprints' }, 409, request);
      const target = safeJsonParse(source.target, {});
      delete target._refused;
      target._reprintOf = sourceId;
      target._attempt = attempt;
      /* The same rule as a deposit: a copy nobody will fetch would expire
       * again in silence, so say relay-offline now and keep the ticket offered. */
      if (!await bridgeOnline(env, merchant, t, target._pin || null)) return relayJson({ ok: false, error: 'relay-offline' }, 409, request);
      await env.DB.batch([
        env.DB.prepare("UPDATE print_jobs SET status = 'expired', done_ts = expires_ts WHERE id = ? AND merchant = ? AND status = 'queued'").bind(sourceId, merchant),
        env.DB.prepare("INSERT OR IGNORE INTO print_jobs (id, merchant, bridge_id, kind, target, data_b64, status, created_ts, expires_ts) VALUES (?, ?, ?, ?, ?, ?, 'queued', ?, ?)").bind(id, merchant, target._pin || null, source.kind, JSON.stringify(target), source.data_b64, t, t + JOB_TTL_MS)
      ]);
      return relayJson({ ok: true, id }, 200, request);
    } catch (e) { return dbDown(request); }
  }

  if (String(body.action || '') === 'requeue-uncertain') {
    const id = String(body.id || '').slice(0, 40);
    if (!id) return relayJson({ ok: false, error: 'id-required' }, 400, request);
    try {
      const r = await env.DB.prepare(
        `UPDATE print_jobs SET status = 'queued', error = NULL, claimed_ts = NULL,
          done_ts = NULL, bridge_id = NULL
         WHERE id = ? AND merchant = ? AND status = 'uncertain' AND expires_ts > ?`
      ).bind(id, merchant, t).run();
      return relayJson({ ok: true, requeued: !!(r && r.meta && r.meta.changes) }, 200, request);
    } catch (e) {
      if (isMissingTable(e)) return relayJson({ ok: false, error: 'relay-not-provisioned' }, 503, request);
      return relayJson({ ok: false, error: 'write-failed' }, 500, request);
    }
  }

  const target = cleanTarget(body.target);
  if (!target) return relayJson({ ok: false, error: 'target-required' }, 400, request);
  const kind = KINDS.indexOf(String(body.kind || '')) !== -1 ? String(body.kind) : 'other';
  if (kind === 'probe' && !probesOn(env)) return relayJson({ ok: false, error: 'probes-off' }, 200, request);
  let dataB64 = kind === 'probe' ? PROBE_B64 : String(body.dataB64 || '');
  if (kind === 'wake' && !dataB64) dataB64 = 'EAE=';
  if (!dataB64) return relayJson({ ok: false, error: 'data-required' }, 400, request);
  if (dataB64.length > MAX_DATA_B64) return relayJson({ ok: false, error: 'too-large' }, 413, request);
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(dataB64)) return relayJson({ ok: false, error: 'bad-base64' }, 400, request);
  const ttl = SHORT_LIVED.has(kind) ? 60000 : JOB_TTL_MS;
  const bridgeId = /^pb_[0-9a-f]{16}$/.test(String(body.bridgeId || '')) ? String(body.bridgeId) : null;
  /* ── DEUX FOIS LE MÊME TICKET, PARCE QUE LA RÉPONSE S'EST PERDUE ──────────
   * La caisse dépose un ticket, le serveur le crée, et la réponse n'arrive
   * jamais — wifi du comptoir, tablette qui s'endort. La caisse retente, et
   * comme l'identifiant était tiré au hasard à chaque appel, un SECOND ticket
   * entrait dans la file : le client repartait avec deux reçus, la cuisine
   * avec deux bons. Une clé fournie par l'appelant rend la reprise inoffensive :
   * le même dépôt retombe sur la même ligne, et on le dit. */
  const clientRef = String(body.clientRef || '').trim().slice(0, 80);
  if (clientRef && !/^[A-Za-z0-9_:.-]{8,80}$/.test(clientRef)) {
    return relayJson({ ok: false, error: 'bad-client-ref' }, 400, request);
  }
  const id = clientRef ? 'pj_' + (await refDigest(merchant, clientRef)) : 'pj_' + randomHex(8);

  try {
    // Quelqu'un doit venir chercher le ticket : sans pont en ligne, dire non tout
    // de suite vaut mieux qu'un reçu qui « part » et ne sort jamais.
    if (!await bridgeOnline(env, merchant, t, bridgeId)) {
      /* Un wake ou un probe sans pont n'est pas un ticket perdu : pas d'alerte. */
      if (kind !== 'wake' && kind !== 'probe') {
        const direct = directFailure(body.direct), where = target.osPrinter || target.ip + ':' + target.port;
        later(context, raisePrintIncident(env, merchant, direct ? 'direct' : 'offline', { target: where, ...direct }, t));
      }
      return relayJson({ ok: false, error: 'relay-offline' }, 409, request);
    }

    /* UN DÉPÔT, TOUTES LES IMPRIMANTES DE LA COMMANDE (28 nov. 2026). La caisse
     * réveille d'un coup celle du comptoir et chaque poste lié (cuisine, bar)
     * dès que la commande commence (assets/printer/transports.js) : une ligne
     * par imprimante, une seule requête et un seul contrôle du pont. `targets`
     * ne vaut que pour un réveil ; un ticket part toujours vers sa seule cible. */
    if (kind === 'wake' && Array.isArray(body.targets)) {
      const seen = new Set(), list = [];
      for (const raw of [body.target, ...body.targets.slice(0, MAX_WAKE_TARGETS)]) {
        const one = cleanTarget(raw);
        const key = one && (one.osPrinter ? 'os:' + one.osPrinter : one.ip + ':' + one.port);
        if (!one || seen.has(key) || list.length >= MAX_WAKE_TARGETS) continue;
        seen.add(key); list.push(one);
      }
      const ids = list.map(() => 'pj_' + randomHex(8));
      await env.DB.batch(list.map((one, i) => env.DB.prepare(
        `INSERT OR IGNORE INTO print_jobs (id, merchant, bridge_id, kind, target, data_b64, status, created_ts, expires_ts)
         VALUES (?, ?, ?, 'wake', ?, ?, 'queued', ?, ?)`
      ).bind(ids[i], merchant, bridgeId, JSON.stringify(bridgeId ? { ...one, _pin: bridgeId } : one), dataB64, t, t + ttl)));
      return relayJson({ ok: true, id: ids[0], ids, count: ids.length, expires_ts: t + ttl }, 200, request);
    }

    const written = await env.DB.batch([
      env.DB.prepare(
        `INSERT OR IGNORE INTO print_jobs (id, merchant, bridge_id, kind, target, data_b64, status, created_ts, expires_ts)
         VALUES (?, ?, ?, ?, ?, ?, 'queued', ?, ?)`
      ).bind(id, merchant, bridgeId, kind, JSON.stringify(bridgeId ? { ...target, _pin: bridgeId } : target), dataB64, t, t + ttl),
      // Conserver la preuve non imprimée pendant 24 h après son expiration.
      env.DB.prepare('DELETE FROM print_jobs WHERE merchant = ? AND expires_ts < ?').bind(merchant, t - EXPIRED_RETENTION_MS),
    ]);
    const created = Number(written && written[0] && written[0].meta && written[0].meta.changes) > 0;
    if (!created) {
      /* Reprise d'un dépôt déjà enregistré. On ne réimprime pas : on rend la
         ligne existante, telle qu'elle est, avec son état réel. */
      const prior = await env.DB.prepare(
        'SELECT id, expires_ts, status FROM print_jobs WHERE merchant = ? AND id = ? LIMIT 1'
      ).bind(merchant, id).first();
      if (prior) {
        return relayJson({ ok: true, id: String(prior.id), expires_ts: Number(prior.expires_ts) || (t + ttl),
          status: String(prior.status || ''), duplicate: true }, 200, request);
      }
      /* Aucune ligne : l'insertion a été ignorée pour une autre raison (la même
         clé sur un AUTRE commerce, par exemple). On refuse plutôt que de
         prétendre avoir mis le ticket en file. */
      return relayJson({ ok: false, error: 'write-failed' }, 500, request);
    }
    return relayJson({ ok: true, id, expires_ts: t + ttl }, 200, request);
  } catch (e) {
    if (isMissingTable(e)) return relayJson({ ok: false, error: 'relay-not-provisioned' }, 503, request);
    return relayJson({ ok: false, error: 'write-failed' }, 500, request);
  }
}
