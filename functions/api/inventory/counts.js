// /api/inventory/counts — Inventaire physique universel, aveugle et traçable.
//
// Gère la soumission des inventaires aveugles depuis la caisse (Boutique, Maison, Restaurant/Ledger),
// le gel des métadonnées humaines (nom produit, couleur, taille, SKU, code-barres),
// le calcul de l'écart au moment du gel, la revue par le propriétaire et l'application append-only.
//
//   · GET  /api/inventory/counts                → Liste des inventaires du magasin
//   · GET  /api/inventory/counts?id=cnt_...     → Détail d'un inventaire gelé + événements
//   · GET  /api/inventory/counts?rollup=1       → Écarts récurrents (top articles / employés)
//   · POST /api/inventory/counts (action=submit)→ Soumission / re-soumission d'un inventaire aveugle
//   · POST /api/inventory/counts (action=review/approve/reject/request-correction) → Décision propriétaire

import { json, entitledMerchant } from '../../auth/_lib.js';
import { loadParts, packCatalog, runCatalogWrite } from '../_catalog-parts.js';
import { tenantFor } from '../_private.js';
import { resolveInventoryUnitScope, scopeSql } from './_unit-scope.js';
import { lossReason } from '../_cost-variance.js';
import { sessionGuard } from '../_permissions.js';
import { poke } from '../_live.js';
import { stockAuthor } from '../_stock-author.js';
import { countMoveId, writeStockLines } from '../_stock-lines.js';

const str = (v, n) => String(v == null ? '' : v).trim().slice(0, n);
const num = (v) => Number.isFinite(Number(v)) ? Number(v) : 0;

async function ensureSchema(env) {
  if (!env || !env.DB) return;

}

function canonicalCountValue(value) {
  if (Array.isArray(value)) return value.map(canonicalCountValue);
  if (!value || typeof value !== 'object') return value;
  return Object.keys(value).sort().reduce((out, key) => {
    out[key] = canonicalCountValue(value[key]);
    return out;
  }, {});
}

async function countIntentFingerprint(input) {
  const canonical = JSON.stringify(canonicalCountValue(input));
  const bytes = new TextEncoder().encode(canonical);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest)).map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

function countResponse(row, extra = {}) {
  return Object.assign({
    id: row.id,
    status: row.status,
    engine: row.engine,
    totalLines: row.total_lines,
    totalCounted: row.total_counted,
    totalSystem: row.total_system,
    totalDiff: row.total_diff,
    totalVarianceCostMAD: row.total_variance_cost_mad,
    absVarianceCostMAD: row.abs_variance_cost_mad,
    submittedAt: row.submitted_at,
  }, extra);
}

// Le curseur devient visible dans le même lot atomique que le mouvement.
function cursorStatements(env, merchant, now) {
  return [
    env.DB.prepare('INSERT OR IGNORE INTO inventory_sync_sequences (merchant, last_ts) VALUES (?, 0)').bind(merchant),
    env.DB.prepare(`UPDATE inventory_sync_sequences
      SET last_ts = CASE WHEN last_ts >= ? THEN last_ts + 1 ELSE ? END
      WHERE merchant = ?`).bind(now, now, merchant),
  ];
}

/* Calcul du système actuel pour le moteur ledger par (item_id, variant_id, location_id) */
async function fetchLedgerBalances(env, merchant, scope, storeId) {
  if (!env || !env.DB) return new Map();
  try {
    const unit = scope && scope.scoped ? scope.byUnit.get(storeId) : null;
    const locationFilter = scopeSql('location_id', scope && scope.scoped && unit
      ? scope.storageLocations(unit.locationId)
      : []);
    const res = await env.DB.prepare(
      `SELECT item_id, COALESCE(variant_id, '') AS variant_id, COALESCE(location_id, 'principal') AS location_id,
              SUM(qty_milli) AS qty_milli
         FROM inventory_movements
        WHERE merchant = ?${locationFilter.clause}
        GROUP BY item_id, variant_id, location_id`
    ).bind(merchant, ...locationFilter.values).all();
    const map = new Map();
    ((res && res.results) || []).forEach(r => {
      const locationId = scope ? scope.projectLocation(r.location_id) : r.location_id;
      const key = `${r.item_id}|${r.variant_id}|${locationId}`;
      map.set(key, (map.get(key) || 0) + Number(r.qty_milli || 0) / 1000);
    });
    return map;
  } catch (_) {
    /* Fermé sur l'erreur : une carte vide passait pour « système à 0 », et le
     * comptage enregistrait chaque article compté comme un écart entier. */
    return null;
  }
}

export async function onRequestGet({ request, env }) {
  const url = new URL(request.url);
  if (!env || !env.DB) return json({ counts: [] });
  const merchant = await tenantFor(request, env, url.searchParams.get('merchant'));
  if (!merchant) return json({ error: 'unauthorized' }, 401);
  const scope = await resolveInventoryUnitScope(request, env, merchant, {
    terminalId: url.searchParams.get('terminalId'),
  });
  if (scope.scoped && !scope.allowed) return json({ error: 'unit-forbidden' }, 403);
  const requestedStore = str(url.searchParams.get('storeId') || url.searchParams.get('store_id'), 80);
  if (requestedStore && !scope.permitsUnit(requestedStore)) {
    return json({ error: 'unit-forbidden' }, 403);
  }
  const storeFilter = scopeSql('store_id', scope.scoped
    ? (requestedStore ? [requestedStore] : [...scope.unitIds])
    : []);

  try { await ensureSchema(env); } catch (_) {}

  const countId = str(url.searchParams.get('id'), 80);
  if (countId) {
    try {
      const row = await env.DB.prepare(
        `SELECT * FROM inventory_counts WHERE merchant = ?${storeFilter.clause} AND id = ?`
      ).bind(merchant, ...storeFilter.values, countId).first();
      if (!row) return json({ error: 'not_found' }, 404);
      let lines = []; try { lines = JSON.parse(row.lines_json || '[]'); } catch (_) {}
      let meta = {}; try { meta = JSON.parse(row.meta_json || '{}'); } catch (_) {}

      let events = [];
      try {
        const evRes = await env.DB.prepare(
          `SELECT id, count_id, merchant, event, actor_id, actor_name, via, note, ts
             FROM inventory_count_events
            WHERE merchant = ? AND count_id = ?
            ORDER BY ts ASC`
        ).bind(merchant, countId).all();
        events = (evRes && evRes.results) || [];
      } catch (_) {}

      return json({
        count: {
          id: row.id,
          merchant: row.merchant,
          engine: row.engine,
          status: row.status,
          storeId: row.store_id,
          storeName: row.store_name,
          employeeId: row.employee_id,
          employeeName: row.employee_name,
          employeeRole: row.employee_role,
          submittedAt: row.submitted_at,
          reviewedAt: row.reviewed_at,
          reviewerId: row.reviewer_id,
          reviewerName: row.reviewer_name,
          reviewDecision: row.review_decision,
          reviewNote: row.review_note,
          appliedAt: row.applied_at,
          totalLines: row.total_lines,
          totalCounted: row.total_counted,
          totalSystem: row.total_system,
          totalDiff: row.total_diff,
          totalVarianceCostMAD: row.total_variance_cost_mad,
          absVarianceCostMAD: row.abs_variance_cost_mad,
          lines,
          meta,
          events
        }
      });
    } catch (e) {
      return json({ error: 'db', message: e.message }, 503);
    }
  }

  // Roll-up d'écarts récurrents
  if (url.searchParams.get('rollup') === '1') {
    try {
      const since = Math.max(0, num(url.searchParams.get('since')));
      const until = num(url.searchParams.get('until')) || (Date.now() + 864e5);
      const res = await env.DB.prepare(
        `SELECT * FROM inventory_counts
          WHERE merchant = ?${storeFilter.clause} AND submitted_at >= ? AND submitted_at <= ?
          ORDER BY submitted_at DESC`
      ).bind(merchant, ...storeFilter.values, since, until).all();
      const rows = (res && res.results) || [];
      
      const variantRollup = new Map();
      const employeeRollup = new Map();
      const storeRollup = new Map();

      rows.forEach(r => {
        let lines = [];
        try { lines = JSON.parse(r.lines_json || '[]'); } catch (_) {}
        lines.forEach(l => {
          const vKey = l.variantId || l.itemId;
          const vLabel = l.productName ? `${l.productName}${l.color ? ' · ' + l.color : ''}${l.size ? ' · ' + l.size : ''}` : (l.name || vKey);
          const curV = variantRollup.get(vKey) || { key: vKey, label: vLabel, sku: l.sku || '', countTimes: 0, absDiffSum: 0, absCostSum: 0, netDiffSum: 0 };
          curV.countTimes++;
          curV.absDiffSum += Math.abs(num(l.diff));
          curV.absCostSum += Math.abs(num(l.varianceCost));
          curV.netDiffSum += num(l.diff);
          variantRollup.set(vKey, curV);
        });

        const empKey = r.employee_id || r.employee_name || 'Inconnu';
        const curE = employeeRollup.get(empKey) || { id: empKey, name: r.employee_name, countTimes: 0, absCostSum: 0 };
        curE.countTimes++;
        curE.absCostSum += num(r.abs_variance_cost_mad);
        employeeRollup.set(empKey, curE);

        const stKey = r.store_id || r.store_name || 'Principal';
        const curS = storeRollup.get(stKey) || { id: stKey, name: r.store_name, countTimes: 0, absCostSum: 0, totalDiffSum: 0 };
        curS.countTimes++;
        curS.absCostSum += num(r.abs_variance_cost_mad);
        curS.totalDiffSum += num(r.total_diff);
        storeRollup.set(stKey, curS);
      });

      const topVariants = Array.from(variantRollup.values()).sort((a, b) => b.absCostSum - a.absCostSum).slice(0, 20);
      const topEmployees = Array.from(employeeRollup.values()).sort((a, b) => b.absCostSum - a.absCostSum).slice(0, 10);
      const stores = Array.from(storeRollup.values());

      return json({
        merchant,
        since,
        until,
        totalCounts: rows.length,
        topVariants,
        topEmployees,
        stores
      });
    } catch (e) {
      return json({ error: 'db', message: e.message }, 503);
    }
  }

  // Liste des inventaires
  try {
    const statusFilter = str(url.searchParams.get('status'), 32);
    const employeeFilter = str(url.searchParams.get('employee'), 80);
    const since = Math.max(0, num(url.searchParams.get('since')));
    const until = num(url.searchParams.get('until')) || (Date.now() + 864e5);

    let query = `SELECT id, merchant, engine, status, store_id, store_name,
                        employee_id, employee_name, employee_role, submitted_at,
                        reviewed_at, reviewer_id, reviewer_name, review_decision, review_note,
                        applied_at, total_lines, total_counted, total_system, total_diff,
                        total_variance_cost_mad, abs_variance_cost_mad, created_ts, updated_ts,
                        (SELECT SUM(MAX(0, -json_extract(l.value, '$.diff'))) FROM json_each(CASE WHEN status = 'submitted' THEN lines_json ELSE '[]' END) l) AS missing,
                        (SELECT SUM(MAX(0, json_extract(l.value, '$.diff'))) FROM json_each(CASE WHEN status = 'submitted' THEN lines_json ELSE '[]' END) l) AS extra
                   FROM inventory_counts
                  WHERE merchant = ?${storeFilter.clause} AND submitted_at >= ? AND submitted_at <= ?`;
    const args = [merchant, ...storeFilter.values, since, until];
    if (statusFilter) {
      query += ` AND status = ?`;
      args.push(statusFilter);
    }
    if (employeeFilter) {
      query += ` AND (employee_id = ? OR employee_name = ?)`;
      args.push(employeeFilter, employeeFilter);
    }
    query += ` ORDER BY submitted_at DESC LIMIT 100`;

    const res = await env.DB.prepare(query).bind(...args).all();
    const counts = ((res && res.results) || []).map(row => ({
      id: row.id,
      merchant: row.merchant,
      engine: row.engine,
      status: row.status,
      storeId: row.store_id,
      storeName: row.store_name,
      employeeId: row.employee_id,
      employeeName: row.employee_name,
      employeeRole: row.employee_role,
      submittedAt: row.submitted_at,
      reviewedAt: row.reviewed_at,
      reviewerId: row.reviewer_id,
      reviewerName: row.reviewer_name,
      reviewDecision: row.review_decision,
      reviewNote: row.review_note,
      appliedAt: row.applied_at,
      totalLines: row.total_lines,
      totalCounted: row.total_counted,
      totalSystem: row.total_system,
      totalDiff: row.total_diff,
      totalVarianceCostMAD: row.total_variance_cost_mad,
      absVarianceCostMAD: row.abs_variance_cost_mad,
      /* À valider : une pièce manquante et une en trop font un écart net de 0, et le
         message du propriétaire disait que tout allait bien. Les deux se disent. */
      ...(row.status === 'submitted' ? { missing: Math.round(num(row.missing) * 1000) / 1000, extra: Math.round(num(row.extra) * 1000) / 1000 } : {}),
      createdTs: row.created_ts,
      updatedTs: row.updated_ts
    }));

    return json({ merchant, counts });
  } catch (e) {
    return json({ error: 'db', message: e.message }, 503);
  }
}

export async function onRequestPost({ request, env }) {
  if (!env || !env.DB) return json({ error: 'db_unavailable' }, 503);
  let body = null;
  try { body = await request.json(); } catch (_) { return json({ error: 'bad_json' }, 400); }

  const url = new URL(request.url);
  const merchantParam = body.merchant || url.searchParams.get('merchant');
  const merchant = await tenantFor(request, env, merchantParam, { strict: true });
  if (!merchant) return json({ error: 'unauthorized' }, 401);
  const scope = await resolveInventoryUnitScope(request, env, merchant, {
    terminalId: body && body.terminalId,
  });
  if (scope.scoped && !scope.allowed) return json({ error: 'unit-forbidden' }, 403);
  { const denied = await sessionGuard(request, env, merchant, 'stock.count'); if (denied) return denied; } // droits par personne (_permissions.js), sur CE merchant

  try { await ensureSchema(env); } catch (_) {}

  const action = str(body.action, 32) || 'submit';
  if (scope.scoped && action === 'submit') {
    const requestedStore = str(body.storeId || body.store_id, 80);
    if (requestedStore && !scope.permitsUnit(requestedStore)) {
      return json({ error: 'unit-forbidden' }, 403);
    }
    const effectiveStore = scope.effectiveUnit(requestedStore);
    if (!effectiveStore) return json({ error: 'unit-required' }, 422);
    const unit = scope.byUnit.get(effectiveStore);
    body.storeId = effectiveStore;
    for (const line of (Array.isArray(body.lines) ? body.lines : [])) {
      const explicit = str(line && (line.locationId || line.location_id), 80);
      if (explicit && !scope.permitsLocation(explicit)) {
        return json({ error: 'location-forbidden' }, 403);
      }
      const effectiveLocation = explicit ? scope.effectiveLocation(explicit) : (unit && unit.locationId);
      if (!unit || effectiveLocation !== unit.locationId) {
        return json({ error: 'unit-location-mismatch' }, 422);
      }
      line.locationId = effectiveLocation;
    }
  }

  // ── ACTIONS PROPRIÉTAIRE : REVIEW / APPROVE / REJECT / REQUEST-CORRECTION ───
  if (action === 'review' || action === 'approve' || action === 'reject' || action === 'request-correction') {
    // Vérification de droit strict propriétaire/opérateur (pas de caisse ni employé simple)
    const entitled = await entitledMerchant(request, env, merchant);
    if (entitled !== merchant) {
      return json({ error: 'forbidden' }, 403);
    }

    const countId = str(body.id || body.countId, 80);
    if (!countId) return json({ error: 'missing_count_id' }, 400);

    const row = await env.DB.prepare(
      `SELECT * FROM inventory_counts WHERE merchant = ? AND id = ?`
    ).bind(merchant, countId).first();
    if (!row) return json({ error: 'not_found' }, 404);
    if (scope.scoped && !scope.permitsUnit(row.store_id)) {
      return json({ error: 'unit-forbidden' }, 403);
    }

    if (row.status === 'applied') {
      return json({ success: true, count: { id: countId, status: 'applied', alreadyApplied: true } });
    }

    const reviewerId = str(body.reviewerId || body.actorId, 80);
    /* Le nom que le serveur connaît (le code tapé au tableau de bord) passe devant
     * celui que la page déclare. « Propriétaire » seul n'apprend rien de plus. */
    const known = await stockAuthor(request, env, merchant, body);
    const reviewerName = known && known !== 'Propriétaire' ? known : str(body.reviewerName || body.actor || 'Propriétaire', 100);
    const reviewNote = str(body.reviewNote || body.note, 500);
    const nowMs = Date.now();

    // ── 1. Demande de correction (action: request-correction) ────────────────
    if (action === 'request-correction') {
      if (!reviewNote) {
        return json({ error: 'note_required', message: 'Une note explicative est requise pour demander une correction.' }, 400);
      }

      const stmts = [
        env.DB.prepare(
          `UPDATE inventory_counts
              SET status = 'correction_requested', review_decision = 'correction_requested', review_note = ?,
                  reviewed_at = ?, reviewer_id = ?, reviewer_name = ?, updated_ts = ?
            WHERE merchant = ? AND id = ?`
        ).bind(reviewNote, nowMs, reviewerId, reviewerName, nowMs, merchant, countId),
        env.DB.prepare(
          `INSERT INTO inventory_count_events (count_id, merchant, event, actor_id, actor_name, via, note, ts)
           VALUES (?, ?, 'correction_requested', ?, ?, 'dashboard', ?, ?)`
        ).bind(countId, merchant, reviewerId, reviewerName, reviewNote, nowMs)
      ];

      await env.DB.batch(stmts);

      return json({
        success: true,
        count: { id: countId, status: 'correction_requested', decision: 'correction_requested' }
      });
    }

    // ── 2. Rejet pur et simple ───────────────────────────────────────────────
    if (action === 'reject' || body.decision === 'rejected') {
      const stmts = [
        env.DB.prepare(
          `UPDATE inventory_counts
              SET status = 'rejected', review_decision = 'rejected', review_note = ?,
                  reviewed_at = ?, reviewer_id = ?, reviewer_name = ?, updated_ts = ?
            WHERE merchant = ? AND id = ?`
        ).bind(reviewNote, nowMs, reviewerId, reviewerName, nowMs, merchant, countId),
        env.DB.prepare(
          `INSERT INTO inventory_count_events (count_id, merchant, event, actor_id, actor_name, via, note, ts)
           VALUES (?, ?, 'rejected', ?, ?, 'dashboard', ?, ?)`
        ).bind(countId, merchant, reviewerId, reviewerName, reviewNote, nowMs)
      ];

      await env.DB.batch(stmts);

      return json({
        success: true,
        count: { id: countId, status: 'rejected', decision: 'rejected' }
      });
    }

    // ── 3. Approbation & Application en lot atomique (ONE env.DB.batch) ──────
    let lines = [];
    try { lines = JSON.parse(row.lines_json || '[]'); } catch (_) {}

    const batchStmts = [];

    if (row.engine === 'ledger') {
      for (const line of lines) {
        const diff = num(line.diff);
        if (!diff) continue;
        // Un curseur par ligne : une page de 500 ne doit pas sauter la suite du comptage.
        batchStmts.push(...cursorStatements(env, merchant, nowMs));
        const itemId = str(line.itemId, 80);
        const variantId = str(line.variantId, 80);
        const locationId = str(line.locationId, 80) || 'principal';
        // Identifiant déterministe garantissant l'idempotence
        const movId = `cnt-${countId}-${itemId}-${variantId}-${locationId}`;
        const qtyMilli = Math.round(diff * 1000);
        const unitCostCents = line.unitCost != null ? Math.round(num(line.unitCost) * 100) : null;
        const lineNote = str(line.explanation || line.note || `Ajustement inventaire ${countId}`, 500);

        batchStmts.push(
          env.DB.prepare(
            `INSERT OR IGNORE INTO inventory_movements (
              id, merchant, item_id, variant_id, location_id, qty_milli, reason,
              unit_cost_cents, currency, ref_type, ref_id, note, actor,
              occurred_ts, srv_ts, reversal_of, meta, created_ts
            ) VALUES (?, ?, ?, ?, ?, ?, 'count', ?, 'MAD', 'count', ?, ?, ?, ?, (SELECT last_ts FROM inventory_sync_sequences WHERE merchant = ?), '', ?, ?)`
          ).bind(
            movId, merchant, itemId, variantId, locationId, qtyMilli,
            unitCostCents, countId, lineNote, reviewerName,
            nowMs, merchant, JSON.stringify({ countId, unitId: row.store_id || '', lineKey: line.key || itemId,
              ...(lossReason(line.reason) ? { lossReason: lossReason(line.reason) } : {}) }), nowMs
          )
        );
      }
    } else if (row.engine === 'boutique' || row.engine === 'maison') {
      /* Pour Boutique / Maison : table `catalogs`.
       *
       * Trois défauts tenaient ensemble ici. La lecture et l'écriture étaient
       * deux allers-retours séparés et l'UPDATE n'avait aucun WHERE sur `rev` :
       * deux approbations simultanées écrasaient l'une l'autre, la perdante
       * voyant ses mouvements disparaître alors que son inventaire restait
       * marqué « appliqué ». Et le try/catch muet faisait exactement la même
       * chose quand la lecture échouait : stock inchangé, inventaire classé.
       *
       * L'écriture sort donc du lot, se fait en compare-and-swap sur `rev`, et
       * un échec REFUSE l'approbation au lieu de la déclarer faite. Les
       * mouvements portent un identifiant déterministe : on saute ceux déjà
       * présents, une reprise après erreur ne double donc jamais le stock. */
      let catRow = null;
      try {
        catRow = await loadParts(env.DB, merchant, await env.DB.prepare(
          `SELECT data, rev FROM catalogs WHERE merchant = ?`
        ).bind(merchant).first());
      } catch (_) {
        return json({ error: 'catalog-unreadable' }, 503);
      }
      if (catRow && catRow.data) {
        let catalog;
        try { catalog = JSON.parse(catRow.data); }
        catch (_) { return json({ error: 'catalog-unreadable' }, 503); }
        if (!Array.isArray(catalog.moves)) catalog.moves = [];
        const seen = new Set(catalog.moves.map(m => m && m.id).filter(Boolean));
        const baseAt = new Map((catalog.variants || []).filter(Boolean).map(v => [v.id, num(v.baseAt || v.stockAt)]));
        const counted = new Map();
        for (const line of lines) {
          const diff = num(line.diff);
          if (!diff || !line.variantId) continue;
          counted.set(line.variantId, line);
          const long = `cnt-${countId}-${line.variantId}`, movId = await countMoveId(countId, line.variantId);
          if (seen.has(movId) || seen.has(long) || seen.has(long.slice(0, 64))) continue;
          seen.add(movId);
          catalog.moves.push({
            id: movId,
            vid: line.variantId,
            d: Math.round(diff),
            /* Jamais plus vieux que le socle : un appareil à l'heure avancée
             * faisait ignorer l'écart qu'on venait de valider. */
            at: Math.max(nowMs, (baseAt.get(line.variantId) || 0) + 1),
            why: 'inventaire',
            actor: reviewerName,
            ref: countId
          });
        }
        const prevRev = num(catRow.rev) || 0;
        let applied = null;
        try {
          const packed = packCatalog(catalog);
          applied = await runCatalogWrite(env.DB, merchant, packed, env.DB.prepare(
            `UPDATE catalogs SET data = ?, rev = ?, updated_ts = ? WHERE merchant = ? AND rev = ?`
          ).bind(packed.head, prevRev + 1, nowMs, merchant, prevRev), catRow.split);
        } catch (_) { applied = null; }
        if (!applied || !applied.meta || !applied.meta.changes) {
          return json({ error: 'catalog-conflict' }, 409);
        }
        /* Le stock a bougé : sa ligne datée, qui a compté, qui a validé, pourquoi. */
        await writeStockLines(env, merchant, catalog, catalog.moves.filter(m => m && m.ref === countId && /^cnt-/.test(m.id)), {
          module: row.engine,
          say: (m) => {
            const line = counted.get(m.vid) || {};
            return { ref: countId, note: line.explanation || line.note || '', actor: reviewerName, by: row.employee_name, lossReason: lossReason(line.reason) };
          },
        });
      }
    }

    // Mise à jour du statut inventaire
    batchStmts.push(
      env.DB.prepare(
        `UPDATE inventory_counts
            SET status = 'applied', review_decision = 'approved', review_note = ?,
                reviewed_at = ?, reviewer_id = ?, reviewer_name = ?, applied_at = ?, updated_ts = ?
          WHERE merchant = ? AND id = ?`
      ).bind(reviewNote, nowMs, reviewerId, reviewerName, nowMs, nowMs, merchant, countId)
    );

    // Événement d'approbation
    batchStmts.push(
      env.DB.prepare(
        `INSERT INTO inventory_count_events (count_id, merchant, event, actor_id, actor_name, via, note, ts)
         VALUES (?, ?, 'approved', ?, ?, 'dashboard', ?, ?)`
      ).bind(countId, merchant, reviewerId, reviewerName, reviewNote, nowMs)
    );

    await env.DB.batch(batchStmts);
    await poke(env, merchant, 'movements'); await poke(env, merchant, 'catalog');   // un inventaire appliqué change le stock partout

    return json({
      success: true,
      count: {
        id: countId,
        status: 'applied',
        decision: 'approved',
        appliedAt: nowMs
      }
    });
  }

  // ── ACTION: SUBMIT / RESUBMIT (CAISSE / OPÉRATEUR) ──────────────────────────
  /* `inventory_counts.id` est une clé primaire GLOBALE, pas (merchant, id) : un
   * identifiant deviné suffisait à écraser le comptage d'un autre commerçant,
   * l'upsert ne portant aucun prédicat `merchant`. La garde est désormais dans
   * la clause ON CONFLICT ci-dessous ; ce repli cesse en plus d'être devinable —
   * il tenait dans un horodatage suivi de quatre caractères de Math.random(),
   * soit environ un million de possibilités, et Math.random n'est pas
   * cryptographique. NB : le client fournit normalement son propre id, celui
   * d'assets/ reste à revoir. */
  const countId = str(body.id, 80) || ('cnt_' + crypto.randomUUID());
  const supersedesId = str(body.supersedes, 80);
  const engine = str(body.engine, 32) || 'ledger';
  const storeId = str(body.storeId, 80);
  const storeName = str(body.storeName, 100);
  const employeeId = str(body.employeeId || body.actorId, 80);
  const employeeName = str(body.employeeName || body.actor || 'Employé', 100);
  const employeeRole = str(body.employeeRole || 'Caissier', 50);
  const rawLines = Array.isArray(body.lines) ? body.lines : [];
  const nowMs = Date.now();
  const intentFingerprint = await countIntentFingerprint({
    engine, storeId, storeName, employeeId, employeeRole,
    lines: rawLines.map((line) => ({
      key: line && line.key, itemId: line && (line.itemId || line.id),
      variantId: line && line.variantId, locationId: line && line.locationId,
      productName: line && (line.productName || line.name), color: line && line.color,
      size: line && line.size, sku: line && (line.sku || line.barcode),
      barcode: line && line.barcode, unit: line && line.unit,
      unitCost: line && (line.unitCost != null ? line.unitCost : line.cost),
      countedQty: line && (line.countedQty != null ? line.countedQty : line.counted),
      explanation: line && line.explanation, note: line && line.note,
      /* Absent des anciens comptages : undefined disparaît du JSON, leur
         empreinte reste donc identique. */
      reason: line && line.reason ? lossReason(line.reason) || undefined : undefined,
    })),
  });
  if (!supersedesId && countId) {
    const existing = await env.DB.prepare(
      'SELECT id, engine, status, total_lines, total_counted, total_system, total_diff, total_variance_cost_mad, abs_variance_cost_mad, submitted_at, meta_json FROM inventory_counts WHERE merchant = ? AND id = ?'
    ).bind(merchant, countId).first();
    if (existing && existing.status === 'submitted') {
      let existingMeta = {};
      try { existingMeta = JSON.parse(existing.meta_json || '{}'); } catch (_) {}
      if (existingMeta.intentFingerprint !== intentFingerprint) {
        return json({ error: 'count_retry_conflict', message: 'Cette intention de comptage a déjà été transmise avec des données différentes.' }, 409);
      }
      return json({ success: true, replayed: true, count: countResponse(existing) });
    }
  }

  let ledgerBalances = new Map();
  if (engine === 'ledger') {
    const read = await fetchLedgerBalances(env, merchant, scope, storeId);
    if (!read) {
      return json({ error: 'ledger-unavailable', message: 'Le registre de stock est momentanément illisible. Réessayez dans un instant : rien n’a été enregistré.' }, 503);
    }
    ledgerBalances = read;
  }

  let boutiqueStockMap = new Map();
  if (engine === 'boutique' || engine === 'maison') {
    try {
      const catRow = await loadParts(env.DB, merchant, await env.DB.prepare('SELECT data FROM catalogs WHERE merchant = ?').bind(merchant).first());
      if (catRow && catRow.data) {
        const cat = JSON.parse(catRow.data);
        /* Le stock d'une déclinaison se dérive comme dans le catalogue
         * (boutique-catalog-parts.js, materialize) : socle + mouvements
         * postérieurs au socle. Le champ `stock` n'est qu'un cache écrit par le
         * dernier appareil : une approbation n'ajoute qu'un mouvement, et un
         * deuxième comptage lu sur ce cache retranchait le même écart deux fois. */
        const derived = new Map();
        (cat.variants || []).forEach(v => {
          if (!v || !v.id) return;
          const base = v.base != null ? (num(v.base) || 0) : Math.max(0, num(v.stock) || 0);
          derived.set(v.id, { n: base, at: num(v.baseAt || v.stockAt) || 0 });
        });
        (Array.isArray(cat.moves) ? cat.moves : []).forEach(m => {
          const slot = m && derived.get(m.vid);
          if (!slot || (num(m.at) || 0) <= slot.at) return;
          slot.n += num(m.d) || 0;
        });
        /* Sous zéro compris : coupé à 0, un comptage de 5 sur un compte à −1
         * ajoutait 5 et laissait 4 en rayon (25 déc. 2026). */
        derived.forEach((slot, id) => boutiqueStockMap.set(id, Math.round(slot.n)));
      }
    } catch (_) {}
  }

  let totalLines = 0;
  let totalCounted = 0;
  let totalSystem = 0;
  let totalDiff = 0;
  let totalVarianceCostMAD = 0;
  let absVarianceCostMAD = 0;

  const processedLines = rawLines.map(l => {
    totalLines++;
    const itemId = str(l.itemId || l.id, 80);
    const variantId = str(l.variantId, 80);
    const locationId = str(l.locationId, 80) || 'principal';
    const key = l.key || `${itemId}|${variantId}|${locationId}`;
    
    // Calcul de la quantité système
    let systemQty = num(l.systemQty);
    if (engine === 'ledger' && ledgerBalances.has(key)) {
      systemQty = ledgerBalances.get(key);
    } else if ((engine === 'boutique' || engine === 'maison') && l.systemQty == null && variantId && boutiqueStockMap.has(variantId)) {
      systemQty = boutiqueStockMap.get(variantId);
    }
    
    const countedQty = num(l.countedQty != null ? l.countedQty : l.counted);
    const diff = Math.round((countedQty - systemQty) * 1000) / 1000;
    const unitCost = num(l.unitCost != null ? l.unitCost : l.cost);
    const varianceCost = Math.round((diff * unitCost) * 100) / 100;

    totalCounted += countedQty;
    totalSystem += systemQty;
    totalDiff += diff;
    totalVarianceCostMAD += varianceCost;
    absVarianceCostMAD += Math.abs(varianceCost);

    return {
      key,
      itemId,
      variantId,
      locationId,
      // Métadonnées humaines gelées (nom produit, couleur, taille, SKU, code-barres)
      productName: str(l.productName || l.name, 100),
      color: str(l.color || l.colorLabel, 50),
      size: str(l.size, 50),
      sku: str(l.sku || l.barcode, 60),
      barcode: str(l.barcode, 60),
      unit: str(l.unit, 30) || 'unité',
      unitCost,
      systemQty,
      countedQty,
      diff,
      varianceCost,
      explanation: str(l.explanation, 200),
      note: str(l.note, 500),
      /* Le motif de l'écart, ligne par ligne (casse, vol, erreur…). Un code
         inconnu reste vide : jamais deviné. */
      reason: lossReason(l.reason)
    };
  });

  const linesJson = JSON.stringify(processedLines);
  const metaObj = body.meta && typeof body.meta === 'object' ? body.meta : {};
  metaObj.intentFingerprint = intentFingerprint;
  if (supersedesId) metaObj.supersedes = supersedesId;
  const metaJson = JSON.stringify(metaObj);

  const submitBatch = [];

  // Si resoumission avec supersedes : marquer l'ancien document 'superseded'
  if (supersedesId) {
    submitBatch.push(
      env.DB.prepare(
        `UPDATE inventory_counts SET status = 'superseded', updated_ts = ? WHERE merchant = ? AND id = ?`
      ).bind(nowMs, merchant, supersedesId)
    );
    submitBatch.push(
      env.DB.prepare(
        `INSERT INTO inventory_count_events (count_id, merchant, event, actor_id, actor_name, via, note, ts)
         VALUES (?, ?, 'superseded', ?, ?, 'till', ?, ?)`
      ).bind(supersedesId, merchant, employeeId, employeeName, `Remplacé par ${countId}`, nowMs)
    );
  }

  submitBatch.push(
    env.DB.prepare(
      `INSERT INTO inventory_counts (
        id, merchant, engine, status, store_id, store_name,
        employee_id, employee_name, employee_role, submitted_at,
        total_lines, total_counted, total_system, total_diff,
        total_variance_cost_mad, abs_variance_cost_mad, lines_json, meta_json,
        created_ts, updated_ts
      ) VALUES (?, ?, ?, 'submitted', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT (id) DO UPDATE SET
        status = 'submitted', total_lines = excluded.total_lines,
        total_counted = excluded.total_counted, total_system = excluded.total_system,
        total_diff = excluded.total_diff, total_variance_cost_mad = excluded.total_variance_cost_mad,
        abs_variance_cost_mad = excluded.abs_variance_cost_mad, lines_json = excluded.lines_json,
        meta_json = excluded.meta_json, updated_ts = excluded.updated_ts
      WHERE inventory_counts.merchant = excluded.merchant
        AND inventory_counts.status IN ('superseded', 'rejected')`
    ).bind(
      countId, merchant, engine, storeId, storeName,
      employeeId, employeeName, employeeRole, nowMs,
      totalLines, totalCounted, totalSystem, totalDiff,
      totalVarianceCostMAD, absVarianceCostMAD, linesJson, metaJson,
      nowMs, nowMs
    )
  );

  submitBatch.push(
    env.DB.prepare(
      `INSERT INTO inventory_count_events (count_id, merchant, event, actor_id, actor_name, via, note, ts)
       SELECT ?, ?, ?, ?, ?, 'till', ?, ?
        WHERE NOT EXISTS (
          SELECT 1 FROM inventory_count_events
           WHERE count_id = ? AND merchant = ? AND event = ?
        )`
    ).bind(
      countId, merchant, supersedesId ? 'resubmitted' : 'submitted',
      employeeId, employeeName, str(body.note, 500), nowMs,
      countId, merchant, supersedesId ? 'resubmitted' : 'submitted'
    )
  );

  await env.DB.batch(submitBatch);

  const canonical = await env.DB.prepare(
    'SELECT id, engine, status, total_lines, total_counted, total_system, total_diff, total_variance_cost_mad, abs_variance_cost_mad, submitted_at, meta_json FROM inventory_counts WHERE merchant = ? AND id = ?'
  ).bind(merchant, countId).first();
  let canonicalMeta = {};
  try { canonicalMeta = JSON.parse((canonical && canonical.meta_json) || '{}'); } catch (_) {}
  if (!canonical || canonicalMeta.intentFingerprint !== intentFingerprint) {
    return json({ error: 'count_retry_conflict', message: 'Cette intention de comptage a déjà été transmise avec des données différentes.' }, 409);
  }

  return json({
    success: true,
    count: countResponse(canonical),
  });
}
