/* Kiwi AI · « combien je dois à Hicham pour ses heures sup ? » : ce qui dépasse 44 h dans la semaine (Code du travail, art. 184), au prix de l'article 201 :
 * 25 % de plus entre 6 h et 21 h, 50 % la nuit, et 50 % ou 100 % le jour de repos.
 *
 * La semaine va du lundi au dimanche. Les heures en trop sont d'abord celles du jour de repos, quand le planning le montre, puis les dernières de
 * la semaine ; moins d'une heure de trop dans la semaine, c'est l'horloge, pas une heure sup : elle se dit sans se compter. L'heure vaut le brut du mois divisé par 191. Quelqu'un payé à l'heure a déjà reçu l'heure simple : il ne manque que la majoration. */
import { add, list, dow, periodName } from './period.mjs';
import { r1, readPeriod, Ask } from './sales.mjs';
import { r2 } from './items.mjs';
import { folk } from './match.mjs';
import { wages } from './money.mjs';
import { rule } from './tax-ma.mjs';
import { crew, everyone, payOn } from './crew.mjs';

const WEEK = 44, NIGHT = 21 * 60, MORNING = 6 * 60, mins = (t) => { const [h, m] = String(t).split(':').map(Number); return h * 60 + (m || 0); };
const monday = (d) => add(d, -((dow(d) + 6) % 7));
/* Les `want` dernières minutes travaillées ce jour-là, jour et nuit séparés. Sans heure de sortie, on ne sait pas : null. */
export function tail(spans, want, hm) {
  const work = []; for (const s of [...spans].sort((a, b) => a.in - b.in)) { let from = s.in; for (const [x, y] of [...s.breaks].sort((a, b) => a[0] - b[0])) { if (x > from && y <= s.out) work.push([from, x]); from = Math.max(from, y); } if (s.out > from) work.push([from, s.out]); }
  if (!work.length) return null; let left = Math.round(want), night = 0, day = 0;
  for (const [x, y] of work.reverse()) { const end = mins(hm(y)), n = Math.min(left, Math.round((y - x) / 60000)); for (let i = 1; i <= n; i++) { const at = ((end - i) % 1440 + 1440) % 1440; if (at >= NIGHT || at < MORNING) night++; else day++; } left -= n; if (left <= 0) break; }
  return { day, night };
}
export async function extraHours(shop, a = {}, lang = 'fr') {
  const T = await shop.team(); if (!T.members.length) throw new Ask('no-team-yet', { hint: 'the owner has not added anyone in Equipe' });
  const p = readPeriod(shop, a.period, 'this_month'), to = p.to > shop.today ? shop.today : p.to, days = new Set(p.days || list(p.from, to)), C = await shop.punches();
  let people = (a.person ? crew(T, a.person) : everyone(T)).filter((m) => !m.until || m.until >= p.from).map((m) => payOn(m, to.slice(0, 7)));
  if (a.person) { const n = folk(a.person, people.map((m) => m.name)); if (!n.length) throw new Ask('person-unknown', { asked: a.person, team: people.map((m) => m.first) }); people = people.filter((m) => n.includes(m.name)); }
  const pay = new Map((await wages(shop, to.slice(0, 7))).rows.map((r) => [r.id, r])), H = rule('smig.heuresMois', to).value, rows = [], few = []; let clocked = false;
  for (const m of people) {
    const h = T.hours[m.id] || {}, S = T.shifts[m.id] || {}, /** @type {any} */ x = { extra: 0, day: 0, night: 0, restDay: 0, restNight: 0, blind: 0, seven: 0, few: 0, weeks: [] };
    for (let w = monday(p.from); w <= to; w = add(w, 7)) {
      const W = list(w, add(w, 6)).map((d) => ({ d, min: Math.round((Number(h[d]) || 0) * 60) })), sum = W.reduce((t, z) => t + z.min, 0); if (sum) clocked = true; let left = sum - WEEK * 60; if (left < 1) continue;
      const known = W.filter((z) => S[z.d] && !S[z.d].off).length >= 3, rest = (z) => known && (!S[z.d] || S[z.d].off), take = [];
      for (const z of [...W.filter((q) => q.min && rest(q)), ...W.filter((q) => q.min && !rest(q)).reverse()]) { const n = Math.min(left, z.min); if (n <= 0) break; take.push({ ...z, n, rest: rest(z) }); left -= n; }
      const mine = take.filter((z) => days.has(z.d)), got = mine.reduce((t, z) => t + z.n, 0); if (!got) continue; if (sum - WEEK * 60 < 60) { x.few += got; continue; }
      for (const z of mine) { const s = tail(C.spans(m.id, z.d), z.n, shop.hm) || { day: z.n, night: 0, blind: z.n }; const part = s.day + s.night || 1, k = z.n / part; x[z.rest ? 'restDay' : 'day'] += s.day * k; x[z.rest ? 'restNight' : 'night'] += s.night * k; x.blind += s.blind || 0; }
      x.extra += got; if (!known && W.every((z) => z.min)) x.seven++; x.weeks.push({ from: w, to: add(w, 6), worked_hours: r1(sum / 60), extra_hours: r1(got / 60) });
    }
    const w = pay.get(m.id), rate = w ? w.grossCents / 100 / (m.hourly && !(m.pay > 0) && w.hours ? w.hours : H) : 0, plain = m.hourly && !(m.pay > 0) ? 1 : 0;
    if (!x.extra) { if (x.few) few.push({ name: m.name, minutes: Math.round(x.few) }); continue; }
    rows.push({ name: m.name, job: m.job || undefined, extra_hours: r1(x.extra / 60), ...(x.night >= 3 ? { at_night: r1(x.night / 60) } : {}), ...(x.restDay >= 3 ? { on_the_rest_day: r1(x.restDay / 60) } : {}), ...(x.restNight >= 3 ? { on_the_rest_day_at_night: r1(x.restNight / 60) } : {}), ...(rate ? { hourly_gross: r2(rate), to_add_gross: r2(rate * (x.day * (1.25 - plain) + x.night * (1.5 - plain) + x.restDay * (1.5 - plain) + x.restNight * (2 - plain)) / 60), ...(plain ? { plain_hour_already_paid: true } : {}) } : { pay: 'no salary entered' }), ...(x.blind ? { clock_out_missing: true } : {}), ...(x.seven ? { weeks_without_a_rest_day: x.seven } : {}), weeks: x.weeks });
  }
  if (!clocked && !Object.values(T.hours).some((z) => Object.keys(z || {}).length)) throw new Ask('no-hours-yet');
  rows.sort((x, y) => y.extra_hours - x.extra_hours);
  const total = rows.reduce((t, /** @type {any} */ x) => t + (x.to_add_gross || 0), 0);
  const facts = { period: periodName(p, shop.today, lang), legal_week_hours: WEEK, ...(a.person ? { person: people[0].name } : {}), people: rows, ...(few.length ? { only_a_few_minutes: few } : {}), ...(total ? { total_to_add_gross: r2(total) } : {}), overtime_rule: 'above 44 hours in a week, Monday to Sunday: gross monthly pay / 191 for one hour, +25% by day (6:00 to 21:00), +50% at night, +50% by day and +100% at night on the weekly rest day (labour code, articles 184 and 201). A week with less than one hour over is left out. Gross, paid with the month’s salary, and declared to the CNSS with it.' };
  return { facts, card: facts.people.length ? { type: 'extra', title: facts.period, hero: facts.total_to_add_gross || 0, rows: facts.people.map((/** @type {any} */ x) => ({ name: x.name, job: x.job, hours: x.extra_hours, night: x.at_night || 0, rest: r1((x.on_the_rest_day || 0) + (x.on_the_rest_day_at_night || 0)), amount: x.to_add_gross || 0 })) } : null };
}
