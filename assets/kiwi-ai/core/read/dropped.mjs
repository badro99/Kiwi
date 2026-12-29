/* Kiwi AI · un détail dit et compris, que la réponse laisserait tomber sans le dire.
 *
 *   « total payé à Agence Al Manar vs Textile Derb Omar »   deux maisons, deux réponses
 *   « robe lina noire, taille 40 ou 42 »                    la couleur part avec chaque taille
 *   « combien de couverts », « le panier par table »        Kiwi compte des tickets, pas des gens
 *   « 3ndna chi maticha », « kg d'œufs »                    un ingrédient : la réserve, pas les ventes
 *   « la dette de Houda ? » → « depuis octobre, ça fait long »   on parle encore de Houda
 *
 * Tourne après gaps.mjs. Ce que Kiwi sait compter, il le compte ; le reste part à l'IA, avec la piste. */
import { hue } from './gaps.mjs';
import { FILLER } from './words.mjs';
import { lev, motif as M, norm } from './norm.mjs';
import { tokens } from './names.mjs';
import { folk, nameBits } from '../match.mjs';

const unsure = (best) => ({ ...best, conf: Math.min(best.conf, 0.5), strong: undefined, exact: undefined });
const HEADS = M('couverts?|covers|(?:par|per|by|each|chaque|b kol|f kol) (?:tables?|tete|head|guest|convives?|personnes? a table)|tables? (?:servies?|served|turned|turnover)|(?:combien de|how many|ch7al mn|ch7al men) (?:tables?|twabl|tbali|tabla)|convives?|guests?', '(?:لكل|كل|ل) (?:طاوله|مايده|طبله|شخص)|(?:(?:عدد|كم|شحال من) )?(?:ال)?(?:طاولات|موايد|طبالي|طابلات)|(?:شحال من|كم|لكل) (?:طابله|طبله|طاوله|مايده)');
const HAVE = M('kilos?|kg|grammes?|litres?|(?:3nd|3and)(?:na|i|ek|kom) (?:chi|xi|bqa)?|do we have|have we got|on a (?:encore|assez)|il y a|ya t il|assez|enough|b9a|ba9i|kayn\\w*', 'كيلو|(?:عندنا|عندي) (?:شي)?|واش كاين\\S*|كاين\\S*|باقي\\S*|يكفي\\S*');
const FELL = M('baisse|diminue|descendu|dropped|went down|fell|consomme\\w*|utilise\\w*|used|habt\\w*|hbat|ta7|n9es|n9as', 'طاح\\S*|هبط\\S*|نقص\\S*|نزل\\S*|استهلك\\S*|استعمل\\S*');
const ATLOSS = M('(?:ventes?|vendu\\w*|sales?|sold) (?:a perte|at a loss|below cost)|a perte|below cost|under cost|bl?khsara', 'بالخساره|تحت الكلفه|اقل من (?:ال)?(?:كلفه|تكلفه)'), UNDER = M('sous|moins de|inferieur\\w*|en dessous|under|below|less than|9ell men|t7t', 'تحت|اقل من|قل من');
const SETTLED = M('(?:est (?:elle|il) |deja |bien |ete )?(?:payee?s?|reglee?s?|soldee?s?)|(?:is|was|been|already) paid|mkhll?[ae]?s\\w*|tkhll?[ae]?s\\w*', 'مخلص\\S*|تخلص\\S*|مدفوع\\S*|مسدد\\S*'), HOWM = ['howmuch', 'sale', 'best', 'units', 'expense'];
/* « كيسالني أطلس » : c'est lui qui attend de l'argent. « Tenir jusqu'à la fin du mois » : l'argent devant nous, pas un objectif. */
const HEWAITS = M('k[ae]?y?t?sa?lni|kaysalna|kaytsalni', 'كيسالني|كيسالنا|كتسالني'), TOEND = M('(?:tenir|tiens|tient|tiendra\\w*|survivre|boucler) (?:le coup )?(?:jusqu (?:a|au) )?(?:la )?fin (?:du|de) mois|(?:make it|last|survive|hold) (?:to|till|until|through) (?:the )?(?:end|month)|(?:nw[es]?s?sel\\w*|nkemm?el\\w*) (?:l |7tta l )?(?:l ?)?akh[ei]r ch?h?her', '(?:نوصل\\S*|نكمل\\S*|نصل|اصل) (?:حتي )?(?:الي |ل)?(?:ل?اخر|نهايه) (?:ال)?شهر');
/* Les noms d'une même liste que la phrase écrit en entier, ou par deux mots de suite. */
const written = (L, s) => (L || []).filter((n) => { const w = norm(n).split(' ').filter((x) => x.length > 1); return w.length > 1 && [w.join(' '), w.slice(0, 2).join(' '), w.slice(-2).join(' ')].some((x) => x.length > 6 && ` ${s} `.includes(` ${x} `)); });
/* « 280 dh ice and gas cash » : ce qui suit le montant, sans le moyen de paiement, avec ses « et ». */
const HOWPAID = /[\s,.]*(?:(?:pay[ée]e?s?|paid|khle?sst?\w*|r[ée]gl[ée]e?s?)\s+)?(?:(?:en|in|by|par|b|with|avec)\s+)?(?:cash|esp[eè]ces|liquide|carte?|card|kach|kash|كاش|نقدا|بالكارط)[\s.!]*$/iu;
const afterSum = (raw, dflt = '') => { const m = /\d+(?:[.,]\d+)?\s*(?:dhs?|mad|drh|درهم|دراهم)?\s+(.+)$/iu.exec(String(raw)), t = m ? m[1].replace(HOWPAID, '').replace(/^(?:de|d|of|for|pour|dyal|ديال|د)\s+|^d['’]/iu, '').trim() : ''; return t.length > 1 && t.length < 60 && !/\d/.test(t) && !/^(?:to|on|a|à|au|aux|sur|l|3la|على|ل|pour|per|par|each|chaque)\s/iu.test(t) ? t : dflt; };
/* Plusieurs clients portent ce prénom. Prénom et nom dits : celui-là. Un seul des homonymes doit de l'argent et on parle de dettes : celui-là. Sinon ce qu'ils ont en commun, et la recherche demande lequel. */
const near = (t, b) => folk(t, [b]).length > 0 || b.length > 3 && t.length > 3 && t[0] === b[0] && lev(t, b) <= 1;
function whichOne(c, name, debt) {
  const H = c.client(); if (!H || H.names.length < 2 || !H.names.includes(name)) return name;
  const T = tokens(c.s0).filter((w) => w.length > 2 && !FILLER.has(w)), full = H.names.filter((n) => { const B = nameBits(n); return B.length > 1 && B.every((b) => T.some((t) => near(t, b))); }); if (full.length === 1) return full[0]; if (full.length) return name;
  const owe = debt ? H.names.filter((n) => (c.W.debtors || []).includes(n)) : []; if (owe.length === 1) return owe[0];
  const common = nameBits(name).filter((w) => w.length > 2 && H.names.every((n) => nameBits(n).includes(w))); return String(name).split(/\s+/).filter((x) => common.includes(norm(x).trim())).join(' ') || name;
}
export function dropped(best, c, prev) {
  if (!best || best.reply || best.compose || best.decided || !(best.calls || []).length) return best;
  const { has, say } = c, k = best.calls[0], a = k.args || {}, one = best.calls.length === 1, L = prev && (prev.calls || []).slice(-1)[0], W = c.W, all = (f) => best.calls.every(f);
  const twice = (key, names) => ({ ...best, calls: names.slice(0, 3).map((n) => ({ name: k.name, args: { ...a, [key]: n } })), focuses: names.slice(0, 3).map(() => best.focus || null), focus: null, both: true, whole: true });
  if (one && k.name === 'expenses' && a.supplier && !a.about) {
    const S = written(W.suppliers, c.s0); if (S.length > 1 && S.includes(a.supplier)) return twice('supplier', S);
    /* « maroc connect, facture de décembre payée ? » : ce qu'on lui doit encore, pas ce qu'on y a dépensé */
    if (S.length < 2 && has('bill') && say(SETTLED) && !has(...HOWM) && !best.focus) return { ...best, calls: [{ name: 'owed', args: { supplier: a.supplier } }], focus: null, conf: 0.88 };
  }
  if (one && k.name === 'customers' && a.name) { const N = written([...new Set([...(W.debtors || []), ...(W.clients || [])])], c.s0); if (N.length > 1 && N.includes(a.name)) return twice('name', N); }
  /* « btissam me doit combien ? » quand elles sont quatre : Kiwi prenait la première et répondait pour elle. Le prénom seul part, la recherche demande laquelle. */
  { const slot = k.name === 'customers' ? 'name' : k.name === 'message' ? 'to' : '', to = slot && one && a[slot] && whichOne(c, a[slot], a.what === 'debts' || a.kind === 'debt'); if (to && to !== a[slot]) return { ...best, calls: [{ name: k.name, args: { ...a, [slot]: to } }] }; }
  if (one && k.name === 'customers' && a.what === 'best' && has('points')) return unsure(best);
  /* « note 120 plombier », dit « ajoute 120 plombier » : une dépense, pas 120 dirhams de plus sur un article qui n'existe pas */
  /* « add 280 dh gas cash » : aucun article, un moyen de paiement ou du carburant : une dépense */
  if (one && k.name === 'change' && a.kind === 'price' && a.add > 0 && !(a.items || []).length && !a.category && !has('price') && has('cash', 'card', 'fuel') && afterSum(c.raw)) return { ...best, sure: true, conf: Math.max(best.conf || 0, 0.9), missed: undefined, calls: [{ name: 'change', args: { kind: 'expense', amount: a.add, ...(c.P && /^(?:today|yesterday|\d{4}-\d\d-\d\d)$/.test(c.P) ? { date: c.P } : {}), ...(has('cash') ? { method: 'cash' } : has('card') ? { method: 'card' } : {}), text: afterSum(c.raw) } }], focus: null };
  if (one && k.name === 'change' && a.kind === 'price' && a.add > 0 && (a.items || []).length === 1 && !has('price') && !c.cat() && !(W.items || []).includes(a.items[0]) && !c.item() && !c.person() && !c.client() && !/^(?:primes?|avances?|bonus|remises?|points?|tasbi9|سلف|تسبيق|بريم)/i.test(a.items[0])) return { ...best, calls: [{ name: 'change', args: { kind: 'expense', amount: a.add, ...(c.P && /^(?:today|yesterday|\d{4}-\d\d-\d\d)$/.test(c.P) ? { date: c.P } : {}), ...(has('cash') ? { method: 'cash' } : has('card') ? { method: 'card' } : {}), text: afterSum(c.raw, a.items[0]) } }], focus: null };
  /* « la marge du tajine ? » → « pourquoi elle a baissé » : la marge, pas les ventes d'hier */
  if (one && k.name === 'why_changed' && L && !/^(?:sales|profit|why_changed|forecast|goal)$/.test(L.name) && !has('sale')) return unsure(best);
  /* « il me reste quoi à payer chez Derb Omar ? » → « et combien on leur a payé en 2026 » : à eux, pas à l'équipe */
  if (one && k.name === 'team' && best.focus === 'payroll' && L && /^(?:owed|expenses)$/.test(L.name) && L.args && L.args.supplier && !has('team') && !c.person()) return { ...best, calls: [{ name: 'expenses', args: { supplier: L.args.supplier, period: a.period } }], focus: null, conf: 0.88 };
  if (one && k.name === 'customers' && a.what === 'debts' && say(HEWAITS)) { const S = c.supplier(), r = { ...best, calls: [{ name: 'owed', args: S ? { supplier: S.names[0] } : {} }], focus: null, conf: 0.88 }; return a.name || !S && tokens(c.rest).some((w) => !FILLER.has(w) && !HEWAITS.test(` ${w} `)) ? unsure(r) : r; }
  if (one && /^(?:goal|profit|sales|forecast)$/.test(k.name) && TOEND.test(c.s0) && !c.dh.length && !c.any.length && !has('goal', 'sale', 'profit')) return { ...best, calls: [{ name: 'cash_ahead', args: { until: 'rest_of_month' } }], focus: null, conf: 0.88 };
  if (best.calls.some((x) => /^(?:sales|team|expenses|forecast)$/.test(x.name)) && best.focus !== 'per_ticket' && say(HEADS)) return unsure(best);
  /* la couleur, quand la taille a déjà partagé la question en deux */
  if (!one && (W.sizes || []).length && all((x) => x.name === 'stock' && x.args.item && !x.args.color)) { const h = hue(c, a); if (h) return { ...best, calls: best.calls.map((x) => ({ ...x, args: { ...x.args, color: h } })) }; }
  /* « œufs » n'est pas le tajine « bœuf » : un ingrédient écrit en entier passe avant un plat qui lui ressemble */
  if (all((x) => x.name === 'sales' && x.args.item) && (W.ingredients || []).length) {
    const own = new Set((W.items || []).map(norm)), pantry = best.calls.filter((x) => !own.has(norm(x.args.item)) && W.ingredients.some((g) => tokens(norm(g)).some((w) => w.length > 3 && tokens(norm(x.args.item)).some((v) => v.replace(/s$/, '') === w.replace(/s$/, '')))));
    if (pantry.length && (say(HAVE) || pantry.length < best.calls.length) || best.calls.length > 1 && best.calls.some((x) => !own.has(norm(x.args.item)) && /[\u0621-\u064a]/.test(x.args.item))) return unsure(best);
  }
  if (all((x) => x.name === 'stock' && x.args.item) && say(FELL) && c.P && !has('left', 'missing')) return unsure(best);
  if (/^(?:profit|sales|item)$/.test(k.name) && (say(ATLOSS) || c.pc.length && say(UNDER) && has('margin'))) return unsure(best);
  /* une suite sans sujet à elle, après une réponse qui ne parlait pas de ventes */
  if (one && k.name === 'sales' && !a.by && !a.item && !a.category && !best.focus && L && !/^(?:sales|profit|forecast|why_changed|goal|cancellations|item|margin_trend|cash_ahead)$/.test(L.name) && !has('sale', 'did', 'howmuch', 'ticket', 'units', 'best', 'worst', 'profit', 'delivery', 'takeaway', 'compare')) return unsure(best);
  /* « mets ça dans un excel » : le fichier de ce qu'on regardait, quand il existe */
  if (one && k.name === 'file' && k.args.kind === 'sales' && L && !/^(?:sales|profit|forecast|why_changed)$/.test(L.name) && !has('sale') && tokens(c.rest).filter((w) => !FILLER.has(w)).length < 5) return unsure(best);
  return best;
}
