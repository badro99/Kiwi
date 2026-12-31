/* Kiwi AI · la question d'après. Une réponse ouvre toujours sur deux ou trois suites utiles, déjà
 * réglées : un doigt suffit, et elles ne coûtent rien (la recherche part sans IA).
 *
 * Une seule table pour le bouton et pour le clavier : la phrase d'un bouton, tapée ou dite plus tard, fait la même recherche
 * (asked, lue en premier par intent.mjs). Avant, 72 de ces 168 phrases étaient mal comprises une fois tapées. */
import { side } from './names.mjs';
import { norm } from './read/norm.mjs';

/* [fr, en, ar, recherche, réglages(k), après] ; k : { P: la période d'avant, a: les réglages d'avant }.
 * après : la phrase seule ne veut rien dire sans cette réponse-là ; '' : les suites de intent.mjs s'en chargent (« et demain ? »). */
const Q = {
  why: ['Pourquoi ?', 'Why?', 'لماذا؟', 'why_changed', (k) => ({ period: k.P || 'today' }), ''],
  why_yesterday: ['Pourquoi hier ?', 'Why yesterday?', 'لماذا أمس؟', 'why_changed', () => ({ period: 'yesterday' }), ''],
  which: ['Quels articles ?', 'Which items?', 'أي المنتجات؟', 'sales', (k) => ({ period: k.P, by: 'item' })],
  one_by_one: ['Les articles, un par un', 'Item by item', 'المنتجات واحدا واحدا', 'sales', (k) => ({ period: k.P, by: 'item' })],
  by_seller: ['Par vendeur', 'By seller', 'حسب البائع', 'sales', (k) => ({ period: k.P, by: 'seller' })],
  sales_by_seller: ['Les ventes par vendeur', 'Sales by seller', 'المبيعات حسب البائع', 'sales', (k) => ({ period: k.P, by: 'seller' })],
  method: ['Espèces ou carte ?', 'Cash or card?', 'نقدا أم بالبطاقة؟', 'sales', (k) => ({ period: k.P, by: 'method' })],
  last_year: ['Et l’an dernier ?', 'And last year?', 'والسنة الماضية؟', 'sales', (k) => ({ period: k.P, compare: 'last_year' }), ''],
  order: ['Que faut-il commander ?', 'What should I order?', 'ماذا أطلب؟', 'stock', () => ({ what: 'order' })],
  tomorrow: ['Et demain ?', 'And tomorrow?', 'وغدا؟', 'forecast', () => ({ period: 'tomorrow' }), ''],
  how_much_tomorrow: ['Combien demain ?', 'How much tomorrow?', 'كم غدا؟', 'forecast', () => ({ period: 'tomorrow' })],
  menu: ['Toute la carte', 'The whole menu', 'القائمة كلها', 'menu_review', () => ({})],
  supplier: ['Quel fournisseur a augmenté ?', 'Which supplier went up?', 'أي مورد زاد أثمنته؟', 'supplier_prices', () => ({})],
  margin: ['Ma marge, mois par mois', 'My margin by month', 'هامشي شهرا بشهر', 'margin_trend', () => ({})],
  messages: ['Préparer les messages', 'Prepare the messages', 'حضّر الرسائل', 'message', () => ({ kind: 'supplier_order' })],
  asleep: ['Qu’est-ce qui dort en stock ?', 'What is sleeping in my stock?', 'ما الراكد في مخزوني؟', 'stock', () => ({ what: 'dead' })],
  worth: ['Combien vaut mon stock ?', 'What is my stock worth?', 'كم قيمة مخزوني؟', 'stock', () => ({ what: 'value' })],
  money: ['Où part l’argent ?', 'Where does the money go?', 'أين يذهب المال؟', 'expenses', (k) => ({ period: k.P })],
  hire: ['Puis-je embaucher à 4 000 net ?', 'Can I hire at 4,000 net?', 'هل يمكنني توظيف شخص بـ 4000 صافي؟', 'salary', () => ({ net: 4000, hire: true })],
  cost: ['Un employé à 4 000 net, ça coûte combien ?', 'What does a 4,000 net employee cost?', 'كم يكلفني موظف بـ 4000 صافي؟', 'salary', () => ({ net: 4000 })],
  afford: ['Puis-je me le permettre ?', 'Can I afford it?', 'هل يمكنني تحمله؟', 'salary', (k) => ({ ...k.a, hire: true }), 'salary'],
  overtime: ['Heures sup : quelle règle ?', 'Overtime: what rule?', 'الساعات الإضافية: ما القاعدة؟', 'tax_rule', () => ({ topics: ['overtime', 'minimum_wage'] })],
  declare: ['Comment le déclarer ?', 'How do I declare them?', 'كيف أصرح به؟', 'tax_rule', () => ({ topics: ['declare_staff'] }), 'salary'],
  enough: ['Aurai-je assez pour payer ?', 'Will I have enough to pay?', 'هل سيكفيني المال للأداء؟', 'cash_ahead', () => ({})],
  keep: ['Ce qu’il me reste', 'What I keep', 'ما يبقى لي', 'profit', (k) => ({ period: k.P || 'last_month' })],
  really: ['Combien il me reste vraiment ?', 'How much do I really keep?', 'كم يبقى لي فعلا؟', 'profit', () => ({ period: 'last_month' })],
  my_memory: ['Tout ce que tu retiens', 'Everything you remember', 'كل ما تتذكره', 'memory', () => ({})],
  dates: ['Mes échéances', 'My deadlines', 'مواعيدي', 'taxes', () => ({ what: 'dates' })],
  all_dates: ['Toutes mes échéances', 'All my deadlines', 'كل مواعيدي', 'taxes', () => ({ what: 'dates' })],
  owed: ['À qui je dois de l’argent ?', 'Who do I owe money to?', 'لمن علي ديون؟', 'owed', () => ({})],
  cheques: ['Mes chèques en cours', 'My cheques on their way', 'شيكاتي الجارية', 'cheques', () => ({})],
  next_month_too: ['Assez pour tout payer le mois prochain ?', 'Enough to pay everything next month?', 'هل يكفي لأداء كل شيء الشهر القادم؟', 'cash_ahead', (k) => ({ until: 'next_month', cash_now: k.a.cash_now }), 'cash_ahead'],
  debts: ['Qui me doit de l’argent ?', 'Who owes me money?', 'من يدين لي؟', 'customers', () => ({ what: 'debts' })],
  lost: ['Qui ne vient plus ?', 'Who stopped coming?', 'من لم يعد يأتي؟', 'customers', () => ({ what: 'lost' })],
  best: ['Mes meilleurs clients', 'My best customers', 'أفضل زبائني', 'customers', () => ({ what: 'best' })],
  cnss: ['La CNSS à payer', 'CNSS to pay', 'واجبات CNSS', 'taxes', () => ({ what: 'cnss' })],
  voids: ['Des tickets annulés ?', 'Any cancelled tickets?', 'تذاكر ملغاة؟', 'cancellations', (k) => ({ period: k.P })],
  goal: ['Un objectif pour le mois', 'A goal for the month', 'هدف لهذا الشهر', 'goal', () => ({})],
  get_there: ['Comment y arriver ?', 'How do I get there?', 'كيف أصل إليه؟', 'menu_review', () => ({}), 'goal'],
  next_week: ['La semaine prochaine', 'Next week', 'الأسبوع القادم', 'forecast', () => ({ period: 'next_week' })],
  my_vat: ['Ma TVA', 'My VAT', 'ضريبتي على القيمة المضافة', 'taxes', () => ({ what: 'vat' })],
  year_tax: ['Mon impôt de l’année', 'My tax for the year', 'ضريبتي عن السنة', 'taxes', () => ({ what: 'income' })],
  late: ['Et si je paie en retard ?', 'What if I pay late?', 'وإن تأخرت في الأداء؟', 'taxes', ({ a }) => ({ what: a.what || 'vat', period: a.period, paid_on: 'today' }), 'taxes'],
  late_now: ['Que coûte ce retard ?', 'What does this delay cost?', 'كم يكلف هذا التأخير؟', 'taxes', ({ a }) => ({ what: a.what || 'vat', period: a.period, paid_on: 'today' }), 'taxes'],
  cheapest: ['Quel statut me coûte le moins ?', 'Which status costs me least?', 'أي نظام يكلفني أقل؟', 'taxes', () => ({ what: 'year' })],
  law: ['Ce qui change en 2027', 'What changes in 2027', 'ما الذي يتغير في 2027', 'taxes', () => ({ what: 'law_2027' })],
  ae: ['Auto-entrepreneur : quelles règles ?', 'Auto-entrepreneur: what are the rules?', 'المقاول الذاتي: ما هي القواعد؟', 'tax_rule', () => ({ topics: ['ae_rules'] })],
  import: ['Comment ajouter tous mes articles d’un coup ?', 'How do I add all my items at once?', 'كيف أضيف كل منتجاتي دفعة واحدة؟', 'how_to', () => ({ topic: 'import' })],
  offline: ['Et si internet coupe ?', 'What if the internet goes down?', 'وإذا انقطع الإنترنت؟', 'how_to', () => ({ topic: 'offline' })],
  yesterday: ['Comment s’est passé hier ?', 'How did yesterday go?', 'كيف كان يوم أمس؟', 'why_changed', () => ({ period: 'yesterday' })],
  remove: ['Quel plat retirer de la carte ?', 'Which dish should I remove?', 'أي طبق أحذفه من القائمة؟', 'menu_review', () => ({ what: 'remove' })],
  my_month: ['Mes ventes du mois', 'My sales this month', 'مبيعاتي هذا الشهر', 'sales', () => ({ period: 'this_month' })],
  my_team: ['Les heures de mon équipe', 'My team’s hours', 'ساعات عمل فريقي', 'team', () => ({})],
  my_day: ['Que faire aujourd’hui ?', 'What should I do today?', 'ماذا أفعل اليوم؟', 'today_list', () => ({})],
  sizes: ['Quelles tailles manquent ?', 'Which sizes are missing?', 'أي مقاسات ناقصة؟', 'stock', () => ({})],
};
const clean = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v != null));
const make = (id, lang, k = {}) => { const q = Q[id]; return { label: q[side(lang)], name: q[3], args: clean(q[4]({ a: {}, ...k })) }; };
/* « 4 000 », « 4,000 », « ٤٠٠٠ » : la même phrase. */
const plain = (s) => norm(s).replace(/(\d)[ ,.](?=\d{3}\b)/g, '$1').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
let heard = null;
/* La phrase d'un bouton, tapée ou dite : la même recherche, ou null. */
export function asked(text, prev) {
  if (!heard) { heard = new Map(); for (const [id, q] of Object.entries(Q)) if (q[5] !== '') for (const t of q.slice(0, 3)) heard.set(plain(t), id); }
  const q = Q[heard.get(plain(text))]; if (!q) return null; const L = (prev && prev.calls) || [], last = L[L.length - 1] || {}; if (q[5] && last.name !== q[5]) return null;
  return { name: q[3], args: clean(q[4]({ P: (last.args || {}).period, a: last.args || {} })) };
}

/* Pas une question : l'appareil photo s'ouvre. */
const snap = (lang) => ({ label: ['Photographier la facture', 'Photograph the bill', 'صوّر الفاتورة'][side(lang)], pick: true });
const SPENDING = new Set(['expenses', 'supplier_prices', 'margin_trend']);
export function follow(tool, r, lang = 'fr') {
  const a = r.args || {}, c = r.card || {}, f = r.facts || {}, P = a.period, out = [], add = (...ids) => { for (const id of ids) if (id) out.push(typeof id === 'string' ? make(id, lang, { P, a }) : id); };
  if (r.ask) return out;
  if (tool === 'sales') add(c.change != null && Math.abs(c.change) >= 3 && !a.item && !a.category && !a.seller && !a.by && 'why', a.by !== 'item' && 'which', a.by !== 'seller' && 'by_seller', a.by !== 'method' && 'method', P && P !== 'today' && 'last_year');
  else if (tool === 'why_changed') add((c.causes || []).some((x) => x.kind === 'item_ran_out') && 'order', 'tomorrow', 'one_by_one');
  else if (tool === 'item') add('menu', f.item && { label: ['Ses ventes ce mois', 'Its sales this month', 'مبيعاته هذا الشهر'][side(lang)], name: 'sales', args: { period: 'this_month', item: f.item } }, f.main_ingredients && 'supplier');
  else if (tool === 'menu_review') { const x = (c.reprice || [])[0]; add(x && { label: [`${x.name} : essayer un prix`, `${x.name}: try a price`, `${x.name}: جرّب ثمنا`][side(lang)], name: 'item', args: { item: x.name, price: x.price_idea } }, 'margin'); }
  else if (tool === 'stock') add(...(c.type === 'order' ? ['messages', 'how_much_tomorrow'] : [a.what !== 'dead' && (!(c.type === 'stock' || c.type === 'value' && c.retail == null) || c.used || (c.rows || []).some((x) => x.days_left != null)) && 'asleep', a.what !== 'value' && 'worth']));
  else if (tool === 'profit') add('money', f.result_before_income_tax < 0 ? 'supplier' : 'hire', 'enough');
  else if (SPENDING.has(tool)) add(tool !== 'supplier_prices' && 'supplier', tool !== 'margin_trend' && 'margin', 'keep');
  else if (tool === 'cash_ahead') add((c.rows || []).some((x) => x.who === 'supplier') && 'owed', a.until !== 'next_month' && 'next_month_too', 'dates', 'debts');
  else if (tool === 'owed') add('enough', 'cheques', 'debts');
  else if (tool === 'cheques') add('enough', 'owed');
  else if (tool === 'team') add(a.what === 'overtime' && 'overtime', 'cnss', 'voids');
  else if (tool === 'cancellations') add('sales_by_seller');
  else if (tool === 'salary') add(!a.hire && 'afford', 'overtime', 'declare');
  else if (tool === 'customers') add(c.kind !== 'lost' && 'lost', c.kind !== 'best' && 'best', c.type !== 'debts' && 'debts');
  else if (tool === 'forecast') add('order', 'goal');
  else if (tool === 'goal') add('get_there', 'next_week');
  else if (tool === 'taxes' && r.focus === 'late_bill') add(snap(lang), 'dates');
  else if (tool === 'taxes') add((a.what === 'minimum' || (a.what === 'dates' && ['rns', 'rnr', 'is'].includes(c.regime))) && 'year_tax', a.what !== 'dates' && 'all_dates', /^(?:vat|cnss|auto_entrepreneur)$/.test(a.what || '') && !a.paid_on && !f.already_filed && (f.deadline_passed ? 'late_now' : a.what === 'vat' && 'late'), a.what !== 'year' && 'cheapest', a.what !== 'law_2027' && 'law');
  else if (tool === 'tax_rule') add(...((a.topics || []).includes('late_bill') ? [snap(lang), 'my_vat'] : []), 'dates');
  else if (tool === 'change' && f.asked_for_day) add({ label: ['Me le rappeler ce jour-là', 'Remind me that day', 'ذكّرني في ذلك اليوم'][side(lang)], name: 'change', args: { kind: 'reminder', date: f.asked_for_day, text: (f.proposal || []).slice(0, 4).map((x) => (x.new_price != null ? `${x.item} : ${x.new_price}` : x.item)).join(', ') } });
  else if (tool === 'change' && c.kind === 'note') add('my_memory');
  else if (tool === 'change' && c.kind === 'reminder') add('my_memory', 'tomorrow');
  else if (tool === 'today_list') add('why_yesterday', 'tomorrow');
  return out.slice(0, 3);
}
/* Les premières questions, selon le commerce. Avant la première vente : celles qui ont déjà une réponse. */
export function starters(c, lang = 'fr') {
  const L = c.empty ? [['gavel', 'ae'], ['person_add', 'cost'], ['checklist', 'import'], ['cloud_off', 'offline']]
    : [['trending_up', 'yesterday'], c.kitchen && ['restaurant', 'remove'], c.shelves && ['checkroom', 'sizes'], ['payments', 'really'], ['person_add', 'hire'], ['gavel', 'cheapest'], (!c.shelves || c.kitchen) && ['local_shipping', 'supplier']];
  return L.filter(Boolean).slice(0, 6).map(([ic, id]) => ({ icon: ic, ...make(id, lang) }));
}
/* Sans IA, une phrase mal comprise : un bouton pour chacune des choses qu'elle pouvait vouloir dire (read/second.mjs). */
const OFFER = { sales: 'my_month', stock: 'order', expenses: 'money', profit: 'really', customers: 'best', taxes: 'all_dates', team: 'my_team', shop_info: 'my_team', owed: 'owed', cheques: 'cheques', cash_ahead: 'enough', forecast: 'how_much_tomorrow', goal: 'goal', menu_review: 'menu', supplier_prices: 'supplier', margin_trend: 'margin', cancellations: 'voids', salary: 'cost', why_changed: 'yesterday', today_list: 'my_day', message: 'messages', item: 'menu' };
export const offers = (kinds, lang = 'fr') => [...new Set((kinds || []).map((k) => OFFER[k]).filter(Boolean))].map((id) => make(id, lang));
/* Pour les essais : chaque phrase, ce qu'elle demande, et la réponse qu'il lui faut avant. */
export const PHRASES = Object.entries(Q).map((/** @type {any} */ [id, q]) => ({ id, texts: q.slice(0, 3), name: q[3], args: (k) => clean(q[4]({ a: {}, ...k })), after: q[5] }));
