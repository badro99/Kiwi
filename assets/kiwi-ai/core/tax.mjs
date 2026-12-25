/* Kiwi AI · les impôts de CETTE boutique : la TVA case par case, le trimestre de l'auto-entrepreneur,
 * la paie, les échéances, le meilleur régime. Les taux et leurs dates vivent dans tax-ma.mjs, les
 * règles en clair dans law-notes.mjs. Kiwi prépare, le patron dépose : rien ici n'envoie quoi que ce soit. */
import { add, monthEnd, addMonth, monthName, periodName, quarterName, quarterOf } from './period.mjs';
import { mad, r1, readPeriod, Ask, net, group } from './sales.mjs';
import { vatOf, r2 } from './items.mjs';
import { wages, result } from './money.mjs';
import * as MA from './tax-ma.mjs';
import { notesFor } from './law-notes.mjs';

export const REGIMES = ['ae', 'cpu', 'rns', 'rnr', 'is', 'none'];
const SERVICE_TYPES = /restaurant|cafe|café|snack|pizz|patiss|boulang|traiteur|glac|coiff|beaut|salon|spa|gym|sport|hotel|riad|pressing|lavage|garage|service/i;
const ACTIVITY = [[/caf|restaurant|pizz|traiteur/i, 'restaurant'], [/snack|fast|burger|taco/i, 'restaurationRapide'], [/epic|alim|superette|market/i, 'alimentation'], [/boulang|patiss/i, 'boulangerie'], [/coiff|beaut|salon|spa/i, 'coiffure'], [/pressing|lavage/i, 'nettoyage']];

/* Les réponses à l'entretien, complétées par ce que Kiwi sait déjà. `asked` : ce qui manque encore. */
export async function profileOf(shop) {
  const t = (await shop.memo()).tax || {}, vat = await shop.vat(), T = await shop.team(), type = `${shop.type} ${t.activity || ''}`;
  const company = t.company === true, regime = t.regime === 'reel' ? (company ? 'is' : 'rnr') : REGIMES.includes(t.regime) ? t.regime : null;
  const family = /serv/.test(t.family || '') ? 'service' : t.family === 'commerce' ? 'commerce' : SERVICE_TYPES.test(type) ? 'service' : 'commerce', activity = (ACTIVITY.find(([re]) => re.test(type)) || [0, family === 'service' ? 'autreService' : 'autreCommerce'])[1];
  const takesVat = t.vat === false || regime === 'ae' || regime === 'cpu' || regime === 'none' ? false : t.vat === true || (vat.rate || 0) > 0 || regime === 'rnr' || regime === 'is' || regime === 'rns';
  return { regime, company, family, activity, takesVat, vat: takesVat ? (t.tvaMonthly === false ? 'quarter' : t.tvaMonthly === true ? 'month' : null) : 'none', aeMonthly: t.aeMonthly === true, cpuQuarterly: t.cpuQuarterly === true, staff: T.members.some((m) => m.pay > 0 || m.hourly > 0) && t.staffDeclared !== false, salaryKind: t.salaryKind || 'net', dependents: Math.max(0, Math.min(10, Number(t.dependents) || 0)), startedOn: /^\d{4}-\d{2}/.test(t.startedOn || '') ? t.startedOn : null, creditIn: Number(t.vatCredit) || 0, done: !!regime, asked: [...(regime ? [] : ['regime']), ...(takesVat && t.tvaMonthly == null ? ['tvaMonthly'] : []), ...(t.startedOn ? [] : ['startedOn'])] };
}
const need = (P) => { if (!P.done) throw new Ask('tax-profile-missing', { open_interview: true, first_question: 'which status: auto-entrepreneur, flat regime (CPU), simplified or real regime, or a company?' }); return P; };
export const monthsOpen = (P, day) => (P.startedOn ? (+day.slice(0, 4) - +P.startedOn.slice(0, 4)) * 12 + (+day.slice(5, 7) - +P.startedOn.slice(5, 7)) : null);

/* Une dépense saisie devient une facture à déduire. Le numéro se lit dans la note. */
const REF = /(?:facture|fact|fac|invoice|inv|bon|ref|n°|no|فاتورة)\.?\s*(?:n°|no|num[eé]ro)?\s*[:#]?\s*([A-Z]{0,4}[-/]?\d[\w/-]{1,24}|[A-Z]{1,5}-[\w/-]{2,24})/i;
const FAMILY = { rent: 'service', repairs: 'service', marketing: 'service', social: 'service', software: 'service', insurance: 'service', cleaning: 'service', telecom: 'service', delivery: 'transport', transport: 'transport', equipment: 'asset', bank: 'bank' };
export async function billsFor(shop, from, to) {
  const ice = new Map((await shop.suppliers()).map((s) => [String(s.name).trim().toLowerCase(), s.ice]));
  return (await shop.bills(from, to)).filter((e) => Number(e.vatCents) > 0).map((e) => { const m = REF.exec(e.note || ''), kind = /carburant|essence|gasoil|diesel|station|fuel/i.test(`${e.note} ${e.supplier}`) || e.category === 'fuel' ? 'fuel' : /restaurant|h[oô]tel|voyage|cadeau/i.test(e.note || '') && e.category === 'travel' ? 'reception' : ''; return { id: e.id, date: e.date, paidOn: e.method === 'credit' || e.paid === false ? '' : e.date, supplier: e.supplier || '', ice: e.ice || ice.get(String(e.supplier || '').trim().toLowerCase()) || '', ref: e.ref || (m ? m[1] : ''), label: String(e.note || e.category || '').slice(0, 80), ttcCents: e.amountCents, vatCents: e.vatCents, method: e.method, family: FAMILY[e.category] || 'goods', kind }; });
}
export async function turnover(shop, from, to) { const T = (await shop.tickets({ from, to })).reduce((t, r) => ({ pos: t.pos + r.pos, neg: t.neg + r.neg }), { pos: 0, neg: 0 }); return net(T); }
export async function cardShare(shop, from, to) { const m = await shop.methods({ from, to }), all = m.reduce((t, x) => t + x.cents, 0); return all ? m.filter((x) => /card|tap|qr|wallet|online/.test(x.k)).reduce((t, x) => t + x.cents, 0) / all : 0; }

/* La dernière période finie dont l'échéance n'est pas dépassée depuis plus d'un mois. */
function vatPeriod(shop, a, P) {
  const q = P.vat === 'quarter', p = a.period ? readPeriod(shop, a.period) : null, m = p ? p.to.slice(0, 7) : addMonth(shop.today.slice(0, 7), q ? 0 : -1);
  if (!q) return { from: m + '-01', to: monthEnd(m), name: (l) => monthName(m, l) };
  let [y, k] = quarterOf(m + '-01'); if (!p) { k -= 1; if (!k) { k = 4; y--; } }
  return { from: `${y}-${String(k * 3 - 2).padStart(2, '0')}-01`, to: monthEnd(`${y}-${String(k * 3).padStart(2, '0')}`), name: (l) => quarterName(y, k, l) };
}
const nextEnd = (to) => monthEnd(addMonth(to.slice(0, 7), 1));
const WHY = { 'no-ice': 'the supplier’s 15 digit ICE is missing', 'no-ref': 'the invoice number is missing', cash: 'paid in cash above 5,000 MAD for that supplier that day', 'not-paid': 'not paid yet, deduct it the month it is paid', 'paid-later': 'paid after this period', 'too-old': 'older than a year', fuel: 'fuel is not deductible', car: 'a passenger car is not deductible', 'odd-rate': 'the VAT on it matches no legal rate', twice: 'the same invoice is entered twice', 'no-supplier': 'no supplier name', reception: 'receptions are not deductible', gift: 'gifts are not deductible', personal: 'personal purchase' };

export async function vatReturn(shop, a = {}, lang = 'fr') {
  const P = await profileOf(shop); if (!P.takesVat && P.done) return { facts: { vat: 'this shop does not charge or pay VAT', status: P.regime, rules: notesFor('who_pays_vat', lang) }, card: { type: 'note', note: 'who_pays_vat' } };
  if (!P.done && !P.takesVat) need(P);
  const per = vatPeriod(shop, a, P), V = await vatOf(shop), L = group((await shop.lines({ from: per.from, to: per.to, by: 'cat' }))), gross = await turnover(shop, per.from, per.to), lineSum = L.reduce((t, x) => t + x.net, 0) || 1, by = new Map(); let exempt = 0;
  for (const x of L) { const rate = Math.round(V.at(x.k, per.to) * 100), c = x.net * gross / lineSum; if (!rate) exempt += c; else by.set(rate, (by.get(rate) || 0) + c); } if (!L.length && gross) by.set(Math.round((V.rate || 20) * 100), gross);
  const kind = (rate) => (rate === 1000 && /restaur/.test(P.activity) ? 'resto' : rate === 2000 ? (P.family === 'service' ? 'service' : 'shop') : null), bills = await billsFor(shop, per.from, per.to);
  const R = MA.tvaReturn({ period: { from: per.from, to: per.to }, sales: [...by].map(([rate, c]) => ({ rate, ttcCents: Math.round(c), kind: kind(rate) })), exemptCents: Math.round(exempt), bills, creditCents: Math.round((a.credit ?? P.creditIn) * 100) });
  const due = MA.movedDay(nextEnd(per.to)), live = per.to >= shop.today, facts = { period: per.name(lang), ...(live ? { period_not_finished: true } : {}), sales_with_vat: mad(gross), sales_without_vat: mad(R.taxableCents), vat_on_sales: mad(R.collectedCents), vat_on_bills_you_can_deduct: mad(R.deductibleCents), bills_deducted: R.bills.length, ...(R.creditInCents ? { credit_from_before: mad(R.creditInCents) } : {}), ...(R.dueCents ? { vat_to_pay: mad(R.dueCents) } : { vat_credit_to_carry_over: mad(R.creditOutCents) }), pay_before: due.day, ...(due.moved ? { legal_date: nextEnd(per.to), why_later: 'the legal date is a Sunday or a public holiday, so the next working day counts' } : {}), bills_not_counted: R.refused.map((b) => ({ supplier: b.supplier || '?', date: b.date, vat: mad(b.vatCents), why: b.why.map((w) => WHY[w] || w).join(' and '), codes: b.why, can_be_fixed: b.fix })), ...(R.fixableCents ? { vat_you_could_still_recover: mad(R.fixableCents), then_to_pay: mad(Math.max(0, R.dueCents - R.fixableCents)) } : {}), ...(P.vat ? {} : { filing_rhythm: 'monthly assumed, to confirm in the tax interview' }), where: 'online on SIMPL at tax.gov.ma; Kiwi prepares it, the owner files it' };
  if (a.paid_on && a.paid_on > due.day) { const late = MA.lateCost({ dueCents: R.dueCents, daysLate: MA.daysBetween(due.day, a.paid_on), kind: 'tva', day: '2026-12-31' > due.day ? due.day : due.day }); facts.if_paid_on = { date: a.paid_on, days_late: MA.daysBetween(due.day, a.paid_on), extra_to_pay: mad(late.totalCents), of_which_late_return: mad(late.filingCents), of_which_late_payment: mad(late.paymentCents), note: 'if the return is filed on time and only the payment is late, the late return part disappears' }; }
  return { facts, card: { type: 'vat', title: facts.period, from: per.from, to: per.to, out: mad(R.collectedCents), in: mad(R.deductibleCents), due: mad(R.dueCents), credit: mad(R.creditOutCents), date: due.day, refused: R.refused.map((b) => ({ id: b.id, supplier: b.supplier, date: b.date, vat: mad(b.vatCents), why: b.why, fix: b.fix })), fixable: mad(R.fixableCents), lines: R.lines, live, late: facts.if_paid_on || null }, full: R };
}

export async function aeReturn(shop, a = {}, lang = 'fr') {
  const P = await profileOf(shop); if (P.done && P.regime !== 'ae' && !a.what_if) return { facts: { status: P.regime, note: 'this shop is not under the auto-entrepreneur regime' }, card: { type: 'note', note: 'ae_rules' } }; if (!P.done) need(P);
  const p = a.period ? readPeriod(shop, a.period) : null, [y, k] = quarterOf(p ? p.to : shop.today), from = `${y}-${String(k * 3 - 2).padStart(2, '0')}-01`, to = monthEnd(`${y}-${String(k * 3).padStart(2, '0')}`), live = to >= shop.today;
  const svc = P.family === 'service', card = await cardShare(shop, from, to), T = await turnover(shop, from, to), key = svc ? 'servicesCents' : 'goodsCents', ck = svc ? 'servicesCardCents' : 'goodsCardCents'; let before = 0;
  for (let q = 1; q < k; q++) { const f = `${y}-${String(q * 3 - 2).padStart(2, '0')}-01`, t = monthEnd(`${y}-${String(q * 3).padStart(2, '0')}`), v = await turnover(shop, f, t); before += MA.aeReturn({ period: { from: f, to: t }, [key]: v, [ck]: Math.round(v * await cardShare(shop, f, t)) }).taxCents; }
  const R = MA.aeReturn({ period: { from, to }, [key]: T, [ck]: Math.round(T * card), beforeTaxCents: before }), due = MA.movedDay(nextEnd(to)), year = await turnover(shop, `${y}-01-01`, [shop.today, `${y}-12-31`].sort()[0]), rate = svc ? 1 : 0.5;
  const facts = { period: quarterName(y, k, lang), ...(live ? { period_not_finished: 'the figures run until today and will grow until ' + to } : {}), turnover_to_declare: mad(T), rate_pct: rate, tax: r2(T / 100 * rate / 100), tax_rounded: mad(R.taxCents), health_cover_duty: mad(R.dutyCents), total_to_pay: mad(R.dueCents), health_duty_note: 'read from the yearly tax bracket, to confirm on the portal', declare_and_pay_before: due.day, ...(due.moved ? { legal_date: nextEnd(to), why_later: 'the legal date is a Sunday or a public holiday, so the next working day counts' } : {}), where: 'at Barid Al-Maghrib, on the auto-entrepreneur portal (rn.ae.gov.ma) or at a partner bank', turnover_this_year: mad(year), ceiling: mad(R.capCents), room_left_this_year: mad(Math.max(0, R.capCents - year)) };
  return { facts, card: { type: 'ae', title: facts.period, turnover: facts.turnover_to_declare, tax: facts.tax_rounded, duty: facts.health_cover_duty, due: facts.total_to_pay, date: due.day, live, year: facts.turnover_this_year, cap: facts.ceiling, rate } };
}

/* Le plafond de son régime : où il en est, et s'il le franchira avant la fin de l'année. */
export async function ceiling(shop, a = {}, lang = 'fr') {
  const P = need(await profileOf(shop)), day = shop.today, y = day.slice(0, 4), year = await turnover(shop, y + '-01-01', day), svc = P.family === 'service', gone = MA.daysBetween(y + '-01-01', day) + 1, len = MA.daysBetween(y + '-01-01', y + '-12-31') + 1, recent = await turnover(shop, add(day, -28), add(day, -1)), left = len - gone, pace = year + recent / 28 * left;
  const cap = P.regime === 'ae' ? MA.rule(svc ? 'ae.service' : 'ae.commerce', day).value.cap : P.regime === 'cpu' || P.regime === 'rns' ? MA.rule(P.regime === 'cpu' ? 'cpu.plafond' : 'rns.plafond', day).value[svc ? 'service' : 'commerce'] : null;
  if (cap == null) return { facts: { status: P.regime, ceiling: 'none, this regime has no turnover ceiling', turnover_this_year: mad(year) }, card: { type: 'note', note: 'company_tax' } };
  const facts = { status: P.regime, turnover_this_year: mad(year), ceiling: mad(cap), used_pct: r1(year / cap * 100), room_left_this_year: mad(Math.max(0, cap - year)), expected_by_31_december: Math.round(mad(pace)), will_cross: pace > cap, ...(left > 0 && pace <= cap ? { could_sell_per_day_until_31_december: mad((cap - year) / Math.max(1, left)) } : {}), next_year_at_this_pace: Math.round(mad(recent / 28 * 365)), next_year_would_cross: recent / 28 * 365 > cap, if_over: notesFor(P.regime === 'ae' ? 'ae_over_ceiling' : 'cpu_rules', lang)[0].text };
  return { facts, card: { type: 'ceiling', regime: P.regime, year: facts.turnover_this_year, cap: facts.ceiling, pct: facts.used_pct, pace: facts.expected_by_31_december, left: facts.room_left_this_year, cross: facts.will_cross } };
}

/* La paie du mois : CNSS et impôt retenu. */
export async function payroll(shop, a = {}, lang = 'fr') {
  const p = a.period ? readPeriod(shop, a.period) : null, m = p ? p.to.slice(0, 7) : +shop.today.slice(8) <= 10 ? addMonth(shop.today.slice(0, 7), -1) : shop.today.slice(0, 7), w = await wages(shop, m); if (!w.rows.length) throw new Ask('no-salaries-entered', { hint: 'the owner enters salaries in Equipe' });
  const d = addMonth(m, 1) + '-10', ir = nextEnd(monthEnd(m)), day = MA.movedDay(d);
  const facts = { month: monthName(m, lang), people: w.rows.length, gross_salaries: mad(w.grossCents), net_paid_to_staff: mad(w.netCents), to_pay_cnss: mad(w.cnssCents), of_which_employer: mad(w.rows.reduce((t, r) => t + r.employerCents, 0)), of_which_kept_from_salaries: mad(w.rows.reduce((t, r) => t + r.cnssCents + r.amoCents, 0)), income_tax_withheld: mad(w.irCents), cnss_pay_before: day.day, ...(day.moved ? { legal_date: d } : {}), income_tax_pay_before: MA.movedDay(ir).day, total_cost: mad(w.costCents), salaries_counted_as: w.kind, to_confirm: 'the 10th of the following month is the date in every source, not re-read in an official text; ' + (w.kind === 'net' ? 'salaries entered are taken as net' : 'salaries entered are taken as gross'), each: w.rows.map((r) => ({ name: r.name, gross: mad(r.grossCents), net: mad(r.netCents), cnss: mad(r.toCnssCents), cost: mad(r.totalCostCents) })) };
  return { facts, card: { type: 'cnss', title: facts.month, month: m, hero: facts.to_pay_cnss, employer: facts.of_which_employer, employee: facts.of_which_kept_from_salaries, ir: facts.income_tax_withheld, date: day.day, irDate: ir, rows: facts.each } };
}

/* Les prochaines échéances, avec un montant quand Kiwi peut le calculer. */
export async function dates(shop, a = {}, lang = 'fr') {
  const P = await profileOf(shop); if (!P.done && !P.takesVat && !P.staff) need(P);
  const to = a.until ? readPeriod(shop, a.until).to : add(shop.today, a.days || 100), L = MA.dueDates({ regime: P.regime, vat: P.vat || (P.takesVat ? 'month' : 'none'), staff: P.staff, aeMonthly: P.aeMonthly, cpuQuarterly: P.cpuQuarterly }, shop.today, to), out = [];
  for (const d of L.slice(0, 14)) {
    const x = { kind: d.kind, until: d.until, ...(d.moved ? { legal_date: d.due } : {}), period: periodName(d.period, shop.today, lang), ...(d.check ? { to_confirm: d.check } : {}) };
    try {
      const done = d.period.to < shop.today;
      if (d.kind === 'tva') { const r = await vatReturn(shop, { period: d.period.from + '..' + d.period.to }, lang); x.amount = r.card.due; if (!done) x.so_far = true; }
      else if (d.kind === 'ae') { const r = await aeReturn(shop, { period: d.period.to }, lang); x.amount = r.card.due; if (!done) x.so_far = true; }
      else if (d.kind === 'cnss' || d.kind === 'ir-salaires') { const w = await wages(shop, d.period.to.slice(0, 7)); x.amount = mad(d.kind === 'cnss' ? w.cnssCents : w.irCents); if (!x.amount) continue; }
      else if (d.kind === 'cm') { const m = await minimum(shop, {}, lang); if (m.facts.exempt) continue; x.amount = m.facts.minimum_contribution; }
    } catch (_) { /* le montant manque, la date reste */ }
    out.push(x);
  }
  const facts = { today: shop.today, next: out.slice(0, 8), ...(P.done ? {} : { note: 'the tax status is not known yet: income tax dates are missing, offer the tax interview' }) };
  return { facts, card: { type: 'dates', rows: out } };
}
export async function minimum(shop, a = {}, lang = 'fr') {
  const P = need(await profileOf(shop)), y = shop.today.slice(0, 4), V = await vatOf(shop), ttc = await turnover(shop, y + '-01-01', shop.today), gone = MA.daysBetween(y + '-01-01', shop.today) + 1, open = monthsOpen(P, shop.today); if (P.regime === 'ae' || P.regime === 'cpu') return { facts: { status: P.regime, minimum_contribution: 0, exempt: 'no minimum contribution under this regime' }, card: { type: 'note', note: 'minimum_tax' } };
  const ht = ttc / (1 + (V.rate || 0) / 100), full = ht / gone * 365, soFar = MA.minimumTax({ turnoverCents: Math.round(ht), company: P.company, monthsOpen: null, day: shop.today }), est = MA.minimumTax({ turnoverCents: Math.round(full), company: P.company, monthsOpen: null, day: shop.today }), free = open != null && open < 36;
  const legal = P.company ? `${+y + 1}-03-31` : `${+y + 1}-01-31`, due = MA.movedDay(legal);
  const facts = { rate_pct: 0.25, at_least: P.company ? 3000 : 1500, sales_without_vat_this_year: mad(ht), minimum_contribution: mad(soFar), full_year_estimate: mad(est), pay_before: due.day, ...(due.moved ? { legal_date: legal } : {}), ...(free ? { exempt: `not due during the first three years (open since ${P.startedOn.slice(0, 7)})` } : open == null ? { to_confirm: 'nothing is due during the first three years: the opening date is not known' } : { months_open: open }), meaning: 'paid even without profit; it comes off the income tax when that is higher' };
  return { facts, card: { type: 'minimum', hero: facts.minimum_contribution, year: facts.full_year_estimate, date: facts.pay_before, exempt: free } };
}
/* L'impôt de l'année, et le régime qui coûterait le moins à cette boutique. */
export async function yearTax(shop, a = {}, lang = 'fr') {
  const P = await profileOf(shop), y = +shop.today.slice(0, 4), first = await shop.firstDay(), from = [`${y}-01-01`, first].sort().pop(), to = add(shop.today.slice(0, 7) + '-01', -1) > from ? add(shop.today.slice(0, 7) + '-01', -1) : add(shop.today, -1), days = MA.daysBetween(from, to) + 1, R = await result(shop, from, to), k = 365 / days, card = Math.min(1, await cardShare(shop, from, to));
  const ttc = R.ttc * k, ht = R.sales * k, profit = R.profit * k, open = P.done ? monthsOpen(P, shop.today) : null, at = (day, vatOff) => MA.compareRegimes({ day, family: P.family, activity: P.activity, turnoverCents: Math.round(vatOff ? ttc : ht), cardCents: Math.round((vatOff ? ttc : ht) * card), profitCents: Math.round(profit), dependents: P.dependents, monthsOpen: open });
  const now = at(`${y}-12-31`, false), next = at(`${y + 1}-12-31`, false), name = { ae: 'auto-entrepreneur', cpu: 'flat regime (CPU)', rns: 'simplified regime', rnr: 'real regime (own name)', is: 'company (SARL, IS)' }, row = (x, i) => ({ regime: name[x.id], id: x.id, tax_per_year: mad(x.dueCents), ...(x.allOutCents ? { tax_if_all_the_profit_is_taken_out: mad(x.allOutCents) } : {}), ...(x.open ? {} : { not_possible: 'turnover above ' + mad(x.capCents) + ' MAD' }), next_year: mad(next.list[i].dueCents) }), cur = now.list.find((x) => x.id === P.regime);
  const facts = { from_figures: `${from} to ${to}, projected on 12 months`, sales_without_vat_per_year: Math.round(mad(ht)), result_per_year: Math.round(mad(profit)), current: P.regime ? name[P.regime] : 'unknown', ...(cur ? { income_tax_this_year_estimate: mad(cur.dueCents), income_tax_same_figures_next_year: mad(next.list.find((x) => x.id === P.regime).dueCents) } : {}), options: now.list.map(row), cheapest_possible: now.best ? name[now.best] : null, warnings: ['this compares the tax only; a company also needs an accountant, and what the owner takes out as dividends is taxed 10% more (already counted in tax_if_all_the_profit_is_taken_out)', 'the result depends on the costs entered in Kiwi', 'to confirm with an accountant before changing'], next_year_rules: notesFor(['law_2027_income', 'law_2027_cards'], lang).map((n) => n.text) };
  return { facts, card: { type: 'regimes', current: P.regime, best: now.best, sales: facts.sales_without_vat_per_year, result: facts.result_per_year, rows: now.list.map((x, i) => ({ id: x.id, now: mad(x.dueCents), out: x.allOutCents ? mad(x.allOutCents) : undefined, next: mad(next.list[i].dueCents), open: x.open, cap: x.capCents ? mad(x.capCents) : null })) } };
}
/* Le forfait, pour cette activité et ces ventes. */
export async function flat(shop, a = {}, lang = 'fr') {
  const P = await profileOf(shop), y = shop.today.slice(0, 4), t = a.turnover ? Math.round(a.turnover * 100) : await turnover(shop, y + '-01-01', shop.today), gone = MA.daysBetween(y + '-01-01', shop.today) + 1, full = a.turnover ? t : Math.round(t / gone * 365), card = await cardShare(shop, y + '-01-01', shop.today), one = (day) => MA.cpuYear({ day, items: [{ activity: P.activity, turnoverCents: full, cardCents: Math.round(full * card) }] }), R = one(`${y}-12-31`), N = one(`${+y + 1}-12-31`);
  const facts = { turnover_used: mad(full), coefficient_pct: R.rows[0].coef / 100, taxable: mad(R.baseCents), tax: mad(R.taxCents), health_cover_duty: mad(R.dutyCents), total_per_year: mad(R.dueCents), ceiling: mad(R.rows[0].capCents), possible: !R.over, same_figures_next_year: mad(N.dueCents), rules: notesFor('cpu_rules', lang)[0].text };
  return { facts, card: { type: 'flat', hero: facts.total_per_year, tax: facts.tax, duty: facts.health_cover_duty, next: facts.same_figures_next_year, over: R.over, cap: facts.ceiling } };
}
/* Une facture, avant de la payer ou de la saisir : combien de TVA, et la récupère-t-on ? */
export async function oneBill(shop, a = {}, lang = 'fr') {
  const rate = Number(a.rate) || 20, ttc = Math.round((a.with_vat != null ? a.with_vat : a.without_vat * (1 + rate / 100)) * 100), x = MA.splitTtc(ttc, rate * 100), P = await profileOf(shop), cash = a.method === 'cash' && ttc > MA.rule('tva.especes.jour', shop.today < '2026-01-01' ? '2026-01-01' : shop.today).value, no = !P.takesVat && P.done;
  const facts = { with_vat: mad(ttc), rate_pct: rate, vat_inside: mad(x.vat), without_vat: mad(x.ht), recoverable: no ? 'no, this shop does not charge VAT' : cash ? 'no: paid in cash above 5,000 MAD in one day to one supplier' : a.kind === 'fuel' || a.kind === 'car' || a.kind === 'gift' || a.kind === 'reception' ? 'no: this kind of purchase is excluded' : 'yes, with a real invoice (number, ICE, VAT shown)', ...(cash ? { vat_lost: mad(x.vat) } : {}), rules: notesFor([...(cash ? ['cash_purchases'] : []), ...(a.kind ? ['not_deductible'] : []), 'invoice_for_vat'], lang).map((n) => n.text) };
  return { facts, card: { type: 'bill', ttc: facts.with_vat, ht: facts.without_vat, vat: facts.vat_inside, rate, ok: !no && !cash && !['fuel', 'car', 'gift', 'reception'].includes(a.kind), cash } };
}
/* Ce que la loi de finances 2027 change pour cette boutique, en chiffres. */
export async function law2027(shop, a = {}, lang = 'fr') {
  const P = await profileOf(shop), w = await wages(shop, shop.today.slice(0, 7)), gain = w.rows.map((r) => ({ name: r.name, more_net_per_month: r2(mad(MA.payslip({ grossCents: r.grossCents, day: '2027-01-31' }).netCents - r.netCents)) })).filter((x) => x.more_net_per_month > 0.5), ids = [...(P.regime === 'ae' || P.regime === 'cpu' || P.regime === 'rns' ? ['law_2027_cards'] : []), 'law_2027_income', 'e_invoicing'];
  const facts = { for_status: P.regime || 'unknown', changes: notesFor(ids, lang), ...(gain.length ? { staff_net_pay_rises: gain } : w.rows.length ? { staff: 'the salaries here already pay no income tax, so net pay does not change' } : {}) };
  try { const c = await yearTax(shop, {}, lang); facts.your_income_tax = { with_2026_rules: c.facts.income_tax_this_year_estimate, same_figures_with_2027_rules: c.facts.income_tax_same_figures_next_year }; } catch (_) { /* pas assez de chiffres */ }
  return { facts, card: { type: 'law', ids, tax: facts.your_income_tax || null, gain } };
}
