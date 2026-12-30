/* Kiwi AI · la maison, en une phrase : « qui arrive souvent en retard ? », « si le loyer passe à 16 000 ? », « combien d'impôt si je
 * vends 30 000 ? », « la TVA récupérée sur l'électricité », « quelle couleur part le mieux ? », « ma saison la plus forte ».
 * Même contrat que everyday.mjs et counter.mjs : null quand la phrase n'a aucune de ces tournures. */
import { motif as M } from './norm.mjs';
import { truly } from './used.mjs';
import { spentOn } from '../spent-on.mjs';
import { EXTRAH, PAYS } from './plain.mjs';
import { STUCK } from './size.mjs';

/* ── les retards, les absences ── */
const LATEW = M('en retard|retards?|retardataires?|late(?:ness)?|lately late|tardy|tardiness|ponctuel\\w*|ponctualite|punctual\\w*|on time|a l heure|m3ett?e?l\\w*|me3t?t?el\\w*|m3tl\\w*|t3e?tt?e?l\\w*|(?:kay|kat|y|t)t?3e?tt?e?l\\w*', '(?:ال)?(?:معطل|متاخر|تعطل|تاخر|تعطيل|تاخير|كيتعطل|كتتعطل|يتاخر|تتاخر|يتعطل)\\S*|في الوقت');
const AWAY = M('absent\\w*|absences?|absenteeism|(?:pas|jamais) venue?s?|n est pas la|(?:didn|did not|haven|hasn) ?t? (?:come(?! back)|show(?: up)?|turn up)(?: to work)?|no ?shows?|missed (?:work|a shift|their shift|his shift|her shift)|ghab\\w*|ghayeb\\w*|ghaybin|ghayba|ma ?ja(?:wch|ch|tch|ouch)|makaynch|ma ?kan(?:ch|tch|ouch)', '(?:ال)?(?:غاب|غايب|غائب|غياب|تغيب|متغيب)\\S*|ما ?(?:جاش|جاتش|جاوش)|لم (?:يحضر|يات|ياتي)\\S*');
const SOMEB = M('qui|who|quelqu un|personne|anyone|anybody|someone|somebody|everyone|nobody|chkoun|chkon|chi 7ed|chi wa7ed|7ta wa7ed', 'شكون|من(?= )|شي حد|شي واحد|احد|حتي واحد'), OFTEN = M('souvent|toujours|tout le temps|d habitude|regulierement|frequemment|often|always|usually|all the time|regularly|keeps?|dima|bzaf|ch7al (?:dyal|men|d) ?(?:lmerrat|merra|lmarat)', 'ديما|دائما|غالبا|بزاف|كثيرا|شحال (?:من|د|ديال) ?(?:مره|مرات)|كم مره'), TIMES = M('combien de (?:fois|retards?|minutes?|jours?|absences?)|how (?:many times|often|late|many days)|ch7al (?:men|dyal|d) (?:merra|retards?|nhar)', '(?:شحال|كم) (?:من |ديال |د )?(?:مره|تاخير|تعطيله|نهار|يوم|غياب)'), GOTHERE = M('a l heure|on time|ponctuel\\w*|punctual\\w*', 'في الوقت');

/* ── une charge qui bouge ── */
const AL = '(?:ال|لل|بال|فال|ل|ب|ف|و|وال)?', COSTS = [
  ['rent', M('loyers?|bail|rent|lease|l?kra', `${AL}(?:كرا|كراء|ايجار)|السومه الكرائيه`)], ['energy', M('electricite|electricity|courant|power bill|d?dd?ow|l?d?daw', `${AL}(?:ضو|كهربا|كهرباء)`)], ['utilities', M('eau|water|gaz|gas|lbota', `${AL}(?:ماء|غاز|بوطه)`)],
  ['telecom', M('internet|wifi|fibre|telephone|forfait', `${AL}(?:انترنت|انترنيت|ويفي|هاتف|تيليفون)`)], ['insurance', M('l?assurances?|insurance', `${AL}(?:تامين|لاصورونص)`)], ['accounting', M('comptables?|fiduciaires?|accountants?|accounting|l?ko[mn]tabl\\w*', `${AL}(?:محاسب|كونطابل|كونتابل)`)],
  ['software', M('logiciels?|software', '(?!)')], ['cleaning', M('menage|femme de menage|nettoyage|cleaning|cleaners?|mnagha?', `${AL}(?:تنظيف|منظفه)`)], ['marketing', M('pub|pubs|publicites?|marketing|ads?|advert\\w*|sponsor\\w*|l?ich?har', `${AL}(?:اشهار|اعلان|اعلانات|تسويق|بوبليسيتي)`)],
];
/* La charge dont une phrase parle : « le loyer représente combien de mes ventes ? » (read/mend.mjs). */
export const costIn = (text) => (/** @type {[string, RegExp][]} */ (COSTS).find(([, re]) => re.test(` ${text} `)) || [])[0] || null;
const GOWN = M('dimin\\w*|baiss\\w*|descen\\w*|redui\\w*|moins cher|reduc\\w*|drops?|dropped|falls?|fell|lower\\w*|cut|cuts|down|less|de moins|en moins|n9e?s\\w*|ne9so\\w*|hbe?t\\w*|t?i?hbet', '(?:ي|ت|كي|كت|ن|كن)?(?:نقص|هبط|انخفض|نخفض|خفض|قلل)\\S*|اقل'), GOUP = M('augment\\w*|mont\\w*|hauss\\w*|plus cher|grimp\\w*|rises?|rose|raises?|raised|increas\\w*|goes up|went up|go up|gone up|up|more|de plus|en plus|zad|zadt?|ytzad|tzad|yzid|izid|tle?3|ytle?3|itle3|tel3at|zado\\w*', '(?:ي|ت|كي|كت|ن|كن)?(?:زاد|زيد|طلع|ارتفع|رتفع|زادو|زادوا)\\S*|زياده|زايد\\S*|اكثر');
const BECOMES = M('pass(?:e|ait|er|era|ee?)|devien\\w*|serait|etait|vaut|becomes?|became|is now|was|were|is|goes to|went to|coute\\w*|costs?|wlla|wella\\w*|ywelli|iwelli|wlat|rje3\\w*|yrje3|kan|kant', '(?:ي|ت)?(?:ولا|ولات|ولي|ولي|رجع|رجعات|صار|صارت|يصبح|اصبح|كان|كانت)\\S*'), TAKES = M('(?:je |on |nous |i |we )?(?:prends?|prenais|prenons|prendre|paye|payais|payer|mets|mettais|ajoute|ajoutais|depense|depensais|take|took|get|got|pay|paid|add|added|spend|spent|hire|drt|dert|ndir|nakhod|nakhed|kh?dit|zdt|nzid|khellest|nkhelles|sreft|nseref)', '(?:درت|ندير|ناخد|ناخذ|اخذت|خديت|زدت|نزيد|خلصت|نخلص|صرفت|نصرف|دفعت|ادفع|اخصص)');
const TO = M('(?:a|to|l|at|now|maintenant|daba) \\d+(?:\\.\\d+)?', '(?:ل|الي|حتي|دابا|الان) ?\\d+(?:\\.\\d+)?'), BY = M('(?:de|d|by) \\d+(?:\\.\\d+)?|\\d+(?:\\.\\d+)? (?:dh )?(?:de plus|en plus|de moins|en moins|more|less|extra|zayd\\w*)|[+] ?\\d+', '\\d+(?:\\.\\d+)? (?:dh )?(?:زياده|زايد\\S*|اضافيه?|اكثر|اقل)'), FIXIT = M('change\\w* (?:ca|le|la|it|that)|modifi\\w*|mets? (?:a jour|le a jour|la a jour)|update|corrig\\w*|fix it|set it|enregistre\\w*|note\\w*|bedd?e?l\\w*|segg?em\\w*', '(?:بدل|صحح|حدث|سجل|قيد|عدل)\\S*|غير(?:و|ه|ها|ي)');

/* ── l'impôt, la TVA, sur un montant ou sur une chose ── */
const SELL = M('(?:je |on |nous |i |we |if i |si je )?(?:vends?|vendais|vendons|vendre|sell|sold|selling|encaisse\\w*|facture|fais|fait|faisais|make|made|earn|realise\\w*|gagne\\w*|be3t|b3t|bi3t|nbi3\\w*|kanbi3\\w*|dkhe?lt|dert|drt|ndir|jbt|jebt)|ventes?|sales|chiffre d affaires?|ca|c a|turnover|revenue|lmabi3at|bi3', '(?:بعت|نبيع|كنبيع|ابيع|دخلت|دخلنا|درت|ندير|حققت|احقق|كسبت)\\S*|(?:ال)?(?:مبيعات|بيع|رقم المعاملات)|بمبيعات');
const ONIT = M('sur|on|for|pour|de|du|des|from|3la|dyal|d|mn|men|f', 'علي|ديال|من|عن|في|ف|د'), ISIT = M('est ce que|puis je|peut on|je peux|on peut|can i|can we|may i|do i|is|wach|wash|ne?9der|nqder|deductible', 'واش|هل|يمكن\\S*|نقدر|اقدر'), VATTY = /^(?:tva|vat|t|v|a|tba|ltva|latva|taxe?s?|impots?|recup\S*|dedu\S*|deduct\S*|back|get|القيمه|المضافه|التيفيا|تيفيا|ضريبه\S*|الضريبه\S*)$/;
/* Ce que ces cases-là coûtent n'a pas de TVA à soi : un salaire, une cotisation, un impôt. */
const NOVAT = new Set(['other', 'taxes', 'staff', 'social', 'personal', 'loan', 'salary', 'supplier']);

/* ── les couleurs, la saison ── */
const COLORS = M('couleurs?|coloris|teintes?|colou?rs?|shades?|l?ouan|l?we?n|loun|lwan|alwan|lalwan', '(?:ال|ب|بال|لل|ل|ف|فال)?(?:لون|الوان|لوان)'), GOES = M('part|partent|sort\\w*|marche\\w*|tourne\\w*|move|moves|moving|popular|prefer\\w*|demand\\w*|like|likes|kaymchi\\w*|kayt?khrej|kaytba3\\w*|khddam', 'كيمشي\\S*|كيتباع\\S*|كيخرج\\S*|مطلوب\\S*|الطلب|تباع|يباع|خدام');
const HIGHSEASON = M('(?:haute|meilleure?|bonne|grosse|forte|grande) saisons?|saisons? .{0,14}(?:fortes?|hautes?|meilleures?|bonnes?)|(?:best|high|peak|busiest|strongest|top) (?:selling )?seasons?|season .{0,14}(?:best|strong\\w*|busiest)|(?:a7sen|7sen) (?:mousem|mawsem|saison)|(?:mousem|mawsem|saison) .{0,8}(?:a7sen|7sen|kter)', '(?:احسن|افضل|اقوي|اكبر) (?:ال)?(?:موسم|فتره)|(?:ال)?موسم .{0,10}(?:الذروه|احسن|اقوي|الافضل)'), LOWSEASON = M('(?:basse|morte|mauvaise|petite) saisons?|saisons? .{0,14}(?:basses?|faibles?|mortes?|creuses?|calmes?|mauvaises?)|(?:low|slow\\w*|worst|quiet\\w*|weak\\w*|dead) seasons?|season .{0,14}(?:slow\\w*|quiet\\w*|worst|weak\\w*)', '(?:اضعف|اسوا|اقل) (?:ال)?(?:موسم|فتره)|(?:ال)?موسم .{0,10}(?:الركود|ضعيف|ميت)');

/* ── divers ── */
const PERONE = M('par (?:piece|unite|vente|robe|article)|(?:a )?la piece|chacune?|each|per (?:piece|unit|item|sale)|a piece|apiece|f (?:l)?(?:wa7da|we7da|7ebba|biassa)|l (?:wa7da|we7da)', '(?:ف|في|لل|علي) ?(?:ال)?(?:وحده|حبه|واحده|قطعه|بياسه)|لكل (?:واحده|قطعه|حبه)'), BRINGS = M('rapporte\\w*|laisse\\w*|gagne\\w*|makes?|earns?|leaves?|brings?|rbe7\\w*|nrbe7\\w*|kanrbe7\\w*|katkhelli|kaykhelli', '(?:كت|كي|ت|ي)?(?:ربح|خلي|دخل|جيب|ترك)\\S*|نربح|كنربح|اربح');
const NEWDISH = M('plat|dish|recette|boisson|drink|taille', '(?:ال)?(?:طبق|اكله|مشروب|وصفه)');
const EFFECT = M('ca (?:me )?(?:change|donne|fait|laisse) (?:quoi|combien)|qu est ce que ca (?:me )?(?:change|donne|fait|laisse)|what (?:does|will|would) (?:that|it|this) (?:change|do|mean|leave)|what changes|how much (?:do|will|would) i (?:lose|keep|have left)|(?:chno|chnou|achno|ach) (?:ghadi |ghad )?(?:ytbeddel|yetbeddel|ytghiyer|yb9a)\\w*', '(?:شنو|اشنو|اش|ماذا|ما الذي) (?:غادي |س)?(?:يتبدل|يتغير|يبقي)\\S*|كم (?:سيبقي|يبقي|ساخسر)');
const TRACK = M('suiv\\w*|track\\w*|surveill\\w*|n?tab3\\w*|ntebbe3\\w*|gerer|manage', '(?:نتبع|اتتبع|تتبع|نراقب|اراقب|مراقبه)\\S*');
const ONEHOUR = M('(?:une|l|la|an|one|per|each|chaque|d|1) ?(?:heure sup\\w*|extra hour|hour of overtime)|sa3a zayda', '(?:ال)?ساعه (?:ال)?(?:زايده|اضافيه)'), HOWPAID = M('regles?|rules?|rates?|taux|majorat\\w*|loi|law|legal\\w*|oblig\\w*|max\\w*|must i|do i have to|dois je|comment|how (?:is|are|do|does)|kifach|kif|9anoun', '(?:ال)?(?:قانون|قاعده|نسبه|زياده)\\S*|كيفاش|كيف|واجب|ملزم|ضروري');
const CASHBACK = M('(?:returned?|returns?|bring|brought|brings) (?:something|anything|an? \\w+|it|them|stuff|clothes)(?: back)?|(?:rapporte|ramene|retourne|rendu)\\w* (?:quelque chose|un article|une piece|des articles|qqch|qlq chose)|rej?je?3 chi|rje?3o chi|rje?3at chi', '(?:رجع|رجعو|رجعات|ارجع)\\S* (?:شي|شيء|حاجه|شي حاجه)'), POINT = M('(?:faire |fais |fait )?(?:un |le |petit )*point (?:sur |de |du |d )?(?:la |ma |cette )?(?:journee|jour|soiree|matinee|aujourd hui)|(?:resume|bilan|recap\\w*) (?:de )?(?:la |ma |cette )?journee', 'ملخص (?:ال)?(?:يوم|نهار)');

const AHEAD = /^(?:tomorrow|next_|rest_of_)|^2027/, DAYLIKE = /^(?:today|yesterday|last_\w+day|\d{4}-\d{2}-\d{2})$/;
/* « l'électricité », « ddow » : la première chose de la phrase qui tombe dans une case de dépense. */
function thing(c) { const t = c.rest.split(/\s+/).filter((w) => w.length > 1 && !VATTY.test(w)); for (let k = 2; k; k--) for (let i = 0; i + k <= t.length; i++) { const w = t.slice(i, i + k).join(' '); if (!/\d/.test(w) && !NOVAT.has(spentOn(w)) && (k === 1 || NOVAT.has(spentOn(t[i])) && NOVAT.has(spentOn(t[i + 1])))) return w; } return null; }

export function house(c, go, x) {
  const { has, say, dh, pc, any, iff, P, W, s0, flags } = c, { it, item, month, ingredient: ing } = x, real = (y) => (truly(c, y) ? y : null), who = c.person(), sup = real(c.supplier()), cl = real(c.client()), cat = c.cat(), named = it || who || sup || cl, sum = dh[0] ?? any.find((v) => v >= 20), past = P && !x.ahead && !AHEAD.test(P) ? P : undefined, how = has('how') || has('where');

  /* ── l'équipe à l'heure ── */
  if ((say(LATEW) || say(AWAY)) && !cl && !sup && !it && !sum && !how && !(x.ahead && P) && !has('client', 'debt', 'bill', 'paid', 'vat', 'tax', 'cnss', 'ae', 'declare', 'salary', 'supplier', 'order', 'delivery', 'stock', 'hire', 'price', 'remind')) {
    const folks = has('team', 'work') || who || say(SOMEB), many = say(OFTEN) || say(TIMES), now = !P || P === 'today';
    if (folks && !now || (folks || say(TIMES)) && many || who && !P && !/ (?:est|is|rah|راه) /.test(s0) || say(AWAY) && folks || !folks && past && past !== 'today' && say(M('retards?|absences?|lateness|t3tila\\w*', '(?:ال)?(?:تاخيرات|تعطيلات|غيابات|غياب)'))) return go('team', { free: 1, what: 'late', person: who ? who.names[0] : undefined, period: past && !(past === 'today' && many) ? past : say(AWAY) && !many && !who ? 'today' : 'this_month' }, say(AWAY) && !say(LATEW) ? 'absent' : null, 0.9);
  }

  /* ── les heures au-delà de 44 par semaine : ce qu'elles coûtent ; la règle seule reste à la loi ── */
  /* « ساعات العمل الاضافية » : pas les heures d'ouverture */
  const OT = /(?:ساعات|ساعه|سوايع) (?:ال)?(?:عمل|خدمه) (?:ال)?(?:اضافيه|زايد)/.test(c.rest);
  if (say(EXTRAH) && !cl && !sup && (OT || !has('opening')) && !has('sale', 'hire', 'vat') && (who || say(TRACK) || !say(ONEHOUR) && !say(HOWPAID) && (!say(PAYS) || has('howmuch') || P))) return go('team', { free: 1, what: 'overtime', period: past || undefined, person: who ? who.names[0] : undefined }, null, 0.9);

  if (say(EXTRAH) && (say(ONEHOUR) || say(HOWPAID)) && !say(TRACK) && !cl && !sup && !has('sale', 'opening', 'hire')) return go('tax_rule', { free: 1, topics: ['overtime'] }, null, 0.9);

  /* ── « et si le loyer passe à 16 000 ? », « ma pub baisse de 20 % » ── */
  const key = (/** @type {[string, RegExp][]} */ (COSTS).find(([, re]) => say(re)) || [])[0];
  if (key && (sum >= 20 || pc.length) && !who && !cl && !it && !how && !(P && AHEAD.test(P) && !iff) && !say(FIXIT) && !has('vat', 'tax', 'cnss', 'deduct', 'declare', 'sale', 'client', 'stock', 'salary', 'hire', 'kiwi', 'goal', 'remind') && (iff || say(EFFECT) || !has('paid', 'bill', 'add'))) {
    const down = say(GOWN), up = say(GOUP), n = pc.length ? Math.abs(pc[0].v) : sum, by = pc.length || say(BY) || (up || down) && !say(TO) && !say(BECOMES);
    if ((iff || say(EFFECT)) && (up || down || say(BECOMES) || say(TAKES) || say(TO)) || !iff && (up || down) && !has('howmuch', 'why', 'which')) return go('profit', { free: 1, period: past && /month|^\d{4}-\d\d$/.test(past) && past !== 'this_month' ? past : undefined, cost: key, ...(pc.length ? { cost_percent: down || pc[0].neg ? -n : n } : by ? { add_cost: down ? -n : n } : { new_cost: n }) }, null, 0.9);
  }

  /* ── l'impôt sur un montant de ventes ── */
  if (sum >= 500 && !named && !pc.length && !how && !has('cnss', 'salary', 'expense', 'bill', 'supplier', 'ht', 'deduct', 'cap', 'goal', 'late', 'purchase', 'hire') && (iff || say(SELL)) && say(SELL)) {
    if (W.regime === 'ae' && has('tax', 'declare', 'ae') && !has('vat')) return go('taxes', { free: 1, what: 'auto_entrepreneur', turnover: sum, period: P || undefined }, null, 0.9);
    if (W.takesVat && (has('vat') || has('tax') && !has('company', 'minimum') && !flags.perYear && !/year|^\d{4}$/.test(P || ''))) return go('taxes', { free: 1, what: 'vat', turnover: sum, period: P || undefined }, null, 0.9);
  }
  /* ── « la TVA récupérée sur l'électricité ce trimestre » ── */
  if (has('vat') && W.takesVat && !sum && !pc.length && !how && !iff && !it && !cl && !who && !has('rate', 'fuel', 'sale', 'client', 'late', 'when', 'gift', 'tricks', 'add', 'salary', 'declare') && say(ONIT)) {
    const on = sup ? sup.names[0] : thing(c), yes = has('deduct') && say(ISIT) && !P && !has('howmuch');
    if (on && (sup ? has('deduct', 'howmuch') || past : true)) return go('taxes', { free: 1, what: 'vat', about: on, period: past || (yes || !has('howmuch') ? 'this_year' : undefined) }, yes ? 'can' : null, 0.88);
  }

  /* ── une boutique : les couleurs, la pièce ── */
  if (W.shelves && say(COLORS) && !how && !cl && !sup && !has('stock', 'left', 'missing', 'add', 'remove', 'set', 'order', 'price') && (has('sale', 'best', 'worst', 'units', 'did', 'compare') || say(GOES))) return go('sales', { free: 1, by: 'color', item: it ? item : undefined, category: !it && cat ? cat.names[0] : undefined, period: past || month, order: has('worst') && !has('best') || say(STUCK) ? 'worst' : undefined }, null, 0.9);
  if (it && say(PERONE) && (say(BRINGS) || has('profit', 'margin')) && !dh.length && !pc.length && !P && !cl && !sup) return go('item', { free: 1, item }, 'margin', 0.9);

  /* « le lait pour samedi ? » : est-ce que ça tiendra jusque-là. */
  if (ing && !(it && it.full) && x.ahead && P && !sum && !pc.length && !iff && !how && !cl && !who && !sup && !has('sale', 'price', 'cost', 'expense', 'up', 'down', 'remind', 'write', 'order', 'delivery', 'enough', 'stock', 'left', 'missing') && !/month|year/.test(P)) return go('stock', { free: 1, item: ing, until: P }, null, 0.86);
  if (has('add') && has('new') && (has('item') || say(NEWDISH)) && !it && !cl && !sup && !has('client', 'team', 'expense', 'bill', 'supplier', 'howmuch', 'sale')) return go('how_to', { free: 1, topic: 'add_item' }, null, 0.88);

  /* ── la saison, la journée ── */
  if (!named && !sum && !iff && !how && !has('goal', 'client', 'team', 'expense')) { const low = say(LOWSEASON); if (low || say(HIGHSEASON)) return go('sales', { free: 1, period: past && /year|^\d{4}$/.test(past) ? past : 'last_12_months', by: 'month', category: cat ? cat.names[0] : undefined }, low ? 'worst' : 'best', 0.9); }
  if (POINT.test(s0) && !named && !cat && !sum) return go('sales', { free: 1, period: past && DAYLIKE.test(past) ? past : 'today' }, 'summary', 0.88);
  if (say(CASHBACK) && !who && !sup && !how && !has('stock', 'points', 'debt', 'paid', 'bill')) return go('sales', { free: 1, period: past || (P ? undefined : month), item: it ? item : undefined }, 'refunds', 0.88);
  return null;
}
