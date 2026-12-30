/* Kiwi AI · les noms marocains que le son ne suffit pas à relier : « العلوي » et Alaoui, « سناء » et Sanae, « غيثة » et Ghita. L'arabe écrit une ou
 * deux consonnes, et names.mjs en veut trois pour être sûr. Sans cette table, une cliente était « introuvable », et son nom partait à l'IA sans code.
 * À gauche les écritures latines, à droite les arabes ; ~ : aussi un mot de tous les jours (« هنا », « علي », « مني »), jamais un nom à lui seul. */
import { letters } from './norm.mjs';

const ROWS = `ghita rhita/غيثة غيتة غيطة|sanae sana sanaa/سناء|asmae asma asmaa/~أسماء|hanae hana hanaa/~هناء|safae safa safaa/صفاء|wafae wafa wafaa ouafae ouafaa/~وفاء|rajae raja rajaa/~رجاء|doae douae doaa duaa/~دعاء|hiba heba/~هبة|aya/~آية|lamiae lamia lamyae lamya/لمياء لامية|mouna mona muna/~منى
houda hoda huda/هدى|noura nora/نورة نورا|nour noor nur/~نور|sara sarah/سارة سارا|leila layla laila leyla/ليلى|lina/~لينا ~لينة|rim reem rym/ريم|amal amale/~أمل ~آمال|imane iman/إيمان|amina/أمينة|amine amin/~أمين|anas/~أنس|ilyas ilyass elias ilias/إلياس|ayoub ayyoub/أيوب|yahya yahia/يحيى|aissa issa/عيسى|moussa/موسى|ali/~علي|omar/~عمر
taha/طه|adam/آدم|said/~سعيد|saida/~سعيدة|saad/سعد|sami/سامي|samia/سامية|nada/~ندى|nadia/نادية ناديا|hadi/~هادي|youssef yousef youcef yusuf/يوسف|younes younous yunus/يونس|yassine yacine yassin/ياسين|wiam/وئام|wissal wisal/~وصال|walid oualid/وليد|wael ouael/وائل|reda rida ridha/~رضا|roukaya rokaya/رقية|soumia soumaya soumiya/سمية
souad/سعاد|maha/~مها|mouad moad/معاذ معاد|nawal naoual/نوال|oumaima oumayma/أميمة|chaimae chaima/شيماء|khaoula khawla/خولة|aicha/عائشة عيشة|alae alaa/علاء|bahae/~بهاء|diae/~ضياء|doha douha/~ضحى|jawad jaouad/جواد|najat/نجاة|hayat/~حياة|oussama osama/أسامة|zaki/~زكي|naima/نعيمة|aziz/~عزيز|aziza/~عزيزة|bouchra/بشرى
alaoui alaui alawi elalaoui/العلوي علوي|tazi/التازي تازي|fassi elfassi/الفاسي فاسي|alami elalami/العلمي ~علمي|naji/الناجي ناجي|saidi/السعيدي سعيدي|ouali/~الوالي|ouazzani wazzani ouazani/الوزاني وزاني|yousfi/اليوسفي يوسفي|bouazza/بوعزة|daoudi/الداودي داودي|zaoui/~الزاوي|moussaoui/الموساوي موساوي|haddaoui/الحداوي حداوي|mekki/~المكي ~مكي
omari/العمري عمري|ouafi wafi/~الوافي ~وافي|rami/~الرامي ~رامي|radi/~الراضي ~راضي|slaoui/السلاوي سلاوي|yacoubi yaacoubi/اليعقوبي يعقوبي|ziani/الزياني زياني|chaoui/~الشاوي ~شاوي|chami/~الشامي ~شامي|bahi/~الباهي ~باهي|azzouzi/العزوزي عزوزي|jamai/~الجامعي ~جامعي|ouahbi wahbi/الوهبي وهبي|soussi/~السوسي ~سوسي|raji/~الراجي ~راجي`;
const ID = new Map(), VAGUE = new Set();
ROWS.split(/[|\n]/).forEach((row, i) => { const [la, ar] = row.split('/'); for (const w of la.split(' ')) ID.set(w, i + 1); for (const w0 of ar.split(' ')) { const w = letters(w0.replace('~', '')); if (!ID.has(w)) ID.set(w, i + 1); if (w0[0] === '~') VAGUE.add(w); } });
/* Le numéro du nom, le même dans les deux écritures ; 0 : pas dans la table. */
export const given = (w) => ID.get(w) || 0;
export const vague = (w) => VAGUE.has(w);
/* « عبد الرحيم » s'écrit en deux mots, Abderrahim en un ; la lettre solaire avale le l. */
export const servant = (x, y) => (x === 'عبد' && /^ال../.test(y) ? x + (/^ال[تثدذرزسشصضطظن]/.test(y) ? y.slice(2) : y.slice(1)) : '');
