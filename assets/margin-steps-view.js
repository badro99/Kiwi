/* Kiwi · « Marge réelle », pas à pas · Kiwi.handlers['margin-steps']
 * ---------------------------------------------------------------------------
 * Le patron, 30 nov. 2026 : « la marge doit dire la vérité, dans les KPI et
 * dans les Rapports, avec la façon dont elle est calculée ». Ce tiroir est la
 * façon : la tuile « Marge » du tableau de bord y mène (« Marges → » et la
 * tuile elle-même, assets/dashboard-extra.js › view-margins).
 *
 *   Ventes TTC − TVA = ventes HT
 *   − marchandises (mesurées sur les lignes au coût connu, le reste estimé au
 *     même ratio, et dit estimé)
 *   − emballages (par commande selon le canal, par article qui sort du
 *     commerce : Charges et commissions)
 *   − commissions (carte, plateformes)
 *   = la marge, en MAD et en % des ventes HT.
 * Puis la même chose par canal et par produit.
 *
 * Le calcul est KiwiChargesEngine.steps (tools/margin-steps-test.mjs), lu par
 * KiwiDateRange.marginSteps sur la période du tableau de bord : les tuiles et
 * ce tiroir ne peuvent pas se contredire. Rien n'est inventé : sous la moitié
 * des ventes chiffrées, pas de marge, et la liste de ce qui manque.
 * tools/margin-steps-view-test.mjs */
(function () {
  'use strict';
  if (!window.Kiwi || !window.Kiwi.handlers) return;

  const STR = {
    fr: {
      title: 'Marge réelle', sub: 'Sur la période choisie', none: 'Aucune vente sur la période.',
      ttc: 'Ventes TTC', vat: 'TVA', ht: 'Ventes HT', refunds: 'dont remboursements', goods: 'Marchandises', pack: 'Emballages', com: 'Commissions', margin: 'Marge',
      charges: 'Autres coûts', result: 'Résultat', chargesNone: 'Aucun autre coût saisi sur la période (page Dépenses).', noData: 'Aucune donnée',
      chargesHow: 'Charges fixes au jour le jour, paie d’Équipe, dépenses et retraits de caisse. Un coût prévu puis payé ne compte qu’une fois.',
      chargesStaff: 'Aucun salaire dans Équipe : le personnel n’est compté que s’il est payé dans Dépenses.',
      bought: 'Marchandise achetée', sold: 'Marchandise vendue', boughtMore: 'Écart acheté en plus', boughtLess: 'Écart vendu en plus',
      boughtMoreHow: 'Encore en stock, perdu, ou vendu sans être chiffré. Cet écart n’est pas retiré du résultat.',
      boughtLessHow: 'Pris sur le stock d’avant, ou des achats pas encore saisis dans Dépenses.',
      boughtHow: 'Achats payés sur la période (Dépenses, caisse et Stock), face au coût de ce qui a été vendu.',
      boughtOnly: 'Vous avez payé {a} de marchandise sur la période. Sans le coût de vos produits, Kiwi ne peut pas dire ce qui a été vendu.',
      tooFewNone: 'Aucune donnée : aucun produit vendu n’a de coût. Saisissez le coût de vos plats ou produits pour voir votre marge.',
      ofSales: 'des ventes HT', measured: 'Mesurées sur {p} % des ventes, au coût d’achat de chaque ligne ; le reste est estimé au même ratio.', allMeasured: 'Mesurées sur toutes les ventes, au coût d’achat de chaque ligne.', offered: 'Dont offerts : {a} (coût de ce qui a été donné, sans vente en face).',
      packHow: 'Par commande {a} · par article qui sort {b}', packNone: 'Aucun emballage réglé.', comHow: 'Paiements {a} · plateformes {b}', comNone: 'Aucune commission réglée.',
      tooFew: 'Le coût d’achat n’est connu que sur {p} % des ventes : la marge n’est pas calculée en dessous de 50 %. Renseignez d’abord le coût de vos meilleures ventes.',
      missing: 'À chiffrer en premier', setPack: 'Régler emballages et commissions',
      ticket: '1 vente', tickets: '{n} ventes', byChannel: 'Par canal', byProduct: 'Par produit', channel: 'Canal', product: 'Produit', sales: 'Ventes HT', unknown: 'coût inconnu', partial: 'coût partiel',
      how: 'Les ventes HT retirent la TVA réglée dans votre caisse. Un remboursement rend sa vente et sa marchandise. Les canaux sont comptés avant remboursements.',
      ch: { '': 'Sans canal', dining: 'Sur place', surplace: 'Sur place', salle: 'Sur place', table: 'Sur place', qr: 'Commande à table', takeaway: 'À emporter', emporter: 'À emporter', delivery: 'Livraison', livraison: 'Livraison', counter: 'Comptoir', hotel: 'Hôtel' },
    },
    en: {
      title: 'Real margin', sub: 'Over the selected period', none: 'No sales over the period.',
      ttc: 'Sales incl. VAT', vat: 'VAT', ht: 'Sales excl. VAT', refunds: 'including refunds', goods: 'Goods', pack: 'Packaging', com: 'Commissions', margin: 'Margin',
      charges: 'Other costs', result: 'Result', chargesNone: 'No other cost entered in this period (Expenses page).', noData: 'No data',
      chargesHow: 'Fixed costs day by day, Team payroll, expenses and till withdrawals. A cost that was planned and then paid counts once.',
      chargesStaff: 'No salary in Team: staff only counts when it is paid in Expenses.',
      bought: 'Goods bought', sold: 'Goods sold', boughtMore: 'Bought more than sold', boughtLess: 'Sold more than bought',
      boughtMoreHow: 'Still in stock, lost, or sold without a known cost. This gap is not taken off the result.',
      boughtLessHow: 'Taken from earlier stock, or purchases not yet entered in Expenses.',
      boughtHow: 'Purchases paid over the period (Expenses, till and Stock), against the cost of what was sold.',
      boughtOnly: 'You paid {a} for goods over the period. Without the cost of your products, Kiwi cannot tell how much of it was sold.',
      tooFewNone: 'No data: none of the products sold has a cost. Enter the cost of your dishes or products to see your margin.',
      ofSales: 'of sales excl. VAT', measured: 'Measured on {p} % of sales, at each line’s purchase cost; the rest is estimated at the same ratio.', allMeasured: 'Measured on every sale, at each line’s purchase cost.', offered: 'Including offered items: {a} (cost of what was given away, with no sale against it).',
      packHow: 'Per order {a} · per item that leaves {b}', packNone: 'No packaging set.', comHow: 'Payments {a} · platforms {b}', comNone: 'No commission set.',
      tooFew: 'Purchase cost is known on only {p} % of sales: the margin is not computed below 50 %. Set the cost of your best sellers first.',
      missing: 'Cost these first', setPack: 'Set packaging and commissions',
      ticket: '1 sale', tickets: '{n} sales', byChannel: 'By channel', byProduct: 'By product', channel: 'Channel', product: 'Product', sales: 'Sales excl. VAT', unknown: 'cost unknown', partial: 'cost partly known',
      how: 'Sales excl. VAT remove the VAT set on your till. A refund gives back its sale and its goods. Channels are counted before refunds.',
      ch: { '': 'No channel', dining: 'Dine-in', surplace: 'Dine-in', salle: 'Dine-in', table: 'Dine-in', qr: 'Table order', takeaway: 'Takeaway', emporter: 'Takeaway', delivery: 'Delivery', livraison: 'Delivery', counter: 'Counter', hotel: 'Hotel' },
    },
    ar: {
      title: 'الهامش الحقيقي', sub: 'على الفترة المختارة', none: 'لا مبيعات في هذه الفترة.',
      ttc: 'المبيعات مع الضريبة', vat: 'الضريبة', ht: 'المبيعات دون ضريبة', refunds: 'منها المرجوعات', goods: 'البضائع', pack: 'التغليف', com: 'العمولات', margin: 'الهامش',
      charges: 'تكاليف أخرى', result: 'النتيجة', chargesNone: 'لا تكاليف أخرى مسجّلة في هذه الفترة (صفحة المصاريف).', noData: 'لا توجد بيانات',
      chargesHow: 'المصاريف الثابتة يومًا بيوم، أجور الفريق، المصاريف وسحوبات الصندوق. التكلفة المتوقعة التي دُفعت تُحسب مرة واحدة.',
      chargesStaff: 'لا أجور في الفريق: لا يُحسب المستخدمون إلا إذا دُفعوا في المصاريف.',
      bought: 'السلعة المشتراة', sold: 'السلعة المبيعة', boughtMore: 'مشترى أكثر من المبيع', boughtLess: 'مبيع أكثر من المشترى',
      boughtMoreHow: 'ما زال في المخزون، أو ضاع، أو بيع دون تكلفة معروفة. هذا الفارق لا يُخصم من النتيجة.',
      boughtLessHow: 'أُخذ من مخزون سابق، أو مشتريات لم تُسجّل بعد في المصاريف.',
      boughtHow: 'المشتريات المدفوعة في الفترة (المصاريف والصندوق والمخزون) مقابل تكلفة ما بيع.',
      boughtOnly: 'دفعت {a} مقابل السلعة في هذه الفترة. دون تكلفة منتجاتك لا يستطيع Kiwi معرفة ما بيع منها.',
      tooFewNone: 'لا توجد بيانات: لا منتج مبيع له تكلفة. أدخل تكلفة أطباقك أو منتجاتك لترى هامشك.',
      ofSales: 'من المبيعات دون ضريبة', measured: 'محسوبة على {p} % من المبيعات بتكلفة شراء كل سطر، والباقي مقدّر بالنسبة نفسها.', allMeasured: 'محسوبة على كل المبيعات بتكلفة شراء كل سطر.', offered: 'منها المُهدى: {a} (تكلفة ما قُدِّم دون بيع مقابل).',
      packHow: 'لكل طلب {a} · لكل منتج يخرج {b}', packNone: 'لم يُضبط أي تغليف.', comHow: 'الأداءات {a} · المنصات {b}', comNone: 'لم تُضبط أي عمولة.',
      tooFew: 'تكلفة الشراء معروفة على {p} % فقط من المبيعات: لا يُحسب الهامش تحت 50 %. أدخل أولاً تكلفة أكثر منتجاتك مبيعاً.',
      missing: 'أدخل تكلفتها أولاً', setPack: 'ضبط التغليف والعمولات',
      ticket: 'بيع واحد', tickets: '{n} بيع', byChannel: 'حسب القناة', byProduct: 'حسب المنتج', channel: 'القناة', product: 'المنتج', sales: 'المبيعات دون ضريبة', unknown: 'تكلفة غير معروفة', partial: 'تكلفة جزئية',
      how: 'المبيعات دون ضريبة تُخصم منها الضريبة المضبوطة في صندوقك. المرجوع يُعيد بيعه وبضاعته. القنوات تُحسب قبل المرجوعات.',
      ch: { '': 'دون قناة', dining: 'في المحل', surplace: 'في المحل', salle: 'في المحل', table: 'في المحل', qr: 'طلب من الطاولة', takeaway: 'للأخذ', emporter: 'للأخذ', delivery: 'التوصيل', livraison: 'التوصيل', counter: 'الكونطوار', hotel: 'الفندق' },
    },
  };
  const lang = () => { const l = window.KiwiI18n && window.KiwiI18n.getLang && window.KiwiI18n.getLang(); return STR[l] ? l : 'fr'; };
  const t = (k, o) => { const s = STR[lang()][k] != null ? STR[lang()][k] : STR.fr[k]; return o ? String(s).replace(/\{(\w)\}/g, (_, x) => (o[x] == null ? '' : o[x])) : s; };
  const esc = (v) => String(v == null ? '' : v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  /* La règle des nombres du tableau de bord (assets/i18n.js › KiwiNumber) :
   * 1 376 et 68,8 en français et en arabe, 1,376 et 68.8 en anglais. */
  const num = (v, d) => {
    const n = Number(v) || 0;
    try { if (window.KiwiNumber && window.KiwiNumber.number) return window.KiwiNumber.number(n, d || 0); } catch (_) {}
    try { return new Intl.NumberFormat(lang() === 'en' ? 'en-GB' : 'fr-FR', { minimumFractionDigits: d || 0, maximumFractionDigits: d || 0 }).format(n); } catch (_) { return n.toFixed(d || 0); }
  };
  const mad = (v) => num(Math.round(Number(v) || 0)) + ' MAD';
  const pct = (v) => (v == null ? '·' : num(v, 1) + ' %');
  const chName = (c) => { const m = t('ch'); if (Object.prototype.hasOwnProperty.call(m, c)) return m[c]; try { if (window.KiwiCharges && window.KiwiCharges.channelLabel) return window.KiwiCharges.channelLabel(c); } catch (_) {} return String(c).charAt(0).toUpperCase() + String(c).slice(1); };

  const css = '.ms-wrap{display:grid;align-content:start;gap:18px;padding:4px 2px 8px}'
    + '.ms-hero{display:grid;gap:4px;padding:16px 18px;border-radius:12px;background:var(--paper-2,var(--paper));border:1px solid var(--line,var(--n-200))}'
    + '.ms-hero b{font-size:28px;font-weight:600;letter-spacing:-.02em;color:var(--ink);font-variant-numeric:tabular-nums}'
    + '.ms-hero span{font-size:13px;color:var(--n-500)}'
    + '.ms-steps{display:grid;gap:0;border-top:1px solid var(--line,var(--n-200))}'
    + '.ms-step{display:grid;grid-template-columns:1fr auto;gap:2px 12px;padding:11px 2px;border-bottom:1px solid var(--line,var(--n-200))}'
    + '.ms-step dt{font-size:14px;color:var(--ink)}.ms-step dd{margin:0;font-size:14px;font-variant-numeric:tabular-nums;text-align:end;color:var(--ink)}'
    + '.ms-step p{grid-column:1/-1;margin:0;font-size:12px;line-height:1.45;color:var(--n-500)}'
    + '.ms-step.is-total dt,.ms-step.is-total dd{font-weight:600}.ms-step.is-sub dt,.ms-step.is-sub dd{color:var(--n-500);font-size:13px}'
    + '.ms-note{margin:0;font-size:13px;line-height:1.5;color:var(--n-500)}'
    + '.ms-warn{margin:0;padding:12px 14px;border-radius:12px;background:var(--paper-2,var(--paper));border:1px solid var(--line,var(--n-200));font-size:13px;line-height:1.5;color:var(--ink)}'
    + '.ms-sec h3{margin:0 0 8px;font-size:14px;font-weight:600;color:var(--ink)}'
    + '.ms-table{width:100%;border-collapse:collapse;font-size:13px}.ms-table th{white-space:nowrap;font-weight:500;color:var(--n-500);text-align:start;padding:6px 4px;border-bottom:1px solid var(--line,var(--n-200))}'
    + '.ms-table td{padding:8px 4px;border-bottom:1px solid var(--line,var(--n-200));font-variant-numeric:tabular-nums;color:var(--ink)}.ms-table td+td,.ms-table th+th{text-align:end}.ms-table td+td{white-space:nowrap}.ms-step dd,.ms-table td+td,.ms-table td+td small{unicode-bidi:plaintext}'
    + '.ms-table small{display:block;color:var(--n-500);font-size:12px}';
  const style = () => { if (document.getElementById('ms-style')) return; const s = document.createElement('style'); s.id = 'ms-style'; s.textContent = css; document.head.appendChild(s); };

  const row = (label, value, note, cls) => `<div class="ms-step${cls ? ' ' + cls : ''}"><dt>${esc(label)}</dt><dd>${esc(value)}</dd>${note ? `<p>${esc(note)}</p>` : ''}</div>`;

  /* Le loyer et les salaires du mois, divisés par ses jours (charges.js › perDayText) ; l'API est en centimes. */
  const perDay = (c) => { const p = c.perDay; try { return p ? window.KiwiCharges.perDayText({ ...p, fixed: p.fixed / 100, staff: p.staff / 100, perDay: p.cents / 100 }, c.today) : ''; } catch (_) { return ''; } };

  /* Marge − autres coûts = résultat. Seulement quand le rapport Marge les apporte
     (s.charges, en centimes, /api/reports) et que la marge est calculée. */
  function chargeRows(s) {
    const c = s.charges;
    if (!c || s.margin == null) return '';
    const name = (k) => { try { return window.KiwiReportMoney.catName(k); } catch (_) { return k; } };
    const parts = (c.list || []).filter((x) => x.cents > 0).map((x) => name(x.cat) + ' ' + mad(x.cents / 100));
    const note = [parts.length ? parts.join(' · ') + '. ' + t('chargesHow') : t('chargesNone'), perDay(c), c.staff > 0 ? '' : t('chargesStaff')].filter(Boolean).join(' ');
    const res = s.margin - (Number(c.total) || 0) / 100;
    return row('− ' + t('charges'), mad((Number(c.total) || 0) / 100), note)
      + row('= ' + t('result'), mad(res) + (s.salesHT > 0 ? ' · ' + pct((res / s.salesHT) * 100) : ''), '', 'is-total');
  }

  /* Acheté face à vendu : les achats payés de la période et le coût de ce qui
     a été vendu ne sont jamais le même chiffre ; l'écart est montré, pas retiré. */
  function boughtBlock(s) {
    const c = s.charges, bought = c ? (Number(c.goods) || 0) / 100 : 0;
    if (!(bought > 0)) return '';
    const head = `<div class="ms-sec" data-ms-bought><h3>${esc(t('bought'))} · ${esc(t('sold'))}</h3>`;
    if (s.margin == null) return head + `<p class="ms-note">${esc(t('boughtOnly', { a: mad(bought) }))}</p></div>`;
    const sold = s.goods.total, gap = bought - sold;
    return head + '<dl class="ms-steps">' + row(t('bought'), mad(bought), t('boughtHow')) + row(t('sold'), mad(sold))
      + row(t(gap >= 0 ? 'boughtMore' : 'boughtLess'), mad(Math.abs(gap)), t(gap >= 0 ? 'boughtMoreHow' : 'boughtLessHow'), 'is-total') + '</dl></div>';
  }

  /* Le corps du tiroir, pur : tools/margin-steps-view-test.mjs le rend tel quel. */
  function body(s) {
    if (!s || !(s.salesTTC > 0 || s.refundsTTC > 0)) return `<div class="ms-wrap"><p class="ms-note">${esc(t('none'))}</p></div>`;
    const hero = s.margin == null
      ? `<p class="ms-warn">${esc(s.costedPct >= 0.5 ? t('tooFew', { p: Math.round(s.costedPct) }) : t('tooFewNone'))}</p>`
      : `<div class="ms-hero"><b>${esc(mad(s.margin))}</b><span>${esc(pct(s.pct) + ' ' + t('ofSales'))}</span></div>`;
    const goodsNote = s.margin == null ? '' : (s.estimated ? t('measured', { p: Math.round(s.costedPct) }) : t('allMeasured'))
      + (s.goods && s.goods.offered >= 0.5 ? ' ' + t('offered', { a: mad(s.goods.offered) }) : '');
    const packNote = s.packaging.total > 0 ? t('packHow', { a: mad(s.packaging.order), b: mad(s.packaging.items) }) : t('packNone');
    const comNote = s.commissions.total > 0 ? t('comHow', { a: mad(s.commissions.methods), b: mad(s.commissions.channels) }) : t('comNone');
    const steps = `<dl class="ms-steps">`
      + row(t('ttc'), mad(s.salesTTC))
      + row('− ' + t('vat'), mad(s.salesTTC - s.salesHT), '', 'is-sub')
      + row('= ' + t('ht'), mad(s.salesHT), s.refundsTTC > 0 ? t('refunds') + ' − ' + mad(s.refundsHT) : '', 'is-total')
      + row('− ' + t('goods'), s.margin == null ? t('noData') : mad(s.goods.total), goodsNote)
      + row('− ' + t('pack'), mad(s.packaging.total), packNote)
      + row('− ' + t('com'), mad(s.commissions.total), comNote)
      + row('= ' + t('margin'), s.margin == null ? t('noData') : mad(s.margin) + ' · ' + pct(s.pct), '', 'is-total')
      + chargeRows(s)
      + `</dl>`;
    const chans = (s.byChannel || []).filter((c) => c.salesTTC > 0);
    const byChannel = chans.length > 1 || (chans[0] && chans[0].channel) ? `<div class="ms-sec"><h3>${esc(t('byChannel'))}</h3><table class="ms-table"><thead><tr><th>${esc(t('channel'))}</th><th>${esc(t('sales'))}</th><th>${esc(t('margin'))}</th></tr></thead><tbody>`
      + chans.map((c) => `<tr><td>${esc(chName(c.channel))}<small>${esc(t(c.n === 1 ? 'ticket' : 'tickets', { n: num(c.n) }))} · ${esc(t('pack'))} ${esc(mad(c.packaging))} · ${esc(t('com'))} ${esc(mad(c.commissions))}</small></td><td>${esc(mad(c.salesHT))}</td><td>${esc(c.margin == null ? '·' : mad(c.margin))}<small>${esc(pct(c.pct))}</small></td></tr>`).join('')
      + `</tbody></table></div>` : '';
    const prods = (s.byProduct || []).filter((p) => p.salesHT > 0).slice(0, 12);
    const byProduct = prods.length ? `<div class="ms-sec"><h3>${esc(t('byProduct'))}</h3><table class="ms-table"><thead><tr><th>${esc(t('product'))}</th><th>${esc(t('sales'))}</th><th>${esc(t('margin'))}</th></tr></thead><tbody>`
      + prods.map((p) => `<tr><td>${esc(p.name)}<small>× ${esc(num(p.qty, p.qty % 1 ? 2 : 0))}${p.packaging > 0 ? ' · ' + esc(t('pack')) + ' ' + esc(mad(p.packaging)) : ''}</small></td><td>${esc(mad(p.salesHT))}</td><td>${p.margin == null ? `<small>${esc(t(p.partial ? 'partial' : 'unknown'))}</small>` : esc(mad(p.margin)) + `<small>${esc(pct(p.pct))}</small>`}</td></tr>`).join('')
      + `</tbody></table></div>` : '';
    return `<div class="ms-wrap">${hero}${steps}${boughtBlock(s)}${byChannel}${byProduct}<p class="ms-note">${esc(t('how'))}</p>`
      + `<button type="button" class="kb ghost sm" style="justify-self:start" data-ms-charges data-action="margin-charges">${esc(t('setPack'))}</button></div>`;
  }

  function open() {
    style();
    let s = null;
    try { s = window.KiwiDateRange && window.KiwiDateRange.marginSteps ? window.KiwiDateRange.marginSteps() : null; } catch (_) { s = null; }
    const dr = window.Kiwi.drawer({ title: t('title'), subtitle: t('sub'), body: body(s), width: 560 });
    const root = dr && dr.el;
    const go = root && root.querySelector('[data-ms-charges]');
    if (go) go.addEventListener('click', (e) => { e.stopPropagation(); try { dr.close && dr.close(); } catch (_) {} try { window.KiwiCharges && window.KiwiCharges.open && window.KiwiCharges.open({ focus: 'packaging' }); } catch (_) {} });
    return dr;
  }

  /* Hors du tiroir (Rapports › Marge réelle) : le même bouton ouvre les emballages. */
  const charges = () => { try { window.KiwiCharges && window.KiwiCharges.open && window.KiwiCharges.open({ focus: 'packaging' }); } catch (_) {} };
  window.Kiwi.handlers['margin-steps'] = open;
  window.Kiwi.handlers['margin-charges'] = charges;
  window.KiwiMarginSteps = { body, open, style };
})();
