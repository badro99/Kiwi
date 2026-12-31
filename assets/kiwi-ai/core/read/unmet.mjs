/* Kiwi AI · ce que la phrase demande en plus, et que la recherche trouvée ne rend pas.
 *
 *   « les trois dernières visites de Hanane »           la fiche n'en montre qu'une : l'IA le dit
 *   « rappelle-moi quand la facture tombe »             un moment, pas un texte à noter
 *   « bla li 3tithom cadeau »                           une exception racontée, pas un rayon
 *   « which client came in the most »                   le plus de visites, pas la plus grosse dépense
 *   « comment j'annule un ticket »                      le geste à la caisse, pas la liste des annulations */
import { moment } from './moment.mjs';
import { period } from '../period.mjs';
import { resumeScope } from './resume.mjs';
import { readCoverage } from './coverage.mjs';
import { DAYGOAL } from './exactly.mjs';
import { OVERDUE } from './owing.mjs';
import { motif as M, norm } from './norm.mjs';

const FEW = '(?:\\d{1,2}|two|three|four|five|few|deux|trois|quatre|cinq|six|dix|jouj|tlata|rb3a|khmsa|جوج|تلاته|ثلاث|اربع|خمس)';
const VISITS = M(`(?:last|past|dernier\\w*|akher|lekhrin|lakhrin) ${FEW} (?:last |dernier\\w* )?(?:visits?|visites?|fois|times|passages?|merrat|marrat)|${FEW} dernier\\w* (?:visites?|fois|passages?)|(?:toutes|chaque|liste (?:de|des)|every|all|each) (?:ses |les |his |her |their |the )?(?:visites?|visits?|passages?)`, `(?:اخر )?${FEW} (?:زيارات|مرات|المرات)(?: الاخيره)?|(?:كل|جميع|كاع) (?:ال)?زيارات\\S*`);
const FORWHAT = M('(?:for|sur|pour|de) (?:which|what|quel\\w*|quoi)|(?:3la|dyal|d) (?:ach|achmen|chno|achno|chnou)|which (?:piece|item|article|product)s?', '(?:علي|ديال|د) ?(?:اش|شنو|شمن|اشمن)|(?:علي|عن) (?:ماذا|اي)|مقابل ماذا');
const WHENEVER = /^\s*(?:when(?:ever)?|if|once|quand|lorsque?|si|dès|des que|as soon as|mli|melli|fach|ila|ملي|فاش|الى|إلى|إيلا|ايلا|إذا|اذا|عندما|حين|لما)(?![\p{L}\d])/iu;
const DATEONLY = /^(?:(?:le|la|l|ce|cette|on|at|a|à|vers|in|the|this|next|f|fl|nhar|m3a|في|يوم|نهار|على|مع|الساعة)?\s*(?:lundi|mardi|mercredi|jeudi|vendredi|samedi|dimanche|(?:mon|tues|wednes|thurs|fri|satur|sun)day|matin|soir|midi|morning|evening|afternoon|noon|apr[eè]s|sba7|l3chiya|demain|tomorrow|ghedda|ghda|غدا|غدًا|صباحا|مساء|الصباح|العشية|(?:ال)?(?:اثنين|إثنين|ثلاثاء|أربعاء|خميس|جمعة|سبت|أحد)|\d{1,2}\s?(?:h\d{0,2}|:\d{2}|am|pm)?)[\s,.]*)+$/iu;
const WEEKGOAL = M('(?:l ?)?(?:objectif|obj|goal|target|cible)\\w* (?:de |d |du |of |for |the |pour |dyal |cette |la |l |had |this )*(?:semaines?|s?simana|weeks?|weekly|hebdo\\w*|hebdomadaire)|weekly (?:goal|target)', '(?:ال)?هدف\\S* (?:ديال |د |هاد |ل |هذا )*(?:ال)?(?:اسبوع\\S*|سيمانه)');
export const VARIANT = M('couleurs?|coloris|tailles?|colou?rs?|sizes?|variantes?|variants?|declinaisons?|loun|lwan|alwan|taya|9yas|deja (?:cree?|existant\\w*|fait\\w*)|existing|already (?:created|there|in)', '(?:ال)?(?:لون|الوان|مقاس|مقاسات|قياس|قياسات|طاي)\\S*|موجود\\S*');
export const ALREADY = M('deja (?:cree?|existant\\w*|fait\\w*)|existing|already (?:created|there|in)', 'موجود\\S*'),
  SWAPIT = M('echang\\w*|exchang\\w*|swaps?|swapping', '(?:ال)?(?:استبدال|تبديل|تبدال)\\S*|(?:ا|ن|كن|ي|كي)?ستبدل\\S*'), SWAPISH = M('n?b[ae]?dd?e?l\\w*|tbd[ei]*l\\w*|tebd[ei]*l\\w*', '(?:ا|ن|كن|ي|كي|ت|كت)?بدل\\S*'),
  PIECE = M('pieces?|clients?|clientes?|klian\\w*|kliy?an\\w*|customers?', '(?:ال|ل)?(?:قطعه|قطع|بياسه|بياس|زبون\\S*|كليان\\S*|عميل)'), HEARD = 'exchange exchanging swap swapping another other piece autre echange echanger echanges'.split(' ');
/* « une remise sur un ticket » se fait en caisse ; « une promo » se prépare d'avance. */
export const ONTICKET = M('(?:sur|a|f|on|to|dyal|l) (?:(?:un|une|le|la|wa7ed|chi|a|the|had) )?(?:l)?(?:tickets?|ventes?|clients?|klian\\w*|commandes?|addition|factures?|bills?|orders?|sales?|customers?|tiki\\w*)|(?:en|f la|f l) ?caisse|at the till', '(?:ف|على|ل|ديال)(?: ?(?:شي|واحد) )? ?(?:ال)?(?:تيكي|تذكره|بيعه|كليان|زبون|فاتوره|الصندوق|لاكيس)');
export const UNDO = M('(?:annule[rz]?|(?:ka|kan)?[nty]?an+ul+[aeiy]\\w*|cancel|void|undo|supprimer?|delete|remove|lghi|nlghi|nel?ghi|nmse7|n7eyed|reverse) (?:\\w+ ){0,3}(?:tickets?|ventes?|sales?|bons?|commandes?|orders?|tiki\\w*|transactions?)', '(?:(?:ن|كن|كا?ن)?(?:لغي|حيد|مسح)|الغي|الغاء) (?:\\S+ )?(?:(?:ال)?(?:تيكي|تذكره|بيع\\S*|طلب\\S*|فاتوره))'); export const HOWTO = M('comment|how|kifach|kifash|kif|chno ndir|que faire', 'كيفاش|كيف|شنو ندير');
const WRONGPAY = M('(?:instead of|au lieu (?:de|d)|a la place|f blast|blast|mistake|erreur|par erreur|bl?ghalat|trompe\\w*|wrong)', 'بدل|بلاصه|بالغلط|غلط\\S*|عوض');
const CAMEMOST = M('(?:vien\\w*|venue?s?|pass\\w*|came?|comes?|visit\\w*|kayji\\w*|ja|jat|kateji|katji) (?:\\w+ ){0,3}(?:(?:le |la )?plus(?: souvent)?|(?:the )?most(?: often)?|kter|ktar|bezzaf)|(?:most|plus de|le plus de|kter) (?:visits?|visites?|passages?|merrat)|(?:le |the )?(?:plus|most) (?:frequent\\w*|regulier\\w*|regular)', '(?:كيجي|كتجي|جا|جات|يزور\\S*|زار\\S*|ياتي) (?:\\S+ ){0,2}(?:كتر|كثر|اكثر|بزاف)|اكثر (?:\\S+ )?(?:زياره|زيارات|تردد\\S*)');
const TOLD = / (?:bla|bela|sans|sauf|hors|except|without|excluding|not counting|men ghir|mn ghir|illa|بلا|من غير|ما عدا|باستثناء|الا|بدون) (?:had |dok |hadok |tous |all |ga3 |كاع |هاد |دوك |هادوك )*(?:li|lli|elli|ceux|celles|those|the ones|ones|اللي|لي|الذين|اللذين|التي) /;
/* « ch7al 3la soufiane » : ce qu'il doit */
const RANKEDDEBT = M('doit le plus|owes (?:me |us )?(?:the )?most|biggest debtor|plus gros debiteur|(?:3lih|kaysal) (?:kter|ktar)', 'اكثر (?:واحد )?(?:مدين|عليه)|عليه (?:كتر|اكثر)');
const ONTHEM = M('(?:ch7al|ch?hal|chhal|sh7al|cha7al) (?:mazal |ba9i |ba9ya )?(?:3la|3li[hk]a?|3lih|3liha)', '(?:شحال|كم) (?:مازال |باقي )?(?:علي|عليه|عليها)');
const FIRST = M('(?:le |la )?plus|meilleur\\w*|most|best|top|kter|ktar|ktr|a7sen|a7san|number one|numero un', 'اكثر|كثر|كتر|احسن|افضل'), GOODS = M('articles?|items?|products?|produits?|plats?|dish(?:es)?|selling|seller|sel3a|7aja|makla', '(?:ال)?(?:طبق|اطباق|منتج|منتوج\\S*|سلعه|حاجه|ماكله|اكله)');
const PLATE = M('plats?|dish(?:es)?|meals?|makla|tbe9|tba9|tabsil', '(?:ال)?(?:طبق|اطباق|وجبه|وجبات|ماكله|اكله|اكلات|طبسيل)'), DRINK = /boisson|drink|beverage|مشروب/i;
const SETPRICE = /^\s*(?:(?:please|pls|svp|stp|s['’]il (?:te|vous) pla[iî]t|can you|could you|tu peux|vous pouvez|je veux|i want to|bghit|3afak|عافاك|بغيت)\s+)*(?:raise|increase|lower|reduce|drop|cut|bump(?: up)?|change|update|edit|augmenter?z?|monter?z?|baisser?z?|changer?z?|modifi(?:e|er|ez)|n?zid|n9e?s|n?bdd?e?l|n?beddel|tl?le3|hbb?et|نزيد|زيد|نقص|بدل|نبدل|طلع|هبط|غير|ارفع|خفض)(?![\p{L}\d])/iu, PRICEW = M('prix|price|tarif|taman|ttaman|soma', '(?:ال|ب|ف)?(?:ثمن|تمن|سعر|سومه)');
const AGED = M('depuis (?:plus|au moins|plusieurs|longtemps|\\d|un|deux|trois)|for (?:more than|over|at least|\\d|a month|months|weeks)|(?:older|longer) than|since (?:more|over)|(?:il y a |ya )?plus d(?:e|) (?:un|une|deux|trois|\\d+) (?:mois|semaines?|jours?)|(?:kter|ktar) (?:men|mn) (?:chher|chhar|simana|\\d+ (?:youm|yom|nhar|chhar))|hadi (?:kter|chher|chhar|bezzaf)', '(?:منذ|من) (?:اكثر|ازيد)|(?:كتر|كثر|اكثر|ازيد) من (?:شهر|شهرين|سيمانه|اسبوع|\\d+ (?:يوم|ايام|شهر))|هادي (?:كتر|شهر|بزاف)');
const COLOURS = M('noirs?|noires?|black|k7el|ke7la|ka7la|blancs?|blanches?|white|byed|bida|beiges?|rouges?|red|7mer|7emra|bleus?|bleues?|blue|zre9|zer9a|verte?s?|green|khder|khedra|camel|ivoire|ivory|gris\\w*|gr[ae]y|marron|brown|9ehwi|roses?|pink|(?:taille|size|taya|t) ?(?:xs|s|m|l|xl|xxl|\\d\\d)|couleurs?|colou?rs?|loun', '(?:ال|ب|ف)?(?:كحل|كحله|اسود|سوداء|ابيض|بيض|بيضه|بيضاء|بيج|احمر|حمر|حمره|حمراء|ازرق|زرق|زرقه|زرقاء|اخضر|خضر|خضره|خضراء|رمادي|قهوي|بني|وردي|لون|اللون|باللون|فاللون|مقاس|طاي)');
const SENDIT = /^\s*(?:(?:please|pls|svp|stp|je veux|i want to|bghit|3afak|عافاك|بغيت|غيت)\s+)*(?:send|write|envoi(?:e|er|ez)|envoyer|[eé]cri(?:s|re|vez)|pr[eé]pare[rz]?|n?sifet?|n?seft|n?ktb|n?kteb|نصيفط|صيفط|نصيفطو|سيفط|ارسل|أرسل|كتب|نكتب|اكتب)(?![\p{L}\d])/iu, MESSAGEW = /(?:message|msg|whats ?app|sms|text|ميساج|مساج|ميسج|رسالة|رسالة|واتساب|واتس)/iu;
/* « عقل ليا عافاك على … » : la note commence après la demande */
const PLEASENOTE = /^(?:ليا|لينا|لي|liya|lia|lina)\s+(?:(?:عافاك|عفاك|الله يخليك|3afak|3afek|svp|stp)\s+)?(?:(?:على|عل|بلي|باللي|أن|3la|bli|belli)\s+)?(?=\S)/iu;
const FIXEDW = M('loyer|rent|lkra|kra|charges? fixes?|(?:en|de) fixes?|fixed (?:costs?|charges?)|redal|lydec|internet|electricite', '(?:ال)?(?:كرا|كراء|مصاريف (?:ال)?قار\\S*|تكاليف (?:ال)?ثابت\\S*)');
const PAYW = M('salaires?|la paie|les paies|salar(?:y|ies)|wages?|payroll|lkhlass|khlass|lkhedma dyalhom|mandats?', '(?:ال)?(?:رواتب|راتب|اجور|اجره|خلاص|خلصه)');
const CLOSED = M('z|le z|cloture\\w*|closed|closing|yesterday|hier|lbare7|lbar7|deja (?:ferme|encaisse|paye)\\w*|last week|mois dernier|archive\\w*', '(?:ال)?(?:بارح|مسدود|مغلق\\S*|امس)|زيد');
const RIGHTS = M('permissions?|autorisations?|(?:les |ses |leurs? )?droits?|acces|access|roles?|sala7iyat', '(?:ال)?صلاحيات\\S*');
const HISONE = M('(?:pour|a|for|to) (?:lui|elle|him|her)|(?:lui|him|her) (?:envoyer|ecrire|rappeler)|(?:send|write|remind|text) (?:him|her)|(?:envoi\\w*|envoy\\w*|ecri\\w*|redig\\w*|rappell?\\w*|relanc\\w*|prepar\\w*) (?:le|la|lui)(?! (?:rappel|message|relance|facture|liste|note))|lih|liha', 'له|لها|ليه|ليها');
export const HUES = 'couleur couleurs coloris color colors colour colours loun lwan alwan لون اللون الوان الالوان فالوان بالوان'.split(' ');
export const WHICHHUE = M('(?:quel(?:le)?s?|which|what|all|each|toutes les|toutes|les|kol|ga3|achmen|chmen|chmn|ach ?men|ash ?men|ina) (?:couleurs?|coloris|colou?rs?|loun|lwan|alwan)|par couleur|by colou?r', '(?:و)?(?:ب|ف)?(?:اش|شمن|اشمن|اي|كل|جميع|كاع|حسب|شنو|شنوما|شنو هما) (?:من )?(?:ال)?(?:لون|الوان)');
const HUEW = M('couleurs?|coloris|colou?rs?|loun|lwan|alwan', '(?:ال|ب|ف)?(?:لون|الوان)'), SIZEW = M('(?:quel(?:le)?s?|chaque|which|what|all|each|toutes les|toutes|les|kol|f ?koul(?:la)?|f ?kol|ga3|achmen|chmen|chmn|ach ?men|ash ?men|ina) (?:tailles?|sizes?|taya|9yas|9iyas)|par taille|by size', '(?:و)?(?:ب|ف)?(?:اش|شمن|اشمن|اي|كل|جميع|كاع|حسب) (?:من )?(?:ال)?(?:مقاس|مقاسات|قياس|قياسات|طاي)');
const SHORT = /^(?:today|yesterday|last_weekend|this_weekend|last_\w+day|\d{4}-\d\d-\d\d)$/, LONG = /^(?:\d{4}-\d\d|(?:this|last)_(?:month|quarter)|this_year|\d{4})$/;
const EARNQ = M('gains?|marges?|margin|profit|benefices?|reste\\w*|rapport\\w*|gagn\\w*|earn\\w*|rb[ae]?7|combien|how much|ch7al|chhal', '(?:ال)?(?:ربح|هامش|فايده)|شحال|كم'), ORDERED = /^\s*(?:(?:please|pls|svp|stp|je veux|i want to|bghit|عافاك|بغيت)\s+)*(?:mets?|mettez|passe[rz]?|fai[st]e?s?|cr[eé]e[rz]?|lance[rz]?|pr[eé]pare[rz]?|make|set|put|create|launch|run|start|dir|diri?|n?dir|zid|n9e?s|دير|ديري|نقص|زيد|ضع|اعمل|انشئ|أنشئ|raise|increase|lower|reduce|drop|cut|change[rz]?|augmente[rz]?|monte[rz]?|baisse[rz]?|modifie[rz]?|bdd?el|بدل|غير|طلع|هبط)(?![\p{L}\d])/iu;
/* Neuvième tour : une moitié de la question comprise, l'autre perdue. */
const LISTED = M('list|liste[rz]?|show(?: me)?|montre\\w*|affiche\\w*|donne\\w*|give me|which|what|quel\\w*|werrini|werini|warini|3tini|chno|achmen', '(?:وريني|عطيني|شنو|اشمن|اعرض|اظهر|قايمه|لايحه|ما هي)|(?:ال)?(?:لايحه|قايمه)'), ABOVE = M('(?:over|above|more than|under|below|less than|plus de|plus d|moins de|au dessus (?:de|d)|superieure?s? a|inferieure?s? a|kter men|ktar mn|kter mn|9ell men|foug|fo9) \\d+', '(?:اكثر من|كثر من|كتر من|فوق|اقل من|قل من|تتجاوز|تفوق) \\d+');
const DUEBY = M('(?:before|by|until|till|due|avant|d ici|jusqu ?au?|9bel|qbel|7tta l|hta l)', '(?:قبل|حتي|الي غايه)'), FEEW = M('commissions?|frais|fees?|cut|3omola|lkomission', '(?:ال)?(?:عموله|عمولات|كوميسيون)');
const LEFTTO = M('(?:il )?(?:me |nous )?(?:reste|manque)\\w*|left|remaining|still need|ba9i|b9a|b9at|khassni mazal|na9esni', '(?:بقا|بقي|باقي|بقات|ناقصني|يتبقي|تبقي)(?: (?:لي|ليا|لينا))?'), LOST = M('perdu\\w*|pertes?|gaspill\\w*|jete\\w*|casse\\w*|lost|loss(?:es)?|wasted?|spoil\\w*|thrown|khser\\w*|khsarna|khserna|khsart|dya3|day3|tl7o|tle7na', '(?:خسر\\S*|ضاع\\S*|ضيع\\S*|تلف\\S*|طيش\\S*|لحنا|رمينا|خساره|هدر)');
const SOLDBEST = M('(?:le |la |les )?plus vend\\w*|best (?:sell\\w*|sold)|most sold|top sell\\w*|(?:kter|ktar) (?:7aja )?(?:tba3\\w*|kat?tba3)|se vend\\w* le (?:plus|mieux)', '(?:الاكثر|اكثر|كثر|كتر) (?:\\S+ )?(?:مبيعا|بيعا|تباع\\S*|كيتباع)'), SOLDLEAST = M('(?:le |la |les )?moins vend\\w*|worst (?:sell\\w*|sold)|least (?:sold|selling)|slowest|se vend\\w* le moins', '(?:الاقل|اقل|قل) (?:\\S+ )?(?:مبيعا|بيعا|تباع\\S*|كيتباع)');
const NOTAMATE = /^(?:overtime|supp?s?|supplementaires?|retards?|absences?|conges?|primes?|bonus|commissions?|avances?|pourboires?|tips?|pauses?|breaks?|shifts?|hours?|heures?|salaires?|sa3at|swaye3|total|autres?|others?|reste|\d.*)$/;
const WHICHOFTHEM = M('(?:le|la|les)?quel(?:le)?s?(?: des deux)?|which (?:one|of them)|who|qui|chkoun|chkon|anahou|ina wa7ed', 'شكون|اشمن|اينا|ايهما|من منهما|اي منهما|ايهم');
const RIGHTNOW = /(?:^| )(?:now|rn|right now|maintenant|en ce moment|daba|deba|دابا|الان)(?= |$)/;
const SOMEORDER = M('qui|who|chkoun|chkon|le (?:plus|moins|mieux)|meilleur\\w*|best|worst|most|more|least|top|entre|between|compare\\w*|ou|or|wla|vs|versus|contre|against|classe\\w*|rank\\w*', 'شكون|من|اكثر|كثر|احسن|افضل|اقل|بين|او|ولا|مقابل|ضد|قارن');
/* « la part des frais fixes », sans dire de quoi : des ventes, et la réponse le dit. De tout le reste : pas ici. */
const OFELSE = M('depenses|benefices?|marges?|profit|total\\w*|couts?(?! fixes?)|(?<!fixed )costs?|expenses|masrof|rb7', 'ربح|الربح|الارباح|المجموع|الاجمالي|هامش');
const DAYTOTAL = M('total (?:de la |du |de |of the |for the |dyal )?(?:journee|jour|day|nhar|lyoum)|(?:toute|sur) la journee|(?:the )?(?:whole|full|entire) day|(?:nhar|lyoum) (?:kamel|kaml|kollo)', '(?:ال)?(?:نهار|يوم) (?:كامل\\S*|كلو|كله)|(?:مجموع|اجمالي) (?:ال)?(?:يوم|نهار)');
const PARTOF = M('(?:quelle |la |en |a )?parts? (?:de|du|des|d|vien\\w*)|represent\\w*|pese\\w*|share|(?:pour ?cent|percent)\\w*|proportion|(?:ch7al|chhal) f ?l?m[iy]?ya|n[ei]sba\\w*', 'نسبه|النسبه|حصه|(?:ي|ت|كي|كت)مثل\\S*|فالميه|ف الميه|في الميه|بالميه'), PCTOF = /% ?(?:du|de|des|of|men|mn|من|ديال) /;
const SHARE = M('(?:en|as a|in) (?:pour ?cent\\w*|percent\\w*)|(?:pour ?cent\\w*|percent\\w*|part|share) (?:du|des|de|d|of|men|mn)', '(?:نسبه|بالميه|في الميه|كنسبه)'), ITSSALES = M('ventes?|sales?|ca|chiffres?|turnover|revenues?|recettes?|(?:on|nous|we|i) (?:a|avons|did|made|do|make)(?: fait)?|lbi3|bi3|mabi3at|lmabi3at|dkhel|mdakhil', '(?:ال)?(?:مبيعات|بيع|رقم|مداخيل|دخل)|بعنا|درنا');
const TAKINGS = M('revenues?|turnover|chiffres?|ca|recettes?|sales|ventes?|takings', '(?:ال)?(?:مداخيل|مبيعات|رقم)');   // « la recette moyenne par employé » n'est pas le ticket moyen de chacun
const NOCANCEL = M('(?:bla|bela|sans|hors|without|excluding|except|sauf|not counting|men ghir|mn ghir) (?:les |the |l |le |compter les )?(?:annul\\w*|cancel\\w*|voids?|voided|lghaw\\w*|rembours\\w*)', '(?:بلا|بدون|من غير|ما عدا|دون) (?:ال)?(?:الغاء\\S*|ملغ\\S*|الغاءات)');
const FOLKS = M('gens|clients?|clientes?|people|customers?|everyone|anyone|nas|lnas|n nas|klian|lklian|habitues?|regulars?|etudiants?|students?', '(?:ال|ل|لل)?(?:ناس|زبناء|زبائن|زبون|كليان|زباين|طلبه)'), ASKHOW = /^\s*(?:comment|how (?:do|can|to|should|would)|kifach|kifash|kifech|kif (?:n|t|y)|كيفاش|كيف|شنو الطريقة)(?![\p{L}\d])/iu;
const ISTHERE = M('(?:est ce qu ?)?il y a|y a t il|y a|is there|are there|any|kayna?|wach kayn\\w*|en cours|running|active', '(?:واش )?كاين\\S*|هل (?:هناك|يوجد|توجد)');
const BUNDLE = /(?:^|\s)(?:[2-9]|deux|trois|quatre|two|three|four|jouj|joj|tlata|جوج|تلاتة|تلاتا|ثلاثة|ربعة|زوج)\s+(?:d\s+|د\s+)?\p{L}{3,}/iu;
/* les fournisseurs écrits en toutes lettres : « distrib boissons » n'est pas le rayon Boissons */
const dayOf = (p, today) => (p === 'today' ? today : p === 'yesterday' ? new Date(Date.parse(today) - 864e5).toISOString().slice(0, 10) : /^\d{4}-\d\d-\d\d$/.test(p || '') ? p : /^last_\w+day$/.test(p || '') ? (period(p, today) || {}).from || '' : '');
const houses = (c, s) => (c.W.suppliers || []).filter((x) => { const n = norm(x); return n.includes(' ') && s.includes(` ${n} `); });
const less = (r) => ({ ...r, sure: false, exact: undefined, conf: Math.min(r.conf || 0, 0.6), missed: [...(r.missed || []), 'extra'] });

export function unmet(r, c, prev, text) { return readCoverage(withScope(resumeScope(r, c, prev, less), c, prev), c, prev, less, text); }

function withScope(r, c, prev) {
  /* un client nommé : ce n'est pas du bavardage, même si la phrase est longue */
  if (r?.reply && c?.client()?.full && c.client().names.length === 1 && c.say(ONTHEM) && !c.P && !c.money && !c.has('write', 'sale', 'stock', 'remind', 'points')) return { ...r, reply: undefined, calls: [{ name: 'customers', args: { name: c.client().names[0], what: 'debts' } }], sure: true, conf: 0.88 };
  if (r && c && r.reply && /^(?:who|hello|thanks|bye|empty|small|howareyou)$/.test(r.reply) && c.client() && (c.has('debt', 'howmuch', 'sale', 'when') || c.client().full)) return { ...r, reply: undefined, calls: r.calls || [], sure: false, conf: 0.4 };
  if (r && c && r.reply === 'loan' && c.say(FIXEDW)) return { ...r, reply: undefined, calls: r.calls || [], sure: false, conf: 0.4 };
  if (!r || !c || !r.sure || r.reply || !(r.calls || []).length) return r;
  const { say, has } = c, one = r.calls.length === 1, k = r.calls[0], a = k.args || {}, s = ` ${c.s0} `, put = (x, focus) => ({ ...r, calls: [{ ...k, args: { ...a, ...x } }], ...(focus !== undefined ? { focus } : {}) });
  if (r.calls.some((x) => x.name === 'goal') && say(WEEKGOAL)) return less(r);
  /* « hier contre mercredi dernier », un jeudi : c'est le même jour, il veut celui d'avant */
  if (one && k.name === 'sales' && a.compare && a.period !== a.compare && dayOf(a.period, c.W.today) && dayOf(a.period, c.W.today) === dayOf(a.compare, c.W.today)) return put({ compare: 'previous' }, null);
  /* « les ventes du matin et le total de la journée » : deux chiffres, pas un */
  if (one && k.name === 'sales' && a.hours && !a.by && DAYTOTAL.test(s)) return less(r);
  if (TOLD.test(s) && r.calls.every((x) => /^(?:sales|profit|expenses|customers|stock|item)$/.test(x.name))) return less(r);
  if (!one && c.W.shelves && say(HUEW) && say(FIRST) && r.calls.every((x) => x.name === 'sales' && x.args.item && !x.args.by && !x.args.size)) return { ...r, duel: undefined, calls: r.calls.map((x) => ({ ...x, args: { ...x.args, by: 'color', order: 'best' } })) };
  if (r.calls.every((x) => x.name === 'sales') && say(HUEW) && !r.calls.some((x) => /^(?:color|size)$/.test((x.args || {}).by || '') || (x.args || {}).color)) return less(r);
  const named = houses(c, s), all = JSON.stringify(r.calls), kept = r.calls.filter((x) => x.name !== 'cancellations'), profit = r.calls.some((x) => x.name === 'profit');
  if (say(NOCANCEL) && kept.length && kept.length < r.calls.length) return withScope({ ...r, calls: kept, both: kept.length > 1 ? r.both : undefined }, c, prev);
  /* « combien chez Médina et chez Distrib ? » → « lequel a augmenté ses tarifs ? » : ces deux-là, pas toute la liste. */
  const pair = one && k.name === 'supplier_prices' && !a.supplier && !a.item && say(WHICHOFTHEM) ? [...new Set(((prev && prev.calls) || []).map((x) => (x.args || {}).supplier).filter(Boolean))] : []; if (pair.length === 2) return { ...r, both: true, calls: pair.map((x) => ({ name: k.name, args: { ...a, supplier: x } })) };
  /* deux fournisseurs nommés, une seule réponse : les deux, ou l'IA */
  if (named.length && !named.some((x) => all.includes(x)) && r.calls.every((x) => /^(?:sales|profit|stock|item)$/.test(x.name))) return less(r);
  if (named.length === 2 && one && k.name === 'expenses' && a.supplier && !a.by) return { ...r, both: true, calls: named.map((x) => ({ name: 'expenses', args: { ...a, supplier: x } })) };
  /* « slow morning, best drink rn ? » : une heure de la journée et « là, maintenant », sans date : aujourd'hui. */
  if (one && !c.P && !(prev && prev.calls && prev.calls.length) && c.hours && a.hours && a.period === 'this_month' && RIGHTNOW.test(s)) return put({ period: 'today' });
  /* « les heures d'Omar et de Salma », et Omar n'est pas de l'équipe : les deux noms partent, et la réponse dit qui elle ne trouve pas.
   * « combien Salma et Youssef ont vendu » : eux deux, pas le classement de toute l'équipe. */
  const slot = { team: 'person', salary: 'person', sales: 'seller' }[k.name], mate = one && slot && !say(SOMEORDER) && c.person(), JOIN = '(?: \\S+)? (?:et|and|w|o|wa|plus|avec|و) (?:d |de |l |dyal |of )?', AR = '(?: \\S+)? و';
  if (mate && a[slot] && !a.what && mate.names.length === 1) {
    const lone = [...(r.odd || []), ...((c.client() || {}).said || [])].filter((w) => !mate.said.includes(w) && !NOTAMATE.test(w)), sure = (w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), next = lone.find((w) => mate.said.some((v) => new RegExp(` ${sure(w)}(?:${JOIN}|${AR})${sure(v)} | ${sure(v)}(?:${JOIN}|${AR})${sure(w)} `).test(s)));
    if (next && new Set(lone).size === 1) return { ...r, both: true, odd: undefined, calls: [c.typed([next]) || next, a[slot]].map((n) => ({ ...k, args: { ...a, [slot]: n } })) };
    /* « combien Salma a vendu à Omar » : à quelqu'un, pas à tout le monde. */
    if (lone.some((w) => mate.said.some((v) => s.includes(` ${v} a ${w} `) || s.includes(` ${v} to ${w} `)))) return less(r);
  }
  if (mate && k.name === 'sales' && a.by === 'seller' && !a.order && !r.focus && mate.names.length === 2) return { ...r, both: true, calls: mate.names.map((n) => ({ ...k, args: { ...a, by: undefined, seller: n } })) };
  /* « X contre Y ce trimestre » → « non, depuis septembre » : les deux, sur la nouvelle période */
  const was = (prev && prev.calls) || []; if (one && was.length === 2 && was.every((x) => x.name === k.name && x.args) && c.P && a.period && !named.length) { const bare = (x) => JSON.stringify(Object.entries(x).filter(([q, v]) => v != null && !/^(?:period|compare)$/.test(q)).sort()); if (bare(was[0].args) !== bare(was[1].args) && was.some((x) => bare(x.args) === bare(a))) return { ...r, both: true, calls: was.map((x) => ({ ...x, args: { ...x.args, period: a.period } })) }; }
  if (!one && say(SOLDBEST) && say(SOLDLEAST)) { const w = r.calls.find((x) => x.name === 'sales' && (x.args || {}).by === 'item'); if (w && r.calls.every((x) => x === w || (x.name === 'stock' && (x.args || {}).what === 'dead'))) return { ...r, focus: null, both: true, calls: ['best', 'worst'].map((order) => ({ name: 'sales', args: { ...w.args, order } })) }; }
  if (one && k.name === 'sales' && k.args.by === 'seller' && r.focus === 'average' && has('avg') && say(TAKINGS) && !has('ticket') && !say(M('panier|basket|cart', '(?:ال)?سله'))) return less(r);
  /* « novembre vs décembre, le chiffre et le ticket moyen » : chaque moitié compare les deux mois */
  if (!one && c.ps.length === 2 && has('compare') && c.ps.every((x) => period(x, c.W.today))) {
    const [old, now] = [...c.ps].sort((x, y) => (period(x, c.W.today).from < period(y, c.W.today).from ? -1 : 1)), held = r.calls.every((x) => x.args && x.args.compare && x.args.period);
    if (!held) { if (r.calls.every((x) => x.name === 'sales' && !x.args.by && !x.args.per)) r = { ...r, calls: r.calls.map((x) => ({ ...x, args: { ...x.args, period: now, compare: old } })) }; else if (!r.calls.some((x) => x.args && c.ps[0] === x.args.period) || !r.calls.some((x) => x.args && c.ps[1] === x.args.period)) return less(r); }
  }
  /* « ventes et annulations du mois » : le mois vaut pour les deux */
  if (!one && c.ps.length === 1 && !has('compare') && r.calls.some((x) => x.args?.period === c.P) && r.calls.every((x) => /^(?:sales|expenses|cancellations|team)$/.test(x.name) && !x.args.compare && !x.args.per)) {
    const p = period(c.P, c.W.today);
    r = { ...r, calls: r.calls.map((x) => {
      if (!/^(?:today|this_month|this_week)$/.test(x.args.period || '')) return x;
      const b = period(x.args.period, c.W.today); if (p && b && !p.days && b.from === p.from && b.to === p.to) return x;
      return { ...x, args: { ...x.args, period: c.P } };
    }) };
  }
  /* « la part des desserts dans mes ventes », « avant midi, en % du total » : ce morceau, et ce qu'il pèse sur le tout. */
  if (one && k.name === 'sales' && !a.by && !a.order && !a.compare && !a.per && !(r.focus && r.focus !== 'units') && ['item', 'category', 'seller', 'hours', 'size'].filter((x) => a[x]).length === 1 && (say(PARTOF) || PCTOF.test(String(c.raw || '').toLowerCase())) && !has('margin', 'profit', 'cost', 'client', 'expense', 'refund', 'discount', 'tip'))
    return { ...r, calls: [{ name: 'sales', args: { ...a, period: c.P || (a.period === 'today' ? 'this_month' : a.period) } }], focus: 'share', sure: true, conf: Math.max(r.conf, 0.9), strict: undefined };
  if (profit && say(SHARE) && (r.focus === 'fixed' || say(FIXEDW))) {
    if (c.ps.length !== 1 || !say(ITSSALES) && (r.focus !== 'fixed' || say(OFELSE)) || c.hours || c.item() || c.person() || c.supplier() || !r.calls.every((x) => /^(?:sales|profit)$/.test(x.name))) return less(r);
    return { ...r, calls: [{ name: 'profit', args: { period: c.P } }], focuses: undefined, focus: 'fixed_share' };
  }
  if (!one && r.calls.some((x) => x.name === 'customers' && (x.args || {}).name) && r.calls.some((x) => x.name === 'sales') && !say(ITSSALES)) return less(r);
  if (r.calls.some((x) => x.name === 'change') && ASKHOW.test(c.raw)) return less(r);
  /* « Mehdi et Othmane, ce mois » : le même mois pour les deux */
  if (!one && c.P && c.ps.length === 1 && r.calls.every((x) => x.name === 'customers' && x.args.name && !x.args.what && !x.args.period) && !(r.focuses || []).some(Boolean) && !r.focus) return { ...r, calls: r.calls.map((x) => ({ ...x, args: { ...x.args, period: c.P } })) };
  if (!one && c.W.shelves && (SIZEW.test(s) || WHICHHUE.test(s))) { const at = r.calls.findIndex((x) => x.name === 'stock' && x.args.item && !x.args.size); if (at >= 0 && !(r.focuses || [])[at]) return { ...r, focus: null, focuses: r.calls.map((_, i) => (i === at ? 'sizes' : (r.focuses || [])[i] || (i === 0 && !r.focuses ? r.focus : null) || null)) }; }
  if (!one) return r;
  if (k.name === 'taxes' && a.what === 'vat' && a.about && say(M('collect\\w*|facture\\w* aux clients|sur (?:mes|les|nos) ventes|on sales', '(?:ال)?محصل\\S*'))) return put({ about: undefined });
  if (k.name === 'change' && a.kind === 'owe' && (say(ABOVE) || say(LISTED)) && !ORDERED.test(c.raw)) return { ...less(r), calls: [{ name: 'owed', args: {} }] };
  if (profit && r.focus === 'fixed' && say(DUEBY) && /\d/.test(c.raw)) return less(r);
  if (profit && r.focus === 'break_even' && say(LEFTTO)) return less(r);
  if (r.focus === 'promo_worth' && say(ISTHERE) && !/\d/.test(c.raw)) return less(r);
  if (k.name === 'sales' && a.channel && say(FEEW)) return less(r);
  if (k.name === 'sales' && (a.item || a.category) && say(LOST)) return less(r);
  if (k.name === 'sales' && r.focus === 'two_days' && has('hour')) return less(r);
  if (k.name === 'change' && /^(?:price|promo)$/.test(a.kind || '') && has('promo') && a.new_price > 0 && BUNDLE.test(c.raw)) return less(r);
  if (k.name === 'change' && /^(?:price|promo)$/.test(a.kind || '') && say(FOLKS) && (a.items || []).length && !a.items.some((x) => (c.W.items || []).includes(x))) return less(r);
  /* « comparé à décembre 2025, on est mieux cette année ? » : ce décembre-ci, pas l'année entière */
  if (/^(?:sales|profit|expenses)$/.test(k.name) && a.period === 'this_year' && /^\d{4}-\d\d$/.test(a.compare || '')) { const T = c.W.today, mm = a.compare.slice(5); if (+a.compare.slice(0, 4) < +T.slice(0, 4) && mm <= T.slice(5, 7)) return put({ period: `${T.slice(0, 4)}-${mm}` }); }
  /* un jour contre un mois entier : deux durées qui ne se comparent pas */
  if (k.name === 'sales' && !a.per && SHORT.test(a.period || '') && LONG.test(a.compare || '')) return less(r);
  if (k.name === 'sales' && !a.by && !a.item && has('bill') && say(OVERDUE)) return less(r);
  if (k.name === 'team' && a.what === 'overtime' && say(PAYW)) return less(r);
  if (k.name === 'stock' && a.item && !a.size && (SIZEW.test(s) || WHICHHUE.test(s)) && c.W.shelves) return put({}, 'sizes');
  if (k.name === 'message' && a.kind === 'debt' && !a.to && prev && say(HISONE)) return prev.held?.debt ? put({ to: prev.held.who }) : less(r);
  if (k.name === 'customers' && a.what === 'debts' && !a.name && say(RANKEDDEBT) && !c.any.length && !c.dh.length) return put({}, 'largest_debt');
  if (k.name === 'shop_info' && a.what === 'drawer' && !a.day && c.P && c.P !== 'today') return less(r);
  if (k.name === 'how_to' && a.topic === 'expiry' && say(RIGHTS)) return less(r);
  if (k.name === 'how_to' && /^(?:refund|cancelled)$/.test(a.topic || '') && say(CLOSED)) return less(r);
  /* « gain par pièce après remise 15 » : une question sur la marge, surtout pas un prix à changer */
  if (k.name === 'change' && /^(?:price|promo)$/.test(a.kind || '') && say(EARNQ) && !ORDERED.test(c.raw)) return less(r);
  if (k.name === 'change' && a.kind === 'price' && has('promo') && a.new_price > 0 && (a.items || []).length === 1) return put({ kind: 'promo' });
  if (k.name === 'change' && a.kind === 'note' && PLEASENOTE.test(a.text || '')) { const t = a.text.replace(PLEASENOTE, ''); if (t.length > 2) return put({ text: t }); }
  if (k.name === 'change' && a.kind === 'price' && (c.W.sizes || []).length && COLOURS.test(s) && !(a.items || []).some((x) => COLOURS.test(` ${norm(x)} `))) return less(r);
  if (k.name === 'item' && r.focus === 'price' && a.item && !a.price && SETPRICE.test(c.raw) && say(PRICEW) && !/\d/.test(c.raw) && !has('how', 'why', 'which', 'howmuch')) return { ...r, calls: [{ name: 'change', args: { kind: 'price', items: [a.item] } }], focus: null };
  if (k.name === 'sales' && a.compare && (/^next_/.test(a.compare) || a.compare === a.period)) return put({ compare: 'previous' });
  if (k.name === 'sales' && a.by === 'seller' && !a.seller && say(FIRST)) { const two = (c.W.team || []).filter((x) => { const f = norm(x).split(' ')[0]; return f.length > 2 && s.includes(` ${f} `); }); if (two.length === 2) { const { by, order, limit, ...b } = a; return { ...r, focus: null, duel: 'people', both: true, calls: two.map((x) => ({ name: 'sales', args: { ...b, seller: x } })) }; } }
  if (k.name === 'sales' && !a.by && !a.item && !a.category && a.order == null && !r.focus && say(FIRST) && say(GOODS) && !has('ticket', 'day', 'hour', 'team', 'client')) return less(r);
  if (k.name === 'sales' && a.by === 'item' && !a.except && !a.category && a.order !== 'none' && say(PLATE)) {
    const d = (c.W.cats || []).find((x) => DRINK.test(norm(x)) || DRINK.test(x)); if (d && !DRINK.test(s)) return put({ except: d }); }
  if (k.name === 'customers' && a.what === 'debts' && !a.name && say(AGED)) return less(r);
  if (k.name === 'change' && a.kind === 'reminder' && SENDIT.test(a.text || '') && MESSAGEW.test(a.text || '')) return less(r);
  if (k.name === 'change' && a.kind === 'reminder') { if (WHENEVER.test(a.text || '')) return less(r); if (DATEONLY.test(a.text || '')) return prev ? less(r) : put({ text: '' }); const t = moment(a.text, c.s0); if (t !== (a.text || '')) return put({ text: t }); }
  if (k.name === 'customers' && a.name && say(VISITS)) return less(r);
  if (k.name === 'customers' && a.what === 'debts' && a.name && say(FORWHAT)) return less(r);
  if (k.name === 'customers' && (a.what || 'best') === 'best' && !a.name && say(CAMEMOST)) return put({ what: 'best', order: 'visits' }, null);
  if (k.name === 'customers' && a.name && !a.what && !r.focus && say(ONTHEM)) return put({ what: 'debts' });
  /* « … avec l'an dernier » → « seulement les robes » : la même comparaison, sur les robes */
  const last = prev && prev.calls && prev.calls.length === 1 ? prev.calls[0] : null, b = last && last.args || {};
  if (last && k.name === 'sales' && last.name === 'sales' && b.compare && !a.compare && !c.P && a.period === b.period && !a.by && !b.by && (a.item || a.category || a.seller || a.channel || a.hours || a.size)) return put({ compare: b.compare });
  if (k.name === 'goal' && !r.focus && a.amount == null && say(DAYGOAL) && !c.dh.length) return put({}, 'today');
  /* « échanger une taille », « نبدل قطعة لكليان » : un échange à la caisse, pas le prix ni la fiche du client. « changer la taille d'un article » : sa fiche. */
  if (k.name === 'how_to' && c.W.shelves && (say(SWAPIT) || say(SWAPISH) && say(PIECE)) && !has('price')) return { ...put({ topic: 'exchange' }), odd: undefined, conf: 0.9, heard: HEARD.concat(r.heard || []) };
  if (k.name === 'how_to' && /^(?:add_item|price)$/.test(a.topic || '') && say(VARIANT) && !(a.topic === 'price' && has('price', 'cost'))) return c.W.shelves && !say(ALREADY) ? put({ topic: 'sizes_colors' }) : less(r);
  /* « sous 4 pièces, seulement en S ou M » : la liste ne sait pas trier par taille */
  if (k.name === 'stock' && a.under > 0 && !a.size && (c.size || (c.more || []).length)) return less(r);
  if (k.name === 'how_to' && a.topic === 'cancelled' && say(UNDO) && (say(HOWTO) || !has('where', 'howmuch', 'who', 'which'))) return say(WRONGPAY) && has('method', 'paid') ? less(put({ topic: 'refund' })) : put({ topic: 'refund' });
  return r;
}
