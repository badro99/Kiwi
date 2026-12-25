/* Kiwi AI · « qui est arrivé en retard cette semaine ? » : le planning d'Équipe contre le premier pointage de la journée.
 *
 * Un retard se compte, il ne se juge pas. Sans planning, Kiwi ne devine pas l'heure prévue : il le dit. Quelqu'un qui ne pointe
 * jamais n'est pas « absent » : c'est le pointage qui manque. */
import { add, list, periodName } from './period.mjs';
import { readPeriod, Ask } from './sales.mjs';
import { folk } from './match.mjs';
import { crew, everyone } from './crew.mjs';

export const GRACE = 5;   // minutes : pointer à 9 h 04 pour 9 h, c'est être à l'heure
const mins = (t) => { const [h, m] = String(t).split(':').map(Number); return h * 60 + (m || 0); };
export async function punctual(shop, a = {}, lang = 'fr') {
  const T = await shop.team(); if (!T.members.length) throw new Ask('no-team-yet', { hint: 'the owner has not added anyone in Equipe' });
  const p = readPeriod(shop, a.period, 'this_week'), to = p.to > shop.today ? shop.today : p.to, days = (p.days || list(p.from, to)).filter((d) => d <= shop.today), C = await shop.punches(), now = mins(shop.hm(shop.now));
  let people = (a.person ? crew(T, a.person) : everyone(T)).filter((m) => !m.until || m.until >= p.from);
  if (a.person) { const n = folk(a.person, people.map((m) => m.name)); if (!n.length) throw new Ask('person-unknown', { asked: a.person, team: people.map((m) => m.first) }); people = people.filter((m) => n.includes(m.name)); }
  const month = list(add(shop.today, -30), shop.today), silent = [], rows = [], filled = days.filter((d) => T.members.some((m) => (T.shifts[m.id] || {})[d])).length; let planned = 0;
  for (const m of people) {
    const S = T.shifts[m.id] || {}, plan = days.filter((d) => S[d] && !S[d].off && /^\d\d:\d\d$/.test(S[d].start)); if (!plan.length) continue;
    /* Aujourd'hui : une journée qui n'a pas commencé ne compte pas encore. */
    const due = plan.filter((d) => d < shop.today || mins(S[d].start) + GRACE < now); planned += due.length; if (!due.length) continue;
    if (!month.some((d) => C.at(m.id, d))) { silent.push(m.name); continue; }
    const L = due.map((d) => ({ date: d, planned: S[d].start, came: C.at(m.id, d) })), late = L.filter((x) => x.came).map((x) => ({ ...x, minutes: mins(x.came) - mins(x.planned) })).filter((x) => x.minutes > GRACE), away = L.filter((x) => !x.came && x.date < shop.today).map((x) => x.date), missing = L.find((x) => !x.came && x.date === shop.today);
    rows.push({ name: m.name, job: m.job || undefined, planned_days: due.length, times_late: late.length, minutes_late: late.reduce((t, x) => t + x.minutes, 0), ...(late.length ? { longest: [...late].sort((x, y) => y.minutes - x.minutes)[0], late_days: late.slice(-10) } : {}), ...(away.length ? { absent: away } : {}), ...(missing ? { not_clocked_in_today: missing.planned } : {}) });
  }
  rows.sort((x, y) => y.times_late - x.times_late || y.minutes_late - x.minutes_late || (y.absent || []).length - (x.absent || []).length);
  const facts = { period: periodName(p, shop.today, lang), planned_starts: planned, days_with_a_schedule: filled, days_asked: days.length, late_after_minutes: GRACE, people: rows, ...(silent.length ? { never_clocks_in: silent } : {}), ...(planned ? {} : { schedule: 'empty for this period, so nobody can be called late' }) };
  return { facts, card: rows.length ? { type: 'late', title: facts.period, rows: rows.map((x) => ({ name: x.name, job: x.job, late: x.times_late, minutes: x.minutes_late, absent: (x.absent || []).length, planned: x.planned_days })) } : null };
}
