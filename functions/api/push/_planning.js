// Planning · prévenir l'employé sur son téléphone (owner, 1er déc. 2026).
//
// Le planning écrit déjà une notice par employé concerné (assets/planning-core.js :
// planning publié, créneau ouvert accordé, échange accepté). Ce module compare le
// document `team` avant et après une sauvegarde (functions/api/store.js) et pousse
// exactement les notices nouvelles, à l'appareil que l'employé a lui-même activé
// (functions/api/employee/_push.js), plus un créneau ouvert nouvellement proposé à
// toute l'équipe. Jamais de nom ni de code dans le message.
//
// Échec doux : sans clé APNs, sans table, sans réseau, la sauvegarde du planning
// n'en sait rien. tools/planning-push-test.mjs.

import { apnsConfigured, sendApnsToTokens } from './_dispatch.js';

const FRESH_MS = 24 * 60 * 60 * 1000;   // une sauvegarde restaurée ne renvoie pas les vieilles notices
const MAX_EVENTS = 60;
const TYPES = new Set(['schedule-published', 'open-shift-approved', 'swap-approved']);

const planningOf = (doc) => (doc && typeof doc === 'object' && doc.planning && typeof doc.planning === 'object') ? doc.planning : {};
const list = (v) => (Array.isArray(v) ? v : []);
const DAY = /^\d{4}-\d{2}-\d{2}$/, HM = /^\d{2}:\d{2}$/;

/* Ce qui est nouveau entre deux versions du document `team`. Sans version
 * précédente, rien : une première sauvegarde n'est pas un évènement. */
export function planningEvents(before, after, now = Date.now()) {
  if (!before || !after) return [];
  const was = planningOf(before), is = planningOf(after);
  const seen = new Set([...list(was.notices), ...list(was.noticeArchive)].map((n) => String((n && n.id) || '')));
  const out = [];
  for (const n of list(is.notices)) {
    if (!n || !n.id || seen.has(String(n.id)) || !TYPES.has(String(n.type)) || !n.memberId) continue;
    const at = Date.parse(String(n.createdAt || ''));
    if (!(at > now - FRESH_MS)) continue;
    out.push({ id: String(n.id), memberId: String(n.memberId), type: String(n.type),
      day: DAY.test(String(n.day || '')) ? String(n.day) : '', otherDay: DAY.test(String(n.otherDay || '')) ? String(n.otherDay) : '' });
  }
  const opened = new Set(list(was.openShifts).map((s) => String((s && s.id) || '')));
  for (const s of list(is.openShifts)) {
    if (!s || !s.id || opened.has(String(s.id)) || s.status !== 'open') continue;
    out.push({ id: String(s.id), memberId: null, type: 'open-shift', day: DAY.test(String(s.day || '')) ? String(s.day) : '',
      start: HM.test(String(s.start || '')) ? String(s.start) : '', end: HM.test(String(s.end || '')) ? String(s.end) : '' });
  }
  return out.slice(0, MAX_EVENTS);
}

const DATE_LOCALE = { fr: 'fr-FR', en: 'en-GB', ar: 'ar-MA' };
function dayLabel(iso, lang) {
  if (!iso) return '';
  try { return new Intl.DateTimeFormat(DATE_LOCALE[lang] || 'fr-FR', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' }).format(new Date(iso + 'T12:00:00Z')); }
  catch (_) { return iso; }
}
const TEXT = {
  fr: {
    'schedule-published': ['Planning publié', (d) => 'Votre nouveau planning est disponible' + (d ? ', à partir du ' + d : '') + '.'],
    'open-shift-approved': ['Créneau accordé', (d) => 'Le créneau que vous avez demandé est à vous' + (d ? ', ' + d : '') + '.'],
    'swap-approved': ['Échange accepté', (d, o) => 'Votre échange est confirmé' + (d ? ' : vous travaillez ' + d : '') + (o ? ' au lieu du ' + o : '') + '.'],
    'open-shift': ['Créneau ouvert', (d, o, h) => 'Un créneau est à prendre' + (d ? ' ' + d : '') + (h ? ', ' + h : '') + '. Ouvrez l\'app pour le demander.'],
  },
  en: {
    'schedule-published': ['Schedule published', (d) => 'Your new schedule is ready' + (d ? ', from ' + d : '') + '.'],
    'open-shift-approved': ['Shift granted', (d) => 'The shift you asked for is yours' + (d ? ', ' + d : '') + '.'],
    'swap-approved': ['Swap accepted', (d, o) => 'Your swap is confirmed' + (d ? ': you work ' + d : '') + (o ? ' instead of ' + o : '') + '.'],
    'open-shift': ['Open shift', (d, o, h) => 'A shift is up for grabs' + (d ? ' ' + d : '') + (h ? ', ' + h : '') + '. Open the app to ask for it.'],
  },
  ar: {
    'schedule-published': ['تم نشر جدول العمل', (d) => 'جدول عملك الجديد جاهز' + (d ? '، ابتداءً من ' + d : '') + '.'],
    'open-shift-approved': ['تمت الموافقة على الفترة', (d) => 'الفترة التي طلبتها أصبحت لك' + (d ? '، ' + d : '') + '.'],
    'swap-approved': ['تم قبول التبديل', (d, o) => 'تم تأكيد التبديل' + (d ? '، ستعمل يوم ' + d : '') + (o ? ' بدل ' + o : '') + '.'],
    'open-shift': ['فترة متاحة', (d, o, h) => 'هناك فترة متاحة' + (d ? ' ' + d : '') + (h ? '، ' + h : '') + '. افتح التطبيق لطلبها.'],
  },
};
export function planningMessage(ev, lang) {
  const L = TEXT[lang] ? lang : 'fr';
  const t = TEXT[L][ev && ev.type] || TEXT[L]['schedule-published'];
  const hours = ev && ev.start && ev.end ? `${ev.start} à ${ev.end}`.replace(' à ', L === 'en' ? ' to ' : L === 'ar' ? ' إلى ' : ' à ') : '';
  return { title: t[0], body: t[1](dayLabel(ev && ev.day, L), dayLabel(ev && ev.otherDay, L), hours), data: { kiwi: { kind: 'planning', type: String((ev && ev.type) || '') } } };
}

/* Envoie. Ne lève jamais : la sauvegarde du planning est déjà faite. */
export async function planningPushes(env, merchant, before, after, now = Date.now()) {
  try {
    const events = planningEvents(before, after, now);
    if (!events.length) return { ok: true, sent: 0 };
    if (!apnsConfigured(env)) return { ok: true, sent: 0, skipped: 'gateway-unconfigured' };
    const all = (await env.DB.prepare("SELECT token, platform, employee_id, lang FROM push_tokens WHERE merchant = ? AND role = 'equipe' AND platform = 'ios'")
      .bind(merchant).all()).results || [];
    /* Seuls les membres de l'équipe telle qu'elle vient d'être sauvée : quelqu'un
       retiré de l'équipe ne reçoit plus rien, et son téléphone est oublié. */
    /* Un document sans liste d'équipe ne dit rien de qui est parti : on n'oublie
       alors personne. Est oublié celui qui était dans l'ancienne liste et n'est
       plus dans la nouvelle. */
    const ids = (doc) => (doc && Array.isArray(doc.members) ? new Set(doc.members.map((m) => String((m && m.id) || '')).filter(Boolean)) : null);
    const now_ = ids(after), was = ids(before);
    const rows = now_ ? all.filter((r) => now_.has(String(r.employee_id || ''))) : all.filter((r) => !!r.employee_id);
    const gone = now_ && was ? [...was].filter((id) => !now_.has(id)) : [];
    for (const id of gone) await env.DB.prepare("DELETE FROM push_tokens WHERE merchant = ? AND role = 'equipe' AND employee_id = ?").bind(merchant, id).run();
    let sent = 0;
    for (const ev of events) {
      const to = rows.filter((r) => ev.memberId ? String(r.employee_id || '') === ev.memberId : true);
      if (!to.length) continue;
      const res = await sendApnsToTokens(env, merchant, to, (t) => planningMessage(ev, String(t.lang || '')));
      sent += res.sent;
    }
    return { ok: true, sent };
  } catch (_) {
    return { ok: false, sent: 0 };
  }
}
