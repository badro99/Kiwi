import { owedCents } from '../receivables.js';
import { isOperator, json, slugMerchant } from '../../auth/_lib.js';
import { latestFor } from '../print/_watch.js';

export async function guard({request,env}, write = false) {
  if (!(await isOperator(request,env))) return json({error:'forbidden'},403);
  if (!env.DB) return json({error:'no-db'},503);
  const origin = request.headers.get('Origin');
  if (write && origin && origin !== new URL(request.url).origin) return json({error:'cross-origin'},403);
  return null;
}
export const clean = (s, max = 300) => String(s == null ? '' : s).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g,'').trim().slice(0,max);
export const merchantKey = s => /^[a-z0-9][a-z0-9_-]{0,63}$/.test(String(s || '')) ? String(s) : '';
export async function merchantExists(env, merchant) {
  if (await env.DB.prepare('SELECT merchant FROM merchant_config WHERE merchant=?').bind(merchant).first()) return true;
  // Accounts since migration 0007 carry their reserved slug (indexed); only older
  // accounts, whose slug was never stored, still need their name slugged here.
  let legacy = 'SELECT business,email FROM accounts WHERE business_slug IS NULL';
  try {
    if (await env.DB.prepare('SELECT 1 FROM accounts WHERE business_slug=? LIMIT 1').bind(merchant).first()) return true;
  } catch (_) { legacy = 'SELECT business,email FROM accounts'; }
  const accounts = await env.DB.prepare(legacy).all();
  return (accounts.results || []).some(a => slugMerchant(a.business || a.email) === merchant);
}
function readFailure(name, error) {
  // Do not expose SQL text or bindings, but preserve the distinction the
  // operator needs: schema/deployment versus a retryable read failure.
  const message = String(error && (error.message || error) || '').toLowerCase();
  const schema = /no such table|no such column|unknown column|does not exist|syntax error/.test(message);
  return {
    available: false, rows: [], truncated: false,
    reason: name + '-' + (schema ? 'schema' : 'read') + '-unavailable',
    failure: {
      kind: schema ? 'schema' : 'read',
      code: schema ? 'schema-mismatch' : 'read-failed',
      retryable: !schema,
      action: schema ? 'Vérifier le déploiement et les migrations de cette source.' : 'Réessayer la lecture ; si l’échec persiste, vérifier l’accès et le réseau.',
    },
  };
}
export async function source(env, name, sql, binds = [], limit = 200) {
  try {
    const r = await env.DB.prepare(sql).bind(...binds).all();
    return {available:true, rows:(r.results || []).slice(0,limit), truncated:(r.results || []).length > limit};
  } catch (error) { return readFailure(name, error); }
}

// Apply the receivables endpoint's money rule before the 200-row result cap.
// Page candidates so collected deliveries cannot crowd out older unpaid ones.
async function deliveryReceivables(env, now, where, binds) {
  const open = [];
  for (let offset = 0; offset < 201 * 20; offset += 201) {
    const page = await source(env, 'receivables', `SELECT s.merchant,s.id,s.ref AS ticket_ref,
        s.amount,s.amount_cents,s.method,s.payment_parts,r.gross_ticket_cents,s.ts AS created_ts,
        COALESCE((SELECT SUM(c.amount_cents) FROM delivery_collections c
          WHERE c.merchant=s.merchant AND c.sale_id=s.id),0) AS collected_cents
      FROM sales s LEFT JOIN sale_receipts r ON r.merchant=s.merchant AND r.sale_id=s.id
      WHERE s.void_ts IS NULL AND s.channel='delivery' AND s.ts<?${where.replace('merchant=?','s.merchant=?')}
      ORDER BY s.ts ASC,s.id ASC LIMIT 201 OFFSET ?`, [now-3*86400000,...binds,offset], 201);
    if (!page.available) return page;
    for (const row of page.rows) {
      const total = owedCents(row), remaining = Math.max(0,total-Number(row.collected_cents));
      if (remaining > 0) open.push({merchant:row.merchant,id:row.id,ticket_ref:row.ticket_ref,
        total_cents:total,remaining_cents:remaining,created_ts:row.created_ts});
      if (open.length > 200) return {available:true,rows:open.slice(0,200),truncated:true};
    }
    if (page.rows.length < 201) return {available:true,rows:open,truncated:false};
  }
  return {available:true,rows:open,truncated:true};
}

export async function workspace(env, merchant = '') {
  const now = Date.now(), where = merchant ? ' AND merchant=?' : '', binds = merchant ? [merchant] : [];
  const definitions = {
    quarantine:[`SELECT merchant,json_extract(payload,'$.operation.id') AS id,
      json_extract(payload,'$.operation.kind') AS kind,json_extract(payload,'$.operation.amountCents') AS amount_cents,
      json_extract(payload,'$.operation.method') AS method,json_extract(payload,'$.operation.ts') AS ts,
      json_extract(payload,'$.reason') AS reason,status,last_error,updated_ts
      FROM operational_commands WHERE domain='quarantine' AND status IN ('pending','approving')${where} ORDER BY created_ts ASC LIMIT 201`,binds],
    receivables: () => deliveryReceivables(env, now, where, binds),
    bridges:[`SELECT id,merchant,name,platform,version,last_seen_ts FROM print_bridges WHERE revoked_ts IS NULL${where} ORDER BY last_seen_ts DESC LIMIT 201`, binds],
    print:[`SELECT id,merchant,bridge_id,kind,status,created_ts,done_ts FROM print_jobs WHERE created_ts>=? AND COALESCE(kind,'') NOT IN ('probe','wake')${where} ORDER BY created_ts DESC LIMIT 201`, [now-86400000,...binds]],
    errors:[`SELECT id,merchant,message,file,version,count,first_seen_ts,last_seen_ts FROM client_errors WHERE last_seen_ts>=?${where} ORDER BY last_seen_ts DESC LIMIT 201`,[now-7*86400000,...binds]],
    support:[`SELECT id,merchant,reference,summary,priority,status,assignee,created_ts,updated_ts FROM support_tickets WHERE status NOT IN ('closed','resolved')${where} ORDER BY updated_ts DESC LIMIT 201`,binds],
    integrations:[`SELECT id,merchant,status,attempt_count,domain,action,updated_ts FROM operational_commands WHERE domain!='quarantine' AND status NOT IN ('succeeded','completed','cancelled')${where} ORDER BY updated_ts DESC LIMIT 201`,binds],
    /* One row per till: its latest heartbeat of the last 14 days. Tills append
     * a heartbeat row every few minutes (≈650/day in 2026-09), so the latest
     * 500 rows were one or two devices repeated and quieter tills vanished. */
    caisseSync:[`SELECT o.merchant,o.payload,o.updated_ts FROM operational_commands o JOIN (
        SELECT merchant,json_extract(payload,'$.deviceId') AS device,MAX(updated_ts) AS ts FROM operational_commands
        WHERE domain='device' AND action='heartbeat' AND updated_ts>=?${where} GROUP BY merchant,device
      ) latest ON latest.merchant=o.merchant AND latest.ts=o.updated_ts AND json_extract(o.payload,'$.deviceId') IS latest.device
      WHERE o.domain='device' AND o.action='heartbeat' ORDER BY o.updated_ts DESC LIMIT 501`,[now-14*86400000,...binds],500],
    zChecks:[`SELECT merchant,business_day,terminal_id,reported_count,reported_cents,server_count,server_cents,missing_count,missing_cents,mismatch_count,extra_count,status,
        COALESCE(json_array_length(json_extract(result_json,'$.blocked')),0) AS blocked_count,updated_ts
      FROM z_reconciliations WHERE updated_ts>=?${where} ORDER BY business_day DESC,updated_ts DESC LIMIT 201`,[now-14*86400000,...binds]],
    conflicts:[`SELECT merchant,sale_id AS id,amount_cents,method,first_ts,updated_ts FROM sale_sync_conflicts WHERE updated_ts>=?${where} ORDER BY updated_ts DESC LIMIT 201`,[now-14*86400000,...binds]],
    activity:[`SELECT merchant,COUNT(*) AS sales_7d,COUNT(DISTINCT CAST((ts-18000000)/86400000 AS INTEGER)) AS active_days_7d,MAX(ts) AS last_ts
      FROM sales WHERE ts>=? AND void_ts IS NULL AND COALESCE(amount_cents,amount*100)>0${where} GROUP BY merchant LIMIT 201`,[Math.floor((now-18000000)/86400000)*86400000+18000000-6*86400000,...binds]], // seven business days (05 h cut), today included: never « 8 j sur 7 »
    /* Writes refused because they carried another store's records
     * (functions/api/_tenant-guard.js). Each group means a device still holds
     * a foreign copy and keeps offering it. */
    tenantGuard:[`SELECT merchant,feature,source_merchant,kind,COUNT(*) AS attempts,MIN(ts) AS first_ts,MAX(ts) AS updated_ts
      FROM tenant_guard_events WHERE ts>=?${where} GROUP BY merchant,feature,source_merchant ORDER BY updated_ts DESC LIMIT 201`,[now-14*86400000,...binds]],
    /* Paid sales booked with a discount percentage the owner had removed
     * (functions/api/sale.js, action 'discount-policy'). The money is in the
     * books; the signal is about who applied it and whether a till is stale. */
    discountPolicy:[`SELECT merchant,sale_id AS id,reason,note,amount_cents,method,ref,sale_ts,ts AS updated_ts
      FROM sale_audit WHERE action='discount-policy' AND ts>=?${where} ORDER BY ts DESC LIMIT 201`,[now-14*86400000,...binds]],
    /* Sales whose amount disagreed with their basket, or whose till clock was
     * off (functions/api/_sale-truth.js writes one row per sale, action
     * 'basket-flag' / 'clock-flag' / 'formula-flag'), or sold at a price list (wholesale, a
     * customer's list) without a manager's signed approval
     * (functions/api/_price-list-sale.js, 'price-list-policy'). The money is
     * booked either way; this is the only place such a till becomes visible. */
    saleFlags:[`SELECT merchant,sale_id AS id,action,reason,note,amount_cents,method,ref,sale_ts,ts AS updated_ts
      FROM sale_audit WHERE action IN ('basket-flag','clock-flag','price-list-policy','formula-flag') AND ts>=?${where} ORDER BY ts DESC LIMIT 201`,[now-14*86400000,...binds]],
    /* A table closed from the till or by a server while its orders were never
     * paid. Closing is free on purpose (colleagues cover each other) and the
     * till says what stayed unpaid at that moment; this is the day after view.
     * Seen at Pasta Corner on 15 October: 131 MAD of orders, table closed the
     * next day, no sale. orders.total is whole MAD. What is owed is the
     * orders minus what the visit's sales charged (gross, so a discount is
     * not a debt): a split bill paid for one part only still shows its
     * remainder, a visit paid in full without its orders stamped does not. */
    unpaidTables:[`SELECT * FROM (SELECT t.merchant,t.id,t.table_no,t.closed_by,t.closed_actor_name,t.opened_ts,t.closed_ts AS updated_ts,
        (SELECT COUNT(*) FROM orders o WHERE o.merchant=t.merchant AND o.session_id=t.id AND o.paid_ts IS NULL
          AND o.status NOT IN ('rejected','archived') AND COALESCE(o.cancel_actor_name,'')='' AND o.total>0) AS orders,
        ROUND((SELECT COALESCE(SUM(o.total),0) FROM orders o WHERE o.merchant=t.merchant AND o.session_id=t.id
          AND o.status NOT IN ('rejected','archived') AND COALESCE(o.cancel_actor_name,'')='' AND o.total>0)
        - (SELECT COALESCE(SUM(COALESCE(s.gross_amount_cents,s.amount_cents)),0) FROM sales s
          WHERE s.merchant=t.merchant AND s.session_id=t.id AND s.void_ts IS NULL)/100.0,2) AS unpaid_mad
      FROM table_sessions t
      WHERE t.status='closed' AND t.mode='table' AND t.closed_ts>=? AND t.closed_by NOT IN ('service-payment','settled-at-till')${where.replace('merchant=?','t.merchant=?')})
      WHERE orders>0 AND unpaid_mad>=1 ORDER BY updated_ts DESC LIMIT 201`,[now-14*86400000,...binds]],
    shopifyLink:[`SELECT merchant,'connection' AS id,status,last_error,updated_ts FROM shopify_connections
      WHERE TRIM(COALESCE(last_error,''))!=''${where}
      UNION ALL SELECT merchant,id,status,last_err AS last_error,COALESCE(last_ts,created_ts) AS updated_ts FROM channel_links
      WHERE channel='shopify' AND TRIM(COALESCE(last_err,''))!=''${where}
      ORDER BY updated_ts DESC LIMIT 201`,[...binds,...binds]],
    shopify:[`SELECT id,merchant,status,attempts,updated_ts FROM shopify_sync_outbox WHERE status!='done'${where} ORDER BY updated_ts DESC LIMIT 201`,binds],
    tasks:[`SELECT * FROM operator_tasks WHERE 1=1${where} ORDER BY (status='resolved'), priority, updated_ts DESC LIMIT 501`,binds,500],
    notes:[`SELECT id,merchant,body,actor,ts FROM operator_notes WHERE 1=1${where} ORDER BY ts DESC LIMIT 101`,binds,100],
    events:[`SELECT id,task_id,merchant,actor,action,detail,ts FROM operator_task_events WHERE 1=1${where} ORDER BY ts DESC LIMIT 101`,binds,100],

  };
  /* The product board (kiwi-os.com/tickets) is not merchant-scoped. */
  if (!merchant) definitions.board = [`SELECT id,status,kind,area,money_at_risk,substr(body,1,160) AS summary,created_ts,updated_ts FROM kiwi_tickets WHERE status!='done' ORDER BY money_at_risk DESC,id DESC LIMIT 101`,[],100];
  const entries = await Promise.all(Object.entries(definitions).map(async ([name,definition]) => {
    if (typeof definition === 'function') return [name,await definition()];
    const [sql,args,limit] = /** @type {[string, any[], number?]} */ (definition);
    return [name,await source(env,name,sql,args,limit)];
  }));
  const sources = Object.fromEntries(entries);
  /* A bridge behind its platform's published version (functions/api/print/_watch.js):
   * the Android app and, from 1.4.7, the Node bridge update themselves; the
   * console shows which ones have not yet. */
  if (sources.bridges && sources.bridges.available) sources.bridges.rows = sources.bridges.rows.map((row) => ({ ...row, behind: latestFor(row.platform, row.version) }));
  /* The first line of the error, never its stack. E-mail addresses and long
   * digit runs (codes, tokens, card or phone numbers) are masked. */
  if (sources.errors.available) sources.errors.rows = sources.errors.rows.map(row => ({ ...row,
    message: clean(String(row.message || '').split('\n')[0], 160).replace(/[^\s@]+@[^\s@]+/g, '•••@•••').replace(/\d{4,}/g, '••••') }));
  if (sources.caisseSync.available) {
    sources.caisseSync.rows = sources.caisseSync.rows.map((row) => {
      let beat = {};
      try { beat = JSON.parse(row.payload || '{}'); } catch (_) {}
      const s = beat.sync && typeof beat.sync === 'object' ? beat.sync : null;
      const count = (value) => Math.max(0, Math.min(100000, Math.trunc(Number(value) || 0)));
      const time = (value) => { const n = Number(value); return Number.isFinite(n) && n > 0 && n <= now + 60000 ? n : 0; };
      return { merchant: row.merchant, deviceId: clean(beat.deviceId, 80), app: clean(beat.app, 24),
        updated_ts: Number(row.updated_ts) || 0,
        sync: s ? { total: count(s.total), blocked: count(s.blocked), pending: count(s.pending),
          blockedEntries: (Array.isArray(s.blockedEntries) ? s.blockedEntries : []).filter(r => r && typeof r === 'object').slice(0,200).map(r => ({
            id: String(r.id || '').slice(0,64), amountCents: Math.max(0,Math.min(20000000,Math.round(Number(r.amountCents)||0))),
            method: String(r.method || '').slice(0,16), ts: time(r.ts), reason: String(r.reason || 'unknown').slice(0,96) })),
          oldestPendingAt: time(s.oldestPendingAt), lastAcknowledgedAt: time(s.lastAcknowledgedAt),
          lastStatus: count(s.lastStatus), lastError: clean(s.lastError, 96), storageError: !!s.storageError } : null,
        /* The stock queue posts to its own route and can stall while sales flow. */
        stock: beat.stock && typeof beat.stock === 'object' ? {
          pending: count(beat.stock.pending), refused: count(beat.stock.refused),
          oldestPendingAt: time(beat.stock.oldestPendingAt), lastAcknowledgedAt: time(beat.stock.lastAcknowledgedAt),
          lastAttemptAt: time(beat.stock.lastAttemptAt), lastStatus: count(beat.stock.lastStatus),
          lastError: clean(beat.stock.lastError, 96), storageError: !!beat.stock.storageError,
          refusedEntries: (Array.isArray(beat.stock.refusedEntries) ? beat.stock.refusedEntries : []).filter(r => r && typeof r === 'object').slice(0, 10).map(r => ({
            id: clean(r.id, 80), itemId: clean(r.itemId, 80), reason: clean(r.reason, 32), why: clean(r.why, 40), ts: time(r.ts) })),
        } : null,
        loadedAt: time(beat.loadedAt), updateReadyAt: time(beat.updateReadyAt) };
    });
  }
  return {now,merchant,sources,coverage:'cloud-relay',physical_print_verified:false};
}
