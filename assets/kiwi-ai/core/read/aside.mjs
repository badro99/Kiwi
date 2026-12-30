/* Kiwi AI · la question d'à côté : les mots sont connus, mais la réponse prévue parle d'autre chose.
 *
 *   « qui ferme ce soir ? »                    une personne, pas l'heure de fermeture
 *   « depuis quand on est en rupture »         un moment, pas une quantité
 *   « le plus gros remboursement »             un ticket, pas le total
 *   « les ventes de midi en Excel »            le fichier prend toute la journée
 *   « prévision, sans le 1er janvier »         un jour à ôter, pas le jour à prévoir
 *
 * Quand Kiwi sait répondre à la vraie question, il le fait ; sinon c'est à l'IA, qui voit la piste. */
import { motif as M, norm } from './norm.mjs';

const unsure = (best) => ({ ...best, conf: Math.min(best.conf, 0.5), strong: undefined, exact: undefined });
const WHENCE = M('depuis (?:quand|quelle heure|combien)|a partir de quand|since (?:when|what time)|how long (?:ago|since|have|has)|(?:men|mn) (?:imta|emta|we9tach|fo9ach)', '(?:من|منذ) (?:امتي|ايمتي|متي|وقتاش|فوقاش|اي ساعه)|شحال هادي');
const OPENS = M('(?:qui|who|chkoun|chkon) .{0,24}(?:ouvre|ouvert|ferme|fermait|opened|opens|open|closes?|closed|closing|7ell?|7al|ftah|fte7|sedd?|kaysedd?|ghaysedd?|sadd)', '(?:شكون|من|مين) .{0,24}(?<![\\u0621-\\u064a])(?:حل|حلات|فتح|فتحت|يفتح|سد|سدات|كيسد|غيسد|يغلق|اغلق|يسد)');
const INCOMETAX = M('ir|i r|income tax|impot sur (?:le |les )?revenus?|(?:da|tha)riba (?:3la )?(?:d)?dakhl', '(?:ال)?ضريبه علي (?:ال)?دخل|الاير|اي ار');
const PERWHO = M('(?:par|by|per) (?:fournisseu?rs?|vendors?|suppliers?|vendeu(?:r|se)s?|sellers?|clients?|customers?)|b kol (?:fournisseur|client)', '(?:حسب|ب ?كل) (?:ال)?(?:مورد|موردين|فورنيسور|زبون|بايع|بايعه)');
const PAST = M('etait|etaient|avait|was|were|kan|kant|kano|kanou', 'كان|كانت|كانو|كانوا');
const Z = M('(?:ticket|rapport|report|le|du|l|d) z|z (?:de )?(?:caisse|report|ticket)|zed', '(?:تيكي|تيكيت|تقرير|ال) ?(?:زد|زاد)|z'), DIFF = M('differences?|ecarts?|gap|far9|fer9|mismatch|correspond\\w*|match\\w*', '(?:ال)?(?:فرق|فارق)');
const TOOK = M('(?:a |ont |avait )?(?:pris|achete|commande|prend) (?:quoi|quels?|quelles?)|(?:qu est ce qu|quoi) .{0,24}(?:pris|achete|commande)|what (?:did|has|have) .{0,24}(?:buy|bought|order|ordered|get|take|took)|(?:chno|chnou|ach|x?chno) (?:chra|chrat|khda|khdat)', '(?:شنو|اشنو|اش|ماذا|ما الذي) .{0,16}(?:شرا|شرات|خدا|خدات|اشتري|اشترت|طلب|طلبت)');
const ODDCOST = M('imprevue?s?|inattendue?s?|exceptionnell?e?s?|unexpected|unplanned|unusual|surprise', 'غير (?:متوقعه?|منتظره?|عاديه?)|ما ?كانوش فالبال|طارئه?|مفاجئه?');
const BIGGEST = M('(?:le |la |les )?plus (?:gros|grosse|grand|grande|eleve|elevee)s?|biggest|largest|highest|single|kber|lkbir', '(?:ال)?اكبر|كبر|(?:ال)?اعلي');
const ABOUT = M('about|regarding|au sujet|a propos|concernant|manqu\\w*|missing|short|retards?|late|casse\\w*|broken|damaged|defect\\w*|abime\\w*|erreur|wrong|na9s\\w*|khas(?:sin|rin)|m2?khesser\\w*|3la', 'بخصوص|بشان|حول|على|علي|ناقص\\S*|خاصين|خاسر\\S*|غلط\\S*|تاخر\\S*|تاخير\\S*');
const BUT = M('sans|hors|sauf|excepte|excluding|exclud\\w*|without|except|minus|bla|men ghir|mn ghir', 'بلا|بدون|من غير|ما عدا|باستثنا|غير');
const RAIN = M('(?:il )?(?:a plu|pleuvait|pleut)|la pluie|rain\\w*|(?:kan(?:t)?|kat?i?tih|tahet|tah) (?:l |ch)?(?:chta|xta|chita)', '(?:كان\\S*|طاح\\S*|طايح\\S*|فيه?) (?:ال)?(?:شتا|مطر)');
const DOCKED = M('(?:dedui\\w*|retir\\w*|retenu\\w*|enlev\\w*) (?:de|du|sur|au) (?:son |leur |le )?(?:salaire|paie)|(?:deducted|docked|taken|cut) (?:from|off|out of)|t?n9es\\w* (?:mn|men) (?:l |s)?(?:salaire|salir|khelsa)', '(?:خصم\\S*|اقتطاع\\S*|اقتطع\\S*|تنقص\\S*|نقص\\S*|نقصت\\S*) (?:من|ف) ?(?:ال)?(?:راتب|اجر|صالير|خلصه)\\S*');
const COUNTED = '(?:crates?|caisses?|cartons?|box(?:es)?|boites?|bouteilles?|bottles?|sacs?|bags?|packs?|palettes?|pallets?|bidons?|cans?|cagettes?|karton\\w*|9er3a\\w*|sana?di9|sendou9|صندوق\\S*|كرطون\\S*|قرعه|قراعي|شكاره|خنشه|علبه|علب)';
const WHICHHOUR = M('(?:quelle|a quelle|which|what) (?:est l )?(?:heures?|hours?|time)|meilleure?s?|best|busiest|quietest|pire|worst|(?:ina|ach mn|chmn) (?:sa3a|we9t)', '(?:اي|شمن|اشمن|انا) (?:ساعه|وقت)|احسن|اضعف|افضل');

const CATCHUP = M('rattrap\\w*|catch(?:ing)? up|retard|behind|manque|reste|left|still need|n?dar[ae]k\\w*|ba9i', 'تدارك\\S*|ندارك\\S*|استدراك|متاخر\\S*|باقي\\S*|متبقي|ناقص\\S*');
const BUSINESSTAX = M('taxe? pro(?:f|fess\\w*)?|patente|business tax|professional tax', '(?:ال)?(?:رسم|ضريبه) (?:ال)?مهني\\S*|(?:ال)?باطنطا');
const INSTEAD = M('au lieu|a la place|instead|rather|plutot|etait|was|kan|bl?asst?|f ?blast?|3iwad|3wed|pas|not|contre', '(?<!^ ?)بدل(?! (?:ال)?(?:ثمن|تمن|سعر|اثمن))|بلاصه|بلاصت|فبلاصه|عوض|كان|من');
const MEAL = M('petits? dej\\w*(?: jeuners?)?|p tit dej|breakfasts?|brunchs?|(?:l)?ftour|(?:l)?ftor', '(?:ال)?(?:فطور|افطار)');
const BASKET = M('(?:ticket|panier|basket|receipt) moyen\\w*|average (?:ticket|basket|receipt|spend)|(?:moyenne|mo3addal|moyen) (?:d |du |dyal |de )?(?:l |t)?(?:ticket|panier|tiki)', '(?:معدل|متوسط) (?:ال)?(?:تيكي\\S*|تذكر\\S*|سله|فاتور\\S*)');
const FORDAY = /(?:pour|d ici|avant|by|before|for) (?:le|the) (\d{1,2})(?:er|st|nd|rd|th)?(?! ?(?:h|kg|g|dh|mad|%|pieces?|jours?|personnes?|\d)(?![a-z]))(?![a-z\d])/;
const upcoming = (n, today) => { for (let i = 1; n > 0 && n < 32 && i < 32; i++) { const x = new Date(Date.parse(today + 'T00:00:00Z') + i * 864e5); if (x.getUTCDate() === n) return x.toISOString().slice(0, 10); } return null; };

const PAIDBY = M('(?:par|en|by|with|in|b|bel|via) (?:la |l )?(?:carte|card|cb|tpe|especes?|cash|liquide|virement|transfer|cheques?|checks?|la ?cart|lakart|vir[eo]ment|nakd|na9d)|cash (?:expenses?|refunds?|depenses?)|(?:card|cash) refunds?|especes|vir[ea]ments?', '(?:ب|بال|ف|عن طريق )(?:ال)?(?:كارط\\S*|بطاق\\S*|كاش|نقد\\S*|شيك\\S*|تحويل\\S*|فيرمون|لاكارط|ليسبيس)|نقدا|كاش|نقدي\\S*');
const EXPECTED = M('tickets?|clients?|customers?|people|covers?|couverts?|personnes?|tiki\\w*|klyan\\w*|kliyan\\w*', '(?:ال)?(?:تيكي\\S*|تذكر\\S*|تذاكر|زبون\\S*|زبناء|زبائن|كليان\\S*|ناس)'), CLOSEDAY = /\b(?:the |le )?(?:31|\d{1,2}) ?(?:dec|jan|fev|mars|avr|mai|juin|juil|aout|sept|oct|nov|st|th|nd|rd|$)|dernier|last year|l an /;
const OVER = M('(?:plus|moins) de \\d+|(?:more|less|over|under|above) (?:than )?\\d+|(?:kter|a9al|9ell) (?:mn|men) \\d+', '(?:اكثر|كتر|اقل|قل) من \\d+|فوق \\d+'), WHATFOR = M('verif\\w*|confirm\\w*|check\\w*|review|papiers?|documents?|dossier|recap\\w*|declaration|contrat|demand\\w* (?:un |une |le |la )?(?:devis|facture|rdv|rendez)|meeting|rendez|appointment|rib|attestation', 'يراجع\\S*|يتاكد\\S*|تاكيد|وثائق|الوثائق|ملف|موعد|عقد|وراق\\S*');
const SPOILED = M('(?:li |lli |qui (?:a |ont )?|which |that )?(?:t?khse?r\\w*|kharb\\w*|perime\\w*|pourri\\w*|spoil\\w*|rott?en|wasted?|gaspill\\w*|gachis|pertes?|expired|thrown|jete\\w*|di3\\w*)', '(?:ال)?(?:مهدور\\S*|ضايع\\S*|خاسر\\S*|منتهي\\S*|فاسد\\S*|هدر)|(?:اللي |لي )?(?:خسر|خسرات|خسرو|ضاع|ضاعت|تلف|تلفت)'), CSV = M('csv'), CORPTAX = M('impots? (?:sur les societes|is)|(?:l |de l |d )is|i s|corporate (?:income )?tax|company tax', '(?:ال)?ضريبه (?:علي|ديال) (?:ال)?شركات|(?:ال)?ضريبه على (?:ال)?شركات');
const VERIFY = /(?<![a-z])(?:verif|check|confirm|revoi|relire|review)/, HELD = M('(?:commandes?|orders?|cmd|lkomand\\w*) (?:clients? )?(?:reserve\\w*|en attente|on hold|held|mises? de cote)|(?:commandes?|orders?) .{0,30}(?:en attente|on hold)', '(?:ال)?(?:طلبات|طلبيات|كوموندات) (?:ال)?(?:محجوز\\S*|معلق\\S*|في الانتظار)'), WHOLESHOP = M('ventes?|sales?|chiffre|recettes?|revenus?|revenue|turnover|lbi3|mabi3at|l?mdkhol|magasin|shop|cafe', '(?:ال)?(?:مبيعات|مدخول|بيع|رقم)|المحل|الحانوت');
const NOTANAME = M('noon|midi|midnight|minuit|morning|afternoon|evening|tonight|sba7|3chiya|lil', 'الصباح|الظهر|المساء|الليل|العشيه');

export function aside(best, c, prev) {
  if (best && best.decided && /^(?:promo_worth|lower_prices)$/.test(best.focus || '') && c.say(DOCKED)) return { ...unsure(best), decided: undefined };
  /* « si je ferme à 18 h le 31 » : ce jour-là, pas la moyenne de trois mois */
  if (best && best.focus === 'close_hours' && (CLOSEDAY.test(c.s0) || c.has('compare'))) return { ...unsure(best), decided: undefined };
  if (!best || best.reply || best.compose || best.decided || !(best.calls || []).length) return best;
  if (/^(?:how_to|sales|customers)$/.test(best.calls[0].name) && c.say(HELD)) return unsure(best);
  const { has, say, P, W } = c, k = best.calls[0], a = k.args || {}, n = k.name, one = best.calls.length === 1, L = prev && (prev.calls || []).slice(-1)[0], S = best.focus, asked = /^\d{4}-\d\d$/.test(P || '');
  if (best.calls.every((x) => x.name === 'stock')) {
    /* « stock burger » dans un café : ce plat-là, pas toute la liste de courses */
    if (one && !a.item && !a.category && /^(?:order|low)$/.test(a.what || '') && c.item() && !c.supplier() && !has('order', 'low', 'missing')) return unsure(best);
    if (say(WHENCE)) return unsure(best);
    /* « pour le 31, combien d'avocats et de menthe » : la même échéance pour chacun */
    if (P && /^(?:tomorrow|next_|rest_of_)|^\d{4}-/.test(P) && best.calls.some((x) => x.args.item && !x.args.until && !x.args.size)) return { ...best, calls: best.calls.map((x) => ({ ...x, args: { ...x.args, until: x.args.until || P } })) };
    const d = !P && FORDAY.exec(c.s0), day = d && upcoming(+d[1], W.today); if (day && best.calls.every((x) => x.args.item && !x.args.until && !x.args.size)) return { ...best, calls: best.calls.map((x) => ({ ...x, args: { ...x.args, until: day } })) };
    return best;
  }
  if (best.calls.every((x) => x.name === 'sales') && say(DIFF) && say(Z)) return unsure(best);
  /* « les remboursements par carte », « les dépenses en espèces » : la recherche ne sait pas trier par moyen de paiement */
  if ((n === 'expenses' || n === 'sales' && S === 'refunds') && say(PAIDBY) && a.by !== 'method') return unsure(best);
  /* « la marge des chemises » : tout le rayon, pas le premier article trouvé */
  if (n === 'item' && S === 'margin' && a.item && a.item !== 'all' && !a.category && c.cat() && !(c.item() || {}).full && !Object.keys(a).some((x) => x !== 'item')) return unsure(best);
  /* « l'avocat qui s'est perdu » : une perte, pas la marge du jus */
  if (/^(?:item|sales|supplier_prices)$/.test(n) && say(SPOILED) && !has('refund', 'discount', 'debt') && (c.item() || c.ingredient())) return unsure(best);
  if (say(DOCKED) && n !== 'team' && n !== 'change') return unsure(best);
  if (!one) return best;
  if (n === 'shop_info' && a.what === 'hours' && (say(OPENS) || has('howmuch') && !has('hour', 'day') && L && !(L.name === 'shop_info' && /^(?:hours|on_shift)$/.test((L.args || {}).what || '')))) return unsure(best);
  if (n === 'sales' && a.by === 'seller' && say(OPENS)) return unsure(best);
  if (n === 'shop_info' && a.what === 'on_shift' && say(PAST)) return unsure(best);
  if (n === 'taxes' && say(INCOMETAX) && /^(?:vat|cnss|dates)$/.test(a.what || '') && !(a.what === 'dates' && W.regime === 'ae')) return unsure(best);
  /* un seuil « en janvier », quand janvier n'a pas commencé : ni novembre, ni janvier dernier */
  if (n === 'profit' && /^(?:break_even|fixed)$/.test(S || '') && asked && (a.period !== P || P < W.today.slice(0, 7) && P.slice(5) < W.today.slice(5, 7) && !/\d{4}/.test(c.s0) && Number(W.today.slice(5, 7)) - Number(P.slice(5)) > 6)) return unsure(best);
  if (n === 'file' && (c.hours || say(PERWHO) || a.kind === 'sales' && (say(MEAL) || c.cat() && !a.category))) return unsure(best);
  if (n === 'sales') {
    if (S === 'refunds' && say(BIGGEST)) return unsure(best);
    if (say(RAIN)) return unsure(best);
    if (S === 'two_days' && say(BASKET)) return unsure(best);
    if (a.by === 'method' && L && L.name === 'expenses' && !has('sale', 'did')) return unsure(best);
    /* « les ventes entre 12h et 14h aujourd'hui, au rush » : ces heures-là, ce jour-là */
    if (a.by === 'hour' && S !== 'day_parts' && c.hours && /^\d+-\d+$/.test(c.hours) && P && !say(WHICHHOUR)) return { ...best, calls: [{ name: 'sales', args: { period: P, hours: c.hours } }], focus: has('average') ? 'average' : has('ticket') ? 'tickets' : null };
  }
  /* « et en nombre de tickets ? » après une prévision : encore la prévision */
  if (L && L.name === 'forecast' && (n === 'sales' && S === 'tickets' || n === 'customers' && a.what === 'count') && say(EXPECTED) && (!P || n === 'customers')) return unsure(best);
  if (n === 'taxes' && say(CORPTAX) && W.regime === 'ae') return unsure(best);
  if (n === 'cash_ahead' && say(BUSINESSTAX)) return unsure(best);
  if (n === 'file' && say(CSV)) return unsure(best);
  /* « celle qui doit plus de 100 » : personne n'est nommé */
  if (n === 'message' && say(OVER) && !c.client()) return unsure(best);
  if (n === 'message' && a.kind === 'supplier_order' && (say(WHATFOR) || VERIFY.test(norm(c.raw))) && !has('order')) return unsure(best);
  /* « sa note et son numéro » : deux choses demandées sur la même personne */
  if (n === 'customers' && a.name && S === 'points' && has('phone')) return unsure(best);
  /* « à midi » n'est pas un fournisseur */
  if (n === 'change' && a.kind === 'expense' && a.supplier && !c.supplier() && NOTANAME.test(` ${String(a.supplier).toLowerCase()} `)) { const { supplier, ...rest } = a; return { ...best, calls: [{ name: n, args: rest }] }; }
  /* « rattraper l'objectif » : celui du mois en cours, même le 24 */
  if (n === 'goal' && !a.month && !a.amount && !P && say(CATCHUP)) return { ...best, calls: [{ name: n, args: { ...a, month: W.today.slice(0, 7) } }] };
  if (n === 'customers' && a.name && say(TOOK)) return /buys/.test(a.what || '') ? best : unsure(best);
  if (n === 'expenses' && say(ODDCOST)) return unsure(best);
  if (n === 'message' && a.kind === 'supplier_order' && say(ABOUT) && !has('order')) return unsure(best);
  if (n === 'forecast' && /^\d{4}-\d\d-\d\d$/.test(a.period || '') && say(BUT)) return unsure(best);
  /* « pourquoi ça baisse ? » après un seul article : la cause cherchée est la sienne */
  if (n === 'why_changed' && L && L.name === 'sales' && ((L.args || {}).item || (L.args || {}).category || (L.args || {}).seller || (L.args || {}).hours) && !say(WHOLESHOP) && !P) return unsure(best);
  if (n === 'why_changed' && L && L.name === 'sales' && (/^(?:refunds|exchanges|least|worst)$/.test(prev.focus || '') || (L.args || {}).order) && !has('sale')) return unsure(best);
  /* deux prix dits, un seul compris : le deuxième article n'a pas été reconnu */
  if (n === 'change' && a.kind === 'price' && !a.percent && !say(INSTEAD) && c.any.length > 1) { const own = new Set((JSON.stringify(a).match(/\d+(?:\.\d+)?/g) || []).map(Number)); if (c.any.some((v) => v >= 2 && !own.has(v))) return unsure(best); }
  /* « livré avec 1 caisse de moins » : une caisse, pas un dirham */
  if (n === 'change' && a.kind === 'expense' && a.amount > 0 && !c.dh.length && new RegExp(`(?<![\\d.])${String(a.amount).replace('.', '\\.')} ?${COUNTED}(?![a-z\\u0621-\\u064a])`).test(c.s0) && !c.any.some((v) => v !== a.amount && v >= 10)) return unsure(best);
  return best;
}
