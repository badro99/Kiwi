/* Kiwi AI · ce qu'on dit en passant, et qui n'est ni un ordre ni la question.
 *
 *   « jme rappelle plus du taux »        on ne sait plus : ce n'est pas un rappel à noter
 *   « nousnous », « saladecesar »        un nom de la carte écrit d'un seul tenant
 *   « chemise rita 36 38 », « مقاس م »    deux tailles à la suite, une taille dite en arabe
 *
 * Ces mots se retirent ou se réécrivent avant toute lecture. */
const NOMORE = /(?<![a-z])(?:(?:j ?me|je me|je m en|j m en|me|je ne me|on se) (?:en )?(?:r[ae]pp?el+e?s?|souvien[st]?) (?:plus|pas)(?: (?:tres |trop )?bien)?|(?:je |j )?(?:ne )?(?:sais|c|ché|che) plus|i (?:don ?t|do not|can ?t|cannot|no longer) (?:remember|recall)|i forgot(?! to)|ma ?(?:b9i?tch|b9itch|kan)? ?(?:3a?9e?lt(?:ch|x)?|n?t?fe?kk?e?rt(?:ch|x))(?: 3la| ?bli)?)(?: (?:si|whether|if))?(?![a-z])|(?<![\u0621-\u064a])(?:لا (?:ا?ت|ا)ذكر|لم اعد (?:ا?ت|ا)ذكر|ما ?عقلتش(?: علي)?|ما ?تفكرتش|نسيت(?= (?:كم|شحال|هل|واش|بلي)))(?: (?:ان|هل|بلي|واش))?(?![\u0621-\u064a])/g;
/* s : la phrase normalisée. Il doit rester de quoi lire. */
/* « باسماء المدينين » : une liste de noms, pas Asmae. « شي وحدة » : une chose, pas Houda. */
const NAMESOF = /(?<![\u0621-\u064a])(?:ب|و|مع )?(?:ال)?اسما[ءئ]?(?= (?:ال|ديال|د |كل|جميع))/g, ANYONE = /(?<![\u0621-\u064a])شي وحده(?![\u0621-\u064a])/g;
/* « depuis l'ouverture, 7h » : ce matin. Sans heure, c'est peut-être depuis que la boutique existe. */
const SINCEOPEN = /(?<![a-z])(?:depuis l ?ouverture(?: a| de| ce matin)?|since (?:opening|we opened)(?: up)?(?: at)?|(?:mn|men) (?:li|mlli|melli) 7ell?in?a?) (?:\d{1,2} ?(?:h ?\d{0,2}|am)|(?:this morning|ce matin|aujourd hui|today|lyoum|had sba7))(?![a-z\d])/g;
export const hazy = (s) => { const t = s.replace(SINCEOPEN, 'aujourd hui').replace(NAMESOF, ' لائحه').replace(ANYONE, 'شي حاجه').replace(NOMORE, ' ').replace(/\s+/g, ' ').trim(); return t !== s && t.split(' ').length > 1 ? t : s; };
/* « nousnous » : « Nous-nous » ; seulement quand le nom a plusieurs mots et qu'aucun autre mot ne s'écrit ainsi. */
const joined = new WeakMap();
export function split2(s, items, norm, known) {
  let J = joined.get(items); if (!J) { J = new Map(); for (const n of items.map(norm)) if (n.includes(' ') && n.length > 6 && n.split(' ').length < 4) J.set(n.replace(/ /g, ''), n); joined.set(items, J); }
  return s.split(' ').map((w) => (w.length > 5 && J.has(w) && !known(w) ? J.get(w) : w)).join(' ');
}
/* Les tailles dites en toutes lettres ou en arabe, après « taille », « size », « مقاس ». */
const SAY = [['XXL', 'xxl|2xl|(?:دوبل|جوج|2) ?(?:اكس|إكس) ?(?:ال|إل|لارج)'], ['XL', 'xl|x ?large|tres grande?|(?:اكس|إكس) ?(?:ال|إل|لارج)|كبير جدا'], ['L', 'large|لارج|كبيره?|ل'], ['M', 'medium|moyenne?|ميديوم|متوسطه?|وسط|م'], ['S', 'small|petite?|سمول|صغيره?|س']];
export function spokenSize(raw, W) {
  const sizes = (W && W.sizes) || []; if (!sizes.length) return raw;
  let t = raw; for (const [z, w] of SAY) if (sizes.includes(z)) t = t.replace(new RegExp(`(?<![\\p{L}\\p{N}])((?:tailles?|sizes?|taya|ttaya|l?9iyas|l?qiyas|(?:ال|ب|بال|لل|ف|فال)?(?:مقاس|قياس|طاي|طايه|طاية))\\s+)(?:${w})(?![\\p{L}\\p{N}])`, 'giu'), `$1${z}`);
  return t;
}
