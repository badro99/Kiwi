// L'export CSV des rapports. Les mêmes règles que le dossier du mois
// (assets/month-report.js › csv) : un BOM UTF-8 en tête pour qu'Excel lise
// l'arabe et les accents, le point-virgule (Excel en français), CRLF, chaque
// cellule entre guillemets, un guillemet doublé, et un texte qui commence par
// = + - @ précédé d'une apostrophe pour qu'aucune cellule ne devienne une
// formule. Les montants sont en MAD avec la virgule décimale, sans séparateur
// de milliers : un tableur les lit comme des nombres.

export const BOM = '﻿';

export function cell(v) {
  if (v == null) return '""';
  if (typeof v === 'object' && v.n != null) return '"' + v.n + '"';
  let s = String(v);
  if (/^[\s]*[=+\-@\t\r]/.test(s)) s = "'" + s;
  return '"' + s.replace(/"/g, '""') + '"';
}
/* Un montant en centimes → « 1234,50 » (marqué nombre : pas d'apostrophe sur
   un montant négatif). */
export const mad = (cents) => (cents == null ? null : { n: (Math.round(Number(cents) || 0) / 100).toFixed(2).replace('.', ',') });
export const qty = (q) => (q == null ? null : { n: String(Math.round((Number(q) || 0) * 1000) / 1000).replace('.', ',') });
export const pc = (p) => (p == null || !Number.isFinite(p) ? null : { n: (Math.round(p * 10) / 10).toFixed(1).replace('.', ',') });

export function toCsv(header, rows) {
  return BOM + [header].concat(rows).map((r) => r.map(cell).join(';')).join('\r\n') + '\r\n';
}

const H = {
  fr: { day: 'Journée', net: 'Ventes nettes (MAD)', prevDay: 'Journée comparée', prevNet: 'Ventes nettes comparées (MAD)',
    name: 'Nom', category: 'Catégorie', qty: 'Quantité', prevQty: 'Quantité comparée', gross: 'Brut des lignes (MAD)', share: 'Part (%)', change: 'Évolution (%)',
    tickets: 'Tickets', cost: 'Coût (MAD)', margin: 'Marge (MAD)', marginPct: 'Marge (%)', sales: 'Ventes (MAD)', prevSales: 'Ventes comparées (MAD)', basket: 'Panier moyen (MAD)',
    discounts: 'Remises (MAD)', refunds: 'Remboursements (MAD)', refundCount: 'Nombre de remboursements', tips: 'Pourboires (MAD)',
    method: 'Moyen de paiement', amount: 'Encaissé (MAD)', count: 'Nombre', prevAmount: 'Encaissé comparé (MAD)', channel: 'Canal',
    rate: 'Taux TVA (%)', ht: 'HT (MAD)', vat: 'TVA (MAD)', ttc: 'TTC (MAD)', unknownRate: 'Taux inconnu',
    customer: 'Client', spend: 'Dépense (MAD)', last: 'Dernière visite', prevSpend: 'Dépense comparée (MAD)', site: 'Établissement',
    weekday: 'Jour', hour: 'Heure', metric: 'Indicateur', value: 'Valeur', prevValue: 'Valeur comparée',
    unassigned: 'Sans vendeur', none: 'Sans catégorie', total: 'Total',
    zNet: 'Rapport journalier (Z) et accueil (MAD)', creditRefunds: 'Retours rendus en avoir (MAD)', reportNet: 'Ventes nettes du rapport (MAD)',
    sold: 'Vendu avant retours (MAD)', refunded: 'Retours (MAD)', unattributed: 'Ventes sans détail d’article et retours non rattachés', vsAvg: 'Écart à la moyenne du groupe (%)' },
  en: { day: 'Business day', net: 'Net sales (MAD)', prevDay: 'Compared day', prevNet: 'Compared net sales (MAD)',
    name: 'Name', category: 'Category', qty: 'Quantity', prevQty: 'Compared quantity', gross: 'Line gross (MAD)', share: 'Share (%)', change: 'Change (%)',
    tickets: 'Tickets', cost: 'Cost (MAD)', margin: 'Margin (MAD)', marginPct: 'Margin (%)', sales: 'Sales (MAD)', prevSales: 'Compared sales (MAD)', basket: 'Average basket (MAD)',
    discounts: 'Discounts (MAD)', refunds: 'Refunds (MAD)', refundCount: 'Refund count', tips: 'Tips (MAD)',
    method: 'Payment method', amount: 'Collected (MAD)', count: 'Count', prevAmount: 'Compared collected (MAD)', channel: 'Channel',
    rate: 'VAT rate (%)', ht: 'Excl. VAT (MAD)', vat: 'VAT (MAD)', ttc: 'Incl. VAT (MAD)', unknownRate: 'Unknown rate',
    customer: 'Customer', spend: 'Spend (MAD)', last: 'Last visit', prevSpend: 'Compared spend (MAD)', site: 'Location',
    weekday: 'Day', hour: 'Hour', metric: 'Metric', value: 'Value', prevValue: 'Compared value',
    unassigned: 'No seller', none: 'No category', total: 'Total',
    zNet: 'Daily report (Z) and home (MAD)', creditRefunds: 'Returns given as store credit (MAD)', reportNet: 'Report net sales (MAD)',
    sold: 'Sold before returns (MAD)', refunded: 'Returns (MAD)', unattributed: 'Sales without item detail and unlinked refunds', vsAvg: 'vs group average (%)' },
  ar: { day: 'اليوم التجاري', net: 'المبيعات الصافية (درهم)', prevDay: 'يوم المقارنة', prevNet: 'المبيعات الصافية للمقارنة (درهم)',
    name: 'الاسم', category: 'القسم', qty: 'الكمية', prevQty: 'الكمية للمقارنة', gross: 'إجمالي السطور (درهم)', share: 'الحصة (%)', change: 'التطور (%)',
    tickets: 'التذاكر', cost: 'التكلفة (درهم)', margin: 'الهامش (درهم)', marginPct: 'الهامش (%)', sales: 'المبيعات (درهم)', prevSales: 'المبيعات للمقارنة (درهم)', basket: 'متوسط السلة (درهم)',
    discounts: 'التخفيضات (درهم)', refunds: 'المرجوعات (درهم)', refundCount: 'عدد المرجوعات', tips: 'البقشيش (درهم)',
    method: 'وسيلة الأداء', amount: 'المحصّل (درهم)', count: 'العدد', prevAmount: 'المحصّل للمقارنة (درهم)', channel: 'القناة',
    rate: 'نسبة الضريبة (%)', ht: 'دون ضريبة (درهم)', vat: 'الضريبة (درهم)', ttc: 'بالضريبة (درهم)', unknownRate: 'نسبة غير معروفة',
    customer: 'الزبون', spend: 'الإنفاق (درهم)', last: 'آخر زيارة', prevSpend: 'الإنفاق للمقارنة (درهم)', site: 'المؤسسة',
    weekday: 'اليوم', hour: 'الساعة', metric: 'المؤشر', value: 'القيمة', prevValue: 'القيمة للمقارنة',
    unassigned: 'بدون بائع', none: 'بدون قسم', total: 'المجموع',
    zNet: 'التقرير اليومي (Z) والصفحة الرئيسية (درهم)', creditRefunds: 'مرجوعات رُدّت رصيدا للزبون (درهم)', reportNet: 'المبيعات الصافية في هذا التقرير (درهم)',
    sold: 'المبيعات قبل المرجوعات (درهم)', refunded: 'المرجوعات (درهم)', unattributed: 'مبيعات بدون تفاصيل المنتجات ومرجوعات غير مرتبطة بتذكرتها', vsAvg: 'الفرق مع متوسط المجموعة (%)' },
};
const METRICS = {
  fr: { gross: 'Ventes brutes (MAD)', discounts: 'Remises (MAD)', refunds: 'Remboursements (MAD)', net: 'Ventes nettes (MAD)', vat: 'TVA collectée (MAD)',
    cogs: 'Coût des ventes (MAD)', margin: 'Marge brute (MAD)', marginPct: 'Marge brute (%)', costCoverage: 'Ventes au coût connu (%)', tickets: 'Tickets',
    basket: 'Panier moyen (MAD)', itemsPerTicket: 'Articles par ticket', tips: 'Pourboires (MAD)', refundCount: 'Remboursements' },
  en: { gross: 'Gross sales (MAD)', discounts: 'Discounts (MAD)', refunds: 'Refunds (MAD)', net: 'Net sales (MAD)', vat: 'VAT collected (MAD)',
    cogs: 'Cost of goods (MAD)', margin: 'Gross margin (MAD)', marginPct: 'Gross margin (%)', costCoverage: 'Sales with known cost (%)', tickets: 'Tickets',
    basket: 'Average basket (MAD)', itemsPerTicket: 'Items per ticket', tips: 'Tips (MAD)', refundCount: 'Refunds' },
  ar: { gross: 'المبيعات الإجمالية (درهم)', discounts: 'التخفيضات (درهم)', refunds: 'المرجوعات (درهم)', net: 'المبيعات الصافية (درهم)', vat: 'الضريبة المحصّلة (درهم)',
    cogs: 'تكلفة المبيعات (درهم)', margin: 'الهامش الإجمالي (درهم)', marginPct: 'الهامش الإجمالي (%)', costCoverage: 'مبيعات بتكلفة معروفة (%)', tickets: 'التذاكر',
    basket: 'متوسط السلة (درهم)', itemsPerTicket: 'منتجات في كل تذكرة', tips: 'البقشيش (درهم)', refundCount: 'المرجوعات' },
};
const MONEY = new Set(['gross', 'discounts', 'refunds', 'net', 'vat', 'cogs', 'margin', 'basket', 'tips']);

function metricRows(cur, prev, lang) {
  const M = METRICS[lang] || METRICS.fr;
  return Object.keys(M).map((k) => {
    const fmt = (K) => {
      const v = k === 'vat' ? (K.vat && !(K.vat.unknown > 0 && !K.vat.ht) ? K.vat.vat : null) : K[k];
      return MONEY.has(k) ? mad(v) : k === 'tickets' || k === 'refundCount' ? (v == null ? null : { n: String(v) }) : pc(v);
    };
    return [M[k], fmt(cur), fmt(prev), pc(k === 'net' ? deltaOf(cur.net, prev.net) : null)];
  });
}
const deltaOf = (a, b) => (b > 0 ? ((a - b) / b) * 100 : null);

/* Le CSV d'un rapport déjà construit. `labels` donne les noms lisibles des
   moyens de paiement et des canaux. */
export function reportCsv(name, data, lang, labels) {
  const h = H[lang] || H.fr;
  if (name === 'promotions') {
    const w = { fr: ['Promotion', 'Tickets', 'Unités', 'Offert (MAD)', 'Ventes des lignes', 'Ventes des tickets', 'Tickets période précédente', 'Offert période précédente'],
      en: ['Promotion', 'Tickets', 'Units', 'Given away (MAD)', 'Line sales', 'Ticket sales', 'Previous tickets', 'Previously given away'],
      ar: ['العرض', 'التذاكر', 'الوحدات', 'المقدَّم مجانا (درهم)', 'مبيعات الأسطر', 'مبيعات التذاكر', 'تذاكر الفترة السابقة', 'المقدَّم في الفترة السابقة'] }[lang] || [];
    return toCsv(w, data.rows.map((r) => [r.name, { n: String(r.uses) }, qty(r.units), mad(r.given), mad(r.lineSales), mad(r.ticketSales), { n: String(r.prevUses) }, mad(r.prevGiven)]));
  }
  if (name === 'formulas') {
    const w = { fr: ['Formule', 'Étape', 'Choix', 'Quantité', 'Part des formules (%)', 'Quantité comparée', 'Suppléments (MAD)', 'Ventes de la formule (MAD)'],
      en: ['Set menu', 'Step', 'Choice', 'Quantity', 'Share of set menus (%)', 'Compared quantity', 'Extras (MAD)', 'Set menu sales (MAD)'],
      ar: ['الفورمولة', 'المرحلة', 'الاختيار', 'الكمية', 'الحصة من الفورمولات (%)', 'الكمية للمقارنة', 'الإضافات (درهم)', 'مبيعات الفورمولة (درهم)'] }[lang] || [];
    const other = { fr: 'Autres choix', en: 'Other choices', ar: 'اختيارات أخرى' }[lang] || 'Autres choix';
    const skip = { fr: 'Sans', en: 'Without', ar: 'بدون' }[lang] || 'Sans';
    const out = [];
    for (const f of data.rows) {
      out.push([f.site ? f.name + ' · ' + f.site : f.name, '', '', qty(f.units), null, qty(f.prevUnits), mad(f.extras), mad(f.sales)]);
      for (const s of f.slots) {
        for (const c of s.choices) out.push(['', s.label, c.name, qty(c.units), pc(c.share), qty(c.prevUnits), mad(c.extras), null]);
        if (s.skipped) out.push(['', s.label, skip + ' · ' + s.label, qty(s.skipped), pc(s.skippedShare), null, null, null]);
      }
      for (const c of f.other) out.push(['', other, c.name, qty(c.units), pc(c.share), qty(c.prevUnits), mad(c.extras), null]);
    }
    return toCsv(w, out);
  }
  if (name === 'margin') return marginCsv(data, lang, labels);
  if (name === 'summary') {
    const head = [h.metric, h.value, h.prevValue, h.change];
    const series = data.series.map((s) => [s.day, mad(s.net), s.prevDay, mad(s.prevNet), pc(deltaOf(s.net, s.prevNet))]);
    /* Le raccord avec le Z, sous les indicateurs, quand la période a des retours rendus en avoir. */
    const rc = data.reconcile;
    const pickL = (t) => (t ? t[lang] || t.fr : '');
    const rec = rc ? [[], [h.zNet, mad(rc.z)], [h.creditRefunds, mad(-rc.credit), pickL(rc.ticketsNote)], [h.reportNet, mad(rc.net)], [pickL(rc.note)]] : [];
    if (data.hourly) {
      const hours = data.hourly.map((x) => [String(x.hour).padStart(2, '0') + ':00', mad(x.net), { n: String(x.tickets) }, mad(x.prevNet), pc(deltaOf(x.net, x.prevNet))]);
      return toCsv(head, metricRows(data.totals.cur, data.totals.prev, lang).concat(rec, [[]], [[h.hour, h.net, h.tickets, h.prevNet, h.change]], hours));
    }
    return toCsv(head, metricRows(data.totals.cur, data.totals.prev, lang).concat(rec, [[]], [[h.day, h.net, h.prevDay, h.prevNet, h.change]], series));
  }
  if (name === 'products' || name === 'categories') {
    const head = [h.name, h.category, h.qty, h.sold, h.refunded, h.net, h.share, h.prevQty, h.prevNet, h.change, h.tickets, h.cost, h.margin, h.marginPct];
    const rows = data.rows.map((r) => [name === 'categories' && !r.name ? h.none : r.name, r.category, qty(r.qty), mad(r.sold), mad(r.refunded), mad(r.net), pc(r.share),
      qty(r.prevQty), mad(r.prevNet), pc(r.change), { n: String(r.tickets) }, mad(r.cost), mad(r.margin), pc(r.marginPct)]);
    /* La ligne qui raccorde le classement au résumé, puis le total : la
       colonne des ventes nettes s'additionne jusqu'aux ventes nettes du
       résumé. */
    const t = data.totals || {};
    if (t.unattributed) rows.push([h.unattributed, '', null, null, null, mad(t.unattributed), null, null, mad(t.prevUnattributed), null, null, null, null, null]);
    rows.push([h.total, '', null, null, mad(t.refunded), mad(t.net), pc(100), null, mad(t.prevNet), pc(deltaOf(t.net, t.prevNet)), null, null, null, null]);
    return toCsv(head, rows);
  }
  if (name === 'staff') {
    const head = [h.name, h.tickets, h.sales, h.share, h.basket, h.discounts, h.refunds, h.refundCount, h.tips, h.prevSales, h.change];
    return toCsv(head, data.rows.map((r) => [r.unassigned ? h.unassigned : (r.name || r.id), { n: String(r.tickets) }, mad(r.sales), pc(r.share), mad(r.basket),
      mad(r.discounts), mad(r.refunds), { n: String(r.refundCount) }, mad(r.tips), mad(r.prevSales), pc(r.change)]));
  }
  if (name === 'payments') {
    const head = [h.method, h.amount, h.count, h.share, h.refunds, h.prevAmount, h.change];
    return toCsv(head, data.rows.map((r) => [labels.method(r.method), mad(r.cents), { n: String(r.count) }, pc(r.share), mad(r.refunds), mad(r.prevCents), pc(r.change)]));
  }
  if (name === 'channels') {
    const head = [h.channel, h.sales, h.count, h.share, h.prevSales, h.change];
    return toCsv(head, data.rows.map((r) => [labels.channel(r.channel), mad(r.cents), { n: String(r.count) }, pc(r.share), mad(r.prevCents), pc(r.change)]));
  }
  if (name === 'heatmap') {
    const head = [h.weekday].concat(Array.from({ length: 24 }, (_, i) => String(i).padStart(2, '0') + ':00'));
    return toCsv(head, data.grid.map((row, wd) => [labels.weekday(wd)].concat(row.map(mad))));
  }
  if (name === 'vat') {
    const head = [h.rate, h.ht, h.vat, h.ttc];
    const rows = data.rows.map((r) => [r.rate == null ? h.unknownRate : pc(r.rate), mad(r.ht), mad(r.vat), mad(r.ttc)]);
    /* aucun taux connu : le total hors taxe n'est pas zéro, il est inconnu, comme ses lignes */
    const blind = data.rows.length > 0 && data.rows.every((r) => r.rate == null);
    rows.push([h.total, mad(blind ? null : data.totals.ht), mad(blind ? null : data.totals.vat), mad(data.totals.ttc)]);
    return toCsv(head, rows);
  }
  if (name === 'customers') {
    const head = [h.customer, h.tickets, h.spend, h.basket, h.last, h.prevSpend, h.change];
    return toCsv(head, data.rows.map((r) => [r.name || r.id, { n: String(r.tickets) }, mad(r.spend), mad(r.basket),
      r.last ? new Date(r.last).toISOString().slice(0, 10) : '', mad(r.prevSpend), pc(r.change)]));
  }
  if (name === 'sites') {
    const M = METRICS[lang] || METRICS.fr;
    const head = [h.site, M.net, h.share, h.vsAvg, M.tickets, M.basket, M.discounts, M.refunds, h.prevNet, h.change];
    const rows = data.rows.map((r) => [r.name || r.merchant, mad(r.cur.net), pc(r.share), pc(r.vsAverage && r.vsAverage.net), { n: String(r.cur.tickets) }, mad(r.cur.basket),
      mad(r.cur.discounts), mad(r.cur.refunds), mad(r.prev.net), pc(r.change)]);
    const t = data.totals;
    rows.push([h.total, mad(t.cur.net), pc(100), null, { n: String(t.cur.tickets) }, mad(t.cur.basket), mad(t.cur.discounts), mad(t.cur.refunds), mad(t.prev.net), pc(t.change)]);
    return toCsv(head, rows);
  }
  return toCsv([h.name], []);
}

/* L'export CSV du rapport Marge : chaque étape, puis par canal et par produit. */
const CSV_WORDS = {
  fr: { step: 'Étape', amount: 'Montant (MAD)', share: '% des ventes HT', ttc: 'Ventes TTC', vat: '− TVA', ht: '= Ventes HT', measured: '− Marchandises mesurées',
    estimated: '− Marchandises estimées', returned: '+ Marchandises revenues (retours)', packOrder: '− Emballages par commande', packItems: '− Emballages par article',
    comMethods: '− Commissions de paiement', comChannels: '− Commissions des plateformes', margin: '= Marge réelle', costed: 'Ventes au coût connu (%)',
    channel: 'Canal', sales: 'Ventes HT (MAD)', goods: 'Marchandises (MAD)', packaging: 'Emballages (MAD)', commissions: 'Commissions (MAD)', count: 'Ventes',
    product: 'Produit', qty: 'Quantité', unknown: 'coût inconnu' },
  en: { step: 'Step', amount: 'Amount (MAD)', share: '% of sales excl. VAT', ttc: 'Sales incl. VAT', vat: '− VAT', ht: '= Sales excl. VAT', measured: '− Goods measured',
    estimated: '− Goods estimated', returned: '+ Goods back (refunds)', packOrder: '− Packaging per order', packItems: '− Packaging per item',
    comMethods: '− Payment commissions', comChannels: '− Platform commissions', margin: '= Real margin', costed: 'Sales with known cost (%)',
    channel: 'Channel', sales: 'Sales excl. VAT (MAD)', goods: 'Goods (MAD)', packaging: 'Packaging (MAD)', commissions: 'Commissions (MAD)', count: 'Sales',
    product: 'Product', qty: 'Quantity', unknown: 'cost unknown' },
  ar: { step: 'المرحلة', amount: 'المبلغ (درهم)', share: '% من المبيعات دون ضريبة', ttc: 'المبيعات مع الضريبة', vat: '− الضريبة', ht: '= المبيعات دون ضريبة', measured: '− البضائع المقيسة',
    estimated: '− البضائع المقدّرة', returned: '+ البضائع المرجعة', packOrder: '− التغليف لكل طلب', packItems: '− التغليف لكل منتج',
    comMethods: '− عمولات الأداء', comChannels: '− عمولات المنصات', margin: '= الهامش الحقيقي', costed: 'مبيعات بتكلفة معروفة (%)',
    channel: 'القناة', sales: 'المبيعات دون ضريبة (درهم)', goods: 'البضائع (درهم)', packaging: 'التغليف (درهم)', commissions: 'العمولات (درهم)', count: 'المبيعات',
    product: 'المنتج', qty: 'الكمية', unknown: 'تكلفة غير معروفة' },
};
function marginCsv(data, lang, labels) {
  const w = CSV_WORDS[lang] || CSV_WORDS.fr, s = data.steps;
  if (!s) return toCsv([w.step, w.amount], []);
  const c = (mad0) => mad(mad0 == null ? null : mad0 * 100);
  const share = (v) => pc(v == null || !(s.salesHT > 0) ? null : (v / s.salesHT) * 100);
  const rows = [[w.ttc, c(s.salesTTC)], [w.vat, c(-(s.salesTTC - s.salesHT))], [w.ht, c(s.salesHT), pc(100)],
    [w.measured, c(-s.goods.measured), share(s.goods.measured)], [w.estimated, c(-s.goods.estimated), share(s.goods.estimated)],
    [w.returned, c(s.goods.returned), share(s.goods.returned)], [w.packOrder, c(-s.packaging.order), share(s.packaging.order)],
    [w.packItems, c(-s.packaging.items), share(s.packaging.items)], [w.comMethods, c(-s.commissions.methods), share(s.commissions.methods)],
    [w.comChannels, c(-s.commissions.channels), share(s.commissions.channels)], [w.margin, c(s.margin), share(s.margin)], [w.costed, pc(s.costedPct)], [],
    [w.channel, w.count, w.sales, w.goods, w.packaging, w.commissions, w.amount, w.share]];
  for (const x of s.byChannel || []) rows.push([labels.channel(x.channel), { n: String(x.n) }, c(x.salesHT), c(x.goods), c(x.packaging), c(x.commissions), c(x.margin), pc(x.pct)]);
  rows.push([], [w.product, w.qty, w.sales, w.goods, w.packaging, w.amount, w.share]);
  for (const x of s.byProduct || []) rows.push([x.name, { n: String(x.qty).replace('.', ',') }, c(x.salesHT), x.goods == null ? w.unknown : c(x.goods), c(x.packaging), c(x.margin), pc(x.pct)]);
  return toCsv([w.step, w.amount, w.share], rows);
}
