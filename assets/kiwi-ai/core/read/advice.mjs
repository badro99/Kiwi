/* Kiwi AI · une question de savoir-faire (« comment motiver mon équipe ? », « que faire quand un client refuse de payer ? »).
 *
 * Elle nomme l'équipe, un client ou l'heure du midi, mais ne demande ni un chiffre ni une page de Kiwi : ouvrir « ajouter un
 * employé » ou les ventes de midi y répondrait à côté, avec assurance. Elle va à l'IA, qui donne un conseil général. */
import { motif as M } from './norm.mjs';

const HOW = M('comment|cmt|cmnt|commen|how (?:do|can|to|should|could|would)|(?:best|good|right) way to|(?:meilleure|bonne) (?:facon|maniere) de|ki(?:fach|fash|fax|f)|tips?|conseils?|idees?|ideas?', 'كيفاش|كيف|كيفيه|طريقه|احسن طريقه|افضل طريقه|نصايح|نصيحه|افكار');
/* Des gestes qui se font avec des gens, jamais avec la caisse. */
const PEOPLE = M('repondre? (?:a|aux?)|former|motiver|encourager|calmer|apaiser|convaincre|rassurer|accueillir|remercier|reagir|m excuser|s excuser|refuser (?:poliment )?(?:une?|de)|dire non|'
  + '(?:reply|respond|answer)(?:ing)?(?: to)?|train(?:ing)?|motivat\\w+|encourag\\w+|calm(?:ing)?(?: down)?|convinc\\w+|reassur\\w+|welcom\\w+|thank(?:ing)?|apologi[sz]\\w+|(?:politely )?(?:refuse|decline)|say no|'
  + 'n?jaweb|n?jawb|nredd? 3la|nrod 3la|n3ell?e?m|n3llem|nformer|nmotiver|nchej+e?3|n9ne3|nhedd?en|nchker|nt3amel',
  '(?:ال)?رد علي|ارد علي|نرد علي|اجيب علي|نجاوب|اتعامل مع|نتعامل مع|(?:ال)?تعامل مع|ادرب|ندرب|تدريب|نعلم|احفز|نحفز|تحفيز|نشجع|اشجع|تشجيع|اقنع|نقنع|اهدي|نهدن|اشكر|نشكر|اعتذر|نعتاذر|ارفض بلطف');
/* Gérer, organiser, éviter : seulement un client difficile, une file, une dispute. « gérer mon stock » reste la page de Kiwi. */
const HANDLE = M('gerer|traiter|organiser|eviter|empecher|faire face|reduire|raccourcir|handl\\w+|deal(?:ing)? with|manag\\w+|organi[sz]\\w+|avoid\\w*|prevent\\w*|stop|reduc\\w+|shorten|nnedd?em|nnezz?em|ngerer|nt3amel|n9ess?er|nmne3|n7bess?', 'انظم|ننظم|تنظيم|ادير|ندبر|نسير|اسير|تسيير|اتجنب|نتجنب|تجنب|نتفادي|اتفادي|امنع|نمنع|اقلل|ننقص|اتعامل|نتعامل');
const TROUBLE = M('files?(?: d ?attente)?|queues?|line|lines|attente|attendent|wait(?:ing|s)?|rush|bouscul\\w+|conflits?|disputes?|bagarres?|fights?|plaintes?|reclamations?|complain\\w*|en colere|enerve\\w*|mecontent\\w*|impoli\\w*|difficiles?|agressi\\w+|angry|rude|upset|difficult|aggressive|m3esseb\\w*|m3asseb\\w*|'
  + '(?:clients?|clientes?|gens|customers?|people|guests?|klyan|kliyan|lklyan|lkliyan) (?:qui |who |that |li )?(?:part\\w*|s en vont|leav\\w+|walk\\w*|kaymchi\\w*|kaykhorj\\w*|y?mchi\\w*)|(?:une?|a|an|chi) (?:clients?|cliente|customer|guest|klyan|kliyan)|l?saff?|sffa?|la ?chaine',
  'الطابور|طابور|الصف|الانتظار|انتظار|الزحام|زحام|الازدحام|شجار|نزاع|شكوي|شكاوي|شكايه|غاضب\\S*|معصب\\S*|صعب المراس|وقح|زبون|كليان|يغادرون|كيمشيو');
const WHATDO = M('(?:que|quoi) faire (?:quand|si|avec|lorsqu\\w*|face)|(?:je|on) fais quoi (?:quand|si|avec)|what (?:should|can|do|could|must) (?:i|we) do (?:when|if|about|with)|what to do (?:when|if|about|with)|(?:ach|ash|chno|chnou|achno) (?:khassni |n9der )?n?dir (?:ila|ida|mli|melli|fach|m3a)',
  '(?:ماذا|ما الذي) (?:افعل|اعمل|علي ان افعل|يجب ان افعل) (?:اذا|عندما|حين|لو|مع)|(?:شنو|اش) (?:خاصني )?ندير (?:الا|الي|اذا|ملي|فاش|مع|لا)');
const SOMEONE = M('clients?|clientes?|serveu(?:r|se)s?|employe\\w*|equipe|cuisinier\\w*|vendeu(?:r|se)s?|livreurs?|voisins?|customers?|regulars?|guests?|waiters?|waitress\\w*|staff|employees?|cook|chef|seller|team|neighbou?rs?|klyan|kliyan|lklyan|lkliyan|serbay\\w*|khdd?am\\w*|lkhdd?am\\w*', 'زبون\\S*|الزبون|الزبناء|الزباين|كليان|الكليان|نادل\\S*|النادل|سرباي\\S*|السرباي|موظف\\S*|الموظف|عامل|العامل|خدام\\S*|الخدام\\S*|طباخ\\S*|الجيران|جار');
/* Ce qui reste une question sur les comptes ou sur une page de Kiwi. */
const BOOKS = M('doit|doivent|devoir|dette\\w*|impaye\\w*|credit|owes?|owing|debts?|kaysal\\w*|katsal\\w*|rembours\\w*|refund\\w*|factures?|invoices?|receipts?|tickets?|combien|how (?:much|many)|ch7al|chhal|ajouter|add|nzid|supprimer|delete|remove', 'كيسال\\S*|كتسال\\S*|مدين\\S*|دين|ديون|كريدي|استرجاع|ارجاع|استرداد|فاتوره|فاكتور\\S*|شحال|كم|نزيد|اضيف|اضافه|احذف|نحيد');
const PAGES = new Set(['employee', 'clients', 'loyalty', 'tables', 'reports']), NEVER = new Set(['change', 'message', 'tax_rule', 'taxes', 'salary']);

export function advice(s, best) {
  if (!best || best.decided) return false;
  const k = (best.calls || [])[0]; if (best.reply ? best.reply !== 'outside' : !k || NEVER.has(k.name) || (k.name === 'how_to' && !PAGES.has(k.args.topic))) return false;
  const books = BOOKS.test(s), how = HOW.test(s);
  return how && PEOPLE.test(s) && !books || how && HANDLE.test(s) && TROUBLE.test(s) && !books || WHATDO.test(s) && SOMEONE.test(s) && !/\b(?:doit|owes?|kaysalni|katsalni)\b|كيسالني|كتسالني/.test(s);
}
