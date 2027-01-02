/* Dépenses · une période au choix, pour un supermarché (Ayoub, TALIBI's MARKET,
 * 2 janvier 2027). La page s'ouvre toujours sur le mois ; ici on peut demander
 * aujourd'hui, sept jours, ou deux dates. Rien n'est gardé : un rechargement ou
 * un aller-retour vers une autre page ramène le mois.
 * Les mêmes lignes que le mois (engine.js › spentRows), coupées aux deux dates. */
import * as E from './engine.js?v=19';
import { lang } from './strings.js?v=13';

const W = {
  fr: { aria: 'Période', month: 'Mois', day: 'Aujourd’hui', week: '7 jours', dates: 'Dates', from: 'Du', to: 'Au', top: '{cat} pèse {pct} % de vos dépenses sur ces dates.', noIn: 'Aucune vente enregistrée sur ces dates.', tag: 'fr-FR' },
  en: { aria: 'Period', month: 'Month', day: 'Today', week: '7 days', dates: 'Dates', from: 'From', to: 'To', top: '{cat} makes up {pct}% of your expenses on these dates.', noIn: 'No sales recorded on these dates.', tag: 'en-GB' },
  ar: { aria: 'الفترة', month: 'الشهر', day: 'اليوم', week: '7 أيام', dates: 'تواريخ', from: 'من', to: 'إلى', top: '{cat} تمثل {pct}% من مصاريفك في هذه التواريخ.', noIn: 'لا مبيعات مسجلة في هذه التواريخ.', tag: 'ar-MA-u-nu-latn' },
};
const w = () => W[lang()] || W.fr;
const DAY = 864e5, MAX = 366;
const isDay = (d) => /^\d{4}-\d\d-\d\d$/.test(d || '') && !Number.isNaN(Date.parse(d + 'T00:00:00Z'));
export const shiftDay = (day, by) => new Date(Date.parse(day + 'T00:00:00Z') + by * DAY).toISOString().slice(0, 10);

/* Deux dates utilisables : dans l'ordre, jamais demain, un an au plus. */
export function clean(from, to, today) {
  let a = isDay(from) ? from : today, b = isDay(to) ? to : today;
  if (a > b) [a, b] = [b, a];
  if (b > today) b = today;
  if (a > b) a = b;
  if (shiftDay(a, MAX - 1) < b) a = shiftDay(b, 1 - MAX);
  return { from: a, to: b };
}
export function pick(kind, today, month) {
  if (kind === 'day') return { kind, from: today, to: today };
  if (kind === 'week') return { kind, from: shiftDay(today, -6), to: today };
  if (kind === 'dates') return { kind, ...clean(month + '-01', today.slice(0, 7) === month ? today : shiftDay(shiftDay(month + '-28', 4).slice(0, 7) + '-01', -1), today) };
  return null;
}
export function monthsOf(r) {
  const out = [];
  for (let m = r.from.slice(0, 7); m <= r.to.slice(0, 7); m = shiftDay(m + '-28', 4).slice(0, 7)) out.push(m);
  return out;
}
export const daysOf = (r) => { const out = []; for (let d = r.from; d <= r.to; d = shiftDay(d, 1)) out.push(d); return out; };

/* La même forme que engine.js › monthView, sans les charges fixes : elles sont au mois. */
export function rangeView(r, { expenses, parts }) {
  const all = (k) => parts.flatMap((p) => (p && p[k]) || []), inside = (d) => typeof d === 'string' && d >= r.from && d <= r.to;
  const rows = E.spentRows({ expenses, cashOuts: all('cashOuts'), stockPayments: all('stockPayments'), staff: [...new Set(all('staff'))] }).filter((x) => inside(x.date))
    .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : (b.updatedAt || 0) - (a.updatedAt || 0)));
  const inCents = all('salesDays').filter((d) => d && inside(d.day)).reduce((s, d) => s + Math.round(Number(d.salesCents) || 0), 0);
  const cats = new Map(), per = new Map();
  rows.forEach((x) => {
    const c = cats.get(x.category) || { category: x.category, cents: 0, count: 0 };
    c.cents += x.amountCents; c.count += 1; cats.set(x.category, c);
    per.set(x.date, (per.get(x.date) || 0) + x.amountCents);
  });
  const outCents = rows.reduce((s, x) => s + x.amountCents, 0), t = w();
  return { inCents, outCents, leftCents: inCents - outCents, byCategory: [...cats.values()].sort((a, b) => b.cents - a.cents), byDay: daysOf(r).map((day) => ({ day, outCents: per.get(day) || 0 })), rows, fixed: null, words: { top: t.top, noIn: t.noIn } };
}

const utc = (d) => Date.parse(d + 'T00:00:00Z');
const say = (d, o) => new Intl.DateTimeFormat(w().tag, { timeZone: 'UTC', ...o }).format(utc(d));
export function label(r) {
  const o = { day: 'numeric', month: 'long', year: 'numeric' };
  return r.from === r.to ? say(r.from, { weekday: 'long', ...o }) : `${w().from} ${say(r.from, { day: 'numeric', month: 'long', ...(r.from.slice(0, 4) === r.to.slice(0, 4) ? {} : { year: 'numeric' }) })} ${w().to.toLowerCase()} ${say(r.to, o)}`;
}
/* Trois repères sous le graphique : le premier jour, le milieu, le dernier. */
export const axis = (r) => { const d = daysOf(r), o = { day: 'numeric', month: 'short' }; return [...new Set([d[0], d[Math.floor((d.length - 1) / 2)], d[d.length - 1]])].map((x) => say(x, o)); };

/* Ce que la barre ajoute au mois : la période, et les deux dates quand on les choisit. */
export function barHtml(r, today) {
  const t = w(), on = r ? r.kind : 'month', f = (k, v) => `<label class="xp-date"><span>${t[k]}</span><input type="date" data-xp-${k} value="${v}" max="${today}"></label>`;
  return `<div data-kpg-lens role="group" aria-label="${t.aria}">${['month', 'day', 'week', 'dates'].map((k) => `<button type="button" data-kpg-item data-xp-period="${k}" class="${on === k ? 'on' : ''}" aria-pressed="${on === k}">${t[k]}</button>`).join('')}</div>${on === 'dates' ? f('from', r.from) + f('to', r.to) : ''}`;
}
