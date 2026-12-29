/* Kiwi AI · ce que l'IA laisse tomber en relisant, remis d'après la phrase.
 *
 * L'IA comprend mieux les tournures ; les règles lisent mieux une date, un nom du carnet, un mot précis. Mesuré le 28 déc. 2026 sur 91
 * questions neuves : presque toutes les réponses à côté venaient de là. « Combien de couverts samedi » devenait le jour de la semaine le
 * plus fort, « Soufiane me doit combien » la liste de tout le monde, « mon plafond » la déclaration du trimestre. Ici, rien ne se
 * devine : on ne remet que ce que la phrase dit en toutes lettres (U.saw), ou la personne que la réponse d'avant montrait.
 *
 *   mend(V, { R, U, prev, today })   V : la lecture de l'IA complétée (both.mjs) ; R : ce qu'elle a vraiment écrit */
import { dated, moment } from './moment.mjs';
import { costIn } from './house.mjs';
import { goodsWord, tokens } from './names.mjs';
import { norm } from './norm.mjs';
import { direction, proven, written } from './proof.mjs';
import { ALREADY, HOWTO, SWAPIT, UNDO, VARIANT } from './unmet.mjs';

export const WEEK = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
const ISO = /^\d{4}-\d{2}-\d{2}$/, ONEDAY = /^(?:today|yesterday|tomorrow|last_\w+day|\d{4}-\d{2}-\d{2})$/, SHORT = /^(?:this|last)_week$|^last_7_days$/;
const day = (d) => WEEK[new Date(d + 'T12:00:00Z').getUTCDay()], shift = (d, n) => new Date(Date.parse(d + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10);
const weekday = (p, today) => (ISO.test(p) ? day(p) : p === 'today' ? day(today) : p === 'yesterday' ? day(shift(today, -1)) : p === 'tomorrow' ? day(shift(today, 1)) : (/^last_(\w+day)$/.exec(p) || [])[1] || null);
const month = (p, today) => { const m = Number(today.slice(0, 4)) * 12 + Number(today.slice(5, 7)) - 1, at = (n) => `${Math.floor(n / 12)}-${String(n % 12 + 1).padStart(2, '0')}`; return p === 'this_month' ? at(m) : p === 'last_month' ? at(m - 1) : p === 'next_month' ? at(m + 1) : /^\d{4}-\d{2}$/.test(p || '') ? p : null; };

/* Où chaque recherche range un nom : quelqu'un de l'équipe, ou un client. */
const TEAM = { team: 'person', salary: 'person', shop_info: 'person', sales: 'seller' }, CLIENT = { customers: 'name', cheques: 'name', message: 'to' };
const RANKED = /^(?:best|lost|new|today|count)$/, ALONE = /^(?:buys|phone|visit|points)$/, FINISH = /(?:fini\w*|termin\w*|boucl\w*|clotur\w*|end\w*|close) .{0,12}(?:annee|mois|semaine|year|month|week)|(?:nsaliw|nkemmlo|nkemlou) .{0,8}(?:l ?3am|chher|simana)|(?:نساليو|نكملو|سننهي) .{0,8}(?:العام|السنه|الشهر|السيمانه)/, TOPAY = /(?:a|dois) (?:payer|regler)|(?:payer|regler) (?:dans|avant|le|fin)|dans \d+ jours|(?:to|must) pay|due (?:in|on|by)|khass\w* n?khell?es|خاصني نخلص|يجب اداء|للاداء/, OWESME = /(?:me|nous|m) doi(?:t|vent)|owes? (?:me|us)|(?:kay|kat|ki|kt|kai)sal(?:ni|na|oni)|كيسال(?:ني|نا|وني)|كتسال(?:ني|نا)|(?:مدين|يدين) (?:لي|لنا)/, WHOSOLD = /(?:^| )(?:qui|who|chkoun|chkon)(?: est ce qui| li)? (?:(?:a|l a|en a|has) )?(?:le plus |the most )?(?:encaiss|vendu|vend|serv|sold|sell|cashed|ba3|kaybi3|serba)|(?:شكون|من)(?: اللي| الذي)? (?:باع|كيبيع|خدم الطاوله|قبض)/, CASHWORD = /espece|cash|liquide|kach|carte?s?(?: |$)|card|كاش|نقد|كارط|بطاقه/, SAMEHOUR = /(?:meme|memes) heures?|same (?:time|hour)|nefs l ?we[q9]t|نفس الوقت|نفس الساعه/, ISIT = /mont|descen|augment|baiss|mieux|moins bien|up or down|going (?:up|down)|better|worse|tal3|nazel|habet|طالع|نازل|هابط|احسن/, RAISE = /augment|raise|de plus|zid|nzid|زيد|نزيد|زياده/, DUES = /salaire|paye|loyer|facture|cnss|impot|fournisseur|charges|salar|wages|rent|bills?|suppliers?|khel[sl]|lkra|خلص|خلاص|كرا|اجور|فاكتور|فواتير/, PAIDUP = /(?:^| )(?:a (?:paye|regle|rembourse)|has (?:paid|settled)|did .{0,20}pay|khell?sat?|khelsat|خلصات?|خلصني|دفعت?|سدد)(?: |$)/, ENOUGH = /assez|enough|suffi|de quoi payer|كافي|يكفي|كيكفي|ykfi|kaykfi/,
  ORDERIT = /^ ?(?:et |ok |alors |vas y )?(?:commande[srz]?|recommande[srz]?|order|reorder|tleb|tlob|كوموندي|تكوموندي|طلب|اطلب)(?: |$)/, ACCOUNTANT = /comptab|fiduciaire|accountant|محاسب|kontabl|komptabl/, SINCE = /depuis quand|depuis combien|since when|how long|(?:mn|men) ?(?:imta|imtta|fo9ach|weqtach)|منذ متي|من امتي|من فوقاش|شحال هادي/, SHE = /(?:^| )(?:elle|il|she|he|hiya|howa|houwa|هي|هو)(?: |$)/, HIM = /(?:^| )(?:lui|him|her|lih|liha|ليه|ليها|له|لها)(?: |$)/;
/* « on est à combien, là ? » : maintenant, donc aujourd'hui. « là » seul, à la fin : ailleurs c'est l'article. */
export const NOWISH = / la \??\s*$|maintenant|en ce moment|jusqu ici|(?:^| )(?:now|rn|so far|daba|deba)(?: |$)|دابا|الان|لحد الساعه/;
const WAS = /(?:^| )(?:etai(?:t|ent)|a (?:travaille|bosse|ouvert)|ont (?:travaille|bosse)|(?:est|sont) venue?s?|a pointe|was|were|worked|came|kan|kant|kanou?|khdem|khedmat|khedmou?|ja|jat|jaw|كان\S*|خدم\S*|جا|جات|جاو|حضر\S*)(?: |$)/;
const CEILING = /plafon|ceiling|turnover limit|سقف/, CNSS = /(?:^| )(?:la )?cnss(?: |$)|الضمان الاجتماعي/, TABLES = /(?:^| )(?:tables?|tablat|tabla|طابل\S*|طاول\S*|طبالي|طبله)(?: |$)/;
/* « de la semaine » : un jour comme les autres. « cette semaine » : ces sept jours-là. */
const THISWEEK = /cette semaine|semaine (?:derniere|passee)|(?:this|last) week|had (?:l ?)?simana|simana li fatet|هاد السيمانه|هذا الاسبوع|الاسبوع الماضي|السيمانه اللي فاتت/;
const COUNT = { deux: 2, trois: 3, quatre: 4, cinq: 5, two: 2, three: 3, four: 4, five: 5, jouj: 2, zouj: 2, tlata: 3, rb3a: 4, khamsa: 5, جوج: 2, زوج: 2, اثنان: 2, اثنين: 2, ثلاثه: 3, تلاته: 3, ربعه: 4, اربعه: 4, خمسه: 5 };
/* « et deux ? », « et 3 personnes ? » : rien d'autre dans la phrase. */
export const howMany = (said) => { const m = /^ ?(?:et |and |w |o |و ?)?(?:pour |for |si j en (?:prends|embauche) |l )?(\d{1,2}|[a-z0-9]+|[\u0621-\u064a]+)(?: (?:personnes?|people|serveurs?|serveuses?|employes?|nas|ناس|اشخاص))? ?\??$/.exec(said.trim()); const n = m && (COUNT[m[1]] || Number(m[1])); return n >= 2 && n <= 20 ? n : null; };
const WEEKEND = /(?<![a-z])(?:le |les |f |fl ?|l)?week ?ends?(?![a-z])|(?:ال|ف)?ويكاند|نهايه الاسبوع/;

/* « كم اشترت سميرة منذ بداية السنة؟ » : une somme. « elle achète quoi ? » : des articles. */
const HOWMANYDH = /(?<![\p{L}\d])(?:combien|how much|ch7al|chhal|montant|amount|total|شحال|كم|(?:ال)?مبلغ|(?:ال)?مجموع)(?![\p{L}\d])/u, WHATITEMS = /(?<![\p{L}\d])(?:quoi|qu est ce|quels?|quelles?|what|which|chno|chnou|achmen|ach|شنو|اش|اشمن|ماذا|ما الذي|اي)(?![\p{L}\d])/u, CLOCK = /(?<![\p{L}\d])\d{1,2} ?(?:h(?:\d\d)?|am|pm|:\d\d)(?![\p{L}\d])/iu;
export function mend(V, /** @type {any} */ { R, U, W = {}, prev, today }) {
  const k = V.calls[0], a = k.args = { ...k.args }, S = U.saw || {}, said = S.said || '', P = (S.periods || []).length === 1 ? S.periods[0] : null, raw = R.calls[0].args || {}, was = prev && prev.calls && prev.calls[prev.calls.length - 1], had = (was && was.args) || {}, held = (prev && prev.held) || {};
  const plain = (/** @type {any} */ f = null) => { V.focus = f || null; delete V.about; };

  /* Rien que la phrase ne dise pas (proof.mjs). « elle » n'est le nom de rien : la case se vide, et le vrai nom y revient plus bas. */
  if (V.focus && !proven(k.name, V.focus, said, (prev || {}).focus)) plain();
  /* Le nom que les règles ont trouvé dans la phrase y est, même écrit autrement (« القهوة » pour « Café en grains ») : l'IA le recopie du brouillon. */
  const seen = [...Object.values(had), ...(S.names || []), ...(U.calls || []).flatMap((c) => Object.values(c.args || {}))];
  for (const x of ['person', 'seller', 'name', 'to', 'item', 'supplier', 'ingredient']) if (typeof a[x] === 'string' && a[x] !== 'all' && !written(a[x], said, seen)) delete a[x];
  /* « كيفاش كنلغي تيكي » : l'annuler, pas la page des annulations. « ajouter une couleur à la robe » : sa fiche, pas un nouveau produit. */
  if (k.name === 'how_to') { const s = ` ${said} `; if (a.topic === 'cancelled' && UNDO.test(s) && HOWTO.test(s)) a.topic = 'refund'; else if (W.shelves && SWAPIT.test(s) && /^(?:refund|cancelled|price|add_item|stock|clients)$/.test(a.topic || '')) a.topic = 'exchange'; else if (W.shelves && a.topic === 'add_item' && VARIANT.test(s) && !ALREADY.test(s)) a.topic = 'sizes_colors'; }
  if (k.name === 'stock' && a.item && a.what === 'low') delete a.what;
  if (k.name === 'customers' && a.name && a.what === 'buys' && HOWMANYDH.test(said) && !WHATITEMS.test(said)) { delete a.what; plain(V.focus === 'buys' ? null : V.focus); }
  /* « les deux dernières semaines » : l'IA n'a que « sept jours » dans sa liste, les règles ont lu la vraie durée. */
  if (a.period === 'last_7_days' && P && P !== a.period && a.compare == null) a.period = P;
  /* « la marge des abayas » : `item` sur tout un rayon sert à changer ses prix. Sans prix à changer, le grand modèle répond. */
  if (k.name === 'item' && a.category && (!a.item || a.item === 'all') && !['price', 'percent', 'add'].some((x) => a[x] != null)) { V.sure = false; V.deep = true; return V; }
  /* « combien par jour, seulement le week-end ? » : la moyenne de tous les jours ne le dit pas. */
  if (k.name === 'sales' && a.per === 'day' && WEEKEND.test(` ${said} `)) { V.sure = false; V.deep = true; return V; }
  if (k.name === 'change' && dated(a, said, today)) a.kind = 'reminder'; if (k.name === 'change' && a.kind === 'reminder' && a.text) { a.text = moment(a.text, said); const mine0 = ((U.calls || [])[0] || {}).args || {}; if (U.sure && mine0.kind === 'reminder' && mine0.text && CLOCK.test(said) && !CLOCK.test(a.text)) a.text = mine0.text; }
  /* « شحال خسر عثمان هاد الشهر » : ce mois-ci, pas depuis toujours */
  if (k.name === 'customers' && a.name && !a.what && !a.period && !V.focus && P && P !== 'all') a.period = P;
  if (k.name === 'item' && !a.item && typeof had.item === 'string' && !a.category) a.item = had.item;
  const way = direction(said); if (way) for (const x of ['percent', 'add']) if (a[x] && (k.name === 'item' || (k.name === 'change' && a.kind === 'price'))) a[x] = way * Math.abs(a[x]);
  /* « baisse de 5 », « non, finalement 3 » : toujours une baisse. */
  if (!way && k.name === 'change' && was && was.name === 'change') for (const x of ['percent', 'add']) if (a[x] > 0 && had[x] < 0) a[x] = -a[x];

  /* ── le calendrier ── */
  /* « l3chiya », « midi » : l'heure est celle de nos règles, la même pour toutes les questions. */
  if (a.hours && S.hours && a.hours !== S.hours) a.hours = S.hours;
  /* « on finit l'année à combien ? » : ce qui est attendu, pas ce qui est fait. */
  if (k.name === 'sales' && FINISH.test(said)) { k.name = 'forecast'; k.args = { period: /annee|year|3am|عام|سنه/.test(said) ? 'this_year' : /semaine|week|simana|سيمانه|اسبوع/.test(said) ? 'this_week' : 'this_month' }; plain(); return V; }
  if (k.name === 'sales') {
    const only = R.days && R.days.length === 1 ? R.days[0] : null;
    /* « combien de couverts samedi » : ce samedi-là, pas tous les samedis. Les règles font la différence avec « le samedi ». */
    if (only && P && ONEDAY.test(P) && weekday(P, today) === only) { a.period = P; delete a.per; if (a.by === 'weekday') delete a.by; plain(/^(?:weekday|open_day)$/.test(R.focus || '') ? null : R.focus); }
    /* Une vente est passée : « ce samedi, j'ai vendu quoi ? », un lundi, c'est le samedi d'avant. */
    else if (ISO.test(a.period || '') && a.period > today && (!P || P === a.period || weekday(P, today) === day(a.period))) a.period = P && P !== a.period ? P : shift(a.period, -7) <= today ? shift(a.period, -7) : a.period;
    /* « et hier à la même heure ? » : aujourd'hui jusqu'à maintenant, contre ce jour-là jusqu'à la même heure. */
    if (SAMEHOUR.test(said) && P && ONEDAY.test(P) && P !== 'today' && !a.by && (!a.hours || !had.hours)) { delete a.hours; a.period = 'today'; a.compare = P; plain('compare'); }
    /* « il monte ou il descend ? » après le ticket moyen : lui, pas les ventes. */
    if (V.focus === 'compare' && was && was.name === 'sales' && /^(?:average|tickets)$/.test(prev.focus || '') && ISIT.test(said)) plain(prev.focus);
    /* « mercredi, c'était calme ? » : la journée, pas ses heures creuses. */
    if (V.focus === 'calm' && ONEDAY.test(a.period || '') && !/heure|hour|moment|creux|sa3a|ساعه|وقت/.test(said)) { delete a.by; plain(); }
    /* « qui a encaissé ? » : des gens, pas un nombre de tickets. */
    if ((!a.by || a.by === 'seller') && !a.seller && !a.per && WHOSOLD.test(said)) { a.by = 'seller'; a.order = a.order || 'best'; plain(); }
    /* « le plat qui rapporte le plus » : ce qu'il laisse, pas ce qu'il encaisse. */
    if (a.order === 'best' && U.sure && ((U.calls[0] || {}).args || {}).order === 'margin') a.order = 'margin';
    if (a.order === 'worst' && U.sure && ((U.calls[0] || {}).args || {}).order === 'low_margin') a.order = 'low_margin';
    /* Les espèces se lisent par moyen de paiement. « et en argent ? » après un classement veut dire « en dirhams ». */
    if (/^(?:cash|card)$/.test(V.focus || '') && a.by && a.by !== 'method') { if (CASHWORD.test(said)) { a.by = 'method'; delete a.order; delete a.limit; } else plain(); }
    if (a.by === 'weekday' && SHORT.test(a.period || '') && !THISWEEK.test(said)) a.period = 'last_3_months';
  }
  /* « mieux que l'autre dimanche ? » : un jour se compare à un jour. */
  if (k.name === 'sales' && ONEDAY.test(a.period || '') && a.compare && !ONEDAY.test(a.compare) && !/^(?:previous|last_year)$/.test(a.compare)) a.compare = 'previous';
  /* « pourquoi j'ai moins vendu de kefta ? » : la kefta, pas toute la journée. */
  if (k.name === 'why_changed' && S.item) { k.name = 'sales'; k.args = { item: S.item, period: a.period || P || 'this_month', compare: a.against || 'previous' }; plain('compare'); return V; }
  if (k.name === 'why_changed' && P && ONEDAY.test(P) && P !== 'today' && a.period !== P && a.against !== P) a.period = P;
  /* La période recopiée de la question d'avant, alors que la phrase en dit une autre. */
  const key = k.name === 'goal' ? 'month' : 'period', now = k.name === 'goal' ? month(P, today) : P;
  if (now && was && was.name === k.name && raw[key] != null && raw[key] === had[key] && a[key] !== now && a.compare == null && !Object.values(a).includes(P)) { a[key] = now; if (k.name === 'goal' && a.amount === had.amount) delete a.amount; }

  /* ── quelqu'un ── */
  const who = TEAM[k.name] && !(k.name === 'shop_info' && a.what !== 'on_shift') ? TEAM[k.name] : null, client = CLIENT[k.name] && !(k.name === 'message' && !/^(?:debt|client|win_back)$/.test(a.kind || '')) && !(k.name === 'customers' && RANKED.test(a.what || '')) ? CLIENT[k.name] : null;
  const heard = ((U.calls || [])[0] || {}).args || {}, mate = S.who || heard.person || heard.seller, cl = S.client || heard.name || heard.to;
  /* « et par rapport à Imane ? » : Imane, pas la personne recopiée de la question d'avant. */
  for (const [slot, name] of [[who, mate], [client, cl]]) if (slot && name && a[slot] && a[slot] !== name && !written(a[slot], said)) a[slot] = name;
  if (who && !a[who] && !a.net && !a.gross && mate) a[who] = mate;
  /* « et elle finit à quelle heure ? » : toujours la même personne. */
  else if (k.name === 'sales' && !a.seller && !a.item && held.who && held.as === 'team' && SHE.test(said)) { a.seller = held.who; delete a.by; delete a.order; delete a.limit; plain(V.focus === 'compare' ? null : V.focus); }
  else if (who && !a[who] && had.person && was.name === k.name && SHE.test(said)) a[who] = had.person;
  if (k.name === 'shop_info' && a.person) plain();
  /* Une seule personne : ses heures, pas « qui en a fait le plus ». */
  if (k.name === 'team' && a.person && V.focus === 'most_hours') plain();
  /* « Karim vient encore ? » : lui, pas le nombre d'habitués. */
  if (k.name === 'customers' && !a.name && cl && RANKED.test(a.what || '')) { a.name = cl; delete a.what; if (V.focus === 'loyal') plain('visit'); }
  if (client && !a[client]) { if (cl) a[client] = cl; else if (held.who && held.as === 'client' && (ALONE.test(a.what || '') || ALONE.test(V.focus || '') || (k.name === 'message' && HIM.test(said)))) a[client] = held.who; }
  /* « je l'augmente de 500 » : 500 de plus, pas un salaire de 500. */
  if (k.name === 'salary' && a.person && RAISE.test(said) && !a.raise) { const x = a.net || a.gross; if (x > 0 && x < 1500) { a.raise = x; delete a.net; delete a.gross; } }
  /* « depuis quand ? » après une ardoise : depuis quand il doit, pas quand il est venu. */
  if (k.name === 'customers' && was && was.name === 'customers' && had.what === 'debts' && SINCE.test(said)) { a.what = 'debts'; plain(); }
  if (k.name === 'salary' && was && was.name === 'salary' && had.hire && a.hire) { const n = howMany(said); if (n) a.people = n; }

  /* ── le bon geste ── */
  /* « et tu peux le mettre en promo ? », « +30 dh sur son prix » : celui que la réponse d'avant montrait, quand la phrase n'en nomme aucun. */
  if (k.name === 'change' && /^(?:price|promo|hide)$/.test(a.kind || '') && !a.category && !a.ingredient && !(a.items || []).length && !S.item && !tokens(said).some(goodsWord)) { const L = [...new Set(((prev && prev.calls) || []).flatMap((c) => [(c.args || {}).item, ...((c.args || {}).items || [])]).filter((x) => typeof x === 'string' && x !== 'all'))], it = L.length === 1 ? L[0] : L.length ? null : held.item; if (it) a.items = [it]; }
  if (k.name === 'message' && ACCOUNTANT.test(String(a.to || '').toLowerCase())) { k.name = 'file'; k.args = { kind: 'accountant', ...(P ? { period: P } : {}) }; plain(); return V; }
  if (k.name === 'stock' && a.item && had.item && was.name === 'stock' && ORDERIT.test(said)) { k.name = 'message'; k.args = { kind: 'supplier_order', items: [a.item] }; plain(); return V; }
  /* « est-ce que j'ai assez pour les salaires ? » : l'argent qui vient jusqu'à la fin du mois, oui ou non. Ni le bénéfice, ni la liste des factures. */
  if (ENOUGH.test(said) && DUES.test(said) && (k.name === 'cash_ahead' || (k.name === 'profit' && !a.cost))) { const until = a.until || (P && !/^last_|^yesterday$|^today$/.test(P) ? P : 'this_month'); k.name = 'cash_ahead'; k.args = { until }; plain(); return V; }
  /* « Soufiane me doit combien ? » : un client qui doit, pas un fournisseur à payer. */
  if ((k.name === 'owed' || (k.name === 'customers' && a.what !== 'debts')) && OWESME.test(said)) { k.name = 'customers'; k.args = { what: 'debts', ...(a.name || cl ? { name: a.name || cl } : {}) }; plain(); return V; }
  /* « une facture à payer dans 15 jours » : elle est due, pas payée. */
  if (k.name === 'change' && /^(?:expense|pay)$/.test(a.kind || '') && TOPAY.test(said) && a.method !== 'cheque') { a.kind = 'owe'; delete a.method; }
  /* « Houda, elle a payé ? » : ce qu'elle doit encore. */
  if (k.name === 'customers' && (a.name || cl) && PAIDUP.test(said) && !a.period) { k.args = { what: 'debts', name: a.name || cl }; plain(); return V; }

  /* ── un mot précis ── */
  if (k.name === 'taxes') {
    if (/^(?:auto_entrepreneur|dates|income|year)$/.test(a.what || '') && (CEILING.test(said) || CEILING.test(String(a.about || '').toLowerCase()))) { a.what = 'ceiling'; delete a.about; plain(); }
    else if (a.what === 'dates' && CNSS.test(said)) a.what = 'cnss';
  }
  /* « le poulet, il est à combien ? » : ce qu'on achète, quand aucun plat ne commence par ce mot. « le burger » reste un plat. */
  if (k.name === 'item' && V.focus === 'price' && a.item && !['price', 'percent', 'add', 'ingredient'].some((x) => a[x] != null)) { const t = norm(a.item).trim(), starts = (L) => (L || []).some((n) => norm(n).trim().split(' ')[0] === t); if (starts(W.ingredients) && !starts(W.items)) { k.name = 'supplier_prices'; k.args = { item: a.item }; plain('paid'); } }
  /* « à 15 dh, ça donne quoi ? » : la réponse est le nouveau prix, pas la marge d'aujourd'hui. */
  if (k.name === 'item' && (a.price != null || a.percent != null || a.add != null) && /^(?:price|margin|cost|how_many)$/.test(V.focus || '')) plain();
  if (k.name === 'profit' && V.focus === 'share' && !a.cost) { const c = costIn(said); if (c) a.cost = c; }
  if (k.name === 'shop_info') {
    if (!a.what && TABLES.test(said)) a.what = 'tables';
    /* « qui était là samedi » : le dernier ; « qui travaille samedi » : le prochain, aujourd'hui compris. */
    const d = String(a.day || '').toLowerCase(); if (a.what === 'on_shift' && WEEK.includes(d)) { if (P && weekday(P, today) === d && WAS.test(said)) a.day = P; else for (let n = 0; n < 7; n++) if (day(shift(today, n)) === d) a.day = shift(today, n); }
  }
  return V;
}
