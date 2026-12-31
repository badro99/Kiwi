/* Kiwi AI · les impôts d'une année entière : l'impôt sur le bénéfice et ce qu'il en reste à payer, la cotisation
 * minimale, le forfait, et le statut qui coûterait le moins à cette boutique.
 *
 * L'année dont on parle : en janvier c'est encore l'année finie, celle qu'on déclare ; après la date (`until`), celle qui
 * court. Kiwi n'en connaît parfois qu'un bout : `since` dit depuis quand, et l'année entière vient du rythme de ces jours-là. */
import { add, monthEnd } from './period.mjs';
import { mad, readPeriod, Ask } from './sales.mjs';
import { result, netSales, wages, monthDays } from './money.mjs';
import { profileOf, need, turnover, cardShare, monthsOpen, done, filedFact, sinceFor } from './tax-who.mjs';
import * as MA from './tax-ma.mjs';
import { notesFor } from './law-notes.mjs';

/* `only` : une année précise ; `live` : jusqu'à aujourd'hui, pas jusqu'au dernier mois fini. Rien si Kiwi n'existait pas encore. */
async function yearOf(shop, P, until, /** @type {any} */ { live, only } = {}) {
  const now = +shop.today.slice(0, 4), first = (await shop.firstDay()) || shop.today, past = only ? only < now : first <= `${now - 1}-12-17` && MA.movedDay(`${now}-${until}`).day >= shop.today, y = only || (past ? now - 1 : now), jan = `${y}-01-01`, end = `${y}-12-31`; if (first > end || y > now) return null;
  const from = first > jan ? first : jan, last = add(shop.today.slice(0, 7) + '-01', -1), since = await sinceFor(shop, P, jan), to = past ? end : live ? shop.today : last > from ? last : [add(shop.today, -1), from].sort().pop();
  return { y, from, to, end, past, since, days: MA.daysBetween(from, to) + 1, span: MA.daysBetween(since ? jan : from, end) + 1 };
}
const estimated = (Y) => (Y.since ? { estimated_from_sales_since: Y.since } : {});

/* ── l'impôt sur le bénéfice ── */
const BOSS = /patron|propri[eé]t|owner|associ[eé]|g[eé]rant.?associ|مول|صاحب/i, SELLS = /restaur|boulang|aliment|commerce|materiaux|artisanat/i;
/* En son nom, ce que le patron prend pour lui n'est pas une charge (art. 35) : on le remet dans le bénéfice. */
async function bossPay(shop, from, to) { let pay = 0, all = 0; for (let m = from.slice(0, 7); m <= to.slice(0, 7); m = add(monthEnd(m), 1).slice(0, 7)) { const L = (await wages(shop, m)).rows.filter((r) => BOSS.test(r.job || '')), a = m + '-01' > from ? m + '-01' : from, b = monthEnd(m) < to ? monthEnd(m) : to, part = (MA.daysBetween(a, b) + 1) / monthDays(m); pay += L.reduce((t, r) => t + r.pay * 100, 0) * part; all += L.reduce((t, r) => t + r.totalCostCents, 0) * part; } return { pay, social: Math.max(0, all - pay) }; }
/* Payés en espèces, les achats chez un même fournisseur ne comptent que jusqu'à 5 000 MAD par jour et 50 000 par mois (art. 11-II). */
async function cashOver(shop, from, to) {
  const day = new Map(), month = new Map(), put = (m, k, v) => m.set(k, (m.get(k) || 0) + v); for (const e of await shop.bills(from, to)) if (e.method === 'cash' && e.supplier) { put(day, e.supplier + '|' + e.date, e.amountCents); put(month, e.supplier + '|' + e.date.slice(0, 7), e.amountCents); }
  const over = (m, top) => [...m.values()].reduce((t, v) => t + Math.max(0, v - top), 0), at = to < '2026-01-01' ? '2026-01-01' : to; return Math.max(over(day, MA.rule('tva.especes.jour', at).value), over(month, MA.rule('tva.especes.mois', at).value));
}
/* L'année d'une boutique, sur douze mois : ventes sans TVA, bénéfice, impôt, et ce qui manque pour y croire. */
async function yearFor(shop, P, Y) {
  const R = await result(shop, Y.from, Y.to), k = Y.span / Y.days, B = P.company ? { pay: 0, social: 0 } : await bossPay(shop, Y.from, Y.to), mine = { pay: Math.min(B.pay, R.staff), social: Math.min(B.social, R.extra) }, card = Math.min(1, await cardShare(shop, Y.from, Y.to)), team = (await shop.team()).members.some((m) => !BOSS.test(m.job || '')), open = P.done ? monthsOpen(P, Y.end) : null;
  const gaps = [...(R.known < 0.5 && (P.family === 'commerce' || SELLS.test(P.activity)) ? ['goods'] : []), ...(!R.staff && team ? ['salaries'] : []), ...(R.other.length ? [] : ['bills'])];
  return { R, k, card, open, gaps, mine, mineCents: (mine.pay + mine.social) * k, ttc: Math.round(R.ttc * k), ht: Math.round(R.sales * k), profit: Math.round((R.profit + mine.pay + mine.social) * k) };
}
const taxOf = (P, F, day) => MA.profitYear({ day, company: P.company, turnoverCents: F.ht, profitCents: F.profit, dependents: P.dependents, monthsOpen: F.open, cardCents: Math.round(F.ht * F.card), simplified: P.regime === 'rns' });
/* Les acomptes d'une société : un quart de l'impôt de l'année d'avant, quand Kiwi l'a en entier (art. 170). */
export async function instalment(shop, P, y) { const Y = await yearOf(shop, P, '', { only: y - 1 }); if (!Y || Y.since) return null; const F = await yearFor(shop, P, Y); return F.gaps.length ? null : MA.roundPay(taxOf(P, F, Y.end).dueCents / 4); }
/* Ce qui est déjà versé pour une année : la cotisation minimale de janvier (art. 144-I-E), ou les quatre acomptes. */
async function already(shop, P, y, T) {
  if (!P.company) { const f = done(P, 'cm:' + y); return { cents: f ? Math.round(f.amount * 100) : MA.roundPay(T.minimumCents), n: 1 }; }
  const one = await instalment(shop, P, y), L = [1, 2, 3, 4].map((q) => { const f = done(P, `is-acompte:${y}-T${q}`); return f ? Math.round(f.amount * 100) : one; }); return L.some((v) => v == null) ? null : { cents: L.reduce((/** @type {any} */ t, /** @type {any} */ v) => t + v, 0), n: 4 };
}
/* Où l'impôt commence et ce que chaque tranche prend, pour qui veut suivre le calcul. */
const steps = (P, F, day) => (P.company ? [{ pct: MA.rule('is.taux', day).value / 100, on: mad(MA.roundBase(Math.max(0, F.profit))) }] : MA.irYear({ taxableCents: F.profit, dependents: P.dependents, day }).steps.map((s) => ({ pct: s.rate / 100, on: mad(s.to - s.from), tax: mad(s.tax) })));

export async function profitTax(shop, a = {}, lang = 'fr') {
  const P = need(await profileOf(shop)); if (P.regime === 'cpu') return flat(shop, {}, lang); if (P.regime === 'none') return yearTax(shop, {}, lang); if (!(await shop.firstDay())) throw new Ask('no-sales-yet');
  const legal = P.company ? '03-31' : '04-30', want = a.period ? +readPeriod(shop, a.period).to.slice(0, 4) : 0, Y = await yearOf(shop, P, legal, { only: want <= +shop.today.slice(0, 4) ? want : 0 }); if (!Y) throw new Ask('before-first-sale', { first_sale: await shop.firstDay() });
  const { y } = Y, F = await yearFor(shop, P, Y), T = taxOf(P, F, Y.end), /** @type {any} */ paid = await already(shop, P, y, T), left = paid ? Math.max(0, T.dueCents - paid.cents) : T.dueCents, due = MA.movedDay(`${y + 1}-${legal}`), id = (P.company ? 'is:' : 'ir:') + y, filed = done(P, id), cash = Math.round(await cashOver(shop, Y.from, Y.to));
  /* Le barème de 2027 est daté par année civile, et l'impôt se calcule au taux en vigueur à la date de dépôt (art. 163-II-A) : pour les bénéfices de 2026, le doute se dit. */
  const other = y === 2026 && !P.company ? taxOf(P, F, `${y + 1}-12-31`) : null, twin = other && Math.abs(other.dueCents - T.dueCents) >= 100 ? Math.max(0, other.dueCents - paid.cents) : null, fam = MA.rule('ir.famille', Y.end).value;
  const checks = [{ id: 'finished', ok: Y.past, day: Y.end }, ...(Y.since ? [{ id: 'since', ok: false, day: Y.since }] : []), ...(F.gaps.length ? [{ id: 'costs', ok: false, gaps: F.gaps }] : []), ...(P.company || P.familySaid ? [] : [{ id: 'family', ok: false, each: mad(fam.each) }]), ...(cash > 0 ? [{ id: 'cash', ok: false, amount: mad(cash) }] : [])];
  const facts = { tax: P.company ? 'company tax (IS)' : 'income tax on the profit', year: y, ...(Y.past ? { year_finished: true } : {}), ...estimated(Y), from_figures: Y.span === Y.days ? `${Y.from} to ${Y.to}, the whole year` : `${Y.from} to ${Y.to}, projected on the year`, sales_without_vat: Math.round(mad(F.ht)), profit: Math.round(mad(F.profit)), income_tax: mad(T.taxCents), ...(T.onMinimum ? { on_the_minimum: true } : {}), minimum_contribution: mad(MA.roundPay(T.minimumCents)), ...(paid ? { already_paid_for_this_year: mad(paid.cents), left_to_pay: mad(left) } : { instalments_unknown: 'the four instalments already paid come off this amount', tax_before_instalments: mad(T.dueCents) }), pay_before: due.day, ...(due.moved ? { legal_date: `${y + 1}-${legal}` } : {}), ...(twin != null ? { left_to_pay_with_2027_scale: mad(twin), which_scale: 'the text does not say clearly which scale applies to the profits of 2026: ask an accountant' } : {}), ...(F.gaps.length ? { costs_missing_in_kiwi: F.gaps, so: 'the real tax is probably lower' } : {}), ...(F.mineCents > 0 ? { owner_pay_not_deducted: mad(F.mineCents) } : {}), ...(cash > 0 ? { cash_purchases_not_deductible: mad(cash) } : {}), ...(F.profit < 0 ? { rule: notesFor('loss_carry', lang)[0].text } : {}), estimate: 'depends on the costs entered in Kiwi and on the owner’s other income', ...filedFact(filed, shop) };
  return { facts, card: { type: 'income', id, filed, checks, company: P.company, of: y, title: String(y), hero: mad(paid ? left : T.dueCents), date: due.day, live: !Y.past, since: Y.since, profit: facts.profit, sales: facts.sales_without_vat, tax: mad(T.taxCents), min: T.onMinimum ? mad(MA.roundPay(T.minimumCents)) : 0, paid: paid ? mad(paid.cents) : null, steps: steps(P, F, Y.end), free: P.company ? 0 : mad(MA.rule('ir.bareme', Y.end).value[0][0]), off: P.company ? 0 : mad(MA.irYear({ taxableCents: F.profit, dependents: P.dependents, day: Y.end }).reliefCents), twin: twin == null ? null : mad(twin), sure: !F.gaps.length, costs: costRows(F), mine: mad(F.mineCents), from: Y.from, to: Y.to } };
}
/* Du chiffre d'affaires au bénéfice, ligne par ligne, sur l'année. */
const costRows = ({ R, k, mine }) => [{ k: 'goods', v: mad(R.cogs * k) }, { k: 'staff_pay', v: mad((R.staff - mine.pay) * k) }, { k: 'employer_social_charges_estimate', v: mad((R.extra - mine.social) * k) }, ...[...R.fees.list, ...R.other].map((x) => ({ k: x.cat, v: mad(x.cents * k) }))].filter((x) => x.v >= 1);

/* ── la cotisation minimale ── */
export async function minimum(shop, a = {}, lang = 'fr') {
  const P = need(await profileOf(shop)); if (P.regime === 'ae' || P.regime === 'cpu') return { facts: { status: P.regime, minimum_contribution: 0, exempt: 'no minimum contribution under this regime' }, card: { type: 'note', note: 'minimum_tax' } }; if (!(await shop.firstDay())) throw new Ask('no-sales-yet');
  const /** @type {any} */ Y = await yearOf(shop, P, P.company ? '03-31' : '01-31', { live: true }), y = Y.y, ht = (await netSales(shop, Y.from, Y.to)).sales, open = monthsOpen(P, Y.end), one = (cents) => MA.roundPay(MA.minimumTax({ turnoverCents: Math.round(cents), company: P.company, monthsOpen: null, day: Y.end })), est = one(ht / Y.days * Y.span), soFar = Y.since ? est : one(ht), free = open != null && open < MA.rule('cm.exonereMois', Y.end).value;
  const legal = P.company ? `${y + 1}-03-31` : `${y + 1}-01-31`, due = MA.movedDay(legal), id = P.company ? null : 'cm:' + y, filed = id && done(P, id);
  const facts = { year: y, ...(Y.past ? { year_finished: true } : {}), ...estimated(Y), rate_pct: 0.25, at_least: P.company ? 3000 : 1500, sales_without_vat_this_year: mad(ht), minimum_contribution: mad(soFar), full_year_estimate: mad(est), pay_before: due.day, ...(due.moved ? { legal_date: legal } : {}), ...(free ? { exempt: `not due during the first three years (open since ${P.startedOn.slice(0, 7)})` } : open == null ? { to_confirm: 'nothing is due during the first three years: the opening date is not known' } : { months_open: open }), meaning: 'paid even without profit; it comes off the income tax when that is higher', ...filedFact(filed, shop) };
  return { facts, card: { type: 'minimum', id, filed, hero: facts.minimum_contribution, year: facts.full_year_estimate, of: y, live: !Y.past, since: Y.since, date: facts.pay_before, exempt: free } };
}

/* ── l'impôt de l'année, et le statut qui coûterait le moins ── */
export async function yearTax(shop, a = {}, lang = 'fr') {
  const P = await profileOf(shop); if (!(await shop.firstDay())) throw new Ask('no-sales-yet'); const /** @type {any} */ Y = await yearOf(shop, P, '04-30'), /** @type {any} */ { y } = Y, /** @type {any} */ F = await yearFor(shop, P, Y);
  /* Sans TVA à facturer, les prix restent les mêmes : à ces statuts-là, tout ce qui entre compte. */
  const at = (day) => MA.compareRegimes({ day, family: P.family, activity: P.activity, turnoverCents: F.ht, grossCents: F.ttc, cardCents: Math.round(F.ht * F.card), profitCents: F.profit, dependents: P.dependents, monthsOpen: F.open }), now = at(Y.end), next = at(`${y + 1}-12-31`);
  const name = { ae: 'auto-entrepreneur', cpu: 'flat regime (CPU)', rns: 'simplified regime', rnr: 'real regime (own name)', is: 'company (SARL, IS)' }, row = (x, i) => ({ regime: name[x.id], id: x.id, tax_per_year: mad(x.dueCents), ...(x.allOutCents ? { tax_if_all_the_profit_is_taken_out: mad(x.allOutCents) } : {}), ...(x.open ? {} : { not_possible: 'turnover above ' + mad(x.capCents) + ' MAD' }), next_year: mad(next.list[i].dueCents) }), cur = now.list.find((x) => x.id === P.regime), /** @type {any} */ then = cur && next.list.find((x) => x.id === P.regime);
  const facts = { year: y, next_year_is: y + 1, ...(Y.past ? { year_finished: true } : {}), ...estimated(Y), from_figures: Y.span === Y.days ? `${Y.from} to ${Y.to}, the whole year` : `${Y.from} to ${Y.to}, projected on the year`, sales_without_vat_per_year: Math.round(mad(F.ht)), result_per_year: Math.round(mad(F.profit)), current: P.regime ? name[P.regime] || P.regime : 'unknown', ...(cur ? { income_tax_this_year_estimate: mad(cur.dueCents), ...(then.dueCents !== cur.dueCents ? { income_tax_same_figures_next_year: mad(then.dueCents) } : {}) } : {}), options: now.list.map(row), cheapest_possible: now.best ? name[now.best] : null, ...(F.gaps.length ? { costs_missing_in_kiwi: F.gaps } : {}), warnings: ['this compares the tax only; a company also needs an accountant, and what the owner takes out as dividends is taxed 10% more (already counted in tax_if_all_the_profit_is_taken_out)', 'the result depends on the costs entered in Kiwi', ...(F.ttc > F.ht ? ['auto-entrepreneur and CPU do not charge VAT: with the same prices the whole price counts as turnover, and VAT on purchases is no longer recovered'] : []), 'to confirm with an accountant before changing'], ...(y === 2026 ? { next_year_rules: notesFor(['law_2027_income', 'law_2027_cards'], lang).map((n) => n.text) } : {}) };
  return { facts, card: { type: 'regimes', of: y, since: Y.since, gaps: F.gaps, current: P.regime, best: now.best, sales: facts.sales_without_vat_per_year, result: facts.result_per_year, rows: now.list.map((x, i) => ({ id: x.id, now: mad(x.dueCents), out: x.allOutCents ? mad(x.allOutCents) : undefined, next: mad(next.list[i].dueCents), open: x.open, cap: x.capCents ? mad(x.capCents) : null })) } };
}

/* ── le forfait ── */
/* Le forfait dû pour une année : ses ventes, ou ce qu'elles seraient au rythme que Kiwi connaît quand il en manque le début. */
export async function flatFor(shop, P, y) {
  const Y = await yearOf(shop, P, '', { only: y, live: true }); if (!Y) return null; const sold = await turnover(shop, Y.from, Y.to), t = Math.round(Y.since ? sold / Y.days * Y.span : sold), card = await cardShare(shop, Y.from, Y.to);
  return { ...MA.cpuYear({ day: Y.end, items: [{ activity: P.activity, turnoverCents: t, cardCents: Math.round(t * card) }] }), since: Y.since };
}
export async function flat(shop, a = {}, lang = 'fr') {
  const P = await profileOf(shop); if (!a.turnover && !(await shop.firstDay())) throw new Ask('no-sales-yet'); const /** @type {any} */ Y = await yearOf(shop, P, '03-31'), y = Y.y, full = a.turnover ? Math.round(a.turnover * 100) : Math.round((await turnover(shop, Y.from, Y.to)) / Y.days * Y.span), card = await cardShare(shop, Y.from, Y.to), one = (day) => MA.cpuYear({ day, items: [{ activity: P.activity, turnoverCents: full, cardCents: Math.round(full * card) }] }), R = one(Y.end), N = one(`${y + 1}-12-31`);
  const facts = { year: y, next_year_is: y + 1, ...(a.turnover ? {} : estimated(Y)), turnover_used: mad(full), coefficient_pct: R.rows[0].coef / 100, taxable: mad(R.baseCents), tax: mad(R.taxCents), health_cover_duty: mad(R.dutyCents), total_per_year: mad(R.dueCents), ceiling: mad(R.rows[0].capCents), possible: !R.over, ...(N.dueCents !== R.dueCents ? { same_figures_next_year: mad(N.dueCents) } : {}), rules: notesFor('cpu_rules', lang)[0].text };
  return { facts, card: { type: 'flat', of: y, since: a.turnover ? null : Y.since, hero: facts.total_per_year, tax: facts.tax, duty: facts.health_cover_duty, next: facts.same_figures_next_year ?? null, over: R.over, cap: facts.ceiling } };
}
