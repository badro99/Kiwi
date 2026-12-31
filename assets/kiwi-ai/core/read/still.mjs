/* Kiwi AI · ce qui n'a pas bougé, qui ne revient plus, et qui travaille tel jour.
 *
 *   « chi produit ma tba3ch mn septembre ? »     les articles sans une seule vente depuis
 *   « les clients qui ne viennent plus »          les habitués perdus
 *   « qui bosse demain pour le couscous ? »       le planning, pas le stock de légumes du couscous
 *   « chkoun khdam nhar l 31 ? »                  le 31 qui vient */
import { motif as M, norm } from './norm.mjs';
import { tokens } from './names.mjs';
import { FILLER } from './words.mjs';
import { shiftDay } from './lender.mjs';
import { soon } from './gaps.mjs';

const NOTSOLD = M('(?:pas|jamais|plus) (?:ete )?vendue?s?|(?:ne |n )?(?:se |s )?(?:vend|vendent|vendaient|vendu|vendus|partent) (?:pas|plus|jamais)|aucune vente|zero (?:sales?|ventes?|vendus?)|0 (?:sales?|ventes?)|(?:no|without) (?:any |a single )?sales?|(?:didn|hasn|haven|doesn|don|not|never|isn|wasn|weren) ?t? (?:been )?(?:sell|sells|selling|sold)|unsold|invendue?s?|ma ?(?:ka|ta|k|t)?(?:y|t)?t?ba3\\w*(?:ch|sh)|matba3\\w*ch|ma ?(?:ka)?t7a?rr?e?k\\w*(?:ch|sh)', 'ما ?ت?حرك\\S*ش|ما ?(?:ك|ت)?(?:ي|ت)?ت?باع\\S*ش|ما ?تباع(?:و|ت)?ش|لم ت?(?:بع|يبع|تبع|تباع|يباع)|لا (?:تباع|يباع)|لم يتم بيع\\S*|بدون (?:اي )?مبيعات|بلا بيع');
/* « aucune vente ce matin ? » : la caisse, pas les articles. */
const ONLYIN = M('uniquement|seulement|only|just in|dans (?:le rayon|la categorie)|ghir|ghi', 'غير|غي|فقط|حصرا|في (?:قسم|فئه)');
const NOSALE = M('aucune vente|zero (?:sales?|ventes?)|0 (?:sales?|ventes?)|(?:no|without) (?:any |a single )?sales?', 'بدون (?:اي )?مبيعات|بلا بيع');
const ASLEEP = M('dorment|dort|endormi\\w*|dead|na3s\\w*|naa?3es', 'راقد\\S*|ناعس\\S*|راكد\\S*'), THINGS = M('articles?|produits?|plats?|items?|products?|dish(?:es)?|anything|things?|quoi|what|chno|chnou|achno|chi 7aja|lproduit\\w*|sel3a|rien', '(?:ال)?(?:اصناف|صنف|منتج\\S*|منتوج\\S*|اطباق|طبق|سلعه|سلع|اشياء|بلا\\S*)|شنو|اشنو|ما الذي|ماذا|شي حاجه|لي');
export function stillAsk(c, go) {
  const { has, say, P, W } = c; if (c.iff || c.dh.length || has('client', 'team', 'supplier', 'why', 'value', 'expense', 'size', 'remove', 'change', 'compare', 'best') || has('promo') && !/(?<![a-z])sold(?![a-z])/.test(c.s0) || c.person() || c.client() || c.supplier()) return null;
  /* Un rayon, sans période : « ce qui ne se vend pas », c'est la marchandise qui dort (stock), avec l'argent bloqué dedans. */
  if (W.shelves && !P) return null; const no = say(NOTSOLD), sleeps = !no && say(ASLEEP) && (P || W.kitchen) && !has('stock'); if (!no && !sleeps) return null; const it = c.item(), cat = c.cat() || (say(ONLYIN) && c.shelf()), thing = say(THINGS); if (it && !(cat && cat.full)) return null; if (!thing && !(cat && cat.full) && (say(NOSALE) || !P)) return null;
  return go('sales', { free: 1, period: P || 'last_30_days', by: 'item', order: 'none', ...(cat && cat.full ? { category: cat.names[0] } : {}) }, null, 0.9, { whole: true, exact: true });
}

const AWAY = M('(?:clients?|clientes?|customers?|regulars?|habitues?|clientat|lklian\\w*|kliyan\\w*|zbay?n\\w*|ceux|people|gens|nas) .{0,40}(?:(?:pas|plus|jamais) (?:re)?ven(?:u|us|ue|ues)|(?:re)?viennent (?:plus|pas)|revu|stopped (?:coming|visiting)|(?:didn|haven|hasn|don|not) ?t? (?:come|been|visited|visit|came|returned|seen)|no longer come|disappeared|disparu\\w*|ma ?b9a?w?ch|mab9awch|ma ?ja(?:w|t)?ch|majawch|ma ?ban\\w*ch|ghaber\\w*|ghab\\w*)', '(?:ال)?(?:زبناء?|زبايين|زباين|زبائن|كليان\\S*|كليونات|زبونات|عملا|ناس) .{0,30}(?:لم (?:يزور|يات|ياتو|يعود|تزر|يعد)\\S*|ما ?بقاوش|ما ?بقاتش|ما ?جاوش|ما ?بانوش|ما ?بانتش|غبرو\\S*|غابو\\S*|غايبين|انقطع\\S*)');
/* « les commandes prêtes que les clients ne sont pas venus chercher » : des commandes, pas des clients perdus. */
const PICKUP = M('commandes?|orders?|koman?d\\w*|lkomand\\w*|ready|prete?s?|wajd\\w*|livraisons?', '(?:ال)?(?:كوموند\\S*|طلبي\\S*|طلبات|واجد\\S*|جاهز\\S*)');
export function lapsed(c, go) { const { has, say } = c; return say(AWAY) && !say(PICKUP) && !has('points', 'debt', 'howmuch', 'write', 'file', 'discount', 'why', 'sale', 'order') && !c.client() && !c.item() && !c.iff ? go('customers', { free: 1, what: 'lost' }, null, 0.9, { whole: true, exact: true }) : null; }

const WHOWORKS = M('(?:^|(?<= ))(?:qui|who|whos|who s|chkoun|chkon|chkoune) (?:est ce qui |is |s |are |est |sont |li |lli |ghadi |va |doit |should be )?(?:bosse\\w*|travaill\\w*|works?|working|khdam\\w*|khadam\\w*|kh?edd?am\\w*|kaykhd[ae]m\\w*|(?:y|n)khdem\\w*|prevue?s?|scheduled|planifie\\w*|on shift|on duty|de service|en poste|de garde|la)(?= |$)', '(?:^|(?<= ))(?:شكون|من|شكون اللي|شكون لي) (?:اللي |لي |الذي |س|غادي |غا)?(?:خدام\\S*|يخدم\\S*|كيخدم\\S*|يعمل\\S*|سيعمل\\S*|يشتغل\\S*|يداوم\\S*|عندو الخدمه|في الخدمه)');
const EVE = M('reveillon|(?:new year s?|nouvel an) eve|veille (?:du |de l )?(?:nouvel an|an)|(?:nuit|soir) du (?:nouvel an|31)', 'ليله راس (?:السنه|العام)|ليله (?:العام|السنه) الجديد\\S*'), NEWYEAR = M('nouvel an|jour de l an|new year(?: s)?(?: day)?|ras l?3am|premier de l an', '(?:يوم |نهار )?(?:راس (?:السنه|العام)|(?:العام|السنه) الجديد\\S*)');
const NTH = /(?:^| )(?:le|the|nhar|nhar l|lyoum|yom|l|يوم|نهار|نهار ال)\s?(\d{1,2})(?:er|st|nd|rd|th)?(?= |$)(?! (?:h|dh|heures?|jours?|days?|personnes?))/;
const two = (n) => String(n).padStart(2, '0');
/* Le jour demandé : '' pour maintenant, un jour ISO ou un mot de période, null quand on ne sait pas. */
export function dutyDay(c) {
  const T = c.W.today, y = +T.slice(0, 4); if (c.say(EVE)) return `${y}-12-31`; if (c.say(NEWYEAR)) return `${T.slice(5) > '01-05' ? y + 1 : y}-01-01`;
  if (c.P) return soon(c.P, T) || shiftDay(c.s0, c.P, T); const m = NTH.exec(c.s0.trim()), n = m ? +m[1] : 0; if (!m) return ''; if (n < 1 || n > 31) return null;
  for (let i = 0; i < 3; i++) { const d = new Date(Date.UTC(y, +T.slice(5, 7) - 1 + i, n)); if (d.getUTCDate() === n && d.toISOString().slice(0, 10) >= T) return `${d.getUTCFullYear()}-${two(d.getUTCMonth() + 1)}-${two(n)}`; } return null;
}
/* « qui est en congé demain ? » : ceux de l'équipe que le planning du jour ne porte pas. */
const WHOSOFF = M("(?:^|(?<= ))(?:qui|who|whos|who s|chkoun|chkon|chkoune) (?:est ce qui |is |s |are |est |sont |sera |seront |li |lli |ghadi |will be )?(?:(?:en |de |f |f l)?(?:conges?|repos|vacances|l?conge|repos|l?3otla)|off|on leave|on holiday|day off|not (?:working|in|here|on shift)|(?:isn t|aren t|ne|n) (?:working|in|here|travaill\\w*|bosse\\w*|est pas (?:la|prevue?)|sont pas (?:la|prevue?s?))(?: pas)?|ma ?(?:khdam\\w*|kh?edd?am\\w*|kaykhd[ae]m\\w*|(?:y|n)khdem\\w*|kayn\\w*|jay\\w*)|repose)(?= |$)", '(?:^|(?<= ))(?:شكون|من|شكون اللي|شكون لي) (?:اللي |لي |الذي |هو |هم )?(?:(?:في |ف|فال|ف ال)?(?:عطله|العطله|اجازه|الاجازه|ريبو|الروبو|كونجي|الكونجي|راحه|الراحه)|(?:ما|لا|لن) ?(?:خدام\\S*|غاديش يخدم|يخدم\\S*|كيخدم\\S*|يعمل\\S*|سيعمل\\S*|جاي\\S*|كاين\\S*))');
/* « Karim travaille demain ? », « à quelle heure est arrivée Lina ? » : une personne, un jour. « A travaillé 0 h demain » n'est pas une réponse. */
const ARRIVED = M("(?:est|es|s est|etait) (?:arrivee?|venue?|pointee?)|arrive(?:e|es)?|arrived?|a (?:pointe|commence|embauche)|(?:did|does|will) .{2,24}(?:arrive|come|start|clock)|came in|clocked in|started|jat?|ja|wsel\\w*|wsal\\w*|bdat?", 'جا|جات|وصل\\S*|بدا|بدات|حضر\\S*|بوانطا\\S*'), PRESENT = M("(?:est|sera|est il|est elle) (?:bien )?(?:la|present\\w*|de service|prevue?|au travail|en poste)|(?:is|will be) .{0,24}(?:in|here|on shift|on duty|scheduled|working)|vient|viendra|travaill\\w*|bosse\\w*|works?|working|ka?yna?|kh?edd?ama?|khdd?ama?|(?:y|t)khdem", 'كاين\\S*|خدام\\S*|يخدم|تخدم|كيخدم|كتخدم|غيخدم|غتخدم|يعمل|تعمل|حاضر\\S*');
const WHATTIME = /(?:الساعه|ساعه|مع|ف|في) (?:ل)?شحال|شحال (?:ف |في |فال)?(?:ال)?ساعه|(?:m3a|f|sa3a|lwa9t) (?:ch7al|chhal|ch7el)|what time/;
/* « Salma Bennani » est une cliente, même si une Salma travaille ici. */
const guest = (c, who) => { const x = c.client(); return !!(x && (x.full && !who.full || (x.said || []).length > (who.said || []).length)); };
function oneThatDay(c, go) {
  const { has, say } = c, who = c.person(), day = who && dutyDay(c); if (!who || day == null || c.iff || has('sale', 'salary', 'cost', 'client', 'best', 'worst', 'cancel', 'expense', 'debt', 'late') || has('howmuch') && !WHATTIME.test(c.s0) || /(?<![a-z])(?:depuis|since|combien|how (?:many|long)|heures? (?:sup|de travail)|(?:derniere?|last) (?:fois|time|visite?)|akh[ie]r (?:mera|mrra|marra))(?![a-z])|اخر (?:مره|زياره)/.test(c.s0) || guest(c, who)) return null;
  const came = say(ARRIVED), here = say(PRESENT); if (!came && !(here && (c.P || say(HERENOW)))) return null;
  return go('shop_info', { free: 1, what: 'on_shift', person: who.names[0], day: day || (c.P === 'today' ? 'today' : undefined) }, null, 0.93, { whole: true, exact: true, heard: ['arrivee', 'arrive', 'arrivees', 'venue', 'hour', 'mot:hour', 'when', 'mot:when', 'work', 'mot:work', 'open', 'mot:open'] });
}
const HERENOW = M('la|here|in|daba|maintenant|en ce moment|now|kayna?|presente?', 'هنا|دابا|الان|كاين\\S*|حاضر\\S*');
export function onDuty(c, go) {
  const one = oneThatDay(c, go); if (one) return one;
  if (c.say(WHOSOFF) && !c.iff && !c.has('sale', 'salary', 'howmuch', 'late', 'client', 'cost') && !c.person()) { const day = dutyDay(c); return day == null ? null : go('shop_info', { free: 1, what: 'on_shift', day: day || undefined }, 'off', 0.92, { whole: true, exact: true, heard: ['leave', 'mot:leave', 'conge', 'repos', 'off', 'vacances', 'holiday'] }); }
  const { has, say } = c; if (!say(WHOWORKS) || c.iff || has('sale', 'best', 'worst', 'salary', 'howmuch', 'late', 'client', 'cost') || c.person()) return null;
  const day = dutyDay(c); return day == null ? null : go('shop_info', { free: 1, what: 'on_shift', day: day || undefined }, null, 0.92, { whole: true, exact: true });
}

/* « combien j'ai vendu de couscous ? », « crédit de Meryem Filali », « la marge du tajine » : le nom exact, le sujet dit en toutes lettres,
 * et plus un mot qui reste. La seconde lecture n'a rien à y redire (elle en retenait la moitié à tort). */
/* « combien je peux en vendre ? », « how many can I sell » : pas ce qui s'est vendu. */
const COULD = M('can|could|should|must|will|would|peux|peut|pourrai\\w*|puis|dois|doit|faut|faudrait|vais|vendre|n9d[ae]r|ymken|khass\\w*|ghadi|ghan\\w*', 'نقدر|يمكن\\S*|خاص\\S*|غادي|سابيع|يجب|ممكن');
const BOUGHT = M('achet\\w*|bought|buy|spent|depens\\w*|chr[ae]\\w*|chra|visit\\w*', 'اشتر\\S*|شر[ايت]\\S*|صرف\\S*|زار\\S*');
const EITHER = /(?<![a-z\u0621-\u064a])(?:ou|or|wla|wlla|vs|versus|than|et|and|w|contre|sans|without|bla|ولا|ام|او|من غير|بلا|بدون)(?![a-z\u0621-\u064a])/;
const bare = (c) => { const said = new Set(c.item().said || []), own = new Set(tokens(norm(c.item().names[0]))); return tokens(c.rest).every((w) => said.has(w) || own.has(w) || w.length < 3 || FILLER.has(w)); };
export function evident(best, c, odd) {
  if (!best || best.exact || best.reply || best.compose || best.decided || (best.calls || []).length !== 1 || (odd || []).length) return false; const { has } = c, k = best.calls[0], a = k.args || {}, s = ` ${c.s0} `;
  if (EITHER.test(s) || c.say(COULD) || has('why', 'who', 'compare', 'forecast', 'change', 'write', 'file', 'remove')) return false; const only = (x, v) => !!x && x.names.length === 1 && x.names[0] === v;
  /* « café noir hier », « burger atlas ce mois » : l'article, la date, et rien d'autre */
  if (k.name === 'sales' && a.item && a.period && !a.by && !best.focus && c.P && only(c.item(), a.item) && c.item().full && bare(c)) return true;
  if (k.name === 'sales') return !!a.item && !a.by && !a.seller && !best.focus && has('howmuch', 'units') && has('sale') && only(c.item(), a.item) && !has('client', 'team', 'stock', 'margin', 'profit', 'avg');
  if (k.name === 'item') return best.focus === 'margin' && has('margin') && only(c.item(), a.item) && !has('sale', 'best', 'worst');
  if (k.name === 'customers') return !!a.name && only(c.client(), a.name) && (a.what === 'debts' ? has('debt') : !a.what && !best.focus && has('howmuch') && BOUGHT.test(s)) && !has('avg', 'points');
  if (k.name === 'team') return a.what === 'late' && !!a.period && !best.focus && !has('sale', 'salary', 'expense', 'discount');
  return false;
}
