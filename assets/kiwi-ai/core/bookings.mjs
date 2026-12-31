/* Kiwi AI · les réservations : combien ce soir, demain, ce jour-là, pour combien de personnes, et la prochaine.
 * Le même compte que l'accueil et la page Réservations (assets/reservations.js) : ni annulée, ni absente ; ce soir, à partir de 17 h,
 * celles qui ne sont pas finies. Le nom des clients ne va que sur la fiche, jamais dans les faits que lit un modèle. */
import { add, dow, DAYS } from './period.mjs';
import { readPeriod, Ask } from './sales.mjs';

const TAKES = /^(?:restaurant|cafe|coffee|pizzeria|fastfood|spa|coiffure|gym)$/, OPEN = /^(?:requested|confirmed|checked_in)$/, PART = { evening: (h) => h >= 17 || h < 5, midday: (h) => h >= 11 && h < 17 };
export async function bookings(shop, a = {}, card, lang = 'fr') {
  if (/^(?:hotel|riad)$/.test(shop.type || '')) throw new Ask('stays-on-their-page');
  const D = (await shop.doc('reservations')) || {}, at = new Map((Array.isArray(D.resources) ? D.resources : []).map((x) => [String(x.id), String(x.name || '').trim()]));
  const all = (Array.isArray(D.bookings) ? D.bookings : []).filter((b) => b && Number(b.startAt) > 0).map((b) => ({ status: b.status, from: Number(b.startAt), to: Number(b.endAt) || Number(b.startAt), day: shop.businessDay(Number(b.startAt)), at: shop.hm(Number(b.startAt)), guests: Math.max(1, Number(b.partySize) || 1), table: at.get(String(b.resourceId)) || '', client: String((b.customer || {}).name || '').trim() })).sort((x, y) => x.from - y.from);
  if (!all.length && (shop.flags || {}).reservations === false) throw new Ask('bookings-not-on'); if (!all.length) throw new Ask('no-bookings-yet', TAKES.test(shop.type || '') ? { page: true } : {});
  const p = a.day ? readPeriod(shop, a.day, 'today', { whole: true }) : null, part = PART[a.part] ? a.part : null, today = !!p && p.from === shop.today && p.to === shop.today || !p && !!part, from = p ? p.from : today ? shop.today : null, to = p ? p.to : from;
  const past = !!from && to < shop.today, inside = all.filter((b) => (!from || b.day >= from && b.day <= to) && (!part || PART[part](+b.at.slice(0, 2))));
  const L = past ? inside.filter((b) => !/^(?:no_show|cancelled)$/.test(b.status)) : inside.filter((b) => OPEN.test(b.status) && (from && !(today && part) || b.to >= shop.now)), done = !past && from && from <= shop.today && !part ? inside.filter((b) => b.status === 'completed').length : 0, absent = past ? inside.filter((b) => b.status === 'no_show').length : 0, off = from ? inside.filter((b) => b.status === 'cancelled').length : 0;
  const next = past ? null : L.find((b) => b.from >= shop.now), later = !L.length && !past ? all.find((b) => OPEN.test(b.status) && b.from >= shop.now) : null, guests = L.reduce((t, b) => t + b.guests, 0), one = from && from === to, wait = L.filter((b) => b.status === 'requested').length, say = (b) => ({ ...(b.day !== shop.today ? { day: b.day, weekday: DAYS[lang === 'dj' ? 'ar' : lang === 'az' ? 'fr' : lang][dow(b.day)] } : { today: true }), at: b.at, guests: b.guests });
  const when = !from ? 'coming' : today ? (part === 'evening' ? 'tonight' : 'today') : past ? 'past' : from === add(shop.today, 1) && one ? 'tomorrow' : 'ahead';
  return {
    facts: { when, ...(from ? { day: from, ...(one ? {} : { until: to }) } : {}), ...(part ? { part } : {}), bookings: L.length, guests, ...(wait ? { to_confirm: wait } : {}), ...(done ? { done } : {}), ...(absent ? { did_not_come: absent } : {}), ...(off ? { cancelled: off } : {}), ...(next ? { next: { ...say(next), first: next === L[0] && !done } } : {}), ...(later ? { next_one: say(later) } : {}), list: L.slice(0, 12).map((b) => ({ day: b.day, at: b.at, guests: b.guests, table: b.table })) },
    card: L.length ? card({ hero: L.length, when, day: one ? from : null, booked: L.slice(0, 40).map((b) => ({ client: b.client, at: b.at, ...(one ? {} : { day: b.day }), guests: b.guests, table: b.table, wait: b.status === 'requested' })) }) : null,
  };
}
