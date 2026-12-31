/* Kiwi AI · ce qui mérite un regard aujourd'hui, sans qu'on le demande.
 *
 * Chaque signal vaut par l'argent ou l'urgence qu'il porte ; les plus forts passent devant.
 * Un signal sans donnée se tait. Les phrases vivent dans say.mjs, les chiffres viennent d'ici. */
import { gains } from './lead/figures.mjs';
import { add, list, dayName, monthEnd, span } from './period.mjs';
import { mad, r1, pct, rise, sameDays, net, roll } from './sales.mjs';
import { stock, menuReview } from './items.mjs';
import { supplierPrices } from './money.mjs';
import { voids, clients } from './people.mjs';
import { forecast, model } from './ahead.mjs';
import { profileOf, vatReturn, dates, ceiling } from './tax.mjs';
import { owing } from './owed.mjs';

/* La prochaine échéance ; le même jour, la plus lourde. */
const soonest = (L) => [...L].sort((a, b) => (a.until < b.until ? -1 : a.until > b.until ? 1 : b.amount - a.amount))[0];
const soft = async (fn) => { try { return await fn(); } catch (_) { return null; } };
export async function signals(shop, lang = 'fr') {
  const T = shop.today, yes = add(T, -1), out = [], push = (id, level, money, facts, ask) => out.push({ id, level, money: Math.round(money || 0), ...facts, ask });
  const M = await soft(() => model(shop)); if (!M) return [];
  const day = M.day;
  await Promise.all([
    soft(async () => { const v = day.get(yes), D = sameDays(yes).filter((d) => day.has(d)), u = D.reduce((t, d) => t + day.get(d), 0) / (D.length || 1); if (!v || !(u > 0)) return; const /** @type {any} */ c = pct(v, u); push('yesterday', c <= -12 ? 'watch' : 'good', Math.abs(v - u) / 100, { total: mad(v), usual: Math.round(mad(u)), change_pct: c, weekday: dayName(yes, lang) }, c <= -12 ? { tool: 'why_changed', args: { period: 'yesterday' } } : { tool: 'sales', args: { period: 'yesterday' } }); }),
    /* Le mois, aujourd'hui compris, contre le mois d'avant au même moment : le chiffre que donne la réponse quand on touche la tuile. */
    soft(async () => {
      const from = T.slice(0, 8) + '01', n = +T.slice(8); if (n < 4) return; const sum = (a, b) => (a > b ? [] : list(a, b)).reduce((t, d) => t + (day.get(d) || 0), 0), cur = sum(from, T), pm = add(from, -1).slice(0, 7), same = pm + T.slice(7), over = same > monthEnd(pm);
      const part = over ? 0 : (await shop.tickets({ from: same, to: same, filter: { before: shop.start(same) + shop.now - shop.start(T) } })).reduce((t, r) => t + net(r), 0), was = (over ? sum(pm + '-01', monthEnd(pm)) : sum(pm + '-01', add(same, -1))) + part;
      if (cur && was) push('month', 'good', 0, { total: mad(cur), before: mad(was), change_pct: M.first <= pm + '-01' ? rise(cur, was) : null, days: n }, { tool: 'sales', args: { period: 'this_month' } });
    }),
    soft(async () => { const /** @type {any} */ s = await stock(shop, { what: 'order', quick: true }, lang); if (s.card.type === 'order' && s.card.groups.length) { const L = s.card.groups.flatMap((g) => g.rows), urgent = L.filter((x) => x.days_left != null && x.days_left < 1.5); push('order', urgent.length ? 'act' : 'watch', s.card.total, { items: L.length, urgent: urgent.map((x) => x.name).slice(0, 4), first: L.map((x) => x.name).slice(0, 4), cost: s.card.total }, { tool: 'stock', args: { what: 'order' } }); }
      if (s.facts.missing_sizes && s.facts.missing_sizes.length) { const m = s.facts.missing_sizes[0], all = s.facts.missing_sizes.reduce((t, x) => t + x.sales_missed_per_month_estimate, 0); push('sizes', 'act', all, { item: m.item, sizes: m.empty_sizes, items: s.facts.missing_sizes.length, missed: all }, { tool: 'stock', args: {} }); }
      if (s.facts.sleeping_money_total > 1500) push('sleeping', 'watch', s.facts.sleeping_money_total, { amount: s.facts.sleeping_money_total, items: s.facts.sleeping.length, first: s.facts.sleeping.slice(0, 2).map((x) => x.item) }, { tool: 'stock', args: { what: 'dead' } }); }),
    soft(async () => { const P = await profileOf(shop), D = await dates(shop, { days: 21 }, lang), n = soonest(D.card.rows.filter((/** @type {any} */ x) => x.amount && !x.so_far)) || soonest(D.card.rows.filter((/** @type {any} */ x) => x.amount)); if (n) push('tax', span(T, n.until) <= 10 ? 'act' : 'watch', n.amount, { kind: n.kind, amount: n.amount, until: n.until, days: span(T, n.until) - 1, period: n.period, so_far: n.so_far || undefined }, { tool: 'taxes', args: { what: n.kind === 'tva' ? 'vat' : n.kind === 'ae' ? 'auto_entrepreneur' : n.kind === 'cnss' ? 'cnss' : 'dates' } }); else if (!P.done) push('taxsetup', 'watch', 0, {}, { screen: 'taxes' }); }),
    soft(async () => { const /** @type {any} */ V = await vatReturn(shop, {}, lang); if (!V.card.filed && V.facts.vat_you_could_still_recover > 50) { const b = V.facts.bills_not_counted.filter((x) => x.can_be_fixed); push('bills', 'act', V.facts.vat_you_could_still_recover, { amount: V.facts.vat_you_could_still_recover, bills: b.length, first: b[0].supplier, before: V.facts.pay_before }, { tool: 'taxes', args: { what: 'vat' } }); } }),
    soft(async () => { const /** @type {any} */ c = await ceiling(shop, {}, lang); if (c.card.type === 'ceiling' && (c.facts.will_cross || c.facts.used_pct > 85)) push('ceiling', c.facts.will_cross ? 'act' : 'watch', c.facts.will_cross ? 9999 : 500, { regime: c.facts.status, used_pct: c.facts.used_pct, left: c.facts.room_left_this_year, cross: c.facts.will_cross, cap: c.facts.ceiling }, { tool: 'taxes', args: { what: 'ceiling' } }); }),
    soft(async () => { const /** @type {any} */ s = await supplierPrices(shop, {}), u = s.facts.went_up[0]; if (u && u.extra_cost_per_month > 150) push('supplier', 'watch', u.extra_cost_per_month, { item: u.item, supplier: u.supplier, from: u.price_before, to: u.price_now, change_pct: u.change_pct, extra: Math.round(u.extra_cost_per_month), unit: u.unit }, { tool: 'supplier_prices', args: {} }); }),
    soft(async () => { const /** @type {any} */ v = await voids(shop, { period: 'this_month' }, lang), u = v.facts.unusual; if (u) push('voids', 'watch', v.facts.by_person[0].amount, { person: u.person, cancelled: u.cancelled, others: u.others_average, amount: v.facts.by_person[0].amount }, { tool: 'cancellations', args: { period: 'this_month' } }); }),
    soft(async () => { const /** @type {any} */ c = await clients(shop, { what: 'lost' }, lang); if (c.facts.people >= 3) push('lost', 'watch', c.facts.if_one_in_four_comes_back_once, { people: c.facts.people, back: Math.round(c.facts.if_one_in_four_comes_back_once), first: c.facts.list.slice(0, 2).map((x) => x.name) }, { tool: 'customers', args: { what: 'lost' } }); }),
    soft(async () => { const d = await shop.debtors(), t = d.reduce((s, x) => s + x.owedCents, 0); if (t > 30000) push('debts', 'watch', t / 100, { people: d.length, amount: mad(t), first: d[0].name }, { tool: 'customers', args: { what: 'debts' } }); }),
    /* Un fournisseur en retard, ou dont la date tombe dans les trois jours. */
    soft(async () => { const L = await owing(shop), lates = L.filter((s) => s.lateCents > 0), soon = L.filter((s) => s.next && s.next <= add(T, 3)).sort((a, b) => (a.next < b.next ? -1 : 1))[0], s = lates[0] || soon; if (!s) return; const due = s.debts.filter((d) => d.due === s.next), days = span(T, s.next || T) - 1;
      if (lates.length) push('owed', 'act', s.lateCents / 100, { first: s.name, amount: mad(s.lateCents), late: s.late, more: lates.length - 1 }, { tool: 'owed', args: lates.length > 1 ? {} : { supplier: s.name } }); else push('owed', days <= 1 ? 'act' : 'watch', due.reduce((t, d) => t + d.cents, 0) / 100, { first: s.name, amount: mad(due.reduce((t, d) => t + d.cents, 0)), due: s.next, days }, { tool: 'owed', args: { supplier: s.name } }); }),
    /* Un chèque donné qui peut passer dans les trois jours : l'argent doit y être. Un chèque reçu dont la date est arrivée : à déposer. */
    soft(async () => { const L = (await shop.cheques()).filter((c) => c.date >= add(T, -45)), out_ = L.filter((c) => c.given && c.status === 'issued' && c.date <= add(T, 3)).sort((a, b) => (a.date < b.date ? -1 : 1)), got = L.filter((c) => !c.given && c.status === 'received' && c.date <= T).sort((a, b) => b.cents - a.cents), c = out_[0] || got[0]; if (!c) return; push('cheque', c.given ? 'act' : 'watch', c.cents / 100, { given: c.given, first: c.name || c.number, amount: mad(c.cents), due: c.date, days: span(T, c.date > T ? c.date : T) - 1, more: (c.given ? out_ : got).length - 1 }, { tool: 'cheques', args: { what: c.given ? 'given' : 'received' } }); }),
    soft(async () => { const m = await menuReview(shop, {}), x = (m.facts.reprice || [])[0], y = (m.facts.remove || [])[0]; if (x || y) push('menu', 'watch', x ? Math.max(300, x.gain_per_month_if_same_quantity) : 300, { reprice: x && x.name, price: x && x.price, idea: x && x.price_idea, gain: x && x.gain_per_month_if_same_quantity, remove: y && y.name, removable: (m.facts.remove || []).length }, { tool: 'menu_review', args: {} }); }),
    soft(async () => { const /** @type {any} */ f = await forecast(shop, { period: 'tomorrow' }, lang); push('tomorrow', 'good', 0, { total: f.facts.total, lo: f.facts.range[0], hi: f.facts.range[1], weekday: f.facts.weekday, special: f.facts.special }, { tool: 'forecast', args: { period: 'tomorrow' } }); }),
    soft(async () => { const memo = await shop.memo(), g = (memo.goals || {})[T.slice(0, 7)]; if (g) { const done = list(T.slice(0, 8) + '01', T).reduce((t, d) => t + (day.get(d) || 0), 0), exp = list(add(T, 1), monthEnd(T.slice(0, 7))).reduce((t, d) => t + M.at(d).v, 0), left = span(T, monthEnd(T.slice(0, 7))) - 1; push('goal', mad(done + exp) >= g.amount ? 'good' : 'watch', Math.max(0, g.amount - mad(done + exp)), { goal: g.amount, done: mad(done), pct: r1(mad(done) / g.amount * 100), need: left ? Math.round(Math.max(0, g.amount - mad(done)) / left) : 0, days: left, on_track: mad(done + exp) >= g.amount }, { tool: 'goal', args: {} }); }
      for (const r of (memo.reminders || []).filter((x) => x && !x.done && x.day <= T)) push('reminder', 'act', 1e6, { text: String(r.text).slice(0, 200), key: r.id }, null); }),
  ]);
  const W = { act: 2, watch: 1, good: 0 };
  return out.sort((a, b) => W[b.level] - W[a.level] || b.money - a.money);
}
export async function brief(shop, a = {}, lang = 'fr') { const L = await signals(shop, lang); if (!L.length) return { facts: { nothing: 'no sales in Kiwi yet' }, card: null }; const t = (await shop.tickets({ from: shop.today, to: shop.today })).reduce((s, r) => ({ n: s.n + r.n, c: s.c + r.pos - r.neg }), { n: 0, c: 0 }), G = gains({ what_matters_most_first: L.slice(0, 9) }); /* « comment vendre plus ? » : la fiche montre les points du texte, pas la TVA à payer */
  return { facts: { today: shop.today, today_so_far: { total: mad(t.c), tickets: t.n }, what_matters_most_first: L.slice(0, 9).map(({ ask, money, level, ...x }) => ({ importance: level, ...x })) }, card: { type: 'brief', rows: L.slice(0, 6) }, ...(G.length ? { cards: { advice: { type: 'brief', rows: G } } } : {}) }; }
export { net, roll };
