/* Kiwi AI · les questions précises que les règles générales prenaient pour une plus large.
 *
 *   « on doit combien à Torréfaction Médina ? »        ce qu'on lui doit, pas ce qu'on lui a acheté
 *   « أقل واحد باع الديسير », « افضل بائعة »             l'équipe, pas les plats
 *   « how long will eggs last »                         le stock d'œufs, pas l'argent de la caisse
 *   « a9al nhar f nov », « pire jour depuis avril »     une date, pas un jour de la semaine
 *   « excel d masarif », « le dossier annuel »          le bon fichier, la bonne année
 *
 * exactly(c, go, reply) rend une lecture, ou null : la phrase se lit alors comme avant. */
import { motif as M } from './norm.mjs';
import { tokens } from './names.mjs';
import { FILLER } from './words.mjs';
import { period } from '../period.mjs';
import { spentOn } from '../spent-on.mjs';
import { offOf } from './onward.mjs';
import { closer } from './nearer.mjs';

const WEOWE = M('(?:on|je|nous|i|we) (?:lui |leur )?(?:dois|doit|devons|owe)|combien (?:on|je) (?:lui |leur )?(?:doit|dois)', '');
/* « le meilleur vendeur », « chkoun li ba3 kter » : quelqu'un. « best seller » en anglais est un article, sauf « best seller by staff ». */
const SELLERS = M('(?:meilleure?s?|pires?|top|best|worst|weakest|strongest) (?:\\w+ )?(?:vendeu\\w*|serveu\\w*|caissi\\w*|employe\\w*|waiters?|waitress\\w*|servers?|salesperson|salespeople|sales ?staff|cashiers?|employees?|staff)|best ?sellers? (?:by|per|among) (?:staff|employee|person|seller)|(?:a7san|ahsan|a9al|9ell|kter) (?:serbay\\w*|khdd?am\\w*|we?7da? (?:ba3|kaybi3|katbi3)\\w*)|chko[u]?n (?:li |lli )?(?:ba3|kaybi3|baye?3) (?:\\w+ )?(?:kter|ktar|bzz?af|9ell|a9al)', '(?:افضل|احسن|اسوا|اضعف|اكثر|اقل|كتر|كثر|قل) (?:(?:ال)?(?:با[يئ]ع\\S*|بياع\\S*|موظف\\S*|خدام\\S*|نادل\\S*|سرباي\\S*)|(?:واحد|وحده) (?:باع|باعت|كيبيع|كتبيع))|شكون (?:اللي |لي )?(?:باع|كيبيع) (?:\\S+ )?(?:اكثر|كتر|بزاف|اقل|قل)');
const SELLERIN = M('(?:best|top|worst|slowest) ?sell(?:er|ers|ing)(?: items?)? (?:in|for|from|among|of)', '');
const LEASTW = M('pires?|worst|weakest|a9al|9ell|moins|least', 'اسوا|اضعف|اقل|قل'), TWO = / (?:et|and|w|ou|or|wla|ola|ولا|او) | و(?!احد|حده|اش|لا )(?=\S{3})/;
const SHELFEARNS = M('(?:quelle |which |what |la |l |chno |ach men )?(?:familles?|categor\\w*|rayons?) (?:de produits? )?(?:qui |li |lli |that |which )?(?:rapport\\w*|vend\\w*|march\\w*|gagn\\w*|sells?|earns?|makes?|brings?|kat?bi3|kaybi3|katjib|kayjib|dekhla|kadkhel)', '(?:اي |شنو |ما )?(?:ال)?(?:عايله|فئه|صنف) (?:ال)?(?:اللي |لي |التي |الذي )?(?:كتبيع|كيبيع|كتجيب|كيجيب|تبيع|يبيع|تدر|يدر)');
const LASTING = M('how long (?:will|do|does|can|would) .{2,30}? last|combien de temps (?:vont|va|peu\\w*|ca va) .{0,24}?(?:tenir|durer)|(?:ch7al|chhal|7ta l ?imta|hta l ?imta) .{0,24}?(?:ghadi|gha|ay) ?(?:y|t)?(?:b9a|kfi|bqa)\\w*', '(?:شحال|كم|حتي لامتي|كم من الوقت) .{0,24}?(?:غادي |سوف |س)?(?:يكفي|تكفي|يبقي|تبقي|كيكفي|غيكفي|غتكفي)\\S*'), MONEYLASTS = M('cash|money|argent|tresorerie|caisse|flous|budget|savings|economies|business', '(?:ال)?(?:فلوس|نقد|سيوله|كاش|مال)');
const RUNNINGOUT = M('about to run out|running (?:low|out)|(?:nearly|almost) (?:out|finished|gone)|(?:bientot|presque) (?:en rupture|fini\\w*|epuise\\w*|vides?)|(?:9reb|9rab|9erbat|9erbo) (?:y|t)?(?:sali|sa9ad|ysaliw|salaw|tsala)\\w*', '(?:قارب|قاربت|علي وشك|اوشك|اوشكت|قرب|قربت|قربو) (?:علي )?(?:ال)?(?:نفاد|نفاذ|انتهاء|تسالي|يسالي|يساليو|تسالاو|يتسالاو)');
/* Une date, pas un jour de la semaine : « le jour le plus faible de novembre ». */
const ONEDAY = M('(?:quel|which|what) (?:jour|day) (?:a ete|etait|fut|was|has been) (?:(?:mon|le|my|our|the|notre) )?(?:meilleure?|pire|plus \\w+|best|worst|busiest|biggest|slowest|quietest)|(?:meilleure?|pire|plus (?:gros|grosse|petit|petite|mauvais|mauvaise|faible|fort|forte)) (?:jour|journee)|(?:jour|journee) le (?:plus|moins) \\w+|(?:best|worst|slowest|biggest|lowest|highest|strongest|weakest|quietest) (?:single |sales )?day|(?:a9al|9ell|a9ell|a7san|ahsan|a7sen|kber|akbar|khayb|a3la) (?:nhar|jour)|(?:a?ch?men|chmen|ina) (?:nhar|jour) kan (?:a7san|ahsan|a7sen|a9al|9ell)', '(?:ا?شمن|اي|ا?ينا) (?:نهار|يوم) كان (?:هو )?(?:ال)?(?:احسن|افضل|اعلي|اسوا|اضعف|اقل|قل)|(?:اعلي|اكبر|احسن|افضل|اسوا|اضعف|اقل|قل|كبر) (?:يوم|نهار)'), LOWDAY = M('pire|worst|slowest|lowest|weakest|quietest|petite?|mauvaise?|faible|moins|calme|a9al|9ell|a9ell|khayb', 'اسوا|اضعف|اقل|قل'), OFWEEK = M('(?:de |of |d |f |in )?(?:la |the |l )?(?:semaine|week|simana)|en general|d habitude|usually|weekdays?', '(?:ال)?(?:اسبوع|سيمانه)|عاده');
const LISTING = '(?:excel|xlsx|csv|pdf|fichier|file|export\\w*|tableau|sheet|spreadsheet|liste?)', SPENDFILE = M(`${LISTING} (?:\\S+ )?(?:d|de|des|du|dyal|of|with|pour|for|les|mes|my|the) ?(?:\\S+ )?(?:masarif|masarif|lmasarif|depenses?|expenses?|spending)|(?:masarif|lmasarif|depenses?|expenses?) (?:\\S+ )?(?:f|en|in|to|as|sous|au format)? ?(?:un |an? )?(?:excel|xlsx|csv|pdf)`, '(?:ملف|اكسيل|اكسل|جدول|فيشي|لائحه) .{0,12}(?:ال)?(?:مصاريف|مصروف|نفقات)');
const YEARLY = M('annuel\\w*|annual\\w*|yearly|de l annee|of the year|dyal l ?3am|sanawi', '(?:ال)?سنوي\\S*|ديال العام|للسنه');
export const DAYGOAL = M('(?:l?objectif|l?obj|cible|goal|target) (?:de la journee|du jour|de ce jour|d aujourd hui|aujourd hui|for today|of the day|today|lyouma?|dyal lyouma?|d lyouma?)|today s (?:goal|target)|daily (?:goal|target)', '(?:ال)?هدف (?:ديال |د |لهاذا |هذا )?(?:اليوم|النهار|ليوم)');
const THANKED = /^ (?:(?:allah|ok|yes|oui|ah|kiwi|salam) )*(?:chokran|choukran|shukran|merci|thanks|thank you|thx|شكرا|الله يجازيك) /, HELPED = M('3aw?e?nt\\w*|3aw?e?n\\w*|aid\\w*|help\\w*|saved|rendu service|n9edtini', 'عاون\\S*|ساعد\\S*|انقذ\\S*|عتقتين\\S*');
const STILLBUYS = M('(?:achete|achetait|prend|commande|aime|buys?|buying|orders?|takes?|likes?|katchri|kaychri|katakhod|kayakhod|chrat|chra) (?:tj(?:r|rs|s)|toujours|encore|still|always|d habitude|usually|souvent|mazal\\w*|dima)|(?:tj(?:r|rs|s)|toujours|encore|still|always|mazal\\w*|dima) (?:achete|prend|commande|buy\\w*|order\\w*|katchri|kaychri)', '(?:مازال\\S*|ديما|دائما) (?:كتشري|كيشري|تشتري|يشتري|كتاخد|كياخد)');
const INGENERAL = M('en general|d habitude|normalement|typiquement|in general|on average|usually|typical\\w*|f l ?3ada|3adatan', 'عاده|عموما|في العاده|ف العاده|بشكل عام'), PERHOUR = M('(?:moyenne|average) (?:des ventes |sales )?(?:par|per|an|each) (?:heure|hour)|(?:par|per) (?:heure|hour) (?:en moyenne|on average)', '(?:معدل|متوسط) (?:\\S+ )?(?:ف|في|لكل|كل) ?(?:ال)?ساعه');
const BADHOUR = M('(?:pire|worst|slowest|quietest|weakest|deadest) hour|(?:pire|moins bonne|plus (?:calme|creuse|faible|mauvaise)) heure|heure la (?:plus (?:calme|creuse|faible|mauvaise)|moins \\w+)|(?:a9al|9ell|khayb) sa3a', '(?:اسوا|اضعف|اقل|اهدا) (?:ساعه|وقت)');
const WEEKDAY = /^last_(\w+day)$/, LASTSAID = / (?:last|dernier|passe|li fat|lli fat|precedent|الماضي|اللي فات|لي فات|الفايت) /, EARNW = M('rab7|rbe7|reb7|nerbe7|katrbe7|gagne\\w*|earn|make', 'ربح\\S*|نربح|يربح');
const ATPRICE = / (?:m3a|avec|with|b|a|at|pour|for|3la|ب|على|علي|مع) ?(\d{1,5})(?: (?:dh|mad))? /;
const NETPAY = / (?:le |l |the )?(?:net|netto|safi|الصافي|صافي) (?:a payer )?(?:de |d |dyal |of |for |ديال |د )/, FALLING = / (?:li|lli|qui|that|which|اللي|لي|quels? \S+|which \S+) (?:\S+ )?(?:tay7\w*|taye7\w*|kaytay7\w*|kayti7\w*|nazl\w*|kaynazl\w*|perd\w*|baiss\w*|chut\w*|fall\w*|drop\w*|los\w*|طايح\S*|كيطيح\S*|نازل\S*|كتنزل|تراجع\S*) (?:\S+ ){0,2}(?:marge|margin|هامش|مارج|المارج|الهامش)/;
/* « plus d'un mois », « ktar mn 2 chhour », « 60 days » : en jours, entre deux semaines et un an */
const AWAYFOR = / (?:(\d{1,3}) |(un|une|a|one|wa7ed|واحد) |(deux|two|jouj|جوج) )?(jours?|days?|youm|yom|iyam|ayam|يوم|ايام|semaines?|weeks?|simana\w*|اسبوع|اسابيع|سيمانه|mois|months?|chher|chhar|chhour|chhor|شهر|شهور|اشهر|شهرين|شهرا)(?= )/;
const awayFor = (s) => { const m = AWAYFOR.exec(s); if (!m) return null; const n = m[1] ? +m[1] : m[3] || m[4] === 'شهرين' ? 2 : 1, u = /^(?:j|d|y|iy|ay|يوم|ايام)/.test(m[4]) ? 1 : /^(?:sem|week|sim|اسب|اساب|سيم)/.test(m[4]) ? 7 : 30, d = n * u; return d >= 14 && d <= 365 ? d : null; };
/* « la meilleure heure du midi » : les heures de midi, côte à côte */
const BESTHOUR = M('(?:best|busiest|top|peak|strongest) (?:\\w+ )?hour|(?:meilleure|plus (?:forte|grosse|chargee)) heure|(?:a7san|a7sen|kter) sa3a', '(?:احسن|افضل|اقوي|كتر) (?:ساعه|وقت)'), WASQUIET = / (?:was|is|c etait|c est|etait|est|kan|kant|kanet|kano) (?:\S+ )?(?:dead|mort|morte|quiet|calme|vide|empty|mayet\w*|meyet\w*|khawi\w*) /;

export function exactly(c, make, reply) {
  const go = (name, args, focus, conf) => make(name, args, focus, conf, { exact: true });   // la phrase est reconnue mot pour mot : la seconde lecture n'a rien à redire
  const { has, say, P, s0, W } = c, s = ` ${s0} `.replace(/\s+/g, ' '), past = P && !/^(?:tomorrow|next_|rest_)/.test(P) ? P : null, sup = c.supplier(), T = W.today;
  /* « si je fais moins 15 sur les abayas » : quinze pour cent */
  const off = c.iff ? offOf(c) : null; if (off) { const cat = c.cat(), it = c.item(); if (cat && cat.full) return go('item', { free: 1, item: 'all', category: cat.names[0], percent: off }, null, 0.9); if (it) return go('item', { free: 1, item: it.names[0], percent: off }, null, 0.9); }
  /* « à 350, je gagne combien sur le pull Atlas ? » : la marge à ce prix */
  if (!has('sale', 'stock', 'expense', 'client', 'supplier', 'remind') && (has('margin', 'profit') || say(EARNW)) && !c.pc.length && !c.hours) { const m = ATPRICE.exec(s), it = m && c.item(); if (it && it.full && +m[1] >= 5 && (+m[1] >= 100 || /dh|mad/.test(m[0]) || / b | a | at | ب/.test(m[0]))) return go('item', { free: 1, item: it.names[0], price: +m[1] }, c.flags.perDay ? 'price_per_day' : 'at_price', 0.9); }
  if (c.iff) return null; const close = closer(c, go); if (close) return close;
  if (THANKED.test(s) && say(HELPED) && !/\?/.test(s) && tokens(c.rest).filter((w) => !FILLER.has(w) && w.length > 2).length < 6 && !has('sale', 'howmuch', 'expense', 'stock')) return reply('thanks', 0.95);
  if (sup && say(WEOWE) && !c.dh.length && !c.any.length && !c.client() && !has('client', 'sale')) return go('owed', { free: 1, supplier: sup.names[0] }, null, 0.92);
  if (DAYGOAL.test(s) && !c.dh.length && !c.any.length) return go('goal', { free: 1, month: T.slice(0, 7) }, 'today', 0.9);

  /* ── l'équipe ── */
  if (say(SELLERS) && !c.person() && !has('late', 'hour', 'salary', 'cancel', 'hire', 'refund', 'discount', 'tip') && !(P && !past)) {
    const it = c.item(), cat = it && it.full ? null : c.cat(); if (!(it || cat) || !TWO.test(s)) return go('sales', { free: 1, period: past || 'this_month', by: 'seller', order: say(LEASTW) ? undefined : 'best', item: !cat && it ? it.names[0] : undefined, category: cat ? cat.names[0] : undefined, hours: c.hours || undefined }, say(LEASTW) ? 'last_seller' : null, 0.9);
  }
  /* « best seller in tops » : l'article le plus vendu de ce rayon */
  if (say(SELLERIN) && !say(SELLERS)) { const cat = c.cat(); if (cat && cat.full) return go('sales', { free: 1, period: past || 'this_month', by: 'item', order: say(LEASTW) ? 'worst' : 'best', category: cat.names[0] }, say(LEASTW) ? 'worst' : null, 0.9); }
  if (say(SHELFEARNS) && !has('expense', 'charge', 'bill') && !c.item()) return go('sales', { free: 1, period: past || 'this_month', by: 'category', order: say(LEASTW) ? 'worst' : 'best' }, null, 0.9);

  /* « le net de Nadia » : son salaire ; « ma b9awch jaw hadi chher » : depuis combien de jours */
  { const who = c.person(); if (who && NETPAY.test(s) && !c.item() && !has('sale', 'did', 'ticket', 'raise', 'profit') && !c.dh.length && !P?.startsWith('next')) return go('salary', { free: 1, person: who.names[0] }, 'net', 0.9); }
  if (has('lost') && has('client') && !c.client() && !P?.startsWith('next')) { const d = awayFor(s); if (d) return go('customers', { free: 1, what: 'lost', days: d }, null, 0.9); }
  /* « li tay7in f la marge » : les articles dont la marge baisse, pas la marge de la boutique */
  if (has('margin') && FALLING.test(s) && !c.item() && !has('why')) return go('margin_trend', { free: 1 }, null, 0.88);

  /* ── le stock ── */
  if (say(LASTING) && !say(MONEYLASTS)) { const g = c.ingredient(), it = g || c.item(); if (it) return go('stock', { free: 1, item: it.names[0] }, null, 0.9); }
  if (say(RUNNINGOUT) && !say(MONEYLASTS) && !c.item() && !c.ingredient() && !has('client', 'team', 'points')) return go('stock', { free: 1, what: 'low' }, 'low', 0.9);

  /* ── une date, une heure ── */
  if (!c.item() && !c.cat() && !c.person() && !has('client', 'team', 'stock', 'expense', 'why', 'profit', 'margin', 'future', 'supplier') && (!c.hours || BESTHOUR.test(s) || WASQUIET.test(s))) {
    if (c.hours && BESTHOUR.test(s)) return go('sales', { free: 1, period: many(c) || past || 'last_30_days', by: 'hour', hours: c.hours }, 'hour', 0.9);
    /* « meilleur dimanche depuis l'ouverture » : les dimanches, l'un contre l'autre */
    { const m = BESTDAY.exec(s), d = m && (FR[m[1].replace(/s$/, '')] || AR[m[1]] || m[1].replace(/s$/, '')); if (d && !INGENERAL.test(s)) return go('sales', { free: 1, period: sundays(c, past) ? `last_${sundays(c, past)}_${d}s` : `all:${d}s`, by: 'day' }, LOWDAY.test(s) ? 'worst' : 'best', 0.9); }
    if (ONEDAY.test(s) && past && !OFWEEK.test(s) && /^(?:all|this_|last_(?:month|year|\d+_(?:days|weeks|months))|\d{4}(?:-\d{2})?$|.*\.\.|\d{4}-q)/.test(past) && !/week$/.test(past)) return go('sales', { free: 1, period: past, by: 'day' }, LOWDAY.test(s) ? 'worst' : 'best', 0.9);
    if (WASQUIET.test(s) && past && period(past, T) && period(past, T).from === period(past, T).to) return go('sales', { free: 1, period: past, hours: c.hours || undefined }, null, 0.9);
    if (say(BADHOUR)) return go('sales', { free: 1, period: many(c) || past || 'last_30_days', by: 'hour' }, 'calm', 0.9);
    if (say(PERHOUR)) return go('sales', { free: 1, period: many(c) || past || 'last_30_days', by: 'hour' }, 'hourly', 0.88);
    const wd = WEEKDAY.exec(P || ''); if (wd && INGENERAL.test(s) && has('sale', 'did', 'avg')) return go('sales', { free: 1, period: `last_8_${wd[1]}s`, per: 'day' }, 'per', 0.9);
  }

  /* ── les fichiers ── */
  if (say(SPENDFILE) && !has('vat', 'stock', 'client', 'salary')) return go('file', { free: 1, kind: 'expenses', period: past || undefined, format: /xls|excel|csv|اكسي?ل/.test(s) ? 'xlsx' : /pdf/.test(s) ? 'pdf' : undefined }, null, 0.9);
  if (has('accountant') && has('file', 'prepare', 'write') && YEARLY.test(s) && (!P || P === 'this_year')) return go('file', { free: 1, kind: 'accountant', period: 'this_year' }, null, 0.9);

  /* ── « Samira prend toujours la Malika ? » : ce qu'elle achète ── */
  const cl = c.client(); if (cl && say(STILLBUYS) && !has('howmuch', 'debt', 'stock')) return go('customers', { free: 1, what: 'buys', name: cl.names[0] }, null, 0.88);

  /* ── une facture comparée : « l'électricité de novembre, contre novembre 2025 » ── */
  if (has('compare') && c.ps.length === 2 && has('bill', 'charge', 'expense') && !has('sale', 'profit', 'salary') && !sup) {
    const [a, b] = [...c.ps].sort().reverse(), ago = /^\d{4}-\d{2}$/.test(a) && /^\d{4}-\d{2}$/.test(b) ? (+a.slice(0, 4) - +b.slice(0, 4)) * 12 + +a.slice(5) - +b.slice(5) : 0, about = c.known && (/(electricite|electricity|eau|water|gaz|gas|internet|telephone|phone|loyer|rent|assurance|insurance|kra|do|كهرباء|الضو|ضو|ماء|كراء|انترنت|هاتف)/.exec(s.replace(/ (?:do|gas) (?=we|i|you)/g, ' ')) || [])[1];
    if ((ago === 12 || ago === 1) && about && spentOn(about) !== 'other') return go('expenses', { free: 1, about, period: a, compare: ago === 12 ? 'last_year' : 'previous' }, null, 0.9);
  }
  return null;
}
/* La même recherche, dite dans l'unité demandée : le seuil en tickets ou par mois, le gain d'un prix par jour, une marge « nette ». */
const TICKETS = M('tickets?|receipts?|couverts?|commandes|orders|tyaki', '(?:ال)?(?:تيكي\\S*|تذاكر|تذكره)'), MONTHLY = M('(?:par|per|a|le) (?:mois|month)|mensuel\\w*|monthly|f (?:l )?ch?h[ae]r|chhr', '(?:ال)?شهري\\S*|(?:ف|في) ?(?:ال)?شهر'), NETMARGIN = M('net|nette|nets|safi\\w*|reel\\w*|real', '(?:ال)?صافي\\S*');
export function inUnits(r, c) {
  if (!r || !c || (r.calls || []).length !== 1) return r; const k = r.calls[0], a = k.args || {};
  if (k.name === 'profit' && r.focus === 'break_even') { if (c.say(TICKETS)) return { ...r, focus: 'break_even_tickets' }; if ((c.flags.perMonth || MONTHLY.test(` ${c.s0} `)) && !c.flags.perDay) return { ...r, focus: 'break_even_month' }; }
  if (k.name === 'item' && a.item !== 'all' && r.focus === 'margin' && a.price == null && a.percent == null && NETMARGIN.test(` ${c.s0} `)) return { ...r, focus: 'margin_net' };
  if (k.name === 'item' && a.price != null && a.item !== 'all' && !r.focus && c.flags.perDay) return { ...r, focus: 'price_per_day' };
  if (k.name === 'team' && !a.person && (r.focus === 'payroll' || !r.focus) && GROSSW.test(` ${c.s0} `)) return { ...r, focus: 'gross' };
  /* « ce que j'ai suffit pour tout payer ? » : oui ou non, pas la liste */
  if (k.name === 'cash_ahead' && r.focus === 'bills' && ENOUGH.test(` ${c.s0} `)) return { ...r, focus: null };
  return r;
}
const GROSSW = / (?:gross|brute?s?|(?:ال)?خام)(?= )/, ENOUGH = / (?:enough|assez|suffi\w*|kafi|ka?ykfi\w*|yekfi\w*|كافي\S*|كيكفي\S*|يكفي\S*|تكفي\S*|غيكفي\S*)(?= )/;
/* « le jeudi », « les vendredis » : ces jours-là, sur huit semaines. */
const AR = { 'الاحد': 'sunday', 'احد': 'sunday', 'الحد': 'sunday', 'الاثنين': 'monday', 'اثنين': 'monday', 'الثلاثاء': 'tuesday', 'ثلاثاء': 'tuesday', 'الاربعاء': 'wednesday', 'الخميس': 'thursday', 'خميس': 'thursday', 'الجمعه': 'friday', 'جمعه': 'friday', 'السبت': 'saturday', 'سبت': 'saturday' };
const BESTDAY = / (?:meilleure?s?|pire|plus (?:gros|beau|faible|fort)|best|biggest|worst|slowest|a7san|a7sen|a9al|kber|اكبر|افضل|احسن|اسوا|اضعف) (?:يوم |نهار |nhar )?(lundi|mardi|mercredi|jeudi|vendredi|samedi|dimanche|monday|tuesday|wednesday|thursday|friday|saturday|sunday|(?:ال)?(?:احد|حد|اثنين|ثلاثاء|اربعاء|خميس|جمعه|سبت))(?= )/;
/* depuis quand : l'ouverture, un mois, une date ; un an au plus */
/* « mon meilleur samedi du mois » : les samedis de ce mois-ci */
const MONTHOF = / (?:du|de ce|ce|this|of the|in the|had|f|هاد|هذا|ديال|ف) (?:mois|month|chher|chhar|lch?her|(?:ال)?شهر)(?= )/;
function sundays(c, past) { const s = ` ${c.s0} `; if (/(?:ouverture|opening|opened|louverture|l7el|الافتتاح|فتحنا|فتحت)/.test(s)) return 0; const p = past && !/^last_\w+day$/.test(past) ? period(past, c.W.today) : MONTHOF.test(s) ? period('this_month', c.W.today) : null; return p ? Math.min(52, Math.max(2, Math.round((Date.parse(c.W.today) - Date.parse(p.from)) / 6048e5))) : 26; }
const PLURAL = /(?<![a-z])(?:(?:on |les |le |every |chaque |f |kol )(?=(?:mon|tues|wednes|thurs|fri|satur|sun)days?|lundis?|mardis?|mercredis?|jeudis?|vendredis?|samedis?|dimanches?))(\w+)/, FR = { lundi: 'monday', mardi: 'tuesday', mercredi: 'wednesday', jeudi: 'thursday', vendredi: 'friday', samedi: 'saturday', dimanche: 'sunday' };
function many(c) { const x = /^last_\d+_\w+days$/.exec(c.P || ''); if (x && !/_days$/.test(c.P)) return c.P; const one = WEEKDAY.exec(c.P || ''); if (one && !LASTSAID.test(` ${c.s0} `)) return `last_8_${one[1]}s`; const m = PLURAL.exec(` ${c.s0} `); if (!m) return null; const w = m[1].replace(/s$/, ''), d = FR[w] || w; return /day$/.test(d) ? `last_8_${d}s` : null; }
