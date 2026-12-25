/* Kiwi AI · les listes à emporter : ventes, dépenses, stock, clients. Dans la langue de l'écran (sheet.mjs).
 * La marge se compte sans la TVA, comme sur les fiches ; un coût inconnu reste vide, il ne vaut pas zéro. */
import { add, dayName } from './period.mjs';
import { mad, r1, roll, net, vatOf, Ask } from './sales.mjs';
import { goods, pantry } from './items.mjs';
import { refOf, whatOf, span } from './tax.mjs';
import { journal } from './journal.mjs';
import { nameOf } from './names.mjs';
import { everyone } from './crew.mjs';
import { col, table, words, clean, journalTable, costTable, slug, Up, wayTable } from './sheet.mjs';

const t = words({
  salesTitle: ['Ventes', 'Sales', 'المبيعات'], item: ['Article', 'Item', 'المنتج'], shelf: ['Rayon', 'Category', 'القسم'], qty: ['Quantité', 'Quantity', 'الكمية'], sold: ['Ventes', 'Sales', 'المبيعات'], cost: ['Coût', 'Cost', 'التكلفة'], margin: ['Marge', 'Margin', 'الهامش'], rate: ['Marge %', 'Margin %', 'نسبة الهامش'],
  items: ['Article par article', 'Item by item', 'منتجا بمنتج'], shelves: ['Rayon par rayon', 'Category by category', 'قسما بقسم'], amount: ['Montant', 'Amount', 'المبلغ'], who: ['Personne', 'Person', 'الشخص'], people: ['Par personne', 'By person', 'حسب الشخص'], tickets: ['Tickets', 'Receipts', 'التذاكر'],
  kept: ['Ventes, remboursements déduits', 'Sales, refunds taken off', 'المبيعات بعد خصم المبالغ المستردة'], backs: ['Remboursements', 'Refunds', 'المبالغ المستردة'], vatIn: ['TVA dans les ventes', 'VAT inside the sales', 'الضريبة داخل المبيعات'], each: ['Ticket moyen', 'Average receipt', 'متوسط التذكرة'], marginNote: ['La marge est comptée sans la TVA. Une case vide : le coût n’est pas connu.', 'The margin leaves VAT out. An empty cell: the cost is not known.', 'الهامش محسوب دون الضريبة. الخانة الفارغة: التكلفة غير معروفة.'], dayNote: ['Journées de caisse, de 5 h à 5 h.', 'Till days, from 5 am to 5 am.', 'يوم الصندوق من 5 صباحا إلى 5 صباحا.'],
  spentTitle: ['Dépenses', 'Expenses', 'المصاريف'], spent: ['Total dépensé', 'Total spent', 'مجموع المصاريف'], vatBills: ['TVA écrite sur les factures', 'VAT written on the bills', 'الضريبة المكتوبة على الفواتير'], byCat: ['Par catégorie', 'By category', 'حسب النوع'], cat: ['Catégorie', 'Category', 'النوع'], bySupplier: ['Par fournisseur', 'By supplier', 'حسب المورد'], supplier: ['Fournisseur', 'Supplier', 'المورد'], count: ['Nombre', 'Count', 'العدد'],
  stockTitle: ['Stock', 'Stock', 'المخزون'], onDay: ['Au {d}', 'On {d}', 'يوم {d}'], ing: ['Ingrédient', 'Ingredient', 'المادة'], have: ['En stock', 'In stock', 'في المخزون'], unit: ['Unité', 'Unit', 'الوحدة'], min: ['Minimum', 'Minimum', 'الحد الأدنى'], unitCost: ['Prix d’achat', 'Purchase price', 'ثمن الشراء'], worth: ['Valeur au prix d’achat', 'Value at purchase price', 'القيمة بثمن الشراء'], retail: ['Valeur au prix de vente', 'Value at selling price', 'القيمة بثمن البيع'], days: ['Jours restants', 'Days left', 'الأيام المتبقية'], price: ['Prix de vente', 'Selling price', 'ثمن البيع'], color: ['Couleur', 'Colour', 'اللون'], size: ['Taille', 'Size', 'المقاس'], pieces: ['Pièces', 'Pieces', 'القطع'], articles: ['Articles', 'Items', 'المنتجات'], minus: ['Un nombre négatif : il s’en est vendu plus qu’il n’en a été reçu. À recompter.', 'A negative number: more were sold than received. Count it again.', 'عدد سالب: بيع منه أكثر مما دخل. أعد الحساب.'],
  clientsTitle: ['Clients', 'Customers', 'الزبائن'], name: ['Nom', 'Name', 'الاسم'], phone: ['Téléphone', 'Phone', 'الهاتف'], visits: ['Visites', 'Visits', 'الزيارات'], spentBy: ['Total dépensé', 'Total spent', 'مجموع ما صرفه'], first: ['Première visite', 'First visit', 'أول زيارة'], last: ['Dernière visite', 'Last visit', 'آخر زيارة'], points: ['Points', 'Points', 'النقاط'], owes: ['Doit', 'Owes', 'عليه'], offers: ['Accepte les offres', 'Accepts offers', 'يقبل العروض'], yes: ['Oui', 'Yes', 'نعم'], no: ['Non', 'No', 'لا'], owing: ['Ce que les clients doivent', 'What customers owe', 'ما على الزبائن'], months3: ['Venus depuis trois mois', 'Came in the last three months', 'جاؤوا خلال ثلاثة أشهر'], privacy: ['Des noms et des téléphones : gardez ce fichier pour vous.', 'Names and phone numbers: keep this file to yourself.', 'أسماء وأرقام هواتف: احتفظ بهذا الملف لنفسك.'],
});
const none = () => new Ask('nothing-in-file'), last = (shop, p) => (p.to > shop.today ? shop.today : p.to);
const pct = (a, b) => (b > 0 ? Math.round(a / b * 1000) / 10 : null);

async function sales(shop, p, L) {
  const from = p.from, to = last(shop, p), D = await journal(shop, from, to); if (!D.length) throw none(); const V = await vatOf(shop), takes = !V.none && V.known, by = new Map();
  /* Mois par mois : un taux de TVA qui change en route suit ses propres ventes. */
  for (const l of await shop.lines({ from, to, time: true })) { const x = by.get(l.k) || { k: l.k, cat: '', q: 0, net: 0, ht: 0, cost: 0, costed: 0 }; x.cat = l.cat || x.cat; x.q += l.q; x.net += l.net; x.ht += V.ht(l.net, l.cat, l.day); x.cost += l.cost || 0; x.costed += V.ht(l.costed || 0, l.cat, l.day); by.set(l.k, x); }
  const rows = [...by.values()].sort((a, b) => b.net - a.net), shelf = new Map(); for (const r of rows) { const x = shelf.get(r.cat) || { k: r.cat, q: 0, net: 0, ht: 0, cost: 0, costed: 0 }; for (const k of ['q', 'net', 'ht', 'cost', 'costed']) x[k] += r[k]; shelf.set(r.cat, x); }
  /* Un coût connu pour une partie seulement des ventes ne donne pas la marge du tout. */
  const known = (x) => x.costed > 0 && Math.abs(x.costed - x.ht) < Math.max(1, Math.abs(x.ht) * 0.01), line = (x) => [r1(x.q), mad(x.net), known(x) ? mad(x.cost) : null, known(x) ? mad(x.ht - x.cost) : null, known(x) ? pct(x.ht - x.cost, x.ht) : null], end = [col.n(t('qty', L), true), col.m(t('sold', L)), col.m(t('cost', L)), col.m(t('margin', L)), col.p(t('rate', L))];
  const S = D.reduce((s, d) => ({ n: s.n + d.n, pos: s.pos + d.pos, neg: s.neg + d.neg }), { n: 0, pos: 0, neg: 0 }), total = S.pos - S.neg, vat = takes ? D.flatMap((d) => d.rates).reduce((s, [r, c]) => s + (c - Math.round(c * 10000 / (10000 + r))), 0) : 0;
  const T = await shop.team(), names = Object.fromEntries(everyone(T).map((m) => [m.id, m.name])), who = [...roll(await shop.tickets({ from, to, by: 'seller' }), (r) => names[r.k] || clean(r.nm, 60) || r.k || '')].filter(([k]) => k).sort((a, b) => net(b[1]) - net(a[1]));
  return {
    title: t('salesTitle', L), period: Up(span({ from, to: p.to }, shop, L)), file: 'Ventes-' + slug(from, p.to), hero: { label: t('kept', L), value: mad(total) }, figures: [[t('kept', L), mad(total), 'total'], [t('backs', L), mad(S.neg), 'base'], ...(takes ? [[t('vatIn', L), mad(vat), 'base']] : []), [t('tickets', L), S.n, 'count'], ...(S.n ? [[t('each', L), mad(total / S.n), 'base']] : [])],
    tables: [journalTable(D, L, { vat: takes }), ...(rows.length ? [table('items', t('items', L), [col.t(t('item', L), 32), col.t(t('shelf', L), 18), ...end], rows.map((x) => [x.k, x.cat || '', ...line(x)]))] : []), ...(shelf.size > 1 ? [table('shelves', t('shelves', L), [col.t(t('shelf', L), 28), ...end], [...shelf.values()].sort((a, b) => b.net - a.net).map((x) => [x.k || nameOf('cat', 'other', L), ...line(x)]))] : []),
      ...[wayTable(D, L)].filter(Boolean), ...(who.length > 1 ? [table('people', t('people', L), [col.t(t('who', L), 26), col.n(t('tickets', L), true), col.m(t('sold', L))], who.map(([k, x]) => [k, x.n, mad(net(x))]))] : [])],
    notes: [t('dayNote', L), t('marginNote', L)],
  };
}

async function expenses(shop, p, L) {
  const to = last(shop, p), rows = await shop.spent(p.from, to); if (!rows.length) throw none(); const ice = new Map((await shop.suppliers()).map((s) => [clean(s.name).toLowerCase(), s.ice || ''])), sum = (f) => { const m = new Map(); for (const e of rows) { const k = f(e); if (!k) continue; const x = m.get(k) || { n: 0, c: 0, v: 0 }; x.n++; x.c += e.amountCents; x.v += Number(e.vatCents) || 0; m.set(k, x); } return [...m].sort((a, b) => b[1].c - a[1].c); };
  const side = (id, title, label, L_) => table(id, title, [col.t(label, 26), col.n(t('count', L), true), col.m(t('vatBills', L)), col.m(t('amount', L))], L_.map(([k, x]) => [k, x.n, mad(x.v), mad(x.c)])), S = sum((e) => clean(e.supplier, 80)), total = rows.reduce((s, e) => s + e.amountCents, 0), vat = rows.reduce((s, e) => s + (Number(e.vatCents) || 0), 0);
  return { title: t('spentTitle', L), period: Up(span({ from: p.from, to: p.to }, shop, L)), file: 'Depenses-' + slug(p.from, p.to), hero: { label: t('spent', L), value: mad(total) }, figures: [[t('spent', L), mad(total), 'total'], [t('vatBills', L), mad(vat), 'base']], tables: [costTable(rows, L, { ice, refOf, whatOf }).table, side('cats', t('byCat', L), t('cat', L), sum((e) => nameOf('cat', e.category || 'other', L))), ...(S.length > 1 ? [side('suppliers', t('bySupplier', L), t('supplier', L), S)] : [])] };
}

/* Une cuisine compte ses ingrédients, une boutique ses tailles : la feuille suit ce que le commerce tient. */
async function stock(shop, p, L) {
  const kitchen = ((await shop.doc('stock')) || {}).items || [], tables = [], figures = [], notes = [], day = dayName(shop.today, L, { week: false, year: true });
  if (kitchen.length) {
    const rows = await pantry(shop, kitchen), worth = (x) => Math.max(0, x.have) * (x.unit_price || 0), total = rows.reduce((s, x) => s + worth(x), 0);
    figures.push([t('worth', L), Math.round(total * 100) / 100, 'total'], [t('articles', L), rows.length, 'count']);
    tables.push(table('stock', t('stockTitle', L), [col.t(t('ing', L), 28), col.n(t('have', L)), col.t(t('unit', L), 8), col.n(t('min', L)), col.n(t('days', L)), col.t(t('supplier', L), 22), col.m(t('unitCost', L), false), col.m(t('worth', L))], rows.map((x) => [x.name, x.have, x.unit || '', x.minimum || null, x.days_left ?? null, x.supplier || '', x.unit_price || null, Math.round(worth(x) * 100) / 100])));
  }
  const shelf = (await goods(shop)).filter((x) => x.sizes); if (shelf.length) {
    const rows = shelf.flatMap((x) => (x.sizes.length ? x.sizes : [{ size: '', color: '', stock: 0 }]).map((v) => ({ ...x, ...v, n: v.under || v.stock }))), total = (k) => rows.reduce((s, x) => s + Math.max(0, x.n) * (x[k] || 0), 0), coloured = rows.some((x) => x.color), sized = rows.some((x) => x.size);
    figures.push([t('worth', L), Math.round(total('cost') * 100) / 100, 'total'], [t('retail', L), Math.round(total('price') * 100) / 100, 'base'], [t('pieces', L), rows.reduce((s, x) => s + x.n, 0), 'count']); if (rows.some((x) => x.n < 0)) notes.push(t('minus', L));
    tables.push(table('shelf', t('stockTitle', L), [col.t(t('item', L), 30), col.t(t('shelf', L), 18), ...(coloured ? [col.t(t('color', L), 14)] : []), ...(sized ? [col.t(t('size', L), 10)] : []), col.n(t('have', L), true), col.m(t('price', L), false), col.m(t('unitCost', L), false), col.m(t('worth', L)), col.m(t('retail', L))], rows.map((x) => [x.name, x.cat, ...(coloured ? [x.color] : []), ...(sized ? [x.size] : []), x.n, x.price || null, x.cost ?? null, x.cost == null ? null : Math.round(Math.max(0, x.n) * x.cost * 100) / 100, Math.round(Math.max(0, x.n) * x.price * 100) / 100])));
  }
  if (!tables.length) throw new Ask('no-stock-yet'); return { title: t('stockTitle', L), period: t('onDay', L, { d: day }), file: 'Stock-' + shop.today, hero: { label: figures[0][0], value: figures[0][1] }, figures, tables, notes };
}

async function clients(shop, p, L) {
  const all = await shop.clients(); if (!all.length) throw new Ask('no-clients-yet'); const D = await shop.debtors(), owed = new Map(), alone = [], tel = (v) => String(v || '').replace(/\D/g, '').slice(-9), low = (v) => clean(v).toLowerCase();
  /* Une dette suit la fiche de la personne ; le carnet, lui, n'a qu'un nom et un téléphone : le même téléphone, sinon le même nom s'il est seul à le porter. Sans fiche, elle garde sa ligne. */
  for (const d of D) { const same = all.filter((c) => low(c.name) && low(c.name) === low(d.name)), who = d.source === 'client' ? all.find((c) => String(c.id) === d.key) : all.find((c) => tel(d.phone).length === 9 && tel(c.phone) === tel(d.phone)) || (same.length === 1 ? same[0] : null); if (who) owed.set(who.id, (owed.get(who.id) || 0) + d.owedCents); else alone.push(d); }
  const rows = [...all].sort((a, b) => b.cents - a.cents).map((c) => { const o = owed.get(c.id) || 0; return [clean(c.name, 80), clean(c.phone, 24), c.visits || 0, mad(c.cents || 0), c.first ? shop.businessDay(c.first) : '', c.last ? shop.businessDay(c.last) : '', c.points != null ? Number(c.points) : null, o ? mad(o) : null, t(c.consent !== 0 ? 'yes' : 'no', L)]; });
  for (const d of alone) rows.push([clean(d.name, 80), clean(d.phone, 24), null, null, '', '', null, mad(d.owedCents), '']);
  const since = add(shop.today, -90), total = D.reduce((s, d) => s + d.owedCents, 0);
  return { title: t('clientsTitle', L), period: t('onDay', L, { d: dayName(shop.today, L, { week: false, year: true }) }), file: 'Clients-' + shop.today, hero: { label: t('clientsTitle', L), value: all.length, kind: 'n' }, figures: [[t('clientsTitle', L), all.length, 'count'], [t('months3', L), all.filter((c) => c.last && shop.businessDay(c.last) >= since).length, 'count'], ...(total ? [[t('owing', L), mad(total), 'base']] : [])],
    tables: [table('clients', t('clientsTitle', L), [col.t(t('name', L), 28), col.c(t('phone', L), 16), col.n(t('visits', L), true), col.m(t('spentBy', L)), col.d(t('first', L)), col.d(t('last', L)), col.n(t('points', L)), col.m(t('owes', L)), col.t(t('offers', L), 12)], rows)], notes: [t('privacy', L)] };
}
export const LISTS = { sales, expenses, stock, clients };
