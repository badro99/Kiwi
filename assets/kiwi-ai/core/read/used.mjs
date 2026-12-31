/* Kiwi AI · tout ce que la phrase a dit doit servir.
 *
 * « Combien de tajines Salma a vendus hier soir ? » nomme un plat, une personne, un jour et une heure. Une recherche qui n'en
 * utilise que trois répond à une autre question, avec assurance : c'est la pire des erreurs. Deux gestes ici, dans l'ordre :
 *   arrange(best, c)  complète la recherche avec ce qui a été dit et qu'elle sait compter ;
 *   unheard(best, c)  rend ce qui reste sans emploi. La confiance baisse, et la question part à l'IA. */
import { goodsWord, tokens } from './names.mjs';
import { motif as M, norm } from './norm.mjs';
import { FILLER, PLACE, WORDS } from './words.mjs';
import { channelsOf } from '../channel.mjs';

/* « qui vend le plus de desserts ? » : par personne, sans dire « par ». */
const WHO = M('qui|who|chkoun|chkon|quels? (?:serveurs?|vendeurs?|employes?)|quelle (?:serveuse|vendeuse|employee)|which (?:waiter|server|seller|employee|cashier)', 'شكون|من(?= (?:الذي |اللي )?(?:باع|يبيع|كيبيع|كتبيع|خدم))|اي (?:نادل|بايع|موظف)');
/* « à quelle heure », « quel jour » : la journée ou la semaine à découper. */
export const HOURQ = M('(?:a |vers )?(?:quelle|quelles) heures?|what time|which hours?|(?:f |m3a )?(?:ach|chmen|achmen|ina|ama) (?:sa3a|we9t|wa9t)|fo?u9ach', '(?:في |ف |مع )?(?:اي|اشمن|شمن|اينا) (?:ساعه|وقت)|فوقاش');
export const DAYQ = M('(?:quels?|which|what) (?:jours?|days?)(?: de la semaine| of the week)?|(?:ach|chmen|achmen|ina|ama) (?:nhar|youm)', '(?:اي|اشمن|شمن|اينا) (?:يوم|نهار|ايام)');
const one = (x) => (x && x.names.length > 1 && !x.full ? x.said.join(' ') : x && x.names[0]);

const CANPAY = M('(?:je|on) (?:peux|peut|pourrais|pourrait|pourrai)|puis je|peut on|can (?:i|we)|could (?:i|we)|(?:wach )?(?:n9der|ne9der|n9edro|nqder|kan9der)\\w*|assez|enough|de quoi|kafi\\w*|yekfi\\w*', '(?:واش )?(?:نقدر|كنقدر|نقدرو)\\S*|هل (?:يمكنني|استطيع|يمكننا)|كافي\\S*|يكفي\\S*');
export function arrange(best, c) {
  if (!best || best.reply || !best.calls || best.calls.length !== 1) return best;
  const k = best.calls[0], a = { ...k.args }, { has, say } = c, who = c.person(), it = c.item(), cat = c.cat(); let changed = false; const set = (x, v) => { if (v != null && a[x] !== v) { a[x] = v; changed = true; } };
  if (k.name === 'cancellations' && c.hours && !a.hours) set('hours', c.hours);
  if (k.name === 'customers' && c.P && !a.period && (!a.what || ['best', 'count'].includes(a.what)) && c.P !== 'all' && !(a.name && !has('sale', 'did', 'howmuch', 'expense', 'visit'))) set('period', c.P);
  if (k.name === 'sales') {
    const people = who ? who.names.length : 0, ask = has('sale', 'did', 'best', 'worst', 'ticket', 'units', 'howmuch');
    if (c.hours && !a.hours && best.focus !== 'day_parts') set('hours', c.hours);
    if (c.size && !a.size && a.by !== 'size' && !c.more.length) set('size', c.size);
    if (people > 1 && who.said.length > 1 && !a.by) { set('by', 'seller'); if (a.seller) { delete a.seller; if (!c.P) a.period = 'this_month'; } } else if (people === 1 && !a.seller && a.by !== 'seller' && !who.other) set('seller', who.names[0]);
    const thing = it && !(cat && cat.score > it.score) ? it : null, cover = (x) => x && x.said.some((w) => tokens(String(a.item || '') + ' ' + String(a.category || '')).includes(w));
    if (!a.item && !a.category && !['item', 'category', 'ticket', 'method'].includes(a.by) && !best.focus) { if (thing && thing.full) set('item', one(thing)); else if (cat && cat.full && !cover(cat) && !has('category')) set('category', cat.names[0]); }
    /* « top 3 hijabs » : plusieurs articles portent ce mot, le classement se fait entre eux. */
    if (a.by === 'item' && !a.item && !a.category && it && !it.full && it.said.some((w) => goodsWord(w) || !c.known(w)) && !(cat && cat.full)) set('item', it.said.join(' '));
    const ch = channelsOf(c); if (ch.length === 1 && !a.channel && a.by !== 'channel') set('channel', ch[0]);
    const g = c.group || (ask && !who && say(WHO) && !has('client') ? 'seller' : say(HOURQ) ? 'hour' : say(DAYQ) ? 'weekday' : null);
    if (g && !a.per && g !== a.by && !(g === 'weekday' && a.by === 'day' && /^(?:best|worst)$/.test(best.focus || '')) && (!a.by || a.by === 'day' && !c.group) && a.order == null) {
      set('by', g); if (!c.P) { const d = { hour: 'last_30_days', weekday: 'last_3_months', month: 'last_12_months', week: 'last_8_weeks' }[g] || (/^(?:item|category|seller|channel|method|size)$/.test(g) && (a.period || 'today') === 'today' ? 'this_month' : null) || (g === 'day' && /^(?:today|yesterday)$/.test(a.period || '') ? 'this_month' : null); if (d) set('period', d); }
    }
  }
  /* « je peux payer Volailles Chaouia demain ? » : ce qu'on lui doit, et ce qu'il y a dans la caisse. */
  if (k.name === 'owed' && a.supplier && say(CANPAY)) set('can_pay', true);
  /* « on va manquer de quoi demain ? » : tenir jusque-là. */
  if (k.name === 'stock' && !a.until && c.P && /^(?:tomorrow|next_|rest_of_|this_weekend)|^\d{4}-/.test(c.P) && ['low', 'order', undefined].includes(a.what)) { set('until', c.P); if (a.what === 'low') a.what = 'order'; }
  return changed ? { ...best, calls: [{ name: k.name, args: a }] } : best;
}

/* Un mot qui a du sens, et les recherches qui savent quoi en faire. Compté sur les phrases d'entraînement bien lues, puis
 * corrigé à la main : « fournisseur » dans une question lue comme une vente, c'est qu'on a répondu à côté. */
const HOME = {
  theft: 'cancellations', cancel: 'cancellations how_to change', vat: 'taxes tax_rule change calc file expenses profit item', tax: 'taxes tax_rule profit file salary expenses', declare: 'taxes tax_rule file how_to salary sales::refunds',
  cnss: 'taxes tax_rule salary cash_ahead change profit team how_to file', ae: 'taxes tax_rule', cap: 'taxes tax_rule', flat: 'taxes tax_rule', minimum: 'taxes tax_rule salary', law27: 'taxes tax_rule', deduct: 'taxes tax_rule expenses change', company: 'taxes tax_rule',
  late: 'tax_rule taxes owed cheques cash_ahead customers message change team memory', hire: 'salary how_to team tax_rule', fire: 'team salary', payslip: 'file how_to salary tax_rule',
  salary: 'salary team profit expenses cash_ahead tax_rule taxes change file owed how_to', debt: 'customers owed cheques message change cash_ahead profit memory', points: 'customers how_to profit change message', lost: 'customers stock message team::absent',
  stock: 'stock how_to item file menu_review message change', supplier: 'supplier_prices expenses owed cheques message stock change cash_ahead how_to file tax_rule taxes memory', margin: 'profit item margin_trend menu_review change',
  profit: 'profit item margin_trend forecast menu_review salary goal file taxes team', cost: 'item profit expenses salary supplier_prices change stock taxes team tax_rule', price: 'item change how_to supplier_prices menu_review shop_info profit message',
  breakeven: 'profit expenses cash_ahead goal', enough: 'cash_ahead profit stock', runway: 'cash_ahead profit stock', loan: 'profit tax_rule cash_ahead', expand: 'profit customers', worthshop: 'profit stock item',
  discount: 'how_to change message', tip: 'sales::tips how_to', future: 'forecast profit goal cash_ahead stock shop_info taxes owed cheques item memory today_list change message team salary how_to', goal: 'goal profit change how_to memory today_list forecast',
  remind: 'memory change message', remember: 'memory change sales', write: 'message customers change file taxes how_to memory', accountant: 'file how_to shop_info taxes tax_rule profit', remove: 'how_to change menu_review cancellations memory::forget', restore: 'change how_to',
  add: 'how_to change customers team item salary shop_info profit memory owed', delivery: 'sales how_to shop_info', takeaway: 'sales how_to', dinein: 'sales how_to shop_info', online: 'sales how_to', others: 'tax_rule profit::expand', weather: '', fuel: 'taxes tax_rule expenses change',
  /* `outil:coupe` et `outil::loupe` : « payé » a sa place dans les ventes par moyen de paiement, pas dans le total du jour. */
  left: 'stock shop_info profit customers cash_ahead goal sales:method sales:item sales::cash cancellations team taxes owed cheques today_list item file tax_rule message', paid: 'taxes customers file cash_ahead salary expenses tax_rule team sales:method sales::cash sales::tickets owed cheques profit how_to change memory message supplier_prices',
  bill: 'owed change tax_rule taxes expenses cheques file how_to supplier_prices sales memory cash_ahead message today_list', charge: 'expenses how_to change profit taxes tax_rule salary cash_ahead memory file owed', expense: 'salary customers expenses profit sales::average change owed tax_rule team taxes file cash_ahead supplier_prices how_to calc memory today_list',
  buy: 'profit customers sales::average sales:item salary stock team change supplier_prices expenses cash_ahead owed message taxes tax_rule item how_to', dead: 'sales:item customers stock item menu_review message change today_list sales:size sales:color', opening: 'shop_info how_to profit sales::open_day sales::best change forecast team file memory today_list tax_rule',
  refund: 'how_to customers sales::exchanges sales::refunds cancellations message change today_list file', why: 'why_changed profit taxes tax_rule item how_to cancellations stock customers supplier_prices expenses today_list margin_trend team owed cheques cash_ahead',
};
const FITS = Object.entries(HOME).map(([k, v]) => [k, v.split(' ').filter(Boolean).map((x) => x.split(':'))]);
const fits = (L, calls, focus, eyes = []) => calls.some((k, i) => L.some(([n, by, eye]) => n === k.name && (!by || by === (k.args || {}).by) && (!eye || eye === (eyes[i] || focus))));
/* Les heures n'ont pas de prise sur ces recherches-là. */
const ANYHOUR = new Set(['shop_info', 'change', 'message', 'how_to', 'tax_rule', 'memory', 'file', 'today_list']), DATES = ['period', 'month', 'months', 'until', 'compare', 'against', 'date', 'due', 'day', 'paid_on', 'per', 'by'], PRICED = new Set(['sales', 'stock', 'expenses', 'team', 'customers', 'forecast', 'why_changed', 'cancellations', 'shop_info']);
/* « cb » veut aussi dire « combien », et « ma carte » le menu : il faut dire « par carte » pour parler de paiement. */
const PAYWAY = M('(?:par|en|by|b|f|avec|with|via) (?:l |la |les |una )?(?:cartes?|cards?|carta|cb|tpe)|cartes? bancaires?|especes?|cash|liquide|cheques?|virements?|tpe|naqd\\w*|kach', 'كاش|الكاش|نقدا|النقد|(?:ب|بال|بال ?)?(?:كارط|كارت|بطاقه)|بالكارط|بالكارت|بالبطاقه|الشيك\\S*'), KEPT = M('record\\w*|enregistr\\w*', 'سجل\\S*|مسجل\\S*'), GOTO = M('^ ?(?:va|vas|aller|allez|go|open|ouvre) (?:aux?|a la|a l|sur|to|dans)', '(?!)');

/* Une loupe qui répond déjà au mot : « combien de remises » ouvre les ventes sur les remises. */
const LENS = { late: /^(?:late|forgot)$/, points: /^summary$/, add: /^bills$/, others: /^more$/, worthshop: /^more$/, discount: /^(?:clearance|discounts)$/, lost: /^(?:discounts|losing)$/, enough: /^advice$/, cost: /^ramadan$/, profit: /^(?:advice|margin)$/, salary: /^margin$/, future: /^(?:open_day|gain|loss)$/ }, PAST = M('ai|avons|paye|payes|deja|paid|did|already|khellest|khellesna', 'خلصت|خلصنا|دفعت|دفعنا|اديت');
/* « ceux qu'on ne voit plus ces derniers temps » : la date fait partie de la question. */
const LATELY = M('lately|recently|dernierement|recemment|ces derniers temps|ces temps ci|these days|any ?more|had (?:l )?(?:lyamat|liyamat|yamat|we9t|wa9t)', 'موخرا|(?:هاد|هذه|في) (?:ال)?(?:ايام|ليام|فتره|مده)\\S*(?: الاخيره)?|اخيرا');
/* « شحال خسرت ف الإصلاحات » : perdre de l'argent dans une chose, c'est l'avoir dépensé. */
const LOSTON = M('khse?r[tn]\\w*|perdus?', 'خسرت|خسرنا|كنخسر\\S*');
const EVERYDAY = /^(?:marche|services?|prints?|printer|equipe?ments?|express|plus|gros|cuisine|pro|connect)$/;

/* « marche », « service », « équipement » : un mot de tous les jours qui se trouve aussi dans le nom d'un fournisseur. */
export const truly = (c, x) => x && (x.full || x.said.length > 1 || x.said.some((w) => !c.known(w) && !EVERYDAY.test(w)));

/* Toutes les valeurs d'une recherche, celles des listes comprises : « le café à 14 et le thé à 12 ». */
const deep = (v) => (v && typeof v === 'object' ? Object.values(v).flatMap(deep) : [v]);
/* Ce que la phrase a dit et que la recherche n'emploie pas : [] quand tout a servi. */
export function unheard(best, c) {
  if (!best || best.reply || best.compose || !(best.calls || []).length) return [];
  const calls = best.calls, A = calls.map((k) => k.args || {}), out = [], names = new Set(calls.map((k) => k.name)), only = (S1) => [...names].every((n) => S1.has(n));
  const said = new Set(tokens(norm(A.flatMap(deep).concat(best.focus || '', best.focuses || [], best.about ?? '').join(' ')))), used = (x) => x.names.some((n) => tokens(norm(n)).some((w) => said.has(w))) || x.said.some((w) => said.has(w)), arg = (...ks) => A.some((a) => ks.some((k) => a[k] != null)), is = (k, ...v) => A.some((a) => v.includes(a[k]));
  /* « retiens que je ferme le vendredi » : la note garde la phrase entière, rien ne s'y perd. */
  if (names.has('change') && is('kind', 'note')) return out;
  const it = c.item(), cat = c.cat(), who = c.person(), cl = c.client(), sup = c.supplier(), ing = c.ingredient(), part = (x, y) => x && y && x.said.every((w) => y.said.includes(w));
  const real = (x) => truly(c, x), house = (x) => x && x.said.length === 1 && c.say(PLACE), guide = only(ANYHOUR) && !names.has('change') && !names.has('message') && !names.has('file');
  if (it && it.full && !guide && !used(it) && !part(it, cat) && !part(it, ing) && !part(it, sup)) out.push('item');
  if (cat && cat.full && !used(cat) && !house(cat) && !part(cat, it) && !is('by', 'category') && best.focus !== 'expand') out.push('category');
  if (who && !guide && !used(who) && !is('by', 'seller') && !part(who, cl) && !part(who, sup)) out.push('person');
  if (cl && !guide && real(cl) && !used(cl) && !part(cl, who) && !part(cl, sup) && !part(cl, it)) out.push('client');
  if (sup && !guide && real(sup) && !used(sup) && !part(sup, it) && !part(sup, ing)) out.push('supplier');
  if (ing && ing.full && !guide && !names.has('profit') && !names.has('taxes') && !house(ing) && !used(ing) && !part(ing, it) && !part(ing, cat)) out.push('ingredient');
  if ((c.size || c.more.length) && !guide && !arg('size') && !is('by', 'size')) out.push('size');
  if (c.hours && !arg('hours') && best.focus !== 'day_parts' && !is('by', 'hour') && !only(ANYHOUR) && !is('what', 'today')) out.push('hours');
  if (c.group && names.has('sales') && !is('by', c.group) && !is('per', c.group) && best.focus !== 'open_day') out.push('group:' + c.group);
  const days = c.ps.filter((k) => !['all', 'now', 'today', 'this_month'].includes(k)); if (days.length && !(names.has('menu_review') && days.every((d) => /^(?:this_week|this_weekend|rest_of_month|next_week)$/.test(d))) && !arg(...DATES) && !guide && !(is('what', 'lost') && LATELY.test(c.s0)) && !((is('what', 'law_2027') || best.focus === 'next_year') && days.every((d) => d === '2027')) && !(is('what', 'ceiling', 'minimum', 'flat', 'dates', 'income', 'company') && days.every((d) => /^(?:this_year|rest_of_month)$/.test(d)) && !c.say(PAST))) out.push('period');
  if (c.ps.length > 1 && calls.length < 2 && !is('day', 'week') && A.reduce((n, a) => n + DATES.filter((k) => a[k] != null).length, 0) < 2 && !/\.\./.test(JSON.stringify(A))) out.push('two periods');
  const lostOn = arg('about') && names.has('expenses') && c.say(LOSTON);
  const nums = new Set([...A.flatMap(deep).filter((v) => typeof v === 'number' || /\d/.test(String(v))).flatMap((v) => String(v).match(/\d+(?:\.\d+)?/g) || []), String(best.about ?? '')].map(Number)); if ([...names].some((n) => PRICED.has(n))) { if (c.dh.some((v) => !nums.has(v))) out.push('amount'); if (c.pc.some((v) => !nums.has(v.v))) out.push('percent'); }
  /* « quelle boisson… » dans une boutique qui n'en a pas : un nom de marchandise resté sans emploi, et la réponse parlerait de tout. */
  if (names.has('sales') && is('by', 'item') && !arg('item', 'category') && !it && !cat && !ing && !sup && tokens(c.rest).some((w) => goodsWord(w) && !FILLER.has(w))) out.push('goods');
  if (names.has('sales')) {
    if (c.has('compare') && !arg('compare') && !arg('by') && c.ps.length < 2) out.push('compare');
    const ch = channelsOf(c); if (ch.length && !arg('channel') && !is('by', 'channel')) out.push('channel');
    if (c.has('worst') && !c.has('best') && best.focus !== 'last_seller' && best.about !== 'worst' && !is('order', 'worst', 'low_margin', 'none') && !is('by', 'hour', 'weekday', 'day', 'month', 'week')) out.push('worst');
    if (c.say(PAYWAY) && !is('by', 'method') && !best.focus) out.push('method');
  }
  /* « combien m'a coûté le comptable ? », « l'internet » : le mot est la chose payée, il a servi. */
  const what = ` ${norm(A.flatMap((x) => x.about || []).join(' '))} `, spent = (f) => what.length > 2 && WORDS[f].test(what);
  for (const [f, L] of FITS) if (c.has(f) && !spent(f) && !fits(L, calls, best.focus, best.focuses) && !(names.has('sales') && (f === 'price' || f === 'salary' && is('by', 'seller') || f === 'add' && c.say(KEPT) || (f === 'margin' || f === 'profit') && is('order', 'margin', 'low_margin') || f === 'future' && GOTO.test(c.s0))) && !(f === 'supplier' && !real(sup) && !c.has('supplier')) && !(f === 'salary' && c.has('paid') && (names.has('customers') || names.has('owed') || names.has('supplier_prices'))) && !(f === 'profit' && lostOn) && !(names.has('change') && is('kind', 'reminder', 'note')) && !(LENS[f] && LENS[f].test(best.focus || '')) && !(f === 'vat' && names.has('cash_ahead') && c.has('enough', 'runway')) && !(f === 'delivery' && is('kind', 'supplier_order'))) out.push('mot:' + f);
  return out;
}
