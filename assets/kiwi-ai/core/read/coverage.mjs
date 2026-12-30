/* Kiwi AI · relire la portée de la demande après les découpages.
 * Un nom dans une fiche ne suffit pas : la fiche doit aussi savoir quoi en faire. */
import { motif as M, norm } from './norm.mjs';
import { goodsWord, tokens } from './names.mjs';
import { match } from '../match.mjs';
import { add, addMonth } from '../period.mjs';

const REQUESTINFO = M('combien|pourquoi|quel(?:le)?s?|quand|comment|est ce|puis je|dois je|how|why|which|when|what|did (?:i|we)|is there|have (?:i|we)|list|show me|ch7al|chhal|3lach|chno|achmen|wach|wash', 'شحال|بشحال|كم|بكم|علاش|لماذا|كيف|متي|اشمن|شنو|هل|واش');
const PROMOFILTER = M('only|just for|uniquement|seulement|exclusivement|ghir|ghi|(?:pour|for|l) (?:les |des |the |my )?(?:clients?|customers?|people|students?|etudiants?|nas|kliyan\\w*)', 'غير (?!(?:ال)?(?:ثمن|سعر))|غي|فقط|للزب\\S*|للكليان|للناس|للطلبه');
const DELTAASK = M('(?:should i|do i|can i|wach|wash|ila) (?:raise|increase|reduce|lower|add|n?zid|n9es|n9as)|n(?:zid|9es|9as)', '(?:واش |هل )?(?:نزيد|نقص|ارفع|اخفض)');
const SPLITWORD = M('split|divis\\w*|partager|separer|9sem|n9sem', 'قسم|تقسيم|اقسم|نقسم');
const ASKACTION = M('comment|cmt|how (?:to|do i|can i|should|would|could i)|kifach|kifash|kifax|kif|should (?:i|we)|do (?:i|we)|dois je|est ce que je|can (?:i|we)|would (?:i|we)|if (?:i|we)|si (?:je|j|on)|ila (?:n|z)\\w*|wach (?:n|khass|ymken)\\w*', 'كيفاش|كيف|كيفيه|طريقه|هل|اذا|لو|الا (?:ن|ز)\\S*|واش (?:ن|خاص|يمكن)\\S*');
const COMBODEAL = M('packs?|combos?|bundles?|ensemble|together|lot de|bjouj|bjoj|mjmou3in', 'باك|كومبو|مجموعين|بجوج|معا');
const HIDEWORD = M('enleve\\w*|retire\\w*|supprim\\w*|exclu\\w*|remove|exclude|take out|leave out|7[iy]+e?d|7yed|7eyyed', 'حيد|حيدي|نحي|استبعد|احذف|ازل');
const RANKREF = M('liste|classement|resultats?|top|list|ranking|results?|lista|llista|tartib', 'لايحه|قايمه|ترتيب|نتائج|نتايج|ليسته|ليستا|توب');
const OWNMENU = M('menu|carte|catalog\\w*|caisse|till|catalogue|lmenu|lcaisse', 'منيو|مونو|قائمه الطعام|صندوق|كيسا|كاتالوج');
const SHOPLAW = M('legal\\w*|lois?|droit du travail|law|notice period|preavis|9anoun\\w*|9anon\\w*', 'قانون\\S*|مدونه الشغل|مهله الاشعار');
const EXCHANGEW = M('echang\\w*|exchang\\w*|swaps?|tbdil\\w*|tebdil\\w*', 'استبدال\\S*|استبدل\\S*|تبديل\\S*|تبدال');
/* Ce qui est dit et que la fiche ne sait pas porter : une heure sans « h », un cadeau, un moyen de paiement, un montant. */
const BAREHOUR = M('(?:avant|apres|before|after|b4|9bel|9bl|qbel|mora|mor|b3d|ba3d) (?:l |les )?(?:[1-9]|1\\d|2[0-3])(?! ?(?:\\d|h|am|pm|j|jours?|days?|mois|months?|ans?|years?|dh|dhs|mad|%|/|er|st|nd|rd|th|janv\\w*|fev\\w*|mars|avr\\w*|mai|juin|juil\\w*|aou\\w*|sept\\w*|oct\\w*|nov\\w*|dec\\w*|jan\\w*|feb\\w*|mar\\w*|apr\\w*|may|jun\\w*|jul\\w*|aug\\w*))', '(?:قبل|بعد|مورا) (?:ال)?ساعه (?:ال)?(?:واحده|وحده|ثانيه|ثالثه|رابعه|خامسه|سادسه|سابعه|ثامنه|تاسعه|عاشره|حاديه|جوج|تلاته|ربعه|خمسه|سته|سبعه|تمنيه|تسعود|عشره)');
/* « après le 20 » n'est pas le 20 : c'est du 21 à aujourd'hui. « avant le 12 » n'a pas de début : on ne le devine pas. */
const UPTODATE = M('avant et apres|before and after|(?:avant|before|9bel|9bl|qbel|qbl) (?:le |the |nhar |l )?(?:\\d|lundi|mardi|mercredi|jeudi|vendredi|samedi|dimanche|mon|tue|wed|thu|fri|sat|sun)\\w*', 'قبل و ?بعد|(?:قبل|من قبل) (?:يوم |نهار )?(?:ال)?(?:\\d|اثنين|تلات|ثلاثاء|اربعاء|خميس|جمعه|سبت|احد|حد)\\S*');
const PASTDATE = M('(?:apres|after|mora|mor|b3d|ba3d) (?:le |the |nhar |l )?(?:\\d|lundi|mardi|mercredi|jeudi|vendredi|samedi|dimanche|mon|tue|wed|thu|fri|sat|sun)\\w*', '(?:بعد|من بعد|مورا) (?:يوم |نهار )?(?:ال)?(?:\\d|اثنين|تلات|ثلاثاء|اربعاء|خميس|جمعه|سبت|احد|حد)\\S*');
const CHEQUEW = M('cheques?|checks?|chi?kat?|chik', '\\S*شيك\\S*'), RENTW = M('loyers?|rent|l?kra', '\\S*كراء?'), TRANSFERW = M('virements?|transfers?|wire|virma\\w*', '\\S*(?:تحويل|فيرمان)\\S*'), LOANW = M('prets?|credits?|emprunt\\w*|loans?|mensualites?|kridi|9ard|qard', '\\S*(?:قرض|كريدي|سلف)\\S*');
const GIFTW = M('gratuit\\w*|offerte?s?|free|for free|fabor|faboor|cadeaux?|gift', 'فابور|مجان\\S*|هديه|كادو'), PAIDBY = M('(?:par|en|by|in|b) (?:carte|cb|card|especes?|cash|cheques?|virement)|(?:card|cash) only|carte uniquement|especes uniquement', '(?:ب|بال)(?:كارط|كارت|كاش|نقد|بطاقه|شيك)\\S*');
const BYPHONE = M('whats ?app|wtsp|watsap|sms|par mail|by email|sans (?:l |le |la )?imprimer|without printing', 'واتساب|واتس|بلا طباعه|بدون طباعه'), ACCOUNTW = M('comptes?|account|solde|balance|credit|doit|owes?|3lih|kaysal', 'حساب\\S*|رصيد\\S*|عليه|كريدي');
const SENDTO = M('(?:envoi\\w*|envoy\\w*|send|sift|sifet|seft|rsel) (?:\\S+ ){0,3}(?:rappel|reminder|relance|tadkir)', '(?:ارسل|صيفط|سيفط|بعث) (?:\\S+ ){0,3}(?:تذكير|رابيل)');
const DISCOUNTHOW = M('remises?|reductions?|discounts?|rabais|promo\\w*|solde\\w*|takhfid\\w*', 'خصم|تخفيض\\S*|برومو|روميز|صولد');
const SPECIFICMSG = M('(?:pour|sur|concernant|que|about|regarding|that|for|3la|bach|bli) (?!lui |elle |her |him |le client|the customer)\\S+|confirm\\w*|reserv\\w*|annonc\\w*|tell|telling|dis lui|goul li\\w*', 'بخصوص|حول|بشان|تاكيد|حجز|قول|قل|اخبر\\S*|بلي|باش|علي');
const FILESALES = M('ventes?|sales|chiffre d affaires|l?bi3|l?mabi3at', 'مبيعات|بيع'), FILESPEND = M('depenses?|expenses?|achats?|purchases?|l?masarif', 'مصاريف|مشتريات|نفقات');
const SCOPEJOIN = / (?:et|avec|plus|and|with|w|o|\+|و|مع) | و(?=[\u0621-\u064a]{3,})/;
const MINUTESAID = /(?:^|[^\d])(?:[01]?\d|2[0-3])\s*(?::|س|h(?:eure)?s?)\s*(?:0[1-9]|[1-5]\d)(?!\d)|\d\s*(?:h|heures?|hours?|ساعه)?\s*(?:et demie|et quart|ونص|والنصف|والربع|w nos|w reb3)/i;
const FLOATLESS = M('(?:hors|sans|moins|without|excluding|minus|less|bla|mn ghir) (?:le |la |the |l )?(?:fond[s]? (?:initial|de caisse)|(?:opening |starting |cash )?float|lfond|fond)', '(?:بدون|دون|بلا|من غير|ناقص) (?:احتساب )?(?:ال)?(?:رصيد البدايه|رصيد الافتتاح|المبلغ الاولي|الفون|فون)');
const SHIFTHOURS = M('heures?|hours?|hrs|swa[yie]*3|swaya3', 'ساعه|ساعات\\S*|سوايع\\S*');
const PASTPAY = M('(?:j ai|on a|avons|deja) (?:verse|paye|regle)\\w*|(?:did|have) (?:we|i) (?:actually )?pa(?:y|id)|paid out|already paid|khe?ll?e?sna', 'خلصنا|خلصت|دفعنا|صرفنا|تم (?:دفع|صرف)|ادينا');
const COSTANDRENT = M('(?:charges?|frais|couts?) fixes?|fixed (?:costs?|expenses?|charges?)|masarif (?:tabta|fixes?)', '(?:مصاريف|تكاليف) (?:ال)?(?:ثابته|قاره|فيكس)');
const WOMENONLY = M('female (?:clients?|customers?)|women (?:clients?|customers?)|clientes?|clienta|kliana|kliyana', 'زبونه|زبونات|عميله|عميلات|كليانه|كليانات|كليونه|كليونات');
const RETURNSW = M('retours?|returns?|rjou3|rojou3|rje3\\w*', 'مرتجعات|ارجاع|رجوع|روتور\\S*');

/* « tu peux mettre le café à 15 ? » : un ordre poli, pas une question. */
const POLITE = /^\s*(?:(?:est[- ]ce que )?(?:tu peux|vous pouvez|peux[- ]tu|pouvez[- ]vous|tu pourrais|pourrais[- ]tu|pourriez[- ]vous)|(?:can|could|would) you|(?:wach |wash )?(?:t9der|te9der|ta9der|t9edr)|(?:واش )?(?:تقدر|تقدري)|هل يمكنك|(?:s['’]il (?:te|vous) pla[iî]t|please|pls|svp|stp|3afak|عافاك)|rappelle|rappelez|remind|fekk?e?r\w*|فكرني|ذكرني|mets|mettez|set|change|ajoute[rz]?|add|note|zid|زيد|دير|dir|passe|augmente|baisse|raise|lower)(?![\p{L}\d])/iu;

/* Deux fichiers ne savent pas filtrer un rayon, une personne ou une heure.
 * Deux mois consécutifs donnent un intervalle, jamais les mois entre deux dates éloignées. */
function pairFiles(r, c, less) {
  const { has, say, ps } = c, s = c.s0;
  if (has('tax', 'vat') && c.W.takesVat === false && r.calls.some((x) => x.args.kind === 'accountant')) return has('vat') && say(FILESALES) && r.calls.length === 1 ? { ...r, focus: 'no_vat_file' } : less(r);
  if (!say(FILESALES) || !say(FILESPEND) || !SCOPEJOIN.test(s)) return r.calls.some((x) => x.name !== 'file') ? less(r) : r;
  if (c.hours || c.item() || c.cat() || c.person() || c.supplier() || c.client() || has('compare', 'tax', 'vat', 'salary', 'stock', 'discount', 'refund', 'cancel', 'method', 'channel') || / (?:pdf|csv) /.test(s) || !ps.length || ps.length > 2) return less(r);
  const [a, b] = [...ps].sort(); if (b && (!/^\d{4}-\d\d$/.test(a) || addMonth(a, 1) !== b)) return less(r);
  return { ...r, calls: ['sales', 'expenses'].map((kind) => ({ name: 'file', args: { kind, period: b ? a + '..' + b : a, format: 'xlsx' } })), focus: null, focuses: undefined, both: true };
}

/* Une suite après un classement peut retrancher un rayon, sans jamais toucher au menu. */
function listedExcept(r, c, prev, less) {
  const last = prev && prev.calls && prev.calls.length === 1 && prev.calls[0];
  if (!last || last.name !== 'sales' || !/^(?:item|category)$/.test(last.args.by || '') || !c.say(HIDEWORD) || c.say(OWNMENU)) return null;
  const it = c.item(), cat = c.shelf(), x = it && it.full ? it : cat && cat.full ? cat : it, a = last.args;
  if (!x || x.names.length !== 1 || x.other || c.P || c.hours || a.order === 'none' || a.by === 'category' && x !== cat || !c.say(RANKREF) && !c.has('remove')) return less(r);
  const off = [...new Set([...(a.except || '').split(', ').filter(Boolean), x.names[0]])]; if (off.length > 4) return less(r);
  return { ...r, calls: [{ name: 'sales', args: { ...a, except: off.join(', ') } }], focus: prev.focus || null, focuses: undefined, decided: undefined };
}

/* Un filtre présent dans une seule moitié ne couvre pas forcément l'autre.
 * Les totaux par vendeur ne donnent pas les achats d'un client, ni l'inverse. */
function scopeMismatch(c, calls) {
  const sales = calls.filter((x) => x.name === 'sales'), clients = calls.filter((x) => x.name === 'customers');
  if (c.has('client') && calls.some((x) => x.name === 'stock' && x.args.item) && !c.has('stock', 'left')) return true;
  if (sales.length && sales.length < calls.length && sales.some((x) => x.args.seller) && calls.some((x) => x.name === 'cancellations' && !x.args.person)) return true;
  if (sales.length > 1 && c.ps.length <= 1 && !c.has('compare')) {
    for (const key of ['seller', 'channel', 'hours', 'size']) if (sales.some((x) => x.args[key]) && !sales.every((x) => x.args[key])) return true;
    if (sales.some((x) => x.args.by === 'method') && sales.some((x) => x.args.by !== 'method' && (x.args.category || x.args.item))) return true;
  }
  if (sales.length && clients.some((x) => x.args.name) && !sales.some((x) => x.args.seller)) return true;
  if (clients.some((x) => x.args.what === 'best') && (c.item() || c.cat() || tokens(c.rest).some((w) => w !== 'the' && goodsWord(w)))) return true;
  if (c.group && !sales.length && calls.some((x) => x.name === 'team' && x.args.person) && c.has('sale') && !c.has('salary')) return true;
  return false;
}

/* Un classement ne connaît pas le genre des clients.
 * Sans texte, la fiche client envoie toujours une invitation à revenir. */
export function specificRequest(best, c) {
  if (best?.calls?.some((x) => x.name === 'customers' && !x.args.name && x.args.what === 'best') && WOMENONLY.test(norm(c.raw))) return true;
  return best?.calls?.some((x) => x.name === 'message' && /^(?:client|win_back)$/.test(x.args.kind) && !x.args.text) && (c.say(SPECIFICMSG) || c.say(DISCOUNTHOW) || c.hours || c.dh.length);
}

export function readCoverage(r, c, prev, less, text) {
  if (!r) return r;
  const calls = r.calls || [], changes = calls.filter((x) => x.name === 'change'), s = c ? c.s0 : norm(text);
  /* Même les corrections et les ordres multiples passent ici. Aucune fiche à préparer en cas de doute. */
  if (changes.length) {
    const stop = () => ({ ...less(r), calls: [] });
    const correction = prev?.calls?.length === 1 && prev.calls[0].name === 'change' && /^(?:et|and|o|w|و)\s/.test(s.trim()) && !/\d/.test(s) && calls.length === 1 && changes[0].args.kind === prev.calls[0].args.kind;
    if (!correction && (/[?؟]/.test(text) && !POLITE.test(text) || REQUESTINFO.test(s.trim().split(' ').slice(0, 3).join(' '))) || ASKACTION.test(s) || c && c.has('how', 'why') && !changes.every((x) => x.args.kind === 'note')) return stop();
    if (c && changes.some((x) => /^(?:price|promo|hide)$/.test(x.args.kind))) {
      if (changes.some((x) => x.args.kind !== 'hide') && (PROMOFILTER.test(s) || c.has('promo') && changes.some((x) => x.args.new_price && x.args.items?.length > 1))) return stop();
      if (calls.length === 1 && (c.hours && changes[0].args.kind !== 'hide' || c.P && !changes[0].args.date && !/^(?:today|now)$/.test(c.P) || COMBODEAL.test(s) || / \+ (?=\p{L})/u.test(s))) return stop();
      if (changes.some((x) => x.args.kind === 'hide') && c.say(RANKREF) && !c.say(OWNMENU) && !prev) return stop();
    }
  }
  if (c && changes.length && (c.say(GIFTW) && changes.some((x) => /^(?:price|promo)$/.test(x.args.kind)) || c.say(SENDTO) && c.client() && changes.some((x) => x.args.kind === 'reminder'))) return { ...less(r), calls: [] };
  if (!c || !r.sure) return r;
  const { say, has, W } = c, one = calls.length === 1, k = calls[0], a = k && k.args || {};
  if (r.reply === 'others' && say(SHOPLAW)) return { ...less(r), reply: undefined };
  /* La banque nommée en passant : la question porte sur les chèques, le loyer ou un virement attendu. */
  if (r.reply === 'bank' && (say(CHEQUEW) || say(RENTW))) return { ...less(r), reply: undefined };
  if (one && k.name === 'profit' && r.focus === 'loan' && say(TRANSFERW) && !say(LOANW)) return { ...r, reply: 'bank', calls: [], focus: null, focuses: undefined };
  if (!k || r.reply) return r;
  if (k.name === 'item' && a.price && say(DELTAASK) && !has('margin', 'profit')) return less(r);
  if (prev && one && (k.name === 'sales' || a.kind === 'hide')) {
    const x = listedExcept(r, c, prev, less); if (x) return x.sure ? x : { ...x, calls: [] };
    if (a.kind === 'hide' && say(RANKREF) && !say(OWNMENU)) return { ...less(r), calls: [] };
  }
  if (calls.some((x) => /^(?:sales|cancellations|expenses)$/.test(x.name)) && MINUTESAID.test(c.raw.normalize('NFKC').replace(/[٠-٩]/g, (v) => String(v.charCodeAt(0) - 1632)))) return less(r);
  if (!c.hours && c.ps.length === 1 && /^(?:\d{4}-\d\d-\d\d|last_\w+day)$/.test(c.P || '') && (UPTODATE.test(norm(c.raw)) || PASTDATE.test(norm(c.raw))) && calls.some((x) => /^(?:sales|cancellations|expenses|profit|customers|team)$/.test(x.name))) {
    if (UPTODATE.test(norm(c.raw)) || !/^\d/.test(c.P) || add(c.P, 1) > W.today || has('compare') || !calls.every((x) => x.args.period === c.P)) return less(r);
    return readCoverage({ ...r, calls: calls.map((x) => ({ ...x, args: { ...x.args, period: add(c.P, 1) + '..' + W.today } })) }, { ...c, P: add(c.P, 1) + '..' + W.today, ps: [add(c.P, 1) + '..' + W.today] }, prev, less, text);
  }
  if (!c.hours && say(BAREHOUR) && calls.some((x) => /^(?:sales|cancellations|expenses)$/.test(x.name))) return less(r);
  if (say(PAIDBY) && calls.some((x) => x.name === 'file' && /^(?:sales|accountant)$/.test(x.args.kind))) return less(r);
  if (calls.some((x) => x.name === 'how_to' && (x.args.topic === 'printer' && say(BYPHONE) || x.args.topic === 'clients' && say(DISCOUNTHOW)))) return less(r);
  if (calls.some((x) => x.name === 'message' && x.args.kind === 'debt') && (c.dh.length || / \d{2,}(?= )/.test(` ${c.rest} `))) return less(r);
  if (one && k.name === 'cheques' && SCOPEJOIN.test(s) && say(ACCOUNTW)) return less(r);
  if (say(EXCHANGEW) && calls.some((x) => x.name === 'sales') && r.focus !== 'exchanges') return W.shelves && one && !a.item && !a.category ? { ...r, calls: [{ name: 'sales', args: a.period ? { period: a.period } : {} }], focus: 'exchanges' } : less(r);
  if (calls.some((x) => x.name === 'file')) return pairFiles(r, c, less);
  if (calls.some((x) => x.name === 'how_to' && (x.args.topic === 'price' && say(DISCOUNTHOW) || say(SPLITWORD) && say(EXCHANGEW) || x.args.topic === 'split' && (c.size || has('refund'))))) return less(r);
  if (c.flags.perMonth && !c.P && say(COSTANDRENT) && calls.some((x) => x.name === 'profit') && calls.every((x) => x.name === 'profit' || x.name === 'expenses' && /loyer|rent|kra|كرا/.test(x.args.about))) return { ...r, calls: [{ name: 'profit', args: { period: 'last_month' } }], focuses: undefined, focus: 'fixed' };
  if (scopeMismatch(c, calls)) return less(r);
  if (!one) return r;
  if (k.name === 'shop_info' && a.what === 'drawer' && say(FLOATLESS)) return { ...r, focus: 'no_float' };
  if (k.name === 'team' && r.focus === 'payroll' && say(PASTPAY)) return less(r);
  if (k.name === 'team' && (!a.what || a.what === 'overtime') && SCOPEJOIN.test(s) && /suppl|heures? sup|extra hours|overtime|zay|اضافي|زايد/.test(s)) {
    const parts = s.split(SCOPEJOIN); if (parts.some((x) => SHIFTHOURS.test(x) && !/sup|extra|overtime|zay|اضافي|زايد/.test(x))) {
      const { what, ...args } = a; args.period ||= 'this_week';
      return { ...r, both: true, calls: [{ name: 'team', args }, { name: 'team', args: { ...args, what: 'overtime' } }], focuses: ['hours_worked', null], focus: null };
    }
  }
  if (k.name === 'expenses' && a.about && say(COSTANDRENT) && SCOPEJOIN.test(s)) {
    if (c.ps.length !== 2 || !c.ps.every((p) => /^\d{4}-\d\d$/.test(p)) || a.supplier || !/loyer|rent|kra|كرا/.test(a.about)) return less(r);
    return { ...r, both: true, calls: c.ps.map((period) => ({ name: 'profit', args: { period } })), focuses: ['fixed_month', 'fixed_month'], focus: null };
  }
  /* Un plat, même absent de la carte, ne devient pas son ingrédient. */
  if (k.name === 'stock' && a.item && (W.ingredients || []).includes(a.item) && !c.rest.includes(norm(a.item))) {
    const x = c.item();
    if (x?.full && x.names.length === 1 && x.said.length > 1 && (c.rest.includes(norm(x.names[0])) || c.rest.includes(x.said.join(' ')))) return { ...r, calls: [{ ...k, args: { ...a, item: x.names[0] } }] };
    if (x?.other && x.said.some((w) => goodsWord(w) && !c.ingredient()?.said.includes(w))) {
      if (x.names.length !== 1 || !c.rest.includes(x.said.join(' ')) || match(x.names[0], W.ingredients).length) return less(r);
      return { ...r, calls: [{ ...k, args: { ...a, item: x.names[0] } }] };
    }
  }
  if (k.name === 'item' && a.item !== 'all' && !a.category && c.cat()?.full && !c.item()?.full && (has('margin') || r.focus === 'clearance')) return less(r);
  if (k.name !== 'sales') return r;
  if (a.item && !c.item() && goodsWord(norm(a.item)) && r.odd?.length) {
    const w = tokens(c.rest), i = w.indexOf(norm(a.item)), tail = w[i + 1];
    const j = i > 0 && r.odd.includes(w[i - 1]) ? i - 1 : i, end = tail && r.odd.includes(tail) ? i + 2 : i + 1, words = w.slice(j, end);
    if (i >= 0 && words.length > 1 && c.rest.includes(words.join(' '))) return { ...r, calls: [{ ...k, args: { ...a, item: c.typed(words) } }] };
  }
  if (a.by === 'item' && a.order === 'worst' && a.limit && !a.category && !a.item && c.shelf()?.full && !c.item() && !has('margin', 'profit')) {
    const { except, ...args } = a; return { ...r, calls: [{ ...k, args: { ...args, order: 'least', category: c.shelf().names[0] } }] };
  }
  if (a.by === 'hour' && r.focus === 'hour' && has('ticket')) {
    if (a.item || a.category || a.size) return less(r);
    return { ...r, focus: c.group === 'hour' && !has('best') ? 'hour_rows' : 'hour_tickets' };
  }
  if (a.by === 'week' && a.compare && !a.per) {
    if (![a.period, a.compare].every((p) => /^\d{4}-\d\d$/.test(p)) || a.item || a.category || a.seller || a.channel || a.hours || a.size || has('ticket')) return less(r);
    const { compare, ...args } = a; return { ...r, calls: [args, { ...args, period: compare }].map((x) => ({ name: 'sales', args: x })), focuses: ['week_rows', 'week_rows'], focus: null, both: true };
  }
  if (W.shelves && r.focus === 'refunds' && say(RETURNSW) && !a.item && !c.item() && !c.cat()) return { ...r, focus: 'exchanges' };
  return r;
}
