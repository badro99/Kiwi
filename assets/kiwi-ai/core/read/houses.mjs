/* Kiwi AI · chez qui part l'argent : « mon plus gros fournisseur ? », « chez qui je dépense le plus ? », « combien Glovo me prend ? ».
 * Le premier recevait les hausses de prix, le deuxième les meilleurs clients, le dernier les ventes. */
import { motif as M } from './norm.mjs';
import { channelOf } from '../channel.mjs';

const HOUSE = '(?:fournisseurs?|suppliers?|vendors?|grossistes?|moul sel3a|fournisor\\w*)', HOUSEA = '(?:ال)?(?:مورد|موردين|موردي|ممون|ممونين|فورنيسور\\S*)';
const TOP = M(`(?:plus|principa\\w*|premiers?|premieres?|biggest|largest|main|top|most expensive|costliest|akbar|kber|a?kbar) (?:gros |grands? |importants? |chers? )?(?:de )?${HOUSE}|${HOUSE} (?:\\S+ ){0,5}(?:le |les )?plus (?:chers?|gros|grands?|importants?)|${HOUSE} (?:\\S+ ){0,4}(?:principa\\w*|cost\\w* (?:me )?(?:the )?most)|(?:chez qui|a qui|where|with whom|3nd men|3end men) (?:\\S+ ){0,4}(?:depense|achete|spend|buy|kanchri|kan?sre?f)\\w* (?:le plus|the most|kter|ktar|bezzaf)`, `(?:اكبر|اهم|اغلي|اول) ${HOUSEA}|${HOUSEA} (?:\\S+ ){0,3}(?:الاكبر|الاغلي|الاهم)|(?:عند من|عند شكون|فين) (?:\\S+ ){0,3}(?:اشتري|كنشري|نشري|انفق|كنصرف) (?:\\S+ ){0,2}(?:اكثر|كثر|بزاف)`);
/* un prix qui monte, une dette, une livraison, une facture à entrer : d'autres réponses */
const OTHER = M('augment\\w*|hausses?|monte|rais\\w*|rise|increase\\w*|dois|doit|dette\\w*|owe\\w*|retard|late|livr\\w*|deliver\\w*|moins|cheap\\w*|vend\\w*|clients?|customers?', 'زاد\\S*|ارتفع\\S*|دين\\S*|ارخص|زبون\\S*|زبناء');
const FEE = M('commissions?|frais (?:de |des |d )?(?:carte|tpe|plateformes?|livraison des plateformes)|(?:card|platform|app|processing) fees?|3omola|lkomission\\w*|komission\\w*', '(?:ال)?(?:عموله|عمولات|كوميسيون\\S*)'), APP = M('glovo|yassir|jumia|kooul|uber(?: eats)?|deliveroo|plateformes?|platforms?|apps?', 'كلوفو|غلوفو|جلوفو|المنصات');
const TAKES = M('(?:me |m |nous )?(?:prend|prends|prennent|coute|coutent|a pris|ont pris|a coute)|takes?|took|cost\\w*|charges?|kayakhod|kayakhdo|katakhod|kateched', 'ياخذ|تاخذ|كتاخد|كياخد|يكلف\\S*|تكلف\\S*'), DECIDE = M('vaut|worth|arret\\w*|stop\\w*|quit\\w*|leave|garder|keep|should|dois je|negoci\\w*|si |if |avec une|with a', 'واش|يستحق|نوقف|اوقف');
const LOST = M('perdu\\w*|perte\\w*|coute\\w*|lost|lose|cost\\w*|khsert|khsart|khser\\w*', 'خسر\\S*|كلفت\\S*|ضاع\\S*'), OFF = M('annul\\w*|cancel\\w*|tannul\\w*', '(?:ال)?(?:الغاء\\S*|ملغ\\S*|الملغ\\S*)');
const SELLER = M('vendeurs?|vendeuses?|sellers?|serveurs?|serveuses?|waiters?|employe\\w*|equipe|team|staff', 'البائع\\S*|الخدام\\S*');
const WORDS = /^(?:commissions?|frais|fees?|cartes?|card|tpe|prend\w*|pris|takes?|took|coute\w*|costs?|plateformes?|platforms?|processing|principa\w*|premiers?|chers?|expensive|costliest|biggest|largest|main|akbar|kber|depense|achete|spend|buy)$|عمول|كوميسيون|تاخذ|ياخذ|كتاخد|كياخد|اكبر|اغلي/;
/* « sa commission », après avoir parlé d'une vendeuse : la sienne, pas celle de Glovo */
const HERS = M('(?:sa|ses|son|leurs?|his|her|their) (?:commissions?|fees?)|(?:commissions?|3omola|komission) (?:dyalo|dyalha|dyalhom)', '(?:عمولته|عمولتها|عمولتهم)|(?:ال)?(?:عموله|كوميسيون) (?:ديالو|ديالها|ديالهم)');
/* « combien de commission je paie à Glovo ? » demande un montant, pas un avis (read/decide.mjs). */
export const askedFee = (s0) => FEE.test(s0) && !DECIDE.test(s0) && /(?<![a-z])(?:combien|how much|ch7al|chhal|شحال|كم)(?![a-z])/.test(s0);
export function takers(c, go) {
  const { s0, say, P } = c, app = channelOf(c), heard = ['cost', 'mot:cost', 'expense', 'mot:expense', 'supplier', 'mot:supplier', 'best', 'mot:best', 'howmuch', 'delivery', 'mot:delivery', ...s0.split(' ').filter((w) => WORDS.test(w))], more = { whole: true, exact: true, heard };
  if (c.iff || c.dh.length || c.has('how', 'add', 'set', 'change', 'write', 'remind', 'file')) return null;
  if (TOP.test(s0) && !say(OTHER) && !c.item() && !c.ingredient()) return go('expenses', { free: 1, period: P || 'last_3_months', by: 'supplier' }, 'houses', 0.93, more);
  if (say(SELLER) || HERS.test(s0) && !APP.test(s0) || c.person() || c.pc.length || DECIDE.test(s0)) return null;
  /* « combien j'ai perdu en annulations ? » : les tickets annulés, et leur montant. */
  if (LOST.test(s0) && OFF.test(s0) && c.has('howmuch') && !c.item()) return go('cancellations', { free: 1, period: P || 'this_month' }, null, 0.92, { whole: true, exact: true, heard: ['lost', 'mot:lost', 'profit', 'mot:profit', 'cost', 'mot:cost', 'cancel', 'mot:cancel', 'expense', 'mot:expense'] });
  if (FEE.test(s0) || (APP.test(s0) && TAKES.test(s0) && c.has('howmuch') && !c.has('sale'))) return go('profit', { free: 1, period: P || 'last_month', cost: 'commissions' }, 'fees', 0.92, app && app !== 'delivery' ? { ...more, about: { app } } : more);
  return null;
}
