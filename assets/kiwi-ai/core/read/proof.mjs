/* Kiwi AI · pas de preuve dans la phrase, pas d'angle.
 *
 * L'IA range une phrase, et parfois elle en ajoute : « qui ferme ce soir » devenait « personne n'est en retard », « mon loyer passe à
 * 16 000, ça change quoi ? » expliquait le bénéfice, « Salma elle vend bien ? » cherchait un article nommé « elle ». Et une remise de
 * 10 % devenait une hausse. Ici, chaque angle précis doit avoir son mot dans la phrase (ou venir de la question d'avant) ; sinon il
 * tombe, et la réponse d'ensemble reste, qui n'est jamais fausse. Un angle absent de PROOF n'est pas jugé.
 *
 * Les mots sont écrits comme norm() les laisse : sans accents, en minuscules, les trois écritures côte à côte. */
import { ARABIC, norm } from './norm.mjs';
import { skeleton, sounds } from './names.mjs';

const PROOF = {
  sales: { refunds: /rembours|retour|echang|avoir|refund|return|rej3|rje3|ترجيع|رجع|استرجاع|مرتجع/, discounts: /remise|reduc|discount|promo|offert|rabais|cadeau|gratuit|free|tkhfid|تخفيض|خصم|فابور/, tips: /pourboire|\btips?\b|بوربوار|اكراميه|بقشيش/, season: /saison|periode|mois|annee|season|month|year|mousem|فصل|موسم|شهر|عام|سنه/, ramadan: /ramad|rmda|رمضان/, calm: /calme|creu|vide|mort|tranquil|quiet|slow|dead|calm|khaw|هاد[يء]|خاوي|فارغ/ },
  profit: { why: /pourquoi|comment ca se fait|why|3lach|3la(?:c|s)h|raison|cause|ou (?:va|part|passe)|where|fin (?:kay|mcha)|علاش|لماذا|سبب|فين/, loan: /credit|pret\b|emprunt|loan|banque|bank|borrow|قرض|كريدي|بنك/, afford: /achet|invest|permett|afford|\bbuy|achat|chang|remplac|nchri|nechri|chri|اشتري|نشري|شري|شراء/, expand: /deuxieme|second|autre|nouveau|ouvrir|expand|branch|open|tani|n7ell|ثان|اخر|نفتح|فرع/, draw: /me (?:pay|vers|pren|retir)|mon salaire|pour moi|draw|myself|my own|rassi|راسي|لنفسي/, worth: /vaut|valeur|vendre (?:mon|le|la)|worth|value|sell (?:my|the)|ch7al kayswa|يسوا|تسوا|قيمه|نبيع/, runway: /tenir|tien|surviv|combien de temps|sans vendre|how long|last|run out|nb9a|نبقا|نصمد|مده/, fixed: /fixe|fixed|chaque mois|tous les mois|ثابت/, share: /represent|part\b|pour ?cent|combien de mes|%|share|percent|proportion|نسبه|حصه/ },
  item: { clearance: /sold|destock|liquid|clear|debarrass|ecoul|تصفيه|صولد/, how_many: /combien (?:de|d|il|en)|how many|ch7al (?:men|mn|khass)|شحال من|كم/ },
  cancellations: { theft: /vol|voler|vole|honnet|suspect|steal|theft|stole|cheat|confiance|chef+ar|serra9|sere9|سرق|يسرق|شفار|ثقه/ },
  customers: { points: /point|fidel|loyal|carte|نقاط|نقط|وفاء/, phone: /numero|telephone|\btel\b|phone|number|nemra|noumero|contact|joindre|رقم|نمره|تيليفون|هاتف/, loyal: /fidel|loyal|revien|habitu|regul|come back|kayrej3|يرجع|كيرجع|وفي|اوفياء|مخلص/, advice: /comment|faire|recuper|ramen|how|get .{0,12}back|kifach|كيفاش|كيف/ },
  shop_info: { late: /retard|pas (?:la|encore|venu|arriv)|absen|manqu|late|missing|not (?:here|yet)|m3et|t3et|ma ?ja|ghay?eb|makayn|معطل|متاخر|غايب|غائب|ما جا|ماجا|تاخر/, first: /premier|premiere|ouvert|first|opened|lewel|lwel|7ell|اول|اللول|فتح|حل/, pause: /pause|break|repos|raha|lapo|پوز|بوز|استراحه|راحه/ },
  supplier_prices: { bought: /achet|quantite|combien de|bought|quantity|how much|chri|jbt|jbna|شري|شرا|كميه/ },
  owed: { late: /retard|depass|echu|late|overdue|m3et|معطل|متاخر/ }, team: { cut: /licenci|vir(?:er|e)|renvoy|separer|garder|fire|let .{0,12}go|lay off|n7eyyed|نطرد|نحيد|طرد|استغن/ },
  taxes: { forgot: /oubli|pas (?:paye|declar)|retard|late|forgot|nsit|نسيت|تاخر/, recover: /recup|deduc|rembours|back|recover|reclaim|nerje3|استرجاع|نرجع|خصم/ }, forecast: { staff: /serveur|personn|equipe|monde|staff|people|combien de (?:gens|personnes)|nas|خدام|ناس|عمال|اشخاص/, profit: /gagn|benef|reste|profit|earn|rbe7|reb7|ربح/ },
};
/* L'angle a-t-il son mot ? Celui de la question d'avant tient encore, quand la suite est courte. */
export const proven = (tool, focus, said, before = null) => { const re = (PROOF[tool] || {})[focus]; return !re || re.test(said) || (focus === before && said.trim().split(' ').length <= 6); };

/* Un nom rendu par l'IA est-il dans la phrase ? Ses premières lettres suffisent : « burgers » pour « burger », « 7wayej » reste tel quel. */
const bits = (v) => norm(v).trim().split(/[^\p{L}\p{N}]+/u).filter((w) => w.length > 2);
export const EMPTYNAME = /^(?:elle|elles|il|ils|lui|leur|la|le|les|ca|cela|celui|celle|en|y|it|this|that|she|he|him|her|them|hiya|howa|houwa|hadi|hada|hadchi|هي|هو|هم|ليه|ليها|هادي|هذا|هذه|هادشي)$/;
/* « طارق العمراني » dans la phrase, « Tarik Amrani » au carnet : le même nom dans l'autre écriture. */
const across = (B, s) => ARABIC.test(s) !== ARABIC.test(B.join('')) && s.split(' ').some((t) => t.length > 2 && ARABIC.test(t) !== ARABIC.test(B[0]) && B.some((w) => sounds(t, w) > 0 || skeleton(w).length > 2 && skeleton(w) === skeleton(t)));
export const written = (value, said, kept = []) => { if (EMPTYNAME.test(norm(value).trim())) return false; const B = bits(value); if (!B.length) return true; const s = said.replace(/[^\p{L}\p{N}]+/gu, ' '); return B.some((w) => s.includes(w.slice(0, 4))) || across(B, s) || kept.some((k) => typeof k === 'string' && norm(k) === norm(value)); };

/* « une remise de 10 % » baisse, « augmente de 5 % » monte : le mot du patron décide du signe, jamais l'IA. */
const LESS = /remise|reduc|rabais|promo|sold(?:e|er|es)|baiss|diminu|descend|moins cher|discount|\boff\b|lower|cheaper|reduce|drop|n9es|na9es|n9ess|tkhfid|hbet|نقص|خفض|تخفيض|هبط|صولد|خصم/, MORE = /augment|hauss|mont|plus cher|raise|increase|higher|zid|zed|tale3|tla3|زيد|زاد|رفع|ارفع|طلع/;
export const direction = (said) => (LESS.test(said) && !MORE.test(said) ? -1 : MORE.test(said) && !LESS.test(said) ? 1 : 0);
