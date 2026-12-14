// /api/team/live — manager-owned live team channel.
// The paired caisse (or the store owner dashboard) reads attendance, starts and
// ends employee pauses, and sends operational messages. Employee devices only
// consume the resulting attendance/messages through /api/employee.

import { json, entitledMerchant } from '../functions/auth/_lib.js';
import { DEFAULT_CUTOFF, businessDate, merchantCutoff, merchantZone } from '../functions/api/_business-day.js';
import { correctionList } from '../functions/api/_attendance-corrections.js';
import { hoursByDay } from '../functions/api/_worked-hours.js';
import { readDoc } from '../functions/api/_doc-cas.js';
import { jobNamer } from '../functions/api/_job-names.js';

const TEAM = 'team';
const ACCESS = 'employee-access';
const ATTENDANCE = 'attendance';
const MESSAGES = 'team-messages';
const MAX_MESSAGES = 200;

function nameOf(member) {
  return [member && member.firstName, member && member.lastName].filter(Boolean).join(' ').trim()
    || String(member && member.name || '').trim() || 'Employé';
}
function rosterFor(team, access) {
  const primary = Array.isArray(team && team.members) && team.members.length ? team.members : (access && access.members);
  const list = Array.isArray(primary) ? primary : [];
  const namer = jobNamer(list);
  return list.map((member) => {
    const row = {
      id: String(member && member.id || ''),
      name: nameOf(member),
      role: String(member && (member.function || member.role) || 'staff'),
      department: String(member && member.department || ''),
    };
    const roleNames = namer(row.role, '');
    const departmentNames = namer(row.department, 'dept');
    return { ...row, ...(roleNames ? { roleNames } : {}), ...(departmentNames ? { departmentNames } : {}) };
  }).filter((member) => member.id);
}
function liveMembers(roster, attendance) {
  const entries = Array.isArray(attendance && attendance.entries) ? attendance.entries : [];
  const open = new Map();
  entries.forEach((entry) => {
    if (!entry || entry.outTs) return;
    open.set(String(entry.memberId || entry.staffId || ''), entry);
  });
  return roster.map((member) => {
    const entry = open.get(member.id);
    return {
      ...member,
      status: entry ? (entry.pauseTs ? 'on-pause' : 'on-duty') : 'off-duty',
      since: entry ? Number(entry.inTs) || 0 : 0,
      pauseTs: entry ? Number(entry.pauseTs) || 0 : 0,
    };
  });
}
/* Même journée que /api/employee et que les ventes : un pointage commencé
   avant la bascule (05:00 par défaut) appartient au service de la veille. */
function dateKey(ts, zone, cutoff = DEFAULT_CUTOFF) {
  return businessDate(ts, cutoff, zone);
}
/* Un pointage resté ouvert pour un salarié retiré (écrit avant que /api/store
 * ne le close au retrait) s'arrête à l'heure du retrait, pas à « maintenant ». */
function removedAt(team) {
  const at = new Map();
  (Array.isArray(team && team.removed) ? team.removed : []).forEach((r) => {
    const ts = Number(r && r.ts) || 0;
    if (r && r.id && ts) at.set(String(r.id), ts);
  });
  return at;
}
function pointedHours(attendance, now, zone, gone = new Map(), cutoff = DEFAULT_CUTOFF) {
  const items = [];
  (Array.isArray(attendance && attendance.entries) ? attendance.entries : []).forEach((entry) => {
    if (!entry || !entry.inTs) return;
    const memberId = String(entry.memberId || entry.staffId || '');
    if (!memberId) return;
    const start = Number(entry.inTs) || 0;
    const cut = gone.get(memberId);
    const end = Number(entry.outTs) || (cut ? Math.max(start, Math.min(now, cut)) : now);
    const breaks = (Array.isArray(entry.breaks) ? entry.breaks : []).map((pause) => [Number(pause && pause.inTs) || 0, Number(pause && pause.outTs) || 0]);
    if (!entry.outTs && entry.pauseTs) breaks.push([Number(entry.pauseTs), end]);
    items.push({ key: memberId, id: entry.id, closed: !!entry.outTs, start, end, breaks });
  });
  return hoursByDay(items, (ts) => dateKey(ts, zone, cutoff), (ts) => dateKey(ts, zone, 0));
}

/* Pointages envoyés plus tard depuis le téléphone : par employé et par jour du
   magasin, avec le délai que le téléphone a déclaré. Le gérant les voit sur la
   grille des heures pour pouvoir les questionner. */
function deferredPunches(attendance, zone) {
  const out = {};
  (Array.isArray(attendance && attendance.entries) ? attendance.entries : []).forEach((entry) => {
    if (!entry || !entry.deferred) return;
    const memberId = String(entry.memberId || entry.staffId || '');
    if (!memberId) return;
    [['in', entry.inTs, entry.inDeferredMs], ['out', entry.outTs, entry.outDeferredMs]].forEach(([kind, ts, delay]) => {
      if (!(Number(delay) > 0) || !(Number(ts) > 0)) return;
      const day = dateKey(Number(ts), zone);
      ((out[memberId] = out[memberId] || {})[day] = out[memberId][day] || []).push({ kind, delayMs: Number(delay) });
    });
  });
  return out;
}

export async function onRequestGet({ request, env }) {
  if (!env.DB || !env.AUTH_SECRET) return json({ error: 'not-configured' }, 503);
  const asked = String(new URL(request.url).searchParams.get('merchant') || '').trim().toLowerCase().slice(0, 64);
  const merchant = await entitledMerchant(request, env, asked, { allowTill: true });
  if (!merchant) return json({ error: 'forbidden-merchant' }, 403);
  const [zone, cutoff] = await Promise.all([merchantZone(env, merchant), merchantCutoff(env, merchant)]);
  const [team, access, attendance, messages] = await Promise.all([
    readDoc(env, merchant, TEAM, { members: [] }),
    readDoc(env, merchant, ACCESS, { members: [] }),
    readDoc(env, merchant, ATTENDANCE, { entries: [] }),
    readDoc(env, merchant, MESSAGES, { messages: [] }),
  ]);
  return json({
    ok: true,
    merchant,
    members: liveMembers(rosterFor(team.data, access.data), attendance.data),
    pointedHours: pointedHours(attendance.data, Date.now(), zone, removedAt(team.data), cutoff),
    recentAttendance: (Array.isArray(attendance.data.entries) ? attendance.data.entries : [])
      .slice(-20).reverse().map((entry) => ({
        id: String(entry && entry.id || ''),
        memberId: String(entry && (entry.memberId || entry.staffId) || ''),
        name: String(entry && entry.name || 'Employé'),
        inTs: Number(entry && entry.inTs) || 0,
        outTs: Number(entry && entry.outTs) || 0,
        inDeferredMs: Number(entry && entry.deferred && entry.inDeferredMs) || 0,
        outDeferredMs: Number(entry && entry.deferred && entry.outDeferredMs) || 0,
      })),
    deferredPunches: deferredPunches(attendance.data, zone),
    pendingCorrections: (await correctionList(env, merchant)).map(item => ({ ...item, timeZone: zone })),
    messages: (Array.isArray(messages.data.messages) ? messages.data.messages : []).slice(-MAX_MESSAGES),
    now: Date.now(),
  }, 200, { 'Cache-Control': 'no-store' });
}

