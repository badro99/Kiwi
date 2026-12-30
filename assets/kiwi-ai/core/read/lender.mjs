/* Kiwi AI · le crédit qu'elle a déjà (« il me reste combien sur mon crédit ? », « how much do I owe the bank? »), et qui travaille dimanche.
 *
 * « Prendre un crédit » est une décision ; ce qui reste à rembourser est un chiffre que seule la banque connaît. Lui répondre
 * « c'est à vous et à la banque de décider » était à côté. Et « qui travaille dimanche ? » regarde le planning du dimanche qui
 * vient, « qui a travaillé dimanche ? » les pointages du dernier. */
import { motif as M } from './norm.mjs';

const BANKDEBT = M('prets?|loans?|emprunts?|mortgage|credits? (?:bancaires?|(?:a|de|avec|chez) (?:la )?(?:banque|banka)|(?:dyal |d |dial |mn |men )?(?:l ?)?banka)|(?:lcredit|credit|lkridi|kridi|salaf|9ard|l9ard) (?:dyal|d|dial|mn|men|f) (?:l ?)?banka|(?:my|mon) (?:bank )?credit|bank (?:loan|credit|debt)|9ard|l9ard', '(?:ال|ف|فال|لل)?قرض(?:ي)?|(?:ال)?كريدي (?:ديال |د |من |ف )?(?:ال)?بنك\\S*|سلف (?:البنك|لبنك)');
/* « le prêt du frigo », « la mensualité du crédit », « القسط القادم » : un prêt déjà pris, et ce qu'il en reste. */
/* « la mensualité est bien incluse dans mes charges ? » : il faut regarder les charges, une phrase toute faite n'y répond pas */
const COUNTED = M('inclus\\w*|comprise?s?|comptee?s? dans|included?|counted in|m7soub\\w*|me7soub\\w*', 'محسوب\\S*|مشمول\\S*');
const MYLOAN = M('(?:le |la |mon |ma |du |the |my |on |sur )?(?:\\w+ ){0,2}(?:pret|loan|emprunt|leasing)(?: \\w+){0,3}|credit (?:bancaire|banque|sur|machine|voiture|auto|frigo|materiel)|(?:mensualite|traite|echeance|instal?lment|l9ist|9ist|l9ost)s? (?:\\w+ ){0,2}(?:pret|loan|credit|emprunt|banque|bank|banka|leasing)', '(?:ال|ف|فال|لل|ب)?قرض\\S*(?: \\S+){0,2}|(?:ال)?(?:قسط|اقساط|تريتا|تريته|طريطه)(?: \\S+){0,2}|(?:ال)?كريدي (?:ديال |د |ف )?(?:ال)?(?:بنك|طوموبيل|ماكينه|سياره)\\S*');
const WHENEND = M('ends?|ending|finish\\w*|over|fini\\w*|termin\\w*|echeances?|mensualites?|instal?l?ments?|combien de mois|how many months|principal|capital|tsali|ysali|kaysali|imta|traites?', 'ينتهي|تنتهي|يسالي|تسالي|كيسالي|القسط|قسط|اقساط|امتي|متي|شهر باقي|تريتا|تريته');
const THEBANK = M('(?:a|to|la|the|l|chez|with) ?(?:la |the )?(?:banque|bank|banka)|lbanka', '(?:ل|لل|ال|لل)بنك\\S*|البنك\\S*');
const INBANK = M('(?:en|a la|dans (?:la|ma)|sur (?:le|mon) compte(?: en| de la)?|in (?:the|my)|at the|f|f l|fl) ?(?:banque|bank|banka)|(?:bank|bancaire) balance|solde (?:bancaire|en banque|du compte)|compte (?:en banque|bancaire)|flbanka', '(?:ف|في|فال|ب)\\s?(?:ال)?(?:بنك|بانكا|بانكه|بنكه)\\S*|رصيد (?:ال)?(?:بنك|حساب)\\S*|(?:ال)?حساب (?:ال)?بنكي');
const LEFT = M('balance|solde|left|remain\\w*|outstanding|still owe|reste\\w*|restant\\w*|encore a payer|b9a|ba9i|ba9ya|ba9e?|mazal', 'باقي\\S*|بقي\\S*|بقا|الباقي|تبقي|يتبقي|المتبقي|مازال|رصيد');
const OWE = M('owe|dois|doit|devons|katsalni|kaysalni|kaysalouni|tsalni|salni', 'كتسالني|كيسالوني|كيسالني|مدين');
const HOWBIG = M('combien|how (?:much|big)|what (?:is|s)|ch7al|chhal|cb|c est quoi', 'شحال|كم|ما هو|شنو');
const TAKE = M('prendre|prends|take|taking|get|getting|demander|demande|obtenir|apply|nakhod|nakhed|nakhd|nakhoud|ntleb|njib|faire|contracter|refuse\\w*|accord\\w*|accept\\w*|approve\\w*|need|besoin|bghit|pour (?:une?|acheter|ouvrir)|for an?|bach|should|devrais|dois je|can i|puis je|je peux|n9der|ne9der|wach|combien (?:je peux|puis je)|how much can', 'ناخد|ناخذ|اخد|اخذ|نجيب|نطلب|اطلب|نقدر|يمكن\\S*|واش|هل|بغيت|باش|احتاج|نحتاج');

/* Kiwi ne voit pas la banque : la réponse le dit, et dit ce qu'il voit. */
export function lender(c) {
  const S = c.s0; if (c.iff || c.client() || c.supplier() || c.item() || c.has('salary', 'client', 'vat', 'tax', 'cnss', 'sale')) return null;
  if (INBANK.test(S) && (LEFT.test(S) || HOWBIG.test(S)) && !BANKDEBT.test(S) && !TAKE.test(S) && !c.dh.length && !c.has('supplier', 'sale', 'card', 'cheques')) return { reply: 'bank', conf: 0.9, calls: [] };
  if (MYLOAN.test(S) && (LEFT.test(S) || OWE.test(S) || WHENEND.test(S)) && !TAKE.test(S) && !COUNTED.test(S) && !c.dh.length && !c.has('profit', 'cheques')) return { reply: 'loan', conf: 0.93, calls: [] };
  const debt = BANKDEBT.test(S); if (!debt && !(THEBANK.test(S) && OWE.test(S)) || TAKE.test(S)) return null;
  return LEFT.test(S) || OWE.test(S) || debt && HOWBIG.test(S) ? { reply: 'bank', conf: 0.93, calls: [] } : null;
}

const WORKED = M('worked|a (?:travaille|bosse)|ont (?:travaille|bosse)|(?:etait|etaient|was|were) (?:la|here|there|working|present\\w*|on)|khdem|khdmo|khedmo|khdmou|khedmou|kan\\w* (?:khd\\w*|hna)|came|come in|est venu\\w*|sont venus|ja|jaw|jao', '(?:ال)?(?:خدم|خدمو|خدموا|اشتغل|اشتغلو|عمل|عملو|حضر|حضرو|جا|جاو)|كان\\S* (?:خدام\\S*|هنا)');
const LAST = M('last|derniere?|passee?|li ?fat|lli ?fat|precedent\\w*', 'الماضي|الماضيه|اللي فات|لي فات|الفايت|السابق');
/* « qui travaille le 31 ? » : le prochain 31 */
const MONTHSAID = /(?<![a-z])(?:janv|jan|fev|feb|mars|march|avr|apr|mai|may|juin|june|juil|july|aou|aug|sep|oct|nov|dec)[a-z]*(?![a-z])|يناير|فبراير|مارس|ابريل|ماي|يونيو|يوليوز|غشت|شتنبر|اكتوبر|نونبر|دجنبر|ديسمبر|نوفمبر|\d\/\d/;
const coming = (n, today) => { let [y, m] = today.split('-').map(Number); for (let i = 0; i < 4; i++) { const d = `${y}-${String(m).padStart(2, '0')}-${String(n).padStart(2, '0')}`, t = new Date(d + 'T12:00:00Z'); if (d >= today && !Number.isNaN(+t) && t.getUTCDate() === n) return d; if (++m > 12) { m = 1; y++; } } return today; };
const WEEK = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];

/* Le jour du planning ou des pointages. `null` : ce n'est pas un seul jour, la question se lit ailleurs. */
export function shiftDay(S, P, today) {
  if (!P || P === 'today') return ''; if (P === 'tomorrow' || P === 'yesterday' || /^next_\w+day$/.test(P) || /^\d{4}-\d{2}-\d{2}$/.test(P)) return P.slice(0, 4) && P < today && !WORKED.test(S) && !MONTHSAID.test(S) ? coming(+P.slice(8), today) : P;
  const d = WEEK.indexOf((/^last_(\w+day)$/.exec(P) || [])[1]); if (d < 0) return null; if (LAST.test(S) || WORKED.test(S)) return P;
  const t = new Date(today + 'T12:00:00Z'); t.setUTCDate(t.getUTCDate() + (d - t.getUTCDay() + 7) % 7); return t.toISOString().slice(0, 10);
}
