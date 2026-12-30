/* Kiwi AI · ce qu'une dépense a payé : « en loyer », « pour le plombier », « d'eau », « فالضو », « quel est mon loyer ? ».
 * Jamais « en tout » ni « en moyenne ». L'outil (core/money.mjs › expenses) cherche ensuite la case, la charge prévue ou la note.
 *
 *   spentOnWhat(c, inconnu) → { about: ['loyer'] } · { staff: true } · { stuck: true } (on ne sait pas lire quoi) · null (rien de tout ça) */
import { ARABIC, motif as M, norm } from './norm.mjs';
import { FILLER } from './words.mjs';
import { goodsWord } from './names.mjs';
import { monthly, spentOn } from '../spent-on.mjs';

const ON = '(?:dans|in|into|en|pour|d|de|du|des|on|for|f|fi|3la|dyal|ف|في|علي|ديال|من)', MONEY = '(?: (?:combien|cb|quoi|d argent|de l argent|money|flous|lflous|deja|environ|شحال|كم|فلوس|الفلوس|من المال|من فلوس))*';
const SPENT = new RegExp(`(?:^| )(?:depense[szr]?|depensons|depenser|claque[rz]?|spen[td]|spending|expenses?|paye[szr]?|payons|paie|pay|paid|sre?f[tn]a?i?|kansre?r?f|kansref|kansarfo?|nsre?f|khe?ll?e?s[tn]a?|kankhe?ll?e?s|khse?r[tn]a?|mcha(?:t|w)?|mis|mesrouf|masrouf|masarif|صرفت|صرفنا|كنصرف|كنصرفو|انفقت|خلصت|كنخلص|خسرت|كنخسر|مشا|مشات|مشاو|مصروف|مصاريف|المصاريف)${MONEY} ${ON} (.{2,60})`);
const GLUED = /(?:صرفت|صرفنا|كنصرف|كنصرفو|انفقت|خلصت|كنخلص|خسرت|كنخسر)(?: (?:فلوس|الفلوس|شحال))? ([فبل]\S{2,}.*)/, OWN = /(?:^| )(?:مصاريف|مصروف) (ال\S{2,}.*)/;
const COSTS = /(?:^| )(?:coute|coutent|cost|costs|kay?te?9am|كلفني|كيكلفني|كلفنا|كيتقام)(?: (?:me|us|moi|3li?ya|3lia|عليا))? (.{2,60})/, MINE = /(?: (?:me|nous|m a|m ont|nous a|t a) (?:coute|coutent|revient)| (?:coute|coutent|costs?) (?:me|us|mon|ma|mes|notre|nos|my|our) |كلفني|كيكلفني|كلفنا|3li?ya|3lia|عليا)/;
const WEIGHED = / (?:kilo|kg|litre|liter|piece|unite|unit|pack|carton|caisse)s? /, WHOLE = /^(?:charges?|depenses?|expenses?|frais|factures?|bills?|costs?|masarif|lmasarif|masrouf|(?:ال)?(?:مصاريف|مصروف|فواتير|فاتورات|فاكتورات)|tout|toute|total|totalite|moyenne|moy|general|all|average|lmejmou3|kolchi|koulchi|كلشي|المجموع|المعدل|المتوسط|الكل|chher|chhar|nhar|simana|الشهر|النهار|اليوم|السيمانه|الاسبوع|العام|السنه)$/;
export const BOUGHT = M('marchandises?|merchandise|goods|l?s[ei]?l3a|l?sla3[ae]?|l?slou3a?|matieres? premieres?|stock', '(?:ال)?(?:سلعه|بضاعه|بضائع|تقديه|مواد الاوليه)');
/* « how much did the accountant cost me? », « l'internet me coûte combien ? », « المحاسب شحال كيكلفني؟ » : la chose vient avant. */
const NOTIT = '(?!(?:me|m|nous|ca|cela|c|il|elle|ils|elles|tu|vous|it|that|this|they|he|she|combien|cb)(?: |$))', HOWM = '(?:how much|what|combien|cb|شحال|كم|بشحال|ch7al|chhal|bch7al)';
const FRONT = new RegExp(`^ ${HOWM}(?: (?:did|does|do|has|have|is|est ce que|est ce qu))* ${NOTIT}(.{2,40}?) (?:ca )?(?:me |nous |m a |m ont |nous a |nous ont )?(?:cost|costs|costing|coute|coutent|couter|revient|reviennent)(?= |$)`);
const TOPIC = new RegExp(`^ ${NOTIT}(.{2,40}?) (?:(?:ca |il |elle |ils |elles )?(?:me |nous |m a |m ont |nous a |nous ont )(?:coute|coutent|revient|reviennent)|(?:شحال|كم|بشحال|ch7al|chhal|bch7al) (?:كيكلفني|كلفني|كلفنا|كيتقام عليا|kay?te?9am 3li?ya|kay9am 3li?ya))(?= |$)`);
const MONTHLY = ['rent', 'energy'], EATEN = ['meat', 'produce', 'drinks', 'grocery'], GOODS = [...EATEN, 'other', 'supplier', 'staff'], DONE = / (?:did|m a|m ont|nous a|nous ont|has|كلفني|كلفنا) /;
const MYCHARGE = M('(?:quel(?:le)? (?:est|sont)|c est quoi|c est combien|combien|how much|what|what s|chhal|ch7al|chno|achno|كم|شحال|شنو|ما هو)', 'كم|شحال|شنو|اشنو|ما هو|بشحال'), CHARGE = /(?:^| )(loyers?|rent|lkra|kra|electricite|electricity|ddow|dow|internet|assurances?|insurance|الكرا|كرا|الكراء|ايجار|الايجار|الضو|الكهربا|الكهرباء|التامين|الانترنت)(?= |$)/;
export const STAFF = /^(?:staff|team|equipe|employes?|employees|personnel|salaries?|salaires?|wages|paies?|payroll|k?hd?ama|lkhdama|(?:ال)?(?:موظفين|خدامه|عمال|اجور|رواتب|خلصه|صاليرات|مستخدمين))$/;
const SHOP = / (?:mon|notre|ce|my|our|this|had l?) ?(?:cafe|resto|restaurant|boutique|shop|magasin|7anout|ma7al) /;
const bare = (w) => (ARABIC.test(w) ? w.replace(/^لل(?=\S{2,})/, 'ال').replace(/^[فبل](?=\S{3,})/, '') : w), AND = /^(?:et|and|w|ou|or|aussi|plus|و|او)$/;

export function spentOnWhat(c, unknown, dated) {
  const t = ` ${c.rest.replace(/(?<![\u0621-\u064a])ما (?:هي|هو|هما)(?![\u0621-\u064a])/g, ' ').replace(/[?!.;:]+/g, ' ').replace(/,/g, ' , ').replace(/\s+/g, ' ').trim()} `; if (WEIGHED.test(t)) return null;
  const cost = FRONT.exec(t) || TOPIC.exec(t) || COSTS.exec(t), m = SPENT.exec(t) || GLUED.exec(t) || OWN.exec(t) || cost, kind = (w) => (STAFF.test(w) || STAFF.test(bare(w)) ? 'staff' : spentOn(bare(w))); let own = null;
  if (!m) { own = MYCHARGE.test(t) ? CHARGE.exec(t) : null; if (own) return { about: [clean(c.typed([own[1]]))] };
    /* « produits d'entretien : combien j'ai dépensé ? », « dépenses viande novembre » */
    const T = t.trim().split(' '), i = c.has('expense') && !SHOP.test(t) && !/ (?:chez|at|from|mn|men|m3a|3nd|3end|عند) /.test(t) ? T.findIndex((w) => monthly(bare(w)) || BOUGHT.test(` ${bare(w)} `) || !/^(?:depense|expense|the$|do$)/.test(w) && !['other', 'staff', 'supplier'].includes(kind(w))) : -1; return i < 0 ? null : { about: [clean(c.typed([T[i]]))] }; }
  const good = (w) => monthly(bare(w)) || BOUGHT.test(` ${bare(w)} `) || (kind(w) !== 'other' && !/^(?:fournisseurs?|suppliers?|vendor)$|مورد/.test(w)) || goodsWord(bare(w)) || unknown(bare(w));
  const G = [[]], W = m[1].split(' ').filter(Boolean); let gap = [], stuck = false;
  for (let i = 0; i < W.length; i++) {
    let w = W[i], g = G[G.length - 1]; if (w === ',' || /^\d/.test(w)) { if (g.length || w !== ',') break; continue; }
    if (AND.test(w)) { if (g.length) G.push([]); gap = []; continue; } if (/^و(?=(?:ال|لل|[فبل]ال?)\S{2,})/.test(w)) { if (g.length) G.push(g = []); gap = []; w = w.slice(1); }
    if (WHOLE.test(w) || WHOLE.test(bare(w))) { if (G.flat().length) break; return null; }
    if (w === 'cafe' && /^(?:mon|notre|ce|my|our|this|had)$/.test(gap[gap.length - 1] || '')) return null;   // « pour mon café » : tout le commerce
    if (w === 'the' && W[i + 1] && W[i + 1] !== ',') continue;   // « the plumber », pas du thé
    if (good(w)) { if (g.length > 3 || (g.length && gap.length && g.some((x) => monthly(x) || MONTHLY.includes(kind(x))))) break; g.push(...(g.length ? gap : []), w); gap = []; continue; }
    if (FILLER.has(w) || new RegExp(`^${ON}$`).test(w)) { gap.push(w); continue; }
    /* « en produits d'entretien » : le mot de tête est banal, l'expression ne l'est pas */
    if (!g.length && spentOn(W.slice(i, i + 3).join(' ')) !== 'other') { g.push(w); continue; }
    if (!g.length && !G.flat().length) stuck = true; break;
  }
  const groups = G.filter((g) => g.length).slice(0, 3); if (!groups.length) { /* « pour la Coupe du monde » : que des mots banals, mais un nom propre */ const name = gap.filter((w) => w.length > 3), t0 = name.length ? asSaid(c.raw, [name[0], name[name.length - 1]]) : null; return t0 && /\p{Lu}/u.test(t0) ? { about: [t0] } : stuck ? { stuck: true } : null; }
  /* Ce que coûte une chose : un compte du mois, ou ce qu'il a payé (« m'a coûté », « ce mois-ci »). Un article de la carte a son propre prix de revient. */
  if (m === cost) { const every = groups.flat(), mine = MINE.test(t) || DONE.test(t); if (!every.some((w) => monthly(bare(w)) || kind(w) === 'staff' || MONTHLY.includes(kind(w)) || (mine && (!GOODS.includes(kind(w)) || (dated && kind(w) !== 'other'))))) { if (!mine || every.some((w) => goodsWord(bare(w)) || EATEN.includes(kind(w)) || !unknown(bare(w)))) return null; } }
  if (groups.every((g) => g.every((w) => kind(w) === 'staff'))) return { staff: true };
  /* « lma w do », « الكهرباء والماء » : une seule et même case */
  const one = groups.length > 1 && new Set(groups.map((g) => spentOn(g.map(bare).join(' ')))).size === 1 && kind(groups[0][0]) !== 'other';
  return { about: (one ? [groups.flat()] : groups).map((g) => clean(asSaid(c.raw, g) || c.typed(g))) };
}
/* Les mots tels qu'ils ont été écrits, du premier au dernier : « produits d'entretien », « Coupe du monde ». */
function asSaid(raw, g) {
  const R = String(raw).split(/\s+/).filter(Boolean), at = (w, from) => R.findIndex((x, i) => i >= from && ` ${norm(x)} `.replace(/[?!.,;:]/g, ' ').replace(/\s+/g, ' ').includes(` ${w} `)), i = at(g[0], 0), j = i < 0 ? -1 : at(g[g.length - 1], i); if (j < 0 || j - i > 6) return null;
  return R.slice(i, j + 1).join(' ').replace(/^(?:[dl][’']|(?:le|la|les|the|du|des|de|mon|ma|mes|my)\s+)+/i, '').replace(/[\s?!.,;:؟،]+$/, '');
}
/* « فالضو » : la chose, sans la préposition collée. */
const clean = (s) => String(s).split(' ').map((w) => (ARABIC.test(w) ? w.replace(/^و(?=ال)/, '').replace(/^لل(?=\S{2,})/, 'ال').replace(/^[فبل](?=ال?\S{3,})/, '') : w)).join(' ').trim();
