/* Kiwi AI · « à combien je vends le tajine ? », « quel prix mettre ? », « ça me coûte 25, je le vends à combien ? » : un prix à choisir, pas des ventes à compter. */
import { motif as M, norm } from './norm.mjs';

const ICAN = '(?:(?:est ce qu(?:e|il) )?(?:je|on|nous|il|tu me conseilles?|vous me conseillez|conseilles?) )?(?:(?:le|la|les|en|y) )?(?:(?:dois|devrais|devons|peux|pourrais|pouvons|peut|doit|devrait|vais|faut il|faudrait|de) )?(?:(?:le|la|les) )?';
/* On cherche un prix. « à combien je vends » : celui d'aujourd'hui suffit. */
const SEEK = M(`(?:a|pour) (?:combien|cb) ${ICAN}(?:vendre|mettre|facturer|fixer|afficher|proposer)|(?:combien|cb) ${ICAN}(?:vendre|facturer|faire payer)|(?:a )?quels? (?:bon |juste |meilleur )?(?:prix|tarifs?)(?: de vente)? (?:${ICAN}(?:vendre|mettre|fixer|appliquer|afficher|donner|proposer)|conseilles?|faut il|serait|pour)|(?:bon|juste|meilleur) prix (?:pour|de|du|a)|(?:how much|what) (?:price )?(?:should|can|could|do i have to|must|shall) (?:i|we) (?:sell|charge|price|ask|set)|(?:vends?|vendre|vendrais|mets|mettre) (?:a|pour) (?:combien|quel prix)|nbi3\\w* b ?(?:ch7al|chhal)|sell (?:it|them|this) (?:for|at) (?:how much|what)|(?:what|which) (?:price|should be the price)(?: is)? (?:should|to|for|right|fair)|(?:right|best|good|fair) price (?:for|of|to)|how (?:should i|to|do i) price|price (?:it|this) at|(?:b ?)?(?:ch7al|chhal) (?:kh[ae]ss\\w* |n9der |ymken lia |ghadi )?(?:nbi3\\w*|ndir\\w*|n7ett?\\w*)|chmen (?:prix|taman) (?:ndir|n7ett|nbi3)\\w*`, '(?:ب?شحال|بكم|بكام|باي ثمن|باي سعر|شمن ثمن|اي ثمن|اي سعر) (?:خاصني |نقدر |يمكن ليا |يجب ان |علي ان |ينبغي ان |غادي )?(?:نبيع\\S*|ابيع\\S*|ندير\\S*|نحط\\S*|اضع\\S*)|(?:نبيع|ابيع)\\S* (?:بشحال|بكم|باي ثمن)|الثمن (?:المناسب|المزيان|الصحيح)|السعر (?:المناسب|الصحيح)');
const NOW = M(`(?:a|pour) (?:combien|cb) (?:est ce que )?(?:je|on|nous) (?:le |la |les )?(?:vends?|vendons|facture)|(?:je|on|nous) (?:le |la |les )?(?:vends?|vendons) (?:a )?(?:combien|cb)(?! (?:de|d|des) )|how much do (?:i|we) (?:sell|charge)(?: \\S+){0,4} for|b ?(?:ch7al|chhal) (?:kanbi3|katbi3)\\w*`, '(?:بشحال|بكم) (?:كنبيع|تباع|كتباع|يباع|كيتباع)\\S*');
/* Ce que ça coûte : « qui me coûte 25 », « acheté 120 », « je l'achète à 120 ». */
const COSTS = M('(?:coute\\w*|revient|achete\\w*|achat|paye\\w*|cost\\w*|buy|bought|paid|kay?t9am\\w*|t9am\\w*|chrit\\w*|kanchri\\w*|kaysewa)(?: \\S+){0,3} (\\d+(?:\\.\\d+)?)|(\\d+(?:\\.\\d+)?)(?: dh)?(?: \\S+){0,2} (?:de cout|d achat|cost|to buy)', '(?:يكلف\\S*|كلف\\S*|كيتقام|كتقام|تقام\\S*|شريت\\S*|كنشري\\S*|اشتري\\S*|اشتريت\\S*)(?: \\S+){0,3} ب?(\\d+(?:\\.\\d+)?)');
/* Ce qu'on veut garder : « pour gagner 40 », « je veux garder 60 % ». */
const KEEPS = M('gagn\\w*|garder?|marge|benefice|laisse\\w*|keep\\w*|make|earn\\w*|margin|profit|nrbe?7\\w*|nrb7\\w*|terbe7|yb9a|lma?rge', 'نربح\\S*|اربح\\S*|تربح|يبقي|هامش|الربح|ربح');
const AT = M('(?:a|to|at|for|b|l) \\d+(?:\\.\\d+)?', '(?:ب|ل) ?\\d+(?:\\.\\d+)?');
const SOLD = M('vendu\\w*|ventes?|sold|sales|bi3t|be3t|b3t', 'بعت|بعنا|مبيعات\\S*');
/* « … et je le vends 200 » */
const GAP = '(?: (?!pour |afin |to |bach |باش |لكي |ل(?:ا|ن)ربح|gagner |make )\\S+)', SELLS = M(`(?:re)?(?:vends?|vendre|vendais|vendons|vendu|sell|selling|sold)${GAP}{0,3}? (\\d+(?:\\.\\d+)?)|(?:ka)?nbi3\\w*${GAP}{0,2}? (\\d+(?:\\.\\d+)?)`, `(?:نبيع|كنبيع|ابيع|بعت)\\S*${GAP}{0,2}? ب?(\\d+(?:\\.\\d+)?)`);
/* « combien de tajines je dois vendre pour gagner 5 000 ? » : un nombre à vendre, pas un prix. */
const MANY = M('(?:combien|cb) (?:de|d) .{0,30}(?:vendre|vends)|(?:combien|cb) .{0,16}(?:vendre|vends) (?:de|d|des)|how many|(?:ch7al|chhal) (?:men|mn|d)', 'كم من|شحال من|شحال ديال|كم عدد|كم \\S+(?: \\S+){0,2} (?:يجب|خاصني|علي|احتاج)');
/* « شحال نبيع القهوة باش نربح 5 دراهم » : cinq dirhams, c'est le gain d'une vente ; cinq mille, c'est combien en vendre. */
const HOWSELL = M('(?:ch7al|chhal) (?:kh[ae]ssni |lazem |ghadi )?nbi3\\w*', '(?:شحال|كم) (?:خاصني |يجب ان |علي ان |لازم )?(?:نبيع|ابيع)\\S*');
/* « à combien j'achète le poulet ? », « prix d'achat du lait » : ce qu'on paie au fournisseur. */
export const BUYS = M('(?:combien|cb|quel prix|a combien|how much) .{0,24}(?:achetons|achete|achetes|achetez|paye|paie|paies|payons|payez)(?! (?:mon|ma|mes|le loyer))|(?:prix|cout|tarif) d achat|(?:j |je |on |nous )(?:l |la |le |les )?(?:achete|paye|paie|paies|payons|achetons) .{0,28}(?:combien|quel prix)|(?:how much|what) (?:do|am|are) (?:i|we) (?:pay|paying|buy|buying)(?! (?:a|per|every|each) )|(?:buying|purchase|cost) price|b ?(?:ch7al|chhal) (?:kanchr\\w*|kan?chri\\w*|kanakhod\\w*|kanakhd\\w*|katchri\\w*)|taman dyal (?:chra|lachat)', '(?:بشحال|بكم|باي ثمن) (?:كنشري|كناخد|كتشري|اشتري|نشتري|تشتري)\\S*|(?:ثمن|سعر) (?:ال)?شرا\\S*');
/* « combien j'ai payé à la Lydec ? » : on paie quelqu'un, pas une marchandise. */
const TOWHOM = M('(?:paye|paie|paies|payons|payez|verse|regle) (?:deja )?(?:a|au|aux|chez)|(?:pay|paid|paying) to|(?:kankhelles|khellest|khellesna|khlest) (?:l|3end)', '(?:خلصت|كنخلص|دفعت|ادفع|خلصنا) (?:ل|لل|عند)\\S+');
/* « combien j'ai acheté de poulet ce mois ? » : une quantité et son prix. */
const BOUGHTN = M('(?:combien|cb|quelle quantite) .{0,24}(?:ai|avons|a) (?:deja )?achete|how (?:much|many) .{0,24}(?:bought|(?:did|have) (?:i|we) (?:buy|bought|purchase|purchased))|(?:ch7al|chhal) (?:chrit|chrina|men .{0,20}chrit)\\w*', '(?:شحال|كم) .{0,20}(?:شريت|شرينا|اشتريت|اشترينا)');
const /** @type {any} */ first = (m) => (m ? Number(m.slice(1).find((x) => x != null)) : null);
/* « prix du poulet » : le poulet du fournisseur, pas le tajine au poulet. « prix du couscous » : le plat, pas les légumes pour couscous. */
const leads = (x) => !!x && x.said.length > 0 && norm(x.names[0]).trim().startsWith(x.said[0]);

/* « un plat qui me coûte 25 », « une robe », « شي حاجة » : une autre chose, même juste après la fiche du tajine. « ça », « le » : la même. */
const ANEW = M('(?:un|une) (?:autre )?(?!prix|tarif|peu|vente|seul)\\S+|quelque chose|autre chose|an? (?:new |other )?(?:dish|item|product|thing|bag|dress)|something|chi (?:7aja|haja|plat|produit)|(?:wa7ed|wahd) l\\S+', '(?:شي|واحد) \\S+|(?:طبق|منتج|صنف|منتوج|سلعه|شيء) (?:يكلف|كيتقام|كيكلف|كلف)\\S*');
/* « le tajine est assez cher ? », « is my tea too cheap? », « واش غالي بزاف » : le prix est-il bon ? */
const DEAR = M('(?:assez|trop|pas assez|vraiment) (?:chers?|cheres?|bas|eleves?|donne|bon marche)|(?:too|expensive|cheap|dear|high|low) (?:cheap|expensive|low|high|dear|enough)|(?:underpriced|overpriced|pas cher)|(?:ghali\\w*|rkhis\\w*) (?:bezzaf|bzaf|3la)', '(?:غالي|غاليه|رخيص|رخيصه|مرتفع|منخفض) (?:بزاف|جدا|كثيرا|علي)');
export const seeksPrice = (c) => c.say(SEEK) || c.say(HOWSELL) || c.say(NOW);
export const costSaid = (c) => first(COSTS.exec(c.rest)) > 0;
/* Avant « combien je dépense pour… » : le prix d'un ingrédient se dit au kilo, pas à l'année. */
export function atSupplier(c, go) {
  const { has, say, flags, P, dh, pc } = c, ing = c.ingredient(); if (!ing || c.iff || dh.length || pc.length || flags.perDay || flags.perWeek || flags.perMonth || flags.perYear || has('left', 'missing', 'team', 'client', 'bill', 'debt', 'compare', 'supplier')) return null;
  if (say(BOUGHTN)) return go('supplier_prices', { item: ing.names[0], period: P || 'this_month' }, 'bought', 0.9);
  return say(BUYS) && !say(MANY) && (!P || P === 'today') ? go('supplier_prices', { item: ing.names[0] }, 'paid', 0.9) : null;
}
export function pricingOf(c, go, /** @type {any} */ { it, cup, before: last, pa = {}, held, other = () => null }) {
  const { has, say, flags, P, pc, dh, any } = c, seek = say(SEEK), now = say(NOW), ing = c.ingredient(), keeps = say(KEEPS);
  const /** @type {any} */ paid = first(COSTS.exec(c.rest)), rest = paid == null ? c.rest : c.rest.replace(COSTS, ' '), /** @type {any} */ price = first(SELLS.exec(rest)), nums = [...new Set([...dh, ...any])].filter((x) => x > 0 && x !== paid && x !== price && !pc.some((y) => y.v === x));
  if (it && say(DEAR) && (!ing || it.full) && !dh.length && !pc.length && !c.iff && !has('team', 'salary', 'supplier', 'expense', 'bill', 'client', 'sale', 'vat', 'tax')) return go('item', { free: 1, item: it.names[0], advice: true }, 'advice', 0.9);
  const beat = flags.perDay || flags.perWeek || flags.perMonth || flags.perYear, buys = say(BUYS);
  if (!beat && !c.iff && !dh.length && !pc.length && !any.length && (!P || P === 'today') && !has('left', 'missing', 'team', 'client', 'bill', 'debt', 'compare', 'supplier') && !say(MANY) && (buys || !has('sale', 'stock', 'order', 'margin', 'profit'))) {
    if (ing && (buys || leads(ing) && !leads(it) && !(it && it.said.length > ing.said.length) && (has('price', 'cost', 'up', 'down') || seek))) return go('supplier_prices', { item: ing.names[0] }, 'paid', 0.9);
    if (it && buys && /^(?:eau|water|lma|الماء|الما)$/.test(it.said.join(' '))) return go('expenses', { about: 'eau', period: 'last_6_months' }, 'per_month', 0.88);   // la facture d'eau, pas la bouteille
    if (it && buys) return go('item', { item: it.names[0] }, 'cost', 0.88);
    if (buys && !it && !ing) { const w = other(), s = c.supplier && c.supplier(); if (w) return say(TOWHOM) ? go('expenses', { free: 1, supplier: s && s.names.length ? s.names[0] : w, period: P || 'this_year' }, null, 0.86) : go('supplier_prices', { free: 1, item: w }, 'paid', 0.86); }
  }
  if (it && keeps && (say(MANY) || say(HOWSELL)) && nums.length === 1 && nums[0] >= 50 && !c.iff && !has('did', 'team', 'client')) return go('item', { item: it.names[0], earn: nums[0] }, 'how_many', 0.9);
  if (flags.perDay || flags.perWeek || flags.perMonth || flags.perYear || say(MANY) || has('discount', 'promo', 'up', 'lower', 'vat', 'tax', 'salary', 'hire', 'client', 'goal') || /yesterday|today|last_|this_/.test(P || '') && say(SOLD) || leads(ing) && !leads(it)) return null;
  const aim = !keeps ? {} : pc.length ? { target_margin_pct: pc[0].v } : nums.length === 1 ? { target_margin: nums[0] } : {}, aims = Object.keys(aim).length > 0, name = it ? it.names[0] : null, cost = paid > 0 ? { cost: paid } : {}, fresh = pa.item === 'new', before = paid > 0 && say(ANEW) ? null : last, was = held ? held.price : null;
  /* La suite d'une fiche ou d'un prix cherché : « et pour gagner 20 ? », « et si ça me coûte 30 ? ». */
  if (!name && before) {
    if (paid > 0 && !price) return go('item', fresh ? { item: 'new', price: pa.price, target_margin: pa.target_margin, target_margin_pct: pa.target_margin_pct, ...cost, ...aim } : { item: before, ...cost, ...aim }, fresh || aims ? 'advice' : null, 0.88);
    if (!paid && !aims && nums.length === 1 && !pc.length && (fresh || say(AT)) && !(nums[0] < (was || 0) * 0.3 || nums[0] > (was || Infinity) * 4)) return go('item', fresh ? { item: 'new', cost: pa.cost, price: nums[0] } : { item: before, price: nums[0] }, fresh ? 'advice' : null, 0.88);
    if (!paid && (aims || seek && !nums.length) && !(aim.target_margin > (was || 0) * 3)) return go('item', { ...(fresh ? { item: 'new', cost: pa.cost } : { item: before }), ...(aims ? aim : { advice: true }) }, 'advice', 0.88);
  }
  /* Acheté tant, vendu tant : ce qui reste. */
  if (paid > 0 && price > 0 && !name && !has('stock', 'expense')) return go('item', { free: 1, item: 'new', ...cost, price }, 'advice', 0.9);
  /* Le coût est dit, l'article n'est pas à la carte : un prix pour une chose nouvelle. */
  if (!name && paid > 0 && (seek || now || aims || has('price') && has('which', 'howmuch', 'advice'))) return go('item', { free: 1, item: 'new', ...cost, ...aim }, 'advice', 0.88);
  if (!name && seek && !paid && !nums.length && !has('worthshop', 'sale')) { const w = other(); if (w) return go('item', { free: 1, item: w }, 'advice', 0.86); }
  if (!name || has('worthshop') && !aims && !cup) return null;
  if (aims && (seek || now || say(HOWSELL) || !has('sale', 'did', 'units', 'ticket', 'stock', 'expense'))) return go('item', { item: name, ...cost, ...aim }, 'advice', 0.9);
  if (nums.length || pc.length || price > 0) return null;
  return seek ? go('item', { item: name, ...cost, advice: true }, 'advice', 0.9) : now ? go('item', { item: name }, 'price', 0.9) : null;
}
