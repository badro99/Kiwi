/* Kiwi AI · ce que Kiwi ne sait pas calculer d'un coup : il le reconnaît, et laisse l'IA répondre.
 *
 *   « tickets avec un seul hijab », « au moins 3 articles »    aucun outil ne compte les articles d'un ticket
 *   « ticket moyen par personne », « additions partagées »      la caisse ne garde pas le nombre de convives
 *   « dernier changement de prix de la ceinture »              le prix d'avant n'est pas gardé
 *   « taxe de propreté », « déclaration annuelle »             pas dans nos règles vérifiées
 *
 * Répondre par le chiffre voisin, avec assurance, est pire que de passer la main. */
import { motif as M } from './norm.mjs';

const TK = '(?:tickets?|receipts?|commandes?|orders?|additions?)', AT = '(?:تيكي\\S*|تذاكر|تذكره|تذكرات|فواتير|طلبات)';
const ONEINTICKET = M(`${TK} (?:\\S+ ){0,3}(?:seulement|uniquement|juste|only|just|un seul|une seule|ghir|ghi) (?:\\S+ ){0,2}(?:une?|one|1|wa7da?|articles?|items?|piece)|${TK} (?:a|de|d|with|b) (?:un|une|one|1) (?:seul|seule|only|single)? ?(?:articles?|items?|pieces?)|(?:articles?|items?|pieces?) (?:par|per|f|in|a) (?:l |le |the |each |every |chaque )?${TK}|(?:at least|au moins|plus de|more than|minimum) \\d+ (?:articles?|items?|pieces?)`, `${AT} (?:\\S+ ){0,3}(?:غير|فقط) (?:\\S+ ){0,2}(?:قطعه|وحده|واحد|واحده|حاجه|منتج)`);
const SPLIT = M('split (?:bills?|checks?|payments?|tickets?)|(?:bills?|checks?|payments?) split|(?:additions?|notes?|tickets?|paiements?) (?:partage\\w*|divise\\w*|separe\\w*|splitte\\w*)', '');
const HEAD = M('(?:per|a|each) (?:person|head|guest|cover|diner)|par (?:personne|tete|couvert|convive)|(?:l|f|b) (?:kol |koll )?(?:wa7ed|we7da|ras)', '(?:لكل|للـ?|ل) ?(?:شخص|واحد|راس|زبون الواحد)|للشخص|للواحد');
const TWICE = M('duplicat\\w*|doublons?|(?:en|deux|2) (?:double|fois la meme\\w*)|paid twice|pay\\w* (?:2|deux) fois|mkerr?\\w*|m3awd\\w*', 'مكرر\\S*|معاود\\S*|مرتين');
const OTHERTAX = M('taxes? (?:de |d |sur (?:la |l )?)?(?:proprete|edilite|services? communa\\w*|professionnelle|habitation|enseigne|terrasse|debits? de boissons?)|(?:tsc|patente|cleanliness tax|business tax)|(?:declaration|bilan|liasse) (?:fiscale )?(?:annuel\\w*|de fin d annee)|declaration (?:de l |l |de |du )?(?:is|impot sur (?:les )?societes)|(?:corporat\\w*|company) (?:income )?tax\\w*|impots? sur (?:les )?(?:societes?|benefices? des societes)|(?:acomptes?|tranches?|solde) (?:de |d |du |l )*(?:is|impots?)|annual (?:tax )?(?:return|filing|declaration)|yearly (?:tax )?(?:return|declaration)', '(?:ال)?(?:تصريح|اقرار) (?:\\S+ )?(?:ال)?سنوي\\S*|(?:ال)?ضريبه (?:ال)?نظافه|(?:ال)?نظافه (?:ال)?ضريبه|(?:ال)?باطنطا|ضريبه (?:الخدمات|المهنيه)');
const PRICEPAST = M('(?:last|latest|previous) price (?:change|update|increase|drop)|price (?:history|changes)|(?:derniere?s?|historique) (?:\\S+ ){0,2}(?:changements?|modifications?|hausses?|augmentations?|baisses?|des prix|du prix|de prix) ?(?:de |du |des )?(?:prix|tarifs?)?|(?:when|quand|imta|fo9ach) (?:\\S+ ){0,4}(?:change\\w*|bed+el\\w*|tbed+el\\w*) (?:\\S+ ){0,2}(?:prix|price|taman|tamane)', '(?:اخر|تاريخ) (?:\\S+ ){0,2}(?:تغيير|تعديل|زياده|مره) (?:\\S+ ){0,3}(?:سعر|ثمن|تمن|اسعار)');
const RAW = M('(?:prix|price|cost|cout|taman|tamane) (?:\\S+ ){0,3}(?:metres?|meters?|mitr\\w*|en grains?|beans)|(?:metre|meter|mitr) (?:de |d |of )?(?:soie|silk|tissu|fabric|coton|cotton)', '(?:سعر|ثمن|تمن|بشحال) (?:\\S+ ){0,3}(?:متر|المتر|ميترو|بالحبوب|حبوب)'), YIELD = M('(?:ch7al|chhal|combien|how many) (?:\\S+ ){0,4}(?:kass|kissan|verres?|glass\\w*|cups?|tasses?|portions?|plats?) (?:\\S+ ){0,2}(?:f|fi|par|per|dans|in|from|avec|with|men|mn) (?:un |une |le |l |a |one |1 )?(?:kilo|kg|litre|liter|sac|carton)', '(?:شحال|كم) (?:\\S+ ){0,4}(?:كاس|كيسان|كوب|اكواب|حصه|طبق) (?:\\S+ ){0,2}(?:ف|في|من) ?(?:ال)?(?:كيلو|كغ|ليتر|لتر)');
const HERE = M('presences?|attendance|l?7o?dou?r|pointages?|feuille de presence', '(?:ال)?حضور');
const AFTERTAX = M('(?:apres|after|men be3d|mor|mora) (?:les |the |l )?(?:impots?|tax(?:es)?|daribas?|dara2ib)|net d impots?', '(?:بعد|من بعد|مور) (?:ال)?(?:ضريبه|ضرائب|ضراءب|ضرايب)');
const TRANSFER = M('virements?|(?:bank |wire )?transfers?|transferts?|virman\\w*', '(?:ال)?(?:فيرمون|فيرمان|فيرما)\\S*|(?:ال)?(?:تحويل|حواله|تحويلات)\\S*');
const GROSS = M('gross|brute?s?', '(?:ال)?خام|(?:ال)?اجمالي (?:ال)?(?:رواتب|اجور)'), SPLITCOST = M('breakdown|decompos\\w*|detail\\w* (?:du |des |de )?cou?ts?|cost detail\\w*', 'تفصيل\\S*|تفاصيل'), SLEEPSIZE = M('(?:sleeping|dead|slow) sizes?|(?:tailles?|sizes?) (?:qui )?(?:dorm\\w*|sleeping|not selling|invendu\\w*)', '(?:مقاسات|قياسات|طايات) (?:ناعسه|نايمه|راكده|واقفه)');
const BESTONE = M('(?:meilleure?|plus (?:gros|grand|beau)|pire|best|biggest|worst|a7san|a7sen) (?:sunday|monday|tuesday|wednesday|thursday|friday|saturday|dimanche|lundi|mardi|mercredi|jeudi|vendredi|samedi|week ?end|mois de (?!l |notre |mon )\\w+)', '(?:افضل|احسن|اسوا|اكبر) (?:احد|اثنين|ثلاثاء|اربعاء|خميس|جمعه|سبت)');
const VIP = M('vips?', '(?:ال)?(?:vip|مميزين)'), PAIDUP = M('(?:a|ont|have|has|did) (?:\\S+ )?(?:paye\\w*|paid|pay|regle\\w*)|khl+[ea]?s\\w*', 'خلص\\S*|دفع\\S*|ادي'), CARDCASH = M('cartes?|cards?|cash|especes?|liquide|tpe|cb', '(?:ال|ب|بال)?(?:كارط|بطاقه|كاش|نقد\\S*)');
const FEAST = M('reveillon(?! (?:de |du |d |de la )?(?:noel|nouvel an|jour de l an|l an|saint))', ''), ASONE = M('ensemble|together|as (?:one|a) (?:set|pack|bundle|offer|deal)|en (?:lot|pack|ensemble)|b ?jouj b', '(?:ك|في |ف )?(?:عرض|باك|مجموعه) واحد\\S*|مجموعين|بجوج'), PRICEOF = / (?:marge (?:nette |brute )?(?:de|du|des|sur|d)|margin (?:on|of|for)|هامش (?:ال)?ربح|(?:ال)?مارج (?:ديال|د|ف)) (?:le |la |les |l |the |my |mon |ma )?/;
const MOMENT = M('ftour|lftour|petit ?dej\\w*|breakfast|lunch|dejeuner|diner|dinner|ghda|l3cha', '(?:ال)?(?:فطور|غدا|غداء|عشا|عشاء)');

const CHEQUEW = / (?:cheques?|checks?|chiks?|chicks?|(?:ال)?شيك|(?:ال)?شيكات)(?= )/, MORETHANR = / (?:kter|ktar|more|plus|better|mieux|less|moins|worse|9ell|اكثر|كتر|احسن|اقل|قل) (?:\S+ )?(?:mn|men|que|than|من) (?:\S+ )?(?:ramadan|rmdan|رمضان)/, COMPARED = / (?:compar\S*|vs|versus|قارن\S*|مقارنه|m9arna\S*|9aren) /, LASTONE = / (?:last|dernier|akher|akhir|اخر) (?:cheque|check|chik|chick|شيك) /;
export function beyond(r, c, prev) {
  const { has, say } = c, L = r.calls || [], k = L[0], a = (k && k.args) || {}, n = k && k.name, one = L.length === 1, arg = (x) => L.some((y) => (y.args || {})[x] != null), money = /^(?:sales|expenses|owed|profit|forecast)$/.test(n || '');
  if (!k || r.decided || n === 'how_to') return null;
  if (money && (say(ONEINTICKET) || say(SPLIT) || say(HEAD) && !arg('about'))) return 'ticket';
  if (/^(?:expenses|owed|cheques|supplier_prices)$/.test(n) && say(TWICE)) return 'twice';
  if (n === 'taxes' && (say(OTHERTAX) || /(?:^|\s)(?:l['’ ]\s?)?IS(?=\s|\?|$)/.test(c.raw || '') && !has('vat', 'cnss'))) return 'tax'; if (/^(?:taxes|profit)$/.test(n) && say(AFTERTAX)) return 'after_tax';
  if (/^(?:item|sales|supplier_prices|stock)$/.test(n) && (say(PRICEPAST) || say(RAW) || say(YIELD))) return 'past_price';
  if (n === 'shop_info' && a.what === 'hours' && say(HERE)) return 'presence';
  if (n === 'cheques' && say(TRANSFER)) return 'transfer'; if (n === 'file' && CHEQUEW.test(` ${c.s0} `)) return 'file';
  if (n === 'team' && say(GROSS) && r.focus !== 'gross') return 'gross'; if (n === 'item' && r.focus === 'cost' && say(SPLITCOST)) return 'breakdown'; if (n === 'stock' && a.item && say(SLEEPSIZE)) return 'sizes';
  if (n === 'sales' && BESTONE.test(` ${c.s0} `) && a.by !== 'weekday' && a.by !== 'day') return 'best_one';
  if (n === 'customers' && (a.what === 'lost' && say(VIP) || r.focus === 'visit' && say(PAIDUP))) return 'client';
  if (n === 'sales' && r.focus === 'tips' && say(CARDCASH)) return 'tips'; if (n === 'sales' && r.focus === 'refunds' && (c.item() || c.cat()) && !arg('item') && !arg('category')) return 'refunds';
  if (n === 'why_changed' && (c.item() || c.cat() || c.hours || say(MOMENT))) return 'why';
  if (n === 'forecast' && say(FEAST)) return 'feast'; if (a.compare === 'before_ramadan' && MORETHANR.test(` ${c.s0} `)) return 'ramadan';
  /* « le prix du fromage comparé à la dernière facture », « le dernier chèque » : pas gardé tel quel */
  if (n === 'supplier_prices' && (has('compare') || COMPARED.test(` ${c.s0} `))) return 'compare'; if (n === 'cheques' && LASTONE.test(` ${c.s0} `)) return 'last_one';
  /* « on ouvre le 1er janvier ? » : un jour férié précis, pas le jour le plus calme de la semaine */
  if (n === 'sales' && r.focus === 'open_day' && /\d/.test(c.s0)) return 'one_day';
  /* « bénéfice sur 20 pulls » : une quantité, pas un but */
  if (n === 'item' && a.target_margin != null && / (?:sur|pour|on|for|3la|على) \d+ (?!%|dh|mad|pour)\S/.test(` ${c.s0} `)) return 'quantity';
  /* « la soie avec le hijab, en une offre » : deux articles, un seul compté */
  if (one && n === 'item' && say(ASONE)) return 'bundle';
  /* « هامش ربح ... » suivi d'un mot inconnu : la marge d'un article, pas celle de la boutique */
  if (one && /^(?:profit|margin_trend)$/.test(n) && !prev) { const m = PRICEOF.exec(` ${c.s0} `), w = m && ` ${c.s0} `.slice(m.index + m[0].length).split(' ')[0]; if (w && w.length > 3 && (r.odd || []).includes(w)) return 'stranger'; }
  return null;
}
