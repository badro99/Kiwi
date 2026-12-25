/* Kiwi AI · qui est cette boutique aux yeux du fisc. L'entretien des impôts part d'ici : les réponses déjà
 * données, ce que Kiwi devine de la caisse, ce que la loi dit quand le patron ne sait pas, et ce qui cloche. */
import { addMonth } from './period.mjs';
import { mad } from './sales.mjs';
import { vatOf } from './items.mjs';
import { profileOf, turnover, monthsOpen, toFile, periodAt } from './tax.mjs';
import { notesFor } from './law-notes.mjs';
import * as MA from './tax-ma.mjs';

const KEYS = ['regime', 'company', 'family', 'activity', 'vat', 'vatRate', 'tvaMonthly', 'aeMonthly', 'cpuQuarterly', 'staffDeclared', 'salaryKind', 'dependents', 'startedOn', 'older', 'vatCredit', 'vatCreditFrom', 'unsure'];
const STATUS = { ae: 'auto-entrepreneur', cpu: 'flat regime (CPU)', rns: 'simplified regime, own name', rnr: 'real regime, own name', is: 'company', none: 'not registered yet' };

/* Une année de ventes : l'an dernier s'il est entier dans Kiwi, sinon le rythme des douze derniers mois. `top` : l'année
 * qui a le plus vendu, cette année ou l'an dernier ; en janvier, c'est l'an dernier qui dit si le plafond est passé. */
async function yearly(shop, rate) {
  const y = +shop.today.slice(0, 4), first = await shop.firstDay(), now = first ? await turnover(shop, [`${y}-01-01`, first].sort().pop(), shop.today) : 0, back = [new Date(Date.parse(shop.today) - 364 * 864e5).toISOString().slice(0, 10), first || shop.today].sort().pop(), days = MA.daysBetween(back, shop.today) + 1, roll = first && days > 20 ? (await turnover(shop, back, shop.today)) / days * 365 : null;
  const last = first && first <= `${y - 1}-01-31` ? await turnover(shop, `${y - 1}-01-01`, `${y - 1}-12-31`) : null, ht = (c) => (c == null ? null : c / (1 + rate / 100));
  const before = first && first < `${y}-01-01` ? last ?? (await turnover(shop, `${y - 1}-01-01`, `${y - 1}-12-31`)) : 0; return { now, last, top: Math.max(now, before), topYear: before > now ? y - 1 : y, pace: roll == null ? null : Math.round(roll), ht: ht(last ?? roll), from: last != null ? 'last-year' : roll != null ? 'pace' : null };
}

export async function profile(shop, a = {}, lang = 'fr') {
  const t = (await shop.memo()).tax || {}, P = await profileOf(shop), V = await vatOf(shop), set = await shop.vat(), till = set.rate || 0, T = await shop.team(), S = await yearly(shop, V.rate || 0), svc = P.family === 'service', day = shop.today, val = (id) => MA.rule(id, day).value;
  /* Doit-on facturer la TVA ? Une société de services, toujours ; les autres au-dessus du seuil de leur activité (art. 89 et 91). */
  const monthlyFrom = val('tva.mensuel.des'), line = val(svc ? 'tva.seuil.service' : 'tva.seuil.commerce'), over = S.ht == null ? null : svc ? S.ht > line : S.ht >= line, vat = svc && P.company ? true : over;
  /* À quel rythme ? Chaque mois à partir d'un million, chaque trimestre sinon et la première année (art. 108). */
  const born = P.startedOn && P.startedOn.slice(0, 4) === day.slice(0, 4), monthly = born ? false : S.ht == null ? null : S.ht >= monthlyFrom;
  const cap = { ae: val(svc ? 'ae.service' : 'ae.commerce').cap, cpu: val('cpu.plafond')[svc ? 'service' : 'commerce'], rns: val('rns.plafond')[svc ? 'service' : 'commerce'] }, mine = cap[P.regime] || null, paid = T.members.filter((m) => m.pay > 0);
  const quarterly = t.tvaMonthly === false, per = toFile(shop, {}, quarterly), was = periodAt(addMonth(per.from.slice(0, 7), -1), quarterly);
  /* Ce qui ne colle pas entre les réponses et la caisse : le dire maintenant coûte moins cher qu'un contrôle. */
  const checks = [
    ...(mine && S.top > mine ? [{ id: 'cap', regime: P.regime, year: mad(S.top), of: S.topYear, cap: mad(mine), rule: P.regime === 'ae' ? 'ae_over_ceiling' : 'cpu_rules' }] : []),
    ...(P.done && !P.takesVat && ['rns', 'rnr', 'is'].includes(P.regime) && vat ? [{ id: 'vat', cap: mad(line), company: P.company, rule: 'who_pays_vat' }] : []),
    ...(P.done && !P.takesVat && P.regime !== 'none' && till > 0 ? [{ id: 'till', rate: till }] : []),
    ...(P.done && P.takesVat && t.tvaMonthly === false && monthly ? [{ id: 'rhythm', rule: 'vat_calendar' }] : []),
    ...(P.done && t.staffDeclared === false && paid.length ? [{ id: 'staff', n: paid.length, rule: 'declare_staff' }] : []),
    ...(P.done && t.staffDeclared === true && !paid.length ? [{ id: 'salaries' }] : []),
  ];
  const known = Object.fromEntries(KEYS.filter((k) => t[k] != null).map((k) => [k, t[k]]));
  const facts = { tax_status: P.regime || 'unknown', tax_status_name: P.regime ? STATUS[P.regime] : 'not known yet', ...(P.done ? { charges_vat: P.takesVat, ...(P.takesVat ? { files_vat: P.vat || 'unknown' } : {}), staff_declared: P.staff } : {}), ...(monthsOpen(P, day) != null && P.startedOn ? { opened: P.startedOn.slice(0, 7) } : {}), sales_this_year: mad(S.now), ...(P.asked.length ? { still_to_answer: P.asked } : {}), ...(known.unsure && known.unsure.length ? { answered_not_sure: known.unsure } : {}), ...(checks.length ? { does_not_match: checks.map((c) => ({ about: c.id, ...(c.rule ? { rule: notesFor(c.rule, lang)[0].text } : {}) })) } : {}), how_to_change: 'the owner answers the short tax interview in the Taxes page; only the owner can change it' };
  return { facts, card: {
    type: 'profile', done: P.done, regime: P.regime, answers: known, checks,
    guess: { family: svc ? 'services' : 'commerce', activity: P.activity, till, rate: /restaura/.test(P.activity) ? 10 : 20, askRate: set.rate == null && !set.periods.length, vat, vatWhy: svc && P.company ? 'company' : over == null ? null : over ? 'over' : 'under', line: mad(line), monthly, monthlyFrom: mad(monthlyFrom), monthlyWhy: born ? 'new' : monthly == null ? null : monthly ? 'over' : 'under', over: Object.fromEntries(Object.entries(cap).filter(([, v]) => S.top > v).map(([k, v]) => [k, mad(v)])), caps: Object.fromEntries(Object.entries(cap).map(([k, v]) => [k, mad(v)])) },
    sales: { now: mad(S.now), year: S.ht == null ? null : Math.round(mad(S.ht)), from: S.from }, team: { n: T.members.length, paid: paid.length, one: paid[0] ? { name: paid[0].first || paid[0].name, pay: paid[0].pay } : null },
    /* La déclaration d'avant : celle dont on demande s'il restait un crédit. */
    last: { name: was.name(lang), from: per.from.slice(0, 7) }, year: +day.slice(0, 4), rates: { commerce: val('ae.commerce').rate / 100, services: val('ae.service').rate / 100 }, family: { each: val('ir.famille').each / 100, max: val('ir.famille').max / 100 },
  } };
}
