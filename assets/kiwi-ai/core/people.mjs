/* Kiwi AI · les gens : heures, heures en trop, ventes par personne, annulations, embauche, paie ;
 * et les clients : les fidèles, les perdus, les nouveaux, ceux qui doivent.
 *
 * Un soupçon n'est jamais une accusation : les annulations se comptent, elles ne se jugent pas.
 * Un code du personnel n'arrive pas jusqu'ici (functions/api/agent/_shop-data.js). */
import { add, list, dow, periodName, monthEnd } from './period.mjs';
import { mad, r1, net, oneOf, roll, readPeriod, fold, Ask } from './sales.mjs';
import { folk, kin } from './match.mjs';
import { r2 } from './items.mjs';
import { buys, clientsIn, lastBuys } from './visits.mjs';
import { hoursName, hoursOf, within } from './clock.mjs';
import { wages, result } from './money.mjs';
import { payslip, grossFor, smigMonth } from './tax-ma.mjs';
import { crew, everyone, payOn } from './crew.mjs';

const LAW_WEEK = 44;                                             // Code du travail, art. 184 : 44 h par semaine, 2 288 h par an
export async function team(shop, a = {}, lang = 'fr') {
  const T = await shop.team(); if (!T.members.length) throw new Ask('no-team-yet', { hint: 'the owner has not added anyone in Equipe' });
  const p = readPeriod(shop, a.period, 'last_week'), days = p.days || list(p.from, p.to > shop.today ? shop.today : p.to), S = roll((await shop.tickets({ from: p.from, to: p.to, by: 'seller' })), (r) => r.k), weeks = Math.max(1, days.length / 7);
  let people = (a.person ? crew(T, a.person) : everyone(T)).filter((m) => !m.until || m.until >= p.from).map((m) => payOn(m, p.to.slice(0, 7)));
  if (a.person) { const n = folk(a.person, people.map((m) => m.name)); if (!n.length) throw new Ask('person-unknown', { asked: a.person, team: people.map((m) => m.first) }); people = people.filter((m) => n.includes(m.name)); }
  const w = await wages(shop, p.to.slice(0, 7)), rows = people.map((m) => {
    const h = T.hours[m.id] || {}, worked = days.filter((d) => Number(h[d]) > 0), hours = worked.reduce((t, d) => t + Number(h[d]), 0), s = S.get(m.id), cost = w.rows.find((x) => x.id === m.id);
    const byWeek = new Map(); for (const d of worked) { const k = add(d, -((dow(d) + 6) % 7)); byWeek.set(k, (byWeek.get(k) || 0) + Number(h[d])); } const over = [...byWeek.values()].reduce((t, x) => t + Math.max(0, x - LAW_WEEK), 0);
    return { name: m.name, job: m.job || undefined, hours: r1(hours), days: worked.length, ...(over > 0.05 ? { hours_over_44_per_week: r1(over) } : {}), ...(s && s.n ? { sales: mad(net(s)), tickets: s.n, ...(hours ? { sales_per_hour: mad(net(s) / hours) } : {}) } : {}), ...(cost ? { monthly_pay_net: mad(cost.netCents), monthly_pay_gross: mad(cost.grossCents), monthly_total_cost: mad(cost.totalCostCents) } : m.hourly ? { hourly_rate: m.hourly } : {}) };
  }).sort((x, y) => y.hours - x.hours);
  const facts = { period: periodName(p, shop.today, lang), people: rows, ...(a.person ? {} : { total_hours: r1(rows.reduce((t, x) => t + x.hours, 0)), monthly_payroll: { salaries_net: mad(w.netCents), salaries_gross: mad(w.rows.reduce((t, x) => t + (x.grossCents || 0), 0)), employer_and_employee_social_charges_and_tax: mad(w.costCents - w.netCents), total_cost: mad(w.costCents), counted_as: w.kind === 'net' ? 'the salaries entered are net, what each person receives' : 'the salaries entered are gross' } }), legal_week_hours: LAW_WEEK, note: rows.some((x) => x.hours_over_44_per_week) ? 'above 44 hours a week the extra hours are paid 25% more by day, 50% more at night, 50% and 100% on the weekly rest day' : undefined };
  return { facts, card: { type: 'team', title: facts.period, rows: rows.map((x) => ({ name: x.name, job: x.job, hours: x.hours, over: x.hours_over_44_per_week || 0, sales: x.sales, cost: x.monthly_total_cost })), total: facts.total_hours ?? r1(rows.reduce((t, x) => t + x.hours, 0)), cost: a.person ? null : mad(w.costCents), limit: LAW_WEEK * weeks } };
}

export async function voids(shop, a = {}, lang = 'fr') {
  const p = readPeriod(shop, a.period), H = hoursOf(a.hours), at = H && within(H, shop.cutoff), rows = await shop.voids({ from: p.from, to: p.to, hours: H ? a.hours : undefined }), T = await shop.team(), names = Object.fromEntries(everyone(T).map((m) => [m.id, m.name])), by = new Map(), all = (await shop.tickets({ from: p.from, to: p.to })).filter((r) => !at || at(r.hour)), tickets = all.reduce((t, r) => t + r.n, 0);
  for (const r of rows) { const x = by.get(r.id) || { name: names[r.id] || r.name || '?', n: 0, cents: 0, cash: 0, cashN: 0, h: [] }; x.n += r.n; x.cents += r.cents; if (r.method === 'cash') { x.cash += r.cents; x.cashN += r.n; } by.set(r.id, x); }
  const list_ = [...by.values()].sort((x, y) => y.n - x.n), total = list_.reduce((t, x) => t + x.n, 0), top = list_[0];
  const sold = roll((await shop.tickets({ from: p.from, to: p.to, by: 'seller' })).filter((r) => !at || at(r.hour)), (r) => r.k), /** @type {any} */ facts = { period: periodName(p, shop.today, lang), ...(H ? { hours: H } : {}), cancelled_tickets: total, amount: mad(list_.reduce((t, x) => t + x.cents, 0)), share_of_tickets_pct: r1(total / (tickets + total || 1) * 100), by_person: list_.slice(0, 6).map((x) => ({ name: x.name, cancelled: x.n, amount: mad(x.cents), paid_in_cash: x.cashN, share_pct: r1(x.n / (total || 1) * 100) })) };
  for (const /** @type {any} */ x of facts.by_person) { const m = everyone(T).find((y) => y.name === x.name), s = m && sold.get(m.id); if (s) x.tickets_served = s.n; }
  if (top && total >= 5 && top.n / total > 0.5 && list_.length > 1) facts.unusual = { person: top.name, cancelled: top.n, others_average: r1((total - top.n) / (list_.length - 1)), mostly_cash: top.cashN / top.n > 0.7 };
  if (a.why && total) facts.reasons = 'not known here: the search does not return the reason of a cancellation';
  facts.advice = 'a cancelled ticket can be a typing mistake or a customer who left; check the list and talk with the person before thinking of anything else, never call it theft';
  return { facts, card: { type: 'voids', title: H ? `${facts.period}, ${hoursName(H, lang)}` : facts.period, hero: total, amount: facts.amount, rows: facts.by_person.map((x) => ({ name: x.name, value: x.cancelled, amount: x.amount, cash: x.paid_in_cash })) } };
}

/* Le même métier, dit en français, en anglais ou en arabe. */
const JOBS = [/serv|waiter|waitress|نادل|سيرفور|سرباي/, /cuisin|cook|chef|tebbakh|tebakh|طباخ/, /vend|seller|sales|بياع|بايع/, /caiss|cash|كيسيي|امين الصندوق/, /barista|barman|باريستا/, /commis|aide|plong|helper|مساعد/];
/* Le vrai coût d'une personne, dans un sens ou dans l'autre, et si la boutique le porte. */
export async function pay(shop, a = {}, lang = 'fr') {
  const day = (a.month ? monthEnd(a.month) : shop.today) < '2026-01-01' ? '2026-01-31' : a.month ? monthEnd(a.month) : shop.today; let who = null, net_ = a.net, gross = a.gross; const floor = smigMonth(day);
  if (a.person) { const T = await shop.team(), L = crew(T, a.person), one = oneOf(a.person, L.map((y) => y.name), 'person', () => new Ask('person-unknown', { asked: a.person, team: T.members.map((y) => y.first) })); who = payOn(L.find((m) => m.name === one), day.slice(0, 7)); if (net_ == null && gross == null) { if (!who.pay) throw new Ask('no-salary-entered', { person: who.name }); if ((((await shop.memo()).tax || {}).salaryKind || 'net') === 'gross') gross = who.pay; else net_ = who.pay; } }
  /* « et si je l'augmente de 500 ? » : la même personne, avec 500 de plus. */
  const was = who && a.raise > 0 && (net_ != null || gross != null) ? payslip({ grossCents: gross != null ? Math.round(gross * 100) : grossFor({ netCents: Math.round(net_ * 100), dependents: a.dependents || 0, day }), dependents: a.dependents || 0, day }) : null; if (was) { if (gross != null) gross = r2(gross + a.raise); else net_ = r2(net_ + a.raise); }
  let assumed = null; if (net_ == null && gross == null && a.hire) { const job = JOBS.find((x) => x.test(fold(a.job || ''))), kind = ((await shop.memo()).tax || {}).salaryKind || 'net', like = job && (await shop.team()).members.filter((m) => m.pay > 0 && job.test(fold(m.job))).sort((x, y) => x.pay - y.pay)[0]; if (like) { if (kind === 'gross') gross = like.pay; else net_ = like.pay; assumed = { same_pay_as: like.name }; } else { gross = r2(floor.cents / 100); assumed = { minimum_wage: true }; } }
  if (net_ == null && gross == null) throw new Ask('need-salary', { hint: 'net (what the person receives) or gross, per month' });
  const g = gross != null ? Math.round(gross * 100) : grossFor({ netCents: Math.round(net_ * 100), dependents: a.dependents || 0, day }), s = payslip({ grossCents: g, dependents: a.dependents || 0, day }), many = a.hire ? Math.min(20, Math.max(1, Math.round(a.people || 1))) : 1, all = s.totalCostCents * many, smig = r2(floor.cents / 100);
  const /** @type {any} */ facts = { ...(who ? { person: who.name, job: who.job } : {}), ...(assumed ? { assumed } : {}), counted_from: gross != null ? 'gross' : 'net', gross: mad(s.grossCents), employee_social_charges: mad(s.cnssCents + s.amoCents), income_tax_withheld: mad(s.irCents), net_received: mad(s.netCents), employer_social_charges: mad(s.employerCents), total_cost_per_month: mad(s.totalCostCents), total_cost_per_year: mad(s.totalCostCents * 12), ...(was ? { raise: a.raise, raise_costs_you_per_month: mad(s.totalCostCents - was.totalCostCents), cost_before: mad(was.totalCostCents) } : {}), ...(many > 1 ? { people: many, total_for_all_per_month: mad(s.totalCostCents * many) } : {}), to_cnss: mad(s.toCnssCents), dependents: a.dependents || 0, minimum_wage_gross_44h: smig, ...(floor.year ? { minimum_wage_is_of_year: floor.year } : {}), ...(s.grossCents < smig * 100 ? { below_minimum_wage: 'a full time salary cannot be under the minimum wage' } : {}) };
  if (a.hire) {
    const from = add(shop.today, -60), to = add(shop.today, -1), r = await result(shop, from, to), days = list(from, to).length, big = (await shop.spent(from, to)).filter((e) => (e.category || e.cat) === 'equipment').reduce((t, e) => t + (e.cents ?? e.amountCents), 0), month = (r.profit + big) / days * 30.4, rate = r.sales ? (r.sales - r.cogs - r.fees.total) / r.sales : 0, factor = r.sales ? r.ttc / r.sales : 1;
    facts.can_the_shop_afford_it = { result_per_month_now: Math.round(mad(month)), after_hiring: Math.round(mad(month - all)), extra_sales_per_day_to_pay_for_it: rate > 0 ? Math.round(mad(all / rate * factor / 26)) : null, verdict: month - all > month * 0.6 ? 'yes, comfortably' : month - all > 0 ? 'yes, but it takes a good part of the result' : 'no, not at today’s sales' };
    const tax = (await shop.memo()).tax || {}; if (tax.regime === 'ae') facts.warning = 'the law describes an auto-entrepreneur as working individually and says nothing about employees: have it confirmed by Barid Al-Maghrib or an accountant before hiring; the simplified regime is the safe way';
  }
  /* La fiche montre ce que tous coûtent ensemble : ses parts et son total se suivent. */
  const x = (v) => mad(Math.round(v * many));
  return { facts, card: { type: a.hire ? 'hire' : 'payslip', name: who ? who.name : null, job: who ? who.job : null, month: day.slice(0, 7), gross: x(s.grossCents), cnss: x(s.cnssCents), amo: x(s.amoCents), ir: x(s.irCents), net: x(s.netCents), employer: x(s.employerCents), cost: x(s.totalCostCents), ...(many > 1 ? { people: many } : {}), afford: facts.can_the_shop_afford_it || null } };
}

const DAYS_ = 86400000;
/* Personne de ce nom : on le dit, avec ceux qui s'en approchent. */
export const stranger = (said, names) => new Ask('client-unknown', { asked: String(said).slice(0, 60), near: kin(said, names) });
export async function clients(shop, a = {}, lang = 'fr') {
  const what = a.what || 'best', all = await shop.clients(); if (!all.length && what !== 'debts') throw new Ask('no-clients-yet');
  const ago = (ts) => Math.floor((shop.now - ts) / DAYS_), row = (c) => ({ id: c.id, name: c.name, visits: c.visits, spent: mad(c.cents), last_visit_days_ago: ago(c.last), phone: !!c.phone, consent: c.consent !== 0 });
  if (what === 'debts') {
    const every = await shop.debtors(), d = a.name ? every : every.filter((x) => (!(a.over > 0) || x.owedCents > a.over * 100) && (!(a.under > 0) || x.owedCents < a.under * 100)), total = d.reduce((t, x) => t + x.owedCents, 0), rows = d.slice(0, 20).map((x) => ({ name: x.name || '?', owes: mad(x.owedCents), since: x.since || x.oldestDay || undefined, id: x.key }));
    /* « Combien me doit Karim ? » : lui, ou rien. Jamais la liste des autres. */
    if (a.name) { const n = folk(a.name, d.map((x) => x.name || '?')); if (n.length > 1) throw new Ask('several-items-match', { which_one: n.slice(0, 8), slot: 'name' }); if (n.length) { /* deux personnes du même nom : chacune sa dette, jamais une somme ni une seule des deux */ const twins = rows.filter((x) => x.name === n[0]); if (twins.length > 1) return { facts: { people: twins.length, total_owed: twins.reduce((t, x) => t + x.owes, 0), list: twins.map(({ id, ...x }) => x) }, card: { type: 'debts', rows: twins, total: twins.reduce((t, x) => t + x.owes, 0) } }; const y = d.find((x) => x.name === n[0]), x = { name: y.name, owes: mad(y.owedCents), since: y.since || y.oldestDay || undefined, id: y.key }; return { facts: { client: x.name, owes: x.owes, since: x.since, ...(/^\d{4}-\d\d-\d\d/.test(x.since || '') ? { days: Math.round((Date.parse(shop.today) - Date.parse(String(x.since).slice(0, 10))) / 864e5) } : {}) }, card: { type: 'debts', rows: [x], total: x.owes } }; }
      /* « btissam me doit combien ? » : aucune des quatre ne doit rien, la question est réglée. */
      const who = folk(a.name, all.map((c) => c.name)).length > 1 ? String(a.name).slice(0, 60) : oneOf(a.name, all.map((c) => c.name), 'name', () => stranger(a.name, [...d.map((x) => x.name), ...all.map((c) => c.name)])); return { facts: { client: who, owes: 0, note: 'this customer owes nothing according to Kiwi' }, card: null }; }
    return { facts: { ...(a.over > 0 ? { owing_more_than: a.over } : {}), ...(a.under > 0 ? { owing_less_than: a.under } : {}), ...(d.length < every.length ? { people_owing_in_all: every.length } : {}), people: d.length, total_owed: mad(total), list: rows.slice(0, 10).map(({ id, ...x }) => x), ...(d.length ? {} : { none: 'nobody owes money according to Kiwi' }) }, card: { type: 'debts', rows, total: mad(total) } };
  }
  /* Une période demandée ne se répond pas avec toute la vie du commerce. */
  const inside = a.period && ['best', 'count', 'buys'].includes(what) ? readPeriod(shop, a.period) : null;
  if (/buys$/.test(what) && !a.name) throw new Ask('which-client', { names: [...all].sort((x, y) => y.last - x.last).slice(0, 4).map((c) => c.name) });
  if (a.name) { const who = oneOf(a.name, all.map((c) => c.name), 'name', () => stranger(a.name, all.map((c) => c.name))), c = all.find((x) => x.name === who); if (what === 'buys') return buys(shop, c, inside, { row, lang }); if (what === 'last_buys') return lastBuys(shop, c, { row }); if (inside) return clientsIn(shop, inside, { all, row, who: c, lang }); const { id, phone, consent, ...x } = row(c); return { facts: { client: { ...x, ...(c.points != null ? { points: Number(c.points) } : {}), phone_known: !!c.phone }, first_visit: shop.businessDay(c.first) }, card: { type: 'clients', kind: 'one', rows: [row(c)] } }; }
  if (inside) return clientsIn(shop, inside, { all, row, what, order: a.order, lang });
  if (what === 'count') { const month = shop.today.slice(0, 7); return { facts: { clients: all.length, came_back: all.filter((c) => c.visits > 1).length, active_last_30_days: all.filter((c) => ago(c.last) <= 30).length, new_this_month: all.filter((c) => shop.businessDay(c.first).slice(0, 7) === month).length, with_a_phone: all.filter((c) => c.phone).length }, card: { type: 'clients', kind: 'best', hero: all.length, rows: [...all].sort((x, y) => y.cents - x.cents).slice(0, 5).map(row) } }; }
  if (what === 'today') { const L = all.filter((c) => shop.businessDay(c.last) === shop.today).sort((x, y) => y.last - x.last); return { facts: { today: true, came_today: L.length, list: L.slice(0, 12).map((c) => ({ name: c.name, visits: c.visits, at: shop.hm(c.last) })) }, card: L.length ? { type: 'clients', kind: 'new', title: periodName({ from: shop.today, to: shop.today }, shop.today, lang), hero: L.length, rows: L.slice(0, 6).map(row) } : null }; }
  if (what === 'new') { const p = readPeriod(shop, a.period), L = all.filter((c) => { const d = shop.businessDay(c.first); return d >= p.from && d <= p.to; }); return { facts: { period: periodName(p, shop.today, lang), new_clients: L.length, came_back_already: L.filter((c) => c.visits > 1).length, spent: mad(L.reduce((t, c) => t + c.cents, 0)) }, card: { type: 'clients', kind: 'new', title: periodName(p, shop.today, lang), hero: L.length, rows: L.sort((x, y) => y.cents - x.cents).slice(0, 6).map(row) } }; }
  if (what === 'lost') {
    /* Perdu : venu au moins cinq fois, et absent depuis plus du triple de son rythme (45 jours au moins). */
    const L = all.filter((c) => { const rhythm = c.visits > 1 ? (c.last - c.first) / DAYS_ / (c.visits - 1) : 99; return c.visits >= 5 && ago(c.last) >= Math.max(a.days || 45, Math.min(120, rhythm * 3)); }).sort((x, y) => y.cents - x.cents), perVisit = L.reduce((t, c) => t + c.cents / c.visits, 0) / (L.length || 1);
    return { facts: { rule: `came at least 5 times, then nothing for ${a.days || 45} days or more`, ...(a.days ? { days: a.days } : {}), people: L.length, spent_in_the_past: mad(L.reduce((t, c) => t + c.cents, 0)), list: L.slice(0, 10).map((c) => { const { id, phone, consent, ...x } = row(c); return x; }), if_one_in_four_comes_back_once: mad(perVisit * L.length / 4), can_be_written_to: L.filter((c) => c.phone && c.consent !== 0).length }, card: { type: 'clients', kind: 'lost', hero: L.length, rows: L.slice(0, 12).map(row), ids: L.slice(0, 60).map((c) => c.id) } };
  }
  const often = a.order === 'visits', rows = [...all].sort((x, y) => (often ? y.visits - x.visits : 0) || y.cents - x.cents).slice(0, 10), tot = all.reduce((t, c) => t + c.cents, 0);
  return { facts: { clients: all.length, ...(often ? { ranked_by: 'visits' } : {}), best: rows.slice(0, 8).map((c) => { const { id, phone, consent, ...x } = row(c); return x; }), [often ? 'these_10_share_of_known_sales_pct' : 'top_10_share_of_known_sales_pct']: r1(rows.reduce((t, c) => t + c.cents, 0) / (tot || 1) * 100), active_last_30_days: all.filter((c) => ago(c.last) <= 30).length }, card: { type: 'clients', kind: 'best', rows: rows.map(row) } };
}
