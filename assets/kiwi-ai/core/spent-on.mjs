/* Kiwi AI · dans quelle case tombe une dépense. D'abord les mots de la page Dépenses (assets/expenses/engine.js),
 * pour que la même facture tombe au même endroit ; puis, seulement si elle ne sait pas, l'anglais et les mots
 * arabes ou darija qu'elle ne connaît pas encore. */
import { classifyReason } from '../../expenses/engine.js';
import { norm, motif as M } from './read/norm.mjs';

const /** @type {any} */ MORE = [
  ['taxes', M('tva|vat|tax(?:es)?|cnss|income tax|business tax', 'الضريبه|ضريبه|الضرائب|تي في ا')],
  ['rent', M('rent|lease|lkra|kra', 'الكرا|كرا|لكرا|ايجار|الايجار')], ['energy', M('electricity|power bill|water(?: bill)?|gas|eau|lma|ddow|dow|daw|do|lbota', 'ماء|الماء|الما|ضو|الضو|كهربا|الكهربا|فاتوره الماء')],
  ['repairs', M('repairs?|repaired|plumb\\w*|electrician|mechanic|technician|fix(?:ed|ing)?|maintenance', 'سباك|السباك|بلومبي|البلومبي|كهربائي|الكهربائي|تقني|التقني|صيانه|الصيانه')],
  ['hygiene', M('clean(?:ing|er)?|soap|bleach|detergents?|napkins?|tissues?|toilet paper|n9a|sabo?un', 'تنظيف|التنظيف|صابون|الصابون|كلينيكس|مناديل')],
  ['packaging', M('bags?|box(?:es)?|cups?|packaging|mikat?|carton', 'اكياس|الاكياس|ميكات|الميكه|علب|العلب|كارطون')],
  ['transport', M('fuel|petrol|diesel|delivery|shipping|taxi|transport', 'نقل|النقل|تاكسي|طاكسي|الطاكسي|مازوط|المازوط|ليصانص|البنزين|توصيل|التوصيل')],
  ['staff', M('salar(?:y|ies)|wages?|bonus|tips?', 'راتب|الراتب|رواتب|اجر|الاجر|اجور|العمال|الخدامه')],
  ['marketing', M('ads?|advert\\w*|flyers?|banners?|printing', 'اعلان|الاعلان|منشورات')],
  ['equipment', M('fridge|freezer|oven|chairs?|tables?|printer|computer|laptop|tablet|machine|equipment', 'ثلاجه|الثلاجه|فريكو|الفريكو|كراسي|الكراسي|طابله|طابليت|طابعه|الطابعه|اله')],
  ['meat', M('meat|beef|chicken|fish|lamb|djaj|dja?j|7em|l{1,2}i?7[ae]?m|l?h[ae]m|l?7out', 'سمك|السمك|حوت|الحوت|كفته|الكفته')],
  ['produce', M('vegetables?|veggies|veg|fruits?|tomato(?:es)?|potato(?:es)?|onions?|l?khodra', 'فواكه|الفواكه|طماطم|مطيشه|بطاطس|البصل')],
  ['drinks', M('juices?|sodas?|drinks?|beverages?|tea')], ['grocery', M('milk|bread|flour|sugar|oil|eggs?|cheese|butter|spices|grocer\\w*|supplies|7lib|khobz|sekkar|zit', 'زيت|الزيت|سكر|السكر|بيض|البيض|دقيق|الدقيق|جبن|الجبن|توابل')],
];
/* Le même métier, le même abonnement, dit autrement : « mon comptable », c'est la fiduciaire ; « le wifi », c'est internet. */
const TWINS = {
  accountant: /^(?:(?:expert )?comptables?|comptabilite|compta|fiduciaires?|accountants?|accounting|bookkeep\w*|honoraires|l?ko[mn]tabl\w*|(?:ال)?(?:محاسب|محاسبه|كونطابل|كونتابل|خبير المحاسب))$/,
  internet: /^(?:internet|wifi|fibre|fiber|adsl|(?:ال)?(?:انترنت|انترنيت|ويفي|فيبر))$/, phone: /^(?:telephones?|tel|phones?|mobiles?|forfaits?|tilifoun|(?:ال)?(?:هاتف|تيليفون|تليفون))$/,
  insurance: /^(?:l?assurances?|insurance|lassurance|(?:ال)?(?:تامين|لاصورونص))$/, software: /^(?:logiciels?|software|abonnements?|subscriptions?|kiwi|(?:ال)?(?:اشتراك|كيوي))$/,
  plumber: /^(?:plombiers?|plomberie|plumb\w*|(?:ال)?(?:سباك|بلومبي))$/, electrician: /^(?:electriciens?|electricians?|(?:ال)?(?:كهربائي|تريسيان))$/, lawyer: /^(?:avocate?s?|lawyers?|(?:ال)?محامي)$/, guard: /^(?:gardiens?|gardiennage|guards?|securite|security|3essas|(?:ال)?(?:عساس|حارس))$/,
};
export const /** @type {any} */ twin = (w) => Object.keys(TWINS).find((k) => TWINS[k].test(w)) || null;
/* Ce qui revient chaque mois : « combien me coûte l'internet ? » parle d'une dépense, « combien me coûte le café ? » d'un article. */
export const monthly = (w) => ['accountant', 'internet', 'phone', 'insurance', 'software', 'guard'].includes(twin(w));
export function spentOn(text, opts) { const known = classifyReason(text, opts); if (known !== 'other') return known; const t = ` ${norm(text)} `; for (const [cat, re] of MORE) if (re.test(t)) return cat; return 'other'; }
