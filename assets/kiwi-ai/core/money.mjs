/* Kiwi AI · l'argent : ce qui reste vraiment, le seuil du jour, les dépenses, les fournisseurs qui
 * montent, et ce qu'il y aura en caisse quand il faudra payer. */
import { add, list, addMonth, monthEnd, periodName, monthName, against } from './period.mjs';
import { mad, r1, pct, match, group, net, readPeriod, Ask, fold } from './sales.mjs';
import { vatOf, r2 } from './items.mjs';
import { payslip, grossFor } from './tax-ma.mjs';

const GOODS = new Set(['meat', 'produce', 'grocery', 'drinks', 'supplier', 'goods', 'stock', 'dairy', 'bakery']);
export const monthDays = (m) => +monthEnd(m).slice(8);
/* Ce qu'un mois doit à quelqu'un, par la règle d'Équipe (shop.payRule) : un contrat entamé compte ses jours, les heures pointées leur taux. */
export function dueFor(shop, T, m, month) {
  const days = list(month + '-01', monthEnd(month)), own = days.filter((d) => (!m.from || d >= m.from) && (!m.until || d <= m.until)), row = T.hours[m.id] || {}; if (!own.length) return null;
  const f = shop.payRule([{ id: m.id, baseSalary: m.pay, hourlyRate: m.hourly, contractHours: m.week, startDate: m.from, endDate: m.until }], T.hours, { days });
  return { cents: Math.round((f.baseDue + f.variablePay) * 100), days: own.length, of: days.length, worked: own.filter((d) => Number(row[d]) > 0).length, hours: r1(f.totalHours) };
}
/* La paie d'un mois : ce que chacun touche, et ce qu'il coûte avec les charges de la CNSS. Les personnes à charge baissent l'impôt retenu (memo.people). */
export async function wages(shop, month) {
  const T = await shop.team(), memo = await shop.memo(), kind = (memo.tax || {}).salaryKind || 'net', to = monthEnd(month), day = to < '2026-01-01' ? '2026-01-31' : to, all = T.members.map((m) => ({ m, d: dueFor(shop, T, m, month) })).filter((x) => x.d);
  /* `pay` : ce que CE mois doit, pas toujours le salaire du contrat (embauche ou départ en cours de mois, heures payées au taux). */
  const rows = all.filter((x) => x.d.cents > 0).map(({ m, d }) => { const dependents = ((memo.people || {})[m.id] || {}).family || 0, g = kind === 'gross' ? d.cents : grossFor({ netCents: d.cents, dependents, day }), s = payslip({ grossCents: g, dependents, day }); return { id: m.id, name: m.name, job: m.job, pay: d.cents / 100, ...(d.days < d.of ? { days: d.days, of: d.of } : {}), worked: d.worked, hours: d.hours, dependents, ...s }; });
  const sum = (k) => rows.reduce((t, r) => t + r[k], 0);
  return { kind, rows, netCents: sum('netCents'), grossCents: sum('grossCents'), costCents: sum('totalCostCents'), cnssCents: sum('toCnssCents'), irCents: sum('irCents'), noHours: all.filter(({ m, d }) => !(m.pay > 0) && m.hourly > 0 && !(d.cents > 0)).map(({ m }) => m.name) };
}

/* Les ventes sans la TVA, rayon par rayon : un plat à 10 % et une boisson à 20 % ne se divisent pas pareil. */
export async function netSales(shop, from, to) {
  const vat = await vatOf(shop), L = group(await shop.lines({ from, to, by: 'cat' })), T = (await shop.tickets({ from, to })).reduce((t, r) => ({ pos: t.pos + r.pos, neg: t.neg + r.neg }), { pos: 0, neg: 0 }), ttc = net(T);
  const lineTtc = L.reduce((t, x) => t + x.net, 0) || 1, htShare = L.reduce((t, x) => t + vat.ht(x.net, x.k, to), 0) / lineTtc, sales = ttc * (L.length ? htShare : 1 / (1 + (vat.rate || 0) / 100));
  return { L, ttc, lineTtc, sales };
}
/* Le résultat d'une période : ventes sans TVA - marchandise - équipe - charges - autres dépenses. */
export async function result(shop, from, to) {
  const { L, ttc, lineTtc, sales } = await netSales(shop, from, to);
  const costedTtc = L.reduce((t, x) => t + x.costed, 0), cost = L.reduce((t, x) => t + x.cost, 0), known = costedTtc / lineTtc, cogs = known > 0.5 ? cost / known : cost;
  const o = await shop.overheads(from, to), by = Object.fromEntries(o.list.map((x) => [x.cat, x.cents]));
  /* Les charges de l'employeur manquent presque toujours dans Mes charges : on les ajoute, et on le dit. */
  const months = [...new Set(list(from, to).map((d) => d.slice(0, 7)))]; let staff = o.staff, extra = 0;
  for (const m of months) { const w = await wages(shop, m), days = list(m + '-01', monthEnd(m)).filter((d) => d >= from && d <= to).length; extra += Math.max(0, w.costCents - w.rows.reduce((t, r) => t + r.pay * 100, 0)) * days / monthDays(m); }
  const chargesSet = o.staff > 0 && o.list.length && (await shop.doc('charges') || {}).social && ((await shop.doc('charges')).social || {}).rate; if (chargesSet) extra = 0;
  const other = o.list.filter((x) => x.cat !== 'staff'), total = other.reduce((t, x) => t + x.cents, 0) + staff + extra;
  return { ttc, sales, vat: ttc - sales, cogs, known, staff, extra, other, by, total, profit: sales - cogs - total, extras: o.extras };
}
export async function profit(shop, a = {}, lang = 'fr') {
  const p = readPeriod(shop, a.period, 'last_month'), first = await shop.firstDay(); if (!first) throw new Ask('no-sales-yet'); if (p.to < first) throw new Ask('before-first-sale', { first_sale: first }); if (p.from < first) p.from = first;   // un loyer d'avant la première vente n'est pas une perte
  const r = await result(shop, p.from, p.to), days = list(p.from, p.to).length, big = (await shop.spent(p.from, p.to)).filter((e) => ['equipment', 'repairs', 'other'].includes(e.category || e.cat) && (e.cents ?? e.amountCents) > r.sales * 0.05).map((e) => ({ what: e.supplier || e.note || e.category, amount: mad(e.cents ?? e.amountCents) }));
  const fixedMonthly = (r.staff + r.extra + (r.total - r.staff - r.extra - big.reduce((t, x) => t + x.amount * 100, 0))) / days * 30.4, rate = r.sales > 0 ? (r.sales - r.cogs) / r.sales : 0, beHt = rate > 0 ? fixedMonthly / 30.4 / rate : 0, factor = r.sales > 0 ? r.ttc / r.sales : 1;
  const spend = [{ name: 'goods', amount: mad(r.cogs) }, { name: 'staff_pay', amount: mad(r.staff) }, ...(r.extra ? [{ name: 'employer_social_charges_estimate', amount: mad(r.extra) }] : []), ...r.other.map((x) => ({ name: x.cat, amount: mad(x.cents) }))].filter((x) => x.amount > 0).sort((x, y) => y.amount - x.amount);
  const facts = { period: periodName(p, shop.today, lang), in_progress: p.live || undefined, sales_with_vat: mad(r.ttc), ...(r.vat > 1 ? { vat_inside: mad(r.vat) } : {}), sales_without_vat: mad(r.sales), cost_of_goods: mad(r.cogs), gross_margin: mad(r.sales - r.cogs), gross_margin_pct: r1(rate * 100), costs: spend.filter((x) => x.name !== 'goods'), total_costs_besides_goods: mad(r.total), result_before_income_tax: mad(r.profit), result_pct_of_sales: r.sales ? r1(r.profit / r.sales * 100) : null, biggest_cost: spend[0], ...(big.length ? { one_off_purchases_included: big, result_without_one_off: mad(r.profit + big.reduce((t, x) => t + x.amount * 100, 0)) } : {}), break_even_sales_per_day_with_vat: mad(beHt * factor), average_sales_per_day_with_vat: mad(r.ttc / days), ...(r.known < 0.98 ? { cost_known_for_pct_of_sales: r1(r.known * 100) } : {}), missing: [...(r.staff ? [] : ['no salaries entered']), ...(r.other.length ? [] : ['no rent or bills entered']), ...(r.known < 0.5 ? ['most items have no cost price'] : [])] };
  if (!facts.missing.length) delete facts.missing;
  return { facts, card: { type: 'profit', title: facts.period, hero: facts.result_before_income_tax, rate: facts.result_pct_of_sales, steps: [{ k: 'sales', v: facts.sales_without_vat }, ...spend.map((x) => ({ k: x.name, v: -x.amount }))], breakEven: facts.break_even_sales_per_day_with_vat, perDay: facts.average_sales_per_day_with_vat, oneOff: big, live: p.live } };
}

const amount = (e) => e.cents ?? e.amountCents ?? 0;
/* Les dépenses : par catégorie, par fournisseur, une seule maison ou un seul rayon. */
export async function expenses(shop, a = {}, lang = 'fr') {
  const p = readPeriod(shop, a.period, 'last_month'), rows = await shop.spent(p.from, p.to), c = against(p, shop.today, a.compare === 'last_year' ? 'last_year' : 'previous'), was = await shop.spent(c.from, c.to);
  let sel = rows, old = was, who = null;
  if (a.supplier) { const names = [...new Set([...rows, ...await shop.spent(add(shop.today, -400), shop.today)].map((e) => e.supplier).filter(Boolean))], n = match(a.supplier, names); if (!n.length) throw new Ask('supplier-unknown', { asked: a.supplier, suppliers: names.slice(0, 15) }); who = n[0]; sel = rows.filter((e) => e.supplier === who); old = was.filter((e) => e.supplier === who); }
  if (a.category) { const cats = [...new Set(rows.map((e) => e.category || e.cat))], n = match(a.category, cats); if (n.length) { sel = sel.filter((e) => (e.category || e.cat) === n[0]); old = old.filter((e) => (e.category || e.cat) === n[0]); who = who || n[0]; } else throw new Ask('category-unknown', { categories: cats }); }
  const total = sel.reduce((t, e) => t + amount(e), 0), before = old.reduce((t, e) => t + amount(e), 0), by = (key) => { const m = new Map(); for (const e of sel) { const k = key(e) || '?', x = m.get(k) || { cents: 0, n: 0 }; x.cents += amount(e); x.n++; m.set(k, x); } return [...m].map(([name, x]) => ({ name, amount: mad(x.cents), bills: x.n, share_pct: r1(x.cents / (total || 1) * 100) })).sort((x, y) => y.amount - x.amount).slice(0, 10); };
  const cats = by((e) => e.category || e.cat), sup = by((e) => e.supplier);
  const facts = { period: periodName(p, shop.today, lang), ...(who ? { for: who } : {}), total: mad(total), bills: sel.length, before: { period: periodName(c, shop.today, lang), total: mad(before), change_pct: pct(total, before) }, ...(a.category ? {} : { by_category: cats }), ...(a.supplier ? { last_bills: sel.slice(-4).map((e) => ({ date: e.date, amount: mad(amount(e)), note: String(e.note || '').slice(0, 60) })) } : { by_supplier: sup.slice(0, 6) }), biggest_bills: a.supplier ? undefined : [...sel].sort((x, y) => amount(y) - amount(x)).slice(0, 3).map((e) => ({ date: e.date, to: e.supplier || e.note, amount: mad(amount(e)) })), note: 'bills and purchases entered in Kiwi; salaries and rent set in Mes charges are not in this total' };
  return { facts, card: { type: 'spend', title: facts.period, name: who, hero: facts.total, change: facts.before.change_pct, against: facts.before.period, rows: (a.category || a.supplier ? sup : cats).map((x) => ({ key: a.category || a.supplier ? undefined : 'cat.' + x.name, name: x.name, value: x.amount, share: x.share_pct })) } };
}

/* Qui a augmenté, de combien, depuis quand, et ce que ça coûte par mois. */
export async function supplierPrices(shop, a = {}) {
  const from = add(shop.today, -(a.days || 365)), all = await shop.purchases(from, shop.today); if (!all.length) throw new Ask('no-purchases-yet', { hint: 'the owner has not entered purchase orders with prices' });
  let names = [...new Set(all.map((l) => l.label))]; const suppliers = [...new Set(all.map((l) => l.supplier))]; let sel = all;
  if (a.supplier) { const n = match(a.supplier, suppliers); if (n.length) sel = sel.filter((l) => l.supplier === n[0]); } if (a.item) { const n = match(a.item, names); if (n.length) sel = sel.filter((l) => l.label === n[0]); }
  names = [...new Set(sel.map((l) => l.label + '|' + l.supplier))]; const out = [];
  for (const k of names) {
    const L = sel.filter((l) => l.label + '|' + l.supplier === k), last = L[L.length - 1], first = L[0].unit_cents, now = last.unit_cents, steps = L.filter((l, i) => i > 0 && l.unit_cents !== L[i - 1].unit_cents), recent = L.filter((l) => l.day >= add(shop.today, -60)), spanD = Math.max(30, Math.min(60, list(L[0].day, shop.today).length)), per = recent.reduce((t, l) => t + l.qty, 0) / spanD * 30.4;
    const cheaper = all.filter((l) => l.label === last.label && l.supplier !== last.supplier && l.day >= add(shop.today, -90)).sort((x, y) => x.unit_cents - y.unit_cents)[0];
    out.push({ item: last.label, supplier: last.supplier, unit: last.unit, price_before: mad(first), price_now: mad(now), change_pct: pct(now, first), first_change: steps.length ? steps[0].day : undefined, steps: steps.length ? steps.slice(-5).map((l) => ({ date: l.day, price: mad(l.unit_cents) })) : undefined, bought_per_month: r1(per), extra_cost_per_month: r2((now - first) / 100 * per), ...(cheaper && cheaper.unit_cents < now ? { cheaper_at: { supplier: cheaper.supplier, price: mad(cheaper.unit_cents) } } : {}), _s: L.map((l) => ({ d: l.day, v: mad(l.unit_cents) })) });
  }
  const up = out.filter((x) => x.price_now > x.price_before).sort((x, y) => y.extra_cost_per_month - x.extra_cost_per_month), facts = { since: from, went_up: up.slice(0, 6).map(({ _s, ...x }) => x), went_down: out.filter((x) => x.price_now < x.price_before).slice(0, 4).map(({ _s, ...x }) => x), unchanged: out.filter((x) => x.price_now === x.price_before).slice(0, 8).map((x) => x.item), extra_cost_per_month_total: r2(up.reduce((t, x) => t + x.extra_cost_per_month, 0)) };
  return { facts, card: { type: 'prices', rows: (up.length ? up : out).slice(0, 5).map(({ _s, ...x }) => ({ ...x, series: _s.slice(-60) })) } };
}

/* La marge, mois après mois, et ce qui la fait bouger : les prix d'achat, le mélange, les remises. */
export async function marginTrend(shop, a = {}, lang = 'fr') {
  const n = Math.min(12, a.months || 6), m0 = shop.today.slice(0, 7), first = await shop.firstDay(), months = []; for (let i = n; i >= (+shop.today.slice(8) > 9 ? 0 : 1); i--) { const m = addMonth(m0, -i); if (m >= first.slice(0, 7)) months.push(m); }
  const vat = await vatOf(shop), all = await shop.lines({ from: months[0] + '-01', to: shop.today, time: true }), rows = months.map((m) => { const L = all.filter((l) => l.day.slice(0, 7) === m), ht = L.reduce((t, l) => t + vat.ht(l.costed, l.cat, l.day), 0), c = L.reduce((t, l) => t + (l.cost || 0), 0); return { month: m, name: monthName(m, lang), sales_without_vat: mad(ht), margin: mad(ht - c), margin_pct: ht ? r1((ht - c) / ht * 100) : null }; });
  const A = rows[0], B = rows[rows.length - 1], gA = group(all.filter((l) => l.day.slice(0, 7) === A.month)), gB = group(all.filter((l) => l.day.slice(0, 7) === B.month)), costMoves = gB.map((x) => { const y = gA.find((z) => z.k === x.k); if (!y || !y.q || !x.q || !x.cost || !y.cost) return null; const c1 = x.cost / x.q / 100, c0 = y.cost / y.q / 100; return { item: x.k, cost_before: r2(c0), cost_now: r2(c1), effect_this_month: Math.round((c1 - c0) * x.q) }; }).filter((x) => x && x.cost_now - x.cost_before > 0.05).sort((x, y) => y.effect_this_month - x.effect_this_month).slice(0, 5);
  const facts = { months: rows, change_points: r1((B.margin_pct || 0) - (A.margin_pct || 0)), items_that_cost_more: costMoves }; try { const s = await supplierPrices(shop, {}); facts.supplier_increases = s.facts.went_up.slice(0, 3); } catch (_) { /* pas d'achats saisis */ }
  return { facts, card: { type: 'trend', unit: '%', series: rows.map((x) => ({ l: x.month, v: x.margin_pct })), rows: costMoves } };
}

/* Assez d'argent pour payer ? Ce qui doit sortir, ce qui devrait entrer d'ici là. */
export async function cashAhead(shop, a, due, forecast) {
  const until = a.until ? readPeriod(shop, a.until).to : monthEnd(shop.today.slice(0, 7)), w = await wages(shop, shop.today.slice(0, 7)), ch = (await shop.doc('charges')) || {}, out = [];
  if (w.rows.length) out.push({ what: 'salaries', amount: mad(w.rows.reduce((t, r) => t + r.pay * 100, 0)), date: monthEnd(shop.today.slice(0, 7)) });
  for (const l of ch.lines || []) if (l.freq === 'month' && l.versions && l.versions.length) out.push({ what: l.label, key: l.cat, amount: l.versions[l.versions.length - 1].amount, date: monthEnd(shop.today.slice(0, 7)) });
  for (const d of due) if (d.until <= until && d.amount) out.push({ what: d.kind, amount: d.amount, date: d.until });
  const sup = await shop.suppliers(), terms = new Map(sup.map((s) => [s.name, s.terms_days])), orders = await shop.purchases(add(shop.today, -45), shop.today), owed = new Map(); for (const o of orders) { const t = terms.get(o.supplier) || 0; if (!t) continue; const d = add(o.day, t); if (d >= shop.today && d <= until) owed.set(o.supplier + '|' + d, (owed.get(o.supplier + '|' + d) || 0) + o.qty * o.unit_cents); }
  for (const [k, c] of owed) out.push({ what: k.split('|')[0], amount: mad(c), date: k.split('|')[1] });
  out.sort((x, y) => (x.date < y.date ? -1 : 1));
  const inn = forecast.facts.total, buy = forecast.facts.goods_to_buy || 0, sum = out.reduce((t, x) => t + x.amount, 0), have = a.cash_now != null ? Number(a.cash_now) : null;
  const facts = { until, to_pay: out.map((x) => ({ ...x, amount: r2(x.amount) })), total_to_pay: r2(sum), sales_expected_until_then: inn, goods_to_buy_until_then: buy, left_from_those_sales: r2(inn - buy), ...(have != null ? { cash_now: have, cash_left_after_everything: r2(have + inn - buy - sum), enough: have + inn - buy - sum >= 0 } : { cash_needed_today_to_be_safe: Math.max(0, Math.round((sum - inn + buy) / 100) * 100), ask_owner: 'how much money is in the bank and the till now', note: 'cash_needed_today_to_be_safe is what the bank and the till must already hold today so that everything is paid on time. It is not a loss and nothing says it is missing: ask the owner.' }) };
  return { facts, card: { type: 'cash', until, rows: facts.to_pay, total: facts.total_to_pay, inn, buy, have, left: facts.cash_left_after_everything ?? null, need: facts.cash_needed_today_to_be_safe ?? null } };
}
export { GOODS, fold };
