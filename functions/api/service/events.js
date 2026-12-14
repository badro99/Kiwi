// Store-scoped, assigned-server event stream for front-of-house facts that are
// not orders (today: a party seated from the cashier waitlist).
//
// ── CE DOCUMENT PORTE L'OCCUPATION, JAMAIS L'ADDITION ───────────────────────
// Il a transporté les LIGNES d'une addition, en parallèle de la table `orders`.
// Deux représentations vivantes de la même addition, et rien qui dise laquelle
// gagne : la réconciliation était donc un empilement d'arbitrages écrits chacun
// contre un symptôme observé — « garder les lignes de l'employé tant que la
// caisse ne les a pas répétées », « une addition libre attend l'accusé de
// réception », un garde de version pour les factures empoisonnées. Chacun juste,
// aucun ne fondant une règle. C'est ce qui a fait revenir la même panne sous
// sept noms différents en cinq jours : additions dupliquées, tables fantômes,
// lignes qui reviennent après paiement.
//
// L'addition a désormais UNE source, la file des commandes (`orders`), à qui la
// session de table donne ses frontières. Ce document ne garde que ce qu'il est
// seul à savoir : quelle table est occupée, par combien de couverts, et depuis
// quand. Un client qui envoie encore `lines` ne casse rien — c'est ignoré.

import { json, entitledMerchant, activeServiceEmployee } from '../../auth/_lib.js';
import { poke } from '../_live.js';
import { pollCursor } from '../order/_lib.js';
import { paidStayFor, expirePaidStates } from '../_paid-stay.js';

const FEATURE = 'service-events';
const MAX_EVENTS = 200;
const TABLE_STATUSES = new Set(['khawya', 'a-commander', 'ka-yaklo', 'bgha-ykhlass', 'ka-tkhdam', 'khlass']);

function parse(raw) {
  try { const d = JSON.parse(raw || '{}'); return d && typeof d === 'object' ? d : {}; }
  catch (_) { return {}; }
}
function norm(value) {
  let s = String(value || '').trim().toLowerCase();
  try { s = s.normalize('NFD').replace(/[\u0300-\u036f]/g, ''); } catch (_) {}
  return s.replace(/\s+/g, ' ');
}
function memberName(member) {
  return [member && member.firstName, member && member.lastName].filter(Boolean).join(' ').trim();
}
async function readDoc(env, merchant) {
  try {
    const row = await env.DB.prepare('SELECT data, rev FROM store_docs WHERE merchant = ? AND feature = ?')
      .bind(merchant, FEATURE).first();
    const data = row ? JSON.parse(row.data) : {};
    if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error('invalid-service-document');
    return { data, rev: Number(row && row.rev) || 0 };
  } catch (_) { return { data: {}, rev: 0, failed: true }; }
}
async function append(env, merchant, event, statePatch) {
  for (let attempt = 0; attempt < 4; attempt++) {
    const row = await readDoc(env, merchant);
    const events = Array.isArray(row.data.events) ? row.data.events.slice(-MAX_EVENTS + 1) : [];
    events.push(event);
    const states = { ...(row.data.states && typeof row.data.states === 'object' ? row.data.states : {}) };
    if (statePatch && statePatch.table) states[statePatch.table] = statePatch;
    const text = JSON.stringify({ ...row.data, events, states });
    try {
      if (row.rev) {
        const res = await env.DB.prepare(
          'UPDATE store_docs SET data = ?, rev = ?, updated_ts = ? WHERE merchant = ? AND feature = ? AND rev = ?'
        ).bind(text, row.rev + 1, event.ts, merchant, FEATURE, row.rev).run();
        if (Number(res && res.meta && res.meta.changes) > 0) return true;
      } else {
        const res = await env.DB.prepare(
          'INSERT OR IGNORE INTO store_docs (merchant, feature, data, rev, updated_ts) VALUES (?, ?, ?, 1, ?)'
        ).bind(merchant, FEATURE, text, event.ts).run();
        if (Number(res && res.meta && res.meta.changes) > 0) return true;
      }
    } catch (_) { return false; }
  }
  return false;
}

export function tableKey(value) {
  return String(value || '').trim().replace(/^table\s*/i, '').replace(/^t(?=\d+$)/i, '').slice(0, 32);
}
export function tableAliases(value) {
  const key = tableKey(value);
  return /^\d+$/.test(key) ? [key, 'T' + key, 't' + key, 'Table ' + key, 'table ' + key] : [key];
}
async function floorTargets(env, merchant) {
  const out = Object.create(null);
  try {
    const [row, teamRow] = await Promise.all([
      env.DB.prepare("SELECT data FROM store_docs WHERE merchant = ? AND feature = 'floorplan'").bind(merchant).first(),
      env.DB.prepare("SELECT data FROM store_docs WHERE merchant = ? AND feature = 'team'").bind(merchant).first(),
    ]);
    const plan = parse(row && row.data);
    const team = parse(teamRow && teamRow.data);
    const staff = Object.create(null);
    (Array.isArray(plan.staff) ? plan.staff : []).forEach((s) => { if (s && s.id) staff[String(s.id)] = String(s.name || ''); });
    const members = Array.isArray(team.members) ? team.members : [];
    const memberIds = new Set(members.map((m) => String(m && m.id || '')).filter(Boolean));
    const memberByName = new Map(members.map((m) => [norm(memberName(m)), String(m && m.id || '')]));
    const memberId = (value) => {
      const raw = String(value || '');
      if (memberIds.has(raw)) return raw;
      const legacy = raw.startsWith('tm-') ? raw.slice(3) : '';
      if (legacy && memberIds.has(legacy)) return legacy;
      return memberByName.get(norm(staff[raw])) || raw;
    };
    (Array.isArray(plan.tables) ? plan.tables : []).forEach((t) => {
      const table = tableKey(t && (t.num || t.id));
      if (!table) return;
      const rawIds = Array.isArray(t.servers) && t.servers.length ? t.servers : (t.server ? [t.server] : []);
      const serverIds = Array.from(new Set(rawIds.map(memberId).filter(Boolean))).slice(0, 3);
      const servers = Array.from(new Set(rawIds.map((id) => String(staff[String(id)] || '')).filter(Boolean))).slice(0, 3);
      out[table] = { serverId: serverIds[0] || '', server: servers[0] || '', serverIds, servers };
    });
  } catch (_) {}
  return out;
}
export async function serviceTableExists(env, merchant, rawTable) {
  const table = tableKey(rawTable);
  const targets = await floorTargets(env, merchant);
  return !!(table && targets[table]);
}
// Evaluated inside the mutating SQL statement, not merely before an await.
// Closing an old visit can never grant ownership of a reused table.
export function serviceVisitGuard(merchant, table, visit) {
  return {
    sql: `EXISTS (SELECT 1 FROM table_sessions WHERE id = ? AND merchant = ? AND table_no = ? AND status = 'closed')
      AND NOT EXISTS (SELECT 1 FROM table_sessions WHERE merchant = ? AND table_no = ? AND id <> ?
        AND (status = 'open' OR opened_ts >= ?))`,
    args: [visit.id, merchant, table, merchant, table, visit.id, Number(visit.opened_ts) || 0],
  };
}

export async function syncTableSnapshot(env, merchant, rawTables, source, visit) {
  const targets = await floorTargets(env, merchant);
  const reopening = !!(visit && visit.reopening);
  const incoming = Object.create(null);
  (Array.isArray(rawTables) ? rawTables : []).slice(0, 250).forEach((src) => {
    const table = tableKey(src && src.table);
    const status = String(src && src.status || '');
    if (!table || !TABLE_STATUSES.has(status)) return;
    incoming[table] = {
      table, status,
      covers: Math.max(0, Math.min(99, Number(src.covers) || 0)),
      syncVersion: Math.max(0, Math.min(99, Number(src && src.syncVersion) || 0)),
      ...(reopening ? { reopenSessionId: String(visit.id || '') } : {}),
    };
  });
  if (!Object.keys(incoming).length) return { ok: false, events: [] };
  const aliases = reopening ? tableAliases(Object.keys(incoming)[0]) : [];
  const guard = reopening ? {
    sql: `EXISTS (SELECT 1 FROM table_sessions WHERE id = ? AND merchant = ?
      AND table_no IN (${aliases.map(() => '?').join(',')}) AND mode = 'table' AND status = 'open')
      AND NOT EXISTS (SELECT 1 FROM table_sessions WHERE merchant = ? AND table_no IN (${aliases.map(() => '?').join(',')})
        AND id <> ? AND mode = 'table' AND status = 'open')`,
    args: [visit.id, merchant, ...aliases, merchant, ...aliases, visit.id],
  } : visit ? serviceVisitGuard(merchant, Object.keys(incoming)[0], visit) : null;
  for (let attempt = 0; attempt < 4; attempt++) {
    if (visit && !reopening) {
      try {
        const newer = await env.DB.prepare(`SELECT id FROM table_sessions
          WHERE merchant = ? AND table_no = ? AND id <> ? AND (status = 'open' OR opened_ts >= ?) LIMIT 1`)
          .bind(merchant, Object.keys(incoming)[0], visit.id, Number(visit.opened_ts) || 0).first();
        if (newer) return { ok: true, superseded: true, events: [] };
      } catch (_) { return { ok: false, events: [] }; }
    }
    const row = await readDoc(env, merchant);
    const previous = row.data.states && typeof row.data.states === 'object' ? row.data.states : {};
    const states = { ...previous };
    const events = Array.isArray(row.data.events) ? row.data.events.slice(-MAX_EVENTS) : [];
    const emitted = [];
    /* A phone's state waiting for the caisse's echo (below) can belong to the
       PREVIOUS party: paid on the phone, the table stays « Réglée », and the
       caisse seats the next guests at once, so it never echoes « Réglée ».
       The phone's state then outlived its visit and every caisse snapshot was
       ignored. A visit opened after that state was written (both times come
       from this server) settles it: the caisse is right about the new party.
       Only read when a caisse snapshot meets a waiting phone state. */
    const reseated = Object.create(null);
    if (source === 'caisse' && Object.keys(incoming).some((t) => previous[t] && (previous[t].source === 'employee' || previous[t].source === 'guest')
      && previous[t].status !== incoming[t].status)) {
      try {
        const open = await env.DB.prepare("SELECT table_no, opened_ts FROM table_sessions WHERE merchant = ? AND mode = 'table' AND status = 'open'")
          .bind(merchant).all();
        ((open && open.results) || []).forEach((r) => { const k = tableKey(r.table_no); if (k) reseated[k] = Math.max(reseated[k] || 0, Number(r.opened_ts) || 0); });
      } catch (_) {}
    }
    Object.keys(incoming).forEach((table) => {
      const next = incoming[table], before = previous[table];
      const stateChanged = !before || before.status !== next.status || Number(before.covers || 0) !== next.covers;
      const versionChanged = !before || Number(before.syncVersion || 0) !== Number(next.syncVersion || 0);
      /* Every employee tap is an operational transition, including the case
         where the shared document already happens to show the same status.
         Preserve its employee source/timestamp until the caisse echoes that
         exact state. Without this source hand-off, two failures were possible:

           - the caisse's next four-second "still occupied" snapshot erased an
             Addition request before its one-second reader had seen it;
           - closing a table whose cloud snapshot was already `khawya` made no
             write at all, so a locally occupied caisse ignored the close.

         A caisse snapshot that DIFFERS while an employee transition awaits
         acknowledgement is stale and is ignored. The first matching snapshot
         is the acknowledgement: it flips the source back to `caisse`, after
         which the next legitimate visit may change the table normally. */
      const operationalAwaitingAck = source === 'caisse' && before
        && (before.source === 'employee' || before.source === 'guest');
      /* …and only for an occupied snapshot: a « Libre » or « Réglée » from the caisse while that newer visit is open is the caisse lagging behind it (night 13), never the caisse right about it. */
      if (operationalAwaitingAck && stateChanged && !(reseated[table] > (Number(before.ts) || 0) && next.status !== 'khawya' && next.status !== 'khlass')) return;
      const sourceChanged = !!before && before.source !== (source || 'caisse');
      const changed = stateChanged || versionChanged || sourceChanged;
      if (!changed) return;
      const changedAt = Date.now();
      /* Keep the server-authorized reopen identity through a matching caisse
       * occupancy echo. A browser can crash after the atomic void and before
       * its local bill restore; the till needs this marker to distinguish its
       * own reopened visit from a different party on the same furniture. */
      const reopenSessionId = next.reopenSessionId
        || (source === 'caisse' && before && before.reopenSessionId && next.status === 'bgha-ykhlass'
          ? before.reopenSessionId : '');
      states[table] = { ...next, ...(reopenSessionId ? { reopenSessionId } : {}),
        ts: changedAt, source: source || 'caisse' };
      if (!stateChanged || (!before && next.status === 'khawya')) return;
      const target = targets[table] || {};
      const event = {
        id: 'evt-' + crypto.randomUUID(), type: 'table-state', ts: changedAt,
        table, status: next.status, previousStatus: String(before && before.status || ''), covers: next.covers,
        serverId: target.serverId || '', server: target.server || '',
        serverIds: target.serverIds || [], servers: target.servers || [],
      };
      events.push(event); emitted.push(event);
    });
    const text = JSON.stringify({ ...row.data, states, events: events.slice(-MAX_EVENTS) });
    try {
      if (row.rev) {
        const res = await env.DB.prepare(
          'UPDATE store_docs SET data = ?, rev = ?, updated_ts = ? WHERE merchant = ? AND feature = ? AND rev = ?'
            + (guard ? ' AND ' + guard.sql : '')
        ).bind(text, row.rev + 1, Date.now(), merchant, FEATURE, row.rev, ...(guard ? guard.args : [])).run();
        if (Number(res && res.meta && res.meta.changes) > 0) return { ok: true, events: emitted };
      } else {
        const res = await env.DB.prepare(
          guard
            ? 'INSERT OR IGNORE INTO store_docs (merchant, feature, data, rev, updated_ts) SELECT ?, ?, ?, 1, ? WHERE ' + guard.sql
            : 'INSERT OR IGNORE INTO store_docs (merchant, feature, data, rev, updated_ts) VALUES (?, ?, ?, 1, ?)'
        ).bind(merchant, FEATURE, text, Date.now(), ...(guard ? guard.args : [])).run();
        if (Number(res && res.meta && res.meta.changes) > 0) return { ok: true, events: emitted };
      }
    } catch (_) { return { ok: false, events: [] }; }
  }
  return { ok: false, events: [] };
}

/* A guest may only ask for service through an already-open table session (the
 * session handler verifies that boundary before calling here). This keeps the
 * public route from becoming a merchant-wide notification writer. */
export const GUEST_ACTIONS = new Set(['call-server', 'ask-bill', 'water', 'bread', 'napkins', 'clear-table']);

export async function publishGuestServiceRequest(env, merchant, rawTable, action, sessionId) {
  const table = tableKey(rawTable);
  const targets = await floorTargets(env, merchant);
  const target = targets[table];
  if (!table || !target) return { ok: false, error: 'floor-table-required' };
  if (!sessionId) return { ok: false, error: 'session-required' };
  /* Au-delà d'« appeler » et « l'addition », le client dit CE qu'il veut :
   * le serveur arrive avec la carafe ou le pain, en un seul passage. */
  if (!GUEST_ACTIONS.has(action)) return { ok: false, error: 'bad-service-action' };
  const ts = Date.now();
  const event = {
    id: 'evt-' + crypto.randomUUID(), type: action === 'ask-bill' ? 'table-state' : 'guest-call', ts, table,
    ...(action === 'ask-bill' ? { status: 'bgha-ykhlass' } : {}),
    action, sessionId, guestRequest: true,
    serverId: target.serverId || '', server: target.server || '',
    serverIds: target.serverIds || [], servers: target.servers || [],
  };
  for (let attempt = 0; attempt < 4; attempt++) {
    const row = await readDoc(env, merchant);
    // Pending requests survive the rolling event history and reconnects.
    if (row.failed) return { ok: false, error: 'service-read-failed' };
    const pending = await activeGuestRequests(env, merchant, row.data);
    const duplicate = pending.find(r => r.sessionId === sessionId && r.action === action);
    if (duplicate) return { ok: true, table, event: duplicate, replayed: true };
    if (pending.length >= MAX_EVENTS) return { ok: false, error: 'service-queue-full' };
    const states = { ...(row.data.states || {}) };
    if (action === 'ask-bill') states[table] = {
      table, status: 'bgha-ykhlass', covers: Number(states[table]?.covers) || 0,
      source: 'guest', ts, syncVersion: 4,
    };
    const data = JSON.stringify({ ...row.data, states,
      requests: [...pending, event],
      events: [...(Array.isArray(row.data.events) ? row.data.events : []), event].slice(-MAX_EVENTS),
    });
    // Revocation and table moves are checked at the actual write boundary.
    const guard = `EXISTS (SELECT 1 FROM table_sessions WHERE id = ? AND merchant = ?
      AND table_no = ? AND mode = 'table' AND status = 'open')`;
    try {
      const result = row.rev
        ? await env.DB.prepare(`UPDATE store_docs SET data = ?, rev = ?, updated_ts = ?
            WHERE merchant = ? AND feature = ? AND rev = ? AND ${guard}`)
          .bind(data, row.rev + 1, ts, merchant, FEATURE, row.rev, sessionId, merchant, String(rawTable)).run()
        : await env.DB.prepare(`INSERT OR IGNORE INTO store_docs (merchant, feature, data, rev, updated_ts)
            SELECT ?, ?, ?, 1, ? WHERE ${guard}`)
          .bind(merchant, FEATURE, data, ts, sessionId, merchant, String(rawTable)).run();
      if (Number(result?.meta?.changes) > 0) {
        await poke(env, merchant, FEATURE);
        return { ok: true, table, event };
      }
    } catch (_) { return { ok: false, error: 'event-write-failed' }; }
  }
  return { ok: false, error: 'service-request-conflict' };
}

async function activeGuestRequests(env, merchant, data) {
  // Aucun appel de table en attente : rien à croiser avec les visites ouvertes.
  if (!Array.isArray(data.requests) || !data.requests.length) return [];
  const sessions = await env.DB.prepare("SELECT id, table_no FROM table_sessions WHERE merchant = ? AND mode = 'table' AND status = 'open'")
    .bind(merchant).all();
  const active = new Map((sessions.results || []).map(s => [s.id, tableKey(s.table_no)]));
  return (Array.isArray(data.requests) ? data.requests : [])
    .filter(r => r && active.get(r.sessionId) === tableKey(r.table)).slice(-MAX_EVENTS);
}

/* Payment is a core operation, not a loose UI notification. `/api/sale` calls
 * this after the employee sale is durable so the shared floor reaches the
 * terminal FREE state before the payment request can report success. Retrying
 * is safe: both the sale id and this state replacement are idempotent. */
export async function settleServiceTable(env, merchant, rawTable, visit, opts = {}) {
  const table = tableKey(rawTable);
  const targets = await floorTargets(env, merchant);
  if (!table || !targets[table]) return { ok: false, error: 'floor-table-required' };
  /* Un paiement (et lui seul : pas une visite vide close par le sondage) laisse
   * la table « Réglée », couverts gardés, chez les commerces qui l'ont allumé
   * (God mode › tableStaysPaid, functions/api/_paid-stay.js). */
  let status = 'khawya', covers = 0;
  if (opts.paid && await paidStayFor(env, merchant)) {
    status = 'khlass';
    const row = await readDoc(env, merchant);
    const before = row.data && row.data.states ? row.data.states[table] : null;
    covers = Math.max(0, Math.min(99, Number(before && before.covers) || 0));
  }
  const result = await syncTableSnapshot(env, merchant, [{
    table, status, covers, syncVersion: 4,
  }], 'employee', visit);
  if (!result.ok) return { ok: false, error: 'state-write-failed' };
  await poke(env, merchant, FEATURE);
  return { ok: true, table, events: result.events };
}

/* Un serveur encaisse depuis son téléphone, qui n'a pas d'imprimante : le reçu
 * se perdait. `/api/sale` dépose ici, une fois la vente écrite, une demande
 * d'impression que la caisse hub sort (assets/caisse/offline.js). L'id dérive
 * de la vente : un rejeu du même paiement ne ressort pas un second reçu. */
export async function publishReceiptPrint(env, merchant, { saleId, table, lines, amountCents, method, employee }) {
  try {
    const id = 'rcpt-' + String(saleId || '').slice(0, 80);
    const row = await readDoc(env, merchant);
    if (row.failed) return false;
    if ((Array.isArray(row.data.events) ? row.data.events : []).some((e) => e && e.id === id)) return true;
    const clean = (Array.isArray(lines) ? lines : []).slice(0, 40).map((l) => ({
      name: String((l && (l.name ?? l.n)) || 'Article').slice(0, 60),
      qty: Math.max(1, Math.min(1000, Math.round(Number(l && (l.qty ?? l.q)) || 1))),
      total: Math.round(Math.max(0, Math.min(1e8, Number(l && (l.total ?? l.t)) || 0)) * 100) / 100,
    }));
    const member = employee && employee.member;
    const actor = memberName(member) || 'Serveur';
    const myId = String((member && member.id) || (employee && employee.session && employee.session.staffId) || '');
    const event = { id, type: 'receipt-print', ts: Date.now(), table: tableKey(table), actor,
      serverIds: myId ? [myId] : [], servers: [actor], saleId: String(saleId || ''),
      lines: clean, totalCents: Math.max(0, Math.round(Number(amountCents) || 0)),
      method: String(method || 'card').slice(0, 16) };
    if (!(await append(env, merchant, event, null))) return false;
    await poke(env, merchant, FEATURE);
    return true;
  } catch (_) { return false; }
}

/* A reopened payment is a new operational visit. Publish occupancy for the
 * waiter only while that precise visit is still open; an old retry must not
 * resurrect a table that has already been settled or reused. */
export async function reopenServiceTable(env, merchant, rawTable, sessionId, covers) {
  const table = tableKey(rawTable);
  const targets = await floorTargets(env, merchant);
  if (!table || !targets[table] || !sessionId) return { ok: false, error: 'floor-table-required' };
  const result = await syncTableSnapshot(env, merchant, [{
    table, status: 'bgha-ykhlass', covers: Math.max(1, Math.min(99, Number(covers) || 1)), syncVersion: 4,
  }], 'employee', { id: sessionId, reopening: true });
  if (!result.ok) return { ok: false, error: 'state-write-failed' };
  await poke(env, merchant, FEATURE);
  return { ok: true, table, events: result.events };
}

export async function onRequestGet({ request, env }) {
  if (!env.DB || !env.AUTH_SECRET) return json({ error: 'not-configured' }, 503);
  const url = new URL(request.url);
  const asked = String(url.searchParams.get('merchant') || '').trim().toLowerCase().slice(0, 64);
  const role = String(url.searchParams.get('role') || '').toLowerCase();
  if (role === 'caisse') {
    const merchant = await entitledMerchant(request, env, asked, { allowTill: true });
    if (!merchant) return json({ error: 'forbidden-merchant' }, 403);
    const row = await readDoc(env, merchant);
    if (row.failed) return json({ error: 'service-read-failed' }, 503);
    const since = Math.max(0, Number(url.searchParams.get('since')) || 0);
    const now = Date.now();
    const rawLocks = (row && row.data && row.data.locks && typeof row.data.locks === 'object') ? row.data.locks : {};
    const activeLocks = {};
    Object.keys(rawLocks).forEach(t => {
      if (rawLocks[t] && rawLocks[t].ts && (now - Number(rawLocks[t].ts)) <= 60000) activeLocks[t] = rawLocks[t];
    });
    return json({
      ok: true,
      events: (Array.isArray(row.data.events) ? row.data.events : []).filter((event) => event && Number(event.ts) > since).slice(-MAX_EVENTS),
      requests: await activeGuestRequests(env, merchant, row.data), rev: row.rev,
      states: expirePaidStates(row.data.states || {}, now), locks: activeLocks, now: pollCursor(Date.now()),
    });
  }
  const employee = await activeServiceEmployee(request, env, asked);
  if (!employee) return json({ error: 'on-shift-service-required' }, 403);
  const since = Math.max(
    0,
    Number(url.searchParams.get('since')) || 0,
    Number(employee.attendance && employee.attendance.inTs) || 0,
  );
  const myId = String(employee.member.id || employee.session.staffId || '');
  const myName = norm(memberName(employee.member));
  const row = await readDoc(env, employee.merchant);
  if (row.failed) return json({ error: 'service-read-failed' }, 503);
  let pausedIds = new Set(), pausedNames = new Set();
  /* Les pointages ne servent qu'à la relève d'un collègue en pause. Si chaque
     événement récent est déjà visible sans elle et qu'aucun appel de table
     n'attend, la lecture ne changerait rien (14 déc. 2026, docs/ops/CPU.md). */
  const recent = (Array.isArray(row.data.events) ? row.data.events : []).filter((event) => event && Number(event.ts) > since);
  const mine = (event) => {
    const eventIds = Array.isArray(event.serverIds) && event.serverIds.length
      ? event.serverIds.map(String) : (event.serverId ? [String(event.serverId)] : []);
    const eventNames = Array.isArray(event.servers) && event.servers.length
      ? event.servers.map(norm) : (event.server ? [norm(event.server)] : []);
    return eventIds.includes(myId) || eventNames.includes(myName) || (!eventIds.length && !eventNames.length);
  };
  const coverageMatters = !(employee.attendance && employee.attendance.pauseTs)
    && ((Array.isArray(row.data.requests) && row.data.requests.length) || !recent.every(mine));
  if (coverageMatters) try {
    const attendanceRow = await env.DB.prepare("SELECT data FROM store_docs WHERE merchant = ? AND feature = 'attendance'")
      .bind(employee.merchant).first();
    const attendance = JSON.parse((attendanceRow && attendanceRow.data) || '{}');
    (Array.isArray(attendance.entries) ? attendance.entries : []).forEach((entry) => {
      if (!entry || entry.outTs || !entry.pauseTs) return;
      const id = String(entry.memberId || entry.staffId || '');
      const name = norm(entry.name);
      if (id) pausedIds.add(id);
      if (name) pausedNames.add(name);
    });
  } catch (_) { pausedIds = new Set(); pausedNames = new Set(); }
  const visibleToEmployee = (event) => {
      if (employee.attendance && employee.attendance.pauseTs) return false;
      const eventIds = Array.isArray(event.serverIds) && event.serverIds.length
        ? event.serverIds.map(String) : (event.serverId ? [String(event.serverId)] : []);
      const eventNames = Array.isArray(event.servers) && event.servers.length
        ? event.servers.map(norm) : (event.server ? [norm(event.server)] : []);
      const direct = eventIds.includes(myId) || eventNames.includes(myName);
      const coverage = eventIds.some((id) => pausedIds.has(id))
        || eventNames.some((name) => pausedNames.has(name));
      const unassigned = !eventIds.length && !eventNames.length;
      return direct || coverage || unassigned;
    };
  const events = (Array.isArray(row.data.events) ? row.data.events : [])
    .filter((event) => event && Number(event.ts) > since)
    .filter(visibleToEmployee).slice(-MAX_EVENTS);
  const requests = (await activeGuestRequests(env, employee.merchant, row.data)).filter(visibleToEmployee);
  const now = Date.now();
  const rawLocks = (row && row.data && row.data.locks && typeof row.data.locks === 'object') ? row.data.locks : {};
  const activeLocks = {};
  Object.keys(rawLocks).forEach(t => {
    if (rawLocks[t] && rawLocks[t].ts && (now - Number(rawLocks[t].ts)) <= 60000) activeLocks[t] = rawLocks[t];
  });
  return json({ ok: true, events, requests, rev: row.rev, states: expirePaidStates(row.data.states || {}, now), locks: activeLocks, now: pollCursor(Date.now()) });
}

export async function onRequestPost({ request, env }) {
  if (!env.DB) return json({ error: 'not-configured' }, 503);
  let body = {};
  try { body = await request.json() || {}; } catch (_) { return json({ error: 'bad-json' }, 400); }
  const asked = String(body.merchant || '').trim().toLowerCase().slice(0, 64);
  const employee = await activeServiceEmployee(request, env, asked);
  const merchant = employee ? employee.merchant : await entitledMerchant(request, env, asked, { allowTill: true });
  if (!merchant) return json({ error: 'forbidden-merchant' }, 403);

  if (body.ackRequest) {
    if (employee?.attendance?.pauseTs) return json({ error: 'employee-on-pause' }, 403);
    const id = String(body.ackRequest).slice(0, 80);
    for (let attempt = 0; attempt < 4; attempt++) {
      const row = await readDoc(env, merchant);
      if (row.failed) return json({ error: 'service-read-failed' }, 503);
      const pending = Array.isArray(row.data.requests) ? row.data.requests : [];
      const item = pending.find(r => r && r.id === id);
      if (!item) return json({ ok: true, replayed: true });
      const event = { id: 'evt-' + crypto.randomUUID(), type: 'guest-resolved', requestId: id,
        table: item.table, ts: Date.now(), actor: employee ? memberName(employee.member) : 'Caisse',
        serverIds: item.serverIds || [], servers: item.servers || [] };
      const data = JSON.stringify({ ...row.data, requests: pending.filter(r => r.id !== id),
        events: [...(row.data.events || []), event].slice(-MAX_EVENTS) });
      try {
        const result = await env.DB.prepare('UPDATE store_docs SET data = ?, rev = ?, updated_ts = ? WHERE merchant = ? AND feature = ? AND rev = ?')
          .bind(data, row.rev + 1, event.ts, merchant, FEATURE, row.rev).run();
        if (Number(result?.meta?.changes) > 0) {
          await poke(env, merchant, FEATURE);
          return json({ ok: true, rev: row.rev + 1 });
        }
      } catch (_) { return json({ error: 'request-ack-failed' }, 503); }
    }
    return json({ error: 'request-ack-conflict' }, 409);
  }

  /* ── Soft-lock d'une table pendant la prise de commande (anti-collision) ── */
  if (body.lock && typeof body.lock === 'object') {
    const table = tableKey(body.lock.table);
    const action = body.lock.action === 'release' ? 'release' : 'acquire';
    const actor = String(body.lock.actor || (employee && memberName(employee.member)) || 'Serveur').trim().slice(0, 40);
    const actorId = String(body.lock.actorId || (employee && (employee.member.id || employee.session.staffId)) || '').trim().slice(0, 64);
    if (!table) return json({ error: 'table-required' }, 400);

    const targets = await floorTargets(env, merchant);
    if (!targets[table]) return json({ error: 'floor-table-required' }, 403);
    if (employee && employee.attendance && employee.attendance.pauseTs) {
      return json({ error: 'employee-on-pause' }, 403);
    }

    const now = Date.now();
    for (let attempt = 0; attempt < 4; attempt++) {
      const row = await readDoc(env, merchant);
      const locks = { ...(row.data.locks && typeof row.data.locks === 'object' ? row.data.locks : {}) };

      // Purge expired locks (> 60s)
      Object.keys(locks).forEach(t => {
        if (!locks[t] || !locks[t].ts || (now - Number(locks[t].ts)) > 60000) delete locks[t];
      });

      if (action === 'acquire') {
        locks[table] = { table, actor, actorId, ts: now };
      } else {
        // An employee can only release their own lock unless called by a till
        if (!employee || !locks[table] || !locks[table].actorId || locks[table].actorId === actorId) {
          delete locks[table];
        }
      }

      const text = JSON.stringify({ ...row.data, locks });
      try {
        if (row.rev) {
          const res = await env.DB.prepare(
            'UPDATE store_docs SET data = ?, rev = ?, updated_ts = ? WHERE merchant = ? AND feature = ? AND rev = ?'
          ).bind(text, row.rev + 1, now, merchant, FEATURE, row.rev).run();
          if (Number(res && res.meta && res.meta.changes) > 0) break;
        } else {
          const res = await env.DB.prepare(
            'INSERT OR IGNORE INTO store_docs (merchant, feature, data, rev, updated_ts) VALUES (?, ?, ?, 1, ?)'
          ).bind(merchant, FEATURE, text, now).run();
          if (Number(res && res.meta && res.meta.changes) > 0) break;
        }
      } catch (err) {
        console.error('[service] Failed to persist service locks for merchant', merchant);
      }
    }

    await poke(env, merchant, FEATURE);
    return json({ ok: true, table, action, lock: action === 'acquire' ? { table, actor, actorId, ts: now } : null });
  }
  /* « Imprimer l'addition » depuis le téléphone serveur. Le téléphone n'a pas
     d'imprimante : il dépose une demande, et la caisse hub d'impression sort
     l'addition de CETTE table (assets/caisse/offline.js · bill-print). */
  if (body.printBill && employee) {
    const table = tableKey(body.printBill.table);
    const targets = await floorTargets(env, merchant);
    if (!table || !targets[table]) return json({ error: 'floor-table-required' }, 403);
    if (employee.attendance && employee.attendance.pauseTs) return json({ error: 'employee-on-pause' }, 403);
    const myId = String(employee.member.id || employee.session.staffId || '');
    const actor = memberName(employee.member) || 'Serveur';
    const event = { id: 'evt-' + crypto.randomUUID(), type: 'bill-print', ts: Date.now(), table,
      actor, serverIds: myId ? [myId] : [], servers: [actor] };
    if (!(await append(env, merchant, event, null))) return json({ error: 'bill-print-failed' }, 503);
    await poke(env, merchant, FEATURE);
    return json({ ok: true, id: event.id });
  }
  if (body.state && employee) {
    const table = tableKey(body.state.table);
    const status = String(body.state.status || '');
    const targets = await floorTargets(env, merchant);
    if (!table || !targets[table] || !TABLE_STATUSES.has(status)) return json({ error: 'floor-table-required' }, 403);
    if (employee.attendance && employee.attendance.pauseTs) return json({ error: 'employee-on-pause' }, 403);
    /* Nuit simulée 11 (7 déc.) : un téléphone encaisse la table 10, son « Réglée » repart en arrière-plan, et la tablée
       suivante est installée avant qu'il arrive. Sans visite nommée, il fermait la NOUVELLE tablée : plus de « Lancer ».
       Un téléphone ferme toujours la visite avant de dire libre ou réglée (sync.js, annulation, paiement) : une table
       dont une visite est ouverte n'est donc pas à lui de fermer, l'instantané est d'avant. */
    if (status === 'khawya' || status === 'khlass') {
      const aliases = tableAliases(table);
      let open = null;
      try {
        open = await env.DB.prepare(`SELECT 1 FROM table_sessions WHERE merchant = ? AND mode = 'table' AND status = 'open'
          AND table_no IN (${aliases.map(() => '?').join(',')}) LIMIT 1`).bind(merchant, ...aliases).first();
      } catch (_) { open = null; }
      if (open) return json({ ok: true, superseded: true, events: [] });
    }
    const result = await syncTableSnapshot(env, merchant, [{
      /* `lines` n'est plus lu. Ce document porte l'OCCUPATION — qui est assis,
         combien de couverts — et rien d'autre. L'addition a une seule source,
         la file des commandes ; un client peut continuer à envoyer `lines`,
         c'est simplement ignoré. */
      table, status, covers: body.state.covers,
      syncVersion: body.state.syncVersion,
    }], 'employee');
    if (!result.ok) return json({ error: 'state-write-failed' }, 503);
    /* C'est LE poke qui compte : un serveur vient de marquer une table payée ou
     * libérée, et la caisse le lisait jusqu'ici en sondant chaque seconde. */
    await poke(env, merchant, FEATURE);
    return json({ ok: true, events: result.events });
  }
  if (employee) return json({ error: 'employee-state-only' }, 403);
  if (body.snapshot && Array.isArray(body.snapshot.tables)) {
    const result = await syncTableSnapshot(env, merchant, body.snapshot.tables, 'caisse');
    if (!result.ok) return json({ error: 'snapshot-write-failed' }, 503);
    await poke(env, merchant, FEATURE);
    return json({ ok: true, events: result.events });
  }
  const src = body.event && typeof body.event === 'object' ? body.event : {};
  if (String(src.type || '') !== 'table-seated') return json({ error: 'bad-event-type' }, 400);
  const event = {
    id: 'evt-' + crypto.randomUUID(), type: 'table-seated', ts: Date.now(),
    table: String(src.table || '').slice(0, 32),
    serverId: String(src.serverId || '').slice(0, 96),
    server: String(src.server || '').slice(0, 80),
    serverIds: (Array.isArray(src.serverIds) ? src.serverIds : []).slice(0, 3).map((id) => String(id || '').slice(0, 96)).filter(Boolean),
    servers: (Array.isArray(src.servers) ? src.servers : []).slice(0, 3).map((name) => String(name || '').slice(0, 80)).filter(Boolean),
    customer: String(src.customer || '').slice(0, 80),
    covers: Math.max(0, Math.min(99, Number(src.covers) || 0)),
  };
  if (!event.table) return json({ error: 'event-table-required' }, 400);
  const targets = await floorTargets(env, merchant);
  const assigned = targets[tableKey(event.table)] || {};
  if (assigned.serverId || assigned.server) {
    event.serverId = assigned.serverId || '';
    event.server = assigned.server || '';
    event.serverIds = assigned.serverIds || [];
    event.servers = assigned.servers || [];
  }
  const state = { table: event.table, status: 'a-commander', covers: event.covers, ts: event.ts };
  if (!await append(env, merchant, event, state)) return json({ error: 'event-write-failed' }, 503);
  /* Une table vient d'être installée depuis la caisse : le serveur concerné doit
   * la voir apparaître, pas l'attendre six secondes. */
  await poke(env, merchant, FEATURE);
  return json({ ok: true, event });
}
