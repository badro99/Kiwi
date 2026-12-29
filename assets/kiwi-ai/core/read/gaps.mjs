/* Kiwi AI · ce que la phrase demandait en plus, et que la recherche trouvée laissait tomber sans le dire.
 *
 *   « échéances TVA et CNSS »                    deux déclarations, deux dates
 *   « il reste des robes lina noires ? »         la couleur part avec la recherche, qui dira si elle est notée
 *   « ticket moyen hier → et par vendeuse ? »    le ticket moyen de chacune, pas leurs ventes
 *   « prévision janvier », dit en décembre        le janvier qui vient, pas celui qui est passé
 *   « viande hachée w <mot inconnu> »            la moitié n'est pas comprise : l'IA, pas une demi-réponse
 *
 * Tourne en dernier, sur la lecture choisie. Dans le doute, la lecture n'est plus sûre et l'IA la reçoit comme piste. */
import { OVERDUE } from './owing.mjs';
import { motif as M, norm } from './norm.mjs';
import { findName, goodsWord, loud, skeleton, sounds, tokens } from './names.mjs';
import { FILLER } from './words.mjs';

const unsure = (best) => ({ ...best, conf: Math.min(best.conf, 0.5), strong: undefined });
/* Les couleurs qui ne sont ni un légume, ni un fruit, ni un café : « orange », « crème », « خضر » n'y sont pas. */
const HUE = M('noire?s?|blacks?|k7a?l|k7ela?|ke?7la|lk7e?l|blanche?s?|blancs?|whites?|byed|beda|bida|bayda|rouges?|reds?|7me?r|7a?mra|bleue?s?|blues?|zre?9|zer9a|vertes?|verts?|greens?|jaunes?|yellows?|sfe?r|safra|roses?|pinks?|werdi|beiges?|marrons?|browns?|9ehwi|grise?s?|gre?ys?|rmadi|violette?s?|purple|mauves?|dore[es]*|argente[es]*|bordeaux|olives?|kaki|turquoise|ecru|taupe|nude|bleu marine|navy', '(?:ال)?(?:اسود|سوداء?|كحل|كحله|الكحلين|كحلين|ابيض|بيضاء?|احمر|حمراء?|حمر|ازرق|زرقاء?|زرق|اخضر|خضراء?|اصفر|صفراء?|وردي|ورديه|زهري|بيج|بني|رمادي|بنفسجي|موف|زيتوني|دهبي|ذهبي|فضي)');
const DEADLINE = M('echeances?|deadlines?|dates? limites?|quand|when|imta|imtta|fo9a?ch|fou9ach|a[kj]ha?r (?:ajal|delai)|due', '(?:اخر )?(?:ال)?اجل|موعد\\S*|مواعيد|متي|امتي|فوقاش|وقتاش');
const YEARGOAL = M('(?:yearly|annual|annuel\\w*|l annee|this year|for 20\\d\\d|20\\d\\d|had l ?3am|l3am)', 'العام|السنه|السنوي\\S*|20\\d\\d');
const PENDING = M('(?:open|pending|outstanding|late|undelivered) (?:orders?|deliver\\w*)|(?:orders?|commandes?|livraisons?) (?:en attente|en cours|en retard|pending|not (?:yet )?(?:delivered|received)|prevues?|attendues?)|(?:commandes?|orders?) (?:pas (?:encore )?(?:recues?|livrees?|arrivees?))', '(?:ال)?(?:طلبيات|طلبيه|كوموندات|كوموند) (?:ال)?(?:معلق\\S*|محجوز\\S*|متاخر\\S*|باقي\\S*|مازال\\S*|في الانتظار)');
const SOMEORDER = M('(?:any|some|combien de|how many|chi) (?:commandes?|orders?|lkomand\\w*|koman\\w*)|(?:commandes?|orders?) (?:prevues?|scheduled|booked|reserve\\w*)', '(?:شي|واش كاين\\S*|كم من|شحال من) (?:شي )?(?:كوموند\\S*|طلبيه|طلبيات|طلبات)');
const TOOK = M('pris|prises?|commandee?s?|took|ordered|depens\\w*|spen[dt]|sref\\w*|serfa?t?|klat?|khlat?', '(?:صرف|طلب|خدا)\\S*');
const LASTTIME = M('(?:la |sa |son |his |her |their )?(?:derniere fois|dernier (?:achat|passage|ticket)|derniere (?:visite|commande)|last (?:time|visit|purchase|order|ticket))|akh[ei]r (?:merra|mera|mara|mrra)', '(?:ال)?(?:مره|زياره|عمليه شرا) الاخيره|(?:ف )?اخر (?:مره|زياره|شرا)|(?:المره|المرا) اللي (?:فاتت|دازت)');
const BOUGHT = M('achats?|purchases?|purchase history|history|historique|ach[ae]te\\w*|prend|commande|buys?|bought|orders?|k[ae]t?[yt]?chri|katchri|kaychri|chra|chrat|kha?da?t?|katakhod|kayakhod', '(?:مشتريات|شرا|شرات|اشتري|اشترت|تشتري|يشتري|كتشري|كيشري|خدا|خدات|كتاخد|كياخد)\\S*'), LASTFEW = M('derni\\w*|last|recent\\w*|akhir|\\d+', 'اخر|الاخير\\S*');
const FROM = / (?:mn|men|من) (?:chher |شهر )?(?:janv|fev|mars|avril|mai|juin|juil|aout|sept|octo|nov|dec|yan|fib|abri|ghoch|chout|okt|nou|doj|يناير|فبراير|مارس|ابريل|ماي|يونيو|يوليو|غشت|شتنبر|سبتمبر|اكتوبر|نونبر|نوفمبر|دجنبر|ديسمبر)/;
const SETTLED = M('(?:deja|encore|bien|already|yet) (?:paye|regle|paid|settled)\\w*|(?:paye|regle)e? ou (?:pas|non)|paid (?:or not|yet)|is \\w+ paid|(?:wach|wash) (?:t|kh)\\w*khell?e?s\\w*|tkhellsa?t', 'واش (?:ت?خلص\\S*)|هل (?:تم )?(?:اداء|دفع|تسديد)\\S*');
const VIP = M('vips?|plus de \\d+ (?:achats?|visites?)|(?:plus|more) (?:de |than )?\\d+ (?:dh|mad|visits?)|inactifs?|inactives?|fideles?|loyal', 'المميزين|الاوفياء');
const CUP = M('verres?|gobelets?|cups?|glasses|kisan|kissan|kassan', '(?:ال)?(?:كؤوس|كاسات|كيسان|اكواب|كوبات|كوبليات)'), CUPW = /^(?:verres?|gobelets?|cups?|glasses|kiss?an|kassan|(?:ال)?(?:كؤوس|كاسات|كيسان|اكواب|كوبات|كوبليات))$/;
const THATIS = M('ca fait|ca donne|soit|that is|that s|is that|makes|ka?ydir|ka?tdir', 'كيدير|كتدير|يعني|هادشي'), NEXTDUE = M('next|prochaine?s?|suivante?s?|upcoming|jaya|jay', '(?:ال)?(?:جايه|جاي|قادم\\S*|مقبل\\S*|تالي\\S*)'), PATENTE = M('taxe? pro(?:f|fess\\w*)?|patente|business tax|professional tax', '(?:ال)?(?:رسم|ضريبه) (?:ال)?مهني\\S*|(?:ال)?باطنطا|(?:ال)?بتنتا');
const THEIRS = M('leurs?|their|its|sa|son|ses|dyalhom|dyalhum|dyalo|dyalou|dyalha|fihom|fihum|fiha', 'ديالهم|ديالو|ديالها|فيهم|فيها|\\S+(?:هم|ها)');
export const CANSELL = M('(?:can|could|should) (?:i|we) (?:sell|expect to sell)|(?:je |on )?(?:peux|peut|pourrais|pourrait|puis)(?: je| on)? (?:en )?vendre|(?:n9d[ae]r|ymken) (?:n|l)?bi3|n9d[ae]?r\\w* n?bi3\\w*', '(?:نقدر|يمكن|يمكنني|ممكن|استطيع)\\S* (?:ا|ن)بيع\\S*');
const LASTBILL = M('(?:derniere|last|latest|most recent|lekher|a[kj]h?ir|akher) (?:facture|bill|invoice|fatora|fatura|achat|purchase|livraison|delivery)(?!s)|(?:facture|fatora|fatura) (?:la )?(?:plus recente|lekhra|lkhra)', '(?:اخر|احدث) (?:فاتور\\S*|فاكتور\\S*|شريه|شراء)|الفاتوره الاخيره');
const COUNTS = { deux: 2, trois: 3, quatre: 4, cinq: 5, six: 6, sept: 7, huit: 8, two: 2, three: 3, four: 4, five: 5, seven: 7, eight: 8, جوج: 2, تلاته: 3, ثلاثه: 3, تلت: 3, ثلاث: 3, اربعه: 4, ربعه: 4, خمسه: 5, خمس: 5 };
const CW = Object.keys(COUNTS).join('|'), TOPN = new RegExp(`(?<![a-z0-9\\u0621-\\u064a])(?:(?:top|les|mes|the|my|our|nos|a7san|a7sen|احسن|افضل|اكبر) (\\d|${CW})(?![\\d.,h%])|(\\d|${CW}) (?:meilleur|best|top|biggest|plus gros|premier))`);
const PRICIEST = M('(?:plus|moins) cher(?:e|s|es)?|(?:most|least) expensive|cheapest|dearest|priciest|(?:le |la |l)?(?:aghla|r?rkhe?s|arkhas)', '(?:ال)?(?:اغلي|ارخص)'), SOLD = M('vend\\w*|sold|sell\\w*|sales', 'تباع\\S*|كيتباع\\S*|مبيع\\S*'), OFFLINE = M('hors ligne|hors connexion|offline|sans (?:internet|connexion|reseau|wifi)|bla (?:internet|connexion|wifi)', '(?:بدون|بلا|من غير) (?:ال)?(?:انترنيت|انترنت|اتصال|كونيكسيون|ويفي)');
const BREAKFAST = /^(?:l |le |les |the )?(?:breakfasts?|ftour|ftor|lftour|lftor|petits? dej\w*(?: jeuners?)?|(?:ف?ال|فل|ل)?فطور|(?:ف?ال|فل|ل)?فطار)$/, MOST = M('kter|ktar|ktr|bzaf|mezyan|mzyan|mieux|le plus|most|best|meilleure?s?|a7sen|a7san', '(?:ال)?(?:اكثر|كثر|كتر|احسن|افضل)|مزيان|بزاف');
const THANWHEN = M('(?:plus|moins|mieux|better|more|less|worse|kter|ktar|7sen|9ell)(?: [^ ]+){0,4}? (?:que|qu|than|men|mn) (?:le |la |l |en |au |f |lors )?(?:hier|yesterday|lbar[a-z7]*|last|previous|samedi|dimanche|lundi|mardi|mercredi|jeudi|vendredi|semaine|mois|an(?:nee)?|chher|simana|l ?3am|janv|fev|mars|avril|mai|juin|juil|aout|sept|oct|nov|dec|jan|feb|march|april|june|july|aug)[a-z]*', '(?:اكثر|اقل|احسن|افضل|كثر|كتر|حسن|قل)(?: [^ ]+){0,4}? من (?:البارح|امس|الشهر|شهر|السيمانه|الاسبوع|العام|السنه|يناير|فبراير|مارس|ابريل|ماي|يونيو|يوليو|غشت|شتنبر|اكتوبر|نونبر|نوفمبر|دجنبر)');
const LASTPAID = M('derni\\w* (?:versement|paiement|reglement|acompte)s?|last (?:payment|instalment|installment)|(?:a[kj]?ha?r|lekher) (?:khelsa|def3a)', '(?:ال)?اخر (?:دفع\\S*|خلصه|اداء|تسديد\\S*)');
const BYEND = M('(?:avant|d ici|before|by) (?:la )?(?:fin|the end|end)|9bel (?:l)?(?:akhir|lekher|tali)', 'قبل (?:نهايه|اخر|متم|ما يسالي)');
/* « siham alawi » quand la seule Siham s'appelle Berrada : c'est quelqu'un d'autre. Le nom entier part, et la recherche dira qu'elle ne le connaît pas.
 * Le mot d'à côté doit ressembler à un nom d'ici (« alawi » : Alaoui), sinon c'est un verbe (« salma khlat… ») ; ou à la fin du bon nom (« tazy »). */
const NAMESLOT = { customers: 'name', team: 'person', salary: 'person', sales: 'seller', message: 'to' }, near = (a, b) => a === b || sounds(a, b) > 0 || skeleton(a).length > 1 && skeleton(a) === skeleton(b) || soft(a) === soft(b), soft = (w) => loud(w).replace(/ou|aw|w/g, 'o').replace(/y/g, 'i').replace(/(.)\1+/g, '$1');
function halfNamed(best, c) {
  const k = best.calls[0], slot = NAMESLOT[k.name], v = slot && k.args && k.args[slot]; if (!v || best.calls.length > 1) return best;
  const x = [c.client(), c.person()].find((y) => y && y.names.includes(v)); if (!x || x.said.length !== 1) return best; const w = tokens(c.s0), i = w.indexOf(x.said[0]), own = tokens(norm(v)), all = [...new Set([...(c.W.clients || []), ...(c.W.team || [])].flatMap((n) => tokens(norm(n))))]; if (i < 0) return best;
  const stray = (t) => !!t && t.length > 2 && !/\d/.test(t) && !FILLER.has(t) && !c.known(t) && !goodsWord(t) && !own.some((y) => near(t, y)) && all.some((y) => near(t, y)), after = stray(w[i + 1]); if (!after && !stray(w[i - 1])) return best;
  return { ...unsure(best), calls: [{ name: k.name, args: { ...k.args, [slot]: c.typed(after ? [x.said[0], w[i + 1]] : [w[i - 1], x.said[0]]) } }], half: true };
}
const nextYear = (p) => p.replace(/\d{4}(?=-)/g, (y) => String(+y + 1));

/* `open` : la même lecture des mots, sur un morceau. */
export function gaps(best, c, prev) {
  if (!best || best.reply || best.compose || best.decided || !(best.calls || []).length) return best;
  best = halfNamed(best, c); if (best.calls.length === 1 && best.half) return best;
  const { has, say } = c, on = (r) => r.test(` ${c.s0} `), one = best.calls.length === 1, k = best.calls[0], a = k.args || {}; if (!one) return best; const put = (x, more) => ({ ...best, calls: [{ name: k.name, args: { ...a, ...x } }], ...more });
  if (k.name === 'taxes' && /^(?:vat|cnss)$/.test(a.what || '') && has('vat') && has('cnss') && !has('compare') && !c.dh.length) {
    const p = a.period && soon(a.period, c.W.today), args = p ? { period: p } : {}, f = best.focus === 'when' || say(DEADLINE) ? 'when' : best.focus || null; return { ...best, calls: ['vat', 'cnss'].map((what) => ({ name: 'taxes', args: { what, ...args } })), focus: null, focuses: [f, f], both: true, heard: [], conf: Math.max(best.conf, 0.88) };
  }
  if ((k.name === 'forecast' || k.name === 'taxes' && best.focus === 'when') && a.period) { const p = soon(a.period, c.W.today); if (p) return put({ period: p }); }
  if (k.name === 'sales' && a.by === 'seller' && !a.item && !a.category && (has('avg') || prev && prev.focus === 'average' && !has('sale', 'units', 'best', 'worst', 'ticket'))) return put({}, { focus: 'average' });
  /* « solde houda tazi » → « ses 2 derniers achats » : les siens, pas ceux de la boutique */
  const L = prev && (prev.calls || []).slice(-1)[0];
  /* « ses heures sup ? » → « en cash ça fait combien ? » : cette somme-là, pas les espèces de la boutique. */
  if (k.name === 'sales' && a.by === 'method' && L && !/^(?:sales|profit|shop_info)$/.test(L.name) && say(THATIS)) return unsure(best);
  /* « TVA d'octobre ? » → « et la prochaine échéance ? » : celle qui vient, pas celle d'octobre. */
  if (k.name === 'taxes' && best.focus === 'when' && a.what !== 'dates' && !c.P && L && L.name === 'taxes' && say(NEXTDUE)) return { ...best, calls: [{ name: 'taxes', args: { what: 'dates' } }], focus: 'when' };
  /* la patente n'est pas dans les échéances que Kiwi calcule : l'IA et les règles vérifiées, pas la date d'un autre impôt */
  if (k.name === 'taxes' && say(PATENTE)) return unsure(best);
  /* « TVA à payer avant fin décembre » : celle de novembre */
  if (k.name === 'taxes' && a.what === 'vat' && on(BYEND)) { const m = /^(\d{4})-(\d\d)/.exec(a.period === 'this_month' || !a.period ? c.W.today : a.period); if (m) { const d = new Date(Date.UTC(+m[1], +m[2] - 2, 1)); return put({ period: d.toISOString().slice(0, 7) }, { focus: 'when', conf: Math.max(best.conf, 0.88) }); } }
  if (k.name === 'expenses' && !a.supplier && !a.about && L && L.name === 'customers' && L.args && L.args.name && say(BOUGHT)) { const r = { ...best, calls: [{ name: 'customers', args: { name: L.args.name, what: 'buys' } }], focus: null, conf: 0.88 }; return say(LASTFEW) ? unsure(r) : r; }
  /* « facture distrib boissons déjà payée ? » : ce qu'on doit à cette maison ; « Boissons » est dans son nom, pas un rayon de dépenses */
  const S = k.name === 'expenses' && !c.dh.length && c.supplier(); if (S && S.full && has('bill') && (say(OVERDUE) || say(SETTLED))) return { ...best, calls: [{ name: 'owed', args: { supplier: S.names[0] } }], focus: null, conf: 0.88 };
  /* « le crédit de Mehdi ? » → « et Houda Tazi ? » : son crédit aussi */
  if (k.name === 'customers' && a.name && !a.what && !best.focus && L && L.name === 'customers' && L.args && L.args.what === 'debts' && L.args.name && !has('points', 'visit', 'phone', 'sale', 'when')) return put({ what: 'debts' });
  /* « le couscous vendredi ? » → « et par carte ? » : la carte d'un seul article ne se sépare pas, on ne répond pas pour toute la boutique */
  if (k.name === 'sales' && a.by === 'method' && !a.item && !a.category && L && L.name === 'sales' && L.args && (L.args.item || L.args.category) && !has('sale', 'did')) return unsure(best);
  if (k.name === 'sales' && a.by === 'method' && a.compare) return unsure(best);
  /* « … et la date du dernier versement » : la fiche des dettes ne la donne pas, on ne la passe pas sous silence */
  if (k.name === 'customers' && a.what === 'debts' && say(LASTPAID)) return unsure(best);
  if (k.name === 'cancellations' && has('why')) return put({ why: true });
  /* « qu'est-ce que Houda achète ? », « khadija purchase history » : ce qu'elle achète d'habitude. « ses 2 derniers achats » : pas la même liste, l'IA. */
  if (k.name === 'customers' && a.name && !c.P && (!a.what || a.what === 'buys') && (!best.focus || best.focus === 'visit') && (say(BOUGHT) || say(TOOK)) && on(LASTTIME) && !has('best', 'points', 'debt', 'phone')) return put({ what: 'last_buys' }, { focus: null, conf: Math.max(best.conf, 0.9), heard: ['supplier', 'mot:supplier', ...String(c.s0).split(' ').filter((w) => BOUGHT.test(` ${w} `) || TOOK.test(` ${w} `))] });
  if (k.name === 'customers' && a.name && !a.what && !best.focus && say(BOUGHT) && !has('howmuch', 'best', 'points', 'debt', 'visit', 'when', 'phone')) return say(LASTFEW) ? unsure(put({ what: 'buys' })) : put({ what: 'buys' }, { conf: Math.max(best.conf, 0.88) });
  /* « li tba3o 9ell mn octobre », « الأكثر مبيعا من أكتوبر » : depuis octobre, pas octobre seul */
  if (k.name === 'sales' && a.by === 'item' && /^\d{4}-\d\d$/.test(a.period || '') && a.period < c.W.today.slice(0, 7) && FROM.test(` ${c.s0} `)) return put({ period: `${a.period}..${c.W.today}` });
  /* « la dernière facture de Volailles Chaouia » : celle-là, pas tout ce qu'on y a dépensé cette année. */
  if (k.name === 'expenses' && a.supplier && !a.about && on(LASTBILL)) return put({}, { focus: 'last_bill', exact: true });
  /* « les 3 meilleurs clients », « top five customers » */
  if (k.name === 'customers' && a.what === 'best' && !a.name) { const m = TOPN.exec(` ${c.s0} `), v = m && (m[1] || m[2]), top = v && (+v || COUNTS[v]); if (top > 1 && top < 9) return { ...best, focus: 'top', about: top }; }
  /* « les accessoires » → « et leur marge ? » : la leur, pas celle de la boutique. */
  if (k.name === 'profit' && !c.P && L && L.name === 'sales' && L.args && (L.args.category || L.args.item) && (has('margin') || best.focus === 'margin') && on(THEIRS)) return { ...best, calls: [{ name: 'sales', args: { period: L.args.period, ...(L.args.item ? { item: L.args.item } : { category: L.args.category }) } }], focus: 'margin', conf: Math.max(best.conf, 0.88), exact: true };
  /* « how many couscous can I sell ? » : ce qui se vendrait, pas ce qui s'est vendu. */
  if (k.name === 'sales' && on(CANSELL)) return unsure(best);
  /* « la boisson la plus chère », « le plat le moins cher » : le prix affiché, pas les ventes. « ventes hors ligne » : Kiwi ne les compte pas à part. */
  if (k.name === 'sales' && (on(PRICIEST) && !say(SOLD) || on(OFFLINE))) return unsure(best);
  /* Le rayon du petit déjeuner passe avant le raccourci « le matin ». */
  if (k.name === 'sales' && !a.category && best.focus !== 'day_parts' && !/ramadan/.test((a.period || '') + (a.compare || '')) && !/ (?:apres|after|ba3d|b3d|mora|mor|بعد|مورا|من بعد) (?:l |le |the )?\S*(?:ftour|ftor|iftar|فطور|فطار)/.test(` ${c.s0} `) && !(c.item() || {}).full && (BREAKFAST.test(norm(a.item)) || tokens(c.rest).some((w) => BREAKFAST.test(w)))) {
    const cat = (c.W.cats || []).filter((x) => BREAKFAST.test(norm(x)));
    if (cat.length === 1 && a.item && !BREAKFAST.test(norm(a.item))) {
      const t = tokens(norm(a.item)).map((w) => BREAKFAST.test(w) ? norm(cat[0]) : w).join(' '), x = findName(t, c.W.items || [], norm);
      if (x?.full && x.names.length === 1 && x.said.length === tokens(t).length) return put({ item: x.names[0] });
    }
    if (cat.length === 1 && (!a.item || BREAKFAST.test(norm(a.item)))) return put({ item: undefined, category: cat[0], ...(!a.by && has('best', 'worst') ? { by: 'item', order: has('worst') ? 'worst' : 'best' } : {}) });
  }
  /* « breakfast sales », « ftour ch7al bi3na » sans formule de ce nom à la carte : les ventes du matin */
  if (k.name === 'sales' && a.item && !c.item() && BREAKFAST.test(norm(String(a.item)))) return put({ item: undefined, hours: '-12' });
  /* « achmen boisson katba3 kter ? » : le premier du rayon, pas le total du rayon */
  if (k.name === 'sales' && a.category && !a.by && !a.item && !a.compare && !best.focus && (has('which', 'what') || /^\s*(?:و)?(?:li|lli|اللي|لي) /.test(c.s0)) && on(MOST)) return put({ by: 'item', order: 'best' });
  /* « plus de ventes qu'hier ? », « better than last month ? » : la période en cours contre celle-là, pas celle-là toute seule. */
  if (on(THANWHEN) && c.P && !a.compare) {
    const now = /^(?:yesterday|last_\w+day|\d{4}-\d\d-\d\d)$/.test(c.P) ? 'today' : c.P === 'last_week' ? 'this_week' : c.P === 'last_month' || /^\d{4}-\d\d$/.test(c.P) && c.P < c.W.today.slice(0, 7) ? 'this_month' : /^(?:last_year|\d{4})$/.test(c.P) ? 'this_year' : null;
    if (k.name === 'customers' && !a.name) return unsure(best); if (now && k.name === 'sales' && a.period === c.P && !a.by) return put({ period: now, compare: c.P }, { focus: 'compare', conf: Math.max(best.conf, 0.88) });
  }
  if (k.name === 'goal' && !a.amount && on(YEARGOAL) && !has('month')) return unsure(best);
  if (k.name === 'file' && (has('refund', 'cancel') || a.kind === 'clients' && say(VIP))) return unsure(best);
  if (k.name !== 'change' && k.name !== 'message' && c.supplier() && say(PENDING) && !has('bill', 'debt', 'paid')) return unsure(best);
  /* « كيسان » sonne comme « Cuisine » : des verres, pas ce fournisseur. */
  if (k.name === 'owed' && a.supplier && c.supplier() && c.supplier().said.every((w) => CUPW.test(w))) return { ...best, calls: [{ name: 'stock', args: { item: c.typed(c.supplier().said) } }], focus: null };
  if (k.name === 'stock' && !c.dh.length) {
    if (on(SOMEORDER) && !has('stock', 'missing') && c.P && c.P !== 'today') return unsure(best);
    const cup = say(CUP) && tokens(c.rest).find((w) => CUPW.test(w)), own = cup && [c.ingredient(), c.item()].find((x) => x && x.full && x.said.some((w) => CUPW.test(w))); if (cup && !own && !(best.each) && a.item && !tokens(String(a.item).toLowerCase()).some((w) => CUPW.test(w) || goodsWord(w) && /^(?:verre|gobelet)/.test(w))) return put({ item: c.typed([cup]) }, { focus: best.focus === 'order' ? 'order' : null });
  }
  if ((k.name === 'stock' || k.name === 'sales') && (a.item || a.category || a.size) && (c.W.sizes || []).length && !a.by) { const h = hue(c, a); if (h) return k.name === 'stock' ? put({ color: h }) : unsure(best); }
  return best;
}
/* La couleur dite, sauf quand elle est dans le nom de l'article (« Blazer Ivoire »). */
export function hue(c, a) {
  if (!c.say(HUE) || / black friday /.test(` ${c.s0} `)) return null; const named = tokens(String(a.item || '').toLowerCase());
  const w = tokens(c.rest).find((x) => HUE.test(` ${x} `)); return w && !named.includes(w) ? c.typed([w]) : null;
}
/* Une échéance ou une prévision ne se demande pas pour un mois passé depuis presque un an : c'est celui qui vient. */
export function soon(p, today) {
  const m = /^(\d{4}-\d{2})(?:-\d{2})?(?:\.\.\d{4}-\d{2}(?:-\d{2})?)?$/.exec(p || ''); if (!m) return null; const months = (+today.slice(0, 4) - +m[1].slice(0, 4)) * 12 + +today.slice(5, 7) - +m[1].slice(5); return months >= 9 && months <= 12 ? nextYear(p) : null;
}
/* « viande hachée w fromaj » : un nom trouvé d'un côté, un mot que rien n'explique de l'autre. */
export function halfHeard(best, segs, d, found) {
  if (found.length !== 1 || segs.length !== 2) return false; const lone = (s) => { const x = d(s), w = tokens(x.rest).filter((t) => !FILLER.has(t) && !/\d/.test(t) && !x.known(t)); return w.length === 1 && w[0].length > 3 && !x.P; };
  return segs.some((s) => !found[0].said.some((w) => tokens(s).includes(w)) && lone(s));
}
