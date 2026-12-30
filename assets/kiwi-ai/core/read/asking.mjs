/* Kiwi AI · les façons de demander : « vérifie la marge de… », « envoie-moi les ventes », « comment voir le top 3 ».
 *
 * Ces verbes ne changent pas le sujet : c'est la marge, les ventes, le top 3 qu'on veut voir. Ils deviennent tous « montre ».
 * « Vérifie » tout court, ou « il y a une erreur dans le calcul », garde son sens : on doute de la dernière réponse.
 *
 *   plainly(' verifie la marge de chemise rita ', (t) => …) → ' montre la marge de chemise rita ' */
import { motif as M } from './norm.mjs';

/* « bring me the sales » : montre. « how much would that bring me? » : ce que ça rapporte. */
const SENDME = M('(?:envoi\\w*|transmet\\w*)[ -]?(?:moi|nous)|(?<!(?:would|will|could|might|did|does|that|this|it|they|ll) )(?:send|bring|get) (?:me|us)|s(?:i|e|ay|ai)?fe?t\\w* ?(?:lia|liya|lya|lina|li)|jib ?(?:lia|liya|lya|lina)', '(?:صيفط|صيفطي|سيفط|ارسل|ارسلي|ابعث|ابعثي|جيب|جيبي) ?(?:ليا|لي|لينا|لنا)|صيفطلي|صيفطليا|ارسللي');
const LETTER = M('messages?|msgs?|sms|rappels?|relances?|reminders?|whats ?app|mails?|emails?', 'رساله|ميساج|تذكير|واتساب|ايميل');
const VERIFY = M('(?:peux tu |tu peux |tu pourrais |can you |could you |please |pls )?(?:(?:re ?)?verifi\\w*|recalcul\\w*|controle[rsz]?|(?:double |re ?)?check(?: on)?|verify|make sure|chouf wach|t2e?ked|t2ekked|t?akk?ed)(?: (?:que|si|that|if|whether|wach|on|s il y a|s il|il y a|there are|there is|mn|men))*', '(?:تحقق|تحققي|تاكد|تاكدي|راجع|راجعي|شوف واش)(?: (?:من|ان|اذا|واش))*');
const WRONG = M('(?:il )?(?:y a|ya) (?:une |des |un )?(?:erreurs?|problemes?|soucis?) (?:sur|dans|avec|de|du)|(?:kay(?:n|na|en) )?(?:chi )?gha?la?te?\\w* (?:f|fi|dyal)|(?:there is |there s )?(?:an? )?(?:error|mistake|problem) (?:on|in|with)', '(?:كاين |كاينه |هناك |يوجد )?(?:شي )?(?:غلط|خطا|غلطه|مشكل) (?:ف|في|على|علي|ديال)');
const HOWSEE = M('(?:comment|how (?:do i|can i|to)|kifach|kifah|ou) (?:je peux |puis je |peut on |n9der )?(?:voir|see|view|find|trouver|nchouf|nchof|show|display|afficher|consulter|n3ref)', '(?:كيفاش|كيف|كيفيه) (?:نقدر |يمكنني )?(?:نشوف|عرض|اري|اشوف|نعرف|ارى)'), RANKING = M('(?:top|best|meilleu\\w*|pires?|worst) ?\\d*|\\d+ (?:meilleu\\w*|best|top)|histori\\w*|history', 'افضل|احسن|اسوا|تاريخ المبيعات|سجل المبيعات|تاريخ البيع');
/* « vérifie ton résultat » : c'est Kiwi qu'on fait vérifier. « l'article qui تحقق le plus de ventes » : il les fait, il ne les vérifie pas. */
/* « ouvre le ticket moyen de la semaine » : on veut le voir. « ouvre la caisse », « ouvre le dimanche » : non. */
const OPENS = M('^ ?(?:peux tu |tu peux |can you |please )?(?:ouvre|ouvrir|ouvrez|open|7ell?)(?: ?moi| lia| liya)?(?= (?:le |la |les |l |mes |mon |ma |the |my |up ))', '(?!)'), DOOR = M('caisses?|tills?|tiroirs?|drawers?|boutiques?|magasins?|cafes?|restaurants?|restos?|shops?|stores?|comptes?|accounts?|portes?|doors?|pages?|ecrans?|onglets?|tabs?|lundi|mardi|mercredi|jeudi|vendredi|samedi|dimanche|\\w+day', '(?!)');
const YOURS = M('(?:ton|ta|tes|votre|vos|your) (?:resultats?|calculs?|reponses?|chiffres?|comptes?|answers?|numbers?|figures?|maths?)|7sabek|jawabek', 'حسابك|جوابك|ارقامك|نتيجتك|اجابتك'), ACHIEVES = (s, m) => /تحقق/.test(m[0]) && !/تحقق\S* من/.test(m[0]) && m.index > 1;
const put = (s, m) => `${s.slice(0, m.index)} montre ${s.slice(m.index + m[0].length)}`.replace(/\s+/g, ' ');

/* about(texte) : 2 quand la phrase nomme un article, un client ou un fournisseur, 1 quand elle a un sujet, 0 sinon. `after` : il y a une réponse juste avant. */
export function plainly(s, about, after) {
  let m = SENDME.exec(s); if (m && !LETTER.test(s)) s = put(s, m);
  if ((m = HOWSEE.exec(s)) && RANKING.test(s)) s = put(s, m);
  if ((m = OPENS.exec(s)) && !DOOR.test(s)) { const t = put(s, m); if (about(t)) return t; }
  if ((m = WRONG.exec(s))) { const t = put(s, m); if (about(t) > 1) return t; }
  if ((m = VERIFY.exec(s)) && !YOURS.test(s) && !ACHIEVES(s, m)) { const t = put(s, m), k = about(t); if (k > (after ? 1 : 0)) return t; }
  return s;
}
