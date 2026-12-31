/* Kiwi AI · l'argent : ce qui reste vraiment, le seuil du jour, les dépenses, les fournisseurs qui
 * montent. Ce qu'il y aura en caisse quand il faudra payer : cash.mjs. */
import { add, list, addMonth, monthEnd, periodName, monthName, against, monthsIn, dayName } from './period.mjs';
import { mad, r1, pct, rise, match, group, net, noHouse, oneHouse, readPeriod, Ask, fold } from './sales.mjs';
import { vatOf, r2 } from './items.mjs';
import { spentOn, twin } from './spent-on.mjs';
import { nameOf } from './names.mjs';
import { ARABIC, norm } from './read/norm.mjs';
import { sense, tokens } from './read/names.mjs';
import { BOUGHT, STAFF } from './read/spent.mjs';
import { without } from './say/less.mjs';
import { CATEGORIES, CHARGE_CAT, GOODS_CATS } from '../../expenses/engine.js';
import { kin, same } from './match.mjs';
import { payslip, grossFor } from './tax-ma.mjs';
import { asTeam, everyone, payOn } from './crew.mjs';
import { feesOf } from './fees.mjs';

const GOODS = new Set(['meat', 'produce', 'grocery', 'drinks', 'supplier', 'goods', 'stock', 'dairy', 'bakery']);
export const monthDays = (m) => +monthEnd(m).slice(8);
/* Ce qu'un mois doit à quelqu'un, par la règle d'Équipe (shop.payRule) : un contrat entamé compte ses jours, les heures pointées leur taux. */
export function dueFor(shop, T, m, month) {
  const days = list(month + '-01', monthEnd(month)), own = days.filter((d) => (!m.from || d >= m.from) && (!m.until || d <= m.until)), row = T.hours[m.id] || {}; if (!own.length) return null;
  const f = shop.payRule([asTeam(m)], T.hours, { days });
  return { cents: Math.round((f.baseDue + f.variablePay) * 100), days: own.length, of: days.length, worked: own.filter((d) => Number(row[d]) > 0).length, hours: r1(f.totalHours) };
}
/* La paie d'un mois : ce que chacun touche, et ce qu'il coûte avec les charges de la CNSS. Les personnes à charge baissent l'impôt retenu (memo.people). */
export async function wages(shop, month) {
  const T = await shop.team(), memo = await shop.memo(), kind = (memo.tax || {}).salaryKind || 'net', to = monthEnd(month), day = to < '2026-01-01' ? '2026-01-31' : to, all = everyone(T).map((m) => ({ m: payOn(m, month), d: dueFor(shop, T, m, month) })).filter((x) => x.d);
  /* `pay` : ce que CE mois doit, pas toujours le salaire du contrat (embauche ou départ en cours de mois, heures payées au taux). */
  const rows = all.filter((/** @type {any} */ x) => x.d.cents > 0).map((/** @type {any} */ { m, d }) => { const dependents = ((memo.people || {})[m.id] || {}).family || 0, g = kind === 'gross' ? d.cents : grossFor({ netCents: d.cents, dependents, day }), s = payslip({ grossCents: g, dependents, day }); return { id: m.id, name: m.name, job: m.job, pay: d.cents / 100, ...(d.days < d.of ? { days: d.days, of: d.of } : {}), worked: d.worked, hours: d.hours, dependents, ...s }; });
  const sum = (k) => rows.reduce((t, r) => t + r[k], 0);
  return { kind, rows, netCents: sum('netCents'), grossCents: sum('grossCents'), costCents: sum('totalCostCents'), cnssCents: sum('toCnssCents'), irCents: sum('irCents'), noHours: all.filter((/** @type {any} */ { m, d }) => !(m.pay > 0) && m.hourly > 0 && !(d.cents > 0)).map(({ m }) => m.name) };
}

/* Les ventes sans la TVA, rayon par rayon : un plat à 10 % et une boisson à 20 % ne se divisent pas pareil. */
export async function netSales(shop, from, to, /** @type {any} */ only = null) {
  const vat = await vatOf(shop), on = (r) => !only || only.includes(r.day), L = group((await shop.lines({ from, to, by: 'cat', ...(only ? { time: true } : {}) })).filter(on)), T = (await shop.tickets({ from, to })).filter(on).reduce((t, r) => ({ pos: t.pos + r.pos, neg: t.neg + r.neg, n: t.n + (r.n || 0) }), { pos: 0, neg: 0, n: 0 }), ttc = net(T);
  const lineTtc = L.reduce((t, x) => t + x.net, 0) || 1, htShare = L.reduce((t, x) => t + vat.ht(x.net, x.k, to), 0) / lineTtc, sales = ttc * (L.length ? htShare : 1 / (1 + (vat.rate || 0) / 100));
  return { L, ttc, lineTtc, sales, tickets: T.n };
}
/* L'équipe, ses charges d'employeur, et tout le reste sauf la marchandise, sur une période. Les charges de l'employeur manquent presque
 * toujours dans Mes charges : on les ajoute, et on le dit. */
async function running(shop, from, to, packed) {
  const o = await shop.overheads(from, to), opened = ((await shop.firstDay()) || shop.today).slice(0, 7), months = [...new Set(list(from, to).map((d) => d.slice(0, 7)))].filter((m) => m >= opened); let extra = 0;
  for (const m of months) { const w = await wages(shop, m), days = list(m + '-01', monthEnd(m)).filter((d) => d >= from && d <= to).length; extra += Math.max(0, w.costCents - w.rows.reduce((t, r) => t + r.pay * 100, 0)) * days / monthDays(m); }
  if (o.staff > 0 && o.list.length && (await shop.doc('charges') || {}).social && ((await shop.doc('charges')).social || {}).rate) extra = 0;
  return { o, staff: o.staff, extra, other: o.list.filter((x) => x.cat !== 'staff' && !(packed && x.cat === 'packaging')) };   // l'emballage déjà compté par vente : ses achats ne se comptent pas une deuxième fois
}
/* Le résultat d'une période : ventes sans TVA - marchandise - commissions et emballages - équipe - charges - autres dépenses. */
export async function result(shop, from, to) {
  const { L, ttc, lineTtc, sales, tickets } = await netSales(shop, from, to);
  const costedTtc = L.reduce((t, x) => t + x.costed, 0), cost = L.reduce((t, x) => t + x.cost, 0), known = costedTtc / lineTtc, cogs = known > 0.5 ? cost / known : cost;
  const fees = await feesOf(shop, from, to), { o, staff, extra, other } = await running(shop, from, to, fees.packaging > 0), by = Object.fromEntries(o.list.map((x) => [x.cat, x.cents]));
  const total = other.reduce((t, x) => t + x.cents, 0) + staff + extra;
  return { ttc, tickets, sales, vat: ttc - sales, cogs, known, fees, staff, extra, other, by, total, profit: sales - cogs - fees.total - total, extras: o.extras };
}
/* « combien je gagne le dimanche ? » : les ventes de ces jours-là, et leur part du loyer, des salaires et du reste. Un four acheté un mardi n'est pas une charge du dimanche. */
async function resultOn(shop, p) {
  const all = await result(shop, p.from, p.to), { L, ttc, lineTtc, sales, tickets } = await netSales(shop, p.from, p.to, p.days), share = p.days.length / list(p.from, p.to).length, once = await oneOffs(shop, p.from, p.to, all);
  const costed = L.reduce((t, x) => t + x.costed, 0), cost = L.reduce((t, x) => t + x.cost, 0), known = costed / lineTtc, cogs = known > 0.5 ? cost / known : cost, big = (k) => once.reduce((t, x) => t + (x.category === k ? x.amount * 100 : 0), 0);
  const other = all.other.map((x) => ({ ...x, cents: Math.max(0, x.cents - big(x.cat)) * share })), staff = all.staff * share, extra = all.extra * share, total = other.reduce((t, x) => t + x.cents, 0) + staff + extra, fees = await feesOf(shop, p.from, p.to, p.days);
  return { ...all, ttc, tickets, sales, vat: ttc - sales, cogs, known, fees, staff, extra, other, total, profit: sales - cogs - fees.total - total };
}
/* « et si le loyer passe à 16 000 ? » : une charge du mois, son nouveau montant, et ce que cela change au résultat et aux ventes qu'il faut. */
export const PARTS = { staff: (r) => r.staff + r.extra, goods: (r) => r.cogs }, SHARED = ['staff', 'goods', 'repairs', 'packaging', 'transport', 'commissions'];   // ce qu'on peut rapporter aux ventes, sans « et si »
export const MOVABLE = ['rent', 'energy', 'utilities', 'telecom', 'insurance', 'accounting', 'software', 'cleaning', 'marketing', 'financing'];   // un salaire a ses propres charges : c'est l'outil salary
function imagined(a, r, { days, rate, factor, beHt, big }) {
  const month = (c) => Math.round(c / days * 30.4 / 100) * 100, TWIN = { energy: 'utilities', utilities: 'energy' }[a.cost], had = (r.other.find((x) => x.cat === a.cost) || r.other.find((x) => x.cat === TWIN) || {}).cents || 0, exact = days >= 28 && days <= 31, now = exact ? had : month(had);
  /* « monter de 16 000 » un loyer de 14 000 : c'est le nouveau loyer qu'on a dit. */
  const add = a.new_cost > 0 ? null : a.cost_percent ? now / 100 * a.cost_percent / 100 : a.add_cost, then = Math.round((add == null || add >= now / 100 * 0.9 && now ? (a.new_cost || add) : now / 100 + add) * 100); if (!(then >= 0) || then === now) return null;
  const d = then - now, own = big.reduce((t, x) => t + x.amount * 100, 0), usual = exact ? r.profit + own : month(r.profit + own), more = rate > 0 ? d / 30.4 / rate * factor : 0;
  return { cost: a.cost, now: mad(now), then: mad(then), change_per_month: mad(d), kept_per_month_now: mad(usual), kept_per_month_then: mad(usual - d), break_even_per_day_now: mad(beHt * factor), break_even_per_day_then: mad(beHt * factor + more), sales_per_day_to_make_up_for_it: mad(Math.abs(more)), ...(now ? {} : { not_in_the_costs_today: true }) };
}
/* « à ce rythme » : où le mois en cours finira. Les jours déjà finis donnent le rythme (aujourd'hui n'a pas encore vendu, mais son loyer court) ;
 * un achat exceptionnel ne se répète pas. Moins de cinq jours : trop tôt pour le dire. */
async function monthEndAt(shop, p, own) {
  const m = shop.today.slice(0, 7), eve = add(shop.today, -1), n = list(p.from, eve).length, all = monthDays(m); if (p.from !== m + '-01' || n < 5 || n >= all) return null;
  const r = await result(shop, p.from, eve), gone = (await oneOffs(shop, p.from, eve, r)).reduce((t, x) => t + x.amount * 100, 0); return mad((r.profit + gone) / n * all - own);
}
const oneOffs = async (shop, from, to, r) => (await shop.spent(from, to)).filter((e) => ['equipment', 'repairs', 'other'].includes(e.category || e.cat) && (e.cents ?? e.amountCents) > r.sales * 0.05).map((e) => ({ what: e.supplier || e.note || e.category, category: e.category || e.cat, amount: mad(e.cents ?? e.amountCents) }));
export async function profit(shop, a = {}, lang = 'fr') {
  const p = readPeriod(shop, a.period, 'last_month'), first = await shop.firstDay(); if (!first) throw new Ask('no-sales-yet'); if (p.to < first) throw new Ask('before-first-sale', { first_sale: first }); if (p.from < first) p.from = first;   // un loyer d'avant la première vente n'est pas une perte
  if (p.days) p.days = p.days.filter((d) => d >= p.from && d <= shop.today);
  const some = !!(p.days && p.days.length), r = some ? await resultOn(shop, p) : await result(shop, p.from, p.to), days = some ? p.days.length : list(p.from, p.to).length, big = some ? [] : await oneOffs(shop, p.from, p.to, r), paid = (((await shop.team()) || {}).members || []).filter((m) => m.pay > 0 || m.hourly > 0).length;
  const fixedMonthly = (r.staff + r.extra + (r.total - r.staff - r.extra - big.reduce((t, x) => t + x.amount * 100, 0))) / days * 30.4, margin = r.sales > 0 ? (r.sales - r.cogs) / r.sales : 0, rate = r.sales > 0 ? (r.sales - r.cogs - r.fees.total) / r.sales : 0, beHt = rate > 0 ? fixedMonthly / 30.4 / rate : 0, factor = r.sales > 0 ? r.ttc / r.sales : 1;
  const spend = [{ name: 'goods', amount: mad(r.cogs) }, { name: 'staff_pay', amount: mad(r.staff) }, ...(r.extra ? [{ name: 'employer_social_charges_estimate', amount: mad(r.extra) }] : []), ...[...r.fees.list, ...r.other].map((x) => ({ name: x.cat, amount: mad(x.cents) }))].filter((x) => x.amount > 0).sort((x, y) => y.amount - x.amount);
  const /** @type {any} */ facts = { period: periodName(p, shop.today, lang), in_progress: p.live || undefined, ...(some ? { only_these_days: days, shared_costs: 'rent, salaries and bills counted for their share of the days' } : {}), sales_with_vat: mad(r.ttc), ...(r.vat > 1 ? { vat_inside: mad(r.vat) } : {}), sales_without_vat: mad(r.sales), cost_of_goods: mad(r.cogs), gross_margin: mad(r.sales - r.cogs), gross_margin_pct: r1(margin * 100), costs: spend.filter((x) => x.name !== 'goods'), total_costs_besides_goods: mad(r.total + r.fees.total), ...(r.staff > 0 && paid ? { people_paid: paid } : {}), result_before_income_tax: mad(r.profit), result_pct_of_sales: r.sales ? r1(r.profit / r.sales * 100) : null, biggest_cost: spend[0], ...(big.length ? { one_off_purchases_included: big, result_without_one_off: mad(r.profit + big.reduce((t, x) => t + x.amount * 100, 0)) } : {}), break_even_sales_per_day_with_vat: mad(beHt * factor), average_sales_per_day_with_vat: mad(r.ttc / days), ...(r.tickets ? { average_ticket: mad(r.ttc / r.tickets) } : {}), ...(r.known < 0.98 ? { cost_known_for_pct_of_sales: r1(r.known * 100) } : {}), missing: [...(r.staff ? [] : ['no salaries entered']), ...(r.other.length ? [] : ['no rent or bills entered']), ...(r.known < 0.5 ? ['most items have no cost price'] : [])] };
  if (!facts.missing.length) delete facts.missing;
  if (p.live) { const end = await monthEndAt(shop, p, big.reduce((t, x) => t + x.amount * 100, 0)); if (end != null) facts.month_end_at_this_pace = end; }
  if (a.cost) { const c = PARTS[a.cost] ? PARTS[a.cost](r) : ([...r.fees.list, ...r.other].find((x) => x.cat === a.cost) || {}).cents || 0; if (a.cost === 'commissions' && r.fees.by.length) facts.commissions = r.fees.by.map((x) => ({ name: x.k, amount: mad(x.cents) })); facts.cost_share = { cost: a.cost, amount: mad(c), pct_of_sales: r.sales > 0 ? r1(c / r.sales * 100) : null }; }
  const what = MOVABLE.includes(a.cost) && (a.new_cost > 0 || a.add_cost || a.cost_percent) ? imagined(a, r, { days, rate, factor, beHt, big }) : null; if (what) facts.what_if = what;
  return { facts, card: { type: 'profit', ...(what ? { whatIf: what } : {}), title: facts.period, hero: facts.result_before_income_tax, rate: facts.result_pct_of_sales, steps: [{ k: 'sales', v: facts.sales_without_vat }, ...spend.map((x) => ({ k: x.name, v: -x.amount }))], breakEven: facts.break_even_sales_per_day_with_vat, perDay: facts.average_sales_per_day_with_vat, oneOff: big, live: p.live } };
}

const amount = (e) => e.cents ?? e.amountCents ?? 0;
/* « en loyer », « pour le plombier », « en marchandises » : une case entière quand le mot est son nom ; sinon les factures qui le disent,
 * chez qui ou dans leur note ; sinon la case où il tombe. Rien de tout cela : on le dit, jamais le total de toutes les dépenses. */
const root = (w) => w.replace(/(?:es|s|x)$/, ''), pure = (w) => (ARABIC.test(w) ? w.replace(/^و(?=ال)/, '').replace(/^ال(?=\S{2,})/, '') : w);
/* Le même mot : « lait » et « laits », « الأنترنت » et « internet », « قهوة » et « café ». */
const like = (a, b) => { const x = pure(a), y = pure(b); return x === y || root(x) === root(y) || (x.length > 3 && y.length > 3 && (y.startsWith(x) || x.startsWith(y))) || (!!sense(x) && sense(x) === sense(y)) || (!!twin(x) && twin(x) === twin(y)) || (ARABIC.test(x) !== ARABIC.test(y) && x.length > 3 && y.length > 3 && same(x, y)); };
const WORDY = { energy: 'electricity|electricite|power|do|ddow|dow|ضو|الضو|كهربا|الكهربا', meat: 'viandes?|meat|7em|l{1,2}i?7[ae]?m|l?h[ae]m|لحم|اللحم', marketing: 'pub|publicite|ads?|advertising|اشهار|الاشهار', repairs: 'reparations?|repairs?|اصلاح|الاصلاح', transport: 'transports?|نقل|النقل', packaging: 'emballages?|packaging|تغليف|التغليف', drinks: 'boissons?|drinks?', produce: 'legumes?|fruits?|vegetables?|khodra|lkhodra|خضر|الخضر|خضره|الخضره' };
function spentFor(said, year, charges) {
  const q = String(said).replace(/\s+/g, ' ').trim().slice(0, 60), w = tokens(norm(q)).filter((x) => x.length > 1 && !/^(?:et|and|de|du|des|la|le|les|en|the|of|for|و)$/.test(x)); if (!w.length) { const k = spentOn(q); return k === 'other' ? null : { key: k, in: (e) => (e.category || e.cat) === k, asked: q }; }
  if (BOUGHT.test(` ${norm(q)} `)) return { key: 'goods', in: (e) => GOODS_CATS.includes(e.category || e.cat) };
  const all = (text) => { const T = tokens(norm(text)); return w.every((x) => T.some((y) => like(x, y))); }, label = (k) => ['fr', 'en', 'ar', 'dj', 'az'].some((l) => all(nameOf('cat', k, l))) || (WORDY[k] && w.every((x) => new RegExp(`^(?:${WORDY[k]})$`).test(x)));
  const named = CATEGORIES.find((k) => k !== 'other' && k !== 'supplier' && label(k)), main = named && ((WORDY[named] && w.every((x) => new RegExp(`^(?:${WORDY[named]})$`).test(x))) || ['fr', 'en', 'ar', 'dj', 'az'].some((l) => tokens(norm(nameOf('cat', named, l))).length === w.length)), cat = named || spentOn(q), key = cat === 'other' ? null : cat, plan = charges.filter((c) => all(`${c.name} ${nameOf('cat', c.cat, 'fr')} ${nameOf('cat', c.cat, 'ar')}`) || named && (CHARGE_CAT[c.cat] || 'other') === key), planned = plan.reduce((t, c) => t + c.cents, 0), box = key && { key, in: (e) => (e.category || e.cat) === key };
  const told = (e) => all(`${e.supplier || ''} ${e.note || ''}`); if (main || (named && w.length > 1)) return { ...box, planned }; if (year.some(told)) return { text: q, in: told, planned }; if (planned) return { text: q, in: told, planned }; return box ? { ...box, ...(named ? {} : { asked: q }) } : null;
}
/* « l'électricité » → { in(facture), name } : la même lecture pour la TVA d'une seule chose (vat-part.mjs). */
export async function picked(shop, said, lang) { const /** @type {any} */ on = spentFor(said, await shop.spent(add(shop.today, -400), shop.today), await shop.charges(shop.today.slice(0, 7))); return on && { in: on.in, key: on.text ? null : on.key, name: on.text || nameOf('cat', on.key, lang) }; }
/* Des mois entiers se comptent en mois ; le reste, en jours. */
/* Factures + équipe + charges qu'aucune facture ne dit encore (une facture d'électricité entrée remplace l'électricité prévue). */
async function everything(shop, from, to, bills, skip = [], every = bills) {
  const first = await shop.firstDay(), start = first && first > from ? first : from; if (start > to) return null;
  const r = await running(shop, start, to), own = every.filter((e) => !GOODS_CATS.includes(e.category || e.cat) && !skip.includes(e.category || e.cat) && e.date >= start).reduce((t, e) => t + amount(e), 0), staff = skip.includes('staff') ? 0 : r.staff + r.extra, fixed = Math.max(0, r.other.reduce((t, x) => t + (skip.includes(x.cat) ? 0 : x.cents), 0) - own); if (staff + fixed < 100) return null;
  return { salaries: mad(staff), fixed_costs: mad(fixed), total: mad(bills.reduce((t, e) => t + amount(e), 0) + staff + fixed), months: monthsIn(start, to), days: list(start, to).length };
}
/* Ce que la question écarte : « hors loyer et marchandises », « au-dessus de 1 000 ». `keys` : les cases entières, que l'équipe et les charges fixes quittent aussi. */
async function leaving(shop, a, lang) {
  const said = String(a.except || '').split(',').map((x) => x.trim()).filter(Boolean).slice(0, 4), out = /** @type {any} */ ({ names: [], keys: [], sized: a.over > 0 || a.under > 0, keep: (_) => true }); if (!said.length && !out.sized) return out;
  const year = said.length ? await shop.spent(add(shop.today, -400), shop.today) : [], charges = said.length ? await shop.charges(shop.today.slice(0, 7)) : [], houses = [...new Set(year.map((e) => e.supplier).filter(Boolean))], drop = [];
  for (const x of said) { const house = oneHouse(x, houses), staff = STAFF.test(norm(x)), on = /** @type {any} */ (house ? { text: house, in: (e) => e.supplier === house } : staff ? { key: 'staff', in: (e) => (e.category || e.cat) === 'staff' } : spentFor(x, year, charges)); if (!on) throw new Ask('expense-unknown', { asked: x.slice(0, 60), suppliers: kin(x, houses) }); drop.push(on.in); out.names.push(on.text || nameOf('cat', on.key, lang)); if (!on.text) out.keys.push(...(on.key === 'goods' ? GOODS_CATS : [on.key])); }
  out.keep = (e) => !drop.some((f) => f(e)) && !(a.over > 0 && amount(e) <= a.over * 100) && !(a.under > 0 && amount(e) >= a.under * 100); return out;
}
/* « par mois », « par jour » : depuis la première facture entrée, jamais sur des mois où Kiwi n'avait encore rien. */
function average(p, total, today, rows, was) {
  if (p.days) { const own = p.days.filter((d) => d <= today).length; return own > 1 ? { per_day: mad(total / own) } : {}; }
  const days = list(p.from, p.to > today ? today : p.to), first = was.length ? days[0] : rows.reduce((t, e) => (!t || e.date < t ? e.date : t), null); if (!first || days.length < 7) return {}; const own = days.filter((d) => d >= first);
  return { per_day: mad(total / own.length), ...(own.length > 45 ? { per_month: mad(total / monthsIn(first.slice(0, 7) === p.from.slice(0, 7) ? days[0] : first, days[days.length - 1])) } : {}) };
}
/* Les dépenses : par catégorie, par fournisseur, une seule maison ou un seul rayon. */
export async function expenses(shop, a = {}, lang = 'fr') {
  /* « en moyenne », dans une boutique qui n'a pas encore un mois entier : les jours qu'elle a. */
  const whole6 = readPeriod(shop, a.period, 'last_month'), open = a.period === 'last_6_months' ? await shop.firstDay() : null, p = open && open > whole6.to ? readPeriod(shop, 'last_30_days') : whole6, c = against(p, shop.today, a.compare === 'last_year' ? 'last_year' : 'previous'), those = (q) => (e) => !q.days || q.days.includes(e.date), rows = (await shop.spent(p.from, p.to)).filter(those(p)), was = (await shop.spent(c.from, c.to)).filter(those(c));   // « les dépenses des dimanches » : ces jours-là, pas ceux d'entre deux
  let sel = rows, old = was, who = null, /** @type {any} */ on = null;
  if (a.supplier) { const names = [...new Set([...rows, ...await shop.spent(add(shop.today, -400), shop.today)].map((e) => e.supplier).filter(Boolean))], cards = (await shop.suppliers()).map((s) => s.name); who = oneHouse(a.supplier, names) || oneHouse(a.supplier, cards); if (who) { sel = rows.filter((e) => e.supplier === who); old = was.filter((e) => e.supplier === who); } else if (a.about == null) a = { ...a, supplier: undefined, about: a.supplier, house: [...new Set([...names, ...cards])] }; }
  if (a.about) { const year = await shop.spent(add(shop.today, -400), shop.today), names = a.house || [...new Set([...year.map((e) => e.supplier), ...(await shop.suppliers()).map((s) => s.name)].filter(Boolean))]; on = spentFor(a.about, year, await shop.charges(shop.today.slice(0, 7))); if (!on || (a.house && on.key)) throw a.house ? noHouse(a.about, names) : new Ask('expense-unknown', { asked: String(a.about).slice(0, 60), suppliers: kin(a.about, names) }); who = on.text || nameOf('cat', on.key, lang); sel = rows.filter(on.in); old = was.filter(on.in); }
  if (a.category) { const cats = [...new Set(rows.map((e) => e.category || e.cat))], n = match(a.category, cats); if (n.length) { sel = sel.filter((e) => (e.category || e.cat) === n[0]); old = old.filter((e) => (e.category || e.cat) === n[0]); who = who || n[0]; } else throw new Ask('category-unknown', { categories: cats }); }
  /* « hors loyer », « de plus de 1 000 » : les mêmes factures en moins, des deux côtés de la comparaison. */
  const cut = await leaving(shop, a, lang); sel = sel.filter(cut.keep); old = old.filter(cut.keep);
  /* Les factures n'étaient pas encore toutes entrées : « 500 % de plus que l'an dernier » ne dirait rien de vrai. */
  const grace = add(c.from, Math.max(6, Math.round(list(c.from, c.to).length / 10))), whole = was.some((e) => e.date <= grace) || (await shop.spent(add(c.from, -45), add(c.from, -1))).length > 0;
  const total = sel.reduce((t, e) => t + amount(e), 0), before = old.reduce((t, e) => t + amount(e), 0), by = (key) => { const m = new Map(); for (const e of sel) { const k = key(e) || '?', x = m.get(k) || { cents: 0, n: 0 }; x.cents += amount(e); x.n++; m.set(k, x); } return [...m].map(([name, x]) => ({ name, amount: mad(x.cents), bills: x.n, share_pct: r1(x.cents / (total || 1) * 100) })).sort((x, y) => y.amount - x.amount).slice(0, 10); };
  /* « Combien je dépense ? » : les factures ne sont pas tout. L'équipe et le loyer sortent aussi. */
  const days = list(p.from, p.to > shop.today ? shop.today : p.to), all = !who && !cut.sized && !p.days && days.length >= 28 ? await everything(shop, days[0], days[days.length - 1], sel, cut.keys, rows) : null, avg = average(p, total, shop.today, rows, was);
  const cats = by((e) => e.category || e.cat), sup = by((e) => e.supplier || (on && String(e.note || '').slice(0, 40)));
  const facts = { period: periodName(p, shop.today, lang), ...(who ? { for: who, ...(on || a.category ? { part: on && on.text ? 'word' : 'box' } : {}) } : {}), ...(on && !on.text ? { box: on.key } : {}), ...(on && on.asked ? { asked: on.asked } : {}), ...(on && on.planned ? { planned_per_month_in_charges: mad(on.planned) } : {}), ...(cut.names.length ? { without: cut.names } : {}), ...(a.over > 0 ? { bills_over: a.over } : {}), ...(a.under > 0 ? { bills_under: a.under } : {}), total: mad(total), bills: sel.length, before: whole ? { period: periodName(c, shop.today, lang), total: mad(before), change_pct: rise(total, before) } : { none: 'nothing to compare: the bills of that earlier period are not all in Kiwi' }, ...avg, ...(all ? { with_salaries_and_fixed_costs: all, ...Object.fromEntries([['per_month', all.months], ['per_day', all.days]].filter(([k, n]) => avg[k] && n).map((/** @type {any} */ [k, n]) => [`${k}_with_everything`, { salaries: r2(all.salaries / n), fixed_costs: r2(all.fixed_costs / n), total: r2(avg[k] + (all.salaries + all.fixed_costs) / n) }])) } : {}), ...(a.category || on ? {} : { by_category: cats }), ...(a.supplier ? { last_bills: sel.slice(-4).map((e) => ({ date: e.date, amount: mad(amount(e)), note: String(e.note || '').slice(0, 60) })) } : { by_supplier: sup.slice(0, 6) }), biggest_bills: (a.supplier || on) && !cut.sized ? undefined : [...sel].sort((x, y) => amount(y) - amount(x)).slice(0, 3).map((e) => ({ date: e.date, to: e.supplier || e.note, amount: mad(amount(e)) })), note: 'bills and purchases entered in Kiwi; salaries and rent set in Mes charges are not in this total' };
  return { facts, card: !sel.length && (on && on.planned || a.by === 'supplier') ? null : { type: 'spend', title: facts.period, name: [who, without(cut.names, lang)].filter(Boolean).join(' ') || null, hero: facts.total, change: facts.before.change_pct, against: facts.before.period, rows: cut.sized ? [...sel].sort((x, y) => amount(y) - amount(x)).slice(0, 10).map((e) => ({ name: `${e.supplier || String(e.note || '').slice(0, 40) || nameOf('cat', e.category || e.cat, lang)} · ${dayName(e.date, lang)}`, value: mad(amount(e)), share: r1(amount(e) / (total || 1) * 100) })) : (a.category || a.supplier || on || a.by ? sup.filter((x) => !a.by || x.name !== '?') : cats).map((x) => ({ key: a.category || a.supplier || on || a.by ? undefined : 'cat.' + x.name, name: x.name, value: x.amount, share: x.share_pct })) } };
}

/* Qui a augmenté, de combien, depuis quand, et ce que ça coûte par mois. */
/* « à combien j'achète le lait ? » sans facture détaillée : le prix écrit dans la fiche de stock, et on le dit. */
async function sheetPrice(shop, said, period, lang) {
  const L = ((await shop.doc('stock')) || {}).items || [], x = L.find((y) => y.name === match(said, L.map((y) => y.name))[0]); if (!x || !(Number(x.costPerUnit) > 0)) return null; const v = r2(Number(x.costPerUnit)), row = { item: x.name, supplier: '', unit: x.unit, price_before: v, price_now: v, change_pct: 0 };
  return { facts: { paid_now: [{ item: x.name, unit: x.unit, price: v, from: 'the stock sheet: no dated purchase with a price' }], ...(period ? { bought: { period: periodName(readPeriod(shop, period), shop.today, lang), item: x.name, quantity: 0, unit: x.unit, amount: 0, suppliers: [] } } : {}) }, card: { type: 'prices', rows: [row] } };
}
export async function supplierPrices(shop, a = {}, lang = 'fr') {
  const from = add(shop.today, -(a.days || 365)), all = await shop.purchases(from, shop.today); if (a.item && !a.supplier && !match(a.item, [...new Set(all.map((l) => l.label))]).length) { const x = await sheetPrice(shop, a.item, a.period, lang); if (x) return x; } if (!all.length) throw new Ask('no-purchases-yet', { hint: 'the owner has not entered purchase orders with prices' });
  let names = [...new Set(all.map((l) => l.label))]; const suppliers = [...new Set(all.map((l) => l.supplier))]; let sel = all, house = null;
  if (a.supplier) { const n = house = oneHouse(a.supplier, suppliers);
    /* Une maison qu'on connaît par ses factures, sans le prix des articles : on le dit, elle n'est pas « introuvable ». */
    if (!n) { const cards = (await shop.suppliers()).map((s) => s.name), k = oneHouse(a.supplier, cards); if (k) return { facts: { supplier: k, no_item_prices: true, went_up: [] } }; throw noHouse(a.supplier, [...new Set([...suppliers, ...cards])]); }
    sel = sel.filter((l) => l.supplier === n); } if (a.item) { const n = match(a.item, names); if (!n.length) throw new Ask('ingredient-unknown', { asked: String(a.item).slice(0, 60) }); sel = sel.filter((l) => l.label === n[0]); if (!sel.length) throw new Ask('ingredient-unknown', { asked: n[0] }); }
  names = [...new Set(sel.map((l) => l.label + '|' + l.supplier))]; const out = [];
  for (const k of names) {
    const L = sel.filter((l) => l.label + '|' + l.supplier === k), last = L[L.length - 1], first = L[0].unit_cents, now = last.unit_cents, steps = L.filter((l, i) => i > 0 && l.unit_cents !== L[i - 1].unit_cents), recent = L.filter((l) => l.day >= add(shop.today, -60)), spanD = Math.max(30, Math.min(60, list(L[0].day, shop.today).length)), per = recent.reduce((t, l) => t + l.qty, 0) / spanD * 30.4;
    const cheaper = all.filter((l) => l.label === last.label && l.supplier !== last.supplier && l.day >= add(shop.today, -90)).sort((x, y) => x.unit_cents - y.unit_cents)[0];
    out.push({ item: last.label, supplier: last.supplier, unit: last.unit, price_before: mad(first), price_now: mad(now), change_pct: pct(now, first), first_change: steps.length ? steps[0].day : undefined, steps: steps.length ? steps.slice(-5).map((l) => ({ date: l.day, price: mad(l.unit_cents) })) : undefined, bought_per_month: r1(per), extra_cost_per_month: r2((now - first) / 100 * per), ...(cheaper && cheaper.unit_cents < now ? { cheaper_at: { supplier: cheaper.supplier, price: mad(cheaper.unit_cents) } } : {}), _s: L.map((l) => ({ d: l.day, v: mad(l.unit_cents) })) });
  }
  let got = null; if (a.item && a.period) { const p = readPeriod(shop, a.period), L = sel.filter((l) => l.day >= p.from && l.day <= p.to); got = { period: periodName(p, shop.today, lang), item: sel[0].label, quantity: r1(L.reduce((t, l) => t + l.qty, 0)), unit: sel[0].unit, amount: mad(L.reduce((t, l) => t + l.qty * l.unit_cents, 0)), suppliers: [...new Set(L.map((l) => l.supplier))] }; }
  const paid = a.item ? out.map((x, i) => ({ item: x.item, supplier: x.supplier, unit: x.unit, price: x.price_now, last_bought: x._s[x._s.length - 1].d, bought_since: x._s[0].d, ...(x.price_now !== x.price_before ? { price_before: x.price_before, change_pct: x.change_pct, changed_since: x.first_change, extra_cost_per_month: x.extra_cost_per_month } : {}), ...(x.cheaper_at ? { cheaper_at: x.cheaper_at } : {}) })).sort((x, y) => (x.last_bought < y.last_bought ? 1 : -1)).slice(0, 4) : null;
  const up = out.filter((x) => x.price_now > x.price_before).sort((x, y) => y.extra_cost_per_month - x.extra_cost_per_month), facts = { since: from, ...(house ? { supplier: house } : {}), ...(paid ? { paid_now: paid } : {}), ...(got ? { bought: got } : {}), went_up: up.slice(0, 6).map(({ _s, ...x }) => x), went_down: out.filter((x) => x.price_now < x.price_before).slice(0, 4).map(({ _s, ...x }) => x), unchanged: out.filter((x) => x.price_now === x.price_before).slice(0, 8).map((x) => x.item), extra_cost_per_month_total: r2(up.reduce((t, x) => t + x.extra_cost_per_month, 0)) };
  return { facts, card: { type: 'prices', rows: (up.length ? up : out).slice(0, 5).map(({ _s, ...x }) => ({ ...x, series: _s.slice(-60) })) } };
}

/* La marge, mois après mois, et ce qui la fait bouger : les prix d'achat, le mélange, les remises. */
export async function marginTrend(shop, a = {}, lang = 'fr') {
  const n = Math.min(12, a.months || 6), m0 = shop.today.slice(0, 7), first = await shop.firstDay(), months = []; if (!first) throw new Ask('no-sales-yet'); for (let i = n; i >= (+shop.today.slice(8) > 9 ? 0 : 1); i--) { const m = addMonth(m0, -i); if (m >= first.slice(0, 7)) months.push(m); } if (!months.length) months.push(m0);
  const vat = await vatOf(shop), all = await shop.lines({ from: months[0] + '-01', to: shop.today, time: true }), rows = months.map((m) => { const L = all.filter((l) => l.day.slice(0, 7) === m), ht = L.reduce((t, l) => t + vat.ht(l.costed, l.cat, l.day), 0), c = L.reduce((t, l) => t + (l.cost || 0), 0); return { month: m, name: monthName(m, lang), sales_without_vat: mad(ht), margin: mad(ht - c), margin_pct: ht ? r1((ht - c) / ht * 100) : null }; });
  const A = rows[0], B = rows[rows.length - 1], gA = group(all.filter((l) => l.day.slice(0, 7) === A.month)), gB = group(all.filter((l) => l.day.slice(0, 7) === B.month)), costMoves = gB.map((x) => { const y = gA.find((z) => z.k === x.k); if (!y || !y.q || !x.q || !x.cost || !y.cost) return null; const c1 = x.cost / x.q / 100, c0 = y.cost / y.q / 100; return { item: x.k, cost_before: r2(c0), cost_now: r2(c1), effect_this_month: Math.round((c1 - c0) * x.q) }; }).filter((x) => x && x.cost_now - x.cost_before > 0.05).sort((/** @type {any} */ x, /** @type {any} */ y) => y.effect_this_month - x.effect_this_month).slice(0, 5);
  const facts = { months: rows, change_points: r1((B.margin_pct || 0) - (A.margin_pct || 0)), items_that_cost_more: costMoves }; try { const /** @type {any} */ s = await supplierPrices(shop, {}); facts.supplier_increases = s.facts.went_up.slice(0, 3); } catch (_) { /* pas d'achats saisis */ }
  return { facts, card: { type: 'trend', unit: '%', series: rows.map((x) => ({ l: x.month, v: x.margin_pct })), rows: costMoves } };
}

export { GOODS, fold };
