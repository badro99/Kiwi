/* Kiwi AI · les tournures de tous les jours, une famille à la fois.
 *
 * Écrit à partir de 175 phrases jamais vues (25 décembre 2026) : « à quelle heure on a le plus de monde ? », « je peux me verser
 * combien ? », « le loyer est passé à 15 000 ». Chaque règle corrige une famille de tournures, pas une phrase. Elles passent
 * juste après les refus, avant plain.mjs. `x` : l'article dit (`it`, `item`), et la période d'un classement (`month`). */
import { BUYS } from './pricing.mjs';
import { motif as M } from './norm.mjs';
import { clock } from './clock.mjs';
import { DAYQ, HOURQ } from './used.mjs';

/* ── le monde, les moments de la journée, les jours ── */
/* « quand est-ce que je vends le plus ? » : les heures, pas le total du jour. */
const SELLMOST = M('when (?:do|does|did) (?:i|we) (?:sell|make) (?:the )?(?:most|more|best|least|less)|quand (?:est ce que )?(?:je |on |nous )?vend(?:s|ons)? (?:je |on )?(?:le )?(?:plus|mieux|moins)|(?:fo?u?9a?ch|we9tach|wa9tach|imta) (?:ka?)?n?bi3\\w* (?:kt[ae]?r|bzaf|bezzaf|aktar|9ell?|9lil)', '(?:متي|فوقاش|وقتاش|امتي) (?:ك|كا)?(?:ن|ا)بيع (?:ال)?(?:اكثر|اكتر|كتر|كثر|بزاف|اقل|قل)'), SELLLEAST = M('least|less|moins|9ell?|9lil', 'اقل|قل');
const CROWD = M('(?<!tout le )monde|affluence|foule|bonde\\w*|crowd\\w*|busy|busier|busiest|packed|footfall|z7am|za7ma|zham|zhama|zehma|l?ghachi|3amer|3amra|3amrin', '(?:ال)?(?:زحمه|زحام|غاشي|ازدحام|اقبال)|عامر\\S*|كيعمر\\S*'), PEOPLE = M('clients?|customers?|gens|people|nas|clian\\w*|klian\\w*', '(?:ال)?(?:ناس|زبناء|زبنا|زبائن|زباين|كليان)');
const EMPTYW = M('moins de (?:monde|clients?|gens)|vides?|calmes?|creu\\w*|tranquilles?|quiet\\w*|least|slow\\w*|empty|khawi\\w*|hani\\w*', 'خاوي\\S*|هاني\\S*|هادي\\S*|اقل'), OR = M('ou|or|vs|versus|contre|que|than|wla|wela|ola|plutot|lequel|laquelle|entre|between|et|and|w', 'ولا|او|ام|من|بين|علي|اينا|شمن');
const BEAT = M('battu\\w*|depasse\\w*|(?:mieux|plus|moins|pire|meilleure?|moins bien|plus fort|plus faible) qu(?:e|un)?|better than|more than|worse than|less than|beat|beaten|ahead of|behind|(?:7sen|hsen|a7sen|kter|ktar|qell?|9ell?) (?:mn|men|m3a)', '(?:احسن|حسن|اكثر|كتر|اقل|قل|افضل|اسوا|خير) من|كيفما|بحال'), NOW = [[/^last_(?!week|month|year|weekend)\w*day$|^yesterday$|^\d{4}-\d{2}-\d{2}$/, 'today'], [/^last_week$/, 'this_week'], [/^last_month$/, 'this_month'], [/^last_year$/, 'this_year']];
const WHATSELLS = M('(?:qu est ce qui|ce qui|c est quoi qui|quoi qui|quels? (?:plats?|articles?|produits?) (?:qui )?) ?(?:se vend\\w*|march\\w*|part\\w*|sort\\w*)|what (?:s|is|are|items? (?:is|are)|do) (?:selling|popular|people (?:buy|order)\\w*)|what sells|(?:chno|achno|chnou|ach|achnou) (?:li |lli )?(?:ka|kay|ta|tay)?(?:ytba3|tba3|ymchi|mchi|kaymchi|kaytba3|kaykhrej|kaytle3)', '(?:شنو|اشنو|ما|ماذا|شني|اش) (?:اللي |الذي |لي )?(?:كيتباع|كيمشي|يباع|كيخرج|كيطلع|تباع|يمشي)'), CLOSE = M('ferm\\w*|repos|clos\\w*|day off|n?sedd|nseddou|nsed', 'نسد\\S*|اغلق|نغلق|نقفل|اقفل|عطله|راحه');
const LOWDAY = M('(?:pire|plus (?:petit|mauvais)) (?:jour|journee)|(?:jour|journee) (?:est )?(?:le |la )?(?:plus|moins) (?:calmes?|faibles?|creux|creuse|mauvaise?|bas|basse|fort|forte|bon|bonne)|(?:worst|quietest|slowest|weakest) day', '(?:اسوا|اضعف|اقل) (?:يوم|نهار)|(?:يوم|نهار) (?:ال)?(?:اضعف|اهدا)');
const OFTHEWEEK = M('(?:de|dans|d|f|fi) (?:la )?(?:semaine|simana)|(?:of|in) (?:the|a) week', '(?:في|ف|ديال) ?(?:ال)?(?:اسبوع|سيمانه)|الاسبوع');
const BESTDAY = M('(?:meilleure?|plus (?:grosse|belle|forte|grande)|record) (?:journee|jour)|(?:journee|jour) (?:record|le meilleur)|(?:best|biggest|record|top) day(?: ever)?|(?:a7sen|ahsen|kber|akbar) nhar', '(?:احسن|افضل|اكبر) (?:يوم|نهار)'), ONEDAY = M('journees?|record|ever|a ete|etait|was|fut|kan', 'كان'), CANMAKE = M('(?:peux|peut|pourrais|pouvons|puis) (?:je |on |nous )?(?:encore )?(?:en )?(?:faire|servir|preparer|sortir|cuisiner|vendre)|can (?:i|we) (?:still )?(?:make|serve|cook|prepare|do)|n(?:9|q)der\\w* (?:nsa\\w*|nwej\\w*|ndir\\w*|nse\\w*|ntiy\\w*|nbi3\\w*)', '(?:نقدر\\S*|يمكن لي|يمكنني|استطيع|اقدر) (?:ان )?(?:نصاوب|نوجد|ندير|نطيب|نصايب|تحضير|اعداد|طبخ|احضر|اعد|نبيع)');

/* ── l'argent de la maison ── */
const FIXED = M('loyers?|bail|rent|electricite|electricity|internet|wifi|assurances?|insurance|abonnements?|gardiennage|femme de menage|lkra|kra|ddow|dow', '(?:ال)?(?:كرا|كراء|ايجار|ضو|كهرباء|كهربا|انترنت|تامين|سومه الكرائيه)'), MOVED = M('(?:pass\\w*|mont\\w*|augment\\w*|baiss\\w*|descendu\\w*|diminu\\w*) (?:a|de|maintenant)?|went (?:up|down)|gone (?:up|down)|rose|increased|(?:is|are) now|tle?3|tel3at|tla3|hbet|n9es|wella|wellat|wla|rje3', 'طلع\\S*|زاد\\S*|هبط\\S*|نقص\\S*|ولا|ولات|رجع\\S*|اصبح\\S*|صار\\S*|ارتفع\\S*');
const DRAW = M('(?:me|nous) (?:verser|payer|remunerer)|(?:peux|peut|dois|puis) (?:je |on )?(?:me |nous )?(?:prendre|sortir|retirer|verser|prelever) (?:combien|pour (?:moi|nous)|cb|chaque|par|ce|cette)|prendre pour (?:moi|nous)|(?:sortir|retirer|prendre|prelever) (?:de l argent|du cash|des sous) (?:pour moi|de (?:la boite|l entreprise|la societe|ma boite))|(?:mon|ma) (?:propre )?(?:salaire|paie|remuneration)(?: de (?:patron|gerant))?|pay (?:myself|ourselves)|take (?:out )?(?:for myself|home)|my own (?:salary|pay|wage)|nkhe?ll?e?ss? ra(?:s|ss)i|nakhod (?:l ?rassi|liya|lia)|nj?e?bb?ed (?:liya|lia|l ?rassi)', '(?:نخلص|نشد|ناخد|ناخذ|نجبد) (?:راسي|لراسي|ل راسي|ليا)|(?:ادفع|اخذ) لنفسي|راتبي (?:الخاص|كمالك)');
const ENTERED = M('(?:combien|nombre|cb|how many|ch7al|chhal) (?:de |d |mn |men |dyal )?(?:factures?|bills?|invoices?|fatourat?|facturat?)', '(?:شحال|كم) (?:من |ديال |د |عدد )?(?:ال)?(?:فاتوره|فواتير|فاكتور\\S*)'), TODUE = M('dois|doit|reste\\w*|due|owe|pay (?:for|this|next)|a (?:payer|regler)|sans|without|manqu\\w*|missing|refus\\w*|khass\\w*|ba9i\\w*', 'خاص\\S*|باقي\\S*|يجب|بلا|بدون|ناقص\\S*');
const FIXEDCOST = M('(?:charges?|couts?|frais|depenses?) (?:fixes?|obligatoires?|incompressibles?|recurrente?s?)|fixed (?:costs?|charges?|expenses?|overheads?)|overheads?|running costs?|(?:l)?charges? (?:tabta|tabtin|fixe)', '(?:ال)?(?:مصاريف|تكاليف|شارج|صواير|نفقات)(?:ي|نا|ك)? (?:ال)?(?:ثابت\\S*|تابت\\S*|قار\\S*)'), CHANGES = M('modifi\\w*|chang\\w*|corrig\\w*|edit|update|n?be?dd?e?l\\w*', '(?:ن|ا)?(?:بدل|غير|عدل)\\S*'), PAYW = M('pay\\w*|paierai|paierons|regl\\w*|vers\\w*|dois|doit|owe|(?:n|t|ka?n)?khe?a?ll?e?a?ss?\\w*', '(?:غ|غا)?(?:ن|ي|ت|كن)?خلص\\S*|(?:س)?[ان]?دفع\\S*|س?[ان]?ودي|س?[ان]ؤ?دي|اداء');

/* ── ce qui cloche ── */
const ODD = M('bizarres?|louches?|suspects?|suspectes?|etranges?|anorma\\w*|pas normal\\w*|weird|strange|suspicious|fishy|odd|unusual|mchboh\\w*|mechbouh\\w*|ghrib\\w*|machi normal', 'غريب\\S*|مشبوه\\S*|مشكوك\\S*|ماشي عادي\\S*|غير عادي\\S*'), WRONG = M('(?:quelque chose|qqch|qq chose|un truc|rien|des choses) (?:de |d |qui )?(?:anorma\\w*|bizarre|louche|cloche|(?:ne )?va pas|pas normal|etrange|inhabituel)|(?:y a|ya|il y a|y aurait) (?:t il )?(?:un|des|pas de) (?:problemes?|soucis?)|(?:est ce que |is |are )?(?:tout|everything|all) (?:va|est|marche|roule|is )?(?:bien|ok|okay|bon|normal|en ordre|fine|good|alright|in order|going well)|(?:anything|something) (?:is )?(?:wrong|unusual|off|strange|weird|odd|i should know|to worry)|any (?:problems?|issues?)|(?:chi|ay) (?:7aja|haja) (?:ghalta?|machi hiya|khayba|ghriba)|(?:chi|ay) (?:mochkil|mouchkil|machakil)|kolchi (?:mzyan|labas|bikhir|nadi|hani|mrigel)', '(?:شي|اي|هل هناك|هل يوجد|كاين) ?(?:شي |اي )?(?:حاجه |شي |امر )?(?:غالط\\S*|غير عادي\\S*|ماشي هي|خايب\\S*|غريب\\S*|خطا|مشكل\\S*|مشاكل)|كلشي (?:مزيان|هاني|بخير|لاباس|ناضي|مريكل)|كل شي (?:بخير|علي ما يرام|جيد|تمام)');
const OPENORD = M('(?:commandes?|orders?|tables?|tabs?|additions?|notes?) .{0,24}(?:pas encore|encore ouvert\\w*|en cours|en attente|still open|open|not (?:yet )?served|pending|ouvertes?|non servi\\w*|pas servi\\w*|unpaid|mazal\\w*|m7loul\\w*)|(?:open|pending|unserved) (?:orders?|tables?|tabs?)', '(?:طلبيات|طلبات|طبالي|طاولات|الطبالي|الطاولات|كوموند\\S*) .{0,16}(?:مفتوح\\S*|محلول\\S*|باقي\\S*|مازال\\S*|لم (?:تقدم|تخدم)|ما تخدمو\\S*|قيد)');
const LATEIN = M('en retard|late|m3ettel\\w*|me3tel\\w*|t3ettel\\w*|retardataires?', 'معطل\\S*|متاخر\\S*|تعطل\\S*|تاخر\\S*'), ANYBODY = M('quelqu un|anyone|anybody|someone|somebody|everyone|everybody|tout le monde|chi 7ed|chi hed|kolchi', 'شي حد|احد|الجميع|كلشي'), PAUSE = M('(?:en|f|on|on a|in|de) ?(?:la |l |a )?(?:pauses?|breaks?|poz)|lpause', '(?:ف|في) ?(?:ال)?(?:استراحه|بوز|بوزه|راحه)');

/* ── les impôts, dits autrement ── */
const FORGOT = M('oubli\\w*|rate\\w*|pas (?:encore )?(?:paye|declare|depose|regle)\\w*|en retard|retard|forgot\\w*|missed|late|(?:didn|haven|did not|have not) t? ?(?:pay|paid|file|filed)|nsit\\w*|nsina\\w*|ma ?khe?ll?e?stha?ch|ma ?khe?ll?e?st?ch|ma ?declar\\w*ch|t3ettel\\w*', 'نسيت\\S*|نسينا\\S*|ما ?خلصت\\S*ش|ما ?خلصتش|ما ?صرحت\\S*ش|تعطلت|تاخرت|لم (?:ادفع|اصرح|اود)|فاتني|التاخير|تاخير'), SAYS = M('dit|disent|affirme|pretend|soutient|says?|said|told me|tells me|(?:g|9|q)ali?a?t?(?: |)l?iya?|(?:g|9|q)alou? ?liya?|kaygoul\\w*', 'قال\\S*(?: لي| ليا)?|كيقول\\S*|يقول\\S*|تقول'), TRUE = M('c est (?:bien )?(?:vrai|juste|correct|ca)|vrai ou faux|(?:is )?(?:it|that) (?:true|right|correct)|true or false|wash? (?:bse7|s7i7|bessa7)|s7i7|bse7', 'صحيح|بصح|هل هذا صحيح');
const PENALTY = M('penalit\\w*|majoration\\w*|amendes?|astreintes?|fines?|penalt\\w*|cout\\w*|risque\\w*|cost\\w*|kaykell?ef|kelle?f|gharama\\w*|en plus|extra', '(?:ال)?(?:غرام|ذعير|عقوب|جزاء)\\S*|(?:كي|كت|ي|ت)?كلف\\S*'), EXCH = M('echang\\w*|exchang\\w*|swap\\w*|tbdil\\w*|tabdil\\w*|tebdil\\w*', '(?:ال)?(?:تبديل|تبدال|استبدال|استبدالات)\\S*');
/* « acheter du lait pour demain » : une chose précise se compte au stock ; « que dois-je déclarer » : la liste des échéances. */
/* « combien de poulet j'achète » demande une quantité, « combien j'achète le poulet » un prix. */
const QTY = M('(?:combien|cb) (?:de|d)|how (?:much|many) (?!do |am |are |is |did )\\w+|(?:ch7al|chhal) (?:d|dyal|men|mn)', '(?:شحال|كم) (?:د|ديال|من)'), ATPRICE = M('(?:a )(?:combien|cb)|quel prix|at what price|b ?(?:ch7al|chhal)', 'بشحال|بكم'), ORDERED = M('command\\w*|order\\w*|kay?tlb\\w*|kaytelb\\w*|tleb\\w*', '(?:كي|ي|ت)?طلب\\S*');
const BUYIT = M('achet\\w*|buy\\w*|purchase|command\\w*|order|nchri\\w*|njib\\w*|n9di\\w*|(?:il )?(?:me |nous )?faut|need|khassni|khasni|khassna', '(?:ن|ا|أ)شتري\\S*|نجيب\\S*|نقدي\\S*|(?:ا|ن)حتاج\\S*|(?:ا|ن)طلب\\S*|خاصني|خاصنا|يلزمني'), WHATDO = M('que|quoi|quels?|quelles?|qu est ce que?|qu|what|which|chno|chnou|achno|chniya|ach', 'شنو|اشنو|ماذا|شنه[يو]|اينا');
/* « l'impôt sur le revenu, sur les sociétés » : un impôt précis, pas la liste des échéances. */
const ONINCOME = M('(?:sur|on) (?:le |les |my |the )?(?:revenus?|societes?|benefices?|incomes?|profits?|salaires?)|income tax|corporate tax|company tax|(?:ir|is)(?= |$)|dkhel|dakhl|charikat?', '(?:على |ديال )?(?:ال)?(?:دخل|شركات|شركه|ارباح)');
const NEEDHANDS = M('(?:combien de |ch7al (?:dyal |men |d )?)(?:personnes?|monde|gens|bras|nas|wa7ed) .{0,18}(?:faut|besoin|mettre|mets|prevoir|khass\\w*|nkhdem\\w*)|(?:faut|besoin de|mettre|prevoir) combien de (?:personnes?|monde|gens|bras)|how many (?:people|hands|persons) .{0,14}(?:need|should|put|schedule)|ch7al khass\\w* (?:dyal |men |d )(?:l ?)?n?nas', '(?:كم|شحال) (?:خاصني|احتاج|نحتاج) (?:من|ديال|د) ?(?:ال)?(?:ناس|شخص|واحد)|(?:كم|شحال)(?: من| ديال| د)? (?:شخص\\S*|الناس|ناس|واحد) .{0,16}(?:حتاج|خاص|يلزم)\\S*');
const COMPANY = M('sarl(?: au)?|societes?|company|llc|incorporate', '(?:ال)?شركه|سارل|ش م م'), DIFF = M('differences?|diff|vs|versus|contre|compar\\w*|mieux|better|choisir|choose|passer|entre|between|lfer9|far9|7sen|ou|or|wla', 'الفرق|فرق|بين|ولا|او|ام|احسن|افضل|نختار'), KEEP = M('garde\\w*|conserv\\w*|archiv\\w*|keep\\w*|jete\\w*|jeter|throw (?:away|out)|n7tafe\\w*|n7e?f[dt]\\w*|nlou7|nrmi\\w*', '(?:ن|ا)?حتفظ\\S*|الاحتفاظ|نحتافظ\\S*|نحفظ|نلوح|نرمي|ارمي'), PAPERS = M('factures?|papiers?|documents?|justificatifs?|tickets?|bills?|invoices?|receipts?|records?|paperwork|books|l?wra9|l?wraq|fatourat|facturat', '(?:ب|ل)?(?:ال)?(?:فواتير|فاتوره|وثائق|اوراق|وراق|فاكتور\\S*|وصولات|لوراق)'), DURATION = M('ch7al khass\\w*|combien de temps|combien d annees?|pendant combien|jusqu a quand|quand|how long|how many years|until when|when can i|ch7al (?:mn |men |dyal |d )?(?:3am|l?we9t|l?wa9t|snin|3wam)|7ta(?:l)? (?:imta|fo9ach|fou9ach)', 'شحال خاص\\S*|(?:كم|شحال) (?:من |ديال |د )?(?:ال)?(?:وقت|عام|سنه|مده|سنوات)|(?:الي|حتي) متي|حتال فوقاش|(?:ال)?مده');

/* ── un client, un article ── */
const PAIDBACK = M('(?:donne|paye|regle|rembourse|rendu|verse|ramene|rapporte)(?:e|s|es)?|paid|pays|gave|gives|settled|khe?ll?e?a?ss?(?:ni|na)?|3tan[iya]\\w*|3tana|red|redd|rje?33?|jab|jabt?', '(?:خلص|عطاني|عطانا|عطات\\S*|رد|رجع|جاب|دفع|سدد|ادي|سلمني)\\S*'), CHQ = M('cheques?|chik|shik|traites?|lcn', '(?:ال)?(?:شيك|كمبيال)\\S*'), HERE = M('spen[dt]|spends|spending|bought|buys?|depens\\w*|achet\\w*|sre?f\\w*|se?rr?e?f\\w*|chra\\w*|chrat\\w*', '(?:ك|كي|كت)?(?:صرف|شر[اي]|اشتر|انفق)\\S*'), UNSEEN = M('(?:pas|plus|jamais) (?:re)?vue?s?|vien\\w* (?:encore|toujours|plus)|(?:haven|not|didn) t? ?(?:seen?|saw)|still (?:come|coming|comes)|ma ?cheft\\w*|ma ?chft\\w*|(?:ma ?)?b9a\\w* kay?ji\\w*', 'ما ?شفت\\S*|لم ار\\S*|(?:باقي|مازال|ما بقا\\S*) (?:كيجي|كتجي|يجي|تجي)');
const MAKEON = M('(?:gagne\\w*|fai[st]|fais on|perd\\w*|makes?|making|earn\\w*|lose|losing) (?:je |on |nous |i |we )?(?:vraiment |encore |really |still )?(?:de l argent|de la marge|des sous|du benefice|(?:any |good |real )?(?:money|profit|cash)|quelque chose|something)|rentables?|profitable|worth selling|(?:avec |a )?quelle marge|what (?:margin|markup)|(?:ka?n|n)rbe7 f|rab7 f', '(?:نربح|كنربح|رابح\\S*) (?:ف|في|من)|مربح\\S*'), WHATMARGIN = M('(?:quelle|what|which) (?:marge|margin|markup|profit)|(?:ch7al|chhal) (?:dyal |d )?(?:rbe7|la marge)', '(?:اي|شحال|كم) (?:من |ديال )?(?:ال)?(?:ربح|هامش|مارج)'), DORMANT = M('(?:qui|ce qui|qu est ce qui) (?:dort|traine)\\w*|dorm?(?:t|ent) (?:en|au|sur|dans|depuis)|sur les bras|(?:pas|plus|jamais|rien) (?:ete )?vendue?s?|(?:hasn|haven|has not|have not|didn|did not|never|not) ?t? ?(?:been )?(?:sold|sell|moved)|unsold|sitting (?:on|in|there)|stuck in stock|na3s\\w*|ma ?tba3\\w*ch|ma ?tbe3\\w*ch|ma ?kaytba3\\w*ch|ma ?t7errek\\w*ch', '(?:لم|ما) (?:تبع|يبع|تباع|يباع|تتباع|يتباع)\\S*|ما ?تباع\\S*ش|ما ?كيتباع\\S*ش|ناعس\\S*|راكد\\S*|غير مباع\\S*|لم يتم بيع\\S*|لم نبع\\S*');
const BUYMORE = M('(?:n?zid|n3awe?d|n3awed) (?:nchri|njib|n9di|n9adi)|buy (?:more|some more)|racheter|(?:en )?(?:reprendre|recommander|acheter (?:plus|encore|d autres))|(?:order|get) more', '(?:نزيد|نعاود) (?:نشري|نجيب|نقدي)|(?:اشتري|اطلب) (?:المزيد|اكثر|مزيدا)'), GETSIZE = M('(?:run\\w*|sell\\w*|sold) out|manqu\\w*|fini\\w*|epuis\\w*|partent? (?:le plus )?vite|en premier|first|kay?salia?|kaytsala\\w*', 'كيسالي\\S*|كتسالي\\S*|تنفد|ينفد|كيتقاد\\S*'), GAP = M('loin|pres|proche|far|close|en suis|on track|where am i|ou j en suis|fin wselt?\\w*|wselt?|manque\\w*|reste\\w*|left|remaining|missing|ba9i\\w*|khass\\w*|short', 'بعيد|قريب|وصلت|وصلنا|باقي\\S*|ينقص\\S*|خاص\\S*|ناقص\\S*|تبقي');
const COLORS = M('couleurs?|colou?rs?|coloris|alwan|loun|lwan', '(?:ال)?(?:لون|الوان)');
const LOWEST = M('(?:plus|le) (?:bas|basse|petit|petite|faible)|lowest|smallest|weakest|sgher|sghir|9lil', '(?:ال)?(?:اقل|اصغر|اضعف|صغر)');
const MORE = /(?<![a-z\d.])(\d+) (?!dh|%|h |heures?|jours?|days?|mois|months?)(?:\S+ ){0,4}?(?:de plus|en plus|more|extra|zayd\S*|زايد\S*|زياده|اضافي\S*|اكثر)(?= |$)|(?<![a-z\d.])(?:more|extra) (\d+)/;

const AHEAD = /^(?:tomorrow|next_|rest_of_)|^2027/, ONEMONTH = /^\d{4}-\d{2}$|^last_month$|^\d{4}-q\d$|^last_quarter$/i;
/* Rend null quand la phrase n'a aucune de ces tournures. */
export function everyday(c, go, x) {
  const { has, say, dh, pc, any, iff, P, ps, W, T, s0, flags } = c, { it, item, month } = x, who = c.person(), sup = c.supplier(), cl = c.client(), cat = c.cat(), named = it || who || sup || cl, sum = dh[0] ?? any.find((v) => v >= 20), past = P && !x.ahead && !AHEAD.test(P) ? P : undefined, hourQ = say(HOURQ) || has('when') && !P, asks = has('howmuch', 'which', 'who', 'how', 'is', 'when') || /\?/.test(s0);

  /* « le loyer est passé à 15 000, change ça » : une charge se corrige sur sa page, ce n'est ni une vente ni un prix de la carte. */
  if (!iff && say(FIXED) && say(MOVED) && (sum >= 50 || pc.length) && !has('howmuch', 'why', 'deduct', 'vat', 'team') && !sup) return go('how_to', { free: 1, topic: 'charges' }, null, 0.9);

  /* « combien de clients demain ? », « il me faut combien de serveurs samedi ? » : ce que promettent les mêmes jours. */
  if (x.ahead && ps.length === 1 && !named && !cat && !iff && !sum && has('howmuch')) {
    if ((has('team') || say(NEEDHANDS)) && !/\.\.|week|month|^\d{4}-\d\d$/.test(P) && !has('salary', 'paid', 'client', 'charge', 'cost', 'hour') && (!has('work') || say(BUYIT))) return go('forecast', { free: 1, period: P }, 'staff', 0.9);
    if (has('client', 'ticket') && !has('team', 'new', 'lost', 'debt', 'points', 'avg', 'phone')) return go('forecast', { free: 1, period: P }, 'tickets', 0.9);
  }

  /* « mon meilleur jour de la semaine », « le plus calme » : lundi, mardi… sur trois mois ; ni la date du record, ni cette semaine seule. */
  if ((say(BESTDAY) || say(LOWDAY)) && OFTHEWEEK.test(s0) && !named && !cat && !iff) return go('sales', { free: 1, period: past && !/week/.test(past) ? past : 'last_3_months', by: 'weekday' }, 'weekday', 0.92, { heard: ['calme', 'faible', 'creux', 'quietest', 'slowest', 'weakest'] });
  /* ── quand ça marche ── */
  if (!it && !who && !sup && !iff && !has('supplier', 'stock', 'expense', 'salary', 'opening', 'vat', 'tax') && (say(CROWD) || say(PEOPLE) && has('best', 'worst') || say(SELLMOST))) {
    const calm = say(EMPTYW) || say(SELLMOST) && say(SELLLEAST);
    if (hourQ && !say(DAYQ)) return go('sales', { free: 1, period: past || 'last_30_days', by: 'hour' }, calm ? 'calm' : 'hour', 0.9);
    if (say(DAYQ) && !say(CLOSE)) return go('sales', { free: 1, period: past || 'last_3_months', by: 'weekday' }, 'weekday', 0.9);
  }
  /* « le midi ou le soir, lequel rapporte le plus ? » : les deux moments, côte à côte. */
  const k1 = c.hours && !iff && !who && !has('opening', 'team', 'work', 'remind', 'set', 'client') ? clock(s0) : null, k2 = k1 && clock(k1.rest);
  if (k2 && k2.hours && k2.hours !== k1.hours && !k1.days.length && !k2.days.length && (has('best', 'worst', 'compare', 'which', 'sale', 'did', 'profit', 'units') || say(OR))) return go('sales', { free: 1, period: past || 'last_30_days', by: 'hour', item: it ? item : undefined, category: !it && cat ? cat.names[0] : undefined }, 'day_parts', 0.9, { about: [k1.hours, k2.hours] });
  const wds = [...new Set(T.found.filter((f) => f.wd != null).map((f) => f.wd))];
  if (wds.length === 2 && !T.found.some((f) => f.before || f.next) && !named && !iff && (say(BEAT) || has('compare', 'which', 'best', 'worst'))) return go('sales', { free: 1, period: 'last_3_months', by: 'weekday' }, 'two_days', 0.9, { about: wds });
  if (!named && !cat && !iff && ps.length === 1 && say(BEAT) && !has('client', 'stock', 'expense', 'left', 'salary', 'profit', 'vat', 'tax')) { const now = NOW.find((/** @type {any} */ [r]) => r.test(P)); if (now) return go('sales', { free: 1, period: now[1], compare: P }, 'compare', 0.9); }
  if (say(DAYQ) && say(CLOSE) && !hourQ && !named && !has('client', 'team') && !/^(?:today|tomorrow|next_)/.test(P || '')) return go('sales', { free: 1, period: 'last_90_days', by: 'weekday' }, 'open_day', 0.88);
  if (say(BESTDAY) && !named && !cat && (say(ONEDAY) || P === 'all' || !P && has('best')) && !say(CROWD) && !iff) return go('sales', { free: 1, period: past || 'all', by: 'day' }, 'best', 0.88);
  if (say(WHATSELLS) && !named && !cat && !has('dead', 'worst', 'why', 'howmuch', 'size') && !say(DORMANT)) return go('sales', { free: 1, period: past || (c.hours ? 'this_month' : month), by: 'item', order: say(ORDERED) ? 'quantity' : 'best', hours: c.hours || undefined }, null, 0.9);

  /* ── l'équipe ── */
  if ((has('avg') && (has('ticket') || say(M('panier|basket', 'السله')))) && !who && !it && (has('who') || has('team'))) return go('sales', { free: 1, period: past || month, by: 'seller' }, 'avg_ticket', 0.9, has('worst') || say(LOWEST) ? { about: 'worst' } : undefined);
  if (has('worst') && !who && !it && !cat && (has('who') || has('team')) && !has('size') && !say(COLORS) && !has('item', 'category', 'hour', 'cost', 'salary', 'client', 'work', 'day') && (has('sale') || has('team'))) return go('sales', { free: 1, period: past || month, by: 'seller' }, 'last_seller', 0.88);
  if (say(PAUSE) && (has('who', 'howmuch', 'team') || who || / من (?:هو |هم )?(?:في|ف) /.test(s0)) && !has('sale')) return go('shop_info', { free: 1, what: 'on_shift' }, 'pause', 0.9);
  if (say(LATEIN) && (has('who', 'team') || who || say(ANYBODY)) && !cl && !sup && !has('client', 'debt', 'bill', 'paid', 'vat', 'tax', 'cnss', 'declare', 'salary') && (!P || P === 'today')) return go('shop_info', { free: 1, what: 'on_shift' }, 'late', 0.9);

  /* ── l'argent de la maison ── */
  if (say(DRAW) && !named && !has('cnss', 'vat', 'tax', 'deduct', 'client', 'supplier') && asks) return go('profit', { free: 1, period: past && !/^(?:this_month|today|this_week)$/.test(past) ? past : 'last_month' }, 'draw', 0.9);
  if (say(FIXEDCOST) && !named && !sum && !has('cnss', 'deduct', 'add', 'where', 'remove') && !say(CHANGES)) return go('profit', { free: 1, period: past && !/^(?:this_month|today|this_week)$/.test(past) ? past : 'last_month' }, 'fixed', 0.9);
  if (say(ENTERED) && !named && !say(TODUE) && !has('vat', 'debt', 'late', 'deduct')) return go('expenses', { free: 1, period: past || month }, 'bills', 0.9);
  if (has('discount') && has('howmuch') && !named && !pc.length && !sum && !has('client') && (has('sale') || say(M('perd\\w*|coute\\w*|lost|losing|cost|khser\\w*|kankhser|kan?khsse?r', '(?:ك|كن|ن)?خسر\\S*|كلف\\S*|يكلف\\S*')))) return go('sales', { free: 1, period: past || month }, 'discounts', 0.9);
  if (has('goal') && !it && !sum && !has('profit', 'set', 'remind') && say(GAP) && !(P && AHEAD.test(P))) return go('goal', { free: 1, month: W.today.slice(0, 7) }, null, 0.9);

  /* ── ce qui cloche ── */
  if (say(ODD) && has('ticket', 'cancel', 'sale', 'drawer') && !it && !cl) return go('cancellations', { free: 1, period: past || month }, 'theft', 0.9);
  if (say(WRONG) && !named && !sum && !has('ticket', 'cancel', 'sale', 'stock', 'client', 'team', 'vat', 'tax', 'cnss', 'price', 'expense', 'salary', 'drawer', 'bill') && !(P && !/^(?:today|this_week|last_30_days)$/.test(P))) return go('today_list', { free: 1 }, null, 0.88);
  if (W.kitchen && say(OPENORD) && !has('supplier') && !sup && (!P || P === 'today')) return go('how_to', { free: 1, topic: 'tables' }, null, 0.86);

  /* ── les impôts, dits autrement ── */
  if (say(KEEP) && say(PAPERS) && say(DURATION)) return go('tax_rule', { free: 1, topics: ['keep_papers'] }, null, 0.9);
  if (say(COMPANY) && has('ae', 'flat') && say(DIFF) && !has('howmuch') && !sum) return go('tax_rule', { free: 1, topics: [has('flat') && !has('ae') ? 'cpu_rules' : 'ae_rules', 'company_tax'] }, null, 0.9);
  if (has('vat') && pc.length && !it && !sup && !iff && (say(SAYS) || say(TRUE)) && !sum) return W.vat ? go('tax_rule', { free: 1, topics: ['vat_rates'] }, 'claim', 0.92, { about: [Math.abs(pc[0].v), W.vat] }) : go('taxes', { free: 1, what: 'vat' }, null, 0.88);
  if (say(FORGOT) && !named && !sum && !has('bill', 'expense', 'deduct') && past && ONEMONTH.test(past)) {
    if (has('vat') && W.takesVat) return go('taxes', { free: 1, what: 'vat', period: past, paid_on: W.today }, 'forgot', 0.9);
    if (has('cnss') && !has('vat')) return go('taxes', { free: 1, what: 'cnss', period: past, paid_on: W.today }, 'forgot', 0.9);
    if (W.regime === 'ae' && has('declare', 'tax') && !has('vat', 'cnss')) return go('taxes', { free: 1, what: 'auto_entrepreneur', period: past, paid_on: W.today }, 'forgot', 0.9);
  }
  /* « combien coûte le retard ? » : juste après une déclaration, le vrai chiffre si on paie aujourd'hui ; sinon, la règle. */
  if (has('late') && (has('howmuch', 'cost') || iff || say(PENALTY)) && !named && !cat && !sum && !P && !has('team', 'who', 'hour', 'sale', 'bill', 'order', 'delivery', 'client', 'debt')) {
    const L = c.prev && c.prev.calls && c.prev.calls[c.prev.calls.length - 1], a = L && L.name === 'taxes' && /^(?:vat|auto_entrepreneur|cnss)$/.test((L.args || {}).what || '') ? L.args : null, other = a && (has('vat') && a.what !== 'vat' || has('cnss') && a.what !== 'cnss');
    if (a && !other) return go('taxes', { free: 1, what: a.what, period: a.period, paid_on: W.today }, 'forgot', 0.93);
    if (has('cnss') || !has('vat', 'tax', 'declare') && a && a.what === 'cnss') return go('tax_rule', { free: 1, topics: ['late_cnss'] }, null, 0.9);
    if (say(PENALTY) || has('howmuch', 'cost')) return go('tax_rule', { free: 1, topics: ['late'] }, null, 0.88);
  }
  if (has('tax') && has('howmuch') && !named && !sum && !say(ONINCOME) && !has('vat', 'cnss', 'late', 'rate', 'deduct', 'company', 'cap', 'salary', 'bill') && say(PAYW)) {
    if (P === '2027') return go('taxes', { free: 1, what: { ae: 'auto_entrepreneur', none: 'dates', cpu: 'flat' }[W.regime] || 'income' }, 'next_year', 0.88);
    if (!P || /^(?:this_month|next_month|rest_of_month)$/.test(P)) return go('taxes', { free: 1, what: 'dates' }, null, 0.88);
  }

  /* ── un client ── */
  if (cl && has('points') && has('lower', 'remove', 'add') && any.length && !has('howmuch', 'which')) return go('how_to', { free: 1, topic: 'loyalty' }, null, 0.88);
  if (cl && !sup && sum > 0 && (W.debtors || []).includes(cl.names[0]) && say(PAIDBACK) && !say(CHQ) && !iff && !has('howmuch', 'when', 'remind', 'write', 'expense')) return go('customers', { free: 1, what: 'debts', name: cl.names[0] }, 'paid_back', 0.9, { about: sum });
  if (cl && !sup && !it && !sum && say(HERE) && !has('debt', 'points', 'write', 'remind')) return go('customers', { free: 1, name: cl.names[0], period: past }, null, 0.9);
  if (cl && !sup && !it && say(UNSEEN) && !has('debt', 'points', 'write', 'remind', 'sale')) return go('customers', { free: 1, name: cl.names[0] }, 'visit', 0.9);

  if (has('declare') && say(WHATDO) && !named && !sum && !iff && !has('vat', 'cnss', 'bill', 'sale', 'team', 'late', 'how', 'salary', 'expense', 'when', 'where', 'cash') && !say(FORGOT) && (!P || /^(?:this_month|next_month|\d{4}-\d\d)$/.test(P))) return W.regime === 'ae' ? go('taxes', { free: 1, what: 'auto_entrepreneur', period: past }, null, 0.9) : go('taxes', { free: 1, what: 'dates', period: P || undefined }, null, 0.9);

  /* ── un article ── */
  if (x.ingredient && !(it && it.full) && say(BUYIT) && !(say(BUYS) && !say(QTY) && !P) && (!P || AHEAD.test(P)) && !sup && !cl && !dh.length && !iff && !has('sale', 'price', 'cost', 'expense', 'margin', 'why', 'how', 'where', 'delivery', 'write')) return go('stock', { free: 1, item: x.ingredient, until: P || undefined }, 'order', 0.9);
  if (W.shelves && say(EXCH) && !it && !who && !sup && !iff && !dh.length && !has('how', 'price', 'set', 'write')) return go('sales', { free: 1, period: past || month }, 'exchanges', 0.88);
  /* « شحال باقي من الكفتة » : ce qui reste, jamais ce qui s'est vendu. */
  if (it && has('left') && !c.size && !cl && !who && !sup && !iff && !dh.length && !pc.length && !has('sale', 'profit', 'margin', 'price', 'paid', 'debt', 'expense', 'size', 'client', 'day', 'order', 'dead') && (!P || P === 'today')) return go('stock', { free: 1, item }, null, 0.9);
  if (it && say(CANMAKE) && !dh.length && !any.length && !say(ATPRICE) && has('howmuch') && !has('price', 'margin', 'profit', 'cost') && !P) return go('stock', { free: 1, item }, null, 0.9);
  const cup = !it && MORE.test(s0) ? c.coffee() : null, dish = it ? item : cup && cup.names[0], add = MORE.exec(s0);
  if (dish && add && !dh.length && !pc.length && has('sale', 'profit', 'margin', 'did') && has('howmuch', 'profit', 'margin')) return go('item', { free: 1, item: dish }, 'more', 0.9, { about: { n: +(add[1] || add[2]), per: flags.perDay || / (?:par jour|a day|per day|every day|chaque jour|f nhar|kol nhar) /.test(s0) || /ف ?النهار|كل نهار|في اليوم|كل يوم/.test(s0) ? 'day' : flags.perWeek ? 'week' : flags.perMonth ? 'month' : null } });
  if (it && !cl && !P && !dh.length && !pc.length && !iff && !has('best', 'worst', 'why', 'compare', 'down', 'team') && !(has('which') && !say(WHATMARGIN)) && (say(MAKEON) || has('margin'))) return go('item', { free: 1, item }, 'margin', 0.9);
  if (it && say(BUYMORE) && !has('client', 'sale') && !sup) return go('stock', { free: 1, item: !W.shelves && x.ingredient ? x.ingredient : item, size: c.size || undefined }, 'order', 0.88);
  if (W.shelves && say(DORMANT) && !it && !cat && !cl && !who && !has('client', 'team', 'expense')) return go('stock', { free: 1, what: 'dead' }, null, 0.9);
  if (W.shelves && has('size') && say(GETSIZE) && !it && !cat && !has('sale')) return go('stock', { free: 1, what: 'low' }, null, 0.86);
  return null;
}
