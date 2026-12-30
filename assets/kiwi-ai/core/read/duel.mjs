/* Kiwi AI · deux noms mis face à face : « marge tajine poulet vs tajine bœuf », « couscous ou tajine, lequel rapporte le plus »,
 * « Salma ou Imane, qui vend le plus ». La même recherche pour chacun, et d'abord le nom qui gagne (say/duel.mjs). */
import { motif as M } from './norm.mjs';
import { goodsWord, tokens } from './names.mjs';
import { FILLER } from './words.mjs';

const CUT = / (?:vs|versus|v s|contre|ou|or|wla|wlla|ola|olla|ou bien|et|and|w|o|compare a|compared to|par rapport a|مقابل|ضد|او|ولا|والا|و) (?=\S)| (?:بال)?مقارنه (?:مع |ب(?=[\u0621-\u064a]{3,}))| و(?=(?:ال)?[\u0621-\u064a]{3,})/, FACE = / (?:vs|versus|contre|ou|or|wla|wlla|ola|compared to|par rapport a|مقابل|ضد|او|ولا|والا) /;
/* « entre les abayas et les robes, laquelle rapporte le plus » */
const BETWEEN2 = / (?:entre|between|bin|ma ?bin|بين|ما بين|مابين) \S+(?: \S+){0,3}? (?:et|and|w|o|و)|(?:^| )(?:بين|ما بين|مابين) \S+(?: \S+){0,2} و/;
const WHICH = M('lequel|laquelle|which|qui|who|chkoun|achmen|ina|mieux|better|best|plus|more|most|kter|ktar|7sen|compar\\w*|difference', 'شكون|اشمن|شمن|اي|ايهما|احسن|افضل|اكثر|كثر|كتر|قارن\\S*|مقارنه|الفرق');
const EARNS = M('rapport\\w*|gagn\\w*|laisse\\w*|rentab\\w*|earn\\w*|profit\\w*|marge?s?|margins?|rb[ae]?7|ka?yrb7\\w*|kay?rbe7\\w*|kay?dkhel\\w*|makes? (?:me |us )?more', 'ربح\\S*|مربح\\S*|هامش|كيربح\\S*|كيدخل\\S*|الفايده');
/* « se vend mieux que le tajine », « better than the couscous », « kter men latay » : la même chose qu'un « vs ». */
const THAN = /((?:^| )(?:mieux|plus|moins|better|more|less|worse|kter|ktar|ktr|7sen|a7san|9ell|كثر|كتر|اكثر|احسن|حسن|افضل|قل|اقل)(?: [^ ]+){0,3}?) (?:que|qu|than|men|mn|من) (?=(?:le |la |les |l |de |d |du |des |the |my |ال)?[^ ]{3,})/;
const THEIRS = M('retards?|late|lateness|absen\\w*|conges?|avances?|advance|supp?\\w*|overtime|planning|shifts?|pauses?|t?3tt?l\\w*|m?3tt?l\\w*', '(?:ال)?(?:تاخير|تاخر|غياب|غاب|عطله|تسبيق|سوايع زايدين)\\S*|معطل\\S*|تعطل\\S*');   // autre chose que des heures : une autre recherche
const alone = (d) => { const w = tokens(d.rest).filter((t) => !FILLER.has(t) && !/\d/.test(t) && (goodsWord(t) || !d.known(t))); return w.length === 1 && w[0].length > 2; };
export function duel(best, c, open) {
  const { has, say } = c, tea = /th[é]/iu.test(c.raw), S = ` ${c.s0} `.replace(THAN, '$1 vs '); if (!best || best.reply || best.compose || best.decided || best.each || (best.calls || []).length > 1 || c.iff || c.dh.length || c.pc.length || has('stock', 'left', 'missing', 'change', 'remove', 'promo', 'client', 'supplier', 'expense', 'why', 'salary')) return null;
  const between = BETWEEN2.test(S); if (!FACE.test(S) && !between && !has('compare') || !say(WHICH) && !/ (?:vs|versus|contre|par rapport a|compared to|مقابل|ضد) /.test(S)) return null; const segs = S.split(CUT).map((x) => (tea ? x.trim().replace(/^the(?= |$)/, 'le the') : x.trim())).filter(Boolean); if (segs.length < 2 || segs.length > 4) return null;
  const L = [], D = segs.map(open); for (const d of D) { const p = d.person(), it = d.item(), cat = d.cat(), x = p && !p.other && p.names.length === 1 ? { who: p.names[0] } : cat && cat.full && !(it && it.full) ? { cat: cat.names[0] } : it ? (it.names.length === 1 ? { item: it.names[0] } : { item: d.typed(it.said), many: true }) : null; if (x && !L.some((y) => y.who === x.who && y.item === x.item && y.cat === x.cat)) L.push(x); }
  /* « des jus ou des smoothies » : l'un des deux n'est pas à la carte, on ne répond pas pour l'autre seul */
  if (L.length === 1 && segs.length === 2 && !L[0].who && D.some((d) => !d.item() && !d.cat() && !d.person() && alone(d))) return { ...best, conf: Math.min(best.conf, 0.5), strong: undefined };
  if (L.length !== 2 || !!L[0].who !== !!L[1].who || !!L[0].cat !== !!L[1].cat) return null; const people = !!L[0].who;
  /* « Nadia ou Salma, qui a fait plus d'heures » : leurs heures, pas leurs ventes */
  if (people && has('hour', 'work') && !has('sale', 'units', 'ticket') && typeof c.hours !== 'string' && !say(THEIRS)) return { calls: L.map((x) => ({ name: 'team', args: { period: c.P || 'this_month', person: x.who } })), focus: null, focuses: [null, null], both: true, whole: true, exact: true, heard: [], conf: 0.9 };
  if (people && !has('sale', 'did', 'units', 'best', 'ticket')) return null;
  const k = best.calls[0], per = c.P || k && k.name === 'sales' && k.args.period || 'this_month', earn = !people && (has('margin', 'profit') || say(EARNS)); if (!earn && !people && !has('sale', 'units', 'best', 'did', 'worst', 'compare')) return null;
  const alone1 = earn && L.every((x) => x.item && !x.many), calls = L.map((x) => (alone1 ? { name: 'item', args: { item: x.item } } : { name: 'sales', args: { period: per, ...(people ? { seller: x.who } : x.cat ? { category: x.cat } : { item: x.item }) } }));
  return { calls, focus: null, focuses: alone1 ? ['margin', 'margin'] : [null, null], duel: earn ? (alone1 ? 'margin' : 'kept') : people ? 'people' : 'sales', both: true, whole: true, exact: true, heard: [], conf: 0.9 };
}
