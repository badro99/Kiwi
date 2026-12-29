/* Kiwi AI · comme on le dit au comptoir, une famille de demandes à la fois.
 *
 * Écrit à partir de 457 phrases neuves (25 décembre 2026) : « mes fournisseurs sont payés ? », « où je change l'adresse sur le
 * ticket », « par quoi je commence ? ». Comme everyday.mjs et plain.mjs, une règle corrige une cause, jamais une phrase.
 * Elles passent juste avant everyday.mjs. `x` : l'article dit (`it`, `item`), l'ingrédient, la période d'un classement (`month`). */
import { motif as M } from './norm.mjs';
import { HOURQ, truly } from './used.mjs';
import { held, near } from './owing.mjs';

/* ── ce que je dois ── */
const BILLW = M('factures?|bills?|invoices?|fatour\\w*|facturat?', '(?:ب|ل)?(?:ال)?(?:فاتور|فواتير|فاكتور)\\S*');
const TOPAY = M('(?:a|de|to|be) (?:payer|regler|pay|settle|paid)|(?:dois|doit|faut|reste\\w*|khass?\\w*|lazem) .{0,16}(?:payer|regler|pay|n ?khe?ll?e?s\\w*)|b9a\\w* .{0,10}n ?khe?ll?e?s\\w*|unpaid|outstanding|impaye\\w*|(?:pas|non|jamais) (?:encore )?(?:paye|regle)\\w*|(?:not|never) (?:yet |been )?paid|retard (?:de paiement|pour payer)|overdue|ma(?:zal)? ?(?:ma )?khe?ll?e?s\\w*', '(?:خاصني|خاصنا|يجب ان|لازم|باقي|بقي) .{0,10}(?:ندفع|ادفع|نخلص|اسدد|نسدد)\\S*|غير (?:مدفوع|مسدد|مخلص)\\S*|(?:لم|ما) (?:ادفع|اسدد|خلصت)\\S*|ماخلصت\\S*|ما ?تخلص\\S*|بقي علي');
const BEHIND = M('behind (?:with|on)|en retard (?:avec|chez|sur)|late (?:with|on) (?:my|our|the)?'), ALLOF = M('tous|toutes|all|kolhom|kamlin', 'كل|جميع|كلهم|كاملين');
const IOWE = M('(?:do|am|are|will|what|who|whom|if) (?:i|we) (?:still )?(?:owe|behind)|(?:i|we) (?:still |will )?owe|(?:je|j|on|nous) (?:leur |lui )?(?:dois|doit|devons) (?:de l argent|quelque chose|encore|combien|quoi|a qui|chez qui)|(?:ai|avons|a) (?:je |t on |on )?(?:des |une )?dettes?|ka?y?i?tsal\\w*|kaysaln[iy]\\w*', '(?:كي|ك|يت|ي)?ت?سال(?:ني|نا|وني|ونا)|ادين|مدين|علي (?:دين|ديون)|عليا (?:دين|ديون|كريدي)'), ANYONEW = M('qui|quelqu un|who|whom|anyone|anybody|someone|which|chkoun|chi 7ed', 'شكون|من|لمن|احد|شي حد|شي واحد');

/* ── ce que j'achète ── */
const BUYAT = M('(?:b ?|a )?(?:ch7al|chhal|combien|how much) .{0,14}(?:kanchri\\w*|kayjini|kayjina|jani|kaytle3|kayti7 3li\\w*)|(?:je |on |nous )(?:paye|paie|payons|achete)\\w* (?:combien|a combien|cb)', '(?:بشحال|بكم|شحال|كم) .{0,14}(?:كنشري|كنشريو|كيجيني|كيجينا|جاني|كيطيح\\S*|كيتقام عليا)|(?:بشحال|بكم) (?:ا|ن)شتري'), PERKG = M('(?:le |du |par |au |per |the |a )?(?:kilo|kg|litre|liter)(?: de| d| of)?', '(?:ال)?(?:كيلو|لتر|ليترو)'), MANYKG = M('(?:combien|how many) (?:de |d )?(?:kilos?|kg|litres?)|(?:ch7al|chhal) (?:de|d|men|mn|dyal) (?:kilos?|kg|litres?)', 'كم(?: من)? (?:كيلو|لتر)|شحال (?:من|د|ديال) (?:كيلو|لتر)');
const GOODSBUY = M('achats?|ingredients?|matieres? premieres?|marchandises?|fournitures?|supplies|purchases|fournisseurs?|suppliers?|les? fournisseur\\w*', '(?:ال)?(?:ماده|مواد|سلعه|مشتريات|مكونات|موردين|مورد|فورنيسور\\S*)'), PRICEUP = M('(?:prix|tarifs?|prices?|taman) .{0,30}(?:boug\\w*|chang\\w*|mont\\w*|augment\\w*|hauss\\w*|raised?|up|rose|grimp\\w*|explos\\w*|tle3\\w*|zad\\w*)|(?:more|plus) (?:expensive|chere?s?)|(?:got|became|becoming|getting) (?:expensive|dearer)|overcharg\\w*|(?:boug\\w*|augment\\w*|mont\\w*|raised?|zad\\w*) .{0,16}(?:prix|tarifs?|prices?|taman)', '(?:ارتفع|زاد|طلع|غلا|تغير)\\S* .{0,12}(?:ثمن|سعر|اثمن|اسعار|تمن)\\S*|(?:ثمن|سعر|اثمن|اسعار|تمن)\\S* .{0,16}(?:ارتفع|زاد|طلع|غلا|تغير)\\S*');

/* ── ce qui cloche, et d'où ça vient ── */
const TK = M('tickets?|tikets?|tiki\\w*|additions?', '(?:ال)?(?:تذكر|تذاكر|تيكي)\\S*'), WIPED = M('supprimes|supprimees?|effaces|effacees?|deleted|erased|tannul\\w*|tmse7\\w*|tmes7\\w*', 'الغيت|تلغات|تلغاو|ممسوح\\S*|محذوف\\S*|تمسح\\S*|حذفت');
const WHENCE = M('d ou (?:vient|viennent|provient)|where does .{0,24}come from|qu est ce qui (?:explique|a cause|fait)|qu est ce qu il (?:s est passe|y a eu|se passe)|que s est il passe|what (?:happened|went wrong|explains?|caused|is behind|s behind)|(?:chno|achno|chnou|ach) (?:li |lli )?(?:w9e3|we9e3|w9a3|jra|sbab)\\w*', '(?:شنو|اشنو|ماذا|ما الذي|اش) (?:اللي )?(?:وقع|حدث|جري|حصل|طرا)|من اين (?:اتي|جاء|ياتي)|منين (?:جا|جات)|ما سبب');
const MOVEDW = M('baiss\\w*|hauss\\w*|chut\\w*|recul\\w*|moins|less|drop\\w*|down|up|good|bad|mauvais\\w*|bonne?|khayba?|khaybin|ta7\\w*|taye7\\w*|tay7\\w*|na9es\\w*|n9es\\w*|yn9es\\w*|slow|weak|faible|low|quiet|dead|calmes?|morte?|nulle?|vides?|empty|high|busy|khawi?a?|3amra?', 'خاوي\\S*|عامر\\S*|هادي\\S*|قليل\\S*|طايح\\S*|نازل\\S*|طاح\\S*|خايب\\S*|ضعيف\\S*|ناقص\\S*|نقص\\S*|ارتفاع|انخفاض|تراجع|زاد\\S*'), BADTHING = M('chi (?:7aja|haja|mochkil|mouchkil) (?:khayba?|machi hiya|ghrib\\w*)|quelque chose de (?:mauvais|mal|negatif)|something (?:bad|wrong|off)', 'شي (?:حاجه|مشكل) (?:خايب\\S*|ماشي هي|غريب\\S*)');

/* ── la carte ── */
const SOLDOUT = M('(?:mets?|mettre|passer?|marquer?|set|mark|put|dir|dirou?|ndir) .{0,40}(?:en rupture|epuise\\w*|sold ?out|out of stock|indisponible|unavailable|salat?|sala)', '(?:دير|ديري|ديرو|حط|سجل|ضع) .{0,40}(?:سالا|سالات|سالي|غير متوفر\\S*|نفد|نفذ|منتهي)');
const REVIEWW = M('analys\\w*|review\\w*|audit\\w*|evalu\\w*|optimis\\w*|optimiz\\w*|ameliore\\w*|improve|7e?ll?el\\w*|raje3\\w*', '(?:حلل|راجع|قيم|حسن|طور)\\S*'), MENUW = M('(?:ma|la|mon|le|my|the|notre|our|l|dyal) (?:carte|menu|catalogue|catalog|gamme|assortiment)|(?:carte|menu) (?:du restaurant|du cafe)', 'قائمه الطعام|(?:ال)?(?:مونو|مينو|منيو|كاتالوج|كارط)|القائمه');
const WHICHD = M('quels?|quelles?|qu est ce (?:qui|que)|quoi|which|what|chno|chnou|achno|chmen|achmen|ina|inahi', 'شنو|اشنو|ما هي|ماهي|ما هو|اش|شمن|اشمن|اينا|اي'), DISHW = M('plats?|dish(?:es)?|products?|articles?|items?|produits?|modeles?|la carte|menu', '(?:ال)?(?:اطباق|طبق|منتجات|منتوجات|اصناف|سلع|مونو|مينو|كارط|قائمه)\\S*');
const DROPW = M('enlev\\w*|retir\\w*|supprim\\w*|arret\\w*|abandonn\\w*|virer|drop|cut|remove|kill|stop|delist|n?7e?yy?e?d\\w*|n7iyed\\w*|n7bes\\w*', '(?:ن|ا|ت)?(?:حيد|حذف|زيل|زول|حبس|شيل)\\S*'), PUSHW = M('pouss\\w*|push\\w*|npouss\\w*|(?:mettre|mets|met|mise) en avant|promouvoir|promote|highlight|feature|sell more of|vendre (?:plus|davantage)', '(?:ن|ا)?(?:دفع|برز|روج)\\S*'), KEEPD = M('(?:worth|should (?:i|we)) keep\\w*|(?:a|de|faut il) garder|je garde|on garde', 'نخلي\\S*|(?:ا|ن)حتفظ ب\\S*'), WORKS = M('march\\w* .{0,40}(?:marche\\w* pas|pas)|works? .{0,30}(?:does ?n?t|not)|kay?mchi .{0,24}ma ?kay?mchi', 'كيمشي .{0,24}ما ?كيمشي\\S*');

/* ── un but, l'argent qui vient et qui part ── */
/* « garder 20 000 par mois » : ce qui reste, pas ce qui se vend. */
const KEEPIT = M('garder|garde|keep|net|dans ma poche|in my pocket|take home|nkhelli|nkhalli|nchet', 'نخلي|نحتفظ|احتفظ|صافي');
const REACHIT = M('atteindre|arrive\\w* a|reach|get to|hit|nwe?s?l\\w*|nwesl\\w*|nw[eo]?ss?e?l\\w*|nouss?e?l\\w*|faisable|realisable|doable|feasible|on track|track for|jouable|objectif|goal|target', '(?:ل|ل?ا|ن)?(?:نوصل|اصل|نبلغ|ابلغ|احقق|نحقق|وصل|بلغ)\\S*|لاصل|هدف\\S*');
const INHAND = M('(?:avec|with|b|j ai|i have|3endi|3ndi) \\d+ (?:dh |dhs |mad |dirhams? )?(?:en banque|au compte|sur (?:le|mon) compte|en caisse|de cote|in the bank|in cash|cash|f lbanka|f la caisse)', '(?:عندي|ب) ?\\d+ (?:درهم )?(?:ف|في) ?(?:البنك|البنكه|الكاش|الصندوق)'), SURVIVE = M('passe(?:r|rai|ra|rons)? (?:le|la|ce|cette) (?:mois|semaine|fin)|ten(?:ir|ons)|tiens|tient|tiendr\\w*|make it (?:to|through)|last (?:until|till)|get through|enough|suffi\\w*|assez|(?:t|y|ka?y?|gha ?y?|ghadi t?y?)?kf+i\\w*', '(?:ت|ي|كت|كي|غت|غي)?كفي\\S*|كافي\\S*|نصمد|ندوز\\S*|نكمل\\S*');
const OUTGO = M('(?:doit|dois|devons|va|vont|must|have to|has to|needs? to|khass\\w*|ghadi) .{0,10}(?:sortir|go out|be paid|pay|ykhrej\\w*|ykhrj\\w*)|(?:cash|argent|money|funds) (?:needed|required|necessaire)|besoin de (?:cash|tresorerie)', '(?:خاصو|خاصها|غادي|يجب ان|خاصني) .{0,10}(?:يخرج|ادفع|ندفع|نخلص)\\S*'), CASHWORD = M('argent|cash|money|flous|lflous|sous|tresorerie', '(?:ال)?(?:فلوس|مال|كاش)');
const ALLPAID = M('(?:une fois|apres|quand) .{0,14}(?:tout|charges|frais|depenses|factures) ?.{0,10}(?:paye\\w*|regle\\w*|retire\\w*|deduit\\w*)?|once .{0,16}(?:paid|covered)|after (?:everything|all|the bills|expenses|paying)|(?:actually|really) (?:keep|make|earn|take home)|au final|(?:a la|en) fin(?: de compte)?|f ?(?:l|le)?(?:akher|kher|lekher|lakher)|dans ma poche|in my pocket', 'بعد (?:كل|جميع|اداء|خلاص|ما نخلص|ما ندفع)|(?:ف|في) ?(?:الاخير|اللخر|النهايه)|صافي|فجيبي|في جيبي'), KEPTW = M('reste\\w*|gagne\\w*|garde\\w*|keep|left|kayb9a|kayb9aw|yb9a|b9a|make|earn', 'كيبقي|يبقي|بقا|باقي|كنربح|اربح|نربح');
const NEEDSELL = M('(?:combien|cb|how much|ch7al|chhal) .{0,24}(?:vendre|realiser|encaisser|sell|nbi3\\w*|ndkhe?l\\w*|ndekhel\\w*)', '(?:شحال|كم) .{0,24}(?:نبيع|ابيع|ندخل|ادخل)\\S*'), COVER = M('(?:pour|afin de|to|bach|bech) (?:\\S+ ){0,2}(?:payer|couvrir|rembourser|pay|cover|nkhe?ll?e?s\\w*|nghett\\w*)|(?:sans|without) (?:perdre|losing)|(?:pas|not) (?:perdre|lose|losing)|ma ?nkhsse?r\\w*|dans (?:mes|les) frais', '(?:باش|لكي|كي) (?:ن|ا)?(?:خلص|غطي|دفع|ودي)\\S*|لتغطيه|لاداء|لدفع|ما ?نخسر\\S*|دون خساره');

/* ── les gens ── */
const CREW = M('employes?|equipe|personnel|staff|team|workers?|waiters?|serveurs?|khdd?ama?|lkhdd?ama?|khdd?amin|lkhdd?amin', '(?:ل)?(?:ال)?(?:خدامه|خدامين|عمال|موظفين|فريق|مستخدمين)'), GIVEPAY = M('kan3ti\\w*|n3ti\\w*|donne\\w*|verse\\w*|give|nkhe?ll?e?s\\w*|kankhe?ll?e?s\\w*|pay|paye|paie|payons|payer|spend on', '(?:كن|ك|ن|ا)?(?:عطي|خلص|دفع)\\S*');
const PAYROLLW = M('masse salariale|wage bill|(?:cout|poids) (?:de (?:mon|l) equipe|du personnel|des salaires)|(?:staff|team|labou?r) costs?|total (?:des |of )?(?:salaires|wages)', '(?:ال)?كتله (?:ال)?اجور|(?:كلفه|تكلفه) (?:ال)?(?:فريق|عمال|خدامه|موظفين)|مجموع (?:ال)?(?:رواتب|اجور|صالير\\S*)');
const SOMEBODY = M('(?:declar\\w*|embauch\\w*|hire|employ\\w*|prends?|prendre|khdd?e?mt?|nkhdd?em|nkhdem) .{0,14}(?:quelqu un|someone|somebody|anyone|chi (?:7ed|wa7ed|had)|wa7ed)|part timers?|mi temps|temps partiel|half time|part time', '(?:نخدم|خدمت|اشغل|اوظف|نصرح ب|اصرح ب) .{0,10}(?:شي حد|شي واحد|واحد|شخص|احد)|نصف? (?:دوام|الوقت|نهار)'), COSTME = M('cout\\w*|revient|reviendrait|cost\\w*|how much|combien|ch7al|\\w*kelle?f\\w*', '(?:كي|غي|غادي ي|ي|ت|كت|غت)?كلف\\S*|شحال|كم|بشحال'), SMIGW = M('smig|smag|salaire minimum|minimum wage', '(?:ال)?سميك|الحد الادني'), NETW = M('net|nette|nets|smig', 'نيت|صافي|سميك'), JOBW = M('(?:un|une|a|an|wa7ed|wahd) (?:serveu\\w*|vendeu\\w*|cuisini\\w*|caissi\\w*|employe\\w*|salarie\\w*|waiter|waitress|cook|cashier|seller|worker|khdd?am\\w*|person)', '(?:نادل|طباخ|بايع|بائع|عامل|موظف|خدام|واحد)\\S*'), CANI = M('(?:est ce que )?(?:je|on|nous) (?:peux|peut|pouvons)|puis je|ai je le droit|can i|may i|am i allowed|wach n9der|n9der|n9dro', '(?:واش )?نقدر|هل يمكنني|هل (?:لي|عندي) الحق|هل يحق');

/* ── les réglages, la journée ── */
const ONTK = M('adresse?|address|logo|telephone|phone number|entete|en tete|pied de page|footer|header|instagram|wifi|slogan|nom (?:du|de la) (?:commerce|magasin|cafe|restaurant)', '(?:ال)?(?:عنوان|ادريسه|شعار|لوغو)'), CHG = M('chang\\w*|modifi\\w*|mett\\w*|mets|ajout\\w*|put|add|edit|update|corrig\\w*|n?be?dd?e?l\\w*|ndir|nzid', '(?:كن|ك|ن|ا)?(?:بدل|غير|زيد|دير|ضيف|عدل)\\S*');
const WENT = M('(?:ca|c) (?:a |m a |nous a )?(?:donne|fait) quoi|qu est ce que ca a donne|ca s est passee? comment|comment (?:ca )?s est passee?|how did (?:it|we|that|things) (?:go|do)|how was (?:it|business|trade)|(?:kif(?:ach)?|kidayr|ki) ?daz\\w*', '(?:كيف|كيفاش|كي) ?(?:داز|كان|مر|مرت|كانت|دازت)\\S*');
const FINISH = M('(?:will|going to|gonna|do|to) (?:\\S+ ){0,2}end (?:up )?(?:the |this )?(?:month|week|year)|(?:fini\\w*|termin\\w*|close|finish|nsali\\w*|nkemm?l\\w*|tsali\\w*|ysali\\w*) (?:up )?(?:.{0,8} )?(?:le |the |had |l |la |ce |cette |this )?(?:mois|month|chher|chhar|semaine|week|annee|year|simana|3am)', '(?:نساليو?|نكملو?|يسالي|ننهي|سننهي|ينتهي) (?:هاد |هذا )?(?:ال)?(?:شهر|سيمانه|اسبوع|عام|سنه)'), WILL = M('vais|vas|va|allons|will|gonna|going to|ghadi|ghan\\w*', 'غادي|سوف|غن\\S*|سا\\S*'), WISH = M('combien|how|comment|ch7al|a combien', 'شحال|كم|كيف|كيفاش');
const PLUG = M('(?:branch\\w*|connect\\w*|install\\w*|appair\\w*|configur\\w*|pair|hook up|set up|nrekk?eb\\w*|nconnecti\\w*|nbranch\\w*) .{0,24}(?:imprimante|printer|scanner|douchette|lecteur|imprimantes|printers|l ?imprimante)', '(?:نركب|نوصل|نربط|نكونيكتي|اربط|تركيب|ربط) .{0,20}(?:ال)?(?:طابعه|برانت\\S*|بغانت\\S*|امبريمونت|سكانير|قارئ)'), SCANNER = M('scanner|douchette|lecteur', 'سكانير|قارئ');
const START = M('par (?:quoi|ou) (?:je |on )?(?:commence\\w*|dois je commencer|commencer)|where (?:do|should) (?:i|we) start|alertes?|alerts?|(?:should|do) (?:i|we) (?:be )?worr\\w*|(?:i|we) (?:should|need to|must) (?:be )?worr\\w*|to (?:be )?worr\\w*|need to worry|needs? my attention|(?:tu|vous) (?:me |nous )?(?:conseill\\w*|recommand\\w*|sugger\\w*) quoi|que (?:me |nous )?(?:conseill\\w*|recommand\\w*)|priorites?|(?:chno|achno) (?:lmohim|lmouhim|mohim)|(?:wach|wash) kolchi (?:mzyan|mezyan|bikhir|labas|mrigel)|(?:is )?(?:everything|all) (?:ok|okay|fine|good|alright)|tout (?:va|est) (?:bien|ok|bon|en ordre)', '(?:منين|من اين|باش|بماذا|باشمن) (?:نبدا|ابدا)\\S*|(?:اهتم|انتبه|ننتبه|نرد البال)\\S*|(?:شي حاجه|شيء) (?:\\S+ ){0,2}(?:نعرف|اعرف)\\S*|(?:شنو|ما هو|ما) (?:ال)?(?:مهم|اهم)|واش كلشي (?:مزيان|بخير|هو هذاك|مريكل)|هل كل شيء (?:بخير|جيد|علي ما يرام)|تنبيه\\S*|بماذا تنصح\\S*');
const ANYTHING = M('anything|something|quelque chose|rien|chi 7aja|chi haja', 'شي حاجه|شيء|شي');
const RUSH = M('l?7ma9|rush|coup de feu|heures? de pointe|peak|calmes?|tranquilles?|creuses?|quiet\\w*|calmest|busiest|slowest', '(?:ال)?(?:حماق|ذروه)|اهدا|اهدي|هدوء\\S*'), CALM = M('calmes?|tranquilles?|creuses?|quiet\\w*|calmest|slowest', 'اهدا|اهدي|هدوء\\S*'), BIGGEST = M('biggest|largest|main|top|plus gros\\w*|principa\\w*|akbar|kbar', 'اكبر|اهم');

/* ── la règle ── */
const MUST = M('dois|doit|faut|must|have to|has to|need to|should|oblige\\w*|obligatoire|lazem|lazm|darori|daroury|daruri|khass\\w*|wajeb', 'يجب|لازم|ضروري|خاص\\S*|واجب|ملزم\\S*'), ALLSALES = M('tout(?:es)?(?: (?:mes|les))?(?: ventes)?|all (?:my )?sales|kolchi|kamel|kamla', 'كامل\\S*|كلشي|كل (?:ال)?(?:مبيعات|بيع)\\S*'), NOICE = M('sans (?:l |d |numero d )?ice|without (?:an? )?ice|no ice|bla ice|manque l ice', '(?:بلا|بدون|من غير|ما فيها?ش?) (?:ال)?ice'), VALID = M('valables?|valides?|valid|acceptee?s?|accepted|bonne|ok|sal7a|m9boula', 'صالح\\S*|مقبول\\S*'), ALLOWED = M('droit|peux|peut|puis|autorise\\w*|permis|legal\\w*|interdit|allowed|can i|may i|n9der|n9dro|mamnou3', 'نقدر|يمكن\\S*|مسموح|ممنوع|الحق|قانوني\\S*'), CASHPAY = M('especes?|liquide|cash|kach|naqd\\w*', '(?:ب|ل|ف)?(?:ال)?(?:كاش|نقد|ليكيد)|نقدا');
const COFFEEW = '(?:cafes?|coffees?|9ahwa|9hwa|qahwa|qhwa|kahwa|l9ahwa|l9hwa|lqahwa)', EARNCUP = M(`(?:gagne\\w*|marge|benefices?|profits?|earn|make|kanrbe7\\w*|nrbe7\\w*|rbe7|kanrb7\\w*) .{0,14}(?:sur|on|f|fi|par|per|from|dans|3la|de|d) (?:(?:un|une|a|each|chaque|l|le|la|the|one|kol|wa7ed) )?${COFFEEW}`, '(?:ربح|نربح|اربح|كنربح|هامش)\\S* .{0,8}(?:ف|في|من|علي) ?(?:كل |ال)?قهوه');
const MAKING = M('(?:a|pour|de|to) (?:le |la |les |l )?(?:faire|fabriquer|preparer|cuisiner|produire|make|prepare|produce|cook)|makes?|making|nsayeb\\w*|nsawb\\w*|nwejjed\\w*|ndir\\w*', '(?:ن|ا)?(?:صاوب|وجد|حضر|صنع|طيب)\\S*');
const GOODPRICE = M('(?:bon|juste|mauvais|good|fair|right|bad) (?:prix|price|tarif)|(?:prix|price) (?:correct|juste|bon|ok|raisonnable)|trop (?:cher|chere|bas)|too (?:cheap|expensive|much|low|high)|taman (?:mzyan|mnaseb)|(?:prix|price) .{0,30}mzyan\\w*', '(?:ثمن|سعر|تمن)\\S* (?:مزيان|مناسب|معقول|جيد|صحيح)|(?:غالي|رخيص)\\S*');
/* « combien de pizzas par semaine » se vend ; « combien de gaz par mois » s'achète. */
const COUNTOF = M('(?:combien|cb) (?:de|d)|how many', '(?!)');
const SOLDOF = M('(?:vendu|vends|vendons|sold|sell|b3t|b3na|b3nah|b3ti) .{0,10}(?:des|de|d|of|men|mn|dyal)', '(?:بعت|بعنا|كنبيع|كنبيعو|مبيعات)\\S* (?:من|ديال|د)');

const AHEAD = /^(?:tomorrow|next_|rest_of_)|^2027/, FAIR = /^(?:this_|today)/;
/* Rend null quand la phrase n'a aucune de ces tournures. */
/* « شحال بعت من البيجامات » : un mot inconnu juste après « de » est ce qu'on a vendu. */
const OFWHAT = / (?:من|ديال|dyal|of|de|des|d|men|mn) (?:(?:les|the|mes|my) )?([^\s\d]{4,})/;
const after = (c) => { const m = OFWHAT.exec(c.rest); return m && !c.known(m[1]) ? c.typed([m[1]]) : null; };
export function counter(c, go, x) {
  const { has, say, dh, pc, any, iff, P, W, s0, flags } = c, { it, item, month, ingredient: ing } = x, real = (y) => (truly(c, y) ? y : null), all = (re) => re.test(s0), who = c.person(), sup = real(c.supplier()), cl = real(c.client()), cat = c.cat(), named = it || who || sup || cl, sum = dh[0] ?? any.find((v) => v >= 20), past = P && !x.ahead && !AHEAD.test(P) ? P : undefined, bill = say(BILLW), how = has('how') || has('where'), monthly = past && !FAIR.test(past) ? past : 'last_month';

  /* ── ce que je dois aux fournisseurs ── */
  if (!how && !iff && !sum && !cl && !who && !(it && it.full) && !(past && !FAIR.test(past)) && !has('vat', 'tax', 'cnss', 'deduct', 'price', 'stock', 'sale', 'client', 'salary', 'order', 'cost', 'delivery', 'add', 'write', 'remind', 'team', 'file')) {
    const house = has('supplier') || !!sup, until = P && (x.ahead || near(P, W.today)) ? P : undefined;
    if (house && (say(TOPAY) || has('left') || say(BEHIND) || say(IOWE) || has('paid') && !past && !has('howmuch') && (has('is') || say(ALLOF))) || bill && (say(TOPAY) || has('late') || say(BEHIND)) || say(IOWE) && say(ANYONEW) && !P) return go('owed', { free: 1, supplier: sup ? sup.names[0] : undefined, until }, null, 0.9);
    if (say(IOWE) && x.ahead) return go('cash_ahead', { free: 1, until: P }, 'bills', 0.88);
  }
  /* ── ce que je paie mes achats ── */
  const meat = ing || !it && (c.goods() || { names: [] }).names[0];   // « le kilo de viande » quand la cuisine n'achète qu'une viande
  if (meat && !(it && it.full) && !sum && !P && !has('sale', 'left', 'enough', 'missing', 'why', 'stock', 'up', 'down') && (say(BUYAT) || !has('order') && say(PERKG) && has('howmuch') && !say(MANYKG))) return go('supplier_prices', { free: 1, item: meat }, 'paid', 0.9);
  if (say(GOODSBUY) && say(PRICEUP) && !(it && it.full) && !cl && !who && !sum && !pc.length && !how && !iff && !has('set')) return go('supplier_prices', { free: 1, supplier: sup ? sup.names[0] : undefined, item: ing || undefined }, null, 0.9);

  /* ── ce qui cloche ── */
  if (say(TK) && say(WIPED) && !how && !it && !cl) return go('cancellations', { free: 1, period: past || month }, null, 0.9);
  if (!named && !cat && !sum && !how && !has('client', 'stock', 'bill', 'vat', 'tax', 'salary', 'drawer', 'price', 'supplier', 'expense', 'margin', 'profit') && (say(WHENCE) && (has('down', 'up', 'sale') || say(MOVEDW)) || has('why') && P && !has('sale', 'team', 'cancel') && say(MOVEDW) || say(BADTHING) && has('sale'))) return go('why_changed', { free: 1, period: past || 'yesterday' }, null, 0.88);

  /* ── la carte à revoir ── */
  if (!named && !cat && !sum && !pc.length && !how && !has('client', 'team', 'supplier', 'hour', 'day', 'expense', 'stock') && (!P || FAIR.test(P))) {
    if (say(MENUW) && (say(REVIEWW) || say(WORKS))) return go('menu_review', { free: 1 }, null, 0.9);
    if (say(WHICHD) && say(DISHW)) { if (say(DROPW)) return go('menu_review', { free: 1, what: 'remove' }, null, 0.9); if (say(PUSHW)) return go('menu_review', { free: 1, what: 'push' }, null, 0.9); if (say(KEEPD)) return go('menu_review', { free: 1 }, null, 0.88); }
  }

  /* ── un but chiffré : « 230 000 ce mois, on y est ? » ── */
  const big = [...dh, ...any].find((v) => v >= 5000 && !(v >= 2020 && v <= 2030));
  if (big && say(REACHIT) && !named && !iff && !has('salary', 'loan', 'buy', 'expense', 'cap', 'vat', 'tax', 'profit', 'hire') && (!P || /month|^\d{4}-\d\d$/.test(P))) return say(KEEPIT) ? null : go('goal', { free: 1, amount: big, per: flags.perDay ? 'day' : flags.perWeek ? 'week' : undefined, month: P && /^\d{4}-\d\d$/.test(P) ? P : P === 'next_month' || !P && (flags.perMonth || flags.perDay || flags.perWeek) ? undefined : W.today.slice(0, 7) }, null, 0.9);

  /* ── l'argent jusqu'à la fin du mois ── */
  if (!named && !iff && !has('sale', 'client', 'stock', 'goal', 'supplier', 'vat', 'tax', 'cnss', 'hire', 'item', 'buy', 'team', 'profit')) {
    const until = P && (near(P, W.today) || (x.ahead || AHEAD.test(P) || P > W.today) && !FAIR.test(P)) || P === 'this_year' ? P : undefined;
    if (say(INHAND) && (all(SURVIVE) || has('month')) || all(SURVIVE) && (big || say(CASHWORD)) && (P || has('month')) || say(OUTGO) && (P || has('month')) && !(past && !FAIR.test(past) && !until) && !has('late')) return go('cash_ahead', { free: 1, until, cash_now: all(SURVIVE) || say(INHAND) ? held(c) : undefined }, all(SURVIVE) || say(INHAND) || big ? null : 'bills', 0.9);
  }
  if (!named && !sum && !pc.length && !how && !iff && !has('client', 'stock', 'vat', 'tax', 'supplier', 'goal', 'cash', 'drawer')) {
    if (say(NEEDSELL) && say(COVER)) return go('profit', { free: 1, period: monthly }, 'break_even', 0.9);
    if (say(ALLPAID) && (say(KEPTW) || has('profit', 'left')) && !has('sale', 'team', 'units', 'item')) return go('profit', { free: 1, period: c.P && (/^(?:this_(?:month|year|quarter|week)|today)$/.test(c.P) || c.W.today.startsWith(c.P)) ? c.P : monthly }, null, 0.9, { exact: true });
  }

  /* ── l'équipe ── */
  if (say(PAYROLLW) && !who && !sum && !iff && !how && !has('cnss', 'tax', 'file', 'payslip')) return go('team', { free: 1, period: monthly }, 'payroll', 0.9);
  if (say(CREW) && say(GIVEPAY) && !named && !sum && !iff && !how && !has('sale', 'client', 'cnss', 'tax', 'late', 'hire', 'file', 'payslip', 'hour', 'rate', 'minimum') && (has('howmuch') || has('month') || flags.perMonth)) return go('team', { free: 1, period: monthly }, 'payroll', 0.9);
  if (!who && !cl && !sup && !has('sale', 'client', 'hour', 'overtime')) {
    if (W.regime === 'ae' && has('hire') && say(CANI) && !sum && !has('howmuch', 'cost', 'enough')) return go('tax_rule', { free: 1, topics: ['ae_hiring'] }, null, 0.88);
    if (sum >= 1000 && sum <= 60000 && (has('hire') || say(SOMEBODY) || (say(NETW) || say(JOBW)) && say(COSTME)) && !has('loan', 'expense', 'bill', 'goal', 'price')) return go('salary', { free: 1, net: sum, hire: true }, null, 0.9);
    if (!sum && (say(SMIGW) || has('minimum')) && (say(JOBW) || has('hire', 'team')) && say(COSTME)) return go('salary', { free: 1, hire: true }, null, 0.88);
  }

  /* ── les réglages, la journée ── */
  if (say(WENT) && past && !named && !cat && !sum && !how && !has('client', 'team', 'stock', 'expense', 'bill', 'profit')) return go('sales', { free: 1, period: past }, null, 0.88);
  if (all(FINISH) && (x.ahead || flags.future || all(WILL) || all(WISH)) && !named && !cat && !sum && !iff && !has('client', 'stock', 'cash', 'bill', 'vat', 'tax', 'goal', 'profit', 'salary', 'expense', 'file', 'brief')) return go('forecast', { free: 1, period: P && x.ahead ? P : 'rest_of_month' }, null, 0.88);
  if (say(PLUG) && !sum && !it && !P && !has('howmuch', 'cost', 'price', 'expense', 'sale')) return go('how_to', { free: 1, topic: say(SCANNER) ? 'barcode' : 'printer' }, null, 0.88);
  if (has('ticket') && say(ONTK) && (say(CHG) || how) && !named && !sum) return go('how_to', { free: 1, topic: 'receipt' }, null, 0.9);
  if (say(START) && !named && !cat && !sum && !has('sale', 'stock', 'client', 'vat', 'tax', 'cnss', 'price', 'bill', 'supplier', 'salary', 'margin', 'debt', 'ticket', 'drawer', 'goal', 'expense', 'promo', 'file', 'remind', 'hire') && !(has('item') && !say(ANYTHING)) && (!P || /^(?:today|this_week)$/.test(P))) return go('today_list', { free: 1 }, null, 0.88);
  if (say(RUSH) && (say(HOURQ) || has('hour')) && !named && !sum && !has('opening', 'team', 'client')) return go('sales', { free: 1, period: past && !/^today$/.test(past) ? past : 'last_30_days', by: 'hour' }, say(CALM) ? 'calm' : 'hour', 0.9);
  if (say(BIGGEST) && has('cost', 'expense', 'charge') && !named && !sum && !has('sale', 'item', 'margin', 'team', 'client', 'supplier') && !how) return go('expenses', { free: 1, period: past || 'this_month' }, null, 0.88);

  /* ── la règle ── */
  if (has('declare') && (say(CASHPAY) || say(ALLSALES) || has('sale') && !P) && (say(MUST) || has('is')) && !named && !sum && !has('howmuch', 'when', 'cnss', 'team')) return go('tax_rule', { free: 1, topics: ['declare_cash_sales'] }, null, 0.9);
  if (bill && (say(NOICE) || say(VALID) && /\bice\b/.test(s0)) && !sum) return go('tax_rule', { free: 1, topics: ['invoice_for_vat'] }, null, 0.9);
  if ((has('supplier') || sup || bill) && say(CASHPAY) && say(ALLOWED) && !has('howmuch', 'sale', 'client')) return go('tax_rule', { free: 1, topics: ['cash_costs'] }, null, 0.9);

  /* ── un article ── */
  if (it && say(SOLDOUT) && !dh.length && !has('howmuch', 'which', 'when')) return go('change', { free: 1, kind: 'hide', items: it.full ? it.names.slice(0, 3) : it.names.slice(0, 6) }, null, 0.9);
  if (say(EARNCUP) && c.coffee && !P && !cl && !sup) { const cup = c.coffee(); if (cup) return go('item', { free: 1, item: cup.names[0] }, 'margin', 0.9); }
  if (it && say(MAKING) && (has('howmuch', 'cost')) && !P && !cl && !sup && !iff && !has('sale', 'long')) return go('item', { free: 1, item }, 'cost', 0.9);
  if (it && say(GOODPRICE) && !cl && !sup && !P && !pc.length && !iff && !has('best', 'worst', 'did', 'units', 'expense', 'set', 'up', 'lower') && !(ing && !it.full)) return go('item', { free: 1, item, ...(sum > 0 ? { price: sum } : {}), advice: true }, 'advice', 0.9);
  if (W.shelves && it && has('units') && has('howmuch') && !has('sale', 'did', 'profit', 'margin') && !P && !cl && !sum) return go('stock', { free: 1, item, size: c.size || undefined }, null, 0.88);
  /* « combien de pyjamas j'ai vendus » dans une boutique qui n'en a pas : dire qu'il n'y en a pas, pas le total du mois. */
  if (say(SOLDOF) && has('howmuch') && !named && !cat && !has('client', 'team', 'ticket', 'units')) { const o = x.stranger && x.stranger() || after(c); if (o) return go('sales', { free: 1, item: o, period: past || month }, null, 0.86); }
  if (has('howmuch') && (flags.perMonth || flags.perWeek || flags.perYear) && !has('sale', 'did', 'profit', 'team', 'salary', 'client', 'ticket', 'hour', 'tax', 'vat', 'cnss', 'expense') && !named && !cat && !sum && !ing) { const o = x.stranger && x.stranger(); if (o && !(say(COUNTOF) && /^[a-z ]+s$/.test(o))) return go('expenses', { free: 1, about: o, period: 'last_6_months' }, flags.perMonth ? 'per_month' : null, 0.84); }
  return null;
}
