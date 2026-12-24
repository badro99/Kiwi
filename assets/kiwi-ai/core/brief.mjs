/* Kiwi AI · ce qui mérite un regard aujourd'hui, sans qu'on le demande.
 *
 * Chaque signal vaut par l'argent ou l'urgence qu'il porte ; les plus forts passent devant.
 * Un signal sans donnée se tait. Les phrases vivent dans say.mjs, les chiffres viennent d'ici. */
import { add, list, dow, dayName, monthEnd, span } from './period.mjs';
import { mad, r1, pct, net, roll } from './sales.mjs';
import { stock, menuReview } from './items.mjs';
import { supplierPrices } from './money.mjs';
import { voids, clients } from './people.mjs';
import { forecast, model, med } from './ahead.mjs';
import { profileOf, vatReturn, dates, ceiling } from './tax.mjs';

const soft = async (fn) => { try { return await fn(); } catch (_) { return null; } };
export async function signals(shop, lang = 'fr') {
  const T = shop.today, yes = add(T, -1), out = [], push = (id, level, money, facts, ask) => out.push({ id, level, money: Math.round(money || 0), ...facts, ask });
  const M = await soft(() => model(shop)); if (!M) return [];
  const day = M.day, past = (d, n = 8) => list(add(d, -7 * n), add(d, -1)).filter((x) => dow(x) === dow(d) && day.get(x)).map((x) => day.get(x));
  await Promise.all([
    soft(async () => { const v = day.get(yes), u = med(past(yes)); if (!v || !u) return; const c = pct(v, u); push('yesterday', c <= -12 ? 'watch' : 'good', Math.abs(v - u) / 100, { total: mad(v), usual: Math.round(mad(u)), change_pct: c, weekday: dayName(yes, lang) }, c <= -12 ? { tool: 'why_changed', args: { period: 'yesterday' } } : { tool: 'sales', args: { period: 'yesterday' } }); }),
    soft(async () => { const from = T.slice(0, 8) + '01', n = +T.slice(8) - 1; if (n < 3) return; const cur = list(from, yes).reduce((t, d) => t + (day.get(d) || 0), 0), pm = add(from, -1).slice(0, 7), was = list(pm + '-01', [add(pm + '-01', n - 1), monthEnd(pm)].sort()[0]).reduce((t, d) => t + (day.get(d) || 0), 0); if (cur && was) push('month', 'good', 0, { total: mad(cur), before: mad(was), change_pct: pct(cur, was), days: n }, { tool: 'sales', args: { period: 'this_month' } }); }),
    soft(async () => { const s = await stock(shop, { what: 'order' }, lang); if (s.card.type === 'order' && s.card.groups.length) { const L = s.card.groups.flatMap((g) => g.rows), urgent = L.filter((x) => x.days_left != null && x.days_left < 1.5); push('order', urgent.length ? 'act' : 'watch', s.card.total, { items: L.length, urgent: urgent.map((x) => x.name).slice(0, 4), first: L.map((x) => x.name).slice(0, 4), cost: s.card.total }, { tool: 'stock', args: { what: 'order' } }); }
      if (s.facts.missing_sizes && s.facts.missing_sizes.length) { const m = s.facts.missing_sizes[0], all = s.facts.missing_sizes.reduce((t, x) => t + x.sales_missed_per_month_estimate, 0); push('sizes', 'act', all, { item: m.item, sizes: m.empty_sizes, items: s.facts.missing_sizes.length, missed: all }, { tool: 'stock', args: {} }); }
      if (s.facts.sleeping_money_total > 1500) push('sleeping', 'watch', s.facts.sleeping_money_total, { amount: s.facts.sleeping_money_total, items: s.facts.sleeping.length, first: s.facts.sleeping.slice(0, 2).map((x) => x.item) }, { tool: 'stock', args: { what: 'dead' } }); }),
    soft(async () => { const P = await profileOf(shop), D = await dates(shop, { days: 21 }, lang), n = D.card.rows.filter((x) => x.amount && !x.so_far)[0] || D.card.rows.filter((x) => x.amount)[0]; if (n) push('tax', span(T, n.until) <= 10 ? 'act' : 'watch', n.amount, { kind: n.kind, amount: n.amount, until: n.until, days: span(T, n.until) - 1, period: n.period, so_far: n.so_far || undefined }, { tool: 'taxes', args: { what: n.kind === 'tva' ? 'vat' : n.kind === 'ae' ? 'auto_entrepreneur' : n.kind === 'cnss' ? 'cnss' : 'dates' } }); else if (!P.done) push('taxsetup', 'watch', 0, {}, { screen: 'taxes' }); }),
    soft(async () => { const V = await vatReturn(shop, {}, lang); if (V.facts.vat_you_could_still_recover > 50) { const b = V.facts.bills_not_counted.filter((x) => x.can_be_fixed); push('bills', 'act', V.facts.vat_you_could_still_recover, { amount: V.facts.vat_you_could_still_recover, bills: b.length, first: b[0].supplier, before: V.facts.pay_before }, { tool: 'taxes', args: { what: 'vat' } }); } }),
    soft(async () => { const c = await ceiling(shop, {}, lang); if (c.card.type === 'ceiling' && (c.facts.will_cross || c.facts.used_pct > 85)) push('ceiling', c.facts.will_cross ? 'act' : 'watch', c.facts.will_cross ? 9999 : 500, { regime: c.facts.status, used_pct: c.facts.used_pct, left: c.facts.room_left_this_year, cross: c.facts.will_cross, cap: c.facts.ceiling }, { tool: 'taxes', args: { what: 'ceiling' } }); }),
    soft(async () => { const s = await supplierPrices(shop, {}), u = s.facts.went_up[0]; if (u && u.extra_cost_per_month > 150) push('supplier', 'watch', u.extra_cost_per_month, { item: u.item, supplier: u.supplier, from: u.price_before, to: u.price_now, change_pct: u.change_pct, extra: Math.round(u.extra_cost_per_month), unit: u.unit }, { tool: 'supplier_prices', args: {} }); }),
    soft(async () => { const v = await voids(shop, { period: 'this_month' }, lang), u = v.facts.unusual; if (u) push('voids', 'watch', v.facts.by_person[0].amount, { person: u.person, cancelled: u.cancelled, others: u.others_average, amount: v.facts.by_person[0].amount }, { tool: 'cancellations', args: { period: 'this_month' } }); }),
    soft(async () => { const c = await clients(shop, { what: 'lost' }, lang); if (c.facts.people >= 3) push('lost', 'watch', c.facts.if_one_in_four_comes_back_once, { people: c.facts.people, back: Math.round(c.facts.if_one_in_four_comes_back_once), first: c.facts.list.slice(0, 2).map((x) => x.name) }, { tool: 'customers', args: { what: 'lost' } }); }),
    soft(async () => { const d = await shop.debtors(), t = d.reduce((s, x) => s + x.owedCents, 0); if (t > 30000) push('debts', 'watch', t / 100, { people: d.length, amount: mad(t), first: d[0].name }, { tool: 'customers', args: { what: 'debts' } }); }),
    soft(async () => { const m = await menuReview(shop, {}), x = (m.facts.reprice || [])[0], y = (m.facts.remove || [])[0]; if (x || y) push('menu', 'watch', 300, { reprice: x && x.item, remove: y && y.item, removable: (m.facts.remove || []).length }, { tool: 'menu_review', args: {} }); }),
    soft(async () => { const f = await forecast(shop, { period: 'tomorrow' }, lang); push('tomorrow', 'good', 0, { total: f.facts.total, lo: f.facts.range[0], hi: f.facts.range[1], weekday: f.facts.weekday, special: f.facts.special }, { tool: 'forecast', args: { period: 'tomorrow' } }); }),
    soft(async () => { const memo = await shop.memo(), g = (memo.goals || {})[T.slice(0, 7)]; if (g) { const done = list(T.slice(0, 8) + '01', T).reduce((t, d) => t + (day.get(d) || 0), 0), exp = list(add(T, 1), monthEnd(T.slice(0, 7))).reduce((t, d) => t + M.at(d).v, 0), left = span(T, monthEnd(T.slice(0, 7))) - 1; push('goal', mad(done + exp) >= g.amount ? 'good' : 'watch', Math.max(0, g.amount - mad(done + exp)), { goal: g.amount, done: mad(done), pct: r1(mad(done) / g.amount * 100), need: left ? Math.round(Math.max(0, g.amount - mad(done)) / left) : 0, days: left, on_track: mad(done + exp) >= g.amount }, { tool: 'goal', args: {} }); }
      for (const r of (memo.reminders || []).filter((x) => x && !x.done && x.day <= T)) push('reminder', 'act', 1e6, { text: String(r.text).slice(0, 200), key: r.id }, null); }),
  ]);
  const W = { act: 2, watch: 1, good: 0 };
  return out.sort((a, b) => W[b.level] - W[a.level] || b.money - a.money);
}
export async function brief(shop, a = {}, lang = 'fr') { const L = await signals(shop, lang); if (!L.length) return { facts: { nothing: 'no sales in Kiwi yet' }, card: null }; return { facts: { today: shop.today, what_matters_most_first: L.slice(0, 9).map(({ ask, money, level, ...x }) => ({ importance: level, ...x })) }, card: { type: 'brief', rows: L.slice(0, 6) } }; }
export { net, roll };
