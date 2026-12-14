// Frozen GET and its local dependencies from functions/api/service/events.js at 35bbf9248.
import { json, entitledMerchant, activeServiceEmployee } from '../functions/auth/_lib.js';
import { pollCursor } from '../functions/api/order/_lib.js';
import { expirePaidStates } from '../functions/api/_paid-stay.js';

const FEATURE = 'service-events';
const MAX_EVENTS = 200;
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
export function tableKey(value) {
  return String(value || '').trim().replace(/^table\s*/i, '').replace(/^t(?=\d+$)/i, '').slice(0, 32);
}
async function activeGuestRequests(env, merchant, data) {
  const sessions = await env.DB.prepare("SELECT id, table_no FROM table_sessions WHERE merchant = ? AND mode = 'table' AND status = 'open'")
    .bind(merchant).all();
  const active = new Map((sessions.results || []).map(s => [s.id, tableKey(s.table_no)]));
  return (Array.isArray(data.requests) ? data.requests : [])
    .filter(r => r && active.get(r.sessionId) === tableKey(r.table)).slice(-MAX_EVENTS);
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
  try {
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
