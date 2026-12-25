/* Kiwi AI · assez d'argent pour payer ? Et les chèques en route.
 *
 * Ce qui doit sortir d'ici un jour donné : la paie de chaque fin de mois, les charges fixes, les impôts, ce qu'on doit aux
 * fournisseurs, les chèques donnés et pas encore débités. Ce qui devrait entrer : les ventes prévues, moins la marchandise à
 * racheter, et les chèques des clients. Compté jour après jour (tight.mjs) : une somme juste au 31 peut manquer le 28. */
import { add, addMonth, monthEnd, list } from './period.mjs';
import { mad, net, Ask } from './sales.mjs';
import { houses } from './house.mjs';
import { wages } from './money.mjs';
import { forecast } from './ahead.mjs';
import { dates } from './tax.mjs';
import { owing, untilOf } from './owed.mjs';
import { tight } from './tight.mjs';

/* Au-delà de cent jours, une prévision ne vaut plus rien. Un chèque dont la date est passée depuis deux mois a été présenté, ou ne le sera plus. */
const FAR = 100, AFTER = 7, STALE = 60, r2 = (v) => Math.round(v * 100) / 100, sum = (L, f) => L.reduce((t, x) => t + f(x), 0);
const byDate = (x, y) => (x.date < y.date ? -1 : x.date > y.date ? 1 : y.amount - x.amount);

/* La paie d'un mois qui n'est pas fini : le contrat ; pour qui est payé à l'heure, au moins le dernier mois complet, ses heures n'étant pas encore pointées. */
async function payroll(shop, m) {
  const [W, P, T] = [await wages(shop, m), await wages(shop, addMonth(shop.today.slice(0, 7), -1)), await shop.team()], net = new Map(W.rows.map((r) => [r.id, r.netCents]));
  for (const r of P.rows) { const w = T.members.find((x) => x.id === r.id); if (w && !(w.pay > 0) && w.hourly > 0 && (!w.until || w.until >= m + '-01')) net.set(r.id, Math.max(net.get(r.id) || 0, r.netCents)); }
  return [...net.values()].reduce((t, v) => t + v, 0);
}
/* Tout ce qui doit sortir d'aujourd'hui à `to`. Une dette en retard ou sans date convenue compte dès aujourd'hui : le fournisseur peut la demander demain. */
export async function toPay(shop, to, lang = 'fr') {
  const T = shop.today, out = [];
  for (let m = T.slice(0, 7); monthEnd(m) <= to; m = addMonth(m, 1)) {
    const day = monthEnd(m), pay = await payroll(shop, m); if (pay) out.push({ what: 'salaries', amount: mad(pay), date: day });
    for (const c of await shop.charges(m)) out.push({ what: c.name, key: c.cat, amount: mad(c.cents), date: day });
  }
  /* La période d'impôt en cours n'a pas fini de grossir : au moins autant que la dernière complète. */
  const tax = (await dates(shop, { until: to }, lang).then((r) => r.card.rows, () => [])).filter((/** @type {any} */ d) => d.amount && d.until <= to), full = (k) => Math.max(0, ...tax.filter((/** @type {any} */ x) => x.kind === k && !x.so_far).map((/** @type {any} */ x) => x.amount));
  for (const /** @type {any} */ d of tax) out.push({ what: d.kind, amount: d.so_far ? Math.max(d.amount, full(d.kind)) : d.amount, date: d.until, ...(d.so_far || d.estimate ? { about: true } : {}) });
  for (const s of await owing(shop)) {
    if (!(s.cents > 0)) continue; const by = new Map();
    for (const d of s.debts) { const date = d.due && d.due > T ? d.due : T, k = d.late ? 'late' : d.due || 'open'; if (date > to) continue; const x = by.get(k) || { what: s.name, who: 'supplier', amount: 0, date, ...(d.late ? { late: 0 } : d.due ? {} : { no_date: true }) }; x.amount = r2(x.amount + mad(d.cents)); if (d.late) x.late = Math.max(x.late, d.late); by.set(k, x); }
    out.push(...by.values());
  }
  for (const c of await shop.cheques()) if (c.given && c.status === 'issued' && c.date <= to && c.date >= add(T, -STALE)) out.push({ what: c.name || c.number, who: 'cheque', ...(c.number ? { number: c.number } : {}), amount: mad(c.cents), date: c.date > T ? c.date : T });
  return out.sort(byDate);
}

/* « Salaires 24 340, factures 13 120… » : une sorte par ligne, la plus lourde d'abord. */
export function byKind(rows) { const G = new Map(); for (const x of rows) { const k = x.who === 'supplier' ? 'suppliers' : x.who === 'cheque' ? 'cheques_given' : x.key || x.what, g = G.get(k) || { what: k, amount: 0, count: 0 }; g.amount = r2(g.amount + x.amount); g.count++; if (x.key === 'other') g.name = x.what; G.set(k, g); } return [...G.values()].sort((a, b) => b.amount - a.amount); }
export async function cashAhead(shop, a = {}, lang = 'fr') {
  const T = shop.today, asked = a.until ? untilOf(shop, a.until) : monthEnd(T.slice(0, 7)), until = asked > add(T, FAR) ? add(T, FAR) : asked; if (until < T) throw new Ask('date-in-the-past', { date: until });
  const all = await toPay(shop, add(until, AFTER), lang), rows = all.filter((x) => x.date <= until), after = all.filter((x) => x.date > until).sort((x, y) => y.amount - x.amount).slice(0, 2).sort(byDate);
  /* Une boutique sans vente encore : ce qu'il faut payer se dit quand même. */
  const /** @type {any} */ F = await forecast(shop, { period: until === T ? 'today' : `${T}..${until}` }, lang).catch((e) => { if (rows.length && e.code === 'no-sales-yet') return null; throw e; });
  const day = new Map(F ? F.card.series.filter((x) => x.next).map((x) => [x.d, x.v]) : []), whole = sum([...day.values()], (v) => v), rate = whole ? (F.facts.goods_to_buy || 0) / whole : 0, sold = mad(sum(await shop.tickets({ from: T, to: T }), net));
  /* Ce qui est déjà vendu aujourd'hui est déjà dans la caisse. */
  const inn = (d) => (d === T ? Math.max(0, (day.get(d) || 0) - sold) : day.get(d) || 0), D = list(T, until), back = (await shop.cheques()).filter((c) => !c.given && ['received', 'deposited'].includes(c.status) && c.date <= until && c.date >= add(T, -STALE)).map((c) => ({ d: c.date > T ? c.date : D[Math.min(1, D.length - 1)], v: mad(c.cents) }));
  const flow = D.map((d) => ({ d, v: r2(inn(d) * (1 - rate) + sum(back.filter((c) => c.d === d), (c) => c.v)) })), sales = Math.round(sum(D, inn)), buy = Math.round(sales * rate), owe = r2(sum(rows, (x) => x.amount)), paid = r2(sum(back, (c) => c.v)), have = a.cash_now != null ? Number(a.cash_now) : null, B = tight(flow, rows, have || 0), need = B.low < 0 ? Math.ceil(-B.low / 100) * 100 : 0;
  const facts = { until, total_to_pay: owe, by_kind: byKind(rows).map(({ count, name, ...x }) => (name && count === 1 ? { ...x, what: name } : x)), to_pay: rows.slice(0, 16), ...(F ? { sales_expected_until_then: sales, goods_to_buy_until_then: buy, left_from_those_sales: sales - buy } : { sales_expected_until_then: 'unknown: no sales in Kiwi yet' }), ...(paid ? { customer_cheques_to_cash_until_then: paid } : {}),
    ...(have != null ? { cash_now: have, enough: B.low >= 0, cash_left_after_everything: B.end, ...(B.low < 0 ? { short_by: r2(-B.low), short_on: B.day } : B.low < B.end - 1 ? { tightest_day: B.day, left_that_day: B.low } : {}) }
      : { cash_needed_today_to_be_safe: need, ...(need && B.day !== T ? { needed_for: B.day } : {}), ask_owner: 'how much money is in the bank and the till now', note: 'cash_needed_today_to_be_safe is what the bank and the till must already hold today so that everything is paid on time. It is not a loss and nothing says it is missing: ask the owner.' }),
    ...(after.length ? { just_after_that: after } : {}) };
  return { facts, card: { type: 'cash', until, rows, flow, inn: F ? sales : null, buy, back: paid, have, after } };
}

/* Les chèques et les effets : ceux qui vont être débités, ceux qu'il faut porter à la banque, ceux qui sont revenus impayés. */
export async function cheques(shop, a = {}) {
  const T = shop.today; let all = await shop.cheques(); if (!all.length) throw new Ask('no-cheques');
  /* « Les chèques de Torréfaction Médina » : les siens, et rien d'autre. */
  const who = a.name ? houses(a.name, [...new Set(all.map((c) => c.name).filter(Boolean))]) : null; if (who) { if (!who.length) throw new Ask('no-cheques', { asked: String(a.name).slice(0, 60) }); all = all.filter((c) => who.includes(c.name)); }
  const to = a.until ? untilOf(shop, a.until) : null, mine = all.filter((c) => (a.what === 'given' ? c.given : a.what === 'received' ? !c.given : true) && (!to || c.date <= to)), of = (f) => mine.filter(f);
  const given = of((c) => c.given && c.status === 'issued'), got = of((c) => !c.given && ['received', 'deposited'].includes(c.status)), bad = of((c) => ['rejected', 'in_litigation'].includes(c.status));
  const line = (c) => ({ name: c.name || c.number, amount: mad(c.cents), date: c.date, ...(c.date < T ? { date_passed: true } : {}), ...(c.number ? { number: c.number } : {}), ...(c.lcn ? { kind: 'bill of exchange' } : {}), ...(c.status === 'deposited' ? { at_the_bank: true } : {}) }), pack = (L) => ({ count: L.length, total: mad(sum(L, (c) => c.cents)), list: L.slice(0, 6).map(line) });
  const facts = { ...(who ? { of: who.length > 1 ? who : who[0] } : {}), ...(to ? { until: to } : {}), ...(a.what !== 'received' ? { given_not_debited_yet: pack(given) } : {}), ...(a.what !== 'given' ? { received_to_cash: pack(got) } : {}), ...(bad.length ? { came_back_unpaid: { ...pack(bad), given_by_the_shop: bad.filter((c) => c.given).length } } : {}) };
  const row = (c) => ({ ...line(c), given: c.given, bank: c.bank, bad: bad.includes(c) });
  return { facts, card: given.length || got.length || bad.length ? { type: 'cheques', ...(who ? { of: who[0] } : {}), until: to, given: given.slice(0, 40).map(row), got: got.slice(0, 40).map(row), bad: bad.slice(0, 20).map(row), sums: { given: mad(sum(given, (c) => c.cents)), got: mad(sum(got, (c) => c.cents)), bad: mad(sum(bad, (c) => c.cents)) } } : null };
}
