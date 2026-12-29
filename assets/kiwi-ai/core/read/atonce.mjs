/* Kiwi AI · deux choses dans un seul message, et trois mots qui trompaient.
 *
 *   « mets le café à 12 et ajoute un rappel… »        deux ordres : deux fiches à vérifier, pas une dépense au texte mélangé
 *   « les ventes d'aujourd'hui et le panier moyen »   deux questions : deux réponses
 *   « top 5 des ventes »                              un classement, pas le total
 *   « une abaya f noir »                              une couleur, pas une vente cachée
 *   « Reda il doit cb encore », « total que doivent les clients »   ce qu'on lui doit, pas ses visites */
import { motif as M } from './norm.mjs';
import { goodsWord, tokens } from './names.mjs';
import { FILLER, WORDS } from './words.mjs';

const AND = / (?:et|and|w|o|puis|ensuite|then|و|ثم) (?=\S)| , | و(?=(?:زيد|دير|بدل|رد|قيد|سجل|اضف|ضيف|غير|عدل|ذكر|فكر|نقص|حط|ارفع|خفض|اكتب|كتب|ال)\S*)/g;
const ORDER = /^(?:(?:aussi|also|puis|then|s il te plait|please|3afak|stp|svp) )*(?:prepare[zr]?|wjed|wjd|wejj?ed|جهز|حضر|وجد|صايب|mets?|mettez|met|passe[zr]?|pass|change[zr]?|ajoute[zr]?|note[zr]?|enregistre[zr]?|augmente[zr]?|baisse[zr]?|rappell?e[sz]?|cree[zr]?|retire[zr]?|enleve[zr]?|set|put|add|record|log|raise|lower|remind|create|make|zidi?|dir|diri|bdd?e?l|bedd?e?l|badd?e?l|red+|rad+|rdd?|[9q]e?y+e?d|[9q]ay+[ei]?d|se?jj?e?l|sajj?i?l|fe?kk?e?r\w*|fak?ka?r\w*|n9es|7e?tt?|kteb|زيد\S*|دير\S*|بدل\S*|رد|ردي|قيد\S*|سجل\S*|اضف|ضيف\S*|غير|عدل|ذكرني|فكرني|نقص|حط|ارفع|خفض|اكتب|كتب)(?= )/;
const cuts = (S) => { const out = []; for (const m of S.matchAll(AND)) out.push([S.slice(0, m.index).trim(), S.slice(m.index + m[0].length).trim()]); return out.filter((p) => p[0] && p[1]); };
const call = (r) => (r && !r.reply && !r.compose && (r.calls || []).length === 1 ? r.calls[0] : null), kindOf = (k) => k.name + ':' + ((k.args || {}).kind || '');

/* Deux ordres différents. Le second commence par un verbe : « rappelle-moi de payer et de changer le prix » n'en fait qu'un. */
export function orders(S, read) {
  if (!ORDER.test(S.trim() + ' ') && !WORDS.remind.test(S)) return null;
  for (const [x, y] of cuts(S)) { if (!ORDER.test(y + ' ')) continue; const a = read(x), b = read(y), ka = call(a), kb = call(b); if (!ka || !kb || ka.name !== 'change' || kb.name !== 'change' || kindOf(ka) === kindOf(kb) || a.conf < 0.8 || b.conf < 0.8) continue; return { calls: [ka, kb], focus: null, focuses: [a.focus || null, b.focus || null], conf: 0.9, both: true }; }
  return null;
}

const MEASURE = ['sale', 'did', 'expense', 'stock', 'margin', 'profit', 'avg', 'ticket', 'cash', 'card', 'best', 'worst', 'debt', 'salary', 'late', 'refund', 'cancel', 'tip', 'points', 'loan', 'bill', 'client', 'team', 'goal', 'left', 'price'];
/* Deux questions, quand la seconde ne commence pas par un mot de question. Chacune doit se lire seule, sûre, et demander autre chose. */
export function questions(best, S, read) {
  const k = call(best); if (!k || best.decided || best.whole || best.each || k.args && (k.args.item === 'new' || k.args.cost != null) || k.name === 'change' || k.name === 'message' || k.name === 'how_to') return best;
  for (const [x, y] of cuts(S)) {
    if ([x, y].some((t) => tokens(t).filter((w) => !FILLER.has(w)).length < 1 || !MEASURE.some((m) => WORDS[m] && WORDS[m].test(` ${t} `)))) continue;
    const a = read(x), b = read(y, a), ka = call(a), kb = call(b); if (!ka || !kb || a.conf < 0.84 || b.conf < 0.84 || a.odd || b.odd || /^(?:change|message|how_to|memory|tax_rule)$/.test(ka.name + '|' + kb.name)) continue;
    if (/^(?:change|message|how_to|memory|tax_rule)$/.test(ka.name) || /^(?:change|message|how_to|memory|tax_rule)$/.test(kb.name)) continue;
    if (/^(?:refunds|exchanges)$/.test(a.focus || '') && /^(?:refunds|exchanges)$/.test(b.focus || '')) continue;   // « retours et échanges » : une seule chose
    /* « ventes et marge du café » : la date et le nom dits une fois valent pour les deux */
    const args = { ...kb.args }; if (ka.args.period && !b.dated && 'period' in args) args.period = ka.args.period; if (JSON.stringify([ka.name, ka.args, a.focus || 0]) === JSON.stringify([kb.name, args, b.focus || 0])) continue;
    return { calls: [ka, { name: kb.name, args }], focus: null, focuses: [a.focus || null, b.focus || null], conf: Math.min(a.conf, b.conf), both: true };
  }
  return best;
}

const TOPN = M('(?:top|a?7sen|ahsan|best|worst|(?:les |mes )?(?:meilleur|pire)\\w*) (\\d{1,2})|(\\d{1,2}) (?:meilleur\\w*|pires?|best|worst|top|a?7sen)|top', '(?:افضل|احسن|اعلي|اكثر|اسوا|اضعف|توب) (\\d{1,2})|(\\d{1,2}) (?:افضل|احسن)');
const EARNER = M('rentab\\w*|profitab\\w*|marges?|margin\\w*|rapport\\w*|earn\\w*|kay?rb7\\w*|kayrbe7\\w*', 'مربح\\S*|ربحا|ربحيه|هامش\\S*|الهامش|كيربح\\S*');
/* « qui vend le plus de desserts ? » demande une personne ; « les desserts qui partent le mieux », un article. */
const BYWHO = /^\s*(?:et |w |و)?(?:qui|who|chkoun|chkon|شكون|من (?=باع|يبيع|الذي))(?![a-z\u0621-\u064a])/;
/* « ma tba3ouch ga3 », « ne se vendent pas » : le bas du classement. */
const UNSOLD = M('ma ?(?:ka|ta)?(?:y|t)?t?ba3\\w*ch(?: ga3| walo)?|ne (?:se |s )?(?:vend|vendent|partent|marchent)(?: vraiment)? pas(?: du tout)?|(?:doesn|don|didn) ?t sell|not selling|never (?:sells?|sold)', 'ما ?(?:ك|ت)?(?:ي|ت)?ت?باع\\S*ش|لا (?:يباع|تباع)|لم (?:يبع|تبع)');
/* « top 5 des ventes », « top 3 most profitable dishes », « le pire dessert » */
export function ranked(c, go) {
  const { has, say, P } = c, m = TOPN.exec(c.rest), n = m && m.slice(1).find(Boolean), cat = c.cat(), full = !!(cat && cat.full), it = c.item(), unsold = full && say(UNSOLD), thin = say(EARNER); if (!m && !cat || BYWHO.test(c.rest) || has('client', 'day', 'hour', 'month', 'team', 'supplier', 'expense', 'bill', 'stock', 'left', 'missing', 'why', 'compare', 'late', 'refund', 'cancel', 'order', 'debt', 'points', 'ticket', 'weather', 'salary', 'advice', 'lower', 'up', 'change', 'remove', 'promo', 'size', 'vat', 'tax') || has('dead') && !unsold || c.person() || c.client() || c.group && c.group !== 'item' || c.dh.length || c.pc.length || c.iff || it && it.full) return null;
  const down = unsold || has('worst') && !has('best') || say(M('pires?|worst|moins (?:vendus?|rentables?)|least', 'اسوا|اضعف|الاقل')); if (!n && !(full && (has('best') || down) && !has('category') && !(thin && has('sale')))) return null; if (n && +n > 20 || !n && !has('sale') && !thin && !unsold && !say(M('meilleur\\w*|pires?|best|worst|top|a?7sen|le (?:mieux|plus|moins)|the most|the least|mezyan|mzyan', 'افضل|احسن|اسوا|مزيان'))) return null;
  const args = (order) => ({ period: P || 'this_month', by: 'item', order, ...(full ? { category: cat.names[0] } : {}), ...(n ? { limit: +n } : {}) });
  /* « les plats qui partent bien et ceux qui ne se vendent pas » : le haut et le bas, chacun sa réponse. */
  if (unsold && !thin && has('best') && / (?:et|and|w|و) ?(?:li |lli |ceux |celles |les |ones |اللي |لي )?/.test(c.rest)) return { free: true, calls: [{ name: 'sales', args: args('best') }, { name: 'sales', args: args('worst') }], focus: null, focuses: [null, 'worst'], conf: 0.88, both: true };
  return go('sales', { free: 1, ...args(thin ? (down ? 'low_margin' : 'margin') : down ? 'worst' : 'best') }, down && !thin ? 'worst' : null, 0.9);
}

const COLOURED = /(?<![a-z])f ?noir(?![a-z])|(?<![a-z])b noir(?![a-z])|(?:في ?|ف ?|ب ?)?(?:ال)?نوار(?![\u0621-\u064a])/g, HANDS = ['team', 'salary', 'paid', 'declare', 'vat', 'tax', 'cnss', 'hire', 'bill'];
/* « f noir » d'un vêtement ou d'un gobelet. « au noir » n'est jamais une couleur ; payer ou déclarer non plus. */
export function coloured(c) {
  const t = c.rest.replace(COLOURED, ' '); if (t === c.rest || WORDS.illicit.test(t) || c.person() || c.has(...HANDS)) return false; const it = c.item(), cat = c.cat();
  return !!(it || cat && cat.full || c.size || c.more.length || tokens(t).some((w) => goodsWord(w)) || c.has('stock', 'left') && !c.has('sale'));
}

export const OWES = M('(?:il |elle )?(?:me |nous )?(?:doit|doivent)(?! (?!encore)(?:\\w+ )?(?!encore)\\w{2,}(?:er|ir|re)(?= |$))|owes?|still owe|ba[9q]i (?:li(?:ya|na)? )?(?:3la|3 ?nd|3end)|3lih chi|(?:ch7al|chhal|combien|how much) (?:mazal |ba[9q]i |b[9q]a )+(?:3lih|3liha|3lihom|3la)|reste a (?:payer|regler) (?:par|pour)', 'مدين\\S*|باقي (?:لي\\S* )?(?:علي|عند)|عليه شي'), THEYOWE = M('(?:nous|me) doi(?:t|vent)|doivent (?:me |nous )?(?:les |mes |nos )?(?:clients?|gens)|(?:clients?|gens)(?: qui)?(?: me| nous)? doivent|customers? owe|(?:total|ch7al|chhal)(?: \\w+){0,3} l?(?:credit|kridi|credi)(?: \\w+)? (?:3 ?nd|3end|3la|dyal|d) l?(?:kl[iy]+an|clients?|zboun\\w*|zbayen|nas)', 'يدين\\S* (?:لي|لنا)|(?:ال)?(?:زبناء|زبائن|زبنا|كليان) (?:مدين\\S*)');
/* « la facture de Distrib et celle de Volailles sont payées ou pas ? » */
const SETTLED = M('(?:paye\\w*|regle\\w*|solde\\w*) ou (?:pas|non)|paid or not|(?:is|are|was|were) .{3,60} (?:paid|settled)(?: yet)?|(?:est ce que|sont|est elle|ont elles) .{0,60}(?:paye\\w*|regle\\w*)|(?:wach|wash) .{0,60}(?:mkhe?l?l[ae]?s\\w*|tkhe?l?l[ae]?s\\w*|khalsa|khalsin|khe?ll[ae]?s\\w*)|(?:mkhe?l?l[ae]?s\\w*|khalsa|khalsin) (?:wla|ola|wlla) (?:la|ba9i|mazal)', '(?:واش|هل) .{0,60}(?:مخلص\\S*|تخلص\\S*|خالص\\S*|مدفوع\\S*|مودا\\S*|دفعت)|(?:مخلص\\S*|خالص\\S*|مدفوع\\S*) (?:ولا|ام|او) (?:لا|باقي|مازال)');
/* « lfacturat li mazal ma tkhalsouch 3nd Froid Service », « الفواتير غير المدفوعة » : ce qu'il reste à payer. */
const UNPAID = M('(?:mazal|mazel|ba9i|baqi)\\w* (?:ma ?)?(?:t|m)?khe?a?ll?[ae]?s\\w*|ma ?t?khe?a?ll?[ae]?s\\w*ch', '(?:ال)?غير (?:ال)?(?:مدفوع\\S*|مسدد\\S*|مخلص\\S*)|(?:مازال|مزال|باقي)\\S* (?:ما ?)?(?:ت|م)?خلص\\S*|ما ?ت?خلص\\S*ش|لم (?:تدفع|تسدد)');
const DRAWER = M('caisse|tiroir|till|drawer|register|cash|la ?caisse|sandou9|sendou9|lkissa|lcaisse|banque|banka|bank|compte', '(?:ل|ف|ب)?(?:ال)?(?:صندوق|كيسه|كاسه|درج|بنك|بنكه|بانكه|حساب)\\S*');
const TAB = M('credits?|kridi|lkridi|balances?|soldes?|ardoise|l?karni|tab', '(?:ال)?(?:كريدي|رصيد|كارني)');
const AGAINSAY = /^\s*(?:rappell?es?(?: |-)moi|remind me|fekkerni|fkerni|ذكرني|فكرني) (?:de )?(?:ce que?|combien|how much|what|ch7al|chno|شحال|كم|شنو)(?= )/;
/* « الناس لي ما بقاوش كيجيو », « top clients qui n'ont pas acheté depuis 60 jours » : ceux qu'on ne voit plus, pas les meilleurs ni le stock. */
const GONE = M('(?:l?nas|clients?|gens|people|customers?|clyan|klyan)(?: \\w+)? (?:li |lli |qui |who |that )?(?:ma ?ba?[9q]\\S+ (?:ka|ta)?[yt]?\\S*j\\S+|(?:n )?(?:ont|a) (?:pas|plus|rien) (?:re)?achete\\w*|(?:haven|hasn) t (?:bought|ordered|purchased)|(?:ne )?viennent plus)', '(?:ال)?(?:ناس|زبنا|كليان|زباين|زبائن|عملا)\\S* (?:لي |اللي |الذين )?(?:ما ?بقاو\\S*|لم يعودوا|ما ?عادو\\S*|لم يشتروا|ما ?شراو\\S*) ?\\S*');
export function owes(c, go, stranger = false) {
  if (c.say(GONE) && !c.has('points', 'debt', 'write', 'message', 'file', 'howmuch')) return go('customers', { free: 1, what: 'lost' }, null, 0.9);
  if ((c.has('bill') || c.supplier()) && c.say(UNPAID) && (c.supplier() || !c.client()) && !c.has('client', 'write', 'remind', 'file', 'vat', 'tax', 'salary', 'cnss') && !c.dh.length) return go('owed', { free: 1, ...(c.supplier() ? { supplier: c.supplier().names[0] } : {}) }, null, 0.9);
  if (c.supplier() && c.has('bill') && c.say(SETTLED) && !c.dh.length && !c.has('vat', 'tax', 'write', 'remind')) return go('owed', { free: 1, supplier: c.supplier().names[0] }, null, 0.9);
  if (c.has('supplier', 'vat', 'tax', 'cnss', 'salary') || c.supplier() || c.dh.length) return null; const cl = c.client();
  /* « rappelle-moi ce que Mehdi nous doit » : on le redemande, ce n'est pas un pense-bête. */
  if (cl && c.say(OWES) && AGAINSAY.test(c.s0)) return go('customers', { free: 1, what: 'debts', name: cl.names[0] }, null, 0.92);
  if (cl && c.say(TAB) && !c.say(DRAWER) && !c.has('remind', 'write', 'prepare', 'points', 'stock', 'loan', 'add', 'set', 'team')) return go('customers', { free: 1, what: 'debts', name: cl.names[0] }, null, 0.88);
  if (cl && c.say(OWES) && !c.has('remind', 'write', 'prepare')) return go('customers', { free: 1, what: 'debts', name: cl.names[0] }, null, 0.9);
  return !cl && !stranger && c.say(THEYOWE) && !c.has('remind', 'write') ? go('customers', { free: 1, what: 'debts' }, null, 0.9) : null;
}
