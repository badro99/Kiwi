/* Kiwi AI · le dernier contrôle : tout ce que la phrase a dit se retrouve dans la recherche, ou Kiwi ne répond pas seul.
 *
 * Mesuré le 29 déc. 2026 sur 1 600 conversations neuves : la confiance des règles ne sépare pas les bonnes réponses des mauvaises.
 * Ce qui les sépare est écrit dans la phrase :
 *   « meilleur vendeur de café, comparé à novembre »   la comparaison tombe           79 % de réponses fausses
 *   « les desserts, pas le cheesecake »                l'exception devient le sujet    74 %
 *   « ventes de Hicham hier ? » → « en espèces »       la suite oublie Hicham          67 %
 *   « les tickets de plus de 900 »                     le nombre ne sert à rien        62 %
 * Chaque contrôle a un nom. Le premier qui parle retire à la lecture le droit de répondre seule ; l'IA la reçoit comme piste. */
import { motif as M, norm } from './norm.mjs';
import { tokens, goodsWord } from './names.mjs';
import { ITSTHEM } from './onward.mjs';
import { FILLER } from './words.mjs';
import { period } from '../period.mjs';
import { second } from './second.mjs';
import { beyond } from './beyond.mjs';
import { lone } from './twofold.mjs';
/* « mon heure de pointe ? » est entière ; « et le rush ? » continue la phrase d'avant */
const WHATHOUR = /(?<![a-z])(?:heures?|hours?|time|when|quand|sa3a|wa9t|we9t)(?![a-z])|ساعه|وقت|فوقاش/;

const VS = M('par rapport (?:a|au|aux|l|la|b|m3a)|compar\\w*|versus|vs|contre|compared (?:to|with)|against|mo9aran\\w*|m9arn\\w*|mou?9arana|than', '(?:ب|بال|ال)?مقارنه|قارن\\S*|بالمقارنه|مقابل');
/* « إلا زدت 2 درهم » veut dire « si », « sans vider ma caisse » et « what's not moving » n'écartent rien. */
const OMITVOID = / (?:sans|hors|excluding|without|bla|بلا|بدون|من غير) (?:les |the |l )?(?:annul\w*|cancellations?|voids?|(?:ال)?(?:الغاءات|الغاء|ملغاه))(?= )/g;
const NOT = /(?<= )(?:sauf|excepte|except|excluding|excl|(?:but|and|,) not|not (?:the|including|counting)|hors|sans(?! (?:doute|faute|probleme|compter|tva|taxe|ht|arret|oublier|internet|connexion|\S+(?:er|ir|re) ))|without(?! (?:vat|tax|fail|doubt|\S+ing ))|illa|mn ghir|men ghir|min ghir|ma ?3ada|ما ?عدا|باستثنا|من غير|بلا(?! (?:ما|شك|زعاف|مشكل)))(?= )/;
const ONLY = / (?:only|seulement|uniquement|exclusivement|فقط|حصرا|(?:ghir|ghi|غير) (?:f|l|fl?\w+|ف\S+|ل\S+)) /;
const SINCE = /(?:^| )(?:depuis|since|from|des|mn|men|min|melli|mlli|من|منذ|مند|ملي)(?: (?:le|la|les|l|the|debut|nhar|bdayt|bdaya|early|start|of|de|du|بدايه|نهار|يوم|اول|ليله))* ,/, MORETHAN = /(?:plus|moins|mieux|more|less|better|worse|kter|ktar|ktr|7sen|a7sen|a7san|9ell|a9ell|khayb|اكثر|اكتر|كثر|كتر|احسن|حسن|افضل|اقل|قل)(?: \S+){0,3} $/;
/* « les desserts qui partent » : pas quelqu'un. Il faut que la question commence par là, ou finisse par « c'était qui ? ». */
const WHO = /^ (?:(?:et|and|w|و|ok|alors|c est|dis moi) )?(?:who|qui(?= (?!se |ne |s ))|chkoun|chkon|chkoune|شكون|منو)(?! (?:huma|هما|هوما|هي|هو) )| c (?:etait|est) qui $|(?:من(?= (?:باع|فتح|سد|غلق|يفتح|الذي))|which (?:waiter|server|seller|employee|cashier)|quel(?:le)? (?:serveu\w+|vendeu\w+|employe\w*)) /;
const CANNED = /^(?:source|codes|fraud|others|plans|outside|offbooks|file_taxes)$/, LIKELY = 0.2, SURE = { outside: 0.18 }, HIDDEN = M('(?:au|en|du|f|b) ?(?:noir|nwar|black)|sans (?:ticket|facture|declarer)|non declare\\w*|off the books|under the table|hide|cacher|khebbi\\w*', '(?:ف|في|ب)?(?:ال)?نوار|بلا (?:تيكي|فاتوره|ما نصرح)|نخبي\\S*|اخفا\\S*'), TOTALS = /^(?:sales|profit|expenses|team|stock|customers|cancellations|forecast)$/;
/* Ce qu'une recherche nomme de précis. */
const NAMED = ['item', 'items', 'category', 'seller', 'person', 'name', 'to', 'supplier', 'ingredient', 'about', 'channel', 'size', 'color', 'text'];
const BESTSELLER = / (?:best|top|worst) ?sell(?:er|ers|ing) /, PAIDBY = M('(?:par|en|by|in|b|f|fel|bel|avec) ?(?:la |l |le )?(?:carte|cb|card|especes?|cash|liquide)|tpe|cash|especes', '(?:ب|بال|نقد|ف)?(?:الكارط|كارط|الكاش|كاش|نقدا|البطاقه|بطاقه)');
const SHARE = / (?:(?:la |quelle )?part (?:de|du|des)|share|pourcentage|percentage|proportion|نسبه) /, BUNDLE = / (?:packs?|bundles?|combos?|باك|باكات) /;
const THANWHAT = / (?:plus|moins|mieux|more|less|better|worse|kter|ktar|ktr|a7san|اكثر|احسن|كثر|كتر) (?:\S+ ){0,2}(?:que|than|mn|men|من)(?! (?:ناحيه|حيث|بين|na7iya)) /;
const MYPLAN = / (?:abonnement|subscription|forfait|اشتراك\S*|لابونمون) /, PAIDFOR = / (?:j ai paye|i paid|paid|khlest|khelest|دفعت|خلصت|اديت) /, NOTGOODS = / (?:mn ghir|men ghir|sauf|except|hors|a part|من غير|ما عدا|باستثنا) (?!vente|vendre|sale|sell|bi3|لبيع|بيع)\S/;
const ABOUTFILE = /^ (?:(?:et|w|and|و) )?(?:avec|with|m3a|مع|chno (?:li )?na9s|chno khass|il manque|qu est ce qu il manque|what s missing|whats missing|شنو (?:اللي |لي )?ناقص|شنو خاص|ماذا ينقص) ?/, NOTTHAT = /^ (?:non )?(?:pas|not|no|machi|mchi|ليس|ماشي|مشي) /;
/* « the » n'est pas du thé, « مايو » est un mois ; un repas dit une heure, pas un plat. */
const NOTFOOD = /^(?:the|process\w*|مايو|mayo|breakfast|brunch|lunch|dinner|dejeuner|diner|petit|dej|l?ftour|l?ghda|l?3cha|(?:ال)?(?:فطور|غدا|غداء|عشا|عشاء))$/;
const values = (v) => (v && typeof v === 'object' ? Object.values(v).flatMap(values) : v == null ? [] : [String(v)]);
const NUM = /(?<![a-z\d.,\u0621-\u064a])\d+(?:[.,]\d+)?(?![a-z\d\u0621-\u064a]|[.,]\d)/g;
/* Les réponses où un nombre dit compte : un seuil, un prix, une quantité. « Un four à 12 000, je peux ? » n'en est pas. */
const COUNTED = /^(?:sales|stock|customers|expenses|item|change|team|supplier_prices|goal)$/, INSTEAD = / (?:au lieu d\S*|instead of|blas[ta]\w*|bdel|بدل\S*|بلاصه|عوض) /, LONGAGO = / \d+ (?:jours?|semaines?|mois|days?|weeks?|months?|yawm|iyam|chhour|chher|يوم|ايام|شهر|اشهر|شهور|اسبوع|اسابيع) /;
/* Un nombre qui fait partie du nom ou du rang, pas un filtre : « 50 cl », « 2 eme », « numero 1 ». */
/* « mn 9h l daba » : c'est aujourd'hui. */
const TILLNOW = / (?:mn|men|depuis|from|de|من) \d{1,2} ?h?(?: \d\d)? (?:l|7ta l|hta l|a|to|jusqu a|till|until|حتي ل|ل)? ?(?:db|daba|dba|maintenant|now|دابا)(?= )/g;
const plain = (s) => s.replace(/(?<= )\d+(?:[.,]\d+)? ?(?:cl|ml|l|kg|g|cm|mm|px|m2|er|ere|eme|ieme|e|st|nd|rd|th)(?= )/g, ' ').replace(/ (?:only|plus que|reste(?: plus)?(?: que)?|just|b9a\w*(?: ghir| ghi)?|ba9i\w*(?: ghir| ghi)?|باقي\S*(?: غير)?|بقا\S*(?: غير)?) \d+(?= )/g, ' ').replace(/ (?:numero|number|n|no|raqm|رقم|top) \d+(?= )/g, ' ');

export function strict(r, c, prev) {
  if (!r || !r.sure || !c) return null;
  const s = ` ${c.s0} `.replace(/\s+/g, ' '), calls = r.calls || [], k = calls[0], a = (k && k.args) || {}, { has, say } = c;
  /* Une réponse toute faite part sur un mot (« source », « noir », « code ») : la seconde lecture doit la trouver plausible.
   * Mesuré : les bonnes sont au-dessus de 0,3, les mauvaises au-dessous de 0,2. */
  if (r.reply) return r.reply === 'plans' && PAIDFOR.test(s) ? 'canned' : CANNED.test(r.reply) && !(r.reply === 'fraud' && say(HIDDEN) && has('sale', 'did')) && !(r.reply === 'source' && tokens(c.s0).length < 6 && !/\d/.test(s)) && (second(c).of(`«${r.reply}»`) ?? 1) < (SURE[r.reply] ?? LIKELY) ? 'canned' : null;
  /* « متى تنتهي صلاحية اشتراكي » : l'abonnement, pas la date limite d'un article */
  if (k && k.name === 'how_to' && (a.topic === 'expiry' && MYPLAN.test(s) || a.topic === 'employee' && c.any.length)) return 'topic';
  if (!k || r.decided || k.name === 'tax_rule' || k.name === 'how_to' || k.name === 'memory' || k.name === 'change' && /^(?:note|reminder)$/.test(a.kind || '')) return null;
  /* « mon meilleur serveur ? » → « elle est en retard combien de fois ? » : d'elle, pas de toute l'équipe */
  if (prev && prev.held && prev.held.as === 'team' && ITSTHEM.test(` ${c.s0} `) && !['person', 'seller', 'name', 'to', 'item'].some((x) => a[x])) return 'them';
  { const x = beyond(r, c, prev) || lone(c, r, prev); if (x) return x; }
  const said = values(calls.map((x) => x.args)).concat(values(r.about)).join(' '), one = calls.length === 1, arg = (...ks) => calls.some((x) => ks.some((y) => (x.args || {})[y] != null));
  /* l'exception dite, et que la recherche ne porte pas */
  if (!arg('except') && !(a.order === 'none' && !NOTGOODS.test(s)) && NOT.test(calls.every((x) => x.name === 'sales') ? s.replace(OMITVOID, ' ') : s) && k.name !== 'message' && k.name !== 'file' && !/^(?:(?:before|no)_vat|no_float)$/.test(r.focus || '')) return 'except';
  if (k.name === 'change' && ONLY.test(s)) return 'only';
  /* deux moments comparés, un seul compté */
  if (one && !arg('compare', 'against') && (say(VS) || has('compare') && c.ps.length > 1) && /^(?:sales|team|forecast|cancellations|customers|expenses|goal|profit|supplier_prices|taxes)$/.test(k.name) && (c.ps.length || prev) && a.by !== 'weekday' && a.by !== 'hour' && !(a.by && !say(VS))) return 'compare';
  if (one && k.name === 'sales' && a.by === 'hour' && !arg('compare') && say(VS) && c.ps.filter((x) => !/^last_\d+_/.test(x)).length > 1) return 'compare';
  /* « la semaine dernière contre celle d'avant », puis « seulement la carte » : la comparaison tient toujours */
  { const was = prev && (prev.calls || []).length === 1 && prev.calls[0]; if (one && was && was.name === 'sales' && (was.args || {}).compare && k.name === 'sales' && !arg('compare') && !c.P && ONLY.test(s)) return 'compare'; }
  if (arg('compare') && a.compare !== 'previous' && /^(?:item|category|seller|method|channel|size|color|ticket)$/.test(a.by || '')) return 'compare';
  /* un nombre qui n'a servi à rien */
  if (COUNTED.test(k.name) && !INSTEAD.test(s) && !(LONGAGO.test(s) && /^(?:lost|dead)$/.test(a.what || ''))) {
    const own = `${said} ${calls.map((x) => values(x.args).map((v) => { const p = period(v, c.W.today); return p ? `${p.from} ${p.to}` : ''; }).join(' ')).join(' ')}`.replace(/[-.:/](?=\d)/g, ' '), got = new Set((own.match(/\d+/g) || []).map(Number)), typed = new Set(plain(s).match(NUM) || []);
    for (const n of plain(` ${c.rest} `).replace(TILLNOW, ' ').match(NUM) || []) { const v = parseFloat(n.replace(',', '.')); if (typed.has(n) && !got.has(v) && !got.has(Math.floor(v)) && !(c.hours && said.includes(c.hours))) return 'number'; }
  }
  /* « depuis mardi » : jusqu'à aujourd'hui, pas mardi seul */
  { const m = SINCE.exec(c.rest); if (m && c.P && !/\.\./.test(said) && !MORETHAN.test(c.rest.slice(0, m.index + 1)) && arg('period')) { const p = period(a.period || '', c.W.today); if (p && p.to < c.W.today) return 'since'; } }
  /* « qui a ouvert ce matin ? » : quelqu'un, pas un horaire */
  if (k.name === 'shop_info' && a.what === 'hours' && WHO.test(s)) return 'who';
  if (k.name === 'sales' && WHO.test(s) && !arg('seller') && a.by !== 'seller' && !has('client')) return 'who';
  /* « le jeudi », « les week-ends » : ces jours-là, pas tous */
  if (/^last_\d+_\w+days$/.test(c.P || '') && a.by !== 'weekday' && !a.period?.endsWith(':weekends') && !values(calls.map((x) => x.args)).includes(c.P) && !values(calls.map((x) => x.args)).some((v) => String(v).endsWith(':' + c.P.replace(/^last_\d+_/, '')))) return 'days';
  /* « annulés par Yusuf », « chaimae sales yesterday » : un prénom que Kiwi ne connaît pas, et une réponse sur toute la boutique. */
  const odd = [...new Set(r.odd || [])].filter((w) => w.length > 2), any = NAMED.some((x) => arg(x));
  if (one && !any && /^(?:sales|expenses|cancellations|why_changed|margin_trend|team|customers|profit)$/.test(k.name) && odd.some((w) => s.includes(` par ${w} `) || s.includes(` by ${w} `) && !/^(?:money|amount|value|spend|number|size|weight)/.test(w) || s.startsWith(` ${w} sales `) || s.startsWith(` ${w} s sales `) || s.startsWith(` ventes ${w} `) || s.startsWith(` ventes de ${w} `))) return 'stranger';
  if (odd.length > 1 && k.name === 'message') return 'word';
  if (one && !any && k.name === 'sales' && a.by !== 'item' && a.by !== 'category' && tokens(c.s0).some((w) => goodsWord(w) && !NOTFOOD.test(w))) return 'goods';
  /* « la famille la plus faible, en semaine » : des rayons, pas des jours */
  if (k.name === 'sales' && a.by === 'weekday' && has('category')) return 'shelf';
  if (k.name === 'sales') {
    /* de l'équipe, en espèces, une part : le mot est là, pas la recherche */
    if (has('team') && !arg('seller') && !calls.some((x) => x.args.by === 'seller') && !BESTSELLER.test(s)) return 'team';
    if (PAIDBY.test(s) && !arg('method') && !calls.some((x) => x.args.by === 'method')) return 'method';
    if (SHARE.test(s) && !a.by && r.focus !== 'share') return 'share';
  }
  if (one && k.name === 'sales' && THANWHAT.test(s) && !arg('compare', 'against', 'over', 'under', 'by')) return 'than';
  if (BUNDLE.test(s) && (k.name !== 'change' || a.kind === 'price' && c.item() && !/pack|bundle|combo|باك/i.test(c.item().names[0]))) return 'bundle';
  if (/^(?:owed)$/.test(k.name) && ONLY.test(s)) return 'only';
  if (one && /^(?:item|margin_trend|forecast)$/.test(k.name) && c.P && !/^(?:today|all)$/.test(c.P) && !arg('period', 'days', 'date', 'from', 'month') && !values(calls.map((x) => x.args)).includes(c.P)) return 'period';
  /* la suite courte qui perd de qui, ou de quoi, on parlait */
  if (prev && (prev.calls || []).length && one) {
    const L = prev.calls[prev.calls.length - 1], b = L.args || {}, had = NAMED.filter((x) => b[x] != null), has2 = NAMED.some((x) => a[x] != null) || a.name, words = tokens(c.rest).filter((w) => !FILLER.has(w) && w.length > 1).length;
    /* après un fichier préparé, « qu'est-ce qu'il manque ? » ; après une dépense, « pas en espèces » */
    if (L.name === 'file' && k.name !== 'file' && (ABOUTFILE.test(s) || words < 3 && !c.ps.length)) return 'thread'; if (L.name === 'change' && k.name !== 'change' && NOTTHAT.test(s)) return 'thread';
    if (had.length && !has2 && words < 5 && !/^(?:weekday|houses|fees)$/.test(r.focus || '') && !(r.focus === 'hour' && WHATHOUR.test(s)) && !(a.by === 'day' && /^(?:best|worst)$/.test(r.focus || '')) && !(k.name === L.name && values(b).some((v) => said.includes(v) && !/^\d|_/.test(v))) && TOTALS.test(k.name)) return 'thread';
  }
  return null;
}
