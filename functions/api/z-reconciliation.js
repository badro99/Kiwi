// Read-only comparison of a till's closed Z with the authoritative sales ledger.
// Missing receipts are never fabricated here: only the originating till can
// requeue their full, locally preserved payment payloads.
import { entitledMerchant, tillVerification } from '../auth/_lib.js';
import { businessDate, businessBoundary, addBusinessDays, merchantZone, merchantCutoff } from './_business-day.js';
import { closedServiceReceipts, dayReviewed, validDay } from './_z-review.js';

function json(value, status = 200) {
  return new Response(JSON.stringify(value), { status,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
}
async function schema(DB) {
  // Schema owned by migrations 0001–0010.
}
export async function onRequestPost({ request, env }) {
  if (!env?.DB) return json({ error: 'no-db' }, 503);
  let body;
  try { body = await request.json(); } catch (_) { return json({ error: 'bad-json' }, 400); }
  const merchant = String(body?.merchant || '').slice(0, 64);
  const till = merchant ? await tillVerification(request, env, merchant) : null;
  if (!till || !till.ok) return json({ error: 'till-required' }, 403);
  const day = String(body.day || '');
  const terminalId = String(body.terminalId || '').trim().slice(0, 64);
  // Le poste certifié : seulement quand le jeton d'appareil qui signe ce Z est
  // celui du terminal déclaré. Un ancien jeton sans appareil, ou un autre
  // appareil, ne certifie rien : ses reçus hors manifeste restent informatifs.
  const ownAuthor = till.deviceId && till.deviceId === terminalId ? 'till:' + terminalId : '';
  const sales = body.sales;
  if (!validDay(day) || !/^[A-Za-z0-9:_-]{1,64}$/.test(terminalId)
    || !Array.isArray(sales) || sales.length > 5000
    || !Number.isSafeInteger(body.count) || body.count < 0
    || !Number.isSafeInteger(body.totalCents) || Math.abs(body.totalCents) > 100000000000
    || (body.cutoff != null && (!Number.isInteger(body.cutoff) || body.cutoff < 0 || body.cutoff > 12))
    || (body.unqueuedCount != null && (!Number.isSafeInteger(body.unqueuedCount) || body.unqueuedCount < 0 || body.unqueuedCount > 5000))
    || (body.unqueuedCents != null && (!Number.isSafeInteger(body.unqueuedCents) || Math.abs(body.unqueuedCents) > 100000000)))
    return json({ error: 'bad-z-report' }, 400);
  const seen = new Set();
  let sum = 0, saleCount = 0;
  const local = new Map();
  for (const sale of sales) {
    const id = String(sale?.id || '').trim();
    const cents = sale?.amountCents;
    const method = String(sale?.method || '');
    if (!/^[A-Za-z0-9:_-]{1,64}$/.test(id) || seen.has(id)
      || !Number.isSafeInteger(cents) || cents < -20000000 || cents > 20000000
      || (cents < 0 && sale.kind !== 'refund') || (cents >= 0 && sale.kind === 'refund')
      || !/^[a-z-]{1,16}$/.test(method)) return json({ error: 'bad-z-sale' }, 400);
    seen.add(id); sum += cents; if (cents >= 0) saleCount++; local.set(id, { amountCents: cents, method });
  }
  let unqueuedCount = body.unqueuedCount || 0, unqueuedCents = body.unqueuedCents || 0;
  if (saleCount + unqueuedCount !== body.count || sum + unqueuedCents !== body.totalCents)
    return json({ error: 'z-total-mismatch' }, 400);
  const zone = await merchantZone(env, merchant);
  // Jobs queued before this protocol carried no cutoff and were compared at
  // 05:00 by the old server. Do not reinterpret a durable old Z after the
  // merchant changes trading hours. New tills always send report.cutoff.
  // A new Z is compared on the STORE's day (merchantCutoff, the boundary
  // /api/sale and the dashboard count on), never on the window the till
  // sent: a till with stale hours would otherwise reconcile its own window
  // and read as matched. The till's cutoff stays on record; when it differs
  // the Z counted another window, so it cannot match (see tillCutoff below).
  const tillCutoff = body.cutoff == null ? null : body.cutoff;
  const cutoff = tillCutoff == null ? 5 : await merchantCutoff(env, merchant);
  const staleCutoff = tillCutoff != null && tillCutoff !== cutoff;
  const dayFrom = businessBoundary(day, cutoff, zone);
  const to = businessBoundary(addBusinessDays(day, 1), cutoff, zone);
  /* Un service ouvert avant l'heure de bascule (04:50 → 05:20) : son Z compte
     tout le tiroir, depuis l'ouverture (day-report.js · from). Le serveur
     compare la même fenêtre, jamais plus d'un jour en arrière ; sinon les
     ventes d'avant 5 h passaient pour « non transmises ». */
  const opened = Number(body.from);
  const from = Number.isSafeInteger(opened) && opened < dayFrom && opened >= businessBoundary(addBusinessDays(day, -1), cutoff, zone) ? opened : dayFrom;
  let remote;
  const readDay = columns => env.DB.prepare(`SELECT ${columns} FROM sales
      WHERE merchant = ? AND ts >= ? AND ts < ? AND void_ts IS NULL ORDER BY ts LIMIT 5001`)
      .bind(merchant, from, to).all();
  try {
    remote = (await readDay('id, amount, amount_cents, method, ts, written_by')).results || [];
  } catch (error) {
    // Base pas encore migrée (migrations/0011) : sans auteur, rien n'est certifié.
    if (!/written_by/.test(String((error && error.message) || error))) return json({ error: 'db-read-failed' }, 503);
    try { remote = (await readDay('id, amount, amount_cents, method, ts')).results || []; }
    catch (_) { return json({ error: 'db-read-failed' }, 503); }
  }
  if (remote.length > 5000) return json({ error: 'day-too-large' }, 409);
  const server = new Map(remote.map(row => [row.id, {
    amountCents: row.amount_cents == null ? Number(row.amount) * 100 : Number(row.amount_cents), method: row.method, ts: Number(row.ts) || 0,
    author: String(row.written_by || ''),
  }]));
  // The other till's closed service, counted in this till's day with no ids.
  const closedService = staleCutoff ? [] : await closedServiceReceipts(env.DB, merchant, { from, to, count: unqueuedCount, cents: unqueuedCents,
    rows: [...server].filter(([id]) => !local.has(id)).map(([id, row]) => ({ id, ...row })) });
  for (const row of closedService) local.set(row.id, { amountCents: row.amountCents, method: row.method });
  if (closedService.length) unqueuedCount = unqueuedCents = 0;
  const missing = [], mismatched = [], extra = [];
  let missingCents = 0, serverCents = 0, serverCount = 0;
  for (const [id, row] of local) {
    const stored = server.get(id);
    if (!stored) { missing.push(id); missingCents += row.amountCents; }
    else {
      serverCount++;
      serverCents += stored.amountCents;
      if (stored.amountCents !== row.amountCents || stored.method !== row.method) mismatched.push(id);
    }
  }
  for (const [id, row] of server) {
    if (!local.has(id)) extra.push(id);
  }
  // Reçus durables qu'AUCUN manifeste du jour ne revendique : ce poste, ni le
  // Z déposé par un autre poste du MÊME commerce pour le MÊME jour.
  // - Écrits par CET appareil (sales.written_by = 'till:<terminal>', posé par
  //   /api/sale depuis le jeton d'appareil, jamais depuis le corps) : le Z les
  //   a oubliés, c'est un vrai écart. Ils entrent dans `unreported`, dans le
  //   compte et le montant serveur, et le statut devient `mismatch`.
  // - Tous les autres (app serveur, tableau de bord, autre caisse, tablette
  //   partagée, ancien jeton, lignes d'avant la colonne) restent dans
  //   `omitted`, à titre d'information seulement : id, canal et libellé sont
  //   choisis par le client et /api/sale ré-identifie les paiements de table,
  //   donc rien d'autre ne dit quelle surface a créé le reçu.
  // Lu seulement s'il y a des reçus hors manifeste et pour un Z fermé (un
  // instantané ouvert garde sa propre portée).
  const closedReport = body.closed !== false;
  const omitted = [], unreported = [];
  let omittedCents = 0, unreportedCents = 0;
  if (closedReport && extra.length) {
    const claimed = new Set();
    try {
      await schema(env.DB);
      const others = (await env.DB.prepare(`SELECT result_json FROM z_reconciliations
        WHERE merchant = ? AND business_day = ? AND terminal_id <> ? LIMIT 64`)
        .bind(merchant, day, terminalId).all()).results || [];
      for (const other of others) {
        let parsed; try { parsed = JSON.parse(other.result_json || '{}'); } catch (_) { continue; }
        for (const item of Array.isArray(parsed.manifest) ? parsed.manifest : []) {
          if (item && item.id != null) claimed.add(String(item.id));
        }
      }
    } catch (error) { return json({ error: 'db-read-failed' }, 503); }
    for (const id of extra) {
      if (claimed.has(id)) continue;
      const stored = server.get(id);
      /* Un reçu à 0 MAD (livraison que le livreur encaisse plus tard, vente au
         carnet de crédit) ne fait bouger aucun centime : le Z boutique l'écarte
         exprès, il reste informatif au lieu de faire tomber toute la journée. */
      if (ownAuthor && stored.author === ownAuthor && stored.amountCents !== 0) {
        unreported.push(id); unreportedCents += stored.amountCents;
        serverCount++; serverCents += stored.amountCents;
      } else { omitted.push(id); omittedCents += stored.amountCents; }
    }
  }
  // A missing receipt alone does NOT make a permanent rejection retryable.
  // Only reasons removed by this release are eligible. Conflicting financial
  // identities and malformed payloads stay quarantined for human resolution.
  const comparisonId = crypto.randomUUID(), comparedAt = Date.now();
  const blocked = (Array.isArray(body.blocked) ? body.blocked : []).slice(0, 200).filter(row =>
    local.has(String(row?.id)) && Number.isSafeInteger(row.amountCents) && Math.abs(row.amountCents) <= 20000000
  ).map(row => ({ id: String(row.id).slice(0,64), amountCents: row.amountCents,
    method: String(row.method || '').slice(0,16), ts: Number(row.ts) || 0,
    reason: String(row.reason || 'unknown').slice(0,96), status: Number(row.status) || 0 }));
  const relaxed = new Set(['table-session-missing', 'service-session-table-mismatch',
    'open-service-session-required', 'send-order-before-payment']);
  const retryable = blocked.filter(row => missing.includes(row.id) && relaxed.has(row.reason)
    && [404,409].includes(row.status)).map(row => ({ id: row.id, reason: row.reason,
      status: row.status, comparisonId, comparedAt, merchant, changed: 'visit-rule-relaxed' }));
  const result = { comparisonId, blocked, retryable,
    manifest: [...local].map(([id, row]) => ({ id, amountCents: row.amountCents, method: row.method })), closedServiceCount: closedService.length, day, terminalId, cutoff, ...(from !== dayFrom ? { from } : {}),
    ...(tillCutoff != null ? { tillCutoff } : {}), staleCutoff,
    unqueuedCount, unqueuedCents, reportedCount: body.count, reportedCents: body.totalCents,
    serverCount, serverCents, missing, missingCents, mismatched, extra, omitted, omittedCents,
    unreported, unreportedCents,
    closed: closedReport, since: comparedAt,
    gapCents: body.totalCents - serverCents,
    status: staleCutoff || missing.length || mismatched.length || unreported.length || unqueuedCount || unqueuedCents || body.totalCents !== serverCents ? 'mismatch' : 'matched' };
  try {
    await schema(env.DB);
    await env.DB.prepare(`INSERT INTO z_reconciliations
      (merchant,business_day,terminal_id,reported_count,reported_cents,server_count,server_cents,
       missing_count,missing_cents,mismatch_count,extra_count,status,result_json,updated_ts)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)
      ON CONFLICT(merchant,business_day,terminal_id) DO UPDATE SET
       reported_count=excluded.reported_count,reported_cents=excluded.reported_cents,
       server_count=excluded.server_count,server_cents=excluded.server_cents,
       missing_count=excluded.missing_count,missing_cents=excluded.missing_cents,
       mismatch_count=excluded.mismatch_count,extra_count=excluded.extra_count,
       status=excluded.status,updated_ts=excluded.updated_ts,
       result_json=CASE WHEN excluded.status='mismatch' AND z_reconciliations.status='mismatch'
         AND COALESCE(json_extract(z_reconciliations.result_json,'$.closed'),1)=json_extract(excluded.result_json,'$.closed')
         THEN json_set(excluded.result_json,'$.since',COALESCE(json_extract(z_reconciliations.result_json,'$.since'),z_reconciliations.updated_ts))
         ELSE excluded.result_json END`)
      .bind(merchant, day, terminalId, body.count, body.totalCents, serverCount, serverCents,
        missing.length, missingCents, mismatched.length, extra.length, result.status, JSON.stringify(result), Date.now()).run();
  } catch (error) { return json({ error: 'db-write-failed' }, 503); }
  return json({ ok: true, ...result });
}

export async function onRequestGet({ request, env }) {
  if (!env?.DB) return json({ error: 'no-db' }, 503);
  const url = new URL(request.url);
  const asked = String(url.searchParams.get('merchant') || '').slice(0, 64);
  const merchant = asked && await entitledMerchant(request, env, asked);
  if (!merchant || merchant !== asked) return json({ error: 'forbidden-merchant' }, 403);
  const zone = await merchantZone(env, merchant);
  const configuredCutoff = await merchantCutoff(env, merchant);
  try {
    await schema(env.DB);
    const rows = (await env.DB.prepare(`SELECT business_day, terminal_id, reported_count, reported_cents,
      server_count, server_cents, missing_count, missing_cents, mismatch_count, extra_count,
      status, result_json, updated_ts FROM z_reconciliations WHERE merchant = ? ORDER BY business_day DESC, updated_ts DESC LIMIT 14`)
      .bind(merchant).all()).results || [];
    for (const row of rows) {
      try { row.closed = JSON.parse(row.result_json || '{}').closed !== false; }
      catch (_) { row.closed = true; } // pre-upgrade jobs were close-only
      delete row.result_json;
    }
    const conflicts = (await env.DB.prepare(`SELECT sale_id, amount_cents, method, updated_ts
      FROM sale_sync_conflicts WHERE merchant = ? ORDER BY updated_ts DESC LIMIT 14`)
      .bind(merchant).all()).results || [];
    const day = url.searchParams.get('day') || businessDate(Date.now(), configuredCutoff, zone);
    if (!validDay(day)) return json({ error: 'bad-day' }, 400);
    const dayRows = (await env.DB.prepare(`SELECT * FROM z_reconciliations
      WHERE merchant = ? AND business_day = ? ORDER BY updated_ts DESC`).bind(merchant, day).all()).results || [];
    const reportedCutoffs = dayRows.map(row => {
      try { return JSON.parse(row.result_json || '{}').cutoff; } catch (_) { return null; }
    });
    const cutoffs = [...new Set(reportedCutoffs.filter(value => Number.isInteger(value) && value >= 0 && value <= 12))];
    // A report written before this release used 05:00. Never reinterpret that
    // historical document under a newer merchant setting, or union it with
    // a 07:00 report as though the two tills described the same interval.
    const legacyCutoff = reportedCutoffs.some(value => !Number.isInteger(value) || value < 0 || value > 12);
    // A Z the till counted on another boundary than the store's (stale hours).
    const staleTill = dayRows.some(row => {
      try { const r = JSON.parse(row.result_json || '{}'); return Number.isInteger(r.tillCutoff) && r.tillCutoff !== r.cutoff; }
      catch (_) { return false; }
    });
    const cutoffConflict = staleTill || cutoffs.length > 1 || legacyCutoff && cutoffs.some(value => value !== 5);
    const cutoff = cutoffs.length === 1 ? cutoffs[0] : dayRows.length ? 5 : configuredCutoff;
    const ledger = (await env.DB.prepare(`SELECT id, amount, amount_cents, method FROM sales
      WHERE merchant = ? AND ts >= ? AND ts < ? AND void_ts IS NULL`)
      .bind(merchant, businessBoundary(day, cutoff, zone), businessBoundary(addBusinessDays(day, 1), cutoff, zone)).all()).results || [];
    const recordedCents = ledger.reduce((n,r) => n + Math.round(r.amount_cents == null ? Number(r.amount)*100 : Number(r.amount_cents)), 0);
    const recordedCount = ledger.filter(r => Number(r.amount_cents == null ? Number(r.amount)*100 : r.amount_cents) >= 0).length;
    const remote = new Map(ledger.map(r => [r.id,r]));
    const reports = dayRows.map(row => ({ row, result: JSON.parse(row.result_json || '{}') }));
    const closed = reports.filter(x => x.result.closed !== false);
    const comparison = closed.length ? closed : reports;
    // Manifests allow exact union across tills (imported receipts can overlap).
    // Older single-terminal comparisons still carry their exact aggregate.
    const union = new Map(), waiting = new Set(), blockedById = new Map();
    let overlappingConflict = false;
    for (const {result} of reports) {
      for (const id of result.missing || []) if (!remote.has(id)) waiting.add(id);
      for (const item of result.blocked || []) blockedById.set(item.id, item);
    }
    // Heartbeats also expose blocked receipts when no valid Z can be queued.
    // Latest observation per device; absence is not proof of synchronisation.
    let pendingCount = 0, syncObserved = reports.length > 0;
    try {
      const beats = (await env.DB.prepare(`SELECT payload FROM operational_commands
        WHERE merchant = ? AND domain = 'device' AND action = 'heartbeat'
        ORDER BY updated_ts DESC LIMIT 1000`).bind(merchant).all()).results || [];
      const devices = new Set();
      for (const row of beats) {
        let beat; try { beat = JSON.parse(row.payload); } catch (_) { continue; }
        if (!beat.deviceId || devices.has(beat.deviceId)) continue;
        devices.add(beat.deviceId);
        if (beat.sync) syncObserved = true;
        pendingCount += Math.max(0,Math.min(100000,Number(beat.sync?.pending)||0));
        for (const r of (Array.isArray(beat.sync?.blockedEntries) ? beat.sync.blockedEntries : []).slice(0,200)) {
          if (!r?.id || !Number.isFinite(Number(r.ts))
            || businessDate(Number(r.ts), cutoff, zone) !== day) continue;
          blockedById.set(String(r.id).slice(0,64), {id:String(r.id).slice(0,64),
            amountCents:Math.max(-20000000,Math.min(20000000,Math.round(Number(r.amountCents)||0))),
            method:String(r.method||'').slice(0,16),ts:Number(r.ts)||0,reason:String(r.reason||'unknown').slice(0,96)});
        }
      }
    } catch (_) { /* Older stores have no device telemetry yet. */ }
    for (const [id,r] of blockedById) {
      const stored = remote.get(id);
      if (stored && Number(stored.amount_cents ?? Math.round(Number(stored.amount)*100)) === r.amountCents
        && stored.method === r.method) blockedById.delete(id);
    }
    const blockedCents = [...blockedById.values()].reduce((n,r) => n + (Number(r.amountCents) || 0), 0);
    for (const {result} of comparison) for (const item of result.manifest || []) {
      const old = union.get(item.id);
      if (old && (old.amountCents !== item.amountCents || old.method !== item.method)) overlappingConflict = true;
      union.set(item.id,item);
    }
    const exactUnion = comparison.length && comparison.every(x => Array.isArray(x.result.manifest)) && !overlappingConflict;
    const unqueuedCount = comparison.reduce((n,x) => n + (Number(x.result.unqueuedCount) || 0), 0);
    const unqueuedCents = comparison.reduce((n,x) => n + (Number(x.result.unqueuedCents) || 0), 0);
    const reportedCents = !comparison.length ? null : exactUnion
      ? [...union.values()].reduce((n,r) => n + r.amountCents,0) + unqueuedCents
      : comparison.length === 1 ? Number(comparison[0].row.reported_cents) : null;
    const missingCount = exactUnion ? [...union.keys()].filter(id => !remote.has(id)).length + unqueuedCount
      : comparison.length === 1 ? (comparison[0].result.missing || []).filter(id => !remote.has(id)).length + unqueuedCount : null;
    // An open/partial report describes this till's RECEIPTS, not the entire
    // day's ledger. The ledger can grow hours after an empty snapshot and can
    // contain another till's sales. Compare the same scope, as POST already does.
    const wholeDayComparison = closed.length > 0 && closed.length === reports.length;
    const comparisonCents = exactUnion && !wholeDayComparison
      ? [...union.keys()].reduce((n,id) => {
          const row = remote.get(id);
          return n + (row ? Math.round(row.amount_cents == null ? Number(row.amount)*100 : row.amount_cents) : 0);
        },0) : recordedCents;
    const mismatchedCount = exactUnion ? [...union.values()].filter(item => {
      const row = remote.get(item.id);
      return row && (Math.round(row.amount_cents == null ? Number(row.amount)*100 : row.amount_cents) !== item.amountCents
        || row.method !== item.method);
    }).length : comparison.reduce((n,x) => n + (Number(x.row.mismatch_count) || 0),0);
    // A legacy provisional without a manifest cannot make a trustworthy day
    // total comparison. Its explicit rejected/missing receipts still matter.
    const openProblem = !closed.length && reportedCents != null &&
      ((exactUnion && reportedCents !== comparisonCents) || mismatchedCount > 0
        || Number(missingCount) > 0 || unqueuedCount > 0 || blockedById.size > 0);
    const source = cutoffConflict ? 'ambiguous-z'
      : closed.length && reportedCents != null ? 'closed-z'
      : openProblem ? 'open-z'
      : blockedById.size ? 'sync-gap'
      : day === businessDate(Date.now(), configuredCutoff, zone) ? 'live-ledger' : 'ledger-only';
    const daySummary = { day, source, syncObserved, closedTerminals: closed.length, totalTerminals: reports.length, comparisonAvailable: reports.length > 0,
      referenceCents: closed.length && reportedCents != null && !cutoffConflict ? reportedCents : recordedCents, reportedCents, recordedCents,
      recordedCount, comparisonCents, mismatchedCount, terminalIds: comparison.map(x => x.row.terminal_id), gapCents: cutoffConflict ? null : reportedCents == null ? (blockedById.size ? blockedCents : null) : reportedCents - comparisonCents,
      missingCount: cutoffConflict ? null : missingCount == null && blockedById.size ? blockedById.size : missingCount,
      unqueuedCount, unqueuedCents, cutoff,
      waitingCount: day === businessDate(Date.now(), configuredCutoff, zone) ? Math.max(waiting.size,pendingCount) : waiting.size, blocked: [...blockedById.values()],
      ambiguous: (closed.length > 1 && reportedCents == null) || cutoffConflict,
      ambiguousReason: cutoffConflict ? 'cutoff-conflict' : '',
      reviewed: await dayReviewed(env.DB, merchant, day, [...blockedById.values()]) };
    return json({ ok: true, merchant, rows, conflicts, daySummary });
  } catch (_) { return json({ error: 'db-read-failed' }, 503); }
}
