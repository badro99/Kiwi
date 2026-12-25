/* Kiwi AI · qui est cette boutique pour les impôts : son statut, ses réponses à l'entretien, ce que la caisse
 * en dit, et ce qui est déjà déposé. La base commune de tax.mjs (le mois, le trimestre) et tax-year.mjs (l'année). */
import { add } from './period.mjs';
import { Ask, net } from './sales.mjs';
import * as MA from './tax-ma.mjs';

export const REGIMES = ['ae', 'cpu', 'rns', 'rnr', 'is', 'none'], ACTS = MA.rule('cpu.activites', '2026-12-31').value;
const SERVICE_TYPES = /restaurant|cafe|café|snack|pizz|patiss|boulang|traiteur|glac|coiff|beaut|salon|spa|gym|sport|hotel|riad|pressing|lavage|garage|service/i;
const ACTIVITY = [[/caf|restaurant|pizz|traiteur/i, 'restaurant'], [/snack|fast|burger|taco/i, 'restaurationRapide'], [/epic|alim|superette|market/i, 'alimentation'], [/boulang|patiss/i, 'boulangerie'], [/coiff|beaut|salon|spa/i, 'coiffure'], [/pressing|lavage/i, 'nettoyage']];

/* Les réponses à l'entretien, complétées par ce que Kiwi sait déjà. `asked` : ce qui manque encore. */
export async function profileOf(shop) {
  const t = (await shop.memo()).tax || {}, vat = await shop.vat(), T = await shop.team(), type = `${shop.type} ${t.activity || ''}`;
  const company = t.company === true, regime = t.regime === 'reel' ? (company ? 'is' : 'rnr') : REGIMES.includes(t.regime) ? t.regime : null;
  /* L'activité choisie à l'entretien décide du reste ; sinon, le métier de la boutique la donne. */
  const picked = Object.prototype.hasOwnProperty.call(ACTS, t.activity || '') ? t.activity : null, family = /serv/.test(t.family || '') ? 'service' : t.family === 'commerce' ? 'commerce' : picked ? ACTS[picked].cap : SERVICE_TYPES.test(type) ? 'service' : 'commerce', activity = picked || (ACTIVITY.find((/** @type {any} */ [re]) => re.test(type)) || [0, family === 'service' ? 'autreService' : 'autreCommerce'])[1];
  const takesVat = t.vat === false || regime === 'ae' || regime === 'cpu' || regime === 'none' ? false : t.vat === true || (vat.rate || 0) > 0 || regime === 'rnr' || regime === 'is' || regime === 'rns';
  return { regime, company, family, activity, takesVat, vat: takesVat ? (t.tvaMonthly === false ? 'quarter' : t.tvaMonthly === true ? 'month' : null) : 'none', aeMonthly: t.aeMonthly === true, cpuQuarterly: t.cpuQuarterly === true, staff: T.members.some((m) => m.pay > 0 || m.hourly > 0) && t.staffDeclared !== false, salaryKind: t.salaryKind || 'net', dependents: Math.max(0, Math.min(10, Number(t.dependents) || 0)), familySaid: t.dependents != null, startedOn: /^\d{4}-\d{2}/.test(t.startedOn || '') ? t.startedOn : null, older: t.older === true, creditIn: Number(t.vatCredit) || 0, creditFrom: /^\d{4}-\d{2}$/.test(t.vatCreditFrom || '') ? t.vatCreditFrom : null, filed: (await shop.memo()).filed || {}, done: !!regime, asked: [...(regime ? [] : ['regime']), ...(['rns', 'rnr', 'is'].includes(regime) && t.vat == null ? ['vat'] : []), ...(takesVat && t.vat === true && !t.vatRate && vat.rate == null && !vat.periods.length ? ['vatRate'] : []), ...(takesVat && t.tvaMonthly == null ? ['tvaMonthly'] : []), ...(t.startedOn || t.older || !['rns', 'rnr', 'is'].includes(regime) ? [] : ['startedOn'])] };
}
export const need = (P) => { if (!P.done) throw new Ask('tax-profile-missing', { open_interview: true, first_question: 'which status: auto-entrepreneur, flat regime (CPU), simplified or real regime, or a company?' }); return P; };
/* « Il y a plus de trois ans » suffit : c'est la seule limite qui compte. */
export const monthsOpen = (P, day) => (P.older ? 999 : P.startedOn ? (+day.slice(0, 4) - +P.startedOn.slice(0, 4)) * 12 + (+day.slice(5, 7) - +P.startedOn.slice(5, 7)) : null);

/* Ce qui est entré en caisse, et la part payée autrement qu'en espèces. */
export async function turnover(shop, from, to) { const T = (await shop.tickets({ from, to })).reduce((t, r) => ({ pos: t.pos + r.pos, neg: t.neg + r.neg }), { pos: 0, neg: 0 }); return net(T); }
export async function cardShare(shop, from, to) { const m = await shop.methods({ from, to }), all = m.reduce((t, x) => t + x.cents, 0); return all ? m.filter((x) => /card|tap|qr|wallet|online/.test(x.k)).reduce((t, x) => t + x.cents, 0) / all : 0; }
/* « C'est déposé » : ce que le patron a marqué fait, par échéance (`tva:2026-11`). */
export const /** @type {any} */ done = (P, id) => { const f = P.filed[id]; return f && typeof f === 'object' ? { at: Number(f.at) || 0, amount: Number(f.amount) || 0, credit: Number(f.credit) || 0 } : null; };
export const filedFact = (f, shop, day) => (f ? { already_filed: { on: shop.businessDay ? shop.businessDay(f.at) : '', amount: f.amount } } : day && day < shop.today ? { deadline_passed: true } : {});
const openedHere = (P, first) => !!P.startedOn && P.startedOn.slice(0, 7) >= first.slice(0, 7);
/* Un zéro y serait faux : une période d'avant les règles lues (tax-ma.mjs), ou d'avant la première vente d'un commerce qui tournait déjà. */
export const known = (to) => { if (to < MA.FIRST_DAY) throw new Ask('before-rules', { first_year: +MA.FIRST_DAY.slice(0, 4) }); };
export async function countable(shop, P, to) { known(to); const first = await shop.firstDay(); if (first && to < first && !openedHere(P, first)) throw new Ask('before-first-sale', { first_sale: first }); }
/* Le premier jour que Kiwi connaît, quand il en manque avant lui dans la période. */
export const sinceFor = async (shop, P, from) => { const first = await shop.firstDay(); return first && first > add(from, 3) && !openedHere(P, first) ? first : null; };
