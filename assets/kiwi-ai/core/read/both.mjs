/* Kiwi AI · deux lectures d'une même phrase, une seule réponse.
 *
 * Les règles (intent.mjs) lisent tout de suite et connaissent les réglages d'usage. L'IA (functions/api/agent/_reader.js) lit une
 * seconde plus tard, comprend mieux une tournure nouvelle et garde les détails. Aucune des deux ne calcule : la recherche compte, et
 * la phrase s'écrit avec ses vrais chiffres. Ici, quatre gestes :
 *
 *   honest(R, U, W, prev)  ce que l'IA a ajouté sans que la phrase le dise, retiré (« aujourd'hui », « que l'an dernier »)
 *   complete(R, today)     ce que l'IA n'a pas dit, comme les règles l'auraient réglé (« à quelle heure » : les trente derniers jours)
 *   mend(V, …)             ce que la phrase dit et que l'IA a laissé tomber : une date, un nom, un mot précis (mend.mjs)
 *   settle(U, R, W, prev)  → U avec la lecture retenue, et `by` : 'rules', 'ai', ou 'both' quand les deux disent la même chose */
import { match } from '../match.mjs';
import { HOWMUCH, supplying } from './decide.mjs';
import { mend, NOWISH, WEEK } from './mend.mjs';
import { norm } from './norm.mjs';
import { tokens } from './names.mjs';
import { accept } from './verdict.mjs';
import { FILLER, WORDS, whole } from './words.mjs';

export { WEEK };
const ONEDAY = /^(?:today|yesterday|tomorrow|last_\w+day|\d{4}-\d{2}-\d{2})$/, LONG = /year|months|quarter|^all$|^\d{4}$|q\d$/;
const PER = { day: 'last_30_days', week: 'last_8_weeks', month: 'last_6_months' };
/* Une réponse qui parle d'un mois entier ne se fait pas sur un mois commencé. */
const WHOLE = new Set(['break_even', 'target', 'afford', 'loan', 'expand', 'runway', 'worth', 'fixed', 'draw']);
const numbers = (l) => [...new Set((Array.isArray(l) ? l : l ? [l] : []).map((d) => WEEK.indexOf(String(d).toLowerCase())).filter((d) => d >= 0))];

/* « mes fournisseurs », « les produits » : le genre de chose, pas un nom. */
const KIND = { supplier: 'supplier', seller: 'team', person: 'team', name: 'client', item: 'item', category: 'item' }, LISTS = { supplier: ['suppliers'], seller: ['team'], person: ['team'], name: ['clients', 'debtors', 'suppliers'], item: ['items', 'cats', 'ingredients'], category: ['cats', 'items'] };
const NAMES = { sales: ['item', 'category', 'seller'], expenses: ['supplier'], owed: ['supplier'], supplier_prices: ['supplier', 'item'], stock: ['item'], customers: ['name'], team: ['person'], cheques: ['name'] };
/* Un mot que les règles n'ont pas reconnu et qui pourrait bien dire un moment (« aujourdui ») : l'IA l'a peut-être lu. */
const TIMEISH = /^(?:auj|ojd|tod|lyo|lyu|youm|lly|now|main|daba|mat|soi|mor|eve|sba|moi|mon|ch|xh|ليو|اليو|يوم|دابا|الان|شهر|الشه)/;
export function honest(R, U, W, prev) {
  const { name, args } = R.calls[0], a = { ...args }, S = U.saw, was = prev && prev.calls && prev.calls[prev.calls.length - 1], kept = (k) => !!was && was.args && was.args[k] === a[k]; let focus = R.focus;
  if (S) {
    if (/^(?:today|this_month)$/.test(a.period || '') && !S.periods.length && !kept('period') && !(NOWISH.test(S.said || '') && (a.hours || !a.item && !a.category)) && !(U.odd || []).some((w) => TIMEISH.test(w))) delete a.period;
    if (a.compare === 'last_year' && !S.year && !kept('compare')) a.compare = 'previous';
    if (name === 'profit' && focus === 'margin' && !S.margin) focus = null;
  }
  for (const k of NAMES[name] || []) if (typeof a[k] === 'string' && !kept(k) && tokens(norm(a[k])).every((w) => FILLER.has(w) || whole(WORDS[KIND[k]], w)) && !match(a[k], LISTS[k].flatMap((l) => W[l] || []), { strict: true }).length) delete a[k];
  return { ...R, focus, calls: [{ name, args: a }] };
}
export function complete(R, today) {
  const { name, args } = R.calls[0], a = { ...args }; let focus = R.focus || null, about = R.about; const or = (d) => { for (const [k, v] of Object.entries(d)) if (a[k] == null && v != null) a[k] = v; };
  if (name === 'sales') {
    const days = numbers(R.days), named = a.item || a.category || a.size || a.channel || a.seller;
    if (days.length === 2) { focus = 'two_days'; about = days; } else if (days.length === 1) { if (focus === 'open_day') about = days[0]; else if (!a.period) { a.period = `last_8_${WEEK[days[0]]}s`; if (!a.by && !a.per && !a.order && !focus) a.per = 'day'; } else if (!ONEDAY.test(a.period)) { focus = 'weekday'; about = days[0]; } }
    if (focus === 'two_days' && days.length < 2) focus = 'weekday';
    if (focus === 'hour' || focus === 'calm') or({ by: 'hour', period: 'last_30_days' });
    if (focus === 'weekday' || focus === 'two_days') { a.by = 'weekday'; if (!a.period || ONEDAY.test(a.period)) a.period = 'last_3_months'; }
    if (focus === 'open_day') { a.by = 'weekday'; a.period = 'last_90_days'; }
    if (focus === 'season') { a.by = 'month'; if (!LONG.test(a.period || '')) a.period = 'last_12_months'; }
    if (/^(?:cash|card|transfer|cheque)$/.test(focus || '')) or({ by: 'method' });
    if (focus === 'ramadan') { a.period = 'ramadan'; a.compare = 'before_ramadan'; }
    if (focus === 'units' && !named) { or({ by: 'item', order: 'quantity' }); focus = null; }
    if (focus === 'compare' || a.compare) { or({ period: 'this_month', compare: 'previous' }); if (!a.by) focus = 'compare'; }
    if (a.per) { or({ period: PER[a.per] }); if (!focus || focus === 'units') focus = 'per'; }
    if (a.order && !a.by) a.by = 'item';
    if ((a.by === 'day' || a.by === 'month') && /^(?:best|worst)$/.test(a.order || '')) { focus = a.order; delete a.order; or({ period: a.by === 'day' ? 'all' : 'last_12_months' }); }
    or({ period: { hour: 'last_30_days', weekday: 'last_3_months', week: 'last_8_weeks', month: 'last_12_months' }[a.by] || (focus === 'tickets' && !named ? 'today' : 'this_month') });
  } else if (name === 'profit') { if (!a.period || (WHOLE.has(focus) && /^(?:this_month|today|this_week)$/.test(a.period))) a.period = 'last_month'; }
  else if (name === 'expenses') or({ period: a.supplier ? 'this_year' : focus === 'per_month' || focus === 'per_day' || a.about ? 'last_6_months' : 'this_month' });
  else if (name === 'supplier_prices') { if (focus === 'bought') or({ period: 'this_month' }); }
  else if (name === 'customers') {
    if (focus === 'buys') { a.what = 'buys'; focus = null; } else if (focus === 'loyal') { if (a.name) focus = 'visit'; else a.what = 'count'; } else if (focus === 'advice') a.what = a.what || 'lost';
    if (!a.name && /^(?:points|phone|visit)$/.test(focus || '')) focus = null;
  } else if (name === 'team') { if (focus === 'cut' || focus === 'payroll') { if (!a.period || ONEDAY.test(a.period)) a.period = 'last_month'; } else or({ period: a.what === 'late' ? 'this_month' : undefined }); }
  else if (name === 'cancellations') or({ period: 'this_month' });
  else if (name === 'cash_ahead') { if (focus === 'bills') or({ until: 'this_month' }); }
  else if (name === 'taxes') { if (focus === 'recover') a.what = 'vat'; or({ what: 'dates' }); if (focus === 'forgot') or({ paid_on: today }); }
  else if (name === 'shop_info') { if (/^(?:first|late|pause)$/.test(focus || '')) a.what = 'on_shift'; }
  else if (name === 'stock') { if (focus === 'order') { if (!a.item) a.what = 'order'; } else if (a.until && !a.what && !a.item) a.what = 'order'; }
  else if (name === 'goal') { if (focus === 'progress') { or({ month: today.slice(0, 7) }); focus = null; } }
  else if (name === 'item') { if (!a.item && (a.category || a.ingredient || a.percent != null || a.add != null)) a.item = 'all'; if (focus === 'advice' && a.price == null && a.percent == null && a.add == null) a.advice = true; }
  return { calls: [{ name, args: Object.fromEntries(Object.entries(a).filter(([, v]) => v != null)) }], focus, ...(about != null ? { about } : {}) };
}

/* Deux recherches parlent-elles de la même chose ? L'outil, et ce qui le tourne vers un sujet. */
const HEAD = ['what', 'by', 'kind', 'topic', 'cost', 'hire'];
const same = (a, b) => a.name === b.name && HEAD.every((k) => (a.args[k] ?? null) === (b.args[k] ?? null));
const equal = (a, b) => a.name === b.name && JSON.stringify(Object.entries(a.args).filter(([, v]) => v != null).sort()) === JSON.stringify(Object.entries(b.args).filter(([, v]) => v != null).sort());
/* Ce que les règles ont entendu et que l'IA n'a pas de case pour dire. */
const SAID = { goal: ['month'], owed: ['can_pay'] };
/* Une vraisemblance sous ce seuil (read/second.mjs) : les règles ne tiennent pas face à « il faut réfléchir ». */
export const HOLD = 0.4;
export const holds = (U) => !!U.sure && (U.like == null || U.like >= HOLD);

const WITHOUT = /(?:^| )(?:sans|hors|without|excluding|except|bla|بلا|بدون|من غير)(?: |$)/, VERSUS = /mieux|plus (?:que|fort)|moins (?:que|bien)|compare|contre| ou |than|better|versus| or |7sen|kter|wla|احسن|اكثر|ولا/, EARNS = /gagn|benef|rapport|marge|profit|earn|rbe7|reb7|ربح|نربح/;
export function settle(U, R0, W, prev = null) {
  const today = W.today, vague = R0 && R0.calls && R0.calls[0] && R0.calls[0].name === 'how_to' && !R0.calls[0].args.topic, R = vague ? { think: true } : R0 && !R0.decided && R0.calls && R0.calls.length ? honest(R0, U, W, prev) : R0;
  if (!R || U.sure && U.exact) return { ...U, by: 'rules' };
  /* une décision : la même réponse que celle des règles ; quand elles l'ont vue aussi, leurs détails sont les plus sûrs */
  if (R.decided) {
    if (U.sure && (U.reply || U.strong && !U.decided)) return { ...U, by: 'rules' };
    if ((U.decided || U.guessed) && (U.focus || null) === (R.focus || null) && U.calls.length === R.calls.length && U.calls[0].name === R.calls[0].name) return { ...U, sure: true, conf: 0.93, by: 'both' };
    /* « un tiers des ventes en salaires, c'est normal ? » : les règles ont vu quel poste, l'IA seulement l'inquiétude */
    if (U.guessed && /^(?:losing|save)$/.test(R.focus || '')) return { ...U, sure: true, conf: 0.9, by: 'both' };
    /* « je commande la moitié tous les deux jours ? » : une quantité, pas un fournisseur */
    const D = R.focus === 'change_supplier' && !supplying((U.saw || {}).said || '') ? null : accept(R, U, W); if (!D) return { ...U, sure: false, deep: true, by: 'ai' };
    if (D.focus === 'marketing' && D.about.kind === 'raise' && D.about.amount == null && HOWMUCH.test((U.saw || {}).said || '')) D.about.much = true;
    return { text: U.text, lang: U.lang, saw: U.saw, ...D, sure: true, conf: 0.9, by: 'ai' };
  }
  /* « et sans le matériel ? » : aucune recherche ne sait enlever ; le grand modèle, si */
  if (R.calls && R.calls.length && !U.sure && WITHOUT.test((U.saw || {}).said || '')) return { ...U, sure: false, deep: true, by: 'ai' };
  if (R.unclear) return holds(U) ? { ...U, by: 'rules' } : { ...U, sure: false, unclear: true, by: 'ai' };
  if (R.general || R.think || R.other || !R.calls || !R.calls.length) return holds(U) ? { ...U, by: 'rules' } : { ...U, sure: false, deep: true, by: 'ai' };
  /* « et sans le matériel ? », « plus de 1 000 » : les règles ont mis de côté ce que l'IA vient de chercher, l'exact contraire */
  if (holds(U) && (U.calls || []).some((c) => c.args && (c.args.except != null || c.args.over != null || c.args.under != null))) return { ...U, by: 'rules' };
  /* le 31 novembre n'existe pas : c'est la réponse, quoi qu'on ait lu d'autre */
  if (U.sure && (U.reply || U.focus === 'no_such_day')) return { ...U, by: 'rules' };
  const V = mend(complete(R, today), { R, U, W, prev, today }), k = V.calls[0], mine = (U.calls || []).find((c) => c.name === k.name);
  /* aucune recherche ne répond à ce qui est demandé (mend.mjs) : le grand modèle */
  if (V.sure === false) return { ...U, sure: false, deep: true, by: 'ai' };
  /* « le midi marche mieux que le soir ? » : deux moments de la journée, l'IA n'en dit qu'un */
  if (U.sure && U.focus === 'day_parts' && VERSUS.test((U.saw || {}).said || '')) return { ...U, by: 'rules' };
  /* « combien je gagne par jour ? » : ce qui reste, pas le ticket moyen */
  if (U.sure && U.calls[0] && U.calls[0].name === 'profit' && R.calls[0].name === 'sales' && EARNS.test((U.saw || {}).said || '')) return { ...U, by: 'rules' };
  /* « combien j'ai vendu et qui a le plus vendu ? » : les règles ont trouvé les deux moitiés, l'IA une seule */
  if (U.sure && U.calls.length > 1 && mine) return { ...U, by: 'rules' };
  /* « envoie un rappel à Soufiane » : un message pour lui, pas un pense-bête pour soi */
  if (U.sure && k.name === 'change' && k.args.kind === 'reminder' && U.calls[0].name === 'message' && U.calls[0].args.to) return { ...U, by: 'rules' };
  /* « combien de cafés par jour ? » : une moyenne, pas la liste des jours */
  if (U.sure && mine && mine.args.per && k.args.by === mine.args.per) { delete k.args.by; k.args.per = mine.args.per; if (!V.focus || V.focus === 'units') V.focus = 'per'; if (!R.calls[0].args.period) k.args.period = mine.args.period; }
  if (U.sure && mine && same(mine, k)) {
    /* même sujet : la période d'usage des règles est la bonne quand la phrase n'en dit pas, et leur angle quand l'IA n'en donne pas */
    if (!R.calls[0].args.period && mine.args.period && k.args.period && !numbers(R.days).length) k.args.period = mine.args.period;
    for (const x of SAID[k.name] || []) if (k.args[x] == null && mine.args[x] != null) k.args[x] = mine.args[x];
    if (!V.focus && U.focus) { V.focus = U.focus; if (V.about == null && U.about != null) V.about = U.about; }
    if (equal(mine, k) && (V.focus || null) === (U.focus || null)) return { ...U, by: 'both' };
  }
  const { about, amount, focuses, doubt, maybe, deep, missed, odd, ...rest } = U; void about; void amount; void focuses; void doubt; void maybe; void deep; void missed; void odd;
  return { ...rest, reply: undefined, compose: undefined, calls: V.calls, focus: V.focus, ...(V.about != null ? { about: V.about } : {}), sure: true, conf: 0.9, by: 'ai' };
}

/* L'IA seule a décidé : sa réponse passe devant elle avant de s'afficher (functions/api/agent/_reader.js › checking). Pas quand les règles
 * parlaient du même sujet, ni pour ce que le patron valide lui-même. */
const APPROVED = new Set(['change', 'message', 'file', 'how_to', 'memory']);
export const doubtful = (U, V) => V.by === 'ai' && !V.decided && !!V.sure && !V.reply && V.calls.length === 1 && !APPROVED.has(V.calls[0].name) && !(U.sure && U.calls.length === 1 && same(U.calls[0], V.calls[0]));
/* Son avis : la réponse reste, une autre lecture la remplace, ou le grand modèle réfléchit. « Non », suivi de la même recherche : elle n'a pas mieux, lui peut-être. */
export function recheck(U, V, C, W, prev = null) {
  if (!C || C.ok) return V; const deep = { ...U, sure: false, deep: true, by: 'ai' }; if (!C.calls || !C.calls.length) return deep;
  const N = settle({ ...U, sure: false }, C, W, prev); return !N.sure || N.calls.length !== 1 || (equal(N.calls[0], V.calls[0]) && (N.focus || null) === (V.focus || null)) ? deep : N;
}
