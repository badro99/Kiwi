/* Kiwi AI · ce que la phrase demande en plus, et que la recherche trouvée ne rend pas.
 *
 *   « les trois dernières visites de Hanane »           la fiche n'en montre qu'une : l'IA le dit
 *   « rappelle-moi quand la facture tombe »             un moment, pas un texte à noter
 *   « bla li 3tithom cadeau »                           une exception racontée, pas un rayon
 *   « which client came in the most »                   le plus de visites, pas la plus grosse dépense
 *   « comment j'annule un ticket »                      le geste à la caisse, pas la liste des annulations */
import { DAYGOAL } from './exactly.mjs';
import { motif as M, norm } from './norm.mjs';

const FEW = '(?:\\d{1,2}|two|three|four|five|few|deux|trois|quatre|cinq|six|dix|jouj|tlata|rb3a|khmsa|جوج|تلاته|ثلاث|اربع|خمس)';
const VISITS = M(`(?:last|past|dernier\\w*|akher|lekhrin|lakhrin) ${FEW} (?:last |dernier\\w* )?(?:visits?|visites?|fois|times|passages?|merrat|marrat)|${FEW} dernier\\w* (?:visites?|fois|passages?)|(?:toutes|chaque|liste (?:de|des)|every|all|each) (?:ses |les |his |her |their |the )?(?:visites?|visits?|passages?)`, `(?:اخر )?${FEW} (?:زيارات|مرات|المرات)(?: الاخيره)?|(?:كل|جميع|كاع) (?:ال)?زيارات\\S*`);
const FORWHAT = M('(?:for|sur|pour|de) (?:which|what|quel\\w*|quoi)|(?:3la|dyal|d) (?:ach|achmen|chno|achno|chnou)|which (?:piece|item|article|product)s?', '(?:علي|ديال|د) ?(?:اش|شنو|شمن|اشمن)|(?:علي|عن) (?:ماذا|اي)|مقابل ماذا');
const WHENEVER = /^\s*(?:when(?:ever)?|if|once|quand|lorsque?|si|dès|des que|as soon as|mli|melli|fach|ila|ملي|فاش|الى|إلى|إيلا|ايلا|إذا|اذا|عندما|حين|لما)(?![\p{L}\d])/iu;
const DATEONLY = /^(?:(?:le|la|l|ce|cette|on|at|a|à|vers|in|the|this|next|f|fl|nhar|m3a|في|يوم|نهار|على|مع|الساعة)?\s*(?:lundi|mardi|mercredi|jeudi|vendredi|samedi|dimanche|(?:mon|tues|wednes|thurs|fri|satur|sun)day|matin|soir|midi|morning|evening|afternoon|noon|apr[eè]s|sba7|l3chiya|demain|tomorrow|ghedda|ghda|غدا|غدًا|صباحا|مساء|الصباح|العشية|(?:ال)?(?:اثنين|إثنين|ثلاثاء|أربعاء|خميس|جمعة|سبت|أحد)|\d{1,2}\s?(?:h\d{0,2}|:\d{2}|am|pm)?)[\s,.]*)+$/iu;
const WEEKGOAL = M('(?:l ?)?(?:objectif|obj|goal|target|cible)\\w* (?:de |d |du |of |for |the |pour |dyal |cette |la |l |had |this )*(?:semaines?|s?simana|weeks?|weekly|hebdo\\w*|hebdomadaire)|weekly (?:goal|target)', '(?:ال)?هدف\\S* (?:ديال |د |هاد |ل |هذا )*(?:ال)?(?:اسبوع\\S*|سيمانه)');
const VARIANT = M('couleurs?|coloris|tailles?|colou?rs?|sizes?|variantes?|variants?|declinaisons?|loun|lwan|alwan|taya|9yas|deja (?:cree?|existant\\w*|fait\\w*)|existing|already (?:created|there|in)', '(?:ال)?(?:لون|الوان|مقاس|مقاسات|قياس|قياسات|طاي)\\S*|موجود\\S*');
const UNDO = M('(?:annule[rz]?|cancel|void|undo|supprimer?|delete|remove|lghi|nlghi|nel?ghi|nmse7|n7eyed|reverse) (?:\\w+ ){0,3}(?:tickets?|ventes?|sales?|bons?|commandes?|orders?|tiki\\w*|transactions?)', '(?:نلغي|الغي|نحيد|نمسح|الغاء) (?:\\S+ )?(?:(?:ال)?(?:تيكي|تذكره|بيع\\S*|طلب\\S*|فاتوره))'), HOWTO = M('comment|how|kifach|kifash|kif|chno ndir|que faire', 'كيفاش|كيف|شنو ندير');
const WRONGPAY = M('(?:instead of|au lieu (?:de|d)|a la place|f blast|blast|mistake|erreur|par erreur|bl?ghalat|trompe\\w*|wrong)', 'بدل|بلاصه|بالغلط|غلط\\S*|عوض');
const CAMEMOST = M('(?:vien\\w*|venue?s?|pass\\w*|came?|comes?|visit\\w*|kayji\\w*|ja|jat|kateji|katji) (?:\\w+ ){0,3}(?:(?:le |la )?plus(?: souvent)?|(?:the )?most(?: often)?|kter|ktar|bezzaf)|(?:most|plus de|le plus de|kter) (?:visits?|visites?|passages?|merrat)|(?:le |the )?(?:plus|most) (?:frequent\\w*|regulier\\w*|regular)', '(?:كيجي|كتجي|جا|جات|يزور\\S*|زار\\S*|ياتي) (?:\\S+ ){0,2}(?:كتر|كثر|اكثر|بزاف)|اكثر (?:\\S+ )?(?:زياره|زيارات|تردد\\S*)');
const TOLD = / (?:bla|bela|sans|sauf|hors|except|without|excluding|not counting|men ghir|mn ghir|illa|بلا|من غير|ما عدا|باستثناء|الا|بدون) (?:had |dok |hadok |tous |all |ga3 |كاع |هاد |دوك |هادوك )*(?:li|lli|elli|ceux|celles|those|the ones|ones|اللي|لي|الذين|اللذين|التي) /;
/* « ch7al 3la soufiane » : ce qu'il doit */
const ONTHEM = M('(?:ch7al|ch?hal|chhal|sh7al|cha7al) (?:mazal |ba9i |ba9ya )?(?:3la|3li[hk]a?|3lih|3liha)', '(?:شحال|كم) (?:مازال |باقي )?(?:علي|عليه|عليها)');
const FIRST = M('(?:le |la )?plus|meilleur\\w*|most|best|top|kter|ktar|ktr|a7sen|a7san|number one|numero un', 'اكثر|كثر|كتر|احسن|افضل'), GOODS = M('articles?|items?|products?|produits?|plats?|dish(?:es)?|selling|seller|sel3a|7aja|makla', '(?:ال)?(?:طبق|اطباق|منتج|منتوج\\S*|سلعه|حاجه|ماكله|اكله)');
const PLATE = M('plats?|dish(?:es)?|meals?|makla|tbe9|tba9|tabsil', '(?:ال)?(?:طبق|اطباق|وجبه|وجبات|ماكله|اكله|اكلات|طبسيل)'), DRINK = /boisson|drink|beverage|مشروب/i;
const SETPRICE = /^\s*(?:(?:please|pls|svp|stp|s['’]il (?:te|vous) pla[iî]t|can you|could you|tu peux|vous pouvez|je veux|i want to|bghit|3afak|عافاك|بغيت)\s+)*(?:raise|increase|lower|reduce|drop|cut|bump(?: up)?|change|update|edit|augmenter?z?|monter?z?|baisser?z?|changer?z?|modifi(?:e|er|ez)|n?zid|n9e?s|n?bdd?el|n?beddel|tl?le3|hbb?et|نزيد|زيد|نقص|بدل|نبدل|طلع|هبط|غير|ارفع|خفض)(?![\p{L}\d])/iu, PRICEW = M('prix|price|tarif|taman|ttaman|soma', '(?:ال|ب|ف)?(?:ثمن|تمن|سعر|سومه)');
const AGED = M('depuis (?:plus|au moins|plusieurs|longtemps|\\d|un|deux|trois)|for (?:more than|over|at least|\\d|a month|months|weeks)|(?:older|longer) than|since (?:more|over)|(?:il y a |ya )?plus d(?:e|) (?:un|une|deux|trois|\\d+) (?:mois|semaines?|jours?)|(?:kter|ktar) (?:men|mn) (?:chher|chhar|simana|\\d+ (?:youm|yom|nhar|chhar))|hadi (?:kter|chher|chhar|bezzaf)', '(?:منذ|من) (?:اكثر|ازيد)|(?:كتر|كثر|اكثر|ازيد) من (?:شهر|شهرين|سيمانه|اسبوع|\\d+ (?:يوم|ايام|شهر))|هادي (?:كتر|شهر|بزاف)');
const COLOURS = M('noirs?|noires?|black|k7el|ke7la|ka7la|blancs?|blanches?|white|byed|bida|beiges?|rouges?|red|7mer|7emra|bleus?|bleues?|blue|zre9|zer9a|verte?s?|green|khder|khedra|camel|ivoire|ivory|gris\\w*|gr[ae]y|marron|brown|9ehwi|roses?|pink|(?:taille|size|taya|t) ?(?:xs|s|m|l|xl|xxl|\\d\\d)|couleurs?|colou?rs?|loun', '(?:ال|ب|ف)?(?:كحل|كحله|اسود|سوداء|ابيض|بيض|بيضه|بيضاء|بيج|احمر|حمر|حمره|حمراء|ازرق|زرق|زرقه|زرقاء|اخضر|خضر|خضره|خضراء|رمادي|قهوي|بني|وردي|لون|اللون|باللون|فاللون|مقاس|طاي)');
const SENDIT = /^\s*(?:(?:please|pls|svp|stp|je veux|i want to|bghit|3afak|عافاك|بغيت|غيت)\s+)*(?:send|write|envoi(?:e|er|ez)|envoyer|[eé]cri(?:s|re|vez)|pr[eé]pare[rz]?|n?sifet?|n?seft|n?ktb|n?kteb|نصيفط|صيفط|نصيفطو|سيفط|ارسل|أرسل|كتب|نكتب|اكتب)(?![\p{L}\d])/iu, MESSAGEW = /(?:message|msg|whats ?app|sms|text|ميساج|مساج|ميسج|رسالة|رسالة|واتساب|واتس)/iu;
/* « عقل ليا عافاك على … » : la note commence après la demande */
const PLEASENOTE = /^(?:ليا|لينا|لي|liya|lia|lina)\s+(?:(?:عافاك|عفاك|الله يخليك|3afak|3afek|svp|stp)\s+)?(?:(?:على|عل|بلي|باللي|أن|3la|bli|belli)\s+)?(?=\S)/iu;
const less = (r) => ({ ...r, sure: false, exact: undefined, conf: Math.min(r.conf || 0, 0.6), missed: [...(r.missed || []), 'extra'] });

export function unmet(r, c, prev) {
  /* un client nommé : ce n'est pas du bavardage, même si la phrase est longue */
  if (r && c && r.reply && /^(?:who|hello|thanks|bye|empty|small|howareyou)$/.test(r.reply) && c.client() && (c.has('debt', 'howmuch', 'sale', 'when') || c.client().full)) return { ...r, reply: undefined, calls: r.calls || [], sure: false, conf: 0.4 };
  if (!r || !c || !r.sure || r.reply || !(r.calls || []).length) return r;
  const { say, has } = c, one = r.calls.length === 1, k = r.calls[0], a = k.args || {}, s = ` ${c.s0} `, put = (x, focus) => ({ ...r, calls: [{ ...k, args: { ...a, ...x } }], ...(focus !== undefined ? { focus } : {}) });
  if (r.calls.some((x) => x.name === 'goal') && say(WEEKGOAL)) return less(r);
  if (TOLD.test(s) && r.calls.every((x) => /^(?:sales|profit|expenses|customers|stock|item)$/.test(x.name))) return less(r);
  if (!one) return r;
  if (k.name === 'change' && a.kind === 'note' && PLEASENOTE.test(a.text || '')) { const t = a.text.replace(PLEASENOTE, ''); if (t.length > 2) return put({ text: t }); }
  if (k.name === 'change' && a.kind === 'price' && (c.W.sizes || []).length && COLOURS.test(s) && !(a.items || []).some((x) => COLOURS.test(` ${norm(x)} `))) return less(r);
  if (k.name === 'item' && r.focus === 'price' && a.item && !a.price && SETPRICE.test(c.raw) && say(PRICEW) && !/\d/.test(c.raw) && !has('how', 'why', 'which', 'howmuch')) return { ...r, calls: [{ name: 'change', args: { kind: 'price', items: [a.item] } }], focus: null };
  if (k.name === 'sales' && a.compare && (/^next_/.test(a.compare) || a.compare === a.period)) return put({ compare: 'previous' });
  if (k.name === 'sales' && a.by === 'seller' && !a.seller && say(FIRST)) { const two = (c.W.team || []).filter((x) => { const f = norm(x).split(' ')[0]; return f.length > 2 && s.includes(` ${f} `); }); if (two.length === 2) { const { by, order, limit, ...b } = a; return { ...r, focus: null, duel: 'people', both: true, calls: two.map((x) => ({ name: 'sales', args: { ...b, seller: x } })) }; } }
  if (k.name === 'sales' && !a.by && !a.item && !a.category && a.order == null && !r.focus && say(FIRST) && say(GOODS) && !has('ticket', 'day', 'hour', 'team', 'client')) return less(r);
  if (k.name === 'sales' && a.by === 'item' && !a.except && !a.category && a.order !== 'none' && say(PLATE)) { const d = (c.W.cats || []).find((x) => DRINK.test(norm(x)) || DRINK.test(x)); if (d && !DRINK.test(s)) return put({ except: d }); }
  if (k.name === 'customers' && a.what === 'debts' && !a.name && say(AGED)) return less(r);
  if (k.name === 'change' && a.kind === 'reminder' && SENDIT.test(a.text || '') && MESSAGEW.test(a.text || '')) return less(r);
  if (k.name === 'change' && a.kind === 'reminder') { if (WHENEVER.test(a.text || '')) return less(r); if (DATEONLY.test(a.text || '')) return prev ? less(r) : put({ text: '' }); }
  if (k.name === 'customers' && a.name && say(VISITS)) return less(r);
  if (k.name === 'customers' && a.what === 'debts' && a.name && say(FORWHAT)) return less(r);
  if (k.name === 'customers' && (a.what || 'best') === 'best' && !a.name && say(CAMEMOST)) return put({ what: 'best', order: 'visits' }, null);
  if (k.name === 'customers' && a.name && !a.what && !r.focus && say(ONTHEM)) return put({ what: 'debts' });
  if (k.name === 'goal' && !r.focus && a.amount == null && say(DAYGOAL) && !c.dh.length) return put({}, 'today');
  if (k.name === 'how_to' && a.topic === 'add_item' && say(VARIANT)) return less(r);
  if (k.name === 'how_to' && a.topic === 'cancelled' && say(UNDO) && (say(HOWTO) || !has('where', 'howmuch', 'who', 'which'))) return say(WRONGPAY) && has('method', 'paid') ? less(r) : put({ topic: 'refund' });
  return r;
}
