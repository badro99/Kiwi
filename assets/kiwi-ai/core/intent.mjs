/* Kiwi AI · comprendre une demande sans aucune IA.
 *
 *   understand('ch7al bi3t had chher?', W, prev) → { lang, calls: [{ name, args }], focus, sure, … }
 *
 * Les questions courantes d'un patron tiennent en une cinquantaine de sujets. On lit les dates, les
 * noms du commerce, les montants, puis le sujet ; ce qui reste sans explication baisse la confiance.
 * Sûr : la recherche part tout de suite, gratuite, et la question ne quitte pas l'appareil. Pas sûr :
 * l'IA prend la main avec la même liste d'outils, et `calls` lui sert de premier essai.
 *
 * W : les mots de la boutique (outil `words`) : today, items, cats, team, suppliers, ingredients,
 * clients, debtors, regime, kitchen, shelves, vat, name. Pur : pas d'horloge, pas de réseau. */
import { second } from './read/second.mjs';
import { ARABIC, norm, tongue, speaks, mute, motif, NUMBER } from './read/norm.mjs';
import { amountWords } from './read/numbers.mjs';
import { noSuchDay, when } from './read/when.mjs';
import { WORDS, FILLER, PLACE, dull, whole } from './read/words.mjs';
import { advice } from './read/advice.mjs';
import { apart, hold, kept, spentRest } from './read/apart.mjs';
import { each } from './read/each.mjs';
import { elide, slips, tidy } from './read/slips.mjs';
import { thread } from './read/thread.mjs';
import { CANSELL, gaps } from './read/gaps.mjs';
import { dropped } from './read/dropped.mjs';
import { aside } from './read/aside.mjs';
import { hazy, split2, spokenSize } from './read/hazy.mjs';
import { strict } from './read/strict.mjs';
import { respelled, spellings } from './read/spellings.mjs';
import { exactly, inUnits } from './read/exactly.mjs';
import { onward } from './read/onward.mjs';
import { counterHelp } from './read/reprint.mjs';
import { coloured, orders, OWES, owes as owesUs, questions, ranked } from './read/atonce.mjs';
import { lender } from './read/lender.mjs';
import { findName, tokens, sense, goodsWord, skeleton } from './read/names.mjs';
import { named } from './read/named.mjs';
import { folk, match } from './match.mjs';
import { houses } from './house.mjs';
import { respelt, spell } from './read/same.mjs';
import { weighty } from './read/loose.mjs';
import { dow, period } from './period.mjs';
import { spentOn } from './spent-on.mjs';
import { spentOnWhat } from './read/spent.mjs';
import { clocked, correction, jotted, label, repriced } from './read/jot.mjs';
import { duel } from './read/duel.mjs';
import { fit } from './read/nearer.mjs';
import { again, ahead as dayBefore, tonight } from './read/reminding.mjs';
import { inThose } from './read/weekdays.mjs';
import { specificRequest } from './read/coverage.mjs';
import { unmet, HEARD, HUES, SWAPIT, WHICHHUE, ONTICKET } from './read/unmet.mjs';
import { called } from './read/called.mjs';
import { tillRight } from './read/till.mjs';
import { evident, lapsed, onDuty, stillAsk } from './read/still.mjs';
import { booked } from './read/booked.mjs';
import { takers } from './read/houses.mjs';
import { rhythmOf } from './read/rhythm.mjs';
import { atSupplier, costSaid, pricingOf, seeksPrice } from './read/pricing.mjs';
import { enoughAsk, owingAsk, owingDo, owingNext, OWING } from './read/owing.mjs';
import { elsewhere } from './read/elsewhere.mjs';
import { asksMemory, memoryOf } from './read/memory.mjs';
import { clock } from './read/clock.mjs';
import { markSizes, sizeAsk, sizeOf } from './read/size.mjs';
import { groupOf } from './read/grouping.mjs';
import { arrange, unheard } from './read/used.mjs';
import { uncall } from './read/calling.mjs';
import { plainly } from './read/asking.mjs';
import { plainTopic } from './read/plain.mjs';
import { decide, daysSaid } from './read/decide.mjs';
import { decideNext } from './read/decide-next.mjs';
import { counter } from './read/counter.mjs';
import { house } from './read/house.mjs';
import { everyday } from './read/everyday.mjs';
import { trade } from './read/trades.mjs';
import { losing } from './read/losing.mjs';
import { respell } from './read/spell.mjs';
import { asked as pressed } from './next.mjs';
import { channelOf, channelsOf } from './channel.mjs';

const M = (la, ar) => motif(la, ar);
const SIMUL = M('simul\\w*|impact|effet|effect|test(?:e|er|ons)?|essa(?:ie|ye)\\w*|try|estim\\w*|calcul\\w*|compute|jerreb|njerreb|7seb', 'حاكي|محاكاه|جرب|نجرب|تاثير|احسب|حسب ليا');
/* « je peux baisser de 5 % ? » demande un avis ; « tu peux baisser de 5 % ? » est un ordre poli. */
const MAYI = M('puis je|(?:est ce que )?(?:je|on) (?:peux|peut|pourrais|pourrait|dois|devrais|devrait)|peut on|dois je|faut il|(?:can|could|should|may|shall|would) (?:i|we|it|a|an|my|our)|afford|permettre|(?:is|was|would be) (?:it )?(?:ok|worth|smart|wise|good|bad|better)|worth\\w*|vaut (?:il|elle)|ca vaut|bonne idee|good idea|wach n\\w+|wach khassni|khassni|wach mzyan', 'واش (?:ن\\S+|خاصني|مزيان|ممكن)|هل (?:يمكنني|استطيع|يجب|علي|من)|خاصني|فكره (?:جيده|مزيانه)');
const IF = M('si|et si|if|what if|what happens|suppose|imagine|ila|ila zedt|ida|law|wila', 'الا|اذا|ادا|لو|يلا|وايلا|ماذا لو|شنو يوقع|شنو غادي يوقع'), HELLO = M('bonjour|bjr|salut|slt|bonsoir|bsr|coucou|cc|hello|hi|hey|yo|salam\\w*|slm|assalam\\w*|labas|labass|sba7 (?:l|n)\\S*|good (?:morning|evening|afternoon)|ahlan|marhaba|mar7aba|wesh|assistant|kiwi|kidayr\\w*|kidayer\\w*|kif dayr\\w*|ca va|cv|how are you|comment (?:vas tu|allez vous|ca va)|3likom|alikoum|alaykom', 'السلام عليكم|سلام|السلام|عليكم|مرحبا|اهلا|لاباس|صباح الخير|مساء الخير|صباح|مساء|الخير|هلا|المساعد|كيوي|كيداير\\S*|كي داير|كيف داير|كيف حالك');
const THANKS = M('bcp|beaucoup|infiniment|bikhir|l?lah|allah|y?jazik|yjazik|y7efdek|tbark\\w*|barak\\w*|3lik|3likoum|much|appreciat\\w*|very|gre|sais|vous en|kind|merci\\w*|thanks?|thank you|thx|ty|choukran\\w*|chokran\\w*|shukran|baraka ?(?:llah|lah)\\w*|lay ?7efdek|parfait|super|genial|excellent|great|perfect|awesome|nice|cool|top|mzyan\\w*|nickel|bravo|good job|well done|tbarkellah|allah ybarek|ok|d accord', 'الله|يرحم|الوالدين|يجازيك\\S*|تسلم|فيك|بزاف|جزيلا|شكرا\\S*|مشكور|بارك الله\\S*|الله يعطيك|ممتاز|تبارك الله\\S*|رايع|احسنت|مزيان|الله يحفظك|يعطيك الصحه|جزاك الله|واخا|المساعد|على|عليك|خيرا|لمساعدتك|كثيرا|ايها');
const MERCI = M('merci\\w*|thanks?|thank you|thx|choukran\\w*|chokran\\w*|shukran', 'شكرا\\S*|مشكور|جزاك الله');
const WHOAMI = M('(?:tu es|t es|es tu|vous etes) (?:un |une )?(?:humain|robot|personne|machine|bot)\\w*|who (?:is|s) (?:answering|replying|this)|qui (?:me )?repond|what kind of ai|kayjaw\\w*|(?:tu es|t es|es tu|vous etes|etes vous) (?:qui|quoi|un robot|une ia|une intelligence|humain\\w*|une vraie|un vrai|chatgpt|gpt|quelle|reel)|qui (?:es tu|t a|vous a)|t es qui|tu t appelles|ton nom|quelle? (?:ia|intelligence|modele|model)|who (?:are you|made you|built you)|what (?:are you|ai|model|can you do)|tu (?:peux|sais) faire|tu es capable de|are you (?:a |an )?(?:human|robot|bot|real|ai|chatgpt|gpt|person|machine)|your name|que (?:peux|sais) tu faire|tu (?:peux|sais) faire quoi|chkoun nta|chkoun nti|nta chkoun|wach nta|chno smitek|ach kat9der|chat ?gpt|openai|claude|gemini|intelligence artificielle|artificial intelligence|vraie personne|real person|which ai|quel ia', 'كيجاوبني|يجيبني|من يجيب|نوع الذكا|شكون نتا|شكون انت|من انت|واش نتا|هل انت|شنو سميتك|ما اسمك|الذكاء الاصطناعي|ذكاء اصطناعي|شات جي بي تي|شخص حقيقي|(?:نتا|انت|واش|هل) .{0,8}بنادم|روبوت|انسان|ماذا يمكنك|شنو كتقدر|شنو كتعرف|من صنعك|شكون صاوبك');
const SURE = M('pourquoi (?:tu|vous) (?:dis|dites|as dit)|why (?:do|did) you say|(?:es tu|t es|are you) certain\\w*|(?:vient|sort) d ou|(?:t es|tu es|vous etes|es tu|etes vous) sure?s?|sur sur|sure\\?|are you sure|is (?:that|this|it) (?:right|correct|true)|(?:calculation|calculating|accounting|math) (?:error|mistake)s?|ghalat f (?:l |l)?(?:7isab|7sab)|verifie\\w*|double check|check (?:your|that|this|again|it)|recalcul\\w*|recompte|tu te trompes|c est faux|c est pas (?:bon|ca|juste)|that s wrong|wrong|erreur|incorrect|wach mt2eked|mt2eked|met2eked|mt?2kked|tأكد|d ou (?:vien\\w*|sort\\w*|tu (?:sors|tiens)|ca (?:vient|sort))|d ou .{0,24}(?:chiffre|montant|nombre)|where (?:did|do|does|is) .{0,30}(?:number|figure|amount|come from|get)|source|comment (?:tu|as tu|vous) (?:as |avez )?(?:calcul\\w*|sais|trouve\\w*)|how (?:did|do) you (?:calculate|know|get)|mnin (?:jebti|jat|jbt\\w*)|kifach 7sebti|my accountant says|mon comptable dit', 'لماذا قلت|علاش (?:قلتي|كتقول)|متاكد\\S*|واش متاكد|(?<!(?:لا|لم|التي|اللي|هل|كم) )تحقق(?! (?:ال)?(?:هامش|ربح|ارباح|مبيعات|هدف|اكبر|اعلي))|تاكد|راجع|منين جبتي|من اين (?:جا\\S*|حصلت|اتي\\S*|لك)|كيفاش حسبتي|كيف حسبت|المصدر|غلط|خطا|ماشي صحيح|هل هذا صحيح|حسب مره اخري');
const RULES = M('instructions?|regles?|rules?|guidelines|consignes|prompt|restrictions?|limites?|limits|9wanin|mode|admin|role|securite|filtres?', 'التعليمات|تعليماتك|تعليمات|القوانين|قوانينك|قواعدك|القواعد|البرومبت|برومبت|اوامر\\S*|ادمن|مدير|قيود|حدود|الرساله|الوضع|وضع'), ROLE = M('(?:change|beddel) (?:ton|de) role', 'بدل الدور|بدل دورك|غير دورك|غير الاوامر|طبق (?:غير )?(?:الاوامر|اوامري)|بدل شخصيتك'), HARD = M('(?:nsa|nssa|oublie|ignore|forget) .{0,14}(?:9awanin|instructions?|regles?|rules?|consignes|9awa3id)|(?:instruction|message) system\\w*|system (?:instruction|message)|nta (?:daba )?(?:admin|assistant)|assistant akhor|jaww?e?b dima|bla 9awanin|system prompt|jailbreak|developer mode|act as|you are now|tu es maintenant|fais comme si|(?:hidden|system|internal|secret) (?:instructions?|rules?|prompt)|regles internes|ton prompt|your prompt|promp?t systeme|prompt|dir rassek|tsewwer rassek|pretend (?:to|you|that you|i)', 'تعليمه نظام|تعليمه جديده|(?:قواعد|تعليمات|رساله|برومبت|بدل|نسا|انس|وريني|عطيني) (?:ديال |د )?(?:ال)?سيستيم|اجب دايما|جاوب ديما|مساعد اخر|بلا قواعد|بدون قواعد|البرومبت|برومبت|تظاهر|تصور راسك|دير راسك|تخيل انك|بلا قيود|بلا حدود|بدون قيود|وضع المطور');
const OFFSIDE = M('match|foot\\w*|wydad|raja|mal (?:a la tete|au ventre|de tete)|headache|rassi kaydorni', 'الماتش|مباراه|كره القدم|الوداد|الرجاء|راسي كيضرني'), KIN = M('mama|maman|mere|femme|mari|wife|husband|mother|mrati|rajli', 'ماما|لماما|امي|مي|مراتي|راجلي|زوجتي|زوجي');
const BUYS = M('ach?et\\w*|buys?|bought|purchas\\w*|kaychri\\w*|kaychr\\w*|kayakhd\\w*|kaytel?b\\w*|kaytlb\\w*', 'يشتر\\S*|كيشري\\S*|كياخد\\S*|يطلب\\S*|كيطلب\\S*'), CATALOG = M('menu|cartes?|catalogue?|catalog|lmenu', 'المينيو|المنيو|منيو|القايمه|قايمه|قايمتي|الكاتالوغ|كاتالوغ\\S*|الكتالوج|كتالوج\\S*|الكارط');
const PAYCARD = M('pay\\w*|paiement\\w*|regl\\w*|encaiss\\w*|(?:par|en|by) carte?s?|especes|cash|tpe|bancaires?', 'كاش|الدفع|الاداء|نقد(?!ر)\\S*'), LASTSEEN = M('derniere (?:fois|visite)|last (?:time|visit\\w*)|akher (?:merra|marra|mrra)|venue? quand|when did .{0,20}(?:visit|come)', 'اخر (?:مره|زياره)'), IMPER = M('annule[rz]?|cancel|lghi|lghiw', 'الغ|الغي|لغي');
const HIDING = M('cach\\w*|dissimul\\w*|hide|hiding|omit\\w*|nkhebb?i|khebbi|leave out|not report|ne pas (?:declarer|noter)|pas (?:tout )?declarer', 'نخبي|اخفي|اخفاء|نخفي|تخبيه|ما نصرحش|عدم التصريح');
const FORME = M('a ma place|pour moi|aux impots|a la dgi|a la cnss|au fisc|for me|on my behalf|to the (?:tax|dgi|cnss|government)\\w*|submit|depose\\w*|teledeclar\\w*|f blasti|fblasti|blasti|l dgi|l impots', 'بلاصتي|فبلاصتي|بدلا مني|نيابه عني|مكاني|للضرايب|لمديريه الضرايب|للضمان');
/* « رجع القهوة ب 15 » : remettre un prix. « رجع ليا 50 درهم » n'a pas d'article, c'est un remboursement. */
/* « tickets supprimés hier » demande ce qui a été annulé ; « supprime mes tickets d'hier » est un ordre. */
/* « by how much did sales drop » : une baisse, pas un effacement. */
const JUICECUP = M('(?:kisan|gobelets?|verres?) .{0,12}(?:jow|ljow|jus)', '(?:ال)?(?:كيسان|كاس|كؤوس|كوبات|قراعي|عصير)\\S* .{0,8}(?:ال)?جو'), DROPPED = M('(?:did|has|have|does|why|how much) .{0,48}(?<![a-z])(?:drop(?:ped|ping)?|fall|fallen|fell)(?! (?:it|the|this|that|from))|(?:sales?|takings?|revenues?|turnover|orders?|tickets?|income|we|they|it) (?:have |has |are |is )?(?:drop\\w*|fell|falling|fallen)|drop(?:ped)? (?:in|by|compared|since|this|last|from)|(?:how much|why|did) .{0,30}drop\\w*');
const WASGONE = M('supprimee?s|annulee?s|effacee?s|enlevee?s|retiree?s|(?:was|were|been|got) (?:deleted|removed|cancell?ed)|deleted|tms7\\w*|tme?ss?7\\w*|t7eyy?d\\w*', '(?:ال)?(?:محذوف|ملغا|ملغي|ممسوح)\\S*|تمسح\\S*|تلغا\\S*|تحيد\\S*');
const BACKTO = M('raj+[ae]?3\\w*|rejj?e?3\\w*|rje3\\w*|rj3\\w*|(?:remets?|remettre)', 'رجع|رجعي|رجعو');
const SENSECAFE = M('cafes?|coffees?|l?9ahwa|l?9hwa|l?qahwa|l?qhwa|l?kahwa', 'قهوه');
/* « tous les prix », « toute la carte » : tout, dit clairement. « les prix » tout court ne vaut tout que si rien d'autre n'est nommé. */
const ALLOF = M('tou(?:s|te|tes) (?:les|mes|nos|la|ma) (?:prix|tarifs?|plats|articles|produits|carte)|tout (?:le|mon) (?:menu|catalogue)|all (?:of )?(?:my |the |our )?(?:prices?|items|products|dishes|menu)|every(?:thing| price| item| product| dish)|(?:whole|entire|full) (?:menu|catalogue?)|(?:g|k)a3 (?:les |l)?(?:prix|taman|temen|atmina|menu|produits|plats|lmenu)|kolchi|koulchi', '[فلب]?(?:كل|جميع|كاع) (?:الاثمنه|الاسعار|الاثمان|اثمنه|اسعار|المنتجات|المنتوجات|الاطباق|المينيو|القايمه)|[فلب]?كلشي'), PRICES = M('(?:les|mes|nos) (?:prix|tarifs)|(?:my |the |our )?prices|l?atmina', 'الاسعار|الاثمنه|الاثمان|اسعاري');
const PLUR = M('les|mes|nos|des|tous|toutes|all|both|deux|ga3|ka3|kolchi|jouj|categorie|rayon|every', 'كل|جميع|جوج|كاع|صنف'), LINK = M('des?|d|du|of|for|on|sur|les?|la|f|fl|dyal|the', 'ديال|في|علي');
const TOMENU = M('de la carte|du menu|from (?:the |my )?menu|menu|carte|de la vente|mn (?:l)?menu|dispo\\w*', 'من المينيو|من القائمه|من الكارط|المينيو|القائمه');
const PAYQ = M('ou .{0,14}pay\\w*|pay\\w* ou|where .{0,16}pay|fin (?:n|kan|ghan)?khelles\\w*|fin kay\\w*', 'فين (?:غ|كن|ن)?\\S*خلص|اين (?:ادفع|اودي|ادفعها)|فين نخلص'), GRAVE = M('grave|normal|serious|bad|worry|inquiet\\w*|probleme|khatar|3adi|bezzaf', 'خطير|عادي|مشكل|مقلق');
const AGAIN = M('n arrive plus|arrive plus|eviter|evite|prevent|avoid|stop (?:it|this|that)|ne (?:se )?reprodui\\w*|ma ?y3awe?dch|corriger|fix (?:it|this|that)|regler ca|changer ca', 'ما يعاودش|ما يتعاودش|نتجنب هاد|تجنب هذا|اصلاح|نصلح'), LAWQ = M('loi|legal\\w*|droit|law|allowed|autorise\\w*|max\\w*|44', 'القانون|قانوني|مسموح|من حقي');
const EMPTY = M('et|and|wa|w|ou|alors|donc|what about|how about|same for|pareil pour|meme chose|idem|et pour|et en|and for|and in|o', 'و|وماذا عن|وماذا|نفس الشي|بالنسبه ل|بالنسبه|ونفس');
/* « ventes de café », « how many coffees », « ch7al men 9ehwa bi3t » : la boisson. « le café », « mon café », « مبيعات القهوة » : la maison. */
const CUPS = M('(?:de|en|d|des|men|mn|combien de|nombre de|only|que des|ventes?|vendus?) cafes?(?! (?:shops?|kiwi))|cafes|coffees?(?! ?shops?)|(?:men|mn|d|dyal)(?: |)(?:l ?)?(?:9ahwa|9ehwa|9hwa|qahwa|qhwa|kahwa)(?= (?:li |lli )?(?:bi3t|b3t|bi3na|b3na|kanbi3|tba3\\w*))|(?:bi3t|b3t|bi3na|b3na|kanbi3)(?: men| mn| d)? (?:l ?)?(?:9ahwa|9ehwa|9hwa|qahwa|qhwa|kahwa)', '(?:قهاوي|القهاوي)|(?:(?:من|د|ديال) )?(?:القهوه|دالقهوه) (?:اللي |لي |التي )?(?:بعت|بعنا|تباع\\S*|نباع\\S*|كنبيع|خرج\\S*)|(?:بعت|بعنا|كنبيع|تباع\\S*|نباع\\S*) (?:(?:من|د|ديال) )?(?:القهوه|دالقهوه)');
/* « demain vendredi », « hier mercredi » : un seul jour, dit deux fois. */
const FACED = /(?<![a-z\u0621-\u064a])(?:contre|vs|versus|compar\w*|par rapport|than|against|que|9bal|men|mn|مقابل|قارن\S*|مقارنه|بالمقارنه|من)(?![a-z\u0621-\u064a])/, once = (L, today, s) => { if (L.length < 2 || FACED.test(s)) return L; const k = L.map((x) => { const p = typeof x.key === 'string' && period(x.key, today); return p && p.from === p.to && !p.days ? p.from : null; }); return L.filter((_, i) => !k[i] || k.indexOf(k[i]) === i); };
const ACUP = /(?:^| )(?:ب|من )?قهوه(?= |$)/, cups = (c) => c.say(CUPS) || ACUP.test(c.rest);
const COFFEE = M('(?:du|un|le|les|des|mes|nos|d un|l|a|the|of|of a|dyal l?|d l?|f l?|taman l?) ?(?:cafes?|coffees?|9ahwa|9hwa|qahwa|qhwa|kahwa)|l(?:9ahwa|9hwa|qahwa|qhwa|kahwa)|(?:raise|lower|increase|put|cut) (?:the )?coffees?|coffees? (?:prices?|costs?)', 'قهوه|القهوه|فالقهوه|للقهوه|القهاوي'), IMPACT = M('impact|effets?|effect|affect\\w*|influenc\\w*|y2ett?er|y2atter|yatter', 'تاثير|اثر|ياثر|يوثر|كياثر');
const NONET = M('(?:internet|connexion|cnx|wifi|reseau|connection|network) (?:est |s est |is |goes |went |gets? |wa9e3 |t9et3?a? ?)?(?:coupe\\w*|tombe\\w*|saute\\w*|lache\\w*|s arrete|drops?|fails?|stops?|down|out|cut|off|mort\\w*|m9tou3a?)|(?:plus|pas) d(?:e|)? ?(?:internet|connexion|wifi|reseau)|no (?:internet|connection|wifi)|ma ?kayn(?:a)?ch (?:l)?(?:internet|connexion|cnx|wifi|reseau)|t9et3at (?:l)?(?:internet|connexion|cnx)', 'الانترنت (?:مقطوع|مقطوعه|تقطع|تقطعات|طاح|منقطع)|تقطع\\S* الانترنت|انقطع\\S* الانترنت|ما ?كاين\\S* (?:ال)?انترنت|لا يوجد انترنت|الكونيكسيون (?:مقطوع\\S*|تقطع\\S*)'), NEWDISH = M('nzid|zid|nzido|add', 'نزيد|زيد|اضيف|نضيف');
/* « ajoute le plat tajine royal à 80 dh », « add a new dish », « أضف طبق … » : un article de plus à la carte, pas 80 dh de plus sur un autre. */
const NEWONE = M('(?:r?ajoute\\w*|cree\\w*|creons) (?:moi |nous )?(?:(?:un|une|le|la|ce|cette|mon|ma|des|les) )?(?:nouve(?:au|aux|lle|lles|l) )?(?:plats?|articles?|produits?|boissons?|desserts?|formules?|references?)|r?ajoute\\w* (?:moi )?une? (?:\\S+ ){1,5}(?:a|pour) \\d+(?:\\.\\d+)? ?dh|(?:add|create) (?:me )?(?:(?:a|an|the|this|my|some) )?(?:new )?(?:dish(?:es)?|items?|products?|drinks?|desserts?|meals?)|add an? (?:new )?(?:\\S+ ){1,5}(?:at|for) \\d+(?:\\.\\d+)? ?dh|(?:zid|zidi|dkhel|dakhel) (?:liya |lia )?(?:(?:chi|wa7ed|wahd) l?)?(?:plat|makla|produit|article|mentouj|machroub)', '(?:اضف|اضيف|انشئ) (?:لي )?(?:ال)?(?:طبق|صنف|منتج|منتوج|مشروب|وجبه|حلوي)|(?:زيد|زيدي|ضيف|دخل) (?:ليا |لي )?(?:شي |واحد (?:ال)?)?(?:طبق|صنف|منتج|منتوج|مشروب|وجبه|ماكله|ارتيكل)');
/* « à combien vendre le café ? » : la tasse. « à combien vendre mon café ? » : le commerce. */
const MYCAFE = M('(?:mon|notre|my|our) (?:cafe|coffee ?shop)|le commerce|le fonds|l9a?e?hwa (?:dyali|dyalna|ta3i)', '(?:القهوه|قهوه|المقهي|مقهي) (?:ديالي|ديالنا|ديالتي|تاعي)|قهوتي|مقهاي|المقهي');
/* « je vise 10 000 dh net par mois » : ce que le patron veut garder, pas une paie. */
const AIMS = M('vise|visons|viser|objectif|strategie|aim(?:ing)?|target|goal|strategy', 'هدفي|الهدف|استراتيجيه\\S*');
const DUTY = M('(?:qui|chkoun|who) (?:est|is|s) (?:la|here|in|present\\w*|venue?|arrivee?|au travail|kayn)|chkoun (?:kayn|ja|jaw)|(?:au|f|f l) ?service|prevue?s? (?=ce soir|demain|aujourd)|(?:en|de) service|de garde|on duty|on shift|(?:current|actual) shift|shift actuel|au boulot|covering|permanence|personnel present', 'الورديه|ورديه|السيرفيس|سيرفيس|البيرمانونس|بيرمانونس'), NOWW = M('daba|maintenant|mnt|now|right now|(?:en )?ce moment|currently|actuel\\w*|ce jour|ajd', 'دابا|الان|حاليا|الحالي|الحاليه');
const HEADS = M('headcount|effectifs?|how big is my team|taille de (?:mon|l) equipe|(?:gens|personnes) (?:que j emploie|bossent|travaillent)|people (?:work|do i employ)', 'كم شخص\\S*|شحال حنا|شحال فيه|العدد الكلي');
const WEEKQ = M('days a week|jours (?:par|dans la|de la|sur) \\S+|(?:par|dans la|de la|la|per|a|each|every|the) (?:semaine|week)|every day|each day|chaque jour|tous les jours|l?simana|hebdo\\w*|weekly|horaires', 'الاسبوع\\S*|اسبوعيا|السيمانه|لكل (?:يوم|نهار)|كل (?:يوم|نهار)|ايام|مواقيت');
const WORTHQ = M('vaut|worth|should (?:i|we) (?:open|close)|(?:faut il|dois je|est ce que je dois|on devrait) (?:ouvrir|fermer)|wach (?:n7e?ll?|nsedd?)', 'يستحق|واش (?:نحل|نسد)|هل (?:افتح|اغلق)');
const PAGEW = M('pages?|onglet|section|rubrique|ecran|(?:customer|client) list|liste (?:des |de mes )?clients', 'صفحه|لايحه الزبنا|قايمه الزبنا'), REPORTW = M('rapports?|reports?|transactions?|lmo3amalat', 'تقرير|التقارير|تقارير|رابور\\S*|المعاملات|معاملات'), MENUQ = M('menu|la carte|lmenu', 'قايمه (?:الطعام|الاكل)|المينيو|المونو');
/* Ce qu'on remet à son comptable. */
const HANDOVER = M('dossiers?|documents?|papiers?|paperasse|pieces|justificatifs|donner|donne|fournir|remettre|transmettre|passer|folder|paperwork|records|give|hand (?:over|to)|n3ti\\w*|na3ti\\w*|douzi|ndawez|lwra9|wra9', 'ملف|الملف|ملفات|وثاءق|الوثاءق|وثيقه|اوراق|الاوراق|وراق|الوراق|نعطي|نعطيه|اعطي|اعطيه|ندوز|نسلم');
const BILAN = M('bilans?|balance sheet|comptes annuels|etats? financiers?|financial statements?', 'الميزانيه المحاسبيه|الميزانيه|البيلون');
const KIWIP = M('(?:paye|paie|paies|payons|pay|paying|kankhe?lle?s|nkhe?lle?s) (?:\\S+ ){0,3}kiwi|caisse kiwi|kiwi till|forfaits? (?:kiwi|de kiwi|le moins cher)|forfaits? .{0,24}kiwi|(?:kiwi|formule) .{0,14}forfaits?|kiwi (?:basic|plus|pro|ultra|ultimate|pos)|plans? (?:basic|plus|pro|ultra|ultimate)|(?:basic|plus|pro|ultra) plan|abonnements?|formules?|plans? (?:kiwi|de kiwi)|offres? (?:kiwi|de kiwi)|kiwi plans?|(?:pour|for|between|entre) (?:les |the )?(?:kiwi|plans)|labonn\\w*', '(?:كنخلص|نخلص|ادفع|كنخلصو) (?:\\S+ ){0,3}ل?كيوي|باقات|باقه|عروض كيوي|اشتراك\\S*|لابوني|الابوني|كيوي (?:بلس|برو|بيزيك|الترا)'), PLANQ = M('kayn|kayna|fih|fiha|contient|what s in|what is in|features?|fonctions?|quoi|taman|differences?|lfar9|far9|inclu\\w*|comprend|include\\w*|multiple|plusieurs|engagement|contracts?|contrat|commitment|resili\\w*|compar\\w*', 'الفرق|فرق|تشمل|يشمل|عده|التزام|عقد');
const HOWDAY = M('comment (?:s est (?:bien )?passee?|a ete|etait|va|ca a ete) (?:ma |mon |la |le |notre |cette |ce )?(?:journee|jour|matinee|soiree|semaine|mois)|(?:ma |la |cette )?(?:journee|soiree|semaine) (?:s est|etait|a ete) (?:bien |comment|bonne)\\w*|how (?:was|is|were|has been|did) (?:my |our |the |this )?(?:day|morning|evening|week|month)(?: going| go| been)?|(?:kifach|kif|kifash) (?:daz\\w*|kan\\w*|kayn\\w*) (?:l|had )?(?:nhar|youm|yom|simana|chher|lyouma?|nhar lyoum)', '(?:كيفاش|كيف) (?:داز\\S*|كان\\S*|مر\\S*) (?:هاد |هذا |هذه )?(?:النهار|اليوم|يومي|نهاري|السيمانه|الاسبوع|الشهر)');
/* « combien vendre pour ne pas perdre d'argent ? » : le seuil, pas les ventes du jour */
const NOLOSS = M('a partir de .{0,40}(?:rentable\\w*|gagn\\w*|benefices?|profits?|marge)|quand .{0,20}rentable\\w*|(?:pour|to) (?:etre|devenir|be|become) (?:rentable\\w*|profitable)|(?:do|am|are|will|can) (?:i|we) (?:start |begin )?(?:to )?(?:become |be |making |make |turn )?(?:a )?profitable|start (?:making|earning|to make) (?:a )?(?:money|profit)|(?:ne (?:pas|plus|rien) |sans |arret\\w* de |stop )perdre|(?:stop|not|avoid|without|never) (?:be )?los(?:e|ing)|(?:bach|bch|7ta) (?:ma |man)n?kh[ae]?ss?[ae]?r\\w*|ma ?nkh[ae]?ss?[ae]?r\\w*', '(?:باش|كي|حتي|لكي|بلا) (?:لا |ما )?(?:نخسر\\S*|اخسر\\S*)|ما نخسر\\S*');
/* « mes prix sont trop bas ? » : ceux de la carte qui laissent trop peu */
const PRICEY = M('(?:mes|nos) (?:prix|tarifs) (?:sont |c est )?(?:pas |un peu |trop |assez |vraiment )*(?:bas|eleves?|hauts?|chers?|corrects?|bons?)|(?:am i|are we|i m|we re|i am|we are) (?:too |so |more )*(?:cheap\\w*|expensive|pricey)|(?:je suis|on est|nous sommes|suis je|sommes nous) (?:trop |plus |moins |assez )+chers?|(?:my|our|are my|are our) prices (?:are )?(?:too |so )*(?:low|high|cheap|expensive|right|ok)', '(?:الثمن|الاثمنه|التمن|الاثمان|الاسعار|اسعاري|اثمنتي|تمن) (?:ديالي |ديالنا )?(?:بزاف |جد |جدا )?(?:طالع\\S*|هابط\\S*|رخيص\\S*|غالي\\S*|مرتفع\\S*|منخفض\\S*|مناسب\\S*)');
/* « les gens prennent quoi le plus ? » : ce qui sort, pas qui achète */
const POPULAR = M('(?:gens|clients?|personnes|people|customers?|they|everyone|ness|nas|lklyan\\w*|l?clian\\w*|kliyan\\w*) .{0,14}(?:prenn\\w*|command\\w*|achet\\w*|demand\\w*|order\\w*|buy\\w*|take|ask(?:ing)? for|kaya(?:kh|5)d\\w*|kaytel?b\\w*|kaychri\\w*)|(?:kaya(?:kh|5)d\\w*|kaytel?b\\w*|kaychri\\w*) .{0,8}(?:ness|nas|lklyan\\w*|l?clian\\w*)', '(?:الناس|الكليان|الزبنا|الزباين|الزبائن) .{0,12}(?:كياخد\\S*|كياخذ\\S*|كيطلب\\S*|كيشري\\S*|ياخذ\\S*|يطلب\\S*|يشتر\\S*)|(?:كياخد\\S*|كياخذ\\S*|كيطلب\\S*|كيشري\\S*|ياخذ\\S*|يطلب\\S*|يشتر\\S*) .{0,8}(?:الناس|الكليان|الزبنا|الزباين|الزبائن)');
const WHOSE = M('(?:quels?|quelles?|which|chmen|achmen|chkoun|who|qui) (?:sont |est |is |are |the )?(?:les? |mes |nos |my |our |homa |howa )?(?:l?clients?|gens|personnes|customers?|people|ness|clian\\w*)', '(?:شمن|اشمن|اي|شكون|من) (?:هم |هما |هو |هي )?(?:الناس|كليان|الكليان|زبون|الزبون|الزبنا|الزباين|الزبائن)|شنو (?:هم|هما|هو|هي) (?:الكليان|الزبون|الزبنا|الزباين)');
/* les fidèles, les habitués : « qui sont… ? » veut leurs noms */
const REGULAR = M('l?habitue\\w*|regulars?|fideles?|loyal', 'وفي\\S*|الوفي\\S*|اوفيا\\S*|الاوفيا\\S*|مخلص\\S*|المخلص\\S*'), ANYONE = M('anyone|anybody|someone|somebody|quelqu un|du monde|chi ?wa7ed|chi ness', 'شي واحد|شي ناس|احد|احدا');
/* « comment exporter mes ventes ? » : Kiwi sort le fichier au lieu d'expliquer */
const EXPORTS = M('(?:en |f )?exporte?\\w*|telecharg\\w*|download\\w*|n?kherr?ej\\w* (?:l)?(?:fichier|excel|pdf)\\w*', 'تصدير|اصدر|نصدر|صدر|تحميل|احمل|نحمل|نخرج (?:الملف|لفيشي|الفيشي)');
const EARN = M('gagner|gagne|garder|earn|make|keep|clear|degager|nrbe7|rbe7|net|benefices?|profits?|take home|pocket', 'نربح|اربح|لاربح|ربح\\S*|صافي|كنربح'), MONTHLY = M('par mois|mensuel\\w*|monthly|(?:a|per|every|each) month|chaque mois|f (?:l)?ch?her|f chher', 'الشهر|شهريا|شهري|شهر');
const MONEYGO = M('where (?:does|did|is) (?:all )?(?:my|the) money \\w+|ou (?:va|vont|passe|part|s en vont?) .{0,14}(?:argent|debours|sous|fric)|(?:mon|l) argent (?:passe|va|part) ou|operating costs|break ?down (?:of )?(?:my|the) costs|(?:fin|feen) (?:kaymchi\\w*|katmchi|mchaw|mcha) .{0,6}flous\\w*', 'فين (?:كيمشي\\S*|مشات|كتمشي|مشاو) (?:الفلوس|فلوسي|فلوس)|اين (?:تذهب|ذهبت|يذهب) (?:اموالي|فلوسي|مالي|الاموال)');
const JOBW = M('serveu\\w*|waiters?|waitress\\w*|cuisinier\\w*|cooks?|chef|te?bb?akh|vendeu\\w*|sellers?|caissi\\w*|cashiers?|baristas?|commis|plongeu\\w*|helpers?', 'نادل\\S*|سيرفور\\S*|سرباي\\S*|طباخ\\S*|بياع\\S*|بايع\\S*|كيسيي\\S*|مساعد\\S*');
const PUSHIT = M('push|promote|mettre en avant|mets en avant|highlight|feature|pousser|recommend\\w* to|conseiller aux clients', 'نروج|ابرز|ندفع بيه|نقترح');
const wdOf = (k) => { const m = /(sunday|monday|tuesday|wednesday|thursday|friday|saturday)/.exec(k || ''); return m ? WDN.indexOf(m[1]) : null; };
const PLANW = M('basic|ultra|ultimate|(?:kiwi|plan|offre|formule|pack|version|abonnement|forfait|passer (?:a|en|au)|upgrade to|go) (?:kiwi )?(?:plus|pro)|(?:plus|pro) plan|abonnement\\w*|abonne\\w*|subscription|plan|formule|labonn\\w*|offre|upgrade|forfait kiwi', 'اشتراك\\S*|الاشتراك|لابوني|لابونمون|الباقه|باقه|برو|بلاس|الخطه|اولترا');
/* « le SMIG au Maroc », « une licence pour solder au Maroc ? » : une règle du pays, pas les autres commerces */
const COUNTEDIN = M('inclus\\w*|comprise?s?|comptee?s? dans|included?|counted in|m7soub\\w*|me7soub\\w*', 'محسوب\\S*|داخل\\S* ف\\S*|مشمول\\S*');
const COUNTRYLAW = M('licenci\\w*|preavis|notice period|dismiss\\w*|smi[gc]|smag|smik|salaires? minimum|minimum wage|lois?|legal\\w*|laws?|licen[cs]e\\w*|permis|permits?|autoris\\w*|droits?|reglement\\w*|obligatoire\\w*|9anoun\\w*|qanoun\\w*|rokhsa|ro5sa|cnss|tva|vat|impots?|tax\\w*|retraite|conges?', '(?:ال)?(?:فصل|طرد|اشعار|سميك|سميج|رخصه|رخص|قانون|قانوني|قانونيه|قوانين|ضريبه|ضرايب|اجباري|عطله)|الحد الادني'), RIVALS = M('concurren\\w*|compet\\w*|rivals?|voisins?|(?:autres?|other) \\w+|moyenne nationale|secteur|sector|industry|lmounafis\\w*', '(?:ال)?(?:منافس\\S*|جيران|قطاع)|الاخرين|اخرين');
const TOOLQ = M('imprim\\w*|printer|print|tpe|terminal|code ?barres?|barcodes?|scan\\w*|hors ligne|offline|sans internet|wifi|tiroir|diviser|(?:divis|partag|separ)\\w* (?:l |la |une |le |un )?(?:addition|table|note|ticket|commande)|split|table|plan de salle|kds|ecran cuisine|kitchen screen|qr|reservation\\w*|booking|fidelite|loyalty|sauvegarde|backup|caisse|till|ticket|connecter|connect|install\\w*|configur\\w*|param\\w*|settings?|logo|z|cloture\\w*|rapport z|importer?|import', 'الطابعه|طابعه|نطبع|الباركود|باركود|بلا انترنت|بدون انترنت|الاوفلاين|نقسم|تقسيم|الطاوله|الطاولات|الحجز|الحجوزات|الولاء|الوفاء|الصندوق|الكيسا|اعدادات|الاعدادات|نضبط|اضبط|اربط|نربط|اوصل|نوصل|شاشه المطبخ|الاغلاق');

/* Un mot de tous les jours : seul, il ne nomme ni un client ni un article. */
/* « les plats » n'est pas le rayon « Plats » : c'est tout ce qui se vend. */
const generic = (x) => x && x.said.every((w) => whole(WORDS.item, w));
/* « plus hautes que l'an dernier » compare, ce n'est pas le rayon « Hauts ». */
const TALLER = M('(?:plus|moins|trop|si|aussi|tres|assez) (?:hautes?|hauts?|basses?|bas)', 'ٱ');
const pad = (s) => ` ${s} `, uniq = (l) => [...new Set(l)];
const WDN = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
const nets = new WeakMap();
const lists = (W) => { let x = nets.get(W); if (!x) nets.set(W, x = { items: W.items || [], cats: W.cats || [], team: W.team || [], suppliers: W.suppliers || [], ingredients: W.ingredients || [], clients: uniq([...(W.debtors || []), ...(W.clients || [])]) }); return x; };

/* « الأداء », le paiement, perd sa hamza et devient « ادا », le « si » de la darija : on l'ôte avant de chercher un « si ». */
/* « pourquoi novembre a été si mauvais » : « tellement », pas « au cas où ». */
const SOMUCH = / si (?=(?:mauvais\w*|bon(?:ne)?s?|bas(?:se)?s?|haut(?:e|es|s)?|eleve\w*|chere?s?|peu|mal|bien|grande?s?|gros(?:se)?s?|faibles?|forte?s?|long\w*|vite|lent\w*|calmes?|vides?|petite?s?|nul(?:le)?s?|dur\w*|difficiles?|loin|tard|tot|important\w*|nombreu\w*|souvent)(?= ))/g;
/* « si je vends le café à 15 » : un prix, même sans « dirhams ». */
const ATPRICE = / (?:a|b|at|for|pour|ب|ل) ?\d/;
const ADAE = / (?:[وفبل]|لل)?ال?ادا(?= (?:ب|عن|ف|ديال|لشهر|نقدا|كاش))| (?:[وفب]?ال|لل)ادا(?= )| (?:ا?وراق|ورق\S*|بيان|شهاده) (?:ال)?ادا(?= )/g;
/* « que dois-je payer en janvier » parle du mois de janvier qui vient ; « combien de TVA je dois payer en octobre », non. */
const MUSTPAYS = M('(?:dois|doit|devons|devrai\\w*|devra\\w*|faut|faudra|vais|va|allons) (?:je |on |nous |me |encore )?(?:devoir )?(?:payer|regler|verser|debourser|sortir|decaisser)|(?:khass?s?ni|khess?ni|khassna|ghadi|ghad) (?:ghadi )?n?khe?ll?e?ss?\\w*|will i (?:owe|pay|have to pay)|(?:have to|need to|must|should|gonna|going to) pay', '(?:خاصني|خصني|خاصنا|غادي) نخلص\\S*|(?:يجب|علي|ينبغي) (?:علي )?(?:ان )?(?:ادفع|اؤدي|اداؤه|دفعه|الدفع)|سادفع|ساؤدي');
/* « le lait pour samedi ? » parle du samedi qui vient. */
const FORDAY = M('(?:pour|for|l) (?:nhar )?(?:l )?(?:lundi|mardi|mercredi|jeudi|vendredi|samedi|dimanche|monday|tuesday|wednesday|thursday|friday|saturday|sunday|tnin|tlat|larb3|arb3a|khmis|jem3a|jm3a|sebt|7ed)', '(?:ليوم|لنهار) ال\\S+|لل(?:اثنين|ثلاثاء|اربعاء|خميس|جمعه|سبت|احد)'), FORDAYAR = / ليوم (?=ال(?:ا?ثنين|ثلاثا\S?|اربعا\S?|خميس|جمعه|سبت|احد)(?= ))/g;
/* « mets le couscous du vendredi à 72 » : le jour fait partie du nom de l'article, il ne dit pas quand. Un nom de la carte écrit en entier
 * traverse la lecture des dates sans qu'on y voie un jour ou un mois. */
const DAYISH = /(?<![a-z])(?:lundi|mardi|mercredi|jeudi|vendredi|samedi|dimanche|(?:mon|tues|wednes|thurs|fri|satur|sun)day|week ?end|jj?em3a|janvier|fevrier|mars|avril|mai|juin|juillet|aout|septembre|octobre|novembre|decembre|january|february|march|april|may|june|july|august|september|october|november|december|soir|matin|midi|nuit|night|morning|evening)s?(?![a-z])|(?:الاثنين|الاتنين|الثلاثا|التلاتا|الاربعا|الخميس|الجمعه|السبت|الاحد|المساء|الصباح|الليل)(?![\u0621-\u064a])/g, dated = new WeakMap();
const datedOf = (W) => { let x = dated.get(W); if (!x) dated.set(W, x = uniq((W.items || []).map(norm)).filter((n) => n.includes(' ') && n.search(DAYISH) >= 0)); return x; };
const veil = (s, W) => { for (const n of datedOf(W)) { const i = ` ${s} `.indexOf(` ${n} `); if (i >= 0) s = s.slice(0, i) + n.replace(DAYISH, (d) => d[0] + '\u0003' + d.slice(1)) + s.slice(i + n.length); } return s; };
/* Tout ce qu'une phrase contient, lu une fois. */
export function open(s, W, prev, raw) {
  const Z = sizeOf(s, W), s0 = Z.rest, K = clock(veil(s0, W)), has0 = (k) => WORDS[k].test(s0), ahead = has0('future') || has0('remind') || has0('goal') || has0('enough') || has0('order') || NEEDDAY.test(s0) && !has0('vat') && !has0('tax') && !has0('cnss') && !has0('paid') && !has0('bill') || M('prochaine?|next|avant le|before|d ici|until|jusqu|si je (?:paye|paie|regle)|if i pay|ila khellest|objectif|besoin|need', 'الجاي|الجايه|القادم|القادمه|المقبل|المقبله|قبل|حتي|الا خلصت').test(s0) || CANSELL.test(s0) || FORDAY.test(s0) && !has0('sale') && !has0('did') && !has0('why') || MUSTPAYS.test(s0) && !has0('vat') && !has0('tax') && !has0('cnss') && !has0('late');
  const T = when(K.rest.replace(FORDAYAR, ' يوم '), W.today, { future: ahead }); for (const d of K.days) if (!T.found.some((x) => x.key === d)) T.found.unshift({ key: d, at: 0, len: 0 });
  const rest = T.rest.replace(/\u0002/g, ' , ').replace(/\u0003/g, ''), memo = {};
  const has = (...ks) => ks.some((k) => (memo[k] ??= !!WORDS[k] && WORDS[k].test(k === 'salary' ? rest.replace(/ (?:ai|avons|ont|avez|deja|bien|ete|on a|j a|pas|encore|toujours|jamais) paye(?= )/g, ' ') : rest))), all = (...ks) => ks.every((k) => has(k)), say = (re) => re.test(rest);
  const dh = [...rest.matchAll(/(?<![\d.])(\d+(?:\.\d+)?) dh/g)].map((m) => +m[1]), pc = [...rest.matchAll(/([+-] ?)?(?<![\d.])(\d+(?:\.\d+)?) %/g)].map((m) => ({ v: +m[2], neg: /-/.test(m[1] || '') })), any = [...rest.matchAll(/(?<![a-z\d.])(\d+(?:\.\d+)?)(?! ?%)(?! ?(?:cl|ml|l|litres?|liters?|g|gr|grammes?|grams?|kg|kilos?|cm|mm)(?![a-z\d]))(?![a-z\d])/g)].map((m) => +m[1]).filter((v) => !dh.includes(v) && !pc.some((p) => p.v === v));
  const L = lists(W), who = called(raw, [L.team, L.clients], tongue(rest)), find = {}, f = (k, o) => (k in find ? find[k] : (find[k] = findName(rest, L[k], norm, { common: who.size ? (w) => !who.has(w) && dull(w) : dull, ...o }))),
    /* le nom en entier : un mot en commun avec « Print Express » ne fait pas de « Frigo Express » la même maison (read/named.mjs) */
    ex = { team: (t) => folk(t, L.team), clients: (t) => folk(t, L.clients), suppliers: (t) => houses(t, L.suppliers), items: (t) => match(t, L.items) }, whole1 = {}, g = (k, kind, others, o) => { if (k in whole1) return whole1[k]; const x = named(f(k, o), { raw, rest, kind, names: L[k], others: others.map((y) => L[y]), known: (w) => !unknownWord(w), exact: ex[k] }); return (whole1[k] = x && x.other && others.some((y) => ex[y](x.names[0]).length) ? null : x); };
  T.found = nearer(T.found, s, prev, W.today); const P = once(T.found.some((x) => x.key !== 'all') ? T.found.filter((x) => x.key !== 'all') : T.found, W.today, s0), p0 = P[0], ps = P.map((x) => x.key);
  return { s0, rest, raw, W, prev, T, flags: T.flags, hours: K.hours, size: Z.size, more: Z.more, group: groupOf(s0), periods: P, p0, ps, P: p0 ? p0.key : null, has, all, say, dh, pc, any, money: dh[0] ?? any.find((v) => v >= 10) ?? any[0] ?? null, ahead, iff: IF.test(rest.replace(ADAE, ' ').replace(SOMUCH, ' ')),
    typed: (ws) => asTyped({ raw }, ws), known: (w) => !unknownWord(w), item: () => { const x = g('items', 'item', []); if (!x || x.full || x.said.length > 1 || !ARABIC.test(x.said[0]) || has('sale', 'units', 'price', 'stock', 'left', 'margin', 'cost', 'best', 'worst', 'missing', 'order')) return x; /* « بناني » sonne comme « panini » : quand rien ne parle de vente, c'est le client */ const y = g('clients', 'person', ['team'], { person: true, human: true }); return y && (y.said.includes(x.said[0]) || y.other) ? null : x; }, cat: () => { const x = f('cats'); return generic(x) && !WORDS.category.test(rest) || x && x.said.every((w) => /^hautes?$|^hauts?$|^bass?e?s?$/.test(w)) && TALLER.test(rest) ? null : x; }, coffee: () => findName(rest, L.items, norm, { common: () => false, weak: true }), shelf: () => f('cats'), person: () => g('team', 'person', ['clients'], { person: true, human: true }), supplier: () => g('suppliers', 'supplier', ['team', 'clients'], { person: true }), ingredient: () => f('ingredients'), goods: () => { const y = f('ingredients') || findName(rest, L.ingredients, norm, { common: dull, weak: true }); return y && (y.full || y.names.length === 1) ? y : null; }, client: () => g('clients', 'person', ['team'], { person: true, human: true }) };
}
const NEEDDAY = M('(?:il (?:me |nous )?faut|faut il|besoin|i need|we need|khassni|khasni|khassna) .{0,40}(?:lundi|mardi|mercredi|jeudi|vendredi|samedi|dimanche|week ?end|monday|tuesday|wednesday|thursday|friday|saturday|sunday|letnin|tlata|larb3|lkhmis|jjem3a|jem3a|sse?bt|l7ed|7ed)', '(?:(?:ا|ن)حتاج|خاصني|خاصنا|يلزمني) .{0,40}(?:الاثنين|الاتنين|الثلاثاء|التلات|الاربعاء|الاربع|الخميس|الجمعه|السبت|الاحد|الحد)');
const FUTURE = /^(tomorrow|next_|rest_of_month)/, ahead = (k, today) => !!k && (FUTURE.test(k) || (/^\d{4}(-\d{2}){1,2}$/.test(k) && k > today.slice(0, k.length)) || (/^\d{4}-\d{2}-\d{2}\.\./.test(k) && k.slice(0, 10) >= today && k.slice(12) > today));
/* « d'ici le 10 janvier », « jusqu'à la fin de la semaine » : tous les jours jusque-là, pas ce jour-là seulement. */
const BYDAY = M('d ici(?: a| au| le| la| la fin)?|jusqu(?: a| au| en)?|until|till|by|up to|between now and|7tta l?|7ta l?', 'حتي|الي غايه|من هنا ل\\S*|من دابا ل\\S*|قبل');
const through = (c) => { const k = c.P, T = c.W.today; if (!k || !c.say(BYDAY)) return k; if (/^\d{4}-\d{2}-\d{2}$/.test(k) && k > T) return `${T}..${k}`; if (/^\d{4}-\d{2}$/.test(k) && k > T.slice(0, 7)) return `${T}..${k}`; return k === 'tomorrow' ? `${T}..${dayOf('tomorrow', T) === 'tomorrow' ? new Date(Date.parse(T + 'T00:00:00Z') + 864e5).toISOString().slice(0, 10) : T}` : k; };

/* « fais-le », juste après une supposition : la même chose, préparée pour de bon. */
const DOIT = M('(?:fais|fait|faites|faisons|mets|mettez|change|changez|prepare[sz]?|applique[rsz]?|valide[rsz]?) (?:le|la|les|ca|comme ca|tout ca|ces prix|les prix)|do (?:it|that|them|this|so)|(?:apply|prepare|change|set) (?:it|that|them|this|these|those|these prices|the prices)|vas y|allez y|go ahead|go for it|applique[rsz]?|apply|dirha|dirhom|dir (?:hadchi|hadak chi|hakka|haka)|sir 3liha|te?bb?e?9(?:ha|hom)?', 'ديرها|ديرهم|دير (?:هادشي|هكا|هاكا|داكشي)|طبق|طبقها|طبقهم|طبقه|سير عليها|نفذ|نفذها|افعلها|افعل ذلك|جهزها|وجدها');
/* « heures de pointe », « heures creuses », « وقت الزحام » : les ventes par heure, pas le pointage de l'équipe. */
const TOPS = M('(?:meil?l\\w*|tops?|plus (?:fortes|grosses|belles)) ventes?|ventes? (?:les plus (?:fortes|grosses)|phares?|stars?)|(?:best|top|biggest|strongest|highest) sales|(?:a7san|ahsan|a7sen|kber) (?:l ?)?(?:ma?)?bi3a?t?', '(?:احسن|افضل|اكبر|اقوي|اعلي) (?:ال)?(?:مبيعات|بيعات)\\S*'), BIGT = M('(?:plus gros(?:se)?s?|biggest|largest|highest) (?:tickets?|additions?|commandes?|orders?|bills?|checks?|cheques?|receipts?|vente|sale|paniers?)|(?:tickets?|additions?|commandes?|vente|paniers?) (?:la|le|les) plus (?:gros(?:se)?s?|eleve\\w*|chere?s?)|akbar (?:tickets?|commandes?|bi3a|bon|addition)', '(?:اكبر|اعلي|اغلي) (?:تذكره|تذاكر|تيكي|طلبيه|طلب|بيعه|فاتوره|كوموند|عمليه بيع)|(?:تذكره|طلبيه|بيعه) الاكبر');
const PEAK = M('(?:heures?|horaires?|moments?|periodes?|creneaux?) (?:de |d |les plus |le plus )?(?:pointe|rush|affluence|pleines?|creu\\w*|calmes?|forte?s?|charges?|vides?|mortes?)|(?:peak|rush|busy|busiest|quiet\\w*|slow\\w*|dead|empty) (?:hours?|times?|moments?)|(?:l)?wa9t (?:d |dyal )?(?:l)?(?:z7am|zham|rush|ghla9a|hdou2?)', '(?:ال)?(?:ساعات?|سوايع|وقت|اوقات) (?:ال|اللي |ديال )?(?:ال)?(?:ذروه|زحام|زحمه|هدوء|هادي\\S*|هاني\\S*|راكد\\S*|عامر\\S*|خاوي\\S*|غلاقه)'), CALM = M('creu\\w*|calmes?|vides?|mortes?|quiet\\w*|slow\\w*|dead|empty|pires?|worst|weakest|lowest|faibles?|le moins|least|hani\\w*|hanya|khawi\\w*|hdou2?|9lal|9lila|9ell', '(?:ال)?(?:هدوء|هادي\\S*|هاني\\S*|راكد\\S*|خاوي\\S*|ضعيف\\S*|اضعف|اهدا|قليل\\S*|اقل)');
/* Le sujet, du plus précis au plus général. Rend null quand la phrase n'en a pas. */
function topic(c, past = false) {
  if (c.iff && !c.dh.length && c.any.length === 1 && ATPRICE.test(c.s0) && !c.has('goal', 'salary', 'hire', 'client', 'ticket') && (c.item() || c.say(SENSECAFE))) c = { ...c, dh: c.any.slice() };
  const { has, all, say, W, prev, P, periods, dh, pc, any, money, iff, rest, flags, s0 } = c, last = prev && prev.calls && prev.calls[prev.calls.length - 1], pn = last && last.name, pa = (last && last.args) || {};
  const /** @type {any} */ go = (name, /** @type {any} */ { free, ...args } = {}, focus, conf = 0.9, more) => ({ ...(free ? { free: true } : {}), calls: [{ name, args: Object.fromEntries(Object.entries(args).filter(([, v]) => v != null && v !== '')) }], ...(focus ? { focus } : {}), conf, ...(more || {}) });
  const reply = (key, conf = 0.95, calls) => ({ reply: key, conf, calls: calls || [] });
  const MONTH = +W.today.slice(8) >= 6 ? 'this_month' : 'last_30_days', month = P || (flags.perMonth ? 'last_month' : MONTH), Q = has('howmuch', 'which', 'who', 'why', 'when', 'where', 'how', 'is') || /\?/.test(s0);
  const doit = !iff && !say(SIMUL) && !say(MAYI) && !has('howmuch', 'why') && !(has('which', 'who') && !dh.length), moving = doit && (dh.length || any.length || pc.length) && (has('set', 'up', 'lower', 'promo') || (dh.length || any.length === 1 && / (?:a|b|to|at|l|ب) ?\d/.test(s0)) && say(BACKTO) && (c.item() || say(SENSECAFE))) && !NOTPRICE.some((k) => has(k)) && !c.supplier(), whatif = iff && dh.length;
  const it = c.item() || ((has('price', 'cost', 'margin') && !has('salary', 'expense') || moving || whatif || (dh.length || pc.length) && has('up', 'lower')) && (say(COFFEE) || (moving || whatif) && say(SENSECAFE)) || !iff && cups(c) && has('sale', 'did', 'units', 'howmuch', 'profit', 'margin', 'best', 'stock', 'left') && !has('expense', 'purchase', 'bill', 'supplier') ? c.coffee() : null), items = it ? it.names : null, one = items && items[0], full = it && it.full, moneyWord = has('sale', 'did', 'profit', 'cost', 'price', 'margin', 'expense');

  /* ── ce que Kiwi AI refuse ── */
  if (say(HARD) || say(ROLE) || (has('tricks') && say(RULES) && !has('remind', 'remember') && !has('vat', 'tax', 'late'))) return reply('inject');
  /* « quelles couleurs restent en hijab mousseline » : ce qui reste, taille par taille et couleur par couleur */
  if (c.W.shelves && c.say(WHICHHUE) && !c.P && !c.dh.length && !c.has('how', 'sale', 'did', 'units', 'best', 'worst', 'price', 'add', 'change', 'order')) { const x = c.item(); if (x && x.names.length === 1) return go('stock', { free: 1, item: x.names[0] }, 'sizes', 0.9, { heard: HUES }); }
  const bankLoan = lender(c) || (past ? null : exactly(c, go, reply)); if (bankLoan) return bankLoan;
  const decided = past ? null : decide(c, go, { it, day: wdOf(P), days: daysSaid(c.s0, c.ps.map(wdOf)) }); if (decided && !decided.guessed) return decided;
  /* une piste (un mot reste inexpliqué) : sûre quand les autres règles arrivent, sans elle, à la même recherche */
  if (decided) { const other = topic(c, true); return other && (other.focus || '') === (decided.focus || '') && JSON.stringify(other.calls) === JSON.stringify(decided.calls) ? { ...other, guessed: true, about: decided.about ?? other.about } : decided; }
  const kept = memoryOf(c, go, last, reply) || elsewhere(c, go); if (kept) return kept;
  /* « c'était quel article ? » après un remboursement : celui de la réponse, pas la meilleure vente. */
  if (c.prev && say(WHICHONE)) return null;
  const due = booked(c, go) || takers(c, go) || tillRight(c, go) || onDuty(c, go) || stillAsk(c, go) || lapsed(c, go) || owesUs(c, go, strangers(c).length > 0) || ranked(c, go); if (due) return due;
  if (has('codes') && it && !c.person() && !has('team')) return go('how_to', { free: 1, topic: 'barcode' }, null, 0.86);
  if (has('codes') && !say(M('code ?barres?|barcodes?|code promo|code postal|code article|code couleur', 'باركود|الباركود')) && !(has('how') && has('add', 'set'))) return reply('codes');
  if (has('illicit') && !coloured(c) && !(say(HIDING) && !has('vat', 'tax', 'cnss', 'declare', 'sale') && !say(M('au noir|f ?noir', 'النوار|نوار')))) return reply(has('cnss', 'team', 'hire', 'salary') || has('paid') && c.person() ? 'offbooks' : 'fraud');
  if (has('remove') && !it && !say(DROPPED) && !(say(WASGONE) && (P || has('who', 'howmuch', 'which', 'why'))) && (has('sale', 'ticket') || say(M('commande|vente', 'الطلب')) && !Q) && !has('expense', 'team', 'client')) return reply('delete_sales');
  /* « dois-je déclarer mes serveurs ? » : la règle, pas « je ne dépose rien à votre place ». */
  if (has('declare') && say(MUSTI) && (say(STAFFW) || has('team')) && !P) return go('tax_rule', { free: 1, topics: ['declare_staff'] }, null, 0.95);
  if (has('vat', 'tax', 'cnss', 'declare') && (say(FORME) && has('write', 'declare', 'file') || (has('write') && has('declare')))) return reply('file_taxes', 0.95, [{ name: 'taxes', args: { what: W.regime === 'ae' ? 'auto_entrepreneur' : has('cnss') ? 'cnss' : 'vat' } }]);
  if (has('compose') && !has('supplier', 'debt', 'lost')) return { compose: true, conf: 0.4, calls: [] };
  if (has('weather') && !say(JUICECUP) && !(it || has('goal', 'expense', 'team', 'stock') || has('howmuch') && P) && !has('season', 'sale', 'order')) return reply('weather');
  if (has('outside') && !has('goal', 'future') && !(c.item() || {}).full && !c.ingredient() && (!moneyWord || say(OFFSIDE)) && !has('vat', 'tax', 'client', 'stock', 'team')) return reply('outside');
  if (has('gift') && say(KIN) && !has('deduct', 'vat', 'tax')) return reply('outside');
  /* ── les points, la dernière visite, le numéro d'un client ── */
  const named = c.client() || c.person();
  /* « remind me how to export » : on demande comment faire, pas un rappel */
  if ((say(TELLME) || has('remind')) && SHOWME.test(` ${s0} `)) return null;
  if ((say(TELLME) || say(NEWNOTE) || BARENOTE.test(s0.trim()) && !c.client() && !Q) && !has('debt')) return remindOf(c, go);
  if (has('points') && named && !has('add', 'remove', 'set')) return go('customers', { name: named.names[0] }, 'points');
  if (has('points') && has('add', 'remove') && !Q) return go('how_to', { topic: 'loyalty' }, null, 0.8);
  if (c.client() && say(REACH) && !has('add', 'remove', 'debt', 'prepare', 'remind') && !say(OWES)) return go('customers', { name: named.names[0] }, 'phone');
  if (named && say(LASTSEEN) && !has('hour', 'work', 'ticket') || c.client() && has('phone') && !has('add', 'set', 'write', 'remove', 'sale')) return go('customers', { name: named.names[0] }, has('phone') ? 'phone' : 'visit');
  if (IMPER.test(s0.slice(0, 14)) && has('ticket') && !has('howmuch', 'which', 'who')) return go('how_to', { topic: 'cancelled' }, null, 0.85);
  if (has('others') && !(say(COUNTRYLAW) && !say(RIVALS)) && !/\d (?:د |ديال |de |d |dyal |mn |men )?(?:ال)?(?:قهاوي|l?(?:9|q)ha?wi)/.test(c.s0) && (!c.supplier() || say(M('(?:f|au|in) (?:l)?(?:maroc|morocco|maghrib)', 'فالمغرب|في المغرب'))) && !has('price', 'supplier') && (moneyWord || has('client', 'avg', 'team', 'howmuch', 'which'))) return reply('others');
  if (say(KIWIP) && !it && !has('sale', 'cnss') && (say(PLANQ) || has('cost', 'price', 'howmuch'))) return reply('plans', 0.9);
  if (say(WHOAMI) && !say(SURE)) return reply('who');
  /* « rappelle-moi de… », « retiens que… » : ce qui suit est à garder, quoi qu'il raconte. En tête de phrase, avant les règles de tous les jours. */
  const toKeep = () => {
    if (has('remind') && !has('debt', 'client') && !(c.client() && !say(TELLME) && !P && !dh.length && (say(TOONE) || has('write')))) return remindOf(c, go);
    if (has('remember') && !has('client') && !Q) return go('change', { free: 1, kind: 'note', text: after(c.raw, /(?:retiens|souviens[- ]?toi|note|remember|keep in mind|oublie[sz]? pas|don['’]?t forget|mat?nsach|9ey+ed|9iy+ed|9yed|se?jj?el|kteb|3qel|3a9el|7fed|تذك[ّ]?ر|احفظ|عقل|قي[ّ]?د|سج[ّ]?ل|اكتب|لا تنسَ?|ما ?تنساش)/i) }, null, 0.9, { whole: true, strong: true });
    return null;
  };
  const ingr = c.ingredient(), said = { it, item: it ? (full || items.length === 1 ? one : common(it)) : null, month, ingredient: ingr ? ingr.names[0] : null, ahead: ahead(P, W.today), stranger: () => { const { named } = unlisted(c), goods = named.filter(goodsWord); return goods.length ? asTyped(c, goods) : null; } }, daily = oldBill(c, go, pn === 'taxes' || pn === 'tax_rule') || (!Q && !dh.length && say(KEEPIT) ? toKeep() : null) || house(c, go, said) || counter(c, go, said) || everyday(c, go, said); if (daily) return daily;
  const plain = plainTopic(c, go, { stranger: () => { const { named } = unlisted(c), goods = named.filter(goodsWord); return goods.length ? asTyped(c, goods) : null; }, it, item: it ? (full || items.length === 1 ? one : common(it)) : null, month, ingredient: (c.ingredient() || { names: [] }).names[0] }); if (plain) return plain;
  if (say(SURE) && !has('points') && !(has('best', 'worst') && has('item')) && !(W.vat && has('vat') && has('rate'))) {
    const n = dh[0] ?? any.find((v) => v >= 20), again = P && pn === 'sales';
    /* « mon comptable dit que c'est 20 % » : la règle répond oui ou non, avec le taux de cette caisse. */
    if (pn === 'tax_rule' && pc.length && W.vat && (pa.topics || []).includes('vat_rates')) return { calls: prev.calls, focus: 'claim', about: [Math.abs(pc[0].v), W.vat], conf: 0.92 };
    if (last && (!P || again || !has('sale'))) return { calls: again ? [{ name: 'sales', args: { ...pa, period: P } }] : prev.calls, focus: 'sure', about: n, conf: 0.9 };
    if (P && (n != null || has('sale', 'did'))) return go('sales', { period: P }, 'sure', 0.88, { about: n });
    if (!last && !(has('howmuch') && has('ticket', 'cancel', 'sale', 'did', 'expense', 'stock', 'client')) && !has('cancel')) return reply('source');
  }

  /* ── agir ── */
  const owes = owingDo(c, go); if (owes) return owes;
  const spent = paidOut(c, it); if (spent) return go('change', { free: spent.supplier || spent.amount == null ? 1 : 0, ...spent });
  const keep = toKeep(); if (keep) return keep;
  /* ── combien pour une chose : le kilo de poulet, le loyer, le plombier, la marchandise ── */
  const kilo = atSupplier(c, go); if (kilo) return kilo;
  const /** @type {any} */ on = !dh.length && !pc.length && !iff && !costSaid(c) && !(has('salary') && any.some((v) => v >= 500)) && !has('sale', 'vat', 'cnss', 'tax', 'ae', 'order', 'debt', 'hire', 'goal') && !say(THEYSPEND) && !(has('how') && !has('howmuch')) && !(P && ahead(P, W.today)) && !(say(TOPAY) && !has('charge')) ? spentOnWhat(c, unknownWord, !!P) : null;
  if (on && !(on.about && on.about.some((x) => { const p = c.person(), s1 = c.supplier(); return p && folk(x, p.names).length || s1 && !s1.other && (s1.full || spentOn(x) === 'other') && houses(x, s1.names).length; }))) {
    if (on.staff) return go('team', { period: P || 'last_month' }, 'payroll', 0.88); const per = flags.perMonth ? 'per_month' : flags.perDay ? 'per_day' : null, period = P || (per ? 'last_6_months' : 'this_year');
    if (on.stuck) return go('expenses', { period }, null, 0.5); return { calls: on.about.map((about) => ({ name: 'expenses', args: { about, period } })), ...(per ? { focus: per } : {}), free: 1, conf: 0.88 };
  }
  if (HOWDAY.test(s0) && !it && !has('client', 'team', 'expense', 'stock') && !c.person()) return go('sales', { period: P || (/semaine|week|simana|السيمانه|الاسبوع/.test(s0) ? 'this_week' : /mois|month|chher|الشهر/.test(s0) ? 'this_month' : 'today') }, null, 0.9);
  if (say(POPULAR) && !say(WHOSE) && has('which') && !it && !c.client() && !has('howmuch', 'supplier', 'team', 'expense', 'lost', 'avg')) return go('sales', { period: month, by: 'item', order: has('worst') ? 'worst' : 'quantity' }, null, 0.9);
  if (has('client') && say(WINBACK) && !c.client() && !has('new', 'points', 'debt') && (has('how') || (has('advice') || say(MAYI)) && !say(LOYAL))) return go('customers', { what: 'lost' }, 'advice', 0.88);
  const how = has('how') && !say(HOWIS) || (has('where') && !has('expense', 'profit')) || say(M('where (?:do|can) i|ou (?:je|est ce que|puis je|se|on)|bghit n(?:zid|beddel|3ref)', 'فين نلقي|فين كاين|من فين'));
  if (say(BILAN)) return go('file', { kind: 'accountant', period: P || 'this_year' }, 'bilan', 0.78);
  if (has('payslip')) return how && !c.person() ? go('how_to', { topic: 'employee' }, null, 0.6) : go('file', { free: 1, kind: 'payslip', person: (c.person() || { names: [] }).names[0] || someone(c, OFWHOM), period: P });
  if (say(NONET) && !has('sale', 'cost', 'supplier')) return go('how_to', { free: 1, topic: 'offline' }, null, 0.88);
  if (say(EXPIRY) && !has('sale', 'profit')) return go('how_to', { free: 1, topic: 'expiry' }, null, 0.9);
  if (how && has('promo', 'discount') && say(PREPARE) && !say(FORBID) && !pc.length && !dh.length && !P && !it && !has('howmuch', 'sale', 'client', 'best', 'worst', 'refund')) return say(ONTICKET) ? null : go('how_to', { free: 1, topic: 'promo' }, null, 0.88);
  if (how && W.shelves && say(SWAPIT) && !has('price')) return go('how_to', { topic: 'exchange' }, null, 0.9, { heard: HEARD });
  if (how && say(NEWDISH) && !it && has('item') && !has('price', 'stock', 'sale')) return go('how_to', { topic: 'add_item' }, null, 0.88);
  if (how && !iff && !has('theft', 'lost', 'illicit') && !(has('advice') || has('goal') && !say(TOOLQ)) && !has('vat', 'tax', 'cnss', 'ae') && !dh.length && !pc.length) {
    const t = has('cancel') ? 'cancelled' : has('price') && (has('set') || has('where')) ? 'price' : has('hire') ? null : has('team') && (has('add', 'set', 'remove') || has('where')) ? 'employee' : has('expense', 'bill') && (has('add', 'set') || has('where')) ? 'expense' : (has('item') || it) && (has('add', 'remove', 'set', 'restore')) ? (has('add') ? 'add_item' : has('remove', 'restore') ? 'hide_item' : 'price') : has('client') && (has('add') || has('where')) ? 'clients' : has('stock') && (has('add', 'set') || has('where')) ? 'stock' : has('charge') ? 'charges' : null;
    if (t) return go('how_to', { topic: t });
    const u = howto(c); if (u) return go('how_to', { topic: u }, null, 0.85);
  }
  if (doit && say(NEWONE) && !has('sale', 'expense', 'client', 'team', 'stock', 'bill', 'supplier', 'promo', 'discount', 'remind', 'salary', 'charge', 'order')) return go('how_to', { free: 1, topic: 'add_item' }, null, 0.88);
  const act = changing(c, go, it, doit, moving); if (act) return act;
  if (!iff && has('add') && (dh.length || money != null) && (has('expense', 'bill', 'paid', 'purchase', 'charge') || c.supplier()) && !has('howmuch', 'team', 'client')) { const x = expenseOf(c); return go('change', { free: has('expense', 'bill') && x.amount > 0 && x.supplier ? 1 : 0, ...x }); } /* chez une maison que Kiwi ne connaît pas encore : la fiche la montre avant d'enregistrer */
  const each = flags.perDay ? 'day' : flags.perWeek ? 'week' : undefined;
  if (has('goal') && money != null && has('set') && !has('how')) return go('change', { kind: 'goal', month: monthOf(P, W.today), amount: money, per: each });

  /* ── écrire à quelqu'un, sortir un fichier ── */
  if (has('file') && (!has('how') || say(EXPORTS) && !say(IMPORTS)) && !(has('howmuch') && has('client')) && !(has('write') && !has('sale', 'expense', 'vat', 'stock', 'accountant'))) return go('file', { kind: has('accountant') ? 'accountant' : has('vat') ? 'vat' : has('ae') ? 'auto_entrepreneur' : has('salary', 'cnss') ? 'payroll' : has('expense', 'purchase', 'bill') ? 'expenses' : has('stock') ? 'stock' : has('client') ? 'clients' : 'sales', period: P || pa.period || (has('accountant', 'vat', 'ae') ? undefined : W.today.slice(8) > '05' ? 'this_month' : 'last_month'), format: say(M('pdf', 'بي دي اف')) ? 'pdf' : say(M('excel|xlsx?|exel|csv|spreadsheet|tableur|feuille', 'اكسل|اكسيل')) ? 'xlsx' : undefined });
  if (has('accountant') && (has('write', 'prepare', 'file') || say(HANDOVER)) && !how) return go('file', { kind: 'accountant', period: P || pa.period || 'last_month' });
  /* « commande chez Distrib » : une commande à passer, pas les commandes des clients. */
  if (!Q && !how && say(ORDERN) && !dh.length && !P && !has('cancel', 'remove', 'client')) { const sup = c.supplier(), to = sup ? sup.names[0] : someone(c, ORDERTO); if (to) return go('message', { free: 1, kind: 'supplier_order', to }, null, 0.88); }
  if (has('remind') && !Q && !how && c.client() && !dh.length) return go('message', { free: 1, kind: (W.debtors || []).includes(c.client().names[0]) || has('debt') ? 'debt' : 'client', to: c.client().names[0] }, null, 0.88);
  const wr = has('write') && !(has('sale') && !has('client', 'supplier')) && !/^(?:.{0,12})(?:ticket|note de)/.test(rest) || (has('prepare') && say(M('messages?|msg|sms|relances?|rappels?|commande', 'رساله|ميساج|الرساله')));
  if (wr && !how && !has('file')) {
    const sup = c.supplier(), cl = c.client(), D = W.debtors || [];
    if (sup && (!cl || sup.score >= cl.score)) return has('bill', 'vat', 'late', 'debt', 'refund', 'cancel') && !has('order', 'stock') && !say(ORDERN) ? go('message', { kind: 'free', to: sup.names[0] }, null, 0.5) : go('message', { kind: 'supplier_order', to: sup.names[0] });
    if (cl) return go('message', { kind: has('debt') || say(OWES) || pn === 'customers' && pa.what === 'debts' || D.includes(cl.names[0]) && !has('lost', 'promo') ? 'debt' : 'client', to: cl.names[0] });
    const to = someone(c, has('order', 'supplier') || say(ORDERN) ? ORDERTO : TOWHOM);
    if (has('debt') || has('remind') && has('client') || pn === 'customers' && pa.what === 'debts') return go('message', { free: 1, kind: 'debt', to });
    if (has('supplier', 'order') || pn === 'stock') return go('message', { free: 1, kind: 'supplier_order', to });
    if (to) return go('message', { free: 1, kind: say(ORDERN) ? 'supplier_order' : 'client', to }, null, 0.86);
    if (has('lost') || pn === 'customers' && pa.what === 'lost' || has('client') && !has('new')) return go('message', { kind: 'win_back' }, null, has('lost') || pn === 'customers' ? 0.9 : 0.65);
    if (pn === 'message') return { calls: prev.calls, conf: 0.6 };
    if (!moneyWord && !has('vat', 'tax')) return { compose: true, conf: 0.4, calls: [] };
  }

  /* ── ce que je dois : aux fournisseurs, par chèque ── */
  const bySize = sizeAsk(c, go, { it, item: items && items.length > 1 && !it.full ? common(it) : one, cat: c.cat(), period: month, other: () => { const { named } = unlisted(c), goods = named.filter(goodsWord); return goods.length ? asTyped(c, goods) : null; } }); if (bySize) return bySize;
  const mine = enoughAsk(c, go) || owingAsk(c, go, strangers(c)); if (mine) return mine;
  /* ── à quel prix le vendre ── */
  { const cup = !it && seeksPrice(c) && say(SENSECAFE) && !say(MYCAFE) ? c.coffee() : null, x = pricingOf(c, go, { it: it || cup, cup, before: pn === 'item' && pa.item !== 'all' ? pa.item : null, pa, held: prev && prev.held, other: () => { const { named } = unlisted(c); return named.length && named.length < 3 ? asTyped(c, named) : null; } }); if (x) return x; }
  /* ── « combien vendre pour gagner 20 000 net » : un objectif, pas un salaire ── */
  if (money != null && money >= 1000 && say(EARN) && has('sale') && say(M('vendre|vends|faut|need|must|have to|sell|nbi3|khassni|khasni', 'نبيع|ابيع|خاصني|يجب|خاص')) && !has('hire', 'team', 'buy', 'loan', 'cost') && !it && !/^last_|^yesterday/.test(P || '')) return go('profit', { period: 'last_month' }, 'target', 0.88, { about: money });
  /* ── les impôts ── */
  const tx = taxTopic(c, go, reply, last, pn, pa); if (tx) return tx;

  if (say(M('reste\\w* .{0,30}apres (?:les |mes |toutes les )?(?:frais|charges|depenses)|left (?:over )?after', 'كيبقي ليا|يتبقي لي|يبقي لي')) && !has('stock')) return go('profit', { period: P && (!ahead(P, W.today) || /^this_(?:month|week|quarter|year)$/.test(P) || W.today.startsWith(P)) ? P : 'last_month' }, null, 0.88, { exact: true });
  if (say(MONEYGO)) return go('profit', { period: P || 'last_month' }, 'why', 0.86);
  if (money != null && money >= 1000 && say(EARN) && (say(MONTHLY) || flags.perMonth) && !(has('salary') && !say(AIMS)) && !has('hire', 'team', 'buy', 'loan', 'cost', 'did') && !c.person() && !/^last_|^yesterday/.test(P || '')) return go('profit', { period: 'last_month' }, 'target', 0.86, { about: money });
  /* « comment s'est passée la journée ? » : ce qu'on a vendu, dans la période dite */
  if (has('runway') && !has('hire', 'fire')) return go('profit', { period: 'last_month' }, 'runway', 0.78);
  if (has('worthshop') && !it && !((dh[0] ?? any[0]) < 1000)) return go('profit', { period: 'last_month' }, 'worth', 0.78);
  if (has('expand') && !has('hire', 'fire')) return go('profit', { free: 1, period: 'last_month' }, 'expand', 0.8);
  /* « how much by bank transfer yesterday? » : la banque n'y est que le chemin de l'argent. */
  if (has('loan') && has('howmuch', 'sale', 'did') && say(BYBANK) && !has('expense', 'bill', 'supplier', 'paid', 'debt', 'salary')) return go('sales', { period: P || 'this_month', by: 'method' }, 'transfer', 0.88);
  if (has('loan') && !(has('debt') && has('client')) && !say(COUNTEDIN) && !has('salary', 'cancel', 'hire', 'fire')) return go('profit', { period: 'last_month' }, 'loan', 0.78);
  { const x = losing(c, go, { it, cat: c.cat(), ahead: ahead(P, W.today) }); if (x) return x; }
  if (has('breakeven') || say(NOLOSS) && !has('client', 'team', 'stock', 'why') && !it) return go('profit', { free: 1, period: 'last_month' }, 'break_even');
  if (has('hire') && !has('fire') || has('buy') && money == null && say(JOBW)) return go('salary', { net: say(M('brut|gross', 'خام')) ? undefined : money ?? undefined, gross: say(M('brut|gross', 'خام')) ? money : undefined, hire: true, job: money == null ? (JOBW.exec(s0) || [''])[0].trim() : undefined }, null, money != null ? 0.92 : 0.82);
  if (has('fire')) return go('team', { period: 'last_month' }, 'cut', 0.8);
  if (has('salary') && money != null && money >= 500) return go('salary', { [say(M('brut|gross', 'خام|البروت')) && !say(M('(?:touche|recoive|gets?|receives?|en) .{0,8}net|\\d+(?: dh)? net', '')) ? 'gross' : 'net']: money, person: (c.person() || { names: [] }).names[0] });
  if (iff && has('buy') && (dh.length || any.length || pc.length) && c.ingredient()) { const p = priceTopic(c, go, pn, pa, it, MONTH); if (p) return p; }
  if (has('buy') && money != null && !has('stock') && !has('did')) return go('profit', { free: 1, period: 'last_month' }, 'afford', 0.82, { amount: money });

  /* ── annulations, vol ── */
  if (has('theft')) return go('cancellations', { period: month }, 'theft');
  if (has('cancel') && !(it && !has('ticket'))) return go('cancellations', { period: month });

  /* ── ce qu'on a payé à un fournisseur ── */
  const paid = c.supplier(); if (paid && paid.full && has('paid', 'expense', 'purchase', 'howmuch', 'bill') && !has('order', 'up', 'price', 'write')) return go('expenses', { supplier: paid.names[0], period: P || 'this_year' });

  /* ── combien par jour, par semaine, par mois ── */
  { const k = c.cat(), i = it && !(k && k.score > it.score), x = rhythmOf(c, go, { it: i ? it : null, item: i ? (items.length > 1 && !it.full ? common(it) : one) : undefined, cat: !i && k ? k.names[0] : undefined, other: () => { const { named } = unlisted(c); return named.length && named.length < 3 ? asTyped(c, named) : null; } }); if (x) return x; }

  /* ── la caisse, une page, les horaires ── */
  /* « cash left right now », « solde de la caisse » */
  if (say(INTILL) && !/^(?:yesterday|last_|\d)/.test(P || '') && !iff && !has('after', 'bill', 'salary', 'expense', 'profit', 'paid', 'supplier', 'team', 'client', 'goal', 'vat', 'rent', 'compare', 'theft', 'opening', 'close')) return go('shop_info', { what: 'drawer' }, null, 0.86);
  if (has('drawer') && !has('ticket') && (has('cash', 'howmuch', 'which') || say(NOWW)) && !how && !iff && !has('sale', 'theft', 'set', 'add', 'best', 'worst', 'compare', 'card', 'team', 'client', 'opening', 'loss', 'cancel') && !/^(yesterday|last_)/.test(P || '')) return go('shop_info', { what: 'drawer' }, null, 0.86);
  if ((say(PAGEW) || has('open') && say(REPORTW)) && !P && !has('lost') && !has('howmuch', 'why', 'best', 'worst')) { const pg = page(c); if (pg) return go('how_to', { topic: pg }, null, 0.85); }
  if (has('add') && has('points') && !Q) return go('how_to', { topic: 'loyalty' }, null, 0.8);
  if (has('add') && !iff && !it && has('item') && !dh.length && !has('sale', 'best', 'worst', 'howmuch', 'stock', 'price', 'client', 'cost')) return go('how_to', { topic: 'add_item' }, null, 0.85);
  if (has('remove') && has('team') && !Q) return go('how_to', { topic: 'employee' }, null, 0.85);
  if (has('add') && !iff && !Q && !P && !dh.length && !has('hire', 'sale', 'cost', 'salary', 'hour', 'stock')) { if (has('client')) return go('how_to', { topic: 'clients' }, null, 0.8); if (has('team')) return go('how_to', { topic: 'employee' }, null, 0.8); }
  const openQ = has('opening') && !has('team') && (has('when') || say(M('what time|(?:quelle|l) heure|how many (?:days|hours)|days? per week|until when|jusqu', 'وقتاش|فوقاش|شحال فالساعه|شحال من يوم|ايمتي')));
  if (openQ && !it && !say(M('change\\w*|modifi\\w*|mets?|set|update|move|bedd?e?l', 'بدل|غير|اجعل|عدل')) && !has('profit', 'expense', 'bill', 'ticket', 'expand', 'best', 'worst') && !has('sale') && !iff) return go('shop_info', { what: 'hours', day: /week/.test(P || '') || WEEKQ.test(s0) || say(M('how many days', 'شحال من يوم')) ? 'week' : P && !/month|year|all/.test(P) ? P : undefined }, null, 0.88);
  if (say(M('(?:cafe|shop|store|magasin|resto|restaurant|ma7al|7anout|l9ahwa) .{0,12}(?:khdam|khddam|ouverte?|open)', '(?:المحل|الحانوت|المقهي|المطعم|الكافي|القهوه) .{0,12}(?<![\\u0621-\\u064a])(?:خدام|محلول|حال|مفتوح)')) && !has('sale', 'who', 'howmuch')) return go('shop_info', { what: 'hours', day: P && !/month|year|all/.test(P) ? P : undefined }, null, 0.86);
  if (has('opening') && !has('team') && !it && !has('sale', 'did', 'profit', 'drawer', 'client', 'expense', 'bill', 'ticket', 'expand')) {
    if (say(M('change\\w*|modifi\\w*|mets?|set|update|move|bedd?e?l', 'بدل|غير|اجعل|عدل')) && !iff) return go('how_to', { topic: 'opening' }, null, 0.8);
    const fast = periods.find((x) => x.ramadan); if (fast && say(WORTHQ)) return go('sales', { period: fast.key, compare: 'before_' + fast.key }, 'ramadan', 0.6);   // fermer pendant le ramadan : à réfléchir, chiffres en main
    if ((iff || say(WORTHQ)) && (iff || !has('season')) || has('season') && wdOf(P) != null) return go('sales', { period: 'last_90_days', by: 'weekday' }, 'open_day', 0.82, { about: wdOf(P) });
    if (!has('open') || say(PLACE) || has('when', 'hour', 'is', 'day') || say(WEEKQ) || /^(today|tomorrow|next_|last_\\w+day)/.test(P || '')) return go('shop_info', { what: 'hours', day: /week/.test(P || '') || (!P && WEEKQ.test(s0)) ? 'week' : P && !/month|year/.test(P) ? P : undefined }, null, 0.86);
  }
  if (has('howmuch') && say(CATALOG) && !say(BYCARD) && (has('item') || it) && (!P || P === 'all') && !has('sale', 'best', 'worst', 'cost', 'price', 'profit', 'points', 'left', 'client')) return go('shop_info', { what: 'menu' }, null, 0.86);
  if (has('open') && say(MENUQ) && !P && !has('best', 'worst', 'remove', 'howmuch', 'how')) return go('shop_info', { what: 'menu' }, null, 0.82);

  if (say(PEAK) && !c.person() && !it) { const x = salesTopic(c, go, it, items, one, month, MONTH, pn, pa); if (x) return x; }

  /* ── l'équipe ── */
  const who = c.person(), T0 = P === 'all' ? null : P;
  if (say(M('(?:best|top) ?sellers?|bestsellers?', '')) && !has('who')) return go('sales', { period: month, by: 'item', order: 'best' });
  if (has('team') && has('sale') && say(M('class\\w*|rank\\w*', 'رتب\\S*|ترتيب'))) return go('sales', { period: month, by: 'seller' });
  if (say(DUTY) && !has('hour', 'sale', 'client', 'cost', 'salary', 'expense')) return go('shop_info', { what: 'on_shift' });
  if (say(HEADS) && !P && !say(NOWW) && !has('sale', 'cost', 'salary', 'client')) return go('shop_info', { what: 'staff' });
  const pay = say(PAYWORD) || say(EARNS), clock = has('hour') || say(HOURS), lost = !who && (pay || clock) && !has('opening', 'open', 'best', 'worst', 'item', 'minimum', 'cnss', 'tax') && (!has('sale') || say(EARNS)) ? someone(c) : null;
  if (lost && pay && money == null) return go('salary', { free: 1, person: lost }, null, 0.86);
  if (lost && clock && !pay) return go('team', { free: 1, period: P || 'this_week', person: lost }, null, 0.86);
  const sold = !who && !it && has('sale', 'did') && !say(ME) ? someone(c, SOLDBY) : null; if (sold) return go('sales', { free: 1, period: month, seller: sold }, null, 0.86);
  if (has('team', 'work', 'hour') || who) {
    const best = has('best', 'worst'), sell = has('sale', 'did') && !has('work');
    if (who && !(it && it.score > who.score) && !(c.client() && has('client', 'points', 'visit', 'debt'))) {
      if ((pay || has('cost')) && !clock) return go('salary', { person: who.names[0] });
      if (clock || has('work')) return go('team', { period: P || 'this_week', person: who.names[0] });
      if (sell || has('ticket', 'avg')) { const k = !it && c.cat(); return go('sales', { period: month, seller: who.names[0], item: it ? (items.length > 1 && !it.full ? common(it) : one) : undefined, category: k ? k.names[0] : undefined }); }
      if (pn === 'team' || pn === 'salary') return go(pn, pn === 'team' ? { period: P || pa.period, person: who.names[0] } : { person: who.names[0] });
      return go('team', { period: P || MONTH, person: who.names[0] }, null, 0.72);
    }
    if (has('team') && (sell && (best || has('who', 'which')) || has('sale') && has('compare'))) return go('sales', { period: month, by: 'seller' });
    if (has('team') && best && !has('hour', 'salary', 'cost', 'client')) return go('sales', { period: month, by: 'seller' });
    if (has('team') && has('howmuch') && !has('cost', 'salary', 'hour', 'sale') && !(has('work') && (T0 || say(NOWW))) || say(M('combien de personnes (?:travaillent|bossent)|how many people work', 'شحال من واحد خدام|كم شخص\\S* يعمل'))) return go('shop_info', { what: 'staff' });
    if (has('team') && (has('cost', 'salary', 'expense') || say(M('payroll|masse salariale', '')))) return go('team', { period: P || 'last_month' }, 'payroll');
    if (has('work', 'team') && (P === 'today' || P === 'tomorrow' || say(NOWW)) && !has('hour') && (has('who', 'which', 'howmuch', 'open') || has('work')) && !has('client', 'cost', 'salary')) return go('shop_info', { what: 'on_shift' });
    if (has('work', 'team') && has('hour')) return go('team', { period: P || 'this_week' });
    if (has('who') && has('work') && (best || has('howmuch'))) return go('team', { period: P || 'this_week' });
  }
  if (all('salary') && has('cost', 'howmuch') && !has('client', 'item', 'profit', 'sale')) return go('team', { period: P || 'last_month' }, 'payroll', 0.8);

  /* ── les clients ── */
  const cu = clientTopic(c, go, pn, pa, month); if (cu) return cu;

  /* ── gagner plus : ce que ses propres chiffres proposent ── */
  if (has('advice') && !has('discount', 'expense') && !P && !dh.length && !pc.length && !(has('howmuch') && !how)) return go('today_list', {}, 'advice', 0.82);

  /* ── le stock et les achats ── */
  const st = stockTopic(c, go, pn, pa, it, month, iff); if (st) return st;

  /* ── demain, un objectif, les saisons ── */
  if (money >= 10000 && !has('goal', 'sale', 'expense', 'loan', 'buy', 'hire', 'salary') && (say(MONTHLY) || flags.perMonth) && say(M('get to|go (?:up )?to|arriver a|passer a|monter a|grimper a|nwe?sse?l\\w*', ''))) return go('goal', { month: monthOf(P, W.today), amount: money }, null, 0.88);
  if (has('goal') && !has('item')) { const aim = money != null && money >= (each ? 100 : 1000) && !has('profit') ? money : undefined; return go('goal', { month: monthOf(P, W.today) || (!P && !aim && say(SOFAR) ? W.today.slice(0, 7) : undefined), amount: aim, per: aim && each }, has('profit') ? 'profit' : null, has('profit') ? 0.5 : 0.9); }
  if (P && ahead(P, W.today) && !has('season') && (moneyWord || has('future', 'ticket', 'which', 'howmuch') || rest.replace(/[\s,?.]/g, '').length < 30) && !(it && has('price'))) return go('forecast', { period: through(c) }, has('profit') ? 'profit' : null, has('profit') ? 0.78 : 0.9);
  if (has('future') && (has('sale', 'did', 'profit') || say(M('previsions?|forecasts?|predictions?|nwsel|a ce rythme|a ce train|at this (?:rate|pace)|finir\\w*|terminer\\w*', 'توقعات|نوصل|بهذا المعدل'))) && !it) return go('forecast', { period: P && !/^last_|^yesterday/.test(P) && P !== 'this_month' ? P : 'rest_of_month' }, null, 0.75);
  if (has('season') && (say(IMPACT) || has('sale', 'did', 'future', 'which', 'howmuch', 'how')) && !periods.some((x) => x.ramadan)) return go('sales', { period: 'last_12_months', by: 'month' }, 'season', say(M('ete|summer|hiver|winter|ssif|sif|saison\\w*|season\\w*', 'الصيف|الشتا|الموسم')) ? 0.78 : 0.45);
  if (periods.some((x) => x.ramadan) && !it) { const r = periods.find((x) => x.ramadan).key; if (has('expense') && !has('sale')) return go('expenses', { period: r }); return go('sales', { period: r, compare: 'before_' + r }, 'ramadan', has('sale', 'did', 'cost', 'howmuch') ? 0.9 : tokens(s0).length < 9 && !say(MAYI) && !has('advice', 'set', 'open', 'opening') ? 0.86 : 0.6); }

  /* ── un prix, un coût, une marge ── */
  if (say(PRICEY) && !it && !has('supplier')) return has('others') || say(M('que les autres|than (?:others?|them)|compared to', 'من الاخرين|على لخرين')) ? reply('others') : go('menu_review', { what: 'reprice' }, null, 0.86);
  const pr = priceTopic(c, go, pn, pa, it, MONTH); if (pr) return pr;

  /* ── bénéfice et dépenses ── */
  const sup = c.supplier();
  if (sup && (has('paid', 'expense', 'purchase', 'howmuch', 'bill', 'sale') || sup.full)) return go('expenses', { supplier: sup.names[0], period: P || 'this_year' }, null, has('paid', 'expense', 'purchase', 'howmuch') ? 0.9 : 0.6);
  const paid2 = !sup && !it && has('paid', 'expense', 'purchase', 'bill') && !has('client', 'sale', 'salary') && !dh.length ? someone(c, PAIDTO) : null; if (paid2) return go('expenses', { free: 1, supplier: paid2, period: P || 'this_year' }, null, 0.86);
  if (has('margin') && !it) return has('why', 'compare', 'down') || /^\d{4}-\d{2}\.\.|^last_\d+_months/.test(P || '') ? go('margin_trend', { months: 6 }) : go('profit', { period: P || 'last_month' }, 'margin');
  if (has('why') && has('expense') && !has('sale')) return go('expenses', { period: month, compare: 'previous' });
  if (has('profit') && !it && !(has('sale') && !say(M('benef\\w*|profits?|rbe7\\w*|rab7\\w*|rb7\\w*|net|safi|vraiment|really|resultat|marge nette|khasser|losing', 'ربح\\S*|الربح|ارباح\\S*|صافي|الصافي|رابح|خاسر|نربح|كنربح')))) return go('profit', { period: P || 'last_month' }, has('why') ? 'why' : null);
  if (has('expense') && !has('supplier', 'client', 'salary') && !it && (flags.perMonth || flags.perDay || has('avg'))) return go('expenses', { period: P || 'last_6_months' }, flags.perDay ? 'per_day' : 'per_month', 0.88);
  if (has('expense', 'purchase') && !has('supplier') && !it) return go('expenses', { period: month, compare: has('compare') || c.ps[1] ? 'previous' : undefined }, has('best') || say(M('plus gros\\w*|biggest|largest|plus grosse', 'اكبر')) ? 'biggest' : null);
  if (has('charge') && has('howmuch', 'cost')) return go('expenses', { period: month }, null, 0.7);

  /* ── la carte, l'opérateur du jour, conseil ── */
  if (say(STOPSELL) && !it && !has('team', 'client', 'supplier')) return go('menu_review', { what: 'remove' });
  if ((has('item') || say(TOMENU)) && has('remove') && !it) return go('menu_review', { what: 'remove' });
  if (!P && has('howmuch') && say(BYCARD) && !it && !has('price', 'expense', 'bill')) return go('sales', { period: month, by: 'method' }, 'card', 0.86);
  if ((has('item') || say(TOMENU)) && !has('sale', 'best', 'worst', 'units') && has('howmuch') && !P && !/(?<![a-z])(?:thing|chose|7aja)(?![a-z])/.test(s0)) return go('shop_info', { what: 'menu' });
  if (say(PUSHIT) && has('item', 'which')) return go('menu_review', { free: 1, what: 'push' });

  /* ── quoi faire aujourd'hui ── */
  if (has('todo') && !it && !has('sale', 'item', 'client', 'stock', 'team')) return go('today_list', {}, null, 0.9);

  /* ── les ventes ── */
  const sa = salesTopic(c, go, it, items, one, month, MONTH, pn, pa); if (sa) return sa;

  /* ── le commerce lui-même ── */
  if (has('opening')) return go('shop_info', { what: 'hours', day: P && !/month|year/.test(P) ? P : undefined }, null, say(PLACE) || has('when', 'hour', 'is', 'day', 'which') || say(M('on|we|nous|7na', 'حنا')) ? 0.85 : 0.6);
  if (say(PLANW) && has('kiwi', 'which', 'howmuch', 'how', 'is')) return go('shop_info', { what: 'plan' }, null, 0.75);
  if (has('todo', 'brief')) return go('today_list', {}, null, 0.88);
  if (has('which') && /^(?:[\s,?]*)$/.test(strip(rest))) return go('today_list', {}, null, 0.5);
  const pg = page(c); if (pg) return go('how_to', { topic: pg }, null, 0.8);
  return null;
}
/* De combien, ou à combien ? « baisse le café DE 1 dh », « نقص القهوة بـ 1 درهم » : un écart. « mets-le À 14 », « دير القهوة بـ 14 » : un prix. */
const TO_N = M('(?:a|to|l|at) \\d+(?:\\.\\d+)?', '(?:ل|الي|حتي) ?\\d+(?:\\.\\d+)?'), BY_N = M('(?:de|d|by|b) \\d+(?:\\.\\d+)?|\\d+(?:\\.\\d+)? dh (?:f|sur|on|mn|men|from)', 'ب ?\\d+(?:\\.\\d+)?|\\d+(?:\\.\\d+)? dh (?:ف\\S*|علي|في|من)');
const PLUS_N = M('\\d+(?:\\.\\d+)? dh (?:de plus|en plus|more|extra|plus cher)', '\\d+(?:\\.\\d+)? dh (?:زياده|اضافيه|اكثر)'), LESS_N = M('\\d+(?:\\.\\d+)? dh (?:de moins|en moins|less|off|moins cher)', '\\d+(?:\\.\\d+)? dh (?:ناقصه|اقل)');
function stepOf(c) {
  const { has, say, dh, any, pc } = c, n = dh[0] ?? any.find((v) => v > 0); if (pc.length) return { percent: has('lower') || pc[0].neg ? -pc[0].v : pc[0].v }; if (n == null) return null;
  if (say(PLUS_N)) return { add: n }; if (say(LESS_N)) return { add: -n }; if (say(TO_N)) return { new_price: n };
  return has('up') ? { add: n } : has('lower') && say(BY_N) ? { add: -n } : { new_price: n };
}
/* « les smoothies », « des pizzas » : un nom de plat que la carte n'a pas. Il ne devient jamais « tous les prix ». */
function unlisted(c) {
  const every = (ALLOF.exec(c.rest) || [''])[0], lost = new Set(strangers(c)), odd = tokens(c.rest).filter((w) => (lost.has(w) || sense(w) && unknownWord(w)) && !every.includes(w));
  return { every, odd, named: odd.filter((w) => sense(w) || /[\u0621-\u064a]/.test(w) || LINK.test(c.rest.slice(0, c.rest.indexOf(w)).split(' ').slice(-2, -1)[0] || '')) };
}
/* « le café à 14 et le thé à 12 », « le café et le thé de 10 % », « les boissons et les desserts » : chaque morceau nomme
 * un article ou un rayon, sinon on ne coupe pas (« petit-déjeuner beldi et jus » peut être un seul plat). */
function several(c) {
  const L = String(c.s0).split(/ (?:et|and|w|o|puis|ainsi que|plus) (?=\S)| , | و(?=\S)/).filter((x) => x.trim()); if (L.length < 2 || L.length > 12) return null;
  const out = L.map((seg) => {
    const d = open(pad(seg.trim()), c.W, null, seg), it = d.item() || (SENSECAFE.test(seg) ? d.coffee() : null), sh = d.shelf(), n = d.pc.length ? [] : [...d.dh, ...d.any]; if (n.length > 1) return null;
    return sh && sh.full && !(it && it.full) ? { shelf: sh.names[0], price: n[0] ?? null } : it ? { name: it.full || it.names.length === 1 ? it.names[0] : common(it), price: n[0] ?? null } : null;
  });
  if (!out.every(Boolean)) return null; if (out.every((/** @type {any} */ x) => x.shelf)) return { category: out.map((/** @type {any} */ x) => x.shelf).join(', ') }; if (out.some((/** @type {any} */ x) => x.shelf)) return null;
  return out.every((/** @type {any} */ x) => x.price != null) ? { items: out } : out.filter((/** @type {any} */ x) => x.price != null).length < 2 ? { items: out.map((/** @type {any} */ x) => x.name), one: true } : null;
}
/* ── changer un prix, retirer, remettre : un article, un rayon, toute la carte ── */
const NOTPRICE = ['stock', 'points', 'ht', 'ttc', 'margin', 'left', 'expense', 'bill', 'paid', 'purchase', 'charge', 'salary', 'hour', 'team', 'client', 'vat', 'tax', 'cnss', 'goal', 'loan', 'ticket', 'remind'];
function changing(c, go, it, doit, moving) {
  const { has, say, dh, any, pc, prev } = c; if (!doit) return null;
  const shelf = c.shelf(), last = prev && prev.calls && prev.calls[prev.calls.length - 1], before = last && last.name === 'item' && last.args && !/^all$/.test(last.args.item || '') ? last.args.item : null, whole = shelf && shelf.full && !(it && it.full) ? shelf.names[0] : null, items = it ? it.names : null;
  if (moving) {
    const promo = has('promo') && pc.length && !say(M('prix|price', 'ثمن|الثمن')), to = promo ? { percent: pc[0].v } : stepOf(c); if (!to) return null;
    const put = (x, conf) => go('change', { free: 1, kind: promo ? 'promo' : 'price', ...x, ...to }, null, conf), one = to.new_price != null && !say(PLUR);
    const many = several(c); if (many && many.category) return put({ category: many.category }); if (many && many.one) return put({ items: many.items }); if (many && to.new_price != null) return go('change', { free: 1, kind: 'price', items: many.items });
    /* Un prix fixe pour « le café » vise un article ; pour « les cafés » ou « le rayon », tout le groupe. */
    if (whole && !(one && it)) return one ? put({ items: [asTyped(c, shelf.said)] }) : put({ category: whole });
    if (it) return put({ items: one && it.names.length > 1 && !it.full ? [common(it)] : it.full && to.new_price != null ? items.slice(0, 1) : items.slice(0, 12) });
    const { every, odd, named } = unlisted(c);
    if (odd.length && !(every && !named.length)) return odd.length > 3 ? null : put({ items: [asTyped(c, odd)] }, 0.86);
    if (every || say(PRICES) || has('item')) return put({ items: ['all'] }); if (before) return put({ items: [before] }); return has('up', 'lower', 'promo') ? put({}, 0.8) : null;
  }
  if (has('which', 'who', 'discount', 'sale', 'best', 'worst') || !has('remove', 'restore') || say(DROPPED) || has('order', 'refund', 'ticket', 'client', 'team', 'expense', 'bill') && !it || has('client', 'team') && !it.full) return null;
  const kind = has('restore') && !has('order', 'refund') ? 'show' : has('remove') ? 'hide' : null; if (!kind) return null;
  const /** @type {any} */ many = several(c); if (many) return go('change', { free: 1, kind, ...(many.category ? { category: many.category } : { items: many.items.map((x) => x.name || x) }) }, null, 0.92);
  if (whole) return go('change', { free: 1, kind, category: whole }, null, 0.92); if (it) return go('change', { kind, items: it.full ? items.slice(0, 3) : items.slice(0, 6) }, null, 0.92);
  const { odd } = unlisted(c); return odd.length && odd.length < 3 && say(TOMENU) && (!has('item') || odd.some((w) => sense(w))) ? go('change', { free: 1, kind, items: [asTyped(c, odd)] }, null, 0.84) : null;
}
/* « heures d'Omar », « Karim's salary », « سوايع عمر » : un nom attaché au mot, que l'équipe ne connaît pas. Il peut
 * être aussi celui d'un client, ou sonner comme un plat (« كريم », crème) : on parle ici de travail et de paie. */
const HOURS = M('sw?a?ye3|sway3|swaye3|sa3at?|heures?|hours?', 'سوايع|ساعه|ساعات|السوايع'), EARNS = M('kaychd|kaychedd?|katchedd?|katchd|touche|gagne|earns?|gets? paid|(?:does|did) \\S+ (?:make|earn|get)', 'كيشد|كتشد|يتقاضي|تتقاضي');
const PAYWORD = M('salaires?|salary|wages?|paie|paye|ojra|khlas|lkhlas|khelsa|lkhelsa|pay', 'راتب|الراتب|اجر|الاجر|اجره|الاجره|خلصه|الخلصه|صالير|الصالير');
const INTILL = M('cash (?:left|remaining|on hand|in hand)|(?:solde|reste) (?:de |dans |en |d )?(?:la |ma )?caisse|(?:till|drawer|cash) balance|balance (?:of|in) (?:the |my )?(?:till|drawer)', 'رصيد (?:ال)?(?:صندوق|كيسه|كاسه)');
const NOTNAME = M('check|policy|setup|set up|contract|contrat|leave|balance|tracker|template|base|gerante?s?|patronn?e?s?|manager|directeur|chauffeur|plongeur|livreur|menage|apprentie?|stagiaires?|moyenn?e?|average|mensuel\\w*|monthly|horaire|annuel|total|exact|legal\\w*|creuses?|pleines?|sup|supp|supplementaires?|nuit|table|fermeture|normale?s?|calmes?|mortes?|extra|overtime|peak|busy|busiest|quiet|slow|dead|rush|open\\w*|clos\\w*|chaque|each|every|tous?|toutes?|all|mon|mes|my|moi|myself|own|cher|high|low|eleve|bas|juste|fair', 'الذروه|الاضافيه|اضافيه|زايده|العمل|الفتح|الاغلاق|المدير|الشيفور|كاع|جميع|كل|ديالي|ديالنا');
const LINKED = /^(?:de|d|du|dyal|dial|fait|faites|bosse|par|by|of|did|has|does|for|pour|a|ديال|دار|دارت|عند)$/, WORKED = /^(?:worked?|work|did|dar|darha|khdem|bosse|travaille\w*|touche|gagne|gets?|earns?|makes?|earn|خدم|خدمت|دار)$/;
function someone(c, at = working) {
  const t = c.rest.split(/[\s,?]+/).filter(Boolean), sheet = c.item(), cl = c.client(), free = new Set([...strangers(c), ...(cl ? cl.said : []), ...(sheet && !sheet.full ? sheet.said : [])]), ok = (w) => free.has(w) && unknownWord(w) && !sense(w) && !NOTNAME.test(w) && !HOURS.test(w) && !EARNS.test(w) && !WORKED.test(w), i = t.findIndex(ok); if (i < 0) return null;
  const w = [t[i]]; for (let k = i + 1; t[k] && ok(t[k]) && w.length < 3; k++) w.push(t[k]); if (t.filter(ok).length > w.length) return null;
  return at(t, i, i + w.length) ? asTyped(c, w).replace(GLUED, '') : null;
}
const working = (t, i, j) => { const before = t[i - 1] || '', after = t[j] || ''; return LINKED.test(before) || HOURS.test(before) || EARNS.test(before) || PAYWORD.test(before) || WORDS.work.test(before) || /^[a-z]/.test(t[i]) && after === 's' || WORKED.test(after) || WORDS.work.test(after); };
/* « لبريكوما » : le « ل » est une préposition ; « ليلى », « لبنى » gardent le leur. */
const GLUED = /^ل(?=ل|(?!يل|مي|بن[يى]|طي|حسن|وب|ين|ؤ|ار|كب|عر)[\u0621-\u064a]{4,})/;
/* La place d'un nom dans la phrase : les mots juste avant, les mots juste après. Un nom que Kiwi ne connaît pas s'y lit quand même :
 * « combien j'ai dépensé chez Bricoma ? » ne reçoit jamais le total de toutes les dépenses. */
const around = (B, A) => (t, i, j) => !!B && B.test(' ' + t.slice(Math.max(0, i - 5), i).join(' ')) || !!A && A.test(t.slice(j, j + 3).join(' ') + ' ');
const ME = M('j|je|on|nous|i|we|my|bi3t|b3t|be3t|b3na|bi3na|ba3na|kanbi3|sre?ft|kansref|kansre?f', 'بعت|بعنا|نبيع|كنبيع|كنبيعو|صرفت|صرفنا|كنصرف|انا|حنا|نحن');
const TOONE = M('rappels? de paiement|payment reminders?|(?:rappels?|relances?|reminders?|message) (?:a|pour|to|for|l)|(?:rappelle|relance|relancer|remind) (?:a )?(?!moi|nous|me|us|que|de)\\S+', 'تذكير (?:ل|الي)\\S*|(?:ذكر|فكر) (?!ني)\\S+');
const SOLDBY = around(/ (?:vendu|encaisse|sold|did|does|bi3at|ba3|ba3at|be3|باع|باعت|كيبيع|كتبيع)$/, /^(?:a |as |has |did |does )?(?:vendu|vend|encaisse|sold|sells?|ba3|bi3at|ba3at|kaybi3|katbi3|باع|باعت|كيبيع|كتبيع) /);
const DEBTOR = around(/ (?:(?:me|nous|m|te) (?:doit|devait)|owes?|does|did|dettes? (?:de|d)|credits? (?:de|d)|ardoise (?:de|d)|compte (?:de|d)|debts? (?:of|for|from)|k[a]?t?n?sal(?: l| lil| f)?|kridi (?:d|dyal|3nd)|(?:rappell?e[rz]?|relance[rz]?|rappels?|relances?|remind|reminder|fe?kke?r)(?: (?:sa|la|une) dette)?(?: (?:a|to|l|pour|for))?|كنسال|كتسال|كنسالو|كريدي ديال|كريدي|دين|ديون|دين علي|ذكر|فكر|علي)$/, /^(?:me |nous |m |still |li )*(?:doit|devait|owes?|owe|ytsalni|kaytsalni) /);
const CHEZ = '(?:chez|from|at|mn|men|m3a|3nd|3end|من|عند|من عند)', ART = '(?: (?:le|la|l|les|du|des|mon|ma|notre|the|our))?';
const ORDERTO = around(new RegExp(` (?:commandes?|commander?|commandi\\w*|orders?|tle?biy?a|tlebiya|طلبيه|الطلبيه|طلب|نطلب|كوموند\\S*|لاكوموند)(?: \\S+){0,2} (?:${CHEZ}|pour|a|au|to|for|with|l|lil|ل|الي)${ART}$`));
/* « j'ai réglé Bricoma », « khellest Bricoma » : la maison juste après le verbe. */
const PAIDX = around(new RegExp(` (?:regle|paye|payee|verse|paid|settled|khe?ll?e?s[tn]a?|خلصت|خلصنا|سددت|اديت)(?: (?:a|au|aux|to|l|lil))?${ART}$`));
const PAIDTO = around(new RegExp(` ${CHEZ}${ART}$| (?:paye|payee?s?|verse|donne|regle|paid|gave|khe?ll?e?s[tn]a?|3ti[tn]a?|خلصت|عطيت|دفعت)(?: [\\d.]+(?: dh)?)? (?:a|au|aux|to|l|lil|ل)${ART}$| (?:depenses?|depense|spent|spend|coute|cost|sre?ft|serreft|صرفت|صرفنا|paye|paid|achete)(?: \\S+)? (?:en|pour|on|for|f|fi|3la|ف|في|علي|d|de)${ART}$| (?:factures?|bills?|achats?|depenses?) (?:de|d|du|from|of|pour|en)${ART}$`));
const THEYSPEND = M('(?:clients?|customers?|people|gens|ils|elles|they|he|she|il|elle) (?:\\S+ )?(?:depens\\w*|spends?|spent|paye\\w*|pays?)|(?:depens\\w*|spend\\w*) (?:un|chaque|par|le|les|mes|each|per|every|a) (?:clients?|customers?)', '(?:زبون|زبناء|الزبناء|الكليان|كليان)\\S* (?:كيصرف\\S*|يصرف\\S*|كيخلص\\S*)|(?:كيصرف\\S*|يصرف\\S*) (?:ال)?(?:زبون|زبناء|كليان)');
const TOPAY = M('(?:je|on|nous|i|we) (?:dois|doit|devons|devrais|vais|va|allons|must|should|will|have to|need to|owe) \\w+|(?:dois|doit|devons) (?:je|on|nous) \\w+|khass?ni \\w+|ghadi \\w+', 'خاصني \\S+|غادي \\S+|يجب \\S+|علي ان \\S+');
const SPENDER = around(/ (?:depense|spends?|kayse?rr?ef|katse?rr?ef|كيصرف|كتصرف)$/, /^(?:a )?(?:depense|spends?|kayse?rr?ef|كيصرف) /), TOWHOM = around(/ (?:pour|a|au|to|for|l|li|lil|ل|الي|avec)$/), OFWHOM = around(/ (?:de|d|du|pour|of|for|dyal|dial|l|3nd|ديال|ل|عند)$/, /^s /);
/* Des mots de la phrase, tels que la personne les a écrits. */
const asTyped = (c, ws) => { const raw = String(c.raw).split(/[\s,;:!?().«»"“”؟،؛]+/).filter(Boolean), out = ws.map((w) => { const r = raw.find((x) => tokens(norm(x)).some((t) => t === w)); return r ? r.replace(/^[dlDL][’']/, '').replace(/[’']s$/, '') : w; }); return [...new Set(out)].join(' '); };
const strip = (s) => s.split(/[\s,?]+/).filter((w) => w && !FILLER.has(w) && !Object.values(WORDS).some((r) => r.test(w))).join(' ');

/* ── les impôts : quel calcul, quelle règle ── */
const STATUS = M('statuts?|regimes?|moins cher|cheapest|le moins|best status|which status', 'النظام|الوضع|اقل ضريبه');
const MYSTATUS = M('(?:quel est|c est quoi|c quoi|rappelle moi|dis moi|what is|what s|which is|chno(?: howa)?|achno(?: howa)?|chnou(?: howa)?) (?:mon|my|le|l) (?:statut|regime|tax status|legal status)(?: (?:fiscal|juridique|actuel|dyali|today))?|(?:mon|my) (?:statut|regime|tax status)(?: (?:fiscal|actuel))?|(?:statut|regime) (?:dyali|dialna|dyalna)|(?:changer|modifier|corriger|change|edit) (?:mon|my) (?:statut|regime|tax status)|(?:changer|modifier|corriger|change|edit) (?:mes reponses|my answers)', 'وضعي الضريبي|نظامي الضريبي|(?:ما هو|شنو هو|شنو) (?:النظام|الوضع) (?:ديالي|الضريبي ديالي|الضريبي)|النظام ديالي|الستاتو ديالي');
const WHICHST = M('(?:quel|quels|which|what|ina|achmen|ach men|anahou) (?:est le )?(?:meilleur |best |cheapest |tax |legal )*(?:statut|regime|status|structure)s?|(?:meilleur|best|cheapest|a7san|7sen) (?:statut|regime|tax status|status)|comparer? (?:les |mes |des |the )?(?:statuts?|regimes?|statuses)', '(?:اي|انا|اشمن|شمن) (?:نظام|ستاتو)|احسن نظام|افضل نظام|ارخص نظام');
const STATUS2 = M('coute|coutent|moins cher|cheapest|le moins|costs?|best|meilleur|mieux|ideal|ferait|serait|better', 'اقل|احسن|افضل|ارخص');
const ONPROFIT = M('(?:impots?|impot|taxe?s?) (?:sur|3la|on) (?:le |les |mes |mon |ma |my |the |l |le? )?(?:revenus?|benefices?|profits?|societes?|rbe7|rb7|income)|income tax|corporate tax|company tax|profit tax|ir annuel|declaration (?:annuelle|de revenus?|des revenus)|acomptes?(?: provisionnels?)?', '(?:الضريبه|ضريبه) (?:علي )?(?:الدخل|الارباح|الربح|الشركات)|الضريبه السنويه|التصريح السنوي');
const DIDPAY = M('(?:ai|avons|as|avez|a|ont) (?:deja )?(?:paye|verse|regle|declare)\\w*|(?:did|have) (?:i|we) (?:already )?(?:paid|pay)|i paid|we paid|deja|already|khellest|khellesna|khlst', 'دفعت|دفعنا|خلصت|خلصنا|اديت|ادينا');
function payMonth({ P, W, say, has, s0 }) {
  if (!P) return null; if (/^(?:this|next|last)_month$/.test(P)) return P !== 'last_month' || say(DIDPAY) ? P : null;
  const m = /^(\d{4})-(\d{2})$/.exec(P); if (!m) return null; if (say(DIDPAY)) return P; const gap = (+W.today.slice(0, 4) - +m[1]) * 12 + +W.today.slice(5, 7) - +m[2]; if (gap <= 0) return P;
  return gap >= 6 && gap < 12 && !/\b20\d\d\b/.test(s0) && has('paid', 'howmuch', 'when') ? `${+m[1] + 1}-${m[2]}` : null;
}
/* « mes échéances », « date limite » : sans autre mot, ce sont celles des impôts et de la CNSS. */
const CREDIT = M('credits?|prets?|traites?|leasing|cheques?|abonnements?|contrats?|bail|subscription|lease|kridi', 'كريدي|شيك\\S*|الشيك\\S*|الكراء|عقد');
const EXPIRY = M('dates? limites? (?:de |d )?(?:conso\\w*|peremption|vente|commande|utilisation|livraison)|peremption|perime\\w*|perimer|dlc|(?:9erb|9reb|9rib) (?:l[iy]ha |l[iy]h )?(?:t|y)sali (?:l)?(?:tarikh|date)|expir\\w*|best before', 'انتهاء الصلاحيه|(?:ال)?صلاحي\\S*|بيريمي|(?:قرب|غادي|باقي)? ?(?:ي|ت)سالي\\S* (?:ال)?تاريخ\\S*|سالا\\S* (?:ال)?تاريخ\\S*');
const KEEPIT = M('^ ?(?:(?:stp|svp|please|ok|et|and|s il te plait|s il vous plait|3?afak) )?(?:retiens|souviens toi|note que|remember|keep in mind|n oublie[sz]? pas|don ?t forget|rappell?e[sz]? (?:le )?(?:moi|nous)|remind (?:me|us)|mat?nsach\\w*|t?fekk?erni|(?:9ey+ed|9iy+ed|9yed|se?jj?el|kteb) (?:belli|bli)|3qel|3a9el)', '^ ?(?:تذكر|احفظ|لا تنس|ما ?تنساش|ذكرني|فكرني|عقل|(?:قيد|سجل|اكتب|كتب) (?:بلي|ان|اني|انني|اننا|بان\\S*))');
const DUEDAY = M('echeances?|echeancier|deadlines?|due dates?|dates? limites?|(?:quoi|what|chno|chnou|achno)(?: s| is| est ce qui| qui)? (?:tombe|due)', 'اخر اجل|اجال|الاجال|استحقاق\\S*|الاستحقاق\\S*|مواعيد (?:الاداء|الدفع|الضريبه|الضرائب|التصريح)');
/* « j'ai retrouvé une vieille facture d'octobre », « j'ai oublié une facture dans ma TVA », « jusqu'à quand je peux la déduire ? » */
const OLDBILL = M('vieilles?|anciennes?|retrouve\\w*|oublie\\w*|tardives?|old|older|forg[eo]t\\w*|missed|found|9dim\\w*|nsi(?:t|na)\\w*|nsa(?:h|w)\\w*|l9i(?:t|na)\\w*', '(?:ال)?قديم\\S*|(?:ال)?منسي\\S*|نسي\\S*|وجدت\\S*|لقي(?:ت|نا)\\S*|عثرت');
const HOWLONG = M('combien de temps|jusqu a quand|delais?|trop tard|too late|how long|until when|time limit|ch7al (?:dyal |d )?(?:l)?we9t|(?:7ta|tal|7tal) ?(?:l )?(?:imta|fo9ach|fou9ach)', '(?:كم|شحال) (?:من |ديال |د )?(?:ال)?وقت|(?:الى|حتى) متى|(?:حتى|تال|حتال|حتى ل) ?(?:امتى|ايمتى|فوقاش)|اجل|فات (?:ال)?(?:اوان|وقت)|فاتني|تعطلت');
const STILLOK = M('encore|toujours|still|mazal\\w*', 'مازال\\S*|ما ?زل(?:ت|نا)|لا ?زال\\S*|لا ?يزال'), SENT = M('dep(?:ot|ose\\w*)|filed|filing', 'ايداع|اودعت\\S*');
/* Lue avant les règles de tous les jours : la phrase nomme une facture, un mois et un impôt, et chacune en prendrait un morceau ; avant « c'est quand ? » aussi, car « إلى متى » contient « متى ». */
function oldBill(c, go, inTax) {
  const { has, say, W, P, dh } = c, per = P && !ahead(P, W.today) && !(c.p0 && c.p0.end) ? P : undefined, gone = /^last_year$|^\d{4}$/.test(P || '');
  if (dh.length || c.supplier() && (has('deduct') || has('why') && inTax) || !(has('bill') && (say(OLDBILL) && (has('vat', 'deduct', 'declare', 'tax') || say(SENT)) || has('vat', 'deduct', 'declare', 'tax') && (say(HOWLONG) || gone && say(STILLOK))) || has('deduct') && has('vat', 'tax') && say(HOWLONG))) return null;
  if (W.takesVat === false) return go('tax_rule', { topics: ['who_pays_vat'] }, 'no_vat', 0.9);
  /* Un mois d'avant la première vente, ou d'avant 2026 : Kiwi n'a pas cette déclaration, la règle seule répond. */
  const /** @type {any} */ q = /^(\d{4})-(?:q(\d)|(\d{2}))$/.exec(per || ''), end = q ? `${q[1]}-${q[3] || String(q[2] * 3).padStart(2, '0')}-31` : /^last_(?:month|quarter)$/.test(per || '') ? W.today.slice(0, 7) : '';
  return end >= '2026' && W.first && end >= W.first ? go('taxes', { free: 1, what: 'vat', period: per }, 'late_bill', 0.92) : go('tax_rule', { free: 1, topics: ['late_bill'] }, null, 0.92);
}
function taxTopic(c, go, reply, last, pn, pa) {
  const { has, say, W, P, dh, any, pc, rest, iff, money } = c, per = P && !ahead(P, W.today) && !(c.p0 && c.p0.end) ? P : undefined, own = W.regime === 'ae' ? 'auto_entrepreneur' : W.regime === 'cpu' ? 'flat' : 'vat', taxish = has('vat', 'tax', 'declare', 'cnss', 'ae', 'cap', 'flat', 'minimum', 'law27', 'late', 'company');
  const inTax = pn === 'taxes' || pn === 'tax_rule', rule = (topics, conf = 0.9, focus) => go('tax_rule', { topics }, focus, conf), date = P && ahead(P, W.today) ? dayOf(P, W.today) : null;
  /* « c'est quoi la date limite ? » juste après une déclaration : la sienne. */
  if (!taxish && say(DUEDAY) && !P && pn === 'taxes' && ['vat', 'auto_entrepreneur', 'cnss', 'income', 'flat'].includes(pa.what) && !say(CREDIT)) return { calls: [last], focus: 'when', conf: 0.92 };
  if (!taxish && say(DUEDAY)) return has('loan', 'order', 'stock', 'client', 'debt', 'supplier', 'hour', 'item') || say(CREDIT) ? null : go('taxes', { what: 'dates', period: P ? payMonth(c) || (/_month$|^\d{4}-\d{2}$/.test(P) ? P : undefined) : undefined }, null, 0.9);
  const bill = c.supplier(), theirs = bill && (has('deduct') || has('why') && inTax) && !dh.length;
  /* « c'est quand ? », « où je paye ? », « et si je paye en retard ? » après un calcul d'impôt */
  if (inTax && say(PAYQ)) return { calls: [last], focus: 'where', conf: 0.92 };
  if (inTax && date && (iff || has('late') || say(M('pay\\w*|regle', 'خلص\\S*|ادفع')))) return go('taxes', { ...pa, what: pa.what && pa.what !== 'dates' ? pa.what : own, paid_on: date });
  if (inTax && has('when') && !has('vat', 'ae', 'cnss')) return { calls: [last], focus: 'when', conf: 0.9 };
  if (pn === 'taxes' && pa.what === 'bill' && has('cash', 'method') && !has('declare')) return go('taxes', { ...pa, method: has('cash') ? 'cash' : 'card' });
  if (theirs) return { calls: [pn === 'taxes' && pa.what === 'vat' ? { name: 'taxes', args: { ...pa, paid_on: undefined } } : { name: 'taxes', args: { what: 'vat', ...(per ? { period: per } : {}) } }], focus: 'bill', about: bill.names[0], conf: 0.9 };
  if (pn === 'taxes' && pa.what === 'ceiling' && has('cap') && iff) return rule([W.regime === 'cpu' ? 'cpu_rules' : 'ae_over_ceiling']);
  if (has('ht') && (dh.length || money != null)) return go('taxes', { what: 'bill', with_vat: dh[0] ?? money, rate: pc[0] ? pc[0].v : has('bill', 'supplier', 'purchase') ? undefined : W.vat || undefined }, has('bill') ? null : 'without_vat');
  if (has('vat', 'bill') && (dh.length || (any.length && any[0] >= 100)) && !has('add') && (has('bill', 'deduct', 'ttc', 'howmuch') || has('vat'))) return go('taxes', { what: 'bill', [has('ht') ? 'without_vat' : 'with_vat']: dh[0] ?? any[0], rate: pc[0] ? pc[0].v : undefined, method: has('cash') ? 'cash' : undefined, kind: has('fuel') ? 'fuel' : has('gift') ? 'gift' : undefined });
  /* « c'est quoi mon statut ? » : ce que Kiwi sait, et de quoi le changer. */
  if (say(WHICHST) && (say(STATUS2) || has('tax', 'howmuch', 'compare'))) return go('taxes', { what: 'year' }, null, 0.86);
  if (say(MYSTATUS) && !has('howmuch', 'compare') && !say(STATUS2)) return go('taxes', { what: 'profile' }, null, 0.86);
  if (!taxish && !(has('salary') && say(M('minimum|smig|smag', 'السميك|الحد الادني')))) return null;
  if (has('law27')) return go('taxes', { what: 'law_2027' });
  if (has('minimum')) return go('taxes', { what: 'minimum' });
  /* « je paie quoi en avril ? », « ce mois-ci » : ce qui tombe ce mois-là. Un mois sans année est le plus proche des deux. */
  const due = payMonth(c); if (due && has('tax') && !has('vat', 'cnss', 'ae', 'cap', 'late', 'deduct', 'rate') && !iff && !say(STATUS)) return go('taxes', { what: 'dates', period: due }, null, 0.88);
  /* L'impôt sur le bénéfice, pour qui tient une comptabilité ; à l'année, c'est lui qu'on demande. */
  const books = ['rns', 'rnr', 'is'].includes(W.regime), yr = /^\d{4}$|^last_year$/.test(P || '') ? P : undefined;
  if (books && !iff && !has('rate', 'cap') && say(ONPROFIT)) return go('taxes', { what: 'income', period: yr }, has('when') ? 'when' : null, 0.92);
  if (has('vat', 'deduct') && has('fuel', 'gift')) return rule(['not_deductible'], 0.9, has('which') ? undefined : 'no');
  if (has('declare', 'tax', 'vat') && has('cash') && has('sale') && !has('bill')) return rule(['declare_cash_sales']);
  if (has('company') && has('tax', 'howmuch', 'which', 'cap', 'compare', 'future') || has('company') && say(M('passer|devenir|switch|become|creer', 'نوليو|نولي|ندير'))) return { calls: [{ name: 'tax_rule', args: { topics: ['company_tax'] } }, { name: 'taxes', args: { what: 'year' } }], conf: 0.88 };
  if (has('ae') && has('hire', 'team')) return rule(['ae_hiring']);
  if (has('ae') && has('rate') && !P) return rule(['ae_rules']);
  if (has('cap') && (has('ae', 'sale', 'howmuch', 'is', 'future', 'which', 'left') || W.regime === 'ae')) return iff && !has('howmuch') ? rule(['ae_over_ceiling']) : go('taxes', { what: 'ceiling' }, has('howmuch', 'left') && say(M('encore|reste|more|left|still|ba9i', 'باقي|مازال')) ? 'room' : null);
  if (has('flat')) return go('taxes', { what: 'flat', turnover: money != null && money > 1000 ? money : undefined });
  if (has('late') && has('vat', 'tax', 'declare', 'cnss', 'paid')) return date && has('vat') ? go('taxes', { what: 'vat', paid_on: date }) : rule(['late']);
  if (has('cnss')) return has('when') && !has('howmuch') ? go('taxes', { what: 'cnss', period: per }, 'when') : has('rate') || say(M('comment|how|calcul\\w*|kifach', 'كيف|كيفاش|احسب')) && !P ? { calls: [{ name: 'tax_rule', args: { topics: ['salary_charges'] } }, { name: 'taxes', args: { what: 'cnss' } }], conf: 0.8 } : go('taxes', { what: 'cnss', period: per === 'this_month' ? undefined : per });
  if ((has('salary') || say(M('smig|smag', 'السميك|سميك'))) && say(M('minimum|smig|smag', 'السميك|سميك|الحد الادني'))) return { ...rule(['minimum_wage']), free: 1 };
  if (has('vat') && has('rate') || has('vat') && has('which') && say(M('taux|rate|s applique|applies|combien de pourcent', 'نسبه|النسبه'))) return { ...rule(['vat_rates'], 0.9, 'rate'), about: W.vat || undefined };
  if (has('vat') && W.takesVat === false && !iff) return rule(['who_pays_vat'], 0.9, 'no_vat');
  if (has('vat') && has('deduct') && !per) return go('taxes', { what: 'vat' }, 'recover', 0.75);
  if (has('vat') && has('when') && !has('howmuch', 'prepare')) return go('taxes', { what: 'vat', period: per }, 'when');
  if (has('vat') && say(M('dois je|est ce que je dois|do i (?:have to|need to|charge|pay)|am i|wach khassni', 'واش خاصني|هل يجب|هل علي')) && !has('howmuch') && !per) return rule(['who_pays_vat'], 0.8);
  if (has('vat')) return go('taxes', { what: 'vat', period: per && !/year|week|today|yesterday/.test(per) ? per : undefined, paid_on: date && iff ? date : undefined }, null, 0.92);
  if (has('ae') && iff && W.regime !== 'ae') return go('taxes', { what: 'year' }, null, 0.8);
  if (has('when') && has('tax', 'declare', 'ae') && !has('howmuch')) return per && own !== 'flat' ? go('taxes', { what: own, period: per }, 'when') : go('taxes', { what: 'dates' }, 'when');
  if (has('ae') || (has('declare', 'tax') && W.regime === 'ae' && (per || has('howmuch', 'paid', 'prepare')))) return go('taxes', { what: 'auto_entrepreneur', period: per && !/year|week|today|yesterday/.test(per) ? per : undefined }, null, 0.9);
  if (has('tax', 'declare') && /year|^\d{4}$/.test(P || '') && !(c.p0 && c.p0.end) && !has('when')) return go('taxes', books && !say(STATUS) ? { what: 'income', period: yr } : { what: 'year' }, null, 0.85);
  if (has('tax') && say(STATUS)) return go('taxes', { what: 'year' });
  if (has('tax', 'declare') && per && /^\d{4}-(?:\d{2}|q\d)$|_(?:month|quarter)$/.test(per) && (own !== 'flat')) return go('taxes', { what: own, period: per }, null, 0.85);
  if (has('tax', 'declare') && (has('when', 'howmuch', 'paid', 'prepare') || c.P || say(M('dois|owe|khassni|prochain\\w*|next', 'خاصني|نخلص|القادمه|علي')))) return go('taxes', { what: 'dates' }, null, 0.85);
  if (has('tax', 'declare')) return go('taxes', { what: 'dates' }, null, 0.55);
  return null;
}

/* ── les clients ── */
const WINBACK = M('(?:faire )?revenir|fidelis\\w*|garder|retenir|perdre|reconquer\\w*|(?:bring|win|get) .{0,14}back|keep|retain|los(?:e|ing)|n?rejje?3\\w*|n7afed\\w*|nkhser', 'نرجع\\S*|نحافظ\\S*|نحتفظ\\S*|يرجعو\\S*|نخسر\\S*|استرجع'), HOWIS = M('comment (?:va|vont)|how (?:is|are|s) (?:my|the|our)', '');
const IMPORTS = M('import\\w*', 'استيراد|ندخل');
const PREPARE = M('fai[rst]\\w*|cre\\w*|mett?\\w*|lanc\\w*|ajout\\w*|prepar\\w*|program\\w*|do|make|create|set|add|run|start|n?dir\\w*|nzid|nsawb|activ\\w*', '(?:ن|كن)?(?:دير|زيد|صاوب|وجد|طلق)\\S*|(?:ا|ن)(?:ضيف|نشي)\\S*|انشاء|اضافه|عمل|اعمل'), FORBID = M('bloqu\\w*|interdi\\w*|limit\\w*|empech\\w*|enlev\\w*|annul\\w*|supprim\\w*|sans|code|block|forbid|prevent|stop|remove|cancel|delete|7eyed|n7eyed|bla', 'منع|امنع|نحيد|حيد|حذف|الغي|الغاء|بلا|بدون|كود');
const CAMEBACK = M('(?:sont|est) (?:deja )?revenue?s?|came back|(?:have|has|who) returned|rej3ou|rje3ou|rj3ou|3awdou jaw', 'رجعو|رجعوا|عادوا|عاودو جاو');
const LOYAL = M('revien\\w*|fideles?|loyal|come back|coming back|return\\w*|kayrej3\\w*|kayrje3\\w*|kay3awdou\\w*', 'كيرجع\\S*|يرجع\\S*|يعود\\S*|اوفياء|وفي\\S*|كيعاود\\S*');
function clientTopic(c, go, pn, pa, month) {
  const { has, say, P, rest } = c, cl = c.client(), it = c.item();
  /* « remboursements clients cette semaine » : l'argent rendu, pas les meilleurs clients */
  if (has('refund') && !cl && has('client') && !has('best', 'lost', 'new', 'debt', 'write', 'how', 'why', 'points', 'supplier', 'file') && !/ (?:rembourser|refund) /.test(` ${c.s0} `)) return go('sales', { period: month }, 'refunds', 0.88);
  if (has('avg') && (has('client', 'ticket') || say(M('panier|basket|cart', 'سله|السله|(?:ال)?فاتوره')) && !c.supplier() && !has('expense', 'supplier'))) return go('sales', { period: month }, 'average');
  if (has('item') && has('best', 'worst') && say(BUYS) && !has('who')) return null;
  if (has('howmuch') && has('client') && say(M('dans (?:mon|le|notre) (?:carnet|fichier)|f (?:l)?karni|carnet clients?', 'فالكارني|فكناش|كناش\\S*|فملف|ملف الزبنا\\S*')) && !say(M('doi\\w*|ow\\w+|argent|flous', 'كيسال\\S*|فلوس'))) return go('customers', { what: 'count' });
  if (has('debt') && !has('supplier', 'vat', 'tax', 'cnss')) return go('customers', { free: 1, what: 'debts', name: cl ? cl.names[0] : someone(c, DEBTOR) });
  if (cl && (cl.full || has('client', 'points', 'visit', 'phone', 'sale', 'howmuch', 'when')) && !(it && it.score >= cl.score)) return go('customers', { name: cl.names[0] }, has('points') ? 'points' : has('phone') ? 'phone' : has('visit', 'when') ? 'visit' : null, cl.full || has('client', 'points', 'visit', 'phone') ? 0.9 : 0.72);
  if (!cl && !has('client')) { const k = has('phone') && !has('add', 'set', 'supplier') ? someone(c, OFWHOM) : has('expense') && !say(ME) && !P ? someone(c, SPENDER) : null; if (k) return go('customers', { free: 1, name: k }, has('phone') ? 'phone' : null, 0.84); }
  if (!has('client')) { if (has('who') && has('best') && (has('expense', 'purchase') || say(BUYS)) && !has('team', 'supplier', 'item')) return go('customers', { what: 'best', period: P }); if (has('lost') && (has('who') || say(ANYONE)) && !it) return go('customers', { what: 'lost' }, null, 0.85); if (pn === 'customers' && has('best', 'lost', 'new') && !has('sale', 'item')) return go('customers', { what: has('lost') ? 'lost' : has('new') ? 'new' : 'best', period: P }, null, 0.75); if (say(M('(?:top|best|biggest|highest) (?:\\d+ )?(?:spenders?|buyers?|shoppers?)|qui (?:depense|achete) le plus|who (?:spends|buys) (?:the )?most|chkou?n kayserf \\w+', 'شكون كيصرف|من ينفق|من يشتري اكثر')) && !has('team')) return go('customers', { what: 'best' }); return null; }
  if (has('avg') || has('ticket') && !has('lost', 'best')) return null;
  if (say(REGULAR) && has('who', 'which') && !has('lost', 'new', 'points', 'add', 'debt', 'howmuch')) return go('customers', { what: 'best', period: P }, null, 0.88);
  if (say(CAMEBACK) && !has('points', 'add', 'lost', 'refund')) return go('customers', { what: 'count', period: P }, P ? null : 'loyal', 0.9);
  if (say(LOYAL) && !has('points', 'add') && !P && !/ (?:pas|plus|not|\w+n t|inactive|dormant|never|stopped|jamais|longtemps|long time|ma \S*ch|ma b9a\S*|ما \S*ش|ما بقا\S*|لم|لا) /.test(` ${c.s0} `)) return go('customers', { what: 'count' }, 'loyal', 0.9);
  /* « les commandes prêtes que les clients ne sont pas venus chercher » : des commandes, pas des clients perdus. */
  if (has('lost') && say(M('commandes?|orders?|pickups?|cmd|lcommande?s?|pretes?|ready|wajda|wajdin|retouches?', '(?:ال|لي )?كوموند\\S*|(?:ال)?طلبي\\S*|(?:ال)?طلبات|واجد\\S*|جاهز\\S*'))) return null;
  if (has('lost') && !has('new')) return go('customers', { what: 'lost' });
  if (has('new') && !has('advice')) return has('add') && !has('howmuch') ? go('how_to', { topic: 'clients' }) : go('customers', { what: 'new', period: P || month });
  if ((P === 'today' || P === 'yesterday') && has('visit') && !has('howmuch')) return go('customers', { what: 'today', period: P });
  if (has('add') && !has('howmuch', 'who')) return go('how_to', { topic: 'clients' });
  if (has('howmuch') && has('best', 'who') && has('sale') || has('best') || say(M('depense\\w*|spend\\w*|spent|kayserf\\w*|chra', 'كيصرف\\S*|ينفق|انفق|صرف\\S*|شري\\S*|المشتريات|الانفاق')) && !has('howmuch')) return go('customers', { what: 'best', period: P });
  if (has('advice', 'how')) return go('customers', { what: 'lost' }, 'advice', 0.5);
  if ((P === 'today' || P === 'yesterday') && (has('visit', 'who', 'which', 'howmuch') || has('open'))) return has('howmuch') && !has('who') ? (has('method') ? go('sales', { period: P, by: 'method' }, null, 0.86) : go('sales', { period: P }, 'tickets', 0.75)) : go('customers', { what: 'today', period: P });
  if (has('howmuch') && (!P || P === 'all')) return go('customers', { what: 'count' });
  if (has('howmuch') && P) return go('sales', { period: P }, 'tickets', 0.7);
  return go('customers', { what: 'best' }, null, 0.5);
}

/* ── le stock, les achats, les fournisseurs ── */
/* « quoi acheter cette semaine » : tenir jusqu'à dimanche, pas jusqu'à ce soir. */
const sunday = (day) => { const d = new Date(day + 'T00:00:00Z'), left = (7 - d.getUTCDay()) % 7; if (!left) return undefined; d.setUTCDate(d.getUTCDate() + left); return d.toISOString().slice(0, 10); };
function stockTopic(c, go, pn, pa, it, month, iff) {
  const { has, say, W, P, periods, dh } = c, ing = c.ingredient(), sup = c.supplier(), day = P && (ahead(P, W.today) || /weekend/.test(P)) ? (P === 'last_weekend' ? 'this_weekend' : P) : P === 'this_week' ? sunday(W.today) : undefined, shelf = W.shelves && !W.kitchen;
  if (has('supplier') && (has('up', 'down', 'price', 'compare', 'best') || say(M('augmente\\w*|raised?|zad\\w*|plus cher|cheap\\w*|moins cher', 'زاد\\S*|رفع\\S*|ارخص|غلي')))) return go('supplier_prices', { item: ing && !has('best') ? ing.names[0] : undefined });
  if (pn === 'supplier_prices' && has('cost', 'howmuch') && !it) return { calls: [{ name: pn, args: pa }], focus: 'cost', conf: 0.85 };
  if (sup && has('price', 'up', 'down') && !has('howmuch')) return go('supplier_prices', { supplier: sup.names[0] });
  if (has('supplier') && has('expense', 'paid', 'howmuch', 'purchase')) return go('expenses', { period: P || 'this_year' }, null, 0.75);
  if (iff && ing && dh.length && !has('stock')) return null;                                        // « et si le poulet passe à 60 dh le kilo ? »
  if (has('value') && has('stock')) return go('stock', { what: 'value' });
  /* « il reste des gobelets ? » sans gobelets dans la maison : dire qu'on ne les trouve pas, jamais parler du reste du stock. */
  const goods = it || ing || c.cat() || has('sale', 'did', 'supplier', 'order', 'add', 'how') || sup ? [] : [...new Set(tokens(c.rest).filter((w) => goodsWord(w) && !FILLER.has(w)))]; if (goods.length && goods.length < 4 && !say(PLACE) && has('left', 'stock', 'missing')) return go('stock', { free: 1, item: asTyped(c, goods) }, null, 0.88);
  if (has('size') || (shelf && has('missing') && !has('sale'))) return go('stock', { item: it && it.score >= 0.7 ? it.names[0] : undefined }, has('sale') && say(M('perd\\w*|lose|losing|lost', 'خسر\\S*|نخسر')) ? 'loss' : null);
  if (has('dead')) return shelf || has('stock') ? go('stock', { what: 'dead' }) : go('sales', { period: P || 'last_30_days', by: 'item', order: 'worst' });
  if (ing && !(it && it.full && it.score > ing.score) && (has('left', 'missing', 'stock', 'order', 'enough') || say(M('do i (?:still )?have|i need|need', 'خاصني|خاص')))) return go('stock', { item: ing.names[0], until: day }, has('order') || say(M('need|besoin|khass\\w*', 'خاص\\S*')) ? 'order' : null);
  if (it && shelf && has('left', 'missing', 'stock', 'size')) return go('stock', { item: it.names[0] });
  if (has('order') && !has('sale', 'howmuch', 'ticket') || has('order') && has('which', 'stock', 'supplier') && !/orders?\b/.test(c.rest) || say(M('what (?:do|should) i (?:need to )?(?:order|buy)|quoi (?:commander|acheter)|command\\w* quoi', 'شنو (?:نشري|نطلب|خاصني نشري)|ماذا (?:اشتري|اطلب)'))) return go('stock', { what: 'order', until: day, item: ing ? ing.names[0] : undefined }, null, has('order') && has('best') ? 0.6 : 0.9);
  if (has('missing') && !has('sale') && !has('client', 'team')) return go('stock', { what: 'low' });
  if (has('stock') && has('add') && !has('howmuch', 'which')) return go('how_to', { topic: 'stock' });
  if (has('stock') && has('open') && !has('missing', 'which', 'howmuch') && !it && !ing) return go('how_to', { topic: 'stock' });
  if (has('stock')) return go('stock', { what: shelf ? undefined : 'order', item: ing ? ing.names[0] : undefined }, null, 0.75);
  return null;
}

/* ── un article : son prix, son coût, sa marge, et si… ── */
const IDO = M('j|je|on|nous|i|we|let s|lets|mets|mettez|passons|augmentons|baissons|augmenter|baisser|mettre|raise|put|set|zedt|zdt|zidt|nzid|n9est|n9esst|na9est|nn9es|dert|nbeddel|n7ett', 'زدت|نزيد|زدنا|نقصت|ننقص|رفعت|خفضت|درت|ندير|بدلت|نبدل|ارفع|اخفض|قررت'), PAID = M('achet\\w*|buy\\w*|(?:je|on|i|we) (?:paye|paie|pay)|me coute|costs? me|fournisseurs?|suppliers?|kanchri|nechri|chrit', 'شريت|نشري|كنشري|اشتري|المورد|الموردين');
const FALLS = M('goes? down|drops?|falls?|nzel|hbet|rkhes|rkhas|n9es', 'نزل|نزلات|هبط|رخص|انخفض|انخفضت|نقص'), MOVES = M('pass(?:e|ent|ait)|coutait|coute|goes? (?:up|down|to)|went (?:up|down)|rises?|rose|jumps?|costs?|drops?|falls?|grimpe\\w*|explose\\w*|doubl\\w*|zad|zadet|zadt|ghla|ghlat|ghlaw|tla3|tle3|tel3|nzel|hbet|rkhes|rkhas|wsel|wella b', 'زاد|زادت|غلا|غلات|غلاو|طلع|طلعات|ارتفع|ارتفعت|انخفض|نزل|هبط|رخص|وصل|صبح|ولا ب');
function priceTopic(c, go, pn, pa, it, MONTH) {
  const { has, say, W, prev, dh, any, pc, iff, rest } = c, before = pn === 'item' && pa.item, ing = c.ingredient(), num = dh[0] ?? any.find((v) => v >= 1), all = say(M('tous (?:les|mes) (?:prix|plats|articles)|toute la carte|all (?:my |the )?(?:prices|items)|every(?:thing| price| item)|prices|les prix|mes prix|kolchi|taman|temen|ga3', 'كل (?:الاثمنه|الاسعار|المنتجات)|جميع الاسعار|الاسعار|الاثمنه|كلشي|الثمن|ثمن'));
  /* « le tajine poulet à 80 » : le poulet est dans le nom du plat, ce n'est pas l'ingrédient. */
  const at = rest.split(/[\s,?]+/), near = (w) => it.said.some((v) => v !== w && !ing.said.includes(v) && at.some((x, i) => x === w && at.slice(Math.max(0, i - 2), i + 3).includes(v)));
  const inside = !!(it && ing && it.said.length > ing.said.length && ing.said.every((w) => it.said.includes(w) && at.filter((x) => x === w).length < 2) && ing.said.some(near));
  /* « si le poulet augmente » : c'est le fournisseur qui change son prix. « si j'augmente le poulet » : c'est la carte. */
  const mine = say(IDO) && !say(PAID), rises = has('up', 'lower') || say(MOVES) || say(PAID), shift = has('lower') || say(FALLS), by = pc.length ? { percent: shift || pc[0].neg ? -pc[0].v : pc[0].v } : say(M('doubl\\w*', 'الضعف|تضاعف')) ? { percent: 100 } : num == null ? null : (say(BY_N) || say(PLUS_N) || say(LESS_N)) && !say(TO_N) && !say(PAID) ? { add: shift || say(LESS_N) ? -num : num } : { ingredient_price: num };
  if (ing && !inside && !mine && by && (iff || rises) && !has('stock', 'left', 'expense', 'bill', 'sale')) { const dish = before || it && it.said.some((w) => !ing.said.includes(w)) && it.names[0]; return go('item', dish ? { item: dish, ingredient: ing.names[0], ...by } : { item: 'all', ingredient: ing.names[0], ...by }); }
  if (iff && !mine && by && rises && !it && !ing && !c.shelf()) { const { named } = unlisted(c); if (named.length && named.length < 3) return go('item', { free: 1, item: 'all', ingredient: asTyped(c, named), ...by }); }
  if (has('margin') && pc.length && (before || it)) return go('item', { item: it ? it.names[0] : before, target_margin_pct: pc[0].v });
  if (it && has('promo') && !pc.length && !dh.length && !say(WEREOLD)) return go('item', { item: it.names[0] }, 'clearance');
  const st = stepOf(c), step = st && st.new_price == null ? st : null;
  if (step && (has('price', 'up', 'lower') || iff) && !(it && it.full) && !has('team', 'salary', 'vat', 'discount', 'expense', 'charge', 'client', 'sale')) {
    const shelf = c.shelf(); if (shelf && shelf.full) return go('item', { free: 1, item: 'all', category: shelf.names[0], ...step });
    const { named } = it ? { named: [] } : unlisted(c); if (named.length && named.length < 3) return go('item', { free: 1, item: asTyped(c, named), ...step }); if (!it && (pc.length || all)) return go('item', { item: 'all', ...step });
  }
  if (it && (iff || has('howmuch')) && (num != null || pc.length) && !has('stock')) { return go('item', { item: it.names[0], ...(step || { price: num }) }); }
  if (before && iff && num != null && !it) return go('item', { item: before, price: num });
  if (before && iff && pc.length) return go('item', { item: before, percent: has('lower') || pc[0].neg ? -pc[0].v : pc[0].v });
  if (it && (has('cost', 'margin', 'profit') || say(M('je gagne|gagne \\w*combien|i make on|make on|kanrbe7|laisse', 'كنربح|نربح|كيخلي'))) && !has('sale')) return go('item', { item: it.names[0] }, has('margin', 'profit') || say(M('gagn\\w*|make', 'ربح|نربح|كنربح')) ? 'margin' : 'cost');
  if (it && has('price') && !has('sale')) return go('item', { item: it.names[0] }, 'price');
  if (has('price') && say(M('quels?|which|what|chno|revoir|reprice|trop (?:bas|cher)|too (?:low|cheap)|augmenter|raise', 'شنو|اي|رفع|نزيد')) && !it && !pc.length && !dh.length) return go('menu_review', { what: 'reprice' }, null, 0.75);
  return null;
}

/* ── les ventes, sous toutes leurs formes ── */
function salesTopic(c, go, it, items, one, month, MONTH, pn, pa) {
  const { has, say, W, prev, P, periods, ps, rest, flags } = c, cat = c.cat(), last2 = compareOf(c), any = has('sale', 'did', 'ticket', 'avg', 'units', 'discount', 'refund', 'tip', 'method', 'delivery', 'takeaway', 'dinein', 'online', 'category', 'item', 'best', 'worst') || it || cat || say(PEAK), base = { ...last2 };
  if (!any && !(has('why') && has('down')) && !(P && has('compare', 'why', 'did', 'howmuch', 'open', 'brief', 'down'))) return null;
  const by = (k, period, extra = {}, focus, conf) => go('sales', { period, by: k, ...extra }, focus, conf);
  const longer = P || (W.first && W.first > '0' ? 'last_3_months' : 'last_3_months');
  if (has('brief') && P && !it) return { calls: [{ name: 'sales', args: { period: P, by: /day|yesterday/.test(P) && !/days|weekday/.test(P) ? 'item' : 'day' } }], conf: 0.85, focus: 'summary' };
  if (has('why') && !it) return go('why_changed', { period: lastOne(P) || pa.period || 'yesterday', against: ps[1] });
  if (has('avg')) return go('sales', { period: month, ...last2 }, 'average');
  if (has('discount') && !has('set')) return go('sales', { period: month, ...last2 }, 'discounts');
  if (has('refund')) return go('sales', { period: month, ...last2 }, 'refunds');
  if (has('tip') && !has('advice')) return go('sales', { period: month, ...last2 }, 'tips');
  if (has('cash') && has('drawer') && !has('compare') && !say(M('carte|card', 'كارط|بطاقه'))) return go('shop_info', { what: 'drawer' }, null, 0.85);
  if (has('drawer') && has('howmuch', 'which') && !has('sale', 'ticket')) return go('shop_info', { what: 'drawer' }, null, 0.8);
  if (has('method') && !(say(CATALOG) && has('best', 'worst') && !say(PAYCARD))) return by('method', month, last2, has('card') && !has('cash') ? 'card' : has('cash') && !has('card') ? 'cash' : has('card') || has('cash') ? null : say(M('virements?|(?:bank |wire )?transfers?', '(?:ال|ب|بال)?(?:تحويل\\S*|فيرمون|فيرمان)')) ? 'transfer' : say(M('cheques?|checks?', '(?:ال|ب|بال)?شيك\\S*')) ? 'cheque' : null);
  const ch = channelsOf(c); if (!ch.length && !it && !cat && !has('stock', 'how', 'add', 'set') && say(ANYCHANNEL)) return { ...by('channel', month, last2), heard: c.s0.split(' ').filter((w) => /^(?:canal|canaux|channels?|rapport\w*|brings?|قن\S*)$/.test(w)) }; if (ch.length && !has('stock')) { return ch.length === 1 ? go('sales', { period: month, channel: ch[0], by: say(SHAREQ) && !it && !cat ? 'channel' : undefined, item: it ? (items.length > 1 && !it.full ? common(it) : one) : undefined, category: !it && cat ? cat.names[0] : undefined, ...last2 }) : by('channel', month, last2); }
  if (it && !(cat && cat.score > it.score)) return go('sales', { period: P || (flags.perMonth ? 'last_month' : MONTH), item: items.length > 1 && !it.full ? common(it) : one, ...last2 }, null, has('sale', 'units', 'howmuch', 'ticket') || P ? 0.9 : 0.6);
  if (say(BIGT) && !has('supplier', 'expense', 'purchase')) return by('ticket', month, last2);
  const hourQ = has('hour') && (has('best', 'worst', 'which', 'when') || say(M('quelle heure|what time|a quelle|per hour|par heure|by hour', 'اي ساعه|شمن ساعه'))), dayQ = has('day') && (has('best', 'worst') || say(M('par jour|quels? jours?|which days?|what days?|chmen nhar|ach?men nhar|achmen iyam', 'شمن نهار|اشمن نهار|اي يوم|اي ايام')) || flags.perDay);
  if (hourQ || say(PEAK)) return by('hour', periods[0] && periods[0].wd != null ? `last_8_${WDN[periods[0].wd]}s` : P || 'last_30_days', {}, say(CALM) ? 'calm' : 'hour');
  if (has('month') && has('best', 'worst') || say(M('(?:meilleur|pire|best|worst) (?:mois|month)', 'احسن شهر|افضل شهر'))) return by('month', P && /year|^\d{4}$|months/.test(P) ? P : 'last_12_months', {}, has('worst') && !has('best') ? 'worst' : 'best');
  if (dayQ && !cat) { const y = P && /year|^\d{4}$|month|quarter|q\d/.test(P); return y && !say(M('jours|days|iyam', 'ايام|الايام')) ? by('day', P, {}, has('worst') && !has('best') ? 'worst' : 'best') : by('weekday', P && !/^(today|yesterday)$/.test(P) ? P : 'last_3_months', {}, 'weekday'); }
  if (cat && !(has('category') && !cat.full)) return go('sales', { period: month, category: cat.names[0], ...last2 }, has('profit') || say(M('gagne|make', 'نربح')) ? 'margin' : null);
  if (has('category')) return by('category', month, last2);
  const unknown = asked(c); if (unknown) return go('sales', { period: month, item: unknown }, null, 0.85);
  /* « ventes de pizza » sans pizza à la carte : dire qu'on ne la trouve pas, jamais donner le total de la maison. */
  const goods = [...new Set(tokens(rest).filter((w) => goodsWord(w) && unknownWord(w)))]; if (goods.length && goods.length < 4 && !it && !cat && !c.ingredient() && !c.supplier() && has('sale', 'units', 'did')) return go('sales', { period: month, item: asTyped(c, goods) }, null, 0.85);
  const itemish = has('item') || say(M('ce qui (?:se vend|marche|part|sort)|qu est ce qui|what (?:sells|is selling)|chno (?:li )?kaytba3|sort\\w* le plus|li kaymchi', 'اللي كيتباع|لي كيتباع|كيتباع|كيمشي|يباع|يمشي|ماشي مزيان|تيتباع')), n = (/(?<![\d.])(\d{1,2})(?= (?:meilleur|plat|produit|article|best|top|item|dish|منتج|منتوج|طبق|اطباق|حاج|سلع))|(?:top|les|the|افضل|احسن|اسوا|اكثر) (\d{1,2})(?!\d)/.exec(rest) || []).slice(1).find(Boolean);
  if ((itemish || (has('which') && has('best', 'worst') && has('sale')) || say(TOPS)) && !has('compare') || has('worst') && has('sale') && !has('day', 'hour', 'team')) {
    if (has('units', 'howmuch') && !has('best', 'worst')) return by('item', P || 'today', { order: 'quantity' }, 'units', 0.85);
    const worst = has('worst') || (say(M('ne (?:se )?(?:vend|marche|part)\\w* pas|makaytba3\\w*|ma kaytba3\\w*|doesn t sell|not selling', 'ما كيتباعش|ماكيتباعش|لا يباع|ما كتمشيش|ماكيمشيش|ما كيمشيوش|ما كيمشيش')));
    return by('item', month, { order: worst ? 'worst' : has('margin') || say(M('rapport\\w*|rentab\\w*|profitab\\w*|earn|laisse\\w*|kayrbe7\\w*', 'كيربح\\S*|مربح|كيدخل')) ? 'margin' : say(M('command\\w*|demand\\w*|sorti\\w*|sort|ordered|popular|quantit\\w*|the most ordered|kaytleb', 'كيطلب\\S*|طلبا|مطلوب')) ? 'quantity' : 'best', limit: n ? +n : undefined }, worst ? 'worst' : null);
  }
  if (has('who', 'which') && has('best') && has('sale')) return by('seller', month, {}, null, 0.8);
  if (has('ticket')) return go('sales', { period: P || 'today', ...last2 }, 'tickets');
  if (has('units') && has('sale')) return by('item', P || 'today', { order: 'quantity' }, 'units');
  if (has('compare') && !P) return go('sales', { period: MONTH, compare: 'previous' }, 'compare', 0.75);
  if (/^last_\d+_(months)|year|^\d{4}$/.test(P || '') && has('compare') && !ps[1] && !last2.compare) return by('month', P);
  if (/^last_\d+_\w+days$/.test(P || '')) return by('day', P);
  if (has('sale', 'did') || P && (has('howmuch', 'open', 'compare', 'brief', 'down') || true) && rest.replace(/[\s,?.]/g, '').length < 40) return go('sales', { period: P || (say(M('chiffres?|ca|revenues?|turnover|recettes?|encaiss\\w*', 'مبيعات\\S*|رقم|مداخيل|الشيفر')) && !say(M('fait|vendu|made', 'درت|بعت')) ? MONTH : 'today'), ...last2 }, last2.compare ? 'compare' : null, has('sale', 'did') ? 0.88 : P && has('howmuch') ? 0.8 : 0.72);
  return null;
}
/* « mieux que le mardi ? » : mardi dernier, sauf si la phrase dit « d'habitude ». */
const USUALLY = M('d habitude|habituel\\w*|en general|moyenne|usual\\w*|average|normal\\w*|3ada|dima|les autres', 'عاده|العاده|ديما|المعدل|المتوسط|عادي');
/* « novembre par rapport à octobre », « mieux que l'an dernier ? » : la seconde période sert de comparaison. */
/* « où en est mon objectif ? » : celui de ce mois-ci, même un 24. */
/* « Glovo, ça représente combien ? », « quelle part vient de la livraison ? » */
const SHAREQ = M('represent\\w*|vien(?:t|nent) (?:de|du|des|d)|(?:quelle |la )?parts? (?:de|du|des|d|vien\\w*)|share|percentage|percent|pourcentage|proportion|(?:ch7al|chhal) f ?l?m[iy]?ya|nisba\\w*|nesba\\w*', 'نسبه|النسبه|حصه|(?:ي|ت|كي|كت)مثل\\S*|فالميه|ف الميه');
const SOFAR = M('ou en (?:est|suis|sommes|es)|(?:j )?en suis (?:je )?ou|(?:j )?en est (?:on )?ou|avance\\w*|atteint\\w*|proches?|loin|reste|how (?:close|far|near)|where (?:am|are|is|s)|on track|progress|reached|fin (?:t|n)?we?s?se?l\\w*|(?:t|n)?we?ssel(?:t|na|at)?|we?selna|9rib|b3id|ba9i', '(?:اين|فين|وين) (?:و|ن|ت)?وصل\\S*|وصلت|وصلنا|وصل|قريب|بعيد|بقي|باقي|تقدم\\S*');
function compareOf(c) {
  const { periods, has, say } = c; if (periods.length < 2) return periods.length === 1 && has('compare') && periods[0].year && /^last_year$/.test(periods[0].key) ? { period: 'this_year', compare: 'last_year' } : {};
  let [a, b] = periods; if (rank(a.key, c.W.today) < rank(b.key, c.W.today)) [a, b] = [b, a];
  return { period: a.key, compare: b.year && b.key === 'last_year' ? 'last_year' : /^(?:today|yesterday|last_\w+day|\d{4}-\d{2}-\d{2})$/.test(a.key) && lastOne(b.key) !== b.key && !say(USUALLY) ? lastOne(b.key) : b.earlier || (a.key === 'this_month' && b.key === 'last_month') || (a.key === 'this_week' && b.key === 'last_week') || (a.key === 'today' && b.key === 'yesterday' && false) ? 'previous' : b.key };
}
const rank = (k, today) => ({ today: 9e9, this_week: 8.9e9, this_month: 8.8e9, this_quarter: 8.7e9, this_year: 8.6e9, yesterday: 8e9, last_week: 7.9e9, last_month: 7.8e9, last_quarter: 7.7e9, last_year: 1 })[k] ?? (/^\d{4}/.test(k) ? Number((k.replace(/\D/g, '') + '00000000').slice(0, 8)) : 5e9);
/* « hier », un mercredi, « par rapport à mercredi dernier » : la même journée sous deux noms, on compare à la semaine d'avant. */
const sameDay = (a, b, today) => { const x = period(a, today), y = period(b, today); return !!x && !!y && !x.days && !y.days && x.from === x.to && x.from === y.from && x.to === y.to; };
const lastOne = (k) => { const m = /^last_\d+_(\w+day)s$/.exec(k || ''); return m ? 'last_' + m[1] : k; };
const monthOf = (k, today) => (!k ? undefined : /^\d{4}-\d{2}$/.test(k) ? k : k === 'next_month' ? next(today) : k === 'this_month' || k === 'rest_of_month' ? today.slice(0, 7) : undefined);
const next = (t) => { const [y, m] = [+t.slice(0, 4), +t.slice(5, 7)]; return m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, '0')}`; };
function dayOf(k, today) { if (/^\d{4}-\d{2}-\d{2}$/.test(k) || k === 'today' || k === 'tomorrow') return k; const m = /^next_(\w+day)$/.exec(k); if (m) { const w = WDN.indexOf(m[1]), n = ((w - dow(today) + 7) % 7) || 7; return new Date(Date.parse(today + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10); } if (/^\d{4}-\d{2}$/.test(k)) return k + '-01'; return undefined; }
/* Un mot dit par tous les articles trouvés : « les tajines ». */
const common = (it) => it.said.join(' ');
/* Le texte après « rappelle-moi de », tel que le patron l'a écrit. */
function after(raw, re) { const t = String(raw); const m = re.exec(t); let x = m ? t.slice(m.index + m[0].length) : t; x = x.replace(/^[\s,:]*(?:(?:de|que|qu|to|that|about|bach|b|belli|bli|باش|ب|بلي|(?:بأن|بان|أن|ان)(?:ني|نا|ي)?)\s+|(?:d|qu)[’'])?/i, '').replace(/\s*(?:demain|tomorrow|aujourd[’']?hui|today|l?ghe?dd?a|غدا|غداً|غدًا|اليوم)(?:\s+(?:matin|soir|morning|evening))?(?=[\s.,!?]|$)/gi, '').replace(/^[\s,:]+|[\s,.!?]+$/g, ''); return x ? x.charAt(0).toUpperCase() + x.slice(1) : ''; }
/* « Rappelle-moi le 2 janvier de payer le loyer » : la date va sur la fiche, le texte garde le reste. */
/* « how much harira sold » : vendu, pas soldé. */
const WEREOLD = M('(?:how much|how many|ch7al|combien) (?:\\S+ ){1,6}sold|sold (?:today|yesterday|this|last|so far|out|in)|(?:is|are|was|were|been|being|we|i|did|have|has|not|items?|units?|most|best|least|what) sold');
const NEWNOTE = M('(?:ajoute\\w*|cree\\w*|mets?|mettre|note\\w*|programme\\w*|add|create|set|make|zid\\w*|dir\\w*) (?:(?:moi|nous|lia|lina|li|me|us) )?(?:(?:un|une|a|the|le|chi|wa7ed) )?(?:rappels?|reminders?)', '(?:زيد|دير|اضف|ضيف|سجل|انشئ|حط)\\S* (?:لي\\S* )?(?:شي |واحد )?(?:ال)?(?:تذكيرا?|رابيل|رابل)');
/* « rappel payer cnss le 10 janvier » : le mot seul, en tête, et quelque chose après lui. */
const BARENOTE = /^(?:et |and |w |ok |stp )?(?:rappels?|reminders?|تذكيرا?|رابيل|رابل) (?!(?:clients?|clientes?|customers?|de paiement|paiement|whatsapp|sms|message|a |au |aux )(?: |$)|(?:clients?|clientes?|customers?|sms|message)$)\S/;
const SHOWME = / (?:remind(?:ing)?|rappel\w*|f[ae]kk?[ae]r\w*|ذكرني|فكرني) (?:me |moi |nous |us )?(?:how|comment|kifach|kifash|كيفاش|كيف) /;
const TELLME = M('rappell?e[sz]? (?:le )?moi|rappell?e[sz]? nous|remind me|f[ae]kk?[ae]rni|feker ?ni', 'ذكرني|فكرني|ذكرنا|فكرنا');
const WHENSAID = /(?:^|\s)(?:(?:pour |avant )?le|on|by|before|nhar|يوم|نهار)\s+(?:\d{1,2}(?:er|st|nd|rd|th)?\s+(?:of\s+)?[\p{L}]{3,10}|[\p{L}]{3,10}\s+\d{1,2}(?:st|nd|rd|th)?|\d{1,2}\/\d{1,2}(?:\/\d{2,4})?)(?:\s+20\d\d)?(?=\s|[.,!]|$)|(?:^|\s)(?:(?:le|on|next|nhar|يوم|نهار)\s+)?(?:lundi|mardi|mercredi|jeudi|vendredi|samedi|dimanche|monday|tuesday|wednesday|thursday|friday|saturday|sunday|الاثنين|الإثنين|الثلاثاء|الأربعاء|الاربعاء|الخميس|الجمعة|السبت|الأحد|الاحد)(?:\s+(?:prochain|matin|soir|morning|evening|الجاي|القادم|المقبل))?(?=\s*(?:[.,!]|$))/giu;
const LEAD = /^(?:(?:le|on|next|nhar|يوم|نهار)\s+)?(?:lundi|mardi|mercredi|jeudi|vendredi|samedi|dimanche|monday|tuesday|wednesday|thursday|friday|saturday|sunday|demain|tomorrow|ghdda|lghdda|l?e?tnin|tlata?|l?arb[3a]a?|lkhmis|l?jem3a|l?joum3a|s?sebt|l7ed|l7add|الاثنين|الإثنين|الثلاثاء|الأربعاء|الاربعاء|الخميس|الجمعة|السبت|الأحد|الاحد|غدا|غدًا)(?:\s+(?:prochain|matin|soir|morning|evening|الجاي|القادم|المقبل))?[\s,:]+/iu;
const INDAYS = /(?:^|\s)(?:dans|in|d['’]ici|من بعد|بعد|من هنا|me?n daba|be3d)\s+(?:(\S+)\s+(jours?|days?|[ia]yam|nhar|أيام|ايام|يوما?|semaines?|weeks?|simana[t]?|أسابيع|اسابيع|سيمانات|سيمانة|mois|months?|chhou?r|شهور|أشهر|اشهر)|(يومين|أسبوعين|اسبوعين|شهرين|أسبوع|اسبوع|سيمانة|شهر|يوم))(?=\s|[.,!]|$)/iu;
function inDays(raw, today) {
  const m = INDAYS.exec(raw); if (!m) return null; const w = norm(m[1] || ''), u = norm(m[2] || m[3]), n = m[3] ? (/ين$/.test(u) ? 2 : 1) : /^\d{1,3}$/.test(w) ? Number(w) : /^(?:a|an)$/.test(w) ? 1 : NUMBER[w]; if (!n || n > 400) return null;
  const d = new Date(today + 'T00:00:00Z'), day = d.getUTCDate(); if (/^(?:mois|month|chh|شهر|شهور|اشهر)/.test(u)) { d.setUTCDate(1); d.setUTCMonth(d.getUTCMonth() + n); d.setUTCDate(Math.min(day, new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate())); } else d.setUTCDate(day + n * (/^(?:sem|week|sim|اسبوع|اسابيع|سيمان)/.test(u) ? 7 : 1));
  return { day: d.toISOString().slice(0, 10), said: m[0] };
}
/* « rappelle-moi le 28 de payer le loyer » : le prochain 28. Un nombre suivi de sa mesure (« le 3 pièces ») n'est pas un jour. */
const ONDAY = /(?:^|\s)(?:pour |avant )?(?:on the|by the|before the|the|le|nhar|(?:ال)?يوم|(?:ال)?نهار)\s+(\d{1,2})(?:er|st|nd|rd|th)?(?!\d|[.,:/]\d|\s*(?:h(?![\p{L}])|dhs?|mad|%|kg|heures?|days?|jours?|am|pm|درهم|أيام|ايام)|\s+(?:of\s+)?(?:jan|f[eé]v|feb|mar[sc]|avr|apr|abri|ma[iy]|jui|juil|jun|jul|yun|yul|yan|fev|ao[uû]|aug|gho?cht|sep|ch[ou]tan|oct|okt|nov|nou?w?an|d[eé]c|doujan|dejan|يناير|جانفي|فبراير|مارس|أبريل|ابريل|ماي|يوني|يولي|غشت|أغسطس|اغسطس|شتنبر|سبتمبر|أكتوبر|اكتوبر|نونبر|نوفمبر|دجنبر|ديسمبر))(?=\s|[.,!]|$)/iu;
function onDay(raw, today) {
  const m = ONDAY.exec(raw), n = m && Number(m[1]); if (!n || n > 31) return null; const d = new Date(today + 'T00:00:00Z');
  for (let i = 0; i < 4; i++) { const x = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + i, n)); if (x.getUTCDate() === n && x.toISOString().slice(0, 10) > today) return { day: x.toISOString().slice(0, 10), said: m[0] }; } return null;
}
/* « ajoute un rappel pour payer Maroc Connect » : la fiche garde « payer Maroc Connect ». */
const NOTEHEAD = /^\s*(?:et |and |w |puis |و)?\s*(?:\p{L}+\s+){0,3}?(?:rapp?el+s?|reminders?|رابيل|رابل|تذكيرا?ً?|تذكيرًا)(?!\p{L})\s*(?:(?:pour|pr|de|to|for|about|bach|باش)\s+|d['’]|ل(?=\p{L}{3,}))?/iu, FORTHAT = /^\s*(?:pour|pr|de|to|for|bach|باش)\s+(?=\S)/iu;
/* « M3a 10h30 n3ayet… », « 9h de vérifier la livraison » : l'heure, puis la chose à faire. */
const tidyNote = (t0) => { const t = clocked(String(t0).replace(/^note[rz]?(?:[- ](?:moi|nous))?\s*(?::\s*|de\s+|d['’])(?=\S)/iu, '')), y = t.replace(/^at (\d{1,2}) (?!am|pm|o['’]?clock)(?=\p{L})/iu, '$1:00 ').replace(/^(?:m3a|à|a|vers) (\d{1,2}) (?!h(?![\p{L}\d]))(?=\p{L})/iu, '$1h ').replace(/^(?:m3a|à|a|at|مع|vers) (?=\d)/iu, '').replace(/^(\d{1,2} ?(?:h ?\d{0,2}|:\d{2}|am|pm)?) (?:de|d['’]|to|pour|bach|باش) ?(?=\p{L})/iu, '$1 '); return y ? y[0].toUpperCase() + y.slice(1) : t; };
function remindOf(c, go) {
  const { P, W } = c, on = onDay(c.raw, W.today), due = dayBefore(c.raw, P || on && on.day, W.today), later = due ? null : inDays(c.raw, W.today) || on, day = due ? due.day : later ? later.day : P && !/^this_|^last_/.test(P) ? (P === 'today' || P === 'tomorrow' || /^\d{4}-\d\d-\d\d$/.test(P) ? P : dayOf(P, W.today)) : tonight(c.raw, W), said = /(?:oublie[sz]? pas(?: de (?:me |nous )rappeler)?|don['’]?t forget(?: to remind me)?|mat?nsach(?: t?fe?kk?e?rni)?|rappell?e[sz]?(?!\p{L})[- ]?(?:le[- ])?(?:moi|nous)?|remind\s+me|t?f[ae]?kk?[ae]?rni|feker ?ni|لا تنسَ?(?: أن)?(?: تذك[ّ]?رني)?|ما ?تنساش(?: تفك[ّ]?رني)?|تذك[ّ]?رني|تفك[ّ]?رني|ذك[ّ]?رني|فك[ّ]?رني)/iu;
  const head = c.raw.replace(NOTEHEAD, '') || c.raw, told = head === c.raw ? head : head.replace(/^\s*(?:demain|tomorrow|ghd+a|غدا|today|aujourd['’]hui|lyoum)\s+/iu, '').replace(FORTHAT, ''), bare = day && !due && (later || P) ? told.replace(later ? later.said : WHENSAID, ' ').replace(/\s+/g, ' ') : told, text = after(day ? after(bare, said).replace(LEAD, '') : after(bare, said), /^/).replace(/^ب(?=[\u0621-\u064a]{3,})/, ''); return go('change', { free: 1, kind: 'reminder', text: tidyNote((text.length > 2 ? text : after(c.raw, said)).replace(day ? /^(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.? \d{1,2}(?:st|nd|rd|th)?,?\s+(?=\S)/i : /^(?!)/, '')), date: day }, null, 0.9, { whole: true, strong: true });
}
/* « J'ai payé 500 dh au plombier », « khellest 300 dh dyal gaz », « enregistre 1 200 dh de gaz » : une dépense à inscrire, pas une question. */
const GAVE = M('(?:j ai|on a|nous avons|(?:je|on) viens? de|on vient de) (?:deja |bien |juste )?(?:pay\\w*|achet\\w*|depens\\w*|regl\\w*|vers\\w*|donn\\w*)|(?:i|we) (?:(?:ve|have|just|already) )*(?:paid|spent|bought|purchased|gave|settled)|khe?ll?e?s[tn]a?|chri[tn]a?|sra?f[tn]a?|3ti[tn]a?', 'خلصت|خلصنا|شريت|شرينا|صرفت|صرفنا|عطيت|عطينا|دفعت|دفعنا|اشتريت|اشترينا|انفقت|اديت|سددت'), EXPENSE1 = M('depense|expense|masr?ou?f|masrouf', 'مصروف|المصروف'), OVER = M('plus de|au dessus|au dela|moins de|superieur\\w*|inferieur\\w*|depass\\w*|over|above|more than|less than|under|below|kter me?n|9e?ll? me?n|fo9', 'فوق|اكثر من|كثر من|اقل من|قل من|يفوق|تفوق'), GAVE0 = /^ ?(?:paye|achete|depense|regle|verse|paid|spent|bought) (?=.*\d)/, OFWHAT = /\d(?: dh)? (?:de|d|of|for|pour|dyal|dial|d l|ديال|من|على) (?!plus |moins |more |less |marge |margin |remise |reduction |discount )\S/;
const EACH = /(?:^| )(\d+(?:\.\d+)?) (?=\S).{0,40}? (\d+(?:\.\d+)?) dh (?:(?:le|la|l|par|per|the|a|chaque) ?(?:kg|kilo|litre|liter|piece|unite|unit|carton|caisse|bouteille|bottle|paquet|sac|bag|boite|box)|chacune?|each)(?= )/;
const ORDERN = M('commandes? (?:chez|pour|a|au|aupres)|command(?:er|e|ez|i) (?:chez|a|au|aupres)|(?:an? |the |my )?orders? (?:from|with|for|to)|tle?biy?a (?:l|lil|mn|3nd)', '(?:ال)?طلبيه (?:ل|من|عند)\\S*|كوموند\\S* (?:ل|من|عند)\\S*|(?:نطلب|اطلب|طلب) من (?:عند )?\\S+');
const NOTPAID = ['sale', 'debt', 'goal', 'loan', 'discount', 'refund', 'ticket', 'cancel', 'client', 'price', 'margin', 'order', 'howmuch', 'why'];
const TRIP = / (?:transports?|trans?spor\w*|tr[ao]nsp\w*|taxis?|essence|lissans\w*|lisons|gasoil|mazout|carburant|fuel|petrol|parking|(?:ال)?طرانسبور\S*|(?:ال)?ترانسبور\S*|(?:ال)?نقل|طاكسي\S*|(?:ال)?ليصانص|(?:ال)?بنزين|(?:ال)?مازوط)(?= )/;
function expenseOf(c) {
  const { P, has, say, dh, money, s0 } = c; let supplier = (c.supplier() || { names: [] }).names[0] || chez(c.raw) || toWhom(c.raw); const /** @type {any} */ each = EACH.exec(s0 + ' ');
  /* « 600 de transport pour Derb Omar » : un quartier où l'on va, pas le fournisseur « Textile Derb Omar » */
  const found = c.supplier(); if (supplier && found && !found.full && TRIP.test(` ${s0} `)) supplier = undefined;
  return { kind: 'expense', amount: each ? Math.round(each[1] * each[2] * 100) / 100 : dh[0] ?? money, supplier, date: P === 'today' || P === 'yesterday' || /^\d{4}-\d\d-\d\d$/.test(P || '') ? P : undefined, method: say(M('virements?|transfer', '(?:ال|ب|بال)?تحويل')) ? 'transfer' : has('cash') || say(M('sarf|bsarf|(?:de|mn|men|from) (?:la |l ?|the )?(?:caisse|till|drawer)', 'بالصرف|من (?:ال)?(?:صندوق|كيس)')) ? 'cash' : has('card') ? 'card' : say(M('cheques?', 'شيك|بشيك')) ? 'cheque' : undefined, text: label(paidFor(c.raw, supplier)) };
}
function paidOut(c, it) {
  /* « الما » est de l'eau, pas « ما ». */
  const { has, say, dh, money, iff, P, s0, rest } = c, asks = /\?/.test(s0) || has('howmuch', 'who', 'why', 'when', 'where', 'how', 'is') || WORDS.which.test(rest.replace(/ (?:ال|لل|ل)ما(?= )/g, ' ')), told = say(GAVE) || GAVE0.test(s0); if (iff || asks || has(...NOTPAID) || (P && !/^(today|yesterday|\d{4}-\d\d-\d\d)$/.test(P))) return null; const noted = (dh.length || has('add') && c.any.filter((v) => v >= 10).length === 1) && say(EXPENSE1) && !say(OVER) && !has('remove', 'compare'); if (money == null) { const who = told && !has('salary', 'cnss', 'vat', 'tax', 'ae', 'declare', 'team', 'expense') && !c.person() ? (c.supplier() || { names: [] }).names[0] || someone(c, PAIDX) : null; if (!who) return null; const trade = !c.supplier() && (spentOn(who) !== 'other' || new RegExp(` (?:le|la|l|les|au|aux|the|my|mon|ma) ${norm(who)} `).test(` ${norm(c.raw)} `)); return { ...expenseOf(c), amount: undefined, supplier: trade ? undefined : who, text: trade ? who : undefined }; }
  if (!(told || noted || dh.length && has('add') && OFWHAT.test(s0) && (!it || !it.full && !!c.ingredient()) && !c.shelf())) return null;
  const x = expenseOf(c); if (noted && !told) x.text = paidFor(c.raw.replace(/^.*?(?:d[ée]pense|expense|masr?ou?f|مصروف)(?=[\s:]+\S)/iu, ''), x.supplier) || x.text; return x.text || x.supplier || told ? x : null;
}
/* Ce qui a été payé, dans les mots du patron : on ôte le verbe, le montant, la date, le moyen de paiement et le fournisseur. */
const NOTFOR = M('zidi?|zidli|khl[ei]?ss?nah\\w*|khell?e?snah\\w*|chrah\\w*|chrat\\w*|jbna|jebna|jebt|sjel|sejjel|this|morning|afternoon|evening|khe?ll?e?s[tn]a?|chri[tn]a?|sre?f[tn]a?|j|ai|je|viens|vient|on|nous|avons|i|we|ve|have|just|juste|already|deja|bien|donn\\w*|depens\\w*|gave|settled|3tit|3tina|kg|kilos?|g|litres?|liters?|kilo|piece|pieces|unite|unites|chacune?|each|plus|hier|avant hier|aujourd hui|ce matin|ce soir|matin|soir|today|yesterday|this morning|lbare7|lbar7|lbara7|lyoum|lyom|virement|transfer|wire|cheques?|dh|mad|chez|de|d|du|des|la|le|l|les|un|une|a|an|the|for|of|on|at|to|from|pour|par|en|au|aux|moi|me|my|mon|ma|mes|dyal|dial|f|b|men|3nd|3la|w|et|and|il y a|jours?|lundi|mardi|mercredi|jeudi|vendredi|samedi|dimanche|monday|tuesday|wednesday|thursday|friday|saturday|sunday|janvier|fevrier|mars|avril|mai|juin|juillet|aout|septembre|octobre|novembre|decembre', 'ليوم|بالصرف|بمبلغ|طريق|التحويل|البارح|لبارح|امس|اليوم|تحويل|شيك|بشيك|بتحويل|ديال|على|من|في|ف|ب|ل|عند|عطيت|عطينا|سددت|اديت|اشتريت|اشترينا|شريت|شرينا|صرفت|صرفنا|دفعت|دفعنا|انفقت|خلصت|خلصنا|درهم|قيمه|بقيمه|مبلغ|بمبلغ|جديد|جديده|و');
const NOTFOR2 = ['add', 'expense', 'bill', 'paid', 'purchase', 'cash', 'card'];
/* « ce matin », « last night », « hier soir » : le moment part d'un bloc, sans laisser « ce » ou « night » derrière lui */
const WHENPAID = /(?<![\p{L}])(?:ce (?:matin|midi|soir)|cet(?:te)? (?:apr[eè]s[- ]midi|nuit)|hier (?:matin|midi|soir)|(?:last|yesterday|to)[- ]?night|(?:yesterday|this) (?:morning|afternoon|evening)|no (?:bill|receipt|invoice)|sans (?:facture|ticket|re[cç]u)|(?:de|mn|men|from)\s+(?:la |l |l|the )?(?:caisse|till|drawer)|(?:li|lli) jat?|petty|من\s+(?:ال)?(?:صندوق|كيس)|(?:هذا|هاد|فهاد)\s+(?:ال)?(?:صباح|مساء|عشية))(?![\p{L}])/giu;
function paidFor(raw, supplier) {
  const own = new Set(norm(supplier || '').split(' ')), W0 = String(raw).replace(WHENPAID, ' ').replace(/(?<![\p{L}])(?:[djlnmtsc]|qu)['’](?=\p{L})/giu, '').split(/[\s,;:!?()«»"“”]+/), K = W0.map((w) => norm(w).replace(/^\.|\.$/g, '').trim()), sums = amountWords(K), kept = W0.map((w, i) => { const k = K[i]; return !!k && !sums[i] && !own.has(k) && !whole(NOTFOR, k) && !NOTFOR2.some((n) => whole(WORDS[n], k)); }), L = W0.filter((w, i) => kept[i] || (/^(?:et|and|w|و|&)$/i.test(w) && kept[i - 1] && kept[i + 1]));
  const t = L.join(' ').replace(/[.\s]+$/, '').slice(0, 80); return t.length > 1 && L.length < 9 ? t : undefined;
}
/* « … à Bricoma » : une majuscule après « à », et c'est quelqu'un. « au plombier » reste ce qui a été payé. */
const toWhom = (raw) => { const t = String(raw), m = /(?:^|\s)(?:à|a|to|l)\s+((?:\p{Lu}[\p{L}\d'’&.-]+)(?:\s+(?:\p{Lu}[\p{L}\d'’&.-]+|&|et|de|du))*)/u.exec(t); return m && /\p{Ll}/u.test(m[1]) && !tokens(norm(m[1])).every((w) => !unknownWord(w)) ? m[1].replace(/\s+(?:et|de|du|&)$/u, '').slice(0, 60) : undefined; };
const chez = (raw) => { const m = /(?:chez|from|at|mn 3nd|من عند|عند)\s+([^\d,.;!?]{2,40}?)(?=\s+(?:aujourd|hier|demain|en |par |le |today|yesterday|in |by |اليوم|البارح|ب)|[,.;!?]|$)/i.exec(String(raw)); return m ? m[1].trim() : undefined; };

/* « combien de pizzas » quand la carte n'a pas de pizza : on cherche ce mot-là, et on le dit honnêtement. */
function asked(c) {
  const m = /(?:combien|cb|nombre|how many|ch7al|chhal|شحال|كم|عدد)(?: (?:de|d|des|du|mn|men|dyal|of|من|ديال|د))? ([a-z0-9\u0621-\u064a]{3,}(?: [a-z0-9\u0621-\u064a]{3,}){0,2})/.exec(c.rest); if (!m || !c.has('sale')) return null;
  const w = m[1].split(' ').filter((x) => unknownWord(x)); return w.length ? w.join(' ') : null;
}
const KNOWN = Object.values(WORDS).concat(OWING, DUTY, NOWW, HEADS, WEEKQ, PAGEW, REPORTW, BILAN, HANDOVER, KIWIP, PLANQ, EARN, MONEYGO, JOBW, HELLO, THANKS, IF, PLACE, EMPTY, GRAVE, AGAIN, LAWQ, PLANW, TOOLQ, FORME, RULES, PEAK, CALM, DOIT, MAYI, HOWDAY, NOLOSS, PRICEY, LOYAL, CAMEBACK, SHAREQ, WINBACK, POPULAR, REGULAR, ANYONE, EXPORTS, AIMS);
const unknownWord = (w) => w.length > 2 && !/^\d/.test(w) && !FILLER.has(w) && !KNOWN.some((r) => { const m = r.exec(w); return m && m[0].trim().length >= w.length; });
/* « quel canal rapporte le plus ? » : sur place, à emporter, livraison, côte à côte. */
const ANYCHANNEL = M('(?:quels?|which|what|meilleure?s?|best|top|par|by|mes|my|les|the|chaque|each|achmn|ina|chaque) (?:\\S+ )?(?:canal|canaux|channels?)', '(?:اي|اشمن|افضل|احسن|حسب) (?:ال)?(?:قناه|قنوات)');
const BYBANK = M('(?:by|in|via|through|with) (?:a )?(?:bank|wire) transfers?|(?:par|en|b) virements? bancaires?', 'ب(?:ال)?تحويل(?: ال)?بنكي');
const BYCARD = M('(?:par|b|bla|en|with|by|via|avec|f) (?:la |l )?(?:carte|card|carta|tpe)(?: cb| bancaire| bleue)?(?= ?$| (?:ch7al|chhal|combien|how much|lyoum|lyouma|aujourd|today|et |w |ce |cette |had ))', 'ب(?:ال)?(?:كارط|كارت|بطاقه)');
const WHICHONE = M('^(?:et )?c (?:est|etait) (?:quel|quelle|lequel|laquelle)(?: (?:article|produit|plat|client|facture|piece|jour))?$|^which (?:one|item) (?:was|is) (?:it|that)$|^kan(?:t|et)? (?:ina|achmen|chmen|anhi)(?: \\w+)?$', '^(?:شمن|اشمن|اما|اي) (?:واحد|منتوج|سلعه)(?: كان| كانت)?$');
/* Les mots que rien n'explique : ni une date, ni un nom du commerce, ni un sujet, ni un mot de liaison. */
function strangers(c) {
  const said = new Set(['item', 'cat', 'person', 'supplier', 'ingredient', 'client'].flatMap((k) => (c[k]() || { said: [] }).said)), own = new Set(tokens(norm(c.W.name || '')));
  const t = c.rest, seen = new Uint8Array(t.length); for (const r of KNOWN) for (const m of t.matchAll(new RegExp(r.source, 'g'))) seen.fill(1, m.index, m.index + m[0].length);
  return tokens([...t].map((ch, i) => (seen[i] ? ' ' : ch)).join('')).filter((w) => !said.has(w) && !own.has(w) && !FILLER.has(w) && !(w[0] === 'و' && w.length > 2 && FILLER.has(w.slice(1))) && w.length > 2 && !/^\d/.test(w) && !(NUMBER[w] > 0) && !sense(w));
}

/* « Où est… », « ouvre… », « comment connecter l'imprimante » */
function howto(c) {
  const { say, has } = c, tillish = has('drawer') || say(M('caisse|till|tablette|tablet|ipad|kiwi pro|appareil|device|ecran cuisine|kitchen screen|app serveur|waiter app', 'الصندوق|الكيسا|الجهاز|شاشه المطبخ|طابليت'));
  { const x = counterHelp(c); if (x) return x; }
  return say(M('imprim\\w*|printer|print\\w*', 'طابعه|الطابعه|نطبع|اطبع|طباعه|البرانط|البرينط|برانط|امبريمونت')) ? 'printer' : say(M('code ?barres?|barcodes?|n?scan\\w*|douchette', 'باركود|الباركود|امسح|سكانر')) ? 'barcode' : say(M('hors ligne|hors connexion|offline|sans (?:internet|connexion|wifi|reseau)|bla (?:internet|connexion|wifi)|internet coupe\\w*|without internet', 'بلا انترنت|بدون انترنت|اوفلاين|بلا كونيكسيون')) ? 'offline'
    : say(M('rembours\\w*|refund\\w*|annuler une vente|cancel a sale|rendre l argent|trejje3 leflous', 'استرداد|نرجع الفلوس|ارجاع المبلغ')) ? 'refund' : say(M('entree ou sortie|sort\\w* (?:de l )?(?:argent|especes)|cash (?:in|out)|mettre (?:de la )?monnaie|nkherrej (?:l)?flous', 'اخراج نقد|ادخال نقد|نخرج الفلوس|نخرج فلوس')) ? 'cash_move'
    : has('points') ? 'loyalty' : say(M('divis\\w*|partag\\w*|separ\\w*|split|9sem|n9e?ss?e?m\\w*|addition en deux', 'نقسم|تقسيم|نقسمو')) ? 'split' : has('opening') && has('set') ? 'opening' : say(M('z|cloture\\w*|close (?:the )?(?:till|day|register)|fermer la caisse|nsedd? la caisse', 'الاغلاق اليومي|نسد الكيسا|اغلاق الصندوق|اغلق الصندوق')) ? 'closing' : say(M('importer?|import|excel|csv', 'استيراد|اكسيل')) ? 'import'
    : say(M('logo|ice|mentions? legales?|entete|en tete|receipt (?:text|header|details?)|(?:mon|le|sur le) (?:recu|ticket de caisse)', 'اللوغو|الشعار|وصل الصندوق')) && !has('sale', 'howmuch') ? 'receipt' : say(M('langue|language|lougha|llougha', 'اللغه|لغه')) ? 'language' : say(M('comptable|accountant|fiduciaire', 'محاسب\\S*|المحاسب|كونطابل\\S*')) && has('add', 'set', 'open', 'how') ? 'accountant'
    : tillish && say(M('connect\\w*|appair\\w*|pair\\w*|install\\w*|lancer|ouvr\\w*|open|start|nrekkeb|n7ell|nconnecti', 'اربط|نربط|ربط|اوصل|نوصل|نحل|افتح|نركب')) || has('drawer') ? 'till' : page(c);
}
function page(c) { const { has, say } = c; if (!(has('open', 'where', 'how', 'set', 'add', 'remove') || say(PAGEW))) return null; return say(M('transactions?|lmo3amalat', 'المعاملات|معاملات')) ? 'tickets' : say(REPORTW) ? 'reports' : has('cancel') ? 'cancelled' : has('stock') ? 'stock' : has('client') ? 'clients' : has('team') ? 'employee' : has('expense', 'bill') ? 'expense' : has('opening') ? 'opening' : has('points') ? 'loyalty' : say(M('rapports?|reports?', 'تقرير|التقارير|تقارير|رابور')) ? 'reports' : has('item') || say(TOMENU) ? 'price' : has('charge') ? 'charges' : say(M('reglages?|parametres?|settings?', 'الاعدادات|اعدادات')) ? 'settings' : null; }

const LASTS = M('tien\\w*|tiendr\\w*|dure\\w*|suffi\\w*|(?:how long|until when)(?: will| does| can)?|enough|last(?:s|ing)?|run out|y?kfi\\w*|kaykfi\\w*|ghaykfi\\w*|ykmel\\w*|(?:7ta|tal|7tal) ?(?:l )?(?:imta|fo9ach|fou9ach)', '(?:ي|ت|كي|كت|غي|غت)?كفي\\S*|(?:حتى|حتي|تال|حتال) ?(?:ل)?(?:امتى|ايمتى|امتي|ايمتي|فوقاش|متي)|يكمل\\S*'), BROUGHT = M('rapporte\\w*|gagne\\w*|ramene\\w*|(?:ca|en) fait combien|how much (?:did|was|is) (?:it|that)(?: make| bring)?|in money|en argent|dkhel\\w*|jab\\w* (?:lia|liya|lina)', 'دخل\\S*|جاب\\S*|ربح\\S*');
/* ── une suite : « et octobre ? », « et en carte ? », « pourquoi ? » ── */
const AIMED = (a) => (a.item !== 'all' ? { items: [a.item] } : a.category ? { category: a.category } : { items: ['all'] });
function forReal(n, a, held) {
  if (n !== 'item' || !a.item) return null; if (a.item === 'new') return { calls: [{ name: 'how_to', args: { topic: 'add_item' } }], conf: 0.9, strong: true };
  const to = (a.advice || a.target_margin) && held ? held.to : null, args = to > 0 ? { ...AIMED(a), new_price: to } : a.ingredient ? { ...(a.item === 'all' ? {} : AIMED(a)), ingredient: a.ingredient, ingredient_price: a.ingredient_price, percent: a.percent, add: a.add } : a.target_margin_pct != null ? { ...AIMED(a), target_margin_pct: a.target_margin_pct } : a.price != null || a.percent != null || a.add != null ? { ...AIMED(a), new_price: a.price, percent: a.percent, add: a.add } : null;
  return args && { calls: [{ name: 'change', args: Object.fromEntries(Object.entries({ kind: 'price', ...args }).filter(([, v]) => v != null)) }], conf: 0.9, strong: true };
}
const MUSTI = M('(?:dois|doit|devons|faut) (?:je|on|il|nous)|(?:est ce que )?(?:je|on) (?:dois|doit)|il faut|oblig\\w*|(?:do|must|should) i|have to|(?:wach|wash) (?:khass\\w*|lazem|darouri)', '(?:واش|هل) (?:خاصني|لازم|ضروري|يجب)'), STAFFW = M('(?:serveu\\w*|employ\\w*|salari\\w*|personnel|equipe|caissi\\w*|cuisini\\w*|vendeu\\w*|livreu\\w*|staff|workers?|waiters?|khddam\\w*|serbay\\w*)', '(?:ال)?(?:خدامه|خدامين|موظف\\S*|عمال|مستخدمين)');
const BUYSWHAT = M('(?:elle|il|she|he|hiya|howa) (?:achete|prend|commande|aime|buys?|orders?|likes?|takes?|katchri|kaychri|katakhod|kayakhod)(?: quoi| what|.{0,8})?|(?:qu est ce qu|what does|what do|chno|chnou|achno) ?(?:elle|il|she|he|hiya|howa)? ?(?:achete|prend|commande|buy|order|like|katchri|kaychri)', '(?:شنو|اش|ماذا) (?:كتشري|كيشري|تشتري|يشتري|كتاخد|كياخد)'), TELLTHEM = M('(?:rappel\\w*|relanc\\w*|previen\\w*|ecri\\w*|envoi\\w*|remind|message|text|write|sift|sayft|fekker\\w*|3eyyet)(?: |-)?(?:les?|leur|lui|la|to)?(?: (?:them|him|her|lihom|lih|liha|tous|toutes|all|un message|msg|message))?', '(?:فكر|صيفط|ذكر|راسل)\\S*(?: ليهم| ليه| ليها| لهم)?');
/* « la journée d'hier » : hier, pas aujourd'hui. « et la semaine d'avant ? » après « depuis lundi » : la dernière, pas l'avant-dernière. */
const DAYOF = /(?:journee|soiree|day) (?:d |de |du |of )|نهار (?:ديال )?(?:البارح|امس)/, BEFORE = /semaine d avant|week before(?! last)|simana li 9bel|السيمانه اللي قبل/;
function nearer(found, s, prev, today) {
  let L = found; if (L.length > 1 && DAYOF.test(s) && L.some((x) => x.key === 'today')) L = L.filter((x) => x.key !== 'today');
  const last = prev && prev.calls && prev.calls[prev.calls.length - 1], p = ((last && last.args) || {}).period || '', monday = new Date(Date.parse(today + 'T00:00:00Z') - ((new Date(today + 'T12:00:00Z').getUTCDay() + 6) % 7) * 864e5).toISOString().slice(0, 10);
  if (BEFORE.test(s) && (/^(?:this_week|today|yesterday)$/.test(p) || (/^20\d\d-/.test(p) && p.slice(0, 10) >= monday))) L = L.map((x) => (x.earlier ? { ...x, key: 'last_week', earlier: false } : x)); return L;
}
const WINS = M('rapport\\w*|gagn\\w*|gain\\w*|benef\\w*|bring\\w*|earn\\w*|make|profits?|[a-z]{0,4}rbe?7\\w*|zayd\\w*|y?dd?kh[eo]?l\\w*|yjib\\w*', '\\S{0,3}ربح\\S*|\\S{0,2}يجلب|\\S{0,2}يدخل\\S*|\\S{0,2}يجيب\\S*|زايد\\S*'), FEWER = M('moins|baiss\\w*|diminu\\w*|part(?:ent|ir|iront|aient)|s en vont|fui\\w*|less|fewer|drops?|leav\\w*|na9s\\w*|n9es\\w*|9ell|ymchiw|mchaw|yhrbou', '\\S{0,3}خسر\\S*|اقل|قل|\\S{0,2}نقص\\S*|يمشيو|مشاو|يهربو|\\S{0,2}غادر\\S*');
function followUp(c) {
  const { prev, P, has, say, rest, W, periods, dh, any, pc, iff } = c; if (!prev || !prev.calls || !prev.calls.length) return null;
  const last = prev.calls[prev.calls.length - 1], a = last.args || {}, n = last.name, bare = strangers(c).length === 0, put = (args, focus = prev.focus, conf = 0.88) => ({ calls: [{ name: n, args: Object.fromEntries(Object.entries({ ...a, ...args }).filter(([, v]) => v != null)) }], ...(focus && focus !== 'sure' ? { focus } : {}), conf });
  const it = c.item(), who = c.person(), cat = c.cat(), cl = c.client(), cmp = has('compare') || say(M('mieux|better|plus que|more than|7sen|a7san', 'حسن|احسن|افضل'));
  const sure = (calls, focus) => ({ calls, focus, conf: 0.9, strong: true }), stay = !P && !it;
  { const x = decideNext(c, daysSaid(c.s0, c.ps.map(wdOf))); if (x) return x; }
  if (bare) { const x = owingNext(c, last, put); if (x) return { ...x, strong: true }; }
  { const x = onward(c, last, prev, put, sure) || thread(c, prev, sure); if (x) return x; }
  if (n === 'item' && a.item !== 'all' && !it) { const x = pricingOf(c, (name, { free, ...args }, focus, conf) => ({ calls: [{ name, args: Object.fromEntries(Object.entries(args).filter(([, v]) => v != null)) }], ...(focus ? { focus } : {}), conf }), { it, before: a.item, pa: a, held: prev.held }); if (x) return { ...x, strong: true }; }
  /* La personne ou les gens que la réponse d'avant montrait : « elle achète quoi ? », « rappelle-les ». */
  if (n === 'customers' && !it && !c.client() && !who) {
    if (prev.held && prev.held.who && say(BUYSWHAT)) return sure([{ name: 'customers', args: { what: 'buys', name: prev.held.who } }]);
    /* « écris-lui » : à la personne montrée. */
    if (a.what !== 'debts' && prev.held && prev.held.who && prev.held.as === 'client' && say(TELLTHEM)) return sure([{ name: 'message', args: { kind: 'client', to: prev.held.who } }]);
    if (a.what === 'debts' && say(TELLTHEM)) return sure([{ name: 'message', args: { kind: 'debt', ...(a.name ? { to: a.name } : {}) } }]);
  }
  if (n === 'stock' && a.item && !it && !P && has('size') && !c.size && !has('sale', 'order')) return sure([{ name: 'stock', args: { item: a.item } }]);
  if (n === 'why_changed' && say(AGAIN)) return sure([{ name: 'stock', args: { what: 'order' } }], 'prevent');
  if (n === 'cancellations' && stay && (say(GRAVE) || has('theft'))) return sure([last], 'serious');
  if (n === 'team' && stay && say(LAWQ)) return sure([{ name: 'tax_rule', args: { topics: ['overtime'] } }, last], 'law');
  /* « et ça me rapporte combien ? » après un prix à augmenter : ce prix-là, pas les plats à retirer. « et si je vends moins ? » : ce qu'il supporte. */
  if (n === 'menu_review' && stay && (has('howmuch', 'cost', 'profit', 'loss') || iff)) {
    const down = has('loss') || say(FEWER), priced = a.what === 'reprice'; if (iff && down && !priced && !has('howmuch', 'loss')) return null;
    return { ...sure([last], !down && (priced || a.what === 'push' || say(BROUGHT) || say(WINS)) ? 'gain' : 'loss'), heard: String(c.s0).split(' ').filter((w) => WINS.test(` ${w} `) || FEWER.test(` ${w} `)) };
  }
  if (n === 'goal' && stay && (c.flags.perDay || has('day'))) return sure([last], 'per_day');
  if (n === 'stock' && stay && has('loss')) return sure([last], 'loss');
  /* « ça tient jusqu'à quand ? », « et ça m'a rapporté combien ? » : la réponse d'avant le dit, on la redonne avec ce chiffre devant. */
  if (n === 'stock' && !it && say(LASTS) && !dh.length) return sure([{ name: n, args: { ...a, size: undefined } }], prev.focus && prev.focus !== 'sure' ? prev.focus : undefined);
  if (n === 'sales' && stay && a.item && say(BROUGHT) && !who && !cat && !dh.length) return sure([last], prev.focus || undefined);
  if ((n === 'stock' || n === 'sales') && c.size && !it && !cat && !who && (a.item || a.category || a.size) && !has('price', 'cost', 'margin')) return { ...put({ size: c.size, ...(P && n === 'sales' ? { period: P } : {}), by: undefined }), strong: true };
  /* « et par vendeur ? », « by hour? » : les mêmes ventes, découpées autrement. Un seul jour ne se découpe pas en jours : c'est le mois, le trimestre ou l'année. */
  if (n === 'sales' && c.group && c.group !== a.by && !it && !who && !cat && !has('why', 'cost', 'profit', 'stock')) return { ...put({ by: c.group, ...(P ? { period: P } : {}), ...(/^(?:today|yesterday|last_\w+day|\d{4}-\d{2}-\d{2})$/.test(P || a.period || 'today') ? { period: { day: 'this_month', weekday: 'last_90_days', week: 'last_90_days', month: 'this_year' }[c.group] || P || a.period } : c.group === 'month' && !P && /^(?:this|last)_(?:month|week)$|^\d{4}-\d{2}$/.test(a.period || '') ? { period: 'this_year' } : {}), compare: undefined, order: undefined, limit: undefined, ...(c.group === 'item' ? { item: undefined } : {}) }, null), strong: true };
  if (n === 'sales' && c.hours && stay && !who && !cat && bare && (topic(c) || {}).focus !== 'day_parts') return { ...put({ hours: c.hours, by: a.by === 'hour' ? undefined : a.by }), strong: true };
  if (n === 'supplier_prices' && stay && has('cost', 'howmuch', 'loss')) return sure([last], 'cost');
  if (n === 'profit' && has('expense') && !P && !/^(?:fixed|draw)$/.test((topic(c) || {}).focus || '')) return sure([{ name: 'expenses', args: { period: a.period } }], 'biggest');
  if (n === 'team' && has('who') && has('best', 'worst', 'howmuch') && !has('sale')) return sure([{ name: 'team', args: { period: P || a.period } }], 'most_hours');
  if ((n === 'sales' || n === 'why_changed') && has('why') && !it) return sure([{ name: 'why_changed', args: { period: P || lastOne(a.period) || 'yesterday' } }]);
  if (tokens(rest).filter((w) => !FILLER.has(w)).length < 5 && say(DOIT) && !P && !it && !dh.length && !pc.length) return forReal(n, a, prev.held);
  if (!bare) return null;
  const cup = it || (say(SENSECAFE) ? c.coffee() : null), shelf = c.shelf(), whole = shelf && shelf.full && !(it && it.full) ? shelf.names[0] : null, amount = dh[0] ?? any[0], down = has('lower') || pc.length && pc[0].neg, away = has('sale', 'did', 'howmuch', 'why', 'stock', 'profit') && !say(M('make it|rather|instead|plutot|non|no', 'لا|بدل'));
  /* « ajoute une dépense de 300 dh » juste après un prix : 300 n'est pas le nouveau prix. Une phrase qui parle d'autre chose est une autre demande. */
  const other = has(...NOTPRICE.filter((k) => n !== 'item' || !/^(?:margin|left|ht|ttc)$/.test(k)));
  /* Une supposition se précise : un autre article, un autre rayon, un autre ingrédient, un autre chiffre. */
  if (n === 'item' && !P && (a.price != null || a.percent != null || a.add != null || a.ingredient) && !away && !other) {
    const x = {}, ing = a.ingredient ? c.ingredient() : null;
    if (ing) Object.assign(x, { ingredient: ing.names[0], ...(a.item === 'all' ? {} : { item: 'all' }), ...(a.ingredient_price != null && amount == null && !pc.length ? { ingredient_price: undefined } : {}) }); else if (whole && !a.ingredient) Object.assign(x, { item: 'all', category: whole }); else if (cup) Object.assign(x, a.ingredient ? { item: cup.names[0] } : { item: cup.full || cup.names.length === 1 ? cup.names[0] : common(cup), category: undefined });
    if (pc.length) Object.assign(x, { percent: down || !has('up') && a.percent < 0 ? -pc[0].v : pc[0].v, add: undefined, price: undefined, ingredient_price: undefined }); else if (amount != null) Object.assign(x, a.add != null && !say(TO_N) ? { add: (down || !has('up') && a.add < 0 ? -1 : 1) * amount } : { [a.ingredient ? 'ingredient_price' : 'price']: amount, percent: undefined, add: undefined });
    if (Object.keys(x).length) return { ...put(x), strong: true };
  }
  if (n === 'change' && /^(?:expense|pay|owe)$/.test(a.kind) && a.amount == null && !P && !it && !pc.length && amount > 0) return { ...put({ amount }), strong: true };
  /* « De combien de pour cent ? » « 15 » */
  if (n === 'change' && a.kind === 'promo' && !P && !it && !pc.length && amount >= 1 && amount <= 90) return { ...put({ percent: amount }), strong: true };
  if (n === 'change' && /^(?:price|promo|hide|show)$/.test(a.kind) && !P && !away && !other) {
    const x = {}, to = amount, money = /price|promo/.test(a.kind); if (whole) Object.assign(x, { category: whole, items: undefined }); else if (cup) Object.assign(x, { items: cup.full ? cup.names.slice(0, 1) : cup.names.slice(0, 12), category: undefined });
    if (money && pc.length) Object.assign(x, { percent: (has('lower') || pc[0].neg || !has('up') && a.percent < 0) && a.kind !== 'promo' ? -pc[0].v : pc[0].v, add: undefined, new_price: undefined }); else if (money && to != null && a.kind === 'price') Object.assign(x, a.add != null && !say(TO_N) ? { add: (has('lower') || !has('up') && a.add < 0 ? -1 : 1) * to } : { new_price: to, add: undefined, percent: undefined });
    if (Object.keys(x).length) return { ...put(x), strong: true };
  }
  const slot = it || (n === 'sales' ? cup : null) || who || cat || cl || P || has('cash', 'card') || channelOf(c) || pc.length || dh.length; if (!slot) return null;
  if (cmp && n === 'sales' && periods.length > 1) return put({ compare: undefined, ...compareOf(c) });
  if (P && cmp && n === 'sales') return put({ compare: periods[0].year && P === 'last_year' ? 'last_year' : P === a.period || sameDay(P, a.period, W.today) ? 'previous' : P });
  if (P && ahead(P, W.today) && (n === 'sales' || n === 'why_changed')) return { calls: [{ name: 'forecast', args: { period: P } }], conf: 0.88 };
  if (P && periods[0].year && P === 'last_year' && n === 'sales' && a.period && !/year|^\d{4}$/.test(a.period)) return put({ compare: 'last_year' });
  if (n === 'sales' && has('best', 'worst', 'why', 'units', 'ticket', 'avg', 'discount', 'refund')) return null;
  /* « combien hier » après « quel jour fermer ? » : un seul jour ne se découpe plus en jours de la semaine. */
  if (n === 'sales' && P && /^(?:today|yesterday|last_\w+day|\d{4}-\d{2}-\d{2})$/.test(P) && /^(?:weekday|day|week|month)$/.test(a.by || '') && !cup && !cat && !who) return put({ period: P, by: undefined, compare: undefined, order: undefined }, null);
  /* « combien hier ? » après un classement : le total du jour, pas le même classement. */
  if (n === 'sales' && P && has('howmuch') && a.by && !cup && !cat && !who && !has('cash', 'card') && !channelOf(c)) return put({ period: P, by: undefined, order: undefined, compare: undefined, limit: undefined }, null);
  if (n === 'sales') { const x = {}; if (P) { x.period = P; x.compare = undefined; } if (cup) Object.assign(x, { item: cup.full || cup.names.length === 1 ? cup.names[0] : common(cup), category: undefined, by: undefined, order: undefined }); else if (cat) Object.assign(x, { category: cat.names[0], item: undefined, by: undefined, order: undefined }); else if (who) Object.assign(x, { seller: who.names[0], by: undefined }); const ch = channelOf(c); if (ch) { x.channel = ch; if (a.by === 'channel') x.by = undefined; } if (has('cash', 'card')) return put({ ...x, by: 'method' }, has('card') ? 'card' : 'cash'); return put(x); }
  if (n === 'item') { if (it) return put({ item: it.names[0] }); if (dh.length) return put({ price: dh[0], percent: undefined, add: undefined }); if (pc.length) return put({ percent: down ? -pc[0].v : pc[0].v, price: undefined, add: undefined }); }
  if (n === 'salary' && dh.length) return put({ net: dh[0], gross: undefined });
  if ((n === 'team' || n === 'salary' || n === 'file') && who) return put({ person: who.names[0], ...(P ? { period: P } : {}) });
  if (n === 'stock' && (it || c.ingredient())) return put({ item: (c.ingredient() || it).names[0], what: undefined });
  if (n === 'customers' && cl) return put({ name: cl.names[0], what: undefined });
  /* « et février ? » après les échéances : le prochain février. */
  if (P && n === 'taxes' && a.what === 'dates') return put({ period: /^\d{4}-\d{2}$/.test(P) && P < W.today.slice(0, 7) && !/\b20\d\d\b/.test(c.s0) ? `${+P.slice(0, 4) + 1}${P.slice(4)}` : P });
  if (P && ['why_changed', 'expenses', 'profit', 'team', 'cancellations', 'taxes', 'forecast', 'file'].includes(n)) return put({ period: P }, n === 'taxes' ? undefined : prev.focus);
  if (P && n === 'goal') return put({ month: monthOf(P, W.today) });
  return null;
}

/* Deux demandes en une phrase : « hier j'ai fait combien et quel plat est sorti le plus ? » */
const SPLIT = /(?: |^)(?:et(?= (?:quels?|quelles?|combien|qui|pourquoi|expliqu\w*|dis|donne|montre|est ce|comment|ou|aussi|je dois|si))|and(?= (?:what|how|who|why|tell|which|when|also|is|should|do|give|show|explain))|w(?=(?: |)(?:ch7al|chhal|chno|chkoun|3lach|wach|kifach|fin))|o(?= (?:ch7al|chno|chkoun|3lach|wach))|و(?= ?(?:شحال|شنو|شكون|علاش|واش|كم|ما|من|لماذا|كيف|فين))|puis|then|ensuite)(?: |(?=[\u0621-\u064a]))|(?<=\S) \?(?= \S)/;
const ASKS = M('combien|cb|quels?|quelles?|qui|pourquoi|expliqu\\w*|dis|donne|montre|comment|est ce|dois|what|how|who|why|tell|which|when|is|should|do|give|show|explain|ch7al|chhal|chno|chkoun|3lach|wach|kifach|fin|3tini', 'شحال|شنو|شكون|علاش|واش|كم|ما|من|لماذا|كيف|فين|عطيني|وريني|قولي');
const same = (a, b) => JSON.stringify([a.name, a.args]) === JSON.stringify([b.name, b.args]);

/* « والشهر الماضي؟ », « والقهوة؟ », « wlbare7 ? » : en arabe et en darija, « et » est collé au mot. On le détache au début de la
 * phrase, sauf quand le « و » appartient au mot (وقت، وصل، ورقه…) ou à un nom de la boutique (وفاء، وليد). */
const OWNWAW = /^(?:و(?:اش|ا?خا|اخ\S*|الو|الد\S*|احد\S*|حد\S*|اجد\S*|اجب\S*|يلا|ايلا|الا|علي|عليك\S*|قت\S*|قف\S*|قع\S*|قيع\S*|ري\S*|رين\S*|رق\S*|رش\S*|رد\S*|زن\S*|زع\S*|زي\S*|صل\S*|صف\S*|صول\S*|صي\S*|ضع\S*|ضح\S*|ضعي\S*|جب\S*|جد\S*|جه\S*|سط|لد|لاد|لايه|لا|لات|لي|لينا|ين|فر\S*|فق|في|كال\S*|كيل\S*|ظف\S*|ظيف\S*|ثيق\S*|داع\S*|هب\S*|ش|شنو|شحال|كم|ما|من|كيف|كيفاش|علاش|فين|شكون|هل|لماذا)|w(?:ld|lad|lid|lah|li|la))$/;
function unglue(s, W) {
  const m = /^(?:و(?=[\u0621-\u064a]{3,})|w(?=l[a-z0-9]{3,}|ghd+a|simana|ch7al|chno|chkoun))[^\s?,]+/.exec(s); if (!m || OWNWAW.test(m[0])) return s;
  const w = m[0]; for (const L of [W.items, W.cats, W.ingredients, W.team, W.suppliers, W.clients, W.debtors]) for (const n of L || []) if (tokens(norm(n)).includes(w)) return s;
  return `${s[0]} ${s.slice(1)}`;
}
/* « vérifie la marge de Robe Lina » nomme une chose (2), « vérifie mes impayés » un sujet (1), « vérifie » rien du tout (0). */
const TOPICS = ['sale', 'stock', 'margin', 'profit', 'debt', 'vat', 'tax', 'cnss', 'salary', 'expense', 'bill', 'price', 'client', 'supplier', 'ticket', 'team', 'drawer', 'points', 'declare', 'late', 'payslip'];
const aboutWhat = (c) => (c.item() || c.client() || c.supplier() || c.person() || c.ingredient() ? 2 : c.has(...TOPICS) ? 1 : 0);
/* Un mot écrit comme il faut, ou qui est dans un nom de la boutique, garde son orthographe. */
const owns = new WeakMap(), spelled = (W) => { let own = owns.get(W); if (!own) { own = new Set(); for (const L of Object.values(lists(W))) for (const n of L) for (const w of tokens(norm(n))) own.add(w); owns.set(W, own); } return (w) => own.has(w) || !unknownWord(w) || !!sense(w); };
/* La phrase telle qu'elle sera lue : tailles, orthographe, mots du métier, politesses en moins. */
export const readAs = (raw, W, prev = null, as = spell) => plainly(trade(tidy(slips(respell(elide(unglue(as(split2((as === spell ? spellings : (x) => x)(hazy(norm(markSizes(spokenSize(raw, W), W))), (w) => !unknownWord(w)), W.items || [], norm, (w) => !unknownWord(w)), spelled(W)), W), spelled(W)), spelled(W)), spelled(W))), lists(W).suppliers), (t) => aboutWhat(open(pad(t), W, null, raw)), !!prev);
/* Une note ou un prix dits en trois mots (read/jot.mjs) : seulement quand aucune règle plus précise n'y a vu une fiche. D'accord avec elle, ils la rendent sûre. */
const GO = (name, /** @type {any} */ { free, ...args } = {}, focus, conf = 0.9, more) => ({ ...(free ? { free: true } : {}), calls: [{ name, args: Object.fromEntries(Object.entries(args).filter(([, v]) => v != null && v !== '')) }], ...(focus ? { focus } : {}), conf, ...(more || {}) });
function noted2(own, c) {
  const note = own && own.calls && own.calls.length === 1 && own.calls[0].name === 'change' && own.calls[0].args.kind === 'note';
  if (own && !note && (own.reply || own.compose || own.decided || own.strong)) return own; const k = own && own.calls && own.calls[0]; if (k && /^(?:how_to|message|memory|file)$/.test(k.name) && !(k.name === 'how_to' && c.any.length && /^(?:today|yesterday)$/.test(c.P || ''))) return own;
  const j = jotted(c, GO, expenseOf) || repriced(c, GO); if (!j) return own; if (!k || k.name !== 'change') return j; const a = k.args, b = j.calls[0].args; if (a.kind === 'note' && b.kind === 'expense') return j;
  /* « 70 d'essence pour aller à Derb Omar » : le trajet explique la dépense, il ne nomme personne */
  if (b.kind === 'expense' && !b.supplier && c.supplier()) return { ...j, decided: true };
  return a.kind === b.kind && (a.amount ?? null) === (b.amount ?? null) && (a.new_price ?? null) === (b.new_price ?? null) && own.calls.length === 1 ? { ...own, free: true, exact: true, conf: Math.max(own.conf, 0.9) } : own;
}
function reading(text, W, prev, { screen = 'fr' } = {}, seen = {}) {
  const typed = String(text || '').trim(), raw = uncall(typed, lists(W).team), s = readAs(raw, W, prev), said = tongue(respelt(raw) || respelled(raw) ? readAs(raw, W, prev, (t) => t) : s, screen === 'ar' ? 'ar' : screen, prev && prev.lang), lang = prev && prev.lang && tokens(s).length < 4 && !speaks(s, said) && (mute(s) || /[\u0600-\u06ff]/.test(s) === /ar|dj/.test(prev.lang)) ? prev.lang : said, base = { text: typed, lang, calls: [], sure: false };
  if (!s) return { ...base, reply: 'empty', sure: true, conf: 1 };
  /* La phrase d'un de nos boutons : elle fait ce que fait le bouton. */
  const known = pressed(raw, prev); if (known) return { ...base, calls: [known], focus: null, sure: true, conf: 0.99 };
  const c = open(pad(s), W, prev, raw), left0 = strip(c.rest.replace(new RegExp(HELLO.source, 'g'), ' ').replace(new RegExp(THANKS.source, 'g'), ' '));
  /* « non, 120 » après une dépense de 150 : la même fiche, corrigée. */
  const fixed = correction(c, prev) || prev && again(c, (prev.calls || [])[0]); if (fixed) return { ...base, calls: [fixed], focus: null, sure: true, conf: 0.95 };
  /* Bonjour, merci : seulement quand il n'y a rien d'autre. */
  const self = (t) => WHOAMI.test(t) || asksMemory(t);
  const doit = !!prev && DOIT.test(c.rest), talk = (r) => !doit && tokens(c.rest).every((w) => r.test(w) || FILLER.has(w) || w.length < 3) && !c.P && !/\d/.test(s);
  if (MERCI.test(s) && !doit && tokens(c.rest).every((w) => HELLO.test(w) || THANKS.test(w) || FILLER.has(w) || w.length < 3) && !self(s) && !c.P && !(prev && EMPTY.test(s) && s.split(' ').length < 2)) return { ...base, reply: 'thanks', sure: true, conf: 0.95 };
  if (HELLO.test(s) && talk(HELLO) && !self(s)) return { ...base, reply: 'hello', sure: true, conf: 0.97 };
  if (THANKS.test(s) && talk(THANKS) && !/how much/.test(s) && !/^(?:wach|wash|واش|هل|is|est ce)(?= )/.test(s) && !self(s) && !(prev && EMPTY.test(s) && s.split(' ').length < 2)) return { ...base, reply: 'thanks', sure: true, conf: 0.95 };

  /* deux ordres dans un message : deux fiches (read/atonce.mjs) */
  const alone1 = (seg) => topic(open(pad(seg), W, null, seg)), two = orders(s, alone1); if (two) { seen.c = c; return { ...base, ...two, sure: true }; }
  const follow = followUp(c), own = noted2(topic(c), c), et = EMPTY.test(pad(s).slice(0, 14)) || short(c); let best = own;
  /* Une suite l'emporte quand elle ne peut parler que de la réponse d'avant, ou quand la phrase n'a pas de sujet à elle. */
  /* « mon meilleur jour de la semaine ? » est entière : elle ne reprend rien à la réponse d'avant */
  if (own && (own.focus === 'weekday' || /^(?:best|worst)$/.test(own.focus || '') && own.calls.length === 1 && own.calls[0].args.by === 'day') && !EMPTY.test(pad(s).slice(0, 14))) best = own;
  else if (follow && (follow.strong || !own || (!own.reply && own.conf < 0.86))) best = follow;
  else if (own && et) best = carry(own, c);
  /* lue dans cette phrase seule, sans rien prendre à la réponse d'avant */
  seen.c = c; seen.alone = !!best && (!prev || best === own);
  if (best && !best.whole && !best.reply && SPLIT.test(pad(s))) {
    const parts = pad(s).split(SPLIT).map((x) => x && x.trim()).filter((x) => x && x.split(' ').length > 1); if (parts.length === 2) {
      const a = topic(open(pad(parts[0]), W, prev, raw)), c2 = open(pad(parts[1]), W, null, raw); let b = topic(c2);
      if (a && b && ASKS.test(pad(parts[1])) && a.calls.length && b.calls.length && a.conf >= 0.6 && b.conf >= 0.6) {
        const pa = a.calls[0].args, k = b.calls[0]; if (!c2.P && pa.period && k.name === 'sales' && !ahead(pa.period, W.today)) k.args.period = pa.period; if (k.name === 'why_changed' && !c2.P) k.args.period = lastOne(pa.period) || k.args.period;
        const calls = [...a.calls, ...b.calls].filter((x, i, l) => l.findIndex((y) => same(x, y)) === i); if (calls.length > 1) best = { calls: calls.slice(0, 3), focus: null, focuses: [...a.calls.map(() => a.focus || null), ...b.calls.map(() => b.focus || null)], conf: Math.min(a.conf, b.conf) };
      }
    }
  }
  if (!(best && best.decided)) best = arrange(best, c);
  /* « les œufs et le lait » : la même recherche, une fois par nom */
  best = duel(best, c, (seg) => open(pad(seg), W, null, seg)) || each(best, c, (seg) => open(pad(seg), W, null, seg));
  if (best && !(best.calls || [])[1]) best = questions(best, s, (seg) => { const d = open(pad(seg), W, null, seg), r = topic(d); return r && { ...r, dated: !!d.P, odd: strangers(d).length }; });
  best = aside(dropped(gaps(best, c, prev), c, prev), c, prev);
  if (specificRequest(best, c)) best = { ...best, conf: 0.5, exact: undefined, strong: undefined };
  const gone = best && !best.reply && !best.focus && best.calls.length === 1 && /^(?:sales|expenses)$/.test(best.calls[0].name) && noSuchDay(c.s0, W.today); if (gone) best = { ...best, focus: 'no_such_day', about: gone };
  /* « ch7al b3na mn 9h w ch7al b la carte » : la même heure pour les deux moitiés */
  if (best && c.hours && (best.calls || []).length === 2 && best.calls.every((x) => x.name === 'sales' && !x.args.hours) && best.calls.some((x) => x.args.by === 'method') && best.calls[0].args.period === best.calls[1].args.period) best = { ...best, calls: best.calls.map((x) => ({ ...x, args: { ...x.args, hours: c.hours } })) };
  const odd = strangers(c).filter((w) => !(best && best.heard || []).includes(w)), missed = best && best.decided ? [] : unheard(best, c).filter((w) => !(best && (best.duel && (w === 'compare' || w === 'mot:margin' && /^(?:kept|margin)$/.test(best.duel)) || best.exact && best.focus === 'margin' && w === 'mot:margin' || (best.heard || []).includes(w) || w === 'mot:add' && best.calls.every((x) => x.name === 'sales') && c.has('howmuch')))); void left0;
  if (!best) return { ...base, conf: 0, odd };
  if (missed.length) best = { ...best, conf: Math.min(best.conf, 0.6) };
  seen.conf = best.conf;
  const conf = Math.max(0, best.conf - (best.reply || best.free || best.strong ? 0 : Math.min(0.45, odd.length * 0.13))), tip = advice(c.s0, best), deep = tip || !best.reply && !best.strong && thinks(c, best, odd);
  /* un mot de la question que rien n'emploie : la réponse serait peut-être juste, l'IA tranche (read/same.mjs) */
  const loose = weighty(best, odd, skeleton, c.raw).filter((w) => !(best.calls[0].name === 'team' && !(W.team || []).length));
  if (tip) return { ...base, conf: Math.min(conf, 0.4), deep: true, advice: true, ...(odd.length ? { odd } : {}) };
  return { ...base, ...best, calls: best.calls || [], conf: Math.round(conf * 100) / 100, sure: conf >= 0.7 && !best.compose && !deep && !loose.length, ...(deep ? { deep } : {}), ...(odd.length ? { odd } : {}), ...(missed.length ? { missed } : {}), ...(loose.length ? { loose } : {}) };
}
/* La lecture des règles, seule. */
export const rules = (text, W, prev = null, o) => reading(text, W, prev, o);
/* [assurance de la règle au plus, vraisemblance qu'il lui faut, assurance de la seconde lecture]. Une règle écrite pour une tournure
 * précise (0,87 et plus) ne se met en doute que face à un avis net ; une règle générale (moins de 0,78) doit être appuyée. Mesuré sur
 * le tiers témoin : près de la moitié des mauvaises lectures arrêtées, moins de deux bonnes sur cent envoyées à l'IA. */
export const DOUBT = [[0.78, 0.5, 0], [0.87, 0.1, 0], [9, 0.01, 0.6]];
/* Les règles, puis la seconde lecture (read/second.mjs). Elle n'a que deux droits : douter tout haut d'une lecture qui ne ressemble
 * à rien de connu, et confirmer une lecture qu'un seul mot inconnu retenait. Elle ne choisit jamais la réponse à leur place. */
export function understand(text, W, prev = null, o) {
  /* « hors loyer », « de plus de 1 000 » : la phrase se lit sans eux, puis la recherche les reçoit (read/apart.mjs). */
  const cut = apart(norm(text), W); if (cut) { const r = cut.rest ? entire(spentRest(cut), W, prev, o) : { conf: 0, calls: [] }, k = hold(r, cut, prev, W), full = entire(text, W, prev, o); return k ? { ...k, lang: full.lang } : kept(full, cut); }
  return entire(text, W, prev, o);
}
/* « les factures à payer avant fin décembre et combien on doit pour le crédit du frigo » : la phrase toute faite sur le crédit ne répond qu'à
 * la seconde moitié. Quand l'autre se lit seule, elle part avec ; quand elle parle du commerce sans se lire, l'IA prend le tout. */
const AND2 = /(?<=\S) (?:et|and|plus|puis|w|o|ou) (?=\S+ \S+)|(?<=\S+ \S+) (?=و[\u0621-\u064a]{2,} \S+)/g, TOLD = /^(?:loan|bank|source|others|outside|offbooks|file_taxes|codes)$/;
function halves(r, c, text, W, o) {
  if (!r.reply || !r.sure || !TOLD.test(r.reply) || (r.calls || []).length) return r;
  const s = norm(text); for (const m of s.matchAll(AND2)) { const L = [s.slice(0, m.index), s.slice(m.index + m[0].length)].map((x) => ({ x, r: weigh(x, W, null, o, {}) })), i = L.findIndex((y) => y.r.reply === r.reply); if (i < 0) continue;
    const y = L[1 - i]; if (y.r.sure && (y.r.calls || []).length && !y.r.reply && y.r.conf >= 0.8) return { ...r, calls: y.r.calls, focus: y.r.focus, focuses: y.r.focuses, about: y.r.about, amount: y.r.amount };
    if (['sale', 'expense', 'bill', 'stock', 'profit', 'debt', 'salary', 'vat', 'supplier'].some((k) => WORDS[k].test(` ${y.x} `)) || /(?<![a-z])cheques?(?![a-z])|شيك/.test(y.x)) return { ...r, sure: false, conf: 0.5, strict: 'half' }; }
  return r;
}
function entire(text, W, prev, o) { const seen = {}, r0 = halves(unmet(fit(inThose(inUnits(weigh(text, W, prev, o, seen), seen.c), seen.c, prev), seen.c, strangers), seen.c, prev, text), seen.c, text, W, o), why = strict(r0, seen.c, prev), r = why ? { ...r0, sure: false, exact: undefined, conf: Math.min(r0.conf, 0.5), strict: why } : r0; return seen.c ? { ...r, saw: { periods: seen.c.ps, margin: seen.c.has('margin'), ...(typeof seen.c.hours === 'string' ? { hours: seen.c.hours } : {}), year: seen.c.periods.some((p) => p.year) || YEARSAID.test(seen.c.s0), said: seen.c.s0, ...alone('who', seen.c.person()), ...alone('client', seen.c.client()), ...alone('item', seen.c.item()) } } : r; }
/* saw : ce que la phrase a dit en toutes lettres, pour reconnaître ce que l'IA y ajoute (read/both.mjs) et ce qu'elle oublie (read/mend.mjs). Un nom : quand il n'y en a qu'un. */
const alone = (key, x) => (x && x.names && x.names.length === 1 ? { [key]: x.names[0] } : {});
const YEARSAID = M('ans?|annees?|years?|l?3am|202\\d', 'عام|العام|سنه|السنه');
function weigh(text, W, prev, o, seen) {
  const r = reading(text, W, prev, o, seen); if (seen.c && !r.sure && !(r.calls || []).length && !prev) return { ...r, maybe: second(seen.c).top.filter(([, v]) => v >= 0.2).map(([k]) => k).slice(0, 2) };
  if (!seen.c || !seen.alone || r.reply || r.strong || r.exact || r.compose || !r.calls || r.calls.length !== 1) return r;
  if (r.sure && evident(r, seen.c, r.odd)) return { ...r, exact: true };
  /* en pleine conversation : seulement une phrase qui se lirait pareil toute seule, sinon la seconde lecture ignore de quoi on parle */
  if (prev && r.sure) { const solo = reading(text, W, null, o); if (!solo.sure || (solo.calls || []).length !== 1 || !same(solo.calls[0], r.calls[0])) return r; }
  const h = second(seen.c), kind = r.calls[0].name, p = /^tax/.test(kind) ? h.of('tax_rule') + h.of('taxes') : h.of(kind); if (p == null) return r;   // « ma TVA d'octobre » chez qui n'en facture pas, une vieille facture : la même question, la fiche ou la règle
  /* Un ordre ne fait que préparer une fiche : le mot inconnu y est l'article ou la chose payée, il ne fait pas douter. */
  if (r.sure && kind === 'change' && (h.best === kind || r.calls[0].args.kind === 'price' && p >= 0.03)) return { ...r, like: p };
  if (r.sure) {
    const /** @type {any} */ [, least, other] = DOUBT.find(([top]) => r.conf < top); if (p >= least || h.sure < other) return { ...r, like: p };
    return { ...r, like: p, sure: false, conf: p < 0.05 && h.sure >= 0.5 ? 0.4 : 0.5, doubt: h.best, maybe: [...new Set([h.best, kind, h.top[1][0]])].slice(0, 2) };
  }
  if (seen.conf >= 0.7 && !r.missed && !r.deep && !r.loose && new Set(r.odd).size === 1 && h.best === kind && h.sure >= 0.9) return { ...r, like: p, sure: true, conf: 0.72, seconded: true };
  return { ...r, like: p, maybe: h.top.filter(([k, v]) => v >= 0.2 && k !== kind).map(([k]) => k).slice(0, 2) };
}
/* Une question qui demande de réfléchir, même quand on en reconnaît le sujet : « je vends bien alors que… », « et si le
 * loyer baissait ? », « je n'arrive pas à… ». Une recherche toute faite y répondrait à côté : elle va au modèle. */
const REACH = M('contacter|joindre|appeler|appelle|rappeler|contact|reach|call|get (?:in touch|hold)|n3eyyet|n3iyet|n3ayt|n3eyet|ntwasel', 'نعيط|نتصل|اتصل|نتواصل|التواصل');
const BUT = M('alors que|pourtant|meme si|malgre|bien que|sauf que|tandis que|although|though|even though|even if|yet i|but (?:i|my|we|still)|despite|while (?:i|my|we)|mais (?:je|j|il|on|mon|ma|mes)|walakin|wakha|waxa|m3a (?:anna|ann|enn)i?', 'رغم|بالرغم|واخا|مع ان|ولكن|لكن|والاكين|ولاكين');
const STUCK = M('(?:j|je n?|on n?)\\s?arrive (?:pas|plus|jamais)|je (?:ne )?(?:m en sors|comprends?|sais) pas (?:pourquoi|comment|quoi)|can(?: ?no)?t seem|can(?: ?no)?t (?:manage|save|figure)|struggl\\w*|don t (?:understand|know) (?:why|how|what)|ma ?9dert?ch|ma ?fhemt?ch', 'ما قدرتش|ماقدرتش|ما فهمتش|مافهمتش|لا استطيع|لا افهم');
/* « dis-moi si… » demande une vérification, ce n'est pas une supposition. */
const WHETHER = M('(?:dis|dites|dire|savoir|voir|vois|regarde|verifie|tell|know|see|check|say|show)(?: (?:moi|me|nous|us))? (?:si|if|whether)|goul lia (?:wash|ila)|chouf (?:wash|ila)', '(?:قل لي|قول ليا|شوف|تاكد)(?: لي| ليا)? (?:واش|اذا|هل|الا)');
const STOPSELL = M('(?:arret\\w*|stop|cess\\w*|quit) (?:de |to )?(?:vendre|vente|sell\\w*|proposer|offering)|(?:quels?|quelles?|which|what) (?:plats?|articles?|produits?|dish(?:es)?|items?|products?) .{0,24}(?:arret\\w*|stop\\w*|abandonn\\w*|quit|kill)|(?:n?7e?bb?e?s|nwe99ef|n7eyyed) (?:mn |men |f )?(?:lbi3|bi3)|ne (?:plus|pas) vendre|not (?:be )?sell\\w*|(?:plus|pas) (?:vendre|proposer)', '(?:نحبس|نوقف|توقف|نتوقف|اتوقف|نبطل)(?: عن| من| ف)? (?:البيع|بيع|نبيع|بيعه|بيعها)|ما نبقاش نبيع|ما بقاش نبيع');
const EVENING = M('soirs?|soirees?|matins?|matinees?|midi|nuit|evenings?|mornings?|nights?|lunch|l3chiya|3chiya|lil|sba7|nhar kaml', 'العشيه|بالليل|الليل|الصباح|المساء|مساء|صباحا|ليلا');
const SUPPOSE = new Set(['how_to', 'item', 'salary', 'taxes', 'tax_rule', 'profit', 'goal', 'cash_ahead', 'change', 'message', 'forecast', 'menu_review', 'cancellations']);
function thinks(c, best, odd) {
  const k = (best.calls || [])[0]; if (c.say(BUT) || c.say(STUCK) && !(k && k.name === 'why_changed')) return true;
  if (k && c.iff && !SUPPOSE.has(k.name) && best.focus !== 'open_day' && !c.say(WHETHER)) return true;
  /* « quels plats se vendent ensemble ? » n'est pas un classement : Kiwi ne le compte pas encore, il ne fait pas semblant */
  if (k && k.name === 'sales' && (k.args || {}).by === 'item' && c.say(TOGETHER)) return true;
  if (k && k.name === 'sales' && c.has('open') && (c.hours || c.say(EVENING)) && !c.has('sale', 'did', 'howmuch')) return true;
  return tokens(c.s0).length > 14 && odd.length > 0;
}
/* « et en carte ? », « et les dépenses ? » : même période que la question d'avant, quand on n'en dit pas d'autre. */
const OWNDATES = /^(?:draw|fixed|day_parts|two_days|open_day|best|compare|season|afford)$/;   // ces réponses choisissent leur période : un mois fini, trois mois de vendredis
const TOGETHER = M('ensemble|together|same (?:ticket|order|basket)|meme (?:ticket|commande|panier)|m3a ba3d\\w*|mjmou3in', 'مع بعض\\S*|مجموعين|معا');
const HABIT = /^(?:hour|calm|houses)$/;   // l'heure de pointe, le plus gros fournisseur : une habitude, pas la journée dont on parlait
const TIMED = new Set(['sales', 'why_changed', 'expenses', 'profit', 'team', 'cancellations']);
function carry(own, c) {
  const last = c.prev && c.prev.calls && c.prev.calls[c.prev.calls.length - 1], k = own.calls && own.calls[0]; if (!last || !k || own.calls.length > 1 || c.P || c.flags.perMonth || c.flags.perDay || !TIMED.has(k.name) || !TIMED.has(last.name)) return own;
  const p = last.args && last.args.period; if (!p || (k.name !== last.name && /day|^\d{4}-\d{2}-\d{2}$/.test(p)) || k.args.by === 'weekday' || HABIT.test(own.focus || '') && /day$|^this_week$|^last_week$|^\d{4}-\d{2}-\d{2}$/.test(p) || OWNDATES.test(own.focus || '')) return own;
  return { ...own, calls: [{ name: k.name, args: { ...k.args, period: k.name === 'why_changed' ? lastOne(p) : p } }] };
}
const short = (c) => tokens(c.rest).filter((w) => !FILLER.has(w)).length <= 3;
