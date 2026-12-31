/* Kiwi AI · demain : ce qu'on devrait vendre, l'objectif, où on en est.
 *
 * Une prévision honnête : la médiane des mêmes jours des huit dernières semaines (une panne ou un
 * samedi raté ne la tire pas), corrigée par le rythme du dernier mois, Ramadan et les fêtes, avec
 * une fourchette tirée des écarts passés. */
import { add, list, dow, monthEnd, addMonth, periodName, monthName, DAYS } from './period.mjs';
import { mad, r1, net, roll, group, tot, readPeriod, vatOf, Ask } from './sales.mjs';

const med = (a) => { const s = [...a].sort((x, y) => x - y), n = s.length; return n ? (n % 2 ? s[n >> 1] : (s[n / 2 - 1] + s[n / 2]) / 2) : 0; };
export async function daily(shop, back = 420) { const first = await shop.firstDay(); if (!first) throw new Ask('no-sales-yet'); const from = [add(shop.today, -back), first].sort().pop(), m = roll(await shop.tickets({ from, to: shop.today }), (r) => r.day); return { first, from, day: new Map([...m].map(([d, x]) => [d, net(x)])) }; }

/* Le modèle : rend, pour une journée, { v, lo, hi } en centimes. */
export async function model(shop) {
  const /** @type {any} */ { day, from, first } = await daily(shop), F = shop.calendar.features, past = list(from, add(shop.today, -1)).filter((d) => (day.get(d) || 0) > 0), plain = past.filter((d) => { const f = F(d); return !f.ramadan && !f.eid; }), open = Array(7).fill(0), seen = Array(7).fill(0);
  for (const d of list([add(shop.today, -56), from].sort().pop(), add(shop.today, -1))) { seen[dow(d)]++; if (day.get(d) > 0) open[dow(d)]++; }
  const same = (w, n = 8) => plain.filter((d) => dow(d) === w).slice(-n), base = [0, 1, 2, 3, 4, 5, 6].map((w) => med(same(w).map((d) => day.get(d))));
  const sum = (a, b) => plain.filter((d) => d >= add(shop.today, -a) && d < add(shop.today, -b)).map((d) => day.get(d) / (base[dow(d)] || 1)), trend = Math.max(0.85, Math.min(1.15, med(sum(21, 0)) || 1));
  const err = base.map((b, w) => { const x = same(w, 12).map((d) => Math.abs(day.get(d) / (b * trend || 1) - 1)); return Math.max(0.08, Math.min(0.4, med(x) * 1.6 || 0.2)); });
  const ram = past.filter((d) => F(d).ramadan), ramF = ram.length > 6 ? (() => { const b0 = add(ram[0], -30), before = plain.filter((d) => d >= b0 && d < ram[0]); return before.length > 6 ? (ram.reduce((t, d) => t + day.get(d), 0) / ram.length) / (before.reduce((t, d) => t + day.get(d), 0) / before.length) : 0.75; })() : 0.75;
  const eid = past.filter((d) => F(d).eid), hol = past.filter((d) => F(d).holiday && !F(d).eid && base[dow(d)]), holF = hol.length >= 3 ? Math.max(0.5, Math.min(1.5, med(hol.map((d) => day.get(d) / base[dow(d)])))) : 1;
  /* la saison : le même mois de l'an dernier contre la période équivalente, quand on l'a */
  const at = (d) => { const w = dow(d), f = F(d), shut = seen[w] >= 3 && open[w] === 0; let v = shut ? 0 : base[w] * trend, why = []; if (f.ramadan) { v *= ramF; why.push('ramadan'); } else if (f.eid) { v *= eid.length ? 0.6 : 0.5; why.push('eid'); } else if (f.holiday) { v *= holF; why.push('public_holiday'); } return { v, lo: v * (1 - err[w]), hi: v * (1 + err[w]), why, shut }; };
  return { at, day, trend, from, first, base };
}
export async function forecast(shop, a = {}, lang = 'fr') {
  const p = readPeriod(shop, a.period, 'tomorrow', { whole: true }), M = await model(shop), days = (p.days || list(p.from, p.to)).filter((d) => d >= shop.today), done = p.from < shop.today ? list(p.from, add(shop.today, -1)).reduce((t, d) => t + (M.day.get(d) || 0), 0) : 0; if (!days.length) throw new Ask('past-period', { hint: 'use the sales tool' });
  const today0 = M.day.get(shop.today) || 0, L = days.map((d) => { const x = M.at(d); return d === shop.today ? { d, ...x, v: Math.max(x.v, today0), lo: Math.max(x.lo, today0), hi: Math.max(x.hi, today0) } : { d, ...x }; }), S = (k) => L.reduce((t, x) => t + x[k], 0), n = L.length, tight = n > 1 ? 1 / Math.sqrt(Math.min(n, 9)) : 1, v = S('v') + done, lo = done + S('v') - (S('v') - S('lo')) * tight, hi = done + S('v') + (S('hi') - S('v')) * tight;
  const like = n === 1 ? list(add(days[0], -70), add(shop.today, -1)).filter((d) => dow(d) === dow(days[0]) && M.day.get(d)).slice(-4) : [];
  const /** @type {any} */ facts = { for: periodName(p, shop.today, lang), total: Math.round(mad(v)), range: [Math.round(mad(lo) / 50) * 50, Math.round(mad(hi) / 50) * 50], ...(done ? { already_sold: mad(done) } : {}), ...(n === 1 ? { weekday: DAYS[lang][dow(days[0])], last_same_days: like.map((d) => ({ date: d, amount: mad(M.day.get(d)) })) } : n <= 14 ? { days: L.map((x) => ({ date: x.d, weekday: DAYS[lang][dow(x.d)], amount: Math.round(mad(x.v)) })) } : {}), trend_last_3_weeks_pct: r1((M.trend - 1) * 100), special: [...new Set(L.flatMap((x) => x.why))], how: 'median of the same weekdays over 8 weeks, corrected by the last 3 weeks' };
  if (!facts.special.length) delete facts.special;
  /* Ce que ces ventes laisseraient : sans la TVA, et sans la marchandise au coût des articles dont on le connaît. */
  const lately = group(await shop.lines({ from: add(shop.today, -28), to: add(shop.today, -1) })), G = tot(lately), rate = G.costed > 0 ? G.cost / G.costed : 0, V = await vatOf(shop); if (rate) facts.goods_to_buy = Math.round(mad(S('v') * rate));
  if (V.known && G.costed > G.net * 0.6) facts.left_after_vat_and_goods = Math.round(mad(v * (lately.reduce((t, x) => t + V.ht(x.net, x.cat, shop.today), 0) / G.net - rate)));
  if (n === 1) { const w = dow(days[0]), it = group((await shop.lines({ from: add(shop.today, -56), to: add(shop.today, -1), time: true })).filter((l) => dow(l.day) === w)).sort((x, y) => y.q - x.q).slice(0, 5), k = new Set(list(add(shop.today, -56), add(shop.today, -1)).filter((d) => dow(d) === w && M.day.get(d))).size || 1; facts.likely_best_sellers = it.map((x) => ({ item: x.k, about: Math.round(x.q / k * M.trend) }));
    /* La liste « À préparer demain » de l'accueil est déjà calculée et rangée (functions/api/forecast.js) : la même ici, pas une seconde à côté. */
    const D = await shop.doc('sales-forecast').catch(() => null), kept = D && D.ready && D.day === days[0] && (!D.to || D.to === D.day) && Array.isArray(D.items) ? D.items.filter((x) => x && x.name && Number(x.qty) >= 1) : []; if (kept.length) facts.likely_best_sellers = kept.slice(0, 5).map((x) => ({ item: String(x.name), about: Math.round(Number(x.qty)) })); }
  Object.assign(facts, await hands(shop, days, S('v')));
  return { facts, card: { type: 'forecast', title: facts.for, hero: facts.total, lo: facts.range[0], hi: facts.range[1], done: done ? mad(done) : null, series: n === 1 ? [...like.map((d) => ({ d, v: mad(M.day.get(d)) })), { d: days[0], v: facts.total, next: true }] : [...(p.from < shop.today ? list(p.from, add(shop.today, -1)).map((d) => ({ d, v: mad(M.day.get(d) || 0) })) : []), ...L.map((x) => ({ d: x.d, v: Math.round(mad(x.v)), next: true }))], items: facts.likely_best_sellers || [] } };
}

/* « combien de clients demain ? », « il me faut combien de serveurs samedi ? » : les tickets que feraient ces ventes, et combien
 * étaient à la vente les mêmes jours des huit dernières semaines. Kiwi dit l'habitude et le planning ; le choix reste au patron. */
async function hands(shop, days, cents) {
  const day = days.length === 1 ? days[0] : null, R = (await shop.tickets({ from: add(shop.today, -56), to: add(shop.today, -1), by: 'seller' })).filter((r) => !day || dow(r.day) === dow(day)), D = roll(R, (r) => r.day), T = [...D.values()].reduce((t, x) => ({ v: t.v + net(x), n: t.n + x.n }), { v: 0, n: 0 }); if (!(T.v > 0) || D.size < 2) return {};
  const about = Math.round(cents / (T.v / T.n)), crew = Math.round(med([...D.keys()].map((d) => [...roll(R.filter((r) => r.day === d && r.k), (r) => r.k).values()].filter((x) => x.n > 2).length))), out = { tickets_about: about, ...(/restaurant|caf|snack|pizz|burger|taco|glac/i.test(shop.type || '') ? { with_tables: true } : {}) }; if (!about) return {}; if (!day) return out;
  const Q = await shop.team(), here = (Q.members || []).filter((m) => { const s = (Q.shifts[m.id] || {})[day]; return s && !s.off && /^\d\d:\d\d$/.test(s.start); }), sells = new Set(R.map((r) => r.k)); if (crew > 0) Object.assign(out, { sellers_usual: crew, tickets_each: Math.round(about / crew) });
  return { ...out, planned: here.filter((m) => sells.has(m.id)).map((m) => m.name), schedule_filled: here.length > 0 };
}

/* Un objectif qui tient debout : la prévision, plus un effort mesuré. Et le suivi du mois en cours. */
export async function goal(shop, a = {}, lang = 'fr') {
  const M = await model(shop), memo = await shop.memo(), cur = shop.today.slice(0, 7), m = a.month || (+shop.today.slice(8) > 20 && !(memo.goals || {})[cur] ? addMonth(cur, 1) : cur), days = list(m + '-01', monthEnd(m)), exp = days.reduce((t, d) => t + (M.day.has(d) && d < shop.today ? M.day.get(d) : M.at(d).v), 0), saved = (memo.goals || {})[m], open = days.filter((d) => !M.at(d).shut).length;
  if (m < cur) throw new Ask('past-month');
  const said = a.amount > 0 ? a.amount * (a.per === 'day' ? open : a.per === 'week' ? days.length / 7 : 1) : 0;   // « 8 000 par jour » : autant de fois que de jours ouverts
  /* Au millier ; à la centaine pour une boutique qui débute. Sans rien à prévoir, le but est au patron. */
  const target = Math.round(said || (saved && saved.amount) || Math.round(mad(exp) * 1.05 / 1000) * 1000 || Math.ceil(mad(exp) * 1.05 / 100) * 100); if (!(target > 0)) throw new Ask('which-amount');
  const done = days.filter((d) => d < shop.today).reduce((t, d) => t + (M.day.get(d) || 0), 0) + (M.day.get(shop.today) || 0), left = days.filter((d) => d > shop.today && !M.at(d).shut).length || (m === cur ? 0 : open), lastY = list(m + '-01', monthEnd(m)).map((d) => +d.slice(0, 4) - 1 + d.slice(4)).reduce((t, d) => t + (M.day.get(d) || 0), 0), prev = list(addMonth(m, -1) + '-01', monthEnd(addMonth(m, -1))).reduce((t, d) => t + (M.day.get(d) || 0), 0);
  const need = m === cur ? (left ? Math.max(0, target - mad(done)) / left : 0) : target / open, rest = days.filter((d) => d > shop.today).reduce((t, d) => t + M.at(d).v, 0),
    /* le mois en cours : ce qu'il reste à faire, réparti sur les jours qui restent, pour que les jours et la moyenne disent la même chose */
    k = m === cur && left && rest > 0 && need > 0 ? need * left / mad(rest) : target / (mad(exp) || 1), wd = [1, 2, 3, 4, 5, 6, 0].map((w) => { const x = days.filter((d) => dow(d) === w && d >= shop.today), s = x.reduce((t, d) => t + M.at(d).v, 0) / (x.length || 1); return { weekday: DAYS[lang][w], w, target: Math.round(mad(s) * k / 50) * 50 }; }).filter((x) => x.target);
  const facts = { month: monthName(m, lang), goal: target, chosen_by: a.amount ? 'the owner' : saved ? 'the owner, saved' : 'Kiwi: expected sales plus 5%', ...(!said && !saved ? { no_goal_set_by_the_owner: true } : {}), expected_without_effort: Math.round(mad(exp)), ...(said && exp ? { more_than_expected_pct: r1((target / mad(exp) - 1) * 100) } : {}), ...(lastY ? { same_month_last_year: Math.round(mad(lastY)) } : {}), ...(prev && m !== cur ? { month_before: Math.round(mad(prev)) } : {}), open_days: open, per_open_day: Math.round(m === cur ? target / open : need), per_weekday: wd.map(({ w, ...x }) => x), ...(m === cur ? { done: mad(done), done_pct: r1(mad(done) / target * 100), left: r2(Math.max(0, target - mad(done))), days_left: left, needed_per_day: Math.round(need), on_track: mad(exp) >= target, ...(M.at(shop.today).shut ? {} : { today_target: (wd.find((x) => x.w === dow(shop.today)) || {}).target || Math.round(need), today_so_far: mad(M.day.get(shop.today) || 0) }) } : {}) };
  return { facts, card: { type: 'goal', month: m, title: facts.month, goal: target, expected: facts.expected_without_effort, done: m === cur ? mad(done) : 0, perDay: facts.per_open_day, need: facts.needed_per_day ?? null, week: wd, saved: !!(saved && saved.amount === target), kept: saved ? saved.amount : null, last: facts.same_month_last_year || null } };
}
const r2 = (x) => Math.round(x * 100) / 100;
export { med };
