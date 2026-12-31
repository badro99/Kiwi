/* Kiwi AI · la boutique elle-même : qui y travaille, qui est là, la carte, les horaires, la formule,
 * et ce qu'il devrait y avoir dans la caisse. Jamais un code, un téléphone ni un prix d'abonnement. */
import { add, dow, span, DAYS, periodName } from './period.mjs';
import { mad, oneOf, readPeriod, Ask, fold } from './sales.mjs';
import { crew } from './crew.mjs';
import { goods } from './items.mjs';
import { bookings } from './bookings.mjs';
import { closing, counting } from './till.mjs';

const WD = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'], HM = /^([01]\d|2[0-4]):[0-5]\d$/;
export const PLANS = { basic: 'Kiwi Basic', plus: 'Kiwi Plus', pro: 'Kiwi Pro', ultra: 'Kiwi Ultra', ultimate: 'Kiwi Ultimate' };
export const INFO = ['staff', 'on_shift', 'menu', 'hours', 'plan', 'drawer', 'tables', 'bookings'];

/* Les horaires d'un jour, comme la page publique les lit (functions/api/booking.js › periodsFor). */
export function openOn(H, day) {
  const d = (H.week || {})[WD[dow(day)]] || {}, x = (H.exceptions || []).filter((e) => e && e.from <= day && e.to >= day).sort((a, b) => (a.from < b.from ? 1 : -1))[0];
  const P = (x ? (x.kind === 'hours' ? x.periods : []) : d.open === false ? [] : d.periods) || [];
  return { periods: P.filter((p) => p && HM.test(p.from) && HM.test(p.to)).map((p) => ({ from: p.from, to: p.to })), special: x ? String(x.label || '').slice(0, 60) || (x.kind === 'hours' ? 'special hours' : 'closed') : null };
}
/* « dimanche » parle du prochain : un jour déjà passé avance jusqu'au même jour de la semaine qui vient. */
export function dayOf(shop, text) {
  const w = fold(text || ''); if (!w || w === 'today') return shop.today;
  let i = -1; for (const l of Object.values(DAYS)) { const k = l.findIndex((x) => fold(x) === w); if (k >= 0) i = k; }
  if (i < 0) { try { const d = readPeriod(shop, text).from; if (d >= shop.today) return d; if (span(d, shop.today) > 14) return d; i = dow(d); } catch (_) { return shop.today; } }
  return add(shop.today, (i - dow(shop.today) + 7) % 7);
}
const min = (t) => +t.slice(0, 2) * 60 + +t.slice(3);
const live = (m, today) => (!m.until || m.until >= today) && (!m.from || m.from <= today);

/* « Imane travaille aujourd'hui ? » : elle seule, ce jour-là. Pointée, prévue, ou ni l'un ni l'autre. */
async function onDuty(shop, a, T, M, day, lang) {
  const L = crew(T, a.person).filter((m) => M.includes(m)), who = oneOf(a.person, L.map((m) => m.name), 'person', () => new Ask('person-unknown', { asked: a.person, team: M.map((m) => m.first) })), m = L.find((x) => x.name === who), today = day === shop.today;
  const C = day <= shop.today ? await shop.punches() : null, at = C ? C.at(m.id, day) : null, now = today ? (await shop.onShift()).rows.find((r) => r.id === m.id) : null, s = (T.shifts[m.id] || {})[day], plan = s && !s.off && HM.test(s.start) && HM.test(s.end) ? { from: s.start, to: s.end } : null;
  return { facts: { person: m.name, day, weekday: DAYS[lang][dow(day)], when: today ? 'today' : day < shop.today ? 'past' : 'ahead', ...(now ? { working_since: shop.hm(now.since), ...(now.paused ? { on_break: true } : {}) } : at ? { came_at: at } : {}), ...(plan ? { planned: plan } : {}), ...(!now && !at && !plan ? { nothing: M.some((x) => (T.shifts[x.id] || {})[day]) || (C && M.some((x) => C.at(x.id, day))) ? 'not scheduled, did not clock in' : 'no schedule and no clock-in that day' } : {}) }, card: null };
}
/* Les tables assises en ce moment. */
async function seated(shop, card) {
  const L = shop.tables ? await shop.tables() : null; if (!L) throw new Ask('no-tables-here'); const rows = L.map((t) => ({ table: t.no, since: shop.hm(t.since), minutes: Math.max(0, Math.round((shop.now - t.since) / 6e4)), ordered: Math.round(t.total) }));
  return { facts: { tables_occupied: rows.length, now: shop.hm(shop.now), ...(rows.length ? { ordered_so_far: rows.reduce((t, r) => t + r.ordered, 0), longest: rows[0], list: rows.slice(0, 20) } : {}) }, card: rows.length ? card({ hero: rows.length, tables: rows.slice(0, 40) }) : null };
}
export async function shopInfo(shop, a = {}, lang = 'fr') {
  const what = INFO.includes(a.what) ? a.what : 'staff', card = (x) => ({ type: 'shop', kind: what, ...x });
  if (what === 'plan') { const p = PLANS[String(shop.plan || '').toLowerCase()] || PLANS.basic; return { facts: { plan: p }, card: null }; }
  if (what === 'tables') return seated(shop, card); if (what === 'bookings') return bookings(shop, a, card, lang);
  if (what === 'staff' || what === 'on_shift') {
    const T = await shop.team(), M = T.members.filter((m) => live(m, shop.today)); if (!M.length) throw new Ask('no-team-yet');
    if (what === 'staff') { const rows = M.map((m) => ({ name: m.name, job: m.job })); return { facts: { people: M.length, team: rows }, card: card({ hero: M.length, rows: rows.map((r) => ({ name: r.name, sub: r.job })) }) }; }
    /* Ceux que le planning du jour ne porte pas, et qui ne sont pas venus quand même ; un jour sans planning n'en dit rien. */
    const away = (P, here = []) => { const off = P.length ? M.filter((m) => !P.some((x) => x.name === m.name) && !here.some((x) => x.name === m.name)).map((m) => m.name) : null; return off ? { not_planned: off } : {}; };
    /* Un autre jour qu'aujourd'hui : le planning, s'il est rempli dans Équipe. */
    const day = a.day ? readPeriod(shop, a.day).from : shop.today; if (a.person) return onDuty(shop, a, T, M, day, lang); const C0 = day <= shop.today ? await shop.punches() : null, came = C0 ? M.map((m) => ({ name: m.name, job: m.job, at: C0.at(m.id, day) })).filter((x) => x.at).sort((x, y) => (x.at < y.at ? -1 : 1)) : [];
    if (day < shop.today && came.length) return { facts: { day, weekday: DAYS[lang][dow(day)], period: periodName({ from: day, to: day }, shop.today, lang), people: came.length, came: came.map(({ name, at }) => ({ name, at })) }, card: card({ hero: came.length, day, rows: came.map((x) => ({ name: x.name, sub: x.job, since: x.at })) }) };
    if (day !== shop.today) {
      const rows = M.map((m) => ({ m, s: (T.shifts[m.id] || {})[day] })).filter(({ s }) => s && !s.off && HM.test(s.start) && HM.test(s.end)).sort((x, y) => (x.s.start < y.s.start ? -1 : 1)).map(({ m, s }) => ({ name: m.name, from: s.start, to: s.end })), filled = M.some((m) => Object.keys(T.shifts[m.id] || {}).some((k) => k >= day));
      return { facts: { day, weekday: DAYS[lang][dow(day)], planned: rows, ...(rows.length ? {} : { note: filled ? 'nobody is on the schedule that day' : 'the schedule is not filled in for that day' }), ...away(rows) }, card: rows.length ? card({ hero: rows.length, rows, day }) : null };
    }
    const C = await shop.onShift(), who = (id) => M.find((m) => m.id === id), here = C.rows.map((r) => ({ m: who(r.id), r })).filter((x) => x.m).sort((x, y) => x.r.since - y.r.since).map(({ m, r }) => ({ name: m.name, job: m.job, since: shop.hm(r.since), ...(r.paused ? { on_break: true } : {}) }));
    const plan = M.map((m) => ({ m, s: (T.shifts[m.id] || {})[shop.today] })).filter(({ s }) => s && !s.off && HM.test(s.start) && HM.test(s.end)).sort((x, y) => (x.s.start < y.s.start ? -1 : 1)).map(({ m, s }) => ({ name: m.name, from: s.start, to: s.end }));
    if (!C.used && !plan.length) throw new Ask('no-clock-yet');
    return { facts: { now: shop.hm(shop.now), period: periodName({ from: day, to: day }, shop.today, lang), people: here.length, on_shift: here, ...(came.length ? { came: came.map(({ name, at }) => ({ name, at })) } : {}), ...(plan.length ? { planned_today: plan } : {}), ...away(plan, here), ...(C.used ? {} : { none: 'nobody clocks in with Kiwi' }) }, card: card({ hero: here.length, rows: here.length ? here.map((x) => ({ name: x.name, sub: x.job, since: x.since, paused: !!x.on_break })) : plan.map((x) => ({ name: x.name, from: x.from, to: x.to })) }) };
  }
  if (what === 'menu') {
    const L = (await goods(shop)).filter((x) => x.name && x.price > 0); if (!L.length) throw new Ask('no-items-yet');
    const by = new Map(); for (const x of L) by.set(x.cat, [...(by.get(x.cat) || []), x]);
    const cats = [...by].map(([name, l]) => ({ name, items: l.length, from: Math.min(...l.map((x) => x.price)), to: Math.max(...l.map((x) => x.price)) })).sort((x, y) => y.items - x.items), hidden = L.filter((x) => !x.on).length;
    return { facts: { items: L.length, ...(L.every((x) => x.from === 'catalog') ? { catalogue: true } : {}), ...(hidden ? { hidden_right_now: hidden } : {}), categories: cats.slice(0, 12), ...(L.length <= 40 ? { list: L.map((x) => ({ item: x.name, price: x.price })) } : {}) }, card: card({ hero: L.length, retail: L.every((x) => x.from === 'catalog'), cats: cats.slice(0, 12).map((c) => ({ name: c.name, items: by.get(c.name).slice(0, 30).map((x) => ({ name: x.name, price: x.price, on: x.on })) })) }) };
  }
  if (what === 'hours') {
    const H = (await shop.doc('hours')) || {}, week = WD.map((k, i) => ({ i, ...openOn({ week: H.week }, add('2026-11-01', i)) })); if (!week.some((w) => w.periods.length)) throw new Ask('no-hours-yet');
    const whole = a.day === 'week', day = whole ? shop.today : dayOf(shop, a.day);
    const o = openOn(H, day), m = shop.hour * 60 + shop.minute, on = day === shop.today && o.periods.find((p) => m >= min(p.from) && m < min(p.to) + (min(p.to) <= min(p.from) ? 1440 : 0)), next = day === shop.today && o.periods.find((p) => min(p.from) > m);
    const days = [1, 2, 3, 4, 5, 6, 0].map((i) => ({ weekday: DAYS[lang][i], periods: week[i].periods }));
    return { facts: { ...(whole ? { whole_week: true } : {}), day, weekday: DAYS[lang][dow(day)], ...(day === shop.today ? { today: true, open_now: !!on, ...(on ? { closes_at: on.to } : next ? { opens_at: next.from } : {}) } : {}), open_that_day: o.periods.length > 0, periods: o.periods, ...(o.special ? { special: o.special } : {}), week: days }, card: card({ day: DAYS[lang][dow(day)], week: days }) };
  }
  const D = await shop.drawer(); if (!D.length) throw new Ask('no-drawer-yet');
  if (a.day) return closing(shop, D, a.day === 'last' ? null : readPeriod(shop, a.day).from, lang, card);
  /* Une session par caisse : la dernière de chacune. Ouverte : fond + espèces encaissées + entrées - sorties, écarts signés compris (functions/api/cash-sessions.js). */
  const last = new Map(); for (const e of D) last.set(e.terminal_id, e.session_id);
  const S = [...last].map(([t, id]) => D.filter((e) => e.terminal_id === t && e.session_id === id)), open = S.filter((l) => l[0].event_type === 'open' && !l.some((e) => e.event_type === 'close') && l[0].occurred_ts > shop.now - 36 * 36e5);
  if (open.length) {
    const c = (v) => Number(v) || 0, all = open.flat(), of = (k, f) => all.filter((e) => e.event_type === k).reduce((t, e) => t + f(e), 0), since = Math.min(...open.map((l) => l[0].occurred_ts)), cash = await shop.cashSince(since);
    const float = of('open', (e) => c(e.expected_cents != null ? e.expected_cents : e.counted_cents)), into = of('movement', (e) => (e.movement_kind === 'in' ? c(e.movement_amount_cents) : 0)), out = of('movement', (e) => (e.movement_kind === 'out' ? c(e.movement_amount_cents) : 0)), gap = of('handover', (e) => c(e.gap_cents)), total = float + cash.sales + cash.tips - cash.refunds + into - out + gap;
    const f = { open: true, open_drawers: open.length, since: shop.hm(since), since_day: shop.businessDay(since), opening_float: mad(float), cash_sales: mad(cash.sales), ...(cash.tips ? { cash_tips: mad(cash.tips) } : {}), ...(cash.refunds ? { cash_refunds: mad(cash.refunds) } : {}), ...(into ? { cash_put_in: mad(into) } : {}), ...(out ? { cash_taken_out: mad(out) } : {}), ...(gap ? { handover_difference: mad(gap) } : {}), should_hold: mad(total) };
    return { facts: f, card: card({ hero: f.should_hold, since: f.since, rows: [{ key: 'float', value: f.opening_float }, { key: 'cashSales', value: f.cash_sales }, { key: 'cashTips', value: f.cash_tips }, { key: 'cashIn', value: f.cash_put_in }, { key: 'cashOut', value: f.cash_taken_out ? -f.cash_taken_out : null }, { key: 'refunded', value: f.cash_refunds ? -f.cash_refunds : null }, { key: 'handover', value: f.handover_difference }].filter((r) => r.value != null) }) };
  }
  const z = D.filter((e) => e.event_type === 'close').pop(); if (!z) throw new Ask('no-drawer-yet');
  const f = { open: false, closed_day: shop.businessDay(z.occurred_ts), closed_at: shop.hm(z.occurred_ts), ...(z.counted_cents != null ? { counted: mad(z.counted_cents) } : {}), ...(z.gap_cents != null ? { difference: mad(z.gap_cents) } : {}) };
  return { facts: f, card: card({ hero: f.counted ?? null, closed: counting(f.closed_day, f.closed_at, shop.cutoff), at: f.closed_at, rows: f.difference != null ? [{ key: 'difference', value: f.difference }] : [] }) };
}
