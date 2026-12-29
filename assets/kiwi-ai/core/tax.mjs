/* Kiwi AI · les impôts de CETTE boutique : la TVA case par case, le trimestre de l'auto-entrepreneur,
 * la paie, les échéances, le meilleur régime. Les taux et leurs dates vivent dans tax-ma.mjs, les
 * règles en clair dans law-notes.mjs. Kiwi prépare, le patron dépose : rien ici n'envoie quoi que ce soit. */
import { add, dow, monthEnd, addMonth, monthName, periodName, quarterName, quarterOf } from './period.mjs';
import { mad, r1, readPeriod, Ask, net } from './sales.mjs';
import { byRate } from './journal.mjs';
import { vatOf, r2 } from './items.mjs';
import { nameOf } from './names.mjs';
import { wages } from './money.mjs';
import { everyone, payOn } from './crew.mjs';
import * as MA from './tax-ma.mjs';
import { notesFor } from './law-notes.mjs';
import { openOn } from './shop.mjs';
import { REGIMES, ACTS, profileOf, need, monthsOpen, turnover, cardShare, done, filedFact, sinceFor, countable, known } from './tax-who.mjs';
import { asBill, whatOf } from './bill.mjs';
import { profitTax, minimum, yearTax, flatFor, instalment } from './tax-year.mjs';
import { share, tagsOf, movesTo } from './vat-bills.mjs';
export { REGIMES, ACTS, profileOf, need, monthsOpen, turnover, cardShare, done } from './tax-who.mjs';
export { minimum, yearTax, flat } from './tax-year.mjs';
/* « Mon impôt » : l'auto-entrepreneur le paie avec son trimestre, les autres une fois l'an. */
export const income = async (shop, a = {}, lang = 'fr') => ((await profileOf(shop)).regime === 'ae' ? aeReturn(shop, a.period ? { period: a.period } : {}, lang) : profitTax(shop, a, lang));

/* Une dépense saisie devient une facture à déduire. Son numéro, ses taux et si c'est un ticket se lisent dans la note (bill.mjs). */
export { refOf, whatOf } from './bill.mjs';
export async function billsFor(shop, from, to) {
  const ice = new Map((await shop.suppliers()).map((s) => [String(s.name).trim().toLowerCase(), s.ice]));
  return (await shop.bills(from, to)).filter((e) => Number(e.vatCents) > 0).map((e) => ({ ...asBill(e, e.ice || ice.get(String(e.supplier || '').trim().toLowerCase())), label: (whatOf(e.note) || nameOf('cat', e.category || 'other', 'fr')).slice(0, 80) }));
}

/* Les factures de CETTE déclaration. Deux années lues d'un coup : douze mois de suite ne relisent rien. */
const billsIn = async (shop, per, P) => { const y = +per.to.slice(0, 4); return share(per, await billsFor(shop, `${y - 1}-01-01`, `${y}-12-31`), P, periodAt); };
const nextEnd = (to) => monthEnd(addMonth(to.slice(0, 7), 1)), two = (n) => String(n).padStart(2, '0');
/* Le mois ou le trimestre qui contient ce mois-là. `id` : comme dans le calendrier (tax-ma.mjs › dueDates). */
export function periodAt(month, quarterly) {
  if (!quarterly) return { from: month + '-01', to: monthEnd(month), id: month, name: (l) => monthName(month, l) };
  const [y, k] = quarterOf(month + '-01'); return { from: `${y}-${two(k * 3 - 2)}-01`, to: monthEnd(`${y}-${two(k * 3)}`), id: `${y}-T${k}`, name: (l) => quarterName(y, k, l) };
}
const after = (per, quarterly) => periodAt(addMonth(per.to.slice(0, 7), 1), quarterly);
/* La période à déclarer : celle demandée ; sinon celle d'avant tant que sa date n'est pas passée ; sinon celle en cours. */
export function toFile(shop, a, quarterly) {
  if (a.period) return periodAt(readPeriod(shop, a.period).to.slice(0, 7), quarterly);
  const now = periodAt(shop.today.slice(0, 7), quarterly), was = periodAt(addMonth(now.from.slice(0, 7), -1), quarterly); return MA.movedDay(nextEnd(was.to)).day >= shop.today ? was : now;
}
/* Le crédit qui arrive de la période d'avant : celui de la dernière déclaration déposée, sinon celui dit à l'entretien, puis de période en période. */
async function creditInto(shop, per, P) {
  const q = P.vat === 'quarter'; let start = P.creditFrom && P.creditFrom <= per.to.slice(0, 7) ? { from: periodAt(P.creditFrom, q), cents: Math.round(P.creditIn * 100) } : null;
  for (const k of Object.keys(P.filed)) { const /** @type {any} */ m = /^tva:(\d{4})-(?:(\d{2})|T([1-4]))$/.exec(k); if (!m || !done(P, k)) continue; const next = after(periodAt(m[2] ? m[1] + '-' + m[2] : `${m[1]}-${two(m[3] * 3)}`, !m[2]), q); if (next.from <= per.from && (!start || next.from >= start.from.from)) start = { from: next, cents: Math.round(done(P, k).credit * 100) }; }
  if (!start || start.from.to < MA.FIRST_DAY) return null; let cents = start.cents, at = start.from;
  for (let n = 0; at.to < per.from && n < 12; n++) { cents = cents || (await billsIn(shop, at, P)).bills.length ? (await vatFigures(shop, at, P, cents)).R.creditOutCents : 0; at = after(at, q); }
  return cents;
}
const WHY = { 'no-ice': 'the supplier’s 15 digit ICE is missing', 'no-ref': 'the invoice number is missing', cash: 'paid in cash above 5,000 MAD for that supplier that day', 'not-paid': 'not paid yet, deduct it the month it is paid', 'paid-later': 'paid after this period', 'too-old': 'older than a year', fuel: 'fuel is not deductible', car: 'a passenger car is not deductible', 'odd-rate': 'the VAT on it matches no legal rate', twice: 'the same invoice is entered twice', 'no-supplier': 'no supplier name', receipt: 'only a till receipt: the law asks for an invoice in the shop’s name, so ask the supplier for one', reception: 'receptions are not deductible', gift: 'gifts are not deductible', personal: 'personal purchase' };

/* Avant de déposer, ce qu'un comptable regarderait : la période est-elle finie, manque-t-il des journées de vente ?
 * Un jour compte comme « muet » quand on ouvre d'habitude ce jour-là et que rien n'a été vendu. */
async function beforeFiling(shop, per, P) {
  const sold = new Set((await shop.tickets({ from: per.from, to: per.to })).filter((r) => r.n > 0).map((r) => r.day)), first = await shop.firstDay(), H = (await shop.doc('hours')) || {}, planned = Object.values(H.week || {}).some((d) => d && d.open !== false && (d.periods || []).length);
  const from = first && first > per.from ? first : per.from, last = per.to < shop.today ? per.to : add(shop.today, -1), days = [], seen = Array.from({ length: 7 }, () => [0, 0]);
  for (let d = from; d <= last; d = add(d, 1)) { days.push(d); const k = seen[dow(d)]; k[1]++; if (sold.has(d)) k[0]++; }
  const shut = (d) => (H.exceptions || []).some((e) => e && e.from <= d && e.to >= d) || (planned && !openOn(H, d).periods.length), quiet = days.filter((d) => !sold.has(d) && seen[dow(d)][0] * 2 > seen[dow(d)][1] && !shut(d));
  const since = await sinceFor(shop, P, per.from); return [{ id: 'finished', ok: per.to < shop.today, day: per.to }, ...(since ? [{ id: 'since', ok: false, day: since }] : []), ...(days.length ? [{ id: 'days', ok: !quiet.length, n: quiet.length, sold: sold.size, days: quiet.slice(0, 5) }] : [])];
}
/* Les mêmes contrôles, dits au modèle. */
const TELL = { rate: () => 'the till counts no VAT and its rate is not known, so this amount is not usable: ask the owner for the rate', finished: () => 'the period is not finished', since: (c) => `Kiwi only has the sales since ${c.day}: the owner must add the ones made before`, days: (c) => `no sale recorded on ${c.days.join(', ')}, days when the shop is usually open: check them`, bills: (c) => `${c.refused} bill(s) not counted`, ice: (c) => `the ICE of ${c.names.join(', ')} has a wrong digit: compare it with the invoice`, credit: () => 'a VAT credit from the last return is not known: ask the owner', moved: (c) => `the owner filed ${c.was} MAD; with today’s figures it would be ${c.now} MAD, because a sale or a bill has changed since`, nopay: (c) => `no salary entered for ${c.names.join(', ')}`, nohours: (c) => `paid by the hour with no hour recorded this month: ${c.names.join(', ')}`, cap: () => 'turnover is above the ceiling of this status' };
const sinceFact = (checks) => { const c = checks.find((x) => x.id === 'since'); return c ? { estimated_from_sales_since: c.day } : {}; };
const told = (checks) => { const L = checks.filter((c) => !c.ok).map((c) => TELL[c.id](c)); return L.length ? { check_before_filing: L } : {}; };

/* La TVA d'une période : les ventes par taux, les factures, le crédit reçu. */
async function vatFigures(shop, per, P, creditCents) {
  const by = new Map(); let exempt = 0, gross = 0; for (const d of await byRate(shop, per.from, per.to)) { gross += d.net; for (const [rate, c] of d.rates) if (rate) by.set(rate, (by.get(rate) || 0) + c); else exempt += c; }
  const kind = (rate) => (rate === 1000 && /restaur/.test(P.activity) ? 'resto' : rate === 2000 ? (P.family === 'service' ? 'service' : 'shop') : null), { bills, others, seen } = await billsIn(shop, per, P);
  const R = MA.tvaReturn({ period: { from: per.from, to: per.to }, sales: [...by].map(([rate, c]) => ({ rate, ttcCents: Math.round(c), kind: kind(rate) })), exemptCents: Math.round(exempt), bills, known: others, creditCents });
  /* Ce qui manque encore aux factures des mois déjà déposés se dit à part : on répare d'abord le mois en cours. Celle qu'on ne peut pas réparer se montre une fois. */
  const vatOn = (L) => L.reduce((t, b) => t + b.vatCents, 0), past = R.refused.filter((b) => b.late && (b.fix || b.at > seen)), now = R.refused.filter((b) => !b.late); return { gross, R: { ...R, refused: now, past, lostCents: vatOn(now), fixableCents: vatOn(now.filter((b) => b.fix)) } };
}
/* Ce qui a été déposé n'est plus ce que les chiffres d'aujourd'hui donnent : au dirham près, et seulement si le montant déposé est connu. */
const moved = (f, R) => !!f && f.amount + f.credit > 0 && (Math.abs(f.amount - mad(R.dueCents)) >= 1 || Math.abs(f.credit - mad(R.creditOutCents)) >= 1);
/* Les mois déjà déposés, et la déclaration où une facture retrouvée ira : { '2026-10': { name: 'novembre 2026', month: '2026-11' } }. Vide quand rien n'est marqué. */
export function goesTo(shop, P, lang) { if (!P.takesVat) return {}; const q = P.vat === 'quarter', to = movesTo(periodAt(shop.today.slice(0, 7), q), P, periodAt); return Object.fromEntries(Object.entries(to).map(([m, p]) => [m, { name: p.name(lang), month: p.to.slice(0, 7) }])); }
/* « Je peux encore la déduire ? » : la déclaration où irait une facture payée dans cette période, et la dernière qui l'accepte. */
function lateBill(shop, per, P, lang) {
  if (per.to >= shop.today) return {}; const m = per.to.slice(0, 7), last = periodAt(addMonth(m, 12), P.vat === 'quarter'), to = goesTo(shop, P, lang)[m];
  return { forgotten_bill: { ...(nextEnd(last.to) < shop.today ? { too_late: true } : to ? { counts_in: to.name } : {}), last_return_that_takes_it: last.name(lang) } };
}
const count = (L) => new Set(L.map((b) => b.id)).size; /* deux lignes pour une facture à deux taux */
/* « La TVA de ce trimestre » pour qui déclare chaque mois, « la TVA de 2026 » : une ligne par déclaration, et le total. Rend null quand une seule déclaration couvre la période. */
/* Les déclarations qui touchent une période, chacune avec ses factures. */
export async function eachReturn(shop, W, P) {
  const q = P.vat === 'quarter', first = await shop.firstDay(), from = first && first > W.from ? first : W.from, last = W.to < shop.today ? W.to : shop.today, out = [];
  for (let per = periodAt(from.slice(0, 7), q); per.from <= last && out.length < 12; per = after(per, q)) out.push({ per, R: (await vatFigures(shop, per, P, 0)).R }); return out;
}
async function vatSpan(shop, W, P, lang) {
  const q = P.vat === 'quarter', first = await shop.firstDay(), from = first && first > W.from ? first : W.from, last = W.to < shop.today ? W.to : shop.today, L = [];
  for (let per = periodAt(from.slice(0, 7), q); per.from <= last && L.length < 12; per = after(per, q)) L.push(per);
  if (L.length < 2) return null; const /** @type {any} */ rows = []; let next = null;
  for (const per of L) {
    await countable(shop, P, per.to); const { R } = await vatFigures(shop, per, P, (await creditInto(shop, per, P)) || 0), id = 'tva:' + per.id, filed = done(P, id), due = MA.movedDay(nextEnd(per.to)), live = per.to >= shop.today, amount = filed && filed.amount + filed.credit > 0 ? filed.amount : mad(R.dueCents);
    const row = { id, title: per.name(lang), period: per.to.slice(0, 7), amount, credit: amount ? 0 : mad(R.creditOutCents), date: due.day, live, filed: !!filed, past: due.day < shop.today }; rows.push(row); if (!next && !filed && !row.past) next = row;
  }
  const total = mad(rows.reduce((t, r) => t + Math.round(r.amount * 100), 0)), [y, k] = quarterOf(rows[0].period + '-01'), title = !q && rows.length === 3 && rows[0].period.slice(5) % 3 === 1 ? quarterName(y, k, lang) : periodName({ from, to: W.to }, shop.today, lang), open = rows.some((r) => r.live);
  return { facts: { period: title, returns: rows.map((r) => ({ period: r.title, ...(r.credit ? { vat_credit_to_carry_over: r.credit } : { vat: r.amount }), pay_before: r.date, ...(r.filed ? { filed: true } : {}), ...(r.live ? { period_not_finished: true } : {}) })), total_vat: total, ...(open ? { total_will_grow: true } : {}), ...(next ? { next_to_file: { period: next.title, vat: next.amount, pay_before: next.date } } : {}), rhythm: q ? 'one return per quarter' : 'one return per month', where: 'online on SIMPL at tax.gov.ma; Kiwi prepares it, the owner files it' }, card: { type: 'vatspan', title, hero: total, rows, open } };
}
export async function vatReturn(shop, a = {}, lang = 'fr') {
  const P = await profileOf(shop); if (!P.takesVat && P.done) return { facts: { vat: 'this shop does not charge or pay VAT', status: P.regime, rules: notesFor('who_pays_vat', lang) }, card: { type: 'note', note: 'who_pays_vat' } };
  if (!P.done && !P.takesVat) need(P);
  if (a.period && a.credit == null && !a.paid_on) { const all = await vatSpan(shop, readPeriod(shop, a.period), P, lang); if (all) return all; }
  const per = toFile(shop, a, P.vat === 'quarter'); await countable(shop, P, per.to); const carried = a.credit != null ? Math.round(a.credit * 100) : await creditInto(shop, per, P), { gross, R } = await vatFigures(shop, per, P, carried || 0), id = 'tva:' + per.id, filed = done(P, id);
  const badIce = [...new Set(R.bills.filter((b) => !MA.iceKey(b.ice)).map((b) => b.supplier))], /** @type {any} */ checks = [...((await vatOf(shop)).known ? [] : [{ id: 'rate', ok: false }]), ...(await beforeFiling(shop, per, P)), ...(R.bills.length || R.refused.length ? [{ id: 'bills', ok: !R.fixableCents, n: count(R.bills), refused: R.refused.length }] : []), ...(badIce.length ? [{ id: 'ice', ok: false, names: badIce }] : []), { id: 'credit', ok: carried != null, amount: mad(carried || 0) }], old = R.bills.filter((b) => b.late), older = old.length ? { n: count(old), vat: mad(old.reduce((t, b) => t + b.afterCents, 0)) } : null, back = R.past.filter((b) => b.fix), short = (b) => ({ id: b.id, supplier: b.supplier, date: b.date, vat: mad(b.vatCents), why: b.why, fix: b.fix });
  if (moved(filed, R)) checks.push({ id: 'moved', ok: false, was: filed.credit || filed.amount, wasCredit: filed.credit > 0, now: mad(R.creditOutCents || R.dueCents), credit: R.creditOutCents > 0 });
  const due = MA.movedDay(nextEnd(per.to)), live = per.to >= shop.today, /** @type {any} */ facts = { period: per.name(lang), ...(live ? { period_not_finished: true } : {}), ...sinceFact(checks), sales_with_vat: mad(gross), sales_without_vat: mad(R.taxableCents), vat_on_sales: mad(R.collectedCents), vat_on_bills_you_can_deduct: mad(R.deductibleCents), bills_deducted: count(R.bills), ...(older ? { of_which_older_bills: { bills: older.n, vat: older.vat, why: 'paid in a month already filed and entered after that; the law gives one year to deduct them (art. 101-3)' } } : {}), ...(back.length ? { older_bills_to_complete: { bills: back.length, vat_to_recover: mad(back.reduce((t, b) => t + b.vatCents, 0)) } } : {}), ...(R.creditInCents ? { credit_from_before: mad(R.creditInCents) } : {}), ...(R.dueCents ? { vat_to_pay: mad(R.dueCents) } : { vat_credit_to_carry_over: mad(R.creditOutCents) }), pay_before: due.day, ...(due.moved ? { legal_date: nextEnd(per.to), why_later: 'the legal date is a Sunday or a public holiday, so the next working day counts' } : {}), bills_not_counted: R.refused.map((b) => ({ supplier: b.supplier || '?', date: b.date, vat: mad(b.vatCents), why: b.why.map((w) => WHY[w] || w).join(' and '), codes: b.why, can_be_fixed: b.fix })), ...(R.fixableCents ? { vat_you_could_still_recover: mad(R.fixableCents), then_to_pay: mad(Math.max(0, R.dueCents - R.fixableCents)) } : {}), ...(P.vat ? {} : { filing_rhythm: 'monthly assumed, to confirm in the tax interview' }), ...told(checks), ...filedFact(filed, shop, due.day), ...lateBill(shop, per, P, lang), where: 'online on SIMPL at tax.gov.ma; Kiwi prepares it, the owner files it' };
  if (a.paid_on && a.paid_on > due.day) { const late = MA.lateCost({ dueCents: R.dueCents, daysLate: MA.daysBetween(due.day, a.paid_on), kind: 'tva', day: due.day }); facts.if_paid_on = { date: a.paid_on, days_late: MA.daysBetween(due.day, a.paid_on), extra_to_pay: mad(late.totalCents), of_which_late_return: mad(late.filingCents), of_which_late_payment: mad(late.paymentCents), note: 'if the return is filed on time and only the payment is late, the late return part disappears' }; }
  else if (a.paid_on) facts.if_one_month_late = { extra_to_pay: mad(MA.lateCost({ dueCents: R.dueCents, daysLate: 30, kind: 'tva', day: due.day }).totalCents) };
  return { facts, card: { type: 'vat', id, filed, checks, title: facts.period, from: per.from, to: per.to, out: mad(R.collectedCents), in: mad(R.deductibleCents), due: mad(R.dueCents), credit: mad(R.creditOutCents), carried: mad(R.creditInCents), date: due.day, refused: R.refused.map(short), past: R.past.map(short), pastVat: mad(back.reduce((t, b) => t + b.vatCents, 0)), fixable: mad(R.fixableCents), lines: R.lines, live, late: facts.if_paid_on || null, older, counted: tagsOf(R.bills) }, full: R };
}

/* « combien d'impôt cette année ? » : toutes ses déclarations, une par une, et la prochaine à payer. */
async function aeSpan(shop, W, P, lang) {
  const q = !P.aeMonthly, first = await shop.firstDay(), from = first && first > W.from ? first : W.from, last = W.to < shop.today ? W.to : shop.today, L = [];
  for (let per = periodAt(from.slice(0, 7), q); per.from <= last && L.length < 12; per = after(per, q)) L.push(per);
  if (L.length < 2) return null; const rows = []; let next = null;
  for (const per of L) { const c = (await aeReturn(shop, { period: per.from + '..' + per.to, one: true }, lang)).card, row = { id: c.id, title: c.title, period: per.to.slice(0, 7), amount: c.filed && c.filed.amount > 0 ? c.filed.amount : c.due, credit: 0, date: c.date, live: c.live, filed: !!c.filed, past: c.date < shop.today }; rows.push(row); if (!next && !row.filed && !row.past) next = row; }
  const total = r2(rows.reduce((t, r) => t + r.amount, 0)), title = periodName({ from, to: W.to }, shop.today, lang), open = rows.some((r) => r.live);
  return { facts: { period: title, status: 'auto-entrepreneur', declarations: rows.map((r) => ({ period: r.title, to_pay: r.amount, pay_before: r.date, ...(r.filed ? { filed: true } : {}), ...(r.live ? { period_not_finished: true } : {}) })), total_tax_and_health_cover: total, ...(open ? { total_will_grow: true } : {}), ...(next ? { next_to_pay: { period: next.title, to_pay: next.amount, pay_before: next.date } } : {}) }, card: { type: 'vatspan', kind: 'ae', title, hero: total, rows, open } };
}
export async function aeReturn(shop, a = {}, lang = 'fr') {
  const P = await profileOf(shop); if (P.done && P.regime !== 'ae' && !a.what_if) return { facts: { status: P.regime, note: 'this shop is not under the auto-entrepreneur regime' }, card: { type: 'note', note: 'ae_rules' } }; if (!P.done) need(P);
  if (a.period && !a.one && !a.paid_on && !(a.turnover > 0)) { const all = await aeSpan(shop, readPeriod(shop, a.period), P, lang); if (all) return all; }
  const monthly = P.aeMonthly, per = toFile(shop, a, !monthly), { from, to } = per; await countable(shop, P, to); const y = from.slice(0, 4), live = to >= shop.today, id = 'ae:' + per.id, filed = done(P, id), svc = P.family === 'service', key = svc ? 'servicesCents' : 'goodsCents', ck = svc ? 'servicesCardCents' : 'goodsCardCents';
  const tax = async (f, t, more) => { const v = await turnover(shop, f, t), c = v ? await cardShare(shop, f, t) : 0; return { v, R: MA.aeReturn({ period: { from: f, to: t }, [key]: v, [ck]: Math.round(v * c), ...more }) }; };
  /* L'impôt déjà fait cette année : il décide de la tranche du droit de santé. */
  const before = from > y + '-01-01' ? (await tax(y + '-01-01', add(from, -1))).R.taxCents : 0, { v: T, R } = await tax(from, to, { beforeTaxCents: before, monthly }), due = MA.movedDay(nextEnd(to)), year = await turnover(shop, `${y}-01-01`, [shop.today, `${y}-12-31`].sort()[0]), rate = svc ? 1 : 0.5, checks = [...(await beforeFiling(shop, per, P)), { id: 'cap', ok: year <= R.capCents, year: mad(year), cap: mad(R.capCents) }];
  const /** @type {any} */ facts = { period: per.name(lang), files: monthly ? 'every month' : 'every quarter', ...(live ? { period_not_finished: 'the figures run until today and will grow until ' + to } : {}), ...sinceFact(checks), turnover_to_declare: mad(T), rate_pct: rate, tax: r2(T / 100 * rate / 100), tax_rounded: mad(R.taxCents), health_cover_duty: mad(R.dutyCents), total_to_pay: mad(R.dueCents), health_duty_note: 'read from the yearly tax bracket, to confirm on the portal', declare_and_pay_before: due.day, ...(due.moved ? { legal_date: nextEnd(to), why_later: 'the legal date is a Sunday or a public holiday, so the next working day counts' } : {}), ...(a.turnover > 0 ? { on_this_turnover: { turnover: a.turnover, tax: r2(a.turnover * rate / 100) } } : {}), where: 'at Barid Al-Maghrib, on the auto-entrepreneur portal (rn.ae.gov.ma) or at a partner bank', turnover_this_year: mad(year), ceiling: mad(R.capCents), room_left_this_year: mad(Math.max(0, R.capCents - year)), ...told(checks), ...filedFact(filed, shop, due.day) };
  if (a.paid_on) { const n = MA.daysBetween(due.day, a.paid_on), late = MA.lateCost({ dueCents: R.taxCents, daysLate: n > 0 ? n : 30, kind: 'ae', day: due.day }); if (n > 0) facts.if_paid_on = { date: a.paid_on, days_late: n, extra_to_pay: mad(late.totalCents), of_which_late_return: mad(late.filingCents), of_which_late_payment: mad(late.paymentCents), note: 'on the tax only: the health cover has its own late fee' }; else facts.if_one_month_late = { extra_to_pay: mad(late.totalCents) }; }
  return { facts, card: { type: 'ae', id, filed, checks, from, to, title: facts.period, turnover: facts.turnover_to_declare, tax: facts.tax_rounded, duty: facts.health_cover_duty, due: facts.total_to_pay, date: due.day, live, year: facts.turnover_this_year, cap: facts.ceiling, since: await sinceFor(shop, P, y + '-01-01'), rate } };
}

/* Le plafond de son régime : où il en est, et s'il le franchira avant la fin de l'année. */
export async function ceiling(shop, a = {}, lang = 'fr') {
  const P = need(await profileOf(shop)), day = shop.today, y = day.slice(0, 4), year = await turnover(shop, y + '-01-01', day), svc = P.family === 'service', gone = MA.daysBetween(y + '-01-01', day) + 1, len = MA.daysBetween(y + '-01-01', y + '-12-31') + 1, recent = await turnover(shop, add(day, -28), add(day, -1)), left = len - gone, pace = year + recent / 28 * left;
  const cap = P.regime === 'ae' ? MA.rule(svc ? 'ae.service' : 'ae.commerce', day).value.cap : P.regime === 'cpu' || P.regime === 'rns' ? MA.rule(P.regime === 'cpu' ? 'cpu.plafond' : 'rns.plafond', day).value[svc ? 'service' : 'commerce'] : null;
  if (cap == null) return { facts: { status: P.regime, ceiling: 'none, this regime has no turnover ceiling', turnover_this_year: mad(year) }, card: { type: 'note', note: 'company_tax' } };
  const since = await sinceFor(shop, P, y + '-01-01'), facts = { status: P.regime, turnover_this_year: mad(year), ...(since ? { known_since: since } : {}), ceiling: mad(cap), used_pct: r1(year / cap * 100), room_left_this_year: mad(Math.max(0, cap - year)), expected_by_31_december: Math.round(mad(pace)), will_cross: pace > cap, ...(left > 0 && pace <= cap ? { could_sell_per_day_until_31_december: mad((cap - year) / Math.max(1, left)) } : {}), next_year_at_this_pace: Math.round(mad(recent / 28 * 365)), next_year_would_cross: recent / 28 * 365 > cap, if_over: notesFor(P.regime === 'ae' ? 'ae_over_ceiling' : 'cpu_rules', lang)[0].text };
  return { facts, card: { type: 'ceiling', regime: P.regime, year: facts.turnover_this_year, cap: facts.ceiling, pct: facts.used_pct, pace: facts.expected_by_31_december, left: facts.room_left_this_year, cross: facts.will_cross, since } };
}

/* La paie du mois : CNSS et impôt retenu. Le patron n'est pas un salarié oublié. */
const BOSS = /patron|propri[eé]t|owner|associ[eé]|g[eé]rant.?associ|مول|صاحب/i;
export async function payroll(shop, a = {}, lang = 'fr') {
  const p = a.period ? readPeriod(shop, a.period) : null, m = p ? p.to.slice(0, 7) : +shop.today.slice(8) <= 10 ? addMonth(shop.today.slice(0, 7), -1) : shop.today.slice(0, 7), w = await wages(shop, m); if (!w.rows.length) throw w.noHours.length ? new Ask('no-hours-clocked', { people: w.noHours.slice(0, 6), month: m }) : new Ask('no-salaries-entered', { hint: 'the owner enters salaries in Equipe', month: monthName(m, lang), cnss_pay_before: MA.movedDay(addMonth(m, 1) + '-10').day });
  const d = addMonth(m, 1) + '-10', ir = nextEnd(monthEnd(m)), day = MA.movedDay(d), P = await profileOf(shop), id = 'cnss:' + m, filed = done(P, id), T = await shop.team();
  const none = everyone(T).map((x) => payOn(x, m)).filter((x) => !(x.pay > 0) && !(x.hourly > 0) && !BOSS.test(x.job || '') && (!x.from || x.from <= monthEnd(m)) && (!x.until || x.until >= m + '-01')).map((x) => x.name), checks = [{ id: 'finished', ok: monthEnd(m) < shop.today, day: monthEnd(m) }, { id: 'nopay', ok: !none.length, n: none.length, names: none.slice(0, 4) }, ...(w.noHours.length ? [{ id: 'nohours', ok: false, names: w.noHours.slice(0, 4) }] : [])];
  const /** @type {any} */ facts = { month: monthName(m, lang), people: w.rows.length, gross_salaries: mad(w.grossCents), net_paid_to_staff: mad(w.netCents), to_pay_cnss: mad(w.cnssCents), of_which_employer: mad(w.rows.reduce((t, r) => t + r.employerCents, 0)), of_which_kept_from_salaries: mad(w.rows.reduce((t, r) => t + r.cnssCents + r.amoCents, 0)), income_tax_withheld: mad(w.irCents), cnss_pay_before: day.day, ...(day.moved ? { legal_date: d } : {}), income_tax_pay_before: MA.movedDay(ir).day, total_cost: mad(w.costCents), salaries_counted_as: w.kind, to_confirm: 'the 10th of the following month is the date in every source, not re-read in an official text; ' + (w.kind === 'net' ? 'salaries entered are taken as net' : 'salaries entered are taken as gross'), each: w.rows.map((r) => ({ name: r.name, gross: mad(r.grossCents), net: mad(r.netCents), cnss: mad(r.toCnssCents), cost: mad(r.totalCostCents) })), ...told(checks), ...filedFact(filed, shop, day.day) };
  if (a.paid_on) { const n = MA.daysBetween(day.day, a.paid_on), amoCents = w.rows.reduce((t, r) => t + r.amoCents + ((r.employer || {}).amo || 0), 0), extra = mad(MA.lateCnss({ cnssCents: w.cnssCents, amoCents, daysLate: n > 0 ? n : 30, day: day.day }).totalCents); if (n > 0) facts.if_paid_on = { date: a.paid_on, days_late: n, extra_to_pay: extra, note: 'on the contributions: a late declaration also has its own fine, set by the CNSS' }; else facts.if_one_month_late = { extra_to_pay: extra }; }
  return { facts, card: { type: 'cnss', id, filed, irId: 'ir-salaires:' + m, irFiled: done(P, 'ir-salaires:' + m), checks, title: facts.month, month: m, hero: facts.to_pay_cnss, employer: facts.of_which_employer, employee: facts.of_which_kept_from_salaries, ir: facts.income_tax_withheld, date: day.day, irDate: ir, rows: facts.each } };
}

/* Les prochaines échéances, avec un montant quand Kiwi peut le calculer. */
/* Une année, un trimestre, un mois : le nom court de ce qu'on déclare. */
export const span = ({ from, to }, shop, lang) => (from.slice(5) === '01-01' && to.slice(5) === '12-31' ? from.slice(0, 4) : from.slice(0, 7) === to.slice(0, 7) ? monthName(to.slice(0, 7), lang) : to === monthEnd(addMonth(from.slice(0, 7), 2)) ? quarterName(+to.slice(0, 4), +to.slice(5, 7) / 3, lang) : periodName({ from, to }, shop.today, lang));
export async function dates(shop, a = {}, lang = 'fr') {
  const P = await profileOf(shop); if (!P.done && !P.takesVat && !P.staff) need(P);
  /* « Qu'est-ce que je paie en avril ? » : les dates de ce mois-là, et leur total ; un mois passé n'a plus d'échéance. */
  const M = a.period ? readPeriod(shop, a.period) : null, end = M && (M.to === shop.today ? monthEnd(M.to) : M.to), W = M ? { from: M.from, to: end } : null, past = !!W && W.to < shop.today, then = W && (W.from.slice(0, 7) === W.to.slice(0, 7) ? monthName(W.to.slice(0, 7), lang) : periodName(W, shop.today, lang)), due = (to) => MA.dueDates({ regime: P.regime, vat: P.vat || (P.takesVat ? 'month' : 'none'), staff: P.staff, aeMonthly: P.aeMonthly, cpuQuarterly: P.cpuQuarterly }, past ? W.from : shop.today, to); const far = add(shop.today, a.days || 100); let all = due(past ? W.to : W ? (W.to > far ? W.to : far) : a.until ? readPeriod(shop, a.until).to : far), L = all.filter((d) => past || !done(P, d.id)); const out = [], hit = W ? L.filter((d) => d.due >= W.from && d.due <= W.to) : L; if (hit.length) L = hit;
  /* Au forfait, l'échéance tombe une fois l'an : on va la chercher plus loin plutôt que de laisser la page vide. */
  if (!L.length && !a.until && !a.days) { all = due(add(shop.today, 400)); L = all.filter((d) => !done(P, d.id)).slice(0, 2); }
  for (const d of L.slice(0, 14)) {
    const /** @type {any} */ x = { kind: d.kind, id: d.id, until: d.until, ...(d.moved ? { legal_date: d.due } : {}), period: span(d.period, shop, lang), ...(d.check ? { to_confirm: d.check } : {}) };
    try {
      const done = d.period.to < shop.today;
      if (d.kind === 'tva') { const r = await vatReturn(shop, { period: d.period.from + '..' + d.period.to }, lang); x.amount = r.card.due; if (!done) x.so_far = true; }
      else if (d.kind === 'ae') { const r = await aeReturn(shop, { period: d.period.to }, lang); x.amount = r.card.due; if (!done) x.so_far = true; }
      else if (d.kind === 'cnss' || d.kind === 'ir-salaires') { const w = await wages(shop, d.period.to.slice(0, 7)); x.amount = mad(d.kind === 'cnss' ? w.cnssCents : w.irCents); if (!x.amount) continue; }
      else if (d.kind === 'cpu') { const v = await flatFor(shop, P, +d.period.from.slice(0, 4)); if (v) { x.amount = mad(P.cpuQuarterly ? Math.ceil(v.dueCents / 400) * 100 : v.dueCents); if (v.since) x.estimate = true; else if (!done) x.so_far = true; } }
      else if (d.kind === 'cm') { const /** @type {any} */ m = await minimum(shop, {}, lang); if (m.facts.exempt) continue; if (m.facts.year === +d.period.from.slice(0, 4)) { x.amount = m.facts.minimum_contribution; if (m.card.since) x.estimate = true; else if (!done) x.so_far = true; } }
      /* L'impôt sur le bénéfice reste une estimation ; quand il manque trop de dépenses, la date seule vaut mieux qu'un faux montant. */
      else if (d.kind === 'ir' || d.kind === 'is') { const r = await income(shop, { period: d.period.from.slice(0, 4) }, lang); if (r.card.type === 'income' && r.card.sure && r.card.paid != null) { x.amount = r.card.hero; x.estimate = true; if (!done) x.so_far = true; } }
      else if (d.kind === 'is-acompte') { const c = await instalment(shop, P, +d.period.from.slice(0, 4)); if (c) { x.amount = mad(c); x.estimate = true; } }
    } catch (_) { /* le montant manque, la date reste */ }
    out.push(x);
  }
  const filedRows = past ? [] : all.filter((d) => done(P, d.id)).map((d) => ({ kind: d.kind, id: d.id, until: d.until, period: span(d.period, shop, lang), amount: done(P, d.id).amount, at: done(P, d.id).at }));
  const sum = r2(out.reduce((t, /** @type {any} */ x) => t + (x.amount || 0), 0)), ask = W ? { asked_for: then, ...(hit.length && out.length ? { to_pay: sum, ...(out.some((/** @type {any} */ x) => !x.amount) ? { some_amounts_not_known_yet: true } : {}) } : { nothing_to_pay_then: true }), ...(past ? { already_past: 'this is what was due then; Kiwi does not see the payments made to the tax office' } : {}) } : {};
  const facts = { today: shop.today, ...ask, next: out.slice(0, 8).map(({ id, ...x }) => x), ...(filedRows.length ? { already_filed: filedRows.map(({ id, at, ...x }) => x) } : {}), ...(P.done ? {} : { note: 'the tax status is not known yet: income tax dates are missing, offer the tax interview' }) };
  return { facts, card: { type: 'dates', rows: out, filed: filedRows, regime: P.regime, left: P.asked.length, ...(W && hit.length && sum ? { of: then, sum, about: out.some((/** @type {any} */ x) => x.estimate || x.so_far) } : {}) } };
}
/* Passé la dernière loi de finances lue, les taux se vérifient : la fiche le dit, le modèle aussi. */
/* L'année, le plafond, le forfait : les mêmes règles, à partir de la même date. */
export const asked = (shop, a0) => { const a = a0.paid_on === 'today' ? { ...a0, paid_on: shop.today } : a0; if (a.period && ['income', 'year', 'ceiling', 'minimum', 'flat'].includes(a.what)) known(readPeriod(shop, a.period).to); return a; };
export const dated = (shop, r) => (+shop.today.slice(0, 4) > MA.LAST_LAW && r && r.facts ? { ...r, facts: { ...r.facts, rates_to_check: `these rates are those of the ${MA.LAST_LAW} finance law: a newer one may have changed them` }, card: r.card && { ...r.card, old: MA.LAST_LAW } } : r);
/* Une facture, avant de la payer ou de la saisir : combien de TVA, et la récupère-t-on ? */
export async function oneBill(shop, a = {}, lang = 'fr') {
  const rate = Number(a.rate) || 20, ttc = Math.round((a.with_vat != null ? a.with_vat : a.without_vat * (1 + rate / 100)) * 100), x = MA.splitTtc(ttc, rate * 100), P = await profileOf(shop), cash = a.method === 'cash' && ttc > MA.rule('tva.especes.jour', shop.today < '2026-01-01' ? '2026-01-01' : shop.today).value, no = !P.takesVat && P.done;
  const facts = { with_vat: mad(ttc), rate_pct: rate, vat_inside: mad(x.vat), without_vat: mad(x.ht), recoverable: no ? 'no, this shop does not charge VAT' : cash ? 'no: paid in cash above 5,000 MAD in one day to one supplier' : a.kind === 'fuel' || a.kind === 'car' || a.kind === 'gift' || a.kind === 'reception' ? 'no: this kind of purchase is excluded' : 'yes, with a real invoice (number, ICE, VAT shown)', ...(cash ? { vat_lost: mad(x.vat) } : {}), rules: notesFor([...(cash ? ['cash_purchases'] : []), ...(a.kind ? ['not_deductible'] : []), 'invoice_for_vat'], lang).map((n) => n.text) };
  return { facts, card: { type: 'bill', ttc: facts.with_vat, ht: facts.without_vat, vat: facts.vat_inside, rate, ok: !no && !cash && !['fuel', 'car', 'gift', 'reception'].includes(a.kind), cash } };
}
/* Ce que la loi de finances 2027 change pour cette boutique, en chiffres. */
export async function law2027(shop, a = {}, lang = 'fr') {
  const P = await profileOf(shop), w = await wages(shop, shop.today.slice(0, 7)), gain = w.rows.map((r) => ({ name: r.name, more_net_per_month: r2(mad(MA.payslip({ grossCents: r.grossCents, day: '2027-01-31' }).netCents - MA.payslip({ grossCents: r.grossCents, day: '2026-12-31' }).netCents)) })).filter((x) => x.more_net_per_month > 0.5), ids = [...(P.regime === 'ae' || P.regime === 'cpu' || P.regime === 'rns' ? ['law_2027_cards'] : []), 'law_2027_income', 'e_invoicing'];
  const /** @type {any} */ facts = { for_status: P.regime || 'unknown', changes: notesFor(ids, lang), ...(gain.length ? { staff_net_pay_rises: gain } : w.rows.length ? { staff: 'the salaries here already pay no income tax, so net pay does not change' } : {}) };
  try { const c = await yearTax(shop, {}, lang); if (c.facts.year === 2026) facts.your_income_tax = { with_2026_rules: c.facts.income_tax_this_year_estimate, same_figures_with_2027_rules: c.facts.income_tax_same_figures_next_year }; } catch (_) { /* pas assez de chiffres */ }
  return { facts, card: { type: 'law', ids, tax: facts.your_income_tax || null, gain } };
}
