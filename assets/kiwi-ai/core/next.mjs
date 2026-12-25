/* Kiwi AI · la question d'après. Une réponse ouvre toujours sur deux ou trois suites utiles, déjà
 * réglées : un doigt suffit, et elles ne coûtent rien (la recherche part sans IA). */
import { side } from './names.mjs';

const T = (lang, ...v) => v[side(lang)];
export function follow(tool, r, lang = 'fr') {
  const a = r.args || {}, c = r.card || {}, f = r.facts || {}, out = [], P = a.period, add = (fr, en, ar, name, args) => out.push({ label: T(lang, fr, en, ar), name, args: args || {} });
  if (r.ask) return out;
  if (tool === 'sales') {
    if (c.change != null && Math.abs(c.change) >= 3 && !a.item && !a.category && !a.seller && !a.by) add('Pourquoi ?', 'Why?', 'لماذا؟', 'why_changed', { period: P || 'today' });
    if (a.by !== 'item') add('Quels articles ?', 'Which items?', 'أي المنتجات؟', 'sales', { period: P, by: 'item' });
    if (a.by !== 'seller') add('Par vendeur', 'By seller', 'حسب البائع', 'sales', { period: P, by: 'seller' });
    if (a.by !== 'method') add('Espèces ou carte ?', 'Cash or card?', 'نقدا أم بالبطاقة؟', 'sales', { period: P, by: 'method' });
    if (P && P !== 'today') add('Et l’an dernier ?', 'And last year?', 'والسنة الماضية؟', 'sales', { period: P, compare: 'last_year' });
  } else if (tool === 'why_changed') {
    const gone = (c.causes || []).find((x) => x.kind === 'item_ran_out'); if (gone) add('Que faut-il commander ?', 'What should I order?', 'ماذا أطلب؟', 'stock', { what: 'order' });
    add('Et demain ?', 'And tomorrow?', 'وغدا؟', 'forecast', { period: 'tomorrow' }); add('Les articles, un par un', 'Item by item', 'المنتجات واحدا واحدا', 'sales', { period: P, by: 'item' });
  } else if (tool === 'item') { add('Toute la carte', 'The whole menu', 'القائمة كلها', 'menu_review', {}); if (f.item) add('Ses ventes ce mois', 'Its sales this month', 'مبيعاته هذا الشهر', 'sales', { period: 'this_month', item: f.item }); if (f.main_ingredients) add('Quel fournisseur a augmenté ?', 'Which supplier went up?', 'أي مورد زاد؟', 'supplier_prices', {}); }
  else if (tool === 'menu_review') { const x = (c.reprice || [])[0]; if (x) add(`${x.name} : essayer un prix`, `${x.name}: try a price`, `${x.name}: جرّب ثمنا`, 'item', { item: x.name, price: x.price_idea }); add('Ma marge, mois par mois', 'My margin by month', 'هامشي شهرا بشهر', 'margin_trend', {}); }
  else if (tool === 'stock') { if (c.type === 'order') { add('Préparer les messages', 'Prepare the messages', 'حضّر الرسائل', 'message', { kind: 'supplier_order' }); add('Combien demain ?', 'How much tomorrow?', 'كم غدا؟', 'forecast', { period: 'tomorrow' }); } else { if (a.what !== 'dead') add('Qu’est-ce qui dort ?', 'What is not selling?', 'ما الذي لا يباع؟', 'stock', { what: 'dead' }); if (a.what !== 'value') add('Combien vaut mon stock ?', 'What is my stock worth?', 'كم قيمة مخزوني؟', 'stock', { what: 'value' }); } }
  else if (tool === 'profit') { add('Où part l’argent ?', 'Where does the money go?', 'أين يذهب المال؟', 'expenses', { period: P }); add('Puis-je embaucher à 4 000 net ?', 'Can I hire at 4,000 net?', 'هل يمكنني توظيف شخص بـ 4000 صافي؟', 'salary', { net: 4000, hire: true }); add('Aurai-je assez pour payer ?', 'Will I have enough to pay?', 'هل سيكفيني المال للأداء؟', 'cash_ahead', {}); }
  else if (tool === 'expenses' || tool === 'supplier_prices' || tool === 'margin_trend') { if (tool !== 'supplier_prices') add('Quel fournisseur a augmenté ?', 'Which supplier went up?', 'أي مورد زاد؟', 'supplier_prices', {}); if (tool !== 'margin_trend') add('Ma marge, mois par mois', 'My margin by month', 'هامشي شهرا بشهر', 'margin_trend', {}); add('Ce qu’il me reste', 'What I keep', 'ما يبقى لي', 'profit', { period: P || 'last_month' }); }
  else if (tool === 'cash_ahead') { add('Mes échéances', 'My deadlines', 'مواعيدي', 'taxes', { what: 'dates' }); add('Qui me doit de l’argent ?', 'Who owes me money?', 'من يدين لي؟', 'customers', { what: 'debts' }); }
  else if (tool === 'team') { add('La CNSS à payer', 'CNSS to pay', 'واجبات CNSS', 'taxes', { what: 'cnss' }); add('Des tickets annulés ?', 'Any cancelled tickets?', 'تذاكر ملغاة؟', 'cancellations', { period: P }); }
  else if (tool === 'cancellations') add('Les ventes par vendeur', 'Sales by seller', 'المبيعات حسب البائع', 'sales', { period: P, by: 'seller' });
  else if (tool === 'salary') { if (!a.hire) add('Puis-je me le permettre ?', 'Can I afford it?', 'هل يمكنني تحمله؟', 'salary', { ...a, hire: true }); add('Heures sup : quelle règle ?', 'Overtime: what rule?', 'الساعات الإضافية: ما القاعدة؟', 'tax_rule', { topics: ['overtime', 'minimum_wage'] }); add('Comment le déclarer ?', 'How do I declare them?', 'كيف أصرح به؟', 'tax_rule', { topics: ['declare_staff'] }); }
  else if (tool === 'customers') { if (c.kind !== 'lost') add('Qui ne vient plus ?', 'Who stopped coming?', 'من لم يعد يأتي؟', 'customers', { what: 'lost' }); if (c.kind !== 'best') add('Mes meilleurs clients', 'My best customers', 'أفضل زبائني', 'customers', { what: 'best' }); if (c.type !== 'debts') add('Qui me doit de l’argent ?', 'Who owes me money?', 'من يدين لي؟', 'customers', { what: 'debts' }); }
  else if (tool === 'forecast') { add('Que faut-il commander ?', 'What should I order?', 'ماذا أطلب؟', 'stock', { what: 'order' }); add('Un objectif pour le mois', 'A goal for the month', 'هدف لهذا الشهر', 'goal', {}); }
  else if (tool === 'goal') { add('Comment y arriver ?', 'How do I get there?', 'كيف أصل إليه؟', 'menu_review', {}); add('La semaine prochaine', 'Next week', 'الأسبوع القادم', 'forecast', { period: 'next_week' }); }
  else if (tool === 'taxes') { if (a.what === 'minimum' || a.what === 'dates' && ['rns', 'rnr', 'is'].includes(c.regime)) add('Mon impôt de l’année', 'My tax for the year', 'ضريبتي عن السنة', 'taxes', { what: 'income' }); if (a.what !== 'dates') add('Toutes mes échéances', 'All my deadlines', 'كل مواعيدي', 'taxes', { what: 'dates' }); if (a.what === 'vat') add('Et si je paie en retard ?', 'What if I pay late?', 'وإن تأخرت في الأداء؟', 'tax_rule', { topics: ['late'] }); if (a.what !== 'year') add('Quel statut me coûte le moins ?', 'Which status costs me least?', 'أي نظام يكلفني أقل؟', 'taxes', { what: 'year' }); if (a.what !== 'law_2027') add('Ce qui change en 2027', 'What changes in 2027', 'ما الذي يتغير في 2027', 'taxes', { what: 'law_2027' }); }
  else if (tool === 'tax_rule') { add('Mes échéances', 'My deadlines', 'مواعيدي', 'taxes', { what: 'dates' }); }
  else if (tool === 'today_list') { add('Pourquoi hier ?', 'Why yesterday?', 'لماذا أمس؟', 'why_changed', { period: 'yesterday' }); add('Et demain ?', 'And tomorrow?', 'وغدا؟', 'forecast', { period: 'tomorrow' }); }
  return out.slice(0, 3);
}
/* Les premières questions, selon le commerce. */
export function starters(c, lang = 'fr') {
  const out = [], add = (icon, fr, en, ar, name, args) => out.push({ icon, label: T(lang, fr, en, ar), name, args });
  add('trending_up', 'Comment s’est passé hier ?', 'How did yesterday go?', 'كيف كان يوم أمس؟', 'why_changed', { period: 'yesterday' });
  if (c.kitchen) add('restaurant', 'Quel plat retirer de la carte ?', 'Which dish should I remove?', 'أي طبق أحذفه من القائمة؟', 'menu_review', { what: 'remove' });
  if (c.shelves) add('checkroom', 'Quelles tailles manquent ?', 'Which sizes are missing?', 'أي مقاسات ناقصة؟', 'stock', {});
  add('payments', 'Combien il me reste vraiment ?', 'How much do I really keep?', 'كم يبقى لي فعلا؟', 'profit', { period: 'last_month' });
  add('person_add', 'Puis-je embaucher à 4 000 net ?', 'Can I hire at 4,000 net?', 'هل يمكنني توظيف شخص بـ 4000 صافي؟', 'salary', { net: 4000, hire: true });
  add('gavel', 'Quel statut me coûte le moins ?', 'Which status costs me least?', 'أي نظام يكلفني أقل؟', 'taxes', { what: 'year' });
  if (!c.shelves || c.kitchen) add('local_shipping', 'Quel fournisseur a augmenté ?', 'Which supplier went up?', 'أي مورد زاد أثمنته؟', 'supplier_prices', {});
  return out.slice(0, 6);
}
